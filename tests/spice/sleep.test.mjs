// SLEEP de verdade no Arduino: dormindo, o relógio salta até o próximo evento dos relógios que continuam
// no modo escolhido, os parados são adiados, e acorda na interrupção habilitada.
// Os programas são montados à mão aqui (sem arduino-cli nesta máquina): vetor, setup e laço de sono.
// Rode com: node ferramentas/testar.mjs sleep
import test from "node:test";
import assert from "node:assert/strict";
import { Uno, F } from "../../js/modulos/spice/arduino/arduino-core.js";
import { board } from "./arduino/board.mjs";

/* Montador mínimo: palavras de 16 bits, rótulos e os desvios que os programas usam */
function assemble(build) {
  const words = new Map(), labels = {}, fix = [];
  let pc = 0;
  const emit = (w) => { words.set(pc++, w & 0xffff); };
  const at = (addr) => { pc = addr; };
  const label = (name) => { labels[name] = pc; };
  const ldi = (d, k) => emit(0xe000 | ((k & 0xf0) << 4) | ((d - 16) << 4) | (k & 0xf));
  const out = (a, r) => emit(0xb800 | ((a & 0x30) << 5) | ((r & 0x1f) << 4) | (a & 0xf)); // a: endereço de E/S
  const sts = (addr, r) => { emit(0x9200 | ((r & 0x1f) << 4)); emit(addr); };
  const lds = (r, addr) => { emit(0x9000 | ((r & 0x1f) << 4)); emit(addr); };
  const inc = (d) => emit(0x9403 | (d << 4));
  const sbi = (a, b) => emit(0x9a00 | (a << 3) | b);
  const cbi = (a, b) => emit(0x9800 | (a << 3) | b);
  const sbis = (a, b) => emit(0x9b00 | (a << 3) | b);
  const push = (r) => emit(0x920f | (r << 4));
  const pop = (r) => emit(0x900f | (r << 4));
  const rjmp = (to) => { fix.push([pc, to, "rjmp"]); emit(0); };
  const breq = (to) => { fix.push([pc, to, "breq"]); emit(0); };
  const cpi = (d, k) => emit(0x3000 | ((k & 0xf0) << 4) | ((d - 16) << 4) | (k & 0xf));
  const sei = () => emit(0x9478), sleep = () => emit(0x9588), reti = () => emit(0x9518), nop = () => emit(0);
  build({ emit, at, label, ldi, out, sts, lds, inc, sbi, cbi, sbis, push, pop, rjmp, breq, cpi, sei, sleep, reti, nop });
  for (const [where, to, kind] of fix) {
    const k = labels[to] - where - 1;
    words.set(where, kind === "rjmp" ? 0xc000 | (k & 0xfff) : 0xf001 | ((k & 0x7f) << 3));
  }
  const size = Math.max(...words.keys()) + 1, bytes = new Uint8Array(size * 2).fill(0xff);
  for (const [addr, w] of words) { bytes[addr * 2] = w & 0xff; bytes[addr * 2 + 1] = w >> 8; }
  let hex = "";
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = [...bytes.slice(i, i + 16)], sum = chunk.length + (i >> 8) + (i & 0xff) + chunk.reduce((s, b) => s + b, 0);
    hex += `:${chunk.length.toString(16).padStart(2, "0")}${i.toString(16).padStart(4, "0")}00${chunk.map((b) => b.toString(16).padStart(2, "0")).join("")}${((-sum) & 0xff).toString(16).padStart(2, "0")}\n`;
  }
  return (hex + ":00000001FF\n").toUpperCase();
}

/* Base comum: pilha, d13 saída, contador em 0x100 (e 0x101), vetor da interrupção `vector` para `isr`,
   setup extra, dorme em `smcr` em laço. A ISR conta e alterna o d13 */
function sleeper({ vector, smcr, setup }) {
  return assemble((a) => {
    a.at(0); a.rjmp("main");
    if (vector !== null) { a.at(vector); a.rjmp("isr"); }
    a.at(0x30); a.label("main");
    a.ldi(16, 0xff); a.out(0x3d, 16); a.ldi(16, 0x08); a.out(0x3e, 16); // SP = 0x08ff
    a.sbi(0x04, 5); // DDRB: d13 saída
    setup(a);
    a.ldi(16, smcr); a.out(0x33, 16); // SMCR
    a.sei();
    a.label("loop"); a.sleep(); a.rjmp("loop");
    a.label("isr");
    a.push(16); a.push(17);
    a.lds(16, 0x100); a.inc(16); a.sts(0x100, 16);
    a.sbis(0x05, 5); a.rjmp("liga"); a.cbi(0x05, 5); a.rjmp("fim");
    a.label("liga"); a.sbi(0x05, 5);
    a.label("fim"); a.pop(17); a.pop(16); a.reti();
  });
}
const count = (u, addr = 0x100) => u.cpu.data[addr];
const edges13 = (u) => u.edges.filter((e) => e.pin === "d13" && e.c > 1000).map((e) => e.c); // fora a borda de virar saída no setup

