// Gates from SPEC.md: pillar search on tuning seeds 1-20, verdict on held-out seeds 21-40.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const os = require('node:os');
const S = require('./engine.js');

const BASE = { width: 15, height: 15, exit: { y: 7.5, width: 1.2 }, count: 200, speed: 3, spawn: { x0: 0.5, x1: 10, y0: 0.5, y1: 14.5 } };
const CAP = 300;

if (!isMainThread) {
  parentPort.on('message', ({ id, cfg }) => parentPort.postMessage({ id, result: S.run(cfg, CAP) }));
  return;
}

const workers = Array.from({ length: Math.max(1, Math.min(14, os.availableParallelism() - 4)) }, () => new Worker(__filename, { workerData }));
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
const unstable = (rs) => rs.filter((r) => r.nan || r.wallEscapes || r.stuck).length;

// Two-sided exact sign test, ties dropped.
function signTest(wins, losses) {
  const n = wins + losses;
  let c = 1, tail = 0;
  for (let k = 0; k <= Math.min(wins, losses); k++) { tail += c; c = c * (n - k) / (k + 1); }
  return Math.min(1, 2 * tail / 2 ** n);
}

function compare(name, test, ref) {
  let pass = true;
  for (const [key, label] of [['time', 'evac time s'], ['peak', 'peak N/m']]) {
    const a = test.map((r) => r[key]), b = ref.map((r) => r[key]);
    const wins = a.filter((v, i) => v < b[i]).length, losses = a.filter((v, i) => v > b[i]).length;
    const p = signTest(wins, losses), ok = mean(a) < mean(b) && wins >= 15 && p < 0.05;
    pass &&= ok;
    console.log(`${name.padEnd(18)} ${label.padEnd(12)} mean ${mean(a).toFixed(1)} vs ${mean(b).toFixed(1)}  median ${median(a).toFixed(1)} vs ${median(b).toFixed(1)}  sd ${sd(a).toFixed(1)} vs ${sd(b).toFixed(1)}  wins ${wins}/${a.length}  p=${p.toPrecision(2)}  ${ok ? 'PASS' : 'FAIL'}`);
  }
  return pass;
}

(async () => {
  const started = Date.now();
  console.log(`workers ${workers.length}, node ${process.version}`);
  console.log('\n== Pillar search, tuning seeds 1-20 ==');
  const tuneSeeds = seeds(1, 20);
  const emptyTune = await batch([], tuneSeeds);
  console.log(`empty room: time ${mean(emptyTune.map((r) => r.time)).toFixed(1)} s, peak ${mean(emptyTune.map((r) => r.peak)).toFixed(0)} N/m, unstable ${unstable(emptyTune)}`);
  const candidates = [];
  for (const r of [0.3, 0.5]) for (const d of [1, 1.5, 2, 2.5]) for (const off of [0, 0.5]) {
    if (d - r >= 0.7 - 1e-9) candidates.push({ r, d, off, circle: { x: BASE.width - d, y: BASE.exit.y + off, r } });
  }
  await Promise.all(candidates.map(async (c) => {
    const rs = await batch([c.circle], tuneSeeds);
    c.time = mean(rs.map((v) => v.time)); c.peak = mean(rs.map((v) => v.peak)); c.bad = unstable(rs);
  }));
  for (const c of candidates) console.log(`r=${c.r} dist=${c.d} off=${c.off}: time ${c.time.toFixed(1)} s, peak ${c.peak.toFixed(0)} N/m, unstable ${c.bad}`);
  const best = candidates.filter((c) => !c.bad).sort((a, b) => a.time - b.time)[0];
  if (!best) throw new Error('no stable candidate');
  console.log(`chosen: r=${best.r} dist=${best.d} off=${best.off}`);

  console.log('\n== Verdict, held-out seeds 21-40 ==');
  const test = seeds(21, 40);
  const [empty, pillar, control] = await Promise.all([
    batch([], test), batch([best.circle], test), batch([{ x: 12.5, y: 3, r: best.r }], test)]);
  console.log('seed | time s: empty pillar control | peak N/m: empty pillar control | injured: empty pillar control');
  test.forEach((s, i) => console.log(`${s} | ${[empty, pillar, control].map((c) => c[i].time.toFixed(1)).join(' ')} | ${[empty, pillar, control].map((c) => c[i].peak.toFixed(0)).join(' ')} | ${[empty, pillar, control].map((c) => c[i].injured).join(' ')}`));
  const all = [...empty, ...pillar, ...control];
  const sum = (k) => all.reduce((a, r) => a + r[k], 0);
  const stable = !unstable(all);
  console.log(`\nGate 1 stability: ${all.length} runs, NaN ${sum('nan')}, wall escapes ${sum('wallEscapes')}, stuck ${sum('stuck')}  ${stable ? 'PASS' : 'FAIL'}`);
  const g2 = compare('Gate 2 vs empty', pillar, empty);
  const g3 = compare('Gate 3 vs control', pillar, control);

  console.log('\n== Gate 4 faster-is-slower, empty room, seeds 21-30 ==');
  const speeds = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5], curve = [];
  for (const speed of speeds) {
    const rs = await batch([], seeds(21, 30), { speed });
    curve.push(mean(rs.map((r) => r.time)));
    console.log(`speed ${speed} m/s: time ${curve.at(-1).toFixed(1)} s (sd ${sd(rs.map((r) => r.time)).toFixed(1)}), injured ${mean(rs.map((r) => r.injured)).toFixed(0)}, unstable ${unstable(rs)}`);
  }
  const low = curve.indexOf(Math.min(...curve));
  const g4 = low < curve.length - 1 && Math.max(...curve.slice(low + 1)) >= 1.05 * curve[low];
  console.log(`minimum at ${speeds[low]} m/s  ${g4 ? 'PASS' : 'FAIL'}`);

  console.log('\n== Gate 5 performance, single thread, first 2000 steps ==');
  let g5 = false;
  for (const count of [200, 1000]) {
    const size = count === 200 ? 15 : 34;
    const sim = S.createSim({ ...BASE, width: size, height: size, exit: { y: size / 2, width: 1.2 }, count, spawn: undefined, seed: 1 });
    const t = performance.now();
    for (let i = 0; i < 2000; i++) sim.step();
    const ms = (performance.now() - t) / 2000;
    if (count === 200) g5 = ms * 8 < 16.7;
    console.log(`${count} agents: ${ms.toFixed(3)} ms/step, 8 steps (one 60 FPS frame at 0.96x real time) ${(ms * 8).toFixed(1)} ms`);
  }
  console.log(`\nRESULT stability=${stable} pillar=${g2} control=${g3} faster-is-slower=${g4} performance=${g5}`);
  console.log(`total ${((Date.now() - started) / 1000).toFixed(0)} s`);
  process.exit(stable && g2 && g3 && g4 && g5 ? 0 : 1);
})();
