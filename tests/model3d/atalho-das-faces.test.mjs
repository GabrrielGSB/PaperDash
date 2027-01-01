// O atalho da malha (só as faces novas vão para o OpenCascade) precisa funcionar: quando falha, a peça sai certa pelo caminho
// lento e nada na tela avisa. Aqui se contam as quedas. Usa o motor de verdade.
// node tests/model3d/atalho-das-faces.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const real = globalThis.fetch, answers = new Map();
globalThis.fetch = async (url, ...more) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : real(url, ...more));
globalThis.self = { postMessage: (m) => { if ("result" in m || "error" in m) { answers.get(m.id)?.(m); answers.delete(m.id); } } };
await import("../../js/modulos/model3d/motor/kernel-worker.js");
const ask = async (op, payload) => { const id = Math.random(); const m = await new Promise((r) => { answers.set(id, r); globalThis.self.onmessage({ data: { id, op, payload: structuredClone(payload) } }); }); if (m.error) throw new Error(m.error); return m.result; };

const spot = { position: [0, 0, 0], rotation: [0, 0, 0], visible: true };
const over = (child, type, params) => ({ id: `${type}${JSON.stringify(params)}`, type, params, ...spot, children: [child] });
const hole = (child, x, y, more = {}) => over(child, "thread", { m: 5, depth: 40, plain: true, at: [x, y, 1], normal: [0, 0, 1], ...more });
const box = (x, y, z) => ({ id: `box${x}`, type: "box", params: { x, y, z }, ...spot });
const upright = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ({ at: [x, y, 0.5], dir: [0, 0, 1] }));
const top = { at: [0.5, 0.5, 1], dir: [0, 0, 1] };

// A malha pedida, e quantas vezes o atalho caiu para fazê-la
async function mesh(feature, detail) {
  const before = globalThis.self.screenFallbacks || 0;
  const result = await ask("mesh", { feature, meshes: {}, detail });
  assert.ok(result.triangles.length, "saiu malha");
  return { result, fell: (globalThis.self.screenFallbacks || 0) - before };
}
async function noFall(label, feature, detail) {
  const { result, fell } = await mesh(feature, detail);
  assert.equal(fell, 0, `o atalho caiu no caminho lento: ${label}`);
  return result;
}

const drilled = [];
let part = box(90, 60, 16);
for (let i = 0; i < 6; i++) drilled.push((part = hole(part, 0.12 + (i % 3) * 0.3, i < 3 ? 0.25 : 0.7)));

test("caixa, furos um a um e a mesma peça outra vez", async () => {
  await noFall("caixa", box(90, 60, 16));
  for (const [i, f] of drilled.entries()) await noFall(`furo ${i + 1}`, f);
  await noFall("mostrar de novo", drilled.at(-1));
  await noFall("voltar um passo", drilled[2]);
});
test("arredondamento, rosca e casca", async () => {
  await noFall("arredondar", over(drilled.at(-1), "fillet", { r: 4, edges: upright, corners: [] }));
  await noFall("rosca", hole(drilled.at(-1), 0.5, 0.5, { m: 8, plain: false, depth: 10 }));
  await noFall("casca", over(box(50, 40, 30), "shell", { t: 2, faces: [top] }));
});
// As bordas guardadas de uma peça pequena não servem para a mesma peça depois que a caixa dela cresce e a malha fica mais grossa
test("a caixa da peça cresce muito", async () => {
  const small = hole({ id: "c", type: "cylinder", params: { r: 10, h: 20 }, ...spot }, 0.5, 0.5);
  const bar = { id: "barra", type: "box", params: { x: 300, y: 4, z: 4 }, ...spot, position: [155, 0, 0] };
  await noFall("peça pequena", small);
  await noFall("unida a uma barra comprida", { id: "g", type: "group", params: {}, ...spot, children: [small, bar] });
});
test("letras: relevo com furos sobre a peça", async () => {
  const loops = Array.from({ length: 5 }, (_, i) => [{ type: "circle", cx: i * 12 - 24, cy: 0, r: 4 }, { type: "circle", cx: i * 12 - 24, cy: 0, r: 2 }]).flat();
  await noFall("relevo", over(box(90, 60, 16), "emboss", { d: 2, sketch: { origin: [0, 0, 8], x: [1, 0, 0], n: [0, 0, 1], loops } }));
});
test("trocar o detalhe da malha", async () => {
  for (const detail of ["leve", "leve", "normal"]) await noFall(detail, drilled.at(-1), detail);
});
test("pelo atalho, a peça sai igual à calculada desde o começo", async () => {
  // Um parâmetro que não muda nada: para o motor é outra peça, e ele calcula tudo de novo
  const fresh = (f) => (f.children ? { ...f, children: f.children.map(fresh) } : { ...f, params: { ...f.params, nada: 1 } });
  const size = (m) => {
    let area = 0;
    for (let i = 0; i < m.triangles.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => m.vertices.slice(m.triangles[i + k] * 3, m.triangles[i + k] * 3 + 3));
      const u = [0, 1, 2].map((k) => b[k] - a[k]), w = [0, 1, 2].map((k) => c[k] - a[k]);
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
    return [m.faceGroups.length, m.edgeGroups.length, m.triangles.length, area.toFixed(1)];
  };
  await mesh(drilled[2]);
  for (const f of [drilled[3], over(drilled[3], "fillet", { r: 4, edges: upright, corners: [] }), hole(drilled[3], 0.5, 0.5, { m: 8, plain: false, depth: 10 })]) {
    assert.deepEqual(size((await mesh(f)).result), size((await mesh(fresh(f))).result));
  }
});
