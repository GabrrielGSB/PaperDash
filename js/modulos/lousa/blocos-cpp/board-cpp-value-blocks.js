/* Os blocos de matriz, número aleatório, conversão de tipo, espera e string: as portas, o desenho e a edição dos campos. */
Object.assign(BoardEditor, {
  buildCppMatrixPortsHTML(node) {
    return this.getCppMatrixAnchors(node).map(a => `
      <div data-cpp-port="${a.portId}" title="Saída da matriz"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-out">
        <span class="cpp-port-dot"></span>
      </div>
    `).join("");
  },


  setCppMatrixSize(nodeId, rows, cols) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const prev = this.getCppMatrixData(node);
    const nr = Math.max(1, Math.min(8, parseInt(rows, 10) || prev.rows));
    const nc = Math.max(1, Math.min(8, parseInt(cols, 10) || prev.cols));
    const nextVals = [];
    for (let r = 0; r < nr; r++) {
      const row = [];
      for (let c = 0; c < nc; c++) {
        const val = prev.values[r]?.[c];
        row.push(val !== undefined ? val : "0");
      }
      nextVals.push(row);
    }
    this.pushHistory();
    node.matRows = nr;
    node.matCols = nc;
    node.matValues = nextVals;
    const minW = Math.max(220, nc * 54 + 32);
    const minH = Math.max(150, nr * 36 + 68);
    if ((node.w || 260) < minW) node.w = minW;
    if ((node.h || 200) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  toggleCppMatrixType(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    this.pushHistory();
    node.matType = node.matType === "double" ? "int" : "double";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  onCppMatrixCellInput(nodeId, rIdx, cIdx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const mat = this.getCppMatrixData(node);
    mat.values[rIdx][cIdx] = val;
    node.matRows = mat.rows;
    node.matCols = mat.cols;
    node.matType = mat.elemType;
    node.matValues = mat.values;
    if (/\./.test(val) && node.matType !== "double") {
      node.matType = "double";
    }
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppMatrixCellKeyDown(e, nodeId, rIdx, cIdx) {
    e.stopPropagation();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const mat = this.getCppMatrixData(node);
    let nr = rIdx, nc = cIdx;
    if (e.key === "ArrowRight") nc++;
    else if (e.key === "ArrowLeft") nc--;
    else if (e.key === "ArrowDown" || e.key === "Enter") nr++;
    else if (e.key === "ArrowUp") nr--;
    else return;
    if (nr >= 0 && nr < mat.rows && nc >= 0 && nc < mat.cols) {
      e.preventDefault();
      document.querySelector(`[data-cpp-mat-cell="${nodeId}:${nr}:${nc}"]`)?.focus();
    }
  },


  buildCppRandomPortsHTML(node) {
    return this.getCppRandomAnchors(node).map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      return `
        <div data-cpp-port="${a.portId}" title="Saída (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");
  },


  renderCppRandomNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppRandomConfig(n);
    const modeBtns = [
      { id: "scalar", label: "Valor" },
      { id: "vector", label: "Vector" },
      { id: "matrix", label: "Matriz" }
    ].map(m => `
      <button type="button" onclick="BoardEditor.onCppRandomFieldChange('${n.id}', 'randShape', '${m.id}', true)"
        class="flex-1 py-0.5 rounded text-[10px] font-semibold transition ${cfg.shapeMode === m.id ? "bg-fuchsia-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}">${m.label}</button>
    `).join("");
    const dimInputs = cfg.shapeMode === "vector"
      ? `
        <div class="flex items-center gap-1.5 text-[11px] font-mono">
          <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">tam</span>
          <input type="number" min="1" max="100000" value="${cfg.size}"
            oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randSize', this.value)"
            onkeydown="event.stopPropagation()"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
        </div>`
      : (cfg.shapeMode === "matrix"
        ? `
          <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
            <label class="flex items-center gap-1 min-w-0">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">L</span>
              <input type="number" min="1" max="1000" value="${cfg.rows}"
                oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randRows', this.value)"
                onkeydown="event.stopPropagation()"
                class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
            </label>
            <label class="flex items-center gap-1 min-w-0">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">C</span>
              <input type="number" min="1" max="1000" value="${cfg.cols}"
                oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randCols', this.value)"
                onkeydown="event.stopPropagation()"
                class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
            </label>
          </div>`
        : "");
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-fuchsia-300 dark:border-fuchsia-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-fuchsia-50/90 dark:bg-fuchsia-950/60 border-b border-fuchsia-200/80 dark:border-fuchsia-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-fuchsia-100 dark:bg-fuchsia-900/80 text-fuchsia-700 dark:text-fuchsia-200">Aleatório</span>
            <div class="flex items-center gap-1" onpointerdown="event.stopPropagation()">
              <button type="button" onclick="BoardEditor.onCppRandomFieldChange('${n.id}', 'randType', '${cfg.valType === "int" ? "double" : "int"}', true)"
                title="Alternar entre int e double"
                class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-white dark:bg-slate-800 border border-fuchsia-200 dark:border-fuchsia-700 text-fuchsia-700 dark:text-fuchsia-200 hover:opacity-85">${cfg.valType}</button>
              <button type="button" onclick="BoardEditor.rerollCppRandomPreview('${n.id}')"
                title="Sortear nova prévia"
                class="px-1 py-0.5 rounded text-[11px] hover:bg-fuchsia-100 dark:hover:bg-fuchsia-900/60">🎲</button>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-center gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <div class="flex items-center gap-1">${modeBtns}</div>
            <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
              <label class="flex items-center gap-1 min-w-0">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">min</span>
                <input type="text" value="${escapeHtml(cfg.min)}"
                  oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randMin', this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="1"
                  class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
              </label>
              <label class="flex items-center gap-1 min-w-0">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">max</span>
                <input type="text" value="${escapeHtml(cfg.max)}"
                  oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randMax', this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="100"
                  class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
              </label>
            </div>
            ${dimInputs}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppRandomPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  onCppRandomFieldChange(nodeId, field, val, rerender = false) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-random");
    if (!node) return;
    if (rerender) this.pushHistory();
    node[field] = val;
    this.scheduleSave();
    if (rerender) this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  rerollCppRandomPreview(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-random");
    if (!node) return;
    this.evaluateCppRandomPreview(node, true);
    this.refreshCppFlowOutputs(true);
  },


  buildCppCastPortsHTML(node) {
    return this.getCppCastAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? "Valor de entrada" : `Saída (${a.type})`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },


  renderCppCastNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCastConfig(n);
    const types = ["int", "double", "string", "bool"];
    const btns = types.map(t => `
      <button type="button" onclick="BoardEditor.setCppCastType('${n.id}', '${t}')"
        class="py-1 rounded text-[11px] font-mono font-bold transition ${cfg.targetType === t ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}">${t}</button>
    `).join("");
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-blue-50/90 dark:bg-blue-950/60 border-b border-blue-200/80 dark:border-blue-800/70 flex items-center justify-center gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-100 dark:bg-blue-900/80 text-blue-700 dark:text-blue-200">Cast</span>
            <span class="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-200">→ ${cfg.targetType}</span>
          </div>
          <div class="flex-1 min-h-0 p-2 flex items-center justify-center" onpointerdown="event.stopPropagation()">
            <div class="w-full grid grid-cols-2 gap-1.5">${btns}</div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppCastPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  setCppCastType(nodeId, nextType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-cast");
    if (!node || node.castType === nextType) return;
    this.pushHistory();
    node.castType = nextType;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  buildCppDelayPortsHTML(node) {
    return this.getCppDelayAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? "Sinal de entrada" : "Sinal atrasado";
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },


  renderCppDelayNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppDelayConfig(n);
    const unitLabel = cfg.unit === "us" ? "µs" : cfg.unit;
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:18px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:17px;" class="w-full h-full flex flex-col items-center justify-center px-3 py-2 overflow-hidden bg-white dark:bg-slate-900">
          <div class="flex flex-col items-center shrink-0 select-none">
            <span style="position:relative; z-index:3;"
              class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-700 dark:text-emerald-200">
              ATRASO
            </span>
            <div style="position:relative; z-index:1; margin-top:-2px; width:26px; height:24px; border-radius:0 0 10px 10px; display:flex; align-items:center; justify-content:center;"
              class="bg-slate-50 dark:bg-slate-800 border border-t-0 border-emerald-200 dark:border-emerald-700 text-emerald-600 dark:text-emerald-300 shadow-sm">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <circle cx="12" cy="13" r="7.5"/>
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9.5V13l2.2 1.5M9.5 3h5M12 3v2.5"/>
              </svg>
            </div>
          </div>
          <div class="w-full flex flex-col items-center justify-center min-h-0" style="margin-top:4px;" onpointerdown="event.stopPropagation()">
            <input type="text" inputmode="decimal" value="${cfg.val}"
              oninput="BoardEditor.onCppDelayValueInput('${n.id}', this.value)"
              onkeydown="event.stopPropagation()"
              style="position:relative; z-index:3; border-radius:12px; text-align:center;"
              class="w-full px-3 py-1 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs font-bold text-center focus:outline-none focus:border-emerald-500 shadow-sm" />
            <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.cycleCppDelayUnit('${n.id}')"
              title="Alternar unidade: ms → s → µs"
              style="position:relative; z-index:1; margin-top:-5px; min-width:54px; padding:7px 14px 4px; border-radius:0 0 9999px 9999px;"
              class="text-[11px] font-mono font-bold bg-violet-50 dark:bg-violet-950/70 border border-t-0 border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-200 hover:opacity-85 cursor-pointer shadow-sm">
              ${unitLabel}
            </button>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppDelayPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  onCppDelayValueInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-delay");
    if (!node) return;
    node.delayValue = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  cycleCppDelayUnit(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-delay");
    if (!node) return;
    this.pushHistory();
    const cur = node.delayUnit || "ms";
    node.delayUnit = cur === "ms" ? "s" : (cur === "s" ? "us" : "ms");
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  buildCppStringPortsHTML(node) {
    return this.getCppStringAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada: ${a.label}` : `Saída (${a.type})`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },


  renderCppStringNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppStringConfig(n);
    const opMeta = [
      ["concat", "Concatenar (A + B)"],
      ["length", "Tamanho (size)"],
      ["substr", "Substring (pos, len)"],
      ["find", "Buscar (find)"],
      ["replace", "Substituir (replace)"],
      ["upper", "Maiúsculas (UPPER)"],
      ["lower", "Minúsculas (lower)"],
      ["trim", "Remover espaços (trim)"],
      ["reverse", "Inverter (reverse)"],
      ["contains", "Contém (contains)"],
      ["split", "Dividir (split)"],
      ["at", "Caractere [idx]"]
    ];
    const optionsHtml = opMeta.map(([v, lbl]) =>
      `<option value="${v}" ${cfg.op === v ? "selected" : ""}>${escapeHtml(lbl)}</option>`
    ).join("");
    let paramsHtml = "";
    if (cfg.op === "substr") {
      paramsHtml = `
        <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
          <label class="flex items-center gap-1 min-w-0">
            <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">pos</span>
            <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="0"
              class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          </label>
          <label class="flex items-center gap-1 min-w-0">
            <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">len</span>
            <input type="text" value="${escapeHtml(cfg.arg2)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg2', this.value)" onkeydown="event.stopPropagation()" placeholder="fim"
              class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          </label>
        </div>`;
    } else if (cfg.op === "replace") {
      paramsHtml = `
        <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
          <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="de"
            class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          <input type="text" value="${escapeHtml(cfg.arg2)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg2', this.value)" onkeydown="event.stopPropagation()" placeholder="para"
            class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
        </div>`;
    } else if (cfg.op === "find" || cfg.op === "contains" || cfg.op === "split" || cfg.op === "at") {
      const ph = cfg.op === "at" ? "índice (ex: 0)" : (cfg.op === "split" ? "separador (ex: ,)" : "texto para buscar");
      const lbl = cfg.op === "at" ? "idx" : (cfg.op === "split" ? "sep" : "busca");
      paramsHtml = `
        <label class="flex items-center gap-1.5 text-[11px] font-mono min-w-0">
          <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">${lbl}</span>
          <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="${ph}"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
        </label>`;
    }
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-pink-300 dark:border-pink-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-pink-50/90 dark:bg-pink-950/60 border-b border-pink-200/80 dark:border-pink-800/70 flex items-center justify-center shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-pink-100 dark:bg-pink-900/80 text-pink-700 dark:text-pink-200">String / Texto</span>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-center gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <select onchange="BoardEditor.onCppStringOpChange('${n.id}', this.value)" onkeydown="event.stopPropagation()"
              class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500">
              ${optionsHtml}
            </select>
            ${paramsHtml}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppStringPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  onCppStringOpChange(nodeId, nextOp) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-string");
    if (!node) return;
    this.pushHistory();
    node.strOp = nextOp;
    if (nextOp === "substr") {
      if (node.strArg1 === undefined) node.strArg1 = "0";
      if (node.strArg2 === undefined) node.strArg2 = "5";
    } else if (nextOp === "split" && !node.strArg1) {
      node.strArg1 = ",";
    } else if (nextOp === "at" && !node.strArg1) {
      node.strArg1 = "0";
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  onCppStringFieldInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-string");
    if (!node) return;
    node[field] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  }
});
