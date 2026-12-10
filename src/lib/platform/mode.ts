/**
 * Pairlock platform mode.
 * PAPER = log decisions, no real orders.
 * LIVE = real orders only after explicit approval + liveArmed.
 */

import { readJson, writeJson } from "@/lib/kalshi/persist";

export type TradeMode = "paper" | "live";

export type PlatformState = {
  mode: TradeMode;
  /** Must be true AND mode=live AND human approval for each order */
  liveArmed: boolean;
  /** Require human click before any placeLimit */
  requireApproval: boolean;
  paperTrades: number;
  paperWins: number;
  paperLosses: number;
  /** Only allow arming live after this many settled paper trades */
  minPaperTradesToArmLive: number;
  /** Optional Brier ceiling to arm live (null = ignore) */
  maxBrierToArmLive: number | null;
  updatedAt: number;
};

const KEY = "platform-mode";

const DEFAULTS: PlatformState = {
  mode: "paper",
  liveArmed: false,
  requireApproval: true,
  paperTrades: 0,
  paperWins: 0,
  paperLosses: 0,
  minPaperTradesToArmLive: 50,
  maxBrierToArmLive: 0.12,
  updatedAt: Date.now(),
};

export async function getPlatformState(): Promise<PlatformState> {
  const saved = await readJson<PlatformState>(KEY);
  return saved ? { ...DEFAULTS, ...saved } : { ...DEFAULTS };
}

export async function setPlatformState(
  patch: Partial<PlatformState>
): Promise<PlatformState> {
  const cur = await getPlatformState();
  const next: PlatformState = { ...cur, ...patch, updatedAt: Date.now() };

  // Safety: never arm live without paper floor
  if (next.liveArmed) {
    if (next.paperTrades < next.minPaperTradesToArmLive) {
      next.liveArmed = false;
    }
    if (next.mode !== "live") {
      next.liveArmed = false;
    }
  }

  await writeJson(KEY, next);
  return next;
}

/** Can the system submit a real Kalshi order right now? */
export function canPlaceLiveOrder(
  state: PlatformState,
  approved: boolean
): { ok: boolean; reason: string } {
  if (state.mode !== "live") {
    return { ok: false, reason: "Mode is PAPER — orders are simulated only" };
  }
  if (!state.liveArmed) {
    return {
      ok: false,
      reason: `Live not armed (need ${state.minPaperTradesToArmLive} paper trades; have ${state.paperTrades})`,
    };
  }
  if (state.requireApproval && !approved) {
    return { ok: false, reason: "Approval required — confirm in Approvals queue" };
  }
  return { ok: true, reason: "Live placement allowed" };
}

export function paperHitRate(state: PlatformState): number | null {
  const n = state.paperWins + state.paperLosses;
  if (n === 0) return null;
  return state.paperWins / n;
}
