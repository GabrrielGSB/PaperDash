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
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, String(v)), removeItem: (k) => void memory.delete(k) },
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

test("na troca, a gravação que esperava a vez grava o documento que saiu, e não toca no que entrou", async () => {
  const old = backup("v0"), other = backup("do outro", "p2");
  const tree = { "Meu.json": old, "Outro.json": other };
  const { auto, env, ctx } = load(tree);
  ctx.buildPaperJsonFilename = (paper) => (paper.paper_id === "p2" ? "Outro.json" : "Meu.json");
  await auto.remember("p1", "Meu.json", old);
  await auto.remember("p2", "Outro.json", other);
  let release;
  auto.enqueue(() => new Promise((done) => { release = done; }));
  await auto.beforeSwitch();
  Object.assign(ctx.APP, { currentPaper: { paper_id: "p2" }, scopeId: "p2" });
  env.note = "do que entrou";
  release();
  await auto.queue;
  assert.equal(noteIn(tree["Meu.json"]), "v1");
  assert.equal(tree["Outro.json"], other);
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

// Um aparelho que já conhece a cópia da pasta
async function known(options) {
  const old = backup("v0"), tree = { "Meu.json": old }, made = load(tree, options);
  await made.auto.remember("p1", "Meu.json", old);
  return { ...made, tree };
}
const full = (ctx) => { ctx.FolderSync.write = async () => { throw Object.assign(new Error("x"), { name: "QuotaExceededError" }); }; };

test("erro ao gravar avisa, no intervalo e na troca de documento", async () => {
  for (const save of [(auto) => auto.run(), async (auto) => { await auto.beforeSwitch(); await auto.queue; }]) {
    const { auto, env, ctx } = await known();
    full(ctx);
    await save(auto);
    assert.equal(auto.state.kind, "error");
    assert.equal(env.toasts.length, 1);
    assert.equal(env.button.dataset.autosave, "fail");
  }
});

test("desligar cancela a gravação que esperava na fila", async () => {
  const { auto, env } = await known();
  let release;
  auto.enqueue(() => new Promise((resolve) => { release = resolve; }));
  await null;
  auto.run();
  await auto.beforeSwitch();
  await new Promise((resolve) => setTimeout(resolve));
  auto.setMinutes(0);
  release();
  await auto.queue;
  assert.equal(env.writes, 0);
});

test("cópia ilegível não é tratada como ausente nem gravada por cima", async () => {
  const { auto, env, tree } = await known();
  tree["Meu.json"] = "{cortado";
  await auto.run();
  await auto.replace();
  assert.equal(auto.state.kind, "unreadable");
  assert.equal(env.writes, 0);
  assert.equal(env.button.dataset.autosave, "fail");
});

test("respeita o intervalo", async () => {
  const { auto } = await known();
  let runs = 0;
  auto.run = () => { runs++; };
  auto.lastRun = Date.now() - 4 * 60000;
  auto.tick();
  assert.equal(runs, 0);
  auto.lastRun = Date.now() - 6 * 60000;
  auto.tick();
  assert.equal(runs, 1);
});

test("não grava com a pessoa salvando nem no meio da troca, e dois pedidos juntos gravam uma vez", async () => {
  const { auto, env, ctx } = await known();
  ctx.FolderSync.busy = true;
  await auto.run();
  ctx.FolderSync.busy = false;
  ctx.APP.scopeId = "p2";
  await auto.run();
  assert.equal(env.writes, 0);
  ctx.APP.scopeId = "p1";
  auto.run();
  await auto.run();
  assert.equal(env.writes, 1);
});

test("substituir não vale para outro documento, e outro paper_id com o mesmo nome é recusado", async () => {
  const { auto, env, tree } = await known();
  tree["Meu.json"] = backup("fora");
  await auto.run();
  auto.state.paperId = "outro";
  await auto.replace();
  assert.equal(noteIn(tree["Meu.json"]), "fora");
  tree["Meu.json"] = backup("de outro documento", "p9");
  await auto.run();
  assert.equal(auto.state.kind, "absent");
  assert.equal(env.writes, 0);
});

test("atalho salva na pasta mesmo com o temporizador desligado e avisa o resultado", async () => {
  const { auto, env, tree } = await known({ minutes: 0 });
  await auto.saveByShortcut();
  assert.equal(env.writes, 1);
  assert.equal(noteIn(tree["Meu.json"]), "v1");
  assert.equal(env.flashes.at(-1), "is-autosaved");
  assert.match(env.toasts.at(-1), /Salvo na pasta/);

  // Sem mudança nova, não regrava e informa que já está atualizado
  await auto.saveByShortcut();
  assert.equal(env.writes, 1);
  assert.match(env.toasts.at(-1), /já está atualizado/);
});

test("atalho não cria cópia quando o projeto ainda não está na pasta e avisa", async () => {
  const { auto, env } = load({ "Outro.json": backup("v1", "p2") }, { minutes: 0 });
  await auto.saveByShortcut();
  assert.equal(env.writes, 0);
  assert.equal(auto.state.kind, "absent");
  assert.match(env.toasts.at(-1), /ainda não tem cópia/);
});

test("captura, bloqueio de atalho reservado, limpeza e disparo via keydown", async () => {
  const { auto, env } = await known({ minutes: 0 });
  const keyEvent = (overrides = {}) => {
    const ev = { key: "s", code: "KeyS", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, repeat: false, defaultPrevented: false, target: { closest: () => null }, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() {}, ...overrides };
    return ev;
  };

  auto.toggleAssignShortcut();
  assert.equal(auto.assigning, true);
  // Ctrl+T é reservado do navegador e não é aceito
  auto.handleCaptureKeydown(keyEvent({ key: "t", code: "KeyT", ctrlKey: true }));
  assert.equal(auto.shortcut(), null);
  assert.equal(auto.assigning, true);

  // Ctrl+S é aceito
  auto.handleCaptureKeydown(keyEvent({ key: "s", code: "KeyS", ctrlKey: true }));
  assert.equal(auto.assigning, false);
  assert.equal(auto.shortcut().label, "Ctrl+S");

  // Respeita quando um editor da aba já tratou o evento (defaultPrevented)
  const handled = keyEvent({ defaultPrevented: true });
  assert.equal(auto.handleShortcutKeydown(handled), false);
  assert.equal(env.writes, 0);

  // Dispara normalmente e bloqueia o "Salvar página" do navegador
  const press = keyEvent();
  assert.equal(auto.handleShortcutKeydown(press), true);
  assert.equal(press.defaultPrevented, true);
  await auto.queue;
  assert.equal(env.writes, 1);

  // Limpar remove o atalho
  auto.clearShortcut();
  assert.equal(auto.shortcut(), null);
});
