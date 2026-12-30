// A edição da bancada 3D, sem tela, e o caminho dela até o arquivo: montar, mover, desfazer, salvar e abrir igual.
// node tests/spice/spice-3d-edicao.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const IO = require("../../js/modulos/spice/spice-json-io.js");
const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
const { createComponent3D } = await import("../../js/componentes/eletronica-3d/index.js");
const { createSceneStore, emptyScene } = await import("../../js/modulos/spice/3d/spice-3d-scene.js");
const { packageOf } = await import("../../js/modulos/spice/3d/spice-3d-packages.js");
const { generateFrom3D } = await import("../../js/modulos/spice/3d/spice-netlist-3d.js");

const pinsOf = (c) => createComponent3D({ ...c, package: packageOf(c).id, span: undefined }).userData.pins;
const open = (scene) => { const seen = [], store = createSceneStore(scene, { pinsOf, onChange: (w) => seen.push(w) }); return { store, seen }; };

// O circuito de quem começa: bateria, resistor e LED
function mounted() {
  const { store, seen } = open();
  assert.ok(store.add({ kind: "vsource", value: "DC 9" }, "c30_c").ok);
  assert.ok(store.addJumper("top_pos_5", "c10_a", { color: "#ef4444" }).ok);
  assert.ok(store.add({ kind: "resistor", value: "470" }, "c10_c").ok);
  assert.ok(store.add({ kind: "led", color: "#22c55e" }, "c14_d").ok);
  assert.ok(store.addJumper("c15_a", "top_neg_9", { color: "#1e293b" }).ok);
  return { store, seen };
}

test("montar: nomes, furos e circuito que simula sem avisos além do terra", () => {
  const { store, seen } = mounted(), { components, jumpers } = store.scene;
  assert.deepEqual(components.map((c) => c.id), ["V1", "R1", "D1"]);
  assert.deepEqual(components[0].pinHoles, { "+": "top_pos_1", "-": "top_neg_1" }, "a bateria vai aos trilhos");
  assert.deepEqual(components[1].pinHoles, { 1: "c10_c", 2: "c14_c" });
  assert.deepEqual(components[2].pinHoles, { A: "c14_d", K: "c15_d" });
  assert.deepEqual(jumpers.map((j) => j.id), ["J1", "J2"]);
  assert.deepEqual(seen.at(1), { parts: ["J1"] });
  const gen = generateFrom3D(store.scene);
  assert.deepEqual(gen.erc.map((e) => e.code), ["GROUND_ASSUMED"]);
  assert.match(gen.netlist, /^\.tran .* uic$/m, "começa em tempo real");
});

test("furo ocupado, fora da placa e peça desconhecida: diz o motivo e não muda nada", () => {
  const { store, seen } = mounted(), before = JSON.stringify(store.scene), count = seen.length;
  assert.equal(store.add({ kind: "resistor" }, "c10_c").text, "Este furo já está ocupado.");
  assert.equal(store.add({ kind: "resistor" }, "c62_c").text, "Fora da placa.");
  assert.equal(store.add({ kind: "arduino_uno" }, "c1_a").ok, false);
  assert.equal(store.addJumper("c40_a", "c40_a").text, "Dois terminais no mesmo furo.");
  assert.equal(store.addJumper("c40_a", "c10_a").text, "Este furo já está ocupado.");
  assert.equal(JSON.stringify(store.scene), before);
  assert.equal(seen.length, count);
});

test("mover leva a peça inteira; esticar, só uma perna", () => {
  const { store } = mounted();
  assert.ok(store.move("R1", "1", "c20_b").ok);
  assert.deepEqual(store.part("R1").pinHoles, { 1: "c20_b", 2: "c24_b" });
  assert.ok(store.moveLeg("R1", "2", "c29_e").ok);
  assert.deepEqual(store.part("R1").pinHoles, { 1: "c20_b", 2: "c29_e" });
  assert.match(store.moveLeg("R1", "2", "c60_e").text, /^Longe demais/);
  assert.match(store.moveLeg("D1", "K", "c30_d").text, /^Longe demais/);
  assert.equal(store.moveLeg("D1", "K", "top_neg_12").ok, true, "o LED alcança o trilho");
  assert.equal(store.move("R1", "1", "c20_b").same, true, "mesmo lugar: nem conta como passo");
});

test("girar: um quarto de volta, e pula o que não cabe", () => {
  const { store } = open();
  store.add({ kind: "resistor" }, "c10_e");
  assert.ok(store.rotate("R1").ok);
  assert.deepEqual(store.part("R1").pinHoles, { 1: "c10_e", 2: "c10_a" });
  // Da fileira A, para cima sairia da placa: vai direto para o outro lado
  store.add({ kind: "resistor" }, "c20_a");
  assert.ok(store.rotate("R2").ok);
  assert.deepEqual(store.part("R2").pinHoles, { 1: "c20_a", 2: "c16_a" });
  store.add({ kind: "vsource" }, "c1_a");
  assert.equal(store.rotate("V1").ok, false);
  // Um CI virado continua atravessado na valeta
  const chip = open().store;
  assert.ok(chip.add({ kind: "opamp_ideal" }, "c30_f").ok);
  const was = { ...chip.part("X1").pinHoles };
  assert.ok(chip.move("X1", "1", "c40_f").ok);
  assert.notDeepEqual(chip.part("X1").pinHoles, was);
  assert.equal(chip.move("X1", "1", "c40_g").ok, false, "fora da valeta os pinos não batem");
});

