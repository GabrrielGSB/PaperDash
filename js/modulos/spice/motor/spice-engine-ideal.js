/* =========================================================================
   SPICE Studio — spice-engine-ideal.js  (Passo 6.5 — Engine 3: Ideal MNA)
   Solver transiente MNA + Backward Euler em JS puro para visualização rápida
   de circuitos chaveados (estilo PSIM). Suporta V (DC/PULSE), R, C, L,
   diodo ideal 2 estados (D) e chave ideal controlada por tensão (S).
   Exposto em window.SpiceEngineIdeal (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const GON = 1e3;   // 1 mOhm
  const GOFF = 1e-9; // 1 GOhm
  const GMIN = 1e-12;

  function parseNum(str, fallback = 0) {
    if (typeof str === "number" && Number.isFinite(str)) return str;
    if (root.SpiceUtils?.parseSpiceNumber) {
      const v = root.SpiceUtils.parseSpiceNumber(String(str ?? ""));
      if (Number.isFinite(v)) return v;
    }
    const m = String(str ?? "").trim().match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)(meg|mil|[tgkmunpf])?/i);
    if (!m) return fallback;
    const base = parseFloat(m[1]);
    const suf = (m[2] || "").toLowerCase();
    const mult = {
      t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6,
      m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15
    }[suf] || 1;
    return base * mult;
  }

  function evalPulse(p, t) {
    const { v1, v2, td, tr, tf, pw, per } = p;
    if (t < td) return v1;
    let tt = t - td;
    if (per > 0) tt = tt % per;
    if (tr > 0 && tt < tr) return v1 + (v2 - v1) * (tt / tr);
    if (tt < tr + pw) return v2;
    if (tf > 0 && tt < tr + pw + tf) return v2 + (v1 - v2) * ((tt - tr - pw) / tf);
    return v1;
  }

  function parseVSource(rest) {
    const s = rest.trim();
    const pulseMatch = s.match(/PULSE\s*\(([^)]+)\)/i);
    if (pulseMatch) {
      const parts = pulseMatch[1].trim().split(/[\s,]+/).map(x => parseNum(x, 0));
      return {
        type: "pulse",
        v1: parts[0] ?? 0,
        v2: parts[1] ?? 5,
        td: parts[2] ?? 0,
        tr: parts[3] ?? 1e-9,
        tf: parts[4] ?? 1e-9,
        pw: parts[5] ?? 1e-3,
        per: parts[6] ?? 2e-3
      };
    }
    const dcMatch = s.match(/(?:DC\s+)?([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?(?:meg|mil|[tgkmunpf])?)/i);
    return { type: "dc", value: dcMatch ? parseNum(dcMatch[1], 0) : 0 };
  }

  function parseNetlist(netlist) {
    const elements = [];
    let tstep = 1e-5;
    let tstop = 5e-3;
    let vtDefault = 0.5;
    const nodeNames = new Set();

    const lines = String(netlist || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line || line.startsWith("*")) continue;
      // Ignora primeiro comentário/título se não começar com elemento nem diretiva
      if (i === 0 && !/^[vrcldsVRCLDS.]/.test(line)) continue;
      const semi = line.indexOf(";");
      if (semi >= 0) line = line.slice(0, semi).trim();
      if (!line) continue;

      if (line.startsWith(".")) {
        const low = line.toLowerCase();
        if (low.startsWith(".tran")) {
          const toks = line.split(/\s+/);
          if (toks.length >= 3) {
            tstep = parseNum(toks[1], 1e-5);
            tstop = parseNum(toks[2], 5e-3);
          } else if (toks.length === 2) {
            tstop = parseNum(toks[1], 5e-3);
            tstep = tstop / 500;
          }
        } else if (low.startsWith(".model") && /\bsw\s*\(/i.test(line)) {
          const m = line.match(/\bvt\s*=\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/i);
          if (m) vtDefault = parseFloat(m[1]);
        }
        continue;
      }

      const toks = line.split(/\s+/);
      const name = toks[0];
      const ch = name[0].toUpperCase();
      if (ch === "R" && toks.length >= 4) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2);
        elements.push({ kind: "R", name, n1, n2, value: Math.max(1e-9, parseNum(toks[3], 1000)) });
      } else if (ch === "C" && toks.length >= 4) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2);
        elements.push({ kind: "C", name, n1, n2, value: Math.max(1e-15, parseNum(toks[3], 1e-6)), vPrev: 0 });
      } else if (ch === "L" && toks.length >= 4) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2);
        elements.push({ kind: "L", name, n1, n2, value: Math.max(1e-12, parseNum(toks[3], 1e-3)), iPrev: 0 });
      } else if (ch === "V" && toks.length >= 4) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2);
        const src = parseVSource(toks.slice(3).join(" "));
        elements.push({ kind: "V", name, n1, n2, src });
      } else if (ch === "D" && toks.length >= 3) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2);
        elements.push({ kind: "D", name, n1, n2, on: false });
      } else if (ch === "S" && toks.length >= 5) {
        const n1 = toks[1].toLowerCase(), n2 = toks[2].toLowerCase();
        const nc1 = toks[3].toLowerCase(), nc2 = toks[4].toLowerCase();
        nodeNames.add(n1); nodeNames.add(n2); nodeNames.add(nc1); nodeNames.add(nc2);
        elements.push({ kind: "S", name, n1, n2, nc1, nc2, vt: vtDefault, on: false });
      }
    }

    nodeNames.delete("0");
    nodeNames.delete("gnd");
    const nodeList = Array.from(nodeNames);
    const nodeIndex = new Map();
    nodeList.forEach((nm, idx) => nodeIndex.set(nm, idx + 1)); // 0 = terra
    const idxOf = (nm) => (nm === "0" || nm === "gnd" ? 0 : (nodeIndex.get(nm) || 0));

    return { elements, nodeList, idxOf, tstep: Math.max(1e-12, tstep), tstop: Math.max(1e-12, tstop) };
  }

  function solveLinear(A, b, n) {
    // Eliminação Gaussiana com pivoteamento parcial
    const M = new Array(n);
    for (let i = 0; i < n; i++) {
      const row = new Float64Array(n + 1);
      for (let j = 0; j < n; j++) row[j] = A[i][j];
      row[n] = b[i];
      M[i] = row;
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxAbs = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(M[r][col]);
        if (v > maxAbs) { maxAbs = v; pivotRow = r; }
      }
      if (maxAbs < 1e-18) continue;
      if (pivotRow !== col) {
        const tmp = M[col]; M[col] = M[pivotRow]; M[pivotRow] = tmp;
      }
      const piv = M[col][col];
      for (let r = col + 1; r < n; r++) {
        const factor = M[r][col] / piv;
        if (factor === 0) continue;
        M[r][col] = 0;
        for (let c = col + 1; c <= n; c++) M[r][c] -= factor * M[col][c];
      }
    }

    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = M[i][n];
      for (let j = i + 1; j < n; j++) sum -= M[i][j] * x[j];
      x[i] = Math.abs(M[i][i]) > 1e-18 ? sum / M[i][i] : 0;
    }
    return x;
  }

  function stampG(A, n1, n2, g) {
    if (n1 > 0) A[n1 - 1][n1 - 1] += g;
    if (n2 > 0) A[n2 - 1][n2 - 1] += g;
    if (n1 > 0 && n2 > 0) {
      A[n1 - 1][n2 - 1] -= g;
      A[n2 - 1][n1 - 1] -= g;
    }
  }

  function stampI(b, n1, n2, iVal) {
    // Corrente saindo de n1 para n2
    if (n1 > 0) b[n1 - 1] -= iVal;
    if (n2 > 0) b[n2 - 1] += iVal;
  }

  function run(req) {
    const t0 = (typeof performance !== "undefined" ? performance.now() : Date.now());
    const parsed = parseNetlist(req?.netlist || "");
    const { elements, nodeList, idxOf, tstep, tstop } = parsed;

    const vSources = elements.filter(e => e.kind === "V");
    const inductors = elements.filter(e => e.kind === "L");
    const numNodes = nodeList.length;
    const size = numNodes + vSources.length + inductors.length;

    if (numNodes === 0 || size === 0) {
      return {
        ok: false,
        engineUsed: "ideal-mna",
        plots: [],
        log: "Nenhum nó não-terra encontrado no netlist.",
        warnings: [],
        errors: [{ code: "EMPTY_CIRCUIT", message: "Circuito vazio ou sem nó 0.", hint: "Adicione componentes e referência 0.", raw: "" }],
        stats: { elapsedMs: 0, totalPoints: 0, truncated: false }
      };
    }

    const vIdx = new Map();
    vSources.forEach((v, i) => vIdx.set(v, numNodes + i));
    const lIdx = new Map();
    inductors.forEach((l, i) => lIdx.set(l, numNodes + vSources.length + i));

    const maxSteps = Math.min(req?.options?.maxPoints || 100000, Math.max(10, Math.ceil(tstop / tstep) + 1));
    const dt = tstop / (maxSteps - 1);

    const xData = new Float64Array(maxSteps);
    const nodeTraces = nodeList.map(() => new Float64Array(maxSteps));
    const vCurrentTraces = vSources.map(() => new Float64Array(maxSteps));
    const lCurrentTraces = inductors.map(() => new Float64Array(maxSteps));

    const A = new Array(size);
    for (let i = 0; i < size; i++) A[i] = new Float64Array(size);
    const b = new Float64Array(size);

    for (let k = 0; k < maxSteps; k++) {
      const t = k * dt;
      xData[k] = t;
      let sol = null;

      // 2 iterações de atualização de estado para chaves/diodos ideais
      for (let iter = 0; iter < 2; iter++) {
        for (let r = 0; r < size; r++) {
          A[r].fill(0);
          b[r] = 0;
        }
        for (let n = 0; n < numNodes; n++) A[n][n] += GMIN;

        for (const el of elements) {
          const n1 = idxOf(el.n1);
          const n2 = idxOf(el.n2);
          if (el.kind === "R") {
            stampG(A, n1, n2, 1 / el.value);
          } else if (el.kind === "C") {
            const gEq = el.value / dt;
            stampG(A, n1, n2, gEq);
            // Companion Backward Euler: i_C = gEq*(v - vPrev) => fonte em paralelo gEq*vPrev de n2->n1
            stampI(b, n1, n2, -gEq * el.vPrev);
          } else if (el.kind === "L") {
            const row = lIdx.get(el);
            if (n1 > 0) { A[n1 - 1][row] += 1; A[row][n1 - 1] += 1; }
            if (n2 > 0) { A[n2 - 1][row] -= 1; A[row][n2 - 1] -= 1; }
            A[row][row] -= el.value / dt;
            b[row] -= (el.value / dt) * el.iPrev;
          } else if (el.kind === "V") {
            const row = vIdx.get(el);
            const vVal = el.src.type === "pulse" ? evalPulse(el.src, t) : el.src.value;
            if (n1 > 0) { A[n1 - 1][row] += 1; A[row][n1 - 1] += 1; }
            if (n2 > 0) { A[n2 - 1][row] -= 1; A[row][n2 - 1] -= 1; }
            b[row] += vVal;
          } else if (el.kind === "D") {
            stampG(A, n1, n2, el.on ? GON : GOFF);
          } else if (el.kind === "S") {
            stampG(A, n1, n2, el.on ? GON : GOFF);
          }
        }

        sol = solveLinear(A, b, size);

        // Atualiza estados discretos de D e S
        let changed = false;
        for (const el of elements) {
          const n1 = idxOf(el.n1), n2 = idxOf(el.n2);
          const v1 = n1 > 0 ? sol[n1 - 1] : 0;
          const v2 = n2 > 0 ? sol[n2 - 1] : 0;
          if (el.kind === "D") {
            const nextOn = (v1 - v2) > 0;
            if (nextOn !== el.on) { el.on = nextOn; changed = true; }
          } else if (el.kind === "S") {
            const nc1 = idxOf(el.nc1), nc2 = idxOf(el.nc2);
            const vc = (nc1 > 0 ? sol[nc1 - 1] : 0) - (nc2 > 0 ? sol[nc2 - 1] : 0);
            const nextOn = vc > el.vt;
            if (nextOn !== el.on) { el.on = nextOn; changed = true; }
          }
        }
        if (!changed) break;
      }

      // Atualiza memória de C e L e salva amostras
      for (const el of elements) {
        const n1 = idxOf(el.n1), n2 = idxOf(el.n2);
        const v1 = n1 > 0 ? sol[n1 - 1] : 0;
        const v2 = n2 > 0 ? sol[n2 - 1] : 0;
        if (el.kind === "C") el.vPrev = v1 - v2;
        else if (el.kind === "L") el.iPrev = sol[lIdx.get(el)];
      }

      for (let i = 0; i < numNodes; i++) nodeTraces[i][k] = sol[i];
      for (let i = 0; i < vSources.length; i++) vCurrentTraces[i][k] = sol[vIdx.get(vSources[i])];
      for (let i = 0; i < inductors.length; i++) lCurrentTraces[i][k] = sol[lIdx.get(inductors[i])];
    }

    const traces = {};
    nodeList.forEach((nm, i) => {
      const key = `v(${nm})`;
      traces[key] = { name: key, displayName: `V(${nm})`, unit: "V", data: nodeTraces[i] };
    });
    vSources.forEach((v, i) => {
      const key = `i(${v.name.toLowerCase()})`;
      traces[key] = { name: key, displayName: `I(${v.name})`, unit: "A", data: vCurrentTraces[i] };
    });
    inductors.forEach((l, i) => {
      const key = `i(${l.name.toLowerCase()})`;
      traces[key] = { name: key, displayName: `I(${l.name})`, unit: "A", data: lCurrentTraces[i] };
    });

    const elapsedMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;

    return {
      ok: true,
      engineUsed: "ideal-mna",
      plots: [{
        id: "plot_0",
        title: "Ideal MNA Transient",
        plotName: "Transient Analysis (Ideal MNA)",
        kind: "tran",
        isComplex: false,
        xName: "time",
        xUnit: "s",
        xData,
        traces
      }],
      log: `Ideal MNA concluído: ${maxSteps} passos (dt=${dt.toExponential(2)} s), ${numNodes} nós, ${elements.length} elementos.`,
      warnings: [],
      errors: [],
      stats: { elapsedMs, totalPoints: maxSteps, truncated: false }
    };
  }

  const api = { run, parseNetlist };
  root.SpiceEngineIdeal = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
