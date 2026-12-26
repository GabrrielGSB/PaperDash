// Cópia temporária do trabalho, usada para reproduzir um tutorial importado sem tocar nos dados de
// quem assiste. Nesta aba o app passa a usar um armazenamento à parte (localStorage com prefixo e
// bancos IndexedDB com sufixo), que é apagado quando o tutorial termina.
// Precisa rodar antes de qualquer outro script.
(function () {
  "use strict";

  const ACTIVE = "paperdash-tour-copy"; // sessionStorage: vale só para esta aba
  const PREFIX = "__tourcopy__:"; // não começa com "paperdash": o app de verdade ignora estas chaves
  const SUFFIX = "@tourcopy";
  const FILES = "paperdash-tour-files"; // guarda o tutorial importado: nunca é desviado
  const DATABASES = ["PaperDashDB", "PaperDashFolder", "PaperDashLatexDB", "paperdash-m3d-cache"];

  let real, active = false;
  try {
    real = window.localStorage;
    active = sessionStorage.getItem(ACTIVE) === "1";
  } catch (_) { return; }

  const reload = () => location.replace(location.pathname);
  const remove = IDBFactory.prototype.deleteDatabase;
  const keys = () => Object.keys(real).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
  const discard = () => {
    keys().forEach((k) => real.removeItem(PREFIX + k));
    DATABASES.forEach((name) => remove.call(indexedDB, name + SUFFIX));
  };

  window.PaperDashCopy = {
    active,
    real,
    enter() {
      sessionStorage.setItem(ACTIVE, "1");
      reload();
    },
    exit() {
      sessionStorage.removeItem(ACTIVE);
      reload();
    },
  };

  if (!active) {
    // De volta ao trabalho de verdade: a cópia que sobrou é apagada
    if (keys().length) discard();
    return;
  }

  // Cada reprodução começa com a cópia zerada (o conteúdo do tutorial é carregado depois que o app abre)
  discard();
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (name, ...rest) { return open.call(this, name === FILES ? name : name + SUFFIX, ...rest); };
  IDBFactory.prototype.deleteDatabase = function (name) { return remove.call(this, name === FILES ? name : name + SUFFIX); };
  const list = IDBFactory.prototype.databases;
  if (list) IDBFactory.prototype.databases = async function () {
    return (await list.call(this)).filter((d) => d.name.endsWith(SUFFIX)).map((d) => ({ name: d.name.slice(0, -SUFFIX.length), version: d.version }));
  };

  const read = (k) => real.getItem(PREFIX + k);
  const api = {
    getItem: read,
    setItem: (k, v) => real.setItem(PREFIX + k, v),
    removeItem: (k) => real.removeItem(PREFIX + k),
    clear: () => keys().forEach((k) => real.removeItem(PREFIX + k)),
    key: (i) => keys()[i] ?? null,
  };
  const fake = new Proxy({}, {
    get(_, p) {
      if (p === "length") return keys().length;
      if (Object.hasOwn(api, p)) return api[p];
      return typeof p === "string" ? read(p) ?? undefined : undefined;
    },
    set(_, p, v) { api.setItem(p, v); return true; },
    deleteProperty(_, p) { api.removeItem(p); return true; },
    has(_, p) { return Object.hasOwn(api, p) || read(p) !== null; },
    ownKeys: () => keys(),
    getOwnPropertyDescriptor(_, p) {
      const value = read(p);
      return value === null ? undefined : { value, writable: true, enumerable: true, configurable: true };
    },
  });
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => fake });

  // As preferências de aparência de quem gravou (para os botões estarem onde o roteiro espera)
  let prefs = {};
  try { prefs = JSON.parse(real.getItem("paperdash-tour-prefs")) || {}; } catch (_) {}
  api.setItem("paperdash-theme", "light");
  Object.entries(prefs).forEach(([k, v]) => api.setItem(k, v));
})();
