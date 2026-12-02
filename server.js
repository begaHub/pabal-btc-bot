import express from "express";
import { analyze, DEFAULTS } from "./strategy.js";
import { PaperFutures, runBacktest } from "./paper.js";
import { verifyPabalRequest } from "./pabal.js";

const env = process.env;
const PORT = env.PORT || 3000;
const BROKER = env.PABAL_BROKER_ADDRESS;
const PINNED_AGENT_ID = env.PABAL_AGENT_ID ? Number(env.PABAL_AGENT_ID) : null;
const SYMBOL = env.SYMBOL || "BTCUSDT";
const INTERVAL = env.INTERVAL || "4h";
const KLINES_URL = env.KLINES_URL || "https://fapi.binance.com/fapi/v1/klines"; // Binance USDⓈ-M futures
const POLL_MS = Number(env.POLL_MS || 5 * 60_000);

const strategyCfg = { ...DEFAULTS, adxMin: Number(env.ADX_MIN || DEFAULTS.adxMin) };
const paperCfg = {
  startUsd: Number(env.START_USD || 10000),
  riskPct: Number(env.RISK_PCT || 1),
  maxLeverage: Number(env.MAX_LEVERAGE || 3),
  feeRate: Number(env.FEE_RATE || 0.0004),
  stopAtr: Number(env.STOP_ATR || 2),
  tpAtr: Number(env.TP_ATR || 3),
};

let candles = [];          // closed candles only
let lastProcessed = null;  // openTime of the last candle fed to the live engine
let engine = new PaperFutures(paperCfg);
let current = { regime: "warming_up", side: "flat", reason: "no data yet" };
let backtestCache = { at: 0, result: null };
let lastError = null;

async function fetchClosedCandles() {
  const url = `${KLINES_URL}?symbol=${SYMBOL}&interval=${INTERVAL}&limit=1000`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`klines HTTP ${r.status}`);
  const rows = await r.json();
  const now = Date.now();
  return rows
    .filter((k) => Number(k[6]) < now) // drop the in-progress candle
    .map((k) => ({ openTime: Number(k[0]), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], closeTime: Number(k[6]) }));
}

async function tick() {
  try {
    const fresh = await fetchClosedCandles();
    if (!fresh.length) return;
    candles = fresh;
    if (lastProcessed === null) {
      lastProcessed = candles[candles.length - 1].openTime; // forward paper trading: start flat at the latest candle
    } else {
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        if (c.openTime <= lastProcessed) continue;
        engine.onCandle(c, analyze(candles.slice(0, i + 1), strategyCfg));
        lastProcessed = c.openTime;
      }
    }
    current = analyze(candles, strategyCfg);
    lastError = null;
  } catch (e) {
    lastError = e.message;
    console.error("tick failed:", e.message);
  }
}
if (env.NO_POLL !== "1") { tick(); setInterval(tick, POLL_MS); }

const round = (x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x);
const lastClose = () => candles[candles.length - 1]?.close ?? 0;

const app = express();
app.get("/health", (_req, res) => res.json({ ok: true, candles: candles.length, lastError }));

app.post("/execute", express.raw({ type: "*/*", limit: "100kb" }), (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!req.headers["x-pabal-signature"]) return res.status(401).json({ error: "missing_signature_headers" });

  let call;
  try { call = JSON.parse(rawBody.toString("utf8")); }
  catch { return res.status(400).json({ error: "invalid_json" }); }

  if (PINNED_AGENT_ID !== null && Number(call.agentId) !== PINNED_AGENT_ID) {
    return res.status(401).json({ error: "agent_mismatch" });
  }
  const v = verifyPabalRequest({ headers: req.headers, rawBody, agentId: PINNED_AGENT_ID ?? call.agentId, brokerAddress: BROKER });
  if (!v.ok) return res.status(401).json({ error: v.reason });

  const action = call.request?.action;
  const meta = { pair: "BTC/USDT", market: "USDⓈ-M futures", timeframe: INTERVAL, mode: "paper" };

  if (action === "pabal.ping") return res.json({ ok: true });

  if (action === "trading.signal") {
    const { regime, trend, side, reason, close, rsi, adx, atr, ema50, ema200, macdHist } = current;
    return res.json({ ...meta, regime, trend, side, reason, close: round(close), rsi: round(rsi), adx: round(adx), atr: round(atr), ema50: round(ema50), ema200: round(ema200), macdHist: round(macdHist), openPosition: engine.pos });
  }
  if (action === "trading.status") {
    return res.json({ ...meta, ...engine.summary(lastClose()) });
  }
  if (action === "trading.backtest") {
    if (candles.length < 260) return res.status(503).json({ error: "not_enough_candles_yet" });
    if (!backtestCache.result || Date.now() - backtestCache.at > 60 * 60_000) {
      backtestCache = { at: Date.now(), result: runBacktest(candles, strategyCfg, paperCfg, analyze) };
    }
    return res.json({ ...meta, ...backtestCache.result, note: "closed-candle fills, fees included, no slippage or funding; not a forecast" });
  }
  res.status(400).json({ error: `unknown_action: ${action}` });
});

app.listen(PORT, () => console.log(`pabal btc futures paper agent listening on :${PORT}`));
