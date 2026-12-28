// Um Worker de módulo do navegador, feito com worker_threads, para rodar o spice-worker.js de verdade, inclusive um dentro do outro.
// WebWorker.nested: "sim", "não" (o navegador não tem Worker dentro de Worker) ou "quebra" (tem, mas não abre)
import { readFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export class WebWorker {
  constructor(url, { nested = "sim" } = {}) {
    this.inner = new Worker(new URL(import.meta.url), { workerData: { url: String(url), nested } });
    this.inner.on("message", (m) => (m?.opened ? parentPort?.postMessage(m) : this.onmessage?.({ data: m })));
    this.inner.on("error", (e) => this.onerror?.({ message: e.message }));
  }
  postMessage(m, t) { this.inner.postMessage(m, t); }
  terminate() { return this.inner.terminate(); }
}

if (!isMainThread && workerData?.nested) {
  const wasm = readFileSync(new URL("../../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url)), { nested } = workerData;
  globalThis.self = globalThis;
  globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
  globalThis.postMessage = (m, t) => parentPort.postMessage(m, t);
  if (nested !== "não") globalThis.Worker = class extends WebWorker { constructor(url) { super(nested === "quebra" ? new URL("não-existe.mjs", url) : url, { nested: "não" }); parentPort.postMessage({ opened: true }); } };
  const early = [], hold = (m) => early.push(m); // o navegador guarda o que chega antes de o módulo carregar
  parentPort.on("message", hold);
  await import(workerData.url);
  parentPort.off("message", hold);
  parentPort.on("message", (data) => globalThis.onmessage({ data }));
  for (const data of early) globalThis.onmessage({ data });
}
