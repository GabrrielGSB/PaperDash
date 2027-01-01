// Escrever no Markdown Studio: letra por letra, atalhos, botões, recuo, localizar e substituir, e o que fica guardado.
//   node tests/markdown/escrita.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMarkdown } from "./mesa.mjs";

const mesa = abrirMarkdown();
const { M, ta, el, escrever, tecla, digitar } = mesa;
const selecionado = () => ta.value.slice(ta.selectionStart, ta.selectionEnd);

/* ---------- digitar ---------- */

test("o que se digita inteiro sai como foi digitado, sem símbolo a mais", () => {
  const textos = [
    "# Título\n\nUm **negrito**, um *itálico* e um `código`.", "- [ ] fazer\n- [x] feito", "* um\n* dois", "1. um\n2. dois", "snake_case e __init__", "f(x) = a[i] + {b}", "[link](https://exemplo.com)", "![foto](a.png)",
    "```js\nconst a = [1, 2];\n```", "$x_1^2$ e $$\\frac{a}{b}$$", "| a | b |\n| - | - |", "***", "a_b_c", "(a (b) c)", "~~riscado~~", "**a** **b**", "> citação"
  ];
  for (const texto of textos) { escrever(""); assert.equal(digitar(texto), texto); }
});

test("asterisco e sublinhado soltos entre espaços, como em uma conta, não ganham par", () => {
  for (const texto of ["2 * 3 = 6", "* 2 * 3", "x _ y", "(* a)"]) { escrever(""); assert.equal(digitar(texto), texto); }
});

test("parênteses e afins se fecham sozinhos, com o cursor dentro", () => {
  for (const [abre, fecha] of ["()", "[]", "{}"]) {
    escrever("a ");
    digitar(abre);
    assert.deepEqual([ta.value, ta.selectionStart], [`a ${abre}${fecha}`, 3]);
    digitar(`x${fecha}y`);
    assert.equal(ta.value, `a ${abre}x${fecha}y`);
  }
});

test("digitar no meio do texto não mexe no que vem depois", () => {
  escrever("início fim", 7);
  assert.equal(digitar("(meio) "), "início (meio) fim");
  escrever("abc", 1);
  tecla("Backspace");
  assert.equal(ta.value, "bc");
});

/* ---------- atalhos e botões ---------- */

test("Ctrl+B, Ctrl+I e Ctrl+K envolvem a seleção; sem ela, põem um exemplo selecionado", () => {
  for (const [key, com, sem] of [["b", "um **dois** três", "texto em negrito"], ["i", "um *dois* três", "texto em itálico"], ["K", "um [dois](https://) três", "https://"]]) {
    escrever("um dois três", 3, 7);
    assert.equal(tecla(key, { ctrlKey: true }), true);
    assert.equal(ta.value, com);
    escrever("");
    tecla(key, { metaKey: true, ctrlKey: true });
    assert.equal(selecionado(), sem, key);
  }
});

test("os botões de linha põem o prefixo em todas as linhas da seleção e o tiram de novo", () => {
  for (const prefixo of ["# ", "## ", "> ", "- ", "1. ", "- [ ] "]) {
    escrever("um\ndois\ntrês", 1, 5);
    M.prefixCurrentLines(prefixo);
    assert.equal(ta.value, `${prefixo}um\n${prefixo}dois\ntrês`);
    M.prefixCurrentLines(prefixo);
    assert.equal(ta.value, "um\ndois\ntrês", prefixo);
  }
  escrever("# título", 4);
  M.prefixCurrentLines("### ");
  assert.equal(ta.value, "### título", "um título troca de nível, sem acumular #");
});

test("os botões funcionam com o cursor em qualquer lugar, inclusive em linhas vazias", () => {
  const acoes = { prefixo: () => M.prefixCurrentLines("- "), recuar: () => M.handleTabIndent(ta, false), voltar: () => M.handleTabIndent(ta, true), negrito: () => M.wrapSelection("**", "**"), link: () => M.insertLink(), tabela: () => M.insertTable(), código: () => M.insertCodeBlock(), fórmula: () => M.insertMathBlock(), diagrama: () => M.insertMermaidBlock() };
  for (const texto of ["", "\n", "\n\nabc\n", "abc", "a\n\nb"]) for (const [nome, acao] of Object.entries(acoes)) for (let a = 0; a <= texto.length; a++) for (let b = a; b <= texto.length; b++) {
    escrever(texto, a, b);
    acao();
    assert.ok(ta.selectionStart >= 0 && ta.selectionStart <= ta.selectionEnd, `${nome} em ${JSON.stringify(texto)} [${a}, ${b}]`);
    assert.equal(M.getActiveDoc().content, ta.value, `${nome}: o documento acompanha o campo`);
  }
});

