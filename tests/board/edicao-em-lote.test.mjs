// Editar vários elementos de uma vez: igualar dimensões, a ordem da seleção, várias setas e vários textos no menu circular.
// "Ajustar ao tamanho do texto" não está aqui: ele mede letras na página, e isso só existe em um navegador.
//   node tests/board/edicao-em-lote.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMesa, bloco, plain, seta, sobre } from "./mesa.mjs";

const { B, esperar, por, evento, arrastar, clicar, escolher, escolhidos, umPasso, fechar } = abrirMesa();
test.after(fechar);
const medidas = () => plain(B.board.nodes.map((n) => [n.w, n.h]));

/* ---------- a ordem da seleção ---------- */

test("numa caixa só, o mais perto de onde ela começou vem primeiro", () => {
  const nodes = () => [bloco("longe", 600, 600), bloco("perto", 20, 20), bloco("meio", 300, 300)];
  por({ nodes: nodes() });
  arrastar([0, 0], [800, 800], undefined, { passos: 1 });
  assert.deepEqual(escolhidos(), ["perto", "meio", "longe"]);
  por({ nodes: nodes() });
  arrastar([800, 800], [0, 0], undefined, { passos: 1 });
  assert.deepEqual(escolhidos(), ["longe", "meio", "perto"]);
});

test("quem entrou primeiro continua na frente, e quem sai da caixa sai da seleção", () => {
  por({ nodes: [bloco("a", 300, 0), bloco("b", 0, 300)] });
  B.onViewportPointerDown(evento(280, -20));
  B.onViewportPointerMove(evento(450, 100));
  assert.deepEqual(escolhidos(), ["a"]);
  B.onViewportPointerMove(evento(-20, 400));
  assert.ok(escolhidos().includes("b"));
  B.onViewportPointerMove(evento(450, 100));
  assert.deepEqual(escolhidos(), ["a"]);
  B.onViewportPointerUp(evento(450, 100));
});

/* ---------- igualar dimensões ---------- */

test("igualar dimensões copia o tamanho do primeiro, sem tirar ninguém do lugar, e leva as setas presas", () => {
  por({ nodes: [bloco("a", 0, 0, { w: 220, h: 90 }), bloco("b", 300, 0), bloco("c", 600, 0, { w: 40, h: 300 })], arrows: [seta("s", 400, 30, 600, 150, { startBind: { nodeId: "b", rx: 1, ry: 0.5 }, endBind: { nodeId: "c", rx: 0, ry: 0.5 } })] });
  escolher("b", "a", "c");
  umPasso(() => { escolher("b", "a", "c"); B.matchSelectedDimensions(); }, "igualar");
  assert.deepEqual(medidas(), [[100, 60], [100, 60], [100, 60]]);
  assert.deepEqual(plain(B.board.nodes.map((n) => [n.x, n.y])), [[0, 0], [300, 0], [600, 0]]);
  const [s] = B.board.arrows;
  assert.deepEqual([s.x1, s.y1, s.x2, s.y2], [400, 30, 600, 30]);
});

test("igualar poupa o travado e as regiões, e não gasta o Desfazer se já são iguais", () => {
  por({ nodes: [bloco("a", 0, 0, { w: 220, h: 90 }), bloco("trava", 300, 0, { locked: true }), bloco("regiao", 0, 500, { type: "frame", w: 800, h: 600 }), bloco("b", 600, 0)] });
  escolher("a", "trava", "regiao", "b");
  B.matchSelectedDimensions();
  assert.deepEqual(medidas(), [[220, 90], [100, 60], [800, 600], [220, 90]]);
  B.settleJournal();
  const passos = B.history.length;
  B.matchSelectedDimensions();
  B.settleJournal();
  assert.equal(B.history.length, passos);
});

test("o item do menu só aparece com dois ou mais e diz o tamanho; igual, fica apagado", () => {
  por({ nodes: [bloco("a", 0, 0, { w: 220, h: 90 }), bloco("b", 300, 0)] });
  const item = () => B.matchSizeMenuItem();
  escolher("a");
  assert.equal(item(), false);
  escolher("a", "b");
  assert.match(item().label, /220 × 90/);
  assert.equal(item().disabled, false);
  B.matchSelectedDimensions();
  assert.equal(item().disabled, true);
});

/* ---------- várias setas ---------- */

const setas = () => ({ arrows: [seta("s1", 0, 0, 200, 0), seta("s2", 0, 100, 200, 100), seta("s3", 0, 200, 200, 200, { locked: true }), seta("fora", 0, 300, 200, 300)] });
const abrirSetas = (extra) => { por(setas()); Object.assign(B.arrowById("s2"), extra); B.renderNodesAndSvg(); B.resetHistory(); B.settleJournal(); B.contextArrowId = "s1"; B.contextArrowIds = ["s1", "s2", "s3"]; };
const quais = (certo) => B.board.arrows.filter(certo).map((a) => a.id).join();

