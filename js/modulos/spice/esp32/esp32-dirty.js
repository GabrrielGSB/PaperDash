/* =========================================================================
   SPICE Studio — esp32/esp32-dirty.js  (módulo ES)
   Reescreve o .wasm do emulador para ele marcar as páginas de 4 KB que escreve: antes de cada store (e de cada
   escrita atômica e de memory.copy/fill/init) entra um trecho que marca a página no mapa que o Rust reserva
   (pd_dirty_ptr; o tamanho vem de pd_dirty_len quando o emulador o exporta). É isso que deixa a cópia do
   estado ser só do que mudou (esp32-core.js): o estado é a memória linear inteira, heap do emulador incluído,
   então marcar só no barramento não bastava — tem que ser em todo store, e quem faz isso é esta reescrita, na
   carga do módulo.

   Duas formas de marcar, escolhidas por quem chama (opts de transformDirty): um byte por página (store8 de 1,
   sem ler nem somar bit) ou um bit por página (o emulador antigo, 8192 bytes = 256 MB); e com ou sem o cache
   da última página marcada, um global importado (env.pd_last_page, i32 mutável) que quem instancia fornece e
   volta a -1 a cada save/load — sem o cache, nenhum global é importado. Store que cruza a página marca as
   duas. Faixa (copy/fill/init) chama uma função auxiliar acrescentada ao módulo, que marca página a página.
   A cobertura (opts.pages, potência de dois) é o que o mapa alcança: página fora dela marca uma página
   qualquer pela máscara, e quem chama detecta memória maior que a cobertura e volta à foto completa.

   Nada muda de lugar: função auxiliar e tipo novo vão no fim das suas seções, e o único índice que anda é o
   dos globais definidos (+1, pelo global importado, quando há cache). Imports, exports, tabela e memória
   ficam como estavam; seções custom (nomes) saem, porque os índices dentro delas deixariam de valer. Opcode
   que esta reescrita não conhece (SIMD, GC, exceções...) faz ela lançar erro: quem chama volta ao módulo
   original e à cópia completa do estado, em vez de marcar errado em silêncio.
========================================================================= */

export const DIRTY_BYTES = 8192;      // o mapa do emulador antigo (sem pd_dirty_len): 1 bit por página de 4 KB, 256 MB
const PAGE = 4096;

// Stores comuns: opcode -> [tamanho, tipo do valor] (o tipo diz em qual temporário o valor espera)
const STORES = { 0x36: [4, "i32"], 0x37: [8, "i64"], 0x38: [4, "f32"], 0x39: [8, "f64"], 0x3a: [1, "i32"], 0x3b: [2, "i32"], 0x3c: [1, "i64"], 0x3d: [2, "i64"], 0x3e: [4, "i64"] };
// Atômicos que escrevem (0xFE sub): stores, read-modify-write e compare-exchange. [tamanho, tipo, quantos valores]
const ATOMIC = {};
[[0x17, 4, "i32"], [0x18, 8, "i64"], [0x19, 1, "i32"], [0x1a, 2, "i32"], [0x1b, 1, "i64"], [0x1c, 2, "i64"], [0x1d, 4, "i64"]]
  .forEach(([op, size, type], k) => { for (let v = 0; v < 7; v++) ATOMIC[op + v * 7] = [size, type, 1]; ATOMIC[0x48 + k] = [size, type, 2]; });

const uleb = (n) => { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };
const sleb = (n) => { const out = []; for (;;) { let b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { out.push(b); return out; } out.push(b | 0x80); } };
const VALTYPES = new Set([0x7f, 0x7e, 0x7d, 0x7c, 0x7b, 0x70, 0x6f]); // i32/i64/f32/f64/v128/funcref/externref, um byte cada
const name = (s) => { const b = [...new TextEncoder().encode(s)]; return [...uleb(b.length), ...b]; };

