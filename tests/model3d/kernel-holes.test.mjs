// Extrusão com furos: cortar todos de uma vez dá a mesma peça que cortar um por um. Usa o motor de verdade, sem navegador.
// node tests/model3d/kernel-holes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const real = globalThis.fetch, answers = new Map();
globalThis.fetch = async (url, ...more) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : real(url, ...more));
globalThis.self = { postMessage: (m) => { if ("result" in m || "error" in m) { answers.get(m.id)?.(m); answers.delete(m.id); } } };
await import("../../js/modulos/model3d/motor/kernel-worker.js");
const ask = async (op, payload) => { const id = Math.random(); const m = await new Promise((r) => { answers.set(id, r); globalThis.self.onmessage({ data: { id, op, payload } }); }); if (m.error) throw new Error(m.error); return m.result; };

const plate = (w, h) => ({ type: "path", start: [-w / 2, -h / 2], segments: [[w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]].map((to) => ({ to })) }), hole = (cx, cy, r) => ({ type: "circle", cx, cy, r });
const mesh = async (loops, more = {}) => ask("mesh", { feature: { id: "f", type: "extrude", params: { h: 10, loops, ...more }, position: [0, 0, 0], rotation: [0, 0, 0] }, meshes: {} });
// Volume pela malha, e se ela fecha: cada aresta aparece nos dois sentidos
const volume = ({ vertices: v, triangles: t }) => { let s = 0; const at = (i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], edges = new Map(), key = (p) => p.map((x) => Math.round(x * 1e4)).join(); for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map((k) => at(t[i + k])), [a, b, c] = p; s += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); for (let k = 0; k < 3; k++) { const q = [key(p[k]), key(p[(k + 1) % 3])]; edges.set(q.join("|"), (edges.get(q.join("|")) || 0) + 1); edges.set(q.reverse().join("|"), (edges.get(q.join("|")) || 0) - 1); } } assert.ok([...edges.values()].every((n) => n === 0), "a malha fecha"); return s / 6; };
const near = (a, b, share = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * share, `${a} ≠ ${b}`), PI = Math.PI;

test("40 furos: volume e faces certos", async () => {
  const holes = Array.from({ length: 40 }, (_, i) => hole(-52 + (i % 8) * 14, -28 + Math.floor(i / 8) * 14, 4)), m = await mesh([plate(120, 80), ...holes]); near(volume(m), 120 * 80 * 10 - 40 * PI * 16 * 10); assert.equal(m.faceGroups.length, 6 + 40);
});
test("furos que se cruzam, que saem pela borda e ilha dentro do furo", async () => {
  const lens = (r, d) => 2 * r * r * Math.acos(d / (2 * r)) - (d / 2) * Math.sqrt(4 * r * r - d * d);
  near(volume(await mesh([plate(100, 60), hole(0, -5, 8), hole(0, 5, 8), hole(35, 0, 5)])), 10 * (6000 - (2 * PI * 64 - lens(8, 10)) - PI * 25));
  near(volume(await mesh([plate(100, 60), hole(-20, 0, 15), hole(20, 0, 15), hole(-20, 0, 6), hole(20, 0, 6), hole(0, 24, 3)])), 10 * (6000 - 2 * PI * 225 + 2 * PI * 36 - PI * 9));
  // Parede inclinada: a chapa abre e os furos fecham, então sobra mais do que com a parede reta
  assert.ok(volume(await mesh([plate(100, 60), hole(0, 0, 5), hole(20, 0, 5), hole(-20, 0, 5)], { taper: 5 })) > 10 * (6000 - 3 * PI * 25));
});
test("vários contornos soltos somam", async () => { near(volume(await mesh([hole(0, 0, 5), hole(20, 0, 5), hole(40, -4, 5), hole(40, 4, 5)])), 10 * (4 * PI * 25 - (2 * 25 * Math.acos(0.8) - 4 * Math.sqrt(100 - 64)))); });

