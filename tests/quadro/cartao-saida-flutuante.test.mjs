// Menu circular flutuante ao tirar o mouse da janela do cartão (Salvar / Sair sem salvar).
//   node tests/quadro/cartao-saida-flutuante.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));

function criarAmbiente({ reduceMotion = false } = {}) {
  const campos = new Map();
  const avisos = [];
  const docOuvintes = {};
  const winOuvintes = {};
  const htmlOuvintes = {};
  const rafQueue = new Map();
  let nextRaf = 1;
  let agora = 0;

  class MockEl {
    constructor(tagName = "DIV", classes = "", rect = { left: 0, top: 0, width: 0, height: 0 }) {
      this.tagName = tagName.toUpperCase();
      this.id = "";
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parentNode = null;
      this.value = "";
      this.textContent = "";
      this._innerHTML = "";
      this.on = {};
      this.rect = { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
      const set = new Set(classes.split(" ").filter(Boolean));
      this.classList = {
        add: (...c) => c.forEach((x) => set.add(x)),
        remove: (...c) => c.forEach((x) => set.delete(x)),
        contains: (c) => set.has(c),
        toggle: (c, on = !set.has(c)) => { if (on) set.add(c); else set.delete(c); return on; }
      };
      this.style = {
        props: {},
        setProperty(k, v) { this.props[k] = String(v); },
        getPropertyValue(k) { return this.props[k] || ""; }
      };
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(val) {
      this._innerHTML = String(val);
      // Cria sub-elementos reais para os seletores usados pelo menu flutuante
      if (this.id === "kanban-card-exit-radial") {
        const make = (tag, cls, action) => {
          const node = new MockEl(tag, cls);
          if (action) node.dataset.action = action;
          return node;
        };
        const sliceDiscard = make("path", "kb-exit-slice", "discard");
        const sliceSave = make("path", "kb-exit-slice", "save");
        const btnDiscard = make("button", "kb-exit-item", "discard");
        const btnSave = make("button", "kb-exit-item", "save");
        const caption = make("div", "pdf-radial-caption kb-exit-caption");
        const beam = make("g", "kb-exit-beam");
        const ray = make("g", "kb-exit-ray");
        const cone = make("path", "kb-exit-cone");
        const target = make("g", "kb-exit-target");
        const circle = make("circle", "");
        beam.appendChild(ray);
        ray.appendChild(cone);
        beam.appendChild(target);
        target.appendChild(circle);
        this.children = [];
        [sliceDiscard, sliceSave, beam, btnDiscard, btnSave, caption].forEach((n) => this.appendChild(n));
      }
    }
    get className() { return ""; }
    set className(val) {
      String(val).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === "id") this.id = String(v);
      if (k.startsWith("data-")) {
        const key = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[key] = String(v);
      }
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    matches(query) {
      return query.split(",").some((one) => {
        const last = one.trim().split(/\s+/).at(-1);
        const parts = last.match(/^[a-z]+|\.[\w-]+|\[[^\]]+\]|#[\w-]+/g) || [];
        return parts.length > 0 && parts.every((p) => {
          if (p[0] === ".") return this.classList.contains(p.slice(1));
          if (p[0] === "#") return this.id === p.slice(1);
          if (p[0] !== "[") return this.tagName === p.toUpperCase();
          const [, name, value] = p.match(/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/) || [];
          const key = Object.keys(this.dataset).find((k) => `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}` === name);
          return key !== undefined && (value === undefined || String(this.dataset[key]) === value);
        });
      });
    }
    closest(query) {
      for (let el = this; el; el = el.parentNode) if (el.matches(query)) return el;
      return null;
    }
    querySelectorAll(query) {
      if (query === ".kb-exit-target circle") {
        const target = this.querySelector(".kb-exit-target");
        return target ? target.children.filter((c) => c.tagName === "CIRCLE") : [];
      }
      return this.children.flatMap((c) => [...(c.matches(query) ? [c] : []), ...c.querySelectorAll(query)]);
    }
    querySelector(query) { return this.querySelectorAll(query)[0] || null; }
    contains(el) {
      for (let at = el; at; at = at.parentNode) if (at === this) return true;
      return false;
    }
    appendChild(el) { el.remove(); el.parentNode = this; this.children.push(el); return el; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
    getBoundingClientRect() { return this.rect; }
    addEventListener(type, fn) { (this.on[type] ||= []).push(fn); }
    removeEventListener(type, fn) {
      if (!this.on[type]) return;
      this.on[type] = this.on[type].filter((f) => f !== fn);
    }
    dispatch(type, ev = {}) {
      const event = { target: this, preventDefault() {}, stopPropagation() {}, ...ev };
      for (const fn of [...(this.on[type] || [])]) fn(event);
    }
    focus() {}
    blur() {}
  }

  const add = (map) => (type, fn) => { (map[type] ||= []).push(fn); };
  const remove = (map) => (type, fn) => { if (map[type]) map[type] = map[type].filter((f) => f !== fn); };

  const FORA = /^(kb-lbl-(?!collapse)|kanban-(filters-host|files|settings|desc-fullscreen-overlay|archive|card-desc-body))|-link/;
  const body = new MockEl("BODY");
  const documentElement = new MockEl("HTML");
  documentElement.addEventListener = add(htmlOuvintes);
  documentElement.removeEventListener = remove(htmlOuvintes);

  const modal = new MockEl("DIV", "hidden");
  modal.id = "kanban-card-modal";
  const winBox = new MockEl("DIV", "kanban-card-win", { left: 200, top: 150, width: 600, height: 500 });
  modal.appendChild(winBox);
  body.appendChild(modal);
  campos.set("kanban-card-modal", modal);

  const fsOverlay = new MockEl("DIV", "hidden");
  fsOverlay.id = "kanban-desc-fullscreen-overlay";
  campos.set("kanban-desc-fullscreen-overlay", fsOverlay);

  const confirmModal = new MockEl("DIV", "hidden");
  confirmModal.id = "confirm-modal";
  campos.set("confirm-modal", confirmModal);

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
    CSS: { escape: (s) => s },
    innerWidth: 1000,
    innerHeight: 800,
    matchMedia: () => ({ matches: reduceMotion }),
    requestAnimationFrame: (fn) => {
      const id = nextRaf++;
      rafQueue.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => { rafQueue.delete(id); },
    getComputedStyle: () => ({ rowGap: "20px", transform: "none" }),
    setTimeout: () => 1,
    clearTimeout() {},
    showToast: (text, kind) => avisos.push([text, kind]),
    openModal: (id) => campo(id).classList.remove("hidden"),
    closeModal: (id) => campo(id).classList.add("hidden"),
    initTypingRiseMirrors() {},
    renderRichText: String,
    renderMarkdownRichText: String,
    addEventListener: add(winOuvintes),
    removeEventListener: remove(winOuvintes),
    localStorage: { getItem: () => null, setItem() {} },
    ProjectContent: { register() {} },
    document: {
      body,
      documentElement,
      activeElement: null,
      addEventListener: add(docOuvintes),
      removeEventListener: remove(docOuvintes),
      createElement: (tag) => new MockEl(tag),
      getElementById: (id) => {
        if (id === "kanban-card-exit-radial") return modal.querySelector("#kanban-card-exit-radial");
        if (id === "kanban-list-radial") return body.querySelector("#kanban-list-radial");
        return campo(id);
      },
      querySelector: () => null,
      querySelectorAll: () => []
    },
    APP: { kanbanMemory: {}, activeTab: "quadro", currentPaper: null },
    DB: { available: false },
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
  });
  ctx.window = ctx;

  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) {
    vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  }

  const board = ctx.KanbanBoard;
  Object.assign(board, {
    renderBoardColumns() {},
    renderWorkspace() {},
    animateCardOpening() {},
    checkCardLink() {},
    scheduleSave() {}
  });
  board.kanban = board.normalizeRecord({
    labels: [],
    lists: [{ id: "a", title: "Lista A" }],
    cards: [{ id: "x", title: "Original", listId: "a", order: 0, description: "desc", priority: "none", dueDate: "", checklist: [] }]
  }, "global");

  const move = (clientX, clientY, extra = {}) => {
    const target = extra.target || (clientX >= 200 && clientX <= 800 && clientY >= 150 && clientY <= 650 ? winBox : modal);
    const ev = { pointerType: "mouse", clientX, clientY, target, preventDefault() {}, stopPropagation() {}, ...extra };
    for (const fn of [...(winOuvintes.pointermove || [])]) fn(ev);
  };

  const stepFrames = (count = 20, dtMs = 16) => {
    for (let i = 0; i < count && rafQueue.size > 0; i++) {
      agora += dtMs;
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, fn] of entries) fn(agora);
    }
  };

  const menuEl = () => modal.querySelector("#kanban-card-exit-radial");
  const pos = () => {
    const el = menuEl();
    if (!el) return null;
    return {
      x: parseFloat(el.style.getPropertyValue("--fx")),
      y: parseFloat(el.style.getPropertyValue("--fy")),
      open: el.getAttribute("data-open") === "true"
    };
  };

  board.openCardModal("x");
  return { board, ctx, modal, winBox, body, fsOverlay, confirmModal, campo, avisos, move, stepFrames, menuEl, pos, rafQueue };
}