class Reader {
  constructor(bytes, at = 0, end = bytes.length) { this.b = bytes; this.i = at; this.end = end; }
  byte() { if (this.i >= this.end) throw new Error("wasm cortado"); return this.b[this.i++]; }
  uleb() { let r = 0, s = 0; for (;;) { const x = this.byte(); r += (x & 0x7f) * 2 ** s; s += 7; if (!(x & 0x80)) return r; if (s > 35) throw new Error("LEB grande demais"); } }
  sleb() { let r = 0, s = 0; for (;;) { const x = this.byte(); r += (x & 0x7f) * 2 ** s; s += 7; if (!(x & 0x80)) return x & 0x40 ? r - 2 ** s : r; if (s > 35) throw new Error("LEB grande demais"); } }
  bytes(n) { if (this.i + n > this.end) throw new Error("wasm cortado"); const out = this.b.subarray(this.i, this.i + n); this.i += n; return out; }
  text() { return new TextDecoder().decode(this.bytes(this.uleb())); }
  // Expressão constante (inicializador de global, deslocamento de segmento): só o que o Rust emite.
  // global.get aqui só pode apontar para global importado, que não anda de índice; outro caso é erro.
  expr(importedGlobals) {
    for (;;) {
      const op = this.byte();
      if (op === 0x0b) return;
      else if (op === 0x41 || op === 0x42) { let x; do { x = this.byte(); } while (x & 0x80); }
      else if (op === 0x43) this.bytes(4);
      else if (op === 0x44) this.bytes(8);
      else if (op === 0x23) { if (this.uleb() >= importedGlobals) throw new Error("global.get de global definido em expressão constante"); }
      else if (op === 0xd0) this.sleb();
      else if (op === 0xd2) this.uleb();
      else if (op >= 0x6a && op <= 0x78) { /* extended-const: add/sub/mul de i32/i64 */ }
      else throw new Error(`expressão constante desconhecida: 0x${op.toString(16)}`);
    }
  }
}

/* Saída em bytes, sem array de números: a reescrita mexe em ~500 mil instruções e não pode custar segundos. */
class Writer {
  constructor(cap = 1 << 20) { this.b = new Uint8Array(cap); this.i = 0; }
  room(n) { if (this.i + n > this.b.length) { const b = new Uint8Array(Math.max(this.b.length * 2, this.i + n)); b.set(this.b.subarray(0, this.i)); this.b = b; } }
  byte(x) { this.room(1); this.b[this.i++] = x; }
  bytes(a) { this.room(a.length); this.b.set(a, this.i); this.i += a.length; }
  uleb(n) { this.room(5); do { let x = n & 0x7f; n >>>= 7; if (n) x |= 0x80; this.b[this.i++] = x; } while (n); }
  sleb(n) { this.room(5); for (;;) { let x = n & 0x7f; n >>= 7; if ((n === 0 && !(x & 0x40)) || (n === -1 && (x & 0x40))) { this.b[this.i++] = x; return; } this.b[this.i++] = x | 0x80; } }
  done() { return this.b.slice(0, this.i); }
}

/* O trecho que marca a página que está no local `page` (usa byte e scratch de rascunho, não mexe na pilha).
   A página já vem mascarada para caber no mapa: endereço fora da memória marca uma página qualquer e o store
   em seguida cai na armadilha do mesmo jeito. O endereço do mapa vai como deslocamento do store/load, não
   como constante somada: é uma instrução a menos por marcação. */
