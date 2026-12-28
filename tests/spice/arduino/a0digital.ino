// A0 usado como pino digital, copiado para o LED do pino 13; começa a ler só depois de 2 ms
void setup() { DDRB |= _BV(5); delay(2); }
void loop() { cli(); for (;;) if (PINC & 1) PORTB |= _BV(5); else PORTB &= ~_BV(5); }
