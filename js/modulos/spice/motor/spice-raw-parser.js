/* =========================================================================
   SPICE Studio — spice-raw-parser.js
   Parser de arquivos .raw (ngspice). Sem DOM; roda na página e no Worker.

   Resultado de parseNgspiceRaw(buf, opts):
   {
     plots: [{
       title, date, plotname, kind,       // kind: tran | ac | dc | op | noise | unknown
       complex, flags,
       numVariables, numPoints,           // numPoints = pontos efetivamente lidos
       declaredPoints,                    // pontos declarados no header
       variables: [{ index, name, type }],
       xName, xType, xData,               // xData: Float64Array | null (op não tem eixo X)
       traces: [{ name, type, data: Float64Array, imag?: Float64Array }],
       byName: { "v(out)": trace, "i(v1)": trace, ... },
       truncated, incomplete
     }],
     warnings: [string]
   }
========================================================================= */
(function (root) {
  "use strict";

  const DEFAULTS = {
    maxPoints: 500000,      // acima disso o plot é truncado (truncated: true)
    maxCells: 20000000,     // pontos × variáveis (≈160 MB em Float64)
    maxVariables: 100000,
    maxHeaderLines: 200000
  };

  const decoder = new TextDecoder("utf-8");
  let scratch = null; // área alinhada reusada entre parses (o parse é síncrono, sem reentrada)

  function readLine(u8, pos) {
    let end = pos;
    const len = u8.length;
    while (end < len && u8[end] !== 0x0a) end++;
    let e2 = end;
    if (e2 > pos && u8[e2 - 1] === 0x0d) e2--; // tolera \r\n
    return { text: decoder.decode(u8.subarray(pos, e2)), next: Math.min(end + 1, len), eof: end >= len };
  }

  function skipBlank(u8, pos) {
    while (pos < u8.length && (u8[pos] === 0x0a || u8[pos] === 0x0d || u8[pos] === 0x20 || u8[pos] === 0x09 || u8[pos] === 0x00)) pos++;
    return pos;
  }

  function kindFromPlotname(name) {
    const p = String(name || "").toLowerCase();
    if (p.includes("transient")) return "tran";
    if (p.includes("ac analysis")) return "ac";
    if (p.includes("dc transfer")) return "dc";
    if (p.includes("operating point")) return "op";
    if (p.includes("noise")) return "noise";
    return "unknown";
  }

  function toNum(tok) {
    const n = parseFloat(tok);
    if (!isNaN(n)) return n;
    const t = String(tok).trim().toLowerCase();
    if (t === "inf" || t === "+inf") return Infinity;
    if (t === "-inf") return -Infinity;
    return NaN;
  }

  function detectRawFormat(arrayBuffer) {
    const u8 = new Uint8Array(arrayBuffer, 0, Math.min(16, arrayBuffer.byteLength));
    if (u8.length >= 4 && u8[1] === 0 && u8[3] === 0 && u8[0] !== 0) return "ltspice-utf16";
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return "ltspice-utf16";
    return "ngspice";
  }

  function parseHeader(u8, pos, o) {
    const meta = { title: "", date: "", plotname: "", flags: "", numVariables: NaN, numPoints: NaN };
    let variables = null;
    let mode = null;
    let lines = 0;
    while (true) {
      if (++lines > o.maxHeaderLines) throw new Error("Cabeçalho .raw inválido (longo demais).");
      if (pos >= u8.length) throw new Error("Cabeçalho .raw truncado (sem 'Binary:' ou 'Values:').");
      const ln = readLine(u8, pos);
      pos = ln.next;
      const text = ln.text;
      const trimmed = text.trim();
      if (!trimmed) continue;
      const low = trimmed.toLowerCase();
      if (low === "binary:") { mode = "binary"; break; }
      if (low === "values:") { mode = "ascii"; break; }
      if (low.startsWith("variables:")) {
        const n = meta.numVariables;
        if (!(n > 0) || n > o.maxVariables) throw new Error(`Número de variáveis inválido: ${n}`);
        variables = [];
        for (let i = 0; i < n; i++) {
          if (pos >= u8.length) throw new Error("Lista de variáveis truncada.");
          const vl = readLine(u8, pos);
          pos = vl.next;
          const m = /^\s*(\d+)\s+(\S+)\s+(\S+)/.exec(vl.text);
          if (!m) throw new Error(`Linha de variável inválida: "${vl.text.slice(0, 40)}"`);
          variables.push({ index: parseInt(m[1], 10), name: m[2].toLowerCase(), type: m[3].toLowerCase() });
        }
        continue;
      }
      const c = text.indexOf(":");
      if (c < 0) continue;
      const key = text.slice(0, c).trim().toLowerCase();
      const val = text.slice(c + 1).trim();
      if (key === "title") meta.title = val;
      else if (key === "date") meta.date = val;
      else if (key === "plotname") meta.plotname = val;
      else if (key === "flags") meta.flags = val.toLowerCase();
      else if (key === "no. variables") meta.numVariables = parseInt(val, 10);
      else if (key === "no. points") meta.numPoints = parseInt(val, 10);
    }
    if (!variables) throw new Error("Cabeçalho .raw sem seção 'Variables:'.");
    if (!(meta.numPoints >= 0)) throw new Error(`Número de pontos inválido: ${meta.numPoints}`);
    return { meta, variables, mode, pos };
  }

  function parseOnePlot(u8, dv, startPos, o, warnings) {
    const h = parseHeader(u8, startPos, o);
    const { meta, variables } = h;
    const N = variables.length;
    const M = meta.numPoints;
    const cplx = meta.flags.includes("complex");
    const kind = kindFromPlotname(meta.plotname);

    const keepLimit = Math.min(o.maxPoints, Math.floor(o.maxCells / N));
    let incomplete = false;
    let nextPos;
    let kept; // pontos efetivamente guardados

    const re = [], im = [];
    const alloc = (count) => {
      for (let v = 0; v < N; v++) {
        re.push(new Float64Array(count));
        if (cplx) im.push(new Float64Array(count));
      }
    };

    if (h.mode === "binary") {
      const ptSize = N * 8 * (cplx ? 2 : 1);
      const dataStart = h.pos;
      const avail = u8.length - dataStart;
      const fullPoints = Math.floor(avail / ptSize);
      const readable = Math.min(M, fullPoints);
      incomplete = readable < M;
      kept = Math.min(readable, keepLimit);
      alloc(kept);
      // Desentrelaçamento em blocos sobre Float64Array: DataView elemento a elemento é o caminho mais lento,
      // e varrer uma curva inteira de cada vez briga com o cache quando há muitas curvas.
      // O .raw do ngspice é little-endian, como as plataformas práticas do app.
      const bytes = kept * ptSize;
      let src;
      if (dataStart % 8 === 0) src = new Float64Array(u8.buffer, u8.byteOffset + dataStart, kept * N * (cplx ? 2 : 1));
      else {
        if (!scratch || scratch.byteLength < bytes) scratch = new ArrayBuffer(bytes);
        new Uint8Array(scratch).set(u8.subarray(dataStart, dataStart + bytes));
        src = new Float64Array(scratch, 0, kept * N * (cplx ? 2 : 1));
      }
      const width = N * (cplx ? 2 : 1);
      for (let b = 0; b < kept; b += 256) {
        const end = Math.min(kept, b + 256);
        for (let v = 0; v < N; v++) {
          const dst = re[v], at = cplx ? v * 2 : v;
          for (let p = b; p < end; p++) dst[p] = src[p * width + at];
          if (cplx) { const dIm = im[v]; for (let p = b; p < end; p++) dIm[p] = src[p * width + at + 1]; }
        }
      }
      nextPos = incomplete ? u8.length : dataStart + M * ptSize;
    } else {
      // ASCII "Values:"
      kept = Math.min(M, keepLimit);
      alloc(kept);
      let pos = h.pos;
      let p = 0;
      outer:
      for (; p < M; p++) {
        for (let v = 0; v < N; v++) {
          if (pos >= u8.length) { incomplete = true; break outer; }
          const ln = readLine(u8, pos);
          pos = ln.next;
          const toks = ln.text.trim().split(/\s+/);
          let valTok = toks[toks.length - 1];
          if (v === 0 && toks.length < 2) { incomplete = true; break outer; }
          if (p < kept) {
            if (cplx) {
              const parts = valTok.split(",");
              re[v][p] = toNum(parts[0]);
              im[v][p] = toNum(parts[1] !== undefined ? parts[1] : "0");
            } else {
              re[v][p] = toNum(valTok);
            }
          }
        }
      }
      if (incomplete) kept = Math.min(kept, p);
      nextPos = pos;
    }

    if (kept < M && !incomplete) warnings.push(`Plot "${meta.plotname}" truncado: ${M} → ${kept} pontos.`);
    if (incomplete) warnings.push(`Plot "${meta.plotname}" incompleto: ${kept} de ${M} pontos legíveis.`);

    const trim = (a) => (a.length === kept ? a : a.subarray(0, kept));

    const noX = kind === "op" || (M === 1 && variables[0].type !== "time" && variables[0].type !== "frequency");
    const firstTrace = noX ? 0 : 1;
    const traces = [];
    const byName = Object.create(null);
    for (let v = firstTrace; v < N; v++) {
      const t = { name: variables[v].name, type: variables[v].type, data: trim(re[v]) };
      if (cplx) t.imag = trim(im[v]);
      traces.push(t);
      byName[t.name] = t;
      // alias: v1#branch  →  i(v1)
      const br = /^(.+)#branch$/.exec(t.name);
      if (br && !byName[`i(${br[1]})`]) byName[`i(${br[1]})`] = t;
    }

    const plot = {
      title: meta.title, date: meta.date, plotname: meta.plotname, kind,
      complex: cplx, flags: meta.flags,
      numVariables: N, numPoints: kept, declaredPoints: M,
      variables,
      xName: noX ? null : variables[0].name,
      xType: noX ? null : variables[0].type,
      xData: noX ? null : trim(re[0]),
      traces, byName,
      truncated: kept < M && !incomplete,
      incomplete
    };
    return { plot, nextPos };
  }

  function parseNgspiceRaw(arrayBuffer, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    if (!arrayBuffer || !(arrayBuffer.byteLength > 0)) throw new Error("Arquivo .raw vazio.");
    if (detectRawFormat(arrayBuffer) === "ltspice-utf16") {
      throw new Error("Arquivo .raw no formato LTspice (UTF-16). Use parseLtspiceRaw (Fase 5).");
    }
    const u8 = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    const plots = [];
    const warnings = [];
    let pos = 0;
    while (true) {
      pos = skipBlank(u8, pos);
      if (pos >= u8.length) break;
      let r;
      try {
        r = parseOnePlot(u8, dv, pos, o, warnings);
      } catch (err) {
        if (plots.length) { warnings.push(`Dados extras ignorados após ${plots.length} plot(s): ${err.message}`); break; }
        throw err;
      }
      plots.push(r.plot);
      if (r.nextPos <= pos) break; // proteção contra laço infinito
      pos = r.nextPos;
    }
    if (!plots.length) throw new Error("Nenhum plot encontrado no .raw.");
    return { plots, warnings };
  }

  // Contrato pronto; implementação completa na Fase 5.
  // Diferenças do LTspice: header em UTF-16LE (terminador \x0a\x00), flags forward/stepped,
  // eixo X em float64 e demais traços em float32 (exceto com .options numdgt=15).
  function parseLtspiceRaw(/* arrayBuffer, options */) {
    throw new Error("parseLtspiceRaw: ainda não implementado (Fase 5).");
  }

  function parseRaw(arrayBuffer, options) {
    return detectRawFormat(arrayBuffer) === "ltspice-utf16"
      ? parseLtspiceRaw(arrayBuffer, options)
      : parseNgspiceRaw(arrayBuffer, options);
  }

  // Lista de ArrayBuffers para postMessage(..., transferList) — zero-copy no Worker.
  function collectTransferables(result) {
    const seen = new Set();
    const add = (a) => { if (a && a.buffer && !seen.has(a.buffer)) seen.add(a.buffer); };
    for (const p of result.plots || []) {
      add(p.xData);
      for (const t of p.traces) { add(t.data); add(t.imag); }
    }
    return [...seen];
  }

  const api = { parseNgspiceRaw, parseLtspiceRaw, parseRaw, detectRawFormat, kindFromPlotname, collectTransferables };
  root.SpiceRawParser = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
