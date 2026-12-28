// Um cofre: digite a senha no teclado e aperte #. O servo abre a porta por 3 segundos
#include <Adafruit_SSD1306.h>
#include <Keypad.h>
#include <Servo.h>

const char SENHA[] = "1234";
const int FECHADO = 0;
const int ABERTO = 90;

char teclas[4][4] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};
byte linhas[4] = { 9, 8, 7, 6 };  // R1 a R4
byte colunas[4] = { 5, 4, 3, 2 }; // C1 a C4

Keypad teclado = Keypad(makeKeymap(teclas), linhas, colunas, 4, 4);
Adafruit_SSD1306 tela(128, 64, &Wire);
Servo porta;
char digitado[5] = "";
byte quantos = 0;

void mostra(const char *titulo, const char *texto) {
  tela.clearDisplay();
  tela.setTextSize(1);
  tela.setCursor(0, 0);
  tela.print(titulo);
  tela.setTextSize(3);
  tela.setCursor(0, 24);
  tela.print(texto);
  tela.display();
}

void limpa() {
  quantos = 0;
  digitado[0] = 0;
  mostra("Senha e depois #", "");
}

void setup() {
  Serial.begin(9600);
  porta.attach(10);
  porta.write(FECHADO);
  tela.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  tela.setTextColor(WHITE);
  limpa();
}

void loop() {
  char tecla = teclado.getKey();
  if (!tecla) return;

  if (tecla == '*') {
    limpa();
  } else if (tecla == '#') {
    bool certa = strcmp(digitado, SENHA) == 0;
    Serial.println(certa ? "Aberto" : "Senha errada");
    mostra(certa ? "Pode entrar" : "Senha errada", certa ? "ABERTO" : "NAO");
    if (certa) porta.write(ABERTO);
    delay(certa ? 3000 : 1000);
    porta.write(FECHADO);
    limpa();
  } else if (quantos < 4) {
    digitado[quantos++] = tecla;
    digitado[quantos] = 0;
    mostra("Senha e depois #", "****" + 4 - quantos);
  }
}
