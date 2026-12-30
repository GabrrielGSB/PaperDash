import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Latex = require("../../js/modulos/latex/latex-studio.js");

const project = {
  id: "lxproj_a", paper_ref: "paper_1", name: "Tese", entrypoint: "main.tex", activeFileId: "f_cap", openFileIds: ["f_main", "f_cap"],
  emptyFolders: ["figuras"], createdAt: 1, updatedAt: 2,
  files: [
    { id: "f_main", path: "main.tex", kind: "tex", content: "\\input{cap}" },
    { id: "f_cap", path: "cap.tex", kind: "tex", content: "texto" }
  ]
};

test("projectFromBackup lê o backup exportado e troca os identificadores", () => {
  const data = Latex.projectFromBackup(JSON.stringify(project));
  assert.equal(data.name, "Tese");
  assert.equal(data.entrypoint, "main.tex");
  assert.deepEqual(data.files.map(f => [f.path, f.content]), [["main.tex", "\\input{cap}"], ["cap.tex", "texto"]]);
  assert.equal(data.activeFileId, data.files[1].id);
  assert.deepEqual(data.openFileIds, data.files.map(f => f.id));
  assert.deepEqual(data.emptyFolders, ["figuras"]);
  assert.ok(!("id" in data) && !("paper_ref" in data), "o projeto aberto mantém o id e o dono");
});

test("projectFromBackup recusa o que não é projeto e descarta arquivos inválidos", () => {
  for (const text of ["", "[]", "{}", '{"files":[]}', '{"latex":{"projects":[]}}']) assert.equal(Latex.projectFromBackup(text), null, text);
  const data = Latex.projectFromBackup(JSON.stringify({
    files: [
      { id: "\"><img>", path: "a.tex", content: "" },
      { path: "foto.png", content: "https://exemplo.invalido/x.png" },
      { path: "a.tex", content: "repetido" },
      { path: "b.tex" }
    ],
    enginePreference: "rm"
  }));
  assert.equal(data.files.length, 1);
  assert.match(data.files[0].id, /^f_\w+$/);
  assert.equal(data.enginePreference, "pdflatex");
});

test("glossaryList escapa o texto, mantém a matemática e pula arquivadas", () => {
  const { tex, count } = Latex.glossaryList([
    { id: "g1", kind: "symbol", term: "d_k", meaning: "Dimensão de $K_i$: 50% do_total" },
    { id: "g2", kind: "acronym", term: "R&D", meaning: "Pesquisa\n\ne desenvolvimento" },
    { id: "g3", kind: "concept", term: "Velho", meaning: "fora" }
  ], { g3: true });
  assert.equal(count, 2);
  assert.ok(tex.includes("\\item \\textbf{$d_k$}: Dimensão de $K_i$: 50\\% do\\_total"), tex);
  assert.ok(tex.includes("\\item \\textbf{R\\&D}: Pesquisa e desenvolvimento"), tex);
  assert.equal(Latex.glossaryList([], {}), null);

  const html = Latex.parseLatexProject({ entrypoint: "main.tex", files: [{ id: "m", path: "main.tex", kind: "tex", content: tex }] }).html;
  assert.ok(html.includes("R&amp;D") && html.includes("50% do_total") && !html.includes("\\%"), html);
});

test("standaloneHtml leva o CSS, a folha e o título escapado", () => {
  const html = Latex.standaloneHtml({ title: "<x>", body: "<p>oi</p>", css: ".katex{}", dark: false });
  assert.ok(html.includes("<title>&lt;x&gt;</title>"));
  assert.ok(html.includes(".katex{}"));
  assert.ok(html.includes('<article class="latex-studio-paper"><p>oi</p></article>'));
  assert.ok(Latex.standaloneHtml({ title: "t", body: "", css: "", dark: true }).includes('class="latex-studio-paper dark"'));
});
