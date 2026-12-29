/* A Lousa no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com a Lousa fechada. */

/* ---- arquivos da Lousa (a janela é js/modulos/lousa/board-files.js) ----
   Cada documento tem um índice: { files: [{ id, name, folderId }], folders: [{ id, name, parentId }], current }.
   A primeira lousa guarda o id de antes de haver arquivos ("paper:<id>"); as outras são "paper:<id>#<código>" */
const BoardIndex = {
  _cache: {},
  base(paperId = APP.currentPaper?.paper_id) { return paperId ? `paper:${paperId}` : "global-board"; },
  key(base) { return `paperdash-lousa-files:${base}`; },

  read(base = this.base()) {
    if (this._cache[base]) return this._cache[base];
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.key(base))); } catch (_) { /* índice ilegível: recomeça e recupera as lousas do banco */ }
    const index = {
      files: Array.isArray(saved?.files) ? saved.files.filter(f => f?.id && f.name) : [],
      folders: Array.isArray(saved?.folders) ? saved.folders.filter(f => f?.id && f.name) : [],
      current: saved?.current
    };
    if (!index.files.length) index.files.push({ id: base, name: "Lousa", folderId: null });
    if (!index.files.some(f => f.id === index.current)) index.current = index.files[0].id;
    return (this._cache[base] = index);
  },

  write(index, base = this.base()) {
    this._cache[base] = index;
    try { localStorage.setItem(this.key(base), JSON.stringify(index)); } catch (e) { console.warn("Aviso ao guardar os arquivos da Lousa:", e); }
  },

  freeName(index, wanted) {
    const names = new Set(index.files.map(f => f.name));
    let name = wanted;
    for (let i = 2; names.has(name); i++) name = `${wanted} ${i}`;
    return name;
  },

  // Lousa que está no banco e sumiu do índice volta para a lista
  async adoptLost(base = this.base()) {
    if (!DB.available) return;
    const index = this.read(base), known = new Set(index.files.map(f => f.id));
    const lost = ((await DB.getBoardKeys().catch(() => [])) || []).filter(id => String(id).startsWith(`${base}#`) && !known.has(id));
    if (!lost.length) return;
    lost.forEach(id => index.files.push({ id, name: this.freeName(index, "Lousa recuperada"), folderId: null }));
    this.write(index, base);
  },

  // A lousa aberta, inteira. Com um grupo aberto ou uma forma própria sendo criada, a tela só tem aquela parte: o resto está
  // guardado na pilha dos grupos e no rascunho da forma
  live(id) {
    const board = typeof BoardEditor !== "undefined" ? BoardEditor.board : null;
    if (!board || board.board_id !== id) return null;
    const draft = BoardEditor._customShapeDraft, stack = BoardEditor._groupStack || [];
    if (!draft && !stack.length) return board;
    let { viewport, nodes, arrows, strokes, cadShapes } = board;
    if (draft) ({ prevViewport: viewport, prevNodes: nodes, prevArrows: arrows, prevStrokes: strokes, prevCadShapes: cadShapes } = draft);
    // Do grupo aberto para fora. Apagar e desfazer trocam a lista de um grupo por outra, e ele só a recebe ao ser fechado
    for (const level of [...stack].reverse()) {
      const inner = { innerNodes: nodes, innerArrows: arrows };
      nodes = level.parentNodes.map(n => (n.id === level.groupNodeId ? { ...n, ...inner } : n));
      ({ parentViewport: viewport, parentArrows: arrows, parentStrokes: strokes, parentCadShapes: cadShapes } = level);
    }
    return { ...board, viewport, nodes, arrows, strokes, cadShapes };
  },

  async record(id) {
    const record = this.live(id) || APP.boardMemory[id];
    if (record || !DB.available) return record || null;
    try {
      return (await DB.getBoard(id)) || null; // criada e nunca usada: não há registro, e o backup segue sem o conteúdo dela
    } catch (err) {
      console.warn("Aviso ao ler lousa:", err);
      return null;
    }
  },

  // Backup: os ids vão sem o documento na frente, para valer em outro
  async pack(base) {
    const index = this.read(base);
    if (index.files.length === 1 && !index.folders.length && index.files[0].id === base && index.files[0].name === "Lousa") return null;
    const strip = id => id.slice(base.length), files = [];
    for (const f of index.files) files.push({ id: strip(f.id), name: f.name, folderId: f.folderId || null, board: JSON.parse(JSON.stringify(await this.record(f.id))) });
    return { files, folders: index.folders, current: strip(index.current) };
  },

  async unpack(data, base) {
    const index = this.read(base);
    let count = 0;
    for (const f of Array.isArray(data?.files) ? data.files : []) {
      if (!f?.name || typeof f.id !== "string" || (f.id && f.id[0] !== "#")) continue;
      const id = base + f.id;
      if (f.board && typeof f.board === "object") {
        APP.boardMemory[id] = { ...f.board, board_id: id };
        if (DB.available) await DB.saveBoard(APP.boardMemory[id]);
      }
      index.files = [...index.files.filter(old => old.id !== id), { id, name: String(f.name), folderId: f.folderId || null }];
      count++;
    }
    const folders = (Array.isArray(data?.folders) ? data.folders : []).filter(f => f?.id && f.name);
    index.folders = [...index.folders.filter(old => !folders.some(f => f.id === old.id)), ...folders];
    if (index.files.some(f => f.id === base + data?.current)) index.current = base + data.current;
    this.write(index, base);
    return count;
  },

  async move(from, to) {
    if (localStorage.getItem(this.key(from)) === null) return;
    const index = this.read(from), rename = id => to + id.slice(from.length);
    for (const f of index.files) {
      const rec = await this.record(f.id);
      if (rec) {
        APP.boardMemory[rename(f.id)] = { ...rec, board_id: rename(f.id) };
        if (DB.available) await DB.saveBoard(APP.boardMemory[rename(f.id)]);
      }
    }
    this.write({ files: index.files.map(f => ({ ...f, id: rename(f.id) })), folders: index.folders, current: rename(index.current) }, to);
    await this.clear(from);
  },

  // Apaga as lousas extras e o índice de um documento
  async clear(base) {
    for (const id of ((DB.available && await DB.getBoardKeys().catch(() => [])) || [])) {
      if (!String(id).startsWith(`${base}#`)) continue;
      delete APP.boardMemory[id];
      await DB.deleteBoard(id);
    }
    delete this._cache[base];
    localStorage.removeItem(this.key(base));
  }
};
window.BoardIndex = BoardIndex;

