/* =========================================================================
   SPICE Studio — spice-engine-bridge.js
   Cliente do Bridge Local (server/cpp_bridge.py): ngspice nativo via
   POST /spice/run, GET /spice/raw (binário, Min-Max decimado) e
   POST /spice/cancel. Exposto em window.SpiceEngineBridge.
   Resultado segue o contrato SpiceSimResult usado pelo SpiceEngineAdapter.
========================================================================= */
(function (root) {
  "use strict";

  const DEFAULT_URL = "http://127.0.0.1:8765";
  const HEALTH_TIMEOUT_MS = 4000;
  const INITIAL_MAX_POINTS = 4000;
  const UNIT_BY_TYPE = { V: "V", A: "A", Hz: "Hz", s: "s", W: "W" };

  const baseUrl = (u) => String(u || DEFAULT_URL).replace(/\/+$/, "");

  function makeError(code, message, extra) {
    const err = new Error(message);
    err.code = code;
    return Object.assign(err, extra || {});
  }

  /* ---------------- health ---------------- */
  async function checkAvailability(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), HEALTH_TIMEOUT_MS);
    try {
      const res = await fetch(baseUrl(url) + "/health", { signal: ctl.signal, cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (root.PaperDashPlatform?.setServerHealth) root.PaperDashPlatform.setServerHealth(data);
      const tools = data.tools || {};
      return {
        online: true,
        health: data,
        ngspice: !!tools.ngspice,
        ltspice: !!tools.ltspice,
        qspice: !!tools.qspice,
        available: !!tools.ngspice && data.spice?.available !== false
      };
    } catch (e) {
      return { online: false, health: null, ngspice: false, ltspice: false, qspice: false, available: false };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- decodificação binária ---------------- */
  // Formato: uint32 LE (tamanho do header) + header JSON + padding até múltiplo de 8 + Float64 LE contíguos.
  function decodeRawResponse(buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < 4) throw makeError("BAD_RESPONSE", "Resposta binária inválida do bridge.");
    const dv = new DataView(buf);
    const metaLen = dv.getUint32(0, true);
    if (4 + metaLen > buf.byteLength) throw makeError("BAD_RESPONSE", "Header da resposta do bridge truncado.");
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, metaLen)));
    let offset = Math.ceil((4 + metaLen) / 8) * 8;
    const n = meta.num_points | 0;
    const arrays = [];
    for (const a of meta.arrays || []) {
      if (offset + n * 8 > buf.byteLength) throw makeError("BAD_RESPONSE", "Dados binários truncados.");
      // Cópia garante alinhamento mesmo se o buffer vier de um slice não alinhado.
      const data = new Float64Array(n);
      data.set(new Float64Array(buf, offset, n));
      offset += n * 8;
      arrays.push({ name: a.name, part: a.part, data });
    }
    return { meta, arrays };
  }

  async function fetchRaw({ bridgeUrl, runId, plotId, vars, xMin, xMax, maxPoints, signal }) {
    const q = new URLSearchParams({ run_id: runId, plot: plotId || "plot_0", max_points: String(maxPoints || INITIAL_MAX_POINTS) });
    if (vars && vars.length) q.set("vars", Array.isArray(vars) ? vars.join(",") : String(vars));
    if (Number.isFinite(xMin)) q.set("x_min", String(xMin));
    if (Number.isFinite(xMax)) q.set("x_max", String(xMax));
    let res;
    try {
      res = await fetch(baseUrl(bridgeUrl) + "/spice/raw?" + q.toString(), { signal, cache: "no-store" });
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw makeError("BRIDGE_UNAVAILABLE", "Bridge Local indisponível.", { cause: e });
    }
    if (res.status === 404) throw makeError("RUN_EXPIRED", "Resultado expirou no bridge (cache de 15 min). Rode a simulação novamente.");
    if (!res.ok) throw makeError("BRIDGE_HTTP", "Bridge respondeu HTTP " + res.status);
    return decodeRawResponse(await res.arrayBuffer());
  }

  /* ---------------- montagem de plots ---------------- */
  function buildPlot(plotMeta, decoded, idx) {
    const { meta, arrays } = decoded;
    const unitOf = new Map((plotMeta.variables || []).map(v => [v.name, v.unit || ""]));
    const traces = {};
    let xData = new Float64Array(0);
    const xName = plotMeta.x_name || (plotMeta.variables?.[0]?.name || "");
    for (const a of arrays) {
      if (a.name === xName) {
        if (a.part === "re") xData = a.data;
        continue;
      }
      const t = traces[a.name] || (traces[a.name] = {
        name: a.name,
        displayName: a.name.replace(/^([vi])\(/, (m, c) => c.toUpperCase() + "("),
        unit: UNIT_BY_TYPE[unitOf.get(a.name)] || unitOf.get(a.name) || "",
        data: new Float64Array(0)
      });
      if (a.part === "im") t.imag = a.data; else t.data = a.data;
    }
    const plot = {
      id: plotMeta.id || `plot_${idx}`,
      title: "",
      plotName: plotMeta.plot_name || "",
      kind: plotMeta.kind === "unknown" ? "other" : plotMeta.kind,
      isComplex: !!plotMeta.is_complex,
      xName,
      xUnit: plotMeta.x_unit || "",
      xData,
      traces,
      numPoints: meta.num_points,
      totalPoints: meta.total_points,
      decimated: !!meta.decimated,
      truncated: false,
      incomplete: false
    };
    if (plotMeta.step_label) plot.stepLabel = plotMeta.step_label;
    if (plot.kind === "op") {
      plot.opValues = {};
      for (const k of Object.keys(traces)) plot.opValues[k] = traces[k].data[0];
    }
    return plot;
  }

  /* ---------------- simulação ---------------- */
  async function simulate(req) {
    const url = baseUrl(req.bridgeUrl);
    const sessionId = req.sessionId || "s_" + Date.now().toString(36);
    const opts = req.options || {};
    const body = {
      netlist: req.netlist,
      extra_files: req.extraFiles || {},
      engine: String(req.engine || "ngspice").replace(/^bridge-/, ""),
      session_id: sessionId,
      options: {
        timeout_s: opts.timeoutMs ? opts.timeoutMs / 1000 : undefined,
        ngbehavior: opts.ngbehavior,
        step_sweep: opts.stepSweep && opts.stepSweep.param && Array.isArray(opts.stepSweep.values) && opts.stepSweep.values.length
          ? { param: opts.stepSweep.param, values: opts.stepSweep.values.map(String) } : undefined
      }
    };
    const t0 = performance.now();
    req.onProgress?.({ phase: "simulating", pct: 0, detail: `Simulando no ${{ ltspice: "LTspice", qspice: "QSPICE" }[body.engine] || "ngspice nativo"}...` });

    let res;
    try {
      res = await fetch(url + "/spice/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: req.signal
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw makeError("CANCELLED", "Simulação cancelada.", { cancelled: true, name: "SpiceCancelled" });
      throw makeError("BRIDGE_UNAVAILABLE", `Bridge Local indisponível em ${url}.`, { cause: e });
    }
    if (!res.ok) throw makeError("BRIDGE_HTTP", "Bridge respondeu HTTP " + res.status);
    const run = await res.json();

    const result = {
      ok: !!run.ok,
      engineUsed: run.engine_used ? "bridge-" + run.engine_used : "bridge-ngspice",
      runId: run.run_id || null,
      bridgeUrl: url,
      plots: [],
      log: run.log || "",
      warnings: run.warnings || [],
      errors: (run.errors || []).map(e => ({ code: e.code, message: e.message, hint: e.hint || "", raw: e.raw || "" })),
      stats: { elapsedMs: run.elapsed_ms || 0, totalPoints: 0, truncated: false }
    };

    if (run.errors?.some(e => e.code === "cancelled")) {
      throw makeError("CANCELLED", "Simulação cancelada.", { cancelled: true, name: "SpiceCancelled" });
    }

    if (run.ok && run.run_id) {
      req.onProgress?.({ phase: "fetching", pct: 70, detail: "Baixando traços..." });
      const maxPoints = Math.min(opts.maxPoints || INITIAL_MAX_POINTS, INITIAL_MAX_POINTS);
      for (let i = 0; i < (run.plots || []).length; i++) {
        const pm = run.plots[i];
        const decoded = await fetchRaw({ bridgeUrl: url, runId: run.run_id, plotId: pm.id, maxPoints, signal: req.signal });
        const plot = buildPlot(pm, decoded, i);
        result.plots.push(plot);
        result.stats.totalPoints += plot.totalPoints || plot.numPoints || 0;
        if (plot.decimated) result.stats.truncated = true;
      }
      result.ok = result.plots.length > 0;
    }
    result.stats.elapsedMs = run.elapsed_ms || (performance.now() - t0);
    req.onProgress?.({ phase: "done", pct: 100, detail: "Concluído" });
    return result;
  }

  // Pan/zoom progressivo: rebusca a janela [xMin, xMax] com resolução máxima de maxPoints.
  async function fetchWindow({ bridgeUrl, runId, plotId, vars, xMin, xMax, maxPoints, signal }) {
    const decoded = await fetchRaw({ bridgeUrl, runId, plotId, vars, xMin, xMax, maxPoints, signal });
    const out = { numPoints: decoded.meta.num_points, totalPoints: decoded.meta.total_points, decimated: !!decoded.meta.decimated, xData: null, traces: {} };
    const xName = decoded.arrays[0]?.name;
    for (const a of decoded.arrays) {
      if (a.name === xName) { if (a.part === "re") out.xData = a.data; continue; }
      const t = out.traces[a.name] || (out.traces[a.name] = { name: a.name, data: new Float64Array(0) });
      if (a.part === "im") t.imag = a.data; else t.data = a.data;
    }
    return out;
  }

  async function cancel({ sessionId, bridgeUrl }) {
    try {
      await fetch(baseUrl(bridgeUrl) + "/spice/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId })
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  root.SpiceEngineBridge = { checkAvailability, simulate, fetchWindow, cancel, _decodeRawResponse: decodeRawResponse };
})(window);
