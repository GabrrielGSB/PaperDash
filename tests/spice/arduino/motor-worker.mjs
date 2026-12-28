// A thread do ngspice, para board.mjs com threads: 2
import { readFileSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import "../../../js/modulos/spice/motor/spice-raw-parser.js";
import "../../../js/modulos/spice/motor/spice-live-core.js";
import { serve } from "../../../js/modulos/spice/motor/spice-live-remote.js";
const wasm = readFileSync(new URL("../../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
globalThis.fetch = async () => new Response(wasm, { headers: { "content-type": "application/wasm" } });
const { Simulation } = await import("../../../vendor/ngspice-wasm/ngspice-engine.mjs");
console.error = () => {};
const engine = async () => { const sim = new Simulation(); await sim.start(); parentPort.postMessage({ engine: true }); return sim; };
parentPort.on("message", serve(async () => Object.assign(new globalThis.SpiceLiveCore.LiveRunner(await engine(), globalThis.SpiceRawParser.parseNgspiceRaw, engine), workerData.maxLost && { maxLost: workerData.maxLost }, workerData.maxStored && { maxStored: workerData.maxStored }), (m, t) => parentPort.postMessage(m, t)));
