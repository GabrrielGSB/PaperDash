/* =========================================================================
   SPICE Studio — arduino/lcd-i2c.js  (módulo ES)
   O LCD 16×2 com a plaquinha de dois fios (PCF8574): cada byte que chega põe 8 fios do LCD altos ou baixos. O LCD em si é o de
   lcd1602.js. Sem DOM.
========================================================================= */
import { I2cPart } from "./i2c-bus.js";
import { Lcd1602 } from "./lcd1602.js";

export class LcdI2c extends I2cPart {
  static volts = 3.5;
  constructor() { super(); this.address = 0x27; this.lcd = new Lcd1602(); this.reset(); }
  reset() { this.lcd.reset(); this.out = 0xff; for (const n in this.lcd.levels) this.lcd.levels[n] = true; }
  // RS, RW, E, luz, D4 a D7, do bit 0 ao 7. Todos mudam juntos: o LCD pega o que havia antes de o E descer
  byte(v, t) {
    if (v < 0) return;
    const { lcd } = this, on = (bit) => !!(v & (1 << bit)), enable = () => lcd.set("e", on(2), t);
    if (!on(2)) enable();
    lcd.set("rs", on(0), t); lcd.set("rw", on(1), t);
    for (let i = 4; i < 8; i++) lcd.set(`d${i}`, on(i), t);
    if (on(2)) enable();
    this.out = v;
  }
  // O contraste é o do trimpot da placa, já regulado
  view() { return { ...this.lcd.view(), drive: this.power ? 4.4 : 0, light: this.power && this.out & 8 ? 1 : 0 }; }
}
