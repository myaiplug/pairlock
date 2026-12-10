/**
 * Risk State Machine for Liminal Edge Sniper
 * Hard limits, daily loss kill-switch, open exposure tracking + persistence.
 */

import { readJson, writeJson } from "./persist";

export type RiskConfig = {
  maxRiskPerTrade: number;
  maxOpenRisk: number;
  maxDailyLoss: number;
  maxOpenPositions: number;
  minNetEdge: number;
  lossCooldownMs: number;
};

export const DEFAULT_RISK: RiskConfig = {
  maxRiskPerTrade: 0.0035,
  maxOpenRisk: 0.012,
  maxDailyLoss: 0.015,
  maxOpenPositions: 8,
  minNetEdge: 0.008,
  lossCooldownMs: 15 * 60 * 1000,
};

export type Position = {
  ticker: string;
  side: "yes" | "no";
  contracts: number;
  entryPrice: number;
  riskDollars: number;
  openedAt: number;
  clientOrderId?: string;
};

export type RiskState = {
  bankrollStartOfDay: number;
  currentBankroll: number;
  realizedPnlToday: number;
  openPositions: Position[];
  openRiskDollars: number;
  tradesToday: number;
  lastLossAt: number | null;
  killed: boolean;
  killReason: string | null;
  dayKey: string;
};

export type RiskCheckResult =
  | { allowed: true; maxContracts: number; reason: string }
  | { allowed: false; reason: string };

function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

const PERSIST_KEY = "risk-state";

export class RiskManager {
  private config: RiskConfig;
  private state: RiskState;

  constructor(config: Partial<RiskConfig> = {}) {
    this.config = { ...DEFAULT_RISK, ...config };
    this.state = {
      bankrollStartOfDay: 0,
      currentBankroll: 0,
      realizedPnlToday: 0,
      openPositions: [],
      openRiskDollars: 0,
      tradesToday: 0,
      lastLossAt: null,
      killed: false,
      killReason: null,
      dayKey: todayKey(),
    };
  }

  async init(currentBankrollDollars: number) {
    const saved = await readJson<RiskState>(PERSIST_KEY);
    if (saved) {
      const sameDay = saved.dayKey === todayKey();
      this.state = {
        ...saved,
        bankrollStartOfDay: sameDay ? saved.bankrollStartOfDay : currentBankrollDollars,
        currentBankroll: currentBankrollDollars,
        realizedPnlToday: sameDay ? saved.realizedPnlToday : 0,
        tradesToday: sameDay ? saved.tradesToday : 0,
        // Never discard open exposure or silently clear a kill switch at day rollover.
        openPositions: saved.openPositions ?? [],
        openRiskDollars: saved.openRiskDollars ?? 0,
        killed: saved.killed,
        killReason: saved.killReason,
        dayKey: todayKey(),
      };
      await this.save();
      return;
    }
    this.state = {
      bankrollStartOfDay: currentBankrollDollars,
      currentBankroll: currentBankrollDollars,
      realizedPnlToday: 0,
      openPositions: [],
      openRiskDollars: 0,
      tradesToday: 0,
      lastLossAt: null,
      killed: false,
      killReason: null,
      dayKey: todayKey(),
    };
    await this.save();
  }

  private async save() {
    await writeJson(PERSIST_KEY, this.state);
  }

  getState(): Readonly<RiskState> {
    return { ...this.state, openPositions: [...this.state.openPositions] };
  }

  kill(reason: string) {
    this.state.killed = true;
    this.state.killReason = reason;
    void this.save();
  }

  async resetDay(currentBankroll: number) {
    this.state = {
      bankrollStartOfDay: currentBankroll,
      currentBankroll,
      realizedPnlToday: 0,
      openPositions: [],
      openRiskDollars: 0,
      tradesToday: 0,
      lastLossAt: null,
      killed: false,
      killReason: null,
      dayKey: todayKey(),
    };
    await this.save();
  }

