// Passo máximo adaptativo do tempo real: o teto sai do conteúdo do circuito — base maior no trecho calmo,
// fonte ou relógio rápido derruba, RC lento sobe, e o passo fixado pela pessoa vale como está
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { board, LED } from "./arduino/board.mjs";
const require = createRequire(import.meta.url);
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
const Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
require("../../js/modulos/spice/motor/spice-raw-parser.js");
const { LiveRunner } = require("../../js/modulos/spice/motor/spice-live-core.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {};
const stepOf = (lines, arduino = false, control = {}) =>
  Number(/^\.tran (\S+)/.exec(Net.buildSimControlDirectives({ analysisType: "live", ...control }, lines, arduino)[0])[1]);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("o teto sai do conteúdo: base, fonte rápida, relógio, RC lento e passo fixado", () => {
  assert.equal(stepOf(["R1 a 0 1k"]), 1e-2, "sem placa, trecho calmo");
  assert.equal(stepOf(["R1 a 0 1k"], true), 5e-3, "com placa");
  assert.equal(stepOf(["V1 a 0 SIN(0 5 50)", "R1 a 0 1k"]), 4e-4, "50 Hz: 50 passos por ciclo");
  assert.equal(stepOf(["V1 a 0 PULSE(0 5 0 1n 1n 5m 10m)", "R1 a 0 1k"]), 2e-4, "período de 10 ms");
  assert.equal(stepOf(["X1 clk CLOCK FREQ=1k"]), 2e-5, "relógio digital de 1 kHz");
  assert.equal(stepOf(["X1 clk CLOCK FREQ=5"]), 4e-3, "relógio digital de 5 Hz");
  assert.equal(stepOf(["V1 in 0 5", "R1 in out 100k", "C1 out 0 10u"]), 2.5e-2, "RC de 1 s sobe até o teto de 25 ms");
  assert.equal(stepOf(["V1 in 0 5", "R1 in out 10k", "C1 out 0 10u"]), 1e-2, "RC de 0,1 s: um décimo da constante");
  assert.equal(stepOf(["V1 in 0 5", "R1 in out 100k", "C1 out 0 10u", "D1 out 0 LED"]), 1e-2, "com diodo não sobe além da base");
  assert.equal(stepOf(["V1 in 0 5", "C1 in 0 10u"]), 1e-2, "capacitor sem resistor vizinho não sobe");
  assert.equal(stepOf(["R1 a 0 1k"], false, { liveStep: "1m" }), 1e-3, "passo fixado pela pessoa vale como está");
  assert.equal(stepOf(["V1 in 0 5", "R1 in out 100k", "C1 out 0 10u"], false, { liveSpeed: 0.1 }), 2.5e-3, "reprodução lenta, curva mais fina");
});

test("RC lento com o teto adaptativo: mesmo valor final, muito menos pontos", async () => {
  const net = "* rc\nV1 in 0 5\nR1 in out 100k\nC1 out 0 10u\n.end";
  const run = async (maxStep) => {
    const sim = new Simulation(); await sim.start();
    const r = new LiveRunner(sim, globalThis.SpiceRawParser.parseNgspiceRaw);
    r.start(net, { maxStep, save: ["v(out)"] });
    let points = 0;
    while (r.time < 5 - 1e-9) points += (await r.advance(Math.min(0.033, 5 - r.time))).time.length;
    return { points, last: r.last.get("v(out)") };
  };
  const fine = await run(1e-3), adapted = await run(stepOf(net.split("\n").slice(1, -1)));
  near(adapted.last, fine.last, 1e-3, "valor final igual ao do teto fino");
  near(adapted.last, 5 * (1 - Math.exp(-5)), 1e-3, "valor final exato do RC");
  assert.ok(adapted.points < fine.points / 4, `pontos: ${adapted.points} contra ${fine.points}`);
});

test("botão e PWM com o teto da placa: mesmos apertos e mesmas bordas", async () => {
  const press = [[20e-3, 30e-3], [70e-3, 1e-4], [90e-3, 3e-4], [90.6e-3, 3e-4], [91.2e-3, 20e-3], [130e-3, 5e-5]];
  const pwl = press.flatMap(([a, d]) => [a, 0, a + 1e-7, 5, a + d, 5, a + d + 1e-7, 0]).join(" ");
  const circuit = `Vb b 0 PWL(0 0 ${pwl})\nSb d2 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)\n${LED}`;
  const counts = [];
  for (const maxStep of [1e-3, stepOf(circuit.split("\n"), true)]) {
    const b = await board("botao", { pins: ["d2", "d13"], circuit, maxStep, threads: 2 });
    await b.run(0.3);
    counts.push([b.text, b.edges.length, b.points]);
    b.close?.();
  }
  assert.equal(counts[1][0], counts[0][0], "a mesma contagem de apertos, inclusive os de 50 µs");
  assert.equal(counts[1][1], counts[0][1], "as mesmas bordas");
  assert.ok(counts[1][2] < counts[0][2], `menos pontos: ${counts[1][2]} contra ${counts[0][2]}`);
});
