// Links entre lousas com a página de verdade: dois cliques, selo, teclado, janelinha, escolha do ponto, perguntas, subfluxos e arquivos.
//   node tests/board/links-tela.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bloco, plain, seta, sobre } from "./mesa.mjs";
import { El, abrirTela } from "./tela.mjs";

let foco = null;
Object.defineProperty(El.prototype, "disabled", { configurable: true, get() { return this.attrs.has("disabled"); }, set(v) { this.toggleAttribute("disabled", !!v); } });
El.prototype.focus = function () { foco = this; };

const INICIO = "global-board", ALVO = "global-board#a", TERCEIRA = "global-board#c", VISTA = { panX: 10, panY: 20, zoom: 1 };
const link = (extra) => ({ name: "Alvo", folderId: "p", ...extra }), ponto = (x, y, zoom) => ({ view: { x, y, zoom } });
const comLink = (extra) => bloco("n", 100, 100, { link: link(extra) });

// Três lousas na memória do app: Início (com as partes dadas), Alvo (na Pasta) e Terceira. `mais`: outras no índice
async function abrir(partes = {}, mais = []) {
  const tela = abrirTela(), { B, ctx, html } = tela, ouvintes = { janela: {}, pagina: {} }, avisos = [];
  const ouvir = (onde) => (tipo, fn, opcoes) => {
    const um = { fn, antes: opcoes === true || !!opcoes?.capture };
    (onde[tipo] ||= []).push(um);
    opcoes?.signal?.addEventListener("abort", () => { onde[tipo] = onde[tipo].filter((x) => x !== um); });
  };
  ctx.addEventListener = ouvir(ouvintes.janela);
  ctx.document.addEventListener = ouvir(ouvintes.pagina);
  Object.assign(ctx, { showToast: (...a) => avisos.push(a), CadSketch: { sync() {}, pull() {} } });
  B.animateBoard = async () => {}; // as animações pedem um navegador
  const vazia = { arrows: [], strokes: [], cadShapes: [], animations: [] }, memoria = ctx.APP.boardMemory;
  ctx.BoardIndex.write({ files: [{ id: INICIO, name: "Início", folderId: null }, { id: ALVO, name: "Alvo", folderId: "p" }, { id: TERCEIRA, name: "Terceira", folderId: null }, ...mais], folders: [{ id: "p", name: "Pasta", parentId: null }, { id: "q", name: "Outra", parentId: "p" }], current: INICIO });
  memoria[INICIO] = { board_id: INICIO, viewport: { ...VISTA }, nodes: [bloco("n", 100, 100), bloco("m", 400, 100)], ...vazia, ...partes };
  memoria[ALVO] = { board_id: ALVO, viewport: { panX: 7, panY: 8, zoom: 1.5 }, nodes: [bloco("z", 0, 0), bloco("w", 400, 300)], ...vazia };
  const voltar = new El("button");
  voltar.id = "board-back-fab";
  voltar.setAttribute("id", "board-back-fab");
  html.porId("board-viewport").append(voltar);
  await B.loadForCurrentContext();

  B.eventsBound = false;
  B.bindGlobalEventsOnce();

  const $ = (s) => html.querySelector(s), $$ = (s) => html.querySelectorAll(s);
  const respirar = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  function mandar(alvo, tipo, extra = {}) {
    const el = typeof alvo === "string" ? $(alvo) : alvo;
    assert.ok(el, `não há ${alvo}`);
    let preso = false, parou = false;
    const e = { type: tipo, target: el, preventDefault() {}, stopPropagation() { preso = true; }, stopImmediatePropagation() { preso = parou = true; }, ...extra };
    // Como no navegador: quem pediu para ouvir antes, depois do elemento para cima, e por fim a página e a janela
    const ouvem = (onde, antes) => { for (const um of [...(onde[tipo] || [])]) if (um.antes === antes && !parou) um.fn(e); };
    ouvem(ouvintes.janela, true);
    ouvem(ouvintes.pagina, true);
    for (let up = el; up && !preso; up = up.parentElement) for (const fn of [...(up.on[tipo] || [])]) fn(e);
    if (!preso) { ouvem(ouvintes.pagina, false); ouvem(ouvintes.janela, false); }
    return !parou;
  }
  const clicar = async (alvo) => { const el = typeof alvo === "string" ? $(alvo) : alvo; if (!el?.disabled) { mandar(el ?? alvo, "pointerdown"); mandar(el, "click"); } await respirar(); };
  const tecla = async (key, alvo = "#board-viewport", extra) => { const passou = mandar(alvo, "keydown", { key, ...extra }); await respirar(); return passou; };
  const escolher = (...ids) => tela.escolher(...ids);
  // Dois cliques ou toques no ponto da lousa, com o evento de duplo clique que o navegador manda depois
  const duplo = async (x, y, alvo, pointerType = "mouse") => {
    const p = B.worldToScreen(x, y);
    B.lastMouseClick = B.lastTouchTap = null;
    for (let i = 0; i < 2; i++) { const e = tela.evento(p.x, p.y, alvo, { pointerType }); B.onViewportPointerDown(e); B.onViewportPointerUp(e); }
    if (pointerType === "mouse") B.onViewportDoubleClick(tela.evento(p.x, p.y));
    await respirar();
  };
  const buscar = (texto) => { const campo = $("#board-link-pop input"); campo.value = texto; mandar(campo, "input"); };
  const lista = () => $$("#board-link-pop li[data-board]").map((l) => l.dataset.board);
  const ligados = () => Object.values(ouvintes).flatMap((o) => Object.values(o)).flat().length;
  const elo = (id = "n") => plain(B.nodeById(id).link || null), aqui = () => B.getBoardId();
  return { ...tela, $, $$, avisos, mandar, clicar, tecla, escolher, duplo, buscar, lista, ligados, elo, aqui, respirar, vista: () => plain(B.board.viewport), memoria };
}
const fim = (t, { B }) => t.after(() => B.resetHistory());

