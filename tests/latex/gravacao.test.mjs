// Gravar e abrir os projetos: sozinho, com Ctrl+S, ao trocar de projeto e quando o banco falha. E os dois backups.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLatex, arq, plain, PNG, projeto, respirar } from "./mesa.mjs";

const tese = (extra) => projeto([arq("m", "main.tex", "texto")], extra);
const abrir = async (opts) => { const app = abrirLatex(opts); await app.L.renderWorkspace(); return app; };
const digitado = (app) => { app.escrever("novo"); app.L.onEditorInput(app.ta); };
const noPrazo = (promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("nunca terminou")), 2000))]);

test("o que foi digitado é gravado sozinho, e volta ao reabrir", async () => {
  const app = await abrir({ projetos: [tese()] });
  digitado(app);
  assert.equal(app.status(), "Salvando...");
  await app.esperar(500);
  assert.deepEqual([app.dados.get("p").files[0].content, app.status()], ["novo", "Salvo"]);
  const outra = await abrir({ projetos: [...app.dados.values()] });
  assert.equal(outra.ta.value, "novo");
});

test("trocar de projeto grava na hora o que faltava", async () => {
  const app = await abrir({ projetos: [tese()] });
  digitado(app);
  await app.L.leaveProject();
  assert.equal(app.dados.get("p").files[0].content, "novo");
});

test("Ctrl+S grava e diz se conseguiu", async () => {
  const app = await abrir({ projetos: [tese()] });
  app.escrever("novo");
  app.tecla("s", { ctrlKey: true });
  await respirar();
  assert.deepEqual([app.dados.get("p").files[0].content, app.avisos.at(-1)[1]], ["novo", "success"]);
  app.falhas.grava = true;
  app.tecla("s", { ctrlKey: true });
  await respirar();
  assert.deepEqual([app.status(), app.avisos.at(-1)[1]], ["Erro ao salvar", "error"]);
});

for (const falha of ["grava", "espaco"]) {
  test(`falha ao gravar (${falha}) termina, aparece e não trava a troca de projeto`, async () => {
    const app = await abrir({ projetos: [tese()] });
    app.falhas[falha] = true;
    digitado(app);
    await app.esperar(500);
    assert.equal(app.status(), "Erro ao salvar");
    await noPrazo(app.L.leaveProject());
    app.falhas[falha] = false;
    await app.L.saveNow();
    assert.deepEqual([app.status(), app.dados.get("p").files[0].content], ["Salvo", "novo"], "a próxima tentativa grava");
  });
}

for (const falha of ["abre", "le"]) {
  test(`banco que não ${falha === "abre" ? "abre" : "lê"}: avisa, não grava o exemplo e volta depois`, async () => {
    const falhas = { [falha]: true }, app = await abrir({ projetos: [tese()], falhas });
    assert.match(app.avisos[0][0], /Não foi possível ler/);
    digitado(app);
    await app.esperar(500);
    app.tecla("s", { ctrlKey: true });
    await respirar();
    assert.notEqual(app.status(), "Salvo");
    assert.deepEqual([...app.dados.values()].map((p) => p.name), ["Tese"]);
    falhas[falha] = false;
    app.L.enterProject();
    await app.L.renderWorkspace();
    assert.deepEqual([app.L.getActiveProject().name, app.ta.value], ["Tese", "texto"]);
    digitado(app);
    await app.esperar(500);
    assert.equal(app.dados.get("p").files[0].content, "novo", "e volta a gravar");
  });
}

test("banco vazio começa com o exemplo; duas aberturas seguidas esperam a mesma leitura", async () => {
  const vazio = await abrir({ projetos: [] });
  assert.deepEqual([...vazio.dados.values()].map((p) => p.name), ["Artigo_SBC_2026"]);
  const app = abrirLatex({ projetos: [tese()] });
  app.L.ensureInit();
  await app.L.ensureInit();
  assert.equal(app.L.getActiveProject()?.name, "Tese");
});

test("projeto antigo com dois arquivos no mesmo caminho abre com os dois", async () => {
  const app = await abrir({ projetos: [projeto([arq("a", "a.tex", "um"), arq("b", "a.tex", "dois")])] });
  assert.deepEqual(app.conteudos(), { "a.tex": "um", "a-2.tex": "dois" });
});

test("as preferências voltam ao reabrir, e as estragadas viram o padrão", () => {
  const app = abrirLatex();
  app.L.togglePref("wordWrap");
  app.L.setEngine("pdf");
  const salvas = JSON.parse(app.prefs.get("paperdash-latex-prefs"));
  assert.deepEqual([salvas.wordWrap, salvas.engine], [false, "pdf"]);
  const { StorageManager } = app.ctx.LatexStorage;
  assert.equal(StorageManager.loadPrefs().wordWrap, false);
  app.prefs.set("paperdash-latex-prefs", "{estragado");
  assert.equal(StorageManager.loadPrefs().wordWrap, true);
});

test("backup geral: leva o que falta gravar, e avisa se não conseguir ler", async () => {
  const app = await abrir({ projetos: [tese(), projeto([arq("m", "main.tex")], { id: "s", name: "Artigo_SBC_2026", createdAt: 3, updatedAt: 3 })] });
  digitado(app);
  const payload = {};
  assert.equal(await app.backup().collect({ paperId: "1" }, payload), "projetos LaTeX");
  assert.deepEqual(plain(payload.latex.projects.map((p) => [p.name, p.files[0].content])), [["Tese", "novo"]], "o exemplo intocado não vai");
  app.falhas.le = true;
  const outro = {};
  assert.equal(await app.backup().collect({ paperId: "1" }, outro), null);
  assert.ok(!outro.latex);
  assert.match(app.avisos.at(-1)[0], /sem os projetos LaTeX/);
});

test("backup .json: sai e volta com tudo, e só troca depois do sim", async () => {
  const app = abrirLatex({ files: [arq("m", "main.tex", "texto"), arq("i", "f.png", PNG)] });
  app.L.exportAction("json");
  const arquivo = new File([await app.baixados[0].text()], "Tese.json");
  app.escrever("mudou");
  let pergunta = "", resposta = false;
  app.L.confirmReplace = async (text) => { pergunta = text; return resposta; };
  await app.L.handleImportFiles([arquivo]);
  assert.match(pergunta, /Excluir os arquivos do projeto "Tese"/);
  assert.equal(app.L.getActiveFile().content, "mudou", "sem confirmar, nada muda");
  resposta = true;
  await app.L.handleImportFiles([arquivo]);
  assert.deepEqual(app.conteudos(), { "main.tex": "texto", "f.png": PNG });
  assert.equal(app.dados.get("p").files[0].content, "texto");
  await app.L.handleImportFiles([new File(["{}"], "outro.json")]);
  assert.equal(app.avisos.at(-1)[1], "error");
});

test("o .zip abre: cada arquivo com o conteúdo e a soma de verificação certos", async () => {
  const { crc32 } = await import("node:zlib");
  const { L } = abrirLatex(), zip = Buffer.from(L.buildZipBytes([arq("m", "cap/ação.tex", "olá"), arq("i", "f.png", PNG)]));
  const lidos = [];
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18), name = zip.readUInt16LE(at + 26), data = zip.subarray(at + 30 + name, at + 30 + name + size);
    assert.equal(zip.readUInt32LE(at + 14), crc32(data));
    lidos.push([zip.subarray(at + 30, at + 30 + name).toString(), data.toString("base64")]);
    at += 30 + name + size;
  }
  assert.deepEqual(lidos, [["cap/ação.tex", Buffer.from("olá").toString("base64")], ["f.png", PNG.split(",")[1]]]);
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);
});
