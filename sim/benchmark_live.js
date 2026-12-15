// Phase 4A honesty check: what the LIVE browser search (the budget behind the "Evolve layout" button) gets on the
// held-out seeds 211-220, in Safety and Balanced modes. Same budget as ui/app.js LIVE and sim/benchmark_phase2.js LIVE:
// 5 initial probes, 6 candidates per generation, 3 generations, 1 training seed (1), 1 check seed (11).
// `node sim/benchmark_live.js` -> prints a table and writes sim/live-211-220.json. Nothing is tuned here.
const fs = require('node:fs'), path = require('node:path');
const S = require('./engine.js'), P = require('./presets.js'), O = require('./optimizer.js');
const { createPool } = require('./pool.js');

const HELD = Array.from({ length: 10 }, (_, i) => 211 + i);
const LIVE = { barriers: 2, popSize: 6, initial: 5, generations: 3, trainSeeds: [1], verifySeeds: [11], finalists: 2, windowSec: 40, markSec: 8, minGain: 0.03 };
const MODES = ['safety', 'balanced'];
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const col = (rs, k) => rs.map((r) => r[k]);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const layoutText = (l) => (l.length ? l.map((c) => `(${c.x.toFixed(1)}, ${c.y.toFixed(1)}, r ${c.r.toFixed(2)})`).join(' + ') : 'no barrier');

(async () => {
  const t0 = Date.now(), pool = createPool();
  console.log(`workers ${pool.size}, node ${process.version}, dt ${S.P.dt}, v0 ${P.DEFAULT_SPEED}`);
  console.log(`live budget: ${JSON.stringify(LIVE)}; held-out seeds ${HELD[0]}-${HELD.at(-1)}`);
  const evaluator = (preset) => (items) => Promise.all(items.map(({ circles, seed, cap, mark }) => pool.run(P.makeConfig(preset, circles, seed), cap ?? 300, mark ?? 0)));

  console.log('\n== Live-budget searches ==');
  const found = {};
  await Promise.all(P.PRESETS.flatMap((preset) => MODES.map(async (mode) => {
    const r = await O.optimize({ ...LIVE, preset, mode, seed: 1, evaluateMany: evaluator(preset) });
    (found[preset.id] ??= {})[mode] = r;
    console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s] ${preset.id} ${mode} verify ${r.verifiedScore.toFixed(3)} ${r.recommended ? 'recommended' : 'ABSTAINED'} ${layoutText(r.layout)}`);
  })));

  console.log(`\n== Held-out seeds ${HELD[0]}-${HELD.at(-1)}, full evacuations ==`);
  const out = [], all = [];
  for (const preset of P.PRESETS) {
    const run = (circles) => Promise.all(HELD.map((seed) => pool.run(P.makeConfig(preset, circles, seed))));
    const empty = await run([]);
    all.push(...empty);
    const entry = { id: preset.id, name: preset.name, empty: { time: +mean(col(empty, 'time')).toFixed(1), smooth: Math.round(mean(col(empty, 'smooth'))), injured: +mean(col(empty, 'injured')).toFixed(1) }, rows: [] };
    console.log(`\n-- ${preset.id}: empty time ${entry.empty.time} s, smoothed ${entry.empty.smooth} N/m, injured ${entry.empty.injured}`);
    for (const mode of MODES) {
      const f = found[preset.id][mode], layout = f.recommended ? f.layout : [];
      const rs = layout.length ? await run(layout) : empty;
      if (layout.length) all.push(...rs);
      const wins = (k) => (layout.length ? col(rs, k).filter((v, i) => v < col(empty, k)[i]).length : 0);
      const gain = (k) => (layout.length ? 1 - mean(col(rs, k)) / mean(col(empty, k)) : 0);
      const row = {
        mode, layout: layout.length ? `${layout.length} barrier${layout.length > 1 ? 's' : ''}` : 'abstained (no barrier)',
        time: pct(gain('time')), timeSeeds: `${wins('time')}/10`, pressure: pct(gain('smooth')), pressureSeeds: `${wins('smooth')}/10`,
        injured: mean(col(rs, 'injured')).toFixed(1), injuredSeeds: `${wins('injured')}/10`,
        injuredCut: pct(layout.length ? 1 - mean(col(rs, 'injured')) / mean(col(empty, 'injured')) : 0),
      };
      entry.rows.push(row);
      console.log(`${mode.padEnd(8)} ${layoutText(f.recommended ? f.layout : []).padEnd(58)} time ${row.time} (${row.timeSeeds}), smoothed ${row.pressure} lower (${row.pressureSeeds}), injured ${row.injured} = ${row.injuredCut} lower (${row.injuredSeeds})`);
    }
    out.push(entry);
  }
  const bad = all.filter((r) => r.nan || r.wallEscapes || r.stuck);
  console.log(`\nStability on these runs: ${all.length} runs, with NaN/wall escape/agents inside at cap: ${bad.length}`);
  fs.writeFileSync(path.join(__dirname, 'live-211-220.json'), JSON.stringify({ budget: LIVE, seeds: '211-220', speed: P.DEFAULT_SPEED, venues: out }, null, 1));
  console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s -> sim/live-211-220.json`);
  pool.close();
})();
