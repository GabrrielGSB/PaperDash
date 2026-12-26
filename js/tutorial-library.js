/* Gerenciador de tutoriais: a mesma janela de arquivos da Biblioteca Local (herda dela), sobre a
   pasta tutoriais/ do projeto. Quem lê e grava no disco é o servidor local (server/tutorial_store.py);
   publicado como site estático, a pasta é só para leitura, listada por tutoriais/index.json. */
(function (root) {
  "use strict";
  const base = root.LibraryExplorer;

  const headers = { "X-PaperDash": "1" };
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const join = (dir, name) => (dir ? `${dir}/${name}` : name);
  const nameOf = (path) => baseOf(path).replace(/\.json$/i, "");
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Disco ----------
  let readOnly = false;
  const api = {
    async list() {
      try {
        const response = await fetch("api/tutorials", { headers });
        if (!response.ok) throw new Error();
        const tree = await response.json();
        readOnly = false;
        return tree;
      } catch (_) {
        readOnly = true;
        const response = await fetch("tutoriais/index.json", { cache: "no-store" });
        return response.ok ? response.json() : { folders: [], files: [] };
      }
    },
    async read(path) {
      const url = readOnly ? "tutoriais/" + path.split("/").map(encodeURIComponent).join("/") : "api/tutorials/file?path=" + encodeURIComponent(path);
      const response = await fetch(url, { headers, cache: "no-store" });
      if (!response.ok) throw new Error("Não consegui ler o tutorial.");
      return response.json();
    },
    async send(action, body) {
      let response = null;
      try {
        response = await fetch("api/tutorials/" + action, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      } catch (_) {}
      if (response?.ok) return;
      const reason = response && (await response.json().catch(() => null))?.error;
      throw new Error(reason || "Para gravar na pasta tutoriais, abra o PaperDash pelo servidor local.");
    },
  };

  const tutorialSvg = () => `<svg class="latex-studio-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">
      <path d="M10 4h24l14 14v38a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M34 4v10a4 4 0 0 0 4 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>
      <rect x="9" y="29" width="38" height="17" rx="4" fill="#4f46e5"/>
      <text x="28" y="40.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="8.6" font-weight="800">TUTORIAL</text>
    </svg>`;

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
                ${nav("import", "Importar tutorial", "M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3")}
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
    fileTile(file) { return { id: file.path, name: nameOf(file.path), icon: tutorialSvg(), extra: "", tip: nameOf(file.path) }; },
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
          const data = JSON.parse(await file.text());
          const steps = Array.isArray(data) ? data : data?.paperdash_tutorial ? data.steps : null;
          if (!Array.isArray(steps) || !steps.every((s) => s && typeof s.tipo === "string")) throw new Error();
          const name = file.name.replace(/\.json$/i, "").replace(/[\\/:*?"<>|]/g, "").replace(/^\.+/, "") || "Tutorial importado";
          await this.change("save", { path: this.free(name, ".json"), data: Array.isArray(data) ? { paperdash_tutorial: 1, steps, copy: null, prefs: {} } : data });
        } catch (_) { showToast("Este arquivo não é um tutorial.", "error"); }
      });
      input.click();
    },

    // Duplo clique assiste: o tutorial roda numa cópia temporária, sem mexer no trabalho atual
    async openItem(kind, id) {
      if (kind === "folder") return this.enter(id);
      try {
        const data = await api.read(id);
        if (!data.steps?.length) return showToast("Este tutorial ainda não tem passos. Botão direito → Editar.", "info");
        this.hide();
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
      // Apagar um tutorial remove o arquivo do disco: pede confirmação
      const text = document.getElementById("confirm-modal-text");
      text.textContent = `Excluir o tutorial "${nameOf(id)}"? O arquivo será apagado da pasta tutoriais.`;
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

  root.PaperDashTutorials = { api, esc, window: TutorialLibrary };
})(window);
