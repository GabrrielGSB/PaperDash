// O guia de montagem: do esquemático 2D para as peças da bancada, e a comparação do que foi montado com o que foi desenhado.
// node tests/spice/spice-3d-guia.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.SpiceUtils = require("../../js/modulos/spice/spice-utils.js");
globalThis.SpiceSymbols = require("../../js/modulos/spice/esquematico/spice-symbols.js");
globalThis.SpiceNetlistGen = require("../../js/modulos/spice/netlist/spice-netlist-gen.js");
const Templates = require("../../js/modulos/spice/exemplos/spice-templates.js");
const { planFrom2D, partFor, compareWith2D, namesFrom2D, causeOf, wireFor } = await import("../../js/modulos/spice/3d/spice-3d-guide.js");

// Divisor de 10 V: V1, R1 = 1k e R2 = 2k
const plan = planFrom2D(Templates.getById("divider_op").schematic);
const bat = (pinHoles = { "+": "top_pos_1", "-": "top_neg_1" }) => ({ id: "V1", kind: "vsource", package: "battery_9v", value: "DC 10", pinHoles });
const res = (id, value, a, b) => ({ id, kind: "resistor", value, pinHoles: { 1: a, 2: b } });
const wire = (from, to) => ({ id: `J${from}`, from, to });
const good = () => ({ components: [bat(), res("R1", "1k", "c5_c", "c10_c"), res("R2", "2k", "c10_d", "c15_d")], jumpers: [wire("top_pos_5", "c5_a"), wire("top_neg_9", "c15_a")] });
const sides = (l) => [`${l.from.id}.${l.from.terminal}`, `${l.to.id}.${l.to.terminal}`].sort().join(" ");

test("o esquema vira peças, com o encapsulamento certo, e diz o que não tem na bancada", () => {
  assert.deepEqual(plan.parts.map((p) => [p.id, p.comp.package, p.comp.value]), [["V1", "battery_9v", "DC 10"], ["R1", "axial_carbon", "1k"], ["R2", "axial_carbon", "2k"]]);
  assert.deepEqual(plan.without, []);
  assert.ok(!("x" in plan.parts[0].comp) && !("rot" in plan.parts[0].comp), "a posição no desenho não vai junto");
  const pack = (c) => partFor(c).comp?.package;
  assert.deepEqual([pack({ kind: "vsource", value: "5" }), pack({ kind: "capacitor", value: "1u" }), pack({ kind: "capacitor", value: "100n" }), pack({ kind: "capacitor", value: "22p" }), pack({ kind: "diode", model: "D1N4148" })], ["mb102_psu", "electrolytic_radial", "film_box", "ceramic_disc", "DO-35"]);
  for (const c of [{ kind: "vsource", value: "SIN(0 1 1k)" }, { kind: "vsource", value: "PULSE(0 5 0 1n 1n 1m 2m)" }, { kind: "transformer" }, { kind: "arduino_uno" }]) assert.match(partFor(c).reason, /ainda não/, c.kind);
  const rc = planFrom2D(Templates.getById("rc_step").schematic);
  assert.equal(rc.without.length, 1);
  assert.ok(![...rc.nets.keys()].some((k) => k.startsWith(rc.without[0].id)));
});

test("bancada vazia: faltam todas as peças, e nenhuma linha", () => {
  const r = compareWith2D(plan, { components: [], jumpers: [] });
  assert.deepEqual([r.missing.map((p) => p.id), r.links, r.wrong, r.done], [["V1", "R1", "R2"], [], [], false]);
  assert.deepEqual(r.total, { parts: 3, links: 3 });
  const none = compareWith2D(planFrom2D({ components: [], wires: [] }), { components: [], jumpers: [] });
  assert.equal(none.done, false, "esquema vazio não está pronto");
});

test("montado certo: bate, também com os resistores ao contrário", () => {
  assert.equal(compareWith2D(plan, good()).done, true);
  for (const turned of [["R1"], ["R2"], ["R1", "R2"]]) {
    const s = good();
    for (const c of s.components) if (turned.includes(c.id)) c.pinHoles = { 1: c.pinHoles[2], 2: c.pinHoles[1] };
    const r = compareWith2D(plan, s);
    assert.equal(r.done, true, `${turned}: ${JSON.stringify([r.links, r.wrong])}`);
  }
});

test("o que falta ligar: o mínimo, pelo caminho mais curto, e some quando é ligado", () => {
  const s = good();
  s.jumpers = [];
  const r = compareWith2D(plan, s);
  assert.deepEqual(r.links.map(sides).sort(), ["R1.1 V1.+", "R2.2 V1.-"]);
  assert.equal(r.links.find((l) => sides(l) === "R1.1 V1.+").to.hole === "c5_c" || r.links.find((l) => sides(l) === "R1.1 V1.+").from.hole === "c5_c", true);
  s.jumpers.push(wire("top_pos_5", "c5_a"));
  assert.deepEqual(compareWith2D(plan, s).links.map(sides), ["R2.2 V1.-"]);
});

