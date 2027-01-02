// Os grupos de listas do Quadro (agrupar, excluir, mover, recolher e abrir dados antigos ou estragados) a caixa de novo cartão, os filtros e importar e exportar o quadro.
//   node tests/quadro/grupos-de-listas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const card = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function openBoard(lists, extra = {}) {
  const memory = new Map();
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, matchMedia: () => ({ matches: true }), CSS: { escape: (s) => s }, showToast() {},
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
    ProjectContent: { register() {} }, document: { addEventListener() {}, body: { classList: { remove() {} } }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, documentElement: { classList: { contains: () => false } } },
    APP: { kanbanMemory: {}, activeTab: "" }, DB: { available: false },
    escapeHtml: (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...card.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  board.renderBoardColumns = () => {};
  board._document = ctx.document;
  board._window = ctx;
  board.kanban = board.normalizeRecord({ lists: lists.map((l) => (typeof l === "string" ? { id: l, title: l, collapsed: false } : l)), cards: [], ...extra }, "global");
  return { board, memory };
}
// "a+b" = unidas; "[a+b]" = recolhidas
const picture = (board) => board.listBlocks().map((b) => { const ids = b.lists.map((l) => l.id).join("+"); return b.collapsed ? `[${ids}]` : ids; }).join(" ");

test("listas agrupadas só se unem quando ficam lado a lado", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  const group = board.groupLists(["a", "c"]);
  assert.equal(group.name, "Grupo 1");
  assert.equal(picture(board), "a b c d");
  board.moveListsBefore(["c"], "b");
  assert.equal(picture(board), "a+c b d");
  board.moveListsBefore(["a"], "b");
  assert.equal(picture(board), "c+a b d", "a ordem não importa");
});

test("agrupar com quem já tem grupo entra nele; um grupo novo ganha outro nome e outra cor", () => {
  const { board } = openBoard(["a", "b", "c", "d", "e"]);
  const first = board.groupLists(["a", "b"]), second = board.groupLists(["d", "e"]);
  assert.notEqual(first.color, second.color);
  assert.equal(second.name, "Grupo 2");
  board.groupLists(["b", "c"]);
  assert.equal(picture(board), "a+b+c d+e");
  assert.equal(board.kanban.listGroups.length, 2);
});

test("excluir do meio deixa as outras unidas, e um grupo de uma lista só acaba", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  board.groupLists(["a", "b", "c"]);
  board.ungroupLists(["b"]);
  assert.equal(picture(board), "a+c b d");
  board.ungroupLists(["a"]);
  assert.equal(picture(board), "a c b d");
  assert.equal(board.kanban.listGroups.length, 0);
  assert.ok(board.kanban.lists.every((l) => !("groupId" in l)));
});

test("recolher não desagrupa, e o conjunto recolhido anda inteiro", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  board.groupLists(["a", "b"]);
  board.toggleListSet("b", true);
  assert.equal(picture(board), "[a+b] c d");
  board.moveList("c", -1);
  assert.equal(picture(board), "c [a+b] d");
  board.moveListsBefore(["a", "b"], null);
  assert.equal(picture(board), "c d [a+b]");
  board.toggleListSet("a", false);
  assert.equal(picture(board), "c d a+b");
  board.toggleListSet("c", true);
  assert.equal(picture(board), "c d a+b", "lista sem grupo não recolhe");
});

test("recolhido, o quadro mostra só o botão; a busca abre o grupo que tem resultado", () => {
  const { board } = openBoard(["a", "b"], { cards: [{ id: "k", listId: "b", title: "Achado" }] });
  board.groupLists(["a", "b"]);
  board.kanban.listGroups[0].name = "<b>Meu</b>";
  board.toggleListSet("a", true);
  assert.match(board.buildColumnsHTML(), /kanban-set-open/);
  assert.doesNotMatch(board.buildColumnsHTML(), /data-kanban-list-id|<b>Meu/);
  board.searchQuery = "achado";
  assert.match(board.buildColumnsHTML(), /data-kanban-list-id="b"/);
  board.searchQuery = "nada";
  assert.match(board.buildColumnsHTML(), /kanban-set-open/);
});

