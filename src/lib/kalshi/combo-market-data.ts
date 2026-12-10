type Candle = [number, number, number, number, number, number];

function logReturns(rows: Candle[]): Map<number, number> {
  const ordered = [...rows]
    .filter((row) => Number.isFinite(row[0]) && Number.isFinite(row[4]) && row[4] > 0)
    .sort((a, b) => a[0] - b[0]);
  const returns = new Map<number, number>();
  for (let i = 1; i < ordered.length; i++) {
    returns.set(ordered[i][0], Math.log(ordered[i][4] / ordered[i - 1][4]));
  }
  return returns;
}

async function fetchCoinbaseCandles(product: "BTC-USD" | "ETH-USD"): Promise<Candle[]> {
  const url = new URL(`https://api.exchange.coinbase.com/products/${product}/candles`);
  url.searchParams.set("granularity", "60");
  const response = await fetch(url.toString(), {
    cache: "no-store",
    headers: { Accept: "application/json", "User-Agent": "Pairlock/1.0" },
  });
  if (!response.ok) throw new Error(`Coinbase ${product} candles HTTP ${response.status}`);
  const rows = (await response.json()) as number[][];
  return rows
    .filter((row) => Array.isArray(row) && row.length >= 5)
    .map((row): Candle => [
      Number(row[0]), Number(row[1]), Number(row[2]), Number(row[3]),
      Number(row[4]), Number(row[5] ?? 0),
    ]);
}

function correlation(x: number[], y: number[]): number {
  const n = Math.min(120, x.length, y.length);
  if (n < 30) throw new Error("Insufficient aligned 1-minute BTC/ETH returns");
  const a = x.slice(-n);
  const b = y.slice(-n);
  const meanA = a.reduce((sum, value) => sum + value, 0) / n;
  const meanB = b.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    covariance += da * db;
    varianceA += da * da;
    varianceB += db * db;
  }
  if (varianceA === 0 || varianceB === 0) throw new Error("Zero variance in 1-minute return sample");
  return Math.max(-0.95, Math.min(0.95, covariance / Math.sqrt(varianceA * varianceB)));
}

export async function getBtcEthReturnCorrelation(): Promise<number> {
  const [btcRows, ethRows] = await Promise.all([
    fetchCoinbaseCandles("BTC-USD"),
    fetchCoinbaseCandles("ETH-USD"),
  ]);
  const btc = logReturns(btcRows);
  const eth = logReturns(ethRows);
  const timestamps = [...btc.keys()].filter((timestamp) => eth.has(timestamp)).sort((a, b) => a - b);
  const aligned = timestamps.slice(-120);
  return correlation(
    aligned.map((timestamp) => btc.get(timestamp)!),
    aligned.map((timestamp) => eth.get(timestamp)!),
  );
}
