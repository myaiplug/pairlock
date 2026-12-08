import { NextResponse } from "next/server";
import { getKalshiClient } from "@/lib/kalshi/client";
import { decideLiminal } from "@/lib/kalshi/decision";
import { estimateLiminalP } from "@/lib/kalshi/superforecast";
import { getRiskManager } from "@/lib/kalshi/risk";
import { logDecision } from "@/lib/kalshi/log-decision";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const client = getKalshiClient();
  const risk = getRiskManager();

  try {
    if (risk.getState().bankrollStartOfDay === 0) {
      let bankroll = 1000;
      if (client.hasAuth) {
        try {
          const bal = await client.balance();
          bankroll = (bal.balance ?? 0) / 100;
          if (bankroll <= 0) bankroll = 1000;
        } catch {
          /* paper fallback */
        }
      }
      await risk.init(bankroll);
    }

    const { markets } = await client.getMarkets({ status: "open", limit: 50 });
    const candidates = (markets ?? [])
      .filter((m: any) => m.market_type === "binary" || !m.market_type)
      .slice(0, 25);

    const results = [];

    for (const m of candidates) {
      const ticker = m.ticker as string;
      let bestAsk: number | null = null;
      try {
        bestAsk = await client.bestYesAsk(ticker);
      } catch {
        continue;
      }
      if (bestAsk == null || bestAsk < 0.85 || bestAsk > 0.98) continue;

      const agg = estimateLiminalP(ticker, bestAsk);
      const decision = decideLiminal({
        estP: agg.estP,
        bestAsk,
        bankrollDollars: risk.getState().currentBankroll,
      });

      const check =
        decision.action === "YES"
          ? risk.check({
              estP: decision.estP,
              bestAsk,
              netEdge: decision.netEdge,
              suggestedContracts: decision.suggestedContracts,
              contractCost: bestAsk,
            })
          : { allowed: false as const, reason: decision.reason };

      await logDecision({
        ticker,
        action: decision.action,
        estP: decision.estP,
        bestAsk,
        netEdge: decision.netEdge,
        reason: check.allowed
          ? decision.reason
          : `blocked: ${"reason" in check ? check.reason : decision.reason}`,
      });

      results.push({
        ticker,
        title: m.title ?? m.subtitle ?? ticker,
        bestAsk,
        estP: agg.estP,
        confidence: agg.confidence,
        decision,
        risk: check,
      });
    }

    results.sort((a, b) => (b.decision.netEdge ?? 0) - (a.decision.netEdge ?? 0));

    return NextResponse.json({
      scannedAt: new Date().toISOString(),
      auth: client.hasAuth,
      risk: risk.getState(),
      count: results.length,
      results,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "scan failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
