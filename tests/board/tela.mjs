// Apoio: a Lousa no Node com uma página que guarda o HTML em árvore, para conferir o que está na tela. Não é um teste.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { abrirMesa } from "./mesa.mjs";

const VAZIAS = /^(input|br|hr|img|source|path|line|rect|circle|ellipse|polygon|polyline|use|stop)$/i;
const ler = (t) => t.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&nbsp;", " ").replaceAll("&amp;", "&");
const escapar = (t) => String(t).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const camelo = (nome) => (nome.startsWith("--") ? nome : nome.replace(/-(\w)/g, (_, c) => c.toUpperCase())), traco = (nome) => (nome.startsWith("--") ? nome : nome.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));

// "a > b c", "#id", ".classe", "[attr^=...]", ":scope" e ":not(...)", separados por vírgula
const seletores = new Map();
const quebrar = (texto) => {
  if (!seletores.has(texto)) seletores.set(texto, texto.split(/,(?![^[(]*[\])])/).map((um) => um.trim().match(/>|(?:\[[^\]]*\]|:not\([^)]*\)|[^\s>[])+/g)));
  return seletores.get(texto);
};
const serve = (el, parte, raiz) => {
  const nao = /:not\(([^)]*)\)/.exec(parte);
  if (nao && encaixa(el, nao[1], raiz)) return false;
  parte = parte.replace(/:not\([^)]*\)/g, "");
  if (parte.includes(":scope") && el !== raiz) return false;
  const simples = parte.replace(/\[[^\]]*\]/g, "").replace(":scope", "").replace(/\\/g, "");
  const tag = /^[a-z][\w-]*/i.exec(simples)?.[0], id = /#([^.:]+)/.exec(simples)?.[1];
  if ((tag && el.localName !== tag.toLowerCase()) || (id && el.id !== id)) return false;
  if ([...simples.matchAll(/\.([\w-]+)/g)].some((m) => !el.classList.contains(m[1]))) return false;
  return [...parte.matchAll(/\[([\w-]+)(?:([$^*]?)="?([^"\]]*)"?)?\]/g)].every(([, nome, como, valor]) => {
    const tem = el.getAttribute(nome);
    return tem !== null && (valor === undefined || (como === "^" ? tem.startsWith(valor) : como === "$" ? tem.endsWith(valor) : como === "*" ? tem.includes(valor) : tem === valor));
  });
};
const encaixa = (el, texto, raiz) => quebrar(texto).some((partes) => {
  const subir = (alvo, i) => {
    if (!alvo || !serve(alvo, partes[i], raiz)) return false;
    if (i === 0) return true;
    if (partes[i - 1] === ">") return subir(alvo.parentElement, i - 2);
    for (let up = alvo.parentElement; up; up = up.parentElement) if (subir(up, i - 1)) return true;
    return false;
  };
  return subir(el, partes.length - 1);
});

const vigias = [];
const avisar = (target, addedNodes = [], removedNodes = []) => { for (const v of vigias) if (v.raiz?.contains(target)) v.lista.push({ target, addedNodes, removedNodes }); };

