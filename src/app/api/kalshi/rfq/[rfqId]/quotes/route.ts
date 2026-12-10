import { NextResponse } from "next/server";
import { getKalshiClient } from "@/lib/kalshi/client";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ rfqId: string }> };

export async function GET(_req: Request, context: RouteContext) {
  if (process.env.KALSHI_RFQ_ENABLED !== "true") {
    return NextResponse.json({ error: "Demo RFQ workflow is disabled." }, { status: 403 });
  }

  const client = getKalshiClient();
  if (client.environment !== "demo") {
    return NextResponse.json({ error: "Quote collection is restricted to Kalshi Demo." }, { status: 403 });
  }
  if (!client.hasAuth) {
    return NextResponse.json({ error: "Kalshi Demo credentials are not configured." }, { status: 503 });
  }

  const { rfqId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rfqId)) {
    return NextResponse.json({ error: "A valid RFQ UUID is required." }, { status: 400 });
  }

  try {
    const response = await client.listQuotes(rfqId);
    return NextResponse.json({
      quotes: response.quotes ?? [],
      cursor: response.cursor ?? null,
      rfqId,
      execution: "READ_ONLY_QUOTE_COLLECTION",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Kalshi quote collection failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
