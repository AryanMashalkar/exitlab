// Retry gates, see PLAN.md. `node sim/benchmark.js tune` writes sim/locked.json (seeds 41-60);
// `node sim/benchmark.js verdict` reads it and judges seeds 61-80.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const S = require('./engine.js');

const BASE = { width: 15, height: 15, exit: { y: 7.5, width: 1.0 }, count: 200, speed: 3, spawn: { x0: 0.5, x1: 10, y0: 0.5, y1: 14.5 } };
const V = +(process.env.FROM ?? 81); // first held-out seed; 20 seeds
const CAP = 300, LOCK = path.join(__dirname, 'locked.json');

if (!isMainThread) {
  parentPort.on('message', ({ id, cfg }) => parentPort.postMessage({ id, result: S.run(cfg, CAP) }));
  return;
}

const workers = Array.from({ length: Math.max(1, Math.min(14, os.availableParallelism() - 4)) }, () => new Worker(__filename));
const free = [...workers], queue = [], waiting = new Map();
let ids = 0;
function pump() {
  while (free.length && queue.length) {
    const w = free.pop(), job = queue.shift();
    w.once('message', ({ id, result }) => { free.push(w); waiting.get(id)(result); waiting.delete(id); pump(); });
    w.postMessage(job);
  }
}
const run = (cfg) => new Promise((done) => { const id = ids++; waiting.set(id, done); queue.push({ id, cfg }); pump(); });
const seeds = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const batch = (circles, list, extra = {}) => Promise.all(list.map((seed) => run({ ...BASE, ...extra, circles, seed })));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sd = (v) => Math.sqrt(v.reduce((a, b) => a + (b - mean(v)) ** 2, 0) / (v.length - 1));
const col = (rs, k) => rs.map((r) => r[k]);
const bad = (rs) => rs.filter((r) => r.nan || r.wallEscapes || r.stuck).length;

function signTest(wins, losses) { // two-sided exact, ties dropped
  const n = wins + losses;
  let c = 1, tail = 0;
  for (let k = 0; k <= Math.min(wins, losses); k++) { tail += c; c = c * (n - k) / (k + 1); }
  return Math.min(1, 2 * tail / 2 ** n);
}

function compare(name, test, ref) {
  const row = (key, label) => {
    const a = col(test, key), b = col(ref, key);
    const wins = a.filter((v, i) => v < b[i]).length, losses = a.filter((v, i) => v > b[i]).length;
    console.log(`${name.padEnd(17)} ${label.padEnd(15)} mean ${mean(a).toFixed(1)} vs ${mean(b).toFixed(1)}  median ${median(a).toFixed(1)} vs ${median(b).toFixed(1)}  sd ${sd(a).toFixed(1)} vs ${sd(b).toFixed(1)}  wins ${wins}/${a.length}  p=${signTest(wins, losses).toPrecision(2)}`);
    return { wins, better: mean(a) < mean(b), gain: 1 - mean(a) / mean(b), medianGain: 1 - median(a) / median(b) };
  };
  const t = row('time', 'evac time s');
  const s = row('smooth', 'smoothed N/m'), j = row('injured', 'sustained inj.');
  row('peak', 'raw peak N/m');
  const ok = t.better && t.wins >= 14 && t.medianGain >= 0.03 && s.better && j.better;
  console.log(`${name}: time gain mean ${(100 * t.gain).toFixed(1)}% median ${(100 * t.medianGain).toFixed(1)}%  ${ok ? 'PASS' : 'FAIL'}`);
  return ok;
}

async function tune() {
  const t = seeds(41, 60);
  console.log('== Pillar search, tuning seeds 41-60 ==');
  const empty = await batch([], t);
  console.log(`empty room: time ${mean(col(empty, 'time')).toFixed(1)} s, smoothed ${mean(col(empty, 'smooth')).toFixed(0)}, unstable ${bad(empty)}`);
  const cands = [];
  for (const r of [0.3, 0.5]) for (const d of [1, 1.5, 2, 2.5]) for (const off of [0.4, 0.8, 1.2]) {
    if (d - r >= 0.7 - 1e-9) cands.push({ r, d, off, circle: { x: BASE.width - d, y: BASE.exit.y + off, r } });
  }
  await Promise.all(cands.map(async (c) => {
    const rs = await batch([c.circle], t);
    Object.assign(c, { time: mean(col(rs, 'time')), smooth: mean(col(rs, 'smooth')), bad: bad(rs) });
  }));
  for (const c of cands) console.log(`r=${c.r} dist=${c.d} off=${c.off}: time ${c.time.toFixed(1)} s, smoothed ${c.smooth.toFixed(0)} N/m, unstable ${c.bad}`);
  const best = cands.filter((c) => !c.bad).sort((a, b) => a.time - b.time)[0];
  if (!best) throw new Error('no stable candidate');
  fs.writeFileSync(LOCK, JSON.stringify({ pillar: best.circle, control: { x: 12.5, y: 3, r: best.r }, tuningSeeds: '41-60' }, null, 1));
  console.log(`locked: r=${best.r} dist=${best.d} off=${best.off} -> sim/locked.json`);
}

