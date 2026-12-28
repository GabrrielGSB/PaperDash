// LCD 16×2: o controlador, a ligação pela netlist, o contraste e a luz, e a LiquidCrystal de verdade num Arduino emulado
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, hex } from "./arduino/board.mjs";
import { Lcd1602 } from "../../js/modulos/spice/arduino/pecas/lcd1602.js";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`), View = require(`${dir}arduino/pecas/lcd-view.js`);
require(`${dir}arduino/arduino-examples.js`);

const lines = (v) => [0, 16].map((k) => String.fromCharCode(...v.cells.slice(k, k + 16)));
const scheme = (change = () => {}) => { const d = structuredClone(Templates.getById("ard_lcd").schematic); change(d); return d; };
// O circuito do exemplo com outro programa, ou mudado; b.lcd: o último estado que saiu do Worker
async function start(data, { program, ...more } = {}) {
  const g = Net.generate(data), uno = data.components.find((c) => c.kind === "arduino_uno");
  const b = await board(null, { hex: program ? hex(program) : uno.hex, ...g.arduino, netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, data.components, g.pinNets), ...more });
  const advance = b.sync.advance.bind(b.sync);
  b.g = g; b.seen = [];
  b.sync.advance = async (dt) => { const got = await advance(dt); if (got.parts) { b.lcd = got.parts[0]; b.seen.push({ t: b.sync.time, v: b.lcd }); } return got; };
  return b;
}
const field = (id, k, v) => (d) => { d.components.find((c) => c.id === id)[k] = v; };

/* ---------- controlador ---------- */
function chip() {
  const c = new Lcd1602(); let t = 1; c.levels.rw = false;
  const put = (byte, rs) => { c.set("rs", !!rs, t); for (let i = 0; i < 8; i++) c.set(`d${i}`, !!(byte & (1 << i)), t); c.set("e", true, t); t += 1e-6; c.set("e", false, t); };
  return { c, cmd: (b) => { put(b); t += 2e-3; }, text: (s) => { for (const x of s) { put(x.charCodeAt(0), true); t += 5e-5; } }, soon: (b, rs) => { put(b, rs); t += 5e-6; } };
}

test("controlador em 8 bits: memória de duas linhas, sentido, deslocamento e desenhos", () => {
  const { c, cmd, text } = chip();
  assert.equal(c.view().blocks, true, "ligado e sem configurar: a primeira linha cheia");
  cmd(0x38); cmd(0x0c); cmd(0x01); cmd(0x06);
  text("Oi"); cmd(0xc0 + 14); text("fim");
  assert.deepEqual(lines(c.view()), ["Oi              ", "              fi"]);
  cmd(0x18); assert.deepEqual(lines(c.view()), ["i               ", "             fim"], "a tela anda para a esquerda");
  cmd(0x02); assert.equal(c.offset, 0);
  cmd(0x80 + 39); text("XY"); assert.equal(c.ram[0x27], 88); assert.equal(c.ram[0x40], 89, "do fim da primeira linha para a segunda");
  cmd(0x80 + 5); cmd(0x04); text("abc"); assert.equal(lines(c.view())[0].slice(3, 6), "cba"); cmd(0x06);
  cmd(0x40 + 8); text("\x1f\x11\x1f"); assert.deepEqual([...c.cg.slice(8, 11)], [31, 17, 31]);
  cmd(0x0f); cmd(0xc0 + 3); const v = c.view(); assert.deepEqual([v.at, v.cursor, v.blink], [19, true, true]);
  cmd(0x08); assert.ok(c.view().cells.every((x) => x === 0x20), "desligada, a memória fica");
  cmd(0x0c); assert.match(lines(c.view())[0], /^Oi/);
});

test("controlador: ocupado, ele perde o que chega; em leitura, não escreve", () => {
  const { c, cmd, text, soon } = chip();
  cmd(0x38); cmd(0x0c); cmd(0x01);
  soon(65, true); soon(66, true); assert.match(lines(c.view())[0], /^A {15}$/, "o B veio 5 us depois");
  c.levels.rw = true; cmd(0x01); c.levels.rw = false; text("C"); assert.match(lines(c.view())[0], /^AC/);
});

/* ---------- netlist ---------- */
test("os fios que só ligam o LCD não vão ao ngspice; um LED no mesmo fio leva só aquele", () => {
  let g = Net.generate(scheme());
  assert.deepEqual(g.erc, []);
  assert.deepEqual(Object.keys(g.arduino.light).sort(), ["d11", "d12", "d2", "d3", "d4", "d5"]);
  assert.deepEqual(Object.keys(g.arduino.pins), ["d13"]);
  assert.deepEqual([g.arduino.parts[0].pins.rs, g.arduino.parts[0].pins.rw, g.arduino.parts[0].pins.d0], [{ pin: "d12" }, { node: "0" }, {}]);
  for (const n of Object.values(g.arduino.light)) assert.doesNotMatch(g.netlist, new RegExp(`\\b${n}\\b`));
  g = Net.generate(scheme((d) => { d.components.push({ id: "R9", kind: "resistor", x: 200, y: 80, rot: 0, value: "1k" }, { id: "G9", kind: "ground", x: 200, y: 120, rot: 0 }); }));
  assert.ok(g.arduino.pins.d4 && !g.arduino.light.d4 && g.arduino.light.d5, JSON.stringify(g.arduino));
});

test("avisos: sem alimentação, V0 solto, RW solto, sem Arduino", () => {
  const without = (pin) => (d) => { const p = S.getPinsWorld(d.components.find((c) => c.id === "LCD1")).find((q) => q.name === pin); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === p.x && y === p.y)); };
  const codes = (change) => Net.generate(scheme(change)).erc.map((e) => e.code);
  assert.deepEqual(codes(without("VDD")), ["LCD_POWER"]);
  assert.ok(codes(without("V0")).includes("LCD_V0"));
  assert.deepEqual(codes(without("RW")), ["LCD_RW"]);
  assert.ok(codes((d) => { d.components = d.components.filter((c) => c.id !== "UNO1"); }).includes("PART_ARDUINO"));
  const tran = scheme(field("SIM", "analysisType", "tran")), g = Net.generate(tran);
  assert.deepEqual(Object.keys(g.arduino.light), [], "fora do tempo real, os pinos seguem no circuito");
});

/* ---------- no circuito ---------- */
test("exemplo: texto, coração e tempo; a curva dos fios vem do programa", async () => {
  const b = await start(scheme());
  await b.go(5e-4); assert.equal(b.lcd.blocks, true, "antes da configuração");
  await b.run(1.35);
  assert.deepEqual(lines(b.lcd), ["Ola, PaperDash \0 ".slice(0, 16), "Tempo: 1 s      "]);
  assert.deepEqual(b.lcd.cg.slice(0, 8), [0, 10, 31, 31, 14, 4, 0, 0]);
  assert.ok(b.lcd.drive > 4.4 && b.lcd.drive < 4.7, `${b.lcd.drive} V de contraste`);
  assert.ok(b.lcd.light > 0.8, `luz ${b.lcd.light}`);
  const net = b.g.arduino.light.d11, e = b.curve(net.toLowerCase()), rises = e.filter((v, i) => i && v > 2.5 && e[i - 1] < 2.5).length;
  assert.equal(e.length, b.time.length); assert.ok(e.every((v) => v === 0 || v === 5));
  assert.ok(b.time.every((t, i) => !i || t >= b.time[i - 1] - 1e-12), "o tempo não volta");
  const bytes = 3 + 1 + 9 + 14 + 1; // configuração, desenho e a primeira linha
  assert.ok(rises > bytes * 2, `${rises} pulsos no E`);
  assert.ok(b.points < 12000, `${b.points} pontos: os pulsos não pesam no ngspice`);
});

test("LiquidCrystal inteira, etapa por etapa", async () => {
  const b = await start(scheme(), { program: "lcd" }), at = {};
  while (b.sync.time < 0.7 && !b.text.includes("8")) { await b.go(2e-3); const n = b.text.trim().split(/\s+/).at(-1); if (n && !at[n]) { await b.go(2e-3); at[n] = b.lcd; } }
  const row = (n) => lines(at[n]);
  assert.deepEqual(row(1), ["Linha de cima   ", "   -12.50       "]);
  assert.deepEqual([at[2].cursor, at[2].blink, at[2].at], [true, true, 25]);
  assert.deepEqual(row(3), ["nha de cima     ", " -12.50         "]); assert.equal(at[3].blink, false);
  assert.deepEqual(row(4), ["23\u00dfC           \x07", " ".repeat(16)]); assert.deepEqual(at[4].cg.slice(56), [4, 14, 21, 4, 4, 4, 4, 0]);
  assert.equal(row(5)[0], "      cba       ");
  assert.equal(row(6)[1], "           12345"); 
  assert.ok(at[7].cells.every((c) => c === 0x20));
  assert.match(row(8)[0], /^a\u00c3\u00a7\u00c3\u00a3o/, "os acentos viram duas letras cada, como na placa");
});

test("contraste, luz e reinício; um LED no fio não atrapalha", async () => {
  const b = await start(scheme(field("R1", "value", "22k")));
  await b.run(0.2); assert.ok(View.looks(b.lcd).text === 0, `apagado: ${b.lcd.drive} V`);
  const c = scheme((d) => { d.components.push({ id: "R9", kind: "resistor", x: 200, y: 80, rot: 0, value: "1k" }, { id: "G9", kind: "ground", x: 200, y: 120, rot: 0 }); d.wires = d.wires.filter((w) => !w.points.some(([x, y]) => x === 640 && y === 240)); }), g = Net.generate(c);
  await b.sync.update({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, c.components, g.pinNets), arduino: g.arduino });
  await b.run(0.45);
  assert.match(lines(b.lcd)[0], /^Ola, PaperDash/, "o texto fica ao mudar o circuito");
  assert.ok(View.looks(b.lcd).text > 0.25); assert.ok(b.lcd.light < 0.1, "K solto: a luz apaga");
  b.sync.boot(); const n = b.seen.length; for (let k = 0; k < 20; k++) await b.go(1e-3); await b.run(0.75);
  assert.match(lines(b.lcd)[1], /^Tempo: 0 s/); assert.ok(b.seen.slice(n).some((s) => /^ +$/.test(lines(s.v)[0])), "ele limpa a tela ao reiniciar");
});

test("modo rápido e passo a passo mostram o mesmo", async () => {
  const b = await start(scheme(), { fast: true }); await b.run(0.3);
  assert.deepEqual(lines(b.lcd), ["Ola, PaperDash \0", "Tempo: 0 s      "]);
});

/* ---------- desenho ---------- */
test("letras: cada código da tela tem a forma certa", () => {
  const rows = (code, cg = Array(64).fill(0)) => { const g = View.glyph(code, cg); return Array.from({ length: 8 }, (_, y) => g.map((c) => ((c >> y) & 1 ? "#" : ".")).join("")); };
  assert.deepEqual(rows(65).slice(0, 7), [".###.", "#...#", "#...#", "#...#", "#####", "#...#", "#...#"]);
  assert.deepEqual(rows(0, [0, 10, 31, 31, 14, 4, 0, 0, ...Array(56).fill(0)]).slice(1, 6), [".#.#.", "#####", "#####", ".###.", "..#.."]);
  assert.deepEqual(rows(0xdf).slice(0, 3), ["###..", "#.#..", "###.."]);
  for (let c = 0x21; c < 0x80; c++) assert.ok(View.glyph(c, []).some(Boolean), `0x${c.toString(16)}`);
  for (let c = 0xa1; c < 0xfe; c++) { const g = View.glyph(c, []); assert.equal(g.length, 5); assert.ok(g.some(Boolean), `0x${c.toString(16)}`); }
  assert.ok(View.glyph(0xff, []).every((x) => x === 255));
  const v = { cells: Array(32).fill(0x20), cg: [], at: 3, cursor: true, blink: false, blocks: false };
  assert.equal(View.dots(v).split("M").length - 1, 5); assert.equal(View.dots({ ...v, blocks: true, cursor: false }).split("M").length - 1, 16 * 40);
});
