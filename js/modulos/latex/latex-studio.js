/* =========================================================================
   LATEX STUDIO — Editor LaTeX Completo com Preview Instantâneo e Bridge PDF
   PaperDash (módulo lazy; expõe window.LatexStudio e module.exports)
   Aqui ficam o estado, abrir, gravar e exportar. Os arquivos de documento/ vêm antes deste, com o que não depende da
   tela; os outros vêm depois e acrescentam o resto ao mesmo objeto, por assunto.
   ========================================================================= */
(function (root) {
  "use strict";
  // No app, a ficha (modulo.json) carrega os arquivos em ordem; no Node (testes), eles vêm pelo require
  const inNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  if (inNode) ["./documento/latex-files.js", "./documento/latex-storage.js", "./documento/latex-templates.js", "./documento/latex-parser.js"].forEach((file) => require(file));
  const { escHtml, baseOf, dataUrlToBytes, buildZipBytes } = root.LatexFiles;
  const { StorageManager } = root.LatexStorage;
  const { TEMPLATES, createProject } = root.LatexTemplates;
  const { parseBibTex, parseLatexProject } = root.LatexParser;

  /* -------------------- OBJETO PRINCIPAL -------------------- */
  const prefs = StorageManager.loadPrefs();

  const LatexStudio = {
    state: {
      projects: [],
      activeProjectId: prefs.activeProjectId,
      viewMode: prefs.viewMode,
      splitRatio: prefs.splitRatio,
      insertBarOpen: prefs.insertBarOpen,
      wordWrap: prefs.wordWrap,
      syncScroll: prefs.syncScroll,
      paperLightMode: prefs.paperLightMode,
      engine: prefs.engine, // "instant" | "pdf"
      bridgeUrl: prefs.bridgeUrl,
      tocOpen: false,
      logOpen: false,
      configMenuOpen: false,
      exportMenuOpen: false,
      symbolPopoverOpen: false,
      findOpen: false,
      findQuery: "",
      replaceQuery: "",
      findRegex: false,
      findMatches: [],
      findIndex: -1,
      bridgeOnline: false,
      bridgeBusy: false,
      bridgeInfo: null,
      lastPdfBase64: "",
      lastJobId: "",
      pdfScale: 1.0,
      pdfPage: 1,
      pdfNumPages: 1,
      lastParse: null,
      diagnostics: [],
      rawLog: ""
    },
    explorer: {
      open: false,
      cwd: "",
      selected: null,   // { kind: "folder"|"file", id }
      renaming: null,   // { kind: "folder"|"file", id }
      dragging: null,
      ctxOpenedAt: 0,
      suppressClickUntil: 0,
      winStyle: null
    },
    _initialized: false,
    _saveTimer: null,
    _previewTimer: null,
    _scrollSyncLock: false,
    _lastViewPointerType: "mouse",
    _globalListenersAttached: false,
    _acItems: [],
    _acIndex: 0,
    _acRange: null,

    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      async item(f, path) {
        const data = f.kind === "image" ? await (await fetch(f.content)).blob() : f.content || "";
        return { path, name: DiskFolders.safeName(baseOf(f.path)), data };
      },
      current() {
        const file = LatexStudio.getActiveFile();
        if (!file) throw new Error("Nenhum arquivo aberto no LaTeX Studio.");
        return this.item(file, []);
      },
      all() {
        const project = LatexStudio.getActiveProject(), { safeName, foldersOf } = DiskFolders;
        return Promise.all(project.files.map(f => this.item(f, [safeName(project.name), ...foldersOf(f.path).map(safeName)])));
      },
      open(file) {
        // No projeto dois arquivos não podem ter o mesmo caminho
        const used = new Set(LatexStudio.getActiveProject().files.map(f => f.path)), cwd = LatexStudio.explorer.cwd, ext = DiskFolders.extOf(file.name);
        let name = file.name;
        for (let n = 2; used.has(cwd ? `${cwd}/${name}` : name); n++) name = `${file.name.slice(0, file.name.length - ext.length)}-${n}${ext}`;
        return LatexStudio.handleImportFiles([name === file.name ? file : new File([file], name, { type: file.type })]);
      }
    },

    async leaveProject() {
      clearTimeout(this._previewTimer);
      await this.saveNow();
    },

    async saveNow() {
      if (!this._initialized) return;
      clearTimeout(this._saveTimer);
      const proj = this.getActiveProject();
      if (!proj) return;
      const ok = await StorageManager.saveProject(proj);
      this.setSaveStatus(ok ? "Salvo" : "Erro ao salvar", !ok);
    },

    enterProject() {
      this._initialized = false;
      this.state.projects = [];
      this.state.activeProjectId = null;
      this.state.lastPdfBase64 = "";
      this.state.lastParse = null;
      this.state.diagnostics = [];
      this.state.rawLog = "";
      this.explorer.cwd = "";
      this.explorer.selected = this.explorer.renaming = null;
    },

    async ensureInit() {
      if (this._initialized) return;
      this._initialized = true;
      let loaded = await StorageManager.getAllProjects();
      if (typeof projectRecords === "function") loaded = await projectRecords(loaded, (p) => StorageManager.saveProject(p));
      if (loaded && loaded.length) {
        this.state.projects = loaded;
        // Corrige automaticamente projetos de exemplo ja salvos sem \newtheorem{theorem}
        for (const p of this.state.projects) {
          let patched = false;
          for (const f of (p.files || [])) {
            if (
              f.kind === "tex" &&
              typeof f.content === "string" &&
              f.content.includes("\\begin{theorem}[Estabilidade]") &&
              !f.content.includes("\\newtheorem{theorem}") &&
              f.content.includes("\\usepackage{amsmath,amssymb,amsthm}")
            ) {
              f.content = f.content
                .replace("\\usepackage[brazil]{babel}", "\\usepackage[brazilian]{babel}")
                .replace("\\usepackage{amsmath,amssymb,amsthm}", "\\usepackage{amsmath,amssymb,amsthm}\n\\newtheorem{theorem}{Teorema}")
                .replace("Fase (°)", "Fase ($^\\circ$)");
              f.updatedAt = Date.now();
              patched = true;
            }
          }
          if (patched) await StorageManager.saveProject(p);
        }
      } else {
        const starter = createProject("Artigo_SBC_2026", "sbc");
        this.state.projects = [starter];
        await StorageManager.saveProject(starter);
      }
      if (!this.getActiveProject()) {
        this.state.activeProjectId = this.state.projects[0].id;
        this.persistPrefs();
      }
      this.checkBridgeHealth();
    },

    persistPrefs() {
      StorageManager.savePrefs({
        activeProjectId: this.state.activeProjectId,
        viewMode: this.state.viewMode,
        splitRatio: this.state.splitRatio,
        insertBarOpen: this.state.insertBarOpen,
        wordWrap: this.state.wordWrap,
        syncScroll: this.state.syncScroll,
        paperLightMode: this.state.paperLightMode,
        engine: this.state.engine,
        bridgeUrl: this.state.bridgeUrl,
        fontSize: 13
      });
    },

    getActiveProject() {
      return this.state.projects.find(p => p.id === this.state.activeProjectId) || this.state.projects[0] || null;
    },

    getActiveFile() {
      const proj = this.getActiveProject();
      if (!proj) return null;
      // "" = o usuário fechou todas as abas; não reabre nada sozinho.
      if (proj.activeFileId === "") return null;
      let f = proj.files.find(x => x.id === proj.activeFileId);
      if (!f) {
        f = proj.files.find(x => x.path === proj.entrypoint) || proj.files.find(x => x.kind !== "image") || proj.files[0] || null;
        if (f) proj.activeFileId = f.id;
      }
      return f;
    },

    setSaveStatus(text, isDirty = false) {
      const el = document.getElementById("latex-studio-save-status");
      if (!el) return;
      el.textContent = text;
      el.classList.toggle("dirty", isDirty);
    },

    scheduleSave() {
      const proj = this.getActiveProject();
      if (!proj) return;
      proj.updatedAt = Date.now();
      this.setSaveStatus("Salvando...", true);
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(async () => {
        const ok = await StorageManager.saveProject(proj);
        this.setSaveStatus(ok ? "Salvo" : "Erro ao salvar", !ok);
      }, 400);
    },

    /* -------------------- EXPORTAÇÃO -------------------- */
    downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    exportAction(kind) {
      this.closeMenus();
      const proj = this.getActiveProject();
      const file = this.getActiveFile();
      if (!proj) return;
      if (kind === "tex" && file) {
        this.downloadBlob(new Blob([file.content || ""], { type: "text/plain;charset=utf-8" }), baseOf(file.path));
      } else if (kind === "zip") {
        const zip = buildZipBytes(proj.files);
        this.downloadBlob(new Blob([zip], { type: "application/zip" }), `${proj.name}.zip`);
      } else if (kind === "html") {
        const parsed = this.state.lastParse || parseLatexProject(proj);
        const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>${escHtml(proj.name)}</title><style>body{font-family:Georgia,serif;max-width:740px;margin:40px auto;padding:0 24px;line-height:1.62;color:#1a1a1a}table{border-collapse:collapse;margin:16px auto;border-top:2px solid #000;border-bottom:2px solid #000}th,td{padding:5px 12px}pre{background:#f4f4f5;padding:12px;overflow:auto}</style></head><body>${parsed.html}</body></html>`;
        this.downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${proj.name}.html`);
      } else if (kind === "copy" && file) {
        navigator.clipboard?.writeText(file.content || "").then(() => {
          if (typeof showToast === "function") showToast("Código copiado.", "success");
        }).catch(() => {});
      } else if (kind === "json") {
        this.downloadBlob(new Blob([JSON.stringify(proj, null, 2)], { type: "application/json" }), `${proj.name}.json`);
      } else if (kind === "pdf") {
        if (this.state.engine === "pdf" && this.state.lastPdfBase64) {
          const bytes = dataUrlToBytes(`data:application/pdf;base64,${this.state.lastPdfBase64}`);
          this.downloadBlob(new Blob([bytes], { type: "application/pdf" }), `${proj.name}.pdf`);
        } else {
          document.body.classList.add("latex-studio-printing");
          window.print();
          setTimeout(() => document.body.classList.remove("latex-studio-printing"), 500);
        }
      }
    },

    importFromActivePaper() {
      const paper = (typeof APP !== "undefined" && APP.currentPaper) ? APP.currentPaper : null;
      if (!paper) {
        if (typeof showToast === "function") showToast("Abra um artigo PDF no PaperDash primeiro.", "info");
        return;
      }
      const chunks = [];
      (paper.technical_vault || []).slice(0, 6).forEach(v => {
        if (v.latex || v.formula || v.content) {
          chunks.push(`% ${v.label || "Equação"}\n\\begin{equation}\n${v.latex || v.formula || v.content}\n\\end{equation}`);
        }
      });
      if (!chunks.length) {
        if (typeof showToast === "function") showToast("Nenhuma equação encontrada no Cofre Técnico.", "info");
        return;
      }
      this.insertSnippet("\n" + chunks.join("\n\n") + "\n");
      if (typeof showToast === "function") showToast(`${chunks.length} equação(ões) importada(s) do artigo.`, "success");
    },

    /* API exportada para testes */
    parseLatexProject,
    parseBibTex,
    buildZipBytes,
    TEMPLATES
  };

  root.LatexStudio = LatexStudio;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = LatexStudio;
  }
  if (inNode) {
    [
      "./latex-workspace.js",
      "./editor/latex-editor.js",
      "./editor/latex-explorer.js",
      "./editor/latex-images.js",
      "./resultado/latex-preview.js",
      "./resultado/latex-sync.js"
    ].forEach((file) => require(file));
  }
})(typeof window !== "undefined" ? window : globalThis);
