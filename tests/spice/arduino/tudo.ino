// Todas as pecas no Mega ao mesmo tempo, para tests/spice/arduino-juntas.test.mjs
#include <Adafruit_SSD1306.h>
#include <DHT.h>
#include <Keypad.h>
#include <LiquidCrystal.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>
char teclas[4][4] = { { '1', '2', '3', 'A' }, { '4', '5', '6', 'B' }, { '7', '8', '9', 'C' }, { '*', '0', '#', 'D' } };
byte linhas[4] = { 22, 23, 24, 25 }, colunas[4] = { 26, 27, 28, 29 };
Keypad teclado = Keypad(makeKeymap(teclas), linhas, colunas, 4, 4);
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
LiquidCrystal_I2C lcd2(0x27, 16, 2);
Adafruit_SSD1306 tela(128, 64, &Wire);
Servo servo;
DHT dht(7, DHT11);
const int TRIG = 8, ECHO = 9;
unsigned long proxima = 0;
void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);
  servo.attach(10); servo.write(30);
  dht.begin(); lcd.begin(16, 2); lcd2.init(); lcd2.backlight();
  tela.begin(SSD1306_SWITCHCAPVCC, 0x3C); tela.setTextColor(WHITE); tela.setTextSize(2);
  lcd.print("paralelo"); lcd2.print("dois fios");
  Serial.println("pronto");
}
void loop() {
  char t = teclado.getKey();
  if (t) { Serial.print("tecla "); Serial.println(t); servo.write((t - '0') * 20); lcd.setCursor(0, 1); lcd.print(t); lcd2.setCursor(0, 1); lcd2.print(t); tela.clearDisplay(); tela.setCursor(0, 0); tela.print(t); tela.display(); }
  if (millis() < proxima) return;
  proxima = millis() + 500;
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  long cm = pulseIn(ECHO, HIGH, 30000) / 58;
  float c = dht.readTemperature(), h = dht.readHumidity();
  Serial.print("cm "); Serial.print(cm); Serial.print(" C "); Serial.print(c, 0); Serial.print(" % "); Serial.println(h, 0);
}