test("grupo com furos soltos, que se cruzam e girados: o volume é o da conta", async () => {
  const cyl = (id, r, h, position, more = {}) => ({ id, type: "cylinder", params: { r, h }, position, rotation: [0, 0, 0], ...more }), group = (children, params = {}) => ask("mesh", { feature: { id: "g", type: "group", params, children, position: [0, 0, 0], rotation: [0, 0, 0] }, meshes: {} });
  const ring = Array.from({ length: 12 }, (_, i) => cyl(`c${i}`, 3, 60, [Math.cos((i * PI) / 6) * 18, Math.sin((i * PI) / 6) * 18, 0], { hole: true })), body = cyl("b", 26, 20, [0, 0, 0]);
  const drilled = await group([body, ...ring]); near(volume(drilled), 20 * PI * (26 * 26 - 12 * 9)); assert.equal(drilled.faceGroups.length, 3 + 12);
  near(volume(await group([body, ...ring.slice(0, 4), cyl("x", 3, 60, [0, 0, 0], { hole: true }), cyl("y", 3, 60, [0, 0, 0], { hole: true })])), 20 * PI * (26 * 26 - 5 * 9));
  near(volume(await group([{ ...body, id: "z" }, ...ring.map((c) => ({ ...c, hole: false }))], { op: "subtract" })), 20 * PI * (26 * 26 - 12 * 9));
});

// Área, comprimento das bordas e normais: o que a tela mostra, seja qual for o caminho da malha
const looks = (m) => { let area = 0, edges = 0; const at = (l, i) => [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]]; for (let i = 0; i < m.triangles.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => at(m.vertices, m.triangles[i + k])), u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; area += Math.hypot(...n) / 2; for (let k = 0; k < 3; k++) { const q = at(m.normals, m.triangles[i + k]); near(Math.hypot(...q), 1, 1e-4); assert.ok(n[0] * q[0] + n[1] * q[1] + n[2] * q[2] >= -1e-9, "a normal aponta para fora"); } } for (let i = 0; i < m.edges.length; i += 6) edges += Math.hypot(m.edges[i] - m.edges[i + 3], m.edges[i + 1] - m.edges[i + 4], m.edges[i + 2] - m.edges[i + 5]); assert.equal(m.faceGroups.reduce((s, g) => s + g.count, 0), m.triangles.length); assert.equal(m.edgeGroups.reduce((s, g) => s + g.count, 0), m.edges.length / 3); return { area, edges }; };
test("malha direta da chapa: tampas, paredes, bordas e normais, em cada sentido da extrusão", async () => {
  const holes = Array.from({ length: 6 }, (_, i) => hole(-40 + i * 16, 5, 4)), square = { type: "rect", x: -10, y: -25, w: 8, h: 8 };
  for (const [more, h] of [[{}, 10], [{ dir: -1 }, 10], [{ mode: "sym" }, 10], [{ mode: "two", h2: 4 }, 14]]) {
    const m = await mesh([...holes, square, plate(120, 80)], more), flat = 9600 - 6 * PI * 16 - 64, { area, edges } = looks(m); near(volume(m), flat * h); near(area, 2 * flat + h * (400 + 6 * 8 * PI + 32)); near(edges, 2 * (400 + 6 * 8 * PI + 32) + 8 * h); assert.deepEqual([m.faceGroups.length, m.edgeGroups.length], [2 + 4 + 4 + 6, 12 + 12 + 12]); const zs = Array.from(m.vertices).filter((_, i) => i % 3 === 2); near(Math.max(...zs), h / 2); near(-Math.min(...zs), h / 2);
  }
});
test("peças com faces planas furadas: a malha mista fecha com as paredes vizinhas, também girada e furada pelos lados", async () => {
  const box = { id: "bx", type: "box", params: { x: 70, y: 40, z: 30 }, position: [0, 0, 0], rotation: [0, 0, 0] }, drill = (rotation) => Array.from({ length: 6 }, (_, i) => ({ id: `c${i}${rotation}`, type: "cylinder", params: { r: 3, h: 200 }, position: [-25 + i * 10, 0, 0], rotation, hole: true }));
  const group = async (children) => ask("mesh", { feature: { id: "g", type: "group", params: {}, children, position: [0, 0, 0], rotation: [0, 0, 0] }, meshes: {} });
  const one = await group([box, ...drill([0, 0, 0])]); near(volume(one), 84000 - 6 * PI * 9 * 30); near(looks(one).area, 2 * (70 * 40 + 70 * 30 + 40 * 30) - 12 * PI * 9 + 6 * 6 * PI * 30); assert.equal(one.faceGroups.length, 12);
  const both = await group([box, ...drill([0, 0, 0]), ...drill([90, 0, 0])]); volume(both); looks(both); const tilted = await group([{ ...box, rotation: [20, 35, 50] }, ...drill([0, 0, 0])]); volume(tilted); looks(tilted);
});
