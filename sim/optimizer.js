// Evolutionary search for movable barriers. Pure: the caller supplies the simulator, so the same code runs
// in Node (worker pool) and in a browser Web Worker (see worker.js).
(function (global) {
  const S = typeof module === 'object' ? require('./engine.js') : global.ExitSim;
  const P = typeof module === 'object' ? require('./presets.js') : global.ExitPresets;
  const MODES = ['speed', 'safety', 'balanced'];
  const TIME_CAP = 1.05, BAD = 3, CAP_SECONDS = 300;

  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

  // Metrics of one run relative to the empty room on the same seed.
  // Full runs: tr is the evacuation-time ratio. Window runs (search only, stopped at windowSec): tr is
  // 1 + (empty room jam-phase exits - layout jam-phase exits) / crowd, where jam-phase exits are those between
  // markSec and windowSec. This drops the first seconds, where who spawned next to the door is luck, not flow.
  // Agents still inside at the cutoff are expected, not an error.
  const relative = (r, base, windowed = false) => ({
    tr: windowed ? 1 + ((base.escaped - base.escapedAtMark) - (r.escaped - r.escapedAtMark)) / (r.escaped + r.stuck) : r.time / base.time,
    pr: r.smooth / base.smooth, ir: r.injured / Math.max(base.injured, 1),
    bad: Boolean(r.nan || r.wallEscapes || (!windowed && r.stuck)),
  });

  // Lower is better; 1 means "same as the empty room".
  function scoreMetrics(mode, rel) {
    if (rel.some((r) => r.bad)) return BAD;
    const tr = mean(rel.map((r) => r.tr)), pr = mean(rel.map((r) => r.pr)), ir = mean(rel.map((r) => r.ir));
    if (mode === 'speed') return tr;
    if (mode === 'safety') return tr > TIME_CAP ? 2 + tr : 0.5 * pr + 0.5 * ir;
    if (mode === 'balanced') return 0.5 * tr + 0.25 * pr + 0.25 * ir;
    throw new Error(`unknown mode ${mode}`);
  }

  function randomCircle(preset, rng) {
    const areas = preset.bounds.map((b) => (b.x1 - b.x0) * (b.y1 - b.y0));
    let pick = rng() * areas.reduce((a, b) => a + b, 0), i = 0;
    while (pick > areas[i] && i < areas.length - 1) pick -= areas[i++];
    const b = preset.bounds[i], r = 0.25 + rng() * 0.35;
    return { x: b.x0 + r + rng() * Math.max(0, b.x1 - b.x0 - 2 * r), y: b.y0 + r + rng() * Math.max(0, b.y1 - b.y0 - 2 * r), r };
  }

  function randomLayout(preset, rng, n) {
    for (let tries = 0; tries < 2000; tries++) {
      const layout = Array.from({ length: n }, () => randomCircle(preset, rng));
      if (P.legal(preset, layout).ok) return layout;
    }
    throw new Error(`no legal ${n}-barrier layout found for ${preset.id}`);
  }

  function mutate(preset, layout, rng, sigma) {
    for (let tries = 0; tries < 40; tries++) {
      const child = layout.map((c) => (rng() < 0.1 ? randomCircle(preset, rng)
        : { x: c.x + sigma * gauss(rng), y: c.y + sigma * gauss(rng), r: Math.min(0.6, Math.max(0.25, c.r + 0.06 * gauss(rng))) }));
      if (P.legal(preset, child).ok) return child;
    }
    return layout;
  }

  // Doorway-relative probes: the door is in the right wall, so "upstream" is -x from it. Breakwater (on the door axis),
  // side posts (off axis) and symmetric pairs, 0.9-2.4 m upstream, radius 0.3-0.5 m. Illegal ones are dropped.
  function probeLayouts(preset, rng, count, barriers = 2) {
    const { width, exit } = preset.cfg, D = [0.9, 1.2, 1.5, 1.8, 2.1, 2.4], O = [0, 0.4, 0.8, 1.2], R = [0.3, 0.4, 0.5];
    const at = (d, o, r) => ({ x: width - d, y: exit.y + o, r });
    const all = [];
    for (const d of D) for (const o of O) for (const r of R) {
      all.push([at(d, o, r)]);
      if (o) all.push([at(d, o, r), at(d, -o, r)]);
      if (barriers > 1) for (const d2 of D) if (d2 > d) for (const o2 of O) if (o2) all.push([at(d, 0, r), at(d2, o2 * (rng() < 0.5 ? 1 : -1), r)]);
    }
    const ok = all.filter((l) => l.length <= barriers && P.legal(preset, l).ok);
    for (let i = ok.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ok[i], ok[j]] = [ok[j], ok[i]]; }
    return ok.slice(0, count);
  }
  const round = (v) => Math.round(v * 100) / 100;
  const key = (layout) => JSON.stringify(layout.map((c) => [round(c.x), round(c.y), round(c.r)]).sort());
  const summary = (rs) => ({ time: mean(rs.map((r) => r.time)), smooth: mean(rs.map((r) => r.smooth)), injured: mean(rs.map((r) => r.injured)) });

  async function optimize(o) {
    const { preset, mode, evaluateMany, onProgress = () => {} } = o;
    const barriers = o.barriers ?? 2, popSize = o.popSize ?? 6, generations = o.generations ?? 3, initial = o.initial ?? popSize; // generation 1 = the probe set, then refinement rounds
    const trainSeeds = o.trainSeeds ?? [1, 2, 3], verifySeeds = o.verifySeeds ?? [11, 12, 13], finalistCount = o.finalists ?? 2, minGain = o.minGain ?? 0.03;
    const win = o.windowSec ?? 45, mark = o.markSec ?? 8; // search-only proxy; windowSec 0 = full runs everywhere
    if (!MODES.includes(mode)) throw new Error(`unknown mode ${mode}`);
    const rng = S.rng((o.seed ?? 1) * 7919 + 13), started = Date.now();
    let evaluated = 0;
    const baseline = async (seeds, cap, mk) => Object.fromEntries((await evaluateMany(seeds.map((seed) => ({ circles: [], seed, cap, mark: mk })))).map((r, i) => [seeds[i], r]));
    const baseTrainP = baseline(trainSeeds, win || undefined, win ? mark : undefined); // runs beside the first population, not before it
    let baseTrain, emptyBaseline;
    const cache = new Map();

    // Score every layout on the given seeds; one batch so a worker pool can run them side by side.
    async function scoreAll(layouts, seeds, base, tag, cap, mk) {
      const todo = layouts.filter((l) => !cache.has(tag + key(l)));
      const items = [...new Map(todo.map((l) => [key(l), l])).values()].flatMap((circles) => seeds.map((seed) => ({ circles, seed, cap, mark: mk })));
      const [out, baseR] = await Promise.all([evaluateMany(items), base]);
      base = baseR;
      evaluated += items.length;
      items.forEach((it, i) => {
        const k = tag + key(it.circles);
        if (!cache.has(k)) cache.set(k, []);
        cache.get(k).push(relative(out[i], base[it.seed], Boolean(cap)));
      });
      return layouts.map((l) => scoreMetrics(mode, cache.get(tag + key(l))));
    }
    const rank = async (layouts) => {
      const s = await scoreAll(layouts, trainSeeds, baseTrain ?? baseTrainP, 't', win || undefined, win ? mark : undefined);
      return layouts.map((layout, i) => ({ layout, score: s[i] })).sort((a, b) => a.score - b.score);
    };
    const dedupe = (items) => [...new Map(items.map((it) => [key(it.layout), it])).values()];

    let pop = (await rank(probeLayouts(preset, rng, initial, barriers))).slice(0, popSize);
    baseTrain = await baseTrainP; emptyBaseline = summary(trainSeeds.map((s) => baseTrain[s]));
    const history = [];
    const report = (gen) => {
      const e = { gen, totalGens: generations, bestScore: pop[0].score, bestLayout: pop[0].layout, emptyBaseline, evaluatedCount: evaluated, elapsedMs: Date.now() - started };
      history.push(e); onProgress(e);
    };
    report(1);
    for (let gen = 2; gen <= generations; gen++) {
      const sigma = 0.4 - 0.2 * (gen - 2) / Math.max(1, generations - 2); // tight local refinement, 0.4 m then 0.2 m
      const pick = () => { let best = pop[Math.floor(rng() * pop.length)]; for (let i = 0; i < 2; i++) { const c = pop[Math.floor(rng() * pop.length)]; if (c.score < best.score) best = c; } return best; };
      const kids = await rank(Array.from({ length: popSize }, () => mutate(preset, pick().layout, rng, sigma)));
      pop = dedupe([...pop, ...kids]).sort((a, b) => a.score - b.score).slice(0, popSize);
      report(gen);
    }

    // Finalists are re-scored on seeds the search never saw. The empty layout is always a finalist.
    // Verification is always on full evacuations, whatever window the search used.
    const baseVerify = baseline(verifySeeds); // a promise: runs beside the finalists
    const finalists = [...pop.slice(0, finalistCount).map((p) => p.layout), []];
    const verified = [...await scoreAll(finalists.slice(0, -1), verifySeeds, baseVerify, 'v'), null]; // empty layout needs no run
    const emptyScore = scoreMetrics(mode, verifySeeds.map(() => ({ tr: 1, pr: 1, ir: 1, bad: false })));
    verified[finalists.length - 1] = emptyScore;
    let best = finalists.length - 1;
    // Abstain unless a finalist beats the empty room by minGain on the verification seeds.
    finalists.forEach((l, i) => { if (l.length && verified[i] <= emptyScore - minGain && verified[i] < verified[best] - 1e-9) best = i; });
    const recommended = best !== finalists.length - 1;
    return { recommended, windowSec: win || null, markSec: mark, layout: finalists[best], verifiedScore: verified[best], searchScore: pop[0].score, emptyBaseline, evaluated, elapsedMs: Date.now() - started, history };
  }

  // A user-drawn layout on the same footing as an evolved one: same legality rules, same seeds, same score.
  async function evaluateLayout({ preset, circles, seeds, mode, evaluateMany }) {
    const legal = P.legal(preset, circles);
    if (!legal.ok) return { legal };
    const items = seeds.flatMap((seed) => [{ circles: [], seed }, { circles, seed }]);
    const out = await evaluateMany(items);
    const perSeed = seeds.map((seed, i) => ({ seed, empty: out[2 * i], layout: out[2 * i + 1], rel: relative(out[2 * i + 1], out[2 * i]) }));
    return { legal, score: scoreMetrics(mode, perSeed.map((p) => p.rel)), perSeed };
  }

  function serialEvaluator(preset, extra = {}) {
    return async (items) => {
      const out = [];
      for (const { circles, seed, cap, mark } of items) { out.push(S.run(P.makeConfig(preset, circles, seed, extra), cap ?? CAP_SECONDS, mark ?? 0)); await null; }
      return out;
    };
  }

  // Message protocol shared by the browser worker and the tests.
  async function handleMessage(msg, post, makeEvaluator) {
    try {
      const preset = P.byId(msg?.presetId);
      if (msg?.type !== 'optimize' && msg?.type !== 'evaluate') return post({ type: 'error', message: `unknown message type ${msg?.type}` });
      if (!preset) return post({ type: 'error', message: `unknown preset ${msg.presetId}` });
      const evaluateMany = makeEvaluator(preset);
      if (msg.type === 'evaluate') {
        const r = await evaluateLayout({ preset, circles: msg.circles ?? [], seeds: msg.seeds ?? [1, 2, 3], mode: msg.mode ?? 'balanced', evaluateMany });
        return post(r.legal.ok ? { type: 'evaluated', score: r.score, perSeed: r.perSeed } : { type: 'error', message: r.legal.reasons.join('; ') });
      }
      const r = await optimize({ ...msg, preset, evaluateMany, onProgress: (e) => post({ type: 'progress', ...e }) });
      post({ type: 'done', recommended: r.recommended, layout: r.layout, verifiedScore: r.verifiedScore, searchScore: r.searchScore, evaluated: r.evaluated, elapsedMs: r.elapsedMs });
    } catch (e) { post({ type: 'error', message: String(e.message ?? e) }); }
  }

  const api = { MODES, scoreMetrics, relative, probeLayouts, randomLayout, mutate, optimize, evaluateLayout, serialEvaluator, handleMessage };
  if (typeof module === 'object') module.exports = api;
  else global.ExitOptimizer = api;
})(globalThis);
