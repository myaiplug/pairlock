import { NextRequest, NextResponse } from "next/server";
import { getRiskManager } from "@/lib/kalshi/risk";

export const dynamic = "force-dynamic";

function sameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  return !!origin && origin === req.nextUrl.origin;
}

export async function GET() {
  const risk = getRiskManager();
  if (risk.getState().bankrollStartOfDay === 0) {
    await risk.init(1000);
  }
  return NextResponse.json(risk.getState(), {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST(req: NextRequest) {
  if (!sameOriginRequest(req)) {
    return NextResponse.json({ error: "Same-origin request required" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const risk = getRiskManager();
  const action = body.action as string;

  if (action === "kill") {
    risk.kill("Manual kill from Pairlock dashboard");
    return NextResponse.json(risk.getState(), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  if (action === "reset") {
    return NextResponse.json(
      { error: "Risk reset is disabled until authenticated admin controls are configured." },
      { status: 403 },
    );
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
