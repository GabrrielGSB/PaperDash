// Cartões selecionados no Quadro: Ctrl e clique, o menu circular, mover, excluir e desfazer vários de uma vez.
//   node tests/quadro/cartoes-selecionados.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function openBoard() {
  const btn = { focus() {} }, text = {};
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast() {},
    openModal() {}, closeModal() {}, localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: (id) => (id === "confirm-modal-btn" ? btn : id === "confirm-modal-text" ? text : null) },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {}, closeCardWindow() {}, syncArchiveButton() {} });
  const card = (id, listId, order, parentId = null) => ({ id, title: id, listId, order, parentId });
  board.kanban = board.normalizeRecord({
    lists: ["a", "b", "c"].map((id) => ({ id, title: id })),
    cards: [card("x", "a", 0), card("p", "a", 1), card("f", "a", 0, "p"), card("g", "a", 1, "p"), card("y", "a", 2), card("z", "b", 0)]
  }, "global");
  const show = () => board.kanban.lists.map((l) => `${l.id}:${board.getListCards(l.id, false).map((c) => {
    const kids = board.getGroupChildren(c.id).map((k) => k.id).join(" ");
    return ` ${c.id}${kids && `(${kids})`}`;
  }).join("")}`).join(" | ");
  // Um clique em um cartão, ou na lista fora dele
  const click = (listId, cardId, ctrlKey = false) => {
    const el = { "[data-kanban-card-id]": cardId && { dataset: { kanbanCardId: cardId } }, ".kanban-card, .kanban-set.is-collapsed": cardId && {}, "#kanban-board-scroll": {},
      "#kanban-board-scroll [data-kanban-list-id]": { dataset: { kanbanListId: listId }, closest: () => null } };
    let stopped = false;
    board.onBoardClickCapture({ ctrlKey, target: { closest: (q) => el[q] || null }, preventDefault() {}, stopPropagation: () => { stopped = true; } });
    return stopped;
  };
  const state = () => `${[...board.selectedListIds].join(" ")} / ${[...board.selectedCardIds].join(" ")}`;
  return { board, btn, text, show, click, state };
}

test("Ctrl e clique seleciona o cartão, e não a lista", () => {
  const { click, state } = openBoard();
  assert.equal(click("a", "x", true), true, "e não abre o cartão");
  click("b", "z", true);
  assert.equal(state(), " / x z");
  click("a", "x", true);
  assert.equal(state(), " / z", "de novo, tira da seleção");
  click("b", null, true);
  assert.equal(state(), "b / ", "fora do cartão, é a lista, e a seleção de cartões acaba");
  click("a", "x", true);
  assert.equal(state(), " / x");
  assert.equal(click("a", "y"), false);
  assert.equal(state(), " / ", "um clique comum limpa");
});

test("Delete exclui os selecionados juntos, e um Ctrl+Z devolve todos", () => {
  const { board, btn, text, show, click } = openBoard();
  const start = show();
  const run = (...ids) => {
    ids.forEach((id) => click("a", id, true));
    board.onDeleteKey({ key: "Delete", target: {}, preventDefault() {} });
    btn.onclick();
  };
  run("x", "p", "f", "z");
  assert.equal(text.textContent, 'Excluir 4 cartões: "x", "p", "f", "z"? O cartão agrupado virará um cartão normal.');
  assert.equal(show(), "a: g y | b: | c:");
  assert.equal(board.selectedCardIds.size, 0);
  board.undoDeletion();
  assert.equal(show(), start);
  run("p");
  assert.equal(show(), "a: x f g y | b: z | c:");
  board.undoDeletion();
  assert.equal(show(), start);
});

test("o menu do cartão, de um e de vários", () => {
  const { board, show } = openBoard();
  const ids = (...cards) => board.cardMenuActions(cards).map((a) => a.id).join(" ");
  const run = (id, ...cards) => board.cardMenuActions(cards).find((a) => a.id === id).run();
  assert.equal(ids("x"), "abrir renomear duplicar direita excluir");
  assert.equal(ids("f"), "abrir renomear duplicar desagrupar direita excluir");
  assert.equal(ids("x", "z"), "direita limpar-selecao excluir");
  run("direita", "x", "p", "f", "z");
  assert.equal(show(), "a: y | b: x p(f g) | c: z", "o agrupado segue com o grupo");
  run("desagrupar", "f");
  assert.equal(show(), "a: y | b: x p(g) f | c: z");
  run("duplicar", "x");
  assert.equal(board.getListCards("b", false).map((c) => c.title).join(), "x,x (cópia),p,f");
});
