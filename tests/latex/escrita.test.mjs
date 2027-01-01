// O campo de escrita: digitar letra por letra, atalhos, recuo, sugestões, localizar e substituir, e ir até a linha.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLatex, arq, plain } from "./mesa.mjs";

const novo = (text = "", a, b) => { const app = abrirLatex(); app.escrever(text, a, b); return app; };

test("digitar com o fechamento automático não deixa nada sobrando", () => {
  for (const text of ["$x$ a", "\\textbf{a} b", "[a] b", "\\frac{a}{b}", "\\$5 e \\{x\\}", "$a$ e $b$", "x_{i_{j}}"]) assert.equal(novo().digitar(text), text);
  assert.equal(novo().digitar("{"), "{}", "e abre o par");
});

test("Enter depois de \\begin fecha o ambiente uma vez só", () => {
  const app = novo("\\begin{itemize}");
  app.tecla("Enter");
  app.digitar("a");
  assert.equal(app.ta.value, "\\begin{itemize}\n  a\n\\end{itemize}");
  const longo = `\\begin{align*}\n${"  x &= y \\\\\n".repeat(20)}\\end{align*}`, outro = novo(longo, 14);
  outro.tecla("Enter");
  assert.equal(outro.ta.value.match(/\\end/g).length, 1, "o que já está fechado não ganha outro \\end");
});

test("atalhos: negrito, itálico e fórmula envolvem a seleção", () => {
  for (const [key, want] of [["b", "um \\textbf{dois}"], ["i", "um \\textit{dois}"], ["m", "um $dois$"]]) {
    const { ta, tecla, L } = novo("um dois", 3, 7);
    assert.equal(tecla(key, { ctrlKey: true }), true);
    assert.deepEqual([ta.value, ta.value.slice(ta.selectionStart, ta.selectionEnd), L.getActiveFile().content], [want, "dois", want]);
  }
});

test("Tab recua e Shift+Tab volta, sem tirar o cursor nem a seleção do lugar", () => {
  const { ta, tecla } = novo("abc def\nghi", 3);
  tecla("Tab");
  assert.deepEqual([ta.value, ta.selectionStart, ta.selectionEnd], ["  abc def\nghi", 5, 5]);
  tecla("Tab", { shiftKey: true });
  assert.deepEqual([ta.value, ta.selectionStart], ["abc def\nghi", 3]);
  const varias = novo("a\nb\nc", 0, 3);
  varias.tecla("Tab");
  assert.deepEqual([varias.ta.value, varias.ta.value.slice(varias.ta.selectionStart, varias.ta.selectionEnd)], ["  a\n  b\nc", "a\n  b"]);
});

test("sugestões: comandos, citações, referências e imagens", () => {
  const { L, ta, escrever } = abrirLatex({ files: [arq("m", "main.tex"), arq("i", "fig/foto.png", "data:image/png;base64,A")] });
  const sugere = (text) => { escrever(text); L.updateAutocomplete(ta); return plain(L._acItems); };
  L.state.lastParse = { bibMap: { silva: 1, souza: 1, lima: 1 }, labels: { "sec:a": "1", "eq:b": "2" } };
  assert.deepEqual(sugere("\\subse"), ["\\subsection{}"]);
  for (const text of ["\\cite{s", "\\cite{lima,s", "\\citep[p. 2]{s", "\\cite{lima, s"]) assert.deepEqual(sugere(text), ["silva", "souza"], text);
  assert.deepEqual(sugere("\\eqref{eq"), ["eq:b"]);
  assert.deepEqual(sugere("\\includegraphics[width=1cm]{fo"), ["fig/foto.png"]);
  assert.deepEqual(sugere("texto comum"), []);
});

test("aceitar a sugestão troca só o que foi digitado e põe o cursor nas chaves", () => {
  const { L, ta, tecla } = novo("antes \\subse");
  L.updateAutocomplete(ta);
  tecla("Enter");
  assert.deepEqual([ta.value, ta.selectionStart], ["antes \\subsection{}", 18]);
  const cite = novo("\\cite{lima,s}", 12);
  cite.L.state.lastParse = { bibMap: { silva: 1, souza: 1 }, labels: {} };
  cite.L.updateAutocomplete(cite.ta);
  cite.tecla("ArrowDown");
  cite.tecla("Tab");
  assert.equal(cite.ta.value, "\\cite{lima,souza}");
});

test("sugestão aberta não age depois de o cursor ou o arquivo mudar", () => {
  const app = novo("linha\n\\sec");
  app.L.updateAutocomplete(app.ta);
  app.ta.setSelectionRange(2, 2);
  app.tecla("Enter");
  assert.equal(app.ta.value, "li\nnha\n\\sec");
  const dois = abrirLatex({ files: [arq("m", "main.tex"), arq("b", "b.tex", "B")] });
  dois.escrever("\\sec");
  dois.L.updateAutocomplete(dois.ta);
  dois.L.openFileTab("b");
  dois.ta.setSelectionRange(1, 1);
  dois.tecla("Enter");
  assert.equal(dois.ta.value, "B\n");
});

