// Medição de desempenho do Estudo. Não é um teste: roda com  node ferramentas/desempenho.mjs estudo
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import vm from "node:vm";
import { abrirEstudo, plain } from "./mesa.mjs";

export const ficha = {
  modulo: "estudo", nome: "Estudo",
  vendor: ["marked", "katex"],
  volumes: {
    secoes: { unidade: "seções no documento", pequeno: 5, medio: 20, grande: 100, extremo: 1000 },
    termos: { unidade: "termos no Glossário", pequeno: 20, medio: 150, grande: 1000, extremo: 10000 }
  },
  contagens: { gravacoes: "gravações", grifos: "grifos desenhados", links: "links de termos criados" },
  tamanhos: { html: "letras de HTML", bytes: "bytes" },
  trocados: ["DOMPurify.sanitize", "renderHeader", "renderNavigation", "renderOverviewBoard", "renderMermaidDiagram", "initTypingRiseMirrors", "initCustomSelects", "IndexedDB"],
  naoMede: ["o desenho na tela", "a leitura do HTML pelo navegador", "a limpeza do HTML pelo DOMPurify", "os diagramas", "a miniatura da Lousa", "as imagens", "o efeito de digitação", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- o documento: sempre o mesmo para o mesmo volume ---- */
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "método resultado análise sinal amostra circuito tensão corrente modelo teste medida erro curva valor tempo hipótese estudo ensaio sensor filtro ganho ruído placa dado gráfico".split(" ");

function documento(secoes, termos) {
  const rnd = sorteio(), um = () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)], frase = (n) => Array.from({ length: n }, um).join(" ");
  const glossary = Array.from({ length: termos }, (_, i) => {
    const kind = i % 5 === 4 ? "symbol" : i % 5 === 3 ? "acronym" : "concept";
    // Os primeiros são palavras que aparecem nos textos; os outros, nomes compostos
    const term = kind === "symbol" ? `\\alpha_{${i}}` : kind === "acronym" ? `SIG${i}` : i < PALAVRAS.length ? PALAVRAS[i] : `${frase(2)} ${i}`;
    return { id: `g${i}`, kind, term, display: `Termo ${i}`, meaning: `${frase(18)}, com $y_{${i}}$`, first_seen: `s${i % secoes}` };
  });
  const sections = Array.from({ length: secoes }, (_, i) => ({
    id: `s${i}`, title: `${i + 1}. ${frase(4)}`, order: i + 1, page: i + 1, summary: `${frase(60)} **${frase(3)}** ${frase(40)}, com $x_{${i}} = \\frac{a}{b}$ e ${frase(20)}.`,
    key_points: Array.from({ length: 4 }, () => `${frase(16)}`), deep_dive: [0, 1].map((k) => ({ id: `d${i}_${k}`, title: frase(4), content: `${frase(40)}\n\n- ${frase(9)}\n- ${frase(9)}\n\n$$S_{${i}} = \\sum_{i=1}^{n} x_i$$` }))
  }));
  const technical_vault = Array.from({ length: secoes * 2 }, (_, i) => ({ id: `v${i}`, kind: ["equation", "theorem", "definition"][i % 3], label: frase(3), latex: `E_{${i}} = mc^2 + \\int_0^1 f(x)\\,dx`, intuition: frase(25), formal_notes: `${frase(20)} $z_{${i}}$`, section_ref: `s${i % secoes}`, related_glossary_ids: [`g${i % termos}`, `g${(i * 7) % termos}`] }));
  const flashcards = Array.from({ length: secoes * 3 }, (_, i) => ({ id: `f${i}`, level: ["conceito", "critica"][i % 2], question: frase(12), answer: frase(25) }));
  return {
    type: "init", paper_id: "p1", meta: { title: "Artigo", authors: ["A"], year: 2026 }, overview: { tldr: frase(40), problem: frase(40), core_idea: frase(40), contributions: [frase(12), frase(12)], assumptions: [frase(12)], limitations: [frase(12)] },
    sections, glossary, technical_vault, flashcards, qa_log: Array.from({ length: secoes }, (_, i) => ({ id: `q${i}`, question: frase(10), answer: frase(30), section_ref: `s${i}` })), results: { setup: frase(20), comparisons: [], critical_takeaway: frase(20) }
  };
}
// Três grifos por seção: dois no lugar, e um cujo texto andou, que precisa ser procurado
function estado(papel) {
  const section_highlights = papel.sections.flatMap((s, i) => [0, 1, 2].map((k) => { const start = 30 + k * 60, text = s.summary.slice(start, start + 40); return { id: `h${i}_${k}`, secId: s.id, scope: "summary", start: k === 2 ? start + 9 : start, end: k === 2 ? start + 49 : start + 40, text, color: ["yellow", "green", "blue"][k], comment: k ? "" : "nota" }; }));
  return { paper_id: "p1", section_status: {}, section_highlights, archived_glossary: {}, glossary_groups: [{ id: "gr1", name: "Grupo" }], glossary_item_groups: { g1: ["gr1"] } };
}

