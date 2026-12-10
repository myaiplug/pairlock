# Pairlock Combo Edge and Demo RFQ Integration

## Architecture

- **Pairlock** is the dashboard, market scanner, risk surface, and Demo RFQ request/quote-read interface.
- **Liminal Edge** provides the marginal probability estimate and calibration gate.
- **Crypto Day-Trading Sniper** provides the combo-market creation workflow, correlated terminal-price simulation, RFQ client, and research-ledger implementation.

## Current flow

1. Use the Sniper CLI to discover the open BTC/ETH 15-minute markets.
2. Create a multivariate event combo market using the correct collection ticker and selected market legs.
3. Copy the returned combo market ticker into Pairlock.
4. In Pairlock, confirm the Demo RFQ disclosure and request a fixed-point contract size.
5. Poll the quotes endpoint for responses to that RFQ.
6. Independently verify the quote side/price semantics, contract count, market fee schedule, and market status before calculating a net edge.

## Pairlock endpoints

### `GET /api/kalshi/combo/scan`

Read-only. Matches BTC and ETH binary markets by exact close timestamp, applies Liminal Edge marginal estimates, and estimates joint/stressed probability using the last 120 aligned Coinbase one-minute returns.

### `POST /api/kalshi/rfq`

Creates an RFQ in Kalshi Demo only. Required environment:

- `KALSHI_ENV=demo`
- `KALSHI_KEY_ID`
- `KALSHI_PRIVATE_KEY_PEM`
- `KALSHI_RFQ_ENABLED=true`

Request body:

```json
{
  "marketTicker": "EXISTING_COMBO_MARKET_TICKER",
  "contractsFp": "1.00"
}
```

The route requires a same-origin browser request, authenticated credentials, and the explicit RFQ feature gate. It rejects production mode. Kalshi's create-RFQ contract requires exactly one sizing mode; this implementation uses `contracts_fp` and sets `rest_remainder=false`.

### `GET /api/kalshi/rfq/:rfqId/quotes`

Read-only. Uses `rfq_user_filter=self` so the account only reads quotes against its own RFQs.

## Explicitly not implemented

- No combo-market creation from the Pairlock UI. Use the Sniper CLI workflow.
- No quote acceptance or confirmation.
- No order submission or execution.
- No net-edge decision based on RFQ quote fields. Quote semantics and market-specific fees must be independently verified first.
- No durable shared ledger across Vercel serverless instances. The Sniper SQLite ledger is appropriate for local research but must be moved to durable shared storage before production use.

## Safety

The RFQ feature is opt-in and disabled unless `KALSHI_RFQ_ENABLED=true`. It requires Demo mode and authenticated API credentials. Live order submission remains protected by the separate `KALSHI_LIVE_TRADING_ENABLED` gate and production-environment check. Never store private keys in source control.
