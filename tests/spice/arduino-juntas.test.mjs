// As peças do Arduino juntas: o cofre do exemplo, e o Mega com todas ao mesmo tempo (arduino/tudo.ino)
import test from "node:test";
import assert from "node:assert/strict";
import { run, everything, add, C, Templates } from "./arduino/juntas.mjs";
const LCD = { VSS: "0", VDD: "5V", V0: "0", RS: "RS", RW: "0", E: "E", D4: "L4", D5: "L5", D6: "L6", D7: "L7", A: "5V", K: "0" }, V = { VCC: "5V", GND: "0" };
const PAD = Object.fromEntries(["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"].map((n, i) => [n, `T${i}`]));

test("cofre: senha certa abre por 3 s, errada não abre, * limpa; a pilha não encosta nas variáveis", async () => {
  const b = await run(structuredClone(Templates.getById("ard_cofre").schematic)); assert.deepEqual(b.g.erc, []); assert.deepEqual(Object.keys(b.g.arduino.pins), ["d13"]);
  await b.wait(0.6); assert.equal(b.view("SERVO1").angle, 0); const empty = b.dots(); assert.ok(empty > 100);
  await b.press("12"); const two = b.dots(); await b.press("3"); assert.ok(two > empty && b.dots() > two, "um asterisco por tecla");
  await b.press("*"); assert.equal(b.dots(), empty, "limpou"); await b.press("1234#"); await b.wait(0.6);
  assert.equal(b.text, "Aberto\r\n"); assert.equal(b.view("SERVO1").angle, 90); await b.wait(3); assert.ok(b.view("SERVO1").angle < 1); assert.equal(b.dots(), empty);
  await b.press("4321#"); await b.wait(0.2); assert.equal(b.text, "Aberto\r\nSenha errada\r\n"); assert.ok(b.view("SERVO1").angle < 1);
  assert.ok(b.min > 0x100 + 795 + 1024, `a pilha desceu até 0x${b.min.toString(16)}`);
});

test("cofre: a senha digitada depressa não perde tecla, com os cliques colados ou todos no mesmo quadro", async () => {
  const b = await run(structuredClone(Templates.getById("ard_cofre").schematic)), set = (down) => b.sync.setPart("KB1", { down }); await b.wait(0.6);
  for (const k of [0, 1, 2, 4, 14]) { set([k]); set([]); } await b.wait(1.5); assert.equal(b.text, "Aberto\r\n", "de uma vez só"); await b.wait(3);
  for (const k of [0, 1, 2, 4, 14]) { set([k]); await b.wait(0.02); set([]); await b.wait(0.03); } await b.wait(1.3); assert.equal(b.text, "Aberto\r\nAberto\r\n", "20 cliques por segundo"); await b.wait(3);
  for (const k of [0, 0, 0, 0, 14]) { set([k]); set([]); } await b.wait(1.4); assert.match(b.text, /Senha errada\r\n$/, "a mesma tecla repetida conta de novo");
});

test("Mega com as sete peças: cada uma responde, e trocar fios ou reiniciar não atrapalha as outras", async () => {
  const d = everything(), b = await run(d, { program: "tudo" }); assert.deepEqual(b.g.erc, []); assert.equal(Object.keys(b.g.arduino.light).length, 20);
  const last = () => b.text.trim().split("\r\n").filter((l) => /^cm/.test(l)).at(-1);
  await b.wait(1.3); assert.match(b.text, /^pronto/); assert.equal(last(), "cm 49 C 25 % 60"); assert.equal(b.view("SERVO1").angle, 30);
  await b.press("5"); await b.wait(0.2); assert.deepEqual([b.lcd("LCD1"), b.lcd("LCD2"), b.view("SERVO1").angle], [["paralelo", "5"], ["dois fios", "5"], 100]); assert.ok(b.dots() > 50);
  b.sync.setPart("DHT1", { temperature: 31, humidity: 44 }); b.sync.setPart("SONAR1", { distance: 120 }); await b.wait(2.3); assert.equal(last(), "cm 119 C 31 % 44");
  const more = add(structuredClone(d), C("R7", "resistor", 2000, 0, { value: "1k" }), { 1: "SERVO", 2: "0" }); await b.change(more); await b.press("2"); await b.wait(0.3); assert.equal(b.view("SERVO1").angle, 40);
  more.components = more.components.filter((c) => !/OLED1/.test(c.id)); await b.change(more); await b.press("3"); assert.equal(b.lcd("LCD2")[1], "3");
  await b.change(d); b.sync.boot(); await b.wait(1.3); await b.press("7"); assert.deepEqual([b.lcd("LCD1")[1], b.lcd("LCD2")[1]], ["7", "7"]); assert.ok(b.dots() > 30);
});

test("peças iguais nos mesmos fios: dois LCDs, duas telas e dois servos mostram o mesmo", async () => {
  const d = everything(); add(d, C("LCD3", "lcd1602", 3000, 0), LCD); add(d, C("OLED2", "oled", 3000, 800), { ...V, SDA: "SDA", SCL: "SCL" }); add(d, C("SERVO2", "servo", 3000, 400), { ...V, SIG: "SERVO" });
  const b = await run(d, { program: "tudo" }); assert.deepEqual(b.g.erc, []); await b.wait(1.4); await b.press("6"); await b.wait(0.2);
  assert.deepEqual(b.lcd("LCD3"), ["paralelo", "6"]); assert.deepEqual(b.lcd("LCD1"), b.lcd("LCD3")); assert.equal(b.view("OLED1").dots, b.view("OLED2").dots); assert.deepEqual([b.view("SERVO1").angle, b.view("SERVO2").angle], [120, 120]);
});

test("dois teclados nos mesmos fios passam pelo circuito, e os dois funcionam", async () => {
  const d = add(everything(), C("KB2", "keypad4x4", 3000, 0), PAD), b = await run(d, { program: "tudo" }); assert.equal(Object.keys(b.g.arduino.pins).length, 9); await b.wait(1.2);
  for (const [id, k] of [["KB1", 0], ["KB2", 5]]) for (const down of [[k], []]) { d.components.find((c) => c.id === id).down = down; await b.change(d); await b.wait(0.08); }
  assert.deepEqual(b.text.match(/tecla ./g), ["tecla 1", "tecla 5"]);
});

test("modo rápido, e paradas com passos no meio, não atrapalham as peças", async () => {
  const fast = await run(everything(), { program: "tudo", fast: true }); await fast.wait(1.4); await fast.press("4"); await fast.wait(0.2); assert.deepEqual([fast.lcd("LCD1")[1], fast.lcd("LCD2")[1], fast.view("SERVO1").angle], ["4", "4", 80]);
  const b = await run(everything(), { program: "tudo" }), q = b.sync; q.uno.track(true); q.setBreaks([{ id: 1, type: "access", from: 0x120, to: 0x12d, read: true, write: true }]); let hits = 0;
  while (q.time < 1) { const got = await q.advance(0.03); if (!got.stopped) continue; hits++; for (let i = 0; i < 5; i++) await q.one(); if (q.over()) while (!(await q.advance(0.01)).stopped); if (hits > 20) q.setBreaks([]); }
  q.uno.track(false); await b.wait(0.5); await b.press("1"); await b.wait(0.2); assert.ok(hits > 20); assert.deepEqual([b.lcd("LCD2"), b.view("SERVO1").angle], [["dois fios", "1"], 20]);
});
