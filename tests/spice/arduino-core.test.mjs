// O Arduino Uno emulado, sem circuito
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Uno, parseHex, F } from "../../js/modulos/spice/arduino/arduino-core.js";
import { CPU } from "../../vendor/avr8js/index.js";
import { avrInstruction as original } from "../../vendor/avr8js/cpu/instruction.js";
import { avrInstruction as table } from "../../vendor/avr8js/cpu/instruction-table.js";
const hex = (n) => readFileSync(new URL(`arduino/${n}.hex`, import.meta.url), "utf8");
const text = (u) => String.fromCharCode(...u.serial);
const same = (a, b) => { assert.equal(a.cpu.cycles, b.cpu.cycles); assert.equal(text(a), text(b)); assert.deepEqual(a.cpu.data, b.cpu.data); assert.equal(a.edges.length, b.edges.length); };
const finish = (setup, each) => { const u = new Uno(hex("espiar")); setup?.(u); while (!text(u).includes("fim") && u.cpu.cycles < 8e6) u.run(u.cpu.cycles + 1000, each); return u; };

test("as instruções por tabela fazem o mesmo que as do avr8js, nos 65536 códigos", () => {
  const a = new CPU(new Uint16Array(0x4000), 2048), b = new CPU(new Uint16Array(0x4000), 2048), start = new Uint8Array(a.data.length);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) & 0xff;
  for (let op = 0; op < 0x10000; op++) {
    if (op % 16 === 0) { for (let i = 0; i < start.length; i++) start[i] = random(); for (const r of [27, 29, 31, 94]) start[r] &= 7; }
    for (const [cpu, run] of [[a, original], [b, table]]) {
      cpu.data.set(start); cpu.pc = 100; cpu.cycles = 0;
      cpu.progMem[100] = op; cpu.progMem[101] = (op * 7) & 0x3ff; cpu.progMem[102] = 0x940e;
      run(cpu);
    }
    if (a.pc !== b.pc || a.cycles !== b.cycles || Buffer.compare(a.data, b.data)) assert.fail(`código ${op.toString(16)}`);
  }
});

test(".hex com defeito, incompleto ou grande demais é recusado", () => {
  assert.throws(() => parseHex(hex("blink").replace(/^(:.{12})./m, "$1Z")), /defeito/);
  assert.throws(() => parseHex(":0100000001FE\n" + hex("blink").slice(0, 40)), /defeito/);
  assert.throws(() => parseHex(":0100000001FE"), /incompleto/);
  assert.throws(() => parseHex(":020000040001F9\n:0100000001FE\n:00000001FF"), /não cabe/);
});

test("olhar depois de cada instrução não muda nada", () => {
  const plain = finish();
  assert.match(text(plain), /fim/);
  same(plain, finish(null, (u) => u.peek()));
});

test("TCNT1 visto por fora é o que o programa lê", () => {
  let reads = 0, stale = 0;
  finish((u) => {
    const read = u.cpu.readHooks[0x84];
    u.cpu.readHooks[0x84] = (addr) => { const seen = u.peekTimer(1), old = u.cpu.data[0x84] | (u.cpu.data[0x85] << 8), low = read(addr), real = low | (u.cpu.data[0x85] << 8); assert.equal(seen, real); reads++; stale += old !== real; return low; };
  });
  assert.equal(reads, 1800);
  assert.ok(stale > 1000, "sem o cálculo, o valor estaria velho");
});

test("voltar no tempo e refazer dá o mesmo resultado", () => {
  const u = new Uno(hex("espiar"));
  for (let k = 0; !text(u).includes("fim"); k++) { const s = u.save(), to = u.cpu.cycles + 700 + (k % 977); u.run(to + 5000 + (k % 313)); u.load(s); u.run(to); }
  const again = new Uno(hex("espiar"));
  again.run(u.cpu.cycles);
  same(u, again);
});

test("para ao juntar maxEdges mudanças de pino", () => {
  const u = new Uno(hex("pwm62k"));
  u.maxEdges = 100; u.run(F);
  assert.equal(u.edges.length, 100);
  assert.ok(u.cpu.cycles < 2e4);
});
