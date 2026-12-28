// Le a temperatura e a umidade do DHT11
#include <DHT.h>

DHT dht(2, DHT11); // DATA no pino 2

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(2000); // o DHT11 e lento: ele mede uma vez por segundo

  float umidade = dht.readHumidity();
  float temperatura = dht.readTemperature();

  if (isnan(umidade) || isnan(temperatura)) {
    Serial.println("O DHT11 nao respondeu");
    return;
  }
  Serial.print(temperatura, 0);
  Serial.print(" C  ");
  Serial.print(umidade, 0);
  Serial.println(" %");
}
