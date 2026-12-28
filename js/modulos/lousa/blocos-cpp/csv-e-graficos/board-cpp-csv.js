/* O bloco de CSV: escolher ou soltar o arquivo, a prévia da tabela e baixar. */
Object.assign(BoardEditor, {
  triggerCppCsvFilePick(nodeId) {
    const inp = document.getElementById(`cpp-csv-file-${nodeId}`);
    if (inp) {
      inp.value = "";
      inp.click();
    }
  },


  handleCppCsvFile(nodeId, file) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.pushHistory();
      node.text = String(reader.result || "");
      node.cppCsvFileName = file.name || "dados.csv";
      delete node.cppCsvGeneratedText;
      this.refreshCppFlowOutputs(true);
      this.scheduleSave();
      this.renderNodesAndSvg();
    };
    reader.readAsText(file, "utf-8");
  },


  handleCppCsvDrop(e, nodeId) {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer?.files?.[0];
    if (file) this.handleCppCsvFile(nodeId, file);
  },


  downloadCppCsv(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    const cfg = this.getCppCsvConfig(node);
    const content = (cfg.enableExportInputs && node.cppCsvGeneratedText)
      ? node.cppCsvGeneratedText
      : String(node.text || "");
    if (!content) return;
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = cfg.fileName.endsWith(".csv") ? cfg.fileName : `${cfg.fileName}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },


  buildCppCsvPreviewHTML(node) {
    const cfg = this.getCppCsvConfig(node);
    if (node.cppFlowRun && !node.cppFlowRun.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((node.cppFlowRun.stderr || "Erro ao gerar CSV").trim())}</div>`;
    }
    const rawText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    if (!parsed.headers.length) {
      return `<div class="m-auto text-[11px] text-slate-400 italic text-center px-2">Clique em 📂 ou solte um .csv aqui</div>`;
    }
    const maxColsShow = Math.min(parsed.headers.length, 5);
    const maxRowsShow = Math.min(parsed.rawRows.length, 6);
    const ths = parsed.headers.slice(0, maxColsShow).map(h =>
      `<th class="px-1.5 py-0.5 text-left font-bold text-emerald-700 dark:text-emerald-300 border-b border-slate-200 dark:border-slate-700 truncate" style="max-width:72px;">${escapeHtml(h)}</th>`
    ).join("") + (parsed.headers.length > maxColsShow ? `<th class="px-1 py-0.5 text-slate-400 border-b border-slate-200 dark:border-slate-700">…</th>` : "");
    const trs = parsed.rawRows.slice(0, maxRowsShow).map(r => {
      const tds = Array.from({ length: maxColsShow }, (_, ci) =>
        `<td class="px-1.5 py-0.5 text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/80 truncate" style="max-width:72px;">${escapeHtml(r[ci] ?? "")}</td>`
      ).join("") + (parsed.headers.length > maxColsShow ? `<td class="px-1 py-0.5 text-slate-400 border-b border-slate-100 dark:border-slate-800/80">…</td>` : "");
      return `<tr>${tds}</tr>`;
    }).join("");
    const moreRows = parsed.rawRows.length > maxRowsShow
      ? `<div class="text-[9.5px] text-slate-400 text-center pt-1">+${parsed.rawRows.length - maxRowsShow} linhas</div>`
      : "";
    return `
      <div class="w-full overflow-auto">
        <table class="w-full border-collapse font-mono text-[10px]">
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
        ${moreRows}
      </div>
    `;
  },


  renderCppCsvNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCsvConfig(n);
    const rawText = (cfg.enableExportInputs && n.cppCsvGeneratedText) ? n.cppCsvGeneratedText : String(n.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    const dimLabel = `${parsed.rawRows.length}×${parsed.headers.length}`;
    const anchors = this.getCppCsvAnchors(n);
    const portsHtml = anchors.map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      if (a.kind === "in") {
        return `
          <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
            onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
            style="top:${topPct}%;"
            class="cpp-port-pin cpp-port-pin-in">
            <span class="cpp-port-dot"></span>
            <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          </div>
        `;
      }
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");

    return `
      <div data-node-id="${n.id}"
        ondragover="event.preventDefault(); event.stopPropagation();"
        ondrop="BoardEditor.handleCppCsvDrop(event, '${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shrink-0">CSV</span>
              <span class="text-[10.5px] font-mono font-semibold text-slate-700 dark:text-slate-200 truncate" title="${escapeHtml(cfg.fileName)}">${escapeHtml(cfg.fileName)}</span>
              ${cfg.enableExportInputs && n.cppCsvGeneratedText ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-200 shrink-0">Gerado</span>` : ""}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">${dimLabel}</span>
              <button type="button" title="Carregar arquivo .csv"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.triggerCppCsvFilePick('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">📂</button>
              <button type="button" title="Baixar CSV"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.downloadCppCsv('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">⬇</button>
            </div>
            <input id="cpp-csv-file-${n.id}" type="file" accept=".csv,.txt,text/csv" class="hidden"
              onchange="BoardEditor.handleCppCsvFile('${n.id}', this.files && this.files[0])" />
          </div>
          <div data-cpp-csv-preview="${n.id}" onwheel="event.stopPropagation()"
            class="flex-1 min-h-0 p-2 flex flex-col overflow-auto bg-slate-50/75 dark:bg-slate-950/40">
            ${this.buildCppCsvPreviewHTML(n)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  triggerCppCsvFilePick(nodeId) {
    const inp = document.getElementById(`cpp-csv-file-${nodeId}`);
    if (inp) {
      inp.value = "";
      inp.click();
    }
  },


  handleCppCsvFile(nodeId, file) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.pushHistory();
      node.text = String(reader.result || "");
      node.cppCsvFileName = file.name || "dados.csv";
      delete node.cppCsvGeneratedText;
      this.refreshCppFlowOutputs(true);
      this.scheduleSave();
      this.renderNodesAndSvg();
    };
    reader.readAsText(file, "utf-8");
  },


  handleCppCsvDrop(e, nodeId) {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer?.files?.[0];
    if (file) this.handleCppCsvFile(nodeId, file);
  },


  downloadCppCsv(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    const cfg = this.getCppCsvConfig(node);
    const content = (cfg.enableExportInputs && node.cppCsvGeneratedText)
      ? node.cppCsvGeneratedText
      : String(node.text || "");
    if (!content) return;
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = cfg.fileName.endsWith(".csv") ? cfg.fileName : `${cfg.fileName}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },


  buildCppCsvPreviewHTML(node) {
    const cfg = this.getCppCsvConfig(node);
    if (node.cppFlowRun && !node.cppFlowRun.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((node.cppFlowRun.stderr || "Erro ao gerar CSV").trim())}</div>`;
    }
    const rawText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    if (!parsed.headers.length) {
      return `<div class="m-auto text-[11px] text-slate-400 italic text-center px-2">Clique em 📂 ou solte um .csv aqui</div>`;
    }
    const maxColsShow = Math.min(parsed.headers.length, 5);
    const maxRowsShow = Math.min(parsed.rawRows.length, 6);
    const ths = parsed.headers.slice(0, maxColsShow).map(h =>
      `<th class="px-1.5 py-0.5 text-left font-bold text-emerald-700 dark:text-emerald-300 border-b border-slate-200 dark:border-slate-700 truncate" style="max-width:72px;">${escapeHtml(h)}</th>`
    ).join("") + (parsed.headers.length > maxColsShow ? `<th class="px-1 py-0.5 text-slate-400 border-b border-slate-200 dark:border-slate-700">…</th>` : "");
    const trs = parsed.rawRows.slice(0, maxRowsShow).map(r => {
      const tds = Array.from({ length: maxColsShow }, (_, ci) =>
        `<td class="px-1.5 py-0.5 text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/80 truncate" style="max-width:72px;">${escapeHtml(r[ci] ?? "")}</td>`
      ).join("") + (parsed.headers.length > maxColsShow ? `<td class="px-1 py-0.5 text-slate-400 border-b border-slate-100 dark:border-slate-800/80">…</td>` : "");
      return `<tr>${tds}</tr>`;
    }).join("");
    const moreRows = parsed.rawRows.length > maxRowsShow
      ? `<div class="text-[9.5px] text-slate-400 text-center pt-1">+${parsed.rawRows.length - maxRowsShow} linhas</div>`
      : "";
    return `
      <div class="w-full overflow-auto">
        <table class="w-full border-collapse font-mono text-[10px]">
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
        ${moreRows}
      </div>
    `;
  },


  renderCppCsvNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCsvConfig(n);
    const rawText = (cfg.enableExportInputs && n.cppCsvGeneratedText) ? n.cppCsvGeneratedText : String(n.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    const dimLabel = `${parsed.rawRows.length}×${parsed.headers.length}`;
    const anchors = this.getCppCsvAnchors(n);
    const portsHtml = anchors.map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      if (a.kind === "in") {
        return `
          <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
            onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
            style="top:${topPct}%;"
            class="cpp-port-pin cpp-port-pin-in">
            <span class="cpp-port-dot"></span>
            <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          </div>
        `;
      }
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");

    return `
      <div data-node-id="${n.id}"
        ondragover="event.preventDefault(); event.stopPropagation();"
        ondrop="BoardEditor.handleCppCsvDrop(event, '${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shrink-0">CSV</span>
              <span class="text-[10.5px] font-mono font-semibold text-slate-700 dark:text-slate-200 truncate" title="${escapeHtml(cfg.fileName)}">${escapeHtml(cfg.fileName)}</span>
              ${cfg.enableExportInputs && n.cppCsvGeneratedText ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-200 shrink-0">Gerado</span>` : ""}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">${dimLabel}</span>
              <button type="button" title="Carregar arquivo .csv"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.triggerCppCsvFilePick('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">📂</button>
              <button type="button" title="Baixar CSV"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.downloadCppCsv('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">⬇</button>
            </div>
            <input id="cpp-csv-file-${n.id}" type="file" accept=".csv,.txt,text/csv" class="hidden"
              onchange="BoardEditor.handleCppCsvFile('${n.id}', this.files && this.files[0])" />
          </div>
          <div data-cpp-csv-preview="${n.id}" onwheel="event.stopPropagation()"
            class="flex-1 min-h-0 p-2 flex flex-col overflow-auto bg-slate-50/75 dark:bg-slate-950/40">
            ${this.buildCppCsvPreviewHTML(n)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  }
});