/* ---- uma página mínima para as duas contas que a bancada desliga ---- */
// Um pedaço de HTML como lista de etiquetas e textos: o bastante para procurar termos só no texto que aparece
const VAZIA = /^<(?:br|hr|img|input|path|line)\b|\/>$/i, FORA = /^<(?:code|pre|a|script|style)\b|class="[^"]*\b(?:katex|katex-display|glossary-term-inline)\b/;
class Molde {
  set innerHTML(html) {
    const pilha = [];
    this.nos = (html.match(/<[^>]+>|[^<]+/g) || []).map((data) => {
      if (data[0] === "<") { if (data[1] === "/") pilha.pop(); else if (!VAZIA.test(data)) pilha.push((pilha.at(-1) || false) || FORA.test(data)); return { etiqueta: true, data }; }
      const fora = pilha.at(-1) || false;
      return { data, parentElement: { closest: () => (fora ? {} : null) }, replaceWith(novo) { this.data = novo.texto(); } };
    });
  }
  get innerHTML() { return this.nos.map((n) => n.data).join(""); }
  get content() { return this; }
  textos() { return this.nos.filter((n) => !n.etiqueta); }
}
// O texto de um campo da seção, em pedaços, como fica depois de montado
class Campo {
  constructor(secId, secHlScope, pedacos) { this.dataset = { secId, secHlScope }; this.nos = pedacos.map((t) => this.no(t)); }
  no(nodeValue) { return { nodeValue, isConnected: true, parentElement: { closest: () => null }, parentNode: this, splitText: (n) => { const no = this.nos.find((x) => x.nodeValue === nodeValue) || this.nos[0]; const resto = this.no(no.nodeValue.slice(n)); no.nodeValue = no.nodeValue.slice(0, n); this.nos.splice(this.nos.indexOf(no) + 1, 0, resto); return resto; } }; }
  insertBefore() {}
  normalize() {}
  querySelectorAll() { return []; }
  textos() { return this.nos; }
}

