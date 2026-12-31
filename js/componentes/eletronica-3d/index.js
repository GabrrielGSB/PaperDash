/* =========================================================================
   SPICE Studio 3D — index.js
   Catálogo unificado e fábrica createComponent3D(spec) mapeando os
   componentes já implementados em spice-symbols.js e spice-digital-models.js
   para modelos 3D procedurais em Three.js puro.
   ========================================================================= */
import { PITCH } from "./materials.js";
export { PITCH };
export { IEC_COLORS, computeResistorBands, computeResistorBandSpecs, computeInductorBandSpecs, capacitorCeramicCode, parseSpiceValue } from "./textures.js";
export {
  createResistor3D,
  createCapacitor3D,
  createInductor3D,
  createTransformer3D,
  createLdr3D,
  createTrimpot3D,
  createPotentiometerWH1483D,
  WH148_STANDARD_VALUES,
  parseWh148Spec,
  createRotaryEncoderEC113D,
  createCrystalHC49S3D,
  createGlassFuse3D,
  createJumper3D
} from "./passives.js";
export {
  createLed3D,
  createLedRgb3D,
  createDiode3D,
  createTransistorTO92,
  createTransistorTO220,
  createVoltageRegulatorTO220,
  createBridgeRectifier3D,
  createHeatsinkTO2203D,
  createDisplay7Seg3D
} from "./semiconductors.js";
export {
  createDipIC3D,
  createTactileSwitch3D,
  createSlideSwitch3D,
  createRelay3D,
  createBattery9V3D,
  createPowerSupplyModule3D,
  createArduinoUno3D,
  createBreadboard3D,
  createBuzzer3D,
  createDipSwitch3D,
  createTerminalBlockKRE3D,
  createDcJackP43D,
  createUltrasonicHCSR043D,
  createServoSG903D,
  createDht113D,
  createLcd16x23D,
  createOled0963D,
  createArduinoNano3D,
  createKeypad4x43D,
  createRockerSwitchKCD13D,
  createToggleSwitchMTS1023D,
  createPanelPushButton12mm3D,
  createUsbCBreakout3D,
  createStepper28BYJ483D,
  createMotorDC_TT3D,
  createJoystickKY0233D,
  createPirHCSR5013D,
  createEsp32DevKit3D,
  createTp4056UsbC3D,
  createBatteryHolder186503D,
  createCoolerFan40mm3D
} from "./ics-and-boards.js";
export {
  createBuckLM25963D,
  createBoostMT36083D,
  createBuckXL40153D,
  createBuckXL4015CCCV3D,
  createMeterDSNVC2883D,
  createBananaJack4mm3D,
  createConnectorGX163D,
  createIecC14Switch3D,
  createPanelFuseHolder3D,
  createXt60Panel3D,
  createBenchPowerSupply3D,
  createSignalGenerator3D
} from "./power-and-panel.js";
export {
  createStepperNema173D,
  createDriverL298N3D,
  createDriverULN20033D,
  createDriverA49883D,
  createServoMG996R3D,
  createLimitSwitchKW113D,
  createRelayModule1Ch3D,
  createRelayModule2Ch3D,
  createRelaySSR1Ch3D
} from "./robotics-and-drivers.js";
export {
  createDisplayTM16373D,
  createLcd20x43D,
  createOled1303D,
  createTft18ST77353D,
  createTft24ILI93413D,
  createLedMatrix8x83D,
  createNeoPixelRing123D,
  createAudioJackP2Panel3D,
  createAudioJackP10Panel3D,
  createSlidePot60mm3D,
  createArcadeButton24mm3D,
  createRotarySwitch1P6T3D
} from "./displays-and-hmi.js";
export {
  createRaspberryPiPico3D,
  createEsp32Cam3D,
  createWemosD1Mini3D,
  createArduinoMega25603D,
  createRaspberryPi43D,
  createStm32BluePill3D,
  createMicroSdModule3D,
  createBluetoothHC053D,
  createGpsNeo6m3D
} from "./mcus-and-comms.js";
export {
  createDht223D,
  createRfidRC5223D,
  createLoadCell5kgHX7113D,
  createBme2803D,
  createMpu60503D,
  createIna2193D,
  createGasSensorMQ23D,
  createDs18b20Probe3D
} from "./sensors-specialized.js";
export {
  createBatteryHolder2x186503D,
  createBatteryHolder4xAA3D,
  createBatteryHolderCR20323D,
  createBms3S20A3D,
  createCoolerFan80mm3D,
  createFanGrill3D,
  createStandoffM33D,
  createHeatSetInsertM33D,
  createJstXhConnector3D,
  createRj45PanelDSeries3D,
  createBattery18650Cell3D
} from "./enclosure-hardware.js";

import {
  createResistor3D,
  createCapacitor3D,
  createInductor3D,
  createTransformer3D,
  createLdr3D,
  createTrimpot3D,
  createPotentiometerWH1483D,
  WH148_STANDARD_VALUES,
  createRotaryEncoderEC113D,
  createCrystalHC49S3D,
  createGlassFuse3D,
  createJumper3D
} from "./passives.js";
import {
  createLed3D,
  createLedRgb3D,
  createDiode3D,
  createTransistorTO92,
  createTransistorTO220,
  createVoltageRegulatorTO220,
  createBridgeRectifier3D,
  createHeatsinkTO2203D,
  createDisplay7Seg3D
} from "./semiconductors.js";
import {
  createDipIC3D,
  createTactileSwitch3D,
  createSlideSwitch3D,
  createRelay3D,
  createBattery9V3D,
  createPowerSupplyModule3D,
  createArduinoUno3D,
  createBreadboard3D,
  createBuzzer3D,
  createDipSwitch3D,
  createTerminalBlockKRE3D,
  createDcJackP43D,
  createUltrasonicHCSR043D,
  createServoSG903D,
  createDht113D,
  createLcd16x23D,
  createOled0963D,
  createArduinoNano3D,
  createKeypad4x43D,
  createRockerSwitchKCD13D,
  createToggleSwitchMTS1023D,
  createPanelPushButton12mm3D,
  createUsbCBreakout3D,
  createStepper28BYJ483D,
  createMotorDC_TT3D,
  createJoystickKY0233D,
  createPirHCSR5013D,
  createEsp32DevKit3D,
  createTp4056UsbC3D,
  createBatteryHolder186503D,
  createCoolerFan40mm3D
} from "./ics-and-boards.js";
import {
  createBuckLM25963D,
  createBoostMT36083D,
  createBuckXL40153D,
  createBuckXL4015CCCV3D,
  createMeterDSNVC2883D,
  createBananaJack4mm3D,
  createConnectorGX163D,
  createIecC14Switch3D,
  createPanelFuseHolder3D,
  createXt60Panel3D,
  createBenchPowerSupply3D,
  createSignalGenerator3D
} from "./power-and-panel.js";
import {
  createStepperNema173D,
  createDriverL298N3D,
  createDriverULN20033D,
  createDriverA49883D,
  createServoMG996R3D,
  createLimitSwitchKW113D,
  createRelayModule1Ch3D,
  createRelayModule2Ch3D,
  createRelaySSR1Ch3D
} from "./robotics-and-drivers.js";
import {
  createDisplayTM16373D,
  createLcd20x43D,
  createOled1303D,
  createTft18ST77353D,
  createTft24ILI93413D,
  createLedMatrix8x83D,
  createNeoPixelRing123D,
  createAudioJackP2Panel3D,
  createAudioJackP10Panel3D,
  createSlidePot60mm3D,
  createArcadeButton24mm3D,
  createRotarySwitch1P6T3D
} from "./displays-and-hmi.js";
import {
  createRaspberryPiPico3D,
  createEsp32Cam3D,
  createWemosD1Mini3D,
  createArduinoMega25603D,
  createRaspberryPi43D,
  createStm32BluePill3D,
  createMicroSdModule3D,
  createBluetoothHC053D,
  createGpsNeo6m3D
} from "./mcus-and-comms.js";
import {
  createDht223D,
  createRfidRC5223D,
  createLoadCell5kgHX7113D,
  createBme2803D,
  createMpu60503D,
  createIna2193D,
  createGasSensorMQ23D,
  createDs18b20Probe3D
} from "./sensors-specialized.js";
import {
  createBatteryHolder2x186503D,
  createBatteryHolder4xAA3D,
  createBatteryHolderCR20323D,
  createBms3S20A3D,
  createCoolerFan80mm3D,
  createFanGrill3D,
  createStandoffM33D,
  createHeatSetInsertM33D,
  createJstXhConnector3D,
  createRj45PanelDSeries3D,
  createBattery18650Cell3D
} from "./enclosure-hardware.js";

