// O mapa de registradores do ATmega328P
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { Uno } from "../../js/modulos/spice/arduino/arduino-core.js";
const Map328 = createRequire(import.meta.url)("../../js/modulos/spice/arduino/atmega328p-map.js");
const hex = (n) => readFileSync(new URL(`arduino/${n}.hex`, import.meta.url), "utf8");

test("endereços e nomes únicos, bits sem repetição e todos explicados", () => {
  const io = Map328.GROUPS.flatMap((g) => g.regs), used = io.flatMap((r) => (r.wide ? [r.addr, r.addr + 1] : [r.addr]));
  assert.equal(new Set(used).size, used.length);
  assert.equal(new Set(Map328.ALL.map((r) => r.id)).size, Map328.ALL.length);
  const names = io.flatMap((r) => (r.bits || []).filter(Boolean).map((b) => b.name));
  assert.equal(new Set(names).size, names.length);
  for (const r of io) { assert.ok(r.text, r.name); if (r.bits) { assert.equal(r.bits.length, 8, r.name); for (const b of r.bits) if (b) assert.ok(b.text, `${r.name}.${b.name}`); } }
});

const tools = join(process.env.PAPERDASH_ARDUINO_DIR || join(homedir(), ".paperdash-arduino"), "data/packages/arduino/tools/avr-gcc");
test("igual ao iom328p.h do compilador", { skip: !existsSync(tools) && "o compilador não está instalado" }, () => {
  const text = readFileSync(join(tools, readdirSync(tools)[0], "avr/include/avr/iom328p.h"), "utf8"), regs = new Map(), bits = new Map();
  for (const [, name, kind, addr] of text.matchAll(/^#define\s+(\w+)\s+_SFR_(IO8|IO16|MEM8|MEM16)\s*\((0x[0-9A-Fa-f]+)\)/gm)) regs.set(name, Number(addr) + (kind.startsWith("IO") ? 0x20 : 0));
  for (const [, name, n] of text.matchAll(/^#define\s+([A-Z][A-Z0-9]*)\s+([0-7])\s*$/gm)) bits.set(name, Number(n));
  const seen = new Set(); // o cabeçalho numera TWAM0 a TWAM6 de 0 a 6; no manual do chip, eles vão de 1 a 7
  for (const r of Map328.GROUPS.flatMap((g) => g.regs)) {
    assert.equal(r.addr, regs.get(r.name) ?? regs.get(`${r.name}W`), r.name);
    seen.add(r.addr); if (r.wide) seen.add(r.addr + 1);
    for (const b of r.bits || []) if (b && r.name !== "TWAMR") assert.equal(b.bit, bits.get(b.name), `${r.name}.${b.name}`);
  }
  const missing = [...regs].filter(([, addr]) => !seen.has(addr) && addr < 0x5d).concat([...regs].filter(([, addr]) => !seen.has(addr) && addr > 0x5f)).map(([n]) => n);
  assert.deepEqual(missing, [], "registradores do chip que faltam no mapa");
});

test("resumos: portas, timers, ADC, Serial e interrupções", () => {
  const u = new Uno(hex("pot"));
  u.guess = [512]; u.run(16e5);
  const say = (g, x = u) => Map328.summary(g, x.peek());
  assert.equal(say("portb"), "saída: 9");
  assert.equal(say("timer0"), "PWM rápido de 8 bits, 977 Hz");
  assert.equal(say("timer1"), "PWM de fase correta de 8 bits, 490 Hz, 50,2% no pino 9");
  assert.equal(say("adc"), "lê A0, referência 5 V, 104 µs por leitura");
  assert.equal(say("usart"), "115200 bauds, 8N1");
  assert.equal(say("spi"), "desligado");
  const p = new Uno(hex("pwm62k")); p.run(1e5);
  assert.equal(say("timer1", p), "PWM rápido de 8 bits, 62,5 kHz, 25% no pino 9");
  const i = new Uno(hex("int_fora")); i.run(1e5);
  assert.equal(say("int", i), "pino 2 na subida");
  const b = new Uno(hex("botao")); b.run(1e5);
  assert.equal(say("portd", b), "tudo entrada · pull-up: 2");
});

test("mudar um registrador faz o periférico reagir", () => {
  const u = new Uno(hex("blink"));
  u.run(1e5);
  assert.equal(u.pin("d13").high, true);
  u.poke(0x25, 0); assert.equal(u.pin("d13").high, false);
  u.poke(0x23, 0x20); assert.equal(u.pin("d13").high, true, "PINB inverte");
  u.poke(0x81, 0); u.poke(0x80, 0); u.run(u.cpu.cycles + 100);
  u.poke(0x88, 0x1234, true); assert.equal(u.peek()[0x88] | (u.peek()[0x89] << 8), 0x1234);
  u.poke(0x84, 0x0abc, true); u.run(u.cpu.cycles + 100);
  assert.equal(u.peekTimer(1), 0x0abc, "TCNT1 parado guarda o valor escrito");
  u.poke(20, 77); assert.equal(u.cpu.data[20], 77);
});
