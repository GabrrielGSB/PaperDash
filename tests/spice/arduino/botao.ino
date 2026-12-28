// Botão lido sem parar, sem delay: conta os apertos e as voltas do loop
unsigned long voltas = 0; int apertos = 0; bool antes = false;
void setup() { Serial.begin(115200); pinMode(2, INPUT_PULLUP); pinMode(13, OUTPUT); }
void loop() {
  bool agora = digitalRead(2) == LOW;
  digitalWrite(13, agora);
  if (agora && !antes) apertos++;
  antes = agora; voltas++;
  if (millis() >= 200) { Serial.print(apertos); Serial.print(' '); Serial.println(voltas); Serial.println("fim"); for (;;); }
}
