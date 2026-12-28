// Cada recurso da LiquidCrystal, um por vez: "1\n" na Serial diz que a etapa terminou
#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
byte seta[8] = { 0x04, 0x0E, 0x15, 0x04, 0x04, 0x04, 0x04, 0x00 };
int etapa = 0;
void fim() { Serial.println(++etapa); Serial.flush(); delay(20); }
void setup() {
  Serial.begin(115200);
  lcd.begin(16, 2);
  lcd.print("Linha de cima");
  lcd.setCursor(3, 1); lcd.print(-12.5); fim();       // 1
  lcd.cursor(); lcd.blink(); fim();                   // 2
  lcd.noCursor(); lcd.noBlink(); lcd.scrollDisplayLeft(); lcd.scrollDisplayLeft(); fim(); // 3
  lcd.clear(); lcd.createChar(7, seta); lcd.setCursor(15, 0); lcd.write(byte(7)); lcd.home(); lcd.print("23"); lcd.write(223); lcd.print("C"); fim(); // 4
  lcd.clear(); lcd.setCursor(8, 0); lcd.rightToLeft(); lcd.print("abc"); lcd.leftToRight(); fim(); // 5
  lcd.clear(); lcd.setCursor(16, 1); lcd.autoscroll(); lcd.print("12345"); lcd.noAutoscroll(); fim(); // 6
  lcd.noDisplay(); fim();                              // 7
  lcd.display(); lcd.clear(); lcd.print("a\u00e7\u00e3o"); fim(); // 8
}
void loop() {}
