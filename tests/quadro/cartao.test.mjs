// A janela do cartão: o que ela mostra ao abrir, o que cada campo guarda ao salvar, e fechar sem salvar.
//   node tests/quadro/cartao.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirQuadro, El, plain } from "./mesa.mjs";

const CHEIO = { title: "Prova", description: "estudar", priority: "high", dueDate: "2026-04-05", labelIds: ["e1"], coverColor: "#112233", checklist: [{ id: "k1", text: "ler", done: true }, { id: "k2", text: "resumir", done: false }] };
function abrir(dados = CHEIO) {
  const q = abrirQuadro("a: x y");
  Object.assign(q.cartao("x"), plain(dados));
  q.board.openCardModal("x");
  return { ...q, titulo: q.campo("kanban-card-title-input"), texto: q.campo("kanban-card-desc-input"), aberta: () => !q.campo("kanban-card-modal").classList.contains("hidden") };
}
const guardado = (card) => plain({ title: card.title, description: card.description, priority: card.priority, dueDate: card.dueDate, labelIds: card.labelIds, coverColor: card.coverColor, checklist: card.checklist });

test("a janela abre com tudo o que está no cartão, e salvar sem mexer não muda nada", () => {
  const { board, cartao, titulo, texto, campo, aberta } = abrir();
  assert.ok(aberta());
  assert.deepEqual([titulo.value, texto.value, board.modalPriority, board.modalDueDate, board.modalCoverColor], ["Prova", "estudar", "high", "2026-04-05", "#112233"]);
  assert.deepEqual([...board.modalLabelIds], ["e1"]);
  assert.equal(campo("kanban-card-chk-text").textContent, "1/2 (50%)");
  board.saveCardModal();
  assert.deepEqual(guardado(cartao("x")), CHEIO);
  assert.ok(!aberta());
});

test("cada campo mudado é guardado, e só neste cartão", () => {
  const { board, cartao, titulo, texto, campo } = abrir(), outro = JSON.stringify(cartao("y"));
  titulo.value = "  Prova final ";
  texto.value = "revisar tudo";
  board.setModalPriority("low");
  board.setModalDueDate("2026-05-06");
  board.toggleModalLabel("e1");
  board.toggleModalLabel("e2");
  board.toggleChecklistItem(1);
  board.removeChecklistItem(0);
  campo("kanban-card-chk-input").value = " passar a limpo ";
  board.addChecklistItem();
  assert.equal(campo("kanban-card-chk-input").value, "", "o campo fica livre para o próximo");
  board.saveCardModal();
  const { checklist, ...resto } = guardado(cartao("x"));
  assert.deepEqual(resto, { title: "Prova final", description: "revisar tudo", priority: "low", dueDate: "2026-05-06", labelIds: ["e2"], coverColor: "#112233" });
  assert.deepEqual(checklist.map((i) => [i.text, i.done]), [["resumir", true], ["passar a limpo", false]]);
  assert.equal(new Set(checklist.map((i) => i.id)).size, 2);
  assert.equal(JSON.stringify(cartao("y")), outro);
});

test("tirar a prioridade, o prazo, a capa e a descrição também é guardado", () => {
  const { board, cartao, texto } = abrir();
  texto.value = "";
  board.setModalPriority("none");
  board.setModalDueDate("");
  board.modalCoverColor = "";
  board.saveCardModal();
  const { description, priority, dueDate, coverColor } = guardado(cartao("x"));
  assert.deepEqual([description, priority, dueDate, coverColor], ["", "none", "", ""]);
});

test("fechar sem salvar não muda o cartão, e abrir outro não traz nada do anterior", () => {
  const { board, cartao, titulo, texto } = abrir();
  titulo.value = "mudei";
  board.setModalPriority("low");
  board.toggleChecklistItem(1);
  board.toggleModalLabel("e2");
  board.closeCardWindow();
  assert.deepEqual(guardado(cartao("x")), CHEIO);
  board.openCardModal("y");
  assert.deepEqual([titulo.value, texto.value, board.modalPriority, board.modalDueDate, board.modalCoverColor, board.modalLabelIds.size, board.modalChecklist.length], ["y", "", "none", "", "", 0, 0]);
});

