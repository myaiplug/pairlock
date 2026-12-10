import { NextRequest, NextResponse } from "next/server";
import {
  getPlatformState,
  setPlatformState,
  paperHitRate,
  type TradeMode,
} from "@/lib/platform/mode";

export const dynamic = "force-dynamic";

export async function GET() {
  const state = await getPlatformState();
  return NextResponse.json({
    ...state,
    paperHitRate: paperHitRate(state),
    canArmLive:
      state.paperTrades >= state.minPaperTradesToArmLive && state.mode === "live",
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = body.action as string;

  if (action === "setMode") {
    const mode = body.mode as TradeMode;
    if (mode !== "paper" && mode !== "live") {
      return NextResponse.json({ error: "mode must be paper|live" }, { status: 400 });
    }
    const state = await setPlatformState({
      mode,
      liveArmed: mode === "paper" ? false : undefined,
    });
    return NextResponse.json(state);
  }

  if (action === "armLive") {
    const cur = await getPlatformState();
    if (cur.paperTrades < cur.minPaperTradesToArmLive) {
      return NextResponse.json(
        {
          error: `Need ${cur.minPaperTradesToArmLive} paper trades first (have ${cur.paperTrades})`,
        },
        { status: 400 }
      );
    }
    const state = await setPlatformState({ mode: "live", liveArmed: true });
    return NextResponse.json(state);
  }

  if (action === "disarm") {
    const state = await setPlatformState({ liveArmed: false });
    return NextResponse.json(state);
  }

  if (action === "recordPaper") {
    const cur = await getPlatformState();
    const win = !!body.win;
    const state = await setPlatformState({
      paperTrades: cur.paperTrades + 1,
      paperWins: cur.paperWins + (win ? 1 : 0),
      paperLosses: cur.paperLosses + (win ? 0 : 1),
    });
    return NextResponse.json(state);
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
