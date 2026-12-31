/* =========================================================================
   SPICE Studio — arduino/hc-sr04.js  (módulo ES)
   O sensor ultrassônico HC-SR04: um pulso de 10 us no TRIG, e o ECHO fica alto pelo tempo que o som leva até o obstáculo e de
   volta. O programa mede esse tempo em microssegundos, então o sensor vive dentro do emulador (Uno.gadgets), no relógio dele, e
   volta no tempo junto com ele. Sem DOM.
========================================================================= */
// Em microssegundos; uno.us diz quantos ciclos do emulador cabem num
const SHORTEST = 9;            // o menor pulso no TRIG que vale (o manual pede 10 us)
const WAIT = 460;              // do fim do TRIG até o ECHO subir: ele está mandando o som
const NOTHING = 38000;         // ninguém respondeu
const SOUND = 34300;           // cm por segundo, a 20 °C
const NEAR = 2, FAR = 400;     // alcance, em cm

export class Sonar {
  static volts = 4;     // a menor alimentação
  static ready = true;  // vale desde o primeiro instante: o programa pode medir antes de o circuito dizer a tensão
  constructor() {
    this.levels = {};
    this.distance = 50;  // cm
    this.clear = false;  // nada na frente
    this.power = false;
    this.uno = null;
    this.state = { rose: -1, busy: false, high: false }; // vai nas cópias do Uno
    this.begin = () => { this.echo(true); this.uno.cpu.addClockEvent(this.end, this.width, "externo"); };
    this.end = () => { this.echo(false); this.state.busy = false; };
  }
  get inner() { return [this.power, this.distance, this.clear]; } // o que o programa percebe (ArduinoSync.mood)
  get width() { return this.clear || this.distance > FAR ? NOTHING * this.uno.us : Math.round((2 * Math.max(NEAR, this.distance) / SOUND) * 1e6 * this.uno.us); }

  // trig: pino do Arduino, ou null · out: onde o ECHO aparece, um pino do Arduino ou, com outras peças no fio, um pino a mais do circuito
  attach(uno, trig, out) {
    if (uno === this.uno && trig === this.trig && out === this.out) return;
    if (uno === this.uno) this.reset(); else this.state = { rose: -1, busy: false, high: false };
    Object.assign(this, { uno, trig, out });
  }
  reset() {
    if (!this.uno) return;
    this.uno.cpu.clearClockEvent(this.begin); this.uno.cpu.clearClockEvent(this.end);
    if (this.state.high) this.echo(false);
    Object.assign(this.state, { rose: -1, busy: false });
  }
  trigger(high) {
    const { state, uno } = this, { cycles } = uno.cpu;
    if (high) { state.rose = cycles; return; }
    const long = state.rose >= 0 && cycles - state.rose >= SHORTEST * uno.us;
    state.rose = -1;
    if (!long || state.busy || !this.power) return; // ele só escuta depois de terminar a medida anterior
    state.busy = true;
    uno.cpu.addClockEvent(this.begin, WAIT * uno.us, "externo");
  }
  pin() { return { mode: "out", high: this.state.high }; }
  echo(high) { this.state.high = high; if (this.out) this.uno.drive(this.out, this.pin()); }

  // O arduino-sync.js trata todas as peças do mesmo jeito; aqui não há o que fazer
  listens(name) { return name === this.trig; }
  held(name) { return name === this.out ? this.state.high : undefined; }
  rest() { return false; }
  set() {}
  view() { return null; }
}
