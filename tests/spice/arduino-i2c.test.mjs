// I2C: o barramento, o LCD de dois fios e a tela OLED, com as bibliotecas de verdade
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, hex } from "./arduino/board.mjs";
import { Ssd1306 } from "../../js/modulos/spice/arduino/pecas/ssd1306.js";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`), { lit } = require(`${dir}arduino/pecas/oled-view.js`), { glyph } = require(`${dir}arduino/pecas/lcd-view.js`);
require(`${dir}arduino/arduino-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const scheme = (id, change = () => {}) => { const d = structuredClone(Templates.getById(id).schematic); change(d); return d; };
const without = (ref, pin) => (d) => { const p = S.getPinsWorld(d.components.find((c) => c.id === ref)).find((q) => q.name === pin); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === p.x && y === p.y)); };
const options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });
const lines = (v) => [0, 16].map((k) => String.fromCharCode(...v.cells.slice(k, k + 16)));
async function start(data, { program, ...more } = {}) {
  const g = Net.generate(data), b = await board(null, { hex: program ? hex(program) : data.components.find((c) => c.kind === "arduino_uno").hex, ...g.arduino, ...options(g, data), ...more });
  const advance = b.sync.advance.bind(b.sync); b.g = g; b.frames = 0;
  b.sync.advance = async (dt) => { const got = await advance(dt); if (got.parts) { b.parts = got.parts; b.frames++; } return got; };
  return b;
}
// O LCD e o OLED no mesmo barramento
const both = (d) => { d.components.push({ id: "OLED1", kind: "oled", x: 0, y: 500, rot: 0, other: false }, { id: "G5", kind: "ground", x: -120, y: 480, rot: 0 }, { id: "L5", kind: "net_label", x: -120, y: 500, rot: 0, name: "5V" }); d.wires.push({ id: "x1", points: [[-140, 340], [-140, 520], [-120, 520]] }, { id: "x2", points: [[-160, 320], [-160, 540], [-120, 540]] }); };

test("netlist: os dois fios no emulador, também com pull-ups; avisos e endereços", () => {
  for (const id of ["ard_lcd_i2c", "ard_oled"]) { const g = Net.generate(scheme(id)); assert.deepEqual(g.erc, [], id); assert.deepEqual([Object.keys(g.arduino.light).sort(), Object.keys(g.arduino.pins)], [["a4", "a5"], ["d13"]]); }
  const pulls = Net.generate(scheme("ard_oled", (d) => { d.components.push({ id: "R9", kind: "resistor", x: -160, y: 180, rot: 0, value: "4.7k" }, { id: "L9", kind: "net_label", x: -160, y: 220, rot: 0, name: "5V" }); d.wires = d.wires.map((w) => w); }));
  assert.ok(pulls.arduino, "não quebra");
  const codes = (id, change) => Net.generate(scheme(id, change)).erc.map((e) => e.code);
  assert.deepEqual(codes("ard_lcd_i2c", without("LCD1", "VCC")), ["I2C_POWER"]);
  assert.deepEqual(codes("ard_oled", without("OLED1", "SDA")), ["I2C_PINS"]);
  const swapped = (d) => { const u = d.components.find((c) => c.kind === "oled"), [scl, sda] = ["SCL", "SDA"].map((n) => S.getPinsWorld(u).find((p) => p.name === n).y); for (const w of d.wires) for (const p of w.points) if (p[1] === scl) p[1] = sda; else if (p[1] === sda) p[1] = scl; };
  assert.deepEqual(codes("ard_oled", swapped), ["I2C_PINS"]);
  assert.deepEqual([false, true].map((other) => S.SYMBOLS.lcd_i2c.addressOf({ other })), [0x27, 0x3f]);
  assert.equal(S.SYMBOLS.oled.summary(S.knobsOf({ kind: "oled", other: true })), "0x3D");
});

