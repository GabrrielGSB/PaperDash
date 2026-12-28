// Pontas de prova: tensão, corrente e potência conferidas com contas, a partir de simulações de verdade
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
const Net = globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js"), Probe = require("../../js/modulos/spice/esquematico/spice-probe.js"), Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");

async function simulate(data, directive) {
  const netlist = Probe.withCurrents(Net.generate(data, { title: "t", directives: [directive] }).netlist, data.components), sim = new Simulation();
  await sim.start();
  sim.setNetList(netlist);
  const r = await sim.runSim(), isComplex = /^\.ac/.test(directive), [x, ...rest] = r.data, traces = {};
  const re = (v) => Float64Array.from(v, (q) => (isComplex ? q.real : q)), im = (v) => (isComplex ? Float64Array.from(v, (q) => q.img) : null);
  for (const t of rest) traces[t.name.toLowerCase()] = { name: t.name, data: re(t.values), imag: im(t.values) };
  return { kind: isComplex ? "ac" : "tran", isComplex, xData: re(x.values), traces, stepLabel: "" };
}
const two = (id, kind, x, value, extra) => ({ id, kind, x, y: 0, rot: 0, value, ...extra });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const at = (plot, w, t) => w.re[plot.xData.findIndex((x) => x >= t)];

test("RC: tensão no rótulo e nos componentes, corrente e potência em R, C e fonte", async () => {
  const data = Templates.getById("rc_step").schematic, plot = await simulate(data, ".tran 5u 5m"), p = Probe.create(data), c = (id) => ({ comp: data.components.find((x) => x.id === id) });
  const get = (t, m) => { const d = p.describe(t, m, { x: 0, y: 0 }); return [d.label, at(plot, d.compute(plot), 1e-3)]; };
  const vc = 5 * (1 - Math.exp(-1)), i = (5 - vc) / 1e3;
  let [l, v] = get(c("L_OUT"), "v"); assert.equal(l, "V(OUT)"); near(v, vc, 0.02, l);
  [l, v] = get(c("R1"), "v"); assert.equal(l, "V(IN,OUT)"); near(v, 5 - vc, 0.02, l);
  [l, v] = get(c("R1"), "i"); assert.equal(l, "I(R1)"); near(v, i, 2e-5, l);
  [, v] = get(c("C1"), "i"); near(v, i, 3e-5, "I(C1)");
  [, v] = get(c("V1"), "i"); near(v, -i, 2e-5, "I(V1)");
  [l, v] = get(c("R1"), "p"); assert.equal(l, "P(R1)"); near(v, (5 - vc) * i, 1e-4, l);
  [, v] = get(c("V1"), "p"); near(v, -5 * i, 1e-4, "P(V1), que fornece");
  [l, v] = get({ wire: data.wires.find((w) => w.id === "w2") }, "v"); assert.equal(l, "V(OUT)");
  [l, v] = get(c("L_OUT"), "i"); near(v, i, 3e-5, "corrente no fio entre R1 e C1");
  assert.ok(p.describe(c("G1"), "v", { x: 0, y: 0 }).reason);
  assert.ok(p.describe(c("L_OUT"), "p", { x: 0, y: 0 }).reason);
});

test("diodo, MOSFET e transistor: correntes pedidas ao ngspice", async () => {
  const data = {
    components: [
      two("V1", "vsource", 0, "DC 5"), { id: "D1", kind: "diode", x: 100, y: 0, rot: 0, model: "D_IDEAL" }, two("R1", "resistor", 100, "1k", { y: 80 }),
      { id: "M1", kind: "mos_n", x: 180, y: 0, rot: 0, model: "NMOS_GEN", W: "100u", L: "1u" }, two("R2", "resistor", 200, "1k", { y: 80 }),
      { id: "Q1", kind: "bjt_npn", x: 280, y: 0, rot: 0, model: "NPN_GEN" }, two("R3", "resistor", 300, "1k", { y: 80 }),
      { id: "G", kind: "ground", x: 0, y: 40 }, ...[100, 200, 300].map((x, k) => ({ id: `G${k}`, kind: "ground", x, y: 120 }))
    ],
    wires: [{ id: "a", points: [[0, -40], [300, -40]] }, { id: "b", points: [[140, -40], [140, 0]] }, { id: "c", points: [[240, -40], [240, 0]] }]
  };
  const plot = await simulate(data, ".tran 10u 1m"), p = Probe.create(data);
  for (const [dev, r, label] of [["D1", "R1", "I(D1)"], ["M1", "R2", "Id(M1)"], ["Q1", "R3", "Ic(Q1)"]]) {
    const get = (id, m) => p.describe({ comp: data.components.find((c) => c.id === id) }, m, { x: 0, y: 0 });
    const i = get(dev, "i"), w = i.compute(plot), ir = at(plot, get(r, "i").compute(plot), 5e-4);
    assert.equal(i.label, label);
    near(at(plot, w, 5e-4), ir, ir * 0.02, label); // no transistor, a base é 1 % da do emissor
    const vr = at(plot, get(r, "v").compute(plot), 5e-4);
    near(at(plot, get(dev, "p").compute(plot), 5e-4), (5 - vr) * ir, 5 * ir * 0.02, `P(${dev})`);
  }
  assert.equal(p.describe({ comp: data.components.find((c) => c.id === "M1") }, "v", { x: 200, y: 38 }).label, p.describe({ comp: data.components.find((c) => c.id === "R2") }, "v", { x: 0, y: 0 }).label);
});

test("em .ac, R e C saem das tensões", async () => {
  const data = Templates.getById("rc_bode").schematic, plot = await simulate(data, ".ac dec 40 1 100k"), p = Probe.create(data), k = plot.xData.findIndex((f) => f >= 159.15);
  for (const id of ["R1", "C1"]) { const w = p.describe({ comp: data.components.find((c) => c.id === id) }, "i", { x: 0, y: 0 }).compute(plot); near(Math.hypot(w.re[k], w.im[k]), 0.707e-3, 2e-5, `I(${id})`); }
  assert.equal(p.describe({ comp: data.components.find((c) => c.id === "R1") }, "p", { x: 0, y: 0 }).compute(plot), null);
});

test("valores ao vivo: a corrente fica no meio do componente, com a seta do primeiro para o segundo pino", () => {
  const R = (id, rot, x) => ({ id, kind: "resistor", x, y: 200, rot, value: "1k" });
  const p = Probe.create({ components: [R("R1", 0, 0), R("R2", 90, 200), R("R3", 180, 400), R("R4", 270, 600)], wires: [] });
  const a = p.anchors(true).filter((x) => x.unit === "A");
  assert.deepEqual(a.map((x) => [x.x, x.arrows.join("")]), [[0, "▼▲"], [200, "◀\uFE0E▶\uFE0E"], [400, "▲▼"], [600, "▶\uFE0E◀\uFE0E"]]);
});
