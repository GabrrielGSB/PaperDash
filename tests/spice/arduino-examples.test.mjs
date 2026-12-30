// O componente Arduino no esquemático, a netlist dele e os exemplos rodando do começo ao fim
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, crossings, exactRC } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

async function run(id, seconds, change) {
  const data = structuredClone(Templates.getById(id).schematic), g = Net.generate(data, { title: id });
  assert.deepEqual(g.erc, [], "avisos do esquemático");
  const uno = data.components.find((c) => c.kind === "arduino_uno"), step = Number(/^\.tran (\S+)/m.exec(g.netlist)[1]);
  assert.equal(step, 5e-3); // teto adaptativo com placa, sem fonte rápida no circuito
  assert.equal(uno.hexOf, globalThis.ArduinoExamples.hash(uno.code));
  const b = await board(null, { hex: uno.hex, pins: g.arduino.pins, netlist: g.netlist, maxStep: step, save: Probe.liveSaves(g.netlist, data.components, g.pinNets) });
  await b.run(change ? seconds / 2 : seconds);
  if (change) { change(data); const n = Net.generate(data, { netHints: g.pinNets }); await b.sync.update({ netlist: n.netlist, maxStep: step, save: Probe.liveSaves(n.netlist, data.components, n.pinNets), arduino: { pins: n.arduino.pins } }); await b.run(seconds); }
  return { b, g, data, lamps: () => { const plot = { xData: b.time.slice(-40), kind: "tran", traces: Object.fromEntries([...b.cols].map(([n, c]) => [n, { data: c.slice(-40) }])) }; return Object.fromEntries(Probe.create(data, g.pinNets).lamps().map((l) => [l.id, l.level(plot)])); } };
}

test("Blink: LED do circuito e luz da placa", async () => {
  const { b, g, lamps } = await run("ard_blink", 0.3);
  assert.deepEqual(Object.keys(g.arduino.pins).sort(), ["d13", "d8"]);
  const l = lamps();
  assert.ok(l.D1 > 0.9 && l.UNO1 === 0, JSON.stringify(l));
  near(b.sync.ng.last.get("@r1[i]") ?? (b.sync.volts("d8") - 2) / 220, 0.0135, 0.002, "corrente");
});

test("Botão: fechar a chave no meio da simulação acende o LED, sem reiniciar o programa", async () => {
  const { b, lamps } = await run("ard_botao", 0.4, (d) => { d.components.find((c) => c.id === "SW1").closed = true; });
  assert.match(b.text, /Clique na chave.*\r\nAperto 1\r\n$/s);
  assert.ok(lamps().D1 > 0.9);
});

test("PWM com filtro: a tensão segue o duty", async () => {
  const { b, g } = await run("ard_pwm", 1.4);
  const net = g.arduino.pins.a0.toLowerCase(), rows = [...b.text.matchAll(/duty (\d+)  A0 (\d+)/g)].map((m) => [+m[1], +m[2]]);
  assert.ok(rows.length >= 8, b.text);
  assert.ok(Math.max(...rows.map((r) => r[1])) > 900 && rows[0][1] < 40, JSON.stringify(rows));
  const edges = b.edges.filter((e) => e.pin === "d9" && e.mode === "out"), f = exactRC(edges, 1025 * 1e-5), v = b.curve(net);
  assert.ok(b.time.reduce((m, t, i) => Math.max(m, Math.abs(v[i] - f(t))), 0) < 0.03, "curva exata com o passo do app");
});

test("Potenciômetro: a leitura muda com o resistor", async () => {
  const { b } = await run("ard_potenciometro", 1, (d) => { d.components.find((c) => c.id === "R1").value = "7k"; });
  const v = [...b.text.matchAll(/(\d+)  (\S+) V/g)].map((m) => +m[1]);
  near(v[0], 716, 2, "3k e 7k"); near(v.at(-1), 511, 2, "7k e 7k");
});

test("netlist: pinos usados, alimentação, avisos e um Arduino só", () => {
  const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...f }), live = C("SIM", "sim_control", 0, -300, { analysisType: "live" });
  let g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0)], wires: [] });
  assert.deepEqual(g.erc, [], "o Arduino sozinho já tem terra");
  assert.deepEqual(Object.keys(g.arduino.pins), ["d13"]);
  assert.doesNotMatch(g.netlist, /UNO1/);
  g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0), C("R1", "resistor", -200, 0)], wires: [{ id: "a", points: [[-100, -120], [-200, -120], [-200, -40]] }, { id: "b", points: [[-200, 40], [-200, 80], [-100, 80]] }] });
  assert.match(g.netlist, /^VUNO1_5V UNO1_5V 0 5$/m);
  assert.ok(g.arduino.pins.a3 && !g.arduino.pins.a2);
  // Fora do tempo real: aviso, e os pinos não deixam o nó solto
  g = Net.generate({ components: [C("UNO1", "arduino_uno", 0, 0), C("R1", "resistor", 200, 0)], wires: [{ id: "a", points: [[100, 40], [200, 40]] }] }, { directives: [".tran 1u 1m"] });
  assert.ok(g.warnings.some((w) => w.code === "ARDUINO_LIVE"));
  assert.match(g.netlist, /^RUNO1_D4 \S+ 0 1e8$/m);
  g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0), C("UNO2", "arduino_uno", 600, 0)], wires: [] });
  assert.ok(g.errors.some((e) => e.code === "MANY_ARDUINO"));
});
