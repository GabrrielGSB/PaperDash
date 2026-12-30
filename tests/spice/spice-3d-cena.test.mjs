// A câmera e o destaque da bancada 3D, sem tela: enquadramento, transição entre vistas e animação dos furos.
// node tests/spice/spice-3d-cena.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";
import { FOV, MAX_POLAR, viewAngles, positionOf, poseOf, fitDistance, blendPose } from "../../js/modulos/spice/3d/spice-3d-camera.js";
import { createHighlight } from "../../js/modulos/spice/3d/spice-3d-highlight.js";
import { createBreadboardModel } from "../../js/modulos/spice/3d/spice-breadboard-model.js";

const box = { min: [-82.5, -8.5, -27.5], max: [82.5, 0, 27.5] }, target = [0, -2, 0];
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} x ${b}`);

// Conferido com a câmera do three.js: o canto mais afastado, em fração de meia tela (1 é a borda)
function farthest(pose, aspect) {
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 1, 3000);
  camera.position.fromArray(positionOf(pose));
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  let most = 0;
  for (let i = 0; i < 8; i++) {
    const v = new THREE.Vector3(...[0, 1, 2].map((k) => ((i >> k) & 1 ? box.max : box.min)[k])).project(camera);
    most = Math.max(most, Math.abs(v.x), Math.abs(v.y));
  }
  return most;
}

test("a placa cabe inteira, com a folga de 12%, em toda vista e proporção", () => {
  for (const view of ["perspectiva", "topo"]) for (const aspect of [0.45, 0.8, 1, 1.6, 2.4]) {
    const angles = viewAngles(view, aspect), dist = fitDistance(angles, box, target, aspect);
    near(farthest({ ...angles, dist, target }, aspect), 1 / 1.12, 1e-4);
  }
});

test("área estreita vira a placa, para ela ficar maior", () => {
  const side = fitDistance(viewAngles("topo", 1.6), box, target, 0.5), turned = fitDistance(viewAngles("topo", 0.5), box, target, 0.5);
  assert.ok(turned < side * 0.55, `${turned} x ${side}`); // o lado maior passa a usar a altura, que é o dobro da largura
  assert.ok(viewAngles("perspectiva", 1).phi < MAX_POLAR);
});

test("a pose lida da câmera é a que foi posta", () => {
  const pose = { theta: -2.1, phi: 0.7, dist: 190, target: [5, -2, 9] }, back = poseOf(positionOf(pose), pose.target);
  for (const k of ["theta", "phi", "dist"]) near(back[k], pose[k]);
});

test("a transição começa e termina no lugar, e gira pelo lado mais curto", () => {
  const a = { theta: 3, phi: 0.7, dist: 100, target: [0, 0, 0] }, b = { theta: -3, phi: 0.1, dist: 400, target: [10, 0, 0] };
  near(blendPose(a, b, 0).dist, 100);
  near(blendPose(a, b, 1).phi, 0.1);
  near(Math.cos(blendPose(a, b, 1).theta), Math.cos(-3));
  const half = blendPose(a, b, 0.5);
  near(Math.abs(half.theta), Math.PI, 1e-6);
  near(half.dist, 200); // no meio do caminho entre 100 e 400, a cada vez o dobro
});

const setup = (reduced = false) => {
  const model = createBreadboardModel(), light = createHighlight({ reduced: () => reduced }), [band, linked, pointed] = light.group.children;
  return { model, light, band, linked, pointed, show: (id, now) => light.set(id ? model.connected(id) : [], id ? model.hole(id) : null, now) };
};

test("o destaque entra em 120 ms: anel maior no furo apontado, menor nos outros quatro", () => {
  const { light, band, linked, pointed, show, model } = setup();
  assert.equal(light.group.visible, false);
  show("c12_c", 0);
  assert.equal(light.tick(60), true);
  assert.ok(pointed.material.opacity > 0 && pointed.material.opacity < 1);
  assert.equal(light.tick(120), false);
  near(pointed.material.opacity, 1); near(linked.material.opacity, 0.9); near(band.material.opacity, 0.22); near(pointed.scale.x, 1);
  assert.equal(linked.count, 4);
  near(pointed.position.x, model.hole("c12_c").x);
  near(band.scale.z, 4 * 2.54 + 2.1); near(band.scale.x, 2.1);
});

test("a faixa do trilho cobre os 50 furos, com os vãos", () => {
  const { light, band, linked, show } = setup();
  show("top_pos_1", 0);
  light.tick(200);
  near(band.scale.x, 58 * 2.54 + 2.1);
  assert.equal(linked.count, 49);
});

test("no mesmo grupo só o anel maior anda; em outro grupo, entra a partir da metade", () => {
  const { light, pointed, show, model } = setup();
  show("c12_c", 0);
  light.tick(200);
  assert.equal(show("c12_c", 210), false);
  show("c12_e", 210);
  assert.equal(light.tick(210), false);
  near(pointed.material.opacity, 1);
  near(pointed.position.z, model.hole("c12_e").z);
  show("c12_f", 220);
  near(pointed.material.opacity, 0.5); near(pointed.scale.x, 0.9);
  assert.equal(light.tick(300), false);
  near(pointed.material.opacity, 1);
});

test("sair apaga em 90 ms, e voltar no meio da saída reacende", () => {
  const { light, pointed, show } = setup();
  show("c3_a", 0);
  light.tick(200);
  show(null, 200);
  light.tick(245);
  near(pointed.material.opacity, 0.5);
  show("c3_a", 245);
  light.tick(400);
  near(pointed.material.opacity, 1);
  show(null, 400);
  assert.equal(light.tick(490), false);
  assert.equal(light.group.visible, false);
  assert.equal(show(null, 500), false);
});

test("com menos movimento pedido, aparece e some na hora", () => {
  const { light, pointed, show } = setup(true);
  show("c3_a", 0);
  near(pointed.material.opacity, 1);
  assert.equal(light.tick(0), false);
  show(null, 0);
  assert.equal(light.group.visible, false);
});
