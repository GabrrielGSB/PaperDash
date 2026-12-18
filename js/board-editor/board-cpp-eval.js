// PaperDash BoardEditor - board-cpp-eval.js
Object.assign(BoardEditor, {
  evaluateCppIfValue(node, varEntries) {
    const cfg = this.getCppIfConfig(node);
    const env = {};
    for (let i = 0; i < cfg.vars.length; i++) {
      const raw = varEntries[i];
      if (raw === undefined || raw === null || raw === "?") return null;
      const parsed = this.parseCppLiteralValue(raw);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "string") {
        env[cfg.vars[i]] = parsed.js;
      } else {
        return null;
      }
    }
    const names = Object.keys(env);
    const vals = names.map(k => env[k]);
    for (const cond of cfg.conditions) {
      const expr = String(cond || "").trim();
      if (!expr) continue;
      if (/^[A-Za-z0-9_+\-*/%().<>=!&|\s:"']+$/.test(expr) && !/\b(while|for|function|eval|window|document|this)\b/.test(expr)) {
        try {
          const fn = new Function(...names, `"use strict"; return Boolean(${expr});`);
          if (fn(...vals)) return true;
        } catch (_) {
          return null;
        }
      } else {
        return null;
      }
    }
    return false;
  },

  evaluateCppSwitchValue(node, varEntries) {
    const cfg = this.getCppSwitchConfig(node);
    const env = {};
    for (let i = 0; i < cfg.vars.length; i++) {
      const raw = varEntries[i];
      if (raw === undefined || raw === null || raw === "?") return null;
      const parsed = this.parseCppLiteralValue(raw);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "char") {
        env[cfg.vars[i]] = parsed.js;
      } else {
        return null;
      }
    }
    const names = Object.keys(env);
    const vals = names.map(k => env[k]);
    const expr = String(cfg.expr || "").trim();
    if (!expr || !/^[A-Za-z0-9_+\-*/%().\s'"]+$/.test(expr)) return null;
    try {
      const swVal = new Function(...names, `"use strict"; return (${expr});`)(...vals);
      for (const cs of cfg.cases) {
        const cv = this.parseCppLiteralValue(cs.value);
        if ((cv.kind === "number" || cv.kind === "bool" || cv.kind === "char") && cv.js === swVal) {
          return true;
        }
      }
      return false;
    } catch (_) {
      return null;
    }
  },

  evaluateCppForValue(node, varEntries) {
    const cfg = this.getCppForConfig(node);
    const env = {};
    for (let i = 0; i < cfg.vars.length; i++) {
      const raw = varEntries[i];
      if (raw === undefined || raw === null || raw === "?") return null;
      const parsed = this.parseCppLiteralValue(raw);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "char") {
        env[cfg.vars[i]] = parsed.js;
      } else {
        return null;
      }
    }
    const jsInit = String(cfg.init || "").trim()
      .replace(/^(?:const\s+)?(?:(?:unsigned|signed|long|short)\s+)*(?:int|long|short|size_t|ptrdiff_t|auto|double|float|char|bool)\s+/, "let ");
    const jsCond = String(cfg.cond || "").trim() || "true";
    const jsStep = String(cfg.step || "").trim();
    const safeRe = /^[A-Za-z0-9_+\-*/%().<>=!&|,\s'"]*$/;
    if (!safeRe.test(jsInit) || !safeRe.test(jsCond) || !safeRe.test(jsStep)) return null;
    if (/\b(while|for|function|eval|window|document|this)\b/.test(`${jsInit} ${jsCond} ${jsStep}`)) return null;
    try {
      const names = Object.keys(env);
      const vals = names.map(k => env[k]);
      const fn = new Function(...names, `"use strict"; ${jsInit ? `${jsInit};` : ""} let __pd_c = 0; for (; ${jsCond}; ${jsStep}) { if (++__pd_c > 10000) return null; } return __pd_c;`);
      return fn(...vals);
    } catch (_) {
      return null;
    }
  },

  evaluateCppWhileValue(node, varEntries) {
    const cfg = this.getCppWhileConfig(node);
    const env = {};
    for (let i = 0; i < cfg.vars.length; i++) {
      const raw = varEntries[i];
      if (raw === undefined || raw === null || raw === "?") return null;
      const parsed = this.parseCppLiteralValue(raw);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "char") {
        env[cfg.vars[i]] = parsed.js;
      } else {
        return null;
      }
    }
    const expr = String(cfg.cond || "").trim();
    if (!expr || !/^[A-Za-z0-9_+\-*/%().<>=!&|\s:"']+$/.test(expr) || /\b(while|for|function|eval|window|document|this)\b/.test(expr)) return null;
    try {
      const names = Object.keys(env);
      return new Function(...names, `"use strict"; return Boolean(${expr});`)(...names.map(k => env[k]));
    } catch (_) {
      return null;
    }
  },

  evaluateCppRandomPreview(node, force = false) {
    const cfg = this.getCppRandomConfig(node);
    const sig = `${cfg.valType}|${cfg.shapeMode}|${cfg.min}|${cfg.max}|${cfg.size}|${cfg.rows}|${cfg.cols}`;
    if (!force && node._randPreview && node._randPreviewSig === sig) {
      return node._randPreview;
    }
    let lo = Number(cfg.min);
    let hi = Number(cfg.max);
    if (!Number.isFinite(lo)) lo = 0;
    if (!Number.isFinite(hi)) hi = 100;
    if (lo > hi) [lo, hi] = [hi, lo];
    const sample = () => {
      if (cfg.valType === "int") {
        const a = Math.ceil(lo);
        const b = Math.floor(hi);
        const loI = Math.min(a, b);
        const hiI = Math.max(a, b);
        return Math.floor(Math.random() * (hiI - loI + 1)) + loI;
      }
      const v = lo + Math.random() * (hi - lo);
      return Number(v.toFixed(2));
    };
    let valStr;
    if (cfg.shapeMode === "scalar") {
      valStr = String(sample());
    } else if (cfg.shapeMode === "vector") {
      const n = Math.min(cfg.size, 8);
      const arr = Array.from({ length: n }, sample);
      valStr = `[${arr.join(", ")}${cfg.size > n ? ", ..." : ""}]`;
    } else {
      const r = Math.min(cfg.rows, 4);
      const c = Math.min(cfg.cols, 4);
      const rows = Array.from({ length: r }, () => `[${Array.from({ length: c }, sample).join(", ")}${cfg.cols > c ? ", ..." : ""}]`);
      valStr = `[${rows.join(", ")}${cfg.rows > r ? ", ..." : ""}]`;
    }
    node._randPreviewSig = sig;
    node._randPreview = valStr;
    return valStr;
  },

  evaluateCppCastValue(rawVal, targetType) {
    if (rawVal === undefined || rawVal === null || rawVal === "?") return null;
    const parsed = this.parseCppLiteralValue(rawVal);
    const trimmed = String(rawVal).trim();
    if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
      const inner = trimmed.slice(1, -1).trim();
      if (!inner) return "[]";
      const parts = this.splitCppTopLevel(inner, ",").map(p => p.trim()).filter(Boolean);
      const mapped = [];
      for (const part of parts) {
        const res = this.evaluateCppCastValue(part, targetType);
        if (res === null) return null;
        mapped.push(res);
      }
      return `[${mapped.join(", ")}]`;
    }
    if (targetType === "int") {
      if (parsed.kind === "number") return String(Math.trunc(parsed.js));
      if (parsed.kind === "bool") return parsed.js ? "1" : "0";
      if (parsed.kind === "char") return String(String(parsed.js).charCodeAt(0) || 0);
      const s = parsed.kind === "string" ? String(parsed.js) : trimmed;
      const n = parseInt(s, 10);
      return Number.isNaN(n) ? null : String(n);
    }
    if (targetType === "double") {
      if (parsed.kind === "number") return String(parsed.js);
      if (parsed.kind === "bool") return parsed.js ? "1" : "0";
      if (parsed.kind === "char") return String(String(parsed.js).charCodeAt(0) || 0);
      const s = parsed.kind === "string" ? String(parsed.js) : trimmed;
      const n = parseFloat(s);
      return Number.isNaN(n) ? null : String(n);
    }
    if (targetType === "bool") {
      if (parsed.kind === "bool") return parsed.js ? "true" : "false";
      if (parsed.kind === "number") return parsed.js !== 0 ? "true" : "false";
      if (parsed.kind === "string") {
        const s = String(parsed.js);
        return (s === "" || s === "0" || s === "false") ? "false" : "true";
      }
      if (parsed.kind === "char") return String(parsed.js) !== "\0" ? "true" : "false";
      return null;
    }
    if (targetType === "string") {
      if (parsed.kind === "string") return JSON.stringify(String(parsed.js));
      if (parsed.kind === "bool") return JSON.stringify(parsed.js ? "true" : "false");
      if (parsed.kind === "number" || parsed.kind === "char") return JSON.stringify(String(parsed.js));
      return JSON.stringify(trimmed);
    }
    return null;
  },

  unwrapCppStringPreview(rawVal) {
    if (rawVal === undefined || rawVal === null || rawVal === "?") return null;
    const parsed = this.parseCppLiteralValue(rawVal);
    if (parsed.kind === "string" || parsed.kind === "char") return String(parsed.js);
    if (parsed.kind === "bool") return parsed.js ? "true" : "false";
    if (parsed.kind === "number") return String(parsed.js);
    return String(rawVal).trim();
  },

  evaluateCppStringValue(node, in0Raw, in1Raw) {
    const cfg = this.getCppStringConfig(node);
    const s0 = this.unwrapCppStringPreview(in0Raw);
    if (s0 === null) return null;
    if (cfg.op === "concat") {
      const s1 = this.unwrapCppStringPreview(in1Raw);
      if (s1 === null) return null;
      return { type: "string", value: JSON.stringify(s0 + s1) };
    }
    if (cfg.op === "length") return { type: "int", value: String(s0.length) };
    if (cfg.op === "upper") return { type: "string", value: JSON.stringify(s0.toUpperCase()) };
    if (cfg.op === "lower") return { type: "string", value: JSON.stringify(s0.toLowerCase()) };
    if (cfg.op === "trim") return { type: "string", value: JSON.stringify(s0.trim()) };
    if (cfg.op === "reverse") return { type: "string", value: JSON.stringify([...s0].reverse().join("")) };
    if (cfg.op === "substr") {
      const pos = Math.max(0, Math.min(s0.length, parseInt(cfg.arg1 || "0", 10) || 0));
      const lenRaw = String(cfg.arg2 || "").trim();
      const res = lenRaw === "" ? s0.slice(pos) : s0.slice(pos, pos + Math.max(0, parseInt(lenRaw, 10) || 0));
      return { type: "string", value: JSON.stringify(res) };
    }
    if (cfg.op === "find") return { type: "int", value: String(s0.indexOf(cfg.arg1)) };
    if (cfg.op === "contains") return { type: "bool", value: String(s0.includes(cfg.arg1)) };
    if (cfg.op === "replace") {
      const res = cfg.arg1 ? s0.split(cfg.arg1).join(cfg.arg2) : s0;
      return { type: "string", value: JSON.stringify(res) };
    }
    if (cfg.op === "split") {
      const parts = cfg.arg1 === "" ? [...s0] : s0.split(cfg.arg1);
      return { type: "vector<string>", value: `[${parts.join(", ")}]` };
    }
    if (cfg.op === "at") {
      const idx = parseInt(cfg.arg1 || "0", 10);
      const ch = (!Number.isNaN(idx) && idx >= 0 && idx < s0.length) ? s0[idx] : "";
      return { type: "string", value: JSON.stringify(ch) };
    }
    return null;
  },

  evaluateCppOpValue(exprStr, rawVals) {
    const operands = [];
    for (const rv of rawVals) {
      const parsed = this.parseCppLiteralValue(rv);
      if (parsed.kind === "number" || parsed.kind === "bool") {
        operands.push(Number(parsed.js));
      } else if (parsed.kind === "vector") {
        operands.push([...parsed.js]);
      } else if (parsed.kind === "matrix") {
        operands.push(parsed.js.map(row => [...row]));
      } else {
        return null;
      }
    }
    if (!operands.length) return null;

    let mismatchWarning = "";
    const isMat = (x) => Array.isArray(x) && Array.isArray(x[0]);
    const isVec = (x) => Array.isArray(x) && !Array.isArray(x[0]);

    const applyBin = (a, b, op) => {
      const matA = isMat(a);
      const matB = isMat(b);
      if (matA || matB) {
        if (matA && matB) {
          const rA = a.length, cA = a[0]?.length || 0;
          const rB = b.length, cB = b[0]?.length || 0;
          if (op === "*") {
            if (cA !== rB) {
              mismatchWarning = `Dimensões incompatíveis para multiplicação (${rA}×${cA} * ${rB}×${cB}).`;
              return "dim-err";
            }
            const out = [];
            for (let i = 0; i < rA; i++) {
              const row = [];
              for (let j = 0; j < cB; j++) {
                let sum = 0;
                for (let k = 0; k < cA; k++) sum += a[i][k] * b[k][j];
                row.push(sum);
              }
              out.push(row);
            }
            return out;
          }
          if ((rA !== rB || cA !== cB) && !mismatchWarning) {
            mismatchWarning = `Matrizes com dimensões diferentes (${rA}×${cA} vs ${rB}×${cB}); calculado até a menor.`;
          }
          const rows = Math.min(rA, rB), cols = Math.min(cA, cB);
          const out = [];
          for (let i = 0; i < rows; i++) {
            const row = [];
            for (let j = 0; j < cols; j++) {
              const res = applyBin(a[i][j], b[i][j], op);
              if (res === "div/0") return "div/0";
              row.push(res);
            }
            out.push(row);
          }
          return out;
        }
        // Matriz com escalar
        const m = matA ? a : b;
        const s = matA ? b : a;
        if (isVec(s)) return "dim-err";
        const out = [];
        for (let i = 0; i < m.length; i++) {
          const row = [];
          for (let j = 0; j < (m[i]?.length || 0); j++) {
            const res = matA ? applyBin(m[i][j], s, op) : applyBin(s, m[i][j], op);
            if (res === "div/0") return "div/0";
            row.push(res);
          }
          out.push(row);
        }
        return out;
      }

      const isVecA = isVec(a);
      const isVecB = isVec(b);
      if (isVecA || isVecB) {
        if (isVecA && isVecB && a.length !== b.length && !mismatchWarning) {
          mismatchWarning = `Vetores com tamanhos diferentes (${a.length} vs ${b.length}); calculado até o menor.`;
        }
        const len = isVecA && isVecB
          ? Math.min(a.length, b.length)
          : (isVecA ? a.length : b.length);
        const out = [];
        for (let k = 0; k < len; k++) {
          const va = isVecA ? a[k] : a;
          const vb = isVecB ? b[k] : b;
          const res = applyBin(va, vb, op);
          if (res === "div/0") return "div/0";
          out.push(res);
        }
        return out;
      }
      if (op === "+") return a + b;
      if (op === "-") return a - b;
      if (op === "*") return a * b;
      if (op === "/") return b === 0 ? "div/0" : a / b;
      return a + b;
    };

    const negateVal = (v) => {
      if (isMat(v)) return v.map(row => row.map(x => -x));
      if (isVec(v)) return v.map(x => -x);
      return -v;
    };
    const formatVal = (v) => {
      if (v === "div/0" || v === "dim-err") return v === "dim-err" ? "dimensões incompatíveis" : "div/0";
      if (isMat(v)) return `[${v.map(row => `[${row.map(x => Number(x.toFixed(6))).join(", ")}]`).join(", ")}]`;
      if (isVec(v)) return `[${v.map(x => Number(x.toFixed(6))).join(", ")}]`;
      return Number(v.toFixed(6));
    };

    const ops = this.normalizeCppOpOperators(exprStr);
    if (operands.length === 1) {
      return { value: formatVal(ops[0] === "-" ? negateVal(operands[0]) : operands[0]), warning: "" };
    }
    const perInputMode = ops.length >= operands.length;
    let acc = (perInputMode && ops[0] === "-") ? negateVal(operands[0]) : operands[0];
    for (let i = 1; i < operands.length; i++) {
      const opIdx = perInputMode ? i : Math.min(i - 1, ops.length - 1);
      const op = ops[opIdx] || "+";
      acc = applyBin(acc, operands[i], op);
      if (acc === "div/0" || acc === "dim-err") return { value: formatVal(acc), warning: mismatchWarning };
    }
    return { value: formatVal(acc), warning: mismatchWarning };
  },

  evaluateCppFunctionResult(node, sig, argEntries) {
    // Tenta avaliar expressões simples de retorno com os valores conectados (ex: return a + b;)
    const cleanBody = String(node.text || "")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ");
    const braceStart = cleanBody.indexOf("{");
    const braceEnd = cleanBody.lastIndexOf("}");
    const body = (braceStart >= 0 && braceEnd > braceStart)
      ? cleanBody.slice(braceStart + 1, braceEnd).trim()
      : "";

    const retM = body.match(/return\s+([^;]+);/);
    const env = {};
    let allNumericOrBool = true;
    sig.inputs.forEach((p, idx) => {
      const val = argEntries[idx]?.value ?? "?";
      const parsed = this.parseCppLiteralValue(val);
      if (parsed.kind === "number" || parsed.kind === "bool" || parsed.kind === "string") {
        env[p.name] = parsed.js;
      } else {
        allNumericOrBool = false;
      }
    });

    if (retM && allNumericOrBool && Object.keys(env).length === sig.inputs.length) {
      const expr = retM[1].trim();
      // Avaliação segura restrita a identificadores, literais e operadores aritméticos/lógicos simples
      if (/^[A-Za-z0-9_+\-*/%().<>=!&|?\s:"]+$/.test(expr) && !/\b(while|for|function|eval|window|document|this)\b/.test(expr)) {
        try {
          const names = Object.keys(env);
          const vals = names.map(k => env[k]);
          const fn = new Function(...names, `"use strict"; return (${expr});`);
          const res = fn(...vals);
          if (res !== undefined && res !== null && typeof res !== "function" && typeof res !== "object") {
            return String(res);
          }
        } catch (_) { }
      }
    }

    const argsStr = sig.inputs.map((p, idx) => `${p.name}=${argEntries[idx]?.value ?? "?"}`).join(", ");
    return `${sig.name}(${argsStr})`;
  },

  resolveCppIncomingValueInCtx(ctx, node, portId, fallbackIdx = 0, visited = new Set()) {
    if (!ctx || !node) return null;
    const incoming = this.findIncomingArrowInList(ctx.nodes, ctx.arrows, node.id, portId, fallbackIdx);
    if (incoming?.startBind?.nodeId) {
      return this.resolveCppPortSourceValue(incoming.startBind.nodeId, incoming.startBind.portId, visited, ctx);
    }
    if (ctx.extInputs?.size) {
      if (ctx.extInputs.has(`${node.id}:${portId}`)) {
        return ctx.extInputs.get(`${node.id}:${portId}`);
      }
      const inAnchors = this.getNodeAnchors(node).filter(a => a.kind === "in");
      const target = inAnchors.find(a => a.portId === portId) || inAnchors[fallbackIdx];
      if (target && ctx.extInputs.has(`${node.id}:${target.portId}`)) {
        return ctx.extInputs.get(`${node.id}:${target.portId}`);
      }
    }
    return null;
  },

  resolveCppPortSourceValue(nodeId, portId, visited = new Set(), evalCtx = null) {
    const ctx = evalCtx || {
      nodes: this.board?.nodes || [],
      arrows: this.board?.arrows || [],
      extInputs: null
    };
    const visitKey = `${nodeId}:${portId || ""}`;
    const targetLoopNode = (ctx.nodes || []).find(n => n.id === nodeId);
    if (targetLoopNode && (targetLoopNode.type === "cpp-for" || targetLoopNode.type === "cpp-while" || targetLoopNode.type === "cpp-do-while") && targetLoopNode.loopBodyMode === "blocks" && (portId === "out_iter" || portId === "out_body_acc") && ctx.loopRuntime?.[nodeId]) {
      return this.evaluateCppLoopBlocksValue(ctx, targetLoopNode, portId, visited);
    }
    if (visited.has(visitKey)) return { label: "ciclo", type: "", value: "∞" };
    const nextVisited = new Set(visited);
    nextVisited.add(visitKey);

    const node = (ctx.nodes || []).find(n => n.id === nodeId);
    if (!node) return null;

    if (node.type === "cpp-group" || (node.type === "custom-shape" && Array.isArray(node.innerNodes) && node.innerNodes.length > 0)) {
      const { exposedInputs, exposedOutputs } = this.computeCppGroupPorts(node);
      let expOut = null;
      const subExt = new Map();
      if (node.type === "custom-shape") {
        const cPorts = Array.isArray(node.customPorts) ? node.customPorts : [];
        const outPort = (portId ? cPorts.find(p => p.portId === portId && (p.kind === "out" || p.kind === "inout")) : null)
          || cPorts.find(p => p.kind === "out" || p.kind === "inout");
        expOut = (outPort?.boundOutPortId ? exposedOutputs.find(o => o.portId === outPort.boundOutPortId) : null) || exposedOutputs[0];
        if (!expOut) return null;
        cPorts.forEach((p, idx) => {
          if (p.kind !== "in" && p.kind !== "inout" && p.kind !== "config") return;
          const ei = p.boundInPortId ? exposedInputs.find(item => item.portId === p.boundInPortId) : exposedInputs[idx];
          if (!ei) return;
          if (p.kind === "config") {
            const inf = this.inferCustomShapeConfigLiteral(p.value ?? p.defaultValue ?? "0");
            subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
              label: p.label || p.portId,
              type: inf.cppType,
              value: inf.previewValue
            });
            return;
          }
          const val = this.resolveCppIncomingValueInCtx(ctx, node, p.portId, idx, nextVisited);
          if (val) subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, val);
        });
      } else {
        expOut = (portId ? exposedOutputs.find(o => o.portId === portId) : null) || exposedOutputs[0];
        if (!expOut) return null;
        exposedInputs.forEach((ei, idx) => {
          const val = this.resolveCppIncomingValueInCtx(ctx, node, ei.portId, idx, nextVisited);
          if (val) subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, val);
        });
      }
      const innerCtx = {
        nodes: Array.isArray(node.innerNodes) ? node.innerNodes : [],
        arrows: Array.isArray(node.innerArrows) ? node.innerArrows : [],
        extInputs: subExt
      };
      const res = this.resolveCppPortSourceValue(expOut.innerNodeId, expOut.innerPortId, nextVisited, innerCtx);
      return res ? { ...res, label: expOut.label || res.label } : null;
    }

    if (node.type === "cpp-input") {
      const vars = this.parseCppInputVariables(node.text || "");
      const v = (portId ? vars.find(item => item.id === portId) : null) || vars[0];
      if (!v) return null;
      return { label: v.name, type: v.type, value: v.value };
    }

    if (node.type === "cpp-matrix") {
      const mat = this.getCppMatrixData(node);
      const repr = `[${mat.values.map(r => `[${r.map(x => String(x).trim() || "0").join(", ")}]`).join(", ")}]`;
      return { label: `M(${mat.rows}×${mat.cols})`, type: `vector<vector<${mat.elemType}>>`, value: repr };
    }

    if (node.type === "cpp-func") {
      const sig = this.parseCppFunctionSignature(node.text || "");
      if (!sig.valid || !sig.outputs.length) return null;
      const argEntries = sig.inputs.map((p, idx) => {
        const resolved = this.resolveCppIncomingValueInCtx(ctx, node, p.id, idx, nextVisited);
        return { name: p.name, value: resolved ? resolved.value : "?" };
      });
      const outVal = this.evaluateCppFunctionResult(node, sig, argEntries);
      return { label: `${sig.name}()`, type: sig.returnType, value: outVal };
    }

    if (node.type === "cpp-op") {
      const cfg = this.getCppOpConfig(node);
      let oIdx = portId ? parseInt(String(portId).replace(/^out_/, ""), 10) : 0;
      if (Number.isNaN(oIdx) || oIdx < 0 || oIdx >= cfg.outputs) oIdx = 0;
      const expr = cfg.exprs[oIdx] || "+";
      const rawVals = [];
      for (let i = 0; i < cfg.inputs; i++) {
        const resolved = this.resolveCppIncomingValueInCtx(ctx, node, `in_${i}`, i, nextVisited);
        rawVals.push(resolved ? resolved.value : "?");
      }
      const calc = this.evaluateCppOpValue(expr, rawVals);
      return {
        label: `op(${expr})`,
        type: "calc",
        value: calc ? String(calc.value) : "?",
        warning: calc?.warning || ""
      };
    }

    if (node.type === "cpp-if") {
      const cfg = this.getCppIfConfig(node);
      const hasCustomBody = cfg.bodies.some(b => String(b || "").trim()) || (cfg.mode !== "if" && String(cfg.elseBody || "").trim());
      if (hasCustomBody) {
        return {
          label: cfg.mode === "if-else-if" ? "if/else if" : (cfg.mode === "if-else" ? "if/else" : "if"),
          type: "código",
          value: "▶"
        };
      }
      const varEntries = cfg.vars.map((vName, idx) => {
        const resolved = this.resolveCppIncomingValueInCtx(ctx, node, `in_${idx}`, idx, nextVisited);
        return resolved ? resolved.value : "?";
      });
      const res = this.evaluateCppIfValue(node, varEntries);
      return {
        label: cfg.mode === "if-else-if" ? "if/else if" : (cfg.mode === "if-else" ? "if/else" : "if"),
        type: "bool",
        value: res === null ? "?" : String(res)
      };
    }

    if (node.type === "cpp-switch") {
      const cfg = this.getCppSwitchConfig(node);
      const hasCustomBody = cfg.cases.some(c => String(c.body || "").trim()) || (cfg.hasDefault && String(cfg.defaultBody || "").trim());
      if (hasCustomBody) {
        return { label: "switch", type: "código", value: "▶" };
      }
      const varEntries = cfg.vars.map((vName, idx) => {
        const resolved = this.resolveCppIncomingValueInCtx(ctx, node, `in_${idx}`, idx, nextVisited);
        return resolved ? resolved.value : "?";
      });
      const res = this.evaluateCppSwitchValue(node, varEntries);
      return { label: "switch", type: "bool", value: res === null ? "?" : String(res) };
    }

    if (node.type === "cpp-loop-iter") {
      const activeRt = ctx?.activeLoopId ? ctx.loopRuntime?.[ctx.activeLoopId] : Object.values(ctx?.loopRuntime || {})[0];
      if (activeRt) {
        if (portId === "out_1") return { label: "acc", type: activeRt.accumType || "auto", value: this._formatAccumJsValue(activeRt.acc, activeRt.accumType) };
        return { label: "iter", type: "int", value: String(activeRt.iter) };
      }
      return { label: "iter", type: "int", value: "0" };
    }

    if (node.type === "cpp-for" || node.type === "cpp-while" || node.type === "cpp-do-while") {
      if (node.loopBodyMode === "blocks") {
        return this.evaluateCppLoopBlocksValue(ctx, node, portId, nextVisited);
      }
      const isFor = node.type === "cpp-for";
      const isDoWhile = node.type === "cpp-do-while";
      const cfg = isFor ? this.getCppForConfig(node) : this.getCppWhileConfig(node);
      const lbl = isFor ? "for" : (isDoWhile ? "do/while" : "while");
      if (String(cfg.body || "").trim()) {
        return { label: lbl, type: "código", value: "▶" };
      }
      const varEntries = cfg.vars.map((vName, idx) => {
        const resolved = this.resolveCppIncomingValueInCtx(ctx, node, `in_${idx}`, idx, nextVisited);
        return resolved ? resolved.value : "?";
      });
      const res = isFor ? this.evaluateCppForValue(node, varEntries) : this.evaluateCppWhileValue(node, varEntries);
      return {
        label: lbl,
        type: isFor ? "int" : "bool",
        value: res === null ? "?" : String(res)
      };
    }

    if (node.type === "cpp-random") {
      const cfg = this.getCppRandomConfig(node);
      return {
        label: `rand(${cfg.min}..${cfg.max})`,
        type: cfg.cppType,
        value: this.evaluateCppRandomPreview(node)
      };
    }

    if (node.type === "cpp-cast") {
      const cfg = this.getCppCastConfig(node);
      const resolved = this.resolveCppIncomingValueInCtx(ctx, node, "in_0", 0, nextVisited);
      if (!resolved) return { label: `(${cfg.targetType})`, type: cfg.targetType, value: "?" };
      const val = this.evaluateCppCastValue(resolved.value, cfg.targetType);
      return {
        label: `(${cfg.targetType})`,
        type: cfg.targetType,
        value: val === null ? "?" : val
      };
    }

    if (node.type === "cpp-delay") {
      const cfg = this.getCppDelayConfig(node);
      const unitLbl = cfg.unit === "us" ? "µs" : cfg.unit;
      const resolved = this.resolveCppIncomingValueInCtx(ctx, node, "in_0", 0, nextVisited);
      if (!resolved) return { label: `atraso(${cfg.val}${unitLbl})`, type: "auto", value: "?" };
      return {
        label: `${resolved.label} ⏱${cfg.val}${unitLbl}`,
        type: resolved.type,
        value: resolved.value
      };
    }

    if (node.type === "cpp-csv") {
      const cfg = this.getCppCsvConfig(node);
      const csvText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
      const parsed = this.parseCppCsvData(csvText, cfg);
      if (portId === "out_matrix") {
        const matStr = `[${parsed.matrix.map(r => `[${r.join(", ")}]`).join(", ")}]`;
        return {
          label: `${cfg.fileName}.matriz`,
          type: "vector<vector<double>>",
          value: matStr
        };
      }
      const mCol = String(portId || "").match(/^out_(\d+)$/);
      const colIdx = mCol ? parseInt(mCol[1], 10) : 0;
      const col = parsed.columns[colIdx];
      if (!col) return null;
      const valStr = col.type === "vector<string>"
        ? `[${col.values.map(v => JSON.stringify(v)).join(", ")}]`
        : `[${col.values.join(", ")}]`;
      return {
        label: col.name,
        type: col.type,
        value: valStr
      };
    }

    if (node.type === "cpp-string") {
      const cfg = this.getCppStringConfig(node);
      const r0 = this.resolveCppIncomingValueInCtx(ctx, node, "in_0", 0, nextVisited);
      const r1 = cfg.isTwoIn ? this.resolveCppIncomingValueInCtx(ctx, node, "in_1", 1, nextVisited) : null;
      const evalStr = this.evaluateCppStringValue(node, r0 ? r0.value : "?", r1 ? r1.value : "?");
      return {
        label: `str.${cfg.op}`,
        type: evalStr ? evalStr.type : "string",
        value: evalStr ? evalStr.value : "?"
      };
    }

    if (node.type === "cpp-vector") {
      return this.evaluateCppVectorPort(ctx, node, portId, nextVisited);
    }

    if (node.type === "cpp-math") {
      return this.evaluateCppMathPort(ctx, node, nextVisited);
    }

    if (node.type === "cpp-ternary") {
      return this.evaluateCppTernaryPort(ctx, node, nextVisited);
    }

    if (node.type === "cpp-map") {
      return this.evaluateCppMapPort(ctx, node, portId, nextVisited);
    }

    if (node.type === "cpp-set") {
      return this.evaluateCppSetPort(ctx, node, portId, nextVisited);
    }

    if (node.type === "cpp-adapter") {
      return this.evaluateCppAdapterPort(ctx, node, portId, nextVisited);
    }

    return null;
  },

  evaluateCppPlotNode(nodeId) {
    if (!this.board) return { items: [] };
    const node = this.board.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (node?.cppFlowRun) {
      return { ...node.cppFlowRun, executed: true };
    }
    const cfg = this.getCppPlotConfig(node);
    if (cfg.useCustomX) {
      const in0 = this.findIncomingArrowToNodePort(nodeId, "in_0", 0);
      const in1 = this.findIncomingArrowToNodePort(nodeId, "in_1", 1);
      const yVal = in0 ? this.resolveCppPortSourceValue(in0.startBind.nodeId, in0.startBind.portId) : null;
      const xVal = in1 ? this.resolveCppPortSourceValue(in1.startBind.nodeId, in1.startBind.portId) : null;
      const items = [yVal, xVal].filter(Boolean);
      const warnings = [...new Set(items.map(i => i.warning).filter(Boolean))];
      return { items, yVal, xVal, warnings };
    }
    const incomingArrows = this.board.arrows.filter(a => a.endBind?.nodeId === nodeId && a.startBind?.nodeId);
    const items = [];
    for (const arr of incomingArrows) {
      const val = this.resolveCppPortSourceValue(arr.startBind.nodeId, arr.startBind.portId);
      if (val) items.push(val);
    }
    const warnings = [...new Set(items.map(i => i.warning).filter(Boolean))];
    return { items, warnings };
  },

  evaluateCppOutputNode(nodeId) {
    if (!this.board) return { items: [] };
    this.normalizeAllCppArrows?.();
    const node = this.board.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
    if (node?.cppFlowRun) {
      return { ...node.cppFlowRun, executed: true };
    }
    const incomingArrows = this.board.arrows.filter(a => a.endBind?.nodeId === nodeId && a.startBind?.nodeId);
    const items = [];
    for (const arr of incomingArrows) {
      const val = this.resolveCppPortSourceValue(arr.startBind.nodeId, arr.startBind.portId);
      if (val) items.push(val);
    }
    const warnings = [...new Set(items.map(i => i.warning).filter(Boolean))];
    return { items, warnings };
  },

  refreshCppFlowOutputs(clearRun = false) {
    if (!this.board?.nodes) return;
    this.board.nodes.filter(n => n.type === "cpp-vector").forEach(n => {
      const pv = document.querySelector(`[data-cpp-vec-preview="${n.id}"]`);
      if (pv) pv.innerHTML = this.buildCppVectorPreviewHTML(n);
    });
    this.board.nodes.filter(n => n.type === "cpp-math").forEach(n => {
      const pv = document.querySelector(`[data-cpp-math-preview="${n.id}"]`);
      if (pv) pv.innerHTML = this.buildCppMathPreviewHTML(n);
    });
    this.board.nodes.filter(n => n.type === "cpp-map").forEach(n => {
      const pv = document.querySelector(`[data-cpp-map-preview="${n.id}"]`);
      if (pv) pv.innerHTML = this.buildCppMapPreviewHTML(n);
    });
    this.board.nodes.filter(n => n.type === "cpp-set").forEach(n => {
      const pv = document.querySelector(`[data-cpp-set-preview="${n.id}"]`);
      if (pv) pv.innerHTML = this.buildCppSetPreviewHTML(n);
    });
    this.board.nodes.filter(n => n.type === "cpp-adapter").forEach(n => {
      const pv = document.querySelector(`[data-cpp-adapter-preview="${n.id}"]`);
      if (pv) pv.innerHTML = this.buildCppAdapterPreviewHTML(n);
    });
    this.board.nodes.filter(n => n.type === "cpp-output").forEach(n => {
      if (clearRun && n.cppFlowRun) delete n.cppFlowRun;
      const evalRes = this.evaluateCppOutputNode(n.id);
      const pv = document.querySelector(`[data-cpp-out-preview="${n.id}"]`);
      if (pv) {
        const prevTop = pv.scrollTop;
        pv.innerHTML = this.buildCppOutputPreviewHTML(evalRes, n.cppOutLineNumbers !== false, n.cppOutTimestamps === true);
        pv.scrollTop = n.cppOutAutoScroll !== false ? pv.scrollHeight : prevTop;
      }
      const timingEl = document.querySelector(`[data-cpp-out-timing="${n.id}"]`);
      if (timingEl) {
        const tText = evalRes.executed
          ? this.formatCppTimings(evalRes.compileMs, evalRes.runMs, evalRes.calcMs)
          : "";
        timingEl.textContent = tText;
        timingEl.classList.toggle("hidden", !tText);
      }
    });
    this.board.nodes.filter(n => n.type === "cpp-plot").forEach(n => {
      if (clearRun && n.cppFlowRun) delete n.cppFlowRun;
      const evalRes = this.evaluateCppPlotNode(n.id);
      const pb = document.querySelector(`[data-cpp-plot-body="${n.id}"]`);
      if (pb) pb.innerHTML = this.buildCppPlotSVGHTML(n, evalRes);
      if (this._cppPlotFsState?.nodeId === n.id) {
        this.renderCppPlotFullscreenSVG?.(n.id);
      }
    });
    this.renderCppFloatingOutputWindows();
  },

  buildCppFlowProgram(outputNodes) {
    this.normalizeAllCppArrows?.();
    const inputNodes = new Map();
    const matrixNodes = new Map();
    const csvNodes = new Map();
    const funcNodes = new Map();
    const visiting = new Set();
    const funcOrder = [];

    const rootCtx = {
      nodes: this.board?.nodes || [],
      arrows: this.board?.arrows || [],
      extInputs: null,
      scope: ""
    };

    const scopeKey = (ctx, id) => `${ctx?.scope || ""}${id}`;

    const ensureCsv = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (csvNodes.has(key)) return csvNodes.get(key);
      const cfg = this.getCppCsvConfig(node);
      const csvText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
      const parsed = this.parseCppCsvData(csvText, cfg);
      const idx = csvNodes.size;
      const entry = { node, cfg, parsed, file: this.getSafeCppCsvFilename(node), varName: `__pd_csv_${idx}` };
      csvNodes.set(key, entry);
      return entry;
    };

    const ensureMatrix = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (matrixNodes.has(key)) return matrixNodes.get(key);
      const mat = this.getCppMatrixData(node);
      const idx = matrixNodes.size;
      const entry = { node, mat, varName: `__pd_mat_${idx}` };
      matrixNodes.set(key, entry);
      return entry;
    };

    const ensureInput = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (inputNodes.has(key)) return inputNodes.get(key);
      const vars = this.parseCppInputVariables(node.text || "");
      const idx = inputNodes.size;
      const entry = { node, vars, varName: `__pd_in_${idx}` };
      inputNodes.set(key, entry);
      return entry;
    };

    const resolveIncomingExpr = (ctx, targetNode, portId, fallbackIdx = 0) => {
      const incoming = this.findIncomingArrowInList(ctx.nodes, ctx.arrows, targetNode.id, portId, fallbackIdx);
      if (incoming?.startBind?.nodeId) {
        const upNode = (ctx.nodes || []).find(n => n.id === incoming.startBind.nodeId) || null;
        return {
          resolved: resolveSourceExpr(incoming.startBind.nodeId, incoming.startBind.portId, ctx),
          startNode: upNode
        };
      }
      if (ctx.extInputs?.size) {
        let ext = ctx.extInputs.get(`${targetNode.id}:${portId}`);
        if (!ext) {
          const inAnchors = this.getNodeAnchors(targetNode).filter(a => a.kind === "in");
          const target = inAnchors.find(a => a.portId === portId) || inAnchors[fallbackIdx];
          if (target) ext = ctx.extInputs.get(`${targetNode.id}:${target.portId}`);
        }
        if (ext) return ext.resolve();
      }
      return null;
    };

    const ensureFunc = (node, ctx) => {
      const key = scopeKey(ctx, node.id);
      if (funcNodes.has(key)) return funcNodes.get(key);
      if (visiting.has(key)) {
        throw new Error(`Ciclo detectado na função "${node.id}".`);
      }
      visiting.add(key);
      const sig = this.parseCppFunctionSignature(node.text || "");
      if (!sig.valid) {
        throw new Error(`Assinatura inválida em um bloco Função C/C++:\n${(node.text || "").split("\n")[0] || "(vazio)"}`);
      }
      const argExprs = sig.inputs.map((p, idx) => {
        const inc = resolveIncomingExpr(ctx, node, p.id, idx);
        if (!inc) {
          throw new Error(`Parâmetro "${p.name}" da função "${sig.name}" está desconectado.`);
        }
        return inc.resolved;
      });
      visiting.delete(key);
      const idx = funcNodes.size;
      const entry = { node, sig, argExprs, varName: `__pd_fn_${idx}` };
      funcNodes.set(key, entry);
      funcOrder.push(entry);
      return entry;
    };

    const resolveSourceExpr = (nodeId, portId, ctx = rootCtx) => {
      const srcNode = (ctx.nodes || []).find(n => n.id === nodeId);
      if (!srcNode) throw new Error("Nó de origem não encontrado.");
      if (srcNode.type === "cpp-group" || (srcNode.type === "custom-shape" && Array.isArray(srcNode.innerNodes) && srcNode.innerNodes.length > 0)) {
        const { exposedInputs, exposedOutputs } = this.computeCppGroupPorts(srcNode);
        let expOut = null;
        const subExt = new Map();
        if (srcNode.type === "custom-shape") {
          const cPorts = Array.isArray(srcNode.customPorts) ? srcNode.customPorts : [];
          const outPort = (portId ? cPorts.find(p => p.portId === portId && (p.kind === "out" || p.kind === "inout")) : null)
            || cPorts.find(p => p.kind === "out" || p.kind === "inout");
          expOut = (outPort?.boundOutPortId ? exposedOutputs.find(o => o.portId === outPort.boundOutPortId) : null) || exposedOutputs[0];
          if (!expOut) {
            throw new Error(`Forma "${srcNode.customShapeName || "Forma"}" não possui saída de subfluxo disponível.`);
          }
          cPorts.forEach((p, idx) => {
            if (p.kind !== "in" && p.kind !== "inout" && p.kind !== "config") return;
            const ei = p.boundInPortId ? exposedInputs.find(item => item.portId === p.boundInPortId) : exposedInputs[idx];
            if (!ei) return;
            if (p.kind === "config") {
              const inf = this.inferCustomShapeConfigLiteral(p.value ?? p.defaultValue ?? "0");
              subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
                resolve: () => ({
                  resolved: {
                    expr: inf.cppExpr,
                    label: p.label || p.portId,
                    type: inf.cppType
                  },
                  startNode: null
                })
              });
              return;
            }
            let cached = null;
            let resolvedOnce = false;
            subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
              resolve: () => {
                if (!resolvedOnce) {
                  resolvedOnce = true;
                  cached = resolveIncomingExpr(ctx, srcNode, p.portId, idx);
                }
                return cached;
              }
            });
          });
        } else {
          expOut = (portId ? exposedOutputs.find(o => o.portId === portId) : null) || exposedOutputs[0];
          if (!expOut) {
            throw new Error(`Subfluxo "${srcNode.groupName || "Subfluxo"}" não possui porta de saída disponível.`);
          }
          exposedInputs.forEach((ei, idx) => {
            let cached = null;
            let resolvedOnce = false;
            subExt.set(`${ei.innerNodeId}:${ei.innerPortId}`, {
              resolve: () => {
                if (!resolvedOnce) {
                  resolvedOnce = true;
                  cached = resolveIncomingExpr(ctx, srcNode, ei.portId, idx);
                }
                return cached;
              }
            });
          });
        }
        const innerCtx = {
          nodes: Array.isArray(srcNode.innerNodes) ? srcNode.innerNodes : [],
          arrows: Array.isArray(srcNode.innerArrows) ? srcNode.innerArrows : [],
          extInputs: subExt,
          scope: `${ctx.scope || ""}${srcNode.id}_`
        };
        const outRes = resolveSourceExpr(expOut.innerNodeId, expOut.innerPortId, innerCtx);
        return { ...outRes, label: expOut.label || outRes.label };
      }
      if (srcNode.type === "cpp-input") {
        const entry = ensureInput(srcNode, ctx);
        if (!entry.vars.length) {
          throw new Error("Bloco de Entrada C/C++ não possui variáveis válidas.");
        }
        let vIdx = portId ? entry.vars.findIndex(v => v.id === portId) : 0;
        if (vIdx < 0) vIdx = 0;
        const v = entry.vars[vIdx];
        return {
          expr: `std::get<${vIdx}>(${entry.varName})`,
          label: v.name,
          type: v.type
        };
      }
      if (srcNode.type === "cpp-matrix") {
        const entry = ensureMatrix(srcNode, ctx);
        return {
          expr: entry.varName,
          label: `M(${entry.mat.rows}×${entry.mat.cols})`,
          type: `vector<vector<${entry.mat.elemType}>>`
        };
      }
      if (srcNode.type === "cpp-func") {
        const entry = ensureFunc(srcNode, ctx);
        if (!entry.sig.outputs.length) {
          throw new Error(`A função "${entry.sig.name}" retorna void e não emite valor de saída.`);
        }
        let oIdx = portId ? entry.sig.outputs.findIndex(o => o.id === portId) : 0;
        if (oIdx < 0) oIdx = 0;
        const outInfo = entry.sig.outputs[oIdx];
        const expr = entry.sig.outputs.length > 1
          ? `std::get<${oIdx}>(${entry.varName})`
          : entry.varName;
        return {
          expr,
          label: `${entry.sig.name}()`,
          type: outInfo.type
        };
      }
      if (srcNode.type === "cpp-op") {
        const cfg = this.getCppOpConfig(srcNode);
        let oIdx = portId ? parseInt(String(portId).replace(/^out_/, ""), 10) : 0;
        if (Number.isNaN(oIdx) || oIdx < 0 || oIdx >= cfg.outputs) oIdx = 0;
        const opExpr = cfg.exprs[oIdx] || "+";
        const argExprs = [];
        for (let i = 0; i < cfg.inputs; i++) {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${i}`, i);
          if (!inc) {
            throw new Error(`Entrada ${i + 1} do bloco Operação está desconectada.`);
          }
          argExprs.push(inc.resolved.expr);
        }
        const lambdaParams = argExprs.map((_, i) => `auto _a${i}`).join(", ");
        const lambdaArgs = argExprs.map((_, i) => `_a${i}`);
        const fusedBody = this.buildCppOpExpression(opExpr, lambdaArgs, true);
        const divIndices = this.getCppOpDivisorIndices(opExpr, argExprs.length);
        const checkBody = divIndices.map(idx => `pd_check_nonzero(_a${idx}, _n);`).join(" ");
        const checkParams = divIndices.length
          ? `size_t _n, ${argExprs.map((_, i) => `const auto& _a${i}`).join(", ")}`
          : `size_t, const auto&...`;
        return {
          expr: `pd_eval_op([](${checkParams}) { ${checkBody} }, [](${lambdaParams}) { return ${fusedBody}; }, ${argExprs.join(", ")})`,
          label: `op(${opExpr})`,
          type: "auto"
        };
      }
      if (srcNode.type === "cpp-if") {
        const cfg = this.getCppIfConfig(srcNode);
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco Condicional IF está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const hasCustomBody = cfg.bodies.some(b => String(b || "").trim()) || (cfg.mode !== "if" && String(cfg.elseBody || "").trim());
        const lbl = cfg.mode === "if-else-if" ? "if/else if" : (cfg.mode === "if-else" ? "if/else" : "if");
        if (!hasCustomBody) {
          const branches = cfg.conditions.map((c, idx) => {
            const cond = String(c || "").trim() || "false";
            return `${idx === 0 ? "if" : "else if"} (${cond}) return true;`;
          }).join(" ");
          return {
            expr: `([](${params}) -> bool { ${branches} return false; })(${argExprs.join(", ")})`,
            label: lbl,
            type: "bool"
          };
        }
        const branches = cfg.conditions.map((c, idx) => {
          const cond = String(c || "").trim() || "false";
          const body = String(cfg.bodies[idx] || "").trim();
          return { cond, body, isElseIf: idx > 0 };
        });
        const elseCode = cfg.mode !== "if" ? String(cfg.elseBody || "").trim() : "";
        const allBodies = [...branches.map(b => b.body), ...(cfg.mode !== "if" ? [elseCode] : [])];
        const hasAnyReturn = allBodies.some(b => /\breturn\b/.test(b));
        const hasAnyNoReturn = allBodies.some(b => !/\breturn\b/.test(b)) || (cfg.mode === "if" && hasAnyReturn);
        const mixedReturn = hasAnyReturn && hasAnyNoReturn;
        if (mixedReturn) {
          const wrapCbBody = (b) => b.replace(/\breturn\s+([^;]+);/g, "{ __pd_ret($1); return; }");
          const branchesStr = branches.map(b => `${b.isElseIf ? "else if" : "if"} (${b.cond}) { ${wrapCbBody(b.body)} }`).join(" ");
          const elseBranch = cfg.mode !== "if" ? ` else { ${wrapCbBody(elseCode)} }` : "";
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { ${branchesStr}${elseBranch} })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: lbl,
            type: "auto",
            isCallbackIf: true
          };
        }
        const branchesStr = branches.map(b => `${b.isElseIf ? "else if" : "if"} (${b.cond}) { ${b.body} }`).join(" ");
        const elseBranch = cfg.mode !== "if" ? ` else { ${elseCode} }` : "";
        return {
          expr: `([](${params}) { ${branchesStr}${elseBranch} })(${argExprs.join(", ")})`,
          label: lbl,
          type: "auto",
          maybeVoid: true
        };
      }
      if (srcNode.type === "cpp-switch") {
        const cfg = this.getCppSwitchConfig(srcNode);
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(ctx, srcNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco Switch está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const swExpr = String(cfg.expr || "").trim() || (cfg.vars[0] || "0");
        const hasCustomBody = cfg.cases.some(c => String(c.body || "").trim()) || (cfg.hasDefault && String(cfg.defaultBody || "").trim());
        if (!hasCustomBody) {
          const casesCode = cfg.cases.map(c => `case ${String(c.value || "0").trim()}: return true;`).join(" ");
          return {
            expr: `([](${params}) -> bool { switch (${swExpr}) { ${casesCode} } return false; })(${argExprs.join(", ")})`,
            label: "switch",
            type: "bool"
          };
        }
        const defCode = cfg.hasDefault ? String(cfg.defaultBody || "").trim() : "";
        const allBodies = [...cfg.cases.map(c => String(c.body || "").trim()), ...(cfg.hasDefault ? [defCode] : [])];
        const hasAnyReturn = allBodies.some(b => /\breturn\b/.test(b));
        const hasAnyNoReturn = allBodies.some(b => !/\breturn\b/.test(b)) || (!cfg.hasDefault && hasAnyReturn);
        const mixedReturn = hasAnyReturn && hasAnyNoReturn;
        const formatCaseBody = (b) => {
          const trimmed = String(b || "").trim();
          if (mixedReturn) {
            const replaced = trimmed.replace(/\breturn\s+([^;]+);/g, "{ __pd_ret($1); return; }");
            return /\b(return|break)\b/.test(replaced) ? replaced : `${replaced}${replaced ? " " : ""}break;`;
          }
          return /\b(return|break)\b/.test(trimmed) ? trimmed : `${trimmed}${trimmed ? " " : ""}break;`;
        };
        const casesStr = cfg.cases.map(c => `case ${String(c.value || "0").trim()}: { ${formatCaseBody(c.body)} }`).join(" ");
        const defStr = cfg.hasDefault ? ` default: { ${formatCaseBody(defCode)} }` : "";
        if (mixedReturn) {
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { switch (${swExpr}) { ${casesStr}${defStr} } })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: "switch",
            type: "auto",
            isCallbackIf: true
          };
        }
        return {
          expr: `([](${params}) { switch (${swExpr}) { ${casesStr}${defStr} } })(${argExprs.join(", ")})`,
          label: "switch",
          type: "auto",
          maybeVoid: true
        };
      }
      const buildLoopResolved = (loopNode, perIterDelayUs = 0, loopCtx = ctx, loopPortId = portId) => {
        if (loopNode.loopBodyMode === "blocks") {
          return this.buildCppLoopBlocksExpr(loopCtx, loopNode, loopPortId, perIterDelayUs, resolveSourceExpr, resolveIncomingExpr);
        }
        const isFor = loopNode.type === "cpp-for";
        const isDoWhile = loopNode.type === "cpp-do-while";
        const cfg = isFor ? this.getCppForConfig(loopNode) : this.getCppWhileConfig(loopNode);
        const lbl = isFor ? "for" : (isDoWhile ? "do/while" : "while");
        const argExprs = cfg.vars.map((vName, idx) => {
          const inc = resolveIncomingExpr(loopCtx, loopNode, `in_${idx}`, idx);
          if (!inc) {
            throw new Error(`Variável "${vName}" do bloco ${lbl.toUpperCase()} está desconectada.`);
          }
          return inc.resolved.expr;
        });
        const params = cfg.vars.map(v => `auto ${v}`).join(", ");
        const body = String(cfg.body || "").trim();
        const sleepStmt = perIterDelayUs > 0 ? `pd_sleep_us(${perIterDelayUs}LL);` : "";
        if (!body) {
          if (isFor) {
            const condExpr = cfg.cond.trim() ? `(${cfg.cond}) && __pd_cnt < 1000000` : `__pd_cnt < 1000000`;
            return {
              expr: `([](${params}) -> int { int __pd_cnt = 0; for (${cfg.init}; ${condExpr}; ${cfg.step}) { ++__pd_cnt; ${sleepStmt} } return __pd_cnt; })(${argExprs.join(", ")})`,
              label: lbl,
              type: "int"
            };
          }
          if (perIterDelayUs > 0) {
            return {
              expr: `([](${params}) -> bool { bool __pd_ok = static_cast<bool>(${cfg.cond.trim() || "false"}); ${sleepStmt} return __pd_ok; })(${argExprs.join(", ")})`,
              label: lbl,
              type: "bool"
            };
          }
          return {
            expr: `([](${params}) -> bool { return static_cast<bool>(${cfg.cond.trim() || "false"}); })(${argExprs.join(", ")})`,
            label: lbl,
            type: "bool"
          };
        }
        const buildLoopStmt = (inner) => isFor
          ? `for (${cfg.init}; ${cfg.cond}; ${cfg.step}) {\n${inner}\n}`
          : (isDoWhile
            ? `do {\n${inner}\n} while (${cfg.cond.trim() || "false"});`
            : `while (${cfg.cond.trim() || "false"}) {\n${inner}\n}`);
        if (/\breturn\b/.test(body)) {
          const retRepl = perIterDelayUs > 0
            ? `{ ${sleepStmt} __pd_ret($1); return; }`
            : `{ __pd_ret($1); return; }`;
          const wrappedBody = body.replace(/\breturn\s+([^;]+);/g, retRepl);
          const iterBody = sleepStmt ? `${wrappedBody} ${sleepStmt}` : wrappedBody;
          const cbParams = ["auto&& __pd_ret", ...cfg.vars.map(v => `auto ${v}`)].join(", ");
          return {
            expr: `[&](auto&& __pd_ret) { ([](${cbParams}) { ${buildLoopStmt(iterBody)} })(__pd_ret${argExprs.length ? ", " + argExprs.join(", ") : ""}); }`,
            label: lbl,
            type: "auto",
            isCallbackIf: true
          };
        }
        const iterBody = sleepStmt ? `${body} ${sleepStmt}` : body;
        return {
          expr: `([](${params}) { ${buildLoopStmt(iterBody)} })(${argExprs.join(", ")})`,
          label: lbl,
          type: "auto",
          maybeVoid: true
        };
      };

      if (srcNode.type === "cpp-loop-iter") {
        const activeLc = ctx?.activeLoopId ? ctx.loopCompile?.[ctx.activeLoopId] : Object.values(ctx?.loopCompile || {})[0];
        if (activeLc) {
          if (portId === "out_1") return { expr: activeLc.accVarName, label: "acc", type: activeLc.accumType };
          return { expr: activeLc.iterVar, label: activeLc.iterVar, type: "int" };
        }
        return { expr: "0", label: "iter", type: "int" };
      }
      if (srcNode.type === "cpp-for" || srcNode.type === "cpp-while" || srcNode.type === "cpp-do-while") {
        return buildLoopResolved(srcNode, 0, ctx, portId);
      }
      if (srcNode.type === "cpp-delay") {
        const cfg = this.getCppDelayConfig(srcNode);
        const incoming = this.findIncomingArrowInList(ctx.nodes, ctx.arrows, srcNode.id, "in_0", 0);
        const upNode = incoming?.startBind?.nodeId ? (ctx.nodes || []).find(n => n.id === incoming.startBind.nodeId) : null;
        if (upNode && (upNode.type === "cpp-for" || upNode.type === "cpp-while" || upNode.type === "cpp-do-while")) {
          const loopRes = buildLoopResolved(upNode, cfg.us, ctx, incoming.startBind?.portId);
          return {
            ...loopRes,
            label: `${loopRes.label} ⏱${cfg.val}${cfg.unit === "us" ? "µs" : cfg.unit}`
          };
        }
        const inc = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc) {
          throw new Error(`Entrada do bloco Atraso (Delay) está desconectada.`);
        }
        const inResolved = inc.resolved;
        const unitLbl = cfg.unit === "us" ? "µs" : cfg.unit;
        if (inResolved.isStreamCb) {
          return {
            expr: `[&](auto&& __pd_ret) { ${inResolved.expr}([&](const auto& __pd_v) { __pd_ret(__pd_v); pd_sleep_us(${cfg.us}LL); }); }`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            isStreamCb: true
          };
        }
        if (inResolved.isCallbackIf) {
          return {
            expr: `[&](auto&& __pd_ret) { ${inResolved.expr}([&](const auto& __pd_v) { pd_sleep_us(${cfg.us}LL); __pd_ret(__pd_v); }); }`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            isCallbackIf: true
          };
        }
        if (inResolved.maybeVoid) {
          return {
            expr: `pd_delay(${cfg.us}LL, [&]() { return (${inResolved.expr}); })`,
            label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
            type: inResolved.type,
            maybeVoid: true
          };
        }
        return {
          expr: `pd_delay(${cfg.us}LL, [&]() { return (${inResolved.expr}); })`,
          label: `${inResolved.label} ⏱${cfg.val}${unitLbl}`,
          type: inResolved.type
        };
      }
      if (srcNode.type === "cpp-csv") {
        const csvEntry = ensureCsv(srcNode, ctx);
        if (portId === "out_matrix") {
          return { expr: `${csvEntry.varName}_mat`, label: `${csvEntry.cfg.fileName}.matriz`, type: "vector<vector<double>>" };
        }
        const mCol = String(portId || "").match(/^out_(\d+)$/);
        const colIdx = mCol ? parseInt(mCol[1], 10) : 0;
        const col = csvEntry.parsed.columns[colIdx];
        if (!col) {
          throw new Error(`Coluna #${colIdx + 1} do bloco CSV "${csvEntry.cfg.fileName}" não existe.`);
        }
        csvEntry.usedCols = csvEntry.usedCols || new Map();
        csvEntry.usedCols.set(colIdx, col);
        return {
          expr: `${csvEntry.varName}_c${colIdx}`,
          label: col.name,
          type: col.type
        };
      }

      if (srcNode.type === "cpp-string") {
        const cfg = this.getCppStringConfig(srcNode);
        const inc0 = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc0) {
          throw new Error(`Entrada do bloco String / Texto está desconectada.`);
        }
        const s0Expr = `pd_cast<std::string>(${inc0.resolved.expr})`;
        const a1Lit = this.toCppStringLiteral(cfg.arg1);
        const a2Lit = this.toCppStringLiteral(cfg.arg2);
        if (cfg.op === "concat") {
          const inc1 = resolveIncomingExpr(ctx, srcNode, "in_1", 1);
          if (!inc1) throw new Error(`Segunda entrada (B) do bloco String / Texto está desconectada.`);
          const s1Expr = `pd_cast<std::string>(${inc1.resolved.expr})`;
          return { expr: `(${s0Expr} + ${s1Expr})`, label: "str.concat", type: "string" };
        }
        if (cfg.op === "length") return { expr: `static_cast<int>(${s0Expr}.size())`, label: "str.length", type: "int" };
        if (cfg.op === "upper") return { expr: `pd_str_upper(${s0Expr})`, label: "str.upper", type: "string" };
        if (cfg.op === "lower") return { expr: `pd_str_lower(${s0Expr})`, label: "str.lower", type: "string" };
        if (cfg.op === "trim") return { expr: `pd_str_trim(${s0Expr})`, label: "str.trim", type: "string" };
        if (cfg.op === "reverse") return { expr: `pd_str_reverse(${s0Expr})`, label: "str.reverse", type: "string" };
        if (cfg.op === "substr") {
          const posVal = parseInt(cfg.arg1 || "0", 10) || 0;
          const lenTrim = String(cfg.arg2 || "").trim();
          const lenVal = lenTrim === "" ? -1 : Math.max(0, parseInt(lenTrim, 10) || 0);
          return { expr: `pd_str_substr(${s0Expr}, ${posVal}LL, ${lenVal}LL)`, label: "str.substr", type: "string" };
        }
        if (cfg.op === "find") return { expr: `pd_str_find(${s0Expr}, ${a1Lit})`, label: "str.find", type: "int" };
        if (cfg.op === "contains") return { expr: `(${s0Expr}.find(${a1Lit}) != std::string::npos)`, label: "str.contains", type: "bool" };
        if (cfg.op === "replace") return { expr: `pd_str_replace(${s0Expr}, ${a1Lit}, ${a2Lit})`, label: "str.replace", type: "string" };
        if (cfg.op === "split") return { expr: `pd_str_split(${s0Expr}, ${a1Lit})`, label: "str.split", type: "vector<string>" };
        if (cfg.op === "at") {
          const idxVal = parseInt(cfg.arg1 || "0", 10) || 0;
          return { expr: `pd_str_at(${s0Expr}, ${idxVal}LL)`, label: "str.at", type: "string" };
        }
      }
      if (srcNode.type === "cpp-vector") {
        return this.buildCppVectorPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-math") {
        return this.buildCppMathPortExpr(ctx, srcNode, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-ternary") {
        return this.buildCppTernaryPortExpr(ctx, srcNode, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-map") {
        return this.buildCppMapPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-set") {
        return this.buildCppSetPortExpr(ctx, srcNode, portId, resolveIncomingExpr);
      }
      if (srcNode.type === "cpp-random") {
        const cfg = this.getCppRandomConfig(srcNode);
        const loExpr = `static_cast<${cfg.valType}>(${String(cfg.min || "0").trim() || "0"})`;
        const hiExpr = `static_cast<${cfg.valType}>(${String(cfg.max || "100").trim() || "100"})`;
        let expr;
        if (cfg.shapeMode === "vector") {
          expr = `pd_rand_vec<${cfg.valType}>(${cfg.size}, ${loExpr}, ${hiExpr})`;
        } else if (cfg.shapeMode === "matrix") {
          expr = `pd_rand_mat<${cfg.valType}>(${cfg.rows}, ${cfg.cols}, ${loExpr}, ${hiExpr})`;
        } else {
          expr = `pd_rand_val<${cfg.valType}>(${loExpr}, ${hiExpr})`;
        }
        return {
          expr,
          label: `rand(${cfg.min}..${cfg.max})`,
          type: cfg.cppType
        };
      }
      if (srcNode.type === "cpp-cast") {
        const cfg = this.getCppCastConfig(srcNode);
        const inc = resolveIncomingExpr(ctx, srcNode, "in_0", 0);
        if (!inc) {
          throw new Error(`Entrada do bloco Conversor (Cast) está desconectada.`);
        }
        const cppTarget = cfg.targetType === "string" ? "std::string" : cfg.targetType;
        return {
          expr: `pd_cast<${cppTarget}>(${inc.resolved.expr})`,
          label: `(${cfg.targetType})`,
          type: cfg.targetType
        };
      }
      throw new Error(`Tipo de bloco não suportado na conexão: ${srcNode.type}`);
    };

    const outputPlans = outputNodes.map(outNode => {
      if (outNode.type === "cpp-csv") {
        const cfg = this.getCppCsvConfig(outNode);
        const bindings = [];
        for (let i = 0; i < cfg.exportInputCount; i++) {
          const arr = this.findIncomingArrowToNodePort(outNode.id, `in_${i}`, i);
          if (arr && arr.startBind?.nodeId) {
            const resolved = resolveSourceExpr(arr.startBind.nodeId, arr.startBind.portId);
            bindings.push({ idx: i, ...resolved });
          }
        }
        if (!bindings.length) {
          throw new Error(`O bloco CSV "${cfg.fileName}" está com entradas habilitadas mas nenhuma entrada conectada.`);
        }
        return { node: outNode, bindings, isCsvExport: true, csvCfg: cfg };
      }
      if (outNode.type === "cpp-plot") {
        const cfg = this.getCppPlotConfig(outNode);
        if (cfg.useCustomX) {
          const bindings = [];
          const in0 = this.findIncomingArrowToNodePort(outNode.id, "in_0", 0);
          if (in0 && in0.startBind?.nodeId) {
            bindings.push({ idx: 0, ...resolveSourceExpr(in0.startBind.nodeId, in0.startBind.portId) });
          }
          const in1 = this.findIncomingArrowToNodePort(outNode.id, "in_1", 1);
          if (in1 && in1.startBind?.nodeId) {
            bindings.push({ idx: 1, ...resolveSourceExpr(in1.startBind.nodeId, in1.startBind.portId) });
          }
          return { node: outNode, bindings };
        }
      }
      const incomingArrows = this.board.arrows.filter(a => a.endBind?.nodeId === outNode.id && a.startBind?.nodeId);
      const bindings = incomingArrows.map((arr, idx) => {
        const resolved = resolveSourceExpr(arr.startBind.nodeId, arr.startBind.portId);
        return { idx, ...resolved };
      });
      return { node: outNode, bindings };
    });

    const classFiles = this.getBoardCppClassFiles();
    const includes = [
      ...classFiles.includeLines,
      "#include <iostream>",
      "#include <cstdio>",
      "#include <fstream>",
      "#include <sstream>",
      "#include <vector>",
      "#include <map>",
      "#include <unordered_map>",
      "#include <set>",
      "#include <unordered_set>",
      "#include <stack>",
      "#include <queue>",
      "#include <deque>",
      "#include <functional>",
      "#include <string>",
      "#include <algorithm>",
      "#include <numeric>",
      "#include <cmath>",
      "#include <tuple>",
      "#include <utility>",
      "#include <type_traits>",
      "#include <stdexcept>",
      "#include <limits>",
      "#include <chrono>",
      "#include <thread>",
      "#include <optional>",
      "#include <random>",
      "#include <cctype>",
      "using namespace std;",
      "",
      "template <typename T> struct pd_is_vec : std::false_type {};",
      "template <typename T, typename A> struct pd_is_vec<std::vector<T, A>> : std::true_type {};",
      "template <typename T> struct pd_is_mat : std::false_type {};",
      "template <typename T, typename A1, typename A2> struct pd_is_mat<std::vector<std::vector<T, A1>, A2>> : std::true_type {};",
      "template <typename T> inline constexpr bool pd_is_mat_v = pd_is_mat<std::decay_t<T>>::value;",
      "template <typename T> inline constexpr bool pd_is_vec_v = pd_is_vec<std::decay_t<T>>::value && !pd_is_mat_v<T>;",
      "",
      "template <typename T> inline decltype(auto) pd_at(const T& v, size_t i) {",
      "  if constexpr (pd_is_vec_v<T>) return v[i];",
      "  else return v;",
      "}",
      "",
      "template <typename A, typename B>",
      "inline auto pd_div_fast(const A& a, const B& b) {",
      "  if constexpr (pd_is_mat_v<A> || pd_is_mat_v<B> || pd_is_vec_v<A> || pd_is_vec_v<B>) {",
      "    return a / b;",
      "  } else {",
      "    using C = std::common_type_t<A, B>;",
      "    using R = std::conditional_t<std::is_floating_point_v<C>, C, double>;",
      "    return static_cast<R>(a) / static_cast<R>(b);",
      "  }",
      "}",
      "",
      "template <typename A, typename B>",
      "inline auto pd_div(const A& a, const B& b) {",
      "  if constexpr (!pd_is_mat_v<A> && !pd_is_mat_v<B> && !pd_is_vec_v<A> && !pd_is_vec_v<B>) {",
      "    if (b == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  }",
      "  return pd_div_fast(a, b);",
      "}",
      "",
      "template <typename T>",
      "inline void pd_check_nonzero(const T& v, size_t n) {",
      "  if constexpr (pd_is_mat_v<T>) {",
      "    for (const auto& row : v) for (const auto& x : row) if (x == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  } else if constexpr (pd_is_vec_v<T>) {",
      "    for (size_t i = 0; i < n; ++i) {",
      "      if (v[i] == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "    }",
      "  } else {",
      "    if (v == 0) throw std::runtime_error(\"Divisao por zero.\");",
      "  }",
      "}",
      "",
      "template <typename CheckFn, typename Fn, typename... Args>",
      "auto pd_eval_op(CheckFn&& check_fn, Fn&& fn, const Args&... args) {",
      "  if constexpr ((pd_is_mat_v<Args> || ...) || !(pd_is_vec_v<Args> || ...)) {",
      "    check_fn(size_t{1}, args...);",
      "    return fn(args...);",
      "  } else {",
      "    size_t min_n = std::numeric_limits<size_t>::max();",
      "    size_t first_n = 0;",
      "    bool has_vec = false, mismatch = false;",
      "    auto check_sz = [&](const auto& v) {",
      "      if constexpr (pd_is_vec_v<decltype(v)>) {",
      "        size_t sz = v.size();",
      "        if (!has_vec) { first_n = sz; has_vec = true; }",
      "        else if (sz != first_n) mismatch = true;",
      "        if (sz < min_n) min_n = sz;",
      "      }",
      "    };",
      "    (check_sz(args), ...);",
      "    if (mismatch) {",
      "      std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (menor=\" << min_n << \"); calculado ate o menor.\\n\";",
      "    }",
      "    check_fn(min_n, args...);",
      "    using R = std::decay_t<decltype(fn(pd_at(args, size_t{0})...))>;",
      "    std::vector<R> res;",
      "    res.reserve(min_n);",
      "    for (size_t i = 0; i < min_n; ++i) res.emplace_back(fn(pd_at(args, i)...));",
      "    return res;",
      "  }",
      "}",
      "",
      "template <typename T> struct pd_is_opt : std::false_type {};",
      "template <typename T> struct pd_is_opt<std::optional<T>> : std::true_type {};",
      "",
      "inline std::mt19937& pd_rng() {",
      "  static thread_local std::mt19937 gen(std::random_device{}());",
      "  return gen;",
      "}",
      "template <typename T>",
      "inline T pd_rand_val(T lo, T hi) {",
      "  if (lo > hi) std::swap(lo, hi);",
      "  if constexpr (std::is_integral_v<T>) return std::uniform_int_distribution<T>(lo, hi)(pd_rng());",
      "  else return std::uniform_real_distribution<T>(lo, hi)(pd_rng());",
      "}",
      "template <typename T>",
      "inline std::vector<T> pd_rand_vec(size_t n, T lo, T hi) {",
      "  std::vector<T> res(n);",
      "  for (size_t i = 0; i < n; ++i) res[i] = pd_rand_val<T>(lo, hi);",
      "  return res;",
      "}",
      "template <typename T>",
      "inline std::vector<std::vector<T>> pd_rand_mat(size_t r, size_t c, T lo, T hi) {",
      "  std::vector<std::vector<T>> res(r, std::vector<T>(c));",
      "  for (size_t i = 0; i < r; ++i) for (size_t j = 0; j < c; ++j) res[i][j] = pd_rand_val<T>(lo, hi);",
      "  return res;",
      "}",
      "template <typename To, typename From>",
      "inline auto pd_cast(const From& val) {",
      "  using F = std::decay_t<From>;",
      "  if constexpr (pd_is_vec_v<F>) {",
      "    std::vector<To> res;",
      "    res.reserve(val.size());",
      "    for (const auto& item : val) res.push_back(pd_cast<To>(item));",
      "    return res;",
      "  } else if constexpr (pd_is_mat_v<F>) {",
      "    std::vector<std::vector<To>> res;",
      "    res.reserve(val.size());",
      "    for (const auto& row : val) res.push_back(pd_cast<To>(row));",
      "    return res;",
      "  } else if constexpr (std::is_same_v<To, F>) {",
      "    return val;",
      "  } else if constexpr (std::is_same_v<To, std::string>) {",
      "    if constexpr (std::is_same_v<F, bool>) return val ? std::string(\"true\") : std::string(\"false\");",
      "    else if constexpr (std::is_same_v<F, char>) return std::string(1, val);",
      "    else if constexpr (std::is_convertible_v<F, std::string>) return std::string(val);",
      "    else return std::to_string(val);",
      "  } else if constexpr (std::is_same_v<To, bool>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) {",
      "      std::string s(val);",
      "      return !(s.empty() || s == \"0\" || s == \"false\");",
      "    } else {",
      "      return static_cast<bool>(val);",
      "    }",
      "  } else if constexpr (std::is_same_v<To, int>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) return std::stoi(std::string(val));",
      "    else return static_cast<int>(val);",
      "  } else if constexpr (std::is_same_v<To, double>) {",
      "    if constexpr (std::is_same_v<F, std::string> || std::is_convertible_v<F, std::string>) return std::stod(std::string(val));",
      "    else return static_cast<double>(val);",
      "  } else {",
      "    return static_cast<To>(val);",
      "  }",
      "}",
      "inline void pd_sleep_us(long long us) {",
      "  if (us > 0) std::this_thread::sleep_for(std::chrono::microseconds(us));",
      "}",
      "template <typename Fn>",
      "inline auto pd_delay(long long us, Fn&& fn) {",
      "  if constexpr (std::is_void_v<decltype(fn())>) {",
      "    fn();",
      "    pd_sleep_us(us);",
      "  } else {",
      "    auto res = fn();",
      "    pd_sleep_us(us);",
      "    return res;",
      "  }",
      "}",
      "inline std::string pd_str_upper(std::string s) {",
      "  for (char& c : s) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));",
      "  return s;",
      "}",
      "inline std::string pd_str_lower(std::string s) {",
      "  for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));",
      "  return s;",
      "}",
      "inline std::string pd_str_trim(const std::string& s) {",
      "  size_t a = 0, b = s.size();",
      "  while (a < b && std::isspace(static_cast<unsigned char>(s[a]))) ++a;",
      "  while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;",
      "  return s.substr(a, b - a);",
      "}",
      "inline std::string pd_str_reverse(std::string s) {",
      "  std::reverse(s.begin(), s.end());",
      "  return s;",
      "}",
      "inline std::string pd_str_substr(const std::string& s, long long pos, long long len = -1) {",
      "  size_t p = pos <= 0 ? 0 : std::min(static_cast<size_t>(pos), s.size());",
      "  return len < 0 ? s.substr(p) : s.substr(p, static_cast<size_t>(len));",
      "}",
      "inline int pd_str_find(const std::string& s, const std::string& sub) {",
      "  size_t p = s.find(sub);",
      "  return p == std::string::npos ? -1 : static_cast<int>(p);",
      "}",
      "inline std::string pd_str_replace(std::string s, const std::string& from, const std::string& to) {",
      "  if (from.empty()) return s;",
      "  size_t pos = 0;",
      "  while ((pos = s.find(from, pos)) != std::string::npos) { s.replace(pos, from.size(), to); pos += to.size(); }",
      "  return s;",
      "}",
      "inline std::vector<std::string> pd_str_split(const std::string& s, const std::string& sep) {",
      "  std::vector<std::string> out;",
      "  if (sep.empty()) { for (char c : s) out.emplace_back(1, c); return out; }",
      "  size_t pos = 0, prev = 0;",
      "  while ((pos = s.find(sep, prev)) != std::string::npos) { out.push_back(s.substr(prev, pos - prev)); prev = pos + sep.size(); }",
      "  out.push_back(s.substr(prev));",
      "  return out;",
      "}",
      "inline std::string pd_str_at(const std::string& s, long long idx) {",
      "  return (idx >= 0 && static_cast<size_t>(idx) < s.size()) ? std::string(1, s[static_cast<size_t>(idx)]) : std::string();",
      "}",
      "",
      "template <typename T>",
      "std::ostream& operator<<(std::ostream& os, const std::vector<T>& v) {",
      "  os << \"[\";",
      "  for (size_t i = 0; i < v.size(); ++i) {",
      "    if (i) os << \", \";",
      "    os << v[i];",
      "  }",
      "  return os << \"]\";",
      "}",
      "template <typename K, typename V>",
      "inline void pd_stream_map_val(std::ostream& os, const K& k, const V& v) {",
      "  os << k << \": \" << v;",
      "}",
      "template <typename K, typename V, typename C, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::map<K, V, C, A>& mp) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& [k, v] : mp) { if (!first) os << \", \"; first = false; pd_stream_map_val(os, k, v); }",
      "  return os << \"}\";",
      "}",
      "template <typename K, typename V, typename H, typename Eq, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::unordered_map<K, V, H, Eq, A>& mp) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& [k, v] : mp) { if (!first) os << \", \"; first = false; pd_stream_map_val(os, k, v); }",
      "  return os << \"}\";",
      "}",
      "template <typename Set, typename Src>",
      "inline Set pd_make_set(const Src& s) {",
      "  Set r;",
      "  for (const auto& x : s) r.insert(static_cast<typename Set::value_type>(x));",
      "  return r;",
      "}",
      "template <typename T, typename C, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::set<T, C, A>& st) {",
      "  os << \"{\";",
      "  bool first = true;",
      "  for (const auto& x : st) { if (!first) os << \", \"; first = false; os << x; }",
      "  return os << \"}\";",
      "}",
      "template <typename T, typename H, typename Eq, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::unordered_set<T, H, Eq, A>& st) {",
      "  std::vector<T> v(st.begin(), st.end());",
      "  std::sort(v.begin(), v.end());",
      "  os << \"{\";",
      "  for (size_t i = 0; i < v.size(); ++i) { if (i) os << \", \"; os << v[i]; }",
      "  return os << \"}\";",
      "}",
      "template <typename T, typename A>",
      "std::ostream& operator<<(std::ostream& os, const std::deque<T, A>& dq) {",
      "  os << \"[\";",
      "  for (size_t i = 0; i < dq.size(); ++i) { if (i) os << \", \"; os << dq[i]; }",
      "  return os << \"]\";",
      "}",
      "template <typename T, typename C>",
      "std::ostream& operator<<(std::ostream& os, std::stack<T, C> st) {",
      "  std::vector<T> v;",
      "  while (!st.empty()) { v.push_back(st.top()); st.pop(); }",
      "  std::reverse(v.begin(), v.end());",
      "  return os << v;",
      "}",
      "template <typename T, typename C>",
      "std::ostream& operator<<(std::ostream& os, std::queue<T, C> q) {",
      "  std::vector<T> v;",
      "  while (!q.empty()) { v.push_back(q.front()); q.pop(); }",
      "  return os << v;",
      "}",
      "template <typename T, typename C, typename Cmp>",
      "std::ostream& operator<<(std::ostream& os, std::priority_queue<T, C, Cmp> pq) {",
      "  std::vector<T> v;",
      "  while (!pq.empty()) { v.push_back(pq.top()); pq.pop(); }",
      "  return os << v;",
      "}",
      "template <typename Adapter, typename Src>",
      "inline Adapter pd_make_adapter(const Src& s) {",
      "  Adapter a;",
      "  for (const auto& x : s) a.push(static_cast<typename Adapter::value_type>(x));",
      "  return a;",
      "}",
      "template <typename T, typename Src>",
      "inline std::deque<T> pd_make_deque(const Src& s) {",
      "  std::deque<T> dq;",
      "  for (const auto& x : s) dq.push_back(static_cast<T>(x));",
      "  return dq;",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_if_cb(const char* prefix, Fn&& fn) {",
      "  bool emitted = false;",
      "  auto cb = [&](const auto& val) {",
      "    if (!emitted) { emitted = true; std::cout << prefix << val << \"\\n\"; }",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_stream_cb(const char* prefix, Fn&& fn) {",
      "  auto cb = [&](const auto& val) {",
      "    std::cout << prefix << val << \"\\n\";",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_stream_cb_multi(std::initializer_list<const char*> prefixes, Fn&& fn) {",
      "  auto cb = [&](const auto& val) {",
      "    for (const char* p : prefixes) std::cout << p << val << \"\\n\";",
      "  };",
      "  fn(cb);",
      "}",
      "",
      "template <typename Fn>",
      "inline void pd_emit_out(const char* prefix, Fn&& fn) {",
      "  if constexpr (std::is_void_v<decltype(fn())>) {",
      "    fn();",
      "  } else if constexpr (pd_is_opt<std::decay_t<decltype(fn())>>::value) {",
      "    auto res = fn();",
      "    if (res.has_value()) std::cout << prefix << *res << \"\\n\";",
      "  } else {",
      "    std::cout << prefix << fn() << \"\\n\";",
      "  }",
      "}",
      "",
      "inline std::vector<std::string> pd_split_csv_line(const std::string& line, char sep) {",
      "  std::vector<std::string> out; std::string cur; bool q = false;",
      "  for (size_t i = 0; i < line.size(); ++i) {",
      "    char c = line[i];",
      "    if (c == '\"') { if (q && i + 1 < line.size() && line[i + 1] == '\"') { cur += '\"'; ++i; } else q = !q; }",
      "    else if (c == sep && !q) { while (!cur.empty() && (cur.back() == ' ' || cur.back() == '\\r' || cur.back() == '\\t')) cur.pop_back(); size_t p = 0; while (p < cur.size() && (cur[p] == ' ' || cur[p] == '\\t')) ++p; out.push_back(cur.substr(p)); cur.clear(); }",
      "    else cur += c;",
      "  }",
      "  while (!cur.empty() && (cur.back() == ' ' || cur.back() == '\\r' || cur.back() == '\\t')) cur.pop_back();",
      "  size_t p = 0; while (p < cur.size() && (cur[p] == ' ' || cur[p] == '\\t')) ++p; out.push_back(cur.substr(p));",
      "  return out;",
      "}",
      "inline bool pd_try_double(std::string s, double& out) {",
      "  if (s.empty()) return false;",
      "  for (char& c : s) if (c == ',') c = '.';",
      "  char* endp = nullptr; out = std::strtod(s.c_str(), &endp);",
      "  return endp != s.c_str() && *endp == '\\0' && std::isfinite(out);",
      "}",
      "inline std::vector<double> pd_read_csv_col_num(const std::string& fname, char sep, bool has_hdr, int col, bool skip_invalid) {",
      "  std::ifstream ifs(fname); std::vector<double> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep);",
      "    std::string cell = (col >= 0 && static_cast<size_t>(col) < row.size()) ? row[col] : \"\";",
      "    double v = 0.0; bool ok = pd_try_double(cell, v);",
      "    if (!ok && skip_invalid) continue;",
      "    res.push_back(ok ? v : 0.0);",
      "  }",
      "  return res;",
      "}",
      "inline std::vector<std::string> pd_read_csv_col_str(const std::string& fname, char sep, bool has_hdr, int col) {",
      "  std::ifstream ifs(fname); std::vector<std::string> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep);",
      "    res.push_back((col >= 0 && static_cast<size_t>(col) < row.size()) ? row[col] : \"\");",
      "  }",
      "  return res;",
      "}",
      "inline std::vector<std::vector<double>> pd_read_csv_mat(const std::string& fname, char sep, bool has_hdr, bool skip_invalid) {",
      "  std::ifstream ifs(fname); std::vector<std::vector<double>> res; std::string ln; bool first = true;",
      "  while (std::getline(ifs, ln)) {",
      "    if (ln.find_first_not_of(\" \\t\\r\\n\") == std::string::npos) continue;",
      "    if (first && has_hdr) { first = false; continue; }",
      "    first = false; auto row = pd_split_csv_line(ln, sep); std::vector<double> nums; bool bad = false;",
      "    for (const auto& cell : row) { double v = 0.0; if (pd_try_double(cell, v)) nums.push_back(v); else { bad = true; nums.push_back(0.0); } }",
      "    if (bad && skip_invalid) continue;",
      "    res.push_back(std::move(nums));",
      "  }",
      "  return res;",
      "}",
      "template <typename T>",
      "inline void pd_append_csv_cols(std::vector<std::vector<std::string>>& cols, const std::string& base_name, std::vector<std::string>& hdrs, const T& val) {",
      "  if constexpr (pd_is_mat_v<T>) {",
      "    size_t maxc = 0; for (const auto& r : val) maxc = std::max(maxc, r.size());",
      "    for (size_t c = 0; c < maxc; ++c) {",
      "      hdrs.push_back(base_name + \"_\" + std::to_string(c + 1));",
      "      std::vector<std::string> col; col.reserve(val.size());",
      "      for (const auto& r : val) { std::ostringstream os; if (c < r.size()) os << r[c]; col.push_back(os.str()); }",
      "      cols.push_back(std::move(col));",
      "    }",
      "  } else if constexpr (pd_is_vec_v<T>) {",
      "    hdrs.push_back(base_name);",
      "    std::vector<std::string> col; col.reserve(val.size());",
      "    for (const auto& x : val) { std::ostringstream os; os << x; col.push_back(os.str()); }",
      "    cols.push_back(std::move(col));",
      "  } else {",
      "    hdrs.push_back(base_name);",
      "    std::ostringstream os; os << val;",
      "    cols.push_back(std::vector<std::string>{ os.str() });",
      "  }",
      "}",
      "inline std::string pd_csv_escape_cell(const std::string& s, char sep) {",
      "  if (s.find(sep) == std::string::npos && s.find('\"') == std::string::npos && s.find('\\n') == std::string::npos) return s;",
      "  std::string out = \"\\\"\"; for (char c : s) { if (c == '\"') out += \"\\\"\\\"\"; else out += c; } return out + \"\\\"\";",
      "}",
      "inline std::string pd_format_csv_text(const std::vector<std::vector<std::string>>& cols, const std::vector<std::string>& hdrs, char sep, bool emit_hdr) {",
      "  std::ostringstream out;",
      "  if (emit_hdr && !hdrs.empty()) {",
      "    for (size_t c = 0; c < hdrs.size(); ++c) { if (c) out << sep; out << pd_csv_escape_cell(hdrs[c], sep); }",
      "    out << \"\\n\";",
      "  }",
      "  size_t maxr = 0; for (const auto& col : cols) maxr = std::max(maxr, col.size());",
      "  for (size_t r = 0; r < maxr; ++r) {",
      "    for (size_t c = 0; c < cols.size(); ++c) { if (c) out << sep; if (r < cols[c].size()) out << pd_csv_escape_cell(cols[c][r], sep); }",
      "    out << \"\\n\";",
      "  }",
      "  return out.str();",
      "}",
      "inline std::string pd_escape_nl(const std::string& s) {",
      "  std::string r; r.reserve(s.size());",
      "  for (char c : s) { if (c == '\\\\') r += \"\\\\\\\\\"; else if (c == '\\n') r += \"\\\\n\"; else if (c != '\\r') r += c; }",
      "  return r;",
      "}",
      "",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator+(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] + b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator-(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] - b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<R> operator*(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = a[i] * b[i];",
      "  return r;",
      "}",
      "template <typename A, typename B, typename C = std::common_type_t<A, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(const std::vector<A>& a, const std::vector<B>& b) {",
      "  if (a.size() != b.size()) std::cout << \"__PD_WARN__:Vetores com tamanhos diferentes (\" << a.size() << \" vs \" << b.size() << \"); calculado ate o menor.\\n\";",
      "  size_t n = std::min(a.size(), b.size());",
      "  std::vector<R> r(n);",
      "  for (size_t i = 0; i < n; ++i) r[i] = pd_div(a[i], b[i]);",
      "  return r;",
      "}",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator+(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] + s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator+(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s + b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator-(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] - s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator-(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s - b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<R> operator*(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = a[i] * s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<R> operator*(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = s * b[i]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<A, S>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(const std::vector<A>& a, S s) { std::vector<R> r(a.size()); for (size_t i = 0; i < a.size(); ++i) r[i] = pd_div(a[i], s); return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<S, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<R> operator/(S s, const std::vector<B>& b) { std::vector<R> r(b.size()); for (size_t i = 0; i < b.size(); ++i) r[i] = pd_div(s, b[i]); return r; }",
      "",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator+(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = a[i][j] + b[i][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator-(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = a[i][j] - b[i][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename R = std::common_type_t<A, B>>",
      "std::vector<std::vector<R>> operator*(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (cA != rB) throw std::runtime_error(\"Dimensoes incompativeis para multiplicacao de matrizes.\");",
      "  std::vector<std::vector<R>> res(rA, std::vector<R>(cB, R{0}));",
      "  for (size_t i = 0; i < rA; ++i) for (size_t k = 0; k < cA; ++k) for (size_t j = 0; j < cB; ++j) res[i][j] += a[i][k] * b[k][j];",
      "  return res;",
      "}",
      "template <typename A, typename B, typename C = std::common_type_t<A, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(const std::vector<std::vector<A>>& a, const std::vector<std::vector<B>>& b) {",
      "  size_t rA = a.size(), cA = rA ? a[0].size() : 0, rB = b.size(), cB = rB ? b[0].size() : 0;",
      "  if (rA != rB || cA != cB) std::cout << \"__PD_WARN__:Matrizes com dimensoes diferentes (\" << rA << \"x\" << cA << \" vs \" << rB << \"x\" << cB << \"); calculado ate a menor.\\n\";",
      "  size_t rows = std::min(rA, rB), cols = std::min(cA, cB);",
      "  std::vector<std::vector<R>> res(rows, std::vector<R>(cols));",
      "  for (size_t i = 0; i < rows; ++i) for (size_t j = 0; j < cols; ++j) res[i][j] = pd_div(a[i][j], b[i][j]);",
      "  return res;",
      "}",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator+(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]+s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator+(S s, const std::vector<std::vector<B>>& b) { return b + s; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator-(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]-s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator-(S s, const std::vector<std::vector<B>>& b) { size_t rows=b.size(), cols=rows?b[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=s-b[i][j]; return r; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<A, S>>",
      "std::vector<std::vector<R>> operator*(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=a[i][j]*s; return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename R = std::common_type_t<S, B>>",
      "std::vector<std::vector<R>> operator*(S s, const std::vector<std::vector<B>>& b) { return b * s; }",
      "template <typename A, typename S, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<A, S>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(const std::vector<std::vector<A>>& a, S s) { size_t rows=a.size(), cols=rows?a[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=pd_div(a[i][j], s); return r; }",
      "template <typename S, typename B, std::enable_if_t<std::is_arithmetic_v<S>, int> = 0, typename C = std::common_type_t<S, B>, typename R = std::conditional_t<std::is_floating_point_v<C>, C, double>>",
      "std::vector<std::vector<R>> operator/(S s, const std::vector<std::vector<B>>& b) { size_t rows=b.size(), cols=rows?b[0].size():0; std::vector<std::vector<R>> r(rows, std::vector<R>(cols)); for (size_t i=0;i<rows;++i) for(size_t j=0;j<cols;++j) r[i][j]=pd_div(s, b[i][j]); return r; }"
    ].join("\n");

    const funcDefs = funcOrder.map(f => (f.node.text || "").trim()).join("\n\n");

    const matrixBlocks = Array.from(matrixNodes.values()).map(m => {
      const lit = `{ ${m.mat.values.map(row => `{ ${row.map(v => (String(v).trim() || "0")).join(", ")} }`).join(", ")} }`;
      return `  std::vector<std::vector<${m.mat.elemType}>> ${m.varName} = ${lit};`;
    }).join("\n");

    const csvBlocks = Array.from(csvNodes.values()).map(c => {
      const sepChar = c.parsed.sep === "\t" ? "\\t" : c.parsed.sep;
      const sepLit = `'${sepChar}'`;
      const fnameLit = this.toCppStringLiteral(c.file);
      const hasHdr = c.cfg.hasHeader ? "true" : "false";
      const skipInv = c.cfg.invalidPolicy === "skip" ? "true" : "false";
      const lines = [
        `  auto ${c.varName}_mat = pd_read_csv_mat(${fnameLit}, ${sepLit}, ${hasHdr}, ${skipInv});`
      ];
      if (c.usedCols) {
        c.usedCols.forEach((col, ci) => {
          if (col.type === "vector<string>") {
            lines.push(`  auto ${c.varName}_c${ci} = pd_read_csv_col_str(${fnameLit}, ${sepLit}, ${hasHdr}, ${ci});`);
          } else {
            lines.push(`  auto ${c.varName}_c${ci} = pd_read_csv_col_num(${fnameLit}, ${sepLit}, ${hasHdr}, ${ci}, ${skipInv});`);
          }
        });
      }
      return lines.join("\n");
    }).join("\n");

    const inputBlocks = [
      Array.from(inputNodes.values()).map(inp => {
        const bodyLines = (inp.node.text || "").trim().split("\n").map(l => `    ${l}`).join("\n");
        const tupleArgs = inp.vars.map(v => v.name).join(", ");
        return `  auto ${inp.varName} = [&]() {\n${bodyLines}\n    return std::make_tuple(${tupleArgs});\n  }();`;
      }).join("\n\n"),
      matrixBlocks,
      csvBlocks
    ].filter(Boolean).join("\n\n");

    const funcCalls = funcOrder.map(f => {
      const args = f.argExprs.map(a => a.expr).join(", ");
      return `  auto ${f.varName} = ${f.sig.name}(${args});`;
    }).join("\n");

    const streamGroups = new Map();
    const printLines = [];
    for (const plan of outputPlans) {
      if (plan.isCsvExport) {
        const sepChar = plan.csvCfg.delimiter === "auto" ? "," : (plan.csvCfg.delimiter === "\t" ? "\\t" : plan.csvCfg.delimiter);
        const sepLit = `'${sepChar}'`;
        const emitHdr = plan.csvCfg.hasHeader ? "true" : "false";
        const appends = plan.bindings.map(b => {
          const lbl = this.toCppStringLiteral(b.label || `vec${b.idx + 1}`);
          return `    pd_append_csv_cols(__pd_cols, ${lbl}, __pd_hdrs, ${b.expr});`;
        }).join("\n");
        printLines.push(
          `  {\n    std::vector<std::vector<std::string>> __pd_cols; std::vector<std::string> __pd_hdrs;\n${appends}\n    std::cout << "__PD_OUT__:${plan.node.id}:csv=" << pd_escape_nl(pd_format_csv_text(__pd_cols, __pd_hdrs, ${sepLit}, ${emitHdr})) << "\\n";\n  }`
        );
        continue;
      }
      for (const b of plan.bindings) {
        const prefix = `__PD_OUT__:${plan.node.id}:${b.idx}=`;
        if (b.isStreamCb) {
          if (!streamGroups.has(b.expr)) {
            const grp = { expr: b.expr, prefixes: [] };
            streamGroups.set(b.expr, grp);
            printLines.push({ streamGroup: grp });
          }
          streamGroups.get(b.expr).prefixes.push(prefix);
        } else if (b.isCallbackIf) {
          printLines.push(`  pd_emit_if_cb("${prefix}", ${b.expr});`);
        } else if (b.maybeVoid) {
          printLines.push(`  pd_emit_out("${prefix}", [&]() { return (${b.expr}); });`);
        } else {
          printLines.push(`  std::cout << "${prefix}" << (${b.expr}) << "\\n";`);
        }
      }
    }
    const printLinesStr = printLines.map(entry => {
      if (typeof entry === "string") return entry;
      const { expr, prefixes } = entry.streamGroup;
      if (prefixes.length === 1) return `  pd_emit_stream_cb("${prefixes[0]}", ${expr});`;
      return `  pd_emit_stream_cb_multi({ ${prefixes.map(p => `"${p}"`).join(", ")} }, ${expr});`;
    }).join("\n");

    const exportPrintLines = outputPlans.flatMap(plan => {
      if (plan.isCsvExport) {
        const sepChar = plan.csvCfg.delimiter === "auto" ? "," : (plan.csvCfg.delimiter === "\t" ? "\\t" : plan.csvCfg.delimiter);
        const sepLit = `'${sepChar}'`;
        const emitHdr = plan.csvCfg.hasHeader ? "true" : "false";
        const fnameLit = this.toCppStringLiteral(plan.csvCfg.fileName);
        const appends = plan.bindings.map(b => {
          const lbl = this.toCppStringLiteral(b.label || `vec${b.idx + 1}`);
          return `    pd_append_csv_cols(__pd_cols, ${lbl}, __pd_hdrs, ${b.expr});`;
        }).join("\n");
        return [
          `  {\n    std::vector<std::vector<std::string>> __pd_cols; std::vector<std::string> __pd_hdrs;\n${appends}\n    std::string __pd_csv_txt = pd_format_csv_text(__pd_cols, __pd_hdrs, ${sepLit}, ${emitHdr});\n    std::ofstream __pd_ofs(${fnameLit}); __pd_ofs << __pd_csv_txt;\n    std::cout << __pd_csv_txt;\n  }`
        ];
      }
      return plan.bindings.map(b => {
        const safeLabel = String(b.label || "saida").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return b.isStreamCb
          ? `  pd_emit_stream_cb("${safeLabel}: ", ${b.expr});`
          : (b.isCallbackIf
            ? `  pd_emit_if_cb("${safeLabel}: ", ${b.expr});`
            : (b.maybeVoid
              ? `  pd_emit_out("${safeLabel}: ", [&]() { return (${b.expr}); });`
              : `  std::cout << "${safeLabel}: " << (${b.expr}) << "\\n";`));
      });
    }).join("\n");

    const code = [
      includes,
      funcDefs,
      "int main() {",
      "  std::setvbuf(stdout, nullptr, _IONBF, 0);",
      "  std::cout.setf(std::ios::unitbuf);",
      "  std::cout << std::boolalpha;",
      "  try {",
      "  auto __pd_t0 = std::chrono::steady_clock::now();",
      inputBlocks,
      funcCalls,
      printLinesStr,
      "  auto __pd_t1 = std::chrono::steady_clock::now();",
      "  std::fflush(stdout);",
      "  double __pd_calc_ms = std::chrono::duration<double, std::milli>(__pd_t1 - __pd_t0).count();",
      "  std::cout << \"\\n__PD_TIME__:\" << __pd_calc_ms << \"\\n\";",
      "  } catch (const std::exception& e) {",
      "    std::cerr << e.what() << \"\\n\";",
      "    return 1;",
      "  }",
      "  return 0;",
      "}"
    ].filter(Boolean).join("\n\n") + "\n";

    const globalCode = this.getBoardCppGlobalCode();
    const exportIncludes = globalCode
      ? includes.replace('#include "PaperDashGlobals.hpp"\n', "").replace("using namespace std;\n", `using namespace std;\n\n${globalCode}\n`)
      : includes;

    const exportCode = [
      exportIncludes,
      funcDefs,
      "int main() {",
      "  std::cout << std::boolalpha;",
      "  try {",
      inputBlocks,
      funcCalls,
      exportPrintLines,
      "  } catch (const std::exception& e) {",
      "    std::cerr << e.what() << \"\\n\";",
      "    return 1;",
      "  }",
      "  return 0;",
      "}"
    ].filter(Boolean).join("\n\n") + "\n";

    return { code, exportCode, outputPlans };
  }
});
