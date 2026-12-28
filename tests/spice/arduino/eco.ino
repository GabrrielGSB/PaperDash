// Devolve o que chega pela Serial, com o valor somado de 1; o pino 7, solto, tem de ler alto com o pull-up
void setup() { Serial.begin(115200); pinMode(7, INPUT_PULLUP); Serial.println(digitalRead(7)); }
void loop() { if (Serial.available()) Serial.write(Serial.read() + 1); }
