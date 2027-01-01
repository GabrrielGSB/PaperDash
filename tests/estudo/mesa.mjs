// Apoio: o app com as abas de estudo no Node, com a página do index.html em árvore, um relógio que o teste adianta e cliques que
// executam o que está em cada botão. Não é um teste.
import fs from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";
import { El } from "../board/tela.mjs";

const ler = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const prontos = new Map();
const script = (file) => { if (!prontos.has(file)) prontos.set(file, new vm.Script(ler(file), { filename: file })); return prontos.get(file); };
export const plain = (v) => JSON.parse(JSON.stringify(v));
export const ABAS = ["visao-geral", "secoes", "glossario", "cofre", "criticas", "estudo-ativo"];
Object.defineProperty(El.prototype, "checked", { configurable: true, get() { return this._marcado ?? this.attrs.has("checked"); }, set(v) { this._marcado = v; } });

export const papel = (extra) => ({
  type: "init", paper_id: "p1", meta: { title: "Artigo" }, overview: { tldr: "resumo", problem: "", core_idea: "", contributions: ["c1"], assumptions: [], limitations: [] },
  sections: [{ id: "s1", title: "Um", order: 1, summary: "O gato subiu no telhado", key_points: ["k1", "k2"], deep_dive: [] }, { id: "s2", title: "Dois", order: 2, summary: "b", key_points: [], deep_dive: [] }],
  glossary: [{ id: "g1", kind: "concept", term: "gato", display: "Gato", meaning: "bicho" }, { id: "g2", kind: "symbol", term: "\\alpha", display: "alfa", meaning: "taxa" }],
  technical_vault: [{ id: "v1", kind: "equation", label: "Energia", latex: "E=mc^2", section_ref: "s1", related_glossary_ids: ["g2"] }],
  flashcards: [{ id: "f1", level: "conceito", question: "Q1", answer: "A1" }, { id: "f2", level: "critica", question: "Q2", answer: "A2" }],
  qa_log: [{ id: "q1", question: "dúvida", answer: "resposta", section_ref: "s1" }], results: { setup: "s", comparisons: [], critical_takeaway: "c" }, ...extra
});

