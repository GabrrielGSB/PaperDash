// PWM de 62,5 kHz no pino 9
void setup() { pinMode(9, OUTPUT); TCCR1A = _BV(COM1A1) | _BV(WGM10); TCCR1B = _BV(WGM12) | _BV(CS10); OCR1A = 63; }
void loop() {}
