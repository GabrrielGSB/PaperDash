// Importação de componentes: cada formato, e o que vira modelo simulado no ngspice de verdade
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
const Net = globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const Explorer = globalThis.SpiceModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js"), Formats = require("../../js/modulos/spice/modelos/spice-model-formats.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {};
const read = (name, text) => Formats.read({ name, bytes: typeof text === "string" ? new TextEncoder().encode(text) : text });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
async function simulate(net) {
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(`* t\n${net}\n.end\n`.replace(/[^\x00-\x7f]/g, ""));
  const r = await sim.runSim();
  assert.ok(r.data?.length, `sem resultado: ${sim.getError?.().join(" ")}`);
  return Object.fromEntries(r.data.map((x) => [x.name.toLowerCase(), x.values]));
}

test("biblioteca com vários modelos: subtipo, dependências e continuação", () => {
  const r = read("transistores.lib", `* Biblioteca de teste
.param GANHO=2
.model BC547 NPN(IS=1e-14 BF=300
+ VAF=80)
.model BC557 PNP(IS=1e-14 BF=250)
.model 1N4148 D(IS=2.5n N=1.75 RS=0.5)
.model 1N4733 D(IS=1n BV=5.1)
.model BZX84 D(IS=1n BV=5.1)
.model IRF540 VDMOS(Rg=3 Vto=4 Kp=30)
.model IRF9540 VDMOS(pchan Vto=-4 Kp=10)
.SUBCKT LM358 1 2 99 50 28
* Operational Amplifier
RX 1 2 1MEG
XINT 1 2 28 ESTAGIO
D1 28 99 DINT
.ENDS
.subckt ESTAGIO a b c
E1 c 0 a b {GANHO}
.ends
.model DINT D(IS=1f)
`);
  const by = Object.fromEntries(r.parts.map((p) => [p.name, p]));
  assert.equal(by.BC547.subtype, "Transistor bipolar NPN");
  assert.match(by.BC547.code, /VAF=80/);
  assert.equal(by.BC557.subtype, "Transistor bipolar PNP");
  assert.equal(by["1N4733"].subtype, "Diodo Zener");
  assert.equal(by.IRF540.subtype, "MOSFET de potência canal N");
  assert.equal(by.IRF9540.subtype, "MOSFET de potência canal P");
  assert.equal(by.LM358.subtype, "Amplificador operacional");
  assert.deepEqual(by.LM358.pins, ["1", "2", "99", "50", "28"]);
  assert.match(by.LM358.code, /\.subckt ESTAGIO[\s\S]*\.model DINT/);
  assert.match(by.LM358.code, /\.param GANHO=2/);
  assert.doesNotMatch(by.LM358.code, /BC547/);
  assert.ok(by.ESTAGIO.helper && by.DINT.helper && !by.LM358.helper);
  assert.ok(r.parts.findIndex((p) => p.helper) > r.parts.findIndex((p) => p.name === "LM358"), "peças internas no fim");
  const d = Formats.designFor(by.LM358);
  assert.deepEqual(d.ports.map((p) => [p.name, p.x, p.y]), [["1", -40, -20], ["2", -40, 20], ["99", 0, -40], ["50", 0, 40], ["28", 40, 0]]);
});

test("pinos do MOSFET em outra ordem: o desenho acompanha", () => {
  const r = read("x.mod", ".SUBCKT AOX Gate Drain Source\nM1 Drain Gate Source Source PX\n.MODEL PX PMOS(VTO=-2)\n.ENDS");
  assert.equal(r.parts[0].subtype, "MOSFET de potência canal P");
  assert.deepEqual(Formats.designFor(r.parts[0]).ports.map((p) => [p.name, p.x, p.y]), [["Gate", -40, 0], ["Drain", 20, 40], ["Source", 20, -40]]);
  assert.equal(r.parts[0].notes.length, 0);
});

test("circuito sem .subckt vira componente; sem .ends é completado", () => {
  const c = read("filtro.cir", "Filtro RC\nR1 entrada saida 1k\nC1 saida 0 1u\n.tran 1u 1m\n.end");
  assert.equal(c.parts[0].subtype, "Circuito inteiro");
  assert.deepEqual(c.parts[0].pins, ["entrada", "saida"]);
  assert.doesNotMatch(c.parts[0].code, /\.tran|\.end\n/);
  assert.match(read("a.inc", ".subckt X a b\nR1 a b 1k").parts[0].code, /\.ends X/);
});

