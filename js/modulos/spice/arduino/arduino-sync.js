/* =========================================================================
   SPICE Studio — arduino/arduino-sync.js  (módulo ES)
   O Arduino e o ngspice no mesmo tempo simulado. Usa o LiveRunner de spice-live-core.js. Sem DOM.
   O ESP32 (../esp32/esp32-core.js) usa este mesmo arquivo: o que muda de uma família para a outra está em AVR, aqui, e em ESP, lá.
   Preciso: 1. o Arduino avança um trecho supondo que as entradas não mudam, e anota as saídas;
            2. o ngspice calcula o mesmo trecho com essas saídas, e para se uma entrada cruzar o limite;
            3. se parou, o Arduino volta à cópia do começo do trecho, refaz até o cruzamento e recebe a mudança ali.
            analogRead: o trecho acaba na amostragem. Se as leituras se repetem, a próxima é prevista, e vale o passo 2.
   Rápido:  as entradas só são vistas entre um trecho e outro.
   Adiantado: com o ngspice em outra thread, o Arduino já roda o trecho seguinte enquanto espera, guarda o que deu e volta (lookAhead).
            Só vale se, na hora, tudo estiver como ele supôs; senão, o trecho é feito do jeito normal. O resultado é o mesmo.
   Peças:   o LCD recebe pulsos de 1 us, e o servo mede a largura deles. Os fios que só os ligam ao Arduino não vão ao ngspice: a peça ouve o pino direto do
            emulador (parts), e a curva deles sai das mudanças do pino (light). O ultrassônico e o DHT11 também respondem de
            dentro do emulador; com outra peça no fio da resposta, ele vira um pino a mais no circuito, de nome s_...
========================================================================= */
import { F, Uno, sameState } from "./arduino-core.js";
import { Lcd1602 } from "./pecas/lcd1602.js";
import { Servo } from "./pecas/servo.js";
import { Sonar } from "./pecas/hc-sr04.js";
import { Dht11 } from "./pecas/dht11.js";
import { Keypad4x4 } from "./pecas/keypad4x4.js";
import { LcdI2c } from "./pecas/lcd-i2c.js";
import { Ssd1306 } from "./pecas/ssd1306.js";
import { TouchPad } from "./pecas/touch-pad.js";

/* clock: ciclos por segundo · vcc: tensão dos pinos · high, low: limites da leitura digital · ohms: do pino em cada modo · amps: de um pino;
   acima disso, o chip queima · most: a maior tensão num pino, se ele não aguenta 5 V · steps: valores do ADC · channel(pino): o canal dele no ADC, ou -1 ·
   ahead: vale a pena adiantar (lookAhead), ou uma função da placa que diz se vale · aheadMin/aheadChunk/aheadFast: limiar, teto e modo rápido do adiantamento ·
   sameState(a, b): duas cópias são o mesmo estado · heavy: a cópia do estado é cara · chunk: o maior trecho preciso, em segundos · chip(placa): a ficha dela · make(programa, opções): o emulador */
export const AVR = { clock: F, vcc: 5, high: 3, low: 1.5, ohms: { out: 25, in: 1e8, up: 35e3 }, amps: 0.04, steps: 1024, channel: (p) => (p[0] === "a" ? +p.slice(1) : -1), ahead: true, chip: (board) => globalThis.AvrChips.of(board), make: (hex, options) => new Uno(hex, options) };
const FARADS = 1e-11;  // do pino
const GAIN = 50;       // da tensão do pino na chave que encurta o passo
const RISE = 5e-8;     // duração de uma borda, ou um pouco mais: o ngspice junta cantos mais próximos que MERGE do passo máximo
const MERGE = 5e-5;
const GAP = 1e-8;      // instantes mais perto que isto são o mesmo
const CHUNK = 1e-2, FAST_CHUNK = 4e-3, MIN_CHUNK = 2e-4;
const AHEAD = 0.2;     // distância do canto que mantém viva a fonte de um pino parado (drive)
const LISTS = ["edges", "told", "mail", "serial", "sentAt", "reads"]; // o que o Uno anota enquanto roda, e commit() esvazia
const EDGES = 100;     // mudanças de pino num trecho
const STEADY = 4;      // leituras iguais até prever a próxima
const PWM_HZ = 2000;   // acima disto, sem ponta de prova no nó, o PWM vira tensão média no circuito (ver reconcilePwm)
/* Cada peça tem levels, set(pino, alto, instante), rest(pino): como fica solto, reset(), view(), a menor tensão em volts e, se ela
   muda sozinha com o tempo, tick(instante) */
const CHIPS = { lcd1602: Lcd1602, servo: Servo, hcsr04: Sonar, dht11: Dht11, keypad4x4: Keypad4x4, lcd_i2c: LcdI2c, oled: Ssd1306, touch_pad: TouchPad };
const LIT = 0.02;      // corrente da luz de fundo com brilho cheio
const TRACE_POINTS = 400; // mudanças de registrador desenhadas num quadro
const AHEAD_MIN = 2000; // ciclos: adiantar menos que isto não paga as cópias
const AHEAD_STREAK = 4; // previsões erradas seguidas até pausar o adiantamento
const AHEAD_PAUSE = 4, AHEAD_PAUSE_MAX = 32; // trechos pulados na pausa, dobrando a cada pausa seguida
const sameList = (a, b) => { const n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) if (!Object.is(a[i], b[i])) return false; return true; };
const num = (x) => Number(x.toPrecision(13));
const REST = { mode: "in", high: false };

export class ArduinoSync {
  // Os do LiveRunner
  constructor(sim, parse, renew) { this.ng = new globalThis.SpiceLiveCore.LiveRunner(sim, parse, renew); this.parallel = false; this.ahead = null; this.used = this.wasted = 0; this.aheadWhy = { blocked: 0, wrong: 0, flash: 0 }; this.aheadSkip = this.aheadStreak = 0; this.aheadPause = AHEAD_PAUSE; }
  // Com o ngspice em outra thread (RemoteRunner)
  static remote(runner) { const sync = Object.create(ArduinoSync.prototype); return Object.assign(sync, { family: AVR, ng: runner, parallel: true, ahead: null, used: 0, wasted: 0, aheadWhy: { blocked: 0, wrong: 0, flash: 0 }, aheadSkip: 0, aheadStreak: 0, aheadPause: AHEAD_PAUSE }); }
  // A família da placa; quem usa um ESP32 a troca antes de start()
  family = AVR;

  get time() { return this.ng.time; }
  volts(pin) { return this.ng.last?.get(`v(${this.nodes[pin]})`); }
  cycle(t) { return Math.ceil((t - this.zero) * this.family.clock - 1e-6); }
  when(c) { return this.zero + c / this.family.clock; }
  // Nível de um pino, em volts: verdadeiro, falso ou, num DAC, a própria tensão
  rail(high) { return typeof high === "number" ? high : high ? this.family.vcc : 0; }

  /* options: { maxStep, uic, save }, como no LiveRunner, mais arduino: { hex, pins, reset, aref, stuck, fast, eeprom }
     light: { d12: "nó" }: pinos ligados só a peças, que não vão ao ngspice
     parts: [{ id, kind: "lcd1602", pins: { rs: { pin: "d12" }, rw: { node: "0" }, d0: {} }, vdd, vss, v0, lamp: [nó, nó, ohms], set: { distance: 50 } }]
     board: "uno", "nano", "mega", "esp32" ou "esp32s3" · set: o que a pessoa ajusta na peça, também com setPart
     pins: { d13: "nó do circuito", a0: "outro" } · reset e aref: o nó de cada um, se estiver ligado · stuck: o RESET está no terra */
  start(netlist, options) {
    const circuit = { ...options, netlist };
    const { hex, pins, fast = false, eeprom, faithful = false, probed } = circuit.arduino;
    this.faithful = faithful; // true: todo PWM fiel; lista: só esses pinos
    // Pinos com ponta de prova ou medição que precisa da borda: nunca médios. Sem a lista, vale o que a tela
    // pediu guardar (save): quem guarda a curva do nó está olhando para ele
    this.probed = probed === undefined ? Object.keys(this.lower(pins)).filter((pin) => (circuit.save || []).includes(`v(${this.lower(pins)[pin]})`)) : probed;
    this.averaged = new Map(); // pino → { hz, duty, at, n, base } em PWM médio agora
    this.nodes = this.lower(pins);
    this.chip = this.family.chip(circuit.arduino.board);
    this.special(circuit.arduino);
    this.attach(circuit.arduino);
    this.held = this.stuck; // o RESET está em baixo: o programa não anda
    this.at = {};    // como cada pino está no circuito
    for (const p in this.nodes) this.at[p] = REST;
    this.gain = {};  // ganho de cada pino nas chaves que encurtam o passo; 0: desligadas
    // Pinos com as chaves de limiar na netlist (ver wire). Todos começam enxutos, sem elas: quem precisa ganha
    // as chaves antes de o trecho ser resolvido (prepareWatch) e não perde mais, para pinMode alternado não
    // recomeçar o ngspice sem parar. Recomeçar para tirar as chaves custaria mais que elas custam
    this.watched = new Set();
    this.skipped = new Map(); // pino → ciclo em que vira saída sem ganhar as chaves (só estava entrada porque o programa ainda não o tinha configurado)
    this.pending = new Map(); // pino → trechos esperando as chaves: entram no primeiro cruzamento dele, ou em lote depois de uma espera
    this.fast = fast;
    this.goal = null;
    this.circuit = circuit;
    this.ng.start(this.wire(circuit.netlist), { ...circuit, save: this.saves(circuit.save) });
    this.boot(hex, eeprom);
    this.peekWatch();
  }

