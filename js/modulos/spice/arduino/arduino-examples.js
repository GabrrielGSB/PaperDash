/* =========================================================================
   SPICE Studio — arduino/arduino-examples.js
   Circuitos com Arduino (pasta Arduino dos Arquivos). O código e o .hex vêm de arduino-programs.js. Entram em SpiceTemplates.
========================================================================= */
(function (root) {
  "use strict";

  const need = (name, file) => root[name] || (typeof require === "function" ? require(file) : null);
  const S = need("SpiceSymbols", "../esquematico/spice-symbols.js"), Templates = need("SpiceTemplates", "../exemplos/spice-templates.js"), Programs = need("ArduinoPrograms", "./arduino-programs.js");
  if (!S || !Templates || !Programs) return;

  // O mesmo que marca, no editor, que o .hex é deste código
  const hash = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };

  /* parts: [id, tipo, x, y, campos] · wires: listas de pontos; um ponto é [x, y] ou "R1:2", o pino pelo nome */
  // program: { code, hex, symbols... }, o que vai no componente da placa (nos do ESP32, vem de ../esp32/esp32-examples.js)
  function example(id, title, description, parts, wires, kind = "arduino_uno", program = null, category = "Arduino") {
    const { code, hex, symbols } = Programs[id] || {}, board = program || { code, hex, hexOf: hash(code), symbols };
    const components = [
      { id: "SIM", kind: "sim_control", ...(kind === "arduino_mega" ? { x: -420, y: -160 } : { x: 0, y: { esp32_devkit: -260, esp32s3_devkit: -320 }[kind] || -240 }), rot: 0, ...S.SYMBOLS.sim_control.defaults, analysisType: "live" },
      { id: `${S.SYMBOLS[kind].prefix}1`, kind, x: 0, y: 0, rot: 0, ...(program ? S.SYMBOLS[kind].defaults : {}), ...board },
      ...parts.map(([ref, kind, x, y, fields]) => ({ id: ref, kind, x, y, rot: 0, ...S.SYMBOLS[kind].defaults, ...fields }))
    ];
    const at = (p) => {
      if (Array.isArray(p)) return p;
      const [ref, pin] = p.split(":"), found = S.getPinsWorld(components.find((c) => c.id === ref)).find((q) => q.name === pin);
      return [found.x, found.y];
    };
    Templates.TEMPLATES.push({ id, title, category, analysis: "tran", description, netlist: `* ${title}\n.tran 0.001 1 uic\n.end`, schematic: { components, wires: wires.map((points, i) => ({ id: `w${i + 1}`, points: points.map(at) })) } });
  }

  example("ard_blink", "Arduino: piscar um LED", "O primeiro programa de todo Arduino: um LED no pino 8, com um resistor de 220 Ω.", [
    ["R1", "resistor", 200, 20, { value: "220" }], ["D1", "led", 200, 120, {}], ["G1", "ground", 200, 180, {}]
  ], [["UNO1:D8", [200, -40], "R1:1"], ["R1:2", "D1:A"], ["D1:K", "G1:0"]]);

  example("ard_botao", "Arduino: botão e LED", "Clique na chave com a simulação rodando: cada aperto acende ou apaga o LED.", [
    ["SW1", "sw_man", 320, 140, {}], ["G2", "ground", 320, 200, {}], ["R1", "resistor", 200, -140, { value: "220" }], ["D1", "led", 320, -140, {}], ["G1", "ground", 320, -80, {}]
  ], [["UNO1:D2", [320, 80], "SW1:1"], ["SW1:2", "G2:0"], ["UNO1:D8", [200, -40], [200, -100]], ["R1:1", [200, -200], [320, -200], "D1:A"], ["D1:K", "G1:0"]]);

  example("ard_pwm", "Arduino: PWM com filtro RC", "Os pulsos do pino 9 viram uma tensão que sobe e desce, lida de volta no A0.", [
    ["R1", "resistor", 200, -20, { value: "1k" }], ["C1", "capacitor", 200, 100, { value: "10u" }], ["G1", "ground", 200, 160, {}], ["L1", "net_label", 260, 40, { name: "FILTRADO" }]
  ], [["UNO1:D9", "R1:1"], ["R1:2", [200, 40], "C1:1"], ["C1:2", "G1:0"], [[200, 40], [260, 40], [260, 220], [-160, 220], [-160, 20], "UNO1:A0"]]);

  example("ard_potenciometro", "Arduino: potenciômetro na Serial", "Dois resistores fazem o potenciômetro: mude os valores e veja a leitura mudar no Monitor Serial.", [
    ["R1", "resistor", -200, -80, { value: "3k" }], ["R2", "resistor", -200, 60, { value: "7k" }], ["G1", "ground", -200, 120, {}], ["L1", "net_label", -240, 20, { name: "CURSOR" }]
  ], [["UNO1:5V", "R1:1"], ["R1:2", "R2:1"], [[-240, 20], [-200, 20]], [[-200, 20], "UNO1:A0"], ["R2:2", "G1:0"]]);

  example("ard_lcd", "Arduino: texto no LCD 16×2", "Um texto, um coração desenhado pelo programa e o tempo desde o começo. Mude o R1 para ver o contraste mudar.", [
    ["LCD1", "lcd1602", 440, 360, {}], ["R1", "resistor", 320, 220, { value: "1k" }], ["G1", "ground", 240, 200, {}], ["G2", "ground", 640, 260, {}],
    ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", 300, 140, { name: "5V" }], ["L3", "net_label", 560, 220, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["LCD1:VSS", [280, 180]], ["LCD1:VDD", [300, 140]], ["LCD1:V0", "R1:2"], ["R1:1", [240, 180], "G1:0"], ["LCD1:RW", [360, 180], "R1:1"], ["LCD1:A", [560, 220]], ["LCD1:K", [580, 240], [640, 240], "G2:0"],
    ["UNO1:D12", [340, -120], "LCD1:RS"], ["UNO1:D11", [380, -100], "LCD1:E"], ["UNO1:D5", [480, 20], "LCD1:D4"], ["UNO1:D4", [500, 40], "LCD1:D5"], ["UNO1:D3", [520, 60], "LCD1:D6"], ["UNO1:D2", [540, 80], "LCD1:D7"]]);

  example("ard_servo", "Arduino: servo indo e voltando", "O pino 9 manda pulsos de 0,5 a 2,4 ms, e a largura deles diz o ângulo. Troque o delay e veja o servo não acompanhar.", [
    ["SERVO1", "servo", 320, 0, {}], ["G1", "ground", 200, 40, {}], ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", 180, -40, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["SERVO1:GND", [220, -20], [220, 40], "G1:0"], ["SERVO1:VCC", [180, 0], [180, -40]], ["UNO1:D9", [140, -60], [140, 20], "SERVO1:SIG"]]);

  example("ard_ultrassom", "Arduino: distância com o ultrassônico", "Com a simulação rodando, clique no sensor e arraste a distância: a medida aparece no Monitor Serial.", [
    ["SONAR1", "hcsr04", 340, 0, {}], ["G1", "ground", 220, 60, {}], ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", 220, -60, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["SONAR1:VCC", [220, -20], [220, -60]], ["SONAR1:GND", [220, 40], "G1:0"], ["UNO1:D10", [160, -80], [160, 0], "SONAR1:TRIG"], ["UNO1:D9", [140, -60], [140, 20], "SONAR1:ECHO"]]);

  example("ard_dht11", "Arduino: temperatura e umidade com o DHT11", "Com a simulação rodando, clique no sensor e mude os valores: a leitura aparece no Monitor Serial, a cada 2 segundos.", [
    ["DHT1", "dht11", 320, 80, {}], ["G1", "ground", 200, 120, {}], ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", 200, 20, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["DHT1:VCC", [200, 60], [200, 20]], ["DHT1:GND", [200, 100], "G1:0"], ["UNO1:D2", "DHT1:DATA"]]);

  example("ard_teclado", "Arduino: teclado 4×4", "Com a simulação rodando, segure as teclas com o mouse: cada uma aparece no Monitor Serial.", [
    ["KB1", "keypad4x4", 320, 0, {}]
  ], [["UNO1:D9", "KB1:R1"], ["UNO1:D8", "KB1:R2"], ["UNO1:D7", "KB1:R3"], ["UNO1:D6", "KB1:R4"], ["UNO1:D5", "KB1:C1"], ["UNO1:D4", "KB1:C2"], ["UNO1:D3", "KB1:C3"], ["UNO1:D2", "KB1:C4"]]);

  example("ard_lcd_i2c", "Arduino: LCD 16×2 com I2C", "O mesmo LCD de texto, com dois fios em vez de seis: SDA no A4 e SCL no A5.", [
    ["LCD1", "lcd_i2c", 120, 300, {}], ["G1", "ground", -60, 220, {}], ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", -200, 260, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["LCD1:GND", [-120, 220], "G1:0"], ["LCD1:VCC", [-200, 300], [-200, 260]], ["UNO1:A4", [-160, 100], [-160, 320], "LCD1:SDA"], ["UNO1:A5", [-140, 120], [-140, 340], "LCD1:SCL"]]);

  example("ard_oled", "Arduino: tela OLED", "Textos e uma bolinha que vai e volta, numa tela de 128×64 pontos com I2C.", [
    ["OLED1", "oled", 0, 300, {}], ["G1", "ground", -60, 200, {}], ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", -200, 260, { name: "5V" }]
  ], [["UNO1:5V", [-140, -120], [-140, -160]], ["OLED1:GND", [-120, 200], "G1:0"], ["OLED1:VCC", [-200, 300], [-200, 260]], ["UNO1:A5", [-140, 120], [-140, 320], "OLED1:SCL"], ["UNO1:A4", [-160, 100], [-160, 340], "OLED1:SDA"]]);

  example("ard_nano", "Arduino Nano: luz de noite", "O A7, que o Uno não tem, lê a luz num sensor (LDR). Aumente o R1, como se escurecesse: o LED do D3 acende mais.", [
    ["R1", "resistor", -200, -40, { value: "10k" }], ["R2", "resistor", -200, 120, { value: "10k" }], ["G1", "ground", -200, 180, {}], ["R3", "resistor", 200, 100, { value: "220" }], ["D1", "led", 200, 200, {}], ["G2", "ground", 200, 260, {}], ["L1", "net_label", -140, 20, { name: "5V" }], ["L2", "net_label", -200, -100, { name: "5V" }]
  ], [["NANO1:5V", [-140, 80], [-140, 20]], ["R1:1", [-200, -100]], ["R1:2", "R2:1"], [[-200, 60], "NANO1:A7"], ["R2:2", "G1:0"], ["NANO1:D3", [200, 40], "R3:1"], ["R3:2", "D1:A"], ["D1:K", "G2:0"]], "arduino_nano");

  // Oito LEDs em cima da placa; os fios se abrem para os lados, sem se cruzar
  const leds = Array.from({ length: 8 }, (_, i) => ({ i, x: -300 + 60 * i, turn: -280 - 20 * Math.min(i, 7 - i) }));
  example("ard_mega", "Arduino Mega: LEDs em sequência", "Oito LEDs nos pinos 22 a 29, um de cada vez. O A15 diz a velocidade: aumente o R9 para ir mais rápido.", [
    ...leds.flatMap(({ i, x }) => [[`R${i + 1}`, "resistor", x, -420, { value: "220" }], [`D${i + 1}`, "led", x, -520, { rot: 180, hideValue: true }]]), ["G1", "ground", 180, -560, {}],
    ["R9", "resistor", -280, 120, { value: "10k" }], ["R10", "resistor", -280, 280, { value: "10k" }], ["G2", "ground", -280, 340, {}], ["L1", "net_label", -240, -220, { name: "5V" }], ["L2", "net_label", -280, 60, { name: "5V" }]
  ], [
    ...leds.flatMap(({ i, x, turn }) => [[`MEGA1:D${22 + i}`, [-160 + 20 * i, turn], [x, turn], `R${i + 1}:2`], [`R${i + 1}:1`, `D${i + 1}:A`], [`D${i + 1}:K`, [x, -580]]]), [[-300, -580], [180, -580], "G1:0"],
    ["MEGA1:5V", [-240, -200], [-240, -220]], [[-280, 60], "R9:1"], ["R9:2", "R10:1"], [[-280, 200], "MEGA1:A15"], ["R10:2", "G2:0"]
  ], "arduino_mega");

  example("ard_cofre", "Arduino: cofre com senha", "Teclado, tela e servo juntos. Com a simulação rodando, digite 1 2 3 4 e aperte #: o servo abre a porta por 3 segundos.", [
    ["KB1", "keypad4x4", 320, 0, {}], ["SERVO1", "servo", 320, -180, {}], ["OLED1", "oled", 0, 300, {}], ["G1", "ground", -60, 200, {}], ["G2", "ground", 220, -140, {}],
    ["L1", "net_label", -140, -160, { name: "5V" }], ["L2", "net_label", -200, 260, { name: "5V" }], ["L3", "net_label", 180, -220, { name: "5V" }]
  ], [["UNO1:D9", "KB1:R1"], ["UNO1:D8", "KB1:R2"], ["UNO1:D7", "KB1:R3"], ["UNO1:D6", "KB1:R4"], ["UNO1:D5", "KB1:C1"], ["UNO1:D4", "KB1:C2"], ["UNO1:D3", "KB1:C3"], ["UNO1:D2", "KB1:C4"],
    ["UNO1:D10", [140, -80], [140, -160], "SERVO1:SIG"], ["SERVO1:VCC", [180, -180], [180, -220]], ["SERVO1:GND", [220, -200], "G2:0"],
    ["UNO1:5V", [-140, -120], [-140, -160]], ["OLED1:GND", [-120, 200], "G1:0"], ["OLED1:VCC", [-200, 300], [-200, 260]], ["UNO1:A5", [-140, 120], [-140, 320], "OLED1:SCL"], ["UNO1:A4", [-160, 100], [-160, 340], "OLED1:SDA"]]);

  root.ArduinoExamples = { hash, example };
})(typeof window !== "undefined" ? window : globalThis);