/** Mapa de CIs comerciais já presentes em js/modulos/spice/modelos/spice-digital-models.js */
export const COMMERCIAL_DIP_MAP = {
  ne555:    { partName: "NE555",   pinsCount: 8,  subtitle: "TIMER" },
  opamp_ideal: { partName: "UA741", pinsCount: 8, subtitle: "OPAMP" },
  comparador:  { partName: "LM393", pinsCount: 8, subtitle: "COMP" },
  "74hc00": { partName: "74HC00",  pinsCount: 14, subtitle: "QUAD NAND" },
  "74hc02": { partName: "74HC02",  pinsCount: 14, subtitle: "QUAD NOR" },
  "74hc04": { partName: "74HC04",  pinsCount: 14, subtitle: "HEX INV" },
  "74hc08": { partName: "74HC08",  pinsCount: 14, subtitle: "QUAD AND" },
  "74hc14": { partName: "74HC14",  pinsCount: 14, subtitle: "SCHMITT" },
  "74hc32": { partName: "74HC32",  pinsCount: 14, subtitle: "QUAD OR" },
  "74hc74": { partName: "74HC74",  pinsCount: 14, subtitle: "DUAL D-FF" },
  "74hc86": { partName: "74HC86",  pinsCount: 14, subtitle: "QUAD XOR" },
  "74hc138":{ partName: "74HC138", pinsCount: 16, subtitle: "DEC 3:8" },
  "74hc161":{ partName: "74HC161", pinsCount: 16, subtitle: "CNT 4-BIT" },
  "74hc595":{ partName: "74HC595", pinsCount: 16, subtitle: "SHIFT 8B" },
  cd4017:   { partName: "CD4017",  pinsCount: 16, subtitle: "JOHNSON" },
  adc8:     { partName: "ADC0804", pinsCount: 20, subtitle: "8-BIT ADC" },
  dac8:     { partName: "DAC0808", pinsCount: 16, subtitle: "8-BIT DAC" }
};

