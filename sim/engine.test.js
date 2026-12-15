const test = require('node:test');
const assert = require('node:assert');
const S = require('./engine.js');

// Big empty room, exit far away: walls have no influence on agents in the middle.
const open = (agents, extra = {}) =>
  S.createSim({ width: 40, height: 40, exit: { y: 20, width: 2 }, agents, speed: 0, noise: 0, seed: 1, ...extra });
const a = (x, y, vx = 0, vy = 0, r = 0.3) => ({ x, y, vx, vy, r });
const steps = (sim, n) => { for (let i = 0; i < n; i++) sim.step(); };

test('same seed gives the same state hash, another seed does not', () => {
  const run = (seed) => {
    const sim = S.createSim({ width: 10, height: 10, exit: { y: 5, width: 1.2 }, count: 40, speed: 3, seed });
    steps(sim, 500);
    return sim.hash();
  };
  assert.strictEqual(run(7), run(7));
  assert.notStrictEqual(run(7), run(8));
});

test('a lone agent relaxes toward desired speed over tau', () => {
  const sim = open([a(10, 20)], { speed: 2 });
  steps(sim, Math.round(S.P.tau / S.P.dt));
  assert.ok(Math.abs(sim.vx[0] - 2 * (1 - Math.exp(-1))) < 0.03, `vx=${sim.vx[0]}`);
});

test('overlapping agents push apart and register pressure', () => {
  const sim = open([a(20, 20), a(20.5, 20)]);
  sim.step();
  assert.ok(sim.vx[0] < 0 && sim.vx[1] > 0);
  assert.ok(sim.pressure[0] > 0);
});

test('tangential friction opposes sliding of pressed bodies', () => {
  const slide = (gap) => {
    const sim = open([a(20, 20, 0, 1), a(20 + gap, 20, 0, -1)]);
    sim.step();
    return sim.vy[0] - sim.vy[1];
  };
  const free = slide(2); // not touching: only the tau relaxation
  const pressed = slide(0.55); // 5 cm overlap
  assert.ok(pressed < free - 0.1, `pressed=${pressed} free=${free}`);
});

test('a wall stops an agent running into it', () => {
  const sim = open([a(38, 10, 5, 0)]);
  steps(sim, 1000);
  assert.ok(sim.x[0] < 40 - 0.2);
  assert.strictEqual(sim.check().wallEscapes, 0);
});

test('a pillar stops an agent running into it', () => {
  const sim = open([a(18, 20, 4, 0)], { circles: [{ x: 20, y: 20, r: 0.5 }] });
  for (let i = 0; i < 1000; i++) {
    sim.step();
    assert.ok(Math.hypot(sim.x[0] - 20, sim.y[0] - 20) > 0.5);
  }
});

test('flow field routes around a barrier instead of into it', () => {
  const sim = S.createSim({
    width: 10, height: 10, exit: { y: 5, width: 1.2 }, agents: [a(6, 5)], speed: 2, noise: 0, seed: 1,
    segments: [[7, 3, 7, 7]],
  });
  const [, dy] = sim.direction(6, 5.3);
  assert.ok(dy > 0.5, `dy=${dy}`);
  for (let i = 0; i < 8000 && sim.escaped < 1; i++) sim.step();
  assert.strictEqual(sim.escaped, 1);
});

test('run counts exits and reports stuck agents at the time cap', () => {
  const cfg = { width: 10, height: 10, exit: { y: 5, width: 1.2 }, count: 10, speed: 1.5, seed: 3 };
  const done = S.run(cfg, 120);
  assert.deepStrictEqual([done.escaped, done.stuck, done.nan, done.wallEscapes], [10, 0, 0, 0]);
  assert.ok(done.time > 1 && done.time < 120);
  assert.strictEqual(S.run(cfg, 0.5).stuck, 10);
});

test('spawn positions do not depend on the obstacles', () => {
  const base = { width: 15, height: 15, exit: { y: 7.5, width: 1.2 }, count: 50, speed: 3, seed: 5 };
  const one = S.createSim(base);
  const two = S.createSim({ ...base, circles: [{ x: 13, y: 7.5, r: 0.5 }] });
  assert.deepStrictEqual([...one.x, ...one.y, ...one.r], [...two.x, ...two.y, ...two.r]);
});

test('a brief contact spike is not a sustained crush injury', () => {
  const sim = open([a(20, 20), a(20.2, 20)]); // 0.4 m of overlap: huge force, gone within ~30 ms
  steps(sim, 200);
  assert.ok(sim.peakPressure > S.P.injury, `raw peak ${sim.peakPressure}`);
  assert.ok(sim.smoothPeak < sim.peakPressure / 2, `smooth ${sim.smoothPeak}`);
  const c = sim.check();
  assert.deepStrictEqual([c.injured, c.injuredRaw], [0, 2]);
});

test('an agent squeezed for half a second is a sustained crush injury', () => {
  const sim = open([a(20, 20)], { circles: [{ x: 20, y: 19.3, r: 0.5 }, { x: 20, y: 20.7, r: 0.5 }] });
  steps(sim, 250);
  assert.strictEqual(sim.check().injured, 1);
  assert.ok(sim.smoothPeak > S.P.injury);
});

test('the step size can be halved', () => {
  const sim = open([a(10, 10)], { dt: 0.001 });
  steps(sim, 1000);
  assert.ok(Math.abs(sim.time - 1) < 1e-9);
});
