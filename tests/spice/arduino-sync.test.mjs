// Arduino e ngspice no mesmo tempo, contra a solução exata de cada circuito
import test from "node:test";
import assert from "node:assert/strict";
import { board, crossings, exactRC, worstRC, LED, F } from "./arduino/board.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("Blink: período de 1 s com erro menor que 0,1%", async () => {
  const b = await (await board("blink", { pins: { d13: "d13" }, circuit: LED })).run(1.6);
  const ups = crossings(b, "d13", 2.5).filter((c) => c.up).map((c) => c.t);
  assert.equal(ups.length, 2);
  near(ups[1] - ups[0], 1, 1e-3, "período");
});

test("PWM com filtro RC de volta no analogRead", async () => {
  const b = await (await board("pwm", { pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 2.2u" })).run(0.4), tau = 1025 * 2.2e-6;
  const edges = b.edges.filter((e) => e.pin === "d9" && e.mode === "out"), f = exactRC(edges, tau);
  assert.equal(b.reads.length, 200);
  for (const r of b.reads) near(r.code + 0.5, (f(r.t) * 1024) / 5, 0.52, `leitura em ${r.t}`);
  assert.deepEqual(b.text.trim().split(/\s+/).slice(0, -1).map(Number), b.reads.map((r) => r.code));
  assert.ok(worstRC(b, "a0", edges, tau) < 0.005);
});

for (const fast of [false, true]) test(`botão sem delay: todos os apertos contados${fast ? " (rápido: só os longos)" : ""}`, async () => {
  const press = fast ? [[20e-3, 30e-3], [70e-3, 10e-3], [130e-3, 20e-3]] : [[20e-3, 30e-3], [70e-3, 1e-4], [90e-3, 3e-4], [90.6e-3, 3e-4], [91.2e-3, 20e-3], [130e-3, 5e-5]];
  const pwl = press.flatMap(([a, d]) => [a, 0, a + 1e-7, 5, a + d, 5, a + d + 1e-7, 0]).join(" ");
  const b = await (await board("botao", { pins: ["d2", "d13"], fast, circuit: `Vb b 0 PWL(0 0 ${pwl})\nSb d2 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)\n${LED}` })).run(0.3);
  const [count, loops] = b.text.split(/\s+/).map(Number);
  assert.equal(count, press.length);
  assert.ok(loops > 15000, `${loops} voltas`);
  const on = crossings(b, "d13", 2.5).filter((c) => c.up);
  press.forEach(([a], i) => near(on[i].t, a, fast ? 9e-3 : 3e-5, "LED"));
});

test("interrupção no instante do cruzamento, com o sinal vindo de fora", async () => {
  const b = await (await board("int_fora", { pins: ["d2", "d12"], circuit: "Vs s 0 PULSE(0 5 5m 1n 1n 10m 20m)\nR1 s d2 1k\nC1 d2 0 1u\nR2 d12 0 10k" })).run(0.2);
  const answers = b.edges.filter((e) => e.pin === "d12").slice(1);
  assert.equal(answers.length, 10);
  answers.forEach((e, i) => { const lag = e.t - (5e-3 + i * 20e-3 + 1e-3 * Math.log((5 - (i ? 5 * Math.exp(-10) : 0)) / 2)); assert.ok(lag > 0 && lag < 5e-6, `resposta em ${lag}`); });
});

test("interrupção provocada pelo próprio Arduino, e nenhuma borda perdida", async () => {
  const b = await (await board("int_dentro", { pins: ["d2", "d8", "d12"], circuit: "R1 d8 d2 1k\nC1 d2 0 1u\nR2 d12 0 10k" })).run(0.1);
  const e8 = b.edges.filter((e) => e.pin === "d8" && e.mode === "out"), tau = 1.025e-3, f = exactRC(e8, tau);
  let n = 0;
  for (const e of e8.filter((e) => e.high)) {
    const answer = b.edges.find((x) => x.pin === "d12" && x.t > e.t), t = e.t + 2.5e-8, cross = t + tau * Math.log((5 - f(t)) / 2);
    if (answer) { n++; assert.ok(answer.t - cross > 0 && answer.t - cross < 5e-6, `resposta em ${answer.t - cross}`); }
  }
  assert.ok(n >= 9, `${n} voltas`);
  assert.ok(worstRC(b, "d2", e8, tau) < 0.01);
});

test("analogRead previsto dá o mesmo que lido um a um", async () => {
  for (const [src, tol] of [["DC 3.301", 0], ["SIN(2.5 2 2)", 1]]) {
    const b = await (await board("pot", { pins: ["a0", "d9"], circuit: `Vp s 0 ${src}\nRp s a0 5k\nR9 d9 0 10k` })).run(0.25);
    assert.ok(b.reads.length > 1700, `${b.reads.length} leituras`);
    for (const r of b.reads.slice(1)) near(r.code, Math.floor(((tol ? 2.5 + 2 * Math.sin(4 * Math.PI * r.t) : 3.301) * 1024) / 5), tol, `leitura em ${r.t}`);
  }
});

// O avr8js muda o pino no fim da instrução: aqui, 62 ciclos em alto em vez de 64. A conta usa as bordas que ele deu
test("PWM de 62,5 kHz: média certa e nenhuma borda perdida", async () => {
  const b = await (await board("pwm62k", { pins: ["d9"], circuit: "Rf d9 f 1k\nCf f 0 100n", maxStep: 2e-5 })).run(5e-3);
  const e = b.edges.filter((x) => x.high), v = b.time.map((t, i) => [t, b.curve("d9")[i]]).filter(([t]) => t > 1e-3 && t <= 1e-3 + 200 * 256 / F);
  assert.ok(e.length > 300);
  assert.equal(crossings(b, "d9", 2.5).length, b.edges.filter((x) => x.t < b.time.at(-1)).length - 1);
  let area = 0;
  for (let i = 1; i < v.length; i++) area += ((v[i][1] + v[i - 1][1]) / 2) * (v[i][0] - v[i - 1][0]);
  const wide = e.at(-1).c - b.edges[b.edges.indexOf(e.at(-1)) - 1].c;
  assert.ok(256 - wide >= 60 && 256 - wide <= 66, `${256 - wide} ciclos em alto`);
  near(area / (v.at(-1)[0] - v[0][0]), (5 * (256 - wide)) / 256, 0.03, "média");
});

test("A0 lido como digital: a chave do programa segue o sinal, com o mesmo atraso curto", async () => {
  const b = await (await board("a0digital", { pins: ["a0", "d13"], circuit: `Vs s 0 PULSE(0 5 5m 1n 1n 5m 10m)\nR1 s a0 1k\nC1 a0 0 100n\n${LED}` })).run(0.06);
  const up = b.edges.filter((e) => e.pin === "d13" && e.high && e.t > 1e-3);
  assert.equal(up.length, 6);
  up.forEach((e, i) => { const lag = e.t - (5e-3 + i * 10e-3 + 1e-4 * Math.log(2.5)); assert.ok(lag > 0 && lag < 2e-6, `resposta em ${lag}`); });
});

test("biblioteca Servo: pulso de 1,5 ms a cada 20 ms", async () => {
  const b = await (await board("servo", { pins: ["d9"], circuit: "R1 d9 0 10k" })).run(0.14), e = b.edges.filter((x) => x.pin === "d9" && x.mode === "out"), up = e.filter((x) => x.high);
  assert.ok(up.length >= 4);
  for (let i = 1; i < up.length - 1; i++) { near(up[i + 1].t - up[i].t, 20e-3, 5e-5, "período"); near(e[e.indexOf(up[i]) + 1].t - up[i].t, 1472e-6, 1e-5, "pulso de 90°"); }
});
