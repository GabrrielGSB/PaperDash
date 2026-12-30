/* =========================================================================
   SPICE Studio — arduino/dht11.js  (módulo ES)
   O sensor de temperatura e umidade DHT11, na versão de 3 pinos, com pull-up na placa. Tudo passa por um fio: o Arduino o puxa
   para baixo por 18 ms e solta; o sensor responde com 40 bits, e a duração do nível alto diz se é 0 ou 1. Como o ultrassônico,
   ele vive no relógio do emulador (Uno.gadgets). Sem DOM.
========================================================================= */
// Em microssegundos; uno.us diz quantos ciclos do emulador cabem num
const CALL = 17000;          // por quanto tempo o Arduino precisa chamar (o manual pede 18 ms)
const WAIT = 30;             // da chamada até a resposta
const HELLO = 80, GAP = 50, ZERO = 26, ONE = 70; // em us
const AGAIN = 1e6;           // ele mede uma vez por segundo: antes disso, repete a medida anterior

export class Dht11 {
  static volts = 3;
  static ready = true;
  constructor() {
    this.levels = {};
    this.temperature = 25; // °C
    this.humidity = 60;    // %
    this.power = false;
    this.uno = null;
    this.state = this.idle();
    this.next = () => this.go();
  }
  // high: como o sensor deixa o fio; sem energia, nem o pull-up ele tem. step: -1 parado; bytes: o que está sendo enviado
  idle() { return { high: this.power ? true : undefined, low: -1, step: -1, bytes: null, last: null, at: -1e15 }; }

  get inner() { return [this.power, this.temperature, this.humidity]; } // o que o programa percebe (ArduinoSync.mood)
  // trig: o pino do Arduino que chama · out: onde a resposta aparece (o mesmo pino ou, com outras peças no fio, um a mais no circuito)
  attach(uno, trig, out) {
    if (uno === this.uno && trig === this.trig && out === this.out) return;
    this.uno?.cpu.clearClockEvent(this.next);
    Object.assign(this, { uno, trig, out });
    this.state = this.idle();
    this.show();
  }
  reset() {
    if (!this.uno) return;
    this.uno.cpu.clearClockEvent(this.next);
    Object.assign(this.state, this.idle());
    this.show();
  }
  pin() { const { high } = this.state; return high === undefined ? { mode: "in", high: false } : { mode: high ? "up" : "out", high }; }
  show() { if (this.out) this.uno.drive(this.out, this.pin()); }

  trigger(high, mode) {
    const { state, uno } = this, { cycles } = uno.cpu;
    if (mode === "out" && !high) { state.low = cycles; return; }
    const long = state.low >= 0 && cycles - state.low >= CALL * uno.us;
    state.low = -1;
    if (!long || state.step >= 0 || !this.power) return;
    if (!state.last || cycles - state.at >= AGAIN * uno.us) {
      const h = Math.round(this.humidity), t = Math.round(this.temperature);
      state.last = [h, 0, t, 0, (h + t) & 0xff];
      state.at = cycles;
    }
    state.bytes = state.last;
    state.step = 0;
    uno.cpu.addClockEvent(this.next, WAIT * uno.us, "externo");
  }
  // Passos: 0 baixo e 1 alto, a saudação; depois, para cada bit, um baixo e um alto; no fim, um baixo, e solta
  go() {
    const { state } = this, { step } = state, bit = (step >> 1) - 1;
    if (step === 83) { state.step = -1; state.high = true; this.show(); return; }
    state.high = step % 2 === 1;
    this.show();
    const us = bit < 0 ? HELLO : !state.high || bit === 40 ? GAP : (state.bytes[bit >> 3] >> (7 - (bit & 7))) & 1 ? ONE : ZERO;
    state.step++;
    this.uno.cpu.addClockEvent(this.next, us * this.uno.us, "externo");
  }

  listens(name) { return name === this.trig; }
  held(name) { return name === this.out ? this.state.high : undefined; }
  rest() { return !!this.state.high; }
  set() {}
  view() { return null; }
}
