// Os arquivos do projeto: abrir, excluir, mover, renomear e importar, sem perder nem misturar textos.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLatex, arq, plain, PNG } from "./mesa.mjs";

const tres = () => [arq("m", "main.tex", "PRINCIPAL"), arq("c", "cap/a.tex", "CAPITULO"), arq("b", "b.tex", "B")];

test("cada arquivo aberto guarda o que foi digitado nele", () => {
  const { L, ta, digitar, conteudos } = abrirLatex({ files: tres() });
  digitar("1");
  L.openFileTab("c");
  assert.equal(ta.value, "CAPITULO");
  ta.setSelectionRange(99, 99);
  digitar("2");
  L.closeFileTab("c");
  assert.equal(ta.value, "1PRINCIPAL", "fechar a aba volta ao anterior");
  assert.deepEqual(conteudos(), { "main.tex": "1PRINCIPAL", "cap/a.tex": "CAPITULO2", "b.tex": "B" });
  L.closeFileTab("m");
  assert.equal(L.getActiveFile(), null, "com tudo fechado, nada reabre sozinho");
});

for (const [nome, kind, id] of [["o arquivo", "file", "c"], ["a pasta do arquivo", "folder", "cap"]]) {
  test(`excluir ${nome} aberto não leva o texto dele para outro`, () => {
    const { L, digitar, conteudos } = abrirLatex({ files: tres() });
    L.openFileTab("c");
    L.removeExplorerItem(kind, id);
    digitar("!");
    assert.deepEqual(conteudos(), { "main.tex": "!PRINCIPAL", "b.tex": "B" });
    assert.deepEqual(plain(L.getActiveProject().openFileIds), ["m"]);
  });
}

test("excluir um arquivo que não está aberto não mexe no editor", () => {
  const { L, ta, caminhos } = abrirLatex({ files: tres() });
  L.removeExplorerItem("file", "b");
  assert.deepEqual([ta.value, caminhos()], ["PRINCIPAL", ["main.tex", "cap/a.tex"]]);
});

test("excluir o principal escolhe outro, e nunca uma imagem", () => {
  const { L, avisos } = abrirLatex({ files: [arq("m", "main.tex", "x"), arq("i", "a.png", PNG), arq("c", "cap.tex", "y")] });
  L.removeExplorerItem("file", "m");
  const p = L.getActiveProject();
  assert.deepEqual([p.entrypoint, L.getActiveFile().path], ["cap.tex", "cap.tex"]);
  assert.match(avisos.at(-1)[0], /principal agora é cap\.tex/);
});

test("mover leva o arquivo, a pasta com tudo dentro e o principal junto", () => {
  const { L, caminhos } = abrirLatex({ files: tres(), extra: { emptyFolders: ["cap/vazia", "textos"] } });
  L.moveExplorerItem("file", "m", "textos");
  L.moveExplorerItem("folder", "cap", "textos");
  assert.deepEqual(caminhos(), ["textos/main.tex", "textos/cap/a.tex", "b.tex"]);
  assert.equal(L.getActiveProject().entrypoint, "textos/main.tex");
  assert.deepEqual(plain(L.getActiveProject().emptyFolders), ["textos/cap/vazia", "textos"]);
});

test("mover ou renomear para um nome que existe é recusado, com aviso", () => {
  const { L, caminhos, avisos } = abrirLatex({ files: [arq("m", "a.tex", "1"), arq("x", "x/a.tex", "2"), arq("y", "y/a.tex", "3"), arq("b", "b.tex", "4")] });
  const antes = caminhos();
  L.moveExplorerItem("file", "m", "x");
  L.moveExplorerItem("folder", "x", "y");
  L.commitExplorerRename("folder", "y/x", "x", true);
  L.commitExplorerRename("folder", "x", "y", true);
  L.commitExplorerRename("file", "b", "a.tex", true);
  assert.equal(new Set(caminhos()).size, antes.length, caminhos().join());
  assert.ok(caminhos().includes("a.tex") && caminhos().includes("b.tex"));
  assert.ok(avisos.filter(([text, kind]) => /Já existe/.test(text) && kind === "warning").length >= 3, avisos.join("; "));
});

test("renomear: pasta com símbolos no nome, principal e imagem sem a extensão", () => {
  const { L, caminhos } = abrirLatex({ files: [arq("m", "a(b/main.tex", "1"), arq("i", "f.png", PNG)], extra: { entrypoint: "a(b/main.tex", emptyFolders: ["a(b/vazia"] } });
  L.commitExplorerRename("folder", "a(b", "cap", true);
  L.commitExplorerRename("file", "i", "foto", true);
  assert.deepEqual(caminhos(), ["cap/main.tex", "foto.png"]);
  assert.deepEqual([L.getActiveProject().entrypoint, plain(L.getActiveProject().emptyFolders), L.getActiveProject().files[1].kind], ["cap/main.tex", ["cap/vazia"], "image"]);
  L.commitExplorerRename("file", "i", "outra.png", false);
  assert.equal(caminhos()[1], "foto.png", "cancelar não renomeia");
});

