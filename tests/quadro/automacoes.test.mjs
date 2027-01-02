// Automações do Quadro: o que acontece com o cartão que vai da lista de origem para a de destino.
//   node tests/quadro/automacoes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));
const plain = (v) => JSON.parse(JSON.stringify(v));

// Listas a e b; x (completo) e y em a, z em b
function openBoard(...rules) {
  const ctx = vm.createContext({
    console, setTimeout: () => 0, clearTimeout() {}, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast() {},
    localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {} });
  board.kanban = board.normalizeRecord({
    labels: ["l1", "l2", "l3"].map((id) => ({ id, name: id, color: "amber" })),
    lists: ["a", "b", "c"].map((id) => ({ id, title: id })),
    cards: [
      { id: "x", listId: "a", order: 0, title: "x", color: "#112233", priority: "high", labelIds: ["l1", "l2"] },
      { id: "y", listId: "a", order: 1, title: "y" },
      { id: "z", listId: "b", order: 0, title: "z" }
    ],
    automations: rules
  }, "global");
  const card = (id) => board.kanban.cards.find((c) => c.id === id);
  const look = (id) => { const c = card(id); return plain([c.color ?? null, c.priority ?? "none", c.labelIds || []]); };
  return { board, ctx, card, look };
}
const rule = (actions, extra = {}) => ({ id: "r1", from: "a", to: "b", on: true, actions, ...extra });
const clean = { color: "default", priority: "none", removeLabels: "all" };

test("da origem para o destino, o cartão perde cor, prioridade e etiquetas", () => {
  const { board, look } = openBoard(rule(clean));
  board.moveCardToPosition("x", "b", 0);
  assert.deepEqual(look("x"), [null, "none", []]);
});

test("ganha cor, prioridade e etiquetas, perdendo só as marcadas", () => {
  const { board, look } = openBoard(rule({ color: "#445566", priority: "low", removeLabels: ["l1"], addLabels: ["l3", "sumida"] }));
  board.moveCardToPosition("x", "b", 0);
  assert.deepEqual(look("x"), ["#445566", "low", ["l2", "l3"]]);
});

test("vale só em um sentido, só entre as duas listas e só ligada", () => {
  const back = openBoard(rule(clean, { from: "b", to: "a" }));
  back.board.moveCardToPosition("x", "b", 0);
  assert.equal(back.look("x")[1], "high", "o sentido contrário não faz nada");
  const other = openBoard(rule(clean));
  other.board.moveCardToPosition("x", "c", 0);
  other.board.moveCardToPosition("x", "b", 0);
  assert.equal(other.look("x")[1], "high", "veio de outra lista");
  const off = openBoard(rule(clean, { on: false }));
  off.board.moveCardToPosition("x", "b", 0);
  assert.equal(off.look("x")[1], "high");
  const same = openBoard(rule(clean));
  same.board.moveCardToPosition("x", "a", 1);
  assert.equal(same.look("x")[1], "high", "mudar de posição na mesma lista não é mover");
});

test("vale também ao agrupar em outra lista, para o cartão e os que vão com ele", () => {
  const { board, card, look } = openBoard(rule(clean));
  card("y").parentId = "x";
  card("y").priority = "low";
  board.groupCards("x", "z");
  assert.equal(look("x")[1], "none");
  assert.equal(look("y")[1], "none");
  assert.equal(look("z")[1], "none");
});

test("desfazer devolve cor, prioridade e etiquetas, sem mover o cartão nem apagar o que mudou depois", () => {
  const { board, card, look } = openBoard(rule(clean));
  board.moveCardToPosition("x", "b", 0);
  card("x").priority = "medium";
  assert.equal(board.undoAutomation(), true);
  assert.deepEqual(look("x"), ["#112233", "medium", ["l1", "l2"]]);
  assert.equal(card("x").listId, "b");
  assert.equal(board.undoAutomation(), false, "só uma vez");
});

test("várias regras: criar, editar, desligar e apagar", () => {
  const { board } = openBoard();
  const id = board.saveAutomation({ from: "a", to: "b", actions: { priority: "none" } });
  assert.ok(id);
  assert.equal(board.saveAutomation({ from: "a", to: "a", actions: {} }), null, "origem e destino iguais não valem");
  board.saveAutomation({ id, from: "a", to: "c", actions: { color: "default" } });
  board.saveAutomation({ from: "b", to: "a", actions: { color: "default" } });
  assert.deepEqual(plain(board.kanban.automations.map((r) => [r.from, r.to, r.on])), [["a", "c", true], ["b", "a", true]]);
  board.toggleAutomation(id, false);
  assert.equal(board.kanban.automations[0].on, false);
  board.deleteAutomation(id);
  assert.equal(board.kanban.automations.length, 1);
});