/* ---------- seguir o link ---------- */

test("dois cliques e dois toques levam, em cada tipo de elemento, e não fazem mais nada", async () => {
  const partes = {
    nodes: [bloco("n", 600, 400, { link: link() })], arrows: [seta("s", 0, 0, 200, 0, { link: link() })],
    strokes: [{ id: "t", colorId: "ink", width: 3, points: [[0, 300], [300, 300]], link: link() }], cadShapes: [{ id: "c", cadKind: "rect", x: 0, y: 150, w: 200, h: 50, colorId: "blue", width: 3, link: link() }]
  };
  for (const [nome, x, y, alvo] of [["bloco", 650, 430, sobre("node", "n")], ["seta", 100, 0, sobre("arrow", "s")], ["meio de um traço reto", 150, 300, sobre("stroke", "t")], ["desenho técnico fechado", 100, 150, sobre("cad", "c")]]) for (const tipo of ["mouse", "touch"]) {
    const a = await abrir(plain(partes)), ferramentas = [];
    a.B.setTool = (f) => ferramentas.push(f);
    await a.duplo(x, y, alvo, tipo);
    assert.deepEqual([a.aqui(), ferramentas, a.B.editingNodeId, a.B.linkTrail().length], [ALVO, [], null, 1], `${nome}, ${tipo}`);
  }
});

test("sem link, dois cliques continuam editando o texto; com link, o duplo clique do bloco não edita", async (t) => {
  const a = await abrir({ nodes: [comLink(), bloco("m", 400, 100)] });
  fim(t, a);
  const pedidos = [], { beginNodeEdit } = a.B;
  a.B.beginNodeEdit = (id) => pedidos.push(id);
  await a.duplo(450, 130, sobre("node", "m"));
  assert.deepEqual([pedidos, a.aqui()], [["m"], INICIO]);
  a.B.beginNodeEdit = beginNodeEdit;
  a.B._suppressNextNodeDblClickUntil = 0;
  a.B.beginNodeEdit("n");
  assert.equal(a.B.editingNodeId, null);
});

test("seguir por dois cliques não tira um passo do Desfazer", async (t) => {
  const a = await abrir();
  fim(t, a);
  a.escolher("n");
  a.B.setSelectionLink(link());
  a.B.followLink = async () => {};
  const passos = a.B.history.length;
  await a.duplo(150, 130, sobre("node", "n"));
  assert.equal(a.B.history.length, passos);
});

