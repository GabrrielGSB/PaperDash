// Testes do armazenamento de tutoriais no IndexedDB e integração com DiskFolders
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

const root = new URL("../../", import.meta.url);

function loadTutorialsApp(opts = {}) {
  const app = openApp(opts);
  const { ctx } = app;
  ctx.LibraryExplorer = { bindWindow() {}, render() {}, refresh() {} };
  ctx.DiskFolders = {
    foldersOf: (p) => {
      const i = p.lastIndexOf("/");
      return i === -1 ? [] : p.slice(0, i).split("/").filter(Boolean);
    }
  };
  ctx.PaperDashTour = {};
  ctx.toasts = [];
  ctx.showToast = (msg, kind) => ctx.toasts.push({ msg, kind });
  vm.runInContext(readFileSync(new URL("js/modulos/tutoriais/tutorial-library.js", root), "utf8"), ctx);
  return app;
}

const sample = (n = 1) => ({
  paperdash_tutorial: 1,
  steps: Array.from({ length: n }, (_, i) => ({ tipo: "click", seletor: `#b${i}` })),
  copy: null,
  prefs: {}
});

test("salva, lista, lê, cria pasta, move e exclui tutoriais no IndexedDB", async () => {
  const { ctx } = loadTutorialsApp();
  const { api } = ctx.PaperDashTutorials;

  await api.send("folder", { path: "Basico/Intro" });
  await api.send("save", { path: "Basico/Intro/primeiro.json", data: sample(2) });
  await api.send("save", { path: "solto.json", data: sample(1) });

  let tree = await api.list();
  assert.deepEqual([...tree.folders], ["Basico", "Basico/Intro"]);
  assert.deepEqual([...tree.files], ["Basico/Intro/primeiro.json", "solto.json"]);

  const loaded = await api.read("Basico/Intro/primeiro.json");
  assert.equal(loaded.steps.length, 2);

  // Move arquivo
  await api.send("move", { from: "solto.json", to: "Basico/solto.json" });
  tree = await api.list();
  assert.ok(tree.files.includes("Basico/solto.json"));
  assert.ok(!tree.files.includes("solto.json"));

  // Move pasta com arquivos e subpasta
  await api.send("move", { from: "Basico", to: "Guia" });
  tree = await api.list();
  assert.deepEqual([...tree.folders], ["Guia", "Guia/Intro"]);
  assert.deepEqual([...tree.files], ["Guia/Intro/primeiro.json", "Guia/solto.json"]);

  // Excluir pasta sobe o conteúdo para a pasta pai sem apagar tutoriais
  await api.send("delete", { path: "Guia/Intro" });
  tree = await api.list();
  assert.deepEqual([...tree.folders], ["Guia"]);
  assert.deepEqual([...tree.files], ["Guia/primeiro.json", "Guia/solto.json"]);

  // Excluir arquivo apaga do banco
  await api.send("delete", { path: "Guia/solto.json" });
  tree = await api.list();
  assert.deepEqual([...tree.files], ["Guia/primeiro.json"]);
  await assert.rejects(() => api.read("Guia/solto.json"));
});

test("integração PaperDashTour.arquivos (all, current e open)", async () => {
  const { ctx } = loadTutorialsApp();
  const { api } = ctx.PaperDashTutorials;
  await api.send("save", { path: "Aulas/t1.json", data: sample(3) });

  const all = await ctx.PaperDashTour.arquivos.all();
  assert.equal(all.length, 1);
  assert.deepEqual([...all[0].path], ["Aulas"]);
  assert.equal(all[0].name, "t1.json");
  assert.equal(JSON.parse(all[0].data).steps.length, 3);

  ctx.PaperDashTutorials.window.selected = { kind: "file", id: "Aulas/t1.json" };
  const current = await ctx.PaperDashTour.arquivos.current();
  assert.equal(current.name, "t1.json");

  await ctx.PaperDashTour.arquivos.open({
    name: "importado.json",
    text: async () => JSON.stringify(sample(1))
  });
  const tree = await api.list();
  assert.ok(tree.files.includes("importado.json"));
  assert.ok(ctx.toasts.some((t) => t.kind === "success"));
});

test("listar, mover e excluir pastas não leem tutoriais que não mudam de lugar", async () => {
  const { ctx } = loadTutorialsApp();
  const { api, window: library } = ctx.PaperDashTutorials;
  await api.send("folder", { path: "Vazia" });
  for (const path of ["b.json", "Aulas/Intro/a.json", "Fora/c.json"]) await api.send("save", { path, data: sample(2) });

  // Conta os registros inteiros lidos do banco
  const db = vm.runInContext("DB", ctx);
  const tx = db._tx;
  let reads = 0;
  db._tx = (name, mode, fn) => tx.call(db, name, mode, (store) => fn(name !== "tutorials" ? store : {
    ...store,
    getAll: () => { const all = store.getAll(); reads += all.length; return all; },
    get: (id) => { const record = store.get(id); if (record) reads++; return record; }
  }));

  library.open = true;
  await library.refresh();
  const tree = await api.list();
  assert.equal(reads, 0);
  assert.deepEqual([...tree.folders], ["Aulas", "Aulas/Intro", "Fora", "Vazia"]);
  assert.deepEqual([...tree.files], ["Aulas/Intro/a.json", "Fora/c.json", "b.json"]);
  assert.deepEqual([...library.tree.files], [...tree.files]);

  await api.send("move", { from: "Aulas", to: "Guia" });
  assert.equal(reads, 1);
  await api.send("delete", { path: "Guia/Intro" });
  assert.equal(reads, 2);
  assert.deepEqual([...(await api.list()).files], ["Fora/c.json", "Guia/a.json", "b.json"]);
  assert.equal((await api.read("Guia/a.json")).steps.length, 2);
});
