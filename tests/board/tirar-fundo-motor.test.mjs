// O motor de IA guardado em vendor/ e o Worker que o usa, de verdade, no processador: abre um modelo minúsculo, montado aqui, e
// devolve a opacidade. Só a página é de mentira (cache, canvas). Nada é baixado.
//   node ferramentas/testar.mjs tirar-fundo
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const vendor = (file) => new URL(`../../vendor/onnxruntime-web/${file}`, import.meta.url);
const engine = { main: vendor("ort.min.mjs").href, mjs: vendor("ort-wasm-simd-threaded.jsep.mjs").href, wasm: vendor("ort-wasm-simd-threaded.jsep.wasm").href };

/* ---------- um modelo ONNX: a média das três cores ---------- */
const varint = (n) => { const out = []; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return out; };
const num = (field, n) => [...varint(field << 3), ...varint(n)];
const block = (field, content) => { const bytes = typeof content === "string" ? [...Buffer.from(content)] : content.flat(9); return [(field << 3) | 2, ...varint(bytes.length), ...bytes]; };
const tensorInfo = (name, dims) => [block(1, name), block(2, [block(1, [num(1, 1), block(2, dims.map((d) => block(1, [num(1, d)])))])])];
const attribute = (name, more) => block(5, [block(1, name), ...more]);
function averageModel(size) {
  const node = [block(1, "x"), block(2, "y"), block(4, "ReduceMean"), attribute("axes", [num(8, 1), num(20, 7)]), attribute("keepdims", [num(3, 1), num(20, 2)])];
  const graph = [block(1, node), block(2, "g"), block(11, tensorInfo("x", [1, 3, size, size])), block(12, tensorInfo("y", [1, 1, size, size]))];
  return Uint8Array.from([num(1, 7), block(7, graph), block(8, [num(2, 13)])].flat(9));
}

/* ---------- a página de mentira ---------- */
const replies = [];
let wake = null;
const nodeFetch = globalThis.fetch;
class Canvas { // já no tamanho do modelo: drawImage só copia
  constructor(w, h) { Object.assign(this, { w, h, data: new Uint8ClampedArray(w * h * 4) }); }
  getContext() { return { putImageData: (i) => this.data.set(i.data), fillRect() {}, drawImage: (from) => this.data.set(from.data), getImageData: () => ({ data: this.data }) }; }
}
const stored = new Map();
Object.assign(globalThis, {
  self: globalThis, OffscreenCanvas: Canvas, ImageData: class { constructor(data) { this.data = data; } },
  postMessage: (m) => { if (m.type !== "stage") { replies.push(m); wake?.(); } },
  caches: { open: async () => ({ match: async (url) => stored.has(url) ? new Response(stored.get(url)) : undefined }) },
  fetch: async (url, ...more) => (String(url).startsWith("file:") ? new Response(readFileSync(new URL(url)), { headers: { "content-type": "application/wasm" } }) : nodeFetch(url, ...more))
});
await import("../../js/modulos/lousa/edicao/board-bg-worker.js");

async function run(model, data, w, h) {
  const answer = new Promise((resolve) => { wake = resolve; });
  globalThis.onmessage({ data: { model, gpu: false, cache: "c", pixels: { data, w, h }, engine } });
  await answer;
  return replies.pop();
}

test("o motor do projeto abre um modelo e o Worker devolve a opacidade", async () => {
  const bytes = averageModel(4), url = "https://exemplo/m.onnx", model = { id: "m", name: "Teste", input: 4, prepare: {}, output: "plain", url, size: bytes.length };
  stored.set(url, bytes);
  const data = new Uint8ClampedArray(64).fill(255);
  data.set([0, 0, 0, 255, 255, 0, 0, 255, 90, 90, 90, 255]);
  const { type, message, mask, size, backend } = await run(model, data, 4, 4);
  assert.equal(type, "done", message);
  assert.deepEqual([size, backend, mask.length], [4, "wasm", 16]);
  assert.deepEqual([...mask.slice(0, 4)], [0, 85, 90, 255]);
  // De novo, com o modelo já aberto, e com um erro que diz a etapa
  assert.equal((await run(model, data, 4, 4)).mask[1], 85);
  const missing = await run({ ...model, id: "z", url: "https://exemplo/z" }, data, 4, 4);
  assert.match(missing.message, /^Não foi possível abrir o modelo \(Teste\): ele não está mais instalado/);
});
