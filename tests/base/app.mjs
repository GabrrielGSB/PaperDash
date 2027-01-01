// Carrega o núcleo do app no Node, com página, localStorage e banco falsos, para testar o que mexe em dados.
// Nenhum módulo é carregado: é a situação de quem não abriu (ou não baixou) nenhum deles.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = (process.env.PAPERDASH_RAIZ || fileURLToPath(new URL("../../", import.meta.url))).replace(/[\\/]?$/, "/");
const KEYS = { papers: "paper_id", user_states: "paper_id", pdfs: "slot_id", pdf_annotations: "pdf_key", pdf_files: "file_id", pdf_files_data: (r) => `${r.file_id} ${r.part}`, boards: "board_id", board_parts: (r) => `${r.board_id} ${r.part}`, board_assets: "asset_id", kanbans: "kanban_id",
  audio_tracks: "track_id", tutorials: "path", circuits: "circuit_id", spice_models: "model_id", models3d: "model_id", graphs: "graph_id", graph_presets: "preset_id", graph_style_snapshots: "style_id" };

const keyOf = (name, record) => (typeof KEYS[name] === "function" ? KEYS[name](record) : record[KEYS[name]]);

// Aceita qualquer leitura, chamada ou atribuição: a página não interessa aqui
const nothing = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : k === "then" ? undefined : k in t && k !== "name" && k !== "length" ? t[k] : (t[k] = k === "length" ? 0 : nothing())),
  apply: () => nothing(), set: (t, k, v) => { t[k] = v; return true; }
});

// Percorre [chave, registro], como o openCursor do IndexedDB
function cursorOver(rows) {
  const request = {};
  let at = 0;
  const step = () => setTimeout(() => {
    const row = rows[at++];
    request.result = row ? { primaryKey: row[0], value: row[1], continue: step } : null;
    request.onsuccess?.();
  });
  step();
  return request;
}

// O mínimo do IndexedDB para o banco próprio do LaTeX: { projects, snapshots }
function fakeIndexedDB(projects) {
  const stores = new Map(projects ? [["projects", new Map(projects.map((p) => [p.id, structuredClone(p)]))], ["snapshots", new Map()]] : []);
  const later = (target, value, ...events) => (setTimeout(() => { target.result = value; for (const e of events) target[e]?.(); }), target);
  const db = { objectStoreNames: { contains: (name) => stores.has(name) }, createObjectStore: (name) => void stores.set(name, new Map()), close() {}, transaction: (name) => {
    const rows = stores.get(name), tx = {};
    tx.objectStore = () => ({
      openCursor: () => cursorOver([...rows].map(([k, v]) => [k, structuredClone(v)])),
      getAll: () => { const r = later({}, structuredClone([...rows.values()])); setTimeout(() => tx.oncomplete?.()); return r; },
      put: (v) => { rows.set(v.id, structuredClone(v)); setTimeout(() => tx.oncomplete?.()); return {}; },
      delete: (id) => { rows.delete(id); setTimeout(() => tx.oncomplete?.()); return {}; }
    });
    return tx;
  } };
  return { stores, open: () => { const request = {}; request.result = db; setTimeout(() => { if (!stores.size) request.onupgradeneeded?.(); request.onsuccess?.(); }); return request; } };
}

