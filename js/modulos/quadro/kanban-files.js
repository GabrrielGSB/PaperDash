/* Exportar o quadro em um JSON próprio e importar: desse JSON, ou da parte do Quadro em um backup geral do PaperDash. */
const KANBAN_FILE_TYPE = "paperdash-quadro";

Object.assign(KanbanBoard, {
  /* -------------------- EXPORTAR -------------------- */
  buildBoardFile(kanban = this.kanban) {
    // Enquanto o quadro não tem nome próprio, vale o do documento
    const saved = KanbanIndex.read().files.find(f => f.id === kanban.kanban_id);
    const title = saved?.named ? saved.name : APP.currentPaper?.meta?.title || saved?.name || "Quadro";
    return { type: KANBAN_FILE_TYPE, schema_version: "1.0", exported_at: new Date().toISOString(), title, kanban: JSON.parse(JSON.stringify(kanban)) };
  },

  exportBoard(kanban = this.kanban) {
    if (!kanban) return;
    const file = this.buildBoardFile(kanban);
    const name = file.title.replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `Quadro - ${name || "PaperDash"} - ${file.exported_at.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Quadro exportado em .json.", "success");
  },

  /* -------------------- LER O ARQUIVO -------------------- */
  /* Devolve { files: [{ name, folderId, current, board }], folders }, ou lança um erro com a explicação para a pessoa.
     Só um backup geral pode trazer vários quadros, com as pastas deles */
  readBoardFiles(text, fallbackName = "Quadro") {
    let data;
    try {
      data = JSON.parse(String(text).replace(/^\uFEFF/, ""));
    } catch (_) {
      throw new Error("Este arquivo não é um JSON válido.");
    }
    const isBackup = data?.type === "backup";
    if (!isBackup && data?.type !== KANBAN_FILE_TYPE) throw new Error("Este JSON não é um backup do PaperDash nem um quadro exportado.");
    const named = (value) => (typeof value === "string" && value.trim().slice(0, 120)) || fallbackName;
    const pack = isBackup && data.kanban_files;
    const packed = (Array.isArray(pack?.files) ? pack.files : []).filter(f => f && typeof f === "object");
    if (packed.length) {
      const folders = (Array.isArray(pack.folders) ? pack.folders : []).filter(f => f && typeof f === "object" && f.id).map(f => ({ id: f.id, name: named(f.name), parentId: f.parentId || null }));
      return { folders, files: packed.map(f => ({
        name: named(f.name), folderId: f.folderId || null, current: f.id === pack.current,
        board: f.board && typeof f.board === "object" ? this.cleanImportedBoard(f.board) : this.createDefaultKanban()
      })) };
    }
    const board = data.kanban;
    if (!board || typeof board !== "object" || (!Array.isArray(board.lists) && !Array.isArray(board.cards))) {
      throw new Error(isBackup ? "Este backup do PaperDash não tem um quadro." : "Não há um quadro neste arquivo.");
    }
    return { folders: [], files: [{ name: named(isBackup ? data.paper_data?.meta?.title : data.title), folderId: null, current: true, board: this.cleanImportedBoard(board) }] };
  },

  // O arquivo vem de fora: fica só o que o quadro conhece, no formato certo. Os ids vão para dentro do HTML
  cleanImportedBoard(board) {
    const list = (value) => (Array.isArray(value) ? value.filter(x => x && typeof x === "object") : []);
    const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value) : "");
    const safeId = (value) => typeof value === "string" && value !== "" && !/['"`\\<>&\s]/.test(value);
    const color = (value) => (this.isHexColor(value) || this.COLOR_DEFS.some(c => c.id === value) ? value : "");
    // Cada tipo tem o seu mapa: um id repetido ou perigoso é trocado, e as referências a ele acompanham
    const renamer = (items, prefix) => {
      const ids = new Map(), used = new Set();
      const own = items.map(item => {
        const id = safeId(item.id) && !used.has(item.id) ? item.id : this.genId(prefix);
        used.add(id);
        if (!ids.has(item.id)) ids.set(item.id, id);
        return id;
      });
      return { own, of: (id) => ids.get(id) || null };
    };

    // As listas arquivadas passam pela mesma limpeza e são separadas no fim
    const rawArchive = this.cleanArchive(board.archived), active = list(board.lists).length;
    const rawLists = [...list(board.lists), ...rawArchive.map(a => a.list)], rawCards = [...list(board.cards), ...rawArchive.flatMap(a => a.cards)], rawLabels = list(board.labels);
    const rawGroups = [...list(board.listGroups), ...rawArchive.map(a => a.group).filter(Boolean)].filter((g, i, all) => all.findIndex(x => x.id === g.id) === i);
    const listIds = renamer(rawLists, "lst"), cardIds = renamer(rawCards, "card"), labelIds = renamer(rawLabels, "lbl"), groupIds = renamer(rawGroups, "grp");
    const lists = rawLists.map((l, i) => ({
      id: listIds.own[i],
      title: text(l.title).trim() || "Lista",
      collapsed: false,
      ...(groupIds.of(l.groupId) ? { groupId: groupIds.of(l.groupId), groupCollapsed: !!l.groupCollapsed } : {}),
      ...(l.minimized ? { minimized: true } : {}),
      ...(this.isHexColor(l.color) ? { color: l.color } : {}),
      ...(typeof l.newCardsOnTop === "boolean" ? { newCardsOnTop: l.newCardsOnTop } : {}),
      ...(l.hideChecklistNew ? { hideChecklistNew: true } : {})
    }));
    const kept = lists.slice(0, active);
    if (!kept.length && rawCards.some(c => !listIds.of(c.listId))) kept.push({ id: this.genId("lst"), title: "Importados", collapsed: false });
    const palette = list(board.coverPalette).filter(c => safeId(c.id) && this.isHexColor(c.hex)).map(c => ({ id: c.id, label: text(c.label) || c.id, hex: c.hex }));

    const cards = rawCards.map((c, i) => ({
      id: cardIds.own[i],
      // Cartão de uma lista que não veio no arquivo não se perde: vai para a primeira
      listId: listIds.of(c.listId) || kept[0]?.id,
      order: Number.isFinite(c.order) ? c.order : i,
      parentId: cardIds.of(c.parentId),
      groupCollapsed: !!c.groupCollapsed,
      title: text(c.title) || "Sem título",
      description: text(c.description),
      ...(this.isHexColor(c.color) ? { color: c.color } : {}),
      coverColor: color(c.coverColor) || (palette.some(p => p.id === c.coverColor) ? c.coverColor : ""),
      coverImage: typeof c.coverImage === "string" && /^data:image\/[\w.+-]+(;[\w=-]+)*,[^"'()\\\s<>]+$/.test(c.coverImage) ? c.coverImage : "",
      labelIds: [...new Set((Array.isArray(c.labelIds) ? c.labelIds : []).map(labelIds.of).filter(Boolean))],
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(c.dueDate) ? c.dueDate : "",
      priority: Object.hasOwn(this.PRIORITY_DEFS, c.priority) ? c.priority : "none",
      paperRef: ["section", "vault", "glossary"].includes(c.paperRef?.kind) && safeId(c.paperRef.id) ? { kind: c.paperRef.kind, id: c.paperRef.id } : null,
      checklist: list(c.checklist).map(item => ({ id: safeId(item.id) ? item.id : this.genId("chk"), text: text(item.text), done: !!item.done })),
      ...(c.checklistHidden ? { checklistHidden: true } : {}),
      createdAt: text(c.createdAt), // sem data, fica sem: a de hoje seria inventada
      updatedAt: text(c.updatedAt) || new Date().toISOString()
    }));

    const groups = rawGroups.map((g, i) => ({ id: groupIds.own[i], name: text(g.name), color: this.isHexColor(g.color) ? g.color : ColorPicker.COLORS[0].hex, ...(listIds.of(g.parentId) ? { parentId: listIds.of(g.parentId) } : {}) }));
    const archived = rawArchive.map((a, i) => {
      const own = lists[active + i];
      return { archivedAt: a.archivedAt, index: a.index, list: own, cards: cards.filter(c => c.listId === own.id), group: groups.find(g => g.id === own.groupId) || null };
    });

    // Regra de uma lista que não veio no arquivo não tem a quem se ligar
    const labelsOf = (value) => (Array.isArray(value) ? value.map(labelIds.of).filter(Boolean) : value);
    const automations = this.cleanAutomations(board.automations)
      .filter(r => listIds.of(r.from) && listIds.of(r.to))
      .map(r => ({ ...r, id: safeId(r.id) ? r.id : this.genId("aut"), from: listIds.of(r.from), to: listIds.of(r.to), actions: { ...r.actions, removeLabels: labelsOf(r.actions.removeLabels), addLabels: labelsOf(r.actions.addLabels) } }));

    return this.normalizeRecord({
      updated_at: new Date().toISOString(),
      automations,
      ...(palette.length ? { coverPalette: palette } : {}),
      labels: rawLabels.map((l, i) => ({ id: labelIds.own[i], name: text(l.name) || "Etiqueta", color: color(l.color) || "indigo" })),
      lists: kept,
      listGroups: groups,
      cards: cards.filter(c => kept.some(l => l.id === c.listId)),
      archived
    }, this.getKanbanId());
  },

  /* -------------------- IMPORTAR -------------------- */
  isBlankBoard() {
    return !isKanbanUsed(this.kanban);
  },

  chooseBoardFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      const boardId = this.getKanbanId();
      try {
        const data = this.readBoardFiles(await file.text(), file.name.replace(/\.json$/i, ""));
        if (!this.kanban || boardId !== this.getKanbanId()) return; // trocou de quadro ou de projeto enquanto lia
        if (data.files.length > 1) await this.importToFileManager(data);
        else if (this.isBlankBoard()) this.applyImportedBoard(data.files[0].board, "replace");
        else this.askImportMode(data, file.name);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
    input.click();
  },

  applyImportedBoard(board, mode) {
    if (mode === "replace") {
      this.kanban = { ...board, kanban_id: this.kanban.kanban_id };
      this.forgetDeletions();
    } else this.addImportedBoard(board);
    this.addingCardListId = this.editingListTitleId = this._newCardDraft = null;
    this.selectedListIds = new Set();
    this.selectedCardIds = new Set();
    this.listFilters = {};
    this.scheduleSave();
    this.renderWorkspace();
    const count = board.cards.length;
    showToast(`Quadro importado: ${board.lists.length} ${board.lists.length === 1 ? "lista" : "listas"} e ${count} ${count === 1 ? "cartão" : "cartões"}.`, "success");
  },

  // Põe as listas importadas depois das que já existem, com ids novos. Etiquetas iguais são aproveitadas
  addImportedBoard(board) {
    const mine = this.kanban;
    const fresh = (items, prefix) => new Map(items.map(x => [x.id, this.genId(prefix)]));
    const stored = board.archived;
    const listIds = fresh([...board.lists, ...stored.map(a => a.list)], "lst"), cardIds = fresh([...board.cards, ...stored.flatMap(a => a.cards)], "card");
    const groupIds = fresh([...board.listGroups, ...stored.map(a => a.group).filter(Boolean)], "grp");
    const labelIds = new Map(board.labels.map(l => {
      const same = mine.labels.find(x => x.name.trim().toLowerCase() === l.name.trim().toLowerCase() && x.color === l.color);
      if (same) return [l.id, same.id];
      const id = this.genId("lbl");
      mine.labels.push({ ...l, id });
      return [l.id, id];
    }));
    // A mesma cor de capa pode ter outro tom aqui: nesse caso, o cartão guarda o tom com que veio
    const coverOf = (card) => {
      const theirs = board.coverPalette.find(c => c.id === card.coverColor);
      const ours = mine.coverPalette.find(c => c.id === card.coverColor);
      return theirs && theirs.hex !== ours?.hex ? theirs.hex : card.coverColor;
    };
    const groupOf = (g) => ({ ...g, id: groupIds.get(g.id), ...(g.parentId ? { parentId: listIds.get(g.parentId) } : {}) });
    const listOf = (l) => ({ ...l, id: listIds.get(l.id), ...(l.groupId ? { groupId: groupIds.get(l.groupId) } : {}) });
    const cardOf = (c) => ({
      ...c,
      id: cardIds.get(c.id),
      listId: listIds.get(c.listId),
      parentId: c.parentId ? cardIds.get(c.parentId) : null,
      labelIds: c.labelIds.map(id => labelIds.get(id)),
      coverColor: coverOf(c)
    });
    const shift = mine.lists.length;
    mine.listGroups.push(...board.listGroups.map(groupOf));
    mine.lists.push(...board.lists.map(listOf));
    mine.cards.push(...board.cards.map(cardOf));
    mine.archived.push(...stored.map(a => ({ ...a, index: a.index + shift, list: listOf(a.list), cards: a.cards.map(cardOf), group: a.group && groupOf(a.group) })));
    mine.automations.push(...board.automations.filter(r => listIds.has(r.from) && listIds.has(r.to)).map(r => {
      const actions = { ...r.actions };
      if (Array.isArray(actions.removeLabels)) actions.removeLabels = actions.removeLabels.map(id => labelIds.get(id)).filter(Boolean);
      if (actions.addLabels) actions.addLabels = actions.addLabels.map(id => labelIds.get(id)).filter(Boolean);
      return { ...r, id: this.genId("aut"), from: listIds.get(r.from), to: listIds.get(r.to), actions };
    }));
    this.tidyListGroups();
  },

  // Vários quadros vão todos para o gerenciador. O que está aberto só dá lugar a um deles se estiver vazio
  async importToFileManager(data) {
    const blank = this.isBlankBoard();
    const { ids, currentId } = await this.addKanbanFiles(data);
    if (blank || ids.length === 1) await this.openKanbanFile(currentId);
    await KanbanFiles.reveal(currentId);
    showToast(ids.length === 1 ? "Quadro importado para o gerenciador de arquivos." : `${ids.length} quadros importados para o gerenciador de arquivos.`, "success");
  },

  askImportMode(data, fileName) {
    const { board } = data.files[0];
    document.getElementById("kanban-import-dialog")?.remove();
    const target = this.kanban.kanban_id;
    const dialog = document.createElement("div");
    dialog.id = "kanban-import-dialog";
    dialog.className = "fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm";
    const quiet = "px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
    dialog.innerHTML = `
      <div role="dialog" aria-modal="true" aria-labelledby="kanban-import-title"
        class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
        <h3 id="kanban-import-title" class="text-base font-bold text-slate-900 dark:text-white">Importar quadro</h3>
        <p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed" style="overflow-wrap:anywhere">"${escapeHtml(fileName)}" tem ${board.lists.length} lista(s) e ${board.cards.length} cartão(ões). Um novo arquivo não mexe no quadro aberto. Substituir apaga o conteúdo dele e não pode ser desfeito.</p>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" data-mode="" class="${quiet}">Cancelar</button>
          <button type="button" data-mode="replace" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition">Substituir</button>
          <button type="button" data-mode="add" class="${quiet}">Juntar ao atual</button>
          <button type="button" data-mode="new" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Novo arquivo</button>
        </div>
      </div>`;
    const close = () => {
      dialog.remove();
      document.removeEventListener("keydown", onKey, true);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    dialog.addEventListener("click", (e) => {
      const mode = e.target === dialog ? "" : e.target.closest("[data-mode]")?.dataset.mode;
      if (mode === undefined) return;
      close();
      if (!mode || this.kanban?.kanban_id !== target) return;
      if (mode === "new") this.importToFileManager(data);
      else this.applyImportedBoard(board, mode);
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(dialog);
    dialog.querySelector('[data-mode="new"]').focus();
  }
});
