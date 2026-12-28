import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
const SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
const SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const ModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js");

globalThis.SpiceUtils = SpiceUtils;
globalThis.SpiceSymbols = SpiceSymbols;
globalThis.SpiceNetlistGen = SpiceNetlistGen;
globalThis.SpiceModelsExplorer = ModelsExplorer;

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test("Seed inicial cria exatamente 2 pastas raiz com todas as 7 categorias", () => {
  globalThis.localStorage = makeMemoryStorage();
  const tree = ModelsExplorer.loadTree();
  const roots = tree.items.filter(i => i.type === "folder" && i.parentId === null);
  assert.equal(roots.length, 2);
  const rootNames = roots.map(r => r.name).sort();
  assert.deepEqual(rootNames, ["Códigos de Modelos", "Designs"]);

  for (const r of roots) {
    const subs = tree.items
      .filter(i => i.type === "folder" && i.parentId === r.id)
      .map(s => s.name);
    for (const cat of ModelsExplorer.CATEGORIES) {
      assert.ok(subs.includes(cat), `Faltou categoria "${cat}" em "${r.name}"`);
    }
  }
});

test("Vínculo global é independente de pasta e case-insensitive", () => {
  globalThis.localStorage = makeMemoryStorage();
  const code = ModelsExplorer.createModelCode("fld_code_subcircuitos", {
    name: "MEU_BLOCO",
    code: ".subckt MEU_BLOCO IN OUT\nR1 IN OUT 1k\n.ends MEU_BLOCO\n"
  });
  const design = ModelsExplorer.createModelDesign("fld_des_controle", {
    name: "meu_bloco",
    ports: [
      { id: "p1", name: "IN", role: "input", order: 0, x: -40, y: 0 },
      { id: "p2", name: "OUT", role: "output", order: 1, x: 40, y: 0 }
    ]
  });

  const bindings = ModelsExplorer.resolveModelBindings(ModelsExplorer.loadTree().items);
  assert.equal(bindings.byCodeId.get(code.id)?.status, "linked");
  assert.equal(bindings.byCodeId.get(code.id)?.design?.id, design.id);
  assert.equal(bindings.byDesignId.get(design.id)?.status, "linked");
  assert.equal(bindings.byDesignId.get(design.id)?.model?.id, code.id);
});

test("Detecta design duplicado em pastas diferentes", () => {
  globalThis.localStorage = makeMemoryStorage();
  const code = ModelsExplorer.createModelCode("fld_code_semicondutores", {
    name: "DIODO_DUP",
    code: ".model DIODO_DUP D(Is=1e-14)\n"
  });
  const d1 = ModelsExplorer.createModelDesign("fld_des_semicondutores", { name: "DIODO_DUP" });
  const d2 = ModelsExplorer.createModelDesign("fld_des_controle", { name: "diodo_dup" });

  const bindings = ModelsExplorer.resolveModelBindings(ModelsExplorer.loadTree().items);
  assert.equal(bindings.byCodeId.get(code.id)?.status, "duplicate_design");
  assert.equal(bindings.byDesignId.get(d1.id)?.status, "duplicate_design");
  assert.equal(bindings.byDesignId.get(d2.id)?.status, "duplicate_design");
});

test("Detecta modelo sem design correspondente", () => {
  globalThis.localStorage = makeMemoryStorage();
  const code = ModelsExplorer.createModelCode("fld_code_passivos", {
    name: "SO_CODIGO",
    code: ".model SO_CODIGO R()\n"
  });

  const bindings = ModelsExplorer.resolveModelBindings(ModelsExplorer.loadTree().items);
  assert.equal(bindings.byCodeId.get(code.id)?.status, "missing_design");
});

test("Bloqueia ciclos ao mover ou mesclar pastas", () => {
  globalThis.localStorage = makeMemoryStorage();
  const pA = ModelsExplorer.createFolder("fld_root_codes", "PastaA");
  const pB = ModelsExplorer.createFolder(pA.id, "PastaB");

  assert.equal(ModelsExplorer.moveItem(pA.id, pA.id), false);
  assert.equal(ModelsExplorer.moveItem(pA.id, pB.id), false);
  assert.equal(ModelsExplorer.mergeFolders(pA.id, pB.id), false);
  assert.equal(ModelsExplorer.mergeFolders(pA.id, pA.id), false);
});

