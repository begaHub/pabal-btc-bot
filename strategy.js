// Hybrid Trend + Momentum on closed 4H candles. Pure function: candles in, analysis out.
import { ema, rsi, atr, adx, macdHist } from "./indicators.js";

export const DEFAULTS = {
  adxMin: 20,        // regime filter: below this the market is "ranging" and we stay flat
  rsiMaxLong: 75,    // don't chase overbought
  rsiMinShort: 25,   // don't chase oversold
};

export function analyze(candles, cfg = DEFAULTS) {
  const closes = candles.map((c) => c.close);
  const close = closes[closes.length - 1];
  const ind = {
    ema50: ema(closes, 50),
    ema200: ema(closes, 200),
    rsi: rsi(closes, 14),
    macdHist: macdHist(closes),
    adx: adx(candles, 14),
    atr: atr(candles, 14),
  };
  if (Object.values(ind).some((v) => v == null)) {
    return { regime: "warming_up", trend: null, side: "flat", reason: "not enough candles", close, ...ind };
  }
  const trend = ind.ema50 > ind.ema200 ? "up" : "down";
  const regime = ind.adx >= cfg.adxMin ? "trending" : "ranging";
  let side = "flat", reason = regime === "ranging" ? "ranging regime (low ADX)" : "no momentum confirmation";
  if (regime === "trending") {
    if (trend === "up" && close > ind.ema50 && ind.rsi > 50 && ind.rsi < cfg.rsiMaxLong && ind.macdHist > 0) {
      side = "long"; reason = "uptrend + bullish momentum";
    } else if (trend === "down" && close < ind.ema50 && ind.rsi < 50 && ind.rsi > cfg.rsiMinShort && ind.macdHist < 0) {
      side = "short"; reason = "downtrend + bearish momentum";
    }
  }
  return { regime, trend, side, reason, close, ...ind };
}
