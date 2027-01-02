// Automações do Quadro na tela: o botão, o painel, a janela da regra e o aviso com Desfazer, e o que fica gravado.
//   node tests/quadro/automacoes-tela.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { plain } from "./mesa.mjs";
import { abrirTela } from "./tela.mjs";

const JANELA = "#kanban-automation-modal", PAINEL = ".kanban-automation-menu", AVISO = "#kanban-automation-toast", BOTAO = "#kanban-automation-btn";
const limpa = { color: "default", priority: "none", removeLabels: "all" };
// Listas a (x, y), b (z) e c, com a regra de a para b
function comRegra(actions = limpa) {
  const q = abrirTela("a: x y", "b: z", "c:");
  const id = q.board.saveAutomation({ from: "a", to: "b", actions });
  q.barra();
  q.contas.gravacoes = 0;
  return { ...q, id, regras: () => plain(q.board.kanban.automations) };
}
const pintar = (q, id) => Object.assign(q.cartao(id), { color: "#112233", priority: "high", labelIds: ["e1", "e2"] });
const cara = (q, id) => { const c = q.cartao(id); return plain([c.color ?? null, c.priority, c.labelIds]); };
const CHEIO = ["#112233", "high", ["e1", "e2"]], VAZIO = [null, "none", []];
const mover = (q, id = "x") => { pintar(q, id); q.board.moveCardToPosition(id, "b", 0); q.esperar(1); };

/* ---------- a janela da regra ---------- */

test("criar uma regra pela janela: diz o que falta, salva só completa e volta ao painel", () => {
  const q = abrirTela("a: x", "b:");
  q.clicar(BOTAO);
  q.clicar('[data-auto="new"]');
  const falta = () => [q.texto(".kb-auto-missing"), q.$(".kb-auto-save").disabled];
  assert.deepEqual(falta(), ["Escolha a lista de origem", true]);
  q.escolher("kb-auto-from", "a");
  assert.deepEqual(falta(), ["Escolha a lista de destino", true]);
  q.escolher("kb-auto-to", "b");
  assert.deepEqual(falta(), ["Marque pelo menos uma ação", true]);
  q.clicar(".kb-auto-field");
  for (const k of ["color:default", "priority:high", "add:e1", "remove:e2"]) q.clicar(`[data-k="${k}"]`);
  assert.deepEqual([q.texto(".kb-auto-field span"), q.$$(".kb-auto-chip").length, ...falta()], ["4 ações", 4, "", false]);
  q.contas.gravacoes = 0;
  q.clicar(".kb-auto-save");
  const [{ id, ...regra }] = plain(q.board.kanban.automations);
  assert.deepEqual(regra, { from: "a", to: "b", on: true, fromName: "a", toName: "b", actions: { color: "default", priority: "high", removeLabels: ["e2"], addLabels: ["e1"] } });
  assert.ok(id && q.contas.gravacoes > 0, "a regra é gravada");
  assert.deepEqual([q.$(JANELA), !!q.$(PAINEL), q.$(BOTAO).getAttribute("title")], [null, true, "Automações (1 ligada)"]);
});

test("a etiqueta que vai para o grupo oposto sai do outro, e a janela avisa", () => {
  const q = comRegra();
  q.board.openAutomationEditor();
  q.clicar(".kb-auto-field");
  q.clicar('[data-k="add:e1"]');
  q.clicar('[data-k="remove:e1"]');
  assert.equal(q.texto(".kb-auto-pop-foot span"), "“Lab” saiu de Ganhar.");
  assert.deepEqual(["add:e1", "remove:e1"].map((k) => q.$(`[data-k="${k}"]`).getAttribute("aria-checked")), ["false", "true"]);
  q.clicar('.kb-auto-chips [data-act="drop"]');
  assert.equal(q.$$(".kb-auto-chip").length, 0, "o × da ficha desmarca");
});

test("editar muda só a regra aberta, e uma desligada continua desligada", () => {
  const q = comRegra();
  q.board.saveAutomation({ from: "b", to: "c", actions: { priority: "low" } });
  q.board.toggleAutomation(q.id, false);
  const [, outra] = q.regras();
  q.board.openAutomationEditor(q.id);
  q.clicar(`${JANELA} [data-k="priority:medium"]`);
  q.clicar(".kb-auto-save");
  assert.deepEqual(q.regras().map((r) => [r.id, r.on, r.actions.priority]), [[q.id, false, "medium"], [outra.id, true, "low"]]);
});

