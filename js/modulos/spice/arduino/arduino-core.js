/* =========================================================================
   SPICE Studio — arduino/arduino-core.js  (módulo ES)
   Um Arduino emulado pelo avr8js (Uno e Nano, com o ATmega328P, ou Mega, com o ATmega2560): roda o .hex até um ciclo, anota cada mudança de pino com o ciclo exato, e
   guarda e retoma o próprio estado (o arduino-sync.js volta no tempo com isso). Sem DOM: usado pelo Worker e nos testes.
========================================================================= */
import { CPU, avrInstruction, AVRIOPort, AVRTimer, AVRADC, AVRUSART, AVRClock, AVRWatchdog, AVREEPROM, EEPROMMemoryBackend, AVRSPI, AVRTWI, ADCMuxInputType, ADCReference,
  portAConfig, portBConfig, portCConfig, portDConfig, portEConfig, portFConfig, portGConfig, portHConfig, portJConfig, portKConfig, portLConfig,
  timer0Config, timer1Config, timer2Config, adcConfig, usart0Config, clockConfig, watchdogConfig, eepromConfig, spiConfig, twiConfig } from "../../../../vendor/avr8js/index.js";
import { I2cBus } from "./pecas/i2c-bus.js";
import "./avr-chips.js"; // põe AvrChips em globalThis

export const F = 16e6;
const { AvrChips } = globalThis;
export const PINS = AvrChips.m328.pins;

/* ---------- periféricos de cada chip ----------
   analog: portas das entradas analógicas · change: bit de PCICR que as vigia. O endereço de uma interrupção é o dobro do número
   dela no manual */
const M328 = {
  ports: { B: portBConfig, C: portCConfig, D: portDConfig }, timers: [timer0Config, timer1Config, timer2Config], adc: adcConfig, usarts: [usart0Config],
  watchdog: watchdogConfig, eeprom: eepromConfig, spi: spiConfig, twi: twiConfig, analog: ["C"], change: 2
};
const M2560 = (() => {
  const v = (n) => n * 2, { PORT: B } = portBConfig, { PORT: D } = portDConfig, { PORT: E } = portEConfig, { PORT: G } = portGConfig, { PORT: H } = portHConfig, { PORT: L } = portLConfig;
  const ext = (n) => ({ EICR: n < 4 ? 0x69 : 0x6a, EIMSK: 0x3d, EIFR: 0x3c, index: n, iscOffset: (n & 3) * 2, interrupt: v(1 + n) });
  const change = (n, mask, offset) => ({ PCIE: n, PCICR: 0x68, PCIFR: 0x3b, PCMSK: 0x6b + n, pinChangeInterrupt: v(9 + n), mask, offset });
  const none = [null, null, null, null];
  // Timers de 16 bits, com um terceiro canal
  const wide = (base, TIMSK, TIFR, first, [portA, a], [portB, b], [portC, c], [port, pin]) => ({ ...timer1Config, TCCRA: base, TCCRB: base + 1, TCCRC: base + 2, TCNT: base + 4, ICR: base + 6, OCRA: base + 8, OCRB: base + 10, OCRC: base + 12, TIMSK, TIFR,
    captureInterrupt: v(first), compAInterrupt: v(first + 1), compBInterrupt: v(first + 2), compCInterrupt: v(first + 3), ovfInterrupt: v(first + 4), OCFC: 8, OCIEC: 8,
    compPortA: portA, compPinA: a, compPortB: portB, compPinB: b, compPortC: portC, compPinC: c, externalClockPort: port, externalClockPin: pin });
  const usart = (base, first) => ({ rxCompleteInterrupt: v(first), dataRegisterEmptyInterrupt: v(first + 1), txCompleteInterrupt: v(first + 2), UCSRA: base, UCSRB: base + 1, UCSRC: base + 2, UBRRL: base + 4, UBRRH: base + 5, UDR: base + 6 });
  const muxChannels = { 0x1e: { type: ADCMuxInputType.Constant, voltage: 1.1 }, 0x1f: { type: ADCMuxInputType.Constant, voltage: 0 } };
  for (let i = 0; i < 16; i++) muxChannels[i < 8 ? i : 0x18 + i] = { type: ADCMuxInputType.SingleEnded, channel: i };
  return {
    ports: { A: portAConfig, B: { ...portBConfig, pinChange: change(0, 0xff, 0) }, C: { ...portCConfig, pinChange: undefined }, D: { ...portDConfig, pinChange: undefined, externalInterrupts: [0, 1, 2, 3].map(ext) },
      E: { ...portEConfig, pinChange: change(1, 1, 0), externalInterrupts: [...none, ...[4, 5, 6, 7].map(ext)] }, F: portFConfig, G: portGConfig, H: portHConfig,
      J: { ...portJConfig, pinChange: change(1, 0x7f, 1) }, K: { ...portKConfig, pinChange: change(2, 0xff, 0) }, L: portLConfig },
    timers: [
      { ...timer0Config, compAInterrupt: v(21), compBInterrupt: v(22), ovfInterrupt: v(23), compPortA: B, compPinA: 7, compPortB: G, compPinB: 5, externalClockPort: D, externalClockPin: 7 },
      wide(0x80, 0x6f, 0x36, 16, [B, 5], [B, 6], [B, 7], [D, 6]),
      { ...timer2Config, compAInterrupt: v(13), compBInterrupt: v(14), ovfInterrupt: v(15), compPortA: B, compPinA: 4, compPortB: H, compPinB: 6 },
      wide(0x90, 0x71, 0x38, 31, [E, 3], [E, 4], [E, 5], [E, 6]),
      wide(0xa0, 0x72, 0x39, 41, [H, 3], [H, 4], [H, 5], [H, 7]),
      wide(0x120, 0x73, 0x3a, 46, [L, 3], [L, 4], [L, 5], [L, 2])
    ],
    adc: { ...adcConfig, adcInterrupt: v(29), numChannels: 16, muxInputMask: 0x3f, muxChannels, adcReferences: [ADCReference.AREF, ADCReference.AVCC, ADCReference.Internal1V1, ADCReference.Internal2V56] },
    usarts: [usart(0xc0, 25), usart(0xc8, 36), usart(0xd0, 51), usart(0x130, 54)], // só a primeira, a do USB, chega ao Monitor Serial
    watchdog: { ...watchdogConfig, watchdogInterrupt: v(12) }, eeprom: { ...eepromConfig, eepromReadyInterrupt: v(30) }, spi: { ...spiConfig, spiInterrupt: v(24) }, twi: { ...twiConfig, twiInterrupt: v(39) }, analog: ["F", "K"], change: 4
  };
})();
export const CONFIG = { m328: M328, m2560: M2560 };

