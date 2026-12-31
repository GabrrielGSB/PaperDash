// Arrastar listas: nada se abre no próprio lugar, o espaço vai para o lugar novo, Esc desiste e a borda rola o quadro.
//   node tests/quadro/movimento-das-listas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

// Um quadro de mentira: os elementos lado a lado, de 300 px
function openBoard() {
  const scroll = { kids: [], querySelector: () => null, querySelectorAll: (q) => (q.includes("placeholder") ? [] : scroll.kids.filter((k) => k.dataset.kanbanListId)) };
  const sync = () => scroll.kids.forEach((k, i) => Object.assign(k, { previousElementSibling: scroll.kids[i - 1] || null, nextElementSibling: scroll.kids[i + 1] || null }));
  const make = (id, gap = false) => {
    const el = {
      dataset: id ? { kanbanListId: id } : {}, style: {}, classList: { contains: (c) => gap && c === "kanban-list-drop-placeholder", add() {}, remove() { el.restored = true; }, toggle() {} },
      parentNode: null, closest: () => null,
      getBoundingClientRect: () => { const left = scroll.kids.indexOf(el) * 300; return { left, right: left + 300, width: 300, top: 0 }; },
      remove() { scroll.kids.splice(scroll.kids.indexOf(el), 1); el.parentNode = null; sync(); },
      cloneNode: () => make("", true)
    };
    return el;
  };
  scroll.insertBefore = (el, before) => { scroll.kids.splice(before ? scroll.kids.indexOf(before) : scroll.kids.length, 0, el); el.parentNode = scroll; sync(); };
  Object.defineProperty(scroll, "lastElementChild", { get: () => scroll.kids.at(-1) || null });
  const columns = ["a", "b", "c"].map((id) => make(id));
  columns.forEach((el) => scroll.insertBefore(el, null));
  const ctx = vm.createContext({
    KanbanBoard: { kanban: { lists: ["a", "b", "c"].map((id) => ({ id })) }, canMoveCards: () => false }, Date,
    document: { getElementById: () => scroll, body: { classList: { remove() {} } } }
  });
  ctx.window = { addEventListener() {} };
  for (const file of ["kanban-drag.js", "kanban-list-motion.js"]) vm.runInContext(readFileSync(new URL(`js/modulos/quadro/${file}`, root), "utf8"), ctx);
  const board = ctx.KanbanBoard;
  board.canMoveCards = () => false;
  const st = { kind: "list", id: "a", active: true, sourceEl: columns[0], placeholderEl: make("", true) };
  const layout = () => scroll.kids.map((k) => k.dataset.kanbanListId || "_").join("");
  return { board, st, layout, columns };
}

test("no próprio lugar nada se abre; o espaço só aparece no lugar novo, e some ao voltar", () => {
  const { board, st, layout } = openBoard();
  board.updateListDropTarget(st, 100);
  assert.equal(layout(), "abc");
  assert.equal(st.beforeListId, undefined);
  board.updateListDropTarget(st, 700);
  assert.equal(layout(), "ab_c");
  assert.equal(st.beforeListId, "c");
  board.updateListDropTarget(st, 2000);
  assert.equal(layout(), "abc_", "um só, no lugar novo");
  board.updateListDropTarget(st, 100);
  assert.equal(layout(), "abc");
});

test("desistir fecha o espaço e devolve a lista, sem mudar a ordem", () => {
  const { board, st, layout, columns } = openBoard();
  board.updateListDropTarget(st, 700);
  board._dragState = st;
  assert.equal(board.cancelListDrag(), true);
  assert.equal(layout(), "abc");
  assert.equal(columns[0].restored, true);
  assert.equal(board._dragState, null);
  assert.equal(board.cancelListDrag(), false, "sem arraste, o Esc segue para os outros");
});

test("perto da borda o quadro rola, cada vez mais rápido", () => {
  const { board } = openBoard();
  const speed = (x) => board.listAutoScrollSpeed({ left: 0, right: 1000 }, x, 80);
  assert.equal(speed(500), 0);
  assert.ok(speed(960) > 0 && speed(995) > speed(960) && speed(30) < 0);
  assert.equal(speed(5000), 900);
});
