// A gaveta, os fios e a bateria da bancada 3D, sem tela; e a bancada guardada nos arquivos do SPICE.
// node tests/spice/spice-3d-gaveta.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) };
const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
const Models = globalThis.SpiceModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js");
const { createComponent3D } = await import("../../js/componentes/eletronica-3d/index.js");
const L = await import("../../js/modulos/spice/3d/spice-3d-layout.js");
const { createSceneStore } = await import("../../js/modulos/spice/3d/spice-3d-scene.js");
const { createBreadboardModel } = await import("../../js/modulos/spice/3d/spice-breadboard-model.js");
const { generateFrom3D } = await import("../../js/modulos/spice/3d/spice-netlist-3d.js");
const { packageOf } = await import("../../js/modulos/spice/3d/spice-3d-packages.js");
const { hasSoftLegs } = await import("../../js/modulos/spice/3d/spice-3d-fit.js");

const pinsOf = (c) => createComponent3D({ ...L.drawingOf(c), span: undefined }).userData.pins, board = createBreadboardModel();
const open = () => createSceneStore(null, { pinsOf });

test("toda peça da gaveta tem lugar na placa, desenho e linha na netlist com um modelo que existe", () => {
  for (const { name, comp } of L.CATALOG) {
    const store = open();
    const where = store.board.holes.find((h) => store.propose(comp, h.id).ok);
    assert.ok(where, `${name}: não coube em lugar nenhum`);
    const { id } = store.add(comp, where.id);
    assert.ok(createComponent3D(L.drawingOf(store.part(id))).children.length, name);
    const gen = generateFrom3D(store.scene);
    assert.ok(!gen.erc.some((e) => e.code === "UNKNOWN_3D" || e.code === "UNKNOWN_KIND"), name);
    const line = gen.netlist.split("\n").find((l) => l.startsWith(id) || l.startsWith(`R${id}`));
    assert.ok(line, `${name}: sem linha na netlist`);
    if (comp.model) assert.ok(gen.netlist.includes(`.model ${comp.model} `) || Models.findModelCodeByName(comp.model), `${name}: modelo ${comp.model}`);
  }
});

test("busca: sem acento, por apelido e por categoria", () => {
  const names = (t) => L.searchCatalog(t).map((i) => i.name);
  assert.equal(names("").length, L.CATALOG.length);
  assert.deepEqual(names("BOTAO"), ["Botão"]);
  assert.deepEqual(names("741"), ["Amplificador operacional"]);
  assert.deepEqual(names("res 2 w"), ["Resistor 2 W"]);
  assert.ok(names("fontes").length === 2 && names("transistor").length === 4 && names("xyz").length === 0);
});

test("cor do jumper: + vermelho, − preto e um rodízio sem repetir o vizinho", () => {
  assert.equal(L.jumperColor("c1_a", "top_pos_3"), "#dc2626");
  assert.equal(L.jumperColor("bot_neg_3", "c1_a"), "#1f2937");
  assert.equal(L.jumperColor("top_neg_3", "top_pos_3"), "#dc2626");
  const store = open(), colors = [];
  for (let i = 1; i < 8; i++) { const { id } = store.addJumper(`c${i}_a`, `c${i + 20}_b`); colors.push(store.jumper(id).color); }
  assert.equal(new Set(colors.slice(0, 6)).size, 6);
  assert.equal(colors[6], colors[0]);
});

test("forma do jumper: rente em linha e perto; arco quando há algo no caminho, e a escolha da pessoa fica", () => {
  const forms = (jumpers, components = []) => Object.fromEntries(L.jumperForms({ components, jumpers: jumpers.map(([from, to, variant], i) => ({ id: `J${i}`, from, to, variant })) }, board));
  assert.deepEqual(forms([["c5_a", "c9_a"], ["c5_b", "c5_e"], ["c1_c", "c12_c"], ["c20_a", "c22_b"], ["top_pos_4", "c5_a"]]), { J0: "flat", J1: "flat", J2: "arch", J3: "arch", J4: "arch" });
  assert.equal(forms([["c5_e", "c5_f"]]).J0, "flat", "por cima da valeta");
  assert.equal(forms([["c5_c", "c12_c"]], [{ id: "R1", kind: "resistor", pinHoles: { 1: "c7_c", 2: "c11_c" } }]).J0, "arch");
  assert.equal(forms([["c5_c", "c12_c"]], [{ id: "R1", kind: "resistor", pinHoles: { 1: "c7_e", 2: "c11_e" } }]).J0, "flat");
  assert.deepEqual(forms([["c5_c", "c12_c"], ["c8_a", "c8_e"]]), { J0: "flat", J1: "arch" }, "dois rentes não se cruzam");
  assert.deepEqual(forms([["c5_c", "c7_c", "arch"], ["c20_a", "c22_b", "flat"]]), { J0: "arch", J1: "flat" });
});

