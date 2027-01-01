// Medição de desempenho do C/C++ Studio. Não é um teste: roda com  node ferramentas/desempenho.mjs cpp-studio
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

export const ficha = {
  modulo: "cpp-studio", nome: "C/C++ Studio",
  // As letras coloridas do editor são do efeito de digitação
  pastas: ["js/modulos/cpp-studio", "js/componentes/typing-rise.js"],
  vendor: ["marked", "katex"],
  volumes: {
    linhas: { unidade: "linhas de código", pequeno: 60, medio: 300, grande: 2000, extremo: 38400 },
    celulas: { unidade: "células no notebook", pequeno: 6, medio: 25, grande: 150, extremo: 3200 },
    saida: { unidade: "linhas na saída do programa", pequeno: 50, medio: 500, grande: 5000, extremo: 64000 }
  },
  contagens: { gravacoes: "gravações", telas: "telas montadas", trechos: "trechos recoloridos", texto: "letras postas na saída" },
  tamanhos: { bytes: "bytes", html: "letras de HTML" },
  trocados: ["a página", "IndexedDB", "fetch", "WebSocket", "os relógios", "DOMPurify.sanitize"],
  naoMede: ["o desenho na tela", "a leitura do HTML pelo navegador", "a compilação e a execução do programa", "a conversa com o servidor local", "a espera do banco", "as animações", "o custo das regras de estilo"],
  naoSeAplica: {}
};

/* ---- o código, as células e a saída: sempre os mesmos para a mesma quantidade ---- */
function codigo(linhas) {
  const partes = ["#include <iostream>", "#include <vector>", "using namespace std;", ""];
  for (let f = 0; partes.length < linhas - 4; f++) partes.push(`// Soma os valores do sensor ${f}`, `int soma${f}(const vector<int>& v, int limite) {`, "  int total = 0;", "  for (size_t i = 0; i < v.size(); i++) {", `    if (v[i] > limite * ${f + 2}) total += v[i] * 3; /* ajuste */`, `    else cout << "valor " << v[i] << '\\n';`, "  }", "  return total;", "}", "");
  return [...partes.slice(0, linhas - 4), "int main() {", "  vector<int> v = {1, 2, 3};", "  return soma0(v, 1);", "}"].join("\n");
}
const celulas = (n) => Array.from({ length: n }, (_, i) => (i % 3 === 0
  ? { id: `m${i}`, type: "markdown", editing: false, content: `## Parte ${i}\n\nA conta é $O(n \\log n)$ no caso **médio**, com $x_{${i}}$.\n\n- primeiro\n- segundo` }
  : { id: `c${i}`, type: "code", content: codigo(14), lastOutput: { ok: true, stdout: `resultado ${i}\n`.repeat(6), stderr: "", compileMs: 300, runMs: 4 } }));
const saida = (n) => Array.from({ length: n }, (_, i) => `passo ${i}: o valor calculado foi ${i * 37 % 1000}`).join("\n") + "\n";

/* ---- uma página mínima: o bastante para as letras coloridas de verdade ---- */
class Texto { constructor(data) { this.tipo = "#texto"; this.data = data; this.parentNode = null; } }
class No {
  constructor(tipo = "div") { this.tipo = tipo; this.filhos = []; this.parentNode = null; this.style = { setProperty() {} }; this.nomes = ""; this.html = ""; this.scrollTop = this.scrollLeft = 0; this.scrollHeight = this.clientHeight = 400; }
  get tagName() { return this.tipo.toUpperCase(); } get dataset() { return (this.dados ||= {}); } set dataset(v) { this.dados = v; } get attrs() { return (this.atributos ||= {}); } get ouve() { return (this.ouvintes ||= {}); }
  get classList() { const s = this; return { contains: (n) => s.nomes.split(" ").includes(n), add() {}, remove() {}, toggle() {} }; }
  set className(v) { this.nomes = v; } get className() { return this.nomes; }
  solto(n) { return n.tipo === "#trecho" ? n.filhos.splice(0) : [n]; }
  por(nos, em) { for (const n of nos) { n.parentNode?.tirar(n); n.parentNode = this; } this.filhos.splice(em < 0 ? this.filhos.length : em, 0, ...nos); }
  tirar(n) { const i = this.filhos.indexOf(n); if (i >= 0) this.filhos.splice(i, 1); n.parentNode = null; }
  appendChild(n) { this.por(this.solto(n), this.filhos.length); return n; }
  insertBefore(n, ref) { const nos = this.solto(n); this.por(nos, this.filhos.indexOf(ref)); return n; }
  removeChild(n) { this.tirar(n); return n; }
  replaceChildren(...nos) { for (const n of this.filhos) n.parentNode = null; this.filhos = []; for (const n of nos) this.appendChild(n); }
  set textContent(t) { this.filhos = []; this.texto = t; } get textContent() { return this.texto ?? ""; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); } removeEventListener() {} querySelector() { return null; } querySelectorAll() { return []; }
  getBoundingClientRect() { return { width: 0, height: 0 }; } // sem tamanho, as letras apagadas não deixam rastro animado
  get isConnected() { return true; } remove() { this.parentNode?.tirar(this); } focus() {}
}