test("mergeFolders junta conteúdo de A em B preservando todos os arquivos", () => {
  globalThis.localStorage = makeMemoryStorage();
  const pA = ModelsExplorer.createFolder("fld_root_codes", "Origem");
  const pB = ModelsExplorer.createFolder("fld_root_codes", "Destino");
  const m1 = ModelsExplorer.createModelCode(pA.id, { name: "M1", code: ".model M1 D()\n" });
  const m2 = ModelsExplorer.createModelCode(pA.id, { name: "M2", code: ".model M2 D()\n" });

  assert.equal(ModelsExplorer.mergeFolders(pA.id, pB.id, { removeSource: true }), true);
  const items = ModelsExplorer.loadTree().items;
  assert.equal(items.some(i => i.id === pA.id), false);
  assert.equal(items.find(i => i.id === m1.id)?.parentId, pB.id);
  assert.equal(items.find(i => i.id === m2.id)?.parentId, pB.id);
});

test("normalizeDesignPorts força snap exato na grade GRID = 20", () => {
  const ports = ModelsExplorer.normalizeDesignPorts([
    { id: "a", name: "IN", role: "input", order: 1, x: -37, y: 12 },
    { id: "b", name: "OUT", role: "output", order: 0, x: 43, y: -9 },
    { id: "c", name: "REF", role: "config", order: 2, x: 7, y: 29 }
  ]);
  assert.equal(ports[0].name, "OUT"); // ordenado por order
  for (const p of ports) {
    assert.equal((p.x % ModelsExplorer.GRID) || 0, 0);
    assert.equal((p.y % ModelsExplorer.GRID) || 0, 0);
  }
});

test("Detecta divergência de pinos entre .subckt e design vinculado", () => {
  globalThis.localStorage = makeMemoryStorage();
  const code = ModelsExplorer.createModelCode("fld_code_subcircuitos", {
    name: "BLOCO_3P",
    code: ".subckt BLOCO_3P A B C\nR1 A B 1k\nR2 B C 1k\n.ends BLOCO_3P\n"
  });
  ModelsExplorer.createModelDesign("fld_des_subcircuitos", {
    name: "BLOCO_3P",
    ports: [
      { id: "p1", name: "A", role: "input", order: 0, x: -40, y: 0 },
      { id: "p2", name: "B", role: "output", order: 1, x: 40, y: 0 }
    ]
  });

  const bindings = ModelsExplorer.resolveModelBindings(ModelsExplorer.loadTree().items);
  const info = bindings.byCodeId.get(code.id);
  assert.equal(info?.status, "linked");
  assert.ok(info?.pinMismatch, "Esperava alerta de divergência de pinos");
  assert.equal(info.pinMismatch.expected, 3);
  assert.equal(info.pinMismatch.actual, 2);
});

test("Integração ponta a ponta: syncSymbols + SpiceNetlistGen emite X1 e .subckt", () => {
  globalThis.localStorage = makeMemoryStorage();
  ModelsExplorer.createModelCode("fld_code_subcircuitos", {
    name: "DIV_METADE",
    code: ".subckt DIV_METADE IN OUT GND\nR1 IN OUT 1k\nR2 OUT GND 1k\n.ends DIV_METADE\n"
  });
  ModelsExplorer.createModelDesign("fld_des_subcircuitos", {
    name: "DIV_METADE",
    ports: [
      { id: "p1", name: "IN", role: "input", order: 0, x: -40, y: 0 },
      { id: "p2", name: "OUT", role: "output", order: 1, x: 40, y: 0 },
      { id: "p3", name: "GND", role: "config", order: 2, x: 0, y: 40 }
    ]
  });
  ModelsExplorer.syncSymbols();

  const sym = SpiceSymbols.getSymbol("subckt_div_metade");
  assert.ok(sym, "Símbolo DIV_METADE deveria estar registrado em SpiceSymbols");
  assert.equal(sym.pins.length, 3);

  const gen = SpiceNetlistGen.generate({
    components: [
      { id: "V1", kind: "vsource", x: 0, y: 40, value: "DC 10" },
      { id: "X1", kind: "subckt_div_metade", x: 100, y: 0 },
      { id: "G1", kind: "ground", x: 0, y: 80 }
    ],
    wires: [
      { points: [[0, 0], [60, 0]] },
      { points: [[100, 40], [100, 80], [0, 80]] }
    ]
  }, { title: "Teste Explorer", directives: [".op"] });

  assert.match(gen.netlist, /\.subckt DIV_METADE IN OUT GND/);
  assert.match(gen.netlist, /^X1\s+\S+\s+\S+\s+0\s+DIV_METADE$/m);
  assert.equal(gen.errors.length, 0);
});