test("baterias: cada uma na sua vaga, fora da placa, com o fio do clipe até o furo", () => {
  const store = open(), bat = { kind: "vsource", package: "battery_9v", value: "DC 9" }, spots = [];
  for (let i = 0; i < 4; i++) { const { id } = store.add(bat, "c1_a"); spots.push(L.batteryPose(store.part(id), board)); }
  assert.deepEqual(spots.map((s) => [Math.sign(s.x), Math.round(s.z)]), [[-1, -14], [-1, 18], [1, -14], [1, 18]]);
  assert.ok(Math.abs(spots[0].x + 134.3) < 0.01);
  store.remove("V2");
  assert.equal(store.part(store.add(bat, "c1_a").id).slot, 1, "a vaga que ficou livre");
  const v = store.part("V1"), hole = store.board.hole(v.pinHoles["+"]), wire = L.batteryWire(v, board, "+", hole);
  assert.deepEqual(wire.at(-1), [hole.x, 3, hole.z]);
  // Enquanto está sobre a placa, o fio passa por cima dela
  for (const [x, y] of wire) if (Math.abs(x) < board.width / 2 - 0.01) assert.ok(y >= 3, `${x}, ${y}`);
  // De cada lado, os dois fios saem do clipe sem trocar de lugar: a peça gira, e eles com ela
  for (const id of ["V1", "V3"]) {
    const c = store.part(id), pose = L.batteryPose(c, board), body = createComponent3D(L.drawingOf(c)), exit = L.batteryExit(c, board, "+");
    const x = -1.3, z = -29.8, at = { x: pose.x + x * Math.cos(pose.turn) + z * Math.sin(pose.turn), z: pose.z - x * Math.sin(pose.turn) + z * Math.cos(pose.turn) };
    assert.ok(Math.hypot(at.x - exit.x, at.z - exit.z) < 1e-6, id);
    // As quatro últimas malhas são os fios e as pontas de fábrica, que a bancada troca pelos dela
    assert.deepEqual(body.children.slice(-4).map((m) => m.geometry.type), ["TubeGeometry", "TubeGeometry", "CylinderGeometry", "CylinderGeometry"]);
  }
});

test("bateria: o fio tem alcance, e o corpo não entra embaixo da placa", () => {
  const store = open();
  store.add({ kind: "vsource", package: "battery_9v", value: "DC 9" }, "c1_a");
  assert.ok(store.moveLeg("V1", "+", "c20_a").ok);
  assert.match(store.moveLeg("V1", "+", "c63_a").text, /não chega até aqui/);
  for (const x of [-200, -10, 0, 10, 200]) assert.ok(Math.abs(L.batterySpot({ x, z: 0 }, board).x) - 29.8 > board.width / 2);
  assert.ok(store.setProps("V1", { at: L.batterySpot({ x: -150, z: 40 }, board) }).ok);
  assert.equal(L.batteryPose(store.part("V1"), board).z, 40);
});

test("inverter troca os terminais; e só dobra a perna de quem tem perna mole", () => {
  const store = open();
  store.add({ kind: "led" }, "c5_a");
  assert.ok(store.flip("D1").ok);
  assert.deepEqual(store.part("D1").pinHoles, { A: "c6_a", K: "c5_a" });
  store.add({ kind: "bjt_npn" }, "c20_a");
  assert.equal(store.canFlip("Q1"), false);
  assert.equal(store.flip("Q1").ok, false);
  const soft = Object.fromEntries(L.CATALOG.map(({ name, comp }) => [name, hasSoftLegs(comp)]));
  for (const name of ["LED", "Resistor", "Transistor NPN", "Bateria 9 V", "Capacitor de filme"]) assert.equal(soft[name], true, name);
  for (const name of ["MOSFET N", "Botão", "Amplificador operacional", "Fonte MB102", "Indutor toroidal"]) assert.equal(soft[name], false, name);
  assert.ok(L.CATALOG.every(({ comp }) => packageOf(comp)));
});

test("fio entre furos já ligados pela placa: pode, com aviso", () => {
  const store = open();
  assert.equal(store.proposeJumper(null, "to", "c5_d", "c5_a").joined, true);
  assert.equal(store.proposeJumper(null, "to", "c6_d", "c5_a").joined, false);
  assert.equal(store.proposeJumper(null, "to", "c5_a", "c5_a").ok, false);
});

test("simulação salva nos Arquivos leva a bancada, e salvar por cima sem ela a tira", () => {
  globalThis.SpiceTemplates = { getAll: () => [], getById: () => null };
  const Files = require("../../js/modulos/spice/exemplos/spice-examples-explorer.js"), store = open();
  store.add({ kind: "led" }, "c5_a");
  const empty = { components: [], wires: [] };
  Files.saveExampleToRoot({ name: "Com bancada", schematic: empty, scene3d: store.scene, view: "3d" });
  const read = () => Files.loadFS().files.find((f) => f.name === "Com bancada");
  assert.equal(read().view, "3d");
  assert.deepEqual(read().scene3d.components[0].pinHoles, { A: "c5_a", K: "c6_a" });
  Files.saveExampleToRoot({ name: "Com bancada", schematic: empty });
  assert.ok(!("scene3d" in read()) && !("view" in read()));
});

