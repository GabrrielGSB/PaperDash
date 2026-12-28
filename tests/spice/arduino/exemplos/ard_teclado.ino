// Mostra no Monitor Serial cada tecla apertada
#include <Keypad.h>

char teclas[4][4] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};
byte linhas[4] = { 9, 8, 7, 6 };  // R1 a R4
byte colunas[4] = { 5, 4, 3, 2 }; // C1 a C4

Keypad teclado = Keypad(makeKeymap(teclas), linhas, colunas, 4, 4);

void setup() {
  Serial.begin(9600);
  Serial.println("Aperte uma tecla");
}

void loop() {
  char tecla = teclado.getKey();
  if (tecla) {
    Serial.print("Tecla ");
    Serial.println(tecla);
  }
}
