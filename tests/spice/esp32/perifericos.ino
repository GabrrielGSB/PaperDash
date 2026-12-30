// Um pouco de cada periférico: DAC, toque, UART 2 ligada nela mesma, SPI, interrupção por botão e tarefa no outro núcleo
#include <SPI.h>
volatile int apertos = 0, outro = -1;
void IRAM_ATTR apertou() { apertos++; }
void tarefa(void *) { outro = xPortGetCoreID(); for (;;) { digitalWrite(19, !digitalRead(19)); vTaskDelay(5); } }
void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, 16, 17);
  pinMode(4, INPUT_PULLUP);
  pinMode(19, OUTPUT);
  attachInterrupt(4, apertou, FALLING);
  dacWrite(25, 128);
  SPI.begin(18, 23, 22, 5);
  pinMode(5, OUTPUT);
  digitalWrite(5, HIGH);
  xTaskCreatePinnedToCore(tarefa, "t", 2048, NULL, 1, NULL, 0);
}
void loop() {
  static int n = 0;
  Serial2.write('A' + n % 26);
  digitalWrite(5, LOW);
  SPI.beginTransaction(SPISettings(100000, MSBFIRST, SPI_MODE0));
  int volta = SPI.transfer(0xA5);
  SPI.endTransaction();
  digitalWrite(5, HIGH);
  delay(10);
  char c = Serial2.available() ? Serial2.read() : '-';
  Serial.printf("%c %02X %d %d %d %d\n", c, volta, touchRead(27), apertos, outro, xPortGetCoreID());
  n++;
}
