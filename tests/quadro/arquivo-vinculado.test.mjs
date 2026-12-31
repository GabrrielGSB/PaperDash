// A descrição vinculada a um arquivo .md: acompanha o arquivo, e nunca apaga sem perguntar o que foi escrito no app.
//   node tests/quadro/arquivo-vinculado.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

// Um cartão "c" já vinculado, com o texto sincronizado, e um disco de mentira
function openCard({ description = "um", base = description, auto = true } = {}) {
  const disk = { status: "ok", text: description, unlinked: [] };
  const hash = (text) => `#${text}`;
  const fields = { "kanban-card-desc-input": { value: description }, "kanban-card-modal": { classList: { contains: () => false } } };
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Date, showToast() {}, openModal() {}, closeModal() {},
    localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { visibilityState: "visible", addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: (id) => fields[id] || null },
    APP: { kanbanMemory: {}, activeTab: "quadro" }, DB: { available: false }, escapeHtml: String,
    LinkedFile: {
      supported: () => true, hash,
      read: async () => ({ status: disk.status, name: "a.md", text: disk.text }),
      unlink: async (id) => disk.unlinked.push(id), allow: async () => true,
      pick: async () => ({ id: "novo", name: disk.name || "b.md" })
    }
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  Object.assign(board, { renderBoardColumns() {}, renderWorkspace() {}, updateCardDescPreview() {} });
  board.kanban = board.normalizeRecord({ lists: [{ id: "a", title: "a" }], cards: [{ id: "c", title: "c", listId: "a", order: 0, description, mdLink: { id: "f", name: "a.md", auto, base: hash(base) } }] }, "global");
  const card = board.kanban.cards[0];
  board.editingCardId = "c";
  board.resetCardLink(card);
  const input = fields["kanban-card-desc-input"];
  return { board, card, disk, input, state: () => board.cardLinkState?.status };
}

test("arquivo mudou e o app não: o cartão guardado acompanha", async () => {
  const { board, card, disk, input, state } = openCard();
  disk.text = "dois\n";
  await board.checkCardLink();
  assert.equal(state(), "atualizado");
  assert.equal(input.value, "dois");
  assert.equal(card.description, "dois");
  assert.equal(card.mdLink.base, "#dois");
});

test("só o app mudou: o texto fica, sem pergunta", async () => {
  const { board, card, disk, input, state } = openCard({ description: "meu", base: "um" });
  disk.text = "um";
  await board.checkCardLink();
  assert.equal(state(), "em-dia");
  assert.equal(input.value, "meu");
  assert.equal(card.description, "meu");
});

test("os dois mudaram: pergunta, e manter a minha não repete a pergunta", async () => {
  const { board, card, disk, input, state } = openCard({ description: "meu", base: "um" });
  disk.text = "dois";
  await board.checkCardLink();
  assert.equal(state(), "conflito");
  assert.equal(input.value, "meu");
  board.keepCardLinkMine();
  await board.checkCardLink();
  assert.equal(state(), "em-dia");
  assert.equal(card.description, "meu");
  disk.text = "três";
  await board.checkCardLink();
  assert.equal(state(), "conflito");
  board.useCardLinkFile();
  assert.equal(card.description, "três");
});

test("o que está digitado e não foi salvo também conta como edição", async () => {
  const { board, card, disk, input, state } = openCard();
  input.value = "digitando";
  disk.text = "dois";
  await board.checkCardLink();
  assert.equal(state(), "conflito");
  assert.equal(input.value, "digitando");
  assert.equal(card.description, "um");
});

test("arquivo sumido ou sem acesso: o último texto fica", async () => {
  for (const status of ["sumiu", "permissao", "sem-vinculo", "erro"]) {
    const { board, card, disk, state } = openCard();
    disk.status = status;
    await board.checkCardLink();
    assert.equal(state(), status);
    assert.equal(card.description, "um");
  }
});

test("desligado no cartão: só o Atualizar agora lê o arquivo", async () => {
  const { board, card, disk, state } = openCard({ auto: false });
  disk.text = "dois";
  await board.checkCardLink();
  assert.equal(state(), "desligado");
  assert.equal(card.description, "um");
  await board.checkCardLink({ force: true });
  assert.equal(card.description, "dois");
});

test("trocar de cartão durante a leitura não escreve no outro", async () => {
  const { board, card, disk, input } = openCard();
  disk.text = "dois";
  const reading = board.checkCardLink();
  board.editingCardId = "outro";
  await reading;
  assert.equal(input.value, "um");
  assert.equal(card.description, "um");
});

test("vincular um cartão antigo com texto diferente pergunta antes de trocar", async () => {
  const { board, card, disk, input, state } = openCard();
  disk.text = "outro texto";
  await board.linkCardFile();
  assert.equal(state(), "conflito");
  assert.equal(input.value, "um");
  assert.equal(card.mdLink.id, "f");
  board.useCardLinkFile();
  assert.equal(card.description, "outro texto");
  assert.equal(card.mdLink.id, "novo");
  assert.deepEqual(disk.unlinked, ["f"]);
});

test("desvincular só esquece o acesso se nenhum outro cartão o usa", () => {
  const { board, card, disk } = openCard();
  board.kanban.cards.push({ ...card, id: "copia", mdLink: { ...card.mdLink } });
  board.unlinkCardFile();
  assert.equal(card.mdLink, undefined);
  assert.deepEqual(disk.unlinked, []);
});

test("usar a do arquivo pode ser desfeito", async () => {
  const { board, card, disk, input, state } = openCard({ description: "meu", base: "um" });
  disk.text = "dois";
  await board.checkCardLink();
  board.useCardLinkFile();
  board.undoCardLink();
  assert.equal(input.value, "meu");
  assert.equal(card.description, "meu");
  await board.checkCardLink();
  assert.equal(state(), "em-dia");
  assert.equal(card.description, "meu");
});

test("cancelar o vínculo que acabou de ser escolhido volta ao anterior", async () => {
  const { board, card, disk, state } = openCard({ description: "um" });
  disk.text = "outro";
  await board.linkCardFile();
  assert.equal(board.cardLinkState.linking, true);
  disk.text = "um";
  await board.cancelCardLink();
  assert.equal(board.modalMdLink.id, "f");
  assert.equal(card.mdLink.id, "f");
  assert.equal(state(), "em-dia");
  assert.deepEqual(disk.unlinked, ["novo"]);
});