test("ponta, tracejado, cantos e curva mudam nas setas escolhidas, e só nelas", () => {
  const casos = {
    toggleHeadOnContextArrow: [(a) => !!a.noHead, { noHead: true }], toggleDashedOnContextArrow: [(a) => !!a.dashed, { dashed: true }],
    toggleRoundedOnContextArrow: [(a) => !!a.rounded, { rounded: true }], toggleCurvedOnContextArrow: [(a) => a.style === "curved", { style: "curved" }]
  };
  for (const [acao, [ligado, jaLigada]] of Object.entries(casos)) {
    abrirSetas();
    umPasso(() => B[acao](), acao);
    assert.equal(quais(ligado), "s1,s2", acao);
    B.contextArrowIds = ["s1", "s2", "s3"];
    B[acao]();
    assert.equal(quais(ligado), "", `${acao}: de novo, desliga`);
    // Uma ligada e outra não: liga as duas, em vez de inverter cada uma
    abrirSetas(jaLigada);
    B[acao]();
    assert.equal(quais(ligado), "s1,s2", `${acao}: misturadas`);
  }
});

const roda = (deltaY) => ({ deltaY, deltaX: 0, deltaMode: 0, preventDefault() {}, stopPropagation() {} });
// Três cliques da roda, com o intervalo de uma mão (js/componentes/roda-de-ajuste.js)
const rodar = (nome) => { for (let i = 0; i < 3; i++) { esperar(150); B[nome](roda(-120)); } clearTimeout(B._nodeWheelHistoryTimer); clearTimeout(B._nodeWheelOpacityTimer); B._nodeWheelHistoryId = null; };

test("a roda engrossa as setas escolhidas juntas, em um passo só do Desfazer", () => {
  abrirSetas({ width: 6 });
  umPasso(() => rodar("onArrowWidthWheel"), "grossura");
  const [s1, s2, s3, fora] = B.board.arrows;
  assert.deepEqual([s1.width, s2.width], [4, 4], "três passos de 0,5 a partir da seta em que o menu abriu");
  assert.deepEqual([s3.width, fora.width], [undefined, undefined]);
});

test("a roda aumenta a letra dos textos escolhidos juntos, em um passo só, sem o travado", () => {
  por({ nodes: [bloco("a", 0, 0, { text: "um" }), bloco("b", 300, 0, { text: "dois", fontSize: 30 }), bloco("trava", 600, 0, { text: "três", locked: true }), bloco("fora", 900, 0, { text: "quatro" })] });
  B.contextNodeId = "a";
  B.contextTextNodeIds = ["a", "b", "trava"];
  umPasso(() => rodar("onNodeFontSizeWheel"), "letra");
  const [a, b, trava, fora] = B.board.nodes;
  assert.deepEqual([a.fontSize, b.fontSize], [16, 16], "três passos a partir do texto em que o menu abriu");
  assert.deepEqual([trava.fontSize, fora.fontSize], [undefined, undefined]);
});

test("um toque mínimo na roda (ainda sem um passo) não iguala os tamanhos nem gasta o Desfazer", () => {
  const casos = {
    onNodeFontSizeWheel: () => {
      por({ nodes: [bloco("a", 0, 0, { text: "um", fontSize: 13 }), bloco("b", 300, 0, { text: "dois", fontSize: 30 })] });
      B.contextNodeId = "a";
      B.contextTextNodeIds = ["a", "b"];
      return () => B.board.nodes.map((n) => n.fontSize);
    },
    onArrowWidthWheel: () => {
      abrirSetas({ width: 12 });
      return () => B.board.arrows.slice(0, 2).map((a) => a.width ?? 2.5);
    }
  };
  for (const [nome, preparar] of Object.entries(casos)) {
    const tamanhos = preparar(), antes = tamanhos();
    B.settleJournal();
    const passos = B.history.length;
    esperar(1000); // fora do intervalo entre passos da roda
    B[nome](roda(-5));
    B.settleJournal();
    assert.deepEqual(tamanhos(), antes, nome);
    assert.equal(B.history.length, passos, `${nome}: nada a desfazer`);
  }
});

/* ---------- o botão direito ---------- */

test("o botão direito em um de vários abre o menu para todos; em um só, só para ele", () => {
  const abertos = [];
  B.openRadialMenuAt = (x, y, pagina) => abertos.push(pagina);
  const direito = (x, y, dono) => { abertos.length = 0; clicar(x, y, dono, { button: 2 }); return abertos.join(); };

  por(setas());
  escolher("s1", "s2", "s3");
  assert.equal(direito(100, 100, sobre("arrow", "s2")), "arrow-edit");
  assert.deepEqual([B.contextArrowId, plain(B.getContextArrows().map((a) => a.id))], ["s2", ["s1", "s2"]]);

  por({ nodes: [bloco("a", 0, 0, { type: "text", text: "um" }), bloco("b", 300, 0, { type: "text", text: "dois" })] });
  escolher("a", "b");
  assert.equal(direito(20, 20, sobre("node", "a")), "node-text-edit");
  assert.deepEqual(plain(B.getContextTextNodes().map((n) => n.id)), ["a", "b"]);
  escolher("b");
  assert.equal(direito(320, 20, sobre("node", "b")), "node-text-edit");
  assert.deepEqual(plain(B.getContextTextNodes().map((n) => n.id)), ["b"], "os de antes não ficam na lista");
  assert.equal(direito(700, 700), "main");
});
