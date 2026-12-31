// A cópia do estado do ESP32: ela só é pulada quando voltar no tempo é impossível, e o trecho preciso é maior
// para ela ser feita menos vezes. Rode com: node ferramentas/testar.mjs esp32-snapshot
import test from "node:test";
import assert from "node:assert/strict";
import { esp, LED, crossings, FAMILIES } from "./esp32/placa.mjs";
import { ArduinoSync, AVR } from "../../js/modulos/spice/arduino/arduino-sync.js";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

// Conta cópias e voltas sem mudar o comportamento
function counted(b) {
  const c = { saves: 0, loads: 0 }, uno = b.sync.uno, save = uno.save.bind(uno), load = uno.load.bind(uno);
  uno.save = (...a) => { c.saves++; return save(...a); };
  uno.load = (...a) => { c.loads++; return load(...a); };
  return c;
}

test("needsBack: sem pino ligado e sem RESET, voltar é impossível; com qualquer um deles, copia", () => {
  const s = Object.create(ArduinoSync.prototype);
  Object.assign(s, { family: FAMILIES.esp32, nodes: {}, resetNode: null, single: false, uno: { pins: { d2: 2, d34: 34 } } });
  assert.equal(s.needsBack(), false, "nenhum pino ligado");
  s.nodes = { s_sensor: "x" };
  assert.equal(s.needsBack(), false, "só a saída de um sensor, que o programa não lê pelo circuito");
  s.nodes = { d2: "d2" };
  assert.equal(s.needsBack(), true, "pino de saída pode virar entrada no meio do trecho");
  s.nodes = { d34: "a" };
  assert.equal(s.needsBack(), true, "pino analógico tem a banda da leitura prevista");
  s.nodes = {}; s.resetNode = "rst";
  assert.equal(s.needsBack(), true, "RESET pode cruzar");
  s.resetNode = null; s.single = true;
  assert.equal(s.needsBack(), true, "passo a passo sempre copia");
  s.single = false; s.family = AVR;
  assert.equal(s.needsBack(), true, "no Arduino a cópia é barata e o lookAhead conta com ela");
  s.backValid = false;
  assert.throws(() => s.rewind(), /não há cópia/, "voltar sem cópia para em vez de errar em silêncio");
});

test("sem pino ligado ao circuito, nenhuma cópia é feita e o programa anda", async () => {
  const b = await esp("blink", { pins: {}, circuit: LED, maxStep: 1e-3 });
  const c = counted(b);
  await b.run(0.35);
  assert.equal(c.saves, 0, "cópias");
  assert.equal(c.loads, 0, "voltas");
  assert.match(b.text, /entry 0x/, "o programa ligou");
  assert.ok(b.sync.time >= 0.35 - 1e-9, "o circuito andou até o fim");
});

test("blink só de saída: bem menos cópias que antes, e o período continua exato", async () => {
  const b = await esp("blink", { pins: { d2: "d2" }, circuit: LED, maxStep: 1e-3 });
  const c = counted(b);
  await b.run(0.7);
  // Antes do trecho maior eram 91 cópias para os mesmos 0,7 s (baseline de 30/12/2026)
  assert.ok(c.saves <= 45, `${c.saves} cópias`);
  const ups = crossings(b, "d2", 1.65).filter((x) => x.up && x.t > 0.06);
  assert.ok(ups.length >= 5, "piscou");
  for (let i = 1; i < ups.length; i++) near(ups[i].t - ups[i - 1].t, 0.1, 1e-4, "período");
});

test("botão e ADC: o cruzamento volta no tempo com a cópia, e a leitura sai certa", async () => {
  const b = await esp("adc_pwm", { pins: { d34: "a", d25: "p", d4: "k" }, maxStep: 1e-3,
    circuit: "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    save: ["v(a)", "v(p)", "v(k)", "v(f)"] });
  const c = counted(b);
  await b.run(0.7);
  assert.ok(c.saves > 0 && c.loads >= 1, `cópias ${c.saves}, voltas ${c.loads}`);
  const rows = b.own.trim().split(/\r?\n/).slice(0, -1).map((l) => l.split(" ").map(Number));
  assert.ok(rows.length > 10, "leituras");
  for (const [v] of rows) near(v, 1872, 40, "leitura de 1,65 V");
  assert.ok(rows.some((r) => r[1] === 0) && rows.some((r) => r[1] === 1), "o botão apertado e solto");
});

test("modo rápido com pull-up ligando no setup: copia e o botão é visto", async () => {
  const b = await esp("adc_pwm", { pins: { d34: "a", d25: "p", d4: "k" }, maxStep: 1e-3, fast: true,
    circuit: "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    save: ["v(a)", "v(p)", "v(k)", "v(f)"] });
  const c = counted(b);
  await b.run(0.7);
  assert.ok(c.saves > 0, "com pino ligado, copia também no modo rápido");
  const rows = b.own.trim().split(/\r?\n/).slice(0, -1).map((l) => l.split(" ").map(Number));
  assert.ok(rows.some((r) => r[1] === 0) && rows.some((r) => r[1] === 1), "o botão apertado e solto");
});

test("RESET ligado: copia, segura o programa e recomeça", async () => {
  const circuit = `${LED}\nVr vr 0 3.3\nRr vr rst 10k\nVb b 0 PWL(0 0 200m 0 200.0001m 3.3 260m 3.3 260.0001m 0)\nSb rst 0 b 0 BT\n.model BT SW(VT=1.65 VH=0 RON=10 ROFF=1e9)`;
  const b = await esp("blink", { pins: { d2: "d2" }, reset: "rst", circuit, maxStep: 1e-3 });
  const c = counted(b);
  await b.run(0.23);
  assert.equal(b.sync.held, true, "segurado pelo RESET");
  const heldText = b.text;
  await b.run(0.25);
  assert.equal(b.text, heldText, "parado, nada sai pela Serial");
  await b.run(0.5);
  assert.ok(c.saves > 0, "com RESET ligado, copia");
  assert.ok((b.text.match(/entry 0x/g) || []).length >= 2, "recomeçou do zero");
});
