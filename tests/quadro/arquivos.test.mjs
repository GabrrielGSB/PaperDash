// Os arquivos do Quadro: vários quadros por documento, trocar, salvar, excluir, backup, importação e as etiquetas de cada um.
//   node tests/quadro/arquivos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

const root = new URL("../../", import.meta.url);
const plain = (v) => JSON.parse(JSON.stringify(v));
const paper = (id) => ({ paper_id: id, meta: { title: `Artigo ${id}` }, sections: [], glossary: [], technical_vault: [], flashcards: [] });
const kanban = (id, title) => ({ kanban_id: id, updated_at: "2026-01-01T00:00:00.000Z", labels: [], lists: [{ id: "l1", title: `Lista ${title}` }], cards: [{ id: "c1", listId: "l1", order: 0, title }] });

// O app com o Quadro carregado; a página é falsa e aceita qualquer coisa
async function open(paperId = "p1", stores = {}, local = {}) {
  const app = openApp({ stores: { papers: [paper("p1"), paper("p2")], kanbans: [kanban("paper:p1", "antigo")], ...stores }, local });
  const { ctx, APP, DB } = app;
  APP.scopeId = paperId;
  APP.currentPaper = paperId ? await DB.getPaper(paperId) : null;
  const card = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));
  for (const file of card.scripts) vm.runInContext(readFileSync(new URL(`js/modulos/quadro/${file}`, root), "utf8"), ctx, { filename: file });
  ctx.DiskFolders = { safeName: (n) => n, chain: () => [] };
  const { KanbanBoard: board, KanbanIndex: index } = ctx, toasts = [];
  ctx.showToast = (message, type) => toasts.push([message, type]);
  board.renderWorkspace = board.renderBoardColumns = () => {};
  ctx.KanbanFiles.toggle = async () => {};
  ctx.KanbanFiles.render = () => {};
  await board.loadForCurrentContext();
  return { ...app, board, index, toasts, names: () => index.read().files.map((f) => f.name).join(", "), title: () => board.kanban.cards[0]?.title };
}
const file = (name, data) => ({ name, text: async () => (typeof data === "string" ? data : JSON.stringify(data)) });

test("o quadro que já existia vira o primeiro arquivo", async () => {
  const { board, title, names } = await open();
  assert.deepEqual([title(), names(), board.getKanbanId()], ["antigo", "Quadro", "paper:p1"]);
});

test("o Ctrl+S grava já; na primeira vez pede o nome, depois só confirma", async () => {
  const { board, ctx, DB, index, toasts } = await open();
  ctx.document.getElementById = () => null;
  board.kanban.cards[0].title = "mudado";
  await board.saveKanbanFile();
  assert.equal((await DB.getKanban("paper:p1")).cards[0].title, "mudado");
  assert.equal(ctx.KanbanFiles.renaming, "quadro:paper:p1");
  ctx.KanbanFiles.finishRename("Tese");
  assert.equal(index.read().files[0].name, "Tese");
  await board.saveKanbanFile();
  assert.deepEqual(toasts.at(-1), ['"Tese" salvo.', "success"]);
});

test("trocar de quadro grava o anterior e não mistura os dois", async () => {
  const { board, DB, title, names } = await open();
  board.kanban.cards[0].title = "mudei e troquei";
  board.scheduleSave();
  const id = await board.addKanbanFile("Segundo");
  await board.openKanbanFile(id);
  assert.equal((await DB.getKanban("paper:p1")).cards[0].title, "mudei e troquei");
  assert.deepEqual([board.kanban.kanban_id, board.kanban.cards.length, names()], [id, 0, "Quadro, Segundo"]);
  await board.openKanbanFile("paper:p1");
  assert.equal(title(), "mudei e troquei");
});

