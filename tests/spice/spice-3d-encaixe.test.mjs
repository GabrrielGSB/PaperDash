// As peças na protoboard: a ponta de cada perna no centro do furo, a forma das pernas e o que é recusado.
// node tests/spice/spice-3d-encaixe.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";
const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
const { createComponent3D } = await import("../../js/componentes/eletronica-3d/index.js");
const { legPath, sweepLead } = await import("../../js/componentes/eletronica-3d/materials.js");
const { fitPart } = await import("../../js/modulos/spice/3d/spice-3d-fit.js");
const { packageOf } = await import("../../js/modulos/spice/3d/spice-3d-packages.js");
const { createBreadboardModel, PITCH } = await import("../../js/modulos/spice/3d/spice-breadboard-model.js");
const board = createBreadboardModel();
const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

// Encaixa nos furos e devolve a peça já no lugar
function mount(comp, ids) {
  const names = packageOf(comp).terminals, holes = Object.fromEntries(names.map((t, i) => [t, typeof ids[i] === "string" ? board.hole(ids[i]) : ids[i]]));
  const fit = fitPart(comp, holes, createComponent3D({ ...comp, package: packageOf(comp).id }).userData.pins);
  if (!fit.ok) return fit;
  const part = createComponent3D({ ...comp, ...fit.build });
  part.position.set(fit.x, 0, fit.z);
  part.rotation.y = fit.turn;
  part.updateMatrixWorld(true);
  return { ...fit, part, holes };
}
const each = (part, use) => { const v = new THREE.Vector3(); part.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) use(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld), m); }); };

// O metal abaixo da placa, junto de cada furo: o meio dele tem de ser o centro do furo, e não pode haver metal fora
function checkTips(m, what) {
  const names = packageOf({ kind: m.part.userData.kind, package: m.part.userData.package })?.terminals || Object.keys(m.holes);
  const boxes = Object.fromEntries(names.map((t) => [t, new THREE.Box2()]));
  each(m.part, (v) => {
    if (v.y > -0.7) return;
    const t = names.find((n) => Math.hypot(v.x - m.holes[n].x, v.z - m.holes[n].z) < 0.7);
    assert.ok(t, `${what}: metal fora dos furos em ${v.x.toFixed(2)}, ${v.z.toFixed(2)}`);
    boxes[t].expandByPoint(new THREE.Vector2(v.x, v.z));
  });
  for (const t of names) {
    const c = boxes[t].getCenter(new THREE.Vector2());
    assert.ok(!boxes[t].isEmpty(), `${what}: o terminal ${t} não chega ao furo`);
    assert.ok(Math.hypot(c.x - m.holes[t].x, c.y - m.holes[t].z) < 0.12, `${what}: o terminal ${t} errou o furo`);
    const pin = m.part.userData.pins.find((p) => p.name === t), at = new THREE.Vector3(pin.x, 0, pin.z).applyMatrix4(m.part.matrixWorld);
    assert.ok(Math.hypot(at.x - m.holes[t].x, at.z - m.holes[t].z) < 0.01, `${what}: userData.pins de ${t}`);
  }
}
const TWO_LEGS = [
  ["resistor", { kind: "resistor" }, 1, 10], ["resistor metálico", { kind: "resistor", package: "axial_metal" }, 1, 10], ["resistor 2 W", { kind: "resistor", package: "axial_power" }, 2, 12],
  ["diodo", { kind: "diode" }, 1, 10], ["1N4148", { kind: "diode", package: "DO-35" }, 1, 10], ["zener", { kind: "zener" }, 1, 10],
  ["indutor", { kind: "inductor", package: "inductor_axial", value: "10u" }, 1, 10], ["indutor grande", { kind: "inductor", package: "inductor_axial", value: "1m" }, 1, 10],
  ["LED", { kind: "led" }, 1, 6], ["cerâmico", { kind: "capacitor", package: "ceramic_disc", value: "100n" }, 1, 6], ["cerâmico menor", { kind: "capacitor", package: "ceramic_disc", value: "22p" }, 1, 6],
  ["tântalo", { kind: "capacitor", package: "tantalum_dip", value: "10u" }, 1, 5], ["eletrolítico", { kind: "capacitor", value: "10u" }, 1, 4], ["eletrolítico médio", { kind: "capacitor", value: "100u" }, 1, 4],
  ["eletrolítico grande", { kind: "capacitor", value: "1000u" }, 2, 5], ["filme", { kind: "capacitor", package: "film_box", value: "470n" }, 2, 4], ["toroide", { kind: "inductor" }, 2, 2]
];