test("o que os botões inserem vira o que prometem no resultado", () => {
  for (const [acao, espera] of [["insertTable", /<table>[\s\S]*Valor F/], ["insertCodeBlock", /<pre><code class="language-javascript">/], ["insertMathBlock", /katex-display/], ["insertMermaidBlock", /<code class="language-mermaid">/]]) {
    escrever("antes\n");
    M[acao]();
    assert.match(mesa.html(ta.value), espera, acao);
    assert.match(mesa.html(ta.value), /<p>antes/);
  }
});

test("Tab recua, Shift+Tab desfaz, e a seleção continua sobre o mesmo texto", () => {
  escrever("um\ndois\ntrês", 1, 6);
  const antes = selecionado();
  tecla("Tab");
  assert.equal(ta.value, "  um\n  dois\ntrês");
  assert.equal(selecionado(), antes.replace("\n", "\n  "));
  tecla("Tab", { shiftKey: true });
  assert.deepEqual([ta.value, selecionado()], ["um\ndois\ntrês", antes]);
  escrever("ab", 1);
  tecla("Tab");
  assert.deepEqual([ta.value, ta.selectionStart], ["a  b", 3]);
  escrever("\tx\n y\nz", 0, 6);
  tecla("Tab", { shiftKey: true });
  assert.equal(ta.value, "x\ny\nz");
});

/* ---------- localizar e substituir ---------- */

const procurar = (texto, busca, troca = "") => { escrever(texto, 0); Object.assign(M, { findQuery: busca, replaceQuery: troca, findIndex: -1 }); M.updateFindMatches(); };
const contador = () => el("md-studio-find-count").textContent;

test("localizar passa por todas, na ordem, e dá a volta nos dois sentidos", () => {
  procurar("Um a um: UM.", "um");
  const lugares = (dir, n) => Array.from({ length: n }, () => { M.stepFind(dir); return ta.selectionStart; });
  assert.deepEqual(lugares(1, 4), [0, 5, 9, 0]);
  assert.equal(contador(), "1/3");
  assert.deepEqual(lugares(-1, 3), [9, 5, 0]);
  assert.equal(selecionado().toLowerCase(), "um");
  procurar("abc", "z");
  M.stepFind(1);
  assert.equal(contador(), "0/0");
});

test("substituir uma por vez ou todas dá o mesmo resultado, com qualquer texto", () => {
  for (const [texto, busca, troca] of [["a b a", "a", "c"], ["a a a", "a", "aa"], ["x.x", ".", "$&"], ["1 1", "1", "$$"], ["(a) (a)", "(a)", ""], ["aaaa", "aa", "b"], ["A a", "a", "\\n"]]) {
    procurar(texto, busca, troca);
    M.replaceAllMatches();
    const todas = ta.value, vezes = texto.toLowerCase().split(busca.toLowerCase()).length - 1;
    assert.equal(todas, texto.toLowerCase().split(busca.toLowerCase()).join(troca), `${texto}: ${busca} por ${troca}`);
    procurar(texto, busca, troca);
    for (let i = 0; i < vezes; i++) M.replaceCurrentMatch();
    assert.equal(ta.value, todas, `uma por vez, ${texto}: ${busca} por ${troca}`);
    assert.equal(M.getActiveDoc().content, todas);
  }
});

/* ---------- guardar e informar ---------- */

test("o que se digita é gravado sozinho pouco depois, uma vez só", () => {
  escrever("");
  mesa.esperar(1000);
  let gravou = 0;
  const { setItem } = mesa.ctx.localStorage;
  mesa.ctx.localStorage.setItem = (k, v) => { gravou++; setItem(k, v); };
  digitar("abc");
  assert.equal(gravou, 0);
  mesa.esperar(500);
  assert.equal(gravou, 1);
  mesa.esperar(5000);
  assert.equal(gravou, 1);
  mesa.ctx.localStorage.setItem = setItem;
  assert.equal(mesa.guardado().docs[0].content, "abc");
  assert.equal(el("md-studio-save-status").textContent, "Salvo");
});

test("Ctrl+S grava na hora", () => {
  escrever("na hora");
  assert.equal(tecla("s", { ctrlKey: true }), true);
  assert.equal(mesa.guardado().docs[0].content, "na hora");
});

test("a barra de baixo conta linhas, palavras e a posição do cursor, e os números acompanham as linhas", () => {
  escrever("um dois\ntrês", 10);
  M.updateCursorStats(ta);
  assert.match(el("md-studio-stats").textContent, /^Ln 2, Col 3 · 2 linhas · 3 palavras · 12 caracteres/);
  escrever("");
  M.updateCursorStats(ta);
  assert.match(el("md-studio-stats").textContent, /^Ln 1, Col 1 · 1 linhas · 0 palavras · 0 caracteres/);
  M.renderGutter("a\nb\n");
  assert.equal(el("md-studio-gutter").innerHTML.match(/<div/g).length, 3);
});
