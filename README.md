# pairlock

PAIRLOCK paper desk + **Liminal Edge** Kalshi research and RFQ workstation.

## Quick start

```powershell
git clone https://github.com/myaiplug/pairlock.git
cd pairlock
npm install
npm run dev
```

Open http://localhost:3000

### Link a Kalshi Demo account

1. Create a demo account: https://demo.kalshi.co/
2. Account → API Keys → create a key → save the Key ID and PEM.
3. Add these values to `.env.local`:

```dotenv
KALSHI_ENV=demo
KALSHI_KEY_ID=your-demo-key-id
KALSHI_PRIVATE_KEY_PEM="-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----"
KALSHI_RFQ_ENABLED=true
```

4. Restart the app. The market scanner can read public market data without credentials. RFQ creation and quote collection require valid Demo credentials and the explicit `KALSHI_RFQ_ENABLED=true` gate.

Never commit `.env.local`, private keys, or API credentials. Do not configure production credentials for the demo RFQ workflow.

## Pairlock / Liminal Edge / Sniper integration

Pairlock is the dashboard and control surface. Liminal Edge supplies calibrated marginal probability estimates and risk context. The Sniper repository supplies the combo research workflow, including multivariate market creation, RFQ creation, quote collection, simulation, and its SQLite research ledger.

The current Pairlock branch adds the authenticated Demo RFQ request and quote-read path:

- `GET /api/kalshi/combo/scan`: BTC/ETH probability scan, matching expiries and stressing correlation.
- `POST /api/kalshi/rfq`: create a Demo RFQ for an existing combo market ticker.
- `GET /api/kalshi/rfq/:rfqId/quotes`: collect quotes on an RFQ created by the authenticated account.

The RFQ UI requires a manual confirmation checkbox. It creates an RFQ only. It does not create a combo market, submit a quote, accept a quote, confirm a quote, or place an order. Use the Sniper CLI to discover markets and create the multivariate combo market first, then paste its returned market ticker into Pairlock.

### Local API examples

```bash
curl http://localhost:3000/api/kalshi/combo/scan

curl -X POST http://localhost:3000/api/kalshi/rfq \
  -H "Content-Type: application/json" \
  -d '{"marketTicker":"YOUR_EXISTING_COMBO_TICKER","contractsFp":"1.00"}'

curl http://localhost:3000/api/kalshi/rfq/YOUR_RFQ_UUID/quotes
```

The RFQ endpoint is disabled unless `KALSHI_RFQ_ENABLED=true`, requires authenticated Demo credentials, and rejects production mode. Quote collection is read-only. Live order submission remains independently disabled unless a separate reviewed release changes the existing order gate.

## Correlation methodology

The current correlation estimator aligns Coinbase BTC-USD and ETH-USD one-minute log returns and uses at most the latest 120 common timestamps. This is a short-horizon sensitivity input, not a stable correlation forecast. The dashboard reports the sample source and does not treat correlation lift as executable edge.

## Model and execution limits

- Marginal probabilities come from the existing Liminal Edge model and historical calibration workflow. They are not independent external forecasts.
- Calibration below 100 settled observations blocks the model from advancing beyond `CALIBRATION_REQUIRED`.
- The stress scenario is a sensitivity test, not a statistically validated worst case.
- An RFQ response is not a fill. Quote price semantics, contract sizing, liquidity, and the market-specific fee schedule must be verified before a net-edge calculation.
- No RFQ quote is accepted, no quote is confirmed, and no order is placed by this workflow.
- Existing filesystem-backed research state may be ephemeral on serverless deployments. Do not treat it as a durable ledger.

## Development

```powershell
npm install
npx tsc --noEmit
npm run build
npm run dev
```

## Kalshi API environments

| Environment | REST base |
|---|---|
| Demo | `https://external-api.demo.kalshi.co/trade-api/v2` |
| Production | `https://external-api.kalshi.com/trade-api/v2` |

Keep Demo and production API keys separate. Do not switch the research workflow to production without a separate risk, credential, and execution review.