export function parseHex(text, chip = AvrChips.m328) {
  const FLASH = chip.flash, bytes = new Uint8Array(FLASH).fill(0xff);
  let ended = false, base = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || ended) continue;
    const b = /^:([0-9a-f]{2}){5,}$/i.test(line) ? line.slice(1).match(/../g).map((x) => parseInt(x, 16)) : [];
    if (b.length !== b[0] + 5 || b.reduce((s, x) => s + x, 0) & 0xff) throw new Error("O arquivo .hex está com defeito.");
    if (b[3] === 1) ended = true;
    else if (b[3] === 2) base = (b[4] * 256 + b[5]) * 16;
    else if (b[3] === 4) base = (b[4] * 256 + b[5]) * 65536;
    else if (b[3] === 0) {
      const at = base + b[1] * 256 + b[2];
      if (at + b[0] > FLASH) throw new Error(`O programa não cabe na memória deste Arduino (${FLASH / 1024} KB).`);
      bytes.set(b.slice(4, 4 + b[0]), at);
    }
  }
  if (!ended) throw new Error("O arquivo .hex está incompleto.");
  return new Uint16Array(bytes.buffer);
}

/* Com spy, avisa dos bytes que o programa lê e escreve: marks guarda quais foram, e guard diz em quais parar
   (1: ao ler, 2: ao escrever). O spy só entra em readData/writeData enquanto está ligado (Uno.spy): desligado,
   o acesso à memória é o do avr8js, sem desvio por instrução */
const PIN_KEY = ["in0", "up1", "out0", "out1"]; // código do pino: (DDR << 1) | valor; o texto é o de Uno.last
const PIN_MODE = ["in", "up", "out", "out"], PIN_HIGH = [false, true, false, true];
const DEPTHS = 1100, LEVELS = 16; // chamadas abertas ao mesmo tempo (uma recursão mais funda que isso perde a conta) e funções embutidas umas nas outras (Uno.walk)
const READY = 16000; // ciclos: 1 ms, para programas que nunca ligam as interrupções
const TEST = { change: () => false, eq: (a, b) => a === b, ne: (a, b) => a !== b, gt: (a, b) => a > b, lt: (a, b) => a < b };

const sameList = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false; return true; };
/* Duas cópias de Uno.save() são do mesmo estado? As listas do que já saiu (edges, serial...) não contam: elas são esvaziadas
   quando o trecho é confirmado */
export function sameState(a, b) {
  return a.low === b.low && a.ready === b.ready && a.received === b.received && a.sleeping === b.sleeping
    && sameList(a.data, b.data) && sameList(a.pending, b.pending) && sameList(a.eeprom, b.eeprom)
    && a.events.length === b.events.length && a.events.every(([c, f], i) => { const [d, g] = b.events[i]; return c === d && (f === g || (f.code !== undefined && f.code === g.code)); })
    && a.parts.every((p, i) => p.length === b.parts[i].length && p.every(([k, v], j) => { const [l, w] = b.parts[i][j]; return k === l && Object.is(v, w); }))
    && sameList(Object.values(a.request || {}), Object.values(b.request || {})) && sameList(Object.values(a.last), Object.values(b.last))
    && a.gadgets.length === b.gadgets.length && a.gadgets.every((g, i) => sameList(Object.values(g), Object.values(b.gadgets[i])));
}

