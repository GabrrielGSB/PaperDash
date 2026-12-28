// O ngspice em outra thread, com o Arduino adiantando o trecho seguinte: o resultado tem de ser o mesmo de uma thread só, ponto a ponto
import test from "node:test";
import assert from "node:assert/strict";
import { board, net, hex } from "./arduino/board.mjs";
import { run, Templates } from "./arduino/juntas.mjs";
import { WebWorker } from "./arduino/web-worker.mjs";
import { RemoteRunner, serve } from "../../js/modulos/spice/motor/spice-live-remote.js";

const all = (b) => ({ text: b.text, time: b.time, cols: [...b.cols], edges: b.edges, reads: b.reads, cycles: b.sync.uno.cpu.cycles, data: [...b.sync.uno.peek()], low: b.sync.uno.low });
// Faz o mesmo com uma e com duas threads
async function both(make, script) {
  const [one, two] = await Promise.all([1, 2].map(async (threads) => { const b = await make(threads); await script(b); return b; }));
  const a = all(one), c = all(two);
  for (const k in a) assert.deepEqual(c[k], a[k], k);
  assert.ok(one.time.length > 20 && one.sync.used === 0);
  return two;
}
const simple = (name, options) => (threads) => board(name, { threads, ...options });
const example = (id) => (threads) => run(structuredClone(Templates.getById(id).schematic), { threads, keep: true });

test("PWM e leitura analógica: tudo igual, e quase todo o adiantado é aproveitado", async () => {
  const b = await both(simple("pwm", { pins: ["d9", "a0"], circuit: "R1 d9 a0 1k\nC1 a0 0 1u", save: ["v(d9)", "v(a0)"], maxStep: 1e-3 }), (x) => x.run(0.3));
  assert.ok(b.sync.used > 10, `${b.sync.used} aproveitados, ${b.sync.wasted} perdidos`);
  const n = await both(example("ard_nano"), (x) => x.wait(0.5)); assert.ok(n.sync.used > 5 * n.sync.wasted);
});

test("entradas que mudam no meio de um trecho: botão, interrupção e tensão que varia", async () => {
  await both(simple("botao", { pins: ["d2", "d13"], circuit: "Vb b 0 PULSE(5 0 11.3m 1u 1u 7.7m 31m)\nRb b d2 1k\nR13 d13 0 1k", save: ["v(d2)", "v(d13)"] }), (x) => x.run(0.25));
  await both(simple("int_fora", { pins: ["d2", "d8"], circuit: "Vb d2 0 PULSE(0 5 3m 1u 1u 1.1m 4.7m)\nR8 d8 0 1k", save: ["v(d2)", "v(d8)"] }), (x) => x.run(0.1));
  await both(simple("pot", { pins: ["a0"], circuit: "Va a0 0 SIN(2.5 2 7)", save: ["v(a0)"] }), (x) => x.run(0.25));
});

test("a pessoa mexe entre um pedido e outro: digitar, escrever na memória, reiniciar, trocar o circuito", async () => {
  await both(simple("eco", { pins: ["d13"], circuit: "R13 d13 0 1k" }), async (x) => { await x.run(0.05); x.sync.type("HAL"); await x.run(0.1); x.sync.type("IBM"); await x.run(0.15); });
  await both(simple("blink", { pins: ["d13"], circuit: "R13 d13 0 1k" }), async (x) => {
    await x.run(0.1); x.sync.poke(0x25, 0); await x.run(0.15); x.sync.watch([{ name: "PORTB", addr: 0x25 }]); await x.run(0.2); x.sync.watch([]);
    await x.sync.update({ netlist: net("R13 d13 0 220"), maxStep: 1e-4, save: ["v(d13)"], arduino: { pins: { d13: "d13" } } }); await x.run(0.25);
    x.sync.boot(); await x.run(0.35); await x.sync.one(); await x.sync.one(); await x.run(0.4);
  });
});

