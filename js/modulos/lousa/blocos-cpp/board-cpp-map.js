// PaperDash BoardEditor - board-cpp-map.js
// Bloco dedicado para operações em std::map<K, V> e std::unordered_map<K, V> (C/C++)
Object.assign(BoardEditor, {
  CPP_MAP_KEY_TYPES: [
    { value: "std::string", label: "string" },
    { value: "int", label: "int" },
    { value: "double", label: "double" },
    { value: "char", label: "char" }
  ],

  CPP_MAP_VAL_TYPES: [
    { value: "double", label: "double" },
    { value: "int", label: "int" },
    { value: "std::string", label: "string" },
    { value: "bool", label: "bool" }
  ],

  CPP_MAP_MODE_GROUPS: [
    {
      group: "Criação / Armazenamento",
      modes: [
        { id: "literal", label: "Literal {chave: valor, ...}" },
        { id: "from_input", label: "Receber / Copiar mapa" }
      ]
    },
    {
      group: "Inserir / Atualizar",
      modes: [
        { id: "set", label: "set / atualizar m[k] = v" },
        { id: "insert", label: "insert (se ausente)" }
      ]
    },
    {
      group: "Buscar / Consultar",
      modes: [
        { id: "find", label: "find (buscar chave)" },
        { id: "contains", label: "contains (existe?)" },
        { id: "size", label: "size" },
        { id: "empty", label: "empty" },
        { id: "keys", label: "keys (chaves)" },
        { id: "values", label: "values (valores)" }
      ]
    },
    {
      group: "Remover / Limpar",
      modes: [
        { id: "erase", label: "erase (remover chave)" },
        { id: "clear", label: "clear (limpar)" }
      ]
    }
  ],

  getCppMapConfig(node) {
    const validK = new Set(this.CPP_MAP_KEY_TYPES.map(t => t.value));
    const validV = new Set(this.CPP_MAP_VAL_TYPES.map(t => t.value));
    const validModes = new Set();
    this.CPP_MAP_MODE_GROUPS.forEach(g => g.modes.forEach(m => validModes.add(m.id)));
    return {
      kind: node?.mapKind === "unordered_map" ? "unordered_map" : "map",
      keyType: validK.has(node?.mapKeyType) ? node.mapKeyType : "std::string",
      valType: validV.has(node?.mapValType) ? node.mapValType : "double",
      mode: validModes.has(node?.mapMode) ? node.mapMode : "literal",
      name: typeof node?.mapName === "string" ? node.mapName.trim() : "",
      literal: node?.mapLiteral !== undefined ? String(node.mapLiteral) : '"ana": 10, "bob": 25',
      argKey: node?.mapArgKey !== undefined ? String(node.mapArgKey) : "",
      argVal: node?.mapArgVal !== undefined ? String(node.mapArgVal) : ""
    };
  },

  _cppMapShortType(t) {
    return t === "std::string" ? "string" : t;
  },

  getCppMapAnchors(node) {
    if (!node || node.type !== "cpp-map") return [];
    const cfg = this.getCppMapConfig(node);
    const kShort = this._cppMapShortType(cfg.keyType);
    const vShort = this._cppMapShortType(cfg.valType);
    const mapPortType = `${cfg.kind}<${kShort},${vShort}>`;
    const m = cfg.mode;

    const inDefs = [];
    if (m !== "literal") {
      inDefs.push({ portId: "in_map", label: "map", type: mapPortType });
    }
    if (["set", "insert", "find", "contains", "erase"].includes(m)) {
      inDefs.push({ portId: "in_key", label: "chave", type: kShort });
    }
    if (["set", "insert", "find"].includes(m)) {
      inDefs.push({ portId: "in_val", label: m === "find" ? "padrão" : "val", type: vShort });
    }

    const outDefs = [{ portId: "out_map", label: "map", type: mapPortType }];
    if (m === "find") {
      outDefs.push({ portId: "out_val", label: "val", type: vShort });
      outDefs.push({ portId: "out_found", label: "achou", type: "bool" });
    } else if (m === "contains") {
      outDefs.push({ portId: "out_found", label: "existe", type: "bool" });
    } else if (m === "erase") {
      outDefs.push({ portId: "out_found", label: "rem", type: "bool" });
    } else if (m === "size") {
      outDefs.push({ portId: "out_aux", label: "tam", type: "int" });
    } else if (m === "empty") {
      outDefs.push({ portId: "out_aux", label: "vazio", type: "bool" });
    } else if (m === "keys") {
      outDefs.push({ portId: "out_keys", label: "chaves", type: `vector<${kShort}>` });
    } else if (m === "values") {
      outDefs.push({ portId: "out_values", label: "valores", type: `vector<${vShort}>` });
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
        nodeId: node.id,
        portId: p.portId,
        kind: "in",
        label: p.label,
        type: p.type,
        rx: 0,
        ry: inYs[i],
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * inYs[i])
      })),
      ...outDefs.map((p, i) => ({
        nodeId: node.id,
        portId: p.portId,
        kind: "out",
        label: p.label,
        type: p.type,
        rx: 1,
        ry: outYs[i],
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * outYs[i])
      }))
    ];
  },

  buildCppMapPortsHTML(node) {
    return this.getCppMapAnchors(node).map(a => {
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

  _splitMapColonTop(entry) {
    let depthPar = 0, depthBrc = 0, depthBrk = 0;
    let inQ = false, qChar = "";
    for (let i = 0; i < entry.length; i++) {
      const ch = entry[i];
      if (inQ) {
        if (ch === "\\" && i + 1 < entry.length) { i++; continue; }
        if (ch === qChar) inQ = false;
        continue;
      }
      if (ch === '"' || ch === "'") { inQ = true; qChar = ch; continue; }
      if (ch === "(") depthPar++;
      else if (ch === ")") depthPar = Math.max(0, depthPar - 1);
      else if (ch === "{") depthBrc++;
      else if (ch === "}") depthBrc = Math.max(0, depthBrc - 1);
      else if (ch === "[") depthBrk++;
      else if (ch === "]") depthBrk = Math.max(0, depthBrk - 1);
      else if (ch === ":" && depthPar === 0 && depthBrc === 0 && depthBrk === 0) {
        return [entry.slice(0, i).trim(), entry.slice(i + 1).trim()];
      }
    }
    return null;
  },

  _parseJsMapEntries(rawText, keyType, valType) {
    let s = String(rawText ?? "").trim();
    if (!s || s === "?" || s === "--") return [];
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      s = s.slice(1, -1).trim();
    }
    if (!s) return [];
    const tokens = typeof this.splitCppTopLevel === "function"
      ? this.splitCppTopLevel(s, ",")
      : s.split(",");
    const pairs = [];
    for (const tok of tokens) {
      const t = String(tok ?? "").trim();
      if (!t) continue;
      if (t.startsWith("{") && t.endsWith("}")) {
        const inner = t.slice(1, -1).trim();
        const parts = typeof this.splitCppTopLevel === "function"
          ? this.splitCppTopLevel(inner, ",")
          : inner.split(",");
        if (parts.length >= 2) {
          pairs.push([
            this._coerceJsVecElem(parts[0], keyType),
            this._coerceJsVecElem(parts.slice(1).join(","), valType)
          ]);
        }
      } else {
        const kv = this._splitMapColonTop(t);
        if (kv) {
          pairs.push([
            this._coerceJsVecElem(kv[0], keyType),
            this._coerceJsVecElem(kv[1], valType)
          ]);
        }
      }
    }
    return pairs;
  },

  _buildOrderedJsMapEntries(entriesList, cfg) {
    const mapObj = new Map();
    for (const [k, v] of entriesList) {
      mapObj.set(k, v);
    }
    const out = Array.from(mapObj.entries());
    if (cfg.kind === "map") {
      out.sort((a, b) => {
        if (cfg.keyType === "int" || cfg.keyType === "double") return Number(a[0]) - Number(b[0]);
        return String(a[0]) < String(b[0]) ? -1 : (String(a[0]) > String(b[0]) ? 1 : 0);
      });
    }
    return out;
  },

  _formatJsMapStr(entriesList, keyType, valType) {
    const fmt = (val, t) => {
      if (t === "std::string") return `"${String(val ?? "").replace(/"/g, '\\"')}"`;
      if (t === "char") return `'${String(val ?? "a")[0] || "a"}'`;
      if (t === "bool") return val ? "true" : "false";
      return String(val ?? 0);
    };
    return `{${entriesList.map(([k, v]) => `${fmt(k, keyType)}: ${fmt(v, valType)}`).join(", ")}}`;
  },

  _defaultMapVal(valType) {
    if (valType === "std::string") return "";
    if (valType === "bool") return false;
    return 0;
  },

  evaluateCppMapNode(node, ctx, nextVisited) {
    const cfg = this.getCppMapConfig(node);
    const kShort = this._cppMapShortType(cfg.keyType);
    const vShort = this._cppMapShortType(cfg.valType);
    const mapPortType = `${cfg.kind}<${kShort},${vShort}>`;
    const m = cfg.mode;

    const rMap = m !== "literal" ? this.resolveCppIncomingValueInCtx(ctx, node, "in_map", 0, nextVisited) : null;
    const rKey = ["set", "insert", "find", "contains", "erase"].includes(m)
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_key", 1, nextVisited)
      : null;
    const rVal = ["set", "insert", "find"].includes(m)
      ? this.resolveCppIncomingValueInCtx(ctx, node, "in_val", 2, nextVisited)
      : null;

    const getKey = () => {
      const raw = (rKey && rKey.value && rKey.value !== "?") ? rKey.value : cfg.argKey;
      return this._coerceJsVecElem(raw, cfg.keyType);
    };
    const hasKeyInput = () => {
      return !!((rKey && rKey.value && rKey.value !== "?") || cfg.argKey.trim() !== "");
    };
    const getVal = () => {
      const fallback = cfg.argVal !== "" ? cfg.argVal : (cfg.valType === "std::string" ? "" : (cfg.valType === "bool" ? "false" : "0"));
      const raw = (rVal && rVal.value && rVal.value !== "?") ? rVal.value : fallback;
      return this._coerceJsVecElem(raw, cfg.valType);
    };

    let rawEntries = m === "literal"
      ? this._parseJsMapEntries(cfg.literal, cfg.keyType, cfg.valType)
      : ((rMap && rMap.value && rMap.value !== "?") ? this._parseJsMapEntries(rMap.value, cfg.keyType, cfg.valType) : []);

    const dict = new Map();
    for (const [k, v] of rawEntries) dict.set(k, v);

    let auxValStr = "";
    let auxFound = false;
    let auxIntStr = String(dict.size);
    let auxBoolStr = dict.size === 0 ? "true" : "false";
    let keysArr = [];
    let valsArr = [];

    if (m === "set" && hasKeyInput()) {
      dict.set(getKey(), getVal());
    } else if (m === "insert" && hasKeyInput()) {
      const k = getKey();
      if (!dict.has(k)) dict.set(k, getVal());
    } else if (m === "find") {
      if (hasKeyInput() && dict.has(getKey())) {
        auxFound = true;
        auxValStr = this._formatJsVecElem(dict.get(getKey()), cfg.valType);
      } else {
        auxFound = false;
        auxValStr = this._formatJsVecElem(getVal(), cfg.valType);
      }
    } else if (m === "contains") {
      auxFound = hasKeyInput() && dict.has(getKey());
    } else if (m === "erase") {
      if (hasKeyInput()) auxFound = dict.delete(getKey());
    } else if (m === "clear") {
      dict.clear();
    }

    const finalEntries = this._buildOrderedJsMapEntries(Array.from(dict.entries()), cfg);
    keysArr = finalEntries.map(([k]) => k);
    valsArr = finalEntries.map(([, v]) => v);
    auxIntStr = String(finalEntries.length);
    auxBoolStr = finalEntries.length === 0 ? "true" : "false";

    return {
      entries: finalEntries,
      mapStr: this._formatJsMapStr(finalEntries, cfg.keyType, cfg.valType),
      mapPortType,
      valStr: auxValStr || this._formatJsVecElem(this._defaultMapVal(cfg.valType), cfg.valType),
      foundStr: auxFound ? "true" : "false",
      found: auxFound,
      auxIntStr,
      auxBoolStr,
      keysStr: this._formatJsVecArray(keysArr, cfg.keyType),
      valsStr: this._formatJsVecArray(valsArr, cfg.valType),
      size: finalEntries.length,
      cfg
    };
  },

  evaluateCppMapPort(ctx, node, portId, nextVisited) {
    const res = this.evaluateCppMapNode(node, ctx, nextVisited);
    const lblBase = res.cfg.name || `map.${res.cfg.mode}`;
    const kShort = this._cppMapShortType(res.cfg.keyType);
    const vShort = this._cppMapShortType(res.cfg.valType);
    if (portId === "out_val") return { label: `${lblBase}.val`, type: vShort, value: res.valStr };
    if (portId === "out_found") return { label: `${lblBase}.found`, type: "bool", value: res.foundStr };
    if (portId === "out_aux") {
      return res.cfg.mode === "empty"
        ? { label: `${lblBase}.vazio`, type: "bool", value: res.auxBoolStr }
        : { label: `${lblBase}.tam`, type: "int", value: res.auxIntStr };
    }
    if (portId === "out_keys") return { label: `${lblBase}.chaves`, type: `vector<${kShort}>`, value: res.keysStr };
    if (portId === "out_values") return { label: `${lblBase}.valores`, type: `vector<${vShort}>`, value: res.valsStr };
    return { label: lblBase, type: res.mapPortType, value: res.mapStr };
  },

  buildCppMapPortExpr(ctx, srcNode, portId, resolveIncomingExpr) {
    const cfg = this.getCppMapConfig(srcNode);
    const kType = cfg.keyType;
    const vType = cfg.valType;
    const kShort = this._cppMapShortType(kType);
    const vShort = this._cppMapShortType(vType);
    const cppContainer = cfg.kind === "unordered_map" ? "std::unordered_map" : "std::map";
    const mapCppType = `${cppContainer}<${kType}, ${vType}>`;
    const mapPortType = `${cfg.kind}<${kShort},${vShort}>`;
    const m = cfg.mode;
    const lblBase = cfg.name || `map.${m}`;

    const incMap = m !== "literal" ? resolveIncomingExpr(ctx, srcNode, "in_map", 0) : null;
    const incKey = ["set", "insert", "find", "contains", "erase"].includes(m)
      ? resolveIncomingExpr(ctx, srcNode, "in_key", 1)
      : null;
    const incVal = ["set", "insert", "find"].includes(m)
      ? resolveIncomingExpr(ctx, srcNode, "in_val", 2)
      : null;

    const baseMapExpr = (incMap && incMap.resolved?.expr) ? incMap.resolved.expr : `${mapCppType}{}`;
    const keyExpr = (incKey && incKey.resolved?.expr)
      ? `pd_cast<${kType}>(${incKey.resolved.expr})`
      : this._cppVecValExpr(cfg.argKey || (kType === "std::string" ? "" : "0"), kType);
    const valExpr = (incVal && incVal.resolved?.expr)
      ? `pd_cast<${vType}>(${incVal.resolved.expr})`
      : this._cppVecValExpr(cfg.argVal || (vType === "std::string" ? "" : (vType === "bool" ? "false" : "0")), vType);

    let mapLambda = baseMapExpr;
    let valLambda = `${vType}{}`;
    let foundLambda = "false";
    let auxLambda = "0";
    let keysLambda = `std::vector<${kType}>{}`;
    let valsLambda = `std::vector<${vType}>{}`;

    if (m === "literal") {
      const pairs = this._parseJsMapEntries(cfg.literal, kType, vType);
      const initItems = pairs.map(([k, v]) => {
        const ks = kType === "std::string" ? this.toCppStringLiteral(String(k)) : this._cppVecValExpr(String(k), kType);
        const vs = vType === "std::string" ? this.toCppStringLiteral(String(v)) : this._cppVecValExpr(String(v), vType);
        return `{${ks}, ${vs}}`;
      }).join(", ");
      mapLambda = `${mapCppType}{${initItems}}`;
    } else if (m === "from_input") {
      mapLambda = baseMapExpr;
    } else if (m === "set") {
      mapLambda = `[&]() -> ${mapCppType} { auto mp = ${baseMapExpr}; mp[${keyExpr}] = ${valExpr}; return mp; }()`;
    } else if (m === "insert") {
      mapLambda = `[&]() -> ${mapCppType} { auto mp = ${baseMapExpr}; mp.emplace(${keyExpr}, ${valExpr}); return mp; }()`;
    } else if (m === "find") {
      mapLambda = baseMapExpr;
      valLambda = `[&]() -> ${vType} { auto mp = ${baseMapExpr}; auto it = mp.find(${keyExpr}); return it != mp.end() ? it->second : ${valExpr}; }()`;
      foundLambda = `[&]() -> bool { auto mp = ${baseMapExpr}; return mp.contains(${keyExpr}); }()`;
    } else if (m === "contains") {
      mapLambda = baseMapExpr;
      foundLambda = `[&]() -> bool { auto mp = ${baseMapExpr}; return mp.contains(${keyExpr}); }()`;
    } else if (m === "erase") {
      mapLambda = `[&]() -> ${mapCppType} { auto mp = ${baseMapExpr}; mp.erase(${keyExpr}); return mp; }()`;
      foundLambda = `[&]() -> bool { auto mp = ${baseMapExpr}; return mp.erase(${keyExpr}) > 0; }()`;
    } else if (m === "clear") {
      mapLambda = `${mapCppType}{}`;
    } else if (m === "size") {
      mapLambda = baseMapExpr;
      auxLambda = `[&]() -> int { auto mp = ${baseMapExpr}; return static_cast<int>(mp.size()); }()`;
    } else if (m === "empty") {
      mapLambda = baseMapExpr;
      auxLambda = `[&]() -> bool { auto mp = ${baseMapExpr}; return mp.empty(); }()`;
    } else if (m === "keys") {
      mapLambda = baseMapExpr;
      keysLambda = `[&]() -> std::vector<${kType}> { auto mp = ${baseMapExpr}; std::vector<${kType}> ks; ks.reserve(mp.size()); for (const auto& [k, _v] : mp) ks.push_back(k); return ks; }()`;
    } else if (m === "values") {
      mapLambda = baseMapExpr;
      valsLambda = `[&]() -> std::vector<${vType}> { auto mp = ${baseMapExpr}; std::vector<${vType}> vs; vs.reserve(mp.size()); for (const auto& [_k, v] : mp) vs.push_back(v); return vs; }()`;
    }

    if (portId === "out_val") return { expr: valLambda, label: `${lblBase}.val`, type: vShort };
    if (portId === "out_found") return { expr: foundLambda, label: `${lblBase}.found`, type: "bool" };
    if (portId === "out_aux") return { expr: auxLambda, label: `${lblBase}.aux`, type: m === "empty" ? "bool" : "int" };
    if (portId === "out_keys") return { expr: keysLambda, label: `${lblBase}.chaves`, type: `vector<${kShort}>` };
    if (portId === "out_values") return { expr: valsLambda, label: `${lblBase}.valores`, type: `vector<${vShort}>` };
    return { expr: mapLambda, label: lblBase, type: mapPortType };
  },

  buildCppMapPreviewHTML(node) {
    const cfg = this.getCppMapConfig(node);
    let evalRes = null;
    try {
      const ctx = typeof this.getCppEvalRootCtx === "function"
        ? this.getCppEvalRootCtx()
        : { nodes: this.board?.nodes || [], arrows: this.board?.arrows || [], extInputs: null };
      evalRes = this.evaluateCppMapNode(node, ctx, new Set([node.id]));
    } catch (_) {
      evalRes = null;
    }
    if (!evalRes) return `<span class="text-slate-500 dark:text-slate-400">--</span>`;
    const m = cfg.mode;
    if (m === "find") {
      return `<span style="color:var(--cpp-teal); font-weight:700;">${evalRes.found ? "achou" : "padrão"}:</span> ${escapeHtml(evalRes.valStr)}`;
    }
    if (m === "contains") {
      return `<span style="color:var(--cpp-teal); font-weight:700;">existe:</span> ${evalRes.foundStr}`;
    }
    const maxShow = 3;
    const items = evalRes.entries.slice(0, maxShow).map(([k, v]) =>
      `${escapeHtml(this._formatJsVecElem(k, cfg.keyType))}:${escapeHtml(this._formatJsVecElem(v, cfg.valType))}`
    ).join(", ");
    const more = evalRes.entries.length > maxShow ? ", …" : "";
    return `<span style="color:var(--cpp-teal); font-weight:700;">size:${evalRes.size}</span> {${items}${more}}`;
  },

  renderCppMapNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppMapConfig(n);
    const m = cfg.mode;

    const kOptions = this.CPP_MAP_KEY_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.keyType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const vOptions = this.CPP_MAP_VAL_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.valType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");

    const modeOptions = this.CPP_MAP_MODE_GROUPS.map(g =>
      `<optgroup label="${escapeHtml(g.group)}">${
        g.modes.map(md => `<option value="${escapeHtml(md.id)}" ${md.id === m ? "selected" : ""}>${escapeHtml(md.label)}</option>`).join("")
      }</optgroup>`
    ).join("");

    const field = (lbl, prop, val, placeholder) => `
      <label class="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
        <span class="w-10 shrink-0 text-right font-mono">${escapeHtml(lbl)}</span>
        <input type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(placeholder)}"
          oninput="BoardEditor.onCppMapFieldInput('${n.id}', '${prop}', this.value)"
          onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
          class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
      </label>
    `;

    let paramsHtml = "";
    if (m === "literal") {
      paramsHtml = field("pares", "mapLiteral", cfg.literal, '"ana": 10, "bob": 25');
    } else if (["set", "insert"].includes(m)) {
      paramsHtml = field("chave", "mapArgKey", cfg.argKey, cfg.keyType === "std::string" ? '"ana"' : "0")
        + field("val", "mapArgVal", cfg.argVal, cfg.valType === "std::string" ? '"abc"' : "0");
    } else if (m === "find") {
      paramsHtml = field("chave", "mapArgKey", cfg.argKey, cfg.keyType === "std::string" ? '"ana"' : "0")
        + field("padrão", "mapArgVal", cfg.argVal, cfg.valType === "std::string" ? '""' : "0");
    } else if (["contains", "erase"].includes(m)) {
      paramsHtml = field("chave", "mapArgKey", cfg.argKey, cfg.keyType === "std::string" ? '"ana"' : "0");
    }

    const badgeText = cfg.name
      ? `${cfg.kind === "unordered_map" ? "UMAP" : "MAP"} ${escapeHtml(cfg.name)}`
      : (cfg.kind === "unordered_map" ? "UNORDERED MAP" : "MAP");

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(20,184,166,0.10); border-bottom:1px solid rgba(20,184,166,0.25);" class="px-2.5 py-1.5 flex items-center justify-between gap-1 shrink-0 select-none">
            <span style="background:rgba(20,184,166,0.18); color:var(--cpp-teal);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider truncate">${badgeText}</span>
            <div class="flex items-center gap-0.5 shrink-0 font-mono text-[10px]">
              <select onchange="BoardEditor.onCppMapPropChange('${n.id}', 'mapKeyType', this.value)"
                onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
                title="Tipo da Chave (K)"
                class="px-1 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                ${kOptions}
              </select>
              <span class="text-slate-500 dark:text-slate-400">→</span>
              <select onchange="BoardEditor.onCppMapPropChange('${n.id}', 'mapValType', this.value)"
                onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
                title="Tipo do Valor (V)"
                class="px-1 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                ${vOptions}
              </select>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-between gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <div class="flex flex-col items-center gap-1.5">
              <input type="text" value="${escapeHtml(cfg.name)}" placeholder="nome"
                title="Nome da variável do Map (opcional)"
                oninput="BoardEditor.onCppMapFieldInput('${n.id}', 'mapName', this.value)"
                onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
                class="w-32 px-2 py-1 rounded-md font-mono text-[11px] text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              <select onchange="BoardEditor.onCppMapPropChange('${n.id}', 'mapMode', this.value)" onkeydown="event.stopPropagation()"
                class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
                ${modeOptions}
              </select>
            </div>
            ${paramsHtml}
            <div data-cpp-map-preview="${n.id}" class="px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 font-mono text-[10.5px] text-slate-700 dark:text-slate-200 truncate">
              ${this.buildCppMapPreviewHTML(n)}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppMapPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppMapPropChange(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-map");
    if (!node) return;
    this.pushHistory();
    node[prop] = value;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppMapFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-map");
    if (!node) return;
    node[prop] = value;
    const pv = document.querySelector(`[data-cpp-map-preview="${nodeId}"]`);
    if (pv) pv.innerHTML = this.buildCppMapPreviewHTML(node);
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  openCppMapContextMenu(nodeId, clientX, clientY) {
    document.getElementById("board-cpp-map-ctx-menu")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-map");
    if (!node) return;

    const menu = document.createElement("div");
    menu.id = "board-cpp-map-ctx-menu";
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 90, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppMapConfigModal('${node.id}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações do Map</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOut = (ev) => {
      if (!ev.target.closest("#board-cpp-map-ctx-menu")) {
        document.getElementById("board-cpp-map-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOut, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
  },

  openCppMapConfigModal(nodeId) {
    document.getElementById("board-cpp-map-ctx-menu")?.remove();
    document.getElementById("board-cpp-map-config-modal")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-map");
    if (!node) return;
    const cfg = this.getCppMapConfig(node);

    const kOptions = this.CPP_MAP_KEY_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.keyType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const vOptions = this.CPP_MAP_VAL_TYPES.map(t =>
      `<option value="${escapeHtml(t.value)}" ${t.value === cfg.valType ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");

    const backdrop = document.createElement("div");
    backdrop.id = "board-cpp-map-config-modal";
    backdrop.setAttribute("onpointerdown", "event.stopPropagation()");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.onclick = (ev) => { if (ev.target === backdrop) backdrop.remove(); };
    backdrop.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:380px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#134e4a; color:#99f6e4; border:1px solid #0f766e; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Map</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configuração</h3>
          </div>
          <button type="button" onclick="document.getElementById('board-cpp-map-config-modal')?.remove()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px; font-size:12px;">
          <div>
            <label style="display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;">Container C++</label>
            <select id="cpp-map-cfg-kind" style="width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace;">
              <option value="map" ${cfg.kind === "map" ? "selected" : ""}>std::map (ordenado)</option>
              <option value="unordered_map" ${cfg.kind === "unordered_map" ? "selected" : ""}>std::unordered_map (hash)</option>
            </select>
          </div>
          <div>
            <label style="display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;">Nome / Rótulo opcional</label>
            <input id="cpp-map-cfg-name" type="text" value="${escapeHtml(cfg.name)}" placeholder="ex: notas, dict"
              style="width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace; box-sizing:border-box;">
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div>
              <label style="display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;">Tipo da Chave</label>
              <select id="cpp-map-cfg-ktype" style="width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace;">${kOptions}</select>
            </div>
            <div>
              <label style="display:block; font-weight:600; color:#e2e8f0; margin-bottom:4px;">Tipo do Valor</label>
              <select id="cpp-map-cfg-vtype" style="width:100%; padding:8px 10px; border-radius:8px; background:#020617; border:1px solid #1e293b; color:#f8fafc; font-family:monospace;">${vOptions}</select>
            </div>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:10px; border-top:1px solid #1e293b;">
            <button type="button" onclick="document.getElementById('board-cpp-map-config-modal')?.remove()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppMapConfigModal('${node.id}')"
              style="background:#0d9488; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  },

  saveCppMapConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-map");
    if (!node) return;
    this.pushHistory();
    node.mapKind = document.getElementById("cpp-map-cfg-kind")?.value || "map";
    node.mapName = (document.getElementById("cpp-map-cfg-name")?.value || "").trim();
    node.mapKeyType = document.getElementById("cpp-map-cfg-ktype")?.value || "std::string";
    node.mapValType = document.getElementById("cpp-map-cfg-vtype")?.value || "double";
    document.getElementById("board-cpp-map-config-modal")?.remove();
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  }
});
