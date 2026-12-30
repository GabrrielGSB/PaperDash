// Uma peça montada passo a passo, com o motor aproveitando o que já fez, sai igual à calculada desde o começo. Usa o motor de verdade.
// node tests/model3d/passos-em-sequencia.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const real = globalThis.fetch, answers = new Map();
globalThis.fetch = async (url, ...more) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : real(url, ...more));
globalThis.self = { postMessage: (m) => { if ("result" in m || "error" in m) { answers.get(m.id)?.(m); answers.delete(m.id); } } };
await import("../../js/modulos/model3d/motor/kernel-worker.js");
const ask = async (op, payload) => { const id = Math.random(); const m = await new Promise((r) => { answers.set(id, r); globalThis.self.onmessage({ data: { id, op, payload: structuredClone(payload) } }); }); if (m.error) throw new Error(m.error); return m.result; };

const spot = { position: [0, 0, 0], rotation: [0, 0, 0], visible: true };
const over = (child, type, params, more = {}) => ({ id: `${type}${JSON.stringify(params).length}`, type, params, ...spot, children: [child], ...more });
const hole = (child, x, y, m = 5) => over(child, "thread", { m, depth: 40, plain: true, at: [x, y, 1], normal: [0, 0, 1] });
const upright = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ({ at: [x, y, 0.5], dir: [0, 0, 1] }));
// O mesmo modelo com um parâmetro que não muda nada: para o motor é outra peça, e ele calcula tudo de novo
const fresh = (f, n) => (f.children ? { ...f, children: f.children.map((c) => fresh(c, n)) } : { ...f, params: { ...f.params, nada: n } });

const at = (l, i) => [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]], name = (p) => p.map((v) => Math.round(v * 1e3)).join();
function facts(m) {
  const sides = new Map(); let volume = 0, area = 0, edges = 0;
  for (let i = 0; i < m.triangles.length; i += 3) {
    const p = [0, 1, 2].map((k) => at(m.vertices, m.triangles[i + k])), [a, b, c] = p, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6; area += Math.hypot(...n) / 2;
    for (let k = 0; k < 3; k++) { const x = name(p[k]), y = name(p[(k + 1) % 3]); if (x !== y) { const key = x < y ? `${x}|${y}` : `${y}|${x}`; sides.set(key, (sides.get(key) || 0) + (x < y ? 1 : -1)); } }
  }
  assert.ok([...sides.values()].every((v) => v === 0), "a malha fecha");
  for (let i = 0; i < m.edges.length; i += 6) edges += Math.hypot(m.edges[i] - m.edges[i + 3], m.edges[i + 1] - m.edges[i + 4], m.edges[i + 2] - m.edges[i + 5]);
  assert.equal(m.faceGroups.reduce((s, g) => s + g.count, 0), m.triangles.length);
  assert.equal(m.edgeGroups.reduce((s, g) => s + g.count, 0), m.edges.length / 3);
  return { volume: volume.toFixed(2), area: area.toFixed(2), edges: edges.toFixed(2), faces: m.faceGroups.length, lines: m.edgeGroups.length, triangles: m.triangles.length / 3, lost: m.lost };
}

const steps = [];
let part = { id: "caixa", type: "box", params: { x: 90, y: 60, z: 16 }, ...spot };
for (let i = 0; i < 9; i++) steps.push((part = hole(part, 0.12 + (i % 5) * 0.19, i < 5 ? 0.25 : 0.7)));
steps.push((part = over(part, "fillet", { r: 5, edges: upright, corners: [] })));
steps.push((part = over(part, "thread", { m: 6, depth: 30, plain: true, head: "bore", fit: "pass", at: [1, 0.5, 0.5], normal: [1, 0, 0] })));
steps.push((part = over(part, "chamfer", { d: 1, edges: [{ at: [0.5, 0, 1], dir: [1, 0, 0] }], corners: [] })));

test("cada passo dá a mesma peça que o cálculo desde o começo", async () => {
  for (const [i, feature] of steps.entries()) {
    const quick = facts(await ask("mesh", { feature, meshes: {} }));
    if (i % 3 && i < 9) continue;
    assert.deepEqual(quick, facts(await ask("mesh", { feature: fresh(feature, i), meshes: {} })), `passo ${i + 1}`);
  }
});
test("voltar passos, mudar um do meio e refazer", async () => {
  for (const i of [11, 4, 9, 0, 10]) assert.deepEqual(facts(await ask("mesh", { feature: steps[i], meshes: {} })), facts(await ask("mesh", { feature: fresh(steps[i], 50 + i), meshes: {} })));
  const change = (f) => (f === steps[3] ? { ...f, params: { ...f.params, m: 8 } } : { ...f, children: f.children.map(change) }), other = change(steps[9]);
  const m = facts(await ask("mesh", { feature: other, meshes: {} }));
  assert.deepEqual(m, facts(await ask("mesh", { feature: fresh(other, 99), meshes: {} })));
  assert.notEqual(m.volume, facts(await ask("mesh", { feature: steps[9], meshes: {} })).volume);
});
test("escolha que não existe mais continua sendo contada, mesmo com a peça guardada", async () => {
  const lostEdge = over(hole(steps[2], 0.5, 0.5, 4), "fillet", { r: 2, edges: [...upright, { at: [5, 5, 5], dir: [0, 0, 1] }], corners: [] });
  for (let i = 0; i < 2; i++) assert.equal((await ask("mesh", { feature: hole(lostEdge, 0.3, 0.5, 3), meshes: {} })).lost, 1);
});
test("medidas, arquivo exportado e preparo em segundo plano usam a mesma peça", async () => {
  const twin = fresh(steps[8], 7);
  await ask("warm", { features: [twin], meshes: {} });
  const [a, b] = [await ask("mass", { feature: twin, meshes: {} }), await ask("mass", { feature: fresh(steps[8], 8), meshes: {} })];
  assert.equal(a.volume.toFixed(4), b.volume.toFixed(4));
  const files = await Promise.all([twin, fresh(steps[8], 9)].map((f) => ask("triangles", { features: [f], meshes: {} })));
  assert.equal(files[0][0].triangles.length, files[1][0].triangles.length, "a malha fina do arquivo não herda a da tela");
  assert.ok((await ask("mesh", { feature: steps[8], meshes: {} })).cost >= 0);
});
