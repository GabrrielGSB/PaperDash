/* =========================================================================
   SPICE Studio — spice-studio.js  (MVP — Fase 2)
   Integra editor de netlist, templates, motor WASM/Adapter, Waveform Viewer,
   tabela .op, log/erros traduzidos, persistência em IndexedDB e cache offline.
   Exposto em window.SpiceStudio.
========================================================================= */
(function () {
  "use strict";

  const PREFS_KEY = "paperdash_spice_prefs_v1";
  const DEFAULT_NETLIST = `* Filtro RC — Resposta ao Degrau (.tran)
V1 in 0 PULSE(0 5 0 1n 1n 5m 10m)
R1 in out 1k
C1 out 0 1u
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
    rightTab: "waveforms", // waveforms | log
    leftTab: "netlist",    // netlist | schematic
    mobileTab: "netlist",  // netlist | waveforms | log
    splitPct: 48,
    saveTimer: null
  };

  let editor = null;
  let schematic = null;
  let waveforms = null;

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

  async function loadCircuits() {
    if (typeof window.DB?.getAllCircuits !== "function") return;
    try {
      const list = await window.DB.getAllCircuits();
      state.circuits = Array.isArray(list) ? list.sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || ""))) : [];
      if (!state.circuits.length) {
        const initial = makeCircuitRecord("Filtro RC — Resposta ao Degrau", DEFAULT_NETLIST);
        await window.DB.saveCircuit(initial);
        state.circuits = [initial];
      }
      const lastId = readPrefs().lastCircuitId;
      const found = state.circuits.find(c => c.circuit_id === lastId);
      state.activeCircuitId = found ? found.circuit_id : state.circuits[0].circuit_id;
    } catch (e) {
      console.warn("SPICE Studio: falha ao carregar circuitos:", e);
    }
  }

  function activeCircuit() {
    return state.circuits.find(c => c.circuit_id === state.activeCircuitId) || null;
  }

  function scheduleSaveCircuit() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
      const c = activeCircuit();
      if (!c || typeof window.DB?.saveCircuit !== "function") return;
      if (editor) c.netlist = editor.getValue();
      if (schematic) c.schematic = schematic.getData();
      c.updated_at = new Date().toISOString();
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

  function renderLogAndOp(result) {
    const errsBox = document.getElementById("spice-errors-box");
    const opBox = document.getElementById("spice-op-box");
    const logBox = document.getElementById("spice-log-box");
    if (!errsBox || !opBox || !logBox) return;

    // Erros traduzidos
    const errs = result?.errors || [];
    if (errs.length) {
      errsBox.classList.remove("hidden");
      errsBox.innerHTML = errs.map((e, i) => `
        <div class="spice-err-card">
          <div class="spice-err-title">${escapeHtml(e.message)}</div>
          ${e.hint ? `<div class="spice-err-hint">${escapeHtml(e.hint)}</div>` : ""}
          ${e.action && e.action.type === "apply-preset"
            ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label)}</button>`
            : ""}
        </div>`).join("");
      errsBox.querySelectorAll(".spice-err-action").forEach(btn => {
        btn.onclick = () => {
          const err = errs[parseInt(btn.dataset.errIdx, 10)];
          if (err?.action?.preset && editor) editor.applyPreset(err.action.preset);
        };
      });
    } else {
      errsBox.classList.add("hidden");
      errsBox.innerHTML = "";
    }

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

  async function runSimulation() {
    if (state.running || !editor) return;
    const netlist = editor.getValue();
    const circ = activeCircuit();
    const sessionId = "sp_" + Date.now().toString(36);
    state.sessionId = sessionId;
    setRunningUI(true);
    setEngineStatus("Simulando...", "busy");

    try {
      const result = await window.SpiceEngineAdapter.run({
        sessionId,
        engine: state.engineMode,
        netlist,
        options: circ?.stepSweep ? { stepSweep: circ.stepSweep } : {},
        onProgress: (p) => { if (p?.detail) setEngineStatus(p.detail, "busy"); }
      });
      state.lastResult = result;
      renderLogAndOp(result);
      if (waveforms) waveforms.setResult(result, 0);

      if (result.ok) {
        setEngineStatus(`OK · ${result.engineUsed} · ${result.stats.totalPoints} pts · ${Math.round(result.stats.elapsedMs)} ms`, "ok");
        const hasOpOnly = result.plots.every(p => p.kind === "op");
        setRightTab(hasOpOnly ? "log" : "waveforms");
        if (window.innerWidth < 1024) setMobileTab(hasOpOnly ? "log" : "waveforms");
      } else {
        setEngineStatus(`Erro (${result.errors.length})`, "err");
        setRightTab("log");
        if (window.innerWidth < 1024) setMobileTab("log");
      }
    } catch (err) {
      if (err?.cancelled) {
        setEngineStatus("Cancelado", "idle");
      } else {
        setEngineStatus(err?.message || "Falha ao simular", "err");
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

  /* ---------------- Navegação interna de abas ---------------- */
  function setLeftTab(tab) {
    state.leftTab = tab;
    const nl = document.getElementById("spice-pane-netlist");
    const sc = document.getElementById("spice-pane-sch");
    document.querySelectorAll("[data-spice-ltab]").forEach(b => b.classList.toggle("is-active", b.dataset.spiceLtab === tab));
    if (nl) nl.classList.toggle("hidden", tab !== "netlist");
    if (sc) sc.classList.toggle("hidden", tab !== "schematic");
  }

  function generateFromSchematic() {
    if (!schematic || !window.SpiceNetlistGen) return;
    const c = activeCircuit();
    const res = window.SpiceNetlistGen.generate(schematic.getData(), {
      title: c?.title || "Esquemático PaperDash",
      directives: [".tran 10u 5m"]
    });
    if (editor) editor.setValue(res.netlist);
    scheduleSaveCircuit();
    if (res.errors.length || res.warnings.length) {
      setEngineStatus(`ERC: ${res.errors.length} erro(s), ${res.warnings.length} aviso(s)`, res.errors.length ? "err" : "busy");
      const msg = res.erc.map(e => `[${e.severity.toUpperCase()}] ${e.message}`).join("\n");
      renderLogAndOp({ log: msg, errors: res.errors.map(e => ({ code: e.code, message: e.message, hint: "" })), plots: [] });
    } else {
      setEngineStatus("Netlist gerada do esquemático", "ok");
    }
    setLeftTab("netlist");
  }

  function setRightTab(tab) {
    state.rightTab = tab;
    const wf = document.getElementById("spice-pane-wf");
    const lg = document.getElementById("spice-pane-log");
    document.querySelectorAll("[data-spice-rtab]").forEach(b => b.classList.toggle("is-active", b.dataset.spiceRtab === tab));
    if (wf) wf.classList.toggle("hidden", tab !== "waveforms");
    if (lg) lg.classList.toggle("hidden", tab !== "log");
    if (tab === "waveforms") waveforms?.resize();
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
            <select id="spice-circuit-sel" class="pd-select spice-topbar-sel" title="Circuito ativo"></select>
            <button type="button" id="spice-new-btn" class="spice-btn">+ Novo</button>
            <select id="spice-tpl-sel" class="pd-select spice-topbar-sel" title="Carregar exemplo">
              <option value="">Exemplos...</option>
              ${templates.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`).join("")}
            </select>
          </div>
          <div class="spice-topbar-group">
            <select id="spice-engine-sel" class="pd-select spice-topbar-sel" title="Motor de simulação">
              <option value="auto">Motor: Auto</option>
              <option value="wasm">Motor: WASM</option>
              <option value="bridge-ngspice">Motor: Bridge</option>
            </select>
            <button type="button" id="spice-run-btn" class="spice-btn spice-btn-primary" title="Ctrl+Enter">▶ Simular</button>
            <button type="button" id="spice-stop-btn" class="spice-btn spice-btn-danger hidden">■ Parar</button>
            <button type="button" id="spice-offline-btn" class="spice-btn" title="Baixar motor WASM para uso offline"></button>
            <button type="button" id="spice-offline-clear" class="spice-btn hidden" title="Limpar cache WASM">✕</button>
          </div>
        </header>

        <div class="spice-statusbar">
          <span id="spice-engine-status" class="spice-status-badge" data-tone="idle">Pronto</span>
          <div class="spice-mobile-tabs">
            <button type="button" data-spice-mtab="netlist" class="spice-tab-btn is-active">Netlist</button>
            <button type="button" data-spice-mtab="waveforms" class="spice-tab-btn">Gráfico</button>
            <button type="button" data-spice-mtab="log" class="spice-tab-btn">Log &amp; .op</button>
          </div>
        </div>

        <div id="spice-split-body" class="spice-split-body" style="--spice-split-pct:${state.splitPct}%;">
          <section class="spice-panel spice-left-pane" id="spice-left-pane">
            <div class="spice-right-tabs">
              <button type="button" data-spice-ltab="netlist" class="spice-tab-btn is-active">Netlist</button>
              <button type="button" data-spice-ltab="schematic" class="spice-tab-btn">Esquemático</button>
              <button type="button" id="spice-gen-netlist-btn" class="spice-btn" style="margin-left:auto;" title="Gerar netlist a partir do esquemático">→ Gerar Netlist</button>
            </div>
            <div id="spice-pane-netlist" class="spice-right-content"></div>
            <div id="spice-pane-sch" class="spice-right-content hidden"></div>
          </section>
          <div class="spice-resizer" id="spice-split-resizer" aria-hidden="true"></div>
          <section class="spice-panel spice-right-pane">
            <div class="spice-right-tabs">
              <button type="button" data-spice-rtab="waveforms" class="spice-tab-btn is-active">Waveforms</button>
              <button type="button" data-spice-rtab="log" class="spice-tab-btn">Log &amp; Métricas</button>
            </div>
            <div id="spice-pane-wf" class="spice-right-content"></div>
            <div id="spice-pane-log" class="spice-right-content spice-log-pane hidden">
              <div id="spice-errors-box" class="spice-errors-box hidden"></div>
              <div id="spice-op-box" class="spice-op-box hidden"></div>
              <pre id="spice-log-box" class="spice-log-box">(execute uma simulação para ver o log do ngspice)</pre>
            </div>
          </section>
        </div>
      </div>
    `;

    renderCircuitSelect();
    const engSel = document.getElementById("spice-engine-sel");
    engSel.value = state.engineMode;
    engSel.onchange = () => {
      state.engineMode = engSel.value;
      writePrefs({ engineMode: state.engineMode });
    };

    document.getElementById("spice-circuit-sel").onchange = (e) => {
      state.activeCircuitId = e.target.value;
      writePrefs({ lastCircuitId: state.activeCircuitId });
      const c = activeCircuit();
      if (c && editor) editor.setValue(c.netlist || "");
    };

    document.getElementById("spice-new-btn").onclick = async () => {
      const title = prompt("Nome do novo circuito:", "Novo Circuito");
      if (!title) return;
      const rec = makeCircuitRecord(title.trim(), DEFAULT_NETLIST);
      if (window.DB?.saveCircuit) await window.DB.saveCircuit(rec);
      state.circuits.unshift(rec);
      state.activeCircuitId = rec.circuit_id;
      writePrefs({ lastCircuitId: rec.circuit_id });
      renderCircuitSelect();
      editor?.setValue(rec.netlist);
    };

    document.getElementById("spice-tpl-sel").onchange = async (e) => {
      const tpl = window.SpiceTemplates?.getById(e.target.value);
      e.target.value = "";
      if (!tpl) return;
      const c = activeCircuit();
      if (c) {
        c.title = tpl.title;
        c.netlist = tpl.netlist;
        c.stepSweep = tpl.stepSweep || null;
        c.updated_at = new Date().toISOString();
        if (window.DB?.saveCircuit) await window.DB.saveCircuit(c);
        renderCircuitSelect();
      }
      editor?.setValue(tpl.netlist);
    };

    document.getElementById("spice-run-btn").onclick = runSimulation;
    document.getElementById("spice-stop-btn").onclick = stopSimulation;
    document.getElementById("spice-offline-btn").onclick = () => {
      if (state.status !== "downloading") downloadWasmForOffline().catch(() => {});
    };
    document.getElementById("spice-offline-clear").onclick = () => clearWasmCache();

    document.querySelectorAll("[data-spice-ltab]").forEach(b => {
      b.onclick = () => setLeftTab(b.dataset.spiceLtab);
    });
    document.getElementById("spice-gen-netlist-btn").onclick = generateFromSchematic;
    document.querySelectorAll("[data-spice-rtab]").forEach(b => {
      b.onclick = () => setRightTab(b.dataset.spiceRtab);
    });
    document.querySelectorAll("[data-spice-mtab]").forEach(b => {
      b.onclick = () => setMobileTab(b.dataset.spiceMtab);
    });

    editor = window.SpiceNetlistEditor?.mount(document.getElementById("spice-pane-netlist"), {
      value: current?.netlist || DEFAULT_NETLIST,
      onRun: runSimulation,
      onChange: scheduleSaveCircuit
    });

    schematic = window.SpiceSchematic?.mount(document.getElementById("spice-pane-sch"), {
      data: current?.schematic || { components: [], wires: [] },
      onChange: scheduleSaveCircuit
    });

    waveforms = window.SpiceWaveforms?.mount(document.getElementById("spice-pane-wf"));
    if (state.lastResult) {
      waveforms?.setResult(state.lastResult, 0);
      renderLogAndOp(state.lastResult);
    }

    bindResizer();
    updateOfflineButton();
    refreshWasmStatus().then(updateOfflineButton);
  }

  function onLayoutResize() {
    waveforms?.resize();
  }

  window.SpiceStudio = {
    renderWorkspace,
    onLayoutResize,
    runSimulation,
    stopSimulation,
    downloadWasmForOffline,
    clearWasmCache,
    refreshWasmStatus
  };
})();
