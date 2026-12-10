/**
 * Cash-out / Max-out identifier for Pairlock.
 *
 * MAX_OUT  — entry size is at risk/Kelly ceiling; do not add size.
 * CASH_OUT — exit signal: bid high enough vs entry that locking profit beats holding.
 * HOLD     — keep position; neither maxed nor cash-out ready.
 * SCALE    — edge still strong and size room remains (optional add).
 */

import { kalshiFee } from "@/lib/kalshi/decision";

export type ExitId = "MAX_OUT" | "CASH_OUT" | "HOLD" | "SCALE" | "NONE";

export type CashOutTag = {
  id: ExitId;
  /** Short code for logs / UI badges */
  code: string;
  label: string;
  /** Suggested sell (YES) limit if CASH_OUT */
  cashOutPrice: number | null;
  /** Unrealized edge if sold at bestBid after fees */
  lockedEdge: number | null;
  reason: string;
};

export function entrySizeId(opts: {
  suggestedContracts: number;
  maxAllowedContracts: number;
  netEdge: number;
  strongEdge?: number;
}): CashOutTag {
  const strong = opts.strongEdge ?? 0.02;
  const atCap =
    opts.maxAllowedContracts > 0 &&
    opts.suggestedContracts >= opts.maxAllowedContracts;

  if (atCap) {
    return {
      id: "MAX_OUT",
      code: "MXO",
      label: "MAX OUT",
      cashOutPrice: null,
      lockedEdge: null,
      reason: `Size at risk/Kelly cap (${opts.suggestedContracts}/${opts.maxAllowedContracts})`,
    };
  }

  if (opts.netEdge >= strong && opts.maxAllowedContracts > opts.suggestedContracts) {
    return {
      id: "SCALE",
      code: "SCL",
      label: "SCALE",
      cashOutPrice: null,
      lockedEdge: null,
      reason: `Edge ${opts.netEdge.toFixed(4)} strong with size room`,
    };
  }

  return {
    id: "NONE",
    code: "—",
    label: "ENTRY",
    cashOutPrice: null,
    lockedEdge: null,
    reason: "Standard entry",
  };
}

/**
 * Open-position cash-out check.
 * bestBid = best YES bid (what you can sell at).
 * Cash out when sell proceeds beat entry + minLock after fees.
 */
export function cashOutId(opts: {
  entryPrice: number;
  bestBid: number;
  contracts: number;
  minLockPerContract?: number;
  /** If true, also cash out when bid >= holdTarget (near-certainty book) */
  holdTarget?: number;
}): CashOutTag {
  const minLock = opts.minLockPerContract ?? 0.012;
  const holdTarget = opts.holdTarget ?? 0.97;
  const fee = kalshiFee(opts.bestBid);
  // Sell YES at bestBid: receive bestBid - fee (approx)
  const netProceeds = opts.bestBid - fee;
  const locked = netProceeds - opts.entryPrice;

  if (opts.bestBid >= holdTarget && locked >= 0) {
    return {
      id: "CASH_OUT",
      code: "CSH",
      label: "CASH OUT",
      cashOutPrice: Number(opts.bestBid.toFixed(4)),
      lockedEdge: Number(locked.toFixed(4)),
      reason: `Bid ${(opts.bestBid * 100).toFixed(0)}¢ ≥ hold target · lock ${(locked * 100).toFixed(1)}¢/ct`,
    };
  }

  if (locked >= minLock) {
    return {
      id: "CASH_OUT",
      code: "CSH",
      label: "CASH OUT",
      cashOutPrice: Number(opts.bestBid.toFixed(4)),
      lockedEdge: Number(locked.toFixed(4)),
      reason: `Lock ${(locked * 100).toFixed(1)}¢/ct ≥ min ${(minLock * 100).toFixed(1)}¢ · sell @ ${(opts.bestBid * 100).toFixed(0)}¢`,
    };
  }

  return {
    id: "HOLD",
    code: "HLD",
    label: "HOLD",
    cashOutPrice: null,
    lockedEdge: Number(locked.toFixed(4)),
    reason: `Locked ${(locked * 100).toFixed(1)}¢/ct under min · hold`,
  };
}

/** Compose badge string for logs */
export function formatTag(tag: CashOutTag): string {
  return `[${tag.code}] ${tag.label}`;
}