test("quadros antigos abrem, e dados estragados são consertados", () => {
  assert.equal(picture(openBoard(["a", "b"]).board), "a b");
  const { board } = openBoard([{ id: "a", title: "a", groupId: "g", groupCollapsed: true }, { id: "b", title: "b", groupId: "sumiu", groupCollapsed: true }, { id: "c", title: "c", groupId: "g", groupCollapsed: true }],
    { listGroups: [{ id: "g", name: "", color: "red;x:url(y)" }, null, { id: "vazio", name: "x", color: "#ffffff" }] });
  assert.equal(picture(board), "a b c", "separadas não ficam recolhidas");
  assert.equal(board.kanban.listGroups.length, 1);
  assert.match(board.kanban.listGroups[0].color, /^#[0-9a-f]{6}$/);
  assert.equal(board.kanban.listGroups[0].name, "Grupo");
});

test("as opções do menu acompanham a situação das listas", () => {
  const { board } = openBoard(["a", "b", "c"]);
  const ids = (...lists) => board.listMenuActions(lists, lists[0], () => {}).map((x) => x.id).join(" ");
  assert.equal(ids("a"), "page:pintar renomear cartao novos-cartoes novos-checklist minimizar direita arquivar excluir-lista");
  assert.equal(ids("a", "c"), "agrupar page:pintar arquivar excluir-listas");
  board.groupLists(["a", "c"]);
  assert.equal(ids("a"), "nome page:cor excluir page:pintar renomear cartao novos-cartoes novos-checklist minimizar direita arquivar excluir-lista", "separadas não podem recolher");
  board.moveListsBefore(["c"], "b");
  assert.equal(ids("a"), "recolher nome page:cor excluir page:pintar renomear cartao novos-cartoes novos-checklist minimizar direita arquivar excluir-lista");
  board.toggleListSet("a", true);
  assert.equal(ids("a", "c"), "expandir nome page:cor page:pintar arquivar excluir-listas");
});

test("a cor criada fica guardada na roda", () => {
  const { board, memory } = openBoard(["a", "b"]);
  board.saveGroupPalette([...board.groupPalette(), "#123456"]);
  assert.ok(JSON.parse(memory.get("paperdash-quadro-prefs-v1")).groupColors.includes("#123456"));
});

test("um cartão solto no grupo recolhido vira o primeiro da lista escolhida pelo nome", () => {
  const { board } = openBoard(["a", "b", "c"], { cards: [
    { id: "x", listId: "c", order: 0, title: "x" }, { id: "filho", listId: "c", order: 0, parentId: "x", title: "filho" },
    { id: "b1", listId: "b", order: 0, title: "b1" }, { id: "b2", listId: "b", order: 1, title: "b2" }] });
  board.groupLists(["a", "b"]);
  board.toggleListSet("a", true);
  const element = (rect, dataset = {}, names = []) => {
    const classes = new Set();
    return { dataset, classes, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) }, getBoundingClientRect: () => rect, querySelectorAll: () => names };
  };
  const a = element({ top: 0, bottom: 100 }, { kanbanSetList: "a" }), b = element({ top: 110, bottom: 210 }, { kanbanSetList: "b" });
  const set = element({ left: 0, right: 300 }, {}, [a, b]), st = { id: "x", kind: "card", active: true, pointerId: 1, ghostEl: { ...element({}), remove() {} } };
  board._document.querySelectorAll = () => [set];
  assert.equal(board.updateSetDropTarget(st, 150, 50), true);
  assert.equal(st.targetListId, "a");
  board.updateSetDropTarget(st, 150, 180);
  assert.deepEqual([st.targetListId, a.classes.size, b.classes.has("is-drop-target"), set.classes.has("is-choosing-list")], ["b", 0, true, true]);
  assert.equal(board.updateSetDropTarget(st, 400, 180), false);
  assert.deepEqual([b.classes.size, set.classes.size, st.ghostEl.classes.size], [0, 0, 0], "sair de cima desfaz o destaque");
  board.updateSetDropTarget(st, 150, 180);
  board._dragState = st;
  board.onPointerUp({ pointerId: 1 });
  assert.equal(board.getListCards("b", false).map((c) => c.id).join(" "), "x b1 b2");
  assert.equal(board.kanban.cards.find((c) => c.id === "filho").listId, "b", "os cartões agrupados vão junto");
  assert.equal(picture(board), "[a+b] c", "o grupo continua recolhido");
});

test("clicar fora fecha a caixa de novo cartão e guarda o que estava escrito", async () => {
  const { board } = openBoard(["a", "b"]);
  let drawn = 0;
  board.renderBoardColumns = () => { drawn++; };
  const inside = {}, box = { value: "Meio escrito", closest: () => ({ contains: (el) => el === inside }) };
  board._document.getElementById = (id) => (id === "kanban-new-card-title-a" ? box : null);
  board.addingCardListId = "a";
  board.closeAddCardOnOutsideClick({ target: inside });
  assert.equal(board.addingCardListId, "a", "clique dentro não fecha");
  board._pressInNewCard = true;
  board.closeAddCardOnOutsideClick({ target: {} });
  assert.equal(board.addingCardListId, "a", "soltar fora uma seleção de texto não fecha");
  board._pressInNewCard = false;
  board.closeAddCardOnOutsideClick({ target: {} });
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual([board.addingCardListId, board._newCardDraft.text, drawn], [null, "Meio escrito", 1]);
  board.cancelAddCard();
  assert.equal(board._newCardDraft, null, "Cancelar descarta");
});

test("os cartões novos entram embaixo, ou em cima se a pessoa escolher, e a escolha fica guardada", () => {
  const { board, memory } = openBoard(["a", "b"]);
  let title = "";
  board._document.getElementById = (id) => (id === "kanban-new-card-title-a" ? { value: title } : null);
  const add = (text) => {
    title = text;
    board.submitNewCard("a");
    return board.getListCards("a", false).map((c) => c.title).join(" ");
  };
  add("um");
  assert.equal(add("dois"), "um dois", "o padrão é embaixo");
  board.toggleNewCardsPlace();
  assert.equal(add("três"), "três um dois");
  assert.equal(add("quatro"), "quatro três um dois");
  board.newCardsOnTop = false;
  board.loadPrefs();
  assert.equal(board.newCardsOnTop, true);

  board._window.APP.currentPaper = { sections: [{ id: "s1", title: "S1", order: 0 }, { id: "s2", title: "S2", order: 1 }] };
  board.generateCardsFromSections();
  assert.equal(board.getListCards("a", false).map((c) => c.title).join(" "), "S1 S2 quatro três um dois", "as seções entram juntas, na ordem delas");
  board.toggleNewCardsPlace();
  assert.equal(add("cinco"), "S1 S2 quatro três um dois cinco");
  assert.equal(JSON.parse([...memory.values()][0]).newCardsOnTop, false);
});