test("arquivos que não dá para importar explicam o motivo", () => {
  assert.match(read("a.lib", "* LTspice Encrypted File\n*\n* Begin:\n 3A 4B").error, /criptografado/);
  assert.match(read("a.zip", new Uint8Array([0x50, 0x4b, 3, 4, 0])).error, /zip/);
  assert.match(read("a.txt", "uma carta qualquer").error, /Não encontrei/);
  assert.match(read("a.lib", new Uint8Array(0)).error, /vazio/);
});

const ASY = `Version 4
SymbolType CELL
LINE Normal 48 80 48 96
LINE Normal 16 80 48 80
LINE Normal 0 80 8 80
RECTANGLE Normal 32 90 0 6
CIRCLE Normal 0 0 32 32
ARC Normal 0 0 32 32 32 16 0 16
WINDOW 0 56 32 Left 2
SYMATTR Value NMOS
SYMATTR Prefix X
SYMATTR SpiceModel BSC010.lib
SYMATTR Value2 BSC010N04
SYMATTR Description MOSFET de 40 V
PIN 48 0 NONE 0
PINATTR PinName D
PINATTR SpiceOrder 1
PIN 48 96 NONE 0
PINATTR PinName S
PINATTR SpiceOrder 3
PIN 0 80 NONE 0
PINATTR PinName G
PINATTR SpiceOrder 2
`;
test("LTspice .asy, também em UTF-16", () => {
  const u16 = new Uint8Array([...ASY].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]));
  for (const input of [ASY, u16]) {
    const [p] = read("bsc.asy", input).parts;
    assert.equal(p.name, "BSC010N04");
    assert.equal(p.subtype, "Símbolo do LTspice");
    assert.deepEqual(p.pins, ["D", "G", "S"]);
    assert.ok(p.notes[0].includes("BSC010.lib"));
    const [d, g, s] = p.design.ports;
    assert.deepEqual([d.x - g.x, d.y - g.y, s.y - d.y], [60, -100, 120]);
    assert.ok(p.design.ports.every((q) => q.x % 20 === 0 && q.y % 20 === 0));
    assert.match(Explorer.compileDesignSvg(p.design.shapes), /<line[\s\S]*<rect[\s\S]*<circle[\s\S]*<path/);
    // o arco de cima, da direita para a esquerda
    const arc = p.design.shapes.find((x) => x.kind === "path").d.match(/-?[\d.]+/g).map(Number);
    assert.equal(arc[6], 0, "sentido anti-horário");
  }
});

test("KiCad .kicad_sym: pinos, ordem do Sim.Pins, extends e várias partes", () => {
  const pin = (n, name, x, y, a) => `(pin passive line (at ${x} ${y} ${a}) (length 2.54) (name "${name}" (effects (font (size 1.27 1.27)))) (number "${n}" (effects (font (size 1.27 1.27)))))`;
  const text = `(kicad_symbol_lib (version 20231120) (generator "x")
  (symbol "Q_NMOS_GDS" (property "Reference" "Q" (at 0 0 0)) (property "Sim.Pins" "2=D 1=G 3=S" (at 0 0 0)) (property "Sim.Library" "C:/modelos/mos.lib" (at 0 0 0)) (property "ki_description" "MOSFET (N) \\"rápido\\"" (at 0 0 0))
    (symbol "Q_NMOS_GDS_0_1" (polyline (pts (xy 0.254 0) (xy -2.54 0)) (stroke (width 0))) (circle (center 1.651 0) (radius 2.794)) (arc (start 0 1) (mid 1 0) (end 0 -1)) (rectangle (start -1 1) (end 1 -1)))
    (symbol "Q_NMOS_GDS_1_1" ${pin(1, "G", -5.08, 0, 0)} ${pin(2, "D", 2.54, 5.08, 270)} ${pin(3, "S", 2.54, -5.08, 90)}))
  (symbol "BUK_1" (extends "Q_NMOS_GDS") (property "Reference" "Q" (at 0 0 0)))
  (symbol "DUPLO" (symbol "DUPLO_1_1" ${pin(1, "A", 0, 0, 0)} ${pin(2, "B", 0, 2.54, 0)}) (symbol "DUPLO_2_1" ${pin(3, "C", 0, 0, 0)} ${pin(4, "D", 0, 2.54, 0)})))`;
  const r = read("mos.kicad_sym", text), [q, ext, duo] = r.parts;
  assert.equal(r.parts.length, 3);
  assert.deepEqual(q.pins, ["D", "G", "S"]);
  assert.deepEqual(q.design.ports.map((p) => [p.name, p.x, p.y]), [["D", 20, -40], ["G", -40, 0], ["S", 20, 40]]);
  assert.ok(q.notes.some((n) => n.includes("mos.lib")) && q.notes.some((n) => n.includes('"rápido"')));
  assert.equal(ext.name, "BUK_1");
  assert.equal(ext.design.shapes.length, q.design.shapes.length);
  assert.equal(duo.design.ports.length, 4);
});

