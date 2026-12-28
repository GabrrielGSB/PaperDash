// O servo vai de 0 a 180 graus e volta
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9); // o fio do sinal
}

void loop() {
  for (int angulo = 0; angulo <= 180; angulo++) {
    servo.write(angulo);
    delay(10);
  }
  for (int angulo = 180; angulo >= 0; angulo--) {
    servo.write(angulo);
    delay(10);
  }
}
