// Medição de desempenho do LaTeX. Não é um teste: roda com  node ferramentas/desempenho.mjs latex
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { PNG, abrirLatex, arq } from "./mesa.mjs";

export const ficha = {
  modulo: "latex", nome: "LaTeX",
  vendor: ["katex"],
  volumes: {
    palavras: { unidade: "palavras em um arquivo", pequeno: 300, medio: 3000, grande: 30000, extremo: 300000 },
    arquivos: { unidade: "arquivos no projeto", pequeno: 5, medio: 30, grande: 300, extremo: 3000 }
  },
  contagens: { resultados: "vezes que a folha foi refeita", gravacoes: "gravações" },
  tamanhos: { html: "letras de HTML", letras: "letras gravadas", bytes: "bytes" },
  trocados: ["IndexedDB", "DiskFolders.attach", "fetch", "MutationObserver"],
  naoMede: ["o desenho na tela", "a altura das linhas numeradas, medida a cada tecla", "a espera do banco para gravar", "a compilação do PDF", "as imagens", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

// Números sorteados com semente fixa: o mesmo volume é sempre o mesmo texto
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "método resultado análise sinal amostra circuito tensão corrente modelo teste medida erro curva valor tempo hipótese estudo ensaio sensor filtro ganho ruído placa dado gráfico".split(" ");
const REFERENCIAS = 60;

// Seções de umas 200 palavras: título, parágrafos com negrito, fórmula, citação e referência, equação numerada e lista; e, a
// cada três, uma tabela, uma figura e um código
function corpo(palavras, seed = 7, prefixo = "s") {
  const rnd = sorteio(seed), um = () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)], frase = (n) => Array.from({ length: n }, um).join(" "), partes = [];
  for (let feitas = 0, s = 1; feitas < palavras; s++, feitas += 200) {
    const aqui = `${prefixo}${s}`;
    partes.push(`\\${s % 4 === 1 ? "section" : "subsection"}{${frase(4)}}\\label{sec:${aqui}}`, `${frase(30)} \\textbf{${frase(3)}} ${frase(20)}, com $x_{${s}} = \\frac{a}{b}$ e ${frase(8)} \\cite{ref${s % REFERENCIAS}}.`,
      `${frase(35)} \\emph{${frase(2)}} ${frase(12)}, como na Equação~\\ref{eq:${aqui}}.`, `\\begin{equation}\\label{eq:${aqui}}\nS_{${s}} = \\sum_{i=1}^{n} \\frac{x_i - \\mu}{\\sigma}\n\\end{equation}`, `\\begin{itemize}\n${Array.from({ length: 5 }, () => `  \\item ${frase(9)}`).join("\n")}\n\\end{itemize}`, `${frase(20)}. % ${frase(3)}`);
    if (s % 3 === 1) partes.push(`\\begin{table}[h]\n\\centering\n\\caption{${frase(4)}}\n\\begin{tabular}{lr}\n${Array.from({ length: 4 }, (_, i) => `${frase(2)} & ${i * s} \\\\`).join("\n")}\n\\end{tabular}\n\\end{table}`, `\\begin{figure}[h]\n\\includegraphics[width=0.5\\textwidth]{fig/a.png}\n\\caption{${frase(4)}}\n\\end{figure}`, `\\begin{verbatim}\nint v${s} = ${s};\n\\end{verbatim}`);
  }
  return partes.join("\n\n");
}
const BIB = Array.from({ length: REFERENCIAS }, (_, i) => `@article{ref${i},\n  author = {Silva, Ana and Souza, Rui},\n  title = {Estudo ${i} de {Circuitos}},\n  journal = {Revista},\n  year = {${1990 + (i % 35)}}\n}`).join("\n\n");
const principal = (texto) => `\\documentclass{article}\n\\usepackage{amsmath,graphicx}\n\\title{Tese}\n\\author{Autor}\n\\begin{document}\n\\maketitle\n${texto}\n\\bibliographystyle{plain}\n\\bibliography{refs}\n\\end{document}\n`;