test("sem título não salva: a janela continua aberta, com o aviso", () => {
  const { board, cartao, titulo, texto, avisos, aberta } = abrir();
  titulo.value = "   ";
  texto.value = "outro texto";
  board.saveCardModal();
  assert.deepEqual(guardado(cartao("x")), CHEIO);
  assert.ok(aberta());
  assert.equal(avisos.at(-1)[1], "error");
  board.duplicateEditingCard();
  assert.equal(board.kanban.cards.length, 2, "nem duplica");
});

test("item da checklist apagado até ficar vazio sai ao salvar; Enter cria, e vazio não cria", () => {
  const { board, cartao, campo } = abrir();
  board.modalChecklist[0].text = "  ";
  campo("kanban-card-chk-input").value = "   ";
  board.addChecklistItem();
  campo("kanban-card-chk-input").value = "novo";
  board.onChecklistInputKeyDown({ key: "Enter", preventDefault() {} });
  board.saveCardModal();
  assert.deepEqual(cartao("x").checklist.map((i) => i.text), ["resumir", "novo"]);
});

test("Duplicar pela janela guarda o que foi digitado no original e na cópia, que fica logo abaixo", () => {
  const { board, titulo, texto, cartao, aberta } = abrir();
  titulo.value = "editado";
  texto.value = "texto novo";
  board.duplicateEditingCard();
  const [x, copia, y] = board.getListCards("a", false);
  assert.deepEqual([x.title, copia.title, y.id], ["editado", "editado (cópia)", "y"]);
  assert.equal(copia.description, "texto novo");
  assert.ok(!aberta() && copia.id !== "x");
  copia.checklist[0].done = false;
  assert.equal(cartao("x").checklist[0].done, true, "a cópia não divide a checklist com o original");
});

test("criar uma etiqueta já a marca no cartão, e excluí-la a tira de todos", () => {
  const { board, cartao, campo, avisos } = abrir();
  cartao("y").labelIds = ["e1", "e2"];
  campo("kanban-new-label-name").value = " ";
  board.createBoardLabel();
  assert.deepEqual([board.kanban.labels.length, avisos.at(-1)[1]], [2, "error"]);
  campo("kanban-new-label-name").value = "Nova";
  board.createBoardLabel();
  board.deleteBoardLabel("e1");
  board.saveCardModal();
  assert.deepEqual(plain(cartao("x").labelIds.map((id) => board.kanban.labels.find((l) => l.id === id).name)), ["Nova"]);
  assert.deepEqual(plain(cartao("y").labelIds), ["e2"]);
});

test("um clique abre a janela depois de um instante; dois renomeiam no próprio cartão", () => {
  const q = abrirQuadro("a: x"), { board, cartao, esperar } = q, el = new El("kanban-card", { kanbanCardId: "x" }), nome = el.appendChild(new El("kanban-card-title"));
  const clicar = () => board.onCardClick({ target: el, currentTarget: el }, "x"), aberta = () => !q.campo("kanban-card-modal").classList.contains("hidden");
  clicar();
  assert.ok(!aberta());
  esperar(160);
  assert.ok(aberta());
  board.closeCardWindow();
  for (const [tecla, texto, esperado] of [["Enter", "outro nome", "outro nome"], ["Escape", "desisti", "outro nome"], ["Enter", "  ", "outro nome"]]) {
    clicar();
    clicar();
    const campo = nome.children[0].children[0];
    campo.value = texto;
    campo.send("keydown", { key: tecla });
    assert.deepEqual([cartao("x").title, nome.textContent], [esperado, esperado], tecla);
    nome.children = []; // o texto no lugar do campo, como na página
    esperar(300);
    assert.ok(!aberta(), "dois cliques não abrem a janela");
  }
});
