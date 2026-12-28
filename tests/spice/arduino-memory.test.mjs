// Janela de Memória: nomes do .elf, desmontador, acessos, pilha, EEPROM e as partes sem tela
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { board, hex, Uno, F } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/arduino/";
const Elf = require(`${dir}arduino-elf.js`), Dis = require(`${dir}avr-disasm.js`), Mem = require(`${dir}arduino-memory.js`), Programs = require(`${dir}arduino-programs.js`);
const elf = (n) => new Uint8Array(readFileSync(new URL(`arduino/exemplos/${n}.elf`, import.meta.url)));
const base = join(process.env.PAPERDASH_ARDUINO_DIR || join(homedir(), ".paperdash-arduino"), "data/packages/arduino/tools/avr-gcc"), bin = existsSync(base) && join(base, readdirSync(base)[0], "bin");
const tool = (name, args) => execFileSync(join(bin, process.platform === "win32" ? `${name}.exe` : name), args, { encoding: "latin1", maxBuffer: 1e8 });
const skip = !bin && "o compilador não está instalado";

test("nomes do .elf: variáveis, limites e tabelas", () => {
  const s = Elf.read(elf("ard_botao")), at = (n) => s.vars.find((v) => v[0] === n)?.slice(1);
  assert.deepEqual([at("antes"), at("apertos"), at("aceso"), at("Serial")], [[0x100, 1], [0x13a, 2], [0x13c, 1], [0x146, 157]]);
  assert.deepEqual([s.data, s.bss], [[0x100, 0x13a], [0x13a, 0x1e3]]);
  assert.ok(s.funcs.some((f) => f[0] === "main") && s.tables.some((t) => t[0] === "digital_pin_to_port_PGM"));
  assert.throws(() => Elf.read(new Uint8Array(100)), /elf/);
  for (const [id, { symbols: { src, ...names } }] of Object.entries(Programs)) assert.deepEqual([names, src], JSON.parse(JSON.stringify([Elf.read(elf(id)), require(`${dir}arduino-dwarf.js`).read(elf(id))])), `${id}: rodar build_arduino_examples.mjs`);
});

test("nomes do C++ legíveis", () => {
  const t = { _ZL7apertos: "apertos", contador: "contador", _ZZ4loopE5conta: "loop()::conta", _ZZN5Botao3lerEvE1n: "Botao::ler()::n", _Z5setupv: "setup", _ZN14HardwareSerial5writeEh: "HardwareSerial::write", _ZNK6String6equalsERKS_: "String::equals", _ZN5PrintC2Ev: "Print::Print", _ZTV14HardwareSerial: "HardwareSerial (tabela da classe)", _ZN6StringaSERKS_: "String::operator=", _ZN3cfg5limiteE: "cfg::limit" };
  t._ZN3cfg6limiteE = "cfg::limite"; delete t._ZN3cfg5limiteE;
  for (const [a, b] of Object.entries(t)) assert.equal(Elf.demangle(a), b);
  for (const odd of ["_Z", "_ZN", "_ZL99x", "_ZN3abE", "_ZZ"]) assert.equal(typeof Elf.demangle(odd), "string");
});

test("desmontador: os 65536 códigos como no avr-objdump", { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), "avr-")), file = join(tmp, "all.bin"), raw = Buffer.alloc(0x10000 * 4);
  for (let op = 0; op < 0x10000; op++) raw.writeUInt16LE(op, op * 4); // cada um seguido de 0x0000
  writeFileSync(file, raw);
  let text;
  try { text = tool("avr-objdump", ["-D", "-b", "binary", "-m", "avr5", file]); } finally { rmSync(tmp, { recursive: true }); }
  const norm = (s) => s.toLowerCase().replace(/\b0x0+(?=[\da-f])/g, "0x").replace(/\b0x([\da-f]+)\b/g, (_, h) => parseInt(h, 16)).replace(/\s+/g, " ").trim(), bad = [];
  let same = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([\da-f]+):\t(?:[\da-f]{2} ?)+ *\t(\S+)(?:\t([^;]*))?/.exec(line), a = m && parseInt(m[1], 16);
    if (!m || a % 4) continue;
    const op = a / 4, mine = Dis.decode(op, 0, 0x100);
    if (/^(elpm|eijmp|eicall|xch|la[sct]|des)$/.test(m[2])) { if (mine) bad.push(`${op.toString(16)}: o ATmega328P não tem ${m[2]}`); else same++; continue; }
    if (m[2] === ".word") { if (mine) bad.push(`${op.toString(16)}: ${mine.name} não existe`); else same++; continue; }
    // Os saltos relativos dele são contados do endereço de cada um; os nossos, de 0x100
    const want = norm(`${m[2]} ${m[3] || ""}`).replace(/\.([+-]\d+)/, (_, k) => (0x102 + Number(k)) & 0x7fff), got = mine && norm(`${mine.name} ${mine.args}`);
    if (want === got) same++; else bad.push(`${op.toString(16)}: ${want} | ${got}`);
  }
  assert.deepEqual(bad.slice(0, 20), [], `${bad.length} diferentes`);
  assert.equal(same, 0x10000);
});