  special({ reset, aref, stuck }) {
    this.stuck = !!stuck;
    this.resetNode = reset ? String(reset).toLowerCase() : null;
    this.arefNode = aref ? String(aref).toLowerCase() : null;
  }
  voltsOf(node) { return node === "0" ? 0 : this.ng.last?.get(`v(${node})`); }

  /* ---------- peças ---------- */
  attach({ light = {}, parts = [] }) {
    const old = new Map((this.parts || []).map((p) => [p.id, p])), low = (n) => (n == null ? null : String(n).toLowerCase());
    this.light = this.lower(light);
    this.parts = parts.map((p) => {
      const pins = Object.fromEntries(Object.entries(p.pins).map(([k, s]) => [k, s.pin ? { pin: s.pin.toLowerCase() } : s.node != null ? { node: low(s.node), from: low(s.from) } : {}]));
      const same = old.get(p.id);
      return { id: p.id, kind: p.kind, pins, vdd: low(p.vdd), vss: low(p.vss), v0: low(p.v0), lamp: p.lamp && [low(p.lamp[0]), low(p.lamp[1]), p.lamp[2]], chip: same?.kind === p.kind ? same.chip : new CHIPS[p.kind](), power: same ? same.power : !!CHIPS[p.kind].ready && p.vdd != null && p.vss != null, glow: same?.glow || 0 };
    });
    for (const [i, p] of this.parts.entries()) {
      Object.assign(p.chip, parts[i].set);
      p.chip.power = p.power;
      const out = p.chip.attach && (p.pins.echo || p.pins.data);
      if (out?.node && out.node !== "0") { p.extra = `s_${p.id.toLowerCase().replace(/\W/g, "_")}`; this.nodes[p.extra] = out.node; }
    }
    if (this.uno) this.plug(this.uno);
    this.heard = new Set([...Object.keys(this.light), ...this.parts.flatMap((p) => Object.values(p.pins).flatMap((s) => s.pin || []))]);
    this.partNodes = [...new Set(this.parts.flatMap((p) => [p.vdd, p.vss, p.v0, ...(p.lamp || []).slice(0, 2), ...Object.values(p.pins).map((s) => s.node)]))].filter((n) => n && n !== "0");
    this.said = {};      // pino → como está para as peças
    this.nodeHigh = {};  // o mesmo para os nós do circuito que chegam a elas
    this.post = [];      // bytes do I2C que elas ainda não receberam: { t, to, value }
    this.news = [];      // mudanças que elas ainda não receberam: { t, pin, mode, high }
    this.waves = [];     // { t, v: [tensão de cada um de light] }, para as curvas
    this.waveNow = this.waveFrom = null;
    this.shown = null;
    if (this.uno) { this.uno.heard = this.heard; this.uno.told.length = this.uno.mail.length = 0; }
    for (const p of this.heard) this.said[p] = this.uno?.pin(p) || REST;
    for (const p of this.parts) for (const [k, s] of Object.entries(p.pins)) p.chip.levels[k] = s.pin ? this.partLevel(this.said[s.pin], p, k) : s.node ? (this.voltsOf(s.node) ?? 0) > 1.4 : p.chip.rest(k);
    for (const p of this.parts) for (const s of Object.values(p.pins)) if (s.node) this.nodeHigh[s.node] = (this.voltsOf(s.node) ?? 0) > 1.4;
  }
  // Os sensores que vivem dentro do emulador
  plug(uno) {
    const list = this.parts.filter((p) => p.chip.attach);
    uno.gadgets = list.map((p) => p.chip);
    for (const p of list) { const { trig, echo, data } = p.pins; p.chip.attach(uno, (trig || data)?.pin || data?.from || null, p.extra || (echo || data)?.pin || null, p.pins); }
    uno.watch?.(); // o ESP32 precisa saber que pinos elas escutam
  }
  setPart(id, set) { const chip = this.parts.find((p) => p.id === id)?.chip; if (chip) { Object.assign(chip, set); this.uno?.bump?.(); chip.changed?.(); } }
  // Com o pino do Arduino solto (entrada), vale o que a peça faz
  partLevel(s, p, name) { return s.mode === "in" ? p.chip.rest(name) : s.high; }
  hear(t, e) { this.news.push({ t, pin: e.pin, mode: e.mode, high: e.high }); }

  // Entrega às peças o que mudou nos pinos e nos nós, na ordem. Devolve o que se vê em cada uma, se algo mudou
  play({ time, names, cols }) {
    this.news.sort((a, b) => a.t - b.t); // os fios do I2C são contados no fim de cada byte
    const events = [], light = Object.keys(this.light), colOf = new Map(names.map((n, i) => [n, cols[i]])), owner = (pin) => { for (const p of this.parts) for (const k in p.pins) if (p.pins[k].pin === pin) return [p, k]; };
    if (light.length) {
      const lightAt = new Map(light.map((pin, i) => [pin, i]));
      const volts = (pin) => this.rail(this.partLevel(this.said[pin], ...owner(pin)));
      this.waveNow ||= light.map(volts);
      this.waveFrom ||= this.waveNow;
      for (const e of this.news) { this.said[e.pin] = e; const k = lightAt.get(e.pin) ?? -1; if (k < 0) continue; const v = volts(e.pin); if (v !== this.waveNow[k]) { this.waveNow = this.waveNow.with(k, v); this.waves.push({ t: e.t, v: this.waveNow }); } }
    }
    for (const e of this.news.splice(0)) { this.said[e.pin] = e; for (const p of this.parts) for (const k in p.pins) if (p.pins[k].pin === e.pin) events.push({ t: e.t, p, k, high: this.partLevel(e, p, k) }); }
    for (const node in this.nodeHigh) {
      const col = colOf.get(`v(${node})`);
      if (col) for (let i = 0; i < col.length; i++) {
        const high = this.nodeHigh[node];
        if (high ? col[i] > 0.8 : col[i] < 2.2) continue;
        this.nodeHigh[node] = !high;
        for (const p of this.parts) for (const k in p.pins) if (p.pins[k].node === node) events.push({ t: time[i], p, k, high: !high });
      }
    }
    const first = (e) => (e.k === "e" && !e.high ? 0 : 1); // no mesmo instante, vale o que os pinos diziam antes de o E descer
    events.sort((a, b) => a.t - b.t || first(a) - first(b));
    const volts = (n) => (n == null ? undefined : this.voltsOf(n)), round = (x) => Math.round(x * 20) / 20;
    for (const p of this.parts) {
      const vdd = volts(p.vdd), vss = volts(p.vss), power = vdd !== undefined && vss !== undefined && vdd - vss > CHIPS[p.kind].volts;
      if (power !== p.power) { p.power = p.chip.power = power; p.chip.reset(); }
      p.drive = power && p.v0 ? round(vdd - volts(p.v0)) : 0;
      if (p.lamp && time.length) {
        const [a, b] = p.lamp.map((n) => colOf.get(`v(${n})`)), n = time.length, glow = (i) => Math.sqrt(Math.min(1, Math.max(0, (a[i] - b[i]) / p.lamp[2] / LIT)));
        let sum = 0;
        for (let i = 1; i < n; i++) sum += ((glow(i) + glow(i - 1)) / 2) * (time[i] - time[i - 1]);
        const now = time[n - 1] > time[0] ? sum / (time[n - 1] - time[0]) : glow(n - 1), slow = 1 - Math.exp(-Math.max(1e-6, time[n - 1] - time[0]) / 0.03); // o olho junta uns 30 ms
        p.glow += (now - p.glow) * slow;
      } else if (!p.lamp) p.glow = 0;
    }
    for (const { t, p, k, high } of events) if (p.power) p.chip.set(k, high, t); else p.chip.levels[k] = high;
    const powered = new Set(this.parts.filter((p) => p.power).map((p) => p.chip));
    for (const { t, to, value } of this.post.splice(0)) if (powered.has(to)) to.byte(value, t);
    for (const p of this.parts) p.chip.tick?.(this.time);
    const views = this.parts.flatMap((p) => { const view = p.chip.view(); return view ? [{ id: p.id, kind: p.kind, power: p.power, drive: p.drive, light: round(p.glow), ...view }] : []; }), key = JSON.stringify(views);
    if (key === this.shown) return undefined;
    this.shown = key;
    return views;
  }

