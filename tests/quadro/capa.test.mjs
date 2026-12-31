// As cores da capa: cinco iniciais, as criadas e as do conta-gotas em uma lista só; apagar não muda o cartão que usa a cor.
//   node tests/quadro/capa.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function openBoard(storage = new Map([["paperdash-cores-recentes", '["#123456","#ef4444"]']])) {
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, showToast() {}, openModal() {}, closeModal() {}, ProjectContent: { register() {} },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  board.loadPrefs();
  board.kanban = board.normalizeRecord({
    lists: [{ id: "a", title: "a" }],
    coverPalette: [{ id: "indigo", label: "Índigo", hex: "#6366f1" }, { id: "minha", label: "Minha", hex: "#abcdef" }],
    cards: [{ id: "c", listId: "a", order: 0, coverColor: "minha" }, { id: "d", listId: "a", order: 1, coverColor: "indigo" }]
  }, "global");
  return board;
}

const hexes = (board) => board.coverColors().map((c) => c.hex).join(" ");
const fixed = "#000000 #ffffff #ef4444 #22c55e #3b82f6";

test("a lista tem as cinco iniciais, as guardadas e as do conta-gotas, sem repetir", () => {
  const board = openBoard();
  assert.equal(hexes(board), `${fixed} #abcdef #123456`);
  assert.equal(board.getCoverHex("indigo"), "#6366f1", "a capa antiga continua com a cor");
  board.addCoverColor("#FEDCBA");
  assert.equal(hexes(board), `${fixed} #abcdef #fedcba #123456`);
});

test("apagar tira da lista e deixa o cartão com a cor", () => {
  const board = openBoard();
  board.deleteCoverColor("#abcdef");
  board.deleteCoverColor("#123456");
  assert.equal(hexes(board), fixed);
  assert.equal(board.kanban.cards[0].coverColor, "#abcdef");
});

test("uma cor inicial também se apaga, não volta ao reabrir, e criada de novo volta", () => {
  const storage = new Map();
  const board = openBoard(storage);
  board.kanban.cards[0].coverColor = "#ef4444";
  board.deleteCoverColor("#ef4444");
  assert.equal(board.kanban.cards[0].coverColor, "#ef4444");
  const again = openBoard(storage);
  assert.ok(!hexes(again).includes("#ef4444"));
  again.addCoverColor("#ef4444");
  assert.ok(hexes(again).startsWith(fixed));
});