export async function preparar(volume, n) {
  const contas = { html: 0, resultados: 0, gravacoes: 0, letras: 0 };
  const capitulos = volume === "arquivos" ? Array.from({ length: n - 3 }, (_, i) => arq(`c${i}`, `capitulos/capitulo_${i}.tex`, corpo(300, i + 1, `c${i}s`))) : [arq("c0", "capitulos/capitulo_0.tex", corpo(300, 11, "c0s"))];
  // Com muitos arquivos, os cinco primeiros capítulos entram na folha; os outros estão só guardados
  const texto = volume === "palavras" ? corpo(n) : capitulos.slice(0, 5).map((c) => `\\input{${c.path.replace(".tex", "")}}`).join("\n");
  const q = abrirLatex({ files: [arq("m", "main.tex", principal(texto)), arq("b", "refs.bib", BIB), arq("i", "fig/a.png", PNG), ...capitulos] }), { L, ctx, ta, el } = q, banco = ctx.LatexStorage.StorageManager;
  for (const id of ["main-content", "latex-studio-sheet", "latex-studio-highlight", "latex-studio-gutter", "latex-studio-toc-list", "latex-studio-ex-grid"]) { let html = ""; Object.defineProperty(el(id), "innerHTML", { get: () => html, set: (v) => { html = String(v); contas.html += html.length; } }); }

  // O banco na memória, que responde na hora. A cópia de cada registro, que trava a tela no app, continua
  const guardados = new Map();
  banco.openDB = async () => ({ transaction: () => {
    const tx = {}, depois = (r, valor) => { queueMicrotask(() => { r.result = valor; r.onsuccess?.(); tx.oncomplete?.(); }); return r; };
    tx.objectStore = () => ({ put(p) { contas.gravacoes++; if (q.contando) contas.letras += JSON.stringify(p).length; guardados.set(p.id, structuredClone(p)); return depois({}); }, getAll: () => depois({}, [...guardados.values()].map((p) => structuredClone(p))) });
    return tx;
  } });
  const refazer = L.renderInstantPreview;
  L.renderInstantPreview = function (...a) { contas.resultados++; return refazer.apply(this, a); };

  const m = Object.assign(q, { contas, n, guardados, contando: false });
  m.projeto = L.getActiveProject();
  m.original = m.projeto.files[0].content;
  m.meio = m.original.indexOf(" ", m.original.indexOf("\\emph", m.original.length >> 1) + 40); // dentro de um parágrafo, no meio do arquivo
  await m.montarTela();
  await banco.saveProject(m.projeto);
  acertar(m);
  return m;
}

// O arquivo, o campo, as abas e os relógios como no começo
function acertar(m) {
  const { L, ta, ctx, projeto } = m;
  for (const t of ["_saveTimer", "_previewTimer"]) { ctx.clearTimeout(L[t]); L[t] = null; }
  Object.assign(L.state, { findOpen: false, findQuery: "", replaceQuery: "", findMatches: [], findIndex: -1 });
  L.closeAutocomplete();
  Object.assign(projeto, { activeFileId: "m", openFileIds: ["m"] });
  projeto.files[0].content = ta.value = m.original;
  ta.setSelectionRange(m.meio, m.meio);
}

// Ao contar, o relógio anda até a folha e a gravação que a ação deixou marcadas
export async function contas(m) {
  if (m.contando) await m.esperar(1000);
  return { ...m.contas };
}

// Abrir e fechar como o app: a aba, umas letras e a saída do projeto
export async function ciclo(m) {
  await m.montarTela();
  porTexto(m, "a");
  m.L.onEditorInput(m.ta);
  await m.esperar(1000);
  acertar(m);
  await m.L.leaveProject();
}
export const sobras = (m) => ({ relogios: m.relogios() });

// Um texto no lugar do cursor, como o navegador faz antes de avisar o app
function porTexto(m, t) {
  const { ta } = m, a = ta.selectionStart;
  ta.value = ta.value.slice(0, a) + t + ta.value.slice(a);
  ta.setSelectionRange(a + t.length, a + t.length);
}
const folha = (m) => m.el("latex-studio-sheet").innerHTML;
const buscar = (m) => Object.assign(m.L.state, { findOpen: true, findQuery: "circuito", replaceQuery: "sistema" });