test("a mesma etiqueta não fica para perder e para ganhar", () => {
  const { board } = openBoard(rule({ removeLabels: ["l1", "l2"], addLabels: ["l2"] }));
  assert.deepEqual(plain(board.kanban.automations[0].actions), { removeLabels: ["l1"], addLabels: ["l2"] });
});

test("quadro antigo, sem regras, abre com a lista vazia", () => {
  const { board } = openBoard();
  assert.deepEqual(plain(board.normalizeRecord({ lists: [], cards: [] }, "global").automations), []);
});

test("as regras vão no backup e no arquivo do quadro, e seguem os ids trocados", () => {
  const { board, ctx } = openBoard(rule({ removeLabels: ["l1"], addLabels: ["l2"] }));
  const packed = ctx.kanbanFromBackup(plain(board.kanban), "global");
  assert.deepEqual(plain(packed.automations), plain(board.kanban.automations));
  const imported = board.cleanImportedBoard(plain(board.kanban));
  assert.deepEqual(plain(imported.automations[0].from), imported.lists[0].id);
  board.addImportedBoard(imported);
  const [mine, added] = board.kanban.automations;
  assert.notEqual(added.id, mine.id);
  assert.equal(added.from, board.kanban.lists[3].id);
  assert.equal(added.to, board.kanban.lists[4].id);
  assert.deepEqual(plain(added.actions.addLabels), ["l2"], "a etiqueta igual é aproveitada");
});

test("o backup adulterado não põe código nas regras", () => {
  const { ctx } = openBoard();
  const bad = "');alert(1)//";
  const got = ctx.kanbanFromBackup({
    lists: [{ id: bad, title: "L" }, { id: "b", title: "b" }], cards: [], labels: [],
    automations: [{ id: bad, from: bad, to: "b", on: true, actions: { color: bad, addLabels: [bad] } }]
  }, "global");
  assert.doesNotMatch(JSON.stringify(got), /alert/);
  assert.equal(got.automations[0].from, got.lists[0].id);
});

test("marcar uma opção desmarca sozinho a oposta", () => {
  const { board } = openBoard();
  const draft = board.automationDraft();
  board.pickAutomationAction(draft, "color", "default");
  board.pickAutomationAction(draft, "color", "#112233");
  assert.equal(draft.color, "#112233", "no máximo uma cor");
  board.pickAutomationAction(draft, "color", "#112233");
  assert.equal(draft.color, "", "clicar de novo desmarca");
  board.pickAutomationAction(draft, "remove", "l1");
  assert.equal(board.pickAutomationAction(draft, "add", "l1"), "Perder");
  assert.deepEqual(plain([draft.removeLabels, draft.addLabels]), [[], ["l1"]]);
  assert.equal(board.pickAutomationAction(draft, "remove", "l1"), "Ganhar");
  board.pickAutomationAction(draft, "remove", "all");
  board.pickAutomationAction(draft, "add", "l2");
  assert.equal(draft.removeLabels, "all", "com todas marcadas, ganhar continua livre");
  board.pickAutomationAction(draft, "remove", "l3");
  assert.deepEqual(plain(draft.removeLabels), ["l1"], "desmarcar uma mantém as outras, menos as que entram");
});

test("só salva com origem, destino e ação, e não repete o par", () => {
  const { board } = openBoard(rule(clean));
  const draft = board.automationDraft();
  assert.equal(board.automationMissing(draft), "Escolha a lista de origem");
  draft.from = "a";
  assert.equal(board.automationMissing(draft), "Escolha a lista de destino");
  draft.to = "b";
  assert.equal(board.automationMissing(draft), "Marque pelo menos uma ação");
  assert.equal(board.samePairRule(draft).id, "r1");
  assert.equal(board.samePairRule(board.automationDraft(board.kanban.automations[0])), null);
});

test("a regra de lista arquivada ou excluída fica parada, com o nome dela", () => {
  const { board } = openBoard();
  board.saveAutomation({ from: "a", to: "b", actions: { priority: "none" } });
  const [saved] = board.kanban.automations;
  assert.match(board.buildAutomationButtonHTML(), /1 ligada/);
  board.kanban.lists = board.kanban.lists.filter((l) => l.id !== "b");
  assert.deepEqual(plain(board.automationState(saved).to), { name: "b", missing: "excluída" });
  assert.match(board.buildAutomationButtonHTML(), /1 parada/);
  assert.match(board.buildAutomationsHTML(), /foi excluída/);
});

test("o Ctrl+Z devolve o que a automação mudou, e o botão do aviso não desfaz de novo", () => {
  const { board, look } = openBoard(rule(clean));
  board.moveCardToPosition("x", "b", 0);
  board.undoDeletion();
  assert.deepEqual(look("x"), ["#112233", "high", ["l1", "l2"]]);
  assert.equal(board.undoAutomation(), false);
});

/* ---- defeitos achados pelo TESTER ---- */
test("quadro só com as listas e regras não é um quadro vazio", () => {
  const { ctx } = openBoard();
  assert.equal(ctx.isKanbanUsed({ lists: ["A Fazer", "Estudando", "Revisar", "Concluído"].map((title) => ({ title })), automations: [rule(clean)] }), true);
});

