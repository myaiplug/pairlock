/**
 * Superforecasting-style aggregation for Kalshi liminal edges.
 * Performance weighting + recency decay + light extremization + calibration.
 */

import type { CalibrationMap } from "./historical-calibration";
import { readJson, writeJson } from "./persist";

export type ForecastSource = {
  id: string;
  p: number;
  weight?: number;
  ts?: number;
  domain?: string;
};

export type AggregationResult = {
  estP: number;
  rawP: number;
  n: number;
  confidence: number;
  sourcesUsed: string[];
};

const DEFAULT_WEIGHT = 1.0;
const RECENCY_HALF_LIFE_MS = 6 * 60 * 60 * 1000;
const EXTREMIZATION = 1.4;

function logit(p: number): number {
  const clamped = Math.max(1e-6, Math.min(1 - 1e-6, p));
  return Math.log(clamped / (1 - clamped));
}

function invLogit(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function recencyWeight(ts: number | undefined, now = Date.now()): number {
  if (!ts) return 0.6;
  const age = now - ts;
  return Math.pow(0.5, age / RECENCY_HALF_LIFE_MS);
}

let cachedCalibrate: ((raw: number) => number) | null = null;

export async function loadCalibratorFromDisk() {
  const map = await readJson<CalibrationMap>("calibration-map");
  if (map?.calibrate && typeof map.calibrate === "function") {
    // functions don't survive JSON – rebuild from bins if present
  }
  if (map?.bins?.length) {
    cachedCalibrate = buildCalibrateFromBins(map.bins);
  }
}

function buildCalibrateFromBins(
  bins: { mid: number; empiricalFreq: number; count: number }[]
): (raw: number) => number {
  return (raw: number) => {
    const p = Math.max(0.001, Math.min(0.999, raw));
    let lower = bins[0];
    let upper = bins[bins.length - 1];
    for (const b of bins) {
      if (b.mid <= p) lower = b;
      if (b.mid >= p) {
        upper = b;
        break;
      }
    }
    let emp: number;
    if (lower === upper || lower.count + upper.count === 0) {
      emp = lower.empiricalFreq;
    } else {
      const t = (p - lower.mid) / (upper.mid - lower.mid || 1e-9);
      emp = lower.empiricalFreq * (1 - t) + upper.empiricalFreq * t;
    }
    const weight = Math.min(1, (lower.count + upper.count) / 40);
    return Math.max(0.001, Math.min(0.999, p * (1 - weight) + emp * weight));
  };
}

export function setCalibrator(map: CalibrationMap | null) {
  if (!map) {
    cachedCalibrate = null;
    return;
  }
  cachedCalibrate = map.calibrate ?? buildCalibrateFromBins(map.bins);
  void writeJson("calibration-map", {
    bins: map.bins,
    overallBrier: map.overallBrier,
    n: map.n,
    generatedAt: map.generatedAt,
  });
}

export function aggregateForecasts(
  sources: ForecastSource[],
  opts: {
    extremize?: number;
    minSources?: number;
    calibrate?: (raw: number) => number;
  } = {}
): AggregationResult {
  const {
    extremize = EXTREMIZATION,
    minSources = 1,
    calibrate =
      cachedCalibrate ??
      ((raw: number) => {
        if (raw > 0.92) return Math.min(0.995, raw * 0.98 + 0.015);
        if (raw < 0.08) return Math.max(0.005, raw * 0.98);
        return raw;
      }),
  } = opts;

  if (!sources.length || sources.length < minSources) {
    return { estP: 0.5, rawP: 0.5, n: 0, confidence: 0, sourcesUsed: [] };
  }

  let totalW = 0;
  let weightedLogit = 0;
  const used: string[] = [];

  for (const s of sources) {
    if (s.p < 0 || s.p > 1 || Number.isNaN(s.p)) continue;
    const w = (s.weight ?? DEFAULT_WEIGHT) * recencyWeight(s.ts);
    if (w <= 0) continue;
    totalW += w;
    weightedLogit += w * logit(s.p);
    used.push(s.id);
  }

  if (totalW === 0) {
    return { estP: 0.5, rawP: 0.5, n: 0, confidence: 0, sourcesUsed: [] };
  }

  const meanLogit = weightedLogit / totalW;
  const extremizedLogit = meanLogit * extremize;
  const rawP = invLogit(extremizedLogit);
  const estP = Math.max(0.001, Math.min(0.999, calibrate(rawP)));

  const variance =
    sources.reduce((acc, s) => {
      const w = (s.weight ?? DEFAULT_WEIGHT) * recencyWeight(s.ts);
      return acc + w * (s.p - rawP) ** 2;
    }, 0) / totalW;
  const agreement = Math.exp(-variance * 8);
  const confidence = Math.min(1, (used.length / 8) * 0.6 + agreement * 0.4);

  return { estP, rawP, n: used.length, confidence, sourcesUsed: used };
}

export function estimateLiminalP(
  ticker: string,
  marketPrice: number,
  extraSources: ForecastSource[] = []
): AggregationResult {
  const marketSource: ForecastSource = {
    id: `market:${ticker}`,
    p: marketPrice,
    weight: 1.2,
    ts: Date.now(),
  };
  return aggregateForecasts([marketSource, ...extraSources], {
    extremize: 1.35,
  });
}
