// Roscas: a primeira de cada tamanho é cortada na peça; as seguintes vêm de um pedaço guardado, aparado e encaixado. As duas têm de
// dar a mesma peça. Usa o motor de verdade, sem navegador.
// node tests/model3d/kernel-threads.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const real = globalThis.fetch, answers = new Map(), stages = [];
globalThis.fetch = async (url, ...more) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : real(url, ...more));
globalThis.self = { postMessage: (m) => { if (m.stage) return stages.push(m.stage); answers.get(m.id)?.(m); answers.delete(m.id); } };
await import("../../js/modulos/model3d/motor/kernel-worker.js");
const place = { position: [0, 0, 0], rotation: [0, 0, 0] };
const mesh = async (feature) => { const id = Math.random(); stages.length = 0; const m = await new Promise((r) => { answers.set(id, r); globalThis.self.onmessage({ data: { id, op: "mesh", payload: { feature, meshes: {} } } }); }); if (m.error) throw new Error(m.error); return { ...m.result, cut: stages.includes("thread-ridge") && stages.includes("thread-mesh") }; };
const volume = ({ vertices: v, triangles: t }) => { let s = 0; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => v[t[i + k] * 3 + j])); s += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return s / 6; };
const box = (x, y, z) => ({ id: "b", type: "box", params: { x, y, z }, ...place }), thread = (params, child) => ({ id: "t", type: "thread", params: { pitch: 0, at: [0.5, 0.5, 1], normal: [0, 0, 1], ...params }, children: [child], ...place });
const same = (a, b) => { assert.ok(Math.abs(volume(a) - volume(b)) < Math.abs(volume(a)) * 2e-4, `${volume(a)} ≠ ${volume(b)}`); assert.equal(a.faceGroups.length, b.faceGroups.length); assert.equal(a.edgeGroups.length, b.edgeGroups.length); };

test("furo cego: a segunda rosca M10 é encaixada, e igual à cortada", async () => {
  const one = await mesh(thread({ m: 10, depth: 6 }, box(30, 30, 16))), two = await mesh(thread({ m: 10, depth: 6 }, box(30, 30, 16))); assert.equal(one.cut, true); assert.equal(two.cut, false); same(one, two);
  const wide = await mesh(thread({ m: 10, depth: 6 }, box(40, 30, 16))); assert.equal(wide.cut, false); assert.ok(Math.abs(volume(wide) - volume(two) - 10 * 30 * 16) < 0.5);
});
test("furo passante e furo deitado, na mesma medida", async () => {
  const plate = box(30, 30, 6), cut = await mesh(thread({ m: 5, depth: 8 }, plate)), fit = await mesh(thread({ m: 5, depth: 8 }, plate)); assert.equal(fit.cut, false); same(cut, fit);
  const side = await mesh(thread({ m: 5, depth: 8, at: [1, 0.5, 0.5], normal: [1, 0, 0] }, box(6, 30, 30))); assert.equal(side.cut, false); assert.ok(Math.abs(volume(side) - volume(fit)) < 0.5);
});
test("onde o encaixe não serve, a peça sai pelo corte de sempre", async () => {
  const edge = await mesh(thread({ m: 5, depth: 5, at: [0.09, 0.5, 1] }, box(30, 30, 12))); assert.equal(edge.cut, true); assert.ok(volume(edge) < 30 * 30 * 12);
});
test("pino por fora: a segunda é encaixada, e igual", async () => {
  const pin = { id: "c", type: "cylinder", params: { r: 4, h: 20 }, ...place }, one = await mesh(thread({ m: 8, depth: 6, external: true }, pin)), two = await mesh(thread({ m: 8, depth: 6, external: true }, pin)); same(one, two);
});
test("quatro roscas de uma vez, com rebaixo ou não, tiram quatro vezes o que uma tira", async () => {
  const spots = [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([x, y]) => ({ at: [x, y, 1], normal: [0, 0, 1] })), plate = box(50, 50, 10), solid = 25000;
  for (const head of [undefined, "bore"]) { const one = await mesh(thread({ m: 5, depth: 6, head }, plate)), four = await mesh(thread({ m: 5, depth: 6, head, ...spots[0], holes: spots.slice(1) }, plate)); assert.ok(Math.abs(solid - volume(four) - 4 * (solid - volume(one))) < 1, `${solid - volume(four)} e ${solid - volume(one)}`); assert.equal(four.faceGroups.length - 6, 4 * (one.faceGroups.length - 6)); }
});
