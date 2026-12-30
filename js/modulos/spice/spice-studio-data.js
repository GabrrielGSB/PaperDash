/* =========================================================================
   SPICE Studio — spice-studio-data.js
   Netlists iniciais, registro de um circuito, preferências, cópia local do circuito
   aberto e nomes dos motores. Nada aqui guarda estado: ele fica em spice-studio.js.
   Exposto em window.SpiceStudioData.
========================================================================= */
(function () {
  "use strict";

  const PREFS_KEY = "paperdash-spice-prefs";
  const ACTIVE_CIRCUIT_KEY = "paperdash-spice-ativo";

  const DEFAULT_NETLIST = `* Filtro RC — Resposta ao Degrau (.tran)
V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u
.tran 10u 5m
.end`;

  const BLANK_NETLIST = `* Novo Circuito

.tran 10u 5m
.end`;

  const approxMB = () => {
    const files = window.SpiceEngineWasm?.WASM_FILES || [];
    return Math.max(1, Math.round(files.reduce((x, f) => x + f.approxBytes, 0) / 1048576));
  };

  function readPrefs() {
    try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; }
  }
  function writePrefs(patch) {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch (e) { /* sem storage */ }
  }

  function currentPaperRef() {
    return window.APP?.currentPaper?.paper_id ? `paper:${window.APP.currentPaper.paper_id}` : "global";
  }

  function makeCircuitRecord(title, netlist, stepSweep) {
    return {
      schema_version: "1.0",
      circuit_id: "circ_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      title: title || "Novo Circuito",
      paper_ref: currentPaperRef(),
      updated_at: new Date().toISOString(),
      mode: "netlist",
      netlist: netlist || DEFAULT_NETLIST,
      stepSweep: stepSweep || null
    };
  }

  function saveActiveToLocalStorage(c) {
    if (!c) return;
    try {
      localStorage.setItem(ACTIVE_CIRCUIT_KEY, JSON.stringify({
        circuit_id: c.circuit_id,
        title: c.title,
        templateId: c.templateId || null,
        paper_ref: c.paper_ref || "global",
        updated_at: c.updated_at || new Date().toISOString(),
        netlist: c.netlist || "",
        schematic: c.schematic || { components: [], wires: [] },
        stepSweep: c.stepSweep || null,
        ...(c.scene3d ? { scene3d: c.scene3d } : {}),
        view: c.view || null // sempre presente: por cima do registro antigo, diz também que voltou ao 2D
      }));
    } catch (e) { /* quota/sem storage */ }
  }

  function readActiveFromLocalStorage() {
    try {
      const raw = localStorage.getItem(ACTIVE_CIRCUIT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.circuit_id ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  const ENGINE_NAMES = { "bridge-ngspice": "ngspice nativo", "bridge-ltspice": "LTspice", "bridge-qspice": "QSPICE" };
  const ENGINE_MISSING_CODES = new Set(["ltspice_missing", "qspice_missing", "qux_missing", "ngspice_missing"]);

  function extractDirectiveLines(netlistText) {
    const out = [];
    const lines = String(netlistText || "").split(/\r?\n/);
    for (const raw of lines) {
      const t = raw.trim();
      if (/^\.(tran|ac|dc|op|options|param)\b/i.test(t)) out.push(t);
    }
    return out.length ? out : [".tran 10u 5m"];
  }

  const LIVE_VALUES = { v: "Tensões", vi: "Tensões e correntes", off: "Sem valores" };

  // O que a pessoa ajusta numa peça (a distância do ultrassônico) muda sem recomeçar o circuito
  const partSets = (a) => Object.fromEntries((a?.parts || []).filter(p => p.set).map(p => [p.id, p.set]));
  const pinsKey = (a) => JSON.stringify(a, (k, v) => (k === "set" ? undefined : v));

  window.SpiceStudioData = {
    DEFAULT_NETLIST, approxMB, readPrefs, writePrefs, currentPaperRef, makeCircuitRecord, saveActiveToLocalStorage,
    readActiveFromLocalStorage, ENGINE_NAMES, ENGINE_MISSING_CODES, extractDirectiveLines, LIVE_VALUES, partSets,
    pinsKey
  };
})();
