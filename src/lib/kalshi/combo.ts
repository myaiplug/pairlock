import { estimateLiminalP } from "./superforecast";

export type ComboLegInput = {
  ticker: string;
  title: string;
  ask: number;
  closeTime: string;
  asset: "BTC" | "ETH";
};

export type ComboLegEstimate = ComboLegInput & {
  marginalP: number;
};

export type ComboEstimate = {
  legs: ComboLegEstimate[];
  correlation: number;
  independentProbability: number;
  jointProbability: number;
  stressedProbability: number;
  conservativeProbability: number;
  confidenceLowerBound: number;
  correlationLift: number;
  status: "AWAITING_RFQ" | "CALIBRATION_REQUIRED";
  calibrationN: number;
  note: string;
};

function inverseNormal(p: number): number {
  // Peter J. Acklam rational approximation.
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (p <= 0 || p >= 1) throw new Error("probability must be strictly between 0 and 1");
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function wilsonLower(wins: number, total: number): number {
  const z = 1.96;
  const p = wins / total;
  const den = 1 + z * z / total;
  const center = p + z * z / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * total)) / total);
  return Math.max(0, (center - margin) / den);
}

function simulateJoint(
  probabilities: number[],
  correlation: number,
  simulations: number,
  seed: number,
  studentTdf?: number
): { p: number; lower: number } {
  if (probabilities.length !== 2) throw new Error("first Pairlock combo implementation supports exactly two legs");
  const p1 = Math.min(0.999, Math.max(0.001, probabilities[0]));
  const p2 = Math.min(0.999, Math.max(0.001, probabilities[1]));
  const z1 = inverseNormal(1 - p1);
  const z2 = inverseNormal(1 - p2);
  const rho = Math.max(-0.95, Math.min(0.95, correlation));
  const orthogonal = Math.sqrt(1 - rho * rho);
  let state = seed >>> 0;
  const random = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
  let wins = 0;
  for (let i = 0; i < simulations; i++) {
    const u1 = Math.max(1e-12, random());
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    const n1 = radius * Math.cos(angle);
    const n2 = radius * Math.sin(angle);
    const x2 = rho * n1 + orthogonal * n2;
    let a = n1;
    let b = x2;
    if (studentTdf) {
      // Shared chi-square scale produces a conservative common fat-tail shock.
      let chi = 0;
      for (let k = 0; k < studentTdf; k++) {
        const v1 = Math.max(1e-12, random());
        const v2 = random();
        const rr = Math.sqrt(-2 * Math.log(v1));
        const aa = 2 * Math.PI * v2;
        const g1 = rr * Math.cos(aa);
        const g2 = rr * Math.sin(aa);
        chi += g1 * g1 + (k + 1 < studentTdf ? g2 * g2 : 0);
        if (k + 1 < studentTdf) k++;
      }
      const scale = Math.sqrt(Math.max(chi, 1e-9) / studentTdf);
      const varianceAdjust = Math.sqrt((studentTdf - 2) / studentTdf);
      a = (a / scale) * varianceAdjust;
      b = (b / scale) * varianceAdjust;
    }
    if (a >= z1 && b >= z2) wins++;
  }
  return { p: wins / simulations, lower: wilsonLower(wins, simulations) };
}

export function estimateLiminalCombo(
  legs: ComboLegInput[],
  correlation: number,
  calibrationN: number,
  simulations = 40000
): ComboEstimate {
  if (legs.length !== 2) throw new Error("Pairlock currently evaluates two-leg combos only");
  if (legs[0].closeTime !== legs[1].closeTime) throw new Error("combo legs must share the same close time");
  if (legs[0].asset === legs[1].asset) throw new Error("combo legs must be different assets");
  const estimates = legs.map((leg) => ({
    ...leg,
    marginalP: estimateLiminalP(leg.ticker, leg.ask).estP,
  }));
  const marginals = estimates.map((leg) => leg.marginalP);
  const base = simulateJoint(marginals, correlation, simulations, 41021);
  // Stress reduces the observed dependence toward independence and adds fat tails.
  const stressCorrelation = correlation * 0.65;
  const stress = simulateJoint(marginals, stressCorrelation, simulations, 41022, 5);
  const independentProbability = marginals.reduce((product, p) => product * p, 1);
  const conservativeProbability = Math.min(base.p, stress.p);
  const confidenceLowerBound = Math.min(base.lower, stress.lower);
  const calibrated = calibrationN >= 100;
  return {
    legs: estimates,
    correlation,
    independentProbability,
    jointProbability: base.p,
    stressedProbability: stress.p,
    conservativeProbability,
    confidenceLowerBound,
    correlationLift: conservativeProbability - independentProbability,
    status: calibrated ? "AWAITING_RFQ" : "CALIBRATION_REQUIRED",
    calibrationN,
    note: calibrated
      ? "Liminal Edge marginal estimates + live BTC/ETH return correlation. No executable combo RFQ price has been collected; this is not a buy signal."
      : "Liminal Edge historical calibration sample is below 100 outcomes. Research display only; no edge decision is permitted.",
  };
}
