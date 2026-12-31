/* Fonte do texto (PDFonts): a do app, a de cada módulo e as fontes que a pessoa adicionou.
   Código e fórmulas têm fonte própria no CSS e não mudam. A tela dos seletores está em fontes-tela.js.

   O que um módulo pode usar:
     PDFonts.row(id, caixa)   a linha "Fonte deste módulo", para o menu de configurações dele (em fontes-tela.js)
     PDFonts.family(id)       o font-family em vigor, para canvas e exportações
     PDFonts.scope(el, id)    prende um elemento solto à fonte do módulo (em geral não precisa: o que está no body
                              já usa a fonte do módulo da aba aberta)
     evento "paperdash:fontes" no window: a fonte mudou ou terminou de carregar (para redesenhar canvas) */
const PDFonts = (() => {
  const KEY = "paperdash-fontes"; // { app, modulos: { id: fonte } }; vai no backup junto das configurações gerais
  const LIST_KEY = "paperdash-fontes-adicionadas"; // [{ name, origin }]: só deste aparelho
  const DB_NAME = "PaperDashFontes";
  const DEFAULT = "inter";
  const MAX_BYTES = 20 * 1024 * 1024;
  const FALLBACK = "Inter, system-ui, -apple-system, sans-serif";
  const BUILTIN = {
    inter: { label: "Inter", stack: FALLBACK },
    sistema: { label: "Padrão do sistema", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    serifada: { label: "Serifada do sistema", stack: 'ui-serif, Georgia, Cambria, "Times New Roman", serif' }
  };

  const read = (key) => {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  };
  // O nome vai para dentro do CSS e da tela: sem aspas, barras nem caracteres de controle
  const cleanName = (name) => String(name || "").replace(/["\\<>\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  const isValue = (v) => typeof v === "string" && (v in BUILTIN || (/^(add|pc):/.test(v) && v.slice(v.indexOf(":") + 1) === cleanName(v.slice(v.indexOf(":") + 1)) && !v.endsWith(":")));

  // Sempre lido do localStorage: um backup restaurado vale na hora
  function state() {
    const saved = read(KEY) || {};
    const app = isValue(saved.app) ? saved.app : DEFAULT;
    const modulos = {};
    for (const [id, value] of Object.entries(saved.modulos || {})) if (isValue(value) && value !== app) modulos[id] = value;
    return { app, modulos };
  }

  function save(next) {
    for (const [id, value] of Object.entries(next.modulos)) if (value === next.app) delete next.modulos[id];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (_) {}
    changed();
  }

  const added = () => (Array.isArray(read(LIST_KEY)) ? read(LIST_KEY) : []).filter((f) => f && cleanName(f.name) === f.name && f.name);
  const saveList = (list) => localStorage.setItem(LIST_KEY, JSON.stringify(list));

  /* ---------------- o que vale onde ---------------- */
  const nameOf = (value) => (value in BUILTIN ? BUILTIN[value].label : String(value).slice(String(value).indexOf(":") + 1));
  function stackOf(value) {
    if (value in BUILTIN) return BUILTIN[value].stack;
    const family = value.startsWith("add:") ? `PD ${nameOf(value)}` : nameOf(value);
    return `"${family}", ${FALLBACK}`;
  }

  const effective = (moduleId) => {
    const s = state();
    return s.modulos[moduleId] || s.app;
  };
  const family = (moduleId) => stackOf(moduleId ? effective(moduleId) : state().app);

  // Os módulos com aba, na ordem da barra lateral. O que não está baixado só aparece se tiver fonte própria
  function modules() {
    const own = state().modulos, seen = new Map();
    for (const tab of getOrderedModules()) {
      if (seen.has(tab.module)) seen.get(tab.module).tabs++;
      else seen.set(tab.module, { id: tab.module, label: tab.label, icon: tab.icon, tabs: 1 });
    }
    return [...seen.values()]
      .filter((m) => ModuleState.canOpen(m.id) || own[m.id])
      // Com várias abas, o nome de uma delas não diz o módulo
      .map((m) => ({ id: m.id, icon: m.icon, label: m.tabs > 1 ? m.id[0].toUpperCase() + m.id.slice(1) : m.label, font: own[m.id] || null }));
  }
  const different = () => modules().filter((m) => m.font);

  /* ---------------- aplicar ---------------- */
  // --pd-font vale a do módulo da aba aberta (janelas e menus soltos no body a herdam); o cabeçalho, a barra lateral e as
  // janelas do app voltam para --pd-font-app no CSS. O leitor de PDF, que fica ao lado de outra aba, tem a dele
  function apply() {
    const root = document.documentElement;
    if (!root?.style) return;
    const s = state();
    if (s.app === DEFAULT && !Object.keys(s.modulos).length) {
      root.removeAttribute("data-pd-font");
      root.style.removeProperty("--pd-font");
      root.style.removeProperty("--pd-font-app");
    } else {
      root.setAttribute("data-pd-font", "");
      root.style.setProperty("--pd-font-app", stackOf(s.app));
      root.style.setProperty("--pd-font", family(moduleOfTab(APP.activeTab)?.id));
    }
    const panel = allModules().find((m) => m.ownPanel);
    if (panel) {
      const el = document.getElementById(`${panel.id}-panel`);
      if (el) scope(el, panel.id);
    }
    document.querySelectorAll("[data-pd-font-scope]").forEach((el) => el.style.setProperty("--pd-font", family(el.getAttribute("data-pd-font-scope"))));
  }

  function scope(el, moduleId) {
    if (!el?.setAttribute) return;
    el.setAttribute("data-pd-font-scope", moduleId);
    el.style.setProperty("--pd-font", family(moduleId));
  }

  const listeners = new Set();
  function changed() {
    apply();
    listeners.forEach((fn) => fn());
    if (typeof Event === "function") window.dispatchEvent?.(new Event("paperdash:fontes"));
  }

  /* ---------------- escolher ---------------- */
  // value null: o módulo volta a seguir a geral
  function setModule(moduleId, value) {
    const s = state();
    if (value === null) delete s.modulos[moduleId];
    else if (isValue(value)) s.modulos[moduleId] = value;
    else return;
    save(s);
  }

  // A fonte geral fica bloqueada enquanto algum módulo usar outra
  function setApp(value) {
    if (!isValue(value) || different().length) return false;
    save({ ...state(), app: value });
    return true;
  }

  // Devolve o que havia, para desfazer com restoreModules
  function followAll() {
    const s = state(), before = s.modulos;
    save({ app: s.app, modulos: {} });
    return before;
  }
  const restoreModules = (modulos) => save({ ...state(), modulos: { ...modulos } });

  /* ---------------- fontes adicionadas ---------------- */
  function database() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("fonts", { keyPath: "name" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function transaction(mode, fn) {
    const db = await database();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("fonts", mode);
        const request = fn(tx.objectStore("fonts"));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = tx.onabort = () => reject(tx.error || request.error);
      });
    } finally {
      db.close();
    }
  }

  const faces = new Map(); // nome → FontFace já no documento
  async function register(name, data) {
    if (faces.has(name)) return;
    const face = new FontFace(`PD ${name}`, data.slice(0));
    await face.load();
    document.fonts.add(face);
    faces.set(name, face);
  }

  // Assinatura dos quatro formatos aceitos (TTF, OTF, WOFF, WOFF2)
  function looksLikeFont(data) {
    if (data.byteLength < 12) return false;
    const head = String.fromCharCode(...new Uint8Array(data, 0, 4));
    return ["\u0000\u0001\u0000\u0000", "true", "OTTO", "wOFF", "wOF2"].includes(head);
  }

  const fail = (code, message) => Object.assign(new Error(message), { code });
  const NOT_FONT = "Esse arquivo não é uma fonte TTF, OTF, WOFF ou WOFF2.";
  const BLOCKED = "O site não deixou baixar. Baixe o arquivo e use Adicionar arquivo.";

  async function addData(fileName, data, origin) {
    const name = cleanName(String(fileName).replace(/\.(ttf|otf|woff2?)$/i, "")) || "Fonte";
    if (added().some((f) => f.name.toLowerCase() === name.toLowerCase())) throw fail("repetida", "Essa fonte já foi adicionada.");
    if (data.byteLength > MAX_BYTES) throw fail("grande", "O arquivo passa de 20 MB.");
    if (!looksLikeFont(data)) throw fail("formato", NOT_FONT);
    try { await register(name, data); } catch (_) { throw fail("formato", NOT_FONT); }
    try {
      await transaction("readwrite", (store) => store.put({ name, origin, data }));
      saveList([...added(), { name, origin }]);
    } catch (_) {
      document.fonts.delete(faces.get(name));
      faces.delete(name);
      throw fail("espaco", "Não há espaço para guardar a fonte.");
    }
    changed();
    return name;
  }

  const addFile = async (file) => addData(file.name, await file.arrayBuffer(), "arquivo");

  // Baixa uma vez, a pedido da pessoa; depois a fonte vem do aparelho
  async function addLink(address) {
    let url;
    try { url = new URL(String(address).trim()); } catch (_) { throw fail("endereco", "Escreva o endereço completo, começando por https://."); }
    if (url.protocol !== "https:" && url.protocol !== "http:") throw fail("endereco", "Escreva o endereço completo, começando por https://.");
    const offline = () => (navigator.onLine === false ? fail("rede", "Sem conexão. Tente de novo ou adicione o arquivo.") : fail("bloqueado", BLOCKED));
    let data;
    try {
      const response = await fetch(url.href, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error(String(response.status));
      data = await response.arrayBuffer();
    } catch (_) {
      throw offline();
    }
    let file = url.pathname.split("/").pop() || url.hostname;
    try { file = decodeURIComponent(file); } catch (_) {}
    return addData(file, data, "link");
  }

  // Onde a fonte está em uso: "app" e os nomes dos módulos
  function usage(name) {
    const value = `add:${name}`, s = state();
    return [...(s.app === value ? ["app"] : []), ...modules().filter((m) => m.font === value).map((m) => m.label)];
  }

  async function remove(name) {
    await transaction("readwrite", (store) => store.delete(name));
    saveList(added().filter((f) => f.name !== name));
    if (faces.has(name)) document.fonts.delete(faces.get(name));
    faces.delete(name);
    const s = state(), value = `add:${name}`;
    for (const [id, font] of Object.entries(s.modulos)) if (font === value) delete s.modulos[id];
    if (s.app === value) s.app = DEFAULT;
    save(s);
  }

  // Põe no documento as fontes guardadas. Sem nenhuma, o banco nem é aberto
  async function load() {
    for (const { name } of added()) {
      if (faces.has(name)) continue;
      try {
        const record = await transaction("readonly", (store) => store.get(name));
        if (record) await register(name, record.data);
      } catch (err) {
        console.warn(`Não foi possível carregar a fonte ${name}:`, err);
      }
    }
  }

  /* ---------------- backup ---------------- */
  async function backupData() {
    const out = [];
    for (const { name, origin } of added()) {
      const record = await transaction("readonly", (store) => store.get(name));
      if (record) out.push({ name, origin, data: encodeBackupBinary(record.data) });
    }
    return out.length ? out : null;
  }

  // Devolve quantas entraram; as que já existem ficam como estão
  async function restoreBackup(list) {
    if (!Array.isArray(list)) return 0;
    let count = 0, full = null;
    for (const item of list) {
      try {
        const data = decodeBackupBinary(item?.data);
        if (Object.prototype.toString.call(data) !== "[object ArrayBuffer]") continue;
        await addData(item.name, data, item.origin === "link" ? "link" : "arquivo");
        count++;
      } catch (err) {
        if (err.code === "espaco") full = err;
      }
    }
    if (full) throw full;
    return count;
  }

  // Depois de restaurar um backup: a escolha já está no localStorage
  const reload = () => load().then(changed);

  function init() {
    apply();
    if (added().length) reload().catch((err) => console.warn("Fontes adicionadas:", err));
  }

  return {
    BUILTIN, DEFAULT, KEY, state, effective, family, stackOf, nameOf, modules, different, apply, scope, setApp, setModule, followAll, restoreModules,
    added, addFile, addLink, remove, usage, load, reload, backupData, restoreBackup, init, onChange: (fn) => listeners.add(fn)
  };
})();
window.PDFonts = PDFonts;
PDFonts.init();