function markPage(w, ctx, page, byte, scratch) {
  if (ctx.byte) { // um byte por página: grava 1, sem ler o que estava lá
    w.byte(0x20); w.uleb(page); w.byte(0x41); w.byte(1);
    w.byte(0x3a); w.byte(0); w.uleb(ctx.dirtyPtr);                            // i32.store8 [page + dirtyPtr] = 1
    return;
  }
  w.byte(0x20); w.uleb(page); w.byte(0x41); w.byte(3); w.byte(0x76);
  w.byte(0x22); w.uleb(byte); w.byte(0x2c); w.byte(0); w.uleb(ctx.dirtyPtr);  // byte = page/8; i32.load8_u [byte + dirtyPtr]
  w.byte(0x41); w.byte(1); w.byte(0x20); w.uleb(page); w.byte(0x41); w.byte(7); w.byte(0x71); w.byte(0x74); w.byte(0x72); // 1 << (page%8), or
  w.byte(0x21); w.uleb(scratch); w.byte(0x20); w.uleb(byte); w.byte(0x20); w.uleb(scratch);
  w.byte(0x3a); w.byte(0); w.uleb(ctx.dirtyPtr);                              // i32.store8
}

/* Marcação de um store de `size` bytes com deslocamento `offset`, cujo endereço está no local `addr`.
   Com cache, se a página é a última marcada não faz nada além de conferir; sem cache, marca sempre (o
   store8 de 1 é barato e o cache troca de página o tempo todo entre a SRAM e as estruturas do emulador).
   Cruzando a página (o último byte cai na seguinte), marca as duas: a conferência é pelo resto do endereço,
   que é mais curta que recalcular a página do fim. */
function markStore(w, ctx, offset, size) {
  const { last, at } = ctx;
  const mask = () => { if (ctx.pages < 1048576) { w.byte(0x41); w.sleb(ctx.pages - 1); w.byte(0x71); } }; // cobertura de 4 GB dispensa a máscara
  w.byte(0x20); w.uleb(at.addr);
  if (offset) { w.byte(0x41); w.sleb(offset); w.byte(0x6a); }
  if (size > 1) { w.byte(0x22); w.uleb(at.eff); } // o endereço efetivo só volta na conferência do cruzamento
  w.byte(0x41); w.byte(12); w.byte(0x76); mask();
  if (ctx.byte && !ctx.cache) {
    // A página fica na pilha e é o próprio endereço do store8: sem local, sem reler. O cruzamento, raro,
    // recalcula a página do endereço efetivo
    w.byte(0x41); w.byte(1); w.byte(0x3a); w.byte(0); w.uleb(ctx.dirtyPtr);
    if (size > 1) {
      w.byte(0x20); w.uleb(at.eff); w.byte(0x41); w.sleb(PAGE - 1); w.byte(0x71);
      w.byte(0x41); w.sleb(PAGE - size); w.byte(0x4b); w.byte(0x04); w.byte(0x40); // (eff % 4096) > 4096 - size: cruza
      w.byte(0x20); w.uleb(at.eff); w.byte(0x41); w.byte(12); w.byte(0x76); w.byte(0x41); w.byte(1); w.byte(0x6a);
      w.byte(0x41); w.sleb(ctx.pages - 1); w.byte(0x71); // aqui a máscara fica: a página seguinte pode passar do mapa
      w.byte(0x41); w.byte(1); w.byte(0x3a); w.byte(0); w.uleb(ctx.dirtyPtr);
      w.byte(0x0b);
    }
    return;
  }
  w.byte(0x22); w.uleb(at.page); // a página fica na pilha para comparar com o cache, e no local para marcar
  if (ctx.cache) {
    w.byte(0x23); w.uleb(last); w.byte(0x47); w.byte(0x04); w.byte(0x40);       // page != last?
    markPage(w, ctx, at.page, at.byte, at.scratch);
    w.byte(0x20); w.uleb(at.page); w.byte(0x24); w.uleb(last); w.byte(0x0b);
  } else { w.byte(0x1a); markPage(w, ctx, at.page, at.byte, at.scratch); }     // sem cache: joga a cópia da pilha fora e marca sempre
  if (size > 1) {
    w.byte(0x20); w.uleb(at.eff); w.byte(0x41); w.sleb(PAGE - 1); w.byte(0x71);
    w.byte(0x41); w.sleb(PAGE - size); w.byte(0x4b); w.byte(0x04); w.byte(0x40); // (eff % 4096) > 4096 - size: cruza
    w.byte(0x20); w.uleb(at.page); w.byte(0x41); w.byte(1); w.byte(0x6a);
    w.byte(0x41); w.sleb(ctx.pages - 1); w.byte(0x71);
    w.byte(0x21); w.uleb(at.p2);
    // Com cache, last é a página do começo a esta altura, então a seguinte nunca é a última: marca direto
    markPage(w, ctx, at.p2, at.byte, at.scratch);
    if (ctx.cache) { w.byte(0x20); w.uleb(at.p2); w.byte(0x24); w.uleb(last); }
    w.byte(0x0b);
  }
}

