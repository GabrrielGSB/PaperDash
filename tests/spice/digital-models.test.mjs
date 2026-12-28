// Modelos digitais: cada um é simulado no ngspice offline e comparado com uma referência escrita à parte.
// Uso: node --test tests/spice/digital-models.test.mjs   (GRUPO=portas roda só um grupo)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MODELS, GROUPS } = require("../../js/modulos/spice/modelos/spice-digital-models.js");
const wasm = readFileSync(new URL("../../vendor/ngspice-wasm/ngspice.wasm", import.meta.url));
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => (String(u).includes(".wasm") ? new Response(wasm, { headers: { "content-type": "application/wasm" } }) : realFetch(u));
const { Simulation } = await import("../../vendor/ngspice-wasm/ngspice-engine.mjs");

let sim = null;
async function run(netlist) {
  if (!sim) { sim = new Simulation(); await sim.start(); }
  sim.setNetList(netlist);
  let r;
  try { r = await sim.runSim(); } catch (e) { const why = sim.getError?.().join(" "); sim = null; throw new Error(`${e.message} ${why}`); }
  const data = Object.fromEntries(r.data.map((d) => [d.name.toLowerCase(), d.values])), time = data.time;
  return (node, t) => {
    let a = 0, b = time.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (time[m] < t) a = m + 1; else b = m; }
    return data[`v(${node.toLowerCase()})`][a];
  };
}
const nodesOf = (m) => /\.subckt \S+ (.*?)(?: params:.*)?\n/.exec(m.code)[1].split(" ");
const find = (name) => MODELS.find((m) => m.name === name);
const T = 1e-6;

