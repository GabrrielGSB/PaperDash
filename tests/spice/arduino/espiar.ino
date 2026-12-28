// Timer 1 em vários modos, lido em instantes irregulares, com o resultado na Serial
void setup() {
  Serial.begin(115200); pinMode(9, OUTPUT); pinMode(13, OUTPUT);
  const byte a[] = {0, 0, 0, 0x81, 0x82, 0x82}, b[] = {1, 2, 3, 0x02, 0x1A, 0x13}; // normal ÷1, ÷8, ÷64; fase 8 bits ÷8; rápido até ICR1 ÷8; fase até ICR1 ÷64
  unsigned long soma = 0;
  for (byte m = 0; m < 6; m++) {
    TCCR1A = 0; TCCR1B = 0; ICR1 = 1999; OCR1A = 77; TCNT1 = 0; TCCR1A = a[m]; TCCR1B = b[m];
    for (int i = 0; i < 300; i++) {
      soma = soma * 31 + TCNT1; PINB = _BV(5);
      for (volatile byte k = 0; k < (byte)(soma & 31); k++);
    }
    Serial.println(soma);
  }
  Serial.println(micros()); Serial.println("fim");
}
void loop() {}