export async function preparar(volume, n) {
  const contas = { gravacoes: 0, html: 0, telas: 0, trechos: 0, texto: 0 }, paper = { paper_id: "p1", meta: { title: "Projeto" }, sections: [], glossary: [] };
  const guardado = { mode: volume === "celulas" ? "notebook" : "editor", code: codigo(volume === "linhas" ? n : 60), breakpoints: [7, 12, 20], watches: ["total", "v.size()"], cells: celulas(volume === "celulas" ? n : 3) };
  const app = openApp({ stores: { papers: [paper], user_states: [{ paper_id: "p1", cpp_studio: guardado }] } }), { ctx, DB, APP } = app, real = DB._tx, relogios = new Map(), campos = [], partes = new Map();
  DB._tx = function (tabela, modo, ...resto) { if (modo === "readwrite") contas.gravacoes++; return real.call(this, tabela, modo, ...resto); };
  let proximo = 0;
  // Nada acontece sozinho: a gravação e o fim da animação só rodam quando a medição pede
  Object.assign(ctx, { setTimeout: (f) => (relogios.set(++proximo, f), proximo), clearTimeout: (id) => relogios.delete(id), getComputedStyle: () => new Proxy({}, { get: (_, k) => (k === "getPropertyValue" ? () => "" : "0px") }), ResizeObserver: class { observe() {} }, DOMPurify: { sanitize: (h) => h } });
  const principal = new No(), ler = (arquivo) => vm.runInContext(readFileSync(new URL(`../../${arquivo}`, import.meta.url), "utf8"), ctx, { filename: arquivo });
  ctx.document = {
    documentElement: new No(), body: new No(), head: new No(), activeElement: null, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    createElement: (t) => new No(t), createTextNode: (t) => new Texto(t), createDocumentFragment: () => new No("#trecho"),
    getElementById(id) { if (id === "main-content") return principal; if (id === "cpp-code-textarea") return campos.find((c) => c.codigo) || null; if (id === "cpp-config-fonte") return null; // a janela de configurações está fechada
      if (!partes.has(id)) partes.set(id, new No()); return partes.get(id); }
  };
  for (const arquivo of ["vendor/marked/marked.min.js", "vendor/katex/katex.min.js", "js/componentes/typing-rise.js", "js/modulos/cpp-studio/cpp-studio.js"]) ler(arquivo);
  const S = ctx.CppStudio, recolorir = ctx.buildMirrorChunkSpan;
  ctx.buildMirrorChunkSpan = (...a) => { contas.trechos++; return recolorir(...a); };
  // Os campos de texto que o navegador criaria ao ler o HTML da tela
  const campo = (value, codigo = false) => { const c = new No("textarea"), caixa = new No(); caixa.appendChild(c); Object.assign(c, { value, codigo, selectionStart: 0, selectionEnd: 0, scrollHeight: value.split("\n").length * 20, clientHeight: codigo ? 460 : 120 }); c.dataset = { typingRise: "1", typingCpp: "1" }; return c; };
  let html = "";
  Object.defineProperty(principal, "innerHTML", { get: () => html, set(v) {
    html = String(v); contas.html += html.length; contas.telas++; partes.clear(); campos.length = 0;
    if (S.state.mode === "editor") campos.push(campo(S.state.code, true)); else for (const c of S.state.cells) if (c.type === "code") campos.push(campo(c.content));
  } });
  principal.querySelectorAll = (q) => (q === "[data-typing-rise='1']" ? [...campos] : []);
  // O que entra na saída do programa, aos poucos
  const daSaida = ctx.document.getElementById;
  ctx.document.getElementById = (id) => { const no = daSaida(id); if (id === "cpp-stdout-box" && !no.contada) { no.contada = true; let t = ""; Object.defineProperty(no, "textContent", { get: () => t, set(v) { t = v; contas.texto += v.length; } }); } return no; };
  const caso = { resposta: {} };
  ctx.fetch = async () => ({ json: async () => caso.resposta });
  APP.activeTab = "cpp";
  await ctx.loadPaperById("p1");
  S.health.status = "online";
  const m = { ...app, S, contas, campos, principal, relogios, caso, volume, n, guardado: JSON.stringify(guardado), contando: false, longa: volume === "saida" ? saida(n) : "", tela: (id) => ctx.document.getElementById(id) };
  for (let i = 0; i < Math.min(40, 4000 / n); i++) S.renderWorkspace(true); // o JavaScript só acelera a montagem depois de umas dezenas de vezes
  return m;
}
export const contas = (m) => ({ ...m.contas });
export const sobras = (m) => ({ relogios: m.relogios.size });

