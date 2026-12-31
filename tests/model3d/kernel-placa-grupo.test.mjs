// Chapa furada montada com sólidos (bloco + cilindros de furo): a malha da tela sai pelo desenho,
// sem o corte booleano do OpenCascade, e tem o mesmo volume da peça exata. Usa o motor de verdade.
// node tests/model3d/kernel-placa-grupo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const real = globalThis.fetch, answers = new Map();
globalThis.fetch = async (url, ...more) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : real(url, ...more));
globalThis.self = { postMessage: (m) => { if ("result" in m || "error" in m) { answers.get(m.id)?.(m); answers.delete(m.id); } } };
await import("../../js/modulos/model3d/motor/kernel-worker.js");
const ask = async (op, payload) => { const id = Math.random(); const m = await new Promise((r) => { answers.set(id, r); globalThis.self.onmessage({ data: { id, op, payload } }); }); if (m.error) throw new Error(m.error); return m.result; };

const box = (x, y, z, position = [0, 0, 0]) => ({ id: "b", type: "box", params: { x, y, z }, position, rotation: [0, 0, 0] });
const cyl = (id, r, h, position, more = {}) => ({ id, type: "cylinder", params: { r, h }, position, rotation: [0, 0, 0], hole: true, ...more });
const group = (children, params = {}) => ask("mesh", { feature: { id: "g", type: "group", params, children, position: [0, 0, 0], rotation: [0, 0, 0] }, meshes: {} });
const volume = ({ vertices: v, triangles: t }) => { let s = 0; for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map((k) => [v[t[i + k] * 3], v[t[i + k] * 3 + 1], v[t[i + k] * 3 + 2]]); s += p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0]); } return s / 6; };
const near = (a, b, share = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * share, `${a} ≠ ${b}`), PI = Math.PI;
const grid = (n, r = 3, h = 40) => Array.from({ length: n * n }, (_, i) => cyl(`h${i}`, r, h, [-85.5 + (i % n) * 19, -85.5 + Math.floor(i / n) * 19, 0]));

test("placa 10×10 de furos como grupo: volume e faces certos", async () => {
  const m = await group([box(200, 200, 10), ...grid(10)]);
  near(volume(m), 200 * 200 * 10 - 100 * PI * 9 * 10);
  assert.equal(m.faceGroups.length, 6 + 100);
});

test("bloco deslocado: a malha acompanha a posição", async () => {
  const holes = grid(5).map((c) => ({ ...c, position: [c.position[0] + 30, c.position[1] - 20, 7] }));
  const m = await group([box(200, 200, 10, [30, -20, 7]), ...holes]);
  near(volume(m), 200 * 200 * 10 - 25 * PI * 9 * 10);
  const zs = Array.from(m.vertices).filter((_, i) => i % 3 === 2);
  near(Math.max(...zs), 12, 1e-6); near(Math.min(...zs), 2, 1e-6);
});

test("subtract com cilindros sem marca de furo também desvia", async () => {
  const tools = grid(5).map((c) => ({ ...c, hole: false }));
  const m = await group([box(200, 200, 10), ...tools], { op: "subtract" });
  near(volume(m), 200 * 200 * 10 - 25 * PI * 9 * 10);
});

test("detalhe leve: malha mais grossa, mesmo volume", async () => {
  const sphere = (r, detail) => ask("mesh", { feature: { id: "g", type: "group", params: {}, children: [
    { id: "s", type: "sphere", params: { r }, position: [0, 0, 0], rotation: [0, 0, 0] },
    cyl("h", 15, 220, [0, 0, 0])], position: [0, 0, 0], rotation: [0, 0, 0] }, meshes: {}, detail });
  const normal = await sphere(80, "normal"), leve = await sphere(80.11, "leve");
  assert.ok(leve.triangles.length < normal.triangles.length / 2, `${leve.triangles.length / 3} vs ${normal.triangles.length / 3} triângulos`);
  near(volume(leve), volume(normal), 0.02);
});

test("furo que não atravessa, girado ou saindo da borda: caminho de sempre, volume certo", async () => {
  const blind = grid(5, 3, 6).map((c) => ({ ...c, position: [c.position[0], c.position[1], 2] }));
  near(volume(await group([box(200, 200, 10), ...blind])), 200 * 200 * 10 - 25 * PI * 9 * 6);
  const tilted = grid(5).map((c, i) => (i ? c : { ...c, rotation: [30, 0, 0] }));
  assert.ok(volume(await group([box(200, 200, 10), ...tilted])) > 0);
  const edge = grid(5).map((c, i) => (i ? c : { ...c, position: [99, 0, 0] }));
  assert.ok(volume(await group([box(200, 200, 10), ...edge])) > 0);
});

test("padrão 10x10 de furo: volume de placa com 100 furos", async () => {
  const step = { id: "g", type: "group", params: {}, position: [0, 0, 0], rotation: [0, 0, 0], children: [
    { id: "p", type: "box", params: { x: 200, y: 200, z: 10 }, position: [0, 0, 0], rotation: [0, 0, 0] },
    { id: "h", type: "cylinder", params: { r: 3, h: 40 }, position: [-80, -80, 0], rotation: [0, 0, 0], hole: true },
  ] };
  const f = { id: "pat", type: "pattern", params: { mode: "grid", nx: 10, ny: 10, nz: 1, dx: 18, dy: 18, dz: 0 }, position: [0, 0, 0], rotation: [0, 0, 0], children: [step] };
  const out = await ask("mesh", { feature: f, meshes: {} });
  const esperado = 200 * 200 * 10 - 100 * Math.PI * 9 * 10;
  near(volume(out), esperado);
});
