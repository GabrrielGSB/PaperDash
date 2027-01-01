// Medição de desempenho da Base e dos componentes. Não é um teste: roda com  node ferramentas/desempenho.mjs base
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "./app.mjs";

export const ficha = {
  modulo: "base", nome: "Base e componentes",
  pastas: ["js/base", "js/componentes"],
  vendor: ["marked", "katex"],
  volumes: {
    projetos: { unidade: "projetos na biblioteca", pequeno: 5, medio: 20, grande: 100, extremo: 1600 },
    itens: { unidade: "itens no projeto", pequeno: 50, medio: 300, grande: 2000, extremo: 40000 },
    textos: { unidade: "textos na tela", pequeno: 20, medio: 80, grande: 400, extremo: 5000 },
    palavras: { unidade: "palavras em um campo", pequeno: 50, medio: 500, grande: 5000, extremo: 200000 }
  },
  contagens: { gravacoes: "gravações", leituras: "leituras do banco" },
  tamanhos: { bytes: "bytes", html: "letras de HTML" },
  trocados: ["a página", "IndexedDB", "localStorage", "DOMPurify.sanitize", "renderHeader", "renderNavigation", "renderActiveModule", "a pasta de backup", "as partes de cada módulo que só existem com ele aberto"],
  naoMede: ["o desenho na tela", "a leitura dos scripts ao abrir o app", "a limpeza do HTML pelo DOMPurify", "os diagramas", "a espera do banco e do disco", "os menus circulares", "o seletor de cor", "a voz", "a gravação de gestos", "a ligação com a pasta do computador", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

// O banco de mentira responde com setTimeout sem espera, que no Windows leva até 15 ms: aqui, responde na volta seguinte
const comEspera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...resto) => (ms ? comEspera(f, ms, ...resto) : setImmediate(f, ...resto));

/* ---- os projetos: sempre os mesmos para o mesmo volume ---- */
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "método resultado análise sinal amostra circuito tensão corrente modelo teste medida erro curva valor tempo hipótese estudo ensaio sensor filtro ganho ruído placa dado gráfico".split(" ");
const QUANDO = "2026-01-02T03:04:05.000Z";
function escritor(seed) { const rnd = sorteio(seed); return (n) => Array.from({ length: n }, () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)]).join(" "); }

// Metade dos itens na Lousa, metade no Quadro; e um pouco de cada um dos outros módulos
function projeto(id, itens) {
  const frase = escritor(11 + itens), meio = Math.ceil(itens / 2), ref = `paper:${id}`;
  return {
    papers: { paper_id: id, type: "init", schema_version: "1.0", meta: { title: `Projeto ${id}`, authors: ["A"], year: 2026 }, overview: { tldr: frase(20) }, glossary: [], technical_vault: [], flashcards: [], qa_log: [],
      sections: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, title: frase(4), order: i + 1, summary: frase(60), key_points: [frase(12), frase(12)], deep_dive: [{ id: `d${i}`, title: frase(3), content: frase(40) }] })) },
    user_states: { paper_id: id, section_status: { s1: "reading" } },
    boards: { board_id: ref, updated_at: QUANDO, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: Array.from({ length: meio }, (_, i) => ({ id: `n${i}`, type: "note", x: i * 40, y: 0, w: 200, h: 80, text: frase(15), color: "#fde68a" })), arrows: [], strokes: [{ id: "t1", points: Array.from({ length: 80 }, (_, k) => [k, k * 2]) }], cadShapes: [] },
    kanbans: { kanban_id: ref, updated_at: QUANDO, labels: [], lists: [{ id: "l1", title: "Fazer" }], cards: Array.from({ length: itens - meio }, (_, i) => ({ id: `c${i}`, list_id: "l1", title: frase(5), description: frase(20), position: i })), coverPalette: [] },
    circuits: { circuit_id: `ci_${id}`, title: "RC", paper_ref: ref, updated_at: QUANDO, netlist: "V1 in 0 5\nR1 in out 1k\nC1 out 0 1u", schematic: { components: Array.from({ length: 12 }, (_, i) => ({ id: `R${i}`, kind: "resistor", x: i * 80, y: 0, rot: 0, value: "1k" })), wires: [] } },
    models3d: { model_id: `m_${id}`, name: "Peça", paper_ref: ref, updated_at: QUANDO, features: Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, type: "box", params: { x: 9, y: 9, z: 9 }, position: [i, 0, 0], rotation: [0, 0, 0] })), meshes: { f1: new Float32Array(3000).buffer } },
    graphs: { graph_id: `g_${id}`, name: "Seno", paper_ref: ref, updatedAt: 5, functions: [{ id: "f", expr: "sin(x)" }] },
    markdown: { docs: [{ id: `d_${id}`, name: "Notas", content: frase(300), updated_at: QUANDO }], folders: [] }
  };
}