  // Programa novo, ou o mesmo do começo; o circuito segue de onde está
  boot(hex = this.hex, eeprom = this.uno?.eeprom.memory) {
    const uno = this.family.make(hex, { chip: this.chip.id, wired: Object.keys(this.nodes), heard: this.heard, eeprom });
    if (this.uno) for (const pin of this.heard) this.hear(this.time, { pin, ...REST }); // reiniciar solta todos os pinos
    this.plug(uno);
    uno.traced = this.uno?.traced || [];
    if (this.uno?.marks) uno.track(true);
    uno.lines = this.lines || null;
    if (this.breaks?.length) uno.setBreaks(this.breaks);
    this.hex = hex; this.uno = uno;
    this.averaged?.clear(); // programa novo: nenhum pino nasce médio
    uno.averaged = new Set(); uno.avgVolts = {}; if (uno.avgStats) uno.avgStats = {};
    this.ahead = null;
    this.aheadSkip = this.aheadStreak = 0; this.aheadPause = AHEAD_PAUSE; // programa novo: a previsão recomeça do zero
    this.zero = this.time;  // instante do circuito no ciclo 0
    this.was = {};          // pino → como estava antes de uno.edges[0]
    for (const p of this.parts) if (p.extra) this.was[p.extra] = uno.pin(p.extra);
    this.done = 0;          // quantas de uno.edges o circuito já recebeu
    this.chunk = MIN_CHUNK;
    this.prior = [];        // canal → { code, times }: a última leitura e quantas vezes seguidas ela veio
  }

  // Circuito mudou com o Arduino rodando
  async update(circuit) {
    const before = this.nodes;
    this.ahead = null;
    this.circuit = { ...this.circuit, ...circuit };
    if (circuit.arduino?.pins) { this.nodes = this.lower(circuit.arduino.pins); this.special(circuit.arduino); this.attach(circuit.arduino); }
    if (circuit.arduino && ("faithful" in circuit.arduino || "probed" in circuit.arduino)) {
      if ("faithful" in circuit.arduino) this.faithful = circuit.arduino.faithful;
      if ("probed" in circuit.arduino) this.probed = circuit.arduino.probed;
      for (const pin of [...this.averaged.keys()]) if (!this.canAverage(pin)) this.exitAverage(pin);
    }
    if (!this.resetNode && this.held !== this.stuck) { this.commit(); this.held = this.stuck; this.boot(); } // o botão de RESET saiu do circuito, ou foi para o terra
    for (const p in this.nodes) if (!before[p]) { this.at[p] = REST; const s = this.uno.pin(p); this.was[p] = s; }
    for (const p in before) if (!this.nodes[p]) { delete this.at[p]; delete this.gain[p]; this.watched.delete(p); this.skipped.delete(p); this.pending.delete(p); this.exitAverage(p); if (p[0] !== "s") this.uno.setLevel(p, this.uno.pin(p).mode === "up"); }
    this.uno.wired = new Set(Object.keys(this.nodes));
    await this.restart({ maxStep: circuit.maxStep, save: this.saves(this.circuit.save), from: circuit.from });
  }

  // O ngspice recomeça de onde está, com os pinos como estão
  restart(change) { return this.ng.restart({ netlist: this.wire(this.circuit.netlist), ...change }); }

  // Registradores e variáveis que viram curvas: [{ name, addr, wide?, bit? }] ou [{ name, addr, size, kind }]
  watch(list) {
    this.commit();
    this.ahead = null;
    this.uno.trace.length = 0;
    this.uno.before = null;
    this.uno.traced = list;
    if (list.length) this.uno.record();
  }
  // A linha do código de cada instrução, do programa que está rodando
  setLines(lines) { this.lines = this.uno.lines = lines; this.uno.path = null; this.uno.watchLines(); }
  // Verdadeiro se é preciso rodar até a próxima linha (advance devolve stopped)
  line(kind) { return this.uno.stepLine(kind); }
  free() { this.uno.stop = this.uno.step = null; this.uno.watchLines(); }
  // Só as ligadas (ver Uno.setBreaks)
  setBreaks(list) { this.breaks = list; this.uno.setBreaks(list); }
  poke(addr, value, wide) { this.uno.poke(addr, value, wide); if (this.uno.traced.length) this.uno.record(); }

  // Bytes na SRAM ou na EEPROM, pela janela de Memória
  write(where, addr, bytes) {
    if (where === "eeprom") bytes.forEach((b, i) => { if (addr + i < this.chip.eeprom) this.uno.eeprom.memory[addr + i] = b; }), this.uno.flashPoked?.();
    else bytes.forEach((b, i) => { if (addr + i >= this.chip.ram[0] && addr + i < this.chip.ram[1]) this.poke(addr + i, b); });
  }

  // Tudo o que as janelas mostram, numa cópia. Com track(true), também a EEPROM e o que foi lido e escrito desde a última vez
  look() {
    const { uno } = this, { cpu } = uno;
    if (uno.windows) return { ...uno.windows(), time: this.time, held: this.held }; // o ESP32
    return { data: uno.peek(), pc: cpu.pc, op: cpu.progMem[cpu.pc], next: cpu.progMem[cpu.pc + 1], cycles: cpu.cycles, time: this.time, calls: uno.callReturn !== null, held: this.held, low: uno.low, ...this.touched() };
  }
  touched() {
    const { marks } = this.uno;
    if (!marks) return null;
    const got = { eeprom: this.uno.eeprom.memory.slice(), read: marks.read.slice(), written: marks.written.slice() };
    marks.read.fill(0); marks.written.fill(0);
    return got;
  }

  // Uma instrução, com o circuito junto
  async one() {
    this.single = true;
    try { return await this.advance(0); } finally { this.single = false; }
  }
  // Prepara o "pular função": verdadeiro se é preciso rodar até ela voltar (advance devolve stopped); senão, já andou uma instrução
  over() {
    const { uno } = this, back = uno.callReturn, { SP } = uno.cpu;
    if (back === null) return false;
    uno.stop = (u) => u.cpu.pc === back && u.cpu.SP >= SP;
    return true;
  }

  type(text) { this.uno.bump?.(); this.uno.typed.push(...new TextEncoder().encode(text)); }

  lower(pins) { return Object.fromEntries(Object.entries(pins).map(([p, node]) => [p.toLowerCase(), String(node).toLowerCase()])); }
  // As curvas pedidas pela tela mais os nós funcionais: pinos do chip (cruzamento, ADC, hot/over), peças, RESET e AREF.
  // Lista vazia pedida é lista vazia mesmo: sem ela, o motor guardaria tudo
  saves(save) { const out = new Set(Object.values(this.light).map((n) => `v(${n})`)); return save ? [...new Set([...save.filter((s) => !out.has(s)), ...[...Object.values(this.nodes), ...this.partNodes, this.resetNode, this.arefNode].filter(Boolean).map((n) => `v(${n})`)])] : []; }