test("idle: acorda no overflow do timer0, nos mesmos ciclos de antes", () => {
  // Timer0 com divisor 1024: overflow a cada 262144 ciclos (16,384 ms); vetor 0x20
  const hex = sleeper({ vector: 0x20, smcr: 0x01, setup: (a) => { a.ldi(16, 1); a.sts(0x6e, 16); a.ldi(16, 5); a.out(0x25, 16); } });
  const u = new Uno(hex);
  u.run(3 * 262144 + 5000);
  assert.equal(count(u), 3);
  const edges = edges13(u);
  assert.equal(edges.length, 3);
  // Bordas espaçadas de um overflow, a primeira logo depois dos 262144 ciclos do timer
  assert.ok(edges[0] > 262144 && edges[0] < 262144 + 100, `${edges[0]}`);
  assert.ok(Math.abs(edges[1] - edges[0] - 262144) <= 2, `${edges[1] - edges[0]}`);
  assert.ok(Math.abs(edges[2] - edges[1] - 262144) <= 2, `${edges[2] - edges[1]}`);
  assert.equal(u.sleeping, 0, "voltou a dormir depois de acordar");
});

test("idle dormindo não queima instrução: saltos em vez de laço", () => {
  const hex = sleeper({ vector: 0x20, smcr: 0x01, setup: (a) => { a.ldi(16, 1); a.sts(0x6e, 16); a.ldi(16, 5); a.out(0x25, 16); } });
  const u = new Uno(hex);
  let steps = 0;
  const run = u.run.bind(u);
  u.run(10 * 262144 + 5000);
  assert.equal(count(u), 10);
  // Com each ligado anda ciclo a ciclo (depuração), mas acorda nos mesmos ciclos
  const v = new Uno(hex);
  v.run(3 * 262144 + 5000, () => steps++);
  assert.equal(count(v), 3);
  const w = new Uno(hex); w.run(3 * 262144 + 5000);
  assert.deepEqual(edges13(v), edges13(w));
  assert.ok(steps > 700000, `${steps} passos olhando um a um`);
  run(0);
});

test("power-down: watchdog acorda e o timer0 fica congelado", () => {
  // Watchdog em interrupção a cada 16 ms; timer0 rápido com interrupção ligada não pode acordar nem contar
  const hex = sleeper({ vector: 0x0c, smcr: 0x05, setup: (a) => {
    a.ldi(16, 1); a.sts(0x6e, 16); a.ldi(16, 1); a.out(0x25, 16); // timer0 divisor 1, TOIE
    a.ldi(16, 0x18); a.sts(0x60, 16); a.ldi(16, 0x40); a.sts(0x60, 16); // WDCE|WDE, depois WDIE (16 ms)
  } });
  const u = new Uno(hex);
  u.run(F * 0.055); // ~3 timeouts de watchdog
  assert.ok(count(u) >= 3, `${count(u)} acordadas do watchdog`);
  assert.equal(u.peekTimer(0) < 200, true, `TCNT0 congelado em ${u.peekTimer(0)}`);
  assert.equal(u.sleeping, 2);
});

test("power-down sem fonte que acorde: fica dormindo até o pino externo", () => {
  const hex = sleeper({ vector: 0x02, smcr: 0x05, setup: (a) => {
    a.ldi(16, 2); a.sts(0x69, 16); // EICRA: INT0 na descida
    a.ldi(16, 1); a.out(0x1d, 16); // EIMSK: INT0
  } });
  const u = new Uno(hex);
  u.setLevel("d2", true);
  u.run(F * 0.05);
  assert.equal(count(u), 0);
  assert.equal(u.sleeping, 2);
  u.setLevel("d2", false); // botão apertado: descida no INT0
  u.run(u.cpu.cycles + 10000);
  assert.equal(count(u), 1);
});

test("botão externo acorda do power-down no circuito", async () => {
  const hex = sleeper({ vector: 0x02, smcr: 0x05, setup: (a) => {
    a.ldi(16, 2); a.sts(0x69, 16); a.ldi(16, 1); a.out(0x1d, 16);
  } });
  const b = await board(null, { program: hex, pins: ["d2", "d13"], circuit: "Vb b 0 PULSE(5 0 31.3m 1u 1u 20m 90m)\nRb b d2 1k\nR13 d13 0 1k", maxStep: 1e-3, threads: 2 });
  await b.run(0.12);
  const ups = b.edges.filter((e) => e.pin === "d13" && e.high);
  assert.ok(ups.length >= 1, "acordou e ligou o d13");
  assert.ok(Math.abs(ups[0].t - 0.0313) < 0.002, `acordou em ${ups[0].t}`);
  b.close?.();
});

