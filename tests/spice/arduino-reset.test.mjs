// Os pinos RESET e AREF
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, net, F } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), S = globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js"), Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
// Botão de RESET apertado de 50 a 80 ms, com o pull-up da placa
const BUTTON = "Vr vr 0 5\nRr vr rst 10k\nVb b 0 PWL(0 0 50m 0 50.0001m 5 80m 5 80.0001m 0)\nSb rst 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=10 ROFF=1e9)\nR8 d8 0 1k";

for (const fast of [false, true]) test(`RESET: solta os pinos na hora, segura o programa e recomeça do zero${fast ? " (rápido)" : ""}`, async () => {
  const b = await board("conta", { pins: ["d8"], reset: "rst", fast, circuit: BUTTON });
  await b.run(0.065);
  assert.equal(b.sync.held, true);
  assert.ok(b.sync.volts("d8") < 0.01, "pino solto: o resistor o leva a 0");
  const held = b.text;
  await b.run(0.079);
  assert.equal(b.text, held, "parado, nada sai pela Serial");
  await b.run(0.12);
  const [first, second] = b.text.split("vez ").slice(1).map((t) => t.trim().split(/\s+/).map(Number));
  assert.equal(first[0], 1); assert.equal(second[0], 2, "a EEPROM fica");
  assert.deepEqual(first.slice(1), first.slice(1).map((_, i) => i)); assert.deepEqual(second.slice(1), second.slice(1).map((_, i) => i));
  assert.ok(first.length >= 5 && first.length <= 7 && second.length >= 4, b.text);
  // O instante em que os pinos se soltam e o de recomeçar
  const v = b.curve("d8"), down = b.time.find((t, i) => t > 0.049 && v[i] < 2.5), again = b.time.find((t, i) => t > 0.08 && v[i] > 2.5), fresh = await (await board("conta", { pins: ["d8"], circuit: "R8 d8 0 1k" })).run(0.02);
  near(down, 0.05, 2e-6, "pinos soltos");
  near(again - 0.08, fresh.time.find((t, i) => fresh.curve("d8")[i] > 2.5), 2e-6, "recomeço");
});

test("RESET com capacitor: o programa só começa quando ele carrega", async () => {
  const b = await (await board("conta", { pins: ["d8"], reset: "rst", circuit: "Vr vr 0 5\nRr vr rst 10k\nCr rst 0 1u\nR8 d8 0 1k" })).run(0.03);
  assert.match(b.text, /^vez 1\r\n0/);
  near(b.sync.zero, 1e-2 * Math.log(2.5), 2e-5, "3 V em 10k e 1 uF");
});

test("RESET por passo a passo, por recomeço do ngspice e tirando o botão do circuito", async () => {
  const b = await board("conta", { pins: ["d8"], reset: "rst", maxStored: 1500, circuit: "Vr vr 0 5\nRr vr rst 10k\nRb rst 0 10\nR8 d8 0 1k" });
  await b.run(0.01);
  assert.ok(b.sync.held && b.text === "");
  const t = b.sync.time;
  for (let k = 0; k < 5; k++) await b.sync.one();
  near(b.sync.time - t, 5 / F, 1e-8, "segurado, o passo anda só o circuito");
  await b.sync.update({ netlist: net("Vr vr 0 5\nRr vr rst 10k\nRb rst 0 1e6\nR8 d8 0 1k"), arduino: { pins: { d8: "d8" }, reset: "rst" } });
  await b.run(0.03);
  assert.ok(!b.sync.held && /vez 1/.test(b.text), "solto, começa");
  await b.sync.update({ netlist: net("Vr vr 0 5\nRr vr rst 10k\nRb rst 0 10\nR8 d8 0 1k"), arduino: { pins: { d8: "d8" }, reset: "rst" } });
  await b.run(0.04);
  assert.equal(b.sync.held, true);
  await b.sync.update({ netlist: net("R8 d8 0 1k"), save: ["v(d8)"], arduino: { pins: { d8: "d8" } } });
  await b.run(0.06);
  assert.ok(!b.sync.held && /vez 2/.test(b.text), "sem o botão, começa de novo");
});

for (const fast of [false, true]) test(`AREF: referência de fora, que muda, e a de 5 V${fast ? " (rápido)" : ""}`, async () => {
  const b = await board("aref", { pins: ["a0"], aref: "ref", fast, circuit: "Vx a0 0 1.5\nVref ref 0 PWL(0 3 50m 3 51m 2)\nRa ref 0 32k" });
  await b.run(0.05);
  let clash = false;
  const advance = b.sync.advance.bind(b.sync);
  b.sync.advance = async (dt) => { const g = await advance(dt); clash ||= g.clash; return g; };
  await b.run(0.09); assert.equal(clash, false, "com EXTERNAL, tudo certo");
  await b.run(0.12); assert.equal(clash, true, "com DEFAULT e 2 V no pino, a placa queimaria");
  assert.deepEqual(b.text.trim().split(/\s+/).map(Number), [512, 768, 307]);
});

test("RESET ligado direto ao terra: o programa nunca roda", async () => {
  const b = await (await board("conta", { pins: ["d8"], stuck: true, circuit: "R8 d8 0 1k" })).run(0.05);
  assert.ok(b.sync.held && b.text === "" && b.sync.volts("d8") < 0.01);
  await b.sync.update({ netlist: net("R8 d8 0 1k"), arduino: { pins: { d8: "d8" } } });
  await b.run(0.08);
  assert.match(b.text, /^vez 1/);
});

test("AREF solto com EXTERNAL lê o máximo", async () => {
  const b = await (await board("aref", { pins: ["a0"], circuit: "Vx a0 0 1.5" })).run(0.12);
  assert.deepEqual(b.text.trim().split(/\s+/).map(Number), [1023, 1023, 307]);
});

test("netlist: pull-up do RESET, nó do AREF e aviso do RESET no terra", () => {
  const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...f }), live = C("SIM", "sim_control", 0, -300, { analysisType: "live" });
  let g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0), C("SW1", "sw_man", -200, 0), C("G", "ground", -200, 40), C("R1", "resistor", -300, -20)], wires: [{ id: "a", points: [[-100, -40], [-200, -40]] }, { id: "b", points: [[-100, -60], [-300, -60]] }, { id: "c", points: [[-300, 20], [-300, 40], [-200, 40]] }] });
  assert.deepEqual(g.erc, []);
  assert.ok(g.arduino.reset && g.arduino.aref && g.arduino.reset !== g.arduino.aref);
  assert.match(g.netlist, new RegExp(`^RUNO1_RESET UNO1_RESET ${g.arduino.reset} 10k$`, "m"));
  g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0), C("G", "ground", -100, -40)], wires: [] });
  assert.ok(g.arduino.stuck && g.warnings.some((w) => w.code === "ARDUINO_RESET"));
});
