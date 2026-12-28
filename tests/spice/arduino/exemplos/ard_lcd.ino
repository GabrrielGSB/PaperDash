// Texto no LCD 16x2, com a biblioteca LiquidCrystal
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2); // RS, E, D4, D5, D6, D7

// Um desenho seu: 8 linhas de 5 pontos
byte coracao[8] = {
  0b00000,
  0b01010,
  0b11111,
  0b11111,
  0b01110,
  0b00100,
  0b00000,
  0b00000
};

void setup() {
  lcd.createChar(0, coracao);
  lcd.begin(16, 2);
  lcd.print("Ola, PaperDash ");
  lcd.write(byte(0));
}

void loop() {
  lcd.setCursor(0, 1); // coluna 0, segunda linha
  lcd.print("Tempo: ");
  lcd.print(millis() / 1000);
  lcd.print(" s");
  delay(200);
}
