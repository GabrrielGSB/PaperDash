// DHT11: a biblioteca da Adafruit de verdade lendo o sensor, os ajustes, o pull-up e o fio passando pelo circuito
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const scheme = (change = () => {}) => { const d = structuredClone(Templates.getById("ard_dht11").schematic); change(d); return d; };
const without = (pin) => (d) => { const p = S.getPinsWorld(d.components.find((c) => c.id === "DHT1")).find((q) => q.name === pin); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === p.x && y === p.y)); };
const pullUp = (d) => { d.components.push({ id: "R9", kind: "resistor", x: 160, y: 40, rot: 0, value: "10k" }, { id: "L9", kind: "net_label", x: 160, y: 0, rot: 0, name: "5V" }); };
const toGround = (d) => { d.components.push({ id: "R9", kind: "resistor", x: 160, y: 120, rot: 0, value: "1Meg" }, { id: "G9", kind: "ground", x: 160, y: 160, rot: 0 }); };
const options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });

async function start(data, more = {}) {
  const g = Net.generate(data), b = await board(null, { hex: data.components.find((c) => c.kind === "arduino_uno").hex, ...g.arduino, ...options(g, data), ...more });
  b.g = g;
  b.reads2 = () => [...b.text.matchAll(/(-?\d+) C  (\d+) %|(nao respondeu)/g)].map((m) => (m[3] ? null : [+m[1], +m[2]]));
  return b;
}

test("netlist: o pull-up não leva o fio ao circuito; outra peça leva; avisos e limites", () => {
  let g = Net.generate(scheme());
  assert.deepEqual(g.erc, []); assert.deepEqual([g.arduino.light.d2 !== undefined, Object.keys(g.arduino.pins)], [true, ["d13"]]);
  assert.deepEqual(g.arduino.parts[0].set, { temperature: 25, humidity: 60 });
  g = Net.generate(scheme(pullUp)); assert.deepEqual(g.erc, []); assert.ok(g.arduino.light.d2 && !g.arduino.pins.d2, JSON.stringify(g.arduino));
  g = Net.generate(scheme(toGround)); assert.ok(g.arduino.pins.d2 && !g.arduino.light.d2); assert.equal(g.arduino.parts[0].pins.data.from, "d2");
  const codes = (change) => Net.generate(scheme(change)).erc.map((e) => e.code);
  assert.deepEqual(codes(without("VCC")), ["DHT_POWER"]); assert.ok(codes(without("DATA")).includes("DHT_DATA"));
  const knobs = (f) => S.knobsOf({ kind: "dht11", ...f });
  assert.deepEqual([knobs({ temperature: 0, humidity: 5 }), knobs({ temperature: "99", humidity: "" })], [{ temperature: 0, humidity: 20 }, { temperature: 50, humidity: 60 }]);
  assert.equal(S.SYMBOLS.dht11.summary(knobs({})), "25 °C, 60%");
});

test("a biblioteca lê o que foi ajustado, também mudando com tudo rodando; o sinal tem os tempos do manual", async () => {
  const b = await start(scheme()); await b.run(2.06, 0.01);
  assert.deepEqual(b.reads2(), [[25, 60]], b.text);
  const v = b.curve(b.g.arduino.light.d2.toLowerCase()), t = b.time, moves = []; for (let i = 1; i < t.length; i++) if ((v[i] > 2.5) !== (v[i - 1] > 2.5)) moves.push([t[i], v[i] > 2.5]);
  const call = moves.findIndex(([at, up], i) => up && i && at - moves[i - 1][0] > 0.017), us = moves.slice(call).map(([at], i, all) => (i ? (at - all[i - 1][0]) * 1e6 : 0)).slice(1);
  near(us[0], 30, 3, "espera"); near(us[1], 80, 3, "saudação baixa"); near(us[2], 80, 3, "saudação alta"); assert.equal(us.length, 84, "chamada, saudação, 40 bits e o fim");
  const bits = us.slice(3, 83).filter((_, i) => i % 2).map((x) => (x > 48 ? 1 : 0)), byte = (k) => parseInt(bits.slice(k * 8, k * 8 + 8).join(""), 2);
  assert.deepEqual([0, 1, 2, 3, 4].map(byte), [60, 0, 25, 0, 85]);
  const again = b.restarts; b.sync.setPart("DHT1", { temperature: 0, humidity: 90 }); await b.run(4.1);
  assert.deepEqual(b.reads2().at(-1), [0, 90]); assert.equal(b.restarts, again);
});

test("com outra peça no fio, a leitura passa pelo circuito", async () => {
  const b = await start(scheme((d) => { toGround(d); Object.assign(d.components.find((c) => c.id === "DHT1"), { temperature: 41, humidity: 33 }); })); await b.run(2.08);
  assert.deepEqual(b.reads2(), [[41, 33]], b.text);
  const v = b.curve(b.g.arduino.pins.d2.toLowerCase()); assert.ok(Math.max(...v) > 4.5 && Math.min(...v.slice(100)) < 0.1);
});

test("sem energia ele não responde; ligado de novo e reiniciado, responde", async () => {
  const b = await start(scheme(without("VCC"))); await b.run(3.1); assert.deepEqual(b.reads2(), [null], b.text);
  const d = scheme(), g = Net.generate(d); await b.sync.update({ ...options(g, d), arduino: g.arduino });
  b.sync.boot(); await b.run(b.sync.time + 2.1); assert.deepEqual(b.reads2().at(-1), [25, 60]);
});

test("modo rápido lê igual, com o pull-up de fora", async () => {
  const b = await start(scheme(pullUp), { fast: true }); await b.run(2.1); assert.deepEqual(b.reads2(), [[25, 60]], b.text);
});

test("chamada curta não vale; antes de 1 s, ele repete a medida; a cópia do emulador o leva junto", async () => {
  const b = await start(scheme()); await b.go(1e-3);
  const { uno } = b.sync, chip = b.sync.parts[0].chip, wait = (us) => uno.run(uno.cpu.cycles + us * 16), call = (us) => { chip.trigger(false, "out"); wait(us); chip.trigger(true, "up"); }, done = () => { while (chip.state.step >= 0) uno.run(uno.cpu.cycles + 64); };
  call(5000); assert.equal(chip.state.step, -1);
  call(18000); done(); assert.deepEqual(chip.state.last.slice(0, 3), [60, 0, 25]);
  chip.temperature = 30; wait(200000); call(18000); done(); assert.equal(chip.state.last[2], 25);
  wait(900000); call(18000); assert.equal(chip.state.last[2], 30);
  wait(500); const copy = uno.save(), end = () => { done(); return uno.cpu.cycles; }, a = end(); uno.load(copy); assert.ok(chip.state.step > 0); assert.equal(end(), a);
});
