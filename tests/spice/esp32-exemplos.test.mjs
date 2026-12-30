// A placa ESP32 no esquemático, os avisos da netlist, o menu e os exemplos rodando do começo ao fim
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { FAMILIES, decode, crossings } from "./esp32/placa.mjs";
import { board } from "./arduino/board.mjs";
const require = createRequire(import.meta.url), dir = "../../js/modulos/spice/";
const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`), Chips = require(`${dir}esp32/esp32-chips.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`); require(`${dir}esp32/esp32-examples.js`);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...f }), live = C("SIM", "sim_control", 0, -300, { analysisType: "live" });
const codes = (g) => g.erc.map((e) => e.code);

async function run(id, seconds, change) {
  const data = structuredClone(Templates.getById(id).schematic), g = Net.generate(data, { title: id });
  assert.deepEqual(g.erc, [], `avisos de ${id}`);
  const esp = data.components.find((c) => S.isBoard(c)), code = esp.style === "idf" ? esp.codeIdf : esp.code;
  assert.equal(esp.hexOf, globalThis.ArduinoExamples.hash(code));
  const program = await decode(`esp32:${readFileSync(new URL(`../../vendor/esp32/exemplos/${esp.hexFrom}.bin`, import.meta.url)).toString("base64")}`, g.arduino.board);
  const b = await board(null, { family: FAMILIES[g.arduino.board], program, ...g.arduino, netlist: g.netlist, save: Probe.liveSaves(g.netlist, data.components, g.pinNets) });
  const views = {}, colors = [], advance = b.sync.advance.bind(b.sync);
  b.sync.advance = async (dt) => { const got = await advance(dt); for (const v of got.parts || []) views[v.id] = v; if (got.rgb !== undefined) colors.push(got.rgb); assert.deepEqual([got.hot, got.over, got.fault], [[], [], null], id); return got; };
  await b.run(change ? seconds / 2 : seconds);
  if (change) {
    change(data, b);
    const n = Net.generate(data, { netHints: g.pinNets });
    await b.sync.update({ netlist: n.netlist, save: Probe.liveSaves(n.netlist, data.components, n.pinNets), arduino: n.arduino });
    await b.run(seconds);
  }
  const lamps = () => { const plot = { xData: b.time.slice(-40), kind: "tran", traces: Object.fromEntries([...b.cols].map(([n, c]) => [n, { data: c.slice(-40) }])) }; return Object.fromEntries(Probe.create(data, g.pinNets).lamps().map((l) => [l.id, l.level(plot)])); };
  return { b, g, data, lamps, views, colors, own: b.text.split(/entry 0x[0-9a-f]+\r?\n/).slice(1).join("") };
}

test("símbolo e ficha dizem o mesmo", () => {
  const s = S.SYMBOLS.esp32_devkit, c = Chips.esp32;
  assert.equal(s.pins.length, 30);
  assert.deepEqual(s.pins.filter((p) => s.io.test(p.name)).map((p) => p.name.toLowerCase()).sort(), Object.keys(c.pins).sort());
  assert.deepEqual([s.touch, s.inputOnly, s.led], [c.touch, c.inputOnly, c.led]);
  assert.ok(S.isBoard({ kind: "esp32_devkit" }));
  const s3 = S.SYMBOLS.esp32s3_devkit, c3 = Chips.esp32s3;
  assert.equal(s3.pins.length, 44);
  assert.deepEqual(s3.pins.filter((p) => s3.io.test(p.name)).map((p) => p.name.toLowerCase()).sort(), Object.keys(c3.pins).sort());
  assert.deepEqual([s3.touch, s3.inputOnly], [c3.touch, c3.inputOnly]);
  assert.ok(!s3.svgBody.includes("undefined"));
});

test("netlist: alimentação, avisos e uma placa só", () => {
  let g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0)], wires: [] });
  assert.deepEqual(g.erc, []);
  assert.deepEqual([g.arduino.board, Object.keys(g.arduino.pins)], ["esp32", ["d2"]]);
  const w = (...points) => ({ id: `w${points}`, points });
  g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0), C("R1", "resistor", 200, 180), C("G1", "ground", 200, 220)], wires: [w([100, 140], [200, 140])] });
  assert.match(g.netlist, /VESP1_3V3 ESP1_3V3 0 3\.3/);
  g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0), C("R1", "resistor", -200, 180), C("G1", "ground", -200, 220)], wires: [w([-100, 140], [-200, 140])] });
  assert.match(g.netlist, /DESP1_USB ESP1_USB \S+ USB_DIODO/); assert.match(g.netlist, /\.model USB_DIODO/);
  g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0), C("UNO1", "arduino_uno", 600, 0)], wires: [] });
  assert.ok(codes(g).includes("MANY_ARDUINO"));
  // D12 nos 3,3 V, TX0 usado, D4 no terra
  g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0), C("G1", "ground", 200, 60)], wires: [w([100, 140], [160, 140], [160, 220], [-160, 220], [-160, 80], [-100, 80]), w([100, 60], [200, 60])] });
  assert.ok(codes(g).includes("ESP32_STRAP") && codes(g).includes("ESP32_GND"), codes(g).join());
  g = Net.generate({ components: [{ ...live, analysisType: "tran" }, C("ESP1", "esp32_devkit", 0, 0)], wires: [] });
  assert.deepEqual(codes(g), ["ARDUINO_LIVE"]);
  // Toque num pino que não sente, e num Arduino
  g = Net.generate({ components: [live, C("ESP1", "esp32_devkit", 0, 0), C("T1", "touch_pad", 200, -180)], wires: [w([200, -140], [100, -140])] });
  assert.ok(codes(g).includes("TOUCH_PIN"));
  g = Net.generate({ components: [live, C("UNO1", "arduino_uno", 0, 0), C("T1", "touch_pad", 200, -180)], wires: [w([200, -140], [100, -140])] });
  assert.ok(codes(g).includes("TOUCH_BOARD"));
});

test("Blink nos dois estilos: LED do circuito e luz da placa juntos", async () => {
  for (const id of ["esp_blink", "esp_blink_idf"]) {
    const { lamps } = await run(id, 0.3), l = lamps();
    assert.ok(l.D1 > 0.8 && l.ESP1 > 0.8, `${id}: ${JSON.stringify(l)}`);
  }
});

test("botão: fechar a chave acende o LED, sem reiniciar o programa", async () => {
  const { lamps, b } = await run("esp_botao", 0.4, (d) => { d.components.find((c) => c.id === "SW1").closed = true; });
  assert.ok(lamps().D1 > 0.8);
  assert.equal(b.text.match(/POWERON_RESET/g).length, 1);
});

test("potenciômetro: a tensão em milivolts é a do circuito, e muda com o resistor", async () => {
  const { own } = await run("esp_potenciometro", 0.8, (d) => { d.components.find((c) => c.id === "R1").value = "7k"; });
  const mv = [...own.matchAll(/Tensao: (\d+) mV/g)].map((m) => +m[1]);
  near(mv[0], 2310, 40, "3k e 7k"); near(mv.at(-1), 1650, 40, "7k e 7k");
});

test("PWM com filtro e DAC", async () => {
  const p = await run("esp_pwm", 0.5), f = p.b.curve(p.g.pinNets["C1:0"]?.toLowerCase() || "filtrado");
  assert.ok(Math.max(...f) > 2.5 && Math.min(...f) < 0.2);
  const d = await run("esp_dac", 0.2), v = d.b.curve("onda").slice(-3000);
  near(Math.max(...v), (238 * 3.3) / 255, 0.05, "alto da onda"); near(Math.min(...v), (18 * 3.3) / 255, 0.05, "baixo da onda");
  const up = crossings(d.b, "onda", 1.65).filter((c) => c.up && c.t > 0.08);
  near(up[1].t - up[0].t, 0.05, 2e-3, "período da onda");
});

test("toque: o LED acende enquanto o dedo está na placa", async () => {
  const { b, lamps } = await run("esp_toque", 0.5);
  assert.ok(lamps().D1 < 0.1);
  b.sync.setPart("TOQUE1", { down: [0] }); await b.run(0.9);
  assert.ok(lamps().D1 > 0.8, b.text.slice(-80));
  b.sync.setPart("TOQUE1", { down: [] }); await b.run(1.3);
  assert.ok(lamps().D1 < 0.1);
});

test("OLED, dois núcleos e sono profundo", async () => {
  const o = await run("esp_oled", 0.35);
  assert.ok(o.views.OLED1?.power && JSON.stringify(o.views.OLED1).length > 1000, "a tela tem desenho");
  const n = await run("esp_nucleos", 0.6);
  assert.match(n.own, /Pino 18 no nucleo 0/); assert.match(n.own, /Pino 19 no nucleo 1/);
  assert.equal(n.b.edges.filter((e) => e.pin === "d18" && e.high && e.mode === "out" && e.t > 0.06).length > 1, true);
  const s = await run("esp_sono", 2.75);
  assert.match(s.own, /Acordei pela 1a vez/); assert.match(s.own, /DEEPSLEEP_RESET[\s\S]*Acordei pela 2a vez/);
});

test("ESP32-S3: alimentação, avisos e pinos repetidos", () => {
  const w = (...points) => ({ id: `w${points}`, points }), s3 = C("ESP1", "esp32s3_devkit", 0, 0);
  let g = Net.generate({ components: [live, s3], wires: [] });
  assert.deepEqual([g.erc, g.arduino.board, Object.keys(g.arduino.pins)], [[], "esp32s3", []]);
  g = Net.generate({ components: [live, s3, C("R1", "resistor", -200, -140), C("G1", "ground", -200, -100)], wires: [w([-100, -180], [-200, -180])] }); // o segundo 3V3
  assert.match(g.netlist, /RESP1_3V3 ESP1_3V3 \S+ 0\.3/);
  g = Net.generate({ components: [live, s3, C("G1", "ground", 200, 60)], wires: [w([100, 60], [200, 60])] }); // GPIO 0 no terra
  assert.deepEqual(codes(g), ["ESP32_STRAP"]);
  g = Net.generate({ components: [live, s3, C("T1", "touch_pad", 200, 0)], wires: [w([200, 40], [100, 40])] }); // o 35 não sente o toque
  assert.match(g.erc.find((e) => e.code === "TOUCH_PIN")?.message || "", /GPIO 1 a 14/);
});

test("ESP32-S3: LED RGB nos dois estilos, toque e potenciômetro", async () => {
  const a = await run("s3_rgb", 0.5);
  assert.ok(new Set(a.colors).size > 8, "a cor passeia");
  assert.ok(a.colors.slice(5).every((c) => (c >> 16) + ((c >> 8) & 255) + (c & 255) === 255), "vermelho mais verde dá sempre 255");
  const i = await run("s3_rgb_idf", 1.2);
  assert.deepEqual([...new Set(i.colors)].filter(Boolean), [0x400000, 0x004000]);
  const t = await run("s3_toque", 0.5);
  assert.equal(t.colors.at(-1), 0x280000);
  t.b.sync.setPart("TOQUE1", { down: [0] }); await t.b.run(0.8);
  assert.equal(t.colors.at(-1), 0x005000);
  const p = await run("s3_brilho", 0.6), mv = [...p.own.matchAll(/Tensao: (\d+) mV/g)].map((m) => +m[1]);
  near(mv.at(-1), 2310, 40, "3k e 7k");
  assert.ok(p.lamps().D1 > 0.3);
});
