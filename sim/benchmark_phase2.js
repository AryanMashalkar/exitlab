// Phase 2 gate, see SPEC.md "SPEC v3". `node sim/benchmark_phase2.js`
const fs = require('node:fs'), path = require('node:path');
const S = require('./engine.js'), P = require('./presets.js'), O = require('./optimizer.js');
const { createPool } = require('./pool.js');

const HELD = Array.from({ length: 10 }, (_, i) => 201 + i);
const SEARCH = { barriers: 2, popSize: 8, generations: 8, trainSeeds: [1, 2, 3], verifySeeds: [11, 12, 13, 14] };
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const col = (rs, k) => rs.map((r) => r[k]);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const layoutText = (l) => (l.length ? l.map((c) => `(${c.x.toFixed(1)}, ${c.y.toFixed(1)}, r ${c.r.toFixed(2)})`).join(' + ') : 'no barrier');

(async () => {
  const t0 = Date.now(), pool = createPool();
  console.log(`workers ${pool.size}, node ${process.version}, dt ${S.P.dt}, v0 ${P.DEFAULT_SPEED}`);
  console.log(`search: ${JSON.stringify(SEARCH)}; held-out seeds ${HELD[0]}-${HELD.at(-1)}`);
  const evaluator = (preset) => (items) => Promise.all(items.map(({ circles, seed }) => pool.run(P.makeConfig(preset, circles, seed))));

  console.log('\n== Evolution (offline, worker pool) ==');
  const found = {};
  await Promise.all(P.PRESETS.flatMap((preset) => O.MODES.map(async (mode) => {
    const r = await O.optimize({ ...SEARCH, preset, mode, seed: 1, evaluateMany: evaluator(preset) });
    (found[preset.id] ??= {})[mode] = r;
  })));
  for (const preset of P.PRESETS) for (const mode of O.MODES) {
    const r = found[preset.id][mode];
    console.log(`${preset.id.padEnd(10)} ${mode.padEnd(8)} ${layoutText(r.layout).padEnd(62)} search ${r.searchScore.toFixed(3)} verify ${r.verifiedScore.toFixed(3)}  ${r.evaluated} runs, ${(r.elapsedMs / 1000).toFixed(0)} s on ${pool.size} workers`);
  }
  fs.writeFileSync(path.join(__dirname, 'precomputed.json'), JSON.stringify(Object.fromEntries(Object.entries(found).map(([id, modes]) => [id, Object.fromEntries(Object.entries(modes).map(([m, r]) => [m, { layout: r.layout, verifiedScore: r.verifiedScore, searchScore: r.searchScore, emptyBaseline: r.emptyBaseline, history: r.history.map(({ gen, totalGens, bestScore, bestLayout, evaluatedCount, elapsedMs }) => ({ gen, totalGens, bestScore, bestLayout, evaluatedCount, elapsedMs })) }]))])), null, 1));

  console.log(`\n== Held-out verdict, seeds ${HELD[0]}-${HELD.at(-1)}, full runs ==`);
  const all = [], verdict = {};
  for (const preset of P.PRESETS) {
    const run = (circles) => Promise.all(HELD.map((seed) => pool.run(P.makeConfig(preset, circles, seed))));
    const empty = await run([]);
    const res = { empty };
    for (const mode of O.MODES) res[mode] = await run(found[preset.id][mode].layout);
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
      speed: gain(s, empty, 'time') >= 0.03 && wins(s, empty, 'time') >= 7,
      hallWins: wins(s, empty, 'time'),
      safety: gain(f, empty, 'smooth') >= 0.05 && wins(f, empty, 'smooth') >= 7 && wins(f, empty, 'injured') >= 6 && mean(col(f, 'injured')) < mean(col(empty, 'injured')),
      safetyTime: mean(col(f, 'time')) / mean(col(empty, 'time')) - 1,
    };
  }
  const bad = all.filter((r) => r.nan || r.wallEscapes || r.stuck);
  console.log(`\nGate 1 stability: ${all.length} runs, runs with NaN/wall escape/agents inside at cap: ${bad.length}  ${bad.length ? 'FAIL' : 'PASS'}`);
  const speedOk = P.PRESETS.filter((p) => verdict[p.id].speed).length, safeOk = P.PRESETS.filter((p) => verdict[p.id].safety).length;
  const g2 = speedOk >= 3 && verdict.hall.speed && verdict.hall.hallWins >= 8, g3 = safeOk >= 3;
  console.log(`Gate 2 speed beats empty: ${P.PRESETS.map((p) => `${p.id} ${verdict[p.id].speed ? 'yes' : 'NO'}`).join(', ')}; hall seed wins ${verdict.hall.hallWins}/10  ${g2 ? 'PASS' : 'FAIL'}`);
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
  const evalS = (Date.now() - t) / 1000;
  console.log(`user layout against the empty room (2 runs, 1 seed): ${evalS.toFixed(1)} s`);
  t = Date.now(); let first = null;
  const quick = await O.optimize({ preset: hall, mode: 'speed', seed: 1, barriers: 1, popSize: 4, generations: 2, trainSeeds: [1], verifySeeds: [11], evaluateMany: O.serialEvaluator(hall), onProgress: (e) => { first ??= (Date.now() - t) / 1000; } });
  const liveS = (Date.now() - t) / 1000;
  console.log(`smallest live search (hall, 1 barrier, 4 candidates, 2 generations, 1 seed): first progress ${first.toFixed(1)} s, total ${liveS.toFixed(1)} s`);
  const g4 = liveS <= 15 || first <= 3;
  console.log(`Gate 4 live search within 15 s or first improvement within 3 s: ${g4 ? 'PASS' : 'FAIL (expected; the browser shows the recorded replay and evaluates the user layout live)'}`);

  const hard = bad.length === 0 && g2 && g3;
  console.log(`\nRESULT stability=${!bad.length} speed=${g2} safety=${g3} browser-live-search=${g4}  =>  ${hard ? 'PASS (gates 1-3)' : 'FAIL'}`);
  console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(hard ? 0 : 1);
})();