test("toda confirmação de exclusão abre com o foco no Excluir, para o Enter confirmar", () => {
  const { board } = openBoard(["a", "b"], { cards: ["x", "y"].map((id, order) => ({ id, listId: "a", order, title: id })) });
  let focused = 0;
  const btn = { focus: () => { focused++; } };
  board._document.getElementById = (id) => (id === "confirm-modal-btn" ? btn : id === "confirm-modal-text" ? {} : null);
  Object.assign(board._window, { openModal() {}, closeModal() {} });
  Object.assign(board, { closeCardWindow() {}, renderWorkspace() {}, syncArchiveButton() {} });
  const enter = (ask) => { const before = focused; ask(); assert.equal(focused, before + 1); btn.onclick(); };
  enter(() => { board.editingCardId = "x"; board.promptDeleteEditingCard(); });
  assert.equal(board.kanban.cards.map((c) => c.id).join(), "y");
  enter(() => board.promptClearList("a"));
  assert.equal(board.kanban.cards.length, 0);
  enter(() => board.promptDeleteLists(["b"]));
  assert.equal(board.kanban.lists.length, 1);
  board.kanban.archived = [{ list: { id: "z", title: "z" }, cards: [] }];
  enter(() => board.promptDeleteArchived("z"));
  assert.equal(board.kanban.archived.length, 0);
  let held = false;
  btn.onkeydown({ key: "Enter", repeat: true, preventDefault: () => { held = true; } });
  assert.ok(held, "segurar o Enter não confirma sozinho");
});

test("a cópia de um cartão fica logo abaixo dele, também dentro de um grupo de cartões", () => {
  const cards = ["x", "y"].map((id, order) => ({ id, listId: "a", order, title: id })).concat(["f", "g"].map((id, order) => ({ id, listId: "a", order, parentId: "y", title: id })));
  const { board } = openBoard(["a"], { cards });
  board.closeCardWindow = () => {};
  board.newCardsOnTop = true;
  const copy = (id) => { board.editingCardId = id; board.duplicateEditingCard(); };
  const titles = (list) => list.map((c) => c.title).join(", ");
  copy("x");
  assert.equal(titles(board.getListCards("a", false)), "x, x (cópia), y");
  copy("f");
  assert.equal(titles(board.getGroupChildren("y")), "f, f (cópia), g");
  copy("y");
  assert.equal(titles(board.getListCards("a", false)), "x, x (cópia), y, y (cópia)");
  assert.equal(board.getGroupChildren("y").length, 3, "os agrupados continuam com o original");
});

test("Delete exclui as listas selecionadas, uma ou várias, e respeita quem está digitando ou por cima", () => {
  const { board } = openBoard(["a", "b", "c"], { cards: ["a", "c"].map((id) => ({ id: `${id}1`, listId: id, order: 0, title: id })) });
  const text = {}, btn = { focus() {} };
  board._document.getElementById = (id) => (id === "confirm-modal-btn" ? btn : id === "confirm-modal-text" ? text : null);
  Object.assign(board._window, { openModal() {}, closeModal() {} });
  board.renderWorkspace = () => {};
  board._window.APP.activeTab = "quadro";
  const press = (field = null) => { text.textContent = ""; board.onDeleteKey({ key: "Delete", target: { closest: () => field }, preventDefault() {} }); return text.textContent; };
  assert.equal(press(), "", "sem seleção, nada");
  board.selectedListIds = new Set(["a", "c"]);
  assert.equal(press({}), "", "digitando, nada");
  board._document.querySelectorAll = (q) => (q.includes("-modal") ? [{ getClientRects: () => [1] }] : []);
  assert.equal(press(), "", "com uma janela aberta, nada");
  board._document.querySelectorAll = () => [];
  assert.equal(press(), 'Excluir 2 listas: "a", "c" e os 2 cartões delas?');
  btn.onclick();
  assert.deepEqual([picture(board), board.kanban.cards.length, board.selectedListIds.size], ["b", 0, 0]);
  board.selectedListIds = new Set(["b"]);
  assert.equal(press(), 'Excluir a lista "b"?');
});

const parentOf = (board) => board.kanban.listGroups[0]?.parentId;
const shadows = (board) => (board.buildColumnsHTML().match(/class="kanban-stack-shadow"/g) || []).length;

test("soltar uma lista sobre outra faz dela a pai, com uma sombra para cada filha", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  board.stackLists("c", "a");
  assert.equal(picture(board), "[c+a] b d");
  assert.deepEqual([parentOf(board), shadows(board)], ["c", 1]);
  board.stackLists("b", "c");
  assert.equal(picture(board), "[c+a+b] d", "solta sobre a pilha, entra como filha");
  assert.deepEqual([parentOf(board), shadows(board)], ["c", 2]);
  const html = board.buildColumnsHTML();
  assert.match(html, /data-kanban-list-id="c"/);
  assert.doesNotMatch(html, /data-kanban-list-id="[ab]"/);
  board.stackLists("c", "d");
  assert.deepEqual([picture(board), parentOf(board), shadows(board)], ["[c+a+b+d]", "c", 3], "a pilha arrastada adota o alvo");
});

