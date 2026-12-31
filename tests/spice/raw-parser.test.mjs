import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const P = require("../../js/modulos/spice/motor/spice-raw-parser.js");

const enc = new TextEncoder();
const cat = (...parts) => {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const o = new Uint8Array(n);
  let k = 0;
  for (const p of parts) { o.set(p, k); k += p.length; }
  return o;
};
const f64 = (arr) => {
  const b = new ArrayBuffer(arr.length * 8);
  const dv = new DataView(b);
  arr.forEach((v, i) => dv.setFloat64(i * 8, v, true));
  return new Uint8Array(b);
};
const hdr = (plotname, flags, vars, M, mode) => enc.encode(
  `Title: teste\nDate: hoje\nPlotname: ${plotname}\nFlags: ${flags}\nNo. Variables: ${vars.length}\nNo. Points: ${M}\nVariables:\n` +
  vars.map((v, i) => `\t${i}\t${v[0]}\t${v[1]}\n`).join("") + mode + "\n"
);
const buf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length);

const tran = cat(
  hdr("Transient Analysis", "real", [["time", "time"], ["V(out)", "voltage"], ["v1#branch", "current"]], 3, "Binary:"),
  f64([0, 1, 10, 1e-3, 2, 20, 2e-3, 3, 30])
);

test("parseNgspiceRaw lê .tran binário real e cria alias i(v1)", () => {
  const p = P.parseNgspiceRaw(buf(tran)).plots[0];
  assert.equal(p.kind, "tran");
  assert.equal(p.numPoints, 3);
  assert.equal(p.xData[2], 2e-3);
  assert.ok(p.byName["v(out)"]);
  assert.equal(p.byName["v(out)"].data[1], 2);
  assert.equal(p.byName["i(v1)"].data[2], 30);
});

test("parseNgspiceRaw lê .ac binário complexo", () => {
  const ac = cat(
    hdr("AC Analysis", "complex", [["frequency", "frequency"], ["v(out)", "voltage"]], 2, "Binary:"),
    f64([10, 0, 0.9, -0.1, 100, 0, 0.5, -0.5])
  );
  const p = P.parseNgspiceRaw(buf(ac)).plots[0];
  assert.equal(p.kind, "ac");
  assert.equal(p.complex, true);
  assert.equal(p.xData[1], 100);
  assert.equal(p.traces[0].data[1], 0.5);
  assert.equal(p.traces[0].imag[1], -0.5);
});

test("parseNgspiceRaw lê múltiplos plots concatenados (.op + .tran)", () => {
  const two = cat(
    hdr("Operating Point", "real", [["v(in)", "voltage"], ["v(out)", "voltage"]], 1, "Binary:"),
    f64([5, 2.5]),
    tran
  );
  const r = P.parseNgspiceRaw(buf(two));
  assert.equal(r.plots.length, 2);
  assert.equal(r.plots[0].kind, "op");
  assert.equal(r.plots[0].xData, null);
  assert.equal(r.plots[0].byName["v(out)"].data[0], 2.5);
  assert.equal(r.plots[1].kind, "tran");
});

test("parseNgspiceRaw lê fallback ASCII (Values:)", () => {
  const asc = cat(
    hdr("DC transfer characteristic", "real", [["v-sweep", "voltage"], ["v(out)", "voltage"]], 2, "Values:"),
    enc.encode("0\t0.0\n\t0.0\n1\t1.0\n\t0.5\n")
  );
  const p = P.parseNgspiceRaw(buf(asc)).plots[0];
  assert.equal(p.kind, "dc");
  assert.equal(p.numPoints, 2);
  assert.equal(p.traces[0].data[1], 0.5);
});

test("parseNgspiceRaw trunca por maxPoints, detecta corte e rejeita corrompido", () => {
  const t1 = P.parseNgspiceRaw(buf(tran), { maxPoints: 2 }).plots[0];
  assert.equal(t1.truncated, true);
  assert.equal(t1.numPoints, 2);

  const cut = tran.slice(0, tran.length - 8);
  const t2 = P.parseNgspiceRaw(buf(cut)).plots[0];
  assert.equal(t2.incomplete, true);
  assert.equal(t2.numPoints, 2);

  assert.throws(() => P.parseNgspiceRaw(buf(enc.encode(
    "Title: x\nPlotname: Transient\nFlags: real\nNo. Variables: 999999999\nNo. Points: 5\nVariables:\n"
  ))));
  assert.throws(() => P.parseNgspiceRaw(new ArrayBuffer(0)));
  assert.ok(P.collectTransferables(P.parseNgspiceRaw(buf(tran))).length > 0);
});

test("desentrelaçamento por stride devolve cada valor na curva e no ponto certos", () => {
  // Muitas curvas e pontos, com valores que denunciam troca de curva ou de ponto
  const vars = [["time", "time"], ...Array.from({ length: 25 }, (_, i) => [`v(n${i})`, "voltage"])];
  const M = 2000, flat = [];
  for (let p = 0; p < M; p++) for (let v = 0; v < vars.length; v++) flat.push(p * 100 + v);
  const raw = cat(hdr("Transient Analysis", "real", vars, M, "Binary:"), f64(flat));
  const plot = P.parseNgspiceRaw(buf(raw)).plots[0];
  assert.equal(plot.numPoints, M);
  for (const [p, v] of [[0, 0], [1, 25], [999, 7], [M - 1, 25], [M - 1, 1]]) {
    const got = v === 0 ? plot.xData[p] : plot.traces[v - 1].data[p];
    assert.equal(got, p * 100 + v, `ponto ${p}, variável ${v}`);
  }
  // Truncado pelo teto: guarda só os primeiros pontos, sem embaralhar
  const cut = P.parseNgspiceRaw(buf(raw), { maxPoints: 10 }).plots[0];
  assert.equal(cut.numPoints, 10);
  assert.equal(cut.truncated, true);
  assert.equal(cut.traces[24].data[9], 925);
});

test("complexo por stride separa real e imaginário de cada curva", () => {
  const vars = [["frequency", "frequency"], ["v(a)", "voltage"], ["v(b)", "voltage"]];
  const M = 500, flat = [];
  for (let p = 0; p < M; p++) flat.push(p, 0, p + 0.1, -(p + 0.2), p + 0.3, -(p + 0.4));
  const raw = cat(hdr("AC Analysis", "complex", vars, M, "Binary:"), f64(flat));
  const plot = P.parseNgspiceRaw(buf(raw)).plots[0];
  assert.equal(plot.xData[M - 1], M - 1);
  assert.equal(plot.traces[0].data[123], 123.1);
  assert.equal(plot.traces[0].imag[123], -123.2);
  assert.equal(plot.traces[1].data[M - 1], M - 1 + 0.3);
  assert.equal(plot.traces[1].imag[M - 1], -(M - 1 + 0.4));
});
