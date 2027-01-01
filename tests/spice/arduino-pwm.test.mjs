// PWM: os timers que só acordam quando importa, e as bordas encadeadas pelo próprio ngspice
import test from "node:test";
import assert from "node:assert/strict";
import { board, hex, worstRC, Uno, F } from "./arduino/board.mjs";
import { run, Templates } from "./arduino/juntas.mjs";

// Um laço vazio com as interrupções ligadas, para mexer nos timers à vontade
const NOPS = () => { const row = (at, w) => { const b = [w.length * 2, at >> 8, at & 255, 0, ...w.flatMap((x) => [x & 255, x >> 8])]; return `:${[...b, -b.reduce((s, x) => s + x, 0) & 255].map((x) => x.toString(16).padStart(2, "0")).join("")}`; }; return [row(0, [0x0000, 0x0000, 0xcffd]), ":00000001FF"].join("\n"); };
const random = (seed) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

test("timers: acordar só nas comparações dá as mesmas bordas e avisos que acordar a cada contagem", () => {
  const T = [{ A: 0x44, B: 0x45, ocr: [0x47, 0x48], tcnt: 0x46, flags: 0x35, wide: false }, { A: 0x80, B: 0x81, ocr: [0x88, 0x8a], tcnt: 0x84, icr: 0x86, flags: 0x36, wide: true }, { A: 0xb0, B: 0xb1, ocr: [0xb3, 0xb4], tcnt: 0xb2, flags: 0x37, wide: false }];
  let edges = 0;
  for (let n = 0; n < 3; n++) for (let seed = 1; seed <= 25; seed++) {
    const t = T[n], make = () => { const u = new Uno(NOPS()); u.poke(0x24, 0xff); u.poke(0x2a, 0xff); return u; }, quick = make(), slow = make(), r = random(seed * 97 + n);
    Object.defineProperty(slow.timers[n], "untilNext", { get() { return this.lastCycle + this.divider - this.cpu.cycles; } }); // o jeito antigo
    for (let k = 0; k < 30; k++) {
      const pick = Math.floor(r() * 6), v = Math.floor(r() * 256), small = Math.floor(r() * 40), both = (f) => [quick, slow].forEach(f);
      if (pick === 0) both((u) => u.poke(t.A, v & 0xf3)); else if (pick === 1) both((u) => u.poke(t.B, (v & (t.wide ? 0x18 : 8)) | (1 + (small % 3)))); else if (pick < 4) both((u) => u.poke(t.ocr[pick - 2], t.wide ? v * small : v, t.wide)); else if (pick === 4) both((u) => u.poke(t.tcnt, t.wide ? v * small : v, t.wide)); else if (t.icr) both((u) => u.poke(t.icr, 200 + v * 4, true)); else both((u) => u.poke(t.flags, 7));
      const to = quick.cpu.cycles + 50 + Math.floor(r() * 6000); both((u) => u.run(to));
      const at = `timer ${n}, semente ${seed}, passo ${k}`; assert.equal(quick.cpu.cycles, slow.cpu.cycles, at); assert.equal(quick.cpu.data[t.flags], slow.cpu.data[t.flags], `${at}: avisos`); assert.equal(quick.peekTimer(n), slow.peekTimer(n), `${at}: contador`); assert.deepEqual(quick.edges, slow.edges, `${at}: bordas`);
    }
    edges += quick.edges.length;
  }
  assert.ok(edges > 3000, `${edges} bordas`);
});

test("o emulador não acorda à toa: poucos eventos por segundo num programa parado", () => {
  const u = new Uno(hex("blink")); u.run(1e6); let n = 0; const add = u.cpu.addClockEvent.bind(u.cpu); u.cpu.addClockEvent = (f, c) => { n++; return add(f, c); }; u.run(u.cpu.cycles + F / 10);
  assert.ok(n < 2000, `${n * 10} por segundo; antes eram 750 mil`);
});

