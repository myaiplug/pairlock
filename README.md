# pairlock

PAIRLOCK paper desk + **Liminal Edge** Kalshi incremental sniper.

## Quick start (local web instance)

**macOS / Linux**

```bash
git clone https://github.com/myaiplug/pairlock.git
cd pairlock
chmod +x scripts/install-and-run.sh
./scripts/install-and-run.sh
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/myaiplug/pairlock.git
cd pairlock
.\scripts\install-and-run.ps1
```

Then open http://localhost:3000 → **LIMINAL** tab.

Optional live (demo) trading: put Kalshi demo keys in `.env.local`

```
KALSHI_ENV=demo
KALSHI_KEY_ID=...
KALSHI_PRIVATE_KEY_PEM=-----BEGIN ...
```

## Liminal Edge stack

| Module | Role |
|--------|------|
| `src/lib/kalshi/decision.ts` | Fee-aware net edge + fractional Kelly |
| `superforecast.ts` | Aggregation + calibrator |
| `historical-calibration.ts` | Settled markets → reliability map |
| `risk.ts` + `persist.ts` | Daily loss kill-switch, open risk caps |
| `auth.ts` + `client.ts` | RSA-PSS / Ed25519 + markets / orderbook / place |
| `LiminalDesk.tsx` | Live dashboard |

### API

| Route | Purpose |
|-------|--------|
| `GET /api/kalshi/status` | Risk + calibration + decisions |
| `GET/POST /api/kalshi/risk` | Kill / reset day |
| `GET/POST /api/kalshi/calibration` | Refresh reliability map |
| `GET /api/kalshi/scan` | Scan open books → decide → risk gate |

## Deploy (Vercel)

A Vercel project **`pairlock-liminal`** exists on team *MyAiPlug's projects*.

Git import failed because the Vercel account cannot see `myaiplug/pairlock` yet. Fix once:

1. https://vercel.com/account/integrations → connect **GitHub** and grant access to **myaiplug/pairlock**
2. Vercel → pairlock-liminal → Settings → Git → connect `myaiplug/pairlock`
3. Deploy; set env `KALSHI_ENV=demo` (+ keys only if you want authenticated calls)

Or: **Import** the repo from the Vercel dashboard (one-click after GitHub is linked).

Built in Louisville, KY.
