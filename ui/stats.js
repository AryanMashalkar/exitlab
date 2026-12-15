// Two small checks used on the proof page, computed from the held-out table already shipped (no new runs).
(function (g) {
  'use strict';
  // Exact (Clopper-Pearson) 95% interval for k successes in n trials, by bisection on the binomial tail.
  function choose(n, k) { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; }
  const pmf = (n, k, p) => choose(n, k) * p ** k * (1 - p) ** (n - k);
  const tailGE = (n, k, p) => { let s = 0; for (let i = k; i <= n; i++) s += pmf(n, i, p); return s; };
  function bisect(f, target) { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (f(mid) < target) lo = mid; else hi = mid; } return (lo + hi) / 2; }
  function clopperPearson(k, n, alpha = 0.05) {
    const lower = k === 0 ? 0 : bisect((p) => tailGE(n, k, p), alpha / 2);              // P(X >= k | p) rises with p
    const upper = k === n ? 1 : 1 - bisect((q) => tailGE(n, n - k, q), alpha / 2);      // same, mirrored
    return [lower, upper];
  }
  // Specific flow J_s = N / (w T): people per metre of door width per second. T includes the walk to the door,
  // so this is a lower bound on the flow while the door is busy.
  const specificFlow = (n, widthM, seconds) => n / (widthM * seconds);
  g.ExitStats = { clopperPearson, specificFlow };
  if (typeof module !== 'undefined') module.exports = g.ExitStats;
})(globalThis);
