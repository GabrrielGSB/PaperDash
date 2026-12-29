// O Ctrl+Z do Quadro: devolve listas, grupos e cartões excluídos, até 10 vezes, sem perder o que mudou depois.
//   node tests/quadro/desfazer.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

// cards: "a: x y(f g)" = lista a, com x e y; f e g agrupados em y
function openBoard(...rows) {
  const toasts = [], btn = { focus() {} };
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast: (m) => toasts.push(m),
    openModal() {}, closeModal() {}, localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: (id) => (id === "confirm-modal-btn" ? btn : id === "confirm-modal-text" ? {} : null) },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard, lists = [], cards = [];
  for (const row of rows) {
    const [id, text] = row.split(":");
    lists.push({ id, title: id });
    [...text.matchAll(/(\w+)(?:\(([^)]*)\))?/g)].forEach(([, card, kids], order) => {
      cards.push({ id: card, title: card, listId: id, order });
      (kids || "").split(" ").filter(Boolean).forEach((kid, i) => cards.push({ id: kid, title: kid, listId: id, parentId: card, order: i }));
    });
  }
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {}, closeCardWindow() {}, syncArchiveButton() {} });
  board.kanban = board.normalizeRecord({ lists, cards }, "global");
  const show = () => board.kanban.lists.map((l) => `${l.id}:${board.getListCards(l.id, false).map((c) => {
    const kids = board.getGroupChildren(c.id).map((k) => k.id).join(" ");
    return ` ${c.id}${kids && `(${kids})`}`;
  }).join("")}`).join(" | ");
  const erase = (ask) => { ask(); btn.onclick(); };
  return {
    board, toasts, show,
    cut: (...ids) => erase(() => board.promptDeleteLists(ids)), clear: (id) => erase(() => board.promptClearList(id)),
    card: (id) => erase(() => board.promptDeleteCards([id])), burn: (id) => erase(() => board.promptDeleteArchived(id)),
    undo: (extra = {}) => { board.onUndoKey({ key: "z", ctrlKey: true, target: {}, preventDefault() {}, ...extra }); return toasts.at(-1); }
  };
}
const NOTHING = "Nenhum estado à retornar.";

test("listas excluídas juntas voltam de uma vez, no lugar e com os cartões", () => {
  const { show, cut, undo } = openBoard("a: x y(f g)", "b:", "c: z", "d:");
  const start = show();
  cut("a", "c");
  assert.equal(show(), "b: | d:");
  assert.equal(undo(), "2 listas de volta.");
  assert.equal(show(), start);
  assert.equal(undo(), NOTHING);
});

test("o cartão volta à posição dele, e o pai recupera os agrupados", () => {
  const { show, card, clear, undo, board } = openBoard("a: x y(f g) z", "b: w");
  const start = show();
  card("y");
  assert.equal(show(), "a: x f g z | b: w");
  assert.equal(undo(), 'Cartão "y" de volta.');
  assert.equal(show(), start);
  card("f");
  undo();
  assert.equal(show(), start, "o agrupado volta para dentro do grupo");
  clear("a");
  board.moveCardToPosition("w", "a", 0);
  undo();
  assert.equal(show(), "a: x y(f g) z w | b:", "o que entrou depois não se perde");
});

test("são 10 passos, do mais novo ao mais antigo", () => {
  const { show, card, undo, toasts } = openBoard("a: c1 c2 c3 c4 c5 c6 c7 c8 c9 c10 c11 c12");
  for (let i = 1; i <= 12; i++) card(`c${i}`);
  assert.equal(show(), "a:");
  for (let i = 12; i >= 3; i--) assert.equal(undo(), `Cartão "c${i}" de volta.`);
  assert.equal(undo(), NOTHING);
  assert.equal(show(), "a: c3 c4 c5 c6 c7 c8 c9 c10 c11 c12");
  const count = toasts.length;
  undo({ target: { closest: () => ({}) } });
  assert.equal(toasts.length, count, "digitando, o Ctrl+Z é do campo");
});

test("o grupo de listas é refeito, com a pai no posto e recolhido como estava", () => {
  const { board, cut, undo } = openBoard("a:", "b:", "c:", "d:");
  const picture = () => JSON.stringify([board.kanban.listGroups, board.listBlocks().map((b) => [b.collapsed, b.lists.map((l) => l.id)])]);
  board.stackLists("a", "b");
  board.stackLists("c", "a");
  const start = picture(), parent = board.kanban.listGroups[0].parentId;
  cut(parent);
  undo();
  assert.equal(picture(), start, "volta a lista pai");
  cut(...board.kanban.listGroups[0] && board.kanban.lists.filter((l) => l.groupId).map((l) => l.id).slice(0, 2));
  assert.equal(board.kanban.listGroups.length, 0, "com uma só, o grupo acaba");
  undo();
  assert.equal(picture(), start);
  cut(...board.kanban.lists.filter((l) => l.groupId).map((l) => l.id));
  undo();
  assert.equal(picture(), start, "volta o grupo inteiro");
});

test("listas arquivadas, e trocar de quadro esquece as exclusões", async () => {
  const { board, show, card, burn, undo } = openBoard("a: x y", "b:");
  card("x");
  board.archiveLists(["a"]);
  burn("a");
  assert.equal(undo(), 'Lista arquivada "a" de volta.');
  assert.equal(undo(), 'Cartão "x" de volta.', "a lista dele está arquivada: volta para dentro dela");
  assert.equal(board.kanban.archived[0].cards.length, 2);
  board.restoreLists(["a"]);
  assert.match(show(), /^a: .*x/);
  card("x");
  await board.loadForCurrentContext();
  assert.equal(undo(), NOTHING);
});
