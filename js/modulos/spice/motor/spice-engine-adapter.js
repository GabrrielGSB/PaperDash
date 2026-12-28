/* =========================================================================
   SPICE Studio — spice-engine-adapter.js
   Interface única de simulação: escolhe o motor (WASM local ou Bridge),
   normaliza o resultado (contrato SpiceSimResult da seção 3.4 do plano),
   executa .step no WASM e cuida de cancelamento/progresso/log.
   Exposto em window.SpiceEngineAdapter.
========================================================================= */
(function (root) {
  "use strict";

  const PREFS_KEY = "paperdash_spice_prefs_v1";
  const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8765";
  // No Auto, uma ponte desligada não pode atrasar a simulação. Quem escolheu a ponte espera a resposta dela
  const PING_TIMEOUT_MS = 400;
  const PING_PATIENT_MS = 4000;
  const PING_FAIL_TTL_MS = 30000;
  const DEFAULTS = {
    wasm: { timeoutMs: 20000, maxPoints: 200000 },
    bridge: { timeoutMs: 60000, maxPoints: 2000000 }
  };

  /* ---------------- preferências ---------------- */
  function getPrefs() {
    try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; }
  }
  const bridgeUrl = () => String(getPrefs().bridgeUrl || DEFAULT_BRIDGE_URL).replace(/\/+$/, "");

  function makeError(code, message, extra) {
    const err = new Error(message);
    err.code = code;
    return Object.assign(err, extra || {});
  }

  /* ---------------- Bridge: health e seleção ---------------- */
  let lastPing = { at: 0, ok: false };

  async function pingBridge(timeoutMs = PING_PATIENT_MS) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(bridgeUrl() + "/health", { signal: ctl.signal, cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (root.PaperDashPlatform?.setServerHealth) root.PaperDashPlatform.setServerHealth(data);
      lastPing = { at: Date.now(), ok: true };
      return data;
    } catch (e) {
      lastPing = { at: Date.now(), ok: false };
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function bridgeToolOk(health, engine) {
    if (!health) return false;
    const tools = health.tools || {};
    if (engine === "bridge-ngspice") return !!tools.ngspice && health.spice?.available !== false;
    if (engine === "bridge-ltspice") return !!tools.ltspice;
    if (engine === "bridge-qspice") return !!tools.qspice;
    return false;
  }

  const ENGINE_LABEL = { "bridge-ngspice": "ngspice nativo", "bridge-ltspice": "LTspice", "bridge-qspice": "QSPICE" };

  // Retorna { engine: "wasm" | "bridge-*", reason }
  async function resolveEngine(mode) {
    const m = mode || getPrefs().engineMode || "auto";
    if (m === "wasm") return { engine: "wasm", reason: "forçado pelo usuário" };
    if (m === "ideal") return { engine: "ideal", reason: "solver ideal MNA forçado pelo usuário" };

    if (m.startsWith("bridge-")) {
      const label = ENGINE_LABEL[m] || m;
      if (!root.SpiceEngineBridge) {
        throw makeError("BRIDGE_UNAVAILABLE", `O cliente do Bridge Local ainda não está carregado. Selecione "WASM offline" ou atualize o PaperDash.`);
      }
      // Sempre pergunta de novo: a ponte pode ter sido reaberta com outros programas configurados
      const health = await pingBridge();
      if (!health) {
        throw makeError("BRIDGE_UNAVAILABLE", `Bridge Local indisponível em ${bridgeUrl()}. Inicie server/start_cpp_bridge.sh (ou .bat) ou troque o motor para "WASM offline".`);
      }
      if (!bridgeToolOk(health, m)) {
        throw makeError("BRIDGE_TOOL_MISSING", `O Bridge Local está online, mas ${label} não foi encontrado nele. Instale/configure ${label} ou use "WASM offline".`);
      }
      return { engine: m, reason: "forçado pelo usuário" };
    }

    // auto
    if (!root.SpiceEngineBridge) return { engine: "wasm", reason: "bridge não carregado" };
    let health = root.PaperDashPlatform?.serverHealth || null;
    if (!health && !(lastPing.at && !lastPing.ok && Date.now() - lastPing.at < PING_FAIL_TTL_MS)) {
      health = await pingBridge(PING_TIMEOUT_MS);
    }
    if (bridgeToolOk(health, "bridge-ngspice")) return { engine: "bridge-ngspice", reason: "ngspice nativo detectado no bridge" };
    return { engine: "wasm", reason: health ? "ngspice ausente no bridge" : "bridge offline" };
  }

  /* ---------------- normalização do resultado ---------------- */
  const UNIT_BY_TYPE = { voltage: "V", current: "A", time: "s", frequency: "Hz", power: "W" };
  const unitOf = (type) => UNIT_BY_TYPE[String(type || "").toLowerCase()] || "";
  const displayNameOf = (name) => name.replace(/^([vi])\(/, (m, c) => c.toUpperCase() + "(");

  function normalizePlot(p, idx, stepLabel) {
    const kind = p.kind === "unknown" ? "other" : p.kind;
    const traces = {};
    const nameToTrace = new Map();
    for (const t of p.traces) {
      const nt = { name: t.name, displayName: displayNameOf(t.name), unit: unitOf(t.type), data: t.data };
      if (p.complex && t.imag) nt.imag = t.imag;
      traces[t.name] = nt;
      nameToTrace.set(t, nt);
    }
    // aliases (ex.: i(v1) → v1#branch) apontam para o mesmo traço normalizado
    for (const key of Object.keys(p.byName || {})) {
      if (!traces[key]) traces[key] = nameToTrace.get(p.byName[key]) || traces[key];
    }
    const plot = {
      id: `plot_${idx}`,
      title: p.title || "",
      plotName: p.plotname || "",
      kind,
      isComplex: !!p.complex,
      xName: p.xName || "",
      xUnit: unitOf(p.xType),
      xData: p.xData || new Float64Array(0),
      traces,
      numPoints: p.numPoints,
      truncated: !!p.truncated,
      incomplete: !!p.incomplete
    };
    if (stepLabel) plot.stepLabel = stepLabel;
    if (kind === "op") {
      plot.opValues = {};
      for (const t of p.traces) plot.opValues[t.name] = t.data[0];
    }
    return plot;
  }

  function fallbackErrors(log, message) {
    const out = [];
    for (const line of String(log || "").split(/\r?\n/)) {
      if (/\berror\b|fatal|singular matrix|timestep too small|could not find|unable to find/i.test(line)) {
        out.push({ code: "SPICE_ERROR", message: line.trim(), hint: "", raw: line });
      }
    }
    if (message && !out.length) out.push({ code: "SPICE_ERROR", message, hint: "", raw: message });
    return out;
  }

  function buildErrors(log, message) {
    const translate = root.SpiceNetlistEditor?.translateSpiceErrors;
    if (typeof translate === "function") {
      try { const r = translate(log + (message ? "\n" + message : "")); if (Array.isArray(r) && r.length) return r; } catch (e) { /* usa o fallback */ }
    }
    return fallbackErrors(log, message);
  }

  function emptyResult(engineUsed) {
    return { ok: false, engineUsed, plots: [], log: "", warnings: [], errors: [], stats: { elapsedMs: 0, totalPoints: 0, truncated: false } };
  }

  /* ---------------- .step no WASM ---------------- */
  const PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const PARAM_VALUE_RE = /^[^\s;\r\n]+$/;

  function applyParamValue(netlist, param, value) {
    if (!PARAM_NAME_RE.test(param)) throw makeError("BAD_STEP", `Nome de parâmetro inválido: "${param}"`);
    if (!PARAM_VALUE_RE.test(String(value))) throw makeError("BAD_STEP", `Valor de passo inválido: "${value}"`);
    const re = new RegExp(`(^\\s*\\.param\\b[^\\n]*?\\b${param}\\s*=\\s*)([^\\s;]+)`, "im");
    if (re.test(netlist)) return netlist.replace(re, (m, pre) => pre + value);
    // não existe: insere logo após a linha de título
    const nl = netlist.indexOf("\n");
    const head = nl < 0 ? netlist : netlist.slice(0, nl);
    const tail = nl < 0 ? "" : netlist.slice(nl);
    return `${head}\n.param ${param}=${value}${tail}`;
  }

  /* ---------------- motor WASM compartilhado ---------------- */
  let wasmEngine = null;
  const getWasm = () => (wasmEngine || (wasmEngine = root.SpiceEngineWasm.create()));

  function emitLog(state, onLog, chunk) {
    state.log += (state.log && !state.log.endsWith("\n") ? "\n" : "") + chunk.text;
    if (onLog) for (const line of chunk.text.split(/\r?\n/)) if (line) onLog(line);
  }

  async function runWasmOnce(req, netlist, state, timeoutMs, maxPoints) {
    return getWasm().run({
      netlist,
      extraFiles: req.extraFiles,
      timeoutMs,
      maxPoints,
      onLog: (c) => emitLog(state, req.onLog, c),
      onProgress: req.onProgress
    });
  }

  async function runWasm(req) {
    const opts = req.options || {};
    const timeoutMs = opts.timeoutMs ?? DEFAULTS.wasm.timeoutMs;
    const maxPoints = opts.maxPoints ?? DEFAULTS.wasm.maxPoints;
    const state = { log: "" };
    const result = emptyResult("wasm");
    const t0 = performance.now();
    const progress = (phase, pct, detail) => req.onProgress?.({ phase, pct, detail });

    if (opts.ngbehavior && opts.ngbehavior !== "all") {
      result.warnings.push(`ngbehavior=${opts.ngbehavior} ainda não é aplicado no motor WASM (será suportado com o gerenciador de modelos).`);
    }

    const sweep = opts.stepSweep && opts.stepSweep.param && Array.isArray(opts.stepSweep.values) && opts.stepSweep.values.length
      ? opts.stepSweep : null;
    const jobs = sweep
      ? sweep.values.map(v => ({ netlist: applyParamValue(req.netlist, sweep.param, v), label: `${sweep.param}=${v}` }))
      : [{ netlist: req.netlist, label: "" }];

    progress("loading-engine", 0, "Carregando ngspice (WASM)...");
    try {
      for (let i = 0; i < jobs.length; i++) {
        if (req.__cancelled) throw makeError("CANCELLED", "Simulação cancelada.", { cancelled: true, name: "SpiceCancelled" });
        progress("simulating", Math.round(i / jobs.length * 100), jobs.length > 1 ? `Passo ${i + 1}/${jobs.length} (${jobs[i].label})...` : "Simulando...");
        const raw = await runWasmOnce(req, jobs[i].netlist, state, timeoutMs, maxPoints);
        for (const w of raw.warnings || []) result.warnings.push(w);
        for (const p of raw.plots) {
          result.plots.push(normalizePlot(p, result.plots.length, jobs[i].label));
          result.stats.totalPoints += p.numPoints;
          if (p.truncated || p.incomplete) result.stats.truncated = true;
        }
      }
      const fatalLog = /circuit not parsed|simulation interrupted due to error|could not find a valid modelname|timestep too small|singular matrix|no such function|run simulation\(s\) aborted/i.test(state.log);
      if (fatalLog) {
        result.ok = false;
        result.plots = [];
        result.errors = buildErrors(state.log, "");
      } else {
        result.ok = result.plots.length > 0;
      }
      progress("done", 100, "Concluído");
    } catch (err) {
      if (err && err.cancelled) throw err;
      result.ok = false;
      result.errors = buildErrors(state.log, err && err.message);
      if (jobs.length > 1 && result.plots.length) result.warnings.push("Varredura interrompida por erro; mantidos os passos já concluídos.");
    }
    result.log = state.log;
    result.stats.elapsedMs = performance.now() - t0;
    if (!result.ok && !result.errors.length) result.errors = buildErrors(state.log, "A simulação não produziu resultados.");
    return result;
  }

  async function runStepSweepInWasm(req) {
    if (!req.options || !req.options.stepSweep) throw makeError("BAD_STEP", "runStepSweepInWasm requer options.stepSweep.");
    return runWasm(req);
  }

  /* ---------------- entrada principal ---------------- */
  const sessions = new Map(); // sessionId → { req, engine }

  async function run(req) {
    if (!req || typeof req.netlist !== "string" || !req.netlist.trim()) {
      throw makeError("BAD_REQUEST", "Netlist vazia.");
    }
    req = Object.assign({ sessionId: "s_" + Date.now().toString(36) }, req);
    const sel = await resolveEngine(req.engine);
    req.onProgress?.({ phase: "engine", detail: `Motor: ${sel.engine} (${sel.reason})` });

    const abortHandler = () => cancel(req.sessionId);
    if (req.signal) {
      if (req.signal.aborted) throw makeError("CANCELLED", "Simulação cancelada.", { cancelled: true, name: "SpiceCancelled" });
      req.signal.addEventListener("abort", abortHandler, { once: true });
    }
    sessions.set(req.sessionId, { req, engine: sel.engine });
    try {
      if (sel.engine === "ideal") {
        if (!root.SpiceEngineIdeal) throw makeError("ENGINE_MISSING", "Módulo do motor Ideal MNA não carregado.");
        return root.SpiceEngineIdeal.run(req);
      }
      if (sel.engine === "wasm") {
        if (!root.SpiceEngineWasm) throw makeError("ENGINE_MISSING", "Módulo do motor WASM não carregado.");
        return await runWasm(req);
      }
      // Bridge
      const bopts = Object.assign({}, DEFAULTS.bridge, req.options || {});
      try {
        const out = await root.SpiceEngineBridge.simulate(Object.assign({}, req, { engine: sel.engine, options: bopts, bridgeUrl: bridgeUrl() }));
        out.engineUsed = out.engineUsed || sel.engine;
        return out;
      } catch (err) {
        const connectivity = err && (err.code === "BRIDGE_UNAVAILABLE" || err instanceof TypeError);
        if ((req.engine || getPrefs().engineMode || "auto") === "auto" && connectivity && root.SpiceEngineWasm) {
          const r = await runWasm(req);
          r.warnings.unshift("Bridge Local falhou; simulação refeita no motor WASM.");
          return r;
        }
        throw err;
      }
    } finally {
      sessions.delete(req.sessionId);
      if (req.signal) req.signal.removeEventListener("abort", abortHandler);
    }
  }

  function cancel(sessionId) {
    const s = sessionId ? sessions.get(sessionId) : [...sessions.values()][0];
    if (!s) return false;
    s.req.__cancelled = true;
    if (s.engine === "wasm") return wasmEngine ? wasmEngine.cancel("user") : false;
    if (root.SpiceEngineBridge?.cancel) { root.SpiceEngineBridge.cancel({ sessionId: s.req.sessionId, bridgeUrl: bridgeUrl() }); return true; }
    return false;
  }

  root.SpiceEngineAdapter = {
    run, cancel, resolveEngine, runStepSweepInWasm, pingBridge,
    // expostos para testes
    _normalizePlot: normalizePlot, _applyParamValue: applyParamValue
  };
})(window);
