// Canvas renderer: drafting-sheet room, barriers, agents coloured by contact pressure, crush heatmap.
// Pure drawing. It owns no simulation state; app.js hands it a "view" each frame.
(function (global) {
  const INK = '#1b2733', SLATE = '#5b6b78', RULE = '#d5dbdf', RULE_MAJOR = '#b9c2c8', PAPER = '#edf0f2', FLOOR = '#f8fafb';
  const ACCENT = '#1f4e79', CRIMSON = '#b3261e';
  // Crush scale. Pressure is N/m of body circumference; 1600 is the model's injury threshold.
  const STOPS = [[0, [47, 127, 134]], [600, [47, 127, 134]], [700, [214, 150, 24]], [1600, [214, 150, 24]], [1700, [179, 38, 30]]];
  const mix = (a, b, t) => Math.round(a + (b - a) * t);
  function crushColor(p) {
    if (!(p > 0)) return `rgb(${STOPS[0][1]})`;
    for (let i = 1; i < STOPS.length; i++) {
      if (p <= STOPS[i][0]) {
        const [p0, c0] = STOPS[i - 1], [p1, c1] = STOPS[i], t = (p - p0) / (p1 - p0);
        return `rgb(${mix(c0[0], c1[0], t)},${mix(c0[1], c1[1], t)},${mix(c0[2], c1[2], t)})`;
      }
    }
    return `rgb(${STOPS.at(-1)[1]})`;
  }

  const HEAT_CELL = 0.25;
  function createHeat(cfg) {
    const nx = Math.ceil(cfg.width / HEAT_CELL), ny = Math.ceil(cfg.height / HEAT_CELL);
    return { nx, ny, data: new Float32Array(nx * ny), peak: 0 };
  }
  // Called once per displayed frame: every agent currently pressed past the injury threshold marks its cell.
  // Heat is agent-seconds spent above the threshold, so it does not depend on playback speed or frame rate.
  function accumulateHeat(heat, sim, seconds) {
    if (!(seconds > 0)) return;
    for (let i = 0; i < sim.n; i++) {
      if (sim.out[i] || sim.pressure[i] <= 1600) continue;
      const cx = Math.floor(sim.x[i] / HEAT_CELL), cy = Math.floor(sim.y[i] / HEAT_CELL);
      if (cx < 0 || cy < 0 || cx >= heat.nx || cy >= heat.ny) continue;
      const v = (heat.data[cy * heat.nx + cx] += seconds);
      if (v > heat.peak) heat.peak = v;
    }
  }

  // Sparse flow-direction cues from the simulation's own walking field.
  function makeArrows(sim, cfg, circles) {
    const out = [];
    for (let x = 1; x < cfg.width; x += 1.5) for (let y = 1; y < cfg.height; y += 1.5) {
      if (circles.some((c) => Math.hypot(x - c.x, y - c.y) < c.r + 0.6)) continue;
      const [dx, dy] = sim.direction(x, y);
      out.push([x, y, dx, dy]);
    }
    return out;
  }

  function roomWalls(cfg) {
    const { width: w, height: h, exit } = cfg, lo = exit.y - exit.width / 2, hi = exit.y + exit.width / 2;
    return [[0, 0, w, 0], [0, h, w, h], [0, 0, 0, h], [w, 0, w, lo], [w, hi, w, h], ...(cfg.segments || [])];
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const fit = { scale: 1, ox: 0, oy: 0, w: 0, h: 0 };
    let hatch = null;

    function resize(cfg) {
      const dpr = Math.min(global.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; hatch = null; }
      fit.dpr = dpr; fit.w = w; fit.h = h;
      // World box: the room plus a margin on every side and a corridor outside the door.
      const wx0 = -0.9, wx1 = cfg.width + 2.1, wy0 = -0.6, wy1 = cfg.height + 0.6;
      fit.scale = Math.min(w / (wx1 - wx0), h / (wy1 - wy0));
      fit.ox = (w - fit.scale * (wx1 - wx0)) / 2 - wx0 * fit.scale;
      fit.oy = (h - fit.scale * (wy1 - wy0)) / 2 - wy0 * fit.scale;
    }
    const X = (x) => fit.ox + x * fit.scale, Y = (y) => fit.oy + y * fit.scale, S = (m) => m * fit.scale;

    function toWorld(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      const px = (clientX - r.left) * (canvas.width / r.width), py = (clientY - r.top) * (canvas.height / r.height);
      return { x: (px - fit.ox) / fit.scale, y: (py - fit.oy) / fit.scale };
    }

    function hatchPattern() {
      if (hatch) return hatch;
      const t = document.createElement('canvas'); t.width = t.height = 10;
      const c = t.getContext('2d');
      c.strokeStyle = 'rgba(31,78,121,0.16)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, 10); c.lineTo(10, 0); c.stroke();
      return (hatch = ctx.createPattern(t, 'repeat'));
    }

    function ring(c, dashed, color, fill) {
      ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r), 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.setLineDash(dashed ? [S(0.18), S(0.12)] : []);
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, S(0.05)); ctx.stroke(); ctx.setLineDash([]);
    }

    function draw(view) {
      const { preset, circles, sim, heat, showHeat, ghosts = [], selected = -1, illegal = null, arrows = [], editable } = view;
      const cfg = preset.cfg, u = fit.dpr || 1;
      resize(cfg);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = PAPER; ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Floor and survey grid.
      ctx.fillStyle = FLOOR; ctx.fillRect(X(0), Y(0), S(cfg.width), S(cfg.height));
      ctx.save(); ctx.beginPath(); ctx.rect(X(0), Y(0), S(cfg.width), S(cfg.height)); ctx.clip();
      ctx.lineWidth = 1;
      for (let m = 1; m < cfg.width; m++) { ctx.strokeStyle = m % 5 ? RULE : RULE_MAJOR; ctx.beginPath(); ctx.moveTo(X(m), Y(0)); ctx.lineTo(X(m), Y(cfg.height)); ctx.stroke(); }
      for (let m = 1; m < cfg.height; m++) { ctx.strokeStyle = m % 5 ? RULE : RULE_MAJOR; ctx.beginPath(); ctx.moveTo(X(0), Y(m)); ctx.lineTo(X(cfg.width), Y(m)); ctx.stroke(); }

      // Barrier zone and door exclusion.
      for (const b of preset.bounds) {
        ctx.fillStyle = hatchPattern(); ctx.fillRect(X(b.x0), Y(b.y0), S(b.x1 - b.x0), S(b.y1 - b.y0));
        ctx.setLineDash([S(0.25), S(0.15)]); ctx.strokeStyle = 'rgba(31,78,121,0.55)'; ctx.lineWidth = u;
        ctx.strokeRect(X(b.x0), Y(b.y0), S(b.x1 - b.x0), S(b.y1 - b.y0)); ctx.setLineDash([]);
      }
      const lo = cfg.exit.y - cfg.exit.width / 2, hi = cfg.exit.y + cfg.exit.width / 2, R = 0.7;
      ctx.beginPath(); ctx.roundRect(X(cfg.width - R), Y(lo - R), S(2 * R), S(hi - lo + 2 * R), S(R));
      ctx.fillStyle = 'rgba(179,38,30,0.07)'; ctx.fill();
      ctx.setLineDash([S(0.2), S(0.14)]); ctx.strokeStyle = 'rgba(179,38,30,0.8)'; ctx.lineWidth = 1.5 * u; ctx.stroke(); ctx.setLineDash([]);

      // Cumulative crush.
      if (showHeat && heat && heat.peak > 0) {
        for (let cy = 0; cy < heat.ny; cy++) for (let cx = 0; cx < heat.nx; cx++) {
          const v = heat.data[cy * heat.nx + cx];
          if (!v) continue;
          ctx.fillStyle = `rgba(179,38,30,${Math.min(0.8, 0.16 + v / 5)})`;
          ctx.fillRect(X(cx * HEAT_CELL), Y(cy * HEAT_CELL), S(HEAT_CELL) + 0.5, S(HEAT_CELL) + 0.5);
        }
      }

      // Flow cues.
      ctx.strokeStyle = 'rgba(91,107,120,0.42)'; ctx.lineWidth = u;
      for (const [x, y, dx, dy] of arrows) {
        const x0 = X(x - dx * 0.2), y0 = Y(y - dy * 0.2), x1 = X(x + dx * 0.2), y1 = Y(y + dy * 0.2), a = Math.atan2(dy, dx), k = S(0.09);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.moveTo(x1 - k * Math.cos(a - 0.6), y1 - k * Math.sin(a - 0.6)); ctx.lineTo(x1, y1); ctx.lineTo(x1 - k * Math.cos(a + 0.6), y1 - k * Math.sin(a + 0.6));
        ctx.stroke();
      }
      ctx.restore();

      // Candidate ghosts from a running search, then real barriers.
      for (const g of ghosts) ring(g, true, g.best ? ACCENT : SLATE, g.best ? 'rgba(31,78,121,0.12)' : null);
      circles.forEach((c, i) => {
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r), 0, Math.PI * 2);
        ctx.fillStyle = INK; ctx.fill();
        ctx.strokeStyle = PAPER; ctx.lineWidth = 1.5 * u; ctx.stroke();
        if (i === selected && editable) ring({ x: c.x, y: c.y, r: c.r + 0.16 }, true, ACCENT, null);
      });
      if (illegal) ring(illegal, true, CRIMSON, 'rgba(179,38,30,0.12)');

      // Agents.
      if (sim) {
        for (let i = 0; i < sim.n; i++) {
          if (sim.out[i]) continue;
          ctx.beginPath(); ctx.arc(X(sim.x[i]), Y(sim.y[i]), S(sim.r[i]), 0, Math.PI * 2);
          ctx.fillStyle = crushColor(sim.pressure[i]); ctx.fill();
          ctx.strokeStyle = 'rgba(27,39,51,0.45)'; ctx.lineWidth = 0.75 * u; ctx.stroke();
        }
      }

      // Walls and the door.
      ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2 * u, S(0.12));
      for (const [x1, y1, x2, y2] of roomWalls(cfg)) { ctx.beginPath(); ctx.moveTo(X(x1), Y(y1)); ctx.lineTo(X(x2), Y(y2)); ctx.stroke(); }
      ctx.lineCap = 'butt';
      ctx.fillStyle = INK; ctx.font = `600 ${Math.round(11 * u)}px "IBM Plex Sans", sans-serif`; ctx.textBaseline = 'middle';
      ctx.fillText('EXIT', X(cfg.width + 0.25), Y(cfg.exit.y - 0.0));
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * u; ctx.beginPath();
      ctx.moveTo(X(cfg.width - 0.55), Y(cfg.exit.y)); ctx.lineTo(X(cfg.width + 0.15), Y(cfg.exit.y)); ctx.stroke();

      // Scale bar and axis labels in the margin.
      ctx.font = `500 ${Math.round(10 * u)}px "IBM Plex Mono", monospace`; ctx.fillStyle = SLATE; ctx.textBaseline = 'top';
      for (let m = 0; m <= cfg.width; m += 5) ctx.fillText(`${m}`, X(m) - S(0.1), Y(cfg.height) + S(0.15));
      ctx.textBaseline = 'alphabetic'; ctx.fillStyle = SLATE; ctx.fillText('metres', X(0), Y(0) - S(0.18));
    }

    return { draw, toWorld, fit, canvas };
  }

  global.ExitRenderer = { createRenderer, createHeat, accumulateHeat, makeArrows, crushColor, roomWalls };
})(globalThis);
