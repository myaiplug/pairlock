import { NextRequest, NextResponse } from "next/server";
import { getKalshiClient } from "@/lib/kalshi/client";

export const dynamic = "force-dynamic";

function sameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  return !!origin && origin === req.nextUrl.origin;
}

export async function POST(req: NextRequest) {
  if (!sameOriginRequest(req)) {
    return NextResponse.json({ error: "Same-origin request required" }, { status: 403 });
  }
  if (process.env.KALSHI_RFQ_ENABLED !== "true") {
    return NextResponse.json({ error: "Demo RFQ workflow is disabled. Enable KALSHI_RFQ_ENABLED only after configuring Demo credentials." }, { status: 403 });
  }

  const client = getKalshiClient();
  if (client.environment !== "demo") {
    return NextResponse.json({ error: "This RFQ workflow is restricted to Kalshi Demo." }, { status: 403 });
  }
  if (!client.hasAuth) {
    return NextResponse.json({ error: "Kalshi Demo credentials are not configured." }, { status: 503 });
  }

  const body = await req.json().catch(() => null) as { marketTicker?: unknown; contractsFp?: unknown } | null;
  const marketTicker = typeof body?.marketTicker === "string" ? body.marketTicker.trim().toUpperCase() : "";
  const contractsFp = typeof body?.contractsFp === "string" ? body.contractsFp.trim() : "";

  if (!/^[A-Z0-9][A-Z0-9._-]{1,159}$/.test(marketTicker)) {
    return NextResponse.json({ error: "A valid existing Kalshi combo market ticker is required." }, { status: 400 });
  }
  if (!/^\\d+(?:\\.\\d{1,2})?$/.test(contractsFp) || Number(contractsFp) <= 0) {
    return NextResponse.json({ error: "Contracts must be a positive decimal with at most two decimal places." }, { status: 400 });
  }

  try {
    const response = await client.createRfq({ marketTicker, contractsFp });
    return NextResponse.json({
      rfq: response.rfq ?? response,
      execution: "DEMO_RFQ_CREATED_NO_ORDER",
      note: "An RFQ was created in Kalshi Demo. No quote was accepted and no order was placed.",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Kalshi RFQ request failed";
    return NextResponse.json({ error: message, execution: "NO_ORDER_PLACED" }, { status: 502 });
  }
}
