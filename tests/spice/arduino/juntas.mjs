// Circuitos com várias peças, para arduino-juntas.test.mjs: monta, roda, aperta teclas e lê as telas
import { createRequire } from "node:module";
import { board, hex } from "./board.mjs";
const require = createRequire(import.meta.url), dir = "../../../js/modulos/spice/";
export const S = globalThis.SpiceSymbols = require(`${dir}esquematico/spice-symbols.js`);
globalThis.SpiceUtils = require(`${dir}spice-utils.js`);
globalThis.SpiceModelsExplorer = require(`${dir}modelos/spice-models-explorer.js`);
export const Net = require(`${dir}netlist/spice-netlist-gen.js`), Templates = require(`${dir}exemplos/spice-templates.js`), Probe = require(`${dir}esquematico/spice-probe.js`);
require(`${dir}arduino/arduino-examples.js`);
const KEYS = "123A456B789C*0#D";
export const C = (id, kind, x, y, f = {}) => ({ id, kind, x, y, rot: 0, ...structuredClone(S.SYMBOLS[kind].defaults), ...f });

// Põe uma peça num circuito pronto, ligada por rótulos
export function add(data, c, nets) { const extra = circuit([[c, nets]]).components.slice(1); data.components.push(...extra); return data; }

/* parts: [componente, { pino da peça: nó }]; os nós são rótulos. "0" é o terra */
export function circuit(parts) {
  const components = [C("SIM", "sim_control", -2000, 0, { analysisType: "live" })];
  for (const [c, nets] of parts) {
    components.push(c);
    for (const p of S.getPinsWorld(c)) { const net = nets[p.name]; if (net) components.push(net === "0" ? { id: `G_${c.id}_${p.name}`, kind: "ground", x: p.x, y: p.y, rot: 0 } : { id: `L_${c.id}_${p.name}`, kind: "net_label", x: p.x, y: p.y, rot: 0, name: net }); }
  }
  return { components, wires: [] };
}
export async function run(data, { program, ...more } = {}) {
  const make = (d) => { const g = Net.generate(d); return [g, { netlist: g.netlist, maxStep: 1e-3, save: Probe.liveSaves(g.netlist, d.components, g.pinNets) }]; }, [g, options] = make(data);
  const b = await board(null, { hex: program ? hex(program) : data.components.find(S.isBoard).hex, ...g.arduino, ...options, keep: false, ...more }), advance = b.sync.advance.bind(b.sync);
  b.g = g; b.views = []; b.min = Infinity;
  b.sync.advance = async (dt) => { const got = await advance(dt); if (got.parts) b.views = got.parts; b.min = Math.min(b.min, b.sync.uno.low); return got; };
  b.view = (id) => b.views.find((v) => v.id === id);
  b.wait = (s) => b.run(b.sync.time + s);
  b.press = async (keys, id = "KB1") => { for (const k of keys) { b.sync.setPart(id, { down: [KEYS.indexOf(k)] }); await b.wait(0.08); b.sync.setPart(id, { down: [] }); await b.wait(0.1); } };
  b.change = async (d) => { const [n, o] = make(d); await b.sync.update({ ...o, arduino: n.arduino }); };
  b.lcd = (id) => [0, 16].map((k) => String.fromCharCode(...b.view(id).cells.slice(k, k + 16)).trimEnd());
  b.dots = (id = "OLED1") => [...b.view(id).dots].reduce((n, c) => n + c.charCodeAt(0).toString(2).replace(/0/g, "").length, 0); // pontos acesos
  return b;
}
// O Mega com todas as peças (tudo.ino)
export function everything() {
  const V = { VCC: "5V", GND: "0" };
  return circuit([
    [C("MEGA1", "arduino_mega", 0, 0), { "5V": "5V", D12: "RS", D11: "E", D5: "L4", D4: "L5", D3: "L6", D2: "L7", D7: "DHT", D8: "TRIG", D9: "ECHO", D10: "SERVO", D20: "SDA", D21: "SCL", ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`D${22 + i}`, `T${i}`])) }],
    [C("KB1", "keypad4x4", 600, 0), Object.fromEntries(["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"].map((n, i) => [n, `T${i}`]))],
    [C("LCD1", "lcd1602", 1000, 0), { VSS: "0", VDD: "5V", V0: "V0", RS: "RS", RW: "0", E: "E", D4: "L4", D5: "L5", D6: "L6", D7: "L7", A: "5V", K: "0" }], [C("R1", "resistor", 1400, 0, { value: "1k" }), { 1: "V0", 2: "0" }],
    [C("LCD2", "lcd_i2c", 1000, 400), { ...V, SDA: "SDA", SCL: "SCL" }], [C("OLED1", "oled", 1000, 800), { ...V, SDA: "SDA", SCL: "SCL" }],
    [C("SERVO1", "servo", 600, 400), { ...V, SIG: "SERVO" }], [C("DHT1", "dht11", 600, 600), { ...V, DATA: "DHT" }], [C("SONAR1", "hcsr04", 600, 800), { ...V, TRIG: "TRIG", ECHO: "ECHO" }]
  ]);
}
