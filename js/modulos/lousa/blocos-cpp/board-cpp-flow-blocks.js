/* Os blocos if, switch, for, while e do-while: as portas, o desenho e a edição dos campos. */
Object.assign(BoardEditor, {
  buildCppIfPortsHTML(node) {
    return this.getCppIfAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável: ${a.label}` : "Saída booleana (true / false)";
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


  cycleCppIfMode(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    this.pushHistory();
    const cur = node.ifMode || "if";
    node.ifMode = cur === "if" ? "if-else" : (cur === "if-else" ? "if-else-if" : "if");
    if (node.ifMode === "if-else-if") {
      if (!Array.isArray(node.ifConditions) || !node.ifConditions.length) node.ifConditions = ["a > 0", "a == 0"];
      else if (node.ifConditions.length < 2) node.ifConditions.push("a == 0");
      if ((node.h || 155) < 190) node.h = 190;
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  addCppIfElseIf(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    this.pushHistory();
    if (!Array.isArray(node.ifConditions)) node.ifConditions = ["a > 0"];
    if (!Array.isArray(node.ifBodies)) node.ifBodies = [""];
    node.ifConditions.push("a < 0");
    node.ifBodies.push("");
    const minH = Math.max(210, node.ifConditions.length * 92 + 96);
    if ((node.h || 210) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  removeCppIfElseIf(nodeId, idx) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node || !Array.isArray(node.ifConditions) || node.ifConditions.length <= 2) return;
    this.pushHistory();
    node.ifConditions.splice(idx, 1);
    if (Array.isArray(node.ifBodies)) node.ifBodies.splice(idx, 1);
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  onCppIfCondInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    if (!Array.isArray(node.ifConditions)) node.ifConditions = ["a > 0"];
    node.ifConditions[idx] = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppIfPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppIfBodyInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    if (!Array.isArray(node.ifBodies)) node.ifBodies = [];
    node.ifBodies[idx] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppIfElseBodyInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    node.ifElseBody = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  buildCppSwitchPortsHTML(node) {
    return this.getCppSwitchAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável: ${a.label}` : "Saída do switch";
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


  toggleCppSwitchDefault(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    this.pushHistory();
    node.switchHasDefault = node.switchHasDefault === false;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  addCppSwitchCase(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    this.pushHistory();
    const cfg = this.getCppSwitchConfig(node);
    node.switchCases = [...cfg.cases, { value: String(cfg.cases.length + 1), body: "" }];
    const minH = Math.max(240, node.switchCases.length * 88 + (cfg.hasDefault ? 95 : 70));
    if ((node.h || 240) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  removeCppSwitchCase(nodeId, idx) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    if (cfg.cases.length <= 1) return;
    this.pushHistory();
    cfg.cases.splice(idx, 1);
    node.switchCases = cfg.cases;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },


  onCppSwitchExprInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    node.switchExpr = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppSwitchPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppSwitchCaseValInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    cfg.cases[idx].value = val;
    node.switchCases = cfg.cases;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppSwitchCaseBodyInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    cfg.cases[idx].body = val;
    node.switchCases = cfg.cases;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppSwitchDefaultBodyInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    node.switchDefaultBody = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  buildCppLoopPortsHTML(node) {
    const isFor = node.type === "cpp-for";
    const isDoWhile = node.type === "cpp-do-while";
    const showOutLabels = node.loopBodyMode === "blocks";
    return this.getCppLoopAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável / Entrada: ${a.label}` : `Saída ${a.label || (isFor ? "for" : (isDoWhile ? "do/while" : "while"))}`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${(isIn || showOutLabels) ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },


  renderCppLoopNodeHTML(n, isSel, handles, showHandles) {
    const isFor = n.type === "cpp-for";
    const isDoWhile = n.type === "cpp-do-while";
    const cfg = isFor ? this.getCppForConfig(n) : this.getCppWhileConfig(n);
    const bcfg = this.getCppLoopBlockConfig ? this.getCppLoopBlockConfig(n) : { bodyMode: "code", iterVar: "i", accumType: "vector<double>", hasInnerBody: false };
    const isBlocks = bcfg.bodyMode === "blocks";
    const bodyRows = Math.max(2, Math.min(8, cfg.body.split("\n").length));
    const accent = isFor
      ? {
        border: "border-cyan-300 dark:border-cyan-700/80",
        hdrBg: "bg-cyan-50/90 dark:bg-cyan-950/60 border-b border-cyan-200/80 dark:border-cyan-800/70",
        badge: "bg-cyan-100 dark:bg-cyan-900/80 text-cyan-800 dark:text-cyan-200",
        kw: "text-cyan-600 dark:text-cyan-400",
        focus: "focus:border-cyan-500",
        taFocus: "focus:border-cyan-400"
      }
      : (isDoWhile
        ? {
          border: "border-indigo-300 dark:border-indigo-700/80",
          hdrBg: "bg-indigo-50/90 dark:bg-indigo-950/60 border-b border-indigo-200/80 dark:border-indigo-800/70",
          badge: "bg-indigo-100 dark:bg-indigo-900/80 text-indigo-800 dark:text-indigo-200",
          kw: "text-indigo-600 dark:text-indigo-400",
          focus: "focus:border-indigo-500",
          taFocus: "focus:border-indigo-400"
        }
        : {
          border: "border-violet-300 dark:border-violet-700/80",
          hdrBg: "bg-violet-50/90 dark:bg-violet-950/60 border-b border-violet-200/80 dark:border-violet-800/70",
          badge: "bg-violet-100 dark:bg-violet-900/80 text-violet-800 dark:text-violet-200",
          kw: "text-violet-600 dark:text-violet-400",
          focus: "focus:border-violet-500",
          taFocus: "focus:border-violet-400"
        });
    const headerTop = isFor
      ? `
        <div class="flex flex-wrap items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">for (</span>
          <input type="text" value="${escapeHtml(cfg.init)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forInit', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="int i = 0"
            class="flex-1 min-w-[66px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">;</span>
          <input type="text" value="${escapeHtml(cfg.cond)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forCond', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="i < n"
            class="flex-1 min-w-[52px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">;</span>
          <input type="text" value="${escapeHtml(cfg.step)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forStep', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="i++"
            class="w-16 min-w-[44px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">) {</span>
        </div>`
      : (isDoWhile
        ? `<div class="font-mono text-[10px] font-bold ${accent.kw} leading-none">do {</div>`
        : `
          <div class="flex items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
            <span class="text-[10px] font-bold ${accent.kw} shrink-0">while (</span>
            <input type="text" value="${escapeHtml(cfg.cond)}"
              oninput="BoardEditor.onCppWhileCondInput('${n.id}', this.value)"
              onkeydown="event.stopPropagation()"
              placeholder="a > 0"
              class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
            <span class="text-[10px] font-bold ${accent.kw} shrink-0">) {</span>
          </div>`);
    const footerLine = isDoWhile
      ? `
        <div class="flex items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">} while (</span>
          <input type="text" value="${escapeHtml(cfg.cond)}"
            oninput="BoardEditor.onCppWhileCondInput('${n.id}', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="a > 0"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">);</span>
        </div>`
      : `<div class="font-mono text-[10px] font-bold ${accent.kw} leading-none">}</div>`;
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border ${accent.border} shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 ${accent.hdrBg} flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${accent.badge}">
              ${isFor ? "FOR" : (isDoWhile ? "DO / WHILE" : "WHILE")}
            </span>
            <div class="inline-flex rounded-md overflow-hidden border border-slate-200 dark:border-slate-700" onpointerdown="event.stopPropagation()">
              <button type="button" onclick="event.stopPropagation(); BoardEditor.setCppLoopBodyMode('${n.id}', 'code')"
                style="${!isBlocks ? 'background:#0f172a; color:#ffffff;' : 'background:transparent; color:#64748b;'}"
                class="px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer">Código</button>
              <button type="button" onclick="event.stopPropagation(); BoardEditor.setCppLoopBodyMode('${n.id}', 'blocks')"
                style="${isBlocks ? 'background:#0891b2; color:#ffffff;' : 'background:transparent; color:var(--cpp-muted);'}"
                class="px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer">Blocos</button>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col overflow-auto">
            <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1 flex-1 min-h-0 flex flex-col" onpointerdown="event.stopPropagation()">
              ${headerTop}
              ${isBlocks ? `
                <div class="flex-1 min-h-0 flex flex-col justify-between gap-1.5 py-1">
                  <div class="flex items-center justify-between gap-1.5 text-[10.5px] font-mono">
                    <span class="text-slate-500 dark:text-slate-400">Acumulador:</span>
                    <select onchange="BoardEditor.setCppLoopAccumType('${n.id}', this.value)" onkeydown="event.stopPropagation()"
                      class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[10.5px] font-mono">
                      ${(this.CPP_LOOP_ACCUM_TYPES || []).map(t => `<option value="${t.value}" ${bcfg.accumType === t.value ? "selected" : ""}>${escapeHtml(t.label)}</option>`).join("")}
                    </select>
                  </div>
                  <div class="flex items-center justify-between gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    <span>iter: <strong class="${accent.kw}">${escapeHtml(bcfg.iterVar)}</strong>${bcfg.hasInnerBody ? ` • ${(n.innerNodes || []).length} nós` : ""}</span>
                    <button type="button" onclick="event.stopPropagation(); BoardEditor.enterCppLoopBody('${n.id}')"
                      style="background:#4f46e5; color:#ffffff;"
                      class="px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer hover:opacity-90">
                      Editar Corpo
                    </button>
                  </div>
                </div>
              ` : `
                <div class="relative flex-1 min-h-0 flex flex-col">
                  <textarea rows="${bodyRows}" data-cpp-node-editor="${n.id}-${isFor ? "for" : (isDoWhile ? "do-while" : "while")}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                    onwheel="event.stopPropagation()"
                    oninput="BoardEditor.onCppLoopBodyInput('${n.id}', '${isFor ? "forBody" : "whileBody"}', this.value)"
                    onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                    placeholder="  // código aqui..."
                    class="w-full flex-1 min-h-[54px] resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none ${accent.taFocus}">${escapeHtml(cfg.body)}</textarea>
                </div>
              `}
              ${footerLine}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppLoopPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  onCppForFieldInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-for");
    if (!node) return;
    node[field] = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppLoopPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppWhileCondInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    node.whileCond = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppLoopPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },


  onCppLoopBodyInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    node[field] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  }
});
