// Oito LEDs em sequencia nos pinos 22 a 29. O A15 diz a velocidade
const int PRIMEIRO = 22;
const int VELOCIDADE = A15;

void setup() {
  Serial.begin(9600);
  for (int i = 0; i < 8; i++) pinMode(PRIMEIRO + i, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) {
    int espera = map(analogRead(VELOCIDADE), 0, 1023, 40, 400); // ms
    digitalWrite(PRIMEIRO + i, HIGH);
    delay(espera);
    digitalWrite(PRIMEIRO + i, LOW);
    if (i == 0) { Serial.print("espera "); Serial.println(espera); }
  }
}