export class El {
  constructor(tag = "div") {
    const el = this, estilo = new Map();
    Object.assign(this, { localName: tag.toLowerCase(), nodeType: 1, attrs: new Map(), childNodes: [], parentElement: null, on: {}, scrollTop: 0, scrollLeft: 0, clientWidth: 1200, clientHeight: 800, scrollWidth: 0, scrollHeight: 0, offsetWidth: 100, offsetHeight: 30, selectionStart: 0, selectionEnd: 0, estilo });
    this.style = new Proxy({}, {
      get(_, k) {
        if (k === "setProperty") return (n, v) => estilo.set(camelo(n), String(v));
        if (k === "removeProperty") return (n) => estilo.delete(camelo(n));
        if (k === "cssText") return [...estilo].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, v]) => `${traco(n)}: ${v};`).join(" ");
        return estilo.get(k) ?? "";
      },
      set(_, k, v) {
        if (k === "cssText") { estilo.clear(); for (const m of String(v).matchAll(/([\w-]+)\s*:\s*((?:url\([^)]*\)|[^;])*)/g)) estilo.set(camelo(m[1]), m[2].trim()); } else if (v === "" || v == null) estilo.delete(k); else estilo.set(k, String(v));
        return true;
      }
    });
    const lista = () => (el.attrs.get("class") || "").split(/\s+/).filter(Boolean), salvar = (l) => el.attrs.set("class", l.join(" "));
    this.classList = { contains: (c) => lista().includes(c), add: (...c) => salvar([...new Set([...lista(), ...c])]), remove: (...c) => salvar(lista().filter((x) => !c.includes(x))), toggle: (c, on = !lista().includes(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; } };
    this.dataset = new Proxy({}, { get: (_, k) => el.attrs.get(`data-${traco(String(k))}`), set: (_, k, v) => { el.attrs.set(`data-${traco(k)}`, String(v)); return true; }, has: (_, k) => el.attrs.has(`data-${traco(String(k))}`), deleteProperty: (_, k) => el.attrs.delete(`data-${traco(k)}`) });
  }
  get tagName() { return this.localName.toUpperCase(); }
  getAttribute(n) { return n === "style" ? this.style.cssText || null : this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { if (n === "style") this.style.cssText = v; else this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  toggleAttribute(n, on = !this.attrs.has(n)) { if (on) this.attrs.set(n, ""); else this.attrs.delete(n); }
  get children() { return this.childNodes.filter((n) => n instanceof El); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get textContent() { return this.childNodes.map((n) => (n instanceof El ? n.textContent : n)).join(""); }
  set textContent(v) { this.#por(v === "" ? [] : [String(v)]); }
  #por(nodes) { const fora = this.childNodes; for (const n of fora) if (n instanceof El) n.parentElement = null; this.childNodes = []; avisar(this, [], fora); this.append(...nodes); }
  #juntar(at, nodes) {
    const todos = nodes.flatMap((n) => (n?.localName === "#fragment" ? n.childNodes.splice(0) : [n]));
    const vizinho = this.childNodes[at];
    for (const n of todos) if (n instanceof El) n.remove();
    const onde = vizinho === undefined ? this.childNodes.length : this.childNodes.indexOf(vizinho);
    for (const n of todos) if (n instanceof El) n.parentElement = this;
    this.childNodes.splice(onde, 0, ...todos);
    avisar(this, todos);
  }
  append(...n) { this.#juntar(this.childNodes.length, n); }
  prepend(...n) { this.#juntar(0, n); }
  appendChild(n) { this.append(n); return n; }
  insertBefore(n, ref) { this.#juntar(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, [n]); return n; }
  before(...n) { this.parentElement.#juntar(this.parentElement.childNodes.indexOf(this), n); }
  after(...n) { this.parentElement.#juntar(this.parentElement.childNodes.indexOf(this) + 1, n); }
  replaceWith(...n) { const pai = this.parentElement; if (!pai) return; const at = pai.childNodes.indexOf(this); this.remove(); pai.#juntar(at, n); }
  replaceChildren(...n) { this.#por(n); }
  remove() { const pai = this.parentElement; if (!pai) return; pai.childNodes = pai.childNodes.filter((n) => n !== this); this.parentElement = null; avisar(pai, [], [this]); }
  insertAdjacentHTML(onde, html) { const box = lerHtml(html); if (onde === "beforeend") this.append(...box); else if (onde === "afterbegin") this.prepend(...box); else if (onde === "beforebegin") this.before(...box); else this.after(...box); }
  get innerHTML() { return this.childNodes.map((n) => (n instanceof El ? n.outerHTML : escapar(n))).join(""); }
  set innerHTML(html) { this.#por(lerHtml(html)); }
  get outerHTML() {
    const css = this.style.cssText, attrs = [...this.attrs].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, v]) => ` ${n}="${escapar(v)}"`).join("") + (css ? ` style="${escapar(css)}"` : "");
    return `<${this.localName}${attrs}>${this.innerHTML}</${this.localName}>`;
  }
  set outerHTML(html) { this.replaceWith(...lerHtml(html)); }
  get content() { return this; }
  get value() { return this._value ?? this.getAttribute("value") ?? (this.localName === "textarea" ? this.textContent : ""); }
  set value(v) { this._value = String(v); }
  get defaultValue() { return this.localName === "textarea" ? this.textContent : this.getAttribute("value") ?? ""; }
  get isConnected() { let up = this; while (up.parentElement) up = up.parentElement; return up.localName === "html"; }
  contains(el) { for (let up = el; up; up = up.parentElement) if (up === this) return true; return false; }
  matches(s) { return encaixa(this, s, this); }
  closest(s) { for (let up = this; up; up = up.parentElement) if (encaixa(up, s, up)) return up; return null; }
  *#todos() { for (const c of this.children) { yield c; yield* c.#todos(); } }
  querySelectorAll(s) { return [...this.#todos()].filter((el) => encaixa(el, s, this)); }
  querySelector(s) { for (const el of this.#todos()) if (encaixa(el, s, this)) return el; return null; }
  porId(id) { for (const el of this.#todos()) if (el.id === id) return el; return null; }
  addEventListener(tipo, fn) { (this.on[tipo] ||= []).push(fn); }
  cloneNode(tudo) { const [copia] = lerHtml(this.outerHTML); if (!tudo) copia.childNodes = []; return copia; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }; }
  getContext() { return null; }
  getClientRects() { return [1]; }
  animate() { return { cancel() {}, finished: Promise.resolve() }; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
}
for (const [prop, attr] of [["id", "id"], ["className", "class"], ["title", "title"], ["type", "type"], ["src", "src"], ["alt", "alt"]]) Object.defineProperty(El.prototype, prop, { get() { return this.attrs.get(attr) || ""; }, set(v) { this.attrs.set(attr, String(v)); } });
for (const nome of ["removeEventListener", "focus", "blur", "select", "click", "scrollTo", "scrollIntoView", "setPointerCapture", "releasePointerCapture", "dispatchEvent"]) El.prototype[nome] = () => {};

export function lerHtml(html) {
  const raiz = new El("#leitura");
  let at = raiz;
  for (const [, fecha, tag, attrs, sozinha, texto] of String(html).matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+|<)/g)) {
    if (texto !== undefined) { if (texto.trim()) at.childNodes.push(ler(texto)); continue; }
    if (fecha) { let up = at; while (up !== raiz && up.localName !== tag.toLowerCase()) up = up.parentElement; if (up !== raiz) at = up.parentElement; continue; }
    const el = new El(tag);
    for (const [, nome, a, b] of attrs.matchAll(/([\w:@.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) el.setAttribute(nome, ler(a ?? b ?? ""));
    el.parentElement = at;
    at.childNodes.push(el);
    if (!sozinha && !VAZIAS.test(tag)) at = el;
  }
  for (const n of raiz.childNodes) if (n instanceof El) n.parentElement = null;
  return raiz.childNodes;
}

// A mesa de mesa.mjs com esta página. quadros(): deixa passar os quadros que o app pediu
export function abrirTela({ pagina = {} } = {}) {
  const html = new El("html"), body = new El("body"), head = new El("head"), fila = [];
  html.append(head, body);
  body.innerHTML = '<div id="board-shell"><div id="board-viewport"><div id="board-world"><svg id="board-svg"></svg><div id="board-nodes"></div></div></div></div><div id="board-empty-hint"></div><div id="board-context-menu" class="hidden" data-open="false"></div><div id="board-md-fullscreen-overlay" class="hidden"><textarea id="board-md-fs-textarea"></textarea><div id="board-md-fs-preview"></div></div>';
  const mesa = abrirMesa({ matchMedia: () => ({ matches: false, addEventListener() {} }), CSS: { escape: (s) => s, highlights: new Map() }, NodeFilter: {}, radialSlotDots: () => "", loadScriptOnce: () => new Promise(() => {}), innerWidth: 1200, innerHeight: 800,
    requestAnimationFrame: (fn) => fila.push(fn), cancelAnimationFrame: (id) => { fila[id - 1] = null; }, Element: El, HTMLElement: El, getComputedStyle: () => ({ getPropertyValue: () => "", paddingTop: "0", paddingBottom: "0" }),
    MutationObserver: class { constructor() { this.lista = []; vigias.push(this); } observe(raiz) { this.raiz = raiz; } disconnect() { vigias.splice(vigias.indexOf(this), 1); } takeRecords() { return this.lista.splice(0); } },
    ...pagina,
    document: { getElementById: (id) => html.porId(id), querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s), createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createDocumentFragment: () => new El("#fragment"), documentElement: html, body, head, activeElement: body, ...pagina.document }
  });
  const { B, ctx } = mesa;
  B.makeElements = (htmls) => htmls.flatMap((h) => lerHtml(h).filter((n) => n instanceof El));
  // O que é sintaxe e o que é letra, para os estilos de um trecho do texto
  vm.runInContext(fs.readFileSync(new URL("../../js/componentes/typing-rise.js", import.meta.url), "utf8"), ctx, { filename: "typing-rise.js" });
  Object.assign(ctx, { initTypingRiseMirrors() {}, syncTypingRiseGeometry() {}, syncTypingRiseMirror() {} });
  B.warmChalk = () => {}; // o giz é feito antes num canvas
  B.inkCanvas = () => ({ canvas: null, ctx: null }); // não há onde pintar o traço ao vivo
  const quadros = () => { for (let i = 0; i < 60 && fila.some(Boolean); i++) for (const fn of fila.splice(0)) fn?.(performance.now()); };

  // O que está na tela, elemento por elemento, na forma { "node:a": html }. Um id que aparece duas vezes é um fantasma
  function naTela() {
    const out = {}, host = html.porId("board-nodes"), folhas = html.querySelector(".board-slices"), donos = new Map();
    for (const kind of ["node", "arrow", "stroke", "cad"]) for (const um of B._live[kind].values()) donos.set(um.el, `${kind}:${um.id}`);
    for (const el of [...host.children, ...folhas.children]) {
      const nome = donos.get(el);
      assert.ok(nome, `sobrou na tela, sem dono: ${el.outerHTML.slice(0, 160)}`);
      // A ordem das classes, a animação de entrada e o espaço no fim de um texto não contam, e o tamanho da folha de um traço de giz depende do zoom em que ele foi pintado
      out[nome] = el.outerHTML.replace(/class="([^"]*)"/g, (_, c) => `class="${c.split(/\s+/).filter((x) => x && x !== "board-pop-in").sort().join(" ")}"`).replace(/<canvas[^>]*>/g, "<canvas>").replace(/\s+(?=<)/g, "");
      donos.delete(el);
    }
    assert.deepEqual([...donos.values()], [], "a Lousa pensa que estão na tela, mas não estão");
    out.porCima = html.porId("board-overlay")?.innerHTML || "";
    return out;
  }
  // Dois contratos. Pelos dados: tudo o que está à vista aparece, no lugar, no tamanho, no giro e na ordem guardados, e nada
  // apagado ou oculto sobra. Pelo desenho: cada um está
  // igual ao que a Lousa desenharia do zero. Quem está fora da vista pode ter ficado ou não na página
  function conferirTela(quando) {
    quadros();
    const tela = naTela(), [x0, y0, x1, y1] = B.viewBox(), devem = [], podem = new Set(["porCima"]);
    for (const [kind, lista] of B.elementLists()) for (const item of lista) {
      if (B.isHidden(item)) continue;
      const nome = `${kind}:${item.id}`, c = B.getElementBox(kind, item);
      podem.add(nome);
      if (c && c.maxX >= x0 && c.minX <= x1 && c.maxY >= y0 && c.minY <= y1) devem.push(nome);
    }
    assert.deepEqual(devem.filter((nome) => !(nome in tela)), [], `${quando}: some da tela`);
    assert.deepEqual(Object.keys(tela).filter((nome) => !podem.has(nome)), [], `${quando}: fantasma na tela`);
    const blocos = [...B.board.nodes].filter((n) => `node:${n.id}` in tela).map((n) => [n, B._live.node.get(n.id).el.style]);
    for (const [n, css] of blocos) assert.deepEqual([css.left, css.top, css.width, css.height, css.rotate], [`${n.x}px`, `${n.y}px`, `${n.w}px`, `${n.h}px`, n.angle && B.editingNodeId !== n.id ? `${n.angle}deg` : ""], `${quando}: node:${n.id} não está como deveria`);
    const andar = new Map([...B.layers()].map((l, i) => [l.id, i])), antes = ([a], [b]) => (andar.get(a.layer) || 0) - (andar.get(b.layer) || 0) || a.z - b.z;
    const ordem = blocos.filter(([n]) => n.id !== B.editingNodeId).sort(antes).map(([, css]) => Number(css.zIndex));
    assert.ok(ordem.every((z, i) => !i || z > ordem[i - 1]), `${quando}: ordem errada (${ordem})`);
    B._live = null;
    B.renderNodesAndSvg();
    quadros();
    const certa = naTela();
    // Uma ponta presa em outra seta é acertada, no desenho seguinte, em frações de pixel
    const arredondar = (texto) => texto.replace(/-?\d+\.\d+/g, (v) => String(Math.round(v)));
    for (const nome in tela) if (nome in certa) assert.equal(/^(arrow|porCima)/.test(nome) ? arredondar(tela[nome]) : tela[nome], /^(arrow|porCima)/.test(nome) ? arredondar(certa[nome]) : certa[nome], `${quando}: ${nome} não está como deveria`);
  }
  return { ...mesa, html, fila, quadros, naTela, conferirTela, el: (id) => html.porId(id) };
}
