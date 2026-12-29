// O movimento dos cartões do Quadro: os empurrados deslizam, a mira ignora o deslize e o cartão cai no buraco da lista minimizada.
//   node tests/quadro/movimento.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../js/modulos/quadro/kanban-motion.js", import.meta.url), "utf8");

function setup({ reduced = false } = {}) {
  const played = [], body = [];
  const element = (props = {}) => {
    const el = { dataset: {}, children: [], style: { setProperty() {} }, transform: { m41: 0, m42: 0 }, removed: false, setAttribute() {}, closest: () => null, remove() { el.removed = true; }, ...props };
    el.animate = (frames, timing) => {
      let finish;
      const animation = { finished: new Promise((r) => { finish = r; }), cancel() { animation.cancelled = true; }, finish: () => finish() };
      played.push({ el, frames, timing, animation });
      return animation;
    };
    return el;
  };
  const ctx = vm.createContext({
    KanbanBoard: { makeCloneInert() {} }, matchMedia: () => ({ matches: reduced }), CSS: { escape: (s) => s },
    DOMMatrix: function (t) { return t; }, getComputedStyle: (el) => ({ transform: el.transform, opacity: "0.75", rowGap: "10px", getPropertyValue: () => "#123456" }),
    document: { querySelectorAll: () => [], querySelector: () => null, createElement: () => element(), body: { appendChild: (el) => body.push(el) } }
  });
  vm.runInContext(source, ctx);

  // Uma lista de cartões de 100 px, empilhados na ordem de host.children
  const column = element(), host = element({ dataset: { kanbanCardsHost: "a" } }), footer = element();
  column.children = [host, footer];
  column.getBoundingClientRect = () => ({ height: host.children.length * 100 + 50 });
  footer.getBoundingClientRect = () => ({ top: host.children.length * 100 });
  host.closest = (q) => (q === ".kanban-column" ? column : host);
  host.getBoundingClientRect = () => ({ top: 0, bottom: 1000 });
  const item = (id) => {
    const el = element({ dataset: id ? { kanbanCardId: id } : {}, offsetHeight: id ? 100 : 30 });
    Object.defineProperty(el, "parentNode", { get: () => (host.children.includes(el) ? host : null) });
    el.remove = () => { host.children = host.children.filter((x) => x !== el); };
    el.closest = (q) => (q === "[data-kanban-cards-host]" ? el.parentNode : null);
    Object.defineProperty(el, "nextElementSibling", { get: () => host.children[host.children.indexOf(el) + 1] ?? null });
    el.getBoundingClientRect = () => {
      const top = host.children.indexOf(el) * 100 + el.transform.m42;
      return { left: 0, right: 200, width: 200, height: 100, top, bottom: top + 100 };
    };
    return el;
  };
  host.insertBefore = (el, ref) => {
    host.children = host.children.filter((x) => x !== el);
    host.children.splice(host.children.indexOf(ref), 0, el);
  };
  host.appendChild = (el) => { host.children = [...host.children.filter((x) => x !== el), el]; };
  return { board: ctx.KanbanBoard, element, item, host, column, footer, played, body };
}

test("só desliza quem foi empurrado, e a mira usa o lugar final", () => {
  const { board, item, host, played } = setup();
  const [a, b, gap] = [item("a"), item("b"), item()];
  host.children = [a, b, gap];
  const st = { placeholderEl: gap };
  board.moveCardPlaceholder(st, host, b);
  assert.deepEqual(played.map((p) => [p.el === b, p.frames.transform[0]]), [[true, "translate(0px, -100px)"]]);

  b.transform = { m41: 0, m42: -60 };
  assert.equal(b.getBoundingClientRect().top, 140);
  assert.equal(board.cardRestRect(b).top, 200);
  board.moveCardPlaceholder(st, host, b);
  assert.equal(played.length, 1, "no mesmo lugar, nada recomeça");
});

test("no próprio lugar não há fresta; fora dele, os cartões do caminho sobem o tanto que ela abre", () => {
  const { board, item, host } = setup();
  const [a, x, b, c, gap] = [item("a"), item("x"), item("b"), item("c"), item()];
  host.children = [a, x, b, c];
  const st = { placeholderEl: gap, dragEl: x };
  assert.deepEqual([a, b, c, null].map((el) => board.isCardOwnPlace(st, host, el)), [false, true, false, false]);
  board.moveCardPlaceholder(st, host, c);
  assert.deepEqual(host.children.map((el) => el.dataset.kanbanCardId || "-").join(" "), "a x b - c");
  assert.equal(x.style.marginBottom, "-40px");
  assert.equal(board.isCardOwnPlace(st, host, b), true, "a fresta não conta como vizinha");
  board.moveCardPlaceholder(st, null);
  assert.equal(host.children.length, 4);
  assert.equal(x.style.marginBottom, "");

  host.children = [a, b, c, x];
  assert.equal(board.isCardOwnPlace(st, host, null), true);
  board.moveCardPlaceholder(st, host, a);
  assert.equal(x.style.marginBottom, "", "o último não tem quem subir");
});