test("ADC noise reduction: conversão começa ao dormir e acorda no fim dela", () => {
  const hex = sleeper({ vector: 0x2a, smcr: 0x03, setup: (a) => {
    a.ldi(16, 0x40); a.sts(0x7c, 16); // ADMUX: AVCC, canal 0
    a.ldi(16, 0x8f); a.sts(0x7a, 16); // ADCSRA: ADEN, ADIE, divisor 128 (sem ADSC: quem começa é o sono)
  } });
  const u = new Uno(hex);
  u.guess[0] = 512;
  u.run(20000);
  assert.ok(count(u) >= 5, `${count(u)} conversões`);
  assert.ok(u.reads.length >= count(u) && u.reads.length <= count(u) + 1, `${u.reads.length} leituras para ${count(u)} acordadas`); // uma pode estar a caminho
  assert.ok(u.reads.every((r) => r.code === 512));
});

test("idle com serial: byte recebido acorda", () => {
  // USART 9600, RXCIE ligado; vetor RX 0x24. A ISR conta e lê o UDR
  const hex = assemble((a) => {
    a.at(0); a.rjmp("main"); a.at(0x24); a.rjmp("isr"); a.at(0x30); a.label("main");
    a.ldi(16, 0xff); a.out(0x3d, 16); a.ldi(16, 0x08); a.out(0x3e, 16);
    a.ldi(16, 103); a.sts(0xc4, 16); // UBRR0L
    a.ldi(16, 0x98); a.sts(0xc1, 16); // UCSR0B: RXCIE, RXEN, TXEN
    a.ldi(16, 1); a.out(0x33, 16); a.sei();
    a.label("loop"); a.sleep(); a.rjmp("loop");
    a.label("isr"); a.push(16); a.lds(16, 0xc6); a.sts(0x101, 16);
    a.lds(16, 0x100); a.inc(16); a.sts(0x100, 16); a.pop(16); a.reti();
  });
  const u = new Uno(hex);
  u.run(10000); // setup feito, dormindo no idle
  assert.equal(u.sleeping, 0);
  u.typed.push(65);
  u.feed();
  u.run(F * 0.01);
  assert.equal(count(u), 1);
  assert.equal(count(u, 0x101), 65);
});

test("SLEEP com SE desligado é NOP: o programa não para", () => {
  const hex = assemble((a) => {
    a.at(0); a.rjmp("main"); a.at(0x30); a.label("main");
    a.ldi(16, 0xff); a.out(0x3d, 16); a.ldi(16, 0x08); a.out(0x3e, 16);
    a.label("loop"); a.sleep(); a.lds(16, 0x100); a.inc(16); a.sts(0x100, 16); a.rjmp("loop");
  });
  const u = new Uno(hex);
  u.run(100000);
  assert.equal(u.sleeping, null);
  assert.ok(count(u) > 100, `${count(u)} voltas`);
});

test("parada depois do SLEEP não é pulada", () => {
  const hex = sleeper({ vector: 0x20, smcr: 0x01, setup: (a) => { a.ldi(16, 1); a.sts(0x6e, 16); a.ldi(16, 5); a.out(0x25, 16); } });
  const u = new Uno(hex);
  // A instrução depois do SLEEP é o rjmp do laço: acha o SLEEP na flash
  const at = u.cpu.progMem.indexOf(0x9588);
  u.setBreaks([{ id: 1, type: "pc", at: (at + 1) * 2 }]);
  u.run(F * 0.1);
  assert.equal(u.hit, true);
  assert.equal(u.cpu.pc, at + 1);
});

test("guardar e voltar dormindo refaz o mesmo caminho", () => {
  const hex = sleeper({ vector: 0x20, smcr: 0x01, setup: (a) => { a.ldi(16, 1); a.sts(0x6e, 16); a.ldi(16, 5); a.out(0x25, 16); } });
  const u = new Uno(hex);
  u.run(100000); // dormindo, antes do primeiro overflow
  assert.equal(u.sleeping, 0);
  const saved = u.save();
  u.run(3 * 262144 + 5000);
  const first = { n: count(u), edges: edges13(u), cycles: u.cpu.cycles, data: [...u.peek()] };
  u.load(saved);
  assert.equal(u.sleeping, 0);
  u.run(3 * 262144 + 5000);
  assert.equal(count(u), first.n);
  assert.deepEqual(edges13(u), first.edges);
  assert.equal(u.cpu.cycles, first.cycles);
  assert.deepEqual([...u.peek()], first.data);
});
