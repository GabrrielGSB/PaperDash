/* =========================================================================
   SPICE Studio — spice-json-io.js  (Passo 6.3)
   Contrato JSON (seção 3.2) para importação/exportação e geração de
   circuitos por IA. Valida estrutura, normaliza labels em components e
   gera netlist automaticamente via SpiceNetlistGen se omitida.
   Exposto em window.SpiceJsonIO (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function normalizeLabelToComponent(lbl, idx) {
    if (!lbl || typeof lbl !== "object") return null;
    const isGnd = lbl.kind === "ground" || String(lbl.name || "") === "0";
    return {
      id: String(lbl.id || (isGnd ? `GND${idx + 1}` : `LBL${idx + 1}`)),
      kind: isGnd ? "ground" : "net_label",
      x: Number.isFinite(Number(lbl.x)) ? Number(lbl.x) : 0,
      y: Number.isFinite(Number(lbl.y)) ? Number(lbl.y) : 0,
      rot: Number.isFinite(Number(lbl.rot)) ? Number(lbl.rot) : 0,
      flipX: !!lbl.flipX,
      flipY: !!lbl.flipY,
      name: isGnd ? "0" : String(lbl.name || "NET"),
      ...(lbl.color ? { color: String(lbl.color) } : {})
    };
  }

  /* A bancada 3D do circuito. Só passa o que tem a forma certa: o arquivo pode ter vindo de fora. O que esta versão não
     conhece (uma placa ou uma peça nova) fica guardado, e a bancada avisa. Sem nada montado, devolve null */
  function normalizeScene3d(raw, warnings = []) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v), text = (v) => (typeof v === "string" && v ? v : null);
    const scene = clone(raw), used = new Set();
    const fresh = (id, prefix) => { let name = text(id), n = 1; while (!name || used.has(name)) name = `${prefix}${n++}`; used.add(name); return name; };
    const list = (v) => (Array.isArray(v) ? v.filter(plain) : []);
    const components = list(scene.components).filter((c) => text(c.kind)).map((c) => ({
      ...c, id: fresh(c.id, "U"), pinHoles: Object.fromEntries(Object.entries(plain(c.pinHoles) ? c.pinHoles : {}).filter(([, hole]) => text(hole)))
    }));
    const jumpers = list(scene.jumpers).filter((j) => text(j.from) && text(j.to)).map((j) => ({ ...j, id: fresh(j.id, "J") }));
    const lost = (Array.isArray(scene.components) ? scene.components.length : 0) + (Array.isArray(scene.jumpers) ? scene.jumpers.length : 0) - components.length - jumpers.length;
    if (lost > 0) warnings.push(`Bancada 3D: ${lost} ${lost === 1 ? "item incompleto ficou" : "itens incompletos ficaram"} de fora.`);
    if (!components.length && !jumpers.length && !plain(scene.board)) return null;
    const board = plain(scene.board) ? scene.board : {};
    return { ...scene, board: { ...board, kind: text(board.kind) || "breadboard_830", splitRails: !!board.splitRails }, components, jumpers };
  }

  function validateAndNormalizeCircuitJson(raw) {
    const errors = [];
    const warnings = [];
    let obj = raw;

    if (typeof raw === "string") {
      try {
        obj = JSON.parse(raw);
      } catch (e) {
        return { ok: false, circuit: null, warnings, errors: [`JSON inválido: ${e.message}`] };
      }
    }

    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return { ok: false, circuit: null, warnings, errors: ["O conteúdo deve ser um objeto JSON."] };
    }

    const title = String(obj.title || "Circuito Importado").trim() || "Circuito Importado";
    const components = Array.isArray(obj.components) ? clone(obj.components) : [];
    const wires = Array.isArray(obj.wires) ? clone(obj.wires) : [];
    const labels = Array.isArray(obj.labels) ? clone(obj.labels) : [];
    const analyses = Array.isArray(obj.analyses) ? clone(obj.analyses) : [];
    const probes = Array.isArray(obj.probes) ? clone(obj.probes) : [];
    const directives = typeof obj.directives === "string" ? obj.directives : "";
    const step = obj.step && typeof obj.step === "object" ? clone(obj.step) : null;

    if (obj.components !== undefined && !Array.isArray(obj.components)) {
      errors.push("Campo 'components' deve ser um array.");
    }
    if (obj.wires !== undefined && !Array.isArray(obj.wires)) {
      errors.push("Campo 'wires' deve ser um array.");
    }
    if (obj.labels !== undefined && !Array.isArray(obj.labels)) {
      errors.push("Campo 'labels' deve ser um array.");
    }

    let netlist = typeof obj.netlist === "string" ? obj.netlist.trim() : "";
    const scene3d = normalizeScene3d(obj.scene3d, warnings);
    if (!components.length && !netlist && !scene3d) {
      errors.push("Informe pelo menos 'components' ou 'netlist'.");
    }

    for (let i = 0; i < components.length; i++) {
      const c = components[i];
      if (!c || typeof c !== "object") {
        errors.push(`components[${i}] inválido.`);
        continue;
      }
      if (!c.kind || typeof c.kind !== "string") {
        errors.push(`components[${i}] sem campo 'kind'.`);
      }
      if (!c.id) {
        c.id = `${c.kind || "C"}${i + 1}`;
        warnings.push(`components[${i}] sem 'id'; atribuído '${c.id}'.`);
      }
      c.x = Number.isFinite(Number(c.x)) ? Number(c.x) : 0;
      c.y = Number.isFinite(Number(c.y)) ? Number(c.y) : 0;
      c.rot = Number.isFinite(Number(c.rot)) ? Number(c.rot) : 0;
      c.flipX = !!c.flipX;
      c.flipY = !!c.flipY;
    }

    // Normaliza labels separadas (ground / net) para dentro de components
    const existingIds = new Set(components.map(c => c.id));
    labels.forEach((lbl, idx) => {
      const norm = normalizeLabelToComponent(lbl, idx);
      if (!norm) return;
      if (!existingIds.has(norm.id)) {
        components.push(norm);
        existingIds.add(norm.id);
      }
    });

    if (errors.length) {
      return { ok: false, circuit: null, warnings, errors };
    }

    // Se netlist foi omitida e há componentes, tenta gerar automaticamente
    if (!netlist && components.length && root.SpiceNetlistGen?.generate) {
      const dirLines = [];
      if (directives.trim()) dirLines.push(...directives.trim().split(/\r?\n/));
      for (const a of analyses) {
        if (!a || !a.enabled) continue;
        if (a.type === "tran") dirLines.push(`.tran ${a.tstep || "10u"} ${a.tstop || "5m"}${a.tstart ? " " + a.tstart : ""}${a.tmax ? " " + a.tmax : ""}${a.uic ? " uic" : ""}`);
        else if (a.type === "ac") dirLines.push(`.ac ${a.sweep || "dec"} ${a.points || 100} ${a.fstart || "1"} ${a.fstop || "1Meg"}`);
        else if (a.type === "dc") dirLines.push(`.dc ${a.source || "V1"} ${a.start ?? 0} ${a.stop ?? 5} ${a.step ?? 0.1}`);
        else if (a.type === "op") dirLines.push(".op");
      }
      if (!dirLines.length) dirLines.push(".tran 10u 5m");
      const gen = root.SpiceNetlistGen.generate({ components, wires }, { title, directives: dirLines });
      netlist = gen.netlist || "";
      if (gen.warnings?.length) warnings.push(...gen.warnings.map(w => `ERC: ${w.message}`));
      if (gen.errors?.length) warnings.push(...gen.errors.map(e => `ERC (erro): ${e.message}`));
    }

    const circuit = {
      schema_version: String(obj.schema_version || "1.0"),
      circuit_id: String(obj.circuit_id || makeId("circ")),
      title,
      paper_ref: String(obj.paper_ref || "global"),
      updated_at: new Date().toISOString(),
      mode: obj.mode || (components.length ? "schematic" : "netlist"),
      grid_size: Number(obj.grid_size) || 20,
      schematic: { components, wires },
      components,
      wires,
      labels,
      netlist,
      analyses,
      step,
      solverPreset: obj.solverPreset || "analog_default",
      directives,
      modelIds: Array.isArray(obj.modelIds) ? clone(obj.modelIds) : [],
      probes,
      thumbnailSvg: typeof obj.thumbnailSvg === "string" ? obj.thumbnailSvg : "",
      savedSnapshot: obj.savedSnapshot || null,
      ...(scene3d ? { scene3d } : {}),
      ...(scene3d && obj.view === "3d" ? { view: "3d" } : {})
    };

    return { ok: true, circuit, warnings, errors };
  }

  function exportCircuitJson(circuit) {
    if (!circuit || typeof circuit !== "object") return {};
    const sch = circuit.schematic || {};
    const components = Array.isArray(sch.components)
      ? clone(sch.components)
      : (Array.isArray(circuit.components) ? clone(circuit.components) : []);
    const wires = Array.isArray(sch.wires)
      ? clone(sch.wires)
      : (Array.isArray(circuit.wires) ? clone(circuit.wires) : []);

    return {
      schema_version: circuit.schema_version || "1.0",
      circuit_id: circuit.circuit_id || "",
      title: circuit.title || "Circuito SPICE",
      paper_ref: circuit.paper_ref || "global",
      updated_at: circuit.updated_at || new Date().toISOString(),
      mode: circuit.mode || (components.length ? "schematic" : "netlist"),
      grid_size: circuit.grid_size || 20,
      components,
      wires,
      labels: Array.isArray(circuit.labels) ? clone(circuit.labels) : [],
      netlist: String(circuit.netlist || ""),
      analyses: Array.isArray(circuit.analyses) ? clone(circuit.analyses) : [],
      step: circuit.step ? clone(circuit.step) : null,
      solverPreset: circuit.solverPreset || "analog_default",
      directives: typeof circuit.directives === "string" ? circuit.directives : "",
      modelIds: Array.isArray(circuit.modelIds) ? clone(circuit.modelIds) : [],
      probes: Array.isArray(circuit.probes) ? clone(circuit.probes) : [],
      thumbnailSvg: typeof circuit.thumbnailSvg === "string" ? circuit.thumbnailSvg : "",
      savedSnapshot: circuit.savedSnapshot ? clone(circuit.savedSnapshot) : null,
      // Só nos circuitos que têm uma bancada: os outros saem como sempre saíram
      ...(circuit.scene3d ? { scene3d: clone(circuit.scene3d) } : {}),
      ...(circuit.scene3d && circuit.view === "3d" ? { view: "3d" } : {})
    };
  }

  const api = { validateAndNormalizeCircuitJson, exportCircuitJson, normalizeScene3d };
  root.SpiceJsonIO = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
