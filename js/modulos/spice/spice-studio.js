/* =========================================================================
   SPICE Studio — spice-studio.js  (MVP — Fase 2)
   Integra editor de netlist, templates, motor WASM/Adapter, Waveform Viewer,
   tabela .op, log/erros traduzidos, persistência em IndexedDB e cache offline.
   Exposto em window.SpiceStudio.
========================================================================= */
(function () {
  "use strict";

  // Partes sem estado, carregadas antes
  const {
    DEFAULT_NETLIST, approxMB, readPrefs, writePrefs, currentPaperRef, makeCircuitRecord, saveActiveToLocalStorage,
    readActiveFromLocalStorage, ENGINE_NAMES, ENGINE_MISSING_CODES, extractDirectiveLines, LIVE_VALUES, partSets,
    pinsKey
  } = window.SpiceStudioData;
  const {
    setEngineStatus, showFallbackBanner, hideFallbackBanner, makeEditorReadOnly, setSelect, syncTitleInput, PANEL_WINS,
    panelButtons, flyPanel, placePanelWindow, closeImportJsonModal, openImportJsonModal, updateSendBoardButtonArrow
  } = window.SpiceStudioUi;
  const { topIcon, statusErrorsHtml, OP_TABLE_HTML, opRowsHtml, cornerHtml, workspaceHtml } = window.SpiceStudioHtml;

  let _unloadBound = false;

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
  let bench = null; // a bancada 3D (js/modulos/spice/3d), criada no primeiro uso
  let benchCircuit = null; // o circuito que está nela
  let waveforms = null;
  let arduinoCode = null, arduinoRegs = null, arduinoMem = null; // janelas do Arduino (js/modulos/spice/arduino)
  let regWatch = []; // registradores e variáveis postos nas Formas de onda
  let live = null; // simulação em tempo real: { ctl, circuit, nets, netlist, ... }
  let probeMap = null; // consultas das pontas de prova; refeitas quando o esquemático muda
  let examplesExplorer = null;
  let modelsExplorer = null;
  let floatZ = 950;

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

  // O circuito aberto está na bancada 3D? E quem desenha o circuito agora: a bancada ou o esquemático
  const in3d = () => !!bench && activeCircuit()?.view === "3d" && benchCircuit === state.activeCircuitId;
  const sheet = () => (in3d() ? bench : schematic);

  function flushSaveCircuit() {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    const c = activeCircuit();
    if (!c) return;
    if (editor) c.netlist = editor.getValue();
    keepDrawing(c);
    if (isUntouched(c)) return;
    c.updated_at = new Date().toISOString();
    saveActiveToLocalStorage(c);
    if (typeof window.DB?.saveCircuit === "function") {
      try { window.DB.saveCircuit(c); } catch (e) { console.warn(e); }
    }
  }

  // O que está desenhado, nas duas vistas, passa para o registro do circuito
  function keepDrawing(c) {
    if (schematic) c.schematic = schematic.getData();
    if (bench && benchCircuit === c.circuit_id) c.scene3d = bench.getScene();
  }

  // O circuito vazio da abertura só é gravado depois de receber alguma coisa
  function isUntouched(c) {
    if (c.circuit_id !== state.blankId) return false;
    if (!c.schematic?.components?.length && !c.schematic?.wires?.length && !c.scene3d?.components?.length && !c.scene3d?.jumpers?.length && c.title === "Novo Circuito") return true;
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
      keepDrawing(cNow);
      if (isUntouched(cNow)) return;
      cNow.updated_at = new Date().toISOString();
      saveActiveToLocalStorage(cNow);
    }
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
      const c = activeCircuit();
      if (!c || typeof window.DB?.saveCircuit !== "function") return;
      if (editor) c.netlist = editor.getValue();
      keepDrawing(c);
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
    statusErrs.innerHTML = statusErrorsHtml(list);
    // Na bancada, clicar no aviso mostra a peça
    if (in3d()) statusErrs.querySelectorAll(".spice-status-err-item").forEach((el, i) => { if (list[i]?.refDes) { el.style.cursor = "pointer"; el.onclick = () => bench.focusPart(list[i].refDes); } });
    statusErrs.querySelectorAll(".spice-err-action").forEach(btn => {
      btn.onclick = () => {
        const err = list[parseInt(btn.dataset.errIdx, 10)];
        if (err?.action?.type === "open-models") setModelsOpen(true);
        else if (err?.action?.type === "use-live") { sheet()?.useLive(); startLive(); }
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
      opBox.innerHTML = OP_TABLE_HTML;
      const tbody = document.getElementById("spice-op-tbody");
      const filterInp = document.getElementById("spice-op-filter");
      const drawRows = (q) => {
        const needle = String(q || "").trim().toLowerCase();
        tbody.innerHTML = opRowsHtml(entries, needle);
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

  function syncNetlistFromSchematic(opts = {}) {
    if (!schematic || !editor) return null;
    const c = activeCircuit();
    if (in3d()) return syncNetlistFrom3D(c);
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

  // Na bancada, quem gera é ela: os nós saem dos furos, e o resto é o mesmo do esquemático
  function syncNetlistFrom3D(c) {
    refreshArduino(null);
    const empty = !bench.store.scene.components.length;
    const res = empty ? { netlist: "", errors: [], warnings: [], erc: [], pinNets: {} } : bench.generate({ title: c?.title || "Bancada PaperDash", netHints: live?.nets });
    editor.setValue(res.netlist);
    c.netlist = res.netlist;
    // Montando, quase todo pino está solto: só o curto na fonte é avisado na hora
    const short = res.erc.filter((e) => e.code === "SOURCE_SHORT");
    if (short.length || state.shortShown) renderStatusErrors(short);
    state.shortShown = short.length > 0;
    return res;
  }

  // Avisos de montagem ao simular. Devolve falso se algo impede a simulação
  function checkBench(res) {
    if (!in3d() || !res) return true;
    if (!res.netlist) { setEngineStatus("Bancada vazia", "err"); renderStatusErrors([{ message: "A placa está vazia.", hint: "Ponha uma fonte e um componente antes de simular." }]); return false; }
    if (res.errors.length) { setEngineStatus("Há um problema na montagem", "err"); renderStatusErrors(res.errors); bench.showWarnings(); return false; }
    const loose = res.warnings.filter((e) => e.code !== "GROUND_ASSUMED"), ground = res.warnings.find((e) => e.code === "GROUND_ASSUMED");
    renderStatusErrors(loose);
    bench.showWarnings();
    if (!loose.length && ground && !state.groundTold) { state.groundTold = true; if (typeof showToast === "function") showToast(`O − de ${ground.refDes} é o terra (0 V).`, "info"); }
    return true;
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
    if (!isSelection && in3d() && !checkBench(syncNetlistFromSchematic())) return;
    if (!isSelection && liveControl()) return startLive();
    if (!isSelection && arduinoOf()) {
      setEngineStatus("A placa pede o tempo real", "err");
      return renderStatusErrors([{ message: "A placa com programa só roda na análise Tempo real.", hint: "Nas outras, o circuito é calculado sem ele.", action: { type: "use-live", label: "Usar tempo real" } }]);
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
      const data = isSelection ? runOpts.schematicData : sheet()?.getData?.() || { components: [], wires: [] };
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

  const liveControl = (data = sheet()?.getData?.()) => (data?.components || []).find(c => c.kind === "sim_control" && c.analysisType === "live");

  const arduinoOf = (data = sheet()?.getData?.()) => (data?.components || []).find(c => window.SpiceSymbols.isBoard(c)) || null;

  /* O que a tela está usando e o motor precisa guardar: valores ao vivo do esquemático (ou etiquetas,
     limites e leitura ao apontar na bancada), lâmpadas e as curvas do gráfico aberto. O resto não é
     guardado: cada curva custa armazenamento, parse e cópia a cada pedaço */
  function liveWant(data, res) {
    const probes = window.SpiceProbe.create(data, res.pinNets), mode = readPrefs().liveValues || "v";
    const want = { nets: new Set(), currents: new Set(), traces: new Set() };
    const add = (needs) => { for (const k of Object.keys(want)) for (const v of needs?.[k] || []) want[k].add(v); };
    const lamps = probes.lamps();
    for (const l of lamps) add(l.needs);
    let anchors = [];
    if (in3d()) {
      // Na bancada, etiqueta de cada nó, limite de cada peça e o valor ao apontar podem pedir qualquer um
      for (const net of Object.values(res.pinNets)) if (net && net !== "0") want.nets.add(net);
      for (const c of data.components || []) want.currents.add(c.id);
    } else if (mode !== "off") {
      anchors = probes.anchors(mode === "vi");
      for (const a of anchors) add(a.needs);
    }
    if (state.waveformsOpen) add(waveforms?.probesNeeds());
    return { want, probes, anchors, lamps };
  }

  // O que vai para o motor, a partir do esquemático de agora
  function liveCircuit() {
    const res = syncNetlistFromSchematic(), data = sheet().getData(), control = liveControl(data);
    if (!res?.netlist || !control) return null;
    const from = {};
    if (live) {
      const known = new Set(Object.values(live.nets));
      for (const [pin, net] of Object.entries(res.pinNets)) if (net !== "0" && !known.has(net) && live.nets[pin] && live.nets[pin] !== "0") from[net] = live.nets[pin];
    }
    const uno = arduinoOf(data), { want, probes, anchors, lamps } = liveWant(data, res);
    let save = window.SpiceProbe.liveSaves(res.netlist, data.components, res.pinNets, want);
    // Lista vazia para o motor quer dizer "guarde tudo": sem nada pedido, guarda um nó só
    if (!save.length) { const net = Object.values(res.pinNets).find((n) => n && n !== "0" && /^\w+$/.test(n)); save = [`v(${net ? net.toLowerCase() : "0"})`]; }
    return {
      res, data, control, uno, probes, anchors, lamps, saveKey: save.join(" "),
      run: { ...(uno && res.arduino ? { arduino: { hex: uno.hex, ...res.arduino, fast: !!uno.fast, faithful: !!uno.pwmFaithful, probed: in3d() || (state.waveformsOpen && waveforms && [...waveforms.probesNeeds().nets, ...waveforms.probesNeeds().currents].length) ? true : [], eeprom: uno.eeprom && window.ArduinoMemory.fromBase64(uno.eeprom) } } : {}), netlist: res.netlist, maxStep: Number(/^\.tran\s+(\S+)/im.exec(res.netlist)?.[1]) || 1e-3, uic: control.liveUic !== false, save, from }
    };
  }

  // A tela passou a pedir outras curvas (ponta de prova aberta, valores ao vivo, janela do gráfico):
  // o motor recomeça do estado em que está, guardando o conjunto novo, sem parar a simulação
  function refreshLiveSaves() {
    if (!live) return;
    const c = liveCircuit();
    const pwmKey = JSON.stringify([c?.run.arduino?.faithful, c?.run.arduino?.probed]);
    if (!c || (c.saveKey === live.saveKey && pwmKey === live.pwmKey)) return;
    live.saveKey = c.saveKey;
    live.pwmKey = pwmKey;
    live.nets = c.res.pinNets;
    live.netlist = c.res.netlist;
    refreshLiveAnchors(c.data, c);
    live.ctl.update(c.run);
  }

  let preparing = false;
  async function startLive() {
    if (!window.SpiceLive || !window.SpiceProbe || live || preparing) return;
    const board = arduinoOf();
    if (board && !window.ArduinoCode.ready(board)) { // código novo: compila antes
      preparing = true;
      const opened = state.activeCircuitId;
      setEngineStatus("Compilando o programa...", "busy");
      let ok = false;
      try { ok = await arduinoCode?.compile(); } finally { preparing = false; }
      if (!ok) { setPanelOpen("arduinoCode", true); setEngineStatus("O programa não compilou", "err"); }
      if (!ok || opened !== state.activeCircuitId || live) return;
    }
    if (board && !board.hex && board.hexFrom) { // exemplo do ESP32: o programa pronto é lido agora
      preparing = true;
      const opened = state.activeCircuitId;
      setEngineStatus("Lendo o programa do exemplo...", "busy");
      try { const hex = await window.Esp32Chips.sample(board.hexFrom); if (opened === state.activeCircuitId) setArduino({ hex, hexFrom: undefined }); }
      catch (err) { setEngineStatus("Falta o programa do exemplo", "err"); return renderStatusErrors([{ message: err.message }]); }
      finally { preparing = false; }
      if (opened !== state.activeCircuitId || live) return;
    }
    const circuit = activeCircuit()?.circuit_id;
    if (state.simulated?.circuit !== circuit) waveforms?.clearProbes();
    const c = liveCircuit();
    if (!c) return;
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
      onParts: (parts) => { if (live) sheet()?.setDisplays(parts); },
      onPause: (paused) => { if (!live) return; live.paused = paused; if (!paused) resumedArduino(); paintLive(ctl.status(), true); syncLiveUI(); }
    } });
    live = { arduino: !!c.run.arduino, board: c.res.arduino?.board, pins: pinsKey(c.res.arduino), sets: partSets(c.res.arduino), hex: c.uno?.hex, hot: "", ctl, circuit, nets: c.res.pinNets, netlist: c.res.netlist, saveKey: c.saveKey, shell: document.getElementById("spice-studio-shell"), painted: 0, lit: 0, paused: false, timer: null };
    state.running = true;
    state.simulated = { netlist: editor.getValue().trim(), data: null, circuit, nets: c.res.pinNets };
    state.lastResult = { ok: true, engineUsed: "ngspice (tempo real)", plots: [ctl.plot()], log: "Simulação em tempo real.", errors: [], warnings: [], stats: { totalPoints: 0, elapsedMs: 0 } };
    probeMap = null;
    renderLogAndOp(state.lastResult);
    checkBench(c.res);
    refreshLiveAnchors(c.data, c);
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
    for (const place of [schematic, bench]) { place?.setLiveValues([]); place?.setLamps([]); place?.setDisplays([]); }
    bench?.setReadings(null);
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
      sheet().setLamps(live.lamps.map(l => ({ id: l.id, part: l.part, level: l.level(recent), rgb: live.rgb })));
    }
    if (!force && now - live.painted < 125) return;
    live.painted = now;
    const fmt = (v, unit) => window.SpiceUtils.formatSI(Math.abs(v) < 1e-12 ? 0 : v, unit, 3), tail = live.ctl.plot(3);
    sheet().setLiveValues(live.anchors.map(a => {
      const w = a.compute(tail), v = w?.re[w.re.length - 1];
      if (!Number.isFinite(v)) return { ...a, text: "" };
      if (!a.arrows) return { ...a, text: fmt(v, a.unit) };
      // A seta diz o sentido, então o número vai sem sinal; abaixo de 1 nA é só ruído do cálculo
      return { ...a, text: Math.abs(v) < 1e-9 ? "0 A" : `${a.arrows[v > 0 ? 0 : 1]} ${fmt(Math.abs(v), "A")}` };
    }));
    if (in3d()) bench.setReadings({ probes: live.probes, nets: live.nets, mode: readPrefs().liveValues || "v", paused: !!live.paused, now: tail, recent: live.ctl.recent(0.25 * Math.min(status.speed, status.rate || status.speed)) }); // um quarto de segundo de relógio, para a média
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

  function refreshLiveAnchors(data, c) {
    const mode = readPrefs().liveValues || "v", probes = c?.probes || window.SpiceProbe.create(data, live.nets);
    live.anchors = c ? c.anchors : mode === "off" ? [] : probes.anchors(mode === "vi");
    live.lamps = c ? c.lamps : probes.lamps();
    live.probes = probes;
    if (!live.lamps.length) sheet().setLamps([]);
  }

  // O esquemático mudou com a simulação andando
  function updateLive() {
    if (!live) return;
    if (live.circuit !== state.activeCircuitId) { stopLive(""); syncNetlistFromSchematic(); return; }
    const c = liveCircuit();
    if (!c) return stopLive();
    if (live.arduino !== !!c.run.arduino || live.board !== c.res.arduino?.board) { stopLive(""); return startLive(); } // o Arduino entrou ou saiu: é outro motor
    const pins = pinsKey(c.res.arduino), changed = c.res.netlist !== live.netlist || pins !== live.pins || c.saveKey !== live.saveKey;
    live.pins = pins;
    live.nets = c.res.pinNets;
    live.netlist = c.res.netlist;
    live.saveKey = c.saveKey;
    state.simulated.netlist = editor.getValue().trim();
    probeMap = null;
    refreshLiveAnchors(c.data, c);
    const speed = Number(c.control.liveSpeed) || 1;
    if (speed !== live.ctl.status().speed) live.ctl.setSpeed(speed);
    syncLiveUI();
    if (c.res.errors.length) renderStatusErrors(c.res.errors.map(e => ({ message: e.message }))); else renderStatusErrors(in3d() && state.strains || []); // quem passou do limite continua avisado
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
    const pwmBtn = bar.querySelector("[data-live-pwm-faithful]");
    pwmBtn.hidden = !live.arduino;
    pwmBtn.textContent = arduinoOf()?.pwmFaithful ? "PWM fiel" : "PWM médio";
    bar.dataset.paused = String(live.paused);
    setSelect(bar.querySelector("[data-live-speed]"), String(Number(liveControl()?.liveSpeed) || 1));
    bar.querySelector("[data-live-values]").textContent = LIVE_VALUES[readPrefs().liveValues || "v"];
  }

  function bindLiveBar() {
    const bar = document.getElementById("spice-live-bar");
    if (!bar) return;
    bar.querySelector("[data-live-speed]").onchange = (e) => { const c = liveControl(); if (c) sheet().setSimControl(c.id, { liveSpeed: Number(e.target.value) }); };
    bar.querySelector("[data-live-mode]").onclick = () => {
      const fast = !arduinoOf()?.fast;
      setArduino({ fast: fast || undefined });
      live?.ctl.order({ act: "mode", fast });
      syncLiveUI();
    };
    bar.querySelector("[data-live-pwm-faithful]").onclick = () => {
      const faithful = !arduinoOf()?.pwmFaithful;
      setArduino({ pwmFaithful: faithful || undefined });
      live?.ctl.order({ act: "pwm", faithful });
      syncLiveUI();
    };
    bar.querySelector("[data-live-values]").onclick = () => {
      const order = Object.keys(LIVE_VALUES), at = order.indexOf(readPrefs().liveValues || "v");
      writePrefs({ liveValues: order[(at + 1) % order.length] });
      if (!live) return;
      refreshLiveAnchors(sheet().getData());
      refreshLiveSaves();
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
    if (!sheet()?.setArduino(patch)) return;
    scheduleSaveCircuit();
    if (patch.hex && live?.arduino && patch.hex !== live.hex) { live.hex = patch.hex; bootArduino(patch.hex); } // compilado com tudo rodando
    if (patch.hex) breaksChanged();
  }
  /* As linhas do código vão junto: uma parada em linha sem código vale na próxima que tiver. Se o código mudou e ainda não foi
     compilado, a linha é a do texto que está rodando (live.source) */
  function sendBreaks() {
    if (!live?.arduino) return;
    const uno = arduinoOf(), src = uno?.symbols?.src, D = window.ArduinoDwarf, built = uno && { ...uno, style: uno.hexStyle }, code = window.ArduinoCode.codeOf(built); // no ESP32, as linhas são as do estilo compilado
    if (live.linesOf !== uno?.hex) { live.linesOf = uno?.hex; live.source = window.ArduinoCode.ready(built) ? code : null; live.ctl.order({ act: "lines", lines: !src ? null : window.SpiceSymbols.getSymbol(uno.kind).esp ? src.map : D.tables(src, window.AvrChips.ofPart(uno).flash / 2) }); }
    const list = (uno?.breaks || []).filter(b => b.on && (b.type !== "line" || b.style === uno.hexStyle)).map(b => (b.type === "line" ? { ...b, line: D.lineWithCode(src, live.source == null || live.source === code ? b.line : window.ArduinoBreaks.shift([b], code, live.source)[0].line) } : b)).filter(b => b.type !== "line" || b.line);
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
    if (!liveControl()) { schematic.useLive(); if (typeof showToast === "function") showToast("A análise passou para Tempo real, a única em que a placa roda.", "info"); }
    startLive();
  }

  // Os botões do Arduino só aparecem com um no esquemático
  let arduinoCircuit = null;
  function refreshArduino(data) {
    const uno = arduinoOf(data);
    document.querySelectorAll('[data-spice-rtoggle="arduinoCode"], [data-spice-rtoggle="registers"], [data-spice-rtoggle="memory"]').forEach(b => b.classList.toggle("hidden", !uno));
    if (uno) {
      const sym = window.SpiceSymbols.getSymbol(uno.kind), name = window.ArduinoCode.boardName(uno);
      document.querySelectorAll("[data-board]").forEach(b => { b.textContent = sym.esp ? name : sym.prefix; });
      document.querySelectorAll("[data-board-title]").forEach(b => { b.textContent = `${b.dataset.boardTitle} do ${name}`; });
    }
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
  function showChipState({ hot, held, clash, over = [], fault, rgb, averaged = [] }) {
    if (live) live.rgb = rgb;
    const badge = document.querySelector("#spice-live-bar [data-live-pwm]");
    if (badge) {
      badge.hidden = !averaged.length;
      badge.textContent = averaged.map(([pin, hz, duty]) => `PWM médio: ${pin.toUpperCase()} ${(hz / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kHz · ${Math.round(duty * 100)}%`).join(" · ");
    }
    if (live && live.held !== held) { live.held = held; const bar = document.querySelector("#spice-live-bar [data-live-reset]"); if (bar) bar.hidden = !held; }
    const esp = !!window.SpiceSymbols.getSymbol(arduinoOf()?.kind)?.esp, list = (all, unit) => all.map(([p, a]) => `${/^\d/.test(p) ? "GPIO " : ""}${p.toUpperCase()}: ${window.SpiceUtils.formatSI(Math.abs(a), unit, 2)}`).join(" · ");
    const text = clash ? "AREF" : fault ? "parou" : over.length ? list(over, "V") : esp ? list(hot, "A") : hot.map(([p, a]) => `${p.toUpperCase().replace(/^D/, "Pino ")}: ${window.SpiceUtils.formatSI(Math.abs(a), "A", 2)}`).join(" · ");
    if (!live || (!text && !live.hot) || (text && live.hot && performance.now() - live.hotAt < 1000)) return;
    live.hot = text; live.hotAt = performance.now();
    renderStatusErrors(clash ? [{ message: "Tensão no AREF com o programa usando a referência de 5 V ou de 1,1 V.", hint: "Na placa de verdade, isso pode queimar o chip. Chame analogReference(EXTERNAL) antes do primeiro analogRead." }] : !text ? [] : fault ? [{ message: `O emulador do ESP32 parou: ${fault}`, hint: "O circuito segue sem o programa. Clique em Reiniciar ou compile de novo." }] : over.length ? [{ message: `Tensão demais no ESP32. ${text}.`, hint: "Os pinos dele aguentam 3,3 V: com 5 V, a placa de verdade queimaria. Use um divisor de tensão." }] : text ? [{ message: `Corrente demais no ${esp ? "ESP32" : "Arduino"}. ${text}.`, hint: "Um pino aguenta 40 mA: na placa de verdade, ele queimaria. Ponha um resistor." }] : []);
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
    const on = waveforms.toggleProbe({ key: curve.key, label: curve.label, unit: "", needs: {}, compute: (plot) => ({ re: plot.traces[curve.key]?.data || new Float64Array(plot.xData.length).fill(NaN), im: null }) });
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
      probeMap ||= window.SpiceProbe.create(state.simulated.data || sheet().getData(), state.simulated.nets);
      const found = probeMap.describe(target, mode, point);
      if (!found || found.reason) return found;
      if (!found.compute(state.lastResult.plots[0]) && !live) return { reason: mode === "p" && state.lastResult.plots[0].isComplex ? "Potência só na análise no tempo" : `O motor não entregou esta ${{ v: "tensão", i: "corrente", p: "potência" }[mode]}` };
      return { ...found, on: waveforms.hasProbe(found.key), color: waveforms.probeColor(found.key) };
    },
    toggle(found) {
      waveforms.toggleProbe({ key: found.key, label: found.label, unit: found.unit, compute: found.compute });
    }
  };

  // Na bancada, as curvas saem do menu da peça ou do furo, e a janela do gráfico abre sozinha
  const benchProbe = {
    ready() {
      const plot = state.lastResult?.plots?.[0];
      return !!(waveforms && window.SpiceProbe && plot && plot.kind !== "op" && plot.xData?.length && state.simulated?.netlist === editor?.getValue?.().trim());
    },
    describe: (target, mode) => schematicProbe.describe(target, mode, { x: 0, y: 0 }),
    toggle(found) { if (!state.waveformsOpen) setPanelOpen("waveforms", true); schematicProbe.toggle(found); }
  };

  /* ---------------- Formas de onda, Log e Netlist: janelas soltas que saem do botão e voltam para ele ---------------- */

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
    if (name === "waveforms" && was !== !!open) refreshLiveSaves(); // gráfico aberto pede as curvas dele; fechado, solta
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

  const bindCornerButtons = () => document.querySelectorAll("[data-spice-rtoggle]").forEach(b => {
    b.onclick = () => setPanelOpen(b.dataset.spiceRtoggle, !state[PANEL_WINS[b.dataset.spiceRtoggle].open]);
  });

  /* ---------------- Vista 2D | 3D ----------------
     Cada circuito guarda um esquemático e uma bancada, independentes; view diz qual está aberto e é simulado.
     Os arquivos da bancada (js/modulos/spice/3d) só são carregados no primeiro uso */
  function closeBench() {
    bench?.dispose();
    bench = benchCircuit = null;
  }

  function setCircuitScene(c, from) {
    delete c.scene3d;
    delete c.view;
    if (from.scene3d) c.scene3d = JSON.parse(JSON.stringify(from.scene3d));
    if (from.scene3d && from.view === "3d") c.view = "3d";
    benchCircuit = null;
  }

  const benchCorner = () => `${cornerHtml()}<button type="button" data-full class="board-fullscreen-btn spice-corner-btn" title="Tela cheia do SPICE Studio" aria-label="Tela cheia do SPICE Studio"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>`;

  // Põe na tela a vista pedida, com o circuito aberto. Não grava nada
  async function showView(view) {
    const flat = document.getElementById("spice-pane-sch"), deep = document.getElementById("spice-pane-3d"), circuit = activeCircuit();
    if (!flat || !deep || !circuit) return;
    const want3d = view === "3d";
    if (want3d && (!bench || benchCircuit !== circuit.circuit_id)) {
      if (!bench) {
        let make;
        try { make = (await import("./3d/spice-3d-editor.js")).createEditor; } catch (error) {
          console.error(error);
          delete circuit.view;
          if (typeof showToast === "function") showToast("Não foi possível carregar a bancada 3D. Verifique a internet e tente de novo.", "error");
          return showView("2d");
        }
        if (!deep.isConnected || activeCircuit() !== circuit) return;
        deep.classList.remove("hidden");
        bench = make(deep, {
          scene: circuit.scene3d, dark: document.documentElement.classList.contains("dark"), corner: benchCorner(), drawer: readPrefs().benchDrawer !== false,
          toast: (text, tone) => { if (typeof showToast === "function") showToast(text, tone); },
          probe: benchProbe,
          live: () => (live ? { paused: !!live.paused } : null),
          schematic: () => schematic?.getData?.() || null,
          onSimulate: () => runSimulation(),
          onFlat: () => setView("2d"),
          onAnalysis: (control, save) => schematic?.editSim(control, save),
          miniature: () => schematic?.snapshot?.() || null,
          miniOpen: readPrefs().benchMini !== false,
          onMini: (open) => writePrefs({ benchMini: open }),
          onStrain: (over) => { state.strains = over.map(({ id, text }) => ({ message: text, refDes: id })); if (in3d()) renderStatusErrors(state.strains); },
          onDrawer: (open) => writePrefs({ benchDrawer: open }),
          onChange: () => {
            if (!in3d()) return;
            onDrawingChange();
          }
        });
        deep.querySelector("[data-full]").onclick = () => flat.querySelector('[data-role="fullscreen-fab"]')?.click();
        bindCornerButtons();
        syncRightToggleButtons();
      } else {
        benchCircuit = null; // enquanto troca, nada disto é mudança da pessoa
        bench.setScene(circuit.scene3d);
      }
      benchCircuit = circuit.circuit_id;
    }
    flat.classList.toggle("hidden", want3d);
    deep.classList.toggle("hidden", !want3d);
    if (want3d) bench.appear();
    document.querySelectorAll("[data-spice-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.spiceView === (want3d ? "3d" : "2d"))));
    probeMap = null;
  }

  // A pessoa trocou de vista
  async function setView(view) {
    const c = activeCircuit();
    if (!c || (c.view === "3d" ? "3d" : "2d") === view) return;
    stopLive("");
    keepDrawing(c);
    if (view === "3d") c.view = "3d"; else delete c.view;
    await showView(view);
    renderStatusErrors([]);
    syncNetlistFromSchematic();
    setEngineStatus(in3d() ? "Bancada 3D" : "Esquemático 2D", "idle");
    scheduleSaveCircuit();
  }

  // O desenho mudou, em qualquer das vistas
  function onDrawingChange() {
    probeMap = null;
    if (live) { // junta as mudanças de um arrasto numa troca só
      clearTimeout(live.timer);
      live.timer = setTimeout(updateLive, 120);
    } else syncNetlistFromSchematic();
    scheduleSaveCircuit();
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

    closeBench(); // a tela é refeita: a bancada volta no fim, com o que estava guardado
    main.innerHTML = workspaceHtml(state, current);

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
      if (activeCircuit()?.view === "3d") rec.view = "3d"; // continua na vista em que a pessoa estava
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
      await showView(rec.view);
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
      const schData = schematic?.getData?.() || { components: [], wires: [] }, scene3d = bench && benchCircuit === state.activeCircuitId ? bench.getScene() : activeCircuit()?.scene3d;
      if (!schData.components?.length && !scene3d?.components?.length) {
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
        ...(scene3d?.components?.length ? { scene3d, ...(in3d() ? { view: "3d" } : {}) } : {}),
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
      if (window.isNavTabHidden?.("lousa")) return showToast("A Lousa está oculta. Ative-a em Configurações para enviar.", "info");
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
        onClose: () => setModelsOpen(false),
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
        onCreateFromSchematic: (onSaved) => window.SpiceSubcircuit?.open({ source: () => schematic?.getData?.() || {}, name: activeCircuit()?.title || "", onSaved }),
        onModelsChanged: () => {
          schematic?.refreshPalette?.();
          syncNetlistFromSchematic();
        }
      });
    }

    examplesExplorer = window.SpiceExamplesExplorer?.mount(document.getElementById("spice-pane-examples"), {
      onLoadExample: async (file, options) => {
        if (!file) return;
        stopLive(""); // é o mesmo circuito com outro desenho: a placa seguiria com o programa antigo
        const schData = file.schematic ? JSON.parse(JSON.stringify(file.schematic)) : { components: [], wires: [] };
        const c = activeCircuit();
        if (c) {
          c.title = file.name || "Exemplo";
          c.templateId = file.templateId || null;
          c.netlist = file.netlist || "";
          c.schematic = schData;
          setCircuitScene(c, file);
          c.stepSweep = file.stepSweep || null;
          c.updated_at = new Date().toISOString();
        }
        syncTitleInput(file.name || "Exemplo");
        schematic?.setData?.(schData);
        await showView(c?.view);
        syncNetlistFromSchematic({ directives: extractDirectiveLines(file.netlist || "") });
        if (c) {
          saveActiveToLocalStorage(c);
          if (window.DB?.saveCircuit) await window.DB.saveCircuit(c);
        }
        renderCircuitSelect();
        if (!options?.keepOpen) setExamplesOpen(false);
        setEngineStatus(`Exemplo carregado: ${file.name}`, "ok");
        if (typeof showToast === "function") showToast(`Exemplo "${file.name}" carregado.`, "info");
      },
      onStartNewSimulation: async () => {
        stopLive("");
        const c = activeCircuit();
        if (c) {
          c.title = "Nova Simulação";
          delete c.scene3d;
          benchCircuit = null;
          c.schematic = { components: [], wires: [] };
          c.stepSweep = null;
        }
        syncTitleInput("Nova Simulação");
        schematic?.setData?.({ components: [], wires: [] });
        await showView(c?.view);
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
      onChange: onDrawingChange,
      live: () => !!live && !live.paused,
      onArduino: onArduinoMenu,
      // Ao lado do botão de configurações
      cornerHtml: cornerHtml(),
      probe: schematicProbe,
      onSimulateSelection: (selData) => runSimulation({ schematicData: selData, isSelection: true })
    });
    bindCornerButtons();
    mountArduino();
    syncRightToggleButtons();
    bindLiveBar();
    makeEditorReadOnly();
    syncNetlistFromSchematic();

    const simulatedProbe = () => (state.simulated && window.SpiceProbe ? (probeMap ||= window.SpiceProbe.create(state.simulated.data || sheet().getData(), state.simulated.nets)) : null);
    waveforms = window.SpiceWaveforms?.mount(document.getElementById("spice-pane-wf"), {
      keep: waveforms?.keep(),
      names: () => simulatedProbe()?.names(),
      resolve: (plot, ref) => simulatedProbe()?.resolve(plot, ref),
      resolveNeeds: (ref) => simulatedProbe()?.resolveNeeds(ref),
      onProbesChanged: () => refreshLiveSaves(),
      emptyHint: () => (in3d() ? "Clique com o botão direito em uma peça ou em um furo da bancada e escolha a curva." : "")
    });
    document.querySelectorAll("[data-spice-view]").forEach((b) => { b.onclick = () => setView(b.dataset.spiceView); });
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
    if (current?.view === "3d") showView("3d").then(() => syncNetlistFromSchematic());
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
    await showView(rec.view);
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
    if (schData.components?.length || in3d()) syncNetlistFromSchematic();
    if (bench && benchCircuit === c.circuit_id) c.scene3d = bench.getScene();
    return { ...c, title: getCurrentSimTitle(c.title || "Circuito"), schematic: schData, netlist: editor?.getValue?.() || c.netlist || "" };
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
      if (typeof switchTab === "function") switchTab("lousa");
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
    if (document.getElementById("spice-pane-3d")) await showView(found.view);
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
        return fs.files.map(f => this.item({ circuit_id: f.id, title: f.name, netlist: f.netlist, schematic: f.schematic, scene3d: f.scene3d, view: f.view, stepSweep: f.stepSweep }, DiskFolders.chain(fs.folders, f.parentId)));
      },
      async open(file) {
        const errors = await importCircuitText(await file.text());
        if (errors) throw new Error(errors);
      }
    },
    enterProject() { state.circuits = []; state.activeCircuitId = null; closeBench(); },
    renderWorkspace,
    onLayoutResize,
    openCircuit,
    importCircuitText,
    currentCircuitForFile,
    runSimulation,
    stopSimulation,
    // O botão do menu superior (openModuleRadial, em js/base/cabecalho.js)
    radialArea: () => sheet()?.area || null,
    openMainRadial: (x, y) => sheet().openMenu(x, y),
    isEmptyAt: (x, y) => !!sheet()?.isEmptyAt(x, y),
    get elementos() { return sheet()?.elementos; },
    downloadWasmForOffline,
    clearWasmCache,
    refreshWasmStatus,
    onNavigationChange: updateSendBoardButtonArrow // a seta do botão aponta para a aba da Lousa
  };
})();
