// Phase 2 gate, see SPEC.md "SPEC v3". `node sim/benchmark_phase2.js`
const fs = require('node:fs'), path = require('node:path');
const S = require('./engine.js'), P = require('./presets.js'), O = require('./optimizer.js');
const { createPool } = require('./pool.js');

const HELD = Array.from({ length: 10 }, (_, i) => 211 + i);
// SPEC v3.2. Offline replay (precomputed.json) gets a bigger budget than the live browser search. Both: doorway probes, jam window from 8 s, full-run finalist checks.
const SEARCH = { barriers: 2, popSize: 8, initial: 12, generations: 3, trainSeeds: [1, 2, 3], verifySeeds: [11, 12, 13], finalists: 2, windowSec: 45, markSec: 8, minGain: 0.03 };
const LIVE = { barriers: 2, popSize: 6, initial: 5, generations: 3, trainSeeds: [1], verifySeeds: [11], finalists: 2, windowSec: 40, markSec: 8, minGain: 0.03 };
const stamp = (t0) => `[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s]`;
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const col = (rs, k) => rs.map((r) => r[k]);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const layoutText = (l) => (l.length ? l.map((c) => `(${c.x.toFixed(1)}, ${c.y.toFixed(1)}, r ${c.r.toFixed(2)})`).join(' + ') : 'no barrier');