test("barramento: acha os endereços, lê de volta e leva o tempo de cada bit", async () => {
  const b = await start(scheme("ard_lcd_i2c", both), { program: "i2c" }); await b.run(0.2, 0.01);
  assert.match(b.text, /^0x27\r\n0x3C\r\nlido 8\r\nus \d+\r\nfim/, b.text);
  const us = Number(/us (\d+)/.exec(b.text)[1]), least = (31 * 9 + 2) / 0.4; assert.ok(us > least && us < least + 31 * 12, `31 bytes a 400 kHz, mais a interrupção de cada um: ${us} us`);
  const scl = b.curve(b.g.arduino.light.a5.toLowerCase()), t = b.time, rises = []; for (let i = 1; i < t.length && rises.length < 40; i++) if (scl[i] > 2.5 && scl[i - 1] < 2.5) rises.push(t[i]);
  const gaps = rises.slice(1).map((x, i) => (x - rises[i]) * 1e6).filter((x) => x > 9 && x < 11); assert.ok(gaps.length > 25, `SCL a 100 kHz: ${rises.slice(0, 12).map((x) => (x * 1e6).toFixed(1))}`);
});

test("LCD I2C: texto, tempo e luz", async () => {
  const b = await start(scheme("ard_lcd_i2c")); await b.run(2.4);
  assert.deepEqual(lines(b.parts[0]), ["LCD com I2C     ", "Tempo: 2 s      "]);
  assert.deepEqual([b.parts[0].light, b.parts[0].drive, b.parts[0].power], [1, 4.4, true]);
  assert.ok(b.points < 40000, `${b.points}`);
});

test("endereço errado e falta de energia: nada aparece; trocar de volta e reiniciar resolve", async () => {
  const b = await start(scheme("ard_lcd_i2c", (d) => { d.components.find((c) => c.id === "LCD1").other = true; })); await b.run(1.3);
  assert.deepEqual([b.parts[0].blocks, lines(b.parts[0])[0]], [true, " ".repeat(16)], "só a primeira linha cheia, como na placa");
  b.sync.setPart("LCD1", { address: 0x27 }); b.sync.boot(); await b.run(b.sync.time + 1.3); assert.match(lines(b.parts[0])[0], /^LCD com I2C/);
  const d = scheme("ard_lcd_i2c", without("LCD1", "VCC")), g = Net.generate(d); await b.sync.update({ ...options(g, d), arduino: g.arduino }); await b.run(b.sync.time + 0.1);
  assert.deepEqual([b.parts[0].power, b.parts[0].light], [false, 0]);
});

test("OLED com a biblioteca da Adafruit: letras, moldura e bolinha nos pontos certos", async () => {
  const b = await start(scheme("ard_oled")); await b.run(0.35); const v = b.parts[0], at = (x, y) => lit(v.dots, x, y);
  assert.ok(v.glow > 0.8, `${v.glow}`);
  for (let x = 0; x < 128; x++) assert.ok(at(x, 34) && at(x, 63), `moldura em ${x}`); for (let y = 34; y < 64; y++) assert.ok(at(0, y) && at(127, y)); assert.ok(!at(3, 33) && !at(1, 36));
  const row = (x0, y0, size) => Array.from({ length: 7 }, (_, y) => Array.from({ length: 5 }, (_, x) => (at(x0 + x * size, y0 + y * size) ? "#" : ".")).join("")), font = (c) => { const g = glyph(c.charCodeAt(0), []); return Array.from({ length: 7 }, (_, y) => g.map((k) => ((k >> y) & 1 ? "#" : ".")).join("")); };
  assert.deepEqual(row(0, 0, 2), font("P")); assert.deepEqual(row(24, 20, 1), font("o"));
  let x = 0, n = 0; for (let i = 1; i < 127; i++) if (at(i, 49)) { x += i; n++; } assert.equal(n, 13, "largura da bolinha"); assert.equal((x / n - 8) % 4, 0);
  const before = b.frames; await b.run(0.7); assert.ok(b.frames > before + 4, "a tela se mexe");
});

