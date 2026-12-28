/* O banco próprio do LaTeX (PaperDashLatexDB) e as preferências, com os valores iniciais. */
(function (root) {
  "use strict";

  const DB_NAME = "PaperDashLatexDB";
  const DB_VERSION = 1;
  const PREFS_KEY = "paperdash-latex-prefs";
  const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8766";

  const DEFAULT_PREFS = {
    activeProjectId: null,
    viewMode: "split",
    splitRatio: 50,
    insertBarOpen: false,
    wordWrap: true,
    syncScroll: true,
    paperLightMode: true,
    engine: "instant",
    bridgeUrl: DEFAULT_BRIDGE_URL,
    fontSize: 13
  };

  /* -------------------- STORAGE MANAGER (IndexedDB + Fallback) -------------------- */
  const StorageManager = {
    _dbPromise: null,
    _memProjects: new Map(),

    openDB() {
      if (this._dbPromise) return this._dbPromise;
      if (typeof indexedDB === "undefined") {
        return Promise.resolve(null);
      }
      this._dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains("projects")) {
              db.createObjectStore("projects", { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains("snapshots")) {
              db.createObjectStore("snapshots", { keyPath: "id" });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      return this._dbPromise;
    },

    async getAllProjects() {
      const db = await this.openDB();
      if (!db) return Array.from(this._memProjects.values());
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readonly");
          const req = tx.objectStore("projects").getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } catch (_) {
          resolve([]);
        }
      });
    },

    async saveProject(project) {
      if (project && typeof projectRef === "function" && projectRef()) project.paper_ref ||= projectRef();
      if (!project || !project.id) return false;
      this._memProjects.set(project.id, JSON.parse(JSON.stringify(project)));
      const db = await this.openDB();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readwrite");
          tx.objectStore("projects").put(project);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    },

    async deleteProject(id) {
      this._memProjects.delete(id);
      const db = await this.openDB();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readwrite");
          tx.objectStore("projects").delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    },

    loadPrefs() {
      try {
        if (typeof localStorage === "undefined") return { ...DEFAULT_PREFS };
        const raw = localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_PREFS,
          ...(parsed && typeof parsed === "object" ? parsed : {}),
          insertBarOpen: parsed?.insertBarOpen !== undefined ? !!parsed.insertBarOpen : false,
          wordWrap: parsed?.wordWrap !== undefined ? !!parsed.wordWrap : true,
          syncScroll: parsed?.syncScroll !== undefined ? !!parsed.syncScroll : true,
          paperLightMode: parsed?.paperLightMode !== undefined ? !!parsed.paperLightMode : true,
          splitRatio: typeof parsed?.splitRatio === "number" ? Math.min(80, Math.max(20, parsed.splitRatio)) : 50
        };
      } catch (_) {
        return { ...DEFAULT_PREFS };
      }
    },

    savePrefs(prefs) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        }
      } catch (_) { /* ignora */ }
    }
  };

  root.LatexStorage = {
    StorageManager
  };
})(typeof window !== "undefined" ? window : globalThis);