export async function preparar(volume, n) {
  const papel = documento(volume === "secoes" ? n : 12, volume === "termos" ? n : 60), contas = { html: 0, gravacoes: 0, grifos: 0, links: 0 };
  const q = await abrirEstudo({ papers: [papel], states: [estado(papel)], local: {} }), { ctx, DB, APP } = q, achados = new Map();
  // O que foi montado fica como texto: a árvore de mentira gastaria mais que a própria conta
  const guardar = (no) => { let html = ""; Object.defineProperty(no, "innerHTML", { configurable: true, get: () => html, set: (v) => { html = String(v); contas.html += html.length; } }); return no; };
  const principal = guardar(q.el("main-content")), lista = guardar(ctx.document.createElement("div"));
  achados.set("glossary-results", lista);
  const procurar = ctx.document.getElementById, criar = ctx.document.createElement;
  Object.assign(ctx.document, {
    getElementById(id) { if (!achados.has(id)) achados.set(id, procurar(id)); return achados.get(id); }, querySelector: () => null, querySelectorAll: () => [],
    createElement: (t) => (t === "template" ? new Molde() : t === "mark" ? (contas.grifos++, { dataset: {}, style: {}, appendChild() {} }) : t === "span" ? (contas.links++, { set textContent(v) { this.t = v; }, setAttribute(_, v) { this.ao = v; }, texto() { return `<span class="${this.className}" onclick="${this.ao}">${this.t}</span>`; } }) : criar(t)),
    createDocumentFragment: () => ({ partes: [], appendChild(x) { this.partes.push(x.texto()); }, texto() { return this.partes.join(""); } }), createTextNode: (t) => ({ texto: () => t }),
    createTreeWalker: (raiz, _o, filtro) => { const nos = raiz.textos(); let i = -1; return { nextNode() { do i++; while (i < nos.length && filtro && filtro.acceptNode(nos[i]) !== 1); this.currentNode = nos[i]; return nos[i] || null; } }; }
  });
  ctx.NodeFilter = { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
  ctx.linkifyHtmlGlossaryTerms = q.deVerdade.ligarTermos;
  for (const nome of ["savePaper", "saveUserState"]) { const gravar = DB[nome]; DB[nome] = function (...a) { contas.gravacoes++; return gravar.apply(this, a); }; }
  const esquecer = vm.runInContext("() => { if (typeof _mdRenderCache !== 'undefined') _mdRenderCache.clear(); }", ctx); // o resultado do mesmo texto fica guardado
  q.responder("primary");
  const m = Object.assign(q, { contas, n, volume, principal, lista, esquecer, papel, inicio: estado(papel), texto: JSON.stringify({ ...papel, meta: { ...papel.meta, title: "Importado" } }), contando: false });
  m.aberto = APP.currentPaper;
  return m;
}
export const contas = (m) => ({ ...m.contas });

// O documento, o estado e os filtros como no começo
function acertar(m) {
  const { APP } = m;
  APP.currentPaper = m.aberto;
  Object.assign(APP.currentUserState, plain(m.inicio));
  Object.assign(APP, { glossarySearch: "", glossaryKind: "all", glossaryGroup: "all", glossaryShowArchived: false });
}
const abrir = (aba) => (m) => { m.APP.activeTab = aba; m.ctx.renderActiveModule(); };
const quantos = (m, trecho) => m.principal.innerHTML.split(trecho).length - 1;
const fria = (m) => m.esquecer();

// Os campos de texto das seções, montados de novo a cada vez: desenhar um grifo parte o texto dele
function campos(m) {
  const lista = m.papel.sections.flatMap((s) => [["summary", s.summary], ...s.key_points.map((t, k) => [`kp-${k}`, t])].map(([escopo, t]) => new Campo(s.id, escopo, t.match(/[^]{1,80}/g))));
  return { querySelectorAll: () => lista };
}

// Abrir e fechar como o app: as abas, e o mesmo documento de novo
export async function ciclo(m) {
  for (const aba of ["visao-geral", "secoes", "glossario", "cofre", "estudo-ativo"]) abrir(aba)(m);
  await m.ctx.loadPaperById("p1");
  m.esquecer();
  m.aberto = m.APP.currentPaper;
  acertar(m);
}

export const acoes = [
  {
    id: "abrir-documento", nome: "Abrir um documento", grupo: "carregar", volume: "secoes", tipo: "abrir",
    antes(m) { m.APP.activeTab = "secoes"; fria(m); },
    fazer: (m) => m.ctx.loadPaperById("p1"),
    voltar: acertar,
    conferir(m) { assert.notEqual(m.APP.currentPaper, m.aberto); assert.equal(quantos(m, 'id="section-card-'), m.n); }
  },
  {
    id: "abrir-visao-geral", nome: "Abrir a Visão Geral", grupo: "abrir", volume: "secoes", tipo: "abrir", contar: ["html"],
    antes: fria, fazer: abrir("visao-geral"),
    conferir: (m) => assert.ok(m.principal.innerHTML.includes(m.papel.overview.assumptions[0].split(" ")[0]))
  },
  {
    id: "abrir-secoes", nome: "Abrir a Trilha de Seções", grupo: "abrir", volume: "secoes", tipo: "abrir", contar: ["html", "links"],
    antes: fria, fazer: abrir("secoes"),
    conferir(m) { assert.equal(quantos(m, 'id="section-card-'), m.n); assert.match(m.principal.innerHTML, /glossary-term-inline/); }
  },
  {
    id: "abrir-cofre", nome: "Abrir o Cofre Técnico", grupo: "abrir", volume: "secoes", tipo: "abrir", contar: ["html"],
    fazer: abrir("cofre"),
    conferir: (m) => assert.equal(quantos(m, "data-vault-card="), m.n * 2)
  },
  {
    id: "abrir-estudo-ativo", nome: "Abrir o Estudo Ativo", grupo: "abrir", volume: "secoes", tipo: "abrir", contar: ["html"],
    fazer: abrir("estudo-ativo"),
    conferir: (m) => assert.ok(m.principal.innerHTML.includes(`Flashcards (${m.n * 3})`))
  },
  {
    id: "mudar-status", nome: "Marcar uma seção como entendida", grupo: "acoes", volume: "secoes", tipo: "clique", contar: ["gravacoes", "html"],
    antes(m, i) { if (i < 2) abrir("secoes")(m); },
    fazer: (m) => m.ctx.updateSectionStatus("s1", "understood"),
    voltar: acertar,
    conferir: (m) => assert.equal(m.APP.currentUserState.section_status.s1, "understood")
  },
  {
    id: "mostrar-grifos", nome: "Mostrar os grifos das seções", grupo: "abrir", volume: "secoes", tipo: "clique", contar: ["grifos"],
    antes(m) { m.campos = campos(m); },
    fazer: (m) => m.deVerdade.mostrarGrifos(m.campos),
    conferir: (m) => assert.ok(m.contas.grifos >= m.n * 3)
  },
  {
    id: "importar", nome: "Importar um documento", grupo: "acoes", volume: "secoes", tipo: "grande", contar: ["gravacoes"],
    antes(m) { m.APP.activeTab = "secoes"; fria(m); m.el("import-textarea").value = m.texto; },
    fazer: (m) => m.ctx.processImport(),
    async voltar(m) { await m.DB.savePaper(m.papel); await m.DB.saveUserState(plain(m.inicio)); acertar(m); },
    conferir: (m) => assert.equal(m.APP.currentPaper.meta.title, "Importado")
  },
  {
    id: "gravar-documento", nome: "Gravar o documento", grupo: "salvar", volume: "secoes", tipo: "salvar", contar: ["gravacoes"],
    fazer: (m) => m.ctx.persistPaper(m.APP.currentPaper),
    conferir: async (m) => assert.equal((await m.guardado()).sections.length, m.n)
  },
  {
    id: "tamanho-documento", nome: "Tamanho do documento gravado", grupo: "tamanho", volume: "secoes",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(m.papel)) })
  },
  {
    id: "abrir-glossario", nome: "Abrir o Glossário", grupo: "abrir", volume: "termos", tipo: "abrir", contar: ["html"],
    fazer: abrir("glossario"),
    conferir: (m) => assert.equal(quantos(m, "openGlossaryEditModal('"), m.n)
  },
  {
    id: "buscar-termo", nome: "Digitar na busca do Glossário", grupo: "acoes", volume: "termos", tipo: "clique", contar: ["html"],
    antes(m) { m.APP.glossarySearch = "ci"; },
    fazer: (m) => m.ctx.updateGlossaryList(),
    voltar: acertar,
    conferir: (m) => assert.match(m.lista.innerHTML, /circuito/)
  },
  {
    id: "arquivar-termo", nome: "Arquivar um termo", grupo: "acoes", volume: "termos", tipo: "clique", contar: ["gravacoes", "html"],
    antes(m) { m.APP.activeTab = "glossario"; },
    fazer: (m) => m.ctx.toggleGlossaryArchive("g3"),
    voltar: acertar,
    conferir(m) { assert.equal(m.APP.currentUserState.archived_glossary.g3, true); assert.equal(quantos(m, "openGlossaryEditModal('"), m.n - 1); }
  },
  {
    id: "secoes-com-termos", nome: "Abrir 12 seções com esse Glossário", grupo: "abrir", volume: "termos", tipo: "abrir", contar: ["links"],
    antes: fria, fazer: abrir("secoes"),
    conferir: (m) => assert.match(m.principal.innerHTML, /glossary-term-inline/)
  }
];
