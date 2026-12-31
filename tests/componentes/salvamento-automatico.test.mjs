// Salvamento automático na pasta de backup (js/componentes/arquivos/auto-backup.js)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const notFound = () => Object.assign(new Error("não há"), { name: "NotFoundError" });

// Uma pasta de mentira: { "nome.json": "texto", sub: { ... } }
function dirOf(tree) {
  const file = (name) => ({ kind: "file", getFile: async () => ({ text: async () => tree[name] }) });
  return {
    tree,
    async getFileHandle(name) { if (typeof tree[name] !== "string") throw notFound(); return file(name); },
    async getDirectoryHandle(name) { if (typeof tree[name] !== "object") throw notFound(); return dirOf(tree[name]); },
    async *entries() { for (const name of Object.keys(tree)) yield [name, typeof tree[name] === "string" ? file(name) : { kind: "directory", ...dirOf(tree[name]) }]; }
  };
}

const backup = (note, id = "p1") => JSON.stringify({ type: "backup", exported_at: note + Math.random(), paper_data: { paper_id: id }, note }, null, 2);

function load(tree, { minutes = 5, granted = true } = {}) {
  const memory = new Map([["paperdash-backup-auto", String(minutes)]]);
  const paper = { paper_id: "p1" };
  const env = { note: "v1", toasts: [], writes: 0, flashes: [] };
  env.button = {
    dataset: {},
    classList: { add: (name) => env.flashes.push(name), remove() {} },
    setAttribute() {},
    querySelector: () => null
  };
  const FolderSync = {
    handle: { name: "Backup", ...dirOf(tree) },
    supported: () => true,
    loadHandle: async () => {},
    allowed: async () => granted,
    async dir(path) { let d = this.handle; for (const n of path) d = await d.getDirectoryHandle(n); return d; },
    async write(dir, name, text) { env.writes++; dir.tree[name] = text; }
  };
  const ctx = vm.createContext({
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, String(v)) },
    crypto, TextEncoder, console: { warn() {} },
    FolderSync,
    APP: { currentPaper: paper, scopeId: "p1" },
    document: { getElementById: (id) => (id === "header-gdrive-btn" ? env.button : null) },
    escapeHtml: (s) => String(s),
    showToast: (message) => env.toasts.push(message),
    buildPaperJsonFilename: () => "Meu.json",
    buildPaperBackupPayload: async () => ({ payload: JSON.parse(backup(env.note)) })
  });
  ctx.window = ctx;
  vm.runInContext(readFileSync(new URL("../../js/componentes/arquivos/auto-backup.js", import.meta.url), "utf8"), ctx);
  return { auto: ctx.AutoBackup, env, paper, ctx };
}

const noteIn = (text) => JSON.parse(text).note;

test("desligado não toca na pasta", async () => {
  const tree = { "Meu.json": backup("v0") };
  const { auto, env } = load(tree, { minutes: 0 });
  await auto.run();
  assert.equal(env.writes, 0);
});

test("sem cópia na pasta, não cria uma", async () => {
  const { auto, env } = load({ "Outro.json": backup("v1", "p2") });
  await auto.run();
  assert.equal(auto.state.kind, "absent");
  assert.equal(env.writes, 0);
});

test("atualiza a cópia conhecida e só regrava quando o conteúdo muda", async () => {
  const old = backup("v0");
  const tree = { materias: { "Meu.json": old } };
  const { auto, env } = load(tree);
  await auto.remember("p1", "materias/Meu.json", old);
  await auto.run();
  assert.equal(noteIn(tree.materias["Meu.json"]), "v1");
  await auto.run();
  assert.equal(env.writes, 1);
  env.note = "v2";
  await auto.run();
  assert.equal(env.writes, 2);
  assert.equal(noteIn(tree.materias["Meu.json"]), "v2");
});

test("cópia alterada por fora só é substituída com confirmação", async () => {
  const tree = { "Meu.json": backup("de outro computador") };
  const { auto, env } = load(tree);
  await auto.run();
  assert.equal(auto.state.kind, "conflict");
  assert.equal(noteIn(tree["Meu.json"]), "de outro computador");
  await auto.run();
  assert.equal(env.toasts.length, 1, "avisa uma vez só");
  await auto.replace();
  assert.equal(noteIn(tree["Meu.json"]), "v1");
  tree["Meu.json"] = backup("mudou de novo");
  env.note = "v2";
  await auto.run();
  assert.equal(auto.state.kind, "conflict");
  assert.equal(noteIn(tree["Meu.json"]), "mudou de novo");
});

test("cópia igual ao que está aberto é adotada sem regravar", async () => {
  const { auto, env } = load({ "Meu.json": backup("v1") });
  await auto.run();
  assert.equal(auto.state.kind, "saved");
  assert.equal(env.writes, 0);
});

test("sem permissão, avisa e não grava", async () => {
  const { auto, env } = load({ "Meu.json": backup("v0") }, { granted: false });
  await auto.run();
  assert.equal(auto.state.kind, "locked");
  assert.equal(env.toasts.length, 1);
  assert.equal(env.writes, 0);
});

test("na troca de documento, o anterior ganha uma última cópia", async () => {
  const old = backup("v0");
  const tree = { "Meu.json": old };
  const { auto, ctx } = load(tree);
  await auto.remember("p1", "Meu.json", old);
  await auto.beforeSwitch();
  ctx.APP.currentPaper = { paper_id: "p2" };
  await auto.queue;
  assert.equal(noteIn(tree["Meu.json"]), "v1");
});

test("o ícone só pisca quando grava, e em âmbar só quando o problema aparece", async () => {
  const old = backup("v0");
  const tree = { "Meu.json": old };
  const { auto, env } = load(tree);
  await auto.remember("p1", "Meu.json", old);
  await auto.run();
  await auto.run();
  assert.deepEqual(env.flashes, ["is-autosaved"]);
  tree["Meu.json"] = backup("de outro computador");
  await auto.run();
  await auto.run();
  assert.deepEqual(env.flashes, ["is-autosaved", "is-autosave-fail"]);
  assert.equal(env.button.dataset.autosave, "fail");
  await auto.replace();
  assert.equal(env.button.dataset.autosave, undefined);
  assert.equal(env.flashes.at(-1), "is-autosaved");
});
