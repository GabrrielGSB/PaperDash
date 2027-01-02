/* O Quadro no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o Quadro fechado. */

/* ---- arquivos do Quadro (a janela é js/modulos/quadro/kanban-file-manager.js) ----
   Como na Lousa, cada documento tem um índice: { files: [{ id, name, folderId, named }], folders: [{ id, name, parentId }], current }.
   O primeiro quadro guarda o id de antes de haver arquivos ("paper:<id>" ou "global"); os outros são "paper:<id>#<código>".
   named: a pessoa já deu nome ao arquivo, ou ele nasceu com um */
const KanbanIndex = {
  _cache: {},
  base(paperId = APP.currentPaper?.paper_id) { return paperId ? `paper:${paperId}` : "global"; },
  key(base) { return `paperdash-quadro-files:${base}`; },

  read(base = this.base()) {
    if (this._cache[base]) return this._cache[base];
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.key(base))); } catch (_) { /* índice ilegível: recomeça e recupera os quadros do banco */ }
    const index = {
      files: Array.isArray(saved?.files) ? saved.files.filter(f => f?.id && f.name) : [],
      folders: Array.isArray(saved?.folders) ? saved.folders.filter(f => f?.id && f.name) : [],
      current: saved?.current
    };
    if (!index.files.length) index.files.push({ id: base, name: "Quadro", folderId: null });
    if (!index.files.some(f => f.id === index.current)) index.current = index.files[0].id;
    return (this._cache[base] = index);
  },

  write(index, base = this.base()) {
    this._cache[base] = index;
    try { localStorage.setItem(this.key(base), JSON.stringify(index)); } catch (e) { console.warn("Aviso ao guardar os arquivos do Quadro:", e); }
  },

  freeName(index, wanted) {
    const names = new Set(index.files.map(f => f.name));
    let name = wanted;
    for (let i = 2; names.has(name); i++) name = `${wanted} ${i}`;
    return name;
  },

  // Quadro que está no banco e sumiu do índice volta para a lista
  async adoptLost(base = this.base()) {
    if (!DB.available) return;
    const index = this.read(base), known = new Set(index.files.map(f => f.id));
    const lost = ((await DB.getKanbanKeys().catch(() => [])) || []).filter(id => String(id).startsWith(`${base}#`) && !known.has(id));
    if (!lost.length) return;
    lost.forEach(id => index.files.push({ id, name: this.freeName(index, "Quadro recuperado"), folderId: null, named: true }));
    this.write(index, base);
  },

  async record(id) {
    const live = typeof KanbanBoard !== "undefined" && KanbanBoard.kanban?.kanban_id === id ? KanbanBoard.kanban : null;
    return live || APP.kanbanMemory[id] || (DB.available ? await this.load(id) : null) || null;
  },

  // Do banco. null é "não existe"; a falha é erro, para ninguém tomar um quadro que não leu por um quadro que não há
  async load(id) {
    try {
      return await DB.getKanban(id);
    } catch (err) {
      console.warn("Aviso ao ler quadro:", err);
      const failure = new Error("Não foi possível ler o Quadro agora. Tente de novo.");
      failure.name = "o Quadro não pôde ser lido"; // é o motivo que o salvamento automático mostra
      throw failure;
    }
  },

  async store(id, record) {
    APP.kanbanMemory[id] = record;
    if (DB.available) await DB.saveKanban(record);
  },

  // Backup: os ids vão sem o documento na frente, para valer em outro
  async pack(base) {
    await this.adoptLost(base);
    const index = this.read(base), only = index.files[0];
    if (index.files.length === 1 && !index.folders.length && only.id === base && only.name === "Quadro") return null;
    const strip = id => id.slice(base.length), files = [];
    for (const f of index.files) files.push({ id: strip(f.id), name: f.name, folderId: f.folderId || null, named: !!f.named, board: JSON.parse(JSON.stringify(await this.record(f.id))) });
    return { files, folders: index.folders, current: strip(index.current) };
  },

  async unpack(data, base) {
    const index = this.read(base);
    let count = 0;
    for (const f of Array.isArray(data?.files) ? data.files : []) {
      if (!f?.name || typeof f.id !== "string" || (f.id && f.id[0] !== "#")) continue;
      const id = base + f.id;
      if (f.board && typeof f.board === "object") await this.store(id, kanbanFromBackup(f.board, id));
      index.files = [...index.files.filter(old => old.id !== id), { id, name: String(f.name), folderId: f.folderId || null, named: !!f.named }];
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
      const record = await this.record(f.id);
      if (record) await this.store(rename(f.id), { ...record, kanban_id: rename(f.id) });
    }
    this.write({ files: index.files.map(f => ({ ...f, id: rename(f.id) })), folders: index.folders, current: rename(index.current) }, to);
    await this.clear(from);
  },

  // Apaga os quadros extras e o índice de um documento
  async clear(base) {
    for (const id of ((DB.available && await DB.getKanbanKeys().catch(() => [])) || [])) {
      if (!String(id).startsWith(`${base}#`)) continue;
      delete APP.kanbanMemory[id];
      await DB.deleteKanban(id);
    }
    delete this._cache[base];
    localStorage.removeItem(this.key(base));
  }
};
window.KanbanIndex = KanbanIndex;