test("copiar e excluir; excluído o último, sobra um em branco", async () => {
  const { board, DB, names, title } = await open();
  const copy = await board.duplicateKanbanFile("paper:p1");
  assert.equal(names(), "Quadro, Quadro (cópia)");
  board.scheduleSave();
  await board.deleteKanbanFiles(["paper:p1"]);
  assert.deepEqual([board.kanban.kanban_id, title(), await DB.getKanban("paper:p1")], [copy, "antigo", undefined]);
  await board.deleteKanbanFiles([copy]);
  assert.deepEqual([names(), board.kanban.cards.length, board.kanban.lists.length], ["Quadro", 0, 0]);
});

const several = async () => {
  const source = await open(), { board, index } = source;
  index.read().folders.push({ id: "pa", name: "Pasta", parentId: null }, { id: "pb", name: "Dentro", parentId: "pa" });
  await board.addKanbanFile("Provas", "pb", kanban("", "prova"));
  board.kanban.lists.push({ id: "velha", title: "Velha" });
  board.archiveLists(["velha"]);
  await board.openKanbanFile(await board.addKanbanFile("Leituras", null, kanban("", "leitura")));
  const { payload, extras } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  assert.ok(extras.includes("quadros"));
  return plain(payload);
};

test("o backup geral leva todos os quadros e os devolve no gerenciador", async () => {
  const payload = await several(), target = openApp();
  assert.equal(payload.kanban.cards[0].title, "antigo", "versões antigas do app ainda acham o primeiro");
  const items = await target.ctx.restoreBackupPayload(payload);
  assert.ok(items.includes("3 quadros restaurados"));
  const index = target.ctx.KanbanIndex.read("paper:p1");
  assert.equal(index.files.map((f) => f.name).join(), "Quadro,Provas,Leituras");
  assert.equal(index.folders.length, 2);
  assert.equal((await target.DB.getKanban("paper:p1")).archived[0].list.title, "Velha", "as listas arquivadas vão junto");
  assert.equal(index.files.find((f) => f.id === index.current).name, "Leituras");
  assert.equal((await target.DB.getKanban(index.files[1].id)).cards[0].title, "prova");
  const before = plain(target.dump());
  await target.ctx.restoreBackupPayload(plain(payload));
  assert.deepEqual(plain(target.dump().local), before.local, "restaurar de novo não repete nada");
});

test("importar pelo Quadro um backup com vários: todos entram, com as pastas, sem mexer no aberto", async () => {
  const payload = await several(), { board, index, names, title } = await open("p2", { kanbans: [kanban("paper:p2", "meu")] });
  await board.importToFileManager(board.readBoardFiles(JSON.stringify(payload)));
  assert.equal(names(), "Quadro, Quadro 2, Provas, Leituras");
  assert.equal(title(), "meu");
  const { files, folders } = index.read(), provas = files.find((f) => f.name === "Provas");
  const inner = folders.find((f) => f.id === provas.folderId);
  assert.deepEqual([inner.name, folders.find((f) => f.id === inner.parentId).name], ["Dentro", "Pasta"]);
  assert.ok(files.every((f) => f.id.startsWith("paper:p2")));
  assert.equal((await board.readKanbanFile(provas.id)).cards[0].title, "prova");
});

test("com o quadro aberto vazio, importar vários abre o que estava em uso no backup", async () => {
  const payload = await several(), { board, title } = await open("p2", { kanbans: [] });
  await board.importToFileManager(board.readBoardFiles(JSON.stringify(payload)));
  assert.equal(title(), "leitura");
});

test("um JSON de quadro entra com o nome dele; arquivo ruim só avisa", async () => {
  const { board, names, toasts } = await open();
  await board.importKanbanFile(file("x.json", { type: "paperdash-quadro", title: "Compras", kanban: kanban("", "pão") }));
  assert.equal(names(), "Quadro, Compras");
  assert.equal((await board.importKanbanFile(file("ruim.json", "{"))).length, 0);
  assert.equal(toasts.at(-1)[1], "error");
  assert.equal(names(), "Quadro, Compras");
  assert.equal(JSON.parse((await board.arquivos.all())[1].data).title, "Compras");
});