test("KiCad antigo e OrCAD em XML", () => {
  const old = read("velho.lib", "EESchema-LIBRARY Version 2.4\n#encoding utf-8\nDEF R_TESTE R 0 0 N Y 1 F N\nF0 \"R\" 0 0 50 H V C CNN\nDRAW\nS -40 -100 40 100 0 1 10 N\nX ~ 1 0 150 50 D 50 50 1 1 P\nX ~ 2 0 -150 50 U 50 50 1 1 P\nENDDRAW\nENDDEF\n#End Library");
  assert.deepEqual(old.parts[0].pins, ["1", "2"]);
  assert.ok(old.parts[0].design.ports.every((p) => p.y % 20 === 0) && old.parts[0].design.ports[0].y < old.parts[0].design.ports[1].y);
  const xml = `<?xml version="1.0"?><Lib><Package><LibPart><NormalView><Defn suffix=".Normal" name="IRF_X"/><Line><Defn x1="10" x2="10" y1="0" y2="20"/></Line><SymbolPinScalar><Defn hotptX="-20" hotptY="10" startX="0" startY="10" name="G" position="0" type="0"/></SymbolPinScalar><SymbolPinScalar><Defn hotptX="20" hotptY="-10" startX="20" startY="0" name="D" position="1" type="2"/></SymbolPinScalar></NormalView></LibPart></Package></Lib>`;
  const [p] = read("a.xml", xml).parts;
  assert.equal(p.name, "IRF_X");
  assert.deepEqual(p.design.ports.map((q) => [q.name, Math.abs(q.x % 20), Math.abs(q.y % 20)]), [["G", 0, 0], ["D", 0, 0]]);
});

// Um contêiner mínimo, com as pastas que o OrCAD usa
function fakeOlb(names) {
  const S = 512, b = new Uint8Array(S * 5), v = new DataView(b.buffer);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  v.setUint16(30, 9, true); v.setUint32(44, 1, true); v.setUint32(48, 1, true); v.setUint32(68, 0xfffffffe, true);
  for (let i = 0; i < 109; i++) v.setUint32(76 + 4 * i, i ? 0xffffffff : 0, true);
  for (let i = 0; i < 128; i++) v.setUint32(S + 4 * i, [0xfffffffd, 2, 3, 0xfffffffe][i] ?? 0xffffffff, true);
  const put = (i, name, type, right, child) => { const o = S * 2 + 128 * i; [...name].forEach((c, k) => v.setUint16(o + 2 * k, c.charCodeAt(0), true)); v.setUint16(o + 64, name.length * 2 + 2, true); v.setUint8(o + 66, type); v.setUint32(o + 68, 0xffffffff, true); v.setUint32(o + 72, right, true); v.setUint32(o + 76, child, true); };
  put(0, "Root Entry", 5, 0xffffffff, 1); put(1, "Library", 2, 2, 0xffffffff); put(2, "Packages", 1, 0xffffffff, 3);
  names.forEach((n, i) => put(3 + i, n, 2, i < names.length - 1 ? 4 + i : 0xffffffff, 0xffffffff));
  return b;
}
test("OrCAD .olb binário: os nomes das peças", () => {
  const r = read("disc.olb", fakeOlb(["IRFB3077PBF", "LM358"]));
  assert.deepEqual(r.parts.map((p) => p.name), ["IRFB3077PBF", "LM358"]);
  assert.match(r.text, /Packages\/\n {4}IRFB3077PBF/);
  assert.match(r.notes[0], /XML/);
});

