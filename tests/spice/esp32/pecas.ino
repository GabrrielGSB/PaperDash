// OLED, LCD I2C, servo, ultrassom e leitura analógica ao mesmo tempo
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <LiquidCrystal_I2C.h>
Adafruit_SSD1306 tela(128, 64, &Wire, -1);
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  tela.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  tela.clearDisplay(); tela.setTextColor(SSD1306_WHITE); tela.setTextSize(2); tela.print("ESP32"); tela.display();
  lcd.init(); lcd.backlight(); lcd.print("Oi, ESP32");
  ledcAttach(13, 50, 16); // servo: 50 Hz, pulso de 0,5 a 2,4 ms
  pinMode(5, OUTPUT); pinMode(18, INPUT);
}
void loop() {
  int v = analogRead(34);
  ledcWrite(13, 65536L * (500 + 1900L * v / 4095) / 20000);
  digitalWrite(5, HIGH); delayMicroseconds(12); digitalWrite(5, LOW);
  long us = pulseIn(18, HIGH, 30000);
  Serial.printf("%d %ld\n", v, us);
  delay(30);
}
