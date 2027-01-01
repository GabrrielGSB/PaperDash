// As medidas do rodapé do gráfico só são refeitas quando muda algo de que dependem: passar o mouse não refaz
// a conta sobre a curva inteira, e o texto acompanha a janela, os cursores, a curva escolhida e o tempo real.
//   node tests/spice/medidas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

/* ---- uma página mínima: cada elemento guarda o que recebeu ---- */
class No {
  constructor() { this.style = {}; this.dataset = {}; this.ouve = {}; this.achados = new Map(); this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; this.textContent = ""; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } removeEventListener() {}
  disparar(type, mais) { const e = { type, target: this, button: 0, pointerId: 1, clientX: 0, clientY: 0, preventDefault() {}, stopPropagation() {}, ...mais }; for (const f of this.ouve[type] || []) f(e); }
  querySelector(q) { if (!this.achados.has(q)) this.achados.set(q, new No()); return this.achados.get(q); } querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0 }; } get clientWidth() { return 1200; } get clientHeight() { return 700; }
  get offsetLeft() { return 0; } get offsetWidth() { return 40; } get isConnected() { return true; } contains() { return true; } closest() { return null; }
  append() {} setAttribute() {} setPointerCapture() {} getContext() { return (this.pincel ||= new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => ((o[k] = v), true) })); }
}
let acoes = null; // o que o menu do botão direito ofereceu por último
Object.assign(globalThis, {
  window: globalThis, devicePixelRatio: 1, escapeHtml: String,
  document: { documentElement: new No(), createElement: () => new No(), addEventListener() {}, removeEventListener() {} },
  MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
  SpiceRadial: {
    colorHex: () => null, colorAction: () => ["color"],
    open: (_id, _x, _y, itens) => { acoes = typeof itens === "function" ? itens({ menu: null, close() {}, show() {} }) : itens; }
  }
});
const require = createRequire(import.meta.url), pasta = "../../js/modulos/spice/";
require(`${pasta}spice-utils.js`);
require(`${pasta}resultados/spice-waveforms.js`);
const { SpiceUtils: U, SpiceWaveforms } = globalThis;

const calcular = U.computeSignalStats;
let contas = 0;
U.computeSignalStats = (...a) => { contas++; return calcular(...a); };

/* ---- um resultado com duas curvas, de unidades diferentes ---- */
const N = 2000, FIM = 0.01;
const tempo = Float64Array.from({ length: N }, (_, i) => (i / (N - 1)) * FIM);
const seno = tempo.map((t) => 5 * Math.sin(t * 2 * Math.PI * 500)), corrente = tempo.map((t, i) => 0.002 + 0.001 * Math.sin(t * 2 * Math.PI * 1300) + i * 1e-7);
const plot = { kind: "tran", xUnit: "s", xData: tempo, traces: { "v(a)": { data: seno }, "i(v1)": { data: corrente } } };
const PONTAS = [["v(a)", "V(A)", "V"], ["i(v1)", "I(V1)", "A"]].map(([key, label, unit]) => ({ key, label, unit, needs: {}, compute: (p) => ({ re: p.traces[key].data }) }));

function montar() {
  const caixa = new No(), grafico = SpiceWaveforms.mount(caixa, {});
  grafico.setResult({ plots: [plot] });
  for (const p of PONTAS) grafico.toggleProbe({ ...p });
  const tela = caixa.querySelector('canvas[data-layer="overlay"]');
  const menu = (chip) => caixa.querySelector(".spice-wf-wrap").disparar("contextmenu", { clientX: -500, clientY: -500, target: { closest: (q) => (q === ".spice-wf-chip" && chip != null ? { dataset: { idx: chip } } : null) } });
  return {
    grafico, tela,
    texto: () => caixa.querySelector('[data-role="metrics-info"]').textContent,
    mover: (x, y = 300) => tela.disparar("pointermove", { clientX: x, clientY: y }),
    // Botão direito no indicador de uma curva (chip) ou no fundo do gráfico, e a ação escolhida
    escolher(nome, chip) { menu(chip); acoes.find((a) => a[0] === nome)[3](); },
    selecionar: (chip) => menu(chip)
  };
}

