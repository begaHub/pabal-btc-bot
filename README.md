# pabal-btc-bot

BTC/USD **paper-trading** agent server for [Pabal](https://app.pabal.ai) on GIWA Sepolia testnet.
SMA-crossover signals from CoinGecko prices; simulated portfolio only. It holds no keys and moves no funds.

> Testnet experiment. Not financial advice.

## Endpoints
- `GET /health`
- `POST /execute` — actions `trading.signal`, `trading.status`

## Run
    npm install
    cp .env.example .env
    ALLOW_UNSIGNED_DEV=1 npm start     # local only

## Pabal setup block
    PABAL_ENDPOINT=https://<your-deployed-origin>
    PABAL_ACTIONS=trading.signal,trading.status
    PABAL_CUSTODY=no

Verify the exact format against https://app.pabal.ai/build.md.

## TODO
- [ ] Implement `verifyPabal` in `pabal.js` per build.md
- [ ] Confirm request/response shapes in `server.js`
- [ ] Backtest the strategy before any real-funds idea
