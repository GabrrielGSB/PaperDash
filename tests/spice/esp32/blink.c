// Pisca o D2 a cada 50 ms, no estilo ESP-IDF, e conta na Serial
#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"

void app_main(void) {
    gpio_reset_pin(GPIO_NUM_2);
    gpio_set_direction(GPIO_NUM_2, GPIO_MODE_OUTPUT);
    for (int n = 1;; n++) {
        gpio_set_level(GPIO_NUM_2, n & 1);
        printf("%d\n", n);
        vTaskDelay(pdMS_TO_TICKS(50));
    }
}