test("desfazer e refazer voltam exatamente ao que era, e um passo novo apaga o refazer", () => {
  const { store } = mounted(), full = JSON.stringify(store.scene);
  store.remove(["R1", "J1", "não existe"]);
  assert.equal(store.scene.components.length, 2);
  assert.equal(store.scene.jumpers.length, 1);
  store.undo();
  assert.equal(JSON.stringify(store.scene), full);
  while (store.undo());
  assert.deepEqual(store.scene, emptyScene());
  while (store.redo());
  assert.deepEqual(store.scene.components.map((c) => c.id), ["V1", "D1"]);
  store.undo();
  store.setProps("R1", { value: "1k" });
  assert.equal(store.canRedo, false);
  assert.equal(store.remove("não existe"), false);
});

test("o que foi guardado para desfazer não muda junto com a peça", () => {
  const { store } = mounted();
  store.setProps("D1", { color: "#ffffff" });
  store.moveJumper("J1", "to", "c11_a");
  store.undo();
  assert.equal(store.jumper("J1").to, "c10_a");
  store.undo();
  assert.equal(store.part("D1").color, "#22c55e");
});

test("valor que muda o corpo é conferido: o eletrolítico grande não cabe em furos vizinhos", () => {
  const { store } = open();
  assert.ok(store.add({ kind: "capacitor", value: "10u" }, "c5_a").ok);
  assert.match(store.setProps("C1", { value: "1000u" }).text, /^Perto demais/);
  assert.equal(store.part("C1").value, "10u");
  assert.ok(store.setProps("C1", { value: "22u" }).ok);
});

test("trocar de placa: só quando tudo o que está montado cabe nela", () => {
  const { store } = mounted();
  assert.ok(store.setBoard({ splitRails: true }).ok);
  assert.equal(store.board.nets.size, 63 * 2 + 8);
  assert.ok(store.setBoard({ kind: "breadboard_400" }).ok);
  assert.equal(store.board.cols, 30);
  store.undo();
  assert.equal(store.board.cols, 63);
  store.add({ kind: "resistor" }, "c40_h");
  assert.match(store.setBoard({ kind: "breadboard_400" }).text, /tire antes R2/);
});

test("salvar e abrir: a bancada volta igual, com a vista 3D", () => {
  const { store } = mounted();
  store.setCamera({ theta: 0.3, phi: 0.7, dist: 200, target: [0, -2, 0] });
  const saved = { circuit_id: "circ_x", title: "LED", schematic: { components: [], wires: [] }, netlist: "", view: "3d", scene3d: store.scene };
  const { ok, circuit, errors, warnings } = IO.validateAndNormalizeCircuitJson(JSON.stringify(IO.exportCircuitJson(saved)));
  assert.deepEqual([ok, errors, warnings], [true, [], []]);
  assert.equal(circuit.view, "3d");
  assert.deepEqual(circuit.scene3d, JSON.parse(JSON.stringify(store.scene)));
  assert.equal(generateFrom3D(open(circuit.scene3d).store.scene).netlist, generateFrom3D(store.scene).netlist);
});

test("circuito 2D antigo entra e sai como antes, sem os campos da bancada", () => {
  const old = { circuit_id: "circ_a", title: "Antigo", mode: "schematic", components: [{ id: "R1", kind: "resistor", x: 0, y: 0, rot: 0, value: "1k" }], wires: [], netlist: "* x\nR1 a 0 1k\n.end" };
  const { circuit } = IO.validateAndNormalizeCircuitJson(old), out = IO.exportCircuitJson(circuit);
  for (const o of [circuit, out]) { assert.equal(o.mode, "schematic"); assert.ok(!("scene3d" in o) && !("view" in o)); }
  assert.equal(IO.validateAndNormalizeCircuitJson({ title: "vazio" }).ok, false);
  assert.ok(!("view" in IO.validateAndNormalizeCircuitJson({ ...old, view: "3d" }).circuit), "3D sem bancada abre no 2D");
});

test("arquivo de fora com a bancada estragada: fica o que presta, com aviso", () => {
  const { ok, circuit, warnings } = IO.validateAndNormalizeCircuitJson({ title: "x", view: "3d", scene3d: { board: { kind: 7 }, components: [null, { id: "R1", kind: "resistor", pinHoles: { 1: "c1_a", 2: 5 } }, { kind: "led", pinHoles: "x" }, { id: "R1", kind: "resistor" }, { id: "Z" }], jumpers: [{ from: "c1_b", to: "c2_b" }, { from: "c1_b" }, "x"] } });
  assert.equal(ok, true);
  assert.equal(circuit.scene3d.board.kind, "breadboard_830");
  assert.deepEqual(circuit.scene3d.components.map((c) => [c.id, c.pinHoles]), [["R1", { 1: "c1_a" }], ["U1", {}], ["U2", {}]]);
  assert.equal(circuit.scene3d.jumpers.length, 1);
  assert.match(warnings.join(), /4 itens incompletos/);
  assert.ok(generateFrom3D(circuit.scene3d).erc.length > 0, "e a netlist avisa em vez de quebrar");
  for (const bad of [null, [], "x", 3, {}]) assert.equal(IO.normalizeScene3d(bad), null);
});
