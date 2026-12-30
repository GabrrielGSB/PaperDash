// Modelos do menu circular: guardar, pastas, exportar e importar, backup e a troca do menu no editor, sem navegador.
//   node tests/componentes/modelos-de-menu.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openPage } from "./pagina.mjs";

const ler = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

function carregar() {
  const guardado = new Map();
  const window = {
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) },
    addEventListener() {}
  };
  const ctx = vm.createContext({ window, escapeHtml: String, PDSelect: { close() {} }, showToast() {}, console });
  for (const file of ["js/componentes/arquivos/modelos-de-menu-dados.js", "js/componentes/radial-editor.js"]) vm.runInContext(ler(file), ctx);
  return { Data: window.PDMenuModels, Editor: window.RadialMenuEditor, guardado };
}
const json = (v) => JSON.parse(JSON.stringify(v));
const menu = (...items) => ({ sections: { main: { items } }, shortcuts: {} });

test("reconhece o módulo de cada editor pelas páginas, sem o módulo dizer nada", () => {
  const { Data } = carregar();
  const paginas = (fonte, nome) => ({ editablePages: [...ler(fonte).split(nome)[1].split("]")[0].matchAll(/id: "([\w-]+)"/g)].map(([, id]) => ({ id })) });
  assert.equal(Data.moduleOf(paginas("js/modulos/lousa/menu-circular/board-radial-menu.js", "RADIAL_EDITABLE_PAGES: [")), "lousa");
  assert.equal(Data.moduleOf(paginas("js/modulos/pdf/pdf-menu-config.js", "MENU_PAGES: [")), "pdf");
  assert.equal(Data.moduleOf(paginas("js/modulos/model3d/radial-config.js", "const PAGES = [")), "model3d");
  assert.equal(Data.moduleOf({ editablePages: [{ id: "main" }, { id: "subckts" }] }), "spice");
  assert.match(ler("js/modulos/spice/esquematico/spice-schematic-menu.js"), /id: "subckts"/);
  assert.equal(Data.moduleOf({ editablePages: [{ id: "main" }] }), null);
});

test("cada módulo vê só os seus; nome repetido ganha número; excluir pasta não apaga modelo", () => {
  const { Data } = carregar();
  const a = Data.add("pdf", "Escrita", menu("a")), b = Data.add("pdf", "Escrita", menu("b"));
  Data.add("lousa", "Escrita", menu("c"));
  assert.deepEqual([a.name, b.name, Data.add("pdf", "padrão", menu()).name], ["Escrita", "Escrita (2)", "padrão (2)"]);
  assert.equal(Data.modelsOf(Data.readStore(), "pdf").length, 3);
  const pasta = Data.createFolder("pdf");
  Data.change(a.id, { folder: pasta });
  assert.equal(Data.moveFolder("pdf", pasta, "aulas"), true);
  assert.equal(Data.get(a.id).folder, "aulas");
  assert.equal(Data.moveFolder("pdf", "aulas", "aulas/dentro"), false);
  Data.removeFolder("pdf", "aulas");
  assert.deepEqual([Data.get(a.id).folder, Data.get(a.id).name], ["", "Escrita"]);
});

test("exporta um, uma pasta ou tudo; importa só do mesmo módulo e nada se o arquivo estiver estragado", () => {
  const { Data } = carregar();
  const a = Data.add("pdf", "A", menu("x"), "um/dois");
  Data.add("pdf", "B", menu("y"));
  assert.equal(Data.exportData("pdf").models.length, 2);
  assert.deepEqual(json(Data.exportData("pdf", { folder: "um/dois" }).folders), ["dois"]);
  const arquivo = JSON.stringify(Data.exportData("pdf", { id: a.id }));
  assert.throws(() => Data.parseImport(arquivo, "lousa"), /Leitor de PDF/);
  assert.throws(() => Data.parseImport("{", "pdf"), /JSON/);
  assert.throws(() => Data.parseImport(JSON.stringify({ type: "paperdash-menu-models", module: "pdf", models: [{ name: "n", config: menu("z") }, { name: "m" }] }), "pdf"), /incompleto/);
  const [novo] = Data.importData("pdf", Data.parseImport(arquivo, "pdf"), "um/dois");
  assert.deepEqual([novo.name, novo.folder], ["A (2)", "um/dois"]);
  assert.deepEqual(json(Data.missing(menu("x", "sumiu", "page:main"), new Set(["x"]))), ["sumiu"]);
});

test("backup: volta o que foi apagado, não apaga o que há e não desfaz o que foi mexido depois; backup antigo não muda nada", () => {
  const { Data, guardado } = carregar();
  assert.equal(Data.backupData(), null);
  const a = Data.add("pdf", "A", menu("x"));
  const copia = json(Data.backupData());
  assert.equal(Data.restoreBackup(undefined), false);
  assert.equal(Data.restoreBackup(copia), false);
  Data.remove(a.id);
  const b = Data.add("pdf", "A", menu("y"));
  assert.equal(Data.restoreBackup(copia), true);
  assert.deepEqual([Data.get(b.id).name, Data.get(a.id).name], ["A", "A (2)"]);
  Data.change(a.id, { config: menu("novo") });
  assert.equal(Data.restoreBackup(copia), false);
  assert.deepEqual(json(Data.get(a.id).config.sections.main.items), ["novo"]);
  guardado.set(Data.STORE_KEY, "{estragado");
  assert.equal(Data.readStore().models.length, 0);
  assert.equal(guardado.get(`${Data.STORE_KEY}-estragado`), "{estragado");
});

