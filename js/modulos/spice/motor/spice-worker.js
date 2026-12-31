/* =========================================================================
   SPICE Studio — spice-worker.js  (Worker de módulo)
   Executa o ngspice WASM (eecircuit-engine, single-thread, sem COOP/COEP).

   Mensagens (página → worker)
     { type: "init" }
     { type: "run", id, netlist, extraFiles?: {nome: texto}, freshInstance?: bool, maxPoints?: n }
     { type: "live", id, op: "start" | "update" | "advance", ... }   // tempo real (js/modulos/spice/motor/spice-live.js)
     { type: "circuit", id, op, args }   // de outro Worker como este: o ngspice de um circuito com Arduino (spice-live-remote.js)
     { type: "live", id, op: "arduino", act, ... }   // só com start({ arduino }) (js/modulos/spice/arduino)
         act: "type" { text } | "boot" { hex? } | "mode" { fast } | "pwm" { faithful } | "poke" { addr, value, wide } | "watch" { list } | "write" { where, addr, bytes } | "track" { on } | "look" | "step" | "over" | "free" | "breaks" { list } | "lines" { lines } | "line" { kind } | "part" { part, set }
   Mensagens (worker → página)
     { type: "live", id, ms, time, names, cols, ... } ou { type: "live", id, error, log }
     { type: "ready", ms }
     { type: "log", id, stream: "stdout"|"stderr", text }
     { type: "result", id, ms, result: { plots, warnings } }   // buffers transferidos (zero-copy)
     { type: "error", id, message }
========================================================================= */
import "./spice-raw-parser.js"; // define globalThis.SpiceRawParser (script clássico, só efeitos colaterais)
import "./spice-live-core.js";  // define globalThis.SpiceLiveCore
import { RemoteRunner, serve } from "./spice-live-remote.js";
import { Simulation } from "../../../../vendor/ngspice-wasm/ngspice-engine.mjs";

const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const RESERVED_FILES = new Set(["test.cir", "out.raw", "spinit"]);
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;

let sim = null;
let writtenFiles = new Set();

async function ensureSim(fresh) {
  if (sim && !fresh) return sim;
  sim = new Simulation();
  writtenFiles = new Set();
  await sim.start();
  return sim;
}

function getFS() {
  return sim?.__getSpiceModuleForTests?.()?.FS || null;
}

function safeUnlink(FS, name) {
  try { FS.unlink(name); } catch (e) { /* não existia */ }
}

function sanitizeFileName(name) {
  if (typeof name !== "string" || !SAFE_NAME.test(name) || name === "." || name === ".." || name.includes("..")) {
    throw new Error(`Nome de arquivo inválido: "${name}" (use apenas A-Z a-z 0-9 . _ -)`);
  }
  if (RESERVED_FILES.has(name.toLowerCase())) throw new Error(`Nome de arquivo reservado: "${name}"`);
  return name;
}

function writeExtraFiles(FS, extraFiles) {
  const wanted = new Set();
  for (const [rawName, content] of Object.entries(extraFiles || {})) {
    const name = sanitizeFileName(rawName);
    if (!FS) throw new Error("Sistema de arquivos do ngspice indisponível para .include/.lib.");
    FS.writeFile(name, String(content));
    wanted.add(name);
  }
  if (FS) for (const old of writtenFiles) if (!wanted.has(old)) safeUnlink(FS, old); // evita vazamento entre execuções
  writtenFiles = wanted;
}

// Fallback: converte o ResultType já parseado pelo eecircuit-engine para o mesmo formato do parser .raw
function convertEngineResult(r, netlist) {
  const m = /^\s*\.(tran|ac|dc|op|noise)\b/im.exec(netlist || "");
  let kind = m ? m[1].toLowerCase() : "unknown";
  const cplx = r.dataType === "complex";
  const hasX = kind !== "op" && r.data.length && (r.data[0].type === "time" || r.data[0].type === "frequency" || kind === "dc");
  const toF64 = (arr, pick) => { const o = new Float64Array(arr.length); for (let i = 0; i < arr.length; i++) o[i] = pick(arr[i]); return o; };
  const traces = [], byName = Object.create(null);
  let xData = null, xName = null, xType = null;
  r.data.forEach((d, idx) => {
    const name = String(d.name).toLowerCase();
    const vals = cplx ? toF64(d.values, v => v.real) : toF64(d.values, v => v);
    if (hasX && idx === 0) { xData = vals; xName = name; xType = d.type; return; }
    const t = { name, type: d.type, data: vals };
    if (cplx) t.imag = toF64(d.values, v => v.img);
    traces.push(t); byName[name] = t;
    const br = /^(.+)#branch$/.exec(name);
    if (br && !byName[`i(${br[1]})`]) byName[`i(${br[1]})`] = t;
  });
  return {
    plots: [{
      title: "", date: "", plotname: kind, kind, complex: cplx, flags: cplx ? "complex" : "real",
      numVariables: r.data.length, numPoints: r.numPoints, declaredPoints: r.numPoints,
      variables: r.data.map((d, i) => ({ index: i, name: String(d.name).toLowerCase(), type: d.type })),
      xName, xType, xData, traces, byName, truncated: false, incomplete: false
    }],
    warnings: ["Resultado obtido pelo parser interno do eecircuit-engine (fallback)."]
  };
}

