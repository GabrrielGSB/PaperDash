// Defeitos do Quadro que não podem voltar: perda de dados, backup com código, agrupar, toque interrompido e outros.
//   node tests/quadro/defeitos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));
const load = (ctx, file) => vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
const plain = (v) => JSON.parse(JSON.stringify(v));

const element = () => {
  const classes = new Set();
  return { value: "", style: {}, dataset: {}, innerHTML: "", remove() {}, focus() {}, addEventListener() {},
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) } };
};

// cards: "a: x y(f g)" = lista a, com x e y; f e g agrupados em y
function openBoard(...rows) {
  const toasts = [], fields = new Map();
  const ctx = vm.createContext({
    console, setTimeout: () => 0, clearTimeout() {}, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s },
    showToast: (m) => toasts.push(m), addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { addEventListener() {}, body: element(), querySelector: () => null, querySelectorAll: () => [],
      getElementById: (id) => (/^kanban-(new-card-title-|card-modal$)/.test(id) ? fields.get(id) || fields.set(id, element()).get(id) : null) },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String
  });
  ctx.window = ctx;
  ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)].forEach((f) => load(ctx, f));
  const board = ctx.KanbanBoard, lists = [], cards = [];
  for (const row of rows) {
    const [id, text] = row.split(":");
    lists.push({ id, title: id });
    [...text.matchAll(/(\w+)(?:\(([^)]*)\))?/g)].forEach(([, card, kids], order) => {
      cards.push({ id: card, title: card, listId: id, order });
      (kids || "").split(" ").filter(Boolean).forEach((kid, i) => cards.push({ id: kid, title: kid, listId: id, parentId: card, order: i }));
    });
  }
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {}, syncArchiveButton() {}, syncFilterMenusUI() {}, renderModalLabelsPicker() {} });
  board.kanban = board.normalizeRecord({ labels: [{ id: "e1", name: "Lab", color: "amber" }], lists, cards }, "global");
  const show = () => board.kanban.lists.map((l) => `${l.id}:${board.getListCards(l.id, false).map((c) => {
    const kids = board.getGroupChildren(c.id).map((k) => k.id).join(" ");
    return ` ${c.id}${kids && `(${kids})`}`;
  }).join("")}`).join(" | ");
  return { board, ctx, toasts, show, fields, card: (id) => board.kanban.cards.find((c) => c.id === id) };
}

const paper = { paper_id: "p1", meta: { title: "A" }, sections: [], glossary: [], technical_vault: [], flashcards: [] };
const record = (id, title) => ({ kanban_id: id, labels: [], lists: [{ id: "l", title: "L" }], cards: [{ id: "c", listId: "l", order: 0, title }] });

// O app com o banco falso, para o que grava e lê
function openWithDb(kanbans, local = {}) {
  const app = openApp({ stores: { papers: [paper], kanbans }, local });
  app.APP.scopeId = "p1";
  app.APP.currentPaper = paper;
  sheet.scripts.forEach((s) => load(app.ctx, `js/modulos/quadro/${s}`));
  app.toasts = [];
  app.ctx.showToast = (m) => app.toasts.push(m);
  app.ctx.console = { ...console, warn() {} };
  app.ctx.KanbanFiles.render = () => {};
  app.board = app.ctx.KanbanBoard;
  app.board.renderWorkspace = app.board.renderBoardColumns = () => {};
  app.stored = (id) => (app.dump().stores.kanbans || []).find((k) => k.kanban_id === id);
  return app;
}

/* ---- perda de dados ---- */
test("falha ao ler o quadro avisa e não grava um vazio por cima", async () => {
  const app = openWithDb([record("paper:p1", "importante")]), { board } = app, real = app.DB.getKanban;
  app.DB.getKanban = async () => { throw new Error("ocupado"); };
  await board.loadForCurrentContext();
  assert.equal(board.kanban, null, "nenhum quadro vazio no lugar do original");
  assert.equal(app.APP.kanbanMemory["paper:p1"], undefined);
  assert.equal(app.toasts.length, 1);
  board.scheduleSave();
  await board.flushKanbanSave();
  assert.equal(app.stored("paper:p1").cards.length, 1);
  app.DB.getKanban = real;
  await board.loadForCurrentContext();
  assert.equal(board.kanban.cards[0].title, "importante", "a nova tentativa abre o quadro");
});

