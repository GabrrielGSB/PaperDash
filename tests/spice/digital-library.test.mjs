// A biblioteca digital nas pastas do gerenciador de modelos, nos símbolos e no netlist
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const Symbols = require("../../js/modulos/spice/esquematico/spice-symbols.js"), Models = require("../../js/modulos/spice/modelos/spice-models-explorer.js"), Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
globalThis.SpiceModelsExplorer = Models;
globalThis.SpiceSymbols = Symbols;
const digital = (tree) => tree.items.filter((i) => i.lib === "digital");
const reset = (tree) => { for (const k of Object.keys(mem)) delete mem[k]; if (tree) mem[Models.STORAGE_KEY] = JSON.stringify(tree); };

test("instalação nova: 92 códigos e 92 designs nas pastas, todos ligados", () => {
  reset();
  const tree = Models.loadTree(), items = digital(tree);
  assert.equal(items.filter((i) => i.type === "model_code").length, 92);
  assert.equal(items.filter((i) => i.type === "model_design").length, 92);
  const bind = Models.resolveModelBindings(tree.items), folder = new Map(tree.items.filter((i) => i.type === "folder").map((f) => [f.id, f]));
  for (const i of items) {
    assert.ok(folder.has(i.parentId), i.name);
    assert.equal(folder.get(folder.get(i.parentId).parentId).name, "Digital");
    const b = (i.type === "model_code" ? bind.byCodeId : bind.byDesignId).get(i.id);
    assert.equal(b.status, "linked", i.name);
    assert.equal(b.pinMismatch, null, i.name);
  }
  assert.ok(mem[Models.STORAGE_KEY].length < 60000, `guardado: ${mem[Models.STORAGE_KEY].length}`);
  assert.equal(Models.loadTree().items.find((i) => i.id === "mdl_dig_nand2").code, items.find((i) => i.id === "mdl_dig_nand2").code);
});

test("quem já usa: recebe uma vez, sem perder o que é seu, e o que apagar não volta", () => {
  reset();
  const seed = Models.createInitialSeed(), mine = { id: "mdl_x", type: "model_code", name: "nand2", parentId: "fld_root_codes", code: ".subckt nand2 a b y\nR1 a y 1k\n.ends", spiceKind: "subckt", userModified: true };
  reset({ schema_version: "1.0", items: [...seed.items.filter((i) => !i.lib && !String(i.id).includes("digital")), mine] });
  let tree = Models.loadTree();
  assert.equal(digital(tree).length, 182);
  assert.equal(Models.findModelCodeByName("NAND2").id, "mdl_x");
  assert.ok(Models.deleteItem("mdl_dig_xor2"));
  tree = Models.loadTree();
  assert.equal(tree.items.some((i) => i.id === "mdl_dig_xor2"), false);
  Models.updateModelCode("mdl_dig_not", { code: ".subckt NOT A Y\nR1 A Y 1\n.ends NOT" });
  assert.match(Models.loadTree().items.find((i) => i.id === "mdl_dig_not").code, /R1 A Y 1/);
});

test("símbolos e netlist: categoria, grupo e parâmetros no valor do componente", () => {
  reset();
  Models.syncSymbols();
  const all = Object.values(Symbols.SYMBOLS).filter((s) => s.category === "Digital");
  assert.equal(all.length, 92);
  assert.ok(all.every((s) => s.group && s.svgBody && !/NaN|undefined/.test(s.svgBody)));
  assert.equal(Symbols.getSymbol("subckt_clock").defaults.subckt, "CLOCK FREQ=1k");
  const data = { components: [{ id: "X1", kind: "subckt_nand2", x: 0, y: 0, subckt: "NAND2 VDD = 3.3 TPD=5n" }, { id: "X2", kind: "subckt_74hc00", x: 400, y: 0, subckt: "74HC00" }, { id: "G", kind: "ground", x: -40, y: 20 }], wires: [] };
  const { netlist } = Net.generate(data, {});
  assert.match(netlist, /^X1 \S+ 0 \S+ NAND2 VDD=3\.3 TPD=5n$/m);
  assert.match(netlist, /^\.subckt NAND2 A B Y params: VDD=5/m);
  assert.match(netlist, /^X2( \S+){14} 74HC00$/m);
});