  /* A netlist com a parte elétrica dos pinos, no estado em que estão. Todo pino tem fonte, resistor e capacitor.
     As chaves de limiar (fonte de ganho, fonte comportamental, resistor e duas chaves) só existem nos pinos de
     this.watched: elas só servem para o ngspice encurtar o passo perto dos limites de uma entrada digital no modo
     preciso, e mesmo desligadas custam em cada iteração. Saída, DAC, pino só analógico e modo rápido ficam
     enxutos, sem elas. Quem volta a precisar ganha as chaves de volta antes de o trecho ser resolvido (prepareWatch) */
  wire(netlist) {
    // A borda não engrossa junto com o teto adaptativo: acima de 2 ms de teto ela fica em 120 ns, senão um
    // PWM rápido perderia ciclo útil para a rampa artificial. Os "stop when" dos cantos seguram cada borda
    this.rise = Math.max(RISE, 1.2 * MERGE * Math.min(this.circuit.maxStep || 0, 2e-3));
    this.chain = {}; // pino → { list: cantos da fonte dele, wake: o próximo em que o ngspice relê a lista }
    const [title, ...rest] = String(netlist).split(/\r?\n/),
      lines = this.watched.size ? [this.family.high, this.family.low].map((v, i) => `.model PDPINO${i} SW(VT=${v * GAIN} VH=0 RON=1 ROFF=1e9)`) : [];
    for (const [p, node] of Object.entries(this.nodes)) {
      const { mode, high } = this.at[p], v = this.rail(high);
      this.chain[p] = { list: [this.time + AHEAD], wake: this.time };
      // Tempos do circuito, como os das fontes de quem usa: no recomeço, o motor os desloca junto (moveSource)
      lines.push(`Vpd_${p} pd_${p} 0 PWL(${num(this.time)} ${v} ${num(this.time + 1e-9)} ${v} ${num(this.time + AHEAD)} ${v})`, `Rpd_${p} pd_${p} ${node} ${this.family.ohms[mode]}`,
        `Cpd_${p} ${node} 0 ${FARADS}`); // sem ela, soltar um pino com corrente pode não convergir
      if (!this.watched.has(p)) continue;
      // Só para o ngspice encurtar o passo perto dos limites: ele faz isso para as chaves, até 0,05 V do controle.
      // Uma por limite: uma só, com histerese, não encurtaria se recomeçasse entre os dois
      lines.push(`Vpdg_${p} pdg_${p} 0 PWL(${num(this.time)} ${this.gain[p] || 0} ${num(this.time + 1e-9)} ${this.gain[p] || 0})`, `Bpd_${p} pdw_${p} 0 V=v(${node})*v(pdg_${p})`, `Rpdx_${p} 0 pdx_${p} 1e6`, `Spd0_${p} pdx_${p} 0 pdw_${p} 0 PDPINO0`, `Spd1_${p} pdx_${p} 0 pdw_${p} 0 PDPINO1`);
    }
    return [title, ...lines, ...rest].join("\n");
  }

  // Como cada pino começa o trecho, para o circuito: o que o Arduino já pôs e o circuito ainda não viu
  starts() {
    const { edges } = this.uno, T = this.time, now = {}, first = {};
    for (let k = edges.length - 1; k >= this.done; k--) first[edges[k].pin] = k;
    for (const p in this.nodes) {
      const want = first[p] === undefined ? this.uno.pin(p) : this.before(p, first[p]);
      if (want.mode !== this.at[p].mode || want.high !== this.at[p].high) now[p] = want;
    }
    for (let i = this.done; i < edges.length; i++) {
      const e = edges[i];
      if (!(e.pin in this.nodes)) continue;
      if (this.when(e.c) <= T + 2 * GAP) now[e.pin] = e; else break;
    }
    return now;
  }
  /* No começo, espia o setup: roda o emulador um pouco, vê quais pinos ficam entrada digital e volta.
     Esses já nascem com as chaves de limiar, sem recomeço no meio da simulação (que custa caro); os de
     saída nascem enxutos. O que mudar depois cai no prepareWatch */
  peekWatch() {
    const { uno } = this;
    if (this.fast || this.held || !Object.keys(this.nodes).length || uno.typed.length || uno.stop || uno.step || uno.breaks || uno.path || uno.marks) return;
    const now = uno.save(), kept = LISTS.map((k) => uno[k]), { guess, maxEdges, pincRead, counted } = uno;
    for (const k of LISTS) uno[k] = [];
    uno.guess = new Array(64).fill(0); // leitura analógica na espiada responde zero: só o modo dos pinos interessa
    uno.maxEdges = Infinity;
    try { uno.run(this.cycle(this.family.heavy ? 0.12 : 0.01)); } catch { /* espiada que falha não impede a simulação */ }
    for (const p in this.nodes) if (this.chip.pins[p] !== undefined && this.needsWatch(p, uno.pin(p))) this.watched.add(p);
    LISTS.forEach((k, i) => { uno[k] = kept[i]; });
    uno.load(now);
    Object.assign(uno, { guess, maxEdges, pincRead, counted });
    if (this.watched.size) this.restart(); // o ngspice ainda nem leu a netlist: sai de graça
  }
  // O pino precisa das chaves de limiar neste trecho? É a mesma conta do ganho em drive()
  needsWatch(p, s) { return !this.loose && s.mode !== "out" && s.mode !== "dac" && this.uno.digital(p); }
  /* Antes de o ngspice resolver o trecho: pino enxuto que é entrada digital precisa das chaves. O ngspice
     recomeça de onde está, com a netlist nova, e o trecho ainda não foi resolvido: nada se perde. No primeiro
     trecho o recomeço sai de graça, porque o ngspice ainda nem leu a netlist. Quem ganha as chaves não perde
     mais, para pinMode alternado não recomeçar o ngspice sem parar.
     Exceção: pino que só está entrada porque o programa ainda não o configurou e vira saída ou DAC logo no
     começo do trecho (o pinMode do setup) não ganha as chaves por esse instante: a parada no limite continua
     valendo, só falta o encurtamento do passo nesses poucos microssegundos. Se acontecer de novo, ganha */
  async prepareWatch() {
    const now = this.starts(), missing = [], soon = this.family.heavy ? 0.1 : Math.max(2 * (this.circuit.maxStep || 0), 1e-3); // no ESP, o setup vem depois do boot
    for (const p in this.nodes) {
      if (this.watched.has(p) || this.chip.pins[p] === undefined || !this.needsWatch(p, now[p] || this.at[p])) continue;
      let first = null, last = null;
      for (let i = this.done; i < this.uno.edges.length; i++) { const e = this.uno.edges[i]; if (e.pin !== p) continue; if (!first && (e.mode === "out" || e.mode === "dac")) first = e; last = e; }
      const endMode = last ? last.mode : this.uno.pin(p).mode;
      // A mesma transição aparece em vários subtrechos: a exceção vale para ela, uma vez só
      if (first && (endMode === "out" || endMode === "dac") && this.when(first.c) - this.time <= soon && (!this.skipped.has(p) || this.skipped.get(p) === first.c)) { this.skipped.set(p, first.c); continue; }
      missing.push(p);
    }
    if (!missing.length) return;
    // No começo o recomeço sai de graça. No meio, ele custa: o pino espera, enxuto, até cruzar um limite
    // (a parada no limite continua valendo; só falta o encurtamento do passo) ou juntar espera bastante
    // para entrar em lote com os outros. Pino que nunca cruza talvez nunca precise das chaves
    const ready = [];
    for (const p of missing) {
      const waited = (this.pending.get(p) || 0) + 1;
      if (this.time === 0 || waited > 50) { ready.push(p); this.pending.delete(p); } else this.pending.set(p, waited);
    }
    if (!ready.length) return;
    for (const p of ready) this.watched.add(p);
    await this.restart();
  }

