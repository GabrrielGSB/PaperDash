/* =========================================================================
   SPICE Studio — esp32/esp32-core.js  (módulo ES)
   Um ESP32 emulado (vendor/esp32/, em WebAssembly): roda o programa até um ciclo, anota cada mudança de pino com o ciclo dela, e guarda
   e retoma o próprio estado. Tem os mesmos métodos do Uno (arduino/arduino-core.js), e por isso o arduino-sync.js serve aos dois.
   Sem DOM: usado pelo Worker e nos testes.
   O tempo é o do barramento do emulador, sempre a 240 MHz, qualquer que seja o relógio do processador.
========================================================================= */
import "./esp32-chips.js"; // põe Esp32Chips em globalThis
import "./esp32-map.js";   // e ESP32, os registradores
import { EspI2c } from "./esp32-i2c.js";
import { transformDirty, DIRTY_BYTES } from "./esp32-dirty.js";

export const F = 240e6;
const SLICE = 60000;       // ciclos: 250 us entre uma olhada e outra nos periféricos que geram bordas
const SLICE_MAX = 960000;  // 4 ms: a fatia cresce até aqui quando quase nenhuma borda sai dela, e volta a cair se saírem muitas
const ROUND = 256;         // instruções de cada núcleo por vez; o instante de uma borda é o do bloco de instruções que a fez
const FLASH = { table: 0x8000, nvs: 0x9000, app: 0x10000 }; // e o carregador, em chip.boot
const EV = { PIN: 1, PWM: 2, PWM_HZ: 3, DAC: 4, UART: 5, SPI: 6, RGB: 7 };
const MODES = [{ mode: "out", high: false }, { mode: "out", high: true }, { mode: "in", high: false }, { mode: "up", high: true }, { mode: "down", high: false }];
const CORES = 0xc0000000; // os registradores dos núcleos (esp32-map.js)
const HOW = { change: 0, eq: 1, ne: 2, gt: 3, lt: 4 }; // condição de uma parada por valor
const FULL = 65535;        // PWM sempre em alto
const ROM_BAUD = 115200 * 80 / 26; // ao ligar, a ROM supõe um cristal de 26 MHz, e o emulador faz a conta com 80: a velocidade de verdade é 115200
const LATER = 20000;       // bordas de UART e SPI que esperam a hora
const CACHED = 6000;       // blocos traduzidos guardados
const PAGE = 4096;         // a página da cópia incremental do estado
const REBASE = 3072;       // páginas guardadas além da foto base: tira foto nova (12 MB de páginas já não compensam)

/* Duas cópias de Esp32.save() são do mesmo estado? A memória não é comparada: quem garante é o contador de
   versão (toda entrada de fora o incrementa, ver Esp32.bump) mais os metadados que o JS guarda fora dela —
   instante, modos e níveis dos pinos, PWM/DAC/UART/SPI/I2C, pedido de ADC, peças e PWM médio. É a validação
   do adiantamento (lookAhead do arduino-sync.js): a cópia suposta e a cópia real do começo do trecho. As
   listas do que já saiu (edges, serial...) não contam: elas são esvaziadas quando o trecho é confirmado */
export function sameState(a, b) {
  if (!a || !b) return false;
  const list = (x, y) => x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
  const record = (x, y, fields) => {
    const keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every((k) => k in y && (fields ? fields.every((f) => Object.is(x[k][f], y[k][f])) : Object.is(x[k], y[k])));
  };
  return a.now === b.now && a.version === b.version && a.gen === b.gen && a.size === b.size && a.received === b.received
    && a.baud === b.baud && a.rgb === b.rgb && a.dead === b.dead && a.sliceLen === b.sliceLen
    && list(Object.values(a.request || {}), Object.values(b.request || {}))
    && record(a.modes, b.modes) && record(a.dac, b.dac) && record(a.last, b.last) && record(a.lineOf, b.lineOf)
    && record(a.pwm, b.pwm, ["hz", "duty", "from", "k"]) && record(a.avgVolts || {}, b.avgVolts || {})
    && list(a.miso, b.miso) && a.uart.length === b.uart.length && a.uart.every((u, i) => record(u, b.uart[i]))
    && a.i2c.from === b.i2c.from
    && a.events.length === b.events.length && a.events.every(([c, f], i) => c === b.events[i][0] && f === b.events[i][1])
    && a.later.length === b.later.length && a.later.every((e, i) => list(e, b.later[i]))
    && (a.averaged || []).length === (b.averaged || []).length && (a.averaged || []).every((p) => (b.averaged || []).includes(p))
    && a.gadgets.length === b.gadgets.length && a.gadgets.every((g, i) => record(g, b.gadgets[i]));
}

// A família de cada placa, para o arduino-sync.js. ahead: adiantar o trecho seguinte (lookAhead) DESLIGADO:
// medido sobre a cópia incremental otimizada, ele perdeu nesta VM compartilhada (blink +20%, ADC+PWM +22%,
// periféricos +6% de parede contra o mesmo código sem adiantar; só o S3 blink ganhou) — emulador e ngspice
// disputam o mesmo processador e as cópias delta da especulação custam mais que a sobreposição. A
// infraestrutura fica (validação por metadados+versão, cópias delta, lugares do JIT append-only, teste
// esp32-ahead ligando na mão): religar é trocar ahead por (uno) => !!uno.incremental, depois de medir num
// aparelho com núcleos livres. Sem a cópia incremental (emulador antigo) nunca adianta.
// aheadMin: trecho simulado mínimo para especular (ciclos) · aheadChunk: o maior trecho especulado (segundos)
// · aheadFast: no modo rápido não especula (as entradas só são vistas entre trechos, a previsão erra demais)
const family = (chip) => ({
  clock: F, vcc: 3.3, high: 0.75 * 3.3, low: 0.25 * 3.3, ohms: { out: 30, in: 1e8, up: 45e3, down: 45e3, dac: 100 }, amps: 0.04, most: 3.9, steps: 4096, heavy: true, chunk: 5e-2, // trecho maior: a cópia do estado custa caro, então ela é feita menos vezes; voltar refaz mais, e o trecho cai pela metade
  ahead: false, aheadMin: F / 100, aheadChunk: 5e-2, aheadFast: false, aheadPauseOnWaste: true, aheadMinSegment: 5e-3, sameState,
  channel: (p) => (chip.analog.includes(p) ? chip.pins[p] : -1),
  chip: () => chip,
  make: (program, options) => new Esp32(program, { ...options, chip })
});
export const ESP = family(globalThis.Esp32Chips.esp32), FAMILIES = { esp32: ESP, esp32s3: family(globalThis.Esp32Chips.esp32s3) };

/* O que não muda de um programa para o outro: o emulador, a ROM do chip e o começo da Flash. files: { wasm, rom, boot, table }, em bytes.
   Se o emulador tem o mapa de páginas sujas (pd_dirty_ptr/pd_dirty_clear), ele é reescrito para marcar cada
   escrita (esp32-dirty.js, e os blocos do JIT idem, no Jit abaixo) e a cópia do estado vira só das páginas que
   mudaram. O endereço e o tamanho do mapa saem de uma instância-sonda do módulo original, sem pd_new: a
   reescrita não muda a memória, então eles valem para o módulo reescrito. Com pd_dirty_len o mapa é um byte
   por página; sem ele (emulador antigo), um bit por página em 8192 bytes. Qualquer falha no caminho volta ao
   módulo original e à cópia completa, como antes.
   O kit fica guardado por placa: prepare repetido com os mesmos arquivos devolve o kit que já existe, sem
   reescrever nem recompilar o módulo (a reescrita é a parte cara, ~100-300 ms por chip). O kit também guarda
   os blocos do JIT já transformados e compilados (Jit abaixo), que a próxima placa do mesmo chip reaproveita.
   opts.dirty força a forma de marcar ("byte-cache", "byte-nocache", "bit-cache", "bit-nocache", ou false para
   não reescrever): é para medir as formas lado a lado; sem opts vale a forma do emulador carregado. */
