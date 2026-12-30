// PaperDash BoardEditor - board-cpp-ternary.js
// Bloco do operador ternário:  (x OP y) ? então : senão   |   (cond) ? então : senão
Object.assign(BoardEditor.SHAPE_DEFS, {
  "cpp-ternary": {
    label: "Ternário (?:)",
    defaultW: 250,
    defaultH: 210,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  }
});

Object.assign(BoardEditor, {
  CPP_TERNARY_OPS: [
    { id: "gt", label: ">", cpp: ">" },
    { id: "lt", label: "<", cpp: "<" },
    { id: "ge", label: ">=", cpp: ">=" },
    { id: "le", label: "<=", cpp: "<=" },
    { id: "eq", label: "==", cpp: "==" },
    { id: "ne", label: "!=", cpp: "!=" },
    { id: "truthy", label: "é verdadeiro (bool)", cpp: null }
  ],

  getCppTernaryConfig(node) {
    const op = this.CPP_TERNARY_OPS.find(o => o.id === node?.ternOp) || this.CPP_TERNARY_OPS[0];
    const txt = (v, def) => (v !== undefined && v !== null ? String(v) : def);
    return {
      op: op.id,
      opMeta: op,
      isTruthy: op.id === "truthy",
      x: txt(node?.ternX, ""),
      y: txt(node?.ternY, "0"),
      a: txt(node?.ternThen, "1"),
      b: txt(node?.ternElse, "0")
    };
  },

  // Linhas do corpo (a ordem define também a posição vertical das portas)
  getCppTernaryRows(cfg) {
    const rows = [{ key: "x", portId: "in_0", prop: "ternX", label: cfg.isTruthy ? "cond" : "x", ph: cfg.isTruthy ? "true / 1" : "ex: 5" }];
    rows.push({ key: "op" });
    if (!cfg.isTruthy) rows.push({ key: "y", portId: "in_1", prop: "ternY", label: "y", ph: "ex: 0" });
    rows.push({ key: "a", portId: "in_2", prop: "ternThen", label: "então", ph: "valor se verdadeiro" });
    rows.push({ key: "b", portId: "in_3", prop: "ternElse", label: "senão", ph: "valor se falso" });
    return rows;
  },

  _cppTernaryLayout(node) {
    const top = 32, bottom = 4;
    const h = Math.max(1, node.h);
    const cfg = this.getCppTernaryConfig(node);
    const rows = this.getCppTernaryRows(cfg);
    const rowH = (h - top - bottom) / rows.length;
    const ryOf = (i) => Number(((top + (i + 0.5) * rowH) / h).toFixed(4));
    return { cfg, rows, ryOf, outRy: Number(((top + (h - top - bottom) / 2) / h).toFixed(4)) };
  },

  getCppTernaryAnchors(node) {
    if (!node || node.type !== "cpp-ternary") return [];
    const { rows, ryOf, outRy } = this._cppTernaryLayout(node);
    const anchors = [];
    rows.forEach((r, i) => {
      if (!r.portId) return;
      const ry = ryOf(i);
      anchors.push({
        nodeId: node.id,
        portId: r.portId,
        kind: "in",
        label: r.label,
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "?:",
      type: "auto",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },

  buildCppTernaryPortsHTML(node) {
    return this.getCppTernaryAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada ${a.label}` : "Saída do ternário (valor escolhido)";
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

  _isCppTernaryPortConnected(node, portId) {
    if (!this.board) return false;
    const ins = this.getCppTernaryAnchors(node).filter(a => a.kind === "in");
    const idx = Math.max(0, ins.findIndex(a => a.portId === portId));
    return !!this.findIncomingArrowToNodePort(node.id, portId, idx);
  },

  _inferCppTernaryType(text) {
    const p = this.parseCppLiteralValue(text);
    if (p.kind === "number") return /[.eE]/.test(String(text)) ? "double" : "int";
    if (p.kind === "bool") return "bool";
    if (p.kind === "string") return "string";
    if (p.kind === "char") return "char";
    return "auto";
  },

  // ---------- Avaliação em JS (pré-visualização) ----------
  _resolveCppTernaryOperand(ctx, node, portId, idx, inlineText, visited) {
    const r = this.resolveCppIncomingValueInCtx(ctx, node, portId, idx, visited);
    if (r) {
      const v = String(r.value ?? "").trim();
      if (!v || v === "?") return null;
      return { value: v, type: r.type || "auto", cppType: r.cppType, label: r.label || "" };
    }
    const t = String(inlineText ?? "").trim();
    if (!t) return null;
    return { value: t, type: this._inferCppTernaryType(t), label: t };
  },

  evaluateCppTernaryNode(node, ctx, visited) {
    const cfg = this.getCppTernaryConfig(node);
    const vx = this._resolveCppTernaryOperand(ctx, node, "in_0", 0, cfg.x, visited);
    if (!vx) return null;
    const px = this.parseCppLiteralValue(vx.value);

    let cond;
    if (cfg.isTruthy) {
      if (px.kind === "bool") cond = !!px.js;
      else if (px.kind === "number") cond = px.js !== 0;
      else if (px.kind === "string" || px.kind === "char") {
        const s = String(px.js);
        cond = !(s.length === 0 || s === "0" || s === "false");
      }
      else return null;
    } else {
      const vy = this._resolveCppTernaryOperand(ctx, node, "in_1", 1, cfg.y, visited);
      if (!vy) return null;
      const py = this.parseCppLiteralValue(vy.value);
      const isNum = (p) => p.kind === "number" || p.kind === "bool";
      const isStr = (p) => p.kind === "string" || p.kind === "char";
      let l, r;
      if (isNum(px) && isNum(py)) { l = Number(px.js); r = Number(py.js); }
      else if (isStr(px) && isStr(py)) { l = String(px.js); r = String(py.js); }
      else return null;
      switch (cfg.op) {
        case "gt": cond = l > r; break;
        case "lt": cond = l < r; break;
        case "ge": cond = l >= r; break;
        case "le": cond = l <= r; break;
        case "eq": cond = l === r; break;
        case "ne": cond = l !== r; break;
        default: return null;
      }
    }

    const sides = [
      this._resolveCppTernaryOperand(ctx, node, "in_2", cfg.isTruthy ? 1 : 2, cfg.a, visited),
      this._resolveCppTernaryOperand(ctx, node, "in_3", cfg.isTruthy ? 2 : 3, cfg.b, visited)
    ];
    const chosen = sides[cond ? 0 : 1];
    if (!chosen) return null;
    // No programa, com um lado inteiro e o outro real, o resultado é real
    const kinds = sides.map(side => this.cppScalarKind(side?.cppType || side?.type));
    return { cond, value: chosen.value, type: chosen.type, cppType: kinds[0] === kinds[1] ? kinds[0] : this.joinCppKinds(kinds) };
  },

  evaluateCppTernaryPort(ctx, node, visited) {
    const res = this.evaluateCppTernaryNode(node, ctx, visited);
    if (!res) return null;
    return { label: "?:", type: res.type, cppType: res.cppType, value: res.value };
  },

  buildCppTernaryPreviewHTML(node) {
    let res = null;
    try {
      const ctx = typeof this.getCppEvalRootCtx === "function"
        ? this.getCppEvalRootCtx()
        : { nodes: this.board?.nodes || [], arrows: this.board?.arrows || [], extInputs: null };
      res = this.evaluateCppTernaryNode(node, ctx, new Set([node.id]));
    } catch (_) {
      res = null;
    }
    if (!res) return `<span class="text-slate-500 dark:text-slate-400">aguardando...</span>`;
    const shown = String(res.value).length > 14 ? `${String(res.value).slice(0, 13)}…` : String(res.value);
    return `<span style="color:${res.cond ? "#059669" : "#e11d48"}; font-weight:700;">${res.cond ? "V" : "F"}</span> → ${escapeHtml(shown)}`;
  },

  // ---------- Geração de código C++ ----------
  buildCppTernaryPortExpr(ctx, srcNode, resolveIncomingExpr) {
    const cfg = this.getCppTernaryConfig(srcNode);
    const operand = (portId, idx, inline, name) => {
      const inc = resolveIncomingExpr(ctx, srcNode, portId, idx);
      if (inc && inc.resolved && inc.resolved.expr) {
        return { expr: inc.resolved.expr, type: inc.resolved.type || "auto" };
      }
      const t = String(inline ?? "").trim();
      if (!t) throw new Error(`Entrada "${name}" do bloco Ternário (?:) está desconectada e sem valor digitado.`);
      return { expr: t, type: this._inferCppTernaryType(t) };
    };

    const x = operand("in_0", 0, cfg.x, cfg.isTruthy ? "cond" : "x");
    let condExpr;
    if (cfg.isTruthy) {
      condExpr = `pd_cast<bool>(${x.expr})`;
    } else {
      const y = operand("in_1", 1, cfg.y, "y");
      const anyStr = x.type === "string" || y.type === "string";
      const lx = anyStr ? `pd_cast<std::string>(${x.expr})` : `(${x.expr})`;
      const ly = anyStr ? `pd_cast<std::string>(${y.expr})` : `(${y.expr})`;
      condExpr = `${lx} ${cfg.opMeta.cpp} ${ly}`;
    }

    const ai = cfg.isTruthy ? 1 : 2;
    const a = operand("in_2", ai, cfg.a, "então");
    const b = operand("in_3", ai + 1, cfg.b, "senão");
    const anyStrBranch = a.type === "string" || b.type === "string";
    const ae = anyStrBranch ? `pd_cast<std::string>(${a.expr})` : `(${a.expr})`;
    const be = anyStrBranch ? `pd_cast<std::string>(${b.expr})` : `(${b.expr})`;

    const num = new Set(["int", "double", "float", "short", "size_t", "unsigned"]);
    let outType = "auto";
    if (a.type === b.type) outType = a.type;
    else if (num.has(a.type) && num.has(b.type)) outType = (a.type === "double" || b.type === "double") ? "double" : a.type;

    return {
      expr: `((${condExpr}) ? ${ae} : ${be})`,
      label: "?:",
      type: outType
    };
  },

  // ---------- Renderização ----------
  renderCppTernaryNodeHTML(n, isSel, handles, showHandles) {
    const { cfg, rows } = this._cppTernaryLayout(n);
    const opOptions = this.CPP_TERNARY_OPS.map(o =>
      `<option value="${o.id}" ${o.id === cfg.op ? "selected" : ""}>${escapeHtml(o.label)}</option>`
    ).join("");

    const rowHtml = rows.map(r => {
      if (r.key === "op") {
        return `
          <div class="flex items-center justify-center" style="flex:1 1 0; min-height:0;">
            <select onchange="BoardEditor.onCppTernaryOpChange('${n.id}', this.value)" onkeydown="event.stopPropagation()"
              class="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              ${opOptions}
            </select>
          </div>`;
      }
      const connected = this._isCppTernaryPortConnected(n, r.portId);
      const sepColor = r.key === "a" ? "#059669" : (r.key === "b" ? "#e11d48" : "#64748b");
      const field = connected
        ? `<span class="flex-1 min-w-0 text-[10px] italic text-slate-500 dark:text-slate-400 truncate">← conectado</span>`
        : `<input type="text" value="${escapeHtml(cfg[r.key])}" placeholder="${escapeHtml(r.ph)}"
            oninput="BoardEditor.onCppTernaryFieldInput('${n.id}', '${r.prop}', this.value)"
            onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">`;
      return `
        <label class="flex items-center gap-1.5" style="flex:1 1 0; min-height:0;">
          <span class="w-9 shrink-0 text-right font-mono text-[10px] font-bold" style="color:${sepColor};">${escapeHtml(r.label)}</span>
          ${field}
        </label>`;
    }).join("");

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-fuchsia-300 dark:border-fuchsia-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="height:32px; background:rgba(192,38,211,0.10); border-bottom:1px solid rgba(192,38,211,0.25);" class="px-2.5 flex items-center justify-center shrink-0 select-none">
            <span style="background:rgba(192,38,211,0.18); color:var(--cpp-fuchsia);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">Ternário ?:</span>
          </div>
          <div class="flex-1 min-h-0 flex flex-col px-2" style="padding-bottom:4px;" onpointerdown="event.stopPropagation()">
            ${rowHtml}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppTernaryPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppTernaryOpChange(nodeId, newOp) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-ternary");
    if (!node) return;
    this.pushHistory();
    node.ternOp = newOp;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppTernaryFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-ternary");
    if (!node) return;
    node[prop] = value;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  }
});
