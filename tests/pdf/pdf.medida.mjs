// Medição de desempenho do PDF. Não é um teste: roda com  node ferramentas/desempenho.mjs pdf
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ler = (arquivo) => fs.readFileSync(new URL(`../../js/${arquivo}`, import.meta.url), "utf8");

export const ficha = {
  modulo: "pdf", nome: "Leitor de PDF",
  volumes: {
    marcacoes: { unidade: "marcações no documento", pequeno: 20, medio: 300, grande: 3000, extremo: 30000 },
    tracos: { unidade: "traços em uma página", pequeno: 20, medio: 200, grande: 1600, extremo: 12800 }, // 1.600 letras enchem uma folha; daí em diante, uma por cima da outra
    paginas: { unidade: "páginas", pequeno: 10, medio: 100, grande: 1000, extremo: 10000 }
  },
  contagens: { elementos: "elementos criados", gravacoes: "gravações", pintados: "trechos pintados" },
  tamanhos: { html: "letras de HTML", bytes: "bytes" },
  trocados: ["pdf.js", "renderPage", "goToPage", "renderToolbar", "renderPdfContextMenu", "renderSelectionPopover", "canvas", "IndexedDB"],
  naoMede: ["o desenho das páginas pelo pdf.js", "a pintura do traço na tela", "o texto de cada página, lido pelo pdf.js", "a pinça e o zoom", "a espera do banco para gravar", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- uma página de mentira: nós ligados um ao outro, para achar o vizinho não custar mais com a página cheia ---- */
function pagina(contas) {
  class No {
    constructor(tag) { Object.assign(this, { tagName: tag.toUpperCase(), dataset: {}, style: { setProperty() {} }, attrs: {}, parentElement: null, antes: null, nextElementSibling: null, firstElementChild: null, ultimo: null, quantos: 0, lista: null, classe: "", texto: "", html: "", on: {}, width: 0, height: 0, scrollTop: 0, scrollLeft: 0, clientWidth: 900, clientHeight: 800, scrollHeight: 800, offsetLeft: 0, offsetTop: 0, isConnected: true }); }
    get parentNode() { return this.parentElement; }
    get className() { return this.classe; } set className(c) { this.classe = c; }
    get classList() { const no = this, nomes = () => no.classe.split(/\s+/).filter(Boolean); return { contains: (c) => nomes().includes(c), add: (...c) => { no.classe = [...new Set([...nomes(), ...c])].join(" "); }, remove: (...c) => { no.classe = nomes().filter((x) => !c.includes(x)).join(" "); }, toggle(c, on = !nomes().includes(c)) { if (on) this.add(c); else this.remove(c); } }; }
    get children() { if (!this.lista) { this.lista = []; for (let n = this.firstElementChild; n; n = n.nextElementSibling) this.lista.push(n); } return this.lista; }
    get textContent() { return this.texto; } set textContent(t) { this.texto = String(t); }
    get innerHTML() { return this.html; }
    set innerHTML(h) {
      this.html = h;
      contas.html += h.length;
      this.esvaziar();
      if (this.partes) for (const c of this.partes) if (h.includes(`class="${c}"`)) this.appendChild(novo("div")).className = c; // as que o código procura depois
      if (this.solto && h) this.appendChild(novo("button")); // um item montado em um <div> avulso
    }
    esvaziar() { for (let n = this.firstElementChild, p; n; n = p) { p = n.nextElementSibling; n.parentElement = n.antes = n.nextElementSibling = null; } this.firstElementChild = this.ultimo = this.lista = null; this.quantos = 0; }
    insertBefore(n, ref) {
      if (n.tagName === "#TRECHO") { for (const f of [...n.children]) this.insertBefore(f, ref); return n; }
      n.remove();
      const antes = ref ? ref.antes : this.ultimo;
      Object.assign(n, { parentElement: this, antes, nextElementSibling: ref || null });
      if (antes) antes.nextElementSibling = n; else this.firstElementChild = n;
      if (ref) ref.antes = n; else this.ultimo = n;
      this.quantos++;
      this.lista = null;
      return n;
    }
    appendChild(n) { return this.insertBefore(n, null); }
    replaceChildren(...nos) { this.esvaziar(); for (const n of nos) this.appendChild(n); }
    remove() {
      const p = this.parentElement;
      if (!p) return;
      if (this.antes) this.antes.nextElementSibling = this.nextElementSibling; else p.firstElementChild = this.nextElementSibling;
      if (this.nextElementSibling) this.nextElementSibling.antes = this.antes; else p.ultimo = this.antes;
      p.quantos--;
      p.lista = null;
      this.parentElement = this.antes = this.nextElementSibling = null;
    }
    // Só o que o leitor procura: um filho, ou neto, por uma classe
    querySelector(s) { const m = /^(?::scope > )?\.([\w-]+)$/.exec(s); if (!m) return null; for (const n of this.children) { if (n.classList.contains(m[1])) return n; const dentro = s[0] === ":" ? null : n.querySelector(s); if (dentro) return dentro; } return null; }
    querySelectorAll(s) { const m = /^:scope > \.([\w-]+)$/.exec(s); return m ? this.children.filter((n) => n.classList.contains(m[1])) : []; }
    closest(s) { for (let n = this; n; n = n.parentElement) if (n.classList.contains(s.slice(1))) return n; return null; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(t, fn) { (this.on[t] ||= []).push(fn); }
    getBoundingClientRect() { return this.lugar ? this.lugar() : { left: 0, top: 0, right: 900, bottom: 800, width: 900, height: 800 }; }
    getContext() { return pincel; }
  }
  for (const nome of ["removeEventListener", "setPointerCapture", "releasePointerCapture", "scrollIntoView", "focus", "insertAdjacentHTML", "setSelectionRange"]) No.prototype[nome] = () => {};
  // O canvas não pinta: conta os trechos que o traço ao vivo manda pintar
  const pincel = { measureText: (t) => ({ width: t.length * 5 }) };
  for (const nome of ["save", "restore", "beginPath", "rect", "clip", "clearRect", "moveTo", "stroke"]) pincel[nome] = () => {};
  pincel.lineTo = pincel.quadraticCurveTo = () => { contas.pintados++; };
  const novo = (tag) => new No(tag);
  return { novo };
}

/* ---- o documento de mentira ---- */
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "método resultado análise sinal amostra circuito tensão corrente modelo teste medida erro curva valor tempo hipótese estudo ensaio sensor filtro ganho ruído placa dado gráfico".split(" ");
const CORES = ["yellow", "green", "blue", "pink", "#7c3aed"];
const quatro = (v) => Math.round(v * 1e4) / 1e4;

// Uma letra escrita à mão: uns 24 pontos, a partir de (x, y)
function traco(id, page, x, y, rnd) {
  const points = Array.from({ length: 24 }, (_, i) => [quatro(x + i * 0.0006 + Math.sin(i / 2) * 0.004 * rnd()), quatro(y + Math.cos(i / 3) * 0.008)]);
  return { id, kind: "stroke", page, points, color: CORES[Math.floor(rnd() * 5)], style: rnd() < 0.8 ? "pen" : "highlighter", width: 2.4, comment: "", createdAt: "2026-03-01T12:00:00.000Z" };
}
// 60% de traços, 36% de grifos (um em cada cinco com comentário) e 4% de links, 15 por página
function marcacoes(n) {
  const rnd = sorteio(), frase = (k) => Array.from({ length: k }, () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)]).join(" ");
  return Array.from({ length: n }, (_, i) => {
    const page = Math.floor(i / 15) + 1, y = quatro(0.05 + (i % 15) * 0.06), tipo = i % 25;
    if (tipo < 15) return traco(`t${i}`, page, 0.1 + rnd() * 0.7, y, rnd);
    if (tipo === 24) return { id: `k${i}`, kind: "link", page, x: 0.9, y, text: frase(3), color: "blue", target: { type: "lousa", id: "x" } };
    return { id: `g${i}`, page, rects: [0, 1, 2].map((k) => ({ x: 0.1, y: quatro(y + k * 0.018), w: 0.8, h: 0.016 })), color: CORES[i % 5], text: frase(25), comment: i % 5 ? "" : frase(12), createdAt: "2026-03-01T12:00:00.000Z" };
  });
}
// Uma página escrita à mão, letra ao lado de letra; cheia, recomeça por cima
function manuscrito(n) {
  const rnd = sorteio();
  return Array.from({ length: n }, (_, i) => traco(`t${i}`, 1, 0.05 + (i % 45) * 0.02, 0.04 + (Math.floor(i / 45) % 40) * 0.0235, rnd));
}
// O texto de uma página, como o pdf.js o entrega: 45 linhas
const textos = Array.from({ length: 20 }, (_, p) => { const rnd = sorteio(p + 3); return { styles: { F1: { fontFamily: "serif" } }, items: Array.from({ length: 45 }, (_, l) => ({ str: Array.from({ length: 10 }, () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)]).join(" "), transform: [10, 0, 0, 10, 60, 740 - l * 15], width: 480, height: 10, fontName: "F1", hasEOL: true })) }; });
// Um PDF de verdade, sem conteúdo nas páginas, para a exportação
function arquivo(paginas) {
  const obj = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Count ${paginas}/MediaBox[0 0 612 792]/Kids[${Array.from({ length: paginas }, (_, i) => `${i + 3} 0 R`).join(" ")}]>>`, ...Array(paginas).fill("<</Type/Page/Parent 2 0 R/Resources<<>>>>")], partes = ["%PDF-1.4\n"], onde = [];
  let at = partes[0].length;
  const por = (t) => { partes.push(t); at += t.length; };
  obj.forEach((corpo, i) => { onde.push(at); por(`${i + 1} 0 obj\n${corpo}\nendobj\n`); });
  const inicio = at;
  por(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${onde.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${inicio}\n%%EOF\n`);
  const b = Buffer.from(partes.join(""), "latin1");
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