const kits = {};
const hashOf = (bytes) => { let h = bytes.length | 0; for (let i = 0; i < bytes.length; i++) h = (Math.imul(h, 31) + bytes[i]) | 0; return h; };
export async function prepare(files, board = "esp32", opts = {}) {
  const bytes = files.wasm instanceof Uint8Array ? files.wasm : new Uint8Array(files.wasm);
  const rom = new Uint8Array(files.rom), boot = new Uint8Array(files.boot), table = new Uint8Array(files.table);
  const variant = opts.dirty === undefined ? "auto" : String(opts.dirty);
  const old = kits[board], refs = [files.wasm, files.rom, files.boot, files.table];
  const marks = old && old.variant === variant && !old.refs.every((r, i) => r === refs[i])
    ? [bytes, rom, boot, table].map((b) => [b.length, hashOf(b)]) : null;
  if (old && old.variant === variant && (!marks || old.marks.every((m, i) => m[0] === marks[i][0] && m[1] === marks[i][1]))) {
    old.cachedPrepares++;
    return old;
  }
  const t0 = performance.now();
  let module = await WebAssembly.compile(bytes), dirtyPtr = 0, dirtyBytes = 0, dirtyByte = false, dirtyCache = true, coveragePages = 0;
  const stats = { compileOrigMs: performance.now() - t0, probeMs: 0, transformMs: 0, compileMs: 0 };
  try {
    const names = WebAssembly.Module.exports(module).map((e) => e.name);
    if (opts.dirty !== false && names.includes("pd_dirty_ptr") && names.includes("pd_dirty_clear")) {
      const imports = {};
      for (const imp of WebAssembly.Module.imports(module)) {
        if (imp.kind !== "function") throw new Error("import que não é função");
        (imports[imp.module] ||= {})[imp.name] = () => 0;
      }
      const tp = performance.now();
      const probe = new WebAssembly.Instance(module, imports).exports, ptr = probe.pd_dirty_ptr();
      const hasLen = names.includes("pd_dirty_len"), len = hasLen ? probe.pd_dirty_len() : DIRTY_BYTES;
      stats.probeMs = performance.now() - tp;
      if (!(ptr > 0) || !(len > 0) || ptr + len > probe.memory.buffer.byteLength) throw new Error("mapa de páginas fora da memória");
      const form = variant === "auto" ? (hasLen ? "byte-nocache" : "bit-cache") : variant;
      dirtyByte = form.startsWith("byte");
      dirtyCache = !form.includes("nocache");
      coveragePages = form.endsWith("-4g") ? 1048576 : dirtyByte ? len : len * 8; // -4g: mapa de 1 MB, página sem máscara
      const tt = performance.now();
      const rewritten = transformDirty(bytes, ptr, { byte: dirtyByte, cache: dirtyCache, pages: coveragePages });
      stats.transformMs = performance.now() - tt;
      const tc = performance.now();
      module = await WebAssembly.compile(rewritten);
      stats.compileMs = performance.now() - tc;
      dirtyPtr = ptr; dirtyBytes = len;
    }
  } catch { dirtyPtr = 0; dirtyBytes = 0; coveragePages = 0; }
  stats.totalMs = performance.now() - t0;
  kits[board] = { module, dirtyPtr, dirtyBytes, dirtyByte, dirtyCache, coveragePages, rom, boot, table,
    variant, marks: marks || [bytes, rom, boot, table].map((b) => [b.length, hashOf(b)]), refs, jitCache: new Map(), cachedPrepares: 0, prepareStats: stats };
  return kits[board];
}
export async function prepareFrom(base, board = "esp32") {
  if (kits[board]) return;
  const get = async (name) => { const res = await fetch(new URL(name, base)); if (!res.ok) throw new Error(`Falta o arquivo ${name} do emulador do ESP32.`); return res.arrayBuffer(); };
  const [wasm, rom, boot, table] = await Promise.all([...globalThis.Esp32Chips[board].files, "partitions.bin"].map(get));
  await prepare({ wasm, rom, boot, table }, board);
}

export const { encode, decode, check } = globalThis.Esp32Chips;

/* Os blocos que o emulador traduz para WebAssembly. Cada bloco distinto mora num lugar só da tabela, para
   sempre (append-only): cópias do estado vivas ao mesmo tempo — a do começo do trecho, a do adiantamento, a
   do fim dele — guardam na memória do emulador o número do lugar, e reciclar o lugar de um bloco descartado
   (ou anulá-lo ao voltar no tempo) quebraria a cópia antiga que ainda aponta para ele. Bloco que o emulador
   descarta continua na tabela; se ele pedir o mesmo bloco de novo, recebe o mesmo lugar. A tabela cresce só
   com blocos distintos do programa, não com voltas no tempo nem com especulações descartadas.
   Com a cópia incremental ligada, cada bloco nasce reescrito pela mesma marcação do módulo principal
   (esp32-dirty.js, mesmo mapa e mesmo cache de última página): bloco que a reescrita não conhece é recusado
   e o emulador interpreta, porque bloco traduzido sem marcação estragaria a cópia em silêncio. A decisão de
   marcar é da criação da placa, e o cache guarda se o bloco nasceu marcado: nenhum bloco sem marcação é
   reusado com a cópia incremental ligada.
   O bloco transformado e compilado (o WebAssembly.Module) fica no kit da placa, não na placa: a próxima placa
   do mesmo chip — outro programa, um reset, a mesma simulação de novo — só instancia o módulo com a memória,
   a tabela e o cache de última página dela, sem reescrever nem recompilar. A chave separa marcado de não
   marcado, e o kit já separa chip e forma de marcação (o endereço do mapa vai embutido no bloco). Recusa
   também fica no kit: os mesmos bytes não tentam de novo em placa nenhuma. O despejo é o de antes (passou de
   CACHED, limpa): módulo já instanciado continua valendo para quem o usa, porque a instância segura a
   referência; limpar só faz a próxima placa recompilar. */
class Jit {
  constructor(uno, kit) {
    this.uno = uno; this.kit = kit; this.mark = uno.incremental;
    this.made = []; this.gone = []; this.known = new Map(); // lugares já dados a blocos distintos, e os que o emulador descartou (continuam valendo)
    this.count = 0; this.refused = 0; this.lastRefusal = null;
    this.hits = 0; this.misses = 0; this.transformMs = 0; this.compileMs = 0; this.instantiateMs = 0;
  }
  compile(ptr, len) {
    const { uno, kit } = this, bytes = new Uint8Array(uno.x.memory.buffer, ptr, len), table = uno.x.__indirect_function_table;
    let h = len;
    for (let i = 0; i < len; i++) h = (Math.imul(h, 31) + bytes[i]) | 0;
    const key = (this.mark ? "m" : "u") + h;
    const same = (entry) => entry && entry.bytes.length === len && entry.bytes.every((b, i) => b === bytes[i]);
    const mine = this.known.get(key);
    if (same(mine)) {
      if (!mine.run) return 0; // já recusado nesta placa: interpreta, sem tentar de novo
      return this.place(mine);
    }
    const shared = kit.jitCache.get(key);
    let entry = same(shared) ? shared : null;
    if (entry && !entry.module) { // recusado numa placa anterior do mesmo chip: não tenta de novo
      this.known.set(key, { bytes: entry.bytes, run: null });
      this.refused++; this.lastRefusal = entry.refusal;
      return 0;
    }
    if (!entry) {
      this.misses++;
      const copy = bytes.slice();
      try {
        const t0 = performance.now();
        const code = this.mark ? transformDirty(copy, uno.dirtyPtr, { byte: kit.dirtyByte, cache: kit.dirtyCache, pages: kit.coveragePages }) : copy;
        const t1 = performance.now();
        const module = new WebAssembly.Module(code);
        const t2 = performance.now();
        this.transformMs += t1 - t0; this.compileMs += t2 - t1;
        entry = { bytes: copy, module, marked: this.mark };
      } catch (e) { // sem tradução (ou sem marcação, com a cópia incremental), ele interpreta
        this.refused++; this.lastRefusal = e.message;
        if (kit.jitCache.size > CACHED) kit.jitCache.clear();
        kit.jitCache.set(key, { bytes: copy, module: null, marked: this.mark, refusal: e.message });
        this.known.set(key, { bytes: copy, run: null });
        return 0;
      }
      if (kit.jitCache.size > CACHED) kit.jitCache.clear();
      kit.jitCache.set(key, entry);
    } else this.hits++;
    let run;
    try {
      const t0 = performance.now();
      ({ run } = new WebAssembly.Instance(entry.module, { env: { memory: uno.x.memory, table, pd_last_page: uno.lastPage } }).exports);
      this.instantiateMs += performance.now() - t0;
    } catch (e) { // o módulo é do kit e vale para o chip; se instanciar falha aqui, esta placa interpreta
      this.refused++; this.lastRefusal = e.message;
      this.known.set(key, { bytes: entry.bytes, run: null });
      return 0;
    }
    const placed = { bytes: entry.bytes, run, slot: 0 };
    this.known.set(key, placed);
    this.count++;
    return this.place(placed);
  }
  // O lugar do bloco nesta placa: o mesmo de sempre, se ele já tinha um; senão, um novo no fim da tabela
  place(entry) {
    const table = this.uno.x.__indirect_function_table;
    if (entry.slot && table.get(entry.slot) === entry.run) return entry.slot;
    entry.slot = table.grow(1);
    table.set(entry.slot, entry.run);
    this.made.push(entry.slot);
    return entry.slot;
  }
  release(slot) { if (slot) this.gone.push(slot); } // só anota: o lugar continua do bloco (ver o comentário da classe)
  saved() {} // guardar ou retomar uma cópia não mexe na tabela: toda cópia viva pode apontar para qualquer lugar dela
  loaded() {}
}

