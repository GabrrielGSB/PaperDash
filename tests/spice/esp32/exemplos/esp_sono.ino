// Dorme por 2 segundos, acorda, pisca e conta as vezes. Dormindo, so a memoria RTC guarda o que esta nela
RTC_DATA_ATTR int vezes = 0;

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  vezes++;
  Serial.printf("Acordei pela %da vez\n", vezes);
  digitalWrite(2, HIGH);
  delay(300);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(2000000);
  esp_deep_sleep_start();
}

void loop() {}