test("falha ao gravar avisa uma vez e tenta de novo, também depois de trocar de quadro", async () => {
  const app = openWithDb([]), { board } = app, real = app.DB.saveKanban;
  app.DB.saveKanban = async () => { throw new Error("cheio"); };
  board.kanban = board.normalizeRecord(record("paper:p1", "um"), "paper:p1");
  board.scheduleSave();
  assert.equal(await board.flushKanbanSave(), false);
  assert.equal(await board.flushKanbanSave(), false);
  assert.equal(app.toasts.length, 1);
  assert.ok(board._pendingKanban, "continua esperando");
  board.kanban = board.normalizeRecord(record("paper:p1#2", "dois"), "paper:p1#2");
  board.scheduleSave();
  await board.flushKanbanSave();
  app.DB.saveKanban = real;
  assert.equal(await board.flushKanbanSave(), true);
  assert.equal(app.stored("paper:p1").cards[0].title, "um");
  assert.equal(app.stored("paper:p1#2").cards[0].title, "dois");
});

test("quadro excluído não volta por uma gravação que tinha falhado", async () => {
  const app = openWithDb([]), { board } = app, real = app.DB.saveKanban;
  app.DB.saveKanban = async () => { throw new Error("cheio"); };
  board.kanban = board.normalizeRecord(record("paper:p1#2", "dois"), "paper:p1#2");
  board.scheduleSave();
  await board.flushKanbanSave();
  delete app.APP.kanbanMemory["paper:p1#2"];
  app.DB.saveKanban = real;
  assert.equal(await board.flushKanbanSave(), true);
  assert.equal(app.stored("paper:p1#2"), undefined);
});

test("duas trocas rápidas de quadro mostram a última, mesmo se a primeira leitura demora", async () => {
  const files = ["paper:p1", "paper:p1#2", "paper:p1#3"].map((id) => ({ id, name: id, folderId: null }));
  const app = openWithDb(files.map((f) => record(f.id, f.id)), { "paperdash-quadro-files:paper:p1": JSON.stringify({ files, folders: [], current: "paper:p1" }) });
  const { board } = app, real = app.DB.getKanban;
  await board.loadForCurrentContext();
  app.DB.getKanban = async (id) => {
    const found = await real.call(app.DB, id);
    if (id.endsWith("#2")) await new Promise((done) => setTimeout(done, 40));
    return found;
  };
  await Promise.all([board.openKanbanFile("paper:p1#2"), board.openKanbanFile("paper:p1#3")]);
  assert.equal(board.kanban.kanban_id, "paper:p1#3");
});

/* ---- backup geral ---- */
const BAD = "');alert(1)//";
const restore = async (kanban) => {
  const app = openWithDb([]);
  await app.ctx.restoreBackupPayload({ type: "backup", paper_data: paper, kanban });
  await app.board.loadForCurrentContext();
  return app.board;
};

test("o backup geral não põe código do arquivo no quadro", async () => {
  const board = await restore({
    labels: [{ id: BAD, name: "n", color: 'x" onmouseover="alert(1)' }],
    lists: [{ id: BAD, title: "L", color: 'red" onclick="alert(1)' }],
    cards: [
      { id: `${BAD}c`, listId: BAD, order: 0, title: "pai", labelIds: [BAD], dueDate: '<img src=x onerror=alert(1)>', checklist: [{ id: BAD, text: "t" }], paperRef: { kind: "section", id: BAD } },
      { id: "f", listId: BAD, order: 0, parentId: `${BAD}c`, title: "filho" }
    ],
    archived: [{ list: { id: `${BAD}a`, title: "A" }, cards: [{ id: `${BAD}z`, listId: `${BAD}a`, title: "z" }] }],
    coverPalette: []
  });
  const text = JSON.stringify(board.kanban);
  assert.doesNotMatch(text, /alert\(1\)/);
  const { lists, cards, labels, archived } = board.kanban;
  assert.equal(cards[0].listId, lists[0].id, "as referências acompanham o id novo");
  assert.equal(cards[1].parentId, cards[0].id);
  assert.deepEqual(plain(cards[0].labelIds), [labels[0].id]);
  assert.equal(archived[0].cards[0].listId, archived[0].list.id);
});

