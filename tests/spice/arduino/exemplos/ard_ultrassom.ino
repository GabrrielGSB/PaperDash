// Mede a distancia com o HC-SR04 e escreve no Monitor Serial
const int TRIG = 10;
const int ECHO = 9;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  // Um pulso de 10 us dispara a medida
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  // O ECHO fica alto enquanto o som vai e volta
  long tempo = pulseIn(ECHO, HIGH, 30000);

  if (tempo == 0) {
    Serial.println("Nada na frente");
  } else {
    float cm = tempo * 0.0343 / 2; // o som anda 0,0343 cm por us
    Serial.print("Distancia: ");
    Serial.print(cm, 1);
    Serial.println(" cm");
  }
  delay(200);
}
