/* Banco do navegador (IndexedDB, PaperDashDB): tabelas e acesso. Tabela nova: criar em open(), subindo a versão. */

const DB = {
  db: null,
  available: true,
  open() {
    return new Promise((resolve, reject) => {
      if (this.db) return resolve(this.db);
      const req = indexedDB.open("PaperDashDB", 13);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("papers")) {
          db.createObjectStore("papers", { keyPath: "paper_id" });
        }
        if (!db.objectStoreNames.contains("user_states")) {
          db.createObjectStore("user_states", { keyPath: "paper_id" });
        }
        if (!db.objectStoreNames.contains("pdfs")) {
          db.createObjectStore("pdfs", { keyPath: "slot_id" });
        }
        if (!db.objectStoreNames.contains("pdf_annotations")) {
          db.createObjectStore("pdf_annotations", { keyPath: "pdf_key" });
        }
        if (!db.objectStoreNames.contains("boards")) {
          db.createObjectStore("boards", { keyPath: "board_id" });
        }
        if (!db.objectStoreNames.contains("board_assets")) {
          db.createObjectStore("board_assets", { keyPath: "asset_id" });
        }
        if (!db.objectStoreNames.contains("kanbans")) {
          db.createObjectStore("kanbans", { keyPath: "kanban_id" });
        }
        if (!db.objectStoreNames.contains("audio_tracks")) {
          db.createObjectStore("audio_tracks", { keyPath: "track_id" });
        }
        if (!db.objectStoreNames.contains("tutorials")) {
          db.createObjectStore("tutorials", { keyPath: "path" });
        }
        if (!db.objectStoreNames.contains("circuits")) {
          const cs = db.createObjectStore("circuits", { keyPath: "circuit_id" });
          cs.createIndex("by_paper", "paper_ref", { unique: false });
          cs.createIndex("by_updated", "updated_at", { unique: false });
        }
        if (!db.objectStoreNames.contains("spice_models")) {
          const ms = db.createObjectStore("spice_models", { keyPath: "model_id" });
          ms.createIndex("by_name", "name", { unique: true });
        }
        if (!db.objectStoreNames.contains("models3d")) {
          db.createObjectStore("models3d", { keyPath: "model_id" });
        }
        // Os elementos das lousas grandes, em grupos (ver "Lousas grandes", abaixo)
        if (!db.objectStoreNames.contains("board_parts")) {
          db.createObjectStore("board_parts", { keyPath: ["board_id", "part"] });
        }
        // Os PDFs guardados: a lista e, à parte, o conteúdo de cada um
        if (!db.objectStoreNames.contains("pdf_files")) {
          db.createObjectStore("pdf_files", { keyPath: "file_id" });
        }
        if (!db.objectStoreNames.contains("pdf_files_data")) {
          db.createObjectStore("pdf_files_data", { keyPath: ["file_id", "part"] });
        }
        for (const [store, keyPath] of [["graphs", "graph_id"], ["graph_presets", "preset_id"], ["graph_style_snapshots", "style_id"]]) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath });
        }
      };
      req.onsuccess = (e) => {
        this.db = e.target.result;
        // Outra aba com uma versão mais nova do app precisa atualizar o banco: sai do caminho dela
        this.db.onversionchange = () => { this.db?.close(); this.db = null; };
        resolve(this.db);
      };
      req.onerror = (e) => reject(e.target.error);
      req.onblocked = () => window.showToast?.("Feche as outras abas do PaperDash para terminar a atualização.", "info");
    });
  },
  async _tx(storeName, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  getAllPapers() { return this._tx("papers", "readonly", s => s.getAll()); },
  getPaper(id) { return this._tx("papers", "readonly", s => s.get(id)); },
  savePaper(paper) { return this._tx("papers", "readwrite", s => s.put(paper)); },
  deletePaper(id) { return this._tx("papers", "readwrite", s => s.delete(id)); },
  getUserState(id) { return this._tx("user_states", "readonly", s => s.get(id)); },
  saveUserState(state) { return this._tx("user_states", "readwrite", s => s.put(state)); },
  deleteUserState(id) { return this._tx("user_states", "readwrite", s => s.delete(id)); },

  /* ---- PDFs ----
     A lista fica em `pdf_files` ({ file_id, fileName, size, folder_id, updatedAt }) e o conteúdo em `pdf_files_data`, para mostrar a
     lista sem ler tudo. `pdfs` guarda só qual está aberto: { slot_id: "active", file_id }. Até a 1.16.7 havia um PDF só, inteiro ali. */
  pdfFiles() { return this._tx("pdf_files", "readonly", s => s.getAll()); },
  getPdfFile(id) {
    return this._txAll(["pdf_files", "pdf_files_data"], "readonly", async (table, wait) => {
      const meta = await wait(table("pdf_files").get(id)), content = await wait(table("pdf_files_data").get([id, "all"]));
      return meta && content ? { ...meta, data: content.data } : null;
    });
  },
  savePdfFile({ data, slot_id, ...meta }) {
    return this._txAll(["pdf_files", "pdf_files_data"], "readwrite", async (table) => {
      table("pdf_files").put(meta);
      table("pdf_files_data").put({ file_id: meta.file_id, part: "all", data });
    });
  },
  savePdfMeta(meta) { return this._tx("pdf_files", "readwrite", s => s.put(meta)); },
  // As marcações são achadas pelo nome: mudam de chave junto, ou nada muda
  renamePdfFile(meta, oldKey, newKey) {
    return this._txAll(["pdf_files", "pdf_annotations"], "readwrite", async (table, wait) => {
      const marks = await wait(table("pdf_annotations").get(oldKey));
      table("pdf_files").put(meta);
      if (!marks || oldKey === newKey) return;
      table("pdf_annotations").put({ ...marks, pdf_key: newKey });
      table("pdf_annotations").delete(oldKey);
    });
  },
  deletePdfFile(id, pdfKey) {
    return this._txAll(["pdf_files", "pdf_files_data", "pdf_annotations", "pdfs"], "readwrite", async (table, wait) => {
      const active = await wait(table("pdfs").get("active"));
      table("pdf_files").delete(id);
      table("pdf_files_data").delete(this.partsRange(id));
      if (pdfKey) table("pdf_annotations").delete(pdfKey);
      if (active?.file_id === id) table("pdfs").delete("active");
    });
  },
  async getActivePdf() {
    const slot = await this._tx("pdfs", "readonly", s => s.get("active"));
    if (!slot) return null;
    if (!slot.data) return slot.file_id ? this.getPdfFile(slot.file_id) : null;
    // Guardado pela versão antiga: entra na lista e deixa aqui só a indicação
    const { slot_id, data, ...old } = slot;
    const meta = { folder_id: null, ...old, file_id: `pdf_${Date.now().toString(36)}` };
    try {
      await this._txAll(["pdfs", "pdf_files", "pdf_files_data"], "readwrite", async (table) => {
        table("pdf_files").put(meta);
        table("pdf_files_data").put({ file_id: meta.file_id, part: "all", data });
        table("pdfs").put({ slot_id: "active", file_id: meta.file_id });
      });
      return { ...meta, data };
    } catch (err) {
      console.warn("O PDF aberto ainda não entrou na lista:", err);
      return slot;
    }
  },
  setActivePdf(id) { return this._tx("pdfs", "readwrite", s => s.put({ slot_id: "active", file_id: id })); },
  clearActivePdf() { return this._tx("pdfs", "readwrite", s => s.clear()); },
  // Os pontos de cada desenho são guardados como texto. Em listas, o navegador copiaria número por número a cada gravação, e um PDF com
  // milhares de traços travaria a tela. Quem lê recebe sempre as listas; os registros antigos, que as têm, continuam valendo
  async getPdfAnnotations(pdfKey) { return this.unpackMarks(await this._tx("pdf_annotations", "readonly", s => s.get(pdfKey))); },
  async allPdfAnnotations() { return (await this._tx("pdf_annotations", "readonly", s => s.getAll())).map((record) => this.unpackMarks(record)); },
  savePdfAnnotations(record) {
    const items = Array.isArray(record.items) ? record.items.map((mark) => (Array.isArray(mark?.points) ? { ...mark, points: this.packPoints(mark.points) } : mark)) : record.items;
    return this._tx("pdf_annotations", "readwrite", s => s.put({ ...record, items }));
  },
  packedPoints: new WeakMap(), // lista de pontos → o texto dela. O leitor troca a lista ao mudar um traço, nunca a altera
  packPoints(points) {
    let text = this.packedPoints.get(points);
    if (text === undefined) this.packedPoints.set(points, text = JSON.stringify(points));
    return text;
  },
  unpackMarks(record) {
    if (!Array.isArray(record?.items) || !record.items.some((mark) => typeof mark?.points === "string")) return record;
    const items = record.items.map((mark) => {
      if (typeof mark?.points !== "string") return mark;
      let points = [];
      try { points = JSON.parse(mark.points); } catch (err) { console.warn("Desenho com pontos ilegíveis:", mark.id); }
      return { ...mark, points };
    });
    return { ...record, items };
  },

  /* ---- Lousas grandes ----
     Uma lousa pequena é um registro só, em `boards`. A partir de BOARD_SPLIT elementos, o registro vira um índice
     ({ format: 2, parts: { nodes: ["n0", "n1"], ... } }) e os elementos vão para `board_parts`, em grupos de até BOARD_PART:
     { board_id, part, items }. Assim, uma mudança regrava só o grupo dela. Quem lê com getBoard() recebe sempre a lousa inteira. */
  BOARD_SPLIT: 2000,
  BOARD_PART: 500,
  BOARD_LISTS: { nodes: "n", arrows: "a", strokes: "s", cadShapes: "c" },
  PARTS: { boards: "board_parts", pdf_files: "pdf_files_data" }, // tabela → a tabela com os pedaços dos registros dela, com a chave [registro, pedaço]
  boardLayouts: new Map(), // lousa → { nodes: [{ name, ids }], ..., next }: o que está em cada grupo

  // Várias tabelas em uma transação só: ou tudo é gravado, ou nada. fn(tabela, esperar) pode esperar pelos pedidos dela.
  // urgent: a página está fechando; nada espera, e a transação é encerrada logo
  async _txAll(stores, mode, fn, urgent = false) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      const wait = (request) => urgent ? null : new Promise((ok, no) => {
        request.onsuccess = () => ok(request.result);
        request.onerror = () => no(request.error);
      });
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("A gravação foi interrompida."));
      fn((name) => tx.objectStore(name), wait).then((value) => { result = value; if (urgent) tx.commit?.(); }, (error) => {
        reject(error);
        try { tx.abort(); } catch (_) { /* já terminou */ }
      });
    });
  },
  partsRange: (id) => IDBKeyRange.bound([id], [id, []]),

  // onProgress(lidos, total): só nas lousas em grupos
  getBoard(boardId, onProgress = null) {
    return this._txAll(["boards", "board_parts"], "readonly", async (table, wait) => {
      const head = await wait(table("boards").get(boardId));
      if (head?.format !== 2) {
        this.boardLayouts.delete(boardId);
        return head;
      }
      const layout = { next: 0 }, lists = {}, names = Object.keys(this.BOARD_LISTS).flatMap((list) => (head.parts?.[list] || []).map((part) => [list, part]));
      for (const list in this.BOARD_LISTS) { layout[list] = []; lists[list] = []; }
      for (let i = 0; i < names.length; i += 8) {
        const some = names.slice(i, i + 8), read = await Promise.all(some.map(([, part]) => wait(table("board_parts").get([boardId, part]))));
        read.forEach((record, k) => {
          const [list, name] = some[k], items = Array.isArray(record?.items) ? record.items : [];
          if (!record) console.warn(`Lousa ${boardId}: falta o grupo ${name}.`);
          for (const item of items) lists[list].push(item);
          layout[list].push({ name, ids: items.map((item) => item.id) });
          layout.next = Math.max(layout.next, (parseInt(name.slice(1), 10) || 0) + 1);
        });
        onProgress?.(Math.min(names.length, i + 8), names.length);
      }
      this.boardLayouts.set(boardId, layout);
      const { format, parts, ...rest } = head;
      return { ...rest, ...lists };
    });
  },

  boardHead(record, layout) {
    const head = { ...record, format: 2, parts: {} };
    for (const list in this.BOARD_LISTS) {
      delete head[list];
      head.parts[list] = layout[list].map((part) => part.name);
    }
    return head;
  },

  // Grava a lousa inteira
  saveBoard(record, { urgent = false } = {}) {
    const id = record.board_id, size = (list) => (Array.isArray(record[list]) ? record[list].length : 0);
    const total = Object.keys(this.BOARD_LISTS).reduce((sum, list) => sum + size(list), 0);
    return this._txAll(["boards", "board_parts"], "readwrite", async (table, wait) => {
      const parts = table("board_parts");
      if (total < this.BOARD_SPLIT) {
        const { format, parts: names, ...whole } = record;
        parts.delete(this.partsRange(id));
        table("boards").put(whole);
        this.boardLayouts.delete(id);
        return;
      }
      const layout = { next: 0 }, puts = [];
      for (const list in this.BOARD_LISTS) {
        layout[list] = [];
        for (let i = 0; i < size(list); i += this.BOARD_PART) {
          const items = record[list].slice(i, i + this.BOARD_PART), name = `${this.BOARD_LISTS[list]}${layout.next++}`;
          layout[list].push({ name, ids: items.map((item) => item.id) });
          puts.push({ board_id: id, part: name, items });
        }
      }
      await wait(parts.delete(this.partsRange(id)));
      table("boards").put(this.boardHead(record, layout));
      for (const put of puts) await wait(parts.put(put)); // um por vez: a tela respira entre eles
      this.boardLayouts.set(id, layout);
    }, urgent);
  },

  // Grava só o que mudou em uma lousa que já está em grupos. changed: { nodes: Set de ids, ... }; find(lista, id) → elemento
  saveBoardChanges(record, changed, find, { urgent = false } = {}) {
    const id = record.board_id, layout = this.boardLayouts.get(id), dirty = new Set(), dropped = [];
    for (const list in this.BOARD_LISTS) {
      const ids = changed[list], parts = layout[list];
      if (!ids?.size) continue;
      const waiting = new Set(ids), fresh = new Set();
      for (const part of parts) {
        if (!waiting.size) break;
        let gone = false;
        for (const one of part.ids) {
          if (!waiting.delete(one)) continue;
          dirty.add(part);
          if (!find(list, one)) gone = true;
        }
        if (gone) part.ids = part.ids.filter((one) => !ids.has(one) || find(list, one));
      }
      for (const one of waiting) if (find(list, one)) fresh.add(one);
      if (!fresh.size) continue;
      // Quem é novo entra no grupo de quem vem antes dele na lista (quase sempre, no fim do último)
      const items = record[list], places = [];
      for (let i = items.length - 1; i >= 0 && places.length < fresh.size; i--) if (fresh.has(items[i].id)) places.push(i);
      for (const i of places.reverse()) {
        const before = i ? items[i - 1].id : null, last = parts[parts.length - 1];
        let part = before === null ? parts[0] : last && last.ids[last.ids.length - 1] === before ? last : parts.find((p) => p.ids.includes(before));
        if (!part || (part === last && part.ids.length >= this.BOARD_PART && part.ids[part.ids.length - 1] === before)) parts.push(part = { name: `${this.BOARD_LISTS[list]}${layout.next++}`, ids: [] });
        part.ids.splice(before === null ? 0 : part.ids.indexOf(before) + 1, 0, items[i].id);
        dirty.add(part);
        if (part.ids.length <= this.BOARD_PART * 2) continue;
        const half = { name: `${this.BOARD_LISTS[list]}${layout.next++}`, ids: part.ids.splice(this.BOARD_PART) }; // cresceu pelo meio: divide
        parts.splice(parts.indexOf(part) + 1, 0, half);
        dirty.add(half);
      }
    }
    const puts = [];
    for (const list in this.BOARD_LISTS) {
      layout[list] = layout[list].filter((part) => part.ids.length || !dropped.push(part.name));
      for (const part of layout[list]) if (dirty.has(part)) puts.push({ board_id: id, part: part.name, items: part.ids.map((one) => find(list, one)).filter(Boolean) });
    }
    return this._txAll(["boards", "board_parts"], "readwrite", async (table, wait) => {
      const parts = table("board_parts");
      table("boards").put(this.boardHead(record, layout));
      for (const name of dropped) parts.delete([id, name]);
      for (const put of puts) await wait(parts.put(put));
      return puts.length;
    }, urgent);
  },

  deleteBoard(boardId) {
    this.boardLayouts.delete(boardId);
    return this._txAll(["boards", "board_parts"], "readwrite", async (table) => {
      table("boards").delete(boardId);
      table("board_parts").delete(this.partsRange(boardId));
    });
  },
  getBoardKeys() { return this._tx("boards", "readonly", s => s.getAllKeys()); },
  getBoardAsset(assetId) { return this._tx("board_assets", "readonly", s => s.get(assetId)); },
  saveBoardAsset(record) { return this._tx("board_assets", "readwrite", s => s.put(record)); },
  getKanban(kanbanId) { return this._tx("kanbans", "readonly", s => s.get(kanbanId)); },
  saveKanban(record) { return this._tx("kanbans", "readwrite", s => s.put(record)); },
  deleteKanban(kanbanId) { return this._tx("kanbans", "readwrite", s => s.delete(kanbanId)); },
  getKanbanKeys() { return this._tx("kanbans", "readonly", s => s.getAllKeys()); },
  getAllAudioTracks() { return this._tx("audio_tracks", "readonly", s => s.getAll()); },
  getAudioTrack(id) { return this._tx("audio_tracks", "readonly", s => s.get(id)); },
  saveAudioTrack(record) { return this._tx("audio_tracks", "readwrite", s => s.put(record)); },
  deleteAudioTrack(id) { return this._tx("audio_tracks", "readwrite", s => s.delete(id)); },

  /* ---- Tutoriais (gravados no IndexedDB PaperDashDB) ---- */
  getAllTutorials() { return this._tx("tutorials", "readonly", s => s.getAll()); },
  getTutorial(path) { return this._tx("tutorials", "readonly", s => s.get(path)); },
  saveTutorial(record) { return this._tx("tutorials", "readwrite", s => s.put(record)); },
  deleteTutorial(path) { return this._tx("tutorials", "readwrite", s => s.delete(path)); },

  /* ---- SPICE Studio: circuitos e modelos (memória sempre atualizada; IndexedDB se disponível) ---- */
  async getAllCircuits() {
    if (this.available) {
      try { return await this._tx("circuits", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.spiceCircuitMemory);
  },
  async getCircuit(id) {
    if (this.available) {
      try { return (await this._tx("circuits", "readonly", s => s.get(id))) || null; } catch (e) { /* cai para memória */ }
    }
    return APP.spiceCircuitMemory[id] || null;
  },
  async saveCircuit(rec) {
    APP.spiceCircuitMemory[rec.circuit_id] = rec;
    if (this.available) await this._tx("circuits", "readwrite", s => s.put(rec));
  },
  async deleteCircuit(id) {
    delete APP.spiceCircuitMemory[id];
    if (this.available) await this._tx("circuits", "readwrite", s => s.delete(id));
  },
  async getAllModels3d() {
    if (this.available) {
      try { return await this._tx("models3d", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.model3dMemory);
  },
  async saveModel3d(rec) {
    APP.model3dMemory[rec.model_id] = rec;
    if (this.available) await this._tx("models3d", "readwrite", s => s.put(rec));
  },
  async deleteModel3d(id) {
    delete APP.model3dMemory[id];
    if (this.available) await this._tx("models3d", "readwrite", s => s.delete(id));
  },
  async getAllGraphs() {
    if (this.available) {
      try { return await this._tx("graphs", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphMemory);
  },
  async saveGraph(rec) {
    APP.graphMemory[rec.graph_id] = rec;
    if (this.available) await this._tx("graphs", "readwrite", s => s.put(rec));
  },
  async deleteGraph(id) {
    delete APP.graphMemory[id];
    if (this.available) await this._tx("graphs", "readwrite", s => s.delete(id));
  },
  async getAllGraphPresets() {
    if (this.available) {
      try { return await this._tx("graph_presets", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphPresetMemory);
  },
  async saveGraphPreset(rec) {
    APP.graphPresetMemory[rec.preset_id] = rec;
    if (this.available) await this._tx("graph_presets", "readwrite", s => s.put(rec));
  },
  async deleteGraphPreset(id) {
    delete APP.graphPresetMemory[id];
    if (this.available) await this._tx("graph_presets", "readwrite", s => s.delete(id));
  },
  async getAllGraphStyleSnapshots() {
    if (this.available) {
      try { return await this._tx("graph_style_snapshots", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.graphStyleMemory);
  },
  async saveGraphStyleSnapshot(rec) {
    APP.graphStyleMemory[rec.style_id] = rec;
    if (this.available) await this._tx("graph_style_snapshots", "readwrite", s => s.put(rec));
  },
  async getAllSpiceModels() {
    if (this.available) {
      try { return await this._tx("spice_models", "readonly", s => s.getAll()); } catch (e) { /* cai para memória */ }
    }
    return Object.values(APP.spiceModelMemory);
  },
  async getSpiceModel(id) {
    if (this.available) {
      try { return (await this._tx("spice_models", "readonly", s => s.get(id))) || null; } catch (e) { /* cai para memória */ }
    }
    return APP.spiceModelMemory[id] || null;
  },
  async saveSpiceModel(rec) {
    APP.spiceModelMemory[rec.model_id] = rec;
    if (this.available) await this._tx("spice_models", "readwrite", s => s.put(rec));
  },
  async deleteSpiceModel(id) {
    delete APP.spiceModelMemory[id];
    if (this.available) await this._tx("spice_models", "readwrite", s => s.delete(id));
  }
};
