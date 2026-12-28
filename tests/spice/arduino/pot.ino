// analogRead sem parar, com o valor controlando um LED
long leituras = 0;
void setup() { Serial.begin(115200); pinMode(9, OUTPUT); }
void loop() { int v = analogRead(A0); analogWrite(9, v / 4); leituras++; if (millis() >= 200) { Serial.println(v); Serial.println(leituras); Serial.println("fim"); for (;;); } }
