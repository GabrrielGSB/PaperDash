import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
const SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
const SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const SpiceReport = require("../../js/modulos/spice/resultados/spice-report.js");
const SpiceJsonIO = require("../../js/modulos/spice/spice-json-io.js");
const SpiceEngineIdeal = require("../../js/modulos/spice/motor/spice-engine-ideal.js");
const SpiceTemplates = require("../../js/modulos/spice/exemplos/spice-templates.js");

// Garante referências globais entre módulos
globalThis.SpiceUtils = SpiceUtils;
globalThis.SpiceSymbols = SpiceSymbols;
globalThis.SpiceNetlistGen = SpiceNetlistGen;

test("Passo 6.2 — SpiceReport gera relatório Markdown + LaTeX completo", () => {
  const md = SpiceReport.buildMarkdownReport({
    circuit: { title: "Filtro RC Teste", netlist: "V1 in 0 5\nR1 in out 1k\nC1 out 0 1u\n.tran 10u 5m\n.end" },
    result: {
      engineUsed: "ideal-mna",
      stats: { totalPoints: 501, elapsedMs: 12.4 },
      plots: [{ kind: "op", opValues: { "v(out)": 5, "i(v1)": -0.005 } }]
    },
    metrics: {
      plotName: "Transient Analysis",
      xMin: 0,
      xMax: 0.005,
      xUnit: "s",
      traces: [{ label: "V(out)", unit: "V", rms: 3.535, avg: 2.5, min: 0, max: 5, pkPk: 5, freq: 1000, fc: null, thd: 1.25 }]
    },
    pngDataUrl: "data:image/png;base64,AAA=",
    includePng: true
  });

  assert.match(md, /^# Filtro RC Teste/m);
  assert.match(md, /\| Traço \| RMS \| Média \| Pk-Pk \| Mín \| Máx \| Freq \/ \$f_c\$ \| THD \|/);
  assert.match(md, /V\(out\)/);
  assert.match(md, /1\.25%/);
  assert.match(md, /Ponto de Operação/);
  assert.match(md, /```spice/);
  assert.match(md, /!\[Formas de onda\]\(data:image\/png;base64,AAA=\)/);
});

test("Passo 6.3 — SpiceJsonIO valida, normaliza labels e gera netlist automaticamente", () => {
  const bad = SpiceJsonIO.validateAndNormalizeCircuitJson("{ nao é json");
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);

  const empty = SpiceJsonIO.validateAndNormalizeCircuitJson({ title: "Vazio" });
  assert.equal(empty.ok, false);

  const valid = SpiceJsonIO.validateAndNormalizeCircuitJson({
    title: "Divisor IA",
    components: [
      { id: "V1", kind: "vsource", x: 100, y: 100, rot: 0, value: "DC 10" },
      { id: "R1", kind: "resistor", x: 160, y: 60, rot: 90, value: "1k" }
    ],
    wires: [],
    labels: [
      { id: "g1", kind: "ground", name: "0", x: 100, y: 140 },
      { id: "l1", kind: "net", name: "VOUT", x: 200, y: 60 }
    ],
    analyses: [{ id: "a1", type: "op", enabled: true }]
  });

  assert.equal(valid.ok, true);
  assert.equal(valid.circuit.components.length, 4); // 2 + 2 labels normalizadas
  assert.ok(valid.circuit.components.some(c => c.kind === "ground"));
  assert.ok(valid.circuit.components.some(c => c.kind === "net_label" && c.name === "VOUT"));
  assert.match(valid.circuit.netlist, /\.op/i);
  assert.match(valid.circuit.netlist, /R1/);

  const exported = SpiceJsonIO.exportCircuitJson(valid.circuit);
  assert.equal(exported.title, "Divisor IA");
  assert.ok(Array.isArray(exported.components));
});

test("Passo 6.4 — extractSubcircuit + registerCustomSymbol + emissão hierárquica X1", () => {
  const subData = {
    components: [
      { id: "R1", kind: "resistor", x: 100, y: 100, rot: 90, value: "1k" },
      { id: "IN_L", kind: "net_label", x: 60, y: 100, rot: 0, name: "IN" },
      { id: "OUT_L", kind: "net_label", x: 140, y: 100, rot: 0, name: "OUT" }
    ],
    wires: []
  };

  const ext = SpiceNetlistGen.extractSubcircuit(subData, { name: "ATTEN1" });
  assert.equal(ext.ok, true);
  assert.equal(ext.subcktName, "ATTEN1");
  assert.deepEqual(ext.pins, ["IN", "OUT"]);
  assert.match(ext.subcktDef, /^\.subckt ATTEN1 IN OUT/m);
  assert.match(ext.subcktDef, /\.ends ATTEN1$/m);

  const sym = SpiceSymbols.registerCustomSymbol({
    name: ext.subcktName,
    pins: ext.pins,
    subcktDef: ext.subcktDef
  });
  assert.equal(sym.subcktName, "ATTEN1");
  assert.equal(sym.prefix, "X");
  assert.equal(sym.pins.length, 2);
  // Todos os pinos devem estar em múltiplos de GRID (20)
  for (const p of sym.pins) {
    assert.equal(p.x % SpiceSymbols.GRID || 0, 0);
    assert.equal(p.y % SpiceSymbols.GRID || 0, 0);
  }

  const topGen = SpiceNetlistGen.generate({
    components: [
      { id: "V1", kind: "vsource", x: 0, y: 100, rot: 0, value: "DC 5" },
      { id: "X1", kind: sym.kind, x: 140, y: 60, rot: 0 },
      { id: "G1", kind: "ground", x: 0, y: 140, rot: 0 }
    ],
    wires: [
      { points: [[0, 60], [80, 60]] }
    ]
  }, { title: "Top", directives: [".op"] });

  assert.match(topGen.netlist, /\.subckt ATTEN1 IN OUT/);
  assert.match(topGen.netlist, /^X1\s+\S+\s+\S+\s+ATTEN1$/m);
});

test("Passo 6.5 — SpiceEngineIdeal simula RC step (3.1606 V em 1 ms) e chave S", () => {
  const rcNet = `
* RC Step
V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u
.tran 10u 5m
.end
`;
  const rcRes = SpiceEngineIdeal.run({ netlist: rcNet });
  assert.equal(rcRes.ok, true);
  assert.equal(rcRes.engineUsed, "ideal-mna");
  const plot = rcRes.plots[0];
  assert.ok(plot.traces["v(out)"]);

  // Encontra amostra mais próxima de t = 1 ms
  let idx1ms = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < plot.xData.length; i++) {
    const d = Math.abs(plot.xData[i] - 0.001);
    if (d < bestDiff) { bestDiff = d; idx1ms = i; }
  }
  const v1ms = plot.traces["v(out)"].data[idx1ms];
  const expected = 5 * (1 - Math.exp(-1)); // 3.1606 V
  assert.ok(Math.abs(v1ms - expected) / expected < 0.02, `Esperado ~${expected.toFixed(4)} V, obtido ${v1ms.toFixed(4)} V`);

  // Circuito chaveado S + R + C
  const swNet = `
* Chave ideal S + RC
V1 in 0 DC 10
Vg ctrl 0 PULSE(0 5 0 1n 1n 2m 4m)
S1 in sw ctrl 0 SWMOD
R1 sw out 1k
C1 out 0 1u
.model SWMOD SW(Vt=2.5 Ron=1m Roff=1e9)
.tran 10u 3m
.end
`;
  const swRes = SpiceEngineIdeal.run({ netlist: swNet });
  assert.equal(swRes.ok, true);
  const voutSw = swRes.plots[0].traces["v(out)"].data;
  const xSw = swRes.plots[0].xData;
  // Em t = 1.5 ms (chave fechada há 1.5τ), V(out) deve estar subindo > 7 V
  const idx = xSw.findIndex(t => t >= 0.0015);
  assert.ok(voutSw[idx] > 7.0 && voutSw[idx] < 10.0, `V(out) chaveado em 1.5ms inesperado: ${voutSw[idx]}`);
});

test("Todos os templates em SpiceTemplates possuem esquemático válido (0 erros ERC, 0 avisos)", () => {
  const all = SpiceTemplates.getAll();
  assert.equal(all.length, 7);
  for (const tpl of all) {
    assert.ok(tpl.schematic && Array.isArray(tpl.schematic.components) && tpl.schematic.components.length > 0, `${tpl.id}: sem componentes`);
    const res = SpiceNetlistGen.generate(tpl.schematic, { title: tpl.title, directives: [".op"] });
    assert.equal(res.errors.length, 0, `${tpl.id} erros ERC: ${JSON.stringify(res.errors)}`);
    assert.equal(res.warnings.length, 0, `${tpl.id} avisos ERC: ${JSON.stringify(res.warnings)}`);
  }
});

test("Componente sim_control gera diretivas completas (.tran/.ac/.dc/.op + .options)", () => {
  const base = [
    { id: "V1", kind: "vsource", x: 100, y: 160, rot: 0, value: "DC 5" },
    { id: "R1", kind: "resistor", x: 200, y: 160, rot: 0, value: "1k" },
    { id: "G1", kind: "ground", x: 100, y: 240, rot: 0 }
  ];
  const wires = [
    { id: "w1", points: [[100, 120], [200, 120]] },
    { id: "w2", points: [[100, 200], [200, 200]] },
    { id: "w3", points: [[100, 200], [100, 240]] }
  ];

  const tran = SpiceNetlistGen.generate({
    components: [...base, { id: "SIM", kind: "sim_control", x: 320, y: 120, analysisType: "tran", tstep: "1u", tstop: "2m", uic: true, convergence: "power" }],
    wires
  }, { title: "SimTran" });
  assert.match(tran.netlist, /\.tran 1u 2m uic/);
  assert.match(tran.netlist, /\.options method=gear maxord=2/);
  assert.equal(tran.errors.length, 0);

  const ac = SpiceNetlistGen.generate({
    components: [...base, { id: "SIM", kind: "sim_control", x: 320, y: 120, analysisType: "ac", acSweep: "dec", acPoints: "50", fstart: "10", fstop: "1Meg", convergence: "precision" }],
    wires
  }, { title: "SimAC" });
  assert.match(ac.netlist, /\.ac dec 50 10 1Meg/);
  assert.match(ac.netlist, /\.options method=trap reltol=1e-5/);

  const op = SpiceNetlistGen.generate({
    components: [...base, { id: "SIM", kind: "sim_control", x: 320, y: 120, analysisType: "op", convergence: "none" }],
    wires
  }, { title: "SimOP" });
  assert.match(op.netlist, /^\.op$/m);
  assert.doesNotMatch(op.netlist, /^\.options/m);
});

test("Só o primeiro controle de simulação vale, com aviso para os outros", () => {
  const ctl = (id, tstop) => ({ id, kind: "sim_control", x: 0, y: 0, analysisType: "tran", tstep: "1u", tstop });
  const g = globalThis.SpiceNetlistGen.generate({ components: [ctl("SIM", "2m"), ctl("SIM2", "9m")], wires: [] });
  assert.match(g.netlist, /\.tran 1u 2m/);
  assert.doesNotMatch(g.netlist, /9m/);
  assert.ok(g.warnings.some((w) => w.code === "MANY_SIM"));
});