export class Esp32 {
  // program: os bytes do .bin · wired, heard e eeprom: como no Uno (a "EEPROM" é a partição nvs da Flash)
  constructor(program, { chip = globalThis.Esp32Chips.esp32, wired = Object.keys(chip.pins), heard = [], eeprom, incremental, jit } = {}) {
    const kit = kits[chip.id];
    if (!kit) throw new Error("O emulador do ESP32 ainda não foi carregado.");
    const self = this;
    this.chip = chip;
    this.map = globalThis[chip.map]; // os registradores (esp32-map.js)
    this.pins = this.chip.pins;
    this.names = this.chip.names;
    let x = null;
    // A cópia incremental só existe com o módulo reescrito; sem ele (emulador antigo), vale a cópia completa.
    // Com ela ligada, os blocos do JIT também nascem reescritos marcando o bitmap (Jit acima). As duas chaves
    // decidem aqui, na criação: desligar a incremental depois não desmarca bloco já traduzido (inofensivo, a
    // cópia completa ignora o bitmap), e ligar depois não marca os que já nasceram sem marcação.
    this.dirtyPtr = kit.dirtyPtr || 0;
    this.dirtyBytes = kit.dirtyBytes || 0;       // o tamanho do mapa de páginas sujas, fora da cópia do estado
    this.dirtyByte = !!kit.dirtyByte;            // um byte por página, ou um bit (emulador antigo)
    this.dirtyCache = !!kit.dirtyCache;          // com o cache da última página marcada, ou marcando sempre
    this.dirtyCoverage = kit.coveragePages || 0; // páginas que o mapa alcança; memória maior que isso volta à foto completa
    this.incremental = !!this.dirtyPtr && incremental !== false;
    this.jitOn = jit !== false;
    this.version = 0; // contador de entradas de fora (ver bump): a cópia do estado o guarda, e o adiantamento o compara
    this.lastPage = new WebAssembly.Global({ value: "i32", mutable: true }, -1); // o cache de página do módulo reescrito e dos blocos do JIT
    this.jit = new Jit(this, kit);
    this.incBase = null; this.incPages = null; this.incCurrent = null; // a foto base, o mapa de páginas e a cópia do ponto atual (completa ou delta)
    this.incStats = { saves: 0, loads: 0, pages: 0, loadPages: 0, fotos: 0, rebases: 0 };
    x = this.x = new WebAssembly.Instance(kit.module, { env: {
      host_log: (p, n) => { const text = new TextDecoder().decode(new Uint8Array(x.memory.buffer, p, n)); this.log.push(text); if (/panic/.test(text)) this.dead = text; },
      host_jit_compile: (p, n) => this.jit.compile(p, n), host_jit_release: (slot) => this.jit.release(slot),
      host_i2c: (bus, what, value, c) => this.i2c.call(bus, what, value, c),
      host_pin: (pin, state, c) => this.touched(pin, state, c),
      pd_last_page: this.lastPage
    } }).exports;
    if (this.dirtyPtr && x.pd_dirty_ptr() !== this.dirtyPtr) throw new Error("O bitmap do emulador mudou de endereço.");
    this.log = []; this.dead = null;
    x.pd_new(4, ROUND);
    if (!this.jitOn) x.pd_set_jit(0);
    for (let at = 0, dv = new DataView(kit.rom.buffer, kit.rom.byteOffset); at < kit.rom.length;) { const addr = dv.getUint32(at, true), len = dv.getUint32(at + 4, true); this.put(2, addr, kit.rom.subarray(at + 8, at + 8 + len)); at += 8 + len; }
    this.put(1, chip.boot, kit.boot); this.put(1, FLASH.table, kit.table); this.put(1, FLASH.app, program);
    if (eeprom?.length) this.put(1, FLASH.nvs, eeprom.subarray(0, this.chip.eeprom));
    this.regions = [0, 1, 2].map((i) => [x.pd_region_ptr(i), x.pd_region_len(i)]).sort((a, b) => a[0] - b[0]);
    // O que a cópia do estado deixa de fora: Flash/IROM/DROM (a Flash tem a sombra por geração) e o bitmap
    this.excluded = [...this.regions, ...(this.dirtyPtr ? [[this.dirtyPtr, this.dirtyBytes]] : [])]
      .map(([from, len]) => [from, from + len]).sort((a, b) => a[0] - b[0])
      .reduce((list, range) => { const last = list[list.length - 1]; if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else list.push(range); return list; }, []);
    this.shadow = { gen: -1, bytes: null };

    /* ---------- o que o arduino-sync.js espera ---------- */
    this.edges = []; this.told = []; this.mail = []; this.serial = []; this.sentAt = []; this.reads = []; this.trace = [];
    this.traced = []; this.typed = []; this.guess = []; this.received = 0;
    this.seen = null; this.spots = new Map(); this.values = [];
    this.gadgets = []; this.breaks = this.path = this.step = this.lines = this.marks = this.stop = this.request = this.hitBy = null;
    this.hit = false; this.maxEdges = Infinity; this.counted = 0; this.low = 0; this.ready = true; this.pincRead = true;
    this.adc = { referenceVoltage: ESP.vcc, aref: 0 };
    this.us = F / 1e6;      // ciclos por microssegundo, para as peças
    this.events = [];       // [ciclo, função]: o que as peças, a UART e o SPI marcaram para acontecer; ordena só quando precisa (evDirty), consome pela cabeça (evHead)
    this.evHead = 0; this.evDirty = false;
    this.cpu = { get cycles() { return self.now; }, addClockEvent: (f, delta) => { this.at(this.now + delta, f); return f; }, clearClockEvent: (f) => { this.events = this.events.slice(this.evHead).filter((e) => e[1] !== f); this.evHead = 0; } };
    Object.defineProperty(this, "eeprom", { value: { get memory() { return new Uint8Array(x.memory.buffer, self.flash + FLASH.nvs, self.chip.eeprom); } } });
    this.flash = x.pd_region_ptr(0);

    this.now = 0;           // ciclos
    this.dv = null;
    this.modes = {};        // GPIO → como o programa o deixou (índice em MODES)
    this.pwm = {};          // GPIO → { hz, duty, from, k }: k conta as bordas já geradas
    this.dac = {};          // GPIO → volts
    this.last = {};         // GPIO → o que já se disse dele
    this.later = [];        // [ciclo, GPIO, alto]: bordas da UART e do SPI que ainda não aconteceram, idem (laHead/laDirty)
    this.laHead = 0; this.laDirty = false;
    this.averaged = new Set(); // pinos em PWM médio (arduino-sync): pulse() pula as bordas, como pino não observado
    this.avgVolts = {};        // pino médio → tensão média que o circuito vê
    this.sliceLen = SLICE;  // tamanho atual da fatia do run(), adaptado pelas bordas que saem dela
    this.lineOf = {};       // GPIO → nível que a UART ou o SPI põe nele
    this.uart = [0, 1, 2].map(() => ({ end: 0, baud: 115200, busy: false })); // end: quando acaba o último byte · busy: recebendo um
    this.miso = [0, 0];     // o byte que cada SPI está recebendo
    this.rgb = 0;           // a cor do LED RGB da placa, 0xRRGGBB
    this.inbox = null;
    this.baud = 115200;
    this.i2c = new EspI2c(this);
    this.setWired(wired);
    this.heard = new Set(heard);
    x.pd_boot();
  }
  /* Uma entrada de fora mudou o que o programa percebe: nível de pino, serial digitada, resposta do ADC,
     toque, poke/janela de memória, PWM médio, peça ajustada ou trocada. O contador vai na cópia do estado e
     volta com ela no load; o adiantamento só aproveita a especulação se a cópia suposta e a real tiverem o
     mesmo contador (e os mesmos metadados, sameState) — a memória não é comparada. Resposta de dentro do
     emulador (peça que ouve o pino, UART/SPI/I2C) não conta aqui: ela é função determinística do estado e
     das entradas, e a especulação a refaz igual */
  bump() { this.version++; }
  // Escrita do JS direto na memória do emulador: marca a página como um store marcaria
  markHost(at, len) {
    if (!this.dirtyPtr || !len) return;
    const mem = new Uint8Array(this.x.memory.buffer);
    for (let page = at >> 12, last = (at + len - 1) >> 12; page <= last; page++)
      if (page < this.dirtyCoverage) { if (this.dirtyByte) mem[this.dirtyPtr + page] = 1; else mem[this.dirtyPtr + (page >> 3)] |= 1 << (page & 7); }
  }
  put(kind, at, bytes) {
    const { x } = this, p = x.pd_alloc(bytes.length);
    new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
    this.markHost(p, bytes.length);
    const bad = x.pd_load(kind, at, p, bytes.length);
    x.pd_free(p, bytes.length);
    if (bad) throw new Error("O emulador do ESP32 recusou o programa.");
  }
  mask(names) { let low = 0, high = 0; for (const n of names) { const g = this.pins[n]; if (g === undefined) continue; if (g < 32) low |= 1 << g; else high |= 1 << (g - 32); } return [low >>> 0, high >>> 0]; }

