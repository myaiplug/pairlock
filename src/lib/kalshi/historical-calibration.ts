/**
 * Historical Calibration Loader for Kalshi Liminal Edge.
 * Settled markets → (forecast, outcome) → reliability bins → calibrator.
 */

import { writeJson } from "./persist";
import { setCalibrator } from "./superforecast";

const BASE = "https://external-api.kalshi.com/trade-api/v2";

export type SettledMarket = {
  ticker: string;
  result: string;
  last_price?: number;
};

export type CalibrationPoint = {
  forecast: number;
  outcome: 0 | 1;
  ticker: string;
};

export type ReliabilityBin = {
  binStart: number;
  binEnd: number;
  mid: number;
  count: number;
  avgForecast: number;
  empiricalFreq: number;
  brierContribution: number;
};

export type CalibrationMap = {
  bins: ReliabilityBin[];
  overallBrier: number;
  n: number;
  calibrate: (rawP: number) => number;
  generatedAt: number;
};

async function fetchJson<T>(path: string, params?: Record<string, string | number>): Promise<T> {
  const url = new URL(BASE + path);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  }
  const res = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Kalshi ${path} ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchSettledMarkets(opts: {
  series_ticker?: string;
  limit?: number;
  maxPages?: number;
}): Promise<SettledMarket[]> {
  const limit = opts.limit ?? 200;
  const maxPages = opts.maxPages ?? 10;
  const out: SettledMarket[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const params: Record<string, string | number> = { limit };
    if (opts.series_ticker) params.series_ticker = opts.series_ticker;
    if (cursor) params.cursor = cursor;

    const data = await fetchJson<{ markets: any[]; cursor?: string }>(
      "/historical/markets",
      params
    );

    for (const m of data.markets ?? []) {
      const result = (m.result ?? "").toLowerCase();
      if (result !== "yes" && result !== "no") continue;
      const last = Number(m.last_price_dollars ?? m.yes_bid_dollars ?? NaN);
      out.push({
        ticker: m.ticker,
        result,
        last_price: Number.isFinite(last) ? last : undefined,
      });
    }

    cursor = data.cursor;
    if (!cursor || (data.markets?.length ?? 0) < limit) break;
  }
  return out;
}

export async function collectCalibrationPoints(opts: {
  seriesTickers?: string[];
  maxMarketsPerSeries?: number;
  liminalOnly?: boolean;
}): Promise<CalibrationPoint[]> {
  const series = opts.seriesTickers ?? [
    "KXHIGHNY",
    "KXHIGHLAX",
    "KXHIGHMIA",
    "KXBTC",
    "KXETH",
  ];
  const points: CalibrationPoint[] = [];
  const maxPer = opts.maxMarketsPerSeries ?? 60;

  for (const series_ticker of series) {
    try {
      const markets = await fetchSettledMarkets({ series_ticker, limit: 200, maxPages: 4 });
      for (const m of markets.slice(0, maxPer)) {
        const forecast = m.last_price;
        if (forecast == null || forecast < 0.01 || forecast > 0.99) continue;
        if (opts.liminalOnly && (forecast < 0.8 || forecast > 0.98)) continue;
        points.push({
          forecast,
          outcome: m.result === "yes" ? 1 : 0,
          ticker: m.ticker,
        });
      }
    } catch (e) {
      console.warn("[calibration] series failed", series_ticker, e);
    }
  }
  return points;
}

export function buildReliability(points: CalibrationPoint[]): CalibrationMap {
  const edges = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.96, 0.98, 1];
  const bins: ReliabilityBin[] = [];
  let totalBrier = 0;

  for (let i = 0; i < edges.length - 1; i++) {
    const lo = edges[i];
    const hi = edges[i + 1];
    const inBin = points.filter((p) => p.forecast >= lo && p.forecast < hi);
    if (inBin.length === 0) {
      bins.push({
        binStart: lo,
        binEnd: hi,
        mid: (lo + hi) / 2,
        count: 0,
        avgForecast: (lo + hi) / 2,
        empiricalFreq: (lo + hi) / 2,
        brierContribution: 0,
      });
      continue;
    }
    const avgF = inBin.reduce((s, p) => s + p.forecast, 0) / inBin.length;
    const emp = inBin.reduce((s, p) => s + p.outcome, 0) / inBin.length;
    const brier =
      inBin.reduce((s, p) => s + (p.forecast - p.outcome) ** 2, 0) / inBin.length;
    totalBrier += brier * inBin.length;
    bins.push({
      binStart: lo,
      binEnd: hi,
      mid: (lo + hi) / 2,
      count: inBin.length,
      avgForecast: avgF,
      empiricalFreq: emp,
      brierContribution: brier,
    });
  }

  const n = points.length;
  const overallBrier = n > 0 ? totalBrier / n : 0.25;

  const calibrate = (raw: number): number => {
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

  return { bins, overallBrier, n, calibrate, generatedAt: Date.now() };
}

export async function loadCalibration(opts: {
  seriesTickers?: string[];
  liminalOnly?: boolean;
  maxMarketsPerSeries?: number;
} = {}): Promise<CalibrationMap> {
  const points = await collectCalibrationPoints({
    seriesTickers: opts.seriesTickers,
    liminalOnly: opts.liminalOnly ?? true,
    maxMarketsPerSeries: opts.maxMarketsPerSeries ?? 60,
  });
  const map = buildReliability(points);
  setCalibrator(map);
  await writeJson("calibration-map", {
    bins: map.bins,
    overallBrier: map.overallBrier,
    n: map.n,
    generatedAt: map.generatedAt,
  });
  return map;
}
