/**
 * O índice da Lousa: acha um elemento pelo id, as setas presas em cada um e quem está em uma região, sem percorrer tudo.
 * Cada elemento tem uma ficha: { kind, item, x0, y0, x1, y1 (a caixa), ... }. As fichas ficam em uma grade de quadrados de
 * CELL px da Lousa; procurar uma região olha só os quadrados dela.
 *
 * Quem muda a Lousa não precisa avisar: `refreshIndex()`, chamado a cada desenho, compara as fichas com os elementos. Os gestos,
 * que não podem percorrer tudo a cada passo, avisam com `touchItem(kind, item)`.
 */
Object.assign(BoardEditor, {
  CELL: 1024,
  CELL_SPAN_MAX: 48, // quem ocupa mais quadrados do que isto fica à parte, em `wide`
  _ix: null,

  freshIndex() {
    return { lists: {}, cells: new Map(), wide: new Set(), links: new Map(), pass: 0, query: 0 };
  },

  // A lista do elemento na Lousa aberta (sem criar a de desenhos, que pode não existir)
  listOf(kind, board = this.board) {
    return (kind === "node" ? board?.nodes : kind === "arrow" ? board?.arrows : kind === "stroke" ? board?.strokes : kind === "cad" ? board?.cadShapes : null) || [];
  },

  findItem(kind, id) {
    if (!this.board || !id) return null;
    const list = this.listOf(kind);
    // Lista pequena, ou a de um grupo sendo desenhado em miniatura (trocada por um momento): procurar direto é mais barato
    if (list.length < 40 || this._renderingGroupDepth) return list.find(i => i.id === id) || null;
    return this.listIndex(kind).map.get(id)?.item || null;
  },
  nodeById(id) { return this.findItem("node", id); },
  arrowById(id) { return this.findItem("arrow", id); },

  // A ficha de um elemento da Lousa
  entryOf(kind, id) { return this.listIndex(kind).map.get(id) || null; },

  /* ---------- manter em dia ---------- */

  // As fichas de um tipo. Se a lista cresceu, só as novas entram; se foi trocada ou encolheu, é conferida
  listIndex(kind) {
    const ix = this._ix ||= this.freshIndex(), list = this.listOf(kind), had = ix.lists[kind];
    if (had && had.list === list && had.entries.length === list.length) return had;
    if (had && had.list === list && had.entries.length < list.length && had.entries.at(-1)?.item === list[had.entries.length - 1]) {
      for (let i = had.entries.length; i < list.length; i++) this.addEntry(had, kind, list[i]);
      return had;
    }
    return this.refreshList(kind);
  },

  addEntry(index, kind, item) {
    if (!item.id || index.map.has(item.id)) item.id = this.genId(kind); // sem id ou com id repetido: um dos dois sumiria da tela
    // a, b, c, d, e: como o elemento estava na última conferência (o que guardam depende do tipo; ver checkEntry)
    const entry = { kind, item, id: item.id, x0: NaN, y0: 0, x1: 0, y1: 0, a: NaN, b: 0, c: null, d: 0, e: 0, from: null, to: null, col0: 0, row0: 0, col1: -1, row1: -1, wide: false, seen: 0, pass: 0, born: !!this._journal, old: null };
    index.entries.push(entry);
    index.map.set(item.id, entry);
    this.checkEntry(entry);
    if (this._order && !(this._order.list.length && !(item.z >= this._order.top))) { this._order.list.push(entry); this._order.top = item.z; } // a ordem de pintura da visão de longe
    else this._order = null;
    return entry;
  },

  // Confere uma lista inteira. Devolve as fichas dela
  refreshList(kind) {
    const ix = this._ix ||= this.freshIndex(), list = this.listOf(kind), had = ix.lists[kind], pass = ++ix.pass;
    if (had && had.list === list && had.entries.length === list.length) {
      let same = true;
      const { entries } = had;
      for (let i = 0; i < list.length; i++) {
        const entry = entries[i];
        if (entry.item !== list[i] || entry.id !== list[i].id) { same = false; break; }
        this.checkEntry(entry);
      }
      if (same) return had;
    }
    // Mudou quem está na lista, ou a ordem: aproveita as fichas de quem continua
    const next = ix.lists[kind] = { list, entries: [], map: new Map() };
    for (const item of list) {
      const old = item.id && had?.map.get(item.id);
      if (!old || old.item !== item || old.pass === pass) { this.addEntry(next, kind, item).pass = pass; continue; }
      old.pass = pass;
      next.entries.push(old);
      next.map.set(item.id, old);
      this.checkEntry(old);
    }
    if (had) for (const entry of had.entries) if (entry.pass !== pass) this.dropEntry(entry);
    return next;
  },

  // Tudo pode ter mudado
  refreshIndex() {
    for (const kind of ["node", "arrow", "stroke", "cad"]) this.refreshList(kind);
  },

  // Este elemento mudou, é novo ou foi trocado por outro com o mesmo id
  touchItem(kind, item) {
    const index = this.listIndex(kind), entry = index.map.get(item.id);
    this.noteChange(kind, item.id);
    if (!entry) return null;
    if (entry.item !== item) { entry.item = item; entry.a = NaN; entry.c = null; }
    this.checkEntry(entry);
    return entry;
  },

  // Põe o conteúdo de `next` no elemento, sem trocar o objeto: outras partes da Lousa guardam a referência dele
  rewriteItem(kind, id, next) {
    const item = this.findItem(kind, id);
    if (!item) return null;
    if (item !== next) {
      for (const key of Object.keys(item)) delete item[key]; // todas, para a ordem delas ficar a de `next`
      Object.assign(item, next);
    }
    this.touchItem(kind, item);
    return item;
  },

  // Tira elementos da Lousa sem refazer as fichas dos que ficam. ids: Set
  removeItems(kind, ids) {
    if (!ids.size) return;
    const index = this.listIndex(kind), list = this.listOf(kind).filter(i => !ids.has(i.id));
    for (const id of ids) {
      const entry = index.map.get(id);
      if (!entry) continue;
      const texts = this._journal?.texts[kind];
      if (texts && !texts.has(id) && !entry.born) texts.set(id, JSON.stringify(entry.item)); // o Desfazer precisa dele
      if (this._far?.wanted) (this._farGone ||= []).push(entry.old || [entry.x0, entry.y0, entry.x1, entry.y1]);
      this.dropEntry(entry);
      index.map.delete(id);
      this.noteChange(kind, id);
    }
    index.entries = index.entries.filter(e => !ids.has(e.item.id));
    index.list = list;
    this.board[kind === "cad" ? "cadShapes" : `${kind}s`] = list;
  },

  // O elemento mudou desde a última vez? Se sim, a ficha vai para o lugar novo
  checkEntry(entry) {
    const { kind, item } = entry;
    if (kind === "node") {
      const angle = item.angle || 0;
      if (entry.a === item.x && entry.b === item.y && entry.c === item.w && entry.d === item.h && entry.e === angle) return false;
      entry.a = item.x;
      entry.b = item.y;
      entry.c = item.w;
      entry.d = item.h;
      entry.e = angle;
    } else if (kind === "stroke") {
      const pts = item.points, first = pts?.[0];
      if (entry.c === pts && entry.a === (pts?.length || 0) && entry.b === (first ? first[0] + first[1] * 1.7 : 0)) return false;
      entry.c = pts;
      entry.a = pts?.length || 0;
      entry.b = first ? first[0] + first[1] * 1.7 : 0;
    } else if (kind === "arrow") {
      this.linkArrow(entry);
      const shape = this.arrowShapeSum(item);
      if (entry.a === shape && entry.c === item.style) return false;
      entry.a = shape;
      entry.c = item.style;
    } else {
      const shape = this.numbersSum(item);
      if (entry.a === shape) return false;
      entry.a = shape;
    }
    this.placeEntry(entry);
    return true;
  },

  // Um número que muda quando o caminho da seta muda
  arrowShapeSum(a) {
    let sum = a.x1 * 1.13 + a.y1 * 3.37 + a.x2 * 7.71 + a.y2 * 13.9 + (a.width || 0) * 0.31 + (a.curveDx || 0) * 17.3 + (a.curveDy || 0) * 19.1 + (a.elbowPos ?? 0.5) * 23.7 + (a.elbowAxis === "v" ? 29.3 : 0);
    if (typeof a.tailText === "string") sum += 31.7 + a.tailText.length * 37.1;
    for (const list of [a.waypoints, a.curvePoints]) if (list) for (let i = 0; i < list.length; i++) sum += list[i].x * (41.3 + i) + list[i].y * (43.7 + i);
    return sum;
  },

  // O mesmo para um desenho técnico, que tem muitos formatos
  numbersSum(value, seed = 1) {
    if (typeof value === "number") return value * seed;
    if (typeof value === "boolean") return value ? seed : 0;
    if (typeof value === "string") return value.length * seed * 0.7;
    if (!value || typeof value !== "object") return 0;
    let sum = 0, k = seed * 1.31 + 0.17;
    for (const key in value) { sum += this.numbersSum(value[key], k); k += 0.73; }
    return sum;
  },

  linkArrow(entry) {
    const { startBind: s, endBind: e } = entry.item, from = s ? s.nodeId || (s.arrowId && `>${s.arrowId}`) || null : null, to = e ? e.nodeId || (e.arrowId && `>${e.arrowId}`) || null : null;
    if (entry.from === from && entry.to === to) return;
    this.unlinkArrow(entry);
    entry.from = from;
    entry.to = to;
    for (const key of [from, to]) {
      if (!key) continue;
      const set = this._ix.links.get(key);
      if (set) set.add(entry);
      else this._ix.links.set(key, new Set([entry]));
    }
  },
  unlinkArrow(entry) {
    for (const key of [entry.from, entry.to]) {
      const set = key && this._ix.links.get(key);
      if (set && set.delete(entry) && !set.size) this._ix.links.delete(key);
    }
    entry.from = entry.to = null;
  },

  // As setas presas em um bloco
  arrowsOf(nodeId) {
    this.listIndex("arrow");
    const set = this._ix.links.get(nodeId);
    return set ? Array.from(set, e => e.item) : [];
  },
  // As setas com uma ponta no corpo desta seta
  arrowsOnArrow(arrowId) { return this.arrowsOf(`>${arrowId}`); },

  /* ---------- lugar na grade ---------- */

  placeEntry(entry) {
    if (!entry.old && entry.x0 === entry.x0 && this._far?.wanted) entry.old = [entry.x0, entry.y0, entry.x1, entry.y1]; // onde está na pintura de longe
    this.liftEntry(entry);
    let box = this.getElementBox(entry.kind, entry.item);
    if (!box || !(box.maxX >= box.minX) || !(box.maxY >= box.minY)) {
      if (entry.kind !== "node") { entry.x0 = NaN; return; } // mancha de giz, traço sem pontos: não têm lugar
      const { x, y, w, h } = entry.item;
      box = { minX: x || 0, minY: y || 0, maxX: (x || 0) + (w || 200), maxY: (y || 0) + (h || 120) }; // bloco com medida faltando
    }
    entry.x0 = box.minX;
    entry.y0 = box.minY;
    entry.x1 = box.maxX;
    entry.y1 = box.maxY;
    const C = this.CELL, { cells, wide } = this._ix;
    const c0 = Math.floor(box.minX / C), r0 = Math.floor(box.minY / C), c1 = Math.floor(box.maxX / C), r1 = Math.floor(box.maxY / C);
    if (!((c1 - c0 + 1) * (r1 - r0 + 1) <= this.CELL_SPAN_MAX)) { entry.wide = true; wide.add(entry); return; }
    Object.assign(entry, { col0: c0, row0: r0, col1: c1, row1: r1 });
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
      const key = c * 67108864 + r, cell = cells.get(key);
      if (cell) cell.add(entry);
      else cells.set(key, new Set([entry]));
    }
  },
  liftEntry(entry) {
    const { cells, wide } = this._ix;
    if (entry.wide) { wide.delete(entry); entry.wide = false; return; }
    for (let c = entry.col0; c <= entry.col1; c++) for (let r = entry.row0; r <= entry.row1; r++) {
      const key = c * 67108864 + r, cell = cells.get(key);
      if (cell && cell.delete(entry) && !cell.size) cells.delete(key);
    }
    entry.col1 = -1;
    entry.col0 = 0;
  },
  dropEntry(entry) {
    this.liftEntry(entry);
    if (entry.kind === "arrow") this.unlinkArrow(entry);
    entry.x0 = NaN;
  },

  /* ---------- procurar ---------- */

  // Fichas cuja caixa toca a região. Com `limit`, para e devolve null assim que passar dele. `only`: só um tipo
  entriesIn(minX, minY, maxX, maxY, { limit = Infinity, only = null } = {}) {
    const ix = this._ix ||= this.freshIndex(), out = [], query = ++ix.query, C = this.CELL;
    const take = (entry) => {
      if (entry.seen === query) return true;
      entry.seen = query;
      if (only && entry.kind !== only) return true;
      if (entry.x0 <= maxX && entry.x1 >= minX && entry.y0 <= maxY && entry.y1 >= minY) out.push(entry);
      return out.length <= limit;
    };
    for (const entry of ix.wide) if (!take(entry)) return null;
    const c0 = Math.floor(minX / C), c1 = Math.floor(maxX / C), r0 = Math.floor(minY / C), r1 = Math.floor(maxY / C);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) <= ix.cells.size) {
      for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
        const cell = ix.cells.get(c * 67108864 + r);
        if (cell) for (const entry of cell) if (!take(entry)) return null;
      }
    } else for (const cell of ix.cells.values()) for (const entry of cell) if (!take(entry)) return null;
    return out;
  },

  // Os elementos de um tipo com a caixa a até `tol` do ponto
  itemsNear(kind, x, y, tol = 0) {
    this.listIndex(kind);
    return this.entriesIn(x - tol, y - tol, x + tol, y + tol, { only: kind }).map(e => e.item);
  }
});
