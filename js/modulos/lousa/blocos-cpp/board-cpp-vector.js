// PaperDash BoardEditor - board-cpp-vector.js
// Bloco dedicado para operações completas em std::vector<T> (C/C++)
Object.assign(BoardEditor, {
  CPP_VECTOR_TYPES: [
    { value: "int", label: "int" },
    { value: "double", label: "double" },
    { value: "std::string", label: "string" },
    { value: "bool", label: "bool" },
    { value: "char", label: "char" }
  ],

  CPP_VECTOR_MODE_GROUPS: [
    {
      group: "Criação / Inicialização",
      modes: [
        { id: "literal", label: "Literal {v0, v1, ...}" },
        { id: "fill", label: "Preencher (n, val)" },
        { id: "range", label: "Sequência (ini..fim, passo)" },
        { id: "from_input", label: "Receber / Copiar entrada" }
      ]
    },
    {
      group: "Modificação",
      modes: [
        { id: "push_back", label: "push_back" },
        { id: "pop_back", label: "pop_back" },
        { id: "insert", label: "insert" },
        { id: "erase", label: "erase" },
        { id: "clear", label: "clear" },
        { id: "resize", label: "resize" },
        { id: "assign", label: "assign" }
      ]
    },
    {
      group: "Acesso e Consulta",
      modes: [
        { id: "at", label: "at / v[i]" },
        { id: "front", label: "front" },
        { id: "back", label: "back" },
        { id: "size", label: "size" },
        { id: "empty", label: "empty" },
        { id: "capacity", label: "capacity" },
        { id: "find", label: "find" },
        { id: "count", label: "count" }
      ]
    },
    {
      group: "Algoritmos",
      modes: [
        { id: "sort_asc", label: "sort crescente" },
        { id: "sort_desc", label: "sort decrescente" },
        { id: "reverse", label: "reverse" },
        { id: "unique", label: "unique" },
        { id: "min_max", label: "minmax_element" },
        { id: "sum_avg", label: "accumulate" },
        { id: "slice", label: "slice" },
        { id: "concat", label: "concat" },
        { id: "filter_map", label: "filter / map" }
      ]
    }
  ],

  getCppVectorConfig(node) {
    const validTypes = new Set(this.CPP_VECTOR_TYPES.map(t => t.value));
    const elType = validTypes.has(node?.vecElementType) ? node.vecElementType : "double";
    const validModes = new Set();
    this.CPP_VECTOR_MODE_GROUPS.forEach(g => g.modes.forEach(m => validModes.add(m.id)));
    const mode = validModes.has(node?.vecMode) ? node.vecMode : "literal";
    return {
      elType,
      mode,
      name: typeof node?.vecName === "string" ? node.vecName.trim() : "",
      literal: node?.vecLiteral !== undefined ? String(node.vecLiteral) : "1, 2, 3, 4",
      arg1: node?.vecArg1 !== undefined ? String(node.vecArg1) : "",
      arg2: node?.vecArg2 !== undefined ? String(node.vecArg2) : "",
      arg3: node?.vecArg3 !== undefined ? String(node.vecArg3) : "",
      filterMapKind: ["auto", "map", "filter"].includes(node?.vecFilterMapKind) ? node.vecFilterMapKind : "auto",
      showIndices: node?.vecShowIndices !== false
    };
  },

  _cppVecShortType(elType) {
    return elType === "std::string" ? "string" : elType;
  },

  getCppVectorAnchors(node) {
    if (!node || node.type !== "cpp-vector") return [];
    const cfg = this.getCppVectorConfig(node);
    const tShort = this._cppVecShortType(cfg.elType);
    const vecType = `vector<${tShort}>`;
    const m = cfg.mode;

    const inDefs = [];
    if (!["literal", "fill", "range"].includes(m)) {
      inDefs.push({ portId: "in_vec", label: "vec", type: vecType });
    }
    if (m === "concat") {
      inDefs.push({ portId: "in_vec2", label: "vec2", type: vecType });
    }
    if (["fill", "push_back", "insert", "assign", "find", "count"].includes(m)) {
      inDefs.push({ portId: "in_val", label: "val", type: tShort });
    }
    if (["insert", "erase", "at", "slice"].includes(m)) {
      inDefs.push({ portId: "in_idx", label: m === "slice" ? "ini" : "idx", type: "int" });
    }
    if (["fill", "resize", "assign"].includes(m)) {
      inDefs.push({ portId: "in_n", label: "n", type: "int" });
    }

    const outDefs = [{ portId: "out_vec", label: "vec", type: vecType }];
    if (m === "pop_back") outDefs.push({ portId: "out_aux", label: "rem", type: tShort });
    else if (m === "at") outDefs.push({ portId: "out_aux", label: "elem", type: tShort });
    else if (m === "front") outDefs.push({ portId: "out_aux", label: "prim", type: tShort });
    else if (m === "back") outDefs.push({ portId: "out_aux", label: "ult", type: tShort });
    else if (m === "size") outDefs.push({ portId: "out_aux", label: "tam", type: "int" });
    else if (m === "empty") outDefs.push({ portId: "out_aux", label: "vazio", type: "bool" });
    else if (m === "capacity") outDefs.push({ portId: "out_aux", label: "cap", type: "int" });
    else if (m === "find") outDefs.push({ portId: "out_aux", label: "idx", type: "int" });
    else if (m === "count") outDefs.push({ portId: "out_aux", label: "qtd", type: "int" });
    else if (m === "min_max") {
      outDefs.push({ portId: "out_aux", label: "min", type: tShort });
      outDefs.push({ portId: "out_aux2", label: "max", type: tShort });
    } else if (m === "sum_avg") {
      outDefs.push({ portId: "out_aux", label: cfg.elType === "std::string" ? "concat" : "soma", type: cfg.elType === "std::string" ? "string" : "double" });
      outDefs.push({ portId: "out_aux2", label: "média", type: "double" });
    }

    const distributeY = (count) => {
      if (count <= 1) return [0.58];
      const top = 0.36;
      const bot = 0.84;
      const out = [];
      for (let i = 0; i < count; i++) out.push(Number((top + ((bot - top) * i) / (count - 1)).toFixed(3)));
      return out;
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

  _coerceJsVecElem(raw, elType) {
    const s = String(raw ?? "").trim();
    if (elType === "std::string") {
      if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        return s.slice(1, -1);
      }
      return s;
    }
    if (elType === "bool") {
      if (s === "true" || s === "1") return true;
      if (s === "false" || s === "0" || s === "") return false;
      return Boolean(Number(s));
    }
    if (elType === "char") {
      if ((s.startsWith("'") && s.endsWith("'")) && s.length >= 3) return s[1];
      if (!Number.isNaN(Number(s)) && s !== "") return String.fromCharCode(Number(s));
      return s[0] || "a";
    }
    const n = Number(s);
    if (Number.isFinite(n)) return elType === "int" ? Math.trunc(n) : n;
    return 0;
  },

  _formatJsVecElem(v, elType) {
    if (elType === "bool") return v ? "true" : "false";
    if (elType === "std::string") return String(v ?? "");
    if (elType === "char") return `'${String(v ?? "a")[0] || "a"}'`;
    if (typeof v === "number") return elType === "int" ? String(Math.trunc(v)) : String(Number(v.toFixed(6)));
    return String(v ?? "0");
  },

  _splitVecArgs(str) {
    const out = [];
    let cur = "";
    let depth = 0;
    let quote = null;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quote) {
        cur += ch;
        if (ch === "\\" && i + 1 < s.length) { cur += s[++i]; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === "(" || ch === "{" || ch === "[") { depth++; cur += ch; continue; }
      if (ch === ")" || ch === "}" || ch === "]") { depth = Math.max(0, depth - 1); cur += ch; continue; }
      if (ch === "," && depth === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  },

  _parseJsVecArray(valStr, elType) {
    const s = String(valStr ?? "").trim();
    if (!s || s === "?" || s === "(aguardando...)") return [];
    let inner = s;
    if ((inner.startsWith("{") && inner.endsWith("}")) || (inner.startsWith("[") && inner.endsWith("]"))) {
      inner = inner.slice(1, -1).trim();
    }
    if (!inner) return [];
    return this._splitVecArgs(inner).map(tok => this._coerceJsVecElem(tok, elType));
  },

  _formatJsVecArray(arr, elType) {
    if (elType === "std::string") {
      return `{${arr.map(x => `"${String(x ?? "").replace(/"/g, '\\"')}"`).join(", ")}}`;
    }
    return `{${arr.map(x => this._formatJsVecElem(x, elType)).join(", ")}}`;
  },

  _isFilterExpr(expr, filterMapKind) {
    if (filterMapKind === "filter") return true;
    if (filterMapKind === "map") return false;
    const s = String(expr || "");
    return /(==|!=|>=|<=|>|<|&&|\|\||!)/.test(s);
  },

  evaluateCppVectorNode(node, ctx, nextVisited) {
    const cfg = this.getCppVectorConfig(node);
    const elType = cfg.elType;
    const m = cfg.mode;
    const tShort = this._cppVecShortType(elType);
    const vecType = `vector<${tShort}>`;

    const rVec = this.resolveCppIncomingValueInCtx(ctx, node, "in_vec", 0, nextVisited);
    const rVec2 = this.resolveCppIncomingValueInCtx(ctx, node, "in_vec2", 1, nextVisited);
    const rVal = this.resolveCppIncomingValueInCtx(ctx, node, "in_val", 0, nextVisited);
    const rIdx = this.resolveCppIncomingValueInCtx(ctx, node, "in_idx", 1, nextVisited);
    const rN = this.resolveCppIncomingValueInCtx(ctx, node, "in_n", 1, nextVisited);

    const getScalarArg = (portRes, fallback, asInt = false) => {
      const raw = (portRes && portRes.value && portRes.value !== "?") ? portRes.value : fallback;
      const n = Number(String(raw ?? "").trim());
      if (Number.isFinite(n)) return asInt ? Math.trunc(n) : n;
      return 0;
    };
    const getValArg = (fallback) => {
      const raw = (rVal && rVal.value && rVal.value !== "?") ? rVal.value : fallback;
      return this._coerceJsVecElem(raw, elType);
    };

    let vecArr = (rVec && rVec.value && rVec.value !== "?") ? this._parseJsVecArray(rVec.value, elType) : [];
    let auxStr = "";
    let auxType = tShort;
    let aux2Str = "";
    let aux2Type = elType === "std::string" ? "double" : tShort;

    if (m === "literal") {
      vecArr = this._parseJsVecArray(cfg.literal, elType);
    } else if (m === "fill") {
      const n = Math.max(0, Math.min(10000, getScalarArg(rN, cfg.arg1 || "5", true)));
      const val = getValArg(cfg.arg2 || (elType === "std::string" ? "item" : "0"));
      vecArr = Array.from({ length: n }, () => val);
    } else if (m === "range") {
      const start = Number(cfg.arg1 || "0") || 0;
      const end = Number(cfg.arg2 || "5") || 0;
      let step = Number(cfg.arg3 || (start <= end ? "1" : "-1"));
      if (!Number.isFinite(step) || step === 0) step = start <= end ? 1 : -1;
      vecArr = [];
      let guard = 0;
      if (step > 0) {
        for (let v = start; v < end && guard < 10000; v += step, guard++) vecArr.push(elType === "int" ? Math.trunc(v) : Number(v.toFixed(6)));
      } else {
        for (let v = start; v > end && guard < 10000; v += step, guard++) vecArr.push(elType === "int" ? Math.trunc(v) : Number(v.toFixed(6)));
      }
    } else if (m === "push_back") {
      vecArr = [...vecArr, getValArg(cfg.arg1 || "0")];
    } else if (m === "pop_back") {
      vecArr = [...vecArr];
      const rem = vecArr.length ? vecArr.pop() : this._coerceJsVecElem("0", elType);
      auxStr = this._formatJsVecElem(rem, elType);
    } else if (m === "insert") {
      vecArr = [...vecArr];
      const idx = Math.max(0, Math.min(vecArr.length, getScalarArg(rIdx, cfg.arg1 || "0", true)));
      vecArr.splice(idx, 0, getValArg(cfg.arg2 || "0"));
    } else if (m === "erase") {
      vecArr = [...vecArr];
      const idx = getScalarArg(rIdx, cfg.arg1 || "0", true);
      const endRaw = String(cfg.arg2 || "").trim();
      if (endRaw !== "") {
        const ini = Math.max(0, Math.min(vecArr.length, idx));
        const fim = Math.max(ini, Math.min(vecArr.length, Math.trunc(Number(endRaw) || ini)));
        vecArr.splice(ini, fim - ini);
      } else if (idx >= 0 && idx < vecArr.length) {
        vecArr.splice(idx, 1);
      }
    } else if (m === "clear") {
      vecArr = [];
    } else if (m === "resize") {
      const n = Math.max(0, Math.min(10000, getScalarArg(rN, cfg.arg1 || "5", true)));
      const fillVal = this._coerceJsVecElem(cfg.arg2 || "0", elType);
      vecArr = vecArr.slice(0, n);
      while (vecArr.length < n) vecArr.push(fillVal);
    } else if (m === "assign") {
      const n = Math.max(0, Math.min(10000, getScalarArg(rN, cfg.arg1 || "5", true)));
      const val = getValArg(cfg.arg2 || "0");
      vecArr = Array.from({ length: n }, () => val);
    } else if (m === "at") {
      const idx = getScalarArg(rIdx, cfg.arg1 || "0", true);
      auxStr = (idx >= 0 && idx < vecArr.length) ? this._formatJsVecElem(vecArr[idx], elType) : "?";
    } else if (m === "front") {
      auxStr = vecArr.length ? this._formatJsVecElem(vecArr[0], elType) : "?";
    } else if (m === "back") {
      auxStr = vecArr.length ? this._formatJsVecElem(vecArr[vecArr.length - 1], elType) : "?";
    } else if (m === "size") {
      auxStr = String(vecArr.length);
      auxType = "int";
    } else if (m === "empty") {
      auxStr = vecArr.length === 0 ? "true" : "false";
      auxType = "bool";
    } else if (m === "capacity") {
      let cap = 0;
      if (vecArr.length > 0) {
        cap = 1;
        while (cap < vecArr.length) cap *= 2;
      }
      auxStr = String(cap);
      auxType = "int";
    } else if (m === "find") {
      const target = getValArg(cfg.arg1 || "0");
      auxStr = String(vecArr.findIndex(x => x === target));
      auxType = "int";
    } else if (m === "count") {
      const target = getValArg(cfg.arg1 || "0");
      auxStr = String(vecArr.filter(x => x === target).length);
      auxType = "int";
    } else if (m === "sort_asc") {
      vecArr = [...vecArr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    } else if (m === "sort_desc") {
      vecArr = [...vecArr].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
    } else if (m === "reverse") {
      vecArr = [...vecArr].reverse();
    } else if (m === "unique") {
      const out = [];
      for (const item of vecArr) {
        if (!out.length || out[out.length - 1] !== item) out.push(item);
      }
      vecArr = out;
    } else if (m === "min_max") {
      if (vecArr.length) {
        let mn = vecArr[0], mx = vecArr[0];
        for (const item of vecArr) {
          if (item < mn) mn = item;
          if (item > mx) mx = item;
        }
        auxStr = this._formatJsVecElem(mn, elType);
        aux2Str = this._formatJsVecElem(mx, elType);
      } else {
        auxStr = "?";
        aux2Str = "?";
      }
    } else if (m === "sum_avg") {
      if (elType === "std::string") {
        auxStr = vecArr.join("");
        auxType = "string";
        aux2Str = vecArr.length ? String(Number((vecArr.reduce((s, x) => s + String(x).length, 0) / vecArr.length).toFixed(4))) : "0";
        aux2Type = "double";
      } else {
        const sum = vecArr.reduce((acc, x) => acc + Number(x), 0);
        const avg = vecArr.length ? sum / vecArr.length : 0;
        auxStr = String(Number(sum.toFixed(6)));
        auxType = "double";
        aux2Str = String(Number(avg.toFixed(6)));
        aux2Type = "double";
      }
    } else if (m === "slice") {
      const ini = Math.max(0, Math.min(vecArr.length, getScalarArg(rIdx, cfg.arg1 || "0", true)));
      const fimRaw = String(cfg.arg2 || "").trim();
      const fim = fimRaw === "" ? vecArr.length : Math.max(ini, Math.min(vecArr.length, Math.trunc(Number(fimRaw) || ini)));
      vecArr = vecArr.slice(ini, fim);
    } else if (m === "concat") {
      const arr2 = (rVec2 && rVec2.value && rVec2.value !== "?") ? this._parseJsVecArray(rVec2.value, elType) : this._parseJsVecArray(cfg.arg1, elType);
      vecArr = [...vecArr, ...arr2];
    } else if (m === "filter_map") {
      const expr = String(cfg.arg1 || "x").trim() || "x";
      const isFilt = this._isFilterExpr(expr, cfg.filterMapKind);
      try {
        const calc = this.compileCppExpr(expr, new Map([["x", this.cppScalarKind(elType)], ["PI", "double"], ["E", "double"]])), fn = (x) => calc(new Map([["x", x], ["PI", Math.PI], ["E", Math.E]]));
        if (isFilt) {
          vecArr = vecArr.filter(x => Boolean(fn(x)));
        } else {
          vecArr = vecArr.map(x => this._coerceJsVecElem(fn(x), elType));
        }
      } catch (_) {
        // Ignore invalid intermediate expressions during typing
      }
    }

    return {
      vecStr: this._formatJsVecArray(vecArr, elType),
      vecArr,
      auxStr,
      auxType,
      aux2Str,
      aux2Type,
      size: vecArr.length,
      vecType,
      elType
    };
  },

  evaluateCppVectorPort(ctx, node, portId, nextVisited) {
    const cfg = this.getCppVectorConfig(node);
    const res = this.evaluateCppVectorNode(node, ctx, nextVisited);
    const lblBase = cfg.name || `vec.${cfg.mode}`;
    if (portId === "out_aux") {
      return { label: `${lblBase}.aux`, type: res.auxType, value: res.auxStr || "?" };
    }
    if (portId === "out_aux2") {
      return { label: `${lblBase}.aux2`, type: res.aux2Type, value: res.aux2Str || "?" };
    }
    return { label: lblBase, type: res.vecType, value: res.vecStr };
  },

  _cppVecValExpr(raw, elType) {
    const s = String(raw ?? "").trim();
    if (elType === "std::string") {
      const clean = ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) ? s.slice(1, -1) : s;
      return this.toCppStringLiteral(clean);
    }
    if (elType === "bool") {
      return (s === "true" || s === "1") ? "true" : "false";
    }
    if (elType === "char") {
      const ch = ((s.startsWith("'") && s.endsWith("'")) && s.length >= 3) ? s[1] : (s[0] || "a");
      return `'${ch.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
    }
    const n = Number(s);
    if (Number.isFinite(n)) return elType === "int" ? String(Math.trunc(n)) : String(n);
    return s || "0";
  },

  buildCppVectorPortExpr(ctx, srcNode, portId, resolveIncomingExpr) {
    const cfg = this.getCppVectorConfig(srcNode);
    const elType = cfg.elType;
    const tShort = this._cppVecShortType(elType);
    const vecCppType = `std::vector<${elType}>`;
    const vecPortType = `vector<${tShort}>`;
    const m = cfg.mode;
    const lblBase = cfg.name || `vec.${m}`;

    const incVec = resolveIncomingExpr(ctx, srcNode, "in_vec", 0);
    const incVec2 = resolveIncomingExpr(ctx, srcNode, "in_vec2", 1);
    const incVal = resolveIncomingExpr(ctx, srcNode, "in_val", 0);
    const incIdx = resolveIncomingExpr(ctx, srcNode, "in_idx", 1);
    const incN = resolveIncomingExpr(ctx, srcNode, "in_n", 1);

    const baseVecExpr = incVec ? `pd_cast<${elType}>(${incVec.resolved.expr})` : `${vecCppType}{}`;
    const valExpr = incVal
      ? `pd_cast<${elType}>(${incVal.resolved.expr})`
      : this._cppVecValExpr(cfg.arg1 || cfg.arg2 || (elType === "std::string" ? "item" : "0"), elType);
    const val2Expr = incVal
      ? `pd_cast<${elType}>(${incVal.resolved.expr})`
      : this._cppVecValExpr(cfg.arg2 || (elType === "std::string" ? "item" : "0"), elType);
    const idxExpr = incIdx
      ? `pd_cast<int>(${incIdx.resolved.expr})`
      : String(Math.trunc(Number(cfg.arg1 || "0") || 0));
    const nExpr = incN
      ? `pd_cast<int>(${incN.resolved.expr})`
      : String(Math.max(0, Math.trunc(Number(cfg.arg1 || "5") || 0)));

    let vecLambda = "";
    let auxLambda = "";
    let auxType = tShort;
    let aux2Lambda = "";
    let aux2Type = elType === "std::string" ? "double" : tShort;

    if (m === "literal") {
      const elems = this._splitVecArgs(cfg.literal || "").map(tok => this._cppVecValExpr(tok, elType));
      vecLambda = `${vecCppType}{${elems.join(", ")}}`;
    } else if (m === "fill") {
      vecLambda = `${vecCppType}(static_cast<size_t>(std::max(0, ${nExpr})), ${val2Expr})`;
    } else if (m === "range") {
      const sVal = Number(cfg.arg1 || "0") || 0;
      const eVal = Number(cfg.arg2 || "5") || 0;
      let stVal = Number(cfg.arg3 || (sVal <= eVal ? "1" : "-1"));
      if (!Number.isFinite(stVal) || stVal === 0) stVal = sVal <= eVal ? 1 : -1;
      vecLambda = `[&]() -> ${vecCppType} { ${vecCppType} r; double s = ${sVal}, e = ${eVal}, st = ${stVal}; if (st > 0) { for (double v = s; v < e && r.size() < 10000; v += st) r.push_back(static_cast<${elType}>(v)); } else { for (double v = s; v > e && r.size() < 10000; v += st) r.push_back(static_cast<${elType}>(v)); } return r; }()`;
    } else if (m === "from_input") {
      vecLambda = baseVecExpr;
    } else if (m === "push_back") {
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; v.push_back(${valExpr}); return v; }()`;
    } else if (m === "pop_back") {
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; if (!v.empty()) v.pop_back(); return v; }()`;
      auxLambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; if (v.empty()) return ${elType}{}; return v.back(); }()`;
    } else if (m === "insert") {
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; size_t i = static_cast<size_t>(std::clamp(${idxExpr}, 0, static_cast<int>(v.size()))); v.insert(v.begin() + static_cast<std::ptrdiff_t>(i), ${val2Expr}); return v; }()`;
    } else if (m === "erase") {
      const endRaw = String(cfg.arg2 || "").trim();
      if (endRaw !== "") {
        const endI = Math.trunc(Number(endRaw) || 0);
        vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; size_t i = static_cast<size_t>(std::clamp(${idxExpr}, 0, static_cast<int>(v.size()))); size_t j = static_cast<size_t>(std::clamp(${endI}, static_cast<int>(i), static_cast<int>(v.size()))); v.erase(v.begin() + static_cast<std::ptrdiff_t>(i), v.begin() + static_cast<std::ptrdiff_t>(j)); return v; }()`;
      } else {
        vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; int i = ${idxExpr}; if (i >= 0 && static_cast<size_t>(i) < v.size()) v.erase(v.begin() + i); return v; }()`;
      }
    } else if (m === "clear") {
      vecLambda = `${vecCppType}{}`;
    } else if (m === "resize") {
      const fExpr = this._cppVecValExpr(cfg.arg2 || "0", elType);
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; v.resize(static_cast<size_t>(std::max(0, ${nExpr})), ${fExpr}); return v; }()`;
    } else if (m === "assign") {
      vecLambda = `[&]() -> ${vecCppType} { ${vecCppType} v; v.assign(static_cast<size_t>(std::max(0, ${nExpr})), ${val2Expr}); return v; }()`;
    } else if (m === "at") {
      vecLambda = baseVecExpr;
      auxLambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; return v.at(static_cast<size_t>(${idxExpr})); }()`;
    } else if (m === "front") {
      vecLambda = baseVecExpr;
      auxLambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; return v.empty() ? ${elType}{} : v.front(); }()`;
    } else if (m === "back") {
      vecLambda = baseVecExpr;
      auxLambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; return v.empty() ? ${elType}{} : v.back(); }()`;
    } else if (m === "size") {
      vecLambda = baseVecExpr;
      auxLambda = `static_cast<int>((${baseVecExpr}).size())`;
      auxType = "int";
    } else if (m === "empty") {
      vecLambda = baseVecExpr;
      auxLambda = `(${baseVecExpr}).empty()`;
      auxType = "bool";
    } else if (m === "capacity") {
      vecLambda = baseVecExpr;
      auxLambda = `static_cast<int>((${baseVecExpr}).capacity())`;
      auxType = "int";
    } else if (m === "find") {
      vecLambda = baseVecExpr;
      auxLambda = `[&]() -> int { auto v = ${baseVecExpr}; auto it = std::find(v.begin(), v.end(), ${valExpr}); return it == v.end() ? -1 : static_cast<int>(std::distance(v.begin(), it)); }()`;
      auxType = "int";
    } else if (m === "count") {
      vecLambda = baseVecExpr;
      auxLambda = `[&]() -> int { auto v = ${baseVecExpr}; return static_cast<int>(std::count(v.begin(), v.end(), ${valExpr})); }()`;
      auxType = "int";
    } else if (m === "sort_asc" || m === "sort_desc") {
      if (elType === "bool") {
        vecLambda = m === "sort_asc"
          ? `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; size_t tr = 0; for (bool b : v) if (b) ++tr; ${vecCppType} r(v.size(), false); for (size_t i = v.size() - tr; i < v.size(); ++i) r[i] = true; return r; }()`
          : `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; size_t tr = 0; for (bool b : v) if (b) ++tr; ${vecCppType} r(v.size(), false); for (size_t i = 0; i < tr; ++i) r[i] = true; return r; }()`;
      } else {
        const cmp = m === "sort_desc" ? ", std::greater<>{}" : "";
        vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; std::sort(v.begin(), v.end()${cmp}); return v; }()`;
      }
    } else if (m === "reverse") {
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; std::reverse(v.begin(), v.end()); return v; }()`;
    } else if (m === "unique") {
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; v.erase(std::unique(v.begin(), v.end()), v.end()); return v; }()`;
    } else if (m === "min_max") {
      vecLambda = baseVecExpr;
      if (elType === "bool") {
        auxLambda = `[&]() -> bool { auto v = ${baseVecExpr}; if (v.empty()) return false; for (bool b : v) if (!b) return false; return true; }()`;
        aux2Lambda = `[&]() -> bool { auto v = ${baseVecExpr}; for (bool b : v) if (b) return true; return false; }()`;
      } else {
        auxLambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; if (v.empty()) return ${elType}{}; return *std::min_element(v.begin(), v.end()); }()`;
        aux2Lambda = `[&]() -> ${elType} { auto v = ${baseVecExpr}; if (v.empty()) return ${elType}{}; return *std::max_element(v.begin(), v.end()); }()`;
      }
    } else if (m === "sum_avg") {
      vecLambda = baseVecExpr;
      if (elType === "std::string") {
        auxLambda = `[&]() -> std::string { auto v = ${baseVecExpr}; return std::accumulate(v.begin(), v.end(), std::string("")); }()`;
        auxType = "string";
        aux2Lambda = `[&]() -> double { auto v = ${baseVecExpr}; if (v.empty()) return 0.0; double s = 0; for (const auto& x : v) s += static_cast<double>(x.size()); return s / static_cast<double>(v.size()); }()`;
        aux2Type = "double";
      } else {
        auxLambda = `[&]() -> double { auto v = ${baseVecExpr}; return std::accumulate(v.begin(), v.end(), 0.0, [](double a, auto x){ return a + static_cast<double>(x); }); }()`;
        auxType = "double";
        aux2Lambda = `[&]() -> double { auto v = ${baseVecExpr}; if (v.empty()) return 0.0; double s = std::accumulate(v.begin(), v.end(), 0.0, [](double a, auto x){ return a + static_cast<double>(x); }); return s / static_cast<double>(v.size()); }()`;
        aux2Type = "double";
      }
    } else if (m === "slice") {
      const endRaw = String(cfg.arg2 || "").trim();
      const endPart = endRaw === "" ? "v.size()" : `static_cast<size_t>(std::clamp(${Math.trunc(Number(endRaw) || 0)}, static_cast<int>(i), static_cast<int>(v.size())))`;
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; size_t i = static_cast<size_t>(std::clamp(${idxExpr}, 0, static_cast<int>(v.size()))); size_t j = ${endPart}; return ${vecCppType}(v.begin() + static_cast<std::ptrdiff_t>(i), v.begin() + static_cast<std::ptrdiff_t>(j)); }()`;
    } else if (m === "concat") {
      const secondExpr = incVec2
        ? `pd_cast<${elType}>(${incVec2.resolved.expr})`
        : `${vecCppType}{${this._splitVecArgs(cfg.arg1 || "").map(tok => this._cppVecValExpr(tok, elType)).join(", ")}}`;
      vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; auto v2 = ${secondExpr}; v.insert(v.end(), v2.begin(), v2.end()); return v; }()`;
    } else if (m === "filter_map") {
      const expr = String(cfg.arg1 || "x").trim() || "x";
      const isFilt = this._isFilterExpr(expr, cfg.filterMapKind);
      if (isFilt) {
        vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; ${vecCppType} r; for (const auto& x : v) { if (${expr}) r.push_back(x); } return r; }()`;
      } else {
        vecLambda = `[&]() -> ${vecCppType} { auto v = ${baseVecExpr}; ${vecCppType} r; r.reserve(v.size()); for (const auto& x : v) { r.push_back(static_cast<${elType}>(${expr})); } return r; }()`;
      }
    }

    if (portId === "out_aux") {
      return { expr: auxLambda || `${elType}{}`, label: `${lblBase}.aux`, type: auxType };
    }
    if (portId === "out_aux2") {
      return { expr: aux2Lambda || "0.0", label: `${lblBase}.aux2`, type: aux2Type };
    }
    return { expr: vecLambda || `${vecCppType}{}`, label: lblBase, type: vecPortType };
  },

  buildCppVectorPortsHTML(node) {
    return this.getCppVectorAnchors(node).map(a => {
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

  buildCppVectorPreviewHTML(node) {
    const cfg = this.getCppVectorConfig(node);
    let evalRes = null;
    try {
      evalRes = this.evaluateCppVectorNode(node, { visited: new Set(), loopDepth: 0 }, new Set([node.id]));
    } catch (_) {
      evalRes = null;
    }
    if (!evalRes) return `<span class="text-slate-500 dark:text-slate-400">--</span>`;
    const arr = evalRes.vecArr || [];
    const maxShow = 6;
    const itemsHtml = arr.slice(0, maxShow).map((v, i) => {
      const fmt = this._formatJsVecElem(v, cfg.elType);
      return cfg.showIndices
        ? `<span style="color:var(--cpp-muted);">[${i}]:</span>${escapeHtml(fmt)}`
        : escapeHtml(fmt);
    }).join(", ");
    const more = arr.length > maxShow ? `, …` : "";
    const auxBadge = evalRes.auxStr ? ` <span style="color:var(--cpp-sky); font-weight:700;">• ${escapeHtml(evalRes.auxStr)}${evalRes.aux2Str ? ` / ${escapeHtml(evalRes.aux2Str)}` : ""}</span>` : "";
    return `<span style="color:var(--cpp-violet); font-weight:700;">size:${arr.length}</span> {${itemsHtml}${more}}${auxBadge}`;
  },

  renderCppVectorNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppVectorConfig(n);
    const typeOptions = this.CPP_VECTOR_TYPES.map(t =>
      `<option value="${t.value}" ${cfg.elType === t.value ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const modeOptions = this.CPP_VECTOR_MODE_GROUPS.map(g => `
      <optgroup label="${escapeHtml(g.group)}">
        ${g.modes.map(m => `<option value="${m.id}" ${cfg.mode === m.id ? "selected" : ""}>${escapeHtml(m.label)}</option>`).join("")}
      </optgroup>
    `).join("");

    const m = cfg.mode;
    const inputCls = "w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[11px] font-mono focus:outline-none";
    const field = (lbl, prop, val, ph) => `
      <label class="flex items-center gap-1 min-w-0 text-[11px] font-mono">
        <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">${escapeHtml(lbl)}</span>
        <input type="text" value="${escapeHtml(val)}" placeholder="${escapeHtml(ph)}"
          oninput="BoardEditor.onCppVectorFieldInput('${n.id}', '${prop}', this.value)"
          onkeydown="event.stopPropagation()" class="${inputCls}" />
      </label>
    `;

    let paramsHtml = "";
    if (m === "literal") {
      paramsHtml = field("vals", "vecLiteral", cfg.literal, "1, 2, 3, 4");
    } else if (m === "fill" || m === "assign") {
      paramsHtml = `<div class="grid grid-cols-2 gap-1.5">${field("n", "vecArg1", cfg.arg1 || "5", "5")}${field("val", "vecArg2", cfg.arg2 || "0", "0")}</div>`;
    } else if (m === "range") {
      paramsHtml = `<div class="grid grid-cols-3 gap-1">${field("ini", "vecArg1", cfg.arg1 || "0", "0")}${field("fim", "vecArg2", cfg.arg2 || "5", "5")}${field("step", "vecArg3", cfg.arg3 || "1", "1")}</div>`;
    } else if (m === "push_back" || m === "find" || m === "count") {
      paramsHtml = field("val", "vecArg1", cfg.arg1 || "0", "valor");
    } else if (m === "insert" || m === "resize") {
      paramsHtml = `<div class="grid grid-cols-2 gap-1.5">${field(m === "insert" ? "idx" : "n", "vecArg1", cfg.arg1 || (m === "insert" ? "0" : "5"), "0")}${field("val", "vecArg2", cfg.arg2 || "0", "0")}</div>`;
    } else if (m === "erase" || m === "slice") {
      paramsHtml = `<div class="grid grid-cols-2 gap-1.5">${field("ini", "vecArg1", cfg.arg1 || "0", "0")}${field("fim", "vecArg2", cfg.arg2 || "", "opc.")}</div>`;
    } else if (m === "at") {
      paramsHtml = field("idx", "vecArg1", cfg.arg1 || "0", "0");
    } else if (m === "concat") {
      paramsHtml = field("vec2", "vecArg1", cfg.arg1 || "", "opc. {5, 6}");
    } else if (m === "filter_map") {
      paramsHtml = field("f(x)", "vecArg1", cfg.arg1 || "x * 2", "x * 2 ou x > 0");
    }

    const previewHtml = this.buildCppVectorPreviewHTML(n);
    const titleLabel = cfg.name ? `VECTOR ${escapeHtml(cfg.name)}` : "VECTOR";

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="background:rgba(139,92,246,0.10); border-bottom:1px solid rgba(139,92,246,0.25);" class="px-2.5 py-1.5 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span style="background:rgba(139,92,246,0.18); color:var(--cpp-violet-strong);" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider truncate">${titleLabel}</span>
            <select onchange="BoardEditor.onCppVectorPropChange('${n.id}', 'vecElementType', this.value)"
              onpointerdown="event.stopPropagation()" onkeydown="event.stopPropagation()"
              title="Tipo dos elementos"
              class="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
              ${typeOptions}
            </select>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-between gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <select onchange="BoardEditor.onCppVectorPropChange('${n.id}', 'vecMode', this.value)" onkeydown="event.stopPropagation()"
              class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none">
              ${modeOptions}
            </select>
            ${paramsHtml}
            <div data-cpp-vec-preview="${n.id}" class="px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 font-mono text-[10.5px] text-slate-700 dark:text-slate-200 truncate">
              ${previewHtml}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppVectorPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppVectorPropChange(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-vector");
    if (!node) return;
    this.pushHistory();
    node[prop] = value;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppVectorFieldInput(nodeId, prop, value) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-vector");
    if (!node) return;
    node[prop] = value;
    const pv = document.querySelector(`[data-cpp-vec-preview="${nodeId}"]`);
    if (pv) pv.innerHTML = this.buildCppVectorPreviewHTML(node);
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  openCppVectorContextMenu(nodeId, clientX, clientY) {
    document.getElementById("board-cpp-vector-ctx-menu")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-vector");
    if (!node) return;

    const menu = document.createElement("div");
    menu.id = "board-cpp-vector-ctx-menu";
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    menu.className = "fixed z-50 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-1.5 min-w-[180px]";
    menu.style.left = `${Math.min(window.innerWidth - 200, Math.max(8, clientX))}px`;
    menu.style.top = `${Math.min(window.innerHeight - 90, Math.max(8, clientY))}px`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppVectorConfigModal('${node.id}')"
        class="w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
        Configurações do Vector
      </button>
    `;
    document.body.appendChild(menu);
    const onOut = (ev) => {
      if (!ev.target.closest("#board-cpp-vector-ctx-menu")) {
        document.getElementById("board-cpp-vector-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOut, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
  },

  openCppVectorConfigModal(nodeId) {
    document.getElementById("board-cpp-vector-ctx-menu")?.remove();
    document.getElementById("board-cpp-vector-config-modal")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-vector");
    if (!node) return;
    const cfg = this.getCppVectorConfig(node);

    const typeOpts = this.CPP_VECTOR_TYPES.map(t =>
      `<option value="${t.value}" ${cfg.elType === t.value ? "selected" : ""}>${escapeHtml(t.label)}</option>`
    ).join("");
    const modeOpts = this.CPP_VECTOR_MODE_GROUPS.map(g => `
      <optgroup label="${escapeHtml(g.group)}">
        ${g.modes.map(m => `<option value="${m.id}" ${cfg.mode === m.id ? "selected" : ""}>${escapeHtml(m.label)}</option>`).join("")}
      </optgroup>
    `).join("");

    const backdrop = document.createElement("div");
    backdrop.id = "board-cpp-vector-config-modal";
    backdrop.setAttribute("onpointerdown", "event.stopPropagation()");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:110; background:rgba(2,6,23,0.55); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.innerHTML = `
      <div style="width:100%; max-width:340px; background:#0f172a; color:#f8fafc; border:1px solid #334155; border-radius:16px; padding:16px; box-shadow:0 24px 48px rgba(2,6,23,0.55); display:flex; flex-direction:column; gap:12px;">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <span style="font-size:13px; font-weight:700; color:#c4b5fd;">Configurações — Vector</span>
          <button type="button" onclick="document.getElementById('board-cpp-vector-config-modal')?.remove()"
            style="background:#1e293b; color:#cbd5e1; border:none; border-radius:8px; width:26px; height:26px; cursor:pointer; font-weight:700;">✕</button>
        </div>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; color:#cbd5e1;">
          <span>Nome da variável (opcional)</span>
          <input id="cpp-vec-cfg-name" type="text" value="${escapeHtml(cfg.name)}" placeholder="ex: notas"
            style="background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:6px 10px; font-size:12px; font-family:ui-monospace,monospace;" />
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; color:#cbd5e1;">
          <span>Tipo dos elementos</span>
          <select id="cpp-vec-cfg-type" style="background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:6px 10px; font-size:12px; font-family:ui-monospace,monospace;">
            ${typeOpts}
          </select>
        </label>
        <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; color:#cbd5e1;">
          <span>Operação (vecMode)</span>
          <select id="cpp-vec-cfg-mode" style="background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:6px 10px; font-size:12px; font-family:ui-monospace,monospace;">
            ${modeOpts}
          </select>
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:12px; color:#e2e8f0; cursor:pointer;">
          <input id="cpp-vec-cfg-indices" type="checkbox" ${cfg.showIndices ? "checked" : ""} />
          <span>Exibir índices [i] na prévia</span>
        </label>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:4px;">
          <button type="button" onclick="document.getElementById('board-cpp-vector-config-modal')?.remove()"
            style="background:#1e293b; color:#e2e8f0; border:none; border-radius:8px; padding:7px 12px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
          <button type="button" onclick="BoardEditor.saveCppVectorConfigModal('${node.id}')"
            style="background:#7c3aed; color:#ffffff; border:none; border-radius:8px; padding:7px 14px; font-size:12px; font-weight:700; cursor:pointer;">Salvar</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
  },

  saveCppVectorConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-vector");
    if (!node) return;
    this.pushHistory();
    const nameEl = document.getElementById("cpp-vec-cfg-name");
    const typeEl = document.getElementById("cpp-vec-cfg-type");
    const modeEl = document.getElementById("cpp-vec-cfg-mode");
    const idxEl = document.getElementById("cpp-vec-cfg-indices");
    if (nameEl) node.vecName = nameEl.value.trim();
    if (typeEl) node.vecElementType = typeEl.value;
    if (modeEl) node.vecMode = modeEl.value;
    if (idxEl) node.vecShowIndices = !!idxEl.checked;
    document.getElementById("board-cpp-vector-config-modal")?.remove();
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  }
});
