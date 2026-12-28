/* =========================================================================
   SPICE Studio — spice-report.js  (Passo 6.2)
   Gera relatório em Markdown + LaTeX com métricas (RMS, Média, Pk-Pk, fc,
   THD), tabela .op, netlist e snapshot PNG opcional.
   Exposto em window.SpiceReport (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  function formatSI(val, unit, digits = 3) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "—";
    if (root.SpiceUtils?.formatSI) return root.SpiceUtils.formatSI(val, unit || "", digits);
    const abs = Math.abs(val);
    if (abs === 0) return `0${unit ? " " + unit : ""}`;
    const prefixes = [
      [1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"],
      [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"]
    ];
    for (const [scale, p] of prefixes) {
      if (abs >= scale) return `${(val / scale).toPrecision(digits)} ${p}${unit || ""}`.trim();
    }
    return `${val.toExponential(digits - 1)}${unit ? " " + unit : ""}`;
  }

  function escapeCell(s) {
    return String(s ?? "—").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  }

  function buildMarkdownReport({ circuit, result, metrics, pngDataUrl, includePng = false } = {}) {
    const title = circuit?.title || "Circuito SPICE";
    const lines = [];
    lines.push(`# ${title}`);
    lines.push("");

    const meta = [];
    if (result?.engineUsed) meta.push(`**Motor:** \`${result.engineUsed}\``);
    if (result?.stats?.totalPoints !== undefined) meta.push(`**Pontos:** ${result.stats.totalPoints}`);
    if (result?.stats?.elapsedMs !== undefined) meta.push(`**Tempo:** ${Math.round(result.stats.elapsedMs)} ms`);
    if (metrics?.plotName) meta.push(`**Análise:** ${metrics.plotName}`);
    if (meta.length) {
      lines.push(meta.join(" · "));
      lines.push("");
    }

    if (metrics?.traces?.length) {
      lines.push("## Métricas das Formas de Onda");
      lines.push("");
      if (Number.isFinite(metrics.xMin) && Number.isFinite(metrics.xMax)) {
        lines.push(
          `Janela analisada: $[${formatSI(metrics.xMin, metrics.xUnit || "", 3)},\\; ${formatSI(metrics.xMax, metrics.xUnit || "", 3)}]$`
        );
        lines.push("");
      }
      lines.push("| Traço | RMS | Média | Pk-Pk | Mín | Máx | Freq / $f_c$ | THD |");
      lines.push("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |");
      for (const t of metrics.traces) {
        const u = t.unit || "";
        const freqCell = Number.isFinite(t.fc)
          ? `$f_c = ${formatSI(t.fc, "Hz", 3)}$`
          : (Number.isFinite(t.freq) ? formatSI(t.freq, "Hz", 3) : "—");
        const thdCell = Number.isFinite(t.thd) ? `${t.thd.toFixed(2)}%` : "—";
        lines.push(
          `| ${escapeCell(t.label)} | ${formatSI(t.rms, u)} | ${formatSI(t.avg, u)} | ${formatSI(t.pkPk, u)} | ${formatSI(t.min, u)} | ${formatSI(t.max, u)} | ${freqCell} | ${thdCell} |`
        );
      }
      lines.push("");
    }

    const opPlot = (result?.plots || []).find(p => p.kind === "op" && p.opValues);
    if (opPlot && opPlot.opValues) {
      const entries = Object.entries(opPlot.opValues);
      if (entries.length) {
        lines.push("## Ponto de Operação (`.op`)");
        lines.push("");
        lines.push("| Nó / Ramo | Valor SI | Valor Exato |");
        lines.push("| :--- | :---: | :---: |");
        for (const [k, v] of entries) {
          const u = k.startsWith("i(") || k.includes("#branch") ? "A" : "V";
          lines.push(`| \`${escapeCell(k)}\` | ${formatSI(v, u, 4)} | \`${v}\` |`);
        }
        lines.push("");
      }
    }

    const netlist = String(circuit?.netlist || "").trim();
    if (netlist) {
      lines.push("## Netlist SPICE");
      lines.push("");
      lines.push("```spice");
      lines.push(netlist);
      lines.push("```");
      lines.push("");
    }

    if (includePng && pngDataUrl) {
      lines.push("## Formas de Onda");
      lines.push("");
      lines.push(`![Formas de onda](${pngDataUrl})`);
      lines.push("");
    }

    return lines.join("\n").trim() + "\n";
  }

  const api = { buildMarkdownReport };
  root.SpiceReport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
