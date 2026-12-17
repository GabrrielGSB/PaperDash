// PaperDash BoardEditor - board-cpp-loop-blocks.js
// Modo visual por associação de blocos para FOR, WHILE e DO / WHILE (Opção A direta + Opção B subfluxo interno)
Object.assign(BoardEditor, {
  CPP_LOOP_ACCUM_TYPES: [
    { value: "none", label: "Nenhum" },
    { value: "vector<double>", label: "vector<double>" },
    { value: "vector<int>", label: "vector<int>" },
    { value: "vector<string>", label: "vector<string>" },
    { value: "double", label: "double" },
    { value: "int", label: "int" }
  ],

  inferCppForIterVar(initStr) {
    const clean = String(initStr || "")
      .replace(/"(?:[^"\\]|\\.)*"/g, " ")
      .replace(/'(?:[^'\\]|\\.)*'/g, " ")
      .trim();
    const dm = clean.match(/^(?:const\s+)?(?:(?:unsigned|signed|long|short)\s+)*(?:int|long|short|size_t|ptrdiff_t|auto|double|float|char|bool)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (dm) return dm[1];
    const assignM = clean.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (assignM) return assignM[1];
    return "i";
  },

  getCppLoopBlockConfig(node) {
    const bodyMode = node?.loopBodyMode === "blocks" ? "blocks" : "code";
    const isFor = node?.type === "cpp-for";
    const rawIter = typeof node?.loopIterVar === "string" ? node.loopIterVar.trim() : "";
    const iterVar = rawIter || (isFor ? this.inferCppForIterVar(node?.forInit !== undefined ? node.forInit : "int i = 0") : "i");
    const validAcc = new Set(this.CPP_LOOP_ACCUM_TYPES.map(t => t.value));
    const accumType = validAcc.has(node?.loopAccumType) ? node.loopAccumType : "vector<double>";
    const hasInnerBody = Array.isArray(node?.innerNodes) && node.innerNodes.length > 0;
    return { bodyMode, iterVar, accumType, hasInnerBody };
  },

  _cppAccumCppType(accumType) {
    if (accumType === "vector<int>") return "std::vector<int>";
    if (accumType === "vector<string>") return "std::vector<std::string>";
    if (accumType === "vector<double>") return "std::vector<double>";
    if (accumType === "int") return "int";
    if (accumType === "double") return "double";
    return "int";
  },

  _cppAccumElType(accumType) {
    if (accumType === "vector<int>") return "int";
    if (accumType === "vector<string>") return "std::string";
    if (accumType === "vector<double>") return "double";
    if (accumType === "int") return "int";
    return "double";
  },

  _isVectorAccumType(accumType) {
    return typeof accumType === "string" && accumType.startsWith("vector<");
  },

  setCppLoopBodyMode(nodeId, mode) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    const nextMode = mode === "blocks" ? "blocks" : "code";
    if (node.loopBodyMode === nextMode) return;
    this.pushHistory();
    node.loopBodyMode = nextMode;
    if (nextMode === "blocks" && !node.loopAccumType) {
      node.loopAccumType = "vector<double>";
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  setCppLoopAccumType(nodeId, accumType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    this.pushHistory();
    node.loopAccumType = accumType;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  setCppLoopIterVar(nodeId, varName) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    node.loopIterVar = String(varName || "").replace(/[^A-Za-z0-9_]/g, "") || "i";
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  // ======================== OPÇÃO B: SUBFLUXO INTERNO DO LOOP ========================

  enterCppLoopBody(nodeId) {
    if (!this.board) return false;
    const loopNode = this.board.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!loopNode) return false;
    this.closeRadialMenu?.();
    this.closeCppLoopPopups?.();

    if (loopNode.loopBodyMode !== "blocks") {
      loopNode.loopBodyMode = "blocks";
      if (!loopNode.loopAccumType) loopNode.loopAccumType = "vector<double>";
    }

    const cfg = this.getCppLoopBlockConfig(loopNode);
    if (!Array.isArray(loopNode.innerNodes)) loopNode.innerNodes = [];
    if (!Array.isArray(loopNode.innerArrows)) loopNode.innerArrows = [];

    if (!loopNode.innerNodes.length) {
      const iterNode = {
        id: this.genId("node"),
        type: "cpp-loop-iter",
        x: 80,
        y: 160,
        w: 175,
        h: 110,
        color: "neutral"
      };
      loopNode.innerNodes.push(iterNode);
      if (cfg.accumType !== "none") {
        const retNode = {
          id: this.genId("node"),
          type: "cpp-loop-ret",
          x: 520,
          y: 165,
          w: 175,
          h: 96,
          color: "neutral"
        };
        loopNode.innerNodes.push(retNode);
      }
    }

    const lbl = loopNode.type === "cpp-for" ? "FOR" : (loopNode.type === "cpp-do-while" ? "DO/WHILE" : "WHILE");
    this._groupStack = this._groupStack || [];
    this._groupStack.push({
      isLoopBody: true,
      loopNodeId: loopNode.id,
      groupNodeId: loopNode.id,
      groupName: `Corpo do ${lbl}`,
      parentNodes: this.board.nodes,
      parentArrows: this.board.arrows,
      parentStrokes: this.board.strokes || [],
      parentCadShapes: this.board.cadShapes || [],
      parentViewport: { ...(this.board.viewport || { panX: 0, panY: 0, zoom: 1 }) }
    });

    this.board.nodes = loopNode.innerNodes;
    this.board.arrows = loopNode.innerArrows;
    this.board.strokes = [];
    this.board.cadShapes = [];
    this.selectedItems = [];
    this.editingNodeId = null;
    this.history = [];

    const vpEl = typeof document !== "undefined" ? document.getElementById("board-viewport") : null;
    const rect = vpEl ? vpEl.getBoundingClientRect() : { width: 1000, height: 640 };
    const vw = rect.width || 1000;
    const vh = rect.height || 640;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of loopNode.innerNodes) {
      minX = Math.min(minX, n.x || 0);
      minY = Math.min(minY, n.y || 0);
      maxX = Math.max(maxX, (n.x || 0) + (n.w || 160));
      maxY = Math.max(maxY, (n.y || 0) + (n.h || 100));
    }
    const bw = Math.max(240, maxX - minX + 180);
    const bh = Math.max(180, maxY - minY + 180);
    const zoom = Math.max(0.5, Math.min(1.1, Math.min(vw / bw, vh / bh)));
    this.board.viewport = {
      zoom,
      panX: vw / 2 - ((minX + maxX) / 2) * zoom,
      panY: vh / 2 - ((minY + maxY) / 2) * zoom
    };

    this.applyViewportTransform?.();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs?.(true);
    return true;
  },

  _getActiveLoopFrameConfig() {
    const stack = this._groupStack || [];
    for (let i = stack.length - 1; i >= 0; i--) {
      const fr = stack[i];
      if (fr.isLoopBody) {
        const parentLoop = (fr.parentNodes || []).find(n => n.id === fr.loopNodeId);
        return parentLoop ? this.getCppLoopBlockConfig(parentLoop) : { iterVar: "i", accumType: "vector<double>" };
      }
    }
    return { iterVar: "i", accumType: "vector<double>" };
  },

  getCppLoopIterAnchors(node) {
    if (!node || node.type !== "cpp-loop-iter") return [];
    const cfg = this._getActiveLoopFrameConfig();
    const out = [
      { nodeId: node.id, portId: "out_0", kind: "out", label: cfg.iterVar || "i", type: "int", rx: 1, ry: cfg.accumType !== "none" ? 0.44 : 0.58, x: Math.round(node.x + node.w), y: Math.round(node.y + node.h * (cfg.accumType !== "none" ? 0.44 : 0.58)) }
    ];
    if (cfg.accumType !== "none") {
      out.push({
        nodeId: node.id,
        portId: "out_1",
        kind: "out",
        label: "acc",
        type: cfg.accumType,
        rx: 1,
        ry: 0.78,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * 0.78)
      });
    }
    return out;
  },

  getCppLoopRetAnchors(node) {
    if (!node || node.type !== "cpp-loop-ret") return [];
    const cfg = this._getActiveLoopFrameConfig();
    return [{
      nodeId: node.id,
      portId: "in_0",
      kind: "in",
      label: "próximo acc",
      type: cfg.accumType !== "none" ? cfg.accumType : "auto",
      rx: 0,
      ry: 0.58,
      x: Math.round(node.x),
      y: Math.round(node.y + node.h * 0.58)
    }];
  },

  renderCppLoopIterNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this._getActiveLoopFrameConfig();
    const portsHtml = this.getCppLoopIterAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="Saída ${escapeHtml(a.label)} (${escapeHtml(a.type)})"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-out">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(a.label)}</span>
      </div>
    `).join("");

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-cyan-300 dark:border-cyan-700 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(6,182,212,0.12); border-bottom:1px solid rgba(6,182,212,0.28);" class="px-2.5 py-1.5 flex items-center justify-center shrink-0 select-none">
            <span style="background:rgba(6,182,212,0.22); color:#0e7490;" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">ENTRADA DO LOOP</span>
          </div>
          <div class="flex-1 min-h-0 px-3 py-2 flex flex-col justify-center gap-1 font-mono text-[11px] text-slate-700 dark:text-slate-200">
            <div><span style="color:#0891b2; font-weight:700;">iter:</span> ${escapeHtml(cfg.iterVar)}</div>
            ${cfg.accumType !== "none" ? `<div><span style="color:#7c3aed; font-weight:700;">acc:</span> ${escapeHtml(cfg.accumType)}</div>` : ""}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `<div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>`).join("") : ""}
      </div>
    `;
  },

  renderCppLoopRetNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this._getActiveLoopFrameConfig();
    const portsHtml = this.getCppLoopRetAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="Entrada ${escapeHtml(a.label)}"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-in">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(a.label)}</span>
      </div>
    `).join("");

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(139,92,246,0.12); border-bottom:1px solid rgba(139,92,246,0.28);" class="px-2.5 py-1.5 flex items-center justify-center shrink-0 select-none">
            <span style="background:rgba(139,92,246,0.22); color:#6d28d9;" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">RETORNO LOOP</span>
          </div>
          <div class="flex-1 min-h-0 px-3 py-2 flex items-center justify-center font-mono text-[10.5px] text-slate-600 dark:text-slate-300 text-center">
            Atualiza <strong style="margin-left:4px; color:#7c3aed;">${escapeHtml(cfg.accumType)}</strong>
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `<div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>`).join("") : ""}
      </div>
    `;
  },

  // ======================== DETECÇÃO DE CADEIA (OPÇÃO A & B) ========================

  _VECTOR_MUTATOR_MODES: new Set(["push_back", "pop_back", "insert", "erase", "clear", "resize", "assign"]),

  findExternalLoopBodyTarget(nodes, arrows, loopNode) {
    const explicit = (arrows || []).find(a =>
      a.endBind?.nodeId === loopNode.id && a.endBind?.portId === "in_body_ret" && a.startBind?.nodeId
    );
    if (explicit) {
      return { nodeId: explicit.startBind.nodeId, portId: explicit.startBind.portId || "out_0", kind: "explicit" };
    }

    // Busca BFS a partir de out_iter e out_body_acc para encontrar mutadores cpp-vector conectados na lousa
    const queue = [];
    const visitedNodes = new Set([loopNode.id]);
    for (const a of (arrows || [])) {
      if (a.startBind?.nodeId === loopNode.id && (a.startBind?.portId === "out_iter" || a.startBind?.portId === "out_body_acc") && a.endBind?.nodeId) {
        queue.push(a.endBind.nodeId);
      }
    }
    let bestMutator = null;
    while (queue.length) {
      const nid = queue.shift();
      if (visitedNodes.has(nid)) continue;
      visitedNodes.add(nid);
      const n = (nodes || []).find(item => item.id === nid);
      if (!n) continue;
      if (n.type === "cpp-vector") {
        const vcfg = this.getCppVectorConfig(n);
        if (this._VECTOR_MUTATOR_MODES.has(vcfg.mode)) {
          bestMutator = { nodeId: n.id, portId: "out_vec", kind: "auto-vector" };
        }
      }
      if (n.type !== "cpp-output" && n.type !== "cpp-plot" && n.type !== "cpp-for" && n.type !== "cpp-while" && n.type !== "cpp-do-while") {
        for (const a of (arrows || [])) {
          if (a.startBind?.nodeId === nid && a.endBind?.nodeId && !visitedNodes.has(a.endBind.nodeId)) {
            queue.push(a.endBind.nodeId);
          }
        }
      }
    }
    return bestMutator;
  },

  findInnerLoopBodyTarget(loopNode) {
    const innerNodes = Array.isArray(loopNode.innerNodes) ? loopNode.innerNodes : [];
    const innerArrows = Array.isArray(loopNode.innerArrows) ? loopNode.innerArrows : [];
    const retNode = innerNodes.find(n => n.type === "cpp-loop-ret");
    if (!retNode) return null;
    const arr = this.findIncomingArrowInList(innerNodes, innerArrows, retNode.id, "in_0", 0);
    if (!arr || !arr.startBind?.nodeId) return null;
    return {
      nodeId: arr.startBind.nodeId,
      portId: arr.startBind.portId || "out_0",
      innerNodes,
      innerArrows
    };
  },

  // ======================== AVALIAÇÃO ESTÁTICA (JS) ========================

  _defaultAccumJsValue(accumType) {
    if (this._isVectorAccumType(accumType)) return [];
    if (accumType === "int" || accumType === "double") return 0;
    return null;
  },

  _coerceAccumJsValue(rawStr, accumType) {
    if (accumType === "none") return null;
    if (this._isVectorAccumType(accumType)) {
      const elType = this._cppAccumElType(accumType);
      return this._parseJsVecArray(rawStr, elType);
    }
    const n = Number(String(rawStr ?? "").trim());
    if (Number.isFinite(n)) return accumType === "int" ? Math.trunc(n) : n;
    return 0;
  },

  _formatAccumJsValue(val, accumType) {
    if (accumType === "none") return "0";
    if (this._isVectorAccumType(accumType)) {
      const elType = this._cppAccumElType(accumType);
      return this._formatJsVecArray(Array.isArray(val) ? val : [], elType);
    }
    return String(val ?? 0);
  },

  _stepJsVectorMutator(accArr, vecNode, iterCtx, resolveIncomingInCtx) {
    const vcfg = this.getCppVectorConfig(vecNode);
    const elType = vcfg.elType;
    const m = vcfg.mode;
    const arr = Array.isArray(accArr) ? [...accArr] : [];
    const rVal = resolveIncomingInCtx(vecNode, "in_val", 0);
    const rIdx = resolveIncomingInCtx(vecNode, "in_idx", 1);
    const rN = resolveIncomingInCtx(vecNode, "in_n", 1);

    const coerceVal = (fallback) => this._coerceJsVecElem((rVal && rVal.value !== "?") ? rVal.value : fallback, elType);
    const coerceInt = (portRes, fallback) => {
      const n = Number((portRes && portRes.value !== "?") ? portRes.value : fallback);
      return Number.isFinite(n) ? Math.trunc(n) : 0;
    };

    if (m === "push_back") {
      arr.push(coerceVal(vcfg.arg1 || "0"));
    } else if (m === "pop_back") {
      if (arr.length) arr.pop();
    } else if (m === "insert") {
      const idx = Math.max(0, Math.min(arr.length, coerceInt(rIdx, vcfg.arg1 || "0")));
      arr.splice(idx, 0, coerceVal(vcfg.arg2 || "0"));
    } else if (m === "erase") {
      const idx = coerceInt(rIdx, vcfg.arg1 || "0");
      if (idx >= 0 && idx < arr.length) arr.splice(idx, 1);
    } else if (m === "clear") {
      return [];
    } else if (m === "resize") {
      const n = Math.max(0, Math.min(5000, coerceInt(rN, vcfg.arg1 || "0")));
      const fill = this._coerceJsVecElem(vcfg.arg2 || "0", elType);
      while (arr.length < n) arr.push(fill);
      if (arr.length > n) arr.length = n;
    } else if (m === "assign") {
      const n = Math.max(0, Math.min(5000, coerceInt(rN, vcfg.arg1 || "0")));
      const val = coerceVal(vcfg.arg2 || "0");
      return Array.from({ length: n }, () => val);
    }
    return arr;
  },

  evaluateCppLoopBlocksValue(ctx, loopNode, portId, nextVisited) {
    const isFor = loopNode.type === "cpp-for";
    const isDoWhile = loopNode.type === "cpp-do-while";
    const bcfg = this.getCppLoopBlockConfig(loopNode);
    const lbl = isFor ? "for" : (isDoWhile ? "do/while" : "while");

    // Se estamos dentro de uma iteração simulada deste mesmo loop
    const rt = ctx?.loopRuntime?.[loopNode.id];
    if (rt && (portId === "out_iter" || portId === "out_body_acc")) {
      if (portId === "out_iter") return { label: bcfg.iterVar, type: "int", value: String(rt.iter) };
      return { label: "acc", type: bcfg.accumType, value: this._formatAccumJsValue(rt.acc, bcfg.accumType) };
    }
    if (portId === "out_iter" || portId === "out_body_acc") {
      return { label: portId === "out_iter" ? bcfg.iterVar : "acc", type: portId === "out_iter" ? "int" : bcfg.accumType, value: portId === "out_iter" ? "0" : this._formatAccumJsValue(this._defaultAccumJsValue(bcfg.accumType), bcfg.accumType) };
    }

    const lcfg = isFor ? this.getCppForConfig(loopNode) : this.getCppWhileConfig(loopNode);
    const env = {};
    for (let idx = 0; idx < lcfg.vars.length; idx++) {
      const resolved = this.resolveCppIncomingValueInCtx(ctx, loopNode, `in_${idx}`, idx, nextVisited);
      if (!resolved || resolved.value === "?") {
        return { label: lbl, type: bcfg.accumType === "none" ? "int" : bcfg.accumType, value: "?" };
      }
      const parsed = this.parseCppLiteralValue(resolved.value);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "char") env[lcfg.vars[idx]] = parsed.js;
      else return { label: lbl, type: bcfg.accumType === "none" ? "int" : bcfg.accumType, value: "?" };
    }

    let accVal = this._defaultAccumJsValue(bcfg.accumType);
    if (bcfg.accumType !== "none") {
      const inAcc = this.resolveCppIncomingValueInCtx(ctx, loopNode, "in_acc", lcfg.vars.length, nextVisited);
      if (inAcc && inAcc.value && inAcc.value !== "?") {
        accVal = this._coerceAccumJsValue(inAcc.value, bcfg.accumType);
      }
    }

    const innerTarget = this.findInnerLoopBodyTarget(loopNode);
    const extTarget = innerTarget ? null : this.findExternalLoopBodyTarget(ctx.nodes, ctx.arrows, loopNode);

    const runIterationStep = (iterJs) => {
      if (bcfg.accumType === "none") return;
      const iterState = { iter: iterJs, acc: accVal, accumType: bcfg.accumType };
      if (innerTarget) {
        const subCtx = {
          ...ctx,
          nodes: innerTarget.innerNodes,
          arrows: innerTarget.innerArrows,
          activeLoopId: loopNode.id,
          loopRuntime: { ...(ctx.loopRuntime || {}), [loopNode.id]: iterState }
        };
        const targetNode = innerTarget.innerNodes.find(n => n.id === innerTarget.nodeId);
        if (targetNode?.type === "cpp-vector" && this._VECTOR_MUTATOR_MODES.has(this.getCppVectorConfig(targetNode).mode)) {
          accVal = this._stepJsVectorMutator(accVal, targetNode, iterState, (nd, pId, idx) =>
            this.resolveCppIncomingValueInCtx(subCtx, nd, pId, idx, new Set([loopNode.id, targetNode.id]))
          );
        } else {
          const res = this.resolveCppPortSourceValueInCtx(subCtx, innerTarget.nodeId, innerTarget.portId, new Set([loopNode.id]));
          if (res && res.value !== "?") accVal = this._coerceAccumJsValue(res.value, bcfg.accumType);
        }
        return;
      }
      if (extTarget) {
        const subCtx = {
          ...ctx,
          loopRuntime: { ...(ctx.loopRuntime || {}), [loopNode.id]: iterState }
        };
        const targetNode = (ctx.nodes || []).find(n => n.id === extTarget.nodeId);
        if (targetNode?.type === "cpp-vector" && this._VECTOR_MUTATOR_MODES.has(this.getCppVectorConfig(targetNode).mode)) {
          accVal = this._stepJsVectorMutator(accVal, targetNode, iterState, (nd, pId, idx) =>
            this.resolveCppIncomingValueInCtx(subCtx, nd, pId, idx, new Set([loopNode.id, targetNode.id]))
          );
        } else {
          const res = this.resolveCppPortSourceValueInCtx(subCtx, extTarget.nodeId, extTarget.portId, new Set([loopNode.id]));
          if (res && res.value !== "?") accVal = this._coerceAccumJsValue(res.value, bcfg.accumType);
        }
      }
    };

    try {
      const names = Object.keys(env);
      const vals = names.map(k => env[k]);
      let iters = 0;
      if (isFor) {
        const jsInit = String(lcfg.init || "").trim()
          .replace(/^(?:const\s+)?(?:(?:unsigned|signed|long|short)\s+)*(?:int|long|short|size_t|ptrdiff_t|auto|double|float|char|bool)\s+/, "let ");
        const jsCond = String(lcfg.cond || "").trim() || "true";
        const jsStep = String(lcfg.step || "").trim();
        const safeRe = /^[A-Za-z0-9_+\-*/%().<>=!&|,\s'"]*$/;
        if (!safeRe.test(jsInit) || !safeRe.test(jsCond) || !safeRe.test(jsStep)) return { label: lbl, type: "auto", value: "?" };
        const fn = new Function(...names, "__stepFn", `"use strict"; ${jsInit ? `${jsInit};` : ""} let __c = 0; for (; ${jsCond}; ${jsStep}) { if (++__c > 1000) break; __stepFn(typeof ${bcfg.iterVar} !== "undefined" ? ${bcfg.iterVar} : __c - 1); } return __c;`);
        iters = fn(...vals, runIterationStep);
      } else {
        const expr = String(lcfg.cond || "").trim() || "false";
        const safeRe = /^[A-Za-z0-9_+\-*/%().<>=!&|\s:"']+$/;
        if (!safeRe.test(expr)) return { label: lbl, type: "auto", value: "?" };
        const condFn = new Function(...names, `"use strict"; return Boolean(${expr});`);
        if (isDoWhile) {
          do {
            runIterationStep(iters);
            iters++;
          } while (iters < 1000 && condFn(...vals));
        } else {
          while (iters < 1000 && condFn(...vals)) {
            runIterationStep(iters);
            iters++;
          }
        }
      }
      if (bcfg.accumType === "none") {
        return { label: lbl, type: "int", value: String(iters) };
      }
      return {
        label: lbl,
        type: bcfg.accumType,
        value: this._formatAccumJsValue(accVal, bcfg.accumType)
      };
    } catch (_) {
      return { label: lbl, type: bcfg.accumType === "none" ? "int" : bcfg.accumType, value: "?" };
    }
  },

  // ======================== COMPILAÇÃO C++20 ========================

  buildCppLoopBlocksExpr(ctx, loopNode, portId, perIterDelayUs, resolveSourceExpr, resolveIncomingExpr) {
    const isFor = loopNode.type === "cpp-for";
    const isDoWhile = loopNode.type === "cpp-do-while";
    const bcfg = this.getCppLoopBlockConfig(loopNode);
    const lcfg = isFor ? this.getCppForConfig(loopNode) : this.getCppWhileConfig(loopNode);
    const lbl = isFor ? "for" : (isDoWhile ? "do/while" : "while");

    // Dentro do corpo compilado deste loop, out_iter e out_body_acc resolvem para as variáveis locais do loop
    const lc = ctx?.loopCompile?.[loopNode.id];
    if (lc && portId === "out_iter") {
      return { expr: lc.iterVar, label: lc.iterVar, type: "int" };
    }
    if (lc && portId === "out_body_acc") {
      return { expr: lc.accVarName, label: "acc", type: bcfg.accumType };
    }

    const argExprs = lcfg.vars.map((vName, idx) => {
      const inc = resolveIncomingExpr(ctx, loopNode, `in_${idx}`, idx);
      if (!inc) throw new Error(`Variável "${vName}" do bloco ${lbl.toUpperCase()} está desconectada.`);
      return { vName, expr: inc.resolved.expr };
    });

    const accCppType = this._cppAccumCppType(bcfg.accumType);
    const accElType = this._cppAccumElType(bcfg.accumType);
    const accVarName = `__pd_acc_${loopNode.id.replace(/[^A-Za-z0-9_]/g, "_")}`;

    let initAccExpr = bcfg.accumType === "none"
      ? "0"
      : (this._isVectorAccumType(bcfg.accumType) ? `${accCppType}{}` : `${accCppType}{0}`);
    if (bcfg.accumType !== "none") {
      const incAcc = resolveIncomingExpr(ctx, loopNode, "in_acc", lcfg.vars.length);
      if (incAcc) {
        initAccExpr = this._isVectorAccumType(bcfg.accumType)
          ? `pd_cast<${accElType}>(${incAcc.resolved.expr})`
          : `pd_cast<${accCppType}>(${incAcc.resolved.expr})`;
      }
    }

    const innerTarget = this.findInnerLoopBodyTarget(loopNode);
    const extTarget = innerTarget ? null : this.findExternalLoopBodyTarget(ctx.nodes, ctx.arrows, loopNode);

    const compileCtx = {
      ...ctx,
      ...(innerTarget ? { nodes: innerTarget.innerNodes, arrows: innerTarget.innerArrows } : {}),
      activeLoopId: loopNode.id,
      loopCompile: {
        ...(ctx.loopCompile || {}),
        [loopNode.id]: { iterVar: bcfg.iterVar, accVarName, accumType: bcfg.accumType }
      }
    };

    let bodyStmt = "";
    const target = innerTarget || extTarget;
    if (target && bcfg.accumType !== "none") {
      const targetNode = (compileCtx.nodes || []).find(n => n.id === target.nodeId);
      const isVecMutator = targetNode?.type === "cpp-vector" && this._VECTOR_MUTATOR_MODES.has(this.getCppVectorConfig(targetNode).mode);
      if (isVecMutator && this._isVectorAccumType(bcfg.accumType)) {
        const vcfg = this.getCppVectorConfig(targetNode);
        const incVal = resolveIncomingExpr(compileCtx, targetNode, "in_val", 0);
        const incIdx = resolveIncomingExpr(compileCtx, targetNode, "in_idx", 1);
        const incN = resolveIncomingExpr(compileCtx, targetNode, "in_n", 1);
        const vExpr = incVal ? `pd_cast<${accElType}>(${incVal.resolved.expr})` : this._cppVecValExpr(vcfg.arg1 || vcfg.arg2 || "0", accElType);
        const v2Expr = incVal ? `pd_cast<${accElType}>(${incVal.resolved.expr})` : this._cppVecValExpr(vcfg.arg2 || "0", accElType);
        const idxExpr = incIdx ? `pd_cast<int>(${incIdx.resolved.expr})` : String(Math.trunc(Number(vcfg.arg1 || "0") || 0));
        const nExpr = incN ? `pd_cast<int>(${incN.resolved.expr})` : String(Math.max(0, Math.trunc(Number(vcfg.arg1 || "0") || 0)));

        if (vcfg.mode === "push_back") bodyStmt = `${accVarName}.push_back(${vExpr});`;
        else if (vcfg.mode === "pop_back") bodyStmt = `if (!${accVarName}.empty()) ${accVarName}.pop_back();`;
        else if (vcfg.mode === "insert") bodyStmt = `{ size_t _i = static_cast<size_t>(std::clamp(${idxExpr}, 0, static_cast<int>(${accVarName}.size()))); ${accVarName}.insert(${accVarName}.begin() + static_cast<std::ptrdiff_t>(_i), ${v2Expr}); }`;
        else if (vcfg.mode === "erase") bodyStmt = `{ int _i = ${idxExpr}; if (_i >= 0 && static_cast<size_t>(_i) < ${accVarName}.size()) ${accVarName}.erase(${accVarName}.begin() + _i); }`;
        else if (vcfg.mode === "clear") bodyStmt = `${accVarName}.clear();`;
        else if (vcfg.mode === "resize") bodyStmt = `${accVarName}.resize(static_cast<size_t>(std::max(0, ${nExpr})), ${this._cppVecValExpr(vcfg.arg2 || "0", accElType)});`;
        else if (vcfg.mode === "assign") bodyStmt = `${accVarName}.assign(static_cast<size_t>(std::max(0, ${nExpr})), ${v2Expr});`;
      } else {
        const res = resolveSourceExpr(target.nodeId, target.portId, compileCtx);
        bodyStmt = this._isVectorAccumType(bcfg.accumType)
          ? `${accVarName} = pd_cast<${accElType}>(${res.expr});`
          : `${accVarName} = pd_cast<${accCppType}>(${res.expr});`;
      }
    }

    const sleepStmt = perIterDelayUs > 0 ? `pd_sleep_us(${perIterDelayUs}LL);` : "";
    const varDeclLines = argExprs.map(a => `auto ${a.vName} = ${a.expr};`).join(" ");
    const iterDecls = (!isFor && !new RegExp(`\\b${bcfg.iterVar}\\b`).test(lcfg.cond) && !argExprs.some(a => a.vName === bcfg.iterVar))
      ? `int ${bcfg.iterVar} = 0; `
      : "";
    const iterInc = (!isFor && iterDecls) ? `++${bcfg.iterVar};` : "";
    const streamStmt = (portId === "out_body_acc" && bcfg.accumType !== "none")
      ? `__pd_ret(${accVarName});`
      : (portId === "out_iter" ? `__pd_ret(${bcfg.iterVar});` : "");
    const innerCode = [bodyStmt, streamStmt, sleepStmt, iterInc].filter(Boolean).join(" ");

    const loopHeader = isFor
      ? `for (${lcfg.init}; ${lcfg.cond || "true"}; ${lcfg.step}) { ${innerCode} }`
      : (isDoWhile
        ? `do { ${innerCode} } while (${lcfg.cond.trim() || "false"});`
        : `while (${lcfg.cond.trim() || "false"}) { ${innerCode} }`);

    if (streamStmt) {
      if (bcfg.accumType === "none") {
        return {
          expr: `[&](auto&& __pd_ret) { ${varDeclLines} ${iterDecls}${loopHeader} }`,
          label: portId === "out_iter" ? bcfg.iterVar : lbl,
          type: "int",
          isStreamCb: true
        };
      }
      return {
        expr: `[&](auto&& __pd_ret) { ${varDeclLines} ${iterDecls}${accCppType} ${accVarName} = ${initAccExpr}; ${loopHeader} }`,
        label: "acc",
        type: bcfg.accumType,
        isStreamCb: true
      };
    }

    if (bcfg.accumType === "none") {
      return {
        expr: `[&]() -> int { ${varDeclLines} ${iterDecls}int __pd_cnt = 0; ${isFor ? `for (${lcfg.init}; ${lcfg.cond || "true"}; ${lcfg.step}) { ++__pd_cnt; ${sleepStmt} }` : loopHeader} return __pd_cnt; }()`,
        label: lbl,
        type: "int"
      };
    }

    return {
      expr: `[&]() -> ${accCppType} { ${varDeclLines} ${iterDecls}${accCppType} ${accVarName} = ${initAccExpr}; ${loopHeader} return ${accVarName}; }()`,
      label: lbl,
      type: bcfg.accumType
    };
  }
});
