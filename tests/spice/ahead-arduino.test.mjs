// O adiantamento adaptativo do Arduino: não especula atravessando leitura analógica ainda mudando,
// pausa após sequência de previsões erradas e nunca muda o resultado.
// Rode com: node ferramentas/testar.mjs ahead-arduino
import test from "node:test";
import assert from "node:assert/strict";
import { board } from "./arduino/board.mjs";

const all = (b) => ({ text: b.text, time: b.time, cols: [...b.cols], edges: b.edges, reads: b.reads, cycles: b.sync.uno.cpu.cycles, data: [...b.sync.uno.peek()], low: b.sync.uno.low });
async function both(name, options, sim) {
  const [one, two] = await Promise.all([1, 2].map(async (threads) => {
    const b = await board(name, { threads, ...options });
    await b.run(sim);
    return b;
  }));
  const a = all(one), c = all(two);
  for (const k in a) assert.deepEqual(c[k], a[k], k);
  assert.equal(one.sync.used, 0);
  two.close?.();
  return two;
}

test("PWM filtrado no ADC: leitura mudando não é especulada e nada se perde", async () => {
  const b = await both("pwm", { pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 2.2u", maxStep: 1e-3 }, 1.0);
  assert.ok(b.sync.used >= 10, `${b.sync.used} aproveitados`);
  assert.equal(b.sync.wasted, 0, `${b.sync.wasted} perdidos`);
});

test("tensão variando no ADC: a pausa segura as perdas sem mudar leitura nenhuma", async () => {
  const b = await both("pot", { pins: ["a0"], circuit: "Va a0 0 SIN(2.5 2 7)", save: ["v(a0)"] }, 0.25);
  assert.ok(b.sync.used >= 20, `${b.sync.used} aproveitados`);
  assert.ok(b.sync.wasted <= 30, `${b.sync.wasted} perdidos`);
});

test("botão cruzando no meio do trecho: perda por trecho encurtado não pausa o adiantamento", async () => {
  const b = await both("botao", { pins: ["d2", "d13"], circuit: "Vb b 0 PULSE(5 0 11.3m 1u 1u 7.7m 31m)\nRb b d2 1k\nR13 d13 0 1k", save: ["v(d2)", "v(d13)"] }, 0.25);
  assert.ok(b.sync.used >= 25, `${b.sync.used} aproveitados, ${b.sync.wasted} perdidos`);
  assert.equal(b.sync.aheadPause, 4, "a pausa não cresceu com perdas de cruzamento");
});

test("blink: adiantamento continua aproveitando quase tudo", async () => {
  const b = await both("blink", { pins: ["d13"], circuit: "R13 d13 0 1k" }, 0.5);
  assert.ok(b.sync.used > 50, `${b.sync.used} aproveitados`);
  assert.ok(b.sync.wasted <= 1, `${b.sync.wasted} perdidos`);
});