  /* ---------- PWM médio ----------
     Acima de PWM_HZ, cada borda custa um punhado de pontos do ngspice e o trecho encolhe pelo teto de bordas:
     a 20 kHz a simulação anda a 0,04x. Sem ponta de prova no nó, o circuito recebe a tensão média
     (duty x Vcc) numa fonte só, e as bordas somem do ngspice; o emulador continua gerando as dele por dentro,
     então o programa percebe o pino como sempre. Com ponta de prova, medição no gráfico, peça escutando o fio,
     depuração ou a opção fiel ligada, nada disso acontece. A média é aproximação: vale para LED com resistor,
     motor e filtro com constante bem maior que o período; com indutor de roda livre ou capacitor pequeno, o
     ripple de verdade some da curva — é o preço, visível no selo da barra e desligável no botão PWM fiel.
     Só entra onde a média é a física certa: nó com capacitor de filtro (direto ou depois de um resistor, com
     constante maior que o período) ou com indutor, que integra a tensão. LED com resistor direto, aquecedor e
     outra carga sem filtro ficam fiéis: neles a média da tensão não dá a corrente nem a potência média (medido:
     LED a 62,5 kHz e 25% tem 0,50 V médios no fiel e 1,25 V com fonte média, brilho errado).
     Duty 0% e 100% nunca entram: já são nível parado, exatos. Trocar fiel/médio no meio não recomeça o
     ngspice: a fonte do pino só muda de valor no começo do trecho seguinte */
  canAverage(p) {
    const { uno } = this;
    return !this.held && !this.single && this.chip.pins[p] !== undefined && !this.heard.has(p)
      && this.faithful !== true && !(Array.isArray(this.faithful) && this.faithful.includes(p))
      && this.probed !== true && !(Array.isArray(this.probed) && this.probed.includes(p))
      && !uno.stop && !uno.step && !uno.breaks && !uno.path && !uno.marks;
  }
  // O nó do pino filtra o PWM? Capacitor para o terra (direto ou depois de resistor) com constante maior que
  // o período, ou indutor ligado nele. Sem isso, a tensão média não representa a carga e o pino fica fiel
  filtersPwm(p, hz) {
    const node = this.nodes[p], ground = (n) => n === "0" || n === "gnd";
    const value = (t) => { const m = /^([\d.]+)(meg|k|m|u|n|p)?/i.exec(t || ""); return m ? parseFloat(m[1]) * { meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12 }[(m[2] || "").toLowerCase()] || parseFloat(m[1]) : NaN; };
    const parts = String(this.circuit.netlist).split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((t) => /^[A-Za-z]/.test(t[0] || "") && t.length > 3);
    for (const t of parts) {
      const [a, b] = [t[1].toLowerCase(), t[2].toLowerCase()], kind = t[0][0].toUpperCase();
      if (kind === "L" && (a === node || b === node)) return true;
      if (kind === "C" && ((a === node && ground(b)) || (b === node && ground(a))) && this.family.ohms.out * value(t[3]) > 1 / hz) return true;
      if (kind === "R" && (a === node || b === node)) {
        const other = a === node ? b : a;
        for (const u of parts) if (u[0][0].toUpperCase() === "C" && ((u[1].toLowerCase() === other && ground(u[2].toLowerCase())) || (u[2].toLowerCase() === other && ground(u[1].toLowerCase()))) && value(t[3]) * value(u[3]) > 1 / hz) return true;
      }
    }
    return false;
  }
  enterAverage(p, hz, duty) {
    const { uno } = this;
    if (uno.avgStats) delete uno.avgStats[p]; // Arduino: a conta das bordas começa agora
    this.averaged.set(p, { hz, duty, at: uno.cpu?.cycles, n: 0, base: null }); // base: a primeira subida vista
    uno.averaged.add(p);
    uno.avgVolts[p] = duty * this.family.vcc;
    uno.bump?.();
    // As bordas já geradas para este trecho não vão ao circuito: a média vale desde o começo dele
    for (let i = uno.edges.length - 1; i >= this.done; i--) if (uno.edges[i].pin === p) uno.edges.splice(i, 1);
  }
  exitAverage(p) {
    if (!this.averaged.delete(p)) return;
    this.uno?.averaged.delete(p);
    if (this.uno) delete this.uno.avgVolts[p];
    this.uno?.bump?.();
  }
  setPwmFaithful(on) { this.faithful = !!on; if (on) for (const p of [...this.averaged.keys()]) this.exitAverage(p); }
  reconcilePwm() {
    const { uno } = this;
    if (!this.averaged) return;
    for (const [p, a] of [...this.averaged]) {
      if (!this.canAverage(p) || uno.pin(p).mode !== "out") { this.exitAverage(p); continue; }
      if (uno.pwmInfo) { // ESP32: frequência e duty exatos do LEDC
        const info = uno.pwmInfo(p);
        if (!info || info.hz <= PWM_HZ || info.duty <= 0 || info.duty >= 1) { this.exitAverage(p); continue; } // sem info: o LEDC saiu do pino
        a.hz = info.hz; a.duty = info.duty;
      } else if (!this.measurePwm(p, a)) { this.exitAverage(p); continue; }
      const volts = a.duty * this.family.vcc;
      if (uno.avgVolts[p] !== volts) { uno.avgVolts[p] = volts; uno.bump?.(); }
    }
    for (const p in this.nodes) {
      if (this.averaged.has(p) || !this.canAverage(p)) continue;
      const info = uno.pwmInfo?.(p);
      if (info) { if (info.hz > PWM_HZ && info.duty > 0 && info.duty < 1 && this.filtersPwm(p, info.hz)) this.enterAverage(p, info.hz, info.duty); continue; }
      // Arduino: bordas periódicas rápidas já geradas para este trecho
      const edges = uno.edges.slice(this.done).filter((e) => e.pin === p && e.mode === "out");
      if (edges.length < 24) continue;
      const rises = edges.filter((e) => e.high).map((e) => e.c);
      if (rises.length < 12) continue;
      const periods = rises.slice(1).map((c, i) => c - rises[i]), period = periods.reduce((x, y) => x + y, 0) / periods.length;
      const hz = this.family.clock / period;
      if (hz <= PWM_HZ || periods.some((x) => Math.abs(x - period) > period * 0.1)) continue;
      // Só períodos inteiros, da primeira subida à última: com meio período sobrando, 50% virava 51,6%
      const first = edges.findIndex((e) => e.high), last = edges.findLastIndex((e) => e.high);
      let highCycles = 0;
      for (let i = first; i < last; i++) if (edges[i].high) highCycles += edges[i + 1].c - edges[i].c;
      const duty = highCycles / (edges[last].c - edges[first].c);
      if (duty > 0.02 && duty < 0.98 && this.filtersPwm(p, hz)) this.enterAverage(p, hz, duty);
    }
  }

  /* Arduino em PWM médio: relê a frequência e o ciclo ativo pelas bordas que não foram ao circuito (uno.avgStats),
     sempre de uma subida a outra. Falso: parou de pulsar, ficou lento ou virou nível parado, e o pino volta ao fiel */
  measurePwm(p, a) {
    const { uno } = this, st = uno.avgStats[p], cycles = uno.cpu.cycles - a.at;
    if (cycles < 0) { a.at = uno.cpu.cycles; a.n = st?.n || 0; a.base = null; return true; } // o trecho foi refeito
    if (cycles <= 4 * (this.family.clock / a.hz)) return true;
    if ((st?.n || 0) - a.n < 2) return false;
    a.at = uno.cpu.cycles; a.n = st.n;
    if (a.base && st.rises > a.base.rises) {
      const span = st.lastRise - a.base.lastRise;
      a.hz = this.family.clock / (span / (st.rises - a.base.rises));
      a.duty = Math.min(1, Math.max(0, (st.highAtRise - a.base.highAtRise) / span));
      if (a.hz <= PWM_HZ || a.duty <= 0.001 || a.duty >= 0.999) return false;
    }
    if (st.rises && (!a.base || st.rises > a.base.rises)) a.base = { ...st };
    return true;
  }

  /* Avança dt segundos de circuito. Devolve { time, names, cols }, com os registradores acompanhados entre as curvas, e mais:
     rgb: a cor do LED RGB da placa, se ela tem um (0xRRGGBB) · serial: bytes enviados · at: instante de cada um · baud · hot: [pino, corrente] acima do que o chip aguenta · stopped: a função pulada voltou, ou uma
     parada valeu: aí hitBy diz qual e por quê
     over: [pino, tensão] acima do que ele aguenta · fault: o emulador parou, e por quê
     eeprom: o conteúdo dela, só quando mudou · held: o RESET segura o programa · clash: há tensão no AREF e o programa usa outra referência, o que queimaria o chip */
  async advance(dt) {
    const end = this.time + dt, parts = [];
    this.dt = dt;
    this.sent = []; this.sentAt = [];
    let stopped = false, hitBy = null;
    do {
      const got = await this.step(end);
      if (got) parts.push(got);
      const { uno } = this; // o RESET troca por outro
      if (this.goal === null && uno.hit) { stopped = true; hitBy = uno.hitBy; uno.hitBy = null; uno.hit = false; this.free(); }
    } while (!stopped && (this.goal !== null || (!this.single && (this.time < end - GAP || !parts.length))));
    this.commit();
    const saved = this.uno.eeprom.memory;
    let eeprom;
    if (!this.known || saved.some((b, i) => b !== this.known[i])) eeprom = this.known = saved.slice();
    const { uno } = this, aref = this.arefNode ? this.voltsOf(this.arefNode) : 0;
    const extra = { eeprom, rgb: uno.rgb, held: this.held, averaged: [...this.averaged].map(([pin, a]) => [pin, a.hz, a.duty]), clash: uno.reference === "inside" && aref > 0.3 && Math.abs(aref - uno.adc.referenceVoltage) > 0.2, serial: Uint8Array.from(this.sent), at: Float64Array.from(this.sentAt), baud: uno.baud, stopped, hitBy, hot: [], over: [], fault: uno.dead || null };
    for (const p in this.nodes) {
      if (p[0] === "s") continue; // a saída de um sensor
      const { mode, high } = this.at[p], amps = mode === "out" ? (this.rail(high) - this.volts(p)) / this.family.ohms.out : 0;
      if (Math.abs(amps) > this.family.amps) extra.hot.push([p, amps]);
      if (this.family.most && this.volts(p) > this.family.most) extra.over.push([p, this.volts(p)]);
    }
    if (!parts.length) return { parts: this.parts.length ? this.play({ time: [], names: [], cols: [] }) : undefined, time: new Float64Array(0), names: [], cols: [], ...extra };
    const names = parts[0].names;
    // Um pedaço só já é o resultado: juntar copiaria todas as curvas à toa
    let all = parts.length === 1 ? parts[0] : (() => {
      const size = parts.reduce((s, p) => s + p.time.length, 0), join = (pick) => { const out = new Float64Array(size); let k = 0; for (const p of parts) { out.set(pick(p), k); k += pick(p).length; } return out; };
      return { time: join((p) => p.time), names, cols: names.map((_, i) => join((p) => p.cols[i])) };
    })();
    if (this.parts.length) {
      extra.parts = this.play(all);
      const light = Object.values(this.light);
      if (light.length) { const [woven, last] = this.braid(all, light.map((n) => `v(${n})`), this.waves, this.waveFrom, true); all = woven; this.waveFrom = last; }
    }
    return { ...this.weave(all), ...extra };
  }

