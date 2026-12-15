const test = require('node:test');
const assert = require('node:assert');
const S = require('./engine.js');
const P = require('./presets.js');
const O = require('./optimizer.js');

const hall = P.byId('hall');
const SMALL = { count: 30 }; // keeps every search test to a few seconds
const small = (extra = {}) => ({
  preset: hall, mode: 'speed', seed: 5, barriers: 2, popSize: 4, generations: 2,
  trainSeeds: [1], verifySeeds: [11], evaluateMany: O.serialEvaluator(hall, SMALL), ...extra,
});

test('scores: speed, safety with its time cap, balanced, and unstable layouts', () => {
  const rel = (tr, pr, ir, bad = false) => [{ tr, pr, ir, bad }];
  assert.strictEqual(O.scoreMetrics('speed', rel(0.8, 1.5, 1.5)), 0.8);
  assert.ok(Math.abs(O.scoreMetrics('safety', rel(1.0, 0.8, 0.6)) - 0.7) < 1e-12);
  assert.ok(Math.abs(O.scoreMetrics('safety', rel(1.06, 0.1, 0.1)) - 3.06) < 1e-12, 'over the 5% time cap');
  assert.ok(Math.abs(O.scoreMetrics('balanced', rel(0.8, 0.8, 0.6)) - (0.4 + 0.2 + 0.15)) < 1e-12);
  for (const m of ['speed', 'safety', 'balanced']) assert.strictEqual(O.scoreMetrics(m, rel(0.1, 0.1, 0.1, true)), 3);
});

test('random and mutated layouts are always legal, on every preset', () => {
  const rng = S.rng(9);
  for (const preset of P.PRESETS) {
    for (let i = 0; i < 40; i++) {
      const layout = O.randomLayout(preset, rng, 2);
      assert.deepStrictEqual(P.legal(preset, layout), { ok: true, reasons: [] }, `${preset.id} random`);
      const child = O.mutate(preset, layout, rng, 1);
      assert.deepStrictEqual(P.legal(preset, child), { ok: true, reasons: [] }, `${preset.id} mutated`);
    }
  }
});

test('the same seed evolves the same layout, another seed may not', async () => {
  const a = await O.optimize(small()), b = await O.optimize(small());
  assert.deepStrictEqual(a.layout, b.layout);
  assert.strictEqual(a.verifiedScore, b.verifiedScore);
  assert.ok(P.legal(hall, a.layout).ok);
});

test('progress events carry the promised fields and never get worse', async () => {
  const events = [];
  await O.optimize(small({ generations: 3, onProgress: (e) => events.push(e) }));
  assert.strictEqual(events.length, 3);
  events.forEach((e, i) => {
    assert.deepStrictEqual(Object.keys(e).sort(), ['bestLayout', 'bestScore', 'elapsedMs', 'emptyBaseline', 'evaluatedCount', 'gen', 'totalGens']);
    assert.strictEqual(e.gen, i + 1);
    assert.strictEqual(e.totalGens, 3);
    if (i) assert.ok(e.bestScore <= events[i - 1].bestScore && e.evaluatedCount >= events[i - 1].evaluatedCount);
  });
});

test('when every barrier makes things worse the optimizer returns no barrier', async () => {
  const fake = async (items) => items.map(({ circles }) => ({ time: circles.length ? 200 : 100, smooth: 5000, injured: 40, stuck: 0, nan: 0, wallEscapes: 0 }));
  const done = await O.optimize(small({ evaluateMany: fake }));
  assert.deepStrictEqual(done.layout, []);
  assert.strictEqual(done.verifiedScore, 1);
});

test('worker protocol: optimize streams progress then done; evaluate compares with empty; bad input is an error', async () => {
  const sent = [];
  const make = (preset) => O.serialEvaluator(preset, SMALL);
  await O.handleMessage({ type: 'optimize', presetId: 'hall', mode: 'balanced', seed: 2, barriers: 1, popSize: 3, generations: 2, trainSeeds: [1], verifySeeds: [11] }, (m) => sent.push(m), make);
  assert.deepStrictEqual(sent.map((m) => m.type), ['progress', 'progress', 'done']);
  assert.ok(Array.isArray(sent.at(-1).layout) && typeof sent.at(-1).verifiedScore === 'number');

  sent.length = 0;
  await O.handleMessage({ type: 'evaluate', presetId: 'hall', circles: [{ x: 12, y: 3, r: 0.4 }], seeds: [1, 2], mode: 'speed' }, (m) => sent.push(m), make);
  assert.strictEqual(sent[0].type, 'evaluated');
  assert.strictEqual(sent[0].perSeed.length, 2);
  assert.ok(Number.isFinite(sent[0].score));

  sent.length = 0;
  await O.handleMessage({ type: 'evaluate', presetId: 'hall', circles: [{ x: 14.2, y: 7.5, r: 0.5 }], seeds: [1], mode: 'speed' }, (m) => sent.push(m), make);
  assert.strictEqual(sent[0].type, 'error');
  assert.match(sent[0].message, /door/);

  sent.length = 0;
  await O.handleMessage({ type: 'optimize', presetId: 'nowhere' }, (m) => sent.push(m), make);
  await O.handleMessage({ type: 'what' }, (m) => sent.push(m), make);
  assert.deepStrictEqual(sent.map((m) => m.type), ['error', 'error']);
});
