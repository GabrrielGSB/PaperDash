// Reordenação de itens da checklist na janela do cartão: mover por índice, teclado, arrasto com ponteiro e persistência ao salvar.
//   node tests/quadro/checklist.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    toggle: (c, force) => {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      return on;
    },
    contains: (c) => set.has(c)
  };
}

function makeRowEl(id, top, height = 40) {
  const el = {
    dataset: { chkId: id },
    style: {},
    classList: makeClassList(["kb-chk-row"]),
    _top: top,
    _height: height,
    parentNode: null,
    getBoundingClientRect() {
      return { left: 20, top: this._top, width: 320, height: this._height, bottom: this._top + this._height };
    },
    closest(sel) {
      return sel === ".kb-chk-row" ? this : null;
    },
    querySelector() { return null; },
    cloneNode() {
      return {
        style: {},
        classList: makeClassList(["kb-chk-row"]),
        querySelector: () => null,
        remove() { this.removed = true; }
      };
    }
  };
  return el;
}

function openBoard() {
  const winListeners = new Map();
  const docListeners = new Map();
  const focused = [];
  const rows = [];
  const host = {
    innerHTML: "",
    classList: makeClassList(),
    parentElement: { classList: makeClassList() },
    children: rows,
    closest() { return null; },
    querySelectorAll(sel) {
      return sel === ".kb-chk-row" ? [...rows] : [];
    },
    insertBefore(node, ref) {
      const cur = rows.indexOf(node);
      if (cur >= 0) rows.splice(cur, 1);
      const pos = ref ? rows.indexOf(ref) : rows.length;
      rows.splice(pos < 0 ? rows.length : pos, 0, node);
      rows.forEach((r, i) => { r._top = i * 46; });
    },
    appendChild(node) {
      this.insertBefore(node, null);
    }
  };
  const body = {
    style: {},
    classList: makeClassList(),
    appended: [],
    appendChild(node) { this.appended.push(node); }
  };
  const elements = {
    "kanban-card-chk-list": host,
    "kanban-card-chk-progress": { style: {}, classList: makeClassList() },
    "kanban-card-chk-text": { textContent: "" },
    "kanban-card-title-input": { value: "Cartão teste", focus() {} },
    "kanban-card-desc-input": { value: "" }
  };

  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date,
    showToast() {}, openModal() {}, closeModal() {},
    ProjectContent: { register() {} },
    ColorPicker: { close() {}, isOpen: false },
    matchMedia: () => ({ matches: true }),
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    document: {
      body,
      addEventListener(type, fn) {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll(sel) {
        if (sel === "#kanban-card-chk-list .kb-chk-handle" || sel === "#kanban-card-chk-list .kb-chk-text") {
          return ctx.KanbanBoard.modalChecklist.map((item, i) => ({
            focus() { focused.push({ sel, idx: i, id: item.id }); },
            closest() { return { scrollIntoView() {} }; }
          }));
        }
        return [];
      }
    },
    APP: { kanbanMemory: {}, activeTab: "quadro" },
    DB: { available: false },
    escapeHtml: String
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) {
    vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  }
  const board = ctx.KanbanBoard;
  board.scheduleSave = () => {};
  board.renderBoardColumns = () => {};
  board.closeCardWindow = () => {};
  board.saveModalCardLink = () => {};
  board.syncFilterMenusUI = () => {};
  board.kanban = board.normalizeRecord({
    lists: [{ id: "l1", title: "A fazer" }],
    cards: [{
      id: "c1",
      listId: "l1",
      order: 0,
      title: "Cartão teste",
      checklist: [
        { id: "k1", text: "Primeiro", done: false },
        { id: "k2", text: "Segundo", done: true },
        { id: "k3", text: "Terceiro", done: false }
      ]
    }]
  }, "global");
  board.editingCardId = "c1";
  board.modalChecklist = board.kanban.cards[0].checklist.map(i => ({ ...i }));
  board.modalLabelIds = new Set();
  board.borrowedLabels = [];
  return { board, host, rows, body, winListeners, docListeners, focused };
}

test("moveChecklistItem reordena itens e ignora movimentos sem mudança", () => {
  const { board } = openBoard();
  assert.equal(board.moveChecklistItem(0, 2), true);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k2", "k3", "k1"]);

  assert.equal(board.moveChecklistItem(2, 0), true);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k1", "k2", "k3"]);

  assert.equal(board.moveChecklistItem(1, 1), false);
  assert.equal(board.moveChecklistItem(0, -5), false);
});

test("teclado na alça e Alt+Seta no texto reordenam mantendo o foco", () => {
  const { board, focused } = openBoard();
  let prevented = 0;
  const ev = (key, extra = {}) => ({ key, preventDefault() { prevented++; }, ...extra });

  board.onChecklistHandleKeyDown(ev("ArrowDown"), 0);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k2", "k1", "k3"]);
  assert.equal(focused.at(-1).id, "k1");

  board.onChecklistHandleKeyDown(ev("End"), 0);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k1", "k3", "k2"]);

  board.onChecklistHandleKeyDown(ev("Home"), 2);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k2", "k1", "k3"]);

  board.onChecklistItemKeyDown(ev("ArrowUp", { altKey: true }), 2);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k2", "k3", "k1"]);
  assert.equal(focused.at(-1).sel, "#kanban-card-chk-list .kb-chk-text");
  assert.equal(focused.at(-1).id, "k3");
  assert.equal(prevented, 4);
});

test("arrasto com ponteiro move o item ao soltar e salva a nova ordem no cartão", () => {
  const { board, rows, winListeners } = openBoard();
  rows.push(makeRowEl("k1", 0), makeRowEl("k2", 46), makeRowEl("k3", 92));
  const handle = { closest: (s) => (s === ".kb-chk-row" ? rows[0] : null), focus() {} };

  board.startChecklistDrag({
    pointerId: 7, pointerType: "mouse", button: 0,
    clientX: 30, clientY: 20, currentTarget: handle, preventDefault() {}
  }, 0);

  for (const fn of [...(winListeners.get("pointermove") || [])]) {
    fn({ pointerId: 7, clientX: 30, clientY: 118, preventDefault() {} });
  }
  for (const fn of [...(winListeners.get("pointerup") || [])]) {
    fn({ pointerId: 7 });
  }

  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k2", "k3", "k1"]);

  board.saveCardModal();
  assert.deepEqual(board.kanban.cards[0].checklist.map(i => i.id), ["k2", "k3", "k1"]);
});

test("Escape durante o arrasto cancela sem alterar a ordem da checklist", () => {
  const { board, rows, winListeners, docListeners } = openBoard();
  rows.push(makeRowEl("k1", 0), makeRowEl("k2", 46), makeRowEl("k3", 92));
  const handle = { closest: (s) => (s === ".kb-chk-row" ? rows[0] : null), focus() {} };

  board.startChecklistDrag({
    pointerId: 9, pointerType: "mouse", button: 0,
    clientX: 30, clientY: 20, currentTarget: handle, preventDefault() {}
  }, 0);
  for (const fn of [...(winListeners.get("pointermove") || [])]) {
    fn({ pointerId: 9, clientX: 30, clientY: 118, preventDefault() {} });
  }

  let stopped = false;
  for (const fn of [...(docListeners.get("keydown") || [])]) {
    fn({ key: "Escape", preventDefault() {}, stopPropagation() { stopped = true; } });
  }

  assert.equal(stopped, true);
  assert.equal(board._chkDrag, null);
  assert.deepEqual(board.modalChecklist.map(i => i.id), ["k1", "k2", "k3"]);
});
