/**
 * Sniper — autonomous market-monitoring subsystem for Pairlock.
 * Scans Kalshi books, scores liminal edges, logs paper decisions.
 * Never places live orders without the approval gate.
 */

import { getKalshiClient } from "@/lib/kalshi/client";
import { decideLiminal, kalshiFee } from "@/lib/kalshi/decision";
import { estimateLiminalP } from "@/lib/kalshi/superforecast";
import { getRiskManager } from "@/lib/kalshi/risk";
import { logDecision } from "@/lib/kalshi/log-decision";
import { getPlatformState, canPlaceLiveOrder } from "@/lib/platform/mode";
import { enqueueApproval } from "@/lib/platform/approvals";
import { entrySizeId, cashOutId, formatTag, type CashOutTag } from "@/lib/platform/cashout";
import { readJson, writeJson } from "@/lib/kalshi/persist";

export type SniperHit = {
  ticker: string;
  title: string;
  bestAsk: number;
  estP: number;
  netEdge: number;
  fee: number;
  action: "TAKE" | "WATCH" | "SKIP" | "CASH_OUT";
  contracts: number;
  reason: string;
  approvalId?: string;
  /** CSH / MXO / SCL / HLD identifier */
  tag: CashOutTag;
};

export type SniperReport = {
  at: string;
  auth: boolean;
  mode: string;
  liveArmed: boolean;
  scanned: number;
  hits: SniperHit[];
  cashOuts: SniperHit[];
  summary: string;
};

export type SniperMonitorState = {
  running: boolean;
  intervalSec: number;
  lastRunAt: number | null;
  lastReport: SniperReport | null;
  cycles: number;
  totalTakes: number;
};

const MON_KEY = "sniper-monitor";

export async function getMonitorState(): Promise<SniperMonitorState> {
  return (
    (await readJson<SniperMonitorState>(MON_KEY)) ?? {
      running: false,
      intervalSec: 900,
      lastRunAt: null,
      lastReport: null,
      cycles: 0,
      totalTakes: 0,
    }
  );
}

export async function setMonitorState(
  patch: Partial<SniperMonitorState>
): Promise<SniperMonitorState> {
  const cur = await getMonitorState();
  const next = { ...cur, ...patch };
  await writeJson(MON_KEY, next);
  return next;
}