test("duas pernas: as pontas no centro dos furos, em todo vão e em vários ângulos", () => {
  for (const [name, comp, min, max] of TWO_LEGS) {
    // Um ângulo por vão, em rodízio: cobre os quatro em cada peça sem repetir tudo
    for (let span = min, n = 0; span <= max; span += 0.35, n++) {
      const angle = [0, 0.7, Math.PI / 2, 4][n % 4];
      const a = { x: 3, z: -5 }, b = { x: a.x + Math.cos(angle) * span * PITCH, z: a.z + Math.sin(angle) * span * PITCH };
      const m = mount(comp, [a, b]);
      assert.equal(m.ok, true, `${name} em ${span}: ${m.text}`);
      checkTips(m, `${name} em ${span.toFixed(2)} passos`);
    }
    assert.match(mount(comp, [{ x: 0, z: 0 }, { x: (min - 0.3) * PITCH, z: 0 }]).text, /^Perto demais: esta peça precisa de \d+ furos? de distância\.$/, name);
    assert.match(mount(comp, [{ x: 0, z: 0 }, { x: (max + 0.3) * PITCH, z: 0 }]).text, /^Longe demais/, name);
  }
});

test("nenhuma peça encosta na placa, a não ser pelas pernas", () => {
  for (const [name, comp, min, max] of TWO_LEGS) for (const span of [min, (min + max) / 2, max]) {
    const m = mount(comp, [{ x: 0, z: 0 }, { x: span * PITCH, z: 0 }]);
    each(m.part, (v) => { if (v.y < 0) assert.ok(Object.values(m.holes).some((h) => Math.hypot(v.x - h.x, v.z - h.z) < 0.7), `${name} em ${span}: atravessa a placa em ${v.toArray().map((n) => n.toFixed(2))}`); });
  }
});

test("o LED vai do trilho à coluna, com o corpo só um pouco mais alto", () => {
  // A letra K no trilho −, o ânodo na fileira A da coluna mais perto
  const rail = board.hole("top_neg_10"), column = board.holes.filter((h) => h.id.endsWith("_a")).sort((p, q) => Math.hypot(p.x - rail.x, p.z - rail.z) - Math.hypot(q.x - rail.x, q.z - rail.z))[0];
  const m = mount({ kind: "led" }, [column.id, rail.id]);
  checkTips(m, "LED no trilho");
  near(m.build.span, 2.35, 0.01, "vão");
  const top = (part) => { let y = 0; part.updateMatrixWorld(true); each(part, (v) => { y = Math.max(y, v.y); }); return y; };
  near(top(m.part) - top(createComponent3D({ kind: "led" })), 0.2, 0.01, "o quanto subiu");
});

test("a diagonal da perna nunca fica mais deitada que 25 graus", () => {
  const low = (lift, a, h, d) => (Math.atan2(lift - a - h, d) * 180) / Math.PI;
  for (const [name, comp, , max] of TWO_LEGS.filter(([, c]) => ["led", "capacitor"].includes(c.kind))) {
    const m = mount(comp, [{ x: 0, z: 0 }, { x: max * PITCH, z: 0 }]);
    // As pernas abertas são as últimas duas malhas: o trecho entre as dobras dá a inclinação
    const leg = m.part.children.at(-1).geometry.attributes.position, ring = 9, mid = (i) => { const v = new THREE.Vector3(); for (let k = 0; k < 8; k++) v.add(new THREE.Vector3().fromBufferAttribute(leg, i * ring + k)); return v.divideScalar(8); };
    const p = mid(7), q = mid(8), angle = (Math.atan2(p.y - q.y, Math.abs(q.x - p.x)) * 180) / Math.PI;
    assert.ok(angle > 24.9 && angle < 90, `${name}: ${angle}`);
  }
  assert.ok(low(5.36, 1.2, 1.2, 6.35) > 24.9);
});

test("peça axial em pé: o terminal 1 embaixo, primeira faixa embaixo, e o corpo 1,5 mm acima da placa", () => {
  const m = mount({ kind: "resistor", value: "1k" }, ["c10_a", "c11_a"]);
  assert.equal(m.build.standing, true);
  const body = m.part.children[0], box = new THREE.Box3().setFromObject(body.children[0]), c = box.getCenter(new THREE.Vector3());
  near(c.x, board.hole("c10_a").x, 0.01); near(c.z, board.hole("c10_a").z, 0.01); near(box.min.y, 1.5, 0.02);
  // As faixas do 1k são marrom, preto, vermelho e ouro
  const rings = body.children.slice(1, 5).map((r) => new THREE.Box3().setFromObject(r).min.y);
  assert.deepEqual([...rings].sort((a, b) => a - b), rings);
  assert.equal(mount({ kind: "resistor" }, ["c10_a", "c13_a"]).build.standing, undefined);
});

