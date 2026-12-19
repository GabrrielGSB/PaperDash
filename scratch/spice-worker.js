// PoC: worker módulo que carrega o eecircuit-engine (ngspice WASM)
import { Simulation } from './eecircuit-engine.mjs';

let sim = null;
const post = (m) => self.postMessage(m);

self.onmessage = async (e) => {
  const { id, cmd, netlist } = e.data;
  try {
    if (cmd === 'init') {
      const t0 = performance.now();
      sim = new Simulation();
      await sim.start();
      post({ id, ok: true, ms: performance.now() - t0, coi: self.crossOriginIsolated, sab: typeof SharedArrayBuffer });
    } else if (cmd === 'run') {
      const t0 = performance.now();
      sim.setNetList(netlist);
      const r = await sim.runSim();
      post({ id, ok: true, ms: performance.now() - t0, result: r });
    }
  } catch (err) {
    post({ id, ok: false, error: String(err && err.stack || err) });
  }
};