async function handleRun(msg) {
  const { id, netlist, extraFiles, freshInstance, maxPoints } = msg;
  const t0 = performance.now();
  try {
    if (typeof netlist !== "string" || !netlist.trim()) throw new Error("Netlist vazia.");
    if (!sim || freshInstance) {
      post({ type: "progress", id, phase: "wasm-init", detail: "Iniciando ngspice WASM (~10 MB)..." });
    }
    const s = await ensureSim(!!freshInstance);
    const FS = getFS();
    writeExtraFiles(FS, extraFiles);
    if (FS) safeUnlink(FS, "out.raw");

    post({ type: "progress", id, phase: "simulating", detail: "Executando simulação no ngspice WASM..." });
    s.setNetList(netlist);
    const engineResult = await s.runSim();

    const info = s.getInfo?.() || "";
    if (info.trim()) post({ type: "log", id, stream: "stdout", text: info });
    const errs = s.getError?.() || [];
    if (errs.length) post({ type: "log", id, stream: "stderr", text: errs.join("\n") });

    let result = null;
    if (FS) {
      try {
        const bytes = FS.readFile("out.raw"); // Uint8Array sobre o heap do WASM
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        result = self.SpiceRawParser.parseNgspiceRaw(copy, maxPoints > 0 ? { maxPoints } : undefined);
      } catch (e) {
        result = null; // cai no fallback abaixo
      }
    }
    if (!result) {
      if (!engineResult || !engineResult.data || !engineResult.data.length) {
        throw new Error(errs.join("\n") || "A simulação não produziu resultados. Veja o log do ngspice.");
      }
      result = convertEngineResult(engineResult, netlist);
    }
    post(
      { type: "result", id, ms: performance.now() - t0, result },
      self.SpiceRawParser.collectTransferables(result)
    );
  } catch (err) {
    post({ type: "error", id, message: String((err && err.message) || err) });
  }
}

/* Tempo real: um Worker só para ele, com uma mensagem por vez. Cada "advance" devolve os pontos novos */
let live = null;
const newRunner = async () => { console.error = () => {}; return new self.SpiceLiveCore.LiveRunner(await ensureSim(true), (buf) => self.SpiceRawParser.parseNgspiceRaw(buf), () => ensureSim(true)); }; // o ngspice escreve em console.error a cada pausa
const circuit = serve(newRunner, post);

/* Com um Arduino, o ngspice fica em outro Worker, dentro deste, e o emulador adianta o trecho seguinte enquanto ele calcula. Onde não
   dá (navegador sem Worker dentro de Worker, ou um processador só), os dois ficam aqui, como antes */