export async function runSniper(opts?: {
  minNet?: number;
  limit?: number;
  enqueueApprovals?: boolean;
}): Promise<SniperReport> {
  const minNet = opts?.minNet ?? 0.008;
  const limit = opts?.limit ?? 40;
  const enqueue = opts?.enqueueApprovals !== false;

  const client = getKalshiClient();
  const risk = getRiskManager();
  const platform = await getPlatformState();

  if (risk.getState().bankrollStartOfDay === 0) {
    let bankroll = 1000;
    if (client.hasAuth) {
      try {
        const bal = await client.balance();
        bankroll = (bal.balance ?? 0) / 100 || 1000;
      } catch {
        /* paper */
      }
    }
    await risk.init(bankroll);
  }

  const { markets } = await client.getMarkets({ status: "open", limit });
  const hits: SniperHit[] = [];
  const cashOuts: SniperHit[] = [];
  let scanned = 0;

  // --- Exit pass: open positions → CASH_OUT / HOLD ---
  for (const pos of risk.getState().openPositions) {
    let bestBid: number | null = null;
    try {
      bestBid = await client.bestYesBid(pos.ticker);
    } catch {
      continue;
    }
    if (bestBid == null) continue;
    const tag = cashOutId({
      entryPrice: pos.entryPrice,
      bestBid,
      contracts: pos.contracts,
    });
    if (tag.id === "CASH_OUT") {
      cashOuts.push({
        ticker: pos.ticker,
        title: pos.ticker,
        bestAsk: bestBid,
        estP: bestBid,
        netEdge: tag.lockedEdge ?? 0,
        fee: kalshiFee(bestBid),
        action: "CASH_OUT",
        contracts: pos.contracts,
        reason: tag.reason,
        tag,
      });
      await logDecision({
        ticker: pos.ticker,
        action: "SKIP",
        estP: bestBid,
        bestAsk: bestBid,
        netEdge: tag.lockedEdge ?? 0,
        reason: `${formatTag(tag)} ${tag.reason}`,
      });
    }
  }

  // --- Entry pass ---
  for (const m of markets ?? []) {
    const ticker = m.ticker as string;
    const title = (m.title ?? m.subtitle ?? ticker) as string;
    let bestAsk: number | null = null;
    try {
      bestAsk = await client.bestYesAsk(ticker);
    } catch {
      continue;
    }
    if (bestAsk == null || bestAsk < 0.82 || bestAsk > 0.985) continue;
    scanned += 1;

    const agg = estimateLiminalP(ticker, bestAsk);
    const fee = kalshiFee(bestAsk);
    const decision = decideLiminal({
      estP: agg.estP,
      bestAsk,
      bankrollDollars: risk.getState().currentBankroll,
    });

    let action: SniperHit["action"] = "SKIP";
    let contracts = 0;
    let reason = decision.reason;
    let approvalId: string | undefined;
    let tag = entrySizeId({
      suggestedContracts: 0,
      maxAllowedContracts: 0,
      netEdge: decision.netEdge,
    });

    if (decision.action === "YES" && decision.netEdge >= minNet) {
      const check = risk.check({
        estP: decision.estP,
        bestAsk,
        netEdge: decision.netEdge,
        suggestedContracts: decision.suggestedContracts,
        contractCost: bestAsk,
      });
      if (check.allowed) {
        action = "TAKE";
        contracts = check.maxContracts;
        tag = entrySizeId({
          suggestedContracts: contracts,
          maxAllowedContracts: check.maxContracts,
          netEdge: decision.netEdge,
        });
        reason = `${formatTag(tag)} ${check.reason}`;

        await logDecision({
          ticker,
          action: "YES",
          estP: decision.estP,
          bestAsk,
          netEdge: decision.netEdge,
          reason: `[${platform.mode}] ${reason}`,
        });

        const liveGate = canPlaceLiveOrder(platform, false);
        if (platform.mode === "live" && enqueue) {
          const ap = await enqueueApproval({
            ticker,
            title,
            side: "yes",
            contracts,
            limitPrice: bestAsk,
            estP: decision.estP,
            netEdge: decision.netEdge,
            reason: `${reason} · ${liveGate.reason}`,
            source: "sniper",
          });
          approvalId = ap.id;
          reason = `Queued approval ${ap.id} ${formatTag(tag)}`;
        }
      } else {
        action = "WATCH";
        reason = check.reason;
      }
    } else if (decision.netEdge > 0) {
      action = "WATCH";
    }

    if (action !== "SKIP") {
      hits.push({
        ticker,
        title,
        bestAsk,
        estP: decision.estP,
        netEdge: decision.netEdge,
        fee,
        action,
        contracts,
        reason,
        approvalId,
        tag,
      });
    }
  }

  hits.sort((a, b) => b.netEdge - a.netEdge);
  const takes = hits.filter((h) => h.action === "TAKE");

  const report: SniperReport = {
    at: new Date().toISOString(),
    auth: client.hasAuth,
    mode: platform.mode,
    liveArmed: platform.liveArmed,
    scanned,
    hits,
    cashOuts,
    summary:
      takes.length || cashOuts.length
        ? `${takes.length} TAKE · ${cashOuts.length} CASH_OUT · mode=${platform.mode}`
        : `No TAKE/CASH_OUT · scanned ${scanned} · mode=${platform.mode}`,
  };

  const mon = await getMonitorState();
  await setMonitorState({
    lastRunAt: Date.now(),
    lastReport: report,
    cycles: mon.cycles + 1,
    totalTakes: mon.totalTakes + takes.length,
  });

  return report;
}
