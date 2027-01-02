// Esboço visível sobre uma face tem prioridade no destaque e na seleção sobre a face atrás dele.
// node tests/model3d/esboco-sobre-face.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";
import { createHover, pickSketchAt, sketchWinsDepth } from "../../js/modulos/model3d/cena/hover.js";

function makeCamera() {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
  camera.up.set(0, 0, 1);
  camera.position.set(0, 0, 120);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
}

function makeSketch(id, { z = 10, closed = true, visible = true, size = 10 } = {}) {
  const h = size / 2;
  const corners = [
    new THREE.Vector3(-h, -h, 0.1),
    new THREE.Vector3(h, -h, 0.1),
    new THREE.Vector3(h, h, 0.1),
    new THREE.Vector3(-h, h, 0.1),
  ];
  const segments = [
    corners[0], corners[1],
    corners[1], corners[2],
    corners[2], corners[3],
    corners[3], corners[0],
  ];
  const line = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(segments),
    new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
  );
  line.userData.id = id;
  line.position.set(0, 0, z);
  line.visible = visible;

  const shape = new THREE.Shape([
    new THREE.Vector2(-h, -h),
    new THREE.Vector2(h, -h),
    new THREE.Vector2(h, h),
    new THREE.Vector2(-h, h),
  ]);
  const fill = new THREE.Mesh(
    closed ? new THREE.ShapeGeometry([shape]) : new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.1, side: THREE.DoubleSide }),
  );
  fill.position.z = 0.05;
  fill.userData.id = id;

  const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0x38bdf8 }));
  dots.userData.id = id;
  line.add(fill, dots);
  line.updateMatrixWorld(true);
  return line;
}

function makeBoxMesh(id, size = 40) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, 20), new THREE.MeshBasicMaterial());
  mesh.userData.id = id;
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial()));
  mesh.updateMatrixWorld(true);
  return mesh;
}

function screenOf(camera, rect, point) {
  const s = point.clone().project(camera);
  return {
    clientX: rect.left + ((s.x + 1) / 2) * rect.width,
    clientY: rect.top + ((1 - s.y) / 2) * rect.height,
  };
}

test("sketchWinsDepth aceita folga pequena na mesma face e rejeita esboço atrás da peça", () => {
  assert.equal(sketchWinsDepth(100, Infinity), true);
  assert.equal(sketchWinsDepth(99.9, 100), true);
  assert.equal(sketchWinsDepth(100.4, 100), true, "pequena folga em ângulo raso vence a face");
  assert.equal(sketchWinsDepth(120, 100), false, "esboço na face oposta não atravessa o sólido");
  assert.equal(sketchWinsDepth(NaN, 100), false);
});

test("pickSketchAt encontra área fechada, borda aberta e ignora esboço oculto ou atrás da peça", () => {
  const camera = makeCamera();
  const rect = { left: 0, top: 0, width: 400, height: 400 };
  const ray = new THREE.Raycaster();
  const aim = (pt) => {
    const e = screenOf(camera, rect, pt);
    ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    return e;
  };

  // Esboço fechado na face frontal (z = 10; distância da câmera = 110)
  const fechado = makeSketch("sk-fechado", { z: 10, closed: true, size: 12 });
  const centro = aim(new THREE.Vector3(0, 0, 10));
  const hitCentro = pickSketchAt({ sketches: [fechado], ray, camera, rect, ...centro, solidDist: 110 });
  assert.equal(hitCentro?.id, "sk-fechado");
  assert.equal(hitCentro?.kind, "fill");

  // Esboço aberto (só linhas, sem preenchimento) detectado na borda
  const aberto = makeSketch("sk-aberto", { z: 10, closed: false, size: 12 });
  const borda = aim(new THREE.Vector3(6, 0, 10));
  const hitBorda = pickSketchAt({ sketches: [aberto], ray, camera, rect, ...borda, solidDist: 110 });
  assert.equal(hitBorda?.id, "sk-aberto");
  assert.equal(hitBorda?.kind, "line");

  // Esboço oculto não é detectado
  fechado.visible = false;
  assert.equal(pickSketchAt({ sketches: [fechado], ray, camera, rect, ...centro, solidDist: 110 }), null);

  // Esboço na face traseira (z = -10; distância = 130 > solidDist 110) não atravessa a peça
  const atras = makeSketch("sk-atras", { z: -10, closed: true, size: 12 });
  assert.equal(pickSketchAt({ sketches: [atras], ray, camera, rect, ...centro, solidDist: 110 }), null);
});

test("createHover prioriza o esboço sobre a face, libera a face ao sair ou ocultar e respeita modo de ferramenta", () => {
  const prevDoc = globalThis.document;
  const prevDpr = globalThis.window;
  const noop = () => {};
  const ctx2d = { fillStyle: "", beginPath: noop, arc: noop, fill: noop };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  globalThis.window = { devicePixelRatio: 1 };
  try {
    const scene = new THREE.Scene();
    const camera = makeCamera();
    const rect = { left: 0, top: 0, width: 400, height: 400 };
    const listeners = {};
    const canvas = {
      clientHeight: 400,
      getBoundingClientRect: () => rect,
      addEventListener: (type, fn) => { listeners[type] = fn; },
    };
    const parts = new THREE.Group();
    const box = makeBoxMesh("cubo", 40);
    parts.add(box);
    scene.add(parts);

    const sketch = makeSketch("esboco-1", { z: 10, closed: true, size: 12 });
    const sketches = new Map([["esboco-1", sketch]]);
    scene.add(sketch);

    const ray = new THREE.Raycaster();
    let renders = 0;
    const hover = createHover({ scene, camera, canvas, parts, sketches, ray, render: () => renders++, busy: () => false });

    const sobreEsboco = { ...screenOf(camera, rect, new THREE.Vector3(0, 0, 10)), pointerType: "mouse", buttons: 0 };
    const foraEsboco = { ...screenOf(camera, rect, new THREE.Vector3(16, 0, 10)), pointerType: "mouse", buttons: 0 };

    // Sobre o esboço: esboço vence e face não é escolhida
    assert.equal(hover.sketchAt(sobreEsboco)?.id, "esboco-1");
    assert.equal(hover.pickAt(sobreEsboco), null, "face atrás do esboço não é devolvida por pickAt");
    listeners.pointermove(sobreEsboco);
    assert.ok(renders > 0, "destaque do esboço dispara redesenho");

    // Fora do esboço, ainda sobre a face: face volta a ser escolhida
    assert.equal(hover.sketchAt(foraEsboco), null);
    assert.equal(hover.pickAt(foraEsboco)?.id, "cubo");

    // Esboço oculto: no mesmo ponto central, face volta a ficar acessível
    sketch.visible = false;
    assert.equal(hover.sketchAt(sobreEsboco), null);
    assert.equal(hover.pickAt(sobreEsboco)?.id, "cubo");

    // Esboço visível novamente, mas ferramenta de face ativa: face fica acessível
    sketch.visible = true;
    hover.setMode({});
    assert.equal(hover.sketchAt(sobreEsboco), null);
    assert.equal(hover.pickAt(sobreEsboco)?.id, "cubo");

    // Saindo do modo de ferramenta: esboço volta a ter prioridade
    hover.setMode(null);
    assert.equal(hover.sketchAt(sobreEsboco)?.id, "esboco-1");
    assert.equal(hover.pickAt(sobreEsboco), null);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevDpr;
  }
});
