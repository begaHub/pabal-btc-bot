import { spawn } from "node:child_process";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { Wallet } from "ethers";
import { ema, rsi, adx, atr, macdHist } from "./indicators.js";
import { analyze, DEFAULTS } from "./strategy.js";
import { PaperFutures, runBacktest, PAPER_DEFAULTS } from "./paper.js";

const results = [];
const check = (name, fn) => {
  Promise.resolve().then(fn).then(() => { results.push(true); console.log("PASS", name); }, (e) => { results.push(false); console.log("FAIL", name, "-", e.message); });
};
const done = () => new Promise((r) => setTimeout(r, 0));

// ---- synthetic data (seeded, deterministic) ----
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function series(n, segments, seed = 7, start = 50000) {
  const r = rng(seed); const out = []; let p = start, t = 0;
  for (const { len, drift, noise } of segments) {
    for (let i = 0; i < len && out.length < n; i++) {
      const o = p; p = p * (1 + drift + (r() - 0.5) * 2 * noise);
      out.push({ openTime: t, closeTime: t + 14399999, open: o, close: p, high: Math.max(o, p) * (1 + r() * 0.004), low: Math.min(o, p) * (1 - r() * 0.004), volume: 1 });
      t += 14400000;
    }
  }
  return out;
}

// ---- indicators ----
check("ema of constant = constant", () => assert.ok(Math.abs(ema(Array(60).fill(5), 20) - 5) < 1e-9));
check("rsi of rising series = 100", () => assert.equal(rsi(Array.from({ length: 40 }, (_, i) => i + 1)), 100));
check("rsi of falling series ~ 0", () => assert.ok(rsi(Array.from({ length: 40 }, (_, i) => 100 - i)) < 1));
check("indicators null when short", () => { const c = series(10, [{ len: 10, drift: 0, noise: 0.01 }]); assert.equal(adx(c), null); assert.equal(atr(c), null); assert.equal(macdHist(c.map((x) => x.close)), null); });

// ---- strategy ----
const up = series(400, [{ len: 400, drift: 0.004, noise: 0.006 }]);
const down = series(400, [{ len: 400, drift: -0.004, noise: 0.006 }]);
const chop = series(400, [{ len: 400, drift: 0, noise: 0.01 }], 3);
check("warming up with few candles", () => assert.equal(analyze(up.slice(0, 50)).regime, "warming_up"));
check("strong uptrend -> trend up, never short", () => { const a = analyze(up); assert.equal(a.trend, "up"); assert.notEqual(a.side, "short"); });
check("strong downtrend -> trend down, never long", () => { const a = analyze(down); assert.equal(a.trend, "down"); assert.notEqual(a.side, "long"); });
check("ADX filter forces flat when threshold is impossible", () => assert.equal(analyze(up, { ...DEFAULTS, adxMin: 101 }).side, "flat"));

// ---- paper engine ----
check("long hits take-profit with correct pnl sign", () => {
  const e = new PaperFutures();
  e.open("long", 100, 2, 0); // stop 96, tp 106
  e.onCandle({ high: 107, low: 99, close: 106, closeTime: 1 }, { side: "flat", trend: "up", atr: 2 });
  assert.equal(e.trades[0].reason, "take_profit"); assert.ok(e.trades[0].pnl > 0); assert.equal(e.pos, null);
});
check("short hits stop with negative pnl", () => {
  const e = new PaperFutures();
  e.open("short", 100, 2, 0); // stop 104, tp 94
  e.onCandle({ high: 105, low: 99, close: 104, closeTime: 1 }, { side: "flat", trend: "down", atr: 2 });
  assert.equal(e.trades[0].reason, "stop"); assert.ok(e.trades[0].pnl < 0);
});
check("stop wins when stop and tp both hit in one candle", () => {
  const e = new PaperFutures(); e.open("long", 100, 2, 0);
  e.onCandle({ high: 110, low: 90, close: 100, closeTime: 1 }, { side: "flat", trend: "up", atr: 2 });
  assert.equal(e.trades[0].reason, "stop");
});
check("risk per trade ~ riskPct of equity at the stop", () => {
  const e = new PaperFutures({ maxLeverage: 100 }); e.open("long", 100, 2, 0);
  const risk = (100 - e.pos.stop) * e.pos.qty; assert.ok(Math.abs(risk - 100) < 1e-6); // 1% of 10,000
});
check("leverage cap limits notional", () => {
  const e = new PaperFutures({ maxLeverage: 1 }); e.open("long", 100, 0.01, 0);
  assert.ok(e.pos.qty * 100 <= PAPER_DEFAULTS.startUsd + 1e-6);
});
check("trend flip closes position", () => {
  const e = new PaperFutures(); e.open("long", 100, 2, 0);
  e.onCandle({ high: 101, low: 99, close: 100, closeTime: 1 }, { side: "flat", trend: "down", atr: 2 });
  assert.equal(e.trades[0].reason, "trend_flip");
});