test("peça posta e ainda solta não vira erro", () => {
  const s = good();
  s.components[2] = res("R2", "2k", "c30_d", "c35_d");
  s.jumpers = [wire("top_pos_5", "c5_a")];
  const r = compareWith2D(plan, s);
  assert.deepEqual(r.wrong, []);
  assert.equal(r.links.length, 2);
});

test("ligação errada: diz quem está junto sem dever", () => {
  const s = good();
  s.jumpers[1] = wire("top_neg_9", "c10_a"); // o − no meio do divisor
  const r = compareWith2D(plan, s);
  assert.equal(r.done, false);
  assert.equal(r.wrong.length, 1);
  assert.ok(r.wrong[0].ends.some((e) => e.id === "V1" && e.terminal === "-") && r.wrong[0].ends.length === 2);
  assert.ok(r.wrong[0].holes.includes("top_neg_1"));
  // LED invertido não é a mesma coisa que resistor invertido
  const led = planFrom2D({ components: [{ id: "V1", kind: "vsource", x: 0, y: 40, value: "9" }, { id: "R1", kind: "resistor", x: 40, y: 0, rot: 270, value: "470" }, { id: "D1", kind: "led", x: 80, y: 40 }, { id: "G", kind: "ground", x: 0, y: 80 }], wires: [{ points: [[0, 80], [80, 80]] }] });
  const mount = (a, k) => compareWith2D(led, { components: [{ ...bat(), value: "DC 9" }, res("R1", "470", "c5_c", "c10_c"), { id: "D1", kind: "led", pinHoles: { A: a, K: k } }], jumpers: [wire("top_pos_5", "c5_a"), wire("top_neg_9", "c12_a")] });
  assert.equal(mount("c10_d", "c12_d").done, true, "9 e DC 9 são o mesmo valor");
  assert.equal(mount("c12_d", "c10_d").done, false);
});

test("valor diferente e peça a mais", () => {
  const s = good();
  s.components[1].value = "2.2k";
  s.components.push(res("R9", "1k", "c40_a", "c44_a"));
  const r = compareWith2D(plan, s);
  assert.deepEqual(r.values, [{ id: "R1", want: "1k", have: "2.2k" }]);
  assert.deepEqual(r.extra, ["R9"]);
  s.components[1].value = "1000";
  assert.deepEqual(compareWith2D(plan, s).values, [], "1000 é 1k");
});

test("mexer no desenho sem mudar o circuito não muda a assinatura; mudar uma ligação muda", () => {
  const data = structuredClone(Templates.getById("divider_op").schematic);
  for (const c of data.components) c.x += 200;
  for (const w of data.wires) for (const p of w.points) p[0] += 200;
  assert.equal(planFrom2D(data).signature, plan.signature);
  data.wires.pop();
  assert.notEqual(planFrom2D(data).signature, plan.signature);
});

test("circuito grande montado todo ao contrário ainda bate, e a conta é rápida", () => {
  const n = 24, components = [{ id: "V1", kind: "vsource", x: 0, y: 40, value: "9" }, { id: "G", kind: "ground", x: 0, y: 80 }], bench = [bat({ "+": "c1_a", "-": `c${n * 2 + 1}_b` })];
  bench[0].value = "9";
  for (let i = 0; i < n; i++) { components.push({ id: `R${i}`, kind: "resistor", x: 40 + i * 80, y: 0, rot: 270, value: "1k" }); bench.push(res(`R${i}`, "1k", `c${i * 2 + 3}_${i % 2 ? "c" : "d"}`, `c${i * 2 + 1}_${i % 2 ? "c" : "d"}`)); }
  const big = planFrom2D({ components, wires: [{ points: [[n * 80, 0], [n * 80, 80], [0, 80]] }] }), at = performance.now(), r = compareWith2D(big, { components: bench, jumpers: [] });
  assert.equal(r.done, true, JSON.stringify([r.links, r.wrong]).slice(0, 300));
  assert.ok(performance.now() - at < 400, `${performance.now() - at} ms`);
});

test("peça avulsa igual a uma que falta assume o nome dela; e quem usa o nome de outra o libera", () => {
  const s = { components: [res("R7", "2000", "c10_d", "c15_d"), { id: "R1", kind: "led", pinHoles: { A: "c1_a", K: "c2_a" } }, res("R8", "5k", "c30_a", "c34_a")], jumpers: [] };
  assert.deepEqual([...namesFrom2D(plan, s)], [["R7", "R2"], ["R1", "R1_2"]]);
  assert.equal(namesFrom2D(plan, good()).size, 0);
  const two = planFrom2D({ components: [1, 2].map((i) => ({ id: `R${i}`, kind: "resistor", x: i * 100, y: 0, value: "1k" })), wires: [] });
  assert.deepEqual([...namesFrom2D(two, { components: [res("R5", "1k", "c1_a", "c5_a"), res("R6", "1k", "c1_b", "c5_b")] }).values()], ["R1", "R2"], "cada nome uma vez só");
});