test("o editor aplica um modelo, salva no módulo e o Padrão volta ao menu de fábrica", () => {
  const { Editor } = carregar();
  const catalogo = new Map(["a", "b", "c"].map((id) => [id, { id, label: id }]));
  let salvo = { sections: {} }, avisos = 0;
  Editor._adapter = {
    editablePages: [{ id: "main", label: "Menu" }],
    getDefaultPageItems: () => [...catalogo.values()].slice(0, 2),
    getCatalogMap: () => catalogo,
    loadConfig: () => json(salvo),
    saveConfig: (cfg) => { salvo = json(cfg); },
    onAfterSave: () => avisos++
  };
  Editor._state = {};
  Editor.render = () => {};
  Editor._draft = Editor._buildDraft({ sections: {} });
  assert.deepEqual(json(Editor.configSnapshot().sections.main.items), ["a", "b"]);
  Editor.applyConfig(menu("c", "sumiu", "a"));
  assert.deepEqual(salvo.sections.main.items, ["c", "a", "sumiu"], "o comando que não existe fica guardado, sem ser desenhado");
  assert.deepEqual(json(Editor._draft.sections.main.items), ["c", "a"]);
  Editor.applyConfig({ sections: {}, shortcuts: {} });
  assert.deepEqual(salvo.sections.main.items, ["a", "b"]);
  assert.equal(avisos, 2);
});

test("a janela: guarda o menu atual, pergunta antes de substituir, importa com prévia e o Padrão não se apaga", async () => {
  const page = openPage({ extras: { PDSelect: { close() {} }, initCustomSelects() {}, PDFileFx: { enter() {}, leave: (g, k, done) => done() }, openModal() {}, closeModal() {} } });
  const ctx = vm.createContext(page.context);
  for (const file of ["js/componentes/arquivos/modelos-de-menu-dados.js", "js/componentes/arquivos/modelos-de-menu.js", "js/componentes/radial-editor.js"]) vm.runInContext(ler(file), ctx);
  const { PDMenuModels: Data, PDMenuModelsWin: Win, RadialMenuEditor: Editor } = page.context;
  const catalogo = new Map(["a", "b", "c"].map((id) => [id, { id, label: id }]));
  let salvo = { sections: {} };
  Editor._adapter = { editablePages: [{ id: "main", label: "Menu" }, { id: "draw", label: "D" }, { id: "shapes", label: "S" }], getDefaultPageItems: (p) => (p === "main" ? [...catalogo.values()].slice(0, 2) : []), getCatalogMap: () => catalogo, loadConfig: () => json(salvo), saveConfig: (c) => { salvo = json(c); } };
  Editor._state = {};
  Editor.render = () => {};
  Editor._draft = Editor._buildDraft(menu("b", "c"));

  const q = (s) => page.doc.querySelector(s), tiles = () => page.doc.querySelectorAll(".md-studio-ex-tile");
  const click = async (el) => { page.send(el, "click"); await page.settle(); };
  Win.open("pdf");
  assert.equal(tiles().length, 1, "só o Padrão");

  // Menu atual não guardado: aplicar o Padrão pergunta, e guardar cria um modelo
  const aplicando = Win.apply(Win.modelFor("padrao"));
  await page.settle();
  await click(q('[data-answer="keep"]'));
  await aplicando;
  assert.deepEqual(json(salvo.sections.main.items), ["a", "b"]);
  assert.deepEqual(json(Data.modelsOf(Data.readStore(), "pdf").map((m) => m.name)), ["Menu anterior"]);

  // Já guardado: troca sem perguntar
  await Win.apply(Data.modelsOf(Data.readStore(), "pdf")[0]);
  assert.deepEqual(json(salvo.sections.main.items), ["b", "c"]);
  assert.equal(q(".mm-overlay"), null);

  await click(q('[data-fx="save"]'));
  await click(q('[data-fx="newfolder"]'));
  assert.equal(tiles().length, 4);
  Win.remove("model:padrao");
  assert.equal(tiles().length, 4);

  // Importar mostra a prévia, avisa o comando que não existe e só grava depois do sim
  const arquivo = { name: "x.json", text: async () => JSON.stringify({ type: "paperdash-menu-models", version: 1, module: "pdf", models: [{ name: "Menu anterior", folder: "", config: menu("a", "sumiu") }] }) };
  const importando = Win.importFile(arquivo);
  await page.settle();
  assert.match(q(".mm-warning").textContent, /sumiu/);
  assert.equal(Data.modelsOf(Data.readStore(), "pdf").length, 2);
  await click(q('.mm-overlay .is-main'));
  await click(q('.mm-overlay .is-main'));
  await importando;
  assert.deepEqual(json(Data.modelsOf(Data.readStore(), "pdf").map((m) => m.name)).sort(), ["Menu anterior", "Menu anterior (2)", "Modelo"]);

  // Esc fecha a prévia primeiro
  const vendo = Win.show("padrao");
  await page.settle();
  page.send(page.win, "keydown", { key: "Escape" });
  await vendo;
  assert.equal(q(".mm-overlay"), null);
  assert.ok(Win.isOpen());
  Win.close();
  assert.ok(!Win.isOpen());
});
