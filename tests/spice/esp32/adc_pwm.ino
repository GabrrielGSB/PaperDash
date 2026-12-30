// Potenciômetro no D34, PWM no D25 e botão no D4 com pull-up. O botão muda o texto da Serial
void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT_PULLUP);
  analogWriteFrequency(25, 1000);
}
void loop() {
  int v = analogRead(34);
  analogWrite(25, v / 16);
  Serial.printf("%d %d\n", v, digitalRead(4));
  delay(20);
}
