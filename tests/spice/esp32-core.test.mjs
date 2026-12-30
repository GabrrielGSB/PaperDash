// O ESP32 emulado, sozinho: bordas no instante certo, volta no tempo, programa guardado e nada mudado por quem olha
import test from "node:test";
import assert from "node:assert/strict";
import { Esp32, F, program, encode, decode, check } from "./esp32/placa.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const text = (c) => new TextDecoder().decode(Uint8Array.from(c.serial));
const all = (c) => JSON.stringify([c.edges, c.told, c.serial, c.sentAt, c.now, c.x.pd_insns()]);

test("ESP-IDF: o pino muda a cada 50 ms, e a Serial conta", async () => {
  const c = new Esp32(await program("blink"), { wired: ["d2"] });
  c.run(0.5 * F);
  const e = c.edges.filter((x) => x.mode === "out").slice(1);
  assert.ok(e.length >= 8, `${e.length} bordas`);
  e.slice(1).forEach((x, i) => { near((x.c - e[i].c) / F, 0.05, i ? 2e-5 : 1e-3, "meio período"); // a primeira espera acaba no próximo tique do FreeRTOS
    assert.equal(x.high, !e[i].high); });
  assert.match(text(c), /\n1\r?\n2\r?\n3\r?\n/);
});

test("voltar no tempo e refazer dá exatamente o mesmo", async () => {
  const c = new Esp32(await program("blink"), { wired: ["d2"] });
  c.run(0.12 * F);
  let s = c.save();
  for (const to of [0.131, 0.19, 0.27]) {
    c.run(to * F); const a = all(c);
    c.load(s); c.run(to * F);
    assert.equal(all(c), a, `até ${to} s`);
    c.load(s); c.run((to - 0.005) * F); c.run(to * F); // em dois pedaços: as bordas são as mesmas
    s = c.save(s);
  }
});

test("programa guardado: comprime, volta igual, e recusa o que não serve", async () => {
  const bin = await program("blink");
  assert.deepEqual(await decode(await encode(bin)), bin);
  await assert.rejects(decode(":00000001FF"), /não é de um ESP32/);
  await assert.rejects(decode("esp32:AAAA"), /defeito|não é um programa/);
  assert.throws(() => check(new Uint8Array(4096)), /não é um programa/);
  const other = bin.slice(); other[12] = 9;
  assert.throws(() => check(other), /outro chip/);
  const whole = new Uint8Array(0x10000 + bin.length).fill(0xff); whole.set(bin, 0x10000);
  assert.deepEqual(check(whole), bin);
});

test("olhar a memória e os registradores não muda nada", async () => {
  const bin = await program("blink"), a = new Esp32(bin, { wired: ["d2"] }), b = new Esp32(bin, { wired: ["d2"] });
  b.track(true);
  for (let t = 0.02; t < 0.3; t += 0.02) { a.run(t * F); b.run(t * F); b.windows(); }
  assert.equal(all(a), all(b));
  const s = b.windows(), M = globalThis.ESP32, at = (n) => M.valueOf(s.regs, M.BY_ID.get(n));
  assert.equal((at("GPIO_ENABLE") >> 2) & 1, 1);
  assert.equal((at("GPIO_OUT") >> 2) & 1, Number(b.pin("d2").high));
  assert.match(M.summary("gpio", s.regs), /^[1-9]\d* saídas?, \d+ em alto$/);
  assert.match(M.summary("uart", s.regs), /^115\d\d\d e/);
  assert.equal(s.data.length, 0x60000);
});

test("parada por valor num registrador da memória e retomada", async () => {
  const c = new Esp32(await program("blink"), { wired: ["d2"] });
  c.run(0.1 * F);
  const { shift } = c.chip, before = c.ram();
  c.run(0.2 * F);
  // uma palavra que mudou entre os dois instantes: ela vai mudar de novo
  const after = c.ram(), at = after.findIndex((v, i) => i % 4 === 0 && v !== before[i]);
  assert.ok(at > 0);
  c.setBreaks([{ id: 7, type: "value", op: "change", value: 0, addr: at, size: 4, kind: "u" }]);
  c.run(1 * F);
  assert.equal(c.hit, true);
  assert.equal(c.hitBy.id, 7);
  assert.notEqual(c.hitBy.old, c.hitBy.value);
  assert.ok(c.now < 1 * F, `parou em ${c.now / F} s, em ${(at + shift).toString(16)}`);
  c.setBreaks([]); c.hit = false;
  c.run(0.6 * F);
  assert.equal(c.hit, false);
  assert.ok(c.now >= 0.6 * F);
});
