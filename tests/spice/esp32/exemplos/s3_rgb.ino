// O LED RGB da placa S3 passeia pelas cores. Ele fica no GPIO 48 e recebe os tres valores num fio so
void setup() {
}

void loop() {
  for (int matiz = 0; matiz < 768; matiz += 4) {
    int sobe = matiz % 256, desce = 255 - sobe;
    if (matiz < 256) rgbLedWrite(RGB_BUILTIN, desce, sobe, 0);
    else if (matiz < 512) rgbLedWrite(RGB_BUILTIN, 0, desce, sobe);
    else rgbLedWrite(RGB_BUILTIN, sobe, 0, desce);
    delay(20);
  }
}