test("no vão de fábrica a peça é a mesma de sempre", () => {
  const same = (comp, extra) => {
    const a = createComponent3D(comp), b = createComponent3D({ ...comp, ...extra }), list = (o) => { const out = []; o.updateMatrixWorld(true); each(o, (v) => out.push(v.x, v.y, v.z)); return out; };
    assert.deepEqual(list(b), list(a), JSON.stringify(comp));
  };
  same({ kind: "led" }, { span: 1 });
  same({ kind: "capacitor", value: "100u" }, { span: 1 });
  same({ kind: "capacitor", value: "1000u" }, { span: 2 });
  same({ kind: "resistor" }, { span: 4 });
  assert.deepEqual(mount({ kind: "bjt_npn" }, ["c5_a", "c6_a", "c7_a"]).build, { package: "TO-92" });
});

test("TO-92 em triângulo, em fileiras diferentes e virado; e cruzado é recusado", () => {
  const q = { kind: "bjt_npn" };
  for (const ids of [["c5_a", "c6_a", "c7_a"], ["c7_a", "c6_a", "c5_a"], ["c5_a", "c6_b", "c7_a"], ["c5_c", "c6_a", "c7_c"], ["c5_a", "c7_a", "c9_a"], ["c5_a", "c5_c", "c5_e"], ["c5_a", "c6_b", "c7_c"]]) {
    const m = mount(q, ids);
    assert.equal(m.ok, true, `${ids}: ${m.text}`);
    checkTips(m, String(ids));
  }
  assert.equal(mount(q, ["c5_a", "c7_a", "c6_a"]).text, "As pernas ficariam cruzadas.");
  assert.equal(mount(q, ["c5_a", "c6_b", "c8_c"]).ok, false, "a 0,74 mm uma da outra, quase se tocam");
  assert.match(mount(q, ["c5_a", "c12_a", "c19_a"]).text, /^Longe demais/);
});

test("pinos duros: só encaixam onde batem", () => {
  const mos = { kind: "mos_n" };
  checkTips(mount(mos, ["c6_a", "c5_a", "c7_a"]), "TO-220"); // D no meio, G e S dos lados
  assert.equal(mount(mos, ["c6_b", "c5_a", "c7_a"]).text, "Esta peça só encaixa em três furos seguidos.");
  const sw = { kind: "sw_man" };
  checkTips(mount(sw, ["c5_e", "c5_f", "c7_e", "c7_f"]), "chave");
  assert.equal(mount(sw, ["c5_e", "c5_g", "c7_e", "c7_g"]).ok, false);
  const chip = { kind: "opamp_ideal" }, at = { 1: "c30_f", 2: "c31_f", 3: "c32_f", 4: "c33_f", 5: "c33_e", 6: "c32_e", 7: "c31_e", 8: "c30_e" }, order = packageOf(chip).terminals;
  const m = mount(chip, order.map((t) => at[t]));
  checkTips(m, "DIP-8");
  near(m.turn, 0, 1e-9, "giro do CI");
  const other = { 1: "c33_e", 2: "c32_e", 3: "c31_e", 4: "c30_e", 5: "c30_f", 6: "c31_f", 7: "c32_f", 8: "c33_f" };
  checkTips(mount(chip, order.map((t) => other[t])), "DIP-8 virado");
  assert.equal(mount({ kind: "vsource", package: "mb102_psu" }, ["top_pos_3", "bot_pos_3", "top_neg_3", "bot_neg_3"]).ok, true);
  assert.equal(fitPart({ kind: "arduino_uno" }, {}).ok, false);
  assert.match(fitPart({ kind: "led" }, { A: { x: 0, z: 0 } }).text, /Falta o furo/);
});

test("as faces das pernas ficam para fora", () => {
  for (const shape of [{ radius: 0.25 }, { width: 0.44, thick: 0.36 }]) {
    const { geometry: g } = sweepLead(legPath({ x: 1, y: 5, z: 0 }, { x: 4, z: 3 }, { bend: 4, h: 1.2, depth: 4 }), shape), p = g.attributes.position, n = g.attributes.normal, at = (from, i) => new THREE.Vector3().fromBufferAttribute(from, g.index.getX(i));
    assert.ok(g.index.count / 3 <= 600);
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(p, i + k)), face = b.sub(a).cross(c.sub(a));
      assert.ok(face.dot(at(n, i)) > 0, `triângulo ${i / 3}`);
    }
  }
});