test("um backup antigo, com um quadro só, aparece aberto mesmo com outro em uso", async () => {
  const { ctx, board, index, DB } = await open();
  await board.openKanbanFile(await board.addKanbanFile("Outro"));
  board.scheduleSave();
  await ctx.restoreBackupPayload({ type: "backup", paper_data: paper("p1"), kanban: kanban("x", "do backup") });
  assert.equal(index.read("paper:p1").current, "paper:p1");
  assert.equal((await DB.getKanban("paper:p1")).cards[0].title, "do backup");
});

test("mudar de dono e excluir levam todos os quadros", async () => {
  const { ctx, board, DB, index } = await open();
  await board.addKanbanFile("Segundo", null, kanban("", "dois"));
  await ctx.moveProjectContent("p1", "novo");
  assert.deepEqual([...(await DB.getKanbanKeys())].map((k) => k.split("#")[0]).sort(), ["paper:novo", "paper:novo", "paper:p1"].slice(0, (await DB.getKanbanKeys()).length));
  assert.equal(index.read("paper:novo").files.map((f) => f.name).join(), "Quadro,Segundo");
  await ctx.deleteProjectContent("novo");
  assert.ok((await DB.getKanbanKeys()).every((k) => !k.startsWith("paper:novo")));
  assert.equal(ctx.localStorage.getItem("paperdash-quadro-files:paper:novo"), null);
});

test("todo quadro novo começa sem listas, e os antigos ficam como estavam", async () => {
  const old = { kanban_id: "paper:p2", labels: [], cards: [], lists: ["A Fazer", "Estudando", "Revisar", "Concluído"].map((title, i) => ({ id: `l${i}`, title })) };
  const { board } = await open("p2", { kanbans: [old] });
  assert.equal(board.kanban.lists.length, 4);
  assert.ok(board.isBlankBoard());
  await board.openKanbanFile(await board.addKanbanFile("Novo"));
  assert.equal(board.kanban.lists.length, 0);
  assert.ok(board.isBlankBoard());
  assert.match(board.buildColumnsHTML(), /Quadro vazio/);
  await board.openKanbanFile("paper:p2");
  await board.openKanbanFile(await board.addKanbanFile("Cópia", null, board.readBoardFiles(JSON.stringify(board.buildBoardFile(await board.readKanbanFile("nada")))).files[0].board));
  assert.equal(board.kanban.lists.length, 0, "exportar e importar um quadro vazio não cria listas");
});

/* ---- etiquetas do cartão ---- */
const ficha = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

// Três quadros no mesmo documento: o aberto, "Provas" (com etiquetas) e "Vazio" (só as de fábrica)
async function openBoards() {
  const memory = new Map([["paperdash-quadro-files:global", JSON.stringify({ files: [{ id: "global", name: "Quadro" }, { id: "global#p", name: "Provas" }, { id: "global#v", name: "Vazio" }], folders: [], current: "global" })]]);
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast() {},
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
    ProjectContent: { register() {} }, document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, documentElement: { classList: { contains: () => false } } },
    APP: { kanbanMemory: {}, activeTab: "" }, DB: { available: false },
    escapeHtml: (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...ficha.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  board.renderBoardColumns = () => {};
  const make = (id, labels, cards = []) => (ctx.APP.kanbanMemory[id] = board.normalizeRecord({ labels, lists: [{ id: "a", title: "A" }], cards }, id));
  make("global#p", [{ id: "x1", name: "Cálculo", color: "rose" }, { id: "x2", name: "teoria", color: "indigo" }]);
  make("global#v"); // quadro antigo, sem o campo: fica com as etiquetas de fábrica
  board.kanban = make("global", [{ id: "l1", name: "Teoria", color: "indigo" }, { id: "l2", name: "Lab", color: "amber" }], [{ id: "c1", listId: "a", order: 0, title: "1", labelIds: ["l1"] }, { id: "c2", listId: "a", order: 1, title: "2" }]);
  const open = async (id) => {
    const card = board.kanban.cards.find((c) => c.id === id);
    board.resetModalLabels(card);
    await board.loadOtherLabelBoards();
    return card;
  };
  return { board, ctx, open };
}
const names = (labels) => labels.map((l) => l.name).join(" ");

