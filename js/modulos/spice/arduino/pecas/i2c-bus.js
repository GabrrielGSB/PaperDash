/* =========================================================================
   SPICE Studio — arduino/i2c-bus.js  (módulo ES)
   O barramento I2C do Arduino (SDA no A4 e SCL no A5; no Mega, 20 e 21), no relógio do emulador. Cada byte leva os 9 bits dele, na velocidade que o
   programa escolheu. As peças que estão no barramento são os gadgets do Uno com onBus: { address, power, state: { open },
   receive(byte), send() → byte }. O que elas recebem vai para uno.mail, e só chega à tela quando o trecho está confirmado.
========================================================================= */
const DRAWN = 600; // mudanças dos dois fios guardadas para as curvas, num trecho; uma tela inteira tem mais de 20 mil

export class I2cBus {
  constructor(uno, twi) { this.uno = uno; this.twi = twi; ({ sda: this.sda, scl: this.scl } = uno.chip); }
  // Ciclos de um bit
  get bit() { return Math.round(16 + 2 * this.uno.cpu.data[0xb8] * this.twi.prescaler); }
  after(bits, done) { const from = this.uno.cpu.cycles, bit = this.bit; this.uno.cpu.addClockEvent(() => done(from, bit), Math.round(bits * bit), "externo"); }
  get all() { return this.uno.gadgets.filter((g) => g.onBus); }
  get open() { return this.all.filter((g) => g.state.open); }
  close() { for (const g of this.all) g.state.open = false; }

  start(repeated) {
    this.after(1, (c, bit) => {
      if (repeated) { this.line(this.sda, true, c); this.line(this.scl, true, c + bit / 4); }
      this.line(this.sda, false, c + bit / 2); this.line(this.scl, false, c + bit);
      this.close();
      this.twi.completeStart();
    });
  }
  stop() {
    this.after(1, (c, bit) => { this.line(this.sda, false, c); this.line(this.scl, true, c + bit / 2); this.line(this.sda, true, c + bit); this.close(); this.twi.completeStop(); });
  }
  connectToSlave(address, write) {
    this.after(9, (c, bit) => {
      for (const g of this.all) if (g.address === address && g.power) { g.state.open = true; if (write) this.post(g, -1); }
      const ack = this.open.length > 0;
      this.draw((address << 1) | (write ? 0 : 1), ack, c, bit);
      this.twi.completeConnect(ack);
    });
  }
  writeByte(value) {
    this.after(9, (c, bit) => {
      const to = this.open;
      for (const g of to) { g.receive(value); this.post(g, value); }
      this.draw(value, to.length > 0, c, bit);
      this.twi.completeWrite(to.length > 0);
    });
  }
  // Duas peças com o mesmo endereço respondem juntas: um 0 de qualquer uma ganha
  readByte(ack) {
    this.after(9, (c, bit) => { const value = this.open.reduce((v, g) => v & g.send(), 0xff); this.draw(value, ack, c, bit); this.twi.completeRead(value); });
  }
  post(g, value) { this.uno.mail.push({ c: this.uno.cpu.cycles, to: g, value }); } // value -1: começou uma escrita

  /* ---------- os fios, para as curvas ---------- */
  line(pin, high, c) { const { uno } = this; if (uno.heard.has(pin) && uno.told.length < DRAWN) uno.told.push({ c: Math.round(c), pin, mode: "out", high }); }
  draw(value, ack, c, bit) {
    if (this.uno.told.length > DRAWN - 30) return; // o byte inteiro, ou nada
    let last;
    for (let i = 0; i < 9; i++) {
      const high = i < 8 ? !!(value & (0x80 >> i)) : !ack, at = c + i * bit;
      if (high !== last) this.line(this.sda, last = high, at + bit * 0.1);
      this.line(this.scl, true, at + bit * 0.5); this.line(this.scl, false, at + bit);
    }
  }
}

// O que toda peça no barramento tem. Filhas: byte(valor, instante), com -1 no começo de uma escrita, view() e reset()
export class I2cPart {
  static ready = true;
  constructor() { this.levels = {}; this.power = false; this.address = 0; this.onBus = false; this.state = { open: false, last: 0xff }; }
  attach(uno, trig, out, pins) { this.fio = { sda: pins.sda?.pin, scl: pins.scl?.pin }; if (uno !== this.uno) this.state = { open: false, last: 0xff }; this.uno = uno; this.onBus = pins.sda?.pin === uno.chip.sda && pins.scl?.pin === uno.chip.scl; }
  get inner() { return [this.power, this.onBus, this.address]; } // o que o programa percebe (ArduinoSync.mood)
  receive(value) { this.state.last = value; }
  send() { return this.state.last; }
  listens() { return false; }
  held() { return undefined; }
  trigger() {}
  rest() { return this.power; } // o pull-up da placa
  set() {}
}
