// O adiantamento do ESP32 (lookAhead sobre a cópia incremental): com o ngspice em outra thread, o emulador
// roda o trecho seguinte enquanto espera, e só aproveita se tudo estiver como ele supôs — metadados e
// contador de versão iguais (sameState do esp32-core.js), sem comparar a memória. A prova é equivalência
// contra o serial (uma thread, sem adiantar): texto, bordas, leituras, curvas e a SRAM byte a byte iguais.
// Rode com: node ferramentas/testar.mjs esp32-ahead
// (com o emulador antigo, sem o mapa de páginas, o adiantamento fica desligado e o teste confere isso)
import test from "node:test";
import assert from "node:assert/strict";
import { esp, LED, FAMILIES, F, program } from "./esp32/placa.mjs";
import { sameState } from "../../js/modulos/spice/esp32/esp32-core.js";

// No app o adiantamento do ESP32 nasce desligado (medido negativo nesta VM, ver esp32-core.js); o teste o
// liga na família para provar a equivalência da infraestrutura, que é o que religar num aparelho exigiria
for (const fam of Object.values(FAMILIES)) fam.ahead = (uno) => !!uno.incremental;

const ADC_PWM = "Vp s 0 DC 1.65\nRp s a 5k\nRf p f 1k\nCf f 0 10u\nVb x 0 PULSE(0 5 200m 1n 1n 50m 1)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)";

function snapshot(b) {
  const uno = b.sync.uno;
  return { text: b.text, edges: b.edges, reads: b.reads, points: b.points, time: b.time,
    cols: [...b.cols].map(([k, v]) => [k, v]), ram: uno.ram(), regs: uno.registers(),
    eeprom: uno.eeprom.memory.slice(), now: uno.now, version: uno.version };
}
async function both(name, options, sim) {
  const out = [];
  for (const threads of [1, 2]) {
    const b = await esp(name, { ...options, threads });
    await b.run(sim);
    out.push({ b, got: snapshot(b) });
    b.close?.();
  }
  const [serial, ahead] = out;
  for (const k of ["text", "edges", "reads", "points", "time", "cols", "now", "version"])
    assert.deepEqual(ahead.got[k], serial.got[k], `${name}: ${k} igual com e sem adiantar`);
  for (const k of ["ram", "regs", "eeprom"])
    assert.deepEqual([...ahead.got[k]], [...serial.got[k]], `${name}: ${k} byte a byte igual`);
  assert.equal(serial.b.sync.used, 0, `${name}: serial não adianta`);
  return ahead.b;
}

test("blink: adianta e o resultado é o mesmo", async (t) => {
  const b = await both("blink", { pins: { d2: "d2" }, circuit: LED, maxStep: 1e-3 }, 0.7);
  if (!b.sync.uno.incremental) { assert.equal(b.sync.canAhead(), false, "sem cópia incremental, ahead é falso"); assert.equal(b.sync.used, 0); t.skip("emulador sem pd_dirty_ptr"); return; }
  assert.ok(b.sync.used >= 10, `${b.sync.used} aproveitados`);
  assert.ok(b.sync.wasted <= b.sync.used / 4, `${b.sync.wasted} perdidos`);
});