test("a família pode ser aberta, separada e juntada de novo", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  board.stackLists("a", "b");
  board.toggleListSet("a", false);
  assert.equal(picture(board), "a+b c d");
  assert.equal(board.canStackLists("b", "a"), false, "lado a lado, arrastar troca a ordem");
  board.moveListsBefore(["b"], null);
  assert.equal(picture(board), "a c d b");
  assert.match(board.buildColumnsHTML(), /is-parent-list[^>]*data-kanban-list-id="a"/s);
  assert.match(board.buildColumnsHTML(), /is-child-list[^>]*data-kanban-list-id="b"/s);
  board.toggleListSet("a", true);
  assert.equal(picture(board), "[a+b] c d", "colapsar pela pai chama as filhas");
  board.toggleListSet("a", false);
  board.moveListsBefore(["b"], null);
  board.stackLists("b", "a");
  assert.deepEqual([picture(board), parentOf(board)], ["[a+b] c d", "a"], "a filha que volta continua filha");
});

test("sem a lista pai, uma filha assume; trocar de pai e excluir também funcionam", () => {
  const { board } = openBoard(["a", "b", "c"]);
  board.stackLists("a", "b");
  board.stackLists("c", "a");
  board.toggleListSet("a", false);
  board.setParentList("c");
  assert.equal(parentOf(board), "c");
  board.ungroupLists(["c"]);
  assert.deepEqual([picture(board), parentOf(board)], ["a+b c", "a"]);
  const again = board.normalizeRecord(JSON.parse(JSON.stringify(board.kanban)), "global");
  assert.equal(again.listGroups[0].parentId, "a", "a família sobrevive a gravar e abrir");
});

test("lista e grupo comum: entra como igual, e o grupo arrastado leva o alvo", () => {
  const { board } = openBoard(["a", "b", "c", "d"]);
  board.groupLists(["a", "b"]);
  board.stackLists("d", "a");
  assert.deepEqual([picture(board), parentOf(board)], ["a+d+b c", undefined]);
  board.toggleListSet("a", true);
  board.stackLists("a", "c");
  assert.equal(picture(board), "[a+d+b+c]");
});

test("na pilha, o cartão entra na posição escolhida da lista pai", () => {
  const { board } = openBoard(["a", "b", "c"], { cards: [...["a1", "a2"].map((id, order) => ({ id, listId: "a", order, title: id })), { id: "x", listId: "c", order: 0, title: "x" }] });
  board.stackLists("a", "b");
  const drop = (y) => {
    const items = board.getListCards("a", false).filter((c) => c.id !== "x").map((c, i) => ({ dataset: { kanbanCardId: c.id }, matches: (q) => q === ".kanban-card", closest: () => null, getBoundingClientRect: () => ({ left: 0, right: 300, width: 300, top: i * 100, bottom: i * 100 + 100, height: 100 }) }));
    const host = { children: items, insertBefore() {}, appendChild() {}, querySelectorAll: () => items };
    const col = { dataset: { kanbanListId: "a" }, classList: { contains: () => false }, querySelector: () => host, getBoundingClientRect: () => ({ left: 0, right: 300 }) };
    board._document.querySelectorAll = (q) => (q.includes("is-collapsed") ? [] : [col]);
    const st = { id: "x", kind: "card" };
    board.updateCardDropTarget(st, 150, y);
    assert.equal(st.groupTargetId, null);
    board.moveCardToPosition(st.id, st.targetListId, st.targetIndex);
    return board.getListCards("a", false).map((c) => c.id).join(" ");
  };
  assert.equal(drop(5), "x a1 a2");
  assert.equal(drop(105), "a1 x a2");
  assert.equal(drop(400), "a1 a2 x");
});

test("o menu da família", () => {
  const { board } = openBoard(["a", "b"]);
  const ids = (...lists) => board.listMenuActions(lists, lists[0], () => {}).map((x) => x.id).join(" ");
  board.stackLists("a", "b");
  assert.equal(ids("a", "b"), "expandir page:cor page:pintar renomear cartao novos-cartoes novos-checklist minimizar arquivar excluir-lista excluir-listas");
  board.toggleListSet("a", false);
  assert.equal(ids("b"), "recolher page:cor pai excluir page:pintar renomear cartao novos-cartoes novos-checklist minimizar esquerda arquivar excluir-lista");
});

test("as opções que ficavam nos três pontinhos estão no menu da lista", () => {
  const { board } = openBoard(["a", "b", "c"], { cards: [{ id: "k", listId: "b", title: "k" }] });
  const actions = board.listMenuActions(["b"], "b", () => {});
  assert.equal(actions.map((x) => x.id).join(" "), "page:pintar renomear cartao novos-cartoes novos-checklist minimizar esquerda direita limpar arquivar excluir-lista");
  actions.find((x) => x.id === "esquerda").run();
  assert.equal(picture(board), "b a c");
  assert.doesNotMatch(board.buildColumnsHTML(), /Opções da lista/);
});