  // Põe os registradores acompanhados entre as curvas
  weave(got) {
    const { uno } = this, { traced } = uno;
    if (!traced.length) return got;
    const list = uno.trace.map((e) => ({ t: this.when(e.c), v: e.v, e })), [out, last] = this.braid(got, traced.map((t) => t.name), list, uno.before || uno.trace[0]?.v || traced.map((t) => uno.valueOf(t)));
    uno.trace = list.map((x) => x.e);
    uno.before = last;
    return out;
  }
  /* Curvas novas, com um degrau em cada mudança; as outras são interpoladas ali. list: [{ t, v: [valor de cada curva] }], de onde
     saem as que couberam no trecho. value: os valores no começo. Com mudanças demais, ficam algumas, espalhadas, ou, com `whole`, as primeiras, em sequência: num
     fio de dados, só assim os bits aparecem com a duração certa. Devolve [curvas, valores no fim] */
  braid(got, added, list, value, whole = false) {
    const { time, cols } = got, n = time.length, end = time[n - 1];
    let k = list.findIndex((e) => e.t > end);
    if (k < 0) k = list.length;
    const all = list.splice(0, k), every = Math.ceil(all.length / TRACE_POINTS);
    // Um contador muda sem parar: dele ficam algumas mudanças; as dos registradores calmos ficam todas
    const moves = added.map((_, j) => all.filter((e, i) => e.v[j] !== (i ? all[i - 1].v : value)[j])), calm = new Set(moves.filter((m) => m.length <= TRACE_POINTS).flat());
    const steps = all.filter((e, i) => (whole ? i < TRACE_POINTS : i % every === every - 1) || i === all.length - 1 || calm.has(e));
    const size = n + steps.length * 2, out = { time: new Float64Array(size), names: [...got.names, ...added], cols: [...cols, ...added].map(() => new Float64Array(size)) };
    let i = 0, s = 0, o = 0;
    const put = (t) => {
      const a = Math.max(0, i - 1), b = Math.min(i, n - 1), f = time[b] > time[a] ? Math.min(1, Math.max(0, (t - time[a]) / (time[b] - time[a]))) : 1;
      out.time[o] = t;
      cols.forEach((c, j) => { out.cols[j][o] = c[a] + (c[b] - c[a]) * f; });
      value.forEach((v, j) => { out.cols[cols.length + j][o] = v; });
      o++;
    };
    while (i < n || s < steps.length) {
      const at = s < steps.length ? Math.max(steps[s].t, time[0]) : Infinity;
      if (i < n && time[i] <= at) { put(time[i]); i++; } else { put(at); value = steps[s++].v; put(at); }
    }
    return [out, all.length ? all[all.length - 1].v : value];
  }

  // O que já aconteceu não será refeito: sai das listas
  commit() {
    const { uno } = this;
    this.log?.(uno, this);
    for (const e of uno.edges.splice(0, this.done)) this.was[e.pin] = e;
    this.done = 0;
    for (const b of uno.serial.splice(0)) this.sent?.push(b);
    for (const e of uno.told.splice(0)) this.hear(this.when(e.c), e);
    for (const m of uno.mail.splice(0)) this.post.push({ t: this.when(m.c), to: m.to, value: m.value });
    for (const c of uno.sentAt.splice(0)) this.sentAt?.push(this.when(c));
    uno.reads.length = 0;
    uno.typed.splice(0, uno.received);
    uno.received = 0;
  }

  // Canal → o código que a próxima leitura deve dar
  guesses(prior, steady = STEADY, list = prior.map((r) => (r?.times >= steady ? r.code : undefined))) {
    for (let ch = 0; ch < this.chip.adc; ch++) if (!this.nodes[`a${ch}`]) list[ch] = 0; // solto (no ESP32, adc é 0: o emulador cuida disso)
    return list;
  }

  /* Precisa da cópia do começo do trecho? Só se o trecho pode ter que voltar: cruzamento do RESET, de uma entrada
     que o programa escuta ou da banda de uma leitura analógica prevista. Com a cópia cara (heavy), ela só é pulada
     quando voltar é impossível: sem RESET e sem pino ligado ao circuito, não há cruzamento nem banda. Um pino
     ligado, mesmo de saída, pode virar entrada no meio do trecho (pinMode) e aí o cruzamento pede a volta; no
     modo rápido, mudar de modo também torna o trecho preciso. Por isso pino ligado sempre copia. */
  needsBack() {
    if (!this.family.heavy || this.single || this.resetNode) return true;
    return Object.keys(this.nodes).some((p) => p[0] !== "s" && this.uno.pins[p] !== undefined);
  }
  // Volta à cópia do começo do trecho. Sem cópia, voltar seria silenciosamente errado: melhor parar
  rewind() {
    if (!this.backValid) throw new Error("O trecho precisou voltar, mas não há cópia do começo dele.");
    this.uno.load(this.back);
  }