export const acoes = [
  {
    id: "abrir-latex", nome: "Abrir a aba do LaTeX", grupo: "abrir", volume: "palavras", tipo: "abrir", contar: ["html", "resultados"],
    fazer: (m) => m.montarTela(),
    voltar: acertar,
    conferir(m) { assert.match(folha(m), /katex/); assert.match(m.el("main-content").innerHTML, /latex-studio-shell/); }
  },
  {
    id: "digitar", nome: "Digitar uma letra", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["html", "resultados", "gravacoes"],
    antes: (m) => porTexto(m, "q"),
    fazer: (m) => m.L.onEditorInput(m.ta),
    voltar: acertar,
    conferir: (m) => assert.equal(m.projeto.files[0].content.length, m.original.length + 1)
  },
  {
    id: "sugerir-citacao", nome: "Ver as sugestões ao citar", grupo: "acoes", volume: "palavras", tipo: "clique",
    antes: (m) => porTexto(m, "\\cite{ref1"),
    fazer: (m) => m.L.updateAutocomplete(m.ta),
    voltar: acertar,
    conferir: (m) => assert.ok(m.L._acItems.length === 8 && m.L._acItems.includes("ref1"))
  },
  {
    id: "refazer-folha", nome: "Atualizar a folha ao lado", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["html"],
    fazer: (m) => m.L.renderInstantPreview(false),
    conferir(m) { assert.match(folha(m), /katex/); assert.equal(m.L.state.lastParse.toc.length, Math.ceil(m.n / 200)); }
  },
  {
    id: "gravar-texto", nome: "Gravar o que foi escrito", grupo: "salvar", volume: "palavras", tipo: "salvar", contar: ["gravacoes", "letras"],
    fazer: (m) => m.L.saveNow(),
    conferir: (m) => assert.equal(m.guardados.get("p").files[0].content, m.original)
  },
  {
    id: "cem-letras", nome: "Digitar 100 letras seguidas", grupo: "salvar", volume: "palavras",
    // Uma letra a cada 50 ms, e a pausa no fim: quantas vezes isso grava e refaz a folha?
    async valor(m) {
      const { gravacoes, resultados } = m.contas;
      for (let i = 0; i < 100; i++) { porTexto(m, "q"); m.L.onEditorInput(m.ta); m.esperar(50); }
      await m.esperar(1000);
      const r = { gravacoes: m.contas.gravacoes - gravacoes, resultados: m.contas.resultados - resultados };
      acertar(m);
      return r;
    }
  },
  {
    id: "localizar", nome: "Localizar uma palavra", grupo: "acoes", volume: "palavras", tipo: "clique",
    antes: buscar,
    fazer: (m) => m.L.updateFindMatches(),
    voltar: acertar,
    conferir: (m) => assert.equal(m.L.state.findMatches.length, m.original.split("circuito").length - 1)
  },
  {
    id: "substituir-tudo", nome: "Substituir todas as ocorrências", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["resultados", "gravacoes"],
    antes: buscar,
    fazer: (m) => m.L.replaceMatch(true),
    voltar: acertar,
    conferir(m) { assert.ok(!m.ta.value.includes("circuito")); assert.match(m.projeto.files[0].content, /sistema/); }
  },
  {
    id: "abrir-projeto", nome: "Ler os projetos guardados", grupo: "carregar", volume: "arquivos", tipo: "abrir",
    fazer(m) { m.L.enterProject(); return m.L.ensureInit(); },
    voltar(m) { m.L.state.projects = [m.projeto]; acertar(m); },
    conferir(m) { assert.notEqual(m.L.getActiveProject(), m.projeto); assert.equal(m.L.getActiveProject().files.length, m.n); }
  },
  {
    id: "trocar-arquivo", nome: "Trocar de arquivo", grupo: "acoes", volume: "arquivos", tipo: "clique", contar: ["html", "gravacoes", "resultados"],
    fazer: (m) => m.L.openFileTab("c1"),
    voltar: acertar,
    conferir(m) { assert.equal(m.L.getActiveFile().id, "c1"); assert.equal(m.ta.value, m.L.getActiveFile().content); }
  },
  {
    id: "gravar-projeto", nome: "Gravar um projeto com muitos arquivos", grupo: "salvar", volume: "arquivos", tipo: "salvar", contar: ["letras"],
    fazer: (m) => m.L.saveNow(),
    conferir: (m) => assert.equal(m.guardados.get("p").files.length, m.n)
  },
  {
    id: "abrir-arquivos", nome: "Abrir a janela de arquivos", grupo: "abrir", volume: "arquivos", tipo: "clique", contar: ["html"],
    antes(m) { m.L.explorer.cwd = "capitulos"; },
    fazer: (m) => m.L.toggleFilesWin(true),
    voltar(m) { m.L.toggleFilesWin(false); m.L.explorer.cwd = ""; },
    conferir: (m) => assert.equal((m.el("latex-studio-ex-grid").innerHTML.match(/capitulo_\d+\.tex<\//g) || []).length, m.n - 3)
  },
  {
    id: "criar-arquivo", nome: "Criar um arquivo", grupo: "acoes", volume: "arquivos", tipo: "clique", contar: ["html", "gravacoes"],
    fazer: (m) => m.L.createFile("tex"),
    voltar(m) { m.projeto.files.length = m.n; Object.assign(m.L.explorer, { selected: null, renaming: null }); acertar(m); },
    conferir: (m) => assert.equal(m.projeto.files.length, m.n + 1)
  },
  {
    id: "exportar-zip", nome: "Montar o .zip do projeto", grupo: "acoes", volume: "arquivos", tipo: "grande",
    fazer(m) { m.zip = m.L.buildZipBytes(m.projeto.files); },
    conferir: (m) => assert.ok(m.zip.length > 1000)
  },
  {
    id: "tamanho-projeto", nome: "Tamanho do projeto gravado", grupo: "tamanho", volume: "arquivos",
    valor: (m) => ({ bytes: Buffer.byteLength(JSON.stringify(m.projeto.files)) })
  }
];
