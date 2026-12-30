/* =========================================================================
   SPICE Studio — arduino/avr-chips.js
   Os chips das placas: tamanho das memórias, pinos e o que muda de um para o outro. Usado pelo emulador (arduino-core.js, no
   Worker) e pelas janelas. Sem DOM. Exposto em globalThis.AvrChips (e module.exports para testes).
     flash, eeprom: bytes · ram: [de, até] na memória de dados · adc: entradas analógicas · sda, scl: pinos do I2C
     pins: { nome do pino: [porta, bit] }
========================================================================= */
(function (root) {
  "use strict";

  const pins328 = {}, pins2560 = {};
  for (let i = 0; i < 8; i++) pins328[`d${i}`] = ["D", i];
  for (let i = 0; i < 6; i++) { pins328[`d${i + 8}`] = ["B", i]; pins328[`a${i}`] = ["C", i]; }
  // Na ordem dos pinos do Mega, de 0 a 53
  "E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0"
    .split(" ").forEach((p, i) => { pins2560[`d${i}`] = [p[0], Number(p[1])]; });
  for (let i = 0; i < 16; i++) pins2560[`a${i}`] = [i < 8 ? "F" : "K", i & 7];

  const CHIPS = {
    m328: { id: "m328", name: "ATmega328P", flash: 0x8000, ram: [0x100, 0x900], eeprom: 1024, adc: 8, sda: "a4", scl: "a5", pins: pins328 },
    m2560: { id: "m2560", name: "ATmega2560", flash: 0x40000, ram: [0x200, 0x2200], eeprom: 4096, adc: 16, sda: "d20", scl: "d21", pins: pins2560 }
  };
  // board: "uno", "nano" ou "mega", como nos símbolos (spice-symbols.js)
  const of = (board) => root.Esp32Chips?.of(board) || CHIPS[board === "mega" ? "m2560" : "m328"]; // as janelas pedem a ficha aqui, também do ESP32
  const ofPart = (comp) => of(root.SpiceSymbols?.getSymbol(comp?.kind)?.board);

  root.AvrChips = { ...CHIPS, of, ofPart };
  if (typeof module !== "undefined" && module.exports) module.exports = root.AvrChips;
})(typeof window !== "undefined" ? window : globalThis);