(async () => {
  const t0 = Date.now(), pool = createPool();
  console.log(`workers ${pool.size}, node ${process.version}, dt ${S.P.dt}, v0 ${P.DEFAULT_SPEED}`);
  console.log(`offline search: ${JSON.stringify(SEARCH)}; live search: ${JSON.stringify(LIVE)}; held-out seeds ${HELD[0]}-${HELD.at(-1)}`);
  const evaluator = (preset) => (items) => Promise.all(items.map(({ circles, seed, cap, mark }) => pool.run(P.makeConfig(preset, circles, seed), cap ?? 300, mark ?? 0)));

  console.log('\n== Evolution (offline, worker pool) ==');
  const found = {};
  await Promise.all(P.PRESETS.flatMap((preset) => O.MODES.map(async (mode) => {
    const r = await O.optimize({ ...SEARCH, preset, mode, seed: 1, evaluateMany: evaluator(preset), onProgress: (e) => console.log(`${stamp(t0)} ${preset.id} ${mode} gen ${e.gen}/${e.totalGens} best ${e.bestScore.toFixed(3)} (${e.evaluatedCount} runs)`) });
    (found[preset.id] ??= {})[mode] = r;
    console.log(`${stamp(t0)} ${preset.id} ${mode} DONE verify ${r.verifiedScore.toFixed(3)} ${r.recommended ? 'recommended' : 'ABSTAINED (no reliable gain)'}`);
  })));
  for (const preset of P.PRESETS) for (const mode of O.MODES) {
    const r = found[preset.id][mode];
    console.log(`${preset.id.padEnd(10)} ${mode.padEnd(8)} ${(layoutText(r.layout) + (r.recommended ? '' : ' [abstained]')).padEnd(62)} search ${r.searchScore.toFixed(3)} verify ${r.verifiedScore.toFixed(3)}  ${r.evaluated} runs, ${(r.elapsedMs / 1000).toFixed(0)} s on ${pool.size} workers`);
  }
  fs.writeFileSync(path.join(__dirname, 'precomputed.json'), JSON.stringify(Object.fromEntries(Object.entries(found).map(([id, modes]) => [id, Object.fromEntries(Object.entries(modes).map(([m, r]) => [m, { layout: r.layout, verifiedScore: r.verifiedScore, searchScore: r.searchScore, emptyBaseline: r.emptyBaseline, history: r.history.map(({ gen, totalGens, bestScore, bestLayout, evaluatedCount, elapsedMs }) => ({ gen, totalGens, bestScore, bestLayout, evaluatedCount, elapsedMs })) }]))])), null, 1));

  console.log(`\n== Held-out verdict, seeds ${HELD[0]}-${HELD.at(-1)}, full runs ==`);
  const all = [], verdict = {};
  for (const preset of P.PRESETS) {
    const run = (circles) => Promise.all(HELD.map((seed) => pool.run(P.makeConfig(preset, circles, seed))));
    const empty = await run([]);
    const res = { empty };
    for (const mode of O.MODES) { res[mode] = await run(found[preset.id][mode].layout); console.log(`${stamp(t0)} held-out ${preset.id} ${mode} done`); }
    all.push(...Object.values(res).flat());
    const wins = (a, b, k) => col(a, k).filter((v, i) => v < col(b, k)[i]).length;
    const gain = (a, b, k) => 1 - mean(col(a, k)) / mean(col(b, k));
    console.log(`\n-- ${preset.id}: ${preset.name} (${preset.cfg.count} agents) --`);
    console.log(`empty                                         time ${mean(col(empty, 'time')).toFixed(1)} s, smoothed ${mean(col(empty, 'smooth')).toFixed(0)} N/m, sustained injured ${mean(col(empty, 'injured')).toFixed(1)}`);
    for (const mode of O.MODES) {
      const r = res[mode];
      console.log(`${mode.padEnd(8)} ${layoutText(found[preset.id][mode].layout).padEnd(60)} time ${mean(col(r, 'time')).toFixed(1)} s (${pct(gain(r, empty, 'time'))} faster, ${wins(r, empty, 'time')}/10), smoothed ${mean(col(r, 'smooth')).toFixed(0)} N/m (${pct(gain(r, empty, 'smooth'))} lower, ${wins(r, empty, 'smooth')}/10), injured ${mean(col(r, 'injured')).toFixed(1)} (${wins(r, empty, 'injured')}/10)`);
    }
    const s = res.speed, f = res.safety;
    verdict[preset.id] = {
      speed: gain(s, empty, 'time') >= 0.05 && wins(s, empty, 'time') >= 8,
      speedGain: gain(s, empty, 'time'), speedWins: wins(s, empty, 'time'),
      safety: gain(f, empty, 'smooth') >= 0.05 && wins(f, empty, 'smooth') >= 7 && wins(f, empty, 'injured') >= 6 && mean(col(f, 'injured')) < mean(col(empty, 'injured')),
      safetyTime: mean(col(f, 'time')) / mean(col(empty, 'time')) - 1,
    };
  }
  console.log('\n== Live-budget speed layouts on the same held-out seeds (informational; not in gates 1-3) ==');
  const liveFound = await Promise.all(P.PRESETS.map((preset) => O.optimize({ ...LIVE, preset, mode: 'speed', seed: 1, evaluateMany: evaluator(preset) })));
  for (const [k, preset] of P.PRESETS.entries()) {
    const r = liveFound[k], runL = Promise.all(HELD.map((seed) => pool.run(P.makeConfig(preset, r.layout, seed))));
    const emptyL = await Promise.all(HELD.map((seed) => pool.run(P.makeConfig(preset, [], seed))));
    const rs = await runL, g = 1 - mean(col(rs, 'time')) / mean(col(emptyL, 'time')), w = col(rs, 'time').filter((v, i) => v < col(emptyL, 'time')[i]).length;
    console.log(`${preset.id.padEnd(10)} live speed ${(layoutText(r.layout) + (r.recommended ? '' : ' [abstained]')).padEnd(54)} ${pct(g)} faster, ${w}/10 seeds, ${r.evaluated} runs`);
  }
  const bad = all.filter((r) => r.nan || r.wallEscapes || r.stuck);
  console.log(`\nGate 1 stability: ${all.length} runs, runs with NaN/wall escape/agents inside at cap: ${bad.length}  ${bad.length ? 'FAIL' : 'PASS'}`);
  const speedOk = P.PRESETS.filter((p) => verdict[p.id].speed).length, safeOk = P.PRESETS.filter((p) => verdict[p.id].safety).length;
  const g2 = verdict.hall.speed && verdict.auditorium.speed, g3 = safeOk >= 3;
  console.log(`Gate 2 speed beats empty: ${P.PRESETS.map((p) => `${p.id} ${verdict[p.id].speed ? 'yes' : 'NO'} (${pct(verdict[p.id].speedGain)}, ${verdict[p.id].speedWins}/10${found[p.id].speed.recommended ? '' : ', abstained'})`).join('; ')}. Required: hall AND auditorium  ${g2 ? 'PASS' : 'FAIL'}`);
  console.log(`Gate 3 safety cuts pressure and injuries: ${P.PRESETS.map((p) => `${p.id} ${verdict[p.id].safety ? 'yes' : 'NO'} (time ${pct(verdict[p.id].safetyTime)})`).join(', ')}  ${g3 ? 'PASS' : 'FAIL'}`);
  pool.close();

  console.log('\n== Gate 4 browser speed, single thread (pool idle) ==');
  for (const preset of P.PRESETS) {
    const t = Date.now(); S.run(P.makeConfig(preset, [], 301), 300);
    console.log(`${preset.id}: one full run ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  const hall = P.byId('hall');
  let t = Date.now();
  await O.evaluateLayout({ preset: hall, circles: [{ x: 14, y: 8.7, r: 0.3 }], seeds: [301], mode: 'balanced', evaluateMany: O.serialEvaluator(hall) });
  console.log(`user layout against the empty room (2 full runs, 1 seed, 1 thread): ${((Date.now() - t) / 1000).toFixed(1)} s`);
  // Browser-equivalent: one preset x one mode, default budget, N workers (Node worker_threads stand in for Web Workers).
  const live = {};
  for (const size of [4, 6]) {
    const lp = createPool(size);
    t = Date.now(); let first = null, firstGen = null;
    const evalLive = (items) => Promise.all(items.map(({ circles, seed, cap, mark }) => lp.run(P.makeConfig(hall, circles, seed), cap ?? 300, mark ?? 0)));
    const res = await O.optimize({ ...LIVE, preset: hall, mode: 'speed', seed: 1, evaluateMany: evalLive, onProgress: (e) => { first ??= (Date.now() - t) / 1000; firstGen = e.gen; } });
    live[size] = { total: (Date.now() - t) / 1000, first };
    console.log(`live search, hall + speed, ${size} workers: first progress ${first.toFixed(1)} s, total ${live[size].total.toFixed(1)} s (${res.evaluated} runs + baselines)`);
    lp.close();
  }
  const g4 = live[6].total <= 15 && live[6].first <= 4;
  console.log(`Gate 4 live search total <= 15 s AND first progress <= 4 s (6 workers; 4-worker figure reported): ${g4 ? 'PASS' : 'FAIL'}`);

  const hard = bad.length === 0 && g2 && g3 && g4;
  console.log(`\nRESULT stability=${!bad.length} speed=${g2} safety=${g3} browser-live-search=${g4}  =>  ${hard ? 'PASS (gates 1-4)' : 'FAIL'}`);
  console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(hard ? 0 : 1);
})();