test("quantas ligações já estão feitas", () => {
  const s = good();
  assert.equal(compareWith2D(plan, s).made, 3);
  s.jumpers.pop();
  assert.equal(compareWith2D(plan, s).made, 2);
  s.components.pop();
  assert.equal(compareWith2D(plan, s).made, 1);
});

test("a causa da ligação errada: o fio, ou o mesmo grupo de furos", () => {
  const s = good();
  s.jumpers.push({ id: "ERRADO", from: "c5_b", to: "c10_b" });
  assert.deepEqual(causeOf(s, compareWith2D(plan, s).wrong[0]), { jumper: "ERRADO" });
  const t = good();
  t.components[1] = res("R1", "1k", "c10_a", "c10_e");
  assert.deepEqual(causeOf(t, { ends: [{ hole: "c10_a" }, { hole: "c10_d" }] }), { strip: "col_top_10" });
});

test("o fio sugerido: furos livres, o mais curto, também por um grupo já ligado; e null quando não há furo", () => {
  const s = good();
  s.jumpers = [];
  const link = compareWith2D(plan, s).links.find((l) => sides(l) === "R1.1 V1.+"), w = wireFor(s, link), ends = [w.from, w.to].sort();
  assert.equal(ends[0], "c5_a");
  assert.match(ends[1], /^top_pos_/);
  s.jumpers.push({ id: "J", ...w });
  assert.ok(!compareWith2D(plan, s).links.some((l) => sides(l) === "R1.1 V1.+"), "ligar pela sugestão resolve");
  // A coluna 5 cheia, mas com um fio para a 20: a sugestão sai de lá
  const full = { components: s.components, jumpers: [{ id: "a", from: "c5_a", to: "c20_a" }, { id: "b", from: "c5_b", to: "c40_a" }, { id: "c", from: "c5_d", to: "c41_a" }, { id: "d", from: "c5_e", to: "c42_a" }] };
  assert.ok(!wireFor(full, link).from.startsWith("c5_") && !wireFor(full, link).to.startsWith("c5_"));
  const stuck = { components: s.components, jumpers: ["a", "b", "d"].map((r, i) => ({ id: `x${i}`, from: `c5_${r}`, to: `c5_${r}` })).concat({ id: "y", from: "c5_e", to: "c5_e" }) };
  assert.equal(wireFor(stuck, link), null);
});

test("clicar numa linha: conta a distância até ela, sem as pontas", async () => {
  const { toSegment } = await import("../../js/modulos/spice/3d/spice-3d-links.js"), a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  assert.equal(toSegment(50, 6, a, b), 6);
  assert.equal(toSegment(5, 0, a, b), Infinity, "perto do furo, vale o furo");
  assert.equal(toSegment(5, 3, a, { x: 15, y: 0 }), Infinity);
  assert.equal(toSegment(5, 3, a, b, 0), 3);
});

test("o guia ligado vai no arquivo do circuito", async () => {
  const IO = require("../../js/modulos/spice/spice-json-io.js"), scene3d = { board: { kind: "breadboard_830" }, components: [], jumpers: [], guide: "on", guideSeen: plan.signature };
  const { circuit } = IO.validateAndNormalizeCircuitJson(JSON.stringify(IO.exportCircuitJson({ title: "x", schematic: Templates.getById("divider_op").schematic, view: "3d", scene3d })));
  assert.deepEqual([circuit.scene3d.guide, circuit.scene3d.guideSeen], ["on", plan.signature]);
});

test("miniatura: o fio apontado acende inteiro, com as emendas no meio, e para no nó", async () => {
  const { wiresFrom } = await import("../../js/modulos/spice/3d/spice-3d-mini.js");
  const wires = [
    { id: "W1", points: [[0, 0], [100, 0]] },
    { id: "W2", points: [[50, 0], [50, 60]] }, // sai do meio do W1
    { id: "W3", points: [[50, 60], [90, 60], [90, 90]] },
    { id: "W4", points: [[0, 200], [100, 200]] },
    { id: "W5", points: [[70, 60]] }
  ];
  assert.deepEqual([...wiresFrom(wires, [[0, 0]])].sort(), ["W1", "W2", "W3"]);
  assert.deepEqual([...wiresFrom(wires, [[90, 90]])].sort(), ["W1", "W2", "W3"]);
  assert.deepEqual([...wiresFrom(wires, [[30, 200]])], ["W4"]);
  assert.equal(wiresFrom(wires, [[300, 300]]).size, 0);
});
