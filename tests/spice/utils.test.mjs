import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const U = require("../../js/modulos/spice/spice-utils.js");

const approx = (got, exp, tol, msg) => {
  assert.ok(Math.abs(got - exp) <= tol, `${msg || ""}: obtido ${got}, esperado ${exp} (±${tol})`);
};

test("parseSpiceNumber suporta sufixos SPICE e unidades", () => {
  approx(U.parseSpiceNumber("10uF"), 1e-5, 1e-18, "10uF");
  approx(U.parseSpiceNumber("4.7kOhm"), 4700, 1e-9, "4.7kOhm");
  approx(U.parseSpiceNumber("1MegHz"), 1e6, 1e-6, "1MegHz");
  approx(U.parseSpiceNumber("1M"), 1e-3, 1e-15, "1M = 1e-3");
  approx(U.parseSpiceNumber("1mil"), 25.4e-6, 1e-15, "1mil");
  approx(U.parseSpiceNumber("1e3"), 1000, 1e-9, "1e3");
  approx(U.parseSpiceNumber("2.2n"), 2.2e-9, 1e-20, "2.2n");
  approx(U.parseSpiceNumber("100p"), 1e-10, 1e-22, "100p");
  approx(U.parseSpiceNumber("5f"), 5e-15, 1e-26, "5f");
  assert.ok(Number.isNaN(U.parseSpiceNumber("abc")));
});

test("detectAmbiguousUnit detecta 1M em resistor e frequência", () => {
  const warnRes = U.detectAmbiguousUnit("1M", "resistor");
  assert.ok(warnRes && warnRes.code === "RES_MILLI");
  assert.equal(U.detectAmbiguousUnit("1MEG", "resistor"), null);
  const warnFreq = U.detectAmbiguousUnit("10m", "frequency");
  assert.ok(warnFreq && warnFreq.code === "FREQ_MILLI");
});

test("formatSI formata valores com prefixos SI", () => {
  assert.equal(U.formatSI(0.00316, "V"), "3.16 mV");
  assert.equal(U.formatSI(15915, "Hz"), "15.9 kHz");
  assert.equal(U.formatSI(999.96, "V"), "1 kV");
  assert.equal(U.formatSI(0, "V"), "0 V");
});

test("unwrapPhaseDeg remove saltos de ±360°", () => {
  const out = U.unwrapPhaseDeg([170, -170, -150]);
  approx(out[0], 170, 1e-9);
  approx(out[1], 190, 1e-9);
  approx(out[2], 210, 1e-9);
});

test("compileTraceExpr / evalTraceExpr avalia expressões com segurança e complexos", () => {
  const ev = (expr, refs) => U.evalTraceExpr(U.compileTraceExpr(expr), n => refs[n] || null).re;
  assert.equal(ev("2+3*4", {})[0], 14);
  assert.equal(ev("-2^2", {})[0], -4);
  assert.equal(ev("2^3^2", {})[0], 512);
  assert.equal(ev("(1+2)*3", {})[0], 9);
  assert.equal(ev("v(a,b)-1", { "v(a)": [5], "v(b)": [2] })[0], 2);
  assert.equal(ev("abs(-3)*1k", {})[0], 3000);
  approx(ev("db(v(x))", { "v(x)": [10] })[0], 20, 1e-9);

  const mag = U.evalTraceExpr(U.compileTraceExpr("mag(v(o))"), () => ({ re: [3], im: [4] })).re[0];
  approx(mag, 5, 1e-12);

  assert.throws(() => U.compileTraceExpr("2+*3"));
});

test("computeSignalStats integra corretamente com passo variável", () => {
  const x = [], y = [];
  let tt = 0;
  while (tt <= 5e-3) {
    x.push(tt);
    y.push(1 + 2 * Math.sin(2 * Math.PI * 1000 * tt));
    tt += (x.length % 2 ? 7e-6 : 13e-6);
  }
  const s = U.computeSignalStats(x, y, 0, 4e-3);
  approx(s.mean, 1, 0.01, "média");
  approx(s.rms, Math.sqrt(1 + 2), 0.01, "RMS");
  approx(s.pkPk, 4, 0.01, "pkPk");
  approx(s.crossingFreq, 1000, 5, "frequência");
});

test("computeFFT detecta fundamental e THD", () => {
  const xs = [], ys = [];
  for (let i = 0; i < 20000; i++) {
    const q = i * 1e-6;
    xs.push(q);
    ys.push(Math.sin(2 * Math.PI * 1000 * q) + 0.1 * Math.sin(2 * Math.PI * 3000 * q));
  }
  const f = U.computeFFT(xs, ys, 0, 0.016, 4096);
  approx(f.fundamental.freq, 1000, 40, "fundamental Hz");
  approx(f.fundamental.amplitude, 1, 0.1, "amplitude");
  approx(f.thdPercent, 10, 1.5, "THD %");
});
