/* =========================================================================
   SPICE Studio — esp32/esp32-chips.js
   As placas ESP32: pinos, o que cada um pode fazer e o tamanho das memórias. Usado pelo emulador (esp32-core.js, no Worker), pela
   netlist e pelas janelas. Sem DOM. Exposto em globalThis.Esp32Chips (e module.exports para testes).
     map: os registradores, em globalThis (esp32-map.js) · files: os arquivos do emulador em vendor/esp32 · number: o número do chip dentro do programa · boot: onde o carregador fica na Flash
     pins: { nome do pino, em minúsculas: número do GPIO }; no S3, o nome é o próprio número · inputOnly: só leem · analog: têm ADC · touch: sentem o toque · dac: saída analógica
     shift e ram: a SRAM vai de shift + ram[0] a shift + ram[1]; a janela de Memória conta a partir de shift
     encode, decode, check: o programa compilado, que vai no circuito comprimido, em texto: "esp32:" e o base64
========================================================================= */
(function (root) {
  "use strict";

  const devkit = { vp: 36, vn: 39, d34: 34, d35: 35, d32: 32, d33: 33, d25: 25, d26: 26, d27: 27, d14: 14, d12: 12, d13: 13, d23: 23, d22: 22, tx0: 1, rx0: 3, d21: 21, d19: 19, d18: 18, d5: 5, tx2: 17, rx2: 16, d4: 4, d2: 2, d15: 15 };
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const CHIPS = {
    esp32: {
      id: "esp32", name: "ESP32", map: "ESP32", family: "esp32", number: 0, boot: 0x1000, files: ["esp32.wasm", "esp32-rom.bin", "bootloader.bin"], flash: 0x400000, app: 0x140000, shift: 0x3ffa0000, ram: [0xe000, 0x60000], sram: 327680, adc: 0, eeprom: 0x5000, led: "d2",
      pins: devkit, inputOnly: ["vp", "vn", "d34", "d35"], analog: ["vp", "vn", "d34", "d35", "d32", "d33", "d25", "d26", "d27", "d14", "d12", "d13", "d4", "d2", "d15"],
      touch: ["d2", "d4", "d12", "d13", "d14", "d15", "d27", "d32", "d33"], dac: ["d25", "d26"]
    },
    // ESP32-S3-DevKitC-1, sem PSRAM. rgb: o LED colorido da placa (WS2812). Os GPIO 26 a 37 são da memória dela em alguns módulos
    esp32s3: {
      id: "esp32s3", name: "ESP32-S3", map: "ESP32S3", family: "esp32", number: 9, boot: 0, files: ["esp32s3.wasm", "esp32s3-rom.bin", "bootloader-s3.bin"], flash: 0x400000, app: 0x140000, shift: 0x3fc80000, ram: [0x8000, 0x80000], sram: 327680, adc: 0, eeprom: 0x5000, rgb: "48",
      pins: { tx: 43, rx: 44, ...Object.fromEntries([...range(0, 21), ...range(35, 42), ...range(45, 48)].map((n) => [n, Number(n)])) },
      inputOnly: [], analog: range(1, 20), touch: range(1, 14), dac: []
    }
  };
  for (const c of Object.values(CHIPS)) {
    c.names = Object.fromEntries(Object.entries(c.pins).map(([name, gpio]) => [gpio, name]));
    c.pinOf = (gpio) => c.names[gpio];
  }
  const of = (board) => CHIPS[board] || null;

  const PREFIX = "esp32:";
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function encode(bin) {
    const z = await pipe(bin, new CompressionStream("deflate-raw"));
    let s = "";
    for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000));
    return PREFIX + btoa(s);
  }
  async function decode(text, board) {
    if (typeof text !== "string" || !text.startsWith(PREFIX)) throw new Error("O programa guardado não é de um ESP32. Compile de novo.");
    let bin;
    try { bin = await pipe(Uint8Array.from(atob(text.slice(PREFIX.length)), (c) => c.charCodeAt(0)), new DecompressionStream("deflate-raw")); } catch (e) { throw new Error("O programa guardado está com defeito. Compile de novo."); }
    return check(bin, board);
  }
  /* Um programa: começa por 0xE9, e o número do chip está no byte 12. O arquivo com a Flash inteira ("merged") também
     serve: o programa está em 0x10000 */
  function check(bin, board = "esp32") {
    const chip = CHIPS[board], merged = bin[0x10000] === 0xe9 && (bin[0] !== 0xe9 || bin.length > chip.app); // no S3, a Flash inteira também começa por 0xE9
    if (merged) bin = bin.subarray(0x10000, 0x10000 + chip.app);
    if (bin[0] !== 0xe9 || bin.length < 0x100) throw new Error("Este arquivo não é um programa de ESP32 (.bin).");
    if ((bin[12] | (bin[13] << 8)) !== chip.number) throw new Error(`Este programa é de outro chip da família, e não do ${chip.name}.`);
    if (bin.length > chip.app) throw new Error(`O programa não cabe na memória do ${chip.name} (1,25 MB).`);
    return bin;
  }
  // O programa de um exemplo, ainda comprimido, como encode() o daria
  async function sample(id) {
    const res = await fetch(`./vendor/esp32/exemplos/${encodeURIComponent(id)}.bin`);
    if (!res.ok) throw new Error("Falta o programa deste exemplo. Compile o código, ou abra o app com internet uma vez.");
    const z = new Uint8Array(await res.arrayBuffer());
    let s = "";
    for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000));
    return PREFIX + btoa(s);
  }
  const BLINK_IDF = `// Pisca o LED da placa, no D2
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"

#define LED GPIO_NUM_2

void app_main(void) {
  gpio_reset_pin(LED);
  gpio_set_direction(LED, GPIO_MODE_OUTPUT);
  while (1) {
    gpio_set_level(LED, 1);
    vTaskDelay(pdMS_TO_TICKS(500));
    gpio_set_level(LED, 0);
    vTaskDelay(pdMS_TO_TICKS(500));
  }
}
`;

  // O LED da placa S3 é um WS2812: três cores num fio só, que o periférico RMT desenha
  const RGB_IDF = `// Acende o LED RGB da placa, no GPIO 48, em vermelho, verde e azul
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/rmt_tx.h"

static rmt_channel_handle_t canal;
static rmt_encoder_handle_t codigo;

// O LED recebe verde, vermelho e azul. Cada bit e um pulso curto (0) ou longo (1)
static void cor(uint8_t r, uint8_t g, uint8_t b) {
  uint8_t dados[3] = { g, r, b };
  rmt_transmit_config_t uma_vez = { .loop_count = 0 };
  rmt_transmit(canal, codigo, dados, sizeof(dados), &uma_vez);
  rmt_tx_wait_all_done(canal, portMAX_DELAY);
}

void app_main(void) {
  rmt_tx_channel_config_t saida = {
    .gpio_num = GPIO_NUM_48, .clk_src = RMT_CLK_SRC_DEFAULT, .resolution_hz = 10000000,
    .mem_block_symbols = 64, .trans_queue_depth = 4
  };
  rmt_bytes_encoder_config_t bits = {
    .bit0 = { .level0 = 1, .duration0 = 3, .level1 = 0, .duration1 = 9 },
    .bit1 = { .level0 = 1, .duration0 = 9, .level1 = 0, .duration1 = 3 },
    .flags.msb_first = 1
  };
  rmt_new_tx_channel(&saida, &canal);
  rmt_new_bytes_encoder(&bits, &codigo);
  rmt_enable(canal);
  while (1) {
    cor(64, 0, 0);
    vTaskDelay(pdMS_TO_TICKS(1000));
    cor(0, 64, 0);
    vTaskDelay(pdMS_TO_TICKS(1000));
    cor(0, 0, 64);
    vTaskDelay(pdMS_TO_TICKS(1000));
  }
}
`;
  CHIPS.esp32.idf = BLINK_IDF; // o primeiro código em ESP-IDF de cada placa
  CHIPS.esp32s3.idf = RGB_IDF;

  root.Esp32Chips = { ...CHIPS, of, encode, decode, check, sample };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Esp32Chips;
})(typeof window !== "undefined" ? window : globalThis);
