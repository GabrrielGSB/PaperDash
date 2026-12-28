/* Banco do navegador (IndexedDB, PaperDashDB): tabelas e acesso. Tabela nova: criar em open(), subindo a versão. */

const DB = {
  db: null,
  available: true,
  open() {
    return new Promise((resolve, reject) => {
      if (this.db) return resolve(this.db);
      const req = indexedDB.open("PaperDashDB", 10);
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
        for (const [store, keyPath] of [["graphs", "graph_id"], ["graph_presets", "preset_id"], ["graph_style_snapshots", "style_id"]]) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath });
        }
      };
      req.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
      req.onerror = (e) => reject(e.target.error);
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
  getActivePdf() { return this._tx("pdfs", "readonly", s => s.get("active")); },
  async saveActivePdf(record) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("pdfs", "readwrite");
      const store = tx.objectStore("pdfs");
      store.clear();
      store.put({ ...record, slot_id: "active" });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  clearActivePdf() { return this._tx("pdfs", "readwrite", s => s.clear()); },
  getPdfAnnotations(pdfKey) { return this._tx("pdf_annotations", "readonly", s => s.get(pdfKey)); },
  savePdfAnnotations(record) { return this._tx("pdf_annotations", "readwrite", s => s.put(record)); },
  getBoard(boardId) { return this._tx("boards", "readonly", s => s.get(boardId)); },
  saveBoard(record) { return this._tx("boards", "readwrite", s => s.put(record)); },
  deleteBoard(boardId) { return this._tx("boards", "readwrite", s => s.delete(boardId)); },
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
