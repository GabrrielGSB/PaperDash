// A mesa de trabalho cresce com folga de acordo com o tamanho e a posição das peças e esboços.
// node tests/model3d/mesa-dinamica.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  MIN_TABLE_SIZE,
  BASE_STEP,
  BASE_FAR,
  FRONT_BUTTON_GAP,
  MAX_DIVISIONS,
  chooseGridStep,
  expandBoundsXY,
  computeWorkplane,
} from "../../js/modulos/model3d/cena/tablebuttons.js";

test("cena vazia ou peça pequena mantém o mínimo de 200x200 mm", () => {
  for (const bounds of [null, undefined, { minX: -20, maxX: 20, minY: -15, maxY: 15 }]) {
    const wp = computeWorkplane(bounds);
    assert.equal(wp.size, MIN_TABLE_SIZE);
    assert.equal(wp.halfSize, 100);
    assert.equal(wp.step, BASE_STEP);
    assert.equal(wp.divisions, 20);
    assert.equal(wp.far, BASE_FAR);
    assert.equal(wp.frontEdge, -100);
    assert.equal(wp.buttonY, -100 - FRONT_BUTTON_GAP);
  }
});

test("peça grande nunca cobre a mesa toda e sempre sobra folga confortável", () => {
  for (const half of [75, 100, 180, 350, 900, 2500, 8000]) {
    const wp = computeWorkplane({ minX: -half, maxX: half, minY: -half, maxY: half });
    assert.ok(wp.halfSize >= half * 1.4, `folga de 40% para half=${half}: got ${wp.halfSize}`);
    assert.ok(wp.halfSize - half >= 4 * wp.step, `mínimo de 4 quadrados para half=${half}: got ${wp.halfSize - half} vs ${4 * wp.step}`);
    assert.equal(wp.divisions % 2, 0, `divisões pares para o eixo central ficar na origem: ${wp.divisions}`);
    assert.ok(wp.divisions <= MAX_DIVISIONS, `divisões <= ${MAX_DIVISIONS} para não virar massa fechada: ${wp.divisions}`);
    assert.equal(wp.size, wp.divisions * wp.step);
  }
});

test("passo dos quadradinhos cresce em valores limpos (10, 20, 50, 100, 200...)", () => {
  assert.equal(chooseGridStep(200), 10);
  assert.equal(chooseGridStep(600), 10);
  assert.equal(chooseGridStep(700), 20);
  assert.equal(chooseGridStep(1200), 20);
  assert.equal(chooseGridStep(1500), 50);
  assert.equal(chooseGridStep(3500), 100);
  assert.equal(chooseGridStep(7000), 200);
  assert.equal(chooseGridStep(15000), 500);
});

test("degraus limpos evitam refazer a grade a cada milímetro movido", () => {
  const a = computeWorkplane({ minX: -72, maxX: 72, minY: -30, maxY: 30 });
  const b = computeWorkplane({ minX: -73, maxX: 73, minY: -30, maxY: 30 });
  assert.equal(a.size, b.size);
  assert.equal(a.divisions, b.divisions);
  assert.ok(a.size > MIN_TABLE_SIZE);
});

test("peça fora da origem expande a mesa até cobri-la com folga", () => {
  // Peça pequena de 20x20 deslocada para x = 250, y = -180
  const wp = computeWorkplane({ minX: 240, maxX: 260, minY: -190, maxY: -170 });
  assert.ok(wp.halfSize >= 260 * 1.4, `cobre a peça deslocada com folga: ${wp.halfSize}`);
  assert.ok(wp.halfSize - 260 >= 4 * wp.step);
  assert.equal(wp.buttonY, -(wp.halfSize + FRONT_BUTTON_GAP));
});

test("alcance da câmera (far) cresce em peças muito grandes ou muito altas", () => {
  const normal = computeWorkplane({ minX: -100, maxX: 100, minY: -100, maxY: 100, minZ: 0, maxZ: 100 });
  assert.equal(normal.far, BASE_FAR);

  const wide = computeWorkplane({ minX: -1200, maxX: 1200, minY: -1200, maxY: 1200, minZ: 0, maxZ: 50 });
  assert.ok(wide.far > BASE_FAR);
  assert.ok(wide.far >= wide.size * 6);

  const tall = computeWorkplane({ minX: -20, maxX: 20, minY: -20, maxY: 20, minZ: 0, maxZ: 2000 });
  assert.equal(tall.size, MIN_TABLE_SIZE);
  assert.ok(tall.far >= 2000 * 8);
});