/* A função auxiliar de faixa: marca as páginas de [addr, addr+len), cortando no limite do mapa.
   Parâmetros addr/len; locais page, end, byte, scratch. O corpo já nasce com os índices finais. */
function rangeHelper(ctx) {
  const { last } = ctx, limit = ctx.pages * PAGE, w = new Writer(256);
  const [addr, len, page, end, byte, scratch] = [0, 1, 2, 3, 4, 5];
  const get = (l) => { w.byte(0x20); w.uleb(l); }, set = (l) => { w.byte(0x21); w.uleb(l); }, konst = (n) => { w.byte(0x41); w.sleb(n); };
  get(len); w.byte(0x45); w.byte(0x04); w.byte(0x40); w.byte(0x0f); w.byte(0x0b);            // len == 0: nada
  if (ctx.pages >= 1048576) { // o mapa cobre os 4 GB: não há limite para cortar, e addr+len com volta é armadilha certa (nada é escrito)
    get(addr); get(len); w.byte(0x6a); w.byte(0x22); w.uleb(scratch);
    get(addr); w.byte(0x49); w.byte(0x04); w.byte(0x40);                                        // fim (na pilha) < addr: volta
    get(addr); konst(12); w.byte(0x76); set(page); markPage(w, ctx, page, byte, scratch); w.byte(0x0f); w.byte(0x0b);
  } else {
    get(addr); konst(limit); w.byte(0x4b); w.byte(0x04); w.byte(0x40); w.byte(0x0f); w.byte(0x0b); // addr além do mapa: nada (o copy/fill cai na armadilha)
    get(addr); get(len); w.byte(0x6a); w.byte(0x22); w.uleb(scratch);                          // fim = addr+len; com volta ou além do limite vira o limite
    get(addr); w.byte(0x49); get(scratch); konst(limit); w.byte(0x4b); w.byte(0x72);
    w.byte(0x04); w.byte(0x40); konst(limit); set(scratch); w.byte(0x0b);
  }
  get(addr); konst(12); w.byte(0x76); set(page);
  get(scratch); konst(1); w.byte(0x6b); konst(12); w.byte(0x76); set(end);                   // primeira e última página
  if (ctx.cache) {
    get(page); get(end); w.byte(0x46); get(page); w.byte(0x23); w.uleb(last); w.byte(0x46); w.byte(0x71);
    w.byte(0x04); w.byte(0x40); w.byte(0x0f); w.byte(0x0b);                                    // uma página só, e é a última marcada: nada
  }
  w.byte(0x02); w.byte(0x40); w.byte(0x03); w.byte(0x40);                                    // block { loop {
  markPage(w, ctx, page, byte, scratch);
  get(page); konst(1); w.byte(0x6a); w.byte(0x22); w.uleb(page); get(end); w.byte(0x4b);
  w.byte(0x0d); w.byte(1); w.byte(0x0c); w.byte(0); w.byte(0x0b); w.byte(0x0b);
  if (ctx.cache) { get(end); w.byte(0x24); w.uleb(last); }
  w.byte(0x0b);
  const body = new Writer(w.i + 8);
  body.byte(1); body.byte(4); body.byte(0x7f); // um grupo: 4 locais i32
  body.bytes(w.b.subarray(0, w.i));
  const out = new Writer(body.i + 5);
  out.uleb(body.i); out.bytes(body.b.subarray(0, body.i));
  return out.done();
}

