// O LCD 16x2 com dois fios: SDA no A4 e SCL no A5
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2); // endereco, colunas, linhas

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.print("LCD com I2C");
}

void loop() {
  lcd.setCursor(0, 1); // coluna 0, segunda linha
  lcd.print("Tempo: ");
  lcd.print(millis() / 1000);
  lcd.print(" s");
  delay(200);
}
