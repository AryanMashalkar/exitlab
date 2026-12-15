// Tests for the workbench's own logic: the Worker pool (with a fake Worker), the renderer's pure helpers,
// the static server's allow-list and CSP, the shipped proof data, and the "no inline script/style/innerHTML" rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- pool, against a fake Worker
class FakeWorker {
  static made = [];
  constructor(url) { this.url = url; this.terminated = false; FakeWorker.made.push(this); }
  postMessage(msg) {
    setTimeout(() => {
      if (this.terminated) return;
      if (msg.seed === 666) return this.onerror({ message: 'boom' });
      if (msg.seed === 667) return this.onmessage({ data: { id: msg.id, error: 'bad job' } });
      this.onmessage({ data: { id: msg.id, result: { echo: msg.seed, worker: FakeWorker.made.indexOf(this) } } });
    }, 5);
  }
  terminate() { this.terminated = true; }
}
globalThis.Worker = FakeWorker;
require('../ui/pool.js');

test('pool: more jobs than workers all finish, using every worker', async () => {
  FakeWorker.made.length = 0;
  const pool = new ExitPool(3);
  const out = await Promise.all(Array.from({ length: 9 }, (_, i) => pool.run({ seed: i })));
  assert.deepEqual(out.map((r) => r.echo), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(out.map((r) => r.worker)).size, 3);
  assert.equal(pool.completed, 9);
  pool.terminate();
});

test('pool: a worker error or error reply rejects only that job and the worker is reused', async () => {
  const pool = new ExitPool(1);
  await assert.rejects(pool.run({ seed: 666 }), /boom/);
  await assert.rejects(pool.run({ seed: 667 }), /bad job/);
  assert.equal((await pool.run({ seed: 1 })).echo, 1);
  pool.terminate();
});

test('pool: terminate kills every worker, rejects queued and running jobs, and refuses new ones', async () => {
  FakeWorker.made.length = 0;
  const pool = new ExitPool(2);
  const jobs = Array.from({ length: 5 }, (_, i) => pool.run({ seed: i }).then(() => 'ok', (e) => e.message));
  pool.terminate();
  assert.ok(FakeWorker.made.every((w) => w.terminated));
  assert.deepEqual(await Promise.all(jobs), Array(5).fill('pool terminated'));
  await assert.rejects(pool.run({ seed: 1 }), /pool closed/);
});

test('pool: default size is min(hardwareConcurrency, 6), 4 when unknown', () => {
  Object.defineProperty(globalThis, 'navigator', { value: { hardwareConcurrency: 20 }, configurable: true });
  assert.equal(ExitPool.defaultSize(), 6);
  Object.defineProperty(globalThis, 'navigator', { value: { hardwareConcurrency: 4 }, configurable: true });
  assert.equal(ExitPool.defaultSize(), 4);
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  assert.equal(ExitPool.defaultSize(), 4);
});

// ---- renderer helpers
require('../ui/renderer.js');
test('crush colour: calm below 600, amber through 1500, crimson from 1700', () => {
  const parse = (s) => s.match(/\d+/g).map(Number);
  const [r0, g0, b0] = parse(ExitRenderer.crushColor(0)), [r1, g1, b1] = parse(ExitRenderer.crushColor(600));
  assert.deepEqual([r0, g0, b0], [r1, g1, b1]);
  assert.ok(g0 > r0, 'teal-ish, not red');
  assert.deepEqual(parse(ExitRenderer.crushColor(900)), parse(ExitRenderer.crushColor(1500)));
  assert.deepEqual(parse(ExitRenderer.crushColor(1700)), parse(ExitRenderer.crushColor(9000)));
  const [r2, g2] = parse(ExitRenderer.crushColor(1700));
  assert.ok(r2 > 150 && g2 < 60, 'crimson');
});

test('heat accumulates agent-seconds above 1600 N/m, independent of how time is sliced', () => {
  const cfg = { width: 10, height: 10 };
  const sim = { n: 3, out: [0, 0, 1], pressure: [2000, 1000, 5000], x: [2, 2, 2], y: [2, 2, 2] };
  const a = ExitRenderer.createHeat(cfg), b = ExitRenderer.createHeat(cfg);
  ExitRenderer.accumulateHeat(a, sim, 1);
  for (let i = 0; i < 10; i++) ExitRenderer.accumulateHeat(b, sim, 0.1);
  const cell = Math.floor(2 / 0.25) * a.nx + Math.floor(2 / 0.25);
  assert.ok(Math.abs(a.data[cell] - 1) < 1e-6, 'one crushed, in-room agent for 1 s');
  assert.ok(Math.abs(b.data[cell] - a.data[cell]) < 1e-5);
  assert.equal(a.data.reduce((s, v) => s + v, 0).toFixed(5), '1.00000', 'low-pressure and escaped agents add nothing');
  ExitRenderer.accumulateHeat(a, sim, 0);
  ExitRenderer.accumulateHeat(a, sim, NaN);
  assert.ok(Math.abs(a.data[cell] - 1) < 1e-6);
});

