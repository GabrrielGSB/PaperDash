// Os documentos e as pastas do Markdown: criar, renomear, mover, excluir, importar, trocar de projeto, formatos antigos e falhas ao gravar.
//   node tests/markdown/documentos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMarkdown, CHAVE, doc, estado, pasta, plain } from "./mesa.mjs";

// Aulas > Cálculo; "a" na raiz, "b" em Aulas, "c" em Cálculo
const arvore = () => estado([doc("a", "Plano.md", "A"), doc("b", "Aula 1.md", "B", "aulas"), doc("c", "Limites.md", "C", "calc")], [pasta("aulas", "Aulas"), pasta("calc", "Cálculo", "aulas"), pasta("vazia", "Vazia")]);
const nomes = (M, id = null) => plain([...M.getSubfolders(id).map((f) => `${f.name}/`), ...M.getDocsInFolder(id).map((d) => d.title)]);

/* ---------- guardar e reabrir ---------- */

test("fechar e reabrir traz tudo igual, com o mesmo documento aberto", () => {
  const { M, memoria } = abrirMarkdown({ salvo: arvore() });
  M.selectDoc("c");
  M.setViewMode("editor");
  M.toggleSyncScroll();
  M.state.splitRatio = 35;
  M.saveNow();
  const de_novo = abrirMarkdown({ memoria });
  assert.deepEqual(plain(de_novo.M.state), plain(M.state));
  assert.equal(de_novo.M.getActiveDoc().content, "C");
});

test("na primeira vez há um documento de boas-vindas, e ele não vai no backup", () => {
  const q = abrirMarkdown(), payload = {};
  assert.deepEqual(q.titulos(), ["Bem-vindo.md"]);
  q.M.saveNow();
  assert.equal(q.backup().collect({ paperId: "p1" }, payload), null);
  q.esperar(1000);
  q.escrever("");
  q.digitar("minha nota");
  assert.ok(q.backup().collect({ paperId: "p1" }, payload), "depois de mexido, é da pessoa");
  assert.equal(payload.markdown.docs[0].content, "minha nota");
});

test("o formato antigo, com a pasta só pelo nome, abre sem perder nada", () => {
  const { M } = abrirMarkdown({ salvo: { docs: [{ id: "1", title: "Um.md", content: "1", folder: "Notas" }, { id: "2", title: "Dois.md", content: "2", folder: "notas " }, { id: "3", title: "Três.md", content: "3" }], activeDocId: "sumiu" } });
  assert.deepEqual(nomes(M), ["Notas/", "Três.md"]);
  assert.deepEqual(nomes(M, M.state.folders[0].id), ["Dois.md", "Um.md"]);
  assert.equal(M.getActiveDoc().id, "1");
});

test("documento ou pasta cuja pasta não existe mais volta para a raiz", () => {
  const { M } = abrirMarkdown({ salvo: estado([doc("a", "A.md", "x", "sumiu")], [pasta("f", "F", "sumiu")]) });
  assert.deepEqual(nomes(M), ["F/", "A.md"]);
});

/* ---------- criar, renomear, mover ---------- */

test("documento e pasta novos entram na pasta aberta, com nome livre", () => {
  const { M, guardado } = abrirMarkdown({ salvo: arvore() });
  M.explorer.currentFolderId = "aulas";
  for (let i = 0; i < 3; i++) M.createNewDoc();
  for (let i = 0; i < 2; i++) M.createNewFolder();
  assert.deepEqual(nomes(M, "aulas"), ["Cálculo/", "Nova pasta/", "Nova pasta (2)/", "Aula 1.md", "Sem título.md", "Sem título (2).md", "Sem título (3).md"]);
  assert.equal(new Set(M.state.docs.map((d) => d.id)).size, 6);
  assert.equal(guardado().docs.length, 6);
});

test("renomear aceita um nome livre e recusa o repetido, o vazio e a desistência", () => {
  const { M, avisos, titulos } = abrirMarkdown({ salvo: estado([doc("a", "A.md"), doc("b", "B.md")], [pasta("f", "F"), pasta("g", "G")]) });
  M.commitExplorerRename("doc", "a", " Novo.md ", true);
  assert.deepEqual(titulos(), ["Novo.md", "B.md"]);
  M.commitExplorerRename("doc", "a", "b", true);
  assert.equal(avisos.at(-1)[1], "warning");
  M.commitExplorerRename("doc", "a", "   ", true);
  M.commitExplorerRename("doc", "a", "Outro", false);
  M.commitExplorerRename("folder", "f", "g", true);
  assert.deepEqual([titulos(), M.state.folders.map((f) => f.name).join()], [["Novo.md", "B.md"], "F,G"]);
  M.commitExplorerRename("folder", "f", "Pasta", true);
  assert.equal(M.getFolderById("f").name, "Pasta");
});

