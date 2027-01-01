/* A tela do LaTeX Studio: o desenho dela, os menus, a divisão entre editor e prévia e os atalhos. */
(function (root) {
  "use strict";
  const { escHtml } = root.LatexFiles;
  const { SYMBOL_GROUPS } = root.LatexTemplates;

  Object.assign(root.LatexStudio, {
    togglePreviewHead() {
      document.getElementById("latex-studio-preview-pane")?.classList.toggle("head-collapsed");
    },

    /* -------------------- MENUS & CONFIG -------------------- */
    toggleConfigMenu(ev) {
      if (ev) ev.stopPropagation();
      const willOpen = !this.state.configMenuOpen;
      this.closeMenus();
      this.state.configMenuOpen = willOpen;
      document.getElementById("latex-studio-config-menu")?.classList.toggle("open", willOpen);
      document.getElementById("latex-studio-config-btn")?.setAttribute("aria-expanded", String(willOpen));
      this.syncConfigSwitches();
      const fontBox = willOpen && document.getElementById("latex-studio-cfg-font");
      if (fontBox) root.PDFonts?.row("latex", fontBox);
    },

    toggleExportMenu(ev) {
      if (ev) ev.stopPropagation();
      const willOpen = !this.state.exportMenuOpen;
      this.closeMenus();
      this.state.exportMenuOpen = willOpen;
      document.getElementById("latex-studio-export-menu")?.classList.toggle("open", willOpen);
      document.getElementById("latex-studio-export-btn")?.setAttribute("aria-expanded", String(willOpen));
    },

    toggleSymbolPopover(ev) {
      if (ev) ev.stopPropagation();
      this.state.symbolPopoverOpen = !this.state.symbolPopoverOpen;
      document.getElementById("latex-studio-symbols-pop")?.classList.toggle("open", this.state.symbolPopoverOpen);
    },

    closeMenus() {
      this.state.configMenuOpen = false;
      this.state.exportMenuOpen = false;
      this.state.symbolPopoverOpen = false;
      document.getElementById("latex-studio-config-menu")?.classList.remove("open");
      document.getElementById("latex-studio-config-btn")?.setAttribute("aria-expanded", "false");
      document.getElementById("latex-studio-export-menu")?.classList.remove("open");
      document.getElementById("latex-studio-export-btn")?.setAttribute("aria-expanded", "false");
      document.getElementById("latex-studio-symbols-pop")?.classList.remove("open");
    },

    syncConfigSwitches() {
      const map = [
        ["latex-studio-cfg-insert", this.state.insertBarOpen],
        ["latex-studio-cfg-wrap", this.state.wordWrap],
        ["latex-studio-cfg-sync", this.state.syncScroll],
        ["latex-studio-cfg-paperlight", this.state.paperLightMode]
      ];
      map.forEach(([id, on]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("on", !!on);
        el.setAttribute("aria-checked", String(!!on));
      });
    },

    togglePref(key) {
      this.state[key] = !this.state[key];
      this.persistPrefs();
      this.syncConfigSwitches();
      if (key === "insertBarOpen") {
        document.getElementById("latex-studio-insert-bar")?.classList.toggle("hidden", !this.state.insertBarOpen);
      } else if (key === "wordWrap") {
        document.getElementById("latex-studio-editor-wrap")?.classList.toggle("wrapped", this.state.wordWrap);
        this.renderGutter();
      } else if (key === "paperLightMode") {
        document.getElementById("latex-studio-sheet")?.classList.toggle("dark", !this.state.paperLightMode);
      }
    },

    setViewMode(mode) {
      if (!["editor", "split", "preview"].includes(mode)) return;
      this.state.viewMode = mode;
      this.persistPrefs();
      const ed = document.getElementById("latex-studio-editor-pane");
      const pv = document.getElementById("latex-studio-preview-pane");
      const rz = document.getElementById("latex-studio-resizer");
      if (ed) ed.classList.toggle("hidden", mode === "preview");
      if (pv) pv.classList.toggle("hidden", mode === "editor");
      if (rz) rz.classList.toggle("hidden", mode !== "split");
      document.querySelectorAll("[data-lx-view]").forEach(btn => {
        const act = btn.dataset.lxView === mode;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-pressed", String(act));
      });
      this.applySplit();
    },

    applySplit() {
      const ed = document.getElementById("latex-studio-editor-pane");
      const pv = document.getElementById("latex-studio-preview-pane");
      if (!ed || !pv) return;
      if (this.state.viewMode === "split" && window.innerWidth > 900) {
        ed.style.flex = `0 0 ${this.state.splitRatio}%`;
        pv.style.flex = "1 1 0";
      } else {
        ed.style.flex = "";
        pv.style.flex = "";
      }
    },

    /* -------------------- LISTENERS GLOBAIS -------------------- */
    attachGlobalListeners() {
      if (this._globalListenersAttached) return;
      this._globalListenersAttached = true;
      document.addEventListener("pointerdown", (ev) => {
        const ctx = document.getElementById("latex-studio-ex-ctx");
        if (ctx && ctx.classList.contains("open") && !ctx.contains(ev.target)) this.closeExplorerCtx();
        const dock = document.getElementById("latex-studio-view-dock");
        if (dock && !dock.contains(ev.target)) {
          dock.querySelectorAll("[data-lx-view]").forEach(b => b.classList.remove("revealed", "closed"));
        }
      }, true);
      document.addEventListener("click", (ev) => {
        if (!ev.target.closest(".latex-studio-menu-wrap") && !ev.target.closest("#latex-studio-symbols-pop") && !ev.target.closest(".pd-font-pop")) {
          this.closeMenus();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key !== "Escape") return;
        this.closeMenus();
        this.closeExplorerCtx();
        this.closeAutocomplete();
      });
      window.addEventListener("resize", () => this.applySplit());
      window.addEventListener("focus", () => {
        if (typeof APP !== "undefined" && APP.activeTab === "latex" && !this.state.bridgeOnline) {
          this.checkBridgeHealth();
        }
      });
    },

    /* -------------------- RENDERIZAÇÃO PRINCIPAL -------------------- */
    async renderWorkspace() {
      const main = document.getElementById("main-content");
      if (!main) return;
      await this.ensureInit();
      this.attachGlobalListeners();

      const proj = this.getActiveProject();
      const file = this.getActiveFile();
      const s = this.state;
      const viewLabels = { editor: "Editor", split: "Dividido", preview: "Preview" };

      main.innerHTML = `
        <div class="latex-studio-shell">
          <div class="latex-studio-toolbar">
            <div class="latex-studio-tb-row">
              <div class="latex-studio-tb-group grow">
                <button type="button" id="latex-studio-files-btn" class="latex-studio-btn latex-studio-icon-btn${this.explorer.open ? " on" : ""}"
                  aria-pressed="${this.explorer.open}" onclick="LatexStudio.toggleFilesWin()"
                  title="Arquivos do projeto" aria-label="Arquivos do projeto">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                </button>
                <button type="button" id="latex-studio-toc-btn" class="latex-studio-btn latex-studio-icon-btn${s.tocOpen ? " on" : ""}"
                  aria-pressed="${s.tocOpen}" onclick="LatexStudio.state.tocOpen=!LatexStudio.state.tocOpen; document.getElementById('latex-studio-toc-aside')?.classList.toggle('open', LatexStudio.state.tocOpen); this.classList.toggle('on', LatexStudio.state.tocOpen); this.setAttribute('aria-pressed', String(LatexStudio.state.tocOpen)); LatexStudio.renderToc();"
                  title="Sumário" aria-label="Sumário">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M4 5.5h16M7.5 12H20M11 18.5h9"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="18.5" r="1" fill="currentColor" stroke="none"/></svg>
                </button>
                <button type="button" class="latex-studio-btn latex-studio-icon-btn" data-voice-btn data-voice-target="latex-studio-textarea"
                  title="Ditar por voz" aria-label="Ditar por voz" aria-pressed="false">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>
                </button>
              </div>

              <div class="latex-studio-title-zone" id="latex-studio-title-zone">
                <div class="latex-studio-title-wrap">
                  <input id="latex-studio-title-input" class="latex-studio-title-input" type="text"
                    value="${escHtml(proj?.name || "")}" placeholder="Nome do projeto..." aria-label="Nome do projeto"
                    oninput="const p=LatexStudio.getActiveProject(); if(p){p.name=this.value||'Projeto'; LatexStudio.scheduleSave();}" />
                  <span class="latex-studio-ext-badge">.tex</span>
                </div>
                <div class="latex-studio-view-dock" id="latex-studio-view-dock">
                  <div class="latex-studio-view-seg" role="group" aria-label="Modo de visualização" title="Modo de visualização: ${viewLabels[s.viewMode] || "Dividido"}">
                    <button type="button" data-lx-view="editor" title="Editor" aria-label="Editor" aria-pressed="${s.viewMode === "editor"}" class="${s.viewMode === "editor" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M10.8 7 8 10l2.8 3M17.2 7 20 10l-2.8 3M15.3 6.2l-2.6 7.6"/></svg>
                    </button>
                    <button type="button" data-lx-view="split" title="Dividido" aria-label="Dividido" aria-pressed="${s.viewMode === "split"}" class="${s.viewMode === "split" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="23" height="15" rx="3"/><path d="M14 2.5v15"/><path d="M5.5 6.8h5M5.5 10h5M5.5 13.2h3.2"/><path stroke-width="2.6" d="M17.2 6.8h5.3"/><path d="M17.2 10.4h5.3M17.2 13.4h5.3"/></svg>
                    </button>
                    <button type="button" data-lx-view="preview" title="Preview" aria-label="Preview" aria-pressed="${s.viewMode === "preview"}" class="${s.viewMode === "preview" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M7 10c1.9-2.9 4.3-4.3 7-4.3S19.1 7.1 21 10c-1.9 2.9-4.3 4.3-7 4.3S8.9 12.9 7 10Z"/><circle cx="14" cy="10" r="2.1"/></svg>
                    </button>
                  </div>
                </div>
              </div>

              <div class="latex-studio-tb-group grow end">
                <button type="button" id="latex-studio-compile-btn" class="latex-studio-btn primary" onclick="LatexStudio.compile()" title="Compilar (Ctrl+Enter)">
                  <span>Compilar</span>
                  <span class="kbd">Ctrl+↵</span>
                </button>
                <div class="latex-studio-menu-wrap">
                  <button type="button" id="latex-studio-export-btn" class="latex-studio-btn" aria-haspopup="menu" aria-expanded="false" onclick="LatexStudio.toggleExportMenu(event)">
                    Exportar
                    <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  <div class="latex-studio-menu right" id="latex-studio-export-menu" role="menu">
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('tex')">Arquivo ativo <span class="meta">.tex</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('zip')">Projeto completo <span class="meta">.zip</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('html')">Folha standalone <span class="meta">.html</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('copy')">Copiar código <span class="meta">.tex</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('json')">Backup projeto <span class="meta">.json</span></button>
                    <div class="latex-studio-menu-sep"></div>
                    <button type="button" class="latex-studio-menu-item is-accent" onclick="LatexStudio.exportAction('pdf')">PDF</button>
                  </div>
                </div>
                <div class="latex-studio-menu-wrap">
                  <button type="button" id="latex-studio-config-btn" class="latex-studio-btn latex-studio-icon-btn"
                    aria-haspopup="menu" aria-expanded="false" onclick="LatexStudio.toggleConfigMenu(event)"
                    title="Configurações do editor" aria-label="Configurações do editor">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
                  </button>
                  <div class="latex-studio-menu right latex-studio-config-menu" id="latex-studio-config-menu" role="menu" onclick="event.stopPropagation()">
                    <div class="latex-studio-config-head">Configurações do editor</div>
                    <button type="button" id="latex-studio-cfg-insert" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.insertBarOpen}" onclick="LatexStudio.togglePref('insertBarOpen')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Barra de inserção</span>
                        <span class="latex-studio-config-desc">Seção, equação, figura, tabela, \\cite, \\ref e ambientes</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-wrap" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.wordWrap}" onclick="LatexStudio.togglePref('wordWrap')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Quebra</span>
                        <span class="latex-studio-config-desc">Quebra de linha automática no editor</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-sync" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.syncScroll}" onclick="LatexStudio.togglePref('syncScroll')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Sync</span>
                        <span class="latex-studio-config-desc">Rolagem sincronizada entre editor e folha A4</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-paperlight" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.paperLightMode}" onclick="LatexStudio.togglePref('paperLightMode')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Folha clara</span>
                        <span class="latex-studio-config-desc">Folha A4 branca mesmo com o PaperDash escuro</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <div class="latex-studio-menu-sep"></div>
                    <button type="button" class="latex-studio-config-item" role="menuitem" onclick="LatexStudio.closeMenus(); LatexStudio.toggleFindBar(true);">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Localizar e substituir</span>
                        <span class="latex-studio-config-desc">Buscar texto no arquivo ativo</span>
                      </span>
                      <span class="latex-studio-config-shortcut">Ctrl+F</span>
                    </button>
                    <div class="latex-studio-menu-sep"></div>
                    <div id="latex-studio-cfg-font" class="px-2.5"></div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Barra de inserção LaTeX (oculta por padrão) -->
            <div id="latex-studio-insert-bar" class="latex-studio-insert-bar${s.insertBarOpen ? "" : " hidden"}" onmousedown="event.preventDefault()">
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\section{Título}\\\\label{sec:nova}\\n', 10)" title="Inserir \\section">§ Seção</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\subsection{Subtítulo}\\n', 13)" title="Inserir \\subsection">§. Subseção</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" style="font-weight:700" onclick="LatexStudio.wrapSelection('\\\\textbf{', '}', 'negrito')" title="Negrito (Ctrl+B)">B</button>
              <button type="button" class="latex-studio-fmt-btn" style="font-style:italic" onclick="LatexStudio.wrapSelection('\\\\textit{', '}', 'itálico')" title="Itálico (Ctrl+I)">I</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.wrapSelection('$', '$', 'x^2')" title="Matemática inline (Ctrl+M)">x²</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{equation}\\\\label{eq:nova}\\n  \\n\\\\end{equation}\\n', 33)" title="Inserir equação">∑ Equação</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{figure}[h]\\n\\\\centering\\n\\\\includegraphics[width=0.7\\\\textwidth]{figuras/imagem.png}\\n\\\\caption{Legenda}\\n\\\\label{fig:nova}\\n\\\\end{figure}\\n')" title="Inserir figura">Figura</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{table}[h]\\n\\\\centering\\n\\\\caption{Legenda}\\n\\\\begin{tabular}{lr}\\nA & B \\\\\\\\ \\\\hline\\n1 & 2 \\\\\\\\\\n\\\\end{tabular}\\n\\\\end{table}\\n')" title="Inserir tabela">Tabela</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{pmatrix}\\n  a & b \\\\\\\\\\n  c & d\\n\\\\end{pmatrix}\\n')" title="Inserir matriz">Matriz</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{itemize}\\n  \\\\item Item 1\\n\\\\end{itemize}\\n')" title="Lista com marcadores">• Lista</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{enumerate}\\n  \\\\item Item 1\\n\\\\end{enumerate}\\n')" title="Lista numerada">1. Lista</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\\\cite{}', 6)" title="Inserir citação">\\cite</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\\\ref{}', 5)" title="Inserir referência">\\ref</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{theorem}\\n  \\n\\\\end{theorem}\\n', 18)" title="Inserir teorema">Teorema</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{proof}\\n  \\n\\\\end{proof}\\n', 16)" title="Inserir prova">Prova</button>
              <span class="latex-studio-fmt-sep"></span>
              <div class="latex-studio-menu-wrap">
                <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.toggleSymbolPopover(event)" title="Paleta de símbolos matemáticos">Ω Símbolos</button>
                <div id="latex-studio-symbols-pop" class="latex-studio-symbols-pop" onclick="event.stopPropagation()">
                  ${SYMBOL_GROUPS.map(g => `
                    <div class="latex-studio-sym-group">
                      <div class="latex-studio-sym-title">${g.name}</div>
                      <div class="latex-studio-sym-grid">
                        ${g.items.map(sym => `<button type="button" class="latex-studio-sym-btn" onclick="LatexStudio.insertSnippet('${sym.replace(/\\/g, "\\\\")} ')">${escHtml(sym)}</button>`).join("")}
                      </div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.importFromActivePaper()" title="Importar equações e glossário do artigo aberto">Do Artigo</button>
            </div>
          </div>

          <div class="latex-studio-body">
            <div class="latex-studio-split" id="latex-studio-split">
              <section class="latex-studio-pane${s.viewMode === "preview" ? " hidden" : ""}" id="latex-studio-editor-pane">
                <div class="latex-studio-file-tabs" id="latex-studio-file-tabs"></div>
                <div class="latex-studio-find-bar${s.findOpen ? " open" : ""}" id="latex-studio-find-bar">
                  <input id="latex-studio-find-input" type="text" placeholder="Localizar..." value="${escHtml(s.findQuery)}"
                    oninput="LatexStudio.state.findQuery=this.value; LatexStudio.updateFindMatches();"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();LatexStudio.stepFind(event.shiftKey?-1:1);}else if(event.key==='Escape'){LatexStudio.toggleFindBar(false);}" />
                  <button type="button" class="latex-studio-btn latex-studio-icon-btn${s.findCase ? " on" : ""}" title="Diferenciar maiúsculas de minúsculas" aria-label="Diferenciar maiúsculas de minúsculas" aria-pressed="${s.findCase}"
                    onclick="LatexStudio.state.findCase=!LatexStudio.state.findCase; this.classList.toggle('on',LatexStudio.state.findCase); this.setAttribute('aria-pressed',String(LatexStudio.state.findCase)); LatexStudio.updateFindMatches();">Aa</button>
                  <button type="button" class="latex-studio-btn latex-studio-icon-btn${s.findRegex ? " on" : ""}" title="Expressão regular"
                    onclick="LatexStudio.state.findRegex=!LatexStudio.state.findRegex; this.classList.toggle('on',LatexStudio.state.findRegex); LatexStudio.updateFindMatches();">.*</button>
                  <span class="latex-studio-find-count" id="latex-studio-find-count">0/0</span>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.stepFind(-1)" title="Anterior">▲</button>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.stepFind(1)" title="Próximo">▼</button>
                  <input id="latex-studio-replace-input" type="text" placeholder="Substituir..." value="${escHtml(s.replaceQuery)}"
                    oninput="LatexStudio.state.replaceQuery=this.value;" />
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.replaceMatch(false)">Substituir</button>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.replaceMatch(true)">Tudo</button>
                  <button type="button" class="latex-studio-btn" style="margin-left:auto" onclick="LatexStudio.toggleFindBar(false)" title="Fechar">✕</button>
                </div>
                <div class="latex-studio-editor-wrap${s.wordWrap ? " wrapped" : ""}" id="latex-studio-editor-wrap">
                  <div class="latex-studio-gutter" id="latex-studio-gutter" aria-hidden="true"></div>
                  <div class="latex-studio-code-stage">
                    <pre id="latex-studio-highlight" aria-hidden="true"></pre>
                    <textarea id="latex-studio-textarea" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                      aria-label="Código LaTeX"
                      oninput="LatexStudio.onEditorInput(this)"
                      onkeydown="LatexStudio.onEditorKeyDown(event, this)"
                      onkeyup="LatexStudio.updateCursorStats(this)"
                      onclick="LatexStudio.closeAutocomplete(); LatexStudio.updateCursorStats(this)"
                      onscroll="LatexStudio.syncEditorScroll(this)">${escHtml(file?.content || "")}</textarea>
                    <div id="latex-studio-ac-menu" class="latex-studio-ac-menu hidden"></div>
                  </div>
                  <div class="latex-studio-editor-empty">
                    <strong>Nenhum arquivo aberto</strong>
                    <span>Não há nada aqui. Seus arquivos continuam salvos no projeto.</span>
                    <button type="button" class="latex-studio-btn" onclick="LatexStudio.toggleFilesWin(true)">Abrir arquivos</button>
                  </div>
                </div>
                <div class="latex-studio-status-bar">
                  <span class="stats" id="latex-studio-stats"></span>
                  <button type="button" class="latex-studio-log-toggle" onclick="LatexStudio.state.logOpen=!LatexStudio.state.logOpen; LatexStudio.renderLogDrawer();">Log</button>
                  <span class="save-status" id="latex-studio-save-status">Salvo</span>
                </div>
              </section>

              <div class="latex-studio-resizer${s.viewMode !== "split" ? " hidden" : ""}" id="latex-studio-resizer" title="Arraste para redimensionar (duplo clique para 50/50)"></div>

              <section class="latex-studio-pane${s.viewMode === "editor" ? " hidden" : ""}" id="latex-studio-preview-pane">
                <div class="latex-studio-preview-head">
                  <div class="latex-studio-motor-seg" role="group" aria-label="Motor de preview">
                    <button type="button" data-lx-engine="instant" title="Instantâneo" aria-label="Instantâneo" aria-pressed="${s.engine === "instant"}" class="${s.engine === "instant" ? "active" : ""}" onclick="LatexStudio.setEngine('instant')">
                      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>
                    </button>
                    <button type="button" data-lx-engine="pdf" title="PDF Real" aria-label="PDF Real" aria-pressed="${s.engine === "pdf"}" class="${s.engine === "pdf" ? "active" : ""}" onclick="LatexStudio.setEngine('pdf')">
                      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M9 13h6M9 17h4"/></svg>
                    </button>
                  </div>
                  <div id="latex-studio-pdf-toolbar" class="latex-studio-pdf-toolbar flex items-center gap-1${s.engine !== "pdf" ? " hidden" : ""}">
                    <button type="button" onclick="LatexStudio.goToPdfPage(LatexStudio.state.pdfPage-1)" title="Página anterior" aria-label="Página anterior" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&lsaquo;</button>
                    <div class="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 h-7">
                      <input id="latex-studio-pdf-page-input" type="number" min="1" max="${s.pdfNumPages || 1}" value="${s.pdfPage}" aria-label="Página" onchange="LatexStudio.goToPdfPage(parseInt(this.value || '1', 10))" class="w-11 h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-center text-xs tabular-nums outline-none focus:ring-2 focus:ring-brand-500" />
                      <span id="latex-studio-pdf-page-info" class="tabular-nums text-slate-500 dark:text-slate-400">/ ${s.pdfNumPages || 1}</span>
                    </div>
                    <button type="button" onclick="LatexStudio.goToPdfPage(LatexStudio.state.pdfPage+1)" title="Próxima página" aria-label="Próxima página" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&rsaquo;</button>
                    <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
                    <button type="button" onclick="LatexStudio.setPdfZoom(LatexStudio.state.pdfScale-0.15)" title="Diminuir zoom (Ctrl+scroll)" aria-label="Diminuir zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">-</button>
                    <button type="button" id="latex-studio-pdf-zoom-btn" onclick="LatexStudio.setPdfZoom(1)" title="Ajustar à largura"></button>
                    <button type="button" onclick="LatexStudio.setPdfZoom(LatexStudio.state.pdfScale+0.15)" title="Aumentar zoom (Ctrl+scroll)" aria-label="Aumentar zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">+</button>
                  </div>
                  <div class="latex-studio-preview-head-end">
                  <button type="button" class="latex-studio-head-toggle" onclick="LatexStudio.togglePreviewHead()" title="Recolher barra do preview" aria-label="Recolher barra do preview"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 15l6-6 6 6"/></svg></button>
                  <button type="button" class="latex-studio-bridge-status off" id="latex-studio-bridge-status"
                    onclick="LatexStudio.startBridge()" title="Ligar o servidor LaTeX">
                    <span class="bridge-dot"></span><span>Ligar servidor</span>
                  </button>
                  </div>
                </div>
                <button type="button" class="latex-studio-head-toggle latex-studio-head-show" onclick="LatexStudio.togglePreviewHead()" title="Mostrar barra do preview" aria-label="Mostrar barra do preview"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg></button>
                <div class="latex-studio-paper-scroll" id="latex-studio-paper-scroll">
                  <div class="latex-studio-bridge-notice" id="latex-studio-bridge-notice">
                    <h3><span class="bridge-dot"></span>PDF real indisponível — bridge não conectada</h3>
                    <p>Para compilar com TeX Live / MiKTeX / Tectonic localmente, execute <code>server/Windows/start_latex_bridge.ps1</code> (ou <code>server/start_latex_bridge.sh</code> / <code>.bat</code>) na porta <code>8766</code>.</p>
                    <div class="notice-actions">
                      <button type="button" class="latex-studio-btn primary" onclick="LatexStudio.startBridge()">Ligar servidor</button>
                      <button type="button" class="latex-studio-btn" onclick="LatexStudio.setEngine('instant')">Usar preview instantâneo</button>
                      <button type="button" class="latex-studio-btn" onclick="LatexStudio.state.logOpen=true; LatexStudio.renderLogDrawer();">Ver log de compilação</button>
                    </div>
                  </div>
                  <article class="latex-studio-paper${s.paperLightMode ? "" : " dark"}${s.engine !== "instant" ? " hidden" : ""}" id="latex-studio-sheet"></article>
                  <div id="latex-studio-pdf-wrap" class="latex-studio-pdf-wrap${s.engine !== "pdf" ? " hidden" : ""}">
                    <div id="latex-studio-pdf-canvas-wrap" class="latex-studio-pdf-canvas-wrap"></div>
                  </div>
                </div>
              </section>
            </div>

            <aside class="latex-studio-toc${s.tocOpen ? " open" : ""}" id="latex-studio-toc-aside" aria-label="Sumário">
              <div class="latex-studio-toc-head">
                <span>Sumário</span>
                <button type="button" class="latex-studio-toc-close" onclick="LatexStudio.state.tocOpen=false; document.getElementById('latex-studio-toc-aside')?.classList.remove('open'); document.getElementById('latex-studio-toc-btn')?.classList.remove('on');">✕</button>
              </div>
              <div class="latex-studio-toc-list" id="latex-studio-toc-list"></div>
            </aside>
          </div>

          <section class="latex-studio-log-drawer${s.logOpen ? " open" : ""}" id="latex-studio-log-drawer" aria-label="Log de compilação">
            <div class="latex-studio-log-head">
              <span class="label">Log de compilação</span>
              <span class="log-summary" id="latex-studio-log-summary"></span>
              <button type="button" class="log-close" onclick="LatexStudio.state.logOpen=false; LatexStudio.renderLogDrawer();">✕</button>
            </div>
            <div class="latex-studio-log-body" id="latex-studio-log-body"></div>
          </section>

          <!-- Janela flutuante de arquivos do projeto -->
          <section class="latex-studio-files-win${this.explorer.open ? " open" : ""}" id="latex-studio-files-win" role="dialog" aria-label="Gerenciador de arquivos do LaTeX">
            <div class="latex-studio-files-head" id="latex-studio-files-head">
              <span class="latex-studio-files-title">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                <span>Gerenciador de arquivos</span><span class="files-win-module">LaTeX</span>
                <span class="proj" id="latex-studio-files-proj">${escHtml(proj?.name || "")}</span>
              </span>
              <button type="button" class="latex-studio-files-close" onclick="LatexStudio.toggleFilesWin(false)" title="Fechar janela">✕</button>
            </div>
            <div class="latex-studio-ex-shell" id="latex-studio-ex-shell" tabindex="0">
              <div class="latex-studio-ex-nav">
                <button type="button" class="latex-studio-ex-back-btn" id="latex-studio-ex-back" title="Voltar" disabled>←</button>
                <div class="latex-studio-ex-crumbs" id="latex-studio-ex-crumbs"></div>
                <div class="latex-studio-ex-actions">
                  <button type="button" class="latex-studio-ex-action-btn" onclick="LatexStudio.createFile('tex')" title="Novo arquivo .tex">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M12 12v6M9 15h6"/></svg>
                  </button>
                  <button type="button" class="latex-studio-ex-action-btn" onclick="LatexStudio.createFolder()" title="Nova pasta">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path stroke-linecap="round" d="M12 11v6M9 14h6"/></svg>
                  </button>
                  <button type="button" class="latex-studio-ex-action-btn" onclick="document.getElementById('latex-studio-import-input')?.click()" title="Importar arquivo ou backup .json">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
                  </button>
                </div>
              </div>
              <div class="latex-studio-ex-grid" id="latex-studio-ex-grid"></div>
              <div class="latex-studio-ex-foot">
                <span id="latex-studio-ex-count"></span>
                <span class="latex-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
              </div>
            </div>
          </section>
          <div id="latex-studio-ex-ctx" class="latex-studio-ex-ctx" role="menu"></div>
          <input id="latex-studio-import-input" type="file" multiple accept=".tex,.bib,.sty,.cls,.png,.jpg,.jpeg,.webp,.svg,.gif,.json" hidden onchange="LatexStudio.handleImportFiles(this.files); this.value='';" />
        </div>
      `;

      this.bindViewDock();
      this.bindResizer();
      this.bindExplorerWindow();
      window.DiskFolders?.attach("latex", document.getElementById("latex-studio-files-win"), document.getElementById("latex-studio-ex-shell"));
      this.syncConfigSwitches();
      this.renderFileTabs();
      this.syncEditorVisuals();
      this.closeAutocomplete();
      if (s.findOpen) this.updateFindMatches();
      this.applySplit();
      this.renderInstantPreview(false);
      this.updateBridgeStatusUI();
      this.checkBridgeHealth();
      if (this.explorer.open) this.renderExplorer();
    },

    bindViewDock() {
      const dock = document.getElementById("latex-studio-view-dock");
      if (!dock) return;
      dock.addEventListener("pointerdown", (ev) => { this._lastViewPointerType = ev.pointerType || "mouse"; });
      dock.querySelectorAll("[data-lx-view]").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          const isTouch = ev.detail !== 0 && (this._lastViewPointerType === "touch" || this._lastViewPointerType === "pen");
          if (isTouch && !btn.classList.contains("revealed")) {
            dock.querySelectorAll("[data-lx-view]").forEach(o => o.classList.remove("revealed", "closed"));
            btn.classList.add("revealed");
            return;
          }
          if (isTouch) { btn.classList.remove("revealed"); btn.classList.add("closed"); }
          this.setViewMode(btn.dataset.lxView);
        });
      });
      dock.addEventListener("mouseleave", () => {
        dock.querySelectorAll("[data-lx-view]").forEach(b => b.classList.remove("revealed", "closed"));
      });
    },

    bindResizer() {
      const rz = document.getElementById("latex-studio-resizer");
      const split = document.getElementById("latex-studio-split");
      if (!rz || !split) return;
      let dragging = false;
      document.getElementById("latex-studio-paper-scroll")?.addEventListener("wheel", (ev) => {
        if (!ev.ctrlKey || this.state.engine !== "pdf" || !this.state.lastPdfBase64) return;
        ev.preventDefault(); // impede o zoom da página inteira do navegador
        const delta = Math.max(-100, Math.min(100, ev.deltaY));
        this.setPdfZoom(this.state.pdfScale * Math.exp(-delta * 0.0015), { x: ev.clientX, y: ev.clientY });
      }, { passive: false });
      this.updatePdfZoomLabel();
      this.bindImageDrop();
      this.bindSync();
      this.bindGutterResize();
      rz.addEventListener("pointerdown", (ev) => { dragging = true; try { rz.setPointerCapture(ev.pointerId); } catch (_) {} ev.preventDefault(); });
      rz.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        const r = split.getBoundingClientRect();
        this.state.splitRatio = Math.min(80, Math.max(20, ((ev.clientX - r.left) / Math.max(1, r.width)) * 100));
        this.applySplit();
      });
      rz.addEventListener("pointerup", () => { dragging = false; this.persistPrefs(); });
      rz.addEventListener("dblclick", () => { this.state.splitRatio = 50; this.applySplit(); this.persistPrefs(); });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