test("botão + ADC + PWM: leitura prevista e cruzamento não mudam nada", async (t) => {
  const b = await both("adc_pwm", { pins: { d34: "a", d25: "p", d4: "k" }, circuit: ADC_PWM, save: ["v(a)", "v(p)", "v(k)", "v(f)"], maxStep: 1e-3 }, 0.7);
  if (!b.sync.uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  assert.ok(b.sync.used >= 10, `${b.sync.used} aproveitados, ${b.sync.wasted} perdidos ${JSON.stringify(b.sync.aheadWhy)}`);
});

test("periféricos DAC/UART/SPI/dual-core: especulação descartada não muda nada", async (t) => {
  const b = await both("perifericos", { pins: { d25: "dac", tx2: "u", rx2: "u", d23: "m", d22: "m", d18: "clk", d5: "cs", d4: "k", d19: "t" },
    circuit: "Rd dac 0 100k\nRu u 0 100k\nRm m 0 100k\nRc clk 0 100k\nRs cs 0 100k\nRt t 0 100k\nVb x 0 PULSE(0 5 250m 1n 1n 5m 20m)\nSb k 0 x 0 BT\n.model BT SW(VT=2.5 VH=0 RON=0.1 ROFF=1e9)",
    light: {}, parts: [{ id: "TOQUE1", kind: "touch_pad", pins: { t: { pin: "d27" } }, set: { down: [] } }], maxStep: 1e-3 }, 0.48);
  if (!b.sync.uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  assert.ok(b.sync.used + b.sync.wasted > 0, `especulou: ${b.sync.used} usados, ${b.sync.wasted} perdidos ${JSON.stringify(b.sync.aheadWhy)}`);
});

test("S3 blink: adianta e o resultado é o mesmo", async (t) => {
  const b = await both("s3_blink", { pins: { 2: "d2" }, circuit: LED, maxStep: 1e-3 }, 0.7);
  if (!b.sync.uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  assert.ok(b.sync.used >= 10, `${b.sync.used} aproveitados, ${b.sync.wasted} perdidos`);
});

test("modo rápido não especula no ESP32", async () => {
  const b = await both("blink", { pins: { d2: "d2" }, circuit: LED, maxStep: 1e-3, fast: true }, 0.35);
  assert.equal(b.sync.used, 0, "rápido: nenhum aproveitado");
  assert.equal(b.sync.wasted, 0, "rápido: nenhum perdido");
});

/* ---------- a validação e as cópias delta, direto no emulador ---------- */
async function make(wired = ["d2"]) {
  const uno = FAMILIES.esp32.make(await program("blink"), { wired, heard: wired });
  uno.guess = new Array(64).fill(uno.code(1.65));
  return uno;
}
test("contador de versão e sameState: entrada de fora invalida a cópia suposta", async (t) => {
  const uno = await make();
  if (!uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  uno.run(0.15 * F);
  const a = uno.save(), b = uno.save();
  assert.ok(sameState(a, b), "duas cópias do mesmo ponto são o mesmo estado");
  uno.setLevel("d2", true); // nível de pino vindo de fora
  const c = uno.save();
  assert.equal(c.version, a.version + 1, "a entrada incrementou o contador");
  assert.ok(!sameState(a, c), "cópia suposta sem a entrada não vale para o ponto real");
  uno.load(a);
  assert.equal(uno.version, a.version, "o contador volta com a cópia");
  uno.poke(0x100, 0x42); // janela de memória
  assert.ok(!sameState(a, uno.save()), "poke também invalida");
  uno.load(a);
  uno.touch("d27", true); // toque (d27 é pino de toque do ESP32)
  assert.ok(!sameState(a, uno.save()), "toque também invalida");
});

test("cópias delta do adiantamento: voltar e aproveitar restauram a SRAM byte a byte", async (t) => {
  const uno = await make();
  if (!uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  uno.run(0.15 * F);
  const back = uno.save(), ramBack = uno.ram();
  uno.run(0.2 * F);
  const now = uno.saveDelta(uno.incCurrent), ramNow = uno.ram(), edgesNow = uno.edges.length;
  const from = uno.saveDelta(now);
  uno.run(0.25 * F); // a especulação
  const to = uno.saveDelta(from), ramTo = uno.ram();
  assert.ok(now.delta && from.delta && to.delta, "as três cópias do adiantamento são delta");
  uno.loadDelta(now); // volta da especulação
  assert.equal(uno.now, now.now, "relógio de volta");
  assert.deepEqual([...uno.ram()], [...ramNow], "SRAM de volta byte a byte");
  assert.equal(uno.edges.length, edgesNow, "bordas da especulação fora das listas");
  uno.loadDelta(to); // aproveita
  assert.deepEqual([...uno.ram()], [...ramTo], "SRAM do fim da especulação byte a byte");
  uno.load(back); // e a cópia completa do começo continua viva e válida
  assert.deepEqual([...uno.ram()], [...ramBack], "SRAM do começo do trecho byte a byte");
  // Lugares do JIT: append-only, nenhuma cópia viva aponta para lugar anulado ou reciclado
  const table = uno.x.__indirect_function_table;
  assert.ok(uno.jit.made.length > 0, "blocos traduzidos têm lugar");
  for (const slot of uno.jit.made) assert.ok(table.get(slot), `lugar ${slot} continua valendo depois das voltas`);
  assert.equal(new Set(uno.jit.made).size, uno.jit.made.length, "nenhum lugar dado a dois blocos");
});
