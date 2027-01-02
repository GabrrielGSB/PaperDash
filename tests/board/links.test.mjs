// Links entre lousas: o que fica guardado no elemento, achar a lousa pelo nome e ir e voltar
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa } from "./carga.mjs";

const plain = (v) => JSON.parse(JSON.stringify(v));
const node = (id, extra) => ({ id, type: "rect", x: 0, y: 0, w: 100, h: 60, ...extra });
function setup() {
  const { B, ctx } = abrirLousa(), BI = B.constructor && ctx.BoardIndex;
  const index = { files: [{ id: "global-board", name: "Início", folderId: null }, { id: "global-board#a", name: "Alvo", folderId: "p" }], folders: [{ id: "p", name: "Pasta", parentId: null }, { id: "q", name: "Outra", parentId: "p" }], current: "global-board" };
  BI.write(index);
  B.board = { board_id: "global-board", viewport: { panX: 10, panY: 20, zoom: 1 }, nodes: [node("n"), node("m", { groupId: "g" }), node("o", { groupId: "g" })], arrows: [], strokes: [], cadShapes: [], animations: [] };
  B.renderNodesAndSvg();
  return { B, ctx, index };
}
const pick = (B, ...ids) => { B.selectedItems = ids.map((id) => ({ kind: "node", id })); };

test("o link fica no elemento (no grupo, em todos), entra no Desfazer e pode ser tirado", (t) => {
  const { B } = setup();
  t.after(() => B.resetHistory());
  pick(B, "m");
  assert.ok(B.setSelectionLink({ name: "Alvo", folderId: "p", view: { x: 10.4, y: 20.6, zoom: 0.51234 }, lixo: 1 }));
  assert.deepEqual(plain(B.board.nodes.map((n) => n.link || null)), [null, { name: "Alvo", folderId: "p", view: { x: 10, y: 21, zoom: 0.512 } }, { name: "Alvo", folderId: "p", view: { x: 10, y: 21, zoom: 0.512 } }]);
  B.undo();
  assert.ok(!B.board.nodes.some((n) => n.link));
  B.redo();
  pick(B, "m");
  assert.equal(B.selectionLink().name, "Alvo");
  assert.ok(B.setSelectionLink(null));
  assert.ok(!B.board.nodes.some((n) => n.link));
});

test("a lousa é achada pelo nome: mudar de pasta não quebra, renomear quebra, e nomes iguais perguntam", () => {
  const { B, ctx, index } = setup();
  const link = { name: "Alvo", folderId: "p" }, achadas = () => plain(B.resolveLink(link).map((f) => f.id));
  assert.deepEqual(achadas(), ["global-board#a"]);
  index.files[1].folderId = "q";
  assert.deepEqual(achadas(), ["global-board#a"], "foi para outra pasta");
  assert.equal(B.boardFolderPath("q"), "Pasta / Outra");
  ctx.BoardIndex.write({ ...index, files: [...index.files, { id: "global-board#b", name: "Alvo", folderId: "p" }] });
  assert.deepEqual(achadas(), ["global-board#b"], "a da pasta do link");
  ctx.BoardIndex.write({ ...index, files: [index.files[0], { id: "global-board#b", name: "Alvo", folderId: null }, { id: "global-board#c", name: "Alvo", folderId: "q" }] });
  assert.equal(achadas().length, 2);
  ctx.BoardIndex.write({ ...index, files: [index.files[0], { id: "global-board#a", name: "Novo nome", folderId: "p" }] });
  assert.deepEqual(achadas(), []);
  assert.deepEqual(plain(B.linkableBoards("novo").map((f) => [f.name, f.path])), [["Novo nome", "Pasta"]]);
});

test("seguir o link leva ao ponto guardado, atualiza a pasta e Voltar devolve a lousa e o lugar de antes", async () => {
  const { B, ctx, index } = setup();
  // Sem banco: trocar de lousa é trocar o que está aberto
  B.openBoardFile = async (id) => { ctx.BoardIndex.write({ ...index, current: id }); B.board = { board_id: id, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [] }; };
  const [n] = B.board.nodes;
  n.link = { name: "Alvo", folderId: null, view: { x: 100, y: 50, zoom: 2 } };
  await B.followLink(n);
  assert.equal(B.getBoardId(), "global-board#a");
  assert.deepEqual(plain(B.currentView()), { x: 100, y: 50, zoom: 2 });
  assert.equal(n.link.folderId, "p", "a lousa tinha mudado de pasta");
  await B.goBackFromLink();
  assert.deepEqual([B.getBoardId(), plain(B.board.viewport)], ["global-board", { panX: 10, panY: 20, zoom: 1 }]);
  assert.equal(B.linkTrail().length, 0);
});