test("o selo: um clique leva; some com o oculto; acompanha a tela; diz para onde vai", async () => {
  const a = await abrir({ nodes: [comLink(), bloco("o", 400, 100, { link: link(), hidden: true })] }), selo = () => a.$("[data-badge]");
  assert.deepEqual([a.$$("[data-badge]").length, selo().getAttribute("title")], [1, "Abrir “Alvo” · Pasta"]);
  a.B.board.viewport.panX += 50;
  a.B.applyViewportTransform();
  const canto = a.B.worldToScreen(200, 100);
  assert.deepEqual([selo().style.left, selo().style.top], [`${canto.x}px`, `${canto.y}px`]);
  await a.clicar("[data-badge]");
  assert.equal(a.aqui(), ALVO);
});

test("as teclas: Ctrl+Enter leva; Enter e F2 escrevem no bloco; sem link, não fazem nada", async () => {
  const a = await abrir({ nodes: [comLink(), bloco("m", 400, 100)] }), editou = [];
  a.B.beginNodeEdit = (id, forcado) => editou.push([id, forcado]);
  a.escolher("n");
  await a.tecla("F2");
  await a.tecla("Enter");
  assert.deepEqual(editou, [["n", true], ["n", true]]);
  a.escolher("m");
  await a.tecla("Enter", "#board-viewport", { ctrlKey: true });
  assert.equal(a.aqui(), INICIO);
  a.escolher("n");
  await a.tecla("Enter", "#board-viewport", { ctrlKey: true });
  assert.equal(a.aqui(), ALVO);
});

test("no grupo, o link de um vale para todos, com um selo só", async () => {
  for (const [x, id] of [[150, "n"], [450, "m"]]) {
    const a = await abrir({ nodes: [bloco("n", 100, 100, { groupId: "g", link: link({ folderId: "velha" }) }), bloco("m", 400, 100, { groupId: "g" })] });
    assert.equal(a.$$("[data-badge]").length, 1);
    await a.duplo(x, 130, sobre("node", id));
    assert.deepEqual([a.aqui(), a.memoria[INICIO].nodes[0].link.folderId], [ALVO, "p"], id);
  }
});

test("atualizar os selos não percorre a lousa de novo a cada elemento agrupado", async () => {
  const a = await abrir({ nodes: Array.from({ length: 400 }, (_, i) => bloco(`b${i}`, (i % 20) * 150, Math.floor(i / 20) * 100)) });
  let leituras = 0, comUm;
  const contar = (n, nome, valor) => Object.defineProperty(n, nome, { configurable: true, enumerable: true, get() { leituras++; return valor(); } });
  a.B.board.nodes.forEach((n, i) => { contar(n, "groupId", () => `g${i % 40}`); contar(n, "link", () => (comUm && i === 5 ? link() : undefined)); });
  for (comUm of [false, true]) {
    leituras = 0;
    a.B.refreshLinkBadges();
    assert.ok(leituras < 400 * 20, `${leituras} leituras para 400 elementos`);
  }
});

/* ---------- ir e voltar ---------- */

test("sem ponto escolhido, a lousa abre inteira na tela; com ponto, no lugar e no zoom dele", async () => {
  const a = await abrir({ nodes: [comLink()] });
  await a.B.followLink(a.B.board.nodes[0]);
  const [x0, y0, x1, y1] = a.B.viewBox(), { x, y, zoom } = a.B.currentView();
  assert.deepEqual([x, y, zoom], [250, 180, 1]);
  assert.ok(x0 <= 0 && y0 <= 0 && x1 >= 500 && y1 >= 360);
  const b = await abrir({ nodes: [comLink(ponto(30, 40, 2))] });
  await b.B.followLink(b.B.board.nodes[0]);
  assert.deepEqual(plain(b.B.currentView()), { x: 30, y: 40, zoom: 2 });
});

test("vários saltos voltam um a um, para o lugar e o zoom de antes, e o botão diz para onde", async () => {
  const a = await abrir({ nodes: [comLink()] }), botao = () => [a.$("#board-back-fab").classList.contains("is-shown"), a.$("#board-back-fab").getAttribute("aria-label")];
  assert.equal(botao()[0], false);
  await a.B.followLink(a.B.board.nodes[0]);
  assert.deepEqual(botao(), [true, "Voltar para “Início”"]);
  a.B.board.viewport = { panX: 55, panY: 66, zoom: 0.5 };
  a.B.board.nodes[0].link = { name: "Terceira", folderId: null };
  await a.B.followLink(a.B.board.nodes[0]);
  assert.deepEqual([a.aqui(), botao()[1]], [TERCEIRA, "Voltar para “Alvo”"]);
  await a.B.goBackFromLink();
  assert.deepEqual([a.aqui(), a.vista()], [ALVO, { panX: 55, panY: 66, zoom: 0.5 }]);
  await a.B.goBackFromLink();
  assert.deepEqual([a.aqui(), a.vista(), botao()[0]], [INICIO, VISTA, false]);
});

