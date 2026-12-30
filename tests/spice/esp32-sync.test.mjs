// O ESP32 e o ngspice no mesmo tempo: leitura, PWM, botão, DAC, toque, UART, SPI, interrupção e os dois núcleos
import test from "node:test";
import assert from "node:assert/strict";
import { esp, LED, crossings } from "./esp32/placa.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);

test("Blink com o LED: o circuito segue o pino", async () => {
  const b = await (await esp("blink", { pins: { d2: "d2" }, circuit: LED })).run(0.35), ups = crossings(b, "d2", 1.65).filter((c) => c.up && c.t > 0.06); // antes, gpio_reset_pin liga o pull-up por alguns microssegundos
  assert.ok(ups.length >= 3);
  for (let i = 1; i < ups.length; i++) near(ups[i].t - ups[i - 1].t, 0.1, 1e-4, "período");
  assert.ok(Math.max(...b.curve("d2").slice(-2000)) < 3.31);
});

test("potenciômetro, PWM com filtro e botão com pull-up", async () => {
  const b = await (await esp("adc_pwm", { pins: { d34: "a", d25: "p", d4: "k" }, circuit: "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)", save: ["v(a)", "v(p)", "v(k)", "v(f)"] })).run(0.35);
  const rows = b.own.trim().split(/\r?\n/).slice(0, -1).map((l) => l.split(" ").map(Number));
  assert.ok(rows.length > 10);
  for (const [v] of rows) near(v, 1872, 40, "leitura de 1,65 V"); // a curva do ADC do chip, e não 2048
  assert.ok(rows.some((r) => r[1] === 0) && rows.some((r) => r[1] === 1), "o botão apertado e solto");
  const up = crossings(b, "p", 1.65).filter((c) => c.t > 0.1), rise = up.filter((c) => c.up), duty = Math.floor(rows[0][0] / 16) / 255;
  for (let i = 1; i < rise.length; i++) near(rise[i].t - rise[i - 1].t, 1e-3, 2e-6, "período do PWM");
  const a = rise[3], fall = up.find((c) => !c.up && c.t > a.t);
  near((fall.t - a.t) / 1e-3, duty, 0.005, "largura");
  near(b.curve("f").at(-1), 3.3 * duty, 0.06, "filtro");
});

test("DAC, UART ligada nela mesma, SPI com volta, toque, interrupção e tarefa no outro núcleo", async () => {
  const b = await esp("perifericos", {
    pins: { d25: "dac", tx2: "u", rx2: "u", d23: "m", d22: "m", d18: "clk", d5: "cs", d4: "k", d19: "t" },
    circuit: "Rd dac 0 100k\nRu u 0 100k\nRm m 0 100k\nRc clk 0 100k\nRs cs 0 100k\nRt t 0 100k\nVb x 0 PULSE(0 5 250m 1n 1n 5m 20m)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    light: {}, parts: [{ id: "TOQUE1", kind: "touch_pad", pins: { t: { pin: "d27" } }, set: { down: [] } }]
  });
  await b.run(0.24);
  const free = b.own.trim().split(/\r?\n/).slice(1, -1).map((l) => l.split(" "));
  assert.ok(free.length > 3, b.text);
  near(b.curve("dac").at(-1), (128 * 3.3) / 255, 0.02, "DAC");
  for (const [, spi, touch, , other, mine] of free) { assert.equal(spi, "A5"); assert.ok(Number(touch) > 600); assert.deepEqual([other, mine], ["0", "1"]); }
  assert.match(free.map((r) => r[0]).join(""), /BCD|CDE|DEF/, "as letras voltam pela UART 2");
  b.sync.setPart("TOQUE1", { down: [0] });
  await b.run(0.4);
  const last = b.own.trim().split(/\r?\n/).at(-2).split(" ");
  assert.ok(Number(last[2]) < 600, `toque: ${last[2]}`);
  assert.ok(Number(last[3]) >= 6, `apertos: ${last[3]}`);
  // o SPI nos fios: oito pulsos de 100 kHz com o CS em baixo
  const clk = crossings(b, "clk", 1.65).filter((c) => c.up), i = 8 * Math.floor(clk.length / 16);
  for (let k = 1; k < 8; k++) near(clk[i + k].t - clk[i + k - 1].t, 1e-5, 2e-7, "clock do SPI");
});

test("OLED, LCD I2C, servo, ultrassom e leitura analógica ao mesmo tempo", async () => {
  const part = (id, kind, pins, extra = {}) => ({ id, kind, pins, vdd: "v5", vss: "0", v0: null, lamp: null, ...extra });
  const b = await esp("pecas", { pins: { d34: "a" }, circuit: "V5 v5 0 5\nR5 v5 0 1k\nVp a 0 DC 1.65", save: ["v(a)", "v(v5)"],
    light: { d21: "sda", d22: "scl", d13: "sig", d5: "trig", d18: "echo" },
    parts: [part("OLED1", "oled", { sda: { pin: "d21" }, scl: { pin: "d22" } }, { set: { address: 0x3c } }), part("LCD1", "lcd_i2c", { sda: { pin: "d21" }, scl: { pin: "d22" } }, { set: { address: 0x27 } }),
      part("SERVO1", "servo", { sig: { pin: "d13" } }), part("SONAR1", "hcsr04", { trig: { pin: "d5" }, echo: { pin: "d18" } }, { set: { distance: 100, clear: false } })] });
  const seen = {}, advance = b.sync.advance.bind(b.sync);
  b.sync.advance = async (dt) => { const got = await advance(dt); for (const v of got.parts || []) seen[v.id] = v; return got; };
  await b.run(1.95); // a biblioteca do LCD espera 1 s ao ligar
  const rows = b.own.trim().split(/\r?\n/).slice(0, -1).map((l) => l.split(" ").map(Number));
  assert.ok(rows.length > 3, b.text.slice(-300));
  for (const [v, us] of rows) { near(v, 1872, 40, "leitura"); near(us, 5831, 12, "eco de 1 m"); }
  assert.ok(JSON.stringify(seen.OLED1).length > 1000, "a tela tem desenho");
  assert.match(JSON.stringify(seen.LCD1), /Oi, ESP32|79,105,44/);
  near(seen.SERVO1.angle, (1872 / 4095) * 180, 6, "ângulo do servo");
});
