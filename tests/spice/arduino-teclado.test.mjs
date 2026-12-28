// Teclado 4×4: a biblioteca Keypad de verdade lendo as teclas, junto do emulador e pelo circuito
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board } from "./arduino/board.mjs";
import { Keypad4x4 } from "../../js/modulos/spice/arduino/pecas/keypad4x4.js";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`);
const KEYS = "123A456B789C*0#D", index = (t) => KEYS.indexOf(t);
const scheme = (change = () => {}) => { const d = structuredClone(Templates.getById("ard_teclado").schematic); change(d); return d; };
const pad = (d) => d.components.find((c) => c.id === "KB1");
const led = (d) => d.components.push({ id: "R9", kind: "resistor", x: 160, y: 120, rot: 0, value: "1Meg" }, { id: "G9", kind: "ground", x: 160, y: 160, rot: 0 }); // no fio do D2 (C4)
const options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });
async function start(data, more = {}) {
  const g = Net.generate(data), b = await board(null, { hex: data.components.find((c) => c.kind === "arduino_uno").hex, ...g.arduino, ...options(g, data), ...more });
  b.g = g; b.typed = () => [...b.text.matchAll(/Tecla (.)/g)].map((m) => m[1]).join("");
  b.hold = async (keys, s) => { b.sync.setPart("KB1", { down: [...keys].map(index) }); await b.run(b.sync.time + s); };
  return b;
}

test("netlist: só com o Arduino, fica no emulador; com outra peça num fio, vira 16 resistores", () => {
  let g = Net.generate(scheme());
  assert.deepEqual(g.erc, []); assert.deepEqual(Object.keys(g.arduino.light).sort(), ["d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9"]);
  assert.deepEqual([g.arduino.parts[0].pins.r1, g.arduino.parts[0].pins.c4, g.arduino.parts[0].set], [{ pin: "d9" }, { pin: "d2" }, { down: [] }]); assert.doesNotMatch(g.netlist, /RKB1/);
  g = Net.generate(scheme((d) => { led(d); pad(d).down = [6]; }));
  assert.equal(g.arduino.light, undefined); assert.equal(Object.keys(g.arduino.pins).length, 9);
  const rows = g.netlist.match(/^RKB1_K\d+ .*$/gm); assert.equal(rows.length, 16); assert.deepEqual(rows.filter((r) => / 100$/.test(r)).map((r) => r.split(" ")[0]), ["RKB1_K6"]);
  assert.deepEqual(Net.generate(scheme((d) => { d.wires = d.wires.slice(0, 4); })).erc.map((e) => e.code), ["KEYPAD_WIRES"]);
  const tran = Net.generate(scheme((d) => { d.components.find((c) => c.id === "SIM").analysisType = "tran"; })); assert.match(tran.netlist, /^RKB1_K0 /m);
});

test("LCD e teclado dividindo um fio que foi ao circuito", () => {
  const g = Net.generate(scheme((d) => { led(d); d.components.push({ id: "LCD1", kind: "lcd1602", x: 220, y: 300, rot: 0 }); d.wires.push({ id: "x", points: [[180, 80], [180, 220]] }); }));
  assert.ok(g.arduino.pins.d2 && !g.arduino.light?.d2); assert.equal(Object.values(g.arduino.parts[0].pins).filter((p) => p.pin).length, 1);
});

test("as 16 teclas, na ordem, com a biblioteca Keypad", async () => {
  const b = await start(scheme()), again = b.restarts; await b.run(0.05);
  for (const k of KEYS) { await b.hold(k, 0.07); await b.hold("", 0.07); } await b.run(b.sync.time + 1.6); // a fila esvazia
  assert.equal(b.typed(), KEYS); assert.equal(b.restarts, again);
  const v = b.curve(b.g.arduino.light.d9.toLowerCase()); assert.ok(v.includes(0) && v.includes(5), "a varredura aparece na curva da linha");
});

test("clique rápido demais ainda conta, uma vez; segurar não repete", async () => {
  const b = await start(scheme()); await b.run(0.05);
  b.sync.setPart("KB1", { down: [5] }); b.sync.setPart("KB1", { down: [] }); await b.run(0.3); assert.equal(b.typed(), "5");
  await b.hold("9", 0.6); await b.hold("", 0.1); assert.equal(b.typed(), "59");
});

test("pelo circuito, a mesma leitura", async () => {
  const d = scheme(led), b = await start(d); await b.run(0.04);
  const press = async (keys, s) => { pad(d).down = [...keys].map(index); const g = Net.generate(d); await b.sync.update({ ...options(g, d), arduino: g.arduino }); await b.run(b.sync.time + s); };
  for (const k of "7D") { await press(k, 0.05); await press("", 0.05); }
  assert.equal(b.typed(), "7D", b.text);
});

test("reiniciar com uma tecla presa, e modo rápido", async () => {
  const b = await start(scheme(), { fast: true }); await b.hold("2", 0.15); assert.equal(b.typed(), "2");
  b.sync.boot(); await b.run(b.sync.time + 0.15); assert.equal(b.typed(), "22"); await b.hold("", 0.1); await b.hold("0", 0.1); assert.equal(b.typed(), "220");
});

test("níveis: três teclas num retângulo acendem a quarta; saída baixa ganha", () => {
  const modes = Object.fromEntries(["r1", "r2", "r3", "r4"].map((n) => [n, { mode: "up", high: true }]).concat(["c1", "c2", "c3", "c4"].map((n) => [n, { mode: "in", high: false }]))), level = {};
  const k = new Keypad4x4(); k.attach({ pin: (n) => modes[n], level: (n) => level[n], drive: (n, s) => { level[n] = s.high; } }, null, null, Object.fromEntries(Object.keys(modes).map((n) => [n, { pin: n }])));
  modes.c1 = { mode: "out", high: false }; assert.equal(k.held("r1"), true);
  k.down = [0]; k.changed(); assert.deepEqual([level.r1, k.held("r2")], [false, true]);
  k.down = [0, 1, 5]; k.changed(); assert.equal(k.held("r2"), false, "1, 2 e 5 fazem o 4 aparecer");
  modes.c2 = { mode: "out", high: true }; assert.equal(k.held("r1"), false);
  k.down = []; k.changed(); assert.equal(k.held("r1"), false, "ainda não passou o tempo mínimo"); k.tick(0.1); assert.equal(k.held("r1"), true);
});

test("clique na tecla certa com a peça girada e espelhada; a tecla apertada muda de cor", () => {
  for (const rot of [0, 90, 180, 270]) for (const flipX of [false, true]) for (const flipY of [false, true]) { const c = { x: 60, y: -40, rot, flipX, flipY }, p = { x: 13, y: 27 }; assert.deepEqual(S.worldToPin(c, S.pinToWorld(c, p)), p); }
  assert.deepEqual(S.SYMBOLS.keypad4x4.keys.map((k) => k.text).join(""), KEYS);
  assert.equal(S.SYMBOLS.keypad4x4.draw({ down: [3] }).split("is-down").length, 2);
});
