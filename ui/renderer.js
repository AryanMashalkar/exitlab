// Canvas renderer: drafting-sheet room, barriers, agents coloured by contact pressure, crush heatmap.
// Pure drawing. It owns no simulation state; app.js hands it a "view" each frame.
(function (global) {
  const INK = '#16213a', SLATE = '#59648a', RULE = 'rgba(40,52,110,0.11)', RULE_MAJOR = 'rgba(40,52,110,0.24)', PAPER = '#e8ebf8';
  const CRIMSON = '#b3261e', EXIT_GREEN = '#138a52';
  // Whose barrier it is: the person's own (cobalt) or the search's (violet). Crush colours below stay reserved for pressure.
  const OWNER = { yours: '#2456d6', evolved: '#6a3fd0' };
  const OWNER_SOFT = { yours: 'rgba(36,86,214,0.14)', evolved: 'rgba(106,63,208,0.14)' };
  // Each venue gets its own pale floor so the four rooms read as different places.
  const FLOORS = { auditorium: '#f6eaf5', hall: '#e6f1fb', bend: '#f1f3df', pinch: '#eceef4' };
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

  // Heat colour: a little time above the injury threshold is gold, a lot is crimson.
  const HEAT = [[0, [226, 168, 40, 0.34]], [1.5, [217, 108, 30, 0.58]], [4, [179, 38, 30, 0.82]]];
  function heatColor(v) {
    let i = 1; while (i < HEAT.length - 1 && v > HEAT[i][0]) i++;
    const [v0, c0] = HEAT[i - 1], [v1, c1] = HEAT[i], t = Math.max(0, Math.min(1, (v - v0) / (v1 - v0)));
    return `rgba(${mix(c0[0], c1[0], t)},${mix(c0[1], c1[1], t)},${mix(c0[2], c1[2], t)},${(c0[3] + (c1[3] - c0[3]) * t).toFixed(2)})`;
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
      const wx0 = -0.4, wx1 = cfg.width + 3.0, wy0 = -0.6, wy1 = cfg.height + 0.6;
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
      c.strokeStyle = 'rgba(36,86,214,0.2)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, 10); c.lineTo(10, 0); c.stroke();
      return (hatch = ctx.createPattern(t, 'repeat'));
    }

    function ring(c, dashed, color, fill) {
      ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r), 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.setLineDash(dashed ? [S(0.18), S(0.12)] : []);
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(2.2 * (fit.dpr || 1), S(0.07)); ctx.stroke(); ctx.setLineDash([]);
    }

    function draw(view) {
      const { preset, circles, sim, heat, showHeat, ghosts = [], selected = -1, illegal = null, arrows = [], editable, kind = 'yours' } = view;
      const own = OWNER[kind] || OWNER.yours;
      const cfg = preset.cfg, u = fit.dpr || 1;
      resize(cfg);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = PAPER; ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Floor and survey grid.
      ctx.fillStyle = FLOORS[preset.id] || FLOORS.pinch; ctx.fillRect(X(0), Y(0), S(cfg.width), S(cfg.height));
      ctx.save(); ctx.beginPath(); ctx.rect(X(0), Y(0), S(cfg.width), S(cfg.height)); ctx.clip();
      ctx.lineWidth = 1;
      for (let m = 1; m < cfg.width; m++) { ctx.strokeStyle = m % 5 ? RULE : RULE_MAJOR; ctx.beginPath(); ctx.moveTo(X(m), Y(0)); ctx.lineTo(X(m), Y(cfg.height)); ctx.stroke(); }
      for (let m = 1; m < cfg.height; m++) { ctx.strokeStyle = m % 5 ? RULE : RULE_MAJOR; ctx.beginPath(); ctx.moveTo(X(0), Y(m)); ctx.lineTo(X(cfg.width), Y(m)); ctx.stroke(); }

      // Barrier zone and door exclusion.
      for (const b of preset.bounds) {
        ctx.fillStyle = hatchPattern(); ctx.fillRect(X(b.x0), Y(b.y0), S(b.x1 - b.x0), S(b.y1 - b.y0));
        ctx.setLineDash([S(0.25), S(0.15)]); ctx.strokeStyle = 'rgba(36,86,214,0.6)'; ctx.lineWidth = u;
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
          ctx.fillStyle = heatColor(v);
          ctx.fillRect(X(cx * HEAT_CELL), Y(cy * HEAT_CELL), S(HEAT_CELL) + 0.5, S(HEAT_CELL) + 0.5);
        }
      }

      // Flow cues.
      ctx.strokeStyle = 'rgba(70,82,140,0.38)'; ctx.lineWidth = u;
      for (const [x, y, dx, dy] of arrows) {
        const x0 = X(x - dx * 0.2), y0 = Y(y - dy * 0.2), x1 = X(x + dx * 0.2), y1 = Y(y + dy * 0.2), a = Math.atan2(dy, dx), k = S(0.09);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.moveTo(x1 - k * Math.cos(a - 0.6), y1 - k * Math.sin(a - 0.6)); ctx.lineTo(x1, y1); ctx.lineTo(x1 - k * Math.cos(a + 0.6), y1 - k * Math.sin(a + 0.6));
        ctx.stroke();
      }
      ctx.restore();

      // Outside the door: a pale green safe zone with a soft glow, so people visibly escape into safety.
      {
        const gx = X(cfg.width), gy = Y(cfg.exit.y), gr = S(2.9);
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        g.addColorStop(0, 'rgba(19,138,82,0.34)'); g.addColorStop(1, 'rgba(19,138,82,0)');
        ctx.save(); ctx.beginPath(); ctx.rect(gx, Y(0), gr + S(0.5), S(cfg.height)); ctx.clip();
        ctx.fillStyle = g; ctx.fillRect(gx, gy - gr, gr, 2 * gr);
        ctx.fillStyle = 'rgba(19,138,82,0.13)'; ctx.fillRect(gx, Y(lo), S(2.4), S(hi - lo));
        ctx.restore();
      }

      // Candidate ghosts from a running search, then real barriers.
      for (const g of ghosts) {
        if (g.best) { ring(g, false, OWNER.evolved, 'rgba(106,63,208,0.26)'); ctx.beginPath(); ctx.arc(X(g.x), Y(g.y), S(g.r) + 3 * u, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(106,63,208,0.55)'; ctx.lineWidth = 2 * u; ctx.stroke(); }
        else ring(g, true, 'rgba(106,63,208,0.8)', 'rgba(106,63,208,0.10)');
      }
      circles.forEach((c, i) => {
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r), 0, Math.PI * 2);
        ctx.fillStyle = own; ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5 * u; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r) + 1.6 * u, 0, Math.PI * 2); ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * u; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), S(c.r) * 0.5, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5 * u; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), Math.max(1.5 * u, S(c.r) * 0.14), 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
        if (i === selected && editable) {
          ring({ x: c.x, y: c.y, r: c.r + 0.2 }, true, own, OWNER_SOFT[kind] || OWNER_SOFT.yours);
          const k = S(c.r + 0.2) + 4 * u; ctx.strokeStyle = own; ctx.lineWidth = 1.5 * u; ctx.beginPath();
          ctx.moveTo(X(c.x) - k, Y(c.y)); ctx.lineTo(X(c.x) - S(c.r) * 0.62, Y(c.y)); ctx.moveTo(X(c.x) + S(c.r) * 0.62, Y(c.y)); ctx.lineTo(X(c.x) + k, Y(c.y));
          ctx.moveTo(X(c.x), Y(c.y) - k); ctx.lineTo(X(c.x), Y(c.y) - S(c.r) * 0.62); ctx.moveTo(X(c.x), Y(c.y) + S(c.r) * 0.62); ctx.lineTo(X(c.x), Y(c.y) + k);
          ctx.stroke();
        }
      });
      if (illegal) ring(illegal, true, CRIMSON, 'rgba(179,38,30,0.12)');

      // Agents.
      if (sim) {
        for (let i = 0; i < sim.n; i++) {
          if (sim.out[i]) continue;
          ctx.beginPath(); ctx.arc(X(sim.x[i]), Y(sim.y[i]), S(sim.r[i]), 0, Math.PI * 2);
          ctx.fillStyle = crushColor(sim.pressure[i]); ctx.fill();
          ctx.strokeStyle = 'rgba(22,33,58,0.5)'; ctx.lineWidth = 0.75 * u; ctx.stroke();
          if (sim.pressure[i] > 1600) { ctx.beginPath(); ctx.arc(X(sim.x[i]), Y(sim.y[i]), S(sim.r[i]) + 1.6 * u, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(179,38,30,0.9)'; ctx.lineWidth = 1.4 * u; ctx.stroke(); }
        }
      }

      // Walls and the door.
      ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2 * u, S(0.12));
      for (const [x1, y1, x2, y2] of roomWalls(cfg)) { ctx.beginPath(); ctx.moveTo(X(x1), Y(y1)); ctx.lineTo(X(x2), Y(y2)); ctx.stroke(); }
      ctx.lineCap = 'butt';
      // The door: a green gap in the wall and an exit sign, like the sign over a real exit.
      ctx.strokeStyle = EXIT_GREEN; ctx.lineWidth = Math.max(3 * u, S(0.16));
      ctx.beginPath(); ctx.moveTo(X(cfg.width), Y(lo)); ctx.lineTo(X(cfg.width), Y(hi)); ctx.stroke();
      ctx.lineWidth = 1.5 * u; ctx.beginPath();
      ctx.moveTo(X(cfg.width - 0.55), Y(cfg.exit.y)); ctx.lineTo(X(cfg.width + 0.15), Y(cfg.exit.y)); ctx.stroke();
      ctx.font = `400 ${Math.round(12 * u)}px "Lilita One", "IBM Plex Sans", sans-serif`; ctx.textBaseline = 'middle';
      const sw = ctx.measureText('EXIT').width + 10 * u, sh = 18 * u, sx = X(cfg.width + 0.3), sy = Y(cfg.exit.y) - sh / 2;
      ctx.fillStyle = EXIT_GREEN; ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 4 * u); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText('EXIT', sx + 5 * u, sy + sh / 2 + 0.5 * u);

      // Scale bar and axis labels in the margin.
      ctx.font = `500 ${Math.round(10 * u)}px "IBM Plex Mono", monospace`; ctx.fillStyle = SLATE; ctx.textBaseline = 'top';
      for (let m = 0; m <= cfg.width; m += 5) ctx.fillText(`${m}`, X(m) - S(0.1), Y(cfg.height) + S(0.15));
      ctx.textBaseline = 'alphabetic'; ctx.fillStyle = SLATE; ctx.fillText('metres', X(0), Y(0) - S(0.18));
    }

    return { draw, toWorld, fit, canvas };
  }

  global.ExitRenderer = { createRenderer, createHeat, accumulateHeat, makeArrows, crushColor, roomWalls };
})(globalThis);
