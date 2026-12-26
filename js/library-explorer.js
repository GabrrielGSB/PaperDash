/* Biblioteca Local como gerenciador de arquivos.
   Cópia adaptada do gerenciador do LaTeX Studio (js/latex-studio.js): mesmas classes,
   navegação por pastas, renomear, arrastar e menu de contexto. Aqui cada "arquivo" é um documento. */
(function (root) {
  "use strict";

  const STORE_KEY = "paperdash-library-folders";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const inside = (p, dir) => p === dir || p.startsWith(`${dir}/`);
  const moved = (p, from, to) => inside(p, from) ? to + p.slice(from.length) : p;

  function folderSvg() {
    return `<svg class="latex-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
      <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>
      <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
    </svg>`;
  }

  function docSvg() {
    return `<svg class="latex-studio-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">
      <path d="M10 4h24l14 14v38a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M34 4v10a4 4 0 0 0 4 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>
      <rect x="10" y="29" width="36" height="17" rx="4" fill="#4f46e5"/>
      <text x="28" y="41.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800">DOC</text>
    </svg>`;
  }

  const navButton = (id, title, path) => `<button type="button" class="latex-studio-ex-action-btn" id="${id}" title="${title}" aria-label="${title}">
    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg></button>`;

  // Também serve de base para o gerenciador da pasta de backup (js/folder-sync.js).
  const LibraryExplorer = {
    prefix: "library-ex",
    rootName: "Biblioteca",
    fileWords: ["documento", "documentos"],
    folderSvg,
    docSvg,
    open: false,
    cwd: "",
    selected: null,
    renaming: null,
    dragging: null,
    ctxOpenedAt: 0,
    suppressClickUntil: 0,
    papers: [],
    seen: null, // itens já desenhados, para animar só os que surgem
    pendingFolder: null, // pasta que deve receber o próximo documento criado/importado daqui
    el: null,

    /* ---------- pastas (só neste dispositivo; não alteram o JSON do documento) ---------- */
    readStore() {
      try {
        const s = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
        return { folders: Array.isArray(s.folders) ? s.folders : [], placement: s.placement || {} };
      } catch (_) {
        return { folders: [], placement: {} };
      }
    },
    writeStore(store) { localStorage.setItem(STORE_KEY, JSON.stringify(store)); },

    /* ---------- janela ---------- */
    mount() {
      if (this.el) return;
      const el = document.createElement("div");
      el.className = "library-explorer-scope latex-studio-shell";
      el.innerHTML = `
        <section class="latex-studio-files-win library-explorer-win" id="library-ex-win" role="dialog" aria-label="Biblioteca Local">
          <div class="latex-studio-files-head" id="library-ex-head">
            <span class="latex-studio-files-title">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
              <span>Gerenciador de arquivos</span><span class="files-win-module">Biblioteca</span>
            </span>
            <button type="button" class="latex-studio-files-close" id="library-ex-close" title="Fechar janela">✕</button>
          </div>
          <div class="latex-studio-ex-shell" id="library-ex-shell" tabindex="0">
            <div class="latex-studio-ex-nav">
              <button type="button" class="latex-studio-ex-back-btn" id="library-ex-back" title="Voltar" aria-label="Voltar" disabled><svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>
              <div class="latex-studio-ex-crumbs" id="library-ex-crumbs"></div>
              <div class="latex-studio-ex-actions">
                ${navButton("library-ex-new", "Novo documento em branco", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 12v6M9 15h6")}
                ${navButton("library-ex-folder", "Nova pasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 11v6M9 14h6")}
                ${navButton("library-ex-import", "Importar JSON", "M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3")}
              </div>
            </div>
            <div class="latex-studio-ex-grid" id="library-ex-grid"></div>
            <div class="latex-studio-ex-foot">
              <span id="library-ex-count"></span>
              <span class="latex-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
            </div>
          </div>
        </section>
        <div class="latex-studio-ex-ctx" id="library-ex-ctx" role="menu"></div>`;
      document.body.appendChild(el);
      this.el = el;
      this.bindWindow();
    },

    $(id) { return this.el?.querySelector(`#${this.prefix}-${id}`); },

    async show() {
      this.mount();
      this.open = true;
      this.$("win").classList.add("open");
      this.syncHeaderButton();
      await this.refresh();
      this.$("shell").focus({ preventScroll: true });
    },

    hide() {
      this.open = false;
      this.$("win")?.classList.remove("open");
      this.closeCtx();
      this.syncHeaderButton();
    },

    toggle() { return this.open ? this.hide() : this.show(); },

    syncHeaderButton() {
      const btn = document.getElementById("header-library-btn");
      if (btn) btn.dataset.active = String(this.open);
    },

    async loadPapers() {
      return DB.available ? await DB.getAllPapers() : (APP.currentPaper ? [APP.currentPaper] : []);
    },

    async refresh() {
      if (!this.open) return;
      const known = new Set(this.papers.map(p => p.paper_id));
      const papers = await this.loadPapers();
      const left = new Set(papers.map(p => p.paper_id));
      await Promise.all([...known].filter(id => !left.has(id)).map(id => this.vanish(id)));
      this.papers = papers;
      if (this.pendingFolder !== null) {
        const added = this.papers.filter(p => !known.has(p.paper_id));
        if (added.length) {
          const store = this.readStore();
          added.forEach(p => { store.placement[p.paper_id] = this.pendingFolder; });
          this.writeStore(store);
          this.pendingFolder = null;
        }
      }
      this.render();
    },

    title(paper) { return paper.meta?.title || paper.paper_id; },

    fileTile(p) {
      return {
        id: p.paper_id,
        name: this.title(p),
        icon: docSvg(),
        extra: APP.currentPaper?.paper_id === p.paper_id ? " is-open" : "",
        tip: [this.title(p), (p.meta?.authors || []).join(", "), p.meta?.year].filter(Boolean).join(" · ")
      };
    },

    emptyText() { return `${this.cwd ? "Pasta vazia." : "Sua biblioteca está vazia."} Botão direito para criar ou importar.`; },

    listEntries(cwd) {
      const store = this.readStore();
      const prefix = cwd ? `${cwd}/` : "";
      const folders = new Set();
      store.folders.forEach(f => {
        if (f.startsWith(prefix) && f.length > prefix.length) folders.add(f.slice(prefix.length).split("/")[0]);
      });
      const cmp = (a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });
      return {
        folders: [...folders].sort(cmp).map(name => ({ id: prefix + name, name })),
        files: this.papers.filter(p => (store.placement[p.paper_id] || "") === cwd)
          .sort((a, b) => cmp(this.title(a), this.title(b)))
      };
    },

    render() {
      const grid = this.$("grid");
      const crumbsEl = this.$("crumbs");
      if (!grid || !crumbsEl) return;

      const segs = this.cwd ? this.cwd.split("/") : [];
      const crumbs = [{ name: this.rootName, path: "" }, ...segs.map((s, i) => ({ name: s, path: segs.slice(0, i + 1).join("/") }))];
      this.$("back").disabled = !segs.length;
      crumbsEl.innerHTML = crumbs.map((c, i) =>
        `${i ? '<span class="latex-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="latex-studio-ex-crumb${i === crumbs.length - 1 ? " is-current" : ""}" data-crumb="${esc(c.path)}">${esc(c.name)}</button>`
      ).join("");
      crumbsEl.querySelectorAll("[data-crumb]").forEach((btn, i) => {
        if (i === crumbs.length - 1) return;
        btn.addEventListener("click", () => this.enter(btn.dataset.crumb));
        this.bindDropTarget(btn, btn.dataset.crumb);
      });

      const { folders, files } = this.listEntries(this.cwd);
      const now = Date.now();
      const ids = [...folders.map(f => f.id), ...files.map(f => this.fileTile(f).id)];
      if (!this.seen || this.seen.cwd !== this.cwd) this.seen = { cwd: this.cwd, ids: new Set(ids), born: {} };
      ids.forEach(id => { if (!this.seen.ids.has(id)) this.seen.born[id] = now; });
      this.seen.ids = new Set(ids);
      const born = this.seen.born;
      const is = (ref, kind, id) => ref && ref.kind === kind && ref.id === id;
      const tile = (kind, id, name, icon, extra = "", tip = name) => {
        const renaming = is(this.renaming, kind, id);
        return `<div class="latex-studio-ex-tile${is(this.selected, kind, id) ? " is-selected" : ""}${now - born[id] < 400 ? " is-new" : ""}${extra}" data-kind="${kind}" data-id="${esc(id)}" ${renaming ? "" : 'draggable="true"'} title="${esc(tip)}">
          <div class="latex-studio-ex-icon">${icon}</div>
          ${renaming
            ? `<input type="text" class="latex-studio-ex-rename-inp" value="${esc(name)}" />`
            : `<div class="latex-studio-ex-label">${esc(name)}</div>`}
        </div>`;
      };
      grid.innerHTML = folders.map(f => tile("folder", f.id, f.name, this.folderSvg())).join("") +
        files.map(file => {
          const t = this.fileTile(file);
          return tile("file", t.id, t.name, t.icon, t.extra, t.tip);
        }).join("") ||
        `<div class="latex-studio-ex-empty">${esc(this.emptyText())}</div>`;
      grid.querySelectorAll(".latex-studio-ex-tile").forEach(t => this.bindTile(t));

      const parts = [];
      if (folders.length) parts.push(`${folders.length} ${folders.length === 1 ? "pasta" : "pastas"}`);
      if (files.length) parts.push(`${files.length} ${this.fileWords[files.length === 1 ? 0 : 1]}`);
      this.$("count").textContent = parts.join(" · ") || "0 itens";
    },

    // Anima o item sumindo antes de ele sair da lista.
    vanish(id) {
      const tile = [...(this.$("grid")?.querySelectorAll(".latex-studio-ex-tile") || [])].find(t => t.dataset.id === id);
      if (!tile) return Promise.resolve();
      tile.classList.add("is-leaving");
      return new Promise(resolve => setTimeout(resolve, 240));
    },

    enter(path) {
      this.cwd = path;
      this.selected = null;
      this.renaming = null;
      this.render();
    },

    bindTile(tile) {
      const { kind, id } = tile.dataset;
      const ren = this.renaming;
      if (ren && ren.kind === kind && ren.id === id) {
        const inp = tile.querySelector(".latex-studio-ex-rename-inp");
        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          this.commitRename(kind, id, inp.value, commit);
        };
        ["pointerdown", "click", "dblclick", "contextmenu"].forEach(ev => inp.addEventListener(ev, e => e.stopPropagation()));
        inp.addEventListener("keydown", e => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); finish(true); }
          else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        });
        inp.addEventListener("blur", () => finish(true));
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        return;
      }

      tile.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (Date.now() < this.suppressClickUntil) return;
        this.closeCtx();
        this.selected = { kind, id };
        // marca sem redesenhar, para o duplo clique chegar ao mesmo elemento
        this.$("grid").querySelectorAll(".latex-studio-ex-tile").forEach(t => t.classList.toggle("is-selected", t === tile));
      });
      tile.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        this.openItem(kind, id);
      });
      tile.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (Date.now() - this.ctxOpenedAt < 600) return;
        this.openItemMenu(kind, id, ev.clientX, ev.clientY);
      });
      let touchTimer = null, tx = 0, ty = 0;
      tile.addEventListener("pointerdown", (ev) => {
        if (ev.pointerType === "mouse") return;
        tx = ev.clientX; ty = ev.clientY;
        clearTimeout(touchTimer);
        touchTimer = setTimeout(() => {
          this.suppressClickUntil = Date.now() + 600;
          this.openItemMenu(kind, id, tx, ty);
        }, 550);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(n => tile.addEventListener(n, () => clearTimeout(touchTimer)));
      tile.addEventListener("pointermove", (ev) => {
        if (Math.abs(ev.clientX - tx) > 10 || Math.abs(ev.clientY - ty) > 10) clearTimeout(touchTimer);
      });
      tile.addEventListener("dragstart", (ev) => {
        this.dragging = { kind, id };
        tile.classList.add("is-dragging");
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("application/x-paperdash-library", id); // Firefox exige dados no arrasto
      });
      tile.addEventListener("dragend", () => {
        this.dragging = null;
        tile.classList.remove("is-dragging");
        this.el.querySelectorAll(".is-drop-target").forEach(e => e.classList.remove("is-drop-target"));
      });
      if (kind === "folder") this.bindDropTarget(tile, id);
    },

    bindDropTarget(el, target) {
      el.addEventListener("dragover", (ev) => {
        const d = this.dragging;
        if (!d || (d.kind === "folder" && inside(target, d.id))) return;
        ev.preventDefault();
        el.classList.add("is-drop-target");
      });
      el.addEventListener("dragleave", (ev) => {
        if (!el.contains(ev.relatedTarget)) el.classList.remove("is-drop-target");
      });
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove("is-drop-target");
        const d = this.dragging;
        this.dragging = null;
        if (d) this.moveItem(d.kind, d.id, target);
      });
    },

    // Renomeia/move uma pasta junto com tudo o que está dentro dela.
    relocateFolder(from, to) {
      const store = this.readStore();
      store.folders = [...new Set(store.folders.map(f => moved(f, from, to)))];
      Object.keys(store.placement).forEach(k => { store.placement[k] = moved(store.placement[k], from, to); });
      this.writeStore(store);
    },

    moveItem(kind, id, target) {
      if (kind === "file") {
        const store = this.readStore();
        store.placement[id] = target;
        this.writeStore(store);
      } else {
        const next = target ? `${target}/${baseOf(id)}` : baseOf(id);
        if (next === id) return;
        if (this.readStore().folders.includes(next)) return showToast(`Já existe a pasta "${baseOf(id)}" no destino.`, "warning");
        this.relocateFolder(id, next);
      }
      this.selected = null;
      this.render();
    },

    async openItem(kind, id) {
      if (kind === "folder") return this.enter(id);
      await selectPaperFromLibrary(id);
      if (window.innerWidth <= 640) this.hide(); else this.render();
    },

    async commitRename(kind, id, rawName, commit) {
      this.renaming = null;
      const clean = String(rawName || "").trim().replace(/[\\/]/g, "");
      if (!commit || !clean) return this.render();
      if (kind === "folder") {
        const parent = dirOf(id);
        const next = parent ? `${parent}/${clean}` : clean;
        if (next !== id && this.readStore().folders.includes(next)) showToast(`Já existe a pasta "${clean}".`, "warning");
        else if (next !== id) this.relocateFolder(id, next);
        return this.render();
      }
      const current = APP.currentPaper?.paper_id === id;
      const paper = current ? APP.currentPaper : this.papers.find(p => p.paper_id === id);
      if (paper && clean !== this.title(paper)) {
        paper.meta = { ...(paper.meta || {}), title: clean };
        if (DB.available) await DB.savePaper(paper);
        if (current) renderHeader();
      }
      return this.refresh();
    },

    createFolder() {
      const store = this.readStore();
      const prefix = this.cwd ? `${this.cwd}/` : "";
      let n = 1;
      while (store.folders.includes(`${prefix}pasta_${n}`)) n++;
      const path = `${prefix}pasta_${n}`;
      store.folders.push(path);
      this.writeStore(store);
      this.selected = this.renaming = { kind: "folder", id: path };
      this.render();
    },

    async createDocument() {
      this.pendingFolder = this.cwd;
      await createBlankProject();
      await this.refresh();
    },

    importDocument() {
      this.pendingFolder = this.cwd;
      openImportModal();
    },

    async deleteItem(kind, id) {
      if (kind === "file") {
        const paper = this.papers.find(p => p.paper_id === id);
        return confirmDeletePaper(id, paper ? this.title(paper) : id);
      }
      // Excluir pasta nunca apaga documentos: o conteúdo sobe para a pasta de cima.
      await this.vanish(id);
      const store = this.readStore();
      const parent = dirOf(id);
      store.folders = store.folders.filter(f => !inside(f, id));
      Object.keys(store.placement).forEach(k => { if (inside(store.placement[k], id)) store.placement[k] = parent; });
      this.writeStore(store);
      this.selected = null;
      this.render();
      showToast("Pasta excluída. Os documentos dela foram para a pasta de cima.", "info");
    },

    openCtx(x, y, items) {
      const ctx = this.$("ctx");
      ctx.innerHTML = items.map((it, i) => it.sep
        ? `<div class="latex-studio-ex-ctx-sep"></div>`
        : `<button type="button" class="latex-studio-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-ctx-idx="${i}">${esc(it.label)}</button>`
      ).join("");
      ctx.querySelectorAll("[data-ctx-idx]").forEach(btn => btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const it = items[Number(btn.dataset.ctxIdx)];
        this.closeCtx();
        it.onClick();
      }));
      ctx.classList.add("open");
      this.ctxOpenedAt = Date.now();
      ctx.style.left = `${Math.max(8, Math.min(window.innerWidth - ctx.offsetWidth - 8, Math.round(x)))}px`;
      ctx.style.top = `${Math.max(8, Math.min(window.innerHeight - ctx.offsetHeight - 8, Math.round(y)))}px`;
    },

    closeCtx() {
      const ctx = this.$("ctx");
      if (ctx) { ctx.classList.remove("open"); ctx.innerHTML = ""; }
    },

    openItemMenu(kind, id, x, y) {
      this.selected = { kind, id };
      this.render();
      this.openCtx(x, y, [
        { label: "Abrir", onClick: () => this.openItem(kind, id) },
        { label: "Renomear", onClick: () => { this.renaming = { kind, id }; this.render(); } },
        { sep: true },
        { label: "Excluir", danger: true, onClick: () => this.deleteItem(kind, id) }
      ]);
    },

    bgMenu() {
      return [
        { label: "Novo documento em branco", onClick: () => this.createDocument() },
        { label: "Nova pasta", onClick: () => this.createFolder() },
        { sep: true },
        { label: "Importar JSON…", onClick: () => this.importDocument() },
        { label: "Abrir Tutorial", onClick: () => { this.pendingFolder = this.cwd; loadTutorial(); } },
        { label: "Backup em pasta", onClick: () => GDriveSync.openModal() }
      ];
    },

    bindWindow() {
      const win = this.$("win");
      const head = this.$("head");

      this.$("close").addEventListener("click", () => this.hide());
      this.$("new").addEventListener("click", () => this.createDocument());
      this.$("folder").addEventListener("click", () => this.createFolder());
      this.$("import").addEventListener("click", () => this.importDocument());

      let drag = null;
      head.addEventListener("pointerdown", (ev) => {
        if (ev.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        drag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
        try { head.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
      });
      head.addEventListener("pointermove", (ev) => {
        if (!drag) return;
        win.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - drag.dx))}px`;
        win.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - drag.dy))}px`;
      });
      ["pointerup", "pointercancel"].forEach(n => head.addEventListener(n, () => { drag = null; }));
      this.bindContent();
    },

    bindContent() {
      const grid = this.$("grid");
      this.$("back").addEventListener("click", () => this.enter(dirOf(this.cwd)));

      grid.addEventListener("click", () => {
        this.closeCtx();
        this.selected = null;
        grid.querySelectorAll(".is-selected").forEach(t => t.classList.remove("is-selected"));
      });
      grid.addEventListener("contextmenu", (ev) => {
        if (ev.target.closest(".latex-studio-ex-tile")) return;
        ev.preventDefault();
        this.openCtx(ev.clientX, ev.clientY, this.bgMenu());
      });
      if (!Object.prototype.hasOwnProperty.call(this, "outsideBound")) {
        this.outsideBound = true;
        document.addEventListener("pointerdown", (ev) => {
          if (!ev.target.closest?.(`#${this.prefix}-ctx`)) this.closeCtx();
        });
      }

      this.$("shell").addEventListener("keydown", (ev) => {
        if (this.renaming || ev.target.closest("button, input")) return;
        const sel = this.selected;
        if (ev.key === "F2" && sel) { this.renaming = sel; this.render(); }
        else if (ev.key === "Delete" && sel) this.deleteItem(sel.kind, sel.id);
        else if (ev.key === "Enter" && sel) this.openItem(sel.kind, sel.id);
        else if (ev.key === "Backspace" && this.cwd) this.enter(dirOf(this.cwd));
        else if (ev.key === "Escape") this.hide();
        else return;
        ev.preventDefault();
        ev.stopPropagation();
      });
    }
  };

  root.LibraryExplorer = LibraryExplorer;
})(window);