// papers e states: o que já está no banco; abre: o id do documento a abrir
export async function abrirEstudo({ papers = [papel()], states = [], abre = papers[0]?.paper_id, local } = {}) {
  const app = openApp({ stores: { papers, user_states: states }, local }), { ctx, DB, APP } = app;
  const html = new El("html"), body = new El("body"), pagina = ler("index.html"), avisos = [], perguntas = [], timers = [], agora = { ms: Date.UTC(2026, 0, 5, 12) };
  html.append(new El("head"), body);
  body.innerHTML = pagina.slice(pagina.indexOf("<body"), pagina.indexOf("</body>")).replace(/<body[^>]*>/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
  const el = (id) => html.porId(id), marcar = (fn, ms, cada) => timers.push({ fn, at: agora.ms + (ms || 0), cada });
  ctx.document = { documentElement: html, body, head: html.children[0], activeElement: body, hidden: false, getElementById: el, querySelector: (s) => html.querySelector(s), querySelectorAll: (s) => html.querySelectorAll(s), createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createDocumentFragment: () => new El("#fragment"), addEventListener() {}, removeEventListener() {} };
  class Dia extends Date { constructor(...a) { super(...(a.length ? a : [agora.ms])); } static now() { return agora.ms; } }
  Object.assign(ctx, {
    Date: Dia, getComputedStyle: () => ({}), ResizeObserver: class { observe() {} disconnect() {} }, DOMPurify: { sanitize: (h) => h },
    setTimeout: (fn, ms) => marcar(fn, ms), clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; }, setInterval: (fn, ms) => marcar(fn, ms, ms), clearInterval: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; }
  });
  for (const file of ["vendor/katex/katex.min.js", "vendor/marked/marked.min.js", ...[...pagina.matchAll(/src="\.\/(js\/modulos\/estudo\/[^"]+)"/g)].map((m) => m[1]).filter((f) => !f.endsWith("atalhos.js"))]) script(file).runInContext(ctx);
  const seletor = vm.runInContext("typeof PDSelect === 'undefined' ? null : PDSelect", ctx);
  if (seletor) seletor.close = () => {};
  const deVerdade = { ligarTermos: ctx.linkifyHtmlGlossaryTerms, mostrarGrifos: ctx.applySectionHighlightsToDOM }; // o medidor de desempenho as liga de novo
  Object.assign(ctx, {
    showToast: (text, kind) => avisos.push([text, kind]), showToastSequence: (list) => avisos.push([list.join("; "), "success"]), renderHeader() {}, renderNavigation() {}, loadBootModulesData: async () => {},
    renderActiveModule() { if (APP.currentPaper) ctx.StudyModules.renderWorkspace(APP.activeTab); }, switchTab(tab) { APP.activeTab = tab; ctx.renderActiveModule(); },
    openModal: (id) => el(id).classList.remove("hidden"), closeModal: (id) => el(id)?.classList.add("hidden"),
    // Pedem um navegador de verdade: letras animadas, diagramas, a miniatura da Lousa e o desenho dos grifos e dos links no texto
    initTypingRiseMirrors() {}, syncTypingRiseMirror() {}, syncAllTypingRiseMirrors() {}, initCustomSelects() {}, renderMermaidDiagram: async () => {}, renderOverviewBoard: async () => {}, showProgressRing() {}, applySectionHighlightsToDOM() {}, linkifyHtmlGlossaryTerms: (h) => h
  });
  const pergunta = ctx.askChoice;
  const respirar = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  const esperar = async (ms) => {
    const fim = agora.ms + ms;
    await respirar();
    for (let t; (t = timers.filter((x) => x.fn && x.at <= fim).sort((a, b) => a.at - b.at)[0]);) {
      agora.ms = Math.max(agora.ms, t.at);
      const { fn } = t;
      if (t.cada) t.at = agora.ms + t.cada; else t.fn = null;
      fn();
      await respirar();
    }
    agora.ms = fim;
  };
  // Responde às perguntas do app sem abrir a janela: "primary", "secondary" ou null
  const responder = (resposta) => { ctx.askChoice = async (q) => { perguntas.push(q); return resposta; }; };
  const perguntarDeVerdade = () => { ctx.askChoice = pergunta; };
  // Clica como a pessoa: executa o onclick do elemento, com as aspas já desfeitas
  const clicar = async (alvo, evento = {}) => {
    const botao = typeof alvo === "string" ? el("main-content").querySelectorAll("[onclick]").find((b) => b.getAttribute("onclick").includes(alvo)) : alvo;
    if (!botao) throw new Error(`não há botão com ${alvo}`);
    const event = { target: botao, currentTarget: botao, stopPropagation() {}, preventDefault() {}, ...evento };
    if (botao.onclick) botao.onclick(event); else vm.runInContext(`(function (event) { ${botao.getAttribute("onclick")} })`, ctx).call(botao, event);
    await respirar();
  };
  const botaoDa = (janela, texto) => el(janela).querySelectorAll("button").find((b) => b.textContent.trim() === texto);
  const aba = (tab) => { APP.activeTab = tab; ctx.renderActiveModule(); return el("main-content").innerHTML; };
  const preencher = (campos) => { for (const [id, v] of Object.entries(campos)) { const campo = el(id); if (!campo) throw new Error(`não há o campo ${id}`); if (typeof v === "boolean") campo.checked = v; else campo.value = v; } };
  const importar = async (dados) => { preencher({ "import-textarea": typeof dados === "string" ? dados : JSON.stringify(dados) }); await ctx.processImport(); return el("import-error-box").classList.contains("hidden") ? "" : el("import-error-title").textContent; };
  let bons;
  const falhar = (sim = true) => { bons ||= [DB.savePaper, DB.saveUserState]; const ruim = async () => { throw new Error("sem espaço"); }; [DB.savePaper, DB.saveUserState] = sim ? [ruim, ruim] : bons; };
  responder(null);
  if (abre) await ctx.loadPaperById(abre);
  return { ...app, deVerdade, html, el, aba, avisos, perguntas, agora, respirar, esperar, responder, perguntarDeVerdade, clicar, botaoDa, preencher, importar, falhar, guardado: async (id = "p1") => plain((await DB.getPaper(id)) || null), estado: async (id = "p1") => plain((await DB.getUserState(id)) || null), ids: () => [...(app.dump().stores.papers || [])].map((p) => p.paper_id) };
}
