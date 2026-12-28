/* O Quadro no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o Quadro fechado. */
ProjectContent.register("quadro", {
  keys: ["kanban"],

  async collect({ kanbanId }, payload) {
    let record = (typeof KanbanBoard !== "undefined" && KanbanBoard.kanban?.kanban_id === kanbanId)
      ? KanbanBoard.kanban
      : (APP.kanbanMemory[kanbanId] || null);
    if (!record && DB.available) {
      try {
        record = await DB.getKanban(kanbanId);
      } catch (err) {
        console.warn("Aviso ao ler quadro para backup:", err);
      }
    }
    // As quatro listas vazias com que todo quadro nasce não contam
    const lists = record?.lists || [], first = ["A Fazer", "Estudando", "Revisar", "Concluído"];
    const hasContent = !!record?.cards?.length || (lists.length > 0 && (lists.length !== 4 || lists.some((l, i) => l.title !== first[i])));
    if (!hasContent) return null;
    payload.kanban = JSON.parse(JSON.stringify(record));
    return "quadro";
  },

  async restore({ kanban }, { paper, kanbanId }) {
    if (!kanban || typeof kanban !== "object") return null;
    const list = name => (Array.isArray(kanban[name]) ? kanban[name] : []);
    const record = {
      kanban_id: kanbanId,
      updated_at: kanban.updated_at || new Date().toISOString(),
      labels: list("labels"),
      lists: list("lists"),
      cards: list("cards"),
      ...(Array.isArray(kanban.coverPalette) ? { coverPalette: kanban.coverPalette } : {})
    };
    APP.kanbanMemory[kanbanId] = record;
    if (DB.available) await DB.saveKanban(record);
    return record.cards.length ? (paper ? "Quadro do documento restaurado" : "Quadro restaurado") : null;
  },

  async move({ from, to }) {
    const old = APP.kanbanMemory[from] || await DB.getKanban(from);
    if (!old?.cards?.length) return;
    APP.kanbanMemory[to] = { ...old, kanban_id: to };
    await DB.saveKanban(APP.kanbanMemory[to]);
  },

  async clear({ ref }) {
    delete APP.kanbanMemory[ref];
    if (DB.available) await DB.deleteKanban(ref);
  }
});