test("mouse dentro da janela mantém menu oculto; sair cria e abre centrado no mouse", () => {
  const { move, menuEl, pos } = criarAmbiente();
  assert.equal(menuEl(), null, "elemento não é criado antes de sair da janela");

  move(400, 300);
  assert.equal(menuEl(), null, "dentro da janela continua sem criar o elemento");

  move(120, 400);
  assert.ok(menuEl(), "elemento criado ao sair da janela");
  assert.equal(pos().open, true, "fora da janela aparece");
  assert.equal(pos().x, 120);
  assert.equal(pos().y, 400);
});

test("enquanto a animação de abertura está ativa, não cria nem exibe o menu", () => {
  const { board, move, menuEl, pos } = criarAmbiente();
  board._finishCardMorph = () => {};

  move(120, 400);
  assert.equal(menuEl(), null, "não monta o menu durante o morph");

  board._finishCardMorph = null;
  move(120, 400);
  assert.ok(menuEl(), "monta após o término do morph");
  assert.equal(pos().open, true);
});

test("dentro de ZONE_R não reposiciona e destaca discard (esquerda), save (direita) e nada no centro", () => {
  const { board, move, menuEl, pos } = criarAmbiente();
  move(110, 400);
  assert.deepEqual([pos().x, pos().y], [110, 400]);

  // Move para a esquerda dentro do anel: destaca discard
  move(60, 400);
  assert.deepEqual([pos().x, pos().y], [110, 400], "não reposiciona dentro do círculo");
  assert.equal(board._cardExitRadial.hovered, "discard");
  assert.equal(menuEl().querySelector('.kb-exit-item[data-action="discard"]').getAttribute("data-hovered"), "true");
  assert.equal(menuEl().querySelector('.kb-exit-item[data-action="save"]').getAttribute("data-hovered"), "false");

  // Move para a direita dentro do anel: destaca save (permanecendo fora de winBox.left = 200)
  move(160, 400);
  assert.deepEqual([pos().x, pos().y], [110, 400]);
  assert.equal(board._cardExitRadial.hovered, "save");
  assert.equal(menuEl().querySelector('.kb-exit-item[data-action="save"]').getAttribute("data-hovered"), "true");

  // Miolo (< INNER): nenhum destaque
  move(115, 400);
  assert.deepEqual([pos().x, pos().y], [110, 400]);
  assert.equal(board._cardExitRadial.hovered, null);
});

