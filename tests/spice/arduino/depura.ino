// Programa dos testes de depuração
struct Ponto { int x; float peso; char nome[4]; };
enum Modo { PARADO, ANDANDO = 5, FIM };
class Conta {
 public:
  Conta(byte p) : passo(p) {}
  void anda() { total += passo; vezes++; }
  long total = 0;
 private:
  byte passo;
  unsigned int vezes = 0;
};
volatile int contador = -3;
bool ligado = true;
unsigned long inicio;
float media = 1.5;
char texto[8] = "abc";
int notas[2][3] = {{1, 2, 3}, {4, 5, 6}};
Ponto lugar = {7, 2.5, "ab"};
Ponto lista[2];
Modo modo = PARADO;
Conta conta(4);
Ponto *atual = &lugar;
struct { byte a : 3; byte b : 5; } bits = {5, 9};

int soma(int a, int b) {
  int r = a;
  for (int i = 0; i < b; i++) {
    r += notas[1][i % 3];
    contador++;
  }
  return r;
}

void setup() {
  Serial.begin(115200);
  inicio = millis();
  modo = ANDANDO;
}

void loop() {
  static byte volta = 0;
  int parcial = soma(volta, 4);
  conta.anda();
  lista[volta & 1].x = parcial;
  media = media * 0.5 + parcial;
  if (volta % 4 == 3) {
    Serial.println(parcial);
    ligado = !ligado;
  }
  atual = &lista[volta & 1];
  volta++;
  delay(2);
}
