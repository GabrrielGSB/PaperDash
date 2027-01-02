/* Backup em uma pasta do computador (File System Access API).
   Se a pasta estiver dentro do Google Drive para computador, o próprio Drive envia para a nuvem. */
(function (root) {
  "use strict";

  const esc = (v) => escapeHtml(v);
  const BTN = "px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
  const BTN_MAIN = "px-3 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition";

  // A pasta escolhida fica em um banco próprio, para não mexer no banco dos documentos.
  function handleStore(mode, run) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("PaperDashFolder", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("handles");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction("handles", mode);
          const req = run(tx.objectStore("handles"));
          tx.oncomplete = () => { db.close(); resolve(req.result); };
          tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || req.error); };
        } catch (err) { // o navegador recusou guardar: sem isto a espera nunca acabaria
          db.close();
          reject(err);
        }
      };
    });
  }

  const parts = (p) => p.split("/").filter(Boolean);
  const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
  const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const joined = (dir, name) => dir ? `${dir}/${name}` : name;

  // Botão da barra; os ícones de pasta e de atualizar são os dos outros gerenciadores
  const toolButton = (label, action, disabled, path) => `<button type="button" ${disabled ? "disabled" : ""} onclick="FolderSync.${action}()" class="latex-studio-ex-action-btn" title="${label}" aria-label="${label}">
    <svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
  const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";

  // Herda de LibraryExplorer: blocos, caminho, arrastar, renomear e menu de contexto.
  const FolderSync = Object.assign(Object.create(LibraryExplorer), {
    prefix: "folder-ex",
    fileWords: ["arquivo", "arquivos"],
    cwd: "",
    selected: null,
    renaming: null,
    dragging: null,
    el: null,
    handle: null,
    entries: [],
    seen: null,
    granted: false,
    busy: false,

    supported() { return typeof root.showDirectoryPicker === "function"; },

    toggleHelp(force) {
      const box = document.getElementById("gdrive-help");
      const btn = document.getElementById("gdrive-help-btn");
      const show = typeof force === "boolean" ? force : box.classList.contains("hidden");
      box.classList.toggle("hidden", !show);
      btn.setAttribute("aria-expanded", String(show));
    },

    async open() {
      openModal("gdrive-modal");
      this.toggleHelp(false);
      await this.loadHandle();
      await this.refresh();
    },

    // A pasta escolhida em outra visita (os gerenciadores dos módulos também usam: js/componentes/arquivos/disk-folders.js)
    loadHandle() {
      return (this._loading ||= (async () => {
        if (this.handle) return;
        try { this.handle = (await handleStore("readonly", s => s.get("backup"))) || null; } catch (_) {}
      })());
    },

    async choose() {
      let handle;
      try {
        // Há navegadores que têm a janela de pastas, mas recusam as opções dela
        handle = await root.showDirectoryPicker({ id: "paperdash-backup", mode: "readwrite" })
          .catch(err => { if (err?.name !== "TypeError") throw err; return root.showDirectoryPicker(); });
      } catch (err) {
        if (err?.name === "AbortError") return this.refresh(); // desistiu, ou o navegador já explicou o motivo na janela dele
        console.warn("Backup em pasta: o navegador não entregou a pasta.", err);
        showToast(["NotAllowedError", "SecurityError"].includes(err?.name)
          ? `Este navegador bloqueou o acesso a pastas do computador (${err.name}). Use o Chrome ou o Edge, em uma janela normal.`
          : `O navegador não conseguiu abrir a pasta (${err?.name || "erro desconhecido"}).`, "error");
        return this.refresh();
      }
      this.handle = handle;
      this.cwd = "";
      this.selected = this.renaming = this.seen = null;
      try {
        await handleStore("readwrite", s => s.put(handle, "backup"));
      } catch (err) {
        // Janela anônima e alguns navegadores não guardam a escolha: a pasta funciona, só não é lembrada
        console.warn("Backup em pasta: a escolha não pôde ser guardada.", err);
        showToast("A pasta vai funcionar nesta visita, mas este navegador não consegue lembrá-la. Em uma janela anônima isso é normal.", "warning");
      }
      try { root.DiskFolders?.changed(true); } catch (err) { console.warn("Pasta do computador:", err); }
      await this.refresh();
    },

    // Sem a consulta de permissão, quem responde é a própria leitura da pasta
    async allowed() {
      return !this.handle.queryPermission || (await this.handle.queryPermission({ mode: "readwrite" })) === "granted";
    },

    // O navegador pode pedir de novo a permissão em uma nova visita; só funciona a partir de um clique.
    async allow() {
      try { await this.handle.requestPermission({ mode: "readwrite" }); } catch (_) {}
      root.DiskFolders?.changed();
      await this.refresh();
    },

    async dir(path = parts(this.cwd), create = false) {
      let d = this.handle;
      for (const name of path) d = await d.getDirectoryHandle(name, { create });
      return d;
    },

    async refresh() {
      this.entries = [];
      this.granted = false;
      if (this.handle) {
        try {
          this.granted = await this.allowed();
          if (this.granted) {
            const d = await this.dir().catch(() => { this.cwd = ""; return this.handle; });
            for await (const [name, h] of d.entries()) {
              if (h.kind === "directory" || /\.(json|pdf)$/i.test(name)) this.entries.push({ name, folder: h.kind === "directory" });
            }
            // De que módulo é cada JSON, para o ícone
            await Promise.all(this.entries.filter(e => !e.folder && /\.json$/i.test(e.name)).map(async (e) => {
              const kind = await d.getFileHandle(e.name).then(h => h.getFile()).then(f => root.DiskFolders.kindOf(f, joined(this.cwd, e.name))).catch(() => null);
              e.kind = kind === "documento" ? "backup" : kind || "json";
            }));
            this.entries.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
          }
        } catch (_) {
          showToast("Não foi possível ler a pasta. Escolha-a novamente.", "error");
        }
      }
      this.renderScreen();
    },

    async run(task, errorText) {
      if (this.busy) return;
      this.busy = true;
      this.renderScreen();
      try {
        await task();
      } catch (err) {
        console.warn(err);
        showToast(errorText, "error");
      }
      this.busy = false;
      await this.refresh();
    },

    async write(dir, name, data) {
      const file = await dir.getFileHandle(name, { create: true });
      const out = await file.createWritable();
      await out.write(data);
      await out.close();
    },

    // Dois documentos com o mesmo título não podem sobrescrever um ao outro.
    async fileNameFor(dir, paper) {
      const name = buildPaperJsonFilename(paper);
      try {
        const old = JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
        if ((old.paper_data?.paper_id || old.paper_id) === paper.paper_id) return name;
      } catch (err) {
        if (err?.name === "NotFoundError") return name;
      }
      return name.replace(/\.json$/i, ` (${paper.paper_id}).json`);
    },

    async writeBackup(dir, paper) {
      const result = await buildPaperBackupPayload(paper);
      if (!result) return "";
      const name = await this.fileNameFor(dir, paper);
      await this.write(dir, name, JSON.stringify(result.payload, null, 2));
      return name;
    },

    downloadCurrent() {
      return exportCurrentBackup();
    },

    saveCurrent() {
      const includePdf = !!document.getElementById("folder-include-pdf")?.checked;
      return this.run(async () => {
        const dir = await this.dir();
        const result = await buildPaperBackupPayload(APP.currentPaper);
        if (!result) return;
        const name = await this.fileNameFor(dir, APP.currentPaper);
        const pdf = APP.currentPdfRecord;
        const pdfName = pdf?.fileName || `${APP.currentPaper.paper_id}.pdf`;
        const pdfBytes = pdf?.data ? (pdf.data.byteLength ?? pdf.data.size ?? 0) : 0;
        let payloadToWrite = result.payload;
        let writeJson = true;
        let writePdf = !!(includePdf && pdf?.data);

        if (root.BackupPreview?.isEnabled?.()) {
          const decision = await root.BackupPreview.confirm({
            payload: result.payload,
            extras: result.extras,
            destination: `Pasta: ${this.handle.name}`,
            fileName: name,
            actionLabel: "Salvar na pasta",
            extraAttachment: writePdf ? { name: pdfName, bytes: pdfBytes } : null
          });
          if (!decision) return;
          payloadToWrite = decision.payload;
          writeJson = decision.selectedKeys.length > 0;
          writePdf = writePdf && decision.includeAttachment;
        }

        if (writeJson) {
          const text = JSON.stringify(payloadToWrite, null, 2);
          await this.write(dir, name, text);
          await root.AutoBackup?.remember(APP.currentPaper.paper_id, joined(this.cwd, name), text);
        }
        if (writePdf) await this.write(dir, pdfName, pdf.data);
        showToast(writeJson ? `Backup "${name}" salvo na pasta.` : `PDF "${pdfName}" salvo na pasta.`, "success");
      }, "Não foi possível salvar o backup.");
    },

    savePdf() {
      return this.run(async () => {
        const pdf = APP.currentPdfRecord;
        await this.write(await this.dir(), pdf.fileName || "documento.pdf", pdf.data);
        showToast("PDF salvo na pasta.", "success");
      }, "Não foi possível salvar o PDF.");
    },

    // Repete dentro da pasta escolhida as mesmas pastas da Biblioteca.
    saveAll() {
      return this.run(async () => {
        const papers = await LibraryExplorer.loadPapers();
        const { folders, placement } = LibraryExplorer.readStore();
        const built = [];
        for (const paper of papers) {
          const result = await buildPaperBackupPayload(paper);
          if (result) built.push({ paper, payload: result.payload });
        }
        let selectedKeys = null;
        if (root.BackupPreview?.isEnabled?.()) {
          const decision = await root.BackupPreview.confirm({
            batch: built.map((b) => b.payload),
            destination: `Pasta: ${this.handle.name}`,
            fileName: `${built.length} documento(s) da biblioteca`,
            actionLabel: "Salvar biblioteca"
          });
          if (!decision) return;
          selectedKeys = decision.selectedKeys;
        }
        for (const folder of folders) await this.dir([...parts(this.cwd), ...parts(folder)], true);
        let savedCount = 0;
        for (const item of built) {
          const payload = selectedKeys ? root.BackupPreview.filterPayload(item.payload, selectedKeys) : item.payload;
          if (selectedKeys && !selectedKeys.some((k) => k in payload)) continue;
          const sub = (placement[item.paper.paper_id] || "").split("/").filter(Boolean);
          const dir = await this.dir([...parts(this.cwd), ...sub], true);
          const name = await this.fileNameFor(dir, item.paper);
          const text = JSON.stringify(payload, null, 2);
          await this.write(dir, name, text);
          await root.AutoBackup?.remember(item.paper.paper_id, [...parts(this.cwd), ...sub, name].join("/"), text);
          savedCount++;
        }
        showToast(`${savedCount} documento(s) salvo(s) na pasta.`, "success");
      }, "Não foi possível salvar a biblioteca.");
    },

    /* ---------- o que o gerenciador faz aqui: arquivos de verdade, no disco ---------- */
    listEntries(cwd) {
      const list = (folder) => this.entries.filter(e => e.folder === folder).map(e => ({ id: joined(cwd, e.name), name: e.name, kind: e.kind }));
      return { folders: list(true), files: list(false) };
    },

    fileTile(file) {
      const icon = FileIcons.svg(FileIcons.typeOf(file.name, file.kind), "latex-studio-ex-icon-svg");
      return { id: file.id, name: file.name, icon, extra: "", tip: file.name };
    },

    emptyText() { return "Pasta vazia. Botão direito para criar uma pasta ou salvar aqui."; },

    enter(path) {
      this.cwd = path;
      this.selected = this.renaming = null;
      return this.refresh();
    },

    openItem(kind, id) {
      return kind === "folder" ? this.enter(id) : this.openFile(id);
    },

    async exists(dir, name) {
      for (const get of ["getFileHandle", "getDirectoryHandle"]) {
        try { await dir[get](name); return true; }
        catch (err) { if (err?.name === "NotFoundError") return false; }
      }
      return true;
    },

    async copyEntry(from, name, to, newName) {
      let source;
      try { source = await from.getDirectoryHandle(name); } catch (_) {}
      if (!source) return this.write(to, newName, await (await from.getFileHandle(name)).getFile());
      const target = await to.getDirectoryHandle(newName, { create: true });
      for await (const [child] of source.entries()) await this.copyEntry(source, child, target, child);
    },

    // O navegador não move pastas do disco: copia e só então apaga o original. Nunca sobrescreve.
    relocate(id, targetDir, newName) {
      return this.run(async () => {
        const from = await this.dir(parts(dirOf(id)));
        const to = await this.dir(parts(targetDir));
        if (await this.exists(to, newName)) return showToast(`Já existe "${newName}" no destino.`, "warning");
        await this.copyEntry(from, baseOf(id), to, newName);
        await from.removeEntry(baseOf(id), { recursive: true });
        this.selected = null;
      }, "Não foi possível mover ou renomear.");
    },

    moveItem(kind, id, target) {
      if (dirOf(id) === target) return;
      return this.relocate(id, target, baseOf(id));
    },

    commitRename(kind, id, rawName, commit) {
      this.renaming = null;
      let name = String(rawName || "").trim().replace(/[<>:"/\\|?*]/g, "");
      const ext = kind === "file" ? (/\.(json|pdf)$/i.exec(id)?.[0] || "") : "";
      if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
      if (!commit || !name || name === ext || /^\.+$/.test(name) || name === baseOf(id)) return this.render();
      return this.relocate(id, dirOf(id), name);
    },

    async createFolder() {
      let name = "";
      await this.run(async () => {
        const dir = await this.dir();
        let n = 1;
        while (await this.exists(dir, `pasta_${n}`)) n++;
        await dir.getDirectoryHandle(`pasta_${n}`, { create: true });
        name = `pasta_${n}`;
      }, "Não foi possível criar a pasta.");
      if (!name) return;
      this.selected = this.renaming = { kind: "folder", id: joined(this.cwd, name) };
      this.render();
    },

    // Apaga do disco, então sempre pede confirmação.
    deleteItem(kind, id) {
      const name = baseOf(id);
      document.getElementById("confirm-modal-text").textContent = kind === "folder"
        ? `Excluir do computador a pasta "${name}" e tudo o que há dentro dela?`
        : `Excluir do computador o arquivo "${name}"?`;
      document.getElementById("confirm-modal-btn").onclick = async () => {
        closeModal("confirm-modal");
        await this.run(async () => {
          await this.vanish(id);
          await (await this.dir(parts(dirOf(id)))).removeEntry(name, { recursive: kind === "folder" });
          this.selected = null;
        }, "Não foi possível excluir.");
      };
      openModal("confirm-modal");
    },

    itemMenu(kind, id) {
      const pdf = /\.pdf$/i.test(id);
      return [
        { label: kind === "folder" ? "Abrir" : pdf ? "Abrir no Leitor" : "Restaurar", curto: kind !== "folder" && pdf ? "Abrir" : undefined, icone: "abrir", onClick: () => this.openItem(kind, id) },
        { label: "Renomear", icone: "renomear", onClick: () => { this.renaming = { kind, id }; this.render(); } },
        { label: "Excluir", icone: "excluir", onClick: () => this.deleteItem(kind, id) }
      ];
    },

    bgMenu() {
      return [
        { label: "Nova pasta", icone: "novaPasta", onClick: () => this.createFolder() },
        { label: "Baixar backup (.json)", curto: "Baixar", icone: "baixar", onClick: () => this.downloadCurrent() },
        ...(APP.currentPaper ? [{ label: "Salvar documento atual aqui", curto: "Salvar atual", icone: "salvar", onClick: () => this.saveCurrent() }] : []),
        { label: "Salvar toda a biblioteca aqui", curto: "Salvar tudo", icone: "salvarTodos", onClick: () => this.saveAll() },
        { label: "Atualizar", icone: "atualizar", onClick: () => this.refresh() }
      ];
    },

    hide() { closeModal("gdrive-modal"); },

    openFile(id) {
      const name = baseOf(id);
      return this.run(async () => {
        const file = await (await (await this.dir()).getFileHandle(name)).getFile();
        if (/\.pdf$/i.test(name)) {
          const viewer = await openPdfData(await file.arrayBuffer(), name);
          closeModal("gdrive-modal");
          if (!viewer.isPanelVisible()) switchTab("pdf");
          return;
        }
        const text = await file.text();
        let parsed;
        try { parsed = JSON.parse(text); } catch (_) { parsed = JSON.parse(autoEscapeLatexInJson(text)); }
        const paper = parsed.type === "backup" ? parsed.paper_data : parsed.type === "init" ? parsed : null;
        if (parsed.type !== "backup" && !paper?.paper_id) throw new Error("JSON que não é do PaperDash");
        if (parsed.type === "backup") {
          showToastSequence(await restoreBackupPayload(parsed, { closeImportModal: false }), "success");
          if (paper) await root.AutoBackup?.remember(paper.paper_id, joined(this.cwd, name), text);
        } else {
          await DB.savePaper(parsed);
          await loadPaperById(parsed.paper_id);
          showToast(`Documento "${parsed.meta?.title || parsed.paper_id}" carregado.`, "success");
        }
        this.placeInLibrary(paper.paper_id);
        closeModal("gdrive-modal");
      }, "Não foi possível abrir este arquivo.");
    },

    // Um documento restaurado de uma subpasta volta para a pasta correspondente da Biblioteca.
    placeInLibrary(paperId) {
      const path = parts(this.cwd);
      if (!path.length) return;
      const store = LibraryExplorer.readStore();
      path.forEach((_, i) => {
        const folder = path.slice(0, i + 1).join("/");
        if (!store.folders.includes(folder)) store.folders.push(folder);
      });
      store.placement[paperId] = this.cwd;
      LibraryExplorer.writeStore(store);
      LibraryExplorer.refresh();
    },

    renderScreen() {
      const body = document.getElementById("gdrive-modal-body");
      if (!body) return;
      body.classList.toggle("is-files", true); // o gerenciador ocupa a janela toda
      const button = (label, action, cls) => `<button type="button" ${this.busy ? "disabled" : ""} onclick="FolderSync.${action}()" class="pd-lift ${cls}">${label}</button>`;
      if (!this.supported() && !this.handle) {
        body.innerHTML = `<div class="library-explorer-scope latex-studio-shell"><div class="folder-ex-box folder-ex-start">
            <p>Este navegador não permite escolher uma pasta. Use o Chrome ou o Edge no computador para gerenciar arquivos em pasta.</p>
            <div>${button("Baixar backup (.json)", "downloadCurrent", BTN_MAIN)}</div>
          </div></div>`;
        return;
      }

      // Sem pasta ou sem permissão: a mesma moldura, só com o que falta fazer
      if (!this.handle || !this.granted) {
        body.innerHTML = `<div class="library-explorer-scope latex-studio-shell"><div class="folder-ex-box folder-ex-start">
            <p>${this.handle ? `O navegador precisa da sua permissão para abrir a pasta "${esc(this.handle.name)}".` : "Escolha uma pasta do computador para guardar os backups ou baixe o estado atual para Downloads."}</p>
            <div>${this.handle ? button("Permitir acesso", "allow", BTN_MAIN) + button("Trocar pasta", "choose", BTN) : button("Escolher pasta", "choose", BTN_MAIN)}${button("Baixar backup (.json)", "downloadCurrent", BTN)}</div>
          </div></div>`;
        return;
      }

      const off = this.busy, pdf = !!APP.currentPdfRecord?.data;
      body.innerHTML = `
        <div class="library-explorer-scope latex-studio-shell">
          <div class="folder-ex-box">
            <div class="latex-studio-ex-shell" id="folder-ex-shell" tabindex="0">
              <div class="latex-studio-ex-nav">
                <button type="button" class="latex-studio-ex-back-btn" id="folder-ex-back" title="Voltar" aria-label="Voltar">←</button>
                <div class="latex-studio-ex-crumbs" id="folder-ex-crumbs"></div>
                <div class="latex-studio-ex-actions">
                  ${toolButton("Baixar backup (.json)", "downloadCurrent", off, "M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1M12 16V4M8 8l4-4 4 4")}
                  ${toolButton("Salvar documento atual", "saveCurrent", off || !APP.currentPaper, "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M12.500 11v6M10 14.500l2.500 2.500 2.500-2.500")}
                  ${toolButton("Salvar PDF ativo", "savePdf", off || !pdf, "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M10.500 18v-6h2a1.800 1.800 0 0 1 0 3.600h-2")}
                  ${toolButton("Salvar toda a biblioteca", "saveAll", off, "M4 4h4v16H4zM8 4h4v16H8zM13.500 5l3.900-1 3.600 15-3.900 1z")}
                  <span class="folder-ex-sep"></span>
                  ${toolButton("Trocar pasta", "choose", off, `${FOLDER}M8.500 12h7M13.500 10l2 2-2 2M15.500 16h-7M10.500 14l-2 2 2 2`)}
                  ${toolButton("Nova pasta", "createFolder", off, `${FOLDER}M12 11v6M9 14h6`)}
                  ${toolButton("Atualizar", "refresh", off, "M20 12a8 8 0 1 1-2.34-5.66L20 8.500M20 3.500v5h-5")}
                </div>
              </div>
              ${APP.currentPaper && pdf ? `<label class="folder-ex-pdf"><input id="folder-include-pdf" type="checkbox" /> <span>Incluir o PDF ao salvar o documento atual</span></label>` : ""}
              <div class="latex-studio-ex-grid" id="folder-ex-grid"></div>
              <div class="latex-studio-ex-foot"><span id="folder-ex-count"></span><span>Duplo clique abre · botão direito: opções · arraste para mover</span></div>
            </div>
          </div>
        </div>`;
      this.el = body;
      this.rootName = this.handle.name;
      this.bindContent();
      this.render();
    }
  });

  // o pop-up de ajuda fecha ao clicar fora dele
  document.addEventListener("pointerdown", (ev) => {
    if (!ev.target.closest?.("#gdrive-help, #gdrive-help-btn") && document.getElementById("gdrive-help")) FolderSync.toggleHelp(false);
  });

  root.FolderSync = FolderSync;
})(window);
