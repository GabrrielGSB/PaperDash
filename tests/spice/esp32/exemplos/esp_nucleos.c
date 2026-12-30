// Duas tarefas, uma em cada nucleo: uma pisca rapido, a outra devagar
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"

typedef struct { gpio_num_t pino; int meio_periodo; } pisca_t;

static void piscar(void *dados) {
  const pisca_t *p = dados;
  gpio_reset_pin(p->pino);
  gpio_set_direction(p->pino, GPIO_MODE_OUTPUT);
  printf("Pino %d no nucleo %d\n", p->pino, xPortGetCoreID());
  for (int nivel = 1;; nivel = !nivel) {
    gpio_set_level(p->pino, nivel);
    vTaskDelay(pdMS_TO_TICKS(p->meio_periodo));
  }
}

void app_main(void) {
  static const pisca_t rapido = { GPIO_NUM_18, 100 }, lento = { GPIO_NUM_19, 500 };
  xTaskCreatePinnedToCore(piscar, "rapido", 2560, (void *)&rapido, 5, NULL, 0);
  xTaskCreatePinnedToCore(piscar, "lento", 2560, (void *)&lento, 5, NULL, 1);
}