test("o Voltar pula a lousa apagada, e abrir outra pelos arquivos o esvazia", async () => {
  const a = await abrir({ nodes: [comLink()] });
  await a.B.followLink(a.B.board.nodes[0]);
  a.B.board.nodes[0].link = { name: "Terceira", folderId: null };
  await a.B.followLink(a.B.board.nodes[0]);
  await a.B.deleteBoardFiles([ALVO]);
  await a.B.goBackFromLink();
  assert.deepEqual([a.aqui(), a.B.linkTrail().length], [INICIO, 0]);
  const b = await abrir({ nodes: [comLink()] });
  await b.B.followLink(b.B.board.nodes[0]);
  await b.B.openBoardFile(TERCEIRA);
  assert.deepEqual([b.B.linkTrail().length, b.$("#board-back-fab").classList.contains("is-shown")], [0, false]);
});

const subfluxo = (id, ...dentro) => bloco(id, 0, 0, { type: "cpp-group", groupName: id, innerNodes: dentro, innerArrows: [] });

test("de dentro de dois subfluxos: ir e voltar devolve o nível e as vistas de cada um", async () => {
  const a = await abrir({ nodes: [subfluxo("g1", subfluxo("g2", comLink()))] }), { B } = a;
  B.enterCppGroup("g1");
  B.board.viewport = { panX: 1, panY: 1, zoom: 2 };
  B.enterCppGroup("g2");
  B.board.viewport = { panX: 3, panY: 3, zoom: 3 };
  await B.followLink(B.board.nodes[0]);
  await B.goBackFromLink();
  assert.deepEqual([B._groupStack.map((f) => f.groupNodeId), a.vista(), B.board.nodes.map((n) => n.id)].map(plain), [["g1", "g2"], { panX: 3, panY: 3, zoom: 3 }, ["n"]]);
  B.exitCppGroupLevel(1);
  assert.deepEqual(a.vista(), { panX: 1, panY: 1, zoom: 2 });
  B.exitCppGroupLevel(0);
  assert.deepEqual(a.vista(), VISTA);
});

/* ---------- a janelinha ---------- */

test("criar pela janelinha: lista as outras lousas com a pasta, busca sem acento, e só conclui com uma escolhida", async (t) => {
  const a = await abrir({}, [{ id: "global-board#f", name: "Física", folderId: "q" }]);
  fim(t, a);
  a.escolher("n");
  a.B.runLinkAction("new");
  assert.deepEqual(a.lista(), [ALVO, "global-board#f", TERCEIRA], "a aberta não aparece");
  assert.match(a.$$("#board-link-pop li")[1].textContent, /Física\s*Pasta \/ Outra/);
  const concluir = a.$('[data-link-pop="ok"]');
  assert.equal(concluir.disabled, true);
  a.buscar("FISICA");
  assert.deepEqual(a.lista(), ["global-board#f"]);
  await a.clicar("#board-link-pop li[data-board]");
  let gravou = 0;
  const gravar = a.B.scheduleSave;
  a.B.scheduleSave = (notado) => { gravou++; gravar(notado); };
  await a.clicar('[data-link-pop="ok"]');
  assert.ok(gravou, "o link é gravado");
  const { key, ...guardado } = a.elo();
  assert.deepEqual([guardado, a.$("#board-link-pop"), a.$$("[data-badge]").length], [{ name: "Física", folderId: "q" }, null, 1]);
  a.B.undo();
  assert.equal(a.elo(), null);
});

