/* =========================================================================
   SPICE Studio — arduino/arduino-dwarf.js
   Liga o programa compilado ao código: lê do .elf (DWARF 2 a 4) a linha do .ino de cada instrução, os tipos e onde cada
   variável local está em cada trecho; e mostra valores com esses tipos. Sem DOM.
   Exposto em window.ArduinoDwarf (e module.exports para testes).

   read() devolve um objeto pequeno, guardado com o circuito:
     map: [[de, até, linha, nível]] em bytes da Flash; nível: quantas funções do .ino estão embutidas umas nas outras ali (255: sem linha, mas dentro de uma)
     types: ver type(); vars: [[endereço, tipo]]
     frames: [{ fn, decl: linha em que começa, ranges, level, base, vars: [[nome, tipo, ranges ou null, onde]] }], da função de fora para a embutida
     onde: texto hexadecimal (expressão), [[de, até, expressão]], { c: número } ou null
========================================================================= */
(function (root) {
  "use strict";

  const RAM = 0x800000;
  const need = (name, file) => root[name] || (typeof require === "function" ? require(file) : null);
  const T = { array: 1, klass: 2, enumeration: 4, param: 5, block: 0x0b, member: 0x0d, pointer: 0x0f, reference: 0x10, unit: 0x11, struct: 0x13, subroutine: 0x15, typedef: 0x16, union: 0x17, inheritance: 0x1c, inlined: 0x1d, subrange: 0x21, base: 0x24, constant: 0x26, enumerator: 0x28, subprogram: 0x2e, variable: 0x34, volatile: 0x35, rvalue: 0x42 };
  const A = { sibling: 1, location: 2, name: 3, size: 0x0b, bitOffset: 0x0c, bitSize: 0x0d, lines: 0x10, low: 0x11, high: 0x12, value: 0x1c, upper: 0x2f, origin: 0x31, count: 0x37, place: 0x38, file: 0x3a, line: 0x3b, encoding: 0x3e, frame: 0x40, spec: 0x47, type: 0x49, ranges: 0x55, callFile: 0x58, callLine: 0x59 };

  class Reader {
    constructor(bytes, at = 0) { this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.at = at; }
    u8() { return this.b[this.at++]; }
    u16() { const x = this.v.getUint16(this.at, true); this.at += 2; return x; }
    u32() { const x = this.v.getUint32(this.at, true); this.at += 4; return x; }
    uleb() { let r = 0, m = 1, x; do { x = this.b[this.at++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; }
    sleb() { let r = 0, m = 1, x; do { x = this.b[this.at++]; r += (x & 127) * m; m *= 128; } while (x & 128); return x & 64 ? r - m : r; }
    text() { let s = this.at; while (this.b[this.at]) this.at++; return new TextDecoder().decode(this.b.subarray(s, this.at++)); }
    block(n) { const x = this.b.subarray(this.at, this.at + n); this.at += n; return x; }
  }
  const hexText = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

  /* ---------- leitura ---------- */
  /* chip: onde a RAM começa, o tamanho de um ponteiro, o passo de uma instrução e, num .elf com muita coisa de fora, unit(nome): os
     arquivos que interessam; os outros nem são lidos */
  function read(elf, isSketch = (name) => /\.ino$/i.test(name), { ram = RAM, pointer = 2, unit: wanted = null, step: grain = 2 } = {}) {
    const E = need("ArduinoElf", "./arduino-elf.js"), sec = (n) => E.section(elf, `.debug_${n}`), info = sec("info");
    if (!info.length) return null;
    const abbrevs = sec("abbrev"), strings = sec("str"), locs = sec("loc"), ranges = sec("ranges"), lines = sec("line"), dies = new Map(), units = [];

    function table(at) {
      const r = new Reader(abbrevs, at), out = new Map();
      for (let code; (code = r.uleb()); ) { const tag = r.uleb(), kids = r.u8(), list = []; for (;;) { const a = r.uleb(), f = r.uleb(); if (!a && !f) break; list.push([a, f]); } out.set(code, { tag, kids, list }); }
      return out;
    }
    function value(r, form, unit) {
      switch (form) {
        case 0x01: return r.u32();
        case 0x0b: case 0x0c: return r.u8();
        case 0x05: return r.u16();
        case 0x06: case 0x17: return r.u32();
        case 0x07: { const lo = r.u32(); return lo + r.u32() * 2 ** 32; }
        case 0x08: return r.text();
        case 0x0e: return new Reader(strings, r.u32()).text();
        case 0x0d: return r.sleb();
        case 0x0f: return r.uleb();
        case 0x09: case 0x18: return r.block(r.uleb());
        case 0x0a: return r.block(r.u8());
        case 0x03: return r.block(r.u16());
        case 0x04: return r.block(r.u32());
        case 0x10: return r.u32();
        case 0x11: return unit + r.u8();
        case 0x12: return unit + r.u16();
        case 0x13: return unit + r.u32();
        case 0x15: return unit + r.uleb();
        case 0x19: return 1;
        case 0x16: return value(r, r.uleb(), unit);
        default: throw new Error(`Forma DWARF ${form} desconhecida.`);
      }
    }
    for (let at = 0; at < info.length; ) {
      const r = new Reader(info, at), end = at + 4 + r.u32(), version = r.u16();
      if (version > 4) { if (!wanted) return null; at = end; continue; } // de uma biblioteca, em outro formato
      const abbrev = table(r.u32());
      r.u8(); // tamanho de um endereço: 4 no AVR
      const top = { tag: 0, kids: [] }, stack = [top], unit = { at, die: null, files: [] };
      if (wanted) { // só o nome da unidade, para saber se ela interessa
        const p = new Reader(info, r.at), a = abbrev.get(p.uleb());
        let name = "";
        for (const [n, f] of a?.list || []) { const x = value(p, f, at); if (n === A.name) name = x; }
        if (!wanted(name)) { at = end; continue; }
      }
      while (r.at < end) {
        const offset = r.at, code = r.uleb();
        if (!code) { stack.pop(); if (!stack.length) break; continue; }
        const a = abbrev.get(code), die = { offset, tag: a.tag, kids: [], attrs: {}, forms: {}, unit, parent: stack[stack.length - 1] };
        for (const [n, f] of a.list) { die.attrs[n] = value(r, f, at); die.forms[n] = f; }
        dies.set(offset, die);
        die.parent.kids.push(die);
        if (a.kids) stack.push(die);
      }
      unit.die = top.kids[0];
      if (unit.die) units.push(unit);
      at = end;
    }
    // Um atributo, também no que a entrada copia (função embutida, declaração)
    const attr = (d, n) => { for (let k = 0; d && k < 8; k++) { if (d.attrs[n] !== undefined) return d.attrs[n]; d = dies.get(d.attrs[A.origin] ?? d.attrs[A.spec]); } };
    const owner = (d, n) => { for (let k = 0; d && k < 8; k++) { if (d.attrs[n] !== undefined) return d; d = dies.get(d.attrs[A.origin] ?? d.attrs[A.spec]); } return null; };

    /* Linhas: as do .ino, direto da tabela */
    const own = [], library = []; // [de, até, linha, arquivo]
    for (const u of units) {
      if (u.die.attrs[A.lines] === undefined) continue;
      const r = new Reader(lines, u.die.attrs[A.lines]), end = r.at + 4 + r.u32(), version = r.u16(), start = r.u32() + r.at, step = r.u8();
      if (version >= 4) r.u8();
      r.u8(); // is_stmt inicial
      const base = (r.u8() << 24) >> 24, range = r.u8(), opBase = r.u8(), sizes = Array.from({ length: opBase - 1 }, () => r.u8());
      while (r.b[r.at]) r.text();
      r.at++;
      u.files = [null];
      while (r.b[r.at]) { u.files.push(r.text()); r.uleb(); r.uleb(); r.uleb(); }
      r.at = start;
      let addr = 0, file = 1, line = 1, last = null;
      const row = (stop) => { if (last && addr > last[0]) (isSketch(u.files[last[1]] || "") ? own : library).push([last[0], addr, last[2], u.files[last[1]]]); last = stop ? null : [addr, file, line]; };
      while (r.at < end) {
        const op = r.u8();
        if (op >= opBase) { const k = op - opBase; addr += Math.floor(k / range) * step; line += base + (k % range); row(); } else if (op === 0) {
          const n = r.uleb(), next = r.at + n, sub = r.u8();
          if (sub === 1) { row(true); addr = 0; file = line = 1; } else if (sub === 2) addr = r.u32();
          r.at = next;
        } else if (op === 1) row(); else if (op === 2) addr += r.uleb() * step; else if (op === 3) line += r.sleb(); else if (op === 4) file = r.uleb(); else if (op === 8) addr += Math.floor((255 - opBase) / range) * step; else if (op === 9) addr += r.u16(); else for (let k = 0; k < sizes[op - 1]; k++) r.uleb();
      }
    }
    const inSketch = (d, n) => { const o = owner(d, n); return !!o && isSketch(o.unit.files[o.attrs[n]] || ""); };

    function rangesOf(d) {
      const { attrs } = d, base = d.unit.die.attrs[A.low] || 0;
      if (attrs[A.ranges] !== undefined) {
        const r = new Reader(ranges, attrs[A.ranges]), out = [];
        for (let from = base; ; ) { const a = r.u32(), b = r.u32(); if (!a && !b) return out; if (a === 0xffffffff) from = b; else if (b > a) out.push([from + a, from + b]); }
      }
      if (attrs[A.low] === undefined || attrs[A.high] === undefined) return null;
      return [[attrs[A.low], d.forms[A.high] === 1 ? attrs[A.high] : attrs[A.low] + attrs[A.high]]];
    }
    function placeOf(d) {
      const o = owner(d, A.location);
      if (!o) { const c = attr(d, A.value); return c === undefined ? null : typeof c === "number" ? { c } : { b: hexText(c) }; }
      const at = o.attrs[A.location];
      if (typeof at !== "number") return hexText(at);
      const r = new Reader(locs, at), out = [];
      for (let from = o.unit.die.attrs[A.low] || 0; ; ) { const a = r.u32(), b = r.u32(); if (!a && !b) return out; if (a === 0xffffffff) { from = b; continue; } const e = r.block(r.u16()); if (b > a) out.push([from + a, from + b, hexText(e)]); }
    }

    /* Tipos: só os usados, numa lista. { k: "b", n, s, e } básico · { k: "p", t } ponteiro · { k: "r", t } referência
       { k: "s", n, s, m: [[nome, tipo, posição, bits?, deslocamento?]] } estrutura · { k: "a", t, d: [tamanhos] } vetor
       { k: "e", n, s, v: [[nome, valor]] } enum · { k: "d", n, t } nome novo (typedef) · { k: "x", s } sem forma de mostrar */
    const types = [], seen = new Map();
    function type(offset) {
      if (offset === undefined) return type.none ??= types.push({ k: "x", n: "void", s: 0 }) - 1;
      if (seen.has(offset)) return seen.get(offset);
      const d = dies.get(offset);
      if (d && (d.tag === T.constant || d.tag === T.volatile)) { const i = type(d.attrs[A.type]); seen.set(offset, i); return i; }
      const i = types.push(null) - 1, name = d && attr(d, A.name), size = (d && attr(d, A.size)) || 0;
      seen.set(offset, i);
      let t = { k: "x", n: name || "?", s: size };
      if (d) switch (d.tag) {
        case T.base: t = { k: "b", n: name, s: size, e: d.attrs[A.encoding] }; break;
        case T.pointer: { const to = dies.get(d.attrs[A.type]); t = to?.tag === T.subroutine ? { k: "x", n: "função", s: pointer } : { k: "p", t: type(d.attrs[A.type]), ...(pointer === 2 ? {} : { s: pointer }) }; break; }
        case T.reference: case T.rvalue: t = { k: "r", t: type(d.attrs[A.type]), ...(pointer === 2 ? {} : { s: pointer }) }; break;
        case T.typedef: t = { k: "d", n: name, t: type(d.attrs[A.type]) }; break;
        case T.enumeration: t = { k: "e", n: name || "enum", s: size, v: d.kids.filter((x) => x.tag === T.enumerator).map((x) => [x.attrs[A.name], x.attrs[A.value]]) }; break;
        case T.array: t = { k: "a", t: type(d.attrs[A.type]), d: d.kids.filter((x) => x.tag === T.subrange).map((x) => x.attrs[A.count] ?? (typeof x.attrs[A.upper] === "number" ? x.attrs[A.upper] + 1 : 0)) }; break;
        case T.struct: case T.klass: case T.union: {
          t = { k: "s", n: name || (d.tag === T.union ? "união" : "estrutura"), s: size, m: [] };
          for (const x of d.kids) {
            if (x.tag !== T.member && x.tag !== T.inheritance) continue;
            let at = x.attrs[A.place];
            if (at === undefined) { if (d.tag !== T.union) continue; at = 0; } // sem posição: é estático
            if (typeof at !== "number") at = at[0] === 0x23 ? new Reader(at, 1).uleb() : 0;
            const m = [x.attrs[A.name] || `(${attr(dies.get(x.attrs[A.type]), A.name)})`, type(x.attrs[A.type]), at];
            if (x.attrs[A.bitSize] !== undefined) m.push(x.attrs[A.bitSize], (x.attrs[A.size] || 1) * 8 - (x.attrs[A.bitOffset] || 0) - x.attrs[A.bitSize]);
            t.m.push(m);
          }
        }
      }
      types[i] = t;
      return i;
    }

    /* Funções do .ino, inclusive as embutidas, com as variáveis de cada uma */
    const calls = [], frames = [], vars = [];
    function locals(d, frame, within) {
      for (const x of d.kids) {
        if ((x.tag === T.variable || x.tag === T.param) && attr(x, A.name)) frame.vars.push([attr(x, A.name), type(attr(x, A.type)), within, placeOf(x)]);
        else if (x.tag === T.block) locals(x, frame, rangesOf(x) || within);
      }
    }
    // As variáveis estáticas só aparecem na descrição da função, e não em cada cópia embutida
    function statics(d, frame) { const o = dies.get(d.attrs[A.origin]); const go = (n) => n.kids.forEach((x) => { if (x.tag === T.block) go(x); else if (x.tag === T.variable && x.attrs[A.location] && !frame.vars.some((v) => v[0] === x.attrs[A.name])) frame.vars.push([x.attrs[A.name], type(x.attrs[A.type]), null, placeOf(x)]); }); if (o) go(o); }
    function walk(d, depth, base) {
      for (const x of d.kids) {
        let next = depth, frameBase = base;
        if (x.tag === T.subprogram || x.tag === T.inlined) {
          const where = rangesOf(x);
          if (x.tag === T.subprogram) { if (!where) continue; frameBase = x.attrs[A.frame] === undefined ? null : placeOfAttr(x, A.frame); }
          if (where && x.tag === T.inlined && inSketchCall(x)) calls.push({ ranges: where, line: x.attrs[A.callLine], order: calls.length });
          if (where && inSketch(x, A.file)) {
            next++;
            const frame = { fn: attr(x, A.name), decl: attr(x, A.line), ranges: where, level: next, base: frameBase, vars: [] };
            locals(x, frame, null); statics(x, frame);
            frames.push(frame);
          }
        }
        walk(x, next, frameBase);
      }
    }
    const inSketchCall = (d) => isSketch(d.unit.files[d.attrs[A.callFile]] || "");
    function placeOfAttr(d, n) { const save = d.attrs[A.location]; d.attrs[A.location] = d.attrs[n]; const p = placeOf(d); if (save === undefined) delete d.attrs[A.location]; else d.attrs[A.location] = save; return p; }
    for (const u of units) {
      walk(u.die, 0, null);
      const globals = (d) => { for (const x of d.kids) { const at = x.attrs[A.location]; if (x.tag === T.variable && at?.length === 5 && at[0] === 3) vars.push([new Reader(at, 1).u32() - ram, type(attr(x, A.type))]); if (x.kids.length && x.tag !== T.inlined) globals(x); } };
      globals(u.die);
    }

    const known = new Map(vars.map((v) => [v[0], v[1]]));
    if (grain === 1) { // endereços grandes demais para uma tabela por palavra: só as linhas do arquivo, sem as variáveis locais
      const map = own.map(([from, to, n]) => [from, to, n, 1]).sort((a, b) => a[0] - b[0]);
      return { map, code: [...new Set(map.map((r) => r[2]))].filter(Boolean).sort((a, b) => a - b), types, vars: [...known], frames: [] };
    }

    /* De cada instrução para a linha. O código de uma função de biblioteca embutida fica com a linha que a chamou; a tabela
       do .ino manda em todo o resto */
    const words = Math.max(0x4000, ...own.map((r) => (r[1] >> 1) + 1), ...calls.flatMap((c) => c.ranges.map((r) => (r[1] >> 1) + 1))), line = new Uint16Array(words), level = new Uint8Array(words), fill = (a, [from, to], x) => { for (let i = from >> 1; i < (to + 1) >> 1 && i < a.length; i++) a[i] = x; };
    for (const c of calls) for (const r of c.ranges) fill(line, r, c.line);
    for (const [from, to, n] of own) fill(line, [from, to], n);
    // Às vezes um pedaço da função embutida fica fora da lista dela: colado ao resto, e do mesmo trecho do arquivo, é dela
    library.sort((a, b) => a[0] - b[0]);
    const join = (r, near, at) => { if (r && near && !line[r[0] >> 1] && line[at >> 1] && r[3] === near[3] && Math.abs(r[2] - near[2]) <= 10) fill(line, r, line[at >> 1]); };
    library.forEach((r, i) => { const p = library[i - 1]; if (p && p[1] === r[0]) join(r, p, p[1] - 2); });
    for (let i = library.length - 2; i >= 0; i--) if (library[i][1] === library[i + 1][0]) join(library[i], library[i + 1], library[i + 1][0]);
    /* O compilador mistura instruções de uma linha com as de outra função. Quem diz de que função é uma linha é o texto: a última
       que começa antes dela. O nível é o da cópia dessa função que está ali, ou da mais perto */
    const away = (f, a) => Math.min(...f.ranges.map(([x, y]) => (a < x ? x - a : a >= y ? a - y + 1 : 0)));
    for (let i = 0, was = -1, at = 0; i < line.length; i++) {
      if (!line[i]) { was = -1; if (frames.some((f) => away(f, i * 2) === 0)) level[i] = 255; continue; } // de biblioteca, mas ainda dentro da função
      if (line[i] !== was) { was = line[i]; at = Math.max(...frames.filter((f) => f.decl <= was).map((f) => f.decl)); }
      const near = frames.filter((f) => f.decl === at).sort((a, b) => away(a, i * 2) - away(b, i * 2) || b.level - a.level)[0];
      level[i] = near ? near.level : 1;
    }
    const map = [];
    for (let i = 0; i < line.length; i++) { const last = map[map.length - 1]; if (last && last[1] === i * 2 && last[2] === line[i] && last[3] === level[i]) last[1] += 2; else if (line[i] || level[i]) map.push([i * 2, i * 2 + 2, line[i], level[i]]); }
    const code = [...new Set(line)].filter(Boolean).sort((a, b) => a - b);
    return { map, code, types, vars: [...known], frames };
  }

  /* ---------- uso ---------- */
  // Tabelas para o Worker: linha e nível de cada uma das `words` palavras da Flash
  function tables(src, words = 0x4000) {
    const line = new Uint16Array(words), level = new Uint8Array(words);
    for (const [from, to, n, l] of src?.map || []) for (let i = from >> 1; i < to >> 1; i++) { line[i] = n; level[i] = l; }
    return { line, level };
  }
  const lineAt = (src, at) => src?.map.find((r) => at >= r[0] && at < r[1])?.[2] || 0;
  // A primeira linha com código a partir desta, ou 0
  const lineWithCode = (src, line) => src?.code.find((n) => n >= line) || 0;

  /* Linha em que o programa está. Dentro de uma função de biblioteca, a que a chamou, achada pelos endereços de volta na pilha.
     Devolve { line, at, inside }: inside, se está em algo que a linha chamou */
  function here(src, state, flash) {
    const pc = state.pc * 2, now = lineAt(src, pc);
    if (now) return { line: now, at: pc, inside: false };
    const { data } = state, word = (a) => flash[a] | (flash[a + 1] << 8), three = flash.length > 0x20000; // no Mega, um endereço de volta ocupa 3 bytes
    for (let a = (data[0x5d] | (data[0x5e] << 8)) + 1; a < data.length - (three ? 2 : 1); a++) {
      const back = (three ? (data[a] << 16) | (data[a + 1] << 8) | data[a + 2] : (data[a] << 8) | data[a + 1]) * 2; // a parte alta fica embaixo
      if (back < 4 || back >= flash.length) continue;
      const call = (word(back - 4) & 0xfe0e) === 0x940e ? back - 4 : (word(back - 2) & 0xf000) === 0xd000 || word(back - 2) === 0x9509 || word(back - 2) === 0x9519 ? back - 2 : -1, line = call >= 0 && lineAt(src, call);
      if (line) return { line, at: call, inside: true };
    }
    return null;
  }

  const plain = (types, i) => { while (types[i].k === "d") i = types[i].t; return i; };
  function sizeOf(types, i) { const t = types[plain(types, i)]; return t.k === "a" ? t.d.reduce((n, d) => n * d, sizeOf(types, t.t)) : t.k === "p" || t.k === "r" ? t.s || 2 : t.s; }
  function typeName(types, i) {
    const t = types[i];
    if (t.k === "p") return `${typeName(types, t.t)} *`;
    if (t.k === "r") return `${typeName(types, t.t)} &`;
    if (t.k === "a") return `${typeName(types, t.t)} ${t.d.map((d) => `[${d || ""}]`).join("")}`;
    return t.n.replace(/^short unsigned int$/, "unsigned short").replace(/^long unsigned int$/, "unsigned long").replace(/^long int$/, "long").replace(/^long long int$/, "long long").replace(/^long long unsigned int$/, "unsigned long long");
  }
  // Tipo simples → [bytes, "u" | "i" | "f"], para mudar, acompanhar e parar; null para os compostos
  function simple(types, i) {
    const t = types[plain(types, i)];
    if (t.k === "b" && t.s <= 4) return [t.s, t.e === 4 ? "f" : t.e === 5 || t.e === 6 ? "i" : "u"];
    if (t.k === "e") return [t.s, t.v.some((v) => v[1] < 0) ? "i" : "u"];
    return t.k === "p" || t.k === "r" ? [t.s || 2, "u"] : null;
  }
  function number(b, at, size, sign) {
    if (sign === "f") return new DataView(b.buffer, b.byteOffset + at, 4).getFloat32(0, true);
    let n = 0;
    for (let k = size - 1; k >= 0; k--) n = n * 256 + b[at + k];
    return sign === "i" && n >= 2 ** (8 * size - 1) ? n - 2 ** (8 * size) : n;
  }
  const char = (c) => (c >= 32 && c < 127 ? `'${String.fromCharCode(c)}'` : c === 0 ? "'\\0'" : String(c));
  /* Valor em texto. b: os bytes da variável; nameAt(endereço): nome de quem está ali, para ponteiros */
  function format(types, i, b, at = 0, nameAt = () => null, deep = 0) {
    const name = types[i].k === "d" ? types[i].n : "", t = types[plain(types, i)];
    if (at + sizeOf(types, i) > b.length) return "?";
    if (t.k === "b") {
      if (t.e === 2) return b[at] === 0 ? "false" : b[at] === 1 ? "true" : String(b[at]);
      if (t.e === 4) return String(Number(number(b, at, 4, "f").toPrecision(7)));
      if (t.n === "char" && name !== "byte") return char(b[at]);
      return String(number(b, at, t.s, t.e === 5 || t.e === 6 ? "i" : "u"));
    }
    if (t.k === "e") { const n = number(b, at, t.s, t.v.some((v) => v[1] < 0) ? "i" : "u"); return t.v.find((v) => v[1] === n)?.[0] || String(n); }
    if (t.k === "p" || t.k === "r") { const to = number(b, at, t.s || 2, "u"); return to ? `0x${to.toString(16).toUpperCase().padStart(4, "0")}${nameAt(to) ? ` → ${nameAt(to)}` : ""}` : "nulo"; }
    if (t.k === "a") {
      const one = types[plain(types, t.t)], total = t.d.reduce((n, d) => n * d, 1), size = sizeOf(types, t.t);
      if (one.k === "b" && one.n === "char" && t.d.length === 1) { const end = b.indexOf(0, at), stop = end < 0 || end > at + total ? at + total : end; return `"${Array.from(b.subarray(at, stop), (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : "·")).join("")}"`; }
      const show = Math.min(total, deep ? 4 : 8);
      return `[${Array.from({ length: show }, (_, k) => format(types, t.t, b, at + k * size, nameAt, deep + 1)).join(", ")}${total > show ? ", …" : ""}]`;
    }
    if (t.k === "s") { if (deep > 1) return "{…}"; const all = t.m.slice(0, 6).map((m) => `${m[0]}: ${member(types, m, b, at, nameAt, deep + 1)}`); return `{${all.join(", ")}${t.m.length > 6 ? ", …" : ""}}`; }
    return "–";
  }
  function member(types, m, b, at, nameAt, deep) {
    if (m[3] === undefined) return format(types, m[1], b, at + m[2], nameAt, deep);
    const s = simple(types, m[1]), n = Math.floor(number(b, at + m[2], s ? s[0] : 1, "u") / 2 ** m[4]) % 2 ** m[3];
    return String(s?.[1] === "i" && n >= 2 ** (m[3] - 1) ? n - 2 ** m[3] : n);
  }
  // O que há dentro de um vetor ou de uma estrutura: [{ name, type, at, bits? }], com a posição em bytes; no máximo `limit`
  function children(types, i, limit = 100) {
    const t = types[plain(types, i)];
    if (t.k === "s") return t.m.map((m) => ({ name: m[0], type: m[1], at: m[2], bits: m[3] === undefined ? undefined : m }));
    if (t.k !== "a") return [];
    const total = t.d.reduce((n, d) => n * d, 1), size = sizeOf(types, t.t);
    return Array.from({ length: Math.min(limit, total) }, (_, k) => { let rest = k; const index = t.d.map((_, j) => { const span = t.d.slice(j + 1).reduce((n, d) => n * d, 1), x = Math.floor(rest / span); rest %= span; return `[${x}]`; }); return { name: index.join(""), type: t.t, at: k * size }; });
  }

  /* Onde está um valor agora. expr: texto hexadecimal; m: { data, base }. Devolve { addr }, { bytes } ou null, se não dá para saber */
  function locate(expr, size, m) {
    const b = Uint8Array.from(expr.match(/../g) || [], (x) => parseInt(x, 16)), r = new Reader(b), { data } = m, stack = [], pieces = [];
    const reg = (n) => (n === 32 ? data[0x5d] | (data[0x5e] << 8) : n % 2 === 0 || n < 31 ? data[n] | (data[n + 1] << 8) : data[n]), ram = (a) => (a >= RAM ? a - RAM : a) & 0xffff;
    let from = null; // registrador que guarda o valor
    while (r.at < b.length) {
      const op = r.u8();
      if (op >= 0x50 && op <= 0x6f) from = op - 0x50;
      else if (op === 0x90) from = r.uleb();
      else if (op >= 0x30 && op <= 0x4f) stack.push(op - 0x30);
      else if (op >= 0x70 && op <= 0x8f) stack.push(reg(op - 0x70) + r.sleb());
      else if (op === 0x92) { const n = r.uleb(); stack.push(reg(n) + r.sleb()); }
      else if (op === 0x91) { if (m.base === null || m.base === undefined) return null; stack.push(m.base + r.sleb()); }
      else if (op === 0x03) stack.push(r.u32());
      else if (op === 0x08) stack.push(r.u8()); else if (op === 0x09) stack.push((r.u8() << 24) >> 24);
      else if (op === 0x0a) stack.push(r.u16()); else if (op === 0x0b) stack.push((r.u16() << 16) >> 16);
      else if (op === 0x0c) stack.push(r.u32()); else if (op === 0x0d) stack.push(r.u32() | 0);
      else if (op === 0x10) stack.push(r.uleb()); else if (op === 0x11) stack.push(r.sleb());
      else if (op === 0x06) { const a = ram(stack.pop()); if (a + 1 >= data.length) return null; stack.push(data[a] | (data[a + 1] << 8)); }
      else if (op === 0x23) stack.push(stack.pop() + r.uleb());
      else if (op === 0x12) stack.push(stack[stack.length - 1]); else if (op === 0x13) stack.pop(); else if (op === 0x14) stack.push(stack[stack.length - 2]);
      else if (op === 0x1f) stack.push(-stack.pop()); else if (op === 0x20) stack.push(~stack.pop());
      else if (op === 0x16) { const x = stack.pop(), y = stack.pop(); stack.push(x, y); }
      else if ([0x1a, 0x1c, 0x1e, 0x21, 0x22, 0x24, 0x25, 0x26, 0x27].includes(op)) { const y = stack.pop(), x = stack.pop(); stack.push({ 0x1a: x & y, 0x1c: x - y, 0x1e: x * y, 0x21: x | y, 0x22: x + y, 0x24: x << y, 0x25: (x & 0xffff) >>> y, 0x26: x >> y, 0x27: x ^ y }[op]); }
      else if (op === 0x9f) { const n = Math.floor(stack.pop()); return { bytes: Uint8Array.from({ length: size }, (_, k) => (k < 4 ? n >> (8 * k) : n < 0 ? 255 : 0) & 255) }; }
      else if (op === 0x93) { const n = r.uleb(); for (let k = 0; k < n; k++) pieces.push(from !== null ? data[from + k] : stack.length ? data[ram(stack[stack.length - 1] + k)] : undefined); from = null; stack.length = 0; }
      else return null; // valor de quando a função começou, ou algo que o compilador não costuma usar
    }
    if (pieces.length) return pieces.slice(0, size).includes(undefined) || pieces.length < size ? null : { bytes: Uint8Array.from(pieces.slice(0, size)) };
    if (from !== null) return { bytes: data.slice(from, from + size) };
    const a = stack.length ? ram(stack.pop()) : -1;
    return a >= 0 && a + size <= data.length ? { addr: a } : null;
  }

  /* As funções do .ino em que o programa está, da de dentro para a de fora, com as variáveis:
     [{ fn, line, vars: [{ name, type, addr?, bytes? (null: o compilador não guardou o valor aqui) }] }] */
  function scopes(src, state, at) {
    const inside = (ranges) => !ranges || ranges.some(([a, b]) => at >= a && at < b), { types } = src;
    return src.frames.filter((f) => inside(f.ranges)).sort((a, b) => b.level - a.level).map((f) => {
      const pick = (p) => (Array.isArray(p) ? p.find(([a, b]) => at >= a && at < b)?.[2] : p), size0 = 2, baseAt = f.base && locate(pick(f.base) || "", size0, { data: state.data }), seen = new Set();
      const base = baseAt?.addr ?? (baseAt?.bytes ? baseAt.bytes[0] | (baseAt.bytes[1] << 8) : null), vars = [];
      for (const [name, type, within, place] of [...f.vars].reverse()) { // a do bloco mais de dentro esconde a de fora
        if (!inside(within) || seen.has(name)) continue;
        seen.add(name);
        const size = sizeOf(types, type), p = pick(place);
        let got = null;
        if (p && typeof p === "object") got = { bytes: p.b ? Uint8Array.from(p.b.match(/../g), (x) => parseInt(x, 16)) : Uint8Array.from({ length: size }, (_, k) => Math.floor(p.c / 256 ** k) & 255) };
        else if (p) got = locate(p, size, { data: state.data, base });
        vars.unshift({ name, type, addr: got?.addr, bytes: got ? got.bytes || state.data.slice(got.addr, got.addr + size) : null });
      }
      return { fn: f.fn, vars };
    });
  }

  const api = { read, tables, lineAt, lineWithCode, here, scopes, locate, sizeOf, typeName, simple, format, member, children, number };
  root.ArduinoDwarf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
