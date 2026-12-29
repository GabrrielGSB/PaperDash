// PaperDash BoardEditor - board-cpp-eval.js
/* Calcula na própria tela o valor de cada bloco de C/C++. O programa que vai para o compilador está em board-cpp-program.js. */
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
      const inAnchors = this.cppAnchorsOf(node).filter(a => a.kind === "in");
      const target = inAnchors.find(a => a.portId === portId) || inAnchors[fallbackIdx];
      if (target && ctx.extInputs.has(`${node.id}:${target.portId}`)) {
        return ctx.extInputs.get(`${node.id}:${target.portId}`);
      }
    }
    return null;
  },


  /* ---------- um cálculo só para todos os blocos ---------- */

  // Durante `fn`, o que já foi calculado é aproveitado: o valor de cada porta, os encaixes de cada bloco e as setas que
  // chegam nele. Sem isso, um valor usado duas vezes seria refeito por todos os caminhos, e o tempo dobraria a cada bloco
  // em corrente. Nada pode mudar na Lousa enquanto `fn` roda
  withCppPass(fn) {
    if (this._cppPass) return fn();
    this._cppPass = { roots: new Map(), nodes: new Map(), into: new Map(), anchors: new Map(), values: new WeakMap(), checked: new Set(), cycles: 0, steps: 0 };
    try { return fn(); } finally { this._cppPass = null; }
  },

  // Quem está em `nodes` com este id
  cppNodeIn(nodes, id) {
    const pass = this._cppPass;
    if (!pass) return (nodes || []).find(n => n.id === id);
    let map = pass.nodes.get(nodes);
    if (!map) {
      map = new Map();
      for (const n of nodes || []) if (!map.has(n.id)) map.set(n.id, n);
      pass.nodes.set(nodes, map);
    }
    return map.get(id);
  },

  // As setas de `arrows` que terminam em um bloco, na ordem da lista
  cppArrowsInto(arrows, nodeId) {
    const pass = this._cppPass;
    if (!pass) return (arrows || []).filter(a => a.endBind?.nodeId === nodeId);
    let map = pass.into.get(arrows);
    if (!map) {
      map = new Map();
      for (const a of arrows || []) {
        const id = a.endBind?.nodeId;
        if (!id) continue;
        const list = map.get(id);
        if (list) list.push(a);
        else map.set(id, [a]);
      }
      pass.into.set(arrows, map);
    }
    return map.get(nodeId) || [];
  },

  cppAnchorsOf(node) {
    const pass = this._cppPass;
    if (!pass) return this.getNodeAnchors(node);
    let list = pass.anchors.get(node);
    if (!list) pass.anchors.set(node, list = this.getNodeAnchors(node));
    return list;
  },

  // O que há na Lousa agora (a miniatura de um grupo troca as listas por um momento)
  getCppEvalRootCtx() {
    const nodes = this.board?.nodes || [], arrows = this.board?.arrows || [], pass = this._cppPass;
    const had = pass?.roots.get(nodes);
    if (had?.arrows === arrows) return had;
    const ctx = { nodes, arrows, extInputs: null };
    pass?.roots.set(nodes, ctx);
    return ctx;
  },

  resolveCppPortSourceValue(nodeId, portId, visited = new Set(), evalCtx = null) {
    if (!this._cppPass) return this.withCppPass(() => this.resolveCppPortSourceValue(nodeId, portId, visited, evalCtx));
    const pass = this._cppPass, ctx = evalCtx || this.getCppEvalRootCtx(), key = `${nodeId}:${portId || ""}`;
    let known = pass.values.get(ctx);
    if (!known) pass.values.set(ctx, known = new Map());
    if (known.has(key) && !visited.has(key)) return known.get(key);
    const cycles = pass.cycles;
    pass.steps++;
    const value = this.computeCppPortSourceValue(nodeId, portId, visited, ctx);
    // Quem passa por um ciclo depende de por onde se entrou nele: não serve para os outros, a menos que a conta já esteja enorme
    if (pass.cycles === cycles || pass.steps > 5000) known.set(key, value);
    return value;
  },

  computeCppPortSourceValue(nodeId, portId, visited, ctx) {
    const visitKey = `${nodeId}:${portId || ""}`;
    const targetLoopNode = this.cppNodeIn(ctx.nodes, nodeId);
    if (targetLoopNode && (targetLoopNode.type === "cpp-for" || targetLoopNode.type === "cpp-while" || targetLoopNode.type === "cpp-do-while") && targetLoopNode.loopBodyMode === "blocks" && (portId === "out_iter" || portId === "out_body_acc") && ctx.loopRuntime?.[nodeId]) {
      return this.evaluateCppLoopBlocksValue(ctx, targetLoopNode, portId, visited);
    }
    if (visited.has(visitKey)) {
      this._cppPass.cycles++;
      return { label: "ciclo", type: "", value: "∞" };
    }
    const nextVisited = new Set(visited);
    nextVisited.add(visitKey);

    const node = targetLoopNode;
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
    if (!this._cppPass) return this.withCppPass(() => this.evaluateCppPlotNode(nodeId));
    let node = this.cppNodeIn(this.board.nodes, nodeId);
    if (node?.type !== "cpp-plot") node = undefined;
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
    const incomingArrows = this.cppArrowsInto(this.board.arrows, nodeId).filter(a => a.startBind?.nodeId);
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
    if (!this._cppPass) return this.withCppPass(() => this.evaluateCppOutputNode(nodeId));
    this.normalizeAllCppArrows?.();
    let node = this.cppNodeIn(this.board.nodes, nodeId);
    if (node?.type !== "cpp-output") node = undefined;
    if (node?.cppFlowRun) {
      return { ...node.cppFlowRun, executed: true };
    }
    const incomingArrows = this.cppArrowsInto(this.board.arrows, nodeId).filter(a => a.startBind?.nodeId);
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
  }
});
