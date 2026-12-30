// Da protoboard para a netlist: os circuitos montados simulam no ngspice de verdade, e os erros de montagem são avisados.
// node tests/spice/spice-3d-netlist.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const { generateFrom3D, holeName } = await import("../../js/modulos/spice/3d/spice-netlist-3d.js");
const { packageOf, listPackages } = await import("../../js/modulos/spice/3d/spice-3d-packages.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");

// Simula e devolve a última tensão de um furo (e a lista inteira, com o tempo)
async function run(scene, directives = [".op"]) {
  const gen = generateFrom3D(scene, { title: "t", directives });
  assert.deepEqual(gen.errors, []);
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(gen.netlist);
  const { data } = await sim.runSim();
  const series = (name) => data.find((d) => d.name.toLowerCase() === name)?.values;
  const volts = (hole) => { const net = gen.holeNets[hole]; return net === "0" ? [0] : series(`v(${net.toLowerCase()})`); };
  return { gen, time: series("time"), volts, at: (hole) => volts(hole).at(-1) };
}
const near = (got, want, tol, what = "") => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, esperado ${want}`);
const codes = (gen) => gen.erc.map((e) => e.code).sort();
const battery = (value = "DC 9", more = {}) => ({ id: "V1", kind: "vsource", value, pinHoles: { "+": "top_pos_1", "-": "top_neg_1" }, ...more });
const wire = (id, from, to) => ({ id, from, to });
const resistor = (id, value, a, b) => ({ id, kind: "resistor", value, pinHoles: { 1: a, 2: b } });
// Fonte nos trilhos de cima, levada à coluna 5; o negativo, à coluna 20
const powered = (components, jumpers = [], value) => ({ board: { kind: "breadboard_830" }, components: [battery(value), ...components], jumpers: [wire("J1", "top_pos_5", "c5_a"), wire("J2", "top_neg_5", "c20_a"), ...jumpers] });

test("divisor de tensão: 9 V com 1k e 2k dá 6 V no meio", async () => {
  const r = await run(powered([resistor("R1", "1k", "c5_c", "c10_c"), resistor("R2", "2k", "c10_d", "c20_d")]));
  near(r.at("c10_a"), 6, 1e-3, "meio");
  near(r.at("top_pos_50"), 9, 1e-6, "o trilho inteiro");
  assert.equal(r.gen.holeNets.c20_e, "0");
  assert.equal(r.gen.holeNets.c10_f, undefined, "a valeta separa as duas metades");
  assert.deepEqual(codes(r.gen), ["GROUND_ASSUMED"]);
});

test("filtro RC: em uma constante de tempo, 63,2% da tensão", async () => {
  const cap = { id: "C1", kind: "capacitor", value: "1u", ic: "0", pinHoles: { 1: "c10_d", 2: "c11_d" } };
  const r = await run(powered([resistor("R1", "1k", "c5_c", "c10_c"), cap], [wire("J3", "c11_a", "c20_b")], "DC 5"), [".tran 10u 1m uic"]);
  near(r.time.at(-1), 1e-3, 1e-6, "tempo");
  near(r.at("c10_a"), 5 * (1 - Math.exp(-1)), 0.02, "tensão no capacitor");
});

test("LED com resistor: a corrente é a da queda no resistor, e invertido não acende", async () => {
  const led = (a, k) => ({ id: "D1", kind: "led", color: "#ef4444", pinHoles: { A: a, K: k } });
  const mount = (d) => powered([resistor("R1", "330", "c5_c", "c10_c"), d], [wire("J3", "c11_a", "c20_b")], "DC 5");
  const on = await run(mount(led("c10_d", "c11_d"))), drop = on.at("c10_a");
  assert.ok(drop > 1.5 && drop < 2.2, `queda no LED: ${drop}`);
  const amps = (5 - drop) / 330;
  assert.ok(amps > 0.008 && amps < 0.011, `corrente: ${amps}`);
  near((await run(mount(led("c11_d", "c10_d")))).at("c10_a"), 5, 0.01, "invertido");
});

test("chave táctil: solta não passa; apertada, passa; e os terminais frente a frente são um só", async () => {
  const sw = (closed) => powered([
    { id: "SW1", kind: "sw_man", closed, pinHoles: { "1a": "c5_e", "1b": "c5_f", "2a": "c7_e", "2b": "c7_f" } },
    resistor("R1", "1k", "c7_g", "c20_g")
  ], [wire("J3", "c20_f", "c20_b")]);
  near((await run(sw(false))).at("c7_g"), 0, 0.01, "solta");
  const on = await run(sw(true));
  near(on.at("c7_g"), 9, 0.01, "apertada");
  near(on.at("c5_j"), 9, 1e-6, "do outro lado da valeta, por dentro da chave");
});

test("transistores pelo nome do terminal: o MOSFET liga a carga, e o NPN também", async () => {
  const mos = powered([resistor("R1", "1k", "c5_c", "c12_c"), { id: "M1", kind: "mos_n", pinHoles: { G: "c11_d", D: "c12_d", S: "c13_d" } }], [wire("J3", "c11_a", "c5_b"), wire("J4", "c13_a", "c20_b")]);
  assert.ok((await run(mos)).at("c12_a") < 0.6, "MOSFET ligado");
  mos.jumpers[2] = wire("J3", "c11_a", "c20_c"); // porta no terra
  near((await run(mos)).at("c12_a"), 9, 0.01, "MOSFET desligado");
  const npn = powered([resistor("R1", "1k", "c5_c", "c12_c"), resistor("R2", "10k", "c5_d", "c13_c"), { id: "Q1", kind: "bjt_npn", pinHoles: { C: "c12_d", B: "c13_d", E: "c14_d" } }], [wire("J3", "c14_a", "c20_b")]);
  assert.ok((await run(npn)).at("c12_a") < 0.3, "NPN saturado");
});

test("amp-op em DIP-8 na valeta: inversor de ganho 2, com a pinagem do 741", async () => {
  // Pinos 1 a 4 em F, 8 a 5 em E, a partir da coluna 30
  const pinHoles = { 1: "c30_f", 2: "c31_f", 3: "c32_f", 4: "c33_f", 5: "c33_e", 6: "c32_e", 7: "c31_e", 8: "c30_e" };
  const r = await run(powered([
    { id: "X1", kind: "opamp_ideal", pinHoles }, resistor("R1", "1k", "c5_c", "c25_c"), resistor("R2", "2k", "c25_d", "c32_d")
  ], [wire("J3", "c25_a", "c31_h"), wire("J4", "c32_h", "c20_b")], "DC 3"));
  near(r.at("c32_a"), -6, 0.01, "saída");
  assert.deepEqual(codes(r.gen), ["GROUND_ASSUMED"]);
});

test("mesma netlist do esquemático 2D, fora os nomes dos nós", () => {
  const flat = SpiceNetlistGen.generate({
    components: [{ id: "V1", kind: "vsource", x: 0, y: 40, rot: 0, value: "DC 9" }, { id: "R1", kind: "resistor", x: 40, y: 0, rot: 270, value: "1k" }, { id: "D1", kind: "led", x: 80, y: 40, rot: 0 }, { id: "G", kind: "ground", x: 0, y: 80 }],
    wires: [{ points: [[0, 80], [80, 80]] }]
  }, { title: "t", directives: [".op"] });
  const board = generateFrom3D(powered([resistor("R1", "1k", "c5_c", "c10_c"), { id: "D1", kind: "led", pinHoles: { A: "c10_d", K: "c20_d" } }]), { title: "t", directives: [".op"] });
  assert.equal(board.netlist, flat.netlist);
});

test("fonte de protoboard: os dois lados são uma fonte só", async () => {
  const psu = battery("DC 5", { package: "mb102_psu", pinHoles: { "+top": "top_pos_1", "-top": "top_neg_1", "+bot": "bot_pos_1", "-bot": "bot_neg_1" } });
  const r = await run({ components: [psu, resistor("R1", "1k", "bot_pos_9", "top_neg_9")] });
  near(r.at("bot_pos_40"), 5, 1e-6);
  assert.equal(r.gen.holeNets.bot_neg_3, "0");
});

test("terra: o da placa vale mais que o da fonte; a fonte marcada, mais que a primeira", () => {
  const two = [battery(), { ...battery("DC 5"), id: "V2", pinHoles: { "+": "c1_a", "-": "c2_a" } }, resistor("R1", "1k", "c1_b", "c2_b"), resistor("R2", "1k", "top_pos_2", "top_neg_2")];
  assert.equal(generateFrom3D({ components: two }).holeNets.top_neg_9, "0");
  two[1].reference = true;
  assert.equal(generateFrom3D({ components: two }).holeNets.c2_e, "0");
  const gen = generateFrom3D({ components: [...two, { id: "GND", kind: "ground", pinHoles: { 0: "top_pos_9" } }] });
  assert.equal(gen.holeNets.top_pos_1, "0");
  assert.ok(!codes(gen).includes("GROUND_ASSUMED"));
});

test("trilho dividido corta o circuito, e um jumper refaz a ligação", async () => {
  const scene = { board: { kind: "breadboard_830", splitRails: true }, components: [battery(), resistor("R1", "1k", "top_pos_30", "top_neg_3")] };
  assert.ok(codes(generateFrom3D(scene)).includes("FLOATING_PIN"));
  near((await run({ ...scene, jumpers: [wire("J1", "top_pos_25", "top_pos_26")] })).at("top_pos_50"), 9, 1e-6);
});

test("erros de montagem são avisados, com a peça e o furo", () => {
  const check = (scene, code, severity, text) => {
    const { erc } = generateFrom3D(scene);
    assert.ok(erc.some((e) => e.code === code && e.severity === severity && text.test(e.message)), `faltou ${code}: ${erc.map((e) => e.message).join(" | ")}`);
  };
  check({}, "EMPTY", "error", /vazia/);
  check({ components: [resistor("R1", "1k", "c1_a", "c5_a")] }, "NO_GROUND", "error", /0 V/);
  check({ components: [battery()], jumpers: [wire("J1", "top_pos_4", "top_neg_4")] }, "SOURCE_SHORT", "error", /V1 está em curto/);
  check(powered([resistor("R1", "1k", "c5_a", "c9_a")]), "HOLE_TAKEN", "error", /5a tem dois terminais: jumper J1 e R1 \(1\)/);
  check(powered([resistor("R1", "1k", "c5_b", "c5_e")]), "PART_SHORTED", "warning", /R1/);
  check(powered([{ id: "Q1", kind: "bjt_npn", pinHoles: { C: "c30_a", B: "c31_a", E: "c31_b" } }]), "SAME_STRIP", "warning", /Q1: B e E/);
  check(powered([resistor("R1", "1k", "c5_b", null)]), "PIN_LOOSE", "warning", /terminal 2 não está/);
  check(powered([resistor("R1", "1k", "c5_b", "c9_b")]), "FLOATING_PIN", "warning", /terminal 2, no furo 9b/);
  check({ board: { kind: "breadboard_400" }, components: [battery(), resistor("R1", "1k", "c5_b", "c60_b")] }, "HOLE_MISSING", "error", /não tem o furo 60b/);
  check(powered([], [wire("J9", "c1_a", null)]), "JUMPER_LOOSE", "warning", /J9/);
  check(powered([{ id: "U1", kind: "arduino_uno", pinHoles: {} }]), "UNKNOWN_3D", "error", /U1/);
  check(powered([{ id: "SW1", kind: "sw_man", package: "slide_spdt", pinHoles: {} }]), "UNKNOWN_3D", "error", /SW1/);
  assert.equal(holeName("bot_neg_7"), "furo 7 do trilho − de baixo");
});

test("transistor ligado como diodo por um jumper não é engano", () => {
  const gen = generateFrom3D(powered([resistor("R1", "1k", "c5_c", "c12_c"), { id: "Q1", kind: "bjt_npn", pinHoles: { C: "c12_d", B: "c13_d", E: "c14_d" } }], [wire("J3", "c12_a", "c13_a"), wire("J4", "c14_a", "c20_b")]));
  assert.deepEqual(codes(gen), ["GROUND_ASSUMED"]);
});

test("a análise e os nomes dos nós vêm do circuito, como no 2D", () => {
  const scene = powered([resistor("R1", "1k", "c5_c", "c10_c"), resistor("R2", "2k", "c10_d", "c20_d")]);
  const live = generateFrom3D({ ...scene, sim: { analysisType: "live" } }, { netHints: { "R1:1": "MEIO" } });
  assert.match(live.netlist, /^\.tran .* uic$/m);
  assert.equal(live.holeNets.c10_e, "MEIO");
  assert.equal(live.pinNets["R2:0"], "MEIO");
  assert.ok(!Object.keys(live.pinNets).some((k) => k.startsWith("__")));
  assert.equal(live.data.components.find((c) => c.kind === "sim_control").analysisType, "live");
});

test("gerar não muda a cena, e o que veio do 3D não atrapalha", () => {
  const scene = powered([{ ...resistor("R1", "1k", "c5_c", "c20_c"), rot: 90, flipX: true, package: "axial_metal" }]), before = structuredClone(scene);
  const gen = generateFrom3D(scene);
  assert.deepEqual(scene, before);
  assert.match(gen.netlist, /^R1 N001 0 1k$/m);
});

test("os nomes dos terminais são os das peças desenhadas", async () => {
  const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
  const { createComponent3D } = await import("../../js/componentes/eletronica-3d/index.js");
  const how = { ceramic_disc: { variant: "ceramic" }, film_box: { variant: "film" }, tantalum_dip: { variant: "tantalum" }, electrolytic_radial: { variant: "electrolytic" }, inductor_axial: { variant: "axial" } };
  for (const { kind, package: id } of listPackages()) {
    if (kind === "ground") continue; // é só um fio
    const { package: drawn, pins } = createComponent3D({ kind, package: id, ...how[id], ...(kind === "diode" && id === "DO-35" ? { model: "1N4148" } : {}) }).userData;
    assert.equal(drawn, id, kind);
    assert.deepEqual(pins.map((p) => p.name).sort(), [...packageOf({ kind, package: id }).terminals].sort(), `${kind} ${id}`);
    assert.deepEqual(Object.keys(packageOf({ kind, package: id }).pins).sort(), SpiceSymbols.getSymbol(kind).pins.map((p) => p.name).sort(), kind);
  }
});