// Aplica os vetores, um por microssegundo, e lê as saídas no fim de cada um
async function play(name, vectors, { load = true, extra = "", params = "" } = {}) {
  const m = find(name), nodes = nodesOf(m), outs = nodes.filter((n, i) => m.ports[i].role === "output"), ins = nodes.filter((n) => !outs.includes(n) && n !== "GND" && n !== "VCC");
  const lines = [`t ${name}`, m.code];
  for (const n of ins) {
    const pts = ["0", vectors[0][n] ? 5 : 0];
    for (let i = 1; i < vectors.length; i++) if (!!vectors[i][n] !== !!vectors[i - 1][n]) pts.push(`${i * T}`, vectors[i - 1][n] ? 5 : 0, `${i * T + 1e-8}`, vectors[i][n] ? 5 : 0);
    lines.push(`V${n} ${n} 0 PWL(${pts.join(" ")})`);
  }
  if (nodes.includes("VCC")) lines.push("Vs VCC 0 5");
  if (load) outs.forEach((o) => lines.push(`RL${o} ${o} 0 100k`));
  lines.push(`X1 ${nodes.map((n) => (n === "GND" ? 0 : n)).join(" ")} ${name} ${params}`, extra, `.tran 50n ${vectors.length * T}`, ".end");
  const at = await run(lines.join("\n"));
  return vectors.map((_, i) => Object.fromEntries(outs.map((o) => [o, at(o, (i + 0.95) * T)])));
}
const hi = (v) => (v > 2.5 ? 1 : 0);
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) % 2);
const num = (v, p, n, from = 0) => Array.from({ length: n }, (_, i) => (v[`${p}${i + from}`] ? 2 ** i : 0)).reduce((a, b) => a + b, 0);
const spread = (p, n, x, from = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${p}${i + from}`, (x >> i) & 1]));
const onehot = (p, n, k, on = 1) => spread(p, n, on && k < n ? 1 << k : 0);

/* Referências: (entradas, estado) → saídas. Os sequenciais têm rise(entradas novas, estado) na borda do clock */
const C = {
  BUFFER: (v) => ({ Y: v.A }), NOT: (v) => ({ Y: !v.A }),
  XOR2: (v) => ({ Y: v.A ^ v.B }), XOR3: (v) => ({ Y: v.A ^ v.B ^ v.C }), XNOR2: (v) => ({ Y: v.A === v.B }),
  NOT_ST: (v) => ({ Y: !v.A }), BUF_ST: (v) => ({ Y: v.A }), NAND2_ST: (v) => ({ Y: !(v.A && v.B) }),
  TRI_BUF: (v) => ({ Y: v.EN && v.A }), TRI_BUF_N: (v) => ({ Y: !v.ENN && v.A }), NOT_OD: () => ({ Y: 0 }), TGATE: (v) => ({ B: v.EN && v.A }),
  MUX2: (v) => ({ Y: v.S ? v.D1 : v.D0 }), MUX4: (v) => ({ Y: v[`D${num(v, "S", 2)}`] }), MUX8: (v) => ({ Y: !v.ENN && v[`D${num(v, "S", 3)}`] }),
  DEMUX4: (v) => onehot("Y", 4, num(v, "S", 2), v.D), DEC2X4: (v) => onehot("Y", 4, num(v, "A", 2), v.EN), DEC3X8: (v) => onehot("Y", 8, num(v, "A", 3), v.EN), DEC_BCD10: (v) => onehot("Y", 10, num(v, "A", 4)),
  BCD7SEG: (v) => { const x = [0x3f, 6, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 7, 0x7f, 0x6f][num(v, "D", 4)] || 0; return Object.fromEntries([..."ABCDEFG"].map((s, i) => [`S${s}`, (x >> i) & 1])); },
  ENC4X2: (v) => { const x = num(v, "D", 4), k = x ? Math.floor(Math.log2(x)) : 0; return { ...spread("Y", 2, k), V: !!x }; },
  ENC8X3: (v) => { const x = num(v, "D", 8), k = x ? Math.floor(Math.log2(x)) : 0; return { ...spread("Y", 3, k), V: !!x }; },
  HALF_ADDER: (v) => ({ S: v.A ^ v.B, CO: v.A & v.B }), FULL_ADDER: (v) => ({ S: v.A ^ v.B ^ v.CI, CO: v.A + v.B + v.CI > 1 }),
  ADD4: (v) => { const x = num(v, "A", 4) + num(v, "B", 4) + v.CI; return { ...spread("S", 4, x), CO: x > 15 }; },
  ADDSUB4: (v) => { const x = num(v, "A", 4) + (v.SUB ? (num(v, "B", 4) ^ 15) + 1 : num(v, "B", 4)); return { ...spread("S", 4, x), CO: x > 15 }; },
  COMP4: (v) => { const a = num(v, "A", 4), b = num(v, "B", 4); return { GT: a > b, EQ: a === b, LT: a < b }; },
  PARITY8: (v) => { const o = [..."01234567"].reduce((s, k) => s ^ v[`D${k}`], 0); return { EVEN: !o, ODD: o }; },
  ALU4: (v) => { const a = num(v, "A", 4), b = num(v, "B", 4), x = [a + b, a - b + 16, a & b, a | b, a ^ b, ~a & 15, a << 1, b][num(v, "S", 3)]; return { ...spread("F", 4, x), CO: x > 15, Z: !(x & 15) }; },
  ROM16X4: (v) => spread("Q", 4, num(v, "A", 4)),
  LEVEL_SHIFT: (v) => ({ Y: v.A }), DELAY: null
};
for (const [g, f] of [["AND", (x) => x.every(Boolean)], ["NAND", (x) => !x.every(Boolean)], ["OR", (x) => x.some(Boolean)], ["NOR", (x) => !x.some(Boolean)]]) for (const n of [2, 3, 4]) C[`${g}${n}`] = (v) => ({ Y: f([..."ABCD"].slice(0, n).map((k) => v[k])) });
const quad = (f) => (v) => Object.fromEntries([1, 2, 3, 4].map((k) => [`Y${k}`, f(v[`A${k}`], v[`B${k}`])])), hex = (v) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((k) => [`Y${k}`, !v[`A${k}`]]));
Object.assign(C, { "74HC00": quad((a, b) => !(a && b)), "74HC02": quad((a, b) => !(a || b)), "74HC04": hex, "74HC08": quad((a, b) => a && b), "74HC14": hex, "74HC32": quad((a, b) => a || b), "74HC86": quad((a, b) => a ^ b),
  "74HC138": (v) => { const k = v.A + 2 * v.B + 4 * v.C, on = v.G1 && !v.G2AN && !v.G2BN; return Object.fromEntries([...Array(8).keys()].map((i) => [`Y${i}N`, !(on && i === k)])); } });

const pair = (s) => ({ Q: s.q, QN: !s.q }), rs = (v, s) => { if (v.CLRN === 0) s.n = 0; };
const pc = (rise) => ({ clk: "CLK", rise, late: (v, s) => { if (!v.CLRN) s.q = 0; else if (!v.PREN) s.q = 1; }, out: (v, s) => ({ Q: s.q || !v.PREN, QN: !s.q || !v.CLRN }) });
const cnt = (max, bits) => ({ clk: "CLK", rise: (v, s) => { if (v.EN) s.n = s.n >= max ? 0 : s.n + 1; }, late: rs, out: (v, s) => ({ ...spread("Q", bits, s.n), TC: s.n === max && v.EN }) });
const reg = (n) => ({ clk: "CLK", rise: (v, s) => { if (v.EN) s.n = num(v, "D", n); }, late: rs, out: (v, s) => spread("Q", n, s.n) });
const S = {
  SR_NOR: { late: (v, s) => { if (v.R) s.q = 0; else if (v.S) s.q = 1; }, out: (v, s) => ({ Q: s.q && !v.R, QN: !s.q && !v.S }) },
  SR_NAND: { late: (v, s) => { if (!v.RN) s.q = 0; else if (!v.SN) s.q = 1; }, out: (v, s) => ({ Q: s.q || !v.SN, QN: !s.q || !v.RN }) },
  SR_EN: { late: (v, s) => { if (v.EN && v.R) s.q = 0; else if (v.EN && v.S) s.q = 1; }, out: (v, s) => ({ Q: s.q && !(v.R && v.EN), QN: !s.q && !(v.S && v.EN) }) },
  D_LATCH: { late: (v, s) => { if (v.EN) s.q = v.D; }, out: (v, s) => pair(s) },
  DFF: { clk: "CLK", rise: (v, s) => { s.q = v.D; }, out: (v, s) => pair(s) }, DFF_NEG: { clk: "CLKN", neg: true, rise: (v, s) => { s.q = v.D; }, out: (v, s) => pair(s) },
  DFF_EN: { clk: "CLK", rise: (v, s) => { if (v.EN) s.q = v.D; }, out: (v, s) => pair(s) }, TFF: { clk: "CLK", rise: (v, s) => { s.q ^= v.T; }, out: (v, s) => pair(s) },
  DFF_PC: pc((v, s) => { s.q = v.D; }), JKFF: pc((v, s) => { s.q = s.q ? +!v.K : v.J; }),
  CNT4: cnt(15, 4), CNT8: cnt(255, 8), CNT_BCD: cnt(9, 4), REG4: reg(4), REG8: reg(8),
  CNT4_UD: { clk: "CLK", rise: (v, s) => { if (v.EN) s.n = (s.n + (v.UP ? 1 : 15)) & 15; }, late: rs, out: (v, s) => ({ ...spread("Q", 4, s.n), TC: v.EN && s.n === (v.UP ? 15 : 0) }) },
  CNT4_RIPPLE: { clk: "CLKN", neg: true, rise: (v, s) => { s.n = (s.n + 1) & 15; }, late: rs, out: (v, s) => spread("Q", 4, s.n) },
  RING4: { clk: "CLK", rise: (v, s) => { s.n = (s.n + 1) % 4; }, late: rs, out: (v, s) => onehot("Q", 4, s.n) },
  JOHNSON10: { clk: "CLK", rise: (v, s) => { s.n = (s.n + 1) % 10; }, late: rs, out: (v, s) => ({ ...onehot("Q", 10, s.n), CO: s.n < 5 }) },
  SHIFT_SIPO8: { clk: "CLK", rise: (v, s) => { s.n = ((s.n << 1) | v.DS) & 255; }, late: rs, out: (v, s) => spread("Q", 8, s.n) },
  SHIFT_PISO8: { clk: "CLK", rise: (v, s) => { s.n = v.LD ? num(v, "D", 8) : ((s.n << 1) | v.DS) & 255; }, out: (v, s) => ({ Q: s.n > 127 }) },
  SHIFT_UNI4: { clk: "CLK", rise: (v, s) => { s.n = [s.n, ((s.n << 1) | v.SR) & 15, (s.n >> 1) | (v.SL << 3), num(v, "D", 4)][num(v, "S", 2)]; }, late: rs, out: (v, s) => spread("Q", 4, s.n) },
  RAM16X4: { clk: "CLK", rise: (v, s) => { if (v.WE) s[num(v, "A", 4)] = num(v, "D", 4); }, out: (v, s) => spread("Q", 4, s[num(v, "A", 4)] || 0) },
  "74HC161": { clk: "CLK", rise: (v, s) => { s.n = !v.LOADN ? v.A + 2 * v.B + 4 * v.C + 8 * v.D : v.ENP && v.ENT ? (s.n + 1) & 15 : s.n; }, late: rs, out: (v, s) => ({ QA: s.n & 1, QB: s.n & 2, QC: s.n & 4, QD: s.n & 8, RCO: s.n === 15 && v.ENT }) },
  CD4017: { clk: "CLK", gate: (v) => v.CLK && !v.INH, rise: (v, s) => { s.n = (s.n + 1) % 10; }, late: (v, s) => { if (v.RST) s.n = 0; }, out: (v, s) => ({ ...onehot("Q", 10, s.n), CO: s.n < 5 }) }
};
// Clears e presets ficam ativos só de vez em quando, para o estado andar
const RARE = { CLRN: 1, PREN: 1, RST: 0, INH: 0, CLR1N: 1, CLR2N: 1, PRE1N: 1, PRE2N: 1, SRCLRN: 1, EN: null };
const same = (name, got, want, i, v) => { for (const [k, w] of Object.entries(want)) assert.equal(hi(got[k]), w ? 1 : 0, `${name}: ${k} no passo ${i} (${got[k]}) com ${JSON.stringify(v)}`); };

const inputsOf = (name) => { const m = find(name); return nodesOf(m).filter((n, i) => m.ports[i].role === "input" && n !== "VCC" && n !== "GND"); };
async function combinational(name) {
  const ins = inputsOf(name), total = 2 ** ins.length;
  const vec = total <= 64 ? [...Array(total).keys()].map((x) => Object.fromEntries(ins.map((n, i) => [n, (x >> i) & 1]))) : [...Array(70).keys()].map((k) => Object.fromEntries(ins.map((n) => [n, k ? rnd() : 0])));
  const got = await play(name, vec);
  vec.forEach((v, i) => same(name, got[i], C[name](v), i, v));
}
async function sequential(name) {
  const ref = S[name], ins = inputsOf(name), steps = name === "RAM16X4" ? 160 : 90, vec = [];
  let prev = null;
  for (let i = 0; i < steps; i++) {
    const v = {};
    for (const n of ins) v[n] = n === ref.clk ? (ref.neg ? 1 - (i % 2) : i % 2) : i % 2 && ref.clk ? prev[n] : RARE[n] === 0 || RARE[n] === 1 ? (i > 2 && i % 26 < 24 ? RARE[n] : 1 - RARE[n]) : n === "EN" && ref.clk ? +(i % 10 < 8) : rnd();
    vec.push(prev = v);
  }
  if (name === "CD4017") vec.forEach((v, i) => { v.INH = +(i % 30 > 25); v.RST = +(i < 2 || i === 60 || i === 61); });
  const got = await play(name, vec), s = { q: 0, n: 0 }, on = ref.gate || ((v) => (ref.neg ? !v[ref.clk] : v[ref.clk]));
  vec.forEach((v, i) => {
    if (ref.clk && i && on(v) && !on(vec[i - 1])) ref.rise(v, s);
    ref.late?.(v, s);
    same(name, got[i], ref.out(v, s), i, v);
  });
}

/* Os que não são tabela-verdade */
const wave = (name, src, tran, x, params = "") => run([`t ${name}`, find(name).code, ...src, `X1 ${x} ${name} ${params}`, `.tran ${tran}`, ".end"].join("\n"));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, esperado ${b}`);
const edges = (at, node, t1, n = 4000) => { const e = []; let p = hi(at(node, 0)); for (let i = 1; i <= n; i++) { const t = (t1 * i) / n, q = hi(at(node, t)); if (q !== p) e.push([t, q]); p = q; } return e; };
const X = {
  async CLOCK() { const e = edges(await wave("CLOCK", ["R1 y 0 10k"], "1u 1m", "y", "FREQ=10k DUTY=25"), "y", 1e-3).filter((x) => x[1]); assert.equal(e.length, 10); near(e[1][0] - e[0][0], 1e-4, 1e-6, "período"); },
  async NE555() {
    // Astável: f = 1,44 / ((R1 + 2 R2) C)
    const e = edges(await wave("NE555", ["V1 vcc 0 5", "R1 vcc d 1k", "R2 d c 10k", "C1 c 0 10n", "C2 ct 0 10n", "R3 q 0 10k"], "1u 2m", "c c vcc ct q d vcc 0"), "q", 2e-3).filter((x) => x[1]);
    near(1 / (e.at(-1)[0] - e.at(-2)[0]), 6857, 200, "frequência");
  },
  async MONO() { const at = await wave("MONO", ["V1 t 0 PULSE(0 5 100u 10n 10n 1u 1m)", "R1 q 0 10k", "R2 n 0 10k"], "1u 2m", "t q n", "TW=300u"), e = edges(at, "q", 2e-3); assert.equal(e.length, 4); near(e[1][0] - e[0][0], 3e-4, 2e-6, "largura"); assert.equal(hi(at("n", 2e-4)), 0); },
  async POR() { const e = edges(await wave("POR", ["R1 r 0 10k"], "1u 3m", "r"), "r", 3e-3); assert.equal(e.length, 1); near(e[0][0], 1e-3, 2e-6, "tempo"); },
  async DELAY() { const e = edges(await wave("DELAY", ["V1 a 0 PULSE(0 5 5u 10n 10n 1u 10u)", "R1 y 0 10k"], "50n 20u", "a y", "TD=3u"), "y", 2e-5); near(e[0][0], 8e-6, 5e-8, "subida"); near(e[1][0], 9e-6, 5e-8, "descida"); },
  async LOGIC1() { near((await wave("LOGIC1", ["R1 y 0 10k"], "1u 10u", "y"))("y", 5e-6), 5, 0.05, "nível"); },
  async LOGIC0() { near((await wave("LOGIC0", ["R1 y 0 10k"], "1u 10u", "y"))("y", 5e-6), 0, 0.05, "nível"); },
  async COMPARADOR() { const at = await wave("COMPARADOR", ["V1 a 0 SIN(2.5 2 1k)", "V2 b 0 2.5", "R1 y 0 10k"], "2u 2m", "a b y"); assert.equal(hi(at("y", 2.5e-4)), 1); assert.equal(hi(at("y", 7.5e-4)), 0); },
  async SAMPLE_HOLD() { const at = await wave("SAMPLE_HOLD", ["V1 a 0 SIN(2.5 2 1k)", "V2 s 0 PULSE(5 0 250u 10n 10n 500u 1m)", "R1 y 0 10k"], "1u 1m", "a s y"); near(at("y", 7e-4), 4.5, 0.05, "retido"); near(at("y", 9e-4), 2.5 + 2 * Math.sin(2 * Math.PI * 0.9), 0.05, "acompanhando"); },
  async DISPLAY7() { const at = await wave("DISPLAY7", ["V1 v 0 5", "R1 v a 330"], "1u 10u", "a b c d e f g p 0"); near(at("a", 5e-6), 1.9, 0.3, "queda no LED"); }
};
for (const n of [4, 8]) {
  X[`ADC${n}`] = async () => {
    const outs = [...Array(n).keys()], at = await wave(`ADC${n}`, ["V1 a 0 PWL(0 0 1m 5)", "V2 c 0 PULSE(0 5 10u 10n 10n 10u 20u)", ...outs.map((k) => `R${k} d${k} 0 10k`)], "1u 1m", `a c ${outs.map((k) => `d${k}`).join(" ")}`);
    for (let k = 1; k < 48; k += 3) { const t = 1e-5 + k * 2e-5, x = outs.reduce((s, b) => s + hi(at(`d${b}`, t + 5e-6)) * 2 ** b, 0); near(x, Math.floor((t / 1e-3) * 2 ** n), 1, `código em ${t}`); }
  };
  X[`DAC${n}`] = async () => { const vec = [...Array(20).keys()].map((k) => spread("D", n, (k * 37) % 2 ** n)), got = await play(`DAC${n}`, vec); vec.forEach((v, i) => near(got[i].OUT, (5 * num(v, "D", n)) / 2 ** n, 0.01, `saída ${i}`)); };
}
X["74HC74"] = async () => {
  const vec = [...Array(60).keys()].map((i) => ({ CLK1: i % 2, D1: (i >> 2) & 1, CLR1N: +(i > 2), PRE1N: +(i % 20 !== 13), CLK2: (i >> 1) & 1, D2: (i >> 3) & 1, CLR2N: +(i > 1 && i !== 40), PRE2N: 1 })), got = await play("74HC74", vec), s = [0, 0];
  vec.forEach((v, i) => [1, 2].forEach((k) => { if (i && v[`CLK${k}`] && !vec[i - 1][`CLK${k}`]) s[k - 1] = vec[i - 1][`D${k}`]; if (!v[`CLR${k}N`]) s[k - 1] = 0; else if (!v[`PRE${k}N`]) s[k - 1] = 1; same("74HC74", got[i], { [`Q${k}`]: s[k - 1], [`Q${k}N`]: !s[k - 1] }, i, v); }));
};
X["74HC595"] = async () => {
  const byte = 0xb2, vec = [{ SRCLRN: 0, OEN: 0 }];
  for (let k = 7; k >= 0; k--) for (const c of [0, 1]) vec.push({ SRCLRN: 1, OEN: 0, SER: (byte >> k) & 1, SRCLK: c });
  vec.push({ SRCLRN: 1, OEN: 0 }, { SRCLRN: 1, OEN: 0, RCLK: 1 }, { SRCLRN: 0, OEN: 0 }, { SRCLRN: 1, OEN: 1 });
  const got = await play("74HC595", vec), q = (i) => [..."ABCDEFGH"].reduce((s, x, k) => s + hi(got[i][`Q${x}`]) * 2 ** k, 0);
  assert.equal(q(17), 0); assert.equal(hi(got[17].QHS), 1); assert.equal(q(18), byte); assert.equal(q(19), byte); assert.equal(q(20), 0);
};