test("o campo do título muda o nome do documento aberto, e vazio vira Sem título", () => {
  const { M, titulos, guardado, esperar } = abrirMarkdown({ salvo: arvore() });
  M.updateActiveTitle("  Meu plano.md ");
  esperar(500);
  assert.equal(guardado().docs[0].title, "Meu plano.md");
  M.updateActiveTitle("");
  M.finishTitle();
  assert.equal(titulos()[0], "Sem título.md");
});

test("mover leva o que está dentro, e uma pasta não entra nela mesma nem em uma filha", () => {
  const { M } = abrirMarkdown({ salvo: arvore() });
  assert.equal(M.moveItem("folder", "aulas", "calc"), false);
  assert.equal(M.moveItem("folder", "aulas", "aulas"), false);
  assert.equal(M.moveItem("doc", "a", "não existe"), false);
  assert.equal(M.moveItem("folder", "aulas", "vazia"), true);
  assert.equal(M.moveItem("doc", "a", "calc"), true);
  assert.deepEqual([nomes(M), nomes(M, "vazia"), nomes(M, "aulas"), nomes(M, "calc")], [["Vazia/"], ["Aulas/"], ["Cálculo/", "Aula 1.md"], ["Limites.md", "Plano.md"]]);
  assert.deepEqual(plain(M.getBreadcrumbs("calc").map((c) => c.name)), ["Documentos", "Vazia", "Aulas", "Cálculo"]);
});

/* ---------- excluir ---------- */

test("excluir um documento pergunta antes, tira só ele e abre outro", () => {
  const { M, confirmar, el, titulos, guardado } = abrirMarkdown({ salvo: arvore() });
  M.deleteItem("doc", "a");
  assert.match(el("confirm-modal-text").textContent, /"Plano\.md"/);
  assert.equal(titulos().length, 3);
  confirmar();
  assert.deepEqual(titulos(), ["Aula 1.md", "Limites.md"]);
  assert.equal(M.getActiveDoc().id, "b");
  assert.equal(guardado().docs.length, 2);
});

test("excluir uma pasta leva as de dentro e os documentos delas, e nada mais", () => {
  const { M, confirmar, titulos } = abrirMarkdown({ salvo: arvore() });
  M.explorer.currentFolderId = "calc";
  M.deleteItem("folder", "aulas");
  confirmar();
  assert.deepEqual([titulos(), M.state.folders.map((f) => f.id).join(), M.explorer.currentFolderId], [["Plano.md"], "vazia", null]);
});

test("excluído o último, sobra um documento em branco para escrever", () => {
  const { M, confirmar } = abrirMarkdown({ salvo: estado([doc("a", "A.md", "x")]) });
  M.deleteItem("doc", "a");
  confirmar();
  assert.equal(M.state.docs.length, 1);
  assert.notEqual(M.getActiveDoc().id, "a");
});

test("confirmar depois de trocar de projeto não exclui nada do outro", () => {
  const memoria = new Map([[`${CHAVE}:p2`, JSON.stringify(arvore())]]), { M, agora, confirmar, titulos } = abrirMarkdown({ salvo: arvore(), memoria });
  M.deleteItem("doc", "a");
  M.leaveProject();
  agora.projeto = "p2";
  M.enterProject();
  confirmar();
  assert.equal(titulos().length, 3);
});

/* ---------- importar ---------- */

test("importar põe cada arquivo na pasta aberta, com nome livre, e abre o último", () => {
  class FileReader { readAsText(file) { this.result = file.text; this.onload(); } }
  const { M, guardado } = abrirMarkdown({ salvo: arvore(), extras: { FileReader } });
  M.explorer.currentFolderId = "aulas";
  M.handleImportFiles([{ name: "Aula 1.md", text: "outra" }, { name: "notas.txt", text: "texto" }, { name: "Lista.markdown", text: "- a" }]);
  assert.deepEqual(nomes(M, "aulas"), ["Cálculo/", "Aula 1.md", "Aula 1 (2).md", "Lista.md", "notas.md"]);
  assert.equal(M.getActiveDoc().content, "- a");
  assert.equal(guardado().docs.find((d) => d.id === "b").content, "B", "o que já existia não muda");
});

/* ---------- projetos e backup ---------- */

test("cada projeto tem os seus documentos, e trocar grava o que faltava", () => {
  const { M, agora, escrever, digitar, titulos, guardado } = abrirMarkdown({ salvo: arvore() });
  escrever("");
  digitar("sem esperar");
  M.leaveProject();
  agora.projeto = "p2";
  M.enterProject();
  assert.deepEqual(titulos(), ["Bem-vindo.md"]);
  M.createNewDoc();
  M.leaveProject();
  agora.projeto = "p1";
  M.enterProject();
  assert.deepEqual([titulos().length, guardado("p1").docs[0].content, guardado("p2").docs.length], [3, "sem esperar", 2]);
});