test("o grupo abre recolhido, só com as marcadas, e a desmarcada fica até recolher de novo", async () => {
  const { board, open } = await openBoards();
  await open("c1");
  assert.equal(names(board.visibleModalLabels()), "Teoria");
  board.toggleModalLabel("l1");
  assert.equal(names(board.visibleModalLabels()), "Teoria");
  board.toggleLabelsCollapsed();
  assert.equal(names(board.visibleModalLabels()), "Teoria Lab");
  board.toggleLabelsCollapsed();
  assert.equal(names(board.visibleModalLabels()), "");
});

test("quadro novo nasce sem etiquetas; o antigo mantém as dele", async () => {
  const { board, ctx } = await openBoards();
  assert.equal(board.normalizeRecord(null, "global#n").labels.length, 0);
  assert.equal(ctx.APP.kanbanMemory["global#v"].labels.length, 4);
});

test("só ganha botão o quadro que tem etiquetas próprias", async () => {
  const { board, open } = await openBoards();
  await open("c1");
  assert.deepEqual([...board.otherLabelBoards.filter((b) => board.hasOwnLabels(b.labels)).map((b) => b.name)], ["Provas"]);
});

test("a etiqueta de outro quadro só entra neste ao salvar, sem duplicar, e continua sendo do outro", async () => {
  const { board, ctx, open } = await openBoards();
  await open("c2");
  board.toggleOtherLabel("#p", "x1");
  assert.equal(names(board.visibleModalLabels()), "Cálculo");
  assert.equal(board.kanban.labels.length, 2, "fechar sem salvar não deixa sobra");

  const card = await open("c2");
  board.toggleOtherLabel("#p", "x1");
  board.toggleOtherLabel("#p", "x2"); // mesmo nome e cor de uma daqui
  board.saveModalLabels(card);
  assert.equal(names(board.kanban.labels), "Teoria Lab Cálculo");
  assert.equal(card.labelIds.length, 2);
  assert.ok(card.labelIds.includes("l1"));
  assert.equal(ctx.APP.kanbanMemory["global#p"].labels.length, 2);

  // Em outro cartão, ela não aparece no grupo deste quadro
  const other = await open("c1");
  board.toggleLabelsCollapsed();
  assert.equal(names(board.visibleModalLabels()), "Teoria Lab");
  board.toggleOtherLabel("#p", "x1");
  board.saveModalLabels(other);
  assert.equal(board.kanban.labels.length, 3, "a cópia é aproveitada");
});

test("a cópia sem uso sai, menos a de um cartão arquivado; sem a original, vira deste quadro", async () => {
  const { board, ctx, open } = await openBoards();
  const card = await open("c2");
  board.toggleOtherLabel("#p", "x1");
  board.saveModalLabels(card);
  const id = card.labelIds[0];

  board.kanban.archived = [{ list: { id: "z" }, cards: [{ id: "c9", labelIds: [id] }] }];
  await open("c2");
  board.toggleModalLabel(id);
  board.saveModalLabels(card);
  assert.equal(names(board.kanban.labels), "Teoria Lab Cálculo");

  ctx.APP.kanbanMemory["global#p"].labels = [];
  await open("c2");
  board.toggleLabelsCollapsed();
  assert.equal(names(board.visibleModalLabels()), "Teoria Lab Cálculo");

  ctx.APP.kanbanMemory["global#p"].labels = [{ id: "x1", name: "Cálculo", color: "rose" }];
  board.kanban.archived = [];
  card.labelIds = [id];
  await open("c2");
  board.toggleModalLabel(id);
  board.saveModalLabels(card);
  assert.equal(names(board.kanban.labels), "Teoria Lab");
});