export class Uno {
  // wired: pinos ligados ao circuito; os outros só leem alto com o pull-up. eeprom: conteúdo que sobrevive ao reiniciar
  // heard: pinos que uma peça simulada junto do Arduino acompanha
  // chip: "m328" ou "m2560" (avr-chips.js)
  constructor(hex, { chip = "m328", wired = Object.keys(AvrChips[chip].pins), heard = [], eeprom } = {}) {
    this.chip = AvrChips[chip];
    this.pins = this.chip.pins;
    const conf = CONFIG[chip], cpu = this.cpu = new CPU(parseHex(hex, this.chip), this.chip.ram[1] - 0x100);
    cpu.spy = null;
    this.ports = Object.fromEntries(Object.entries(conf.ports).map(([name, c]) => [name, new AVRIOPort(cpu, c)]));
    this.timers = conf.timers.map((c, i) => { const t = new AVRTimer(cpu, c); t.sleepTag = `timer${i}`; return t; }); // dono dos eventos de relógio, para o sono
    this.counters = new Map(conf.timers.flatMap((c, n) => (c.bits === 16 ? [[c.TCNT, [n, 0]], [c.TCNT + 1, [n, 8]]] : [[c.TCNT, [n, 0]]]))); // endereço do contador → [timer, deslocamento]
    this.adc = new AVRADC(cpu, conf.adc);
    const serials = conf.usarts.map((c) => new AVRUSART(cpu, c, F));
    [this.usart] = serials;
    this.eeprom = new EEPROMMemoryBackend(this.chip.eeprom);
    if (eeprom) this.eeprom.memory.set(eeprom.slice(0, this.chip.eeprom));
    const twi = new AVRTWI(cpu, conf.twi, F), clock = this.clockPart = new AVRClock(cpu, F, clockConfig);
    this.eepromPart = new AVREEPROM(cpu, this.eeprom, conf.eeprom);
    this.parts = [cpu, ...Object.values(this.ports), ...this.timers, this.adc, ...serials, clock, new AVRWatchdog(cpu, conf.watchdog, clock),
      this.eepromPart, new AVRSPI(cpu, conf.spi, F), twi];
    twi.eventHandler = new I2cBus(this, twi);
    this.us = F / 1e6;         // ciclos por microssegundo, para as peças
    this.mail = [];            // bytes que chegaram pelo I2C: { c, to: peça, value }
    this.wired = new Set(wired);
    this.heard = new Set(heard);
    /* Peças que respondem em microssegundos (hc-sr04.js, dht11.js, keypad4x4.js): { state, listens(pino), trigger(alto, modo, pino),
       held(pino): o nível que ela põe numa entrada, ou undefined, e out e pin(), se a saída dela pode ser um pino a mais } */
    this.gadgets = [];
    this.told = [];            // como edges, só dos pinos em heard, com ou sem circuito
    this.serial = [];          // bytes enviados, e o ciclo de cada um
    this.sentAt = [];
    this.typed = [];           // bytes que alguém digitou, e quantos o chip já recebeu
    this.received = 0;
    this.edges = [];           // { c: ciclo, pin, high, mode: "out" | "in" | "up" }
    this.averaged = new Set(); // pinos em PWM médio (arduino-sync): as bordas não vão ao circuito, só a estatística
    this.avgStats = {};        // pino médio → { n, highCycles, lastC, lastHigh, rises, lastRise, periodCycles }
    this.avgVolts = {};        // pino médio → tensão média que o circuito vê
    this.maxEdges = Infinity;  // run() para quando houver tantas
    this.reads = [];           // conversões do ADC: { at: ciclo da amostragem, ch, code }
    this.request = null;       // conversão esperando a tensão: { ch, at, done }
    this.guess = [];           // canal → código que a próxima leitura deve dar, sem esperar pelo circuito
    this.limit = 0;
    this.sleeping = null;      // modo de sono (SM2..0) enquanto dorme, ou null acordado
    this.sleepFresh = false;   // acabou de dormir: falta o que a entrada no sono dispara (conversão do ADC)
    cpu.onSleep = () => { if (cpu.data[0x53] & 1) { this.sleeping = (cpu.data[0x53] >> 1) & 7; this.sleepFresh = true; } }; // SLEEP com SE ligado
    this.stop = null;          // (uno) → verdadeiro para run() parar depois desta instrução; `hit` diz se parou assim
    this.hit = false;
    this.traced = [];          // registradores e variáveis acompanhados: { addr, wide?, bit? } ou { addr, size, kind: "u" | "i" | "f" }
    this.counted = 0;
    this.trace = [];           // { c: ciclo, v: [valor de cada um] }, a cada mudança
    this.low = 0xffff;         // o ponto mais fundo a que a pilha chegou
    this.breaks = null;        // paradas ligadas (setBreaks); hitBy: a que parou o programa
    this.hitBy = null;
    this.lines = null;         // { line, level }: a linha do código de cada instrução (arduino-dwarf.js)
    this.path = null;          // por onde o programa vai no código, só com uma parada por linha ou um passo por linha
    this.step = null;          // passo por linha: { kind: "into" | "over" | "out", depth, level }
    this.ready = false;        // o programa já preparou as variáveis: antes disso, só valem as paradas por instrução
    this.guard = null;
    this.tripped = null;       // acesso vigiado nesta instrução: { addr, write }
    this.marks = null;         // com track(true): { read, written }, um 1 por byte acessado desde a última consulta
    this.last = {};
    this.pincRead = false;     // o programa já leu as entradas analógicas como pinos digitais
    this.pinChange = conf.change;
    for (const p of conf.analog) cpu.readHooks[conf.ports[p].PIN] = (addr) => { this.pincRead = true; return cpu.data[addr]; };
    this.usart.onByteTransmit = (b) => { this.serial.push(b); this.sentAt.push(cpu.cycles); };
    this.usart.onRxComplete = () => this.feed();
    /* Um ouvinte por porta, não um por pino: writeGpio chama todos os ouvintes da porta a cada escrita, e quase
       sempre só um pino mudou. O despacho compara o código inteiro de cada pino e só trata os que mudaram, na
       mesma ordem dos pinos. O estado é relido da porta a cada pino, como o ouvinte antigo fazia com pin(): uma
       peça que reaja mudando a porta no meio não deixa o resto do despacho com estado velho */
    this.pinKeys = {}; // nome → código de PIN_KEY, o mesmo estado que last guarda em texto
    const byPort = {};
    for (const name of Object.keys(this.pins)) {
      this.last[name] = "in0";
      this.pinKeys[name] = 0;
      const [port, bit] = this.pins[name];
      (byPort[port] ||= []).push([name, bit]);
    }
    for (const [port, list] of Object.entries(byPort)) this.ports[port].addListener(() => this.portChanged(this.ports[port], list));
    // A tensão é guardada pelo chip 1,5 pulso do ADC depois do começo (13,5 na primeira conversão)
    this.adc.onADCRead = (input) => {
      const all = this.adc.sampleCycles, done = cpu.cycles + all;
      if (input.type !== ADCMuxInputType.SingleEnded) { const code = this.code(input.voltage ?? 0.378); cpu.addClockEvent(() => this.adc.completeADCRead(code), all, "adc"); return; }
      const at = cpu.cycles + (this.adc.conversionCycles === 25 ? 13.5 : 1.5) * this.adc.prescaler;
      this.request = { ch: input.channel, at, done };
      if (at < this.limit) this.limit = at;
    };
  }

