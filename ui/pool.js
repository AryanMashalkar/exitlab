// A small pool of real Web Workers. One simulation per job; jobs queue when every worker is busy.
// ExitPool.size() is min(hardwareConcurrency, 6), so a 4-core laptop gets 4 and a big desktop gets 6.
(function (global) {
  const size = () => Math.min(global.navigator?.hardwareConcurrency || 4, 6);

  class ExitPool {
    constructor(n = size(), url = 'ui/worker.js') {
      this.size = n;
      this.idle = [];
      this.queue = [];
      this.pending = new Map();
      this.nextId = 0;
      this.closed = false;
      this.completed = 0;
      this.all = [];
      for (let i = 0; i < n; i++) {
        const w = new Worker(url);
        this.all.push(w);
        w.onmessage = (e) => this.#done(w, e.data);
        w.onerror = (e) => this.#fail(w, e.message || 'worker error');
        this.idle.push(w);
      }
    }

    // job: { presetId, circles, seed, cap, mark, speed } -> Promise of the engine's run() result.
    run(job) {
      if (this.closed) return Promise.reject(new Error('pool closed'));
      return new Promise((resolve, reject) => {
        const id = this.nextId++;
        this.queue.push({ id, job });
        this.pending.set(id, { resolve, reject });
        this.#pump();
      });
    }

    #pump() {
      while (this.idle.length && this.queue.length) {
        const w = this.idle.pop(), { id, job } = this.queue.shift();
        w.current = id;
        w.postMessage({ ...job, id });
      }
    }

    #done(w, msg) {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      w.current = null;
      this.completed++;
      this.idle.push(w);
      if (p) (msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result));
      this.#pump();
    }

    #fail(w, message) {
      const id = w.current, p = this.pending.get(id);
      this.pending.delete(id);
      if (p) p.reject(new Error(message));
      w.current = null;
      this.idle.push(w);
      this.#pump();
    }

    // Stop everything now: running simulations are abandoned, queued ones rejected.
    terminate() {
      this.closed = true;
      this.all.forEach((w) => w.terminate());
      this.idle.length = 0;
      for (const [, p] of this.pending) p.reject(new Error('pool terminated'));
      this.pending.clear();
      this.queue.length = 0;
    }
  }

  global.ExitPool = ExitPool;
  global.ExitPool.defaultSize = size;
})(globalThis);
