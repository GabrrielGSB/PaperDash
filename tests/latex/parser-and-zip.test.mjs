import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Latex = require("../../js/modulos/latex/latex-studio.js");

test("parseLatexProject expande \\input, numera seções e resolve \\cite e \\ref", () => {
  const project = {
    id: "proj_test",
    name: "Teste",
    entrypoint: "main.tex",
    files: [
      {
        id: "f_main",
        path: "main.tex",
        kind: "tex",
        content: [
          "\\documentclass{article}",
          "\\title{Meu Artigo}",
          "\\author{Ana Silva}",
          "\\begin{document}",
          "\\maketitle",
          "\\input{capitulos/intro}",
          "\\section{Conclusao}\\label{sec:conc}",
          "Veja a Secao~\\ref{sec:intro} e \\cite{silva2024}.",
          "\\bibliography{refs}",
          "\\end{document}"
        ].join("\n")
      },
      {
        id: "f_intro",
        path: "capitulos/intro.tex",
        kind: "tex",
        content: [
          "\\section{Introducao}\\label{sec:intro}",
          "Texto com \\subsection{Contexto} e citacao ausente \\cite{naoexiste}."
        ].join("\n")
      },
      {
        id: "f_bib",
        path: "refs.bib",
        kind: "bib",
        content: `@article{silva2024,\n  author = {Ana Silva},\n  title = {Exemplo de Artigo},\n  journal = {Revista},\n  year = {2024}\n}`
      }
    ]
  };

  const res = Latex.parseLatexProject(project);
  assert.ok(res.toc.length >= 3, "deve listar seções incluídas e principais");
  assert.equal(res.toc[0].num, "1");
  assert.equal(res.toc[0].filePath, "capitulos/intro.tex");
  assert.equal(res.toc[1].num, "1.1");
  assert.equal(res.toc[2].num, "2");
  assert.ok(res.bibMap.silva2024, "deve carregar entrada do .bib");
  assert.ok(res.labels["sec:intro"], "deve registrar label incluído");
  assert.ok(res.labels["sec:conc"], "deve registrar label principal");
  assert.ok(
    res.diagnostics.some(d => d.message.includes("naoexiste")),
    "deve reportar citação indefinida"
  );
  assert.ok(res.html.includes("Meu Artigo"));
});

test("texto em volta de um título na mesma linha não se perde", () => {
  const content = [
    "\\begin{document}",
    "\\section{A}\\label{sec:a} Depois da seção.",
    "\\paragraph{Nota} Texto do parágrafo.",
    "Antes \\subsection{Meio} e fim.",
    "Use \\verb|\\section{X}| no código e \\textbf{\\section{Z}}.",
    "\\begin{verbatim}",
    "abc \\section{Y} def",
    "\\end{verbatim}",
    "\\end{document}"
  ].join("\n");
  const res = Latex.parseLatexProject({ entrypoint: "main.tex", files: [{ path: "main.tex", kind: "tex", content }] });
  assert.deepEqual(res.toc.map(t => [t.num, t.title, t.line]), [["1", "A", 2], ["•", "Nota", 3], ["1.1", "Meio", 4]]);
  assert.equal(res.labels["sec:a"], "1");
  for (const text of ["Depois da seção.", "Texto do parágrafo.", "Antes ", "e fim."]) assert.ok(res.html.includes(text), text);
  assert.ok(res.html.includes("abc \\section{Y} def"), "código fica como foi escrito");
  assert.ok(!res.html.includes("\\label"));
});

test("parseLatexProject detecta \\input ausente sem quebrar", () => {
  const project = {
    id: "proj_missing",
    name: "Missing",
    entrypoint: "main.tex",
    files: [
      { id: "f1", path: "main.tex", kind: "tex", content: "\\begin{document}\n\\input{nao_existe.tex}\n\\end{document}" }
    ]
  };
  const res = Latex.parseLatexProject(project);
  assert.ok(res.diagnostics.some(d => d.message.includes("nao_existe")));
});

test("buildZipBytes gera arquivo PKZIP válido preservando caminhos", () => {
  const bytes = Latex.buildZipBytes([
    { path: "main.tex", content: "\\section{Oi}\n", kind: "tex" },
    { path: "capitulos/cap1.tex", content: "Conteudo\n", kind: "tex" }
  ]);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  const ascii = new TextDecoder("latin1").decode(bytes);
  assert.ok(ascii.includes("main.tex"));
  assert.ok(ascii.includes("capitulos/cap1.tex"));
  // End of central directory signature PK\x05\x06
  assert.ok(ascii.includes("PK\x05\x06"));
});
