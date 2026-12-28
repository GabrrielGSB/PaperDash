// PWM que sobe e desce. O filtro RC transforma os pulsos em uma tensão, lida de volta no A0
const int SAIDA = 9;

void setup() {
  Serial.begin(115200);
}

void loop() {
  for (int k = 0; k < 512; k += 4) {
    int duty = k < 256 ? k : 511 - k;
    analogWrite(SAIDA, duty);
    delay(10);
    if (k % 64 == 0) {
      Serial.print("duty ");
      Serial.print(duty);
      Serial.print("  A0 ");
      Serial.println(analogRead(A0));
    }
  }
}