test("as automações não tiram as exclusões da pilha do Ctrl+Z", () => {
  const { board, card } = openBoard(rule({ priority: "none" }));
  board.rememberDeletion({ cardIds: ["y"] });
  board.kanban.cards = board.kanban.cards.filter((c) => c.id !== "y");
  for (let i = 0; i < 12; i++) {
    card("x").priority = "high";
    board.moveCardToPosition("x", "b", 0);
    board.moveCardToPosition("x", "a", 0);
  }
  for (let i = 0; i < 20 && !card("y"); i++) board.undoDeletion();
  assert.ok(card("y"));
});

test("desfazer alcança o cartão arquivado ou excluído; se ele sumiu de vez, não diz que desfez", () => {
  const away = openBoard(rule(clean));
  away.board.syncArchiveButton = () => {};
  away.board.moveCardToPosition("x", "b", 0);
  away.board.archiveLists(["b"]);
  assert.equal(away.board.undoAutomation(), true);
  away.board.restoreLists(["b"]);
  assert.deepEqual(away.look("x"), ["#112233", "high", ["l1", "l2"]]);

  const erased = openBoard(rule(clean));
  erased.board.moveCardToPosition("x", "b", 0);
  erased.board.rememberDeletion({ cardIds: ["x"] });
  erased.board.kanban.cards = erased.board.kanban.cards.filter((c) => c.id !== "x");
  assert.equal(erased.board.undoAutomation(), true);
  erased.board.undoDeletion();
  assert.deepEqual(erased.look("x"), ["#112233", "high", ["l1", "l2"]]);

  const gone = openBoard(rule(clean));
  gone.board.moveCardToPosition("x", "b", 0);
  gone.board.kanban.cards = gone.board.kanban.cards.filter((c) => c.id !== "x");
  assert.equal(gone.board.undoAutomation(), false);
});

test("a etiqueta excluída sai das regras, e a regra sem ação fica parada", () => {
  const { board } = openBoard(rule({ addLabels: ["l1"] }));
  Object.assign(board, { renderModalLabelsPicker() {}, syncFilterMenusUI() {} });
  board.deleteBoardLabel("l1");
  const [left] = board.kanban.automations;
  assert.deepEqual(plain(left.actions), {});
  assert.equal(board.automationState(left).stopped, true);
  assert.match(board.buildAutomationButtonHTML(), /1 parada/);
  assert.match(board.buildAutomationsHTML(), /Sem ações/);
  assert.equal(board.automationMissing(board.automationDraft(left)), "Marque pelo menos uma ação");
});

test("a etiqueta de outro quadro que uma regra usa não sai junto com o cartão", () => {
  const { board, card } = openBoard(rule({ addLabels: ["fora"] }));
  Object.assign(board, { syncFilterMenusUI() {} });
  board.kanban.labels.push({ id: "fora", name: "fora", color: "amber", from: { board: "#k", label: "l9" } });
  card("x").labelIds = ["fora"];
  board.borrowedLabels = [];
  board.modalLabelIds = new Set();
  board.saveModalLabels(card("x"));
  assert.ok(board.kanban.labels.some((l) => l.id === "fora"));
});

test("desfazer não devolve ao cartão uma etiqueta excluída", () => {
  const { board, look } = openBoard(rule(clean));
  Object.assign(board, { renderModalLabelsPicker() {}, syncFilterMenusUI() {} });
  board.moveCardToPosition("x", "b", 0);
  board.deleteBoardLabel("l1");
  board.undoAutomation();
  assert.deepEqual(look("x")[2], ["l2"]);
});

test("ligar uma regra com o painel aberto mantém o painel preso ao botão novo", () => {
  const { board, ctx } = openBoard(rule(clean));
  const button = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  let now = button();
  const old = now;
  Object.defineProperty(old, "outerHTML", { set() { now = button(); } });
  ctx.document.getElementById = (id) => (id === "kanban-automation-btn" ? now : null);
  board._listFilterAnchor = old;
  board.syncAutomationButton();
  assert.equal(board._listFilterAnchor, now);
  assert.equal(now.attrs["aria-expanded"], "true");
});

test("a lista renomeada e depois excluída aparece com o nome novo", () => {
  const { board } = openBoard(rule(clean));
  board.kanban.lists.find((l) => l.id === "b").title = "Feitos";
  board.scheduleSave();
  board.kanban.lists = board.kanban.lists.filter((l) => l.id !== "b");
  assert.equal(board.automationState(board.kanban.automations[0]).to.name, "Feitos");
});

test("trocar de quadro leva o aviso embora", async () => {
  const { board } = openBoard();
  let closed = 0;
  board.closeAutomationToast = () => closed++;
  await board.loadForCurrentContext();
  assert.equal(closed, 1);
});