// Até a versão 1.15.10 todo quadro nascia com estas quatro listas: vazias, não contam como conteúdo
function isKanbanUsed(record) {
  const lists = record?.lists || [], first = ["A Fazer", "Estudando", "Revisar", "Concluído"];
  return !!record?.cards?.length || (lists.length > 0 && (lists.length !== 4 || lists.some((l, i) => l.title !== first[i]))) || !!record?.listGroups?.length || !!record?.archived?.length || !!record?.automations?.length;
}

// O backup vem de fora, e ids e cores vão para dentro do HTML: o que não cabe lá é trocado. O resto fica como veio
function safeBackupBoard(source) {
  const board = JSON.parse(JSON.stringify(source)), swapped = new Map(), stamp = Date.now().toString(36);
  const items = (value) => (Array.isArray(value) ? value.filter(x => x && typeof x === "object") : []);
  const safe = (value) => value === undefined || value === null || value === "" || Number.isFinite(value) || (typeof value === "string" && !/['"`\\<>&\s]/.test(value));
  // O mesmo id estranho vira o mesmo id novo, para as referências a ele acompanharem
  const renamed = (value, prefix) => {
    if (safe(value)) return value;
    const key = `${prefix}:${JSON.stringify(value)}`;
    if (!swapped.has(key)) swapped.set(key, `${prefix}_${stamp}_${swapped.size + 1}`);
    return swapped.get(key);
  };
  const rename = (item, key, prefix) => { if (key in item) item[key] = renamed(item[key], prefix); };
  const plainColor = (item) => { if (item.color && !/^#?[\w-]+$/.test(item.color)) delete item.color; };
  const palette = items(board.coverPalette), covers = new Set(palette.map(c => c.id));

  const fixList = (l) => { rename(l, "id", "lst"); rename(l, "groupId", "grp"); plainColor(l); };
  const fixGroup = (g) => { rename(g, "id", "grp"); rename(g, "parentId", "lst"); plainColor(g); };
  const fixCard = (c) => {
    rename(c, "id", "card");
    rename(c, "listId", "lst");
    rename(c, "parentId", "card");
    if (Array.isArray(c.labelIds)) c.labelIds = c.labelIds.map(id => renamed(id, "lbl"));
    items(c.checklist).forEach(item => rename(item, "id", "chk"));
    if (c.paperRef && !(safe(c.paperRef.kind) && safe(c.paperRef.id))) c.paperRef = null;
    if (c.coverColor && !safe(c.coverColor)) c.coverColor = covers.has(c.coverColor) ? renamed(c.coverColor, "cor") : "";
    if (c.coverImage && /["<>\\]/.test(c.coverImage)) c.coverImage = "";
    if (c.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(c.dueDate)) c.dueDate = "";
    if (c.priority && !/^[\w-]+$/.test(c.priority)) c.priority = "none";
  };

  palette.forEach(c => rename(c, "id", "cor"));
  items(board.labels).forEach(l => { rename(l, "id", "lbl"); plainColor(l); });
  items(board.lists).forEach(fixList);
  items(board.listGroups).forEach(fixGroup);
  items(board.cards).forEach(fixCard);
  items(board.automations).forEach(r => {
    rename(r, "id", "aut");
    rename(r, "from", "lst");
    rename(r, "to", "lst");
    const actions = r.actions || {};
    if (actions.color && !safe(actions.color)) delete actions.color;
    for (const key of ["removeLabels", "addLabels"]) if (Array.isArray(actions[key])) actions[key] = actions[key].map(id => renamed(id, "lbl"));
  });
  items(board.archived).forEach(a => {
    if (a.list) fixList(a.list);
    if (a.group) fixGroup(a.group);
    items(a.cards).forEach(fixCard);
  });
  return board;
}

function kanbanFromBackup(source, kanbanId) {
  const kanban = safeBackupBoard(source);
  const list = name => (Array.isArray(kanban[name]) ? kanban[name] : []);
  return {
    kanban_id: kanbanId,
    updated_at: kanban.updated_at || new Date().toISOString(),
    labels: list("labels"),
    lists: list("lists"),
    cards: list("cards"),
    ...(Array.isArray(kanban.listGroups) ? { listGroups: kanban.listGroups } : {}),
    ...(Array.isArray(kanban.archived) ? { archived: kanban.archived } : {}),
    ...(Array.isArray(kanban.automations) ? { automations: kanban.automations } : {}),
    ...(Array.isArray(kanban.coverPalette) ? { coverPalette: kanban.coverPalette } : {})
  };
}

// O que faltava gravar não pode cair por cima do que foi restaurado, nem trazer de volta o que foi excluído
const flushKanban = async () => { if (typeof KanbanBoard !== "undefined") await KanbanBoard.flushKanbanSave(); };

ProjectContent.register("quadro", {
  keys: ["kanban", "kanban_files"],

  async collect({ kanbanId }, payload) {
    let record = (typeof KanbanBoard !== "undefined" && KanbanBoard.kanban?.kanban_id === kanbanId)
      ? KanbanBoard.kanban
      : (APP.kanbanMemory[kanbanId] || null);
    // Sem a leitura, o backup falha: sair sem o quadro trocaria uma cópia boa por outra incompleta
    if (!record && DB.available) record = await KanbanIndex.load(kanbanId);
    const hasContent = isKanbanUsed(record);
    if (hasContent) payload.kanban = JSON.parse(JSON.stringify(record));
    // Mais de um quadro, ou quadro com nome ou pasta: vão todos ("kanban" continua, para versões antigas do app)
    const files = await KanbanIndex.pack(kanbanId);
    if (files) payload.kanban_files = files;
    return files?.files.length > 1 ? "quadros" : hasContent || files ? "quadro" : null;
  },

  async restore({ kanban, kanban_files }, { paper, kanbanId }) {
    await flushKanban();
    if (kanban_files && typeof kanban_files === "object") {
      const count = await KanbanIndex.unpack(kanban_files, kanbanId);
      return count ? (count === 1 ? "1 quadro restaurado" : `${count} quadros restaurados`) : null;
    }
    if (!kanban || typeof kanban !== "object") return null;
    const record = kanbanFromBackup(kanban, kanbanId);
    await KanbanIndex.store(kanbanId, record);
    // O quadro restaurado aparece aberto, mesmo que o arquivo dele tenha sido excluído ou outro estivesse em uso
    const index = KanbanIndex.read(kanbanId);
    if (index.current !== kanbanId) {
      if (!index.files.some(f => f.id === kanbanId)) index.files.push({ id: kanbanId, name: KanbanIndex.freeName(index, "Quadro"), folderId: null });
      index.current = kanbanId;
      KanbanIndex.write(index, kanbanId);
    }
    return record.cards.length ? (paper ? "Quadro do documento restaurado" : "Quadro restaurado") : null;
  },

  async move({ from, to }) {
    await flushKanban();
    const old = APP.kanbanMemory[from] || await DB.getKanban(from);
    if (isKanbanUsed(old)) await KanbanIndex.store(to, { ...old, kanban_id: to });
    await KanbanIndex.move(from, to);
  },

  async clear({ ref }) {
    await flushKanban();
    delete APP.kanbanMemory[ref];
    if (DB.available) await DB.deleteKanban(ref);
    await KanbanIndex.clear(ref);
  },

  async warning(paperId) {
    const boards = await Promise.all(KanbanIndex.read(projectRef(paperId)).files.map(f => KanbanIndex.record(f.id).catch(() => null)));
    const count = boards.filter(isKanbanUsed).length;
    return count ? `${count} ${count === 1 ? "quadro" : "quadros"}` : null;
  }
});