test("cancelar não muda nada, no botão e no Esc", () => {
  for (const sair of [(q) => q.clicar(".kb-auto-cancel"), (q) => q.tecla("Escape")]) {
    const q = comRegra(), antes = q.regras();
    q.board.openAutomationEditor(q.id);
    q.clicar(`${JANELA} [data-k="priority:low"]`);
    sair(q);
    assert.deepEqual([q.$(JANELA), q.regras(), q.contas.gravacoes], [null, antes, 0]);
  }
});

test("par que já tem regra não é salvo, e a janela leva à existente", () => {
  const q = comRegra();
  q.board.openAutomationEditor();
  q.escolher("kb-auto-from", "a");
  q.escolher("kb-auto-to", "b");
  q.clicar(`${JANELA} [data-k="priority:low"]`);
  assert.equal(q.$(".kb-auto-save").disabled, true);
  q.clicar('[data-act="twin"]');
  assert.deepEqual([q.$$(JANELA).length, q.texto("#kb-auto-title"), q.regras().length], [1, "Editar regra", 1]);
});

test("Esc fecha primeiro as ações e depois a janela; as setas dão a volta; nada fica ouvindo", () => {
  const q = comRegra(), antes = q.ouvindo();
  q.board.openAutomationEditor();
  q.clicar(".kb-auto-field");
  const primeiro = q.foco().dataset.k;
  q.tecla("ArrowUp");
  assert.notEqual(q.foco().dataset.k, primeiro);
  q.tecla("ArrowDown");
  assert.equal(q.foco().dataset.k, primeiro);
  q.tecla("Escape");
  assert.deepEqual([q.$(".kb-auto-pop").classList.contains("hidden"), !!q.$(JANELA)], [true, true]);
  q.tecla("Escape");
  assert.equal(q.$(JANELA), null);
  q.board.closeListFilterMenu();
  assert.equal(q.ouvindo(), antes);
});

test("trocar de quadro com a janela aberta não põe a regra no outro", () => {
  const q = comRegra();
  q.board.openAutomationEditor(q.id);
  q.clicar(`${JANELA} [data-k="priority:low"]`);
  q.board.kanban = q.board.normalizeRecord({ lists: [{ id: "a", title: "a" }, { id: "b", title: "b" }], cards: [] }, "outro");
  q.clicar(".kb-auto-save");
  assert.deepEqual([q.regras(), q.$(JANELA)], [[], null]);
});

/* ---------- o painel ---------- */

test("ligar e desligar grava, e o painel continua preso ao botão", () => {
  const q = comRegra();
  q.clicar(BOTAO);
  q.clicar('[data-auto="toggle"]');
  assert.deepEqual([q.regras()[0].on, q.contas.gravacoes, q.$(BOTAO).getAttribute("title")], [false, 1, "Automações"]);
  mover(q);
  assert.deepEqual(cara(q, "x"), CHEIO, "desligada, não faz nada");
  q.clicar('[data-auto="toggle"]');
  assert.equal(q.regras()[0].on, true);
  q.clicar(BOTAO);
  assert.equal(q.$(PAINEL), null, "clicar no botão fecha");
  q.clicar(BOTAO);
  q.clicar('[data-auto="toggle"]');
  q.tecla("Escape");
  assert.deepEqual([q.$(PAINEL), q.foco().isConnected], [null, true]);
});

test("apagar pergunta antes, e só então apaga e grava", () => {
  const q = comRegra();
  q.clicar(BOTAO);
  q.clicar('[data-auto="delete"]');
  assert.deepEqual([q.regras().length, q.$("#confirm-modal").classList.contains("hidden")], [1, false]);
  assert.match(q.texto("#confirm-modal-text"), /de “a” para “b”/);
  q.clicar("#confirm-modal-btn");
  assert.deepEqual([q.regras().length, q.contas.gravacoes, q.$(BOTAO).getAttribute("title")], [0, 1, "Automações"]);
});