export async function preparar(volume, n) {
  const contas = { elementos: 0, gravacoes: 0, pintados: 0, html: 0 }, { novo } = pagina(contas), relogio = { agora: 1000, marcados: [], quadros: [] }, banco = new Map();
  const ouvintes = [], ouvir = (tipo, fn) => ouvintes.push([tipo, fn]), criar = (tag) => { contas.elementos++; const no = novo(tag); if (tag === "div") no.solto = true; return no; };
  const vp = novo("div"), painel = novo("aside"), leitor = novo("section");
  leitor.appendChild(vp);
  painel.partes = ["pdf-side-list", "pdf-side-count"];
  const m = { volume, n, contas, relogio, banco, ouvintes, vp, painel, contando: false };
  const porId = { "pdf-viewport": () => vp, "pdf-annotations-sidebar": () => painel, "pdf-pages-stage": () => vp.firstElementChild, "pdf-panel": () => leitor };
  const ctx = vm.createContext({
    console, structuredClone, queueMicrotask, devicePixelRatio: 1, innerWidth: 1400, navigator: {}, performance: { now: () => relogio.agora }, CSS: { escape: (s) => s }, matchMedia: () => ({ matches: true, addEventListener() {} }),
    setTimeout: (fn, ms = 0) => relogio.marcados.push({ fn, em: relogio.agora + ms }), clearTimeout: (id) => { if (relogio.marcados[id - 1]) relogio.marcados[id - 1].fn = null; }, requestAnimationFrame: (fn) => relogio.quadros.push(fn), cancelAnimationFrame: (id) => { if (id) relogio.quadros[id - 1] = null; },
    APP: { currentPdfAnnotations: [], currentPdfRecord: { fileName: "a.pdf", size: 1, file_id: "a" }, activeTab: "pdf", pdfZoom: 1, pdfViewMode: "scroll", pdfMarkMode: true, pdfMarkTool: "draw", pdfDrawStyle: "pen", pdfHighlightColor: "yellow", pdfSearchQuery: "", pdfAnnotsSidebarOpen: false, pdfAnnotsSidebarCollapsed: false },
    document: { body: novo("body"), documentElement: novo("html"), activeElement: null, hidden: false, getElementById: (id) => porId[id]?.() || null, querySelector: () => null, querySelectorAll: () => [], createElement: criar, createElementNS: (_, tag) => criar(tag), createDocumentFragment: () => novo("#trecho"), addEventListener: ouvir, removeEventListener() {}, elementFromPoint: () => m.camada },
    localStorage: { getItem: () => null, setItem() {} }, getSelection: () => null, addEventListener: ouvir, removeEventListener() {}, showToast() {}, renderPdfSettingsOptions() {}, ProjectContent: { register() {} },
    IntersectionObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} }, escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    pdfjsLib: { GlobalWorkerOptions: {}, Util: { transform: (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]] } }, TextEncoder, TextDecoder, Blob, URL, DecompressionStream, CompressionStream, Response
  });
  ctx.window = ctx.globalThis = ctx;
  // As contas do banco do app, com a tabela daqui. A cópia de cada registro, que trava a tela no app, continua
  vm.runInContext(`${ler("base/dados.js")}; globalThis.DB = DB;`, ctx, { filename: "dados.js" });
  ctx.DB.available = true;
  ctx.DB._tx = async (_tabela, _modo, fn) => fn({ get: (k) => structuredClone(banco.get(k)), put: (r) => { contas.gravacoes++; banco.set(r.pdf_key, structuredClone(r)); }, clear() {} });
  const { scripts } = JSON.parse(ler("modulos/pdf/modulo.json"));
  for (const f of ["componentes/seletor-de-cor.js", "componentes/traco-ao-vivo.js", ...scripts.filter((s) => !s.startsWith("vendor/")).map((s) => `modulos/pdf/${s}`)]) vm.runInContext(ler(f), ctx, { filename: f });
  const v = ctx.PDFViewer;
  Object.assign(v, { renderPage: async () => {}, goToPage: async () => {}, renderToolbar() {}, renderPdfContextMenu() {}, renderSelectionPopover() {}, getDrawStrokeWidth: () => 3 });

  Object.assign(m, { ctx, v, APP: ctx.APP, DB: ctx.DB });
  const paginas = volume === "paginas" ? n : volume === "tracos" ? 3 : Math.ceil(n / 15);
  m.paginas = paginas;
  const folha = (p) => ({ getViewport: () => ({ width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] }), getTextContent: async () => textos[p % 20] });
  Object.assign(v, { pdfDoc: { numPages: paginas, getPage: async (p) => folha(p), destroy: async () => {} }, numPages: paginas, page1Size: { width: 612, height: 792 } });
  m.documento = v.pdfDoc;
  m.itens = volume === "tracos" ? manuscrito(n) : marcacoes(volume === "paginas" ? 50 : n);
  ctx.APP.currentPdfAnnotations = [...m.itens];
  await ctx.DB.savePdfAnnotations({ pdf_key: v.getPdfKey(), updatedAt: "", items: m.itens });
  m.guardado = banco.get(v.getPdfKey());
  await v.buildPageContainers();
  porFolha(m);
  return m;
}

