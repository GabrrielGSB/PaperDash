/* =========================================================================
   SPICE Studio — arduino/servo.js  (módulo ES)
   Um servo comum de 180° (SG90): a largura do pulso diz o ângulo, e o motor vai até ele no tempo que precisa. Sem DOM. Quem o
   liga ao Arduino é o arduino-sync.js, e quem o desenha é o servo-view.js.
========================================================================= */
const FROM = 544e-6, TO = 2400e-6;    // pulsos de 0° e de 180°, os mesmos da biblioteca Servo
const SHORT = 400e-6, LONG = 2700e-6; // fora disso não é um comando de servo
const SPEED = 500;                    // graus por segundo: 60° em 0,12 s
const ALIVE = 0.1;                    // sem pulsos por este tempo, o motor para onde está

export class Servo {
  static volts = 3.5; // com menos que isso, o motor não anda
  constructor() {
    this.levels = { sig: false };
    this.angle = 90;
    this.now = 0;
    this.reset();
  }
  reset() { this.target = null; this.rose = null; this.last = -Infinity; this.pulse = 0; }
  rest() { return false; } // solto, o sinal fica baixo

  // O motor anda até o instante t
  tick(t) {
    const until = Math.min(t, this.last + ALIVE), time = until - this.now;
    if (this.target !== null && time > 0) {
      const way = this.target - this.angle, most = SPEED * time;
      this.angle += Math.abs(way) <= most ? way : Math.sign(way) * most;
    }
    this.now = Math.max(this.now, t);
    if (t > this.last + ALIVE) { this.target = null; this.pulse = 0; }
  }
  set(name, high, t) {
    const was = this.levels[name];
    this.levels[name] = high;
    if (high === was) return;
    if (high) { this.rose = t; return; }
    const width = this.rose === null ? 0 : t - this.rose;
    this.rose = null;
    if (width < SHORT || width > LONG) return;
    this.tick(t);
    this.last = t;
    this.pulse = width;
    this.target = Math.min(180, Math.max(0, ((width - FROM) / (TO - FROM)) * 180));
  }

  // pulse: largura do último pulso em us, ou 0 sem sinal
  view() { return { angle: Math.round(this.angle * 2) / 2, pulse: Math.round(this.pulse * 1e6) }; }
}
