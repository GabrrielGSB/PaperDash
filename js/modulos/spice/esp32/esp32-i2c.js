/* =========================================================================
   SPICE Studio — esp32/esp32-i2c.js  (módulo ES)
   Os dois barramentos I2C do ESP32, que podem usar quaisquer pinos. O emulador chama a cada começo, byte e fim, já no tempo certo; aqui se
   decide quem responde, e as peças são as mesmas do Arduino (arduino/pecas/i2c-bus.js). Sem DOM.
========================================================================= */
import { I2cBus } from "../arduino/pecas/i2c-bus.js";

const START_WRITE = 0, START_READ = 1, WRITE = 2, READ = 3; // o resto é o fim (host_i2c, em vendor/esp32)

export class EspI2c extends I2cBus {
  constructor(uno) { super(uno, null); this.from = 0; }
  // As peças ligadas aos pinos deste barramento agora
  route(bus) {
    const pads = this.uno.x.pd_i2c(bus), { names } = this.uno;
    this.sda = names[pads & 255]; this.scl = names[(pads >> 8) & 255];
  }
  get all() { return this.uno.gadgets.filter((g) => g.fio && this.sda && g.fio.sda === this.sda && g.fio.scl === this.scl); }
  // Ciclos de um bit, medidos de um byte para o outro
  call(bus, what, value, c) {
    const { uno } = this, before = uno.now;
    uno.now = Math.max(before, c);
    this.route(bus);
    const bit = this.from ? Math.min(2400, Math.max(240, (c - this.from) / 9)) : 2400, begin = c - 9 * bit;
    this.from = c;
    if (what === START_WRITE || what === START_READ) {
      this.close();
      for (const g of this.all) if (g.address === value && g.power) { g.state.open = true; if (what === START_WRITE) this.post(g, -1); }
      const ack = this.open.length > 0;
      this.line(this.sda, true, begin - bit); this.line(this.scl, true, begin - bit);
      this.line(this.sda, false, begin - bit / 2); this.line(this.scl, false, begin);
      this.draw((value << 1) | (what === START_READ ? 1 : 0), ack, begin, bit);
      return ack ? 1 : 0;
    }
    if (what === WRITE) {
      const to = this.open;
      for (const g of to) { g.receive(value); this.post(g, value); }
      this.draw(value, to.length > 0, begin, bit);
      return to.length ? 1 : 0;
    }
    if (what === READ) { const got = this.open.reduce((v, g) => v & g.send(), 0xff); this.draw(got, true, begin, bit); return got; }
    this.line(this.sda, false, c - bit); this.line(this.scl, true, c - bit / 2); this.line(this.sda, true, c);
    this.close();
    this.from = 0;
    return 0;
  }
  save() { return { from: this.from }; }
  load(s) { this.from = s.from; }
}