test("sair além de ZONE_R aciona perseguição animada e re-centraliza no mouse", () => {
  const { board, move, stepFrames, pos, rafQueue } = criarAmbiente();
  move(120, 400);
  assert.deepEqual([pos().x, pos().y], [120, 400]);

  // Pula bem além de ZONE_R (92px)
  move(120, 620);
  assert.equal(board._cardExitRadial.chasing, true);
  assert.ok(rafQueue.size > 0, "agendou quadro de animação");

  stepFrames(1);
  assert.ok(pos().y > 400 && pos().y < 620, "acompanha de forma suave no meio do caminho");

  stepFrames(60, 16);
  assert.equal(board._cardExitRadial.chasing, false);
  assert.equal(pos().x, 120);
  assert.equal(pos().y, 620);
});

test("com prefers-reduced-motion acompanha sem loop de animação", () => {
  const { board, move, pos, rafQueue } = criarAmbiente({ reduceMotion: true });
  move(120, 400);
  move(120, 620);
  assert.equal(board._cardExitRadial.chasing, false);
  assert.equal(rafQueue.size, 0);
  assert.deepEqual([pos().x, pos().y], [120, 620]);
});

test("voltar para dentro da janela esconde e sair de novo reposiciona no novo ponto", () => {
  const { move, pos } = criarAmbiente();
  move(120, 300);
  assert.equal(pos().open, true);
  assert.deepEqual([pos().x, pos().y], [120, 300]);

  move(500, 300);
  assert.equal(pos().open, false);

  move(900, 200);
  assert.equal(pos().open, true);
  assert.deepEqual([pos().x, pos().y], [900, 200]);
});

