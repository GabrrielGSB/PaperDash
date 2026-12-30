/* Modelos do menu circular: o que fica guardado, o arquivo de exportação e o que entra no backup.
   Um modelo é a configuração que o editor (js/componentes/radial-editor.js) carrega e salva: { sections, shortcuts }.
   Cada módulo só enxerga os seus. A janela está em modelos-de-menu.js. */
(function (root) {
  "use strict";

  const STORE_KEY = "paperdash-menu-models";
  const FILE_TYPE = "paperdash-menu-models";
  const MODULES = { lousa: "Lousa", pdf: "Leitor de PDF", spice: "SPICE", model3d: "Modelagem 3D" };
  // Nome e id do modelo que sempre existe: aplicar é voltar ao menu de fábrica
  const DEFAULT_NAME = "Padrão";

  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const badKey = (k) => k === "__proto__" || k === "constructor" || k === "prototype";
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const clean = (name) => String(name ?? "").replace(/[\\/\u0000-\u001f]/g, "").trim().slice(0, 80);
  const cleanPath = (path) => String(path ?? "").split("/").map(clean).filter((p) => p && !badKey(p)).join("/");
  const inside = (path, dir) => path === dir || path.startsWith(`${dir}/`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const newId = () => `mm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  /* De qual módulo é este editor. Cada um tem páginas que os outros não têm, então os módulos não precisam dizer nada;
     um módulo novo informa `moduleId` ao abrir o editor. */
  function moduleOf(adapter) {
    if (MODULES[adapter?.moduleId]) return adapter.moduleId;
    const pages = new Set((adapter?.editablePages || []).map((p) => p.id));
    if (pages.has("subckts")) return "spice";
    if (pages.has("sketch")) return "model3d";
    if (pages.has("flowchart")) return "lousa";
    if (pages.has("draw") && pages.has("shapes") && pages.size === 3) return "pdf";
    return null;
  }

  // Só o que o editor entende, com textos onde se espera texto. Devolve null se não for um menu
  function cleanConfig(config) {
    if (!isObj(config) || !isObj(config.sections)) return null;
    const sections = {};
    for (const [id, sec] of Object.entries(config.sections)) {
      if (badKey(id) || !isObj(sec) || !Array.isArray(sec.items)) return null;
      const copy = { ...clone(sec), items: sec.items.filter((i) => typeof i === "string") };
      delete copy.unknown;
      sections[id] = copy;
    }
    return { sections, shortcuts: isObj(config.shortcuts) ? clone(config.shortcuts) : {} };
  }

  function readStore() {
    let data = null, raw = null;
    try {
      raw = root.localStorage.getItem(STORE_KEY);
      data = JSON.parse(raw || "null");
    } catch (_) {
      // Estragado: uma cópia fica guardada antes que a próxima gravação passe por cima
      try { if (raw) root.localStorage.setItem(`${STORE_KEY}-estragado`, raw); } catch (__) {}
    }
    return {
      version: 1,
      folders: isObj(data?.folders) ? data.folders : {},
      models: Array.isArray(data?.models) ? data.models.filter((m) => m && m.id && MODULES[m.module] && m.config) : []
    };
  }

  // Lança se o navegador não couber: quem chama avisa, e o que já estava guardado continua lá
  function writeStore(store) {
    root.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  }

  const foldersOf = (store, module) => (Array.isArray(store.folders[module]) ? store.folders[module] : []);
  const modelsOf = (store, module) => store.models.filter((m) => m.module === module);
  const get = (id) => readStore().models.find((m) => m.id === id) || null;

  // "Nome", "Nome (2)", "Nome (3)"…: nunca passa por cima de outro, nem usa o nome do Padrão
  function freeName(store, module, folder, name, exceptId = null) {
    const base = clean(name) || "Modelo";
    const taken = new Set(modelsOf(store, module).filter((m) => m.folder === folder && m.id !== exceptId).map((m) => m.name.toLocaleLowerCase("pt-BR")));
    taken.add(DEFAULT_NAME.toLocaleLowerCase("pt-BR"));
    let out = base;
    for (let n = 2; taken.has(out.toLocaleLowerCase("pt-BR")); n++) out = `${base} (${n})`;
    return out;
  }

  function addFolder(store, module, path) {
    const parts = cleanPath(path).split("/").filter(Boolean);
    const set = new Set(foldersOf(store, module));
    parts.forEach((_, i) => set.add(parts.slice(0, i + 1).join("/")));
    store.folders[module] = [...set];
  }

  function add(module, name, config, folder = "") {
    const safe = cleanConfig(config);
    if (!MODULES[module] || !safe) throw new Error("Este menu não pôde ser guardado como modelo.");
    const store = readStore(), path = cleanPath(folder);
    const model = { id: newId(), module, name: freeName(store, module, path, name), folder: path, config: safe, updated: Date.now() };
    store.models.push(model);
    if (path) addFolder(store, module, path);
    writeStore(store);
    return model;
  }

  function change(id, patch) {
    const store = readStore(), model = store.models.find((m) => m.id === id);
    if (!model) return null;
    const folder = patch.folder === undefined ? model.folder : cleanPath(patch.folder);
    model.name = freeName(store, model.module, folder, patch.name ?? model.name, id);
    model.folder = folder;
    if (patch.config) model.config = cleanConfig(patch.config) || model.config;
    model.updated = Date.now();
    writeStore(store);
    return model;
  }

  function remove(id) {
    const store = readStore();
    store.models = store.models.filter((m) => m.id !== id);
    writeStore(store);
  }

  function createFolder(module, parent = "") {
    const store = readStore(), prefix = parent ? `${parent}/` : "", set = new Set(foldersOf(store, module));
    let n = 1;
    while (set.has(`${prefix}pasta_${n}`)) n++;
    addFolder(store, module, `${prefix}pasta_${n}`);
    writeStore(store);
    return `${prefix}pasta_${n}`;
  }

  // Renomear ou mover uma pasta leva tudo o que está dentro. Falso se já houver outra no destino
  function moveFolder(module, from, to) {
    const store = readStore(), target = cleanPath(to);
    if (!target || target === from || inside(target, from) || foldersOf(store, module).includes(target)) return false;
    const moved = (p) => (inside(p, from) ? target + p.slice(from.length) : p);
    store.folders[module] = [...new Set(foldersOf(store, module).map(moved))];
    modelsOf(store, module).forEach((m) => { m.folder = moved(m.folder); });
    writeStore(store);
    return true;
  }

  // Excluir pasta nunca apaga modelos: o conteúdo sobe para a pasta de cima
  function removeFolder(module, path) {
    const store = readStore(), parent = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    store.folders[module] = foldersOf(store, module).filter((f) => !inside(f, path));
    modelsOf(store, module).filter((m) => inside(m.folder, path)).forEach((m) => {
      m.name = freeName(store, module, parent, m.name, m.id);
      m.folder = parent;
    });
    writeStore(store);
  }

  /* ---------- arquivo de exportação ---------- */
  // Um modelo ({ id }), uma pasta ({ folder }) ou tudo do módulo ({}); os caminhos saem a partir do que foi escolhido
  function exportData(module, { id = null, folder = "" } = {}) {
    const store = readStore();
    const models = modelsOf(store, module).filter((m) => (id ? m.id === id : !folder || inside(m.folder, folder)));
    const cut = folder ? folder.lastIndexOf("/") + 1 : 0;
    return {
      type: FILE_TYPE,
      version: 1,
      module,
      folders: id ? [] : foldersOf(store, module).filter((f) => !folder || inside(f, folder)).map((f) => f.slice(cut)),
      models: models.map((m) => ({ name: m.name, folder: id ? "" : m.folder.slice(cut), config: m.config }))
    };
  }

  // Lê e confere o arquivo sem gravar nada
  function parseImport(text, module) {
    let data = null;
    try { data = JSON.parse(text); } catch (_) { throw new Error("O arquivo não é um JSON válido."); }
    if (data?.type !== FILE_TYPE || !Array.isArray(data.models)) throw new Error("Este arquivo não é de modelos do menu circular.");
    if (data.module !== module) throw new Error(`Este arquivo é do menu de ${MODULES[data.module] || "outro módulo"}; aqui só entram modelos de ${MODULES[module]}.`);
    const models = data.models.map((m) => ({ name: clean(m?.name) || "Modelo", folder: cleanPath(m?.folder), config: cleanConfig(m?.config) }));
    if (models.some((m) => !m.config)) throw new Error("O arquivo tem um modelo incompleto ou estragado. Nada foi importado.");
    const folders = (Array.isArray(data.folders) ? data.folders : []).map(cleanPath).filter(Boolean);
    if (!models.length && !folders.length) throw new Error("O arquivo não tem nenhum modelo.");
    return { models, folders };
  }

  // Grava o que foi lido, dentro da pasta aberta; nome repetido fica com os dois
  function importData(module, { models, folders }, into = "") {
    const store = readStore(), prefix = into ? `${into}/` : "";
    folders.forEach((f) => addFolder(store, module, prefix + f));
    const added = models.map((m) => {
      const folder = cleanPath(prefix + m.folder);
      const model = { id: newId(), module, name: freeName(store, module, folder, m.name), folder, config: m.config, updated: Date.now() };
      store.models.push(model);
      if (folder) addFolder(store, module, folder);
      return model;
    });
    writeStore(store);
    return added;
  }

  // Comandos do modelo que não existem mais neste app (`known` = os ids que o editor conhece)
  function missing(config, known) {
    const ids = new Set();
    for (const sec of Object.values(config.sections)) {
      for (const id of sec.items) if (!known.has(id) && !(id.startsWith("page:") && config.sections[id.slice(5)])) ids.add(id);
    }
    return [...ids];
  }

  /* ---------- backup ---------- */
  function backupData() {
    const store = readStore();
    const hasFolders = Object.values(store.folders).some((list) => list?.length);
    return store.models.length || hasFolders ? { version: 1, folders: store.folders, models: store.models } : null;
  }

  // Junta o que veio no backup ao que já existe: nada é apagado, e um modelo mexido depois daqui não volta atrás
  function restoreBackup(data) {
    if (!isObj(data) || !Array.isArray(data.models)) return false;
    const store = readStore();
    const before = JSON.stringify(store);
    for (const [module, list] of Object.entries(isObj(data.folders) ? data.folders : {})) {
      if (MODULES[module] && Array.isArray(list)) list.forEach((f) => addFolder(store, module, f));
    }
    for (const incoming of data.models) {
      const config = cleanConfig(incoming?.config);
      if (!config || !MODULES[incoming.module] || typeof incoming.id !== "string") continue;
      const folder = cleanPath(incoming.folder), updated = Number(incoming.updated) || 0;
      const local = store.models.find((m) => m.id === incoming.id);
      if (local && (updated <= local.updated || (same(local.config, config) && local.name === incoming.name && local.folder === folder))) continue;
      const model = { id: incoming.id, module: incoming.module, name: freeName(store, incoming.module, folder, incoming.name, incoming.id), folder, config, updated };
      if (local) Object.assign(local, model);
      else store.models.push(model);
      if (folder) addFolder(store, model.module, folder);
    }
    if (JSON.stringify(store) === before) return false;
    writeStore(store);
    return true;
  }

  root.PDMenuModels = {
    STORE_KEY, MODULES, DEFAULT_NAME, moduleOf, cleanConfig, readStore, foldersOf, modelsOf, get,
    add, change, remove, createFolder, moveFolder, removeFolder, exportData, parseImport, importData, missing, backupData, restoreBackup
  };
})(typeof window !== "undefined" ? window : globalThis);
