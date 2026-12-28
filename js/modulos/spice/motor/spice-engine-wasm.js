/* =========================================================================
   SPICE Studio — spice-engine-wasm.js
   Ponte entre a página e o Worker do ngspice WASM:
   fila de 1 simulação por vez, cancelamento por terminate(), timeout e
   cache offline opt-in (Cache API) com progresso real por streaming.
   Exposto em window.SpiceEngineWasm.
========================================================================= */
(function (root) {
  "use strict";

  const WASM_CACHE = "paperdash-spice-wasm-v1";
  // URLs resolvidas a partir deste script (funciona em qualquer página/base)
  const SELF_URL = (document.currentScript && document.currentScript.src) || new URL("./js/modulos/spice/motor/spice-engine-wasm.js", document.baseURI).href;
  const WORKER_URL = new URL("spice-worker.js", SELF_URL).href;
  const WASM_DIR = new URL("../../../../vendor/ngspice-wasm/", SELF_URL).href;
  const WASM_FILES = [
    { name: "ngspice.wasm", approxBytes: 6131813, mime: "application/wasm" },
    { name: "ngspice-engine.mjs", approxBytes: 3995266, mime: "text/javascript" }
  ];

  const fileUrl = (f) => WASM_DIR + f.name;

  function cancelledError(reason) {
    const err = new Error(reason === "timeout" ? "Simulação excedeu o tempo limite." : "Simulação cancelada.");
    err.name = "SpiceCancelled";
    err.cancelled = true;
    err.reason = reason;
    return err;
  }

  class SpiceWasmEngine {
    constructor() {
      this.worker = null;
      this.readyPromise = null;
      this.active = null;       // { id, resolve, reject, onLog, timer }
      this.queue = Promise.resolve();
      this.seq = 0;
    }

    _spawn(onProgress) {
      if (this.worker) return this.readyPromise;
      onProgress?.({ phase: "wasm-init", detail: "Carregando motor ngspice WASM (~10 MB)..." });
      const w = new Worker(WORKER_URL, { type: "module" });
      this.worker = w;
      this.readyPromise = new Promise((resolve, reject) => {
        const initTimer = setTimeout(() => {
          const msg = "Tempo limite ao iniciar o ngspice WASM (verifique se ngspice.wasm carregou ou use o motor Ideal/Bridge).";
          this._readyHandlers?.reject(new Error(msg));
          this._dropWorker();
        }, 45000);
        this._initTimer = initTimer;
        this._readyHandlers = {
          resolve: (v) => { clearTimeout(initTimer); resolve(v); },
          reject: (err) => { clearTimeout(initTimer); reject(err); }
        };
      });
      this.readyPromise.catch(() => {}); // evita 'unhandled rejection' se ninguém estiver aguardando
      w.onmessage = (e) => this._onMessage(e.data || {});
      w.onerror = (e) => {
        const msg = "Erro no Worker do ngspice: " + (e.message || "falha ao carregar o módulo");
        this._readyHandlers?.reject(new Error(msg));
        this._failActive(new Error(msg));
        this._dropWorker();
      };
      w.postMessage({ type: "init" });
      return this.readyPromise;
    }

    _dropWorker() {
      if (this._initTimer) { clearTimeout(this._initTimer); this._initTimer = null; }
      if (this.worker) { try { this.worker.terminate(); } catch (e) { /* já encerrado */ } }
      this.worker = null;
      this.readyPromise = null;
      this._readyHandlers = null;
    }

    _onMessage(m) {
      if (m.type === "ready") { this._readyHandlers?.resolve(m); return; }
      if (m.type === "error" && m.id == null) {
        this._readyHandlers?.reject(new Error(m.message));
        this._dropWorker();
        return;
      }
      const a = this.active;
      if (!a || m.id !== a.id) return;
      if (m.type === "progress") { a.onProgress?.({ phase: m.phase, detail: m.detail, pct: m.pct }); return; }
      if (m.type === "log") { a.onLog?.({ stream: m.stream, text: m.text }); return; }
      if (m.type === "result") { this._finishActive(() => a.resolve({ ...m.result, elapsedMs: m.ms })); return; }
      if (m.type === "error") { this._finishActive(() => a.reject(new Error(m.message))); }
    }

    _finishActive(fn) {
      const a = this.active;
      if (!a) return;
      clearTimeout(a.timer);
      this.active = null;
      fn();
    }

    _failActive(err) {
      const a = this.active;
      if (!a) return;
      clearTimeout(a.timer);
      this.active = null;
      a.reject(err);
    }

    // Aquece o Worker (baixa/compila o WASM) sem rodar nada.
    warmup() { return this._spawn().then(() => true); }

    /**
     * run({ netlist, extraFiles, timeoutMs = 60000, onLog, freshInstance, maxPoints })
     * Serializa: só 1 simulação ativa; as demais aguardam na fila.
     */
    run(opts) {
      const job = this.queue.then(() => this._runNow(opts));
      this.queue = job.catch(() => {});
      return job;
    }

    async _runNow({ netlist, extraFiles, timeoutMs = 60000, onLog, onProgress, freshInstance = false, maxPoints } = {}) {
      await this._spawn(onProgress);
      const worker = this.worker;
      const id = ++this.seq;
      return new Promise((resolve, reject) => {
        const timer = timeoutMs > 0 ? setTimeout(() => this.cancel("timeout"), timeoutMs) : null;
        this.active = { id, resolve, reject, onLog, onProgress, timer };
        worker.postMessage({ type: "run", id, netlist, extraFiles: extraFiles || {}, freshInstance, maxPoints });
      });
    }

    // Parar: termina o Worker (único jeito de interromper o WASM síncrono) e recria sob demanda.
    cancel(reason = "user") {
      const had = !!this.active || !!this._readyHandlers;
      const err = cancelledError(reason);
      this._readyHandlers?.reject(err);
      this._dropWorker();
      this._failActive(err);
      return had;
    }

    get busy() { return !!this.active; }

    destroy() { this.cancel("destroy"); }
  }

  /* ---------------- Cache offline opt-in (progresso por streaming) ---------------- */
  async function getOfflineCacheStatus() {
    const info = { supported: "caches" in root, cached: false, totalBytes: WASM_FILES.reduce((a, f) => a + f.approxBytes, 0), files: [] };
    if (!info.supported) return info;
    try {
      const cache = await caches.open(WASM_CACHE);
      for (const f of WASM_FILES) info.files.push({ name: f.name, cached: !!(await cache.match(fileUrl(f))) });
      info.cached = info.files.every(f => f.cached);
    } catch (e) { /* storage bloqueado */ }
    return info;
  }

  // onProgress({ loaded, total, pct, file })
  async function downloadOfflineWasm(onProgress) {
    if (!("caches" in root)) throw new Error("Cache API indisponível neste navegador.");
    const cache = await caches.open(WASM_CACHE);
    const total = WASM_FILES.reduce((a, f) => a + f.approxBytes, 0);
    let loaded = 0;
    const report = (file) => onProgress?.({ loaded, total, pct: Math.min(100, Math.round(loaded / total * 100)), file });
    report("");
    for (const f of WASM_FILES) {
      const res = await fetch(fileUrl(f), { cache: "reload" });
      if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar ${f.name}`);
      const parts = [];
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          loaded += value.byteLength;
          report(f.name);
        }
      } else {
        const buf = await res.arrayBuffer();
        parts.push(new Uint8Array(buf));
        loaded += buf.byteLength;
        report(f.name);
      }
      await cache.put(fileUrl(f), new Response(new Blob(parts, { type: f.mime }), {
        status: 200,
        headers: { "Content-Type": f.mime }
      }));
    }
    loaded = total;
    report("");
    return true;
  }

  async function clearOfflineCache() {
    if ("caches" in root) await caches.delete(WASM_CACHE);
  }

  root.SpiceEngineWasm = {
    WASM_FILES, WASM_CACHE, WORKER_URL,
    create: () => new SpiceWasmEngine(),
    getOfflineCacheStatus, downloadOfflineWasm, clearOfflineCache
  };
})(window);
