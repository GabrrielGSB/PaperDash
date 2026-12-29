// Sobras: conteúdo de documentos que já foram excluídos e imagens que nada mais usa. Aqui só acha, exporta e apaga;
// a lista e as confirmações ficam na página Armazenamento (storage-manager.js).
(() => {
  // O dono de cada registro: { tabela: [singular, plural, campo do dono] }. Sem campo, o dono está na própria chave
  const TABLES = {
    boards: ["lousa", "lousas"], kanbans: ["quadro", "quadros"], circuits: ["circuito SPICE", "circuitos SPICE", "paper_ref"],
    models3d: ["modelo 3D", "modelos 3D", "paper_ref"], graphs: ["gráfico", "gráficos", "paper_ref"], user_states: ["progresso de estudo", "progressos de estudo"]
  };
  const LATEX = ["projeto LaTeX", "projetos LaTeX", "paper_ref"], MARKDOWN = ["documento do Markdown", "documentos do Markdown"];

  // "paper:<documento>" ou "paper:<documento>#<lousa>"
  const ownerOf = (ref) => (String(ref).startsWith("paper:") ? String(ref).slice(6) : null);

  // Passa por todos os registros, um de cada vez
  function each(db, store, visit) {
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(store)) return resolve();
      const request = db.transaction(store, "readonly").objectStore(store).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve();
        visit(cursor.value, cursor.primaryKey);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async function withLatex(action) {
    const db = await PaperStorage.openDb("PaperDashLatexDB");
    if (!db) return;
    try { await action(db); } finally { db.close(); }
  }

  /* ---------------- documentos ---------------- */
  async function livePapers() {
    const ids = await DB._tx("papers", "readonly", (s) => s.getAllKeys());
    return new Set([...ids, APP.scopeId, APP.currentPaper?.paper_id].filter(Boolean));
  }

  // [{ id, bytes, parts: ["2 lousas"], names: [...], updated }], do mais pesado para o mais leve
  async function documents() {
    const live = await livePapers(), found = new Map();
    const isLive = (id) => live.has(id) || (id.includes("#") && live.has(id.slice(0, id.lastIndexOf("#"))));
    const at = (raw) => {
      if (!raw || isLive(raw)) return null;
      const id = raw.replace(/#[^#]*$/, "");
      if (!found.has(id)) found.set(id, { id, bytes: 0, counts: new Map(), names: [], updated: 0 });
      return found.get(id);
    };
    const count = (doc, label, n = 1) => doc.counts.set(label, (doc.counts.get(label) || 0) + n);
    const add = (label, value, raw) => {
      const doc = at(raw);
      if (!doc) return;
      doc.bytes += PaperStorage.weigh(value);
      count(doc, label);
      const name = value.name || value.title, when = new Date(value.updated_at || value.updatedAt || 0).getTime();
      if (typeof name === "string" && name.trim()) doc.names.push(name.trim());
      if (when > doc.updated) doc.updated = when;
    };
    const db = await DB.open();
    // Os pedaços das lousas grandes contam no tamanho, mas não são outras lousas
    await each(db, "board_parts", (value, key) => { const doc = at(ownerOf(key[0])); if (doc) doc.bytes += PaperStorage.weigh(value); });
    for (const [store, label] of Object.entries(TABLES)) {
      await each(db, store, (value, key) => add(label, value, store === "user_states" ? String(key) : ownerOf(label[2] ? value[label[2]] : key)));
    }
    await withLatex((latex) => each(latex, "projects", (value) => add(LATEX, value, ownerOf(value[LATEX[2]]))));

    // Chaves do localStorage: "<chave da ficha>:<documento>" e os índices das lousas e dos quadros
    const bases = [...projectKeyBases().map((base) => `${base}:`), "paperdash-lousa-files:paper:", "paperdash-quadro-files:paper:"];
    for (const key of Object.keys(localStorage)) {
      const base = bases.find((b) => key.startsWith(b)), doc = base && at(key.slice(base.length));
      if (!doc) continue;
      const text = localStorage.getItem(key);
      doc.bytes += (key.length + text.length) * 2;
      if (base !== "paperdash-markdown-documentos:") continue;
      try {
        const { docs } = JSON.parse(text);
        if (docs.length) count(doc, MARKDOWN, docs.length);
        doc.names.push(...docs.map((d) => d.title).filter(Boolean));
      } catch (_) { count(doc, MARKDOWN); }
    }
    return [...found.values()].sort((a, b) => b.bytes - a.bytes).map(({ counts, ...doc }) => ({
      ...doc, parts: [...counts].map(([[one, many], n]) => `${n} ${n === 1 ? one : many}`)
    }));
  }

  // Um backup comum: importar devolve o conteúdo dentro de um documento em branco
  async function backupOf(id) {
    await BoardIndex.adoptLost(projectRef(id)); // lousas e quadros que saíram da lista do documento
    await KanbanIndex.adoptLost(projectRef(id));
    return (await buildPaperBackupPayload(newBlankPaper(id, `Recuperado: ${id}`), { library: false })).payload;
  }

  // Confere de novo: o documento pode ter voltado, por um backup importado em outra aba
  async function eraseDocument(id) {
    if ((await livePapers()).has(id)) return false;
    await deleteProjectContent(id);
    await DB.deleteUserState(id);
    return true;
  }

  /* ---------------- imagens ---------------- */
  // Uma imagem está em uso se o id dela aparece em qualquer texto guardado ou aberto agora, inclusive no desfazer.
  // Procurar em tudo, e não só nos lugares conhecidos, evita apagar uma imagem usada por um módulo novo
  async function unusedImages() {
    const db = await DB.open(), images = new Map();
    await each(db, "board_assets", (value, key) => images.set(key, { id: key, bytes: PaperStorage.weigh(value), mime: value.mime || "" }));
    const seen = new Set();
    const scan = (value) => {
      if (!images.size || value == null) return;
      if (typeof value === "string") {
        if (value.length <= 80) images.delete(value);
        if (value.length < 8 || /^data:[\w/+.-]+;base64,/.test(value)) return;
        for (const id of images.keys()) if (value.includes(id)) images.delete(id);
        return;
      }
      if (typeof value !== "object" || value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value) || seen.has(value)) return;
      seen.add(value);
      if (Array.isArray(value)) return value.forEach(scan);
      for (const [key, item] of Object.entries(value)) { images.delete(key); scan(item); }
    };
    const fresh = (value) => { seen.clear(); scan(value); };
    const skip = new Set(["board_assets", "pdfs", "pdf_files_data", "audio_tracks"]);
    for (const store of db.objectStoreNames) if (!skip.has(store)) await each(db, store, fresh);
    await withLatex((latex) => each(latex, "projects", fresh));
    for (const key of Object.keys(localStorage)) scan(localStorage.getItem(key));
    fresh([APP.boardMemory, APP.kanbanMemory, APP.currentPaper, APP.currentUserState]);
    if (typeof BoardEditor !== "undefined") fresh([BoardEditor.board, BoardEditor._groupStack, BoardEditor.history, BoardEditor.redoStack, BoardEditor.clipboard]);
    const studio = window.Model3DStudio;
    if (studio) fresh([studio.models, studio.images, studio.undoStack, studio.redoStack]);
    return [...images.values()].sort((a, b) => b.bytes - a.bytes);
  }

  // Só as que apareceram na lista e continuam sem uso agora
  async function eraseImages(ids) {
    const unused = new Set((await unusedImages()).map((image) => image.id)), gone = ids.filter((id) => unused.has(id));
    for (const id of gone) {
      await DB._tx("board_assets", "readwrite", (s) => s.delete(id));
      ImageStore.cache.delete(id);
    }
    return gone.length;
  }

  const find = async () => (DB.available ? { documents: await documents(), images: await unusedImages() } : { documents: [], images: [] });
  window.StorageLeftovers = { find, backupOf, eraseDocument, eraseImages };
})();
