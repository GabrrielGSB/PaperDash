# Planejamento — Simulador de Arduino no SPICE Studio

> **Situação:** Etapas 0 a 5 concluídas em 26/12/2026: Arduino no esquemático, código, Serial, Registradores, Memória e paradas.
> **Todas as etapas estão concluídas.** Ideias para depois: rodar o emulador e o ngspice em threads separadas (a próxima forma de acelerar o PWM), mais de um Arduino no mesmo circuito.

## 1. Objetivo

Colocar um **Arduino Uno** no esquemático, escrever o código, clicar em simular e ver o programa funcionando junto com o circuito, com liberdade para olhar cada bit dos registradores e da memória.

O que "funcionar como o Arduino de verdade" quer dizer aqui:

1. O programa é compilado pelo **compilador oficial do Arduino**, e o mesmo `.hex` que iria para a placa roda num processador emulado.
2. O tempo do Arduino e o do circuito são **o mesmo tempo simulado**. Se o computador não acompanha, a simulação desacelera; ela não perde precisão.
3. Tudo o que está dentro do chip pode ser visto e alterado: registradores, SRAM, Flash e EEPROM.

### Fora do escopo
- ESP32, RP2040 e placas ARM (usam outro processador).
- Porta USB e bootloader: o programa entra direto na Flash emulada.
- Ruído elétrico, aquecimento e o valor aleatório de um pino analógico solto.

---

## 2. O que já se sabe e o que falta provar

| Ponto | Situação |
| :--- | :--- |
| O ngspice offline para, aceita mudança e continua | **Provado**: é como o tempo real funciona hoje |
| Troca de pinos com o ngspice: cerca de 480 por segundo (6 pinos, LEDs e um filtro RC) | **Medido** fora do app, sem emulador |
| Mandar várias bordas de uma vez, com o instante de cada uma (fonte PWL) | **Medido**: um filtro com 50% de ciclo deu perto de 2,3 V |
| O avr8js tem ADC, timers, USART, I2C, SPI, EEPROM, GPIO e watchdog; licença MIT; versão 0.21.2 | **Conferido** no repositório e no npm |
| O arduino-cli é GPL-3.0 e aceita `--output-dir` | **Conferido** |
| Emulador e ngspice sincronizados, rodando juntos | **Provado** na Etapa 0 (resultados na seção 9) |
| Ler `TCNT1` sem atrapalhar o programa | **Provado**: o valor é calculado por fora (ver 6.4) |
| Pacote do Uno | **Conferido**: arduino:avr 1.8.8, 333 MB instalado. O núcleo é LGPL 2.1 ou posterior |
| Recomeçar o ngspice (memória cheia ou circuito alterado) com o Arduino rodando | **Provado** na Etapa 1 |

---

## 3. Arquitetura

```mermaid
flowchart LR
  CODE["Janela de código<br/>(.ino)"] -->|"POST /arduino/compile"| BR["Ponte local<br/>server/arduino_bridge.py"]
  BR --> CLI["arduino-cli<br/>arduino:avr:uno"]
  CLI -->|".hex + .elf + erros"| CODE
  CODE -->|".hex"| W

  subgraph W["Worker do tempo real (um só)"]
    AVR["avr8js<br/>ATmega328P"] <-->|"sincronizador<br/>(seção 4)"| NG["ngspice<br/>spice-live-core.js"]
  end

  W -->|"curvas, valores, Serial"| UI["Esquemático e<br/>Formas de onda"]
  W -->|"cópia do estado, sob pedido"| REG["Janela de Registradores"]
  W -->|"cópia do estado, sob pedido"| MEM["Janela de Memória"]
  REG & MEM -->|"mudar um bit ou byte"| W
```

**O emulador roda no mesmo Worker do ngspice.** Se cada um tivesse o seu, toda sincronização passaria por mensagens, e o atraso delas somaria ao limite de 480 trocas por segundo.

### Arquivos novos

