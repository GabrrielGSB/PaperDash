// Componentes eletrônicos em OBJ e 3MF: os furos das protoboards são uma malha só, repetida, e saem todos.
// node tests/model3d/electronics-export.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";

// As etiquetas são desenhadas num canvas; aqui o desenho não importa
const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
globalThis.window = { Model3DStudio: {} };
const { buildElectronicVisual, extractElectronicTriangles } = await import("../../js/modulos/model3d/pecas/electronics.js");
const { SPICE_3D_CATALOG } = await import("../../js/componentes/eletronica-3d/index.js");
const { to3MF, toOBJ } = await import("../../js/modulos/model3d/motor/exporters.js");

const boards = SPICE_3D_CATALOG.filter((e) => /protoboard/i.test(e.label));
const feature = (catalogId, more = {}) => ({ name: "Placa", type: "electronic", position: [0, 0, 0], rotation: [0, 0, 0], ...more, params: { catalogId, ...more.params } });
// Quantos triângulos a tela mostra, e a caixa em volta deles
const onScreen = (id) => { const root = buildElectronicVisual(id, {}); root.updateMatrixWorld(true); let count = 0, copies = 0; root.traverse((m) => { if (!m.isMesh || !m.visible) return; const n = m.isInstancedMesh ? m.count : 1; if (m.isInstancedMesh) copies += n; count += (n * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3; }); return { root, count, copies }; };

test("todo componente do catálogo exporta os mesmos triângulos que a tela mostra", () => {
  for (const { id } of SPICE_3D_CATALOG) { const part = extractElectronicTriangles(feature(id)); assert.equal(part.triangles.length / 3, Math.floor(onScreen(id).count), id); assert.ok(part.triangles.every((i) => i < part.vertices.length / 3), id); assert.ok(part.vertices.every(Number.isFinite), id); }
});

test("protoboards: cada furo no lugar dele, com a peça girada, aumentada e espelhada, e as faces para fora", () => {
  assert.deepEqual(boards.map((b) => onScreen(b.id).copies).sort((a, b) => a - b), [340, 800, 1660], "furo e contato de cada ponto");
  const { id } = boards.at(-1), f = feature(id, { position: [30, -10, 5], rotation: [0, 0, 90], mirror: true, params: { k: 2 } }), part = extractElectronicTriangles(f), { root } = onScreen(id), place = new THREE.Matrix4().compose(new THREE.Vector3(...f.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(-2, 2, 2));
  const key = (v) => v.map((x) => Math.round(x * 50)).join(), seen = new Set(), m = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 0; i < part.vertices.length; i += 3) seen.add(key([...part.vertices.subarray(i, i + 3)]));
  let missing = 0, total = 0; root.traverse((mesh) => { if (!mesh.isInstancedMesh) return; for (let n = 0; n < mesh.count; n++) { mesh.getMatrixAt(n, m); v.fromBufferAttribute(mesh.geometry.attributes.position, 0).applyMatrix4(m).applyMatrix4(mesh.matrixWorld).applyMatrix4(place); const p = v.toArray().map((x) => Math.round(x * 1000) / 1000), hit = [0, 1, -1].some((a) => [0, 1, -1].some((b) => [0, 1, -1].some((c) => seen.has(p.map((x, i) => Math.round(x * 50) + [a, b, c][i]).join())))); total++; if (!hit) missing++; } });
  assert.equal(missing, 0); assert.ok(total > 300);
  // O volume com sinal de caixas viradas para dentro seria negativo
  const box = (p) => { let s = 0; const at = (i) => new THREE.Vector3().fromArray(p.vertices, i * 3); for (let i = p.triangles.length - 12 * 3; i < p.triangles.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => at(p.triangles[i + k])); s += a.dot(b.cross(c)) / 6; } return s; };
  assert.ok(box(part) > 0 && box(extractElectronicTriangles(feature(id))) > 0);
});

test("os furos chegam aos arquivos OBJ e 3MF", async () => {
  for (const { id } of boards) {
    const part = extractElectronicTriangles(feature(id)), want = part.triangles.length / 3, obj = await toOBJ([part]).text(), mf = new TextDecoder().decode(await to3MF([part]).arrayBuffer());
    assert.equal(obj.match(/^f /gm).length, want, id); assert.equal(obj.match(/^v /gm).length, part.vertices.length / 3);
    const kept = mf.match(/<triangle /g).length, solid = [...Array(want).keys()].filter((i) => { const p = [0, 1, 2].map((k) => { const n = part.triangles[i * 3 + k] * 3; return [0, 1, 2].map((a) => Math.round(part.vertices[n + a] * 1e4)).join(); }); return new Set(p).size === 3; }).length; assert.equal(kept, solid, `${id}: só saem os triângulos sem área`);
  }
});