test("arquivo e pasta novos não caem em cima dos que existem", () => {
  const { L, caminhos } = abrirLatex({ files: [arq("m", "main.tex"), arq("n", "novo_1.tex", "meu"), arq("p", "pasta_1/x.tex")] });
  L.createFile("tex");
  L.createFolder();
  assert.deepEqual(caminhos(), ["main.tex", "novo_1.tex", "pasta_1/x.tex", "novo_2.tex"]);
  assert.deepEqual(plain(L.getActiveProject().emptyFolders), ["pasta_2"]);
});

test("a lista mostra só o que está na pasta, em ordem", () => {
  const { L } = abrirLatex({ files: [arq("m", "b.tex"), arq("a", "A.tex"), arq("c", "cap/um.tex"), arq("d", "cap/sub/dois.tex")], extra: { emptyFolders: ["cap/vazia"] } });
  const nomes = (cwd) => { const { folders, files } = L.listExplorerEntries(cwd); return plain([folders.map((f) => f.name), files.map((f) => f.path)]); };
  assert.deepEqual(nomes(""), [["cap"], ["A.tex", "b.tex"]]);
  assert.deepEqual(nomes("cap"), [["sub", "vazia"], ["cap/um.tex"]]);
});

test("importar não substitui: o repetido entra com outro nome", async () => {
  const { conteudos, importar, avisos } = abrirLatex({ files: [arq("m", "main.tex", "meu")] });
  await importar("main.tex", "de fora");
  assert.deepEqual(conteudos(), { "main.tex": "meu", "main-2.tex": "de fora" });
  assert.match(avisos.at(-1)[0], /main-2\.tex/);
});

test("importar: acentos antigos, imagem com nome difícil e o que não é texto", async () => {
  const { L, conteudos, caminhos, importar, avisos } = abrirLatex({ files: [arq("m", "main.tex", "x")] });
  await importar("velho.tex", Buffer.from("ação", "latin1"));
  await importar("novo.tex", Buffer.from("ação", "utf8"));
  assert.deepEqual([conteudos()["velho.tex"], conteudos()["novo.tex"]], ["ação", "ação"]);
  await importar("Gráfico final (1).png", Buffer.from([1, 2, 3]));
  const img = L.getActiveProject().files.at(-1);
  assert.match(img.path, /^[\w.-]+\.png$/);
  assert.equal(img.content, "data:image/png;base64,AQID");
  const antes = caminhos();
  await importar("figura.pdf", Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 255]));
  assert.deepEqual(caminhos(), antes);
  assert.equal(avisos.at(-1)[1], "error");
});

test("imagem no texto: entra dentro do documento, em linha própria, com o pacote", () => {
  const { L, ta, escrever, avisos } = abrirLatex({ files: [arq("m", "main.tex"), arq("i", "figuras/f.png", PNG), arq("b", "r.bib", "@book{a,}")] });
  escrever("\\documentclass[\n12pt\n]{article}\n\\begin{document}\numa linha\n\\end{document}\n");
  const img = L.getActiveProject().files[1];
  L.insertImage(img, 9999);
  assert.ok(ta.value.startsWith("\\documentclass[\n12pt\n]{article}\n\\usepackage{graphicx}\n\\begin{document}\numa linha\n\\begin{figure}[h]\n"), ta.value);
  assert.match(ta.value, /\{figuras\/f\.png\}\n\\caption\{Legenda\}\n\\label\{fig:f\}\n\\end\{figure\}\n\\end\{document\}\n$/);
  L.insertImage(img, 0);
  assert.equal(ta.value.match(/usepackage\{graphicx\}/g).length, 1);
  assert.ok(ta.value.indexOf("\\begin{figure}") > ta.value.indexOf("\\begin{document}"));
  L.openFileTab("b");
  L.insertImage(img, 0);
  assert.equal(ta.value, "@book{a,}", "no .bib não entra");
  assert.match(avisos.at(-1)[0], /\.tex/);
});

test("Do artigo: traz equações sem cifrões sobrando e diz quantas ficaram de fora", () => {
  const { L, ctx, ta, avisos } = abrirLatex();
  ctx.APP.currentPaper = { technical_vault: Array.from({ length: 9 }, (_, i) => ({ label: `e${i}`, latex: ["$$y$$", "\\begin{align}a\\end{align}"][i] || `x_${i}` })) };
  L.importFromActivePaper();
  assert.ok(ta.value.includes("\\begin{equation}\ny\n\\end{equation}") && !ta.value.includes("$$"), ta.value);
  assert.ok(ta.value.includes("% e1\n\\begin{align}a\\end{align}"), "um ambiente completo não ganha outro em volta");
  assert.match(avisos.at(-1)[0], /6 de 9/);
});