  // A porta mudou (writeGpio): trata só os pinos cujo código mudou. lastValue traz o valor comandado nos pinos
  // de saída e o pull-up nos de entrada, que é exatamente o que pinState() devolve sem openCollector
  portChanged(port, list) {
    const { cpu } = this;
    for (const [name, bit] of list) {
      const code = (((port.lastDdr >> bit) & 1) << 1) | ((port.lastValue >> bit) & 1);
      if (code === this.pinKeys[name]) continue;
      this.pinKeys[name] = code;
      this.last[name] = PIN_KEY[code];
      const mode = PIN_MODE[code], high = PIN_HIGH[code], wired = this.wired.has(name);
      let held;
      if (!wired && mode !== "out") for (const g of this.gadgets) held ??= g.held(name);
      if (this.heard.has(name)) this.told.push({ c: cpu.cycles, pin: name, ...(held === undefined ? { mode, high } : { mode: "out", high: held }) });
      for (const g of this.gadgets) if (g.listens(name)) g.trigger(mode !== "in" && high, mode, name);
      if (!wired) { this.setLevel(name, held ?? mode === "up"); continue; }
      if (mode === "out" && this.averaged.has(name)) { // PWM médio: conta a borda, mas ela não vai ao ngspice
        const a = this.avgStats[name] ||= { n: 0, highCycles: 0, lastC: cpu.cycles, lastHigh: high, rises: 0, lastRise: 0, periodCycles: 0 };
        if (a.lastHigh) a.highCycles += cpu.cycles - a.lastC;
        if (high && !a.lastHigh) { if (a.lastRise) a.periodCycles += cpu.cycles - a.lastRise; a.rises++; a.lastRise = cpu.cycles; }
        a.n++; a.lastC = cpu.cycles; a.lastHigh = high;
        continue;
      }
      this.edges.push({ c: cpu.cycles, pin: name, mode, high });
      if (this.edges.length >= this.maxEdges) this.limit = 0;
    }
  }

  // Um sensor muda a saída dele: direto no pino do Arduino, ou num pino a mais, que só o circuito tem
  drive(name, { mode, high }) {
    const e = { c: this.cpu.cycles, pin: name, mode, high };
    if (this.pins[name]) { // a linha é do Arduino enquanto ele a comanda
      const own = this.pin(name);
      if (own.mode === "out") return;
      this.setLevel(name, mode === "in" ? own.mode === "up" : high);
      if (this.heard.has(name)) this.told.push(e);
      return;
    }
    this.edges.push(e);
    if (this.edges.length >= this.maxEdges) this.limit = 0;
  }
  pin(name) {
    if (!this.pins[name]) return this.gadgets.find((g) => g.out === name)?.pin() || { mode: "in", high: false };
    const [port, bit] = this.pins[name], s = this.ports[port].pinState(bit);
    if (s < 2 && this.averaged.has(name) && this.avgVolts[name] !== undefined) return { mode: "out", high: this.avgVolts[name] };
    return { mode: s < 2 ? "out" : s === 3 ? "up" : "in", high: s === 1 || s === 3 };
  }
  // O programa percebe quando este pino muda entre alto e baixo? Os analógicos, só se ele os ler assim ou ligar a interrupção (PCICR)
  digital(name) { return !!this.pins[name] && (name[0] === "d" || this.pincRead || !!(this.cpu.data[0x68] & this.pinChange)); }
  // A6 e A7, que o Nano tem, só servem para o analogRead: não são pinos de porta
  level(name) { if (!this.pins[name]) return false; const [port, bit] = this.pins[name]; return !!(this.ports[port].pinValue & (1 << bit)); }
  setLevel(name, high) { if (!this.pins[name]) return; const [port, bit] = this.pins[name]; this.ports[port].setPin(bit, high); }
  code(volts) { if (!(this.adc.referenceVoltage > 0)) return volts > 0 ? 1023 : 0; return Math.min(1023, Math.max(0, Math.floor((volts / this.adc.referenceVoltage) * 1024))); }

  // Entrega o resultado da conversão que estava esperando
  answer(code) {
    const { done, at, ch } = this.request;
    this.reads.push({ at, ch, code });
    this.request = null;
    const give = () => this.adc.completeADCRead(code);
    give.code = code; // para sameState
    this.cpu.addClockEvent(give, done - this.cpu.cycles, "adc");
  }

  // O próximo byte digitado, se o chip puder receber
  feed() { if (this.received < this.typed.length && this.usart.writeByte(this.typed[this.received])) this.received++; }

  // Um byte da memória de dados como está agora, com os contadores em dia
  look(addr) {
    const counter = this.counters.get(addr);
    return counter ? (this.peekTimer(counter[0]) >> counter[1]) & 0xff : this.cpu.data[addr];
  }
  valueOf({ addr, wide, bit, size, kind }) {
    if (size) return this.cpu.dataView[size === 4 ? (kind === "f" ? "getFloat32" : kind === "i" ? "getInt32" : "getUint32") : size === 2 ? (kind === "i" ? "getInt16" : "getUint16") : kind === "i" ? "getInt8" : "getUint8"](addr, true);
    const v = wide ? this.look(addr) | (this.look(addr + 1) << 8) : this.look(addr); return bit === undefined ? v : (v >> bit) & 1;
  }
  // Roda a cada instrução: compara sem criar listas, e olha os contadores só a cada 25 us, porque eles mudam sem parar
  record() {
    const { traced, cpu } = this, last = this.trace.length ? this.trace[this.trace.length - 1].v : this.before, count = cpu.cycles - this.counted >= 400 || cpu.cycles < this.counted;
    if (count) this.counted = cpu.cycles;
    let moved = !last;
    for (let i = 0; i < traced.length && !moved; i++) {
      const { addr } = traced[i];
      if (this.counters.has(addr)) moved = count && this.valueOf(traced[i]) !== last[i];
      else moved = (traced[i].size || traced[i].wide || traced[i].bit !== undefined ? this.valueOf(traced[i]) : cpu.data[addr]) !== last[i];
    }
    if (moved) this.trace.push({ c: cpu.cycles, v: traced.map((t) => this.valueOf(t)) });
  }

