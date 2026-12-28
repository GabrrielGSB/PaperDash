# Plano de Expansão — Novos Modelos 3D Procedurais (SPICE Studio & 3D Studio CAD)

> **Projeto:** PaperDash (`js/spice/3d-models/`)  
> **Data:** 27/12/2026  
> **Objetivo:** Expandir o catálogo `SPICE_3D_CATALOG` com novos componentes eletrônicos, módulos de potência, conectores de painel, displays, sensores e peças mecânicas com dimensões reais de datasheet, priorizando **recortes, furações e encaixes CAD** no 3D Studio em modo híbrido.

---

## Diretrizes Técnicas para Todos os Novos Modelos

1. **Unidade e Origem:** `1 unidade Three.js = 1 mm`. Superfície de apoio/montagem em `y = 0` (ou flange de painel claramente referenciada).
2. **Fidelidade CAD:** Todas as dimensões externas, posições de furos de montagem (M2/M2.5/M3), diâmetros de bucha/rosca e janelas de display devem ser verificadas contra datasheets oficiais antes de fechar o modelo.
3. **Grade de Protoboard:** Componentes through-hole mantêm pinos alinhados a múltiplos de `PITCH = 2.54 mm`; módulos de painel/gabinete declaram `pins` nas coordenadas reais dos terminais.
4. **Arquitetura Modular:**
   - Módulos eletrônicos, placas, displays e drivers → `js/spice/3d-models/ics-and-boards.js` (ou novo módulo `modules-and-power.js` se `ics-and-boards.js` ficar muito extenso).
   - Passivos e controles rotativos/lineares → `js/spice/3d-models/passives.js`.
   - Peças puramente mecânicas e conectores de gabinete → novo módulo opcional `js/spice/3d-models/enclosure-hardware.js`.
   - Registro obrigatório em `SPICE_3D_CATALOG` e `createComponent3D()` em `js/spice/3d-models/index.js`.
5. **Interatividade (`userData`):** Sempre expor hooks compatíveis com o inspetor 3D (`setPosition`, `setClosed`, `setAngle`, `setLevel`, `setText`) quando o componente possuir parte móvel ou luminosa.

---

## Lote 1 — Fonte de Bancada, Potência & Painel (Prioridade P1 — ✅ Implementado em `power-and-panel.js`)

