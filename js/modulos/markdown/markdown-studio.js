/* =========================================================================
   MARKDOWN STUDIO — Editor de Código Markdown Completo (PaperDash)
   ========================================================================= */
/* Aqui ficam o estado, gravar, as opções da tela e a montagem dela. O resto do objeto vem dos outros arquivos da pasta, por assunto.
   Eles são carregados antes deste (ver modulo.json) e entram todos juntos no fim: MarkdownStudio só existe quando está completo. */
(function () {
  const { esc, storageKey, loadState } = window.MarkdownStudioBase;

  const MarkdownStudio = {
    state: loadState(),
    configMenuOpen: false,
    findOpen: false,
    findQuery: "",
    replaceQuery: "",
    findMatches: [],
    findIndex: -1,
    explorer: {
      open: false,
      currentFolderId: null,
      selected: null,   // { kind: "folder"|"doc", id }
      renaming: null,   // { kind: "folder"|"doc", id }
      dragging: null,   // { kind: "folder"|"doc", id }
      ctxOpenedAt: 0,
      suppressClickUntil: 0,
      winStyle: null    // { left, top, width, height }
    },
    _lastViewPointerType: "mouse",
    _saveTimer: null,
    _previewTimer: null,
    _scrollSyncLock: null,
    _scrollSyncUnlockTimer: null,
    _mermaidSeq: 0,
    _themeObserverAttached: false,

    getActiveDoc() {
      let doc = this.state.docs.find(d => d.id === this.state.activeDocId);
      if (!doc && this.state.docs.length > 0) {
        doc = this.state.docs[0];
        this.state.activeDocId = doc.id;
      }
      return doc || null;
    },

    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      // Com imagem no texto, o item vem em uma promessa (a imagem vai embutida no arquivo)
      item(d, path) {
        const made = (data) => ({ path, name: `${DiskFolders.safeName(MarkdownStudio.stripMdExt(d.title))}.md`, data });
        const text = MarkdownStudio.portableMarkdown(d.content);
        return typeof text === "string" ? made(text) : text.then(made);
      },
      current() { MarkdownStudio.saveNow(); return this.item(MarkdownStudio.getActiveDoc(), []); },
      all() {
        MarkdownStudio.saveNow();
        const items = MarkdownStudio.state.docs.map(d => this.item(d, MarkdownStudio.getBreadcrumbs(d.folderId ?? d.parentId ?? null).slice(1).map(c => DiskFolders.safeName(c.name))));
        return items.some(item => item.then) ? Promise.all(items) : items;
      },
      open: (file) => MarkdownStudio.handleImportFiles([file])
    },

    leaveProject() {
      if (this._saveTimer) this.saveNow();
      clearTimeout(this._previewTimer);
    },

    enterProject() {
      this.state = loadState();
      this._link = {};
      this._linkDialog?.();
      this.explorer.currentFolderId = null;
      this.explorer.selected = this.explorer.renaming = null;
    },

    saveNow() {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      if (this.state.locked) {
        this.setSaveStatus("Erro ao salvar");
        return;
      }
      try {
        localStorage.setItem(storageKey(), JSON.stringify(this.state));
        this._saveFailed = false;
        this.setSaveStatus("Salvo");
      } catch (err) {
        console.warn("Falha ao salvar MarkdownStudio:", err);
        this.setSaveStatus("Erro ao salvar");
        // Avisa uma vez (a etiqueta nem existe no modo Preview) e tenta de novo até conseguir
        if (!this._saveFailed && typeof showToast === "function") {
          showToast("Não foi possível salvar o Markdown: sem espaço no navegador. Exporte o documento ou libere espaço.", "error");
        }
        this._saveFailed = true;
        this._saveTimer = setTimeout(() => this.saveNow(), 5000);
      }
    },

    flushSave() {
      if (this._saveTimer) this.saveNow();
    },

    scheduleSave() {
      this.setSaveStatus("Salvando...");
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        this.saveNow();
      }, 400);
    },

    setSaveStatus(text) {
      const el = document.getElementById("md-studio-save-status");
      if (el) el.textContent = text;
    },

    updateActiveTitle(val) {
      const doc = this.getActiveDoc();
      if (!doc) return;
      const base = this.stripMdExt((val || "").trim());
      doc.title = `${base || "Sem título"}.md`;
      doc.updatedAt = Date.now();
      this.scheduleSave();
    },

    // Ao sair do campo: nome que já existe na pasta ganha número
    finishTitle() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      const name = this.stripMdExt(doc.title);
      const others = this.getDocsInFolder(doc.parentId ?? null)
        .filter(d => d !== doc)
        .map(d => this.stripMdExt(d.title).toLowerCase());
      if (others.includes(name.toLowerCase())) {
        let n = 2;
        while (others.includes(`${name} (${n})`.toLowerCase())) n++;
        doc.title = `${name} (${n}).md`;
        const input = document.getElementById("md-studio-title-input");
        if (input) input.value = `${name} (${n})`;
        this.saveNow();
      }
      if (this.explorer.open) this.renderExplorer();
    },

    setViewMode(mode) {
      if (!["editor", "split", "preview"].includes(mode)) return;
      this.state.viewMode = mode;
      this.saveNow();
      this.renderWorkspace();
    },

    syncConfigMenu() {
      const pairs = [
        ["md-studio-cfg-format", this.state.formatBarOpen],
        ["md-studio-cfg-wrap", this.state.wordWrap],
        ["md-studio-cfg-sync", this.state.syncScroll]
      ];
      pairs.forEach(([id, on]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("on", !!on);
        el.setAttribute("aria-checked", on ? "true" : "false");
      });
      const findBtn = document.getElementById("md-studio-cfg-find");
      if (findBtn) findBtn.classList.toggle("on", !!this.findOpen);
    },

    toggleConfigMenu(ev) {
      if (ev) ev.stopPropagation();
      this.closeExportMenu();
      const menu = document.getElementById("md-studio-config-menu");
      const btn = document.getElementById("md-studio-config-btn");
      if (!menu) return;
      const isHidden = menu.classList.toggle("hidden");
      this.configMenuOpen = !isHidden;
      if (btn) btn.setAttribute("aria-expanded", this.configMenuOpen ? "true" : "false");
      if (this.configMenuOpen) {
        this.syncConfigMenu();
      }
    },

    closeConfigMenu() {
      this.configMenuOpen = false;
      const menu = document.getElementById("md-studio-config-menu");
      const btn = document.getElementById("md-studio-config-btn");
      if (menu && !menu.classList.contains("hidden")) {
        menu.classList.add("hidden");
      }
      if (btn) btn.setAttribute("aria-expanded", "false");
    },

    toggleWordWrap() {
      this.state.wordWrap = !this.state.wordWrap;
      this.saveNow();
      const wrap = document.getElementById("md-studio-editor-wrap");
      if (wrap) wrap.classList.toggle("is-wrapped", this.state.wordWrap);
      this.syncConfigMenu();
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
    },

    toggleSyncScroll() {
      this.state.syncScroll = !this.state.syncScroll;
      this.saveNow();
      this.syncConfigMenu();
    },

    toggleFormatBar() {
      this.state.formatBarOpen = !this.state.formatBarOpen;
      this.saveNow();
      const bar = document.getElementById("md-studio-format-bar");
      if (bar) bar.classList.toggle("hidden", !this.state.formatBarOpen);
      this.syncConfigMenu();
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
    },

    bindViewDock() {
      const dock = document.getElementById("md-studio-view-dock");
      if (!dock) return;
      dock.addEventListener("pointerdown", (ev) => {
        this._lastViewPointerType = ev.pointerType || "mouse";
      });
      dock.querySelectorAll("[data-view]").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          const isTouch = ev.detail !== 0 &&
            (this._lastViewPointerType === "touch" || this._lastViewPointerType === "pen");
          if (isTouch && !btn.classList.contains("revealed")) {
            dock.querySelectorAll("[data-view]").forEach(o => o.classList.remove("revealed", "closed"));
            btn.classList.add("revealed");
            return;
          }
          const mode = btn.dataset.view;
          if (isTouch) {
            btn.classList.remove("revealed");
            btn.classList.add("closed");
          }
          this.setViewMode(mode);
        });
      });
      dock.addEventListener("mouseleave", () => {
        dock.querySelectorAll("[data-view]").forEach(b => b.classList.remove("revealed", "closed"));
      });
    },

    startSplitResize(e) {
      if (this.state.viewMode !== "split") return;
      e.preventDefault();
      const body = document.getElementById("md-studio-split-body");
      if (!body) return;

      const onMove = (ev) => {
        const rect = body.getBoundingClientRect();
        if (!rect.width) return;
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.min(80, Math.max(20, pct));
        this.state.splitRatio = clamped;
        body.style.setProperty("--md-split-pct", `${clamped}%`);
        const ta = document.getElementById("md-studio-textarea");
        if (ta && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        const ta = document.getElementById("md-studio-textarea");
        if (ta && typeof syncTypingRiseGeometry === "function") {
          requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
        }
        this.saveNow();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },

    resetSplitResize() {
      this.state.splitRatio = 50;
      const body = document.getElementById("md-studio-split-body");
      if (body) body.style.setProperty("--md-split-pct", "50%");
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
      this.saveNow();
    },

    attachGlobalListeners() {
      if (this._globalListenersAttached) return;
      this._globalListenersAttached = true;
      document.addEventListener("pointerdown", (ev) => {
        const ctx = document.getElementById("md-studio-ex-ctx");
        if (ctx && ctx.classList.contains("open") && !ctx.contains(ev.target)) {
          this.closeExplorerCtxMenu();
        }
        const dock = document.getElementById("md-studio-view-dock");
        if (dock && !dock.contains(ev.target)) {
          dock.querySelectorAll("[data-view]").forEach(b => b.classList.remove("revealed", "closed"));
        }
      }, true);
      document.addEventListener("click", (ev) => {
        const wrap = document.getElementById("md-studio-export-wrap");
        if (wrap && !wrap.contains(ev.target)) {
          this.closeExportMenu();
        }
        const cfgWrap = document.getElementById("md-studio-config-wrap");
        if (cfgWrap && !cfgWrap.contains(ev.target)) {
          this.closeConfigMenu();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          this.closeExportMenu();
          this.closeConfigMenu();
          this.closeExplorerCtxMenu();
          const dock = document.getElementById("md-studio-view-dock");
          if (dock) {
            dock.querySelectorAll("[data-view]").forEach(b => b.classList.remove("revealed", "closed"));
            if (dock.contains(document.activeElement)) {
              document.activeElement.blur();
            }
          }
          return;
        }
        if (ev.key === "Tab" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          if (typeof APP === "undefined" || APP.activeTab !== "markdown") return;
          const active = document.activeElement;
          const isEditable = active && (
            active.tagName === "TEXTAREA" ||
            active.tagName === "INPUT" ||
            active.tagName === "SELECT" ||
            active.isContentEditable
          );
          if (isEditable) return;
          // Só com o foco solto ou no resultado: em botões e janelas o Tab continua andando
          if (active && active !== document.body && !active.closest?.("#md-studio-preview")) return;
          ev.preventDefault();
          const nextMode = this.state.viewMode === "preview" ? "editor" : "preview";
          this.setViewMode(nextMode);
        }
      });
    },

    attachThemeObserver() {
      if (this._themeObserverAttached || typeof MutationObserver !== "function") return;
      this._themeObserverAttached = true;
      let prevDark = document.documentElement.classList.contains("dark");
      const obs = new MutationObserver(() => {
        const isDark = document.documentElement.classList.contains("dark");
        if (isDark === prevDark) return;
        prevDark = isDark;
        if (typeof APP !== "undefined" && APP.activeTab === "markdown") {
          this.renderPreview();
          const ta = document.getElementById("md-studio-textarea");
          if (ta && typeof syncTypingRiseGeometry === "function") {
            requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
          }
        }
      });
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    },

    renderWorkspace() {
      const main = document.getElementById("main-content");
      if (!main) return;
      this.attachThemeObserver();
      this.attachGlobalListeners();

      const doc = this.getActiveDoc();
      const s = this.state;
      const showEditor = s.viewMode === "editor" || s.viewMode === "split";
      const showPreview = s.viewMode === "preview" || s.viewMode === "split";
      const splitPct = s.splitRatio || 50;
      const viewModeLabels = { editor: "Editor", split: "Dividido", preview: "Preview" };
      const winStyle = this.explorer.winStyle || {};
      const winInlineStyle = [
        winStyle.left ? `left:${winStyle.left}` : "",
        winStyle.top ? `top:${winStyle.top}` : "",
        winStyle.width ? `width:${winStyle.width}` : "",
        winStyle.height ? `height:${winStyle.height}` : ""
      ].filter(Boolean).join(";");

      main.innerHTML = `
        <div class="md-studio-shell flex flex-col gap-2.5">
          <!-- Cabeçalho / Barra Superior -->
          <div class="md-studio-toolbar flex flex-col gap-2">
            <!-- Linha 1: Arquivos · Sumário | nome do arquivo (+ abinhas) | Exportar · Configurações -->
            <div class="md-studio-toolbar-row">
              <div class="flex items-center gap-1.5">
                <button id="md-studio-files-btn" type="button"
                  data-active="${this.explorer.open ? "true" : "false"}"
                  aria-pressed="${this.explorer.open ? "true" : "false"}"
                  onclick="MarkdownStudio.toggleFilesWin()"
                  title="Arquivos" aria-label="Arquivos"
                  class="md-studio-toggle-btn md-studio-icon-btn inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 transition">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  </svg>
                </button>
                <button id="md-studio-toc-btn" type="button"
                  data-active="${s.tocOpen ? "true" : "false"}"
                  aria-pressed="${s.tocOpen ? "true" : "false"}"
                  onclick="MarkdownStudio.toggleToc()"
                  title="Sumário" aria-label="Sumário"
                  class="md-studio-toggle-btn md-studio-icon-btn inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 transition">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" d="M4 5.5h16M7.5 12H20M11 18.5h9"/>
                    <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/>
                    <circle cx="7.5" cy="18.5" r="1" fill="currentColor" stroke="none"/>
                  </svg>
                </button>
                <button type="button" data-voice-btn data-voice-target="md-studio-textarea"
                  title="Ditar por voz" aria-label="Ditar por voz" aria-pressed="false"
                  class="md-studio-icon-btn inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 transition">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>
                  </svg>
                </button>
              </div>

              <!-- Nome do arquivo; sob ele, meio escondidas, as abinhas Editor/Dividido/Preview -->
              <div class="md-studio-title-zone" id="md-studio-title-zone">
                <div class="md-studio-title-wrap">
                  <input id="md-studio-title-input" type="text" value="${esc(this.stripMdExt(doc?.title || ""))}"
                    oninput="MarkdownStudio.updateActiveTitle(this.value)"
                    onchange="MarkdownStudio.finishTitle()"
                    placeholder="Nome do arquivo..."
                    aria-label="Nome do arquivo"
                    class="w-44 sm:w-56 text-center px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500" />
                  <button id="md-studio-link-btn" type="button" aria-haspopup="dialog" aria-expanded="false"
                    onclick="MarkdownStudio.onLinkButton(event)"
                    class="md-studio-link-btn px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 select-none shrink-0">.md</button>
                </div>
                <div class="md-studio-view-dock" id="md-studio-view-dock">
                  <div class="md-studio-view-seg" id="md-studio-view-seg" role="group"
                    aria-label="Modo de visualização"
                    title="Modo de visualização: ${viewModeLabels[s.viewMode] || "Dividido"}">
                    <button type="button" data-view="editor" title="Editor" aria-label="Editor"
                      aria-pressed="${s.viewMode === "editor" ? "true" : "false"}"
                      class="${s.viewMode === "editor" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M10.8 7 8 10l2.8 3M17.2 7 20 10l-2.8 3M15.3 6.2l-2.6 7.6"/></svg>
                    </button>
                    <button type="button" data-view="split" title="Dividido" aria-label="Dividido"
                      aria-pressed="${s.viewMode === "split" ? "true" : "false"}"
                      class="${s.viewMode === "split" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="23" height="15" rx="3"/><path d="M14 2.5v15"/><path d="M5.5 6.8h5M5.5 10h5M5.5 13.2h3.2"/><path stroke-width="2.6" d="M17.2 6.8h5.3"/><path d="M17.2 10.4h5.3M17.2 13.4h5.3"/></svg>
                    </button>
                    <button type="button" data-view="preview" title="Preview" aria-label="Preview"
                      aria-pressed="${s.viewMode === "preview" ? "true" : "false"}"
                      class="${s.viewMode === "preview" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M7 10c1.9-2.9 4.3-4.3 7-4.3S19.1 7.1 21 10c-1.9 2.9-4.3 4.3-7 4.3S8.9 12.9 7 10Z"/><circle cx="14" cy="10" r="2.1"/></svg>
                    </button>
                  </div>
                </div>
              </div>

              <div class="flex items-center justify-end gap-1.5 sm:flex-1">
                <div id="md-studio-export-wrap" class="relative shrink-0">
                  <button id="md-studio-export-btn" type="button" aria-haspopup="menu" aria-expanded="false"
                    onclick="MarkdownStudio.toggleExportMenu(event)"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
                    <span>Exportar</span>
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  <div id="md-studio-export-menu" role="menu"
                    class="hidden absolute right-0 top-full mt-1.5 z-40 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg p-1.5 flex flex-col gap-0.5">
                    <button type="button" role="menuitem" onclick="MarkdownStudio.closeExportMenu(); MarkdownStudio.exportMd();"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">.md</button>
                    <button type="button" role="menuitem" onclick="MarkdownStudio.closeExportMenu(); MarkdownStudio.exportHtml();"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">.html</button>
                    <button type="button" role="menuitem" onclick="MarkdownStudio.closeExportMenu(); MarkdownStudio.copyMarkdown();"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Copiar MD</button>
                    <button type="button" role="menuitem" onclick="MarkdownStudio.closeExportMenu(); MarkdownStudio.copyHtml();"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Copiar HTML</button>
                    <div class="my-0.5 h-px bg-slate-200 dark:bg-slate-800"></div>
                    <button type="button" role="menuitem" onclick="MarkdownStudio.closeExportMenu(); MarkdownStudio.printPdf();"
                      class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">PDF</button>
                  </div>
                </div>

                <div id="md-studio-config-wrap" class="relative shrink-0">
                  <button id="md-studio-config-btn" type="button"
                    aria-haspopup="menu" aria-expanded="false"
                    title="Configurações do editor" aria-label="Configurações do editor"
                    onclick="MarkdownStudio.toggleConfigMenu(event)"
                    class="md-studio-toggle-btn md-studio-icon-btn inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 transition">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="3.2"/>
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>
                    </svg>
                  </button>
                  <div id="md-studio-config-menu" role="menu" aria-label="Configurações do editor"
                    onclick="event.stopPropagation()"
                    class="hidden md-studio-config-menu">
                    <div class="md-studio-config-head">Configurações do editor</div>
                    <button id="md-studio-cfg-format" type="button" role="menuitemcheckbox"
                      aria-checked="${s.formatBarOpen ? "true" : "false"}"
                      onclick="MarkdownStudio.toggleFormatBar()"
                      title="Mostrar ou ocultar a barra de formatação"
                      class="md-studio-config-item${s.formatBarOpen ? " on" : ""}">
                      <span class="md-studio-config-text">
                        <span class="md-studio-config-name">Formatação</span>
                        <span class="md-studio-config-desc">Barrinha com H1, negrito, listas e demais atalhos</span>
                      </span>
                      <span class="md-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button id="md-studio-cfg-wrap" type="button" role="menuitemcheckbox"
                      aria-checked="${s.wordWrap ? "true" : "false"}"
                      onclick="MarkdownStudio.toggleWordWrap()"
                      title="Quebra de linha automática"
                      class="md-studio-config-item${s.wordWrap ? " on" : ""}">
                      <span class="md-studio-config-text">
                        <span class="md-studio-config-name">Quebra</span>
                        <span class="md-studio-config-desc">Quebra de linha automática no editor</span>
                      </span>
                      <span class="md-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button id="md-studio-cfg-sync" type="button" role="menuitemcheckbox"
                      aria-checked="${s.syncScroll ? "true" : "false"}"
                      onclick="MarkdownStudio.toggleSyncScroll()"
                      title="Sincronizar rolagem entre Editor e Preview"
                      class="md-studio-config-item${s.syncScroll ? " on" : ""}">
                      <span class="md-studio-config-text">
                        <span class="md-studio-config-name">Sync</span>
                        <span class="md-studio-config-desc">Rolagem sincronizada entre editor e preview</span>
                      </span>
                      <span class="md-studio-switch" aria-hidden="true"></span>
                    </button>
                    <div class="md-studio-menu-sep"></div>
                    <button id="md-studio-cfg-find" type="button" role="menuitem"
                      onclick="MarkdownStudio.openFindFromMenu()"
                      title="Localizar e substituir (Ctrl+F)"
                      class="md-studio-config-item${this.findOpen ? " on" : ""}">
                      <span class="md-studio-config-text">
                        <span class="md-studio-config-name">Localizar e substituir</span>
                        <span class="md-studio-config-desc">Buscar texto no documento</span>
                      </span>
                      <span class="md-studio-config-shortcut">Ctrl+F</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Barra de Formatação (colapsável via engrenagem) -->
            ${showEditor ? `
              <div id="md-studio-format-bar" onmousedown="event.preventDefault()" class="${s.formatBarOpen ? "" : "hidden"} flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('# ')" class="md-studio-tb-btn" title="Título 1">H1</button>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('## ')" class="md-studio-tb-btn" title="Título 2">H2</button>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('### ')" class="md-studio-tb-btn" title="Título 3">H3</button>
                <span class="md-studio-tb-sep"></span>
                <button type="button" onclick="MarkdownStudio.wrapSelection('**', '**', 'negrito')" class="md-studio-tb-btn font-bold" title="Negrito (Ctrl+B)">B</button>
                <button type="button" onclick="MarkdownStudio.wrapSelection('*', '*', 'itálico')" class="md-studio-tb-btn italic" title="Itálico (Ctrl+I)">I</button>
                <button type="button" onclick="MarkdownStudio.wrapSelection('~~', '~~', 'tachado')" class="md-studio-tb-btn line-through" title="Tachado">S</button>
                <button type="button" onclick="MarkdownStudio.wrapSelection('\`', '\`', 'código')" class="md-studio-tb-btn font-mono" title="Código inline">&lt;/&gt;</button>
                <span class="md-studio-tb-sep"></span>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('> ')" class="md-studio-tb-btn" title="Citação">“”</button>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('- ')" class="md-studio-tb-btn" title="Lista">• Lista</button>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('1. ')" class="md-studio-tb-btn" title="Lista numerada">1. Lista</button>
                <button type="button" onclick="MarkdownStudio.prefixCurrentLines('- [ ] ')" class="md-studio-tb-btn" title="Checklist">☑ Tarefa</button>
                <span class="md-studio-tb-sep"></span>
                <button type="button" onclick="MarkdownStudio.insertLink()" class="md-studio-tb-btn" title="Link (Ctrl+K)">Link</button>
                <button type="button" onclick="MarkdownStudio.triggerImageUpload()" class="md-studio-tb-btn" title="Inserir imagem local">Imagem</button>
                <button type="button" onclick="MarkdownStudio.insertTable()" class="md-studio-tb-btn" title="Inserir tabela">Tabela</button>
                <button type="button" onclick="MarkdownStudio.insertSnippet('\\n---\\n')" class="md-studio-tb-btn" title="Linha horizontal">HR</button>
                <button type="button" onclick="MarkdownStudio.insertCodeBlock()" class="md-studio-tb-btn" title="Bloco de código">Bloco Código</button>
                <button type="button" onclick="MarkdownStudio.insertMathBlock()" class="md-studio-tb-btn" title="Fórmula KaTeX">∑ KaTeX</button>
                <button type="button" onclick="MarkdownStudio.insertMermaidBlock()" class="md-studio-tb-btn" title="Diagrama Mermaid">Mermaid</button>
              </div>
            ` : ""}
          </div>

          <!-- Corpo Principal: Editor/Preview + Sumário -->
          <div class="flex flex-row gap-2.5 flex-1 min-h-0 min-w-0">
            <!-- Área Central (Editor + Preview) -->
            <div id="md-studio-split-body"
              style="--md-split-pct: ${splitPct}%;"
              class="flex-1 min-w-0 max-w-full overflow-hidden flex flex-col lg:flex-row gap-2 lg:gap-0 min-h-0 ${s.viewMode === "split" ? "is-split" : ""}">
              ${showEditor ? `
                <div id="md-studio-editor-pane"
                  class="min-w-0 max-w-full flex-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">

                  <!-- Barra Localizar e Substituir -->
                  <div id="md-studio-find-bar" class="${this.findOpen ? "" : "hidden"} px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 flex flex-wrap items-center gap-1.5">
                    <input id="md-studio-find-input" type="text" value="${esc(this.findQuery)}"
                      oninput="MarkdownStudio.findQuery=this.value; MarkdownStudio.updateFindMatches();"
                      onkeydown="if(event.key==='Enter'){ event.preventDefault(); MarkdownStudio.stepFind(event.shiftKey?-1:1); } else if(event.key==='Escape'){ MarkdownStudio.toggleFindBar(false); }"
                      placeholder="Localizar..."
                      class="w-36 sm:w-44 px-2 py-1 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500" />
                    <span id="md-studio-find-count" class="text-[11px] font-mono text-slate-500 dark:text-slate-400 min-w-[36px] text-center">0/0</span>
                    <button type="button" onclick="MarkdownStudio.stepFind(-1)" title="Anterior" class="px-1.5 py-1 rounded-lg text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">▲</button>
                    <button type="button" onclick="MarkdownStudio.stepFind(1)" title="Próximo" class="px-1.5 py-1 rounded-lg text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">▼</button>
                    <input id="md-studio-replace-input" type="text" value="${esc(this.replaceQuery)}"
                      oninput="MarkdownStudio.replaceQuery=this.value;"
                      placeholder="Substituir por..."
                      class="w-36 sm:w-44 px-2 py-1 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500" />
                    <button type="button" onclick="MarkdownStudio.replaceCurrentMatch()" class="px-2 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">Substituir</button>
                    <button type="button" onclick="MarkdownStudio.replaceAllMatches()" class="px-2 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">Tudo</button>
                    <button type="button" onclick="MarkdownStudio.toggleFindBar(false)" title="Fechar" class="ml-auto px-1.5 py-1 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">✕</button>
                  </div>

                  <!-- Área do Editor com Gutter + Typing Rise -->
                  <div id="md-studio-editor-wrap" class="md-studio-editor-wrap ${s.wordWrap ? "is-wrapped" : ""} flex-1 min-h-0 min-w-0">
                    <div id="md-studio-gutter" class="md-studio-gutter"></div>
                    <div class="md-studio-code-stage">
                      <textarea id="md-studio-textarea"
                        data-typing-rise="1" data-typing-syntax="1" data-typing-md="1"
                        spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                        oninput="MarkdownStudio.onEditorInput(this)"
                        onkeydown="MarkdownStudio.onEditorKeyDown(event, this)"
                        onkeyup="MarkdownStudio.updateCursorStats(this)"
                        onclick="MarkdownStudio.updateCursorStats(this)"
                        onscroll="MarkdownStudio.syncEditorScroll(this)"
                        class="md-studio-textarea flex-1 min-w-0">${esc(doc?.content || "")}</textarea>
                    </div>
                  </div>

                  <!-- Barra de Status -->
                  <div class="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span id="md-studio-stats" class="truncate"></span>
                    <span id="md-studio-save-status" class="shrink-0 text-emerald-600 dark:text-emerald-400">Salvo</span>
                  </div>
                </div>
              ` : ""}

              ${s.viewMode === "split" ? `
                <div id="md-studio-resizer" class="md-studio-resizer hidden lg:flex"
                  onpointerdown="MarkdownStudio.startSplitResize(event)"
                  ondblclick="MarkdownStudio.resetSplitResize()"
                  title="Arraste para redimensionar (duplo clique para 50/50)"></div>
              ` : ""}

              ${showPreview ? `
                <div id="md-studio-preview-pane"
                  class="min-w-0 max-w-full flex-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
                  <div class="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span class="font-semibold uppercase tracking-wider">Preview ao vivo</span>
                    <span>GFM · KaTeX · Mermaid</span>
                  </div>
                  <div id="md-studio-preview"
                    onscroll="MarkdownStudio.syncPreviewScroll(this)"
                    class="md-studio-preview flex-1 overflow-y-auto p-5 sm:p-6"></div>
                </div>
              ` : ""}
            </div>

            <!-- Painel de Sumário (TOC) -->
            ${s.tocOpen ? `
              <aside id="md-studio-toc-aside"
                class="md-studio-toc-aside shrink-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-3 flex flex-col gap-2 min-h-0">
                <div class="flex items-center justify-between gap-2 px-1">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Sumário</span>
                  <button type="button" onclick="MarkdownStudio.toggleToc()" title="Fechar sumário"
                    class="px-1.5 py-0.5 rounded-md text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">✕</button>
                </div>
                <div id="md-studio-toc-list" class="flex-1 overflow-y-auto space-y-0.5 min-h-0"></div>
              </aside>
            ` : ""}
          </div>

          <!-- Janela flutuante de arquivos (estilo explorador Windows/Linux) -->
          <section id="md-studio-files-win" class="md-studio-files-win${this.explorer.open ? " open" : ""}"
            role="dialog" aria-label="Gerenciador de arquivos do Markdown"${winInlineStyle ? ` style="${winInlineStyle}"` : ""}>
            <div class="md-studio-files-head" id="md-studio-files-head">
              <span class="md-studio-files-title">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                </svg>
                <span>Gerenciador de arquivos</span><span class="files-win-module">Markdown</span>
              </span>
              <button type="button" class="md-studio-files-close" id="md-studio-files-close"
                onclick="MarkdownStudio.toggleFilesWin(false)"
                title="Fechar janela" aria-label="Fechar janela">✕</button>
            </div>
            <div class="md-studio-ex-shell" id="md-studio-ex-shell" tabindex="0">
              <div class="md-studio-ex-nav">
                <button type="button" class="md-studio-ex-back-btn" id="md-studio-ex-back"
                  title="Voltar" aria-label="Voltar" disabled>←</button>
                <div class="md-studio-ex-crumbs" id="md-studio-ex-crumbs"></div>
                <div class="md-studio-ex-actions">
                  <button type="button" class="md-studio-ex-action-btn"
                    onclick="MarkdownStudio.createNewDoc()"
                    title="Novo documento" aria-label="Novo documento">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>
                      <path stroke-linecap="round" d="M14 3v5h5M12 12v6M9 15h6"/>
                    </svg>
                  </button>
                  <button type="button" class="md-studio-ex-action-btn"
                    onclick="MarkdownStudio.createNewFolder()"
                    title="Nova pasta" aria-label="Nova pasta">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                      <path stroke-linecap="round" d="M12 11v6M9 14h6"/>
                    </svg>
                  </button>
                  <button type="button" class="md-studio-ex-action-btn"
                    onclick="MarkdownStudio.triggerImport()"
                    title="Importar .md" aria-label="Importar .md">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div class="md-studio-ex-grid" id="md-studio-ex-grid"></div>
              <div class="md-studio-ex-foot">
                <span id="md-studio-ex-count"></span>
                <span class="md-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
              </div>
            </div>
          </section>
          <div id="md-studio-ex-ctx" class="md-studio-ex-ctx" role="menu"></div>
          <div id="md-studio-link-panel" class="md-studio-link-panel" role="dialog" aria-label="Arquivo vinculado" hidden></div>

          <!-- Inputs ocultos para importação -->
          <input id="md-studio-import-input" type="file" accept=".md,.markdown,.txt" multiple class="hidden"
            onchange="MarkdownStudio.handleImportFiles(this.files)" />
          <input id="md-studio-img-input" type="file" accept="image/*" class="hidden"
            onchange="MarkdownStudio.handleImageUpload(this.files?.[0])" />
        </div>
      `;

      this.bindViewDock();
      this.bindExplorerWindow();
      window.DiskFolders?.attach("markdown", document.getElementById("md-studio-files-win"), document.getElementById("md-studio-ex-shell"));
      this.syncConfigMenu();
      const configMenu = document.getElementById("md-studio-config-menu");
      if (configMenu) window.PDFonts?.row("markdown", configMenu);
      this.attachLink();
      if (this.explorer.open) {
        this.renderExplorer();
      }

      const ta = document.getElementById("md-studio-textarea");
      if (ta) {
        this.renderGutter(ta.value);
        this.updateCursorStats(ta);
        if (typeof initTypingRiseMirrors === "function") {
          initTypingRiseMirrors(main);
        }
        requestAnimationFrame(() => {
          if (ta.isConnected && typeof syncTypingRiseGeometry === "function") {
            syncTypingRiseGeometry(ta, true);
          }
        });
        if (typeof ResizeObserver === "function") {
          const pane = document.getElementById("md-studio-editor-pane");
          if (pane && !pane._mdResizeObs) {
            pane._mdResizeObs = new ResizeObserver(() => {
              if (ta.isConnected && typeof syncTypingRiseGeometry === "function") {
                syncTypingRiseGeometry(ta, true);
              }
            });
            pane._mdResizeObs.observe(pane);
          }
        }
      }

      if (showPreview) {
        this.renderPreview();
      }
      if (s.tocOpen) {
        this.renderToc();
      }
    }
  };

  Object.assign(MarkdownStudio, window.MarkdownStudioParts);
  window.MarkdownStudio = MarkdownStudio;
  // Fechar ou esconder a página grava o que ainda está esperando
  window.addEventListener?.("pagehide", () => MarkdownStudio.flushSave());
  document.addEventListener?.("visibilitychange", () => {
    if (document.visibilityState === "hidden") MarkdownStudio.flushSave();
  });
})();
