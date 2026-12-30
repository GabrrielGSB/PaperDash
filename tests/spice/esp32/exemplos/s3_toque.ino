// Toque na placa de metal com a simulacao rodando: o LED da placa S3 fica verde. No S3, o dedo faz a leitura subir
int solto;

void setup() {
  Serial.begin(115200);
  solto = touchRead(T7); // T7 e o GPIO 7
}

void loop() {
  int valor = touchRead(T7);
  bool tocado = valor > solto * 3 / 2;
  rgbLedWrite(RGB_BUILTIN, tocado ? 0 : 40, tocado ? 80 : 0, 0);
  Serial.println(valor);
  delay(100);
}