const only = process.env.GRUPO;
test("Lista: 92 modelos, com pinos na grade e iguais aos do código", () => {
  assert.equal(MODELS.length, 92);
  assert.equal(new Set(MODELS.map((m) => m.name.toLowerCase())).size, 92);
  for (const m of MODELS) {
    assert.ok(GROUPS.some((g) => g.id === m.group), m.name);
    assert.equal(nodesOf(m).length, m.ports.length, m.name);
    assert.equal(new Set(nodesOf(m).map((n) => n.toLowerCase())).size, m.ports.length, `nós repetidos em ${m.name}`);
    assert.equal(new Set(m.ports.map((p) => `${p.x},${p.y}`)).size, m.ports.length, `pinos no mesmo ponto em ${m.name}`);
    for (const p of m.ports) assert.ok(p.x % 20 === 0 && p.y % 20 === 0, `${m.name}.${p.name} fora da grade`);
  }
});
for (const m of MODELS.filter((x) => !only || only.split(",").includes(x.group))) {
  test(m.name, async () => {
    const f = X[m.name] || (C[m.name] ? () => combinational(m.name) : S[m.name] ? () => sequential(m.name) : null);
    assert.ok(f, "sem referência");
    await f();
  });
}
if (!only || only.includes("portas")) test("Portas ligadas em anel: latch NAND e oscilador", async () => {
  const lib = find("NAND2").code + find("NOT").code;
  let at = await run(["t latch", lib, "V1 s 0 PWL(0 5 1u 5 1.01u 0 2u 0 2.01u 5)", "V2 r 0 PWL(0 5 4u 5 4.01u 0 5u 0 5.01u 5)", "X1 s qn q NAND2", "X2 r q qn NAND2", ".tran 50n 8u", ".end"].join("\n"));
  assert.equal(hi(at("q", 3.5e-6)), 1); assert.equal(hi(at("q", 7e-6)), 0); assert.equal(hi(at("qn", 7e-6)), 1);
  at = await run(["t anel", lib, "V1 en 0 PULSE(0 5 100n 1n 1n 1 2)", "X0 en c a NAND2", "X1 a b NOT", "X2 b c NOT", ".tran 1n 1u", ".end"].join("\n"));
  assert.ok(edges(at, "a", 1e-6).length > 8, "não oscilou");
});
