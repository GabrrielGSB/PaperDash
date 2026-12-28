/* =========================================================================
   SPICE Studio — arduino/avr-disasm.js
   Da Flash para assembly do ATmega328P e do ATmega2560. Sem DOM. tests/spice/arduino-memory.test.mjs compara com o avr-objdump.
   Exposto em window.AvrDisasm (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const hex = (v, n = 2) => `0x${v.toString(16).toUpperCase().padStart(n, "0")}`;
  const BRANCH1 = ["brcs", "breq", "brmi", "brvs", "brlt", "brhs", "brts", "brie"], BRANCH0 = ["brcc", "brne", "brpl", "brvc", "brge", "brhc", "brtc", "brid"];
  const SET = ["sec", "sez", "sen", "sev", "ses", "seh", "set", "sei"], CLEAR = ["clc", "clz", "cln", "clv", "cls", "clh", "clt", "cli"];
  const ALU = { 0x04: "cpc", 0x08: "sbc", 0x0c: "add", 0x10: "cpse", 0x14: "cp", 0x18: "sub", 0x1c: "adc", 0x20: "and", 0x24: "eor", 0x28: "or", 0x2c: "mov" };
  const IMM = { 0x3: "cpi", 0x4: "sbci", 0x5: "subi", 0x6: "ori", 0x7: "andi", 0xe: "ldi" };
  const FIXED = { 0x0000: "nop", 0x9508: "ret", 0x9518: "reti", 0x9509: "icall", 0x9409: "ijmp", 0x9588: "sleep", 0x9598: "break", 0x95a8: "wdr", 0x95c8: "lpm", 0x95e8: "spm", 0x95f8: "spm" };
  const BIG = { 0x9519: "eicall", 0x9419: "eijmp", 0x95d8: "elpm" }; // só nos chips com mais Flash
  const ONE = { 0: "com", 1: "neg", 2: "swap", 3: "inc", 5: "asr", 6: "lsr", 7: "ror", 10: "dec" };
  const POINTER = { 0x0: "Z", 0x1: "Z+", 0x2: "-Z", 0x8: "Y", 0x9: "Y+", 0xa: "-Y", 0xc: "X", 0xd: "X+", 0xe: "-X" };

  /* Uma instrução. op e next: as palavras; at: endereço em bytes. Devolve { size em bytes, name, args, target?, io?, data? }:
     target é o endereço para onde vai; io e data, o endereço de dados que ela usa */
  function decode(op, next, at, size = 0x8000) { // size: da Flash, onde os saltos relativos dão a volta
    const d = (op >> 4) & 31, r = (op & 15) | ((op >> 5) & 16), out = (name, args = "", more = {}) => ({ size: 2, name, args, ...more });
    if (BIG[op] && size > 0x8000) return out(BIG[op]);
    if (FIXED[op]) return out(FIXED[op], op === 0x95f8 ? "Z+" : "");
    const top = op >> 12, k8 = ((op >> 4) & 0xf0) | (op & 15), dh = 16 + ((op >> 4) & 15);
    if ((op & 0xff00) === 0x0100) return out("movw", `r${((op >> 4) & 15) * 2}, r${(op & 15) * 2}`);
    if ((op & 0xff00) === 0x0200) return out("muls", `r${dh}, r${16 + (op & 15)}`);
    if ((op & 0xff00) === 0x0300) return out([["mulsu", "fmul"], ["fmuls", "fmulsu"]][(op >> 7) & 1][(op >> 3) & 1], `r${16 + ((op >> 4) & 7)}, r${16 + (op & 7)}`);
    if (ALU[(op >> 8) & 0xfc] && top < 3) return out(ALU[(op >> 8) & 0xfc], `r${d}, r${r}`);
    if (IMM[top]) return out(IMM[top], `r${dh}, ${hex(k8)}`);
    if ((op & 0xd000) === 0x8000) {
      const q = (op & 7) | ((op >> 7) & 0x18) | ((op >> 8) & 0x20), p = op & 8 ? "Y" : "Z", place = q ? `${p}+${q}` : p, store = op & 0x200;
      return out(store ? (q ? "std" : "st") : q ? "ldd" : "ld", store ? `${place}, r${d}` : `r${d}, ${place}`);
    }
    if ((op & 0xfc00) === 0x9000) {
      const low = op & 15, store = op & 0x200;
      if (low === 0) return { ...(store ? out("sts", `${hex(next, 4)}, r${d}`, { data: next }) : out("lds", `r${d}, ${hex(next, 4)}`, { data: next })), size: 4 };
      if (low === 15) return out(store ? "push" : "pop", `r${d}`);
      if (!store && low >= 4 && low <= (size > 0x8000 ? 7 : 5)) return out(low < 6 ? "lpm" : "elpm", `r${d}, Z${low & 1 ? "+" : ""}`);
      if (POINTER[low] && low !== 8) return out(store ? "st" : "ld", store ? `${POINTER[low]}, r${d}` : `r${d}, ${POINTER[low]}`);
      return null;
    }
    if ((op & 0xfe00) === 0x9400) {
      const low = op & 15;
      if (ONE[low]) return out(ONE[low], `r${d}`);
      if (low === 8 && op < 0x9500) return out((op & 0x80 ? CLEAR : SET)[(op >> 4) & 7]);
      if ((low & 12) === 12) { const target = ((((op >> 3) & 0x3e) | (op & 1)) * 65536 + next) * 2; return { ...out(low & 2 ? "call" : "jmp", hex(target, 4), { target }), size: 4 }; }
      return null;
    }
    if ((op & 0xfe00) === 0x9600) return out(op & 0x100 ? "sbiw" : "adiw", `r${24 + ((op >> 3) & 6)}, ${hex((op & 15) | ((op >> 2) & 0x30))}`);
    if ((op & 0xfc00) === 0x9800) { const io = (op >> 3) & 31; return out(["cbi", "sbic", "sbi", "sbis"][(op >> 8) & 3], `${hex(io)}, ${op & 7}`, { io: io + 0x20 }); }
    if ((op & 0xfc00) === 0x9c00) return out("mul", `r${d}, r${r}`);
    if (top === 0xb) { const io = (op & 15) | ((op >> 5) & 0x30); return op & 0x800 ? out("out", `${hex(io)}, r${d}`, { io: io + 0x20 }) : out("in", `r${d}, ${hex(io)}`, { io: io + 0x20 }); }
    if (top === 0xc || top === 0xd) { const k = op & 0xfff, target = (at + 2 + (k & 0x800 ? k - 0x1000 : k) * 2) & (size - 1); return out(top === 0xc ? "rjmp" : "rcall", hex(target, 4), { target }); }
    if ((op & 0xf800) === 0xf000) { const k = (op >> 3) & 127, target = (at + 2 + (k & 64 ? k - 128 : k) * 2) & (size - 1); return out((op & 0x400 ? BRANCH0 : BRANCH1)[op & 7], hex(target, 4), { target }); }
    if ((op & 0xf808) === 0xf800) return out(["bld", "bst", "sbrc", "sbrs"][(op >> 9) & 3], `r${d}, ${op & 7}`);
    return null;
  }

  /* A Flash inteira em linhas: { at, size, name, args, target, io, data } ou, fora de instruções, { at, size, bytes: true }.
     symbols: do arduino-elf.js, para pular as tabelas e se realinhar no começo de cada função. O fim vazio (0xFF) fica de fora */
  function listing(flash, symbols) {
    let end = flash.length;
    while (end > 0 && flash[end - 1] === 0xff) end--;
    end += end & 1;
    const word = (a) => (a + 1 < flash.length ? flash[a] | (flash[a + 1] << 8) : 0xffff), rows = [], starts = (symbols?.funcs || []).map((f) => f[1]).filter((a) => a < end), tables = symbols?.tables || [];
    // Depois do último byte de código vêm os valores iniciais das variáveis, que não são instruções
    const code = symbols?.code || end;
    let s = 0, t = 0;
    for (let a = 0; a < end;) {
      while (s < starts.length && starts[s] <= a) s++;
      while (t < tables.length && tables[t][1] + tables[t][2] <= a) t++;
      const inTable = t < tables.length && a >= tables[t][1], stop = Math.min(end, starts[s] ?? end, inTable ? tables[t][1] + tables[t][2] : tables[t]?.[1] ?? end);
      if (inTable || a >= code) { const size = Math.min(8, Math.max(1, stop - a)); rows.push({ at: a, size, bytes: true }); a += size; continue; }
      if (a & 1) { rows.push({ at: a, size: 1, bytes: true }); a++; continue; }
      const i = decode(word(a), word(a + 2), a, flash.length > 0x8000 ? flash.length : 0x8000);
      if (!i || a + i.size > stop) { const size = Math.min(2, stop - a); rows.push({ at: a, size, bytes: true }); a += size; } else { rows.push({ at: a, ...i }); a += i.size; }
    }
    return rows;
  }

  const api = { decode, listing };
  root.AvrDisasm = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