test("série E12: um passo, o vizinho de quem está fora dela, a década e os limites", async () => {
  const { nextValue, spiceValue, shownValue, shortValue } = await import("../../js/modulos/spice/3d/spice-3d-values.js"), near = (a, b) => assert.ok(Math.abs(a - b) < b * 1e-6, `${a} x ${b}`);
  near(nextValue("resistor", "axial_carbon", 470, 1), 560);
  near(nextValue("resistor", "axial_carbon", 470, -1), 390);
  near(nextValue("resistor", "axial_carbon", 820, 1), 1000);
  near(nextValue("resistor", "axial_carbon", 1000, -1), 820);
  near(nextValue("resistor", "axial_carbon", 500, 1), 560);
  near(nextValue("resistor", "axial_carbon", 500, -1), 470);
  near(nextValue("resistor", "axial_carbon", 4700, 1, true), 47000);
  near(nextValue("capacitor", "ceramic_disc", 100e-9, -1), 82e-9);
  assert.equal(nextValue("resistor", "axial_carbon", 10e6, 1), null);
  assert.equal(nextValue("capacitor", "ceramic_disc", 1e-12, -1), null);
  assert.equal(nextValue("vsource", "battery_9v", 9, 1), null);
  let v = 1, n = 0;
  while ((v = nextValue("resistor", "", v, 1))) n++;
  assert.equal(n, 84, "sete décadas de doze");
  for (const x of [1, 4.7, 470, 4700, 1e4, 10e6, 100e-9, 2.2e-9, 1e-6, 22e-12]) near(SpiceUtils.parseSpiceNumber(spiceValue(x)), x);
  assert.deepEqual([shownValue(4700, "resistor"), shownValue(100e-9, "capacitor"), shortValue(4700), shortValue(470), shortValue(2.2e-9), shortValue(4.7)], ["4,7 kΩ", "100 nF", "4k7", "470", "2n2", "4R7"]);
});

test("girar a roda é um passo só de desfazer", () => {
  const store = open();
  store.add({ kind: "resistor", value: "470" }, "c5_a");
  for (const value of ["560", "680", "820"]) store.setProps("R1", { value }, "roda");
  store.undo();
  assert.equal(store.part("R1").value, "470");
  store.setProps("R1", { value: "1k" }, "roda 1");
  store.setProps("R1", { value: "2k" }, "roda 2"); // outro menu, outro passo
  store.undo();
  assert.equal(store.part("R1").value, "1k");
});

test("cada cor de LED tem a tensão dela, e o modelo escolhido pela pessoa fica", async () => {
  const { ledModel } = await import("../../js/modulos/spice/3d/spice-3d-values.js"), of = (color, model) => ledModel({ color, model });
  assert.deepEqual(["#ef4444", "#eab308", "#22c55e", "#3b82f6", "#ffffff", "#a855f7", undefined].map((c) => of(c)), ["LED_GEN", "LED_AMARELO", "LED_VERDE", "LED_AZUL_BRANCO", "LED_AZUL_BRANCO", "LED_AZUL_BRANCO", "LED_GEN"]);
  assert.equal(of("#3b82f6", "MEU"), "MEU");
  const drop = (name) => { const [, is, n] = new RegExp(`\\.model ${name} D\\(IS=(\\S+) N=(\\S+) RS=5`).exec(generateFrom3D({ components: [{ id: "D1", kind: "led", color: { LED_AMARELO: "#eab308", LED_VERDE: "#22c55e", LED_AZUL_BRANCO: "#3b82f6" }[name], pinHoles: { A: "c1_a", K: "c2_a" } }] }).netlist); return n * 0.02585 * Math.log(0.02 / is) + 0.1; };
  for (const [name, volts] of [["LED_AMARELO", 2.05], ["LED_VERDE", 2.15], ["LED_AZUL_BRANCO", 3.1]]) assert.ok(Math.abs(drop(name) - volts) < 0.03, `${name}: ${drop(name)}`);
});

test("arcos que se cruzam: o mais novo passa por cima, até 6 mm", () => {
  const jumpers = [["c5_a", "c15_e"], ["c5_e", "c15_a"], ["c20_a", "c30_c"], ["c10_a", "c10_j"]].map(([from, to], i) => ({ id: `J${i}`, from, to, variant: "arch" })), scene = { components: [], jumpers };
  assert.deepEqual([...L.archLifts(scene, board, L.jumperForms(scene, board)).values()], [0, 1.5, 0, 3]);
});