test("regra de lista arquivada fica parada, e o painel restaura a lista", () => {
  const q = comRegra();
  q.board.archiveLists(["b"]);
  q.barra();
  q.clicar(BOTAO);
  assert.match(q.texto(".kb-auto-detail"), /“b” está arquivada/);
  q.clicar('[data-auto="toggle"]');
  assert.equal(q.regras()[0].on, true, "parada, não liga nem desliga");
  q.clicar('[data-auto="restore"]');
  assert.deepEqual([q.listas(), q.$(BOTAO).getAttribute("title")], [["a", "b", "c"], "Automações (1 ligada)"]);
});

test("regra de lista excluída mostra o último nome dela e pede outra", () => {
  const q = comRegra();
  q.board.editingListTitleId = "b";
  q.board.commitListTitle("b", "Feitos");
  q.board.kanban.lists = q.board.kanban.lists.filter((l) => l.id !== "b");
  q.clicar(BOTAO);
  assert.match(q.texto(".kb-auto-detail"), /“Feitos” foi excluída/);
  q.clicar('[data-auto="edit"]');
  assert.equal(q.texto(".kb-auto-missing"), "Escolha a lista de destino");
  q.escolher("kb-auto-to", "c");
  q.clicar(".kb-auto-save");
  assert.deepEqual([q.regras()[0].id, q.regras()[0].to, q.regras()[0].actions], [q.id, "c", limpa]);
});

test("com menos de duas listas não dá para criar regra", () => {
  const q = abrirTela("a: x");
  q.clicar(BOTAO);
  assert.equal(q.$('[data-auto="new"]').disabled, true);
});

test("nomes de listas e etiquetas com código aparecem como texto", () => {
  const q = comRegra({ addLabels: ["e1"], removeLabels: ["e2"] }), mau = '<img src="x" onerror="alert(1)">';
  q.board.kanban.lists[0].title = q.board.kanban.labels[0].name = mau;
  q.clicar(BOTAO);
  assert.ok(q.texto(PAINEL).includes("<img"));
  q.board.openAutomationEditor(q.id);
  assert.equal(q.$$("img").length, 0);
});

test("o botão faz parte da barra do Quadro", () => {
  const { board, ctx, $ } = abrirTela({ registro: { lists: [{ id: "a", title: "a" }], cards: [], labels: [] }, desenho: true });
  const main = ctx.document.createElement("div");
  main.id = "main-content";
  $("#kanban-workspace").replaceWith(main);
  ctx.KanbanFiles = null; // o gerenciador de arquivos ao lado não entra neste teste
  board.renderWorkspace();
  assert.ok($(BOTAO));
});

/* ---------- o aviso ---------- */

test("o aviso aparece quando a regra muda algo, e some sozinho", () => {
  const q = comRegra();
  q.board.moveCardToPosition("y", "b", 0);
  q.esperar(1);
  assert.equal(q.$(AVISO), null, "o cartão já era assim");
  mover(q);
  assert.equal(q.texto(`${AVISO} .toast-text`), "Automação aplicada");
  q.esperar(5900);
  assert.ok(q.$(AVISO));
  q.esperar(200);
  assert.equal(q.$(AVISO), null);
});

test("com o mouse em cima, o aviso espera", () => {
  const q = comRegra();
  mover(q);
  q.esperar(5000);
  q.mandar(AVISO, "mouseenter");
  q.esperar(20000);
  assert.ok(q.$(AVISO));
  q.mandar(AVISO, "mouseleave");
  q.esperar(1100);
  assert.equal(q.$(AVISO), null);
});

test("Desfazer no aviso devolve tudo e grava; o × só fecha", () => {
  const q = comRegra();
  mover(q);
  q.contas.gravacoes = 0;
  q.clicar(".kb-auto-undo");
  assert.deepEqual([cara(q, "x"), q.cartao("x").listId, q.contas.gravacoes, q.texto(AVISO)], [CHEIO, "b", 1, "Automação desfeita"]);
  const r = comRegra();
  mover(r);
  r.clicar(".kb-auto-x");
  assert.deepEqual([r.$(AVISO), cara(r, "x")], [null, VAZIO]);
});

test("dois movimentos: um aviso só, que desfaz o último; o Ctrl+Z desfaz o outro", () => {
  const q = comRegra();
  mover(q, "x");
  mover(q, "y");
  assert.equal(q.$$(AVISO).length, 1);
  q.clicar(".kb-auto-undo");
  assert.deepEqual([cara(q, "x"), cara(q, "y")], [VAZIO, CHEIO]);
  q.board.undoDeletion();
  assert.deepEqual(cara(q, "x"), CHEIO);
});