// "Minhas Formas" e os subfluxos salvos valem para todos os projetos: vão em todo backup e, na volta, se juntam aos que já existem
const BOARD_LIBRARY = {
  custom_shapes: { key: "paperdash-lousa-formas", one: "forma própria", many: "formas próprias" },
  saved_subflows: { key: "paperdash-lousa-subfluxos", one: "subfluxo", many: "subfluxos" }
};

function restoreBoardLibrary(payload) {
  const done = [], failed = [];
  for (const [name, { key, one, many }] of Object.entries(BOARD_LIBRARY)) {
    const stamp = item => String(item.updatedAt || item.createdAt || item.savedAt || "");
    const items = new Map(readStoredList(key).map(item => [item?.id, item]));
    let count = 0;
    for (const item of Array.isArray(payload[name]) ? payload[name] : []) {
      if (!/^[\w-]+$/.test(item?.id) || (items.has(item.id) && stamp(items.get(item.id)) >= stamp(item))) continue;
      items.set(item.id, item);
      count++;
    }
    if (!count) continue;
    try {
      localStorage.setItem(key, JSON.stringify([...items.values()]));
      done.push(`${count} ${count === 1 ? one : many}`);
    } catch (err) {
      console.warn(`Aviso ao restaurar ${many}:`, err);
      failed.push(many);
    }
  }
  return [
    ...(done.length ? [`Coleção da Lousa restaurada: ${done.join(" e ")}`] : []),
    ...(failed.length ? [`Coleção da Lousa NÃO restaurada (${failed.join(" e ")}): falta espaço no navegador`] : [])
  ];
}

const isBoardUsed = record => ["nodes", "arrows", "strokes", "cadShapes"].some(list => record?.[list]?.length);

