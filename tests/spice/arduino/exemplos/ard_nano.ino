// Quanto menos luz no sensor, mais forte o LED. O A7 so existe no Nano
const int LUZ = A7;
const int LED = 3;

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
}

void loop() {
  int luz = analogRead(LUZ); // de 0 a 1023
  int brilho = map(luz, 0, 1023, 255, 0);
  analogWrite(LED, brilho);
  Serial.print("Luz ");
  Serial.print(luz);
  Serial.print("  LED ");
  Serial.println(brilho);
  delay(200);
}
