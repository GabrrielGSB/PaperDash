// Animação "Cópia sólida" ao abrir e fechar a janela do cartão no Quadro.
//   node tests/quadro/cartao-morph.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

const plain = (v) => JSON.parse(JSON.stringify(v));

function criarMesaMorph({ dark = false, reduceMotion = false } = {}) {
  const animacoes = [];
  const campos = new Map();

  class MockEl {
    constructor(tagName = "DIV", classes = "", rect = { left: 0, top: 0, width: 100, height: 50 }) {
      this.tagName = tagName.toUpperCase();
      this.id = "";
      this.dataset = {};
      this.children = [];
      this.parentNode = null;
      this.style = { pointerEvents: "" };
      this.value = "";
      this.textContent = "";
      this.innerHTML = "";
      this.rect = { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
      const set = new Set(classes.split(" ").filter(Boolean));
      this.classList = {
        add: (...c) => c.forEach(x => set.add(x)),
        remove: (...c) => c.forEach(x => set.delete(x)),
        contains: (c) => set.has(c),
        toggle: (c, on = !set.has(c)) => { if (on) set.add(c); else set.delete(c); return on; }
      };
    }
    matches(query) {
      return query.split(",").some((one) => {
        const last = one.trim().split(/\s+/).at(-1);
        const parts = last.match(/^[a-z]+|\.[\w-]+|\[[^\]]+\]|#[\w-]+/g) || [];
        return parts.length > 0 && parts.every((p) => {
          if (p[0] === ".") return this.classList.contains(p.slice(1));
          if (p[0] === "#") return this.id === p.slice(1);
          if (p[0] !== "[") return this.tagName === p.toUpperCase();
          const [, name, value] = p.match(/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/) || [];
          const key = Object.keys(this.dataset).find(k => `data-${k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}` === name);
          return key !== undefined && (value === undefined || String(this.dataset[key]) === value);
        });
      });
    }
    closest(query) {
      for (let el = this; el; el = el.parentNode) if (el.matches(query)) return el;
      return null;
    }
    querySelectorAll(query) {
      return this.children.flatMap(c => [...(c.matches(query) ? [c] : []), ...c.querySelectorAll(query)]);
    }
    querySelector(query) { return this.querySelectorAll(query)[0] || null; }
    contains(el) {
      for (let at = el; at; at = at.parentNode) if (at === this) return true;
      return false;
    }
    appendChild(el) { el.parentNode = this; this.children.push(el); return el; }
    remove() {
      if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }
    getBoundingClientRect() { return this.rect; }
    animate(keyframes, options) {
      let resolveDone;
      const anim = {
        target: this,
        keyframes,
        options,
        cancelled: false,
        finished: new Promise(resolve => { resolveDone = resolve; }),
        cancel() { this.cancelled = true; },
        concluir() { resolveDone(); }
      };
      animacoes.push(anim);
      return anim;
    }
    addEventListener() {}
    removeEventListener() {}
    setAttribute() {}
    removeAttribute() {}
    focus() {}
    blur() {}
  }

  const documentElement = new MockEl("HTML", dark ? "dark" : "");
  const body = new MockEl("BODY");

  // Quadro com um cartão e seus filhos
  const scroll = new MockEl("DIV", "");
  scroll.id = "kanban-board-scroll";
  const listEl = new MockEl("DIV", "kanban-cards-list", { left: 20, top: 80, width: 300, height: 600 });
  const cardEl = new MockEl("ARTICLE", "kanban-card", { left: 30, top: 120, width: 260, height: 100 });
  cardEl.dataset.kanbanCardId = "c1";
  const cardTitle = new MockEl("DIV", "kanban-card-title");
  const cardLabels = new MockEl("DIV", "kanban-card-labels");
  cardEl.appendChild(cardTitle);
  cardEl.appendChild(cardLabels);
  listEl.appendChild(cardEl);
  scroll.appendChild(listEl);
  body.appendChild(scroll);

  // Modal e janela com dois filhos
  const modal = new MockEl("DIV", "hidden");
  modal.id = "kanban-card-modal";
  const win = new MockEl("DIV", "radial-ed-win kanban-card-win", { left: 150, top: 70, width: 700, height: 560 });
  const winBody = new MockEl("DIV", "kanban-card-win-body");
  const winClose = new MockEl("BUTTON", "radial-ed-close-btn");
  win.appendChild(winBody);
  win.appendChild(winClose);
  modal.appendChild(win);
  body.appendChild(modal);
  campos.set("kanban-card-modal", modal);

  const FORA = /^(kb-lbl-(?!collapse)|kanban-(filters-host|files|settings|desc-fullscreen-overlay|archive|card-desc-body))|-link/;
  const campo = (id) => {
    if (campos.has(id)) return campos.get(id);
    if (FORA.test(id)) return null;
    const el = new MockEl("DIV", /-modal$/.test(id) ? "hidden" : "");
    el.id = id;
    campos.set(id, el);
    return el;
  };

  const ctx = vm.createContext({
    console,
    Date,
    Math,
    CSS: { escape: s => s },
    innerWidth: 1000,
    innerHeight: 800,
    matchMedia: () => ({ matches: reduceMotion }),
    requestAnimationFrame() {},
    cancelAnimationFrame() {},
    queueMicrotask,
    getComputedStyle: () => ({ rowGap: "20px", transform: "none" }),
    setTimeout: () => 1,
    clearTimeout() {},
    showToast() {},
    openModal: (id) => campo(id).classList.remove("hidden"),
    closeModal: (id) => campo(id).classList.add("hidden"),
    initTypingRiseMirrors() {},
    renderRichText: String,
    renderMarkdownRichText: String,
    addEventListener() {},
    removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {} },
    ProjectContent: { register() {} },
    document: {
      body,
      documentElement,
      activeElement: null,
      addEventListener() {},
      removeEventListener() {},
      createElement: (tag) => new MockEl(tag),
      getElementById: campo,
      querySelector: (q) => q.includes("#kanban-board-scroll") ? cardEl : null,
      querySelectorAll: () => []
    },
    APP: { kanbanMemory: {}, activeTab: "quadro", currentPaper: null },
    DB: { available: false },
    escapeHtml: s => String(s ?? "")
  });
  ctx.window = ctx;

  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map(s => `js/modulos/quadro/${s}`)]) {
    vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  }

  const board = ctx.KanbanBoard;
  board.renderBoardColumns = () => {};
  board.renderWorkspace = () => {};
  board.checkCardLink = () => {};
  board.startCardExitRadial = () => {};
  board.stopCardExitRadial = () => {};
  board.kanban = board.normalizeRecord({
    labels: [],
    lists: [{ id: "a", title: "A" }],
    cards: [{ id: "c1", title: "Cartão 1", listId: "a", order: 0 }, { id: "c2", title: "Cartão 2", listId: "a", order: 1 }]
  }, "global");

  return { board, modal, win, winBody, winClose, cardEl, cardTitle, cardLabels, animacoes };
}

