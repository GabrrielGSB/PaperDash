/**
 * Gravar a Lousa. A pequena é gravada inteira; a grande, em grupos, e só os que têm algo que mudou (js/base/dados.js).
 * A gravação espera o gesto terminar e a conferência do diário (board-history.js) acabar, que acontece aos poucos.
 */
Object.assign(BoardEditor, {
  SAVE_DELAY: 300,
  _unsaved: new Set(), // "tipo:id" do que mudou desde a última gravação
  _saving: Promise.resolve(),

  // Chamado pelo diário a cada mudança. Dentro de um subfluxo, quem mudou para a Lousa foi o bloco do grupo
  noteUnsaved(key) {
    if (this._customShapeDraft) return;
    const root = this._groupStack?.[0];
    const mine = root ? `node:${root.groupNodeId}` : key;
    this._unsaved.add(mine);
    this._outbox?.add(mine);
  },

  // Antes de trocar as listas da Lousa (entrar em um subfluxo, sair dele): fecha a conta do nível atual
  leaveLevel() {
    if (this._journal) this.settleJournal();
  },

  // noted: quem mudou já avisou cada elemento (motor/board-history.js); sem isso, a Lousa inteira será conferida
  scheduleSave(noted = false) {
    if (!this.board) return;
    window.BoardAnimCore?.forget();
    if (!noted) this.noteAnything();
    if (this._customShapeDraft) return;
    this.board.updated_at = new Date().toISOString();
    const board = BoardIndex.live(this.board.board_id); // inteira, mesmo com um subfluxo aberto
    APP.boardMemory[board.board_id] = board;
    if (!DB.available) return;
    this._pendingBoard = board;
    this.waitToSave(this.SAVE_DELAY);
  },

  // Só a posição da tela mudou
  scheduleViewSave() { this.scheduleSave(true); },

  waitToSave(ms) {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      // No meio de um gesto, gravar daria um tranco: espera, mas não para sempre
      if (this._bulk) return this.waitToSave(250);
      if (this.interaction && (this._saveHeld = (this._saveHeld || 0) + 1) < 20) return this.waitToSave(250);
      this._saveHeld = 0;
      if (this._journal?.sweep && !this.sweepSome(6)) return this.waitToSave(16);
      this.flushBoardSave();
    }, ms);
  },

  // Grava já o que estava esperando. Uma gravação começa quando a anterior termina. urgent: a página está fechando
  flushBoardSave({ urgent = false } = {}) {
    clearTimeout(this.saveTimer);
    if (this._bulk) return this._bulk.done.catch(() => {}).then(() => this.flushBoardSave({ urgent })); // no meio dela, a Lousa está pela metade
    if (this._pendingBoard && this._journal && this.board?.board_id === this._pendingBoard.board_id) this.settleJournal();
    // Montada agora: um subfluxo pode ter sido aberto depois da mudança que pediu a gravação. A cópia segura as listas dela
    // enquanto a gravação anterior termina
    const pending = this._pendingBoard, board = pending && { ...(BoardIndex.live(pending.board_id) || pending) }, keys = this._unsaved;
    this._pendingBoard = null;
    if (!board || !DB.available) return this._saving;
    this._unsaved = new Set();
    return (this._saving = this._saving.then(() => this.writeBoard(board, keys, { urgent })));
  },

  async writeBoard(board, keys, how) {
    const id = board.board_id, total = board.nodes.length + board.arrows.length + board.strokes.length + (board.cadShapes?.length || 0);
    try {
      // Já está em grupos e continua grande: só o que mudou. Encolheu bastante, volta a ser um registro só
      if (DB.boardLayouts.has(id) && total >= DB.BOARD_SPLIT / 2) {
        const LIST = { node: "nodes", arrow: "arrows", stroke: "strokes", cad: "cadShapes" }, changed = {};
        for (const key of keys) {
          const at = key.indexOf(":"), list = LIST[key.slice(0, at)];
          (changed[list] ||= new Set()).add(key.slice(at + 1));
        }
        await DB.saveBoardChanges(board, changed, this.finderIn(board), how);
      } else await DB.saveBoard(board, how);
      this._saveFailed = false;
    } catch (e) {
      console.warn("Erro ao salvar lousa:", e);
      DB.boardLayouts.delete(id); // o que ficou no banco é a versão anterior: a próxima gravação é a inteira
      for (const key of keys) this._unsaved.add(key);
      this._pendingBoard ||= board;
      if (!this._saveFailed) showToast(e?.name === "QuotaExceededError" ? "Não há espaço neste aparelho para gravar a Lousa. Libere espaço em Armazenamento." : "Não foi possível gravar a Lousa agora. Nova tentativa na próxima mudança.", "error");
      this._saveFailed = true;
    }
  },

  // Acha os elementos de uma lousa que pode não ser a que está na tela
  finderIn(board) {
    const KIND = { nodes: "node", arrows: "arrow", strokes: "stroke", cadShapes: "cad" }, maps = {};
    return (list, id) => {
      if (this.board && board[list] === this.board[list]) return this.entryOf(KIND[list], id)?.item || null;
      maps[list] ||= new Map((board[list] || []).map(item => [item.id, item]));
      return maps[list].get(id) || null;
    };
  }
});

// O app vai para segundo plano ou está fechando: grava já. No celular, pode não haver outra chance
if (typeof document !== "undefined") {
  // O texto ainda aberto entra junto. O campo continua aberto: trocar de aba do navegador não encerra a escrita
  const saveNow = () => {
    if (BoardEditor.editingNodeId) BoardEditor.storeNodeEdit?.(BoardEditor.editingNodeId);
    BoardEditor.flushBoardSave({ urgent: true });
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });
  window.addEventListener("pagehide", saveNow);
}