/* Uma função reescrita: locais de rascunho no fim (endereço, página, efetivo, tmp, byte, scratch, valores),
   marcação antes de cada escrita, global definido andando +1. `params` é quantos parâmetros ela tem. */
function rewriteFunction(r, ctx, params) {
  const groups = [], declared = r.uleb();
  let locals = params;
  for (let k = 0; k < declared; k++) { const n = r.uleb(), type = r.byte(); if (!VALTYPES.has(type)) throw new Error("tipo de local desconhecido"); groups.push([n, type]); locals += n; }
  const at = { addr: locals, page: locals + 1, eff: locals + 2, tmp: locals + 3, byte: locals + 4, scratch: locals + 5, p2: locals + 6, i32: locals + 7, i64: locals + 8, i64b: locals + 9, f32: locals + 10, f64: locals + 11 };
  const w = new Writer((r.end - r.i) * 4 + 64);
  const memarg = () => { const align = r.uleb(), offset = r.uleb(); if (align & 0x40) throw new Error("memória múltipla não é suportada"); return [align, offset]; };
  const globalIndex = (i) => (ctx.cache && i >= ctx.importedGlobals ? i + 1 : i);
  const get = (l) => { w.byte(0x20); w.uleb(l); }, set = (l) => { w.byte(0x21); w.uleb(l); }, tee = (l) => { w.byte(0x22); w.uleb(l); };
  for (;;) {
    const op = r.byte();
    if (op === 0x0b && r.i >= r.end) { w.byte(op); break; } // o end da função
    if (STORES[op]) {
      const [size, type] = STORES[op], [align, offset] = memarg();
      set(at[type]); tee(at.addr); // valor espera, endereço fica na pilha e no local
      markStore(w, ctxAt(ctx, at), offset, size);
      get(at[type]); w.byte(op); w.uleb(align); w.uleb(offset);
    } else if (op === 0xfe) { // atômicos
      const sub = r.uleb();
      if (sub === 0x03) { w.byte(op); w.uleb(sub); w.byte(r.byte()); continue; } // atomic.fence
      const [align, offset] = memarg();
      if (ATOMIC[sub]) {
        const [size, type, values] = ATOMIC[sub], second = type === "i64" ? at.i64b : at.tmp;
        if (values === 2) set(second);
        set(at[type]); tee(at.addr);
        markStore(w, ctxAt(ctx, at), offset, size);
        get(at[type]);
        if (values === 2) get(second);
        w.byte(op); w.uleb(sub); w.uleb(align); w.uleb(offset);
      } else if (sub <= 0x02 || (sub >= 0x10 && sub <= 0x16)) { w.byte(op); w.uleb(sub); w.uleb(align); w.uleb(offset); } // notify/wait/loads: não escrevem
      else throw new Error(`atômico desconhecido: 0xfe ${sub}`);
    } else if (op === 0xfc) { // miscelânea: bulk memory e truncamentos saturados
      const sub = r.uleb();
      if (sub <= 7) { w.byte(op); w.byte(sub); }
      else if (sub === 8 || sub === 10 || sub === 11) { // memory.init/copy/fill: [destino, fonte ou valor, tamanho]
        const extra = sub === 8 ? [r.uleb(), r.byte(), true] : sub === 10 ? [r.byte(), r.byte(), false] : [r.byte(), null, false];
        set(at.tmp); set(at.i32); tee(at.addr);
        get(at.addr); get(at.tmp); w.byte(0x10); w.uleb(ctx.helper);
        get(at.i32); get(at.tmp); w.byte(op); w.byte(sub);
        if (extra[2]) w.uleb(extra[0]); else w.byte(extra[0]);
        if (extra[1] !== null) w.byte(extra[1]);
      }
      else if (sub === 9 || sub === 13) { w.byte(op); w.byte(sub); w.uleb(r.uleb()); } // data.drop/elem.drop
      else if (sub === 12 || sub === 14) { w.byte(op); w.byte(sub); w.uleb(r.uleb()); w.uleb(r.uleb()); } // table.init/copy
      else if (sub >= 15 && sub <= 17) { w.byte(op); w.byte(sub); w.uleb(r.uleb()); } // table.grow/size/fill
      else throw new Error(`0xfc desconhecido: ${sub}`);
    } else if (op === 0x02 || op === 0x03 || op === 0x04) { w.byte(op); w.sleb(r.sleb()); } // block/loop/if
    else if (op === 0x0c || op === 0x0d || op === 0x10 || op === 0x12 || (op >= 0x20 && op <= 0x22) || op === 0x25 || op === 0x26 || op === 0xd2)
      { w.byte(op); w.uleb(r.uleb()); } // br/br_if/call/return_call/local/table.get/set/ref.func: índices que não andam
    else if (op === 0x23 || op === 0x24) { w.byte(op); w.uleb(globalIndex(r.uleb())); }
    else if (op === 0x0e) { const n = r.uleb(); w.byte(op); w.uleb(n); for (let k = 0; k <= n; k++) w.uleb(r.uleb()); }
    else if (op === 0x11 || op === 0x13) { w.byte(op); w.uleb(r.uleb()); w.uleb(r.uleb()); } // call_indirect: tipo e tabela
    else if (op === 0x1c) { const n = r.uleb(); w.byte(op); w.uleb(n); w.bytes(r.bytes(n)); } // select com tipo
    else if (op >= 0x28 && op <= 0x35) { const [align, offset] = memarg(); w.byte(op); w.uleb(align); w.uleb(offset); } // loads
    else if (op === 0x3f || op === 0x40) { w.byte(op); w.byte(r.byte()); } // memory.size/grow
    else if (op === 0x41 || op === 0x42) { w.byte(op); let x; do { x = r.byte(); w.byte(x); } while (x & 0x80); } // constante: bytes crus (i64 não cabe num número JS)
    else if (op === 0x43) { w.byte(op); w.bytes(r.bytes(4)); }
    else if (op === 0x44) { w.byte(op); w.bytes(r.bytes(8)); }
    else if (op === 0xd0) { w.byte(op); w.sleb(r.sleb()); } // ref.null
    else if (op === 0x00 || op === 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || op === 0xd1 || (op >= 0x45 && op <= 0xc4)) w.byte(op);
    else throw new Error(`opcode desconhecido: 0x${op.toString(16)}`);
  }
  const localGroups = [...groups, [8, 0x7f], [2, 0x7e], [1, 0x7d], [1, 0x7c]];
  const body = new Writer(w.i + 32);
  body.uleb(localGroups.length);
  for (const [n, type] of localGroups) { body.uleb(n); body.byte(type); }
  body.bytes(w.b.subarray(0, w.i));
  const out = new Writer(body.i + 5);
  out.uleb(body.i); out.bytes(body.b.subarray(0, body.i));
  return out.done();
}
const ctxAt = (ctx, at) => ({ ...ctx, at });