  /* Escreve como se o programa escrevesse, para o periférico reagir. Nos pares de 16 bits, a parte alta vai antes, como no chip */
  poke(addr, value, wide = false) {
    const { cpu } = this, put = (a, v) => { if (a < 0x20 || (a >= 0x5d && a <= 0x5f)) cpu.data[a] = v; else cpu.writeData(a, v & 0xff); };
    if (wide) put(addr + 1, (value >> 8) & 0xff);
    put(addr, value & 0xff);
    this.arm(); // o que a pessoa muda não é motivo para parar
  }

  /* Anota que bytes o programa lê e escreve. Os acessos por endereço passam por readData e writeData; os da pilha, pela mudança do SP */
  track(on) {
    const size = this.cpu.data.length;
    if (!on || !this.marks) this.marks = on ? { read: new Uint8Array(size), written: new Uint8Array(size) } : null;
    this.spy();
  }
  spy() {
    const { cpu } = this;
    if (!this.marks && !this.guard) { cpu.spy = null; delete cpu.readData; delete cpu.writeData; return; }
    const spy = cpu.spy = { saw: (addr, how) => {
      if (this.marks) (how === 1 ? this.marks.read : this.marks.written)[addr] = 1;
      if (this.guard && this.guard[addr] & how) this.tripped ||= { addr, write: how === 2 };
    } };
    cpu.readData = (addr) => { spy.saw(addr, 1); return CPU.prototype.readData.call(cpu, addr); };
    cpu.writeData = (addr, value, mask) => { spy.saw(addr, 2); CPU.prototype.writeData.call(cpu, addr, value, mask); };
  }
  stacked(before) {
    const sp = this.cpu.SP, by = before - sp; // até 5 bytes: um PUSH, uma chamada ou uma interrupção; mais que isso é espaço reservado, sem acesso. No Mega, cada endereço ocupa 3
    if (by > 0 && by <= (this.cpu.pc22Bits ? 6 : 5)) for (let a = sp + 1; a <= before; a++) this.cpu.spy.saw(a, 2); else if (by < 0 && by >= -3) for (let a = before + 1; a <= sp; a++) this.cpu.spy.saw(a, 1);
  }

  /* Paradas: { id, type: "pc", at (em bytes) }, { id, type: "access", from, to, read, write } ou { id, type: "value", op, value, e o
     alvo como em traced }. As de valor param quando a condição passa a valer, e não enquanto ela vale */
  setBreaks(list) {
    this.breaks = list.length ? list.map((b) => ({ ...b, seen: 0, was: false, moving: false, from0: 0 })) : null;
    this.onlyLines = list.every((b) => b.type === "line");
    this.guard = null;
    for (const b of list) if (b.type === "access") { this.guard ||= new Uint8Array(this.cpu.data.length); for (let a = b.from; a <= b.to; a++) this.guard[a] |= (b.read ? 1 : 0) | (b.write ? 2 : 0); }
    this.spy();
    this.ready ||= this.cpu.cycles > READY;
    this.arm();
    this.watchLines();
  }

