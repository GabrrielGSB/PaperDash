// O Worker e o controlador do tempo real com um Arduino, sem navegador: o Worker roda aqui mesmo
import test from "node:test";
import assert from "node:assert/strict";
import { hex, net, LED } from "./arduino/board.mjs";
globalThis.self = globalThis;
const replies = [];
globalThis.postMessage = (msg) => replies.push(msg);
await import("../../js/modulos/spice/motor/spice-worker.js");
const engine = globalThis.onmessage;
const post = globalThis.postMessage;
const ask = async (msg) => { globalThis.postMessage = post; replies.length = 0; await engine({ data: { type: "live", id: 1, ...msg } }); return replies.at(-1); };
await import("../../js/modulos/spice/motor/spice-live.js");
const circuit = (name, extra = {}) => ({ netlist: net(LED), maxStep: 1e-4, uic: true, save: ["v(d13)"], arduino: { hex: hex(name), pins: { d13: "d13" }, ...extra } });

test("Worker: começar, avançar, digitar, trocar o circuito e reiniciar", async () => {
  assert.equal((await ask({ op: "start", ...circuit("eco") })).error, undefined);
  let r = await ask({ op: "advance", dt: 0.01 });
  assert.match(String.fromCharCode(...r.serial), /^1/);
  assert.deepEqual(r.names, ["v(d13)"]);
  await ask({ op: "arduino", act: "type", text: "HAL" });
  r = await ask({ op: "advance", dt: 0.01 });
  assert.equal(String.fromCharCode(...r.serial), "IBM");
  await ask({ op: "update", netlist: net("R1 d13 0 1k"), maxStep: 1e-4, save: ["v(d13)"], arduino: { pins: { d13: "d13" } } });
  await ask({ op: "arduino", act: "boot", hex: hex("blink") });
  r = await ask({ op: "advance", dt: 0.02 });
  assert.ok(r.cols[0].at(-1) > 4.5, "o programa novo acende o pino 13");
  assert.match((await ask({ op: "arduino", act: "boot", hex: "lixo" })).error, /hex/);
});

test("Worker: sem Arduino, o tempo real é o de antes, e as ordens dele são recusadas", async () => {
  const { arduino, ...plain } = circuit("eco");
  await ask({ op: "start", ...plain, netlist: net("V1 d13 0 DC 5\nR1 d13 0 1k") });
  const r = await ask({ op: "advance", dt: 1e-3 });
  assert.equal(r.serial, undefined);
  assert.ok(Math.abs(r.cols[0].at(-1) - 5) < 1e-6);
  assert.match((await ask({ op: "arduino", act: "boot" })).error, /Não há um Arduino/);
});

class Here { // o Worker no mesmo processo, com as mensagens em ordem
  constructor() { this.queue = Promise.resolve(); }
  postMessage(data) { this.queue = this.queue.then(async () => { if (this.dead || Here.stuck) return; globalThis.postMessage = (m) => { if (!this.dead) this.onmessage({ data: m }); }; await engine({ data }); }); }
  terminate() { this.dead = true; }
}
const until = async (ok, ms) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) assert.fail("demorou demais"); await new Promise((r) => setTimeout(r, 10)); } };

test("controlador: Serial, ordens em sequência, pausa e parada", async () => {
  globalThis.Worker = Here;
  let text = "", error = null;
  const live = globalThis.SpiceLive.create({ onFrame() {}, onError: (e) => { error = e; }, arduino: { onSerial: (b) => { text += String.fromCharCode(...b); } }, workerUrl: "x" });
  live.start(circuit("eco"));
  delete globalThis.Worker; // este Worker de mentira não serve para o ngspice: aqui, tudo fica numa thread só
  await until(() => text.startsWith("1\r\n") || error, 15000);
  live.order({ act: "type", text: "HA" });
  live.order({ act: "type", text: "L" });
  await until(() => text.includes("IBM") || error, 15000);
  live.pause();
  live.order({ act: "boot" });
  live.resume();
  await until(() => text.split("1\r\n").length > 2 || error, 15000);
  assert.equal(error, null);
  assert.ok(live.plot().numPoints > 10);
  live.stop();
});