const ta = (m) => m.campos.find((c) => c.codigo);
function acertar(m) {
  const { S } = m;
  m.relogios.clear();
  m.APP.currentUserState.cpp_studio = JSON.parse(m.guardado);
  Object.assign(S, { _loadedContextKey: null, _saveTimer: null, _debugDrawerOpen: false, _runningRun: false, output: { stdout: "", stderr: "", compileMs: null, runMs: null, exitCode: null, errorLines: [] } });
  Object.assign(S.debug, { active: false, connecting: false, paused: false, pausedLine: null, ws: null, variables: [], stack: [], watchValues: {} });
  S.renderWorkspace(true);
}
// Uma tecla no meio do código, como o navegador faz: o campo avisa o efeito de digitação e o Studio
function tecla(m, letra) {
  const c = ta(m), a = m.meio;
  c.value = c.value.slice(0, a) + letra + c.value.slice(a);
  for (const f of c.ouve.input) f();
  m.S.onCodeInput(c);
}
const noMeio = (m, i) => { if (i < 2) { acertar(m); const v = ta(m).value; m.meio = v.indexOf("total", v.length >> 1); ta(m).scrollTop = ta(m).scrollHeight / 2; } };
const semAnimar = (m) => { const st = ta(m)?._typingRiseState; if (st) { st.activeEnters = []; st._hasEnterNodes = false; } m.relogios.clear(); };

// Abrir e fechar como o app: a aba, umas teclas, a gravação e a volta
export async function ciclo(m) {
  acertar(m);
  noMeio(m, 0);
  tecla(m, "a");
  await m.S.leaveProject();
  m.S.enterProject();
  acertar(m);
}

// Depurando, parado em um ponto
function depurando(m) {
  acertar(m);
  Object.assign(m.S.debug, { active: true, paused: true, pausedLine: 7, ws: { readyState: 1, send() {}, close() {} } });
  m.S._debugDrawerOpen = true;
  m.S.renderWorkspace(true);
}
const VARIAVEIS = Array.from({ length: 20 }, (_, i) => ({ name: `variavel${i}`, type: "std::vector<int>", value: `{${i}, ${i + 1}, ${i + 2}}` })), PILHA = Array.from({ length: 6 }, (_, i) => ({ func: `funcao${i}`, line: i * 10 + 3 }));

