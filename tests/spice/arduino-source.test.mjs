// Depuração pelo código: linhas, tipos, locais, passo e parada por linha, com tests/spice/arduino/depura.ino
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { board, hex, Uno } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/arduino/";
const D = require(`${dir}arduino-dwarf.js`), E = require(`${dir}arduino-elf.js`), B = require(`${dir}arduino-breaks.js`), Mem = require(`${dir}arduino-memory.js`), Programs = require(`${dir}arduino-programs.js`);
const url = new URL("arduino/depura.elf", import.meta.url), elf = new Uint8Array(readFileSync(url)), src = D.read(elf), names = E.read(elf), code = readFileSync(new URL("arduino/depura.ino", import.meta.url), "utf8").split(/\r?\n/), T = src.types;
const flash = Mem.hexBytes(hex("depura"), 0x8000), addr = (n) => names.vars.find((v) => v[0] === n)[1], typeOf = (n) => src.vars.find((v) => v[0] === addr(n))[1];
const nameAt = (a) => names.vars.find((v) => a >= v[1] && a < v[1] + v[2])?.[0];
const value = (u, n) => { const t = typeOf(n), a = addr(n); return D.format(T, t, u.cpu.data.subarray(a, a + D.sizeOf(T, t)), 0, nameAt); };
const start = (line) => { const u = new Uno(hex("depura")); u.lines = D.tables(src); if (line) { u.setBreaks([{ id: 1, type: "line", line }]); go(u); u.setBreaks([]); } return u; };
const go = (u, max = 3e6) => { u.hit = false; u.run(u.cpu.cycles + max); return u.hit ? D.lineAt(src, u.cpu.pc * 2) : 0; };
const step = (u, kind) => { u.stepLine(kind); const l = go(u); u.step = null; u.watchLines(); return l; };
const look = (u) => ({ data: u.peek(), pc: u.cpu.pc });

test("tipos com os nomes do código", () => {
  const t = Object.fromEntries(["contador", "ligado", "media", "notas", "lista", "loop()::volta", "conta"].map((n) => [n, D.typeName(T, typeOf(n))]));
  assert.deepEqual(t, { contador: "int", ligado: "bool", media: "float", notas: "int [2][3]", lista: "Ponto [2]", "loop()::volta": "byte", conta: "Conta" });
  for (const v of names.vars) { const x = src.vars.find((q) => q[0] === v[1]); if (x && D.sizeOf(T, x[1])) assert.equal(D.sizeOf(T, x[1]), v[2], v[0]); }
  assert.deepEqual(D.children(T, typeOf("lista")).map((c) => [c.name, c.at]), [["[0]", 0], ["[1]", 10]]);
  assert.deepEqual(D.children(T, D.children(T, typeOf("lista"))[0].type).map((c) => [c.name, D.typeName(T, c.type), c.at]), [["x", "int", 0], ["peso", "float", 2], ["nome", "char [4]", 6]]);
  assert.deepEqual(D.children(T, typeOf("notas")).map((c) => c.name).slice(2, 4), ["[0][2]", "[1][0]"]);
});

test("valores com o tipo de verdade", () => {
  const u = start(52);
  assert.equal(value(u, "notas"), "[1, 2, 3, 4, 5, 6]");
  assert.equal(value(u, "ligado"), "true");
  assert.equal(value(u, "contador"), "1", "-3 e quatro voltas");
  assert.equal(value(u, "conta"), "{total: 4, passo: 4, vezes: 1}");
  assert.equal(value(u, "lista"), '[{x: 19, peso: 0, nome: ""}, {x: 0, peso: 0, nome: ""}]', "soma(0, 4) = 0 + 4 + 5 + 6 + 4");
  assert.equal(value(u, "media"), "19.75");
  // Formas que não estão no programa
  const types = [{ k: "b", n: "char", s: 1, e: 8 }, { k: "a", t: 0, d: [4] }, { k: "p", t: 0 }, { k: "e", n: "Modo", s: 2, v: [["PARADO", 0], ["ANDANDO", 5]] }, { k: "b", n: "unsigned char", s: 1, e: 8 }, { k: "s", n: "bits", s: 1, m: [["a", 4, 0, 3, 0], ["b", 4, 0, 5, 3]] }, { k: "d", n: "byte", t: 4 }];
  assert.deepEqual([[1, [97, 98, 0, 1]], [2, [0, 0]], [2, [0x3c, 1]], [3, [5, 0]], [3, [9, 0]], [5, [0b01001101]], [6, [65]], [0, [65]]].map(([t, b]) => D.format(types, t, Uint8Array.from(b), 0, nameAt)), ['"ab"', "nulo", "0x013C → loop()::volta", "ANDANDO", "9", "{a: 5, b: 9}", "65", "'A'"]);
});

