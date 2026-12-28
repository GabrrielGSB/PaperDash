// O que so o ATmega2560 tem. Cada linha na Serial e conferida em tests/spice/arduino-mega.test.mjs
#include <avr/pgmspace.h>
#include <EEPROM.h>
#include <Wire.h>
// Mais de 128 KB de Flash depois do codigo comum: tabelas, um texto e uma funcao que so se alcancam com ELPM e com 17 bits de PC
#define ENCHE(n) const byte enche##n[32000] __attribute__((section(".fini8"))) = { n, 1, 2 };
ENCHE(1) ENCHE(2) ENCHE(3) ENCHE(4) ENCHE(5)
const char longe[] __attribute__((section(".fini7"))) = "texto longe";
byte grande[5000];
volatile int subidas, trocas, vezesC;
void sobe() { subidas++; }
ISR(PCINT2_vect) { trocas++; }
ISR(TIMER5_COMPC_vect) { vezesC++; }
__attribute__((noinline, section(".fini6"))) int fatorial(int n) { return n < 2 ? 1 : n * fatorial(n - 1); }
typedef int (*Conta)(int);
volatile Conta conta = fatorial;

void setup() {
  Serial.begin(115200);
  long soma = 0;
  soma += pgm_read_byte_far(pgm_get_far_address(enche1)) + pgm_read_byte_far(pgm_get_far_address(enche5)) + pgm_read_byte_far(pgm_get_far_address(enche3) + 2) + pgm_read_byte_far(pgm_get_far_address(enche2)) + pgm_read_byte_far(pgm_get_far_address(enche4));
  Serial.print("far "); Serial.println(soma);
  uint_farptr_t p = pgm_get_far_address(longe); Serial.print("elpm "); Serial.print(p > 65535); Serial.print(' ');
  for (char c; (c = pgm_read_byte_far(p)); p++) Serial.print(c);
  Serial.println();
  Serial.print("ponteiro "); Serial.print(conta(6)); Serial.print(' '); Serial.println(fatorial(7));
  for (int i = 0; i < 5000; i++) grande[i] = i;
  soma = 0; for (int i = 0; i < 5000; i++) soma += grande[i]; Serial.print("sram "); Serial.println(soma);
  EEPROM.write(4095, 77); Serial.print("eeprom "); Serial.print(EEPROM.length()); Serial.print(' '); Serial.println(EEPROM.read(4095));
  Serial1.begin(9600); Serial2.begin(9600); Serial3.begin(9600); Serial1.print("nada"); Serial2.print("nada"); Serial3.print("nada"); Serial3.flush(); Serial.println("seriais");
  // Todos os pinos, um por vez: o teste olha a ordem
  for (byte i = 2; i < 70; i++) { pinMode(i, OUTPUT); digitalWrite(i, HIGH); digitalWrite(i, LOW); pinMode(i, INPUT); }
  Serial.println("pinos");
  // PWM nos 15 pinos
  const byte pwm[] = { 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46 };
  for (byte i = 0; i < 15; i++) { pinMode(pwm[i], OUTPUT); analogWrite(pwm[i], 40 + 10 * i); }
  delay(12);
  Serial.println("pwm");
  for (byte i = 0; i < 15; i++) digitalWrite(pwm[i], LOW);
  // Interrupcoes: pino 21 (INT0), 2 (INT4), A8 (PCINT16)
  pinMode(2, INPUT); attachInterrupt(digitalPinToInterrupt(21), sobe, RISING); attachInterrupt(digitalPinToInterrupt(2), sobe, RISING);
  PCICR |= 4; PCMSK2 |= 1; Serial.println("espera"); delay(10);
  Serial.print("int "); Serial.print(subidas); Serial.print(' '); Serial.println(trocas);
  TCCR5A = 0; TCCR5B = 1; OCR5C = 1000; TIMSK5 = 8; delay(9); TIMSK5 = 0; Serial.print("t5c "); Serial.println(vezesC);
  Serial.print("adc "); Serial.print(analogRead(A0)); Serial.print(' '); Serial.print(analogRead(A15)); analogReference(INTERNAL2V56); analogRead(A8); Serial.print(' '); Serial.println(analogRead(A8));
  Serial.println("fim");
}
void loop() {}
