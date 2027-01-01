// A tela mostra o que está guardado: depois de cada ação, nada sobra (fantasma), nada some e cada elemento está como a Lousa o
// desenharia do zero. É a conferência que acusa quem muda o dado e esquece a tela, ou o contrário.
//   node tests/board/tela-igual.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { montar, sorteio } from "./carga.mjs";
import { alvo, bloco, plain, seta, sobre } from "./mesa.mjs";
import { abrirTela } from "./tela.mjs";

const T = abrirTela(), { B, por, arrastar, clicar, teclar, escolher, conferirTela, naTela, html } = T;
test.after(T.fechar);
const cena = () => ({
  nodes: [bloco("a", 100, 100, { text: "um" }), bloco("b", 400, 100, { type: "ellipse", text: "dois" }), bloco("c", 100, 300, { type: "text", text: "# T" }), bloco("d", 400, 300, { type: "diamond" }), bloco("e", 700, 100, { type: "postit", text: "p" }), bloco("r", 60, 60, { type: "frame", w: 300, h: 400, text: "R", preset: "slide" })],
  arrows: [seta("s", 200, 130, 400, 130, { startBind: { nodeId: "a", rx: 1, ry: 0.5 }, endBind: { nodeId: "b", rx: 0, ry: 0.5 } }), seta("base", 100, 500, 300, 520, { style: "elbow" }), seta("presa", 200, 0, 200, 510, { endBind: { arrowId: "base", t: 0.5 } })],
  strokes: [{ id: "t", points: [[300, 300], [320, 340], [360, 300]], colorId: "ink", width: 3 }, { id: "giz", points: [[600, 500], [640, 540]], colorId: "red", width: 5, pen: "chalk", seed: 3 }],
  cadShapes: [{ id: "k", cadKind: "rect", x: 500, y: 300, w: 80, h: 50, colorId: "blue", width: 3 }]
});
const roda = (extra) => ({ deltaY: -100, preventDefault() {}, stopPropagation() {}, ...extra });
const alca = (id, dx, dy) => { escolher(id); B.syncSelectionDOMClasses(); arrastar([500, 400], [500 + dx, 400 + dy], alvo({ "data-resize-handle": { resizeHandle: "se", nodeId: id }, "data-node-id": { nodeId: id } })); };
const todos = () => Array.from(B.elementLists()).flatMap(([kind, lista]) => Array.from(lista, (i) => ({ kind, id: i.id })));

test("a conferência acusa um fantasma, um sumiço e um desenho velho", () => {
  const acusa = (estragar, erro) => { por(cena()); estragar(); assert.throws(() => conferirTela("x"), erro); B._live = null; };
  acusa(() => { B.board.nodes.splice(0, 1); }, /fantasma na tela/);
  acusa(() => { B._live.node.get("a").el.remove(); }, /não estão/);
  acusa(() => { html.querySelector("#board-nodes").append(B._live.node.get("a").el.cloneNode(true)); }, /sem dono/);
  acusa(() => { B.dropLive(B._live, B._live.node.get("a")); }, /some da tela/);
  acusa(() => { B.nodeById("a").text = "outro"; }, /não está como deveria/);
  acusa(() => { B._live.node.get("a").el.style.left = "3px"; }, /não está como deveria/);
});

test("um de cada tipo aparece uma vez só, com as alças em quem está selecionado", () => {
  const vitrine = montar("vitrine", 0, B);
  por({ ...vitrine, viewport: { panX: 0, panY: 0, zoom: 0.35 } });
  conferirTela("vitrine");
  const quantos = vitrine.nodes.length + vitrine.arrows.length + vitrine.strokes.length + vitrine.cadShapes.length;
  assert.equal(Object.keys(naTela()).length - 1, quantos);
  por(cena());
  clicar(410, 110, sobre("node", "b"));
  assert.equal(html.querySelectorAll('[data-node-id="b"] > .board-resize-handle').length, 8);
  escolher("a", "b");
  B.syncSelectionDOMClasses();
  assert.equal(html.querySelectorAll(".board-resize-handle").length, 0, "com dois, ninguém tem alças");
  assert.equal(html.querySelectorAll("#board-nodes > .is-selected").length, 2);
  conferirTela("dois selecionados");
});

