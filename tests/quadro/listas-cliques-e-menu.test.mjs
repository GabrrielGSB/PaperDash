// Dois cliques minimizam e abrem a lista, um só seleciona; e o menu das listas, com o que vem oculto e o que a pessoa arruma.
//   node tests/quadro/listas-cliques-e-menu.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function openBoard(prefs = {}) {
  const storage = new Map(Object.entries(prefs));
  let editor = null;
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast() {},
    openModal() {}, closeModal() {}, ProjectContent: { register() {} },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String,
    RadialMenuEditor: { open: (adapter) => { editor = adapter; } }
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {}, syncArchiveButton() {} });
  board.loadPrefs();
  board.kanban = board.normalizeRecord({ lists: ["a", "b", "c"].map((id) => ({ id, title: id })), cards: [] }, "global");
  // Um clique na lista "b"; over diz em que ele caiu, além da própria lista
  const click = (detail, over = []) => {
    const column = { dataset: { kanbanListId: "b" }, closest: () => null };
    const hits = new Set(["#kanban-board-scroll", "#kanban-board-scroll [data-kanban-list-id]", ".kanban-column[data-kanban-list-id]", ...over]);
    board.onBoardClickCapture({ detail, target: { closest: (q) => (q.split(", ").some((s) => hits.has(s)) || hits.has(q) ? column : null) }, preventDefault() {}, stopPropagation() {} });
  };
  const b = () => board.kanban.lists[1];
  const menu = () => board.arrangeListMenu(board.listMenuActions(["b"], "b", () => {})).map((a) => a.id).join(" ");
  return { board, click, b, menu, storage, editor: () => editor };
}

test("um clique só seleciona; dois no corpo da lista minimizam", () => {
  const { board, click, b } = openBoard();
  click(1);
  assert.equal([...board.selectedListIds].join(), "b");
  assert.equal(!!b().minimized, false);
  click(2);
  assert.equal(b().minimized, true);
});

test("dois cliques em um botão ou cartão não minimizam", () => {
  for (const over of [["button"], [".kanban-card"]]) {
    const { click, b } = openBoard();
    click(2, over);
    assert.equal(!!b().minimized, false, over[0]);
  }
});

test("a minimizada é selecionada com um clique e abre com dois", () => {
  const { board, click, b } = openBoard();
  b().minimized = true;
  click(1, [".kanban-list-mini", "button"]);
  board.onListMiniClick({ detail: 1 }, "b");
  assert.equal([...board.selectedListIds].join(), "b");
  assert.equal(b().minimized, true);
  board.onListMiniClick({ detail: 2 }, "b");
  assert.equal(!!b().minimized, false);
});

test("minimizar e mover vêm ocultos, e abrir a minimizada continua no menu", () => {
  const { menu, b } = openBoard();
  assert.equal(menu(), "page:pintar renomear cartao novos-cartoes novos-checklist arquivar excluir-lista");
  b().minimized = true;
  assert.equal(menu(), "page:pintar renomear cartao novos-cartoes novos-checklist expandir-lista arquivar excluir-lista");
});

test("o editor traz as opções de volta, e a escolha é lembrada", () => {
  const { board, menu, storage, editor } = openBoard();
  board.openListMenuEditor();
  const items = editor().loadConfig().sections.main.items;
  editor().saveConfig({ sections: { main: { items: ["esquerda", ...items.filter((id) => id !== "renomear"), "minimizar"] } }, shortcuts: {} });
  assert.equal(menu(), "esquerda page:pintar cartao novos-cartoes novos-checklist arquivar excluir-lista minimizar");
  const again = openBoard(Object.fromEntries(storage));
  assert.equal(again.menu(), "esquerda page:pintar cartao novos-cartoes novos-checklist arquivar excluir-lista minimizar");
});

test("na roda, as cores do conta-gotas vêm antes do +, dá para apagar, e as que sobram ficam no segurar", () => {
  const stored = (n) => ({ "paperdash-cores-recentes": JSON.stringify(Array.from({ length: n }, (_, i) => `#0000${i}${i}`)) });
  const wheel = (board) => {
    let page = [];
    const show = (actions) => { page = actions; };
    board.showColorWheel({ title: "t", current: () => "", apply() {}, clearable: true }, show);
    return { ids: () => page.map((a) => a.id), find: (id) => page.find((a) => a.id === id) };
  };
  const few = openBoard(stored(2));
  few.board.saveGroupPalette(["#111111"]);
  const menu = wheel(few.board);
  assert.deepEqual([...menu.ids()], ["sem-cor", "cor:#111111", "cor:#000011", "cor:#000000", "nova-cor"], "a mais nova logo antes do +");
  menu.find("cor:#000000").hold();
  menu.find("apagar:#000000").run();
  assert.deepEqual([...menu.ids()], ["sem-cor", "cor:#111111", "cor:#000011", "nova-cor"]);

  const many = openBoard(stored(8));
  many.board.saveGroupPalette(Array.from({ length: 10 }, (_, i) => `#aaaa${i}${i}`));
  const full = wheel(many.board);
  assert.equal(full.ids().length, 14);
});

test("cada lista pode pôr os novos cartões em outro lugar, e o mesmo item desfaz a exceção", () => {
  const { board, b } = openBoard();
  const item = () => board.listMenuActions(["b"], "b", () => {}).find((a) => a.id === "novos-cartoes");
  assert.equal(item().label, "Novos cartões em cima");
  item().run();
  assert.equal(b().newCardsOnTop, true);
  assert.equal(board.insertNewCards("b", [{ id: "n", listId: "b" }]), true);
  assert.equal(board.insertNewCards("a", [{ id: "m", listId: "a" }]), false, "as outras seguem o quadro");
  const copy = board.readBoardFiles(JSON.stringify(board.buildBoardFile())).files[0].board;
  assert.equal(copy.lists[1].newCardsOnTop, true);
  assert.equal(item().label, "Novos cartões embaixo");
  item().run();
  assert.equal("newCardsOnTop" in b(), false);
  board.newCardsOnTop = true;
  assert.equal(board.newCardsGoOnTop(b()), true, "sem exceção, acompanha o geral");
});

test("a lista pode fazer os cartões novos nascerem sem checklist, sem mexer nos que existem", () => {
  const { board, b } = openBoard();
  const item = () => board.listMenuActions(["b"], "b", () => {}).find((a) => a.id === "novos-checklist");
  board.kanban.cards.push({ id: "velho", listId: "b", order: 0 });
  assert.equal(item().label, "Novos cartões sem checklist");
  item().run();
  board.insertNewCards("b", [{ id: "n", listId: "b" }]);
  board.insertNewCards("a", [{ id: "m", listId: "a" }]);
  const card = (id) => board.kanban.cards.find((c) => c.id === id);
  assert.deepEqual(["velho", "n", "m"].map((id) => !!card(id).checklistHidden), [false, true, false]);
  const copy = board.readBoardFiles(JSON.stringify(board.buildBoardFile())).files[0].board;
  assert.equal(copy.lists[1].hideChecklistNew, true);
  assert.equal(item().label, "Novos cartões com checklist");
  item().run();
  assert.equal("hideChecklistNew" in b(), false);
});
