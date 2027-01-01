/* Os arquivos do projeto na tela: as abas abertas e a janela de arquivos e pastas. */
(function (root) {
  "use strict";
  const { genId, escHtml, normalizePath, dirOf, baseOf, detectKind, exFolderSvg, freePath } = root.LatexFiles;

  const toast = (message, type) => { if (typeof showToast === "function") showToast(message, type); };

  // Leva a pasta (arquivos e subpastas) para outro caminho. Não junta com uma que já existe: arquivos se repetiriam
  function moveDir(proj, oldDir, newDir) {
    if (oldDir === newDir) return false;
    const inside = (p, dir) => p === dir || p.startsWith(`${dir}/`);
    const moved = (p) => newDir + p.slice(oldDir.length);
    const others = [...proj.files.map(f => normalizePath(f.path)), ...(proj.emptyFolders || []).map(normalizePath)].filter(p => !inside(p, oldDir));
    if (others.some(p => inside(p, newDir))) {
      toast(`Já existe "${baseOf(newDir)}" nesta pasta.`, "warning");
      return false;
    }
    if (inside(normalizePath(proj.entrypoint), oldDir)) proj.entrypoint = moved(normalizePath(proj.entrypoint));
    proj.files.forEach(f => {
      const p = normalizePath(f.path);
      if (inside(p, oldDir)) f.path = moved(p);
    });
    proj.emptyFolders = (proj.emptyFolders || []).map(normalizePath).map(ef => inside(ef, oldDir) ? moved(ef) : ef);
    return true;
  }

  Object.assign(root.LatexStudio, {
    /* -------------------- ABAS DE ARQUIVOS -------------------- */
    openFileTab(fileId) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const file = proj.files.find(f => f.id === fileId);
      if (!file || file.kind === "image") return;
      if (!Array.isArray(proj.openFileIds)) proj.openFileIds = [];
      if (!proj.openFileIds.includes(fileId)) proj.openFileIds.push(fileId);
      proj.activeFileId = fileId;
      this.scheduleSave();
      this.renderFileTabs();
      this.showActiveFile();
      if (this.explorer.open) this.renderExplorer();
    },

    closeFileTab(fileId, ev) {
      if (ev) ev.stopPropagation();
      const proj = this.getActiveProject();
      if (!proj || !Array.isArray(proj.openFileIds)) return;
      const idx = proj.openFileIds.indexOf(fileId);
      if (idx < 0) return;
      proj.openFileIds.splice(idx, 1);
      if (proj.activeFileId === fileId) {
        const nextId = proj.openFileIds[Math.max(0, idx - 1)] || null;
        proj.activeFileId = nextId || "";
        this.showActiveFile();
      }
      this.scheduleSave();
      this.renderFileTabs();
      if (this.explorer.open) this.renderExplorer();
    },

    // Põe o arquivo ativo no editor; o que foi calculado sobre o texto anterior não vale mais
    showActiveFile() {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta) return;
      ta.value = this.getActiveFile()?.content || "";
      ta.scrollTop = 0;
      this.closeAutocomplete();
      this.syncEditorVisuals();
      if (this.state.findOpen) this.updateFindMatches();
    },

    renderFileTabs() {
      const host = document.getElementById("latex-studio-file-tabs");
      const proj = this.getActiveProject();
      if (!host || !proj) return;
      if (!Array.isArray(proj.openFileIds) || !proj.openFileIds.length) {
        const first = this.getActiveFile();
        proj.openFileIds = first ? [first.id] : [];
      }
      const tabs = proj.openFileIds.map(id => proj.files.find(f => f.id === id)).filter(Boolean);
      host.innerHTML = tabs.map(f => {
        const isAct = f.id === proj.activeFileId;
        const isMain = normalizePath(f.path) === normalizePath(proj.entrypoint);
        const dotCls = f.kind === "bib" ? "bib" : (f.kind === "image" ? "img" : "tex");
        return `<div class="latex-studio-file-tab${isAct ? " active" : ""}" onclick="LatexStudio.openFileTab('${escHtml(f.id)}')">
          <span class="dot ${dotCls}"></span>
          ${isMain ? `<span class="star" title="Arquivo principal">★</span>` : ""}
          <span class="tab-name" title="${escHtml(f.path)}">${escHtml(baseOf(f.path))}</span>
          <button type="button" class="tab-close" onclick="LatexStudio.closeFileTab('${escHtml(f.id)}', event)" title="Fechar aba">✕</button>
        </div>`;
      }).join("");
      this.syncEmptyEditor();
    },

    syncEmptyEditor() {
      const empty = this.getActiveProject()?.activeFileId === "";
      document.getElementById("latex-studio-editor-wrap")?.classList.toggle("is-empty", empty);
      const ta = document.getElementById("latex-studio-textarea");
      if (ta) ta.disabled = empty;
      const stats = document.getElementById("latex-studio-stats");
      if (empty && stats) stats.textContent = "";
    },

    /* -------------------- GERENCIADOR DE ARQUIVOS FLUTUANTE -------------------- */
    toggleFilesWin(force) {
      this.explorer.open = typeof force === "boolean" ? force : !this.explorer.open;
      const win = document.getElementById("latex-studio-files-win");
      const btn = document.getElementById("latex-studio-files-btn");
      if (win) win.classList.toggle("open", this.explorer.open);
      if (btn) {
        btn.classList.toggle("on", this.explorer.open);
        btn.setAttribute("aria-pressed", String(this.explorer.open));
      }
      if (this.explorer.open) {
        this.closeMenus();
        this.renderExplorer();
        document.getElementById("latex-studio-ex-shell")?.focus({ preventScroll: true });
      } else {
        this.closeExplorerCtx();
      }
    },

    listExplorerEntries(cwd) {
      const proj = this.getActiveProject();
      if (!proj) return { folders: [], files: [] };
      const prefix = cwd ? `${cwd}/` : "";
      const folderSet = new Set();
      const files = [];
      (proj.emptyFolders || []).forEach(ef => {
        const clean = normalizePath(ef);
        if (!clean || (prefix && !clean.startsWith(prefix))) return;
        const rest = clean.slice(prefix.length);
        const firstSeg = rest.split("/")[0];
        if (firstSeg) folderSet.add(firstSeg);
      });
      proj.files.forEach(f => {
        const clean = normalizePath(f.path);
        if (prefix && !clean.startsWith(prefix)) return;
        const rest = clean.slice(prefix.length);
        if (rest.includes("/")) {
          folderSet.add(rest.split("/")[0]);
        } else {
          files.push(f);
        }
      });
      const cmp = (a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
      return {
        folders: Array.from(folderSet).sort(cmp).map(name => ({
          id: prefix + name,
          name,
          path: prefix + name
        })),
        files: files.sort((a, b) => cmp(baseOf(a.path), baseOf(b.path)))
      };
    },

    renderExplorer() {
      const proj = this.getActiveProject();
      const grid = document.getElementById("latex-studio-ex-grid");
      const crumbsEl = document.getElementById("latex-studio-ex-crumbs");
      const backBtn = document.getElementById("latex-studio-ex-back");
      const countEl = document.getElementById("latex-studio-ex-count");
      const projLbl = document.getElementById("latex-studio-files-proj");
      if (!proj || !grid || !crumbsEl) return;
      if (projLbl) projLbl.textContent = proj.name;

      const segs = this.explorer.cwd ? this.explorer.cwd.split("/").filter(Boolean) : [];
      const crumbs = [{ name: proj.name, path: "" }];
      segs.forEach((s, idx) => crumbs.push({ name: s, path: segs.slice(0, idx + 1).join("/") }));
      if (backBtn) backBtn.disabled = crumbs.length <= 1;
      crumbsEl.innerHTML = crumbs.map((c, idx) =>
        `${idx > 0 ? '<span class="latex-studio-ex-crumb-sep">›</span>' : ""}` +
        `<button type="button" class="latex-studio-ex-crumb${idx === crumbs.length - 1 ? " is-current" : ""}" data-lx-crumb="${escHtml(c.path)}">${escHtml(c.name)}</button>`
      ).join("");
      crumbsEl.querySelectorAll("[data-lx-crumb]").forEach((btn, idx) => {
        if (idx === crumbs.length - 1) return;
        const targetPath = btn.dataset.lxCrumb;
        btn.addEventListener("click", () => {
          this.explorer.cwd = targetPath;
          this.explorer.selected = null;
          this.explorer.renaming = null;
          this.renderExplorer();
        });
        this.bindDropTarget(btn, targetPath);
      });

      const { folders, files } = this.listExplorerEntries(this.explorer.cwd);
      const sel = this.explorer.selected;
      const ren = this.explorer.renaming;
      if (!folders.length && !files.length) {
        grid.innerHTML = `<div class="latex-studio-ex-empty">Pasta vazia. Botão direito para criar arquivo ou pasta.</div>`;
      } else {
        const folderHtml = folders.map(fo => {
          const isSel = sel && sel.kind === "folder" && sel.id === fo.id;
          const isRen = ren && ren.kind === "folder" && ren.id === fo.id;
          return `<div class="latex-studio-ex-tile${isSel ? " is-selected" : ""}" data-kind="folder" data-id="${escHtml(fo.id)}" ${isRen ? "" : 'draggable="true"'}>
            <div class="latex-studio-ex-icon">${exFolderSvg()}</div>
            ${isRen
              ? `<input type="text" class="latex-studio-ex-rename-inp" value="${escHtml(fo.name)}" />`
              : `<div class="latex-studio-ex-label">${escHtml(fo.name)}</div>`}
          </div>`;
        }).join("");
        const fileHtml = files.map(fi => {
          const isSel = sel && sel.kind === "file" && sel.id === fi.id;
          const isRen = ren && ren.kind === "file" && ren.id === fi.id;
          const isOpen = (proj.openFileIds || []).includes(fi.id);
          const isMain = normalizePath(fi.path) === normalizePath(proj.entrypoint);
          return `<div class="latex-studio-ex-tile${isSel ? " is-selected" : ""}${isOpen ? " is-open" : ""}" data-kind="file" data-id="${escHtml(fi.id)}" ${isRen ? "" : 'draggable="true"'} title="${escHtml(fi.path)}">
            ${isMain ? `<span class="main-star" title="Arquivo principal">★</span>` : ""}
            <div class="latex-studio-ex-icon">${fi.kind === "image" ? `<img class="latex-studio-ex-thumb" src="${escHtml(fi.content)}" alt="" draggable="false" />` : FileIcons.svg(FileIcons.typeOf(fi.path, "tex"), "latex-studio-ex-icon-svg")}</div>
            ${isRen
              ? `<input type="text" class="latex-studio-ex-rename-inp" value="${escHtml(baseOf(fi.path))}" />`
              : `<div class="latex-studio-ex-label">${escHtml(baseOf(fi.path))}</div>`}
          </div>`;
        }).join("");
        grid.innerHTML = folderHtml + fileHtml;
        grid.querySelectorAll(".latex-studio-ex-tile").forEach(tile => this.bindExplorerTile(tile));
      }
      window.PDFileFx.enter("latex", `${proj.name}/${this.explorer.cwd}`, grid);

      if (countEl) {
        const parts = [];
        if (folders.length) parts.push(`${folders.length} ${folders.length === 1 ? "pasta" : "pastas"}`);
        if (files.length) parts.push(`${files.length} ${files.length === 1 ? "arquivo" : "arquivos"}`);
        countEl.textContent = parts.length ? parts.join(" · ") : "0 itens";
      }
    },

    bindExplorerTile(tile) {
      const kind = tile.dataset.kind;
      const id = tile.dataset.id;
      const ren = this.explorer.renaming;
      if (ren && ren.kind === kind && ren.id === id) {
        const inp = tile.querySelector(".latex-studio-ex-rename-inp");
        if (!inp) return;
        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          this.commitExplorerRename(kind, id, inp.value, commit);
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
        if (Date.now() < this.explorer.suppressClickUntil) return;
        this.closeExplorerCtx();
        this.explorer.selected = { kind, id };
        this.renderExplorer();
      });
      tile.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        this.openExplorerItem(kind, id, !(ev.ctrlKey || ev.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });
      tile.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (Date.now() - this.explorer.ctxOpenedAt < 600) return;
        this.openExplorerItemMenu(kind, id, ev.clientX, ev.clientY);
      });
      let touchTimer = null, tx = 0, ty = 0;
      tile.addEventListener("pointerdown", (ev) => {
        if (ev.pointerType === "mouse") return;
        tx = ev.clientX; ty = ev.clientY;
        clearTimeout(touchTimer);
        touchTimer = setTimeout(() => {
          this.explorer.suppressClickUntil = Date.now() + 600;
          this.openExplorerItemMenu(kind, id, tx, ty);
        }, 550);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(n => tile.addEventListener(n, () => clearTimeout(touchTimer)));
      tile.addEventListener("pointermove", (ev) => {
        if (Math.abs(ev.clientX - tx) > 10 || Math.abs(ev.clientY - ty) > 10) clearTimeout(touchTimer);
      });
      tile.addEventListener("dragstart", (ev) => {
        this.explorer.dragging = { kind, id };
        tile.classList.add("is-dragging");
        ev.dataTransfer.effectAllowed = "copyMove";
        ev.dataTransfer.setData("application/x-paperdash-file", id); // Firefox exige dados no arrasto
      });
      tile.addEventListener("dragend", () => {
        this.explorer.dragging = null;
        tile.classList.remove("is-dragging");
        document.querySelectorAll("#latex-studio-files-win .is-drop-target").forEach(e => e.classList.remove("is-drop-target"));
      });
      if (kind === "folder") this.bindDropTarget(tile, id);
    },

    bindDropTarget(el, targetFolder) {
      el.addEventListener("dragover", (ev) => {
        const d = this.explorer.dragging;
        if (!d) return;
        if (d.kind === "folder" && (targetFolder === d.id || targetFolder.startsWith(`${d.id}/`))) return;
        ev.preventDefault();
        el.classList.add("is-drop-target");
      });
      el.addEventListener("dragleave", (ev) => {
        if (el.contains(ev.relatedTarget)) return;
        el.classList.remove("is-drop-target");
      });
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove("is-drop-target");
        const d = this.explorer.dragging;
        this.explorer.dragging = null;
        if (d) this.moveExplorerItem(d.kind, d.id, targetFolder);
      });
    },

    moveExplorerItem(kind, id, targetFolder) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const prefix = targetFolder ? `${targetFolder}/` : "";
      if (kind === "file") {
        const f = proj.files.find(x => x.id === id);
        if (!f) return;
        const oldPath = normalizePath(f.path);
        const newPath = normalizePath(prefix + baseOf(oldPath));
        if (oldPath === newPath) return;
        if (proj.files.some(x => x.id !== id && normalizePath(x.path) === newPath)) {
          toast(`Já existe "${baseOf(newPath)}" nessa pasta.`, "warning");
          return;
        }
        f.path = newPath;
        if (normalizePath(proj.entrypoint) === oldPath) proj.entrypoint = newPath;
      } else {
        const oldDir = normalizePath(id);
        if (!moveDir(proj, oldDir, normalizePath(prefix + baseOf(oldDir)))) return;
      }
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    openExplorerItem(kind, id, closeAfter) {
      if (kind === "folder") {
        this.explorer.cwd = id;
        this.explorer.selected = null;
        this.renderExplorer();
        return;
      }
      const proj = this.getActiveProject();
      const file = proj?.files.find(f => f.id === id);
      if (!file) return;
      if (file.kind === "image") {
        if (typeof showToast === "function") showToast("Arraste a imagem para o texto ou use o botão direito.", "info");
        return;
      }
      this.openFileTab(id);
      if (closeAfter || window.innerWidth <= 640) this.toggleFilesWin(false);
    },

    commitExplorerRename(kind, id, rawName, commit) {
      this.explorer.renaming = null;
      const proj = this.getActiveProject();
      const clean = String(rawName || "").trim().replace(/[\\/]/g, "");
      if (!proj || !commit || !clean) { this.renderExplorer(); return; }
      if (kind === "file") {
        const f = proj.files.find(x => x.id === id);
        if (!f) { this.renderExplorer(); return; }
        const oldPath = normalizePath(f.path);
        const dir = dirOf(oldPath);
        let newPath = normalizePath(dir ? `${dir}/${clean}` : clean);
        // Uma imagem continua imagem mesmo que o nome novo venha sem a extensão
        if (f.kind === "image" && detectKind(newPath) !== "image") newPath += /\.[^./]+$/.exec(oldPath)?.[0] || ".png";
        if (proj.files.some(x => x.id !== id && normalizePath(x.path) === newPath)) {
          if (typeof showToast === "function") showToast(`Já existe "${clean}" nesta pasta.`, "warning");
          this.renderExplorer();
          return;
        }
        f.path = newPath;
        f.kind = detectKind(newPath);
        if (normalizePath(proj.entrypoint) === oldPath) proj.entrypoint = newPath;
      } else {
        const oldDir = normalizePath(id);
        const parent = dirOf(oldDir);
        moveDir(proj, oldDir, normalizePath(parent ? `${parent}/${clean}` : clean));
      }
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    createFile(ext = "tex") {
      const proj = this.getActiveProject();
      if (!proj) return;
      const prefix = this.explorer.cwd ? `${this.explorer.cwd}/` : "";
      let n = 1;
      let path = `${prefix}novo_${n}.${ext}`;
      while (proj.files.some(f => normalizePath(f.path) === path)) {
        n++;
        path = `${prefix}novo_${n}.${ext}`;
      }
      const file = {
        id: genId("f"),
        path,
        kind: ext === "bib" ? "bib" : "tex",
        updatedAt: Date.now(),
        content: ext === "bib" ? `@article{chave${n},\n  author = {},\n  title = {},\n  year = {2026}\n}\n` : `% ${path}\n\\section{Nova Seção}\n`
      };
      proj.files.push(file);
      this.explorer.selected = { kind: "file", id: file.id };
      this.explorer.renaming = { kind: "file", id: file.id };
      this.scheduleSave();
      this.renderExplorer();
    },

    createFolder() {
      const proj = this.getActiveProject();
      if (!proj) return;
      if (!Array.isArray(proj.emptyFolders)) proj.emptyFolders = [];
      const prefix = this.explorer.cwd ? `${this.explorer.cwd}/` : "";
      let n = 1;
      let folderPath = `${prefix}pasta_${n}`;
      while (proj.emptyFolders.includes(folderPath) || proj.files.some(f => normalizePath(f.path).startsWith(`${folderPath}/`))) {
        n++;
        folderPath = `${prefix}pasta_${n}`;
      }
      proj.emptyFolders.push(folderPath);
      this.explorer.selected = { kind: "folder", id: folderPath };
      this.explorer.renaming = { kind: "folder", id: folderPath };
      this.scheduleSave();
      this.renderExplorer();
    },

    deleteExplorerItem(kind, id) {
      window.PDFileFx.leave(document.getElementById("latex-studio-ex-grid"), id, () => this.removeExplorerItem(kind, id));
    },

    removeExplorerItem(kind, id) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const active = proj.activeFileId;
      if (kind === "file") {
        proj.files = proj.files.filter(f => f.id !== id);
      } else {
        const dir = normalizePath(id);
        proj.files = proj.files.filter(f => !normalizePath(f.path).startsWith(`${dir}/`));
        proj.emptyFolders = (proj.emptyFolders || []).filter(ef => ef !== dir && !ef.startsWith(`${dir}/`));
      }
      proj.openFileIds = (proj.openFileIds || []).filter(x => proj.files.some(f => f.id === x));
      // O arquivo aberto saiu: o editor passa a outro, para o texto excluído não ir parar nele
      if (active && !proj.files.some(f => f.id === active)) {
        proj.activeFileId = proj.openFileIds[0] || proj.files.find(f => f.kind !== "image")?.id || "";
        if (proj.activeFileId && !proj.openFileIds.includes(proj.activeFileId)) proj.openFileIds.push(proj.activeFileId);
        this.showActiveFile();
      }
      if (!proj.files.some(f => normalizePath(f.path) === normalizePath(proj.entrypoint))) {
        const texts = proj.files.filter(f => f.kind === "tex");
        const main = texts.find(f => normalizePath(f.path) === "main.tex") || texts[0];
        if (main) {
          proj.entrypoint = normalizePath(main.path);
          toast(`O arquivo principal agora é ${proj.entrypoint}.`, "info");
        }
      }
      this.explorer.selected = null;
      this.explorer.renaming = null;
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    setEntrypoint(fileId) {
      const proj = this.getActiveProject();
      const f = proj?.files.find(x => x.id === fileId);
      if (!proj || !f || f.kind !== "tex") return;
      proj.entrypoint = normalizePath(f.path);
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    openExplorerCtx(x, y, items) {
      const ctx = document.getElementById("latex-studio-ex-ctx");
      if (!ctx) return;
      ctx.innerHTML = items.map((it, idx) =>
        it.sep ? `<div class="latex-studio-ex-ctx-sep"></div>` :
        `<button type="button" class="latex-studio-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-ctx-idx="${idx}">${escHtml(it.label)}</button>`
      ).join("");
      ctx.querySelectorAll("[data-ctx-idx]").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const it = items[Number(btn.dataset.ctxIdx)];
          this.closeExplorerCtx();
          if (it?.onClick) it.onClick();
        });
      });
      ctx.classList.add("open");
      this.explorer.ctxOpenedAt = Date.now();
      const w = ctx.offsetWidth || 200, h = ctx.offsetHeight || 120;
      ctx.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(x)))}px`;
      ctx.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, Math.round(y)))}px`;
    },

    closeExplorerCtx() {
      const ctx = document.getElementById("latex-studio-ex-ctx");
      if (ctx) { ctx.classList.remove("open"); ctx.innerHTML = ""; }
    },

    openExplorerItemMenu(kind, id, x, y) {
      this.explorer.selected = { kind, id };
      this.renderExplorer();
      const proj = this.getActiveProject();
      const file = kind === "file" ? proj?.files.find(f => f.id === id) : null;
      const items = [
        { label: "Abrir", onClick: () => this.openExplorerItem(kind, id) },
        { label: "Renomear", onClick: () => { this.explorer.renaming = { kind, id }; this.renderExplorer(); } }
      ];
      if (file && file.kind === "image") {
        items[0] = { label: "Inserir no texto", onClick: () => this.insertImage(file) };
        items.push({ label: "Copiar \\includegraphics", onClick: () => {
          navigator.clipboard?.writeText(`\\includegraphics[width=0.7\\textwidth]{${normalizePath(file.path)}}`).then(() => {
            if (typeof showToast === "function") showToast("Código copiado.", "success");
          }).catch(() => {});
        } });
      }
      if (file && file.kind === "tex") {
        items.push({ label: "Definir como principal", onClick: () => this.setEntrypoint(id) });
      }
      items.push({ sep: true }, { label: "Excluir", danger: true, onClick: () => this.deleteExplorerItem(kind, id) });
      this.openExplorerCtx(x, y, items);
    },

    // `folder` indefinido = pasta atual do gerenciador. Resolve com os arquivos criados.
    handleImportFiles(fileList, folder) {
      const proj = this.getActiveProject();
      if (!proj || !fileList?.length) return Promise.resolve([]);
      // Um .json é o backup do projeto: entra primeiro, e o resto da seleção vem por cima dele
      const all = Array.from(fileList);
      const backup = all.find(f => /\.json$/i.test(f.name));
      if (backup) {
        const rest = all.filter(f => !/\.json$/i.test(f.name));
        return this.restoreBackup(backup).then(async (restored) => restored.concat(await this.handleImportFiles(rest, folder)));
      }
      const dir = folder ?? this.explorer.cwd;
      const prefix = dir ? `${dir}/` : "";
      const read = (file, asUrl) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        if (asUrl) reader.readAsDataURL(file); else reader.readAsText(file);
      });
      // Texto em UTF-8 ou, nos arquivos antigos, em Windows-1252. null se não for um arquivo de texto
      const readText = async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (/\.(pdf|zip|docx?|xlsx?|pptx?|odt)$/i.test(file.name) || bytes.includes(0)) return null;
        try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (_) { return new TextDecoder("windows-1252").decode(bytes); }
      };
      const jobs = Array.from(fileList).map(async (file) => {
        try {
          const kind = detectKind(file.name);
          let name = file.name;
          let content = kind === "image" ? await read(file, true) : await readText(file);
          if (content === null) {
            toast(`"${file.name}" não é um arquivo de texto; não foi importado.`, "error");
            return null;
          }
          if (kind === "image") {
            // espaços, acentos e símbolos quebram o \includegraphics
            name = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-");
            if (!/\.(png|jpe?g)$/i.test(name)) { // o LaTeX não lê webp/svg/gif
              content = await this.toPngDataUrl(content);
              name = name.replace(/\.[^.]+$/, "") + ".png";
            }
          }
          const wanted = normalizePath(prefix + name);
          const path = freePath(proj, wanted);
          if (path !== wanted && kind !== "image") toast(`Já existia "${baseOf(wanted)}": o novo entrou como "${baseOf(path)}".`, "info");
          const fObj = { id: genId("f"), path, kind, content, updatedAt: Date.now() };
          proj.files.push(fObj);
          return fObj;
        } catch (_) {
          if (typeof showToast === "function") showToast(`Não foi possível importar "${file.name}".`, "error");
          return null;
        }
      });
      return Promise.all(jobs).then((results) => {
        const added = results.filter(Boolean);
        this.scheduleSave();
        if (this.explorer.open) this.renderExplorer();
        const text = added.find(f => f.kind !== "image");
        if (text) this.openFileTab(text.id);
        this.renderInstantPreview(false);
        return added;
      });
    },

    bindExplorerWindow() {
      const win = document.getElementById("latex-studio-files-win");
      const head = document.getElementById("latex-studio-files-head");
      const grid = document.getElementById("latex-studio-ex-grid");
      const shell = document.getElementById("latex-studio-ex-shell");
      const backBtn = document.getElementById("latex-studio-ex-back");
      if (!win || !head || !grid || !shell) return;

      if (backBtn) {
        backBtn.addEventListener("click", () => {
          const dir = dirOf(this.explorer.cwd);
          this.explorer.cwd = dir;
          this.explorer.selected = null;
          this.renderExplorer();
        });
      }

      let dragWin = null;
      head.addEventListener("pointerdown", (ev) => {
        if (ev.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        dragWin = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
        try { head.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
      });
      head.addEventListener("pointermove", (ev) => {
        if (!dragWin) return;
        win.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - dragWin.dx))}px`;
        win.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dragWin.dy))}px`;
      });
      ["pointerup", "pointercancel"].forEach(n => head.addEventListener(n, () => { dragWin = null; }));

      grid.addEventListener("click", () => {
        this.closeExplorerCtx();
        if (this.explorer.selected) { this.explorer.selected = null; this.renderExplorer(); }
      });
      grid.addEventListener("contextmenu", (ev) => {
        if (ev.target.closest(".latex-studio-ex-tile")) return;
        ev.preventDefault();
        this.openExplorerCtx(ev.clientX, ev.clientY, [
          { label: "Novo arquivo .tex", onClick: () => this.createFile("tex") },
          { label: "Novo arquivo .bib", onClick: () => this.createFile("bib") },
          { label: "Nova pasta", onClick: () => this.createFolder() },
          { sep: true },
          { label: "Importar arquivo…", onClick: () => document.getElementById("latex-studio-import-input")?.click() }
        ]);
      });

      shell.addEventListener("keydown", (ev) => {
        if (this.explorer.renaming || ev.target.closest("button, input")) return;
        const sel = this.explorer.selected;
        if (ev.key === "F2" && sel) { ev.preventDefault(); this.explorer.renaming = sel; this.renderExplorer(); }
        else if (ev.key === "Delete" && sel) { ev.preventDefault(); this.deleteExplorerItem(sel.kind, sel.id); }
        else if (ev.key === "Enter" && sel) { ev.preventDefault(); this.openExplorerItem(sel.kind, sel.id); }
        else if (ev.key === "Backspace" && this.explorer.cwd) {
          ev.preventDefault();
          this.explorer.cwd = dirOf(this.explorer.cwd);
          this.renderExplorer();
        }
      });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
