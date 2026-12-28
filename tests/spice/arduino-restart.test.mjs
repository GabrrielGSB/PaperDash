// Recomeçar o ngspice, trocar o circuito e reiniciar o programa, com o Arduino rodando
import test from "node:test";
import assert from "node:assert/strict";
import { board, crossings, worstRC, net, hex, LED } from "./arduino/board.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("recomeçar por falta de memória não desalinha os dois tempos", async () => {
  const circuit = "R1 d8 d2 1k\nC1 d2 0 1u\nR2 d12 0 10k", pins = ["d2", "d8", "d12"], tau = 1.025e-3;
  const once = await (await board("int_dentro", { pins, circuit })).run(0.2);
  const many = await (await board("int_dentro", { pins, circuit, maxStored: 2000 })).run(0.2);
  assert.ok(once.restarts === 0 && many.restarts > 8, `${many.restarts} recomeços`);
  const [a, c] = [once, many].map((b) => b.edges.filter((e) => e.pin === "d12"));
  assert.equal(a.length, c.length);
  a.forEach((e, i) => near(c[i].t, e.t, 3e-6 * (i + 1), "resposta"));
  assert.ok(worstRC(many, "d2", many.edges.filter((e) => e.pin === "d8" && e.mode === "out"), tau) < 0.01, "curva exata");
  assert.ok(many.time.every((t, i) => !i || t >= many.time[i - 1]), "tempo sempre crescente");
});

test("PWM com recomeços: nenhuma borda perdida nem repetida", async () => {
  const b = await (await board("pwm", { pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 2.2u", maxStored: 3000 })).run(0.4);
  const edges = b.edges.filter((e) => e.pin === "d9" && e.mode === "out");
  assert.ok(b.restarts > 3, `${b.restarts} recomeços`);
  assert.ok(worstRC(b, "a0", edges, 1025 * 2.2e-6) < 0.01);
});

test("motor novo no meio: a mesma curva, e nenhuma borda perdida", async () => {
  const b = await (await board("int_dentro", { pins: ["d2", "d8", "d12"], circuit: "R1 d8 d2 1k\nC1 d2 0 1u\nR2 d12 0 10k", maxLost: 150 })).run(0.15);
  assert.ok(b.engines > 3, `${b.engines} motores`);
  assert.ok(worstRC(b, "d2", b.edges.filter((e) => e.pin === "d8" && e.mode === "out"), 1.025e-3) < 0.01);
});

test("trocar o circuito não reinicia o programa", async () => {
  const b = await board("blink", { pins: ["d13"], circuit: LED });
  await b.run(0.7);
  const cycles = b.sync.uno.cpu.cycles;
  // O nó do pino muda de nome, e o resistor de valor
  await b.sync.update({ netlist: net("R1 saida x 1k\nC1 x 0 1u"), save: ["v(saida)", "v(x)"], from: { saida: "d13" }, arduino: { pins: { d13: "saida" } } });
  await b.run(1.7);
  assert.ok(b.sync.uno.cpu.cycles > cycles + 15e6);
  const e = b.edges.filter((x) => x.mode === "out");
  near(e.at(-1).t, 1.5, 1e-3, "última borda");
  assert.ok(b.sync.ng.last.get("v(x)") < 0.01, "apagado depois de 1,5 s");
});

test("ligar um pino ao circuito, e soltar, com o programa rodando", async () => {
  const b = await board("botao", { pins: ["d13"], circuit: LED });
  await b.run(0.05);
  assert.equal(b.sync.uno.level("d2"), true, "solto com pull-up lê alto");
  await b.sync.update({ netlist: net(`${LED}\nRb d2 0 100`), save: ["v(d13)", "v(d2)"], arduino: { pins: { d13: "d13", d2: "d2" } } });
  await b.run(0.1);
  assert.ok(b.sync.volts("d13") > 4, "aperto visto: LED aceso");
  await b.sync.update({ netlist: net(LED), save: ["v(d13)"], arduino: { pins: { d13: "d13" } } });
  await b.run(0.15);
  assert.ok(b.sync.volts("d13") < 0.1, "solto de novo: LED apagado");
});

test("reiniciar o programa: o tempo do circuito segue, e a EEPROM fica", async () => {
  const b = await board("blink", { pins: ["d13"], circuit: LED });
  await b.run(0.3);
  assert.ok(b.sync.volts("d13") > 4);
  b.sync.uno.eeprom.memory[5] = 42;
  b.sync.boot();
  assert.equal(b.sync.uno.eeprom.memory[5], 42);
  await b.run(1.4);
  const e = b.edges.filter((x) => x.mode === "out" && !x.high && x.t > 0.31);
  near(e[0].t, 0.8, 1e-3, "apaga 0,5 s depois de reiniciar");
  b.sync.boot(hex("eco"));
  await b.go(0.02);
  assert.match(b.text, /^1/, "outro programa, no mesmo circuito");
});

test("Serial: o que se digita chega ao programa, também com voltas no tempo", async () => {
  const b = await board("eco", { pins: ["d3"], circuit: "Vs s 0 PULSE(0 5 1m 1u 1u 1m 2m)\nR1 s d3 1k" });
  await b.go(0.01);
  const long = "HAL".repeat(15);
  b.sync.type(long);
  await b.run(0.06, 0.005);
  assert.equal(b.text.split("\n")[1], "IBM".repeat(15));
});

test("quadros minúsculos (câmera lenta) andam e dão o mesmo resultado", async () => {
  const b = await board("int_fora", { pins: ["d2", "d12"], circuit: "Vs s 0 PULSE(0 5 100u 1n 1n 10m 20m)\nR1 s d2 1k\nC1 d2 0 100n\nR2 d12 0 10k", maxStep: 1e-6 });
  await b.run(1.5e-4, 1e-5);
  await b.run(1.6e-4, 5e-8);
  await b.run(3e-4, 1e-5);
  const e = b.edges.filter((x) => x.pin === "d12").at(-1);
  near(e.t, 1e-4 + 1e-4 * Math.log(2.5), 3e-6, "resposta");
});

test("soltar um pino com o LED aceso converge, com LEDs e resistores diferentes", async () => {
  for (const [r, n] of [[220, 1.8], [1, 2], [47, 1.2], [1000, 3]]) for (const extra of ["", "\nLx led y 1m\nRy y 0 1k"]) {
    const b = await board("blink", { pins: ["d13"], circuit: `Rled d13 led ${r}\nDled led 0 LED\n.model LED D(IS=1e-20 N=${n} RS=5)${extra}` });
    for (let k = 1; k <= 4; k++) { await b.run(0.03 * k); assert.ok(b.sync.volts("d13") > 1.5, "aceso"); b.sync.boot(); }
  }
});