// A primeira página como fica depois de desenhada: a camada dos traços e a dos grifos
function porFolha(m) {
  const { v, vp, ctx } = m, wrap = m.folha = vp.firstElementChild.children[0], criar = (c) => { const no = ctx.document.createElement("svg"); no.className = c; return wrap.appendChild(no); };
  [...vp.firstElementChild.children].forEach((w, i) => { w.lugar = () => ({ left: 20, top: i * 808 - vp.scrollTop, right: 632, bottom: i * 808 + 792 - vp.scrollTop, width: 612, height: 792 }); });
  wrap.esvaziar();
  Object.assign(wrap, { _pixels: 1, _size: [612, 792] });
  criar("textLayer");
  criar("pdf-highlight-layer");
  m.camada = criar("pdf-draw-layer");
  Object.assign(m.camada, { _size: [612, 792], lugar: wrap.lugar });
  v.renderPageDraws(1);
  v.renderPageHighlights(1);
}

// As marcações, o painel e os relógios como no começo
function acertar(m) {
  const { v, APP, relogio } = m;
  relogio.marcados = [];
  relogio.quadros = [];
  relogio.agora += 1000;
  const mudou = APP.currentPdfAnnotations.length !== m.itens.length || APP.currentPdfAnnotations.at(-1) !== m.itens.at(-1) || m.mexeu;
  Object.assign(v, { activeStroke: null, erasing: null, eraseUndo: [], strokeRedoStack: [], marksWaiting: 0, marksTimer: 0 });
  m.mexeu = false;
  if (mudou) { APP.currentPdfAnnotations = [...m.itens]; v.renderPageDraws(1); }
  v.hideInk();
}
function fecharPainel(m) {
  m.APP.pdfAnnotsSidebarOpen = false;
  m.painel.innerHTML = "";
  m.v.sideItems = new Map();
}

