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

// A família de cada placa, para o arduino-sync.js
const family = (chip) => ({
  clock: F, vcc: 3.3, high: 0.75 * 3.3, low: 0.25 * 3.3, ohms: { out: 30, in: 1e8, up: 45e3, down: 45e3, dac: 100 }, amps: 0.04, most: 3.9, steps: 4096, ahead: false, heavy: true, chunk: 5e-2, // trecho maior: a cópia do estado custa caro, então ela é feita menos vezes; voltar refaz mais, e o trecho cai pela metade
  channel: (p) => (chip.analog.includes(p) ? chip.pins[p] : -1),
  chip: () => chip,
  make: (program, options) => new Esp32(program, { ...options, chip })
});
export const ESP = family(globalThis.Esp32Chips.esp32), FAMILIES = { esp32: ESP, esp32s3: family(globalThis.Esp32Chips.esp32s3) };

/* O que não muda de um programa para o outro: o emulador, a ROM do chip e o começo da Flash. files: { wasm, rom, boot, table }, em bytes */
const kits = {};
export async function prepare(files, board = "esp32") {
  kits[board] = { module: await WebAssembly.compile(files.wasm), rom: new Uint8Array(files.rom), boot: new Uint8Array(files.boot), table: new Uint8Array(files.table) };
}
export async function prepareFrom(base, board = "esp32") {
  if (kits[board]) return;
  const get = async (name) => { const res = await fetch(new URL(name, base)); if (!res.ok) throw new Error(`Falta o arquivo ${name} do emulador do ESP32.`); return res.arrayBuffer(); };
  const [wasm, rom, boot, table] = await Promise.all([...globalThis.Esp32Chips[board].files, "partitions.bin"].map(get));
  await prepare({ wasm, rom, boot, table }, board);
}

export const { encode, decode, check } = globalThis.Esp32Chips;

/* Os blocos que o emulador traduz para WebAssembly. Voltar no tempo desfaz o que ele anotou sobre eles: os que nasceram depois da cópia
   saem, e os que ele descartou depois dela continuam valendo */
class Jit {
  constructor(x) { this.x = x; this.free = []; this.made = []; this.gone = []; this.known = new Map(); this.count = 0; }
  compile(ptr, len) {
    const { x } = this, bytes = new Uint8Array(x().memory.buffer, ptr, len), table = x().__indirect_function_table;
    let h = len;
    for (let i = 0; i < len; i++) h = (Math.imul(h, 31) + bytes[i]) | 0;
    const old = this.known.get(h);
    let run = old && old.bytes.length === len && old.bytes.every((b, i) => b === bytes[i]) ? old.run : null;
    if (!run) {
      const copy = bytes.slice();
      try { ({ run } = new WebAssembly.Instance(new WebAssembly.Module(copy), { env: { memory: x().memory, table } }).exports); } catch (e) { return 0; } // sem tradução, ele interpreta
      if (this.known.size > CACHED) this.known.clear();
      this.known.set(h, { bytes: copy, run });
      this.count++;
    }
    const slot = this.free.length ? this.free.pop() : table.grow(1);
    table.set(slot, run);
    this.made.push(slot);
    return slot;
  }
  release(slot) { if (slot) this.gone.push(slot); }
  drop(list) { for (const slot of list) { this.x().__indirect_function_table.set(slot, null); this.free.push(slot); } }
  saved() { this.drop(this.gone); this.made = []; this.gone = []; }
  loaded() { this.drop(this.made); this.made = []; this.gone = []; }
}