  /* Passo por linha. O programa segue até outra linha: em qualquer função (into), nesta ou em quem a chamou (over), ou só em
     quem a chamou (out). Falso se não há linhas */
  stepLine(kind) {
    if (!this.lines) return false;
    this.step = { kind };
    this.watchLines();
    this.step.depth = this.path.depth;
    this.step.level = this.lines.level[this.cpu.pc];
    return true;
  }
  /* path.rows[chamadas * LEVELS + nível]: a linha em que cada função aberta parou. Uma função embutida é um nível a mais na mesma
     chamada. known: 0 se ainda não se sabe, porque a função já estava aberta quando se começou a olhar */
  watchLines() {
    const wanted = this.lines && (this.step || this.breaks?.some((b) => b.type === "line"));
    if (!wanted) { this.path = null; return; }
    if (this.path) return;
    const { pc, progMem } = this.cpu, { line, level } = this.lines;
    this.lines.spot ||= Uint32Array.from(line, (n, i) => n * 256 + level[i]);
    // 1: chama uma função; 2: volta. "rcall .+0" não chama nada: é como o compilador reserva 2 bytes na pilha
    if (this.turnsOf !== progMem) { this.turnsOf = progMem; this.turns = Uint8Array.from(progMem, (op) => ((op & 0xfe0e) === 0x940e || ((op & 0xf000) === 0xd000 && op !== 0xd000) || op === 0x9509 || op === 0x9519 ? 1 : op === 0x9508 || op === 0x9518 ? 2 : 0)); }
    this.path = { depth: 64, isr: 0, rows: new Uint16Array(DEPTHS * LEVELS), known: new Uint8Array(DEPTHS) };
    this.path.known[64] = 1;
    if (line[pc]) this.path.rows[64 * LEVELS + Math.min(level[pc], LEVELS - 1)] = line[pc];
  }
  enter() {
    const { path } = this;
    if (path.depth < DEPTHS - 1) path.depth++;
    path.known[path.depth] = 1;
    path.rows.fill(0, path.depth * LEVELS, (path.depth + 1) * LEVELS);
  }
  /* Depois de uma instrução que chama, volta ou muda de linha: at é onde ela estava, e vectored diz se uma interrupção começou
     logo em seguida. Devolve a linha, se o programa acabou de chegar nela */
  walk(at, vectored) {
    const { path, lines, cpu } = this, turn = this.turns[at];
    if (turn === 1) this.enter();
    else if (turn === 2) { if (path.depth > 0) path.depth--; if (path.depth < path.isr) path.isr = 0; }
    if (vectored) { this.enter(); path.isr ||= path.depth; }
    const line = lines.line[cpu.pc], level = lines.level[cpu.pc], from = path.depth * LEVELS, spot = from + Math.min(level, LEVELS - 1);
    if (!path.known[path.depth]) { path.known[path.depth] = 1; path.rows.fill(0, from, from + LEVELS); if (line) path.rows[spot] = line; return 0; }
    if (!line) { if (level !== 255) path.rows.fill(0, from, from + LEVELS); return 0; }
    path.rows.fill(0, spot + 1, from + LEVELS);
    if (path.rows[spot] === line) return 0;
    path.rows[spot] = line;
    return line;
  }
  // O passo por linha acabou aqui?
  stepped(fresh) {
    const { step, path, lines, cpu } = this, level = lines.level[cpu.pc], back = path.depth < step.depth && lines.line[cpu.pc] !== 0;
    if (path.isr) return false; // as interrupções passam por baixo
    if (step.kind === "into") return fresh !== 0 || back;
    if (step.kind === "over") return back || (fresh !== 0 && path.depth === step.depth && level <= step.level);
    return back || (path.depth === step.depth && level < step.level && lines.line[cpu.pc] !== 0);
  }
  // O que vale agora é o ponto de partida das paradas por valor
  arm() { for (const b of this.breaks || []) if (b.type === "value") { b.seen = b.from0 = this.valueOf(b); b.was = TEST[b.op](b.seen, b.value); b.moving = false; } else b.held = null; this.tripped = null; }
  // Depois de cada instrução; `at`: onde ela estava
  checkBreaks(at, fresh) {
    const { pc, data, cycles } = this.cpu, access = this.ready ? this.tripped : null;
    this.tripped = null;
    let hit = null;
    if (!this.ready && (data[0x5f] & 0x80 || cycles > READY)) { this.ready = true; this.arm(); } // o Arduino libera as interrupções logo antes do setup()
    for (const b of this.breaks) {
      if (b.type === "pc") { if (pc * 2 === b.at) hit ||= { id: b.id, at: b.at }; continue; }
      if (b.type === "line") { if (fresh === b.line) hit ||= { id: b.id, at: pc * 2, line: fresh }; continue; }
      if (!this.ready) continue;
      // Uma variável de vários bytes é lida e escrita um byte por vez: só vale quando ela fica quieta por uma instrução
      if (b.type === "access") {
        const mine = access && access.addr >= b.from && access.addr <= b.to && (access.write ? b.write : b.read);
        if (mine) b.held ||= { id: b.id, at: at * 2, addr: access.addr, write: access.write };
        if (b.held && (!mine || b.from === b.to)) { hit ||= b.held; b.held = null; }
        continue;
      }
      const v = this.valueOf(b);
      if (v !== b.seen) { b.seen = v; b.place = at * 2; b.moving = true; if (b.addr >= this.chip.ram[0] && b.size > 1) continue; }
      if (!b.moving) continue;
      b.moving = false;
      const now = TEST[b.op](v, b.value), old = b.from0;
      if (b.op === "change" ? v !== old : now && !b.was) hit ||= { id: b.id, at: b.place, value: v, old };
      b.was = now; b.from0 = v;
    }
    return hit;
  }
  /* SP mais baixo do que nunca. Ao reservar espaço, o compilador escreve a parte alta do SP, o SREG e só então a parte
     baixa: no meio disso o valor não vale */
  sank(sp) {
    const { pc, progMem } = this.cpu, high = (op) => (op & 0xfe0f) === 0xbe0e;
    if (high(progMem[pc - 1]) || ((progMem[pc - 1] & 0xfe0f) === 0xbe0f && high(progMem[pc - 2]))) return;
    this.low = sp;
  }

  // O ADC está ligado e compara com a tensão do pino AREF (analogReference(EXTERNAL)), ou com uma de dentro do chip?
  get reference() { const d = this.cpu.data; return !(d[0x7a] & 0x80) ? "off" : d[0x7c] >> 6 ? "inside" : "aref"; }

  // Velocidade da Serial que o programa escolheu, em bits por segundo
  get baud() { return Math.round(F / (this.usart.UBRR + 1) / this.usart.multiplier); }

  // A próxima instrução chama uma função? Devolve onde o programa continua depois dela
  get callReturn() {
    const { pc, progMem } = this.cpu, op = progMem[pc];
    if ((op & 0xfe0e) === 0x940e) return pc + 2;                       // CALL
    return (op & 0xf000) === 0xd000 || op === 0x9509 || op === 0x9519 ? pc + 1 : null;  // RCALL, ICALL e EICALL
  }

