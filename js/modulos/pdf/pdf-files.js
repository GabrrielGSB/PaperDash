/* Os PDFs guardados no navegador e a janela que os organiza: a mesma dos outros módulos (classes .md-studio-files-* e .md-studio-ex-*).
   A lista fica em `pdf_files`, o conteúdo em `pdf_files_data` e as marcações em `pdf_annotations`; as pastas, no localStorage. */
(() => {
  const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
  const folderArt = `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
    <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
    <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/></svg>`;
  const readJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
  const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });
  const short = (name, max = 40) => { const chars = [...name]; return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : name; };
  const newId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanName = (name) => String(name || "").replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001F]/g, "-").trim();
  const KEY = "paperdash-pdf-pastas", WIN = "paperdash-pdf-arquivos-janela";

  const Files = {
    open: false,
    folderId: null,
    selected: null, // "folder:<id>" ou "file:<id>"
    renaming: null,
    files: [], // a lista, sem o conteúdo
    memory: new Map(), // o que não pôde ser gravado: vale até fechar o app
    geometry: readJSON(WIN, {}),
    el: null,

    /* ---------- guardar ---------- */
    folders() { const list = readJSON(KEY, []); return Array.isArray(list) ? list : []; },
    writeFolders(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) { showToast("Não foi possível guardar as pastas.", "error"); } },

    async load() {
      const saved = DB.available ? await DB.pdfFiles().catch((err) => { console.warn("Lista de PDFs:", err); return []; }) : [];
      this.files = [...saved, ...[...this.memory.values()].map(({ data, ...meta }) => meta)];
      return this.files;
    },
    get(id) { return this.memory.has(id) ? Promise.resolve(this.memory.get(id)) : DB.getPdfFile(id); },
    meta(id) { return this.files.find((f) => f.file_id === id); },
    // Um arquivo cuja pasta não existe mais aparece no começo
    folderOf(file, folders) { return folders.some((f) => f.id === file.folder_id) ? file.folder_id : null; },

    // As marcações são achadas pelo nome e pelo tamanho: dois arquivos não podem ter os dois iguais
    freeName(base, size, except) {
      let name = `${base}.pdf`;
      for (let n = 2; this.files.some((f) => f.file_id !== except && f.size === size && f.fileName === name); n++) name = `${base} (${n}).pdf`;
      return name;
    },

    // Guarda um PDF e devolve o registro completo; nulo se não for um PDF. O mesmo arquivo não entra duas vezes
    async add(buffer, name, folderId = null) {
      if (String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(5, buffer.byteLength))) !== "%PDF-") return null;
      await this.load();
      const fileName = `${cleanName(name) || "documento"}.pdf`, size = buffer.byteLength;
      const same = this.files.find((f) => f.fileName === fileName && f.size === size);
      const old = same && await this.get(same.file_id).catch(() => null);
      if (old?.data) return old;
      const record = { file_id: same?.file_id || newId("pdf"), fileName, size, folder_id: folderId, updatedAt: new Date().toISOString(), data: buffer.slice(0) };
      try {
        if (!DB.available) throw new Error("Banco indisponível.");
        await DB.savePdfFile(record);
      } catch (err) {
        console.warn("Erro ao guardar o PDF:", err);
        this.memory.set(record.file_id, record);
        showToast(err?.name === "QuotaExceededError"
          ? `Sem espaço no navegador para "${short(fileName)}". Ele fica disponível só até fechar o app.`
          : `"${short(fileName)}" fica disponível só até fechar o app (não foi possível gravar).`, "warning");
      }
      await this.load();
      return record;
    },

    // Devolve o nome que ficou. As marcações vão junto para o nome novo
    async rename(id, value) {
      await this.load();
      const meta = this.meta(id), base = cleanName(value);
      if (!meta || !base || `${base}.pdf` === meta.fileName) return meta?.fileName;
      const next = { ...meta, fileName: this.freeName(base, meta.size, id) };
      if (this.memory.has(id)) this.memory.get(id).fileName = next.fileName;
      else {
        if (APP.currentPdfRecord?.file_id === id) await PDFViewer.flushMarks();
        try { await DB.renamePdfFile(next, getPdfRecordKey(meta), getPdfRecordKey(next)); } catch (err) {
          console.warn("Erro ao renomear o PDF:", err);
          showToast("Não foi possível gravar o nome novo.", "error");
          return meta.fileName;
        }
      }
      if (APP.currentPdfRecord?.file_id === id) {
        APP.currentPdfRecord.fileName = next.fileName;
        PDFViewer.syncTitle();
      }
      await this.load();
      return next.fileName;
    },

    // Tira do navegador o conteúdo, a entrada da lista e as marcações
    async erase(ids) {
      for (const id of ids) {
        const meta = this.meta(id);
        if (!meta) continue;
        // Fechado antes: uma marcação pendente não pode regravar o que está saindo
        if (APP.currentPdfRecord?.file_id === id) await PDFViewer.closePdf();
        this.memory.delete(id);
        if (DB.available) await DB.deletePdfFile(id, getPdfRecordKey(meta));
      }
      await this.load();
    },

    /* ---------- a janela ---------- */
    saveGeometry() { localStorage.setItem(WIN, JSON.stringify(this.geometry)); },
    split(key) { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; },

    mount() {
      const action = (act, label, d) => `<button type="button" class="md-studio-ex-action-btn" data-fx="${act}" title="${label}" aria-label="${label}">${icon(d)}</button>`;
      document.body.insertAdjacentHTML("beforeend", `
        <section id="pdf-files-win" class="md-studio-files-win" role="dialog" aria-label="Gerenciador de arquivos do leitor de PDF">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${icon(FOLDER)}<span>Gerenciador de arquivos</span><span class="files-win-module">PDF</span></span>
            <button type="button" class="md-studio-files-close" data-fx="close" title="Fechar janela" aria-label="Fechar janela">✕</button>
          </div>
          <div class="md-studio-ex-shell" tabindex="0">
            <div class="md-studio-ex-nav">
              <button type="button" class="md-studio-ex-back-btn" data-fx="back" title="Voltar" aria-label="Voltar">←</button>
              <div class="md-studio-ex-crumbs"></div>
              <div class="md-studio-ex-actions">
                ${action("import", "Carregar PDFs", "M12 3v12M7.5 10.5L12 15l4.5-4.5M4 17v3h16v-3")}
                <input type="file" class="pdf-fx-import" accept="application/pdf,.pdf" multiple hidden>
                ${action("newfolder", "Nova pasta", `${FOLDER}M12 11v6M9 14h6`)}
              </div>
            </div>
            <div class="md-studio-ex-grid"></div>
            <div class="md-studio-ex-foot">
              <span class="pdf-fx-count"></span>
              <span class="md-studio-ex-hint">Duplo clique abre · solte PDFs aqui · botão direito: opções</span>
            </div>
          </div>
        </section>`);
      this.el = document.getElementById("pdf-files-win");
      window.PDFonts?.scope(this.el, "pdf");
      for (const [k, v] of Object.entries(this.geometry)) this.el.style[k] = `${v}px`;
      // Uma posição guardada numa tela maior não pode deixar a janela fora desta
      if (this.geometry.left > window.innerWidth - 80) this.el.style.left = "8px";
      if (this.geometry.top > window.innerHeight - 40) this.el.style.top = "72px";
      this.bind();
    },

    async toggle(force) {
      if (!this.el) this.mount();
      this.open = force ?? !this.open;
      this.el.classList.toggle("open", this.open);
      this.closeMenu();
      const btn = document.getElementById("pdf-files-btn");
      btn?.setAttribute("aria-pressed", String(this.open));
      btn?.classList.toggle("is-on", this.open);
      if (!this.open) return;
      await this.load();
      this.render();
    },
    close() { if (this.open) this.toggle(false); },

    path(folders) {
      const path = [];
      for (let f = folders.find((i) => i.id === this.folderId); f && !path.includes(f); f = folders.find((i) => i.id === f.parentId)) path.unshift(f);
      return [{ id: null, name: "PDFs" }, ...path];
    },

    items(folders) {
      return [
        ...folders.filter((f) => (f.parentId || null) === this.folderId).sort(byName).map((f) => ({ kind: "folder", id: f.id, name: f.name })),
        ...this.files.filter((f) => this.folderOf(f, folders) === this.folderId).map((f) => ({ kind: "file", id: f.file_id, name: f.fileName, size: f.size })).sort(byName)
      ];
    },

    render() {
      if (!this.el || !this.open) return;
      const esc = (s) => escapeHtml(String(s)), folders = this.folders();
      if (this.folderId && !folders.some((f) => f.id === this.folderId)) this.folderId = null;
      const path = this.path(folders), items = this.items(folders);
      this.el.querySelector(".md-studio-ex-crumbs").innerHTML = path.map((c, i) =>
        `${i ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}<button type="button" class="md-studio-ex-crumb${i === path.length - 1 ? " is-current" : ""}" data-folder="${esc(c.id || "")}" title="${esc(c.name)}">${esc(short(c.name, 28))}</button>`).join("");
      this.el.querySelector('[data-fx="back"]').disabled = !this.folderId;
      const grid = this.el.querySelector(".md-studio-ex-grid"), scroll = grid.scrollTop;
      grid.innerHTML = items.length ? items.map((it) => {
        const key = `${it.kind}:${it.id}`, isOpen = it.kind === "file" && it.id === APP.currentPdfRecord?.file_id;
        return `<div class="md-studio-ex-tile${this.selected === key ? " is-selected" : ""}${isOpen ? " is-open" : ""}" data-key="${esc(key)}" draggable="${this.renaming !== key}" title="${esc(it.name)}${it.kind === "file" ? ` (${PDFViewer.formatBytes(it.size)})` : ""}">
          <div class="md-studio-ex-icon">${it.kind === "folder" ? folderArt : FileIcons.svg("pdf")}</div>
          ${this.renaming === key
            ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(it.kind === "file" ? cleanName(it.name) : it.name)}" maxlength="200" aria-label="Novo nome">`
            : `<div class="md-studio-ex-label">${esc(short(it.name))}</div>`}
        </div>`;
      }).join("") : `<div class="md-studio-ex-empty">${this.folderId ? "Pasta vazia." : "Nenhum PDF guardado."} Solte PDFs aqui ou use os botões acima.</div>`;
      if (this.drawnFolder === this.folderId) grid.scrollTop = scroll;
      this.drawnFolder = this.folderId;
      window.PDFileFx.enter("pdf", this.folderId || "", grid);
      const total = this.files.reduce((sum, f) => sum + (f.size || 0), 0);
      this.el.querySelector(".pdf-fx-count").textContent = `${items.length} ${items.length === 1 ? "item" : "itens"}${total ? ` · ${PDFViewer.formatBytes(total)} no navegador` : ""}`;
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

    goTo(folderId) {
      this.folderId = folderId;
      this.selected = null;
      this.render();
    },

    async finishRename(value) {
      const key = this.renaming;
      if (!key) return;
      this.renaming = null;
      const [kind, id] = this.split(key), name = value?.trim();
      if (name && kind === "folder") this.writeFolders(this.folders().map((f) => (f.id === id ? { ...f, name } : f)));
      else if (name) await this.rename(id, name);
      this.render();
    },

    async openItem(key, closeAfter) {
      const [kind, id] = this.split(key);
      if (kind === "folder") return this.goTo(id);
      if (APP.currentPdfRecord?.file_id === id) return closeAfter ? this.close() : undefined;
      const record = await this.get(id).catch((err) => { console.warn("Erro ao abrir o PDF:", err); return null; });
      if (!record?.data) return showToast("Este PDF não está mais no navegador.", "error");
      await PDFViewer.showRecord(record);
      if (closeAfter) return this.close();
      this.render();
    },

    vanish(key, done) { window.PDFileFx.leave(this.el.querySelector(".md-studio-ex-grid"), key, done); },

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
      const [kind, id] = this.split(key);
      const erase = (files, folderIds = new Set()) => this.vanish(key, async () => {
        try {
          await this.erase(files);
          if (folderIds.size) this.writeFolders(this.folders().filter((f) => !folderIds.has(f.id)));
          if (files.length) showToast(files.length === 1 ? "PDF excluído do navegador." : `${files.length} PDFs excluídos do navegador.`, "info");
        } catch (err) {
          console.error("Erro ao excluir:", err);
          showToast("Não foi possível excluir. Tente de novo.", "error");
          await this.load();
        }
        this.selected = null;
        this.render();
      });
      const safe = "O arquivo original, no seu aparelho, não muda. Isso não pode ser desfeito.";
      if (kind === "file") {
        const meta = this.meta(id);
        if (meta) this.confirm(`Excluir "${short(meta.fileName, 80)}" e as marcações dele deste navegador? ${safe}`, () => erase([id]));
        return;
      }
      const folders = this.folders(), folder = folders.find((f) => f.id === id);
      if (!folder) return;
      const ids = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        folders.forEach((f) => { if (!ids.has(f.id) && ids.has(f.parentId)) { ids.add(f.id); grew = true; } });
      }
      const inside = this.files.filter((f) => ids.has(f.folder_id)).map((f) => f.file_id);
      if (!inside.length) return erase([], ids); // sem PDFs: não há o que perder
      this.confirm(`Excluir a pasta "${short(folder.name, 80)}" e ${inside.length === 1 ? "o PDF que está" : `os ${inside.length} PDFs que estão`} dentro dela, com as marcações? ${safe}`, () => erase(inside, ids));
    },

    async move(key, folderId) {
      const [kind, id] = this.split(key);
      if (kind === "file") {
        const meta = this.meta(id);
        if (!meta) return;
        if (this.memory.has(id)) this.memory.get(id).folder_id = folderId;
        else await DB.savePdfMeta({ ...meta, folder_id: folderId });
        if (APP.currentPdfRecord?.file_id === id) APP.currentPdfRecord.folder_id = folderId;
        await this.load();
        return this.render();
      }
      const folders = this.folders();
      // Uma pasta não pode ir para dentro dela mesma
      for (let f = folders.find((i) => i.id === folderId); f; f = folders.find((i) => i.id === f.parentId)) if (f.id === id) return;
      this.writeFolders(folders.map((f) => (f.id === id ? { ...f, parentId: folderId } : f)));
      this.render();
    },

    newFolder() {
      const id = newId("p");
      this.writeFolders([...this.folders(), { id, name: "Nova pasta", parentId: this.folderId }]);
      this.selected = this.renaming = `folder:${id}`;
      this.render();
    },

    // Guarda na pasta aberta. Sem nenhum PDF no leitor, abre o primeiro
    async importFiles(list) {
      const folderId = this.folderId, bad = [];
      let first = null;
      for (const file of list) {
        const record = await file.arrayBuffer().then((data) => this.add(data, file.name, folderId)).catch((err) => { console.warn(err); return null; });
        if (!record) bad.push(file.name);
        else first ||= record;
        this.render();
      }
      if (bad.length) showToast(bad.length === 1 ? `"${short(bad[0])}" não é um PDF válido.` : `${bad.length} arquivos não são PDFs válidos.`, "error");
      if (first && !APP.currentPdfRecord) await PDFViewer.showRecord(first);
      this.render();
    },

    async download(id) {
      const record = await this.get(id).catch(() => null);
      if (!record?.data) return showToast("Este PDF não está mais no navegador.", "error");
      const url = URL.createObjectURL(new Blob([record.data], { type: "application/pdf" })), a = document.createElement("a");
      a.href = url;
      a.download = record.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },

    async exportMarks(id) {
      const record = await this.get(id).catch(() => null);
      if (!record?.data) return showToast("Este PDF não está mais no navegador.", "error");
      return PDFViewer.exportWithMarks(record);
    },

    closeMenu() { window.MenuContexto?.fechar(); },

    openMenu(x, y, key, teclado) {
      const grid = this.el.querySelector(".md-studio-ex-grid"), tile = key && [...grid.querySelectorAll(".md-studio-ex-tile")].find((t) => t.dataset.key === key);
      const [kind, id] = this.split(key || ":");
      const open = { rotulo: "Abrir", icone: "abrir", aoEscolher: () => this.openItem(key) };
      const rename = { rotulo: "Renomear", icone: "renomear", aoEscolher: () => { this.renaming = key; this.render(); } };
      const erase = { rotulo: "Excluir", icone: "excluir", aoEscolher: () => this.remove(key) };
      const items = {
        folder: [open, rename, erase],
        file: [open, rename, { rotulo: "Baixar", icone: "baixar", aoEscolher: () => this.download(id) },
          { rotulo: "Baixar com marcações", curto: "Baixar+", icone: "baixarMarcas", aoEscolher: () => this.exportMarks(id) }, erase]
      }[kind] || [{ rotulo: "Carregar PDFs", curto: "Carregar", icone: "importar", aoEscolher: () => this.el.querySelector(".pdf-fx-import").click() },
        { rotulo: "Nova pasta", icone: "novaPasta", aoEscolher: () => this.newFolder() }];
      MenuContexto.abrir({ ...MenuContexto.em(tile, { x, y }, this.el.querySelector(".md-studio-ex-crumbs"), folderArt), itens: items, grade: grid, teclado });
    },

    bind() {
      const win = this.el, head = win.querySelector(".md-studio-files-head"), shell = win.querySelector(".md-studio-ex-shell"), grid = win.querySelector(".md-studio-ex-grid"), picker = win.querySelector(".pdf-fx-import");

      win.addEventListener("click", (e) => {
        const fx = e.target.closest("[data-fx]")?.dataset.fx;
        if (fx === "close") return this.toggle(false);
        if (!shell.contains(e.target)) return;
        const crumb = e.target.closest("[data-folder]"), tile = e.target.closest(".md-studio-ex-tile");
        this.closeMenu();
        if (fx === "import") picker.click();
        else if (fx === "newfolder") this.newFolder();
        else if (fx === "back") this.goTo(this.path(this.folders()).at(-2)?.id ?? null);
        else if (crumb) this.goTo(crumb.dataset.folder || null);
        else if (tile && !e.target.closest("input")) this.select(tile.dataset.key);
      });
      picker.addEventListener("change", () => {
        const files = [...picker.files];
        picker.value = "";
        if (files.length) this.importFiles(files);
      });
      grid.addEventListener("dblclick", (e) => {
        const tile = e.target.closest(".md-studio-ex-tile");
        if (tile && !e.target.closest("input")) this.openItem(tile.dataset.key, !(e.ctrlKey || e.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      grid.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const key = e.target.closest(".md-studio-ex-tile")?.dataset.key || null;
        this.select(key);
        this.openMenu(e.clientX, e.clientY, key);
      });
      window.MenuContexto?.segurar(grid, {
        alvoDe: (e) => e.target.closest(".md-studio-ex-tile"),
        aoCompletar: (x, y, tile) => { const key = tile?.dataset.key || null; this.select(key); this.openMenu(x, y, key); }
      });
      // Teclas dentro da janela não acionam os atalhos do leitor
      win.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.target.closest(".md-studio-ex-rename-inp")) return this.toggle(false);
        const ponto = shell.contains(e.target) && window.MenuContexto?.peloTeclado(e, grid, grid.querySelector(".is-selected"));
        if (ponto) return this.openMenu(ponto.x, ponto.y, grid.querySelector(".is-selected") ? this.selected : null, true);
        if (e.target.closest("input") || !shell.contains(e.target) || !this.selected) return;
        if (e.key === "Delete") this.remove(this.selected);
        else if (e.key === "F2") { this.renaming = this.selected; this.render(); }
        else if (e.key === "Enter" && !e.target.closest("button")) this.openItem(this.selected);
      });

      // Arrastar itens para pastas (ou para o caminho, no topo) e soltar PDFs vindos de fora
      const dropFolder = (e) => {
        const tile = e.target.closest('.md-studio-ex-tile[data-key^="folder:"]');
        if (tile && tile.dataset.key !== this.dragged) return { el: tile, id: tile.dataset.key.slice(7) };
        const crumb = e.target.closest("[data-folder]");
        return crumb ? { el: crumb, id: crumb.dataset.folder || null } : null;
      };
      const clearDrop = () => shell.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      const outside = (e) => !this.dragged && e.dataTransfer.types.includes("Files");
      shell.addEventListener("dragstart", (e) => {
        this.dragged = e.target.closest?.(".md-studio-ex-tile")?.dataset.key || null;
        if (this.dragged) e.dataTransfer.setData("text/plain", this.dragged);
      });
      shell.addEventListener("dragover", (e) => {
        e.stopPropagation();
        clearDrop();
        if (outside(e)) {
          e.preventDefault();
          return grid.classList.add("is-drop-target");
        }
        const target = this.dragged && dropFolder(e);
        if (!target) return;
        e.preventDefault();
        target.el.classList.add("is-drop-target");
      });
      shell.addEventListener("dragleave", (e) => { if (!shell.contains(e.relatedTarget)) clearDrop(); });
      shell.addEventListener("drop", (e) => {
        e.stopPropagation();
        clearDrop();
        if (outside(e)) {
          e.preventDefault();
          return void this.importFiles([...e.dataTransfer.files]);
        }
        const target = this.dragged && dropFolder(e);
        if (!target) return;
        e.preventDefault();
        const key = this.dragged;
        this.dragged = null;
        this.move(key, target.id);
      });
      shell.addEventListener("dragend", () => { this.dragged = null; clearDrop(); });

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

  window.PdfFiles = Files;
})();
