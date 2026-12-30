/* =========================================================================
   SPICE Studio — arduino/touch-pad.js  (módulo ES)
   Uma placa de metal ligada a um pino do ESP32 que sente o toque. O chip mede a capacitância do pino, e o dedo a aumenta: a leitura cai. Isso
   acontece dentro do emulador, que só precisa saber se há um dedo ali. Sem DOM.
========================================================================= */
export class TouchPad {
  static volts = Infinity; // não usa alimentação
  // down: como nas teclas do teclado, a lista do que está apertado
  constructor() { this.levels = {}; this.state = {}; this.down = []; this.uno = null; this.pad = null; }
  get inner() { return [this.down.length > 0]; } // o que o programa percebe (ArduinoSync.mood)
  attach(uno, trig, out, pins) {
    const pad = pins.t?.pin || null;
    if (this.uno === uno && this.pad && this.pad !== pad) uno.touch?.(this.pad, false);
    Object.assign(this, { uno, pad });
    this.changed();
  }
  changed() { if (this.pad) this.uno?.touch?.(this.pad, this.down.length > 0); }
  listens() { return false; }
  held() { return undefined; }
  trigger() {}
  rest() { return false; }
  set() {}
  reset() {}
  view() { return null; }
}