test("Flash dos exemplos: as tabelas não viram instruções, e tudo é coberto uma vez", () => {
  for (const [id, p] of Object.entries(Programs)) {
    const mega = p.symbols.data[0] === 0x200, flash = Mem.hexBytes(p.hex, mega ? 0x40000 : 0x8000), rows = Dis.listing(flash, p.symbols);
    rows.forEach((r, i) => assert.equal(r.at, i ? rows[i - 1].at + rows[i - 1].size : 0, id));
    assert.ok(rows.length > 200 && p.symbols.funcs.filter((f) => f[2]).every((f) => rows.some((r) => r.at === f[1] && !r.bytes)), id);
    for (const [, a, n] of p.symbols.tables) assert.ok(rows.every((r) => r.bytes || r.at >= a + n || r.at + r.size <= a), id);
    // Toda instrução executada está na lista
    const u = new Uno(p.hex, { chip: mega ? "m2560" : "m328" }), starts = new Set(rows.filter((r) => !r.bytes).map((r) => r.at)); u.guess = [500];
    u.run(3e5, (x) => { if (!starts.has(x.cpu.pc * 2)) assert.fail(`${id}: ${(x.cpu.pc * 2).toString(16)}`); });
  }
  assert.ok(Dis.listing(Mem.hexBytes(hex("blink"), 0x8000), null).length > 200, "também sem nomes");
});

test("acessos: todo byte que muda está entre os escritos, e olhar não muda o programa", () => {
  for (const n of ["eco", "pwm", "conta", "servo"]) {
    const u = new Uno(hex(n)), plain = new Uno(hex(n)); u.guess = plain.guess = [500];
    u.track(true);
    let changed = 0;
    for (let k = 1; k <= 60; k++) {
      const before = u.cpu.data.slice();
      u.marks.written.fill(0); u.marks.read.fill(0);
      u.run(k * 20011);
      for (let a = 0x100; a < 0x900; a++) if (u.cpu.data[a] !== before[a]) { changed++; assert.equal(u.marks.written[a], 1, `${n}: 0x${a.toString(16)}`); }
    }
    assert.ok(changed > 20 && u.marks.read.some(Boolean));
    plain.run(60 * 20011);
    assert.equal(plain.cpu.cycles, u.cpu.cycles); assert.deepEqual(plain.cpu.data, u.cpu.data);
    u.track(false); assert.equal(u.cpu.spy, null);
  }
});

test("pilha: o ponto mais fundo confere com a memória tocada", () => {
  for (const [n, frame] of [["pwm", 400], ["eco", 0], ["servo", 0]]) {
    const u = new Uno(hex(n)); u.guess = [500];
    u.run(200); // depois de o programa zerar as variáveis
    u.cpu.data.fill(0xa5, 0x200, u.cpu.SP + 1);
    u.run(4e6);
    let touched = 0x200;
    while (u.cpu.data[touched] === 0xa5) touched++;
    assert.ok(touched > u.low, `${n}: tocou ${touched.toString(16)}, abaixo de ${u.low.toString(16)}`);
    assert.ok(touched - u.low < 12, `${n}: ${touched.toString(16)} e ${u.low.toString(16)}`);
    assert.ok(0x8ff - u.low >= frame + 2 && u.low > 0x600, `${n}: ${u.low.toString(16)}`);
  }
});

