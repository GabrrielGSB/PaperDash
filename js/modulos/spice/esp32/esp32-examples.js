/* =========================================================================
   SPICE Studio — esp32/esp32-examples.js
   Circuitos com ESP32 (pasta ESP32 dos Arquivos). O código vem de esp32-programs.js, e o programa já compilado, de vendor/esp32/exemplos:
   ele é lido na primeira vez que o exemplo roda (hexFrom), e por isso não é preciso o compilador. Entram em SpiceTemplates.
========================================================================= */
(function (root) {
  "use strict";

  const need = (name, file) => root[name] || (typeof require === "function" ? require(file) : null);
  const Examples = need("ArduinoExamples", "../arduino/arduino-examples.js"), Programs = need("Esp32Programs", "./esp32-programs.js"), Chips = need("Esp32Chips", "./esp32-chips.js");
  if (!Examples || !Programs || !Chips) return;

  const example = (id, title, description, parts, wires) => {
    const p = Programs[id];
    if (!p) return;
    const board = { hexFrom: id, hexOf: Examples.hash(p.code), usage: p.usage, ...(p.idf ? { style: "idf", hexStyle: "idf", codeIdf: p.code } : { code: p.code }) };
    Examples.example(id, title, description, parts, wires, p.board === "esp32s3" ? "esp32s3_devkit" : "esp32_devkit", board, "ESP32");
  };
  const ledOn = (pin, y, x = 200) => [[["R1", "resistor", x, y + 80, { value: "220" }], ["D1", "led", x, y + 180, {}], ["G1", "ground", x, y + 240, {}]], [[`ESP1:${pin}`, [x, y], "R1:1"], ["R1:2", "D1:A"], ["D1:K", "G1:0"]]];
  const supply = [["L1", "net_label", 160, 100, { name: "3V3" }], [["ESP1:3V3", [160, 140], [160, 100]]]];

  example("esp_blink", "ESP32: piscar um LED", "O primeiro programa, no estilo Arduino. O D2 também acende a luz azul da placa.", ...ledOn("D2", 80));
  example("esp_blink_idf", "ESP32: piscar, em ESP-IDF", "O mesmo circuito com o código no estilo da Espressif: app_main() e FreeRTOS.", ...ledOn("D2", 80));

  example("esp_botao", "ESP32: botão e LED", "Clique na chave com a simulação rodando: cada aperto acende ou apaga o LED.", [
    ["SW1", "sw_man", 320, 140, {}], ["G2", "ground", 320, 200, {}], ["R1", "resistor", 200, -140, { value: "220" }], ["D1", "led", 320, -140, {}], ["G1", "ground", 320, -80, {}]
  ], [["ESP1:D4", [320, 60], "SW1:1"], ["SW1:2", "G2:0"], ["ESP1:D18", [160, -20], [160, -80], [200, -80], "R1:2"], ["R1:1", [200, -200], [320, -200], "D1:A"], ["D1:K", "G1:0"]]);

  example("esp_potenciometro", "ESP32: potenciômetro na Serial", "Dois resistores fazem o potenciômetro. O D34 lê com 12 bits: mude os valores e veja no Monitor Serial.", [
    supply[0], ["L2", "net_label", -220, -200, { name: "3V3" }], ["R1", "resistor", -220, -140, { value: "3k" }], ["R2", "resistor", -220, 0, { value: "7k" }], ["G1", "ground", -220, 60, {}], ["L3", "net_label", -260, -80, { name: "CURSOR" }]
  ], [...supply[1], [[-220, -200], "R1:1"], ["R1:2", "R2:1"], [[-260, -80], [-220, -80]], [[-220, -80], "ESP1:D34"], ["R2:2", "G1:0"]]);

  example("esp_pwm", "ESP32: PWM com filtro RC", "Qualquer pino de saída faz PWM. Aqui, os pulsos do D25 viram uma tensão que sobe e desce.", [
    ["R1", "resistor", -200, 60, { value: "1k" }], ["C1", "capacitor", -200, 180, { value: "10u" }], ["G1", "ground", -200, 240, {}], ["L1", "net_label", -260, 120, { name: "FILTRADO" }]
  ], [["ESP1:D25", [-200, 0], "R1:1"], ["R1:2", [-200, 120], "C1:1"], ["C1:2", "G1:0"], [[-200, 120], [-260, 120]]]);

  example("esp_dac", "ESP32: onda senoidal no DAC", "O D25 e o D26 têm um conversor de verdade: a tensão sai direto, em degraus de 13 mV.", [
    ["R1", "resistor", -200, 60, { value: "10k" }], ["G1", "ground", -200, 120, {}], ["L1", "net_label", -260, 0, { name: "ONDA" }]
  ], [["ESP1:D25", [-200, 0], "R1:1"], ["R1:2", "G1:0"], [[-200, 0], [-260, 0]]]);

  const touch = ledOn("D18", -20);
  example("esp_toque", "ESP32: sensor de toque", "Com a simulação rodando, segure o clique na placa de metal: o LED acende enquanto o dedo está nela.", [["TOQUE1", "touch_pad", -200, 0, {}], ...touch[0]], [["TOQUE1:T", "ESP1:D27"], ...touch[1]]);

  example("esp_oled", "ESP32: texto na tela OLED", "O I2C pode usar quase qualquer pino. Aqui, SDA no D21 e SCL no D22, com a tela em 3,3 V.", [
    supply[0], ["L2", "net_label", 200, -140, { name: "3V3" }], ["OLED1", "oled", 340, -60, {}], ["G1", "ground", 280, -160, {}]
  ], [...supply[1], ["ESP1:D21", [140, -60], [140, -20], "OLED1:SDA"], ["ESP1:D22", [180, -120], [180, -40], "OLED1:SCL"], ["OLED1:VCC", [200, -60], [200, -140]], ["OLED1:GND", [220, -180], [280, -180], "G1:0"]]);

  example("esp_nucleos", "ESP32: dois núcleos, em ESP-IDF", "Uma tarefa em cada núcleo: um LED pisca rápido, e o outro, devagar.", [
    ...ledOn("D18", -20)[0], ["R2", "resistor", 280, 60, { value: "220" }], ["D2", "led", 280, 160, { model: "LED_VERDE" }], ["G2", "ground", 280, 220, {}]
  ], [...ledOn("D18", -20)[1], ["ESP1:D19", [280, -40], "R2:1"], ["R2:2", "D2:A"], ["D2:K", "G2:0"]]);

  example("esp_sono", "ESP32: sono profundo", "O chip dorme 2 segundos, acorda e começa do zero. Só o que está na memória RTC continua lá.", ...ledOn("D2", 80));

  /* ---------- ESP32-S3 ---------- */
  example("s3_rgb", "ESP32-S3: LED RGB da placa", "O LED colorido já vem na placa, no GPIO 48. Ele passeia por todas as cores, sem ligar nada.", [], []);
  example("s3_rgb_idf", "ESP32-S3: LED RGB, em ESP-IDF", "Vermelho, verde e azul, um por segundo. O periférico RMT desenha os pulsos que o LED entende.", [], []);
  example("s3_toque", "ESP32-S3: toque muda a cor", "Com a simulação rodando, segure o clique na placa de metal: o LED fica verde. No S3, o dedo faz a leitura subir.", [["TOQUE1", "touch_pad", -200, -120, {}]], [["TOQUE1:T", "ESP1:7"]]);
  example("s3_brilho", "ESP32-S3: potenciômetro e brilho", "Dois resistores fazem o potenciômetro no GPIO 4. A leitura vira o brilho do LED no GPIO 5.", [
    ["L1", "net_label", -340, -260, { name: "3V3" }], ["L2", "net_label", -160, -260, { name: "3V3" }], ["R1", "resistor", -340, -200, { value: "3k" }], ["R2", "resistor", -340, -80, { value: "7k" }], ["G1", "ground", -340, -20, {}],
    ["R3", "resistor", -200, -60, { value: "220" }], ["D1", "led", -200, 40, {}], ["G2", "ground", -200, 100, {}]
  ], [["ESP1:3V3", [-160, -200], [-160, -260]], [[-340, -260], "R1:1"], ["R1:2", "R2:1"], [[-340, -140], "ESP1:4"], ["R2:2", "G1:0"], ["ESP1:5", [-200, -120], "R3:1"], ["R3:2", "D1:A"], ["D1:K", "G2:0"]]);
})(typeof window !== "undefined" ? window : globalThis);