  /* Sono de verdade: dormindo, a CPU não executa nada e o relógio salta até o próximo evento dos relógios que
     continuam no modo escolhido; os eventos dos relógios parados são adiados pelo tempo dormido, como no chip.
     Idle (0) não para relógio nenhum; ADC noise reduction (1) para clkIO (timers sem o 2 assíncrono, USART, SPI,
     TWI) e deixa ADC, watchdog, EEPROM e o mundo de fora; power-down (2) e standby (6) só deixam watchdog e o
     mundo de fora (pino externo, PCINT, endereço do TWI, peças); power-save (3) e extended standby (7) somam o
     timer2 assíncrono (AS2). Modos reservados (4, 5) dormem como idle. Acorda quando uma interrupção habilitada
     entra na fila — com o I desligado, acorda e segue sem atender, como no manual. O tempo de partida do
     oscilador ao acordar não é modelado, como já não era a latência além dos 2 ciclos da interrupção */
  sleepRuns(tag) {
    const m = this.sleeping;
    if (m === 0 || m === 4 || m === 5 || !tag || tag === "externo" || tag === "watchdog") return true;
    if (tag === "timer2" && m !== 2 && m !== 6 && (this.cpu.data[0xb6] & 0x20)) return true; // AS2: timer2 assíncrono
    return m === 1 && (tag === "adc" || tag === "eeprom");
  }
  // Adia os eventos e os marcos dos relógios parados pelo tempo que o salto vai dormir
  shiftFrozen(delta) {
    if (delta <= 0) return;
    const { cpu } = this, events = [];
    for (let e = cpu.nextClockEvent; e; e = e.next) { if (!this.sleepRuns(e.tag)) e.cycles += delta; events.push(e); }
    events.sort((a, b) => a.cycles - b.cycles);
    events.forEach((e, i) => { e.next = events[i + 1] || null; });
    cpu.nextClockEvent = events[0] || null;
    this.timers.forEach((t, i) => { if (!this.sleepRuns(`timer${i}`) && t.divider && t.lastCycle > 0) t.lastCycle += delta; });
    if (!this.sleepRuns("eeprom")) { if (this.eepromPart.writeCompleteCycles > 0) this.eepromPart.writeCompleteCycles += delta; if (this.eepromPart.writeEnabledCycles > 0) this.eepromPart.writeEnabledCycles += delta; }
    if (!this.sleepRuns("adc") && this.request) { this.request.at += delta; this.request.done += delta; }
    if (this.sleeping !== 0 && this.clockPart.clockEnabledCycles > 0) this.clockPart.clockEnabledCycles += delta;
  }
  // Acordou: interrupção na fila (com I desligado segue sem atender), interrupção atendida (pc saiu do sono) ou reset do watchdog
  wakeCheck(before) { if (this.sleeping !== null && (this.cpu.nextInterrupt >= 0 || this.cpu.pc === 0 || (before !== undefined && this.cpu.pc !== before))) this.sleeping = null; }
  // O que a entrada no sono dispara: no idle e no ADC noise reduction, conversão do ADC ligado começa sozinha
  sleepStart() {
    if (!this.sleepFresh) return;
    this.sleepFresh = false;
    if ((this.sleeping === 0 || this.sleeping === 1) && (this.cpu.data[0x7a] & 0x80) && !this.adc.converting) this.cpu.writeData(0x7a, this.cpu.data[0x7a] | 0x40);
  }
  // Dormindo: salta até o próximo evento que roda, dispara um e acorda se ele pediu interrupção
  sleepAdvance() {
    const { cpu } = this;
    this.sleepStart();
    if (cpu.nextInterrupt >= 0) { this.sleeping = null; cpu.tick(); return; }
    let target = this.limit;
    for (let e = cpu.nextClockEvent; e; e = e.next) if (this.sleepRuns(e.tag)) target = Math.min(target, e.cycles);
    if (!Number.isFinite(target)) target = cpu.cycles + READY;
    if (target > cpu.cycles) { this.shiftFrozen(target - cpu.cycles); cpu.cycles = target; }
    const event = cpu.nextClockEvent;
    if (event && event.cycles <= cpu.cycles && this.sleepRuns(event.tag)) {
      const before = cpu.pc;
      cpu.tick();
      this.wakeCheck(before);
      if (this.sleeping !== null && cpu.cycles < this.limit) cpu.cycles++; // um evento por ciclo, como no laço de NOP de antes
    }
  }

  // Roda até o ciclo `to`, ou até uma conversão precisar da tensão, até juntar maxEdges mudanças de pino ou até stop()
  run(to, each) {
    const { cpu } = this, { data } = cpu, slow = each || this.stop || this.traced.length || this.marks || this.breaks || this.path;
    for (;;) {
      this.limit = this.request ? Math.min(to, this.request.at) : to;
      if (!slow) {
        // O laço quente, sem os desvios do caminho de depuração: instrução, evento/interrupção vencidos e o
        // fundo da pilha. this.limit é relido a cada volta porque uma borda (maxEdges) ou o ADC podem encurtá-lo
        let low = this.low;
        while (cpu.cycles < this.limit) {
          if (this.sleeping !== null) { this.sleepAdvance(); continue; }
          const at = cpu.pc;
          avrInstruction(cpu);
          const event = cpu.nextClockEvent;
          if ((event !== null && event.cycles <= cpu.cycles) || cpu.nextInterrupt >= 0) cpu.tick();
          if (this.sleeping !== null) this.wakeCheck(at + 1);
          const sp = data[0x5d] | (data[0x5e] << 8);
          if (sp < low) { this.low = low; this.sank(sp); low = this.low; }
        }
        this.low = low;
      } else while (cpu.cycles < this.limit) {
        if (this.sleeping !== null && !each && !this.traced.length && !this.marks && !this.path) {
          // Dormindo com paradas ligadas: salta como no laço quente, mas confere parada e stop a cada salto
          this.sleepAdvance();
          if (this.breaks && !this.onlyLines) { const by = this.checkBreaks(cpu.pc - 1, 0); if (by) { this.hitBy = by; this.hit = true; return; } }
          if (this.stop?.(this)) { this.hit = true; return; }
          continue;
        }
        if (this.sleeping !== null) {
          // Olhando instrução a instrução (each, traced, marks, passo por linha): anda ciclo a ciclo, sem pular nada
          const at = cpu.pc - 1;
          this.sleepStart();
          if (cpu.nextInterrupt >= 0) this.sleeping = null;
          else {
            this.shiftFrozen(1);
            cpu.cycles++;
            const event = cpu.nextClockEvent, before = cpu.pc;
            if ((event !== null && event.cycles <= cpu.cycles) || cpu.nextInterrupt >= 0) cpu.tick();
            this.wakeCheck(before);
          }
          if (each) each(this);
          if (this.traced.length) this.record();
          if (this.breaks && !this.onlyLines) { const by = this.checkBreaks(at, 0); if (by) { this.hitBy = by; this.hit = true; return; } }
          if (this.stop?.(this)) { this.hit = true; return; }
          continue;
        }
        const before = data[0x5d] | (data[0x5e] << 8), at = cpu.pc;
        avrInstruction(cpu);
        const event = cpu.nextClockEvent, after = cpu.pc;
        if ((event !== null && event.cycles <= cpu.cycles) || cpu.nextInterrupt >= 0) cpu.tick();
        const sp = data[0x5d] | (data[0x5e] << 8);
        if (sp < this.low) this.sank(sp);
        if (cpu.spy !== null && sp !== before) this.stacked(before);
        if (each) each(this);
        if (this.traced.length) this.record();
        let fresh = 0;
        if (this.path !== null && (this.turns[at] !== 0 || cpu.pc !== after || this.lines.spot[cpu.pc] !== this.lines.spot[at])) {
          fresh = this.walk(at, cpu.pc !== after);
          if (this.step !== null && this.stepped(fresh)) { this.hit = true; return; }
        }
        if (this.breaks && (fresh !== 0 || !this.onlyLines)) { const by = this.checkBreaks(at, fresh); if (by) { this.hitBy = by; this.hit = true; return; } }
        if (this.stop?.(this)) { this.hit = true; return; }
      }
      if (!this.request || cpu.cycles < this.request.at) return;
      const code = this.guess[this.request.ch];
      if (code === undefined) return;
      this.answer(code);
    }
  }

