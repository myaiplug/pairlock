import { NextResponse } from "next/server";
import { getRiskManager } from "@/lib/kalshi/risk";
import { getKalshiClient } from "@/lib/kalshi/client";
import { readJson } from "@/lib/kalshi/persist";

export const dynamic = "force-dynamic";

export type DecisionLog = {
  at: number;
  ticker: string;
  action: string;
  estP: number;
  bestAsk: number;
  netEdge: number;
  reason: string;
};

export async function GET() {
  const risk = getRiskManager();
  if (risk.getState().bankrollStartOfDay === 0) {
    await risk.init(1000);
  }

  const calibration = await readJson<{
    overallBrier: number;
    n: number;
    generatedAt: number;
    bins: { mid: number; empiricalFreq: number; count: number }[];
  }>("calibration-map");

  const decisions = (await readJson<DecisionLog[]>("decision-log")) ?? [];
  const client = getKalshiClient();

  return NextResponse.json({
    mode: "PAPER_ONLY",
    kalshi: {
      authenticated: client.hasAuth,
      environment: process.env.KALSHI_ENV ?? "demo",
    },
    risk: risk.getState(),
    calibration: calibration
      ? {
          loaded: true,
          overallBrier: calibration.overallBrier,
          n: calibration.n,
          generatedAt: calibration.generatedAt,
          highBins: calibration.bins?.filter((b) => b.mid >= 0.85) ?? [],
        }
      : { loaded: false },
    recentDecisions: decisions.slice(-40).reverse(),
    ts: Date.now(),
  });
}
