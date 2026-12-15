// Four venue layouts for the optimizer. Pure data plus two helpers; runs in Node and the browser.
// Rooms are drawn for event organisers who place movable barriers and stanchions. Not certified life-safety engineering.
(function (global) {
  const spawn = (x1, y1, x0 = 0.5, y0 = 0.5) => ({ x0, y0, x1, y1 });
  const PRESETS = [
    {
      id: 'hall', name: 'Standard bottleneck hall',
      blurb: 'The 15 by 15 m room and 1 m door of the Helbing et al. benchmark.',
      cfg: { width: 15, height: 15, exit: { y: 7.5, width: 1.0 }, count: 200, spawn: spawn(10, 14.5), segments: [] },
      bounds: [{ x0: 10.9, y0: 1, x1: 14.3, y1: 14 }],
    },
    {
      id: 'auditorium', name: 'Campus fest auditorium',
      blurb: 'A wide hall that tapers into a vestibule and one narrow side door.',
      cfg: {
        width: 20, height: 14, exit: { y: 7, width: 1.1 }, count: 200, spawn: spawn(10.5, 13.5),
        segments: [[12, 0, 17, 5], [12, 14, 17, 9], [17, 5, 20, 5], [17, 9, 20, 9]],
      },
      bounds: [{ x0: 10.9, y0: 3, x1: 19, y1: 11 }],
    },
    {
      id: 'bend', name: 'Nightclub corridor bend',
      blurb: 'The floor empties through a gap in a wall, then turns about 90 degrees to a low door.',
      cfg: { width: 16, height: 14, exit: { y: 2.5, width: 1.0 }, count: 180, spawn: spawn(8.3, 13.5), segments: [[9, 0, 9, 8]] },
      bounds: [{ x0: 9.8, y0: 0.8, x1: 15.2, y1: 13.2 }],
    },
    {
      id: 'pinch', name: 'Concourse pinch gate',
      blurb: 'Two lanes squeeze through an off-centre 1.5 m gate, then a 1 m door.',
      cfg: {
        width: 18, height: 12, exit: { y: 8.2, width: 1.0 }, count: 200, spawn: spawn(9.3, 11.5),
        segments: [[12, 0, 12, 4], [12, 12, 12, 5.5]],
      },
      bounds: [{ x0: 12.9, y0: 0.8, x1: 17.2, y1: 11.2 }],
    },
  ];
  const DEFAULT_SPEED = 2.0, SPEED_RANGE = [1.5, 3.5];

  // Engine config for a preset plus movable circular barriers.
  function makeConfig(preset, circles = [], seed = 1, extra = {}) {
    return { ...preset.cfg, speed: DEFAULT_SPEED, circles, seed, ...extra };
  }

  const byId = (id) => PRESETS.find((p) => p.id === id);
  function pointSegment(x, y, [x1, y1, x2, y2]) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
  }

  // Rules that keep a barrier from sealing the door, hiding in a wall, or starting on top of the crowd.
  const BODY_GAP = 0.7; // m: the widest agent, so one body can always pass
  function legal(preset, circles) {
    const { cfg } = preset, reasons = [];
    const lo = cfg.exit.y - cfg.exit.width / 2, hi = cfg.exit.y + cfg.exit.width / 2;
    const walls = [[0, 0, cfg.width, 0], [0, cfg.height, cfg.width, cfg.height], [0, 0, 0, cfg.height], [cfg.width, 0, cfg.width, lo], [cfg.width, hi, cfg.width, cfg.height], ...cfg.segments];
    const sp = cfg.spawn;
    circles.forEach((c, i) => {
      const tag = `barrier ${i + 1}`;
      if (![c.x, c.y, c.r].every(Number.isFinite) || c.r < 0.2 || c.r > 0.8) return reasons.push(`${tag}: radius must be 0.2-0.8 m`);
      if (!preset.bounds.some((b) => c.x - c.r >= b.x0 && c.x + c.r <= b.x1 && c.y - c.r >= b.y0 && c.y + c.r <= b.y1)) reasons.push(`${tag}: outside the allowed zone`);
      if (pointSegment(c.x, c.y, [cfg.width, lo, cfg.width, hi]) - c.r < 0.7) reasons.push(`${tag}: too close to the door`); // Phase 1 rule: 0.7 m clear
      for (const w of walls) if (pointSegment(c.x, c.y, w) < c.r + BODY_GAP) { reasons.push(`${tag}: too close to a wall`); break; }
      const dx = Math.max(sp.x0 - c.x, 0, c.x - sp.x1), dy = Math.max(sp.y0 - c.y, 0, c.y - sp.y1);
      if (Math.hypot(dx, dy) < c.r + 0.5) reasons.push(`${tag}: on the starting crowd`);
      circles.slice(i + 1).forEach((d) => { if (Math.hypot(c.x - d.x, c.y - d.y) < c.r + d.r + BODY_GAP) reasons.push(`${tag}: too close to another barrier`); });
    });
    return { ok: !reasons.length, reasons };
  }

  const api = { PRESETS, DEFAULT_SPEED, SPEED_RANGE, BODY_GAP, makeConfig, byId, legal };
  if (typeof module === 'object') module.exports = api;
  else global.ExitPresets = api;
})(globalThis);
