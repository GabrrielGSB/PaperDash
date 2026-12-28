// PWM no pino 9, filtro RC, de volta no A0
void setup() {
  Serial.begin(115200);
  analogWrite(9, 64);
  delay(40);
  int v[200];
  for (int i = 0; i < 200; i++) v[i] = analogRead(A0);
  for (int i = 0; i < 200; i++) Serial.println(v[i]);
  Serial.println("fim");
}
void loop() {}
