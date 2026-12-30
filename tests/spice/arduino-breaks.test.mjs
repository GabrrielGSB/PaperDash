// Paradas: por instrução, por acesso à memória e por valor
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { board, hex, Uno, F } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/arduino/";
const B = require(`${dir}arduino-breaks.js`), { ard_botao, ard_pwm } = require(`${dir}arduino-programs.js`), Dis = require(`${dir}avr-disasm.js`), Mem = require(`${dir}arduino-memory.js`);
const N = 0x11a; // a variável n de conta.ino, um int
const n = { type: "value", label: "n", addr: N, size: 2, kind: "i" };
// Roda até parar, no máximo `seconds`; devolve o motivo
async function next(b, seconds = 0.1) {
  const end = b.sync.time + seconds;
  while (b.sync.time < end - 1e-7) { const g = await b.sync.advance(Math.min(0.02, end - b.sync.time)); b.text += String.fromCharCode(...g.serial); if (g.stopped) return g.hitBy; }
  return null;
}
const conta = (more = {}) => board("conta", { pins: ["d8"], circuit: "R8 d8 0 1k", ...more });

test("por valor: para uma vez quando passa a valer, com o circuito no mesmo instante", async () => {
  const b = await conta();
  b.sync.setBreaks([{ id: 1, op: "eq", value: 5, ...n }]);
  const hit = await next(b);
  assert.deepEqual([hit.id, hit.value, hit.old], [1, 5, 4]);
  assert.equal(b.sync.uno.valueOf(n), 5);
  assert.ok(Math.abs(b.sync.time - b.sync.when(b.sync.uno.cpu.cycles)) < 1e-7, "relógios juntos");
  assert.ok(b.sync.time > 0.04 && b.sync.time < 0.05, `em ${b.sync.time}`);
  assert.equal(await next(b), null, "continua valendo, e não para de novo");
  b.sync.setBreaks([{ id: 2, op: "change", value: 0, ...n }]);
  const values = []; for (let k = 0; k < 3; k++) values.push((await next(b)).value);
  assert.deepEqual(values, [values[0], values[0] + 1, values[0] + 2]);
});

test("variável de dois bytes: não para no meio da escrita", async () => {
  const b = await conta();
  await next(b, 0.03);
  b.sync.write("sram", N, [254, 0]);
  b.sync.setBreaks([{ id: 1, op: "change", value: 0, ...n }]);
  assert.deepEqual([(await next(b)).value, (await next(b)).value, (await next(b)).value], [255, 256, 257]);
  b.sync.write("sram", N, [0xff, 0x7f]);
  b.sync.setBreaks([{ id: 1, op: "lt", value: 0, ...n }]);
  assert.equal((await next(b)).value, -32768);
});

test("mudar pela janela não conta como parada", async () => {
  const b = await conta();
  await next(b, 0.03);
  b.sync.setBreaks([{ id: 1, op: "gt", value: 1000, ...n }]);
  b.sync.write("sram", N, [0xd0, 7]);
  assert.equal(await next(b, 0.05), null);
});

test("por acesso: quem leu, quem escreveu e onde; e nada antes do setup", async () => {
  const p = ard_botao, sw = "Vb d2 0 PWL(0 5 30m 5 30.001m 0)\nR8 d8 0 1k", v = p.symbols.vars.find((x) => x[0] === "apertos");
  const b = await board(null, { hex: p.hex, pins: ["d2", "d8"], circuit: sw });
  b.sync.setBreaks([{ id: 1, type: "access", from: v[1], to: v[1] + 1, write: true, read: false }, { id: 2, type: "value", op: "change", value: 0, addr: p.symbols.vars.find((x) => x[0] === "antes")[1] }]);
  let hit = await next(b, 0.05);
  assert.ok(hit && b.sync.time > 0.03, `cedo demais: ${b.sync.time}`);
  assert.equal(hit.id, 1); assert.ok(hit.write && hit.addr >= v[1] && hit.addr <= v[1] + 1);
  assert.equal(B.functionAt(hit.at, p.symbols).fn, "main");
  const ins = Dis.listing(Mem.hexBytes(p.hex, 0x8000), p.symbols).find((r) => r.at === hit.at);
  assert.ok(ins.name === "sts" && ins.data === hit.addr, "a instrução apontada é a que escreveu");
  assert.equal(b.sync.uno.valueOf({ addr: v[1], size: 2, kind: "i" }), 1, "para com os dois bytes escritos");
  hit = await next(b, 0.05);
  assert.deepEqual([hit.id, hit.old, hit.value], [2, 1, 0], "o botão foi visto apertado");
  b.sync.setBreaks([{ id: 3, type: "access", from: v[1], to: v[1] + 1, write: false, read: true }]);
  assert.equal(await next(b, 0.02), null);
});