test("o backup geral não perde campos de um quadro normal", async () => {
  const kanban = {
    labels: [{ id: "lbl_1", name: "n", color: "amber", from: { board: "#k", label: "lbl_9" } }],
    lists: [{ id: "lst_1", title: "L", color: "#112233", minimized: true, extra: 1 }],
    cards: [{ id: "card_1", listId: "lst_1", order: 0, title: "t", color: "#445566", coverColor: "rose", coverImage: "", labelIds: ["lbl_1"], dueDate: "2030-01-02", priority: "high",
      checklist: [{ id: "chk_1", text: "um", done: true }], paperRef: { kind: "section", id: "s1" }, descLink: { name: "a.md" }, checklistHidden: true }]
  };
  const board = await restore(plain(kanban));
  const got = plain(board.kanban);
  assert.deepEqual(got.labels, kanban.labels);
  assert.deepEqual(got.lists, kanban.lists);
  assert.deepEqual({ ...got.cards[0], parentId: undefined, groupCollapsed: undefined }, { ...kanban.cards[0], parentId: undefined, groupCollapsed: undefined });
});

/* ---- agrupar e arrastar ---- */
test("soltar um cartão sobre outro abaixo dele deixa o grupo no lugar do alvo", () => {
  const near = openBoard("a: x y z");
  near.board.groupCards("x", "y");
  assert.equal(near.show(), "a: x(y) z");
  const far = openBoard("a: x y z w");
  far.board.groupCards("x", "z");
  assert.equal(far.show(), "a: y x(z) w");
});

test("o toque interrompido não muda o cartão de lista", () => {
  const { board, show } = openBoard("a: x", "b:");
  board._dragState = { kind: "card", id: "x", active: true, pointerId: 1, targetListId: "b", targetIndex: 0, sourceEl: element(), ghostEl: element(), placeholderEl: element() };
  board.onPointerUp({ pointerId: 1, type: "pointercancel" });
  assert.equal(show(), "a: x | b:");
  assert.equal(board._dragState, null);
});

/* ---- avisos, seções, arquivo e etiquetas ---- */
test("cartão novo escondido pelo filtro do topo gera aviso", () => {
  const { board, toasts, fields } = openBoard("a: x");
  board.filterPriority = "high";
  fields.set("kanban-new-card-title-a", { ...element(), value: "novo" });
  board.submitNewCard("a");
  assert.equal(toasts.length, 1);
});

test("gerar das seções não repete o cartão que está arquivado", () => {
  const { board, ctx } = openBoard("a:", "b:");
  ctx.APP.currentPaper = { sections: [{ id: "s1", title: "Um" }] };
  board.generateCardsFromSections();
  board.archiveLists(["a"]);
  board.generateCardsFromSections();
  assert.equal(board.kanban.cards.length, 0);
});

test("arquivar uma lista tira os cartões dela da seleção", () => {
  const { board } = openBoard("a: x", "b: y");
  board.selectedCardIds = new Set(["x", "y"]);
  board.archiveLists(["a"]);
  assert.deepEqual([...board.selectedCardIds], ["y"]);
});

test("a etiqueta excluída sai também dos cartões arquivados", () => {
  const { board, card } = openBoard("a: x", "b:");
  card("x").labelIds = ["e1"];
  board.archiveLists(["a"]);
  board.deleteBoardLabel("e1");
  board.restoreLists(["a"]);
  assert.deepEqual([...card("x").labelIds], []);
});