test("a lista encolhe junto; ao crescer, o rodapé desce", () => {
  const { board, item, host, column, footer, played } = setup();
  host.children = [item("a"), item("b")];
  const before = board.snapshotCards([host]);
  host.children = host.children.slice(1);
  board.slideCardsFrom(before, [host]);
  assert.deepEqual([...played.find((p) => p.el === column).frames.minHeight], ["250px", "150px"]);
  const small = board.snapshotCards([host]);
  host.children = [...host.children, item("c")];
  board.slideCardsFrom(small, [host]);
  assert.equal(played.at(-1).el, footer);
  assert.equal(played.at(-1).frames.transform[0], "translateY(-100px)");
});

test("solto na lista minimizada, o cartão encolhe até sumir no centro dela", async () => {
  const { board, element, played, body } = setup();
  const ghost = element({ style: { left: "300px", top: "200px" }, transform: { a: 0.4, b: 0, e: 16, f: 16 } });
  const mini = element({ getBoundingClientRect: () => ({ left: 400, top: 100, width: 148, height: 400 }) });
  const drop = board.captureCardDrop({ kind: "card", id: "x", ghostEl: ghost, targetListId: "a", miniEl: mini, offsetX: 50, offsetY: 20, width: 280 });
  board.playCardDrop(drop);
  const fall = played.find((p) => p.el === ghost);
  assert.equal(fall.frames.at(-1).transform, "translate(124px, 80px) rotate(28deg) scale(0)");
  assert.equal(body.length, 1);
  played.forEach((p) => p.animation.finish());
  await new Promise((r) => setTimeout(r));
  assert.ok(ghost.removed && body[0].removed, "nada fica na tela");
});

test("com menos movimento no sistema, nada é animado", () => {
  const { board, element, item, host, played } = setup({ reduced: true });
  const [a, gap] = [item("a"), item()];
  host.children = [a, gap];
  board.moveCardPlaceholder({ placeholderEl: gap }, host, a);
  assert.equal(host.children[0], gap);
  assert.equal(board.captureCardDrop({ kind: "card", ghostEl: element(), targetListId: "a" }), null);
  assert.equal(played.length, 0);
});

test("abrir e fechar o cartão não muda a escala de nada: as letras não esticam", () => {
  const { board, element, played } = setup();
  const morph = readFileSync(new URL("../../js/modulos/quadro/cartao/card-morph.js", import.meta.url), "utf8");
  vm.runInNewContext(morph, { KanbanBoard: board });
  const shape = (rect) => element({ classList: { add() {} }, getBoundingClientRect: () => rect });
  const cardEl = shape({ left: 50, top: 200, width: 270, height: 60 }), win = shape();
  for (const closing of [false, true]) board.playCardMorph({ cardEl, cardClone: shape(), win, backdrop: shape(), winRect: { left: 300, top: 40, width: 768, height: 700 }, closing });
  assert.doesNotMatch(JSON.stringify(played.map((p) => p.frames)), /scale/);
  const [start] = played.find((p) => p.el === win && p.frames[0].clipPath).frames;
  assert.deepEqual([start.transform, start.clipPath], ["translate(-250px, 160px)", "inset(0px 498px 640px 0px round 15px)"], "começa no lugar e no tamanho do cartão");
});

test("a roda leva o quadro para os lados, e a lista comprida continua rolando os cartões", () => {
  const frames = [];
  const board = { canMoveCards: () => true };
  const drag = readFileSync(new URL("../../js/modulos/quadro/kanban-drag.js", import.meta.url), "utf8");
  vm.runInNewContext(drag, { KanbanBoard: board, requestAnimationFrame: (fn) => frames.push(fn) });
  const scroll = { scrollLeft: 100, scrollWidth: 2000, clientWidth: 1000, isConnected: true };
  let held = 0, time = 0;
  const wheel = (deltaY, inner = null, extra = {}) => board.onBoardWheel({ currentTarget: scroll, target: { closest: () => inner }, deltaX: 0, deltaY, deltaMode: 0, preventDefault: () => held++, ...extra });
  const settle = () => { while (frames.length) frames.shift()(time += 16); };
  wheel(-100);
  wheel(-100);
  settle();
  assert.equal(scroll.scrollLeft, 300, "para cima vai para a direita, e os giros se somam");
  wheel(100);
  settle();
  assert.equal(scroll.scrollLeft, 200, "para baixo volta para a esquerda");
  wheel(5000);
  settle();
  assert.equal(scroll.scrollLeft, 0, "para na borda");
  assert.equal(held, 4);
  wheel(-100, { scrollHeight: 900, clientHeight: 500 });
  wheel(-100, null, { ctrlKey: true });
  scroll.scrollWidth = 1000;
  wheel(-100);
  assert.deepEqual([held, frames.length], [4, 0], "lista comprida, zoom e quadro que cabe na tela ficam como estavam");
  scroll.scrollWidth = 2000;
  assert.equal(wheel(-100, { scrollHeight: 300, clientHeight: 300 }) ?? held, 5, "a lista curta não segura a roda");
});
