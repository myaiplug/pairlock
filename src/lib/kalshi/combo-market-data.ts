type BinanceKline = [number, string, string, string, string, string, ...unknown[]];

function logReturns(rows: BinanceKline[]): number[] {
  const closes = rows.map((row) => Number(row[4])).filter((value) => Number.isFinite(value) && value > 0);
  return closes.slice(1).map((value, index) => Math.log(value / closes[index]));
}

export async function getBtcEthReturnCorrelation(): Promise<number> {
  const fetchSeries = async (symbol: string) => {
    const url = new URL("https://api.binance.com/api/v3/klines");
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("interval", "1m");
    url.searchParams.set("limit", "121");
    const response = await fetch(url.toString(), { cache: "no-store" });
    if (!response.ok) throw new Error(`Binance ${symbol} klines HTTP ${response.status}`);
    return response.json() as Promise<BinanceKline[]>;
  };
  const [btcRows, ethRows] = await Promise.all([
    fetchSeries("BTCUSDT"),
    fetchSeries("ETHUSDT"),
  ]);
  const btc = logReturns(btcRows);
  const eth = logReturns(ethRows);
  const n = Math.min(btc.length, eth.length);
  if (n < 30) throw new Error("Insufficient aligned Binance 1-minute returns");
  const x = btc.slice(-n);
  const y = eth.slice(-n);
  const meanX = x.reduce((sum, value) => sum + value, 0) / n;
  const meanY = y.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }
  if (varianceX === 0 || varianceY === 0) throw new Error("Zero variance in Binance return sample");
  return Math.max(-0.95, Math.min(0.95, covariance / Math.sqrt(varianceX * varianceY)));
}
