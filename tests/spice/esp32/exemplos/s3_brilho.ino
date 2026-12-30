// O potenciometro no GPIO 4 muda o brilho do LED no GPIO 5
void setup() {
  Serial.begin(115200);
}

void loop() {
  int leitura = analogRead(4); // 0 a 4095
  analogWrite(5, leitura / 16);
  Serial.printf("Leitura: %d  Tensao: %d mV\n", leitura, (int)analogReadMilliVolts(4));
  delay(100);
}