test("peças: teclas, distância e telas", async () => {
  await both(example("ard_cofre"), async (x) => { await x.wait(0.5); for (const k of [5, 9]) { x.sync.setPart("KB1", { down: [k] }); await x.wait(0.12); x.sync.setPart("KB1", { down: [] }); await x.wait(0.15); } });
  await both(example("ard_ultrassom"), async (x) => { await x.wait(0.2); x.sync.setPart(x.sync.parts[0].id, { distance: 17 }); await x.wait(0.3); });
});

test("recomeços do ngspice e motor novo, com a memória cheia", async () => {
  const b = await both(simple("pwm", { pins: ["d9"], circuit: "R1 d9 out 1k\nC1 out 0 1u", save: ["v(d9)", "v(out)"], maxStored: 4000, maxLost: 300 }), (x) => x.run(0.3));
  assert.ok(b.restarts > 2 && b.engines > 1, `${b.restarts} recomeços, ${b.engines} motores`);
});

test("paradas e curvas de registradores continuam valendo", async () => {
  await both(simple("blink", { pins: ["d13"], circuit: "R13 d13 0 1k" }), async (x) => { x.sync.setBreaks([{ id: 1, type: "value", op: "change", value: 0, addr: 0x25, bit: 5 }]); await x.go(0.03); x.sync.setBreaks([]); await x.run(0.1); });
});

test("erros chegam como antes, e ninguém fica esperando se a outra thread morrer", async () => {
  for (const threads of [1, 2]) await assert.rejects(async () => { const b = await board("blink", { threads, pins: ["d13"], circuit: "R13 d13 0 1k\nX1 d13 0 naoexiste" }); await b.run(0.05); }, /unknown subckt|not parsed/i);
  const b = await board("blink", { threads: 2, pins: ["d13"], circuit: "R13 d13 0 1k" }); await b.run(0.02);
  const going = b.run(5); b.sync.ng.fail(new Error("morreu")); await assert.rejects(going, /morreu/); await assert.rejects(b.go(0.01), /morreu/); await b.close();
});

test("RemoteRunner e serve: uma ordem por vez, e o erro de start aparece na seguinte", async () => {
  const sent = [], r = new RemoteRunner((m) => sent.push(m)), log = [];
  const answer = serve(async () => { throw new Error("sem motor"); }, (m) => { log.push(m.error); r.receive(m); });
  r.start("x", { maxStep: 1 }); const go = r.go([]); for (const m of sent) answer(m);
  await assert.rejects(go); await assert.rejects(r.go([]), /sem motor/); assert.equal(log[0], "sem motor");
});

test("spice-worker.js: abre o ngspice em outro Worker, e segue num só quando não dá", async () => {
  const url = new URL("../../js/modulos/spice/motor/spice-worker.js", import.meta.url), results = [];
  for (const nested of ["sim", "não", "quebra"]) {
    const w = new WebWorker(url, { nested }); let opened = 0, id = 0;
    w.inner.on("message", (m) => { if (m?.opened) opened++; });
    const ask = (msg) => new Promise((resolve, reject) => { const mine = ++id; w.onmessage = ({ data }) => { if (data.id === mine) data.error ? reject(new Error(data.error)) : resolve(data); }; w.postMessage({ type: "live", id: mine, ...msg }); });
    await ask({ op: "start", netlist: net("R1 d9 out 1k\nC1 out 0 1u"), maxStep: 1e-3, uic: true, save: ["v(d9)", "v(out)"], arduino: { hex: hex("pwm"), pins: { d9: "d9" } } });
    const got = []; for (let k = 0; k < 4; k++) { const r = await ask({ op: "advance", dt: 0.033, look: true }); assert.equal(r.state.time, r.time.at(-1)); got.push([...r.time], ...r.cols.map((c) => [...c]), [...r.serial]); }
    // Sem Arduino, nada de segundo Worker
    const before = opened; await ask({ op: "start", netlist: net("V1 a 0 5\nR1 a 0 1k"), maxStep: 1e-4, save: ["v(a)"] }); assert.ok((await ask({ op: "advance", dt: 1e-3 })).cols[0].at(-1) > 4.99); assert.equal(opened, before);
    results.push(got); assert.equal(opened, nested === "não" ? 0 : 1, nested); await w.terminate();
  }
  assert.deepEqual(results[1], results[0]); assert.deepEqual(results[2], results[0]);
});
