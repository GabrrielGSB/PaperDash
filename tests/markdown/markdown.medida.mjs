// Medição de desempenho do Markdown. Não é um teste: roda com  node ferramentas/desempenho.mjs markdown
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { CHAVE, abrirMarkdown, doc, estado } from "./mesa.mjs";

export const ficha = {
  modulo: "markdown", nome: "Markdown",
  vendor: ["marked", "katex"],
  // O texto vira resultado em js/base/texto.js, e as letras coloridas vêm de js/componentes/typing-rise.js: o comando já olha as duas pastas
  volumes: {
    palavras: { unidade: "palavras em um documento", pequeno: 300, medio: 3000, grande: 30000, extremo: 300000 },
    documentos: { unidade: "documentos", pequeno: 5, medio: 50, grande: 500, extremo: 1500 } // com 1.500, chega ao que o navegador deixa guardar
  },
  contagens: { resultados: "vezes que o resultado foi refeito", gravacoes: "gravações", trechos: "trechos recoloridos" },
  tamanhos: { html: "letras de HTML", letras: "letras gravadas", bytes: "bytes" },
  trocados: ["DOMPurify.sanitize", "attachTypingRiseMirror", "attachLink", "DiskFolders.attach", "localStorage"],
  naoMede: ["o desenho na tela", "a limpeza do HTML pelo DOMPurify", "a espera do navegador para gravar", "os diagramas", "as imagens", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

// Números sorteados com semente fixa: o mesmo volume é sempre o mesmo texto
const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PALAVRAS = "método resultado análise sinal amostra circuito tensão corrente modelo teste medida erro curva valor tempo hipótese estudo ensaio sensor filtro ganho ruído placa dado gráfico".split(" ");

// Seções de umas 200 palavras: título, parágrafos com negrito, link e fórmula, lista; e, a cada três, tabela, código e fórmula grande
function texto(palavras, seed = 7) {
  const rnd = sorteio(seed), frase = (n) => Array.from({ length: n }, () => PALAVRAS[Math.floor(rnd() * PALAVRAS.length)]).join(" "), partes = [];
  for (let feitas = 0, s = 1; feitas < palavras; s++, feitas += 200) {
    partes.push(`${s % 4 === 1 ? "#" : "##"} ${s}. ${frase(4)}`, `${frase(30)} **${frase(3)}** ${frase(20)}, com $x_{${s}} = \\frac{a}{b}$ e ${frase(8)}.`, `${frase(35)} [${frase(2)}](https://exemplo.org/${s}) e *${frase(2)}* ${frase(12)}.`, Array.from({ length: 5 }, () => `- ${frase(9)}`).join("\n"), `> ${frase(20)}`);
    if (s % 3 === 1) partes.push(`| ${frase(1)} | ${frase(1)} |\n| :--- | ---: |\n${Array.from({ length: 4 }, (_, i) => `| ${frase(2)} | ${i * s} |`).join("\n")}`, `\`\`\`cpp\nint v${s} = ${s};\nfor (int i = 0; i < v${s}; i++) soma += i;\n\`\`\``, `$$\nS_{${s}} = \\sum_{i=1}^{n} \\frac{x_i - \\mu}{\\sigma}\n$$`);
  }
  return `${partes.join("\n\n")}\n`;
}

// O que o espelho das letras coloridas usa da página: nós com filhos, e mais nada
class No {
  constructor(tipo = "", data = "") { Object.assign(this, { tipo, data, filhos: [], parentNode: null, style: {}, scrollTop: 0, scrollLeft: 0 }); }
  solto(n) { return n.tipo === "#trecho" ? n.filhos.splice(0) : [n]; }
  por(nos, em) { for (const n of nos) { n.parentNode?.tirar(n); n.parentNode = this; } this.filhos.splice(em, 0, ...nos); }
  tirar(n) { const i = this.filhos.indexOf(n); if (i >= 0) this.filhos.splice(i, 1); n.parentNode = null; }
  appendChild(n) { this.por(this.solto(n), this.filhos.length); return n; }
  insertBefore(n, ref) { const nos = this.solto(n); this.por(nos, this.filhos.indexOf(ref)); return n; }
  removeChild(n) { this.tirar(n); return n; }
  replaceChildren(...nos) { for (const n of this.filhos) n.parentNode = null; this.filhos = []; for (const n of nos) this.appendChild(n); }
  set textContent(t) { this.filhos = [new No("#texto", t)]; }
  getBoundingClientRect() { return { width: 0, height: 0 }; } // sem tamanho, as letras apagadas não deixam rastro animado
}

export function preparar(volume, n) {
  const contas = { html: 0, resultados: 0, gravacoes: 0, letras: 0, trechos: 0 };
  class Guardado extends Map { set(k, v) { if (this.pronto) { contas.gravacoes++; contas.letras += String(v).length; } return super.set(k, v); } }
  const docs = volume === "palavras" ? [doc("d0", "Tese.md", texto(n)), doc("d1", "Notas.md", texto(300, 11))] : Array.from({ length: n }, (_, i) => doc(`d${i}`, `Documento ${(i * 7919) % n}.md`, texto(500, i + 1)));
  const salvo = JSON.stringify({ ...estado(docs), tocOpen: true }), memoria = new Guardado(), q = abrirMarkdown({ salvo, memoria }), { M, ctx, ta, el } = q;
  memoria.pronto = true;
  for (const id of ["main-content", "md-studio-gutter", "md-studio-toc-list", "md-studio-preview", "md-studio-ex-grid"]) { let html = ""; Object.defineProperty(el(id), "innerHTML", { get: () => html, set: (v) => { html = String(v); contas.html += html.length; } }); }

  // As letras coloridas de verdade, sobre uma página mínima
  Object.assign(ctx, { performance });
  Object.assign(ctx.document, { createElement: () => new No("#elemento"), createTextNode: (t) => new No("#texto", t), createDocumentFragment: () => new No("#trecho") });
  vm.runInContext(fs.readFileSync(new URL("../../js/componentes/typing-rise.js", import.meta.url), "utf8"), ctx, { filename: "typing-rise.js" });
  const recolorir = ctx.buildMirrorChunkSpan;
  ctx.buildMirrorChunkSpan = (...a) => { contas.trechos++; return recolorir(...a); };
  const espelhar = () => {
    const mirror = new No("#espelho"), tailNode = new No("#fim");
    mirror.appendChild(tailNode);
    ta._typingRiseState = { shell: new No("#caixa"), mirror, tailNode, isSingle: false, syntaxHighlight: true, markdownHighlight: true, cppHighlight: false, prevVal: "", composing: false, chunks: null, activeEnters: [] };
    ctx.syncTypingRiseMirror(ta, true);
  };
  ctx.initTypingRiseMirrors = espelhar; // montar a tela põe o espelho no campo novo

  // A tela e o resultado de verdade, que a bancada troca por versões curtas
  M.attachLink = () => {};
  M.renderWorkspace = () => { ta.value = M.getActiveDoc().content; q.montarTela(); };
  const refazer = ctx.MarkdownStudioParts.renderPreview;
  M.renderPreview = function () { contas.resultados++; return refazer.call(this); };
  const esquecer = vm.runInContext("() => { if (typeof _mdRenderCache !== 'undefined') _mdRenderCache.clear(); }", ctx); // o resultado do mesmo texto fica guardado: sem isto, a segunda vez não mediria nada

  const m = { ...q, contas, n, salvo, esquecer, contando: false };
  M.renderWorkspace();
  m.original = M.getActiveDoc().content;
  m.meio = m.original.indexOf(" ", m.original.indexOf("\n\n", m.original.length >> 1) + 40); // dentro de um parágrafo, no meio do documento
  acertar(m);
  return m;
}

// O documento, o campo, as letras coloridas e os relógios como no começo
function acertar(m) {
  const { M, ta, ctx } = m, d = M.getActiveDoc();
  for (const t of ["_saveTimer", "_previewTimer", "_scrollSyncUnlockTimer"]) { ctx.clearTimeout(M[t]); M[t] = null; }
  ctx.clearTimeout(ta._typingRiseState._settleTimer);
  Object.assign(M, { findOpen: false, findQuery: "", replaceQuery: "", findMatches: [], findIndex: -1 });
  if (d.content !== m.original || ta.value !== m.original) { d.content = ta.value = m.original; }
  ta._typingRiseState.activeEnters = [];
  ta._typingRiseState._hasEnterNodes = false;
  ctx.syncTypingRiseMirror(ta, true);
  ta.setSelectionRange(m.meio, m.meio);
}
// Volta a lista de documentos inteira, depois de uma ação que a mudou
function reler(m) {
  m.memoria.pronto = false;
  m.memoria.set(`${CHAVE}:p1`, m.salvo);
  m.memoria.pronto = true;
  m.M.enterProject();
  Object.assign(m.M.explorer, { open: false });
  m.ta.value = m.M.getActiveDoc().content;
  m.original = m.ta.value;
  acertar(m);
}

// Ao contar, o relógio anda até o resultado e a gravação que a ação deixou marcados
export function contas(m) {
  if (m.contando) m.esperar(1000);
  return { ...m.contas };
}

// Abrir e fechar como o app: a aba, umas letras e a saída do projeto
export async function ciclo(m) {
  m.M.renderWorkspace();
  letra(m, "a");
  m.esperar(1000); // no app, o tempo passa: o resultado, a gravação e a animação da letra terminam
  m.M.leaveProject();
  m.M.enterProject();
  m.M.renderWorkspace();
  m.esquecer();
  reler(m);
}
export const sobras = (m) => ({ ouvintes: [m.naPagina, m.naJanela].flatMap((o) => Object.values(o)).flat().length, relogios: m.relogios() });

// Uma letra no meio do documento, como o navegador faz: o texto muda, e o campo avisa o Markdown e o efeito de digitação
function porLetra(m, l) {
  const { ta } = m, a = ta.selectionStart;
  ta.value = ta.value.slice(0, a) + l + ta.value.slice(a);
  ta.setSelectionRange(a + 1, a + 1);
}
const avisar = (m) => { m.M.onEditorInput(m.ta); m.ctx.syncTypingRiseMirror(m.ta, false); };
const letra = (m, l) => { porLetra(m, l); avisar(m); };
const resultado = (m) => m.el("md-studio-preview").innerHTML;

export const acoes = [
  {
    id: "abrir-markdown", nome: "Abrir a aba do Markdown", grupo: "abrir", volume: "palavras", tipo: "abrir", contar: ["html", "resultados"],
    antes: (m) => m.esquecer(),
    fazer: (m) => m.M.renderWorkspace(),
    voltar: acertar,
    conferir: (m) => assert.match(resultado(m), /katex[\s\S]*<table>/)
  },
  {
    id: "digitar", nome: "Digitar uma letra", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["html", "trechos", "resultados", "gravacoes"],
    antes: (m) => porLetra(m, "q"),
    fazer: avisar,
    voltar: acertar,
    conferir(m) { assert.equal(m.M.getActiveDoc().content.length, m.original.length + 1); assert.equal(m.ta._typingRiseState.prevVal, m.ta.value); }
  },
  {
    id: "refazer-resultado", nome: "Atualizar o resultado ao lado", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["html"],
    antes: (m) => m.esquecer(),
    fazer: (m) => m.M.renderPreview(),
    conferir: (m) => assert.match(resultado(m), /katex[\s\S]*<table>/)
  },
  {
    id: "gravar-texto", nome: "Gravar o que foi escrito", grupo: "salvar", volume: "palavras", tipo: "salvar", contar: ["gravacoes", "letras"],
    fazer: (m) => m.M.saveNow(),
    conferir: (m) => assert.equal(m.guardado().docs[0].content, m.original)
  },
  {
    id: "cem-letras", nome: "Digitar 100 letras seguidas", grupo: "salvar", volume: "palavras",
    // Uma letra a cada 50 ms, e a pausa no fim: quantas vezes isso grava e refaz o resultado?
    valor(m) {
      const { gravacoes, resultados } = m.contas;
      for (let i = 0; i < 100; i++) { letra(m, "q"); m.esperar(50); }
      m.esperar(1000);
      const r = { gravacoes: m.contas.gravacoes - gravacoes, resultados: m.contas.resultados - resultados };
      acertar(m);
      return r;
    }
  },
  {
    id: "localizar", nome: "Localizar uma palavra", grupo: "acoes", volume: "palavras", tipo: "clique",
    antes(m) { m.M.findOpen = true; m.M.findQuery = "circuito"; },
    fazer: (m) => m.M.updateFindMatches(),
    voltar: acertar,
    conferir: (m) => assert.equal(m.M.findMatches.length, m.original.split("circuito").length - 1)
  },
  {
    id: "substituir-tudo", nome: "Substituir todas as ocorrências", grupo: "acoes", volume: "palavras", tipo: "clique", contar: ["trechos", "resultados", "gravacoes"],
    antes(m) { Object.assign(m.M, { findOpen: true, findQuery: "circuito", replaceQuery: "sistema" }); },
    fazer: (m) => m.M.replaceAllMatches(),
    voltar: acertar,
    conferir(m) { assert.ok(!m.ta.value.includes("circuito")); assert.match(m.M.getActiveDoc().content, /sistema/); }
  },
  {
    id: "abrir-projeto", nome: "Ler os documentos guardados", grupo: "carregar", volume: "documentos", tipo: "abrir",
    fazer: (m) => m.M.enterProject(),
    voltar: reler,
    conferir: (m) => assert.equal(m.M.state.docs.length, m.n)
  },
  {
    id: "trocar-documento", nome: "Trocar de documento", grupo: "acoes", volume: "documentos", tipo: "clique", contar: ["gravacoes", "letras", "resultados"],
    antes: (m) => m.esquecer(),
    fazer: (m) => m.M.selectDoc("d2"),
    voltar: reler,
    conferir(m) { assert.equal(m.M.getActiveDoc().id, "d2"); assert.equal(m.ta.value, m.M.getActiveDoc().content); }
  },
  {
    id: "gravar-documentos", nome: "Gravar com muitos documentos", grupo: "salvar", volume: "documentos", tipo: "salvar", contar: ["letras"],
    fazer: (m) => m.M.saveNow(),
    conferir: (m) => assert.equal(m.guardado().docs.length, m.n)
  },
  {
    id: "abrir-arquivos", nome: "Abrir a janela de arquivos", grupo: "abrir", volume: "documentos", tipo: "clique", contar: ["html"],
    fazer: (m) => m.M.toggleFilesWin(true),
    voltar: (m) => m.M.toggleFilesWin(false),
    conferir: (m) => assert.equal(m.el("md-studio-ex-grid").innerHTML.split('data-kind="doc"').length - 1, m.n)
  },
  {
    id: "criar-documento", nome: "Criar um documento", grupo: "acoes", volume: "documentos", tipo: "clique", contar: ["gravacoes", "letras"],
    fazer: (m) => m.M.createNewDoc(),
    voltar: reler,
    conferir: (m) => assert.equal(m.M.state.docs.length, m.n + 1)
  },
  {
    id: "tamanho-documentos", nome: "Tamanho dos documentos gravados", grupo: "tamanho", volume: "documentos",
    valor: (m) => ({ bytes: Buffer.byteLength(m.salvo) })
  }
];
