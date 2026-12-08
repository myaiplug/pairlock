import { NextRequest, NextResponse } from "next/server";
import { getRiskManager } from "@/lib/kalshi/risk";

export const dynamic = "force-dynamic";

export async function GET() {
  const risk = getRiskManager();
  // init with 0 if never started – dashboard will show zeros until real balance sync
  if (risk.getState().bankrollStartOfDay === 0) {
    await risk.init(1000); // paper default until live balance wired
  }
  return NextResponse.json(risk.getState());
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const risk = getRiskManager();
  const action = body.action as string;

  if (action === "kill") {
    risk.kill(body.reason ?? "Manual kill from dashboard");
    return NextResponse.json(risk.getState());
  }

  if (action === "reset") {
    const bankroll = Number(body.bankroll ?? risk.getState().currentBankroll ?? 1000);
    await risk.resetDay(bankroll);
    return NextResponse.json(risk.getState());
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
