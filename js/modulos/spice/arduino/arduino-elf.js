/* =========================================================================
   SPICE Studio — arduino/arduino-elf.js
   Lê do .elf do compilador o que a janela de Memória precisa: nome, endereço e tamanho das variáveis e das funções, e
   onde começam e acabam os dados. Sem DOM. Exposto em window.ArduinoElf (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const RAM = 0x800000; // o ligador do AVR soma isto aos endereços da SRAM

  /* Nome legível de um símbolo do C++. Cobre variáveis, funções, métodos, construtores e variáveis estáticas de função;
     o que não reconhece fica como está */
  function demangle(name) {
    if (!name.startsWith("_Z")) return name;
    let s = name.slice(2);
    // Um nome a partir do começo de `s`; consome o que leu
    function read() {
      if (s[0] === "L") s = s.slice(1); // interno do arquivo
      const m = /^\d+/.exec(s);
      if (m) { const n = Number(m[0]), text = s.slice(m[0].length, m[0].length + n); s = s.slice(m[0].length + n); return text.length === n ? text : null; }
      if (s[0] === "N") {
        s = s.slice(1).replace(/^[KVr]+/, "");
        const parts = [];
        while (s && s[0] !== "E") {
          const special = /^([CD])[0-9]/.exec(s);
          if (special) { parts.push(`${special[1] === "D" ? "~" : ""}${parts[parts.length - 1]}`); s = s.slice(2); continue; }
          const op = /^(aS|ix|eq|ne|pl|pL|ls|rs|cv)/.exec(s);
          if (op) { parts.push({ aS: "operator=", ix: "operator[]", eq: "operator==", ne: "operator!=", pl: "operator+", pL: "operator+=", ls: "operator<<", rs: "operator>>", cv: "operator de conversão" }[op[0]]); s = s.slice(2); continue; }
          const next = read();
          if (next === null) return null;
          parts.push(next);
        }
        s = s.slice(1);
        return parts.length ? parts.join("::") : null;
      }
      return null;
    }
    const table = /^T([VIS])/.exec(s);
    if (table) { s = s.slice(2); const of = read(); return of === null ? name : `${of} (tabela da classe)`; }
    if (s.startsWith("GV")) { s = s.slice(2); if (s[0] !== "Z") { const of = read(); return of === null ? name : `${of} (já criada?)`; } }
    if (s[0] === "Z") { // variável estática de uma função
      s = s.slice(1);
      const fn = read(), end = s.indexOf("E");
      if (fn === null || end < 0) return name;
      s = s.slice(end + 1);
      const inner = read();
      return inner === null ? name : `${fn}()::${inner}`;
    }
    const found = read();
    return found === null ? name : found;
  }

  // Uma seção pelo nome, como Uint8Array (vazia se não houver)
  function section(bytes, name) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = v.getUint32(32, true), size = v.getUint16(46, true), names = v.getUint32(at + v.getUint16(50, true) * size + 16, true);
    for (let i = 0, n = v.getUint16(48, true); i < n; i++) {
      const o = at + i * size; let e = names + v.getUint32(o, true), text = "";
      while (bytes[e]) text += String.fromCharCode(bytes[e++]);
      if (text === name) return bytes.subarray(v.getUint32(o + 16, true), v.getUint32(o + 16, true) + v.getUint32(o + 20, true));
    }
    return new Uint8Array(0);
  }

  /* bytes: Uint8Array. Devolve { vars: [[nome, endereço, tamanho]], funcs: [[nome, endereço, tamanho]], tables: [[nome, endereço, tamanho]]
     (dados guardados na Flash), code: onde acaba o código, data: [de, até], bss: [de, até], brk: endereço de __brkval ou 0 } */
  function read(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), u16 = (o) => v.getUint16(o, true), u32 = (o) => v.getUint32(o, true);
    if (bytes.length < 52 || u32(0) !== 0x464c457f || bytes[4] !== 1 || u16(18) !== 83) throw new Error("O arquivo .elf não é de um Arduino AVR.");
    const at = u32(32), size = u16(46), count = u16(48), sections = Array.from({ length: count }, (_, i) => { const o = at + i * size; return { type: u32(o + 4), flags: u32(o + 8), addr: u32(o + 12), offset: u32(o + 16), size: u32(o + 20), link: u32(o + 24) }; });
    const table = sections.find((s) => s.type === 2);
    if (!table) throw new Error("O arquivo .elf não tem nomes.");
    const strings = sections[table.link].offset, text = (o) => { let e = strings + o; while (bytes[e]) e++; return new TextDecoder("latin1").decode(bytes.subarray(strings + o, e)); };
    const vars = [], funcs = [], tables = [], marks = new Map();
    for (let o = table.offset; o < table.offset + table.size; o += 16) {
      const name = text(u32(o)), value = u32(o + 4), length = u32(o + 8), kind = bytes[o + 12] & 15, where = u16(o + 14);
      if (!name || where === 0) continue;
      const inRam = value >= RAM && value < RAM + 0x10000, exec = sections[where]?.flags & 4;
      if (inRam && kind === 1 && length) vars.push([demangle(name), value - RAM, length]);
      else if (kind === 2) funcs.push([demangle(name), value, length]);
      else if (exec && kind === 1 && length) tables.push([demangle(name), value, length]);
      else if (exec && kind === 0 && !/^(L0|\.L|__(ctors|dtors|trampolines|init|fini|do_)|_etext|_exit$|__stop)/.test(name)) funcs.push([demangle(name), value, 0]);
      if (/^(__data_start|__data_end|__bss_start|__bss_end|_end|__brkval|_etext|__heap_start)$/.test(name)) marks.set(name, inRam ? value - RAM : value);
    }
    const byAddr = (a, b) => a[1] - b[1] || b[2] - a[2], unique = (list) => list.sort(byAddr).filter((x, i, all) => !i || x[1] !== all[i - 1][1] || (x[2] && all[i - 1][2] && x[0] !== all[i - 1][0]));
    const get = (n, other = 0) => marks.get(n) ?? other, dataStart = get("__data_start", 0x100), dataEnd = get("__data_end", dataStart), bssStart = get("__bss_start", dataEnd);
    return { vars: vars.sort(byAddr), funcs: unique(funcs), tables: tables.sort(byAddr), code: get("_etext"), data: [dataStart, dataEnd], bss: [bssStart, get("__bss_end", bssStart)], brk: get("__brkval") };
  }

  // Todos os nomes de um .elf de 32 bits, de qualquer processador: { objects, functions: [[nome, endereço, tamanho]], marks: nome → endereço }
  function scan(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), u32 = (o) => v.getUint32(o, true), table = section(bytes, ".symtab"), strings = section(bytes, ".strtab"), from = table.byteOffset - bytes.byteOffset;
    const objects = [], functions = [], marks = new Map(), text = (o) => { let e = o; while (strings[e]) e++; return String.fromCharCode(...strings.subarray(o, e)); };
    for (let o = from; o < from + table.length; o += 16) {
      const kind = bytes[o + 12] & 15, value = u32(o + 4), size = u32(o + 8);
      if (kind > 2 || !v.getUint16(o + 14, true)) continue;
      const name = text(u32(o));
      if (!name) continue;
      if (kind === 1) objects.push([demangle(name), value, size]); else if (kind === 2) functions.push([demangle(name), value, size]); else marks.set(name, value);
    }
    return { objects, functions, marks };
  }

  const api = { read, demangle, section, scan };
  root.ArduinoElf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
