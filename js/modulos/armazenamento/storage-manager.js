// Página Armazenamento: quanto o PaperDash ocupa, memória, módulos (baixar e excluir) e dados guardados.
// O que cada módulo tem (arquivos e dados) vem de js/module-manifest.js, gerado dos modulo.json.
(() => {
  const STATE_KEY = "paperdash-module-state-v1";
  const PENDING_KEY = "paperdash-clear-pending";
  // Preferências do app e credenciais: aparecem, mas nunca são apagadas por aqui
  const PROTECTED_KEYS = ["paperdash-gdrive-client-id"];
  const manifest = () => window.PAPERDASH_MODULE_MANIFEST;
  const nameOf = (id) => (id === "core" ? "Núcleo do PaperDash" : MODULES.find((m) => m.id === id)?.label || manifest().extras.find((e) => e.id === id)?.label || id);
  const moduleOf = (id) => manifest().modules.find((m) => m.id === id);

  // Cor e ícone de um módulo, extra ou subitem vêm da ficha dele
  // Os modelos de IA (bg:…) usam a cor e o ícone da Lousa
  const cardOf = (id) => [...manifest().modules, ...manifest().extras, ...manifest().modules.flatMap((m) => m.subitems || [])].find((m) => m.id === (String(id).startsWith("bg:") ? "lousa" : id));
  const colorOf = (id) => cardOf(id)?.color || "#818cf8";
  const OWN_ICONS = {
    refresh: '<path stroke-linecap="round" stroke-linejoin="round" d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4"/>',
    chevron: '<path stroke-linecap="round" stroke-linejoin="round" d="M6 9.5l6 6 6-6"/>',
    dots: '<circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none"/>',
    trash: '<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
    export: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4m0 0L8 8m4-4l4 4M5 15v4a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-4"/>',
    shield: '<path stroke-linejoin="round" d="M12 3l7 3v6c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6z"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4"/>',
    shieldOff: '<path stroke-linejoin="round" d="M12 3l7 3v6c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6z"/><path stroke-linecap="round" d="M12 8v5M12 16.5h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path stroke-linecap="round" d="M12 11v5M12 8h.01"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'
  };
  const iconOf = (id) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">${OWN_ICONS[id] || cardOf(id)?.icon || MODULES.find((m) => m.id === (id === "core" ? "visao-geral" : id))?.icon || ""}</svg>`;
  const subitemOf = (id) => manifest().modules.flatMap((m) => m.subitems || []).find((s) => s.id === id);
  const tile = (id) => `<span class="storage-icon" style="--c:${colorOf(id)}">${iconOf(id)}</span>`;
  const esc = (v) => escapeHtml(String(v));
  const managed = async () => "caches" in window && (await caches.has("paperdash-modules-managed"));
  const registry = () => { try { return JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch (e) { return {}; } };
  const setRegistry = (id, value) => {
    const all = registry();
    if (value) all[id] = value; else delete all[id];
    localStorage.setItem(STATE_KEY, JSON.stringify(all));
  };

  const size = (bytes) => {
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const units = ["KiB", "MiB", "GiB", "TiB"];
    let value = bytes / 1024, i = 0;
    while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
    return `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 2 : value < 100 ? 1 : 0 })} ${units[i]}`;
  };
  const declared = (assets) => assets.reduce((sum, a) => sum + (manifest().sizes[a] || 0), 0);
  const assetsOf = (module) => module.assets.concat(module.libAssets || []);

  /* ---------------- medição ---------------- */
  // Bytes guardados nos caches escolhidos, arquivo a arquivo (um de cada vez)
  async function cacheFiles(match) {
    const files = [];
    if (!("caches" in window)) return files;
    for (const name of (await caches.keys()).filter(match)) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const path = new URL(request.url).pathname;
        files.push({ path, bytes: response ? (await response.blob()).size : 0 });
      }
    }
    return files;
  }

  function weigh(value, seen = new Set()) {
    if (value == null) return 0;
    if (typeof value === "string") return value.length; // aproximação: 1 byte por caractere
    if (typeof value === "number") return 8;
    if (typeof value === "boolean") return 4;
    if (value instanceof Blob) return value.size;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value.byteLength;
    if (typeof value !== "object" || seen.has(value)) return 0;
    seen.add(value);
    return Object.entries(value).reduce((sum, [key, item]) => sum + key.length + weigh(item, seen), 0);
  }

  // Abre um banco só se ele já existe (medir não deve criar nada)
  async function openDb(name) {
    if (name === "PaperDashDB") return DB.available ? DB.open() : null;
    if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === name)) return null;
    return new Promise((resolve) => {
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => request.transaction.abort();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  }

  const NAME_FIELDS = ["title", "name", "nome", "filename", "fileName", "file_name", "paper_title"];
  const DATE_FIELDS = ["updatedAt", "updated_at", "lastModified", "last_modified", "savedAt", "saved_at", "createdAt", "created_at", "added_at", "timestamp"];

  function describe(value, key, bytes) {
    const source = value?.metadata && typeof value.metadata === "object" ? { ...value.metadata, ...value } : value || {};
    const name = NAME_FIELDS.map((f) => source[f]).find((v) => typeof v === "string" && v.trim());
    const when = DATE_FIELDS.map((f) => source[f]).find(Boolean);
    const date = when ? new Date(when) : null;
    return { key, bytes, name: name || String(key), date: date && !isNaN(date) ? date.toLocaleDateString("pt-BR") : "" };
  }

  // Registros de uma tabela, um a um (sem guardar o conteúdo na memória)
  function storeItems(db, store) {
    return new Promise((resolve) => {
      const items = [];
      if (!db.objectStoreNames.contains(store)) return resolve(items);
      const request = db.transaction(store, "readonly").objectStore(store).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(partsTable(store) ? addParts(db, partsTable(store), items) : items);
        items.push(describe(cursor.value, cursor.primaryKey, weigh(cursor.value)));
        cursor.continue();
      };
      request.onerror = () => resolve(items);
    });
  }

  // Alguns registros têm os pedaços em outra tabela (DB.PARTS): aqui, contam como uma coisa só
  const partsTable = (store) => DB.PARTS[store];
  const isPartsTable = (store) => Object.values(DB.PARTS).includes(store);
  function addParts(db, store, items) {
    return new Promise((resolve) => {
      if (!db.objectStoreNames.contains(store)) return resolve(items);
      const byKey = new Map(items.map((item) => [item.key, item])), request = db.transaction(store, "readonly").objectStore(store).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(items);
        const owner = byKey.get(cursor.primaryKey[0]);
        if (owner) owner.bytes += weigh(cursor.value);
        cursor.continue();
      };
      request.onerror = () => resolve(items);
    });
  }

  const keysFor = (patterns) => Object.keys(localStorage).filter((key) =>
    patterns.some((p) => (p.endsWith("*") ? key.startsWith(p.slice(0, -1)) : key === p)));
  const keyBytes = (key) => (key.length + (localStorage.getItem(key) || "").length) * 2;

  // Uma "tabela" do localStorage é uma chave; os documentos do Markdown aparecem um a um
  const isMarkdown = (key) => /^paperdash-markdown-documentos(:|$)/.test(key);
  function localTable(key) {
    const table = { db: "localStorage", store: key, items: null };
    if (isMarkdown(key)) {
      try {
        table.items = JSON.parse(localStorage.getItem(key)).docs.map((d) => describe(d, d.id, weigh(d) * 2));
      } catch (e) { /* formato desconhecido: trata como uma chave comum */ }
    }
    table.items ||= [{ key: null, name: key, date: "", bytes: keyBytes(key) }];
    return table;
  }

  async function dataWeight(data) {
    const tables = [];
    for (const { db: name, stores } of data.idb) {
      const db = await openDb(name).catch(() => null);
      if (!db) continue;
      for (const store of stores) if (!isPartsTable(store)) tables.push({ db: name, store, items: await storeItems(db, store), protected: name === "PaperDashFolder" });
      if (name !== "PaperDashDB") db.close();
    }
    for (const key of keysFor(data.localStorage)) tables.push({ ...localTable(key), protected: PROTECTED_KEYS.includes(key) });
    for (const t of tables) t.bytes = t.db === "localStorage" ? keyBytes(t.store) : t.items.reduce((s, i) => s + i.bytes, 0);
    const detail = tables.filter((t) => t.items.length).map((t) => ({ source: `${t.db} / ${t.store}`, records: t.items.length, bytes: t.bytes }));
    return { bytes: detail.reduce((sum, d) => sum + d.bytes, 0), detail, tables };
  }

  /* ---------------- tirar o fundo de imagens, na Lousa ---------------- */
  // Os modelos de IA, um a um. A lista é da Lousa; sem ela carregada, não há o que mostrar
  const bgModels = () => (typeof BoardEditor !== "undefined" ? BoardEditor.bgModels : null);
  async function cutModels() {
    const models = bgModels(), have = models && await models.installed().catch(() => new Set());
    return models ? models.LIST.map((m) => ({ id: `bg:${m.id}`, model: m.id, label: `Tirar fundo: ${m.name}`, code: have.has(m.id) ? m.size : 0, installed: have.has(m.id), download: m.size })) : [];
  }

  // As imagens de antes de tirar o fundo: citadas só como originais. A que também está à vista em outro lugar fica de fora
  async function cutOriginals() {
    if (!DB.available) return [];
    const db = await DB.open(), originals = new Map(), used = new Set(), seen = new Set();
    const scan = (value) => {
      if (!value || typeof value !== "object" || value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value) || seen.has(value)) return;
      seen.add(value);
      if (Array.isArray(value)) return value.forEach(scan);
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === "object") { used.add(key); scan(item); }
        else if (key === "originalAssetId") { if (item) originals.set(item, value.alt || originals.get(item) || "Imagem"); }
        else if (typeof item !== "string") continue;
        else if (item.length <= 80 && !item.includes("pd-asset:")) used.add(item);
        else for (const [, id] of item.matchAll(/pd-asset:\/\/([\w-]+)/g)) used.add(id);
      }
    };
    const visit = (store) => new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(store)) return resolve();
      const request = db.transaction(store, "readonly").objectStore(store).openCursor();
      request.onsuccess = () => { const cursor = request.result; if (!cursor) return resolve(); scan(cursor.value); cursor.continue(); };
      request.onerror = () => reject(request.error);
    });
    if (typeof BoardEditor !== "undefined") await BoardEditor.flushBoardSave?.();
    const skip = new Set(["board_assets", "pdfs", "pdf_files_data", "audio_tracks", "pdf_annotations"]);
    for (const store of db.objectStoreNames) if (!skip.has(store)) await visit(store);
    scan(APP.boardMemory);
    if (typeof BoardEditor !== "undefined") scan([BoardEditor.board, BoardEditor._groupStack, BoardEditor.clipboard]);
    const found = [];
    for (const [id, name] of originals) {
      const record = used.has(id) ? null : await DB.getBoardAsset(id).catch(() => null);
      if (record) found.push({ id, name, bytes: weigh(record), date: record.created_at ? new Date(record.created_at).toLocaleDateString("pt-BR") : "" });
    }
    return found.sort((a, b) => b.bytes - a.bytes);
  }

  async function measureAll() {
    const m = manifest();
    const estimate = (await navigator.storage?.estimate?.().catch(() => null)) || null;
    const persisted = (await navigator.storage?.persisted?.().catch(() => null)) ?? null;
    const separated = await managed();
    const shell = await cacheFiles((n) => n.startsWith("paperdash-pwa-"));
    const items = [];
    const inShell = (assets) => {
      const paths = new Set(assets.map((a) => new URL(a, document.baseURI).pathname));
      return shell.filter((f) => paths.has(f.path));
    };
    const total = (files) => files.reduce((sum, f) => sum + f.bytes, 0);

    for (const module of m.modules) {
      let files = await cacheFiles((n) => isCacheOf(module)(n) || n === module.libCache);
      if (!separated) files = inShell(assetsOf(module));
      const state = ModuleState.removed.has(module.id) ? "missing" : "installed";
      const item = { id: module.id, state, code: total(files), files, download: declared(assetsOf(module)), data: await dataWeight(module.data), at: registry()[module.id]?.installedAt, version: registry()[module.id]?.installedVersion, subitems: [] };
      for (const sub of module.subitems || []) {
        const paths = new Set(sub.assets.map((a) => new URL(a, document.baseURI).pathname)); // no mesmo cache pode haver mais: os modelos de IA da Lousa
        const stored = (await cacheFiles((n) => n === sub.cacheName)).filter((f) => paths.has(f.path));
        item.subitems.push({ id: sub.id, label: sub.label, code: total(stored), installed: stored.length >= sub.assets.length, download: declared(sub.assets) });
      }
      if (module.id === "lousa") item.subitems.push(...await cutModels());
      items.push(item);
    }
    const extras = [];
    for (const extra of m.extras) {
      const files = inShell(extra.assets);
      extras.push({ id: extra.id, state: "extra", code: total(files), files, data: await dataWeight(extra.data), subitems: [] });
    }
    // O resto do que o app guardou em preferências entra no núcleo (e nunca é apagado)
    const claimed = [...m.modules, ...m.extras].flatMap((i) => keysFor(i.data.localStorage));
    const others = Object.keys(localStorage).filter((k) => k.startsWith("paperdash") && !claimed.includes(k) && k !== STATE_KEY && k !== PENDING_KEY);
    const coreData = await dataWeight({ idb: m.core.data.idb, localStorage: others });
    coreData.tables.forEach((t) => { if (t.db === "localStorage") t.protected = true; });
    const owned = new Set([...items, ...extras].flatMap((i) => i.files.map((f) => f.path)));
    const coreFiles = shell.filter((f) => !owned.has(f.path));
    const core = { id: "core", state: "core", code: total(coreFiles), files: coreFiles, data: coreData, subitems: [] };

    const code = [core, ...items, ...extras].reduce((sum, i) => sum + i.code + i.subitems.reduce((s, x) => s + x.code, 0), 0);
    const data = [core, ...items, ...extras].reduce((sum, i) => sum + i.data.bytes, 0);
    const originals = await cutOriginals().catch((e) => { console.warn("Aviso ao procurar imagens originais:", e); return []; });
    return { originals, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null, persisted, separated, core, items, extras, code, data };
  }

  /* ---------------- baixar e excluir ---------------- */
  // Só grava depois de receber tudo: download pela metade nunca conta como baixado
  async function downloadAssets(groups, onProgress, signal) {
    const all = groups.flatMap((g) => g.assets.map((asset) => ({ ...g, asset })));
    const received = [];
    for (const [i, item] of all.entries()) {
      onProgress?.(i, all.length);
      const response = await fetch(item.asset, { cache: "reload", signal });
      if (!response.ok) throw new Error(`não foi possível baixar ${item.asset}`);
      received.push({ ...item, response: new Response(await response.blob(), { headers: response.headers }) });
    }
    for (const { cache, asset, response } of received) await (await caches.open(cache)).put(asset, response);
    onProgress?.(all.length, all.length);
  }

  async function downloadModule(id, onProgress, signal) {
    const module = moduleOf(id), version = manifest().version;
    const name = `paperdash-module-${id}-v${version}`;
    const groups = [{ cache: name, assets: module.assets }];
    if (module.libCache) groups.push({ cache: module.libCache, assets: module.libAssets });
    await downloadAssets(groups, onProgress, signal);
    for (const key of await caches.keys()) if (isCacheOf(module)(key) && key !== name) await caches.delete(key);
    setRegistry(id, { installedVersion: version, installedAt: Date.now() });
    await ModuleState.refresh();
    if (module.boot) await loadBootModules();
    if (module.boot) await window[module.global]?.loadForCurrentContext();
    renderNavigation();
  }

  async function removeModule(id) {
    const module = moduleOf(id);
    for (const key of await caches.keys()) if (isCacheOf(module)(key) || key === module.libCache) await caches.delete(key);
    // Cópias que tenham ficado no cache do núcleo
    for (const key of (await caches.keys()).filter((k) => k.startsWith("paperdash-pwa-"))) {
      const cache = await caches.open(key);
      for (const asset of assetsOf(module)) await cache.delete(asset, { ignoreSearch: true });
    }
    setRegistry(id, null);
    await ModuleState.refresh();
    renderNavigation();
  }

  /* ---------------- limpar dados ---------------- */
  // Apagar com o módulo na memória deixaria ele regravar por cima: marca, recarrega e apaga na abertura
  function clearModuleData(id) {
    localStorage.setItem(PENDING_KEY, id);
    location.reload();
  }

  const eraseSpec = (id) => (id === "core" ? { data: manifest().core.data, erases: "os artigos importados, o progresso, as notas e os flashcards" }
    : moduleOf(id) || manifest().extras.find((e) => e.id === id));
  // Núcleo e extras trabalham desde a abertura; os demais, só depois de abertos
  const inMemory = (id) => (ModuleState.loaded[id] ? ModuleState.loaded[id]() : true);

  function done(request) {
    return new Promise((resolve, reject) => {
      request.oncomplete = resolve;
      request.onerror = () => reject(request.error);
    });
  }

  // Apaga um registro (ref.key) ou a tabela inteira
  async function eraseRecords(ref) {
    if (ref.db === "localStorage") {
      if (ref.key == null) return localStorage.removeItem(ref.store);
      const state = JSON.parse(localStorage.getItem(ref.store));
      const gone = new Set([ref.key]);
      for (let size0 = 0; size0 !== gone.size;) {
        size0 = gone.size;
        state.docs.forEach((d) => { if (gone.has(d.parentId)) gone.add(d.id); });
      }
      state.docs = state.docs.filter((d) => !gone.has(d.id));
      if (gone.has(state.activeDocId)) state.activeDocId = state.docs[0]?.id || null;
      return localStorage.setItem(ref.store, JSON.stringify(state));
    }
    const db = await openDb(ref.db);
    if (!db) return;
    const parts = ref.db === "PaperDashDB" && partsTable(ref.store), tx = db.transaction(parts ? [ref.store, parts] : ref.store, "readwrite");
    const store = tx.objectStore(ref.store);
    if (ref.key == null) store.clear(); else store.delete(ref.key);
    if (parts && ref.key == null) tx.objectStore(parts).clear();
    else if (parts) tx.objectStore(parts).delete(DB.partsRange(ref.key));
    await done(tx);
    if (ref.db !== "PaperDashDB") db.close();
  }

  async function runPendingClear() {
    const pending = localStorage.getItem(PENDING_KEY);
    localStorage.removeItem(PENDING_KEY);
    if (!pending) return;
    const note = (text) => setTimeout(() => showToast(text, "success"), 800);
    if (pending.startsWith("{")) {
      const ref = JSON.parse(pending);
      await eraseRecords(ref);
      return note(ref.key == null ? `Tabela ${ref.store} limpa.` : "Registro excluído.");
    }
    const spec = eraseSpec(pending);
    if (!spec?.erases) return;
    for (const { db: name, stores } of spec.data.idb) {
      if (name === "PaperDashDB") {
        for (const store of stores) await eraseRecords({ db: name, store });
      } else {
        await new Promise((resolve) => {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = request.onerror = resolve;
          request.onblocked = () => { showToast("Feche as outras abas do PaperDash e tente de novo.", "info"); resolve(); };
        });
      }
    }
    keysFor(spec.data.localStorage).filter((key) => !PROTECTED_KEYS.includes(key)).forEach((key) => localStorage.removeItem(key));
    if (pending === "core") localStorage.removeItem("paperdash-last-paper");
    note(`Dados apagados: ${nameOf(pending)}.`);
  }

  /* ---------------- exportar ---------------- */
  // Arquivos (Blob, bytes) vão dentro do JSON em base64
  async function plain(value) {
    if (value instanceof Blob) return { __tipo: "arquivo", mime: value.type, base64: await base64(value) };
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return { __tipo: "bytes", base64: await base64(new Blob([value])) };
    if (Array.isArray(value)) return Promise.all(value.map(plain));
    if (value && typeof value === "object" && !(value instanceof Date)) {
      return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await plain(v)])));
    }
    return value;
  }

  const base64 = (blob) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.readAsDataURL(blob);
  });

  async function readRecords(table, key) {
    if (table.db === "localStorage") {
      const raw = localStorage.getItem(table.store);
      if (key == null) return [{ chave: table.store, valor: raw }];
      return [{ chave: key, valor: JSON.parse(raw).docs.find((d) => d.id === key) }];
    }
    const db = await openDb(table.db);
    const records = await new Promise((resolve) => {
      const found = [];
      const request = db.transaction(table.store, "readonly").objectStore(table.store).openCursor(key ?? undefined);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(found);
        found.push({ chave: cursor.primaryKey, valor: cursor.value });
        cursor.continue();
      };
      request.onerror = () => resolve(found);
    });
    if (table.db !== "PaperDashDB") db.close();
    if (table.store === "boards") for (const record of records) if (record.valor?.format === 2) record.valor = await DB.getBoard(record.chave);
    return records;
  }

  async function exportJSON(module, table, item) {
    const registros = await plain(await readRecords(table, item?.key));
    saveJSON({ modulo: nameOf(module), banco: table.db, tabela: table.store, registros }, item?.name || table.store);
  }

  function saveJSON(data, name) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${name.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    showToast("Exportado em JSON.", "success");
  }

  /* ---------------- interface ---------------- */
  function ask({ title, text, ok, danger, word, check }) {
    return new Promise((resolve) => {
      const box = document.createElement("div");
      box.className = "storage-dialog";
      box.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <h3>${esc(title)}</h3><p>${esc(text)}</p>
        ${check ? `<label class="storage-check"><input type="checkbox" checked> ${esc(check)}</label>` : ""}
        ${word ? `<label>Digite <b>${esc(word)}</b> para confirmar<input type="text" autocomplete="off"></label>` : ""}
        <div><button type="button" class="storage-btn" data-no>Cancelar</button><button type="button" class="storage-btn ${danger ? "danger" : "primary"}" data-yes${word ? " disabled" : ""}>${esc(ok)}</button></div></div>`;
      const close = (value) => { document.removeEventListener("keydown", onKey, true); box.remove(); resolve(value); };
      const onKey = (e) => {
        if (e.key === "Escape") { e.stopPropagation(); close(null); }
        // Enter confirma, a não ser que o foco esteja em Cancelar
        else if (e.key === "Enter" && !e.repeat && !e.target.closest?.("[data-no]")) { e.preventDefault(); e.stopPropagation(); box.querySelector("[data-yes]").click(); }
      };
      box.addEventListener("click", (e) => {
        if (e.target === box || e.target.closest("[data-no]")) close(null);
        else if (e.target.closest("[data-yes]")) close({ check: !!box.querySelector("[type=checkbox]")?.checked });
      });
      box.querySelector("[type=text]")?.addEventListener("input", (e) => { box.querySelector("[data-yes]").disabled = e.target.value.trim().toLowerCase() !== word.toLowerCase(); });
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(box);
      (box.querySelector("[type=text]") || box.querySelector("[data-yes]")).focus();
    });
  }

  let last = null, running = null, timer = null, round = 0;
  let persisted = "checking", query = "";
  let leftovers = null; // o que sobrou de documentos excluídos (sobras.js); null enquanto procura
  const sections = { overview: true, memory: true, modules: true, leftovers: true, originals: true, data: true };
  const detailed = new Set(), foldedGroups = new Set(), openTables = new Set();

  const button = (act, id, label, cls = "", more = "") => `<button type="button" class="storage-btn ${cls}" data-act="${act}" data-id="${id}" ${more}>${label}</button>`;
  const iconButton = (act, id, icon, label, cls = "", more = "") => `<button type="button" class="storage-iconbtn ${cls}" data-act="${act}" data-id="${esc(id)}" title="${esc(label)}" aria-label="${esc(label)}" ${more}>${iconOf(icon)}</button>`;
  const weightOf = (item) => item.code + item.data.bytes + item.subitems.reduce((s, x) => s + x.code, 0);
  const allItems = () => [last.core, ...last.items, ...last.extras];
  const records = (n) => `${n} ${n === 1 ? "registro" : "registros"}`;

  function progress() {
    return `<p class="storage-progress"><progress max="${running.total || 1}" value="${running.done || 0}"></progress><span>${running.done || 0} de ${running.total || "…"} arquivos</span></p>`;
  }

  function details(item) {
    if (!detailed.has(item.id)) return "";
    return `<div class="storage-details"><h4>Arquivos</h4><ul>${item.files.slice().sort((a, b) => b.bytes - a.bytes).map((f) => `<li><span>${esc(f.path.replace(/^\//, "") || "index.html")}</span><b>${size(f.bytes)}</b></li>`).join("") || "<li><span>Nenhum arquivo guardado.</span></li>"}</ul>
      ${item.data.detail.length ? `<h4>Dados guardados (estimado)</h4><ul>${item.data.detail.map((d) => `<li><span>${esc(d.source)} · ${records(d.records)}</span><b>${size(d.bytes)}</b></li>`).join("")}</ul>` : ""}
      ${item.at ? `<p>Baixado em ${new Date(item.at).toLocaleDateString("pt-BR")}${item.version ? ` · versão ${esc(item.version)}` : ""}</p>` : ""}</div>`;
  }

  function row(item, max) {
    const downloading = running?.id === item.id;
    const missing = item.state === "missing" && !downloading;
    const actions = [];
    if (downloading) actions.push(button("cancel", item.id, "Cancelar"));
    else if (missing) actions.push(button("download", item.id, "Baixar", "primary"));
    else if (item.state === "installed") actions.push(button("remove", item.id, "Excluir", "danger"));
    actions.push(iconButton("menu", item.id, "dots", `Mais ações de ${nameOf(item.id)}`, "", 'aria-haspopup="menu"'));
    const badge = item.state === "core" ? '<span class="storage-tag core">Núcleo</span>' : item.state === "extra" ? '<span class="storage-tag">Parte do app</span>' : "";
    const weights = missing ? `Baixar ocupa <b>~${size(item.download)}</b>${item.data.bytes ? ` · Dados guardados <b>${size(item.data.bytes)}</b>` : ""}`
      : `Código <b>${size(item.code)}</b> · Dados <b>${size(item.data.bytes)}</b>`;
    const subs = item.subitems.map((sub) => `<div class="storage-row sub${sub.installed ? "" : " missing"}">${tile(sub.id)}
      <div class="storage-main"><p class="storage-name">${esc(sub.label)}</p><p class="storage-weights">${sub.installed ? `Código <b>${size(sub.code)}</b>` : `Baixar ocupa <b>~${size(sub.download)}</b>`}</p></div>
      <div class="storage-actions">${button(sub.installed ? "wasm-remove" : "wasm-download", sub.id, sub.installed ? "Excluir" : "Baixar", sub.installed ? "danger" : "primary")}</div></div>`).join("");
    return `<div class="storage-row${missing ? " missing" : ""}">${tile(item.id)}
      <div class="storage-main">
        <p class="storage-name">${esc(nameOf(item.id))} ${badge}</p>
        <p class="storage-weights">${weights}</p>
        ${item.id === "core" ? '<p class="storage-weights">Visão Geral, Seções, Glossário, Cofre, Críticas, Estudo Ativo e bibliotecas compartilhadas</p>' : ""}
        <span class="storage-meter"><i style="width:${weightOf(item) ? Math.max(1.5, (weightOf(item) / max) * 100) : 0}%;background:${colorOf(item.id)}"></i></span>
      </div>
      <div class="storage-actions">${actions.join("")}</div>
      ${downloading ? progress() : ""}${details(item)}</div>${subs}`;
  }

  function overview(info) {
    const own = info.code + info.data;
    const used = info.usage ?? own;
    const other = Math.max(0, used - own);
    const whole = Math.max(used, own) || 1;
    const app = info.core.code + info.extras.reduce((s, x) => s + x.code, 0);
    const parts = [["Código dos módulos baixados", info.code - app, "modules"], ["Dados dos módulos (estimado)", info.data, "data"], ["Núcleo e bibliotecas compartilhadas", app, "core"], ["Outros / overhead do navegador", other, "other"]];
    const shield = persisted === "unsupported" ? `${iconOf("shieldOff")}<span><b>Não suportado aqui</b></span>`
      : persisted === "checking" ? `${iconOf("shield")}<span>Verificando a proteção contra limpeza automática…</span>`
      : persisted ? `${iconOf("shield")}<span class="ok">Protegido contra limpeza automática</span>`
      : `${iconOf("shieldOff")}<span>O navegador pode limpar os dados se faltar espaço no aparelho.</span>${button("persist", "", "Proteger dados")}`;
    return `<p class="storage-big">${size(used)} <small>${info.usage == null ? "medido pelo app (o navegador não informa o total)" : `usados de ~${size(info.quota)} disponíveis · estimativa do navegador`}</small></p>
      <div class="storage-bar">${parts.filter(([, v]) => v / whole >= 0.01).map(([l, v, c]) => `<i class="${c}" style="width:${(v / whole) * 100}%" title="${l}: ${size(v)}"></i>`).join("")}</div>
      <ul class="storage-legend">${parts.map(([label, v, c]) => `<li><i class="${c}"></i>${label} <b>${size(v)}</b></li>`).join("")}</ul>
      <div class="storage-persist ${persisted === true ? "on" : persisted === false ? "off" : ""}">${shield}</div>
      <p class="storage-notice">${iconOf("info")}<span>A proteção é habilitada automaticamente quando necessário, mas alguns navegadores ainda podem apagar os dados — <b>faça backup com frequência</b>.</span></p>
      ${info.separated ? "" : '<p class="storage-note">Baixar e excluir ficam disponíveis depois que o app terminar de se instalar (recarregue a página).</p>'}`;
  }

  function sessionIcons() {
    return MODULES.map((m) => {
      const on = ModuleState.loaded[m.id] ? ModuleState.loaded[m.id]() : true;
      const label = `${m.label} — ${on ? "carregado nesta sessão" : "não carregado"}`;
      return `<span class="storage-session${on ? " on" : ""}" tabindex="0" role="img" data-name="${esc(m.label)}" aria-label="${esc(label)}"><span class="nav-icon-3d" data-active="${on}">${iconOf(m.id)}</span></span>`;
    }).join("");
  }

  async function memory() {
    const box = document.getElementById("storage-heap");
    if (!box || APP.activeTab !== "armazenamento") { clearInterval(timer); timer = null; return; }
    if (document.visibilityState !== "visible") return;
    const heap = performance.memory;
    box.innerHTML = `<h4>Memória JavaScript (heap)</h4>${heap
      ? `<p class="storage-big">${size(heap.usedJSHeapSize)} <small>em uso</small></p><div class="storage-bar thin"><i class="modules" style="width:${(heap.usedJSHeapSize / heap.totalJSHeapSize) * 100}%"></i></div>`
      : '<p class="storage-note">Este navegador não expõe a medição de memória da página.</p>'}`;
    if (window.crossOriginIsolated && performance.measureUserAgentSpecificMemory) {
      const full = await performance.measureUserAgentSpecificMemory().catch(() => null);
      if (full) box.insertAdjacentHTML("beforeend", `<p class="storage-note">Total medido da página: ${size(full.bytes)}</p>`);
    }
  }

  /* ---------- dados guardados ---------- */
  const norm = (v) => String(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const tableId = (module, t) => `${module}|${t.db}|${t.store}`;

  function findTable(ref) {
    const [module, db, ...store] = ref.split("|");
    const item = allItems().find((i) => i.id === module);
    return { module, table: item?.data.tables.find((t) => t.db === db && t.store === store.join("|")) };
  }

  function tableHTML(module, t, items, searching) {
    const id = tableId(module, t);
    const open = searching || openTables.has(id);
    const tools = t.protected ? `<span class="storage-lock">${iconOf("lock")}Protegido</span>`
      : iconButton("export-table", id, "export", `Exportar ${t.store}`, "", t.items.length ? "" : "disabled")
      + iconButton("clear-table", id, "trash", `Limpar ${t.store}`, "danger", t.items.length ? "" : "disabled");
    const list = !open ? "" : `<ul class="storage-items">${items.map((it) => {
      const index = t.items.indexOf(it);
      return `<li><div><p>${esc(it.name)}</p>${it.date ? `<small>${esc(it.date)}</small>` : ""}</div><span>${size(it.bytes)}</span>
        ${t.protected ? "" : iconButton("export-item", `${id}#${index}`, "export", `Exportar ${it.name}`) + iconButton("delete-item", `${id}#${index}`, "trash", `Excluir ${it.name}`, "danger")}</li>`;
    }).join("") || "<li><small>Nenhum registro.</small></li>"}</ul>`;
    return `<div class="storage-table"><header>
      <button type="button" class="storage-fold${open ? " open" : ""}" data-act="table" data-id="${esc(id)}" aria-expanded="${open}">${iconOf("chevron")}
        <span><b>${esc(t.store)}</b> <em>${esc(t.db)}</em></span><span class="storage-size">${size(t.bytes)}<small>${records(t.items.length)}</small></span></button>
      ${tools}</header>${list}</div>`;
  }

  function dataList() {
    const q = norm(query.trim());
    let count = 0, bytes = 0, found = 0;
    const html = allItems().map((item) => {
      const tables = item.data.tables;
      if (!tables.length) return "";
      tables.forEach((t) => { count += t.items.length; });
      bytes += item.data.bytes;
      const shown = tables.map((t) => {
        const whole = !q || norm(`${nameOf(item.id)} ${t.db} ${t.store}`).includes(q);
        const items = whole ? t.items : t.items.filter((i) => norm(`${i.name} ${i.date}`).includes(q));
        if (!whole && !items.length) return "";
        found += items.length;
        return tableHTML(item.id, t, items, !!q);
      }).join("");
      if (!shown) return "";
      const folded = !q && foldedGroups.has(item.id);
      return `<div class="storage-group"><button type="button" class="storage-fold${folded ? "" : " open"}" data-act="group" data-id="${item.id}" aria-expanded="${!folded}">
        ${tile(item.id)}<span><b>${esc(nameOf(item.id))}</b></span><span class="storage-size">${size(item.data.bytes)}<small>${records(tables.reduce((s, t) => s + t.items.length, 0))}</small></span>${iconOf("chevron")}</button>
        ${folded ? "" : shown}</div>`;
    }).join("");
    document.getElementById("storage-summary").textContent = q ? `${records(found)} na busca` : `${records(count)} · ${size(bytes)}`;
    return html || `<p class="storage-note">${q ? `Nada encontrado para “${esc(query.trim())}”.` : "Nenhum dado guardado."}</p>`;
  }

  async function eraseFromList(ref, id) {
    if (inMemory(id)) {
      localStorage.setItem(PENDING_KEY, JSON.stringify(ref));
      return location.reload();
    }
    await eraseRecords(ref);
    showToast(ref.key == null ? `Tabela ${ref.store} limpa.` : "Registro excluído.", "success");
    return refresh();
  }

  /* ---------- sobras ---------- */
  const weightOfAll = (list) => list.reduce((sum, item) => sum + item.bytes, 0);
  const imagesText = (list) => `${list.length} ${list.length === 1 ? "imagem" : "imagens"}`;

  function leftoversHTML() {
    if (!leftovers) return '<p class="storage-note">Procurando…</p>';
    const { documents, images } = leftovers;
    if (!documents.length && !images.length) return '<p class="storage-note">Nada sobrou de documentos excluídos.</p>';
    const rows = documents.map((doc) => {
      const names = doc.names.slice(0, 4).join(", ") + (doc.names.length > 4 ? "…" : "");
      return `<div class="storage-row"><div class="storage-main"><p class="storage-name">${esc(doc.id)}</p>
        <p class="storage-weights">${esc(doc.parts.join(", ") || "Preferências")} · <b>${size(doc.bytes)}</b>${doc.updated ? ` · mudou em ${new Date(doc.updated).toLocaleDateString("pt-BR")}` : ""}</p>
        ${names ? `<p class="storage-weights">${esc(names)}</p>` : ""}</div>
        <div class="storage-actions">${button("leftover-export", esc(doc.id), "Exportar")}${button("leftover-erase", esc(doc.id), "Apagar", "danger")}</div></div>`;
    });
    if (images.length) rows.push(`<div class="storage-row"><div class="storage-main"><p class="storage-name">Imagens sem uso</p>
      <p class="storage-weights">${imagesText(images)} fora de qualquer lousa, seção ou modelo · <b>${size(weightOfAll(images))}</b></p>
      <div class="storage-thumbs" data-thumbs></div></div>
      <div class="storage-actions">${button("leftover-images", "", "Apagar", "danger")}</div></div>`);
    return `<p class="storage-note">Exportar gera um backup: importe-o para recuperar o conteúdo em um documento novo.</p>${rows.join("")}`;
  }

  // As imagens ficam no banco: carrega só as primeiras, para a pessoa ver o que vai apagar
  async function paintThumbs() {
    const box = document.querySelector("[data-thumbs]"), images = leftovers?.images.filter((i) => i.mime.startsWith("image/")) || [];
    for (const { id } of box ? images.slice(0, 12) : []) {
      const url = (await DB.getBoardAsset(id).catch(() => null))?.data_url;
      if (/^data:image\//.test(url || "")) box.append(Object.assign(new Image(), { src: url, alt: "" }));
    }
  }

  function paintLeftovers() {
    const box = document.getElementById("storage-leftovers");
    if (!box) return;
    box.innerHTML = leftoversHTML();
    const bytes = leftovers ? weightOfAll([...leftovers.documents, ...leftovers.images]) : 0;
    document.getElementById("storage-leftovers-size").textContent = bytes ? size(bytes) : "";
    paintThumbs();
  }

  async function findLeftovers() {
    const mine = round, found = await StorageLeftovers.find().catch((e) => { console.warn("Aviso ao procurar sobras:", e); return { documents: [], images: [] }; });
    if (mine !== round) return;
    leftovers = found;
    paintLeftovers();
  }

  // Apagar uma original libera espaço; a imagem recortada continua na Lousa
  function originalsHTML() {
    const list = last.originals;
    if (!list.length) return '<p class="storage-note">Nenhuma. Ao tirar o fundo de uma imagem da Lousa, a de antes fica guardada aqui.</p>';
    return `<p class="storage-note">Servem para o botão Restaurar original, na Lousa. Apagar uma libera o espaço dela; a imagem sem fundo continua na lousa.</p>
      <ul class="storage-items">${list.map((it) => `<li><div><p>${esc(it.name)}</p>${it.date ? `<small>Original de imagem com fundo removido · ${esc(it.date)}</small>` : ""}</div><span>${size(it.bytes)}</span>
        ${iconButton("original-erase", it.id, "trash", `Apagar a original de ${it.name}`, "danger")}</li>`).join("")}</ul>`;
  }

  function paint() {
    const list = document.getElementById("storage-list");
    if (!list || !last) return;
    const byWeight = (a, b) => weightOf(b) - weightOf(a);
    const max = Math.max(1, ...allItems().map(weightOf));
    const group = (title, items) => `<p class="storage-label">${title}</p>${items.map((i) => row(i, max)).join("")}`;
    document.getElementById("storage-overview").innerHTML = overview(last);
    const downloadable = manifest().modules.length;
    document.getElementById("storage-count").textContent = `${last.items.filter((i) => i.state === "installed").length} de ${downloadable} módulos baixados`;
    list.innerHTML = group("Núcleo", [last.core]) + group("Módulos baixáveis", last.items.slice().sort(byWeight)) + group("Extras do app", last.extras.slice().sort(byWeight));
    document.getElementById("storage-originals").innerHTML = originalsHTML();
    document.getElementById("storage-originals-size").textContent = last.originals.length ? size(weightOfAll(last.originals)) : "";
    document.getElementById("storage-data").innerHTML = dataList();
    if (!last.separated) list.querySelectorAll('[data-act="download"], [data-act="remove"]').forEach((b) => { b.disabled = true; });
    if (!navigator.onLine) list.querySelectorAll('[data-act="download"], [data-act="wasm-download"]').forEach((b) => { b.disabled = true; b.title = "Sem internet"; });
  }

  async function refresh() {
    const mine = ++round;
    const icon = document.querySelector('[data-act="refresh"]');
    icon?.classList.add("spinning");
    await ModuleState.refresh();
    const info = await measureAll();
    const state = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => "unsupported") : "unsupported";
    if (mine !== round) return;
    last = info;
    persisted = state;
    icon?.classList.remove("spinning");
    paint();
    findLeftovers();
  }

  // Um download por vez, pedido pela página ou ao abrir a aba do módulo
  async function download(id) {
    if (running) return showToast("Espere o download atual terminar.", "info");
    if (!navigator.onLine) return showToast("Conecte-se à internet para baixar o módulo.", "info");
    running = { id, abort: new AbortController() };
    const update = () => { paint(); paintMissing(); };
    update();
    let ok = false;
    try {
      await downloadModule(id, (done, total) => { Object.assign(running, { done, total }); update(); }, running.abort.signal);
      ok = true;
      showToast(`${nameOf(id)} baixado.`, "success");
    } catch (e) {
      showToast(e.name === "AbortError" ? "Download cancelado. Nada foi guardado." : `Falha no download: ${e.message}`, e.name === "AbortError" ? "info" : "error");
    }
    running = null;
    if (document.querySelector(`.storage-missing[data-module="${id}"]`) && APP.activeTab === id) {
      if (ok) renderActiveModule(); else renderMissing(document.getElementById("main-content"), id);
    }
    await refresh();
  }

  /* ---------- menu ⋯ ---------- */
  function closeMenu() {
    document.querySelector(".storage-menu")?.remove();
  }

  function openMenu(anchor, id) {
    const wasOpen = document.querySelector(".storage-menu")?.dataset.for === id;
    closeMenu();
    if (wasOpen) return;
    const item = allItems().find((i) => i.id === id);
    const menu = document.createElement("div");
    menu.className = "storage-menu";
    menu.dataset.for = id;
    menu.setAttribute("role", "menu");
    menu.innerHTML = `<button type="button" role="menuitem" data-m="details">${detailed.has(id) ? "Ocultar detalhes" : "Ver detalhes"}<small>Arquivos, dados e pesos</small></button>`
      + (eraseSpec(id)?.erases && item.data.detail.length ? `<button type="button" role="menuitem" data-m="clear" class="danger">Limpar dados<small>Apaga ${size(item.data.bytes)} deste aparelho</small></button>` : "");
    document.body.appendChild(menu);
    const rect = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, rect.right - menu.offsetWidth)}px`;
    menu.style.top = `${rect.bottom + 6 + menu.offsetHeight > innerHeight ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6}px`;
    menu.addEventListener("click", (e) => {
      const hit = e.target.closest("[data-m]");
      if (!hit) return;
      closeMenu();
      act(hit.dataset.m, id);
    });
  }
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".storage-menu, [data-act=menu]")) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  document.addEventListener("scroll", closeMenu, true);

  const flip = (set, key) => (set.has(key) ? set.delete(key) : set.add(key));

  async function act(action, id, target) {
    const item = last && allItems().find((i) => i.id === id);
    if (action === "section") {
      sections[id] = !sections[id];
      const card = target.closest(".storage-card");
      card.classList.toggle("collapsed", !sections[id]);
      target.setAttribute("aria-expanded", sections[id]);
      card.querySelector(".storage-body").inert = !sections[id];
      return;
    }
    if (action === "refresh") return refresh();
    if (action === "download") return download(id);
    if (action === "cancel") return running?.abort.abort();
    if (action === "persist") {
      if (!(await navigator.storage.persist().catch(() => false))) showToast("O navegador não concedeu a proteção agora; a decisão é dele.", "info");
      return refresh();
    }
    if (action === "menu") return openMenu(target, id);
    if (action === "details") { flip(detailed, id); return paint(); }
    if (action === "group") { flip(foldedGroups, id); return paint(); }
    if (action === "table") { flip(openTables, id); return paint(); }
    if (action === "export-table") {
      const { module, table } = findTable(id);
      return exportJSON(module, table);
    }
    if (action === "export-item" || action === "delete-item") {
      const [ref, index] = [id.slice(0, id.lastIndexOf("#")), Number(id.slice(id.lastIndexOf("#") + 1))];
      const { module, table } = findTable(ref);
      const record = table.items[index];
      if (action === "export-item") return exportJSON(module, table, record);
      const reload = inMemory(module) ? " A página recarrega para apagar." : "";
      if (!(await ask({ title: "Excluir este registro?", ok: "Excluir", danger: true, text: `${record.name} (${size(record.bytes)}), em ${table.db} / ${table.store}. Não tem volta.${reload}` }))) return;
      return eraseFromList({ db: table.db, store: table.store, key: record.key }, module);
    }
    if (action === "leftover-export") {
      return saveJSON(await StorageLeftovers.backupOf(id), `paperdash-recuperado-${id}`);
    }
    if (action === "leftover-erase") {
      const doc = leftovers.documents.find((d) => d.id === id);
      if (!(await ask({ title: "Apagar esta sobra?", ok: "Apagar", danger: true, text: `De "${id}", um documento já excluído: ${doc.parts.join(", ") || "preferências"} (${size(doc.bytes)}). Não tem volta. As imagens que só ele usava aparecem depois em Imagens sem uso.` }))) return;
      const erased = await StorageLeftovers.eraseDocument(id);
      showToast(erased ? "Sobra apagada." : "Nada foi apagado: este documento voltou para a Biblioteca.", erased ? "success" : "info");
      return refresh();
    }
    if (action === "leftover-images") {
      const { images } = leftovers;
      if (!(await ask({ title: "Apagar as imagens sem uso?", ok: "Apagar", danger: true, text: `${imagesText(images)} (${size(weightOfAll(images))}). Não tem volta. Uma imagem que esteja só em um texto copiado ou em outra aba deixa de aparecer.` }))) return;
      const count = await StorageLeftovers.eraseImages(images.map((i) => i.id));
      showToast(`${count} ${count === 1 ? "imagem apagada" : "imagens apagadas"}.`, "success");
      return refresh();
    }
    if (action === "original-erase") {
      const one = last.originals.find((o) => o.id === id);
      if (!one || !(await ask({ title: "Apagar esta original?", ok: "Apagar", danger: true, text: `A imagem de antes de tirar o fundo de "${one.name}" (${size(one.bytes)}). A imagem sem fundo continua na lousa, mas não dá mais para restaurar a original.${inMemory("lousa") ? " A página recarrega para apagar." : ""}` }))) return;
      return eraseFromList({ db: "PaperDashDB", store: "board_assets", key: id }, "lousa"); // recarregar esquece o Desfazer, que voltaria para uma imagem apagada
    }
    if (action === "clear-table") {
      const { module, table } = findTable(id);
      const reload = inMemory(module) ? " A página recarrega para apagar." : "";
      const documents = isMarkdown(table.store) ? " São os seus documentos do Markdown." : "";
      if (!(await ask({ title: `Limpar ${table.store}?`, ok: "Limpar tabela", danger: true, word: table.store,
        text: `Isso apaga ${records(table.items.length)} (${size(table.bytes)}) de ${nameOf(module)} e não tem volta.${documents}${reload}` }))) return;
      return eraseFromList({ db: table.db, store: table.store, key: null }, module);
    }
    if (action === "remove") {
      const wasm = item.subitems.find((s) => s.installed && subitemOf(s.id)), extra = item.subitems.filter((s) => s.installed);
      const answer = await ask({ title: `Excluir ${nameOf(id)}?`, ok: "Excluir", danger: true, check: wasm ? `Excluir também: ${extra.map((s) => s.label).join(", ")} (${size(extra.reduce((sum, s) => sum + s.code, 0))})` : "",
        text: `Serão liberados ${size(item.code)} de código. Seus dados (${size(item.data.bytes)}) não serão apagados e voltam ao baixar de novo.${id === "model3d" ? " Sem internet, os modelos 3D colocados na Lousa também não aparecem." : ""}` });
      if (!answer) return;
      const open = ModuleState.loaded[id]();
      await removeModule(id);
      if (answer.check && wasm) await caches.delete(subitemOf(wasm.id).cacheName);
      showToast(open ? "Código excluído. O módulo continua aberto até você recarregar o PaperDash." : `${nameOf(id)} excluído.`, "success");
      return refresh();
    }
    if (action === "wasm-download") {
      const sub = subitemOf(id), model = sub ? null : id.slice(3), label = sub ? sub.label : bgModels().byId(model).name;
      target.disabled = true;
      showToast(`Baixando: ${label}…`, "info");
      try {
        if (sub) await downloadAssets([{ cache: sub.cacheName, assets: sub.assets }]); else await bgModels().install(model);
        showToast(`${label}: baixado.`, "success");
      }
      catch (e) { showToast(`Falha no download: ${e.message}`, "error"); }
      return refresh();
    }
    if (action === "wasm-remove") {
      const sub = subitemOf(id), one = last.items.flatMap((i) => i.subitems).find((s) => s.id === id);
      if (!(await ask({ title: `Excluir ${one.label}?`, ok: "Excluir", danger: true, text: `Serão liberados ${size(one.code)}. Dá para baixar de novo depois.` }))) return;
      if (!sub) await bgModels().uninstall(one.model);
      else {
        // Só os arquivos dele: os modelos de IA dividem o cache com o motor
        const cache = await caches.open(sub.cacheName);
        for (const asset of sub.assets) await cache.delete(asset, { ignoreSearch: true });
      }
      return refresh();
    }
    if (action === "clear") {
      const strong = id === "core" || item.data.bytes >= 5 * 1024 * 1024;
      const reload = " A página recarrega em seguida.";
      const answer = await ask({ title: `Apagar os dados do ${nameOf(id)}?`, ok: "Apagar dados", danger: true, word: strong ? nameOf(id) : "",
        text: `Isso apaga ${eraseSpec(id).erases} (${size(item.data.bytes)}) deste aparelho e não tem volta. Faça um backup antes se precisar.${reload}` });
      if (answer) clearModuleData(id);
    }
  }

  const section = (key, title, body, extra = "") => `<section class="storage-card${sections[key] ? "" : " collapsed"}">
    <header><h2><button type="button" class="storage-toggle" data-act="section" data-id="${key}" aria-expanded="${sections[key]}" aria-controls="storage-sec-${key}"><span>${title}</span>${extra}${iconOf("chevron")}</button></h2>
    ${key === "overview" ? iconButton("refresh", "", "refresh", "Atualizar medição") : ""}</header>
    <div class="storage-body" id="storage-sec-${key}"${sections[key] ? "" : " inert"}><div>${body}</div></div></section>`;

  const onlineChip = () => `<span class="storage-online${navigator.onLine ? " on" : ""}">${navigator.onLine ? "Online" : "Offline"}</span>`;

  function renderWorkspace() {
    const main = document.getElementById("main-content");
    closeMenu();
    main.innerHTML = `<div class="storage-page">
      <div class="storage-head"><div><h1>Armazenamento</h1><p>Espaço que o PaperDash ocupa neste aparelho</p></div><span id="storage-online">${onlineChip()}</span></div>
      ${section("overview", "Visão geral", '<div id="storage-overview"><p class="storage-note">Medindo…</p></div>', '<small id="storage-count"></small>')}
      ${section("memory", "Memória agora", `<div class="storage-memory"><div id="storage-heap"></div><div><h4>Carregados nesta sessão</h4><div class="storage-sessions">${sessionIcons()}</div></div></div>`)}
      ${section("modules", "Módulos", '<div id="storage-list"></div>', "<small>Excluir libera o código; seus dados ficam guardados.</small>")}
      ${section("leftovers", "Sobras de documentos excluídos", '<div id="storage-leftovers"></div>', '<small id="storage-leftovers-size"></small>')}
      ${section("originals", "Originais de imagens com fundo removido", '<div id="storage-originals"></div>', '<small id="storage-originals-size"></small>')}
      ${section("data", "Dados guardados", `<div class="storage-search"><input type="search" id="storage-query" autocomplete="off" placeholder="Buscar registro, tabela ou módulo" aria-label="Buscar registro, tabela ou módulo" value="${esc(query)}"><span id="storage-summary"></span></div><div id="storage-data"></div>`, "<small>IndexedDB e localStorage, por módulo</small>")}
    </div>`;
    const page = main.querySelector(".storage-page");
    page.addEventListener("click", (e) => {
      const hit = e.target.closest("[data-act]");
      if (hit) act(hit.dataset.act, hit.dataset.id, hit);
    });
    page.querySelector("#storage-query").addEventListener("input", (e) => {
      query = e.target.value;
      if (last) document.getElementById("storage-data").innerHTML = dataList();
    });
    paint();
    leftovers = null;
    paintLeftovers();
    memory();
    clearInterval(timer);
    timer = setInterval(memory, 2000);
    refresh();
  }

  // Aba de um módulo que não está baixado: mostra o peso e espera o pedido para baixar
  function renderMissing(main, id) {
    const module = moduleOf(id), files = assetsOf(module);
    main.innerHTML = `<div class="storage-missing storage-card" data-module="${id}">
      <span class="storage-icon big" style="--c:${colorOf(id)}">${iconOf(id)}</span><h2>${esc(nameOf(id))}</h2>
      <p>Este módulo não está baixado neste aparelho.</p>
      <p class="storage-note">Vai ocupar <b>~${size(declared(files))}</b> em <b>${files.length} ${files.length === 1 ? "arquivo" : "arquivos"}</b>. <span data-data></span></p>
      ${navigator.onLine ? "" : '<p class="storage-note">Conecte-se à internet para baixar este módulo uma vez. Depois ele funciona offline.</p>'}
      <div data-progress></div>
      <div><button type="button" class="storage-btn" data-back>Voltar</button><button type="button" class="storage-btn primary" data-get>Baixar e abrir</button></div></div>`;
    dataWeight(module.data).then(({ bytes }) => {
      const note = main.querySelector("[data-data]");
      if (note && bytes) note.textContent = `Seus dados (${size(bytes)}) continuam salvos.`;
    });
    main.querySelector("[data-back]").addEventListener("click", () => {
      if (running?.id === id) return running.abort.abort();
      switchTab("armazenamento", true);
    });
    main.querySelector("[data-get]").addEventListener("click", () => download(id));
    paintMissing();
  }

  function paintMissing() {
    const box = running && document.querySelector(`.storage-missing[data-module="${running.id}"]`);
    const idle = document.querySelector(".storage-missing [data-get]");
    if (idle) idle.disabled = !!box || !navigator.onLine;
    if (!box) return;
    box.querySelector("[data-progress]").innerHTML = progress();
    box.querySelector("[data-back]").textContent = "Cancelar";
  }

  function connectionChanged() {
    const chip = document.getElementById("storage-online");
    if (chip) { chip.innerHTML = onlineChip(); paint(); }
    if (APP.activeTab && !ModuleState.canOpen(APP.activeTab)) renderActiveModule();
  }
  window.addEventListener("online", connectionChanged);
  window.addEventListener("offline", connectionChanged);

  window.PaperStorage = { openDb, weigh, cutOriginals, renderWorkspace, renderMissing, measureAll, downloadModule, removeModule, clearModuleData, runPendingClear, isInstalled: (id) => !ModuleState.removed.has(id) };
})();
