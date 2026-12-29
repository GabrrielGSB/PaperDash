/**
 * Desfazer e refazer guardando só o que mudou, e o registro do que falta gravar e enviar para a sala.
 *
 * O diário (`_journal`) tem uma cópia em texto de cada elemento, como ele estava na última conferência. Conferir é comparar o
 * elemento com a cópia: se mudou, a diferença vai para o passo do Desfazer que estiver aberto, para a gravação e para a sala.
 *
 * - `pushHistory()` antes de mudar: não se sabe o que vai mudar, então tudo será conferido (aos poucos, nas lousas grandes).
 * - `pushHistory([[tipo, elemento], ...])`: só estes vão mudar (lista vazia: só vão entrar elementos novos). O resto não é
 *   olhado. Quem usa esta forma avisa cada mudança com `touchItem()` ou `noteChange()`, e grava com `scheduleSave(true)`.
 *
 * Um passo é { changes: [{ kind, id, before, after, prev }], extra }: os textos de antes e de depois (null: não existia) e o id
 * de quem vinha antes dele na lista.
 */
Object.assign(BoardEditor, {
  HISTORY_MAX: 40,
  HISTORY_CHARS: (navigator.deviceMemory || 8) <= 4 ? 12e6 : 60e6, // letras guardadas em todos os passos
  SETTLE_NOW: 3000, // até este tamanho, a Lousa é conferida de uma vez
  _journal: null,

  // Começa de novo: outra lousa, outro nível de um subfluxo, uma forma própria sendo criada
  resetHistory() {
    this.history = [];
    this.redoStack = [];
    this._journal = null;
  },

  journal() {
    if (this._journal) return this._journal;
    // Daqui em diante, ficha nova é elemento novo. As que já existem não são, mesmo as criadas enquanto o diário anterior valia
    for (const kind of ["node", "arrow", "stroke", "cad"]) for (const entry of this.listIndex(kind).entries) entry.born = false;
    const texts = { node: new Map(), arrow: new Map(), stroke: new Map(), cad: new Map() };
    this._journal = { texts, dirty: { node: new Set(), arrow: new Set(), stroke: new Set(), cad: new Set() }, extra: this.extraText(), sweep: null };
    // A primeira conferência só copia: ninguém mudou nada ainda
    this.startSweep(null, true);
    return this._journal;
  },

  // O que não é elemento: camadas, animações e variáveis do desenho técnico
  extraText() {
    const { layers, animations, cadVariables } = this.board;
    return JSON.stringify({ layers: layers || [], animations: animations || [], cadVariables: cadVariables || null });
  },

  /* ---------- avisos ---------- */

  // Este elemento mudou, entrou ou saiu
  noteChange(kind, id) { this._journal?.dirty[kind].add(id); },

  // Algo mudou e não se sabe o quê
  noteAnything() {
    const j = this._journal;
    if (!j) return;
    // Uma conferência no meio do caminho recomeça: o que ela já viu pode ter mudado
    this.startSweep(j.sweep && !j.sweep.first ? j.sweep.step : this.openStep(), !!j.sweep?.first && !j.sweep.done);
  },

  openStep() { return this.history[this.history.length - 1] || null; },

  /* ---------- conferir ---------- */

  // first: a cópia inicial, em que diferença não é mudança
  startSweep(step, first = false) {
    const j = this._journal, had = j.sweep;
    if (had?.first && !had.done) { had.again = true; had.nextStep = step; this.queueSweep(); return; }
    j.sweep = { step, first, kinds: ["node", "arrow", "stroke", "cad"], list: null, at: 0, done: false, again: false };
    this.queueSweep();
  },

  queueSweep() {
    const j = this._journal;
    if (this._sweepTimer || !j?.sweep) return;
    const idle = window.requestIdleCallback || (fn => setTimeout(() => fn({ timeRemaining: () => 6 }), 30));
    this._sweepTimer = idle((deadline) => {
      this._sweepTimer = 0;
      if (this._journal !== j || !j.sweep || !this.board) return;
      if (this.interaction && this.interaction.mode !== "pan") return void setTimeout(() => this.queueSweep(), 120); // no meio de um gesto, espera
      this.sweepSome(Math.max(4, Math.min(12, deadline.timeRemaining())));
      if (j.sweep) this.queueSweep();
    }, { timeout: 600 });
  },

  // Confere por `ms`. Devolve true se terminou
  sweepSome(ms) {
    const j = this.journal(), end = performance.now() + ms;
    while (j.sweep) {
      const s = j.sweep;
      if (!s.list) {
        const kind = s.kinds.shift();
        if (!kind) {
          j.sweep = null;
          s.done = true;
          this.checkExtra(s.first ? null : s.step, s.first);
          if (s.again) this.startSweep(s.nextStep);
          continue;
        }
        s.kind = kind;
        s.list = this.listOf(kind).slice();
        s.at = 0;
        if (!s.first) this.checkMissing(kind, s.step);
      }
      const { kind, list } = s, texts = j.texts[kind];
      for (; s.at < list.length; s.at++) {
        if (!(s.at & 63) && performance.now() > end) return false;
        const item = list[s.at];
        if (!item.id) continue;
        if (s.first) { if (!texts.has(item.id) && !this.entryOf(kind, item.id)?.born) texts.set(item.id, JSON.stringify(item)); }
        else if (!j.dirty[kind].has(item.id)) this.compareItem(kind, item.id, item, s.step, s.at ? list[s.at - 1].id : null); // os avisados são de outro passo: settleDirty()
      }
      s.list = null;
    }
    return true;
  },

  // Quem estava na cópia e saiu da lista
  checkMissing(kind, step) {
    const { texts } = this._journal, base = texts[kind], { map } = this.listIndex(kind), gone = [];
    let prev = null;
    for (const [id, text] of base) {
      if (!map.has(id)) gone.push([id, text, prev]);
      prev = id;
    }
    for (const [id, text, before] of gone) {
      base.delete(id);
      this.recordChange(step, { kind, id, before: text, after: null, prev: before });
    }
  },

  compareItem(kind, id, item, step, prev) {
    const j = this._journal, base = j.texts[kind], before = base.get(id) ?? null, after = item ? JSON.stringify(item) : null;
    j.dirty[kind].delete(id);
    if (before === after) return;
    if (after === null) base.delete(id);
    else base.set(id, after);
    this.recordChange(step, { kind, id, before, after, prev });
  },

  // Confere já os que foram avisados
  settleDirty(step = this.openStep()) { for (const _ of this.settleSteps(0, 1, step)); },

  // O mesmo em passos, para as operações com milhares de elementos (board-bulk.js). from, to: a parte da barra que é daqui
  *settleSteps(from = 0, to = 1, step = this.openStep()) {
    const j = this.journal(), total = ["node", "arrow", "stroke", "cad"].reduce((sum, kind) => sum + j.dirty[kind].size, 0) || 1;
    let done = 0;
    const pause = () => !(++done & 255), part = () => from + (to - from) * Math.min(1, done / total / 2);
    for (const kind of ["node", "arrow", "stroke", "cad"]) {
      const dirty = j.dirty[kind];
      if (!dirty.size) continue;
      const { map } = this.listIndex(kind), out = new Set(), fresh = new Set();
      for (const id of dirty) {
        const entry = map.get(id);
        if (!entry) { if (j.texts[kind].has(id)) out.add(id); }
        else if (j.sweep?.first && !j.texts[kind].has(id) && !entry.born) j.texts[kind].set(id, JSON.stringify(entry.item)); // ainda não copiado, e sem aviso de antes
        else if (!j.texts[kind].has(id)) fresh.add(id);
        else this.compareItem(kind, id, entry.item, step, null);
        if (pause()) yield part();
      }
      if (out.size) {
        let prev = null;
        const lost = [];
        for (const id of j.texts[kind].keys()) { if (out.has(id)) lost.push([id, prev]); prev = id; }
        for (const [id, before] of lost) { this.compareItem(kind, id, null, step, before); if (pause()) yield part(); }
      }
      if (fresh.size) {
        // Quem entra quase sempre está no fim da lista: procura de trás para a frente
        const list = this.listOf(kind), found = [];
        for (let i = list.length - 1; i >= 0 && found.length < fresh.size; i--) if (fresh.has(list[i].id)) found.push(i);
        for (const i of found.reverse()) { this.compareItem(kind, list[i].id, list[i], step, i ? list[i - 1].id : null); if (pause()) yield part(); }
      }
      dirty.clear();
    }
  },

  checkExtra(step, first = false) {
    const j = this._journal, now = this.extraText();
    if (now === j.extra) return;
    const before = j.extra;
    j.extra = now;
    if (first || !step) return;
    step.extra = { before: step.extra ? step.extra.before : before, after: now };
    this.redoStack = [];
  },

  recordChange(step, change) {
    const key = `${change.kind}:${change.id}`;
    this.noteUnsaved(key);
    if (this._replaying) return;
    this.redoStack = []; // mudou depois do desfazer: o refazer não vale mais
    if (!step) return;
    // Já mudou neste passo: vale o antes do primeiro e o depois do último
    const had = (step.byKey ||= new Map()).get(key);
    if (had) { had.after = change.after; return; }
    step.byKey.set(key, change);
    step.changes.push(change);
    step.chars += (change.before?.length || 0) + (change.after?.length || 0);
  },

  // Deixa o diário em dia, de uma vez
  settleJournal() {
    this.journal();
    this.settleDirty();
    this.sweepSome(Infinity);
  },

  /* ---------- passos ---------- */

  pushHistory(refs = null) {
    if (!this.board) return;
    const j = this.journal();
    this.settleDirty();
    if (!refs) this.sweepSome(Infinity); // o que está para mudar precisa da cópia de antes
    else for (const [kind, item] of refs) {
      const texts = j.texts[kind];
      if (!texts.has(item.id)) { if (j.sweep?.first) texts.set(item.id, JSON.stringify(item)); }
      else if (j.sweep) this.compareItem(kind, item.id, item, j.sweep.step, null);
    }
    const top = this.openStep();
    if (!top || top.changes.length || top.extra || j.sweep) this.history.push({ changes: [], extra: null, chars: 0 });
    this.trimHistory();
    if (!refs) this.noteAnything();
    this.updateToolbarUI();
  },

  trimHistory() {
    let chars = this.history.reduce((sum, step) => sum + step.chars, 0);
    while (this.history.length > this.HISTORY_MAX || (chars > this.HISTORY_CHARS && this.history.length > 1)) chars -= this.history.shift().chars;
  },

  undo() {
    if (!this.board || !this.history.length || this._bulk) return;
    this.settleJournal();
    let step = this.history.pop();
    while (step && !step.changes.length && !step.extra) step = this.history.pop();
    if (!step) return this.updateToolbarUI();
    this.redoStack.push(step);
    return this.runSteps(step.changes.length, `Desfazendo ${this.countText(step.changes.length, "mudança", "mudanças")}`, this.replaySteps(step, "before"));
  },

  redo() {
    if (!this.board || !this.redoStack.length || this._bulk) return;
    this.settleJournal(); // se algo mudou desde o desfazer, a lista do refazer se esvazia aqui
    const step = this.redoStack.pop();
    if (!step) return;
    this.history.push(step);
    return this.runSteps(step.changes.length, `Refazendo ${this.countText(step.changes.length, "mudança", "mudanças")}`, this.replaySteps(step, "after"));
  },

  // Põe a Lousa como estava em um dos lados do passo
  *replaySteps(step, side) {
    yield "fixed";
    this._replaying = true;
    try {
      yield* this.putBackSteps(step.changes, side);
      if (step.extra) {
        const extra = JSON.parse(step.extra[side]);
        this.board.layers = extra.layers;
        if (extra.cadVariables) this.board.cadVariables = extra.cadVariables;
        this.board.animations = window.BoardAnimCore?.normalizeAnimations ? window.BoardAnimCore.normalizeAnimations(extra.animations) : extra.animations;
        this._journal.extra = this.extraText();
      }
    } finally { this._replaying = false; }
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave(true);
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    if (this._animPoseActive && this._animId && this.getAnimation?.(this._animId)) this.seekAnimation?.(this._animId, this._animTime);
    else this.clearAnimationPose?.();
    if (this._animTimelineOpen) this.renderAnimTimeline?.();
    if (this._animInspectorEl && !this._animInspectorEl.hidden) this.renderAnimInspector?.();
    this.updateToolbarUI();
  },

  *putBackSteps(changes, side) {
    const j = this._journal;
    let done = 0;
    for (const kind of ["node", "arrow", "stroke", "cad"]) {
      const mine = changes.filter(c => c.kind === kind), texts = j.texts[kind], gone = new Set(), back = new Map();
      for (const c of mine) {
        const text = c[side], here = this.entryOf(kind, c.id);
        if (text === null) { gone.add(c.id); texts.delete(c.id); }
        else if (here) { this.rewriteItem(kind, c.id, JSON.parse(text)); texts.set(c.id, text); }
        else back.set(c.id, { item: JSON.parse(text), text, prev: c.prev });
        this.noteUnsaved(`${kind}:${c.id}`);
        if (!(++done & 127)) yield done / changes.length * 0.8;
      }
      if (gone.size) this.removeItems(kind, gone);
      if (back.size) {
        this.insertBack(kind, back);
        yield* this.catchUpSteps(kind);
      }
      j.dirty[kind].clear();
    }
  },

  // Volta quem tinha saído, cada um depois de quem vinha antes dele
  insertBack(kind, back) {
    const after = new Map(), list = [], texts = new Map(), old = this._journal.texts[kind];
    for (const [id, b] of back) { const row = after.get(b.prev); if (row) row.push(id); else after.set(b.prev, [id]); }
    // Quem vem depois de `prev`, e depois de cada um que entra. Com uma pilha própria: a fila pode ter milhares
    const put = (prev) => {
      const wait = [...(after.get(prev) || [])].reverse();
      while (wait.length) {
        const id = wait.pop(), b = back.get(id);
        if (!b) continue;
        back.delete(id);
        list.push(b.item);
        texts.set(id, b.text);
        const next = after.get(id);
        if (next) for (let i = next.length - 1; i >= 0; i--) wait.push(next[i]);
      }
    };
    put(null);
    for (const item of this.listOf(kind)) {
      list.push(item);
      texts.set(item.id, old.get(item.id));
      put(item.id);
    }
    for (const [id, b] of back) { list.push(b.item); texts.set(id, b.text); } // o vizinho também saiu
    this.board[kind === "cad" ? "cadShapes" : `${kind}s`] = list;
    this._journal.texts[kind] = texts;
  },

  // As fichas de uma lista que foi trocada por outra, com quem ficou e quem voltou
  *catchUpSteps(kind) {
    const ix = this._ix, list = this.listOf(kind), had = ix.lists[kind], next = { list, entries: [], map: new Map() };
    for (let i = 0; i < list.length; i++) {
      const item = list[i], old = had?.map.get(item.id);
      if (old && old.item === item) { next.entries.push(old); next.map.set(item.id, old); }
      else this.addEntry(next, kind, item);
      if (!(i & 511)) yield 0.8 + i / list.length * 0.2;
    }
    ix.lists[kind] = next;
  },

  /* ---------- o que vem da sala ---------- */

  // O mesmo para camadas e animações: `apply` recebe a Lousa e também o antes e o depois de cada passo
  applyRemoteExtra(apply) {
    this.settleJournal();
    apply(this.board);
    const j = this._journal;
    j.extra = this.extraText();
    for (const step of [...this.history, ...this.redoStack]) {
      if (!step.extra) continue;
      for (const side of ["before", "after"]) {
        const past = JSON.parse(step.extra[side]);
        apply(past);
        step.extra[side] = JSON.stringify(past);
      }
    }
  },

  // Mudança feita por outra pessoa: { kind, id, value }. O Desfazer continua só com o que é meu
  applyRemote(ops) {
    this.settleJournal();
    const j = this._journal, gone = { node: new Set(), arrow: new Set(), stroke: new Set(), cad: new Set() };
    this._replaying = true;
    try {
      for (const { kind, id, value } of ops) {
        const key = `${kind}:${id}`;
        if (!value) { gone[kind].add(id); j.texts[kind].delete(id); }
        else {
          const text = JSON.stringify(value), copy = JSON.parse(text);
          gone[kind].delete(id);
          if (this.entryOf(kind, id)) this.rewriteItem(kind, id, copy);
          else {
            if (kind === "cad" && !Array.isArray(this.board.cadShapes)) this.board.cadShapes = [];
            this.listOf(kind).push(copy);
            this.listIndex(kind);
          }
          j.texts[kind].set(id, text);
        }
        this._unsaved.add(key);
        this._outbox?.delete(key);
        for (const step of [...this.history, ...this.redoStack]) {
          if (!step.byKey?.has(key)) continue;
          step.byKey.delete(key);
          step.changes = step.changes.filter(c => c.kind !== kind || c.id !== id);
        }
      }
      for (const kind in gone) if (gone[kind].size) this.removeItems(kind, gone[kind]);
      for (const kind in j.dirty) j.dirty[kind].clear();
    } finally { this._replaying = false; }
  }
});
