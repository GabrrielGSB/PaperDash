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
    circuits: [],
    lastResult: null,
    netlistOpen: false,
    examplesOpen: false,
    modelsOpen: false,
    rightOpen: false,
    rightTab: "waveforms", // waveforms | log
    leftTab: "schematic",  // esquemático é o padrão
    mobileTab: "netlist",  // netlist | waveforms | log
    splitPct: 48,
    saveTimer: null
  };

  let editor = null;
  let schematic = null;
  let waveforms = null;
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

  function escapeHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
    c.updated_at = new Date().toISOString();
    saveActiveToLocalStorage(c);
    if (typeof window.DB?.saveCircuit === "function") {
      try { window.DB.saveCircuit(c); } catch (e) { console.warn(e); }
    }
  }

  async function loadCircuits() {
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

    if (!state.circuits.length) {
      const rcTpl = window.SpiceTemplates?.getById?.("rc_step");
      const initial = makeCircuitRecord(rcTpl?.title || "Filtro RC — Resposta ao Degrau", rcTpl?.netlist || DEFAULT_NETLIST);
      initial.templateId = rcTpl ? rcTpl.id : null;
      initial.schematic = rcTpl?.schematic ? JSON.parse(JSON.stringify(rcTpl.schematic)) : { components: [], wires: [] };
      if (typeof window.DB?.saveCircuit === "function") {
        try { await window.DB.saveCircuit(initial); } catch (e) { /* ignore */ }
      }
      saveActiveToLocalStorage(initial);
      state.circuits = [initial];
    }

    const lastId = readPrefs().lastCircuitId || cached?.circuit_id;
    const found = state.circuits.find(c => c.circuit_id === lastId);
    state.activeCircuitId = found ? found.circuit_id : state.circuits[0].circuit_id;
  }

  function activeCircuit() {
    return state.circuits.find(c => c.circuit_id === state.activeCircuitId) || null;
  }

  function scheduleSaveCircuit() {
    const cNow = activeCircuit();
    if (cNow) {
      if (editor) cNow.netlist = editor.getValue();
      if (schematic) cNow.schematic = schematic.getData();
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
        ${e.action && e.action.type === "open-models"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label || "Abrir Modelos")}</button>`
          : ""}
      </span>`).join("");
    statusErrs.querySelectorAll(".spice-err-action").forEach(btn => {
      btn.onclick = () => {
        const err = list[parseInt(btn.dataset.errIdx, 10)];
        if (err?.action?.type === "open-models") setModelsOpen(true);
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
    if (sel) sel.value = "wasm";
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
      directives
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
    if (state.running || !editor) return;
    const isSelection = !!(runOpts && runOpts.schematicData);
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
      const result = await window.SpiceEngineAdapter.run({
        sessionId,
        engine: state.engineMode,
        netlist,
        options: simOptions,
        onProgress: (p) => { if (p?.detail) setEngineStatus(p.detail, "busy"); }
      });
      state.lastResult = result;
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

  function stopSimulation() {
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

  function setNetlistOpen(open) {
    state.netlistOpen = !!open;
    const win = document.getElementById("spice-netlist-win");
    const btn = document.getElementById("spice-netlist-toggle-btn");
    if (win) {
      win.classList.toggle("hidden", !state.netlistOpen);
      if (state.netlistOpen) bringFloatToFront(win);
    }
    if (btn) {
      btn.classList.toggle("is-active", state.netlistOpen);
      btn.setAttribute("aria-pressed", String(state.netlistOpen));
    }
  }

  function setExamplesOpen(open) {
    state.examplesOpen = !!open;
    const win = document.getElementById("spice-examples-win");
    const btn = document.getElementById("spice-examples-btn");
    if (win) {
      win.classList.toggle("hidden", !state.examplesOpen);
      if (state.examplesOpen) {
        bringFloatToFront(win);
        examplesExplorer?.render?.();
      }
    }
    if (btn) {
      btn.classList.toggle("is-active", state.examplesOpen);
      btn.setAttribute("aria-pressed", String(state.examplesOpen));
    }
  }

  function setModelsOpen(open) {
    state.modelsOpen = !!open;
    const win = document.getElementById("spice-models-win");
    const btn = document.getElementById("spice-models-btn");
    if (win) {
      win.classList.toggle("hidden", !state.modelsOpen);
      if (state.modelsOpen) {
        bringFloatToFront(win);
        modelsExplorer?.render?.();
      }
    }
    if (btn) {
      btn.classList.toggle("is-active", state.modelsOpen);
      btn.setAttribute("aria-pressed", String(state.modelsOpen));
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
      const active = state.rightOpen && b.dataset.spiceRtoggle === state.rightTab;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  function setRightOpen(open) {
    state.rightOpen = !!open;
    const body = document.getElementById("spice-split-body");
    if (body) body.classList.toggle("right-collapsed", !state.rightOpen);
    syncRightToggleButtons();
    if (state.rightOpen && state.rightTab === "waveforms") {
      setTimeout(() => waveforms?.resize(), 20);
    }
  }

  function toggleRightPane(tab) {
    if (state.rightOpen && state.rightTab === tab) {
      setRightOpen(false);
    } else {
      setRightTab(tab);
      setRightOpen(true);
    }
  }

  function setRightTab(tab) {
    state.rightTab = tab;
    const wf = document.getElementById("spice-pane-wf");
    const lg = document.getElementById("spice-pane-log");
    document.querySelectorAll("[data-spice-rtab]").forEach(b => b.classList.toggle("is-active", b.dataset.spiceRtab === tab));
    if (wf) wf.classList.toggle("hidden", tab !== "waveforms");
    if (lg) lg.classList.toggle("hidden", tab !== "log");
    syncRightToggleButtons();
    if (tab === "waveforms" && state.rightOpen) waveforms?.resize();
  }

  function setMobileTab(tab) {
    state.mobileTab = tab;
    const shell = document.getElementById("spice-studio-shell");
    if (shell) shell.dataset.mtab = tab;
    document.querySelectorAll("[data-spice-mtab]").forEach(b => b.classList.toggle("is-active", b.dataset.spiceMtab === tab));
    if (tab === "waveforms") {
      setRightTab("waveforms");
      setTimeout(() => waveforms?.resize(), 20);
    } else if (tab === "log") {
      setRightTab("log");
    }
  }

  function bindResizer() {
    const resizer = document.getElementById("spice-split-resizer");
    const body = document.getElementById("spice-split-body");
    if (!resizer || !body) return;
    resizer.onpointerdown = (e) => {
      e.preventDefault();
      resizer.setPointerCapture(e.pointerId);
      const rect = body.getBoundingClientRect();
      const move = (ev) => {
        const pct = Math.min(75, Math.max(25, ((ev.clientX - rect.left) / rect.width) * 100));
        state.splitPct = pct;
        body.style.setProperty("--spice-split-pct", pct + "%");
        waveforms?.resize();
      };
      const up = () => {
        resizer.removeEventListener("pointermove", move);
        resizer.removeEventListener("pointerup", up);
      };
      resizer.addEventListener("pointermove", move);
      resizer.addEventListener("pointerup", up);
    };
  }

  /* ---------------- Renderização principal ---------------- */
  async function renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    state.engineMode = readPrefs().engineMode || "auto";
    await loadCircuits();

    const templates = window.SpiceTemplates?.getAll() || [];
    const current = activeCircuit();

    main.innerHTML = `
      <div id="spice-studio-shell" class="spice-studio-shell" data-mtab="${state.mobileTab}">
        <header class="spice-topbar">
          <div class="spice-topbar-group">
            <button type="button" id="spice-new-btn" class="spice-btn" title="Novo circuito limpo" aria-label="Novo circuito limpo">+</button>
            <button type="button" id="spice-examples-btn" class="spice-btn${state.examplesOpen ? " is-active" : ""}" title="Abrir gerenciador de arquivos" aria-pressed="${state.examplesOpen ? "true" : "false"}">📁 Arquivos</button>
            <button type="button" id="spice-models-btn" class="spice-btn${state.modelsOpen ? " is-active" : ""}" title="Abrir gerenciador de modelos e designs CAD" aria-pressed="${state.modelsOpen ? "true" : "false"}">🧩 Modelos</button>
            <button type="button" id="spice-save-example-btn" class="spice-btn spice-btn-save-dark" title="Salvar este esquemático na raiz dos Arquivos">Salvar</button>
          </div>
          <div class="spice-topbar-group">
            <button type="button" class="spice-btn" onclick="ShortcutsHelp.toggle('spice', this)" title="Atalhos do SPICE Studio" aria-label="Atalhos do SPICE Studio" aria-haspopup="dialog" aria-expanded="false">?</button>
            <select id="spice-engine-sel" class="pd-select spice-topbar-sel" title="Motor de simulação">
              <option value="auto">Motor: Auto</option>
              <option value="wasm">Motor: WASM</option>
              <option value="ideal">Motor: Ideal (PSIM-like)</option>
              <option value="bridge-ngspice">Motor: Bridge (ngspice)</option>
              <option value="bridge-ltspice">Motor: Bridge (LTspice)</option>
              <option value="bridge-qspice">Motor: Bridge (QSPICE)</option>
            </select>
            <button type="button" id="spice-engine-info-btn" class="spice-btn" title="Sobre os motores de simulação" aria-expanded="false">ⓘ</button>
            <button type="button" id="spice-run-btn" class="spice-btn spice-btn-primary" title="Ctrl+Enter">▶ Simular</button>
            <button type="button" id="spice-stop-btn" class="spice-btn spice-btn-danger hidden">■ Parar</button>
            <div class="spice-dropdown" id="spice-export-dropdown">
              <button type="button" id="spice-export-menu-btn" class="spice-btn" aria-haspopup="menu" aria-expanded="false">Exportar ▾</button>
              <div id="spice-export-menu" class="spice-dropdown-menu hidden" role="menu">
                <button type="button" id="spice-copy-md-btn" class="spice-btn" role="menuitem" title="Copiar relatório Markdown + LaTeX">📋 MD + LaTeX</button>
                <button type="button" id="spice-import-json-btn" class="spice-btn" role="menuitem" title="Importar circuito via JSON (IA / Backup)">Importar JSON</button>
                <button type="button" id="spice-send-board-btn" class="spice-btn" role="menuitem" title="Enviar cópia do esquemático para a Lousa">${getBoardNavArrow()} Lousa</button>
              </div>
            </div>
            <button type="button" id="spice-offline-btn" class="spice-btn" title="Baixar motor WASM para uso offline"></button>
            <button type="button" id="spice-offline-clear" class="spice-btn hidden" title="Limpar cache WASM">✕</button>
          </div>
        </header>

        <div id="spice-fallback-banner" class="spice-fallback-banner hidden" role="alert">
          <span id="spice-fallback-msg"></span>
          <button type="button" id="spice-fallback-btn" class="spice-btn spice-btn-primary">Alternar para WASM Offline (ngspice)</button>
          <button type="button" id="spice-fallback-close" class="spice-btn" title="Dispensar">✕</button>
        </div>
        <div id="spice-engine-info" class="spice-engine-info hidden">
          <strong>Motores de simulação</strong>
          <ul>
            <li><b>WASM (ngspice offline):</b> roda no navegador, funciona em qualquer dispositivo, sem instalar nada.</li>
            <li><b>Bridge · ngspice:</b> ngspice nativo via Bridge Local (mais rápido, simulações grandes).</li>
            <li><b>Bridge · LTspice / QSPICE:</b> opcionais; exigem o executável configurado no computador por variáveis de ambiente (<code>SPICE_LTSPICE_CMD</code>, <code>SPICE_QSPICE_CMD</code>, <code>SPICE_QUX_CMD</code>) e Wine no Linux.</li>
            <li><b>Altair PSIM:</b> não suportado. Não há automação padrão devido à licença comercial/FlexNet e à dependência de GUI do Windows.</li>
          </ul>
        </div>
        <div id="spice-split-body" class="spice-split-body${state.rightOpen ? "" : " right-collapsed"}" style="--spice-split-pct:${state.splitPct}%;">
          <section class="spice-panel spice-left-pane" id="spice-left-pane">
            <div class="spice-right-tabs" style="align-items:center;gap:6px;">
              <button type="button" id="spice-netlist-toggle-btn" class="spice-btn${state.netlistOpen ? " is-active" : ""}" title="Mostrar/ocultar janela flutuante da Netlist" aria-pressed="${state.netlistOpen ? "true" : "false"}">Netlist</button>
              <div class="spice-sim-title-wrap">
                <input type="text" id="spice-sim-title-inp" class="spice-sim-title-inp"
                  value="${escapeHtml(current?.title || "Novo Circuito")}"
                  placeholder="Nome da simulação..."
                  title="Clique para editar o nome da simulação"
                  aria-label="Nome da simulação" />
              </div>
              <button type="button" data-spice-rtoggle="waveforms" class="spice-btn spice-icon-toggle" title="Waveforms" aria-label="Waveforms" aria-pressed="false">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="2 12 6 12 9 5 13 19 16 12 22 12"/></svg>
              </button>
              <button type="button" data-spice-rtoggle="log" class="spice-btn spice-icon-toggle" title="Log &amp; Métricas" aria-label="Log &amp; Métricas" aria-pressed="false">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="20" x2="6" y2="14"/><line x1="12" y1="20" x2="12" y2="6"/><line x1="18" y1="20" x2="18" y2="10"/></svg>
              </button>
            </div>
            <div id="spice-pane-sch" class="spice-right-content"></div>
          </section>
          <div class="spice-resizer" id="spice-split-resizer" aria-hidden="true"></div>
          <section class="spice-panel spice-right-pane">
            <div id="spice-pane-wf" class="spice-right-content"></div>
            <div id="spice-pane-log" class="spice-right-content spice-log-pane hidden">
              <div id="spice-errors-box" class="spice-errors-box hidden"></div>
              <div id="spice-op-box" class="spice-op-box hidden"></div>
              <pre id="spice-log-box" class="spice-log-box">(execute uma simulação para ver o log do ngspice)</pre>
            </div>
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
        <div id="spice-netlist-win" class="spice-float-win${state.netlistOpen ? "" : " hidden"}" role="dialog" aria-label="Netlist SPICE">
          <div id="spice-netlist-win-head" class="spice-float-head">
            <span>Netlist SPICE</span>
            <button type="button" id="spice-netlist-win-close" class="spice-btn" title="Fechar janela">✕</button>
          </div>
          <div id="spice-pane-netlist" class="spice-float-body"></div>
        </div>
        <div id="spice-examples-win" class="spice-float-win spice-examples-win${state.examplesOpen ? "" : " hidden"}" role="dialog" aria-label="Gerenciador de arquivos do SPICE">
          <div id="spice-examples-win-head" class="spice-float-head">
            <span class="files-win-title"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span>Gerenciador de arquivos</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-examples-win-close" class="spice-btn" title="Fechar janela">✕</button>
          </div>
          <div id="spice-pane-examples" class="spice-float-body"></div>
        </div>
        <div id="spice-models-win" class="spice-float-win spice-models-win${state.modelsOpen ? "" : " hidden"}" role="dialog" aria-label="Modelos">
          <div id="spice-models-win-head" class="spice-float-head">
            <span>Modelos &amp; Designs CAD</span>
            <button type="button" id="spice-models-win-close" class="spice-btn" title="Fechar janela">✕</button>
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
    document.getElementById("spice-engine-info-btn").onclick = () => {
      const box = document.getElementById("spice-engine-info");
      const open = box.classList.toggle("hidden") === false;
      document.getElementById("spice-engine-info-btn").setAttribute("aria-expanded", String(open));
    };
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
    bindFloatingWindowDrag("spice-netlist-win", "spice-netlist-win-head", "spice-netlist-win-close", () => setNetlistOpen(false));
    bindFloatingWindowDrag("spice-examples-win", "spice-examples-win-head", "spice-examples-win-close", () => setExamplesOpen(false));
    bindFloatingWindowDrag("spice-models-win", "spice-models-win-head", "spice-models-win-close", () => setModelsOpen(false));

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
    document.querySelectorAll("[data-spice-rtoggle]").forEach(b => {
      b.onclick = () => toggleRightPane(b.dataset.spiceRtoggle);
    });
    syncRightToggleButtons();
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
      const tplMatch = (current?.templateId && window.SpiceTemplates?.getById?.(current.templateId))
        || (current?.title && current.title !== "Novo Circuito" ? window.SpiceTemplates?.getById?.("rc_step") : null);
      if (tplMatch?.schematic) {
        initialSch = JSON.parse(JSON.stringify(tplMatch.schematic));
        if (current) current.schematic = initialSch;
      } else {
        initialSch = { components: [], wires: [] };
      }
    }
    schematic = window.SpiceSchematic?.mount(document.getElementById("spice-pane-sch"), {
      data: initialSch,
      onChange: () => {
        syncNetlistFromSchematic();
        scheduleSaveCircuit();
      },
      onSimulateSelection: (selData) => runSimulation({ schematicData: selData, isSelection: true })
    });
    makeEditorReadOnly();
    syncNetlistFromSchematic();

    waveforms = window.SpiceWaveforms?.mount(document.getElementById("spice-pane-wf"));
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
    bindResizer();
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
    return true;
  }

  window.SpiceStudio = {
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
    updateSendBoardButtonArrow
  };
})();