const ler = (ctx, arquivo) => vm.runInContext(readFileSync(new URL(`../../${arquivo}`, import.meta.url), "utf8"), ctx, { filename: arquivo });
async function abrirApp(ids, itens, contas) {
  const stores = Object.fromEntries(["papers", "user_states", "boards", "kanbans", "circuits", "models3d", "graphs"].map((t) => [t, []]));
  const local = { "paperdash-legacy-owner": ids[0], "paperdash-last-paper": ids[0], "paperdash-library-folders": JSON.stringify({ folders: ["Curso"], placement: {} }) };
  for (const id of ids) { const p = projeto(id, itens); for (const t of Object.keys(stores)) stores[t].push(p[t]); local[`paperdash-markdown-documentos:${id}`] = JSON.stringify(p.markdown); }
  const app = openApp({ stores, local }), { ctx, DB, APP } = app;
  for (const [nome, real] of [["_tx", DB._tx], ["_txAll", DB._txAll]]) DB[nome] = function (tabela, modo, ...resto) { contas[modo === "readwrite" ? "gravacoes" : "leituras"]++; return real.call(this, tabela, modo, ...resto); };
  ctx.navigator.storage = undefined;
  Object.assign(ctx, { DOMPurify: { sanitize: (h) => h }, crypto: webcrypto, TextEncoder });
  // Peças da página e do Estudo que a abertura chama
  for (const nome of ["bindSectionHighlightEvents", "bindDeepDiveImageShortcuts", "updatePdfHeaderIndicator", "initWorkspaceSplitResizer"]) ctx[nome] ||= () => {};
  // Os componentes que a página carrega depois do começo do app
  for (const nome of ["arquivos/library-explorer", "typing-rise", "arquivos/backup-preview", "arquivos/folder-sync", "arquivos/auto-backup"]) ler(ctx, `js/componentes/${nome}.js`);
  return { ...app, ctx, DB, APP };
}

// O começo do app (js/base/inicio.js) espera a página ficar pronta: aqui ele é chamado quando se quer medir
function comeco(ctx) {
  let abrir = null;
  ctx.addEventListener = (nome, f) => { if (nome === "DOMContentLoaded") abrir = f; };
  ler(ctx, "js/base/inicio.js");
  ctx.addEventListener = () => {};
  return abrir;
}
// A janela da Biblioteca, só com o que ela escreve
function biblioteca(ctx) {
  const pecas = new Map(), L = ctx.LibraryExplorer;
  L.el = { querySelector: (q) => { if (!pecas.has(q)) pecas.set(q, { classList: { add() {}, remove() {} }, focus() {}, querySelectorAll: () => [], innerHTML: "" }); return pecas.get(q); } };
  return { L, grade: L.$("grid") };
}
// A pasta de backup: um arquivo, com o projeto já salvo nela
function pastaDeBackup(m) {
  const arvore = {}, arquivo = (nome) => ({ kind: "file", name: nome, getFile: async () => ({ text: async () => arvore[nome], size: arvore[nome].length, lastModified: 1 }) });
  const pasta = { name: "Backup", kind: "directory", getFileHandle: async (n) => { if (!(n in arvore)) throw Object.assign(new Error("não há"), { name: "NotFoundError" }); return arquivo(n); }, async *entries() { for (const n of Object.keys(arvore)) yield [n, arquivo(n)]; } };
  Object.assign(m.ctx.FolderSync, { handle: pasta, supported: () => true, loadHandle: async () => {}, allowed: async () => true, dir: async () => pasta, write: async (_, nome, texto) => { m.contas.gravacoes++; arvore[nome] = texto; } });
  return arvore;
}

