// Procura os aparelhos no barramento, e le um byte de volta
#include <Wire.h>
void setup() {
  Serial.begin(115200);
  Wire.begin();
  for (byte a = 1; a < 127; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { Serial.print("0x"); Serial.println(a, HEX); } }
  Wire.beginTransmission(0x27); Wire.write(0x08); Wire.endTransmission();
  Serial.print("lido "); Serial.println(Wire.requestFrom(0x27, 1) ? Wire.read() : -1);
  Wire.setClock(400000);
  unsigned long t = micros(); Wire.beginTransmission(0x3C); for (byte i = 0; i < 30; i++) Wire.write((byte)0); Wire.endTransmission(); t = micros() - t;
  Serial.print("us "); Serial.println(t);
  Serial.println("fim");
}
void loop() {}