export class Esp32 {
  // program: os bytes do .bin · wired, heard e eeprom: como no Uno (a "EEPROM" é a partição nvs da Flash)
  constructor(program, { chip = globalThis.Esp32Chips.esp32, wired = Object.keys(chip.pins), heard = [], eeprom } = {}) {
    const kit = kits[chip.id];
    if (!kit) throw new Error("O emulador do ESP32 ainda não foi carregado.");
    const self = this;
    this.chip = chip;
    this.map = globalThis[chip.map]; // os registradores (esp32-map.js)
    this.pins = this.chip.pins;
    this.names = this.chip.names;
    let x = null;
    this.jit = new Jit(() => x);
    x = this.x = new WebAssembly.Instance(kit.module, { env: {
      host_log: (p, n) => { const text = new TextDecoder().decode(new Uint8Array(x.memory.buffer, p, n)); this.log.push(text); if (/panic/.test(text)) this.dead = text; },
      host_jit_compile: (p, n) => this.jit.compile(p, n), host_jit_release: (slot) => this.jit.release(slot),
      host_i2c: (bus, what, value, c) => this.i2c.call(bus, what, value, c),
      host_pin: (pin, state, c) => this.touched(pin, state, c)
    } }).exports;
    this.log = []; this.dead = null;
    x.pd_new(4, ROUND);
    for (let at = 0, dv = new DataView(kit.rom.buffer, kit.rom.byteOffset); at < kit.rom.length;) { const addr = dv.getUint32(at, true), len = dv.getUint32(at + 4, true); this.put(2, addr, kit.rom.subarray(at + 8, at + 8 + len)); at += 8 + len; }
    this.put(1, chip.boot, kit.boot); this.put(1, FLASH.table, kit.table); this.put(1, FLASH.app, program);
    if (eeprom?.length) this.put(1, FLASH.nvs, eeprom.subarray(0, this.chip.eeprom));
    this.regions = [0, 1, 2].map((i) => [x.pd_region_ptr(i), x.pd_region_len(i)]).sort((a, b) => a[0] - b[0]);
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
  put(kind, at, bytes) {
    const { x } = this, p = x.pd_alloc(bytes.length);
    new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
    const bad = x.pd_load(kind, at, p, bytes.length);
    x.pd_free(p, bytes.length);
    if (bad) throw new Error("O emulador do ESP32 recusou o programa.");
  }
  mask(names) { let low = 0, high = 0; for (const n of names) { const g = this.pins[n]; if (g === undefined) continue; if (g < 32) low |= 1 << g; else high |= 1 << (g - 32); } return [low >>> 0, high >>> 0]; }

  // Pinos ligados ao circuito: os analógicos entre eles param o programa na leitura, à espera da tensão
  get wired() { return this.wiredSet; }
  set wired(set) { this.setWired(set); }
  setWired(list) { this.wiredSet = new Set(list); this.x.pd_wired(...this.mask(this.wiredSet)); this.x.pd_adc_gate(...this.mask(this.chip.analog.filter((n) => this.wiredSet.has(n)))); this.watch(); }
  // Pinos que uma peça de dentro do emulador escuta: ela responde na mesma instrução
  get gadgets() { return this.gadgetList; }
  set gadgets(list) { this.gadgetList = list; if (this.pins) this.watch(); }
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

  touch(name, on) { if (this.chip.touch.includes(name)) this.x.pd_touch(this.pins[name], on ? 1 : 0); }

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
      const took = x.pd_type(p, 1);
      x.pd_free(p, 1);
      if (!took) return;
      this.received++;
    }
  }
  answer(code) {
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

  /* ---------- cópia do estado: a memória do emulador, sem as partes que não mudaram, e o que está aqui ---------- */
  parts(copy) {
    const size = this.x.memory.buffer.byteLength;
    let at = 0;
    for (const [from, len] of this.regions) { if (from > at) copy(at, from); at = from + len; }
    copy(at, size);
  }
  save(old) {
    const { x } = this, size = x.memory.buffer.byteLength, now = new Uint8Array(x.memory.buffer), gen = x.pd_flash_gen();
    if (this.shadow.gen !== gen) { // a Flash só é copiada quando o programa a escreve
      const [from, len] = [this.flash, x.pd_region_len(0)];
      this.shadow.bytes ||= new Uint8Array(len);
      this.shadow.bytes.set(now.subarray(from, from + len));
      this.shadow.gen = gen;
    }
    const memory = old?.memory?.length === size ? old.memory : new Uint8Array(size);
    this.parts((a, b) => memory.set(now.subarray(a, b), a));
    this.jit.saved();
    const lengths = {};
    for (const k of ["edges", "told", "mail", "serial", "sentAt", "reads", "trace"]) lengths[k] = this[k].length;
    this.evHead = this.tidy(this.events, this.evHead, this.evDirty); this.evDirty = false;
    this.laHead = this.tidy(this.later, this.laHead, this.laDirty); this.laDirty = false;
    return { memory, gen, lengths, now: this.now, events: this.events.slice(this.evHead), modes: { ...this.modes }, pwm: Object.fromEntries(Object.entries(this.pwm).map(([k, v]) => [k, { ...v }])), dac: { ...this.dac }, last: { ...this.last }, sliceLen: this.sliceLen,
      later: this.later.slice(this.laHead), lineOf: { ...this.lineOf }, miso: [...this.miso], uart: this.uart.map((u) => ({ ...u })), i2c: this.i2c.save(), request: this.request && { ...this.request }, received: this.received, baud: this.baud, rgb: this.rgb, dead: this.dead, gadgets: this.gadgets.map((g) => ({ ...g.state })) };
  }
  load(s) {
    const { x } = this;
    if (x.memory.buffer.byteLength > s.memory.length) new Uint8Array(x.memory.buffer).fill(0, s.memory.length); // a memória só cresce
    const now = new Uint8Array(x.memory.buffer), wrote = x.pd_flash_gen() !== s.gen, size = s.memory.length;
    let at = 0;
    for (const [from, len] of this.regions) { if (from > at) now.set(s.memory.subarray(at, from), at); at = from + len; }
    now.set(s.memory.subarray(at, size), at);
    if (wrote) now.set(this.shadow.bytes, this.flash);
    this.jit.loaded();
    for (const k in s.lengths) this[k].length = s.lengths[k];
    this.now = s.now; this.events = s.events.slice(); this.evHead = 0; this.evDirty = false; this.modes = { ...s.modes }; this.dac = { ...s.dac }; this.last = { ...s.last }; this.sliceLen = s.sliceLen || SLICE;
    this.pwm = Object.fromEntries(Object.entries(s.pwm).map(([k, v]) => [k, { ...v }]));
    this.later = s.later.slice(); this.laHead = 0; this.laDirty = false; this.lineOf = { ...s.lineOf }; this.miso = [...s.miso];
    s.uart.forEach((u, i) => Object.assign(this.uart[i], u));
    this.i2c.load(s.i2c);
    this.request = s.request && { ...s.request }; this.received = s.received; this.baud = s.baud; this.rgb = s.rgb; this.dead = s.dead;
    this.gadgets.forEach((g, i) => Object.assign(g.state, s.gadgets[i]));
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
    if (addr < 0x100000) this.x.pd_poke(addr + this.chip.shift, value & 255); else { this.x.pd_reg_set(addr, value); this.collect(); }
  }
  flashPoked() { this.shadow.gen = -1; }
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
