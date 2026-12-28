/* =========================================================================
   SPICE Studio — spice-studio.js  (MVP — Fase 2)
   Integra editor de netlist, templates, motor WASM/Adapter, Waveform Viewer,
   tabela .op, log/erros traduzidos, persistência em IndexedDB e cache offline.
   Exposto em window.SpiceStudio.
========================================================================= */
(function () {
  "use strict";

  const PREFS_KEY = "paperdash_spice_prefs_v1";
  const ACTIVE_CIRCUIT_KEY = "paperdash_spice_active_v1";
  let _unloadBound = false;
  const DEFAULT_NETLIST = `* Filtro RC — Resposta ao Degrau (.tran)
V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u
.tran 10u 5m
.end`;

  const BLANK_NETLIST = `* Novo Circuito

.tran 10u 5m
.end`;

  const state = {
    status: "idle",       // idle | downloading | error
    pct: 0,
    cached: false,
    running: false,
    sessionId: null,
    engineMode: "auto",
    activeCircuitId: null,
    blankId: null, // o circuito vazio da abertura, enquanto ninguém mexeu nele
    circuits: [],
    lastResult: null,
    simulated: null, // { netlist, data }: o que gerou o lastResult, para as pontas de prova do esquemático
    netlistOpen: false,
    examplesOpen: false,
    modelsOpen: false,
    waveformsOpen: false,
    logOpen: false,        // janela do Log e métricas
    arduinoOpen: false,    // janela de código do Arduino
    registersOpen: false,  // janela de Registradores do Arduino
    memoryOpen: false,     // janela de Memória do Arduino
    leftTab: "schematic",  // esquemático é o padrão
    saveTimer: null
  };

  let editor = null;
  let schematic = null;
  let waveforms = null;
  let arduinoCode = null, arduinoRegs = null, arduinoMem = null; // janelas do Arduino (js/modulos/spice/arduino)
  let regWatch = []; // registradores e variáveis postos nas Formas de onda
  let live = null; // simulação em tempo real: { ctl, circuit, nets, netlist, ... }
  let probeMap = null; // consultas das pontas de prova; refeitas quando o esquemático muda
  let examplesExplorer = null;
  let modelsExplorer = null;
  let floatZ = 950;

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

  /* ---------------- Cache Offline do WASM ---------------- */
  async function refreshWasmStatus() {
    try {
      state.cached = (await window.SpiceEngineWasm.getOfflineCacheStatus()).cached;
      writePrefs({ wasmOfflineCached: state.cached });
    } catch (e) { state.cached = false; }
  }

  async function downloadWasmForOffline() {
    state.status = "downloading"; state.pct = 0; updateOfflineButton();
    try {
      await window.SpiceEngineWasm.downloadOfflineWasm((p) => { state.pct = p.pct; updateOfflineButton(); });
      state.status = "idle";
    } catch (e) {
      state.status = "error";
      throw e;
    } finally {
      await refreshWasmStatus();
      updateOfflineButton();
    }
  }

  async function clearWasmCache() {
    await window.SpiceEngineWasm.clearOfflineCache();
    state.status = "idle";
    await refreshWasmStatus();
    updateOfflineButton();
  }

  // Ícones da barra de cima, no traço dos do menu superior
  const TOP_ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity="0.18"/>',
    chip: '<rect x="7" y="4" width="10" height="16" rx="1.5" fill="currentColor" fill-opacity="0.18"/><path d="M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
    save: '<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" fill="currentColor" fill-opacity="0.18"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    help: '<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.100.600-1.700 1.300-1.700 2.400M12 18.500h.01"/>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
    pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3.600"/>',
    stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="1.500" fill="currentColor"/>',
    export: '<path d="M12 15V3.500M7.500 8L12 3.500 16.500 8M4.500 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
    netlist: '<path d="M6 3h8l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="currentColor" fill-opacity="0.18"/><path d="M14 3v4h4M8.500 11.500h.01M11.500 11.500h3.500M8.500 14.500h.01M11.500 14.500h3.500M8.500 17.500h.01M11.500 17.500h3.500"/>',
    waveforms: '<path d="M2 12h4l3-7 4 14 3-7h6"/>',
    log: '<path d="M6 20v-6M12 20V6M18 20V10"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>',
    registers: '<rect x="3" y="5" width="18" height="14" rx="1.500" fill="currentColor" fill-opacity="0.18"/><path d="M3 9.700h18M3 14.300h18M9 5v14M15 5v14"/>',
    memory: '<rect x="5" y="5" width="14" height="14" rx="1.500" fill="currentColor" fill-opacity="0.18"/><path d="M9 9h6v6H9zM9 5V2.500M15 5V2.500M9 21.500V19M15 21.500V19M5 9H2.500M5 15H2.500M21.500 9H19M21.500 15H19"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const topIcon = (name) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${TOP_ICONS[name]}</svg>`;

  function offlineLabel() {
    const mb = approxMB();
    if (state.status === "downloading") return `Baixando ${state.pct}%`;
    if (state.status === "error") return "Falha — tentar";
    return state.cached ? "Offline ✓" : `Offline (~${mb} MB)`;
  }

  function updateOfflineButton() {
    const btn = document.getElementById("spice-offline-btn");
    if (btn) btn.textContent = offlineLabel();
    const clr = document.getElementById("spice-offline-clear");
    if (clr) clr.classList.toggle("hidden", !state.cached);
  }

  /* ---------------- Persistência de circuitos ---------------- */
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
        stepSweep: c.stepSweep || null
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

  function flushSaveCircuit() {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const c = activeCircuit();
    if (!c) return;
    if (editor) c.netlist = editor.getValue();
    if (schematic) c.schematic = schematic.getData();
    if (isUntouched(c)) return;
    c.updated_at = new Date().toISOString();
    saveActiveToLocalStorage(c);
    if (typeof window.DB?.saveCircuit === "function") {
      try { window.DB.saveCircuit(c); } catch (e) { console.warn(e); }
    }
  }

  // O circuito vazio da abertura só é gravado depois de receber alguma coisa
  function isUntouched(c) {
    if (c.circuit_id !== state.blankId) return false;
    if (!c.schematic?.components?.length && !c.schematic?.wires?.length && c.title === "Novo Circuito") return true;
    state.blankId = null;
    return false;
  }

  async function loadCircuits() {
    const open = activeCircuit();
    let list = [];
    if (typeof window.DB?.getAllCircuits === "function") {
      try {
        const dbList = await window.DB.getAllCircuits();
        list = Array.isArray(dbList) ? dbList : [];
      } catch (e) {
        console.warn("SPICE Studio: falha ao carregar circuitos:", e);
      }
    }
    if (typeof projectRecords === "function") list = await projectRecords(list, (c) => window.DB.saveCircuit(c));
    state.circuits = list.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));

    // Recupera espelho síncrono do localStorage caso tenha edição mais recente que o IndexedDB
    let cached = readActiveFromLocalStorage();
    if (cached && (!cached.paper_ref || cached.paper_ref === "global") && typeof legacyProjectRef === "function" && legacyProjectRef()) {
      cached.paper_ref = legacyProjectRef();
      try { await window.DB?.saveCircuit(cached); } catch (e) { console.warn(e); }
      if (cached.paper_ref === currentPaperRef() && !state.circuits.some(c => c.circuit_id === cached.circuit_id)) state.circuits.unshift(cached);
    }
    if (cached && cached.paper_ref !== currentPaperRef()) cached = null;
    if (cached) {
      const idx = state.circuits.findIndex(c => c.circuit_id === cached.circuit_id);
      if (idx === -1) {
        state.circuits.unshift(cached);
      } else if (String(cached.updated_at || "") >= String(state.circuits[idx].updated_at || "")) {
        state.circuits[idx] = { ...state.circuits[idx], ...cached };
      }
    }

    // Circuito pedido pela Lousa antes de o SPICE Studio estar carregado
    const asked = window.__pendingSpiceCircuitId;
    delete window.__pendingSpiceCircuitId;
    if (asked && state.circuits.some(c => c.circuit_id === asked)) state.activeCircuitId = asked;
    // O que já está aberto nesta sessão continua aberto; ao recarregar, volta o último em que a pessoa trabalhou.
    // O espelho do localStorage é regravado a cada mudança e ao sair, então é ele que diz qual foi
    if (state.circuits.some(c => c.circuit_id === state.activeCircuitId)) return;
    if (open && open.paper_ref === currentPaperRef()) return state.circuits.unshift(open);
    const lastId = readPrefs().lastCircuitId;
    const last = cached || state.circuits.find(c => c.circuit_id === lastId) || state.circuits[0];
    if (last) {
      state.activeCircuitId = last.circuit_id;
      return;
    }
    // Nenhum circuito ainda: começa vazio
    const blank = makeCircuitRecord("Novo Circuito", "");
    blank.schematic = { components: [], wires: [] };
    state.circuits.unshift(blank);
    state.activeCircuitId = state.blankId = blank.circuit_id;
  }

  function activeCircuit() {
    return state.circuits.find(c => c.circuit_id === state.activeCircuitId) || null;
  }

  function scheduleSaveCircuit() {
    const cNow = activeCircuit();
    if (cNow) {
      if (editor) cNow.netlist = editor.getValue();
      if (schematic) cNow.schematic = schematic.getData();
      if (isUntouched(cNow)) return;
      cNow.updated_at = new Date().toISOString();
      saveActiveToLocalStorage(cNow);
    }
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
      const c = activeCircuit();
      if (!c || typeof window.DB?.saveCircuit !== "function") return;
      if (editor) c.netlist = editor.getValue();
      if (schematic) c.schematic = schematic.getData();
      c.updated_at = new Date().toISOString();
      saveActiveToLocalStorage(c);
      try { await window.DB.saveCircuit(c); } catch (e) { console.warn(e); }
    }, 350);
  }

  function renderCircuitSelect() {
    const sel = document.getElementById("spice-circuit-sel");
    if (!sel) return;
    sel.innerHTML = state.circuits.map(c =>
      `<option value="${escapeHtml(c.circuit_id)}" ${c.circuit_id === state.activeCircuitId ? "selected" : ""}>${escapeHtml(c.title || c.circuit_id)}</option>`
    ).join("");
  }

  /* ---------------- Simulação ---------------- */
  function setEngineStatus(text, tone) {
    const el = document.getElementById("spice-engine-status");
    if (!el) return;
    el.textContent = text;
    el.dataset.tone = tone || "idle";
  }

  function setRunningUI(running) {
    state.running = running;
    const runBtn = document.getElementById("spice-run-btn");
    const stopBtn = document.getElementById("spice-stop-btn");
    if (runBtn) runBtn.classList.toggle("hidden", running);
    if (stopBtn) stopBtn.classList.toggle("hidden", !running);
  }

  function renderStatusErrors(errs) {
    const statusErrs = document.getElementById("spice-status-errors");
    if (!statusErrs) return;
    const list = Array.isArray(errs) ? errs : [];
    if (!list.length) {
      statusErrs.classList.add("hidden");
      statusErrs.classList.remove("is-long");
      statusErrs.innerHTML = "";
      return;
    }
    const totalLen = list.reduce((sum, e) => sum + String(e.message || "").length + String(e.hint || "").length, 0);
    statusErrs.classList.remove("hidden");
    statusErrs.classList.toggle("is-long", totalLen > 110);
    statusErrs.innerHTML = list.map((e, i) => `
      <span class="spice-status-err-item">
        ${i > 0 ? '<span class="spice-status-err-sep">•</span>' : ""}
        <strong>${escapeHtml(e.message)}</strong>
        ${e.hint ? `<span class="spice-status-err-hint">— ${escapeHtml(e.hint)}</span>` : ""}
        ${e.action && e.action.type === "apply-preset"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label)}</button>`
          : ""}
        ${e.action && e.action.type === "use-live"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label)}</button>`
          : ""}
        ${e.action && e.action.type === "open-models"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label || "Abrir Modelos")}</button>`
          : ""}
      </span>`).join("");
    statusErrs.querySelectorAll(".spice-err-action").forEach(btn => {
      btn.onclick = () => {
        const err = list[parseInt(btn.dataset.errIdx, 10)];
        if (err?.action?.type === "open-models") setModelsOpen(true);
        else if (err?.action?.type === "use-live") { schematic?.useLive(); startLive(); }
        else if (err?.action?.preset && editor) editor.applyPreset(err.action.preset);
      };
    });
  }

  function renderLogAndOp(result) {
    const errsBox = document.getElementById("spice-errors-box");
    const opBox = document.getElementById("spice-op-box");
    const logBox = document.getElementById("spice-log-box");

    // Erros exibidos apenas na statusbar inferior (com scroll lateral)
    const errs = result?.errors || [];
    renderStatusErrors(errs);
    if (errsBox) {
      errsBox.classList.add("hidden");
      errsBox.innerHTML = "";
    }
    if (!opBox || !logBox) return;

    // Tabela .op
    const opPlot = (result?.plots || []).find(p => p.kind === "op" && p.opValues);
    if (opPlot) {
      const entries = Object.entries(opPlot.opValues);
      opBox.classList.remove("hidden");
      opBox.innerHTML = `
        <div class="spice-op-head">
          <strong>Ponto de Operação (.op)</strong>
          <input type="text" class="spice-inp spice-op-filter" id="spice-op-filter" placeholder="Filtrar nó/ramo...">
        </div>
        <table class="spice-op-table">
          <thead><tr><th>Nó / Ramo</th><th>Valor SI</th><th>Valor Exato</th></tr></thead>
          <tbody id="spice-op-tbody"></tbody>
        </table>`;
      const tbody = document.getElementById("spice-op-tbody");
      const filterInp = document.getElementById("spice-op-filter");
      const drawRows = (q) => {
        const needle = String(q || "").trim().toLowerCase();
        tbody.innerHTML = entries
          .filter(([k]) => !needle || k.toLowerCase().includes(needle))
          .map(([k, v]) => {
            const unit = k.startsWith("i(") || k.includes("#branch") ? "A" : "V";
            const si = window.SpiceUtils ? window.SpiceUtils.formatSI(v, unit, 4) : `${v} ${unit}`;
            return `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(si)}</td><td>${escapeHtml(String(v))}</td></tr>`;
          }).join("");
      };
      drawRows("");
      filterInp.oninput = () => drawRows(filterInp.value);
    } else {
      opBox.classList.add("hidden");
      opBox.innerHTML = "";
    }

    logBox.textContent = result?.log || "(sem log)";
  }

  /* ---------------- Fallback gracioso (Passo 5.4) ---------------- */
  const ENGINE_NAMES = { "bridge-ngspice": "ngspice nativo", "bridge-ltspice": "LTspice", "bridge-qspice": "QSPICE" };
  const ENGINE_MISSING_CODES = new Set(["ltspice_missing", "qspice_missing", "qux_missing", "ngspice_missing"]);

  function showFallbackBanner(message) {
    const box = document.getElementById("spice-fallback-banner");
    const msg = document.getElementById("spice-fallback-msg");
    if (!box || !msg) return;
    msg.textContent = message;
    box.classList.remove("hidden");
  }

  function hideFallbackBanner() {
    document.getElementById("spice-fallback-banner")?.classList.add("hidden");
  }

  function switchToWasm() {
    state.engineMode = "wasm";
    writePrefs({ engineMode: "wasm" });
    const sel = document.getElementById("spice-engine-sel");
    setSelect(sel, "wasm");
    hideFallbackBanner();
    setEngineStatus("Motor: WASM offline (ngspice)", "idle");
    if (typeof showToast === "function") showToast("Motor alternado para WASM offline (ngspice).", "info");
  }

  // Circuito/motor configurado para o Bridge, mas o Bridge está desligado ou sem a ferramenta → oferece o WASM.
  async function checkEngineAvailability() {
    const mode = state.engineMode;
    if (!String(mode).startsWith("bridge-") || !window.SpiceEngineAdapter) return;
    const name = ENGINE_NAMES[mode] || mode;
    try {
      const health = await window.SpiceEngineAdapter.pingBridge();
      if (state.engineMode !== mode) return; // usuário trocou nesse meio-tempo
      if (!health) {
        showFallbackBanner(`Bridge Local indisponível: ${name} não pode ser usado agora.`);
      } else {
        const tools = health.tools || {};
        const key = mode.replace("bridge-", "");
        if (!tools[key]) showFallbackBanner(`O Bridge Local está online, mas ${name} não está configurado nele.`);
      }
    } catch (e) {
      showFallbackBanner(`Não foi possível verificar o Bridge Local (${name}).`);
    }
  }

  function extractDirectiveLines(netlistText) {
    const out = [];
    const lines = String(netlistText || "").split(/\r?\n/);
    for (const raw of lines) {
      const t = raw.trim();
      if (/^\.(tran|ac|dc|op|options|param)\b/i.test(t)) out.push(t);
    }
    return out.length ? out : [".tran 10u 5m"];
  }

  function syncNetlistFromSchematic(opts = {}) {
    if (!schematic || !editor) return null;
    const c = activeCircuit();
    const data = schematic.getData();
    const comps = Array.isArray(data?.components) ? data.components : [];
    refreshArduino(data);
    if (!comps.length) {
      editor.setValue("");
      if (c) c.netlist = "";
      return { netlist: "", errors: [], warnings: [], erc: [] };
    }
    if (!window.SpiceNetlistGen) return null;
    const hasSimCtrl = comps.some(comp => comp.kind === "sim_control");
    const directives = hasSimCtrl
      ? []
      : (Array.isArray(opts.directives) && opts.directives.length
        ? opts.directives
        : extractDirectiveLines(c?.netlist || editor.getValue()));
    const res = window.SpiceNetlistGen.generate(data, {
      title: c?.title || "Esquemático PaperDash",
      directives,
      netHints: live?.nets // rodando, os nós ficam com os nomes que já tinham
    });
    editor.setValue(res.netlist);
    if (c) c.netlist = res.netlist;
    return res;
  }

  function makeEditorReadOnly() {
    const ta = document.querySelector("#spice-pane-netlist textarea");
    if (ta) {
      ta.readOnly = true;
      ta.title = "Somente leitura — gerado automaticamente a partir do esquemático";
    }
  }

  async function runSimulation(runOpts = {}) {
    if (!editor) return;
    const isSelection = !!(runOpts && runOpts.schematicData);
    if (live && !isSelection) return togglePauseLive();
    if (live) {
      if (typeof showToast === "function") showToast("Pare a simulação em tempo real para simular só a seleção.", "info");
      return;
    }
    if (state.running) return;
    if (!isSelection && liveControl()) return startLive();
    if (!isSelection && arduinoOf()) {
      setEngineStatus("O Arduino pede o tempo real", "err");
      return renderStatusErrors([{ message: "O Arduino só roda na análise Tempo real.", hint: "Nas outras, o circuito é calculado sem ele.", action: { type: "use-live", label: "Usar tempo real" } }]);
    }
    const circ = activeCircuit();
    let netlist = "";
    if (isSelection) {
      const selData = runOpts.schematicData;
      const comps = Array.isArray(selData?.components) ? selData.components : [];
      if (!comps.length) {
        const msg = "Seleção vazia: selecione componentes antes de simular.";
        setEngineStatus("Seleção vazia", "err");
        renderStatusErrors([{ message: msg }]);
        return;
      }
      if (!window.SpiceNetlistGen) {
        const msg = "Gerador de netlist indisponível.";
        setEngineStatus(msg, "err");
        renderStatusErrors([{ message: msg }]);
        return;
      }
      const directives = extractDirectiveLines(circ?.netlist || editor.getValue());
      const res = window.SpiceNetlistGen.generate(selData, {
        title: `${circ?.title || "Esquemático PaperDash"} (Seleção)`,
        directives
      });
      netlist = String(res.netlist || "").trim();
      editor.setValue(netlist);
    } else {
      syncNetlistFromSchematic();
      netlist = editor.getValue().trim();
    }
    if (!netlist) {
      const msg = isSelection
        ? "Seleção vazia: adicione componentes antes de simular."
        : "Esquemático vazio: adicione componentes antes de simular.";
      setEngineStatus(isSelection ? "Seleção vazia" : "Esquemático vazio", "err");
      renderStatusErrors([{ message: msg }]);
      return;
    }
    const sessionId = "sp_" + Date.now().toString(36);
    state.sessionId = sessionId;
    setRunningUI(true);
    setEngineStatus(isSelection ? "Simulando seleção..." : "Simulando...", "busy");
    renderStatusErrors([]);

    try {
      const prefSec = readPrefs().simTimeoutSec;
      const timeoutSec = Number.isFinite(Number(prefSec)) ? Math.max(0, Number(prefSec)) : 20;
      const timeoutMs = timeoutSec === 0 ? 0 : Math.max(1000, Math.round(timeoutSec * 1000));
      const simOptions = { timeoutMs };
      if (circ?.stepSweep) simOptions.stepSweep = circ.stepSweep;
      const data = isSelection ? runOpts.schematicData : schematic?.getData?.() || { components: [], wires: [] };
      // Só o ngspice entende o pedido das correntes; os outros motores já as entregam
      const ngspice = ["auto", "wasm", "bridge-ngspice"].includes(state.engineMode);
      const result = await window.SpiceEngineAdapter.run({
        sessionId,
        engine: state.engineMode,
        netlist: ngspice && window.SpiceProbe ? window.SpiceProbe.withCurrents(netlist, data.components) : netlist,
        options: simOptions,
        onProgress: (p) => { if (p?.detail) setEngineStatus(p.detail, "busy"); }
      });
      state.lastResult = result;
      if (state.simulated?.circuit !== circ?.circuit_id) waveforms?.clearProbes();
      state.simulated = { netlist, data: isSelection ? data : null, circuit: circ?.circuit_id };
      probeMap = null;
      renderLogAndOp(result);
      if (waveforms) waveforms.setResult(result, 0);

      if (result.ok) {
        const tag = isSelection ? "OK (seleção)" : "OK";
        setEngineStatus(`${tag} · ${result.engineUsed} · ${result.stats.totalPoints} pts · ${Math.round(result.stats.elapsedMs)} ms`, "ok");
      } else {
        if (String(state.engineMode).startsWith("bridge-") && result.errors.some(e => ENGINE_MISSING_CODES.has(e.code))) {
          showFallbackBanner(`${ENGINE_NAMES[state.engineMode] || "O motor escolhido"} não está disponível no Bridge Local.`);
        }
        setEngineStatus(isSelection ? `Erro na seleção (${result.errors.length})` : `Erro (${result.errors.length})`, "err");
      }
    } catch (err) {
      if (err?.cancelled && err?.reason !== "timeout") {
        setEngineStatus("Cancelado", "idle");
      } else {
        const msg = err?.message || "Falha ao simular";
        setEngineStatus(msg, "err");
        renderStatusErrors([{ message: msg }]);
        if (String(state.engineMode).startsWith("bridge-") && (err?.code === "BRIDGE_UNAVAILABLE" || err?.code === "BRIDGE_TOOL_MISSING")) {
          showFallbackBanner(err.message);
        }
      }
    } finally {
      state.sessionId = null;
      setRunningUI(false);
    }
  }

  /* ---------------- Tempo real ----------------
     O controle de simulação em "Tempo real" roda até pausar. O circuito pode mudar no meio: o motor continua do
     estado em que estava (js/modulos/spice/motor/spice-live.js) */
  // As listas do app têm um desenho próprio, que só percebe uma troca feita por código se for avisado
  function setSelect(sel, value) {
    if (!sel) return;
    sel.value = value;
    if (sel._pdTrigger && typeof refreshCustomSelect === "function") refreshCustomSelect(sel);
  }

  const LIVE_VALUES = { v: "Tensões", vi: "Tensões e correntes", off: "Sem valores" };
  const liveControl = (data = schematic?.getData?.()) => (data?.components || []).find(c => c.kind === "sim_control" && c.analysisType === "live");

  const arduinoOf = (data = schematic?.getData?.()) => (data?.components || []).find(c => window.SpiceSymbols.isBoard(c)) || null;

  // O que a pessoa ajusta numa peça (a distância do ultrassônico) muda sem recomeçar o circuito
  const partSets = (a) => Object.fromEntries((a?.parts || []).filter(p => p.set).map(p => [p.id, p.set]));
  const pinsKey = (a) => JSON.stringify(a, (k, v) => (k === "set" ? undefined : v));

  // O que vai para o motor, a partir do esquemático de agora
  function liveCircuit() {
    const res = syncNetlistFromSchematic(), data = schematic.getData(), control = liveControl(data);
    if (!res?.netlist || !control) return null;
    const from = {};
    if (live) {
      const known = new Set(Object.values(live.nets));
      for (const [pin, net] of Object.entries(res.pinNets)) if (net !== "0" && !known.has(net) && live.nets[pin] && live.nets[pin] !== "0") from[net] = live.nets[pin];
    }
    const uno = arduinoOf(data);
    return {
      res, data, control, uno,
      run: { ...(uno && res.arduino ? { arduino: { hex: uno.hex, ...res.arduino, fast: !!uno.fast, eeprom: uno.eeprom && window.ArduinoMemory.fromBase64(uno.eeprom) } } : {}), netlist: res.netlist, maxStep: Number(/^\.tran\s+(\S+)/im.exec(res.netlist)?.[1]) || 1e-3, uic: control.liveUic !== false, save: window.SpiceProbe.liveSaves(res.netlist, data.components, res.pinNets), from }
    };
  }

  let preparing = false;
  async function startLive() {
    if (!window.SpiceLive || !window.SpiceProbe || live || preparing) return;
    const board = arduinoOf();
    if (board && !window.ArduinoCode.ready(board)) { // código novo: compila antes
      preparing = true;
      const opened = state.activeCircuitId;
      setEngineStatus("Compilando o programa do Arduino...", "busy");
      let ok = false;
      try { ok = await arduinoCode?.compile(); } finally { preparing = false; }
      if (!ok) { setPanelOpen("arduinoCode", true); setEngineStatus("O programa do Arduino não compilou", "err"); }
      if (!ok || opened !== state.activeCircuitId || live) return;
    }
    const c = liveCircuit(), circuit = activeCircuit()?.circuit_id;
    if (!c) return;
    if (state.simulated?.circuit !== circuit) waveforms?.clearProbes();
    renderStatusErrors([]);
    const ctl = window.SpiceLive.create({ onFrame: onLiveFrame, onError: onLiveError, arduino: {
      onSerial: (bytes, at, baud) => arduinoCode?.serial(bytes, at, baud),
      onState: (s) => { if (state.arduinoOpen) arduinoCode?.setState(s); if (state.registersOpen) arduinoRegs?.setState(s); if (state.memoryOpen) arduinoMem?.setState(s); },
      onEeprom: (bytes) => { keepEeprom(bytes); arduinoMem?.setEeprom(bytes); },
      onBreak: (hit) => {
        if (!live) return;
        const uno = arduinoOf();
        live.why = window.ArduinoBreaks.why((uno?.breaks || []).find(b => b.id === hit.id), hit, uno?.symbols);
        arduinoMem?.stops(hit);
        paintLive(ctl.status(), true);
      },
      onChip: showChipState,
      onParts: (parts) => { if (live) schematic?.setDisplays(parts); },
      onPause: (paused) => { if (!live) return; live.paused = paused; if (!paused) resumedArduino(); paintLive(ctl.status(), true); syncLiveUI(); }
    } });
    live = { arduino: !!c.run.arduino, board: c.res.arduino?.board, pins: pinsKey(c.res.arduino), sets: partSets(c.res.arduino), hex: c.uno?.hex, hot: "", ctl, circuit, nets: c.res.pinNets, netlist: c.res.netlist, shell: document.getElementById("spice-studio-shell"), painted: 0, lit: 0, paused: false, timer: null };
    state.running = true;
    state.simulated = { netlist: editor.getValue().trim(), data: null, circuit, nets: c.res.pinNets };
    state.lastResult = { ok: true, engineUsed: "ngspice (tempo real)", plots: [ctl.plot()], log: "Simulação em tempo real.", errors: [], warnings: [], stats: { totalPoints: 0, elapsedMs: 0 } };
    probeMap = null;
    renderLogAndOp(state.lastResult);
    refreshLiveAnchors(c.data);
    syncLiveUI();
    ctl.setSpeed(Number(c.control.liveSpeed) || 1);
    if (live.arduino) {
      arduinoCode?.clearSerial();
      arduinoRegs?.clear();
      arduinoMem?.clear();
      syncLook();
      sendBreaks();
      sendRegWatch();
    }
    setEngineStatus("Abrindo o motor do tempo real...", "busy");
    ctl.start(c.run);
  }

  function stopLive(message = "Tempo real parado") {
    if (!live) return;
    const { ctl, timer } = live;
    clearTimeout(timer);
    waveforms?.setLive(state.lastResult.plots[0], { ...ctl.status(), running: false }); // a última tela fica, para medir
    ctl.stop();
    live = null;
    state.running = false;
    schematic?.setLiveValues([]);
    schematic?.setLamps([]);
    schematic?.setDisplays([]);
    syncLiveUI();
    if (message) setEngineStatus(message, "idle");
  }

  function togglePauseLive() {
    if (!live) return;
    live.paused = !live.paused;
    if (live.paused) live.ctl.pause(); else { live.ctl.resume(); resumedArduino(); }
    if (live.paused && (state.registersOpen || state.memoryOpen || state.arduinoOpen) && live.arduino) live.ctl.order({ act: "look" });
    paintLive(live.ctl.status(), true);
    syncLiveUI();
  }

  function onLiveFrame(status) {
    if (!live) return;
    // Outro circuito aberto, ou o módulo fechado
    if (!live.shell?.isConnected || live.circuit !== state.activeCircuitId) return stopLive("");
    paintLive(status);
  }

  function onLiveError(err) {
    if (!live) return;
    stopLive("");
    const log = String(err.log || err.message || ""), found = window.SpiceNetlistEditor?.translateSpiceErrors?.(log) || [];
    const errors = found.length ? found : [{ message: err.message || "O tempo real parou.", hint: "" }];
    renderLogAndOp({ log: log || err.message, errors, plots: [] });
    setEngineStatus("Tempo real parou por um erro", "err");
  }

  // O gráfico acompanha cada quadro; os números, 8 vezes por segundo, para dar tempo de ler
  function paintLive(status, force = false) {
    const plot = live.ctl.plot();
    state.lastResult.plots[0] = plot;
    state.lastResult.stats.totalPoints = plot.numPoints;
    if (state.waveformsOpen) waveforms?.setLive(plot, { span: status.span, running: !live.paused });
    const now = performance.now();
    if (live.lamps.length && (force || now - live.lit >= 60)) {
      live.lit = now;
      const recent = live.ctl.recent(0.08 * Math.min(status.speed, status.rate || status.speed)); // 80 ms de relógio
      schematic.setLamps(live.lamps.map(l => ({ id: l.id, part: l.part, level: l.level(recent) })));
    }
    if (!force && now - live.painted < 125) return;
    live.painted = now;
    const fmt = (v, unit) => window.SpiceUtils.formatSI(Math.abs(v) < 1e-12 ? 0 : v, unit, 3), tail = live.ctl.plot(3);
    schematic.setLiveValues(live.anchors.map(a => {
      const w = a.compute(tail), v = w?.re[w.re.length - 1];
      if (!Number.isFinite(v)) return { ...a, text: "" };
      if (!a.arrows) return { ...a, text: fmt(v, a.unit) };
      // A seta diz o sentido, então o número vai sem sinal; abaixo de 1 nA é só ruído do cálculo
      return { ...a, text: Math.abs(v) < 1e-9 ? "0 A" : `${a.arrows[v > 0 ? 0 : 1]} ${fmt(Math.abs(v), "A")}` };
    }));
    const bar = document.getElementById("spice-live-bar");
    if (!bar) return;
    bar.querySelector("[data-live-time]").textContent = `${status.time < 1 ? fmt(status.time, "s") : `${status.time.toFixed(1)} s`}`;
    pruneRegWatch();
    const slow = bar.querySelector("[data-live-rate]");
    slow.hidden = live.paused || !status.behind;
    if (!slow.hidden) slow.textContent = `alcança 1 s = ${window.SpiceUtils.formatSI(status.rate, "s", 2)}`;
    setEngineStatus(live.paused ? (live.why ? `Parou: ${live.why}` : "Tempo real pausado") : "Tempo real · ngspice offline", live.paused ? "idle" : "ok");
    const stop = bar.querySelector("[data-live-stop]");
    stop.hidden = !(live.paused && live.why);
    stop.textContent = stop.title = live.why || "";
  }

  function refreshLiveAnchors(data) {
    const mode = readPrefs().liveValues || "v", probes = window.SpiceProbe.create(data, live.nets);
    live.anchors = mode === "off" ? [] : probes.anchors(mode === "vi");
    live.lamps = probes.lamps();
    if (!live.lamps.length) schematic.setLamps([]);
  }

  // O esquemático mudou com a simulação andando
  function updateLive() {
    if (!live) return;
    if (live.circuit !== state.activeCircuitId) { stopLive(""); syncNetlistFromSchematic(); return; }
    const c = liveCircuit();
    if (!c) return stopLive();
    if (live.arduino !== !!c.run.arduino || live.board !== c.res.arduino?.board) { stopLive(""); return startLive(); } // o Arduino entrou ou saiu: é outro motor
    const pins = pinsKey(c.res.arduino), changed = c.res.netlist !== live.netlist || pins !== live.pins;
    live.pins = pins;
    live.nets = c.res.pinNets;
    live.netlist = c.res.netlist;
    state.simulated.netlist = editor.getValue().trim();
    probeMap = null;
    refreshLiveAnchors(c.data);
    const speed = Number(c.control.liveSpeed) || 1;
    if (speed !== live.ctl.status().speed) live.ctl.setSpeed(speed);
    syncLiveUI();
    if (c.res.errors.length) renderStatusErrors(c.res.errors.map(e => ({ message: e.message }))); else renderStatusErrors([]);
    if (changed) live.ctl.update(c.run);
    const sets = partSets(c.res.arduino);
    for (const [part, set] of Object.entries(sets)) if (!changed && JSON.stringify(set) !== JSON.stringify(live.sets[part])) live.ctl.order({ act: "part", part, set });
    live.sets = sets;
    if (live.paused) paintLive(live.ctl.status(), true);
  }

  // A pessoa mexeu numa peça que está no emulador: vai direto, sem esperar a netlist. Verdadeiro se ela está lá
  function touchPart(comp) {
    if (!live?.sets?.[comp.id]) return false;
    const set = window.SpiceSymbols.partSet(comp);
    if (JSON.stringify(set) !== JSON.stringify(live.sets[comp.id])) { live.sets[comp.id] = set; live.ctl.order({ act: "part", part: comp.id, set }); }
    return true;
  }

  function syncLiveUI() {
    const run = document.getElementById("spice-run-btn"), stop = document.getElementById("spice-stop-btn"), bar = document.getElementById("spice-live-bar");
    const label = !live ? "Simular (Ctrl+Enter)" : live.paused ? "Continuar" : "Pausar";
    if (run) {
      run.innerHTML = topIcon(live && !live.paused ? "pause" : "play");
      run.title = label;
      run.setAttribute("aria-label", label);
      run.classList.remove("hidden");
    }
    stop?.classList.toggle("hidden", !live);
    if (!bar) return;
    bar.classList.toggle("hidden", !live);
    arduinoRegs?.refresh();
    if (!live?.paused) arduinoCode?.setState(null);
    if (state.memoryOpen) arduinoMem?.refresh();
    if (!live) return;
    const mode = bar.querySelector("[data-live-mode]"), fast = !!arduinoOf()?.fast;
    mode.hidden = !live.arduino;
    bar.querySelector("[data-live-reset]").hidden = !live.held;
    mode.textContent = fast ? "Rápido" : "Preciso";
    bar.dataset.paused = String(live.paused);
    setSelect(bar.querySelector("[data-live-speed]"), String(Number(liveControl()?.liveSpeed) || 1));
    bar.querySelector("[data-live-values]").textContent = LIVE_VALUES[readPrefs().liveValues || "v"];
  }

  function bindLiveBar() {
    const bar = document.getElementById("spice-live-bar");
    if (!bar) return;
    bar.querySelector("[data-live-speed]").onchange = (e) => { const c = liveControl(); if (c) schematic.setSimControl(c.id, { liveSpeed: Number(e.target.value) }); };
    bar.querySelector("[data-live-mode]").onclick = () => {
      const fast = !arduinoOf()?.fast;
      setArduino({ fast: fast || undefined });
      live?.ctl.order({ act: "mode", fast });
      syncLiveUI();
    };
    bar.querySelector("[data-live-values]").onclick = () => {
      const order = Object.keys(LIVE_VALUES), at = order.indexOf(readPrefs().liveValues || "v");
      writePrefs({ liveValues: order[(at + 1) % order.length] });
      if (!live) return;
      refreshLiveAnchors(schematic.getData());
      paintLive(live.ctl.status(), true);
      syncLiveUI();
    };
  }

  /* ---------------- Arduino ----------------
     O programa mora no componente do esquemático; as janelas estão em js/modulos/spice/arduino */
  function setArduino(patch) {
    const old = patch.hex && arduinoOf();
    if (old?.breaks && patch.hex !== old.hex) { // outro programa: as paradas seguem os nomes
      const { breaks, lost } = window.ArduinoBreaks.remap(old.breaks, patch.symbols);
      patch = { ...patch, breaks };
      if (lost) showToast(`O programa mudou: ${lost === 1 ? "uma parada foi desligada" : `${lost} paradas foram desligadas`}. Veja em Memória, Paradas.`, "info");
    }
    if (!schematic?.setArduino(patch)) return;
    scheduleSaveCircuit();
    if (patch.hex && live?.arduino && patch.hex !== live.hex) { live.hex = patch.hex; bootArduino(patch.hex); } // compilado com tudo rodando
    if (patch.hex) breaksChanged();
  }
  /* As linhas do código vão junto: uma parada em linha sem código vale na próxima que tiver. Se o código mudou e ainda não foi
     compilado, a linha é a do texto que está rodando (live.source) */
  function sendBreaks() {
    if (!live?.arduino) return;
    const uno = arduinoOf(), src = uno?.symbols?.src, D = window.ArduinoDwarf;
    if (live.linesOf !== uno?.hex) { live.linesOf = uno?.hex; live.source = window.ArduinoCode.ready(uno) ? uno.code : null; live.ctl.order({ act: "lines", lines: src ? D.tables(src, window.AvrChips.ofPart(uno).flash / 2) : null }); }
    const list = (uno?.breaks || []).filter(b => b.on).map(b => (b.type === "line" ? { ...b, line: D.lineWithCode(src, live.source == null || live.source === uno.code ? b.line : window.ArduinoBreaks.shift([b], uno.code, live.source)[0].line) } : b)).filter(b => b.type !== "line" || b.line);
    const key = JSON.stringify(list);
    if (key !== live.sentBreaks) { live.sentBreaks = key; live.ctl.order({ act: "breaks", list }); }
  }
  function breaksChanged() { sendBreaks(); arduinoMem?.stops(); arduinoCode?.repaint(); }
  function resumedArduino() { live.why = ""; arduinoRegs?.resumed(); arduinoMem?.stops(null); arduinoCode?.setState(null); }
  function bootArduino(hex) {
    if (!live?.arduino) return;
    live.why = "";
    arduinoCode?.clearSerial();
    live.ctl.order({ act: "boot", hex });
  }
  // Rodar, da janela de código: compila se preciso, passa para o tempo real e começa, ou reinicia o que já está rodando
  async function runArduino() {
    arduinoCode?.flush();
    if (!arduinoOf()) return;
    if (live) {
      const old = live.hex;
      if (!window.ArduinoCode.ready(arduinoOf()) && !await arduinoCode.compile()) return;
      if (arduinoOf()?.hex === old) bootArduino(); // um .hex novo já reiniciou ao ser guardado
      if (live?.paused) togglePauseLive();
      return;
    }
    if (!liveControl()) { schematic.useLive(); if (typeof showToast === "function") showToast("A análise passou para Tempo real, a única em que o Arduino roda.", "info"); }
    startLive();
  }

  // Os botões do Arduino só aparecem com um no esquemático
  let arduinoCircuit = null;
  function refreshArduino(data) {
    const uno = arduinoOf(data);
    document.querySelectorAll('[data-spice-rtoggle="arduinoCode"], [data-spice-rtoggle="registers"], [data-spice-rtoggle="memory"]').forEach(b => b.classList.toggle("hidden", !uno));
    if (uno) document.querySelectorAll("[data-board]").forEach(b => { b.textContent = window.SpiceSymbols.getSymbol(uno.kind).prefix; });
    if (!uno) for (const name of ["arduinoCode", "registers", "memory"]) if (state[PANEL_WINS[name].open]) setPanelOpen(name, false);
    if (arduinoCircuit !== state.activeCircuitId) { arduinoCircuit = state.activeCircuitId; arduinoCode?.clearSerial(); arduinoRegs?.clear(); }
    arduinoCode?.sync();
    if (uno) { arduinoRegs?.sync(); arduinoMem?.sync(); arduinoMem?.stops(); }
  }

  // O Worker só manda o estado do chip, e só anota os acessos à memória, para as janelas abertas
  function syncLook() {
    if (!live?.arduino) return;
    if (live.tracking !== state.memoryOpen) { live.tracking = state.memoryOpen; live.ctl.order({ act: "track", on: state.memoryOpen }); }
    live.ctl.look(state.registersOpen || state.memoryOpen || state.arduinoOpen);
  }

  // A EEPROM fica guardada com o circuito, como na placa desligada. Vazia, não ocupa lugar
  function keepEeprom(bytes) { setArduino({ eeprom: bytes.some(b => b !== 0xff) ? window.ArduinoMemory.toBase64(bytes) : undefined }); }

  // O que o chip de verdade não perdoaria, e o RESET apertado
  function showChipState({ hot, held, clash }) {
    if (live && live.held !== held) { live.held = held; const bar = document.querySelector("#spice-live-bar [data-live-reset]"); if (bar) bar.hidden = !held; }
    const text = clash ? "AREF" : hot.map(([p, a]) => `${p.toUpperCase().replace(/^D/, "Pino ")}: ${window.SpiceUtils.formatSI(Math.abs(a), "A", 2)}`).join(" · ");
    if (!live || (!text && !live.hot) || (text && live.hot && performance.now() - live.hotAt < 1000)) return;
    live.hot = text; live.hotAt = performance.now();
    renderStatusErrors(clash ? [{ message: "Tensão no AREF com o programa usando a referência de 5 V ou de 1,1 V.", hint: "Na placa de verdade, isso pode queimar o chip. Chame analogReference(EXTERNAL) antes do primeiro analogRead." }] : text ? [{ message: `Corrente demais no Arduino. ${text}.`, hint: "Um pino aguenta 40 mA: na placa de verdade, ele queimaria. Ponha um resistor." }] : []);
  }

  // Registradores nas Formas de onda: o Worker anota cada mudança deles
  const sendRegWatch = () => { if (live?.arduino) live.ctl.order({ act: "watch", list: regWatch.map(({ key, addr, wide, bit, size, kind }) => ({ name: key, addr, wide, bit, size, kind })) }); };
  function pruneRegWatch() {
    const kept = regWatch.filter(r => waveforms?.hasProbe(r.key));
    if (kept.length === regWatch.length) return;
    regWatch = kept;
    sendRegWatch();
  }
  function toggleRegWave(curve) {
    if (!live?.arduino) return showToast("Rode a simulação para acompanhar isso no gráfico.", "info");
    if (!state.waveformsOpen) setPanelOpen("waveforms", true);
    const on = waveforms.toggleProbe({ key: curve.key, label: curve.label, unit: "", compute: (plot) => ({ re: plot.traces[curve.key]?.data || new Float64Array(plot.xData.length).fill(NaN), im: null }) });
    regWatch = regWatch.filter(r => r.key !== curve.key);
    if (on) regWatch.push(curve);
    sendRegWatch();
    showToast(on ? `${curve.label} está nas Formas de onda.` : `${curve.label} saiu das Formas de onda.`, "info");
  }

  function mountArduino() {
    const toast = (text, tone) => { if (typeof showToast === "function") showToast(text, tone); };
    const base = { circuit: () => state.activeCircuitId, get: () => arduinoOf(), set: setArduino, run: runArduino, toast, breaks: window.ArduinoBreaks?.store({ get: () => arduinoOf(), set: setArduino }, breaksChanged), reset: () => (live?.arduino ? bootArduino() : runArduino()) };
    arduinoCode = window.ArduinoCode?.mount(document.getElementById("spice-pane-arduino"), {
      ...base,
      bridge: () => String(readPrefs().bridgeUrl || "http://127.0.0.1:8765").replace(/\/+$/, ""),
      send(text) {
        if (!live?.arduino) { toast("Rode a simulação para enviar.", "info"); return false; }
        live.ctl.order({ act: "type", text });
        return true;
      },
      live: () => (live?.arduino ? { paused: live.paused } : null),
      pause: togglePauseLive,
      line(kind) { if (!live?.arduino) return; if (!live.paused) togglePauseLive(); live.why = ""; live.ctl.order({ act: "line", kind }); }
    });
    arduinoRegs = window.ArduinoRegisters?.mount(document.getElementById("spice-pane-registers"), {
      ...base,
      live: () => (live?.arduino ? { paused: live.paused } : null),
      pause: togglePauseLive,
      order(order, still) { if (!live?.arduino) return; if (still && !live.paused) togglePauseLive(); live.ctl.order(order); },
      wave: toggleRegWave
    });
    arduinoMem = window.ArduinoMemory?.mount(document.getElementById("spice-pane-memory"), {
      ...base,
      live: () => (live?.arduino ? { paused: live.paused } : null),
      order(order) { if (live?.arduino) live.ctl.order(order); },
      wave: toggleRegWave,
      setEeprom: keepEeprom
    });
  }

  function onArduinoMenu(what) {
    if (what === "memory") return setPanelOpen("memory", true);
    if (what === "reset") return live?.arduino ? bootArduino() : runArduino();
    setPanelOpen(what === "registers" ? "registers" : "arduinoCode", true);
    if (what === "serial") arduinoCode?.showSerial();
  }

  function stopSimulation() {
    if (live) return stopLive();
    if (window.SpiceEngineAdapter?.cancel) {
      window.SpiceEngineAdapter.cancel(state.sessionId);
    }
    setRunningUI(false);
    setEngineStatus("Cancelado", "idle");
  }

  /* ---------------- Janelas flutuantes (Netlist & Exemplos) ---------------- */
  function bringFloatToFront(win) {
    if (!win) return;
    floatZ += 1;
    win.style.zIndex = String(floatZ);
  }

  const setNetlistOpen = (open) => setPanelOpen("netlistText", open);
  const setExamplesOpen = (open) => setManagerOpen("examples", open, () => examplesExplorer?.render?.());
  const setModelsOpen = (open) => setManagerOpen("models", open, () => modelsExplorer?.render?.());

  // Os gerenciadores (arquivos e modelos) também saem do botão deles e voltam para ele
  function setManagerOpen(name, open, render) {
    const key = `${name}Open`, was = state[key], win = document.getElementById(`spice-${name}-win`), btn = document.getElementById(`spice-${name}-btn`);
    state[key] = !!open;
    if (win && open) {
      win.classList.remove("hidden");
      bringFloatToFront(win);
      render();
    }
    if (win && was !== !!open) flyPanel(win, [btn], !open);
    else if (win && !open) win.classList.add("hidden");
    if (btn) {
      btn.dataset.active = state[key];
      btn.setAttribute("aria-pressed", String(state[key]));
    }
  }

  function syncTitleInput(title) {
    const inp = document.getElementById("spice-sim-title-inp");
    if (inp && document.activeElement !== inp) {
      inp.value = String(title || "Novo Circuito");
    }
  }

  function getCurrentSimTitle(fallback = "Novo Circuito") {
    const inp = document.getElementById("spice-sim-title-inp");
    const val = String(inp?.value || activeCircuit()?.title || fallback).trim();
    return val || fallback;
  }

  function bindFloatingWindowDrag(winId, headId, closeId, onClose) {
    const win = document.getElementById(winId);
    const head = document.getElementById(headId);
    const closeBtn = document.getElementById(closeId);
    if (!win || !head) return;
    win.addEventListener("pointerdown", () => bringFloatToFront(win));
    if (closeBtn) closeBtn.onclick = () => onClose();
    head.onpointerdown = (e) => {
      if (e.target.closest("button")) return;
      e.preventDefault();
      bringFloatToFront(win);
      const rect = win.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      head.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        const maxX = Math.max(0, window.innerWidth - 80);
        const maxY = Math.max(0, window.innerHeight - 40);
        const left = Math.min(maxX, Math.max(0, ev.clientX - offsetX));
        const top = Math.min(maxY, Math.max(0, ev.clientY - offsetY));
        win.style.left = left + "px";
        win.style.top = top + "px";
      };
      const onUp = () => {
        head.removeEventListener("pointermove", onMove);
        head.removeEventListener("pointerup", onUp);
      };
      head.addEventListener("pointermove", onMove);
      head.addEventListener("pointerup", onUp);
    };
  }

  /* ---------------- Navegação interna de abas ---------------- */
  function setLeftTab(tab) {
    if (tab === "netlist") {
      setNetlistOpen(!state.netlistOpen);
      return;
    }
    state.leftTab = "schematic";
  }

  function generateFromSchematic() {
    const res = syncNetlistFromSchematic();
    if (!res) return;
    scheduleSaveCircuit();
    if (!res.netlist) {
      setEngineStatus("Esquemático vazio", "idle");
      renderStatusErrors([]);
    } else if (res.errors.length || res.warnings.length) {
      setEngineStatus(`ERC: ${res.errors.length} erro(s), ${res.warnings.length} aviso(s)`, res.errors.length ? "err" : "busy");
      const msg = res.erc.map(e => `[${e.severity.toUpperCase()}] ${e.message}`).join("\n");
      renderLogAndOp({ log: msg, errors: res.errors.map(e => ({ code: e.code, message: e.message, hint: "" })), plots: [] });
    } else {
      setEngineStatus("Netlist gerada do esquemático", "ok");
      renderStatusErrors([]);
    }
    setNetlistOpen(true);
  }

  function syncRightToggleButtons() {
    document.querySelectorAll("[data-spice-rtoggle]").forEach(b => {
      const active = state[PANEL_WINS[b.dataset.spiceRtoggle].open];
      b.dataset.active = active;
      b.setAttribute("aria-pressed", String(active));
    });
    const netlist = document.getElementById("spice-netlist-toggle-btn");
    if (netlist) {
      netlist.dataset.active = state.netlistOpen;
      netlist.setAttribute("aria-pressed", String(state.netlistOpen));
    }
  }

  // Clicar no esquemático põe a curva no gráfico. Se o circuito mudou depois da simulação, os nós podem ser outros:
  // aí só volta a valer depois de simular de novo
  const schematicProbe = {
    active() {
      const plot = state.lastResult?.plots?.[0];
      return !!(state.waveformsOpen && waveforms && window.SpiceProbe && plot && plot.kind !== "op" && plot.xData?.length && state.simulated?.netlist === editor?.getValue?.().trim());
    },
    describe(target, mode, point) {
      probeMap ||= window.SpiceProbe.create(state.simulated.data || schematic.getData(), state.simulated.nets);
      const found = probeMap.describe(target, mode, point);
      if (!found || found.reason) return found;
      if (!found.compute(state.lastResult.plots[0])) return { reason: mode === "p" && state.lastResult.plots[0].isComplex ? "Potência só na análise no tempo" : `O motor não entregou esta ${{ v: "tensão", i: "corrente", p: "potência" }[mode]}` };
      return { ...found, on: waveforms.hasProbe(found.key) };
    },
    toggle(found) {
      waveforms.toggleProbe({ key: found.key, label: found.label, unit: found.unit, compute: found.compute });
    }
  };

  /* ---------------- Formas de onda, Log e Netlist: janelas soltas que saem do botão e voltam para ele ---------------- */
  // Posição e tamanho ficam guardados, cada uma na sua preferência
  const PANEL_WINS = {
    waveforms: { id: "spice-wf-win", open: "waveformsOpen", pref: "waveformsWin", w: 760, h: 460, right: true },
    log: { id: "spice-log-win", open: "logOpen", pref: "logWin", w: 520, h: 400, right: false },
    netlistText: { id: "spice-netlist-win", open: "netlistOpen", pref: "netlistWin", w: 560, h: 420, right: false },
    arduinoCode: { id: "spice-arduino-win", open: "arduinoOpen", pref: "arduinoWin", w: 620, h: 560, right: false },
    registers: { id: "spice-registers-win", open: "registersOpen", pref: "registersWin", w: 640, h: 540, right: true },
    memory: { id: "spice-memory-win", open: "memoryOpen", pref: "memoryWin", w: 680, h: 540, right: true }
  };

  function setPanelOpen(name, open, animate = true) {
    const panel = PANEL_WINS[name], was = state[panel.open];
    state[panel.open] = !!open;
    const win = document.getElementById(panel.id);
    if (win && open) {
      if (window.innerWidth < 1024) Object.keys(PANEL_WINS).forEach(other => { if (other !== name && state[PANEL_WINS[other].open]) setPanelOpen(other, false); });
      const reopening = win.classList.contains("hidden");
      win.classList.remove("hidden");
      if (reopening) placePanelWindow(win, panel);
      bringFloatToFront(win);
      if (name === "registers" || name === "memory" || name === "arduinoCode") syncLook();
      if (name === "memory") arduinoMem?.sync();
      if (name === "memory") arduinoMem?.resize();
      if (name === "waveforms") {
        waveforms?.resize();
        if (live) paintLive(live.ctl.status(), true);
      }
    }
    if ((name === "registers" || name === "memory" || name === "arduinoCode") && !open) syncLook();
    if (win && animate && was !== !!open) flyPanel(win, panelButtons(name), !open);
    else if (win && !open) win.classList.add("hidden");
    document.querySelector(`[data-spice-mtab="${name}"]`)?.classList.toggle("is-active", state[panel.open]);
    syncRightToggleButtons();
  }

  // Os botões de uma janela. No celular, os do canto do esquemático dão lugar às abas de baixo
  const panelButtons = (name) => (name === "netlistText" ? [document.getElementById("spice-netlist-toggle-btn")] : [...document.querySelectorAll(`[data-spice-rtoggle="${name}"], [data-spice-mtab="${name}"]`)]);

  // A janela cresce a partir do botão ou encolhe até ele. No meio do caminho, parte de onde estiver
  function flyPanel(win, buttons, closing) {
    const running = win._fly?.some(a => a.playState !== "finished");
    const now = running ? (({ transform, opacity }) => ({ transform, opacity }))(getComputedStyle(win)) : null;
    win._fly?.forEach(a => a.cancel());
    win._fly = null;
    win.style.pointerEvents = closing ? "none" : "";
    const done = () => {
      win._fly?.forEach(a => a.cancel());
      win._fly = null;
      win.style.pointerEvents = "";
      if (closing) win.classList.add("hidden");
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    const btn = buttons.find(b => b?.offsetWidth);
    const r = win.getBoundingClientRect(), b = btn?.getBoundingClientRect() || r;
    const atButton = `translate(${b.left + b.width / 2 - r.left - r.width / 2}px, ${b.top + b.height / 2 - r.top - r.height / 2}px) scale(${btn ? Math.min(1, b.width / r.width).toFixed(3) : 0.9})`;
    const move = win.animate([{ transform: now?.transform || (closing ? "none" : atButton) }, { transform: closing ? atButton : "none" }],
      { duration: closing ? 300 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
    // A transparência dura pouco, só junto do botão: enquanto ela muda, o vidro da janela fica sem desfoque
    const fade = win.animate([{ opacity: now?.opacity ?? (closing ? 1 : 0) }, { opacity: closing ? 0 : 1 }],
      { duration: closing ? 90 : 120, delay: closing ? 210 : 0, fill: "forwards" });
    win._fly = [move, fade];
    move.onfinish = done;
  }

  function placePanelWindow(win, { pref, w: w0, h: h0, right }) {
    const saved = readPrefs()[pref], W = window.innerWidth, H = window.innerHeight;
    const w = Math.min(saved?.w || w0, W - 16), h = Math.min(saved?.h || h0, H - 16);
    // Sempre ao alcance, mesmo que a tela tenha diminuído
    const x = Math.min(Math.max(0, saved?.x ?? (right ? W - w - 32 : 32)), W - 80), y = Math.min(Math.max(0, saved?.y ?? Math.max(90, H - h - 110)), H - 40);
    Object.assign(win.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }

  function bindPanelWindow(name) {
    const panel = PANEL_WINS[name], win = document.getElementById(panel.id);
    if (!win) return;
    // Pegar a janela enquanto ela ainda abre: ela termina de abrir na hora
    win.addEventListener("pointerdown", () => win._fly?.forEach(a => a.finish()), true);
    bindFloatingWindowDrag(panel.id, `${panel.id}-head`, `${panel.id}-close`, () => setPanelOpen(name, false));
    let timer = null;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // offset*, e não a medida na tela, que muda durante a animação
        if (win.offsetWidth && window.innerWidth >= 1024) writePrefs({ [panel.pref]: { x: win.offsetLeft, y: win.offsetTop, w: win.offsetWidth, h: win.offsetHeight } });
      }, 200);
    };
    win.addEventListener("pointerup", save); // arrasto
    // Os dois cantos de baixo redimensionam: o da esquerda leva a borda junto, e a direita fica onde está
    win.querySelectorAll(".spice-wf-grip").forEach((grip) => {
      grip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const r = win.getBoundingClientRect(), left = grip.dataset.side === "left", MIN_W = 380, MIN_H = 300;
        const move = (ev) => {
          const dx = ev.clientX - e.clientX, h = Math.max(MIN_H, Math.min(window.innerHeight - r.top, r.height + ev.clientY - e.clientY));
          const w = Math.max(MIN_W, left ? Math.min(r.right, r.width - dx) : Math.min(window.innerWidth - r.left, r.width + dx));
          Object.assign(win.style, { width: `${w}px`, height: `${h}px`, left: `${left ? r.right - w : r.left}px` });
        };
        const stop = () => {
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", stop);
          grip.removeEventListener("pointercancel", stop);
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", stop);
        grip.addEventListener("pointercancel", stop);
      });
    });
    if (state[panel.open]) setPanelOpen(name, true, false);
  }

  // No celular, Gráfico e Log abrem a janela; a outra aba volta ao esquemático
  function setMobileTab(tab) {
    if (PANEL_WINS[tab]) return setPanelOpen(tab, !state[PANEL_WINS[tab].open]);
    Object.keys(PANEL_WINS).forEach(name => { if (state[PANEL_WINS[name].open]) setPanelOpen(name, false); });
  }

  /* ---------------- Renderização principal ---------------- */
  async function renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    stopLive("");
    state.engineMode = readPrefs().engineMode || "auto";
    await loadCircuits();

    const templates = window.SpiceTemplates?.getAll() || [];
    const current = activeCircuit();

    main.innerHTML = `
      <div id="spice-studio-shell" class="spice-studio-shell">
        <header class="spice-topbar">
          <div class="spice-topbar-group">
            <button type="button" id="spice-new-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Novo circuito limpo" aria-label="Novo circuito limpo">${topIcon("plus")}</button>
            <button type="button" id="spice-examples-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.examplesOpen}" title="Abrir gerenciador de arquivos" aria-label="Arquivos" aria-pressed="${state.examplesOpen ? "true" : "false"}">${topIcon("folder")}</button>
            <button type="button" id="spice-models-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.modelsOpen}" title="Abrir modelos e designs" aria-label="Modelos e designs" aria-pressed="${state.modelsOpen ? "true" : "false"}">${topIcon("chip")}</button>
            <button type="button" id="spice-save-example-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Salvar este esquemático na raiz dos Arquivos" aria-label="Salvar">${topIcon("save")}</button>
            <button type="button" id="spice-netlist-toggle-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.netlistOpen}" title="Netlist" aria-label="Netlist" aria-pressed="${state.netlistOpen ? "true" : "false"}">${topIcon("netlist")}</button>
          </div>
          <div class="spice-sim-title-wrap">
            <input type="text" id="spice-sim-title-inp" class="spice-sim-title-inp"
              value="${escapeHtml(current?.title || "Novo Circuito")}"
              placeholder="Nome da simulação..."
              title="Clique para editar o nome da simulação"
              aria-label="Nome da simulação" />
          </div>
          <div class="spice-topbar-group">
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn" onclick="ShortcutsHelp.toggle('spice', this)" title="Atalhos do SPICE Studio" aria-label="Atalhos do SPICE Studio" aria-haspopup="dialog" aria-expanded="false">${topIcon("help")}</button>
            <select id="spice-engine-sel" class="pd-select spice-topbar-sel" title="Motor de simulação">
              <option value="auto">Motor: Auto</option>
              <option value="wasm">Motor: WASM</option>
              <option value="ideal">Motor: Ideal (PSIM-like)</option>
              <option value="bridge-ngspice">Motor: Bridge (ngspice)</option>
              <option value="bridge-ltspice">Motor: Bridge (LTspice)</option>
              <option value="bridge-qspice">Motor: Bridge (QSPICE)</option>
            </select>
            <button type="button" id="spice-run-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Simular (Ctrl+Enter)" aria-label="Simular">${topIcon("play")}</button>
            <button type="button" id="spice-stop-btn" class="nav-icon-3d header-action-3d spice-top-btn hidden" title="Parar a simulação" aria-label="Parar a simulação">${topIcon("stop")}</button>
            <div class="spice-dropdown" id="spice-export-dropdown">
              <button type="button" id="spice-export-menu-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Exportar" aria-label="Exportar" aria-haspopup="menu" aria-expanded="false">${topIcon("export")}</button>
              <div id="spice-export-menu" class="spice-dropdown-menu hidden" role="menu">
                <button type="button" id="spice-copy-md-btn" class="spice-btn" role="menuitem" title="Copiar relatório Markdown + LaTeX">📋 MD + LaTeX</button>
                <button type="button" id="spice-import-json-btn" class="spice-btn" role="menuitem" title="Importar circuito via JSON (IA / Backup)">Importar JSON</button>
                <button type="button" id="spice-send-board-btn" class="spice-btn" role="menuitem" title="Enviar cópia do esquemático para a Lousa">${getBoardNavArrow()} Lousa</button>
              </div>
            </div>
            <button type="button" id="spice-offline-btn" class="nav-icon-3d header-action-3d spice-top-btn is-wide" title="Baixar motor WASM para uso offline"></button>
            <button type="button" id="spice-offline-clear" class="nav-icon-3d header-action-3d spice-top-btn hidden" title="Limpar cache WASM" aria-label="Limpar cache WASM">${topIcon("close")}</button>
          </div>
        </header>

        <div id="spice-fallback-banner" class="spice-fallback-banner hidden" role="alert">
          <span id="spice-fallback-msg"></span>
          <button type="button" id="spice-fallback-btn" class="spice-btn spice-btn-primary">Alternar para WASM Offline (ngspice)</button>
          <button type="button" id="spice-fallback-close" class="spice-btn" title="Dispensar">✕</button>
        </div>
        <div class="spice-split-body">
          <section class="spice-panel spice-left-pane" id="spice-left-pane">
            <div id="spice-live-bar" class="spice-live-bar hidden" role="group" aria-label="Simulação em tempo real">
              <i aria-hidden="true"></i><b data-live-time>0 s</b>
              <select data-live-speed title="Velocidade: quanto do circuito passa em um segundo" aria-label="Velocidade">${(window.SpiceLive?.SPEEDS || [1]).map(v => `<option value="${v}">${window.SpiceLive?.speedLabel(v) || v}</option>`).join("")}</select>
              <span data-live-rate title="O computador não alcança a velocidade pedida neste circuito" hidden></span>
              <span data-live-stop hidden></span>
              <span data-live-reset title="O pino RESET está em baixo" hidden>RESET: programa parado</span>
              <button type="button" data-live-mode title="Preciso: o Arduino vê o circuito no instante exato. Rápido: só a cada 4 ms, para acompanhar o relógio" hidden></button>
              <button type="button" data-live-values title="Valores mostrados no esquemático"></button>
            </div>
            <div id="spice-pane-sch" class="spice-right-content"></div>
          </section>
        </div>
        <div class="spice-statusbar">
          <span id="spice-engine-status" class="spice-status-badge" data-tone="idle">Pronto</span>
          <div id="spice-status-errors" class="spice-status-errors hidden" role="status" aria-live="polite"></div>
          <div class="spice-mobile-tabs">
            <button type="button" data-spice-mtab="netlist" class="spice-tab-btn is-active">Netlist</button>
            <button type="button" data-spice-mtab="waveforms" class="spice-tab-btn">Gráfico</button>
            <button type="button" data-spice-mtab="log" class="spice-tab-btn">Log &amp; .op</button>
          </div>
        </div>
        <div id="spice-netlist-win" class="spice-float-win spice-examples-win spice-code-ed-win spice-wf-win spice-netlist-win hidden" role="dialog" aria-label="Netlist">
          <div id="spice-netlist-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("netlist")}<span>Netlist</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-netlist-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-netlist" class="spice-float-body"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-wf-win" class="spice-float-win spice-examples-win spice-wf-win hidden" role="dialog" aria-label="Formas de onda">
          <div id="spice-wf-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("waveforms")}<span>Formas de onda</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-wf-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-wf" class="spice-float-body"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-log-win" class="spice-float-win spice-examples-win spice-wf-win hidden" role="dialog" aria-label="Log e métricas">
          <div id="spice-log-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("log")}<span>Log e métricas</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-log-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-log" class="spice-float-body spice-log-pane">
            <div id="spice-errors-box" class="spice-errors-box hidden"></div>
            <div id="spice-op-box" class="spice-op-box hidden"></div>
            <pre id="spice-log-box" class="spice-log-box">(execute uma simulação para ver o log do ngspice)</pre>
          </div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-arduino-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Código do Arduino">
          <div id="spice-arduino-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("code")}<span>Código do Arduino</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-arduino-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-arduino" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-registers-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Registradores">
          <div id="spice-registers-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("registers")}<span>Registradores</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-registers-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-registers" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-memory-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Memória">
          <div id="spice-memory-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("memory")}<span>Memória</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-memory-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-memory" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-examples-win" class="spice-float-win spice-examples-win${state.examplesOpen ? "" : " hidden"}" role="dialog" aria-label="Gerenciador de arquivos do SPICE">
          <div id="spice-examples-win-head" class="spice-float-head">
            <span class="files-win-title"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span>Gerenciador de arquivos</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-examples-win-close" class="spice-btn" title="Fechar janela">✕</button>
          </div>
          <div id="spice-pane-examples" class="spice-float-body"></div>
        </div>
        <div id="spice-models-win" class="spice-float-win spice-examples-win spice-models-win${state.modelsOpen ? "" : " hidden"}" role="dialog" aria-label="Modelos e Designs do SPICE">
          <div id="spice-models-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("chip")}<span>Modelos e Designs</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-models-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-models" class="spice-float-body"></div>
        </div>
        <div id="spice-json-modal" class="spice-json-modal hidden" role="dialog" aria-modal="true" aria-label="Importar circuito JSON" style="position:fixed;inset:0;z-index:1200;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,0.55);">
          <div style="width:min(640px,92vw);max-height:86vh;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:12px;background:var(--pd-surface,#fff);color:var(--pd-text,#0f172a);border:1px solid rgba(148,163,184,0.35);box-shadow:0 20px 50px rgba(0,0,0,0.28);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong>Importar Circuito (JSON — Contrato IA 3.2)</strong>
              <button type="button" id="spice-json-close" class="spice-btn">✕</button>
            </div>
            <input type="file" id="spice-json-file" accept=".json,application/json" style="font-size:12px;">
            <textarea id="spice-json-textarea" rows="10" class="spice-inp" style="font-family:monospace;font-size:12px;width:100%;resize:vertical;" placeholder='{"title":"Meu Circuito","components":[...],"wires":[...]}'></textarea>
            <div id="spice-json-msg" style="font-size:12px;color:#e11d48;min-height:16px;"></div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" id="spice-json-cancel" class="spice-btn">Cancelar</button>
              <button type="button" id="spice-json-load" class="spice-btn spice-btn-primary">Carregar circuito</button>
            </div>
          </div>
        </div>
      </div>
    `;

    renderCircuitSelect();
    const engSel = document.getElementById("spice-engine-sel");
    engSel.value = state.engineMode;
    engSel.onchange = () => {
      state.engineMode = engSel.value;
      writePrefs({ engineMode: state.engineMode });
      hideFallbackBanner();
      checkEngineAvailability();
    };
    document.getElementById("spice-fallback-btn").onclick = switchToWasm;
    document.getElementById("spice-fallback-close").onclick = hideFallbackBanner;
    checkEngineAvailability();

    document.getElementById("spice-new-btn").onclick = async () => {
      const rec = makeCircuitRecord("Novo Circuito", "");
      rec.schematic = { components: [], wires: [] };
      if (window.DB?.saveCircuit) {
        try { await window.DB.saveCircuit(rec); } catch (e) { console.warn(e); }
      }
      state.circuits.unshift(rec);
      state.activeCircuitId = rec.circuit_id;
      state.lastResult = null;
      writePrefs({ lastCircuitId: rec.circuit_id });
      renderCircuitSelect();
      syncTitleInput(rec.title);
      schematic?.setData?.({ components: [], wires: [] });
      syncNetlistFromSchematic();
      saveActiveToLocalStorage(rec);
      renderLogAndOp({ log: "(execute uma simulação para ver o log do ngspice)", errors: [], plots: [] });
      setEngineStatus("Novo circuito limpo", "idle");
      if (typeof showToast === "function") showToast("Novo circuito limpo criado.", "info");
    };

    const titleInp = document.getElementById("spice-sim-title-inp");
    if (titleInp) {
      titleInp.addEventListener("input", () => {
        const c = activeCircuit();
        if (c) {
          c.title = titleInp.value.trim() || "Novo Circuito";
          scheduleSaveCircuit();
        }
      });
      titleInp.addEventListener("change", () => {
        const clean = titleInp.value.trim() || "Novo Circuito";
        titleInp.value = clean;
        const c = activeCircuit();
        if (c) {
          c.title = clean;
          syncNetlistFromSchematic();
          saveActiveToLocalStorage(c);
          scheduleSaveCircuit();
        }
        renderCircuitSelect();
      });
      titleInp.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") {
          ev.preventDefault();
          titleInp.blur();
        }
      });
    }

    document.getElementById("spice-examples-btn").onclick = () => setExamplesOpen(!state.examplesOpen);
    document.getElementById("spice-models-btn").onclick = () => setModelsOpen(!state.modelsOpen);

    document.getElementById("spice-save-example-btn").onclick = () => {
      const schData = schematic?.getData?.() || { components: [], wires: [] };
      if (!schData.components?.length) {
        if (typeof showToast === "function") showToast("Adicione componentes antes de salvar como exemplo.", "info");
        return;
      }
      syncNetlistFromSchematic();
      const name = getCurrentSimTitle("Novo Exemplo");
      const c = activeCircuit();
      const netlist = editor?.getValue?.() || c?.netlist || "";
      const saved = examplesExplorer?.saveExampleToRoot?.({
        name,
        schematic: schData,
        netlist,
        stepSweep: c?.stepSweep || null
      });
      if (saved) {
        if (typeof showToast === "function") showToast(`Exemplo "${saved.name}" salvo nos Exemplos!`, "success");
        setEngineStatus(`Salvo como exemplo: ${saved.name}`, "ok");
      }
    };

    document.getElementById("spice-run-btn").onclick = () => runSimulation();
    document.getElementById("spice-stop-btn").onclick = stopSimulation;
    const exportBtn = document.getElementById("spice-export-menu-btn");
    const exportMenu = document.getElementById("spice-export-menu");
    const exportWrap = document.getElementById("spice-export-dropdown");
    const closeExportMenu = () => {
      if (!exportMenu || !exportBtn) return;
      exportMenu.classList.add("hidden");
      exportBtn.setAttribute("aria-expanded", "false");
    };
    if (exportBtn && exportMenu) {
      exportBtn.onclick = (e) => {
        e.stopPropagation();
        const willOpen = exportMenu.classList.contains("hidden");
        updateSendBoardButtonArrow();
        exportMenu.classList.toggle("hidden", !willOpen);
        exportBtn.setAttribute("aria-expanded", String(willOpen));
      };
      document.addEventListener("pointerdown", (e) => {
        if (!exportMenu.classList.contains("hidden") && exportWrap && !exportWrap.contains(e.target)) {
          closeExportMenu();
        }
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeExportMenu();
      });
    }
    document.getElementById("spice-copy-md-btn").onclick = () => { closeExportMenu(); copyMarkdownReport(); };
    document.getElementById("spice-import-json-btn").onclick = () => { closeExportMenu(); openImportJsonModal(); };
    bindImportJsonModal();
    document.getElementById("spice-send-board-btn").onclick = () => {
      if (window.isNavTabHidden?.("board")) return showToast("A Lousa está oculta. Ative-a em Configurações para enviar.", "info");
      closeExportMenu();
      sendActiveCircuitToBoard();
    };
    document.getElementById("spice-offline-btn").onclick = () => {
      if (state.status !== "downloading") downloadWasmForOffline().catch(() => {});
    };
    document.getElementById("spice-offline-clear").onclick = () => clearWasmCache();

    document.getElementById("spice-netlist-toggle-btn").onclick = () => setNetlistOpen(!state.netlistOpen);
    bindFloatingWindowDrag("spice-examples-win", "spice-examples-win-head", "spice-examples-win-close", () => setExamplesOpen(false));
    bindFloatingWindowDrag("spice-models-win", "spice-models-win-head", "spice-models-win-close", () => setModelsOpen(false));
    for (const id of ["spice-examples-win", "spice-models-win"]) { // pegar a janela enquanto abre: ela termina de abrir na hora
      const win = document.getElementById(id);
      win?.addEventListener("pointerdown", () => win._fly?.forEach(a => a.finish()), true);
    }

    if (window.SpiceModelsExplorer) {
      window.SpiceModelsExplorer.hydrateFromDB?.().then(() => {
        window.SpiceModelsExplorer.syncSymbols?.();
        schematic?.refreshPalette?.();
      });
      window.SpiceModelsExplorer.syncSymbols?.();
      modelsExplorer = window.SpiceModelsExplorer.mount(document.getElementById("spice-pane-models"), {
        onOpenCodeEditor: (codeItem) => {
          window.SpiceModelCodeEditor?.open?.(codeItem, {
            onSave: () => {
              modelsExplorer?.render?.();
              schematic?.refreshPalette?.();
              syncNetlistFromSchematic();
            },
            onOpenDesign: (designItem) => {
              window.SpiceDesignEditor?.open?.(designItem, {
                onSave: () => {
                  modelsExplorer?.render?.();
                  schematic?.refreshPalette?.();
                  syncNetlistFromSchematic();
                }
              });
            }
          });
        },
        onOpenDesignEditor: (designItem) => {
          window.SpiceDesignEditor?.open?.(designItem, {
            onSave: () => {
              modelsExplorer?.render?.();
              schematic?.refreshPalette?.();
              syncNetlistFromSchematic();
            }
          });
        },
        onModelsChanged: () => {
          schematic?.refreshPalette?.();
          syncNetlistFromSchematic();
        }
      });
    }

    examplesExplorer = window.SpiceExamplesExplorer?.mount(document.getElementById("spice-pane-examples"), {
      onLoadExample: async (file) => {
        if (!file) return;
        const schData = file.schematic ? JSON.parse(JSON.stringify(file.schematic)) : { components: [], wires: [] };
        const c = activeCircuit();
        if (c) {
          c.title = file.name || "Exemplo";
          c.templateId = file.templateId || null;
          c.netlist = file.netlist || "";
          c.schematic = schData;
          c.stepSweep = file.stepSweep || null;
          c.updated_at = new Date().toISOString();
        }
        syncTitleInput(file.name || "Exemplo");
        schematic?.setData?.(schData);
        syncNetlistFromSchematic({ directives: extractDirectiveLines(file.netlist || "") });
        if (c) {
          saveActiveToLocalStorage(c);
          if (window.DB?.saveCircuit) await window.DB.saveCircuit(c);
        }
        renderCircuitSelect();
        setExamplesOpen(false);
        setEngineStatus(`Exemplo carregado: ${file.name}`, "ok");
        if (typeof showToast === "function") showToast(`Exemplo "${file.name}" carregado.`, "info");
      },
      onStartNewSimulation: () => {
        const c = activeCircuit();
        if (c) {
          c.title = "Nova Simulação";
          c.schematic = { components: [], wires: [] };
          c.stepSweep = null;
        }
        syncTitleInput("Nova Simulação");
        schematic?.setData?.({ components: [], wires: [] });
        syncNetlistFromSchematic();
        renderLogAndOp({ log: "(execute uma simulação para ver o log do ngspice)", errors: [], plots: [] });
        setExamplesOpen(false);
        setEngineStatus("Nova simulação limpa", "idle");
        const ti = document.getElementById("spice-sim-title-inp");
        if (ti) { ti.focus(); ti.select(); }
      }
    });
    window.DiskFolders?.attach("spice", document.getElementById("spice-pane-examples"), document.querySelector("#spice-pane-examples > .spice-ex-shell"));
    document.querySelectorAll("[data-spice-mtab]").forEach(b => {
      b.onclick = () => setMobileTab(b.dataset.spiceMtab);
    });

    editor = window.SpiceNetlistEditor?.mount(document.getElementById("spice-pane-netlist"), {
      value: current?.netlist || DEFAULT_NETLIST,
      onRun: runSimulation,
      onChange: scheduleSaveCircuit
    });

    let initialSch = current?.schematic;
    if (!initialSch || !Array.isArray(initialSch.components) || !initialSch.components.length) {
      const tplMatch = current?.templateId && window.SpiceTemplates?.getById?.(current.templateId);
      if (tplMatch?.schematic) {
        initialSch = JSON.parse(JSON.stringify(tplMatch.schematic));
        if (current) current.schematic = initialSch;
      } else {
        initialSch = { components: [], wires: [] };
      }
    }
    schematic = window.SpiceSchematic?.mount(document.getElementById("spice-pane-sch"), {
      data: initialSch,
      onPart: touchPart,
      onChange: () => {
        probeMap = null;
        if (live) { // junta as mudanças de um arrasto numa troca só
          clearTimeout(live.timer);
          live.timer = setTimeout(updateLive, 120);
        } else syncNetlistFromSchematic();
        scheduleSaveCircuit();
      },
      live: () => !!live && !live.paused,
      onArduino: onArduinoMenu,
      // Ao lado do botão de configurações
      cornerHtml: [["arduinoCode", "Código e Serial do Arduino", "code"], ["registers", "Registradores do Arduino"], ["memory", "Memória do Arduino"], ["waveforms", "Formas de onda"], ["log", "Log e métricas"]].map(([tab, label, icon]) =>
        `<button type="button" data-spice-rtoggle="${tab}" class="spice-corner-btn${tab === "arduinoCode" || tab === "registers" || tab === "memory" ? " hidden" : ""}" title="${label}" aria-label="${label}" aria-pressed="false">${topIcon(icon || tab)}</button>`).join(""),
      probe: schematicProbe,
      onSimulateSelection: (selData) => runSimulation({ schematicData: selData, isSelection: true })
    });
    document.querySelectorAll("[data-spice-rtoggle]").forEach(b => {
      b.onclick = () => setPanelOpen(b.dataset.spiceRtoggle, !state[PANEL_WINS[b.dataset.spiceRtoggle].open]);
    });
    mountArduino();
    syncRightToggleButtons();
    bindLiveBar();
    makeEditorReadOnly();
    syncNetlistFromSchematic();

    const simulatedProbe = () => (state.simulated && window.SpiceProbe ? (probeMap ||= window.SpiceProbe.create(state.simulated.data || schematic.getData(), state.simulated.nets)) : null);
    waveforms = window.SpiceWaveforms?.mount(document.getElementById("spice-pane-wf"), {
      keep: waveforms?.keep(),
      names: () => simulatedProbe()?.names(),
      resolve: (plot, ref) => simulatedProbe()?.resolve(plot, ref)
    });
    Object.keys(PANEL_WINS).forEach(bindPanelWindow);
    if (state.lastResult) {
      waveforms?.setResult(state.lastResult, 0);
      renderLogAndOp(state.lastResult);
    }

    if (!_unloadBound) {
      _unloadBound = true;
      window.addEventListener("beforeunload", flushSaveCircuit);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) flushSaveCircuit();
      });
    }
    updateOfflineButton();
    refreshWasmStatus().then(updateOfflineButton);
    if (typeof initCustomSelects === "function") initCustomSelects(main);
    else window.PDSelect?.init?.(main);
  }

  async function copyMarkdownReport() {
    if (!window.SpiceReport) {
      if (typeof showToast === "function") showToast("Módulo de relatório não carregado.", "info");
      return;
    }
    const c = activeCircuit();
    if (c && editor) c.netlist = editor.getValue();
    const metrics = waveforms?.getActiveMetrics?.() || null;
    const md = window.SpiceReport.buildMarkdownReport({
      circuit: c,
      result: state.lastResult,
      metrics,
      pngDataUrl: null,
      includePng: false
    });
    try {
      await navigator.clipboard.writeText(md);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = md;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    if (typeof showToast === "function") showToast("Relatório Markdown + LaTeX copiado!", "info");
    else setEngineStatus("Relatório MD copiado", "ok");
  }

  function closeImportJsonModal() {
    const modal = document.getElementById("spice-json-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.style.display = "none";
  }

  function bindImportJsonModal() {
    const modal = document.getElementById("spice-json-modal");
    const msg = document.getElementById("spice-json-msg");
    const ta = document.getElementById("spice-json-textarea");
    const fileInp = document.getElementById("spice-json-file");
    if (!modal || !ta) return;

    document.getElementById("spice-json-close").onclick = closeImportJsonModal;
    document.getElementById("spice-json-cancel").onclick = closeImportJsonModal;
    modal.onclick = (e) => {
      if (e.target === modal) closeImportJsonModal();
    };
    modal.onkeydown = (e) => {
      if (e.key === "Escape") closeImportJsonModal();
    };
    fileInp.onchange = () => {
      const f = fileInp.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { ta.value = String(reader.result || ""); };
      reader.readAsText(f);
    };
    document.getElementById("spice-json-load").onclick = async () => {
      const errors = await importCircuitText(ta.value);
      if (errors) {
        if (msg) msg.textContent = errors;
        return;
      }
      closeImportJsonModal();
    };
  }

  // Abre o circuito de um JSON como um circuito novo. Devolve o texto dos erros, ou nada se deu certo
  async function importCircuitText(text) {
    if (!window.SpiceJsonIO) return "Módulo SpiceJsonIO não carregado.";
    const res = window.SpiceJsonIO.validateAndNormalizeCircuitJson(text);
    if (!res.ok) return res.errors.join(" | ");
    const rec = res.circuit;
    // O mesmo arquivo pode ser aberto de novo: o circuito que já está aqui não é substituído
    if (state.circuits.some(c => c.circuit_id === rec.circuit_id)) rec.circuit_id = `circ_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    try { rec.stepSweep = JSON.parse(text).stepSweep || rec.stepSweep || null; } catch (_) { /* o texto já foi validado */ }
    if (typeof projectRef === "function" && projectRef()) rec.paper_ref = projectRef();
    if (window.DB?.saveCircuit) await window.DB.saveCircuit(rec);
    state.circuits.unshift(rec);
    state.activeCircuitId = rec.circuit_id;
    writePrefs({ lastCircuitId: rec.circuit_id });
    renderCircuitSelect();
    syncTitleInput(rec.title);
    if (editor) editor.setValue(rec.netlist || "");
    if (schematic) schematic.setData?.(rec.schematic || { components: [], wires: [] });
    refreshArduino();
    if (res.warnings?.length) setEngineStatus(`Importado com ${res.warnings.length} aviso(s)`, "busy");
    else setEngineStatus(`Circuito "${rec.title}" importado`, "ok");
    if (typeof showToast === "function") showToast(`Circuito "${rec.title}" importado via JSON.`, "info");
    return "";
  }

  // O circuito aberto como está na tela, para salvar em arquivo
  function currentCircuitForFile() {
    const c = activeCircuit() || {};
    const schData = schematic?.getData?.() || c.schematic || { components: [], wires: [] };
    if (schData.components?.length) syncNetlistFromSchematic();
    return { ...c, title: getCurrentSimTitle(c.title || "Circuito"), schematic: schData, netlist: editor?.getValue?.() || c.netlist || "" };
  }

  function openImportJsonModal() {
    const modal = document.getElementById("spice-json-modal");
    const msg = document.getElementById("spice-json-msg");
    const ta = document.getElementById("spice-json-textarea");
    if (!modal || !ta) return;
    if (msg) msg.textContent = "";
    modal.classList.remove("hidden");
    modal.style.display = "flex";
    ta.focus();
  }

  async function createSubcktFromSchematic() {
    if (!schematic || !window.SpiceNetlistGen?.extractSubcircuit || !window.SpiceSymbols?.registerCustomSymbol) return;
    const data = schematic.getData();
    const defaultNets = (data.components || [])
      .filter(c => c.kind === "net_label")
      .map(c => c.name)
      .filter(Boolean);
    const uniqueNets = Array.from(new Set(defaultNets));
    const name = prompt("Nome do subcircuito (.subckt):", "BLOCO1");
    if (!name) return;
    const pinsRaw = prompt("Pinos expostos (separados por vírgula):", uniqueNets.join(", "));
    if (pinsRaw === null) return;
    const exposedNets = pinsRaw.split(",").map(s => s.trim()).filter(Boolean);
    const res = window.SpiceNetlistGen.extractSubcircuit(data, { name, exposedNets });
    if (!res.ok) {
      if (typeof showToast === "function") showToast(res.errors.join(" "), "error");
      else setEngineStatus(res.errors[0] || "Erro ao extrair .subckt", "err");
      return;
    }
    window.SpiceSymbols.registerCustomSymbol({
      name: res.subcktName,
      pins: res.pins,
      subcktDef: res.subcktDef
    });
    if (typeof window.DB?.saveSpiceModel === "function") {
      try {
        await window.DB.saveSpiceModel({
          model_id: "subckt_" + res.subcktName.toLowerCase(),
          name: `${res.subcktName}.sub`,
          format: "sub",
          content: res.subcktDef + "\n",
          dialect: "generic",
          encrypted: false,
          symbols: [res.subcktName],
          updated_at: new Date().toISOString()
        });
      } catch (e) { /* opcional */ }
    }
    schematic.refreshPalette?.();
    setEngineStatus(`.subckt ${res.subcktName} (${res.pins.length} pinos) criado`, "ok");
    if (typeof showToast === "function") showToast(`Subcircuito ${res.subcktName} registrado na paleta!`, "info");
  }

  function getBoardNavArrow() {
    const boardBtn = document.querySelector('#desktop-nav [data-nav-tab-id="board"]');
    const spiceBtn = document.querySelector('#desktop-nav [data-nav-tab-id="spice"]');
    if (boardBtn && spiceBtn) {
      const bRect = boardBtn.getBoundingClientRect();
      const sRect = spiceBtn.getBoundingClientRect();
      if (bRect.height > 0 && sRect.height > 0 && bRect.top !== sRect.top) {
        return bRect.top < sRect.top ? "↑" : "↓";
      }
    }
    if (typeof window.getOrderedModules === "function") {
      const ordered = window.getOrderedModules();
      const bIdx = ordered.findIndex(m => m.id === "board");
      const sIdx = ordered.findIndex(m => m.id === "spice");
      if (bIdx >= 0 && sIdx >= 0 && bIdx !== sIdx) {
        return bIdx < sIdx ? "↑" : "↓";
      }
    }
    return "↑";
  }

  function updateSendBoardButtonArrow() {
    const btn = document.getElementById("spice-send-board-btn");
    if (!btn) return;
    // Lousa oculta nas configurações: a opção fica apagada, com um traço no lugar da seta
    const off = window.isNavTabHidden?.("board");
    btn.textContent = `${off ? "—" : getBoardNavArrow()} Lousa`;
    btn.setAttribute("aria-disabled", String(!!off));
    btn.title = off ? "A Lousa está oculta. Ative-a em Configurações para enviar." : "Enviar cópia do esquemático para a Lousa";
  }

  async function sendActiveCircuitToBoard() {
    const c = activeCircuit();
    const schData = schematic?.getData?.() || c?.schematic || { components: [], wires: [] };
    const hasComps = Array.isArray(schData.components) && schData.components.length > 0;
    const hasWires = Array.isArray(schData.wires) && schData.wires.length > 0;
    if (!hasComps && !hasWires) {
      if (typeof showToast === "function") showToast("O esquemático está vazio. Adicione componentes antes de enviar para a Lousa.", "info");
      return;
    }
    const BE = window.BoardEditor || (typeof BoardEditor !== "undefined" ? BoardEditor : null);
    if (!BE?.addSpiceSchematicDrawing) {
      if (typeof showToast === "function") showToast("Editor da Lousa indisponível.", "error");
      return;
    }
    if (!BE.board && typeof BE.loadForCurrentContext === "function") {
      await BE.loadForCurrentContext();
    }
    const res = BE.addSpiceSchematicDrawing(schData, {
      title: c?.title || "Esquemático SPICE"
    });
    if (res) {
      if (typeof showToast === "function") showToast("Esquemático copiado e agrupado na Lousa!", "info");
      if (typeof switchTab === "function") switchTab("board");
    }
  }

  function onLayoutResize() {
    waveforms?.resize();
  }

  async function openCircuit(circuitId) {
    if (!circuitId) return false;
    if (!state.circuits.length) await loadCircuits();
    const found = state.circuits.find(c => c.circuit_id === circuitId);
    if (!found) return false;
    state.activeCircuitId = found.circuit_id;
    writePrefs({ lastCircuitId: found.circuit_id });
    const sel = document.getElementById("spice-circuit-sel");
    if (sel) sel.value = found.circuit_id;
    syncTitleInput(found.title);
    if (editor) editor.setValue(found.netlist || "");
    if (schematic) schematic.setData?.(found.schematic || { components: [], wires: [] });
    refreshArduino();
    return true;
  }

  window.SpiceStudio = {
    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      item: (c, path) => ({ path, name: `${DiskFolders.safeName(c.title)}.json`, data: JSON.stringify({ ...SpiceJsonIO.exportCircuitJson(c), stepSweep: c.stepSweep || null }, null, 2) }),
      current() { return this.item(currentCircuitForFile(), []); },
      all() {
        const fs = SpiceExamplesExplorer.loadFS();
        return fs.files.map(f => this.item({ circuit_id: f.id, title: f.name, netlist: f.netlist, schematic: f.schematic, stepSweep: f.stepSweep }, DiskFolders.chain(fs.folders, f.parentId)));
      },
      async open(file) {
        const errors = await importCircuitText(await file.text());
        if (errors) throw new Error(errors);
      }
    },
    enterProject() { state.circuits = []; state.activeCircuitId = null; },
    renderWorkspace,
    onLayoutResize,
    openCircuit,
    importCircuitText,
    currentCircuitForFile,
    runSimulation,
    stopSimulation,
    downloadWasmForOffline,
    clearWasmCache,
    refreshWasmStatus,
    onNavigationChange: updateSendBoardButtonArrow // a seta do botão aponta para a aba da Lousa
  };
})();