async function verdict() {
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  console.log(`== Verdict, held-out seeds ${V}-${V + 19}. Locked: ${JSON.stringify(lock)} ==`);
  const test = seeds(V, V + 19);
  const [empty, pillar, control] = await Promise.all([batch([], test), batch([lock.pillar], test), batch([lock.control], test)]);
  console.log('seed | time s: empty pillar control | smoothed N/m: empty pillar control | sustained injured: empty pillar control');
  test.forEach((s, i) => console.log(`${s} | ${[empty, pillar, control].map((c) => c[i].time.toFixed(1)).join(' ')} | ${[empty, pillar, control].map((c) => c[i].smooth.toFixed(0)).join(' ')} | ${[empty, pillar, control].map((c) => c[i].injured).join(' ')}`));
  const all = [...empty, ...pillar, ...control];
  const sum = (k) => all.reduce((a, r) => a + r[k], 0);
  const stable = !bad(all);
  console.log(`\nStability: ${all.length} runs, NaN ${sum('nan')}, wall escapes ${sum('wallEscapes')}, stuck ${sum('stuck')}  ${stable ? 'PASS' : 'FAIL'}`);
  console.log(`Injured per run (mean): sustained ${(sum('injured') / all.length).toFixed(1)}, any single step ${(sum('injuredRaw') / all.length).toFixed(1)}`);
  const g1 = compare('vs empty', pillar, empty), g2 = compare('vs control', pillar, control);

  console.log('\n== dt check, seeds ${V}-${V + 4}, dt 0.001 against 0.002 ==');
  const fine = seeds(V, V + 4);
  let dtOk = true;
  for (const [name, circles, ref] of [['empty', [], empty], ['pillar', [lock.pillar], pillar]]) {
    const rs = await batch(circles, fine, { dt: 0.001 });
    for (const k of ['smooth', 'peak', 'time']) {
      const a = mean(col(rs, k)), b = mean(col(ref.slice(0, 5), k)), diff = Math.abs(a - b) / b;
      if (k !== 'peak' && diff > 0.1) dtOk = false;
      console.log(`${name} ${k}: dt 0.001 ${a.toFixed(1)} vs dt 0.002 ${b.toFixed(1)} (${(100 * diff).toFixed(1)}% apart)`);
    }
  }
  console.log(`dt check (smoothed pressure and time within 10%): ${dtOk ? 'PASS' : 'FAIL'}`);

  console.log('\n== Faster-is-slower, empty room, seeds ${V}-${V + 9} ==');
  const speeds = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5], curve = [];
  for (const speed of speeds) {
    const rs = await batch([], seeds(V, V + 9), { speed });
    curve.push(mean(col(rs, 'time')));
    console.log(`speed ${speed} m/s: time ${curve.at(-1).toFixed(1)} s (sd ${sd(col(rs, 'time')).toFixed(1)}), sustained injured ${mean(col(rs, 'injured')).toFixed(0)}, runs with agents still inside ${bad(rs)}`);
  }
  const low = curve.indexOf(Math.min(...curve));
  console.log(`minimum at ${speeds[low]} m/s; slower beyond it: ${Math.max(...curve.slice(low + 1)) >= 1.05 * curve[low]}`);

  console.log('\n== Performance, single thread, timed after 20 s of simulated jam ==');
  let perf = false;
  for (const count of [200, 1000]) {
    const size = count === 200 ? 15 : 34;
    const sim = S.createSim({ ...BASE, width: size, height: size, exit: { y: size / 2, width: 1.0 }, count, spawn: undefined, seed: 1 });
    for (let i = 0; i < 10000; i++) sim.step();
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) sim.step();
    const ms = (performance.now() - t0) / 2000;
    if (count === 200) perf = ms * 8 < 16.7;
    console.log(`${count} agents: ${ms.toFixed(3)} ms/step; 8 steps (16 ms of simulated time) ${(ms * 8).toFixed(1)} ms of a 16.7 ms frame`);
  }
  const pass = stable && g1 && g2 && dtOk && perf;
  console.log(`\nRESULT stability=${stable} vs-empty=${g1} vs-control=${g2} dt=${dtOk} performance=${perf}  =>  ${pass ? 'PASS' : 'FAIL'}`);

  console.log(`\n== EXTRA, not part of the locked verdict: moderate vs high panic, and a second pillar, seeds ${V}-${V + 19} ==`);
  const breakwater = { x: BASE.width - 2, y: BASE.exit.y + 0.4, r: 0.5 };
  for (const speed of [2, 3]) {
    const [e, p, b] = await Promise.all([batch([], test, { speed }), batch([lock.pillar], test, { speed }), batch([breakwater], test, { speed })]);
    for (const [name, rs] of [['empty', e], ['locked pillar', p], ['breakwater r=0.5 dist=2 off=0.4', b]]) {
      console.log(`v0 ${speed} ${name.padEnd(31)} time ${mean(col(rs, 'time')).toFixed(1)} s (median ${median(col(rs, 'time')).toFixed(1)}), smoothed ${mean(col(rs, 'smooth')).toFixed(0)} N/m, sustained injured ${mean(col(rs, 'injured')).toFixed(1)}, runs with agents inside ${bad(rs)}`);
    }
    const w = col(b, 'smooth').filter((v, i) => v < col(e, 'smooth')[i]).length;
    console.log(`v0 ${speed} breakwater has lower smoothed pressure than empty on ${w}/20 seeds`);
  }
  return pass;
}

(async () => {
  const t0 = Date.now(), mode = process.argv[2];
  console.log(`workers ${workers.length}, node ${process.version}, dt ${S.P.dt}`);
  const ok = mode === 'tune' ? (await tune(), true) : mode === 'verdict' ? await verdict() : (console.log('usage: tune | verdict'), false);
  console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(ok ? 0 : 1);
})();
