// PaperDash BoardEditor - board-cpp-math.js
// Bloco dedicado para operações matemáticas (<cmath>) em escalares e std::vector (C/C++)
Object.assign(BoardEditor, {
  CPP_MATH_OP_GROUPS: [
    {
      group: "Trigonometria",
      ops: [
        { id: "sin", label: "sin(x)", cppFn: "std::sin", arity: 1, trig: true },
        { id: "cos", label: "cos(x)", cppFn: "std::cos", arity: 1, trig: true },
        { id: "tan", label: "tan(x)", cppFn: "std::tan", arity: 1, trig: true }
      ]
    },
    {
      group: "Potência e Raiz",
      ops: [
        { id: "sqrt", label: "sqrt(x)", cppFn: "std::sqrt", arity: 1 },
        { id: "pow", label: "pow(x, y)", cppFn: "std::pow", arity: 2 }
      ]
    },
    {
      group: "Logaritmo e Exponencial",
      ops: [
        { id: "log", label: "log(x) [ln]", cppFn: "std::log", arity: 1 },
        { id: "log10", label: "log10(x)", cppFn: "std::log10", arity: 1 },
        { id: "exp", label: "exp(x) [e^x]", cppFn: "std::exp", arity: 1 }
      ]
    },
    {
      group: "Sinal e Arredondamento",
      ops: [
        { id: "abs", label: "abs(x)", cppFn: "std::fabs", arity: 1 },
        { id: "floor", label: "floor(x)", cppFn: "std::floor", arity: 1 },
        { id: "ceil", label: "ceil(x)", cppFn: "std::ceil", arity: 1 },
        { id: "round", label: "round(x)", cppFn: "std::round", arity: 1 }
      ]
    }
  ],

  _getCppMathOpMeta(opId) {
    for (const grp of this.CPP_MATH_OP_GROUPS) {
      const found = grp.ops.find(o => o.id === opId);
      if (found) return found;
    }
    return this.CPP_MATH_OP_GROUPS[0].ops[0];
  },

  getCppMathConfig(node) {
    const validOps = new Set();
    this.CPP_MATH_OP_GROUPS.forEach(g => g.ops.forEach(o => validOps.add(o.id)));
    const op = validOps.has(node?.mathOp) ? node.mathOp : "sin";
    const angleMode = node?.mathAngleMode === "deg" ? "deg" : "rad";
    return {
      op,
      meta: this._getCppMathOpMeta(op),
      angleMode,
      inlineX: node?.mathInlineX !== undefined ? String(node.mathInlineX) : "",
      arg: node?.mathArg !== undefined ? String(node.mathArg) : "2"
    };
  },

  getCppMathAnchors(node) {
    if (!node || node.type !== "cpp-math") return [];
    const cfg = this.getCppMathConfig(node);
    const isBinary = cfg.meta.arity === 2;
    const anchors = [
      {
        nodeId: node.id,
        portId: "in_0",
        kind: "in",
        label: "x",
        type: "double|vector",
        rx: 0,
        ry: isBinary ? 0.44 : 0.60,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * (isBinary ? 0.44 : 0.60))
      }
    ];
    if (isBinary) {
      anchors.push({
        nodeId: node.id,
        portId: "in_1",
        kind: "in",
        label: "y",
        type: "double|vector",
        rx: 0,
        ry: 0.78,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * 0.78)
      });
    }
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: `${cfg.op}`,
      type: "auto",
      rx: 1,
      ry: 0.60,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * 0.60)
    });
    return anchors;
  },

  buildCppMathPortsHTML(node) {
    return this.getCppMathAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada ${a.label} (${a.type})` : `Saída ${a.label} (escalar ou vector)`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          <span class="cpp-port-label">${escapeHtml(a.label)}</span>
        </div>
      `;
    }).join("");
  },

  _parseCppMathInputValue(rawStr) {
    const s = String(rawStr ?? "").trim();
    if (!s || s === "?" || s === "--") return null;
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      const inner = s.slice(1, -1).trim();
      if (!inner) return { isVec: true, values: [] };
      const parts = typeof this.splitCppTopLevel === "function"
        ? this.splitCppTopLevel(inner, ",")
        : inner.split(",");
      const values = parts.map(tok => {
        const t = String(tok).trim();
        if (t === "true") return 1;
        if (t === "false") return 0;
        const n = Number(t);
        return Number.isFinite(n) ? n : NaN;
      });
      return { isVec: true, values };
    }
    if (s === "true") return { isVec: false, value: 1 };
    if (s === "false") return { isVec: false, value: 0 };
    const n = Number(s);
    if (Number.isFinite(n)) return { isVec: false, value: n };
    if (typeof this.parseCppLiteralValue === "function") {
      const lit = this.parseCppLiteralValue(s);
      if (lit && lit.kind === "number" && Number.isFinite(lit.js)) {
        return { isVec: false, value: lit.js };
      }
    }
    return null;
  },

  _formatCppMathNum(num) {
    if (!Number.isFinite(num)) return "nan";
    const clean = Math.abs(num) < 1e-12 ? 0 : num;
    if (Math.abs(clean) >= 1e9 || (clean !== 0 && Math.abs(clean) < 1e-6)) {
      return String(Number(clean.toPrecision(6)));
    }
    return String(Number(clean.toFixed(6)));
  },

  _applyJsMathOp(op, x, y, angleMode) {
    const rad = angleMode === "deg" ? (x * Math.PI / 180) : x;
    switch (op) {
      case "sin": return Math.sin(rad);
      case "cos": return Math.cos(rad);
      case "tan": return Math.tan(rad);
      case "sqrt": return Math.sqrt(x);
      case "pow": return Math.pow(x, y);
      case "log": return Math.log(x);
      case "log10": return Math.log10(x);
      case "exp": return Math.exp(x);
      case "abs": return Math.abs(x);
      case "floor": return Math.floor(x);
      case "ceil": return Math.ceil(x);
      case "round": return Math.round(x);
      default: return x;
    }
  },

  evaluateCppMathNode(node, ctx, nextVisited) {
    const cfg = this.getCppMathConfig(node);
    const rIn0 = this.resolveCppIncomingValueInCtx(ctx, node, "in_0", 0, nextVisited);
    const rawX = (rIn0 && rIn0.value && rIn0.value !== "?") ? rIn0.value : cfg.inlineX;
    const parsedX = this._parseCppMathInputValue(rawX);
    if (!parsedX) return null;

    let parsedY = { isVec: false, value: 0 };
    if (cfg.meta.arity === 2) {
      const rIn1 = this.resolveCppIncomingValueInCtx(ctx, node, "in_1", 1, nextVisited);
      const rawY = (rIn1 && rIn1.value && rIn1.value !== "?") ? rIn1.value : (cfg.arg || "2");
      const py = this._parseCppMathInputValue(rawY);
      if (!py) return null;
      parsedY = py;
    }

    if (parsedX.isVec || parsedY.isVec) {
      const vx = parsedX.isVec ? parsedX.values : [parsedX.value];
      const vy = parsedY.isVec ? parsedY.values : [parsedY.value];
      const len = (parsedX.isVec && parsedY.isVec)
        ? Math.min(vx.length, vy.length)
        : (parsedX.isVec ? vx.length : vy.length);
      const outArr = [];
      for (let i = 0; i < len; i++) {
        const xv = parsedX.isVec ? vx[i] : parsedX.value;
        const yv = parsedY.isVec ? vy[i] : parsedY.value;
        outArr.push(this._applyJsMathOp(cfg.op, xv, yv, cfg.angleMode));
      }
      const formatted = outArr.map(v => this._formatCppMathNum(v));
      return {
        isVec: true,
        values: outArr,
        valueStr: `{${formatted.join(", ")}}`,
        type: "vector<double>"
      };
    }

    const resVal = this._applyJsMathOp(cfg.op, parsedX.value, parsedY.value, cfg.angleMode);
    return {
      isVec: false,
      value: resVal,
      valueStr: this._formatCppMathNum(resVal),
      type: "double"
    };
  },

  evaluateCppMathPort(ctx, node, nextVisited) {
    const cfg = this.getCppMathConfig(node);
    const res = this.evaluateCppMathNode(node, ctx, nextVisited);
    if (!res) return null;
    return {
      label: `${cfg.op}(...)`,
      type: res.type,
      value: res.valueStr
    };
  },

  _toCppMathArgExpr(rawStr, fallbackExpr) {
    const parsed = this._parseCppMathInputValue(rawStr);
    if (!parsed) return fallbackExpr;
    if (parsed.isVec) {
      const elems = parsed.values.map(v => {
        if (!Number.isFinite(v)) return "0.0";
        return String(v).includes(".") || String(v).includes("e") ? String(v) : `${v}.0`;
      });
      return `std::vector<double>{${elems.join(", ")}}`;
    }
    const v = parsed.value;
    const numLit = String(v).includes(".") || String(v).includes("e") ? String(v) : `${v}.0`;
    return numLit;
  },

  buildCppMathPortExpr(ctx, srcNode, resolveIncomingExpr) {
    const cfg = this.getCppMathConfig(srcNode);
    const incX = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
    let xExpr = "";
    if (incX && incX.resolved && incX.resolved.expr) {
      xExpr = incX.resolved.expr;
    } else if (cfg.inlineX.trim()) {
      xExpr = this._toCppMathArgExpr(cfg.inlineX, "");
    }
    if (!xExpr) {
      throw new Error(`Entrada x do bloco Matemática (${cfg.op}) está desconectada.`);
    }

    const argInLambda = (idx) => {
      const base = `static_cast<double>(_a${idx})`;
      if (idx === 0 && cfg.meta.trig && cfg.angleMode === "deg") {
        return `(${base} * 0.017453292519943295)`;
      }
      return base;
    };

    if (cfg.meta.arity === 2) {
      const incY = resolveIncomingExpr(ctx, srcNode, "in_1", 1);
      const yExpr = (incY && incY.resolved && incY.resolved.expr)
        ? incY.resolved.expr
        : this._toCppMathArgExpr(cfg.arg || "2", "2.0");
      return {
        expr: `pd_eval_op([](size_t, const auto&...) {}, [](const auto& _a0, const auto& _a1) -> double { return ${cfg.meta.cppFn}(${argInLambda(0)}, static_cast<double>(_a1)); }, ${xExpr}, ${yExpr})`,
        label: `${cfg.op}(x, y)`,
        type: "auto"
      };
    }

    return {
      expr: `pd_eval_op([](size_t, const auto&...) {}, [](const auto& _a0) -> double { return ${cfg.meta.cppFn}(${argInLambda(0)}); }, ${xExpr})`,
      label: `${cfg.op}(x)`,
      type: "auto"
    };
  },

  buildCppMathPreviewHTML(node) {
    let evalRes = null;
    try {
      const ctx = typeof this.getCppEvalRootCtx === "function"
        ? this.getCppEvalRootCtx()
        : { nodes: this.board?.nodes || [], arrows: this.board?.arrows || [], extInputs: null };
      evalRes = this.evaluateCppMathNode(node, ctx, new Set([node.id]));
    } catch (_) {
      evalRes = null;
    }
    if (!evalRes) {
      return `<span class="text-slate-500 dark:text-slate-400">aguardando x...</span>`;
    }
    if (evalRes.isVec) {
      const maxShow = 4;
      const slice = evalRes.values.slice(0, maxShow).map(v => this._formatCppMathNum(v)).join(", ");
      const more = evalRes.values.length > maxShow ? ", …" : "";
      return `<span style="color:var(--cpp-sky); font-weight:700;">vec[${evalRes.values.length}]</span> {${escapeHtml(slice)}${more}}`;
    }
    return `<span style="color:var(--cpp-sky); font-weight:700;">=</span> ${escapeHtml(evalRes.valueStr)}`;
  },

  renderCppMathNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppMathConfig(n);
    const hasIn0Conn = Array.isArray(this.board?.arrows) && this.board.arrows.some(a =>
      a.to?.nodeId === n.id && (a.to?.portId === "in_0" || !a.to?.portId)
    );
    const hasIn1Conn = cfg.meta.arity === 2 && Array.isArray(this.board?.arrows) && this.board.arrows.some(a =>
      a.to?.nodeId === n.id && a.to?.portId === "in_1"
    );

    const opOptions = this.CPP_MATH_OP_GROUPS.map(g =>
      `<optgroup label="${escapeHtml(g.group)}">${
        g.ops.map(o => `<option value="${escapeHtml(o.id)}" ${o.id === cfg.op ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("")
      }</optgroup>`
    ).join("");

    const fieldRow = (lbl, prop, val, placeholder) => `
      <label class="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
        <span class="w-4 shrink-0 text-right font-mono">${escapeHtml(lbl)}</span>
        <input type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(placeholder)}"
          oninput="BoardEditor.onCppMathFieldInput('${n.id}', '${prop}', this.value)"
          onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
          class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
      </label>
    `;

    let extraInputHtml = "";
    if (!hasIn0Conn) {
      extraInputHtml += fieldRow("x", "mathInlineX", cfg.inlineX, "ex: 16 ou {1, 4, 9}");
    }
    if (cfg.meta.arity === 2 && !hasIn1Conn) {
      extraInputHtml += fieldRow("y", "mathArg", cfg.arg, "2");
    }

    const trigToggleHtml = cfg.meta.trig
      ? `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppMathAngleMode('${n.id}')"
          title="Alternar Radianos (rad) / Graus (deg)"
          style="background:rgba(14,165,233,0.14); color:var(--cpp-sky-strong); border:1px solid rgba(14,165,233,0.3); position:absolute; right:8px;"
          class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase cursor-pointer hover:opacity-85 shrink-0">${cfg.angleMode}</button>`
      : "";

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(14,165,233,0.10); border-bottom:1px solid rgba(14,165,233,0.25); position:relative;" class="px-2.5 py-1.5 flex items-center justify-center shrink-0 select-none">
            <span style="background:rgba(14,165,233,0.18); color:var(--cpp-sky-strong);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider truncate">MATEMÁTICA</span>
            ${trigToggleHtml}
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-between gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <select onchange="BoardEditor.onCppMathOpChange('${n.id}', this.value)" onkeydown="event.stopPropagation()"
              class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              ${opOptions}
            </select>
            ${extraInputHtml}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppMathPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppMathOpChange(nodeId, newOp) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-math");
    if (!node) return;
    this.pushHistory();
    node.mathOp = newOp;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  toggleCppMathAngleMode(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-math");
    if (!node) return;
    this.pushHistory();
    node.mathAngleMode = node.mathAngleMode === "deg" ? "rad" : "deg";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppMathFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-math");
    if (!node) return;
    node[prop] = value;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  }
});
