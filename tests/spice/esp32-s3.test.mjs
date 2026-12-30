// O ESP32-S3: o mesmo que se confere no clássico, nos pinos dele, e o que só ele tem (LED RGB, toque que sobe, outro mapa)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { esp, Esp32, F, FAMILIES, program, check, decode, encode, crossings } from "./esp32/placa.mjs";
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const chip = FAMILIES.esp32s3.chip(), rows = (b) => b.own.trim().split(/\r?\n/).slice(1, -1).map((l) => l.split(" "));
const all = (c) => JSON.stringify([c.edges, c.told, c.serial, c.sentAt, c.now, c.rgb, c.x.pd_insns()]);

test("ESP-IDF: o pino muda a cada 50 ms; voltar no tempo e refazer dá o mesmo", async () => {
  const c = new Esp32(await program("s3_blink"), { chip, wired: ["2"] });
  c.run(0.12 * F);
  let s = c.save();
  for (const to of [0.131, 0.19, 0.27]) {
    c.run(to * F); const a = all(c);
    c.load(s); c.run(to * F);
    assert.equal(all(c), a, `até ${to} s`);
    c.load(s); c.run((to - 0.005) * F); c.run(to * F);
    s = c.save(s);
  }
  c.run(0.5 * F);
  const e = c.edges.filter((x) => x.mode === "out").slice(1);
  assert.ok(e.length >= 8, `${e.length} bordas`);
  e.slice(1).forEach((x, i) => near((x.c - e[i].c) / F, 0.05, i ? 2e-5 : 1e-3, "meio período"));
  assert.match(String.fromCharCode(...c.serial), /\n1\r?\n2\r?\n3\r?\n/);
});

test("cada placa recusa o programa da outra, e aceita a Flash inteira", async () => {
  const s3 = await program("s3_blink"), old = await program("blink");
  assert.throws(() => check(old, "esp32s3"), /outro chip.*ESP32-S3/);
  assert.throws(() => check(s3), /outro chip/);
  assert.deepEqual(await decode(await encode(s3), "esp32s3"), s3);
  const whole = new Uint8Array(0x400000).fill(0xff); // o carregador do S3 começa em 0, também por 0xE9
  whole.set(readFileSync(new URL("../../vendor/esp32/bootloader-s3.bin", import.meta.url))); whole.set(s3, 0x10000);
  assert.deepEqual(check(whole, "esp32s3").subarray(0, s3.length), s3);
});

test("janelas: olhar não muda nada; registradores, linhas e passo", async () => {
  const bin = await program("s3_blink"), a = new Esp32(bin, { chip, wired: ["2"] }), b = new Esp32(bin, { chip, wired: ["2"] });
  b.track(true);
  for (let t = 0.02; t < 0.3; t += 0.02) { a.run(t * F); b.run(t * F); b.windows(); }
  assert.equal(all(a), all(b));
  const s = b.windows(), M = globalThis.ESP32S3, at = (n) => M.valueOf(s.regs, M.BY_ID.get(n));
  assert.equal(s.regs.length, M.ALL.length);
  assert.equal((at("GPIO_ENABLE") >> 2) & 1, 1);
  assert.equal((at("GPIO_OUT") >> 2) & 1, Number(b.pin("2").high));
  for (const g of M.GROUPS) assert.equal(typeof M.summary(g.id, s.regs), "string");
  assert.equal(M.summary("sys", s.regs), "240 MHz");
  assert.equal(s.data.length, 0x80000);
  b.lines = JSON.parse(readFileSync(new URL("esp32/s3_blink.json", import.meta.url), "utf8")).src.map;
  b.setBreaks([{ id: 1, type: "line", line: 11 }]);
  b.run(1 * F);
  assert.deepEqual([b.hit, b.hitBy?.line], [true, 11]);
  b.hit = false; b.setBreaks([]);
  assert.ok(b.stepLine("over"));
  b.run(2 * F);
  assert.ok(b.hit);
  assert.notEqual(b.lineOfPc(b.windows().pcs[0]) || b.lineOfPc(b.windows().pcs[1]), 11);
});

test("potenciômetro, PWM com filtro e botão com pull-up", async () => {
  const b = await (await esp("s3_adc_pwm", { pins: { 4: "a", 5: "p", 6: "k" }, circuit: "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)", save: ["v(a)", "v(p)", "v(k)", "v(f)"] })).run(0.35);
  const got = rows(b).map((r) => r.map(Number));
  assert.ok(got.length > 8, b.text);
  for (const [v] of got) near(v, 1779, 40, "leitura de 1,65 V"); // a curva do ADC do S3
  assert.ok(got.some((r) => r[1] === 0) && got.some((r) => r[1] === 1), "o botão apertado e solto");
  const up = crossings(b, "p", 1.65).filter((c) => c.t > 0.1), rise = up.filter((c) => c.up), duty = Math.floor(got[0][0] / 16) / 255;
  for (let i = 1; i < rise.length; i++) near(rise[i].t - rise[i - 1].t, 1e-3, 2e-6, "período do PWM");
  const a = rise[3], fall = up.find((c) => !c.up && c.t > a.t);
  near((fall.t - a.t) / 1e-3, duty, 0.005, "largura");
  near(b.curve("f").at(-1), 3.3 * duty, 0.06, "filtro");
});

test("LED RGB, UART ligada nela mesma, SPI com volta, toque, I2C, interrupção e tarefa no outro núcleo", async () => {
  const part = (id, kind, pins, extra) => ({ id, kind, pins, vdd: "v3", vss: "0", v0: null, lamp: null, ...extra });
  const b = await esp("s3_perifericos", {
    pins: { 17: "u", 18: "u", 11: "m", 13: "m", 12: "clk", 10: "cs", 6: "k", 47: "t" },
    circuit: "V3 v3 0 3.3\nRu u 0 100k\nRm m 0 100k\nRc clk 0 100k\nRs cs 0 100k\nRt t 0 100k\nVb x 0 PULSE(0 5 250m 1n 1n 5m 20m)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    light: { 8: "sda", 9: "scl" }, parts: [part("TOQUE1", "touch_pad", { t: { pin: "7" } }, { set: { down: [] } }), part("OLED1", "oled", { sda: { pin: "8" }, scl: { pin: "9" } }, { set: { address: 0x3c } })]
  });
  let rgb;
  const advance = b.sync.advance.bind(b.sync);
  b.sync.advance = async (dt) => { const got = await advance(dt); rgb = got.rgb; return got; };
  await b.run(0.24);
  const free = rows(b);
  assert.ok(free.length > 3, b.text);
  assert.equal(rgb, (200 << 16) | (30 << 8) | 4);
  for (const [, spi, touch, , other, mine, i2c] of free) { assert.equal(spi, "A5"); assert.equal(Number(touch), 30000); assert.deepEqual([other, mine, i2c], ["0", "1", "0"]); } // i2c 0: a tela respondeu
  assert.match(free.map((r) => r[0]).join(""), /BCD|CDE|DEF/, "as letras voltam pela UART 1");
  b.sync.setPart("TOQUE1", { down: [0] });
  await b.run(0.4);
  const last = rows(b).at(-1);
  assert.ok(Number(last[2]) > 45000, `toque: ${last[2]}`);
  assert.ok(Number(last[3]) >= 5, `apertos: ${last[3]}`);
  const clk = crossings(b, "clk", 1.65).filter((c) => c.up), i = 8 * Math.floor(clk.length / 16);
  for (let k = 1; k < 8; k++) near(clk[i + k].t - clk[i + k - 1].t, 1e-5, 2e-7, "clock do SPI");
});