| Arquivo | Responsabilidade |
| :--- | :--- |
| `vendor/avr8js/` | O emulador, com a licença MIT junto, sem as partes do ATtiny. Mudanças: `.js` nos imports, instruções escolhidas por tabela (`tests/spice/build_avr_instructions.py`) e um defeito da Serial corrigido em `usart.js` |
| `js/spice/arduino/arduino-core.js` | Um Uno: carrega o `.hex`, avança até um instante, anota as bordas. Sem DOM, para testar no Node |
| `js/spice/arduino/arduino-sync.js` | O sincronizador entre o Arduino e o `LiveRunner`. Sem DOM |
| `js/spice/arduino/atmega328p-map.js` | Nome, endereço, grupo, bits e explicação de cada registrador |
| `js/spice/arduino/avr-chips.js` | Os dois chips: memórias, pinos e I2C de cada um |
| `js/spice/arduino/arduino-elf.js` | Lê do `.elf` os nomes e endereços das variáveis |
| `js/spice/arduino/arduino-code.js` | Janela de código, erros e Monitor Serial |
| `js/spice/arduino/arduino-registers.js` | Janela de Registradores |
| `js/spice/arduino/arduino-examples.js` e `arduino-programs.js` | Circuitos de exemplo e os programas deles já compilados (`tests/spice/build_arduino_examples.mjs`) |
| `js/spice/arduino/arduino-memory.js` | Janela de Memória |
| `js/spice/arduino/avr-disasm.js` | Da Flash para assembly |
| `js/spice/arduino/arduino-dwarf.js` | Lê do `.elf` as linhas do código, os tipos e onde ficam as variáveis locais |
| `js/spice/arduino/lcd1602.js` | O controlador do LCD 16×2 (HD44780), no Worker |
| `js/spice/arduino/lcd-view.js` | Desenha as letras, a luz e o contraste do LCD |
| `js/spice/arduino/servo.js` | O motor do servo, no Worker |
| `js/spice/arduino/servo-view.js` | Desenha o braço do servo |
| `js/spice/arduino/hc-sr04.js` | O sensor ultrassônico, dentro do emulador |
| `js/spice/arduino/dht11.js` | O sensor de temperatura e umidade, dentro do emulador |
| `js/spice/arduino/keypad4x4.js` | O teclado 4×4, dentro do emulador |
| `js/spice/arduino/i2c-bus.js` | O barramento I2C, no relógio do emulador |
| `js/spice/arduino/lcd-i2c.js` · `ssd1306.js` | O LCD de dois fios (PCF8574) e a tela OLED, no Worker |
| `js/spice/arduino/oled-view.js` | Desenha os pontos da tela OLED |
| `js/spice/arduino/arduino-breaks.js` | Lista de paradas e a janelinha de criar |
| `server/arduino_bridge.py` | Compilação, encaixada no `cpp_bridge.py` como o `spice_bridge.py` |
| `tests/spice/arduino-*.test.mjs` | Testes com programas `.hex` prontos |

### Arquivos que mudam
- `js/spice/spice-worker.js`: novas operações do Arduino na mensagem `live`.
- `js/spice/spice-live-core.js`: avançar até um instante exato; fontes PWL dos pinos ao recomeçar do estado atual (hoje ele só desloca `PULSE` e `SIN`).
- `js/spice/spice-symbols.js`, `spice-netlist-gen.js`, `spice-probe.js`: o componente, a parte elétrica dos pinos e a ponteira neles.
- `js/spice-studio.js`, `js/app.js`: abrir as janelas e carregar os scripts.
- `tests/storage/build_manifest.py` e `sw.js`: arquivos novos no módulo e versão do cache.

O avr8js é pequeno (cerca de 400 KB descompactado) e entra no módulo do SPICE. Ele só é carregado quando há um Arduino no circuito.

---

## 4. Sincronia entre o Arduino e o circuito

A ideia original era deixar o circuito calcular à frente quando a entrada não dependesse do Arduino. Ela não serve: há um ngspice só, e ele não pode estar à frente para as entradas e atrás para as saídas. A Etapa 0 usou outra, que é exata nos dois casos e não precisa separar o circuito em partes.

### 4.1 Regras
1. **O Arduino vai na frente:** guarda uma cópia do seu estado e avança um trecho de até 10 ms, supondo que as entradas não mudam. Cada mudança de pino é anotada com o ciclo exato.
2. **O circuito vem atrás:** o ngspice calcula o mesmo trecho com essas saídas (PWL), e para se uma entrada cruzar o limite do pino.
3. **Se parou, o Arduino volta** à cópia, refaz até o instante do cruzamento e recebe a mudança ali. Vale igual para leitura e para interrupção.
4. **`analogRead`:** o trecho acaba no instante da amostragem. Depois de quatro leituras iguais, a próxima é prevista, e o ngspice só para se a tensão sair daquele código.
5. **Mudança de modo** (saída, entrada, pull-up): o ngspice para ali e troca o resistor do pino.

Um `loop()` pode ler um botão milhares de vezes por segundo sem nenhuma troca a mais.

### 4.2 O que o ngspice exige
- **Parar com `stop when time = X`**, que acerta o instante. O `time > X` do tempo real de hoje passa do ponto.
- **Marcar cada borda** com `stop when time = X when v(nó em 0 V) > 1`, que nunca se cumpre mas força um ponto ali. Sem isso, ele pula as bordas de uma PWL trocada no meio (erro de 224 mV no teste; com isso, 1,2 mV).
- **Duas chaves (`S`) fictícias por entrada**, uma para cada limite do pino, com ganho de 50. Elas fazem o passo encurtar perto do cruzamento: a resposta do Arduino entra no circuito com 0,4 µs de atraso, em vez de até 100 µs.
- **`>=` não funciona** no `stop`; usar `>`.
  Uma só, com histerese, não funciona se o ngspice recomeçar com a tensão entre os dois. Só ficam ligadas nos pinos que o programa percebe, e ligam em rampa: com um salto, o ngspice não converge.
- **10 pF em cada pino**, como no chip. Sem eles, soltar um pino com o LED aceso pode não convergir.
- **Todos os comandos numa linha só.** O ngspice perde quase 5 KB de memória por linha recebida, e isso já acontecia no tempo real sem Arduino. Mesmo assim ele perde um pouco por comando: ao estimar 300 MB perdidos, o app abre um motor novo e retoma do mesmo estado, com uma pausa de cerca de 0,3 s.
- **Travamentos:** aconteceram duas vezes, uma na Etapa 0 (com uma fonte auxiliar no lugar das marcas) e uma numa medição da Etapa 1. A causa não foi achada e não se repetiram. O controlador avisa se o motor passar 30 s sem responder.

