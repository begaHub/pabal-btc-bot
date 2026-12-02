import express from "express";
import { signal } from "./strategy.js";
import { PaperPortfolio } from "./paper.js";
import { verifyPabal } from "./pabal.js";

const PORT = process.env.PORT || 3000;
const FAST = Number(process.env.FAST_SMA || 5);
const SLOW = Number(process.env.SLOW_SMA || 20);
const portfolio = new PaperPortfolio(Number(process.env.START_USD || 10000));

const prices = [];
let last = { price: null, at: null, signal: { action: "hold", reason: "no data yet" } };

async function tick() {
  try {
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd");
    if (!r.ok) throw new Error(`CoinGecko ${r.status}`);
    const price = (await r.json()).bitcoin.usd;
    prices.push(price);
    if (prices.length > 500) prices.shift();
    const sig = signal(prices, FAST, SLOW);
    portfolio.apply(sig.action, price);
    last = { price, at: new Date().toISOString(), signal: sig };
  } catch (e) {
    console.error("tick failed:", e.message);
  }
}
tick();
setInterval(tick, 60_000);

const app = express();

app.get("/health", (_req, res) => res.json({ ok: true, samples: prices.length }));

// Pabal signs the exact bytes, so keep the body raw.
app.post("/execute", express.raw({ type: "*/*", limit: "100kb" }), (req, res) => {
  if (!verifyPabal(req)) return res.status(401).json({ error: "invalid signature" });

  let call;
  try { call = JSON.parse(req.body.toString("utf8")); }
  catch { return res.status(400).json({ error: "invalid json" }); }

  // TODO: confirm the real field name for the action in build.md.
  const action = call.action ?? call.name;

  if (action === "trading.signal") {
    return res.json({ pair: "BTC/USD", mode: "paper", ...last });
  }
  if (action === "trading.status") {
    return res.json({ pair: "BTC/USD", ...portfolio.summary(last.price ?? 0), asOf: last.at });
  }
  res.status(400).json({ error: `unknown action: ${action}` });
});

app.listen(PORT, () => console.log(`pabal-btc-bot listening on :${PORT}`));
