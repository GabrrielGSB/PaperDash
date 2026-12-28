// Conta de 10 em 10 ms, a partir de 0 a cada vez que começa; o pino 8 fica em alto
#include <EEPROM.h>
int n = 0;
void setup() { Serial.begin(115200); pinMode(8, OUTPUT); digitalWrite(8, HIGH); byte v = EEPROM.read(0); EEPROM.write(0, v == 255 ? 1 : v + 1); Serial.print("vez "); Serial.println(EEPROM.read(0)); }
void loop() { Serial.println(n++); delay(10); }
