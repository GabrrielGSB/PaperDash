// Texto na tela OLED. No ESP32, o I2C pode usar outros pinos: aqui, SDA no D21 e SCL no D22
#include <Wire.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 tela(128, 64, &Wire, -1);

void setup() {
  Wire.begin(21, 22);
  tela.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  tela.setTextColor(SSD1306_WHITE);
}

void loop() {
  tela.clearDisplay();
  tela.setTextSize(2);
  tela.setCursor(0, 0);
  tela.println("ESP32");
  tela.setTextSize(1);
  tela.setCursor(0, 28);
  tela.printf("Ligado ha %lu s", millis() / 1000);
  tela.display();
  delay(500);
}