// Ao contar, o relógio anda até o painel e a gravação que a ação deixou marcados
function passar(m, ms) {
  const { relogio } = m;
  for (const fim = relogio.agora + ms; relogio.agora < fim;) { relogio.agora += 50; for (const t of [...relogio.marcados]) if (t.fn && t.em <= relogio.agora) { const { fn } = t; t.fn = null; fn(); } }
}
export async function contas(m) {
  if (m.contando) { passar(m, 1500); await new Promise((r) => setImmediate(r)); }
  return { ...m.contas };
}

// Abrir e fechar como o app: as páginas, um traço, o painel e fechar o PDF
export async function ciclo(m) {
  const { v, APP } = m, registro = APP.currentPdfRecord;
  await v.buildPageContainers();
  porFolha(m);
  APP.pdfAnnotsSidebarOpen = true;
  v.renderAnnotationsSidebar();
  riscar(m);
  soltar(m);
  passar(m, 1500);
  await v.closePdf();
  fecharPainel(m);
  Object.assign(v, { pdfDoc: m.documento, numPages: m.paginas, page1Size: { width: 612, height: 792 } });
  Object.assign(APP, { currentPdfRecord: registro, currentPdfAnnotations: [...m.itens], pdfMarkMode: true });
  m.banco.set(v.getPdfKey(), m.guardado);
  await v.buildPageContainers();
  porFolha(m);
  m.vp.parentElement.children.filter((n) => n.tagName === "CANVAS").forEach((n) => n.remove());
}
export const sobras = (m) => ({ ouvintes: m.ouvintes.length, relogios: m.relogio.marcados.filter((t) => t.fn).length });

