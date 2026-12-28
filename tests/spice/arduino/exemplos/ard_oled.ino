// Textos e desenhos na tela OLED de 128x64 pontos: SDA no A4 e SCL no A5
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 tela(128, 64, &Wire);
int x = 8;
int passo = 4;

void setup() {
  tela.begin(SSD1306_SWITCHCAPVCC, 0x3C); // 0x3C e o endereco
  tela.setTextColor(WHITE);
}

void loop() {
  tela.clearDisplay();
  tela.setTextSize(2);
  tela.setCursor(0, 0);
  tela.print("PaperDash");
  tela.setTextSize(1);
  tela.setCursor(0, 20);
  tela.print("Tempo: ");
  tela.print(millis() / 1000);
  tela.print(" s");
  tela.drawRect(0, 34, 128, 30, WHITE);
  tela.fillCircle(x, 49, 6, WHITE); // a bolinha vai e volta
  tela.display(); // so aqui o desenho vai para a tela

  x += passo;
  if (x > 118 || x < 10) passo = -passo;
}
