// Browser Web Worker entry: importScripts('engine.js', 'presets.js', 'optimizer.js', 'worker.js').
// Post {type:'optimize', presetId, mode, seed, ...} or {type:'evaluate', presetId, circles, seeds, mode}.
importScripts('engine.js', 'presets.js', 'optimizer.js');
onmessage = (e) => ExitOptimizer.handleMessage(e.data, postMessage, (preset) => ExitOptimizer.serialEvaluator(preset));
