/* =========================================================================
   SPICE Studio — spice-utils.js
   Fundação sem DOM: números SPICE, formatação SI, fase, expressões de
   traço (sem eval/new Function), estatísticas e FFT.
   Exposto em window.SpiceUtils (e em module.exports, para testes em Node).
========================================================================= */
(function (root) {
  "use strict";

  /* ---------------------------------------------------------------------
     1. parseSpiceNumber / detectAmbiguousUnit
  --------------------------------------------------------------------- */
  const NUM_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zµμΩ%]*)/i;

  // Retorna o multiplicador de um sufixo SPICE (texto após o número) ou 1 se não houver.
  function suffixMultiplier(suffix) {
    const s = String(suffix || "").toLowerCase();
    if (!s) return 1;
    if (s.startsWith("meg")) return 1e6;
    if (s.startsWith("mil")) return 25.4e-6;
    switch (s[0]) {
      case "t": return 1e12;
      case "g": return 1e9;
      case "k": return 1e3;
      case "m": return 1e-3;
      case "u": case "µ": case "μ": return 1e-6;
      case "n": return 1e-9;
      case "p": return 1e-12;
      case "f": return 1e-15;
      default: return 1; // unidade pura (V, A, Hz, Ohm...) — ignorada
    }
  }

  function parseSpiceNumber(str) {
    if (typeof str === "number") return str;
    if (str == null) return NaN;
    const m = NUM_RE.exec(String(str).trim());
    if (!m) return NaN;
    const base = parseFloat(m[1]);
    if (!isFinite(base)) return NaN;
    return base * suffixMultiplier(m[2]);
  }

  // Detecta a armadilha clássica: "M"/"m" em SPICE = mili, não mega.
  // kind: "resistor" | "capacitor" | "inductor" | "frequency" | "generic"
  function detectAmbiguousUnit(valueStr, kind) {
    const raw = String(valueStr == null ? "" : valueStr).trim();
    const m = NUM_RE.exec(raw);
    if (!m) return null;
    const suf = m[2].toLowerCase();
    const isMilli = suf.startsWith("m") && !suf.startsWith("meg") && !suf.startsWith("mil");
    if (!isMilli) return null;
    const value = parseSpiceNumber(raw);
    const shown = m[1] + m[2].slice(0, 1);
    if (kind === "resistor") {
      return {
        code: "RES_MILLI",
        message: `${shown} em SPICE = ${formatSI(value, "Ω")}. Para megaohm use ${m[1]}MEG.`
      };
    }
    if (kind === "frequency") {
      return {
        code: "FREQ_MILLI",
        message: `${shown} em SPICE = ${formatSI(value, "Hz")}. Para megahertz use ${m[1]}MEG.`
      };
    }
    return null;
  }

  /* ---------------------------------------------------------------------
     2. formatSI
  --------------------------------------------------------------------- */
  const SI_PREFIXES = ["f", "p", "n", "µ", "m", "", "k", "M", "G", "T"]; // índice 5 = 10^0

  function formatSI(value, unit = "", digits = 3) {
    if (typeof value !== "number" || isNaN(value)) return "—";
    if (!isFinite(value)) return (value < 0 ? "-∞" : "∞") + (unit ? " " + unit : "");
    if (value === 0) return unit ? "0 " + unit : "0";
    const abs = Math.abs(value);
    let idx = Math.floor(Math.floor(Math.log10(abs)) / 3); // grupo de 3 casas
    idx = Math.max(-5, Math.min(4, idx));
    let scaled = Number((value / Math.pow(10, idx * 3)).toPrecision(digits));
    if (Math.abs(scaled) >= 1000 && idx < 4) { // ex.: 999.96 → 1000 → vira 1 k
      idx += 1;
      scaled = Number((value / Math.pow(10, idx * 3)).toPrecision(digits));
    }
    const prefix = SI_PREFIXES[idx + 5];
    const tail = prefix + unit;
    return tail ? `${scaled} ${tail}` : String(scaled);
  }

  /* ---------------------------------------------------------------------
     3. unwrapPhaseDeg
  --------------------------------------------------------------------- */
  function unwrapPhaseDeg(phasesDeg) {
    const n = phasesDeg.length;
    const out = new Float64Array(n);
    if (!n) return out;
    out[0] = phasesDeg[0];
    let offset = 0;
    for (let i = 1; i < n; i++) {
      const d = phasesDeg[i] - phasesDeg[i - 1];
      if (isFinite(d)) offset -= 360 * Math.round(d / 360);
      out[i] = phasesDeg[i] + offset;
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     4. Expressões de traço — tokenizador + Shunting-Yard (RPN), sem eval
  --------------------------------------------------------------------- */
  const FUNCS = new Set(["abs", "sqrt", "sin", "cos", "log10", "ln", "db", "mag", "ph", "re", "im"]);
  const REF_FUNCS = new Set(["v", "i", "p", "ic", "id"]);
  const CONSTS = { pi: Math.PI, e: Math.E };
  const PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "neg": 3, "^": 4 };
  const RIGHT_ASSOC = new Set(["^", "neg"]);

  function normRef(s) { return s.replace(/\s+/g, "").toLowerCase(); }

  function tokenizeExpr(expr) {
    const s = String(expr);
    const tokens = [];
    let i = 0;
    const prevIsValue = () => {
      const t = tokens[tokens.length - 1];
      return !!t && (t.t === "num" || t.t === "ref" || t.t === "refdiff" || t.t === ")" || t.t === "const");
    };
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }

      // número (com sufixo SPICE opcional colado: 1k, 10u, 2meg)
      if (/[0-9.]/.test(c)) {
        const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[a-zµμ]*/i.exec(s.slice(i));
        if (!m) throw new Error(`Número inválido em "${s.slice(i, i + 8)}"`);
        const val = parseSpiceNumber(m[0]);
        if (isNaN(val)) throw new Error(`Número inválido: ${m[0]}`);
        tokens.push({ t: "num", v: val });
        i += m[0].length;
        continue;
      }

      // @r1[i]
      if (c === "@") {
        const end = s.indexOf("]", i);
        if (end < 0) throw new Error("Referência '@' sem ']'");
        tokens.push({ t: "ref", name: normRef(s.slice(i, end + 1)) });
        i = end + 1;
        continue;
      }

      // identificador
      if (/[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_][A-Za-z0-9_.:$#]*/.exec(s.slice(i));
        const name = m[0].toLowerCase();
        let j = i + m[0].length;
        let k = j;
        while (k < s.length && /\s/.test(s[k])) k++;
        const hasParen = s[k] === "(";
        if (hasParen && REF_FUNCS.has(name)) {
          const close = s.indexOf(")", k);
          if (close < 0) throw new Error(`Faltou ')' em ${name}(`);
          const args = s.slice(k + 1, close).split(",").map(a => a.trim().toLowerCase());
          if (args.length < 1 || args.length > 2 || args.some(a => !a)) throw new Error(`Argumentos inválidos em ${name}(...)`);
          tokens.push({ t: "ref", name: `${name}(${args[0]})` });
          if (args.length === 2) {
            // v(a,b) = v(a) - v(b)
            tokens.push({ t: "refdiff", name: `${name}(${args[1]})` });
          }
          i = close + 1;
          continue;
        }
        if (hasParen && FUNCS.has(name)) {
          tokens.push({ t: "func", name });
          i = j; // o '(' será lido a seguir
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(CONSTS, name) && !hasParen) {
          tokens.push({ t: "const", v: CONSTS[name] });
          i = j;
          continue;
        }
        throw new Error(`Identificador desconhecido: "${m[0]}"`);
      }

      if (c === "(") { tokens.push({ t: "(" }); i++; continue; }
      if (c === ")") { tokens.push({ t: ")" }); i++; continue; }
      if (c === "+" || c === "-") {
        if (prevIsValue()) tokens.push({ t: "op", v: c });
        else if (c === "-") tokens.push({ t: "op", v: "neg" });
        // '+' unário é ignorado
        i++;
        continue;
      }
      if (c === "*" || c === "/" || c === "^") { tokens.push({ t: "op", v: c }); i++; continue; }
      throw new Error(`Caractere inesperado: "${c}"`);
    }
    return tokens;
  }

  // Retorna { rpn: [...], refs: [nomes únicos], source }
  function compileTraceExpr(expr) {
    const tokens = tokenizeExpr(expr);
    if (!tokens.length) throw new Error("Expressão vazia");
    const out = [];
    const stack = [];
    const refs = new Set();

    const pushRef = (name) => { refs.add(name); out.push({ t: "ref", name }); };

    for (let idx = 0; idx < tokens.length; idx++) {
      const tk = tokens[idx];
      switch (tk.t) {
        case "num": case "const": out.push({ t: "num", v: tk.v }); break;
        case "ref": pushRef(tk.name); break;
        case "refdiff": pushRef(tk.name); out.push({ t: "op", v: "-" }); break;
        case "func": stack.push(tk); break;
        case "op": {
          const o = tk.v;
          if (!RIGHT_ASSOC.has(o) || o === "^") {
            while (stack.length) {
              const top = stack[stack.length - 1];
              if (top.t !== "op") break;
              const pt = PREC[top.v], po = PREC[o];
              if (pt > po || (pt === po && !RIGHT_ASSOC.has(o))) out.push(stack.pop());
              else break;
            }
          }
          // 'neg' é prefixo: empilha sem desempilhar nada
          stack.push(tk);
          break;
        }
        case "(": stack.push(tk); break;
        case ")": {
          let found = false;
          while (stack.length) {
            const top = stack.pop();
            if (top.t === "(") { found = true; break; }
            out.push(top);
          }
          if (!found) throw new Error("Parêntese ')' sem '('");
          if (stack.length && stack[stack.length - 1].t === "func") out.push(stack.pop());
          break;
        }
        default: throw new Error("Token inesperado");
      }
    }
    while (stack.length) {
      const top = stack.pop();
      if (top.t === "(") throw new Error("Parêntese '(' sem ')'");
      out.push(top);
    }

    // validação de aridade simulando a pilha
    let depth = 0;
    for (const tk of out) {
      if (tk.t === "num" || tk.t === "ref") depth++;
      else if (tk.t === "func" || (tk.t === "op" && tk.v === "neg")) { if (depth < 1) throw new Error("Expressão malformada"); }
      else if (tk.t === "op") { if (depth < 2) throw new Error("Expressão malformada"); depth--; }
    }
    if (depth !== 1) throw new Error("Expressão malformada");

    return { rpn: out, refs: [...refs], source: String(expr) };
  }

  // resolve(refName) → ArrayLike (real) | { re: ArrayLike, im: ArrayLike|null } | null
  // Retorna { re: Float64Array, im: Float64Array|null }
  function evalTraceExpr(compiled, resolve, nHint) {
    const c = typeof compiled === "string" ? compileTraceExpr(compiled) : compiled;
    const vars = {};
    let n = 0;
    for (const name of c.refs) {
      const r = resolve(name);
      if (!r) throw new Error(`Traço desconhecido: ${name}`);
      const re = r.re || r;
      const im = r.re ? (r.im || null) : null;
      vars[name] = { re, im };
      if (!n) n = re.length;
      else if (re.length !== n) throw new Error(`Tamanhos diferentes em ${name}`);
    }
    if (!c.refs.length) n = nHint || 1;

    const rpn = c.rpn;
    const reS = new Float64Array(rpn.length + 2);
    const imS = new Float64Array(rpn.length + 2);
    const outRe = new Float64Array(n);
    const outIm = new Float64Array(n);
    let anyIm = false;

    for (let p = 0; p < n; p++) {
      let sp = 0;
      for (let k = 0; k < rpn.length; k++) {
        const tk = rpn[k];
        if (tk.t === "num") { reS[sp] = tk.v; imS[sp] = 0; sp++; continue; }
        if (tk.t === "ref") {
          const v = vars[tk.name];
          reS[sp] = v.re[p]; imS[sp] = v.im ? v.im[p] : 0; sp++;
          continue;
        }
        if (tk.t === "op" && tk.v !== "neg") {
          const br = reS[sp - 1], bi = imS[sp - 1];
          const ar = reS[sp - 2], ai = imS[sp - 2];
          sp--;
          let rr, ri = 0;
          switch (tk.v) {
            case "+": rr = ar + br; ri = ai + bi; break;
            case "-": rr = ar - br; ri = ai - bi; break;
            case "*": rr = ar * br - ai * bi; ri = ar * bi + ai * br; break;
            case "/":
              if (bi === 0 && ai === 0) { rr = ar / br; }
              else { const d = br * br + bi * bi; rr = (ar * br + ai * bi) / d; ri = (ai * br - ar * bi) / d; }
              break;
            case "^":
              if (ai === 0 && bi === 0) { rr = Math.pow(ar, br); }
              else {
                // z^w = exp(w * ln z)
                const lr = Math.log(Math.hypot(ar, ai)), th = Math.atan2(ai, ar);
                const er = br * lr - bi * th, ei = br * th + bi * lr;
                const mag = Math.exp(er);
                rr = mag * Math.cos(ei); ri = mag * Math.sin(ei);
              }
              break;
          }
          reS[sp - 1] = rr; imS[sp - 1] = ri;
          continue;
        }
        if (tk.t === "op") { reS[sp - 1] = -reS[sp - 1]; imS[sp - 1] = -imS[sp - 1]; continue; }
        // função de 1 argumento
        const xr = reS[sp - 1], xi = imS[sp - 1];
        let rr, ri = 0;
        switch (tk.name) {
          case "abs": case "mag": rr = Math.hypot(xr, xi); break;
          case "re": rr = xr; break;
          case "im": rr = xi; break;
          case "ph": rr = Math.atan2(xi, xr) * 180 / Math.PI; break;
          case "db": rr = 20 * Math.log10(Math.hypot(xr, xi)); break;
          case "sqrt":
            if (xi === 0 && xr >= 0) rr = Math.sqrt(xr);
            else { const r = Math.sqrt(Math.hypot(xr, xi)), th = Math.atan2(xi, xr) / 2; rr = r * Math.cos(th); ri = r * Math.sin(th); }
            break;
          case "sin":
            if (xi === 0) rr = Math.sin(xr);
            else { rr = Math.sin(xr) * Math.cosh(xi); ri = Math.cos(xr) * Math.sinh(xi); }
            break;
          case "cos":
            if (xi === 0) rr = Math.cos(xr);
            else { rr = Math.cos(xr) * Math.cosh(xi); ri = -Math.sin(xr) * Math.sinh(xi); }
            break;
          case "log10": case "ln": {
            const k10 = tk.name === "log10" ? Math.LN10 : 1;
            if (xi === 0 && xr > 0) rr = Math.log(xr) / k10;
            else { rr = Math.log(Math.hypot(xr, xi)) / k10; ri = Math.atan2(xi, xr) / k10; }
            break;
          }
        }
        reS[sp - 1] = rr; imS[sp - 1] = ri;
      }
      outRe[p] = reS[0];
      outIm[p] = imS[0];
      if (outIm[p] !== 0) anyIm = true;
    }
    return { re: outRe, im: anyIm ? outIm : null };
  }

  /* ---------------------------------------------------------------------
     5. computeSignalStats — integração exata sobre passo variável
  --------------------------------------------------------------------- */
  // Retorna a lista de segmentos [x0,y0,x1,y1] recortados a [a,b] com interpolação linear.
  function clipSegments(x, y, a, b) {
    const segs = [];
    for (let i = 1; i < x.length; i++) {
      let x0 = x[i - 1], y0 = y[i - 1], x1 = x[i], y1 = y[i];
      if (!(x1 > x0)) continue;
      if (x1 <= a || x0 >= b) continue;
      if (x0 < a) { y0 = y0 + (y1 - y0) * (a - x0) / (x1 - x0); x0 = a; }
      if (x1 > b) { y1 = y0 + (y1 - y0) * (b - x0) / (x1 - x0); x1 = b; }
      if (x1 > x0) segs.push([x0, y0, x1, y1]);
    }
    return segs;
  }

  function computeSignalStats(x, y, xMin, xMax) {
    const n = Math.min(x.length, y.length);
    const empty = { mean: NaN, rms: NaN, min: NaN, max: NaN, pkPk: NaN, crossingFreq: null, duration: 0, n: 0 };
    if (!n) return empty;
    const a = (xMin == null || !isFinite(xMin)) ? x[0] : Math.max(xMin, x[0]);
    const b = (xMax == null || !isFinite(xMax)) ? x[n - 1] : Math.min(xMax, x[n - 1]);
    if (!(b > a)) {
      // janela degenerada: amostra única
      let k = 0;
      for (let i = 0; i < n; i++) if (Math.abs(x[i] - a) < Math.abs(x[k] - a)) k = i;
      const v = y[k];
      return { mean: v, rms: Math.abs(v), min: v, max: v, pkPk: 0, crossingFreq: null, duration: 0, n: 1 };
    }
    const segs = clipSegments(x, y, a, b);
    if (!segs.length) return empty;

    let area = 0, area2 = 0, mn = Infinity, mx = -Infinity;
    for (const [x0, y0, x1, y1] of segs) {
      const dx = x1 - x0;
      area += 0.5 * (y0 + y1) * dx;                 // trapézio (exato p/ interpolação linear)
      area2 += (y0 * y0 + y0 * y1 + y1 * y1) / 3 * dx; // ∫ y² exato p/ y linear no segmento
      if (y0 < mn) mn = y0; if (y1 < mn) mn = y1;
      if (y0 > mx) mx = y0; if (y1 > mx) mx = y1;
    }
    const span = segs[segs.length - 1][2] - segs[0][0];
    const mean = area / span;
    const rms = Math.sqrt(Math.max(0, area2 / span));

    // frequência por cruzamentos ascendentes do nível médio
    const cross = [];
    for (const [x0, y0, x1, y1] of segs) {
      if (y0 < mean && y1 >= mean) cross.push(x0 + (mean - y0) / (y1 - y0) * (x1 - x0));
    }
    let crossingFreq = null;
    if (cross.length >= 2 && cross[cross.length - 1] > cross[0]) {
      crossingFreq = (cross.length - 1) / (cross[cross.length - 1] - cross[0]);
    }
    return { mean, rms, min: mn, max: mx, pkPk: mx - mn, crossingFreq, duration: span, n: segs.length + 1 };
  }

  /* ---------------------------------------------------------------------
     6. computeFFT — reamostragem uniforme + Hann + Cooley-Tukey radix-2
  --------------------------------------------------------------------- */
  function nextPow2Clamped(n) {
    let p = 256;
    while (p < n && p < 16384) p <<= 1;
    return p;
  }

  function fftInPlace(re, im) {
    const N = re.length;
    // bit-reversal
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    const cosT = new Float64Array(N >> 1), sinT = new Float64Array(N >> 1);
    for (let k = 0; k < (N >> 1); k++) {
      cosT[k] = Math.cos(2 * Math.PI * k / N);
      sinT[k] = -Math.sin(2 * Math.PI * k / N);
    }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1, step = N / len;
      for (let i = 0; i < N; i += len) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const wr = cosT[t], wi = sinT[t];
          const ur = re[i + k], ui = im[i + k];
          const xr = re[i + k + half], xi = im[i + k + half];
          const vr = xr * wr - xi * wi, vi = xr * wi + xi * wr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + half] = ur - vr; im[i + k + half] = ui - vi;
        }
      }
    }
  }

  function computeFFT(x, y, xMin, xMax, nSamples = 4096, opts = {}) {
    const n = Math.min(x.length, y.length);
    if (n < 2) throw new Error("FFT precisa de ao menos 2 pontos");
    const a = (xMin == null || !isFinite(xMin)) ? x[0] : Math.max(xMin, x[0]);
    const b = (xMax == null || !isFinite(xMax)) ? x[n - 1] : Math.min(xMax, x[n - 1]);
    if (!(b > a)) throw new Error("Janela de FFT inválida");

    const N = nextPow2Clamped(nSamples);
    const dt = (b - a) / N; // [a, b): sem repetir o ponto final
    const re = new Float64Array(N), im = new Float64Array(N);

    // reamostragem linear em grade uniforme
    let seg = 1;
    for (let k = 0; k < N; k++) {
      const t = a + k * dt;
      while (seg < n - 1 && x[seg] < t) seg++;
      const x0 = x[seg - 1], x1 = x[seg];
      const f = x1 > x0 ? Math.min(1, Math.max(0, (t - x0) / (x1 - x0))) : 0;
      re[k] = y[seg - 1] + (y[seg] - y[seg - 1]) * f;
    }
    // janela Hann periódica, com correção de amplitude 2.0
    for (let k = 0; k < N; k++) re[k] *= 0.5 * (1 - Math.cos(2 * Math.PI * k / N)) ;
    fftInPlace(re, im);

    const bins = N / 2 + 1;
    const fs = 1 / dt, df = fs / N;
    const freq = new Float64Array(bins), mag = new Float64Array(bins);
    const vrms = new Float64Array(bins), magDb = new Float64Array(bins);
    for (let k = 0; k < bins; k++) {
      const m = Math.hypot(re[k], im[k]) / N * 2.0;   // correção da janela Hann (ganho coerente 0.5)
      const peak = (k === 0 || k === N / 2) ? m : 2 * m; // espectro unilateral
      freq[k] = k * df;
      mag[k] = peak;
      vrms[k] = k === 0 ? peak : peak / Math.SQRT2;
      magDb[k] = 20 * Math.log10(Math.max(vrms[k], 1e-20));
    }

    // fundamental e THD
    const localPeak = (center, halfWidth) => {
      let best = Math.max(1, Math.round(center)), bv = -1;
      for (let k = Math.max(1, Math.round(center) - halfWidth); k <= Math.min(bins - 1, Math.round(center) + halfWidth); k++) {
        if (mag[k] > bv) { bv = mag[k]; best = k; }
      }
      return best;
    };
    let k0;
    if (opts.fundamentalHz > 0) k0 = localPeak(opts.fundamentalHz / df, 2);
    else { k0 = 1; for (let k = 2; k < bins; k++) if (mag[k] > mag[k0]) k0 = k; }

    let sumSq = 0;
    const harmonics = [];
    for (let h = 2; h * k0 < bins - 1 && h <= 50; h++) {
      const kh = localPeak(h * k0, 2);
      if (kh <= k0 + 2) continue;
      harmonics.push({ order: h, freq: freq[kh], amplitude: mag[kh] });
      sumSq += mag[kh] * mag[kh];
    }
    const thd = mag[k0] > 0 ? Math.sqrt(sumSq) / mag[k0] : NaN;

    return {
      N, fs, df, freq, mag, vrms, magDb,
      fundamental: { bin: k0, freq: freq[k0], amplitude: mag[k0], vrms: vrms[k0] },
      harmonics, thd, thdPercent: thd * 100
    };
  }

  /* ---------------------------------------------------------------------
     Exportação
  --------------------------------------------------------------------- */
  const api = {
    parseSpiceNumber, detectAmbiguousUnit, formatSI, unwrapPhaseDeg,
    compileTraceExpr, evalTraceExpr, computeSignalStats, computeFFT
  };
  root.SpiceUtils = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