### 4.3 Modos

| Modo | Comportamento |
| :--- | :--- |
| **Preciso** (padrão) | Tempo sempre certo; desacelera quando preciso, e a barra mostra quanto alcança |
| **Rápido** | As entradas só são vistas a cada 4 ms. Compensa em `analogRead` sem parar com a tensão variando; um aperto mais curto que isso se perde |

### 4.4 Parte elétrica de cada pino

| Estado | No circuito |
| :--- | :--- |
| Saída | Fonte de 0 ou 5 V com cerca de 25 Ω em série |
| Entrada | Resistência muito alta |
| `INPUT_PULLUP` | Cerca de 35 kΩ para 5 V |
| Leitura digital | Alto acima de 0,6 × VCC, baixo abaixo de 0,3 × VCC; no meio, mantém o anterior |
| `analogRead` | A tensão no instante da amostragem, que é o começo da conversão de cerca de 104 µs |

Valores do manual do ATmega328P, a conferir na implementação. Correntes acima de 40 mA num pino geram um aviso: na placa real, queimaria.

---

## 5. Componente, código e Serial

### 5.1 No esquemático
- Componente **Arduino Uno**, com os pinos D0 a D13, A0 a A5, 5V, 3V3, GND, VIN, AREF e RESET.
- O LED do pino 13 acende ao vivo, como os LEDs de hoje.
- Um por esquemático na primeira versão, com o mesmo aviso do controle SIM.
- O código fica salvo **dentro do circuito**, junto com o último `.hex`. Assim, um circuito já compilado abre no celular ou sem a ponte.
- Menu circular do componente: **Código**, **Serial**, **Registradores**, **Memória**, **Reiniciar**.
- Só funciona na análise **Tempo real**. Nas outras, um aviso explica o motivo.

### 5.2 Janela de código
- Editor com cores, números de linha e os erros do compilador marcados na linha.
- Botões **Compilar** e **Rodar**, e o uso da memória ("Flash 12%, SRAM 9%").
- **Monitor Serial** na mesma janela: velocidade, envio de texto e horário simulado de cada linha.
- **Abrir .hex**, para usar um programa compilado em outro lugar.

### 5.3 Compilação na ponte
- `POST /arduino/compile` recebe os arquivos e devolve `{ ok, hex, elf, errors, usage }`.
- Usa `arduino-cli compile -b arduino:avr:uno --output-dir ...` numa pasta própria, que guarda o que não mudou para compilar mais rápido.
- Nomes de arquivo conferidos, tempo limite e nenhum argumento livre vindo da página.
- `GET /arduino/status` diz se o arduino-cli e o pacote do Uno estão instalados. Sem eles, a janela oferece o botão **Instalar**, com o passo a passo como reserva.
- **Instalação automática** (`POST /arduino/install`, com `/cancel` e `/uninstall`): cerca de 95 MB de download e 390 MB em disco, em `~/.paperdash-arduino`, sem PATH e sem drivers. Só depois da confirmação, só dos endereços oficiais, com a soma do arquivo conferida.
- **Só páginas deste computador** podem usar essas rotas. Se o app for aberto de um site, o endereço dele precisa estar em `PAPERDASH_ORIGINS`.
- **Bibliotecas** (`Servo`, `LiquidCrystal` e outras) só são instaladas depois que o usuário confirma. Rotas: `GET /arduino/libraries` e `POST /arduino/lib_search`, `lib_install` e `lib_remove`. Só entram nome e versão da lista oficial, nunca um endereço ou `.zip`.

---

## 6. Janela de Registradores

Janela solta, em vidro, como **Formas de onda**: sai do botão e volta para ele, redimensiona pelos cantos e lembra a posição.

### 6.1 Desenho

```
┌ Registradores ─ UNO ────────────────────────────────── X ┐
│ [▶ Rodar] [⏭ Instrução] [↷ Pular função] [↺ Reiniciar]   │
│ Buscar: [ PORT____ ]   ( Todos | Mudaram | Favoritos )   │
│                                                          │
│ PC 0x01A4   SP 0x08F1   Ciclos 1 604 332   t = 100,3 ms  │
│ SREG   I T H S V N Z C                                   │
│        1 0 0 0 0 0 1 0                                   │
│                                                          │
│ ▼ Porta B                                                │
│   PORTB 0x25  0x20   32   0 0 [1] 0 0 0 0 0              │
│   DDRB  0x24  0x20   32   0 0 [1] 0 0 0 0 0              │
│ ▼ Timer 1                                                │
│   TCNT1 0x84  0x01F4 500  ........ 11110100   [~ curva]  │
│ ▶ ADC   ▶ Serial   ▶ I2C   ▶ SPI   ▶ Interrupções        │
│ ▶ R0 a R31                                               │
└──────────────────────────────────────────────────────────┘
```

