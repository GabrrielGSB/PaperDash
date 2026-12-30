// O índice de blocos da cena 3D acha o mesmo que o three.js acha olhando a malha inteira, e olha poucos triângulos.
// node tests/model3d/indice-da-malha.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";
import { indexOf, quickRaycast } from "../../js/modulos/model3d/cena/hover.js";

const plain = THREE.Mesh.prototype.raycast;
const wavy = (geometry) => { const p = geometry.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 0.7) * Math.cos(v.z)); p.setXYZ(i, v.x, v.y, v.z); } geometry.setIndex([...geometry.index.array]); return geometry; };
const rays = (count, reach) => { let n = 7; const next = () => ((n = (n * 16807) % 2147483647) / 2147483647) * 2 - 1; return Array.from({ length: count }, () => { const from = new THREE.Vector3(next(), next(), next()).normalize().multiplyScalar(reach * 3), to = new THREE.Vector3(next(), next(), next()).multiplyScalar(reach * 0.9); return new THREE.Raycaster(from, to.sub(from).normalize()); }); };
const hitsOf = (raycast, mesh, ray) => { const out = []; raycast.call(mesh, ray, out); return out.map((h) => [h.faceIndex, h.distance.toFixed(6), ...h.point.toArray().map((v) => v.toFixed(5)), ...h.face.normal.toArray().map((v) => v.toFixed(5))].join()); };

test("mesmos triângulos, na mesma ordem, em peças giradas, esticadas e vistas por dentro", () => {
  for (const geometry of [wavy(new THREE.SphereGeometry(20, 90, 60)), wavy(new THREE.TorusKnotGeometry(14, 4, 300, 16)), new THREE.BoxGeometry(30, 20, 10, 12, 12, 12)]) for (const side of [THREE.FrontSide, THREE.DoubleSide]) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side }));
    mesh.position.set(5, -3, 2); mesh.rotation.set(0.4, 1.1, -0.7); mesh.scale.set(1, 1.5, 0.8); mesh.updateMatrixWorld();
    let hits = 0;
    for (const ray of rays(200, 20)) { const right = hitsOf(plain, mesh, ray); assert.deepEqual(hitsOf(quickRaycast, mesh, ray), right); hits += right.length; }
    assert.ok(hits > 100, "os raios acertam a peça");
    assert.deepEqual([geometry.drawRange.start, geometry.drawRange.count], [0, Infinity]);
    // Do eixo da grade: direções com zeros
    for (const d of [[1, 0, 0], [0, -1, 0], [0, 0, 1]]) { const ray = new THREE.Raycaster(new THREE.Vector3(...d).multiplyScalar(-90).add(mesh.position), new THREE.Vector3(...d)); assert.deepEqual(hitsOf(quickRaycast, mesh, ray), hitsOf(plain, mesh, ray)); }
  }
});
test("a malha esticada no lugar refaz o índice", () => {
  const mesh = new THREE.Mesh(wavy(new THREE.SphereGeometry(20, 60, 40)), new THREE.MeshBasicMaterial()), before = indexOf(mesh.geometry);
  assert.equal(indexOf(mesh.geometry), before);
  mesh.geometry.scale(2, 1, 1);
  assert.notEqual(indexOf(mesh.geometry), before);
  for (const ray of rays(60, 30)) assert.deepEqual(hitsOf(quickRaycast, mesh, ray), hitsOf(plain, mesh, ray));
});
test("numa malha grande, cada raio confere uma fração pequena dos triângulos", () => {
  const mesh = new THREE.Mesh(wavy(new THREE.SphereGeometry(20, 400, 250)), new THREE.MeshBasicMaterial()), index = mesh.geometry.index, read = index.getX;
  let seen = 0;
  index.getX = function (i) { seen++; return read.call(this, i); };
  const list = rays(40, 20);
  for (const ray of list) quickRaycast.call(mesh, ray, []);
  assert.ok(seen / list.length < index.count / 3 / 50, `${Math.round(seen / list.length)} de ${index.count / 3} por raio`);
});