test("só com o teclado: a seta começa na primeira, Enter escolhe e depois conclui, Esc fecha sem mudar", async (t) => {
  const a = await abrir(), campo = "#board-link-pop input";
  fim(t, a);
  a.escolher("n");
  a.B.runLinkAction("new");
  await a.tecla("ArrowDown", campo);
  assert.equal(a.B._linkPop.chosen, ALVO);
  await a.tecla("ArrowDown", campo);
  assert.equal(a.B._linkPop.chosen, TERCEIRA);
  await a.tecla("Escape", campo);
  assert.deepEqual([a.$("#board-link-pop"), a.elo()], [null, null]);
  a.B.runLinkAction("new");
  a.buscar("ter");
  await a.tecla("Enter", campo);
  await a.tecla("Enter", campo);
  assert.equal(a.elo().name, "Terceira");
});

test("trocar a lousa apaga o ponto antigo; manter a mesma o conserva; fechar e clicar fora não mudam nada", async (t) => {
  const a = await abrir({ nodes: [comLink(ponto(1, 2, 1.2))] }), inicio = () => a.$(".board-link-start").textContent, antes = a.elo(), livres = a.ligados();
  fim(t, a);
  const abrirJanela = () => { a.escolher("n"); a.B.runLinkAction("change"); };
  for (const sair of ['[data-link-pop="close"]', "#board-world"]) {
    abrirJanela();
    assert.equal(inicio(), "Início: ponto escolhido (120%)");
    await a.clicar(`#board-link-pop li[data-board="${TERCEIRA}"]`);
    assert.equal(inicio(), "Início: a lousa inteira enquadrada");
    await a.clicar(sair);
    assert.deepEqual([a.$("#board-link-pop"), a.elo()], [null, antes]);
  }
  assert.equal(a.ligados(), livres, "nada fica ouvindo");
  abrirJanela();
  await a.clicar('[data-link-pop="ok"]');
  assert.deepEqual(a.elo().view, antes.view);
});

test("remover, pela janelinha e pela roda, avisa e volta com o Desfazer", async (t) => {
  for (const remover of [async (a) => { a.B.runLinkAction("change"); await a.clicar('[data-link-pop="remove"]'); }, async (a) => a.B.handleRadialItemClick("link:remove")]) {
    const a = await abrir({ nodes: [comLink()] });
    fim(t, a);
    a.escolher("n");
    await remover(a);
    assert.deepEqual([a.elo(), a.$$("[data-badge]").length, a.avisos], [null, 0, [["Link removido", "info"]]]);
    a.B.undo();
    assert.deepEqual([a.elo().name, a.$$("[data-badge]").length], ["Alvo", 1]);
  }
});

test("elementos travados e ocultos não recebem link", async () => {
  const a = await abrir({ nodes: [bloco("n", 100, 100, { locked: true }), bloco("m", 400, 100, { hidden: true })] });
  for (const id of ["n", "m"]) {
    a.escolher(id);
    assert.equal(a.B.setSelectionLink(link()), false);
    assert.equal(a.elo(id), null);
  }
});

test("a faixa Link aparece na janela dos blocos de C/C++ e cria o link dali", async () => {
  const a = await abrir(), menu = new El("div");
  menu.id = "cpp-ctx-menu";
  menu.setAttribute("id", "cpp-ctx-menu");
  a.html.querySelector("body").append(menu);
  a.escolher("n");
  a.B.addOrderStrip();
  assert.equal(menu.querySelectorAll(".board-link-strip").length, 1);
  await a.clicar('[data-link="new"]');
  assert.ok(a.$("#board-link-pop"));
});

/* ---------- escolher o ponto ---------- */

async function escolhendo(a, ids = ["n"]) {
  a.escolher(...ids);
  a.B.runLinkAction("new");
  await a.clicar(`#board-link-pop li[data-board="${ALVO}"]`);
  await a.clicar('[data-link-pop="point"]');
  assert.equal(a.aqui(), ALVO);
  assert.match(a.$(".board-link-notice").textContent, /Alvo/);
}