function openOther(url) {
  return new Promise((resolve, reject) => {
    const other = new Worker(url, { type: "module" });
    other.onmessage = ({ data }) => { if (data.type === "ready") resolve(other); else { other.terminate(); reject(new Error(data.message)); } };
    other.onerror = (e) => { e.preventDefault?.(); other.terminate(); reject(new Error("Worker")); };
    other.postMessage({ type: "init" });
  });
}
// Há navegadores embutidos em que um Worker não abre outro pelo endereço do arquivo, mas abre um script em memória que o importa
function openByImport() {
  const code = `const early = []; self.onmessage = (e) => early.push(e.data); await import(${JSON.stringify(import.meta.url)}); for (const data of early) self.onmessage({ data });`;
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  return openOther(url).finally(() => URL.revokeObjectURL(url));
}
async function newArduino() {
  const { ArduinoSync } = await import("../arduino/arduino-sync.js");
  if (typeof Worker === "function" && (self.navigator?.hardwareConcurrency || 1) > 1) {
    try {
      const other = await openOther(new URL(import.meta.url)).catch(openByImport);
      const runner = new RemoteRunner((msg) => other.postMessage(msg));
      other.onmessage = ({ data }) => { if (data.type === "circuit") runner.receive(data); };
      other.onerror = (e) => { e.preventDefault?.(); runner.fail(new Error(e.message || "O motor parou.")); };
      return ArduinoSync.remote(runner);
    } catch (err) { /* segue numa thread só */ }
  }
  console.error = () => {};
  return new ArduinoSync(await ensureSim(true), (buf) => self.SpiceRawParser.parseNgspiceRaw(buf), () => ensureSim(true));
}
/* Um ESP32 usa o mesmo sincronizador, com outro emulador (vendor/esp32), também carregado só quando há um no circuito. O programa dele vem
   comprimido */
let esp = null;
async function useEsp32(sync, board) {
  esp = await import("../esp32/esp32-core.js");
  await esp.prepareFrom(new URL("../../../../vendor/esp32/", import.meta.url), board);
  sync.family = esp.FAMILIES[board];
}
async function handleLive(msg) {
  const { id, op } = msg, t0 = performance.now();
  try {
    if (op === "start") {
      esp = null;
      live = msg.arduino ? await newArduino() : await newRunner(); // o emulador só é carregado quando há um Arduino no circuito
      if (/^esp32/.test(msg.arduino?.board || "")) { await useEsp32(live, msg.arduino.board); msg.arduino.hex = await esp.decode(msg.arduino.hex, msg.arduino.board); }
      live.start(msg.netlist, msg);
    } else if (op === "update") {
      await (live.update ? live.update(msg) : live.restart(msg));
    } else if (op === "arduino") {
      if (!live?.boot) throw new Error("Não há um Arduino neste circuito.");
      if (msg.act === "type") live.type(String(msg.text));
      else if (msg.act === "boot") live.boot(msg.hex && esp ? await esp.decode(msg.hex, live.chip.id) : msg.hex); // sem hex: o mesmo programa, do começo
      else if (msg.act === "mode") live.fast = !!msg.fast;
      else if (msg.act === "pwm") live.setPwmFaithful(!!msg.faithful);
      else if (msg.act === "poke") live.poke(msg.addr | 0, msg.value | 0, !!msg.wide);
      else if (msg.act === "watch") live.watch(msg.list || []);
      else if (msg.act === "write") live.write(msg.where, msg.addr | 0, Array.from(msg.bytes || [], (b) => b & 0xff));
      else if (msg.act === "track") live.uno.track(!!msg.on);
      else if (msg.act === "breaks") live.setBreaks(msg.list || []);
      else if (msg.act === "free") live.free(); // desiste de parar na volta da função ou na próxima linha
      else if (msg.act === "part") live.setPart(msg.part, msg.set);
      else if (msg.act === "lines") live.setLines(msg.lines || null);
      let got = null, running = false;
      if (msg.act === "step") got = await live.one();
      else if (msg.act === "over" && !(running = live.over())) got = await live.one();
      else if (msg.act === "line" && !(running = live.line(msg.kind))) got = await live.one();
      post({ type: "live", id, ms: performance.now() - t0, got, running, state: live.look() });
      return;
    } else {
      const got = await live.advance(msg.dt), { time, cols } = got;
      if (msg.look && live.look) got.state = live.look();
      post({ type: "live", id, ms: performance.now() - t0, ...got }, [time.buffer, ...cols.map((c) => c.buffer)]);
      return;
    }
    post({ type: "live", id, ms: performance.now() - t0 });
  } catch (err) {
    post({ type: "live", id, error: String((err && err.message) || err), log: (err && err.log) || "" });
  }
}

self.onmessage = async (e) => {
  const msg = e.data || {};
  if (msg.type === "live") return handleLive(msg);
  if (msg.type === "circuit") return circuit(msg);
  if (msg.type === "init") {
    const t0 = performance.now();
    try {
      await ensureSim(false);
      post({ type: "ready", ms: performance.now() - t0 });
    } catch (err) {
      post({ type: "error", id: msg.id, message: "Falha ao iniciar o ngspice WASM: " + String((err && err.message) || err) });
    }
  } else if (msg.type === "run") {
    await handleRun(msg);
  }
};
