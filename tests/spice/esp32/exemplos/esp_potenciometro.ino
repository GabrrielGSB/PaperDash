// Le a tensao do potenciometro no D34, com 12 bits, e a mostra em milivolts
void setup() {
  Serial.begin(115200);
}

void loop() {
  int leitura = analogRead(34);
  int milivolts = analogReadMilliVolts(34);
  Serial.printf("Leitura: %d  Tensao: %d mV\n", leitura, milivolts);
  delay(250);
}
