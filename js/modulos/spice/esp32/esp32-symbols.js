/* =========================================================================
   SPICE Studio — esp32/esp32-symbols.js
   Do .elf do ESP32, só o que é do programa da pessoa: variáveis com nome e tipo, funções e a linha do código de cada instrução. O .elf traz
   milhares de nomes do ESP-IDF; esses ficam de fora, porque o resultado vai guardado no circuito. Usa arduino-elf.js e arduino-dwarf.js. Sem DOM.
   Exposto em globalThis.Esp32Symbols (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const need = (name, file) => root[name] || (typeof require === "function" ? require(file) : null);
  const Chips = need("Esp32Chips", "./esp32-chips.js");
  const mine = (name) => /(^|[\\/])(programa\.ino(\.cpp)?|main\.c)$/i.test(name);

  // elf: bytes ou base64. A janela de Memória conta a partir de chip.shift. Devolve { vars, funcs, tables, data, bss, code, src } como ArduinoElf.read, ou undefined
  function read(elf, board = "esp32") {
    try {
      const SHIFT = Chips[board].shift;
      const bytes = typeof elf === "string" ? Uint8Array.from(atob(elf), (c) => c.charCodeAt(0)) : elf, Elf = need("ArduinoElf", "../arduino/arduino-elf.js"), Dwarf = need("ArduinoDwarf", "../arduino/arduino-dwarf.js");
      const src = Dwarf.read(bytes, mine, { ram: SHIFT, pointer: 4, unit: mine, step: 1 }), { marks, objects, functions } = Elf.scan(bytes);
      const inRam = (a) => a >= SHIFT && a < 0x40000000, rel = (a) => a - SHIFT, own = new Map((src?.vars || []).map((v) => [v[0], v[1]]));
      const vars = objects.filter(([, a, n]) => n && inRam(a) && own.has(rel(a))).map(([name, a, n]) => [name, rel(a), n]).sort((a, b) => a[1] - b[1]);
      const within = (a) => src?.map.some((r) => a >= r[0] && a < r[1]), funcs = functions.filter(([, a]) => within(a)).sort((a, b) => a[1] - b[1]);
      const range = (from, to) => (marks.has(from) && marks.has(to) ? [rel(marks.get(from)), rel(marks.get(to))] : [0, 0]);
      return { vars, funcs, tables: [], code: 0, data: range("_data_start", "_data_end"), bss: range("_bss_start", "_bss_end"), brk: 0, heap: marks.has("_heap_start") ? rel(marks.get("_heap_start")) : 0, src: src || undefined };
    } catch (e) { console.warn("Sem os nomes do programa:", e); return undefined; }
  }

  // A linha em que o programa da pessoa está, em um dos núcleos: { line, at, inside } ou null, se ele espera ou está numa biblioteca
  function here(src, state) {
    for (const pc of state?.pcs || []) { const r = src.map.find((x) => pc >= x[0] && pc < x[1]); if (r) return { line: r[2], at: pc, inside: false }; }
    return null;
  }

  root.Esp32Symbols = { read, here };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Esp32Symbols;
})(typeof window !== "undefined" ? window : globalThis);
