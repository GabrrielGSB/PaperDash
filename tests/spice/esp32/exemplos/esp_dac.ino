// Uma onda senoidal de verdade: o D25 tem um conversor de 8 bits, sem PWM nem filtro
void setup() {}

void loop() {
  static int i = 0;
  dacWrite(25, 128 + 110 * sin(2 * PI * i / 50));
  i = (i + 1) % 50;
  delay(1);
}