/* Reescreve o módulo: devolve os bytes novos, ou lança erro se algo não for conhecido.
   dirtyPtr é o endereço do mapa, lido de uma instância-sonda do módulo original (ele não anda: a reescrita
   não muda a memória nem os segmentos de dados). opts: { byte, cache, pages } — byte por página ou bit por
   página, com ou sem o cache da última página, e quantas páginas o mapa cobre (potência de dois). O padrão
   é a forma medida como a mais barata: um byte por página, sem cache, cobrindo os 4 GB (mapa de 1 MB, e a
   página sai do endereço sem máscara). */
export function transformDirty(input, dirtyPtr, opts = {}) {
  const byte = opts.byte !== false, cache = !!opts.cache, pages = opts.pages || 1048576;
  if (!(pages > 0) || (pages & (pages - 1))) throw new Error("cobertura do mapa não é potência de dois");
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 8 || bytes[0] !== 0x00 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d) throw new Error("não é um módulo WebAssembly");
  const sections = [];
  for (let r = new Reader(bytes, 8); r.i < bytes.length;) {
    const id = r.byte(), size = r.uleb(), start = r.i;
    if (start + size > bytes.length) throw new Error("seção cortada");
    sections.push({ id, start, end: start + size });
    r.i = start + size;
  }
  const section = (id) => sections.find((s) => s.id === id);

  // Tipos: quantos parâmetros cada um tem (para saber onde começam os locais de cada função)
  const types = [];
  if (section(1)) {
    const r = new Reader(bytes, section(1).start, section(1).end), n = r.uleb();
    for (let k = 0; k < n; k++) {
      if (r.byte() !== 0x60) throw new Error("tipo que não é de função");
      const params = r.uleb();
      for (let j = 0; j < params; j++) if (!VALTYPES.has(r.byte())) throw new Error("tipo de parâmetro desconhecido");
      const results = r.uleb();
      for (let j = 0; j < results; j++) if (!VALTYPES.has(r.byte())) throw new Error("tipo de resultado desconhecido");
      types.push(params);
    }
  }
  // Imports: quantas funções e globais vêm de fora (o global novo entra no fim, com o próximo índice de global)
  let importedFuncs = 0, importedGlobals = 0;
  if (section(2)) {
    const r = new Reader(bytes, section(2).start, section(2).end), n = r.uleb();
    for (let k = 0; k < n; k++) {
      const mod = r.text(), field = r.text(), kind = r.byte();
      if (mod === "env" && field === "pd_last_page") throw new Error("módulo já reescrito");
      if (kind === 0) { r.uleb(); importedFuncs++; }
      else if (kind === 1) { r.byte(); const flags = r.uleb(); r.uleb(); if (flags & 1) r.uleb(); }
      else if (kind === 2) { const flags = r.uleb(); r.uleb(); if (flags & 1) r.uleb(); }
      else if (kind === 3) { r.byte(); r.byte(); importedGlobals++; }
      else throw new Error(`import desconhecido: ${kind}`);
    }
  }
  // Funções definidas e o tipo de cada uma
  const funcTypes = [];
  if (section(3)) {
    const r = new Reader(bytes, section(3).start, section(3).end), n = r.uleb();
    for (let k = 0; k < n; k++) funcTypes.push(r.uleb());
  }
  const ctx = { dirtyPtr, byte, cache, pages, last: importedGlobals, importedGlobals, helper: importedFuncs + funcTypes.length };

  const out = new Writer(bytes.length * 4);
  out.bytes([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  const emit = (id, payload) => { out.byte(id); out.uleb(payload.length); out.bytes(payload); };
  const raw = (s) => bytes.subarray(s.start, s.end);
  const counted = (s, extra) => { // seção com contagem: a mesma, com +1 e um item a mais no fim
    const r = new Reader(bytes, s.start, s.end), n = r.uleb(), w = new Writer(s.end - s.start + extra.length + 5);
    w.uleb(n + 1); w.bytes(bytes.subarray(r.i, s.end)); w.bytes(extra);
    return w.done();
  };
  for (const s of sections) {
    if (s.id === 0) continue; // custom (nomes): os índices lá dentro deixariam de valer
    else if (s.id === 1) emit(1, counted(s, [0x60, 2, 0x7f, 0x7f, 0])); // o tipo da auxiliar: (i32, i32) -> ()
    else if (s.id === 2) emit(2, cache ? counted(s, [...name("env"), ...name("pd_last_page"), 3, 0x7f, 1]) : raw(s)); // sem cache, nenhum global novo
    else if (s.id === 3) emit(3, counted(s, uleb(types.length))); // a auxiliar, com o tipo novo
    else if (s.id === 6) { // globais definidos: conferir os inicializadores e copiar
      const r = new Reader(bytes, s.start, s.end), n = r.uleb();
      for (let k = 0; k < n; k++) { if (!VALTYPES.has(r.byte())) throw new Error("tipo de global desconhecido"); r.byte(); r.expr(importedGlobals); }
      emit(6, raw(s));
    } else if (s.id === 7) { // exports: global definido anda +1
      const r = new Reader(bytes, s.start, s.end), n = r.uleb(), payload = new Writer(s.end - s.start + 8);
      payload.uleb(n);
      for (let k = 0; k < n; k++) {
        const field = r.text(), kind = r.byte(), index = r.uleb();
        payload.bytes(name(field)); payload.byte(kind); payload.uleb(cache && kind === 3 && index >= importedGlobals ? index + 1 : index);
      }
      emit(7, payload.done());
    } else if (s.id === 9) { // elementos: conferir os deslocamentos e copiar (índices de função não andam)
      const r = new Reader(bytes, s.start, s.end), n = r.uleb();
      for (let k = 0; k < n; k++) {
        const kind = r.uleb();
        if (kind === 0) { r.expr(importedGlobals); const m = r.uleb(); for (let j = 0; j < m; j++) r.uleb(); }
        else if (kind === 1 || kind === 3) { if (r.byte() !== 0) throw new Error("elemento desconhecido"); const m = r.uleb(); for (let j = 0; j < m; j++) r.uleb(); }
        else if (kind === 2) { r.uleb(); r.expr(importedGlobals); if (r.byte() !== 0) throw new Error("elemento desconhecido"); const m = r.uleb(); for (let j = 0; j < m; j++) r.uleb(); }
        else if (kind === 4) { r.expr(importedGlobals); const m = r.uleb(); for (let j = 0; j < m; j++) r.expr(importedGlobals); }
        else if (kind === 5 || kind === 7) { r.sleb(); const m = r.uleb(); for (let j = 0; j < m; j++) r.expr(importedGlobals); }
        else if (kind === 6) { r.uleb(); r.expr(importedGlobals); r.sleb(); const m = r.uleb(); for (let j = 0; j < m; j++) r.expr(importedGlobals); }
        else throw new Error(`elemento desconhecido: ${kind}`);
      }
      emit(9, raw(s));
    } else if (s.id === 10) { // código: cada função reescrita, e a auxiliar no fim
      const r = new Reader(bytes, s.start, s.end), n = r.uleb();
      if (n !== funcTypes.length) throw new Error("código e funções não batem");
      const payload = new Writer((s.end - s.start) * 4);
      payload.uleb(n + 1);
      for (let k = 0; k < n; k++) {
        const size = r.uleb(), end = r.i + size;
        payload.bytes(rewriteFunction(new Reader(bytes, r.i, end), ctx, types[funcTypes[k]] ?? 0));
        r.i = end;
      }
      payload.bytes(rangeHelper(ctx));
      emit(10, payload.done());
    } else if (s.id === 11) { // dados: conferir os deslocamentos e copiar
      const r = new Reader(bytes, s.start, s.end), n = r.uleb();
      for (let k = 0; k < n; k++) {
        const kind = r.uleb();
        if (kind === 0) r.expr(importedGlobals);
        else if (kind === 2) { r.uleb(); r.expr(importedGlobals); }
        else if (kind !== 1) throw new Error(`dado desconhecido: ${kind}`);
        r.bytes(r.uleb());
      }
      emit(11, raw(s));
    } else if (s.id === 4 || s.id === 5 || s.id === 8 || s.id === 12) emit(s.id, raw(s)); // tabela, memória, start, contagem de dados
    else throw new Error(`seção desconhecida: ${s.id}`);
  }
  if (!section(1) || !section(2) || !section(3) || !section(10)) throw new Error("módulo sem tipo/import/função/código");
  return out.done();
}