/* ---- duplicar e entrar no grupo ---- */
test("duplicar com a janela aberta salva o que foi digitado; fechada, copia o que está guardado", () => {
  const { board, card, fields } = openBoard("a: x");
  const win = element();
  fields.set("kanban-card-modal", win);
  board.closeCardWindow = () => win.classList.add("hidden");
  board.saveCardModal = () => { card("x").title = "editado"; board.closeCardWindow(); board.editingCardId = null; };
  board.editingCardId = "x";
  board.duplicateEditingCard();
  assert.deepEqual(plain(board.kanban.cards.map((c) => c.title)), ["editado", "editado (cópia)"]);
  board.editingCardId = "x"; // a janela cancelada deixa o id para trás
  board.saveCardModal = () => assert.fail("com a janela fechada, nada a salvar");
  board.duplicateEditingCard("x");
  assert.equal(board.kanban.cards.length, 3);
});

test("duplicar não acontece se a janela não puder salvar", () => {
  const { board, fields } = openBoard("a: x");
  fields.set("kanban-card-modal", element());
  board.saveCardModal = () => {}; // título vazio: a janela continua aberta
  board.editingCardId = "x";
  board.duplicateEditingCard();
  assert.equal(board.kanban.cards.length, 1);
});

test("o cartão solto sobre um grupo entra no fim, venha de onde vier", () => {
  for (const row of ["a: x p(f g)", "a: p(f g) k k2 k3 x"]) {
    const { board } = openBoard(row);
    board.groupCards("x", "p");
    assert.deepEqual(plain(board.getGroupChildren("p").map((c) => c.id)), ["f", "g", "x"], row);
  }
});

/* ---- falha de leitura não é "não há quadro" ---- */
const twoFiles = { "paperdash-quadro-files:paper:p1": JSON.stringify({ files: [{ id: "paper:p1", name: "1" }, { id: "paper:p1#2", name: "2" }], folders: [], current: "paper:p1" }) };
const breakRead = (app, only = "") => {
  const real = app.DB.getKanban;
  app.DB.getKanban = async (id) => {
    if (id.endsWith(only)) throw new Error("ocupado");
    return real.call(app.DB, id);
  };
};

test("o backup falha, em vez de sair sem o quadro que não pôde ser lido", async () => {
  const app = openWithDb([record("paper:p1", "importante")]);
  breakRead(app);
  await assert.rejects(() => app.ctx.buildPaperBackupPayload(paper), /Quadro/);
});

test("o backup falha também quando só outro arquivo do Quadro não é lido", async () => {
  const app = openWithDb([record("paper:p1", "um"), record("paper:p1#2", "dois")], twoFiles);
  breakRead(app, "#2");
  await assert.rejects(() => app.ctx.buildPaperBackupPayload(paper), /Quadro/);
});

test("documento sem quadro no banco continua com backup", async () => {
  const app = openWithDb([]);
  const { payload } = await app.ctx.buildPaperBackupPayload(paper);
  assert.equal(payload.kanban, undefined);
});

test("copiar ou baixar um quadro que não pôde ser lido avisa e não cria um vazio", async () => {
  const app = openWithDb([record("paper:p1", "importante")]), { board } = app;
  breakRead(app);
  let exported = 0;
  board.exportBoard = () => exported++;
  await board.duplicateKanbanFile("paper:p1");
  await board.downloadKanbanFile("paper:p1");
  assert.equal(app.ctx.KanbanIndex.read().files.length, 1);
  assert.equal(app.dump().stores.kanbans.length, 1);
  assert.equal(exported, 0);
  assert.equal(app.toasts.length, 2);
});

test("um quadro novo, ainda não gravado, pode ser copiado", async () => {
  const app = openWithDb([]);
  await app.board.duplicateKanbanFile("paper:p1");
  assert.equal(app.ctx.KanbanIndex.read().files.length, 2);
});

test("mover o quadro não apaga o original se a leitura falhar", async () => {
  const app = openWithDb([record("paper:p1", "um"), record("paper:p1#2", "dois")], twoFiles);
  breakRead(app, "#2");
  await assert.rejects(() => app.ctx.KanbanIndex.move("paper:p1", "paper:p2"));
  assert.ok((app.dump().stores.kanbans || []).some((k) => k.kanban_id === "paper:p1#2"));
});
