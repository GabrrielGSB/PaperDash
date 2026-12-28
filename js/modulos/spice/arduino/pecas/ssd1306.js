/* =========================================================================
   SPICE Studio — arduino/ssd1306.js  (módulo ES)
   A tela OLED de 128×64 pontos com o controlador SSD1306, por I2C. A memória tem 8 páginas de 128 bytes; cada byte são 8 pontos,
   de cima para baixo. Sem DOM. Quem desenha é o oled-view.js.
========================================================================= */
import { I2cPart } from "./i2c-bus.js";

const FRAME = 1 / 100;                               // s: a tela é varrida umas 100 vezes por segundo
const PACE = [5, 64, 128, 256, 3, 4, 25, 2];         // quadros entre um passo e outro da rolagem
// Quantos bytes vêm depois de cada comando
const MORE = { 0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0x81: 1, 0x8d: 1, 0xa3: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1 };

export class Ssd1306 extends I2cPart {
  static volts = 2.7;
  constructor() { super(); this.address = 0x3c; this.reset(); }
  reset() {
    this.ram = new Uint8Array(1024);
    Object.assign(this, { on: false, pump: false, inverse: false, full: false, contrast: 0x7f, remap: false, flip: false, first: 0, offset: 0, rows: 64 });
    Object.assign(this, { mode: 2, col: 0, page: 0, cols: [0, 127], pages: [0, 7] });
    this.scroll = null; this.area = [0, 64]; this.next = 0; this.shift = 0;
    this.control = -1; // o próximo byte é de controle
    this.command = [];
  }
  get inner() { return [...super.inner, this.on]; }
  send() { return this.on ? 0x00 : 0x40; }

  byte(v) {
    if (v < 0) { this.control = -1; return; }
    if (this.control < 0) { this.control = v & 0xc0; return; } // bit 7: vale só para um byte; bit 6: é desenho, e não comando
    const { control } = this;
    if (control & 0x40) this.draw(v); else this.order(v);
    if (control & 0x80) this.control = -1;
  }

  draw(v) {
    this.ram[this.page * 128 + this.col] = v;
    if (this.mode === 2) { this.col = (this.col + 1) & 127; return; } // só na página
    const [c0, c1] = this.cols, [p0, p1] = this.pages, col = () => { if (this.col === c1) { this.col = c0; return true; } this.col = (this.col + 1) & 127; return false; }, page = () => { if (this.page === p1) { this.page = p0; return true; } this.page = (this.page + 1) & 7; return false; };
    if (this.mode === 1) { if (page()) col(); } else if (col()) page();
  }

  order(v) {
    this.command.push(v);
    const [c, ...a] = this.command;
    if (a.length < (MORE[c] || 0)) return;
    this.command = [];
    if (c < 0x10) { if (this.mode === 2) this.col = (this.col & 0x70) | c; }
    else if (c < 0x20) { if (this.mode === 2) this.col = (this.col & 0x0f) | ((c & 7) << 4); }
    else if (c === 0x20) this.mode = a[0] & 3;
    else if (c === 0x21) { this.cols = [a[0] & 127, a[1] & 127]; this.col = this.cols[0]; }
    else if (c === 0x22) { this.pages = [a[0] & 7, a[1] & 7]; this.page = this.pages[0]; }
    else if (c === 0x26 || c === 0x27) this.plan = { left: c === 0x27, from: a[1] & 7, to: a[3] & 7, every: PACE[a[2] & 7], up: 0 };
    else if (c === 0x29 || c === 0x2a) this.plan = { left: c === 0x2a, from: a[1] & 7, to: a[3] & 7, every: PACE[a[2] & 7], up: a[4] & 63 };
    else if (c === 0x2e) { this.scroll = null; this.shift = 0; }
    else if (c === 0x2f) { this.scroll = this.plan || null; this.next = 0; }
    else if (c >= 0x40 && c < 0x80) this.first = c & 63;
    else if (c === 0x81) this.contrast = a[0];
    else if (c === 0x8d) this.pump = !!(a[0] & 4);
    else if (c === 0xa0 || c === 0xa1) this.remap = c === 0xa1;
    else if (c === 0xa3) this.area = [a[0] & 63, a[1] & 127];
    else if (c === 0xa4 || c === 0xa5) this.full = c === 0xa5;
    else if (c === 0xa6 || c === 0xa7) this.inverse = c === 0xa7;
    else if (c === 0xa8) this.rows = (a[0] & 63) + 1;
    else if (c === 0xae || c === 0xaf) this.on = c === 0xaf;
    else if (c >= 0xb0 && c < 0xb8) { if (this.mode === 2) this.page = c & 7; }
    else if (c === 0xc0 || c === 0xc8) this.flip = c === 0xc8;
    else if (c === 0xd3) this.offset = a[0] & 63;
  }

  // A rolagem anda sozinha, mudando a memória
  tick(t) {
    const s = this.scroll;
    if (!s) return;
    this.next ||= t + s.every * FRAME;
    for (let n = 0; t >= this.next && n < 128; n++, this.next += s.every * FRAME) {
      for (let p = s.from; p <= s.to; p++) { const row = this.ram.subarray(p * 128, p * 128 + 128); if (s.left) { const x = row[0]; row.copyWithin(0, 1); row[127] = x; } else { const x = row[127]; row.copyWithin(1, 0, 127); row[0] = x; } }
      if (s.up) this.shift = (this.shift + s.up) % Math.max(1, this.area[1]);
    }
  }

  /* O que se vê: { dots: 128×8 bytes em texto, uma página por vez, como aparecem na tela; glow: brilho de 0 a 1 }.
     Do jeito que a placa é montada, a imagem fica em pé com os comandos A1 e C8, que as bibliotecas mandam */
  view() {
    const lit = this.power && this.on && this.pump, out = new Uint8Array(1024);
    if (lit) for (let y = 0; y < this.rows; y++) {
      const [top, height] = this.area, moved = this.shift && y >= top && y < top + height ? top + ((y - top + this.shift) % height) : y;
      const line = (moved + this.first + this.offset) & 63, at = this.flip ? y : 63 - y, page = (line >> 3) * 128, bit = line & 7;
      for (let x = 0; x < 128; x++) if (this.full || !!((this.ram[page + x] >> bit) & 1) !== this.inverse) out[(at >> 3) * 128 + (this.remap ? x : 127 - x)] |= 1 << (at & 7);
    }
    return { dots: String.fromCharCode(...out), glow: lit ? 0.4 + (0.6 * this.contrast) / 255 : 0 };
  }
}
