// PaperDash BoardEditor - board-cpp-set.js
// Bloco dedicado para operações em std::set<T> e std::unordered_set<T> (C/C++)
Object.assign(BoardEditor, {
  CPP_SET_TYPES: [
    { value: "int", label: "int" },
    { value: "double", label: "double" },
    { value: "std::string", label: "string" },
    { value: "char", label: "char" }
  ],

  CPP_SET_MODE_GROUPS: [
    {
      group: "Criação",
      modes: [
        { id: "literal", label: "Literal {v0, v1, ...}" },
        { id: "from_input", label: "Receber / Copiar (remove duplicatas)" }
      ]
    },
    {
      group: "Inserir / Remover",
      modes: [
        { id: "insert", label: "insert" },
        { id: "erase", label: "erase" },
        { id: "clear", label: "clear" }
      ]
    },
    {
      group: "Consulta",
      modes: [
        { id: "contains", label: "contains (existe?)" },
        { id: "size", label: "size" },
        { id: "empty", label: "empty" },
        { id: "to_vector", label: "elementos (vector)" }
      ]
    },
    {
      group: "Operações de Conjuntos",
      modes: [
        { id: "union", label: "união (A ∪ B)" },
        { id: "intersection", label: "interseção (A ∩ B)" },
        { id: "difference", label: "diferença (A − B)" }
      ]
    }
  ],

  getCppSetConfig(node) {
    const validT = new Set(this.CPP_SET_TYPES.map(t => t.value));
    const validModes = new Set();
    this.CPP_SET_MODE_GROUPS.forEach(g => g.modes.forEach(m => validModes.add(m.id)));
    return {
      kind: node?.setKind === "unordered_set" ? "unordered_set" : "set",
      elType: validT.has(node?.setElType) ? node.setElType : "int",
      mode: validModes.has(node?.setMode) ? node.setMode : "literal",
      name: typeof node?.setName === "string" ? node.setName.trim() : "",
      literal: node?.setLiteral !== undefined ? String(node.setLiteral) : "3, 1, 2, 3",
      argVal: node?.setArgVal !== undefined ? String(node.setArgVal) : "",
      argOther: node?.setArgOther !== undefined ? String(node.setArgOther) : ""
    };
  },

  _cppSetShortType(t) {
    return t === "std::string" ? "string" : t;
  },

  getCppSetAnchors(node) {
    if (!node || node.type !== "cpp-set") return [];
    const cfg = this.getCppSetConfig(node);
    const tShort = this._cppSetShortType(cfg.elType);
    const setPortType = `${cfg.kind}<${tShort}>`;
    const m = cfg.mode;

    const inDefs = [];
    if (m !== "literal") inDefs.push({ portId: "in_set", label: m === "union" || m === "intersection" || m === "difference" ? "A" : "set", type: setPortType });
    if (["union", "intersection", "difference"].includes(m)) {
      inDefs.push({ portId: "in_set2", label: "B", type: setPortType });
    }
    if (["insert", "erase", "contains"].includes(m)) {
      inDefs.push({ portId: "in_val", label: "val", type: tShort });
    }

    const outDefs = [{ portId: "out_set", label: "set", type: setPortType }];
    if (m === "contains") outDefs.push({ portId: "out_found", label: "existe", type: "bool" });
    else if (m === "erase") outDefs.push({ portId: "out_found", label: "rem", type: "bool" });
    else if (m === "size") outDefs.push({ portId: "out_aux", label: "tam", type: "int" });
    else if (m === "empty") outDefs.push({ portId: "out_aux", label: "vazio", type: "bool" });
    else if (m === "to_vector") outDefs.push({ portId: "out_vec", label: "vec", type: `vector<${tShort}>` });

    const distributeY = (count) => {
      if (count <= 1) return [0.58];
      const top = 0.36;
      const bot = 0.84;
      const res = [];
      for (let i = 0; i < count; i++) res.push(Number((top + ((bot - top) * i) / (count - 1)).toFixed(3)));
      return res;
    };
    const inYs = distributeY(inDefs.length);
    const outYs = distributeY(outDefs.length);

    return [
      ...inDefs.map((p, i) => ({
        nodeId: node.id, portId: p.portId, kind: "in", label: p.label, type: p.type,
        rx: 0, ry: inYs[i],
        x: Math.round(node.x), y: Math.round(node.y + node.h * inYs[i])
      })),
      ...outDefs.map((p, i) => ({
        nodeId: node.id, portId: p.portId, kind: "out", label: p.label, type: p.type,
        rx: 1, ry: outYs[i],
        x: Math.round(node.x + node.w), y: Math.round(node.y + node.h * outYs[i])
      }))
    ];
  },

  buildCppSetPortsHTML(node) {
    return this.getCppSetAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada ${a.label} (${a.type})` : `Saída ${a.label} (${a.type})`;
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

  _cmpJsSetElem(a, b, elType) {
    if (elType === "int" || elType === "double") return Number(a) - Number(b);
    const sa = String(a), sb = String(b);
    return sa < sb ? -1 : (sa > sb ? 1 : 0);
  },

  // Remove duplicatas e ordena (std::set é ordenado; unordered_set é exibido ordenado para ficar determinístico)
  _normalizeJsSet(arr, elType) {
    const uniq = [];
    const seen = new Set();
    for (const v of arr) {
      const key = typeof v + ":" + String(v);
      if (seen.has(key)) continue;
      seen.add(key);
      uniq.push(v);
    }
    uniq.sort((a, b) => this._cmpJsSetElem(a, b, elType));
    return uniq;
  },

  evaluateCppSetNode(node, ctx, nextVisited) {
    const cfg = this.getCppSetConfig(node);
    const m = cfg.mode;
    const elType = cfg.elType;
    const tShort = this._cppSetShortType(elType);
    const setPortType = `${cfg.kind}<${tShort}>`;

    const rSet = m !== "literal" ? this.resolveCppIncomingValueInCtx(ctx, node, "in_set", 0, nextVisited) : null;
    const rSet2 = ["union", "intersection", "difference"].includes(m)
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_set2", 1, nextVisited)
      : null;
    const rVal = ["insert", "erase", "contains"].includes(m)
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_val", 1, nextVisited)
      : null;

    const valid = (r) => !!(r && r.value && r.value !== "?");
    const getVal = () => this._coerceJsVecElem(valid(rVal) ? rVal.value : cfg.argVal, elType);
    const hasVal = () => valid(rVal) || cfg.argVal.trim() !== "";

    let arrA = m === "literal"
      ? this._parseJsVecArray(cfg.literal, elType)
      : (valid(rSet) ? this._parseJsVecArray(rSet.value, elType) : []);
    let cur = this._normalizeJsSet(arrA, elType);
    let found = false;

    if (m === "insert" && hasVal()) {
      cur = this._normalizeJsSet([...cur, getVal()], elType);
    } else if (m === "erase" && hasVal()) {
      const v = getVal();
      const before = cur.length;
      cur = cur.filter(x => this._cmpJsSetElem(x, v, elType) !== 0);
      found = cur.length < before;
    } else if (m === "clear") {
      cur = [];
    } else if (m === "contains") {
      found = hasVal() && cur.some(x => this._cmpJsSetElem(x, getVal(), elType) === 0);
    } else if (["union", "intersection", "difference"].includes(m)) {
      const arrB = valid(rSet2)
        ? this._normalizeJsSet(this._parseJsVecArray(rSet2.value, elType), elType)
        : this._normalizeJsSet(this._parseJsVecArray(cfg.argOther, elType), elType);
      const inB = (v) => arrB.some(x => this._cmpJsSetElem(x, v, elType) === 0);
      if (m === "union") cur = this._normalizeJsSet([...cur, ...arrB], elType);
      else if (m === "intersection") cur = cur.filter(inB);
      else cur = cur.filter(v => !inB(v));
    }

    return {
      arr: cur,
      setStr: this._formatJsVecArray(cur, elType),
      vecStr: this._formatJsVecArray(cur, elType),
      found,
      foundStr: found ? "true" : "false",
      sizeStr: String(cur.length),
      emptyStr: cur.length === 0 ? "true" : "false",
      setPortType,
      cfg
    };
  },

  evaluateCppSetPort(ctx, node, portId, nextVisited) {
    const res = this.evaluateCppSetNode(node, ctx, nextVisited);
    const lblBase = res.cfg.name || `set.${res.cfg.mode}`;
    const tShort = this._cppSetShortType(res.cfg.elType);
    if (portId === "out_found") return { label: `${lblBase}.found`, type: "bool", value: res.foundStr };
    if (portId === "out_aux") {
      return res.cfg.mode === "empty"
        ? { label: `${lblBase}.vazio`, type: "bool", value: res.emptyStr }
        : { label: `${lblBase}.tam`, type: "int", value: res.sizeStr };
    }
    if (portId === "out_vec") return { label: `${lblBase}.vec`, type: `vector<${tShort}>`, value: res.vecStr };
    return { label: lblBase, type: res.setPortType, value: res.setStr };
  },

  buildCppSetPortExpr(ctx, srcNode, portId, resolveIncomingExpr) {
    const cfg = this.getCppSetConfig(srcNode);
    const elType = cfg.elType;
    const tShort = this._cppSetShortType(elType);
    const cppContainer = cfg.kind === "unordered_set" ? "std::unordered_set" : "std::set";
    const setCppType = `${cppContainer}<${elType}>`;
    const setPortType = `${cfg.kind}<${tShort}>`;
    const m = cfg.mode;
    const lblBase = cfg.name || `set.${m}`;

    const incSet = m !== "literal" ? resolveIncomingExpr(ctx, srcNode, "in_set", 0) : null;
    const incSet2 = ["union", "intersection", "difference"].includes(m)
      ? resolveIncomingExpr(ctx, srcNode, "in_set2", 1)
      : null;
    const incVal = ["insert", "erase", "contains"].includes(m)
      ? resolveIncomingExpr(ctx, srcNode, "in_val", 1)
      : null;

    const literalOf = (raw) => {
      const items = this._parseJsVecArray(raw, elType)
        .map(v => (elType === "std::string" ? this.toCppStringLiteral(String(v)) : this._cppVecValExpr(String(v), elType)));
      return `${setCppType}{${items.join(", ")}}`;
    };

    const baseExpr = (incSet && incSet.resolved?.expr)
      ? `pd_make_set<${setCppType}>(${incSet.resolved.expr})`
      : `${setCppType}{}`;
    const otherExpr = (incSet2 && incSet2.resolved?.expr)
      ? `pd_make_set<${setCppType}>(${incSet2.resolved.expr})`
      : literalOf(cfg.argOther);
    const valExpr = (incVal && incVal.resolved?.expr)
      ? `pd_cast<${elType}>(${incVal.resolved.expr})`
      : this._cppVecValExpr(cfg.argVal || (elType === "std::string" ? "" : "0"), elType);

    let setLambda = baseExpr;
    let foundLambda = "false";
    let auxLambda = "0";
    let vecLambda = `std::vector<${elType}>{}`;

    if (m === "literal") {
      setLambda = literalOf(cfg.literal);
    } else if (m === "insert") {
      setLambda = `[&]() -> ${setCppType} { auto s = ${baseExpr}; s.insert(${valExpr}); return s; }()`;
    } else if (m === "erase") {
      setLambda = `[&]() -> ${setCppType} { auto s = ${baseExpr}; s.erase(${valExpr}); return s; }()`;
      foundLambda = `[&]() -> bool { auto s = ${baseExpr}; return s.erase(${valExpr}) > 0; }()`;
    } else if (m === "clear") {
      setLambda = `${setCppType}{}`;
    } else if (m === "contains") {
      foundLambda = `[&]() -> bool { auto s = ${baseExpr}; return s.contains(${valExpr}); }()`;
    } else if (m === "size") {
      auxLambda = `[&]() -> int { auto s = ${baseExpr}; return static_cast<int>(s.size()); }()`;
    } else if (m === "empty") {
      auxLambda = `[&]() -> bool { auto s = ${baseExpr}; return s.empty(); }()`;
    } else if (m === "to_vector") {
      vecLambda = `[&]() -> std::vector<${elType}> { auto s = ${baseExpr}; std::vector<${elType}> v(s.begin(), s.end()); std::sort(v.begin(), v.end()); return v; }()`;
    } else if (m === "union") {
      setLambda = `[&]() -> ${setCppType} { auto a = ${baseExpr}; auto b = ${otherExpr}; a.insert(b.begin(), b.end()); return a; }()`;
    } else if (m === "intersection") {
      setLambda = `[&]() -> ${setCppType} { auto a = ${baseExpr}; auto b = ${otherExpr}; ${setCppType} r; for (const auto& x : a) if (b.contains(x)) r.insert(x); return r; }()`;
    } else if (m === "difference") {
      setLambda = `[&]() -> ${setCppType} { auto a = ${baseExpr}; auto b = ${otherExpr}; ${setCppType} r; for (const auto& x : a) if (!b.contains(x)) r.insert(x); return r; }()`;
    }

    if (portId === "out_found") return { expr: foundLambda, label: `${lblBase}.found`, type: "bool" };
    if (portId === "out_aux") return { expr: auxLambda, label: `${lblBase}.aux`, type: m === "empty" ? "bool" : "int" };
    if (portId === "out_vec") return { expr: vecLambda, label: `${lblBase}.vec`, type: `vector<${tShort}>` };
    return { expr: setLambda, label: lblBase, type: setPortType };
  },

  buildCppSetPreviewHTML(node) {
    const cfg = this.getCppSetConfig(node);
    let res = null;
    try {
      const ctx = typeof this.getCppEvalRootCtx === "function"
        ? this.getCppEvalRootCtx()
        : { nodes: this.board?.nodes || [], arrows: this.board?.arrows || [], extInputs: null };
      res = this.evaluateCppSetNode(node, ctx, new Set([node.id]));
    } catch (_) {
      res = null;
    }
    if (!res) return `<span class="text-slate-500 dark:text-slate-400">--</span>`;
    if (cfg.mode === "contains") {
      return `<span style="color:var(--cpp-violet); font-weight:700;">existe:</span> ${res.foundStr}`;
    }
    if (cfg.mode === "erase") {
      return `<span style="color:var(--cpp-violet); font-weight:700;">rem:</span> ${res.foundStr} · size:${res.arr.length}`;
    }
    const maxShow = 5;
    const items = res.arr.slice(0, maxShow).map(v => escapeHtml(this._formatJsVecElem(v, cfg.elType))).join(", ");
    const more = res.arr.length > maxShow ? ", …" : "";
    return `<span style="color:var(--cpp-violet); font-weight:700;">size:${res.arr.length}</span> {${items}${more}}`;
  },

  renderCppSetNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppSetConfig(n);
    const m = cfg.mode;

    const tOptions = this.CPP_SET_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.elType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const modeOptions = this.CPP_SET_MODE_GROUPS.map(g =>
      `<optgroup label="${escapeHtml(g.group)}">${
        g.modes.map(md => `<option value="${escapeHtml(md.id)}" ${md.id === m ? "selected" : ""}>${escapeHtml(md.label)}</option>`).join("")
      }</optgroup>`
    ).join("");

    const field = (lbl, prop, val, placeholder) => `
      <label class="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
        <span class="w-9 shrink-0 text-right font-mono">${escapeHtml(lbl)}</span>
        <input type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(placeholder)}"
          oninput="BoardEditor.onCppSetFieldInput('${n.id}', '${prop}', this.value)"
          onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
          class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
      </label>
    `;

    const hasIncoming = (portId) => Array.isArray(this.board?.arrows) && this.board.arrows.some(a =>
      a.endBind?.nodeId === n.id && a.endBind?.portId === portId
    );
    const valPh = cfg.elType === "std::string" ? '"abc"' : "0";
    let paramsHtml = "";
    if (m === "literal") {
      paramsHtml = field("itens", "setLiteral", cfg.literal, "3, 1, 2, 3");
    } else if (["insert", "erase", "contains"].includes(m) && !hasIncoming("in_val")) {
      paramsHtml = field("val", "setArgVal", cfg.argVal, valPh);
    } else if (["union", "intersection", "difference"].includes(m) && !hasIncoming("in_set2")) {
      paramsHtml = field("B", "setArgOther", cfg.argOther, "{4, 5}");
    }

    const badgeText = cfg.name
      ? `${cfg.kind === "unordered_set" ? "USET" : "SET"} ${escapeHtml(cfg.name)}`
      : (cfg.kind === "unordered_set" ? "UNORDERED SET" : "SET");

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(124,58,237,0.10); border-bottom:1px solid rgba(124,58,237,0.25);" class="px-2.5 py-1.5 flex items-center justify-between gap-1 shrink-0 select-none">
            <span style="background:rgba(124,58,237,0.18); color:var(--cpp-violet-strong);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider truncate">${badgeText}</span>
            <select onchange="BoardEditor.onCppSetPropChange('${n.id}', 'setElType', this.value)"
              onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
              title="Tipo dos elementos"
              class="px-1 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
              ${tOptions}
            </select>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-between gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <div class="flex flex-col items-center gap-1.5">
              <input type="text" value="${escapeHtml(cfg.name)}" placeholder="nome"
                title="Nome da variável do Set (opcional)"
                oninput="BoardEditor.onCppSetFieldInput('${n.id}', 'setName', this.value)"
                onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
                class="w-32 px-2 py-1 rounded-md font-mono text-[11px] text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              <select onchange="BoardEditor.onCppSetPropChange('${n.id}', 'setMode', this.value)" onkeydown="event.stopPropagation()"
                class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
                ${modeOptions}
              </select>
            </div>
            ${paramsHtml}
            <div data-cpp-set-preview="${n.id}" class="px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 font-mono text-[10.5px] text-slate-700 dark:text-slate-200 truncate">
              ${this.buildCppSetPreviewHTML(n)}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppSetPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppSetPropChange(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-set");
    if (!node) return;
    this.pushHistory();
    node[prop] = value;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppSetFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-set");
    if (!node) return;
    node[prop] = value;
    const pv = document.querySelector(`[data-cpp-set-preview="${nodeId}"]`);
    if (pv) pv.innerHTML = this.buildCppSetPreviewHTML(node);
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  openCppSetContextMenu(nodeId, clientX, clientY) {
    document.getElementById("board-cpp-set-ctx-menu")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-set");
    if (!node) return;

    const menu = document.createElement("div");
    menu.id = "board-cpp-set-ctx-menu";
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 90, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppSetConfigModal('${node.id}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações do Set</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOut = (ev) => {
      if (!ev.target.closest("#board-cpp-set-ctx-menu")) {
        document.getElementById("board-cpp-set-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOut, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
  },

  openCppSetConfigModal(nodeId) {
    document.getElementById("board-cpp-set-ctx-menu")?.remove();
    document.getElementById("board-cpp-set-config-modal")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-set");
    if (!node) return;
    const cfg = this.getCppSetConfig(node);

    const tOptions = this.CPP_SET_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.elType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const inputStyle = "width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace; box-sizing:border-box;";
    const labelStyle = "display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;";

    const backdrop = document.createElement("div");
    backdrop.id = "board-cpp-set-config-modal";
    backdrop.setAttribute("onpointerdown", "event.stopPropagation()");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.onclick = (ev) => { if (ev.target === backdrop) backdrop.remove(); };
    backdrop.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:380px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#4c1d95; color:#ddd6fe; border:1px solid #6d28d9; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Set</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configuração</h3>
          </div>
          <button type="button" onclick="document.getElementById('board-cpp-set-config-modal')?.remove()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px; font-size:12px;">
          <div>
            <label style="${labelStyle}">Container C++</label>
            <select id="cpp-set-cfg-kind" style="${inputStyle}">
              <option value="set" ${cfg.kind === "set" ? "selected" : ""}>std::set (ordenado)</option>
              <option value="unordered_set" ${cfg.kind === "unordered_set" ? "selected" : ""}>std::unordered_set (hash)</option>
            </select>
          </div>
          <div>
            <label style="${labelStyle}">Nome da variável</label>
            <input id="cpp-set-cfg-name" type="text" value="${escapeHtml(cfg.name)}" placeholder="ex: ids, vistos" style="${inputStyle}">
          </div>
          <div>
            <label style="${labelStyle}">Tipo dos elementos</label>
            <select id="cpp-set-cfg-type" style="${inputStyle}">${tOptions}</select>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:10px; border-top:1px solid #1e293b;">
            <button type="button" onclick="document.getElementById('board-cpp-set-config-modal')?.remove()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppSetConfigModal('${node.id}')"
              style="background:#7c3aed; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  },

  saveCppSetConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-set");
    if (!node) return;
    this.pushHistory();
    node.setKind = document.getElementById("cpp-set-cfg-kind")?.value || "set";
    node.setName = (document.getElementById("cpp-set-cfg-name")?.value || "").trim();
    node.setElType = document.getElementById("cpp-set-cfg-type")?.value || "int";
    document.getElementById("board-cpp-set-config-modal")?.remove();
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  }
});
