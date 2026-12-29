// As setas do teclado no Quadro: listas selecionadas andam uma casa por vez e batem no limite ou na vizinha.
//   node tests/quadro/setas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// "a+b" = grupo recolhido, que anda inteiro; o * marca as selecionadas
function setup(text, { reduced = false } = {}) {
  const units = text.split(" ").map((u) => u.replace("*", "").split("+").map((id) => ({ id })));
  const bumps = [], slides = [], width = 100;
  const board = {
    kanban: { lists: units.flat() }, selectedListIds: new Set(text.split(" ").filter((u) => u.includes("*")).flatMap((u) => u.replace("*", "").split("+"))),
    CARD_SLIDE: {}, canMoveCards: () => !reduced, boardKeyIsOurs: () => true, tidyListGroups() {}, commitListChange() {}, stopCardMotion() {},
    listUnits() { return this.kanban.lists.reduce((out, l) => { const u = units.find((x) => x.includes(l)); return out.includes(u) ? out : [...out, u]; }, []); },
    runCardMotion(el, frames) { (Array.isArray(frames) ? bumps : slides).push(el.id); }
  };
  const find = (q) => {
    const id = q.match(/="(.+)"/)[1];
    return { id, closest: () => null, getBoundingClientRect: () => { const left = board.listUnits().findIndex((u) => u[0].id === id) * width; return { left, right: left + width }; } };
  };
  vm.runInNewContext(readFileSync(new URL("../../js/modulos/quadro/kanban-list-keys.js", import.meta.url), "utf8"), {
    KanbanBoard: board, Date, CSS: { escape: (s) => s }, document: { querySelector: find, getElementById: () => null }
  });
  const press = (key, extra = {}) => {
    bumps.length = slides.length = 0;
    board.onListArrowKey({ key, preventDefault() {}, stopPropagation() {}, ...extra });
    return `${board.listUnits().map((u) => u.map((l) => l.id).join("+")).join(" ")} | ${bumps.join(" ")}`.trim();
  };
  return { board, press, slides };
}

test("uma lista anda na direção da seta e bate no limite", () => {
  const { press, slides } = setup("a b* c");
  assert.equal(press("ArrowRight"), "a c b |");
  assert.deepEqual([...slides].sort(), ["b", "c"], "a trocada também desliza");
  assert.equal(press("ArrowRight"), "a c b | b");
  assert.equal(slides.length, 0);
  assert.equal(press("ArrowLeft"), "a b c |");
  press("ArrowLeft");
  assert.equal(press("ArrowLeft"), "b a c | b");
});

test("alternadas andam juntas, encostam na borda e se batem sem trocar de lugar", () => {
  const { press } = setup("a* b c* d e");
  assert.equal(press("ArrowRight"), "b a d c e |");
  assert.equal(press("ArrowRight"), "b d a e c |");
  assert.equal(press("ArrowRight"), "b d e a c | c", "uma bate, a outra segue");
  assert.equal(press("ArrowRight"), "b d e a c | c a");
  assert.equal(press("ArrowRight"), "b d e a c | c a");
  assert.equal(press("ArrowLeft"), "b d a c e |", "coladas, voltam coladas");
});

test("vizinhas andam em bloco, e o grupo recolhido anda inteiro", () => {
  assert.equal(setup("a* b* c d").press("ArrowRight"), "c a b d |");
  assert.equal(setup("a b* c* d").press("ArrowLeft"), "b c a d |");
  assert.equal(setup("a+b* c d").press("ArrowRight"), "c a+b d |");
  assert.equal(setup("c* a+b d").press("ArrowRight"), "a+b c d |");
});

test("sem seleção, com outra tecla junto ou no intervalo da repetição, nada anda", () => {
  assert.equal(setup("a b c").press("ArrowRight"), "a b c |");
  const { press, board } = setup("a* b c d");
  assert.equal(press("ArrowRight", { ctrlKey: true }), "a b c d |");
  press("ArrowRight");
  assert.equal(press("ArrowRight", { repeat: true }), "b a c d |", "tecla presa espera a animação");
  board._listStepUntil = 0;
  assert.equal(press("ArrowRight", { repeat: true }), "b c a d |");
  assert.equal(setup("a b*", { reduced: true }).press("ArrowRight"), "a b |", "sem animação para quem pede menos movimento");
});