test("por acesso, na pilha: chamadas e interrupções também contam", () => {
  const u = new Uno(hex("eco")); u.run(4e5);
  u.setBreaks([{ id: 1, type: "access", from: u.cpu.SP, to: u.cpu.SP, write: true }]);
  u.run(8e5);
  assert.ok(u.hit && u.hitBy.write);
});

test("por instrução: para antes de executar, e cada vez que passa", async () => {
  const p = ard_pwm, at = p.symbols.funcs.find((f) => f[0] === "Print::write" && f[2])[1], b = await board(null, { hex: p.hex, pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 10u" });
  b.sync.setBreaks([{ id: 7, type: "pc", at }]);
  const times = [];
  for (let k = 0; k < 3; k++) { assert.deepEqual(await next(b, 0.3), { id: 7, at }); assert.equal(b.sync.uno.cpu.pc * 2, at); times.push(b.sync.time); }
  assert.ok(times[2] > times[1] && times[1] > times[0]);
  await b.sync.one();
  assert.ok(b.sync.uno.cpu.pc * 2 > at);
});

test("parar e continuar não muda o programa, nem com voltas no tempo", async () => {
  const circuit = "R1 d8 d2 1k\nC1 d2 0 1u\nR2 d12 0 10k", pins = ["d2", "d8", "d12"], edges = (b) => b.edges.filter((e) => e.pin !== "d2").map((e) => `${e.c}${e.pin}${+e.high}`);
  const plain = await (await board("int_dentro", { pins, circuit })).run(0.05), b = await board("int_dentro", { pins, circuit });
  b.sync.setBreaks([{ id: 1, type: "value", op: "change", value: 0, addr: 0x25, bit: 4 }]);
  let hits = 0;
  while (b.sync.time < 0.05 - 1e-6) { const h = await next(b, 0.05 - b.sync.time); if (h) { hits++; assert.equal(b.sync.uno.cpu.data[0x25] >> 4 & 1, h.value); } }
  const [x, y] = [edges(plain), edges(b)], same = Math.min(x.length, y.length) - 1;
  assert.ok(hits >= 5, `${hits} paradas`);
  // Parar muda onde o ngspice dá os passos, e com isso o cruzamento por alguns ciclos
  for (let i = 0; i < same; i++) { const [c1, r1] = /^(\d+)(.*)/.exec(x[i]).slice(1), [c2, r2] = /^(\d+)(.*)/.exec(y[i]).slice(1); assert.equal(r1, r2); assert.ok(Math.abs(c1 - c2) < 40 * (i + 1), `${c1} e ${c2}`); }
  // Sem circuito no meio, é idêntico
  const u = new Uno(hex("espiar")), v = new Uno(hex("espiar"));
  v.setBreaks([{ id: 1, type: "value", op: "gt", value: 900, addr: 0x84, wide: true }, { id: 2, type: "access", from: 0x100, to: 0x8ff, write: true }]);
  let stops = 0;
  u.run(1e5); while (v.cpu.cycles < 1e5) { v.run(1e5); if (v.hit) { stops++; v.hit = false; } }
  assert.ok(stops > 10); assert.equal(u.cpu.cycles, v.cpu.cycles); assert.deepEqual(u.cpu.data, v.cpu.data);
});

test("reiniciar o programa mantém as paradas; desligar todas deixa de conferir", async () => {
  const b = await conta();
  b.sync.setBreaks([{ id: 1, op: "eq", value: 2, ...n }]);
  assert.equal((await next(b)).value, 2);
  b.sync.boot();
  assert.equal((await next(b)).value, 2);
  b.sync.setBreaks([]);
  assert.equal(b.sync.uno.breaks, null); assert.equal(b.sync.uno.cpu.spy, null);
});

test("descrições e motivos em português", () => {
  const s = ard_botao.symbols, main = s.funcs.find((f) => f[0] === "main")[1], pc = { type: "pc", at: main, fn: "main", offset: 0 }, w = { type: "access", label: "apertos", from: 0x13a, to: 0x13b, write: true, read: false }, v = { type: "value", label: "PORTB5", op: "eq", value: 1 };
  const at = `main (0x${main.toString(16).toUpperCase().padStart(4, "0")})`;
  assert.equal(B.describe(pc, s), `Ao chegar em ${at}`);
  assert.equal(B.describe(w, s), "Quando o programa escrever apertos");
  assert.equal(B.describe(v, s), "Quando PORTB5 for igual a 1");
  assert.equal(B.describe({ ...v, op: "change" }, null), "Quando PORTB5 mudar");
  assert.equal(B.why(v, { at: main, old: 0, value: 1 }, s), `PORTB5 passou de 0 para 1, em ${at}`);
  assert.equal(B.why(w, { at: main, addr: 0x13a, write: true }, null), `Escrita de apertos, no byte 0x013A, em (0x${main.toString(16).toUpperCase().padStart(4, "0")})`);
});

test("programa compilado de novo: segue os nomes, e desliga o que não dá para achar", () => {
  const fns = { funcs: [["main", 0x900, 200], ["loop", 0x500, 40]], vars: [["apertos", 0x150, 2], ["virou", 0x160, 1]] };
  const list = [{ id: 1, on: true, type: "pc", at: 0x700, fn: "loop", offset: 0 }, { id: 2, on: true, type: "pc", at: 0x710, fn: "loop", offset: 16 }, { id: 3, on: true, var: "apertos", ...n, addr: 0x13a }, { id: 4, on: true, type: "access", var: "sumiu", from: 0x140, to: 0x140 },
    { id: 5, on: true, type: "value", addr: 0x25, bit: 5 }, { id: 6, on: true, type: "access", from: 0x200, to: 0x200 }, { id: 7, on: true, var: "virou", ...n }, { id: 8, on: false, type: "pc", at: 0x20 }];
  const { breaks: r, lost } = B.remap(list, fns);
  assert.deepEqual(r.map((b) => b.on), [true, false, true, false, true, false, false, false]);
  assert.deepEqual([r[0].at, r[2].addr, r[4].addr, lost], [0x500, 0x150, 0x25, 4]);
  assert.ok(r[1].stale && !r[0].stale);
  assert.equal(B.remap(list, undefined).lost, 6, "um .hex de fora não tem nomes");
});

test("lista: repetir não duplica, ligar, desligar e apagar", () => {
  let c = {}, changes = 0;
  const L = B.store({ get: () => c, set: (p) => { c = { ...c, ...p }; } }, () => changes++);
  L.add({ type: "pc", at: 4 }); L.add({ type: "pc", at: 8 }); L.toggle(1, false); L.add({ type: "pc", at: 4 });
  assert.deepEqual(L.list().map((b) => [b.id, b.on]), [[1, true], [2, true]]);
  L.flip(8, null); L.flip(12, null); assert.deepEqual(L.list().map((b) => b.at), [4, 12]);
  L.all(false); assert.ok(L.list().every((b) => !b.on)); L.remove(1); L.clear();
  assert.equal(c.breaks, undefined); assert.equal(changes, 9);
});

test("ESP32: cada estilo de código tem as próprias paradas por linha", () => {
  const c = {}, s = B.store({ get: () => c, set: (p) => Object.assign(c, p) }, () => {});
  s.line(3);
  c.style = "idf";
  assert.deepEqual(s.lines(), []);
  s.line(3); s.line(5);
  assert.deepEqual(s.lines().map((b) => b.line), [3, 5]);
  s.moved("a\nb\nc\nd\ne", "novo\na\nb\nc\nd\ne"); // só as do código à vista andam
  assert.deepEqual(s.lines().map((b) => b.line), [4, 6]);
  c.style = undefined;
  assert.deepEqual(s.lines().map((b) => b.line), [3]);
  s.line(3);
  assert.deepEqual(c.breaks.map((b) => [b.line, b.style]), [[4, "idf"], [6, "idf"]]);
});

test("valor digitado", () => {
  const p = B.parseValue;
  assert.deepEqual([p("0x1F", {}), p("-3", { size: 2, kind: "i" }), p("2,5", { size: 4, kind: "f" }), p("65535", { wide: true }), p("1", { bit: 3 })], [31, -3, 2.5, 65535, 1]);
  assert.deepEqual([p("256", {}), p("-1", {}), p("", {}), p("2", { bit: 0 }), p("40000", { size: 2, kind: "i" }), p("x", {})], Array(6).fill(null));
});
