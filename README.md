# pairlock

PAIRLOCK paper desk + **Liminal Edge** Kalshi incremental sniper.

## Quick start

```powershell
git clone https://github.com/myaiplug/pairlock.git
cd pairlock
npm install
npm run dev
```

Open http://localhost:3000

### Link a real Kalshi account (demo first)

1. Create demo account: https://demo.kalshi.co/
2. Account → API Keys → create key → save **Key ID** + **PEM**
3. `.env.local`:

```
KALSHI_ENV=demo
KALSHI_KEY_ID=your-uuid
KALSHI_PRIVATE_KEY_PEM=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
```

4. Restart `npm run dev`. Dashboard **Scan Markets** should report `auth=on`.

Production: https://kalshi.com/ + `KALSHI_ENV=production` (separate keys; never mix demo/prod).

Docs: [API keys](https://docs.kalshi.com/getting_started/api_keys) · [Demo env](https://docs.kalshi.com/getting_started/demo_env)

## Local API examples

With the server running:

```bash
# Risk + calibration + recent decisions
curl http://localhost:3000/api/kalshi/status

# Liminal scan (public markets; auth optional)
curl http://localhost:3000/api/kalshi/scan

# Risk state
curl http://localhost:3000/api/kalshi/risk

# Kill trading for the day
curl -X POST http://localhost:3000/api/kalshi/risk -H "Content-Type: application/json" -d "{\"action\":\"kill\",\"reason\":\"manual\"}"

# Reset day / clear kill
curl -X POST http://localhost:3000/api/kalshi/risk -H "Content-Type: application/json" -d "{\"action\":\"reset\"}"

# Rebuild calibration from settled markets
curl -X POST http://localhost:3000/api/kalshi/calibration
```

Empty `results: []` on scan means no open YES asks in the 0.85–0.98 band right now (filter is strict by design).

### Kalshi upstream (external)

| Env | REST base |
|-----|-----------|
| Demo | `https://external-api.demo.kalshi.co/trade-api/v2` |
| Prod | `https://external-api.kalshi.com/trade-api/v2` |

Examples (public, no key):

```bash
curl "https://external-api.kalshi.com/trade-api/v2/markets?status=open&limit=5"
curl "https://external-api.kalshi.com/trade-api/v2/markets/TICKER/orderbook"
```

Balance / orders require RSA-PSS or Ed25519 signed headers (see `src/lib/kalshi/auth.ts`).

## Combo Edge (Liminal Edge + Pairlock)

The dashboard includes a read-only BTC/ETH 15-minute combo research panel. It reuses Liminal Edge marginal estimates, matches Kalshi expiries, estimates recent BTC/ETH return correlation from Binance, and reports joint/stressed probabilities. It does **not** yet request RFQs or submit trades. See [Pairlock Combo Edge integration](docs/PAIRLOCK_COMBO_EDGE.md).

API: `GET /api/kalshi/combo/scan`

## Other prediction market APIs

| Venue | Best for | Read API | Trade |
|-------|----------|----------|--------|
| **Kalshi** | US regulated, liminal YES edges | Trade API v2 public markets | Key + RSA/Ed25519 |
| **Polymarket** | Crypto/global volume | Gamma + CLOB public | Wallet + CLOB sign |
| **Manifold** | Research / play-money bots | `api.manifold.markets/v0` public | API key |
| **PredictIt** | US politics snapshot | `predictit.org/api/marketdata/all/` read-only | No public trade API |

### Polymarket (public)

```bash
# Active markets
curl "https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=5"

# Order book for a token
curl "https://clob.polymarket.com/book?token_id=TOKEN_ID"
```

Docs: https://docs.polymarket.com/

### Manifold (public)

```bash
curl "https://api.manifold.markets/v0/markets?limit=5"
```

Docs: https://docs.manifold.markets/api

### PredictIt (read-only)

```bash
curl "https://www.predictit.org/api/marketdata/all/"
```

Heavy rate limits; not suitable as a primary liminal sniper feed.

## Stack map

| Module | Role |
|--------|------|
| `decision.ts` | Fee-aware net edge + fractional Kelly |
| `superforecast.ts` | Aggregation + calibrator |
| `historical-calibration.ts` | Settled markets → reliability |
| `risk.ts` + `persist.ts` | Daily loss kill-switch |
| `auth.ts` + `client.ts` | Kalshi signing + REST |
| `LiminalDesk.tsx` | Dashboard + account links |

Built in Louisville, KY.
