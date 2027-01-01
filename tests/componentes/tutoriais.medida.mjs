// Medição de desempenho dos Tutoriais. Não é um teste: roda com  node ferramentas/desempenho.mjs tutoriais
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

export const ficha = {
  modulo: "tutoriais", nome: "Tutoriais",
  // O gerenciador herda a janela da Biblioteca
  pastas: ["js/modulos/tutoriais", "js/componentes/arquivos/library-explorer.js"],
  volumes: {
    passos: { unidade: "passos no tutorial", pequeno: 15, medio: 60, grande: 300, extremo: 4800 },
    guardados: { unidade: "tutoriais guardados", pequeno: 5, medio: 20, grande: 100, extremo: 1280 }
  },
  contagens: { nos: "elementos criados na tela", letras: "letras gravadas", leituras: "leituras do banco", gravacoes: "gravações" },
  tamanhos: { bytes: "bytes" },
  trocados: ["a página", "IndexedDB", "localStorage", "requestAnimationFrame", "os eventos do mouse e do teclado", "DOMPurify.sanitize"],
  naoMede: ["o desenho na tela", "o que o app faz com cada ação reproduzida", "a procura do elemento em uma página grande", "a cópia temporária do trabalho", "o menu de cor das marcações", "a espera do banco", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- uma página mínima: a árvore da linha do tempo e um botão que recebe as ações ---- */
const PROCURADOS = ["pdt-scroll", "pdt-head", "pdt-sheet", "pdt-insert"]; // as únicas buscas por classe que a linha do tempo faz
const total = { nos: 0, letras: 0 };
function pagina() {
  const registro = new Map(PROCURADOS.map((c) => [c, []]));
  class Element {
    constructor(tag = "div") { this.localName = tag; this.tagName = tag.toUpperCase(); this.filhos = []; this.parentNode = null; this.dataset = {}; this.style = { setProperty() {} }; this.ouve = null; this.attrs = {}; this.nomes = ""; this.conjunto = null; this.scrollLeft = 0; this.scrollTop = 0; this.hidden = false; this.texto = ""; }
    get classes() { return (this.conjunto ||= new Set(this.nomes.split(" ").filter(Boolean))); }
    get className() { return this.conjunto ? [...this.conjunto].join(" ") : this.nomes; }
    set className(v) { this.nomes = String(v); this.conjunto = null; const l = registro.get(this.nomes); if (l) { l.push(new WeakRef(this)); if (l.length > 8) l.shift(); } } // sem prender as linhas do tempo já trocadas
    get classList() { const c = this.classes, lista = (...n) => n.forEach((x) => c.add(x)); return Object.assign([...c], { add: lista, remove: (...n) => n.forEach((x) => c.delete(x)), contains: (n) => c.has(n), toggle: (n, on = !c.has(n)) => (on ? c.add(n) : c.delete(n), on) }); }
    set textContent(v) { this.texto = String(v); this.filhos = []; } get textContent() { return this.texto; }
    set innerHTML(v) { this.texto = String(v); this.filhos = []; } get innerHTML() { return this.texto; }
    get children() { return this.filhos; } get parentElement() { return this.parentNode; } get isConnected() { return true; } get lastChild() { return this.filhos.at(-1) || null; }
    appendChild(x) { x.parentNode = this; this.filhos.push(x); return x; } append(...l) { l.forEach((x) => this.appendChild(x)); } replaceChildren(...l) { this.filhos = []; this.append(...l); }
    insertAdjacentHTML() {} insertAdjacentElement(_, x) { return this.appendChild(x); }
    remove() { const l = this.parentNode?.filhos, i = l ? l.indexOf(this) : -1; if (i >= 0) l.splice(i, 1); this.parentNode = null; }
    setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(t, f) { ((this.ouve ||= {})[t] ||= []).push(f); } removeEventListener() {}
    dispatchEvent(e) { for (const f of this.ouve?.[e.type] || []) f(e); return true; }
    contains(x) { for (; x; x = x.parentNode) if (x === this) return true; return false; }
    querySelector(q) { const l = registro.get(q.slice(1)); if (l) for (let i = l.length - 1; i >= 0; i--) { const x = l[i].deref(); if (x && this.contains(x)) return x; } return null; } querySelectorAll() { return []; }
    closest() { return null; } matches() { return false; } focus() {} blur() {} click() {} scrollIntoView() {} cloneNode() { return new Element(this.localName); }
    getBoundingClientRect() { return { left: 40, top: 40, right: 160, bottom: 70, width: 120, height: 30, x: 40, y: 40 }; } getClientRects() { return [1]; }
    get offsetWidth() { return 120; } get offsetHeight() { return 30; } get clientWidth() { return 1200; }
    setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  }
  return Element;
}

/* ---- o tutorial: sempre o mesmo para a mesma quantidade ---- */
const TIPOS = ["clicar", "clicar", "arrastar", "valor", "tecla", "rolar", "pairar"];
function roteiro(n) {
  return Array.from({ length: n }, (_, i) => {
    const tipo = TIPOS[i % TIPOS.length], alvo = { sel: "#alvo", tag: "button", fx: 0.5, fy: 0.5 };
    return {
      tipo, espera: 200 + (i % 5) * 150, ...(tipo === "tecla" ? { key: "a", code: "KeyA", mods: {} } : { alvo }), ...(tipo === "clicar" && { botao: 0, mods: {}, dur: 90 }),
      ...(tipo === "arrastar" && { botao: 0, mods: {}, dur: 400, caminho: Array.from({ length: 14 }, (_, k) => [k * 5, k * 3, k * 30]) }), ...(tipo === "valor" && { valor: `texto digitado ${i}` }), ...(tipo === "rolar" && { dx: 0, dy: 100, vezes: 3, mods: {} }),
      ...(i % 3 === 0 && { fala: `Passo ${i + 1}: aqui você escolhe a **ferramenta** e confere o resultado.` }),
      ...(i % 4 === 0 && { marcas: [{ tipo: "seta", ini: 200, dur: 1200, x: 0.3, y: 0.3, x2: 0.5, y2: 0.5, cor: "#f43f5e" }, { tipo: "destaque", ini: 300, dur: 1000, x: 0.2, y: 0.2, x2: 0.6, y2: 0.4 }] })
    };
  });
}

function abrirLinha(n) {
  const Element = pagina(), ouvintes = {}, memoria = new Map(), quadros = [], relogios = new Map(), alvo = new Element("button"), corpo = new Element("body"), contas = { gravacoes: 0 };
  let proximo = 0;
  class Evento { constructor(type, mais) { Object.assign(this, mais); this.type = type; } preventDefault() {} stopPropagation() {} stopImmediatePropagation() {} }
  alvo.attrs.id = alvo.id = "alvo"; alvo.texto = "Botão"; alvo.value = ""; corpo.appendChild(alvo);
  const novo = (tag) => { total.nos++; return new Element(tag); };
  const ctx = vm.createContext({
    console, performance, structuredClone, innerWidth: 1280, innerHeight: 800, Element, HTMLElement: Element, Node: Element, HTMLInputElement: class {}, HTMLTextAreaElement: class {}, HTMLSelectElement: class {}, CSS: { escape: String },
    Event: Evento, PointerEvent: Evento, MouseEvent: Evento, KeyboardEvent: Evento, WheelEvent: Evento, DragEvent: Evento, getComputedStyle: () => ({ overflowY: "visible" }), getSelection: () => null, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => { total.letras += String(v).length; memoria.set(k, String(v)); }, removeItem: (k) => memoria.delete(k) }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: (f) => (relogios.set(++proximo, f), proximo), clearTimeout: (id) => relogios.delete(id), requestAnimationFrame: (f) => quadros.push(f), cancelAnimationFrame() {},
    addEventListener: (t, f) => (ouvintes[t] ||= new Set()).add(f), removeEventListener: (t, f) => ouvintes[t]?.delete(f), showToast: (m, tipo) => { if (tipo === "error") throw new Error(m); }, PaperDashNames: { steps: (l) => l },
    document: { documentElement: new Element("html"), body: corpo, head: new Element("head"), activeElement: null, scrollingElement: Object.assign(new Element("html"), { scrollBy() {} }), createElement: novo, createElementNS: (_, t) => novo(t), getElementById: () => null, querySelector: (q) => (q === "#alvo" ? alvo : null), querySelectorAll: (q) => (q === "#alvo" ? [alvo] : []), elementFromPoint: () => alvo, elementsFromPoint: () => [alvo] }
  });
  ctx.window = ctx;
  // O valor de um campo é posto pelo navegador: aqui, direto no elemento
  for (const C of [ctx.HTMLInputElement, ctx.HTMLTextAreaElement, ctx.HTMLSelectElement]) Object.defineProperty(C.prototype, "value", { set(v) { alvo.escrito = v; }, get: () => alvo.escrito });
  for (const arquivo of ["tutorial-engine", "linha-do-tempo/timeline-style", "linha-do-tempo/timeline-drawing", "linha-do-tempo/timeline-times", "tutorial-timeline"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/tutoriais/${arquivo}.js`, import.meta.url), "utf8"), ctx, { filename: arquivo });
  const nucleo = ctx.PaperDashTourCore, avisar = (type, mais) => { const e = new Evento(type, { isTrusted: true, button: 0, clientX: 90, clientY: 55, target: alvo, ...mais }); for (const f of [...(ouvintes[type] || [])]) f(e); return e; };
  nucleo.steps.push(...roteiro(n));
  ctx.PaperDashTour.open();
  // O JavaScript só acelera a montagem depois de umas dezenas de vezes: sem isto, a primeira ação medida saía com o dobro
  for (let i = 0; i < Math.min(60, 9000 / n); i++) nucleo.ui.refresh();
  return { ctx, nucleo, avisar, Evento, alvo, corpo, memoria, quadros, relogios, contas };
}
const classe = (no, c) => no.filhos.filter((x) => x.classes.has(c));
const faixa = (m, nome) => classe(m.corpo.filhos.find((x) => x.classes.has("pdt-dock")).querySelector(".pdt-sheet"), nome)[0];
const apertar = (m, no, x = 90) => no.dispatchEvent(new m.Evento("pointerdown", { button: 0, isTrusted: true, clientX: x, clientY: 55, target: no }));
const soltar = (m) => m.avisar("pointerup", { clientX: m.onde });

/* ---- o gerenciador, com o banco ---- */
async function abrirGuardados(n) {
  const copia = { type: "backup", paper_data: { paper_id: "p1", sections: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, summary: "texto do documento ".repeat(20) })) }, board: { nodes: Array.from({ length: 150 }, (_, i) => ({ id: `n${i}`, type: "note", x: i, y: i, text: "anotação da lousa" })) } };
  const tutorials = Array.from({ length: n }, (_, i) => ({ path: `${i % 3 ? "" : `Pasta ${i % 9}/`}Tutorial ${i}.json`, updated_at: "2026-01-02T03:04:05.000Z", data: { paperdash_tutorial: 1, steps: roteiro(30), copy: copia, prefs: {} } }));
  const app = openApp({ stores: { tutorials } }), { ctx, DB } = app, contas = { leituras: 0, gravacoes: 0 }, real = DB._tx, pecas = new Map();
  DB._tx = function (tabela, modo, ...resto) { contas[modo === "readwrite" ? "gravacoes" : "leituras"]++; return real.call(this, tabela, modo, ...resto); };
  ctx.PaperDashTour = {};
  for (const f of ["js/componentes/arquivos/library-explorer.js", "js/modulos/tutoriais/tutorial-library.js"]) vm.runInContext(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"), ctx, { filename: f });
  const janela = ctx.PaperDashTutorials.window;
  janela.el = { querySelector: (q) => { if (!pecas.has(q)) pecas.set(q, { classList: { add() {}, remove() {} }, querySelectorAll: () => [], innerHTML: "" }); return pecas.get(q); } };
  janela.open = true;
  return { ctx, DB, contas, janela, api: ctx.PaperDashTutorials.api, grade: janela.$("grid"), exemplo: tutorials[1] };
}

// O banco de mentira responde com setTimeout sem espera, que no Windows leva até 15 ms
const comEspera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...resto) => (ms ? comEspera(f, ms, ...resto) : setImmediate(f, ...resto));

export async function preparar(volume, n) { return Object.assign(volume === "passos" ? abrirLinha(n) : await abrirGuardados(n), { volume, n, contando: false }); }
export const contas = (m) => ({ leituras: 0, ...m.contas, ...total });
export const sobras = (m) => ({ nos: m.corpo.filhos.length });
export function fechar(m) { m.nucleo?.stop(); m.nucleo?.ui.close(); }

// Abrir e fechar como o app: a janela, um pouco de reprodução e o fechamento
export function ciclo(m) {
  m.nucleo.play(0, 0, true);
  m.nucleo.seek(3000);
  m.nucleo.stop();
  m.nucleo.ui.close();
  m.ctx.PaperDashTour.open();
  m.quadros.length = 0;
  m.relogios.forEach((f) => f());
  m.relogios.clear();
}

const parar = (m) => { m.nucleo.stop(); m.quadros.length = 0; m.relogios.clear(); };
const bloco = (m, i) => classe(faixa(m, "steps"), "step")[i];

export const acoes = [
  {
    id: "abrir-linha", nome: "Abrir a linha do tempo", grupo: "abrir", volume: "passos", tipo: "abrir", contar: ["nos"],
    antes: (m) => m.nucleo.ui.close(),
    fazer: (m) => m.ctx.PaperDashTour.open(),
    conferir: (m) => assert.equal(classe(faixa(m, "steps"), "step").length, m.n)
  },
  {
    id: "escolher-passo", nome: "Clicar em um passo", grupo: "acoes", volume: "passos", tipo: "clique", contar: ["nos"],
    fazer(m, i) { apertar(m, bloco(m, 2 + (i % 3))); m.onde = 90; soltar(m); },
    conferir: (m) => assert.ok(bloco(m, 2).classes.has("on")),
    fim: parar
  },
  {
    id: "esticar-passo", nome: "Esticar um passo com o mouse", grupo: "acoes", volume: "passos", tipo: "gesto", contar: ["nos"],
    antes(m, i) {
      if (i > 1) return;
      if (m.esticando) soltar(m);
      apertar(m, bloco(m, 1)); m.onde = 90; soltar(m);
      m.esticando = true;
      m.largura = parseFloat(bloco(m, 1).style.width);
      const borda = bloco(m, 1).filhos.find((x) => x.classes.has("pdt-edge") && !x.classes.has("left"));
      apertar(m, borda);
    },
    fazer(m, i) { m.onde = 90 + 20 + (i % 10) * 6; m.avisar("pointermove", { clientX: m.onde }); },
    conferir: (m) => assert.ok(parseFloat(bloco(m, 1).style.width) > m.largura + 10),
    fim(m) { soltar(m); m.esticando = false; delete m.nucleo.steps[1].tempo; m.nucleo.save(); m.nucleo.ui.refresh(); parar(m); }
  },
  {
    id: "andar-agulha", nome: "Arrastar a agulha", grupo: "acoes", volume: "passos", tipo: "gesto",
    antes(m, i) {
      if (i > 1) return;
      parar(m);
      m.nucleo.play(0, 0, true);
      m.nucleo.seek(Math.floor(m.n / 2) * 1400);
      m.onde = 2000;
      apertar(m, faixa(m, "ruler"), m.onde);
    },
    fazer(m, i) { m.T = m.nucleo.playing.T; m.onde = 2000 + (i % 40) * 4 + 2; m.avisar("pointermove", { clientX: m.onde }); m.quadros.length = 0; },
    conferir: (m) => assert.ok(m.nucleo.playing.T > 0 && m.nucleo.playing.T !== m.T),
    fim(m) { soltar(m); parar(m); }
  },
  {
    id: "quadro", nome: "Um quadro da reprodução", grupo: "acoes", volume: "passos", tipo: "gesto",
    antes(m, i) {
      if (i > 1 && m.nucleo.playing && !m.nucleo.playing.paused) return;
      parar(m);
      m.nucleo.play(Math.floor(m.n / 2), 0);
      m.agora = performance.now();
    },
    fazer(m) { m.T = m.nucleo.playing.T; const f = m.quadros.splice(0); m.agora += 16; for (const q of f) q(m.agora); },
    conferir(m) { assert.ok(!m.nucleo.playing.paused); assert.ok(m.nucleo.playing.T > m.T); },
    fim: parar
  },
  {
    id: "gravar-passo", nome: "Gravar um clique no roteiro", grupo: "acoes", volume: "passos", tipo: "clique", contar: ["letras"],
    antes(m, i) { if (i < 2) gravando(m); },
    fazer(m) { m.avisar("pointerdown"); m.avisar("pointerup"); },
    voltar(m) { m.ultimo = m.nucleo.steps.at(-1); m.quantos = m.nucleo.steps.length; m.nucleo.steps.length = m.n; },
    conferir(m) { assert.equal(m.nucleo.steps.length, m.n + 1); assert.equal(m.nucleo.steps.at(-1).tipo, "clicar"); },
    fim: pararDeGravar
  },
  {
    id: "gravar-letra", nome: "Gravar uma letra digitada", grupo: "acoes", volume: "passos", tipo: "gesto", contar: ["letras"],
    antes(m, i) { if (i < 2) { gravando(m); m.campo ||= Object.assign(Object.create(m.alvo), { localName: "textarea", type: "", value: "" }); } },
    fazer(m, i) { m.campo.value = "a".repeat(1 + (i % 50)); m.avisar("input", { target: m.campo }); },
    conferir: (m) => assert.equal(m.nucleo.steps.at(-1).valor, "a"),
    fim: pararDeGravar
  },
  {
    id: "tamanho-roteiro", nome: "Tamanho do roteiro gravado", grupo: "tamanho", volume: "passos",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(m.nucleo.steps)) })
  },
  {
    id: "abrir-gerenciador", nome: "Abrir o gerenciador de tutoriais", grupo: "abrir", volume: "guardados", tipo: "abrir", contar: ["leituras"],
    antes(m) { m.grade.innerHTML = ""; },
    fazer: (m) => m.janela.refresh(),
    conferir: (m) => assert.ok(m.grade.innerHTML.split('data-kind="file"').length - 1 === m.janela.tree.files.filter((f) => !f.includes("/")).length && m.janela.tree.files.length === m.n)
  },
  {
    id: "ler-tutorial", nome: "Abrir um tutorial guardado", grupo: "carregar", volume: "guardados", tipo: "abrir", contar: ["leituras"],
    async fazer(m) { m.lido = await m.api.read(m.exemplo.path); },
    conferir: (m) => assert.equal(m.lido.steps.length, 30)
  },
  {
    id: "salvar-tutorial", nome: "Salvar um tutorial", grupo: "salvar", volume: "guardados", tipo: "salvar", contar: ["gravacoes"],
    fazer: (m) => m.api.send("save", { path: m.exemplo.path, data: m.exemplo.data }),
    conferir: async (m) => assert.notEqual((await m.DB.getTutorial(m.exemplo.path)).updated_at, m.exemplo.updated_at)
  },
  {
    id: "mover-pasta", nome: "Renomear uma pasta com tutoriais", grupo: "acoes", volume: "guardados", tipo: "abrir", contar: ["leituras", "gravacoes"],
    fazer: (m) => m.api.send("move", { from: "Pasta 0", to: "Outra" }),
    voltar: (m) => m.api.send("move", { from: "Outra", to: "Pasta 0" }),
    conferir: async (m) => assert.equal((await m.api.list()).files.filter((f) => f.startsWith("Outra/")).length, Math.ceil(m.n / 9))
  }
];

// Gravando, com os passos que o tutorial já tinha
function gravando(m) {
  if (m.nucleo.recording) { m.nucleo.steps.length = m.n; return; }
  m.nucleo.record();
  m.nucleo.steps.push(...roteiro(m.n));
}
function pararDeGravar(m) {
  m.nucleo.record();
  m.nucleo.steps.splice(0, Infinity, ...roteiro(m.n)); // gravar mexe no último passo
  parar(m);
  m.nucleo.ui.refresh();
}