test("andar e aproximar pelo teclado e arrastando, e Enter conclui com aquele centro e zoom", async (t) => {
  const a = await abrir(), livres = a.ligados();
  fim(t, a);
  await escolhendo(a);
  a.B.showView({ x: 0, y: 0, zoom: 1 });
  await a.tecla("ArrowRight");
  await a.tecla("ArrowDown", "#board-viewport", { shiftKey: true });
  assert.deepEqual(plain(a.B.currentView()), { x: 40, y: 200, zoom: 1 });
  const pega = a.$(".board-link-catch");
  a.mandar(pega, "pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
  a.mandar(pega, "pointermove", { pointerId: 1, clientX: 90, clientY: 130 });
  a.mandar(pega, "pointerup", { pointerId: 1 });
  a.mandar(pega, "pointermove", { pointerId: 1, clientX: 500, clientY: 500 });
  assert.deepEqual(plain(a.B.currentView()), { x: 50, y: 170, zoom: 1 });
  await a.tecla("+");
  a.quadros();
  assert.equal(a.$(".board-link-zoom").textContent, "125%");
  await a.tecla("Enter");
  assert.deepEqual([a.aqui(), a.elo().view, a.vista(), a.$("#board-link-pick"), a.ligados()], [INICIO, { x: 50, y: 170, zoom: 1.25 }, VISTA, null, livres]);
});

test("enquanto escolhe, o teclado não mexe na outra lousa, e o Voltar fica escondido", async () => {
  const a = await abrir();
  await escolhendo(a);
  a.escolher("z");
  for (const key of ["Delete", "v", "z"]) assert.equal(await a.tecla(key), false, `${key} chegou à Lousa`);
  assert.equal(a.B.board.nodes.length, 2);
  assert.equal(a.$("#board-back-fab").classList.contains("is-shown"), false);
});

test("cancelar não muda nada: nem o link, nem a vista da outra lousa, nem o Desfazer desta", async (t) => {
  for (const cancelar of [(a) => a.tecla("Escape"), (a) => a.clicar('[data-pick="cancel"]')]) {
    const a = await abrir({ nodes: [comLink(ponto(1, 2, 1)), bloco("m", 400, 100)] }), { B } = a;
    fim(t, a);
    const antes = a.elo();
    B.pushHistory();
    B.nodeById("m").x = 777;
    B.scheduleSave();
    await escolhendo(a);
    B.panLinkPick(333, 444);
    await cancelar(a);
    assert.deepEqual([a.aqui(), a.elo(), plain(a.memoria[ALVO].viewport)], [INICIO, antes, { panX: 7, panY: 8, zoom: 1.5 }]);
    B.undo();
    assert.equal(B.nodeById("m").x, 400);
    B.redo();
    assert.equal(B.nodeById("m").x, 777);
  }
});

test("dentro de um subfluxo, o link escolhido vai para o bloco certo e para a lousa gravada", async (t) => {
  const a = await abrir({ nodes: [subfluxo("g", bloco("n", 10, 10))] }), { B, ctx } = a;
  fim(t, a);
  B.enterCppGroup("g");
  await escolhendo(a);
  await a.clicar('[data-pick="ok"]');
  assert.deepEqual([B._groupStack.length, a.elo().name, ctx.BoardIndex.live(INICIO).nodes[0].innerNodes[0].link.name], [1, "Alvo", "Alvo"]);
});

test("trocar de documento no meio encerra a escolha, antes e depois do salto", async () => {
  const a = await abrir(), outro = async (t) => { t.ctx.APP.currentPaper = { paper_id: "p9" }; await t.B.loadForCurrentContext(); };
  await escolhendo(a);
  const livres = a.ligados();
  await outro(a);
  assert.deepEqual([a.B._linkPick, a.$("#board-link-pick"), a.aqui()], [null, null, "paper:p9"]);
  assert.ok(a.ligados() < livres, "o teclado volta para a Lousa");
  const b = await abrir({ nodes: [comLink()] });
  let solta;
  b.B.animateBoard = () => new Promise((r) => { solta = r; });
  b.escolher("n");
  const salto = b.B.startLinkPick();
  await outro(b);
  solta();
  await salto;
  assert.deepEqual([b.B._linkPick, b.B._jumping, b.$("#board-link-pick"), b.aqui()], [null, false, null, "paper:p9"]);
});

/* ---------- quebrado e repetido ---------- */

test("link quebrado: o selo avisa, e a pergunta remove, troca ou cancela", async (t) => {
  for (const [resposta, sobra, janelinha] of [["remove", false, false], ["change", true, true], ["", true, false]]) {
    const a = await abrir({ nodes: [bloco("n", 100, 100, { link: { name: "Sumida", folderId: null } })] });
    fim(t, a);
    assert.ok(a.$("[data-badge]").classList.contains("is-broken"));
    await a.clicar("[data-badge]");
    assert.match(a.$("#board-ask-modal").textContent, /Lousa não encontrada.*“Sumida”/s);
    await a.clicar(`[data-answer="${resposta}"]`);
    assert.deepEqual([!!a.elo(), !!a.$("#board-link-pop"), a.$("#board-ask-modal"), a.aqui()], [sobra, janelinha, null, INICIO], resposta);
  }
  const b = await abrir({ nodes: [bloco("n", 100, 100, { link: { name: "Sumida", folderId: null } })] });
  await b.clicar("[data-badge]");
  await b.tecla("Escape");
  assert.deepEqual([b.$("#board-ask-modal"), b.elo().name], [null, "Sumida"]);
});

test("nomes iguais: pergunta qual, mostra as pastas, e da segunda vez já sabe", async () => {
  for (const pasta of ["q", "p"]) {
    const a = await abrir({ nodes: [comLink({ folderId: pasta === "p" ? "p" : "sumiu" })] }, [{ id: "global-board#b", name: "Alvo", folderId: pasta }]);
    await a.clicar("[data-badge]");
    assert.match(a.$(".board-link-which").textContent, pasta === "q" ? /Pasta.*Pasta \/ Outra/s : /Pasta.*Pasta/s);
    await a.clicar('[data-answer="global-board#b"]');
    assert.equal(a.aqui(), "global-board#b");
    await a.B.goBackFromLink();
    await a.clicar("[data-badge]");
    assert.deepEqual([a.$("#board-ask-modal"), a.aqui()], [null, "global-board#b"], `pasta ${pasta}`);
  }
  const b = await abrir({ nodes: [comLink({ folderId: "sumiu" })] }, [{ id: "global-board#b", name: "Alvo", folderId: "q" }]);
  await b.clicar("[data-badge]");
  await b.clicar('[data-answer=""]');
  assert.equal(b.aqui(), INICIO, "cancelar não leva");
});

test("nomes com código ou muito longos são só texto, e o link funciona", async () => {
  const mau = `<img src="x" onerror="alert(1)">${"x".repeat(150)}`, a = await abrir({ nodes: [bloco("n", 100, 100)] }, [{ id: "global-board#x", name: mau, folderId: "p" }, { id: "global-board#y", name: mau, folderId: "q" }]);
  a.escolher("n");
  a.B.runLinkAction("new");
  assert.equal(a.$$("img").length, 0);
  await a.clicar('#board-link-pop li[data-board="global-board#y"]');
  await a.clicar('[data-link-pop="ok"]');
  a.B.board.nodes[0].link.folderId = "sumiu";
  delete a.B.board.nodes[0].link.key;
  a.B.followLink(a.B.board.nodes[0]);
  assert.deepEqual([a.$$("[data-answer]").length, a.$$("img").length], [3, 0]);
  await a.clicar('[data-answer="global-board#y"]');
  assert.equal(a.aqui(), "global-board#y");
});

test("esconder ícone pela roda e pela faixa oculta o selo, mas link quebrado continua visível", async (t) => {
  const a = await abrir({ nodes: [comLink()] });
  fim(t, a);
  assert.equal(a.$$("[data-badge]").length, 1);
  a.escolher("n");
  a.B.handleRadialItemClick("link:badge");
  assert.deepEqual([a.elo().hideBadge, a.$$("[data-badge]").length], [true, 0]);
  // Link quebrado: o selo em vermelho reaparece mesmo com hideBadge ativo
  await a.B.deleteBoardFiles([ALVO]);
  a.B.refreshLinkBadges();
  assert.equal(a.$$("[data-badge]").filter((el) => el.classList.contains("is-broken")).length, 1);
  // Pela faixa Link dos blocos de C/C++, reativa o ícone normalmente
  const b = await abrir({ nodes: [comLink({ hideBadge: true })] }), menu = new El("div");
  fim(t, b);
  menu.id = "cpp-ctx-menu";
  menu.setAttribute("id", "cpp-ctx-menu");
  b.html.querySelector("body").append(menu);
  assert.equal(b.$$("[data-badge]").length, 0);
  b.escolher("n");
  b.B.addOrderStrip();
  assert.equal(menu.querySelector('[data-link="badge"]').getAttribute("aria-pressed"), "true");
  await b.clicar('[data-link="badge"]');
  assert.deepEqual([b.elo().hideBadge, b.$$("[data-badge]").length], [undefined, 1]);
});

test("preferência padrão nas Configurações gerais e da Lousa vale para novos links e preserva os editados", async (t) => {
  const a = await abrir({ nodes: [bloco("n", 100, 100), bloco("m", 400, 100)] });
  fim(t, a);
  const store = new Map();
  a.ctx.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  assert.equal(a.B.linkBadgeDefault, true);
  // Desliga pela configuração e confere persistência e sincronia entre os dois painéis
  const box = new El("div");
  a.B.renderSettings(box);
  assert.equal(box.querySelector("#app-board-link-badge").getAttribute("aria-checked"), "true");
  a.B.toggleLinkBadgeDefault();
  assert.equal(a.B.linkBadgeDefault, false);
  a.B.renderSettings(box);
  assert.equal(box.querySelector("#app-board-link-badge").getAttribute("aria-checked"), "false");
  a.B.linkBadgeDefault = true;
  a.B.loadPrefs();
  assert.equal(a.B.linkBadgeDefault, false, "salvou no localStorage");

  // Novo link criado pela janelinha nasce com o ícone oculto
  a.escolher("n");
  a.B.runLinkAction("new");
  await a.clicar(`#board-link-pop li[data-board="${ALVO}"]`);
  await a.clicar('[data-link-pop="ok"]');
  assert.deepEqual([a.elo("n").hideBadge, a.$$("[data-badge]").length], [true, 0]);

  // Pode ativar manualmente pelo botão e, ao trocar a lousa, a escolha fica preservada
  a.escolher("n");
  a.B.runLinkAction("badge");
  assert.deepEqual([a.elo("n").hideBadge, a.$$("[data-badge]").length], [undefined, 1]);
  a.B.runLinkAction("change");
  await a.clicar(`#board-link-pop li[data-board="${TERCEIRA}"]`);
  await a.clicar('[data-link-pop="ok"]');
  assert.deepEqual([a.elo("n").name, a.elo("n").hideBadge, a.$$("[data-badge]").length], ["Terceira", undefined, 1]);

  // Novo link criado escolhendo o ponto também nasce com ícone oculto quando padrão está desligado
  a.escolher("m");
  a.B.runLinkAction("new");
  await a.clicar(`#board-link-pop li[data-board="${ALVO}"]`);
  await a.clicar('[data-link-pop="point"]');
  await a.clicar('[data-pick="ok"]');
  assert.equal(a.elo("m").hideBadge, true);
  assert.equal(a.$$("[data-badge]").length, 1, "só o de n aparece");
});


/* ---------- arquivos ---------- */

test("o link vai no arquivo exportado e no backup, e volta igual", async () => {
  const a = await abrir({ nodes: [comLink(ponto(1, 2, 1.5))] }), { B, ctx } = a, quer = a.elo();
  const arquivo = JSON.stringify(await B.boardFilePayload(INICIO));
  const id = await B.importBoardFile({ name: "a.json", text: async () => arquivo });
  assert.deepEqual(plain(a.memoria[id].nodes[0].link), quer);
  const pacote = plain(await ctx.BoardIndex.pack(INICIO));
  assert.deepEqual(pacote.files[0].board.nodes[0].link, quer);
});

test("link estragado num arquivo não derruba a Lousa nem estraga a vista da outra", async () => {
  for (const view of [{}, "x", { x: 0, y: 0, zoom: 0 }, { x: "a", y: 1, zoom: 1 }, { x: 0, y: 0, zoom: 1e6 }, { x: 0, y: 0, zoom: -1 }]) {
    const a = await abrir({ nodes: [comLink({ view })] });
    await a.B.followLink(a.B.board.nodes[0]);
    const { panX, panY, zoom } = a.memoria[ALVO].viewport;
    assert.ok([panX, panY, zoom].every(Number.isFinite) && zoom > 0 && zoom <= 10, JSON.stringify(view));
  }
  for (const ruim of ["x", true, 5, [], { name: 5 }, { name: "" }]) {
    const a = await abrir({ nodes: [bloco("n", 100, 100, { link: ruim })] });
    await a.B.followLink(a.B.board.nodes[0]);
    assert.deepEqual([a.$$("[data-badge]").length, a.aqui(), a.$("#board-ask-modal")], [0, INICIO, null], JSON.stringify(ruim));
  }
});
