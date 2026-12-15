// ExitLab proof page: fills the held-out tables and draws the faster-is-slower curve from the shipped data (ui/proof.js).
// Everything goes through textContent and createElement; no markup is built from strings.
(function () {
  'use strict';
  const PROOF = ExitProof;
  const $ = (id) => document.getElementById(id);
  const MINUS = '\u2212';
  const MODE = { safety: 'Cut crush', balanced: 'Balanced', speed: 'Exit time' };
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }

  function fillProofTable(body, venues) {
    const row = (cls, cells, head) => {
      const tr = el('tr', cls);
      cells.forEach((c, i) => { const td = el(i === 0 && head ? 'th' : 'td', i > 2 ? 'r num' : '', c); if (i === 0 && head) td.scope = 'row'; tr.append(td); });
      body.append(tr);
    };
    for (const v of venues) {
      const ctrl = v.id === 'pinch' ? 'control' : '';
      row(`zone ${ctrl} v-${v.id}`, [v.name, 'Empty room', 'no barrier', `${v.empty.time.toFixed(1)} s`, `${v.empty.smooth.toLocaleString('en-US')} N/m`, `${v.empty.injured.toFixed(1)}`], true);
      for (const r of v.rows) {
        row(ctrl, ['', MODE[r.mode], r.layout, `${r.time.replace('-', MINUS)} \u00b7 ${r.timeSeeds}`, `${r.pressure.replace('-', MINUS)} \u00b7 ${r.pressureSeeds}`, `${r.injured} \u00b7 ${r.injuredSeeds}`], false);
      }
    }
  }

  function drawCurve() {
    const NS = 'http://www.w3.org/2000/svg', svg = $('curve'), W = 360, H = 230, m = { l: 34, r: 34, t: 26, b: 36 };
    const mk = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; svg.append(n); return n; };
    const xs = (v) => m.l + (v - 1) / 4 * (W - m.l - m.r), yt = (v) => H - m.b - (v - 100) / 120 * (H - m.t - m.b), yi = (v) => H - m.b - v / 180 * (H - m.t - m.b);
    for (let s = 1; s <= 5; s++) { mk('line', { class: 'gridline', x1: xs(s), x2: xs(s), y1: m.t, y2: H - m.b }); mk('text', { x: xs(s), y: H - m.b + 13, 'text-anchor': 'middle' }, String(s)); }
    for (const t of [100, 160, 220]) { mk('line', { class: 'gridline', x1: m.l, x2: W - m.r, y1: yt(t), y2: yt(t) }); mk('text', { x: m.l - 5, y: yt(t) + 3, 'text-anchor': 'end', class: 'label-time' }, String(t)); }
    for (const t of [0, 90, 180]) mk('text', { x: W - m.r + 5, y: yi(t) + 3, class: 'label-inj' }, String(t));
    mk('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b });
    mk('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle' }, 'panic speed v0 (m/s)');
    mk('text', { x: 2, y: 12, class: 'label-time' }, 'time (s)');
    mk('text', { x: W - 2, y: 12, 'text-anchor': 'end', class: 'label-inj' }, 'injured');
    mk('polyline', { class: 'line-time', points: PROOF.CURVE.map((c) => `${xs(c.speed)},${yt(c.time)}`).join(' ') });
    mk('polyline', { class: 'line-inj', points: PROOF.CURVE.map((c) => `${xs(c.speed)},${yi(c.injured)}`).join(' ') });
    for (const c of PROOF.CURVE) {
      mk('circle', { class: 'dot-time', cx: xs(c.speed), cy: yt(c.time), r: 3 }).append(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${c.speed} m/s: ${c.time} s, ${c.injured} injured` }));
      mk('circle', { class: 'dot-inj', cx: xs(c.speed), cy: yi(c.injured), r: 2.5 });
    }
    mk('text', { x: xs(2) + 8, y: yt(124.8) + 26, class: 'label-time' }, 'fastest near 2 m/s');
  }

  // Win-rate intervals and door flow, both from the shipped held-out table (no new runs).
  const DOOR = { hall: { n: 200, w: 1.0 }, auditorium: { n: 200, w: 1.1 }, bend: { n: 180, w: 1.0 }, pinch: { n: 200, w: 1.0 } };
  function fillStats() {
    const ci = (s) => { const k = Number(s.split('/')[0]), [lo, hi] = ExitStats.clopperPearson(k, 10); return `${s} (${Math.round(lo * 100)}\u2013${Math.round(hi * 100)}%)`; };
    for (const v of PROOF.HELD_OUT) {
      for (const r of v.rows) {
        const tr = el('tr', v.id === 'pinch' ? 'control' : '');
        [v.name, MODE[r.mode], ci(r.timeSeeds), ci(r.pressureSeeds), ci(r.injuredSeeds)].forEach((c, i) => tr.append(el(i < 2 ? 'td' : 'td', i > 1 ? 'r num' : '', c)));
        $('ciBody').append(tr);
      }
      const d = DOOR[v.id], j = ExitStats.specificFlow(d.n, d.w, v.empty.time), tr = el('tr', v.id === 'pinch' ? 'control' : '');
      [v.name, String(d.n), d.w.toFixed(1), v.empty.time.toFixed(1), j.toFixed(2), j >= 1.5 && j <= 2.25 ? 'Yes' : 'No'].forEach((c, i) => tr.append(el('td', i > 0 && i < 5 ? 'r num' : '', c)));
      $('flowBody').append(tr);
    }
  }

  fillProofTable($('proofBody'), PROOF.HELD_OUT);
  fillStats();
  fillProofTable($('liveBody'), PROOF.LIVE || []);
  drawCurve();
})();
