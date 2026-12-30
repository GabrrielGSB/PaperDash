// Criar um subcircuito a partir do esquema e guardá-lo no Gerenciador de Modelos
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../js/modulos/spice/", import.meta.url);
function studio() {
  const memory = new Map(), ctx = { console, TextDecoder, TextEncoder, URL, localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) } };
  ctx.window = vm.createContext(ctx);
  for (const file of ["spice-utils.js", "esquematico/spice-symbols.js", "netlist/spice-netlist-gen.js", "modelos/spice-model-formats.js", "modelos/spice-model-import.js", "modelos/spice-digital-models.js", "modelos/spice-models-explorer.js", "modelos/spice-subcircuit.js"]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const E = ctx.SpiceModelsExplorer, items = (type, name) => [...E.loadTree().items].filter((i) => i.type === type && i.name === name);
  return { ...ctx, extract: ctx.SpiceNetlistGen.extractSubcircuit, E, items };
}
const label = (id, name, x, y = 100) => ({ id, kind: "net_label", name, x, y, rot: 0 });
// IN ─ R1 ─ OUT, com C1 de OUT ao terra
const rc = (extra = []) => ({
  components: [
    label("L2", "OUT", 140), { id: "R1", kind: "resistor", x: 100, y: 100, rot: 90, value: "1k" }, label("L1", "IN", 60),
    { id: "C1", kind: "capacitor", x: 140, y: 140, rot: 0, value: "1u" }, { id: "G1", kind: "ground", x: 140, y: 180, rot: 0 }, ...extra
  ], wires: []
});

test("os pinos são os rótulos ligados a um componente, da esquerda para a direita", () => {
  const { extract } = studio(), res = extract(rc([label("L3", "SOLTO", 400), { id: "S1", kind: "sim_control", x: 300, y: 300, analysisType: "tran" }]), { name: "Filtro Médio" });
  assert.deepEqual([...res.errors], []);
  assert.equal(res.subcktName, "Filtro_Medio");
  assert.deepEqual([...res.pins], ["IN", "OUT"]);
  assert.match(res.subcktDef, /^\.subckt Filtro_Medio IN OUT\n[\s\S]*\n\.ends Filtro_Medio$/);
  assert.match(res.subcktDef, /^R1 OUT IN 1k$/m);
  assert.match(res.subcktDef, /^C1 OUT 0 1u$/m);
  assert.doesNotMatch(res.subcktDef, /^\.(tran|op|end)\b(?!s)/im, "a análise é de quem usa o bloco");
});

test("recusa o que não funcionaria", () => {
  const { extract } = studio(), error = (data, opts) => { const r = extract(data, opts); assert.equal(r.ok, false); return r.errors.join(" "); };
  assert.match(error({ components: [], wires: [] }), /não tem componentes/);
  assert.match(error({ components: [rc().components[1]], wires: [] }), /Rótulo de Nó/);
  assert.match(error(rc(), { name: "A", exposedNets: [] }), /pelo menos um pino/);
  assert.match(error(rc(), { name: "A", exposedNets: ["IN", "NADA"] }), /ligado ao rótulo NADA/);
  assert.match(error(rc([{ id: "U1", kind: "arduino_uno", x: 600, y: 600, rot: 0 }]), { name: "A" }), /placas com programa.*U1/);
  assert.match(error(rc([{ id: "R1", kind: "resistor", x: 600, y: 600, rot: 0, value: "1" }]), { name: "A" }), /R1/);
});

test("fica no Gerenciador, continua ali depois de recarregar e entra na netlist", () => {
  const { SpiceSubcircuit, SpiceSymbols, SpiceNetlistGen, extract, E, items } = studio();
  SpiceSubcircuit.save(extract(rc(), { name: "FILTRO" }));
  const [code] = items("model_code", "FILTRO"), [design] = items("model_design", "FILTRO");
  const folder = (item) => [...E.loadTree().items].find((i) => i.id === item.parentId).name;
  assert.deepEqual([folder(code), folder(design), code.userModified, design.userModified], ["Subcircuitos", "Subcircuitos", true, true]);
  assert.deepEqual([...code.extractedPins], ["IN", "OUT"]);
  for (const p of design.ports) assert.ok(p.x % 20 === 0 && p.y % 20 === 0, "na grade");
  // Recarregar: os símbolos nascem do Gerenciador
  E.syncSymbols();
  const sym = [...SpiceSymbols.listCustomSymbols()].find((s) => s.label === "FILTRO"), [a, b] = sym.pins;
  const use = { components: [{ id: "X1", kind: sym.kind, x: 0, y: 0, rot: 0 }, label("A", "ENTRA", a.x, a.y), label("B", "SAI", b.x, b.y)], wires: [] };
  assert.match(SpiceNetlistGen.generate(use).netlist, /^\.subckt FILTRO IN OUT[\s\S]*^X1 ENTRA SAI FILTRO$/m);
  // Um bloco dentro de outro, sim; dentro dele mesmo, não
  assert.match(extract(use, { name: "MAIOR" }).subcktDef, /^\.subckt MAIOR ENTRA SAI\n\.subckt FILTRO/);
  assert.match(extract(use, { name: "filtro" }).errors.join(), /a si mesmo/);
});

test("criar de novo substitui, e o desenho feito à mão fica enquanto os pinos forem os mesmos", () => {
  const { SpiceSubcircuit, extract, E, items } = studio(), again = (data) => SpiceSubcircuit.save(extract(data, { name: "FILTRO" }));
  again(rc());
  const id = items("model_design", "FILTRO")[0].id;
  E.updateModelDesign(id, { shapes: [{ kind: "circle", cx: 0, cy: 0, r: 20 }] });
  const other = rc();
  other.components[1].value = "2k";
  again(other);
  assert.equal(items("model_code", "FILTRO").length, 1);
  assert.match(items("model_code", "FILTRO")[0].code, /R1 OUT IN 2k/);
  assert.equal(items("model_design", "FILTRO")[0].shapes[0].kind, "circle");
  other.components[0].name = "SAIDA";
  again(other);
  const [design] = items("model_design", "FILTRO");
  assert.deepEqual([design.id, ...[...design.ports].map((p) => p.name)], [id, "IN", "SAIDA"]);
  assert.equal(design.shapes[0].kind, "rect");
});
