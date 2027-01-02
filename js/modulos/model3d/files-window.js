// Gerenciador de modelos: janela flutuante com pastas, no mesmo desenho do gerenciador do Markdown Studio
// (reaproveita as classes .md-studio-files-* e .md-studio-ex-* de css/componentes/arquivos.css).
(() => {
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const readJSON = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; }
  };

  const Files = {
    open: false,
    folderId: null,
    selected: null, // "model:<id>", "image:<id>" ou "folder:<id>"
    renaming: null,
    folders: readJSON(projectKey("paperdash-model3d-folders"), []),
    geometry: readJSON("paperdash-model3d-files", {}),
    el: null,

    saveFolders() { localStorage.setItem(projectKey("paperdash-model3d-folders"), JSON.stringify(this.folders)); },
    reload() {
      this.folders = readJSON(projectKey("paperdash-model3d-folders"), []);
      this.folderId = this.selected = this.renaming = null;
    },
    saveGeometry() { localStorage.setItem("paperdash-model3d-files", JSON.stringify(this.geometry)); },

    // Cria a janela dentro da tela atual do estúdio (chamada a cada renderWorkspace)
    mount(root) {
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      root.insertAdjacentHTML("beforeend", `
        <section class="md-studio-files-win${this.open ? " open" : ""}" role="dialog" aria-label="Gerenciador de arquivos da Modelagem 3D">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">Modelagem 3D</span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("import", "Importar JSON", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="m3d-fx-import" accept=".json,application/json" multiple hidden>
                ${action("new", "Novo modelo", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M12 12v6M9 15h6")}
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
              </div>
            </div>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="m3d-fx-count"></span>
              <span class="md-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
            </div>
          </div>
          <div class="md-studio-ex-ctx" role="menu"></div>
        </section>`);
      this.el = root.lastElementChild;
      for (const [k, v] of Object.entries(this.geometry)) this.el.style[k] = `${v}px`;
      this.bind();
      this.render();
      window.DiskFolders?.attach("model3d", this.el, this.el.querySelector(".md-studio-ex-shell"));
    },

    toggle(force) {
      this.open = force ?? !this.open;
      this.el?.classList.toggle("open", this.open);
      this.closeMenu();
      if (this.open) this.render();
    },

    path() {
      const path = [];
      for (let f = this.folders.find((i) => i.id === this.folderId); f; f = this.folders.find((i) => i.id === f.parentId)) path.unshift(f);
      return [{ id: null, name: "Modelos" }, ...path];
    },

    items() {
      const studio = window.Model3DStudio;
      const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });
      const here = (parent) => (parent || null) === this.folderId;
      return [
        ...this.folders.filter((f) => here(f.parentId)).sort(byName).map((f) => ({ kind: "folder", id: f.id, name: f.name })),
        ...studio.models.filter((m) => here(m.folder_id)).sort(byName).map((m) => ({ kind: "model", id: m.model_id, name: m.name })),
        ...(studio.images || []).filter((i) => here(i.folder_id)).sort(byName).map((i) => ({ kind: "image", id: i.id, name: i.name })),
      ];
    },

    render() {
      if (!this.el?.isConnected) return;
      const studio = window.Model3DStudio;
      const esc = (s) => escapeHtml(String(s));
      if (this.folderId && !this.folders.some((f) => f.id === this.folderId)) this.folderId = null;
      const path = this.path();
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = path.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-folder="${c.id || ""}">${esc(c.name)}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folderId;
      const items = this.items();
      this.el.querySelector(".md-studio-ex-grid").innerHTML = items.length ? items.map((it) => {
        const key = `${it.kind}:${it.id}`;
        const isOpen = it.kind === "model" && it.id === studio.model?.model_id;
        // Numa montagem, o principal e as subpeças têm ícone próprio
        const model = it.kind === "model" && studio.models.find((m) => m.model_id === it.id);
        const role = model && (model.assembly ? ["Montagem: ", studio.ASSEMBLY_ICON] : studio.parentOf?.(model) ? ["Subpeça: ", studio.PART_ICON] : null);
        return `<div class="md-studio-ex-tile${this.selected === key ? " is-selected" : ""}${isOpen ? " is-open" : ""}" data-key="${key}" draggable="${this.renaming !== key}" title="${role?.[0] || ""}${esc(it.name)}">
          <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : it.kind === "image" ? this.imageThumb(it.id) : role?.[1] || FileIcons.svg("model3d")}</div>
          ${this.renaming === key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.name)}" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(it.name)}</div>`}
        </div>`;
      }).join("") : `<div class="md-studio-ex-empty">Pasta vazia. Use os botões acima para criar um modelo ou uma pasta.</div>`;
      window.PDFileFx.enter("model3d", this.folderId || "", this.el.querySelector(".md-studio-ex-grid"));
      this.el.querySelector(".m3d-fx-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
      const input = this.el.querySelector(".md-studio-ex-rename-inp");
      if (input) {
        input.focus();
        input.select();
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") this.finishRename(input.value);
          else if (e.key === "Escape") this.finishRename(null);
        });
        input.addEventListener("blur", () => this.finishRename(input.value));
      }
    },

    // Miniatura; enquanto a imagem não chegou do banco, um desenho no lugar
    imageThumb(id) {
      const studio = window.Model3DStudio;
      const url = studio.cachedImage(id);
      if (url) return `<img class="m3d-fx-thumb${studio.isPlaced(id) ? " placed" : ""}" src="${url}" alt="" draggable="false">`;
      studio.imageUrl(id).then((found) => { if (found) this.render(); });
      return FileIcons.svg("image");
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
      const [kind, id] = key.split(":");
      const name = value?.trim();
      if (name && kind === "folder") {
        const f = this.folders.find((i) => i.id === id);
        if (f) { f.name = name; this.saveFolders(); }
      } else if (name && kind === "image") {
        window.Model3DStudio.renameImage(id, name);
      } else if (name) {
        window.Model3DStudio.renameModel(id, name);
      }
      this.render();
    },

    openItem(key, closeAfter) {
      const [kind, id] = key.split(":");
      if (kind === "folder") {
        this.folderId = id;
        this.selected = null;
      } else if (kind === "image") {
        window.Model3DStudio.showImage(id);
      } else {
        window.Model3DStudio.openModel(id);
      }
      if (closeAfter && kind !== "folder") return this.toggle(false);
      this.render();
    },

    vanish(key, done) {
      window.PDFileFx.leave(this.el.querySelector(".md-studio-ex-grid"), key, done);
    },

    // Apaga a pasta com tudo o que há dentro: subpastas e modelos
    removeFolder(id, ids) {
      const studio = window.Model3DStudio;
      studio.models.filter((m) => ids.has(m.folder_id)).forEach((m) => studio.deleteModel(m.model_id));
      (studio.images || []).filter((i) => ids.has(i.folder_id)).forEach((i) => studio.deleteImage(i.id));
      this.folders = this.folders.filter((f) => !ids.has(f.id));
      this.saveFolders();
      this.selected = null;
      this.render();
    },

    // Janela de confirmação do app; Enter confirma, Tab leva ao Cancelar
    confirm(message, onYes) {
      const text = document.getElementById("confirm-modal-text");
      const btn = document.getElementById("confirm-modal-btn");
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
      const [kind, id] = key.split(":");
      const studio = window.Model3DStudio;
      if (kind === "folder") {
        const folder = this.folders.find((f) => f.id === id);
        if (!folder) return;
        const ids = new Set([id]);
        for (let grew = true; grew;) {
          grew = false;
          this.folders.forEach((f) => { if (!ids.has(f.id) && ids.has(f.parentId)) { ids.add(f.id); grew = true; } });
        }
        const inside = studio.models.filter((m) => ids.has(m.folder_id)).length;
        const pictures = (studio.images || []).filter((i) => ids.has(i.folder_id)).length;
        const erase = () => this.vanish(key, () => this.removeFolder(id, ids));
        if (!inside && !pictures) return erase(); // vazia: não há o que perder
        const what = [inside && `${inside} ${inside === 1 ? "modelo" : "modelos"}`, pictures && `${pictures} ${pictures === 1 ? "imagem" : "imagens"}`].filter(Boolean).join(" e ");
        // Subpeças daqui usadas numa montagem que fica
        const used = studio.models.filter((m) => { const main = ids.has(m.folder_id) && studio.parentOf?.(m); return main && !ids.has(main.folder_id) && studio.usesOf(main, m.model_id).length; }).length;
        const note = used ? ` ${used === 1 ? "1 é uma subpeça em uso" : `${used} são subpeças em uso`} numa montagem; as cópias ficam lá, sem vínculo.` : "";
        return this.confirm(`Excluir a pasta "${folder.name}" e tudo que está dentro dela (${what})?${note} Isso não pode ser desfeito.`, erase);
      }
      if (kind === "image") return studio.confirmDeleteImage(id);
      const model = studio.models.find((m) => m.model_id === id);
      if (!model) return;
      const main = studio.parentOf?.(model), uses = main ? studio.usesOf(main, id).length : 0;
      const used = uses ? ` Ele aparece ${uses} ${uses === 1 ? "vez" : "vezes"} na montagem "${main.name}"; as cópias ficam lá, sem vínculo.` : "";
      this.confirm(`Excluir o modelo "${model.name}"?${used} Isso não pode ser desfeito.`, () => this.vanish(key, () => {
        studio.deleteModel(id);
        this.render();
      }));
    },

    move(key, folderId) {
      const [kind, id] = key.split(":");
      if (kind === "model") {
        window.Model3DStudio.moveModel(id, folderId);
      } else if (kind === "image") {
        window.Model3DStudio.moveImage(id, folderId);
      } else {
        // Uma pasta não pode ir para dentro dela mesma
        for (let f = this.folders.find((i) => i.id === folderId); f; f = this.folders.find((i) => i.id === f.parentId)) {
          if (f.id === id) return;
        }
        const folder = this.folders.find((f) => f.id === id);
        if (folder) folder.parentId = folderId;
        this.saveFolders();
      }
      this.render();
    },

    create(kind) {
      const studio = window.Model3DStudio;
      let id;
      if (kind === "folder") {
        id = studio.uid("p");
        this.folders.push({ id, name: "Nova pasta", parentId: this.folderId });
        this.saveFolders();
      } else {
        id = studio.createModel(this.folderId);
      }
      this.selected = this.renaming = `${kind}:${id}`;
      this.render();
    },

    closeMenu() { this.el?.querySelector(".md-studio-ex-ctx")?.classList.remove("open"); },

    openMenu(x, y, key) {
      const menu = this.el.querySelector(".md-studio-ex-ctx");
      const studio = window.Model3DStudio;
      const image = key?.startsWith("image:") ? key.slice(6) : null;
      const items = image
        ? [[studio.isPlaced(image) ? "Ocultar da cena" : "Colocar na cena", () => (studio.isPlaced(image) ? studio.hideImage(image) : studio.placeImage(image))],
          ["Ver imagem", () => this.openItem(key)], ["Renomear", () => { this.renaming = key; this.render(); }],
          ["Excluir", () => this.remove(key), true]]
        : key
        ? [["Abrir", () => this.openItem(key)], ["Renomear", () => { this.renaming = key; this.render(); }],
          ...(key.startsWith("model:") ? [["Duplicar", () => { window.Model3DStudio.duplicateModel(key.slice(6)); this.render(); }]] : []),
          ["Excluir", () => this.remove(key), true]]
        : [["Novo modelo", () => this.create("model")], ["Nova pasta", () => this.create("folder")]];
      menu.innerHTML = items.map(([label, , danger], i) =>
        `<button type="button" class="md-studio-ex-ctx-btn${danger ? " is-danger" : ""}" data-i="${i}" role="menuitem">${label}</button>`).join("");
      menu.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
        this.closeMenu();
        items[+b.dataset.i][1]();
      }));
      menu.classList.add("open");
      // A janela pode criar um bloco de referência próprio para "fixed": corrige pela posição real
      menu.style.left = "0px";
      menu.style.top = "0px";
      const origin = menu.getBoundingClientRect();
      menu.style.left = `${Math.min(x, window.innerWidth - origin.width - 8) - origin.left}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - origin.height - 8) - origin.top}px`;
    },

    bind() {
      const win = this.el;
      const head = win.querySelector(".md-studio-files-head");
      const grid = win.querySelector(".md-studio-ex-grid");

      win.addEventListener("click", (e) => {
        e.stopPropagation();
        const fx = e.target.closest("[data-fx]")?.dataset.fx;
        const crumb = e.target.closest("[data-folder]");
        const tile = e.target.closest(".md-studio-ex-tile");
        if (!e.target.closest(".md-studio-ex-ctx")) this.closeMenu();
        if (fx === "close") this.toggle(false);
        else if (fx === "import") win.querySelector(".m3d-fx-import").click();
        else if (fx === "new") this.create("model");
        else if (fx === "newfolder") this.create("folder");
        else if (fx === "back") { this.folderId = this.path().at(-2)?.id ?? null; this.render(); }
        else if (crumb) { this.folderId = crumb.dataset.folder || null; this.render(); }
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      win.addEventListener("change", async (e) => {
        if (!e.target.classList.contains("m3d-fx-import")) return;
        for (const file of [...e.target.files]) {
          const id = await window.Model3DStudio.importModelJSON(file, this.folderId);
          if (id) this.selected = `model:${id}`;
        }
        e.target.value = "";
        this.render();
      });
      win.addEventListener("dblclick", (e) => {
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) this.openItem(tile.dataset.key, !(e.ctrlKey || e.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      grid.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        this.select(key);
        this.openMenu(e.clientX, e.clientY, key);
      });
      // Teclas dentro da janela não mexem nas peças da cena
      win.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.target.closest("input")) return;
        if (e.key === "Escape") this.toggle(false);
        else if (!this.selected) return;
        else if (e.key === "Delete") this.remove(this.selected);
        else if (e.key === "F2") { this.renaming = this.selected; this.render(); }
        else if (e.key === "Enter") this.openItem(this.selected);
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
        if (dragged?.startsWith("image:")) e.dataTransfer.setData("application/x-m3d-image", dragged.slice(6));
      });
      win.addEventListener("dragover", (e) => {
        // Arquivos vindos de fora entram na pasta aberta
        if (!dragged && e.dataTransfer.types.includes("Files")) return e.preventDefault();
        const target = dragged && dropFolder(e);
        clearDrop();
        if (!target) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      win.addEventListener("drop", (e) => {
        if (!dragged && e.dataTransfer.files.length) {
          e.preventDefault();
          e.stopPropagation();
          return window.Model3DStudio.importImages([...e.dataTransfer.files], this.folderId);
        }
        const target = dragged && dropFolder(e);
        clearDrop();
        if (!target) return;
        e.preventDefault();
        this.move(dragged, target.id);
        dragged = null;
      });
      win.addEventListener("dragend", clearDrop);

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
    },
  };

  // Clique fora do menu do botão direito fecha o menu
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".md-studio-ex-ctx")) Files.closeMenu();
  }, true);

  window.Model3DFiles = Files;

  // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
  Model3DStudio.arquivos = {
    item: async (m, path) => ({ path, name: `${DiskFolders.safeName(m.name)}.json`, data: JSON.stringify(await Model3DStudio.modelFilePayload(m)) }),
    current() { return this.item(Model3DStudio.model, []); },
    async all() {
      const out = []; // um por vez: malhas podem ser grandes
      for (const m of Model3DStudio.models) out.push(await this.item(m, DiskFolders.chain(Files.folders, m.folder_id)));
      return out;
    },
    open: (file) => Model3DStudio.importModelJSON(file, Files.folderId)
  };
})();