  // Pinos ligados ao circuito: os analógicos entre eles param o programa na leitura, à espera da tensão
  get wired() { return this.wiredSet; }
  set wired(set) { this.setWired(set); }
  setWired(list) { this.bump(); this.wiredSet = new Set(list); this.x.pd_wired(...this.mask(this.wiredSet)); this.x.pd_adc_gate(...this.mask(this.chip.analog.filter((n) => this.wiredSet.has(n)))); this.watch(); }
  // Pinos que uma peça de dentro do emulador escuta: ela responde na mesma instrução
  get gadgets() { return this.gadgetList; }
  set gadgets(list) { this.bump(); this.gadgetList = list; if (this.pins) this.watch(); }
  watch() {
    this.x.pd_watch(...this.mask(Object.keys(this.pins).filter((n) => this.gadgetList?.some((g) => g.listens(n) || g.out === n || g.wires?.includes(n)))));
    // O fio de um sensor já nasce no nível dele, antes de qualquer mudança no pino
    for (const g of this.gadgetList || []) {
      const gpio = this.pins[g.out], high = gpio === undefined || this.wiredSet?.has(g.out) || (this.modes[gpio] ?? 2) < 2 ? undefined : g.held(g.out);
      if (high !== undefined) this.input(gpio, high ? 1 : 0);
    }
  }

  /* ---------- pinos ---------- */
  state(gpio) {
    if (this.dac[gpio] !== undefined) return { mode: "dac", high: this.dac[gpio] };
    const p = this.pwm[gpio];
    if (p && this.averaged.has(this.names[gpio]) && this.avgVolts[this.names[gpio]] !== undefined) return { mode: "out", high: this.avgVolts[this.names[gpio]] };
    if (p) return { mode: "out", high: this.pwmLevel(p, this.now) };
    if (this.lineOf[gpio] !== undefined && (this.modes[gpio] ?? 2) < 2) return { mode: "out", high: this.lineOf[gpio] };
    return MODES[this.modes[gpio] ?? 2];
  }
  pin(name) {
    const gpio = this.pins[name];
    if (gpio === undefined) return this.gadgets.find((g) => g.out === name)?.pin() || MODES[2];
    return this.state(gpio);
  }
  digital(name) { return this.pins[name] !== undefined && !!this.x.pd_listens(this.pins[name]); }
  level(name) { return this.pins[name] !== undefined && !!this.x.pd_level(this.pins[name]); }
  setLevel(name, high) { const gpio = this.pins[name]; if (gpio !== undefined) this.input(gpio, high ? 1 : 0); }
  input(gpio, level) {
    this.bump(); // nível de pino vindo de fora (circuito, peça, fio solto): a especulação supôs o nível de antes
    if (this.inbox) this.inbox.push(gpio, level); else this.x.pd_input(gpio, level);
    if (level === 0) this.listen(gpio);
  }
  code(volts) { return Math.min(ESP.steps - 1, Math.max(0, Math.floor((volts / ESP.vcc) * ESP.steps))); }
  get reference() { return "inside"; }

  // Uma mudança de pino, para o circuito (edges) e para as peças (told). A chave do que já se disse é um número: modo e nível, ou a tensão do DAC
  say(gpio, c, s) {
    const name = this.names[gpio], key = s.mode === "dac" ? 10 + s.high : s.mode === "out" ? (s.high ? 1 : 0) : s.mode === "in" ? 2 : s.mode === "up" ? 3 : 4;
    if (!name || key === this.last[gpio]) return;
    this.last[gpio] = key;
    const wired = this.wiredSet.has(name);
    let held;
    if (!wired && s.mode !== "out" && s.mode !== "dac") for (const g of this.gadgets) held ??= g.held(name);
    if (this.heard.has(name)) this.told.push({ c, pin: name, ...(held === undefined ? s : { mode: "out", high: held }) });
    if (wired && !(s.mode === "out" && this.averaged.has(name))) this.edges.push({ c, pin: name, ...s });
    else if (!this.inbox && s.mode !== "out" && s.mode !== "dac" && held === undefined && !this.gadgets.some((g) => g.out === name)) this.x.pd_input(gpio, 2);
  }
  // O emulador avisa na hora: um pino que uma peça escuta mudou. As entradas que respondem vão em inbox
  touched(gpio, state, c) {
    const { x } = this, before = this.now, name = this.names[gpio];
    this.now = Math.max(before, c);
    this.modes[gpio] = state;
    this.inbox = [];
    const s = this.state(gpio), wired = this.wiredSet.has(name);
    this.say(gpio, this.now, s);
    for (const g of this.gadgets) if (g.listens(name)) g.trigger(s.mode !== "in" && s.mode !== "down" && !!s.high, s.mode === "down" ? "in" : s.mode, name);
    if (!wired && s.mode !== "out") { let held; for (const g of this.gadgets) held ??= g.held(name); if (held !== undefined) this.inbox.push(gpio, held ? 1 : 0); }
    const list = this.inbox.slice(0, 128);
    this.inbox = null;
    new Uint8Array(x.memory.buffer, x.pd_inbox_ptr(), 128).set(list);
    this.markHost(x.pd_inbox_ptr(), list.length);
    return list.length / 2;
  }
  // Um sensor muda a saída dele (como Uno.drive)
  drive(name, { mode, high }) {
    const e = { c: this.now, pin: name, mode, high }, gpio = this.pins[name];
    if (gpio === undefined) { this.edges.push(e); return; }
    const own = this.state(gpio);
    if (own.mode === "out" || own.mode === "dac") return;
    this.input(gpio, mode === "in" ? 2 : high ? 1 : 0);
    if (this.heard.has(name)) this.told.push(e);
  }

  touch(name, on) { this.bump(); if (this.chip.touch.includes(name)) this.x.pd_touch(this.pins[name], on ? 1 : 0); }

  /* ---------- PWM: o emulador diz a frequência e a largura, e as bordas saem daqui ---------- */
  pwmLevel(p, c) { return p.duty > 0 && (p.duty >= FULL || (c - p.from) % (F / p.hz) < (F / p.hz) * (p.duty / FULL)); }
  pulse(gpio, to) {
    const p = this.pwm[gpio];
    if (p.duty <= 0 || p.duty >= FULL) return;
    const T = F / p.hz, wide = T * (p.duty / FULL), name = this.names[gpio];
    if (!name || this.averaged.has(name) || (!this.wiredSet.has(name) && !this.heard.has(name))) {
      // Ninguém observa: pula as bordas de uma vez, deixando k e o que já se disse como se tivessem saído
      const at = (k) => Math.round(p.from + (k >> 1) * T + (k & 1 ? wide : 0));
      let k = Math.max(p.k, Math.floor((2 * (to - p.from)) / T) + 1);
      while (at(k) <= to) k++;
      while (k > p.k && at(k - 1) > to) k--;
      if (k > p.k) this.last[gpio] = (k - 1) & 1 ? 0 : 1;
      p.k = k;
      return;
    }
    for (;;) {
      const c = Math.round(p.from + (p.k >> 1) * T + (p.k & 1 ? wide : 0));
      if (c > to) return;
      this.say(gpio, c, p.k & 1 ? MODES[0] : MODES[1]);
      p.k++;
    }
  }
  setPwm(gpio, c, duty, hz) {
    if (this.pwm[gpio]) this.pulse(gpio, c);
    if (hz > 0) this.pwm[gpio] = { hz, duty, from: c, k: 1 }; else delete this.pwm[gpio];
    const s = hz > 0 ? MODES[duty > 0 ? 1 : 0] : this.state(gpio);
    this.say(gpio, c, s);
  }

