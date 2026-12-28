// Arduino Mega: o ATmega2560 contra o cabeçalho e as ferramentas do compilador, um programa que usa o que só ele tem, e a placa no circuito
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { board, hex, Uno, F } from "./arduino/board.mjs";
import { CONFIG } from "../../js/modulos/spice/arduino/arduino-core.js";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/", ard = `${dir}arduino/`;
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${ard}arduino-examples.js`);
const Chips = require(`${ard}avr-chips.js`), { mega: Map2560 } = require(`${ard}atmega328p-map.js`), D = require(`${ard}arduino-dwarf.js`), E = require(`${ard}arduino-elf.js`), Dis = require(`${ard}avr-disasm.js`), Mem = require(`${ard}arduino-memory.js`), B = require(`${ard}arduino-breaks.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const file = (n) => new URL(`arduino/${n}`, import.meta.url), elf = (n) => new Uint8Array(readFileSync(file(`${n}.elf`)));
const root = join(process.env.PAPERDASH_ARDUINO_DIR || join(homedir(), ".paperdash-arduino"), "data/packages/arduino/tools/avr-gcc"), skip = !existsSync(root) && "o compilador não está instalado", home = skip || join(root, readdirSync(root)[0]);
const tool = (n, args) => execFileSync(join(home, "bin", process.platform === "win32" ? `${n}.exe` : n), args, { encoding: "latin1", maxBuffer: 1e8 });
const mega = (n, more = {}) => new Uno(hex(n), { chip: "m2560", ...more });

/* ---------- o chip ---------- */
test("interrupções nos endereços do iomxx0_1.h", { skip }, () => {
  const text = readFileSync(join(home, "avr/include/avr/iomxx0_1.h"), "utf8"), at = (name) => 2 * Number(new RegExp(`#define\\s+${name}_vect\\s+_VECTOR\\((\\d+)\\)`).exec(text)[1]), c = CONFIG.m2560;
  c.timers.forEach((t, n) => { assert.equal(t.ovfInterrupt, at(`TIMER${n}_OVF`), `${n}`); for (const ch of t.OCRC ? "ABC" : "AB") assert.equal(t[`comp${ch}Interrupt`], at(`TIMER${n}_COMP${ch}`), `${n}${ch}`); if (t.OCRC) assert.equal(t.captureInterrupt, at(`TIMER${n}_CAPT`)); });
  c.usarts.forEach((u, n) => assert.deepEqual([u.rxCompleteInterrupt, u.dataRegisterEmptyInterrupt, u.txCompleteInterrupt], [at(`USART${n}_RX`), at(`USART${n}_UDRE`), at(`USART${n}_TX`)]));
  assert.deepEqual([c.adc.adcInterrupt, c.watchdog.watchdogInterrupt, c.eeprom.eepromReadyInterrupt, c.spi.spiInterrupt, c.twi.twiInterrupt], ["ADC", "WDT", "EE_READY", "SPI_STC", "TWI"].map(at));
  const ext = Object.values(c.ports).flatMap((p) => p.externalInterrupts).filter(Boolean); assert.deepEqual(ext.map((x) => x.interrupt), [0, 1, 2, 3, 4, 5, 6, 7].map((n) => at(`INT${n}`)));
  for (const p of Object.values(c.ports)) if (p.pinChange) assert.equal(p.pinChange.pinChangeInterrupt, at(`PCINT${p.pinChange.PCIE}`));
});

