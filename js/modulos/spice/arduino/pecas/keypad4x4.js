/* =========================================================================
   SPICE Studio — arduino/keypad4x4.js  (módulo ES)
   Teclado de membrana 4×4: 16 chaves, cada uma entre uma linha e uma coluna. O programa varre as colunas muitas vezes por
   segundo, então, ligado só ao Arduino, ele vive dentro do emulador (Uno.gadgets). Com outra peça num dos fios, quem o calcula
   é o ngspice, com 16 resistores (spice-netlist-gen.js), e este arquivo não entra. Sem DOM.
========================================================================= */
const WIRES = ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"];
/* Em segundos de circuito. Um clique rápido, ou com a simulação lenta, dura o bastante para o programa ver a tecla (SHORTEST), e a
   próxima espera ele ver que ela foi solta (GAP): a biblioteca Keypad ignora uma tecla que chega antes disso */
const SHORTEST = 0.08, GAP = 0.1, WAITING = 16; // WAITING: quantas teclas podem esperar a vez

export class Keypad4x4 {
  static volts = Infinity; // não usa alimentação
  constructor() {
    this.levels = {};
    this.state = {};
    this.down = [];          // teclas que a pessoa segura, de 0 a 15, linha por linha
    this.before = [];        // as de antes da última mudança
    this.queue = [];         // as que esperam a vez de fechar
    this.closed = new Map(); // teclas fechadas agora → instante em que fecharam
    this.opened = -GAP;      // quando a última foi solta
    this.now = 0;
    this.uno = null;
  }
  get inner() { return [...this.closed.keys()]; } // o que o programa percebe (ArduinoSync.mood)
  attach(uno, trig, out, pins) {
    this.uno = uno;
    this.wires = WIRES.map((w) => pins[w]?.pin || null);
    this.changed();
  }
  // As teclas que a pessoa segura mudaram
  changed() {
    for (const k of this.down) if (!this.before.includes(k) && this.queue.length < WAITING) this.queue.push(k);
    this.before = [...this.down];
    this.turn();
  }
  // Solta as que já duraram o bastante, e fecha as da fila, uma por vez; juntas, só se a pessoa ainda segura as anteriores
  turn() {
    const { closed, down, queue, now } = this;
    for (const [k, t] of closed) if (!down.includes(k) && now - t >= SHORTEST) { closed.delete(k); this.opened = now; }
    while (queue.length && [...closed.keys()].every((k) => down.includes(k)) && (closed.size || now - this.opened >= GAP)) { const k = queue.shift(); if (!closed.has(k)) closed.set(k, now); }
    this.settle();
  }
  tick(t) { this.now = t; if (this.queue.length || this.closed.size > this.down.length) this.turn(); }

  /* Nível de um fio: o de quem manda no grupo de fios ligados pelas teclas. Uma saída baixa ganha de uma alta, e uma saída, de
     um pull-up. Três teclas num retângulo ligam a quarta, como no teclado de verdade */
  held(name) {
    const from = this.wires.indexOf(name);
    if (from < 0) return undefined;
    const seen = new Set([from]);
    for (const w of seen) for (const k of this.closed.keys()) { const r = k >> 2, c = 4 + (k & 3); if (w === r) seen.add(c); else if (w === c) seen.add(r); }
    const pins = [...seen].filter((w) => this.wires[w]).map((w) => this.uno.pin(this.wires[w])), outs = pins.filter((p) => p.mode === "out");
    return outs.length ? outs.every((p) => p.high) : pins.some((p) => p.mode === "up");
  }
  listens(name) { return !!this.wires?.includes(name); }
  trigger(high, mode, name) { if (this.closed.size) this.settle(name); }
  // Passa os níveis às entradas; `but`: o pino que o próprio Uno já está acertando
  settle(but) {
    for (const name of this.wires || []) {
      if (!name || name === but || this.uno.pin(name).mode === "out") continue;
      const high = this.held(name);
      if (high !== this.uno.level(name)) this.uno.drive(name, { mode: "out", high });
    }
  }

  rest() { return false; }
  set() {}
  reset() {}
  view() { return null; }
}