  async step(end) {
    const { uno, ng } = this;
    if (this.goal === null && this.held) { // só o circuito anda
      this.segmentStart = this.time;
      this.commit();
      this.goal = this.single ? this.time + 1 / this.family.clock : Math.max(this.time + 1 / this.family.clock, Math.min(this.time + CHUNK, end));
    } else if (this.goal === null) { // trecho novo: o Arduino vai na frente
      this.segmentStart = this.time;
      this.commit();
      uno.feed();
      let limit = this.cycle(Math.min(this.time + this.chunk, Math.max(end, this.time)));
      if (this.single) limit = uno.cpu.cycles + 1; // uma instrução; o circuito pode já estar ali
      else while (this.when(limit) <= this.time + 2 * GAP) limit++;
      this.reference();
      const steady = this.arefNode && uno.reference === "aref" ? Infinity : STEADY; // com referência de fora, ela também pode mudar
      uno.guess = this.fast ? Object.keys(this.nodes).filter((p) => this.family.channel(p) >= 0).reduce((g, p) => { const v = this.volts(p); if (v !== undefined) g[this.family.channel(p)] = uno.code(v); return g; }, [])
        : this.guesses(this.prior, steady);
      if (this.fast) this.guesses([], 0, uno.guess);
      uno.maxEdges = uno.edges.length + EDGES;
      this.backValid = this.needsBack();
      if (this.backValid) this.back = uno.save(this.back);
      if (!this.take(limit)) uno.run(limit);
      // Um pull-up que acaba de ser ligado leria baixo até o trecho seguinte: esse trecho é preciso também no modo rápido
      this.loose = this.fast && !uno.edges.slice(this.done).some((e, i, all) => e.mode !== (all.slice(0, i).findLast((x) => x.pin === e.pin) || this.at[e.pin] || e).mode);
      const { cycles } = uno.cpu, full = uno.edges.length >= uno.maxEdges || uno.hit || this.single;
      uno.maxEdges = Infinity;
      this.goal = this.when(uno.request && uno.request.at <= cycles ? uno.request.at : full ? cycles : limit);
      if (this.goal <= this.time + GAP) { this.finish(); return null; } // a amostragem caiu no passo que o circuito já deu
    }
    this.reconcilePwm(); // PWM rápido sem ponta de prova vira tensão média; o que deixou de ser, volta ao fiel
    await this.prepareWatch(); // pino enxuto que virou entrada digital ganha as chaves antes de o trecho ser resolvido
    const seen = (p) => uno.digital(p), { until, commands } = this.drive(this.goal), level = [], band = [], ref = uno.adc.referenceVoltage;
    for (const p in this.held ? {} : this.nodes) {
      if (p[0] === "s") continue; // a saída de um sensor
      if (this.at[p].mode !== "out" && this.at[p].mode !== "dac" && uno.pins[p] !== undefined) level.push([p, uno.level(p)]);
      const ch = this.family.channel(p), code = ch >= 0 && !this.fast ? uno.guess[ch] : undefined, { steps } = this.family;
      if (code !== undefined) band.push([p, code ? (code * ref) / steps : -Infinity, code < steps - 1 ? ((code + 1) * ref) / steps : Infinity]);
    }
    if (!this.loose) {
      const stop = (p, op, v) => { if (Number.isFinite(v)) commands.push(`stop when v(${this.nodes[p]}) ${op} ${num(v)}`); };
      for (const [p, high] of level) if (seen(p)) stop(p, high ? "<" : ">", high ? this.family.low : this.family.high);
      for (const [p, lo, hi] of band) { stop(p, "<", lo); stop(p, ">", hi); }
    }
    if (this.resetNode) commands.push(`stop when v(${this.resetNode}) ${this.held ? ">" : "<"} ${this.held ? this.family.high : this.family.low}`);
    const from = this.time, before = ng.last, going = ng.go(commands);
    if (this.parallel && this.canAhead() && !this.ahead) { going.catch(() => {}); this.lookAhead(end); }
    const got = await going, n = got.time.length;
    // Se o circuito parou antes, as bordas que viriam depois não aconteceram
    this.chained(got.time);
    for (const [p, was, list] of this.plan) this.at[p].high = list.reduce((high, [t, h]) => (t <= this.time ? h : high), was);
    const reached = this.time >= this.goal - GAP / 2, quiet = [], events = [], start = n > 1 ? got.time[n - 2] : from;
    // Instante em que o nó passou por `limit`, no último passo
    const crossedNode = (node, limit) => {
      const name = `v(${node})`, i = got.names.indexOf(name), b = got.cols[i][n - 1], a = n > 1 ? got.cols[i][n - 2] : before?.get(name) ?? b;
      return start + (this.time - start) * (a === b ? 0 : Math.min(1, Math.max(0, (limit - a) / (b - a))));
    }, crossed = (p, limit) => crossedNode(this.nodes[p], limit);
    const reset = this.resetNode && this.voltsOf(this.resetNode);
    const { high: HIGH, low: LOW } = this.family;
    if (this.resetNode && (this.held ? reset > HIGH : reset < LOW)) {
      const t = crossedNode(this.resetNode, this.held ? HIGH : LOW);
      if (!this.held) { // o que o programa fez até ali vale
        this.rewind();
        uno.stop = null;
        uno.run(this.cycle(t));
        this.done = Math.min(this.done, uno.edges.length);
        this.commit();
      }
      this.held = !this.held;
      this.goal = null;
      this.boot();
      if (!this.held) this.zero = t;
      if (ng.full) await this.restart();
      return got;
    }
    if (this.held) {
      if (reached) this.goal = null;
      if (ng.full) await this.restart();
      return got;
    }
    for (const [p, high] of level) if ((seen(p) || reached) && (high ? this.volts(p) < LOW : this.volts(p) > HIGH)) { if (seen(p)) events.push({ t: crossed(p, high ? LOW : HIGH), pin: p, high: !high }); else quiet.push([p, !high]); }
    for (const [p, lo, hi] of band) { const v = this.volts(p); if (v < lo || v > hi) events.push({ t: crossed(p, v < lo ? lo : hi), ch: this.family.channel(p) }); }
    if (this.loose) {
      if (reached) { for (const [p, high] of [...events.map((e) => [e.pin, e.high]), ...quiet]) uno.setLevel(p, high); this.finish(); }
    } else if (events.length) { // os `quiet` ficam para o próximo trecho
      this.rewind(); // uma parada na última instrução do trecho vale de novo ao refazê-lo
      for (const e of events.sort((a, b) => a.t - b.t)) {
        uno.run(this.cycle(e.t));
        if (e.pin) uno.setLevel(e.pin, e.high); else { this.prior[e.ch] = undefined; uno.guess[e.ch] = undefined; }
      }
      this.done = Math.min(this.done, uno.edges.length);
      this.chunk = Math.max(MIN_CHUNK, this.chunk / 2);
      this.goal = null;
    } else if (reached) { for (const [p, high] of quiet) uno.setLevel(p, high); this.finish(); }
    // Pino esperando as chaves cruzou um limite: elas entram agora, antes do próximo trecho
    const urgent = events.map((e) => e.pin).filter((p) => p && this.pending.has(p));
    if (urgent.length) { for (const p of urgent) { this.watched.add(p); this.pending.delete(p); } await this.restart(); }
    else if (ng.full) await this.restart();
    return got;
  }

  /* ---------- o trecho seguinte, enquanto o ngspice calcula este ---------- */
  // A família permite adiantar nesta placa? No ESP32, só com a cópia incremental (ahead é função da placa)
  canAhead() { const { ahead } = this.family; return typeof ahead === "function" ? !!this.uno && ahead(this.uno) : !!ahead; }
  // O que, em cada peça, muda o que o programa percebe e não está em Uno.save(). Sem `inner`, conta tudo
  mood() { return this.uno.gadgets.flatMap((g) => g.inner || Object.values(g).filter((v) => v === null || (typeof v !== "object" && typeof v !== "function"))); }

  /* Supõe que o circuito vai chegar ao fim do trecho sem mudar nenhuma entrada, e que uma leitura analógica vai dar o mesmo que a
     anterior. Deixa o Uno como estava. Duas guardas para não adiantar à toa: leitura analógica ainda mudando não é prevista
     (é o mesmo critério de STEADY da previsão do trecho; sem ele, um PWM filtrado perdia quase todo adiantamento), e depois
     de uma sequência de previsões erradas o adiantamento pausa por alguns trechos (ver take) */
  lookAhead(end) {
    const { uno } = this;
    if (this.goal === null || this.held || this.single || uno.typed.length || uno.stop || uno.step || uno.breaks || uno.path || uno.marks || this.arefNode || (this.fast && Object.keys(this.nodes).some((p) => this.family.channel(p) >= 0))) return;
    if (this.fast && this.family.aheadFast === false) return; // no ESP32, o modo rápido não especula
    if (!this.backValid) return; // sem a cópia do começo do trecho não há com o que validar a especulação
    // Trecho que acabou curto (bordas densas, cruzamento): o seguinte também tende a encurtar e a
    // especulação é descartada no take — no ESP32 ela custa caro, então nem tenta
    if (this.family.aheadMinSegment && this.goal - (this.segmentStart ?? this.goal) < this.family.aheadMinSegment) return;
    const waits = uno.request && uno.request.at <= uno.cpu.cycles, prior = waits ? this.prior[uno.request.ch] : null;
    if (waits && (!prior || prior.times < STEADY)) return;
    if (this.aheadSkip > 0) { this.aheadSkip--; return; }
    // O limite especulado é o limite previsto do trecho seguinte, exato: especular até um limite menor e
    // completar depois muda as fatias do run() do ESP32 e desloca a detecção de leitura/borda em dezenas de
    // ciclos (bordas e curvas deixam de ser iguais às do serial). finish() dobra o chunk se não há leitura
    // esperando; com leitura, o chunk fica. Além do fim deste pedido, o próximo quadro tem o mesmo dt: se o
    // pedido seguinte for mais curto, o adiantamento é descartado no take, sem mudar resultado nenhum
    const chunk = waits ? this.chunk : Math.min(this.fast ? FAST_CHUNK : this.family.aheadChunk || CHUNK, this.chunk * 2);
    const limit = this.cycle(Math.min(this.goal + chunk, end - this.goal > 2 * GAP ? end : end + this.dt));
    if (limit - uno.cpu.cycles < (this.family.aheadMin || AHEAD_MIN)) return; // trecho curto demais não paga as cópias
    // No ESP32 as três cópias são delta (só as páginas sujas desde a anterior): copiar o mapa inteiro três
    // vezes por trecho comia o ganho. A cadeia começa na cópia do ponto atual do emulador (incCurrent), não
    // na do começo do trecho: se o trecho foi aproveitado do adiantamento anterior, a memória saltou para o
    // fim dele sem marcar o bitmap, e delta sobre o começo do trecho guardaria o estado errado
    const save = (parent) => uno.saveDelta ? uno.saveDelta(parent) : uno.save();
    const now = save(uno.incCurrent || this.back), { guess, maxEdges, pincRead, counted } = uno, mood = this.mood();
    if (now.gen !== undefined && this.back.gen !== undefined && now.gen !== this.back.gen) return; // a Flash foi escrita neste trecho: a sombra dela é da cópia do começo, especular estragaria a volta
    if (waits) uno.answer(prior.code);
    const from = save(now);
    if (waits) uno.guess = this.guesses(this.prior.with(uno.request?.ch ?? now.request.ch, { code: prior.code, times: prior.times + 1 }));
    const supposed = [...uno.guess];
    const kept = LISTS.map((k) => uno[k]);
    for (const k of LISTS) uno[k] = []; // como vão estar
    uno.maxEdges = EDGES;
    uno.run(limit);
    const full = uno.edges.length >= EDGES, to = save(from);
    if (to.gen !== undefined && to.gen !== from.gen) { // a especulação escreveu na Flash: descarta, a volta restaura a sombra
      this.wasted++; this.aheadWhy.flash++;
      LISTS.forEach((k, i) => { uno[k] = kept[i]; });
      if (uno.loadDelta) uno.loadDelta(now); else uno.load(now);
      Object.assign(uno, { guess, maxEdges, pincRead, counted });
      return;
    }
    // Se a especulação parou antes do limite (bordas demais, leitura esperando), o trecho adiantado é até
    // onde ela chegou: aproveitar só exige que esse ponto caiba no trecho seguinte, e take completa o resto
    const reached = uno.cpu.cycles < limit ? uno.cpu.cycles : limit;
    this.ahead = { from, to, mood, guess: supposed, limit: reached, full, pincRead: uno.pincRead, counted: uno.counted, lists: LISTS.map((k) => uno[k]), trace: uno.trace.slice(now.trace ?? now.lengths.trace) };
    LISTS.forEach((k, i) => { uno[k] = kept[i]; });
    if (uno.loadDelta) uno.loadDelta(now); else uno.load(now);
    Object.assign(uno, { guess, maxEdges, pincRead, counted });
  }

