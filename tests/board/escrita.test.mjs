// A escrita na Lousa: a ponta vai até a caneta, a previsão não deixa rastro nem entra no traço, e isso vale para todas as canetas.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa, elemento } from "./carga.mjs";
import { paper, unlike } from "../componentes/papel.mjs";

const W = 300, H = 240;
const caminho = (i) => [150 + Math.sin(i / 9) * 100, 120 + Math.sin(i / 7) * 90];

// Uma folha que só anota o que foi pedido a ela
function caderno() {
  const notas = [], canvas = { width: W, height: H, style: {} };
  const ctx = new Proxy({}, { get: (_, nome) => (...args) => { notas.push([nome, ...args.map((a) => a?.passos || (a === canvas || typeof a === "object" ? "objeto" : a))]); return { setTransform() {} }; }, set: (_, nome, valor) => { notas.push([nome, typeof valor === "object" ? "objeto" : valor]); return true; } });
  return { notas, canvas, ctx };
}
class Caminho {
  constructor(outro) { this.passos = [...(outro?.passos || [])]; }
  moveTo(...a) { this.passos.push(["M", ...a]); } lineTo(...a) { this.passos.push(["L", ...a]); } quadraticCurveTo(...a) { this.passos.push(["Q", ...a]); }
}

function preparar(pen, folha) {
  const quadros = [], relogio = { agora: 0 };
  const { B } = abrirLousa({ pagina: {
    requestAnimationFrame: (fn) => quadros.push(fn), cancelAnimationFrame: (id) => { if (id) quadros[id - 1] = null; }, performance: { now: () => relogio.agora }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Path2D: Caminho, DOMMatrix: class { scale() { return this; } }, devicePixelRatio: 1
  } });
  B.board = { nodes: [], arrows: [], strokes: [], cadShapes: [], viewport: { panX: 0, panY: 0, zoom: 1 } };
  Object.assign(B, { activeTool: "draw", drawPen: pen, drawWidth: 3, inkCanvas: () => folha, chalkTile: () => ({ canvas: {} }), chalkGrain: () => ({ N: 256 }) });
  const base = caderno();
  B.inkBase = () => base;
  const evento = (x, y, previsto = []) => ({ pointerType: "pen", pointerId: 1, clientX: x, clientY: y, button: 0, buttons: 1, isPrimary: true, target: elemento(), stopPropagation() {}, preventDefault() {}, getPredictedEvents: () => previsto.map(([a, b]) => ({ clientX: a, clientY: b })) });
  const quadro = () => { relogio.agora += 16; for (const fn of quadros.splice(0)) fn?.(); };
  return { B, base, evento, quadro };
}

test("a caneta comum chega até a ponta, refaz só o fim do traço e não deixa sobra da previsão", () => {
  const folha = paper(W, H), { B, evento, quadro } = preparar("pen", folha), custo = [];
  B.onViewportPointerDown(evento(...caminho(0)));
  for (let i = 1; i <= 400; i++) {
    const antes = folha.ctx.strokes;
    B.onViewportPointerMove(evento(...caminho(i), i % 4 ? [caminho(i + 0.8), caminho(i + 1.6)] : []));
    quadro();
    custo.push(folha.ctx.strokes - antes);
    if (i === 60) { const [x, y] = caminho(i); assert.ok(folha.px.has(Math.floor(y) * W + Math.floor(x)), "antes, a linha parava no meio do último trecho"); }
  }
  const fim = custo.slice(-100).reduce((a, b) => a + b) / 100;
  assert.ok(fim < 60, `trechos por quadro no fim: ${fim}`);
  for (let i = 0; i < 6; i++) quadro(); // parada
  const it = B.interaction, inteiro = paper(W, H);
  assert.equal(it.guess.length, 0);
  B.flushLiveDraw({ ...it, ctx: inteiro.ctx, live: null });
  assert.equal(unlike(folha.px, inteiro.px), 0);
});

test("em todas as canetas, a previsão muda só a ponta e nunca entra no traço guardado", () => {
  const escrever = (pen, prever) => {
    const folha = caderno(), { B, base, evento, quadro } = preparar(pen, folha);
    B.genId = () => "t";
    const sorte = Math.random;
    Math.random = () => 0.5; // o giz sorteia o grão
    B.onViewportPointerDown(evento(...caminho(0)));
    Math.random = sorte;
    if (B.interaction.seed) B.interaction.seed = 7;
    let adiante = 0;
    for (let i = 1; i <= 120; i++) {
      folha.notas.length = 0;
      B.onViewportPointerMove(evento(...caminho(i), prever ? [caminho(i + 1.2)] : []));
      if (B.interaction.guess.length) adiante++;
      quadro();
    }
    for (let i = 0; i < 6; i++) { folha.notas.length = 0; B.queueLiveDraw(B.interaction); quadro(); }
    const ultimo = JSON.stringify(folha.notas), firme = JSON.stringify(base.notas);
    B.onViewportPointerUp(evento(...caminho(120)));
    return { ultimo, firme, adiante, traco: JSON.stringify(B.board.strokes) };
  };
  for (const pen of ["pencil", "marker", "brush", "nib", "chalk", "neon", "dashed", "dotted"]) {
    const com = escrever(pen, true), sem = escrever(pen, false);
    assert.ok(com.adiante > 50 && !sem.adiante, pen);
    assert.ok(com.ultimo.length > 100, pen);
    assert.equal(com.traco, sem.traco, `${pen}: o traço guardado`);
    assert.equal(com.firme, sem.firme, `${pen}: a parte firme`);
    assert.equal(com.ultimo, sem.ultimo, `${pen}: o que fica na tela`);
  }
});
