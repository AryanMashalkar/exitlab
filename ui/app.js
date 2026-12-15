// ExitLab workbench. Wires the frozen simulation (sim/*.js) to the canvas, the Web Worker pool and the proof drawer.
// All dynamic text goes through textContent and createElement; markup is never built from strings.
(function () {
  'use strict';
  const P = ExitPresets, S = ExitSim, O = ExitOptimizer, R = ExitRenderer, PROOF = ExitProof;
  const $ = (id) => document.getElementById(id);
  const DT = S.P.dt;
  const SIM_PER_SEC = 4;       // simulated seconds per wall second at 1x: a ~100 s evacuation plays in ~25 s
  const FRAME_BUDGET_MS = 11;  // most stepping we allow per frame, so the page stays at 60 FPS
  const LIVE = { barriers: 2, popSize: 6, initial: 5, generations: 3, trainSeeds: [1], verifySeeds: [11], finalists: 2, windowSec: 40, markSec: 8, minGain: 0.03 };
  const VENUES = [
    { id: 'auditorium', name: 'Campus Fest Auditorium', note: '200 people, one 1.1 m side door' },
    { id: 'hall', name: 'Standard Bottleneck Hall', note: '200 people, 1.0 m door' },
    { id: 'bend', name: 'Nightclub Corridor Bend', note: '180 people, a 90 degree turn to the door' },
    { id: 'pinch', name: 'Concourse Pinch Gate (control)', note: '200 people; a barrier rarely helps here' },
  ];
  const MODE_NAME = { safety: 'cut crush', balanced: 'balanced', speed: 'exit time' };
  const MINUS = '−', TIMES = '×';
  const MODE_NOTE = { safety: 'Lowers pressure and injuries. Time may rise a little.', balanced: 'Weighs exit time and crush together.', speed: 'Exit time only. Gains are small and venue-dependent.' };

  const state = {
    presetId: 'auditorium', mode: 'balanced', speed: 2.0, seed: 211,
    circles: [], source: 'verified', selected: -1, evolved: null, evolvedNote: '',
    playing: true, finished: false, rate: 2, rateChosen: false, compare: false, compareLeft: 'empty', heat: false,
    results: {}, running: false, busy: false, ghosts: [], dragging: false, illegal: null, behind: false,
  };
  const slots = [];  // one per visible canvas: { kind, circles, sim, heat, arrows, renderer, ... }
  let pool = null, rebuildTimer = 0, statusTimer = 0, autoTimer = 0, evalPromise = null, evolveQueued = false;
  const meter = { sim: 0, wall: 0 };  // simulated seconds actually advanced per wall second, for the device-limit note
  const debug = { frames: 0, frameMs: [], stepMs: [], evolve: null, evolveRuns: [] };
  window.ExitLabDebug = debug;

  // A terminated pool rejects its pending jobs on purpose; do not let that reach the console.
  window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.message === 'pool terminated') e.preventDefault(); });

  const preset = () => P.byId(state.presetId);
  const copy = (c) => c.map((b) => ({ x: b.x, y: b.y, r: b.r }));
  const fmt = {
    t: (v) => `${v.toFixed(1)} s`,
    p: (v) => Math.round(v).toLocaleString('en-US'),
    n: (v) => `${Math.round(v)}`,
  };
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function say(text, warn = false) { const s = $('status'); s.textContent = text; s.classList.toggle('warn', warn); }
  function flash(text) { say(text, true); clearTimeout(statusTimer); statusTimer = setTimeout(() => say(describe()), 3500); }

  // ---------------------------------------------------------------- views and simulations
  function viewKinds() {
    const yours = { kind: 'yours', circles: state.circles };
    if (!state.compare) return [yours];
    const right = state.evolved ? { kind: 'evolved', circles: state.evolved } : yours;
    const left = state.compareLeft === 'yours' && state.evolved ? yours : { kind: 'empty', circles: [] };
    return [left, right];
  }
  function kindName(kind) {
    if (kind === 'empty') return 'Empty room';
    if (kind === 'evolved') return 'Evolved layout';
    if (state.source === 'verified' && state.circles.length) return `Verified ${MODE_NAME[state.mode]} layout (10-seed offline)`;
    return state.circles.length ? 'My layout' : 'My layout (no barriers)';
  }
  function buildSims() {
    clearTimeout(rebuildTimer);
    const p = preset(), kinds = viewKinds();
    $('stage').dataset.preset = p.id;
    $('stage').dataset.compare = String(kinds.length === 2);
    $('viewB').hidden = kinds.length < 2;
    kinds.forEach((k, i) => {
      const cfg = P.makeConfig(p, k.circles, state.seed, { speed: state.speed });
      const sim = S.createSim(cfg);
      const canvas = $(i ? 'canvasB' : 'canvasA');
      const prev = slots[i];
      slots[i] = { kind: k.kind, circles: k.circles, cfg, sim, heat: R.createHeat(cfg), arrows: R.makeArrows(sim, cfg, k.circles), canvas, renderer: prev ? prev.renderer : R.createRenderer(canvas), nameEl: $(i ? 'nameB' : 'nameA'), liveEl: $(i ? 'liveB' : 'liveA') };
      slots[i].nameEl.textContent = kindName(k.kind);
    });
    slots.length = kinds.length;
    state.finished = false;
    updateEditable();
    updatePlayLabel();
  }
  function scheduleRebuild() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(buildSims, 220); }
  const yoursSlot = () => slots.find((s) => s && s.kind === 'yours');
  function updateEditable() {
    slots.forEach((s) => s.canvas.classList.toggle('editable', s.kind === 'yours' && !state.busy));
    slots.forEach((s, i) => {
      s.canvas.tabIndex = s.kind === 'yours' ? 0 : -1;
      s.canvas.setAttribute('aria-label', `${kindName(s.kind)} in the ${preset().name}. ${s.circles.length} barrier${s.circles.length === 1 ? '' : 's'}.${s.kind === 'yours' ? ' Arrow keys move the selected barrier.' : ''}`);
    });
    const yours = yoursSlot();
    $('leftPick').hidden = !(state.compare && state.evolved);
    $('compareLeft').disabled = !state.evolved;
  }

  // ---------------------------------------------------------------- playback loop
  let last = performance.now(), acc = 0;
  function frame(now) {
    const wall = Math.min(0.1, (now - last) / 1000);
    debug.frames++; if (debug.frameMs.length < 4000) debug.frameMs.push(now - last);
    last = now;
    let stepped = false, stepsDone = 0;
    const active = slots.filter((s) => s.sim.escaped < s.sim.n && s.sim.time < 300);
    if (state.playing && !state.dragging && !state.busy && active.length) {
      acc += wall * SIM_PER_SEC * state.rate;
      const want = Math.floor(acc / DT);
      acc -= want * DT;
      const t0 = performance.now();
      let done = 0;
      while (done < want) {
        const chunk = Math.min(20, want - done);
        for (const s of active) for (let k = 0; k < chunk; k++) { if (s.sim.escaped >= s.sim.n) break; s.sim.step(); }
        done += chunk;
        if (performance.now() - t0 > FRAME_BUDGET_MS) break;
      }
      stepped = done > 0; stepsDone = done;
      state.behind = done < want * 0.9;
      acc = 0;
      if (debug.stepMs.length < 4000) debug.stepMs.push(performance.now() - t0);
      for (const s of slots) R.accumulateHeat(s.heat, s.sim, done * DT);
    }
    slots.forEach((s, i) => {
      s.renderer.draw({
        preset: preset(), circles: s.kind === 'yours' ? state.circles : s.circles, sim: s.sim, heat: s.heat, showHeat: state.heat, arrows: s.arrows,
        ghosts: s.kind === 'yours' ? state.ghosts : [], selected: s.kind === 'yours' ? state.selected : -1, illegal: s.kind === 'yours' ? state.illegal : null, editable: s.kind === 'yours' && !state.busy,
      });
      const chk = s.sim.check();
      const out = s.sim.escaped >= s.sim.n;
      s.liveEl.textContent = `${out ? 'cleared' : 't'} ${s.sim.time.toFixed(1)} s · ${s.sim.escaped}/${s.sim.n} out · crush ${Math.round(s.sim.smoothPeak).toLocaleString('en-US')} N/m · injured ${chk.injured}`;
    });
    if (slots.length && !active.length && !state.finished && slots.every((s) => s.sim.escaped >= s.sim.n || s.sim.time >= 300)) {
      state.finished = true; state.playing = false; updatePlayLabel(); say(describe());
    }
    if (stepped) {
      meter.sim += stepsDone * DT; meter.wall += wall;
      if (meter.wall >= 1.5) {
        const got = meter.sim / meter.wall / SIM_PER_SEC, limited = state.rateChosen && got < state.rate * 0.9;
        $('rateNote').hidden = !limited;
        if (limited) $('rateNote').textContent = `Device-limited to ~${got.toFixed(1)}${TIMES}`;
        meter.sim = meter.wall = 0;
      }
    }
    requestAnimationFrame(frame);
  }

  function describe() {
    const p = preset(), n = state.circles.length;
    const layout = n ? `${n} barrier${n > 1 ? 's' : ''}` : 'no barriers';
    const seedNote = (state.seed === 1 || state.seed === 11) ? ' Seeds 1 and 11 were used by the live search, so the layout it finds is not tested out of sample here.' : '';
    if (state.finished) {
      return slots.map((s) => `${kindName(s.kind)}: ${s.sim.escaped >= s.sim.n ? `cleared in ${s.sim.time.toFixed(1)} s` : `${s.sim.n - s.sim.escaped} still inside at ${s.sim.time.toFixed(0)} s`}, ${s.sim.check().injured} injured, crush ${Math.round(s.sim.smoothPeak).toLocaleString('en-US')} N/m.`).join(' ');
    }
    return `${p.name}, ${MODE_NAME[state.mode]} objective, seed ${state.seed}, ${state.speed.toFixed(1)} m/s, ${layout}. Each dot is a person, coloured by the contact pressure on them.${seedNote}`;
  }

  function updatePlayLabel() {
    const b = $('playBtn');
    b.textContent = state.finished ? 'Replay' : (state.playing ? 'Pause' : 'Play');
  }

  // ---------------------------------------------------------------- barrier editing
  function legalWith(circles) { return P.legal(preset(), circles); }
  function layoutChanged(source = 'edited') {
    state.source = source;
    delete state.results.yours;
    $('verdict').hidden = true;
    renderBarriers(); renderResults();
    state.playing = true; state.finished = false;
    scheduleRebuild();
    say(describe());
  }
  function renderBarriers() {
    const ul = $('barrierList');
    ul.replaceChildren();
    state.circles.forEach((c, i) => {
      const li = el('li'), b = el('button', 'btn');
      b.type = 'button'; b.setAttribute('aria-pressed', String(i === state.selected));
      b.append(el('span', '', `Barrier ${i + 1}`), el('span', 'num', `${c.x.toFixed(1)}, ${c.y.toFixed(1)} · r ${c.r.toFixed(2)}`));
      b.addEventListener('click', () => { state.selected = i === state.selected ? -1 : i; renderBarriers(); });
      li.append(b); ul.append(li);
    });
    $('barrierCount').textContent = `${state.circles.length} / 2`;
    $('addBarrier').disabled = state.busy || state.circles.length >= 2;
    $('removeBarrier').disabled = state.busy || state.selected < 0;
    const r = $('radius');
    r.disabled = state.busy || state.selected < 0;
    if (state.selected >= 0) { r.value = state.circles[state.selected].r; $('radiusOut').textContent = `${state.circles[state.selected].r.toFixed(2)} m`; }
    $('clearBarriers').disabled = state.busy || !state.circles.length;
    $('runBtn').disabled = state.busy || state.running;
    const yours = yoursSlot();
    updateEditable();
  }
  function tryReplace(next, silent) {
    const l = legalWith(next);
    if (l.ok) { state.circles = next; state.illegal = null; return true; }
    if (!silent) flash(`Not allowed: ${l.reasons[0].replace(/^barrier \d+: /, '')}.`);
    return false;
  }
  function addBarrier(at) {
    if (state.circles.length >= 2) { flash('Two barriers is the limit. Remove one first.'); return false; }
    const r = Number($('radius').value) || 0.4;
    let c = at ? { x: at.x, y: at.y, r } : null;
    if (!c) {
      const probes = O.probeLayouts(preset(), S.rng(11), 80, 1);
      const found = probes.map((l) => l[0]).find((b) => legalWith([...state.circles, b]).ok);
      if (!found) { flash('No free legal spot left for another barrier.'); return false; }
      c = { x: found.x, y: found.y, r: Math.min(0.6, Math.max(0.3, found.r)) };
    }
    const next = [...state.circles, c];
    if (!tryReplace(next)) return false;
    state.selected = next.length - 1;
    layoutChanged();
    return true;
  }
  function removeSelected() {
    if (state.selected < 0) return;
    state.circles = state.circles.filter((_, i) => i !== state.selected);
    state.selected = -1;
    layoutChanged();
  }
  function nudge(dx, dy) {
    if (state.selected < 0) return;
    const c = state.circles[state.selected], next = copy(state.circles);
    next[state.selected] = { ...c, x: c.x + dx, y: c.y + dy };
    if (tryReplace(next)) { renderBarriers(); delete state.results.yours; state.playing = true; scheduleRebuild(); state.source = 'edited'; }
  }

  function attachCanvas(canvas, index) {
    let drag = null;
    const slot = () => slots[index];
    const own = () => slot() && slot().kind === 'yours' && !state.busy;
    canvas.addEventListener('pointerdown', (e) => {
      if (!own()) return;
      canvas.focus({ preventScroll: true });
      const w = slot().renderer.toWorld(e.clientX, e.clientY);
      const hit = state.circles.findIndex((c) => Math.hypot(c.x - w.x, c.y - w.y) <= c.r + 0.2);
      if (hit >= 0) {
        state.selected = hit; renderBarriers();
        drag = { i: hit, dx: state.circles[hit].x - w.x, dy: state.circles[hit].y - w.y, moved: false };
        state.dragging = true; canvas.setPointerCapture(e.pointerId); canvas.classList.add('grabbing');
      } else if (preset().bounds.some((b) => w.x >= b.x0 - 0.3 && w.x <= b.x1 + 0.3 && w.y >= b.y0 - 0.3 && w.y <= b.y1 + 0.3)) {
        addBarrier(w);
      } else { state.selected = -1; renderBarriers(); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const w = slot().renderer.toWorld(e.clientX, e.clientY);
      const next = copy(state.circles);
      next[drag.i] = { ...next[drag.i], x: w.x + drag.dx, y: w.y + drag.dy };
      drag.moved = true;
      if (!tryReplace(next, true)) state.illegal = { ...next[drag.i] }; else { state.illegal = null; renderBarriers(); }
    });
    const end = (e) => {
      if (!drag) return;
      const moved = drag.moved; drag = null; state.dragging = false; state.illegal = null; canvas.classList.remove('grabbing');
      if (moved) layoutChanged();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => {
      if (!own()) return;
      const w = slot().renderer.toWorld(e.clientX, e.clientY);
      const hit = state.circles.findIndex((c) => Math.hypot(c.x - w.x, c.y - w.y) <= c.r + 0.2);
      if (hit >= 0) { e.preventDefault(); state.selected = hit; removeSelected(); }
    });
    canvas.addEventListener('keydown', (e) => {
      if (!own()) return;
      const step = e.shiftKey ? 0.5 : 0.1;
      const keys = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (keys[e.key]) { e.preventDefault(); nudge(...keys[e.key]); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
      else if (e.key === 'Enter' || e.key === '+') { e.preventDefault(); addBarrier(); }
      else if ((e.key === ']' || e.key === '[') && state.circles.length) { e.preventDefault(); const n = state.circles.length; state.selected = (state.selected + (e.key === ']' ? 1 : n - 1) + n) % n; renderBarriers(); }
      else if (e.key === 'Escape') { state.selected = -1; renderBarriers(); }
    });
  }

  // ---------------------------------------------------------------- results
  const poolSize = () => ExitPool.defaultSize();
  function getPool() { if (!pool || pool.closed) pool = new ExitPool(poolSize()); return pool; }
  const job = (circles, extra = {}) => ({ presetId: state.presetId, circles, seed: state.seed, cap: 300, mark: 0, speed: state.speed, ...extra });

  function delta(v, base) {
    if (!(base > 0)) return null;
    const d = (v - base) / base * 100;
    const text = Math.abs(d) < 0.5 ? '±0%' : `${d < 0 ? MINUS : '+'}${Math.abs(Math.round(d))}%`;
    return { text, cls: d < -1 ? 'good' : d > 1 ? 'bad' : 'flat' };
  }
  function cell(value, text, base, pendingText) {
    const td = el('td', 'r');
    if (value === undefined) { td.append(el('span', 'pending', pendingText)); return td; }
    td.append(document.createTextNode(text));
    if (base !== undefined) { const d = delta(value, base); if (d) td.append(el('span', `delta ${d.cls}`, d.text)); }
    return td;
  }
  function renderResults() {
    $('resSeed').textContent = `seed ${state.seed}`;
    const body = $('resBody'); body.replaceChildren();
    const rows = [['empty', 'Empty room'], ['yours', 'My layout'], ...(state.evolved ? [['evolved', 'Evolved layout']] : [])];
    const e = state.results.empty;
    for (const [key, label] of rows) {
      const r = state.results[key], tr = el('tr'), th = el('th', '', label);
      th.scope = 'row';
      if (key === 'yours') th.append(el('span', 'sub', state.circles.length ? `${state.circles.length} barrier${state.circles.length > 1 ? 's' : ''}` : 'no barriers'));
      if (key === 'evolved') th.append(el('span', 'sub', state.evolvedNote || `${state.evolved.length} barrier${state.evolved.length > 1 ? 's' : ''}`));
      tr.append(th);
      const wait = state.running ? 'running' : '—';
      const base = key === 'empty' ? undefined : e;
      tr.append(cell(r && r.time, r ? r.time.toFixed(1) : '', base && base.time, wait), cell(r && r.smooth, r ? fmt.p(r.smooth) : '', base && base.smooth, wait), cell(r && r.injured, r ? fmt.n(r.injured) : '', base && base.injured, wait));
      body.append(tr);
    }
  }

  // Marginal-gain rule from the brief: pressure and injuries cut < 5% AND time cut < 3%.
  function judge(key) {
    const e = state.results.empty, r = state.results[key];
    if (!e || !r) return null;
    const cut = (a, b) => (b > 0 ? 1 - a / b : 0);
    const time = cut(r.time, e.time), crush = cut(r.smooth, e.smooth), inj = cut(r.injured, e.injured);
    const marginal = crush < 0.05 && inj < 0.05 && time < 0.03;
    const worse = crush < -0.05 || inj < -0.05 || time < -0.03;
    return { time, crush, inj, marginal, worse };
  }
  function showVerdict() {
    const v = $('verdict'); v.replaceChildren(); v.className = 'verdict';
    const key = state.results.evolved && state.evolved ? 'evolved' : 'yours';
    const j = judge(key);
    const words = (x, up, down) => `${Math.abs(Math.round(x * 100))}% ${x >= 0 ? down : up}`;
    const who = key === 'evolved' ? 'Evolved' : (state.source === 'verified' && state.circles.length ? 'Verified' : 'Your');
    if (j) {
      const detail = `${who} layout vs empty on seed ${state.seed}: crush ${words(j.crush, 'higher', 'lower')}, injuries ${words(j.inj, 'higher', 'lower')}, time ${words(j.time, 'longer', 'shorter')}.`;
      const anyBetter = j.crush >= 0.05 || j.inj >= 0.05 || j.time >= 0.03;
      if (j.worse && anyBetter) {
        v.classList.add('marginal');
        v.append(el('strong', '', 'Mixed result on this seed'), el('span', '', `${detail} It helps one measure and hurts another. Try other seeds before trusting it.`));
      } else if (j.worse) {
        v.classList.add('marginal');
        v.append(el('strong', '', 'Worse than the empty room on this seed'), el('span', '', `${detail} The empty room may be the better choice.`));
      } else if (j.marginal) {
        v.classList.add('marginal');
        v.append(el('strong', '', 'Marginal / noisy gain \u2014 empty layout may be just as good'), el('span', '', `${detail} A gain this small is within seed-to-seed noise.`));
      } else {
        v.classList.add('good');
        v.append(el('strong', '', `Clear gain on seed ${state.seed}`), el('span', '', `${detail} Change the seed to see whether it holds.`));
      }
    } else if (state.evolveAbstained) {
      v.classList.add('abstain');
      v.append(el('strong', '', 'No reliable barrier found'), el('span', '', 'The search could not beat the empty room by 3% on its check seed for this venue and objective. The empty room may be just as good.'));
    } else { v.hidden = true; return; }
    if (state.presetId === 'pinch') v.append(el('span', '', ' This is the control venue: in the held-out test no objective gave a reliable gain here.'));
    v.hidden = false;
  }

  // What the results depend on. A run that finishes after any of these changed is thrown away and redone.
  const signature = () => [state.presetId, state.seed, state.speed, JSON.stringify(state.circles), JSON.stringify(state.evolved)].join('|');
  function runEvaluation() {
    if (state.busy) return evalPromise;
    if (!evalPromise) evalPromise = evaluate().finally(() => { evalPromise = null; });
    return evalPromise;
  }
  // Runs the empty room, the current layout and (if there is one) the evolved layout on the current seed, in the worker pool.
  function autoEvaluate(delay = 500) { clearTimeout(autoTimer); autoTimer = setTimeout(() => { if (!state.busy) runEvaluation(); }, delay); }
  async function evaluate() {
    state.running = true; renderBarriers();
    renderResults();
    const t0 = performance.now(), before = signature();
    let stale = false;
    try {
      const p = getPool(), keys = ['empty', 'yours', ...(state.evolved ? ['evolved'] : [])];
      const circ = { empty: [], yours: state.circles, evolved: state.evolved };
      const out = await Promise.all(keys.map((k) => p.run(job(circ[k]))));
      if (signature() !== before) stale = true;
      else { keys.forEach((k, i) => { state.results[k] = out[i]; }); debug.evaluate = { ms: performance.now() - t0, runs: keys.length, workers: p.size }; }
    } catch (err) { if (!/pool terminated|pool closed/.test(err.message)) flash(`Evaluation failed: ${err.message}`); }
    state.running = false; renderBarriers();
    if (stale && !state.busy) return evaluate();
    renderResults(); showVerdict();
  }

  // ---------------------------------------------------------------- evolve
  function setBusy(on) {
    state.busy = on;
    document.querySelectorAll('.setup input, .setup button, .setup select, #seedUp, #seedDown').forEach((n) => { n.disabled = on; });
    $('evolveBtn').disabled = on; $('loadVerified').disabled = on; $('stopBtn').hidden = !on; $('runBtn').disabled = on;
    $('evolveBox').hidden = false;
    if (!on) { document.querySelectorAll('.setup input, .setup button, .setup select').forEach((n) => { n.disabled = false; }); renderBarriers(); }
    updateEditable();
  }

  async function evolve() {
    if (state.busy || evolveQueued) return;
    evolveQueued = true;
    if (evalPromise) await evalPromise;
    evolveQueued = false;
    stopPool(); pool = new ExitPool(poolSize());
    const p = pool, p0 = preset(), mode = state.mode, speed = state.speed;
    const stats = { gen: 0, tested: 0, t0: performance.now(), firstMs: null, best: null, stopped: false };
    state.evolveAbstained = false; state.evolved = null; state.evolvedNote = ''; delete state.results.evolved;
    state.ghosts = []; state.compare = false;
    $('compareToggle').checked = false;
    buildSims(); renderResults(); $('verdict').hidden = true;
    setBusy(true);
    $('stopBtn').focus();
    $('evolveProg').value = 0; $('evGen').textContent = `0 / ${LIVE.generations}`; $('evCount').textContent = '0'; $('evTime').textContent = '0.0 s'; $('evWorkers').textContent = String(p.size);
    $('evMsg').textContent = 'Searching: doorway probes first, then two refinement rounds. First result in a few seconds.';
    const tick = setInterval(() => { $('evTime').textContent = `${((performance.now() - stats.t0) / 1000).toFixed(1)} s`; $('evCount').textContent = String(stats.tested); }, 200);
    $('stopBtn').onclick = () => { stats.stopped = true; p.terminate(); };
    const evaluateMany = (items) => Promise.all(items.map((it) => p.run({ presetId: p0.id, circles: it.circles, seed: it.seed, cap: it.cap || 300, mark: it.mark || 0, speed }).then((r) => {
      stats.tested++;
      if (it.cap && it.circles.length) state.ghosts = [...(stats.best ? stats.best.map((c) => ({ ...c, best: true })) : []), ...it.circles.map((c) => ({ ...c }))];
      return r;
    })));
    let result = null, error = null;
    try {
      result = await O.optimize({ ...LIVE, preset: p0, mode, seed: 1, evaluateMany, onProgress: (e) => {
        stats.gen = e.gen; stats.best = copy(e.bestLayout); if (stats.firstMs === null) stats.firstMs = performance.now() - stats.t0;
        state.ghosts = e.bestLayout.map((c) => ({ ...c, best: true }));
        $('evolveProg').value = e.gen; $('evGen').textContent = `${e.gen} / ${e.totalGens}`;
        $('evMsg').textContent = `Best so far after generation ${e.gen}: ${e.bestLayout.length ? `${e.bestLayout.length} barrier${e.bestLayout.length > 1 ? 's' : ''}` : 'no barrier'}.`;
      } });
    } catch (err) { error = err; }
    clearInterval(tick);
    const totalMs = performance.now() - stats.t0;
    state.ghosts = [];
    $('evTime').textContent = `${(totalMs / 1000).toFixed(1)} s`; $('evCount').textContent = String(stats.tested);
    if (result) {
      if (result.recommended) { state.evolved = copy(result.layout); state.evolvedNote = 'verified on seed 11'; $('evMsg').textContent = `Done in ${(totalMs / 1000).toFixed(1)} s. Checked on a full evacuation of seed 11, then on yours below.`; }
      else { state.evolveAbstained = true; $('evMsg').textContent = `Done in ${(totalMs / 1000).toFixed(1)} s. No layout beat the empty room by 3%.`; }
    } else if (stats.stopped && stats.best && stats.best.length) {
      state.evolved = copy(stats.best); state.evolvedNote = 'stopped early, not verified'; $('evMsg').textContent = `Stopped after ${(totalMs / 1000).toFixed(1)} s. Using the best window-scored layout; it was not verified.`;
    } else if (stats.stopped) { $('evMsg').textContent = 'Stopped before the first generation finished. Nothing to use yet.'; }
    else { $('evMsg').textContent = `Search failed: ${error ? error.message : 'unknown error'}.`; }
    debug.evolve = { mode, preset: p0.id, workers: p.size, firstProgressMs: stats.firstMs, totalMs, tested: stats.tested, recommended: result ? result.recommended : null, stopped: stats.stopped, layout: state.evolved };
    debug.evolveRuns.push(debug.evolve);
    setBusy(false);
    $('evolveBtn').focus();
    pool = null; p.terminate();
    if (state.evolved || state.evolveAbstained) {
      if (state.evolved) { state.compare = true; state.compareLeft = 'empty'; $('compareToggle').checked = true; }
      state.playing = true; buildSims(); renderResults();
      await runEvaluation();
    } else { buildSims(); renderResults(); }
  }
  function stopPool() { if (pool) { pool.terminate(); pool = null; } }

  // ---------------------------------------------------------------- setup controls
  function verifiedLayout() { const r = PROOF.RECORDED[state.presetId]; return copy((r && r[state.mode]) || []); }
  function resetAll(layoutFrom) {
    state.results = {}; state.evolved = null; state.evolveAbstained = false; state.evolvedNote = ''; state.selected = -1; state.ghosts = [];
    if (layoutFrom === 'verified') { state.circles = verifiedLayout(); state.source = 'verified'; state.selected = state.circles.length ? 0 : -1; }
    $('verdict').hidden = true;
    state.playing = true;
    buildSims(); renderBarriers(); renderResults(); say(describe());
    autoEvaluate();
  }

  function buildVenues() {
    const wrap = $('venues');
    VENUES.forEach((v, i) => {
      const lab = el('label', 'choice'), inp = el('input'); inp.type = 'radio'; inp.name = 'venue'; inp.value = v.id; inp.checked = i === 0;
      lab.append(inp, el('span', 'choice-main', v.name), el('span', 'choice-note', v.note));
      inp.addEventListener('change', () => { state.presetId = v.id; $('venueNote').textContent = v.note; resetAll('verified'); heatReset(); });
      wrap.append(lab);
    });
  }
  const heatReset = () => slots.forEach((s) => { s.heat = R.createHeat(s.cfg); });

  function buildProof() {
    fillProofTable($('proofBody'), PROOF.HELD_OUT);
    fillProofTable($('liveBody'), PROOF.LIVE || []);
    drawCurve();
  }
  function fillProofTable(body, venues) {
    const row = (cls, cells, head) => { const tr = el('tr', cls); cells.forEach((c, i) => { const td = el(i === 0 && head ? 'th' : 'td', i > 2 ? 'r num' : '', c); if (i === 0 && head) td.scope = 'row'; tr.append(td); }); body.append(tr); };
    for (const v of venues) {
      const ctrl = v.id === 'pinch' ? 'control' : '';
      row(`zone ${ctrl}`, [v.name, 'Empty room', 'no barrier', `${v.empty.time.toFixed(1)} s`, `${v.empty.smooth.toLocaleString('en-US')} N/m`, `${v.empty.injured.toFixed(1)}`], true);
      for (const r of v.rows) {
        row(ctrl, ['', r.mode === 'safety' ? 'Cut crush' : r.mode === 'balanced' ? 'Balanced' : 'Exit time', r.layout, `${r.time.replace('-', MINUS)} · ${r.timeSeeds}`, `${r.pressure.replace('-', MINUS)} · ${r.pressureSeeds}`, `${r.injured} · ${r.injuredSeeds}`], false);
      }
    }
  }
  function drawCurve() {
    const NS = 'http://www.w3.org/2000/svg', svg = $('curve'), W = 360, H = 230, m = { l: 34, r: 34, t: 26, b: 36 };
    const mk = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text !== undefined) n.textContent = text; svg.append(n); return n; };
    const xs = (v) => m.l + (v - 1) / 4 * (W - m.l - m.r), yt = (v) => H - m.b - (v - 100) / 120 * (H - m.t - m.b), yi = (v) => H - m.b - v / 180 * (H - m.t - m.b);
    for (let s = 1; s <= 5; s++) { mk('line', { class: 'gridline', x1: xs(s), x2: xs(s), y1: m.t, y2: H - m.b }); mk('text', { x: xs(s), y: H - m.b + 13, 'text-anchor': 'middle' }, String(s)); }
    for (const t of [100, 160, 220]) { mk('line', { class: 'gridline', x1: m.l, x2: W - m.r, y1: yt(t), y2: yt(t) }); mk('text', { x: m.l - 5, y: yt(t) + 3, 'text-anchor': 'end', class: 'label-time' }, String(t)); }
    for (const t of [0, 90, 180]) mk('text', { x: W - m.r + 5, y: yi(t) + 3, class: 'label-inj' }, String(t));
    mk('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b });
    mk('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle' }, 'panic speed v0 (m/s)');
    mk('text', { x: 2, y: 12, class: 'label-time' }, 'time (s)');
    mk('text', { x: W - 2, y: 12, 'text-anchor': 'end', class: 'label-inj' }, 'injured');
    mk('polyline', { class: 'line-time', points: PROOF.CURVE.map((c) => `${xs(c.speed)},${yt(c.time)}`).join(' ') });
    mk('polyline', { class: 'line-inj', points: PROOF.CURVE.map((c) => `${xs(c.speed)},${yi(c.injured)}`).join(' ') });
    for (const c of PROOF.CURVE) {
      mk('circle', { class: 'dot-time', cx: xs(c.speed), cy: yt(c.time), r: 3 }).append(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${c.speed} m/s: ${c.time} s, ${c.injured} injured` }));
      mk('circle', { class: 'dot-inj', cx: xs(c.speed), cy: yi(c.injured), r: 2.5 });
    }
    mk('text', { x: xs(2) + 8, y: yt(124.8) + 26, class: 'label-time' }, 'fastest near 2 m/s');
  }

  function bind() {
    document.querySelectorAll('input[name="mode"]').forEach((i) => i.addEventListener('change', () => { state.mode = i.value; $('modeNote').textContent = MODE_NOTE[i.value]; resetAll('verified'); }));
    $('speed').addEventListener('input', (e) => {
      state.speed = Number(e.target.value); $('speedOut').textContent = `${state.speed.toFixed(1)} m/s`;
      state.results = {}; state.evolved = null; state.evolveAbstained = false; state.compare = false; $('compareToggle').checked = false;
      $('verdict').hidden = true; state.playing = true; renderResults(); scheduleRebuild(); say(describe()); autoEvaluate(700);
    });
    const setSeed = (v) => { state.seed = Math.max(1, Math.min(9999, Math.round(v) || 211)); $('seed').value = state.seed; state.results = {}; $('verdict').hidden = true; state.playing = true; renderResults(); scheduleRebuild(); say(describe()); autoEvaluate(); };
    $('seed').addEventListener('change', (e) => setSeed(Number(e.target.value)));
    $('seedUp').addEventListener('click', () => setSeed(state.seed + 1));
    $('seedDown').addEventListener('click', () => setSeed(state.seed - 1));
    $('addBarrier').addEventListener('click', () => addBarrier());
    $('removeBarrier').addEventListener('click', removeSelected);
    $('clearBarriers').addEventListener('click', () => { state.circles = []; state.selected = -1; layoutChanged(); });
    $('loadVerified').addEventListener('click', () => {
      state.circles = verifiedLayout(); state.selected = state.circles.length ? 0 : -1;
      state.compare = true; $('compareToggle').checked = true;
      if (state.evolved) state.compareLeft = 'yours';
      layoutChanged('verified');
      if (state.circles.length) say(state.evolved ? 'Left: the verified layout from the offline search. Right: your live Evolve result. Same crowd, same seed.' : 'Left: the empty room. Right: the verified layout from the offline search, tested on 10 unseen seeds. Same crowd, same seed.');
      else flash('The offline search abstained for this venue and objective: the verified answer is no barrier.');
      autoEvaluate(300);
    });
    $('openProof').addEventListener('click', () => { if ($('proof').hidden) $('proofToggle').click(); else $('proof').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('radius').addEventListener('input', (e) => {
      if (state.selected < 0) return;
      const next = copy(state.circles); next[state.selected].r = Number(e.target.value);
      if (tryReplace(next)) { $('radiusOut').textContent = `${next[state.selected].r.toFixed(2)} m`; renderBarriers(); delete state.results.yours; state.playing = true; state.source = 'edited'; scheduleRebuild(); }
      else e.target.value = state.circles[state.selected].r;
    });
    $('playBtn').addEventListener('click', () => { if (state.finished) { buildSims(); state.playing = true; } else state.playing = !state.playing; updatePlayLabel(); });
    $('resetBtn').addEventListener('click', () => { buildSims(); heatReset(); say(describe()); });
    document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
      state.rate = Number(b.dataset.rate); state.rateChosen = true; meter.sim = meter.wall = 0; $('rateNote').hidden = true;
      document.querySelectorAll('.seg-btn').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    }));
    $('heatToggle').addEventListener('change', (e) => { state.heat = e.target.checked; });
    $('compareToggle').addEventListener('change', (e) => {
      state.compare = e.target.checked;
      if (state.compare && !state.evolved) state.compareLeft = 'empty';
      state.playing = true; buildSims(); say(state.compare && !state.evolved ? 'Side by side: empty room against your layout. Evolve a layout to compare against that instead.' : describe());
    });
    $('compareLeft').addEventListener('change', (e) => { state.compareLeft = e.target.value; state.playing = true; buildSims(); });
    $('runBtn').addEventListener('click', runEvaluation);
    $('evolveBtn').addEventListener('click', evolve);
    $('proofToggle').addEventListener('click', () => {
      const open = $('proof').hidden;
      $('proof').hidden = !open; $('proofToggle').setAttribute('aria-expanded', String(open));
      if (open) $('proof').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    attachCanvas($('canvasA'), 0); attachCanvas($('canvasB'), 1);
    window.addEventListener('beforeunload', stopPool);
  }

  function init() {
    buildVenues(); buildProof(); bind();
    state.circles = verifiedLayout(); state.selected = state.circles.length ? 0 : -1;
    $('venueNote').textContent = VENUES[0].note; $('modeNote').textContent = MODE_NOTE[state.mode];
    state.compare = window.innerWidth > 760;
    $('compareToggle').checked = state.compare;
    $('seed').value = state.seed;
    buildSims(); renderBarriers(); renderResults();
    say(state.compare ? 'Left: the empty room. Right: the verified balanced layout from the offline search, tested on 10 unseen seeds. Same crowd, same seed. Crimson means people are being crushed.' : describe());
    autoEvaluate(800);
    requestAnimationFrame(frame);
  }
  init();
})();
