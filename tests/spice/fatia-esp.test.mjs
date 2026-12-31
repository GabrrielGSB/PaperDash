// A fatia adaptativa e as filas do ESP32: andar em fatias maiores quando nada sai delas, sem mudar borda nenhuma.
// Rode com: node ferramentas/testar.mjs fatia-esp
import test from "node:test";
import assert from "node:assert/strict";
import { Esp32, program, F } from "./esp32/placa.mjs";

test("pulse de PWM que ninguém observa pula as bordas e deixa k e o nível como se tivessem saído", async () => {
  const e = new Esp32(await program("blink"), { wired: [] });
  e.pwm[25] = { hz: 100000, duty: 16384, from: 1000, k: 1 };
  const T = F / 100000, wide = T / 4, at = (k) => Math.round(1000 + (k >> 1) * T + (k & 1 ? wide : 0));
  e.pulse(25, 1000000);
  let k = 1; while (at(k) <= 1000000) k++;
  assert.equal(e.pwm[25].k, k, "k depois do pulo");
  assert.equal(e.last[25], (k - 1) & 1 ? 0 : 1, "nível da última borda pulada");
  assert.equal(e.edges.length, 0, "nenhuma borda gerada");
  // Passa a ser observado: as próximas bordas saem nos instantes exatos
  e.setWired(["d25"]);
  e.pulse(25, 1000000 + 3 * T);
  assert.ok(e.edges.length >= 4, "bordas depois de ligar");
  for (const edge of e.edges) assert.ok([0, 1, 2, 3, 4, 5, 6, 7].some((r) => at(k + r) === edge.c), `borda em ${edge.c}`);
});

test("spi sem observador não agenda nada; com observador, later e events saem em ordem", async () => {
  const bytes = new Uint8Array(26 + 64), dv = new DataView(bytes.buffer);
  dv.setUint32(0, 1 << 18, true); dv.setUint32(8, 1 << 23, true); dv.setUint32(16, 10000000, true);
  bytes[21] = 19; dv.setUint32(22, 64, true); bytes.fill(0xaa, 26);
  const quiet = new Esp32(await program("blink"), { wired: [] });
  quiet.spi(2, 0, bytes);
  assert.equal(quiet.later.length - quiet.laHead, 0, "later vazio sem observador");
  assert.equal(quiet.events.length - quiet.evHead, 0, "events vazio sem observador");

  const e = new Esp32(await program("blink"), { wired: ["d18", "d23", "d19"] });
  e.spi(2, 0, bytes);
  e.now = Math.round(0.001 * F); e.collect();
  const times = e.edges.map((x) => x.c);
  assert.ok(times.length > 100, "bordas do relógio e do MOSI");
  assert.deepEqual(times, [...times].sort((a, b) => a - b), "bordas em ordem de ciclo");
});

test("at fora de ordem e com empate: dispara na ordem de ciclo e de marcação, também depois de save/load", async () => {
  const e = new Esp32(await program("blink"), { wired: [] });
  const order = [];
  e.at(300000, () => order.push("c"));
  e.at(100000, () => order.push("a"));
  e.at(100000, () => order.push("b"));
  const saved = e.save();
  e.run(400000);
  assert.deepEqual(order, ["a", "b", "c"]);
  order.length = 0;
  e.load(saved);
  e.run(400000);
  assert.deepEqual(order, ["a", "b", "c"], "depois de voltar à cópia");
});

test("blink em fatia adaptativa: a fatia cresce e as bordas continuam no período exato", async () => {
  const e = new Esp32(await program("blink"), { wired: ["d2"] });
  e.run(Math.round(0.7 * F));
  assert.ok(e.sliceLen > 60000, `fatia cresceu (${e.sliceLen} ciclos)`);
  const ups = e.edges.filter((x) => x.pin === "d2" && x.high && x.c > 0.06 * F).map((x) => x.c / F);
  assert.ok(ups.length >= 5, "piscou");
  for (let i = 1; i < ups.length; i++) assert.ok(Math.abs(ups[i] - ups[i - 1] - 0.1) < 1e-4, `período ${ups[i] - ups[i - 1]}`);
});

test("save/load no meio dos periféricos: refazer o trecho dá as mesmas bordas e o mesmo serial", async () => {
  const e = new Esp32(await program("perifericos"), { wired: ["d25", "tx2", "rx2", "d23", "d22", "d18", "d5", "d4", "d19"] });
  e.guess = [2048];
  const runTo = (to) => { while (e.now < to) { e.run(to); if (e.request) e.answer(2048); else break; } };
  runTo(Math.round(0.3 * F));
  const saved = e.save(), mark = e.edges.length, serialMark = e.serial.length;
  runTo(Math.round(0.48 * F));
  const first = e.edges.slice(mark), firstSerial = e.serial.slice(serialMark);
  e.load(saved);
  runTo(Math.round(0.48 * F));
  assert.deepEqual(e.edges.slice(mark), first, "bordas refeitas");
  assert.deepEqual(e.serial.slice(serialMark), firstSerial, "serial refeito");
});
