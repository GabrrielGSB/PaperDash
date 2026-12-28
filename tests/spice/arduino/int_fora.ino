// Interrupção por um sinal que não depende do Arduino; a resposta sai no pino 12
ISR(INT0_vect) { PINB = _BV(4); }
void setup() { DDRB |= _BV(4); EICRA = 3; EIFR = 1; EIMSK = 1; }
void loop() {}