export async function preparar(volume, n) {
  const contas = { gravacoes: 0, leituras: 0 }, ids = Array.from({ length: volume === "projetos" ? n : 1 }, (_, i) => `p${i}`);
  const m = Object.assign(await abrirApp(ids, volume === "itens" ? n : 40, contas), { volume, n, contas, contando: false });
  const { ctx, APP } = m;
  await ctx.loadPaperById("p0");
  if (volume === "projetos") { m.abrir = comeco(ctx); m.janela = biblioteca(ctx); }
  if (volume === "itens") {
    m.pacote = (await ctx.buildPaperBackupPayload(APP.currentPaper)).payload;
    const outro = projeto("novo", n);
    // O mesmo conteúdo, de outro projeto: para restaurar de verdade, e não achar que já existe
    m.deOutro = JSON.stringify({ ...m.pacote, paper_data: outro.papers, board: { ...m.pacote.board, board_id: "paper:novo" }, kanban: { ...m.pacote.kanban, kanban_id: "paper:novo" } });
    m.pasta = pastaDeBackup(m);
    m.pasta[ctx.buildPaperJsonFilename(APP.currentPaper)] = JSON.stringify(m.pacote, null, 2);
  }
  if (volume === "textos" || volume === "palavras") {
    for (const f of ["vendor/marked/marked.min.js", "vendor/katex/katex.min.js"]) ler(ctx, f);
    m.esquecer = vm.runInContext("() => _mdRenderCache.clear()", ctx);
    const frase = escritor(5), paragrafo = (i) => `**${frase(3)}** ${frase(18)}, com $x_{${i % 40}} = \\frac{a}{b}$ e [${frase(2)}](https://exemplo.org/${i}).\n\n- ${frase(6)}\n- \`${frase(2)}\``;
    if (volume === "textos") m.textos = Array.from({ length: n }, (_, i) => `### ${i + 1}. ${frase(3)}\n\n${paragrafo(i)}`);
    else {
      m.texto = Array.from({ length: Math.ceil(n / 37) }, (_, i) => paragrafo(i)).join("\n\n");
      m.codigo = Array.from({ length: Math.ceil(n / 10) }, (_, i) => `  int valor${i} = soma(${i}, "${frase(1)}"); // ${frase(3)}`).join("\n");
    }
    APP.currentPaper.glossary = Array.from({ length: 60 }, (_, i) => ({ id: `g${i}`, kind: "concept", term: PALAVRAS[i] || `${frase(2)} ${i}`, meaning: frase(8) }));
  }
  return m;
}
export const contas = (m) => ({ ...m.contas });

// Trocar de projeto e mostrar textos, como em uma tarde de uso
export async function ciclo(m) {
  await m.ctx.switchProjectScope(null);
  await m.ctx.loadPaperById(`p${m.n - 1}`);
  await m.ctx.buildPaperBackupPayload(m.APP.currentPaper);
  await m.ctx.loadPaperById("p0");
}
const mostrar = (m) => { let html = 0; for (const t of m.textos) html += m.ctx.renderMarkdownRichText(t).length; m.html = html; };
const aberto = (id) => (m) => { assert.equal(m.APP.currentPaper?.paper_id, id); assert.equal(m.APP.scopeId, id); };

