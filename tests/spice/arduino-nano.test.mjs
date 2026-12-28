// Arduino Nano: os 30 pinos, as entradas A6 e A7, e o mesmo programa andando como no Uno
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, hex } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...f }), live = C("SIM", "sim_control", 0, -300, { analysisType: "live" });
const scheme = (id, change = () => {}) => { const d = structuredClone(Templates.getById(id).schematic); change(d); return d; };
const options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });
const start = (d, more = {}) => { const g = Net.generate(d); return board(null, { hex: d.components.find(S.isBoard).hex, ...g.arduino, ...options(g, d), ...more }).then((b) => Object.assign(b, { g })); };
// O exemplo do Uno com um Nano no lugar, ligado pelos nomes dos pinos
const asNano = (id) => scheme(id, (d) => { const uno = d.components.find(S.isBoard), old = S.getPinsWorld(uno); uno.kind = "arduino_nano"; uno.x = 2000; const now = S.getPinsWorld(uno); for (const p of old) { if (p.name === "GND") continue; const at = now.find((q) => q.name === p.name); d.components.push({ id: `L${p.name}a`, kind: "net_label", x: p.x, y: p.y, rot: 0, name: `NANO_${p.name}` }, { id: `L${p.name}b`, kind: "net_label", x: at.x, y: at.y, rot: 0, name: `NANO_${p.name}` }); } });

test("placa: 30 pinos nos lugares certos, uma por esquemático, com o Uno ou outro Nano", () => {
  const { pins, board: id } = S.SYMBOLS.arduino_nano, count = (n) => pins.filter((p) => p.name === n).length;
  assert.equal(id, "nano"); assert.equal(pins.length, 30); assert.deepEqual([count("GND"), count("RESET"), count("A7"), count("D13")], [2, 2, 1, 1]);
  assert.equal(new Set(pins.map((p) => `${p.x},${p.y}`)).size, 30); assert.ok(pins.every((p) => p.x % 20 === 0 && p.y % 20 === 0));
  assert.ok(Array.from({ length: 14 }, (_, i) => `D${i}`).concat(Array.from({ length: 8 }, (_, i) => `A${i}`), ["5V", "3V3", "VIN", "AREF"]).every((n) => count(n) === 1));
  let g = Net.generate({ components: [live, C("NANO1", "arduino_nano", 0, 0)], wires: [] });
  assert.deepEqual(g.erc, []); assert.deepEqual([Object.keys(g.arduino.pins), g.arduino.reset], [["d13"], null], "solto, o RESET não entra no circuito");
  g = Net.generate({ components: [live, C("NANO1", "arduino_nano", 0, 0), C("UNO1", "arduino_uno", 600, 0)], wires: [] }); assert.ok(g.errors.some((e) => e.code === "MANY_ARDUINO"));
});

test("os dois RESET e os dois GND são o mesmo fio; A7 no terra não é problema, D5 é", () => {
  const pin = (name, side) => S.SYMBOLS.arduino_nano.pins.find((p) => p.name === name && Math.sign(p.x) === side), wire = (id, a, b) => ({ id, points: [a, b] });
  for (const side of [-1, 1]) {
    const r = pin("RESET", side), g = pin("GND", side), net = Net.generate({ components: [live, C("NANO1", "arduino_nano", 0, 0), C("R1", "resistor", side * 200, r.y + 40)], wires: [wire("a", [r.x, r.y], [side * 200, r.y])] });
    assert.ok(net.arduino.reset, `lado ${side}`); assert.equal(net.pinNets[`NANO1:${S.SYMBOLS.arduino_nano.pins.indexOf(g)}`], "0");
  }
  const ground = (name) => { const p = pin(name, name[0] === "A" ? -1 : 1); return Net.generate({ components: [live, C("NANO1", "arduino_nano", 0, 0), C("G1", "ground", p.x, p.y)], wires: [] }).erc.map((e) => e.code); };
  assert.deepEqual(ground("A7"), []); assert.deepEqual(ground("D5"), ["ARDUINO_GND"]);
});

test("exemplo: o A7 lê o divisor, e o LED responde ao sensor", async () => {
  const d = scheme("ard_nano"), b = await start(d); assert.deepEqual(b.g.erc, []); assert.deepEqual(Object.keys(b.g.arduino.pins).sort(), ["a7", "d13", "d3"]);
  await b.run(0.5); const rows = () => [...b.text.matchAll(/Luz (\d+)  LED (\d+)/g)].map((m) => m.slice(1).map(Number));
  near(rows().at(-1)[0], 511, 2, "10k e 10k"); near(rows().at(-1)[1], 128, 2, "LED");
  d.components.find((c) => c.id === "R1").value = "90k"; const g = Net.generate(d); await b.sync.update({ ...options(g, d), arduino: g.arduino }); await b.run(1);
  near(rows().at(-1)[0], 102, 2, "90k e 10k"); near(rows().at(-1)[1], 230, 2, "mais escuro, mais forte");
  assert.ok(b.reads.every((r) => r.ch === 7));
  const net = b.g.arduino.pins.d3.toLowerCase(), t = b.time, v = b.curve(net); let high = 0, all = 0; for (let i = 1; i < t.length; i++) if (t[i] > 0.7) { all += t[i] - t[i - 1]; if (v[i] > 2.5) high += t[i] - t[i - 1]; } near(high / all, 230 / 255, 0.02, "PWM");
});

test("A6 e A7 mudando no modo rápido, e o digital neles não faz nada", async () => {
  const d = scheme("ard_nano"), b = await start(d, { fast: true }); await b.run(0.45); near(Number(/Luz (\d+)/.exec(b.text)[1]), 511, 6, "rápido");
  const { uno } = b.sync; assert.deepEqual([uno.pin("a7"), uno.level("a7"), uno.digital("a7")], [{ mode: "in", high: false }, false, false]); uno.setLevel("a7", true);
});

test("programas do Uno no Nano: Blink, LCD I2C e botão", async () => {
  let b = await start(asNano("ard_blink")); await b.run(0.6); assert.ok(b.edges.some((e) => e.pin === "d8" && !e.high && e.t > 0.4)); assert.ok(b.g.erc.every((e) => e.severity !== "error"));
  const d = asNano("ard_lcd_i2c"), g = Net.generate(d); assert.deepEqual(g.erc.filter((e) => /I2C/.test(e.code)), []);
  b = await start(d); let seen; const advance = b.sync.advance.bind(b.sync); b.sync.advance = async (dt) => { const r = await advance(dt); seen = r.parts || seen; return r; }; await b.run(1.3); assert.match(String.fromCharCode(...seen[0].cells.slice(0, 16)), /^LCD com I2C/);
  const button = asNano("ard_botao"); b = await start(button); await b.run(0.1); button.components.find((c) => c.id === "SW1").closed = true; const n = Net.generate(button); await b.sync.update({ ...options(n, button), arduino: n.arduino }); await b.run(0.3); assert.match(b.text, /Aperto 1/);
});

test("luz da placa no pino 13", async () => {
  const d = { components: [live, C("NANO1", "arduino_nano", 0, 0, { hex: hex("blink") })], wires: [] }, b = await start(d); await b.run(0.1);
  const l = Probe.create(d, b.g.pinNets).lamps(); assert.deepEqual(l.map((x) => [x.id, x.part]), [["NANO1", -2]]);
  assert.ok(l[0].level({ xData: b.time, kind: "tran", traces: Object.fromEntries([...b.cols].map(([n, c]) => [n, { data: c }])) }) > 0.9); assert.ok(S.SYMBOLS.arduino_nano.lamp);
});
