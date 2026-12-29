// PaperDash BoardEditor - Definições e parsers C/C++
Object.assign(BoardEditor.SHAPE_DEFS, {
  cpp: {
    label: "Bloco C/C++",
    defaultW: 360,
    defaultH: 250,
    defaultColor: "neutral",
    defaultText: "cout << \"Olá da Lousa!\" << endl;",
    placeholder: "Código C/C++..."
  },
  "cpp-func": {
    label: "Função C/C++",
    defaultW: 270,
    defaultH: 130,
    defaultColor: "neutral",
    defaultText: "int minhaFuncao(int a) {\n  return a;\n}",
    placeholder: "tipo nome(param1, param2) {\n  ...\n}"
  },
  "cpp-input": {
    label: "Entrada C/C++",
    defaultW: 280,
    defaultH: 150,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: "int a = 10;\ndouble x = 3.14;"
  },
  "cpp-output": {
    label: "Saída C/C++",
    defaultW: 240,
    defaultH: 130,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-op": {
    label: "Operação C/C++",
    defaultW: 85,
    defaultH: 80,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-matrix": {
    label: "Matriz C/C++",
    defaultW: 260,
    defaultH: 200,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-class": {
    label: "Classe C/C++",
    defaultW: 340,
    defaultH: 230,
    defaultColor: "neutral",
    defaultText: "class MinhaClasse {\npublic:\n  int valor = 0;\n\n  MinhaClasse() = default;\n  MinhaClasse(int v) : valor(v) {}\n\n  int getValor() const {\n    return valor;\n  }\n};",
    placeholder: "class MinhaClasse {\npublic:\n  ...\n};"
  },
  "cpp-if": {
    label: "Condicional IF",
    defaultW: 280,
    defaultH: 210,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-switch": {
    label: "Switch Case",
    defaultW: 290,
    defaultH: 240,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-for": {
    label: "Loop FOR",
    defaultW: 320,
    defaultH: 195,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-while": {
    label: "Loop WHILE",
    defaultW: 280,
    defaultH: 185,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-do-while": {
    label: "Loop DO / WHILE",
    defaultW: 280,
    defaultH: 195,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-global": {
    label: "Variáveis Globais",
    defaultW: 270,
    defaultH: 150,
    defaultColor: "neutral",
    defaultText: "int globalVar = 10;",
    placeholder: "int globalVar = 10;\ndouble taxa = 1.5;"
  },
  "cpp-random": {
    label: "Aleatório (Random)",
    defaultW: 255,
    defaultH: 175,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-cast": {
    label: "Conversor (Cast)",
    defaultW: 130,
    defaultH: 150,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-delay": {
    label: "Atraso (Delay)",
    defaultW: 190,
    defaultH: 136,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-struct": {
    label: "Struct",
    defaultW: 290,
    defaultH: 185,
    defaultColor: "neutral",
    defaultText: "struct Ponto {\n  double x = 0;\n  double y = 0;\n};",
    placeholder: "struct MeuStruct {\n  int id = 0;\n};"
  },
  "cpp-string": {
    label: "String / Texto",
    defaultW: 250,
    defaultH: 152,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-math": {
    label: "Matemática (<cmath>)",
    defaultW: 210,
    defaultH: 148,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-map": {
    label: "Map / Dicionário",
    defaultW: 270,
    defaultH: 195,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-set": {
    label: "Set / Conjunto",
    defaultW: 270,
    defaultH: 195,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-vector": {
    label: "Vector (std::vector)",
    defaultW: 270,
    defaultH: 185,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-stdin": {
    label: "Entrada (stdin)",
    defaultW: 250,
    defaultH: 155,
    defaultColor: "neutral",
    defaultText: "10\n20",
    placeholder: "Linhas de entrada (cin / getline / scanf)..."
  },
  "cpp-plot": {
    label: "Gráfico",
    defaultW: 320,
    defaultH: 230,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-csv": {
    label: "CSV",
    defaultW: 290,
    defaultH: 205,
    defaultColor: "neutral",
    defaultText: "x,y\n1,10\n2,25\n3,18",
    placeholder: "Cole ou carregue um arquivo .csv..."
  },
  "cpp-group": {
    label: "Subfluxo",
    defaultW: 340,
    defaultH: 220,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-loop-iter": {
    label: "Entrada do Loop",
    defaultW: 175,
    defaultH: 110,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "cpp-loop-ret": {
    label: "Retorno do Loop",
    defaultW: 175,
    defaultH: 96,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  },
  "custom-shape": {
    label: "Forma Personalizada",
    defaultW: 200,
    defaultH: 140,
    defaultColor: "neutral",
    defaultText: "",
    placeholder: ""
  }
});

Object.assign(BoardEditor, {
  isCppFlowBlockType(type) {
    return [
      "cpp", "cpp-input", "cpp-func", "cpp-op", "cpp-output", "cpp-matrix",
      "cpp-class", "cpp-global", "cpp-struct", "cpp-stdin",
      "cpp-if", "cpp-switch", "cpp-for", "cpp-while", "cpp-do-while",
      "cpp-random", "cpp-cast", "cpp-delay", "cpp-string", "cpp-math", "cpp-ternary", "cpp-map", "cpp-set", "cpp-adapter", "cpp-vector", "cpp-plot", "cpp-csv", "cpp-group", "cpp-loop-iter", "cpp-loop-ret"
    ].includes(type);
  },

  computeCppGroupPorts(groupNode) {
    if (!groupNode || (groupNode.type !== "cpp-group" && !(groupNode.type === "custom-shape" && Array.isArray(groupNode.innerNodes)))) return { exposedInputs: [], exposedOutputs: [] };
    const innerNodes = Array.isArray(groupNode.innerNodes) ? groupNode.innerNodes : [];
    const innerArrows = Array.isArray(groupNode.innerArrows) ? groupNode.innerArrows : [];

    // Temporarily resolve anchors in innerNodes/innerArrows context
    const prevBoard = this.board;
    const tmpBoard = {
      viewport: prevBoard?.viewport || { panX: 0, panY: 0, zoom: 1 },
      nodes: innerNodes,
      arrows: innerArrows
    };
    this.board = tmpBoard;

    const exposedInputs = [];
    const exposedOutputs = [];
    try {
      const hasIncomingTo = (nid, pid, anchors, idx) => {
        if (innerArrows.some(a => a.endBind?.nodeId === nid && a.endBind?.portId === pid && a.startBind?.nodeId)) return true;
        const target = anchors.find(a => a.portId === pid);
        if (!target) return false;
        if (innerArrows.some(a => a.endBind?.nodeId === nid && a.startBind?.nodeId && Math.hypot((a.endBind.rx ?? -1) - target.rx, (a.endBind.ry ?? -1) - target.ry) < 0.08)) return true;
        const ins = anchors.filter(a => a.kind === "in");
        if (ins.length === 1 && innerArrows.some(a => a.endBind?.nodeId === nid && a.startBind?.nodeId)) return true;
        return false;
      };
      const hasOutgoingFrom = (nid, pid, anchors) => {
        if (innerArrows.some(a => a.startBind?.nodeId === nid && a.startBind?.portId === pid && a.endBind?.nodeId)) return true;
        const target = anchors.find(a => a.portId === pid);
        if (!target) return false;
        if (innerArrows.some(a => a.startBind?.nodeId === nid && a.endBind?.nodeId && Math.hypot((a.startBind.rx ?? -1) - target.rx, (a.startBind.ry ?? -1) - target.ry) < 0.08)) return true;
        return false;
      };

      const lateInputs = [];
      let outIdx = 0;
      const pinnedOutKeys = new Set(Array.isArray(groupNode._pinnedOutKeys) ? groupNode._pinnedOutKeys : []);
      innerNodes.forEach(inNode => {
        const anchors = this.getNodeAnchors(inNode);
        anchors.filter(a => a.kind === "in").forEach((a, idx) => {
          if (!hasIncomingTo(inNode.id, a.portId, anchors, idx)) {
            (this.isLateCppPort(inNode, a.portId) ? lateInputs : exposedInputs).push({ innerNodeId: inNode.id, innerPortId: a.portId, label: a.label, type: a.type || "auto" });
          }
        });
        anchors.filter(a => a.kind === "out").forEach(a => {
          const isPinned = pinnedOutKeys.has(`${inNode.id}:${a.portId}`);
          if (isPinned || !hasOutgoingFrom(inNode.id, a.portId, anchors)) {
            exposedOutputs.push({
              portId: `out_${outIdx++}`,
              innerNodeId: inNode.id,
              innerPortId: a.portId,
              label: a.label || `out${outIdx}`,
              type: a.type || "auto"
            });
          }
        });
      });
      exposedInputs.push(...lateInputs);
      exposedInputs.forEach((port, i) => { port.portId = `in_${i}`; port.label ||= `in${i + 1}`; });
    } finally {
      this.board = prevBoard;
    }

    groupNode.exposedInputs = exposedInputs;
    groupNode.exposedOutputs = exposedOutputs;
    return { exposedInputs, exposedOutputs };
  },

  getCppCsvConfig(node) {
    const allowedDelims = new Set(["auto", ",", ";", "\t"]);
    const delimiter = allowedDelims.has(node?.cppCsvDelimiter) ? node.cppCsvDelimiter : "auto";
    const hasHeader = node?.cppCsvHasHeader !== false;
    const allowedPolicies = new Set(["zero", "skip", "string"]);
    const invalidPolicy = allowedPolicies.has(node?.cppCsvInvalidPolicy) ? node.cppCsvInvalidPolicy : "zero";
    const enableExportInputs = node?.cppCsvEnableInputs === true;
    const rawCnt = Number(node?.cppCsvInputCount);
    const exportInputCount = Number.isFinite(rawCnt) ? Math.max(1, Math.min(6, Math.round(rawCnt))) : 1;
    const fileName = String(node?.cppCsvFileName || "dados.csv").trim() || "dados.csv";
    return { delimiter, hasHeader, invalidPolicy, enableExportInputs, exportInputCount, fileName };
  },

  getSafeCppCsvFilename(node) {
    const raw = String(node?.cppCsvFileName || "dados.csv").trim();
    const base = (raw.replace(/[^A-Za-z0-9_.-]+/g, "_") || "dados").replace(/\.csv$/i, "");
    const idSlug = String(node?.id || "csv").replace(/[^A-Za-z0-9_]/g, "");
    return `pd_${base}_${idSlug}.csv`;
  },

  detectCppCsvDelimiter(text) {
    const lines = String(text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const sample = lines[0] || "";
    const counts = [
      { sep: ",", n: (sample.match(/,/g) || []).length },
      { sep: ";", n: (sample.match(/;/g) || []).length },
      { sep: "\t", n: (sample.match(/\t/g) || []).length }
    ].sort((a, b) => b.n - a.n);
    return counts[0].n > 0 ? counts[0].sep : ",";
  },

  splitCppCsvLine(line, sep) {
    const cells = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  },

  parseCppCsvData(rawText, cfgInput = null) {
    const cfg = cfgInput || { delimiter: "auto", hasHeader: true, invalidPolicy: "zero" };
    const text = String(rawText ?? "").replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    const sep = cfg.delimiter === "auto" ? this.detectCppCsvDelimiter(text) : cfg.delimiter;
    if (!lines.length) {
      return { sep, headers: [], columns: [], matrix: [], rawRows: [] };
    }
    const parsedRows = lines.map(l => this.splitCppCsvLine(l, sep));
    const maxCols = Math.max(...parsedRows.map(r => r.length), 0);
    const headerRow = cfg.hasHeader ? parsedRows[0] : null;
    const dataRows = cfg.hasHeader ? parsedRows.slice(1) : parsedRows;
    const headers = Array.from({ length: maxCols }, (_, i) => {
      const rawH = headerRow && headerRow[i] ? headerRow[i].trim() : "";
      return rawH || `col_${i + 1}`;
    });

    const isNumCell = (v) => {
      if (v === "" || v === null || v === undefined) return false;
      return Number.isFinite(Number(String(v).replace(",", ".")));
    };
    const toNumCell = (v) => Number(String(v).replace(",", "."));

    const colIsNumeric = headers.map((_, ci) => {
      if (cfg.invalidPolicy === "string") return false;
      let numHits = 0;
      let nonEmpty = 0;
      for (const r of dataRows) {
        const val = r[ci] ?? "";
        if (val !== "") {
          nonEmpty++;
          if (isNumCell(val)) numHits++;
        }
      }
      return nonEmpty === 0 || numHits > 0;
    });

    const filteredRows = cfg.invalidPolicy === "skip"
      ? dataRows.filter(r => headers.every((_, ci) => !colIsNumeric[ci] || isNumCell(r[ci] ?? "")))
      : dataRows;

    const columns = headers.map((name, ci) => {
      const isNum = colIsNumeric[ci];
      const values = filteredRows.map(r => {
        const cell = r[ci] ?? "";
        if (!isNum) return cell;
        return isNumCell(cell) ? toNumCell(cell) : 0;
      });
      return {
        name,
        type: isNum ? "vector<double>" : "vector<string>",
        values
      };
    });

    const matrix = filteredRows.map(r =>
      headers.map((_, ci) => {
        const cell = r[ci] ?? "";
        return isNumCell(cell) ? toNumCell(cell) : 0;
      })
    );

    return { sep, headers, columns, matrix, rawRows: filteredRows };
  },

  getCppPlotConfig(node) {
    const allowed = new Set(["line", "bar", "scatter"]);
    const plotType = allowed.has(node?.cppPlotType) ? node.cppPlotType : "line";
    const showArea = node?.cppPlotShowArea !== false;
    const rawLw = Number(node?.cppPlotLineWidth);
    const lineWidth = Number.isFinite(rawLw) && rawLw > 0 ? Math.max(0.5, Math.min(10, rawLw)) : 2;
    const rawPs = node?.cppPlotPointSize === null || node?.cppPlotPointSize === undefined || node?.cppPlotPointSize === ""
      ? NaN
      : Number(node.cppPlotPointSize);
    const pointSize = Number.isFinite(rawPs) ? Math.max(0, Math.min(12, rawPs)) : null;
    const useCustomX = node?.cppPlotUseX === true;
    const rawXt = parseInt(node?.cppPlotXTicks, 10);
    const rawYt = parseInt(node?.cppPlotYTicks, 10);
    const xTicks = Number.isFinite(rawXt) && rawXt >= 2 ? Math.min(20, rawXt) : 2;
    const yTicks = Number.isFinite(rawYt) && rawYt >= 2 ? Math.min(20, rawYt) : 2;
    const xLabel = String(node?.cppPlotXLabel ?? "").trim();
    const yLabel = String(node?.cppPlotYLabel ?? "").trim();
    return { plotType, showArea, lineWidth, pointSize, useCustomX, xTicks, yTicks, xLabel, yLabel };
  },

  parseCppPlotData(rawValue) {
    if (rawValue === null || rawValue === undefined) return { kind: "empty", series: [], points: [] };
    let text = String(rawValue).trim();
    if (!text || text === "?" || text === "...") return { kind: "empty", series: [], points: [] };
    if (text.startsWith("{")) {
      text = text.replace(/\{/g, "[").replace(/\}/g, "]");
    }
    const toNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      // Streaming lines: if multiple JSON arrays were printed (e.g. cout << vetor << '\n' per iteration), take the latest complete array
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        let ln = lines[i];
        if (ln.startsWith("{")) ln = ln.replace(/\{/g, "[").replace(/\}/g, "]");
        if (ln.startsWith("[")) {
          try {
            const arr = JSON.parse(ln);
            if (Array.isArray(arr) && arr.length) {
              parsed = arr;
              break;
            }
          } catch (_) { }
        }
      }
      // Fallback: newline / whitespace-separated scalar numbers (e.g. cout << item << '\n')
      if (!parsed && lines.length) {
        const lineNums = lines
          .map(ln => ln.split(/[\s,;]+/).map(tok => toNum(tok.replace(",", "."))).filter(v => v !== null))
          .filter(r => r.length > 0);
        if (lineNums.length) {
          parsed = lineNums.every(r => r.length === 1) ? lineNums.map(r => r[0]) : lineNums;
        }
      }
    }
    if (!Array.isArray(parsed) || !parsed.length) return { kind: "empty", series: [], points: [] };
    const is2D = parsed.some(row => Array.isArray(row));
    if (!is2D) {
      const nums = parsed.map(toNum).filter(v => v !== null);
      if (!nums.length) return { kind: "empty", series: [], points: [] };
      return {
        kind: "1d",
        series: [nums],
        points: nums.map((y, x) => ({ x, y }))
      };
    }
    const rows = parsed
      .map(r => Array.isArray(r) ? r.map(toNum).filter(v => v !== null) : [toNum(r)].filter(v => v !== null))
      .filter(r => r.length > 0);
    if (!rows.length) return { kind: "empty", series: [], points: [] };
    if (rows.length === 1) {
      return {
        kind: "1d",
        series: [rows[0]],
        points: rows[0].map((y, x) => ({ x, y }))
      };
    }
    if (rows.every(r => r.length === 1)) {
      const flat = rows.map(r => r[0]);
      return {
        kind: "1d",
        series: [flat],
        points: flat.map((y, x) => ({ x, y }))
      };
    }
    return {
      kind: "2d",
      series: rows,
      points: null
    };
  },

  getCppServerUrl() {
    if (typeof window.CppStudio !== "undefined" && typeof window.CppStudio.getServerUrl === "function") {
      return window.CppStudio.getServerUrl();
    }
    const fromUser = APP.currentUserState?.cpp_studio?.serverUrl;
    if (typeof fromUser === "string" && fromUser.trim()) return fromUser.trim().replace(/\/+$/, "");
    try {
      const raw = JSON.parse(localStorage.getItem("paperdash-cpp-studio-standalone") || "null");
      if (raw?.serverUrl) return String(raw.serverUrl).trim().replace(/\/+$/, "");
    } catch (_) { }
    return "http://127.0.0.1:8765";
  },

  splitCppTopLevel(str, delim = ",") {
    const out = [];
    let cur = "";
    let par = 0, ang = 0, brk = 0, brc = 0;
    let inStr = null;
    for (let i = 0; i < str.length; i++) {
      const c = str[i];
      if (inStr) {
        cur += c;
        if (c === "\\") { cur += str[++i] || ""; continue; }
        if (c === inStr) inStr = null;
        continue;
      }
      if (c === '"' || c === "'") { inStr = c; cur += c; continue; }
      if (c === "(") par++;
      else if (c === ")" && par > 0) par--;
      else if (c === "<") ang++;
      else if (c === ">" && ang > 0) ang--;
      else if (c === "[") brk++;
      else if (c === "]" && brk > 0) brk--;
      else if (c === "{") brc++;
      else if (c === "}" && brc > 0) brc--;
      if (c === delim && par === 0 && ang === 0 && brk === 0 && brc === 0) {
        out.push(cur);
        cur = "";
      } else {
        cur += c;
      }
    }
    out.push(cur);
    return out;
  },

  parseCppFunctionSignature(code) {
    const clean = String(code || "")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ");
    const skipNames = new Set(["if", "for", "while", "switch", "catch", "sizeof", "return"]);

    let matchInfo = null;
    const headRe = /([A-Za-z_~][A-Za-z0-9_:<>\s*&]*?)\s*\(/g;
    let m;
    while ((m = headRe.exec(clean)) !== null) {
      const beforeParen = m[1].trim();
      const nameM = beforeParen.match(/([A-Za-z_~][A-Za-z0-9_]*)$/);
      if (!nameM) continue;
      const fnName = nameM[1];
      if (skipNames.has(fnName)) continue;
      const retRaw = beforeParen.slice(0, beforeParen.length - fnName.length).trim();
      if (!retRaw) continue;

      let depth = 1;
      let i = headRe.lastIndex;
      let inStr = null;
      while (i < clean.length && depth > 0) {
        const ch = clean[i];
        if (inStr) {
          if (ch === "\\") { i += 2; continue; }
          if (ch === inStr) inStr = null;
        } else {
          if (ch === '"' || ch === "'") inStr = ch;
          else if (ch === "(") depth++;
          else if (ch === ")") depth--;
        }
        i++;
      }
      if (depth !== 0) continue;
      const paramsRaw = clean.slice(headRe.lastIndex, i - 1).trim();
      matchInfo = { name: fnName, returnType: retRaw.replace(/\s+/g, " "), paramsRaw };
      break;
    }

    if (!matchInfo) {
      return { valid: false, name: "", returnType: "", inputs: [], outputs: [] };
    }

    const inputs = [];
    if (matchInfo.paramsRaw && matchInfo.paramsRaw !== "void") {
      const parts = this.splitCppTopLevel(matchInfo.paramsRaw, ",");
      for (let idx = 0; idx < parts.length; idx++) {
        const raw = parts[idx].trim();
        if (!raw) continue;
        const noDefault = this.splitCppTopLevel(raw, "=")[0].trim();
        const cleaned = noDefault.replace(/\[[^\]]*\]\s*$/, "").trim();
        const paramM = cleaned.match(/^(.+?[\s*&>])([A-Za-z_][A-Za-z0-9_]*)$/);
        if (!paramM) continue;
        const pType = paramM[1].trim();
        const pName = paramM[2].trim();
        if (!pType || !pName) continue;
        inputs.push({ id: `in_${idx}`, name: pName, type: pType });
      }
    }

    const outputs = [];
    const retClean = matchInfo.returnType.replace(/\b(static|inline|constexpr|virtual)\b/g, "").trim();
    if (retClean && retClean !== "void") {
      const pairM = retClean.match(/^(?:std::)?pair\s*<([\s\S]+)>$/);
      const tupleM = retClean.match(/^(?:std::)?tuple\s*<([\s\S]+)>$/);
      if (pairM) {
        const inner = this.splitCppTopLevel(pairM[1], ",").map(s => s.trim()).filter(Boolean);
        inner.forEach((t, idx) => outputs.push({ id: `out_${idx}`, name: idx === 0 ? "first" : (idx === 1 ? "second" : `out${idx}`), type: t }));
      } else if (tupleM) {
        const inner = this.splitCppTopLevel(tupleM[1], ",").map(s => s.trim()).filter(Boolean);
        inner.forEach((t, idx) => outputs.push({ id: `out_${idx}`, name: `out${idx}`, type: t }));
      } else {
        outputs.push({ id: "out_0", name: "return", type: retClean });
      }
    }

    return {
      valid: true,
      name: matchInfo.name,
      returnType: retClean,
      inputs,
      outputs
    };
  },

  parseCppInputVariables(code) {
    const clean = String(code || "")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ");
    const stmts = clean.split(";").map(s => s.trim()).filter(Boolean);
    const out = [];
    let idx = 0;

    for (const stmt of stmts) {
      if (/^(using|return|if|for|while|switch|#|typedef)\b/.test(stmt)) continue;
      // Ex: int a = 10, b = 20  ou  std::string s = "oi"
      const firstEq = this.splitCppTopLevel(stmt, "=")[0].trim();
      const headM = firstEq.match(/^(.+?[\s*&>])([A-Za-z_][A-Za-z0-9_]*)(?:\s*\[[^\]]*\])?$/);
      if (!headM) continue;
      const baseType = headM[1].trim();
      if (!baseType || /^(return|delete|throw|case|goto)$/.test(baseType)) continue;

      // Suporta múltiplas declarações separadas por vírgula: int a = 10, b = 20
      const declParts = this.splitCppTopLevel(stmt, ",");
      declParts.forEach((part, pIdx) => {
        let pText = part.trim();
        if (!pText) return;
        let pType = baseType;
        let nameAndVal = pText;
        if (pIdx === 0) {
          // Remove o prefixo de tipo do primeiro declarador
          nameAndVal = pText.slice(baseType.length).trim();
        }
        const eqIdx = (() => {
          let par = 0, ang = 0, brk = 0, q = null;
          for (let i = 0; i < nameAndVal.length; i++) {
            const c = nameAndVal[i];
            if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
            if (c === '"' || c === "'") { q = c; continue; }
            if (c === "(") par++; else if (c === ")" && par > 0) par--;
            else if (c === "<") ang++; else if (c === ">" && ang > 0) ang--;
            else if (c === "[") brk++; else if (c === "]" && brk > 0) brk--;
            else if (c === "=" && par === 0 && ang === 0 && brk === 0) return i;
          }
          return -1;
        })();

        const lhs = (eqIdx >= 0 ? nameAndVal.slice(0, eqIdx) : nameAndVal).replace(/^[*&\s]+/, "").trim();
        const nameM = lhs.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
        if (!nameM) return;
        const varName = nameM[1];
        const rawVal = eqIdx >= 0 ? nameAndVal.slice(eqIdx + 1).trim() : "";
        out.push({
          id: `out_${idx}`,
          name: varName,
          type: pType,
          value: rawVal !== "" ? rawVal : "?"
        });
        idx++;
      });
    }
    return out;
  },

  getCppOpConfig(node) {
    const inputs = Math.max(1, Math.min(12, parseInt(node?.opInputs, 10) || 2));
    const outputs = Math.max(1, Math.min(12, parseInt(node?.opOutputs, 10) || 1));
    const rawExprs = Array.isArray(node?.opExprs) ? node.opExprs : [];
    const exprs = [];
    for (let i = 0; i < outputs; i++) {
      const val = typeof rawExprs[i] === "string" ? rawExprs[i].trim() : "";
      exprs.push(val || "+");
    }
    return { inputs, outputs, exprs };
  },

  getCppMatrixData(node) {
    const rows = Math.max(1, Math.min(8, parseInt(node?.matRows, 10) || 2));
    const cols = Math.max(1, Math.min(8, parseInt(node?.matCols, 10) || 2));
    const elemType = node?.matType === "double" ? "double" : "int";
    const src = Array.isArray(node?.matValues) ? node.matValues : [];
    const values = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        const existing = src[r]?.[c];
        if (existing !== undefined && existing !== null && String(existing) !== "") {
          row.push(String(existing));
        } else {
          row.push(r === c ? "1" : "0");
        }
      }
      values.push(row);
    }
    return { rows, cols, elemType, values };
  },

  // Uma variável que lousas mais antigas não mostravam como porta (veja parseCppIfVariables). Em um subfluxo, ela também
  // vai para o fim: as portas dele são numeradas em sequência
  isLateCppPort(node, portId) {
    const texts = {
      "cpp-if": () => this.getCppIfConfig(node).conditions, "cpp-switch": () => [this.getCppSwitchConfig(node).expr],
      "cpp-for": () => { const { init, cond, step } = this.getCppForConfig(node); return [init, cond, step]; },
      "cpp-while": () => [this.getCppWhileConfig(node).cond], "cpp-do-while": () => [this.getCppWhileConfig(node).cond]
    }[node?.type]?.();
    const label = texts && /^in_\d+$/.test(portId) && this.getNodeAnchors(node).find(a => a.kind === "in" && a.portId === portId)?.label;
    return Boolean(label) && !this.parseCppIfVariables(texts, true).includes(label);
  },

  parseCppIfVariables(conditions, spacedOnly = false) {
    const kw = new Set(["true", "false", "nullptr", "NULL", "and", "or", "not", "xor", "sizeof", "int", "float", "double", "bool", "char", "auto"]);
    const globals = this.getBoardCppGlobalVarNames();
    const vars = new Set();
    // Cada variável é uma porta, e a seta guarda o número da porta. Antes, o nome colado em um "-" ou ">" não era achado:
    // esses entram depois dos outros, para as setas das lousas salvas não trocarem de variável
    const spaced = /(?<![.\->])\b([A-Za-z_][A-Za-z0-9_]*)\b(?!\s*\()/g;
    const all = /(?<!\.|(?<!-)->)\b([A-Za-z_][A-Za-z0-9_]*)\b(?!\s*\()/g; // menos o que é parte de outro: p.x e p->x
    for (const re of spacedOnly ? [spaced] : [spaced, all]) {
      for (const cond of (conditions || [])) {
        const clean = String(cond || "")
          .replace(/"(?:[^"\\]|\\.)*"/g, " ")
          .replace(/'(?:[^'\\]|\\.)*'/g, " ");
        for (const [, id] of clean.matchAll(re)) if (!kw.has(id) && !globals.has(id)) vars.add(id);
      }
    }
    return [...vars];
  },

  getCppIfConfig(node) {
    const mode = (node?.ifMode === "if-else" || node?.ifMode === "if-else-if") ? node.ifMode : "if";
    let conditions = Array.isArray(node?.ifConditions) && node.ifConditions.length
      ? node.ifConditions.map(c => String(c ?? ""))
      : ["a > 0"];
    if (mode === "if-else-if" && conditions.length < 2) {
      conditions = [...conditions, "a == 0"];
    } else if (mode !== "if-else-if" && conditions.length > 1) {
      conditions = [conditions[0]];
    }
    const rawBodies = Array.isArray(node?.ifBodies) ? node.ifBodies : [];
    const bodies = conditions.map((_, i) => String(rawBodies[i] ?? ""));
    const elseBody = String(node?.ifElseBody ?? "");
    const vars = this.parseCppIfVariables(conditions);
    return { mode, conditions, bodies, elseBody, vars };
  },

  getCppSwitchConfig(node) {
    const expr = typeof node?.switchExpr === "string" && node.switchExpr.trim() ? node.switchExpr : "a";
    const hasDefault = node?.switchHasDefault !== false;
    const rawCases = Array.isArray(node?.switchCases) && node.switchCases.length
      ? node.switchCases
      : [{ value: "1", body: "" }, { value: "2", body: "" }];
    const cases = rawCases.map((c, idx) => ({
      value: String(c?.value ?? (idx + 1)),
      body: String(c?.body ?? "")
    }));
    const defaultBody = String(node?.switchDefaultBody ?? "");
    const vars = this.parseCppIfVariables([expr]);
    return { expr, hasDefault, cases, defaultBody, vars };
  },

  getCppForConfig(node) {
    const init = node?.forInit !== undefined ? String(node.forInit) : "int i = 0";
    const cond = node?.forCond !== undefined ? String(node.forCond) : "i < n";
    const step = node?.forStep !== undefined ? String(node.forStep) : "i++";
    const body = String(node?.forBody ?? "");
    const vars = this.parseCppForVariables(init, cond, step);
    return { init, cond, step, body, vars };
  },

  getCppWhileConfig(node) {
    const cond = node?.whileCond !== undefined ? String(node.whileCond) : "a > 0";
    const body = String(node?.whileBody ?? "");
    const vars = this.parseCppIfVariables([cond]);
    return { cond, body, vars };
  },

  parseCppForVariables(init, cond, step) {
    const localDeclared = new Set(["size_t", "ptrdiff_t", "long", "short", "unsigned", "signed", "const", "std", "cout", "cerr", "endl", "printf", "string"]);
    const declRe = /^\s*(?:const\s+)?(?:(?:unsigned|signed|long|short)\s+)*(?:int|long|short|size_t|ptrdiff_t|auto|double|float|char|bool)\s+(.+)$/;
    const cleanInit = String(init || "")
      .replace(/"(?:[^"\\]|\\.)*"/g, " ")
      .replace(/'(?:[^'\\]|\\.)*'/g, " ");
    const dm = cleanInit.match(declRe);
    let initRhsText = cleanInit;
    if (dm) {
      const rhsParts = [];
      this.splitCppTopLevel(dm[1], ",").forEach(part => {
        const eqIdx = part.indexOf("=");
        const lhs = (eqIdx >= 0 ? part.slice(0, eqIdx) : part).trim();
        const idM = lhs.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/);
        if (idM) localDeclared.add(idM[1]);
        if (eqIdx >= 0) rhsParts.push(part.slice(eqIdx + 1));
      });
      initRhsText = rhsParts.join(" ");
    }
    return this.parseCppIfVariables([initRhsText, cond, step]).filter(v => !localDeclared.has(v));
  },

  getCppRandomConfig(node) {
    const valType = node?.randType === "double" ? "double" : "int";
    const shapeMode = (node?.randShape === "vector" || node?.randShape === "matrix") ? node.randShape : "scalar";
    const min = node?.randMin !== undefined ? String(node.randMin) : "1";
    const max = node?.randMax !== undefined ? String(node.randMax) : "100";
    const size = Math.max(1, Math.min(100000, parseInt(node?.randSize ?? 5, 10) || 5));
    const rows = Math.max(1, Math.min(1000, parseInt(node?.randRows ?? 3, 10) || 3));
    const cols = Math.max(1, Math.min(1000, parseInt(node?.randCols ?? 3, 10) || 3));
    const cppType = shapeMode === "matrix"
      ? `vector<vector<${valType}>>`
      : (shapeMode === "vector" ? `vector<${valType}>` : valType);
    return { valType, shapeMode, min, max, size, rows, cols, cppType };
  },

  getCppCastConfig(node) {
    const allowed = ["int", "double", "string", "bool"];
    const targetType = allowed.includes(node?.castType) ? node.castType : "int";
    return { targetType };
  },

  getCppDelayConfig(node) {
    const unit = (node?.delayUnit === "s" || node?.delayUnit === "us") ? node.delayUnit : "ms";
    const rawVal = node?.delayValue !== undefined ? Number(node.delayValue) : 100;
    const val = Number.isFinite(rawVal) && rawVal >= 0 ? rawVal : 100;
    const us = Math.max(0, Math.round(unit === "s" ? val * 1000000 : (unit === "ms" ? val * 1000 : val)));
    return { val, unit, us };
  },

  getCppStringConfig(node) {
    const ops = ["concat", "length", "substr", "find", "replace", "upper", "lower", "trim", "reverse", "contains", "split", "at"];
    const op = ops.includes(node?.strOp) ? node.strOp : "concat";
    const arg1 = node?.strArg1 !== undefined ? String(node.strArg1) : (op === "substr" ? "0" : (op === "split" ? "," : ""));
    const arg2 = node?.strArg2 !== undefined ? String(node.strArg2) : (op === "substr" ? "5" : "");
    return { op, arg1, arg2, isTwoIn: op === "concat" };
  },

  toCppStringLiteral(s) {
    return `"${String(s ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t")}"`;
  },

  normalizeCppOpOperators(exprStr) {
    const clean = String(exprStr || "").replace(/[^+\-*/]/g, "");
    return clean || "+";
  },

  getCppOpDivisorIndices(exprStr, count) {
    if (count < 2) return [];
    const ops = this.normalizeCppOpOperators(exprStr);
    const perInputMode = ops.length >= count;
    const divs = [];
    for (let i = 1; i < count; i++) {
      const opIdx = perInputMode ? i : Math.min(i - 1, ops.length - 1);
      if (ops[opIdx] === "/") divs.push(i);
    }
    return divs;
  },

  buildCppOpExpression(exprStr, argExprs, useSafeDiv = false) {
    if (!argExprs.length) return "0";
    const ops = this.normalizeCppOpOperators(exprStr);
    if (argExprs.length === 1) {
      return ops[0] === "-" ? `(-(${argExprs[0]}))` : `(${argExprs[0]})`;
    }
    const perInputMode = ops.length >= argExprs.length;
    let acc = (perInputMode && ops[0] === "-") ? `(-(${argExprs[0]}))` : `(${argExprs[0]})`;
    for (let i = 1; i < argExprs.length; i++) {
      const opIdx = perInputMode ? i : Math.min(i - 1, ops.length - 1);
      const op = ops[opIdx] || "+";
      if (op === "/" && useSafeDiv) {
        acc = `pd_div_fast(${acc}, (${argExprs[i]}))`;
      } else {
        acc = `(${acc} ${op} (${argExprs[i]}))`;
      }
    }
    return acc;
  },

  parseCppLiteralValue(raw) {
    const s = String(raw ?? "").trim();
    if (!s || s === "?") return { kind: "unknown", raw: s };
    if (s === "true") return { kind: "bool", js: true, raw: "true" };
    if (s === "false") return { kind: "bool", js: false, raw: "false" };
    if (/^[-+]?\d+(?:\.\d+)?(?:[fFlLuU]*)$/.test(s)) {
      const num = Number(s.replace(/[fFlLuU]+$/, ""));
      if (Number.isFinite(num)) return { kind: "number", js: num, raw: String(num) };
    }
    if (/^"(?:[^"\\]|\\.)*"$/.test(s)) {
      return { kind: "string", js: s.slice(1, -1), raw: s };
    }
    if (/^'(?:[^'\\]|\\.)'$/.test(s)) {
      return { kind: "char", js: s.slice(1, -1), raw: s };
    }
    if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
      const inner = s.slice(1, -1).trim();
      if (!inner) return { kind: "vector", js: [], raw: s };
      const parts = this.splitCppTopLevel(inner, ",").map(p => p.trim()).filter(Boolean);
      const parsedParts = parts.map(p => this.parseCppLiteralValue(p));
      if (parsedParts.length && parsedParts.every(sub => sub.kind === "vector")) {
        return { kind: "matrix", js: parsedParts.map(sub => sub.js), raw: s };
      }
      const nums = [];
      for (const sub of parsedParts) {
        if (sub.kind !== "number" && sub.kind !== "bool") {
          return { kind: "expr", raw: s };
        }
        nums.push(Number(sub.js));
      }
      return { kind: "vector", js: nums, raw: s };
    }
    return { kind: "expr", raw: s };
  },

  findCppFoldRanges(code) {
    const src = String(code || "");
    const lineStarts = [0];
    for (let i = 0; i < src.length; i++) {
      if (src[i] === "\n") lineStarts.push(i + 1);
    }
    const lineOf = (idx) => {
      let lo = 0, hi = lineStarts.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lineStarts[mid] <= idx) lo = mid + 1;
        else hi = mid - 1;
      }
      return hi;
    };

    const ranges = new Map();
    const stack = [];
    let inStr = null, inSL = false, inML = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (inSL) { if (c === "\n") inSL = false; continue; }
      if (inML) { if (c === "*" && src[i + 1] === "/") { inML = false; i++; } continue; }
      if (inStr) {
        if (c === "\\") { i++; continue; }
        if (c === inStr) inStr = null;
        continue;
      }
      if (c === "/" && src[i + 1] === "/") { inSL = true; i++; continue; }
      if (c === "/" && src[i + 1] === "*") { inML = true; i++; continue; }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === "{") {
        stack.push({ openIdx: i, openLine: lineOf(i) });
      } else if (c === "}" && stack.length) {
        const top = stack.pop();
        const closeLine = lineOf(i);
        if (closeLine > top.openLine && !ranges.has(top.openLine)) {
          ranges.set(top.openLine, { type: "open", openIdx: top.openIdx, closeIdx: i });
        }
      }
    }

    const lines = src.split("\n");
    let foldIdx = 0;
    lines.forEach((ln, idx) => {
      if (/\{\s*\.\.\.\s*\}/.test(ln)) {
        ranges.set(idx, { type: "folded", foldOrder: foldIdx++ });
      }
    });
    return ranges;
  },

  buildCppFoldGutterHTML(node) {
    const code = String(node?.text || "");
    const lines = code.split("\n");
    const ranges = this.findCppFoldRanges(code);
    const showNums = node?.type === "cpp" && node?.cppLineNumbers === true;
    return lines.map((_, idx) => {
      const r = ranges.get(idx);
      const isFolded = r?.type === "folded";
      const foldBtn = r
        ? `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppFoldLine('${node.id}', ${idx})" title="${isFolded ? "Expandir bloco" : "Colapsar bloco"}" style="${showNums ? "width:12px;" : "width:100%; height:1.625em;"} display:flex; align-items:center; justify-content:center; border:none; background:transparent; padding:0; cursor:pointer; color:${isFolded ? "#38bdf8" : "#94a3b8"};">${isFolded ? "▸" : "▾"}</button>`
        : (showNums ? `<span style="width:12px;"></span>` : "");
      if (!showNums) {
        return r ? foldBtn : `<div style="height:1.625em;"></div>`;
      }
      return `<div style="height:1.625em;" class="flex items-center justify-end gap-0.5 tabular-nums text-[10px] leading-none"><span class="text-slate-400/90 dark:text-slate-500">${idx + 1}</span>${foldBtn}</div>`;
    }).join("");
  },

  syncCppFoldGutterScroll(nodeId, scrollTop) {
    const g = document.querySelector(`[data-cpp-fold-gutter="${nodeId}"]`);
    if (g) g.scrollTop = scrollTop;
  },

  toggleCppFoldLine(nodeId, lineIdx) {
    const node = this.nodeById(nodeId);
    if (!node) return;
    if (!Array.isArray(node.cppFoldedList)) node.cppFoldedList = [];
    const code = String(node.text || "");
    const ranges = this.findCppFoldRanges(code);
    const r = ranges.get(lineIdx);
    if (!r) return;

    if (r.type === "open") {
      const inner = code.slice(r.openIdx + 1, r.closeIdx);
      const before = code.slice(0, r.openIdx);
      const priorFolds = (before.match(/\{\s*\.\.\.\s*\}/g) || []).length;
      node.cppFoldedList.splice(priorFolds, 0, inner);
      node.text = before + "{ ... }" + code.slice(r.closeIdx + 1);
    } else if (r.type === "folded") {
      const inner = node.cppFoldedList[r.foldOrder];
      if (typeof inner === "string") {
        let seen = 0;
        node.text = code.replace(/\{\s*\.\.\.\s*\}/g, (full) => (seen++ === r.foldOrder ? `{${inner}}` : full));
        node.cppFoldedList.splice(r.foldOrder, 1);
      }
    }

    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  getExpandedCppCode(node) {
    let code = String(node?.text || "");
    const list = node?.cppFoldedList;
    if (!Array.isArray(list) || !list.length) return code;
    let idx = 0;
    return code.replace(/\{\s*\.\.\.\s*\}/g, (full) => (idx < list.length ? `{${list[idx++]}}` : full));
  },

  parseCppClassInfo(code) {
    const clean = String(code || "")
      .replace(/\/\/[^\n]*/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ");
    const m = clean.match(/\b(?:class|struct)\s+([A-Za-z_]\w*)/);
    if (!m) return { valid: false, name: "", filename: "" };
    return { valid: true, name: m[1], filename: `${m[1]}.hpp` };
  },

  getBoardCppStdin(preferredNodes = null) {
    const selStdin = Array.isArray(preferredNodes)
      ? preferredNodes.filter(n => n && n.type === "cpp-stdin")
      : [];
    const list = selStdin.length
      ? selStdin
      : (this.board?.nodes || []).filter(n => n.type === "cpp-stdin");
    const joined = list.map(n => String(n.text ?? "")).filter(t => t.trim().length > 0).join("\n");
    if (!joined) return "";
    return joined.endsWith("\n") ? joined : `${joined}\n`;
  },

  getAllBoardNodesFlat(nodes = null) {
    const rootNodes = nodes || this._groupStack?.[0]?.parentNodes || this.board?.nodes || [];
    const out = [];
    const walk = (list) => {
      if (!Array.isArray(list)) return;
      for (const n of list) {
        if (!n) continue;
        out.push(n);
        if ((n.type === "cpp-group" || n.type === "custom-shape") && Array.isArray(n.innerNodes)) {
          walk(n.innerNodes);
        }
      }
    };
    walk(rootNodes);
    return out;
  },

  getBoardCppGlobalCode() {
    const nodes = this.getAllBoardNodesFlat();
    const structs = nodes
      .filter(n => n.type === "cpp-struct")
      .map(n => String(n.text || "").trim())
      .filter(Boolean);
    const globals = nodes
      .filter(n => n.type === "cpp-global")
      .map(n => String(n.text || "").trim())
      .filter(Boolean);
    return [...structs, ...globals].join("\n\n");
  },

  getBoardCppGlobalVarNames() {
    const nodes = this.getAllBoardNodesFlat();
    const code = nodes
      .filter(n => n.type === "cpp-global")
      .map(n => String(n.text || "").trim())
      .filter(Boolean)
      .join("\n");
    if (!code) return new Set();
    return new Set(this.parseCppInputVariables(code).map(v => v.name).filter(Boolean));
  },

  refreshBoardCppGlobalDependents() {
    if (!this.board?.nodes) return;
    let portsChanged = false;
    this.board.nodes.forEach(n => {
      const portsEl = document.querySelector(`[data-cpp-ports="${n.id}"]`);
      if (!portsEl) return;
      if (n.type === "cpp-if") {
        portsEl.innerHTML = this.buildCppIfPortsHTML(n);
        portsChanged = true;
      } else if (n.type === "cpp-switch") {
        portsEl.innerHTML = this.buildCppSwitchPortsHTML(n);
        portsChanged = true;
      } else if (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while") {
        portsEl.innerHTML = this.buildCppLoopPortsHTML(n);
        portsChanged = true;
      }
    });
    if (portsChanged && this.syncBoundArrows()) this.renderSvgLayer();
  },

  getBoardCppClassFiles(lang = "cpp") {
    const files = {};
    const includeLines = [];
    const globalCode = this.getBoardCppGlobalCode();
    if (globalCode) {
      includeLines.push(`#include "PaperDashGlobals.hpp"`);
      files["PaperDashGlobals.hpp"] = [
        "#pragma once",
        "#ifdef __cplusplus",
        "#include <iostream>",
        "#include <vector>",
        "#include <stack>",
        "#include <queue>",
        "#include <deque>",
        "#include <string>",
        "#include <algorithm>",
        "#include <cmath>",
        "using namespace std;",
        "#else",
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "#include <stdbool.h>",
        "#endif",
        "",
        globalCode
      ].join("\n") + "\n";
    }
    if (lang === "c") return { files, includeLines };
    const seen = new Set();
    const nodes = this.getAllBoardNodesFlat();
    for (const n of nodes) {
      if (n.type !== "cpp-class") continue;
      const info = this.parseCppClassInfo(n.text || "");
      if (!info.valid || seen.has(info.filename)) continue;
      seen.add(info.filename);
      includeLines.push(`#include "${info.filename}"`);
      const body = this.getExpandedCppCode(n).trim();
      files[info.filename] = [
        "#pragma once",
        ...(globalCode ? [`#include "PaperDashGlobals.hpp"`] : []),
        "#include <iostream>",
        "#include <vector>",
        "#include <stack>",
        "#include <queue>",
        "#include <deque>",
        "#include <string>",
        "#include <algorithm>",
        "#include <cmath>",
        "using namespace std;",
        "",
        body
      ].join("\n") + "\n";
    }
    for (const n of nodes) {
      if (n.type !== "cpp-csv") continue;
      const csvText = String(n.text || "");
      if (csvText) {
        files[this.getSafeCppCsvFilename(n)] = csvText;
      }
    }
    return { files, includeLines };
  },

  getEffectiveCppIncludes(node, lang = "cpp") {
    const base = typeof node?.cppIncludes === "string"
      ? node.cppIncludes
      : this.getDefaultCppIncludes(lang);
    const { includeLines } = this.getBoardCppClassFiles(lang);
    if (!includeLines.length) return base;
    const missing = includeLines.filter(line => !base.includes(line));
    if (!missing.length) return base;
    return `${base.trimEnd()}\n${missing.join("\n")}`;
  },

  refreshOpenCppIncludesDOM() {
    if (!this.board?.nodes) return;
    this.board.nodes.filter(n => n.type === "cpp").forEach(n => {
      const lang = n.cppLang === "c" ? "c" : "cpp";
      const ta = document.querySelector(`[data-node-id="${n.id}"] textarea[oninput*="onCppIncludesInput"]`);
      if (ta) ta.value = this.getEffectiveCppIncludes(n, lang);
    });
  },

  getDefaultCppIncludes(lang = "cpp") {
    const base = lang === "c"
      ? `#include <stdio.h>\n#include <stdlib.h>`
      : `#include <iostream>\n#include <vector>\n#include <string>\n#include <algorithm>\nusing namespace std;`;
    const { includeLines } = this.getBoardCppClassFiles(lang);
    return includeLines.length ? `${base}\n${includeLines.join("\n")}` : base;
  },

  getCppNodeBorderStyle(node) {
    if (!node?.color || node.color === "neutral") return "";
    const isDark = document.documentElement.classList.contains("dark"), c = this.COLORS[node.color];
    const col = this.isHexColor(node.color) ? node.color : c && (isDark ? c.darkBorder : c.border);
    if (!col) return "";
    return `border: 2px solid ${col}; box-shadow: 0 8px 24px -4px ${col}55, 0 2px 8px -2px ${col}33;`;
  }
});