export function openApp({ stores = {}, local = {}, latex, manifest } = {}) {
  const memory = new Map(Object.entries(local));
  const localStorage = new Proxy({
    getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => void memory.set(k, String(v)), removeItem: (k) => void memory.delete(k), clear: () => memory.clear(), key: (i) => [...memory.keys()][i] ?? null
  }, { get: (t, k) => (k === "length" ? memory.size : t[k] ?? memory.get(k)), ownKeys: () => [...memory.keys()], getOwnPropertyDescriptor: (_, k) => (memory.has(k) ? { value: memory.get(k), enumerable: true, configurable: true } : undefined) });
  const warnings = [];
  const ctx = vm.createContext({
    console: { ...console, warn: (...a) => warnings.push(a.map(String).join(" ")) }, localStorage, sessionStorage: localStorage, document: nothing(), navigator: { userAgent: "node", platform: "node" },
    location: { search: "", hash: "", href: "http://localhost/", protocol: "http:", hostname: "localhost" }, performance, URLSearchParams, URL, Blob, structuredClone, queueMicrotask, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, atob, btoa, fetch: () => Promise.reject(new Error("sem rede")), addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => "" }),
    indexedDB: fakeIndexedDB(latex), innerWidth: 1280, innerHeight: 800, Uint8Array, ArrayBuffer, Float32Array, Float64Array, Uint32Array, Uint16Array, Int32Array
  });
  ctx.document.baseURI = "http://localhost/";
  ctx.document.head.appendChild = (el) => setTimeout(() => el.onerror?.()); // sem rede: nenhum script chega
  ctx.window = ctx.self = ctx.globalThis = ctx;
  const run = (file) => vm.runInContext(readFileSync(root + file, "utf8"), ctx, { filename: file });
  if (manifest) vm.runInContext(manifest, ctx);
  else run("js/module-manifest.js");
  // Os arquivos do núcleo, na ordem da página
  const scripts = [...readFileSync(root + "index.html", "utf8").matchAll(/<script defer src="\.\/([^"]+)"/g)].map((m) => m[1]);
  for (const file of scripts.slice(scripts.indexOf("js/module-manifest.js") + 1, scripts.indexOf("js/base/inicio.js") + 1)) run(file);
  for (const module of [...ctx.PAPERDASH_MODULE_MANIFEST.core.modules, ...ctx.PAPERDASH_MODULE_MANIFEST.modules, ...ctx.PAPERDASH_MODULE_MANIFEST.extras]) for (const file of module.startup || []) if (existsSync(root + file)) run(file);

  const data = Object.fromEntries(Object.keys(KEYS).map((name) => [name, new Map((stores[name] || []).map((r) => [keyOf(name, r), structuredClone(r)]))]));
  const { DB } = ctx;
  // O banco devolve cópias, como o IndexedDB
  DB._tx = async (name, _mode, fn) => fn({
    getAll: () => structuredClone([...data[name].values()]), getAllKeys: () => [...data[name].keys()], get: (id) => structuredClone(data[name].get(id)),
    put: (r) => void data[name].set(keyOf(name, r), structuredClone(r)), delete: (id) => void data[name].delete(id), clear: () => data[name].clear()
  });
  // Várias tabelas de uma vez (as lousas): cada pedido já responde na hora
  DB.partsRange = (id) => ({ prefix: `${id} ` });
  DB._txAll = async (_names, _mode, fn) => fn((name) => ({
    get: (key) => structuredClone(data[name].get([key].flat().join(" "))), put: (r) => void data[name].set(keyOf(name, r), structuredClone(r)),
    delete: (key) => { for (const k of [...data[name].keys()]) if (key.prefix ? k.startsWith(key.prefix) : k === [key].flat().join(" ")) data[name].delete(k); }
  }), async (value) => value);
  const names = Object.keys(KEYS);
  DB.open = async () => ({
    objectStoreNames: { contains: (name) => names.includes(name), [Symbol.iterator]: () => names[Symbol.iterator]() },
    transaction: (name) => ({ objectStore: () => ({ openCursor: () => cursorOver([...data[name]].map(([k, v]) => [k, structuredClone(v)])) }) })
  });
  for (const name of ["renderHeader", "renderNavigation", "renderActiveModule", "renderAppSettingsOptions", "showToast", "closeModal", "loadStopwatchFromCurrentContext", "syncStopwatchToUserState"]) ctx[name] = () => {};
  const dump = () => ({
    stores: Object.fromEntries(Object.entries(data).filter(([, m]) => m.size).map(([name, m]) => [name, [...m.values()].sort((a, b) => (keyOf(name, a) < keyOf(name, b) ? -1 : 1))])),
    local: Object.fromEntries([...memory].sort()),
    ...(ctx.indexedDB.stores.get("projects")?.size ? { latex: [...ctx.indexedDB.stores.get("projects").values()] } : {})
  });
  return { ctx, DB, APP: ctx.APP, dump, warnings };
}
