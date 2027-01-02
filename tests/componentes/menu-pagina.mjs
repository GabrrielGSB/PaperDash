// Apoio: o menu de contexto circular (js/componentes/menu-contexto.js) no Node, com uma grade de dois itens, os eventos na ordem do
// navegador (captura, descida, subida) e um relógio que o teste adianta. Não é um teste.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { El } from "../board/tela.mjs";

export { El };
export const plain = (v) => JSON.parse(JSON.stringify(v));
let foco = null;
Object.defineProperty(El.prototype, "disabled", { configurable: true, get() { return this.attrs.has("disabled"); }, set(v) { this.toggleAttribute("disabled", !!v); } });
// `lugar`: [x, y, largura, altura] de cada elemento na tela
El.prototype.getBoundingClientRect = function () { const [left, top, width, height] = this.lugar || [0, 0, 0, 0]; return { left, top, width, height, right: left + width, bottom: top + height }; };
El.prototype.focus = function () { foco = this; for (const o of this.on.focus || []) o({ target: this }); };
El.prototype.select = El.prototype.scrollIntoView = function () {};
El.prototype.addEventListener = function (tipo, fn, opcoes) { (this.on[tipo] ||= []).push(Object.assign((e) => fn(e), { fn, antes: opcoes === true || !!opcoes?.capture })); };
El.prototype.removeEventListener = function (tipo, fn) { this.on[tipo] = (this.on[tipo] || []).filter((o) => o.fn !== fn); };

// A grade fica em (300, 200), com o item "a" (Artigo.pdf, desenho centrado em 400, 280) e o "b". prefixo: as classes do gerenciador
export function abrirPagina({ largura = 1200, altura = 800, globais = {}, arquivos = [] } = {}) {
  const html = new El("html"), body = new El("body"), janela = {}, relogios = [];
  let agora = 1e6;
  html.append(body);
  body.innerHTML = `<div id="janela"><div class="md-studio-ex-crumbs"><button>Raiz</button><button class="is-current">Aulas</button></div><div class="md-studio-ex-grid">
    <div class="md-studio-ex-tile" data-key="a"><div class="md-studio-ex-icon"><svg data-desenho="a"></svg></div><div class="md-studio-ex-label">Artigo.pdf</div></div>
    <div class="md-studio-ex-tile" data-key="b"><div class="md-studio-ex-icon"><svg></svg></div><div class="md-studio-ex-label">Outro</div><input></div></div></div>`;
  const $ = (s) => html.querySelector(s), $$ = (s) => html.querySelectorAll(s), [a, b] = $$(".md-studio-ex-tile"), grade = $(".md-studio-ex-grid"), caminho = $(".md-studio-ex-crumbs");
  grade.lugar = [300, 200, 600, 400];
  a.lugar = [350, 250, 100, 100];
  a.querySelector(".md-studio-ex-icon").lugar = [380, 260, 40, 40];
  b.lugar = [500, 250, 100, 100];

  class Dia extends Date { static now() { return agora; } }
  const document = { body, documentElement: html, fullscreenElement: null, embaixo: null, get activeElement() { return foco?.isConnected ? foco : body; }, createElement: (t) => new El(t), querySelector: $, querySelectorAll: $$, getElementById: (id) => html.porId(id), elementFromPoint() { return this.embaixo; }, addEventListener() {}, removeEventListener() {} };
  const ctx = {
    console, document, Date: Dia, URL, Blob, structuredClone, navigator: {}, innerWidth: largura, innerHeight: altura, CSS: { escape: (s) => s }, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    setTimeout: (fn, ms = 0) => relogios.push({ fn, at: agora + ms }), clearTimeout: (id) => { if (relogios[id - 1]) relogios[id - 1].fn = null; },
    addEventListener: (tipo, fn, opcoes) => (janela[tipo] ||= []).push({ fn, antes: opcoes === true || !!opcoes?.capture }), removeEventListener() {}, ...globais
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ["componentes/menu-contexto.js", ...arquivos]) vm.runInContext(readFileSync(new URL(`../../js/${file}`, import.meta.url), "utf8"), ctx, { filename: file });

  const passar = (ms) => {
    const fim = agora + ms;
    for (let t; (t = relogios.filter((r) => r.fn && r.at <= fim).sort((x, y) => x.at - y.at)[0]);) { agora = Math.max(agora, t.at); const { fn } = t; t.fn = null; fn(); }
    agora = fim;
  };
  // Devolve { chegou: se passou pelo menu e alcançou a página, navegador: se o navegador ainda faria o dele }
  function mandar(alvo, type, extra = {}) {
    const el = alvo || body, via = [];
    let preso = false, parou = false, barrado = false;
    for (let up = el; up; up = up.parentElement) via.push(up);
    const e = { type, target: el, isTrusted: true, button: 0, detail: 1, pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0, preventDefault() { barrado = true; }, stopPropagation() { preso = true; }, stopImmediatePropagation() { preso = parou = true; }, ...extra };
    const ouvir = (lista, antes) => { for (const o of [...(lista || [])]) if (o.antes === antes && !parou) (typeof o === "function" ? o : o.fn)(e); };
    ouvir(janela[type], true);
    const chegou = !preso;
    for (const up of [...via].reverse()) if (!preso) ouvir(up.on[type], true);
    for (const up of via) if (!preso) ouvir(up.on[type], false);
    if (!preso) ouvir(janela[type], false);
    return { chegou, navegador: !barrado };
  }

  const M = ctx.MenuContexto, feitos = [];
  const itens = (...nomes) => (nomes.length ? nomes : ["Abrir", "Renomear", "Excluir"]).map((rotulo) => ({ rotulo, icone: rotulo.toLowerCase(), aoEscolher: () => feitos.push(rotulo) }));
  const menu = () => $$("#pd-ctx-menu").find((m) => !m.classList.contains("is-closing")) || null, botoes = () => menu()?.querySelectorAll(".pdf-radial-item") || [];
  const centro = () => ({ x: parseFloat(menu().style.left) + 112, y: parseFloat(menu().style.top) + 112 });
  // O ponto no meio da opção i, ou a outra distância do centro
  const ponto = (i, distancia = 78) => { const c = centro(), volta = -Math.PI / 2 + (i * 2 * Math.PI) / botoes().length; return { clientX: c.x + distancia * Math.cos(volta), clientY: c.y + distancia * Math.sin(volta) }; };
  const abrir = (lista = itens(), mais = {}) => M.abrir({ ...M.em(a, { x: 400, y: 300 }, caminho), itens: lista, grade, ...mais });
  const clicar = (i, extra) => mandar(botoes()[i], "click", { ...ponto(i), ...extra });
  const tecla = (key, extra) => mandar(document.activeElement, "keydown", { key, ...extra });
  return { M, ctx, document, $, $$, a, b, grade, caminho, passar, mandar, feitos, itens, menu, botoes, centro, ponto, abrir, clicar, tecla, foco: () => document.activeElement };
}