  check(params: {
    estP: number;
    bestAsk: number;
    netEdge: number;
    suggestedContracts: number;
    contractCost: number;
  }): RiskCheckResult {
    const now = Date.now();

    if (this.state.dayKey !== todayKey()) {
      this.state.dayKey = todayKey();
      this.state.realizedPnlToday = 0;
      this.state.tradesToday = 0;
      this.state.bankrollStartOfDay = this.state.currentBankroll;
      // A kill switch is latched. It requires an explicit, authenticated reset.
    }

    if (this.state.killed) {
      return { allowed: false, reason: `KILLED: ${this.state.killReason}` };
    }

    const dailyLossLimit = this.state.bankrollStartOfDay * this.config.maxDailyLoss;
    if (this.state.realizedPnlToday <= -dailyLossLimit) {
      this.kill(`Daily loss limit hit (${this.state.realizedPnlToday.toFixed(2)})`);
      return { allowed: false, reason: "Daily loss limit reached" };
    }

    if (
      this.state.lastLossAt &&
      now - this.state.lastLossAt < this.config.lossCooldownMs
    ) {
      return { allowed: false, reason: "Loss cooldown active" };
    }

    if (params.netEdge < this.config.minNetEdge) {
      return {
        allowed: false,
        reason: `Edge ${params.netEdge.toFixed(4)} < min ${this.config.minNetEdge}`,
      };
    }

    if (this.state.openPositions.length >= this.config.maxOpenPositions) {
      return { allowed: false, reason: "Max open positions reached" };
    }

    const maxRiskDollars = this.state.currentBankroll * this.config.maxRiskPerTrade;
    const riskPerContract = Math.max(params.contractCost, 0.01);
    const maxByPerTrade = Math.floor(maxRiskDollars / riskPerContract);

    const remainingOpenRisk =
      this.state.currentBankroll * this.config.maxOpenRisk - this.state.openRiskDollars;
    const maxByOpenRisk = Math.floor(remainingOpenRisk / riskPerContract);

    const maxContracts = Math.max(
      0,
      Math.min(params.suggestedContracts, maxByPerTrade, maxByOpenRisk)
    );

    if (maxContracts < 1) {
      return {
        allowed: false,
        reason: "Size capped to 0 (per-trade or open-risk limit)",
      };
    }

    return {
      allowed: true,
      maxContracts,
      reason: `OK – max ${maxContracts} contracts`,
    };
  }

  async recordOpen(pos: Position) {
    this.state.openPositions.push(pos);
    this.state.openRiskDollars += pos.riskDollars;
    this.state.tradesToday += 1;
    await this.save();
  }

  async recordClose(ticker: string, realizedPnl: number) {
    const idx = this.state.openPositions.findIndex((p) => p.ticker === ticker);
    if (idx >= 0) {
      const pos = this.state.openPositions[idx];
      this.state.openRiskDollars = Math.max(0, this.state.openRiskDollars - pos.riskDollars);
      this.state.openPositions.splice(idx, 1);
    }

    this.state.realizedPnlToday += realizedPnl;
    this.state.currentBankroll += realizedPnl;

    if (realizedPnl < 0) {
      this.state.lastLossAt = Date.now();
    }

    const dailyLossLimit = this.state.bankrollStartOfDay * this.config.maxDailyLoss;
    if (this.state.realizedPnlToday <= -dailyLossLimit) {
      this.kill(
        `Daily loss limit hit after close (${this.state.realizedPnlToday.toFixed(2)})`
      );
    }

    await this.save();
  }

  async syncBankroll(balanceDollars: number) {
    this.state.currentBankroll = balanceDollars;
    await this.save();
  }
}

/** Singleton for API routes / server components */
let _risk: RiskManager | null = null;

export function getRiskManager(config?: Partial<RiskConfig>): RiskManager {
  if (!_risk) _risk = new RiskManager(config);
  return _risk;
}