### 6.2 O que mostra
- **Processador:** R0 a R31, os pares X, Y e Z, SREG bit a bit, PC, SP e ciclos.
- **Periféricos, por grupo:** portas B, C e D; Timers 0, 1 e 2; ADC; Serial; I2C; SPI; EEPROM; interrupções externas; watchdog; energia.
- **Cada registrador:** nome, endereço, valor em hexadecimal, decimal e binário, e os 8 bits separados.
- **Cada bit:** o nome dele (`COM1A1`, `ADEN`, `RXC0`) e uma explicação curta ao passar o mouse.
- **Resumo em português** nos grupos que têm: "Timer 1: PWM rápido de 10 bits, 15,6 kHz, 25% no pino 9".
- Os pares de 16 bits (`TCNT1`, `ICR1`, `ADC`) aparecem juntos, com a opção de separar.

### 6.3 O que permite
- **Destacar mudanças:** bits que mudaram desde a última parada ficam coloridos.
- **Mudar um bit** com um clique, ou o valor inteiro digitando. A escrita passa pelo emulador, para o periférico reagir: ligar `PB5` em `PORTB` acende o LED do pino 13.
- **Curva:** pôr um registrador ou bit nas **Formas de onda**, no mesmo eixo de tempo das tensões.
- **Parar quando:** o valor mudar, for igual, maior ou menor que outro.
- **Favoritos** fixados no topo, guardados por circuito.

### 6.4 Cuidados
- **Olhar não pode mudar nada.** No chip, ler `UDR0` esvazia o recebimento, e ler `TCNT1L` guarda a parte alta. A janela lê uma cópia, sem usar a leitura do programa.
- **Valores calculados na hora:** o emulador só atualiza contadores como `TCNT1` quando o programa os lê (confirmado: 1 796 de 1 800 valores estariam velhos). O `arduino-core.js` calcula o valor atual por fora, como `peekTimer` no protótipo.
- **Bits que zeram ao receber 1**, como os de `TIFR1`, têm uma marca própria e um aviso ao clicar.
- **Bits só de leitura** e reservados não aceitam clique.

---

## 7. Janela de Memória

Mesmo estilo de janela. Quatro abas:

| Aba | Conteúdo | Tamanho |
| :--- | :--- | :--- |
| **SRAM** | Variáveis, heap e pilha (0x0100 a 0x08FF) | 2 KB |
| **Flash** | Programa em hexadecimal e em assembly | 32 KB |
| **EEPROM** | O que o programa gravou | 1 KB |
| **Variáveis** | Nome, tipo, endereço e valor das globais | conforme o programa |

### 7.1 Desenho da aba SRAM

```
┌ Memória ─ UNO ───────────────────────────────────────── X ┐
│ [ SRAM ] [ Flash ] [ EEPROM ] [ Variáveis ]               │
│ Ir para: [ contador ou 0x0100 ]   Colunas: 16   Hex | Dec │
│                                                           │
│ .data  .bss    heap ▸        livre 1 731 B      ◂ pilha   │
│ ███████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░████      │
│                                                           │
│        00 01 02 03 04 05 06 07  08 09 0A 0B ...   ASCII   │
│ 0100   48 65 6C 6C 6F 00 2A 00  00 00 00 00 ...   Hello.* │
│ 0110   00 00 00 00 00 00 00 00  ...                       │
│                                                           │
│ 0x0106 · contador (int) · 42 · 0x2A · bits 0 0 1 0 1 0 1 0│
└───────────────────────────────────────────────────────────┘
```

### 7.2 O que mostra
- **Mapa no topo:** quanto é variável, heap, livre e pilha, com o ponto mais fundo que a pilha já alcançou.
- **Grade** de 8, 16 ou 32 colunas em hexadecimal, decimal ou binário, com o texto ao lado.
- **Mudanças:** bytes escritos há pouco ficam coloridos e vão apagando. Dá para trocar entre escritas e leituras.
- **Byte selecionado:** endereço, variável a que pertence, valor nas três bases e os 8 bits clicáveis; também lido como `int`, `long`, `float` e texto.
- **Flash:** a instrução atual marcada, acompanhando o PC.
- **Aviso** quando a pilha chega perto das variáveis, causa comum de travamentos no Uno.

### 7.3 O que permite
- **Editar** bytes e bits da SRAM e da EEPROM, com a simulação pausada ou rodando.
- **Observar um trecho:** parar quando alguém escrever ou ler ali, mostrando a instrução que fez isso.
- **Comparar:** guardar uma cópia e ver só o que mudou depois.
- **Buscar** um valor ou texto.
- **Curva:** pôr uma variável nas **Formas de onda**.
- **Salvar e carregar** a EEPROM; ela sobrevive ao reiniciar, como na placa.

### 7.4 Variáveis pelo nome
- **Globais e estáticas:** nome, endereço e tamanho vêm da tabela de símbolos do `.elf`.
- **Tipo e campos de estruturas:** precisam das informações de depuração do compilador. Feito na Etapa 6.
- **Locais:** mudam de lugar e às vezes somem com a otimização. Feito na Etapa 6; as que não estão guardadas em lugar nenhum aparecem como "não guardada aqui".
- **Com só um `.hex` aberto:** não há nomes. A janela mostra os endereços e avisa por quê.

---

## 8. Atualização das janelas

