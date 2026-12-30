/* A saída dos blocos de C/C++: a prévia, a gaveta de erros e saída, os tempos e copiar o texto. */
Object.assign(BoardEditor, {
  formatCppOutputTimestamp(d = new Date()) {
    const pad2 = (n) => String(n).padStart(2, "0");
    const pad3 = (n) => String(n).padStart(3, "0");
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`;
  },


  buildCppNumberedLinesHTML(entries, startIndex = 1, showLineNumbers = true, showTimestamps = false) {
    const rows = entries.map((entry, idx) => {
      const num = startIndex + idx;
      const contentHtml = entry.html !== undefined
        ? entry.html
        : `<span class="min-w-0 text-[11px] leading-snug ${entry.cls || "text-slate-700 dark:text-slate-200"} whitespace-pre-wrap break-words">${entry.text ? escapeHtml(entry.text) : "&nbsp;"}</span>`;
      const numCol = showLineNumbers
        ? `<span class="select-none text-right text-[10px] leading-snug text-slate-500 tabular-nums pr-2 border-r border-slate-200/80 dark:border-slate-700/70">${num}</span>`
        : "";
      const tsCol = showTimestamps
        ? `<span class="select-none text-[10px] leading-snug text-amber-600/80 dark:text-amber-400/80 tabular-nums pr-2 border-r border-slate-200/80 dark:border-slate-700/70 whitespace-nowrap">${escapeHtml(entry.ts || "--:--:--.---")}</span>`
        : "";
      return `${numCol}${tsCol}${contentHtml}`;
    }).join("");
    const colsStyle = `grid-template-columns:${[
      showLineNumbers ? "max-content" : "",
      showTimestamps ? "max-content" : "",
      "minmax(0, 1fr)"
    ].filter(Boolean).join(" ")}; column-gap:6px; row-gap:2px;`;
    return `<div class="w-full grid items-baseline font-mono" style="${colsStyle}">${rows}</div>`;
  },


  buildCppDrawerBodyHTML(node, out) {
    if (!out) return "";
    const showLineNumbers = node?.cppOutLineNumbers !== false;
    const parts = [];
    if (out.stdout) {
      const outLines = String(out.stdout).replace(/\r?\n$/, "").split(/\r?\n/).map(line => ({
        text: line,
        cls: "text-emerald-300"
      }));
      parts.push(this.buildCppNumberedLinesHTML(outLines, 1, showLineNumbers, false));
    }
    if (out.stderr) {
      const errLines = String(out.stderr).replace(/\r?\n$/, "").split(/\r?\n/).map(line => ({
        text: line,
        cls: "text-rose-300"
      }));
      parts.push(this.buildCppNumberedLinesHTML(errLines, 1, showLineNumbers, false));
    }
    if (!parts.length) {
      const msg = out.streaming
        ? (out.waitingForStdin ? "Aguardando entrada no bloco stdin (Enter envia · Ctrl+Z cancela)..." : "Executando...")
        : "(finalizado sem saída)";
      return `<span class="text-slate-400 italic">${msg}</span>`;
    }
    return parts.join("");
  },


  buildCppOutputPreviewHTML(evalRes, showLineNumbers = true, showTimestamps = false) {
    if (evalRes?.executed && !evalRes.ok) {
      const errMsg = (evalRes.stderr || "Erro ao executar fluxo C/C++.").trim();
      const errLines = errMsg.split(/\r?\n/).map(line => ({
        text: line,
        ts: evalRes.errorTs || "",
        cls: "text-rose-600 dark:text-rose-300"
      }));
      return `
        <div class="w-full text-left space-y-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Erro na execução</div>
          ${this.buildCppNumberedLinesHTML(errLines, 1, showLineNumbers, showTimestamps)}
        </div>
      `;
    }
    if (!evalRes?.items?.length) {
      if (evalRes?.executed && evalRes.stdout) {
        const tsList = Array.isArray(evalRes.stdoutTimestamps) ? evalRes.stdoutTimestamps : [];
        const outLines = evalRes.stdout.replace(/\r?\n$/, "").split(/\r?\n/).map((line, i) => ({
          text: line,
          ts: tsList[i] || "",
          cls: "text-emerald-700 dark:text-emerald-300"
        }));
        return `<div class="w-full my-auto">${this.buildCppNumberedLinesHTML(outLines, 1, showLineNumbers, showTimestamps)}</div>`;
      }
      if (evalRes?.streaming) {
        const msg = evalRes?.waitingForStdin
          ? "Aguardando entrada no bloco stdin (Enter envia · Ctrl+Z cancela)..."
          : "Executando...";
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">${msg}</span>`;
      }
      if (evalRes?.executed) {
        return `<span class="m-auto text-slate-500 dark:text-slate-400 italic text-[11px] text-center">(finalizado sem saída)</span>`;
      }
      return `<span class="m-auto text-slate-500 dark:text-slate-400 italic text-[11px] text-center">Conecte uma Entrada ou Função</span>`;
    }
    const stopwatchSvg = `<svg class="w-3 h-3 inline-block align-text-bottom text-emerald-600 dark:text-emerald-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 9.5V13l2.2 1.5M9.5 3h5M12 3v2.5"/></svg>`;
    const entries = evalRes.items.map(it => ({
      ts: it.ts || "",
      html: `
        <div class="min-w-0 flex items-center justify-between gap-2">
          <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHtml(it.label).replace(/⏱/g, stopwatchSvg)}${it.type ? ` <em class="opacity-60 not-italic">(${escapeHtml(it.type)})</em>` : ""}</span>
          <strong class="${evalRes.executed ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-300"} font-bold break-all text-right">${escapeHtml(it.value)}</strong>
        </div>
      `
    }));
    if (evalRes.executed && evalRes.stdout && evalRes.stdout.trim()) {
      const tsList = Array.isArray(evalRes.stdoutTimestamps) ? evalRes.stdoutTimestamps : [];
      evalRes.stdout.replace(/\r?\n$/, "").split(/\r?\n/).forEach((line, i) => {
        entries.push({
          text: line,
          ts: tsList[i] || "",
          cls: "text-slate-600 dark:text-slate-300 text-[10px]"
        });
      });
    }
    const warnHtml = (evalRes.warnings && evalRes.warnings.length)
      ? `<div class="mt-1.5 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-700/70 text-[10px] leading-snug text-amber-800 dark:text-amber-200">${evalRes.warnings.map(w => `<div>⚠ ${escapeHtml(w)}</div>`).join("")}</div>`
      : "";
    return `<div class="w-full my-auto">${this.buildCppNumberedLinesHTML(entries, 1, showLineNumbers, showTimestamps)}${warnHtml}</div>`;
  },


  toggleCppNodeOutput(nodeId) {
    const node = this.nodeById(nodeId);
    if (!node || node.type !== "cpp" || !node.cppOutput) return;
    node.cppOutputOpen = !node.cppOutputOpen;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  // O tamanho dos painéis abertos ao lado do bloco de código: os Includes, à esquerda, e a saída, à direita. null: fechado
  cppSidePanels(n) {
    if (n.type !== "cpp") return { inc: null, out: null };
    const saved = n.cppOutput && n.cppOutputOpen ? this.getSavedCppOutputSize("paperdash-lousa-cpp-drawer-size", 300, Math.max(180, n.h)) : null;
    return {
      inc: n.cppIncludesOpen ? { w: 290, h: Math.max(190, n.h) } : null,
      out: saved && { w: Math.max(200, n.cppOutputWidth || saved.w), h: Math.max(110, n.cppOutputHeight || saved.h) }
    };
  },


  async copyTextToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
  },


  getCppOutputPlainText(nodeId) {
    const evalRes = this.evaluateCppOutputNode?.(nodeId);
    if (evalRes?.executed && !evalRes.ok) {
      return (evalRes.stderr || "").trim();
    }
    const parts = [];
    if (evalRes?.items?.length) {
      for (const it of evalRes.items) {
        parts.push(it.label ? `${it.label}: ${it.value}` : String(it.value ?? ""));
      }
    }
    if (evalRes?.executed && evalRes.stdout && evalRes.stdout.trim()) {
      parts.push(evalRes.stdout.replace(/\r?\n$/, ""));
    }
    if (parts.length) return parts.join("\n");
    const pv = document.querySelector(`[data-cpp-out-preview="${nodeId}"]`);
    return (pv?.innerText || pv?.textContent || "").trim();
  },


  async copyCppOutputText(nodeId, btnEl) {
    const text = this.getCppOutputPlainText(nodeId);
    if (!text) {
      if (typeof showToast === "function") showToast("Nenhuma saída para copiar.", "info");
      return;
    }
    await this.copyTextToClipboard(text);
    if (btnEl) {
      btnEl.textContent = "Copiado!";
      setTimeout(() => { if (btnEl) btnEl.textContent = "Copiar"; }, 1500);
    }
    if (typeof showToast === "function") showToast("Saída copiada!", "success");
  },


  async copyCppNodeError(nodeId, btnEl) {
    const node = this.nodeById(nodeId);
    const errText = node?.cppOutput?.stderr || "";
    if (!errText) return;
    await this.copyTextToClipboard(errText);
    if (btnEl) {
      btnEl.textContent = "Copiado!";
      setTimeout(() => { if (btnEl) btnEl.textContent = "Copiar erro"; }, 1500);
    }
    if (typeof showToast === "function") showToast("Erro copiado!", "success");
  },


  formatCppTimings(compileMs, runMs, calcMs) {
    const parts = [];
    if (compileMs != null) parts.push(`${Number(compileMs).toFixed(1)}ms`);
    if (runMs != null) parts.push(`${Number(runMs).toFixed(1)}ms`);
    if (calcMs != null) {
      parts.push(calcMs < 1 ? `${(calcMs * 1000).toFixed(1)}µs` : `${Number(calcMs).toFixed(2)}ms`);
    }
    return parts.join(" / ");
  }
});
