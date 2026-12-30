// Toque na placa de metal com a simulacao rodando: o LED acende enquanto o dedo esta nela
void setup() {
  Serial.begin(115200);
  pinMode(18, OUTPUT);
}

void loop() {
  int valor = touchRead(T7); // T7 e o D27: com o dedo, a leitura cai
  digitalWrite(18, valor < 600);
  Serial.println(valor);
  delay(100);
}
