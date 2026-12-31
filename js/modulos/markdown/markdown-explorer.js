/* A janela de arquivos: ícones, arrastar, renomear e o menu de cada item. */
(function () {
  const { esc } = window.MarkdownStudioBase;

  function explorerFolderSvg() {
    return `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
      <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>
      <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
      <path d="M23 27h18M23 32h14M23 37h10" stroke="#365314" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }

  Object.assign(window.MarkdownStudioParts ||= {}, {
    toggleFilesWin(forceState) {
      const next = typeof forceState === "boolean" ? forceState : !this.explorer.open;
      this.explorer.open = next;
      const win = document.getElementById("md-studio-files-win");
      const btn = document.getElementById("md-studio-files-btn");
      if (win) win.classList.toggle("open", next);
      if (btn) {
        btn.setAttribute("aria-pressed", next ? "true" : "false");
        btn.setAttribute("data-active", next ? "true" : "false");
      }
      if (next) {
        this.closeConfigMenu();
        this.closeExportMenu();
        this.renderExplorer();
        const shell = document.getElementById("md-studio-ex-shell");
        if (shell) shell.focus({ preventScroll: true });
      } else {
        this.closeExplorerCtxMenu();
      }
    },

    closeExplorerCtxMenu() {
      const ctx = document.getElementById("md-studio-ex-ctx");
      if (!ctx) return;
      ctx.classList.remove("open");
      ctx.innerHTML = "";
    },

    openExplorerCtxMenu(x, y, items) {
      const ctx = document.getElementById("md-studio-ex-ctx");
      if (!ctx) return;
      ctx.innerHTML = items.map((it, idx) => (
        it.sep
          ? `<div class="md-studio-ex-ctx-sep"></div>`
          : `<button type="button" class="md-studio-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-idx="${idx}" role="menuitem">${esc(it.label)}</button>`
      )).join("");
      ctx.querySelectorAll(".md-studio-ex-ctx-btn").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const it = items[Number(btn.dataset.idx)];
          this.closeExplorerCtxMenu();
          if (it && typeof it.onClick === "function") it.onClick();
        });
      });
      ctx.classList.add("open");
      this.explorer.ctxOpenedAt = Date.now();
      const w = ctx.offsetWidth || 180;
      const h = ctx.offsetHeight || 120;
      ctx.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(x)))}px`;
      ctx.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, Math.round(y)))}px`;
    },

    navigateExplorer(folderId) {
      this.explorer.currentFolderId = folderId ?? null;
      this.explorer.selected = null;
      this.explorer.renaming = null;
      this.closeExplorerCtxMenu();
      this.renderExplorer();
    },

    openExplorerItem(kind, id, closeAfter) {
      if (kind === "folder") {
        this.navigateExplorer(id);
        return;
      }
      this.selectDoc(id);
      if (closeAfter || window.innerWidth <= 640) {
        this.toggleFilesWin(false);
      }
    },

    startExplorerRename(kind, id) {
      this.explorer.selected = { kind, id };
      this.explorer.renaming = { kind, id };
      this.renderExplorer();
    },

    commitExplorerRename(kind, id, rawValue, commit) {
      this.explorer.renaming = null;
      const item = kind === "folder" ? this.getFolderById(id) : this.getDocById(id);
      if (!item || !commit) {
        this.renderExplorer();
        return;
      }
      let name = String(rawValue || "").trim();
      if (kind === "doc") {
        name = name.replace(/\.(md|markdown|txt)$/i, "").trim();
      }
      if (!name || name === this.getItemName(kind, item)) {
        this.renderExplorer();
        return;
      }
      const parentId = item.parentId ?? null;
      const siblings = (kind === "folder" ? this.getSubfolders(parentId) : this.getDocsInFolder(parentId))
        .filter(i => i.id !== id)
        .map(i => this.getItemName(kind, i).toLowerCase());
      if (siblings.includes(name.toLowerCase())) {
        if (typeof showToast === "function") {
          showToast(`Já existe "${name}" nesta pasta.`, "warning");
        }
        this.renderExplorer();
        return;
      }
      if (kind === "folder") {
        item.name = name;
      } else {
        item.title = `${name}.md`;
        item.updatedAt = Date.now();
        if (id === this.state.activeDocId) {
          const titleInput = document.getElementById("md-studio-title-input");
          if (titleInput) titleInput.value = name;
        }
      }
      this.saveNow();
      this.renderExplorer();
    },

    explorerTileHtml(kind, item) {
      const sel = this.explorer.selected;
      const ren = this.explorer.renaming;
      const isSel = sel && sel.kind === kind && sel.id === item.id;
      const isRen = ren && ren.kind === kind && ren.id === item.id;
      const isOpen = kind === "doc" && item.id === this.state.activeDocId;
      const baseName = this.getItemName(kind, item);
      const label = kind === "folder" ? baseName : `${baseName}.md`;
      const hint = kind === "folder"
        ? `${baseName} (duplo clique para abrir)`
        : `${baseName}.md (duplo clique para abrir)${isOpen ? " — aberto no editor" : ""}`;
      return `<div class="md-studio-ex-tile${isSel ? " is-selected" : ""}${isOpen ? " is-open" : ""}"
        data-kind="${kind}" data-id="${esc(item.id)}" role="button" tabindex="-1"
        aria-label="${esc((kind === "folder" ? "Pasta " : "Documento ") + label)}"
        ${isRen ? "" : 'draggable="true"'} title="${esc(item.vinculo ? `${hint} — vinculado a ${item.vinculo.nome}` : hint)}">
        <div class="md-studio-ex-icon">${kind === "folder" ? explorerFolderSvg() : FileIcons.svg("markdown") + this.linkBadgeHtml(item)}</div>
        ${isRen
          ? `<input type="text" class="md-studio-ex-rename-inp" value="${esc(baseName)}" aria-label="Renomear ${esc(label)}" />`
          : `<div class="md-studio-ex-label">${esc(label)}</div>`}
      </div>`;
    },

    bindExplorerDropTarget(el, destFolderId) {
      if (!el) return;
      el.addEventListener("dragover", (ev) => {
        const drag = this.explorer.dragging;
        if (!drag) return;
        if (drag.kind === "folder" && (drag.id === destFolderId || this.isDescendantFolder(destFolderId, drag.id))) {
          return;
        }
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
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
        const drag = this.explorer.dragging;
        this.explorer.dragging = null;
        if (drag) this.moveItem(drag.kind, drag.id, destFolderId);
      });
    },

    openExplorerItemMenu(kind, id, x, y) {
      this.explorer.selected = { kind, id };
      this.renderExplorer();
      this.openExplorerCtxMenu(x, y, [
        {
          label: kind === "folder" ? "Abrir pasta" : "Abrir documento",
          onClick: () => this.openExplorerItem(kind, id)
        },
        {
          label: "Renomear",
          onClick: () => this.startExplorerRename(kind, id)
        },
        ...(kind === "doc" ? this.linkMenuItems(this.getDocById(id)) : []),
        { sep: true },
        {
          label: "Excluir",
          danger: true,
          onClick: () => this.deleteItem(kind, id)
        }
      ]);
    },

    bindExplorerTile(tile) {
      const kind = tile.dataset.kind;
      const id = tile.dataset.id;
      const ren = this.explorer.renaming;
      if (ren && ren.kind === kind && ren.id === id) {
        const inp = tile.querySelector(".md-studio-ex-rename-inp");
        if (!inp) return;
        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          this.commitExplorerRename(kind, id, inp.value, commit);
        };
        ["pointerdown", "click", "dblclick", "contextmenu"].forEach(evName => {
          inp.addEventListener(evName, (ev) => ev.stopPropagation());
        });
        inp.addEventListener("keydown", (ev) => {
          ev.stopPropagation();
          if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
          else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
        });
        inp.addEventListener("blur", () => finish(true));
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        return;
      }

      tile.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (Date.now() < this.explorer.suppressClickUntil) return;
        this.closeExplorerCtxMenu();
        this.explorer.selected = { kind, id };
        this.renderExplorer();
        const shell = document.getElementById("md-studio-ex-shell");
        if (shell) shell.focus({ preventScroll: true });
      });

      tile.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        this.closeExplorerCtxMenu();
        this.openExplorerItem(kind, id, !(ev.ctrlKey || ev.metaKey)); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
      });

      tile.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (Date.now() - this.explorer.ctxOpenedAt < 600) return;
        this.openExplorerItemMenu(kind, id, ev.clientX, ev.clientY);
      });

      let touchTimer = null;
      let tx = 0;
      let ty = 0;
      tile.addEventListener("pointerdown", (ev) => {
        if (ev.pointerType === "mouse") return;
        tx = ev.clientX;
        ty = ev.clientY;
        clearTimeout(touchTimer);
        touchTimer = setTimeout(() => {
          this.explorer.suppressClickUntil = Date.now() + 600;
          this.openExplorerItemMenu(kind, id, tx, ty);
        }, 550);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(evName => {
        tile.addEventListener(evName, () => clearTimeout(touchTimer));
      });
      tile.addEventListener("pointermove", (ev) => {
        if (Math.abs(ev.clientX - tx) > 10 || Math.abs(ev.clientY - ty) > 10) {
          clearTimeout(touchTimer);
        }
      });

      tile.addEventListener("dragstart", (ev) => {
        this.explorer.dragging = { kind, id };
        tile.classList.add("is-dragging");
        ev.dataTransfer.effectAllowed = "move";
        try { ev.dataTransfer.setData("text/plain", `${kind}:${id}`); } catch (_) {}
      });
      tile.addEventListener("dragend", () => {
        this.explorer.dragging = null;
        tile.classList.remove("is-dragging");
        document.querySelectorAll("#md-studio-files-win .is-drop-target").forEach(el => {
          el.classList.remove("is-drop-target");
        });
      });

      if (kind === "folder") {
        this.bindExplorerDropTarget(tile, id);
      }
    },

    renderExplorer() {
      const grid = document.getElementById("md-studio-ex-grid");
      const crumbsEl = document.getElementById("md-studio-ex-crumbs");
      const backBtn = document.getElementById("md-studio-ex-back");
      const countEl = document.getElementById("md-studio-ex-count");
      if (!grid || !crumbsEl) return;

      if (this.explorer.currentFolderId !== null && !this.getFolderById(this.explorer.currentFolderId)) {
        this.explorer.currentFolderId = null;
      }

      const crumbs = this.getBreadcrumbs(this.explorer.currentFolderId);
      if (backBtn) backBtn.disabled = crumbs.length <= 1;

      crumbsEl.innerHTML = crumbs.map((c, idx) => (
        `${idx > 0 ? '<span class="md-studio-ex-crumb-sep">›</span>' : ""}` +
        `<button type="button" class="md-studio-ex-crumb${idx === crumbs.length - 1 ? " is-current" : ""}" data-crumb="${idx}">${esc(c.name)}</button>`
      )).join("");

      crumbsEl.querySelectorAll(".md-studio-ex-crumb").forEach(btn => {
        const idx = Number(btn.dataset.crumb);
        if (idx === crumbs.length - 1) return;
        const targetId = crumbs[idx].id;
        btn.addEventListener("click", () => this.navigateExplorer(targetId));
        this.bindExplorerDropTarget(btn, targetId);
      });

      const folders = this.getSubfolders(this.explorer.currentFolderId);
      const docs = this.getDocsInFolder(this.explorer.currentFolderId);

      if (!folders.length && !docs.length) {
        grid.innerHTML = `<div class="md-studio-ex-empty">Pasta vazia. Clique com o botão direito para criar um novo documento ou pasta.</div>`;
      } else {
        grid.innerHTML =
          folders.map(f => this.explorerTileHtml("folder", f)).join("") +
          docs.map(d => this.explorerTileHtml("doc", d)).join("");
        grid.querySelectorAll(".md-studio-ex-tile").forEach(tile => this.bindExplorerTile(tile));
      }
      window.PDFileFx.enter("markdown", this.explorer.currentFolderId ?? "", grid);

      if (countEl) {
        const parts = [];
        if (folders.length) parts.push(`${folders.length} ${folders.length === 1 ? "pasta" : "pastas"}`);
        if (docs.length) parts.push(`${docs.length} ${docs.length === 1 ? "documento" : "documentos"}`);
        countEl.textContent = parts.length ? parts.join(" · ") : "0 itens";
      }
    },

    bindExplorerWindow() {
      const win = document.getElementById("md-studio-files-win");
      const head = document.getElementById("md-studio-files-head");
      const shell = document.getElementById("md-studio-ex-shell");
      const grid = document.getElementById("md-studio-ex-grid");
      const backBtn = document.getElementById("md-studio-ex-back");
      if (!win || !head || !shell || !grid) return;

      if (backBtn) {
        backBtn.addEventListener("click", () => {
          const crumbs = this.getBreadcrumbs(this.explorer.currentFolderId);
          if (crumbs.length > 1) this.navigateExplorer(crumbs[crumbs.length - 2].id);
        });
      }

      // Arrastar janela pelo cabeçalho
      let draggingWin = null;
      head.addEventListener("pointerdown", (ev) => {
        if (ev.target.closest("button")) return;
        const rect = win.getBoundingClientRect();
        draggingWin = { dx: ev.clientX - rect.left, dy: ev.clientY - rect.top };
        try { head.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
      });
      head.addEventListener("pointermove", (ev) => {
        if (!draggingWin) return;
        const maxX = Math.max(0, window.innerWidth - 80);
        const maxY = Math.max(0, window.innerHeight - 40);
        const left = Math.max(0, Math.min(maxX, Math.round(ev.clientX - draggingWin.dx)));
        const top = Math.max(0, Math.min(maxY, Math.round(ev.clientY - draggingWin.dy)));
        win.style.left = `${left}px`;
        win.style.top = `${top}px`;
        this.explorer.winStyle = { ...(this.explorer.winStyle || {}), left: `${left}px`, top: `${top}px` };
      });
      ["pointerup", "pointercancel"].forEach(evName => {
        head.addEventListener(evName, () => { draggingWin = null; });
      });

      // Preservar dimensões redimensionadas entre re-renderizações
      if (typeof ResizeObserver === "function") {
        const ro = new ResizeObserver(() => {
          if (!this.explorer.open || window.innerWidth <= 640) return;
          if (win.style.width && win.style.height) {
            this.explorer.winStyle = {
              ...(this.explorer.winStyle || {}),
              width: win.style.width,
              height: win.style.height
            };
          }
        });
        ro.observe(win);
      }

      // Clique no vazio desmarca seleção; botão direito abre menu de criação
      grid.addEventListener("click", () => {
        this.closeExplorerCtxMenu();
        if (this.explorer.selected) {
          this.explorer.selected = null;
          this.renderExplorer();
        }
      });
      grid.addEventListener("contextmenu", (ev) => {
        if (ev.target.closest(".md-studio-ex-tile")) return;
        ev.preventDefault();
        ev.stopPropagation();
        this.openExplorerCtxMenu(ev.clientX, ev.clientY, [
          { label: "Novo documento", onClick: () => this.createNewDoc() },
          { label: "Nova pasta", onClick: () => this.createNewFolder() },
          { sep: true },
          { label: "Importar .md…", onClick: () => this.triggerImport() }
        ]);
      });

      // Atalhos de teclado do gerenciador
      shell.addEventListener("keydown", (ev) => {
        if (this.explorer.renaming) return;
        if (ev.target.closest("button, input")) return;
        const sel = this.explorer.selected;
        if (ev.key === "F2" && sel) {
          ev.preventDefault();
          this.startExplorerRename(sel.kind, sel.id);
        } else if (ev.key === "Delete" && sel) {
          ev.preventDefault();
          this.deleteItem(sel.kind, sel.id);
        } else if (ev.key === "Enter" && sel) {
          ev.preventDefault();
          this.openExplorerItem(sel.kind, sel.id);
        } else if (ev.key === "Backspace" && this.explorer.currentFolderId !== null) {
          ev.preventDefault();
          const crumbs = this.getBreadcrumbs(this.explorer.currentFolderId);
          if (crumbs.length > 1) this.navigateExplorer(crumbs[crumbs.length - 2].id);
        } else if (ev.key === "Escape") {
          this.closeExplorerCtxMenu();
        }
      });
    }
  });
})();