const base = join(process.env.PAPERDASH_ARDUINO_DIR || join(homedir(), ".paperdash-arduino"), "data/packages/arduino/tools/avr-gcc");
test("linhas iguais às do avr-objdump", { skip: !existsSync(base) && "o compilador não está instalado" }, () => {
  const bin = join(base, readdirSync(base)[0], "bin", process.platform === "win32" ? "avr-objdump.exe" : "avr-objdump"), text = execFileSync(bin, ["--dwarf=decodedline", new URL(url).pathname.replace(/^\/(\w:)/, "$1").replace(/%20/g, " ").replace(/%C3%81/g, "Á")], { encoding: "latin1", maxBuffer: 1e8 });
  const last = new Map(); for (const [, line, at] of text.matchAll(/^depura\.ino\s+(\d+)\s+0x([\da-f]+)/gm)) last.set(parseInt(at, 16), Number(line)); // no mesmo endereço, vale a última
  let same = 0; for (const [at, line] of last) { const mine = D.lineAt(src, at); if (mine === line) same++; else assert.ok(mine, `0x${at.toString(16)}: ${line}`); }
  assert.ok(last.size > 10 && same >= last.size - 1, `${same} de ${last.size}`);
});

test("entrar: passa por dentro das funções, na ordem do código", () => {
  const u = start(43), seen = []; for (let k = 0; k < 20; k++) seen.push(step(u, "into"));
  assert.deepEqual(seen, [28, 29, 30, 28, 29, 30, 28, 29, 30, 28, 29, 30, 28, 7, 45, 46, 47, 52, 53, 43]);
});

test("próxima linha: não entra em função nenhuma, e segue o if", () => {
  const u = start(43), turns = []; let turn = []; for (let k = 0; k < 27; k++) { const l = step(u, "over"); if (l === 43) { turns.push(turn.join(" ")); turn = []; } else turn.push(l); }
  assert.deepEqual(turns, ["45 46 47 52 53", "45 46 47 52 53", "45 46 47 52 53", "45 46 47 48 49 52 53"]);
});

test("sair: volta à função que chamou, também de uma embutida", () => {
  const u = start(30); assert.equal(step(u, "out"), 45, "de soma para a linha seguinte de loop");
});

test("rcall .+0 só reserva espaço na pilha: não conta como chamada", () => {
  const u = start(43), depth = () => { u.stepLine("over"); return u.path.depth; }, at = u.cpu.pc, was = depth();
  u.turnsOf = null; u.path = null; const kept = u.cpu.progMem[at]; u.cpu.progMem[at] = 0xd000; u.watchLines(); assert.equal(u.turns[at], 0);
  u.turnsOf = null; u.path = null; u.cpu.progMem[at] = 0xd001; u.watchLines(); assert.equal(u.turns[at], 1); u.cpu.progMem[at] = kept; assert.equal(was, 64);
});

test("parada por linha: uma vez por passagem", () => {
  const u = start(); u.setBreaks([{ id: 1, type: "line", line: 43 }]);
  const at = []; for (let k = 0; k < 6; k++) { assert.equal(go(u), 43); assert.equal(u.hitBy.line, 43); at.push(u.cpu.cycles / 16e3); }
  for (let k = 1; k < 6; k++) assert.ok(at[k] - at[k - 1] > 1.9 && at[k] - at[k - 1] < 2.5, `${at[k] - at[k - 1]} ms`);
  u.setBreaks([{ id: 1, type: "line", line: 30 }]); let n = 0; const end = u.cpu.cycles + 10 * 2.1 * 16e3; while (u.cpu.cycles < end) { u.hit = false; u.run(end); if (u.hit) n++; }
  assert.ok(n >= 36 && n <= 44, `${n} vezes em dez voltas de quatro`);
  assert.deepEqual([D.lineWithCode(src, 44), D.lineWithCode(src, 31), D.lineWithCode(src, 99)], [45, 36, 0]);
});

test("locais: valores conferidos com a conta do programa", () => {
  const u = start(30); let turns = 0;
  for (let k = 0; k < 6; k++) {
    const s = D.scopes(src, look(u), u.cpu.pc * 2); assert.deepEqual(s.map((f) => f.fn), ["soma", "loop"]);
    const get = (f, n) => { const v = s[f].vars.find((x) => x.name === n); return v.bytes && D.format(T, v.type, v.bytes); };
    if (get(0, "i") !== null) { turns++; assert.equal(Number(get(0, "i")), k % 4, `volta ${k}`); }
    assert.equal(get(1, "volta"), String(Math.floor(k / 4)));
    u.setBreaks([{ id: 1, type: "line", line: 30 }]); go(u); u.setBreaks([]);
  }
  assert.ok(turns >= 3, "i é conhecida na maior parte das vezes");
  // Expressões: registradores em pedaços, soma, memória, valor que se perdeu
  const data = new Uint8Array(0x900); data.set([0x34, 0x12], 24); data[0x5d] = 0xf0; data[0x5e] = 8; data[0x120] = 7;
  const at = (e, n = 2, base = null) => { const g = D.locate(e, n, { data, base }); return g && (g.addr ?? [...g.bytes]); };
  assert.deepEqual([at("6893016993 01".replace(" ", "")), at("68"), at("88019f"), at("0320018000", 1), at("9102", 2, 0x100), at("f301509f"), at("92200 2".replace(" ", ""))], [[0x34, 0x12], [0x34, 0x12], [0x35, 0x12], 0x120, 0x102, null, 0x8f2]);
});

