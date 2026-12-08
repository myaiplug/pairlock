/**
 * Liminal edge decision: high-prob YES only, fee-aware net edge, fractional Kelly.
 */

import { binaryKelly } from "@/lib/kelly";

export type Decision = {
  action: "YES" | "NO" | "SKIP";
  reason: string;
  estP: number;
  bestAsk: number;
  fee: number;
  netEdge: number;
  kellyFrac: number;
  suggestedContracts: number;
};

/** Approximate Kalshi taker fee in dollars for a YES buy at price p (per contract). */
export function kalshiFee(price: number): number {
  // Simplified curve: fees are lower near extremes. Adjust to exact schedule as needed.
  const p = Math.max(0.01, Math.min(0.99, price));
  const base = 0.07 * p * (1 - p); // rough peak in the middle
  return Math.max(0.001, Number(base.toFixed(4)));
}

export function netEdge(estP: number, bestAsk: number): number {
  const fee = kalshiFee(bestAsk);
  return estP - (bestAsk + fee);
}

export function decideLiminal(opts: {
  estP: number;
  bestAsk: number;
  bankrollDollars: number;
  minEstP?: number;
  minAsk?: number;
  maxAsk?: number;
  minNetEdge?: number;
  kellyFraction?: number;
  maxRiskFrac?: number;
}): Decision {
  const {
    estP,
    bestAsk,
    bankrollDollars,
    minEstP = 0.94,
    minAsk = 0.85,
    maxAsk = 0.98,
    minNetEdge = 0.008,
    kellyFraction = 0.25,
    maxRiskFrac = 0.0035,
  } = opts;

  const fee = kalshiFee(bestAsk);
  const edge = estP - (bestAsk + fee);

  if (bestAsk < minAsk || bestAsk > maxAsk) {
    return {
      action: "SKIP",
      reason: `Ask ${bestAsk.toFixed(3)} outside liminal band [${minAsk}, ${maxAsk}]`,
      estP,
      bestAsk,
      fee,
      netEdge: edge,
      kellyFrac: 0,
      suggestedContracts: 0,
    };
  }

  if (estP < minEstP) {
    return {
      action: "SKIP",
      reason: `estP ${estP.toFixed(3)} < min ${minEstP}`,
      estP,
      bestAsk,
      fee,
      netEdge: edge,
      kellyFrac: 0,
      suggestedContracts: 0,
    };
  }

  if (edge < minNetEdge) {
    return {
      action: "SKIP",
      reason: `netEdge ${edge.toFixed(4)} < min ${minNetEdge}`,
      estP,
      bestAsk,
      fee,
      netEdge: edge,
      kellyFrac: 0,
      suggestedContracts: 0,
    };
  }

  const fullKelly = binaryKelly(estP, bestAsk);
  const frac = Math.max(0, fullKelly * kellyFraction);
  const riskCap = bankrollDollars * maxRiskFrac;
  const stake = Math.min(riskCap, bankrollDollars * frac);
  const contracts = Math.max(0, Math.floor(stake / Math.max(bestAsk, 0.01)));

  if (contracts < 1) {
    return {
      action: "SKIP",
      reason: "Size rounds to 0 contracts",
      estP,
      bestAsk,
      fee,
      netEdge: edge,
      kellyFrac: frac,
      suggestedContracts: 0,
    };
  }

  return {
    action: "YES",
    reason: `Liminal YES edge=${edge.toFixed(4)} kelly=${frac.toFixed(4)}`,
    estP,
    bestAsk,
    fee,
    netEdge: edge,
    kellyFrac: frac,
    suggestedContracts: contracts,
  };
}