export const acoes = [
  {
    id: "abrir-editor", nome: "Abrir o editor", grupo: "abrir", volume: "linhas", tipo: "abrir", contar: ["html", "trechos"],
    antes: acertar,
    fazer: (m) => m.S.renderWorkspace(true),
    conferir(m) { assert.match(m.principal.innerHTML, /main\.cpp/); assert.equal(m.tela("cpp-editor-gutter").innerHTML.split("<button").length - 1, m.n); assert.equal(ta(m)._typingRiseState.prevVal, ta(m).value); }
  },
  {
    id: "digitar", nome: "Digitar uma letra no código", grupo: "acoes", volume: "linhas", tipo: "gesto", contar: ["trechos", "telas"],
    antes(m, i) { noMeio(m, i); semAnimar(m); m.antes = ta(m).value.length; },
    fazer: (m) => tecla(m, "x"),
    conferir(m) { assert.equal(m.S.state.code.length, m.antes + 1); assert.equal(ta(m)._typingRiseState.prevVal, m.S.state.code); },
    fim: acertar
  },
  {
    id: "nova-linha", nome: "Criar uma linha no código", grupo: "acoes", volume: "linhas", tipo: "gesto", contar: ["trechos", "telas"],
    antes(m) { noMeio(m, 0); semAnimar(m); },
    fazer: (m) => tecla(m, "\n"),
    conferir: (m) => assert.equal(m.tela("cpp-editor-gutter").innerHTML.split("<button").length - 1, m.n + 1),
    fim: acertar
  },
  {
    id: "marcar-parada", nome: "Marcar um ponto de parada", grupo: "acoes", volume: "linhas", tipo: "clique", contar: ["telas"],
    antes(m, i) { if (i < 2) acertar(m); m.S.state.breakpoints = [7, 12, 20]; },
    fazer: (m) => m.S.toggleBreakpoint(30),
    conferir(m) { assert.deepEqual([...m.S.state.breakpoints], [7, 12, 20, 30]); assert.equal(m.tela("cpp-editor-gutter").innerHTML.split("has-bp").length - 1, 4); },
    fim: acertar
  },
  {
    id: "passo-do-depurador", nome: "Avançar uma linha no depurador", grupo: "acoes", volume: "linhas", tipo: "clique", contar: ["telas", "html"],
    antes: depurando,
    fazer(m) {
      const { S } = m;
      S.sendDebugAction("step_over");
      for (const msg of [{ type: "paused", line: 8, reason: "end-stepping-range" }, { type: "variables", items: VARIAVEIS }, { type: "stack", frames: PILHA }, { type: "eval", expr: "total", value: "42" }, { type: "eval", expr: "v.size()", value: "3" }]) S.handleDebugMessage(msg);
    },
    conferir(m) { assert.match(m.tela("cpp-vars-panel").innerHTML, /variavel19/); assert.match(m.tela("cpp-watch-panel").innerHTML, /42/); assert.match(m.tela("cpp-editor-highlights").innerHTML, /cpp-line-paused/); },
    fim: acertar
  },
  {
    id: "gravar-codigo", nome: "Gravar o código", grupo: "salvar", volume: "linhas", tipo: "salvar", contar: ["gravacoes"],
    antes(m, i) { if (i < 2) acertar(m); m.S.state.stdin = `vez ${i}`; },
    fazer: (m) => m.S.saveNow(),
    async conferir(m) { const s = (await m.DB.getUserState("p1")).cpp_studio; assert.equal(s.stdin, "vez 0"); assert.equal(s.code.split("\n").length, m.n); },
    fim: acertar
  },
  {
    id: "tamanho-codigo", nome: "Tamanho do código gravado", grupo: "tamanho", volume: "linhas",
    valor: (m) => ({ bytes: Buffer.byteLength(m.guardado) })
  },
  {
    id: "abrir-notebook", nome: "Abrir o notebook", grupo: "abrir", volume: "celulas", tipo: "abrir", contar: ["html", "trechos"],
    antes: acertar,
    fazer: (m) => m.S.renderWorkspace(true),
    conferir(m) { assert.equal(m.principal.innerHTML.split("• Célula ").length - 1, m.n); assert.ok(m.campos.every((c) => c._typingRiseState.prevVal === c.value)); }
  },
  {
    id: "mover-celula", nome: "Mover uma célula", grupo: "acoes", volume: "celulas", tipo: "clique", contar: ["telas", "trechos"],
    antes(m, i) { if (i < 2) acertar(m); },
    fazer: (m, i) => m.S.moveNotebookCell(i % 2 ? 2 : 1, i % 2 ? -1 : 1),
    conferir: (m) => assert.equal(m.S.state.cells[2].id, "c1"),
    fim: acertar
  },
  {
    id: "executar-celula", nome: "Mostrar o resultado de uma célula", grupo: "acoes", volume: "celulas", tipo: "clique", contar: ["telas"],
    antes(m, i) { if (i < 2) acertar(m); m.caso.resposta = { ok: true, stdout: `deu certo ${i}`, compileMs: 1, runMs: 1 }; },
    fazer: (m) => m.S.runNotebookCell(1),
    conferir: (m) => assert.match(m.principal.innerHTML, /deu certo 0/),
    fim: acertar
  },
  {
    id: "linha-de-saida", nome: "Receber uma linha da saída, depurando", grupo: "acoes", volume: "saida", tipo: "gesto", contar: ["texto"],
    antes(m, i) { if (i < 2) { depurando(m); m.S.handleDebugMessage({ type: "stdout", data: m.longa }); } },
    fazer: (m) => m.S.handleDebugMessage({ type: "stdout", data: "mais uma linha\n" }),
    conferir: (m) => assert.ok(m.tela("cpp-stdout-box").textContent.endsWith("mais uma linha\n")),
    fim: acertar
  },
  {
    id: "mostrar-saida", nome: "Mostrar a saída de um programa", grupo: "acoes", volume: "saida", tipo: "abrir", contar: ["telas", "html"],
    antes(m, i) { if (i < 2) acertar(m); m.caso.resposta = { ok: true, stdout: m.longa, exitCode: 0, compileMs: 1, runMs: 1 }; m.S.output.stdout = ""; },
    fazer: (m) => m.S.runCode(),
    conferir: (m) => assert.ok(m.principal.innerHTML.includes(`passo ${m.n - 1}:`)),
    fim: acertar
  },
  {
    id: "erros-do-compilador", nome: "Achar as linhas com erro", grupo: "acoes", volume: "saida", tipo: "clique",
    antes(m) { m.erros ||= Array.from({ length: m.n }, (_, i) => `main.cpp:${i + 1}:9: error: 'x${i}' was not declared in this scope`).join("\n"); },
    fazer(m) { m.achadas = m.S.parseErrorLines(m.erros); },
    conferir: (m) => assert.equal(m.achadas.length, m.n)
  }
];