- O Worker só envia o estado **se uma das janelas estiver aberta**, até 10 vezes por segundo rodando e na hora ao pausar.
- Registradores e SRAM somam 2 304 bytes; vão inteiros. Flash e EEPROM vão uma vez e quando mudam.
- As paradas são verificadas **no Worker**, a cada instrução. Sem nenhuma configurada, esse teste não roda, para não custar velocidade.
- Só as linhas visíveis da grade são desenhadas.
- As cores e letras seguem o tema, e nada das janelas pode ser selecionado como texto, como no resto do SPICE Studio.

---

## 9. Etapas

Cada etapa termina com algo que dá para usar e com os testes passando.

### Etapa 0 — Protótipo fora do app · concluída
- [x] Piscar o pino 13: período com erro de 0,002% (limite 0,1%).
- [x] PWM no pino 9 com filtro RC voltando no `analogRead(A0)`: média e ondulação com 0,03% de erro (limite 2%); 200 amostras a até 0,05 mV da solução exata.
- [x] Botão lido num `loop()` sem `delay`: 6 apertos de 6, inclusive de 50 µs, com repiques.
- [x] Interrupção externa: resposta de 0,5 a 0,8 µs depois do instante exato, com o sinal vindo de fora ou do próprio Arduino.
- [x] Ler os registradores por fora: olhando depois de cada uma das 342 641 instruções, o programa termina no mesmo ciclo, com a mesma memória.
- [x] Velocidade medida, abaixo.

| Caso | Velocidade (1 = tempo real) |
| :--- | :--- |
| Emulador sozinho | 2,3 a 3,4 |
| Blink com LED | 1,2 |
| Interrupção por sinal externo de 50 Hz | 1,0 |
| PWM de 490 Hz com filtro | 0,85 |
| `analogRead` sem parar, tensão parada | 0,7 |
| Pino que carrega um capacitor e espera a interrupção | 0,35 |
| `analogRead` sem parar, tensão variando | 0,08 |

Esta tabela é do protótipo; a da Etapa 1 tem os números atuais.

### Etapa 1 — Motor e compilação · concluída
- [x] `arduino-core.js` e `arduino-sync.js` no Worker, com testes no Node.
- [x] `server/arduino_bridge.py` com `/arduino/status` e `/arduino/compile`, e a instalação automática.
- [x] Erros do compilador com arquivo, linha e mensagem.
- [x] Recomeçar o ngspice sem desalinhar os dois tempos, com PWM e recomeços seguidos. Em 10 minutos simulados: memória entre 100 e 390 MB, sem travar, e desvio de 10⁻¹³ s entre os relógios.
- [x] Emulador mais rápido: de 2,6 para 3,2 vezes o tempo real no Blink, e de 3,5 para 6,6 num `loop()` com leituras.
- [x] Modo rápido no motor (o botão é da Etapa 2).

| Caso | Preciso | Rápido |
| :--- | :--- | :--- |
| Blink com LED | 1,8 | 1,3 |
| Interrupção por sinal externo de 50 Hz | 1,2 | 1,5 |
| PWM de 490 Hz com filtro | 1,2 | 1,0 |
| `analogRead` sem parar, tensão parada | 1,0 | 1,1 |
| Pino que carrega um capacitor e espera a interrupção | 0,6 | 1,2 |
| `analogRead` sem parar, tensão variando | 0,1 | 1,1 |

Vezes o tempo real, medido no Node, neste computador e com circuitos pequenos. Com a máquina ocupada, caiu até à metade. No navegador (Etapa 2): Blink, botão e potenciômetro em 1,0, e PWM com filtro em 0,8.

**Aceleração do PWM (depois da Etapa 8).** Tempo gasto por segundo simulado, com a versão antiga e a nova em fatias alternadas (medir uma depois da outra engana: a máquina varia mais que a diferença):

| Exemplo | Antes (ms) | Depois (ms) | Ganho |
|---|---|---|---|
| Blink | 812 | 699 | 1,12× |
| PWM com filtro | 1150 | 1016 | 1,14× |
| Nano | 1489 | 1314 | 1,16× |
| Cofre | 844 | 573 | 1,49× |

- **Timers do avr8js**: acordavam a cada contagem (750 mil vezes por segundo); agora só na próxima comparação, no topo ou no zero.
- **Relógio do ngspice**: ele pergunta a hora umas 20 vezes por ponto, para as estatísticas dele. Agora uma leitura vale por 64 perguntas (`clock_time_get` em `ngspice-engine.mjs`; refazer se o arquivo for trocado).
- **Bordas**: os cantos da fonte de cada pino são encadeados, em vez de um `stop` por canto. Se o ngspice pular um canto, o `stop` volta sozinho.
- **Precisão**: com passo máximo de 1 ms, o ngspice juntava o começo e o fim da borda, e o pior erro num RC de 1 µs era de 0,99 V. Com a borda de 60 ns, é de 0,05 V. Isso custa uns 50% a mais de pontos, que consome parte do ganho.

Testes: `tests/spice/arduino-*.test.mjs` e `py tests/spice/test_arduino_bridge.py`. Instalação automática testada só no Windows.