test("no circuito: escrever, EEPROM guardada, variável como curva e voltas no tempo", async () => {
  const b = await board("conta", { pins: ["d8"], circuit: "R8 d8 0 1k", eeprom: new Uint8Array(1024).fill(0xff).fill(41, 0, 1) }), s = b.sync, N = 0x11a, seen = [];
  const advance = s.advance.bind(s); s.advance = async (dt) => { const g = await advance(dt); if (g.eeprom) seen.push(g.eeprom); return g; };
  s.uno.track(true);
  await b.run(0.03);
  assert.match(b.text, /^vez 42\r\n0\r\n1/);
  assert.equal(seen.at(-1)[0], 42); assert.equal(seen.length, 1, "só quando muda");
  let l = s.look();
  assert.ok(l.written[N] && l.read[N] && l.eeprom[0] === 42 && l.low < 0x8ff);
  assert.ok(!s.look().written.some(Boolean), "a consulta zera");
  s.watch([{ name: "mem(n)", addr: N, size: 2, kind: "i" }]);
  s.write("sram", N, [0xff, 0x7f]); // 32767: o próximo dá a volta
  s.write("eeprom", 7, [1, 2]); s.write("sram", 0x50, [9]);
  assert.equal(s.uno.cpu.data[0x50], 0, "registradores não mudam por aqui");
  await b.run(0.06);
  assert.match(b.text, /32767\r\n-32768\r\n-32767/);
  const c = b.cols.get("mem(n)"); assert.ok(c.includes(32767) && c.includes(-32768));
  assert.deepEqual([...seen.at(-1).slice(6, 9)], [255, 1, 2]);
});

test("valores: ler e escrever cada tipo", () => {
  const d = new Uint8Array(8);
  for (const [kind, text, out] of [["int", "-2", "-2"], ["unsigned int", "65535", "65535"], ["long", "-70000", "-70000"], ["unsigned long", "4000000000", "4000000000"], ["float", "3,5", "3.5"], ["byte", "0xff", "255"], ["int8", "-128", "-128"], ["char", "'A'", "'A'"], ["bool", "true", "true"], ["int", "0b101", "5"]]) { d.set(Mem.bytesOf(text, kind), 2); assert.equal(Mem.show(Mem.valueAt(d, 2, kind), kind), out, kind); }
  for (const [kind, text] of [["int", "32768"], ["int", "-32769"], ["byte", "256"], ["byte", "-1"], ["int", "1.5"], ["int", ""], ["float", "abc"], ["unsigned int", "-1"]]) assert.equal(Mem.bytesOf(text, kind), null, `${kind} ${text}`);
  assert.equal(Mem.valueAt(d, 7, "int"), null);
});

test("ir para: nome, endereço, texto, bytes e número, dando a volta", () => {
  const d = new Uint8Array(0x900); d.set([72, 101, 108, 108, 111], 0x120); d.set([0x2c, 1], 0x200); d.set([42], 0x180); d.set([42], 0x300);
  const go = (t, from = 0x100) => Mem.find(t, d, { names: [["contador", 0x106, 2], ["conta", 0x110, 1]], from, base: 0x100 })?.addr;
  assert.deepEqual([go("conta"), go("CONTADOR"), go("contad"), go("0x0120"), go('"ello"'), go("Hello"), go("48 65 6c"), go("300"), go("42"), go("42", 0x181), go("42", 0x301)], [0x110, 0x106, 0x106, 0x120, 0x121, 0x120, 0x120, 0x200, 0x180, 0x300, 0x180]);
  assert.deepEqual([go("0x0050"), go("nada disso"), go(""), go("99999")], [undefined, undefined, undefined, undefined]);
});

test("mapa de uso: variáveis, heap, livre e pilha", () => {
  const s = Programs.ard_botao.symbols, d = new Uint8Array(0x900); d[0x5d] = 0xf0; d[0x5e] = 0x08;
  let u = Mem.usage(d, s, 0x8a0);
  assert.deepEqual(u.parts.map((p) => p[0]), [".data", ".bss", "livre", "pilha"]);
  assert.equal(u.parts.reduce((n, [, a, b]) => n + b - a, 0), 2048);
  assert.deepEqual([u.free, u.reserve], [0x8f1 - 0x1e3, 0x8a1 - 0x1e3]);
  d[0x1e0] = 0x50; d[0x1e1] = 0x02;
  u = Mem.usage(d, { ...s, brk: 0x1e0 }, 0x24a);
  assert.deepEqual(u.parts.find((p) => p[0] === "heap"), ["heap", 0x1e3, 0x250]); assert.equal(u.reserve, -5);
  assert.equal(Mem.usage(d, null, 0x8a0).free, null);
});
