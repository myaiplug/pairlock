import { NextRequest, NextResponse } from "next/server";
import { listApprovals, updateApproval } from "@/lib/platform/approvals";
import { getPlatformState, canPlaceLiveOrder } from "@/lib/platform/mode";
import { getKalshiClient } from "@/lib/kalshi/client";
import { getRiskManager } from "@/lib/kalshi/risk";

export const dynamic = "force-dynamic";

export async function GET() {
  const items = await listApprovals();
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { id, action } = body as { id?: string; action?: string };
  if (!id || !action) {
    return NextResponse.json({ error: "id and action required" }, { status: 400 });
  }

  if (action === "reject") {
    const row = await updateApproval(id, { status: "rejected" });
    return NextResponse.json({ item: row });
  }

  if (action === "approve") {
    const platform = await getPlatformState();
    const gate = canPlaceLiveOrder(platform, true);
    if (!gate.ok) {
      return NextResponse.json({ error: gate.reason }, { status: 403 });
    }

    const items = await listApprovals();
    const pending = items.find((x) => x.id === id);
    if (!pending || pending.status !== "pending") {
      return NextResponse.json({ error: "not pending" }, { status: 404 });
    }

    const client = getKalshiClient();
    if (!client.hasAuth) {
      return NextResponse.json(
        { error: "Kalshi keys required for live placement" },
        { status: 400 }
      );
    }

    try {
      const order = await client.placeLimit({
        ticker: pending.ticker,
        side: pending.side,
        count: pending.contracts,
        price: String(pending.limitPrice),
      });
      const risk = getRiskManager();
      await risk.recordOpen({
        ticker: pending.ticker,
        side: pending.side,
        contracts: pending.contracts,
        entryPrice: pending.limitPrice,
        riskDollars: pending.contracts * pending.limitPrice,
        openedAt: Date.now(),
      });
      const row = await updateApproval(id, {
        status: "filled",
        orderId: String((order as any)?.order?.order_id ?? (order as any)?.order_id ?? ""),
      });
      return NextResponse.json({ item: row, order });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "order failed";
      const row = await updateApproval(id, { status: "error", error: msg });
      return NextResponse.json({ item: row, error: msg }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