### Etapa 2 — Arduino no esquemático · concluída
- [x] Componente, pinos, janela de código com o botão **Instalar**, e Monitor Serial.
- [x] Modos preciso e rápido na barra do tempo real.
- [x] Mudar o circuito com o Arduino rodando, sem reiniciar o programa.
- [x] Exemplos na pasta Arduino: Blink, botão, PWM com filtro, potenciômetro no Serial. Já vêm compilados e rodam sem a ponte.
- [x] Aviso de mais de 40 mA em um pino.

- [x] Pino **RESET**: em baixo, solta os pinos e segura o programa; solto, recomeça do zero, com a EEPROM guardada. A placa já tem o pull-up de 10 kΩ.
- [x] Pino **AREF**: a tensão dele vale no `analogRead` com `analogReference(EXTERNAL)`. Usar outra referência com tensão no pino mostra um aviso, porque queimaria o chip.
- [x] **Bibliotecas:** procurar, instalar, atualizar e remover pela janela de código, sempre com confirmação. Um `#include` que falta oferece a busca pelo nome. Testado com `Servo` e `LiquidCrystal`.

Se a instalação do compilador falhar, a janela oferece tentar de novo ou abrir um `.hex`, sem passo a passo manual.

### Etapa 3 — Janela de Registradores · concluída
- [x] Mapa completo do ATmega328P, conferido com o `iom328p.h` do compilador.
- [x] Bits com nome e explicação, mudanças destacadas e edição.
- [x] Pausar, reiniciar, avançar uma instrução e pular função.
- [x] Registradores nas Formas de onda. Shift + clique em um bit põe só ele.

Os registradores que o emulador não simula aparecem apagados, com um aviso. Acompanhar um contador, como `TCNT1`, deixa a simulação mais lenta.

### Etapa 4 — Janela de Memória · concluída
- [x] SRAM, Flash com assembly e EEPROM. O assembly foi comparado com o `avr-objdump` nos 65 536 códigos possíveis.
- [x] Mapa de uso, com o ponto mais fundo da pilha, e aviso quando ela chega a menos de 128 bytes das variáveis.
- [x] Edição, busca, comparação e variáveis globais pelo nome.
- [x] Escritas ou leituras recentes coloridas, variáveis nas Formas de onda, e EEPROM em arquivo.

A EEPROM fica guardada com o circuito, como na placa desligada. O compilador só diz o tamanho das variáveis: o tipo mostrado é o mais provável para ele, e dá para trocar; o tipo de verdade veio na Etapa 6. Com a janela aberta, o emulador perde até um terço da velocidade.

### Etapa 5 — Paradas · concluída
- [x] Parar por valor de registrador ou variável (mudar, igual, diferente, maior, menor), por leitura ou escrita na memória, e por instrução.
- [x] Lista das paradas, na aba **Paradas** da janela de Memória, para ligar, desligar, ver no assembly e apagar cada uma.
- [x] A barra do tempo real diz por que parou: "apertos passou de 1 para 2, em main (0x077A)".

Regras: o circuito para no mesmo instante do programa. Uma condição só para quando **passa** a valer. As paradas por valor e por acesso só começam quando o Arduino termina de preparar as variáveis, logo antes do `setup()`. Mudar um valor pela janela não conta. As paradas ficam guardadas com o circuito; ao compilar de novo, seguem o nome da variável ou da função, e as que dependiam só do endereço são desligadas, com aviso.

### Etapa 6 — Depuração pelo código · concluída
- [x] Linha atual do `.ino` marcada no editor, paradas com um clique na margem (ou F9) e passo por linha: próxima linha (F10), entrar (F11) e sair (Shift+F11).
- [x] Tipos do código, estruturas, vetores e ponteiros que se abrem, e as variáveis locais que o compilador mantiver, na aba **Variáveis**.

O programa é compilado como para a placa, com otimização, e isso aparece na depuração:
- Uma linha sem instruções próprias é pulada, e uma parada nela vale na próxima que tiver.
- O compilador pode juntar ou trocar linhas de ordem.
- Uma local só tem valor enquanto está guardada em algum lugar.

Parado dentro de uma função do Arduino, como o `delay()`, a linha marcada é a que a chamou. As paradas andam com o texto; até compilar de novo, valem no lugar certo do programa que está rodando. Uma parada por linha deixa o emulador mais lento: de 1,3 a 1,9 vez o tempo real para 0,9 a 1,3 vez, na mesma medida. Programas compilados antes desta etapa precisam ser compilados de novo para mostrar linhas e tipos.

### Etapa 7 — Peças · concluída
- [x] LCD 16×2, com a biblioteca LiquidCrystal, em 4 ou 8 bits.
- [x] Servo de 180°, com a biblioteca Servo.
- [x] Ultrassônico HC-SR04, com a distância ajustável durante a simulação.
- [x] DHT11, com temperatura e umidade ajustáveis durante a simulação.
- [x] Teclado 4×4, com teclas que se seguram com o mouse durante a simulação.
- [x] Displays I2C: LCD 16×2 com PCF8574 e tela OLED 128×64 com SSD1306.
- As que reagem em microssegundos são simuladas junto do Arduino, fora do ngspice.