test("controlador: um motor que não responde vira erro, e não tela parada", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let error = null;
  globalThis.Worker = class extends Here { postMessage(m) { if (m.op === "advance") return; queueMicrotask(() => this.onmessage({ data: { type: "live", id: m.id } })); } };
  const live = globalThis.SpiceLive.create({ onFrame() {}, onError: (e) => { error = e; }, workerUrl: "x" });
  live.start(circuit("blink"));
  const real = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  await real();
  for (let k = 0; k < 29; k++) { t.mock.timers.tick(1000); await real(); }
  assert.equal(error, null);
  for (let k = 0; k < 3; k++) { t.mock.timers.tick(1000); await real(); }
  assert.match(error.message, /parou de responder/);
});

test("Worker: olhar, mudar registrador, passo, pular função e curva de registrador", async () => {
  await ask({ op: "start", ...circuit("blink") });
  await ask({ op: "advance", dt: 0.01 });
  let s = (await ask({ op: "arduino", act: "look" })).state;
  assert.equal(s.data.length, 2304);
  assert.equal(s.data[0x25] & 0x20, 0x20, "PORTB: pino 13 em alto");
  // Apagar pelo registrador apaga o circuito
  await ask({ op: "arduino", act: "poke", addr: 0x25, value: 0 });
  let r = await ask({ op: "advance", dt: 1e-3 });
  assert.ok(r.cols[0].at(-1) < 0.1, "LED apagado");
  await ask({ op: "arduino", act: "watch", list: [{ name: "reg(portb.5)", addr: 0x25, bit: 5 }, { name: "reg(tcnt1)", addr: 0x84, wide: true }] });
  // Uma instrução por vez: o programa e o circuito andam juntos
  for (let k = 0; k < 40; k++) {
    const a = (await ask({ op: "arduino", act: "look" })).state, d = (await ask({ op: "arduino", act: "step" }));
    assert.ok(d.state.cycles > a.cycles && d.state.cycles - a.cycles <= 8, `${d.state.cycles - a.cycles} ciclos`);
    assert.ok(Math.abs(d.state.time - d.state.cycles / 16e6) < 1e-6);
  }
  // delay(500) chama micros() e yield(): achar uma chamada e pulá-la
  for (let k = 0; k < 200 && !s.calls; k++) s = (await ask({ op: "arduino", act: "step" })).state;
  assert.ok(s.calls, "chegou a uma chamada");
  const back = s.pc + ((s.op & 0xfe0e) === 0x940e ? 2 : 1);
  assert.equal((await ask({ op: "arduino", act: "over" })).running, true);
  for (r = {}; !r.stopped; ) r = await ask({ op: "advance", dt: 0.01, look: true });
  assert.equal(r.state.pc, back);
  // Curvas: o PORTB muda junto com o pino
  await ask({ op: "arduino", act: "boot" });
  r = await ask({ op: "advance", dt: 0.6 });
  assert.deepEqual(r.names, ["v(d13)", "reg(portb.5)", "reg(tcnt1)"]);
  assert.ok(r.time.every((t, i) => !i || t >= r.time[i - 1]), "tempo crescente");
  // Fora da rampa de 50 ns das bordas, o registrador e o pino dizem o mesmo
  const edges = r.time.filter((t, i) => i && r.cols[1][i] !== r.cols[1][i - 1]);
  assert.equal(edges.length, 2);
  r.time.forEach((t, i) => { if (edges.every((e) => Math.abs(t - e) > 1e-7)) assert.equal(r.cols[1][i], r.cols[0][i] > 2.5 ? 1 : 0, `em ${t}`); });
  assert.ok(new Set(r.cols[2]).size > 20, "TCNT1 andando");
});