test("a lista minimizada esconde os cartões e recebe os novos sempre no topo", () => {
  const { board } = openBoard(["a", "b"], { cards: ["a1", "a2"].map((id, order) => ({ id, listId: "a", order, title: id })).concat(["x", "y"].map((id, order) => ({ id, listId: "b", order, title: id }))) });
  const menu = () => board.listMenuActions(["a"], "a", () => {}).find((x) => /minimizar|expandir-lista/.test(x.id));
  assert.equal(menu().id, "minimizar");
  menu().run();
  assert.match(board.buildColumnsHTML(), /is-minimized[^>]*data-kanban-list-id="a"/s);
  assert.doesNotMatch(board.buildColumnsHTML(), /data-kanban-card-id="a1"/);

  const classes = new Set(["is-minimized"]);
  const col = { dataset: { kanbanListId: "a" }, classList: { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, getBoundingClientRect: () => ({ left: 0, right: 148 }) };
  board._document.querySelectorAll = (q) => (q.includes("is-collapsed") ? [] : [col]);
  for (const id of ["x", "y"]) {
    const st = { id, kind: "card", active: true, pointerId: 1 };
    board.updateCardDropTarget(st, 70, 700);
    assert.ok(classes.has("is-card-target"));
    board._dragState = st;
    board.onPointerUp({ pointerId: 1 });
  }
  assert.equal(board.getListCards("a", false).map((c) => c.id).join(" "), "y x a1 a2");

  board.searchQuery = "a1";
  assert.match(board.buildColumnsHTML(), /data-kanban-card-id="a1"/, "a busca mostra o resultado");
  board.searchQuery = "";
  assert.equal(board.normalizeRecord(JSON.parse(JSON.stringify(board.kanban)), "global").lists[0].minimized, true, "continua minimizada ao reabrir");
  board._suppressClickUntil = 0;
  assert.equal(menu().id, "expandir-lista");
  menu().run();
  assert.doesNotMatch(board.buildColumnsHTML(), /is-minimized/);
});

test("arrastar uma filha para fora do conjunto a tira da família", () => {
  const family = () => {
    const { board } = openBoard(["a", "b", "c", "d"]);
    board.stackLists("a", "b");
    board.stackLists("c", "a");
    board.toggleListSet("a", false);
    return board;
  };
  const drag = (board, id, x, y, beforeListId) => {
    const st = { id, kind: "list", active: true, pointerId: 1, beforeListId, sourceEl: { classList: { remove() {} }, closest: () => ({ getBoundingClientRect: () => ({ left: 300, right: 1200, top: 100, bottom: 500 }) }) } };
    board.updateLeavingFamily(st, x, y, false);
    board._dragState = st;
    board.onPointerUp({ pointerId: 1 });
    return `${picture(board)} | ${board.kanban.lists.filter((l) => l.groupId).map((l) => l.id).join("")}`;
  };
  assert.equal(picture(family()), "a+b+c d");
  assert.equal(drag(family(), "b", 1300, 120, null), "a+c d b | ac", "para a direita");
  assert.equal(drag(family(), "c", 1201, 120, "d"), "a+b c d | ab", "logo ao lado também conta como fora");
  assert.equal(drag(family(), "c", 100, 120, "a"), "c a+b d | ab", "para a esquerda");
  assert.equal(drag(family(), "b", 700, 700, "c"), "a+c b d | ac", "para baixo, sem partir o conjunto");
  assert.equal(drag(family(), "c", 500, 90, "b"), "a+c+b d | acb", "dentro da borda só muda a ordem");
  assert.equal(drag(family(), "a", 1300, 120, null), "b+c d a | bca", "a pai se separa, mas continua no grupo");
});

test("cada lista filtra os próprios cartões por etiqueta e prioridade", () => {
  const cards = [["a1", "a", ["l1"], "high"], ["a2", "a", [], "high"], ["a3", "a", ["l1"], "low"], ["b1", "b", [], "none"]].map(([id, listId, labelIds, priority], order) => ({ id, listId, labelIds, priority, order, title: id }));
  const { board } = openBoard(["a", "b"], { cards, labels: [{ id: "l1", name: "Teoria", color: "indigo" }] });
  const seen = (id) => board.getListCards(id).map((c) => c.id).join(" ");
  board.setListFilter("a", "label", "l1");
  assert.deepEqual([seen("a"), seen("b")], ["a1 a3", "b1"], "a outra lista não muda");
  assert.match(board.buildColumnsHTML(), /2\/3/);
  assert.match(board.buildColumnsHTML(), /Etiqueta: Teoria/);
  board.setListFilter("a", "priority", "low");
  assert.equal(seen("a"), "a3", "os dois filtros valem juntos");
  board.setListFilter("a", "label", null);
  assert.equal(seen("a"), "a3");
  board.setListFilter("a", "priority", null);
  board.setListFilter("a", "label", "l1");
  board.kanban.labels = [];
  assert.equal(seen("a"), "a1 a2 a3", "etiqueta excluída deixa de filtrar");
});

test("com Ctrl, a lista filtra por várias etiquetas ao mesmo tempo", () => {
  const cards = [["a1", ["l1"]], ["a2", ["l1", "l2"]], ["a3", ["l2"]], ["a4", []]].map(([id, labelIds], order) => ({ id, listId: "a", labelIds, order, title: id }));
  const { board } = openBoard(["a"], { cards, labels: [{ id: "l1", name: "Teoria", color: "indigo" }, { id: "l2", name: "Prova", color: "rose" }] });
  const seen = () => board.getListCards("a").map((c) => c.id).join(" ");
  let onClick;
  const options = [0, 1, 2].map((index) => ({ dataset: { index }, on: false, classList: { toggle(_, on) { options[index].on = on; } }, setAttribute() {} }));
  board.openAnchoredMenu = () => ({ addEventListener: (_, fn) => { onClick = fn; }, querySelectorAll: () => options });
  const click = (index, ctrlKey) => onClick({ ctrlKey, stopPropagation() {}, target: { closest: () => options[index] } });
  const marked = () => options.filter((o) => o.on).map((o) => o.dataset.index).join(" ");
  board.openListFilterMenu("a", "label", {});
  click(1, true);
  assert.deepEqual([seen(), marked()], ["a1 a2", "1"]);
  click(2, true);
  assert.deepEqual([seen(), marked()], ["a2", "1 2"], "só o cartão que tem as duas");
  assert.match(board.buildColumnsHTML(), /Etiquetas: Teoria, Prova/);
  click(1, true);
  assert.deepEqual([seen(), marked()], ["a2 a3", "2"], "Ctrl de novo tira a etiqueta");
  click(2, true);
  assert.deepEqual([seen(), marked()], ["a1 a2 a3 a4", "0"], "sem nenhuma, volta a Todas");
  click(1, true);
  click(2, false);
  assert.equal(seen(), "a2 a3", "sem Ctrl, fica só a clicada");
  click(0, false);
  assert.equal(seen(), "a1 a2 a3 a4");
});

test("com a lista filtrada, soltar um cartão respeita os que estão escondidos", () => {
  const cards = ["a1", "a2", "a3"].map((id, order) => ({ id, listId: "a", order, priority: id === "a2" ? "none" : "high", title: id })).concat({ id: "x", listId: "b", order: 0, priority: "high", title: "x" });
  const { board } = openBoard(["a", "b"], { cards });
  board.setListFilter("a", "priority", "high");
  const items = board.getListCards("a").map((c, i) => ({ dataset: { kanbanCardId: c.id }, matches: (q) => q === ".kanban-card", closest: () => null, getBoundingClientRect: () => ({ left: 0, right: 300, width: 300, top: i * 100, bottom: i * 100 + 100, height: 100 }) }));
  const host = { children: items, insertBefore() {}, appendChild() {}, querySelectorAll: () => items };
  const col = { dataset: { kanbanListId: "a" }, classList: { contains: () => false }, querySelector: () => host, getBoundingClientRect: () => ({ left: 0, right: 300 }) };
  board._document.querySelectorAll = (q) => (q.includes("is-collapsed") ? [] : [col]);
  const st = { id: "x", kind: "card" };
  board.updateCardDropTarget(st, 150, 105);
  board.moveCardToPosition("x", st.targetListId, st.targetIndex);
  assert.equal(board.getListCards("a", false).map((c) => c.id).join(" "), "a1 a2 x a3");
});

const fullBoard = () => {
  const { board } = openBoard(["a", "b", "c"], {
    labels: [{ id: "l1", name: "Teoria", color: "indigo" }],
    cards: [{ id: "p", listId: "a", order: 0, title: "Pai", labelIds: ["l1"], priority: "high", dueDate: "2026-12-30", coverColor: "rose", coverImage: "", description: "**oi**", checklist: [{ id: "k1", text: "Item", done: true }] },
      { id: "f", listId: "a", order: 0, parentId: "p", title: "Filho", coverImage: "data:image/png;base64,iVBORw0KGgo=" }, { id: "z", listId: "c", order: 0, title: "Z" }]
  });
  board.stackLists("a", "b");
  board.setListMinimized(board.kanban.lists.find((l) => l.id === "c"), true);
  return board;
};
const essence = (k) => ({ lists: k.lists.map((l) => [l.title, !!l.groupCollapsed, !!l.minimized]), cards: k.cards.map((c) => [c.title, k.lists.find((l) => l.id === c.listId)?.title, k.cards.find((p) => p.id === c.parentId)?.title, c.priority || "none", (c.labelIds || []).map((id) => k.labels.find((l) => l.id === id).name).join()]), parents: k.listGroups.map((g) => k.lists.find((l) => l.id === g.parentId)?.title) });
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("exportar e importar devolve o mesmo quadro", () => {
  const from = fullBoard(), { board: to } = openBoard(["x"]);
  to.renderWorkspace = () => {};
  const read = to.readBoardFiles(JSON.stringify(from.buildBoardFile())).files[0].board;
  same(read.lists, from.kanban.lists);
  assert.equal(read.cards[0].description, "**oi**");
  same(read.cards[0].checklist, from.kanban.cards[0].checklist);
  assert.equal(read.cards[1].coverImage, "data:image/png;base64,iVBORw0KGgo=");
  to.applyImportedBoard(read, "replace");
  assert.equal(to.kanban.kanban_id, "global");
  assert.deepEqual(to.kanban.cards.map((c) => c.id).join(), "p,f,z", "os ids ficam, para os links do PDF");
});

test("de um backup geral, só o quadro é aproveitado", () => {
  const from = fullBoard(), { board: to } = openBoard(["x"]);
  const backup = { type: "backup", schema_version: "1.0", paper_data: { paper_id: "doc" }, user_state: { a: 1 }, board: { nodes: [] }, kanban: from.kanban };
  const read = to.readBoardFiles("\uFEFF" + JSON.stringify(backup)).files[0].board;
  same(read.lists, from.kanban.lists);
  assert.equal(read.kanban_id, "global", "entra no quadro aberto, não no documento do backup");
  assert.deepEqual(Object.keys(read).sort().join(), "archived,automations,cards,coverPalette,kanban_id,labels,listGroups,lists,updated_at");
});

test("juntar mantém o que havia e aproveita as etiquetas iguais", () => {
  const from = fullBoard(), to = fullBoard();
  to.renderWorkspace = () => {};
  const before = essence(to.kanban);
  to.applyImportedBoard(to.readBoardFiles(JSON.stringify(from.buildBoardFile())).files[0].board, "add");
  const after = essence(to.kanban);
  same(after.cards, [...before.cards, ...before.cards]);
  same(after.lists, [...before.lists, ...before.lists]);
  same(after.parents, ["a", "a"]);
  assert.equal(to.kanban.labels.length, 1);
  assert.equal(new Set(to.kanban.cards.map((c) => c.id)).size, 6);
});

test("arquivo errado é recusado com explicação, e um malicioso é limpo", () => {
  const { board } = openBoard(["a"]);
  assert.throws(() => board.readBoardFiles("{"), /JSON válido/);
  assert.throws(() => board.readBoardFiles('{"type":"tutorial"}'), /não é um backup/);
  assert.throws(() => board.readBoardFiles("null"), /não é um backup/);
  assert.throws(() => board.readBoardFiles('{"type":"backup","paper_data":{}}'), /não tem um quadro/);
  const evil = "x');alert(1)//";
  board.kanban = board.readBoardFiles(JSON.stringify({ type: "paperdash-quadro", kanban: {
    labels: [{ id: evil, name: "<img>", color: '"><script>' }], lists: [{ id: evil, title: "<b>oi</b>", groupId: evil }, { id: "k", groupId: evil }], listGroups: [{ id: evil, color: "red" }],
    cards: [{ id: evil, listId: evil, title: "<i>", labelIds: [evil], priority: "constructor", coverImage: 'data:image/png,a")x', paperRef: { kind: "section", id: evil } }, { id: "solto", listId: "sumiu" }, null] } })).files[0].board;
  const html = board.buildColumnsHTML();
  assert.doesNotMatch(html, /alert|<script|<img>|<b>oi|<i>/);
  assert.equal(board.kanban.cards.length, 2);
  assert.equal(board.kanban.cards[0].listId, board.kanban.lists[0].id, "as referências acompanham o id trocado");
  assert.equal(board.kanban.cards[1].listId, board.kanban.lists[0].id, "cartão sem lista vai para a primeira");
  assert.equal(board.kanban.cards[0].labelIds[0], board.kanban.labels[0].id);
});

const withCards = () => openBoard(["a", "b", "c", "d"], { cards: [{ id: "a1", listId: "a", order: 0, title: "a1" }, { id: "b1", listId: "b", order: 0, title: "b1" }, { id: "b2", listId: "b", order: 0, parentId: "b1", title: "b2" }] }).board;
const order = (board) => board.kanban.lists.map((l) => l.id).join("");

test("arquivar tira do quadro sem excluir, e restaurar devolve no lugar com os cartões", () => {
  const board = withCards();
  board.archiveLists(["b"]);
  assert.deepEqual([order(board), board.kanban.cards.length, board.kanban.archived.length], ["acd", 1, 1]);
  assert.match(board.buildArchiveHTML(), /<b>b<\/b><span>2 cartões/);
  assert.match(board.buildArchiveButtonHTML(), /Listas arquivadas \(1\)/);
  assert.equal(board.isBlankBoard(), false);
  board.restoreLists(["b"]);
  assert.deepEqual([order(board), board.kanban.archived.length], ["abcd", 0]);
  assert.equal(board.getGroupChildren("b1")[0].id, "b2");
});

test("o grupo é refeito quando as listas dele voltam juntas ou ele ainda existe", () => {
  const board = withCards();
  board.stackLists("a", "b");
  board.archiveLists(["a", "b"]);
  assert.deepEqual([picture(board), board.kanban.listGroups.length], ["c d", 0]);
  board.restoreLists(["a", "b"]);
  assert.deepEqual([picture(board), parentOf(board)], ["a+b c d", "a"]);
  board.stackLists("c", "a");
  board.toggleListSet("a", true);
  board.archiveLists(["b"]);
  assert.equal(picture(board), "[a+c] d");
  board.restoreLists(["b"]);
  assert.equal(picture(board).split(" ").length, 2, "volta para dentro da pilha recolhida");
  board.archiveLists(["a"]);
  board.archiveLists(board.kanban.lists.map((l) => l.id));
  board.restoreLists(["a"]);
  assert.equal(picture(board), "a", "sozinha, volta sem grupo");
});

test("as arquivadas vão no JSON, na troca de quadro e ao juntar", () => {
  const board = withCards();
  board.stackLists("a", "b");
  board.archiveLists(["a", "b"]);
  const text = JSON.stringify(board.buildBoardFile()), read = () => board.readBoardFiles(text).files[0].board;
  const brief = (k) => k.archived.map((x) => [x.archivedAt, x.index, x.list, x.group, x.cards.map((c) => [c.id, c.listId, c.parentId, c.title])]);
  same(brief(read()), brief(board.kanban));
  assert.equal(read().cards.length, 0);
  const { board: other } = openBoard(["z"]);
  other.renderWorkspace = () => {};
  other.applyImportedBoard(other.readBoardFiles(text).files[0].board, "add");
  other.restoreLists(other.kanban.archived.map((x) => x.list.id));
  assert.deepEqual([other.kanban.lists.map((l) => l.title).join(""), other.kanban.cards.length, other.kanban.listGroups.length], ["zabcd", 3, 1]);
  assert.ok(other.kanban.cards.every((c) => other.kanban.lists.some((l) => l.id === c.listId)));
  assert.equal(board.normalizeRecord({ lists: [], archived: [null, { list: {} }, { list: { id: "k", title: "k" } }] }, "x").archived.length, 1);
});

test("a data de criação sai no formato daqui, e não aparece no cartão dentro da lista", () => {
  const when = new Date(2026, 11, 5, 9, 7).toISOString();
  const { board } = openBoard(["a"], { cards: [{ id: "k", listId: "a", title: "k", createdAt: when }] });
  assert.equal(board.formatCreatedAt(when), "05/12/2026 às 09:07");
  assert.equal(board.formatCreatedAt(undefined) + board.formatCreatedAt("ontem"), "", "sem data válida, não inventa");
  assert.doesNotMatch(board.buildColumnsHTML(), /Criado em/);
});

test("com o cartão perto da borda, a lista rola sozinha e acelera", () => {
  const { board } = openBoard(["a"]);
  const rect = { top: 100, bottom: 700 }, speed = (y) => board.cardAutoScrollSpeed(rect, y);
  assert.equal(speed(400), 0, "no meio não rola");
  assert.ok(speed(180) < 0 && speed(140) < speed(180) && speed(60) < speed(140), "para cima, cada vez mais rápido");
  assert.ok(speed(620) > 0 && speed(660) > speed(620) && speed(740) > speed(660), "para baixo, cada vez mais rápido");
  assert.equal(speed(-5000), speed(-4000), "com limite");

  const frames = [], host = { scrollTop: 300, getBoundingClientRect: () => rect }, st = { scrollHost: host, lastX: 10, lastY: 110 };
  board._window.requestAnimationFrame = (fn) => frames.push(fn);
  let updates = 0;
  board.updateCardDropTarget = () => { updates++; };
  board._dragState = st;
  board.startCardAutoScroll(st);
  for (let t = 0; t <= 320; t += 16) frames.shift()(t);
  assert.ok(host.scrollTop < 250, "segue rolando com o ponteiro parado");
  assert.ok(updates > 5);
  board._dragState = null;
  frames.shift()(400);
  assert.equal(frames.length, 0, "para ao soltar");
});

test("Ctrl+Enter e Shift+Enter salvam o cartão, só com a janela dele aberta e nada por cima", () => {
  const { board } = openBoard(["a"]);
  const hidden = { "kanban-card-modal": false, "confirm-modal": true };
  board._document.getElementById = (id) => (id in hidden ? { classList: { contains: () => hidden[id] } } : null);
  let saved = 0;
  board.saveCardModal = () => { saved++; };
  const press = (keys) => { const before = saved; board.onCardModalSaveKey({ key: "Enter", preventDefault() {}, stopPropagation() {}, ...keys }); return saved - before; };
  assert.deepEqual([press({ ctrlKey: true }), press({ shiftKey: true }), press({ metaKey: true })], [1, 1, 1]);
  assert.deepEqual([press({}), press({ ctrlKey: true, key: "a" }), press({ ctrlKey: true, repeat: true })], [0, 0, 0]);
  board.descFullscreenOpen = true;
  assert.equal(press({ ctrlKey: true }), 0, "na descrição em tela cheia, volta para o cartão");
  board.descFullscreenOpen = false;
  hidden["confirm-modal"] = false;
  assert.equal(press({ ctrlKey: true }), 0);
  hidden["confirm-modal"] = hidden["kanban-card-modal"] = true;
  assert.equal(press({ ctrlKey: true }), 0);
});

test("o vínculo com o artigo vem desligado, e a escolha da pessoa é lembrada", () => {
  const { board, memory } = openBoard(["a"]);
  assert.equal(board.showPaperRef, false);
  memory.set("paperdash-quadro-prefs-v1", JSON.stringify({ showPaperRef: true, newCardsOnTop: true }));
  board.loadPrefs();
  assert.deepEqual([board.showPaperRef, board.newCardsOnTop], [false, true], "o ligado antigo era só o padrão");
  board.showPaperRef = true;
  board.savePrefs();
  board.showPaperRef = false;
  board.loadPrefs();
  assert.equal(board.showPaperRef, true);
});