test("o backup leva o que ainda não foi gravado, e restaurar junta sem apagar o que é mais novo", () => {
  const origem = abrirMarkdown({ salvo: arvore() }), payload = {};
  origem.escrever("");
  origem.digitar("mais novo");
  origem.backup().collect({ paperId: "p1" }, payload);
  const daqui = estado([doc("a", "Plano.md", "velho"), doc("b", "Aula 1.md", "muito mais novo", null, { updatedAt: 9e15 }), doc("z", "Só aqui.md", "z")]);
  const destino = abrirMarkdown({ salvo: daqui });
  destino.backup().restore(plain(payload), { targetId: "p1" });
  destino.M.enterProject();
  assert.deepEqual(Object.fromEntries(destino.M.state.docs.map((d) => [d.id, d.content])), { a: "mais novo", b: "muito mais novo", z: "z", c: "C" });
  assert.deepEqual(nomes(destino.M, "calc"), ["Limites.md"]);
});

/* ---------- falhas ---------- */

test("sem espaço, avisa uma vez, guarda o texto na tela e grava sozinho quando couber", () => {
  const { M, agora, avisos, esperar, escrever, digitar, guardado, el } = abrirMarkdown({ salvo: arvore() });
  agora.espaco = 10;
  escrever("");
  digitar("importante");
  esperar(500);
  esperar(20000);
  assert.deepEqual([avisos.length, avisos[0][1], el("md-studio-save-status").textContent, guardado().docs[0].content], [1, "error", "Erro ao salvar", "A"]);
  agora.espaco = Infinity;
  esperar(6000);
  assert.deepEqual([guardado().docs[0].content, el("md-studio-save-status").textContent], ["importante", "Salvo"]);
  agora.espaco = 10;
  M.saveNow();
  assert.equal(avisos.length, 2, "uma falha nova avisa de novo");
});

test("o que não dá para ler nunca é apagado: vai para uma cópia ou, sem espaço para ela, nada é gravado", () => {
  const ruim = '{"docs":[{"id":"a","content":"importante"';
  const comEspaco = abrirMarkdown({ salvo: ruim });
  comEspaco.escrever("");
  comEspaco.digitar("novo");
  comEspaco.esperar(500);
  assert.ok([...comEspaco.memoria.values()].includes(ruim));
  assert.equal(comEspaco.guardado().docs[0].content, "novo");
  const cheio = abrirMarkdown();
  cheio.memoria.set(`${CHAVE}:p2`, ruim);
  cheio.agora.projeto = "p2";
  cheio.agora.espaco = 0;
  cheio.M.enterProject();
  cheio.agora.espaco = Infinity;
  cheio.M.saveNow();
  assert.equal(cheio.memoria.get(`${CHAVE}:p2`), ruim);
  assert.match(cheio.avisos.at(-1)[0], /Nada será gravado/);
});

test("em qualquer sequência de mudanças, todo documento continua ao alcance e o guardado é o da tela", () => {
  const { M, confirmar, guardado } = abrirMarkdown({ salvo: arvore() });
  let seed = 11;
  const sorteio = (lista) => lista[(seed = (seed * 16807) % 2147483647) % lista.length], passos = [];
  for (let i = 0; i < 400; i++) {
    const acao = sorteio(["doc", "pasta", "mover doc", "mover pasta", "excluir doc", "excluir pasta", "abrir"]), d = sorteio(M.state.docs).id, f = sorteio([null, ...M.state.folders.map((x) => x.id)]), g = sorteio([null, ...M.state.folders.map((x) => x.id)]);
    passos.push(`${acao} ${d} ${f} ${g}`);
    if (acao === "doc") M.createNewDoc(f);
    else if (acao === "pasta") M.createNewFolder(f);
    else if (acao === "mover doc") M.moveItem("doc", d, f);
    else if (acao === "mover pasta" && g) M.moveItem("folder", g, f);
    else if (acao === "excluir doc" && M.state.docs.length > 3) { M.deleteItem("doc", d); confirmar(); }
    else if (acao === "excluir pasta" && f && i % 5 === 0) { M.deleteItem("folder", f); confirmar(); }
    else if (acao === "abrir") M.selectDoc(d);
    const alcance = [], olhar = (id) => { M.getDocsInFolder(id).forEach((x) => alcance.push(x.id)); M.getSubfolders(id).forEach((x) => { alcance.push(x.id); olhar(x.id); }); };
    olhar(null);
    assert.deepEqual(alcance.sort(), plain([...M.state.docs, ...M.state.folders].map((x) => x.id)).sort(), passos.slice(-3).join("; "));
    assert.ok(M.state.docs.some((x) => x.id === M.state.activeDocId));
    assert.deepEqual(guardado().docs.map((x) => [x.id, x.parentId]), plain(M.state.docs.map((x) => [x.id, x.parentId])));
  }
});