**LCD 16×2:** os pulsos do pino E duram 1 µs e pesariam no ngspice. Por isso, um fio que liga só o Arduino ao LCD não vai ao circuito: a peça ouve o pino direto do emulador, e a curva do fio é montada com as mudanças do pino. Se houver outra peça no mesmo fio, aquele fio volta ao ngspice. A alimentação, o contraste (V0) e a luz de fundo (A e K) são sempre elétricos.
- Texto, dois cursores, rolagem, autoscroll, 8 desenhos do programa e comandos perdidos quando o LCD está ocupado, como no chip.
- As letras são as do modelo mais comum (A00), que não tem acentos do português: "ção" sai como caracteres japoneses, igual à placa.
- O programa não consegue ler o LCD de volta (RW em alto). A LiquidCrystal não usa isso.

**Servo:** a largura do pulso, medida no relógio do Arduino, diz o ângulo: 544 µs é 0° e 2400 µs é 180°, como na biblioteca Servo. O braço anda a 500° por segundo (60° em 0,12 s) e para onde está se os pulsos somem por 0,1 s ou se falta energia (menos de 3,5 V). O fio do sinal segue a mesma regra do LCD. A corrente do motor andando não é simulada: ele gasta sempre 10 mA.

**Ultrassônico HC-SR04:** o programa mede o eco em microssegundos, então o sensor vive no relógio do emulador e volta no tempo junto com ele. Um pulso de pelo menos 9 µs no TRIG dispara a medida; 460 µs depois, o ECHO fica alto pelo tempo do som (343 m/s) na ida e na volta. Sem nada na frente, ele fica alto por 38 ms.
- A distância vai de 2 a 400 cm. Um clique na peça, com a simulação rodando, abre o ajuste; parada, dois cliques.
- Com outra peça no fio do ECHO, o sinal passa pelo ngspice, com a mesma medida.
- O TRIG precisa vir direto de um pino do Arduino. O sensor não erra a medida, ao contrário do de verdade.

**DHT11:** a versão de 3 pinos, com pull-up na placa. O Arduino puxa o fio para baixo por pelo menos 17 ms e solta, e o sensor responde com 40 bits, nos tempos do manual. Testado com a "DHT sensor library" 1.4.7 da Adafruit, que precisa da "Adafruit Unified Sensor".
- Temperatura de 0 a 50 °C e umidade de 20 a 90%, em números inteiros, que é o que o sensor mede. Sem erro de medida.
- Chamado de novo antes de 1 segundo, ele repete a medida anterior.
- Um resistor de pull-up no DATA não muda nada; com outra peça no fio, o sinal passa pelo ngspice.

Os ajustes de uma peça com a simulação rodando (distância, temperatura) são descritos em `knobs`, no símbolo dela, e a caixinha é a mesma para todas.

**Teclado 4×4:** 16 chaves entre 4 linhas e 4 colunas. O programa varre as colunas sem parar, então, com todos os fios indo só ao Arduino, ele fica no emulador. Com outra peça num dos fios, vira 16 resistores no ngspice, e a simulação fica bem mais lenta. Testado com a biblioteca Keypad 3.1.1.
- A tecla fica apertada enquanto o botão do mouse está embaixo, e por no mínimo 80 ms de circuito. Cliques seguidos entram numa fila, com 100 ms entre um e outro: a biblioteca Keypad ignora uma tecla que chega antes de a anterior ser solta.
- Três teclas num retângulo acendem a quarta, como no teclado de verdade.
- As teclas são chaves perfeitas, sem o repique (bounce) das de verdade.

Defeito do sincronizador achado aqui: quando uma entrada mudava logo depois de uma borda, as bordas seguintes, que ainda não tinham acontecido, já contavam como feitas, e o trecho se repetia milhares de vezes. Corrigido em `arduino-sync.js` (`plan`).

**Displays I2C:** o barramento é o do Uno, com SDA no A4 e SCL no A5. Cada byte leva os 9 bits dele, na velocidade que o programa escolheu, e quem não está ligado certo não responde. Dá para pôr várias peças nos mesmos fios. Testados com a LiquidCrystal I2C 1.1.2 e a Adafruit SSD1306 2.5.18.
- LCD: endereço 0x27, ou 0x3F com um clique na peça. O contraste já vem regulado.
- OLED: endereço 0x3C, ou 0x3D. Textos, desenhos, inversão, brilho e rolagem.
- Curvas de SDA e SCL: uma tela inteira tem mais de 20 mil mudanças. Guardam-se as primeiras de cada quadro, em sequência, com a duração certa; o resto do quadro aparece parado.
- O chip não pode ser escravo no I2C, e bibliotecas que fazem I2C por software, em outros pinos, não funcionam com estas peças.

O Arduino e as peças dele têm uma página própria no menu de peças, **Arduino**: em Ctrl. já não cabiam.

**Peças juntas:** o exemplo do cofre (teclado, OLED e servo no Uno) e um Mega com as sete peças ao mesmo tempo, em `tests/spice/arduino-juntas.test.mjs`. O que a pessoa muda numa peça (`partSet`, no símbolo: teclas, ajustes, endereço) vai direto ao emulador, sem esperar a netlist, que só sai depois de 120 ms sem mudanças.

