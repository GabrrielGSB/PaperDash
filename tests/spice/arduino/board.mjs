// Um Arduino num circuito, com o ngspice do app, para os testes. Os .hex desta pasta são os .ino compilados pelo arduino-cli
import { readFileSync } from "node:fs";
import "../../../js/modulos/spice/motor/spice-raw-parser.js";
import "../../../js/modulos/spice/motor/spice-live-core.js";
import { Uno, F } from "../../../js/modulos/spice/arduino/arduino-core.js";
import { ArduinoSync } from "../../../js/modulos/spice/arduino/arduino-sync.js";
import { RemoteRunner } from "../../../js/modulos/spice/motor/spice-live-remote.js";
import { Worker } from "node:worker_threads";
export { Uno, F };
export const hex = (n) => readFileSync(new URL(`${n}.hex`, import.meta.url), "utf8");
const wasm = readFileSync(new URL("../../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {}; // o ngspice avisa cada pausa

export const LED = "Rled d13 led 220\nDled led 0 LED\n.model LED D(IS=1e-20 N=1.8 RS=5)";
export const net = (circuit) => `* teste\n${circuit}\n.end`;

/* pins: lista (o nó tem o nome do pino) ou { pino: nó }. b.go(dt) avança e junta: b.text, b.edges ({ t, c, pin, high, mode }),
   b.reads ({ t, ch, code }) e, com keep, b.time e b.curve("nó") */
export async function board(name, { family, program, pins, circuit, netlist, save, maxStep = 1e-4, keep = true, maxStored, maxLost, threads = process.env.ARDUINO_THREADS === "2" ? 2 : 1, ...arduino }) {
  const engine = async () => { b.engines++; const sim = new Simulation(); await sim.start(); return sim; };
  const b = { engines: 0, text: "", edges: [], reads: [], time: [], cols: new Map(), restarts: 0, points: 0 };
  let sync;
  if (threads === 2) { // como em spice-worker.js: o ngspice em outra thread
    const other = new Worker(new URL("motor-worker.mjs", import.meta.url), { workerData: { maxLost, maxStored } }), runner = new RemoteRunner((m) => { other.ref(); other.postMessage(m); }); // só segura o processo enquanto calcula
    other.on("message", (m) => { if (m.engine) b.engines++; else runner.receive(m); if (!runner.waiting.size) other.unref(); }); other.on("error", (e) => runner.fail(e));
    b.close = () => other.terminate();
    sync = ArduinoSync.remote(runner);
  } else sync = new ArduinoSync(await engine(), globalThis.SpiceRawParser.parseNgspiceRaw, engine);
  b.sync = sync;
  if (family) sync.family = family;
  if (maxLost) sync.ng.maxLost = maxLost;
  if (maxStored) sync.ng.maxStored = maxStored;
  sync.log = (uno, s) => {
    for (const e of uno.edges.slice(0, s.done)) b.edges.push({ ...e, t: s.when(e.c) });
    for (const r of uno.reads) b.reads.push({ ...r, t: s.when(r.at) });
  };
  const nodes = Array.isArray(pins) ? Object.fromEntries(pins.map((p) => [p, p])) : pins;
  sync.start(netlist || net(circuit), { maxStep, uic: true, save: save || Object.values(nodes).map((n) => `v(${n})`), arduino: { hex: program || (name && hex(name)), pins: nodes, ...arduino } });
  const restart = sync.ng.restart.bind(sync.ng);
  sync.ng.restart = (c) => { b.restarts++; return restart(c); };
  b.curve = (node) => b.cols.get(`v(${node})`);
  b.go = async (dt) => {
    const got = await sync.advance(dt);
    b.points += got.time.length;
    b.text += String.fromCharCode(...got.serial);
    if (keep) { for (const t of got.time) b.time.push(t); got.names.forEach((n, i) => { if (!b.cols.has(n)) b.cols.set(n, []); const c = b.cols.get(n); for (const v of got.cols[i]) c.push(v); }); }
  };
  // Até o instante `until`, em quadros de 33 ms como na página, ou até o programa escrever "fim"
  b.run = async (until, frame = 0.033) => { while (sync.time < until - 1e-7 && !b.text.includes("fim")) await b.go(Math.min(frame, until - sync.time)); return b; };
  return b;
}

// Instantes em que a curva do nó passa por `level`
export function crossings(b, node, level) {
  const t = b.time, v = b.curve(node), out = [];
  for (let i = 1; i < t.length; i++) if ((v[i - 1] < level) !== (v[i] < level)) out.push({ t: t[i - 1] + ((t[i] - t[i - 1]) * (level - v[i - 1])) / (v[i] - v[i - 1]), up: v[i] > v[i - 1] });
  return out;
}

// Tensão exata num RC ligado ao pino, borda a borda: devolve f(t), para t crescente
export function exactRC(edges, tau, v = 0) {
  let k = 0, a = 0, to = 0;
  return (t) => {
    for (; k < edges.length && edges[k].t + 2.5e-8 <= t; k++) { const b = edges[k].t + 2.5e-8; v = to + (v - to) * Math.exp(-(b - a) / tau); a = b; to = edges[k].high ? 5 : 0; }
    return to + (v - to) * Math.exp(-(t - a) / tau);
  };
}
export const worstRC = (b, node, edges, tau) => { const f = exactRC(edges, tau), v = b.curve(node); return b.time.reduce((m, t, i) => Math.max(m, Math.abs(v[i] - f(t))), 0); };
