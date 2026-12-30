// Cada aperto do botao acende ou apaga o LED. O pull-up de dentro do chip mantem o pino em 3,3 V
const int BOTAO = 4, LED = 18;
bool aceso = false, antes = HIGH;

void setup() {
  pinMode(BOTAO, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  bool agora = digitalRead(BOTAO);
  if (antes == HIGH && agora == LOW) {
    aceso = !aceso;
    digitalWrite(LED, aceso);
  }
  antes = agora;
  delay(10);
}