test("nenhuma borda se perde no circuito, com passos curtos e longos, em 490 Hz e em 62,5 kHz", async () => {
  for (const [program, until] of [["pwm", 0.3], ["pwm62k", 0.02]]) for (const maxStep of [1e-4, 1e-3, 5e-3]) {
    const b = await board(program, { pins: ["d9", "d13"], circuit: "R1 d9 out 1k\nC1 out 0 100n", save: ["v(d9)", "v(out)"], maxStep }); await b.run(until);
    const seen = b.edges.filter((e) => e.pin === "d9" && e.t > 1e-3 && e.t < b.time.at(-1) - 1e-6); let i = 0; const lost = seen.filter((e) => { while (b.time[i] < e.t - 2e-9) i++; return Math.abs(b.time[i] - e.t) > 2e-9; });
    assert.ok(seen.length > 50); assert.deepEqual(lost.slice(0, 3), [], `${program} com passo ${maxStep}`); assert.ok(!b.sync.stops, "sem precisar voltar às paradas");
  }
});

test("a curva é exata mesmo com o passo grande do app", async () => {
  for (const [program, tau, C, limit] of [["pwm", 1e-3, "1u", 0.03], ["pwm", 1e-6, "1n", 0.1], ["pwm62k", 1e-6, "1n", 0.12]]) {
    const b = await board(program, { pins: ["d9"], circuit: `R1 d9 out 1k\nC1 out 0 ${C}`, save: ["v(out)"], maxStep: 1e-3 }); await b.run(program === "pwm" ? 0.06 : 0.01);
    const worst = worstRC(b, "out", b.edges.filter((e) => e.pin === "d9" && e.mode === "out"), tau * 1.025); assert.ok(worst < limit, `${program}, tau ${tau}: ${(worst * 1e3).toFixed(1)} mV`);
  }
});

test("poucas paradas por trecho; e se o ngspice pular um canto, elas voltam", async () => {
  const b = await run(structuredClone(Templates.getById("ard_nano").schematic)), q = b.sync, drive = q.drive.bind(q); await b.wait(0.4); let stops = 0, chunks = 0;
  q.drive = (l) => { const r = drive(l); stops += r.commands.filter((c) => /^stop/.test(c)).length; chunks++; return r; }; await b.wait(0.3); assert.ok(stops / chunks < 8, `${stops / chunks}`); assert.ok(!q.stops);
  q.trusted = [q.time - 1e-3]; q.chained(Float64Array.from([q.time - 2e-3, q.time])); assert.equal(q.stops, true); stops = chunks = 0; await b.wait(0.1); assert.ok(stops / chunks > 8, "uma parada em cada canto"); assert.match(b.text, /LED 128/);
});

test("o ngspice não gasta a simulação perguntando a hora", async () => {
  const b = await run(structuredClone(Templates.getById("ard_nano").schematic)); await b.wait(0.1); const now = performance.now; let asked = 0; const points = b.points;
  performance.now = function () { asked++; return now.call(performance); }; try { await b.wait(0.2); } finally { delete performance.now; if (performance.now !== now) performance.now = now; }
  // Ele pergunta umas 20 vezes por ponto, e só uma em 64 chega ao sistema
  assert.ok(asked < (b.points - points), `${asked} vezes em ${b.points - points} pontos`);
});

test("PWM rápido: o pino fica em alto OCR + 1 passos do temporizador, e sempre em alto com OCR no topo", () => {
  // Timer0 no modo rápido, saída no pino 6. divider: ciclos por passo; cs: os bits que o escolhem
  const roda = (ocr, cs, divider) => { const u = new Uno(NOPS(), { wired: ["d6"] }); u.poke(0x2a, 0xff); u.poke(0x47, ocr); u.poke(0x44, 0x83); u.poke(0x45, cs); u.run(u.cpu.cycles + 600 * divider); u.edges.length = 0; u.run(u.cpu.cycles + 1500 * divider); return u; };
  const altos = (u) => u.edges.flatMap((e, i) => (e.high && u.edges[i + 1] ? [u.edges[i + 1].c - e.c] : []));
  for (const [cs, divider] of [[1, 1], [3, 64]]) for (const ocr of [63, 128, 191, 254]) {
    const got = altos(roda(ocr, cs, divider));
    assert.ok(got.length > 2, `OCR ${ocr} / ${divider}: ${got.length} pulsos`);
    for (const c of got) assert.ok(Math.abs(c - (ocr + 1) * divider) <= 1, `OCR ${ocr} / ${divider}: ${c} ciclos em alto, no chip ${(ocr + 1) * divider}`);
  }
  for (const [cs, divider] of [[1, 1], [3, 64]]) {
    const u = roda(255, cs, divider);
    assert.equal(u.edges.length, 0, `OCR 255 / ${divider}: ${u.edges.length} bordas`);
    assert.equal(u.pin("d6").high, true);
  }
});
