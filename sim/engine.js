// Crowd evacuation physics (Helbing, Farkas, Vicsek 2000). Pure: no DOM. Runs in Node and the browser.
(function (global) {
  const P = {
    dt: 0.002, tau: 0.5, mass: 80, // s, s, kg
    A: 2000, B: 0.08, // social repulsion: N, m
    k: 1.2e5, kappa: 2.4e5, // body compression kg/s^2, sliding friction kg/(m s)
    rMin: 0.25, rMax: 0.35, // m
    injury: 1600, // N/m: radial contact force over circumference
    hold: 0.25, smooth: 0.25, // s: injury must last this long; time constant of the smoothed pressure
    cutoff: 0.5, // m of surface gap beyond which social force (< 4 N) is ignored
    noise: 0.1, // fluctuation, m/s^2 (standard deviation); breaks exact symmetric deadlocks
    // Deadlock breaker (not in the paper): an agent that is almost still, and not being crushed, for stillTime
    // gets a push in a random direction for kickTime. Frees the two-agent arch at the door mouth.
    stillSpeed: 0.05, stillPressure: 100, stillTime: 2, kick: 5, kickTime: 0.3,
  };
  const CELL = 0.1; // flow field resolution, m

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Room walls, with the door as a gap in the right-hand wall.
  function walls({ width: w, height: h, exit }) {
    const lo = exit.y - exit.width / 2, hi = exit.y + exit.width / 2;
    return [[0, 0, w, 0], [0, h, w, h], [0, 0, 0, h], [w, 0, w, lo], [w, hi, w, h]];
  }

  function segDist(x, y, [x1, y1, x2, y2]) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    return [Math.hypot(x - x1 - t * dx, y - y1 - t * dy), x1 + t * dx, y1 + t * dy];
  }

  // Dijkstra walking distance to a goal line 1 m outside the door, then a downhill unit vector per cell.
  function flowField(cfg, segments, circles) {
    const nx = Math.round((cfg.width + 1) / CELL), ny = Math.round(cfg.height / CELL), n = nx * ny;
    const cost = new Float64Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      let d = Infinity;
      for (const s of segments) d = Math.min(d, segDist(x, y, s)[0]);
      for (const c of circles) d = Math.min(d, Math.hypot(x - c.x, y - c.y) - c.r);
      // Under a body radius from an obstacle: passable only at a high price, so pushed agents find a way out.
      cost[j * nx + i] = d < 0.1 ? 200 : d < 0.35 ? 8 : 1;
    }
    const dist = new Float64Array(n).fill(Infinity);
    const heap = [];
    const push = (d, c) => {
      let i = heap.push([d, c]) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= d) break;
        heap[i] = heap[p]; i = p;
      }
      heap[i] = [d, c];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let m = 2 * i + 1;
          if (m >= heap.length) break;
          if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++;
          if (heap[m][0] >= last[0]) break;
          heap[i] = heap[m]; i = m;
        }
        heap[i] = last;
      }
      return top;
    };
    for (let j = 0; j < ny; j++) if (Math.abs((j + 0.5) * CELL - cfg.exit.y) < cfg.exit.width / 2) {
      const c = j * nx + nx - 1;
      dist[c] = 0; push(0, c);
    }
    const near = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    while (heap.length) {
      const [d, c] = pop();
      if (d > dist[c]) continue;
      const i = c % nx, j = (c - i) / nx;
      for (const [di, dj, len] of near) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const e = b * nx + a, nd = d + len * cost[e];
        if (nd < dist[e]) { dist[e] = nd; push(nd, e); }
      }
    }
    const fx = new Float64Array(n), fy = new Float64Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      let x = 0, y = 0;
      for (const [di, dj, len] of near) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const drop = (dist[c] - dist[b * nx + a]) / len;
        if (drop > 0) { const w = drop ** 4 / len; x += w * di; y += w * dj; }
      }
      const l = Math.hypot(x, y);
      fx[c] = l ? x / l : 1; fy[c] = l ? y / l : 0; // goal cells point out of the door
    }
    const at = (px, py) => {
      const i = Math.max(0, Math.min(nx - 1, Math.floor(px / CELL))), j = Math.max(0, Math.min(ny - 1, Math.floor(py / CELL)));
      return [fx[j * nx + i], fy[j * nx + i]];
    };
    // Allocation-free lookup for the hot loop: same cell, same value, no per-call array.
    at.cell = (px, py) => Math.max(0, Math.min(ny - 1, Math.floor(py / CELL))) * nx + Math.max(0, Math.min(nx - 1, Math.floor(px / CELL)));
    at.fx = fx; at.fy = fy;
    return at;
  }

  // Seeded, obstacle-independent start positions, so every layout of one seed is a paired comparison.
  function spawn(cfg, random) {
    const box = cfg.spawn ?? { x0: 0.5, x1: cfg.width * 2 / 3, y0: 0.5, y1: cfg.height - 0.5 };
    const out = [];
    for (let tries = 0; out.length < cfg.count; tries++) {
      if (tries > 200000) throw new Error('spawn area too small for the agent count');
      const r = P.rMin + random() * (P.rMax - P.rMin);
      const x = box.x0 + random() * (box.x1 - box.x0), y = box.y0 + random() * (box.y1 - box.y0);
      if (out.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + r)) out.push({ x, y, r, vx: 0, vy: 0 });
    }
    return out;
  }

  function createSim(cfg) {
    const circles = cfg.circles ?? [];
    const segments = [...walls(cfg), ...(cfg.segments ?? [])];
    const random = rng(cfg.seed ?? 1);
    const list = cfg.agents ?? spawn(cfg, random);
    const n = list.length, speed = cfg.speed, noise = cfg.noise ?? P.noise, dt = cfg.dt ?? P.dt;
    const field = flowField(cfg, segments, circles);
    const box = segments.map(([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]);
    function segDistInto(px, py, s) { // same arithmetic as segDist, results in sd, spx, spy
      const x1 = s[0], y1 = s[1], dx = s[2] - x1, dy = s[3] - y1;
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
      spx = x1 + t * dx; spy = y1 + t * dy;
      sd = Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
    }
    const col = (key) => Float64Array.from(list, (a) => a[key]);
    const x = col('x'), y = col('y'), vx = col('vx'), vy = col('vy'), r = col('r');
    const ax = new Float64Array(n), ay = new Float64Array(n), pressure = new Float64Array(n);
    const out = new Uint8Array(n), injured = new Uint8Array(n), injuredRaw = new Uint8Array(n), escapedWall = new Uint8Array(n);
    const smooth = new Float64Array(n), held = new Float64Array(n);
    const still = new Float64Array(n), kickLeft = new Float64Array(n), kickX = new Float64Array(n), kickY = new Float64Array(n);
    const size = 2 * P.rMax + P.cutoff;
    const gx = Math.ceil((cfg.width + 2) / size) + 2, gy = Math.ceil(cfg.height / size) + 2;
    const head = new Int32Array(gx * gy), next = new Int32Array(n);
    const cellX = (v) => Math.max(0, Math.min(gx - 1, Math.floor(v / size) + 1));
    const cellY = (v) => Math.max(0, Math.min(gy - 1, Math.floor(v / size) + 1));
    const sim = { time: 0, escaped: 0, peakPressure: 0, smoothPeak: 0, x, y, vx, vy, r, out, pressure, injured, n };

    // Body and friction force on agent i from a contact with unit normal (nx, ny) pointing at i.
    let cfx = 0, cfy = 0, sd = 0, spx = 0, spy = 0; // scratch results: no per-call arrays in the hot loop
    function contact(i, nx, ny, gap, dvx, dvy) {
      let f = P.A * Math.exp(-gap / P.B), fx = f * nx, fy = f * ny;
      if (gap < 0) {
        const body = -P.k * gap;
        const slide = -P.kappa * gap * (-dvx * ny + dvy * nx); // dv = other minus self
        fx += body * nx - slide * ny; fy += body * ny + slide * nx;
        pressure[i] += body;
      }
      ax[i] += fx / P.mass; ay[i] += fy / P.mass;
      cfx = fx; cfy = fy;
    }

    sim.step = function () {
      head.fill(-1);
      for (let i = 0; i < n; i++) {
        pressure[i] = 0;
        if (out[i]) continue;
        const fc = field.cell(x[i], y[i]);
        ax[i] = (speed * field.fx[fc] - vx[i]) / P.tau;
        ay[i] = (speed * field.fy[fc] - vy[i]) / P.tau;
        if (noise) {
          const m = noise * Math.sqrt(-2 * Math.log(1 - random())), t = 2 * Math.PI * random();
          ax[i] += m * Math.cos(t); ay[i] += m * Math.sin(t);
        }
        if (kickLeft[i] > 0) { ax[i] += P.kick * kickX[i]; ay[i] += P.kick * kickY[i]; kickLeft[i] -= dt; }
        const c = cellY(y[i]) * gx + cellX(x[i]);
        next[i] = head[c]; head[c] = i;
      }
      for (let i = 0; i < n; i++) {
        if (out[i]) continue;
        const cx = cellX(x[i]), cy = cellY(y[i]);
        for (let b = Math.max(0, cy - 1); b <= Math.min(gy - 1, cy + 1); b++) {
          for (let a = Math.max(0, cx - 1); a <= Math.min(gx - 1, cx + 1); a++) {
            for (let j = head[b * gx + a]; j >= 0; j = next[j]) {
              if (j <= i) continue;
              const dx = x[i] - x[j], dy = y[i] - y[j], sum = r[i] + r[j], d2 = dx * dx + dy * dy;
              const reach = sum + P.cutoff;
              if (d2 > reach * reach || d2 === 0) continue;
              const d = Math.sqrt(d2), gap = d - sum;
              contact(i, dx / d, dy / d, gap, vx[j] - vx[i], vy[j] - vy[i]);
              ax[j] -= cfx / P.mass; ay[j] -= cfy / P.mass;
              if (gap < 0) pressure[j] += -P.k * gap;
            }
          }
        }
        const px = x[i], py = y[i], near = P.cutoff + r[i];
        for (let q = 0; q < segments.length; q++) {
          const b = box[q]; // outside the segment's box grown by `near`, the distance is certainly beyond the cutoff
          if (px < b[0] - near || px > b[2] + near || py < b[1] - near || py > b[3] + near) continue;
          segDistInto(x[i], y[i], segments[q]);
          if (sd - r[i] < P.cutoff && sd > 0) contact(i, (x[i] - spx) / sd, (y[i] - spy) / sd, sd - r[i], -vx[i], -vy[i]);
        }
        for (let q = 0; q < circles.length; q++) {
          const c = circles[q], dx = x[i] - c.x, dy = y[i] - c.y;
          if (Math.abs(dx) > c.r + near || Math.abs(dy) > c.r + near) continue;
          const d = Math.hypot(dx, dy), gap = d - c.r - r[i];
          if (gap < P.cutoff && d > 0) contact(i, dx / d, dy / d, gap, -vx[i], -vy[i]);
        }
      }
      for (let i = 0; i < n; i++) {
        if (out[i]) continue;
        pressure[i] /= 2 * Math.PI * r[i];
        if (pressure[i] > sim.peakPressure) sim.peakPressure = pressure[i];
        smooth[i] += (pressure[i] - smooth[i]) * dt / P.smooth;
        if (smooth[i] > sim.smoothPeak) sim.smoothPeak = smooth[i];
        if (pressure[i] > P.injury) { injuredRaw[i] = 1; if ((held[i] += dt) >= P.hold) injured[i] = 1; } else held[i] = 0;
        if (Math.hypot(vx[i], vy[i]) < P.stillSpeed && pressure[i] < P.stillPressure) {
          if ((still[i] += dt) >= P.stillTime) {
            const t = 2 * Math.PI * random();
            still[i] = 0; kickLeft[i] = P.kickTime; kickX[i] = Math.cos(t); kickY[i] = Math.sin(t);
          }
        } else still[i] = 0;
        vx[i] += ax[i] * dt; vy[i] += ay[i] * dt;
        const ox = x[i];
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        const inDoor = Math.abs(y[i] - cfg.exit.y) < cfg.exit.width / 2;
        if (ox <= cfg.width && x[i] > cfg.width && inDoor) { out[i] = 1; sim.escaped++; }
        else if (x[i] < 0 || x[i] > cfg.width || y[i] < 0 || y[i] > cfg.height) escapedWall[i] = 1;
      }
      sim.time += dt;
    };

    sim.direction = field;
    sim.check = () => {
      let nan = 0, wallEscapes = 0, hurt = 0, hurtRaw = 0;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(x[i] + y[i] + vx[i] + vy[i])) nan++;
        wallEscapes += escapedWall[i]; hurt += injured[i]; hurtRaw += injuredRaw[i];
      }
      return { nan, wallEscapes, injured: hurt, injuredRaw: hurtRaw };
    };
    sim.hash = () => {
      let h = 2166136261;
      for (const arr of [x, y, vx, vy]) for (const b of new Uint8Array(arr.buffer)) h = Math.imul(h ^ b, 16777619);
      return (h >>> 0).toString(16);
    };
    return sim;
  }

  function run(cfg, maxTime = 300, mark = 0) { // mark: also report how many had left by that time (measurement only)
    const sim = createSim(cfg);
    let steps = 0, escapedAtMark = 0, marked = !mark;
    while (sim.escaped < sim.n && sim.time < maxTime) {
      sim.step();
      if (!marked && sim.time >= mark) { escapedAtMark = sim.escaped; marked = true; }
      if (++steps % 500 === 0 && sim.check().nan) break;
    }
    return { time: sim.time, escaped: sim.escaped, escapedAtMark, stuck: sim.n - sim.escaped, peak: sim.peakPressure, smooth: sim.smoothPeak, ...sim.check() };
  }

  const api = { P, rng, createSim, run };
  if (typeof module === 'object') module.exports = api;
  else global.ExitSim = api;
})(globalThis);