  // O PWM de um pino, para o arduino-sync decidir o PWM médio: { hz, duty } com duty de 0 a 1, ou null
  pwmInfo(name) { const p = this.pwm[this.pins[name]]; return p ? { hz: p.hz, duty: p.duty / FULL } : null; }

  /* ---------- UART e SPI: o emulador entrega bytes, e os bits nos fios saem daqui ---------- */
  line(c, gpio, high) { if (this.later.length - this.laHead < LATER) { this.later.push([Math.round(c), gpio, high]); this.laDirty = true; } }
  gpios(low, high) { const out = []; for (let i = 0; i < 49; i++) if ((i < 32 ? low >>> i : high >>> (i - 32)) & 1) out.push(i); return out; }
  sent(port, byte, baud, c) {
    if (port === 0 && Math.abs(baud / ROM_BAUD - 1) < 0.01) baud = 115200;
    const { x } = this, u = this.uart[port], bit = F / (baud || 115200), from = Math.max(c, u.end);
    u.end = from + 10 * bit; u.baud = baud;
    if (port === 0) { this.serial.push(byte); this.sentAt.push(Math.round(u.end)); this.baud = baud || this.baud; }
    const low = x.pd_uart(port, 0), highMask = x.pd_uart(port, 1), cache = this.uartTx?.[port];
    const tx = cache && cache.low === low && cache.high === highMask && cache.wired === this.wiredSet && cache.heard === this.heard ? cache.list
      : ((this.uartTx ||= [])[port] = { low, high: highMask, wired: this.wiredSet, heard: this.heard, list: this.gpios(low, highMask).filter((g) => this.names[g] && (this.wiredSet.has(this.names[g]) || this.heard.has(this.names[g]))) }).list;
    for (const gpio of tx) {
      let was = true;
      for (let i = 0; i < 10; i++) { const high = i > 0 && (i === 9 || !!((byte >> (i - 1)) & 1)); if (high !== was) this.line(from + i * bit, gpio, was = high); }
    }
  }
  // O nível de um pino que uma UART ouve caiu: começa um byte. Os bits são lidos no meio de cada um
  listen(gpio) {
    if (!this.uart) return;
    for (let port = 0; port < 3; port++) {
      const u = this.uart[port];
      if (u.busy || this.x.pd_uart(port, 2) !== gpio) continue;
      const baud = this.x.pd_uart(port, 3), bit = F / baud, name = this.names[gpio];
      if (!baud || !name) continue;
      u.busy = true; u.byte = 0;
      const read = (i) => () => {
        const high = this.level(name);
        if (i < 0) { if (high) { u.busy = false; return; } } // foi só um risco
        else if (i < 8) { if (high) u.byte |= 1 << i; }
        else { u.busy = false; if (high) this.x.pd_uart_rx(gpio, baud, u.byte); return; }
        this.at(this.now + bit, read(i + 1));
      };
      this.at(this.now + bit / 2, read(-1));
    }
  }
  // bytes: máscaras do SCLK e do MOSI, frequência, modo, MISO, quantos bytes ele lê e o que ele manda (pd.rs)
  spi(host, c, bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset), out = (list) => list.filter((g) => this.names[g] && (this.wiredSet.has(this.names[g]) || this.heard.has(this.names[g])));
    const clocks = out(this.gpios(dv.getUint32(0, true), dv.getUint32(4, true))), datas = out(this.gpios(dv.getUint32(8, true), dv.getUint32(12, true)));
    const bit = F / dv.getUint32(16, true), mode = bytes[20], miso = this.names[bytes[21]], wanted = dv.getUint32(22, true), data = bytes.subarray(26);
    const late = mode & 1, idle = !!(mode & 2), order = (i) => (mode & 4 ? i & 7 : 7 - (i & 7)), first = mode & 8 ? 0 : data.length * 8, bits = mode & 8 ? 8 * Math.max(data.length, wanted) : first + 8 * wanted;
    const reads = miso && this.wiredSet.has(miso), n = host - 2;
    this.miso[n] = 0;
    if (!clocks.length && !datas.length && !reads) return; // ninguém observa nem lê: os bits não viram borda nenhuma
    let was;
    for (let i = 0; i < bits; i++) {
      const t = c + i * bit, high = i < data.length * 8 ? !!((data[i >> 3] >> order(i)) & 1) : was;
      if (high !== was) for (const g of datas) this.line(t + (late ? bit / 2 : 0), g, high);
      was = high;
      for (const g of clocks) { this.line(t + (late ? 0.02 : 0.5) * bit, g, !idle); this.line(t + (late ? 0.5 : 0.98) * bit, g, idle); }
      const k = i - first;
      if (reads && k >= 0 && k < wanted * 8) this.at(t + (late ? 0.5 : 0.52) * bit, () => { if (this.level(miso)) this.miso[n] |= 1 << order(k); if ((k & 7) === 7) { this.x.pd_spi_in(n, this.miso[n]); this.miso[n] = 0; } });
    }
    for (const g of clocks) this.lineOf[g] = idle;
  }

  /* ---------- o andamento ---------- */
  // Marcar é só empurrar: ordenar uma vez quando precisa sai mais barato que inserir no lugar a cada vez (SPI lê um bit por evento)
  at(c, f) { this.events.push([c, f]); this.evDirty = true; }
  // Ordena a parte viva da fila (estável: mesmo ciclo, ordem de marcação) e joga fora a cabeça já consumida
  tidy(list, head, dirty) {
    if (dirty && list.length - head > 1) { const tail = list.splice(head).sort((a, b) => a[0] - b[0]); for (const e of tail) list.push(e); }
    if (head > 1024 && head * 2 > list.length) { list.splice(0, head); return 0; }
    return head;
  }

  // O que o emulador anotou desde a última vez
  collect() {
    const { x } = this, n = x.pd_events(), told = this.told.length, edges = this.edges.length;
    this.now = Math.max(this.now, x.pd_cycles());
    if (n) {
      const list = new Float64Array(x.memory.buffer, x.pd_events_ptr(), n * 4).slice(), bytes = x.pd_bytes_ptr();
      let duty = 0;
      const jobs = [];
      for (let i = 0; i < n; i++) {
        const c = list[i * 4], kind = list[i * 4 + 1], a = list[i * 4 + 2], b = list[i * 4 + 3];
        if (kind === EV.PIN) {
          if (this.modes[a] >= 2 || this.modes[a] === undefined || b >= 2) delete this.lineOf[a];
          this.modes[a] = b;
          if (!this.pwm[a] && this.dac[a] === undefined && this.lineOf[a] === undefined) this.say(a, c, MODES[b]);
        } else if (kind === EV.PWM) duty = b;
        else if (kind === EV.PWM_HZ) this.setPwm(a, c, duty, b);
        else if (kind === EV.DAC) { if (b < 0) delete this.dac[a]; else this.dac[a] = b / 1000; this.say(a, c, this.state(a)); }
        else if (kind === EV.RGB) { if (this.names[a] === this.chip.rgb) this.rgb = b; }
        else if (kind === EV.UART) this.sent(a >> 8, a & 255, b, c);
        else if (kind === EV.SPI) jobs.push([Math.floor(a / 0x100000), c, new Uint8Array(x.memory.buffer, bytes + b, a % 0x100000).slice()]);
      }
      x.pd_events_clear();
      for (const job of jobs) this.spi(...job);
    }
    for (const gpio in this.pwm) this.pulse(gpio, this.now);
    if (this.later.length > this.laHead) {
      this.laHead = this.tidy(this.later, this.laHead, this.laDirty); this.laDirty = false;
      while (this.laHead < this.later.length && this.later[this.laHead][0] <= this.now) { const [c, gpio, high] = this.later[this.laHead++]; this.lineOf[gpio] = high; this.say(gpio, c, high ? MODES[1] : MODES[0]); }
    }
    const sort = (l, from) => { let ok = true; for (let i = Math.max(1, from); i < l.length && ok; i++) ok = l[i - 1].c <= l[i].c; if (!ok) l.push(...l.splice(from).sort((a, b) => a.c - b.c)); };
    sort(this.edges, edges); sort(this.told, told);
  }

  feed() {
    const { x } = this;
    while (this.received < this.typed.length) {
      const p = x.pd_alloc(1);
      new Uint8Array(x.memory.buffer)[p] = this.typed[this.received];
      this.markHost(p, 1);
      const took = x.pd_type(p, 1);
      x.pd_free(p, 1);
      if (!took) return;
      this.bump(); // serial digitada entrando no chip
      this.received++;
    }
  }
  answer(code) {
    this.bump(); // resposta do ADC: a especulação supõe o código anterior, e o contador confere a conta
    const { at, ch } = this.request;
    this.reads.push({ at, ch, code });
    this.request = null;
    this.x.pd_answer(code ? ((code + 0.5) / ESP.steps) * ESP.vcc : 0);
  }

  // Roda até o ciclo `to`, ou até uma leitura analógica precisar da tensão, ou até juntar maxEdges mudanças.
  // A fatia entre uma olhada e outra cresce quando quase nenhuma borda sai dela (o emulador anda mais solto) e
  // encolhe quando saem muitas, para o teto de bordas do trecho não estourar de uma vez. Acompanhado olha a cada 250 us, como antes.
  run(to) {
    const { x } = this;
    this.limit = to;
    for (;;) {
      if (this.request) { const code = this.guess[this.request.ch]; if (code === undefined) return; this.answer(code); }
      for (;;) {
        this.evHead = this.tidy(this.events, this.evHead, this.evDirty); this.evDirty = false;
        if (this.evHead >= this.events.length || this.events[this.evHead][0] > this.now) break;
        this.events[this.evHead++][1]();
      }
      if (this.now >= to || this.edges.length >= this.maxEdges) return;
      if (this.dead) { this.now = to; this.collect(); return; } // o emulador parou num defeito: o circuito segue
      const nextEvent = this.evHead < this.events.length ? Math.max(this.now + 1, this.events[this.evHead][0]) : Infinity;
      const next = Math.min(to, this.now + (this.traced.length ? SLICE : this.sliceLen), nextEvent), before = this.edges.length + this.told.length, why = x.pd_run(Math.ceil(next));
      this.collect();
      if (this.traced.length) this.record();
      const added = this.edges.length + this.told.length - before;
      if (added >= 40) this.sliceLen = Math.max(SLICE, this.sliceLen >> 1);
      else if (added <= 10) this.sliceLen = Math.min(SLICE_MAX, this.sliceLen * 2);
      if (why === 1) { const ch = x.pd_asked(); this.request = { ch, at: this.now, done: this.now }; }
      else if (why === 3) { if (this.halted()) { this.hit = true; return; } }
      else if (why === 9) this.dead ||= this.log[this.log.length - 1] || "parou";
    }
  }

  /* ---------- cópia do estado: a memória do emulador, sem as partes que não mudaram, e o que está aqui ----------
     Com o módulo reescrito (esp32-dirty.js), a cópia é incremental: uma foto base da memória inteira, tirada uma
     vez, e um mapa página -> conteúdo com o que difere dela. O save copia só as páginas que o bitmap marcou desde
     o último save/load; o load restaura a união do bitmap atual com os mapas do ponto atual e do destino (página
     fora dos dois mapas e sem marca já está igual). Cópias vivas ao mesmo tempo dividem a foto base e têm mapas
     próprios; página guardada nunca é alterada no lugar, para um mapa copiado não estragar o outro. Sem o módulo
     reescrito, ou com a chave desligada, vale a cópia completa de sempre. */
  parts(copy) {
    const size = this.x.memory.buffer.byteLength;
    let at = 0;
    for (const [from, len] of this.regions) { if (from > at) copy(at, from); at = from + len; }
    copy(at, size);
  }
  // Os trechos de [from, to) que a cópia guarda (fora das regiões excluídas e do bitmap)
  segments(from, to) {
    const out = [];
    let at = from;
    for (const [a, b] of this.excluded) { if (a > at && at < to) out.push([at, Math.min(a, to)]); at = Math.max(at, b); if (at >= to) break; }
    if (at < to) out.push([at, to]);
    return out;
  }
  clearDirty() {
    if (!this.dirtyPtr) return;
    // Só até as páginas que a memória tem: marca além disso é de store que caiu na armadilha, e se a memória
    // crescer ela só faz copiar uma página a mais. Pelo JS: pd_dirty_clear marcaria a própria página
    const pages = Math.ceil(this.x.memory.buffer.byteLength / PAGE);
    const bytes = Math.min(this.dirtyBytes, this.dirtyByte ? pages : Math.ceil(pages / 8));
    new Uint8Array(this.x.memory.buffer, this.dirtyPtr, bytes).fill(0);
    this.lastPage.value = -1;
  }
  // As páginas marcadas no mapa, dentro de `size` e fora do que a cópia exclui por inteiro. A varredura vai
  // só até as páginas que a memória tem, não até o fim do mapa (que cobre 256 MB)
  dirtyPages(size) {
    const pages = [], limit = Math.min(this.dirtyCoverage, Math.ceil(size / PAGE));
    const whole = (page) => this.excluded.some(([a, b]) => a <= page * PAGE && (page + 1) * PAGE <= b);
    if (this.dirtyByte) {
      const mem = new Uint8Array(this.x.memory.buffer, this.dirtyPtr, limit);
      const words = new Uint32Array(this.x.memory.buffer, this.dirtyPtr, limit >> 2);
      for (let k = 0; k < words.length; k++) {
        if (!words[k]) continue;
        for (let j = 0; j < 4; j++) { const page = k * 4 + j; if (mem[page] && !whole(page)) pages.push(page); }
      }
      for (let page = words.length * 4; page < limit; page++) if (mem[page] && !whole(page)) pages.push(page);
      return pages;
    }
    const words = new Uint32Array(this.x.memory.buffer, this.dirtyPtr, Math.ceil(limit / 32));
    for (let k = 0; k < words.length; k++) {
      let word = words[k];
      while (word) {
        const bit = 31 - Math.clz32(word & -word), page = k * 32 + bit;
        if (page < limit && !whole(page)) pages.push(page);
        word &= word - 1;
      }
    }
    return pages;
  }
  // Escreve uma página guardada de volta, sem tocar nas regiões excluídas nem no bitmap que a página contém.
  // src null é página de zeros (memória que cresceu depois da foto base e ninguém escreveu)
  writePage(now, page, src, at = 0) {
    const from = page * PAGE;
    for (const [a, b] of this.segments(from, from + PAGE))
      if (src) now.set(src.subarray(at + a - from, at + b - from), a); else now.fill(0, a, b);
  }
  save(old) {
    this.materializeDelta(); // cópia delta pendente (adiantamento interrompido): o mapa completo volta a valer
    const { x } = this, size = x.memory.buffer.byteLength, now = new Uint8Array(x.memory.buffer), gen = this.shadowFlash(now);
    let state;
    if (this.incremental && this.dirtyPtr) {
      this.incStats.saves++;
      if (!this.incBase || this.incPages.size > REBASE || size > this.dirtyCoverage * PAGE) { // primeira cópia, páginas demais, ou memória além do mapa (página sem marca não pode ficar de fora): foto base nova
        const bytes = new Uint8Array(size);
        this.parts((a, b) => bytes.set(now.subarray(a, b), a));
        if (this.incBase) this.incStats.rebases++;
        this.incStats.fotos++;
        this.incBase = { bytes }; this.incPages = new Map();
      } else {
        // Reaproveitar o mapa de `old` só vale se ele é o mapa do ponto atual: senão ele guarda outro ponto
        const pages = old?.inc && old.base === this.incBase && old.pages === this.incPages ? this.incPages : new Map(this.incPages);
        for (const page of this.dirtyPages(size)) {
          const copy = new Uint8Array(PAGE);
          copy.set(now.subarray(page * PAGE, (page + 1) * PAGE));
          pages.set(page, copy);
          this.incStats.pages++;
        }
        this.incPages = pages;
      }
      state = { inc: true, base: this.incBase, pages: this.incPages, size };
    } else {
      const memory = old?.memory?.length === size ? old.memory : new Uint8Array(size);
      this.parts((a, b) => memory.set(now.subarray(a, b), a));
      state = { memory };
      this.incBase = null; this.incPages = null; // a próxima cópia incremental tira foto nova
    }
    this.clearDirty();
    this.jit.saved();
    return this.incCurrent = { ...state, ...this.meta(gen) };
  }
  // Se o ponto atual é uma cópia delta, materializa o mapa completo dela em incPages (a memória não muda)
  materializeDelta() {
    if (!this.incCurrent?.delta) return;
    const chain = [];
    let root = this.incCurrent;
    while (root.delta) { chain.unshift(root); root = root.parent; }
    this.incPages = new Map(root.pages);
    for (const delta of chain) for (const [page, copy] of delta.pages) this.incPages.set(page, copy);
    this.incBase = this.incCurrent.base;
    this.incCurrent = { ...this.incCurrent, delta: false, pages: this.incPages };
  }
  // A sombra da Flash, se o programa a escreveu desde a última cópia; devolve a geração atual
  shadowFlash(now) {
    const gen = this.x.pd_flash_gen();
    if (this.shadow.gen !== gen) {
      const [from, len] = [this.flash, this.x.pd_region_len(0)];
      this.shadow.bytes ||= new Uint8Array(len);
      this.shadow.bytes.set(now.subarray(from, from + len));
      this.shadow.gen = gen;
    }
    return gen;
  }
  // O que a cópia guarda além da memória: listas (só os tamanhos), pinos, periféricos do JS, peças e o
  // contador de versão. averaged/avgVolts vão para a comparação do adiantamento (sameState), mas o load não
  // os restaura: quem muda o PWM médio incrementa a versão, então cópia com outro PWM médio nunca é retomada
  meta(gen) {
    const lengths = {};
    for (const k of ["edges", "told", "mail", "serial", "sentAt", "reads", "trace"]) lengths[k] = this[k].length;
    this.evHead = this.tidy(this.events, this.evHead, this.evDirty); this.evDirty = false;
    this.laHead = this.tidy(this.later, this.laHead, this.laDirty); this.laDirty = false;
    return { gen, lengths, now: this.now, version: this.version, averaged: [...this.averaged], avgVolts: { ...this.avgVolts },
      events: this.events.slice(this.evHead), modes: { ...this.modes }, pwm: Object.fromEntries(Object.entries(this.pwm).map(([k, v]) => [k, { ...v }])), dac: { ...this.dac }, last: { ...this.last }, sliceLen: this.sliceLen,
      later: this.later.slice(this.laHead), lineOf: { ...this.lineOf }, miso: [...this.miso], uart: this.uart.map((u) => ({ ...u })), i2c: this.i2c.save(), request: this.request && { ...this.request }, received: this.received, baud: this.baud, rgb: this.rgb, dead: this.dead, gadgets: this.gadgets.map((g) => ({ ...g.state })) };
  }
  /* Cópia só do que mudou desde `parent` (a cópia do ponto imediatamente anterior), para o adiantamento:
     save() sem `old` reaproveitável copia o mapa inteiro de páginas (1913-2826 entradas com JIT, ~0,2 ms
     nesta VM), e o adiantamento faz três cópias por trecho. A cópia delta guarda só as páginas sujas desde o
     pai, encadeada até uma cópia completa; o mapa completo do ponto atual (incPages) não anda, e o bitmap é
     limpo — por isso ela só vale dentro do adiantamento, que sempre termina em loadDelta (voltar ou
     aproveitar), e esse materializa o mapa completo de novo. Sem pai válido, com rebase pendente ou sem a
     cópia incremental, é o save() de sempre */
  saveDelta(parent) {
    const { x } = this, size = x.memory.buffer.byteLength, now = new Uint8Array(x.memory.buffer);
    if (!this.incremental || !this.dirtyPtr || !parent?.inc || parent.base !== this.incBase || !this.incBase
      || this.incPages.size > REBASE || size > this.dirtyCoverage * PAGE) return this.save();
    // A sombra da Flash não anda aqui: ela é uma cópia só, da última cópia completa, e sobrescrevê-la na
    // especulação estragaria a volta (loadDelta escreve a sombra quando a geração difere). Quem chama
    // confere a geração: Flash escrita no trecho ou na especulação descarta o adiantamento
    const gen = x.pd_flash_gen(), pages = new Map();
    this.incStats.saves++;
    for (const page of this.dirtyPages(size)) {
      const copy = new Uint8Array(PAGE);
      copy.set(now.subarray(page * PAGE, (page + 1) * PAGE));
      pages.set(page, copy);
      this.incStats.pages++;
    }
    this.clearDirty();
    this.jit.saved();
    return this.incCurrent = { inc: true, delta: true, base: this.incBase, parent, pages, size, ...this.meta(gen) };
  }
  /* Retoma uma cópia delta: escreve as páginas dos deltas da cadeia do destino e da cadeia do ponto atual
     (voltar da especulação suja páginas que só estão nos deltas dela) e as sujas no bitmap, com o valor do
     destino, e materializa o mapa completo dele. Só é chamado de onde a memória atual é um descendente da
     cadeia (voltar) ou um ponto validado igual ao pai dela (aproveitar, sameState): página fora dos deltas
     e sem marca já está com o valor certo nesses dois casos */
  loadDelta(s) {
    if (!s.delta) return this.load(s);
    const chain = [];
    let root = s;
    while (root.delta) { chain.unshift(root); root = root.parent; }
    const here = [];
    let hereRoot = this.incCurrent;
    while (hereRoot?.delta) { here.unshift(hereRoot); hereRoot = hereRoot.parent; }
    if (hereRoot && hereRoot.base !== root.base) { // fotos base diferentes: materializa o destino e vai pelo caminho completo
      this.materializeDelta();
      const pages = new Map(root.pages);
      for (const delta of chain) for (const [page, copy] of delta.pages) pages.set(page, copy);
      return this.load({ ...s, delta: false, pages });
    }
    const { x } = this, size = s.size;
    if (x.memory.buffer.byteLength > size) new Uint8Array(x.memory.buffer).fill(0, size);
    const now = new Uint8Array(x.memory.buffer), wrote = x.pd_flash_gen() !== s.gen;
    this.incStats.loads++;
    const pages = new Set(this.dirtyPages(size));
    for (const delta of [...chain, ...here]) for (const page of delta.pages.keys()) pages.add(page);
    for (const page of pages) {
      let copy = null;
      for (let at = s; at.delta && !copy; at = at.parent) copy = at.pages.get(page) || null;
      copy ||= root.pages.get(page) || null;
      const base = s.base.bytes;
      this.writePage(now, page, copy || (page * PAGE < base.length ? base : null), copy ? 0 : page * PAGE);
      this.incStats.loadPages++;
    }
    this.incPages = new Map(root.pages);
    for (const delta of chain) for (const [page, copy] of delta.pages) this.incPages.set(page, copy);
    this.incBase = s.base;
    this.incCurrent = s;
    if (wrote) now.set(this.shadow.bytes, this.flash);
    this.clearDirty();
    this.jit.loaded();
    this.restore(s);
  }
  load(s) {
    if (s.delta) return this.loadDelta(s);
    this.materializeDelta();
    const { x } = this, size = s.inc ? s.size : s.memory.length;
    if (x.memory.buffer.byteLength > size) new Uint8Array(x.memory.buffer).fill(0, size); // a memória só cresce
    const now = new Uint8Array(x.memory.buffer), wrote = x.pd_flash_gen() !== s.gen;
    if (s.inc) {
      this.incStats.loads++;
      if (this.incBase !== s.base || size > this.dirtyCoverage * PAGE || x.memory.buffer.byteLength > this.dirtyCoverage * PAGE) { // outra foto base, ou memória além do mapa (o que mudou sem marca só a foto sabe): restaura a foto do destino e as páginas por cima
        const base = s.base.bytes;
        for (const [a, b] of this.segments(0, size)) {
          if (a < base.length) now.set(base.subarray(a, Math.min(b, base.length)), a);
          if (b > base.length) now.fill(0, Math.max(a, base.length), b);
        }
        for (const [page, copy] of s.pages) { this.writePage(now, page, copy); this.incStats.loadPages++; }
      } else {
        const pages = new Set(this.dirtyPages(size));
        if (this.incPages !== s.pages) {
          for (const [page, copy] of this.incPages) if (s.pages.get(page) !== copy) pages.add(page);
          for (const page of s.pages.keys()) if (!this.incPages.has(page)) pages.add(page);
        }
        for (const page of pages) {
          const copy = s.pages.get(page), base = s.base.bytes;
          this.writePage(now, page, copy || (page * PAGE < base.length ? base : null), copy ? 0 : page * PAGE);
          this.incStats.loadPages++;
        }
      }
      this.incBase = s.base; this.incPages = s.pages;
    } else {
      let at = 0;
      for (const [from, len] of this.regions) { if (from > at) now.set(s.memory.subarray(at, from), at); at = from + len; }
      now.set(s.memory.subarray(at, size), at);
      this.incBase = null; this.incPages = null;
    }
    this.incCurrent = s;
    if (wrote) now.set(this.shadow.bytes, this.flash);
    this.clearDirty();
    this.jit.loaded();
    this.restore(s);
  }
  // Os metadados da cópia de volta (a memória já foi restaurada por load/loadDelta). Chave que nasceu depois
  // da cópia (byte da UART em recepção, estado de peça) sai: retomar é voltar ao ponto da cópia, sem sobra
  restore(s) {
    for (const k in s.lengths) this[k].length = s.lengths[k];
    this.now = s.now; this.version = s.version ?? this.version;
    this.events = s.events.slice(); this.evHead = 0; this.evDirty = false; this.modes = { ...s.modes }; this.dac = { ...s.dac }; this.last = { ...s.last }; this.sliceLen = s.sliceLen || SLICE;
    this.pwm = Object.fromEntries(Object.entries(s.pwm).map(([k, v]) => [k, { ...v }]));
    this.later = s.later.slice(); this.laHead = 0; this.laDirty = false; this.lineOf = { ...s.lineOf }; this.miso = [...s.miso];
    const put = (target, saved) => { for (const k of Object.keys(target)) if (!(k in saved)) delete target[k]; Object.assign(target, saved); };
    s.uart.forEach((u, i) => put(this.uart[i], u));
    this.i2c.load(s.i2c);
    this.request = s.request && { ...s.request }; this.received = s.received; this.baud = s.baud; this.rgb = s.rgb; this.dead = s.dead;
    this.gadgets.forEach((g, i) => put(g.state, s.gadgets[i] || {}));
    this.hit = false; this.hitBy = null;
  }

  /* ---------- janelas ----------
     Olhar não muda nada: a memória e os registradores são lidos sem passar pelo programa */
  registers() { return Uint32Array.from(this.map.ALL, (r) => this.register(r.addr)); }
  register(addr) { return (addr >= CORES ? this.x.pd_cpu((addr - CORES) >> 8, addr & 255) : this.x.pd_reg(addr)) >>> 0; }
  bytes(addr, len) { const { x } = this, n = x.pd_peek(addr, len); return new Uint8Array(x.memory.buffer, x.pd_out_ptr(), n).slice(); }
  ram() {
    const { shift, ram: [from, to] } = this.chip, out = new Uint8Array(to);
    out.set(this.bytes(shift + from, to - from), from);
    return out;
  }
  // O que as janelas mostram. Com track(true), também o que mudou na SRAM desde a última vez
  windows() {
    const data = this.ram(), pcs = [0, 1].map((core) => this.x.pd_cpu(core, 16) >>> 0), extra = {};
    if (this.seen) {
      const { seen } = this, written = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i++) if (data[i] !== seen[i]) written[i] = 1;
      Object.assign(extra, { written, eeprom: this.eeprom.memory.slice() });
      this.seen = data;
    }
    return { data, regs: this.registers(), pc: pcs[0], pcs, cycles: this.now, calls: false, low: this.chip.ram[1], ...extra };
  }
  track(on) { this.seen = on ? this.seen || this.ram() : null; }
  // Os endereços das janelas: a SRAM conta a partir de chip.shift; um registrador vem com o endereço dele
  poke(addr, value) {
    if (addr >= CORES) return;
    this.bump(); // janela de memória escrevendo por fora do programa
    if (addr < 0x100000) this.x.pd_poke(addr + this.chip.shift, value & 255); else { this.x.pd_reg_set(addr, value); this.collect(); }
  }
  flashPoked() { this.bump(); this.shadow.gen = -1; }
  valueOf({ addr, bit, size = 1, kind = "u" }) {
    if (addr >= 0x100000) { const v = this.register(addr); return bit === undefined ? v : (v >>> bit) & 1; }
    const b = this.bytes(addr + this.chip.shift, size), v = new DataView(b.buffer);
    if (b.length < size) return NaN;
    return size === 4 ? (kind === "f" ? v.getFloat32(0, true) : kind === "i" ? v.getInt32(0, true) : v.getUint32(0, true)) : size === 2 ? (kind === "i" ? v.getInt16(0, true) : v.getUint16(0, true)) : kind === "i" ? v.getInt8(0) : b[0];
  }
  // Os acompanhados são olhados a cada pedaço de 250 us, e não a cada instrução
  record() {
    const v = this.traced.map((t) => this.valueOf(t)), last = this.trace.length ? this.trace[this.trace.length - 1].v : this.before;
    if (!last || v.some((x, i) => !Object.is(x, last[i]))) this.trace.push({ c: this.now, v });
  }

  /* ---------- paradas e passo por linha ----------
     list: { id, type: "pc", at } · { id, type: "line", line } · { id, type: "value", op, value, addr, size, kind }. Por acesso, só no Arduino.
     lines: [[de, até, linha]] do código da pessoa (Esp32Symbols) */
  setBreaks(list) { this.breaks = list.length ? list : null; this.arm(); }
  watchLines() { this.arm(); }
  starts(line) { const { lines } = this; return (lines || []).filter((r, i) => (line === undefined || r[2] === line) && !(i && lines[i - 1][1] === r[0] && lines[i - 1][2] === r[2])).map((r) => r[0]); }
  lineOfPc(pc) { return (this.lines || []).find((r) => pc >= r[0] && pc < r[1])?.[2] || 0; }
  arm() {
    const { x } = this;
    x.pd_breaks_clear();
    this.spots = new Map(); // endereço → a parada dali, ou null se é só para o passo por linha
    this.values = [];
    if (this.step) for (const at of this.starts()) this.spots.set(at, null);
    for (const b of this.breaks || []) {
      if (b.type === "pc") this.spots.set(b.at, b);
      else if (b.type === "line") for (const at of this.starts(b.line)) this.spots.set(at, b);
      else if (b.type === "value" && b.addr < 0x100000) { this.values.push(b); x.pd_break_value(b.addr + this.chip.shift, b.size || 1, HOW[b.op] ?? 0, { u: 0, i: 1, f: 2 }[b.kind] ?? 0, b.value || 0); }
    }
    for (const at of this.spots.keys()) x.pd_break_at(at);
  }
  // Falso se não há linhas, ou se o programa não está parado numa delas
  stepLine(kind) {
    const core = [0, 1].find((n) => this.lineOfPc(this.x.pd_cpu(n, 16) >>> 0));
    if (!this.lines?.length) return false;
    const pc = core === undefined ? 0 : this.x.pd_cpu(core, 16) >>> 0;
    this.step = { kind: core === undefined ? "into" : kind, core, sp: core === undefined ? 0 : this.x.pd_cpu(core, 1) >>> 0, line: this.lineOfPc(pc) };
    this.arm();
    if (core !== undefined) this.x.pd_skip_here(core);
    return true;
  }
  // O emulador parou: por uma parada da lista, pelo passo por linha, ou nem uma coisa nem outra
  halted() {
    const { x, step } = this, index = x.pd_hit(0), pc = x.pd_hit(1) >>> 0, old = x.pd_hit(2) >>> 0;
    if (old === 0xffffffff && this.spots.has(pc)) {
      const b = this.spots.get(pc), sp = x.pd_cpu(index, 1) >>> 0, line = this.lineOfPc(pc);
      if (b) { this.hitBy = { id: b.id, at: pc, ...(b.type === "line" ? { line: b.line } : {}) }; return true; }
      return !!step && (step.kind === "into" || step.line === 0 ? line !== step.line || sp !== step.sp : step.kind === "over" ? sp > step.sp || (sp === step.sp && line !== step.line) : sp > step.sp);
    }
    const b = this.values[index];
    if (!b) return false;
    const was = new DataView(new ArrayBuffer(4));
    was.setUint32(0, old, true);
    const { size = 1, kind } = b;
    this.hitBy = { id: b.id, at: pc, value: this.valueOf(b), old: size === 4 ? (kind === "f" ? was.getFloat32(0, true) : kind === "i" ? was.getInt32(0, true) : old) : size === 2 ? (kind === "i" ? was.getInt16(0, true) : old) : kind === "i" ? was.getInt8(0) : old };
    return true;
  }
  get callReturn() { return null; }
}
