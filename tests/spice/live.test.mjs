// Tempo real: pedaços contínuos, mudanças no meio e retomada do estado, com o ngspice de verdade
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceModelsExplorer = require("../../js/modulos/spice/modelos/spice-models-explorer.js");
const Net = require("../../js/modulos/spice/netlist/spice-netlist-gen.js"), Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
require("../../js/modulos/spice/exemplos/spice-digital-templates.js");
SpiceModelsExplorer.syncSymbols();
require("../../js/modulos/spice/motor/spice-raw-parser.js");
const { LiveRunner, moveSource, buildNetlist } = require("../../js/modulos/spice/motor/spice-live-core.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {}; // o ngspice avisa cada pausa
async function runner(netlist, opts) {
  const sim = new Simulation();
  await sim.start();
  const r = new LiveRunner(sim, globalThis.SpiceRawParser.parseNgspiceRaw);
  r.start(netlist, opts);
  return r;
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const RC = (r, v = "DC 5") => `* título com acento\nV1 in 0 ${v}\nR1 in out ${r}\nC1 out 0 1u\n.tran 10u 5m\n.end`;

test("RC em pedaços: só pontos novos, sem buraco nem repetição", async () => {
  const r = await runner(RC("1k"), { maxStep: 1e-5 }), all = [];
  for (let k = 0; k < 10; k++) { const c = await r.advance(2e-4); all.push(...c.time); assert.equal(c.cols[c.names.indexOf("v(out)")].length, c.time.length); }
  assert.ok(all.every((t, i) => !i || t > all[i - 1]), "tempo sempre crescente");
  near(r.last.get("v(out)"), 5 * (1 - Math.exp(-r.time / 1e-3)), 0.01, "2 ms");
});

test("nó com nome que começa por número, como 5V", async () => {
  const r = await runner("* n\nV1 5V 0 5\nR1 5V 3V3 1k\nR2 3V3 0 1k\n.end", { maxStep: 1e-5, save: ["v(5v)", "v(3v3)"] });
  for (let k = 0; k < 3; k++) await r.advance(1e-4);
  await r.restart(); await r.advance(1e-4); await r.advance(1e-4);
  near(r.last.get("v(5v)"), 5, 1e-6, "5V"); near(r.last.get("v(3v3)"), 2.5, 1e-6, "3V3");
});

test("esvaziar a memória sozinho não muda a curva", async () => {
  const r = await runner("* z\nV1 in 0 SIN(0 5 100)\nR1 in out 1k\nC1 out 0 1u\n.end", { maxStep: 1e-4 });
  r.maxStored = 1500;
  const load = r.load, w = 2 * Math.PI * 100, amp = 5 / Math.hypot(1, w * 1e-3);
  let restarts = -1;
  r.load = function (s) { restarts++; return load.call(this, s); };
  while (r.time < 0.4) {
    const c = await r.advance(0.013), k = c.time.length - 1;
    if (r.time > 0.02) near(c.cols[c.names.indexOf("v(out)")][k], amp * Math.sin(w * c.time[k] - Math.atan(w * 1e-3)), 0.05, `em ${r.time}`);
  }
  assert.ok(restarts >= 5, `${restarts} recomeços`);
});

test("trocar de motor no meio não muda a curva", async () => {
  const r = await runner(RC("1k"), { maxStep: 1e-5 });
  let engines = 0;
  r.renew = async () => { engines++; const sim = new Simulation(); await sim.start(); return sim; };
  r.maxLost = 60;
  while (r.time < 2e-3) await r.advance(1e-4);
  assert.ok(engines >= 2, `${engines} motores`);
  near(r.last.get("v(out)"), 5 * (1 - Math.exp(-r.time / 1e-3)), 0.01, "2 ms");
});

test("mudar o resistor no meio continua da mesma tensão", async () => {
  const r = await runner(RC("1k"), { maxStep: 1e-5 });
  await r.advance(1e-3);
  const v0 = r.last.get("v(out)"), t0 = r.time;
  await r.restart({ netlist: RC("10k") });
  const c = await r.advance(1e-3);
  assert.ok(c.time[0] >= t0 && c.time[0] < t0 + 1e-4);
  near(r.last.get("v(out)"), 5 - (5 - v0) * Math.exp(-(r.time - t0) / 1e-2), 0.01, "R de 10k");
});

test("seno, bobina e diodo: recomeçar várias vezes dá a mesma curva", async () => {
  const net = "* rlc\nV1 in 0 SIN(0 5 200)\nV2 b 0 PULSE(0 5 1m 1u 1u 2m 5m)\nR1 in a 10\nL1 a out 10m\nC1 out 0 10u IC=1\nR3 b out 200\nD1 out k DX\nC2 k 0 47u\nR2 k 0 1k\n.model DX D(IS=1e-14 RS=0.1)\n.end";
  // Um motor de cada vez: dois abertos ao mesmo tempo se atrapalham
  const a = await runner(net, { maxStep: 2e-5 });
  while (a.time < 25e-3) await a.advance(Math.min(3.7e-3, 25e-3 - a.time));
  const b = await runner(net, { maxStep: 2e-5 });
  while (b.time < a.time) { await b.advance(Math.min(3.7e-3, a.time - b.time)); if (b.time < 24e-3) await b.restart(); }
  near(b.last.get("v(k)"), a.last.get("v(k)"), 0.03, "saída do diodo");
  near(b.last.get("v(out)"), a.last.get("v(out)"), 0.12, "saída do filtro");
});

test("corrente de semicondutor e nó novo com a tensão do antigo", async () => {
  const net = "* d\nV1 in 0 DC 5\nR1 in a 1k\nD1 a 0 DX\nC1 a 0 1u\n.model DX D(IS=1e-14)\n.end";
  const r = await runner(net, { maxStep: 1e-4, save: ["v(in)", "v(a)", "i(v1)", "@d1[id]"] });
  await r.advance(5e-3); await r.advance(5e-3);
  const id = [...r.last].find(([n]) => /@d1\[id\]/.test(n))[1];
  near(id, (5 - r.last.get("v(a)")) / 1e3, 1e-5, "I(D1)");
  const va = r.last.get("v(a)");
  await r.restart({ netlist: net.replace(/\ba\b/g, "novo"), from: { novo: "a" }, save: ["v(novo)"] });
  const c = await r.advance(1e-6);
  near(c.cols[0][0], va, 0.01, "tensão herdada");
});

test("contador digital: a contagem segue depois de recomeçar", async () => {
  const data = structuredClone(Templates.getById("dig_contador_display").schematic);
  for (const c of data.components) { if (/FREQ=/.test(c.subckt || c.value || "")) for (const k of ["subckt", "value"]) if (c[k]) c[k] = c[k].replace(/FREQ=\S+/, "FREQ=5"); }
  data.components = data.components.filter((c) => c.kind !== "sim_control").concat({ id: "SIM", kind: "sim_control", x: 0, y: 0, analysisType: "live" });
  const net = Net.generate(data, { title: "c" }).netlist;
  assert.match(net, /FREQ=5\b/); assert.match(net, /\n\.tran 0\.004 4 uic\n/); assert.match(net, /^Cs_0 s_0 0 20p$/m); // teto adaptativo: 50 passos por ciclo do relógio de 5 Hz
  const r = await runner(net, { maxStep: 5e-3, save: ["v(q0)", "v(q1)", "v(q2)", "v(q3)"] });
  const count = () => [0, 1, 2, 3].reduce((s, k) => s + (r.last.get(`v(q${k})`) > 2.5 ? 2 ** k : 0), 0);
  // Clock de 5 Hz, com a primeira subida em 0,1 s
  const until = async (t) => { while (r.time < t) await r.advance(Math.min(0.11, t - r.time)); return count(); };
  assert.equal(await until(0.65), 3);
  await r.restart();
  assert.equal(await until(1.15), 6);
  await r.restart();
  assert.equal(await until(1.95), 0);
  await r.restart(); // agora em nível alto e em nível baixo, por vários ciclos
  assert.equal(await until(3.25), 6);
  await r.restart();
  assert.equal(await until(5.05), 5);
});

test("erro do circuito vira mensagem", async () => {
  const r = await runner("* x\nV1 a 0 DC 5\nXU a 0 NAO_EXISTE\n.end", { maxStep: 1e-3 });
  await assert.rejects(r.advance(1e-3));
});

test("nomes dos nós seguem os de antes quando o circuito muda", () => {
  const R = (id, x) => ({ id, kind: "resistor", x, y: 0, rot: 0, value: "1k" }), wire = (id, ...points) => ({ id, points });
  const data = { components: [{ id: "V1", kind: "vsource", x: 0, y: 0, rot: 0, value: "DC 5" }, R("R1", 100), R("R2", 200), { id: "G", kind: "ground", x: 0, y: 40 }], wires: [wire("a", [0, -40], [100, -40]), wire("b", [100, 40], [200, 40]), wire("c", [200, -40], [200, -80], [0, -80], [0, -40])] };
  const g = Net.generate(data, {}), mid = g.pinNets["R1:1"];
  data.components.unshift(R("R0", 300));
  data.wires.push(wire("d", [300, -40], [300, 200]));
  const h = Net.generate(data, { netHints: g.pinNets });
  assert.equal(h.pinNets["R1:1"], mid);
  assert.equal(h.pinNets["V1:0"], g.pinNets["V1:0"]);
  assert.ok(!Object.values(g.pinNets).includes(h.pinNets["R0:0"]));
});

test("texto da netlist", () => {
  assert.equal(moveSource("V1 a 0 SIN(0 5 {F})", 2, 1e-6), "V1 a 0 SIN(0 5 {F} {0-(2)})");
  assert.equal(moveSource("V1 a 0 PULSE(0 5V 1m 0 1us 10u) AC 1", 0, 1e-6), "V1 a 0 PULSE({0} {5} {0.001} {0.000001} {0.000001} {0.00001} {4e6}) AC 1");
  assert.equal(moveSource("R1 a b {X}", 2, 1e-6), "R1 a b {X}");
  // PWL: os cantos são tempos do circuito e andam para trás no recomeço, com o valor interpolado no corte
  assert.equal(moveSource("V1 a 0 PWL(0 0 10m 0 10.001m 5 20m 5)", 0.005, 1e-6), "V1 a 0 PWL(0 0 0.005 0 0.005001 5 0.015 5)");
  assert.equal(moveSource("V1 a 0 PWL(0 0 10m 5)", 0.005, 1e-6), "V1 a 0 PWL(0 2.5 0.005 5)");
  assert.equal(moveSource("V1 a 0 PWL(0 0 10m 5)", 0.02, 1e-6), "V1 a 0 PWL(0 5)");
  const n = buildNetlist("* t\n.subckt X a\nL1 a 0 1m IC=2\n.ends X\nL1 a 0 1m IC=2\n.ac dec 10 1 1k\n.op\n.end", { maxStep: 1e-3, state: { t0: 1, ic: new Map([["a", 3]]), il: new Map([["l1", 0.5]]) } });
  assert.match(n, /\nL1 a 0 1m\n\.ends X\nL1 a 0 1m IC=0\.5\n\.ic v\(a\)=3\n\.tran 1 1e5 0 0\.001 uic\n\.end$/);
});

test("retificador em ponte: o esquemático e a netlist do exemplo rodam até o fim", async () => {
  const t = Templates.getById("bridge_rectifier"), g = Net.generate(t.schematic, { title: "r", directives: [".tran 100u 60m"] });
  assert.deepEqual(g.erc, []);
  assert.match(g.netlist, /^V1 A B /m);
  for (const net of [g.netlist, t.netlist]) {
    const sim = new Simulation();
    await sim.start();
    sim.setNetList(net.normalize("NFD").replace(/[^\x00-\x7f]/g, ""));
    const r = await sim.runSim(), d = Object.fromEntries(r.data.map((x) => [x.name.toLowerCase(), x.values])), out = d["v(out)"];
    assert.ok(d.time.at(-1) > 0.0599, `parou em ${d.time.at(-1)}`);
    const end = out.slice(out.findIndex((_, i) => d.time[i] > 0.04));
    assert.ok(Math.min(...end) > 8 && Math.max(...end) < 11.2, `saída de ${Math.min(...end)} a ${Math.max(...end)}`);
  }
});

test("luzes: LED pela corrente e segmentos do display pela tensão", async () => {
  const { create, liveSaves } = require("../../js/modulos/spice/esquematico/spice-probe.js");
  const lit = async (data, seconds) => {
    data.components = data.components.filter((c) => c.kind !== "sim_control").concat({ id: "SIM", kind: "sim_control", x: 0, y: 0, analysisType: "live" });
    const g = Net.generate(data, {}), r = await runner(g.netlist, { maxStep: 2e-3, save: liveSaves(g.netlist, data.components, g.pinNets) });
    while (r.time < seconds) await r.advance(seconds - r.time);
    const c = await r.advance(1e-3), plot = { xData: c.time, kind: "tran", traces: Object.fromEntries(c.names.map((n, i) => [n, { data: c.cols[i] }])) };
    return create(data, g.pinNets).lamps().map((l) => [l.id, l.part, l.level(plot)]);
  };
  const slow = (id) => { const d = structuredClone(Templates.getById(id).schematic); for (const c of d.components) for (const k of ["subckt", "value"]) if (/FREQ=/.test(c[k] || "")) c[k] = c[k].replace(/FREQ=\S+/, "FREQ=5"); return d; };
  // 5 Hz: em 0,45 s o contador está em 2 (a b d e g)
  const seg = await lit(slow("dig_contador_display"), 0.45);
  assert.deepEqual(seg.map(([, , v]) => +(v > 0.5)), [1, 1, 0, 1, 1, 0, 1, 0]);
  const leds = await lit(slow("dig_cd4017"), 0.45);
  assert.deepEqual(leds.filter(([, , v]) => v > 0.5).map(([id]) => id), ["D2"]);
  assert.equal(leds.length, 4);
});

test("tirar e recolocar um LED com tudo rodando: o nó solto não derruba o motor, e o capacitor não perde a carga", async () => {
  const base = "* led\n.model LED_GEN D(IS=1e-19 N=1.8 RS=5 CJO=5p)\nV1 in 0 DC 9\nR1 in a 470\nR2 in c 10k\nC1 c 0 10u\n", led = "D1 a 0 LED_GEN\n";
  const r = await runner(`${base}${led}.end`, { maxStep: 5e-3 });
  for (let k = 0; k < 5; k++) await r.advance(0.02);
  const lit = r.last.get("v(a)");
  assert.ok(lit > 1.5 && lit < 2.2, `aceso: ${lit}`);
  await r.restart({ netlist: `${base}.end` });
  await r.advance(0.02);
  near(r.last.get("v(a)"), 9, 0.01, "sem o LED, o nó sobe a 9 V");
  const charge = r.last.get("v(c)"), when = r.time;
  await r.restart({ netlist: `${base}${led}.end` });
  await r.advance(0.02);
  near(r.last.get("v(a)"), lit, 0.01, "aceso de novo");
  near(r.last.get("v(c)"), 9 - (9 - charge) * Math.exp(-(r.time - when) / 0.1), 0.05, "o capacitor segue da carga que tinha");
});
