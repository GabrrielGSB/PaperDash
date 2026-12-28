// Partes sem tela das janelas do Arduino: cores do código, Monitor Serial e edição de registradores
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Uno } from "../../js/modulos/spice/arduino/arduino-core.js";
import { hex } from "./arduino/board.mjs";
const require = createRequire(import.meta.url);
const { highlight, SerialLog, sameBaud } = require("../../js/modulos/spice/arduino/arduino-code.js"), { flip, parse, hexOf } = require("../../js/modulos/spice/arduino/arduino-registers.js"), M = require("../../js/modulos/spice/arduino/atmega328p-map.js");
const plain = (h) => h.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

test("cores: o texto fica igual, e nada do código vira HTML", () => {
  const code = '#include <Servo.h> // <b>\n/* dois\n   "x" */ void setup() { Serial.print("<img src=x onerror=1> // não é comentário"); char c = \'\\\'\'; int x = 0x1F + 2.5e3; if (a<b && c>d) loop(); }\n"sem fim\n/* aberto <i>';
  const h = highlight(code);
  assert.equal(plain(h), code);
  assert.deepEqual([...new Set([...h.matchAll(/<(\/?\w+)/g)].map((m) => m[1]))].sort(), ["/span", "span"]);
  assert.match(h, /spice-hl-comment">\/\* dois\n {3}&quot;x&quot; \*\//);
  assert.match(h, /spice-hl-str">&quot;&lt;img/);
  assert.match(h, /spice-hl-directive">#include &lt;Servo\.h&gt; </);
});

test("Monitor Serial: linhas, instantes, acentos partidos e velocidade errada", () => {
  const log = new SerialLog(3), send = (t, at) => { const b = [...new TextEncoder().encode(t)]; log.push(b, b.map(() => at)); };
  send("um\r\ndo", 1); send("is\r\n", 2);
  const e = [...new TextEncoder().encode("é\n")];
  log.push(e.slice(0, 1), [3]); log.push(e.slice(1), [3, 3]);
  assert.deepEqual(log.lines.map((l) => [l.t, log.text(l)]), [[1, "um"], [1, "dois"], [3, "é"]]);
  send("x\n", 4);
  assert.equal(log.lines.length, 3, "as antigas saem");
  assert.match(log.toString(true), /^ {3}1\.0000 s {2}dois/);
  assert.ok(sameBaud(117647, 115200) && !sameBaud(9600, 19200));
  log.clear(); log.push([65, 10], [0, 0], true);
  assert.equal(log.toString(), "\ufffd\ufffd");
});

test("clicar num bit: o que é escrito em cada tipo de registrador", () => {
  const r = (id) => M.BY_ID.get(id);
  assert.deepEqual(flip(r("portb"), 5, 0x21), { value: 1 });
  assert.deepEqual(flip(r("pinb"), 5, 0xff), { value: 0x20 });
  assert.deepEqual(flip(r("tifr1"), 0, 0b111), { value: 1 }, "zera só o aviso clicado");
  assert.ok(flip(r("tifr1"), 0, 0).reason);
  assert.deepEqual(flip(r("adcsra"), 7, 0x97), { value: 0x07 }, "não zera o ADIF por acaso");
  assert.ok(flip(r("ucsr0a"), 7, 0).reason && flip(r("tccr0a"), 3, 0).reason && flip(r("adc"), 0, 0).reason);
  assert.deepEqual(flip(r("ocr1a"), 12, 1), { value: 0x1001 });
  // No chip de verdade
  const u = new Uno(hex("blink")); u.run(2e5);
  const tov = r("tifr1"), v = u.peek()[tov.addr];
  assert.ok(v & 1, "o Timer 1 já deu a volta");
  u.poke(tov.addr, flip(tov, 0, v).value);
  assert.equal(u.peek()[tov.addr] & 1, 0);
});

test("valor digitado em decimal, hexadecimal ou binário", () => {
  assert.deepEqual(["32", "0x20", "0b10_0000", " 0XfF "].map((t) => parse(t)), [32, 32, 32, 255]);
  assert.deepEqual(["256", "-1", "", "0x", "abc", "1.5"].map((t) => parse(t)), Array(6).fill(null));
  assert.equal(parse("0x1234", true), 0x1234);
  assert.equal(hexOf(10, true), "0x000A");
});
