# PAIRLOCK

**Trading intelligence platform** for prediction markets (Kalshi-first).

| Layer | Role |
|--------|------|
| **Liminal Edge** | Central assistant — scan, calibrate, risk, decide YES/SKIP |
| **Sniper** | Autonomous market-monitoring subsystem — cycles, queues TAKEs |
| **Platform mode** | PAPER by default · LIVE placement **approval-gated** until paper proves the model |

## Safety model

1. Default **PAPER** — decisions logged, no real orders.
2. **Sniper** can enqueue live candidates only when mode is live.
3. Human must **Approve** in the queue; `placeLimit` runs only then.
4. **Arm live** is blocked until `minPaperTradesToArmLive` (default 50) paper outcomes are recorded.
5. **Disarm** / daily risk kill-switch still apply.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000

Optional Kalshi keys in `.env.local`:

```
KALSHI_ENV=demo
KALSHI_KEY_ID=
KALSHI_PRIVATE_KEY_PEM=
```

## API surface

| Route | Purpose |
|-------|--------|
| `GET/POST /api/platform` | paper/live mode, arm/disarm |
| `GET/POST /api/sniper` | monitor status, run cycle, start/stop |
| `GET/POST /api/approvals` | approval queue · approve/reject live |
| `GET /api/kalshi/scan` | liminal desk scan |
| `GET/POST /api/kalshi/risk` | risk state machine |
| `GET/POST /api/kalshi/calibration` | reliability map |
| `GET /api/kalshi/status` | desk status |

Built in Louisville, KY.