test("em outro quadro, o aviso antigo não desfaz nada e diz isso", () => {
  const q = comRegra(), lastro = { lists: [{ id: "b", title: "b" }], cards: [{ id: "x", listId: "b", title: "x", priority: "none" }] };
  mover(q);
  q.board.kanban = q.board.normalizeRecord(lastro, "outro");
  q.clicar(".kb-auto-undo");
  assert.deepEqual([q.cartao("x").priority, q.$(AVISO), q.avisos.at(-1)], ["none", null, ["Não há mais o que desfazer.", "info"]]);
});

test("em outra aba, desfazer não traz o Quadro para a tela", () => {
  const q = comRegra();
  mover(q);
  let desenhos = 0;
  q.board.renderBoardColumns = () => { desenhos++; };
  q.ctx.APP.activeTab = "secoes";
  q.clicar(".kb-auto-undo");
  assert.deepEqual([desenhos, cara(q, "x")], [0, CHEIO]);
});

/* ---------- arrastar, Ctrl+Z e arquivos ---------- */

test("soltar na lista, num cartão e num grupo cumprem a regra, para o cartão e os agrupados nele", () => {
  for (const [linhas, alvo, leva] of [[["a: x(f)", "b: z"], null, ["x", "f"]], [["a: x(f)", "b: z"], "z", ["x", "f"]], [["a: x", "b: z(g)"], "z", ["x"]]]) {
    const q = abrirTela(...linhas), { board } = q;
    board.saveAutomation({ from: "a", to: "b", actions: limpa });
    leva.forEach((id) => pintar(q, id));
    if (alvo) board.groupCards("x", alvo); else board.moveCardToPosition("x", "b", 0);
    for (const id of leva) assert.deepEqual([q.cartao(id).listId, cara(q, id)], ["b", VAZIO], `${linhas}: ${id}`);
  }
});

test("o Ctrl+Z segue a ordem do que foi feito, com automações e exclusões misturadas", () => {
  const q = comRegra(), { board } = q, estado = () => [q.cartao("x").priority, q.cartao("y").priority, !!q.cartao("z")];
  mover(q, "x");
  board.rememberDeletion({ cardIds: ["z"] });
  board.kanban.cards = board.kanban.cards.filter((c) => c.id !== "z");
  mover(q, "y");
  const passos = [1, 2, 3].map(() => { board.undoDeletion(); return estado(); });
  assert.deepEqual(passos, [["none", "high", false], ["none", "high", true], ["high", "high", true]]);
});

test("a pilha do Ctrl+Z tem limite para cada tipo", () => {
  const { board } = comRegra();
  for (let i = 0; i < 15; i++) { board.pushUndo({ i }); board.pushUndo({ automation: { i } }); }
  const dez = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  assert.deepEqual(plain([board._deletions.filter((e) => !e.automation).map((e) => e.i), board._deletions.filter((e) => e.automation).map((e) => e.automation.i)]), [dez, dez]);
});

test("regras estragadas no banco ou no arquivo: fica só o que dá para cumprir, e o resto igual", () => {
  const { board } = comRegra(), r = (actions, extra) => ({ id: "r", from: "a", to: "b", actions, ...extra });
  const limpar = (...regras) => plain(board.cleanAutomations(regras));
  assert.deepEqual(limpar(null, 1, {}, r({}, { id: 5 }), r({}, { from: "" }), r({}, { to: "a" })), []);
  assert.deepEqual(plain(board.cleanAutomations("x")), []);
  for (const ruim of [null, { color: "url(x)" }, { color: "red" }, { priority: "constructor" }, { priority: "urgente" }, { removeLabels: {} }, { addLabels: "e1" }, { addLabels: [1, null] }]) assert.deepEqual(limpar(r(ruim))[0].actions, {}, JSON.stringify(ruim));
  const boa = { ...r({ color: "#112233", priority: "low", removeLabels: "all", addLabels: ["e1"] }), on: false, fromName: "a", toName: "b" };
  assert.deepEqual(limpar(boa), [boa]);
  const guardado = plain(board.kanban);
  assert.deepEqual(plain(board.normalizeRecord(guardado, "global").automations), guardado.automations, "fechar e abrir não muda as regras");
});
