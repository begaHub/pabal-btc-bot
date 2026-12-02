// Paper futures account: one position at a time, ATR stop / take-profit, risk-based sizing.
// Conservative fills: stop checked before take-profit within a candle; fees on both sides; no funding or slippage.
export const PAPER_DEFAULTS = {
  startUsd: 10000, riskPct: 1, maxLeverage: 3, feeRate: 0.0004, stopAtr: 2, tpAtr: 3,
};

export class PaperFutures {
  constructor(cfg = {}) {
    this.cfg = { ...PAPER_DEFAULTS, ...cfg };
    this.equity = this.cfg.startUsd; // realized, after fees
    this.pos = null;
    this.trades = [];
    this.peak = this.equity;
    this.maxDrawdownPct = 0;
  }

  onCandle(candle, a) {
    if (this.pos) {
      const p = this.pos;
      if (p.side === "long") {
        if (candle.low <= p.stop) this.close(p.stop, "stop", candle.closeTime);
        else if (candle.high >= p.tp) this.close(p.tp, "take_profit", candle.closeTime);
      } else {
        if (candle.high >= p.stop) this.close(p.stop, "stop", candle.closeTime);
        else if (candle.low <= p.tp) this.close(p.tp, "take_profit", candle.closeTime);
      }
      if (this.pos && a.trend && ((p.side === "long" && a.trend === "down") || (p.side === "short" && a.trend === "up"))) {
        this.close(candle.close, "trend_flip", candle.closeTime);
      }
    }
    if (!this.pos && a.side !== "flat" && a.atr) this.open(a.side, candle.close, a.atr, candle.closeTime);
    this.track(candle.close);
  }

  open(side, price, atr, time) {
    const { riskPct, maxLeverage, feeRate, stopAtr, tpAtr } = this.cfg;
    const stopDist = stopAtr * atr;
    let qty = (this.equity * (riskPct / 100)) / stopDist;
    qty = Math.min(qty, (this.equity * maxLeverage) / price);
    this.equity -= qty * price * feeRate;
    const dir = side === "long" ? 1 : -1;
    this.pos = { side, entry: price, qty, stop: price - dir * stopDist, tp: price + dir * tpAtr * atr, openedAt: time };
  }

  close(price, reason, time) {
    const p = this.pos;
    const dir = p.side === "long" ? 1 : -1;
    const gross = dir * (price - p.entry) * p.qty;
    const fee = p.qty * price * this.cfg.feeRate;
    this.equity += gross - fee;
    this.trades.push({ side: p.side, entry: p.entry, exit: price, pnl: gross - fee, reason, openedAt: p.openedAt, closedAt: time });
    this.pos = null;
  }

  unrealized(price) {
    if (!this.pos) return 0;
    return (this.pos.side === "long" ? 1 : -1) * (price - this.pos.entry) * this.pos.qty;
  }
  markEquity(price) { return this.equity + this.unrealized(price); }

  track(price) {
    const eq = this.markEquity(price);
    this.peak = Math.max(this.peak, eq);
    this.maxDrawdownPct = Math.max(this.maxDrawdownPct, ((this.peak - eq) / this.peak) * 100);
  }

  stats(price) {
    const wins = this.trades.filter((t) => t.pnl > 0), losses = this.trades.filter((t) => t.pnl <= 0);
    const gw = wins.reduce((s, t) => s + t.pnl, 0), gl = -losses.reduce((s, t) => s + t.pnl, 0);
    const eq = this.markEquity(price);
    return {
      mode: "paper",
      startUsd: this.cfg.startUsd,
      equityUsd: Math.round(eq * 100) / 100,
      returnPct: Math.round(((eq - this.cfg.startUsd) / this.cfg.startUsd) * 10000) / 100,
      trades: this.trades.length,
      longs: this.trades.filter((t) => t.side === "long").length,
      shorts: this.trades.filter((t) => t.side === "short").length,
      winRatePct: this.trades.length ? Math.round((wins.length / this.trades.length) * 1000) / 10 : null,
      profitFactor: gl > 0 ? Math.round((gw / gl) * 100) / 100 : null,
      maxDrawdownPct: Math.round(this.maxDrawdownPct * 100) / 100,
    };
  }

  summary(price) {
    return { ...this.stats(price), position: this.pos, recentTrades: this.trades.slice(-10) };
  }
}

export function runBacktest(candles, strategyCfg, paperCfg, analyze, warmup = 210) {
  const eng = new PaperFutures(paperCfg);
  for (let i = warmup; i < candles.length; i++) {
    eng.onCandle(candles[i], analyze(candles.slice(0, i + 1), strategyCfg));
  }
  const lastClose = candles[candles.length - 1]?.close ?? 0;
  return { ...eng.stats(lastClose), candles: Math.max(0, candles.length - warmup), from: candles[warmup]?.openTime ?? null, to: candles[candles.length - 1]?.openTime ?? null };
}