/* ---- os gestos: um traço de 120 pontos no meio da página ---- */
const PONTOS = Array.from({ length: 120 }, (_, i) => [320 + Math.sin(i / 9) * 150, 400 + Math.cos(i / 13) * 120]);
const evento = (m, tipo, [x, y], extra) => ({ type: tipo, pointerId: 1, pointerType: "pen", button: 0, clientX: x, clientY: y, target: m.camada, preventDefault() {}, ...extra });
const quadro = (m) => { const { quadros } = m.relogio; m.relogio.quadros = []; m.relogio.agora += 16; for (const fn of quadros) fn?.(m.relogio.agora); };
// Cada aviso da caneta traz os quatro movimentos que o navegador juntou e a previsão da ponta
const mover = (m, i) => m.v.moveStroke(evento(m, "pointermove", PONTOS[i + 3], { getCoalescedEvents: () => [0, 1, 2, 3].map((k) => ({ clientX: PONTOS[i + k][0], clientY: PONTOS[i + k][1] })), getPredictedEvents: () => [{ clientX: PONTOS[i + 3][0] + 6, clientY: PONTOS[i + 3][1] + 4 }] }));
function riscar(m) { m.v.beginStroke(evento(m, "pointerdown", PONTOS[0])); for (let i = 0; i < 116; i += 4) { mover(m, i); quadro(m); } }
const soltar = (m) => m.v.finishStroke(evento(m, "pointerup", PONTOS.at(-1)));

