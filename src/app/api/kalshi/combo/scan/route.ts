import { NextResponse } from "next/server";
import { getKalshiClient } from "@/lib/kalshi/client";
import { estimateLiminalCombo, type ComboLegInput } from "@/lib/kalshi/combo";
import { getBtcEthReturnCorrelation } from "@/lib/kalshi/combo-market-data";
import { readJson, writeJson } from "@/lib/kalshi/persist";
import { loadCalibratorFromDisk } from "@/lib/kalshi/superforecast";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Market = {
  ticker: string;
  title?: string;
  subtitle?: string;
  close_time?: string;
  expected_expiration_time?: string;
  expiration_time?: string;
  status?: string;
  market_type?: string;
};

function closeTime(market: Market): string | null {
  return market.close_time ?? market.expected_expiration_time ?? market.expiration_time ?? null;
}

async function loadLegs(
  asset: "BTC" | "ETH",
  seriesTicker: string
): Promise<ComboLegInput[]> {
  const client = getKalshiClient();
  const { markets } = await client.getMarkets({
    status: "open",
    limit: 100,
    series_ticker: seriesTicker,
  });
  const out: ComboLegInput[] = [];
  for (const market of (markets ?? []) as Market[]) {
    if (!market.ticker || (market.market_type && market.market_type !== "binary")) continue;
    const expiry = closeTime(market);
    if (!expiry) continue;
    let ask: number | null = null;
    try {
      ask = await client.bestYesAsk(market.ticker);
    } catch {
      continue;
    }
    if (ask == null || ask < 0.85 || ask > 0.98) continue;
    out.push({
      ticker: market.ticker,
      title: market.title ?? market.subtitle ?? market.ticker,
      ask,
      closeTime: expiry,
      asset,
    });
  }
  return out;
}

export async function GET() {
  try {
    const [btcLegs, ethLegs, correlation] = await Promise.all([
      loadLegs("BTC", "KXBTC15M"),
      loadLegs("ETH", "KXETH15M"),
      getBtcEthReturnCorrelation(),
    ]);
    const calibration = await readJson<{ n?: number; overallBrier?: number }>("calibration-map");
    await loadCalibratorFromDisk();
    const calibrationN = calibration?.n ?? 0;
    const ethByExpiry = new Map(ethLegs.map((leg) => [leg.closeTime, leg]));
    const results = [];
    for (const btc of btcLegs) {
      const eth = ethByExpiry.get(btc.closeTime);
      if (!eth) continue;
      results.push(
        estimateLiminalCombo([btc, eth], correlation, calibrationN)
      );
    }
    results.sort((a, b) => b.correlationLift - a.correlationLift);
    const payload = {
      scannedAt: new Date().toISOString(),
      environment: getKalshiClient().environment,
      auth: getKalshiClient().hasAuth,
      correlation,
      correlationSource: "Coinbase BTC-USD/ETH-USD 1-minute log returns, last 120 aligned observations",
      calibration: {
        loaded: calibrationN > 0,
        n: calibrationN,
        overallBrier: calibration?.overallBrier ?? null,
        minimumRequired: 100,
      },
      count: results.length,
      results,
      execution: "PAPER_ONLY_NO_RFQ_REQUESTED",
      note: "The scan estimates marginal and joint probabilities. An executable combo quote and verified market-specific fee are still required before a net edge can be calculated. No quote is accepted and no order is placed.",
    };
    await writeJson("combo-scan-latest", payload);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Combo scan failed";
    return NextResponse.json(
      { error: message, execution: "PAPER_ONLY_NO_ORDERS" },
      { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
