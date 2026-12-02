// Standard indicators (Wilder smoothing where applicable). Each returns the latest value or null.
const last = (a) => (a.length ? a[a.length - 1] : null);

export function rma(xs, n) {
  const out = new Array(xs.length).fill(null);
  if (xs.length < n) return out;
  let r = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = r;
  for (let i = n; i < xs.length; i++) { r = (r * (n - 1) + xs[i]) / n; out[i] = r; }
  return out;
}

export function emaSeries(xs, n) {
  const out = new Array(xs.length).fill(null);
  if (xs.length < n) return out;
  const k = 2 / (n + 1);
  let e = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  for (let i = n; i < xs.length; i++) { e = xs[i] * k + e * (1 - k); out[i] = e; }
  return out;
}
export const ema = (xs, n) => last(emaSeries(xs, n));

export function rsi(closes, n = 14) {
  const g = [], l = [];
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    g.push(Math.max(d, 0)); l.push(Math.max(-d, 0));
  }
  const ag = last(rma(g, n)), al = last(rma(l, n));
  if (ag == null) return null;
  if (al === 0) return 100;
  return 100 - 100 / (1 + ag / al);
}

const trueRanges = (c) => {
  const tr = [];
  for (let i = 1; i < c.length; i++) {
    tr.push(Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
  }
  return tr;
};

export function atr(candles, n = 14) {
  return last(rma(trueRanges(candles), n));
}

export function adx(c, n = 14) {
  const pdm = [], mdm = [];
  for (let i = 1; i < c.length; i++) {
    const up = c[i].high - c[i - 1].high, dn = c[i - 1].low - c[i].low;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  const str = rma(trueRanges(c), n), sp = rma(pdm, n), sm = rma(mdm, n);
  const dx = [];
  for (let i = 0; i < str.length; i++) {
    if (str[i] == null) continue;
    const pdi = (100 * sp[i]) / str[i], mdi = (100 * sm[i]) / str[i], s = pdi + mdi;
    dx.push(s === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / s);
  }
  return last(rma(dx, n));
}

export function macdHist(closes, fast = 12, slow = 26, sig = 9) {
  const f = emaSeries(closes, fast), s = emaSeries(closes, slow);
  const line = [];
  for (let i = 0; i < closes.length; i++) if (f[i] != null && s[i] != null) line.push(f[i] - s[i]);
  const signal = last(emaSeries(line, sig));
  return signal == null ? null : last(line) - signal;
}
