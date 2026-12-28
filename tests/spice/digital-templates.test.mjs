// Exemplos digitais: netlist sem avisos e simulação com o resultado esperado
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js");
const Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js"), Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
require("../../js/modulos/spice/exemplos/spice-digital-templates.js");
SpiceModelsExplorer.syncSymbols();
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");

async function simulate(id) {
  // sem acento: o leitor interno do motor, usado só aqui, não os aceita no título
  // O título vai sem acento: o leitor interno do motor, usado só aqui, tropeça neles
  const t = Templates.getById(id), g = Net.generate(t.schematic, { title: id });
  assert.deepEqual(g.erc, [], "avisos do esquemático");
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(g.netlist);
  const r = await sim.runSim().catch((e) => { throw new Error(`${e.message} ${sim.getError?.().join(" ")}`); });
  const d = Object.fromEntries(r.data.map((x) => [x.name.toLowerCase(), x.values])), time = d.time;
  const v = (n, t0) => d[`v(${n.toLowerCase()})`][time.findIndex((x) => x >= t0)], h = (n, t0) => (v(n, t0) > 2.5 ? 1 : 0);
  const rises = (n) => { const x = d[`v(${n.toLowerCase()})`], e = []; for (let i = 1; i < x.length; i++) if (x[i] > 2.5 && x[i - 1] <= 2.5) e.push(time[i]); return e; };
  return { v, h, rises, num: (names, t0) => names.reduce((s, n, k) => s + h(n, t0) * 2 ** k, 0) };
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const CHECK = {
  dig_meio_somador: ({ h }) => { for (let t = 0.25e-3; t < 4e-3; t += 0.5e-3) { assert.equal(h("S", t), h("A", t) ^ h("B", t)); assert.equal(h("CO", t), h("A", t) & h("B", t)); } },
  dig_latch_nand: ({ h }) => { assert.deepEqual([2e-3, 4e-3, 6e-3].map((t) => [h("Q", t), h("QN", t)]), [[1, 0], [0, 1], [1, 0]]); },
  dig_divisor: ({ rises }) => { for (const [n, f] of [["CLK", 8e3], ["Q1", 4e3], ["Q2", 2e3], ["Q3", 1e3]]) { const e = rises(n); near(1 / (e[1] - e[0]), f, f * 0.01, n); } },
  dig_osc_schmitt: ({ rises }) => { const e = rises("SAIDA"); near(1 / (e.at(-1) - e.at(-2)), 12300, 400, "frequência"); },
  dig_ne555: ({ rises }) => { const e = rises("SAIDA"); near(1 / (e.at(-1) - e.at(-2)), 6860, 250, "frequência"); },
  dig_contador_display: ({ num }) => { for (let k = 0; k < 10; k++) assert.equal(num(["Q0", "Q1", "Q2", "Q3"], (k + 0.4) * 1e-3), k); assert.equal(num(["Q0", "Q1", "Q2", "Q3"], 10.4e-3), 0); },
  dig_rampa: ({ v }) => { for (const k of [1, 50, 128, 200, 255]) near(v("RAMPA", (k + 0.4) * 1e-5), (5 * k) / 256, 0.06, `degrau ${k}`); },
  dig_rom_seno: ({ v }) => { const x = Array.from({ length: 200 }, (_, k) => v("SENO", 2e-3 + k * 1e-5)); near(Math.max(...x), 4.5, 0.4, "máximo"); near(Math.min(...x), 0.2, 0.4, "mínimo"); near(v("SENO", 2.3e-3), v("SENO", 3.3e-3), 0.1, "período"); },
  dig_adc_dac: ({ v }) => { for (let t = 0.3e-3; t < 3e-3; t += 0.17e-3) near(v("SAIDA", t), v("ENTRADA", t), 1.2, `em ${t}`); near(v("SAIDA", 0.27e-3), 4.69, 0.05, "pico"); },
  dig_somador4: ({ num }) => { for (const t of [7, 40, 93, 150, 201, 255]) { const u = (t + 0.4) * 1e-5; assert.equal(num(["S0", "S1", "S2", "S3", "CO"], u), num(["A0", "A1", "A2", "A3"], u) + num(["B0", "B1", "B2", "B3"], u)); assert.equal(num(["A0", "A1", "A2", "A3", "B0", "B1", "B2", "B3"], u), t); } },
  dig_lfsr: ({ num }) => { const q = [0, 1, 2, 3, 4, 5, 6].map((k) => `Q${k}`), s = Array.from({ length: 140 }, (_, k) => num(q, (k + 0.4) * 1e-4)); assert.equal(new Set(s.slice(0, 127)).size, 127); assert.equal(s[127], s[0]); },
  dig_cd4017: ({ h }) => { for (let k = 0; k < 9; k++) assert.deepEqual([0, 1, 2, 3].map((q) => h(`Q${q}`, (k + 0.4) * 1e-3)), [0, 1, 2, 3].map((q) => +(q === k % 4)), `passo ${k}`); }
};
test("12 exemplos digitais", () => assert.deepEqual(Templates.TEMPLATES.filter((t) => t.category === "Digital").map((t) => t.id).sort(), Object.keys(CHECK).sort()));
for (const [id, check] of Object.entries(CHECK)) test(id, async () => check(await simulate(id)));
