// HC-SR04: o tempo do eco, a distância mudando com tudo rodando, e o ECHO passando pelo circuito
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
const scheme = (change = () => {}) => { const d = structuredClone(Templates.getById("ard_ultrassom").schematic); change(d); return d; };
const without = (pin) => (d) => { const p = S.getPinsWorld(d.components.find((c) => c.id === "SONAR1")).find((q) => q.name === pin); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === p.x && y === p.y)); };
const led = (d) => d.components.push({ id: "R9", kind: "resistor", x: 140, y: 60, rot: 0, value: "1k" }, { id: "G9", kind: "ground", x: 140, y: 100, rot: 0 }); // no fio do ECHO
const at = (distance, clear = false) => (d) => Object.assign(d.components.find((c) => c.id === "SONAR1"), { distance, clear });
const options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });

async function start(data, more = {}) {
  const g = Net.generate(data), b = await board(null, { hex: data.components.find((c) => c.kind === "arduino_uno").hex, ...g.arduino, ...options(g, data), ...more });
  b.g = g;
  b.cm = () => [...b.text.matchAll(/Distancia: ([\d.]+) cm|(Nada)/g)].map((m) => (m[2] ? null : Number(m[1])));
  return b;
}
const widths = (b, node, from = 0) => { const t = b.time, v = b.curve(node.toLowerCase()), out = []; let up = 0; for (let i = 1; i < t.length; i++) { if (v[i] > 2.5 && v[i - 1] <= 2.5) up = t[i]; if (v[i] <= 2.5 && v[i - 1] > 2.5 && up > from) out.push((t[i] - up) * 1e6); } return out; };

test("netlist: TRIG e ECHO fora do ngspice, avisos e limites da distância", () => {
  let g = Net.generate(scheme());
  assert.deepEqual(g.erc, []);
  assert.deepEqual([Object.keys(g.arduino.light).sort(), Object.keys(g.arduino.pins)], [["d10", "d9"], ["d13"]]);
  assert.deepEqual(g.arduino.parts[0].set, { distance: 50, clear: false });
  g = Net.generate(scheme(led));
  assert.ok(g.arduino.pins.d9 && !g.arduino.light.d9 && g.arduino.parts[0].pins.echo.node, JSON.stringify(g.arduino));
  const codes = (change) => Net.generate(scheme(change)).erc.map((e) => e.code);
  assert.deepEqual(codes(without("VCC")), ["SONAR_POWER"]);
  assert.deepEqual(codes(without("TRIG")), ["SONAR_TRIG"]);
  assert.deepEqual(codes(without("ECHO")), ["SONAR_ECHO"]);
  assert.deepEqual([9999, 0.5, "abc"].map((x) => Net.generate(scheme(at(x))).arduino.parts[0].set.distance), [400, 2, 50]);
});

test("a primeira leitura já vale; a distância muda sem recomeçar o circuito", async () => {
  const b = await start(scheme());
  await b.run(0.6); const first = b.cm(); assert.ok(first.length >= 2);
  for (const cm of first) near(cm, 50, 1, "50 cm");
  const w = widths(b, b.g.arduino.light.d9); near(w[0], 2 * 50 / 34300 * 1e6, 5, "largura do ECHO, em us"); near(widths(b, b.g.arduino.light.d10)[0], 10, 4, "pulso no TRIG, em us");
  const again = b.restarts;
  for (const [set, want] of [[{ distance: 200 }, 200], [{ distance: 5 }, 5], [{ distance: 400 }, 400], [{ clear: true }, null], [{ clear: false, distance: 30 }, 30]]) {
    b.sync.setPart("SONAR1", set); await b.run(b.sync.time + 0.5);
    const got = b.cm().at(-1); if (want === null) assert.equal(got, null); else near(got, want, Math.max(0.6, want * 0.015), `${want} cm`);
  }
  assert.equal(b.restarts, again);
});

test("com um resistor no fio, o ECHO chega pelo circuito com a mesma medida", async () => {
  const b = await start(scheme((d) => { led(d); at(80)(d); })); await b.run(0.6);
  assert.ok(b.cm().length >= 2, b.text); for (const cm of b.cm()) near(cm, 80, 1.4, "80 cm");
  near(widths(b, b.g.arduino.pins.d9)[0], 2 * 80 / 34300 * 1e6, 8, "largura no circuito");
  near(Math.max(...b.curve(b.g.arduino.pins.d9.toLowerCase())), 5 * 1000 / 1025, 0.01, "a saída tem resistência");
});

test("mudar os fios, tirar a energia e reiniciar com tudo rodando", async () => {
  const b = await start(scheme()); await b.run(0.3);
  const change = async (d) => { const g = Net.generate(d); await b.sync.update({ ...options(g, d), arduino: g.arduino }); };
  const last = async (s) => { await b.run(b.sync.time + s); return b.cm().at(-1); };
  await change(scheme((d) => { led(d); at(120)(d); })); near(await last(0.5), 120, 2, "passou para o circuito");
  await change(scheme(at(20))); near(await last(0.5), 20, 0.6, "voltou ao fio direto");
  await change(scheme(without("VCC"))); assert.equal(await last(0.6), null, "sem energia");
  await change(scheme(at(60))); near(await last(0.6), 60, 1, "energia de volta");
  b.sync.boot(); near(await last(0.4), 60, 1, "depois de reiniciar");
});

test("modo rápido mede igual; o sensor ignora disparos curtos e durante a medida", async () => {
  const b = await start(scheme(at(100)), { fast: true }); await b.run(0.5); for (const cm of b.cm()) near(cm, 100, 1.6, "rápido");
  const chip = b.sync.parts[0].chip, { uno } = b.sync, wait = (us) => uno.run(uno.cpu.cycles + us * 16), pulse = (us) => { chip.trigger(true); wait(us); chip.trigger(false); };
  wait(60000); chip.reset(); pulse(3); wait(800); assert.equal(chip.state.high, false, "3 us é pouco");
  pulse(12); wait(300); pulse(12); wait(400); assert.equal(chip.state.high, true); const from = uno.cpu.cycles; while (chip.state.high) uno.run(uno.cpu.cycles + 16);
  assert.ok((uno.cpu.cycles - from) / 16 < 5831, "o segundo disparo não estica a medida");
});

test("a cópia do emulador leva o sensor junto", async () => {
  const b = await start(scheme(at(50))), { uno } = b.sync, chip = b.sync.parts[0].chip; await b.go(1e-3);
  while (!chip.state.high) uno.run(uno.cpu.cycles + 16);
  const copy = uno.save(), end = () => { while (chip.state.high) uno.run(uno.cpu.cycles + 16); return uno.cpu.cycles; }, a = end();
  uno.load(copy); assert.equal(chip.state.high, true); assert.equal(end(), a);
});
