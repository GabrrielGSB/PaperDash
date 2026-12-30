// A simulação rodando vista da bancada 3D: o que cada peça mede, o brilho do LED e quem passou do limite, com o ngspice de verdade.
// node tests/spice/spice-3d-vivo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const Probe = require("../../js/modulos/spice/esquematico/spice-probe.js");
require("../../js/modulos/spice/motor/spice-raw-parser.js");
const { LiveRunner } = require("../../js/modulos/spice/motor/spice-live-core.js");
const { generateFrom3D } = await import("../../js/modulos/spice/3d/spice-netlist-3d.js");
const { readPart, readNode, strainOf, strainText, limitsOf, createStrainWatch, nodeSpots, stackLabels } = await import("../../js/modulos/spice/3d/spice-3d-live.js");
const { createBreadboardModel } = await import("../../js/modulos/spice/3d/spice-breadboard-model.js");
const { listPackages } = await import("../../js/modulos/spice/3d/spice-3d-packages.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {}; // o ngspice avisa cada pausa
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

// Bateria nos trilhos, R1 da coluna 5 à 10, e o resto entre a coluna 10 e a 20, que é o terra
const scene = (value, more, volts = "DC 9") => ({
  components: [{ id: "V1", kind: "vsource", value: volts, pinHoles: { "+": "top_pos_1", "-": "top_neg_1" } }, { id: "R1", kind: "resistor", value, pinHoles: { 1: "c5_c", 2: "c10_c" } }, ...more],
  jumpers: [{ id: "J1", from: "top_pos_5", to: "c5_a" }, { id: "J2", from: "top_neg_5", to: "c20_a" }], sim: { analysisType: "live" }
});
const led = (a = "c10_d", k = "c12_d") => ({ id: "D1", kind: "led", pinHoles: { A: a, K: k } });
const back = { id: "J3", from: "c12_a", to: "c20_b" };

// Roda como o Studio: só o que ele pede para guardar, e as mesmas consultas
async function play(circuit) {
  const gen = generateFrom3D(circuit), sim = new Simulation();
  assert.deepEqual(gen.errors, []);
  await sim.start();
  const run = new LiveRunner(sim, globalThis.SpiceRawParser.parseNgspiceRaw);
  run.start(gen.netlist, { maxStep: 5e-3, save: Probe.liveSaves(gen.netlist, gen.data.components, gen.pinNets) });
  let got;
  for (let i = 0; i < 4; i++) got = await run.advance(0.1);
  const plot = { kind: "tran", xData: got.time, traces: Object.fromEntries(got.names.map((n, i) => [n, { data: got.cols[i] }])) };
  const probes = Probe.create(gen.data, gen.pinNets), from = { probes, nets: gen.pinNets }, part = (id) => circuit.components.find((c) => c.id === id);
  return { gen, plot, probes, part, strain: (id) => strainOf(from, part(id), plot), rows: (id) => readPart(from, part(id), plot), read(id) { const r = this.rows(id); return { volts: r.find((x) => x.unit === "V")?.value, amps: r.find((x) => x.unit === "A")?.value }; }, light: () => probes.lamps().find((l) => l.id === "D1").level(plot) };
}
const text = (r, id) => strainText(r.part(id), r.strain(id), (v, u) => SpiceUtils.formatSI(v, u, 3));

test("LED com 470 Ω: acende forte, com 15 mA, e ninguém passa do limite", async () => {
  const c = scene("470", [led()]);
  c.jumpers.push(back);
  const r = await play(c);
  near(r.read("D1").amps, 0.0151, 2e-4, "corrente");
  near(r.read("R1").volts + r.read("D1").volts, 9, 0.01, "as quedas somam a bateria");
  near(readNode(r.plot, r.gen.holeNets.c10_a), r.read("D1").volts, 1e-6, "tensão no furo");
  assert.equal(readNode(r.plot, r.gen.holeNets.c20_e), 0);
  assert.ok(Number.isNaN(readNode(r.plot, r.gen.holeNets.c40_a)), "furo sem nada ligado");
  near(r.light(), 1, 1e-6, "brilho");
  for (const id of ["D1", "V1"]) assert.equal(r.strain(id), null, id);
});

test("LED com 100 Ω: passa de 30 mA, e o resistor de 1/4 W também não aguenta", async () => {
  const c = scene("100", [led()]);
  c.jumpers.push(back);
  const r = await play(c), d = r.strain("D1");
  assert.equal(d.what, "corrente");
  assert.ok(d.level === "over" && d.ratio > 2);
  assert.match(text(r, "D1"), /^D1: \d+(\.\d+)? mA, acima do limite de 30 mA\. Aumente o resistor em série\.$/);
  assert.match(text(r, "R1"), /^R1: \d+ mW, acima de 1\/4 W\. Use um resistor de 2 W ou um valor maior\.$/);
  const p = r.strain("R1");
  assert.equal(p.what, "potência");
  near(p.value, r.read("R1").amps ** 2 * 100, 1e-3, "potência do resistor");
});

test("no limite não é o mesmo que passar dele", async () => {
  const c = scene("100", [{ id: "R2", kind: "resistor", value: "100", pinHoles: { 1: "c10_d", 2: "c20_d" } }], "DC 9.7");
  const r = await play(c), s = r.strain("R1"); // 4,85² ÷ 100 = 0,235 W
  assert.deepEqual([s.what, s.level], ["potência", "near"]);
  near(s.ratio, 0.94, 0.01, "quanto do limite");
});

test("LED e eletrolítico ao contrário", async () => {
  const c = scene("1k", [led("c12_d", "c10_d"), { id: "C1", kind: "capacitor", value: "10u", pinHoles: { 1: "c20_d", 2: "c10_e" } }]);
  c.jumpers.push(back);
  const r = await play(c);
  assert.equal(r.strain("D1"), null, "um LED invertido só não acende");
  assert.equal(r.light(), 0);
  assert.ok(r.read("D1").volts < -5, "o sinal diz que está invertido");
  assert.equal(r.strain("C1").what, "invertido");
  assert.match(text(r, "C1"), /^C1 está invertido\. Ligue o \+ no lado de maior tensão\.$/);
});

test("fonte pedida além do que a bateria dá", async () => {
  const r = await play(scene("5", [{ id: "R2", kind: "resistor", value: "5", pinHoles: { 1: "c10_d", 2: "c20_d" } }]));
  assert.match(text(r, "V1"), /^V1: 900 mA\. A fonte de verdade não passa de 500 mA\.$/);
  near(r.read("V1").amps, 0.9, 1e-6, "a fonte mostra o que fornece, positivo");
});

test("um pulso curto não conta como corrente contínua", () => {
  const time = Float64Array.from({ length: 101 }, (_, i) => i / 100), amps = time.map((_, i) => (i > 40 && i < 46 ? 0.1 : 0.001));
  const probes = { describe: (_, mode) => (mode === "i" ? { compute: () => ({ re: amps }) } : { reason: "x" }) };
  assert.equal(strainOf({ probes }, { id: "D1", kind: "led" }, { xData: time }), null);
});

test("sem medida, sem aviso; e toda peça com limite está na lista de encapsulamentos", () => {
  assert.equal(strainOf({ probes: { describe: () => null } }, { id: "D1", kind: "led" }, { xData: [] }), null);
  assert.equal(strainOf(null, { id: "X1", kind: "opamp_ideal" }, null), null);
  const free = listPackages().filter((p) => !limitsOf(p)).map((p) => p.package).sort();
  assert.deepEqual(free, ["DIP-8", "TO-220", "TO-220", "ceramic_disc", "film_box", "inductor_axial", "tactile_6x6", "toroid_vertical", "wire"]);
  assert.equal(limitsOf({ kind: "bjt_npn", model: "MEU_NPN" }), null, "de um modelo da pessoa não se sabe o limite");
  assert.equal(limitsOf({ kind: "diode", package: "DO-35", model: "D1N4148" }).a, 0.15);
});

test("transistor: Vce e Ic; amp-op: só a saída", async () => {
  const c = scene("1k", [{ id: "Q1", kind: "bjt_npn", pinHoles: { C: "c10_d", B: "c11_d", E: "c12_d" } }, { id: "R2", kind: "resistor", value: "10k", pinHoles: { 1: "c5_d", 2: "c11_e" } }]);
  c.jumpers.push(back);
  const rows = (await play(c)).rows("Q1");
  assert.deepEqual(rows.map((r) => [r.name, r.unit]), [["Vce", "V"], ["Ic", "A"]]);
  assert.ok(rows[0].value < 0.3 && Math.abs(rows[1].value - 0.0088) < 3e-4);
  const amp = { id: "X1", kind: "opamp_ideal" }, plot = { xData: [0], traces: { "v(n9)": { data: [4.1] } } };
  assert.deepEqual(readPart({ nets: { "X1:2": "N9" } }, amp, plot), [{ name: "saída", value: 4.1, unit: "V" }]);
});

test("a marca não pisca: entra na segunda leitura, segura na fronteira e sai um segundo depois", () => {
  const w = createStrainWatch(), over = { level: "over", ratio: 1.2 }, edge = { level: "near", ratio: 0.97 }, near = { level: "near", ratio: 0.85 }, step = (s, t) => w.update(new Map(s ? [["D1", s]] : []), t).get("D1")?.level;
  assert.equal(step(over, 0), undefined);
  assert.equal(step(null, 125), undefined, "uma leitura só não conta");
  assert.equal(step(over, 250), undefined);
  assert.equal(step(over, 375), "over");
  assert.equal(step(edge, 500), "over", "por um triz abaixo: continua");
  assert.equal(step(near, 625), "over");
  assert.equal(step(near, 1600), "near", "um segundo depois de folgar");
  assert.equal(step(null, 1700), "near");
  assert.equal(step(null, 2800), undefined);
  step(near, 3000);
  assert.equal(step(over, 3125), "over", "piorar aparece logo");
  w.clear();
  assert.equal(step(over, 3250), undefined);
});

test("uma etiqueta por nó: o trilho antes, a coluna com mais terminais, e o terra não", () => {
  const c = scene("470", [led()]), board = createBreadboardModel();
  c.jumpers.push(back);
  const { holeNets } = generateFrom3D(c), spots = nodeSpots(c, board, holeNets);
  assert.deepEqual(spots.map((s) => [s.hole.id, s.rank]), [["top_pos_1", 1], ["c10_a", 3]]);
  assert.equal(nodeSpots(c, board, holeNets, "D1")[0].hole.id, "c10_a", "o da peça escolhida vem primeiro");
  c.components.push({ id: "R9", kind: "resistor", value: "1k", pinHoles: { 1: "c30_h", 2: "c34_h" } });
  assert.ok(nodeSpots(c, board, generateFrom3D(c).holeNets).some((s) => s.hole.id === "c30_j"), "na metade de baixo, pelo lado de fora");
});

test("etiquetas que se encostam: uma sobe, a outra some, e o número tem limite", () => {
  const box = (x, y = 0) => ({ x, y, w: 40, h: 14 });
  assert.deepEqual(stackLabels([box(0), box(10), box(20), box(100)], 10), [0, 18, null, 0]);
  assert.deepEqual(stackLabels([box(0), box(100), box(200)], 2), [0, 0, null]);
  assert.deepEqual(stackLabels([box(0), box(100)], 2, [{ x: 5, y: 0, w: 20, h: 20 }]), [null, 0], "não cobre a marca de limite, nem conta com ela");
});

test("o botão da bancada: a tampa que afunda é a única parte solta do desenho", async () => {
  const pen = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : /^create|^getImageData/.test(String(k)) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => pen, style: {} }) };
  const { createComponent3D } = await import("../../js/componentes/eletronica-3d/index.js");
  const caps = createComponent3D({ kind: "sw_man" }).children.filter((c) => c.isGroup);
  assert.equal(caps.length, 1);
  assert.equal(caps[0].position.y, 4.15);
});