export const acoes = [
  {
    id: "abrir-marcacoes", nome: "Ler as marcações guardadas", grupo: "carregar", volume: "marcacoes", tipo: "abrir",
    fazer: (m) => m.v.loadAnnotationsForCurrentPdf(),
    voltar(m) { m.mexeu = true; acertar(m); },
    conferir(m) { assert.equal(m.APP.currentPdfAnnotations.length, m.n); assert.deepEqual(JSON.parse(JSON.stringify(m.APP.currentPdfAnnotations[0].points)), m.itens[0].points); }
  },
  {
    id: "abrir-painel", nome: "Abrir o painel de marcações", grupo: "abrir", volume: "marcacoes", tipo: "clique", contar: ["elementos", "html"],
    antes(m) { m.APP.pdfAnnotsSidebarOpen = true; },
    fazer: (m) => m.v.renderAnnotationsSidebar(),
    voltar: fecharPainel,
    conferir: (m) => assert.equal(m.painel.querySelector(".pdf-side-list").children.length, Math.min(60, m.n))
  },
  {
    id: "grifar", nome: "Grifar um trecho", grupo: "acoes", volume: "marcacoes", tipo: "clique", contar: ["elementos", "gravacoes"],
    antes(m) { m.APP.pendingPdfSelection = { page: 1, text: "trecho", rects: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.02 }] }; },
    fazer: (m) => m.v.commitPendingHighlight(),
    voltar: acertar,
    conferir(m) { assert.equal(m.APP.currentPdfAnnotations.length, m.n + 1); assert.equal(m.banco.get(m.v.getPdfKey()).items.length, m.n + 1); }
  },
  {
    id: "desfazer-traco", nome: "Desfazer o último traço", grupo: "acoes", volume: "marcacoes", tipo: "clique", contar: ["gravacoes"],
    fazer: (m) => m.v.undoLastStroke(),
    voltar(m) { m.mexeu = true; acertar(m); },
    conferir: (m) => assert.equal(m.APP.currentPdfAnnotations.length, m.n - 1)
  },
  {
    id: "gravar-marcacoes", nome: "Gravar as marcações", grupo: "salvar", volume: "marcacoes", tipo: "salvar", contar: ["gravacoes"],
    fazer: (m) => m.v.persistCurrentPdfAnnotations(),
    voltar: acertar,
    conferir: (m) => assert.equal(m.banco.get(m.v.getPdfKey()).items.length, m.n)
  },
  {
    id: "exportar-pdf", nome: "Exportar o PDF com as marcações", grupo: "acoes", volume: "marcacoes", tipo: "grande",
    async fazer(m) { m.original ||= arquivo(m.paginas); m.exportado = await m.ctx.PdfMarksExport.build(m.original, m.v.marksForExport(m.APP.currentPdfAnnotations), { title: "a.pdf", date: new Date(0) }); },
    conferir: (m) => assert.equal(m.exportado.marks, m.itens.filter((i) => i.kind !== "link").length)
  },
  {
    id: "tamanho-marcacoes", nome: "Tamanho das marcações gravadas", grupo: "tamanho", volume: "marcacoes",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(m.guardado)) })
  },
  {
    id: "abrir-pagina-cheia", nome: "Mostrar uma página cheia de traços", grupo: "abrir", volume: "tracos", tipo: "clique", contar: ["elementos"],
    antes(m) { m.camada.esvaziar(); m.camada._strokes = null; },
    fazer: (m) => m.v.renderPageDraws(1),
    conferir: (m) => assert.equal(m.camada.quantos, m.n)
  },
  {
    id: "escrever", nome: "Escrever com a caneta", grupo: "acoes", volume: "tracos", tipo: "gesto", contar: ["pintados", "elementos"],
    // Um quadro do traço, a cada vez mais adiante; no fim da folha, recomeça
    antes(m, i) { const k = Math.max(0, i - 1) % 28; if (i < 2 || !k) { acertar(m); m.v.beginStroke(evento(m, "pointerdown", PONTOS[0])); } m.passo = k * 4; },
    fazer(m) { mover(m, m.passo); quadro(m); },
    fim: acertar,
    conferir: (m) => assert.ok(m.v.activeStroke.points.length > 3)
  },
  {
    id: "terminar-traco", nome: "Terminar um traço", grupo: "acoes", volume: "tracos", tipo: "clique", contar: ["elementos", "gravacoes"],
    antes: riscar,
    fazer: soltar,
    voltar: acertar,
    conferir(m) { assert.equal(m.APP.currentPdfAnnotations.length, m.n + 1); assert.equal(m.camada.quantos, m.n + 1); }
  },
  {
    id: "apagar", nome: "Passar a borracha", grupo: "acoes", volume: "tracos", tipo: "gesto", contar: ["elementos"],
    antes(m) { m.v.erasing = { removed: [] }; },
    fazer: (m) => m.v.eraseAlong({ x: 55, y: 30 }, { x: 85, y: 34 }, m.folha),
    voltar(m) { m.mexeu = true; acertar(m); },
    conferir: (m) => assert.ok(m.v.erasing.removed.length > 0 && m.APP.currentPdfAnnotations.length < m.n)
  },
  {
    id: "painel-cheio", nome: "Abrir o painel com a página cheia", grupo: "abrir", volume: "tracos", tipo: "clique", contar: ["html"],
    antes(m) { m.APP.pdfAnnotsSidebarOpen = true; },
    fazer: (m) => m.v.renderAnnotationsSidebar(),
    voltar: fecharPainel,
    conferir: (m) => assert.equal(m.painel.querySelector(".pdf-side-list").children.length, Math.min(60, m.n))
  },
  {
    id: "atualizar-painel", nome: "Atualizar o painel depois de um traço", grupo: "acoes", volume: "tracos", tipo: "clique", contar: ["elementos", "html"],
    antes(m) { if (!m.APP.pdfAnnotsSidebarOpen) { m.APP.pdfAnnotsSidebarOpen = true; m.v.renderAnnotationsSidebar(); } riscar(m); soltar(m); m.relogio.marcados = []; }, // o painel espera 150 ms: aqui, ele é chamado na hora
    fazer: (m) => m.v.drawSideList(),
    voltar(m) { acertar(m); m.v.drawSideList(); },
    fim: fecharPainel,
    conferir: (m) => assert.equal(m.painel.querySelector(".pdf-side-count").textContent, String(m.n + 1))
  },
  {
    id: "montar-paginas", nome: "Montar as páginas do documento", grupo: "abrir", volume: "paginas", tipo: "abrir", contar: ["elementos"],
    fazer: (m) => m.v.buildPageContainers(),
    voltar: porFolha,
    conferir: (m) => assert.equal(m.vp.firstElementChild.quantos, m.n)
  },
  {
    id: "rolar", nome: "Rolar o documento", grupo: "acoes", volume: "paginas", tipo: "gesto",
    fazer(m, i) { m.vp.scrollTop = ((i * 37) % m.n) * 808; m.vp.scrollHeight = m.n * 808; m.v.syncCurrentPageFromScroll(); },
    conferir(m) { m.vp.scrollTop = (m.n >> 1) * 808; m.v.syncCurrentPageFromScroll(); assert.equal(m.v.currentPage, (m.n >> 1) + 1); },
    fim(m) { m.vp.scrollTop = 0; m.v.currentPage = 1; }
  },
  {
    id: "buscar", nome: "Buscar uma palavra", grupo: "acoes", volume: "paginas", tipo: "abrir", // página por página, sem travar a tela
    antes: (m) => m.v.resetSearch(),
    fazer: (m) => m.v.runSearch("circuito"),
    voltar: (m) => m.v.resetSearch(),
    conferir: (m) => assert.equal(m.v.searchMatches.length, Array.from({ length: m.n }, (_, p) => textos[(p + 1) % 20].items.map((i) => i.str).join(" ").split("circuito").length - 1).reduce((a, b) => a + b))
  },
  {
    id: "buscar-ausente", nome: "Buscar de novo uma palavra que não existe", grupo: "acoes", volume: "paginas", tipo: "abrir",
    async antes(m) { if (m.v.searchTexts.size < m.n) await m.v.runSearch("circuito"); },
    fazer: (m) => m.v.runSearch("xilofone"),
    fim: (m) => m.v.resetSearch(),
    conferir: (m) => assert.equal(m.v.searchMatches.length, 0)
  }
];
