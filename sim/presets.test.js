const test = require('node:test');
const assert = require('node:assert');
const S = require('./engine.js');
const P = require('./presets.js');

const hall = P.byId('hall');

test('the pillar proven in Phase 1 is a legal barrier in the hall', () => {
  const locked = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, 'locked.json'), 'utf8')).pillar;
  assert.deepStrictEqual(P.legal(hall, [locked]), { ok: true, reasons: [] });
});

test('barriers that seal the door, sit in a wall or start on the crowd are illegal', () => {
  const bad = (c) => P.legal(hall, [c]).ok;
  assert.strictEqual(bad({ x: 14.2, y: 7.5, r: 0.5 }), false, 'in front of the door');
  assert.strictEqual(bad({ x: 14.0, y: 14.0, r: 0.5 }), false, 'against the top wall');
  assert.strictEqual(bad({ x: 9, y: 7.5, r: 0.5 }), false, 'on the starting crowd');
  assert.strictEqual(bad({ x: 12, y: 3, r: 1.5 }), false, 'radius out of range');
  assert.strictEqual(bad({ x: NaN, y: 3, r: 0.5 }), false, 'not a number');
  assert.strictEqual(P.legal(hall, [{ x: 12, y: 3, r: 0.5 }, { x: 12.4, y: 3.2, r: 0.5 }]).ok, false, 'barriers touching');
});

for (const preset of P.PRESETS) {
  test(`${preset.id}: a small crowd leaves the empty room without sticking`, () => {
    const done = S.run(P.makeConfig(preset, [], 7, { count: 40 }), 200);
    assert.deepStrictEqual([done.escaped, done.stuck, done.nan, done.wallEscapes], [40, 0, 0, 0]);
  });
  test(`${preset.id}: the starting crowd clears every wall`, () => {
    const sim = S.createSim(P.makeConfig(preset, [], 3));
    const segs = [...preset.cfg.segments];
    for (let i = 0; i < sim.n; i++) for (const [x1, y1, x2, y2] of segs) {
      const t = Math.max(0, Math.min(1, ((sim.x[i] - x1) * (x2 - x1) + (sim.y[i] - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
      assert.ok(Math.hypot(sim.x[i] - x1 - t * (x2 - x1), sim.y[i] - y1 - t * (y2 - y1)) > sim.r[i], `agent ${i} on a wall`);
    }
  });
  test(`${preset.id}: some barrier position is legal`, () => {
    const { x0, y0, x1, y1 } = preset.bounds[0];
    let found = false;
    for (let x = x0; x <= x1 && !found; x += 0.25) for (let y = y0; y <= y1 && !found; y += 0.25) found = P.legal(preset, [{ x, y, r: 0.3 }]).ok;
    assert.ok(found);
  });
}
