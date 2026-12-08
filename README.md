# pairlock

PAIRLOCK paper desk + **Liminal Edge** Kalshi incremental sniper.

## Liminal Edge

High-probability (0.85–0.98) YES edges with:

- Fee-aware net edge + fractional Kelly (`src/lib/kalshi/decision.ts`)
- Superforecasting aggregation + historical calibration (`superforecast.ts`, `historical-calibration.ts`)
- Risk state machine with daily loss kill-switch + file persistence (`risk.ts`, `persist.ts`)
- Live dashboard tab **LIMINAL** (`src/components/LiminalDesk.tsx`)

### API

| Route | Method | Purpose |
|-------|--------|--------|
| `/api/kalshi/status` | GET | Risk + calibration + recent decisions |
| `/api/kalshi/risk` | GET / POST | State; POST `{ action: "kill" \| "reset" }` |
| `/api/kalshi/calibration` | GET / POST | Read map; POST refreshes from settled Kalshi markets |

Persistence lives in `data/` (gitignored): `risk-state.json`, `calibration-map.json`, `decision-log.json`.

### Run

```bash
npm install
npm run dev
```

Open the **LIMINAL** tab. Click **Recalibrate** once to build a reliability map from Kalshi historical settled markets (public endpoints, no key required for calibration).

Live order placement + WebSocket orderbook modules are designed next; keys stay out of the paper desk until you enable them via env.

Built with care in Louisville, KY.