test("valores inválidos ou corrompidos não quebram o cálculo", () => {
  assert.equal(computeWorkplane({ minX: NaN, maxX: 100, minY: 0, maxY: 100 }).size, MIN_TABLE_SIZE);
  assert.equal(computeWorkplane({ minX: -Infinity, maxX: 100, minY: 0, maxY: 100 }).size, MIN_TABLE_SIZE);
  const acc = expandBoundsXY(null, NaN, 10, 0, 10);
  assert.equal(acc, null);
  const valid = expandBoundsXY(acc, -30, 50, -10, 20, 0, 40);
  assert.deepEqual(valid, { minX: -30, maxX: 50, minY: -10, maxY: 20, minZ: 0, maxZ: 40 });
});

test("desfazer e refazer várias vezes volta exatamente ao mesmo tamanho da mesa", () => {
  const states = [
    null,
    { minX: -40, maxX: 40, minY: -40, maxY: 40 },
    { minX: -220, maxX: 220, minY: -150, maxY: 150 },
    { minX: -900, maxX: 900, minY: -400, maxY: 400 },
  ];
  const expected = states.map((s) => computeWorkplane(s));
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < states.length; i++) assert.deepEqual(computeWorkplane(states[i]), expected[i]);
    for (let i = states.length - 1; i >= 0; i--) assert.deepEqual(computeWorkplane(states[i]), expected[i]);
  }
});

test("acumula muitas peças rápido sem perder nenhuma", () => {
  let acc = null;
  for (let i = 0; i < 1000; i++) {
    const x = (i % 50) * 15 - 300;
    const y = Math.floor(i / 50) * 15 - 100;
    acc = expandBoundsXY(acc, x, x + 10, y, y + 10, 0, 20);
  }
  const wp = computeWorkplane(acc);
  assert.ok(wp.halfSize >= Math.max(Math.abs(acc.minX), Math.abs(acc.maxX), Math.abs(acc.minY), Math.abs(acc.maxY)) * 1.4);
  assert.ok(wp.divisions <= MAX_DIVISIONS);
  assert.equal(wp.divisions % 2, 0);
});

test("botões da mesa ficam fixos na posição original mesmo quando a mesa se redimensiona", async () => {
  const store = new Map([
    ["paperdash-model3d-table-buttons", JSON.stringify({ params: { x: 45, y: -80, size: 18 } })],
  ]);
  const prevDoc = globalThis.document;
  const prevLS = globalThis.localStorage;
  const prevPath2D = globalThis.Path2D;
  const noop = () => {};
  const ctx2d = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", lineJoin: "",
    beginPath: noop, roundRect: noop, fill: noop, stroke: noop, arc: noop,
    moveTo: noop, lineTo: noop, closePath: noop, save: noop, restore: noop,
    translate: noop, rotate: noop,
  };
  globalThis.Path2D = class {};
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  try {
    const THREE = await import("../../vendor/three/three.module.js");
    const { createTableButtons } = await import("../../js/modulos/model3d/cena/tablebuttons.js");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const el = { style: {}, addEventListener: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const parts = new THREE.Group();
    let renders = 0;

    const padrao = createTableButtons({ id: "center", scene, camera, el, canvas: el, parts, render: () => renders++, enabled: () => true, onPress: noop });
    const movido = createTableButtons({ id: "params", scene, camera, el, canvas: el, parts, render: () => renders++, enabled: () => true, onPress: noop });

    const beforeRenders = renders;
    assert.equal(padrao.group.children[0].position.y, -112);
    assert.equal(movido.group.children[0].position.y, -80);

    padrao.setTableHalfSize(300);
    movido.setTableHalfSize(300);

    assert.equal(padrao.group.children[0].position.y, -112, "botão padrão permanece fixo na posição original");
    assert.equal(movido.group.children[0].position.y, -80, "botão movido permanece onde foi colocado");
    assert.equal(renders, beforeRenders, "redimensionar a mesa não agenda redesenho extra nos botões");

    padrao.setTableHalfSize(100);
    assert.equal(padrao.group.children[0].position.y, -112);
  } finally {
    globalThis.document = prevDoc;
    globalThis.localStorage = prevLS;
    globalThis.Path2D = prevPath2D;
  }
});
