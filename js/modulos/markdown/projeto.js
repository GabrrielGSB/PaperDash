/* Os documentos do Markdown no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o Markdown fechado.
   Mudar de dono e excluir já são feitos pela chave "porProjeto" da ficha. */
(() => {
  const BASE = "paperdash-markdown-documentos";
  const keyOf = (paperId) => (paperId ? projectKey(BASE, paperId) : BASE);

  // O documento de boas-vindas com que todo projeto nasce, se ninguém mexeu nele
  const untouched = (doc) => doc.title === "Bem-vindo.md" && doc.createdAt === doc.updatedAt;

  // As cópias dos textos que não puderam ser lidos (ver markdown-storage.js), e o atual se estiver ilegível
  function damaged(key) {
    const found = [];
    const raw = localStorage.getItem(key);
    if (raw) {
      try { JSON.parse(raw); } catch (_) { found.push(raw); }
    }
    for (let n = 1; ; n++) {
      const copy = localStorage.getItem(n === 1 ? `${key}:danificado` : `${key}:danificado-${n}`);
      if (copy === null) break;
      if (!found.includes(copy)) found.push(copy);
    }
    return found;
  }

  // Guarda uma cópia sem passar por cima das que já existem
  function keepCopy(key, raw) {
    for (let n = 1; ; n++) {
      const target = n === 1 ? `${key}:danificado` : `${key}:danificado-${n}`;
      const old = localStorage.getItem(target);
      if (old === raw) return;
      if (old === null) return localStorage.setItem(target, raw);
    }
  }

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
      const broken = damaged(keyOf(paperId));
      // Imagens dos documentos (pd-asset://id), que ficam no depósito de imagens
      const images = [...new Set(kept.flatMap(doc => [...String(doc.content || "").matchAll(/pd-asset:\/\/([\w-]+)/g)].map(m => m[1])))];
      if (!kept.length && !broken.length) return null;
      payload.markdown = { docs: kept, folders, ...(broken.length ? { danificados: broken } : {}) };
      const name = broken.length ? "documentos do Markdown (com a cópia do que não pôde ser lido)" : "documentos do Markdown";
      if (!images.length) return name;
      return (async () => {
        const assets = [];
        for (const id of images) {
          const saved = DB.available ? await DB.getBoardAsset(id) : null; // sem a leitura, o backup falha
          const cached = window.ImageStore?.cache.get(id);
          if (saved?.data_url) assets.push(saved);
          else if (cached) assets.push({ asset_id: id, data_url: cached, mime: "image/png", created_at: new Date().toISOString() });
        }
        if (assets.length) payload.markdown.assets = assets;
        return name;
      })();
    },

    // Junta por identificador: o que já existe aqui só é trocado por uma cópia mais nova
    restore({ markdown: data }, { targetId }) {
      if (!Array.isArray(data?.docs)) return null;
      const key = keyOf(targetId);
      try {
        const raw = localStorage.getItem(key);
        if (raw && damaged(key).includes(raw)) keepCopy(key, raw);
        for (const copy of Array.isArray(data.danificados) ? data.danificados : []) if (typeof copy === "string") keepCopy(key, copy);
      } catch (err) {
        console.warn("Aviso ao restaurar os documentos do Markdown:", err);
        return "Documentos do Markdown NÃO restaurados: falta espaço no navegador";
      }
      if (Array.isArray(data.assets) && DB.available) {
        for (const asset of data.assets) {
          if (asset?.asset_id && asset.data_url) DB.saveBoardAsset(asset).catch(err => console.warn("Aviso ao restaurar imagem do Markdown:", err));
        }
      }
      const { saved, docs: current, folders } = read(key);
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
