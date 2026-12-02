# BTC/USDT Futures Paper Agent (Pabal, GIWA testnet)

An AI-assisted trading system for USDⓈ-M futures. It combines 4H trend analysis, momentum indicators,
market-regime detection and adaptive (ATR-based) risk management to identify opportunities in both
bullish and bearish markets.

Built around systematic research, historical backtesting and paper trading, it aims to deliver
disciplined, data-driven decisions.

> Testnet experiment. Paper trading only: no keys, no custody, no real orders. Not financial advice.

## Core identity
- Strategy: Hybrid Trend + Momentum
- Market: BTC/USDT Futures (Binance USDⓈ-M klines)
- Timeframe: 4H, closed candles only
- Direction: Long & Short
- Phase: research, backtesting & paper trading

## Strategy rules (see `strategy.js`)
- **Trend:** EMA50 vs EMA200 sets the direction.
- **Regime:** ADX(14) >= `ADX_MIN` (default 20) = trending; otherwise stay flat.
- **Momentum:** long needs close > EMA50, RSI 50-75, MACD histogram > 0. Short is the mirror (RSI 25-50, histogram < 0).
- **Risk (see `paper.js`):** stop 2×ATR, take-profit 3×ATR, 1% equity risked per trade, leverage capped at 3×,
  fees 0.04% per side. Exits on stop, take-profit, or a trend flip. One position at a time.
- Backtest fills are at candle close, stop is checked before take-profit, and there is no slippage or funding.
  A backtest is not a forecast.

## Pabal actions
| Action | Returns |
|---|---|
| `trading.signal` | current regime, trend, indicators, long/short/flat call |
| `trading.status` | paper account: equity, open position, recent trades, stats |
| `trading.backtest` | stats over the last ~1000 closed 4H candles (cached 1h) |
| `pabal.ping` | reserved; `{ "ok": true }` |

## Run
    npm install
    npm test
    PABAL_BROKER_ADDRESS=0x... npm start

## Deploy
Public HTTPS host that never sleeps and keeps its hostname (approval is per origin). Variables: see `.env.example`.
`PABAL_BROKER_ADDRESS` = the `broker` value from https://app.pabal.ai/health.
Paper state is in memory and resets on restart.
If your host is region-blocked by Binance (HTTP 451), set `KLINES_URL` to a proxy that returns Binance-format klines.

## Pabal registration block
    PABAL_ENDPOINT=https://<your-stable-origin>
    PABAL_ACTIONS=trading.signal,trading.status,trading.backtest
    PABAL_CATEGORY=trading
    PABAL_CUSTODY=no
