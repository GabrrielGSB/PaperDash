// O amp-op ideal, no ngspice de verdade: amplifica certo e satura em ±15 V, venha a fórmula de onde vier
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) };
const Explorer = globalThis.SpiceModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js");
const Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js"), Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
const OLD = "LIMIT(1e5 * (V(inp) - V(inm)), -15, 15)", NEW = "max(-15, min(15, 1e5 * (V(inp) - V(inm))))";

async function output(netlist) {
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(netlist.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const r = await sim.runSim(), v = r.data.find((x) => x.name.toLowerCase() === "v(out)").values;
  return [Math.min(...v), Math.max(...v)];
}
const near = (got, want, what) => got.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 0.02, `${what}: ${got}, esperado ${want}`));
const inverter = (amplitude) => {
  const data = structuredClone(Templates.getById("opamp_inverter").schematic);
  data.components.find((c) => c.id === "Vin").value = `SIN(0 ${amplitude} 1k)`;
  return Net.generate(data, { title: "t", directives: [".tran 10u 4m"] }).netlist;
};

test("exemplo do amp-op inversor: pelo esquema e pelo texto da netlist", async () => {
  near(await output(inverter(1)), [-2, 2], "ganho 2");
  near(await output(inverter(10)), [-15, 15], "saturado");
  near(await output(Templates.getById("opamp_inverter").netlist), [-2, 2], "texto do exemplo");
});

test("a fórmula do próprio gerador, sem o Gerenciador de Modelos", async () => {
  globalThis.SpiceModelsExplorer = { findModelCodeByName: () => null };
  try { near(await output(inverter(1)), [-2, 2], "ganho 2"); } finally { globalThis.SpiceModelsExplorer = Explorer; }
});

test("os modelos já gravados com a fórmula antiga são corrigidos ao ler", async () => {
  const tree = Explorer.loadTree(), code = (name) => Explorer.loadTree().items.find((i) => i.type === "model_code" && i.name === name).code;
  const old = tree.items.map((i) => (i.code ? { ...i, code: i.code.replace(NEW, OLD) } : i));
  // Um bloco da pessoa com o amp-op dentro, e um modelo dela que usa LIMIT de outro jeito
  const mine = [["MEU_BLOCO", `.subckt MEU_BLOCO a b\n.subckt PD_OPAMP_IDEAL inp inm out\nE1 out 0 VALUE = { ${OLD} }\n.ends PD_OPAMP_IDEAL\nX1 a b b PD_OPAMP_IDEAL\n.ends MEU_BLOCO`], ["OUTRO", ".subckt OUTRO a b\nE1 b 0 VALUE = { LIMIT(V(a), 0, 5) }\n.ends OUTRO"]]
    .map(([name, text], i) => ({ id: `mdl_x${i}`, type: "model_code", name, parentId: "fld_root_codes", code: text, spiceKind: "subckt", userModified: true, updated_at: "2026-01-01" }));
  for (const stored of [{ ...tree, items: [...old, ...mine] }, { schema_version: "1.0", libs: {}, partial: true, items: mine }]) {
    memory.set(Explorer.STORAGE_KEY, JSON.stringify(stored));
    for (const name of ["PD_OPAMP_IDEAL", "MEU_BLOCO"]) assert.ok(code(name).includes(NEW) && !code(name).includes("LIMIT"), name);
    assert.match(code("OUTRO"), /LIMIT\(V\(a\), 0, 5\)/, "o que a pessoa escreveu não muda");
    near(await output(inverter(1)), [-2, 2], "ganho 2");
  }
  // Ao gravar qualquer coisa, a cópia do navegador fica certa também
  Explorer.createFolder(null, "x");
  assert.ok(!memory.get(Explorer.STORAGE_KEY).includes(OLD));
});
