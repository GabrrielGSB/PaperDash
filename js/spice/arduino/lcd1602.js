/* =========================================================================
   SPICE Studio — arduino/lcd1602.js  (módulo ES)
   O controlador do LCD 16×2 (HD44780), que recebe os comandos pelos pinos. Sem DOM. Quem o liga ao Arduino é o arduino-sync.js,
   e quem desenha os pontos é o lcd-view.js.
   Só recebe: com o RW em alto, nada é escrito, e o programa não consegue ler o LCD de volta.
========================================================================= */
const FAST = 37e-6, SLOW = 1.52e-3; // quanto dura cada instrução; o que chega antes de ela acabar se perde, como no chip
const LOGIC = ["rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7"];

export class Lcd1602 {
  static volts = 2.7; // a menor alimentação
  constructor() {
    this.levels = Object.fromEntries(LOGIC.map((n) => [n, this.rest(n)]));
    this.reset();
  }
  rest(name) { return name !== "e"; } // soltos, os pinos têm pull-up; o E, não

  // Como o chip fica ao receber energia
  reset() {
    this.ram = new Uint8Array(128).fill(0x20);
    this.cg = new Uint8Array(64); // os 8 desenhos do programa
    this.eight = true;   // recebe 8 bits de uma vez
    this.half = -1;      // primeira metade do byte, no modo de 4 bits
    this.two = false;    // duas linhas
    this.on = this.cursor = this.blink = false;
    this.ahead = true;   // o cursor anda para a direita
    this.follow = false; // a tela anda com o texto (autoscroll)
    this.at = 0;         // endereço
    this.inCg = false;   // o endereço é dos desenhos
    this.offset = 0;     // quanto a tela andou
    this.busy = 0;
  }

  // Um pino mudou no instante t
  set(name, high, t) {
    const fell = name === "e" && this.levels.e && !high;
    this.levels[name] = high;
    if (fell && !this.levels.rw) this.latch(t);
  }
  latch(t) {
    const L = this.levels, high = (L.d7 << 3) | (L.d6 << 2) | (L.d5 << 1) | L.d4;
    let byte;
    if (this.eight) byte = (high << 4) | (L.d3 << 3) | (L.d2 << 2) | (L.d1 << 1) | L.d0;
    else if (this.half < 0) { this.half = high; return; }
    else { byte = (this.half << 4) | high; this.half = -1; }
    if (t < this.busy) return;
    this.busy = t + FAST;
    if (L.rs) this.write(byte); else this.command(byte, t);
  }

  command(b, t) {
    if (b & 0x80) { this.at = b & 0x7f; this.inCg = false; }
    else if (b & 0x40) { this.at = b & 0x3f; this.inCg = true; }
    else if (b & 0x20) { this.eight = !!(b & 0x10); this.two = !!(b & 8); this.half = -1; }
    else if (b & 0x10) { if (b & 8) this.slide(b & 4 ? -1 : 1); else this.move(b & 4 ? 1 : -1); }
    else if (b & 8) { this.on = !!(b & 4); this.cursor = !!(b & 2); this.blink = !!(b & 1); }
    else if (b & 4) { this.ahead = !!(b & 2); this.follow = !!(b & 1); }
    else if (b) {
      if (b === 1) { this.ram.fill(0x20); this.ahead = true; }
      this.at = this.offset = 0;
      this.inCg = false;
      this.busy = t + SLOW;
    }
  }
  write(b) {
    if (this.inCg) this.cg[this.at] = b & 0x1f; else this.ram[this.at] = b;
    if (this.follow && !this.inCg) this.slide(this.ahead ? 1 : -1);
    this.move(this.ahead ? 1 : -1);
  }
  // Duas linhas de 40, nos endereços 0x00 e 0x40, ou uma de 80
  move(by) {
    if (this.inCg) { this.at = (this.at + by) & 0x3f; return; }
    const a = this.at + by;
    if (!this.two) this.at = (a + 80) % 80;
    else this.at = a === 0x28 ? 0x40 : a === 0x68 ? 0 : a === -1 ? 0x67 : a === 0x3f ? 0x27 : a & 0x7f;
  }
  slide(by) { const n = this.two ? 40 : 80; this.offset = (this.offset + by + n) % n; }

  address(row, col) { return this.two ? row * 0x40 + ((col + this.offset) % 40) : row ? -1 : (col + this.offset) % 80; }

  /* O que se vê: { cells: códigos das 32 posições, cg, at: posição do cursor ou -1, cursor, blink, blocks }.
     blocks: ligado e ainda sem configurar, ele mostra a primeira linha toda preenchida */
  view() {
    const cells = [];
    let at = -1;
    for (let i = 0; i < 32; i++) {
      const a = this.address(i >> 4, i & 15);
      cells.push(this.on && a >= 0 ? this.ram[a] : 0x20);
      if (a === this.at && !this.inCg) at = i;
    }
    return { cells, cg: Array.from(this.cg), at: this.on ? at : -1, cursor: this.cursor, blink: this.blink, blocks: !this.two && !this.on };
  }
}
