// Quem vem de uma versão anterior à 1.15 não pode perder nada quando os ids e as chaves mudam de nome
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";

const root = process.env.PAPERDASH_RAIZ ? new URL(`file:///${process.env.PAPERDASH_RAIZ.replaceAll("\\", "/")}/`) : new URL("../../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const code = read("js/base/conversao.js");

// limit: tamanho máximo, como o do navegador
function open(values, { session = {}, limit = Infinity, copy = false, saved = [] } = {}) {
  const make = (data) => {
    const map = new Map(Object.entries(data)), size = (skip) => [...map].reduce((n, [k, v]) => n + (k === skip ? 0 : k.length + v.length), 0);
    const api = { getItem: (k) => map.get(k) ?? null, removeItem: (k) => void map.delete(k), setItem(k, v) { if (size(k) + k.length + v.length > limit) throw new Error("QuotaExceededError"); map.set(k, String(v)); } };
    return { map, store: new Proxy({}, { get: (_, k) => api[k], ownKeys: () => [...map.keys()], getOwnPropertyDescriptor: (_, k) => ({ value: map.get(k), enumerable: true, configurable: true }) }) };
  };
  const local = make(values), sess = make(session);
  const indexedDB = { open: () => { const r = {}; r.result = { createObjectStore() {}, close() {}, transaction: () => ({ objectStore: () => ({ put: (v) => saved.push(v.values) }) }) }; queueMicrotask(() => r.onsuccess?.()); return r; } };
  const window = { localStorage: local.store, sessionStorage: sess.store, PaperDashCopy: { active: copy } };
  const ctx = vm.createContext({ window, indexedDB, console: { warn() {} } });
  const run = () => vm.runInContext(code, ctx);
  run();
  return { local: () => Object.fromEntries([...local.map].filter(([k]) => k !== "paperdash-conversao")), session: () => Object.fromEntries(sess.map), set: (k, v) => local.map.set(k, v), names: window.PaperDashNames, run, saved };
}

const OLD = {
  "paperdash-board-prefs": '{"a":1}', "paperdash-board-files:paper:p1": '{"files":[1]}', "paperdash-board-files-win": "{}", "paperdash_custom_shapes_v1": "[1]", "paperdash_saved_subflows_v1": "[2]",
  "paperdash-radial-menu-config": "{}", "paperdash-cpp-drawer-size": "{}", "paperdash-cpp-plot-floating-size": "{}", "paperdash-cpp-studio-standalone": "{}", "paperdash-kanban-prefs-v1": "{}",
  "paperdash_md_studio_v1": '{"docs":[]}', "paperdash_md_studio_v1:p1": '{"docs":[{"id":"x"}]}', "paperdash_latex_prefs_v1": "{}", "paperdash_spice_active_v1": "c1", "paperdash_spice_prefs_v1": "{}",
  "paperdash_spice_examples_fs_v1": '{"files":[]}', "paperdash_spice_models_tree_v1": "{}", "paperdash-spice-radial-menu-config-v2": "{}", "paperdash-m3d-folders:p1": "[3]", "paperdash-m3d-last:p1": "m1",
  "paperdash-split-ratio": "60", "paperdash-overview-layout": '[["board"]]', "paperdash-sec-popover-offset": "{}", "paperdash-music-order": "[]",
  "paperdash-hidden-nav-tabs": '["cpp","board","results"]', "paperdash-nav-tab-order": '["kanban","overview","pdf"]', "paperdash-last-tab": "vault",
  "paperdash-module-state-v1": '{"board":{"installedVersion":"1.14.0"},"pdf":{}}', "paperdash-theme": "dark", "paperdash-graficos-last:p1": "g1", "outro-site": "x"
};
const NEW = {
  "paperdash-lousa-prefs": '{"a":1}', "paperdash-lousa-files:paper:p1": '{"files":[1]}', "paperdash-lousa-files-win": "{}", "paperdash-lousa-formas": "[1]", "paperdash-lousa-subfluxos": "[2]",
  "paperdash-lousa-menu-circular": "{}", "paperdash-lousa-cpp-drawer-size": "{}", "paperdash-lousa-cpp-plot-floating-size": "{}", "paperdash-cpp-studio-standalone": "{}", "paperdash-quadro-prefs-v1": "{}",
  "paperdash-markdown-documentos": '{"docs":[]}', "paperdash-markdown-documentos:p1": '{"docs":[{"id":"x"}]}', "paperdash-latex-prefs": "{}", "paperdash-spice-ativo": "c1", "paperdash-spice-prefs": "{}",
  "paperdash-spice-simulacoes": '{"files":[]}', "paperdash-spice-modelos": "{}", "paperdash-spice-menu-circular": "{}", "paperdash-model3d-folders:p1": "[3]", "paperdash-model3d-last:p1": "m1",
  "paperdash-pdf-divisao-ratio": "60", "paperdash-visao-geral-layout": '[["board"]]', "paperdash-secoes-balao": "{}", "paperdash-musica-order": "[]",
  "paperdash-hidden-nav-tabs": '["cpp","lousa","criticas"]', "paperdash-nav-tab-order": '["quadro","visao-geral","pdf"]', "paperdash-last-tab": "cofre",
  "paperdash-module-state-v1": '{"lousa":{"installedVersion":"1.14.0"},"pdf":{}}', "paperdash-theme": "dark", "paperdash-graficos-last:p1": "g1", "outro-site": "x"
};

test("converte tudo uma vez, e abrir de novo não muda mais nada", async () => {
  const app = open(OLD, { session: { "paperdash-last-tab": "study" } });
  assert.deepEqual(app.local(), NEW);
  assert.equal(app.session()["paperdash-last-tab"], "estudo-ativo");
  await null;
  assert.equal(app.saved.length, 1, "os valores antigos ficam guardados à parte");
  assert.equal(app.saved[0]["paperdash_md_studio_v1:p1"], OLD["paperdash_md_studio_v1:p1"]);
  app.run();
  assert.deepEqual(app.local(), NEW);
  await null;
  assert.equal(app.saved.length, 1);
});

test("sem espaço para duas cópias, troca uma pela outra sem perder o conteúdo", () => {
  const text = JSON.stringify({ docs: [{ id: "x", content: "a".repeat(3000) }] });
  const app = open({ "paperdash_md_studio_v1:p1": text, "paperdash-theme": "dark" }, { limit: 3400 });
  assert.equal(app.local()["paperdash-markdown-documentos:p1"], text);
  // Nem trocando cabe: fica com o nome antigo, inteiro
  const tight = open({ "paperdash_md_studio_v1:p1": text }, { limit: text.length + "paperdash_md_studio_v1:p1".length });
  assert.deepEqual(Object.values(tight.local()), [text]);
});

test("uma aba na versão anterior grava depois da conversão", async () => {
  const app = open({ "paperdash_md_studio_v1:p1": "v1", "paperdash_spice_prefs_v1": "a" });
  // Aqui ninguém mexeu: vale o que a aba antiga gravou
  app.set("paperdash_md_studio_v1:p1", "v2 da aba antiga");
  // Aqui os dois mudaram: vale o da versão nova, e o outro vai para a cópia de segurança
  app.set("paperdash-spice-prefs", "nova"); app.set("paperdash_spice_prefs_v1", "antiga");
  app.run();
  assert.deepEqual(app.local(), { "paperdash-markdown-documentos:p1": "v2 da aba antiga", "paperdash-spice-prefs": "nova" });
  await null;
  assert.equal(app.saved.at(-1).paperdash_spice_prefs_v1, "antiga");
});

test("limpeza pedida antes de atualizar aponta para o nome novo", () => {
  assert.equal(open({ "paperdash-clear-pending": "board" }).local()["paperdash-clear-pending"], "lousa");
  assert.deepEqual(JSON.parse(open({ "paperdash-clear-pending": '{"db":"localStorage","store":"paperdash_md_studio_v1","key":"x"}' }).local()["paperdash-clear-pending"]), { db: "localStorage", store: "paperdash-markdown-documentos", key: "x" });
  assert.equal(JSON.parse(open({ "paperdash-clear-pending": '{"db":"PaperDashDB","store":"boards","key":null}' }).local()["paperdash-clear-pending"]).store, "boards");
});

test("valor ilegível fica como estava, e a cópia de um tutorial não guarda nada", async () => {
  assert.equal(open({ "paperdash-hidden-nav-tabs": "{quebrado" }).local()["paperdash-hidden-nav-tabs"], "{quebrado");
  const app = open({ "paperdash-board-prefs": "1" }, { copy: true });
  assert.deepEqual(app.local(), { "paperdash-lousa-prefs": "1" });
  await null;
  assert.equal(app.saved.length, 0);
});

test("o roteiro de um tutorial antigo aponta para a aba certa", () => {
  const { names } = open({}), sel = "button[onclick=\"switchTab\\(\\'board\\'\\)\"]";
  const [step] = names.steps([{ tipo: "clicar", alvo: { sel, texto: "board" }, fim: { sel: "#board-viewport" } }]);
  assert.equal(step.alvo.sel, "button[onclick=\"switchTab\\(\\'lousa\\'\\)\"]");
  assert.equal(step.alvo.texto, "board");
  assert.equal(step.fim.sel, "#board-viewport");
});

test("as fichas e o código usam só os nomes novos", () => {
  const { names } = open({}), page = {};
  new Function("self", read("js/module-manifest.js"))(page);
  const m = page.PAPERDASH_MODULE_MANIFEST, known = new Set([...m.tabs, ...m.modules, ...m.extras, ...m.core.modules].map((x) => x.id));
  for (const [old, now] of Object.entries(names.TABS)) assert.ok(known.has(now) && !known.has(old), `${old} → ${now}`);
  for (const module of m.modules) if (module.formerId) assert.equal(names.tab(module.formerId), module.id);
  const left = [];
  for (const file of readdirSync(new URL("js", root), { recursive: true }).map((f) => f.replaceAll("\\", "/"))) {
    if (!/\.(js|json)$/.test(file) || /module-manifest|base\/conversao/.test(file)) continue;
    for (const [name] of read(`js/${file}`).matchAll(/paperdash[-_][\w-]*/g)) if (names.key(name) !== name) left.push(`${file}: ${name}`);
  }
  assert.deepEqual(left, []);
});
