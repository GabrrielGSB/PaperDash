// PWM médio: acima de 2 kHz, sem ponta de prova no nó e com filtro no circuito, o ngspice recebe a
// tensão média em vez de cada borda. LED direto, ponta de prova e opção fiel continuam fiéis
import test from "node:test";
import assert from "node:assert/strict";
import { board } from "./arduino/board.mjs";
import { esp } from "./esp32/placa.mjs";

const FILTRO9 = "Rf d9 f 1k\nCf f 0 10u";
const FILTRO2 = "Rf d2 f 1k\nCf f 0 10u";
const meanTail = (b, node, from) => {
  const v = b.curve(node), t = b.time;
  let sum = 0;
  for (let i = 1; i < t.length; i++) if (t[i] > from) sum += ((v[i] + v[i - 1]) / 2) * (t[i] - t[i - 1]);
  return sum / (t.at(-1) - from);
};

test("Arduino 62,5 kHz com filtro: vira médio e a tensão média é a do fiel", async () => {
  const medio = await board("pwm62k", { pins: { d9: "d9" }, circuit: FILTRO9, maxStep: 1e-3, threads: 2, save: ["v(f)"] });
  await medio.run(0.1);
  assert.equal(medio.sync.averaged.get("d9")?.hz, 62500);
  assert.ok(Math.abs(medio.sync.averaged.get("d9").duty - 0.25) < 0.01, `duty ${medio.sync.averaged.get("d9").duty}`);
  assert.ok(medio.points < 2000, `${medio.points} pontos`);
  medio.close?.();
  const fiel = await board("pwm62k", { pins: { d9: "d9" }, circuit: FILTRO9, maxStep: 1e-3, threads: 2, save: ["v(f)"], faithful: true });
  await fiel.run(0.1);
  assert.equal(fiel.sync.averaged.size, 0);
  assert.ok(fiel.points > 50000, `${fiel.points} pontos no fiel`);
  fiel.close?.();
  assert.ok(Math.abs(meanTail(medio, "f", 0.05) - meanTail(fiel, "f", 0.05)) < 0.05,
    `média ${meanTail(medio, "f", 0.05)} contra fiel ${meanTail(fiel, "f", 0.05)}`);
});

test("LED direto sem filtro e ponta de prova no nó continuam fiéis", async () => {
  const led = await board("pwm62k", { pins: { d9: "d9" }, circuit: "Rled d9 led 220\nDled led 0 LED\n.model LED D(IS=1e-20 N=1.8 RS=5)", maxStep: 1e-3, threads: 2, save: ["v(led)"] });
  await led.run(0.01);
  assert.equal(led.sync.averaged.size, 0);
  assert.ok(led.edges.length > 1000, `${led.edges.length} bordas`);
  led.close?.();
  const prova = await board("pwm62k", { pins: { d9: "d9" }, circuit: FILTRO9, maxStep: 1e-3, threads: 2, save: ["v(d9)", "v(f)"] });
  await prova.run(0.01);
  assert.equal(prova.sync.averaged.size, 0);
  prova.close?.();
});

test("ESP32 LEDC 20 kHz com filtro: médio, duty novo atualiza, frequência baixa e fiel voltam", async () => {
  const b = await esp("blink", { pins: { d2: "d2" }, circuit: FILTRO2, maxStep: 1e-3, threads: 2, save: ["v(f)"] });
  await b.run(0.05);
  b.sync.uno.setPwm(2, b.sync.uno.now, 16384, 20000);
  await b.run(0.15);
  assert.equal(b.sync.averaged.get("d2")?.hz, 20000);
  assert.ok(Math.abs(b.sync.uno.avgVolts.d2 - 0.825) < 0.01, `média ${b.sync.uno.avgVolts.d2} V`);
  const points = b.points;
  b.sync.uno.setPwm(2, b.sync.uno.now, 32768, 20000); // duty 50%
  await b.run(0.2);
  assert.ok(Math.abs(b.sync.uno.avgVolts.d2 - 1.65) < 0.01, `média nova ${b.sync.uno.avgVolts.d2} V`);
  assert.ok(b.points - points < 1000, `${b.points - points} pontos em 50 ms médios`);
  b.sync.setPwmFaithful(true); // opção fiel no meio: volta às bordas sem parar
  assert.equal(b.sync.averaged.size, 0);
  const edges = b.edges.length;
  await b.run(0.21);
  assert.ok(b.edges.length - edges > 100, `${b.edges.length - edges} bordas fiéis`);
  b.sync.setPwmFaithful(false);
  await b.run(0.26);
  assert.equal(b.sync.averaged.get("d2")?.hz, 20000);
  b.sync.uno.setPwm(2, b.sync.uno.now, 32768, 1000); // abaixo do limiar: fiel de novo
  await b.run(0.3);
  assert.equal(b.sync.averaged.size, 0);
  b.close?.();
});

const RC9 = "Rf d9 f 1k\nCf f 0 1u"; // constante de 1 ms: assenta logo
// No PWM rápido o pino fica em alto OCR + 1 dos 256 ciclos
const alto = (ocr) => (ocr + 1) / 256;
const arduino = () => board("pwm62k", { pins: { d9: "d9" }, circuit: RC9, maxStep: 1e-3, threads: 2, save: ["v(f)"] });

test("Arduino médio: o ciclo ativo sai de períodos inteiros", async () => {
  const b = await arduino();
  await b.run(0.002);
  assert.ok(Math.abs(b.sync.averaged.get("d9").duty - alto(63)) < 1e-9, `duty ${b.sync.averaged.get("d9").duty}`);
  b.close?.();
});

test("Arduino médio: acompanha o ciclo novo e sai quando o programa desliga o PWM", async () => {
  const b = await arduino();
  await b.run(0.012);
  b.sync.poke(0x88, 191); // OCR1AL: 75%
  await b.run(0.03);
  assert.ok(Math.abs(b.sync.averaged.get("d9")?.duty - alto(191)) < 1e-3, `duty ${b.sync.averaged.get("d9")?.duty}`);
  assert.ok(Math.abs(b.curve("f").at(-1) - 5 * alto(191)) < 0.02, `saída ${b.curve("f").at(-1)} V`);
  b.sync.poke(0x80, 0); // TCCR1A: desliga o PWM, e o pino fica em baixo
  await b.run(0.05);
  assert.equal(b.sync.averaged.size, 0);
  assert.ok(Math.abs(b.curve("f").at(-1)) < 0.02, `saída ${b.curve("f").at(-1)} V`);
  b.close?.();
});

test("ESP32 médio: sai quando o PWM é desligado", async () => {
  const b = await esp("blink", { pins: { d2: "d2" }, circuit: FILTRO2, maxStep: 1e-3, threads: 2, save: ["v(f)"] });
  await b.run(0.05);
  b.sync.uno.setPwm(2, b.sync.uno.now, 32768, 20000);
  await b.run(0.1);
  assert.equal(b.sync.averaged.size, 1);
  b.sync.uno.setPwm(2, b.sync.uno.now, 0, 0); // LEDC solto do pino
  await b.run(0.15);
  assert.equal(b.sync.averaged.size, 0);
  b.close?.();
});
