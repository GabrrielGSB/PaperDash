// Acende o LED RGB da placa, no GPIO 48, em vermelho, verde e azul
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
