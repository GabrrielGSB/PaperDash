// Mesma tensão no A0 contra a referência de fora e, depois de 100 ms, contra a de 5 V
void setup() {
  Serial.begin(115200);
  analogReference(EXTERNAL);
  for (int i = 0; i < 8; i++) analogRead(A0);
  Serial.println(analogRead(A0));
  delay(100);
  Serial.println(analogRead(A0));
  analogReference(DEFAULT);
  for (int i = 0; i < 8; i++) analogRead(A0);
  Serial.println(analogRead(A0));
}
void loop() {}
