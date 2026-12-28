// Servo: o motor, a ligação pela netlist e a biblioteca Servo de verdade num Arduino emulado
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, hex } from "./arduino/board.mjs";
import { Servo } from "../../js/modulos/spice/arduino/pecas/servo.js";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`), View = require(`${dir}arduino/pecas/servo-view.js`);
require(`${dir}arduino/arduino-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const scheme = (change = () => {}) => { const d = structuredClone(Templates.getById("ard_servo").schematic); change(d); return d; };
const without = (pin) => (d) => { const p = S.getPinsWorld(d.components.find((c) => c.id === "SERVO1")).find((q) => q.name === pin); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === p.x && y === p.y)); };

async function start(data, { program, ...more } = {}) {
  const g = Net.generate(data), uno = data.components.find((c) => c.kind === "arduino_uno");
  const b = await board(null, { hex: program ? hex(program) : uno.hex, ...g.arduino, netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, data.components, g.pinNets), ...more });
  const advance = b.sync.advance.bind(b.sync);
  b.g = g; b.seen = [];
  b.sync.advance = async (dt) => { const got = await advance(dt); if (got.parts) { b.parts = got.parts; b.seen.push({ t: b.sync.time, v: got.parts[0] }); } return got; };
  return b;
}
// Um pulso a cada 20 ms, a partir de `from`
function pulses(s, us, count, from) { for (let k = 0; k < count; k++) { const t = from + k * 0.02; s.set("sig", true, t); s.set("sig", false, t + us * 1e-6); } return from + count * 0.02; }

test("motor: ângulo pela largura do pulso, na velocidade de um servo de verdade", () => {
  const s = new Servo(); let t = 0;
  for (const [us, angle] of [[544, 0], [1472, 90], [2400, 180], [1008, 45], [500, 0], [2600, 180]]) { t = pulses(s, us, 30, t); s.tick(t); near(s.angle, angle, 0.1, `${us} us`); }
  const u = new Servo(); u.angle = 0; pulses(u, 2400, 1, 0); u.tick(0.0024 + 0.06); near(u.angle, 30, 0.1, "60 ms a 500°/s");
});

test("motor: sem pulsos, ele para no caminho; larguras de outra coisa não valem", () => {
  const s = new Servo(); s.angle = 0; pulses(s, 2400, 1, 0); s.tick(1); near(s.angle, 50, 0.2, "só os 0,1 s depois do pulso"); assert.equal(s.view().pulse, 0);
  pulses(s, 100, 5, 1); pulses(s, 9000, 5, 1.2); s.tick(1.4); near(s.angle, 50, 0.2, "pulsos de 0,1 e 9 ms");
});

test("netlist: o fio do sinal fica fora do ngspice, a menos que haja outra peça nele; avisos", () => {
  let g = Net.generate(scheme());
  assert.deepEqual(g.erc, []);
  assert.deepEqual([Object.keys(g.arduino.light), Object.keys(g.arduino.pins)], [["d9"], ["d13"]]);
  assert.equal(g.arduino.parts[0].vss, "0"); assert.match(g.netlist, /^RSERVO1_VCC \S+ 0 500$/m);
  g = Net.generate(scheme((d) => d.components.push({ id: "R9", kind: "resistor", x: 140, y: 20, rot: 0, value: "1k" }, { id: "G9", kind: "ground", x: 140, y: 60, rot: 0 })));
  assert.ok(g.arduino.pins.d9 && !g.arduino.light.d9, JSON.stringify(g.arduino)); assert.match(g.netlist, /^RSERVO1_SIG /m);
  const codes = (change) => Net.generate(scheme(change)).erc.map((e) => e.code);
  assert.deepEqual(codes(without("VCC")), ["SERVO_POWER"]);
  assert.deepEqual(codes(without("SIG")), ["SERVO_SIG"]);
  assert.ok(codes((d) => { d.components = d.components.filter((c) => c.id !== "UNO1"); }).includes("PART_ARDUINO"));
});

test("exemplo: vai a 180° e volta, sem saltos, seguindo o programa", async () => {
  const b = await start(scheme()); await b.run(3.66);
  const at = b.seen.map((s) => [s.t, s.v.angle]), top = Math.max(...at.filter(([t]) => t > 1).map((x) => x[1])), last = at.at(-1)[1];
  assert.ok(top >= 178, `${top}`); assert.ok(last <= 8, `${last}`);
  assert.ok(at.every(([t, a], i) => !i || Math.abs(a - at[i - 1][1]) <= 500 * (t - at[i - 1][0]) + 1), "nunca mais rápido que o motor");
  const mid = at.find(([t]) => t >= 0.95); near(mid[1], 95, 6, "meio do caminho");
  assert.ok(b.points < 12000, `${b.points} pontos`);
});

test("write(90): 90°, e a curva do pino 9 tem o pulso de 1,47 ms", async () => {
  const b = await start(scheme(), { program: "servo" }); b.sync.parts[0].chip.angle = 10; await b.run(0.5);
  near(b.parts[0].angle, 90, 1, "ângulo"); near(b.parts[0].pulse, 1472, 5, "pulso");
  const v = b.curve(b.g.arduino.light.d9.toLowerCase()), up = b.time.findIndex((t, i) => t > 0.3 && v[i] > 2.5 && v[i - 1] < 2.5), down = b.time.findIndex((t, i) => i > up && v[i] < 2.5);
  near((b.time[down] - b.time[up]) * 1e6, 1472, 5, "largura na curva");
});

test("mudanças com tudo rodando: LED no mesmo fio, sem energia e de volta", async () => {
  const b = await start(scheme(), { program: "servo" }); await b.run(0.3);
  const change = async (d) => { const g = Net.generate(d); await b.sync.update({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets), arduino: g.arduino }); };
  await change(scheme((d) => d.components.push({ id: "R9", kind: "resistor", x: 140, y: 20, rot: 0, value: "1k" }, { id: "G9", kind: "ground", x: 140, y: 60, rot: 0 })));
  b.sync.parts[0].chip.angle = 0; await b.run(0.6); near(b.parts[0].angle, 90, 1, "pelo circuito");
  await change(scheme(without("VCC"))); b.sync.parts[0].chip.angle = 20; await b.run(0.8); assert.deepEqual([b.parts[0].power, b.parts[0].angle], [false, 20]);
  await change(scheme()); await b.run(1.2); assert.equal(b.parts[0].power, true); near(b.parts[0].angle, 90, 1, "de volta");
});

test("dois servos no mesmo pino andam juntos", async () => {
  const b = await start(scheme((d) => { d.components.push({ id: "SERVO2", kind: "servo", x: 320, y: 200, rot: 0 }, { id: "G5", kind: "ground", x: 240, y: 180, rot: 0 }, { id: "L5", kind: "net_label", x: 240, y: 200, rot: 0, name: "5V" }); d.wires.push({ id: "x", points: [[140, 20], [140, 220], [240, 220]] }); }), { program: "servo" });
  assert.deepEqual(Object.keys(b.g.arduino.light), ["d9"]);
  b.sync.parts.forEach((p, i) => { p.chip.angle = i * 180; }); await b.run(0.5);
  assert.deepEqual(b.parts.map((p) => Math.round(p.angle)), [90, 90]);
});

test("desenho: sentido do braço e texto", () => {
  assert.equal(View.turn(90), "rotate(-90 30 0)");
  assert.deepEqual([View.text({ power: true, angle: 44.6 }), View.text({ power: false, angle: 44.6 })], ["45°", ""]);
});
