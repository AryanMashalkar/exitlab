// Web Worker: runs one full simulation per message. importScripts paths resolve against this file (ui/).
// Message in:  { id, presetId, circles, seed, cap, mark, speed }
// Message out: { id, result } or { id, error }
importScripts('../sim/engine.js', '../sim/presets.js');

onmessage = (e) => {
  const { id, presetId, circles = [], seed, cap = 300, mark = 0, speed } = e.data;
  try {
    const preset = ExitPresets.byId(presetId);
    if (!preset) throw new Error(`unknown preset ${presetId}`);
    const cfg = ExitPresets.makeConfig(preset, circles, seed, speed ? { speed } : {});
    postMessage({ id, result: ExitSim.run(cfg, cap, mark) });
  } catch (err) {
    postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