const buscar = (text, findQuery, replaceQuery = "", extra) => { const app = novo(text); Object.assign(app.L.state, { findOpen: true, findQuery, replaceQuery, ...extra }); app.L.updateFindMatches(); return app; };

test("localizar anda para os dois lados e dá a volta", () => {
  const { L, ta, el } = buscar("ab ab ab", "ab"), onde = () => [ta.selectionStart, el("latex-studio-find-count").textContent];
  L.stepFind(1);
  assert.deepEqual(onde(), [3, "2/3"]);
  L.stepFind(-1);
  L.stepFind(-1);
  assert.deepEqual(onde(), [6, "3/3"]);
});

test("substituir uma por vez segue adiante, mesmo se o texto novo contém o procurado", () => {
  const { L, ta } = buscar("a a a", "a", "aa");
  L.replaceMatch();
  L.replaceMatch();
  assert.equal(ta.value, "aa aa a");
  assert.equal(L.getActiveFile().content, ta.value);
});

test("substituir tudo põe o texto como foi escrito; na expressão regular, $1 vale", () => {
  const comum = buscar("X e X.", "X", "$$x$$ $& \\alpha");
  comum.L.replaceMatch(true);
  assert.equal(comum.ta.value, "$$x$$ $& \\alpha e $$x$$ $& \\alpha.");
  const ponto = buscar("a.b acb", "a.b", "z");
  ponto.L.replaceMatch(true);
  assert.equal(ponto.ta.value, "z acb");
  const regex = buscar("\\bf{a} \\bf{b}", "\\\\bf\\{(\\w)\\}", "\\textbf{$1}", { findRegex: true });
  regex.L.replaceMatch(true);
  assert.equal(regex.ta.value, "\\textbf{a} \\textbf{b}");
  const quebrada = buscar("a(b", "(", "", { findRegex: true });
  quebrada.L.replaceMatch(true);
  assert.equal(quebrada.ta.value, "a(b");
});

test("diferenciar maiúsculas vale para localizar, substituir e trocar tudo, e começa desligado", () => {
  assert.equal(abrirLatex().L.state.findCase, false);
  for (const findRegex of [false, true]) {
    const quantos = (findCase) => buscar("R r R r", "R", "", { findRegex, findCase }).L.state.findMatches.length;
    assert.deepEqual([quantos(false), quantos(true)], [4, 2]);
    const um = buscar("r R r R", "R", "Q", { findRegex, findCase: true });
    um.L.replaceMatch();
    um.L.replaceMatch();
    assert.equal(um.ta.value, "r Q r Q");
    const tudo = buscar("$R$ e $r$", "r", "x", { findRegex, findCase: true });
    tudo.L.replaceMatch(true);
    assert.equal(tudo.ta.value, "$R$ e $x$");
    const sem = buscar("$R$ e $r$", "r", "x", { findRegex });
    sem.L.replaceMatch(true);
    assert.equal(sem.ta.value, "$x$ e $x$", "desligado, continua como sempre foi");
  }
});

test("trocar de arquivo refaz a busca: substituir não estraga o arquivo novo", () => {
  const app = abrirLatex({ files: [arq("m", "main.tex", "aa foo"), arq("c", "c.tex", "CAPITULO"), arq("d", "d.tex", "foo!")] });
  Object.assign(app.L.state, { findOpen: true, findQuery: "foo", replaceQuery: "bar" });
  app.L.updateFindMatches();
  app.L.openFileTab("c");
  app.L.replaceMatch();
  assert.equal(app.ta.value, "CAPITULO");
  app.L.openFileTab("d");
  app.L.replaceMatch();
  assert.equal(app.ta.value, "bar!");
});

test("a folha acompanha a escrita, e o sumário e os avisos levam à linha certa", async () => {
  for (const engine of ["instant", "pdf"]) {
    const app = abrirLatex({ files: [arq("m", "main.tex"), arq("c", "cap.tex", "um\ndois\n\\section{Fim}\\label{sec:fim}")] });
    app.L.state.engine = engine;
    app.escrever("\\input{cap}\n\\cite{x}");
    app.L.onEditorInput(app.ta);
    await app.esperar(300);
    assert.equal(app.L.state.lastParse.labels["sec:fim"], "1", engine);
    app.L.jumpToToc(0);
    assert.equal(app.L.getActiveFile().path, "cap.tex");
    assert.equal(app.ta.value.slice(app.ta.selectionStart, app.ta.selectionEnd), "\\section{Fim}\\label{sec:fim}");
    if (engine === "instant") {
      app.L.jumpToDiag(0);
      assert.equal(app.ta.value.slice(app.ta.selectionStart, app.ta.selectionEnd), "\\cite{x}");
      assert.match(app.el("latex-studio-log-summary").innerHTML, /1 aviso/);
    }
  }
});

test("as cores do editor mostram exatamente o texto digitado", () => {
  const { ctx } = abrirLatex(), text = "\\textbf{a} [x=\\textwidth] $a<b$ & 50\\% % nota\n\\begin{x} <b>";
  for (const kind of ["tex", "bib"]) {
    const visivel = ctx.LatexParser.highlightLatex(text, kind).replace(/<[^>]+>/g, "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    assert.equal(visivel, `${text}\n`, kind);
  }
});