test("os dois displays no mesmo barramento, e a cópia do emulador no meio de um byte", async () => {
  const b = await start(scheme("ard_lcd_i2c", both)); await b.run(1.3); assert.match(lines(b.parts.find((p) => p.kind === "lcd_i2c"))[0], /^LCD com I2C/); assert.equal(b.parts.find((p) => p.kind === "oled").glow, 0);
  const { uno } = b.sync, mail = () => uno.mail.map((m) => m.value).join(); uno.mail.length = 0;
  while (!uno.mail.length) uno.run(uno.cpu.cycles + 160); uno.run(uno.cpu.cycles + 500); const copy = uno.save(), from = uno.cpu.cycles; uno.run(from + 40000); const a = mail(); uno.load(copy); uno.run(from + 40000); assert.equal(mail(), a); assert.ok(a.split(",").length > 5);
});

/* ---------- controlador da tela ---------- */
function screen() { const s = new Ssd1306(); s.power = true; const send = (...v) => { s.byte(-1); v.forEach((x) => s.byte(x)); }; send(0, 0x8d, 0x14, 0xaf, 0xa1, 0xc8); return { s, cmd: (...v) => send(0, ...v), data: (...v) => send(0x40, ...v), at: (x, y) => lit(s.view().dots, x, y) }; }
test("SSD1306: janelas, modos de endereço, espelhos e inversão", () => {
  const { s, cmd, data, at } = screen();
  cmd(0x20, 0, 0x21, 10, 11, 0x22, 2, 3); data(1, 2, 4, 8, 0x80); // quatro bytes na janela, e volta ao começo
  assert.deepEqual([s.ram[2 * 128 + 10], s.ram[2 * 128 + 11], s.ram[3 * 128 + 10], s.ram[3 * 128 + 11]], [0x80, 2, 4, 8]);
  assert.ok(at(10, 23) && at(11, 17) && at(10, 26) && at(11, 27) && !at(12, 17));
  cmd(0x20, 1, 0x21, 50, 60, 0x22, 0, 1); data(1, 2, 3); assert.deepEqual([s.ram[50], s.ram[178], s.ram[51]], [1, 2, 3], "de cima para baixo");
  cmd(0x20, 2, 0xb5, 0x0f, 0x17); data(0xff, 1); assert.deepEqual([s.ram[5 * 128 + 127], s.ram[5 * 128]], [0xff, 1], "só na página");
  cmd(0xa0); assert.ok(at(127 - 11, 17)); cmd(0xa1, 0xc0); assert.ok(at(11, 63 - 17)); cmd(0xc8, 0x48); assert.ok(at(11, 9), "primeira linha 8"); cmd(0x40);
  cmd(0xa7); assert.ok(!at(11, 17) && at(12, 17)); cmd(0xa6, 0xa5); assert.ok(at(100, 60)); cmd(0xa4, 0x81, 0); assert.equal(s.view().glow, 0.4);
  cmd(0xa8, 31); cmd(0xa5); assert.ok(at(0, 31) && !at(0, 32)); cmd(0xae); assert.equal(s.view().glow, 0); s.byte(-1); for (const v of [0x80, 0xaf, 0x80, 0xa4, 0x40, 9]) s.byte(v); assert.equal(s.on, true, "um controle por byte");
});
test("SSD1306: rolagem", () => {
  const { s, cmd, data } = screen(); cmd(0x20, 0, 0x21, 0, 127, 0x22, 0, 7); data(0xff);
  cmd(0x26, 0, 0, 7, 0, 0, 0xff, 0x2f); for (let k = 0; k <= 10; k++) s.tick(1 + k * 0.0201); assert.equal([...s.ram.slice(0, 128)].indexOf(0xff), 10, "um ponto a cada 2 quadros"); cmd(0x2e); s.tick(5); assert.equal([...s.ram.slice(0, 128)].indexOf(0xff), 10);
  cmd(0x27, 0, 0, 7, 0, 0, 0xff, 0x2f); s.tick(6); s.tick(6.021); s.tick(6.041); assert.equal([...s.ram.slice(0, 128)].indexOf(0xff), 8);
});
