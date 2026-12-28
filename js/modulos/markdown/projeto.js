/* Os documentos do Markdown no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o Markdown fechado.
   Mudar de dono e excluir já são feitos pela chave "porProjeto" da ficha. */
(() => {
  const BASE = "paperdash-markdown-documentos";
  const keyOf = (paperId) => (paperId ? projectKey(BASE, paperId) : BASE);

  // O documento de boas-vindas com que todo projeto nasce, se ninguém mexeu nele
  const untouched = (doc) => doc.title === "Bem-vindo.md" && doc.createdAt === doc.updatedAt;

  function read(key) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch (err) { console.warn("Aviso ao ler os documentos do Markdown:", err); }
    const valid = (list) => (Array.isArray(list) ? list : []).filter(item => item?.id);
    const docs = valid(saved?.docs).map(d => ({ ...d })), folders = valid(saved?.folders);
    // Formato antigo: a pasta era só um nome no documento
    for (const doc of docs) {
      const name = doc.parentId === undefined && String(doc.folder || "").trim();
      if (!name) continue;
      let folder = folders.find(f => (f.parentId ?? null) === null && String(f.name || "").trim().toLowerCase() === name.toLowerCase());
      if (!folder) folders.push(folder = { id: `mdf-${encodeURIComponent(name.toLowerCase())}`, name, parentId: null });
      doc.parentId = folder.id;
    }
    return { saved, docs, folders };
  }

  ProjectContent.register("markdown", {
    keys: ["markdown"],
    reloads: true,

    collect({ paperId }, payload) {
      if (window.MarkdownStudio?._saveTimer) window.MarkdownStudio.saveNow(); // o que falta gravar
      const { docs, folders } = read(keyOf(paperId));
      const kept = docs.filter(doc => !untouched(doc));
      if (!kept.length) return null;
      payload.markdown = { docs: kept, folders };
      return "documentos do Markdown";
    },

    // Junta por identificador: o que já existe aqui só é trocado por uma cópia mais nova
    restore({ markdown: data }, { targetId }) {
      if (!Array.isArray(data?.docs)) return null;
      const key = keyOf(targetId), { saved, docs: current, folders } = read(key);
      const docs = new Map(current.filter(doc => !untouched(doc)).map(doc => [doc.id, doc]));
      let count = 0;
      for (const doc of data.docs) {
        if (!doc?.id || typeof doc.content !== "string") continue;
        const old = docs.get(doc.id);
        if (old && (old.updatedAt || 0) >= (doc.updatedAt || 0)) continue;
        docs.set(doc.id, doc);
        count++;
      }
      if (!count) return null;
      const known = new Set(folders.map(f => f.id));
      const added = (Array.isArray(data.folders) ? data.folders : []).filter(f => f?.id && f.name && !known.has(f.id));
      const list = [...docs.values()];
      try {
        localStorage.setItem(key, JSON.stringify({
          ...saved, docs: list, folders: [...folders, ...added], foldersV2Applied: true,
          activeDocId: docs.has(saved?.activeDocId) ? saved.activeDocId : list[0].id
        }));
      } catch (err) {
        console.warn("Aviso ao restaurar os documentos do Markdown:", err);
        return "Documentos do Markdown NÃO restaurados: falta espaço no navegador";
      }
      return `${count} documento(s) do Markdown restaurado(s)`;
    }
  });
})();
