// Arquivos da Lousa: a mesma janela com pastas dos outros módulos (classes .md-studio-files-* e .md-studio-ex-*).
// O índice (nomes, pastas e qual está aberta) fica em BoardIndex, no js/modulos/lousa/projeto.js; cada lousa é um registro próprio no banco.
(() => {
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });

  /* ---------- as lousas ---------- */
  Object.assign(BoardEditor, {
    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      item: async (f, path) => ({ path, name: `${DiskFolders.safeName(f.name)}.json`, data: JSON.stringify(await BoardEditor.boardFilePayload(f.id), null, 2) }),
      current() { return this.item(BoardIndex.read().files.find(f => f.id === BoardEditor.getBoardId()), []); },
      all() { const index = BoardIndex.read(); return Promise.all(index.files.map(f => this.item(f, DiskFolders.chain(index.folders, f.folderId)))); },
      async open(file) {
        const id = await BoardEditor.importBoardFile(file);
        if (id) await BoardEditor.openBoardFile(id);
      }
    },

    // Termina o que estiver no meio (texto, grupo aberto, forma sendo criada) e grava
    async leaveBoardFile() {
      if (this.editingNodeId) this.commitNodeEdit(this.editingNodeId);
      document.getElementById("board-arrow-tail-editor")?.blur();
      this.closeRadialMenu();
      if (this._customShapeDraft) this.cancelCustomShapeCreation();
      if (this._groupStack?.length) this.exitCppGroupLevel(0);
      await this.flushBoardSave();
    },

    async openBoardFile(id) {
      const index = BoardIndex.read();
      if (!index.files.some(f => f.id === id) || (this.board?.board_id === id && index.current === id)) return;
      await this.leaveBoardFile();
      if (!this._followingLink) this._linkTrail = []; // aberta pela janela de arquivos: o Voltar dos links não vale mais
      index.current = id;
      BoardIndex.write(index);
      await this.loadForCurrentContext();
    },

    async readBoardFile(id) {
      if (this.board?.board_id === id) await this.leaveBoardFile();
      return APP.boardMemory[id] || (DB.available ? await DB.getBoard(id).catch(() => null) : null) || this.createEmptyBoard(id);
    },

    // Uma lousa nova no índice; `record` traz o conteúdo (cópia ou importação)
    async addBoardFile(name, folderId = null, record = null) {
      const base = BoardIndex.base(), index = BoardIndex.read();
      const id = `${base}#${this.genId("b")}`;
      const board = { ...this.createEmptyBoard(id), ...(record ? JSON.parse(JSON.stringify(record)) : {}), board_id: id, updated_at: new Date().toISOString() };
      APP.boardMemory[id] = board;
      if (DB.available) await DB.saveBoard(board);
      index.files.push({ id, name: BoardIndex.freeName(index, name), folderId });
      BoardIndex.write(index);
      return id;
    },

    async duplicateBoardFile(id) {
      const file = BoardIndex.read().files.find(f => f.id === id);
      if (file) return this.addBoardFile(`${file.name} (cópia)`, file.folderId, await this.readBoardFile(id));
    },

    async deleteBoardFiles(ids) {
      const gone = new Set(ids), wasOpen = gone.has(this.getBoardId());
      if (wasOpen) await this.leaveBoardFile();
      const index = BoardIndex.read();
      index.files = index.files.filter(f => !gone.has(f.id));
      for (const id of gone) {
        delete APP.boardMemory[id];
        if (DB.available) await DB.deleteBoard(id).catch(() => showToast("Não foi possível excluir a lousa.", "error"));
      }
      // Sempre há uma lousa: excluída a última, começa outra vazia
      if (!index.files.length) index.files.push({ id: BoardIndex.base(), name: "Lousa", folderId: null });
      if (gone.has(index.current)) index.current = index.files[0].id;
      BoardIndex.write(index);
      if (wasOpen) {
        this.board = null;
        await this.loadForCurrentContext();
      }
    },

    // Um JSON vira uma lousa nova: a que está aberta não é substituída
    async importBoardFile(file, folderId = null) {
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch (_) {
        showToast(`"${file.name}" não é um JSON válido.`, "error");
        return null;
      }
      const raw = parsed?.board && typeof parsed.board === "object" ? parsed.board : parsed;
      const parts = ["nodes", "arrows", "strokes", "cadShapes"];
      if (!raw || !parts.some(k => Array.isArray(raw[k]))) {
        showToast(`Nenhum conteúdo de lousa em "${file.name}".`, "error");
        return null;
      }
      for (const asset of Array.isArray(parsed.board_assets) ? parsed.board_assets : []) {
        if (!asset?.asset_id || !asset.data_url) continue;
        this.assetCache.set(asset.asset_id, asset.data_url);
        if (DB.available) await DB.saveBoardAsset({ asset_id: asset.asset_id, data_url: asset.data_url, mime: asset.mime || "image/png", created_at: asset.created_at || new Date().toISOString() });
      }
      const record = Object.fromEntries(parts.map(k => [k, Array.isArray(raw[k]) ? raw[k] : []]));
      if (Array.isArray(raw.layers) && raw.layers.length) record.layers = raw.layers;
      // Arquivos antigos não têm estes dois
      for (const k of ["animations", "cadVariables"]) if (Array.isArray(raw[k])) record[k] = raw[k];
      if (raw.viewport && typeof raw.viewport === "object") record.viewport = { panX: 120, panY: 80, zoom: 1, ...raw.viewport };
      const name = String(parsed.board_name || file.name.replace(/\.json$/i, "")).trim().slice(0, 120) || "Lousa";
      const id = await this.addBoardFile(name, folderId, record);
      showToast(`Lousa "${name}" importada.`, "success");
      return id;
    },

    // O conteúdo do .json de uma lousa, com as imagens
    async boardFilePayload(id) {
      const file = BoardIndex.read().files.find(f => f.id === id);
      const read = await this.readBoardFile(id);
      // A imagem de antes de tirar o fundo fica só neste aparelho: no arquivo, não vai nem ela nem o id dela
      const board = { ...read, nodes: (read.nodes || []).map(({ originalAssetId, ...node }) => node) };
      const payload = {
        schema_version: "paperdash_board_v1",
        exported_at: new Date().toISOString(),
        paper_title: APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id || "",
        board_name: file.name,
        board
      };
      const assets = [];
      for (const assetId of new Set((board.nodes || []).map(n => n.assetId).filter(Boolean))) {
        const rec = DB.available ? await DB.getBoardAsset(assetId).catch(() => null) : null;
        const url = rec?.data_url || this.assetCache.get(assetId);
        if (url) assets.push(rec?.data_url ? rec : { asset_id: assetId, data_url: url, mime: "image/png", created_at: payload.exported_at });
      }
      if (assets.length) payload.board_assets = assets;
      return payload;
    },

    async exportBoardFile(id) {
      const file = BoardIndex.read().files.find(f => f.id === id);
      if (!file) return;
      const payload = await this.boardFilePayload(id);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
      a.download = `${file.name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, " - ").trim() || "lousa"}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      showToast(`"${a.download}" salvo.`, "success");
    }
  });

  /* ---------- a janela ---------- */
  const Files = {
    open: false,
    folderId: null,
    selected: null, // "board:<id>" ou "folder:<id>"
    renaming: null,
    scope: null,    // documento a que a pasta aberta pertence
    geometry: readJSON("paperdash-lousa-files-win", {}),
    el: null,

    saveGeometry() { localStorage.setItem("paperdash-lousa-files-win", JSON.stringify(this.geometry)); },
    split(key) { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; },

    // Cria a janela dentro da Lousa (chamada a cada renderWorkspace)
    mount(root) {
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      root.insertAdjacentHTML("beforeend", `
        <section id="board-files-win" class="md-studio-files-win${this.open ? " open" : ""}" role="dialog" aria-label="Gerenciador de arquivos da Lousa">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">Lousa</span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("import", "Importar JSON", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="board-fx-import" accept=".json,application/json" multiple hidden>
                ${action("new", "Nova lousa", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M12 12v6M9 15h6")}
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
              </div>
            </div>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="board-fx-count"></span>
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
      window.DiskFolders?.attach("lousa", this.el, this.el.querySelector(".md-studio-ex-shell"));
    },

    syncButton() { document.getElementById("board-files-fab")?.setAttribute("aria-expanded", String(this.open)); },

    async toggle(force) {
      this.open = force ?? !this.open;
      this.el?.classList.toggle("open", this.open);
      this.closeMenu();
      this.syncButton();
      if (!this.open) return;
      await BoardIndex.adoptLost();
      this.render();
    },

    path(index) {
      const path = [];
      for (let f = index.folders.find((i) => i.id === this.folderId); f; f = index.folders.find((i) => i.id === f.parentId)) path.unshift(f);
      return [{ id: null, name: "Lousas" }, ...path];
    },

    render() {
      if (!this.el?.isConnected) return;
      const esc = (s) => escapeHtml(String(s)), index = BoardIndex.read();
      if (this.scope !== BoardIndex.base()) {
        this.scope = BoardIndex.base();
        this.folderId = this.selected = this.renaming = null;
      }
      if (this.folderId && !index.folders.some((f) => f.id === this.folderId)) this.folderId = null;
      const path = this.path(index), here = (id) => (id || null) === this.folderId;
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = path.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-folder="${esc(c.id || "")}">${esc(c.name)}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folderId;
      const items = [
        ...index.folders.filter((f) => here(f.parentId)).sort(byName).map((f) => ({ kind: "folder", ...f })),
        ...index.files.filter((f) => here(f.folderId)).sort(byName).map((f) => ({ kind: "board", ...f }))
      ];
      const grid = this.el.querySelector(".md-studio-ex-grid");
      grid.innerHTML = items.length ? items.map((it) => {
        const key = `${it.kind}:${it.id}`;
        return `<div class="md-studio-ex-tile${this.selected === key ? " is-selected" : ""}${it.kind === "board" && it.id === index.current ? " is-open" : ""}" data-key="${esc(key)}" draggable="${this.renaming !== key}" title="${esc(it.name)}">
          <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : FileIcons.svg("lousa")}</div>
          ${this.renaming === key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
        </div>`;
      }).join("") : `<div class="md-studio-ex-empty">Pasta vazia. Use os botões acima para criar uma lousa ou uma pasta.</div>`;
      window.PDFileFx.enter("board", `${this.scope}/${this.folderId || ""}`, grid);
      this.el.querySelector(".board-fx-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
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
      const [kind, id] = this.split(key), name = value?.trim(), index = BoardIndex.read();
      const item = (kind === "folder" ? index.folders : index.files).find((i) => i.id === id);
      if (name && item) {
        item.name = name;
        BoardIndex.write(index);
      }
      this.render();
    },

    async openItem(key, closeAfter) {
      const [kind, id] = this.split(key);
      if (kind === "folder") {
        this.folderId = id;
        this.selected = null;
      } else {
        await BoardEditor.openBoardFile(id);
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
      const [kind, id] = this.split(key), index = BoardIndex.read();
      if (kind === "board") {
        const file = index.files.find((f) => f.id === id);
        if (file) this.confirm(`Excluir a lousa "${file.name}"? Isso não pode ser desfeito.`, () => this.vanish(key, async () => {
          await BoardEditor.deleteBoardFiles([id]);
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
        const fresh = BoardIndex.read();
        fresh.folders = fresh.folders.filter((f) => !ids.has(f.id));
        BoardIndex.write(fresh);
        if (inside.length) await BoardEditor.deleteBoardFiles(inside);
        this.selected = null;
        this.render();
      });
      if (!inside.length) return erase(); // vazia: não há o que perder
      this.confirm(`Excluir a pasta "${folder.name}" e tudo que está dentro dela (${inside.length} ${inside.length === 1 ? "lousa" : "lousas"})? Isso não pode ser desfeito.`, erase);
    },

    move(key, folderId) {
      const [kind, id] = this.split(key), index = BoardIndex.read();
      if (kind === "board") {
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
      BoardIndex.write(index);
      this.render();
    },

    async create(kind) {
      let id;
      if (kind === "folder") {
        const index = BoardIndex.read();
        id = BoardEditor.genId("p");
        index.folders.push({ id, name: "Nova pasta", parentId: this.folderId });
        BoardIndex.write(index);
      } else {
        id = await BoardEditor.addBoardFile("Lousa", this.folderId);
        await BoardEditor.openBoardFile(id);
      }
      this.selected = this.renaming = `${kind}:${id}`;
      this.render();
    },

    closeMenu() { this.el?.querySelector(".md-studio-ex-ctx")?.classList.remove("open"); },

    openMenu(x, y, key) {
      const menu = this.el.querySelector(".md-studio-ex-ctx");
      const id = key?.startsWith("board:") ? key.slice(6) : null;
      const items = key
        ? [["Abrir", () => this.openItem(key)], ["Renomear", () => { this.renaming = key; this.render(); }],
          ...(id ? [["Criar cópia", async () => { await BoardEditor.duplicateBoardFile(id); this.render(); }], ["Baixar JSON", () => BoardEditor.exportBoardFile(id)]] : []),
          ["Excluir", () => this.remove(key), true]]
        : [["Nova lousa", () => this.create("board")], ["Nova pasta", () => this.create("folder")]];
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
        const id = await BoardEditor.importBoardFile(file, this.folderId);
        if (id) this.selected = `board:${id}`;
      }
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
        else if (fx === "import") win.querySelector(".board-fx-import").click();
        else if (fx === "new") this.create("board");
        else if (fx === "newfolder") this.create("folder");
        else if (fx === "back") { this.folderId = this.path(BoardIndex.read()).at(-2)?.id ?? null; this.render(); }
        else if (crumb) { this.folderId = crumb.dataset.folder || null; this.render(); }
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      win.addEventListener("change", async (e) => {
        if (!e.target.classList.contains("board-fx-import")) return;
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
      // Teclas dentro da janela não mexem nos elementos da Lousa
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

  window.BoardFiles = Files;
})();
