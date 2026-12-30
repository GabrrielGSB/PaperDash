// O brilho vai e volta: PWM no D25, com um filtro que o transforma em tensao
void setup() {
  ledcAttach(25, 1000, 8); // 1 kHz, 8 bits
}

void loop() {
  for (int d = 0; d < 256; d += 5) { ledcWrite(25, d); delay(10); }
  for (int d = 255; d > 0; d -= 5) { ledcWrite(25, d); delay(10); }
}
