/* =========================================================================
   SPICE Studio — arduino/atmega328p-map.js
   Os registradores do ATmega328P (Uno e Nano) e do ATmega2560 (Mega): nome, endereço na memória de dados, grupo, bits e o que
   cada um faz, e um resumo em português de como cada periférico está ligado. Sem DOM. tests/spice/arduino-map.test.mjs confere com o cabeçalho do compilador.
   Exposto em window.ATmega328P e window.ATmega2560 (e module.exports para testes: o do 328P, com o outro em .mega).
========================================================================= */
(function (root) {
  "use strict";

  const F = 16e6, Chips = root.AvrChips || (typeof require === "function" ? require("./avr-chips.js") : null);
  // Bits do 7 ao 0; "-" é reservado. "8" repete o nome com o número (PORTB7 a PORTB0), "": o registrador é um número inteiro
  const RAW328 = [
    ["portb", "Porta B · pinos 8 a 13", [
      ["PORTB", 0x25, "8", "Saída: 1 põe o pino em 5 V. Em um pino de entrada, 1 liga o pull-up."],
      ["DDRB", 0x24, "DDB", "Direção: 1 é saída, 0 é entrada."],
      ["PINB", 0x23, "8", "O que se lê nos pinos agora. Escrever 1 inverte o bit de PORTB."]]],
    ["portc", "Porta C · A0 a A5", [
      ["PORTC", 0x28, "- PORTC6 PORTC5 PORTC4 PORTC3 PORTC2 PORTC1 PORTC0", "Saída: 1 põe o pino em 5 V. Em um pino de entrada, 1 liga o pull-up."],
      ["DDRC", 0x27, "- DDC6 DDC5 DDC4 DDC3 DDC2 DDC1 DDC0", "Direção: 1 é saída, 0 é entrada."],
      ["PINC", 0x26, "- PINC6 PINC5 PINC4 PINC3 PINC2 PINC1 PINC0", "O que se lê nos pinos agora. Escrever 1 inverte o bit de PORTC."]]],
    ["portd", "Porta D · pinos 0 a 7", [
      ["PORTD", 0x2b, "8", "Saída: 1 põe o pino em 5 V. Em um pino de entrada, 1 liga o pull-up."],
      ["DDRD", 0x2a, "DDD", "Direção: 1 é saída, 0 é entrada."],
      ["PIND", 0x29, "8", "O que se lê nos pinos agora. Escrever 1 inverte o bit de PORTD."]]],
    ["timer0", "Timer 0 · millis, pinos 5 e 6", [
      ["TCNT0", 0x46, "", "Contador do Timer 0."],
      ["OCR0A", 0x47, "", "Valor de comparação A: PWM do pino 6."],
      ["OCR0B", 0x48, "", "Valor de comparação B: PWM do pino 5."],
      ["TCCR0A", 0x44, "COM0A1 COM0A0 COM0B1 COM0B0 - - WGM01 WGM00", "Modo do Timer 0 e o que ele faz nos pinos."],
      ["TCCR0B", 0x45, "FOC0A FOC0B - - WGM02 CS02 CS01 CS00", "Modo e divisor do clock do Timer 0."],
      ["TIMSK0", 0x6e, "- - - - - OCIE0B OCIE0A TOIE0", "Interrupções do Timer 0 ligadas."],
      ["TIFR0", 0x35, "- - - - - OCF0B OCF0A TOV0", "Avisos do Timer 0."]]],
    ["timer1", "Timer 1 · pinos 9 e 10", [
      ["TCNT1", 0x84, "16", "Contador do Timer 1."],
      ["OCR1A", 0x88, "16", "Valor de comparação A: PWM do pino 9."],
      ["OCR1B", 0x8a, "16", "Valor de comparação B: PWM do pino 10."],
      ["ICR1", 0x86, "16", "Topo da contagem em alguns modos, ou o instante capturado."],
      ["TCCR1A", 0x80, "COM1A1 COM1A0 COM1B1 COM1B0 - - WGM11 WGM10", "Modo do Timer 1 e o que ele faz nos pinos."],
      ["TCCR1B", 0x81, "ICNC1 ICES1 - WGM13 WGM12 CS12 CS11 CS10", "Modo e divisor do clock do Timer 1."],
      ["TCCR1C", 0x82, "FOC1A FOC1B - - - - - -", "Comparação forçada do Timer 1."],
      ["TIMSK1", 0x6f, "- - ICIE1 - - OCIE1B OCIE1A TOIE1", "Interrupções do Timer 1 ligadas."],
      ["TIFR1", 0x36, "- - ICF1 - - OCF1B OCF1A TOV1", "Avisos do Timer 1."]]],
    ["timer2", "Timer 2 · tone, pinos 3 e 11", [
      ["TCNT2", 0xb2, "", "Contador do Timer 2."],
      ["OCR2A", 0xb3, "", "Valor de comparação A: PWM do pino 11."],
      ["OCR2B", 0xb4, "", "Valor de comparação B: PWM do pino 3."],
      ["TCCR2A", 0xb0, "COM2A1 COM2A0 COM2B1 COM2B0 - - WGM21 WGM20", "Modo do Timer 2 e o que ele faz nos pinos."],
      ["TCCR2B", 0xb1, "FOC2A FOC2B - - WGM22 CS22 CS21 CS20", "Modo e divisor do clock do Timer 2."],
      ["TIMSK2", 0x70, "- - - - - OCIE2B OCIE2A TOIE2", "Interrupções do Timer 2 ligadas."],
      ["TIFR2", 0x37, "- - - - - OCF2B OCF2A TOV2", "Avisos do Timer 2."],
      ["ASSR", 0xb6, "- EXCLK AS2 TCN2UB OCR2AUB OCR2BUB TCR2AUB TCR2BUB", "Timer 2 com cristal próprio.", "off"],
      ["GTCCR", 0x43, "TSM - - - - - PSRASY PSRSYNC", "Zera os divisores de clock dos timers.", "off"]]],
    ["adc", "ADC · analogRead", [
      ["ADC", 0x78, "16", "Resultado da última conversão, de 0 a 1023.", "ro"],
      ["ADMUX", 0x7c, "REFS1 REFS0 ADLAR - MUX3 MUX2 MUX1 MUX0", "Referência de tensão e canal."],
      ["ADCSRA", 0x7a, "ADEN ADSC ADATE ADIF ADIE ADPS2 ADPS1 ADPS0", "Controle do ADC."],
      ["ADCSRB", 0x7b, "- ACME - - - ADTS2 ADTS1 ADTS0", "O que dispara a conversão automática.", "off"],
      ["DIDR0", 0x7e, "- - ADC5D ADC4D ADC3D ADC2D ADC1D ADC0D", "Desliga a leitura digital dos pinos analógicos.", "off"],
      ["ACSR", 0x50, "ACD ACBG ACO ACI ACIE ACIC ACIS1 ACIS0", "Comparador analógico.", "off"],
      ["DIDR1", 0x7f, "- - - - - - AIN1D AIN0D", "Desliga a leitura digital dos pinos 6 e 7.", "off"]]],
    ["usart", "Serial · pinos 0 e 1", [
      ["UDR0", 0xc6, "", "Byte recebido. Ler esvazia a caixa, então a janela mostra uma cópia.", "ro"],
      ["UBRR0", 0xc4, "16", "Divisor que dá a velocidade da Serial."],
      ["UCSR0A", 0xc0, "RXC0 TXC0 UDRE0 FE0 DOR0 UPE0 U2X0 MPCM0", "Estado da Serial."],
      ["UCSR0B", 0xc1, "RXCIE0 TXCIE0 UDRIE0 RXEN0 TXEN0 UCSZ02 RXB80 TXB80", "Liga a recepção, o envio e as interrupções da Serial."],
      ["UCSR0C", 0xc2, "UMSEL01 UMSEL00 UPM01 UPM00 USBS0 UCSZ01 UCSZ00 UCPOL0", "Formato: bits, paridade e parada."]]],
    ["twi", "I2C · A4 e A5", [
      ["TWDR", 0xbb, "", "Byte enviado ou recebido."],
      ["TWBR", 0xb8, "", "Divisor que dá a velocidade do I2C."],
      ["TWSR", 0xb9, "TWS7 TWS6 TWS5 TWS4 TWS3 - TWPS1 TWPS0", "Estado da comunicação e divisor."],
      ["TWCR", 0xbc, "TWINT TWEA TWSTA TWSTO TWWC TWEN - TWIE", "Controle do I2C."],
      ["TWAR", 0xba, "TWA6 TWA5 TWA4 TWA3 TWA2 TWA1 TWA0 TWGCE", "Endereço deste chip, como escravo."],
      ["TWAMR", 0xbd, "TWAM6 TWAM5 TWAM4 TWAM3 TWAM2 TWAM1 TWAM0 -", "Bits do endereço que não importam."]]],
    ["spi", "SPI · pinos 10 a 13", [
      ["SPDR", 0x4e, "", "Byte enviado ou recebido.", "ro"],
      ["SPCR", 0x4c, "SPIE SPE DORD MSTR CPOL CPHA SPR1 SPR0", "Controle do SPI."],
      ["SPSR", 0x4d, "SPIF WCOL - - - - - SPI2X", "Estado do SPI."]]],
    ["int", "Interrupções externas", [
      ["EICRA", 0x69, "- - - - ISC11 ISC10 ISC01 ISC00", "Em que mudança do pino 2 (INT0) e do 3 (INT1) interromper."],
      ["EIMSK", 0x3d, "- - - - - - INT1 INT0", "Interrupções dos pinos 2 e 3 ligadas."],
      ["EIFR", 0x3c, "- - - - - - INTF1 INTF0", "Avisos dos pinos 2 e 3."],
      ["PCICR", 0x68, "- - - - - PCIE2 PCIE1 PCIE0", "Interrupção por mudança, por grupo de pinos."],
      ["PCIFR", 0x3b, "- - - - - PCIF2 PCIF1 PCIF0", "Avisos de mudança."],
      ["PCMSK0", 0x6b, "PCINT7 PCINT6 PCINT5 PCINT4 PCINT3 PCINT2 PCINT1 PCINT0", "Pinos 8 a 13 que contam para a mudança."],
      ["PCMSK1", 0x6c, "- PCINT14 PCINT13 PCINT12 PCINT11 PCINT10 PCINT9 PCINT8", "A0 a A5 que contam para a mudança."],
      ["PCMSK2", 0x6d, "PCINT23 PCINT22 PCINT21 PCINT20 PCINT19 PCINT18 PCINT17 PCINT16", "Pinos 0 a 7 que contam para a mudança."]]],
    ["eeprom", "EEPROM", [
      ["EEAR", 0x41, "16", "Endereço, de 0 a 1023."],
      ["EEDR", 0x40, "", "Byte lido ou a gravar."],
      ["EECR", 0x3f, "- - EEPM1 EEPM0 EERIE EEMPE EEPE EERE", "Controle da EEPROM."]]],
    ["power", "Watchdog, energia e outros", [
      ["WDTCSR", 0x60, "WDIF WDIE WDP3 WDCE WDE WDP2 WDP1 WDP0", "Watchdog: reinicia o chip se o programa travar."],
      ["CLKPR", 0x61, "CLKPCE - - - CLKPS3 CLKPS2 CLKPS1 CLKPS0", "Divisor do clock do chip."],
      ["MCUSR", 0x54, "- - - - WDRF BORF EXTRF PORF", "Por que o chip reiniciou.", "off"],
      ["MCUCR", 0x55, "- BODS BODSE PUD - - IVSEL IVCE", "Controle geral.", "off"],
      ["SMCR", 0x53, "- - - - SM2 SM1 SM0 SE", "Modos de dormir.", "off"],
      ["PRR", 0x64, "PRTWI PRTIM2 PRTIM0 - PRTIM1 PRSPI PRUSART0 PRADC", "Desliga periféricos para poupar energia.", "off"],
      ["OSCCAL", 0x66, "", "Ajuste do oscilador interno.", "off"],
      ["SPMCSR", 0x57, "SPMIE RWWSB SIGRD RWWSRE BLBSET PGWRT PGERS SPMEN", "Gravação da Flash pelo programa.", "off"],
      ["GPIOR0", 0x3e, "", "Byte livre para o programa."],
      ["GPIOR1", 0x4a, "", "Byte livre para o programa."],
      ["GPIOR2", 0x4b, "", "Byte livre para o programa."]]]
  ];

  /* ---------- ATmega2560 ----------
     Os periféricos que os dois chips têm usam a mesma tabela; as portas, os timers e as Seriais a mais saem de um molde */
  const portRegs = (p, at, bits = 8) => { const names = (x) => (bits === 8 ? (x === "DD" ? `DD${p}` : "8") : Array.from({ length: 8 }, (_, i) => (7 - i < bits ? `${x}${p}${7 - i}` : "-")).join(" "));
    return [[`PORT${p}`, at + 2, names("PORT"), "Saída: 1 põe o pino em 5 V. Em um pino de entrada, 1 liga o pull-up."], [`DDR${p}`, at + 1, names("DD"), "Direção: 1 é saída, 0 é entrada."], [`PIN${p}`, at, names("PIN"), `O que se lê nos pinos agora. Escrever 1 inverte o bit de PORT${p}.`]]; };
  const PORTS = [["A", 0x20, "pinos 22 a 29"], ["B", 0x23, "pinos 10 a 13 e 50 a 53"], ["C", 0x26, "pinos 30 a 37"], ["D", 0x29, "pinos 18 a 21 e 38"], ["E", 0x2c, "pinos 0 a 3 e 5"], ["F", 0x2f, "A0 a A7"], ["G", 0x32, "pinos 4 e 39 a 41"], ["H", 0x100, "pinos 6 a 9, 16 e 17"], ["J", 0x103, "pinos 14 e 15"], ["K", 0x106, "A8 a A15"], ["L", 0x109, "pinos 42 a 49"]];
  const TIMERS2560 = { 0: { pins: [13, 4], ext: 38 }, 1: { pins: [11, 12, 13], wide: true }, 2: { pins: [10, 9] }, 3: { pins: [5, 2, 3], wide: true }, 4: { pins: [6, 7, 8], wide: true }, 5: { pins: [46, 45, 44], wide: true, ext: 47 } };
  const wideTimer = (n, at, mask, flags) => { const [a, b, c] = TIMERS2560[n].pins; return [`timer${n}`, `Timer ${n} · pinos ${a}, ${b} e ${c}`, [
    [`TCNT${n}`, at + 4, "16", `Contador do Timer ${n}.`], [`OCR${n}A`, at + 8, "16", `Valor de comparação A: PWM do pino ${a}.`], [`OCR${n}B`, at + 10, "16", `Valor de comparação B: PWM do pino ${b}.`], [`OCR${n}C`, at + 12, "16", `Valor de comparação C: PWM do pino ${c}.`], [`ICR${n}`, at + 6, "16", "Topo da contagem em alguns modos, ou o instante capturado."],
    [`TCCR${n}A`, at, `COM${n}A1 COM${n}A0 COM${n}B1 COM${n}B0 COM${n}C1 COM${n}C0 WGM${n}1 WGM${n}0`, `Modo do Timer ${n} e o que ele faz nos pinos.`], [`TCCR${n}B`, at + 1, `ICNC${n} ICES${n} - WGM${n}3 WGM${n}2 CS${n}2 CS${n}1 CS${n}0`, `Modo e divisor do clock do Timer ${n}.`],
    [`TCCR${n}C`, at + 2, `FOC${n}A FOC${n}B FOC${n}C - - - - -`, `Comparação forçada do Timer ${n}.`], [`TIMSK${n}`, mask, `- - ICIE${n} - OCIE${n}C OCIE${n}B OCIE${n}A TOIE${n}`, `Interrupções do Timer ${n} ligadas.`], [`TIFR${n}`, flags, `- - ICF${n} - OCF${n}C OCF${n}B OCF${n}A TOV${n}`, `Avisos do Timer ${n}.`]]]; };
  // Os nomes da Serial n, a partir dos da Serial 0
  const serialName = (name, n) => name.replace(/^(UCSZ|UMSEL|UPM)0/, `$1${n}`).replace(/^(RXC|TXC|UDRE|FE|DOR|UPE|U2X|MPCM|RXCIE|TXCIE|UDRIE|RXEN|TXEN|RXB8|TXB8|USBS|UCPOL|UDR|UBRR)0$/, `$1${n}`).replace(/^UCSR0/, `UCSR${n}`);
  const RAW2560 = (() => {
    const same = (id) => RAW328.find((g) => g[0] === id), change = (group, regs, title = group[1]) => [group[0], title, group[2].map((x) => regs[x[0]] || x).concat(regs.more || [])];
    const pwm = (id, a, b, title) => { const g = same(id), n = id.slice(-1); return change(g, { [`OCR${n}A`]: [`OCR${n}A`, g[2][1][1], "", `Valor de comparação A: PWM do pino ${a}.`], [`OCR${n}B`]: [`OCR${n}B`, g[2][2][1], "", `Valor de comparação B: PWM do pino ${b}.`] }, title); };
    const serial = (n, at, pins) => [n ? `usart${n}` : "usart", `Serial${n || ""} · pinos ${pins}`, same("usart")[2].map(([name, addr, bits, text, flag]) => [serialName(name, n), addr - 0xc0 + at, bits.split(" ").map((b) => serialName(b, n)).join(" "), n && name === "UDR0" ? "Byte recebido. O que sai por esta Serial não aparece no Monitor." : text, flag])];
    const bits = (prefix, from) => Array.from({ length: 8 }, (_, i) => `${prefix}${from - i}`).join(" "), digital = (from) => Array.from({ length: 8 }, (_, i) => `ADC${from - i}D`).join(" ");
    return [
      ...PORTS.map(([p, at, where]) => [`port${p.toLowerCase()}`, `Porta ${p} · ${where}`, portRegs(p, at, p === "G" ? 6 : 8)]),
      pwm("timer0", 13, 4, "Timer 0 · millis, pinos 13 e 4"), wideTimer(1, 0x80, 0x6f, 0x36), pwm("timer2", 10, 9, "Timer 2 · tone, pinos 10 e 9"), wideTimer(3, 0x90, 0x71, 0x38), wideTimer(4, 0xa0, 0x72, 0x39), wideTimer(5, 0x120, 0x73, 0x3a),
      change(same("adc"), { ADMUX: ["ADMUX", 0x7c, "REFS1 REFS0 ADLAR MUX4 MUX3 MUX2 MUX1 MUX0", "Referência de tensão e canal."], ADCSRB: ["ADCSRB", 0x7b, "- ACME - - MUX5 ADTS2 ADTS1 ADTS0", "MUX5 escolhe A8 a A15; o resto, o que dispara a conversão automática."],
        DIDR0: ["DIDR0", 0x7e, digital(7), "Desliga a leitura digital de A0 a A7.", "off"], DIDR1: ["DIDR1", 0x7f, "- - - - - - AIN1D AIN0D", "Desliga a leitura digital dos pinos do comparador.", "off"], more: [["DIDR2", 0x7d, digital(15), "Desliga a leitura digital de A8 a A15.", "off"]] }),
      serial(0, 0xc0, "0 e 1, a do USB"), serial(1, 0xc8, "19 e 18"), serial(2, 0xd0, "17 e 16"), serial(3, 0x130, "15 e 14"),
      ["twi", "I2C · pinos 20 e 21", same("twi")[2]], ["spi", "SPI · pinos 50 a 53", same("spi")[2]],
      ["int", "Interrupções externas", [
        ["EICRA", 0x69, Array.from({ length: 8 }, (_, i) => `ISC${3 - (i >> 1)}${1 - (i & 1)}`).join(" "), "Em que mudança interromper: INT0 a INT3, os pinos 21, 20, 19 e 18."], ["EICRB", 0x6a, Array.from({ length: 8 }, (_, i) => `ISC${7 - (i >> 1)}${1 - (i & 1)}`).join(" "), "Em que mudança interromper: INT4 e INT5, os pinos 2 e 3."],
        ["EIMSK", 0x3d, bits("INT", 7), "Interrupções externas ligadas."], ["EIFR", 0x3c, bits("INTF", 7), "Avisos das interrupções externas."], ...same("int")[2].slice(3, 5),
        ["PCMSK0", 0x6b, bits("PCINT", 7), "Pinos 10 a 13 e 50 a 53 que contam para a mudança."], ["PCMSK1", 0x6c, bits("PCINT", 15), "Pinos 0, 14 e 15 que contam para a mudança."], ["PCMSK2", 0x6d, bits("PCINT", 23), "A8 a A15 que contam para a mudança."]]],
      change(same("eeprom"), { EEAR: ["EEAR", 0x41, "16", "Endereço, de 0 a 4095."] }),
      change(same("power"), { MCUSR: ["MCUSR", 0x54, "- - - JTRF WDRF BORF EXTRF PORF", "Por que o chip reiniciou.", "off"], MCUCR: ["MCUCR", 0x55, "JTD - - PUD - - IVSEL IVCE", "Controle geral.", "off"], PRR: ["PRR0", 0x64, same("power")[2].find((x) => x[0] === "PRR")[2], "Desliga periféricos para poupar energia.", "off"],
        more: [["PRR1", 0x65, "- - PRTIM5 PRTIM4 PRTIM3 PRUSART3 PRUSART2 PRUSART1", "Desliga periféricos para poupar energia.", "off"], ["RAMPZ", 0x5b, "", "Com Z, o endereço das leituras na Flash além dos 64 KB."], ["EIND", 0x5c, "", "Com Z, para onde vão os saltos além dos 128 KB."],
          ["XMCRA", 0x74, "SRE SRL2 SRL1 SRL0 SRW11 SRW10 SRW01 SRW00", "Memória externa.", "off"], ["XMCRB", 0x75, "XMBK - - - - XMM2 XMM1 XMM0", "Memória externa.", "off"], ["OCDR", 0x51, "", "Depuração por JTAG.", "off"]] })
    ];
  })();

  /* chip: de avr-chips.js · timers: { n: { pins: dos canais, wide: 16 bits, ext: pino do clock externo } } · own: o que só este chip tem:
     bits: textos · ain: pinos do comparador · watched(PCINT n) → [porta, bit] · other(porta, bit): nome de quem não é pino da placa
     fixed: bits que só o chip muda · external: [INT n, porta, bit] · channel(dados, val) e refs: do ADC */
  function build(chip, RAW, timers, own) {
    const TIMER_BIT = (n, a, b, c) => ({
      [`COM${n}A1`]: `Com COM${n}A0, o que o timer faz no pino ${a}: 10 é o PWM comum, 11 é o PWM invertido.`, [`COM${n}A0`]: `Com COM${n}A1, o que o timer faz no pino ${a}.`,
      [`COM${n}B1`]: `Com COM${n}B0, o que o timer faz no pino ${b}: 10 é o PWM comum, 11 é o PWM invertido.`, [`COM${n}B0`]: `Com COM${n}B1, o que o timer faz no pino ${b}.`,
      [`FOC${n}A`]: "Força uma comparação A agora.", [`FOC${n}B`]: "Força uma comparação B agora.",
      [`TOIE${n}`]: "Interrompe quando o contador dá a volta.", [`OCIE${n}A`]: "Interrompe quando o contador chega a A.", [`OCIE${n}B`]: "Interrompe quando o contador chega a B.",
      [`TOV${n}`]: "O contador deu a volta.", [`OCF${n}A`]: "O contador chegou a A.", [`OCF${n}B`]: "O contador chegou a B.",
      ...(c && { [`COM${n}C1`]: `Com COM${n}C0, o que o timer faz no pino ${c}: 10 é o PWM comum, 11 é o PWM invertido.`, [`COM${n}C0`]: `Com COM${n}C1, o que o timer faz no pino ${c}.`, [`FOC${n}C`]: "Força uma comparação C agora.", [`OCIE${n}C`]: "Interrompe quando o contador chega a C.", [`OCF${n}C`]: "O contador chegou a C." })
    });
    const BIT = {
      ...Object.assign({}, ...Object.entries(timers).map(([n, t]) => TIMER_BIT(n, ...t.pins))),
      TSM: "Segura os divisores parados.", PSRASY: "Zera o divisor do Timer 2.", PSRSYNC: "Zera o divisor dos Timers 0 e 1.",
      EXCLK: "Clock externo no Timer 2.", AS2: "Timer 2 com cristal de relógio.",
      REFS1: "Com REFS0, a referência: 00 AREF, 01 5 V, 11 1,1 V interno.", REFS0: "Com REFS1, a referência: 00 AREF, 01 5 V, 11 1,1 V interno.", ADLAR: "Alinha o resultado à esquerda.",
      ADEN: "Liga o ADC.", ADSC: "Começa uma conversão; fica em 1 até ela acabar.", ADATE: "Conversão automática. O emulador ainda não faz.", ADIF: "A conversão acabou.", ADIE: "Interrompe quando a conversão acaba.",
      ACME: "Usa os canais do ADC no comparador.", ACD: "Desliga o comparador.", ACBG: "Compara com 1,1 V.", ACO: "Saída do comparador.", ACI: "O comparador mudou.", ACIE: "Interrompe quando o comparador muda.", ACIC: "O comparador captura no Timer 1.", ACIS1: "Em que mudança avisar.", ACIS0: "Em que mudança avisar.",
      RXC0: "Há um byte recebido esperando.", TXC0: "Tudo o que havia para enviar já saiu.", UDRE0: "Pode receber o próximo byte para enviar.", FE0: "Erro de formato no byte recebido.", DOR0: "Um byte se perdeu: chegou antes de o anterior ser lido.", UPE0: "Erro de paridade.", U2X0: "Dobra a velocidade.", MPCM0: "Modo de vários processadores.",
      RXCIE0: "Interrompe quando chega um byte.", TXCIE0: "Interrompe quando o envio acaba.", UDRIE0: "Interrompe quando pode receber outro byte para enviar.", RXEN0: "Liga a recepção no pino 0.", TXEN0: "Liga o envio no pino 1.", RXB80: "Nono bit recebido.", TXB80: "Nono bit a enviar.",
      UMSEL01: "Tipo de Serial: 00 é a comum.", UMSEL00: "Tipo de Serial: 00 é a comum.", UPM01: "Paridade: 00 nenhuma, 10 par, 11 ímpar.", UPM00: "Paridade: 00 nenhuma, 10 par, 11 ímpar.", USBS0: "Dois bits de parada.", UCPOL0: "Borda do clock no modo síncrono.",
      TWGCE: "Responde ao endereço geral.", TWINT: "O I2C terminou um passo e espera o programa.", TWEA: "Responde que recebeu.", TWSTA: "Pede para começar uma comunicação.", TWSTO: "Encerra a comunicação.", TWWC: "TWDR foi escrito na hora errada.", TWEN: "Liga o I2C.", TWIE: "Interrompe a cada passo.",
      SPIE: "Interrompe quando um byte termina.", SPE: "Liga o SPI.", DORD: "Bit menos significativo primeiro.", MSTR: "Este chip é o mestre.", CPOL: "Clock parado em alto.", CPHA: "Lê na segunda borda.", SPIF: "O byte terminou.", WCOL: "SPDR foi escrito na hora errada.", SPI2X: "Dobra a velocidade.",
      ISC11: "INT1: 00 em baixo, 01 qualquer mudança, 10 descida, 11 subida.", ISC10: "INT1: 00 em baixo, 01 qualquer mudança, 10 descida, 11 subida.", ISC01: "INT0: 00 em baixo, 01 qualquer mudança, 10 descida, 11 subida.", ISC00: "INT0: 00 em baixo, 01 qualquer mudança, 10 descida, 11 subida.",
      INT1: "Liga a interrupção do pino 3.", INT0: "Liga a interrupção do pino 2.", INTF1: "O pino 3 pediu interrupção.", INTF0: "O pino 2 pediu interrupção.",
      PCIE2: "Mudança nos pinos 0 a 7.", PCIE1: "Mudança em A0 a A5.", PCIE0: "Mudança nos pinos 8 a 13.", PCIF2: "Mudou um dos pinos 0 a 7.", PCIF1: "Mudou um de A0 a A5.", PCIF0: "Mudou um dos pinos 8 a 13.",
      EEPM1: "Modo de gravação.", EEPM0: "Modo de gravação.", EERIE: "Interrompe quando a EEPROM está pronta.", EEMPE: "Autoriza a gravação pelos próximos 4 ciclos.", EEPE: "Grava; fica em 1 até acabar, em 3,4 ms.", EERE: "Lê.",
      WDIF: "O watchdog venceu.", WDIE: "O watchdog interrompe em vez de reiniciar.", WDCE: "Autoriza mudar o watchdog pelos próximos 4 ciclos.", WDE: "O watchdog reinicia o chip.", CLKPCE: "Autoriza mudar o divisor.",
      WDRF: "Reiniciado pelo watchdog.", BORF: "Reiniciado por falta de tensão.", EXTRF: "Reiniciado pelo pino RESET.", PORF: "Reiniciado ao ligar.",
      BODS: "Desliga a proteção de tensão ao dormir.", BODSE: "Autoriza mudar BODS.", PUD: "Desliga todos os pull-ups.", IVSEL: "Vetores de interrupção no bootloader.", IVCE: "Autoriza mudar IVSEL.", SE: "Permite dormir.",
      PRTWI: "Desliga o I2C.", PRTIM2: "Desliga o Timer 2.", PRTIM0: "Desliga o Timer 0.", PRTIM1: "Desliga o Timer 1.", PRSPI: "Desliga o SPI.", PRUSART0: "Desliga a Serial.", PRADC: "Desliga o ADC.",
      SPMIE: "Interrompe quando a gravação acaba.", RWWSB: "Flash ocupada.", SIGRD: "Lê a assinatura do chip.", RWWSRE: "Libera a Flash.", BLBSET: "Travas.", PGWRT: "Grava a página.", PGERS: "Apaga a página.", SPMEN: "Autoriza a próxima instrução SPM.",
      I: "Interrupções permitidas.", T: "Bit livre para cópias.", H: "Vai-um do bit 3, para contas em decimal.", S: "Sinal: N ou V, mas não os dois.", V: "Estouro com sinal.", N: "Resultado negativo.", Z: "Resultado zero.", C: "Vai-um.",
      ...own.bits
    };
    // Bits em série: [padrão, texto]
    const SERIES = [
      [/^ICNC\d$/, () => "Filtro de ruído da captura."], [/^ICES\d$/, () => "Captura na subida (1) ou na descida (0)."], [/^ICIE\d$/, () => "Interrompe em uma captura."], [/^ICF\d$/, () => "Houve uma captura. O emulador ainda não captura."],
      [/^PORT([A-L])(\d)$/, (m) => `${pinName(m[1], m[2])}: em 1, 5 V na saída ou pull-up na entrada.`], [/^DD([A-L])(\d)$/, (m) => `${pinName(m[1], m[2])}: 1 é saída.`],
      [/^PIN([A-L])(\d)$/, (m) => `${pinName(m[1], m[2])}: 1 é alto.`], [/^WGM(\d)\d$/, (m) => `Um dos bits do modo do Timer ${m[1]}.`], [/^CS(\d)\d$/, (m) => `Um dos bits do divisor do Timer ${m[1]}. Todos em 0: parado.`],
      [/^MUX\d$/, () => "Um dos bits do canal lido."], [/^ADPS\d$/, () => "Um dos bits do divisor do ADC."], [/^ADTS\d$/, () => "O que dispara a conversão automática."], [/^ADC(\d+)D$/, (m) => `Desliga a leitura digital de A${m[1]}.`], [/^AIN(\d)D$/, (m) => `Desliga a leitura digital do pino ${own.ain[m[1]]}.`],
      [/^UCSZ\d\d$/, () => "Um dos bits do tamanho do byte: 011 são 8."], [/^TWS\d$/, () => "Um dos bits do código de estado."], [/^TWPS\d$/, () => "Um dos bits do divisor do I2C."], [/^TWAM?\d$/, () => "Um dos bits do endereço."], [/^SPR\d$/, () => "Um dos bits do divisor do SPI."],
      [/^PCINT(\d+)$/, (m) => `${pinName(...own.watched(Number(m[1])))} conta para a mudança.`], [/^WDP\d$/, () => "Um dos bits do tempo do watchdog."], [/^CLKPS\d$/, () => "Um dos bits do divisor do clock."], [/^SM\d$/, () => "Um dos bits do modo de dormir."], [/UB$/, () => "Escrita ainda em andamento."]
    ];
    const NAMES = new Map(Object.entries(chip.pins).map(([name, [port, bit]]) => [port + bit, name[0] === "d" ? `Pino ${name.slice(1)}` : name.toUpperCase()]));
    const pinName = (port, bit) => NAMES.get(port + bit) || own.other(port, Number(bit));
    const about = (bit) => { if (BIT[bit]) return BIT[bit]; for (const [re, text] of SERIES) { const m = re.exec(bit); if (m) return text(m); } return ""; };

    // Zeram ao receber 1 · mudam só pelo chip
    const CLEAR = { has: (n) => /^(TOV\d|OCF\d[ABC]|ICF\d|INTF\d|PCIF\d|ADIF|TWINT|TXC\d|ACI|WDIF)$/.test(n) };
    const FIXED = { has: (n) => /^(RXC\d|UDRE\d|FE\d|DOR\d|UPE\d|RXB8\d|SPIF|WCOL|ACO|TWS\d|TWWC|TCN2UB|OCR2[AB]UB|TCR2[AB]UB|RWWSB)$/.test(n) || own.fixed.includes(n) };

    const GROUPS = RAW.map(([id, title, regs]) => ({
      id, title,
      regs: regs.map(([name, addr, bits, text, flag]) => {
        const wide = bits === "16", prefix = bits === "8" ? name : /^DD[A-L]$/.test(bits) ? bits : null;
        const names = prefix ? Array.from({ length: 8 }, (_, i) => `${prefix}${7 - i}`) : bits && !wide ? bits.split(" ") : null;
        return {
          id: name.toLowerCase(), name, addr, wide, text, group: id, off: flag === "off", readOnly: flag === "ro", toggles: /^PIN[A-L]$/.test(name),
          // Do 7 ao 0; em um registrador que é um número, os bits não têm nome
          bits: names && names.map((n, i) => (n === "-" ? null : { name: n, bit: 7 - i, text: about(n), clears: CLEAR.has(n), fixed: flag === "ro" || FIXED.has(n) }))
        };
      })
    }));
    const SREG = { id: "sreg", name: "SREG", addr: 0x5f, wide: false, text: "Estado do processador.", group: "cpu", bits: [..."ITHSVNZC"].map((n, i) => ({ name: n, bit: 7 - i, text: about(n), clears: false, fixed: false })) };
    const CORE = [
      ...Array.from({ length: 32 }, (_, i) => ({ id: `r${i}`, name: `R${i}`, addr: i, wide: false, bits: null, group: "core", text: i === 1 ? "O compilador conta com 0 aqui." : i < 2 ? "Resultado de multiplicações e rascunho." : "Registrador do processador." })),
      ...[["X", 26], ["Y", 28], ["Z", 30]].map(([name, addr]) => ({ id: name.toLowerCase(), name, addr, wide: true, bits: null, group: "core", text: `R${addr + 1} e R${addr} juntos: um endereço.` }))
    ];
    const ALL = [SREG, ...GROUPS.flatMap((g) => g.regs), ...CORE], BY_ID = new Map(ALL.map((r) => [r.id, r]));
    const valueOf = (data, r) => (r.wide ? data[r.addr] | (data[r.addr + 1] << 8) : data[r.addr]);

    /* ---------- resumos ---------- */
    const num = (v, digits = 3) => String(Number(v.toPrecision(digits))).replace(".", ",");
    const hertz = (f) => (f >= 1e6 ? `${num(f / 1e6)} MHz` : f >= 1e3 ? `${num(f / 1e3)} kHz` : `${num(f)} Hz`);
    const on = (d, name, bit) => (valueOf(d, BY_ID.get(name)) >> bit) & 1;
    const val = (d, name) => valueOf(d, BY_ID.get(name));

    function port(letter) {
      return (d) => {
        const list = (test) => [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => NAMES.has(letter + i) && test(i)).map((i) => pinName(letter, i).replace("Pino ", ""));
        const l = letter.toLowerCase(), ddr = val(d, `ddr${l}`), out = val(d, `port${l}`);
        const outs = list((i) => (ddr >> i) & 1), ups = list((i) => !((ddr >> i) & 1) && (out >> i) & 1);
        return [outs.length ? `saída: ${outs.join(", ")}` : "tudo entrada", ups.length && `pull-up: ${ups.join(", ")}`].filter(Boolean).join(" · ");
      };
    }

    const N01 = [0, 1, 8, 64, 256, 1024], N2 = [0, 1, 8, 32, 64, 128, 256, 1024];
    const W8 = [["normal", 255], ["phase", 255], ["ctc", "a"], ["fast", 255], null, ["phase", "a"], null, ["fast", "a"]];
    const W16 = [["normal", 65535], ["phase", 255], ["phase", 511], ["phase", 1023], ["ctc", "a"], ["fast", 255], ["fast", 511], ["fast", 1023], ["phase", "i"], ["phase", "a"], ["phase", "i"], ["phase", "a"], ["ctc", "i"], null, ["fast", "i"], ["fast", "a"]];
    // { name, freq, pins: [{ pin, duty }] } ou null com o timer parado
    function timer(d, n) {
      const a = val(d, `tccr${n}a`), b = val(d, `tccr${n}b`), cs = b & 7, div = (n === 2 ? N2 : N01)[cs];
      if (!cs) return null;
      if (!div) return { external: true };
      const { wide } = timers[n], wgm = wide ? ((b >> 1) & 12) | (a & 3) : ((b >> 1) & 4) | (a & 3), mode = (wide ? W16 : W8)[wgm];
      if (!mode) return { reserved: true };
      const [kind, limit] = mode, top = limit === "a" ? val(d, `ocr${n}a`) : limit === "i" ? val(d, `icr${n}`) : limit;
      const freq = kind === "phase" ? F / (2 * div * Math.max(1, top)) : F / (div * (top + 1));
      const pins = [["a", 6], ["b", 4], ["c", 2]].slice(0, timers[n].pins.length).flatMap(([ch, shift], i) => {
        const com = (a >> shift) & 3, pin = timers[n].pins[i], ocr = val(d, `ocr${n}${ch}`);
        if (com < 2 || (kind !== "phase" && kind !== "fast")) return com ? [{ pin }] : [];
        const duty = Math.min(1, kind === "fast" ? (ocr + 1) / (top + 1) : ocr / Math.max(1, top));
        return [{ pin, duty: com === 3 ? 1 - duty : duty }];
      });
      return { kind, top, freq, div, pins };
    }
    const MODE = { normal: "contagem livre", ctc: "conta até o limite", fast: "PWM rápido", phase: "PWM de fase correta" };
    const timerText = (n) => (d) => {
      const t = timer(d, n);
      if (!t) return "parado";
      if (t.external) return timers[n].ext === undefined ? "conta pulsos de um pino que a placa não tem" : `conta os pulsos do pino ${timers[n].ext}`;
      if (t.reserved) return "modo reservado";
      const bits = Math.log2(t.top + 1);
      return [`${MODE[t.kind]}${(t.kind === "fast" || t.kind === "phase") && Number.isInteger(bits) ? ` de ${bits} bits` : ""}`, hertz(t.freq),
        ...t.pins.map((p) => (p.duty === undefined ? `muda o pino ${p.pin}` : `${num(p.duty * 100)}% no pino ${p.pin}`))].join(", ");
    };

    const SUMMARY = {
      ...Object.fromEntries([...new Set(Object.values(chip.pins).map(([p]) => p))].map((p) => [`port${p.toLowerCase()}`, port(p)])),
      ...Object.fromEntries(Object.keys(timers).map((n) => [`timer${n}`, timerText(Number(n))])),
      adc(d) {
        if (!on(d, "adcsra", 7)) return "desligado";
        const mux = val(d, "admux"), div = Math.max(2, 1 << (val(d, "adcsra") & 7));
        return `lê ${own.channel(d, val)}, referência ${own.refs[mux >> 6]}, ${num((13 * div * 1e6) / F)} µs por leitura`;
      },
      ...Object.fromEntries(own.usarts.map((n) => [n ? `usart${n}` : "usart", (d) => {
        const rx = on(d, `ucsr${n}b`, 4), tx = on(d, `ucsr${n}b`, 3);
        if (!rx && !tx) return "desligada";
        const c = val(d, `ucsr${n}c`), bits = 5 + ((c >> 1) & 3), baud = F / ((on(d, `ucsr${n}a`, 1) ? 8 : 16) * (val(d, `ubrr${n}`) + 1));
        const near = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000, 2000000].find((b) => Math.abs(baud / b - 1) < 0.045);
        return `${near || Math.round(baud)} bauds, ${bits}${["N", "?", "E", "O"][(c >> 4) & 3]}${(c >> 3) & 1 ? 2 : 1}${rx && tx ? "" : rx ? ", só recebe" : ", só envia"}`;
      }])),
      twi: (d) => (on(d, "twcr", 2) ? hertz(F / (16 + 2 * val(d, "twbr") * 4 ** (val(d, "twsr") & 3))) : "desligado"),
      spi(d) {
        const c = val(d, "spcr");
        return c & 64 ? `${c & 16 ? "mestre" : "escravo"}, ${hertz(F / ([4, 16, 64, 128][c & 3] / (on(d, "spsr", 0) ? 2 : 1)))}, modo ${(c >> 2) & 3}` : "desligado";
      },
      int(d) {
        const when = ["em baixo", "a cada mudança", "na descida", "na subida"], list = [], small = (t) => t.toLowerCase().replace(/^a/, "A");
        for (const [n, port, bit] of own.external) if (on(d, "eimsk", n)) list.push(`${small(pinName(port, bit))} ${when[(val(d, n < 4 ? "eicra" : "eicrb") >> ((n & 3) * 2)) & 3]}`);
        for (let n = 0; n < 24; n++) if (on(d, "pcicr", n >> 3) && on(d, `pcmsk${n >> 3}`, n & 7)) list.push(`${small(pinName(...own.watched(n)))} a cada mudança`);
        return list.join(" · ") || "nenhuma";
      },
      power: (d) => { const w = val(d, "wdtcsr"); return w & 0x48 ? `watchdog de ${num(0.016 * 2 ** ((w & 7) | ((w >> 2) & 8)))} s` : "watchdog desligado"; }
    };

    return { F, GROUPS, CORE, SREG, ALL, BY_ID, valueOf, timer, summary: (group, data) => SUMMARY[group]?.(data) || "", pinName };
  }

  // Os nove bits da Serial n contam a mesma coisa que os da 0
  const again = (n, bits) => Object.fromEntries(["RXC0", "TXC0", "UDRE0", "FE0", "DOR0", "UPE0", "U2X0", "MPCM0", "RXCIE0", "TXCIE0", "UDRIE0", "RXEN0", "TXEN0", "RXB80", "TXB80", "UMSEL01", "UMSEL00", "UPM01", "UPM00", "USBS0", "UCPOL0"].map((b) => [serialName(b, n), bits[b] || ""]));
  const SERIAL = { RXC0: "Há um byte recebido esperando.", TXC0: "Tudo o que havia para enviar já saiu.", UDRE0: "Pode receber o próximo byte para enviar.", FE0: "Erro de formato no byte recebido.", DOR0: "Um byte se perdeu: chegou antes de o anterior ser lido.", UPE0: "Erro de paridade.", U2X0: "Dobra a velocidade.", MPCM0: "Modo de vários processadores.",
    RXCIE0: "Interrompe quando chega um byte.", TXCIE0: "Interrompe quando o envio acaba.", UDRIE0: "Interrompe quando pode receber outro byte para enviar.", RXEN0: "Liga a recepção.", TXEN0: "Liga o envio.", RXB80: "Nono bit recebido.", TXB80: "Nono bit a enviar.",
    UMSEL01: "Tipo de Serial: 00 é a comum.", UMSEL00: "Tipo de Serial: 00 é a comum.", UPM01: "Paridade: 00 nenhuma, 10 par, 11 ímpar.", UPM00: "Paridade: 00 nenhuma, 10 par, 11 ímpar.", USBS0: "Dois bits de parada.", UCPOL0: "Borda do clock no modo síncrono." };
  const EXT2560 = [[0, "D", 0], [1, "D", 1], [2, "D", 2], [3, "D", 3], [4, "E", 4], [5, "E", 5], [6, "E", 6], [7, "E", 7]];
  const mega = build(Chips.m2560, RAW2560, TIMERS2560, {
    bits: { ...again(1, SERIAL), ...again(2, SERIAL), ...again(3, SERIAL), REFS1: "Com REFS0, a referência: 00 AREF, 01 5 V, 10 1,1 V, 11 2,56 V internos.", REFS0: "Com REFS1, a referência: 00 AREF, 01 5 V, 10 1,1 V, 11 2,56 V internos.",
      ...Object.fromEntries(EXT2560.flatMap(([n, p, b]) => { const pin = Object.entries(Chips.m2560.pins).find(([, x]) => x[0] === p && x[1] === b)?.[0].slice(1), of = pin ? `do pino ${pin}` : "de um pino que a placa não tem", isc = `INT${n}: 00 em baixo, 01 qualquer mudança, 10 descida, 11 subida.`; return [[`INT${n}`, `Liga a interrupção ${of}.`], [`INTF${n}`, `Aviso ${of}.`], [`ISC${n}1`, isc], [`ISC${n}0`, isc]]; })),
      PCIE2: "Mudança em A8 a A15.", PCIE1: "Mudança nos pinos 0, 14 e 15.", PCIE0: "Mudança nos pinos 10 a 13 e 50 a 53.", PCIF2: "Mudou um de A8 a A15.", PCIF1: "Mudou um dos pinos 0, 14 e 15.", PCIF0: "Mudou um dos pinos 10 a 13 e 50 a 53.",
      JTRF: "Reiniciado pelo JTAG.", JTD: "Desliga o JTAG.", PRTIM3: "Desliga o Timer 3.", PRTIM4: "Desliga o Timer 4.", PRTIM5: "Desliga o Timer 5.", PRUSART1: "Desliga a Serial1.", PRUSART2: "Desliga a Serial2.", PRUSART3: "Desliga a Serial3.",
      SRE: "Liga a memória externa.", SRL2: "Divisão da memória externa.", SRL1: "Divisão da memória externa.", SRL0: "Divisão da memória externa.", SRW11: "Espera da memória externa.", SRW10: "Espera da memória externa.", SRW01: "Espera da memória externa.", SRW00: "Espera da memória externa.", XMBK: "Segura o barramento da memória externa.", XMM2: "Pinos livres da porta C.", XMM1: "Pinos livres da porta C.", XMM0: "Pinos livres da porta C." },
    ain: ["(sem pino)", 5], watched: (n) => (n < 8 ? ["B", n] : n === 8 ? ["E", 0] : n < 16 ? ["J", n - 9] : ["K", n - 16]), other: () => "Sem pino na placa", fixed: [], usarts: [0, 1, 2, 3], external: EXT2560,
    channel(d, val) { const mux = (val(d, "admux") & 31) | (val(d, "adcsrb") & 8 ? 32 : 0); return mux < 8 ? `A${mux}` : mux >= 32 && mux < 40 ? `A${mux - 24}` : mux === 30 ? "1,1 V" : mux === 31 ? "0 V" : "uma diferença entre pinos"; }, refs: ["AREF", "5 V", "1,1 V", "2,56 V"]
  });
  const api = build(Chips.m328, RAW328, { 0: { pins: [6, 5], ext: 4 }, 1: { pins: [9, 10], wide: true, ext: 5 }, 2: { pins: [11, 3] } }, {
    bits: {}, ain: [6, 7], watched: (n) => ["BCD"[n >> 3], n & 7], other: (port) => (port === "B" ? "Cristal" : "RESET"), fixed: ["PORTC6", "DDC6", "PINC6"], usarts: [0], external: [[0, "D", 2], [1, "D", 3]],
    channel(d, val) { const ch = val(d, "admux") & 15; return ch < 6 ? `A${ch}` : ch === 8 ? "temperatura" : ch === 14 ? "1,1 V" : ch === 15 ? "0 V" : `canal ${ch}`; }, refs: ["AREF", "5 V", "reservada", "1,1 V"]
  });
  api.mega = mega;
  root.ATmega328P = api;
  root.ATmega2560 = mega;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
