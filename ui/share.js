// Challenge links: the venue, objective, seed, panic speed and barriers as a URL hash, e.g.
// #v=auditorium&m=balanced&s=211&p=2.0&b=17.6,7.4,0.5;16.1,9.2,0.4
// decode() never trusts the hash: unknown values fall back to defaults and numbers are clamped.
// Whether the barriers are legal in the venue is checked by the caller (P.legal).
(function (g) {
  'use strict';
  const VENUES = ['auditorium', 'hall', 'bend', 'pinch'], MODES = ['safety', 'balanced', 'speed'];
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r2 = (v) => Number(v.toFixed(2));

  function encode(s) {
    const b = s.circles.slice(0, 2).map((c) => [r2(c.x), r2(c.y), r2(c.r)].join(',')).join(';');
    return `#v=${s.presetId}&m=${s.mode}&s=${s.seed}&p=${s.speed.toFixed(1)}${b ? `&b=${b}` : ''}`;
  }

  function decode(hash) {
    if (typeof hash !== 'string' || hash.length < 4 || hash.length > 300) return null;
    const q = {};
    for (const part of hash.replace(/^#/, '').split('&')) { const i = part.indexOf('='); if (i > 0) q[part.slice(0, i)] = part.slice(i + 1); }
    if (!VENUES.includes(q.v)) return null;
    const num = (t, d) => { const n = Number(t); return t !== undefined && t !== '' && Number.isFinite(n) ? n : d; };
    const circles = [];
    for (const item of (q.b || '').split(';').slice(0, 2)) {
      if (!item) continue;
      const [x, y, r] = item.split(',').map(Number);
      if (![x, y, r].every(Number.isFinite)) return null;
      circles.push({ x: r2(clamp(x, 0, 100)), y: r2(clamp(y, 0, 100)), r: r2(clamp(r, 0.3, 0.6)) });
    }
    return {
      presetId: q.v,
      mode: MODES.includes(q.m) ? q.m : 'balanced',
      seed: Math.round(clamp(num(q.s, 211), 1, 9999)),
      speed: Math.round(clamp(num(q.p, 2.0), 1.5, 3.5) * 10) / 10,
      circles,
    };
  }

  g.ExitShare = { encode, decode, VENUES, MODES };
  if (typeof module !== 'undefined') module.exports = g.ExitShare;
})(globalThis);
