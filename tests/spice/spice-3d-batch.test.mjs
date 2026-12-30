// A junção das malhas da bancada 3D: o desenho não muda, só o número de chamadas; e o brilho do LED continua vivo.
// node tests/spice/spice-3d-batch.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";

const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
const E = await import("../../js/componentes/eletronica-3d/index.js");
const { createBatch, lightMaterial } = await import("../../js/modulos/spice/3d/spice-3d-batch.js");

// Triângulos e volume com sinal: iguais antes e depois se nenhuma face sumiu, mudou de lugar ou virou do avesso
function measure(root) {
  root.updateMatrixWorld(true);
  let triangles = 0, volume = 0, meshes = 0;
  const box = new THREE.Box3(), p = [0, 1, 2].map(() => new THREE.Vector3());
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh) return;
    meshes++;
    const g = m.geometry, n = g.index ? g.index.count : g.attributes.position.count, flip = m.matrixWorld.determinant() < 0 ? -1 : 1;
    for (let i = 0; i < n; i += 3) {
      p.forEach((v, k) => { v.fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(m.matrixWorld); box.expandByPoint(v); });
      volume += (flip * p[0].dot(p[1].clone().cross(p[2]))) / 6;
      triangles++;
    }
  });
  return { triangles, volume, meshes, box };
}
const parts = () => ["1k", "220", "47k"].map((value, i) => { const r = E.createResistor3D({ value }); r.position.set(i * 9, 0, 4); r.rotation.y = i; return r; });

test("as peças juntas têm os mesmos triângulos, no mesmo lugar", () => {
  const batch = createBatch(), source = new THREE.Group();
  const list = [...parts(), E.createDipIC3D({ pinsCount: 8 }), E.createTransistorTO220()];
  const mirrored = E.createDiode3D();
  mirrored.scale.x = -1;
  list.push(mirrored);
  list.forEach((o, i) => { batch.set(`p${i}`, o); source.add(o); });
  batch.flush();
  const before = measure(source), after = measure(batch.group);
  assert.equal(after.triangles, before.triangles);
  assert.ok(Math.abs(after.volume - before.volume) < Math.abs(before.volume) * 1e-4, `${after.volume} x ${before.volume}`);
  assert.ok(after.box.min.distanceTo(before.box.min) < 1e-3 && after.box.max.distanceTo(before.box.max) < 1e-3);
  assert.ok(after.meshes < before.meshes / 3, `${after.meshes} de ${before.meshes}`);
});

test("mudar uma peça refaz só os materiais dela", () => {
  const batch = createBatch(), [a, b] = parts();
  batch.set("a", a);
  batch.set("b", b);
  const jumper = E.createJumper3D({ color: "#123456" });
  batch.set("j", jumper);
  const all = batch.flush();
  assert.equal(batch.flush(), 0);
  jumper.position.x = 20;
  batch.set("j", jumper);
  const again = batch.flush();
  assert.ok(again > 0 && again < all, `${again} de ${all}`);
  batch.remove("j");
  batch.remove("não existe");
  batch.flush();
  const alone = new THREE.Group().add(a, b);
  assert.equal(measure(batch.group).triangles, measure(alone).triangles);
  batch.clear();
  assert.equal(batch.group.children.length, 0);
});

test("a protoboard guarda os furos repetidos numa malha só", () => {
  const batch = createBatch();
  batch.set("placa", E.createBreadboard3D());
  batch.flush();
  assert.deepEqual(batch.group.children.filter((m) => m.isInstancedMesh).map((m) => m.count), [830, 830]);
});

test("nenhum material da bancada usa vidro, e o original não muda", () => {
  const batch = createBatch(), led = E.createLed3D(), diode = E.createDiode3D({ variant: "signal" });
  const glass = [];
  for (const o of [led, diode]) o.traverse((m) => { if (m.material?.transmission > 0) glass.push([m.material, m.material.transmission]); });
  assert.ok(glass.length >= 2);
  batch.set("led", led);
  batch.set("d", diode);
  batch.flush();
  batch.group.traverse((m) => assert.ok(!(m.material?.transmission > 0)));
  for (const [m, was] of glass) { assert.equal(m.transmission, was); const copy = lightMaterial(m); assert.ok(copy.transparent && copy.opacity < 1); }
});

test("setLevel do LED continua acendendo a cópia que está na bancada", () => {
  const batch = createBatch(), led = E.createLed3D({ color: "#22c55e" });
  batch.set("led", led);
  batch.flush();
  const glow = () => { let sum = 0; batch.group.traverse((m) => { sum += m.material?.emissiveIntensity > 0 && m.material.emissive?.getHex() ? m.material.emissiveIntensity : 0; }); return sum; };
  led.userData.setLevel(0);
  const off = glow();
  led.userData.setLevel(1);
  assert.ok(glow() > off + 1, `${glow()} x ${off}`);
});

test("dois LEDs transparentes ficam em malhas separadas, cada uma no próprio centro", () => {
  const batch = createBatch();
  [-20, 20].forEach((x, i) => { const d = E.createDiode3D({ variant: "signal" }); d.position.x = x; batch.set(`d${i}`, d); });
  batch.flush();
  const xs = batch.group.children.filter((m) => m.material.transparent).map((m) => Math.round(m.position.x)).sort((a, b) => a - b);
  assert.deepEqual(xs, [-20, 20]);
});