// ---- server
const serve = require('../serve.js');
test('server allow-list serves the app and nothing else', () => {
  for (const ok of ['/index.html', '/proof.html', '/ui/proofpage.js', '/ui/fonts/lilita-one-latin.woff2', '/style.css', '/ui/app.js', '/ui/worker.js', '/ui/fonts/ibm-plex-sans-latin.woff2', '/sim/engine.js', '/sim/presets.js', '/sim/optimizer.js']) assert.ok(serve.ALLOWED.test(ok), ok);
  for (const no of ['/serve.js', '/HANDOFF.md', '/SPEC.md', '/.git/config', '/sim/engine.test.js', '/sim/benchmark.js', '/sim/precomputed.json', '/ui/ui.test.js/..', '/ui/../serve.js', '/node_modules/x.js', '/ui/%2e%2e/serve.js']) assert.ok(!serve.ALLOWED.test(no), no);
});

test('server sends the strict CSP and refuses what is not allowed', async () => {
  const srv = http.createServer(serve.handler);
  await new Promise((r) => srv.listen(0, r));
  const port = srv.address().port;
  const get = (p, method = 'GET') => new Promise((res, rej) => http.request({ port, path: p, method }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', rej).end());
  try {
    const home = await get('/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.doesNotMatch(home.headers['content-security-policy'], /unsafe-/);
    assert.equal((await get('/ui/app.js')).headers['content-type'].startsWith('text/javascript'), true);
    assert.equal((await get('/serve.js')).status, 404);
    assert.equal((await get('/sim/engine.test.js')).status, 404);
    assert.equal((await get('/..%2fserve.js')).status, 404);
    assert.equal((await get('/index.html', 'POST')).status, 405);
  } finally { srv.close(); }
});

// ---- shipped files obey the rules in the brief
for (const page of ['index.html', 'proof.html']) test(`${page}: strict meta CSP matching the server, no inline script or style, no external URL`, () => {
  const html = read(page);
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  for (const part of ["default-src 'self'", "worker-src 'self'", "img-src 'self' data:", "style-src 'self'", "script-src 'self'"]) assert.ok(meta.includes(part), part);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'inline <script>');
  assert.ok(!/\sstyle\s*=/i.test(html), 'style attribute');
  assert.ok(!/<style[\s>]/i.test(html), '<style> block');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'inline event handler');
  assert.ok(!/(src|href)="https?:\/\//i.test(html), 'external URL');
  assert.ok(!/https?:\/\//.test(read('style.css')), 'external URL in css');
});

test('ui scripts: no innerHTML/outerHTML/insertAdjacentHTML/eval/document.write, no network calls', () => {
  for (const f of ['app.js', 'renderer.js', 'pool.js', 'worker.js', 'proofpage.js']) {
    const src = read(`ui/${f}`);
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(src), f);
    assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(src), f);
  }
});

// ---- proof data
const P = require('../sim/presets.js');
const proofSrc = read('ui/proof.js');
const sandbox = {}; new Function('globalThis', proofSrc)(sandbox);
const PROOF = sandbox.ExitProof;
test('recorded layouts: every one is legal in its venue, with at most 2 barriers', () => {
  for (const preset of P.PRESETS) for (const mode of ['speed', 'safety', 'balanced']) {
    const layout = PROOF.RECORDED[preset.id][mode];
    assert.ok(layout.length <= 2);
    assert.ok(P.legal(preset, layout).ok, `${preset.id}/${mode}: ${P.legal(preset, layout).reasons}`);
  }
});

test('held-out table: 4 venues x 3 objectives, the headline ranges and the pinch control hold', () => {
  assert.equal(PROOF.HELD_OUT.length, 4);
  const num = (s) => parseFloat(s.replace('%', ''));
  for (const v of PROOF.HELD_OUT) assert.equal(v.rows.length, 3);
  const safety = (id) => PROOF.HELD_OUT.find((v) => v.id === id).rows.find((r) => r.mode === 'safety');
  const cut = (id) => 1 - num(safety(id).injured) / PROOF.HELD_OUT.find((v) => v.id === id).empty.injured;
  for (const id of ['hall', 'auditorium', 'bend']) { assert.ok(cut(id) >= 0.3 && cut(id) <= 0.61, `${id} injury cut ${cut(id)}`); assert.ok(num(safety(id).pressure) >= 19 && num(safety(id).pressure) <= 40); }
  assert.ok(num(safety('pinch').pressure) < 5, 'pinch is the negative control');
  const bal = (id) => PROOF.HELD_OUT.find((v) => v.id === id).rows.find((r) => r.mode === 'balanced');
  assert.equal(bal('auditorium').time, '6.7%'); assert.equal(bal('auditorium').timeSeeds, '9/10');
  assert.equal(bal('bend').time, '5.4%'); assert.equal(bal('bend').timeSeeds, '8/10');
  assert.equal(PROOF.CURVE.reduce((m, c) => (c.time < m.time ? c : m)).speed, 2, 'fastest at 2 m/s');
});

test('live-search table: 4 venues x (safety, balanced), same shape as the offline table, honest about pinch', () => {
  assert.equal(PROOF.LIVE.length, 4);
  for (const v of PROOF.LIVE) {
    assert.deepEqual(v.rows.map((r) => r.mode), ['safety', 'balanced']);
    const off = PROOF.HELD_OUT.find((o) => o.id === v.id);
    assert.deepEqual(v.empty, off.empty, 'same empty-room baseline on the same seeds');
    for (const r of v.rows) for (const k of ['layout', 'time', 'timeSeeds', 'pressure', 'pressureSeeds', 'injured', 'injuredSeeds']) assert.equal(typeof r[k], 'string', `${v.id}.${r.mode}.${k}`);
  }
  const pinch = PROOF.LIVE.find((v) => v.id === 'pinch');
  assert.ok(pinch.rows.every((r) => parseFloat(r.time) < 0), 'live pinch layouts were slower: the table must say so');
});

test('vercel.json sends exactly the CSP that serve.js sends, plus nosniff', () => {
  const v = JSON.parse(read('vercel.json'));
  const h = Object.fromEntries(v.headers[0].headers.map((x) => [x.key, x.value]));
  assert.equal(h['Content-Security-Policy'], serve.CSP);
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(v.headers[0].source, '/(.*)');
});

test('static hosting: the worker and its imports use relative paths, so a sub-path host (GitHub Pages) works', () => {
  assert.ok(!/new Worker\(\s*['"`]\//.test(read('ui/pool.js')), 'absolute worker URL');
  assert.match(read('ui/pool.js'), /url = 'ui\/worker\.js'/);
  assert.match(read('ui/worker.js'), /importScripts\('\.\.\/sim\/engine\.js', '\.\.\/sim\/presets\.js'\)|importScripts\('\.\.\/sim\/engine\.js','\.\.\/sim\/presets\.js'\)/);
  for (const page of ['index.html', 'proof.html']) assert.ok(!/(src|href)="\//.test(read(page)), `root-absolute asset URL in ${page}`);
  assert.ok(!/url\(["']?\//.test(read('style.css')), 'root-absolute url() in style.css');
});

test('index.html: Results sit in the right rail next to Evolve; button and canvas names say "verified"', () => {
  const html = read('index.html');
  const rail = html.slice(html.indexOf('class="rail evolve-rail"'), html.indexOf('</section>', html.indexOf('class="rail evolve-rail"')));
  assert.ok(rail.includes('id="resultsBlock"') && rail.includes('id="runBtn"') && rail.includes('id="evolveBtn"') && rail.includes('id="loadVerified"'));
  assert.ok(!/Recorded/.test(html) && !/Recorded/.test(read('ui/app.js')), 'old "Recorded" wording');
  assert.match(read('ui/app.js'), /Verified \$\{MODE_NAME\[state\.mode\]\} layout \(10-seed offline\)/);
  assert.ok(!/drawer below/.test(html), 'stale "drawer below" pointer');
  assert.match(html, /data-rate="2" aria-pressed="true"/);
});

test('proof lives on its own page: linked from the workbench, no drawer left in index.html', () => {
  const html = read('index.html'), proof = read('proof.html');
  assert.ok(!/id="proof"|id="proofToggle"|id="proofBody"|id="curve"/.test(html), 'proof drawer markup still in index.html');
  assert.ok(!/proofToggle|fillProofTable|drawCurve/.test(read('ui/app.js')), 'drawer code still in app.js');
  assert.equal((html.match(/href="proof\.html"/g) || []).length, 2, 'header link and results link');
  for (const id of ['proofBody', 'liveBody', 'curve', 'proofTitle']) assert.ok(proof.includes(`id="${id}"`), id);
  assert.match(proof, /href="index\.html"/);
  assert.match(proof, /<script src="ui\/proofpage\.js"><\/script>/);
});

test('chrome colours: you = cobalt, search = violet, and pressure colours are not reused for buttons', () => {
  const css = read('style.css');
  assert.match(css, /--you: #2456d6/); assert.match(css, /--evo: #6a3fd0/);
  for (const sel of ['.btn-primary', '.btn-evo', '.btn-evo-line']) assert.ok(css.includes(sel), sel);
  assert.ok(!/\.btn[^{]*\{[^}]*(var\(--crush\)|var\(--strain\)|var\(--calm\))/.test(css), 'pressure colour on a button');
  const html = read('index.html');
  assert.match(html, /id="evolveBtn"[^>]*>|class="btn btn-evo" id="evolveBtn"/);
});

test('guided first use: a 3-step strip, tags that say which plan you control, heatmap on, one-line stats, tabs', () => {
  const html = read('index.html'), app = read('ui/app.js'), css = read('style.css');
  assert.equal((html.match(/class="step-n /g) || []).length, 3);
  assert.ok(html.indexOf('class="steps"') > html.indexOf('id="playBtn"') && html.indexOf('class="steps"') < html.indexOf('id="stage"'), 'strip sits between the transport and the canvases');
  assert.match(html, /id="tagA"/); assert.match(html, /id="tagB"/);
  assert.match(app, /Baseline, fixed/); assert.match(app, /Yours: click or drag/); assert.match(app, /Search result, fixed/);
  assert.match(html, /id="heatToggle" checked/); assert.match(app, /heat: true,/);
  assert.match(app, /\$\{chk\.injured\} injured/);
  assert.match(css, /\.view-live \{[^}]*white-space: nowrap/);
  for (const page of ['index.html', 'proof.html']) {
    const doc = read(page);
    assert.equal((doc.match(/class="tab"/g) || []).length + (doc.match(/class="tab" aria-current="page"/g) || []).length, 2, `${page} tabs`);
    assert.equal((doc.match(/aria-current="page"/g) || []).length, 1, `${page} marks one current tab`);
  }
});

test('challenge links: encode then decode returns the same state; bad input is clamped or refused', () => {
  const SH = require('./share.js');
  const s = { presetId: 'auditorium', mode: 'safety', seed: 213, speed: 3.0, circles: [{ x: 17.6, y: 7.4, r: 0.5 }, { x: 16.1, y: 9.2, r: 0.4 }] };
  assert.deepEqual(SH.decode(SH.encode(s)), s);
  assert.deepEqual(SH.decode(SH.encode({ ...s, circles: [] })).circles, []);
  const wild = SH.decode('#v=hall&m=nope&s=99999&p=9&b=1,2,9;3,4,0.1;5,6,0.4');
  assert.equal(wild.mode, 'balanced'); assert.equal(wild.seed, 9999); assert.equal(wild.speed, 3.5);
  assert.equal(wild.circles.length, 2); assert.deepEqual(wild.circles.map((c) => c.r), [0.6, 0.3]);
  assert.equal(SH.decode('#v=evil&m=safety'), null);
  assert.equal(SH.decode('#v=hall&b=a,b,c'), null);
  assert.equal(SH.decode('#' + 'v=hall&'.repeat(60)), null);
  assert.equal(SH.decode(''), null);
  // every barrier a link can carry must be one the venue can check for legality
  const P = require('../sim/presets.js');
  assert.equal(P.legal(P.byId('hall'), SH.decode('#v=hall&b=0.5,0.5,0.5').circles).ok, false);
});

test('stats: Clopper-Pearson matches known values; door flow is N / (w T)', () => {
  const { clopperPearson, specificFlow } = require('./stats.js');
  const [lo, hi] = clopperPearson(9, 10); assert.ok(Math.abs(lo - 0.555) < 0.002 && Math.abs(hi - 0.9975) < 0.002, `${lo} ${hi}`);
  const [l0, h0] = clopperPearson(0, 10); assert.equal(l0, 0); assert.ok(Math.abs(h0 - 0.3085) < 0.002);
  const [l5, h5] = clopperPearson(5, 10); assert.ok(Math.abs(l5 - 0.1871) < 0.002 && Math.abs(h5 - 0.8129) < 0.002);
  assert.ok(Math.abs(specificFlow(200, 1.1, 104.9) - 1.733) < 0.001);
});

test('control venue: the pinch gate never shows the green "Clear gain" banner; a no-crush-benefit result is neutral', () => {
  const app = read('ui/app.js');
  assert.match(app, /Control venue \\u2014 no reliable gain/);
  assert.ok(app.indexOf("state.presetId === 'pinch'") < app.indexOf("Clear gain on seed"), 'pinch branch comes before the green one');
  assert.match(app, /j\.crush <= 0 && j\.inj <= 0\.02/);
});

test('crowd surge pill, challenge-link button, workflow and stats are wired in', () => {
  const html = read('index.html'), proof = read('proof.html');
  assert.match(html, /id="surgeBtn"/); assert.match(html, /id="shareBtn"/); assert.match(html, /ui\/share\.js/);
  assert.match(proof, /ui\/stats\.js/); assert.match(proof, /id="ciBody"/); assert.match(proof, /id="flowBody"/);
  assert.match(read('.github/workflows/test.yml'), /node --test/);
});