test("abertura usa Cópia sólida sem clone, sem clipPath e com parâmetros exatos", async () => {
  const { board, modal, win, winBody, winClose, cardEl, cardTitle, cardLabels, animacoes } = criarMesaMorph({ dark: true });

  board.openCardModal("c1");
  assert.equal(board._cardMorphBusy, true);
  assert.ok(win.classList.contains("copia-animando"));
  assert.equal(modal.children.length, 1, "nenhum clone do cartão inserido no modal");

  const cardAnim = animacoes.find(a => a.target === cardEl);
  assert.equal(cardAnim, undefined, "o cartão original nunca é animado/escondido");

  const childFades = animacoes.filter(a => a.target === cardTitle || a.target === cardLabels);
  assert.equal(childFades.length, 2, "todos os filhos do cartão recebem fade");
  for (const a of childFades) {
    assert.deepEqual(plain(a.keyframes), [{ opacity: 1 }, { opacity: 0 }]);
    assert.equal(a.options.duration, 114);
    assert.equal(a.options.delay, 0);
    assert.equal(a.options.fill, "both");
  }

  const bgAnim = animacoes.find(a => a.target === modal);
  assert.deepEqual(plain(bgAnim.keyframes), [
    { backgroundColor: "rgba(15, 23, 42, 0)" },
    { backgroundColor: "rgba(15, 23, 42, 0.3)" }
  ]);
  assert.equal(bgAnim.options.duration, 380);

  const contentAnims = animacoes.filter(a => a.target === winBody || a.target === winClose);
  assert.equal(contentAnims.length, 2);
  for (const a of contentAnims) {
    assert.deepEqual(plain(a.keyframes.map(k => [k.offset, k.opacity])), [[0, 0], [0.45, 0], [0.85, 1], [1, 1]]);
    assert.equal(a.options.duration, 380);
  }

  const surfAnim = animacoes.find(a => a.target === win);
  assert.equal(surfAnim.options.duration, 380);
  assert.equal(surfAnim.options.direction, "normal");
  assert.equal(surfAnim.options.easing, "cubic-bezier(0.25, 0.7, 0.2, 1)");
  assert.deepEqual(plain(surfAnim.keyframes.map(k => k.offset)), [0, 0.35, 1]);
  assert.equal(surfAnim.keyframes[0].left, "30px");
  assert.equal(surfAnim.keyframes[0].top, "120px");
  assert.equal(surfAnim.keyframes[0].width, "260px");
  assert.equal(surfAnim.keyframes[0].height, "100px");
  assert.equal(surfAnim.keyframes[0].borderRadius, "15px");
  assert.equal(surfAnim.keyframes[2].borderRadius, "26px");
  for (const kf of surfAnim.keyframes) assert.equal(kf.clipPath, undefined, "sem clipPath");

  // Enquanto abre, abrir outro cartão fica travado
  board.openCardModal("c2");
  assert.equal(board.editingCardId, "c1");

  // Terminar a abertura libera a trava e mantém o fade do cartão ativo enquanto aberta
  surfAnim.concluir();
  await surfAnim.finished;
  assert.equal(board._cardMorphBusy, false);
  assert.equal(win.classList.contains("copia-animando"), false);
  assert.equal(bgAnim.cancelled, true);
  assert.ok(contentAnims.every(a => a.cancelled));
  assert.equal(surfAnim.cancelled, true);
  assert.ok(childFades.every(a => !a.cancelled), "conteúdo do cartão segue invisível enquanto a janela está aberta");
  assert.doesNotMatch(JSON.stringify(animacoes.map(a => a.keyframes)), /scale\(|"scale"/, "nada muda de escala: as letras não esticam");
});

test("fechamento roda reverso, reaparece filhos nos últimos 114ms e limpa tudo ao final", async () => {
  const { board, modal, win, winBody, winClose, cardTitle, cardLabels, animacoes } = criarMesaMorph({ dark: false });

  board.openCardModal("c1");
  const openSurf = animacoes.find(a => a.target === win);
  const openFades = animacoes.filter(a => a.target === cardTitle || a.target === cardLabels);
  openSurf.concluir();
  await openSurf.finished;

  animacoes.length = 0;
  board.closeCardWindow();
  assert.equal(board._cardMorphBusy, true);
  assert.equal(modal.style.pointerEvents, "none");
  assert.equal(modal.classList.contains("hidden"), false, "modal segue visível enquanto encolhe");

  await new Promise(resolve => queueMicrotask(resolve));

  const closeFades = animacoes.filter(a => a.target === cardTitle || a.target === cardLabels);
  assert.equal(closeFades.length, 2);
  assert.ok(openFades.every(a => a.cancelled), "fades de abertura cancelados ao iniciar o fechamento");
  for (const a of closeFades) {
    assert.deepEqual(plain(a.keyframes), [{ opacity: 0 }, { opacity: 1 }]);
    assert.equal(a.options.duration, 114);
    assert.equal(a.options.delay, 266);
  }

  const closeContent = animacoes.filter(a => a.target === winBody || a.target === winClose);
  for (const a of closeContent) {
    assert.deepEqual(plain(a.keyframes.map(k => [k.offset, k.opacity])), [[0, 1], [0.15, 1], [0.55, 0], [1, 0]]);
  }

  const closeSurf = animacoes.find(a => a.target === win);
  assert.equal(closeSurf.options.direction, "reverse");
  assert.equal(closeSurf.options.easing, "cubic-bezier(0.8, 0, 0.75, 0.3)");
  assert.equal(closeSurf.keyframes[0].borderColor, "rgba(100, 116, 139, 0)");
  assert.equal(closeSurf.keyframes[1].borderColor, "rgba(100, 116, 139, 0.45)");

  // Concluir o fechamento limpa tudo e esconde o modal
  closeSurf.concluir();
  await closeSurf.finished;
  assert.equal(board._cardMorphBusy, false);
  assert.equal(modal.classList.contains("hidden"), true);
  assert.equal(modal.style.pointerEvents, "");
  assert.equal(win.classList.contains("copia-animando"), false);
  assert.ok(closeFades.every(a => a.cancelled), "nenhum cartão fica sem conteúdo depois de fechar");
  assert.equal(board._cardFadeAnims.length, 0);
  assert.doesNotMatch(JSON.stringify(animacoes.map(a => a.keyframes)), /scale\(|"scale"/, "nada muda de escala: as letras não esticam");
});

test("fechar durante a abertura termina a abertura na hora e encolhe a janela", async () => {
  const { board, modal, win, animacoes } = criarMesaMorph();

  board.openCardModal("c1");
  const openSurf = animacoes.find(a => a.target === win);
  animacoes.length = 0;
  board.closeCardWindow();
  assert.equal(openSurf.cancelled, true);
  await new Promise(resolve => queueMicrotask(resolve));

  const closeSurf = animacoes.find(a => a.target === win);
  assert.equal(closeSurf.options.direction, "reverse");
  closeSurf.concluir();
  await closeSurf.finished;
  assert.equal(modal.classList.contains("hidden"), true);
  assert.equal(board._cardMorphBusy, false);
});
