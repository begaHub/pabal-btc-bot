// Pure functions: easy to unit-test and backtest later.
export const sma = (xs, n) =>
  xs.length < n ? null : xs.slice(-n).reduce((a, b) => a + b, 0) / n;

// Returns "buy" | "sell" | "hold" based on a fast/slow SMA crossover.
export function signal(prices, fast, slow) {
  if (prices.length < slow + 1) return { action: "hold", reason: "warming up" };
  const prev = prices.slice(0, -1);
  const f0 = sma(prev, fast), s0 = sma(prev, slow);
  const f1 = sma(prices, fast), s1 = sma(prices, slow);
  if (f0 <= s0 && f1 > s1) return { action: "buy", reason: "fast SMA crossed above slow" };
  if (f0 >= s0 && f1 < s1) return { action: "sell", reason: "fast SMA crossed below slow" };
  return { action: "hold", reason: "no crossover" };
}
