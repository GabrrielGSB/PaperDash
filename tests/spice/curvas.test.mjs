// Só as curvas necessárias: o que a tela pede é guardado, o resto não, e abrir uma ponta de prova
// no meio da simulação traz a curva nova sem parar nem perder o estado do circuito
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { board, LED, crossings } from "./arduino/board.mjs";
const require = createRequire(import.meta.url);
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const Probe = require("../../js/modulos/spice/esquematico/spice-probe.js");
const Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
require("../../js/modulos/spice/motor/spice-raw-parser.js");
const { LiveRunner } = require("../../js/modulos/spice/motor/spice-live-core.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("liveSaves com want guarda só o pedido, mais a corrente das bobinas", () => {
  const comps = [
    { id: "V1", kind: "vsource" }, { id: "R1", kind: "resistor" }, { id: "R2", kind: "resistor" },
    { id: "D1", kind: "led" }, { id: "C1", kind: "capacitor" }, { id: "L1", kind: "inductor" }
  ];
  const netlist = "* t\nV1 in 0 5\nR1 in a 1k\nL1 a out 10m\nC1 out 0 1u\n.end";
  const pinNets = { "V1:0": "in", "V1:1": "0", "R1:0": "in", "R1:1": "a", "R2:0": "a", "R2:1": "out", "D1:0": "out", "D1:1": "0", "C1:0": "out", "C1:1": "0", "L1:0": "a", "L1:1": "out" };
  const all = Probe.liveSaves(netlist, comps, pinNets);
  assert.ok(all.includes("v(in)") && all.includes("v(a)") && all.includes("@r1[i]") && all.includes("@d1[id]"), "sem want, guarda tudo");
  const few = Probe.liveSaves(netlist, comps, pinNets, { nets: ["out"], currents: ["D1"], traces: ["i(v1)"] });
  assert.deepEqual([...few].sort(), ["@d1[id]", "i(l1)", "i(v1)", "v(out)"].sort());
  const none = Probe.liveSaves(netlist, comps, pinNets, { nets: [], currents: [], traces: [] });
  assert.deepEqual(none, ["i(l1)"], "sem nada pedido, só o estado da bobina");
});

test("cada consumidor declara o que precisa guardar", () => {
  const data = Templates.getById("rc_step").schematic, p = Probe.create(data);
  const comp = (id) => data.components.find((c) => c.id === id);
  assert.deepEqual(p.describe({ comp: comp("R1") }, "i", { x: 0, y: 0 }).needs, { currents: ["R1"] });
  const power = p.describe({ comp: comp("R1") }, "p", { x: 0, y: 0 }).needs;
  assert.deepEqual(power.currents, ["R1"]);
  assert.equal(power.nets.length, 2);
  assert.deepEqual(p.resolveNeeds("v(out)"), { nets: ["out"] });
  assert.deepEqual(p.resolveNeeds("i(r1)"), { currents: ["R1"] });
  assert.deepEqual(p.resolveNeeds("i(v1)"), { currents: ["V1"] });
  for (const a of p.anchors(true)) assert.ok(a.needs?.nets?.length || a.needs?.currents?.length, "âncora declara o que precisa");
});

test("abrir curva no meio, sem MCU: recomeço guarda o capacitor e a bobina", async () => {
  const net = "* rlc\nV1 in 0 DC 5\nR1 in a 10\nL1 a out 10m\nC1 out 0 10u\nR2 out 0 1k\n.end";
  const sim = new Simulation();
  await sim.start();
  const r = new LiveRunner(sim, globalThis.SpiceRawParser.parseNgspiceRaw);
  // Como o app pede: só a tensão da saída, mais a corrente da bobina que o liveSaves sempre põe
  r.start(net, { maxStep: 2e-5, save: ["v(out)", "i(l1)"] });
  let got = await r.advance(2e-3);
  assert.deepEqual([...got.names].sort(), ["i(l1)", "v(out)"]);
  const v0 = r.last.get("v(out)"), t0 = r.time;
  assert.ok(v0 > 0.1, `capacitor carregando: ${v0}`);
  // A pessoa abriu a ponta de prova no nó do meio: o conjunto guardado cresce, o estado continua
  await r.restart({ save: ["v(out)", "v(a)", "i(l1)"] });
  got = await r.advance(3e-3);
  assert.ok(got.names.includes("v(a)"), "curva nova chegou");
  assert.ok(got.time[0] >= t0, "tempo não voltou");
  near(got.cols[got.names.indexOf("v(out)")][0], v0, 0.05, "tensão continua de onde estava");
  assert.ok(r.last.get("v(out)") > v0, "e segue carregando");
});

test("abrir curva no meio, com Arduino: corrente do LED chega e o blink não perde o ritmo", async () => {
  const b = await board("blink", { pins: { d13: "d13" }, circuit: LED, save: [], maxStep: 1e-3, threads: 2 });
  assert.deepEqual(b.sync.saves([]), ["v(d13)"], "lista vazia pedida guarda só o nó funcional, não tudo");
  await b.run(0.6);
  assert.ok(![...b.cols.keys()].some((n) => n.includes("dled")), "corrente do LED ainda não é guardada");
  await b.sync.update({ netlist: `* teste\n${LED}\n.end`, maxStep: 1e-3, save: ["@dled[id]"], arduino: { pins: { d13: "d13" } } });
  await b.run(1.6);
  assert.ok([...b.cols.keys()].some((n) => n.includes("dled")), `corrente do LED passou a ser guardada: ${[...b.cols.keys()]}`);
  assert.ok(Math.max(...b.curve("d13")) > 4, "pino continua piscando");
  const ups = crossings(b, "d13", 2.5).filter((c) => c.up).map((c) => c.t);
  assert.ok(ups.length >= 2, `subidas: ${ups}`);
  near(ups[1] - ups[0], 1, 2e-3, "período do blink depois de abrir a curva");
  b.close?.();
});
