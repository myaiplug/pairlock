import { NextResponse } from "next/server";
import { loadCalibration } from "@/lib/kalshi/historical-calibration";
import { readJson } from "@/lib/kalshi/persist";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const map = await readJson<{
    bins: unknown[];
    overallBrier: number;
    n: number;
    generatedAt: number;
  }>("calibration-map");
  if (!map) {
    return NextResponse.json({ loaded: false, message: "No calibration map yet" });
  }
  return NextResponse.json({ loaded: true, ...map });
}

export async function POST() {
  try {
    const map = await loadCalibration({
      liminalOnly: true,
      maxMarketsPerSeries: 40,
    });
    return NextResponse.json({
      ok: true,
      n: map.n,
      overallBrier: map.overallBrier,
      bins: map.bins.length,
      generatedAt: map.generatedAt,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Calibration failed";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