/** Lista completa de presets prontos para vitrine ou paleta 3D */
export const SPICE_3D_CATALOG = [
  // Passivos — Resistores
  { id: "res_carbon_220", category: "Resistores", label: "Resistor 220 Ω (Carbono 1/4W)", build: () => createResistor3D({ value: "220", type: "carbon" }) },
  { id: "res_carbon_1k",  category: "Resistores", label: "Resistor 1 kΩ (Carbono 1/4W)",  build: () => createResistor3D({ value: "1k", type: "carbon" }) },
  { id: "res_carbon_4k7", category: "Resistores", label: "Resistor 4.7 kΩ (Carbono 1/4W)",build: () => createResistor3D({ value: "4.7k", type: "carbon" }) },
  { id: "res_metal_10k",  category: "Resistores", label: "Resistor 10 kΩ (Filme Metálico 1%)", build: () => createResistor3D({ value: "10k", type: "metal" }) },
  { id: "res_power_100",  category: "Resistores", label: "Resistor 100 Ω (Potência 2W)",  build: () => createResistor3D({ value: "100", type: "power", span: 5 }) },
  { id: "ldr_5mm",           category: "Resistores", label: "Fotoresistor LDR 5 mm (GL5528)",      build: () => createLdr3D({ sizeMm: 5 }) },
  { id: "ldr_10mm",          category: "Resistores", label: "Fotoresistor LDR 10 mm (GL10528)",    build: () => createLdr3D({ sizeMm: 10 }) },
  { id: "trim_3296w",        category: "Resistores", label: "Trimpot Multivoltas 3296W (10 kΩ)",   build: () => createTrimpot3D({ value: "10k", variant: "3296w" }) },
  { id: "trim_3362p",        category: "Resistores", label: "Trimpot Quadrado 3362P (10 kΩ)",      build: () => createTrimpot3D({ value: "10k", variant: "3362p" }) },
  { id: "trim_rm065_horiz",  category: "Resistores", label: "Trimpot RM065 Horizontal (10 kΩ)",    build: () => createTrimpot3D({ value: "10k", variant: "rm065_horiz" }) },
  { id: "trim_rm065_vert",   category: "Resistores", label: "Trimpot RM065 Vertical (10 kΩ)",      build: () => createTrimpot3D({ value: "10k", variant: "rm065_vert" }) },
  ...WH148_STANDARD_VALUES.map((item) => ({
    id: `pot_wh148_${item.code.toLowerCase()}`,
    category: "Resistores",
    label: `Potenciômetro Rotativo ${item.code} (${item.display} ${item.taperLabel} — WH148)`,
    build: () => createPotentiometerWH1483D({ value: item.code, withKnob: false })
  })),
  { id: "pot_wh148_knob",    category: "Resistores", label: "Potenciômetro B10K (c/ Knob — WH148)", build: () => createPotentiometerWH1483D({ value: "B10K", withKnob: true }) },

  // Passivos — Capacitores
  { id: "cap_elec_10u",   category: "Capacitores", label: "Eletrolítico 10 µF 50V",       build: () => createCapacitor3D({ value: "10u", variant: "electrolytic", voltage: "50V", sleeveColor: "#111827" }) },
  { id: "cap_elec_100u",  category: "Capacitores", label: "Eletrolítico 100 µF 25V",      build: () => createCapacitor3D({ value: "100u", variant: "electrolytic", voltage: "25V", sleeveColor: "#1e3a8a" }) },
  { id: "cap_elec_1000u", category: "Capacitores", label: "Eletrolítico 1000 µF 25V",     build: () => createCapacitor3D({ value: "1000u", variant: "electrolytic", voltage: "25V", sleeveColor: "#0f766e" }) },
  { id: "cap_cer_100n",   category: "Capacitores", label: "Cerâmico 100 nF (104)",        build: () => createCapacitor3D({ value: "100n", variant: "ceramic" }) },
  { id: "cap_cer_22p",    category: "Capacitores", label: "Cerâmico 22 pF (22)",          build: () => createCapacitor3D({ value: "22p", variant: "ceramic" }) },
  { id: "cap_film_470n",  category: "Capacitores", label: "Filme Poliéster 470 nF 63V",   build: () => createCapacitor3D({ value: "470n", variant: "film", voltage: "63V", sleeveColor: "#eab308" }) },
  { id: "cap_film_1u",    category: "Capacitores", label: "Filme Poliéster 1 µF 100V",    build: () => createCapacitor3D({ value: "1u", variant: "film", voltage: "100V", sleeveColor: "#2563eb" }) },
  { id: "cap_tant_10u",   category: "Capacitores", label: "Tântalo 10 µF 16V",            build: () => createCapacitor3D({ value: "10u", variant: "tantalum", voltage: "16V" }) },

  // Passivos — Indutores
  { id: "ind_toroid",     category: "Indutores",       label: "Indutor Toroidal 100 µH",           build: () => createInductor3D({ value: "100u", variant: "toroid" }) },
  { id: "ind_axial_10u",  category: "Indutores",       label: "Indutor Axial 10 µH",               build: () => createInductor3D({ value: "10u", variant: "axial" }) },
  { id: "ind_axial_100u", category: "Indutores",       label: "Indutor Axial 100 µH",              build: () => createInductor3D({ value: "100u", variant: "axial" }) },
  { id: "ind_axial_1m",   category: "Indutores",       label: "Indutor Axial 1 mH",                build: () => createInductor3D({ value: "1m", variant: "axial" }) },

  // Passivos — Transformadores (8 modelos reais)
  { id: "xfmr_ee_ferrite",   category: "Transformadores", label: "Transformador EE16 Ferrite SMPS",     build: () => createTransformer3D({ variant: "ee_ferrite", label: "EE16 SMPS" }) },
  { id: "xfmr_ee13_vert",    category: "Transformadores", label: "Transformador EE13 Vertical",    build: () => createTransformer3D({ variant: "ee13_vertical", label: "EE13-105" }) },
  { id: "xfmr_uu_choke",     category: "Transformadores", label: "Choke Modo Comum UU10.5 (4 Câmaras)", build: () => createTransformer3D({ variant: "uu_choke", label: "UU10.5 EMI" }) },
  { id: "xfmr_ee83_pulse",   category: "Transformadores", label: "Transformador Pulso EE8.3 (Aberto)",  build: () => createTransformer3D({ variant: "ee83_pulse", label: "EE8.3" }) },
  { id: "xfmr_ei14_audio",   category: "Transformadores", label: "Transformador Áudio EI-14 (600:600)", build: () => createTransformer3D({ variant: "ei14_audio", label: "EI-14 600:600" }) },
  { id: "xfmr_potted_blue",  category: "Transformadores", label: "Transformador Encapsulado BV20 Azul", build: () => createTransformer3D({ variant: "potted_blue", label: "BV20 12V" }) },
  { id: "xfmr_ei_lam",       category: "Transformadores", label: "Transformador EI-28 Laminado 12V",    build: () => createTransformer3D({ variant: "ei_laminated", label: "EI-28 12V" }) },
  { id: "xfmr_toroid",       category: "Transformadores", label: "Transformador Toroidal 15VA",         build: () => createTransformer3D({ variant: "toroid", label: "15VA" }) },

  // Semicondutores e Display
  { id: "led_red",        category: "Semicondutores", label: "LED 5mm Vermelho",          build: () => createLed3D({ color: "#ef4444", level: 0.85 }) },
  { id: "led_green",      category: "Semicondutores", label: "LED 5mm Verde",             build: () => createLed3D({ color: "#22c55e", level: 0.85 }) },
  { id: "led_blue",       category: "Semicondutores", label: "LED 5mm Azul",              build: () => createLed3D({ color: "#3b82f6", level: 0.85 }) },
  { id: "led_yellow",     category: "Semicondutores", label: "LED 5mm Amarelo",           build: () => createLed3D({ color: "#eab308", level: 0.85 }) },
  { id: "led_rgb",        category: "Semicondutores", label: "LED RGB 5mm (4 Pinos)",     build: () => createLedRgb3D() },
  { id: "diode_1n4007",   category: "Semicondutores", label: "Diodo 1N4007 (DO-41)",      build: () => createDiode3D({ model: "1N4007", variant: "rectifier" }) },
  { id: "diode_1n4148",   category: "Semicondutores", label: "Diodo 1N4148 (Vidro DO-35)",build: () => createDiode3D({ model: "1N4148", variant: "signal" }) },
  { id: "zener_5v1",      category: "Semicondutores", label: "Diodo Zener 5.1V (DO-35)",  build: () => createDiode3D({ model: "DZ_5V1", variant: "zener" }) },
  { id: "bjt_npn",        category: "Semicondutores", label: "BJT NPN 2N2222 (TO-92)",    build: () => createTransistorTO92({ model: "2N2222", kind: "bjt_npn" }) },
  { id: "bjt_pnp",        category: "Semicondutores", label: "BJT PNP BC557 (TO-92)",     build: () => createTransistorTO92({ model: "BC557", kind: "bjt_pnp" }) },
  { id: "mos_n",          category: "Semicondutores", label: "MOSFET N IRF540 (TO-220)",  build: () => createTransistorTO220({ model: "IRF540", kind: "mos_n" }) },
  { id: "mos_p",          category: "Semicondutores", label: "MOSFET P IRF9540 (TO-220)", build: () => createTransistorTO220({ model: "IRF9540", kind: "mos_p" }) },
  { id: "reg_lm7805",     category: "Semicondutores", label: "Regulador Linear LM7805 (TO-220)", build: () => createVoltageRegulatorTO220({ model: "LM7805" }) },
  { id: "reg_lm317",      category: "Semicondutores", label: "Regulador Ajustável LM317 (TO-220)", build: () => createVoltageRegulatorTO220({ model: "LM317" }) },
  { id: "bridge_w10m",    category: "Semicondutores", label: "Ponte Retificadora W10M (Redonda)", build: () => createBridgeRectifier3D({ variant: "w10m" }) },
  { id: "bridge_kbp206",  category: "Semicondutores", label: "Ponte Retificadora KBP206 (Em Linha)", build: () => createBridgeRectifier3D({ variant: "kbp206" }) },
  { id: "display7",       category: "Semicondutores", label: "Display 7 Segmentos",       build: () => createDisplay7Seg3D({ color: "#ef4444", initialDigit: 8 }) },

  // CIs DIP (Analógicos e Digitais do SPICE Studio)
  { id: "ic_ua741",       category: "CIs (DIP)",   label: "Amp-Op UA741 (DIP-8)",         build: () => createDipIC3D(COMMERCIAL_DIP_MAP.opamp_ideal) },
  { id: "ic_lm393",       category: "CIs (DIP)",   label: "Comparador LM393 (DIP-8)",     build: () => createDipIC3D(COMMERCIAL_DIP_MAP.comparador) },
  { id: "ic_ne555",       category: "CIs (DIP)",   label: "Temporizador NE555 (DIP-8)",   build: () => createDipIC3D(COMMERCIAL_DIP_MAP.ne555) },
  { id: "ic_74hc00",      category: "CIs (DIP)",   label: "74HC00 Quad NAND (DIP-14)",    build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc00"]) },
  { id: "ic_74hc02",      category: "CIs (DIP)",   label: "74HC02 Quad NOR (DIP-14)",     build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc02"]) },
  { id: "ic_74hc04",      category: "CIs (DIP)",   label: "74HC04 Hex Inv (DIP-14)",      build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc04"]) },
  { id: "ic_74hc08",      category: "CIs (DIP)",   label: "74HC08 Quad AND (DIP-14)",     build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc08"]) },
  { id: "ic_74hc14",      category: "CIs (DIP)",   label: "74HC14 Hex Schmitt (DIP-14)",  build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc14"]) },
  { id: "ic_74hc32",      category: "CIs (DIP)",   label: "74HC32 Quad OR (DIP-14)",      build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc32"]) },
  { id: "ic_74hc74",      category: "CIs (DIP)",   label: "74HC74 Dual D-FF (DIP-14)",    build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc74"]) },
  { id: "ic_74hc86",      category: "CIs (DIP)",   label: "74HC86 Quad XOR (DIP-14)",     build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc86"]) },
  { id: "ic_74hc138",     category: "CIs (DIP)",   label: "74HC138 Dec 3:8 (DIP-16)",     build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc138"]) },
  { id: "ic_74hc161",     category: "CIs (DIP)",   label: "74HC161 Cont. 4b (DIP-16)",    build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc161"]) },
  { id: "ic_74hc595",     category: "CIs (DIP)",   label: "74HC595 Shift 8b (DIP-16)",    build: () => createDipIC3D(COMMERCIAL_DIP_MAP["74hc595"]) },
  { id: "ic_cd4017",      category: "CIs (DIP)",   label: "CD4017 Johnson (DIP-16)",      build: () => createDipIC3D(COMMERCIAL_DIP_MAP.cd4017) },
  { id: "ic_adc0804",     category: "CIs (DIP)",   label: "ADC0804 Conversor A/D (DIP-20)", build: () => createDipIC3D(COMMERCIAL_DIP_MAP.adc8) },
  { id: "ic_dac0808",     category: "CIs (DIP)",   label: "DAC0808 Conversor D/A (DIP-16)", build: () => createDipIC3D(COMMERCIAL_DIP_MAP.dac8) },

  // Controle, Fontes e Placas
  { id: "sw_tactile",     category: "Controle & Fontes", label: "Chave Táctil 6×6 mm",         build: () => createTactileSwitch3D() },
  { id: "sw_slide",       category: "Controle & Fontes", label: "Chave Deslizante SPDT",       build: () => createSlideSwitch3D() },
  { id: "sw_rocker_kcd1", category: "Controle & Fontes", label: "Chave Gangorra KCD1 (21×15 mm)", build: () => createRockerSwitchKCD13D() },
  { id: "sw_toggle_mts102", category: "Controle & Fontes", label: "Chave Alavanca MTS-102 (SPDT)", build: () => createToggleSwitchMTS1023D() },
  { id: "sw_panel_push_12mm", category: "Controle & Fontes", label: "Push-Button de Painel 12 mm", build: () => createPanelPushButton12mm3D() },
  { id: "dip_sw_4",       category: "Controle & Fontes", label: "Chave DIP 4 Posições",        build: () => createDipSwitch3D({ ways: 4 }) },
  { id: "dip_sw_8",       category: "Controle & Fontes", label: "Chave DIP 8 Posições",        build: () => createDipSwitch3D({ ways: 8 }) },
  { id: "encoder_ec11",   category: "Controle & Fontes", label: "Encoder Rotativo EC11 (c/ Botão)", build: () => createRotaryEncoderEC113D({ position: 0 }) },
  { id: "buzzer_5v",      category: "Controle & Fontes", label: "Buzzer Piezoelétrico 5V",     build: () => createBuzzer3D({ voltage: "5V" }) },
  { id: "xtal_16m",       category: "Controle & Fontes", label: "Cristal de Quartzo HC-49S 16 MHz", build: () => createCrystalHC49S3D({ freq: "16.000" }) },
  { id: "xtal_8m",        category: "Controle & Fontes", label: "Cristal de Quartzo HC-49S 8 MHz",  build: () => createCrystalHC49S3D({ freq: "8.000" }) },
  { id: "fuse_5x20",      category: "Controle & Fontes", label: "Fusível de Vidro 5×20 mm c/ Suporte", build: () => createGlassFuse3D({ rating: "2A 250V", withHolder: true }) },
  { id: "heatsink_to220_blk", category: "Controle & Fontes", label: "Dissipador Alumínio TO-220 (Preto)", build: () => createHeatsinkTO2203D({ finish: "black", withScrew: false }) },
  { id: "heatsink_to220_slv", category: "Controle & Fontes", label: "Dissipador Alumínio TO-220 (Prata)", build: () => createHeatsinkTO2203D({ finish: "silver", withScrew: false }) },
  { id: "kre_2p",         category: "Controle & Fontes", label: "Borne KRE 2 Vias (Verde 5.08 mm)", build: () => createTerminalBlockKRE3D({ ways: 2, color: "#16a34a" }) },
  { id: "kre_3p",         category: "Controle & Fontes", label: "Borne KRE 3 Vias (Azul 5.08 mm)",  build: () => createTerminalBlockKRE3D({ ways: 3, color: "#2563eb" }) },
  { id: "dc_jack_p4",     category: "Controle & Fontes", label: "Jack DC P4 (DC-005 5.5×2.1 mm)",   build: () => createDcJackP43D() },
  { id: "usb_c_breakout", category: "Controle & Fontes", label: "Conector USB-C Breakout (6 Pinos)", build: () => createUsbCBreakout3D() },
  { id: "relay_5v",       category: "Controle & Fontes", label: "Relé 5V DC (sw_v)",           build: () => createRelay3D() },
  { id: "battery_9v",     category: "Controle & Fontes", label: "Bateria 9V com Clip",    build: () => createBattery9V3D() },
  { id: "holder_18650",   category: "Controle & Fontes", label: "Suporte Bateria 18650",  build: () => createBatteryHolder186503D() },
  { id: "tp4056_usbc",    category: "Controle & Fontes", label: "Módulo Carregador TP4056 USB-C", build: () => createTp4056UsbC3D() },
  { id: "buck_lm2596",    category: "Controle & Fontes", label: "Conversor Buck LM2596 (43×21 mm)", build: () => createBuckLM25963D() },
  { id: "boost_mt3608",   category: "Controle & Fontes", label: "Conversor Boost MT3608 (36×17 mm)", build: () => createBoostMT36083D() },
  { id: "buck_xl4015",      category: "Controle & Fontes", label: "Conversor Buck 5A XL4015 CV (54×23 mm)",            build: () => createBuckXL40153D() },
  { id: "buck_xl4015_cccv", category: "Controle & Fontes", label: "Conversor Buck 5A XL4015 CC/CV 2 Trimpots (51×26)", build: () => createBuckXL4015CCCV3D() },
  { id: "meter_dsn_vc288",category: "Displays",          label: "Voltímetro/Amperímetro DSN-VC288 (48×29 mm)", build: () => createMeterDSNVC2883D() },
  { id: "banana_jack_red",category: "Controle & Fontes", label: "Borne Banana 4 mm Painel (Vermelho)", build: () => createBananaJack4mm3D({ color: "#dc2626", labelColor: "Vermelho" }) },
  { id: "banana_jack_blk",category: "Controle & Fontes", label: "Borne Banana 4 mm Painel (Preto)",    build: () => createBananaJack4mm3D({ color: "#18181b", labelColor: "Preto" }) },
  { id: "conn_gx16_4p",      category: "Controle & Fontes", label: "Conector Aviação GX16-4 Macho Painel (20.5 mm)",   build: () => createConnectorGX163D({ pinsCount: 4, gender: "male_panel" }) },
  { id: "conn_gx16_4p_plug", category: "Controle & Fontes", label: "Conector Aviação GX16-4 Plugue Fêmea Cabo (35.5)", build: () => createConnectorGX163D({ pinsCount: 4, gender: "female_cable" }) },
  { id: "conn_gx16_4p_pair", category: "Controle & Fontes", label: "Conector Aviação GX16-4 Conjunto M+F (48.7 mm)",   build: () => createConnectorGX163D({ pinsCount: 4, gender: "pair" }) },
  { id: "conn_gx16_2p",      category: "Controle & Fontes", label: "Conector Aviação GX16-2 Macho Painel (2 Pinos)",   build: () => createConnectorGX163D({ pinsCount: 2, gender: "male_panel" }) },
  { id: "conn_gx16_5p",      category: "Controle & Fontes", label: "Conector Aviação GX16-5 Macho Painel (5 Pinos)",   build: () => createConnectorGX163D({ pinsCount: 5, gender: "male_panel" }) },
  { id: "conn_gx16_7p",      category: "Controle & Fontes", label: "Conector Aviação GX16-7 Macho Painel (7 Pinos)",   build: () => createConnectorGX163D({ pinsCount: 7, gender: "male_panel" }) },
  { id: "iec_c14_switch", category: "Controle & Fontes", label: "Tomada IEC C14 c/ Chave e Fusível",   build: () => createIecC14Switch3D() },
  { id: "fuse_holder_panel", category: "Controle & Fontes", label: "Porta-Fusível Painel 5×20 mm (R3-11)", build: () => createPanelFuseHolder3D() },
  { id: "conn_xt60_panel",category: "Controle & Fontes", label: "Conector XT60 de Painel (XT60E-M)",   build: () => createXt60Panel3D() },
  { id: "bench_psu_tower",category: "Controle & Fontes", label: "Fonte de Bancada 30V 10A (Torre Compacta)", build: () => createBenchPowerSupply3D() },
  { id: "signal_gen_compact", category: "Controle & Fontes", label: "Gerador de Sinais 60 MHz 2-CH (Compacto)", build: () => createSignalGenerator3D() },
  { id: "psu_mb102",      category: "Controle & Fontes", label: "Módulo Fonte MB102",     build: () => createPowerSupplyModule3D() },
  { id: "arduino_uno",    category: "Controle & Fontes", label: "Arduino Uno R3",         build: () => createArduinoUno3D() },
  { id: "arduino_nano",   category: "Controle & Fontes", label: "Arduino Nano V3",        build: () => createArduinoNano3D() },
  { id: "arduino_mega2560", category: "Controle & Fontes", label: "Arduino Mega 2560 Rev3", build: () => createArduinoMega25603D() },
  { id: "esp32_devkit",   category: "Controle & Fontes", label: "ESP32 DevKit V1 (30 Pinos)", build: () => createEsp32DevKit3D() },
  { id: "rpi_pico",       category: "Controle & Fontes", label: "Raspberry Pi Pico (RP2040)", build: () => createRaspberryPiPico3D({ wifi: false }) },
  { id: "rpi_pico_w",     category: "Controle & Fontes", label: "Raspberry Pi Pico W (Wi-Fi)", build: () => createRaspberryPiPico3D({ wifi: true }) },
  { id: "esp32_cam",      category: "Controle & Fontes", label: "ESP32-CAM (AI-Thinker OV2640)", build: () => createEsp32Cam3D() },
  { id: "wemos_d1_mini",  category: "Controle & Fontes", label: "Wemos D1 Mini (ESP8266)", build: () => createWemosD1Mini3D() },
  { id: "raspberry_pi_4", category: "Controle & Fontes", label: "Raspberry Pi 4 Model B", build: () => createRaspberryPi43D() },
  { id: "stm32_bluepill", category: "Controle & Fontes", label: "STM32F103C8T6 (Blue Pill)", build: () => createStm32BluePill3D() },
  { id: "module_microsd", category: "Controle & Fontes", label: "Módulo Leitor MicroSD SPI", build: () => createMicroSdModule3D() },
  { id: "module_hc05",    category: "Controle & Fontes", label: "Módulo Bluetooth HC-05", build: () => createBluetoothHC053D() },
  { id: "module_gps_neo6m", category: "Controle & Fontes", label: "Módulo GPS NEO-6M c/ Antena", build: () => createGpsNeo6m3D() },

  // Displays & Interface
  { id: "display_tm1637", category: "Displays", label: "Display 7-Seg 4 Dígitos TM1637",     build: () => createDisplayTM16373D() },
  { id: "lcd_16x2_blue",  category: "Displays", label: "Display LCD 16×2 (Azul/Branco)",     build: () => createLcd16x23D({ variant: "blue" }) },
  { id: "lcd_16x2_green", category: "Displays", label: "Display LCD 16×2 (Verde/Preto)",     build: () => createLcd16x23D({ variant: "green" }) },
  { id: "lcd_20x4_i2c",   category: "Displays", label: "Display LCD 20×4 I2C (Azul/Branco)", build: () => createLcd20x43D({ variant: "blue" }) },
  { id: "lcd_20x4_green", category: "Displays", label: "Display LCD 20×4 I2C (Verde/Preto)", build: () => createLcd20x43D({ variant: "green" }) },
  { id: "oled_096_i2c",   category: "Displays", label: 'Display OLED 0.96" I2C (SSD1306)',   build: () => createOled0963D() },
  { id: "oled_130_i2c",   category: "Displays", label: 'Display OLED 1.3" I2C (SH1106)',     build: () => createOled1303D() },
  { id: "tft_18_st7735",  category: "Displays", label: 'Display TFT 1.8" SPI (ST7735)',      build: () => createTft18ST77353D() },
  { id: "tft_24_ili9341", category: "Displays", label: 'Display TFT 2.4" SPI (ILI9341)',     build: () => createTft24ILI93413D() },
  { id: "led_matrix_8x8", category: "Displays", label: "Matriz de LED 8×8 MAX7219",          build: () => createLedMatrix8x83D() },
  { id: "neopixel_ring_12", category: "Displays", label: "Anel de LED WS2812B 12 LEDs (Ø37)", build: () => createNeoPixelRing123D() },
  { id: "keypad_4x4",     category: "Displays", label: "Teclado Matricial 4×4",              build: () => createKeypad4x43D() },
  { id: "jack_p2_panel",  category: "Controle & Fontes", label: "Jack Áudio P2 3.5 mm Painel (PJ-392A)", build: () => createAudioJackP2Panel3D() },
  { id: "jack_p10_panel", category: "Controle & Fontes", label: "Jack Áudio P10 6.35 mm Painel (TRS)",   build: () => createAudioJackP10Panel3D() },
  { id: "slide_pot_60mm", category: "Controle & Fontes", label: "Potenciômetro Deslizante 60 mm (B10K)",  build: () => createSlidePot60mm3D() },
  { id: "arcade_btn_24mm",category: "Controle & Fontes", label: "Botão Arcade 24 mm (Sanwa OBSF-24)",     build: () => createArcadeButton24mm3D({ diameterMm: 24, color: "#ef4444" }) },
  { id: "rotary_sw_1p6t", category: "Controle & Fontes", label: "Chave Seletora Rotativa 1P6T (RS26)",    build: () => createRotarySwitch1P6T3D() },

  // Sensores & Atuadores
  { id: "hc_sr04",          category: "Sensores & Atuadores", label: "Sensor Ultrassônico HC-SR04",            build: () => createUltrasonicHCSR043D() },
  { id: "servo_sg90",       category: "Sensores & Atuadores", label: "Micro Servo Motor SG90 (9g)",            build: () => createServoSG903D({ angle: 90 }) },
  { id: "servo_mg996r",     category: "Sensores & Atuadores", label: "Servo Motor MG996R Padrão",              build: () => createServoMG996R3D({ angle: 90 }) },
  { id: "stepper_28byj48",  category: "Sensores & Atuadores", label: "Motor de Passo 28BYJ-48 (5V)",           build: () => createStepper28BYJ483D() },
  { id: "stepper_nema17",   category: "Sensores & Atuadores", label: "Motor de Passo NEMA 17 (42×40 mm)",      build: () => createStepperNema173D() },
  { id: "driver_l298n",     category: "Sensores & Atuadores", label: "Ponte H Dupla L298N (43×43 mm)",         build: () => createDriverL298N3D() },
  { id: "driver_uln2003",   category: "Sensores & Atuadores", label: "Driver ULN2003 p/ 28BYJ-48 (35×32 mm)",  build: () => createDriverULN20033D() },
  { id: "driver_a4988",     category: "Sensores & Atuadores", label: "Driver StepStick A4988 (20.3×15.2 mm)",  build: () => createDriverA49883D() },
  { id: "limit_switch_kw11",category: "Sensores & Atuadores", label: "Micro Switch Fim de Curso KW11-3Z",      build: () => createLimitSwitchKW113D() },
  { id: "relay_mod_1ch",    category: "Controle & Fontes",    label: "Módulo Relé 1 Canal c/ Opto (50.5×26)",  build: () => createRelayModule1Ch3D() },
  { id: "relay_mod_2ch",    category: "Controle & Fontes",    label: "Módulo Relé 2 Canais c/ Opto (50.5×38)", build: () => createRelayModule2Ch3D() },
  { id: "relay_ssr_1ch",    category: "Controle & Fontes",    label: "Módulo Relé SSR G3MB-202P (34×25 mm)",   build: () => createRelaySSR1Ch3D() },
  { id: "motor_dc_tt",      category: "Sensores & Atuadores", label: "Motor DC c/ Redução TT",                 build: () => createMotorDC_TT3D() },
  { id: "cooler_40mm",      category: "Sensores & Atuadores", label: "Ventoinha Cooler 40×40×10 mm",           build: () => createCoolerFan40mm3D() },
  { id: "joystick_ky023",   category: "Sensores & Atuadores", label: "Módulo Joystick KY-023",                 build: () => createJoystickKY0233D() },
  { id: "pir_hcsr501",      category: "Sensores & Atuadores", label: "Sensor PIR HC-SR501",                    build: () => createPirHCSR5013D() },
  { id: "dht11",            category: "Sensores & Atuadores", label: "Sensor Temp/Umidade DHT11",              build: () => createDht113D() },
  { id: "sensor_dht22",     category: "Sensores & Atuadores", label: "Sensor Temp/Umidade DHT22 (AM2302)",     build: () => createDht223D() },
  { id: "sensor_rc522",     category: "Sensores & Atuadores", label: "Leitor RFID RC522 13.56 MHz (60×40)",   build: () => createRfidRC5223D() },
  { id: "loadcell_5kg_hx711", category: "Sensores & Atuadores", label: "Célula de Carga 5 kg + HX711",         build: () => createLoadCell5kgHX7113D() },
  { id: "sensor_bme280",    category: "Sensores & Atuadores", label: "Sensor Barométrico BME280 (15.5×11.5)", build: () => createBme2803D() },
  { id: "sensor_mpu6050",   category: "Sensores & Atuadores", label: "IMU 6 Eixos MPU-6050 (GY-521)",          build: () => createMpu60503D() },
  { id: "sensor_ina219",    category: "Sensores & Atuadores", label: "Sensor Corrente INA219 I2C (R100)",      build: () => createIna2193D() },
  { id: "sensor_mq2",       category: "Sensores & Atuadores", label: "Sensor de Gás MQ-2 (32×20 mm)",          build: () => createGasSensorMQ23D() },
  { id: "sensor_ds18b20",   category: "Sensores & Atuadores", label: "Sonda Temp. DS18B20 Inox (Ø6×50 mm)",    build: () => createDs18b20Probe3D() },

  // Energia, Baterias & Mecânica de Gabinete (Lote 6)
  { id: "battery_18650",     category: "Controle & Fontes",    label: "Bateria 18650 Flat-Top (Ø18.3×64.9 mm)",   build: () => createBattery18650Cell3D({ variant: "flat_top" }) },
  { id: "battery_18650_btn", category: "Controle & Fontes",    label: "Bateria 18650 Button-Top (Ø18.4×66.8 mm)", build: () => createBattery18650Cell3D({ variant: "button_top" }) },
  { id: "holder_2x18650",   category: "Controle & Fontes",    label: "Suporte Bateria 2×18650 (77.5×40.5 mm)", build: () => createBatteryHolder2x186503D() },
  { id: "holder_4xaa",      category: "Controle & Fontes",    label: "Suporte Bateria 4×AA (62×58 mm)",        build: () => createBatteryHolder4xAA3D() },
  { id: "holder_cr2032",    category: "Controle & Fontes",    label: "Suporte Bateria Moeda CR2032 (Ø23 mm)",  build: () => createBatteryHolderCR20323D() },
  { id: "bms_3s_20a",       category: "Controle & Fontes",    label: "Placa BMS 3S 20A 18650 (59×20 mm)",      build: () => createBms3S20A3D() },
  { id: "cooler_80mm",      category: "Sensores & Atuadores", label: "Ventoinha Cooler 80×80×25 mm",           build: () => createCoolerFan80mm3D() },
  { id: "fan_grill_40mm",   category: "Mecânica & Gabinete",  label: "Grade Proteção Ventoinha 40 mm",         build: () => createFanGrill3D({ sizeMm: 40 }) },
  { id: "fan_grill_80mm",   category: "Mecânica & Gabinete",  label: "Grade Proteção Ventoinha 80 mm",         build: () => createFanGrill3D({ sizeMm: 80 }) },
  { id: "standoff_m3",      category: "Mecânica & Gabinete",  label: "Espaçador Sextavado M3 Latão (10 mm)",   build: () => createStandoffM33D({ heightMm: 10, material: "brass", gender: "mf" }) },
  { id: "heatset_m3",       category: "Mecânica & Gabinete",  label: "Inserto Roscado M3 Heat-Set (Ø4.6×5.7)", build: () => createHeatSetInsertM33D() },
  { id: "conn_jst_xh",      category: "Mecânica & Gabinete",  label: "Conector JST-XH 4 Vias (2.50 mm)",       build: () => createJstXhConnector3D({ ways: 4 }) },
  { id: "conn_rj45_panel",  category: "Mecânica & Gabinete",  label: "Conector RJ45 Painel D-Series (26×31)",  build: () => createRj45PanelDSeries3D() },

  // Protoboards
  { id: "bb_830",         category: "Protoboards", label: "Protoboard 830 Pontos",        build: () => createBreadboard3D({ cols: 63 }) },
  { id: "bb_400",         category: "Protoboards", label: "Protoboard 400 Pontos",        build: () => createBreadboard3D({ cols: 30 }) },
  { id: "bb_170",         category: "Protoboards", label: "Mini Protoboard 170 Pontos",   build: () => createBreadboard3D({ cols: 17 }) },

  // Fios & Jumpers
  { id: "wire_flat_u",    category: "Fios & Jumpers", label: "Fio Rígido Rente em U (22 AWG)", build: () => createJumper3D({ from: { x: -PITCH * 3, z: 0 }, to: { x: PITCH * 3, z: 0 }, color: "#ef4444", variant: "flat" }) },
  { id: "wire_flat_l",    category: "Fios & Jumpers", label: "Fio Rígido Rente em L (90°)",    build: () => createJumper3D({ from: { x: -PITCH * 3, z: -PITCH * 2 }, to: { x: PITCH * 3, z: PITCH * 2 }, color: "#22c55e", variant: "flat" }) },
  { id: "wire_arch",      category: "Fios & Jumpers", label: "Fio Flexível em Arco",           build: () => createJumper3D({ from: { x: -PITCH * 4, z: 0 }, to: { x: PITCH * 4, z: 0 }, color: "#3b82f6", variant: "arch" }) },
  { id: "wire_dupont",    category: "Fios & Jumpers", label: "Jumper Dupont Macho-Macho",      build: () => createJumper3D({ from: { x: -PITCH * 5, z: 0 }, to: { x: PITCH * 5, z: 0 }, color: "#eab308", variant: "dupont" }) }
];

/** Fábrica genérica: recebe um objeto componente do SPICE Studio e devolve o THREE.Group correspondente. */
export function createComponent3D(comp = {}) {
  const kind = String(comp.kind || "").toLowerCase();
  const subKey = kind.replace(/^subckt_/, "");

  if (kind === "ldr" || comp.package === "ldr_5mm" || comp.package === "ldr_10mm") return createLdr3D({ sizeMm: comp.sizeMm || (comp.package === "ldr_10mm" ? 10 : 5) });
  if (kind === "encoder" || comp.package === "ec11") return createRotaryEncoderEC113D({ position: comp.position ?? 0 });
  if (kind === "lcd16x2" || kind === "lcd1602" || kind === "lcd_i2c" || String(comp.package || "").startsWith("lcd_16x2")) return createLcd16x23D({ variant: comp.variant || (comp.package === "lcd_16x2_green" ? "green" : "blue"), line1: comp.line1, line2: comp.line2 });
  if (kind === "oled096" || kind === "oled" || comp.package === "oled_096_i2c") return createOled0963D();
  if (kind === "keypad4x4" || kind === "keypad_4x4" || comp.package === "keypad_4x4") return createKeypad4x43D();
  if (kind === "potentiometer" && (comp.package === "wh148" || comp.package === "wh148_knob" || comp.variant === "wh148")) {
    return createPotentiometerWH1483D({ value: comp.value || "B10K", taper: comp.taper, position: comp.position ?? 0.5, withKnob: comp.package === "wh148_knob" || !!comp.withKnob });
  }
  if (kind === "trimpot" || kind === "potentiometer" || String(comp.package || "").startsWith("trimpot") || String(comp.package || "").startsWith("rm065")) {
    return createTrimpot3D({ value: comp.value || "10k", variant: comp.variant || (comp.package === "trimpot_3362p" ? "3362p" : comp.package === "rm065_horizontal" ? "rm065_horiz" : comp.package === "rm065_vertical" ? "rm065_vert" : "3296w"), position: comp.position ?? 0.5 });
  }
  if (kind === "resistor") return createResistor3D({ value: comp.value || "1k", type: comp.package === "axial_metal" ? "metal" : (comp.package === "axial_power" ? "power" : "carbon"), span: comp.span || 4, standing: !!comp.standing });
  if (kind === "capacitor") return createCapacitor3D({ value: comp.value || "1u", variant: comp.variant || { electrolytic_radial: "electrolytic", ceramic_disc: "ceramic", film_box: "film", tantalum_dip: "tantalum" }[comp.package] || "auto", voltage: comp.voltage || "25V", sleeveColor: comp.sleeveColor, span: comp.span });
  if (kind === "inductor") return createInductor3D({ value: comp.value || "100u", variant: comp.variant || (comp.package === "inductor_axial" ? "axial" : "toroid"), span: comp.span, standing: !!comp.standing });
  if (kind === "transformer") {
    const pkgMap = {
      ee13_vertical: "ee13_vertical",
      uu_choke: "uu_choke",
      ee83_pulse: "ee83_pulse",
      ei14_audio: "ei14_audio",
      potted_blue: "potted_blue",
      ei_laminated: "ei_laminated",
      toroid_power: "toroid"
    };
    return createTransformer3D({ label: comp.id || "TRAFO", variant: comp.variant || pkgMap[comp.package] || "ee_ferrite" });
  }
  if (kind === "led_rgb" || comp.package === "led_5mm_rgb") return createLedRgb3D({ r: comp.r ?? 0.9, g: comp.g ?? 0.35, b: comp.b ?? 0.95, commonType: comp.commonType || "cathode" });
  if (kind === "led") return createLed3D({ color: comp.color || "#ef4444", level: comp.level || 0, span: comp.span });
  if (kind === "diode") return createDiode3D({ model: comp.model || "1N4007", variant: comp.package === "DO-35" || /4148|signal/i.test(comp.model || "") ? "signal" : "rectifier", span: comp.span, standing: !!comp.standing });
  if (kind === "zener") return createDiode3D({ model: comp.model || "DZ_5V1", variant: "zener", span: comp.span, standing: !!comp.standing });
  if (kind === "bjt_npn" || kind === "bjt_pnp") return createTransistorTO92({ model: comp.model || (kind === "bjt_pnp" ? "BC557" : "2N2222"), kind, legs: comp.legs });
  if (kind === "mos_n" || kind === "mos_p") return createTransistorTO220({ model: comp.model || (kind === "mos_p" ? "IRF9540" : "IRF540"), kind });
  if (kind === "lm7805" || kind === "lm317" || kind === "regulator" || kind === "vreg") return createVoltageRegulatorTO220({ model: comp.model || (kind === "lm317" ? "LM317" : "LM7805") });
  if (kind === "bridge_rectifier" || kind === "w10m" || kind === "kbp206" || comp.package === "w10m" || comp.package === "kbp206") return createBridgeRectifier3D({ variant: comp.variant || (kind === "kbp206" || comp.package === "kbp206" ? "kbp206" : "w10m"), model: comp.model });
  if (kind === "heatsink" || comp.package === "heatsink_to220") return createHeatsinkTO2203D({ finish: comp.finish || "black", withScrew: !!comp.withScrew });
  if (kind === "fuse" || comp.package === "fuse_5x20") return createGlassFuse3D({ rating: comp.rating || comp.value || "2A 250V", withHolder: comp.withHolder !== false });
  if (kind === "rocker_kcd1" || comp.package === "kcd1_101") return createRockerSwitchKCD13D({ closed: !!comp.closed, color: comp.color });
  if (kind === "toggle_mts102" || comp.package === "mts_102") return createToggleSwitchMTS1023D({ closed: !!comp.closed });
  if (kind === "panel_push_12mm" || comp.package === "pbs_33b_12mm") return createPanelPushButton12mm3D({ closed: !!comp.closed, color: comp.color });
  if (kind === "usb_c_breakout" || comp.package === "usbc_6pin") return createUsbCBreakout3D();
  if (kind === "sw_man") return comp.package === "slide_spdt" ? createSlideSwitch3D({ closed: !!comp.closed }) : createTactileSwitch3D({ closed: !!comp.closed });
  if (kind === "dip_switch") return createDipSwitch3D({ ways: comp.ways || (comp.package === "dip_switch_8" ? 8 : 4), states: comp.states });
  if (kind === "terminal_block" || kind === "kre") return createTerminalBlockKRE3D({ ways: comp.ways || (comp.package === "kre_3p" ? 3 : 2), color: comp.color || (comp.ways === 3 ? "#2563eb" : "#16a34a") });
  if (kind === "dc_jack" || comp.package === "dc005_p4") return createDcJackP43D();
  if (kind === "buzzer") return createBuzzer3D({ voltage: comp.voltage || "5V", active: !!comp.active });
  if (kind === "ultrasonic" || kind === "hc_sr04" || comp.package === "hc_sr04") return createUltrasonicHCSR043D();
  if (kind === "servo" || kind === "sg90" || comp.package === "sg90") return createServoSG903D({ angle: comp.angle ?? 90 });
  if (kind === "stepper_28byj48" || kind === "28byj48" || comp.package === "28byj_48") return createStepper28BYJ483D({ position: comp.position ?? 0 });
  if (kind === "motor_dc_tt" || kind === "tt_motor" || comp.package === "tt_gearmotor") return createMotorDC_TT3D({ position: comp.position ?? 0 });
  if (kind === "joystick_ky023" || kind === "joystick" || comp.package === "ky_023") return createJoystickKY0233D({ position: comp.position ?? 0.5 });
  if (kind === "pir_hcsr501" || kind === "pir" || comp.package === "hc_sr501") return createPirHCSR5013D();
  if (kind === "cooler_40mm" || kind === "fan_4010" || comp.package === "fan_4010") return createCoolerFan40mm3D({ position: comp.position ?? 0 });
  if (kind === "dht11" || comp.package === "dht11_4pin") return createDht113D();
  if (kind === "crystal" || kind === "xtal" || comp.package === "hc49s") return createCrystalHC49S3D({ freq: comp.freq || comp.value || "16.000", brand: comp.brand || "YXC" });
  if (kind === "sw_v") return createRelay3D();
  if (kind === "holder_18650" || comp.package === "holder_18650_1s") return createBatteryHolder186503D();
  if (kind === "tp4056_usbc" || kind === "tp4056" || comp.package === "tp4056_usbc") return createTp4056UsbC3D();
  if (kind === "buck_lm2596" || kind === "lm2596" || comp.package === "module_lm2596") return createBuckLM25963D({ position: comp.position ?? 0.5 });
  if (kind === "boost_mt3608" || kind === "mt3608" || comp.package === "module_mt3608") return createBoostMT36083D({ position: comp.position ?? 0.5 });
  if (kind === "buck_xl4015_cccv" || kind === "xl4015_cccv" || comp.package === "module_xl4015_cccv") return createBuckXL4015CCCV3D({ position: comp.position ?? 0.5, currentPosition: comp.currentPosition ?? 0.5, ledOn: comp.ledOn !== false });
  if (kind === "buck_xl4015" || kind === "xl4015" || comp.package === "module_xl4015") return createBuckXL40153D({ position: comp.position ?? 0.5, withHeatsink: !!comp.withHeatsink });
  if (kind === "meter_dsn_vc288" || kind === "dsn_vc288" || comp.package === "panel_48x29") return createMeterDSNVC2883D({ volts: comp.volts || "12.3", amps: comp.amps || "2.80" });
  if (kind === "banana_jack_4mm" || kind === "banana_jack_red" || kind === "banana_jack_blk" || comp.package === "panel_m8_banana4") return createBananaJack4mm3D({ color: comp.color || (kind === "banana_jack_blk" ? "#18181b" : "#dc2626"), labelColor: comp.labelColor || (kind === "banana_jack_blk" ? "Preto" : "Vermelho") });
  if (kind === "conn_gx16" || kind.startsWith("conn_gx16_") || String(comp.package || "").startsWith("gx16_")) {
    const mPins = (kind + " " + (comp.package || "")).match(/(\d+)p/);
    const pinsCount = comp.pinsCount || (mPins ? Number(mPins[1]) : 4);
    const gender = comp.gender || (kind.includes("plug") || kind.includes("female") ? "female_cable" : kind.includes("pair") ? "pair" : "male_panel");
    return createConnectorGX163D({ pinsCount, gender });
  }
  if (kind === "iec_c14_switch" || kind === "iec_c14" || comp.package === "iec320_c14_fused") return createIecC14Switch3D({ closed: comp.closed !== false, switchColor: comp.switchColor || "#dc2626" });
  if (kind === "fuse_holder_panel" || comp.package === "r3_11_5x20") return createPanelFuseHolder3D({ rating: comp.rating || "10A 250V" });
  if (kind === "conn_xt60_panel" || kind === "xt60e_m" || comp.package === "amass_xt60e_m") return createXt60Panel3D({ color: comp.color || "#f5b800" });
  if (kind === "bench_psu_tower" || kind === "bench_psu" || kind === "fonte_bancada" || kind === "wps3010h" || comp.package === "bench_psu_wps3010h_90x145x190") return createBenchPowerSupply3D({ voltage: comp.voltage ?? 12.0, current: comp.current ?? 2.5, outputOn: comp.outputOn !== false });
  if (kind === "signal_generator_compact" || kind === "signal_gen_compact" || kind === "signal_generator" || kind === "gerador_sinal" || kind === "utg962e" || comp.package === "siggen_utg962e_172x90x68") return createSignalGenerator3D({ freqKhz: comp.freqKhz ?? 1.0, ampVpp: comp.ampVpp ?? 2.0, waveform: comp.waveform || "Sine", ch1On: comp.ch1On !== false, ch2On: !!comp.ch2On });
  if (kind === "stepper_nema17" || kind === "nema17" || comp.package === "nema17_42x40") return createStepperNema173D({ bodyLen: comp.bodyLen || 40.0, position: comp.position ?? 0 });
  if (kind === "driver_l298n" || kind === "l298n" || comp.package === "module_l298n_43x43") return createDriverL298N3D({ ledOn: comp.ledOn !== false });
  if (kind === "driver_uln2003" || kind === "uln2003" || comp.package === "module_uln2003_35x32") return createDriverULN20033D({ position: comp.position ?? 0 });
  if (kind === "driver_a4988" || kind === "a4988" || kind === "tmc2209" || comp.package === "stepstick_a4988") return createDriverA49883D({ position: comp.position ?? 0.5, withHeatsink: comp.withHeatsink !== false, pcbColor: comp.pcbColor });
  if (kind === "servo_mg996r" || kind === "mg996r" || comp.package === "servo_standard_mg996r") return createServoMG996R3D({ angle: comp.angle ?? 90 });
  if (kind === "limit_switch_kw11" || kind === "kw11_3z" || comp.package === "microswitch_kw11_3z") return createLimitSwitchKW113D({ closed: !!comp.closed });
  if (kind === "relay_mod_1ch" || comp.package === "module_relay_1ch_50x26") return createRelayModule1Ch3D({ closed: !!comp.closed });
  if (kind === "relay_mod_2ch" || comp.package === "module_relay_2ch_50x38") return createRelayModule2Ch3D({ closed: !!comp.closed });
  if (kind === "relay_ssr_1ch" || kind === "g3mb_202p" || comp.package === "module_ssr_g3mb202p") return createRelaySSR1Ch3D({ closed: !!comp.closed });
  if (kind === "display_tm1637" || kind === "tm1637" || comp.package === "module_tm1637_42x24") return createDisplayTM16373D({ text: comp.text || "12:34", color: comp.color || "#ff2a2a" });
  if (kind === "lcd_20x4_i2c" || kind === "lcd20x4" || kind === "lcd2004" || String(comp.package || "").startsWith("lcd_20x4")) return createLcd20x43D({ variant: comp.variant || (comp.package === "lcd_20x4_green" ? "green" : "blue"), lines: comp.lines });
  if (kind === "oled_130_i2c" || kind === "oled130" || kind === "sh1106" || comp.package === "oled_130_sh1106") return createOled1303D({ lines: comp.lines });
  if (kind === "tft_18_st7735" || kind === "st7735" || comp.package === "module_tft18_55x34") return createTft18ST77353D({ title: comp.title, subtitle: comp.subtitle });
  if (kind === "tft_24_ili9341" || kind === "ili9341" || comp.package === "module_tft24_77x43") return createTft24ILI93413D({ title: comp.title, subtitle: comp.subtitle });
  if (kind === "led_matrix_8x8" || kind === "max7219" || comp.package === "module_max7219_32x32") return createLedMatrix8x83D({ color: comp.color || "#ef4444", level: comp.level ?? 0.9 });
  if (kind === "neopixel_ring_12" || kind === "ws2812b_ring" || comp.package === "ring_ws2812b_37mm") return createNeoPixelRing123D({ level: comp.level ?? 0.9 });
  if (kind === "jack_p2_panel" || kind === "pj392a" || comp.package === "panel_m6_pj392a") return createAudioJackP2Panel3D();
  if (kind === "jack_p10_panel" || kind === "jack_p10" || comp.package === "panel_38in_p10_trs") return createAudioJackP10Panel3D();
  if (kind === "slide_pot_60mm" || kind === "fader_60mm" || comp.package === "fader_60mm_75x9") return createSlidePot60mm3D({ value: comp.value || "B10K", position: comp.position ?? 0.5 });
  if (kind === "arcade_btn_24mm" || kind === "arcade_button" || String(comp.package || "").startsWith("sanwa_obsf")) return createArcadeButton24mm3D({ diameterMm: comp.diameterMm || (comp.package === "sanwa_obsf_30" ? 30 : 24), color: comp.color || "#ef4444", closed: !!comp.closed });
  if (kind === "rotary_sw_1p6t" || kind === "rs26" || comp.package === "panel_m9_rs26_1p6t") return createRotarySwitch1P6T3D({ position: comp.position ?? 0 });
  if (kind === "rpi_pico" || kind === "rpi_pico_w" || kind === "pico" || String(comp.package || "").startsWith("rpi_pico")) return createRaspberryPiPico3D({ wifi: kind === "rpi_pico_w" || comp.package === "rpi_pico_w_51x21" || !!comp.wifi });
  if (kind === "esp32_cam" || comp.package === "ai_thinker_esp32_cam") return createEsp32Cam3D({ flashLevel: comp.flashLevel ?? 0 });
  if (kind === "wemos_d1_mini" || kind === "d1_mini" || comp.package === "wemos_d1_mini_34x26") return createWemosD1Mini3D();
  if (kind === "arduino_mega2560" || kind === "mega2560" || comp.package === "arduino_mega2560_r3") return createArduinoMega25603D();
  if (kind === "raspberry_pi_4" || kind === "rpi4" || comp.package === "rpi_4b_85x56") return createRaspberryPi43D();
  if (kind === "stm32_bluepill" || kind === "bluepill" || comp.package === "stm32f103c8t6_bluepill") return createStm32BluePill3D();
  if (kind === "module_microsd" || kind === "microsd" || comp.package === "module_microsd_42x24") return createMicroSdModule3D();
  if (kind === "module_hc05" || kind === "hc05" || kind === "hc06" || comp.package === "module_hc05_37x16") return createBluetoothHC053D();
  if (kind === "module_gps_neo6m" || kind === "neo6m" || comp.package === "gy_neo6mv2_with_antenna") return createGpsNeo6m3D();
  if (kind === "sensor_dht22" || kind === "dht22" || kind === "am2302" || comp.package === "am2302_dht22_4pin") return createDht223D();
  if (kind === "sensor_rc522" || kind === "rc522" || kind === "mfrc522" || comp.package === "rfid_rc522_60x40") return createRfidRC5223D();
  if (kind === "loadcell_5kg_hx711" || kind === "hx711" || kind === "loadcell" || comp.package === "loadcell_5kg_yzc131_hx711") return createLoadCell5kgHX7113D();
  if (kind === "sensor_bme280" || kind === "bme280" || kind === "bmp280" || comp.package === "gy_bme280_15x11") return createBme2803D();
  if (kind === "sensor_mpu6050" || kind === "mpu6050" || kind === "gy521" || comp.package === "gy_521_mpu6050") return createMpu60503D();
  if (kind === "sensor_ina219" || kind === "ina219" || comp.package === "module_ina219_25x22") return createIna2193D();
  if (kind === "sensor_mq2" || kind === "mq2" || kind === "mq135" || comp.package === "module_mq2_32x20") return createGasSensorMQ23D({ level: comp.level ?? 0 });
  if (kind === "sensor_ds18b20" || kind === "ds18b20" || comp.package === "ds18b20_probe_6x50") return createDs18b20Probe3D();
  if (kind === "battery_18650" || kind === "battery_18650_btn" || kind === "cell_18650" || kind === "18650" || String(comp.package || "").startsWith("cell_18650")) return createBattery18650Cell3D({ variant: comp.variant || (kind === "battery_18650_btn" ? "button_top" : "flat_top"), color: comp.color, label: comp.label, capacity: comp.capacity, orientation: comp.orientation || "horizontal" });
  if (kind === "holder_2x18650" || comp.package === "holder_2x18650_78x41") return createBatteryHolder2x186503D({ withCells: comp.withCells !== false });
  if (kind === "holder_4xaa" || comp.package === "holder_4xaa_62x58") return createBatteryHolder4xAA3D({ withCells: comp.withCells !== false });
  if (kind === "holder_cr2032" || kind === "cr2032" || comp.package === "holder_cr2032_23mm") return createBatteryHolderCR20323D({ withCell: comp.withCell !== false });
  if (kind === "bms_3s_20a" || kind === "bms_3s" || comp.package === "module_bms_3s_59x20") return createBms3S20A3D();
  if (kind === "cooler_80mm" || kind === "fan_8025" || comp.package === "fan_8025") return createCoolerFan80mm3D({ position: comp.position ?? 0 });
  if (kind === "fan_grill_40_80" || kind === "fan_grill_40mm" || kind === "fan_grill_80mm" || String(comp.package || "").startsWith("fan_grill_")) return createFanGrill3D({ sizeMm: comp.sizeMm || (kind === "fan_grill_40mm" || comp.package === "fan_grill_40mm" ? 40 : 80) });
  if (kind === "standoff_m3" || kind === "standoff" || String(comp.package || "").startsWith("standoff_m3")) return createStandoffM33D({ heightMm: comp.heightMm || 10, material: comp.material || "brass", gender: comp.gender || "mf" });
  if (kind === "heatset_m3" || kind === "heatset_insert" || comp.package === "heatset_m3_46x57") return createHeatSetInsertM33D();
  if (kind === "conn_jst_xh" || kind === "jst_xh" || String(comp.package || "").startsWith("jst_xh_")) return createJstXhConnector3D({ ways: comp.ways || 4 });
  if (kind === "conn_rj45_panel" || kind === "rj45_dseries" || comp.package === "neutrik_d_rj45") return createRj45PanelDSeries3D();
  if (kind === "vsource") return comp.package === "mb102_psu" ? createPowerSupplyModule3D() : createBattery9V3D();
  if (subKey === "display7") return createDisplay7Seg3D({ color: comp.color || "#ef4444" });
  if (kind === "arduino_uno" || subKey === "arduino_uno") return createArduinoUno3D();
  if (kind === "arduino_nano" || subKey === "arduino_nano") return createArduinoNano3D();
  if (kind === "esp32_devkit" || kind === "esp32" || subKey === "esp32_devkit") return createEsp32DevKit3D();
  if (kind === "breadboard" || kind.startsWith("breadboard_")) return createBreadboard3D({ cols: comp.cols || (kind.includes("170") ? 17 : kind.includes("400") ? 30 : 63), splitRails: !!comp.splitRails });
  if (kind === "jumper") return createJumper3D(comp);

  if (COMMERCIAL_DIP_MAP[subKey]) return createDipIC3D(COMMERCIAL_DIP_MAP[subKey]);
  if (COMMERCIAL_DIP_MAP[kind]) return createDipIC3D(COMMERCIAL_DIP_MAP[kind]);

  // Fallback para qualquer .subckt personalizado: gera CI DIP proporcional ao número de pinos
  const pinCount = Array.isArray(comp.pins) && comp.pins.length >= 4 ? comp.pins.length : 8;
  return createDipIC3D({ partName: comp.subckt || comp.model || comp.id || "IC", pinsCount: pinCount, subtitle: "SUBCKT" });
}