const ACOES = {
  "mover um bloco leva a seta": () => arrastar([150, 130], [220, 190], sobre("node", "a")),
  "mover a região leva os de dentro": () => arrastar([65, 55], [125, 95], sobre("node", "r")),
  "mover a seta em que outra está presa": () => arrastar([200, 500], [240, 560], sobre("arrow", "base")),
  "mover traço e desenho técnico": () => { arrastar([320, 340], [340, 380], sobre("stroke", "t")); arrastar([510, 310], [540, 330], sobre("cad", "k")); },
  "redimensionar": () => alca("b", 60, 40),
  "apagar": () => { escolher("a", "t", "k"); teclar("Delete"); },
  "borracha": () => { B.activeTool = "erase"; arrastar([710, 110], [720, 120], sobre("node", "e")); B.activeTool = "select"; },
  "desenhar": () => { B.activeTool = "draw"; arrastar([600, 600], [700, 650]); B.activeTool = "select"; },
  "nova seta": () => { B.activeTool = "arrow"; arrastar([600, 600], [700, 650]); B.activeTool = "select"; },
  "duplicar": () => { escolher("a", "s", "b"); B.duplicateSelected(); },
  "agrupar": () => { escolher("a", "b"); B.groupSelected(); },
  "girar": () => { B.pushHistory(); B.nodeById("a").angle = 30; B.scheduleSave(); B.renderNodesAndSvg(); },
  "ordem": () => { escolher("a"); B.arrangeSelected("front"); },
  "forma e texto": () => { B.contextNodeId = "a"; B.toggleContextNodeShapeProp("noFill"); B.setContextNodeTextProp("textAlign", "right"); },
  "grossura da seta": () => { B.contextArrowId = "s"; B.contextArrowIds = null; T.esperar(300); B.onArrowWidthWheel(roda()); },
  "limpar tudo": () => B.confirmClear()
};
for (const [nome, acao] of Object.entries(ACOES)) {
  test(`${nome}: a tela acompanha, e também no Desfazer e no Refazer`, () => {
    por(cena());
    const antes = T.retrato();
    acao();
    assert.notEqual(T.retrato(), antes, "a ação tem de mudar algo");
    conferirTela(nome);
    while (B.history.length) B.undo();
    assert.equal(T.retrato(), antes);
    conferirTela(`${nome}, desfeito`);
    while (B.redoStack.length) B.redo();
    conferirTela(`${nome}, refeito`);
  });
}

test("camada oculta sai da tela inteira e volta", () => {
  por(cena());
  const base = B.layers()[0].id;
  B.addLayer();
  B.toggleLayer(base, "hidden");
  T.quadros();
  assert.deepEqual(Object.keys(naTela()), ["porCima"]);
  conferirTela("oculta");
  B.toggleLayer(base, "hidden");
  conferirTela("de volta");
  assert.equal(Object.keys(naTela()).length, 13);
});

test("andar e aproximar: quem entra na vista aparece, e quem fica longe sai da página", () => {
  por({ nodes: Array.from({ length: 300 }, (_, i) => bloco(`n${i}`, (i % 20) * 400, Math.floor(i / 20) * 300)) });
  conferirTela("começo");
  for (const [dx, dy, zoom] of [[-3000, 0, 1], [0, -2000, 1], [500, 500, 0.7], [-400, 0, 1.6], [5000, 4000, 1]]) {
    const v = B.board.viewport;
    Object.assign(v, { panX: v.panX + dx, panY: v.panY + dy, zoom });
    B.applyViewportTransform();
    conferirTela(`andou ${dx}, ${dy}`);
  }
  // Sem redesenhar tudo no meio: só andando, quem ficou para trás precisa sair
  por({ nodes: Array.from({ length: 300 }, (_, i) => bloco(`n${i}`, (i % 20) * 400, Math.floor(i / 20) * 300)) });
  for (let i = 0; i < 12; i++) { B.board.viewport.panX -= 500; B.applyViewportTransform(); T.quadros(); }
  assert.ok(Object.keys(naTela()).length < 80, `${Object.keys(naTela()).length} na página`);
  assert.ok(!naTela()["node:n0"] && naTela()["node:n16"]);
});

test("entrar e sair de um subfluxo troca a tela inteira", () => {
  const dentro = { ...B.SHAPE_DEFS["cpp-input"] };
  por({ nodes: [bloco("fora", 0, 0), bloco("g", 300, 0, { type: "cpp-group", w: 300, h: 200, groupName: "G", innerArrows: [], innerNodes: [bloco("i", 0, 0, { type: "cpp-input", w: dentro.defaultW, h: dentro.defaultH, text: "int a = 1;" })] })] });
  B.enterCppGroup("g");
  conferirTela("dentro");
  assert.deepEqual(Object.keys(naTela()), ["node:i", "porCima"]);
  B.exitCppGroupLevel();
  conferirTela("fora");
  assert.deepEqual(Object.keys(naTela()).sort(), ["node:fora", "node:g", "porCima"]);
});

test("o que outra pessoa muda, cria e apaga aparece na tela", () => {
  por(cena());
  B.applyRemote([{ kind: "node", id: "a", value: { ...plain(B.nodeById("a")), text: "dela", x: 500 } }, { kind: "node", id: "novo", value: bloco("novo", 10, 600) }, { kind: "stroke", id: "t", value: null }]);
  B.renderNodesAndSvg();
  conferirTela("sala");
  assert.ok(naTela()["node:a"].includes("dela") && naTela()["node:novo"] && !naTela()["stroke:t"]);
});

