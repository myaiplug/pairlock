import { NextResponse } from "next/server";
import { getRiskManager } from "@/lib/kalshi/risk";

export const dynamic = "force-dynamic";

/**
 * Fail closed until a durable, exchange-reconciled bankroll source is wired in.
 * A hard-coded bankroll is not a safe basis for risk limits.
 */
export async function GET() {
  const risk = getRiskManager();
  const state = risk.getState();
  if (state.bankrollStartOfDay <= 0 || state.currentBankroll <= 0) {
    return NextResponse.json({
      initialized: false,
      tradingEnabled: false,
      error: "Risk engine is not initialized. A verified production account balance and durable shared risk store are required.",
      state,
    }, {
      status: 503,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }
  return NextResponse.json({
    initialized: true,
    tradingEnabled: false,
    state,
    note: "Live order submission remains disabled until the production risk and reconciliation release is approved.",
  }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
