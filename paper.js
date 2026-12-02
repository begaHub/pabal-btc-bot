// In-memory paper portfolio. State resets on restart (free hosts are ephemeral).
export class PaperPortfolio {
  constructor(startUsd) {
    this.startUsd = startUsd;
    this.usd = startUsd;
    this.btc = 0;
    this.trades = [];
  }
  apply(action, price) {
    if (action === "buy" && this.usd > 0) {
      this.btc = this.usd / price;
      this.trades.push({ side: "buy", price, usd: this.usd, at: new Date().toISOString() });
      this.usd = 0;
    } else if (action === "sell" && this.btc > 0) {
      this.usd = this.btc * price;
      this.trades.push({ side: "sell", price, usd: this.usd, at: new Date().toISOString() });
      this.btc = 0;
    }
  }
  equity(price) { return this.usd + this.btc * price; }
  summary(price) {
    const eq = this.equity(price);
    return {
      mode: "paper",
      usd: this.usd,
      btc: this.btc,
      equityUsd: eq,
      pnlPct: ((eq - this.startUsd) / this.startUsd) * 100,
      trades: this.trades.slice(-20),
    };
  }
}
