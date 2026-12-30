// ESP32-S3: toque, UART 1 ligada nela mesma, SPI, interrupção por botão, tarefa no outro núcleo, I2C e o LED RGB da placa
#include <SPI.h>
#include <Wire.h>
volatile int apertos = 0, outro = -1;
void IRAM_ATTR apertou() { apertos++; }
void tarefa(void *) { outro = xPortGetCoreID(); for (;;) { digitalWrite(47, !digitalRead(47)); vTaskDelay(5); } }
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600, SERIAL_8N1, 18, 17);
  pinMode(6, INPUT_PULLUP);
  pinMode(47, OUTPUT);
  attachInterrupt(6, apertou, FALLING);
  SPI.begin(12, 13, 11, 10);
  Wire.begin(8, 9);
  pinMode(10, OUTPUT);
  digitalWrite(10, HIGH);
  rgbLedWrite(RGB_BUILTIN, 200, 30, 4);
  xTaskCreatePinnedToCore(tarefa, "t", 2048, NULL, 1, NULL, 0);
}
void loop() {
  static int n = 0;
  Serial1.write('A' + n % 26);
  digitalWrite(10, LOW);
  SPI.beginTransaction(SPISettings(100000, MSBFIRST, SPI_MODE0));
  int volta = SPI.transfer(0xA5);
  SPI.endTransaction();
  digitalWrite(10, HIGH);
  Wire.beginTransmission(0x3C);
  int i2c = Wire.endTransmission();
  delay(10);
  char c = Serial1.available() ? Serial1.read() : '-';
  Serial.printf("%c %02X %d %d %d %d %d\n", c, volta, (int)touchRead(7), apertos, outro, xPortGetCoreID(), i2c);
  n++;
}