test("registradores e bits iguais aos do cabeçalho, sem faltar nenhum", { skip }, () => {
  const text = readFileSync(join(home, "avr/include/avr/iomxx0_1.h"), "utf8"), regs = new Map(), bits = new Map();
  for (const [, name, kind, addr] of text.matchAll(/^#\s*define\s+(\w+)\s+_SFR_(IO8|IO16|MEM8|MEM16)\s*\((0[xX][0-9A-Fa-f]+)\)/gm)) regs.set(name, Number(addr) + (kind.startsWith("IO") ? 0x20 : 0));
  for (const [, name, n] of text.matchAll(/^#\s*define\s+([A-Z][A-Z0-9]*)\s+([0-7])\s*$/gm)) bits.set(name, Number(n));
  const all = Map2560.GROUPS.flatMap((g) => g.regs), seen = new Set(), wrong = [];
  for (const r of all) {
    if ((regs.get(r.name) ?? regs.get(`${r.name}W`)) !== r.addr) wrong.push(`${r.name}: 0x${r.addr.toString(16)}`);
    assert.ok(!seen.has(r.addr), r.name); seen.add(r.addr); if (r.wide) seen.add(r.addr + 1);
    assert.ok(r.text, r.name);
    for (const b of r.bits || []) if (b) { if (r.name !== "TWAMR" && bits.has(b.name) && bits.get(b.name) !== b.bit) wrong.push(`${r.name}.${b.name}`); if (!b.text) wrong.push(`${r.name}.${b.name} sem texto`); if (!bits.has(b.name) && !/^(PORT|PIN|DD)[A-L]\d$/.test(b.name)) wrong.push(`${b.name} não existe`); }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual([...regs].filter(([, a]) => !seen.has(a) && (a < 0x5d || a > 0x5f)).map(([n, a]) => `${n} 0x${a.toString(16)}`), [], "faltam no mapa");
  assert.equal(new Set(Map2560.ALL.map((r) => r.id)).size, Map2560.ALL.length);
});

test("os 70 pinos: cada um numa porta, sem repetir", () => {
  const { pins } = Chips.m2560, all = Object.values(pins).map((p) => p.join("")); assert.equal(all.length, 70); assert.equal(new Set(all).size, 70);
  assert.deepEqual([pins.d13, pins.d21, pins.d53, pins.a15, pins.d4], [["B", 7], ["D", 0], ["B", 0], ["K", 7], ["G", 5]]);
});

test("programa que só cabe no Mega: Flash além de 128 KB, 8 KB de SRAM, seriais, pinos, PWM, interrupções, ADC", () => {
  const u = mega("mega"), text = () => String.fromCharCode(...u.serial); u.guess = Array.from({ length: 16 }, (_, i) => i * 10);
  let pulsed = false;
  while (u.cpu.cycles < F && !text().includes("fim")) { u.run(u.cpu.cycles + 8000); if (!pulsed && text().includes("espera")) { pulsed = true; for (let k = 0; k < 3; k++) for (const p of ["d21", "d2", "a8"]) for (const v of [true, false]) { u.setLevel(p, v); u.run(u.cpu.cycles + 800); } } }
  assert.deepEqual(text().trim().split("\r\n"), ["far 14", "elpm 1 texto longe", "ponteiro 720 5040", "sram 629340", "eeprom 4096 77", "seriais", "pinos", "pwm", "espera", "int 6 6", "t5c 4", "adc 0 150 80", "fim"]);
  const first = []; for (const e of u.edges) if (e.mode === "out" && e.high && !first.includes(e.pin)) first.push(e.pin);
  assert.deepEqual(first.slice(0, 68), [...Array.from({ length: 52 }, (_, i) => `d${i + 2}`), ...Array.from({ length: 16 }, (_, i) => `a${i}`)], "pinMode e digitalWrite em cada pino");
  // PWM: a largura de cada um dos 15 pinos, inclusive os do canal C
  const pwm = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46], from = u.edges.findIndex((e, i) => e.pin === "d46" && e.high && u.edges.filter((x, j) => j <= i && x.pin === "d46").length > 3);
  pwm.forEach((p, i) => { const e = u.edges.slice(from - 200 > 0 ? from - 200 : 0).filter((x) => x.pin === `d${p}` && x.mode === "out"), k = e.findIndex((x, j) => x.high && e[j + 1] && !e[j + 1].high && e[j + 2]?.high && e[j + 1].c - x.c > 500); assert.ok(k >= 0, `d${p}`); near((e[k + 1].c - e[k].c) / (e[k + 2].c - e[k].c), (40 + 10 * i) / 255, 0.02, `PWM do pino ${p}`); });
});

test("a cópia do emulador volta ao mesmo ponto, com os endereços de 3 bytes na pilha", () => {
  const u = mega("mega_depura"); u.run(1e5); const copy = u.save(), go = () => { u.run(8e5); return [u.cpu.pc, u.cpu.SP, u.serial.length, u.edges.length].join(); }, a = go(); u.load(copy); assert.equal(go(), a);
});

/* ---------- janelas e depuração ---------- */
test("desmontador igual ao avr-objdump, também além dos 128 KB", { skip }, () => {
  const symbols = E.read(elf("mega")), flash = Mem.hexBytes(hex("mega"), 0x40000), mine = new Map(Dis.listing(flash, symbols).filter((r) => !r.bytes).map((r) => [r.at, r])), norm = (s) => s.toLowerCase().replace(/\b0x([\da-f]+)\b/g, (_, h) => parseInt(h, 16)).replace(/\s+/g, " ").trim(), bad = [];
  let n = 0, far = 0;
  for (const line of tool("avr-objdump", ["-d", fileURLToPath(file("mega.elf"))]).split(/\r?\n/)) {
    const m = /^\s*([\da-f]+):\t(?:[\da-f]{2} ?)+ *\t(\S+)(?:\t([^;]*))?/.exec(line), at = m && parseInt(m[1], 16), r = m && mine.get(at);
    if (!r || m[2] === ".word") continue;
    const want = norm(`${m[2]} ${m[3] || ""}`).replace(/\.([+-]\d+)/, (_, k) => (at + 2 + Number(k)) & 0x3ffff), got = norm(`${r.name} ${r.args}`);
    n++; if (at > 0x20000) far++; if (want !== got) bad.push(`${at.toString(16)}: ${want} | ${got}`);
  }
  assert.deepEqual(bad.slice(0, 10), []); assert.ok(n > 2500 && far > 10, `${n} ${far}`);
  assert.deepEqual([Dis.decode(0x9419, 0, 0, 0x40000).name, Dis.decode(0x95d8, 0, 0, 0x40000).name, Dis.decode(0x9419, 0, 0)], ["eijmp", "elpm", null]);
});

test("nomes, memória e resumos dos periféricos", () => {
  const s = E.read(elf("mega")), at = (n) => s.vars.find((v) => v[0] === n); assert.equal(s.data[0], 0x200); assert.equal(at("grande")[2], 5000); assert.ok(s.funcs.some((f) => f[0] === "fatorial" && f[1] > 0x20000));
  const u = mega("mega"); u.guess = Array(16).fill(100); while (!String.fromCharCode(...u.serial).includes("pinos\r\n")) u.run(u.cpu.cycles + 1600); u.run(u.cpu.cycles + 8e4);
  const d = u.peek(), use = Mem.usage(d, s, u.low, [0x200, 0x2200]), size = (n) => { const p = use.parts.find((x) => x[0] === n); return p[2] - p[1]; }; assert.ok(size(".bss") > 5000 && size("pilha") > 0 && size("pilha") < 200, JSON.stringify(use)); assert.equal(use.parts.at(-1)[2], 0x2200);
  const say = (g) => Map2560.summary(g, d); assert.match(say("timer3"), /^PWM de fase correta de 8 bits, 490 Hz, 27,5% no pino 5, 15,7% no pino 2, 19,6% no pino 3$/); assert.equal(say("usart"), "115200 bauds, 8N1"); assert.equal(say("usart2"), "9600 bauds, 8N1"); assert.match(say("timer0"), /no pino 13/);
  assert.match(say("portl"), /44, 45|45, 44|46, 45, 44/); u.guess = Array(16).fill(100); while (!String.fromCharCode(...u.serial).includes("fim")) u.run(u.cpu.cycles + 16000); assert.equal(Map2560.summary("adc", u.peek()), "lê A8, referência 2,56 V, 104 µs por leitura"); assert.match(Map2560.summary("int", u.peek()), /pino 21 na subida · pino 2 na subida · A8 a cada mudança/);
});

const src = D.read(elf("mega_depura")), names = E.read(elf("mega_depura")), flash = Mem.hexBytes(hex("mega_depura"), 0x40000), tables = D.tables(src, 0x20000), go = (u) => { u.hit = false; u.run(u.cpu.cycles + 4e6); return u.hit ? D.lineAt(src, u.cpu.pc * 2) : 0; };
test("depuração pelo código: linhas, passo, variáveis e quem chamou", () => {
  const u = mega("mega_depura"); u.lines = tables; u.setBreaks([{ id: 1, type: "line", line: 43 }]); assert.equal(go(u), 43); u.setBreaks([]);
  const seen = []; for (let k = 0; k < 12; k++) { u.stepLine("over"); seen.push(go(u)); u.step = null; u.watchLines(); } assert.deepEqual(seen, [45, 46, 47, 52, 53, 43, 45, 46, 47, 52, 53, 43]);
  const v = names.vars.find((x) => x[0] === "conta"), type = src.vars.find((x) => x[0] === v[1])[1]; assert.equal(D.format(src.types, type, u.peek().subarray(v[1], v[1] + v[2])), "{total: 8, passo: 4, vezes: 2}");
  u.setBreaks([{ id: 1, type: "line", line: 48 }]); go(u); u.setBreaks([]); const wanted = names.funcs.find((f) => f[0] === "HardwareSerial::write")[1]; while (u.cpu.pc * 2 !== wanted) u.run(u.cpu.cycles + 1);
  const at = D.here(src, { data: u.peek(), pc: u.cpu.pc }, flash); assert.deepEqual([at.line, at.inside], [48, true]);
  // Pular a função: volta no endereço de 3 bytes
  while (u.callReturn === null) u.run(u.cpu.cycles + 1); const back = u.callReturn, { SP } = u.cpu; u.stop = (x) => x.cpu.pc === back && x.cpu.SP >= SP; u.run(u.cpu.cycles + 1e6); assert.equal(u.cpu.pc, back); u.stop = null;
  assert.deepEqual(B.remap([{ id: 1, on: true, type: "value", addr: 0x124, label: "TCNT5", op: "change", value: 0 }], names).lost, 0, "registradores vão até 0x1FF");
});

/* ---------- no circuito ---------- */
const scheme = (id, change = () => {}) => { const d = structuredClone(Templates.getById(id).schematic); change(d); return d; }, options = (g, d) => ({ netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) });
const start = (d, more = {}) => { const g = Net.generate(d); return board(null, { hex: d.components.find(S.isBoard).hex, ...g.arduino, ...options(g, d), ...more }).then((b) => Object.assign(b, { g })); };
const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...f }), live = C("SIM", "sim_control", -400, 0, { analysisType: "live" });

test("placa: 76 pinos na grade, sem repetir", () => {
  const { pins, board: id, i2c } = S.SYMBOLS.arduino_mega; assert.deepEqual([id, pins.length, i2c], ["mega", 76, ["d20", "d21"]]); assert.equal(new Set(pins.map((p) => p.name)).size, 76); assert.equal(new Set(pins.map((p) => `${p.x},${p.y}`)).size, 76); assert.ok(pins.every((p) => p.x % 20 === 0 && p.y % 20 === 0));
  for (const name of Object.keys(Chips.m2560.pins)) assert.ok(pins.some((p) => p.name.toLowerCase() === name), name);
  const g = Net.generate({ components: [live, C("MEGA1", "arduino_mega", 0, 0)], wires: [] }); assert.deepEqual([g.erc, g.arduino.board, Object.keys(g.arduino.pins)], [[], "mega", ["d13"]]);
});

test("exemplo: um LED de cada vez, na velocidade do A15", async () => {
  const d = scheme("ard_mega"), b = await start(d); assert.deepEqual(b.g.erc, []); assert.deepEqual(Object.keys(b.g.arduino.pins).sort(), ["a15", "d13", ...Array.from({ length: 8 }, (_, i) => `d${22 + i}`)]);
  await b.run(1.1, 0.02); const on = b.edges.filter((e) => e.high && e.mode === "out" && /^d2\d$/.test(e.pin)); assert.deepEqual(on.slice(0, 5).map((e) => e.pin), ["d22", "d23", "d24", "d25", "d26"]); near(on[1].t - on[0].t, 0.219, 0.003, "espera"); assert.match(b.text, /espera 219/); assert.ok(b.reads.every((r) => r.ch === 15));
  const plot = { xData: b.time.slice(-20), kind: "tran", traces: Object.fromEntries([...b.cols].map(([n, c]) => [n, { data: c.slice(-20) }])) }, lit = Probe.create(d, b.g.pinNets).lamps().filter((l) => l.part === -1 && l.level(plot) > 0.5).map((l) => l.id); assert.deepEqual(lit, [`D${Number(on.at(-1).pin.slice(1)) - 21}`]);
});

test("peças no Mega: OLED no 20 e no 21, e o aviso com os pinos certos", async () => {
  const wire = (sda, scl) => { const m = C("MEGA1", "arduino_mega", 0, 0, { hex: hex("mega") }), o = C("OLED1", "oled", 520, 0), pin = (c, n) => { const p = S.getPinsWorld(c).find((q) => q.name === n); return [p.x, p.y]; }, L = (id, [x, y], name) => ({ id, kind: "net_label", x, y, rot: 0, name });
    return { components: [live, m, o, L("a", pin(m, sda), "SDA"), L("b", pin(o, "SDA"), "SDA"), L("c", pin(m, scl), "SCL"), L("d", pin(o, "SCL"), "SCL"), L("e", pin(m, "5V"), "VCC"), L("f", pin(o, "VCC"), "VCC"), { id: "g", kind: "ground", x: pin(o, "GND")[0], y: pin(o, "GND")[1], rot: 0 }], wires: [] }; };
  const g = Net.generate(wire("D20", "D21")); assert.deepEqual(g.erc, []); assert.deepEqual(Object.keys(g.arduino.light).sort(), ["d20", "d21"]);
  assert.match(Net.generate(wire("A4", "A5")).erc.map((e) => e.message).join(), /D20.*D21/);
  const b = await start(wire("D20", "D21")); await b.go(1e-3); assert.equal(b.sync.parts[0].chip.onBus, true); assert.equal(b.sync.uno.chip.id, "m2560");
});
