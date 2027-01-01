// Arquivos do Quadro: a mesma janela com pastas dos outros módulos (classes .md-studio-files-* e .md-studio-ex-*).
// O índice (nomes, pastas e qual está aberto) fica em KanbanIndex, no js/modulos/quadro/projeto.js; cada quadro é um registro próprio no banco.
(() => {
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });

  /* ---------- os quadros ---------- */
  Object.assign(KanbanBoard, {
    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      item: async (f, path) => ({ path, name: `${DiskFolders.safeName(f.name)}.json`, data: JSON.stringify(KanbanBoard.buildBoardFile(await KanbanBoard.readKanbanFile(f.id)), null, 2) }),
      current() { return this.item(KanbanIndex.read().files.find(f => f.id === KanbanBoard.getKanbanId()), []); },
      all() { const index = KanbanIndex.read(); return Promise.all(index.files.map(f => this.item(f, DiskFolders.chain(index.folders, f.folderId)))); },
      async open(file) {
        const [id] = await KanbanBoard.importKanbanFile(file);
        if (id) await KanbanBoard.openKanbanFile(id);
      }
    },

    // O quadro é gravado sozinho a cada mudança. O Ctrl+S grava já e, na primeira vez, pede o nome no gerenciador
    async saveKanbanFile() {
      if (!this.kanban) return;
      const modal = document.getElementById("kanban-card-modal");
      if (modal && !modal.classList.contains("hidden")) {
        if (this.descFullscreenOpen) this.closeDescFullscreen();
        this.saveCardModal();
        if (!modal.classList.contains("hidden") && this.editingCardId) return; // o cartão está sem título: o aviso já apareceu
      }
      this.scheduleSave();
      if (!(await this.flushKanbanSave())) return showToast("Não foi possível salvar o quadro neste navegador. Exporte em JSON para não perder.", "error");
      const index = KanbanIndex.read(), file = index.files.find(f => f.id === this.kanban.kanban_id);
      if (!file) return;
      if (file.named) {
        showToast(`"${file.name}" salvo.`, "success");
        return Files.render();
      }
      file.named = true;
      KanbanIndex.write(index);
      await Files.reveal(file.id, true);
    },

    async openKanbanFile(id) {
      const index = KanbanIndex.read();
      if (!index.files.some(f => f.id === id) || (this.kanban?.kanban_id === id && index.current === id)) return;
      await this.flushKanbanSave();
      index.current = id;
      KanbanIndex.write(index);
      await this.loadForCurrentContext();
    },

    async readKanbanFile(id) {
      return (await KanbanIndex.record(id)) || this.createDefaultKanban(id);
    },

    // Um quadro novo no índice; `record` traz o conteúdo (cópia ou importação)
    async addKanbanFile(name, folderId = null, record = null) {
      const id = `${KanbanIndex.base()}#${this.genId("k")}`;
      const kanban = this.normalizeRecord(record && JSON.parse(JSON.stringify(record)), id);
      kanban.updated_at = new Date().toISOString();
      await KanbanIndex.store(id, kanban);
      const index = KanbanIndex.read();
      index.files.push({ id, name: KanbanIndex.freeName(index, name), folderId, named: true });
      KanbanIndex.write(index);
      return id;
    },

    // O que readBoardFiles leu vira arquivos novos, com as pastas que trouxe
    async addKanbanFiles({ files, folders }, folderId = null) {
      const index = KanbanIndex.read(), folderIds = new Map(folders.map(f => [f.id, this.genId("p")]));
      index.folders.push(...folders.map(f => ({ id: folderIds.get(f.id), name: f.name, parentId: (f.parentId !== f.id && folderIds.get(f.parentId)) || folderId })));
      KanbanIndex.write(index);
      const ids = [];
      let currentId = null;
      for (const f of files) {
        const id = await this.addKanbanFile(f.name, folderIds.get(f.folderId) || folderId, f.board);
        ids.push(id);
        if (f.current) currentId = id;
      }
      return { ids, currentId: currentId || ids[0] };
    },

    async duplicateKanbanFile(id) {
      const file = KanbanIndex.read().files.find(f => f.id === id);
      if (!file) return;
      let record;
      try {
        record = await this.readKanbanFile(id);
      } catch (err) {
        showToast(`"${file.name}" não foi copiado. ${err.message}`, "error");
        return;
      }
      return this.addKanbanFile(`${file.name} (cópia)`, file.folderId, record);
    },

    async deleteKanbanFiles(ids) {
      const gone = new Set(ids), wasOpen = gone.has(this.getKanbanId());
      await this.flushKanbanSave();
      const index = KanbanIndex.read();
      index.files = index.files.filter(f => !gone.has(f.id));
      for (const id of gone) {
        delete APP.kanbanMemory[id];
        if (DB.available) await DB.deleteKanban(id).catch(() => showToast("Não foi possível excluir o quadro.", "error"));
      }
      // Sempre há um quadro: excluído o último, começa outro em branco
      if (!index.files.length) index.files.push({ id: KanbanIndex.base(), name: "Quadro", folderId: null });
      if (gone.has(index.current)) index.current = index.files[0].id;
      KanbanIndex.write(index);
      if (wasOpen) {
        this.kanban = null;
        await this.loadForCurrentContext();
      }
    },

    // Um JSON vira quadro novo, ou vários, se for um backup com vários. O que está aberto não muda. Devolve os ids
    async importKanbanFile(file, folderId = null) {
      try {
        const { ids } = await this.addKanbanFiles(this.readBoardFiles(await file.text(), file.name.replace(/\.json$/i, "")), folderId);
        showToast(ids.length === 1 ? `Quadro importado de "${file.name}".` : `${ids.length} quadros importados de "${file.name}".`, "success");
        return ids;
      } catch (err) {
        showToast(`"${file.name}": ${err.message}`, "error");
        return [];
      }
    },

    async downloadKanbanFile(id) {
      let record;
      try {
        record = await this.readKanbanFile(id);
      } catch (err) {
        showToast(`O quadro não foi baixado. ${err.message}`, "error");
        return;
      }
      this.exportBoard(record);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s" || APP.activeTab !== "quadro") return;
    e.preventDefault();
    if (!e.repeat) KanbanBoard.saveKanbanFile();
  }, true);

  /* ---------- a janela ---------- */
  const Files = {
    open: false,
    folderId: null,
    selected: null, // "quadro:<id>" ou "folder:<id>"
    renaming: null,
    scope: null,    // documento a que a pasta aberta pertence
    geometry: readJSON("paperdash-quadro-files-win", {}),
    el: null,

    saveGeometry() { localStorage.setItem("paperdash-quadro-files-win", JSON.stringify(this.geometry)); },
    split(key) { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; },

    // Cria a janela dentro do Quadro (chamada a cada renderWorkspace)
    mount(root) {
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      root.insertAdjacentHTML("beforeend", `
        <section id="kanban-files-win" class="md-studio-files-win${this.open ? " open" : ""}" role="dialog" aria-label="Gerenciador de arquivos do Quadro">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">Quadro</span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("import", "Importar JSON", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="kanban-fx-import" accept=".json,application/json" multiple hidden>
                ${action("new", "Novo quadro", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M12 12v6M9 15h6")}
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
              </div>
            </div>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="kanban-fx-count"></span>
              <span class="md-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
            </div>
          </div>
          <div class="md-studio-ex-ctx" role="menu"></div>
        </section>`);
      this.el = root.lastElementChild;
      for (const [k, v] of Object.entries(this.geometry)) this.el.style[k] = `${v}px`;
      this.bind();
      this.render();
      this.syncButton();
      window.DiskFolders?.attach("quadro", this.el, this.el.querySelector(".md-studio-ex-shell"));
    },

    syncButton() { document.getElementById("kanban-files-fab")?.setAttribute("aria-expanded", String(this.open)); },

    async toggle(force) {
      this.open = force ?? !this.open;
      this.el?.classList.toggle("open", this.open);
      this.closeMenu();
      this.syncButton();
      if (!this.open) return;
      await KanbanIndex.adoptLost();
      this.render();
    },

    path(index) {
      const path = [];
      for (let f = index.folders.find((i) => i.id === this.folderId); f; f = index.folders.find((i) => i.id === f.parentId)) path.unshift(f);
      return [{ id: null, name: "Quadros" }, ...path];
    },

    render() {
      if (!this.el?.isConnected) return;
      const esc = (s) => escapeHtml(String(s)), index = KanbanIndex.read();
      if (this.scope !== KanbanIndex.base()) {
        this.scope = KanbanIndex.base();
        this.folderId = this.selected = this.renaming = null;
      }
      if (this.folderId && !index.folders.some((f) => f.id === this.folderId)) this.folderId = null;
      const path = this.path(index), here = (id) => (id || null) === this.folderId;
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = path.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-folder="${esc(c.id || "")}">${esc(c.name)}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folderId;
      const items = [
        ...index.folders.filter((f) => here(f.parentId)).sort(byName).map((f) => ({ kind: "folder", ...f })),
        ...index.files.filter((f) => here(f.folderId)).sort(byName).map((f) => ({ kind: "quadro", ...f }))
      ];
      const grid = this.el.querySelector(".md-studio-ex-grid");
      grid.innerHTML = items.length ? items.map((it) => {
        const key = `${it.kind}:${it.id}`;
        return `<div class="md-studio-ex-tile${this.selected === key ? " is-selected" : ""}${it.kind === "quadro" && it.id === index.current ? " is-open" : ""}" data-key="${esc(key)}" draggable="${this.renaming !== key}" title="${esc(it.name)}">
          <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : FileIcons.svg("quadro")}</div>
          ${this.renaming === key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
        </div>`;
      }).join("") : `<div class="md-studio-ex-empty">Pasta vazia. Use os botões acima para criar um quadro ou uma pasta.</div>`;
      window.PDFileFx.enter("quadro", `${this.scope}/${this.folderId || ""}`, grid);
      this.el.querySelector(".kanban-fx-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
      const input = this.el.querySelector(".md-studio-ex-rename-inp");
      if (!input) return;
      input.focus();
      input.select();
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") this.finishRename(input.value);
        else if (e.key === "Escape") this.finishRename(null);
      });
      input.addEventListener("blur", () => this.finishRename(input.value));
    },

    // Marca a seleção sem redesenhar, para o duplo clique cair no mesmo elemento
    select(key) {
      this.selected = key;
      this.el.querySelectorAll(".md-studio-ex-tile").forEach((t) => t.classList.toggle("is-selected", t.dataset.key === key));
    },

    finishRename(value) {
      const key = this.renaming;
      if (!key) return;
      this.renaming = null;
      const [kind, id] = this.split(key), name = value?.trim(), index = KanbanIndex.read();
      const item = (kind === "folder" ? index.folders : index.files).find((i) => i.id === id);
      if (name && item) {
        item.name = name;
        if (kind === "quadro") item.named = true;
        KanbanIndex.write(index);
      }
      this.render();
    },

    async openItem(key, closeAfter) {
      const [kind, id] = this.split(key);
      if (kind === "folder") {
        this.folderId = id;
        this.selected = null;
      } else {
        await KanbanBoard.openKanbanFile(id);
        if (closeAfter) return this.toggle(false);
      }
      this.render();
    },

    vanish(key, done) {
      window.PDFileFx.leave(this.el.querySelector(".md-studio-ex-grid"), key, done);
    },

    // Janela de confirmação do app; Enter confirma, Tab leva ao Cancelar
    confirm(message, onYes) {
      const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn");
      if (!text || !btn) return;
      text.textContent = message;
      btn.onclick = () => {
        closeModal("confirm-modal");
        onYes();
      };
      openModal("confirm-modal");
      btn.focus();
    },

    remove(key) {
      const [kind, id] = this.split(key), index = KanbanIndex.read();
      if (kind === "quadro") {
        const file = index.files.find((f) => f.id === id);
        if (file) this.confirm(`Excluir o quadro "${file.name}"? Isso não pode ser desfeito.`, () => this.vanish(key, async () => {
          await KanbanBoard.deleteKanbanFiles([id]);
          this.selected = null;
          this.render();
        }));
        return;
      }
      const folder = index.folders.find((f) => f.id === id);
      if (!folder) return;
      const ids = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        index.folders.forEach((f) => { if (!ids.has(f.id) && ids.has(f.parentId)) { ids.add(f.id); grew = true; } });
      }
      const inside = index.files.filter((f) => ids.has(f.folderId)).map((f) => f.id);
      const erase = () => this.vanish(key, async () => {
        const fresh = KanbanIndex.read();
        fresh.folders = fresh.folders.filter((f) => !ids.has(f.id));
        KanbanIndex.write(fresh);
        if (inside.length) await KanbanBoard.deleteKanbanFiles(inside);
        this.selected = null;
        this.render();
      });
      if (!inside.length) return erase(); // vazia: não há o que perder
      this.confirm(`Excluir a pasta "${folder.name}" e tudo que está dentro dela (${inside.length} ${inside.length === 1 ? "quadro" : "quadros"})? Isso não pode ser desfeito.`, erase);
    },

    move(key, folderId) {
      const [kind, id] = this.split(key), index = KanbanIndex.read();
      if (kind === "quadro") {
        const file = index.files.find((f) => f.id === id);
        if (file) file.folderId = folderId;
      } else {
        // Uma pasta não pode ir para dentro dela mesma
        for (let f = index.folders.find((i) => i.id === folderId); f; f = index.folders.find((i) => i.id === f.parentId)) {
          if (f.id === id) return;
        }
        const folder = index.folders.find((f) => f.id === id);
        if (folder) folder.parentId = folderId;
      }
      KanbanIndex.write(index);
      this.render();
    },

    async create(kind) {
      let id;
      if (kind === "folder") {
        const index = KanbanIndex.read();
        id = KanbanBoard.genId("p");
        index.folders.push({ id, name: "Nova pasta", parentId: this.folderId });
        KanbanIndex.write(index);
      } else {
        id = await KanbanBoard.addKanbanFile("Quadro", this.folderId);
        await KanbanBoard.openKanbanFile(id);
      }
      this.selected = this.renaming = `${kind}:${id}`;
      this.render();
    },

    closeMenu() { this.el?.querySelector(".md-studio-ex-ctx")?.classList.remove("open"); },

    openMenu(x, y, key) {
      const menu = this.el.querySelector(".md-studio-ex-ctx");
      const id = key?.startsWith("quadro:") ? key.slice(7) : null;
      const items = key
        ? [["Abrir", () => this.openItem(key)], ["Renomear", () => { this.renaming = key; this.render(); }],
          ...(id ? [["Criar cópia", async () => { await KanbanBoard.duplicateKanbanFile(id); this.render(); }], ["Baixar JSON", () => KanbanBoard.downloadKanbanFile(id)]] : []),
          ["Excluir", () => this.remove(key), true]]
        : [["Novo quadro", () => this.create("quadro")], ["Nova pasta", () => this.create("folder")]];
      menu.innerHTML = items.map(([label, , danger], i) =>
        `<button type="button" class="md-studio-ex-ctx-btn${danger ? " is-danger" : ""}" data-i="${i}" role="menuitem">${label}</button>`).join("");
      menu.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
        this.closeMenu();
        items[+b.dataset.i][1]();
      }));
      menu.classList.add("open");
      // A janela pode criar um bloco de referência próprio para "fixed": corrige pela posição real
      menu.style.left = menu.style.top = "0px";
      const origin = menu.getBoundingClientRect();
      menu.style.left = `${Math.min(x, window.innerWidth - origin.width - 8) - origin.left}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - origin.height - 8) - origin.top}px`;
    },

    async importFiles(files) {
      for (const file of files) {
        const ids = await KanbanBoard.importKanbanFile(file, this.folderId);
        if (ids.length) this.selected = `quadro:${ids[0]}`;
      }
      this.render();
    },

    // Abre a janela na pasta de um quadro, com ele selecionado; naming: já com o nome pronto para escrever
    async reveal(id, naming = false) {
      await this.toggle(true);
      const file = KanbanIndex.read().files.find((f) => f.id === id);
      if (!file) return;
      this.scope = KanbanIndex.base();
      this.folderId = file.folderId || null;
      this.selected = `quadro:${id}`;
      this.renaming = naming ? this.selected : null;
      this.render();
    },

    bind() {
      const win = this.el, head = win.querySelector(".md-studio-files-head"), grid = win.querySelector(".md-studio-ex-grid");

      win.addEventListener("click", (e) => {
        e.stopPropagation();
        const fx = e.target.closest("[data-fx]")?.dataset.fx;
        const crumb = e.target.closest("[data-folder]"), tile = e.target.closest(".md-studio-ex-tile");
        if (!e.target.closest(".md-studio-ex-ctx")) this.closeMenu();
        if (fx === "close") this.toggle(false);
        else if (fx === "import") win.querySelector(".kanban-fx-import").click();
        else if (fx === "new") this.create("quadro");
        else if (fx === "newfolder") this.create("folder");
        else if (fx === "back") { this.folderId = this.path(KanbanIndex.read()).at(-2)?.id ?? null; this.render(); }
        else if (crumb) { this.folderId = crumb.dataset.folder || null; this.render(); }
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      win.addEventListener("change", async (e) => {
        if (!e.target.classList.contains("kanban-fx-import")) return;
        const files = [...e.target.files];
        e.target.value = "";
        await this.importFiles(files);
      });
      win.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) this.openItem(tile.dataset.key, !(e.ctrlKey || e.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      grid.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        this.select(key);
        this.openMenu(e.clientX, e.clientY, key);
      });
      // Teclas dentro da janela não mexem nas listas e nos cartões
      win.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) return;
        if (e.key === "Escape") this.toggle(false);
        else if (!this.selected) return;
        else if (e.key === "Delete") this.remove(this.selected);
        else if (e.key === "F2") { this.renaming = this.selected; this.render(); }
        else if (e.key === "Enter" && !e.target.closest("button")) this.openItem(this.selected);
      });

      // Arrastar arquivos para pastas (ou para o caminho, no topo)
      let dragged = null;
      const dropFolder = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile && tile.dataset.key !== dragged) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-folder]");
        return crumb ? { el: crumb, id: crumb.dataset.folder || null } : null;
      };
      const clearDrop = () => win.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      win.addEventListener("dragstart", (e) => {
        dragged = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        if (dragged) e.dataTransfer.setData("text/plain", dragged);
      });
      win.addEventListener("dragover", (e) => {
        e.stopPropagation();
        if (!dragged && e.dataTransfer.types.includes("Files")) return e.preventDefault(); // JSON vindo de fora
        const target = dragged && dropFolder(e);
        clearDrop();
        if (!target) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      win.addEventListener("drop", (e) => {
        e.stopPropagation();
        if (!dragged && e.dataTransfer.files.length) {
          e.preventDefault();
          return this.importFiles([...e.dataTransfer.files].filter((f) => /\.json$/i.test(f.name)));
        }
        const target = dragged && dropFolder(e);
        clearDrop();
        if (!target) return;
        e.preventDefault();
        this.move(dragged, target.id);
        dragged = null;
      });
      win.addEventListener("dragend", () => { dragged = null; clearDrop(); });

      // Mover pela barra de título
      let grab = null;
      head.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        head.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      head.addEventListener("pointermove", (e) => {
        if (!grab) return;
        this.geometry.left = Math.round(Math.max(0, Math.min(window.innerWidth - 80, e.clientX - grab.dx)));
        this.geometry.top = Math.round(Math.max(0, Math.min(window.innerHeight - 40, e.clientY - grab.dy)));
        win.style.left = `${this.geometry.left}px`;
        win.style.top = `${this.geometry.top}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; this.saveGeometry(); });

      // Guarda o tamanho escolhido pelo canto da janela
      new ResizeObserver(() => {
        if (!win.offsetWidth) return;
        this.geometry.width = win.offsetWidth;
        this.geometry.height = win.offsetHeight;
        this.saveGeometry();
      }).observe(win);
    }
  };

  // Clique fora do menu do botão direito fecha o menu
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest?.(".md-studio-ex-ctx")) Files.closeMenu();
  }, true);

  window.KanbanFiles = Files;
})();
