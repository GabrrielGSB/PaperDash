// O modelo da protoboard, sem tela: posição dos furos, nós internos, furo mais próximo e furos em uso.
// node tests/spice/spice-3d-breadboard.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createBreadboardModel, PITCH } from "../../js/modulos/spice/3d/spice-breadboard-model.js";

const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
const { createBreadboard3D } = await import("../../js/componentes/eletronica-3d/index.js");

const ids = (list) => list.map((h) => h.id).sort();

test("830 e 400 pontos, com o número certo de nós", () => {
  const big = createBreadboardModel("breadboard_830"), small = createBreadboardModel("breadboard_400");
  assert.equal(big.holes.length, 830);
  assert.equal(small.holes.length, 400);
  // Duas metades por coluna e quatro trilhos
  assert.equal(big.nets.size, 63 * 2 + 4);
  assert.equal(small.nets.size, 30 * 2 + 4);
  assert.equal(new Set(big.holes.map((h) => h.id)).size, 830);
});

test("cada furo está onde o desenho 3D o mostra", () => {
  for (const [kind, cols] of [["breadboard_830", 63], ["breadboard_400", 30]]) {
    const model = createBreadboardModel(kind), drawn = createBreadboard3D({ cols }).userData.holes;
    assert.equal(drawn.length, model.holes.length);
    for (const d of drawn) {
      const h = model.hole(d.id);
      assert.ok(h, `${kind}: falta ${d.id}`);
      assert.ok(Math.hypot(h.x - d.x, h.z - d.z) < 1e-6, `${kind}: ${d.id} fora do lugar`);
      assert.equal(h.net, d.net, `${kind}: nó de ${d.id}`);
    }
  }
});

test("furos ligados: os cinco da coluna, sem atravessar a valeta, ou o trilho inteiro", () => {
  const b = createBreadboardModel();
  assert.deepEqual(ids(b.connected("c12_c")), ["c12_a", "c12_b", "c12_c", "c12_d", "c12_e"]);
  assert.deepEqual(ids(b.connected("c12_f")), ["c12_f", "c12_g", "c12_h", "c12_i", "c12_j"]);
  assert.equal(b.connected("top_pos_3").length, 50);
  assert.ok(b.connected("top_pos_3").every((h) => h.id.startsWith("top_pos_")));
  assert.deepEqual(b.connected("nada"), []);
});

test("trilhos divididos ao meio só na placa de 830", () => {
  const b = createBreadboardModel("breadboard_830", { splitRails: true });
  assert.equal(b.connected("top_neg_25").length, 25);
  assert.ok(!b.connected("top_neg_25").includes(b.hole("top_neg_26")));
  assert.equal(b.nets.size, 63 * 2 + 8);
  assert.equal(createBreadboardModel("breadboard_400", { splitRails: true }).connected("top_neg_25").length, 25);
  assert.equal(createBreadboardModel("breadboard_400", { splitRails: true }).splitRails, false);
});

test("medidas de uma placa de verdade", () => {
  const b = createBreadboardModel();
  // Um DIP de 7,62 mm atravessa a valeta da fileira E para a F
  assert.ok(Math.abs(b.hole("c1_f").z - b.hole("c1_e").z - 7.62) < 1e-9);
  assert.ok(Math.abs(b.hole("c2_a").x - b.hole("c1_a").x - PITCH) < 1e-9);
  assert.ok(b.holes.every((h) => Math.abs(h.x) < b.width / 2 && Math.abs(h.z) < b.depth / 2));
});

test("furo mais próximo de um ponto", () => {
  const b = createBreadboardModel();
  for (const h of b.holes) assert.equal(b.nearest(h.x + 0.9, h.z - 0.8), h);
  assert.equal(b.nearest(0, 0), null, "no meio da valeta não há furo");
  assert.equal(b.nearest(500, 500), null);
  assert.equal(b.nearest(0, 0, 10)?.id.startsWith("c32_"), true);
});

test("furos fora, repetidos e ocupados", () => {
  const b = createBreadboardModel(), taken = new Set(["c5_a"]);
  assert.deepEqual(b.conflicts(["c1_a", "c4_a"], taken), []);
  assert.deepEqual(b.conflicts(["c5_a", null, "c1_a", "c1_a", "c99_a"], taken), [
    { index: 0, id: "c5_a", reason: "ocupado" },
    { index: 1, id: null, reason: "fora" },
    { index: 3, id: "c1_a", reason: "repetido" },
    { index: 4, id: "c99_a", reason: "fora" }
  ]);
});

test("tipo de placa desconhecido abre como 830", () => {
  for (const kind of ["futura", "toString", undefined, null]) assert.equal(createBreadboardModel(kind).holes.length, 830);
});
