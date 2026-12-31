/* Gerenciador de tutoriais: a mesma janela de arquivos da Biblioteca Local (herda dela).
   Os tutoriais ficam salvos no IndexedDB (PaperDashDB · tutorials) e as pastas no localStorage;
   a integração com a pasta do computador (ex.: Google Drive) é feita via DiskFolders. */
(function (root) {
  "use strict";
  const base = root.LibraryExplorer;

  const FOLDERS_KEY = "paperdash-tour-folders";
  const AUTHOR_KEY = "paperdash-tour-file";
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const join = (dir, name) => (dir ? `${dir}/${name}` : name);
  const nameOf = (path) => baseOf(path).replace(/\.json$/i, "");
  const esc = (v) => escapeHtml(v);
  const storage = root.PaperDashCopy?.real || localStorage;

  const normalize = (raw) => String(raw || "").split("/").map((p) => p.trim()).filter(Boolean).join("/");
  const validatePath = (raw, file = false) => {
    const clean = normalize(raw);
    const parts = clean.split("/");
    if (!clean || parts.some((p) => p.startsWith(".") || /[\\:*?"<>|]/.test(p))) {
      throw new Error("Caminho de tutorial inválido.");
    }
    if (file && !clean.toLowerCase().endsWith(".json")) {
      throw new Error("Os tutoriais devem ser arquivos .json.");
    }
    return clean;
  };
  const ancestorsOf = (path) => {
    const parts = normalize(path).split("/").filter(Boolean);
    const out = [];
    for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join("/"));
    return out;
  };

  function readFolders() {
    try {
      const list = JSON.parse(storage.getItem(FOLDERS_KEY) || "[]");
      return Array.isArray(list) ? list.filter((f) => typeof f === "string" && f) : [];
    } catch (_) {
      return [];
    }
  }

  function writeFolders(list) {
    const unique = [...new Set(list.map(normalize).filter(Boolean))].sort();
    try { storage.setItem(FOLDERS_KEY, JSON.stringify(unique)); } catch (_) {}
    return unique;
  }

  function ensureFolders(paths) {
    const cur = new Set(readFolders());
    let changed = false;
    for (const p of paths) {
      const clean = normalize(p);
      if (clean && !cur.has(clean)) {
        cur.add(clean);
        changed = true;
      }
    }
    if (changed) writeFolders([...cur]);
  }

  function parseTutorialPayload(raw) {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    const steps = Array.isArray(data) ? data : data?.paperdash_tutorial ? data.steps : null;
    if (!Array.isArray(steps) || !steps.every((s) => s && typeof s.tipo === "string")) {
      throw new Error("Este arquivo não é um tutorial.");
    }
    return Array.isArray(data) ? { paperdash_tutorial: 1, steps, copy: null, prefs: {} } : data;
  }

  // ---------- Armazenamento (IndexedDB + localStorage para pastas) ----------
  const api = {
    async list() {
      if (!DB?.available) return { folders: readFolders().sort(), files: [] };
      const records = (await DB.getAllTutorials()) || [];
      const files = records.map((r) => r.path).filter(Boolean).sort();
      const folderSet = new Set(readFolders());
      for (const f of files) for (const a of ancestorsOf(f)) folderSet.add(a);
      return { folders: [...folderSet].sort(), files };
    },

    async read(path) {
      if (!DB?.available) throw new Error("O banco do navegador não está disponível.");
      const clean = validatePath(path, true);
      const record = await DB.getTutorial(clean);
      if (!record) throw new Error("Não consegui encontrar este tutorial.");
      return record.data;
    },

    async send(action, body) {
      if (!DB?.available) throw new Error("O banco do navegador não está disponível.");
      if (action === "save") {
        const path = validatePath(body?.path, true);
        await DB.saveTutorial({ path, data: body.data, updated_at: new Date().toISOString() });
        ensureFolders(ancestorsOf(path));
        return;
      }
      if (action === "folder") {
        const path = validatePath(body?.path);
        ensureFolders([...ancestorsOf(path), path]);
        return;
      }
      if (action === "move") {
        const from = validatePath(body?.from);
        const existingRec = await DB.getTutorial(from);
        const isFile = !!existingRec;
        const to = validatePath(body?.to, isFile);
        if (from === to) return;

        if (isFile) {
          if (await DB.getTutorial(to)) throw new Error("Já existe um item com esse nome no destino.");
          await DB.saveTutorial({ ...existingRec, path: to, updated_at: new Date().toISOString() });
          await DB.deleteTutorial(from);
          ensureFolders(ancestorsOf(to));
          return;
        }

        const folders = readFolders();
        const records = (await DB.getAllTutorials()) || [];
        const prefix = `${from}/`;
        const targetConflict = folders.includes(to) || records.some((r) => r.path === to || r.path.startsWith(`${to}/`));
        if (targetConflict) throw new Error("Já existe um item com esse nome no destino.");

        const nextFolders = folders.map((f) => (f === from ? to : f.startsWith(prefix) ? to + f.slice(from.length) : f));
        if (!nextFolders.includes(to)) nextFolders.push(to);
        for (const a of ancestorsOf(to)) if (!nextFolders.includes(a)) nextFolders.push(a);
        writeFolders(nextFolders);

        for (const rec of records) {
          if (!rec.path.startsWith(prefix)) continue;
          const nextPath = to + rec.path.slice(from.length);
          await DB.saveTutorial({ ...rec, path: nextPath, updated_at: new Date().toISOString() });
          await DB.deleteTutorial(rec.path);
        }
        return;
      }
      if (action === "delete") {
        const path = validatePath(body?.path);
        const existingRec = await DB.getTutorial(path);
        if (existingRec) {
          await DB.deleteTutorial(path);
          return;
        }
        // Excluir uma pasta nunca apaga tutoriais: o conteúdo sobe para a pasta de cima
        const prefix = `${path}/`;
        const parent = dirOf(path);
        const folders = readFolders();
        const records = (await DB.getAllTutorials()) || [];
        const childRecords = records.filter((r) => r.path.startsWith(prefix));
        const childFolders = folders.filter((f) => f.startsWith(prefix));

        for (const rec of childRecords) {
          const dest = join(parent, rec.path.slice(prefix.length));
          if (records.some((r) => r.path === dest)) {
            throw new Error(`"${baseOf(rec.path)}" já existe na pasta de cima; mova antes de excluir.`);
          }
        }
        for (const f of childFolders) {
          const dest = join(parent, f.slice(prefix.length));
          if (folders.includes(dest)) {
            throw new Error(`"${baseOf(f)}" já existe na pasta de cima; mova antes de excluir.`);
          }
        }

        for (const rec of childRecords) {
          const dest = join(parent, rec.path.slice(prefix.length));
          await DB.saveTutorial({ ...rec, path: dest, updated_at: new Date().toISOString() });
          await DB.deleteTutorial(rec.path);
        }
        const nextFolders = folders
          .filter((f) => f !== path)
          .map((f) => (f.startsWith(prefix) ? join(parent, f.slice(prefix.length)) : f));
        writeFolders(nextFolders);
        return;
      }
      throw new Error("Ação de tutorial desconhecida.");
    }
  };

  const report = (error) => showToast(error.message, "error");

  const TutorialLibrary = Object.assign(Object.create(base), {
    prefix: "tour-ex",
    rootName: "Tutoriais",
    fileWords: ["tutorial", "tutoriais"],
    open: false, cwd: "", selected: null, renaming: null, dragging: null, seen: null, el: null,
    ctxOpenedAt: 0, suppressClickUntil: 0,
    tree: { folders: [], files: [] },

    mount() {
      if (this.el) return;
      const nav = (id, title, path) => `<button type="button" class="latex-studio-ex-action-btn" id="tour-ex-${id}" title="${title}" aria-label="${title}">
        <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg></button>`;
      const el = document.createElement("div");
      el.className = "library-explorer-scope latex-studio-shell";
      el.dataset.tourUi = ""; // o que se faz aqui não entra em gravações
      el.innerHTML = `
        <section class="latex-studio-files-win library-explorer-win" id="tour-ex-win" role="dialog" aria-label="Tutoriais">
          <div class="latex-studio-files-head" id="tour-ex-head">
            <span class="latex-studio-files-title">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/></svg>
              <span>Gerenciador de arquivos</span><span class="files-win-module">Tutoriais</span>
            </span>
            <button type="button" class="latex-studio-files-close" id="tour-ex-close" title="Fechar janela">✕</button>
          </div>
          <div class="latex-studio-ex-shell" id="tour-ex-shell" tabindex="0">
            <div class="latex-studio-ex-nav">
              <button type="button" class="latex-studio-ex-back-btn" id="tour-ex-back" title="Voltar" aria-label="Voltar" disabled><svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>
              <div class="latex-studio-ex-crumbs" id="tour-ex-crumbs"></div>
              <div class="latex-studio-ex-actions">
                ${nav("new", "Novo tutorial", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 12v6M9 15h6")}
                ${nav("folder", "Nova pasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 11v6M9 14h6")}
                ${nav("import", "Importar tutorial", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
              </div>
            </div>
            <div class="latex-studio-ex-grid" id="tour-ex-grid"></div>
            <div class="latex-studio-ex-foot">
              <span id="tour-ex-count"></span>
              <span class="latex-studio-ex-hint">Duplo clique assiste · botão direito: opções · arraste para mover</span>
            </div>
          </div>
        </section>
        <div class="latex-studio-ex-ctx" id="tour-ex-ctx" role="menu"></div>`;
      document.body.appendChild(el);
      this.el = el;
      this.bindWindow();
      window.DiskFolders?.attach("tutoriais", this.$("win"), this.$("shell"));
    },

    syncHeaderButton() {
      const btn = document.getElementById("header-tutorial-btn");
      if (btn) btn.dataset.active = String(this.open);
    },

    async refresh() {
      if (!this.open) return;
      try { this.tree = await api.list(); } catch (error) { report(error); }
      this.render();
    },

    title(file) { return nameOf(file.path); },
    fileTile(file) { return { id: file.path, name: nameOf(file.path), icon: FileIcons.svg("tutorial", "latex-studio-ex-icon-svg"), extra: "", tip: nameOf(file.path) }; },
    emptyText() { return `${this.cwd ? "Pasta vazia." : "Nenhum tutorial ainda."} Botão direito para criar.`; },

    listEntries(cwd) {
      const cmp = (a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });
      return {
        folders: this.tree.folders.filter((f) => dirOf(f) === cwd).map((f) => ({ id: f, name: baseOf(f) })).sort((a, b) => cmp(a.name, b.name)),
        files: this.tree.files.filter((f) => dirOf(f) === cwd).map((path) => ({ path })).sort((a, b) => cmp(a.path, b.path)),
      };
    },

    // Nome livre dentro da pasta atual
    free(name, extension = "") {
      const taken = new Set([...this.tree.folders, ...this.tree.files].map((p) => p.toLowerCase()));
      let path = join(this.cwd, name + extension), n = 2;
      while (taken.has(path.toLowerCase())) path = join(this.cwd, `${name} ${n++}${extension}`);
      return path;
    },

    async change(action, body) {
      try {
        await api.send(action, body);
      } catch (error) { report(error); return false; }
      this.selected = null;
      await this.refresh();
      return true;
    },

    async createFolder() {
      const path = this.free("pasta");
      if (!(await this.change("folder", { path }))) return;
      this.selected = this.renaming = { kind: "folder", id: path };
      this.render();
    },

    async createDocument() {
      const path = this.free("Novo tutorial", ".json");
      if (!(await this.change("save", { path, data: { paperdash_tutorial: 1, steps: [], copy: null, prefs: {} } }))) return;
      this.hide();
      root.PaperDashTour.create(path);
    },

    importDocument() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", async () => {
        const file = input.files[0];
        if (!file) return;
        try {
          const data = parseTutorialPayload(await file.text());
          const name = file.name.replace(/\.json$/i, "").replace(/[\\/:*?"<>|]/g, "").replace(/^\.+/, "") || "Tutorial importado";
          await this.change("save", { path: this.free(name, ".json"), data });
        } catch (_) { showToast("Este arquivo não é um tutorial.", "error"); }
      });
      input.click();
    },

    // Duplo clique assiste: o tutorial roda numa cópia temporária, sem mexer no trabalho atual
    async openItem(kind, id, closeAfter) {
      if (kind === "folder") return this.enter(id);
      try {
        const data = await api.read(id);
        if (!data.steps?.length) return showToast("Este tutorial ainda não tem passos. Botão direito → Editar.", "info");
        if (closeAfter !== false) this.hide(); // só o duplo clique com Ctrl a deixa aberta
        await root.PaperDashTour.run(data);
      } catch (error) { report(error); }
    },

    async edit(path) {
      try {
        const data = await api.read(path);
        this.hide();
        await root.PaperDashTour.edit(path, data);
      } catch (error) { report(error); }
    },

    async commitRename(kind, id, raw, commit) {
      this.renaming = null;
      const clean = String(raw || "").trim().replace(/[\\/:*?"<>|]/g, "").replace(/^\.+/, "");
      if (!commit || !clean) return this.render();
      const to = join(dirOf(id), clean + (kind === "file" ? ".json" : ""));
      if (to === id || !(await this.change("move", { from: id, to }))) this.render();
    },

    async moveItem(kind, id, target) {
      const to = join(target, baseOf(id));
      if (to !== id) await this.change("move", { from: id, to });
    },

    async deleteItem(kind, id) {
      if (kind === "folder") {
        await this.vanish(id);
        if (await this.change("delete", { path: id })) showToast("Pasta excluída. Os tutoriais dela foram para a pasta de cima.", "info");
        else this.render();
        return;
      }
      // Apagar um tutorial remove o registro do navegador: pede confirmação
      const text = document.getElementById("confirm-modal-text");
      text.textContent = `Excluir o tutorial "${nameOf(id)}"? Ele será apagado deste navegador.`;
      document.getElementById("confirm-modal-btn").onclick = async () => {
        closeModal("confirm-modal");
        await this.vanish(id);
        await this.change("delete", { path: id });
      };
      openModal("confirm-modal");
    },

    openItemMenu(kind, id, x, y) {
      this.selected = { kind, id };
      this.render();
      this.openCtx(x, y, [
        { label: kind === "file" ? "Assistir" : "Abrir", onClick: () => this.openItem(kind, id) },
        ...(kind === "file" ? [{ label: "Editar", onClick: () => this.edit(id) }] : []),
        { label: "Renomear", onClick: () => { this.renaming = { kind, id }; this.render(); } },
        { sep: true },
        { label: "Excluir", danger: true, onClick: () => this.deleteItem(kind, id) },
      ]);
    },

    bgMenu() {
      return [
        { label: "Novo tutorial", onClick: () => this.createDocument() },
        { label: "Nova pasta", onClick: () => this.createFolder() },
        { sep: true },
        { label: "Importar tutorial…", onClick: () => this.importDocument() },
      ];
    },
  });

  // Integração com a pasta do computador escolhida em "Backup e arquivos" (js/componentes/arquivos/disk-folders.js)
  if (root.PaperDashTour) {
    root.PaperDashTour.arquivos = {
      async current() {
        let path = null;
        try { path = JSON.parse(storage.getItem(AUTHOR_KEY) || "null")?.path || null; } catch (_) {}
        if (!path && TutorialLibrary.selected?.kind === "file") path = TutorialLibrary.selected.id;
        if (!path) throw new Error("Selecione um tutorial ou abra um para editar.");
        const data = await api.read(path);
        return { path: DiskFolders.foldersOf(path), name: baseOf(path), data: JSON.stringify(data, null, 2) };
      },
      async all() {
        if (!DB?.available) return [];
        const records = (await DB.getAllTutorials()) || [];
        return records.map((r) => ({
          path: DiskFolders.foldersOf(r.path),
          name: baseOf(r.path),
          data: JSON.stringify(r.data, null, 2)
        }));
      },
      async open(file) {
        const data = parseTutorialPayload(await file.text());
        const rawName = file.name.replace(/\.json$/i, "").replace(/[\\/:*?"<>|]/g, "").replace(/^\.+/, "") || "Tutorial importado";
        TutorialLibrary.tree = await api.list();
        const path = TutorialLibrary.free(rawName, ".json");
        await api.send("save", { path, data });
        TutorialLibrary.tree = await api.list();
        if (TutorialLibrary.open) TutorialLibrary.render();
        showToast(`Tutorial "${nameOf(path)}" salvo neste navegador.`, "success");
      }
    };
  }

  root.PaperDashTutorials = { api, esc, window: TutorialLibrary };
})(window);