test("250 ações sorteadas, com Desfazer e Refazer no meio", () => {
  const rnd = sorteio(5), n = (max) => Math.floor(rnd() * max), um = (lista) => lista[n(lista.length)], ponto = () => [n(1000), n(600)];
  const escolha = (quantos) => { const lista = todos(); B.selectedItems = lista.length ? [...new Set(Array.from({ length: quantos }, () => um(lista)))] : []; B.syncSelectionDOMClasses(); };
  const com = (ferramenta, fazer) => { B.activeTool = ferramenta; fazer(); B.activeTool = "select"; };
  const agir = {
    arrastar() { const t = um(todos()); if (t) arrastar([500, 400], ponto(), sobre(t.kind, t.id), { altKey: true }); }, clicar() { const t = um(todos()); if (t) clicar(500, 400, sobre(t.kind, t.id)); }, caixa() { arrastar([5, 5], ponto()); },
    apagar() { escolha(2); teclar("Delete"); }, duplicar() { escolha(2); B.duplicateSelected(); }, colar() { escolha(3); B.copySelected(); B.pasteFromClipboard(); }, desfazer() { B.undo(); }, desfazerDois() { B.undo(); B.undo(); }, refazer() { B.redo(); },
    risco() { com("draw", () => arrastar(ponto(), ponto())); }, seta() { B.arrowStyle = um(["solid", "elbow", "curved"]); com("arrow", () => arrastar(ponto(), ponto())); }, borracha() { const o = um(B.board.nodes); if (o) com("erase", () => arrastar([o.x + 5, o.y + 5], [o.x + 60, o.y + 40], sobre("node", o.id))); },
    agrupar() { escolha(3); B.groupSelected(); }, desagrupar() { B.ungroupSelected(); }, ordem() { escolha(1); B.arrangeSelected(um(["front", "back", "forward", "backward"])); }, igualar() { escolha(3); B.matchSelectedDimensions(); },
    alca() { const o = um(B.board.nodes.filter((x) => x.type !== "frame")); if (o) alca(o.id, n(80) - 30, n(80) - 30); }, forma() { const o = um(B.board.nodes); if (o) { B.contextNodeId = o.id; B.toggleContextNodeShapeProp(um(["noFill", "noBorder", "dashedBorder", "effect3d"])); } },
    roda() { const o = um(B.board.nodes); if (!o) return; Object.assign(B, { _nodeWheelHistoryId: null, contextNodeId: o.id, contextTextNodeIds: null }); T.esperar(300); if (n(2)) B.onNodeFillOpacityWheel(roda({ shiftKey: true, deltaY: um([-100, 100]) })); else B.onNodeFontSizeWheel(roda({ deltaY: um([-100, 100]) })); },
    camada() { B.addLayer(); }, ocultar() { const l = um(B.layers()); if (l.hidden || B.layers().filter((x) => !x.hidden).length > 1) B.toggleLayer(l.id, "hidden"); }, zoom() { B.zoomAtPoint(B.board.viewport.zoom * um([0.8, 1.25]), 400, 300); },
    texto() { const o = um(B.board.nodes.filter((x) => B.isTextEditableNode(x) && !B.isHidden(x))); if (!o) return; B.beginNodeEdit(o.id, true); const ta = T.el(`board-node-textarea-${o.id}`); if (ta) { ta.value = `t${n(99)}`; B.onInlineMdInput(o.id, ta.value); B.commitNodeEdit(o.id); } }
  };
  const nomes = Object.keys(agir), ultimos = [];
  for (let i = 0; i < 250; i++) {
    if (i % 25 === 0) { por(cena()); ultimos.length = 0; }
    const nome = um(nomes);
    ultimos.push(nome);
    agir[nome]();
    conferirTela(ultimos.slice(-4).join(" → "));
  }
});

/* ---------- defeitos que não podem voltar ---------- */

for (const [nome, girar] of [["a transparência", () => B.onNodeFillOpacityWheel(roda({ shiftKey: true }))], ["o tamanho da letra", () => { for (let i = 0; i < 4; i++) { T.esperar(300); B.onNodeFontSizeWheel(roda()); } }]]) {
  test(`desfazer ${nome} mudada com a roda também muda a tela`, () => {
    for (const type of ["rect", "diamond", "postit"]) {
      if (type === "postit" && nome === "a transparência") continue;
      por({ nodes: [bloco("b", 400, 100, { type, text: "x" })] });
      B.contextNodeId = "b";
      girar();
      conferirTela(`${type}, na hora`);
      por({ nodes: [bloco("b", 400, 100, { type, text: "x" })] });
      B.contextNodeId = "b";
      girar();
      assert.equal(B.history.length, 1);
      B.undo();
      conferirTela(`${type}, desfeito`);
    }
  });
}

test("com o efeito 3D, as laterais acompanham a transparência na hora", () => {
  por({ nodes: [bloco("b", 400, 100, { type: "diamond", effect3d: true })] });
  B.contextNodeId = "b";
  B.onNodeFillOpacityWheel(roda({ shiftKey: true }));
  conferirTela("3D");
});

test("o contorno do grupo acompanha o membro que muda de tamanho", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 200, 0)] });
  escolher("a", "b");
  B.groupSelected();
  alca("a", 40, 60);
  conferirTela("membro redimensionado");
});
