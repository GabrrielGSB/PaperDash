// Modelo de pino enxuto: as chaves de limiar só existem no pino que precisa delas. Rode com: node ferramentas/testar.mjs pino-enxuto
import test from "node:test";
import assert from "node:assert/strict";
import { board, LED, crossings } from "./arduino/board.mjs";
import { esp } from "./esp32/placa.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("wire: pino enxuto não tem as chaves de limiar; pino vigiado tem", async () => {
  const b = await board("blink", { pins: { d13: "d13", d2: "d2" }, circuit: `${LED}\nR2 d2 0 10k`, maxStep: 1e-3 });
  const s = b.sync;
  assert.doesNotMatch(s.wire("* t\n.end"), /Spd0_d13/, "todos começam enxutos");
  s.watched.add("d2");
  const net = s.wire("* t\n.end");
  assert.doesNotMatch(net, /pdg_d13|Bpd_d13|Spd0_d13|Spd1_d13/, "enxuto: sem fonte de ganho, comportamental nem chaves");
  assert.match(net, /Vpd_d13/, "a fonte do pino continua");
  assert.match(net, /Rpd_d13/, "o resistor continua");
  assert.match(net, /Cpd_d13/, "o capacitor continua");
  assert.match(net, /Spd0_d2/, "o outro pino segue vigiado");
  s.watched.clear();
  assert.doesNotMatch(s.wire("* t\n.end"), /PDPINO/, "sem pino vigiado, nem o modelo das chaves entra");
  b.close?.();
});

test("blink só de saída: fica enxuto sem recomeço, e o período continua exato", async () => {
  const b = await board("blink", { pins: { d13: "d13" }, circuit: LED, maxStep: 1e-3, threads: 2 });
  await b.run(2.0);
  assert.equal(b.sync.watched.has("d13"), false, "pino de saída ficou enxuto");
  assert.equal(b.restarts, 0, "sem recomeço: o pinMode do setup não pede as chaves");
  const ups = crossings(b, "d13", 2.5).filter((c) => c.up);
  assert.ok(ups.length >= 2, "piscou");
  near(ups[1].t - ups[0].t, 1, 1e-3, "período");
  b.close?.();
});

test("botão: entrada digital mantém as chaves, saída fica enxuta, e todos os apertos são contados", async () => {
  const press = [[20e-3, 30e-3], [70e-3, 1e-4], [90e-3, 3e-4], [90.6e-3, 3e-4], [91.2e-3, 20e-3], [130e-3, 5e-5]];
  const pwl = press.flatMap(([a, d]) => [a, 0, a + 1e-7, 5, a + d, 5, a + d + 1e-7, 0]).join(" ");
  const b = await board("botao", { pins: ["d2", "d13"], maxStep: 1e-3, threads: 2,
    circuit: `Vb b 0 PWL(0 0 ${pwl})\nSb d2 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)\n${LED}` });
  await b.run(0.3);
  const [count] = b.text.split(/\s+/).map(Number);
  assert.equal(count, press.length, "apertos contados, inclusive os de 50 us");
  assert.equal(b.sync.watched.has("d2"), true, "entrada digital segue vigiada");
  assert.equal(b.sync.watched.has("d13"), false, "saída ficou enxuta");
  b.close?.();
});

test("pino enxuto que vira entrada: as chaves voltam antes de resolver, e o cruzamento é visto", async () => {
  const press = [[120e-3, 30e-3], [180e-3, 1e-4]];
  const pwl = press.flatMap(([a, d]) => [a, 0, a + 1e-7, 5, a + d, 5, a + d + 1e-7, 0]).join(" ");
  const b = await board("botao", { pins: ["d2", "d13"], maxStep: 1e-3, threads: 2,
    circuit: `Vb b 0 PWL(0 0 ${pwl})\nSb d2 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)\n${LED}` });
  await b.run(0.08);
  // Força o estado que um pinMode tardio encontraria: entrada digital sem as chaves na netlist
  b.sync.watched.delete("d2"); b.sync.gain.d2 = 0;
  await b.sync.restart();
  const restarts = b.restarts;
  await b.run(0.3);
  assert.equal(b.sync.watched.has("d2"), true, "as chaves voltaram sozinhas");
  assert.ok(b.restarts > restarts, "voltaram com um recomeço do ngspice");
  const [count] = b.text.split(/\s+/).map(Number);
  assert.equal(count, press.length, "apertos contados depois da volta das chaves");
  b.close?.();
});

test("PWM com analogRead: saída e pino analógico ficam enxutos, e a leitura continua certa", async () => {
  const b = await board("pwm", { pins: ["d9", "a0"], circuit: "Rf d9 a0 1k\nCf a0 0 2.2u", maxStep: 1e-3, threads: 2 });
  await b.run(0.4);
  assert.equal(b.sync.watched.has("d9"), false, "PWM é saída: enxuto");
  assert.equal(b.sync.watched.has("a0"), false, "só analogRead, sem leitura digital: enxuto");
  assert.ok(b.reads.length > 100, `${b.reads.length} leituras`);
  b.close?.();
});

test("modo rápido: botão é visto e a saída fica enxuta", async () => {
  const press = [[20e-3, 30e-3], [70e-3, 10e-3], [130e-3, 20e-3]];
  const pwl = press.flatMap(([a, d]) => [a, 0, a + 1e-7, 5, a + d, 5, a + d + 1e-7, 0]).join(" ");
  const b = await board("botao", { pins: ["d2", "d13"], fast: true, maxStep: 1e-3, threads: 2,
    circuit: `Vb b 0 PWL(0 0 ${pwl})\nSb d2 0 b 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)\n${LED}` });
  await b.run(0.3);
  const [count] = b.text.split(/\s+/).map(Number);
  assert.equal(count, press.length, "apertos longos contados no modo rápido");
  assert.equal(b.sync.watched.has("d13"), false, "saída enxuta também no modo rápido");
  b.close?.();
});

test("ESP32: DAC e PWM ficam enxutos, botão segue vigiado, e os valores saem certos", async () => {
  const b = await esp("adc_pwm", { pins: { d34: "a", d25: "p", d4: "k" }, maxStep: 1e-3, threads: 2,
    circuit: "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    save: ["v(a)", "v(p)", "v(k)", "v(f)"] });
  await b.run(0.7);
  assert.equal(b.sync.watched.has("d25"), false, "PWM é saída: enxuto");
  assert.equal(b.sync.watched.has("d34"), false, "só ADC, sem escuta digital: enxuto");
  assert.equal(b.sync.watched.has("d4"), true, "botão com leitura digital: vigiado");
  const rows = b.own.trim().split(/\r?\n/).slice(0, -1).map((l) => l.split(" ").map(Number));
  assert.ok(rows.length > 10, "leituras");
  for (const [v] of rows) near(v, 1872, 40, "leitura de 1,65 V");
  assert.ok(rows.some((r) => r[1] === 0) && rows.some((r) => r[1] === 1), "o botão apertado e solto");
  b.close?.();
});
