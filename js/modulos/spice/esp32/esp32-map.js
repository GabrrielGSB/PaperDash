/* =========================================================================
   SPICE Studio — esp32/esp32-map.js
   Os registradores do ESP32 e do ESP32-S3 que a janela mostra: nome, endereço, bits e o que cada um faz, com um resumo em português. Ficam de fora os que
   mudam ao serem lidos (as filas da UART e do I2C). Os nomes são os do ESP-IDF (soc/*_reg.h). Sem DOM. tests/spice/esp32-core.test.mjs confere com o emulador.
   Tem a forma de arduino/atmega328p-map.js, com 32 bits por registrador. O estado vem em state.regs, na ordem de ALL.
   Expostos em globalThis.ESP32 e globalThis.ESP32S3 (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  // Bits do 31 ao 0: "nome" (1 bit), "nome:n" (n bits) ou "-:n" (reservados). Texto só: um número inteiro
  const gpios = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `GPIO${to - i}`).join(" ");
  const CLASSIC = [
    ["gpio", "GPIO · pinos 0 a 31", [
      ["GPIO_OUT", 0x3ff44004, gpios(0, 31), "Saída: 1 põe o pino em 3,3 V, se ele é saída."],
      ["GPIO_ENABLE", 0x3ff44020, gpios(0, 31), "Direção: 1 é saída, 0 é entrada."],
      ["GPIO_IN", 0x3ff4403c, gpios(0, 31), "O que se lê nos pinos agora.", "ro"],
      ["GPIO_STATUS", 0x3ff44044, gpios(0, 31), "Interrupções dos pinos esperando atendimento."]]],
    ["gpio1", "GPIO · pinos 32 a 39", [
      ["GPIO_OUT1", 0x3ff44010, `-:24 ${gpios(32, 39)}`, "Saída dos pinos 32 e 33. Os de 34 a 39 só leem."],
      ["GPIO_ENABLE1", 0x3ff4402c, `-:24 ${gpios(32, 39)}`, "Direção dos pinos 32 e 33."],
      ["GPIO_IN1", 0x3ff44040, `-:24 ${gpios(32, 39)}`, "O que se lê nos pinos agora.", "ro"]]],
    ["ledc", "PWM (LEDC) · ledcWrite, analogWrite, servo", [
      ...[0, 1].flatMap((n) => [
        [`LEDC_HSCH${n}_CONF0`, 0x3ff59000 + n * 0x14, "CLK_EN -:27 IDLE_LV SIG_OUT_EN TIMER_SEL:2", `Canal rápido ${n}: ligado, e de que timer.`],
        [`LEDC_HSCH${n}_DUTY`, 0x3ff59008 + n * 0x14, "", `Canal rápido ${n}: largura do pulso, vezes 16.`]]),
      ["LEDC_HSTIMER0_CONF", 0x3ff59140, "-:6 TICK_SEL RST PAUSE DIV_NUM:18 DUTY_RES:5", "Timer rápido 0: divisor do clock e resolução em bits."],
      ...[0, 1].flatMap((n) => [
        [`LEDC_LSCH${n}_CONF0`, 0x3ff590a0 + n * 0x14, "CLK_EN -:26 PARA_UP IDLE_LV SIG_OUT_EN TIMER_SEL:2", `Canal lento ${n}: ligado, e de que timer.`],
        [`LEDC_LSCH${n}_DUTY`, 0x3ff590a8 + n * 0x14, "", `Canal lento ${n}: largura do pulso, vezes 16.`]]),
      ["LEDC_LSTIMER0_CONF", 0x3ff59160, "-:5 PARA_UP TICK_SEL RST PAUSE DIV_NUM:18 DUTY_RES:5", "Timer lento 0: divisor do clock e resolução em bits."]]],
    ["adc", "ADC e DAC · analogRead, dacWrite", [
      ["SENS_SAR_MEAS_START1", 0x3ff48854, "FORCE_PAD EN_PAD:12 START_FORCE START DONE DATA:16", "ADC 1 (pinos 32 a 39): canal, começo, fim e resultado.", "ro"],
      ["SENS_SAR_ATTEN1", 0x3ff48834, "-:16 CH7:2 CH6:2 CH5:2 CH4:2 CH3:2 CH2:2 CH1:2 CH0:2", "ADC 1: atenuação de cada canal. 3 lê até perto de 3,3 V."],
      ["SENS_SAR_MEAS_START2", 0x3ff48894, "FORCE_PAD EN_PAD:12 START_FORCE START DONE DATA:16", "ADC 2 (pinos 0, 2, 4, 12 a 15 e 25 a 27): canal, começo, fim e resultado.", "ro"],
      ["SENS_SAR_ATTEN2", 0x3ff48838, "-:12 CH9:2 CH8:2 CH7:2 CH6:2 CH5:2 CH4:2 CH3:2 CH2:2 CH1:2 CH0:2", "ADC 2: atenuação de cada canal."],
      ["RTC_IO_PAD_DAC1", 0x3ff48484, "DRV:2 HOLD RDE RUE DAC:8 XPD_DAC MUX_SEL FUN_SEL:2 SLP_SEL SLP_IE SLP_OE FUN_IE DAC_XPD_FORCE -:10", "DAC 1, no pino 25: valor de 0 a 255 e ligado."],
      ["RTC_IO_PAD_DAC2", 0x3ff48488, "DRV:2 HOLD RDE RUE DAC:8 XPD_DAC MUX_SEL FUN_SEL:2 SLP_SEL SLP_IE SLP_OE FUN_IE DAC_XPD_FORCE -:10", "DAC 2, no pino 26: valor de 0 a 255 e ligado."]]],
    ["i2c", "I2C 0 · Wire", [
      ["I2C_SCL_LOW_PERIOD", 0x3ff53000, "", "Quanto o SCL fica em baixo, em ciclos de 80 MHz."],
      ["I2C_SCL_HIGH_PERIOD", 0x3ff53038, "", "Quanto o SCL fica em alto, em ciclos de 80 MHz."],
      ["I2C_CTR", 0x3ff53004, "-:23 CLK_EN RX_LSB_FIRST TX_LSB_FIRST TRANS_START MS_MODE SAMPLE_SCL_LEVEL SCL_FORCE_OUT SDA_FORCE_OUT -", "Controle: mestre ou escravo, e o começo de uma conversa."],
      ["I2C_SR", 0x3ff53008, "", "Estado do barramento.", "ro"]]],
    ["spi", "SPI 3 (VSPI) · SPI", [
      ["SPI_CLOCK", 0x3ff65018, "CLK_EQU_SYSCLK CLKDIV_PRE:13 CLKCNT_N:6 CLKCNT_H:6 CLKCNT_L:6", "Divisores do clock do SPI."],
      ["SPI_USER", 0x3ff6501c, "", "As partes de cada transferência."],
      ["SPI_CTRL", 0x3ff65008, "", "Ordem dos bits e modo."]]],
    ["uart", "UART 0 e 2 · Serial e Serial2", [
      ["UART0_CLKDIV", 0x3ff40014, "-:8 FRAG:4 CLKDIV:20", "UART 0: 80 MHz divididos por isto dão a velocidade."],
      ["UART0_CONF0", 0x3ff40020, "", "UART 0: tamanho do byte, paridade e fim."],
      ["UART2_CLKDIV", 0x3ff6e014, "-:8 FRAG:4 CLKDIV:20", "UART 2: 80 MHz divididos por isto dão a velocidade."],
      ["UART2_CONF0", 0x3ff6e020, "", "UART 2: tamanho do byte, paridade e fim."]]],
    ["sys", "Sistema · relógio e reinício", [
      ["DPORT_CPU_PER_CONF", 0x3ff0003c, "", "Relógio dos núcleos: 0 é 80 MHz, 1 é 160 e 2 é 240."],
      ["DPORT_PERIP_CLK_EN", 0x3ff000c0, "", "Periféricos com o relógio ligado."],
      ["RTC_CNTL_RESET_STATE", 0x3ff48034, "", "Por que cada núcleo começou da última vez.", "ro"]]]
  ];
  const S3 = [
    ["gpio", "GPIO · pinos 0 a 31", [
      ["GPIO_OUT", 0x60004004, gpios(0, 31), "Saída: 1 põe o pino em 3,3 V, se ele é saída."],
      ["GPIO_ENABLE", 0x60004020, gpios(0, 31), "Direção: 1 é saída, 0 é entrada."],
      ["GPIO_IN", 0x6000403c, gpios(0, 31), "O que se lê nos pinos agora.", "ro"],
      ["GPIO_STATUS", 0x60004044, gpios(0, 31), "Interrupções dos pinos esperando atendimento."]]],
    ["gpio1", "GPIO · pinos 32 a 48", [
      ["GPIO_OUT1", 0x60004010, `-:15 ${gpios(32, 48)}`, "Saída dos pinos 32 a 48."],
      ["GPIO_ENABLE1", 0x6000402c, `-:15 ${gpios(32, 48)}`, "Direção dos pinos 32 a 48."],
      ["GPIO_IN1", 0x60004040, `-:15 ${gpios(32, 48)}`, "O que se lê nos pinos agora.", "ro"]]],
    ["ledc", "PWM (LEDC) · ledcWrite, analogWrite, servo", [
      ...[0, 1].flatMap((n) => [
        [`LEDC_CH${n}_CONF0`, 0x60019000 + n * 0x14, "-:14 OVF_CNT_RESET OVF_CNT_EN OVF_NUM:10 -:1 PARA_UP IDLE_LV SIG_OUT_EN TIMER_SEL:2", `Canal ${n}: ligado, e de que timer.`],
        [`LEDC_CH${n}_DUTY`, 0x60019008 + n * 0x14, "", `Canal ${n}: largura do pulso, vezes 16.`]]),
      ["LEDC_TIMER0_CONF", 0x600190a0, "-:6 PARA_UP TICK_SEL RST PAUSE DIV_NUM:18 DUTY_RES:4", "Timer 0: divisor do clock e resolução em bits."],
      ["LEDC_CONF", 0x600190d0, "CLK_EN -:29 APB_CLK_SEL:2", "De onde vem o clock: 1 é o de 80 MHz, 3 é o cristal de 40."]]],
    ["adc", "ADC · analogRead", [
      ["SENS_SAR_MEAS1_CTRL2", 0x6000880c, "FORCE_PAD EN_PAD:12 START_FORCE START DONE DATA:16", "ADC 1 (pinos 1 a 10): canal, começo, fim e resultado.", "ro"],
      ["SENS_SAR_ATTEN1", 0x60008814, "-:12 CH9:2 CH8:2 CH7:2 CH6:2 CH5:2 CH4:2 CH3:2 CH2:2 CH1:2 CH0:2", "ADC 1: atenuação de cada canal. 3 lê até perto de 3,1 V."],
      ["SENS_SAR_MEAS2_CTRL2", 0x60008830, "FORCE_PAD EN_PAD:12 START_FORCE START DONE DATA:16", "ADC 2 (pinos 11 a 20): canal, começo, fim e resultado.", "ro"],
      ["SENS_SAR_ATTEN2", 0x60008838, "-:12 CH9:2 CH8:2 CH7:2 CH6:2 CH5:2 CH4:2 CH3:2 CH2:2 CH1:2 CH0:2", "ADC 2: atenuação de cada canal."]]],
    ["touch", "Toque · touchRead", [
      ["SENS_SAR_TOUCH_CONF", 0x6000885c, "APPROACH_PAD0:4 APPROACH_PAD1:4 APPROACH_PAD2:4 UNIT_END DENOISE_END DATA_SEL:2 STATUS_CLR OUTEN:15", "Que pinos são medidos, e que valor se lê deles."],
      ["SENS_SAR_TOUCH_CHN_ST", 0x6000889c, "MEAS_DONE - CHANNEL_CLR:15 PAD_ACTIVE:15", "Pinos tocados agora: o bit N é o pino N.", "ro"]]],
    ["i2c", "I2C 0 · Wire", [
      ["I2C_SCL_LOW_PERIOD", 0x60013000, "", "Quanto o SCL fica em baixo, em ciclos do clock do I2C."],
      ["I2C_SCL_HIGH_PERIOD", 0x60013038, "", "Quanto o SCL fica em alto, em ciclos do clock do I2C."],
      ["I2C_CLK_CONF", 0x60013054, "-:10 SCLK_ACTIVE SCLK_SEL SCLK_DIV_B:6 SCLK_DIV_A:6 SCLK_DIV_NUM:8", "O clock do I2C: cristal de 40 MHz e divisor."],
      ["I2C_SR", 0x60013008, "", "Estado do barramento.", "ro"]]],
    ["spi", "SPI 2 (FSPI) · SPI", [
      ["SPI_CLOCK", 0x6002400c, "CLK_EQU_SYSCLK -:9 CLKDIV_PRE:4 CLKCNT_N:6 CLKCNT_H:6 CLKCNT_L:6", "Divisores do clock do SPI."],
      ["SPI_USER", 0x60024010, "", "As partes de cada transferência."],
      ["SPI_CTRL", 0x60024008, "", "Ordem dos bits e modo."]]],
    ["uart", "UART 0 e 1 · Serial e Serial1", [
      ["UART0_CLKDIV", 0x60000014, "-:8 FRAG:4 -:8 CLKDIV:12", "UART 0: o clock dela dividido por isto dá a velocidade."],
      ["UART0_CLK_CONF", 0x60000078, "", "UART 0: de onde vem o clock, e o divisor dele."],
      ["UART1_CLKDIV", 0x60010014, "-:8 FRAG:4 -:8 CLKDIV:12", "UART 1: o clock dela dividido por isto dá a velocidade."],
      ["UART1_CLK_CONF", 0x60010078, "", "UART 1: de onde vem o clock, e o divisor dele."]]],
    ["sys", "Sistema · relógio e reinício", [
      ["SYSTEM_CPU_PER_CONF", 0x600c0010, "", "Relógio dos núcleos: os 2 últimos bits, 0 é 80 MHz, 1 é 160 e 2 é 240."],
      ["SYSTEM_PERIP_CLK_EN0", 0x600c0018, "", "Periféricos com o relógio ligado."],
      ["RTC_CNTL_RESET_STATE", 0x60008038, "", "Por que cada núcleo começou da última vez.", "ro"]]]
  ];
  // Os dos núcleos não têm endereço no chip: aqui, 0xC0000000 mais núcleo × 256 + número (Esp32.registers)
  const core = (n) => [["PC", 16, "Onde o núcleo está no programa."], ["PS", 17, "Estado do núcleo: nível de interrupção e janela."], ...Array.from({ length: 16 }, (_, i) => [`A${i}`, i, i === 0 ? "Para onde a função volta." : i === 1 ? "Ponta da pilha." : i < 8 ? "Uso da função; de A2 em diante chegam os parâmetros." : "Uso da função e das que ela chama."])]
    .map(([name, k, text]) => [`${name}_${n}`, 0xc0000000 + n * 256 + k, "", text, "ro"]);

  function bitsOf(spec) {
    if (!spec) return null;
    const bits = [];
    for (const part of spec.split(" ")) { const [name, n = 1] = part.split(":"); for (let i = Number(n) - 1; i >= 0; i--) bits.push(name === "-" ? null : { name: Number(n) > 1 ? `${name}${i}` : name, text: "" }); }
    bits.forEach((b, i) => { if (b) b.bit = 31 - i; });
    return bits;
  }
  const count = (v) => { let n = 0; for (let x = v >>> 0; x; x = (x & (x - 1)) >>> 0) n++; return n; };

  function build(raw, summarize) {
    const ALL = [], GROUPS = [...raw, ["core0", "Núcleo 0", core(0)], ["core1", "Núcleo 1", core(1)]].map(([id, title, regs]) => ({ id, title, regs: regs.map(([name, addr, spec, text, flag]) => { const r = { id: name, name, addr, text, group: id, size: 32, bits: bitsOf(spec), readOnly: flag === "ro", index: ALL.length }; ALL.push(r); return r; }) }));
    const BY_ID = new Map(ALL.map((r) => [r.id, r])), at = (regs, name) => regs[BY_ID.get(name).index] ?? 0;
    const M = { wide: 32, GROUPS, CORE: [], ALL, BY_ID, SREG: null, valueOf: (regs, r) => (regs[r.index] ?? 0) >>> 0, dataOf: (state) => state.regs, OPEN: ["fav", "gpio", "ledc"],
      summary: (id, regs) => summarize(id, (name) => at(regs, name)),
      head: (state) => [["PC 0", state.regs[BY_ID.get("PC_0").index]], ["PC 1", state.regs[BY_ID.get("PC_1").index]]] };
    return M;
  }

  // Uma frase por grupo, com o que os registradores dizem agora
  const outputs = (g) => { const n = count(g("GPIO_ENABLE")); return `${n} ${n === 1 ? "saída" : "saídas"}, ${count(g("GPIO_OUT") & g("GPIO_ENABLE"))} em alto`; };
  const timer = (v, bits, clock) => { const res = v & (2 ** bits - 1), div = ((v >>> bits) & 0x3ffff) / 256; return res && div ? `${Math.round(clock / div / 2 ** res)} Hz, ${res} bits` : ""; };
  const reading = (v) => (v & 0x10000 ? `última leitura ${v & 0xffff}` : "");
  function classic(id, g) {
    if (id === "gpio") return outputs(g);
    if (id === "ledc") return timer(g("LEDC_HSTIMER0_CONF"), 5, 80e6) || timer(g("LEDC_LSTIMER0_CONF"), 5, 80e6) || "desligado";
    if (id === "adc") return reading(g("SENS_SAR_MEAS_START1"));
    if (id === "i2c") { const n = (g("I2C_SCL_LOW_PERIOD") & 0x3fff) + (g("I2C_SCL_HIGH_PERIOD") & 0x3fff); return n ? `${Math.round(80e6 / n / 1000)} kHz` : "desligado"; }
    if (id === "uart") { const baud = (v) => { const d = (v & 0xfffff) + ((v >>> 20) & 15) / 16; return d ? Math.round(80e6 / d) : 0; }; return `${baud(g("UART0_CLKDIV"))} e ${baud(g("UART2_CLKDIV"))} bauds`; }
    if (id === "sys") return `${[80, 160, 240][g("DPORT_CPU_PER_CONF") & 3] || 240} MHz`;
    return "";
  }
  function s3(id, g) {
    if (id === "gpio") return outputs(g);
    if (id === "ledc") return timer(g("LEDC_TIMER0_CONF"), 4, { 1: 80e6, 2: 17.5e6, 3: 40e6 }[g("LEDC_CONF") & 3] || 0) || "desligado";
    if (id === "adc") return reading(g("SENS_SAR_MEAS1_CTRL2"));
    if (id === "touch") { const v = g("SENS_SAR_TOUCH_CHN_ST"), on = []; for (let i = 1; i < 15; i++) if (v & (1 << i)) on.push(i); return on.length ? `tocado: ${on.join(", ")}` : ""; }
    if (id === "i2c") { const n = (g("I2C_SCL_LOW_PERIOD") & 0x1ff) + (g("I2C_SCL_HIGH_PERIOD") & 0x1ff) + ((g("I2C_SCL_HIGH_PERIOD") >>> 9) & 127), c = g("I2C_CLK_CONF"); return n ? `${Math.round((c & (1 << 20) ? 17.5e6 : 40e6) / ((c & 255) + 1) / n / 1000)} kHz` : "desligado"; }
    if (id === "sys") return `${[80, 160, 240][g("SYSTEM_CPU_PER_CONF") & 3] || 240} MHz`;
    return "";
  }

  root.ESP32 = build(CLASSIC, classic);
  root.ESP32S3 = build(S3, s3);
  if (typeof module !== "undefined" && module.exports) module.exports = { ESP32: root.ESP32, ESP32S3: root.ESP32S3 };
})(typeof window !== "undefined" ? window : globalThis);
