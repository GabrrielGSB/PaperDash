// ESP32-S3: potenciômetro no 4, PWM no 5 e botão no 6 com pull-up. O botão muda o texto da Serial
void setup() {
  Serial.begin(115200);
  pinMode(6, INPUT_PULLUP);
  analogWriteFrequency(5, 1000);
}
void loop() {
  int v = analogRead(4);
  analogWrite(5, v / 16);
  Serial.printf("%d %d\n", v, digitalRead(6));
  delay(20);
}
