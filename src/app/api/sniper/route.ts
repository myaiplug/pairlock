import { NextRequest, NextResponse } from "next/server";
import {
  runSniper,
  getMonitorState,
  setMonitorState,
} from "@/lib/sniper";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const statusOnly = req.nextUrl.searchParams.get("status") === "1";
  if (statusOnly) {
    const mon = await getMonitorState();
    return NextResponse.json(mon);
  }

  const minNet = Number(req.nextUrl.searchParams.get("minNet") ?? "0.008");
  try {
    const report = await runSniper({
      minNet: Number.isFinite(minNet) ? minNet : 0.008,
    });
    return NextResponse.json(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sniper failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = body.action as string;

  if (action === "start") {
    const intervalSec = Number(body.intervalSec ?? 900);
    const mon = await setMonitorState({
      running: true,
      intervalSec: Number.isFinite(intervalSec) ? intervalSec : 900,
    });
    // One cycle immediately; cron/client should re-hit GET on interval
    const report = await runSniper({});
    return NextResponse.json({ monitor: mon, report });
  }

  if (action === "stop") {
    const mon = await setMonitorState({ running: false });
    return NextResponse.json({ monitor: mon });
  }

  if (action === "cycle") {
    const report = await runSniper({});
    return NextResponse.json({ report });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
