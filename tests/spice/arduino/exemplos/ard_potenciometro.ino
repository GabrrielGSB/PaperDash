// Mostra na Serial a tensão do cursor do potenciômetro, cinco vezes por segundo
void setup() {
  Serial.begin(9600);
}

void loop() {
  int leitura = analogRead(A0);
  Serial.print(leitura);
  Serial.print("  ");
  Serial.print(leitura * 5.0 / 1024);
  Serial.println(" V");
  delay(200);
}