test("escolher o ponto: concluir cria o link com o centro e o zoom; cancelar volta sem criar", async (t) => {
  const { B, ctx, index } = setup(), origem = B.board;
  t.after(() => B.resetHistory());
  B.openBoardFile = async (id) => { ctx.BoardIndex.write({ ...index, current: id }); B.board = id === "global-board" ? origem : { board_id: id, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [] }; };
  B.mountLinkPick = () => {};
  const escolher = async (concluir) => {
    B.selectedItems = [{ kind: "node", id: "n" }];
    B._linkPop = { chosen: "global-board#a", view: null, ids: [...B.selectedItems], stop: new AbortController(), el: { remove() {} } };
    await B.startLinkPick();
    assert.equal(B.getBoardId(), "global-board#a");
    B.showView({ x: 300, y: 200, zoom: 0.5 });
    await B.finishLinkPick(concluir);
    assert.equal(B.getBoardId(), "global-board");
    return origem.nodes[0].link;
  };
  assert.equal(await escolher(false), undefined);
  assert.deepEqual(plain(await escolher(true)), { name: "Alvo", folderId: "p", key: "#a", view: { x: 300, y: 200, zoom: 0.5 } });
});

test("a roda oferece o link: criar, o submenu de quem já tem, e vários soltos pedem para agrupar", () => {
  const { B } = setup();
  const item = () => B.linkMenuItem();
  pick(B, "n");
  assert.equal(item().id, "link:new");
  pick(B, "n", "m");
  assert.deepEqual([item().disabled, item().label], [true, "Link: agrupe primeiro"]);
  pick(B, "m");
  B.board.nodes.find((n) => n.id === "m").link = { name: "Alvo" };
  pick(B, "m", "o");
  assert.equal(item().id, "page:link", "o grupo inteiro é um link só");
  assert.deepEqual(plain(B.linkPageItems().slice(0, 5).map((i) => i.id)), ["link:go", "link:change", "link:point", "link:badge", "link:remove"]);
  assert.equal(B.linkedBoxes().length, 1, "um selo por grupo");
});

test("num subfluxo, o link criado escolhendo o ponto vai no bloco certo, e o nível volta", async (t) => {
  const { B, ctx, index } = setup();
  t.after(() => B.resetHistory());
  B.board.nodes = [node("g", { type: "cpp-group", groupName: "G", innerNodes: [node("i")], innerArrows: [] })];
  const origem = B.board;
  // Sem banco: sair da lousa volta ao primeiro nível, como de verdade
  B.openBoardFile = async (id) => { while (B._groupStack.length) B.exitCppGroupLevel(0); ctx.BoardIndex.write({ ...index, current: id }); B.board = id === "global-board" ? origem : { board_id: id, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [] }; };
  B.mountLinkPick = () => {};
  B._groupStack = [];
  B.enterCppGroup("g");
  B.selectedItems = [{ kind: "node", id: "i" }];
  B._linkPop = { chosen: "global-board#a", view: null, ids: [...B.selectedItems], stop: new AbortController(), el: { remove() {} } };
  await B.startLinkPick();
  await B.finishLinkPick(true);
  assert.equal(B._groupStack.length, 1);
  assert.equal(B.nodeById("i").link?.name, "Alvo");
});

test("ponto estragado é ignorado, link sem nome não vale, e o grupo inteiro segue o link de um", () => {
  const { B } = setup();
  assert.equal(B.cleanLink({ name: "Alvo", view: { x: 0, y: 0, zoom: 1e6 } }).view, undefined);
  assert.equal(B.cleanLink({ name: "Alvo", hideBadge: "sim" }).hideBadge, undefined);
  assert.equal(B.cleanLink({ name: "Alvo", hideBadge: false }).hideBadge, undefined);
  assert.equal(B.cleanLink({ name: "Alvo", hideBadge: true }).hideBadge, true);
  assert.equal(B.linkOf({ link: "x" }), null);
  assert.equal(B.cleanLink({ name: "x".repeat(200) }).name.length, 200);
  B.board.nodes.find((n) => n.id === "m").link = { name: "Alvo" };
  assert.equal(B.linkOf(B.board.nodes.find((n) => n.id === "o")).name, "Alvo");
});

test("esconder e mostrar o ícone do link entra no Desfazer, vale no grupo e atualiza o item do menu", (t) => {
  const { B } = setup();
  t.after(() => B.resetHistory());
  pick(B, "m");
  B.setSelectionLink({ name: "Alvo", folderId: "p" });
  const itemBadge = () => B.linkPageItems().find((i) => i.id === "link:badge");
  assert.deepEqual([itemBadge().label, !!itemBadge().active], ["Esconder ícone", false]);
  B.runLinkAction("badge");
  assert.deepEqual(B.board.nodes.slice(1).map((n) => !!n.link?.hideBadge), [true, true]);
  assert.deepEqual([itemBadge().label, !!itemBadge().active], ["Mostrar ícone", true]);
  B.undo();
  assert.deepEqual(B.board.nodes.slice(1).map((n) => !!n.link?.hideBadge), [false, false]);
  B.redo();
  assert.deepEqual(B.board.nodes.slice(1).map((n) => !!n.link?.hideBadge), [true, true]);
  pick(B, "m"); // desfazer e refazer limpam a seleção
  B.runLinkAction("badge");
  assert.deepEqual(B.board.nodes.slice(1).map((n) => n.link?.hideBadge), [undefined, undefined]);
});