  // Aproveita o que foi adiantado. Falso se não há nada, ou se algo não é como ele supôs. Perda por previsão errada
  // (leitura, peça ou estado diferentes do suposto) conta para a pausa adaptativa; perda porque o cruzamento encurtou
  // o trecho (limit) ou porque a pessoa mexeu no meio não conta: a próxima previsão não fica pior por isso
  take(limit) {
    const { uno, ahead } = this;
    this.ahead = null;
    if (!ahead) return false;
    const blocked = ahead.limit > limit || uno.typed.length || uno.stop || uno.step || uno.breaks || uno.path || uno.marks || this.single;
    const wrong = !blocked && (!sameList(ahead.guess, uno.guess) || !sameList(ahead.mood, this.mood()) || !(this.family.sameState || sameState)(ahead.from, this.back));
    if (blocked || wrong) {
      this.wasted++;
      this.aheadWhy[blocked ? "blocked" : "wrong"]++;
      // No ESP32 especular custa caro (emulador pesado, cópias delta de muitas páginas): perda por trecho
      // encurtado também pausa, senão periféricos especula e perde dezenas de vezes por simulação
      if ((wrong || this.family.aheadPauseOnWaste) && ++this.aheadStreak >= AHEAD_STREAK) {
        this.aheadSkip = this.aheadPause;
        this.aheadPause = Math.min(AHEAD_PAUSE_MAX, this.aheadPause * 2);
        this.aheadStreak = 0;
      }
      return false;
    }
    this.aheadStreak = 0; this.aheadPause = AHEAD_PAUSE;
    // Os tamanhos na cópia do fim eram os das listas da especulação, antes do commit das listas reais:
    // sem corrigir para real+especulado, o load truncava a serial e as bordas (no ESP32, em to.lengths)
    LISTS.forEach((k, i) => { for (const x of ahead.lists[i]) uno[k].push(x); ahead.to[k] = uno[k].length; if (ahead.to.lengths) ahead.to.lengths[k] = uno[k].length; });
    uno.trace.push(...ahead.trace); ahead.to.trace = uno.trace.length; if (ahead.to.lengths) ahead.to.lengths.trace = uno.trace.length;
    if (uno.loadDelta) uno.loadDelta(ahead.to); else uno.load(ahead.to);
    uno.pincRead = ahead.pincRead;
    uno.counted = ahead.counted;
    this.used++;
    if (!ahead.full) uno.run(limit);
    return true;
  }

  // A tensão do pino AREF, para quem usa analogReference(EXTERNAL). Solto, ele não tem tensão
  reference() { this.uno.adc.aref = this.arefNode ? Math.max(0, this.voltsOf(this.arefNode) ?? 0) : 0; }

  // O circuito chegou aonde o Arduino está
  finish() {
    const { uno } = this;
    this.goal = null;
    if (!uno.request || uno.request.at > uno.cpu.cycles) { this.chunk = Math.min(this.fast ? FAST_CHUNK : this.family.chunk || CHUNK, this.chunk * 2); return; }
    this.reference();
    const { ch } = uno.request, code = uno.code(this.volts(this.chip.pinOf?.(ch) ?? `a${ch}`) ?? 0), last = this.prior[ch];
    this.prior[ch] = { code, times: last?.code === code ? last.times + 1 : 1 };
    uno.answer(code);
  }

  /* Comandos que levam as saídas ao circuito, até `limit` ou até um pino mudar de modo (saída, entrada, pull-up): isso
     troca o resistor dele, e só pode ser feito com o circuito parado */
  drive(limit) {
    const { edges } = this.uno, T = this.time, t0 = this.ng.t0, commands = [], marks = [T + 3 * GAP], plan = this.plan = [], trusted = [], now = this.starts(), points = {};
    let until = limit, i = this.done;
    for (; i < edges.length; i++) {
      const e = edges[i], t = this.when(e.c);
      if (!(e.pin in this.nodes)) continue;
      if (t <= T + 2 * GAP) { now[e.pin] = e; continue; }
      if (t >= until) break;
      if (e.mode !== (now[e.pin] || this.at[e.pin]).mode) { until = t; break; }
      (points[e.pin] ||= []).push([t, e.high]);
    }
    this.done = i;
    for (const p in this.nodes) {
      const s = now[p] || this.at[p], list = [];
      if (s.mode !== this.at[p].mode) commands.push(`alter rpd_${p} = ${this.family.ohms[s.mode]}`);
      const gain = this.needsWatch(p, s) ? GAIN : 0;
      if (this.watched.has(p) && gain !== (this.gain[p] || 0)) { // em rampa: com um salto, a chave encurtaria o passo sem fim
        commands.push(`alter @vpdg_${p}[pwl] = [ 0 ${this.gain[p] || 0} ${num(T - t0 + 1e-9)} ${this.gain[p] || 0} ${num(T - t0 + this.rise)} ${gain} ]`);
        marks.push(T + this.rise);
        this.gain[p] = gain;
      }
      let { high } = this.at[p], end = T;
      const steps = [];
      for (const [t, h] of [...(s.high !== high ? [[T, s.high]] : []), ...(points[p] || [])]) {
        const a = Math.max(t, end + 1e-9);
        end = a + this.rise;
        list.push([a, this.rail(high)], [end, this.rail(h)]);
        steps.push([a, h]);
        high = h;
      }
      const c = this.chain[p];
      if (list.length || c.wake < until + 2 * this.rise) { // sempre com um canto adiante: num pino parado, longe; num que pulsa, no começo do próximo trecho
        list.push([list.length ? Math.max(until, end) + this.rise : until + AHEAD, this.rail(high)]);
        commands.push(`alter @vpd_${p}[pwl] = [ 0 ${this.rail(this.at[p].high)} ${list.map(([t, v]) => `${num(t - t0)} ${v}`).join(" ")} ]`);
        c.list = list.map(([t]) => t);
        for (const t of c.list) if (this.stops || t < c.wake + 0.9 * this.rise) marks.push(t); else trusted.push(t); // perto demais do canto em que ele relê, seria juntado
      }
      plan.push([p, this.at[p].high, steps]);
      this.at[p] = { mode: s.mode, high };
    }
    this.trusted = trusted.sort((a, b) => a - b);
    /* O ngspice só relê os cantos de uma PWL trocada no meio quando chega ao próximo que ele já conhecia (chain.wake); dali, encadeia
       os outros sozinho. Até lá, quem o faz acertar cada canto é um "stop when time =", mesmo que a outra condição nunca se
       cumpra. Essas condições são caras: todas são avaliadas em cada ponto */
    let last = -1;
    for (const m of marks.sort((a, b) => a - b)) if (m < until && m - last > 1e-9) { commands.push(`stop when time = ${num(m - t0)} when time < 0`); last = m; }
    commands.push(`stop when time = ${num(until - t0)}`, `stop when time > ${num(until - t0 + GAP / 2)}`); // o ">" é proteção: o "=" depende de arredondamento
    return { until, commands };
  }
  // O circuito andou: em que canto cada fonte relê a lista agora. E confere se ele passou mesmo pelos que deixamos por conta dele
  chained(time) {
    let i = 0;
    for (const a of this.trusted) {
      if (a > this.time - GAP) break;
      while (i < time.length && time[i] < a - GAP / 10) i++;
      if (!(Math.abs(time[i] - a) <= GAP / 10)) { this.stops = true; break; } // não passou: daqui em diante, uma parada em cada canto
    }
    for (const c of Object.values(this.chain)) while (c.wake <= this.time) c.wake = c.list.find((t) => t > c.wake + 1e-10) ?? Infinity;
  }
  before(pin, index) {
    for (let i = index - 1; i >= 0; i--) if (this.uno.edges[i].pin === pin) return this.uno.edges[i];
    return this.was[pin] || REST;
  }
}