test("linha atual dentro de uma função de biblioteca: a que a chamou", () => {
  const u = start(48), wanted = E.read(elf).funcs.find((f) => f[0] === "HardwareSerial::write")[1]; // Serial.println chama write
  while (u.cpu.pc * 2 !== wanted) u.run(u.cpu.cycles + 1);
  const at = D.here(src, look(u), flash);
  assert.deepEqual([at.line, at.inside], [48, true]);
  const start0 = new Uno(hex("depura")); assert.equal(D.here(src, look(start0), flash), null);
});

test("no circuito: parada e passo por linha, e continuar não muda o programa", async () => {
  const plain = await (await board("depura", { pins: ["d13"], circuit: "R1 d13 0 1k" })).run(0.04); // um motor de cada vez
  const b = await board("depura", { pins: ["d13"], circuit: "R1 d13 0 1k" }), s = b.sync, text = [];
  const next = async () => { for (;;) { const g = await s.advance(5e-3); text.push(...g.serial); if (g.stopped) return g; } };
  s.setLines(D.tables(src)); s.setBreaks([{ id: 9, type: "line", line: 48 }]);
  const g = await next(); assert.deepEqual([g.hitBy.id, g.hitBy.line], [9, 48]);
  assert.ok(Math.abs(s.time - s.when(s.uno.cpu.cycles)) < 1e-7);
  s.setBreaks([]); const lines = []; for (let k = 0; k < 4; k++) { assert.ok(s.line("over")); await next(); lines.push(D.lineAt(src, s.uno.cpu.pc * 2)); }
  assert.deepEqual(lines, [49, 52, 53, 43]); assert.equal(s.uno.path, null, "sem passo nem parada, não custa nada");
  while (s.time < 0.04) text.push(...(await s.advance(0.04 - s.time + 1e-6)).serial);
  assert.ok(String.fromCharCode(...text).startsWith(plain.text.slice(0, 12)) && plain.text.length > 8);
  s.boot(); s.setBreaks([{ id: 1, type: "line", line: 36 }]); assert.equal((await next()).hitBy.line, 36, "depois de reiniciar");
});

test("as paradas por linha andam com o texto", () => {
  const L = (...n) => n.map((line, id) => ({ id, type: "line", line, on: true })), at = (list) => list.map((b) => b.line), t = "a\nb\nc\nd\ne";
  assert.deepEqual(at(B.shift(L(1, 3, 5), t, "a\nnova\nb\nc\nd\ne")), [1, 4, 6]);
  assert.deepEqual(at(B.shift(L(1, 3, 5), t, "a\nd\ne")), [1, 2, 3], "a linha apagada passa para a que ficou no lugar");
  assert.deepEqual(at(B.shift(L(2, 3), t, "a\nb2\nc\nd\ne")), [2, 3]);
  assert.deepEqual(at(B.shift(L(2, 3), t, "a\ne")), [2], "duas na mesma linha viram uma");
  assert.deepEqual(B.shift([{ type: "pc", at: 4 }], t, "")[0], { type: "pc", at: 4 });
});

test("descrições com a linha", () => {
  const at = src.map.find((m) => m[2] === 30)[0], h = `0x${at.toString(16).toUpperCase().padStart(4, "0")}`, symbols = { ...names, src };
  assert.equal(B.describe({ type: "line", line: 30 }, symbols), "Na linha 30");
  assert.equal(B.why({ type: "line", line: 30 }, { at, line: 30 }, symbols), `Chegou em soma, linha 30 (${h})`);
  assert.equal(B.why({ type: "value", label: "contador" }, { at, old: 1, value: 2 }, symbols), `contador passou de 1 para 2, em soma, linha 30 (${h})`);
});

test("exemplos: toda linha com código existe no texto, e nenhuma é vazia ou só comentário", () => {
  for (const [id, p] of [...Object.entries(Programs), ["depura", { code: code.join("\n"), symbols: { src } }]]) { const text = p.code.split("\n"); assert.ok(p.symbols.src.code.length > 2, id); for (const l of p.symbols.src.code) assert.ok(/\S/.test((text[l - 1] || "").replace(/\/\/.*/, "")), `${id}: linha ${l}`); }
});
