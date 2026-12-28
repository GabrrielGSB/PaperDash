// Cada aperto do botão acende ou apaga o LED. O pull-up mantém o pino em 5 V enquanto ninguém aperta
const int BOTAO = 2, LED = 8;
bool aceso = false, antes = HIGH;
int apertos = 0;

void setup() {
  Serial.begin(9600);
  pinMode(BOTAO, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.println("Clique na chave do esquema");
}

void loop() {
  bool agora = digitalRead(BOTAO);
  if (antes == HIGH && agora == LOW) {
    aceso = !aceso;
    digitalWrite(LED, aceso);
    Serial.print("Aperto ");
    Serial.println(++apertos);
    delay(20); // espera o botão parar de repicar
  }
  antes = agora;
}
