// Apoio: o Quadro de mesa.mjs com uma página em árvore, para clicar em painéis, janelas e avisos como a pessoa. Não é um teste.
import { El } from "../board/tela.mjs";
import { abrirQuadro } from "./mesa.mjs";

let foco = null;
El.prototype.focus = function () { foco = this; };
El.prototype.removeEventListener = function (tipo, fn) { this.on[tipo] = (this.on[tipo] || []).filter((f) => f !== fn); };
Object.defineProperty(El.prototype, "disabled", { configurable: true, get() { return this.attrs.has("disabled"); }, set(v) { this.toggleAttribute("disabled", !!v); } });

// As linhas são as de abrirQuadro: "a: x y", "b:". `gravacoes` conta os pedidos para gravar
export function abrirTela(...linhas) {
  const q = abrirQuadro(...linhas), { board, ctx } = q, html = new El("html"), body = new El("body"), ouvintes = {}, contas = { gravacoes: 0 };
  html.append(body);
  body.innerHTML = '<div id="kanban-workspace"><div id="barra"></div><div id="kanban-board-scroll"></div></div><div id="toast-container"></div><div id="confirm-modal" class="hidden"><p id="confirm-modal-text"></p><button id="confirm-modal-btn">Excluir</button></div>';
  foco = body;
  const $ = (s) => html.querySelector(s), $$ = (s) => html.querySelectorAll(s), porId = (id) => html.porId(id);
  ctx.document = {
    body, documentElement: html, get activeElement() { return foco.isConnected ? foco : body; }, createElement: (t) => new El(t), getElementById: porId, querySelector: $, querySelectorAll: $$,
    addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn), removeEventListener: (tipo, fn) => { ouvintes[tipo] = (ouvintes[tipo] || []).filter((f) => f !== fn); }
  };
  Object.assign(ctx, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, PDSelect: { activeSelect: null, close() {} }, refreshCustomSelect() {}, initCustomSelects() {}, openModal: (id) => porId(id).classList.remove("hidden"), closeModal: (id) => porId(id).classList.add("hidden") });
  const gravar = board.scheduleSave;
  board.scheduleSave = function () { contas.gravacoes++; return gravar.call(this); };
  const barra = () => { porId("barra").innerHTML = board.buildAutomationButtonHTML(); };
  barra();

  // O evento passa pela página e depois sobe do elemento até o corpo, e quem o segura interrompe o caminho
  function mandar(alvo, tipo, extra = {}) {
    const el = typeof alvo === "string" ? $(alvo) : alvo;
    if (!el) throw new Error(`não há ${alvo}`);
    let preso = false;
    const e = { type: tipo, target: el, preventDefault() {}, stopPropagation() { preso = true; }, ...extra };
    for (const fn of [...(ouvintes[tipo] || [])]) fn(e);
    for (let up = el; up && !preso; up = up.parentElement) for (const fn of [...(up.on[tipo] || [])]) fn(e);
  }
  function clicar(alvo) {
    const el = typeof alvo === "string" ? $(alvo) : alvo;
    if (!el) throw new Error(`não há ${alvo}`);
    if (el.disabled) return;
    mandar(el, "pointerdown");
    if (el.id === "kanban-automation-btn") board.openAutomations(el);
    else if (el.onclick) el.onclick({});
    else mandar(el, "click");
  }
  const escolher = (id, valor) => { porId(id).value = valor; mandar(porId(id), "change"); };
  const tecla = (key) => mandar(foco.isConnected ? foco : body, "keydown", { key });
  return { ...q, contas, $, $$, barra, mandar, clicar, escolher, tecla, foco: () => foco, ouvindo: () => Object.values(ouvintes).flat().length, texto: (s) => $(s)?.textContent.replace(/\s+/g, " ").trim() ?? null };
}