test("clicar em save salva alterações e fecha janela + menu; clicar em discard fecha sem salvar", () => {
  const env1 = criarAmbiente();
  env1.campo("kanban-card-title-input").value = "Alterado";
  env1.move(120, 400);
  env1.menuEl().querySelector('.kb-exit-item[data-action="save"]').dispatch("click");
  assert.equal(env1.board.kanban.cards[0].title, "Alterado");
  assert.ok(env1.modal.classList.contains("hidden"));
  assert.equal(env1.menuEl(), null, "menu removido ao fechar");

  const env2 = criarAmbiente();
  env2.campo("kanban-card-title-input").value = "Descartar isto";
  env2.move(120, 400);
  env2.menuEl().querySelector('.kb-exit-slice[data-action="discard"]').dispatch("click");
  assert.equal(env2.board.kanban.cards[0].title, "Original");
  assert.ok(env2.modal.classList.contains("hidden"));
  assert.equal(env2.menuEl(), null, "menu removido ao descartar");
});

test("bloqueadores impedem ou escondem o menu flutuante", () => {
  const { board, ctx, fsOverlay, confirmModal, move, pos } = criarAmbiente();

  // Mostra primeiro
  move(120, 400);
  assert.equal(pos().open, true);

  // Toque esconde
  move(120, 400, { pointerType: "touch" });
  assert.equal(pos().open, false);

  // Descrição em tela cheia
  move(120, 400);
  assert.equal(pos().open, true);
  board.descFullscreenOpen = true;
  move(120, 400);
  assert.equal(pos().open, false);
  board.descFullscreenOpen = false;
  fsOverlay.classList.remove("hidden");
  move(120, 400);
  assert.equal(pos().open, false);
  fsOverlay.classList.add("hidden");

  // ColorPicker aberto
  move(120, 400);
  assert.equal(pos().open, true);
  ctx.ColorPicker._open = {};
  move(120, 400);
  assert.equal(pos().open, false);
  ctx.ColorPicker._open = null;

  // Confirmação aberta
  move(120, 400);
  assert.equal(pos().open, true);
  confirmModal.classList.remove("hidden");
  move(120, 400);
  assert.equal(pos().open, false);
  confirmModal.classList.add("hidden");

  // Voltou ao normal
  move(120, 400);
  assert.equal(pos().open, true);
});