export const acoes = [
  /* a biblioteca */
  {
    id: "abrir-app", nome: "Abrir o app", grupo: "carregar", volume: "projetos", tipo: "abrir", contar: ["leituras", "gravacoes"],
    antes(m) { m.APP.currentPaper = null; },
    fazer: (m) => m.abrir(),
    conferir(m) { aberto("p0")(m); assert.ok(m.DB.available); }
  },
  {
    id: "trocar-projeto", nome: "Trocar de projeto", grupo: "abrir", volume: "projetos", tipo: "abrir", contar: ["leituras", "gravacoes"],
    fazer: (m) => m.ctx.loadPaperById("p1"),
    voltar: (m) => m.ctx.loadPaperById("p0"),
    conferir: aberto("p1")
  },
  {
    id: "abrir-biblioteca", nome: "Abrir a Biblioteca", grupo: "abrir", volume: "projetos", tipo: "abrir", contar: ["leituras"],
    antes(m) { m.janela.grade.innerHTML = ""; m.janela.L.open = true; },
    fazer: (m) => m.janela.L.refresh(),
    voltar(m) { m.janela.L.open = false; },
    conferir: (m) => assert.equal(m.janela.grade.innerHTML.split('data-kind="file"').length - 1, m.n)
  },
  {
    id: "exportar-um", nome: "Exportar o backup de um projeto", grupo: "acoes", volume: "projetos", tipo: "abrir", contar: ["leituras"],
    async fazer(m) { m.saiu = JSON.stringify((await m.ctx.buildPaperBackupPayload(m.APP.currentPaper)).payload, null, 2); },
    conferir(m) { const p = JSON.parse(m.saiu); assert.equal(p.paper_data.paper_id, "p0"); assert.equal(p.model3d.models.length, 1); assert.equal(p.kanban.cards.length, 20); }
  },
  /* um projeto grande */
  {
    id: "exportar-backup", nome: "Exportar o backup de um projeto grande", grupo: "acoes", volume: "itens", tipo: "grande", contar: ["leituras"],
    async fazer(m) { m.saiu = JSON.stringify((await m.ctx.buildPaperBackupPayload(m.APP.currentPaper)).payload, null, 2); },
    conferir(m) { const p = JSON.parse(m.saiu); assert.equal(p.board.nodes.length + p.kanban.cards.length, m.n); }
  },
  {
    id: "conferir-backup", nome: "Mostrar o que há no backup", grupo: "acoes", volume: "itens", tipo: "abrir",
    fazer(m) { m.visto = m.ctx.BackupPreview.inspect(m.pacote); },
    conferir: (m) => assert.ok(m.visto.items.length >= 6 && m.visto.totalBytes > m.n * 50)
  },
  {
    id: "restaurar-backup", nome: "Restaurar um backup", grupo: "carregar", volume: "itens", tipo: "grande", contar: ["gravacoes"],
    fazer: (m) => m.ctx.restoreBackupPayload(JSON.parse(m.deOutro)),
    async voltar(m) { await m.ctx.deleteProjectContent("novo"); await m.DB.deletePaper("novo"); await m.DB.deleteUserState("novo"); await m.ctx.loadPaperById("p0"); },
    async conferir(m) { aberto("novo")(m); assert.equal((await m.DB.getKanban("paper:novo")).cards.length, m.n - Math.ceil(m.n / 2)); }
  },
  {
    id: "salvar-sozinho", nome: "Salvamento automático na pasta", grupo: "salvar", volume: "itens", tipo: "grande", contar: ["gravacoes"],
    antes(m, i) { m.APP.currentUserState.voltas = i; },
    async fazer(m) { m.salvou = await m.ctx.AutoBackup.save(m.APP.currentPaper, { force: true }); },
    conferir(m) { assert.ok(m.salvou.wrote, JSON.stringify(m.salvou)); assert.equal(JSON.parse(Object.values(m.pasta)[0]).user_state.voltas, 0); }
  },
  {
    id: "tamanho-backup", nome: "Tamanho do backup", grupo: "tamanho", volume: "itens",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify({ ...m.pacote, exported_at: "" })) })
  },
  /* os textos da tela, que quase todo módulo mostra */
  {
    id: "mostrar-textos", nome: "Mostrar textos pela primeira vez", grupo: "abrir", volume: "textos", tipo: "abrir",
    antes: (m) => m.esquecer(), fazer: mostrar,
    conferir: (m) => assert.ok(m.html > m.n * 300)
  },
  {
    id: "mostrar-de-novo", nome: "Mostrar os mesmos textos de novo", grupo: "abrir", volume: "textos", tipo: "abrir",
    antes(m, i) { if (!i) mostrar(m); }, fazer: mostrar,
    conferir: (m) => assert.ok(m.html > m.n * 300)
  },
  {
    id: "textos-com-glossario", nome: "Mostrar textos com links do Glossário", grupo: "abrir", volume: "textos", tipo: "abrir",
    fazer(m) { m.ligados = m.textos.map((t) => m.ctx.renderRichText(t)); },
    conferir: (m) => assert.ok(m.ligados.every((h) => h.includes("glossary-term-inline")))
  },
  /* um campo de texto */
  {
    id: "formatar-texto", nome: "Transformar um texto em Markdown", grupo: "abrir", volume: "palavras", tipo: "clique",
    antes: (m) => m.esquecer(),
    fazer(m) { m.html = m.ctx.renderMarkdownRichText(m.texto); },
    conferir: (m) => assert.match(m.html, /class="katex"/)
  },
  {
    id: "tamanho-html", nome: "Tamanho do HTML desse texto", grupo: "tamanho", volume: "palavras",
    valor: (m) => ({ html: m.ctx.renderMarkdownRichText(m.texto).length })
  },
  {
    id: "pintar-texto", nome: "Descobrir as cores de um texto", grupo: "acoes", volume: "palavras", tipo: "clique",
    fazer(m) { m.cores = m.ctx.computeBoardSyntaxMask(m.texto, true); },
    conferir(m) { assert.equal(m.cores.length, m.texto.length); assert.ok(m.cores.some(Boolean)); }
  },
  {
    id: "pintar-codigo", nome: "Descobrir as cores de um código C++", grupo: "acoes", volume: "palavras", tipo: "clique",
    fazer(m) { m.cores = m.ctx.computeCppSyntaxMask(m.codigo); },
    conferir(m) { assert.equal(m.cores.length, m.codigo.length); assert.ok(m.cores.some(Boolean)); }
  }
];