Foco em projetos de fontes ajustáveis, carregadores e caixas de alimentação com recortes frontais/traseiros.

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Conversor Buck LM2596** | `buck_lm2596` | `43,0 × 21,0 × 14,0 mm` | 2 furos Ø3,0 mm diagonais (`36,0 × 16,0 mm`) | PCB azul, CI TO-263, trimpot 3296W, indutor 33 µH, 2 eletrolíticos |
| 2 | **Conversor Boost MT3608** *(novo)* | `boost_mt3608` | `36,0 × 17,0 × 6,5 mm` | Pads de solda nas bordas (compacto) | PCB azul, trimpot 3296W, indutor SMD 22 µH, diodo SS34 |
| 3 | **Conversor Buck 5A XL4015** *(novo)* | `buck_xl4015` | `54,0 × 23,0 × 18,0 mm` | 4 furos M3 nos cantos + dissipador | PCB azul, 2 trimpots (CC/CV), bornes KRE 2 vias, LEDs de carga |
| 4 | **Voltímetro/Amperímetro DSN-VC288 (0.28")** | `meter_dsn_vc288` | `48,0 × 29,0 × 21,0 mm` | Recorte retangular **`45,5 × 26,5 mm`** | Moldura preta de encaixe por travas, 2 linhas de 3 dígitos (vermelho/azul), `setText` |
| 5 | **Bornes Banana 4 mm de Painel** | `banana_jack_4mm` | Flange Ø11,5 mm, comp. ~32 mm | Furo de painel **`Ø8,0 mm`** (c/ chanfro antirrotação) | Versões Vermelho/Preto/Amarelo, porca sextavada + arruela + olhal |
| 6 | **Conector de Aviação GX16 (2/4 pinos)** | `conn_gx16_4p` | Rosca M16×0,75, comp. ~21 mm | Furo de painel **`Ø16,0 mm`** (D-cut `14,5 mm`) | Corpo metálico cromado, anel roscado, pinos numerados |
| 7 | **Tomada IEC C14 c/ Chave e Fusível** | `iec_c14_switch` | `58,0 × 49,0 × 28,0 mm` | Recorte **`47,5 × 27,5 mm`** + 2 furos M3 (`40,0 mm`) | Corpo preto, chave gangorra vermelha iluminada (`setClosed`), gaveta de fusível |
| 8 | **Porta-Fusível de Painel 5×20 mm** | `fuse_holder_panel` | Ø15,0 mm tampa, comp. ~38 mm | Furo de painel **`Ø12,0 mm`** (D-cut `11,0 mm`) | Tampa rosqueada com fenda, porca plástica, terminais faston |
| 9 | **Conector XT60 de Painel (XT60E-M)** | `conn_xt60_panel` | `28,0 × 16,0 × 16,5 mm` | Recorte **`16,0 × 8,2 mm`** + 2 furos M3 (`20,0 mm`) | Corpo amarelo com aba de parafusar, contatos dourados chanfrados |

---

## Lote 2 — Robótica, Drivers & Atuadores Mecânicos (Prioridade P1 — ✅ Implementado em `robotics-and-drivers.js`)

Completa o ecossistema de motores e mecanismos já iniciado com SG90, 28BYJ-48 e Motor DC TT.

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 10 | **Motor de Passo NEMA 17 (42×40 mm)** | `stepper_nema17` | `42,3 × 42,3 × 40,0 mm`, eixo Ø5 mm × 24 mm | 4 furos M3 em **`31,0 × 31,0 mm`**, piloto central **`Ø22,0 mm`** | Corpo preto/alumínio, chanfros, conector JST-PH 6 vias, eixo D giratório (`setPosition`) |
| 11 | **Ponte H L298N** | `driver_l298n` | `43,0 × 43,0 × 27,0 mm` | 4 furos M3 em **`37,0 × 37,0 mm`** | PCB vermelha, dissipador preto grande, 3 bornes KRE azuis, jumpers ENA/ENB |
| 12 | **Driver ULN2003 (p/ 28BYJ-48)** | `driver_uln2003` | `35,0 × 32,0 × 10,0 mm` | 4 furos M3 nos cantos (`29,0 × 26,0 mm`) | PCB azul/verde, CI DIP-16, conector branco JST-XH 5 vias, 4 LEDs SMD A–D |
| 13 | **Driver StepStick A4988 / TMC2209** *(novo)* | `driver_a4988` | `20,4 × 15,2 × 11,5 mm` | 2 fileiras 8 pinos, passo `12,7 mm` (5×PITCH) | PCB vermelha/roxa, trimpot SMD, mini dissipador alumínio azul/preto |
| 14 | **Servo Motor MG996R (Padrão)** | `servo_mg996r` | `40,7 × 19,7 × 42,9 mm` (abas `54,5 mm`) | Recorte **`41,0 × 20,2 mm`**, 4 furos em `49,5 × 10,0 mm` | Corpo preto, engrenagem metálica, chifre branco giratório (`setAngle`) |
| 15 | **Micro Switch Fim de Curso (KW11-3Z)** | `limit_switch_kw11` | `20,0 × 10,6 × 6,4 mm` | 2 furos Ø2,3 mm espaçados em **`9,5 mm`** | Corpo preto, alavanca metálica com rolete articulável (`setClosed`), 3 terminais |
| 16 | **Módulo Relé 1 Canal c/ Optoacoplador** | `relay_mod_1ch` | `50,5 × 26,0 × 18,5 mm` | 4 furos M3 em **`44,5 × 20,5 mm`** | PCB azul, Songle SRD, borne KRE 3 vias, opto PC817, 2 LEDs |
| 17 | **Módulo Relé 2 Canais** *(novo)* | `relay_mod_2ch` | `50,5 × 38,5 × 18,5 mm` | 4 furos M3 em **`44,5 × 33,0 mm`** | 2× Songle SRD, 2 bornes KRE 3 vias, jumper JD-VCC |
| 18 | **Módulo Relé de Estado Sólido (SSR G3MB-202P)** *(novo)* | `relay_ssr_1ch` | `34,0 × 25,0 × 25,0 mm` | 4 furos M3 nos cantos | PCB azul, bloco SSR Omron preto, borne KRE 2 vias + fusível |

---

## Lote 3 — Displays, HMI & Áudio de Painel (Prioridade P2) — ✅ Implementado (`displays-and-hmi.js`)

Modelos que definem a face frontal de gabinetes, controladores, sintetizadores e painéis interativos.

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 19 | **Display 7-Seg 4 Dígitos TM1637** | `display_tm1637` | `42,0 × 24,0 × 12,0 mm` | 4 furos M2 em **`38,0 × 20,0 mm`**, janela `30 × 14 mm` | Módulo 4 dígitos com dois-pontos central (`setText`), header 4 pinos |
| 20 | **Display LCD 20×4 I2C** | `lcd_20x4_i2c` | `98,0 × 60,0 × 13,5 mm` | Janela **`76,0 × 25,2 mm`**, 4 furos M3 em **`93,0 × 55,0 mm`** | Moldura preta, variantes azul/verde, mochila I2C traseira |
| 21 | **Display OLED 1.3" I2C (SH1106)** *(novo)* | `oled_130_i2c` | `35,4 × 33,5 × 4,3 mm` | Janela **`30,0 × 15,0 mm`**, 4 furos M2 em `30,4 × 28,5 mm` | PCB azul, vidro preto com borda fina e flat cable inferior |
| 22 | **Display TFT 1.8" SPI (ST7735)** | `tft_18_st7735` | `55,0 × 34,5 × 6,5 mm` | Janela **`35,0 × 28,0 mm`**, 4 furos M3 nos cantos | PCB vermelha, slot SD metálico no verso, header 8 pinos |
| 23 | **Display TFT 2.4" SPI (ILI9341)** | `tft_24_ili9341` | `77,0 × 42,7 × 6,5 mm` | Janela **`49,0 × 36,7 mm`**, 4 furos M3 (`71,5 × 37,0 mm`) | PCB vermelha, tela resistiva, slot SD traseiro |
| 24 | **Matriz de LED 8×8 MAX7219** | `led_matrix_8x8` | `32,0 × 32,0 × 14,0 mm` | 4 furos M3 em **`27,0 × 27,0 mm`** | Bloco 64 LEDs vermelhos, PCB verde, headers entrada/cascata |
| 25 | **Anel de LED Endereçável WS2812B (12 LEDs)** *(novo)* | `neopixel_ring_12` | Ø37,0 mm externo / Ø23,3 mm interno × 3,2 mm | Alojamento circular **`Ø37,5 mm`** | PCB preta circular, 12 LEDs SMD 5050 emissores (`setLevel`) |
| 26 | **Jack Áudio P2 3.5 mm de Painel (PJ-392A)** | `jack_p2_panel` | Bucha M6, comp. 18,0 mm | Furo de painel **`Ø6,2 mm`** | Corpo preto, rosca e porca cromada, 3 terminais de solda |
| 27 | **Jack Áudio P10 6.35 mm (Mono/Estéreo)** | `jack_p10_panel` | Bucha 3/8" (9,5 mm), comp. 28 mm | Furo de painel **`Ø9,6 mm`** | Lâminas de mola metálicas visíveis, arruela + porca sextavada |
| 28 | **Potenciômetro Deslizante Linear 60 mm** *(novo)* | `slide_pot_60mm` | `75,0 × 9,0 × 6,5 mm` (curso 60 mm) | Rasgo frontal **`62,0 × 2,5 mm`** + 2 furos M2 (`71,0 mm`) | Carcaça metálica + alavanca móvel (`setPosition`) |
| 29 | **Botão Arcade 24 mm / 30 mm** *(novo)* | `arcade_btn_24mm` | Flange Ø27 mm, corpo Ø24 mm | Furo de painel **`Ø24,0 mm`** (ou `30,0 mm`) | Cores configuráveis, microswitch inferior, `setClosed` |
| 30 | **Chave Seletora Rotativa 1P6T** *(novo)* | `rotary_sw_1p6t` | Corpo Ø26,0 mm, bucha M9 | Furo de painel **`Ø9,5 mm`** + furo trava antirrotação | Eixo estriado Ø6 mm giratório (`setPosition`), terminais radiais |

---

## Lote 4 — Placas Microcontroladoras & Comunicação (Prioridade P2) — ✅ Implementado (`mcus-and-comms.js`)

Amplia o suporte além de Arduino Uno, Nano e ESP32 DevKit V1.

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 31 | **Raspberry Pi Pico / Pico W** | `rpi_pico` | `51,0 × 21,0 × 3,9 mm` | 4 furos M2 em **`47,0 × 11,4 mm`**, USB na borda | PCB verde, chip RP2040, botão BOOTSEL, 40 pinos (`17,78 mm` entre fileiras) |
| 32 | **ESP32-CAM (AI-Thinker)** | `esp32_cam` | `40,5 × 27,0 × 11,5 mm` | Recorte frontal lente **`Ø8,5 mm`** + slot MicroSD na borda | Câmera OV2640 com flat, LED flash SMD, blindagem ESP32-S |
| 33 | **Wemos D1 Mini (ESP8266)** | `wemos_d1_mini` | `34,2 × 25,6 × 5,0 mm` | Recorte USB na borda, 2×8 pinos (`22,86 mm`) | PCB azul, módulo ESP-12F com antena PCB, botão reset lateral |
| 34 | **Arduino Mega 2560** *(novo)* | `arduino_mega2560` | `101,5 × 53,3 × 14,0 mm` | 6 furos M3 padrão Arduino Mega + USB-B + Jack P4 | PCB azul-petróleo, ATmega2560 QFP, barramento duplo traseiro 36 pinos |
| 35 | **Raspberry Pi 4 / 5** *(novo)* | `raspberry_pi_4` | `85,0 × 56,0 × 17,0 mm` | 4 furos M2.5 em **`58,0 × 49,0 mm`** + recortes USB/LAN/HDMI/USB-C | Essencial para modelagem de cases CAD completos de SBC |
| 36 | **STM32F103C8T6 (Blue Pill)** *(novo)* | `stm32_bluepill` | `53,0 × 22,8 × 5,5 mm` | 2×20 pinos (`15,24 mm` entre fileiras), USB na borda | PCB azul, jumpers BOOT0/1 amarelos, header SWD traseiro |
| 37 | **Módulo Leitor MicroSD SPI** | `module_microsd` | `42,0 × 24,0 × 5,0 mm` | 4 furos M2 (`37,0 × 19,0 mm`) + fenda **`13,0 × 2,5 mm`** na borda | Gaiola metálica MicroSD, regulador AMS1117, 6 pinos 90° |
| 38 | **Módulo Bluetooth HC-05 / HC-06** *(novo)* | `module_hc05` | `37,3 × 15,5 × 4,5 mm` | Header 6 pinos 90° na borda | Placa filha verde sobre base azul, antena PCB zigue-zague, botão AT |
| 39 | **Módulo GPS NEO-6M c/ Antena Cerâmica** *(novo)* | `module_gps_neo6m` | PCB `36,0 × 26,0 mm` + Antena `25,0 × 25,0 × 7,0 mm` | 4 furos M3 + janela superior para antena cerâmica | Módulo u-blox metálico, bateria backup MS621FE, conector U.FL |

---

## Lote 5 — Sensores Especializados (Prioridade P2/P3) — ✅ Implementado (`sensors-specialized.js`)

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 40 | **Sensor DHT22 (AM2302)** | `sensor_dht22` | `25,1 × 15,1 × 7,7 mm` (aba +5,5 mm) | 1 furo Ø3,2 mm na aba superior, 4 pinos passo 2,54 mm | Corpo branco com grade frontal ventilada |
| 41 | **Leitor RFID RC522** | `sensor_rc522` | `60,0 × 40,0 × 4,0 mm` | 4 furos M3 nos cantos (`53,0 × 33,0 mm`) | PCB azul com bobina espiral serigrafada, cristal, 8 pinos |
| 42 | **Célula de Carga 5 kg + HX711** | `loadcell_5kg_hx711` | Barra `80,0 × 12,7 × 12,7 mm` + PCB `34 × 20 mm` | 2×M4 de um lado + 2×M5 do outro (`15 mm` entre centros) | Barra de alumínio com rasgo central "8" e silicone branco |
| 43 | **Sensor Barométrico BME280 / BMP280** *(novo)* | `sensor_bme280` | `15,5 × 11,5 × 2,8 mm` | 1 furo M3 + abertura de ventilação no gabinete | PCB roxa, cápsula metálica diminuta com orifício barométrico |
| 44 | **IMU 6 Eixos MPU-6050 (GY-521)** *(novo)* | `sensor_mpu6050` | `20,5 × 15,8 × 3,2 mm` | 2 furos M3 (`15,5 mm`), 8 pinos 2,54 mm | PCB azul, eixos X/Y serigrafados no topo |
| 45 | **Sensor de Corrente INA219 (I2C)** *(novo)* | `sensor_ina219` | `25,5 × 22,3 × 12,0 mm` | 2 furos M3 (`20,0 mm`), borne KRE 2 vias + resistor shunt R100 | Ideal para projetos de fonte/bateria junto com o LM2596 |
| 46 | **Sensor de Gás MQ-2 / MQ-135** *(novo)* | `sensor_mq2` | PCB `32,0 × 20,0 mm` + cápsula Ø19,0 × 16,5 mm | Recorte circular **`Ø20,0 mm`** no painel para a malha | Tela metálica dupla inoxidável, trimpot + LEDs na PCB |
| 47 | **Sonda de Temperatura DS18B20** *(novo)* | `sensor_ds18b20` | Tubo inox `Ø6,0 × 50,0 mm` + prensa-cabo | Furo/alojamento **`Ø6,2 mm`** | Cápsula metálica cilíndrica + saída de cabo preto |

---

## Lote 6 — Energia, Baterias & Mecânica de Gabinete (Prioridade P1/P2) — ✅ Implementado (`enclosure-hardware.js`)

Peças estruturais e acessórios que transformam o 3D Studio em uma ferramenta completa de montagem mecânica.

| # | Componente | ID Sugerido | Dimensões Nominais (Datasheet) | Recorte / Furação CAD Crítica | Detalhes 3D & Interatividade |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 48 | **Suporte Bateria 2×18650** | `holder_2x18650` | `77,5 × 40,5 × 21,5 mm` | 2 furos M3 no fundo (`46,0 mm`) | 2 células 18650, molas negativas e contatos positivos |
| 49 | **Suporte Bateria 4×AA** | `holder_4xaa` | `62,0 × 58,0 × 15,5 mm` | 2 furos de fixação na base | Corpo preto, 4 pilhas AA modeladas, fios vermelho/preto |
| 50 | **Suporte Bateria Moeda CR2032** *(novo)* | `holder_cr2032` | `Ø23,0 × 6,0 mm` | Pitch pinos `20,0 mm` | Corpo preto com clipe metálico superior e célula prateada |
| 51 | **Placa BMS 2S / 3S 20A (18650)** *(novo)* | `bms_3s_20a` | `59,0 × 20,0 × 3,4 mm` | Espaço plano paralelo ao pack de baterias | PCB verde com 6 MOSFETs SMD, pads B-/B1/B2/B+/P-/P+ |
| 52 | **Cooler 80×80×25 mm** | `cooler_80mm` | `80,0 × 80,0 × 25,0 mm` | 4 furos Ø4,3 mm em **`71,5 × 71,5 mm`**, abertura **`Ø76 mm`** | 7 pás giratórias (`setPosition`), moldura chanfrada |
| 53 | **Grade de Proteção de Ventoinha (40 / 80 mm)** *(novo)* | `fan_grill_40_80` | Ø38 mm (40 mm) / Ø76 mm (80 mm) | Alinhada exatamente à furação 32 mm / 71,5 mm | Arames concêntricos cromados + 4 olhais de fixação |
| 54 | **Espaçadores Sextavados M3 (Standoffs)** | `standoff_m3` | Sextavado `5,5 mm`, alturas `6 / 10 / 15 / 20 mm` | Rosca M3 macho-fêmea ou fêmea-fêmea | Versões Latão e Nylon preto, parametrizável em altura |
| 55 | **Inserto Roscado M3 (Heat-Set)** *(novo)* | `heatset_m3` | `Ø4,6 × 5,7 mm` (padrão CNC Kitchen/Voron) | Furo CAD de alojamento **`Ø4,0 mm × 6,5 mm`** | Latão recartilhado em anéis contrapostos — referência visual para bossas 3D |
| 56 | **Conectores JST-XH (2 / 3 / 4 vias)** *(novo)* | `conn_jst_xh` | Passo `2,50 mm`, altura `7,0 mm`, prof. `5,75 mm` | Folga de encaixe frontal para chicote | Carcaça branca com trava lateral e pinos quadrados |
| 57 | **Conector RJ45 / Ethernet de Painel** *(novo)* | `conn_rj45_panel` | Corpo `26,0 × 21,0 × 30,0 mm` | Recorte padrão D-series **`Ø24,0 mm`** + 2 furos M3 | Excelente para caixas de automação/rede |

---

## Sugestão de Ordem de Execução

1. **Fase A (Painel & Fonte — 9 itens):** Lote 1 completo → cobre quase todos os projetos de fontes de bancada, carregadores e caixas com alimentação AC/DC.
2. **Fase B (Robótica & Fixação — 12 itens):** NEMA 17, L298N, ULN2003, MG996R, KW11-3Z, Módulo Relé 1/2CH, Suporte 2×18650, BMS 3S, Espaçadores M3 e Insertos Heat-Set M3.
3. **Fase C (Displays & Placas — 10 itens):** TM1637, LCD 20×4, OLED 1.3", TFT 1.8"/2.4", MAX7219, ESP32-CAM, Raspberry Pi Pico, Wemos D1 Mini e Leitor MicroSD.
4. **Fase D (Áudio, Sensores & Extras — restante):** P2/P10, Potenciômetro deslizante, Botão Arcade, DHT22, RC522, Load Cell + HX711, BME280, MPU-6050, INA219, MQ-2, DS18B20 e Cooler 80 mm.

---

## Checklist de Validação por Modelo Implementado

- [ ] Dimensões externas (`L × A × P`) conferidas em datasheet oficial.
- [ ] Posição e diâmetro de todos os furos de montagem e recortes conferidos.
- [ ] `group.userData` preenchido com `kind`, `package`, `label`, `pins` e hooks interativos (quando aplicável).
- [ ] Exportado no módulo correspondente e registrado em `SPICE_3D_CATALOG` + `createComponent3D()` em `js/spice/3d-models/index.js`.
- [ ] Validado sem erros de sintaxe (`node --check`) e conferido visualmente no 3D Studio.
