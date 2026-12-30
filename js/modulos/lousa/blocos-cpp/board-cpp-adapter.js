// PaperDash BoardEditor - board-cpp-adapter.js
// Bloco dedicado para std::stack, std::queue, std::deque e std::priority_queue (C/C++)
Object.assign(BoardEditor.SHAPE_DEFS, {
  "cpp-adapter": {
    label: "Stack / Queue / Deque",
    defaultW: 270,
    defaultH: 205,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  }
});

Object.assign(BoardEditor, {
  CPP_ADAPTER_KINDS: [
    { id: "stack", label: "stack (Pilha LIFO)", badge: "STACK" },
    { id: "queue", label: "queue (Fila FIFO)", badge: "QUEUE" },
    { id: "deque", label: "deque (Fila Dupla)", badge: "DEQUE" },
    { id: "priority_queue", label: "priority_queue (Heap)", badge: "PQUEUE" }
  ],

  CPP_ADAPTER_TYPES: [
    { value: "int", label: "int" },
    { value: "double", label: "double" },
    { value: "std::string", label: "string" },
    { value: "char", label: "char" },
    { value: "bool", label: "bool" }
  ],

  CPP_ADAPTER_MODE_GROUPS: [
    {
      group: "Criação",
      modes: [
        { id: "literal", label: "Literal {v0, v1, ...}", kinds: null },
        { id: "from_input", label: "Receber / Converter", kinds: null }
      ]
    },
    {
      group: "Inserção",
      modes: [
        { id: "push", label: "push", kinds: null },
        { id: "push_front", label: "push_front (início)", kinds: ["deque"] }
      ]
    },
    {
      group: "Remoção",
      modes: [
        { id: "pop", label: "pop (remover)", kinds: null },
        { id: "pop_get", label: "pop + obter valor", kinds: null },
        { id: "pop_front", label: "pop_front (início)", kinds: ["deque"] },
        { id: "pop_back", label: "pop_back (fim)", kinds: ["deque"] },
        { id: "clear", label: "clear (limpar)", kinds: null }
      ]
    },
    {
      group: "Consulta",
      modes: [
        { id: "top", label: "top (topo)", kinds: ["stack", "priority_queue"] },
        { id: "front", label: "front (início)", kinds: ["queue", "deque"] },
        { id: "back", label: "back (fim)", kinds: ["queue", "deque"] },
        { id: "at", label: "at[i] (índice)", kinds: ["deque"] },
        { id: "size", label: "size", kinds: null },
        { id: "empty", label: "empty", kinds: null },
        { id: "to_vector", label: "to_vector (elementos)", kinds: null }
      ]
    }
  ],

  _isCppAdapterModeAllowed(kind, modeId) {
    for (const grp of this.CPP_ADAPTER_MODE_GROUPS) {
      const found = grp.modes.find(m => m.id === modeId);
      if (found) return !found.kinds || found.kinds.includes(kind);
    }
    return false;
  },

  getCppAdapterConfig(node) {
    const validKinds = new Set(this.CPP_ADAPTER_KINDS.map(k => k.id));
    const kind = validKinds.has(node?.adapterKind) ? node.adapterKind : "stack";
    const validT = new Set(this.CPP_ADAPTER_TYPES.map(t => t.value));
    const elType = validT.has(node?.adapterElType) ? node.adapterElType : "int";
    let mode = typeof node?.adapterMode === "string" && this._isCppAdapterModeAllowed(kind, node.adapterMode)
      ? node.adapterMode
      : "literal";
    const pqOrder = node?.adapterPqOrder === "min" ? "min" : "max";
    return {
      kind,
      elType,
      mode,
      pqOrder,
      name: typeof node?.adapterName === "string" ? node.adapterName.trim() : "",
      literal: node?.adapterLiteral !== undefined ? String(node.adapterLiteral) : "10, 20, 30",
      argVal: node?.adapterArgVal !== undefined ? String(node.adapterArgVal) : "",
      argIdx: node?.adapterArgIdx !== undefined ? String(node.adapterArgIdx) : "0"
    };
  },

  _cppAdapterShortType(t) {
    return t === "std::string" ? "string" : t;
  },

  _cppAdapterCppType(cfg) {
    if (cfg.kind === "priority_queue" && cfg.pqOrder === "min") {
      return `std::priority_queue<${cfg.elType}, std::vector<${cfg.elType}>, std::greater<${cfg.elType}>>`;
    }
    return `std::${cfg.kind}<${cfg.elType}>`;
  },

  getCppAdapterAnchors(node) {
    if (!node || node.type !== "cpp-adapter") return [];
    const cfg = this.getCppAdapterConfig(node);
    const tShort = this._cppAdapterShortType(cfg.elType);
    const contPortType = `${cfg.kind}<${tShort}>`;
    const m = cfg.mode;

    const inDefs = [];
    if (m !== "literal") {
      inDefs.push({ portId: "in_cont", label: cfg.kind === "priority_queue" ? "pq" : cfg.kind, type: contPortType });
    }
    if (["push", "push_front"].includes(m)) {
      inDefs.push({ portId: "in_val", label: "val", type: tShort });
    } else if (m === "at") {
      inDefs.push({ portId: "in_idx", label: "i", type: "int" });
    }

    const outDefs = [{ portId: "out_cont", label: cfg.kind === "priority_queue" ? "pq" : cfg.kind, type: contPortType }];
    if (["top", "front", "back", "at"].includes(m)) {
      outDefs.push({ portId: "out_val", label: m, type: tShort });
    } else if (m === "pop_get") {
      outDefs.push({ portId: "out_val", label: "val", type: tShort });
    } else if (m === "size") {
      outDefs.push({ portId: "out_aux", label: "tam", type: "int" });
    } else if (m === "empty") {
      outDefs.push({ portId: "out_aux", label: "vazio", type: "bool" });
    } else if (m === "to_vector") {
      outDefs.push({ portId: "out_vec", label: "vec", type: `vector<${tShort}>` });
    }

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

  buildCppAdapterPortsHTML(node) {
    return this.getCppAdapterAnchors(node).map(a => {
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

  // Um item escrito pela pessoa, no tipo do bloco; vazio não conta
  _parseJsVecElem(raw, elType) {
    return String(raw ?? "").trim() === "" ? null : this._coerceJsVecElem(raw, elType);
  },

  _toCppVecElemLit(value, elType) {
    if (value === null || value === undefined) return `${elType}{}`;
    return elType === "std::string" ? this.toCppStringLiteral(String(value)) : this._formatJsVecElem(value, elType);
  },

  _parseJsAdapterSeq(rawStr, elType) {
    const s = String(rawStr ?? "").trim();
    if (!s || s === "?" || s === "--") return [];
    const inner = ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]")))
      ? s.slice(1, -1).trim()
      : s;
    if (!inner) return [];
    const parts = typeof this.splitCppTopLevel === "function"
      ? this.splitCppTopLevel(inner, ",")
      : inner.split(",");
    return parts
      .map(p => this._parseJsVecElem(p, elType))
      .filter(v => v !== null && v !== undefined);
  },

  _sortJsPriorityQueue(arr, cfg) {
    const copy = [...arr];
    const cmp = (a, b) => {
      if (cfg.elType === "int" || cfg.elType === "double") return Number(a) - Number(b);
      if (cfg.elType === "bool") return (a ? 1 : 0) - (b ? 1 : 0);
      const sa = String(a), sb = String(b);
      return sa < sb ? -1 : (sa > sb ? 1 : 0);
    };
    copy.sort((a, b) => (cfg.pqOrder === "min" ? cmp(a, b) : cmp(b, a)));
    return copy;
  },

  evaluateCppAdapterNode(node, ctx, nextVisited) {
    const cfg = this.getCppAdapterConfig(node);
    const m = cfg.mode;
    const elType = cfg.elType;
    const tShort = this._cppAdapterShortType(elType);
    const contPortType = `${cfg.kind}<${tShort}>`;

    const rCont = m !== "literal" ? this.resolveCppIncomingValueInCtx(ctx, node, "in_cont", 0, nextVisited) : null;
    const rVal = ["push", "push_front"].includes(m)
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_val", 1, nextVisited)
      : null;
    const rIdx = m === "at"
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_idx", 1, nextVisited)
      : null;

    let arr = [];
    if (m === "literal") {
      arr = this._parseJsAdapterSeq(cfg.literal, elType);
      if (cfg.kind === "priority_queue") arr = this._sortJsPriorityQueue(arr, cfg);
    } else {
      if (!rCont || !rCont.value || rCont.value === "?") return null;
      arr = this._parseJsAdapterSeq(rCont.value, elType);
      if (cfg.kind === "priority_queue") arr = this._sortJsPriorityQueue(arr, cfg);
    }

    const rawVal = (rVal && rVal.value !== undefined && rVal.value !== "?") ? rVal.value : cfg.argVal;
    const parsedVal = this._parseJsVecElem(rawVal, elType);
    const rawIdx = (rIdx && rIdx.value !== undefined && rIdx.value !== "?") ? rIdx.value : cfg.argIdx;
    const idxNum = parseInt(String(rawIdx || "0").trim(), 10) || 0;

    let outValStr = "?";
    let auxStr = "";
    let nextArr = [...arr];

    if (m === "push") {
      if (parsedVal !== null && parsedVal !== undefined) {
        nextArr.push(parsedVal);
        if (cfg.kind === "priority_queue") nextArr = this._sortJsPriorityQueue(nextArr, cfg);
      }
    } else if (m === "push_front") {
      if (parsedVal !== null && parsedVal !== undefined) nextArr.unshift(parsedVal);
    } else if (m === "pop" || m === "pop_get") {
      if (nextArr.length) {
        let removed;
        if (cfg.kind === "stack") removed = nextArr.pop();
        else removed = nextArr.shift(); // queue, priority_queue (ordenado desc/asc)
        outValStr = this._formatJsVecElem(removed, elType);
      }
    } else if (m === "pop_front") {
      if (nextArr.length) nextArr.shift();
    } else if (m === "pop_back") {
      if (nextArr.length) nextArr.pop();
    } else if (m === "clear") {
      nextArr = [];
    } else if (m === "top") {
      if (nextArr.length) {
        const el = cfg.kind === "stack" ? nextArr[nextArr.length - 1] : nextArr[0];
        outValStr = this._formatJsVecElem(el, elType);
      }
    } else if (m === "front") {
      if (nextArr.length) outValStr = this._formatJsVecElem(nextArr[0], elType);
    } else if (m === "back") {
      if (nextArr.length) outValStr = this._formatJsVecElem(nextArr[nextArr.length - 1], elType);
    } else if (m === "at") {
      if (idxNum >= 0 && idxNum < nextArr.length) {
        outValStr = this._formatJsVecElem(nextArr[idxNum], elType);
      }
    } else if (m === "size") {
      auxStr = String(nextArr.length);
    } else if (m === "empty") {
      auxStr = nextArr.length === 0 ? "true" : "false";
    }

    const formatted = `[${nextArr.map(v => this._formatJsVecElem(v, elType)).join(", ")}]`;
    return { arr: nextArr, formatted, outValStr, auxStr, contPortType };
  },

  evaluateCppAdapterPort(ctx, node, portId, nextVisited) {
    const cfg = this.getCppAdapterConfig(node);
    const res = this.evaluateCppAdapterNode(node, ctx, nextVisited);
    if (!res) return null;
    const tShort = this._cppAdapterShortType(cfg.elType);
    const lblBase = cfg.name || cfg.kind;
    if (portId === "out_val") return { label: `${lblBase}.${cfg.mode}`, type: tShort, value: res.outValStr };
    if (portId === "out_aux") return { label: `${lblBase}.${cfg.mode}`, type: cfg.mode === "empty" ? "bool" : "int", value: res.auxStr };
    if (portId === "out_vec") return { label: `${lblBase}.vec`, type: `vector<${tShort}>`, value: res.formatted };
    return { label: lblBase, type: res.contPortType, value: res.formatted };
  },

  buildCppAdapterPortExpr(ctx, srcNode, portId, resolveIncomingExpr) {
    const cfg = this.getCppAdapterConfig(srcNode);
    const m = cfg.mode;
    const elType = cfg.elType;
    const tShort = this._cppAdapterShortType(elType);
    const contPortType = `${cfg.kind}<${tShort}>`;
    const contCppType = this._cppAdapterCppType(cfg);
    const lblBase = cfg.name || cfg.kind;

    const rCont = m !== "literal" ? resolveIncomingExpr(ctx, srcNode, "in_cont", 0) : null;
    if (m !== "literal" && !rCont) {
      throw new Error(`Entrada do bloco ${cfg.kind} está desconectada.`);
    }

    const rVal = ["push", "push_front"].includes(m)
      ? resolveIncomingExpr(ctx, srcNode, "in_val", 1)
      : null;
    const rIdx = m === "at"
      ? resolveIncomingExpr(ctx, srcNode, "in_idx", 1)
      : null;

    const toVecLit = (raw) => {
      const items = this._parseJsAdapterSeq(raw, elType).map(v => this._toCppVecElemLit(v, elType));
      return `std::vector<${elType}>{${items.join(", ")}}`;
    };

    const makeFromVecExpr = (vecExpr) => {
      if (cfg.kind === "deque") return `pd_make_deque<${elType}>(${vecExpr})`;
      return `pd_make_adapter<${contCppType}>(${vecExpr})`;
    };

    let baseExpr = "";
    if (m !== "literal") {
      const srcExpr = rCont.resolved.expr;
      const srcType = String(rCont.resolved.type || "");
      if (m === "from_input" || srcType.startsWith("vector<") || srcType.startsWith("set<") || srcType.startsWith("unordered_set<") || (srcType && !srcType.startsWith(`${cfg.kind}<`))) {
        baseExpr = makeFromVecExpr(srcExpr);
      } else {
        baseExpr = srcExpr;
      }
    }

    const valExpr = (rVal && rVal.resolved)
      ? `static_cast<${elType}>(${rVal.resolved.expr})`
      : this._toCppVecElemLit(this._parseJsVecElem(cfg.argVal, elType), elType);

    const idxExpr = (rIdx && rIdx.resolved)
      ? `static_cast<size_t>(${rIdx.resolved.expr})`
      : `static_cast<size_t>(${parseInt(String(cfg.argIdx || "0").trim(), 10) || 0})`;

    let contLambda = `${contCppType}{}`;
    let valLambda = `${elType}{}`;
    let auxLambda = `0`;
    let vecLambda = `std::vector<${elType}>{}`;

    if (m === "literal") {
      contLambda = makeFromVecExpr(toVecLit(cfg.literal));
    } else if (m === "from_input") {
      contLambda = baseExpr;
    } else if (m === "push") {
      if (cfg.kind === "deque") {
        contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; c.push_back(${valExpr}); return c; }()`;
      } else {
        contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; c.push(${valExpr}); return c; }()`;
      }
    } else if (m === "push_front") {
      contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; c.push_front(${valExpr}); return c; }()`;
    } else if (m === "pop" || m === "pop_get") {
      const popFn = cfg.kind === "deque" ? "pop_front" : "pop";
      const peekFn = (cfg.kind === "stack" || cfg.kind === "priority_queue") ? "top" : "front";
      contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; if (!c.empty()) c.${popFn}(); return c; }()`;
      valLambda = `[&]() -> ${elType} { auto c = ${baseExpr}; if (c.empty()) throw std::runtime_error("${cfg.kind} vazio em ${m}()."); return c.${peekFn}(); }()`;
    } else if (m === "pop_front") {
      contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; if (!c.empty()) c.pop_front(); return c; }()`;
    } else if (m === "pop_back") {
      contLambda = `[&]() -> ${contCppType} { auto c = ${baseExpr}; if (!c.empty()) c.pop_back(); return c; }()`;
    } else if (m === "clear") {
      contLambda = `${contCppType}{}`;
    } else if (m === "top" || m === "front" || m === "back") {
      contLambda = baseExpr;
      valLambda = `[&]() -> ${elType} { auto c = ${baseExpr}; if (c.empty()) throw std::runtime_error("${cfg.kind} vazio em ${m}()."); return c.${m}(); }()`;
    } else if (m === "at") {
      contLambda = baseExpr;
      valLambda = `[&]() -> ${elType} { auto c = ${baseExpr}; return c.at(${idxExpr}); }()`;
    } else if (m === "size") {
      contLambda = baseExpr;
      auxLambda = `[&]() -> int { auto c = ${baseExpr}; return static_cast<int>(c.size()); }()`;
    } else if (m === "empty") {
      contLambda = baseExpr;
      auxLambda = `[&]() -> bool { auto c = ${baseExpr}; return c.empty(); }()`;
    } else if (m === "to_vector") {
      contLambda = baseExpr;
      if (cfg.kind === "deque") {
        vecLambda = `[&]() -> std::vector<${elType}> { auto c = ${baseExpr}; return std::vector<${elType}>(c.begin(), c.end()); }()`;
      } else if (cfg.kind === "stack") {
        vecLambda = `[&]() -> std::vector<${elType}> { auto c = ${baseExpr}; std::vector<${elType}> v; while (!c.empty()) { v.push_back(c.top()); c.pop(); } std::reverse(v.begin(), v.end()); return v; }()`;
      } else if (cfg.kind === "queue") {
        vecLambda = `[&]() -> std::vector<${elType}> { auto c = ${baseExpr}; std::vector<${elType}> v; while (!c.empty()) { v.push_back(c.front()); c.pop(); } return v; }()`;
      } else {
        vecLambda = `[&]() -> std::vector<${elType}> { auto c = ${baseExpr}; std::vector<${elType}> v; while (!c.empty()) { v.push_back(c.top()); c.pop(); } return v; }()`;
      }
    }

    if (portId === "out_val") return { expr: valLambda, label: `${lblBase}.${m}`, type: tShort };
    if (portId === "out_aux") return { expr: auxLambda, label: `${lblBase}.${m}`, type: m === "empty" ? "bool" : "int" };
    if (portId === "out_vec") return { expr: vecLambda, label: `${lblBase}.vec`, type: `vector<${tShort}>` };
    return { expr: contLambda, label: lblBase, type: contPortType };
  },

  buildCppAdapterPreviewHTML(node) {
    const cfg = this.getCppAdapterConfig(node);
    let res = null;
    try {
      const ctx = typeof this.getCppEvalRootCtx === "function"
        ? this.getCppEvalRootCtx()
        : { nodes: this.board?.nodes || [], arrows: this.board?.arrows || [], extInputs: null };
      res = this.evaluateCppAdapterNode(node, ctx, new Set([node.id]));
    } catch (_) {
      res = null;
    }
    if (!res) return `<span class="text-slate-500 dark:text-slate-400">--</span>`;
    if (["top", "front", "back", "at", "pop_get"].includes(cfg.mode)) {
      return `<span style="color:var(--cpp-indigo); font-weight:700;">${escapeHtml(cfg.mode)}:</span> ${escapeHtml(res.outValStr)}`;
    }
    if (cfg.mode === "size" || cfg.mode === "empty") {
      return `<span style="color:var(--cpp-indigo); font-weight:700;">${escapeHtml(cfg.mode)}:</span> ${escapeHtml(res.auxStr)}`;
    }
    const maxShow = 5;
    const items = res.arr.slice(0, maxShow).map(v => escapeHtml(this._formatJsVecElem(v, cfg.elType))).join(", ");
    const more = res.arr.length > maxShow ? ", …" : "";
    return `<span style="color:var(--cpp-indigo); font-weight:700;">size:${res.arr.length}</span> [${items}${more}]`;
  },

  renderCppAdapterNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppAdapterConfig(n);
    const m = cfg.mode;

    const tOptions = this.CPP_ADAPTER_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.elType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");

    const modeOptions = this.CPP_ADAPTER_MODE_GROUPS.map(g => {
      const avail = g.modes.filter(md => !md.kinds || md.kinds.includes(cfg.kind));
      if (!avail.length) return "";
      return `<optgroup label="${escapeHtml(g.group)}">${
        avail.map(md => `<option value="${escapeHtml(md.id)}" ${md.id === m ? "selected" : ""}>${escapeHtml(md.label)}</option>`).join("")
      }</optgroup>`;
    }).join("");

    const field = (lbl, prop, val, placeholder) => `
      <label class="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
        <span class="w-9 shrink-0 text-right font-mono">${escapeHtml(lbl)}</span>
        <input type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(placeholder)}"
          oninput="BoardEditor.onCppAdapterFieldInput('${n.id}', '${prop}', this.value)"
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
      paramsHtml = field("itens", "adapterLiteral", cfg.literal, "10, 20, 30");
    } else if (["push", "push_front"].includes(m) && !hasIncoming("in_val")) {
      paramsHtml = field("val", "adapterArgVal", cfg.argVal, valPh);
    } else if (m === "at" && !hasIncoming("in_idx")) {
      paramsHtml = field("i", "adapterArgIdx", cfg.argIdx, "0");
    }

    const kindMeta = this.CPP_ADAPTER_KINDS.find(k => k.id === cfg.kind) || this.CPP_ADAPTER_KINDS[0];
    const orderTag = cfg.kind === "priority_queue" ? (cfg.pqOrder === "min" ? " MIN" : " MAX") : "";
    const badgeText = cfg.name
      ? `${kindMeta.badge}${orderTag} ${escapeHtml(cfg.name)}`
      : `${kindMeta.badge}${orderTag}`;

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(79,70,229,0.10); border-bottom:1px solid rgba(79,70,229,0.25);" class="px-2.5 py-1.5 flex items-center justify-between gap-1 shrink-0 select-none">
            <span style="background:rgba(79,70,229,0.18); color:var(--cpp-indigo-strong);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider truncate">${badgeText}</span>
            <select onchange="BoardEditor.onCppAdapterPropChange('${n.id}', 'adapterElType', this.value)"
              onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
              title="Tipo dos elementos"
              class="px-1 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
              ${tOptions}
            </select>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-between gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <div class="flex items-center gap-1.5">
              <select onchange="BoardEditor.onCppAdapterPropChange('${n.id}', 'adapterKind', this.value)" onkeydown="event.stopPropagation()"
                title="Estrutura C++"
                class="flex-1 min-w-0 px-1.5 py-1 rounded-md font-mono text-[10.5px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
                ${this.CPP_ADAPTER_KINDS.map(k => `<option value="${k.id}" ${k.id === cfg.kind ? "selected" : ""}>${escapeHtml(k.id)}</option>`).join("")}
              </select>
              <input type="text" value="${escapeHtml(cfg.name)}" placeholder="nome"
                title="Nome da variável (opcional)"
                oninput="BoardEditor.onCppAdapterFieldInput('${n.id}', 'adapterName', this.value)"
                onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
                class="w-20 px-1.5 py-1 rounded-md font-mono text-[10.5px] text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
            </div>
            <select onchange="BoardEditor.onCppAdapterPropChange('${n.id}', 'adapterMode', this.value)" onkeydown="event.stopPropagation()"
              class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              ${modeOptions}
            </select>
            ${paramsHtml}
            <div data-cpp-adapter-preview="${n.id}" class="px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 font-mono text-[10.5px] text-slate-700 dark:text-slate-200 truncate">
              ${this.buildCppAdapterPreviewHTML(n)}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppAdapterPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppAdapterPropChange(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-adapter");
    if (!node) return;
    this.pushHistory();
    node[prop] = value;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppAdapterFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-adapter");
    if (!node) return;
    node[prop] = value;
    const pv = document.querySelector(`[data-cpp-adapter-preview="${nodeId}"]`);
    if (pv) pv.innerHTML = this.buildCppAdapterPreviewHTML(node);
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  openCppAdapterContextMenu(nodeId, clientX, clientY) {
    document.getElementById("board-cpp-adapter-ctx-menu")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-adapter");
    if (!node) return;

    const menu = document.createElement("div");
    menu.id = "board-cpp-adapter-ctx-menu";
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 90, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:210px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppAdapterConfigModal('${node.id}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações do Container</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOut = (ev) => {
      if (!ev.target.closest("#board-cpp-adapter-ctx-menu")) {
        document.getElementById("board-cpp-adapter-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOut, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
  },

  openCppAdapterConfigModal(nodeId) {
    document.getElementById("board-cpp-adapter-ctx-menu")?.remove();
    document.getElementById("board-cpp-adapter-config-modal")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-adapter");
    if (!node) return;
    const cfg = this.getCppAdapterConfig(node);

    const kOptions = this.CPP_ADAPTER_KINDS.map(k =>
      `<option value="${escapeHtml(k.id)}" ${k.id === cfg.kind ? "selected" : ""}>${escapeHtml(k.label)}</option>`
    ).join("");
    const tOptions = this.CPP_ADAPTER_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.elType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const inputStyle = "width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace; box-sizing:border-box;";
    const labelStyle = "display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;";

    const backdrop = document.createElement("div");
    backdrop.id = "board-cpp-adapter-config-modal";
    backdrop.setAttribute("onpointerdown", "event.stopPropagation()");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.onclick = (ev) => { if (ev.target === backdrop) backdrop.remove(); };
    backdrop.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:390px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#312e81; color:#c7d2fe; border:1px solid #4338ca; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">STL</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configuração</h3>
          </div>
          <button type="button" onclick="document.getElementById('board-cpp-adapter-config-modal')?.remove()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px; font-size:12px;">
          <div>
            <label style="${labelStyle}">Container C++</label>
            <select id="cpp-adapter-cfg-kind" style="${inputStyle}">${kOptions}</select>
          </div>
          <div>
            <label style="${labelStyle}">Ordem (apenas priority_queue)</label>
            <select id="cpp-adapter-cfg-pqorder" style="${inputStyle}">
              <option value="max" ${cfg.pqOrder === "max" ? "selected" : ""}>Max-Heap (std::less — maior no topo)</option>
              <option value="min" ${cfg.pqOrder === "min" ? "selected" : ""}>Min-Heap (std::greater — menor no topo)</option>
            </select>
          </div>
          <div>
            <label style="${labelStyle}">Nome da variável</label>
            <input id="cpp-adapter-cfg-name" type="text" value="${escapeHtml(cfg.name)}" placeholder="ex: pilha, fila" style="${inputStyle}">
          </div>
          <div>
            <label style="${labelStyle}">Tipo dos elementos</label>
            <select id="cpp-adapter-cfg-type" style="${inputStyle}">${tOptions}</select>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:10px; border-top:1px solid #1e293b;">
            <button type="button" onclick="document.getElementById('board-cpp-adapter-config-modal')?.remove()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppAdapterConfigModal('${node.id}')"
              style="background:#4f46e5; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  },

  saveCppAdapterConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-adapter");
    if (!node) return;
    this.pushHistory();
    node.adapterKind = document.getElementById("cpp-adapter-cfg-kind")?.value || "stack";
    node.adapterPqOrder = document.getElementById("cpp-adapter-cfg-pqorder")?.value === "min" ? "min" : "max";
    node.adapterName = (document.getElementById("cpp-adapter-cfg-name")?.value || "").trim();
    node.adapterElType = document.getElementById("cpp-adapter-cfg-type")?.value || "int";
    document.getElementById("board-cpp-adapter-config-modal")?.remove();
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  }
});