const IBIS = `[IBIS Ver]   4.0
[File Name]  teste.ibs
[Component]  CHIPX
[Manufacturer] Teste
[Pin] signal_name model_name
1  SAIDA  DRV
|*****
[Model] DRV
Model_type Output
C_comp  5.0pF 4.0pF 6.0pF
[Voltage Range] 3.3V 3.0V 3.6V
[Pulldown]
| Voltage I(typ) I(min) I(max)
-3.3 -132mA NA NA
0.0  0.0mA NA NA
3.3  132mA NA NA
6.6  264mA NA NA
[Pullup]
-3.3 132mA NA NA
0.0  0.0A NA NA
3.3  -132mA NA NA
6.6  -264mA NA NA
[Ramp]
dV/dt_r 1.98/1.0n 1.9/1.2n 2/0.8n
dV/dt_f 1.98/1.0n 1.9/1.2n 2/0.8n
[Model] ENT
Model_type Input
C_comp 3pF NA NA
[GND Clamp]
-1.0 -50mA NA NA
-0.6 0.0 NA NA
5.0 0.0 NA NA
[End]`;
test("IBIS: a saída convertida se comporta como um driver de 25 ohms", async () => {
  const r = read("teste.ibs", IBIS), [out, input] = r.parts;
  assert.equal(out.subtype, "Pino IBIS: Saída");
  assert.deepEqual(out.pins, ["IN", "PAD", "VCC", "GND"]);
  assert.equal(input.subtype, "Pino IBIS: Entrada");
  assert.equal(Formats._ibisNumber("2MEG"), 2e6); assert.equal(Formats._ibisNumber("5m"), 5e-3);
  const d = await simulate(`${out.code}\nVCC v 0 3.3\nVIN i 0 PULSE(0 3.3 5n 10p 10p 20n 60n)\nX1 i p v 0 ${out.name}\nRL p 0 50\nVE e 0 -0.8\nX2 e v 0 ${input.name}\n${input.code}\n.tran 20p 40n`);
  const at = (n, t) => d[n][d.time.findIndex((x) => x >= t)];
  near(at("v(p)", 20e-9), 3.3 * 50 / 75, 0.03, "nível alto em 50 ohms");
  near(at("v(p)", 38e-9), 0, 0.02, "nível baixo");
  near(at("i(ve)", 20e-9), 0.025, 0.002, "grampo da entrada em -0,8 V");
  const t20 = d.time[d["v(p)"].findIndex((x) => x > 0.44)], t80 = d.time[d["v(p)"].findIndex((x) => x > 1.76)];
  near(t80 - t20, 1e-9, 0.35e-9, "subida");
});

test("do arquivo ao esquemático: MOSFET .model VDMOS conduz", async () => {
  const [p] = read("irf.lib", ".model IRFTESTE VDMOS(Rg=3 Vto=4 Kp=30 Rd=20m Rs=5m)").parts;
  Explorer.createModelCode(null, { name: p.name, code: p.code });
  Explorer.createModelDesign(null, { name: p.name, ...Formats.designFor(p) });
  const kind = globalThis.SpiceSymbols.listCustomSymbols().find((s) => /irfteste/i.test(s.label || s.name || s.kind)).kind, wire = (id, ...points) => ({ id, points });
  const g = Net.generate({ components: [{ id: "VG", kind: "vsource", x: 0, y: 240, rot: 0, value: "DC 10" }, { id: "VD", kind: "vsource", x: 400, y: 200, rot: 0, value: "DC 12" }, { id: "RL", kind: "resistor", x: 220, y: 80, rot: 0, value: "12" }, { id: "M1", kind, x: 200, y: 200, rot: 0 }, { id: "G", kind: "ground", x: 0, y: 320 }],
    wires: [wire("a", [0, 200], [160, 200]), wire("b", [220, 120], [220, 160]), wire("c", [220, 40], [220, 20], [400, 20], [400, 160]), wire("d", [220, 240], [220, 320], [0, 320], [400, 320], [400, 240]), wire("e", [0, 280], [0, 320])] }, { directives: [".op"] });
  const line = g.netlist.split("\n").find((l) => /^M1 /.test(l));
  assert.equal(line.split(/\s+/).length, 5, line);
  const d = await simulate(g.netlist.replace(/\.end\s*$/, ""));
  const drain = line.split(/\s+/)[1].toLowerCase();
  assert.ok(d[`v(${drain})`][0] < 0.1, `dreno em ${d[`v(${drain})`][0]} V`);
});

test("portas do desenho seguem a ordem do modelo", () => {
  const ports = [{ name: "G", order: 0 }, { name: "D", order: 1 }, { name: "S", order: 2 }];
  assert.deepEqual(Formats.matchPorts(ports, ["d", "g", "s"]).map((p) => [p.name, p.order]), [["D", 0], ["G", 1], ["S", 2]]);
  assert.equal(Formats.matchPorts(ports, ["1", "2", "3"]), ports);
});
