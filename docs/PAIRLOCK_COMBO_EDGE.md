# Pairlock Combo Edge Integration

This branch connects the existing **Liminal Edge** Kalshi marginal estimator to a separate BTC/ETH 15-minute combo research panel inside **PAIRLOCK**.

## What is reused

- `estimateLiminalP()` supplies each leg's marginal probability estimate.
- The existing historical calibration map is read as a qualification gate.
- Kalshi API authentication and market/orderbook methods are reused.
- Pairlock's dashboard is the shared control surface.

## What is added

- BTC and ETH 15-minute market discovery through the existing Kalshi client.
- Expiry matching: only BTC and ETH markets with the same close/expiration timestamp are paired.
- Live BTC/ETH dependence estimate from the last 120 Binance 1-minute log returns.
- Gaussian-copula joint probability simulation, a lower-dependence stress case with fat-tail scaling, and a 95% Wilson lower bound.
- A Combo Edge panel in the existing Pairlock dashboard.
- Read-only API route: `GET /api/kalshi/combo/scan`.

## Important model limits

1. Liminal Edge marginal probabilities are estimates derived from market prices and the existing historical calibration workflow. They are not independent external forecasts.
2. The BTC/ETH correlation estimate uses only 120 recent one-minute observations. It is a short sample and can change sharply.
3. The current stress scenario is a sensitivity test, not a statistically validated worst case.
4. A positive correlation lift versus the independent product is not an executable trading edge.
5. This branch does not request combo RFQs, compare against a real combo quote, accept quotes, place orders, or execute positions.
6. Calibration sample size below 100 blocks the status from advancing beyond `CALIBRATION_REQUIRED`.

A combo becomes evaluable for a real net edge only after a valid Kalshi combo market is created, an RFQ is requested, an executable quote is received, and the market-specific fee is verified. Until then the UI explicitly labels results `AWAITING_RFQ` and `PAPER ONLY`.

## Run

```powershell
npm install
npx tsc --noEmit
npm run dev
```

Open the Pairlock dashboard and use **Scan BTC / ETH Combos**.

API:

```bash
curl http://localhost:3000/api/kalshi/combo/scan
```

Kalshi demo remains the default environment. Do not switch to production credentials for this research panel.
