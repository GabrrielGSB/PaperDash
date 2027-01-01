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
  const { genId, escHtml, normalizePath, baseOf, detectKind, dataUrlToBytes, buildZipBytes } = root.LatexFiles;
  const { StorageManager } = root.LatexStorage;
  const { TEMPLATES, createProject } = root.LatexTemplates;
  const { parseBibTex, parseLatexProject } = root.LatexParser;

  /* -------------------- BACKUP .json E GLOSSÁRIO -------------------- */
  const TEX_ENGINES = ["pdflatex", "xelatex", "lualatex", "tectonic"];

  // Lê o "Backup projeto .json". Só entram campos conhecidos, com identificadores novos, porque o arquivo vem de fora.
  // Devolve null se o texto não for um projeto LaTeX
  function projectFromBackup(text) {
    let data;
    try { data = JSON.parse(String(text).replace(/^\uFEFF/, "")); } catch (_) { return null; }
    if (!data || !Array.isArray(data.files)) return null;
    const ids = new Map(), paths = new Set(), files = [];
    for (const f of data.files) {
      if (typeof f?.path !== "string" || typeof f.content !== "string") continue;
      const path = normalizePath(f.path);
      const kind = detectKind(path);
      if (!path || paths.has(path) || (kind === "image" && !f.content.startsWith("data:image/"))) continue;
      const id = genId("f");
      paths.add(path);
      ids.set(f.id, id);
      files.push({ id, path, kind, content: f.content, updatedAt: Number(f.updatedAt) || Date.now() });
    }
    if (!files.length) return null;
    const main = files.find(f => f.path === data.entrypoint) || files.find(f => f.kind === "tex") || files[0];
    // "" = todas as abas fechadas
    const active = data.activeFileId === "" ? "" : ids.get(data.activeFileId) || main.id;
    const open = (Array.isArray(data.openFileIds) ? data.openFileIds : []).map(id => ids.get(id)).filter(Boolean);
    if (active && !open.includes(active)) open.push(active);
    return {
      name: String(data.name || "Projeto"),
      entrypoint: main.path,
      files,
      activeFileId: active,
      openFileIds: open,
      emptyFolders: (Array.isArray(data.emptyFolders) ? data.emptyFolders : []).filter(x => typeof x === "string").map(normalizePath).filter(Boolean),
      enginePreference: TEX_ENGINES.includes(data.enginePreference) ? data.enginePreference : "pdflatex",
      createdAt: Number(data.createdAt) || Date.now()
    };
  }

  const TEX_SPECIAL = { "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
  const MATH = /(\$\$[\s\S]+?\$\$|\$[^$]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/;

  // Texto do Glossário para o LaTeX: a matemática fica como está (sempre em linha), o resto é escapado
  function glossaryToTex(text) {
    return String(text ?? "").replace(/\s+/g, " ").trim().split(MATH).map((part, i) => {
      if (i % 2) return `$${part.replace(/^(\$\$|\$|\\\(|\\\[)|(\$\$|\$|\\\)|\\\])$/g, "").trim()}$`;
      return part
        .replace(/[\\~^&%#_{}$]/g, c => TEX_SPECIAL[c] || `\\${c}`)
        .replace(/\*\*([^*]+)\*\*/g, "\\textbf{$1}");
    }).join("");
  }

  // A lista com as definições do artigo, menos as arquivadas. Devolve null se não houver nenhuma
  function glossaryList(glossary, archived) {
    const items = (glossary || []).filter(g => g?.term && g.meaning && !archived?.[g.id]).map(g => {
      const term = String(g.term).trim();
      // O termo de um símbolo é escrito em LaTeX, com ou sem os $
      const head = g.kind === "symbol" ? `$${term.replace(/^\$+|\$+$/g, "")}$` : glossaryToTex(term);
      return `  \\item \\textbf{${head}}: ${glossaryToTex(g.meaning)}`;
    });
    return items.length ? { count: items.length, tex: `% Glossário do artigo\n\\begin{itemize}\n${items.join("\n")}\n\\end{itemize}` } : null;
  }

  /* -------------------- FOLHA EM .html -------------------- */
  // As regras da folha A4 que estão no CSS do app
  function sheetCss() {
    const rules = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let list;
      try { list = sheet.cssRules; } catch (_) { continue; }
      for (const rule of Array.from(list)) {
        if (rule.selectorText?.startsWith(".latex-studio-paper") && !rule.selectorText.startsWith(".latex-studio-paper-")) rules.push(rule.cssText);
      }
    }
    return rules.join("\n");
  }

  const asDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  // O CSS do KaTeX com as fontes woff2 embutidas, para as fórmulas abrirem fora do app
  async function katexCss() {
    const base = "./vendor/katex/";
    const get = async (file) => {
      const res = await fetch(base + file);
      if (!res.ok) throw new Error(file);
      return res;
    };
    // Sem as alternativas woff e ttf, que apontariam para arquivos que não vão junto
    let css = (await (await get("katex.min.css")).text()).replace(/,url\([^)]*\.(?:woff|ttf)\) format\("[^"]*"\)/g, "");
    const fonts = [...new Set(css.match(/fonts\/[\w-]+\.woff2/g) || [])];
    const data = await Promise.all(fonts.map(async (file) => asDataUrl(await (await get(file)).blob())));
    fonts.forEach((file, i) => { css = css.split(`url(${file})`).join(`url(${data[i]})`); });
    return css;
  }

  function standaloneHtml({ title, body, css, dark }) {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escHtml(title)}</title><style>
*{box-sizing:border-box}body{margin:0;padding:24px 16px;background:${dark ? "#0f172a" : "#e4e4e7"}}img{max-width:100%}
${css}
@media (max-width:900px){.latex-studio-paper{padding:36px 24px;font-size:14px}}
@media print{body{padding:0;background:#fff}.latex-studio-paper{box-shadow:none;width:100%;min-height:0;padding:0}}
</style></head><body><article class="latex-studio-paper${dark ? " dark" : ""}">${body}</article></body></html>`;
  }

  // O caminho, ou o primeiro "nome-2.ext" que ninguém usa no projeto
  function freePath(project, path, exceptId) {
    const taken = (p) => project.files.some(f => f.id !== exceptId && normalizePath(f.path) === p);
    const ext = /\.[^./]+$/.exec(path)?.[0] || "";
    let free = path;
    for (let n = 2; taken(free); n++) free = `${path.slice(0, path.length - ext.length)}-${n}${ext}`;
    return free;
  }
  root.LatexFiles.freePath = freePath;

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
      findCase: false, // diferencia maiúsculas de minúsculas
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
      return ok;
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

    // Quem chamar enquanto ainda carrega espera a mesma carga
    ensureInit() {
      if (this._initialized) return this._loading || Promise.resolve();
      this._initialized = true;
      this._loading = this.loadProjects();
      return this._loading;
    },

    async loadProjects() {
      let loaded;
      try {
        loaded = await StorageManager.getAllProjects();
        if (typeof projectRecords === "function") loaded = await projectRecords(loaded, (p) => StorageManager.saveProject(p));
      } catch (err) {
        console.warn("Projetos LaTeX:", err);
        // Mostra um exemplo sem gravar nada e tenta ler de novo na próxima abertura
        this.state.projects = [{ ...createProject("Artigo_SBC_2026", "sbc"), readOnly: true }];
        this._initialized = false;
        if (typeof showToast === "function") showToast("Não foi possível ler os projetos LaTeX. Nada foi apagado; recarregue antes de escrever.", "error");
        return;
      }
      if (loaded && loaded.length) {
        this.state.projects = loaded;
        // Corrige automaticamente projetos de exemplo ja salvos sem \newtheorem{theorem}
        for (const p of this.state.projects) {
          let patched = false;
          // Dois arquivos com o mesmo caminho fariam o backup perder um deles
          const paths = new Set();
          for (const f of (p.files || [])) {
            const path = normalizePath(f.path);
            if (paths.has(path)) {
              f.path = freePath(p, path, f.id);
              patched = true;
            }
            paths.add(normalizePath(f.path));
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

    /* -------------------- BACKUP .json -------------------- */
    // O backup troca o conteúdo do projeto aberto, que continua sendo o mesmo (e do mesmo artigo)
    async restoreBackup(file) {
      let backup = null;
      try { backup = projectFromBackup(await file.text()); } catch (_) { /* arquivo ilegível */ }
      if (!backup) {
        if (typeof showToast === "function") showToast(`"${file.name}" não é um backup de projeto LaTeX.`, "error");
        return [];
      }
      const proj = this.getActiveProject();
      const question = `Excluir os arquivos do projeto "${proj.name}" e colocar no lugar os do backup "${backup.name}"? Para guardar os atuais, exporte antes um backup .json.`;
      if (!(await this.confirmReplace(question)) || this.getActiveProject() !== proj) return [];
      Object.assign(proj, backup, { updatedAt: Date.now() });
      Object.assign(this.state, { lastPdfBase64: "", lastJobId: "", lastParse: null, diagnostics: [], rawLog: "", pdfPage: 1, pdfNumPages: 1 });
      Object.assign(this.explorer, { cwd: "", selected: null, renaming: null });
      await this.saveNow();
      await this.renderWorkspace();
      if (typeof showToast === "function") showToast(`Backup "${proj.name}" importado.`, "success");
      return proj.files;
    },

    // A janela de confirmação do app; fechar sem confirmar vale como "não"
    confirmReplace(message) {
      const modal = document.getElementById("confirm-modal");
      const btn = document.getElementById("confirm-modal-btn");
      if (!modal || !btn) return Promise.resolve(false);
      document.getElementById("confirm-modal-text").textContent = message;
      return new Promise((resolve) => {
        const watch = new MutationObserver(() => { if (modal.classList.contains("hidden")) done(false); });
        const done = (answer) => { watch.disconnect(); btn.onclick = null; resolve(answer); };
        btn.onclick = () => { done(true); closeModal("confirm-modal"); };
        openModal("confirm-modal");
        watch.observe(modal, { attributes: true, attributeFilter: ["class"] });
        btn.focus();
      });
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
        return this.exportHtml(proj);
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

    async exportHtml(proj) {
      let katex = "";
      try {
        katex = await katexCss();
      } catch (_) {
        if (typeof showToast === "function") showToast("Não foi possível incluir o estilo das fórmulas no .html.", "error");
      }
      const html = standaloneHtml({
        title: proj.name,
        body: parseLatexProject(proj).html,
        css: `${katex}\n${sheetCss()}`,
        dark: !this.state.paperLightMode
      });
      this.downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${proj.name}.html`);
    },

    importFromActivePaper() {
      const paper = (typeof APP !== "undefined" && APP.currentPaper) ? APP.currentPaper : null;
      if (!paper) {
        if (typeof showToast === "function") showToast("Abra um artigo PDF no PaperDash primeiro.", "info");
        return;
      }
      if (!this.getActiveFile()) {
        if (typeof showToast === "function") showToast("Abra um arquivo para receber o texto.", "info");
        return;
      }
      const chunks = [];
      const vault = (paper.technical_vault || []).filter(v => v.latex || v.formula || v.content);
      vault.slice(0, 6).forEach(v => {
        // O Cofre pode guardar a fórmula já com $$ ou \[ \], ou como um ambiente completo
        const tex = String(v.latex || v.formula || v.content).trim()
          .replace(/^(\$\$|\\\[|\\\(|\$)([\s\S]*?)(\$\$|\\\]|\\\)|\$)$/, "$2").trim();
        const whole = /^\\begin\s*\{(equation|align|gather|multline)\*?\}/.test(tex);
        chunks.push(`% ${v.label || "Equação"}\n${whole ? tex : `\\begin{equation}\n${tex}\n\\end{equation}`}`);
      });
      const equations = chunks.length;
      const glossary = glossaryList(paper.glossary, APP.currentUserState?.archived_glossary);
      if (glossary) chunks.push(glossary.tex);
      if (!chunks.length) {
        if (typeof showToast === "function") showToast("Nenhuma equação no Cofre Técnico nem definição no Glossário.", "info");
        return;
      }
      this.insertSnippet("\n" + chunks.join("\n\n") + "\n");
      if (typeof showToast === "function") {
        const parts = [equations && `${equations}${vault.length > equations ? ` de ${vault.length}` : ""} equação(ões)`, glossary && `${glossary.count} definição(ões)`].filter(Boolean);
        showToast(`Do artigo: ${parts.join(" e ")}.`, "success");
      }
    },

    /* API exportada para testes */
    parseLatexProject,
    parseBibTex,
    buildZipBytes,
    TEMPLATES,
    projectFromBackup,
    glossaryList,
    standaloneHtml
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