ProjectContent.register("lousa", {
  keys: ["board", "board_files", ...Object.keys(BOARD_LIBRARY)],

  async collect({ paper, boardId, library }, payload) {
    const record = await BoardIndex.record(boardId);
    const hasContent = isBoardUsed(record);
    if (hasContent) payload.board = JSON.parse(JSON.stringify(record));
    // Mais de uma lousa, ou lousa com nome ou pasta: vão todas ("board" continua, para versões antigas do app)
    const files = await BoardIndex.pack(boardId);
    if (files) payload.board_files = files;

    // Imagens das lousas e dos aprofundamentos das seções, que usam o mesmo depósito
    const ids = new Set(
      [record, ...(files?.files || []).map(f => f.board)].flatMap(b => b?.nodes || [])
        .filter(n => (n.type === "image" || n.type === "model3d") && n.assetId)
        .map(n => n.assetId)
    );
    for (const section of (paper?.sections || [])) {
      for (const dive of (section.deep_dive || [])) {
        for (const m of String(dive.content || "").matchAll(/pd-asset:\/\/([a-zA-Z0-9_-]+)/g)) ids.add(m[1]);
      }
    }
    const assets = [];
    for (const id of ids) {
      let asset = null;
      if (DB.available) {
        try {
          asset = await DB.getBoardAsset(id);
        } catch (err) {
          console.warn("Aviso ao ler imagem para backup:", err);
        }
      }
      const cachedUrl = ImageStore.cache.get(id);
      if (asset?.data_url) assets.push(asset);
      else if (cachedUrl) assets.push({ asset_id: id, data_url: cachedUrl, mime: "image/png", created_at: new Date().toISOString() });
    }
    if (assets.length) payload.board_assets = assets;
    const names = files?.files.length > 1 ? ["lousas"] : hasContent || files ? ["lousa"] : [];
    for (const [name, { key, many }] of library ? Object.entries(BOARD_LIBRARY) : []) {
      const items = readStoredList(key);
      if (!items.length) continue;
      payload[name] = items;
      names.push(many);
    }
    return names.join(", ");
  },

  async restore(payload, ctx) {
    const message = await this.restoreBoards(payload, ctx);
    return [...(message ? [message] : []), ...restoreBoardLibrary(payload)];
  },

  async restoreBoards(payload, { paper, boardId }) {
    for (const asset of Array.isArray(payload.board_assets) ? payload.board_assets : []) {
      if (!asset?.asset_id || !asset?.data_url) continue;
      ImageStore.cache.set(asset.asset_id, asset.data_url);
      if (DB.available) {
        await DB.saveBoardAsset({
          asset_id: asset.asset_id,
          data_url: asset.data_url,
          mime: asset.mime || "image/png",
          created_at: asset.created_at || new Date().toISOString()
        });
      }
    }
    if (typeof BoardEditor !== "undefined") await BoardEditor.flushBoardSave(); // o que faltava gravar não pode cair por cima do restaurado
    if (payload.board_files && typeof payload.board_files === "object") {
      const count = await BoardIndex.unpack(payload.board_files, boardId);
      return count ? (count === 1 ? "1 lousa restaurada" : `${count} lousas restauradas`) : null;
    }
    if (!payload.board || typeof payload.board !== "object") return null;
    const list = name => (Array.isArray(payload.board[name]) ? payload.board[name] : []);
    const record = {
      board_id: boardId,
      updated_at: payload.board.updated_at || new Date().toISOString(),
      viewport: { panX: 120, panY: 80, zoom: 1, ...(payload.board.viewport || {}) },
      nodes: list("nodes"),
      arrows: list("arrows"),
      strokes: list("strokes"),
      cadShapes: list("cadShapes"),
      ...(list("layers").length && { layers: list("layers") })
    };
    // Backups antigos não têm estes dois
    for (const name of ["animations", "cadVariables"]) if (Array.isArray(payload.board[name])) record[name] = payload.board[name];
    APP.boardMemory[boardId] = record;
    if (DB.available) await DB.saveBoard(record);
    if (!record.nodes.length && !record.arrows.length && !record.strokes.length && !record.cadShapes.length) return null;
    return paper ? "Lousa do documento restaurada" : "Lousa restaurada";
  },

  async move({ from, to }) {
    const old = BoardIndex.live(from) || APP.boardMemory[from] || await DB.getBoard(from); // um erro do banco para a mudança aqui
    if (isBoardUsed(old)) {
      APP.boardMemory[to] = { ...old, board_id: to };
      await DB.saveBoard(APP.boardMemory[to]);
    }
    await BoardIndex.move(from, to);
  },

  async clear({ ref }) {
    if (typeof BoardEditor !== "undefined") await BoardEditor.flushBoardSave(); // uma gravação atrasada traria a lousa de volta
    delete APP.boardMemory[ref];
    if (DB.available) await DB.deleteBoard(ref);
    await BoardIndex.clear(ref);
  },

  async warning(paperId) {
    const boards = await Promise.all(BoardIndex.read(projectRef(paperId)).files.map(f => BoardIndex.record(f.id)));
    const count = boards.filter(isBoardUsed).length;
    return count ? `${count} ${count === 1 ? "lousa" : "lousas"}` : null;
  }
});
