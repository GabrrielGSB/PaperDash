// Apoio: o Quadro no Node, com a janela do cartão e um mouse de mentira que passa pelos mesmos ouvintes do app. Não é um teste.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const sheet = JSON.parse(readFileSync(new URL("js/modulos/quadro/modulo.json", root), "utf8"));
export const plain = (v) => JSON.parse(JSON.stringify(v));
export const HOJE = "2026-03-10"; // o dia em que os testes acontecem

const attr = (key) => `data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

// Um elemento com lugar, classes e filhos. Acha por classe, atributo ou etiqueta; o que vem antes do último nome é ignorado
export class El {
  constructor(classes = "", dataset = {}, rect = {}) {
    Object.assign(this, { tagName: "DIV", dataset, style: {}, children: [], parentNode: null, value: "", textContent: "", innerHTML: "", scrollTop: 0, scrollLeft: 0, on: {} });
    const { left = 0, top = 0, width = 100, height = 50 } = rect, set = new Set(classes.split(" ").filter(Boolean));
    this.rect = { left, top, width, height, right: left + width, bottom: top + height };
    this.classList = { add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), contains: (c) => set.has(c), toggle: (c, on = !set.has(c)) => { if (on) set.add(c); else set.delete(c); return on; } };
  }
  matches(query) {
    return query.split(",").some((one) => {
      const last = one.trim().split(/\s+/).at(-1), parts = last.match(/^[a-z]+|\.[\w-]+|\[[^\]]+\]|#[\w-]+/g) || [];
      return parts.length > 0 && parts.every((p) => {
        if (p[0] === ".") return this.classList.contains(p.slice(1));
        if (p[0] === "#") return this.id === p.slice(1);
        if (p[0] !== "[") return this.tagName === p.toUpperCase();
        const [, name, value] = p.match(/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/) || [], key = Object.keys(this.dataset).find((k) => attr(k) === name);
        return key !== undefined && (value === undefined || String(this.dataset[key]) === value);
      });
    });
  }
  closest(query) { for (let el = this; el; el = el.parentNode) if (el.matches(query)) return el; return null; }
  querySelectorAll(query) { return this.children.flatMap((c) => [...(c.matches(query) ? [c] : []), ...c.querySelectorAll(query)]); }
  querySelector(query) { return this.querySelectorAll(query)[0] || null; }
  contains(el) { for (let at = el; at; at = at.parentNode) if (at === this) return true; return false; }
  appendChild(el) { el.remove(); el.parentNode = this; this.children.push(el); return el; }
  insertBefore(el, ref) { el.remove(); el.parentNode = this; this.children.splice(this.children.indexOf(ref), 0, el); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
  get nextElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
  getBoundingClientRect() { return this.rect; }
  getClientRects() { return []; }
  cloneNode() { return new El("", {}, this.rect); }
  addEventListener(type, fn) { (this.on[type] ||= []).push(fn); }
  send(type, event = {}) { for (const fn of this.on[type] || []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event }); }
}
for (const name of ["focus", "blur", "select", "setSelectionRange", "setAttribute", "removeAttribute", "insertAdjacentHTML", "scrollIntoView", "before", "after", "removeEventListener"]) El.prototype[name] = () => {};

// abrirQuadro("a: x y(f g)", "b:"): lista a, com x e y; f e g agrupados em y
// Para medir o desempenho, o primeiro argumento pode ser { registro, desenho: true }: o quadro vem pronto, e as funções que
// montam o HTML das listas e da janela ficam as de verdade. `contas` diz quanto HTML, cartões, efeitos e gravações elas fizeram
export function abrirQuadro(...rows) {
  const { registro = null, desenho = false } = typeof rows[0] === "object" ? rows.shift() : {};
  const contas = { html: 0, cartoes: 0, efeitos: 0, gravacoes: 0, contando: false };
  const campos = new Map(), avisos = [], doc = {}, win = {}, relogios = [];
  let pagina = new El();
  const ouvir = (onde) => (type, fn) => (onde[type] ||= []).push(fn), parar = (onde) => (type, fn) => { onde[type] = (onde[type] || []).filter((f) => f !== fn); };
  // Partes da tela que estes testes não usam: sem elas, o app segue adiante
  const FORA = /^(kb-lbl-(?!collapse)|kanban-(filters-host|files|settings|desc-fullscreen|archive|card-desc-body))|-link/;
  const DESENHADO = /^kanban-(filters-host|archive)/;
  // Ao medir, cada campo soma o HTML posto nele
  const contado = (el) => { let html = ""; return Object.defineProperty(el, "innerHTML", { get: () => html, set: (v) => { html = String(v); contas.html += html.length; } }); };
  const campo = (id) => {
    if (FORA.test(id) && !(desenho && DESENHADO.test(id))) return null;
    if (!campos.has(id)) { const el = new El(/-modal$/.test(id) ? "hidden" : ""); campos.set(id, desenho ? contado(el) : el); }
    return campos.get(id);
  };
  // Quantos campos pedem o efeito de digitação na hora em que ele é montado: foi o que já deixou a janela do cartão lenta
  const montarEfeito = () => { if (contas.contando) for (const el of campos.values()) contas.efeitos += (el.innerHTML.match(/data-typing-rise/g) || []).length; };
  class Dia extends Date { constructor(...args) { super(...(args.length ? args : [`${HOJE}T12:00:00`])); } static now() { return new Date(`${HOJE}T12:00:00`).getTime() + relogios.agora; } }
  relogios.agora = 0;
  const ctx = vm.createContext({
    console, Date: Dia, CSS: { escape: (s) => s }, innerWidth: 1000, innerHeight: 800, matchMedia: () => ({ matches: true }), requestAnimationFrame() {}, getComputedStyle: () => ({ rowGap: "20px", transform: "none" }),
    setTimeout: (fn, ms) => relogios.push({ fn, at: relogios.agora + ms }), clearTimeout: (id) => { if (relogios[id - 1]) relogios[id - 1].fn = null; },
    showToast: (text, kind) => avisos.push([text, kind]), openModal: (id) => campo(id).classList.remove("hidden"), closeModal: (id) => campo(id).classList.add("hidden"),
    initTypingRiseMirrors: montarEfeito, renderRichText: String, renderMarkdownRichText: String, addEventListener: ouvir(win), removeEventListener: parar(win),
    localStorage: { getItem: () => null, setItem() {} }, ProjectContent: { register() {} },
    document: { body: new El(), documentElement: new El(), activeElement: null, addEventListener: ouvir(doc), removeEventListener: parar(doc), createElement: () => new El(), getElementById: campo, querySelector: (q) => pagina.querySelector(q), querySelectorAll: (q) => pagina.querySelectorAll(q) },
    APP: { kanbanMemory: {}, activeTab: "quadro", currentPaper: null }, DB: desenho ? { available: true, saveKanban: async () => { contas.gravacoes++; } } : { available: false },
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
  });
  ctx.window = ctx;
  for (const file of ["js/componentes/seletor-de-cor.js", "js/modulos/quadro/projeto.js", ...sheet.scripts.map((s) => `js/modulos/quadro/${s}`)]) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const board = ctx.KanbanBoard;
  if (desenho) { const um = board.buildCardHTML; board.buildCardHTML = function (...args) { contas.cartoes++; return um.apply(this, args); }; }
  // Fechar a janela, sem a animação
  Object.assign(board, { ...(desenho ? {} : { renderBoardColumns() {}, renderWorkspace() {} }), animateCardOpening() {}, closeCardWindow: () => campo("kanban-card-modal").classList.add("hidden"), checkCardLink() {} });

  const lists = [], cards = [];
  for (const row of rows) {
    const [id, text] = row.split(":");
    lists.push({ id, title: id });
    [...text.matchAll(/(\w+)(?:\(([^)]*)\))?/g)].forEach(([, card, kids], order) => {
      cards.push({ id: card, title: card, listId: id, order });
      (kids || "").split(" ").filter(Boolean).forEach((kid, i) => cards.push({ id: kid, title: kid, listId: id, parentId: card, order: i }));
    });
  }
  board.kanban = board.normalizeRecord(registro || { labels: [{ id: "e1", name: "Lab", color: "amber" }, { id: "e2", name: "Prova", color: "rose" }], lists, cards }, "global");
  board.bindGlobalEvents();

  const mostrar = () => board.kanban.lists.map((l) => `${l.id}:${board.getListCards(l.id, false).map((c) => {
    const kids = board.getGroupChildren(c.id).map((k) => k.id).join(" ");
    return ` ${c.id}${kids && `(${kids})`}`;
  }).join("")}`).join(" | ");

  // A página como o quadro está: listas de 280 px a cada 300, cartões de 80 px a cada 100
  function desenhar() {
    pagina = new El();
    board.kanban.lists.forEach((list, i) => {
      const col = pagina.appendChild(new El("kanban-column", { kanbanListId: list.id }, { left: i * 300, width: 280, height: 700 }));
      const host = col.appendChild(new El("kanban-cards-list", { kanbanCardsHost: list.id }, { left: i * 300, top: 100, width: 280, height: 600 }));
      board.getListCards(list.id).forEach((card, k) => {
        const rect = { left: i * 300, top: 100 + k * 100, width: 280, height: 80 }, kids = board.getGroupChildren(card.id);
        const el = new El(`kanban-card${kids.length ? " is-group-parent" : ""}`, { kanbanCardId: card.id }, rect);
        if (kids.length) host.appendChild(new El("kanban-group is-collapsed", { kanbanGroupId: card.id }, rect)).appendChild(el);
        else host.appendChild(el);
      });
    });
    return pagina;
  }
  // Arrasta um cartão com o mouse até o ponto e o solta
  function arrastar(id, x, y, { fim = "pointerup", passo = 40 } = {}) {
    const el = desenhar().querySelector(`[data-kanban-card-id="${id}"]`), r = el.rect, ponto = (clientX, clientY, type) => ({ type, pointerId: 1, pointerType: "mouse", button: 0, clientX, clientY, target: el, preventDefault() {}, stopPropagation() {} });
    for (const fn of doc.pointerdown) fn(ponto(r.left + 20, r.top + 20));
    for (const fn of win.pointermove) fn(ponto(r.left + 20 + passo, r.top + 20));
    const comecou = !!board._dragState?.active;
    if (comecou) for (const fn of win.pointermove) fn(ponto(x, y));
    for (const fn of win[fim]) fn(ponto(x, y, fim));
    return comecou;
  }
  // Pontos onde soltar: antes do cartão, no meio dele (agrupa) e no fim da lista
  const em = (id) => desenhar().querySelector(`[data-kanban-card-id="${id}"]`).rect;
  const antesDe = (id) => [em(id).left + 100, em(id).top + 5], sobre = (id) => [em(id).left + 100, em(id).top + 40];
  const noFim = (listId) => [board.kanban.lists.findIndex((l) => l.id === listId) * 300 + 100, 690];

  const esperar = (ms) => {
    relogios.agora += ms;
    for (const t of relogios) if (t.fn && t.at <= relogios.agora) { const { fn } = t; t.fn = null; fn(); }
  };
  const teclar = (key, extra) => { for (const fn of doc.keydown) fn({ key, target: new El(), preventDefault() {}, stopPropagation() {}, ...extra }); };
  // O que ficou ligado na página e no relógio
  const ligados = () => ({ ouvintes: [doc, win].flatMap((onde) => Object.values(onde)).flat().length, relogios: relogios.filter((t) => t.fn).length });
  return { board, ctx, campo, avisos, contas, ligados, mostrar, desenhar, arrastar, antesDe, sobre, noFim, esperar, teclar, cartao: (id) => board.kanban.cards.find((c) => c.id === id), listas: () => plain(board.kanban.lists.map((l) => l.title)) };
}