  // Cópia do estado inteiro. As partes só guardam números, referências fixas e as listas tratadas aqui
  save() {
    const { cpu } = this, events = [];
    for (let e = cpu.nextClockEvent; e; e = e.next) events.push([e.cycles, e.callback, e.tag]);
    return { events, data: cpu.data.slice(), pending: cpu.pendingInterrupts.slice(), eeprom: this.eeprom.memory.slice(),
      parts: this.parts.map((p) => Object.entries(p).filter(([, v]) => v === null || (typeof v !== "object" && typeof v !== "function"))),
      request: this.request && { ...this.request }, last: { ...this.last }, received: this.received,
      edges: this.edges.length, told: this.told.length, mail: this.mail.length, serial: this.serial.length, sentAt: this.sentAt.length, reads: this.reads.length, trace: this.trace.length,
      gadgets: this.gadgets.map((g) => ({ ...g.state })), avgStats: Object.fromEntries(Object.entries(this.avgStats).map(([k, v]) => [k, { ...v }])), avgVolts: { ...this.avgVolts }, low: this.low, ready: this.ready, sleeping: this.sleeping, sleepFresh: this.sleepFresh, marks: this.marks && { read: this.marks.read.slice(), written: this.marks.written.slice() },
      breaks: this.breaks?.map((b) => ({ seen: b.seen, was: b.was, moving: b.moving, from0: b.from0, place: b.place, held: b.held })),
      path: this.path && { ...this.path, rows: this.path.rows.slice(0, (this.path.depth + 1) * LEVELS), known: this.path.known.slice() } };
  }

  load(s) {
    const { cpu } = this;
    this.parts.forEach((p, i) => { for (const [k, v] of s.parts[i]) p[k] = v; });
    cpu.data.set(s.data);
    this.eeprom.memory.set(s.eeprom);
    s.pending.forEach((v, i) => { cpu.pendingInterrupts[i] = v; });
    cpu.clockEventPool.length = 0;
    cpu.nextClockEvent = null;
    for (const [cycles, callback, tag] of s.events.slice().reverse()) cpu.nextClockEvent = { cycles, callback, tag, next: cpu.nextClockEvent };
    this.gadgets.forEach((g, i) => Object.assign(g.state, s.gadgets[i]));
    this.avgStats = Object.fromEntries(Object.entries(s.avgStats || {}).map(([k, v]) => [k, { ...v }]));
    this.avgVolts = { ...(s.avgVolts || {}) };
    this.request = s.request && { ...s.request };
    this.last = { ...s.last };
    for (const name of Object.keys(this.pinKeys)) this.pinKeys[name] = PIN_KEY.indexOf(this.last[name]);
    this.received = s.received;
    for (const k of ["edges", "told", "mail", "serial", "sentAt", "reads", "trace"]) this[k].length = s[k];
    this.hit = false;
    this.hitBy = this.tripped = null;
    if (this.path && s.path) { this.path.rows.set(s.path.rows); this.path.known.set(s.path.known); this.path.depth = s.path.depth; this.path.isr = s.path.isr; }
    this.low = s.low;
    this.ready = s.ready;
    this.sleeping = s.sleeping ?? null;
    this.sleepFresh = !!s.sleepFresh;
    if (this.breaks && s.breaks?.length === this.breaks.length) this.breaks.forEach((b, i) => Object.assign(b, s.breaks[i]));
    if (this.marks && s.marks) { this.marks.read.set(s.marks.read); this.marks.written.set(s.marks.written); }
  }

  /* TCNT agora, sem tocar em nada: o avr8js só atualiza a memória quando o programa lê o contador */
  peekTimer(n) {
    const t = this.timers[n];
    if (t.tcntUpdated) return t.tcntNext;
    if (!t.divider || t.updateDivider) return t.tcnt;
    const d = Math.floor((this.cpu.cycles - t.lastCycle) / t.divider);
    if (d <= 0) return t.tcnt;
    const top = t.TOP;
    if (t.timerMode !== 1 && t.timerMode !== 4) return (t.tcnt + d) % (top + 1);
    if (!top) return 0; // fase correta: sobe até o topo e desce. O limite pode ter baixado no meio da descida
    const at = t.countingUp ? t.tcnt + d : t.tcnt - d;
    return t.countingUp && at > top && t.tcnt <= top ? 2 * top - at : Math.abs(at) & t.MAX;
  }

  // Registradores e SRAM como estão agora, numa cópia
  peek() {
    const d = this.cpu.data.slice();
    for (const addr of this.counters.keys()) d[addr] = this.look(addr);
    return d;
  }
}
