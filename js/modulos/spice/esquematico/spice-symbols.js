/* =========================================================================
   SPICE Studio — spice-symbols.js
   Catálogo paramétrico de símbolos (grade normalizada GRID = 20px) +
   matemática única de pinos usada tanto no desenho quanto no netlist.
   Exposto em window.SpiceSymbols (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const GRID = 20;

  function snapToGrid(v) {
    return (Math.round(v / GRID) * GRID) || 0;
  }

  // Transformação afim única — usada TANTO para desenhar quanto para extrair o netlist.
  function pinToWorld(comp, pin) {
    let x = pin.x;
    let y = pin.y;
    if (comp.flipX) x = -x;
    if (comp.flipY) y = -y;
    const r = ((comp.rot || 0) % 360 + 360) % 360;
    let rx = x, ry = y;
    if (r === 90) { rx = -y; ry = x; }
    else if (r === 180) { rx = -x; ry = -y; }
    else if (r === 270) { rx = y; ry = -x; }
    return { x: comp.x + rx, y: comp.y + ry };
  }

  // O contrário: um ponto do esquemático, nas coordenadas do símbolo
  function worldToPin(comp, w) {
    const r = ((comp.rot || 0) % 360 + 360) % 360, dx = w.x - comp.x, dy = w.y - comp.y;
    const [x, y] = r === 90 ? [dy, -dx] : r === 180 ? [-dx, -dy] : r === 270 ? [-dy, dx] : [dx, dy];
    return { x: comp.flipX ? -x : x, y: comp.flipY ? -y : y };
  }

  // Arduino Uno: digitais à direita, alimentação e analógicos à esquerda. A luz do pino 13 fica perto dele
  const UNO_PINS = [
    ...Array.from({ length: 14 }, (_, i) => ({ name: `D${13 - i}`, x: 100, y: -140 + i * 20 })),
    ...["VIN", "5V", "3V3", "GND", "AREF", "RESET"].map((name, i) => ({ name, x: -100, y: -140 + i * 20 })),
    ...Array.from({ length: 6 }, (_, i) => ({ name: `A${i}`, x: -100, y: 20 + i * 20 }))
  ];
  // Arduino Nano, com os 30 pinos nos lugares da placa, vista de cima com o USB no alto. Os dois GND e os dois RESET são o mesmo fio
  const NANO_PINS = [["D13", "3V3", "AREF", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "5V", "RESET", "GND", "VIN"], ["D12", "D11", "D10", "D9", "D8", "D7", "D6", "D5", "D4", "D3", "D2", "GND", "RESET", "D0", "D1"]]
    .flatMap((side, k) => side.map((name, i) => ({ name, x: k ? 80 : -80, y: -140 + i * 20 })));
  // Arduino Mega: de um lado a alimentação e os analógicos, do outro os digitais de 0 a 21; do 22 ao 37 em cima, e do 38 ao 53 embaixo
  const MEGA_PINS = [
    ...["VIN", "5V", "3V3", "GND", "AREF", "RESET", ...Array.from({ length: 16 }, (_, i) => `A${i}`)].map((name, i) => ({ name, x: -200, y: -220 + i * 20 })),
    ...Array.from({ length: 22 }, (_, i) => ({ name: `D${i < 14 ? 13 - i : i}`, x: 200, y: -220 + i * 20 })),
    ...Array.from({ length: 32 }, (_, i) => ({ name: `D${22 + i}`, x: -160 + (i % 16) * 20, y: i < 16 ? -260 : 240 }))
  ];
  // ESP32 DevKit V1 de 30 pinos, vista de cima com a antena no alto. VP, VN, D34 e D35 só leem: uma seta depois do nome
  const ESP32_PINS = [["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"], ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"]]
    .flatMap((side, k) => side.map((name, i) => ({ name, x: k ? 100 : -100, y: -140 + i * 20 })));
  // ESP32-S3-DevKitC-1, com 22 pinos de cada lado. Os nomes são os números dos GPIO, como na placa; os 3V3 e os GND são o mesmo fio
  const ESP32S3_PINS = ["3V3 3V3 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V GND", "GND TX RX 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 GND GND"]
    .flatMap((side, k) => side.split(" ").map((name, i) => ({ name, x: k ? 100 : -100, y: -200 + i * 20 })));
  const ESP32S3_CODE = `// Acende o LED RGB da placa em vermelho, verde e azul
void setup() {
}

void loop() {
  rgbLedWrite(RGB_BUILTIN, 64, 0, 0);
  delay(1000);
  rgbLedWrite(RGB_BUILTIN, 0, 64, 0);
  delay(1000);
  rgbLedWrite(RGB_BUILTIN, 0, 0, 64);
  delay(1000);
}
`;
  const boardText = (y, size, text) => `<text x="0" y="${y}" font-size="${size}" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">${text}</text>`;
  const boardLegs = (pins) => `<path d="${pins.map(p => `M${p.x} ${p.y} H${Math.sign(p.x) * 80}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${pins.map(p => `<text x="${Math.sign(p.x) * 75}" y="${p.y + 3}" font-size="9" text-anchor="${p.x > 0 ? "end" : "start"}" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`;
  const gpioRange = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const ESP32_LAMP = "M40 80 H48", ESP32_INPUTS = ["VP", "VN", "D34", "D35"];
  // Sensor de toque: solto, um alvo; tocado, o alvo enche e abre anéis
  const drawTouch = (on) => `<path d="M0 40 V20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><g class="pad-key${on ? " is-down" : ""}"><rect x="-30" y="-34" width="60" height="54" rx="8" fill="currentColor" fill-opacity="${on ? 0.3 : 0.08}" stroke="currentColor" stroke-width="2"/>${on
    ? '<circle cx="0" cy="-7" r="8" fill="currentColor"/><circle cx="0" cy="-7" r="14" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="-7" r="21" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.6"/>'
    : '<circle cx="0" cy="-7" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="-7" r="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.35"/>'}</g>`;
  const MEGA_LAMP = "M126 -220 H134";
  const NANO_LAMP = "M-4 -96 H4";
  // LCD 16×2, com os 16 pinos na ordem da placa de verdade
  const LCD_PINS = ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"].map((name, i) => ({ name, x: -160 + i * 20, y: -80 }));
  const SERVO_PINS = ["GND", "VCC", "SIG"].map((name, i) => ({ name, x: -80, y: -20 + i * 20 })); // marrom, vermelho e laranja
  const SONAR_PINS = ["VCC", "TRIG", "ECHO", "GND"].map((name, i) => ({ name, x: -80, y: -20 + i * 20 }));
  const DHT_PINS = ["VCC", "DATA", "GND"].map((name, i) => ({ name, x: -80, y: -20 + i * 20 }));
  const PAD_PINS = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"].map((name, i) => ({ name, x: -100, y: -60 + i * 20 }));
  const PAD_KEYS = [..."123A456B789C*0#D"].map((text, k) => ({ text, x: -50 + (k & 3) * 34, y: -56 + (k >> 2) * 34, size: 30 }));
  // down: as teclas apertadas, de 0 a 15
  const drawPad = (down = []) => `<rect x="-80" y="-66" width="172" height="152" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="${PAD_PINS.map(p => `M-100 ${p.y} H-80`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${PAD_PINS.map(p => `<text x="-75" y="${p.y + 3}" font-size="8.5" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}${PAD_KEYS.map(({ text, x, y, size }, k) => `<g class="pad-key${down.includes(k) ? " is-down" : ""}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="5" fill="currentColor" fill-opacity="${down.includes(k) ? 0.75 : 0.1}" stroke="currentColor" stroke-width="1.5"/><text x="${x + size / 2}" y="${y + size / 2 + 5}" font-size="14" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">${text}</text></g>`).join("")}`;
  const I2C_PINS = (names, x) => names.map((name, i) => ({ name, x, y: -20 + i * 20 }));
  const LCD_I2C_PINS = I2C_PINS(["GND", "VCC", "SDA", "SCL"], -240), OLED_PINS = I2C_PINS(["GND", "VCC", "SCL", "SDA"], -120);
  // A troca de endereço, que na placa é uma solda, deixa pôr dois displays iguais no mesmo barramento
  const address = (usual, other) => ({ knobs: [], check: { key: "other", label: `Endereço 0x${other.toString(16).toUpperCase()}` }, addressOf: (c) => (c.other ? other : usual), summary: (k) => `0x${(k.other ? other : usual).toString(16).toUpperCase()}` });
  const drawLegs = (pins, to) => `<path d="${pins.map(p => `M${p.x} ${p.y} H${to}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${pins.map(p => `<text x="${to + 5}" y="${p.y + 3}" font-size="8.5" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`;
  const ESP32_CODE = `// Pisca o LED da placa, no D2
void setup() {
  pinMode(2, OUTPUT);
}

void loop() {
  digitalWrite(2, HIGH);
  delay(500);
  digitalWrite(2, LOW);
  delay(500);
}
`;
  const UNO_LAMP = "M26 -140 H34";
  const UNO_CODE = `// Pisca o LED do pino 13
void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`;

  // Catálogo em ordem exata de pinos do SPICE (todos em múltiplos inteiros de GRID = 20).
  const SYMBOLS = {
    resistor: {
      kind: "resistor", label: "Resistor", prefix: "R", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "1k" },
      fields: ["value", "tc", "rtemp"],
      currentHint: "@{id}[i]",
      svgBody: `<path d="M0 -40 V-24 L-9 -19 L9 -11 L-9 -3 L9 5 L-9 13 L9 21 L0 24 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    capacitor: {
      kind: "capacitor", label: "Capacitor", prefix: "C", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "1u" },
      fields: ["value", "ic"],
      currentHint: "@{id}[i]",
      svgBody: `<path d="M0 -40 V-6 M-16 -6 H16 M-16 6 H16 M0 6 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    inductor: {
      kind: "inductor", label: "Indutor", prefix: "L", category: "Passivos",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { value: "100u" },
      fields: ["value", "ic", "rser"],
      currentHint: "i({id})",
      svgBody: `<path d="M0 -40 V-24 A6 6 0 0 1 0 -12 A6 6 0 0 1 0 0 A6 6 0 0 1 0 12 A6 6 0 0 1 0 24 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    vsource: {
      kind: "vsource", label: "Fonte de Tensão", prefix: "V", category: "Fontes",
      pins: [{ name: "+", x: 0, y: -40 }, { name: "-", x: 0, y: 40 }],
      defaults: { value: "DC 5" },
      fields: ["value"],
      currentHint: "i({id})",
      svgBody: `<circle cx="0" cy="0" r="18" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M0 -40 V-18 M0 18 V40 M-5 -8 H5 M0 -13 V-3 M-5 9 H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    isource: {
      kind: "isource", label: "Fonte de Corrente", prefix: "I", category: "Fontes",
      pins: [{ name: "+", x: 0, y: -40 }, { name: "-", x: 0, y: 40 }],
      defaults: { value: "DC 1m" },
      fields: ["value"],
      currentHint: null,
      svgBody: `<circle cx="0" cy="0" r="18" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M0 -40 V-18 M0 18 V40 M0 -10 V10 M-5 4 L0 10 L5 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    diode: {
      kind: "diode", label: "Diodo", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "D_IDEAL" },
      fields: ["model"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-12 10 H12 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    // Acende na simulação em tempo real, na cor escolhida para ele (vermelho, sem cor)
    led: {
      kind: "led", label: "LED", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "LED_GEN" },
      fields: ["model"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-12 10 H12 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M-14 -4 L-22 4 M-22 0 V4 H-18 M-11 3 L-19 11 M-19 7 V11 H-15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    zener: {
      kind: "zener", label: "Diodo Zener", prefix: "D", category: "Semicondutores",
      pins: [{ name: "A", x: 0, y: -40 }, { name: "K", x: 0, y: 40 }],
      defaults: { model: "DZ_5V1" },
      fields: ["model", "bv"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M0 -40 V-10 M-12 -10 H12 L0 10 Z M-16 6 L-12 10 H12 L16 14 M0 10 V40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    },
    bjt_npn: {
      kind: "bjt_npn", label: "BJT NPN", prefix: "Q", category: "Semicondutores",
      // Ordem SPICE: [C, B, E]
      pins: [{ name: "C", x: 20, y: -40 }, { name: "B", x: -40, y: 0 }, { name: "E", x: 20, y: 40 }],
      defaults: { model: "NPN_GEN" },
      fields: ["model"],
      currentHint: "@{id}[ic]",
      svgBody: `<path d="M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M10 23 L19 23 L14 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    bjt_pnp: {
      kind: "bjt_pnp", label: "BJT PNP", prefix: "Q", category: "Semicondutores",
      // Ordem SPICE: [C, B, E]
      pins: [{ name: "C", x: 20, y: 40 }, { name: "B", x: -40, y: 0 }, { name: "E", x: 20, y: -40 }],
      defaults: { model: "PNP_GEN" },
      fields: ["model"],
      currentHint: "@{id}[ic]",
      svgBody: `<path d="M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M-1 -14 L-9 -8 L0 -6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    mos_n: {
      kind: "mos_n", label: "MOSFET N", prefix: "M", category: "Semicondutores",
      // Ordem SPICE: [D, G, S] (bulk B amarrado a S no netlist-gen)
      pins: [{ name: "D", x: 20, y: -40 }, { name: "G", x: -40, y: 0 }, { name: "S", x: 20, y: 40 }],
      defaults: { model: "NMOS_GEN", W: "100u", L: "1u" },
      fields: ["model", "W", "L"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    mos_p: {
      kind: "mos_p", label: "MOSFET P", prefix: "M", category: "Semicondutores",
      // Ordem SPICE: [D, G, S]
      pins: [{ name: "D", x: 20, y: 40 }, { name: "G", x: -40, y: 0 }, { name: "S", x: 20, y: -40 }],
      defaults: { model: "PMOS_GEN", W: "100u", L: "1u" },
      fields: ["model", "W", "L"],
      currentHint: "@{id}[id]",
      svgBody: `<path d="M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    },
    sw_v: {
      kind: "sw_v", label: "Chave SW", prefix: "S", category: "Controle",
      // Ordem SPICE: [n+, n-, nc+, nc-]
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { model: "SWMOD", Vt: "2.5", Vh: "0.1", Ron: "0.05", Roff: "1e6" },
      fields: ["Vt", "Vh", "Ron", "Roff"],
      currentHint: "@{id}[i]",
      svgBody: `<rect x="-24" y="-24" width="52" height="48" rx="4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="M20 -40 V-14 L8 12 M20 14 V40 M-40 -20 H-24 M-40 20 H-24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    e_src: {
      kind: "e_src", label: "VCVS (E)", prefix: "E", category: "Controle",
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { gain: "10" },
      fields: ["gain"],
      currentHint: "i({id})",
      svgBody: `<polygon points="20,-20 40,0 20,20 0,0" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M20 -40 V-20 M20 20 V40 M-40 -20 H-12 M-40 20 H-12" fill="none" stroke="currentColor" stroke-width="2"/>`
    },
    g_src: {
      kind: "g_src", label: "VCCS (G)", prefix: "G", category: "Controle",
      pins: [
        { name: "n+", x: 20, y: -40 }, { name: "n-", x: 20, y: 40 },
        { name: "nc+", x: -40, y: -20 }, { name: "nc-", x: -40, y: 20 }
      ],
      defaults: { gain: "1m" },
      fields: ["gain"],
      currentHint: null,
      svgBody: `<polygon points="20,-20 40,0 20,20 0,0" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M20 -40 V-20 M20 20 V40 M20 -8 V8 M15 3 L20 8 L25 3 M-40 -20 H-12 M-40 20 H-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    opamp_ideal: {
      kind: "opamp_ideal", label: "Amp-Op Ideal", prefix: "X", category: "Analógico",
      // Ordem SPICE: [in+, in-, out]
      pins: [{ name: "in+", x: -40, y: -20 }, { name: "in-", x: -40, y: 20 }, { name: "out", x: 40, y: 0 }],
      defaults: { subckt: "PD_OPAMP_IDEAL" },
      fields: ["subckt"],
      currentHint: null,
      svgBody: `<polygon points="-24,-32 -24,32 28,0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        <path d="M-40 -20 H-24 M-40 20 H-24 M28 0 H40 M-18 -16 H-10 M-14 -20 V-12 M-18 16 H-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    transformer: {
      kind: "transformer", label: "Transformador", prefix: "K", category: "Passivos",
      pins: [
        { name: "p1", x: -20, y: -40 }, { name: "p2", x: -20, y: 40 },
        { name: "s1", x: 20, y: -40 }, { name: "s2", x: 20, y: 40 }
      ],
      defaults: { L1: "10m", L2: "10m", k: "0.99" },
      fields: ["L1", "L2", "k"],
      currentHint: null,
      svgBody: `<path d="M-20 -40 V-24 A6 6 0 0 1 -20 -12 A6 6 0 0 1 -20 0 A6 6 0 0 1 -20 12 A6 6 0 0 1 -20 24 V40
        M20 -40 V-24 A6 6 0 0 0 20 -12 A6 6 0 0 0 20 0 A6 6 0 0 0 20 12 A6 6 0 0 0 20 24 V40
        M-3 -24 V24 M3 -24 V24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    // Chave que se abre e fecha com um clique, também com a simulação em tempo real rodando
    sw_man: {
      kind: "sw_man", label: "Chave Manual", prefix: "SW", category: "Controle",
      pins: [{ name: "1", x: 0, y: -40 }, { name: "2", x: 0, y: 40 }],
      defaults: { closed: false },
      fields: ["closed"],
      currentHint: "@r{id}[i]",
      svgBody: `<path d="M0 -40 V-17 M0 17 V40 M-2 14 L-16 -13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="-15" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="15" r="3" fill="none" stroke="currentColor" stroke-width="2"/>`,
      svgClosed: `<path d="M0 -40 V-17 M0 17 V40 M0 12 V-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="-15" r="3" fill="currentColor" stroke="currentColor" stroke-width="2"/><circle cx="0" cy="15" r="3" fill="currentColor" stroke="currentColor" stroke-width="2"/>`
    },
    // O programa roda num processador emulado (js/modulos/spice/arduino). Um por esquemático, e só na análise em tempo real
    arduino_uno: {
      kind: "arduino_uno", label: "Arduino Uno", prefix: "UNO", category: "Microcontroladores",
      board: "uno", folder: "arduino", // a placa, para o compilador (server/arduino_bridge.py) e o emulador (arduino/avr-chips.js)
      i2c: ["a4", "a5"],
      pins: UNO_PINS,
      defaults: { code: UNO_CODE },
      fields: [],
      currentHint: null,
      labelOffset: { x: 0, y: -166, anchor: "middle" },
      lamp: UNO_LAMP,
      svgBody: `<rect x="-80" y="-160" width="160" height="300" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="${UNO_PINS.map(p => `M${p.x} ${p.y} H${Math.sign(p.x) * 80}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="-22" y="-60" width="44" height="120" rx="4" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${UNO_LAMP}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/><text x="0" y="96" font-size="13" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">UNO</text>${UNO_PINS.map(p => `<text x="${Math.sign(p.x) * 74}" y="${p.y + 3}" font-size="9" text-anchor="${p.x > 0 ? "end" : "start"}" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    // O mesmo chip do Uno, numa placa menor, com as entradas A6 e A7 a mais
    arduino_nano: {
      kind: "arduino_nano", label: "Arduino Nano", prefix: "NANO", category: "Microcontroladores",
      board: "nano", folder: "arduino",
      i2c: ["a4", "a5"],
      analogOnly: ["A6", "A7"],
      pins: NANO_PINS,
      defaults: { code: UNO_CODE },
      fields: [],
      currentHint: null,
      labelOffset: { x: 0, y: -182, anchor: "middle" },
      bounds: { minX: -80, minY: -174, maxX: 80, maxY: 156 },
      lamp: NANO_LAMP,
      svgBody: `<rect x="-60" y="-156" width="120" height="312" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-15" y="-174" width="30" height="42" rx="3" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${NANO_PINS.map(p => `M${p.x} ${p.y} H${Math.sign(p.x) * 60}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M0 -44 L22 -22 L0 0 L-22 -22 Z" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="${NANO_LAMP}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/><text x="0" y="66" font-size="13" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">NANO</text>${NANO_PINS.map(p => `<text x="${Math.sign(p.x) * 55}" y="${p.y + 3}" font-size="9" text-anchor="${p.x > 0 ? "end" : "start"}" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    // Outro chip, o ATmega2560: 54 pinos digitais, 16 analógicos e mais memória
    arduino_mega: {
      kind: "arduino_mega", label: "Arduino Mega 2560", prefix: "MEGA", category: "Microcontroladores",
      board: "mega", folder: "arduino",
      i2c: ["d20", "d21"],
      pins: MEGA_PINS,
      defaults: { code: UNO_CODE },
      fields: [],
      currentHint: null,
      labelOffset: { x: -190, y: -244, anchor: "end" },
      lamp: MEGA_LAMP,
      svgBody: `<rect x="-180" y="-240" width="360" height="460" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="${MEGA_PINS.map(p => (Math.abs(p.x) === 200 ? `M${p.x} ${p.y} H${Math.sign(p.x) * 180}` : `M${p.x} ${p.y} V${p.y < 0 ? -240 : 220}`)).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="-46" y="-66" width="92" height="92" rx="4" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${MEGA_LAMP}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/><text x="0" y="66" font-size="15" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">MEGA 2560</text>${MEGA_PINS.map(p => (Math.abs(p.x) === 200 ? `<text x="${Math.sign(p.x) * 174}" y="${p.y + 3}" font-size="9" text-anchor="${p.x > 0 ? "end" : "start"}" fill="currentColor" font-family="monospace">${p.name}</text>` : `<text x="${p.x}" y="${p.y < 0 ? -228 : 213}" font-size="8.5" text-anchor="middle" fill="currentColor" font-family="monospace">${p.name}</text>`)).join("")}`
    },
    /* Outra família, com o emulador em vendor/esp32 e as mesmas janelas do Arduino. esp: usa js/modulos/spice/esp32 · io: os pinos que o
       programa comanda · led: a luz da placa · lampRgb: o LED colorido dela · usb, reset, serial: que pinos são · straps: [pino, em alto?, aviso]
       dos que decidem como a placa começa · wire: exemplo de pinos para o I2C. inputOnly e touch são os de esp32/esp32-chips.js */
    esp32_devkit: {
      kind: "esp32_devkit", label: "ESP32 DevKit V1 (30 pinos)", prefix: "ESP", category: "Microcontroladores", folder: "esp32",
      board: "esp32", esp: true,
      io: /^(D\d+|VP|VN|[TR]X\d)$/,
      led: "d2", lampColor: "#3b82f6",
      inputOnly: ["vp", "vn", "d34", "d35"],
      touch: ["d2", "d4", "d12", "d13", "d14", "d15", "d27", "d32", "d33"],
      usb: "VIN", reset: "EN", serial: ["TX0", "RX0"], wire: "D21 e o D22",
      straps: [["D12", true, "O D12 está ligado direto aos 3,3 V: em alto ao ligar, a placa não começa."], ["D2", true, "O D2 está ligado direto aos 3,3 V: assim a placa não pode ser gravada."], ["D15", false, "O D15 está ligado direto ao terra: as mensagens de início somem."]],
      pins: ESP32_PINS,
      defaults: { code: ESP32_CODE },
      fields: [],
      currentHint: null,
      labelOffset: { x: 0, y: -180, anchor: "middle" },
      bounds: { minX: -100, minY: -172, maxX: 100, maxY: 168 },
      lamp: ESP32_LAMP,
      svgBody: `<path d="M-40 -156 H-74 A6 6 0 0 0 -80 -150 V150 A6 6 0 0 0 -74 156 H74 A6 6 0 0 0 80 150 V-150 A6 6 0 0 0 74 -156 H40" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-40" y="-172" width="80" height="116" rx="3" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-width="1.5"/><path d="M-30 -146 V-162 H-18 V-150 H-6 V-162 H6 V-150 H18 V-162 H30 V-150" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="-34" y="-138" width="68" height="76" rx="2" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>${[[-98, 15, "ESP32"], [-84, 8.5, "WROOM-32"], [20, 12, "DEVKIT V1"]].map(([y, size, text]) => `<text x="0" y="${y}" font-size="${size}" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">${text}</text>`).join("")}<rect x="-15" y="136" width="30" height="32" rx="3" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${ESP32_PINS.map(p => `M${p.x} ${p.y} H${Math.sign(p.x) * 80}`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="${ESP32_PINS.filter(p => ESP32_INPUTS.includes(p.name)).map(p => `M-54 ${p.y - 3.5} L-47 ${p.y} L-54 ${p.y + 3.5} Z`).join(" ")}" fill="currentColor" fill-opacity="0.7"/><path d="${ESP32_LAMP}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/>${ESP32_PINS.map(p => `<text x="${Math.sign(p.x) * 75}" y="${p.y + 3}" font-size="9" text-anchor="${p.x > 0 ? "end" : "start"}" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    esp32s3_devkit: {
      kind: "esp32s3_devkit", label: "ESP32-S3-DevKitC-1 (44 pinos)", prefix: "ESP", category: "Microcontroladores", folder: "esp32",
      board: "esp32s3", esp: true,
      io: /^(\d+|[TR]X)$/,
      inputOnly: [],
      touch: gpioRange(1, 14),
      usb: "5V", reset: "RST", serial: ["TX", "RX"], wire: "8 e o 9",
      straps: [["0", false, "O GPIO 0 está ligado direto ao terra: ao ligar, a placa espera uma gravação e o programa não roda."], ["45", true, "O GPIO 45 está ligado direto aos 3,3 V: em alto ao ligar, a memória fica com 1,8 V e a placa não começa."]],
      pins: ESP32S3_PINS,
      defaults: { code: ESP32S3_CODE },
      fields: [],
      currentHint: null,
      labelOffset: { x: 0, y: -240, anchor: "middle" },
      bounds: { minX: -100, minY: -232, maxX: 100, maxY: 248 },
      lampRgb: "M32 100 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 Z",
      svgBody: `<path d="M-40 -216 H-74 A6 6 0 0 0 -80 -210 V230 A6 6 0 0 0 -74 236 H74 A6 6 0 0 0 80 230 V-210 A6 6 0 0 0 74 -216 H40" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-40" y="-232" width="80" height="116" rx="3" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-width="1.5"/><path d="M-30 -206 V-222 H-18 V-210 H-6 V-222 H6 V-210 H18 V-222 H30 V-210" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="-34" y="-198" width="68" height="76" rx="2" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>${boardText(-158, 13, "ESP32-S3")}${boardText(-144, 8.5, "WROOM-1")}${boardText(12, 12, "DEVKITC-1")}${[-38, 12].map((x) => `<rect x="${x}" y="216" width="26" height="32" rx="3" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>`).join("")}<rect x="28" y="90" width="20" height="20" rx="3" fill="#0f172a" stroke="currentColor" stroke-width="1.5"/><circle cx="38" cy="100" r="6" fill="none" stroke="#94a3b8" stroke-width="1.5"/><text x="38" y="121" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui, sans-serif">RGB</text>${boardLegs(ESP32S3_PINS)}`
    },
    // Uma placa de metal num pino do ESP32 que sente o toque. down: há um dedo nela, só com a simulação rodando
    touch_pad: {
      kind: "touch_pad", label: "Sensor de toque", prefix: "TOQUE", category: "Microcontroladores", folder: "esp32",
      pins: [{ name: "T", x: 0, y: 40 }],
      defaults: {},
      fields: [],
      currentHint: null,
      part: true,
      keys: [{ text: "", x: -30, y: -34, size: 60 }],
      labelOffset: { x: 0, y: -44, anchor: "middle" },
      bounds: { minX: -30, minY: -34, maxX: 30, maxY: 40 },
      draw: (c) => drawTouch(!!c.down?.length),
      svgBody: drawTouch(false)
    },
    // Os pontos são desenhados por js/modulos/spice/arduino/pecas/lcd-view.js, com o Arduino rodando
    lcd1602: {
      kind: "lcd1602", label: "LCD 16×2", prefix: "LCD", category: "Microcontroladores",
      pins: LCD_PINS,
      defaults: {},
      fields: [],
      currentHint: null,
      part: true, // sem valor para editar
      labelOffset: { x: -10, y: -90, anchor: "middle" },
      bounds: { minX: -190, minY: -80, maxX: 170, maxY: 70 },
      svgBody: `<rect x="-190" y="-64" width="360" height="134" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-168" y="-34" width="316" height="84" rx="5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${LCD_PINS.map(p => `M${p.x} -80 V-64`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${LCD_PINS.map(p => `<text x="${p.x}" y="-49" font-size="8.5" text-anchor="middle" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    // O braço é desenhado por js/modulos/spice/arduino/pecas/servo-view.js; o tracejado é o do símbolo parado
    servo: {
      kind: "servo", label: "Servo", prefix: "SERVO", category: "Microcontroladores",
      pins: SERVO_PINS,
      defaults: {},
      fields: [],
      currentHint: null,
      part: true,
      labelOffset: { x: 0, y: -66, anchor: "middle" },
      bounds: { minX: -80, minY: -56, maxX: 90, maxY: 54 },
      svgBody: `<path d="M-46 -20 H-60 V20 H-46 M66 -20 H80 V20 H66" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="-46" y="-30" width="112" height="60" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="${SERVO_PINS.map(p => `M-80 ${p.y} H-46`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="30" cy="0" r="15" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><g class="servo-still"><path d="M21 6 L26.500 -46 Q30 -50 33.500 -46 L39 6 Q30 10 21 6 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.5"/><circle cx="30" cy="0" r="3" fill="currentColor"/></g>${SERVO_PINS.map(p => `<text x="-41" y="${p.y + 3}" font-size="8.5" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    // distance: em cm; clear: nada na frente
    hcsr04: {
      kind: "hcsr04", label: "Ultrassônico HC-SR04", prefix: "SONAR", category: "Microcontroladores",
      pins: SONAR_PINS,
      defaults: { distance: 50, clear: false },
      // O que se ajusta com a simulação rodando, e como aparece embaixo da peça
      knobs: [{ key: "distance", label: "Distância", unit: "cm", min: 2, max: 400, value: 50 }],
      check: { key: "clear", label: "Nada na frente" },
      summary: (k) => (k.clear ? "Nada na frente" : `${k.distance} cm`),
      fields: [],
      currentHint: null,
      part: true,
      labelOffset: { x: 20, y: -44, anchor: "middle" },
      valueOffset: { x: 20, y: 66, anchor: "middle" },
      bounds: { minX: -80, minY: -34, maxX: 100, maxY: 54 },
      svgBody: `<rect x="-60" y="-34" width="160" height="88" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="${SONAR_PINS.map(p => `M-80 ${p.y} H-60`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${[["T", 14], ["R", 66]].map(([name, x]) => `<circle cx="${x}" cy="6" r="22" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2"/><circle cx="${x}" cy="6" r="15" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2.5"/><text x="${x}" y="45" font-size="10" font-weight="700" text-anchor="middle" fill="currentColor" font-family="monospace">${name}</text>`).join("")}${SONAR_PINS.map(p => `<text x="-55" y="${p.y + 3}" font-size="8.5" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    dht11: {
      kind: "dht11", label: "Temperatura e umidade DHT11", prefix: "DHT", category: "Microcontroladores",
      pins: DHT_PINS,
      defaults: { temperature: 25, humidity: 60 },
      knobs: [{ key: "temperature", label: "Temperatura", unit: "°C", min: 0, max: 50, value: 25 }, { key: "humidity", label: "Umidade", unit: "%", min: 20, max: 90, value: 60 }],
      summary: (k) => `${k.temperature} °C, ${k.humidity}%`,
      fields: [],
      currentHint: null,
      part: true,
      labelOffset: { x: 0, y: -46, anchor: "middle" },
      valueOffset: { x: 0, y: 48, anchor: "middle" },
      bounds: { minX: -80, minY: -36, maxX: 60, maxY: 36 },
      svgBody: `<rect x="-60" y="-36" width="120" height="72" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="${DHT_PINS.map(p => `M-80 ${p.y} H-60`).join(" ")}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="-18" y="-27" width="68" height="54" rx="4" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/><path d="${[-17, -6, 5, 16].map(y => [-10, 9, 28].map(x => `M${x} ${y} h13`).join(" ")).join(" ")}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-opacity="0.6"/>${DHT_PINS.map(p => `<text x="-55" y="${p.y + 3}" font-size="8.5" fill="currentColor" font-family="monospace">${p.name}</text>`).join("")}`
    },
    // down: teclas apertadas com o mouse, só com a simulação rodando
    keypad4x4: {
      kind: "keypad4x4", label: "Teclado 4×4", prefix: "KB", category: "Microcontroladores",
      pins: PAD_PINS,
      defaults: {},
      fields: [],
      currentHint: null,
      part: true,
      keys: PAD_KEYS,
      labelOffset: { x: 6, y: -76, anchor: "middle" },
      bounds: { minX: -100, minY: -66, maxX: 92, maxY: 86 },
      draw: (c) => drawPad(c.down),
      svgBody: drawPad()
    },
    // As telas são desenhadas por js/modulos/spice/arduino/pecas/lcd-view.js e oled-view.js, com o Arduino rodando
    lcd_i2c: {
      kind: "lcd_i2c", label: "LCD 16×2 I2C", prefix: "LCD", category: "Microcontroladores",
      pins: LCD_I2C_PINS,
      defaults: { other: false },
      ...address(0x27, 0x3f),
      fields: [],
      currentHint: null,
      part: true,
      labelOffset: { x: -20, y: -62, anchor: "middle" },
      valueOffset: { x: -20, y: 82, anchor: "middle" },
      bounds: { minX: -240, minY: -52, maxX: 166, maxY: 68 },
      svgBody: `<rect x="-212" y="-52" width="378" height="120" rx="8" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-168" y="-34" width="316" height="84" rx="5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>${drawLegs(LCD_I2C_PINS, -212)}`
    },
    oled: {
      kind: "oled", label: "Tela OLED 128×64", prefix: "OLED", category: "Microcontroladores",
      pins: OLED_PINS,
      defaults: { other: false },
      ...address(0x3c, 0x3d),
      fields: [],
      currentHint: null,
      part: true,
      labelOffset: { x: 32, y: -66, anchor: "middle" },
      valueOffset: { x: 32, y: 82, anchor: "middle" },
      bounds: { minX: -120, minY: -56, maxX: 150, maxY: 68 },
      svgBody: `<rect x="-86" y="-56" width="236" height="124" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="-56" y="-42" width="192" height="96" rx="2" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>${drawLegs(OLED_PINS, -86)}`
    },
    ground: {
      kind: "ground", label: "Terra (0)", prefix: "", category: "Conexões",
      pins: [{ name: "0", x: 0, y: 0 }],
      defaults: {},
      fields: [],
      currentHint: null,
      svgBody: `<path d="M0 0 V14 M-14 14 H14 M-9 20 H9 M-4 26 H4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`
    },
    net_label: {
      kind: "net_label", label: "Rótulo de Nó", prefix: "", category: "Conexões",
      pins: [{ name: "0", x: 0, y: 0 }],
      defaults: { name: "VOUT" },
      fields: ["name"],
      currentHint: null,
      svgBody: `<path d="M0 0 V-10 L-8 -18 H8 L0 -10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`
    },
    sim_control: {
      kind: "sim_control", label: "Controle de Simulação", prefix: "SIM", category: "Controle",
      pins: [],
      defaults: {
        analysisType: "tran", liveSpeed: 1,
        tstep: "10u", tstop: "5m", tstart: "", tmax: "", uic: false,
        acSweep: "dec", acPoints: "40", fstart: "1", fstop: "100k",
        dcSource: "V1", dcStart: "0", dcStop: "5", dcStep: "0.1",
        convergence: "standard", customOptions: "", extraDirectives: ""
      },
      fields: ["analysisType"],
      currentHint: null,
      svgBody: `<rect x="-24" y="-20" width="48" height="40" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>
        <circle cx="0" cy="0" r="11" fill="none" stroke="currentColor" stroke-width="1.8"/>
        <path d="M0 -7 V0 L5 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    }
  };

  // É uma placa com programa (um Arduino ou um ESP32)? Só cabe uma por esquemático
  const isBoard = (comp) => !!SYMBOLS[comp?.kind]?.board;

  function getSymbol(kind) {
    return SYMBOLS[kind] || null;
  }

  // Os ajustes de uma peça (knobs e check), dentro dos limites: { distance: 50, clear: false }
  function knobsOf(comp) {
    const { knobs = [], check } = getSymbol(comp.kind) || {}, number = (v) => (v === "" || v == null ? NaN : Number(v));
    return { ...Object.fromEntries(knobs.map((k) => [k.key, Number.isFinite(number(comp[k.key])) ? Math.min(k.max, Math.max(k.min, number(comp[k.key]))) : k.value])), ...(check ? { [check.key]: !!comp[check.key] } : {}) };
  }

  // O que a pessoa muda numa peça com a simulação rodando: ajustes, endereço ou teclas. Vai ao emulador sem mexer no circuito
  function partSet(comp) {
    const sym = getSymbol(comp.kind);
    if (sym?.keys) return { down: (Array.isArray(comp.down) ? comp.down : []).filter((k) => Number.isInteger(k) && k >= 0 && k < sym.keys.length) };
    return sym?.addressOf ? { address: sym.addressOf(comp) } : sym?.knobs ? knobsOf(comp) : null;
  }

  function getPinsWorld(comp) {
    const sym = getSymbol(comp.kind);
    if (!sym) return [];
    return sym.pins.map((p, index) => {
      const w = pinToWorld(comp, p);
      return { index, name: p.name, x: w.x, y: w.y };
    });
  }

  // Quadrado que cabe o símbolo inteiro, para ícones e miniaturas; min: metade do lado nos símbolos comuns
  function fitViewBox(pins, min = 50) {
    const r = Math.max(min, ...(pins || []).map(p => Math.max(Math.abs(p.x), Math.abs(p.y)) + 12));
    return `${-r} ${-r} ${2 * r} ${2 * r}`;
  }

  // Posição de rótulos sem deixar texto de cabeça para baixo em 180°/270°
  // others: os componentes do circuito, para o nome de um rótulo de nó não cair em cima do rótulo vizinho
  function getLabelOffset(comp, others = []) {
    const sym = getSymbol(comp.kind);
    const r = ((comp.rot || 0) % 360 + 360) % 360;
    if (comp.kind === "net_label") {
      // Centralizado logo depois da barra da seta, para onde ela estiver virada
      const bar = pinToWorld({ ...comp, x: 0, y: 0 }, { x: 0, y: -18 });
      if (bar.x) return { x: bar.x + Math.sign(bar.x) * 6, y: 4, anchor: bar.x > 0 ? "start" : "end" };
      const up = bar.y < 0;
      // Empilhados a menos de 40 px (barramentos), o nome vai para o lado: em cima está a seta do outro
      const stacked = others.some(o => o !== comp && o.kind === "net_label" && Math.abs(o.x - comp.x) <= 20 && (up ? comp.y - o.y : o.y - comp.y) > 0 && Math.abs(o.y - comp.y) < 40);
      if (stacked) return { x: 14, y: up ? -6 : 14, anchor: "start" };
      return { x: 0, y: up ? bar.y - 5 : bar.y + 14, anchor: "middle" };
    }
    if (sym && sym.labelOffset && Number.isFinite(Number(sym.labelOffset.x)) && Number.isFinite(Number(sym.labelOffset.y)) && r !== 90 && r !== 270) {
      return {
        x: Number(sym.labelOffset.x),
        y: Number(sym.labelOffset.y),
        anchor: sym.labelOffset.anchor || "start"
      };
    }
    if ((sym?.group || sym?.board || sym?.part) && (r === 90 || r === 270)) return { x: 0, y: -Math.max(...sym.pins.map(p => Math.abs(p.x))) - 18, anchor: "middle" };
    if (r === 90 || r === 270) return { x: 0, y: -26, anchor: "middle" };
    return { x: 24, y: -4, anchor: "start" };
  }

  function listPalette() {
    return Object.values(SYMBOLS).map(s => ({
      kind: s.kind, label: s.label, prefix: s.prefix, category: s.category
    }));
  }

  function escapeSvgText(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  const VALID_PORT_ROLES = new Set(["input", "output", "config"]);

  function normalizePortEntry(p, fallbackIdx) {
    const name = String(typeof p === "string" ? p : (p?.name || `P${fallbackIdx + 1}`)).trim() || `P${fallbackIdx + 1}`;
    const role = (p && typeof p === "object" && VALID_PORT_ROLES.has(p.role)) ? p.role : "input";
    const order = (p && typeof p === "object" && Number.isFinite(Number(p.order))) ? Number(p.order) : fallbackIdx;
    const x = (p && typeof p === "object" && Number.isFinite(Number(p.x))) ? snapToGrid(Number(p.x)) : 0;
    const y = (p && typeof p === "object" && Number.isFinite(Number(p.y))) ? snapToGrid(Number(p.y)) : 0;
    const entry = { name, role, order, x, y };
    if (p && typeof p === "object" && p.defaultValue !== undefined && p.defaultValue !== "") {
      entry.defaultValue = String(p.defaultValue);
    }
    return entry;
  }

  function registerCustomSymbol(opts = {}) {
    const {
      name,
      pins,
      ports,
      subcktDef,
      modelDef,
      modelName,
      spiceKind,
      category,
      prefix,
      label,
      kind: requestedKind,
      svgBody: customSvgBody,
      labelOffset,
      valueOffset,
      group,
      value,
      fromModelsExplorer
    } = opts;

    const safeName = String(name || modelName || "SUBCKT").replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "") || "SUBCKT";
    const resolvedSpiceKind = spiceKind === "model" ? "model" : "subckt";
    const resolvedKind = requestedKind
      ? String(requestedKind)
      : (resolvedSpiceKind === "model" ? `model_${safeName.toLowerCase()}` : `subckt_${safeName.toLowerCase()}`);
    const resolvedPrefix = prefix !== undefined
      ? String(prefix)
      : (resolvedSpiceKind === "model" ? "D" : "X");
    const resolvedCategory = String(category || "Subcircuitos").trim() || "Subcircuitos";

    let symPins = [];
    let finalSvgBody = "";

    const rawPorts = Array.isArray(ports) && ports.length
      ? ports
      : (Array.isArray(pins) && pins.length && typeof pins[0] === "object" && pins[0] !== null && ("x" in pins[0] || "y" in pins[0])
        ? pins
        : null);

    if (rawPorts) {
      symPins = rawPorts
        .map((p, idx) => normalizePortEntry(p, idx))
        .sort((a, b) => a.order - b.order)
        .map((p, idx) => ({ ...p, order: idx }));
      finalSvgBody = (typeof customSvgBody === "string" && customSvgBody.trim())
        ? customSvgBody
        : `<rect x="-24" y="-20" width="48" height="40" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>`;
    } else {
      const pinNames = Array.isArray(pins) && pins.length
        ? pins.map(p => String(typeof p === "string" ? p : p.name).trim()).filter(Boolean)
        : ["IN", "OUT"];

      const half = Math.ceil(pinNames.length / 2);
      const leftPins = pinNames.slice(0, half);
      const rightPins = pinNames.slice(half);
      const maxSide = Math.max(leftPins.length, rightPins.length, 1);
      const bodyHalfH = Math.max(GRID, Math.ceil((maxSide * GRID) / 2 / GRID) * GRID);
      const bodyHalfW = GRID * 2; // 40px
      const pinLead = GRID;       // 20px -> pin x = ±60 (múltiplo de GRID)

      const pinSvg = [];
      let orderIdx = 0;

      leftPins.forEach((pName, i) => {
        const yOffset = Math.round(((i - (leftPins.length - 1) / 2) * GRID));
        const ySnap = Math.round(yOffset / GRID) * GRID || 0;
        symPins.push({ name: pName, x: -(bodyHalfW + pinLead), y: ySnap, role: "input", order: orderIdx++ });
        pinSvg.push(`<line x1="${-(bodyHalfW + pinLead)}" y1="${ySnap}" x2="${-bodyHalfW}" y2="${ySnap}" stroke="currentColor" stroke-width="2"/>`);
        pinSvg.push(`<text x="${-bodyHalfW + 5}" y="${ySnap + 3}" font-size="9" fill="currentColor" font-family="monospace">${escapeSvgText(pName)}</text>`);
      });

      rightPins.forEach((pName, i) => {
        const yOffset = Math.round(((i - (rightPins.length - 1) / 2) * GRID));
        const ySnap = Math.round(yOffset / GRID) * GRID || 0;
        symPins.push({ name: pName, x: bodyHalfW + pinLead, y: ySnap, role: "output", order: orderIdx++ });
        pinSvg.push(`<line x1="${bodyHalfW}" y1="${ySnap}" x2="${bodyHalfW + pinLead}" y2="${ySnap}" stroke="currentColor" stroke-width="2"/>`);
        pinSvg.push(`<text x="${bodyHalfW - 5}" y="${ySnap + 3}" font-size="9" text-anchor="end" fill="currentColor" font-family="monospace">${escapeSvgText(pName)}</text>`);
      });

      finalSvgBody = (typeof customSvgBody === "string" && customSvgBody.trim())
        ? customSvgBody
        : [
          `<rect x="${-bodyHalfW}" y="${-bodyHalfH}" width="${bodyHalfW * 2}" height="${bodyHalfH * 2}" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>`,
          `<text x="0" y="${-bodyHalfH - 6}" font-size="10" text-anchor="middle" fill="currentColor" font-weight="600">${escapeSvgText(safeName)}</text>`,
          ...pinSvg
        ].join("");
    }

    const effectiveModelName = String(modelName || safeName);
    const def = {
      kind: resolvedKind,
      label: String(label || safeName),
      prefix: resolvedPrefix,
      category: resolvedCategory,
      group: group || null,
      isCustom: true,
      fromModelsExplorer: !!fromModelsExplorer,
      spiceKind: resolvedSpiceKind,
      modelName: effectiveModelName,
      subcktName: resolvedSpiceKind === "subckt" ? effectiveModelName : undefined,
      subcktDef: resolvedSpiceKind === "subckt" ? String(subcktDef || modelDef || "").trim() : "",
      modelDef: String(modelDef || subcktDef || "").trim(),
      pins: symPins,
      ports: symPins,
      defaults: resolvedSpiceKind === "model"
        ? { model: effectiveModelName }
        : { subckt: String(value || effectiveModelName) },
      fields: resolvedSpiceKind === "model" ? ["model"] : ["subckt"],
      currentHint: null,
      labelOffset: labelOffset ? { x: Number(labelOffset.x) || 0, y: Number(labelOffset.y) || 0, anchor: labelOffset.anchor || "start" } : null,
      valueOffset: valueOffset ? { x: Number(valueOffset.x) || 0, y: Number(valueOffset.y) || 0, anchor: valueOffset.anchor || "start" } : null,
      svgBody: finalSvgBody
    };
    SYMBOLS[resolvedKind] = def;
    return def;
  }

  function unregisterCustomSymbol(kind) {
    const sym = SYMBOLS[kind];
    if (!sym || !sym.isCustom) return false;
    delete SYMBOLS[kind];
    return true;
  }

  function clearExplorerSymbols() {
    let removed = 0;
    for (const [k, sym] of Object.entries(SYMBOLS)) {
      if (sym && sym.isCustom && sym.fromModelsExplorer) {
        delete SYMBOLS[k];
        removed += 1;
      }
    }
    return removed;
  }

  function listCustomSymbols() {
    return Object.values(SYMBOLS).filter(s => s.isCustom);
  }

  const api = {
    GRID, SYMBOLS, snapToGrid, pinToWorld, getSymbol, getPinsWorld, getLabelOffset, fitViewBox,
    listPalette, isBoard, knobsOf, partSet, worldToPin, registerCustomSymbol, unregisterCustomSymbol, clearExplorerSymbols, listCustomSymbols
  };
  root.SpiceSymbols = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