### Etapa 8 — Outras placas
- [x] Nano (mesmo chip, dificuldade baixa).
- [x] Mega 2560 (mais portas e timers, e PC de 17 bits, que ocupa 3 bytes na pilha; dificuldade média).

**Nano:** é o mesmo ATmega328P, então o emulador, as janelas e as peças são os do Uno. O que muda:
- 30 pinos, nos lugares da placa. Os dois GND e os dois RESET são o mesmo fio por dentro.
- A6 e A7, que só servem para o `analogRead`.
- O compilador recebe `board: "nano"`, e sobram 30.720 bytes para o programa, por causa do bootloader. O programa sai igual ao do Uno, byte por byte: uma ponte aberta antes desta etapa também serve, só com o limite do Uno.
- Cada placa é um símbolo com `board` (`SpiceSymbols.isBoard`), e só cabe uma por esquemático.

**Mega:** é outro chip, o ATmega2560. O que muda de um chip para o outro está em `avr-chips.js`, e os periféricos, em `CONFIG`, no `arduino-core.js`.
- 54 pinos digitais e 16 analógicos, 6 timers com 15 pinos de PWM, 8 interrupções externas, 256 KB de Flash, 8 KB de SRAM e 4 KB de EEPROM. O I2C fica nos pinos 20 e 21.
- A `Serial1`, a `Serial2` e a `Serial3` funcionam no programa, mas o que sai por elas não aparece no Monitor Serial nem nos pinos.
- As leituras diferenciais do ADC, a memória externa e a captura dos timers não são simuladas.
- As janelas de Registradores e de Memória, as paradas e o passo por linha trabalham com o chip da placa do circuito. Vetores, registradores e bits foram conferidos com o cabeçalho do compilador, e o desmontador, com o `avr-objdump`.
- O emulador anda a uns 80% da velocidade do Uno.

Correção no avr8js (`vendor/avr8js/peripherals/timer.js`): o canal C dos timers de 16 bits não zerava o PWM no começo do ciclo nem gerava interrupção.

As janelas de Registradores e de Memória vêm antes das peças de propósito: elas ajudam a conferir o próprio emulador.

---

## 10. Testes

| O quê | Como |
| :--- | :--- |
| Emulador | Programas `.hex` pequenos no repositório, com o resultado esperado de cada um |
| Sincronia | Circuitos com solução conhecida (RC, divisor), nos dois modos |
| Mapa de registradores | Endereços únicos, bits sem repetição e comparação com o `iom328p.h` do compilador |
| Olhar sem alterar | O mesmo programa com e sem as janelas abertas termina no mesmo ciclo e com a mesma memória |
| Ponte | Compilação certa, erro de sintaxe, nome de arquivo malicioso e tempo limite |
| Longa duração | 10 minutos simulados sem a memória crescer |

---

## 11. Riscos

| Risco | Resposta |
| :--- | :--- |
| 400 a 700 trocas por segundo não bastam para `analogRead` sem parar com a tensão variando no modo preciso | Modo preciso em câmera lenta. **Plano B:** compilar o ngspice como biblioteca, que consulta o programa externo a cada passo; bem mais difícil |
| Recomeçar o ngspice ao mudar o circuito desalinha os dois tempos | O Arduino espera; os dois retomam do mesmo instante, com teste próprio |
| O emulador ter diferenças em relação ao chip | Avisar na janela do periférico. Já vistas no código do avr8js 0.21.2: sem `SLEEP`, sem `SPM`, sem captura de entrada do Timer 1, sem disparo automático do ADC, interrupção atendida em 2 ciclos (no chip, 4), e pinos mudados pelos timers só no fim da instrução (um PWM de 62,5 kHz sai com 62 ciclos em alto, e não 64) |
| Instalar o arduino-cli ser uma barreira | Instalação por um botão, passo a passo na janela e "Abrir .hex" para quem não quiser instalar |
| Um site qualquer chamar a ponte local | A compilação não executa o programa; conferir a origem do pedido antes de instalar bibliotecas |
| Licenças | avr8js é MIT, com o aviso junto. O arduino-cli (GPL-3.0) é um programa à parte, não distribuído com o app. O núcleo do Arduino é LGPL 2.1 ou posterior e fica na instalação do usuário |

---

## 12. Decisões em aberto

| Pergunta | Sugestão |
| :--- | :--- |
| Compilar também sem a ponte, no navegador? | Não agora. Existe um compilador experimental de cerca de 55 MB, sem suporte geral a bibliotecas |
| Mais de um Arduino no mesmo circuito? | Só depois da Etapa 8 |
| Registradores e memória numa janela só? | Duas janelas, para ver lado a lado |
| Passo a passo pausa também o circuito? | Sim: os dois andam juntos, sempre |

---

## 13. Fontes
- [avr8js](https://github.com/wokwi/avr8js) e [pacote no npm](https://registry.npmjs.org/avr8js/latest)
- [arduino-cli](https://github.com/arduino/arduino-cli) e [comando compile](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_compile)
- [ArduinoCore-avr](https://github.com/arduino/ArduinoCore-avr)
- [avr-gcc-wasm](https://cdn.jsdelivr.net/npm/@horang-corp/avr-gcc-wasm@0.2.0/README.md), compilador experimental no navegador