// O texto que a conta inteira dá para uma curva e uma janela, como o gráfico o escreve
const f = (v, unidade) => U.formatSI(v, unidade, 3);
function esperado(rotulo, unidade, x, y, a = x[0], b = x[x.length - 1]) {
  const s = calcular(x, y, a, b);
  return `${rotulo}: RMS=${f(s.rms, unidade)} · Méd=${f(s.mean, unidade)} · Vpp=${f(s.pkPk, unidade)}${s.crossingFreq ? ` · f≈${f(s.crossingFreq, "Hz")}` : ""}`;
}
// A posição na tela, e o instante, de uma fração da largura do gráfico
const PX = (fracao) => 62 + fracao * (1200 - 62 - 56), T = (fracao) => fracao * FIM;

test("passar o mouse não refaz as medidas", () => {
  const g = montar(), antes = g.texto();
  assert.equal(antes, esperado("V(A)", "V", tempo, seno));
  contas = 0;
  for (let i = 0; i < 20; i++) g.mover(100 + i * 40);
  g.tela.disparar("pointerleave");
  assert.equal(contas, 0);
  assert.equal(g.texto(), antes);

  // Com os cursores, e puxando a caixa de zoom, também não
  g.escolher("cursors");
  g.mover(600);
  g.tela.disparar("pointerdown", { clientX: 600, clientY: 100 });
  contas = 0;
  for (let i = 0; i < 10; i++) g.mover(600 + i * 10, 100 + i);
  assert.equal(contas, 0);
});

test("a janela, os cursores e o espectro mudam o texto", () => {
  const g = montar(), inteiro = g.texto();
  g.escolher("cursors");
  assert.equal(g.texto(), esperado("V(A)", "V", tempo, seno, T(0.25), T(0.75)));

  contas = 0;
  g.tela.disparar("pointerdown", { clientX: PX(0.25), clientY: 300 });
  g.mover(PX(0.1));
  g.tela.disparar("pointerup");
  assert.equal(contas, 1);
  assert.equal(g.texto(), esperado("V(A)", "V", tempo, seno, T(0.1), T(0.75)));
  g.tela.disparar("pointerdown", { clientX: PX(0.75), clientY: 300 });
  g.mover(PX(0.12));
  g.tela.disparar("pointerup");
  assert.equal(g.texto(), esperado("V(A)", "V", tempo, seno, T(0.1), T(0.12)));

  g.escolher("cursors");
  assert.equal(g.texto(), inteiro);
  g.tela.disparar("wheel", { clientX: PX(0), clientY: 300, deltaY: -1 });
  assert.equal(g.texto(), esperado("V(A)", "V", tempo, seno, 0, FIM / 1.18));
  g.grafico.autoFit();
  assert.equal(g.texto(), inteiro);

  g.escolher("fft");
  assert.match(g.texto(), /^FFT · f0=/);
  g.escolher("fft");
  assert.equal(g.texto(), inteiro);
});

test("escolher, ocultar, apagar e mudar o eixo trocam a curva das medidas", () => {
  const g = montar(), tensao = esperado("V(A)", "V", tempo, seno), amperes = esperado("I(V1)", "A", tempo, corrente);
  assert.equal(g.texto(), tensao);
  g.selecionar(1);
  assert.equal(g.texto(), amperes);
  g.selecionar(0);
  assert.equal(g.texto(), tensao);
  g.escolher("hide", 0); // a tensão some: sobra a corrente, no eixo da direita
  assert.equal(g.texto(), amperes);
  g.escolher("hide", 0);
  assert.equal(g.texto(), tensao);
  g.escolher("axis", 0); // as duas à direita: vale a primeira
  g.selecionar(9);
  assert.equal(g.texto(), tensao);
  g.escolher("delete", 0);
  assert.equal(g.texto(), amperes);
  g.grafico.toggleProbe({ ...PONTAS[1] }); // sem curva, sem texto
  assert.equal(g.texto(), "");
});

test("no tempo real, os mesmos vetores com conteúdo novo refazem as medidas", () => {
  const g = montar(), x = Float64Array.from(tempo), y = Float64Array.from(seno);
  const vivo = { id: "live", kind: "tran", xUnit: "s", xData: x, traces: { "v(a)": { data: y }, "i(v1)": { data: corrente } } };
  g.grafico.setLive(vivo, { span: FIM, running: true });
  assert.equal(g.texto(), esperado("V(A)", "V", x, y));
  for (let i = 0; i < y.length; i++) y[i] *= 2; // a fita corta e compacta no lugar
  g.grafico.setLive(vivo, { span: FIM, running: true });
  assert.equal(g.texto(), esperado("V(A)", "V", x, y));
  contas = 0;
  g.mover(300);
  g.mover(700);
  assert.equal(contas, 0);
});
