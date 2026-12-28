/* Nomes que mudaram na versão 1.15: ids de módulos e abas, e chaves do localStorage. Converte o que já estava guardado.
   Precisa rodar antes de qualquer leitura dos dados: é o segundo script da página, logo depois do tour-copy.js.
   Os valores antigos ficam no banco PaperDashNomesAntigos por segurança. Pode ser apagado, com este arquivo, quando
   ninguém mais vier de uma versão anterior à 1.15. */
(function (root) {
  "use strict";

  // Módulos e abas. Não confundir com os campos do documento (sections, glossary…) nem com os do backup (board, kanban)
  const TABS = {
    board: "lousa", kanban: "quadro", overview: "visao-geral", sections: "secoes", glossary: "glossario", vault: "cofre",
    results: "criticas", study: "estudo-ativo", storage: "armazenamento", music: "musica", library: "biblioteca"
  };
  // Chaves; as de um projeto terminam em ":<documento>"
  const KEYS = [
    [/^paperdash-board-/, "paperdash-lousa-"],
    [/^paperdash_custom_shapes_v1(?=:|$)/, "paperdash-lousa-formas"],
    [/^paperdash_saved_subflows_v1(?=:|$)/, "paperdash-lousa-subfluxos"],
    [/^paperdash-radial-menu-config(?=:|$)/, "paperdash-lousa-menu-circular"],
    [/^paperdash-cpp-(?=(drawer|floating|plot-floating)-size$)/, "paperdash-lousa-cpp-"],
    [/^paperdash-kanban-/, "paperdash-quadro-"],
    [/^paperdash_md_studio_v1(?=:|$)/, "paperdash-markdown-documentos"],
    [/^paperdash_latex_prefs_v1(?=:|$)/, "paperdash-latex-prefs"],
    [/^paperdash_spice_active_v1(?=:|$)/, "paperdash-spice-ativo"],
    [/^paperdash_spice_prefs_v1(?=:|$)/, "paperdash-spice-prefs"],
    [/^paperdash_spice_examples_fs_v1(?=:|$)/, "paperdash-spice-simulacoes"],
    [/^paperdash_spice_models_tree_v1(?=:|$)/, "paperdash-spice-modelos"],
    [/^paperdash-spice-radial-menu-config-v2(?=:|$)/, "paperdash-spice-menu-circular"],
    [/^paperdash-m3d-(?!cache$)/, "paperdash-model3d-"],
    [/^paperdash-split-/, "paperdash-pdf-divisao-"],
    [/^paperdash-overview-/, "paperdash-visao-geral-"],
    [/^paperdash-sec-popover-offset(?=:|$)/, "paperdash-secoes-balao"],
    [/^paperdash-music-/, "paperdash-musica-"]
  ];
  const MARKS = "paperdash-conversao"; // chave nova → marca do valor convertido

  const tab = (id) => (Object.hasOwn(TABS, id) ? TABS[id] : id);
  const key = (name) => {
    const rule = KEYS.find(([from]) => from.test(name));
    return rule ? name.replace(rule[0], rule[1]) : name;
  };

  // Chaves que guardam ids no valor
  const list = (raw) => { const ids = JSON.parse(raw); return Array.isArray(ids) ? JSON.stringify([...new Set(ids.map(tab))]) : raw; };
  const VALUES = {
    "paperdash-hidden-nav-tabs": list,
    "paperdash-nav-tab-order": list,
    "paperdash-welcome-libs": list,
    "paperdash-last-tab": tab,
    "paperdash-module-state-v1": (raw) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(raw)).map(([id, state]) => [tab(id), state]))),
    // Uma limpeza pedida antes de atualizar: o id de um módulo ou uma chave
    "paperdash-clear-pending": (raw) => {
      if (!raw.startsWith("{")) return tab(raw);
      const ref = JSON.parse(raw);
      return JSON.stringify(ref.db === "localStorage" ? { ...ref, store: key(ref.store) } : ref);
    }
  };
  const value = (name, raw) => { try { return VALUES[name]?.(raw) ?? raw; } catch (_) { return raw; } };

  const mark = (text) => {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
    return `${text.length}:${hash.toString(36)}`;
  };

  // Troca os nomes num armazenamento. Devolve os valores antigos, pelo nome antigo
  function convert(store) {
    const old = {};
    let marks = {};
    try { marks = JSON.parse(store.getItem(MARKS)) || {}; } catch (_) { /* recomeça */ }
    for (const name of Object.keys(store)) {
      const next = key(name), raw = store.getItem(name);
      if (raw === null) continue;
      if (next === name) {
        const changed = value(name, raw);
        if (changed !== raw) { old[name] = raw; store.setItem(name, changed); }
        continue;
      }
      old[name] = raw;
      const current = store.getItem(next);
      // As duas existem: uma aba ainda na versão anterior gravou depois da conversão. Vale a dela, se aqui ninguém mexeu
      if (current !== null && marks[next] !== mark(current)) { store.removeItem(name); continue; }
      try { store.setItem(next, raw); } catch (_) {
        // Sem espaço para as duas: sai a antiga primeiro, e volta se a nova não couber
        store.removeItem(name);
        try { store.setItem(next, raw); } catch (error) { store.setItem(name, raw); console.warn("Nome antigo mantido:", name, error); continue; }
      }
      if (store.getItem(next) !== raw) continue;
      store.removeItem(name);
      marks[next] = mark(raw);
    }
    if (Object.keys(old).length) try { store.setItem(MARKS, JSON.stringify(marks)); } catch (_) { /* só serve para o caso das duas abas */ }
    return old;
  }

  function keep(values) {
    const request = indexedDB.open("PaperDashNomesAntigos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("valores", { keyPath: "at" });
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("valores", "readwrite");
      tx.objectStore("valores").put({ at: new Date().toISOString(), values });
      tx.oncomplete = tx.onerror = tx.onabort = () => db.close();
    };
    request.onerror = () => console.warn("Não foi possível guardar os valores antigos:", request.error);
  }

  // Roteiro de um tutorial gravado antes: um passo pode apontar para um botão pela ação dele
  function steps(item) {
    if (Array.isArray(item)) return item.map(steps);
    if (!item || typeof item !== "object") return item;
    return Object.fromEntries(Object.entries(item).map(([name, v]) => [name, name === "sel" && typeof v === "string"
      ? v.replace(/(switchTab\\\(\\')([a-z0-9]+)(?=\\')/g, (_, start, id) => start + tab(id)) : steps(v)]));
  }

  root.PaperDashNames = { TABS, tab, key, value, convert, steps };

  try {
    const old = convert(root.localStorage);
    const last = root.sessionStorage.getItem("paperdash-last-tab");
    if (last && tab(last) !== last) root.sessionStorage.setItem("paperdash-last-tab", tab(last));
    // Na cópia temporária de um tutorial não há o que guardar
    if (Object.keys(old).length && !root.PaperDashCopy?.active) keep(old);
  } catch (error) { console.warn("Conversão dos nomes:", error); }
})(window);