// ---- backtest integrity on a trend-up / trend-down / chop mix ----
check("backtest runs, numbers are finite, drawdown sane", () => {
  const mixed = series(1000, [{ len: 250, drift: 0.003, noise: 0.008 }, { len: 250, drift: -0.003, noise: 0.008 }, { len: 250, drift: 0, noise: 0.01 }, { len: 250, drift: 0.002, noise: 0.008 }], 11);
  const s = runBacktest(mixed, DEFAULTS, PAPER_DEFAULTS, analyze);
  for (const k of ["equityUsd", "returnPct", "maxDrawdownPct", "trades"]) assert.ok(Number.isFinite(s[k]), k);
  assert.ok(s.maxDrawdownPct >= 0 && s.maxDrawdownPct < 100);
  assert.equal(s.trades, s.longs + s.shorts);
  console.log("   backtest sample:", JSON.stringify({ trades: s.trades, longs: s.longs, shorts: s.shorts, returnPct: s.returnPct, maxDD: s.maxDrawdownPct }));
});

await done(); await new Promise((r) => setTimeout(r, 50));

// ---- server: Pabal contract ----
const wallet = Wallet.createRandom();
const PORT = 3999, base = `http://127.0.0.1:${PORT}`;
const srv = spawn("node", ["server.js"], { env: { ...process.env, PORT, NO_POLL: "1", PABAL_BROKER_ADDRESS: wallet.address }, stdio: "inherit" });
await new Promise((r) => setTimeout(r, 800));

async function signed(body, { agentId = 41, ts = Math.floor(Date.now() / 1000), key = wallet } = {}) {
  const raw = JSON.stringify(body);
  const h = crypto.createHash("sha256").update(raw).digest("hex");
  const keyId = wallet.address.toLowerCase();
  const sig = await key.signMessage(`${keyId}\n${ts}\n${agentId}\n${h}`);
  return fetch(`${base}/execute`, { method: "POST", headers: { "content-type": "application/json", "x-pabal-key-id": keyId, "x-pabal-timestamp": String(ts), "x-pabal-signature": sig }, body: raw });
}
const req = (action) => ({ agentId: 41, user: "0x0", request: { action, params: {} } });

check("health 2xx", async () => assert.ok((await fetch(`${base}/health`)).ok));
check("unsigned -> 4xx", async () => { const r = await fetch(`${base}/execute`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); assert.ok(r.status >= 400 && r.status < 500); });
check("signed ping -> 200 {ok:true}", async () => { const r = await signed(req("pabal.ping")); assert.equal(r.status, 200); assert.equal((await r.json()).ok, true); });
check("trading.signal -> 200", async () => assert.equal((await signed(req("trading.signal"))).status, 200));
check("trading.status -> 200", async () => assert.equal((await signed(req("trading.status"))).status, 200));
check("trading.backtest -> 503 until data loads", async () => assert.equal((await signed(req("trading.backtest"))).status, 503));
check("stale timestamp -> 401", async () => assert.equal((await signed(req("pabal.ping"), { ts: Math.floor(Date.now() / 1000) - 1000 })).status, 401));
check("wrong signer -> 401", async () => assert.equal((await signed(req("pabal.ping"), { key: Wallet.createRandom() })).status, 401));
check("unknown action -> 400", async () => assert.equal((await signed(req("nope.nope"))).status, 400));

await new Promise((r) => setTimeout(r, 1500));
srv.kill();
process.exit(results.every(Boolean) ? 0 : 1);
