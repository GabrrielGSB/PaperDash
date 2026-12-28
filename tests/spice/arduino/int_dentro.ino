// O próprio Arduino carrega o capacitor pelo pino 8 e é interrompido quando ele chega ao limite
volatile bool chegou = false;
ISR(INT0_vect) { PINB = _BV(4); chegou = true; }
void setup() { DDRB |= _BV(4) | _BV(0); EICRA = 3; EIFR = 1; EIMSK = 1; }
void loop() {
  chegou = false; PORTB |= _BV(0);
  while (!chegou);
  PORTB &= ~_BV(0); delay(8);
}
