import { NextRequest, NextResponse } from "next/server";
import { getKalshiClient } from "@/lib/kalshi/client";
import { decideLiminal, kalshiFee } from "@/lib/kalshi/decision";
import { estimateLiminalP } from "@/lib/kalshi/superforecast";
import { getRiskManager } from "@/lib/kalshi/risk";
import { logDecision } from "@/lib/kalshi/log-decision";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * liminal=1 (default): only 0.85–0.98 with full decide
 * wide=1: show top open markets 0.50–0.99 with skip reasons (learning mode)
 */
export async function GET(req: NextRequest) {
  const wide = req.nextUrl.searchParams.get("wide") === "1";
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
          /* paper */
        }
      }
      await risk.init(bankroll);
    }

    const { markets } = await client.getMarkets({ status: "open", limit: 80 });
    const list = (markets ?? []).slice(0, wide ? 40 : 30);

    const results: any[] = [];
    let booksOk = 0;
    let booksFail = 0;
    let outsideBand = 0;

    for (const m of list) {
      const ticker = m.ticker as string;
      const title = (m.title ?? m.subtitle ?? ticker) as string;
      let bestAsk: number | null = null;

      try {
        bestAsk = await client.bestYesAsk(ticker);
        if (bestAsk != null) booksOk += 1;
        else booksFail += 1;
      } catch {
        booksFail += 1;
        if (wide) {
          results.push({
            ticker,
            title,
            bestAsk: null,
            estP: null,
            fee: null,
            netEdge: null,
            action: "SKIP",
            reason: "No orderbook / could not read ask",
            contracts: 0,
            kalshiUrl: `https://kalshi.com/markets/${ticker}`,
          });
        }
        continue;
      }

      if (bestAsk == null) continue;

      const inLiminal = bestAsk >= 0.85 && bestAsk <= 0.98;
      if (!inLiminal) {
        outsideBand += 1;
        if (!wide) continue;
      }

      // Wide mode still shows mid-range for learning
      if (wide && (bestAsk < 0.5 || bestAsk > 0.99)) continue;

      const agg = estimateLiminalP(ticker, bestAsk);
      const fee = kalshiFee(bestAsk);
      const decision = decideLiminal({
        estP: agg.estP,
        bestAsk,
        bankrollDollars: risk.getState().currentBankroll,
      });

      let riskAllowed = false;
      let riskReason = decision.reason;
      let contracts = decision.suggestedContracts;

      if (decision.action === "YES") {
        const check = risk.check({
          estP: decision.estP,
          bestAsk,
          netEdge: decision.netEdge,
          suggestedContracts: decision.suggestedContracts,
          contractCost: bestAsk,
        });
        riskAllowed = check.allowed;
        riskReason = check.allowed
          ? decision.reason
          : `Risk blocked: ${check.reason}`;
        if (check.allowed) contracts = check.maxContracts;
      }

      const action =
        decision.action === "YES" && riskAllowed
          ? "TAKE"
          : decision.action === "YES"
            ? "BLOCKED"
            : "SKIP";

      await logDecision({
        ticker,
        action: action === "TAKE" ? "YES" : "SKIP",
        estP: decision.estP,
        bestAsk,
        netEdge: decision.netEdge,
        reason: riskReason,
      });

      results.push({
        ticker,
        title,
        bestAsk,
        estP: decision.estP,
        fee,
        netEdge: decision.netEdge,
        action,
        reason: riskReason,
        contracts,
        confidence: agg.confidence,
        kalshiUrl: `https://kalshi.com/markets/${encodeURIComponent(ticker)}`,
      });
    }

    results.sort((a, b) => {
      const rank = (x: string) => (x === "TAKE" ? 0 : x === "BLOCKED" ? 1 : 2);
      const dr = rank(a.action) - rank(b.action);
      if (dr !== 0) return dr;
      return (b.netEdge ?? -1) - (a.netEdge ?? -1);
    });

    const takes = results.filter((r) => r.action === "TAKE");

    return NextResponse.json({
      scannedAt: new Date().toISOString(),
      auth: client.hasAuth,
      mode: wide ? "wide" : "liminal",
      risk: risk.getState(),
      stats: {
        marketsListed: list.length,
        booksOk,
        booksFail,
        outsideBand,
        shown: results.length,
        takeCount: takes.length,
      },
      summary:
        takes.length > 0
          ? `${takes.length} TAKE candidate(s) — highest edge first`
          : wide
            ? "No TAKE edges. Showing nearby markets so you can see why they were skipped."
            : "No liminal (85–98¢) edges right now. Try ?wide=1 or Scan Wide on the desk.",
      count: takes.length,
      results,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "scan failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
