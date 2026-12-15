// Node worker-thread pool that runs engine simulations side by side. Not used in the browser.
const { Worker, isMainThread, parentPort } = require('node:worker_threads');
const os = require('node:os');
const S = require('./engine.js');

if (!isMainThread) {
  parentPort.on('message', ({ id, cfg, cap, mark }) => parentPort.postMessage({ id, result: S.run(cfg, cap, mark) }));
} else {
  exports.createPool = (size = Math.max(1, Math.min(14, os.availableParallelism() - 4))) => {
    const workers = Array.from({ length: size }, () => new Worker(__filename)), free = [...workers], queue = [], waiting = new Map();
    let ids = 0;
    const pump = () => {
      while (free.length && queue.length) {
        const w = free.pop(), job = queue.shift();
        w.once('message', ({ id, result }) => { free.push(w); waiting.get(id)(result); waiting.delete(id); pump(); });
        w.postMessage(job);
      }
    };
    return {
      size,
      run: (cfg, cap = 300, mark = 0) => new Promise((done) => { const id = ids++; waiting.set(id, done); queue.push({ id, cfg, cap, mark }); pump(); }),
      close: () => workers.forEach((w) => w.terminate()),
    };
  };
}
