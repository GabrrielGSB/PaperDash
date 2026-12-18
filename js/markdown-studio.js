/* =========================================================================
   MARKDOWN STUDIO — Editor de Código Markdown Completo (PaperDash)
   ========================================================================= */
(function () {
  const STORAGE_KEY = "paperdash_md_studio_v1";

  const DEFAULT_WELCOME_MD = `# Bem-vindo ao Markdown Studio

Um editor **Markdown completo** integrado ao **PaperDash**, com animação de digitação, destaque de sintaxe, matemática em **KaTeX**, diagramas **Mermaid** e exportação offline.

---

## Recursos principais

- [x] **Editor com animação de digitação** (\`typing-rise\`) e numeração de linhas
- [x] **Atalhos rápidos:** \`Ctrl/Cmd + B\` (negrito), \`Ctrl/Cmd + I\` (itálico), \`Ctrl/Cmd + K\` (link), \`Ctrl/Cmd + F\` (localizar), \`Ctrl/Cmd + S\` (salvar)
- [x] **Split View redimensionável** com rolagem sincronizada
- [x] **Sumário automático (TOC)** e gerenciador de múltiplos arquivos locais
- [ ] Experimente editar este documento ou criar um novo no painel à esquerda!

## Matemática com KaTeX

Fórmula inline: $E = mc^2$ e identidade de Euler $e^{i\\pi} + 1 = 0$.

Bloco em destaque:

$$
\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^{N} \\left[ y_i \\log(\\hat{y}_i) + (1 - y_i) \\log(1 - \\hat{y}_i) \\right]
$$

## Diagramas com Mermaid

\`\`\`mermaid
flowchart LR
  A[Escrever Markdown] --> B{Preview ao vivo}
  B --> C[KaTeX & GFM]
  B --> D[Diagramas Mermaid]
  C --> E[Exportar .md / .html / PDF]
  D --> E
\`\`\`

## Tabela e Bloco de Código

| Atalho | Ação |
| :--- | :--- |
| \`Ctrl/Cmd + B\` | Negrito (\`**texto**\`) |
| \`Ctrl/Cmd + I\` | Itálico (\`*texto*\`) |
| \`Ctrl/Cmd + K\` | Inserir Link |
| \`Tab / Shift+Tab\` | Indentar / Desindentar |

\`\`\`javascript
function saudacao(nome) {
  return \`Olá, \${nome}! Bem-vindo ao PaperDash.\`;
}
console.log(saudacao("Pesquisador"));
\`\`\`

> Dica: você pode exportar este documento como **.md**, **.html** standalone ou imprimir diretamente em **PDF**.
`;

  function dataUrlToBytes(dataUrl) {
    const base64 = dataUrl.split(",")[1] || "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function buildPdfFromJpegPages(pages) {
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let byteLen = 0;

    const pushBytes = (u8) => {
      parts.push(u8);
      byteLen += u8.length;
    };
    const pushStr = (s) => pushBytes(enc.encode(s));

    pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    const objCount = 2 + pages.length * 3;
    const pageObjIds = pages.map((_, i) => 3 + i * 3 + 2);

    // 1: Catalog
    offsets[1] = byteLen;
    pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // 2: Pages
    offsets[2] = byteLen;
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`);

    pages.forEach((pg, i) => {
      const imgId = 3 + i * 3;
      const contentId = imgId + 1;
      const pageId = imgId + 2;

      // Image XObject
      offsets[imgId] = byteLen;
      pushStr(
        `${imgId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${pg.pxWidth} /Height ${pg.pxHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\n` +
        `stream\n`
      );
      pushBytes(pg.bytes);
      pushStr("\nendstream\nendobj\n");

      // Content stream
      const streamBody = `q\n${pg.drawW.toFixed(2)} 0 0 ${pg.drawH.toFixed(2)} ${pg.marginX.toFixed(2)} ${pg.drawY.toFixed(2)} cm\n/Im${i} Do\nQ\n`;
      offsets[contentId] = byteLen;
      pushStr(
        `${contentId} 0 obj\n` +
        `<< /Length ${streamBody.length} >>\n` +
        `stream\n${streamBody}endstream\nendobj\n`
      );

      // Page object (A4: 595.28 x 841.89 pt)
      offsets[pageId] = byteLen;
      pushStr(
        `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ` +
        `/Resources << /XObject << /Im${i} ${imgId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>\nendobj\n`
      );
    });

    const xrefStart = byteLen;
    pushStr(`xref\n0 ${objCount + 1}\n`);
    pushStr("0000000000 65535 f \n");
    for (let id = 1; id <= objCount; id++) {
      pushStr(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(
      `trailer\n<< /Size ${objCount + 1} /Root 1 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF`
    );

    const total = new Uint8Array(byteLen);
    let pos = 0;
    for (const p of parts) {
      total.set(p, pos);
      pos += p.length;
    }
    return new Blob([total], { type: "application/pdf" });
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createDoc(title, content, folder = "Geral") {
    const now = Date.now();
    return {
      id: `md-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title || "Sem título.md",
      content: content ?? "",
      folder: folder || "Geral",
      tags: [],
      createdAt: now,
      updatedAt: now,
      isPinned: false
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.docs) && parsed.docs.length > 0) {
          const migratedWrap = parsed.wrapV2Applied ? !!parsed.wordWrap : true;
          return {
            docs: parsed.docs,
            activeDocId: parsed.activeDocId || parsed.docs[0].id,
            viewMode: parsed.viewMode || "split",
            sidebarOpen: parsed.sidebarOpen !== undefined ? !!parsed.sidebarOpen : true,
            tocOpen: !!parsed.tocOpen,
            wordWrap: migratedWrap,
            wrapV2Applied: true,
            formatBarOpen: parsed.formatBarOpen !== undefined ? !!parsed.formatBarOpen : true,
            syncScroll: parsed.syncScroll !== undefined ? !!parsed.syncScroll : true,
            splitRatio: typeof parsed.splitRatio === "number" ? Math.min(80, Math.max(20, parsed.splitRatio)) : 50,
            folderFilter: parsed.folderFilter || "ALL",
            searchQuery: parsed.searchQuery || ""
          };
        }
      }
    } catch (_) {
      // fallback para estado inicial
    }
    const welcome = createDoc("Bem-vindo.md", DEFAULT_WELCOME_MD, "Geral");
    welcome.isPinned = true;
    return {
      docs: [welcome],
      activeDocId: welcome.id,
      viewMode: "split",
      sidebarOpen: true,
      tocOpen: false,
      wordWrap: true,
      wrapV2Applied: true,
      formatBarOpen: true,
      syncScroll: true,
      splitRatio: 50,
      folderFilter: "ALL",
      searchQuery: ""
    };
  }

  const AUTO_PAIRS = {
    "`": "`",
    "*": "*",
    "_": "_",
    "(": ")",
    "[": "]",
    "{": "}"
  };

  const MarkdownStudio = {
    state: loadState(),
    filesMenuOpen: false,
    findOpen: false,
    findQuery: "",
    replaceQuery: "",
    findMatches: [],
    findIndex: -1,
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

    saveNow() {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        this.setSaveStatus("Salvo");
      } catch (err) {
        console.warn("Falha ao salvar MarkdownStudio:", err);
        this.setSaveStatus("Erro ao salvar");
      }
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

    formatDate(ts) {
      if (!ts) return "";
      try {
        return new Date(ts).toLocaleDateString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        });
      } catch (_) {
        return "";
      }
    },

    getFolders() {
      const set = new Set(["Geral"]);
      this.state.docs.forEach(d => {
        if (d.folder && d.folder.trim()) set.add(d.folder.trim());
      });
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    },

    getFilteredDocs() {
      const q = (this.state.searchQuery || "").trim().toLowerCase();
      const folder = this.state.folderFilter || "ALL";
      return this.state.docs
        .filter(d => {
          if (folder !== "ALL" && (d.folder || "Geral") !== folder) return false;
          if (!q) return true;
          return (
            (d.title || "").toLowerCase().includes(q) ||
            (d.content || "").toLowerCase().includes(q) ||
            (d.folder || "").toLowerCase().includes(q)
          );
        })
        .sort((a, b) => {
          if (!!a.isPinned !== !!b.isPinned) return a.isPinned ? -1 : 1;
          return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
    },

    selectDoc(docId) {
      if (this.state.activeDocId === docId) {
        this.closeFilesMenu();
        return;
      }
      this.filesMenuOpen = false;
      this.saveNow();
      this.state.activeDocId = docId;
      this.saveNow();
      this.renderWorkspace();
    },

    createNewDoc() {
      const num = this.state.docs.length + 1;
      const folder = this.state.folderFilter !== "ALL" ? this.state.folderFilter : "Geral";
      const doc = createDoc(`Nota-${num}.md`, `# Nota ${num}\n\n`, folder);
      this.state.docs.unshift(doc);
      this.state.activeDocId = doc.id;
      this.filesMenuOpen = false;
      this.saveNow();
      this.renderWorkspace();
      requestAnimationFrame(() => {
        const ta = document.getElementById("md-studio-textarea");
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    },

    togglePinDoc(docId, ev) {
      if (ev) ev.stopPropagation();
      const doc = this.state.docs.find(d => d.id === docId);
      if (!doc) return;
      doc.isPinned = !doc.isPinned;
      this.saveNow();
      this.renderDocList();
    },

    renameDoc(docId, ev) {
      if (ev) ev.stopPropagation();
      const doc = this.state.docs.find(d => d.id === docId);
      if (!doc) return;
      const next = window.prompt("Novo nome do documento:", doc.title || "Sem título.md");
      if (next === null) return;
      const cleaned = next.trim() || "Sem título.md";
      doc.title = cleaned.endsWith(".md") || cleaned.endsWith(".markdown") || cleaned.endsWith(".txt") ? cleaned : `${cleaned}.md`;
      doc.updatedAt = Date.now();
      this.saveNow();
      this.renderDocList();
      const titleInput = document.getElementById("md-studio-title-input");
      if (titleInput && this.state.activeDocId === docId) titleInput.value = this.stripMdExt(doc.title);
    },

    duplicateDoc(docId, ev) {
      if (ev) ev.stopPropagation();
      const src = this.state.docs.find(d => d.id === docId);
      if (!src) return;
      const base = (src.title || "Documento.md").replace(/\.(md|markdown|txt)$/i, "");
      const copy = createDoc(`${base} (cópia).md`, src.content, src.folder);
      this.state.docs.unshift(copy);
      this.state.activeDocId = copy.id;
      this.saveNow();
      this.renderWorkspace();
      if (typeof showToast === "function") showToast("Documento duplicado.", "success");
    },

    deleteDoc(docId, ev) {
      if (ev) ev.stopPropagation();
      const doc = this.state.docs.find(d => d.id === docId);
      if (!doc) return;
      if (!window.confirm(`Excluir "${doc.title}"? Esta ação não pode ser desfeita.`)) return;
      this.state.docs = this.state.docs.filter(d => d.id !== docId);
      if (this.state.docs.length === 0) {
        const fallback = createDoc("Sem título.md", "# Novo documento\n\n", "Geral");
        this.state.docs.push(fallback);
      }
      if (this.state.activeDocId === docId) {
        this.state.activeDocId = this.state.docs[0].id;
      }
      this.saveNow();
      this.renderWorkspace();
    },

    triggerImport() {
      const input = document.getElementById("md-studio-import-input");
      if (input) {
        input.value = "";
        input.click();
      }
    },

    handleImportFiles(files) {
      if (!files || !files.length) return;
      const arr = Array.from(files);
      let loaded = 0;
      arr.forEach(file => {
        const reader = new FileReader();
        reader.onload = () => {
          const text = typeof reader.result === "string" ? reader.result : "";
          const folder = this.state.folderFilter !== "ALL" ? this.state.folderFilter : "Geral";
          const doc = createDoc(file.name || "Importado.md", text, folder);
          this.state.docs.unshift(doc);
          this.state.activeDocId = doc.id;
          loaded++;
          if (loaded === arr.length) {
            this.saveNow();
            this.renderWorkspace();
            if (typeof showToast === "function") {
              showToast(`${loaded} arquivo(s) Markdown importado(s).`, "success");
            }
          }
        };
        reader.readAsText(file);
      });
    },

    triggerImageUpload() {
      const input = document.getElementById("md-studio-img-input");
      if (input) {
        input.value = "";
        input.click();
      }
    },

    handleImageUpload(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : "";
        if (!dataUrl) return;
        const alt = (file.name || "imagem").replace(/\.[^.]+$/, "");
        this.insertSnippet(`![${alt}](${dataUrl})`);
      };
      reader.readAsDataURL(file);
    },

    stripMdExt(title) {
      return String(title || "").replace(/\.(md|markdown)$/i, "");
    },

    updateActiveTitle(val) {
      const doc = this.getActiveDoc();
      if (!doc) return;
      const base = this.stripMdExt((val || "").trim());
      doc.title = `${base || "Sem título"}.md`;
      doc.updatedAt = Date.now();
      this.scheduleSave();
      this.renderDocList();
    },

    updateActiveFolder(val) {
      const doc = this.getActiveDoc();
      if (!doc) return;
      doc.folder = (val || "").trim() || "Geral";
      doc.updatedAt = Date.now();
      this.scheduleSave();
      this.renderDocList();
    },

    setViewMode(mode) {
      if (!["editor", "split", "preview"].includes(mode)) return;
      this.state.viewMode = mode;
      this.saveNow();
      this.renderWorkspace();
    },

    toggleSidebar(ev) {
      if (ev) ev.stopPropagation();
      this.closeExportMenu();
      const pop = document.getElementById("md-studio-files-popover");
      const btn = document.getElementById("md-studio-files-btn");
      if (!pop) return;
      const isHidden = pop.classList.toggle("hidden");
      this.filesMenuOpen = !isHidden;
      if (btn) {
        btn.setAttribute("aria-expanded", this.filesMenuOpen ? "true" : "false");
        btn.setAttribute("data-active", this.filesMenuOpen ? "true" : "false");
      }
      if (this.filesMenuOpen) {
        this.renderDocList();
      }
    },

    closeFilesMenu() {
      this.filesMenuOpen = false;
      const pop = document.getElementById("md-studio-files-popover");
      const btn = document.getElementById("md-studio-files-btn");
      if (pop && !pop.classList.contains("hidden")) pop.classList.add("hidden");
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        btn.setAttribute("data-active", "false");
      }
    },

    toggleToc() {
      this.state.tocOpen = !this.state.tocOpen;
      this.saveNow();
      this.renderWorkspace();
    },

    toggleWordWrap() {
      this.state.wordWrap = !this.state.wordWrap;
      this.saveNow();
      const wrap = document.getElementById("md-studio-editor-wrap");
      const btn = document.getElementById("md-studio-wrap-btn");
      if (wrap) wrap.classList.toggle("is-wrapped", this.state.wordWrap);
      if (btn) btn.setAttribute("data-active", this.state.wordWrap ? "true" : "false");
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
    },

    toggleSyncScroll() {
      this.state.syncScroll = !this.state.syncScroll;
      this.saveNow();
      const btn = document.getElementById("md-studio-sync-btn");
      if (btn) btn.setAttribute("data-active", this.state.syncScroll ? "true" : "false");
    },

    toggleFormatBar() {
      this.state.formatBarOpen = !this.state.formatBarOpen;
      this.saveNow();
      const bar = document.getElementById("md-studio-format-bar");
      const btn = document.getElementById("md-studio-format-toggle-btn");
      if (bar) bar.classList.toggle("hidden", !this.state.formatBarOpen);
      if (btn) {
        btn.setAttribute("data-active", this.state.formatBarOpen ? "true" : "false");
        btn.setAttribute("aria-expanded", this.state.formatBarOpen ? "true" : "false");
        btn.title = this.state.formatBarOpen ? "Ocultar barra de formatação" : "Mostrar barra de formatação";
        const icon = btn.querySelector("svg");
        if (icon) icon.classList.toggle("rotate-180", this.state.formatBarOpen);
      }
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
    },

    toggleFindBar(forceState) {
      this.findOpen = typeof forceState === "boolean" ? forceState : !this.findOpen;
      const bar = document.getElementById("md-studio-find-bar");
      const btn = document.getElementById("md-studio-find-btn");
      if (bar) bar.classList.toggle("hidden", !this.findOpen);
      if (btn) btn.setAttribute("data-active", this.findOpen ? "true" : "false");
      if (this.findOpen) {
        requestAnimationFrame(() => {
          const inp = document.getElementById("md-studio-find-input");
          if (inp) {
            const ta = document.getElementById("md-studio-textarea");
            if (ta && ta.selectionStart < ta.selectionEnd && !this.findQuery) {
              const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
              if (!sel.includes("\n") && sel.length <= 80) {
                this.findQuery = sel;
                inp.value = sel;
              }
            }
            inp.focus();
            inp.select();
            this.updateFindMatches();
          }
        });
      }
      const ta = document.getElementById("md-studio-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        requestAnimationFrame(() => syncTypingRiseGeometry(ta, true));
      }
    },

    updateFindMatches() {
      const ta = document.getElementById("md-studio-textarea");
      const countEl = document.getElementById("md-studio-find-count");
      this.findMatches = [];
      if (!ta || !this.findQuery) {
        this.findIndex = -1;
        if (countEl) countEl.textContent = "0/0";
        return;
      }
      const text = ta.value.toLowerCase();
      const needle = this.findQuery.toLowerCase();
      let idx = 0;
      while (idx <= text.length) {
        const found = text.indexOf(needle, idx);
        if (found === -1) break;
        this.findMatches.push(found);
        idx = found + Math.max(1, needle.length);
      }
      if (this.findMatches.length === 0) {
        this.findIndex = -1;
        if (countEl) countEl.textContent = "0/0";
      } else {
        if (this.findIndex < 0 || this.findIndex >= this.findMatches.length) {
          this.findIndex = 0;
        }
        if (countEl) countEl.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
      }
    },

    stepFind(dir = 1) {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      if (!this.findMatches.length) this.updateFindMatches();
      if (!this.findMatches.length) return;
      this.findIndex = (this.findIndex + dir + this.findMatches.length) % this.findMatches.length;
      const start = this.findMatches[this.findIndex];
      const end = start + this.findQuery.length;
      ta.focus();
      ta.setSelectionRange(start, end);
      this.scrollTextareaToOffset(ta, start);
      const countEl = document.getElementById("md-studio-find-count");
      if (countEl) countEl.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
      this.updateCursorStats(ta);
    },

    replaceCurrentMatch() {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta || !this.findQuery) return;
      if (!this.findMatches.length) this.updateFindMatches();
      if (!this.findMatches.length) return;
      const start = this.findMatches[this.findIndex >= 0 ? this.findIndex : 0];
      const end = start + this.findQuery.length;
      const rep = this.replaceQuery ?? "";
      ta.value = ta.value.slice(0, start) + rep + ta.value.slice(end);
      ta.setSelectionRange(start, start + rep.length);
      this.onTextareaValueChanged(ta, true);
      this.updateFindMatches();
      if (this.findMatches.length) this.stepFind(0);
    },

    replaceAllMatches() {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta || !this.findQuery) return;
      const escaped = this.findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(escaped, "gi");
      const count = (ta.value.match(re) || []).length;
      if (!count) return;
      ta.value = ta.value.replace(re, this.replaceQuery ?? "");
      this.onTextareaValueChanged(ta, true);
      this.updateFindMatches();
      if (typeof showToast === "function") showToast(`${count} ocorrência(s) substituída(s).`, "success");
    },

    scrollTextareaToOffset(ta, offset) {
      const before = ta.value.slice(0, offset);
      const lineIdx = before.split("\n").length - 1;
      const lineHeight = 24;
      const targetTop = Math.max(0, lineIdx * lineHeight - ta.clientHeight * 0.35);
      ta.scrollTop = targetTop;
      this.syncEditorScroll(ta);
    },

    onEditorInput(ta) {
      this.onTextareaValueChanged(ta, false);
    },

    onTextareaValueChanged(ta, syncMirrorNow = false) {
      const doc = this.getActiveDoc();
      if (!doc || !ta) return;
      doc.content = ta.value;
      doc.updatedAt = Date.now();
      if (syncMirrorNow && typeof syncTypingRiseMirror === "function") {
        syncTypingRiseMirror(ta, true);
      }
      this.renderGutter(ta.value);
      this.updateCursorStats(ta);
      this.renderToc();
      this.schedulePreviewRender();
      this.scheduleSave();
      if (this.findOpen) this.updateFindMatches();
    },

    onEditorKeyDown(e, ta) {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && !e.shiftKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "b") {
          e.preventDefault();
          this.wrapSelection("**", "**", "texto em negrito");
          return;
        }
        if (k === "i") {
          e.preventDefault();
          this.wrapSelection("*", "*", "texto em itálico");
          return;
        }
        if (k === "k") {
          e.preventDefault();
          this.insertLink();
          return;
        }
        if (k === "s") {
          e.preventDefault();
          this.saveNow();
          if (typeof showToast === "function") showToast("Documento salvo.", "success");
          return;
        }
        if (k === "f") {
          e.preventDefault();
          this.toggleFindBar(true);
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        this.handleTabIndent(ta, e.shiftKey);
        return;
      }

      // Auto-fechamento apenas quando NÃO há seleção (seleção já é tratada por typing-rise.js)
      if (!mod && !e.altKey && AUTO_PAIRS[e.key] && ta.selectionStart === ta.selectionEnd) {
        const pos = ta.selectionStart;
        const close = AUTO_PAIRS[e.key];
        const nextChar = ta.value[pos];
        if (nextChar === close && (e.key === "`" || e.key === "*" || e.key === "_")) {
          return;
        }
        e.preventDefault();
        ta.value = ta.value.slice(0, pos) + e.key + close + ta.value.slice(pos);
        ta.setSelectionRange(pos + 1, pos + 1);
        this.onTextareaValueChanged(ta, true);
      }
    },

    handleTabIndent(ta, outdent) {
      const val = ta.value;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;

      if (start === end && !outdent) {
        this.applyTextareaEdit(ta, start, end, "  ", start + 2, start + 2);
        return;
      }

      const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const lineEndIdx = val.indexOf("\n", end);
      const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const block = val.slice(lineStart, blockEnd);
      const lines = block.split("\n");

      let deltaFirst = 0;
      let deltaTotal = 0;
      const updated = lines.map((line, i) => {
        if (outdent) {
          const remove = line.startsWith("  ") ? 2 : line.startsWith("\t") || line.startsWith(" ") ? 1 : 0;
          if (i === 0) deltaFirst = -remove;
          deltaTotal -= remove;
          return line.slice(remove);
        }
        if (i === 0) deltaFirst = 2;
        deltaTotal += 2;
        return "  " + line;
      }).join("\n");

      this.applyTextareaEdit(
        ta,
        lineStart,
        blockEnd,
        updated,
        Math.max(lineStart, start + deltaFirst),
        Math.max(lineStart, end + deltaTotal)
      );
    },

    applyTextareaEdit(ta, replaceStart, replaceEnd, replacement, selStart, selEnd) {
      if (!ta) return;
      const prevTop = ta.scrollTop;
      const prevLeft = ta.scrollLeft;
      ta.focus({ preventScroll: true });
      if (typeof ta.setRangeText === "function") {
        ta.setRangeText(replacement, replaceStart, replaceEnd, "preserve");
      } else {
        ta.value = ta.value.slice(0, replaceStart) + replacement + ta.value.slice(replaceEnd);
      }
      ta.setSelectionRange(selStart, selEnd);
      ta.scrollTop = prevTop;
      ta.scrollLeft = prevLeft;
      this.onTextareaValueChanged(ta, true);
      ta.scrollTop = prevTop;
      ta.scrollLeft = prevLeft;
      this.syncEditorScroll(ta);
    },

    wrapSelection(before, after, placeholder = "texto") {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const val = ta.value;
      const selected = val.slice(start, end);
      const inner = selected || placeholder;
      const selStart = start + before.length;
      const selEnd = selStart + (selected ? inner.length : placeholder.length);
      this.applyTextareaEdit(ta, start, end, before + inner + after, selStart, selEnd);
    },

    prefixCurrentLines(prefix, toggle = true) {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      const val = ta.value;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const lineEndIdx = val.indexOf("\n", end);
      const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lines = val.slice(lineStart, blockEnd).split("\n");

      const allHave = toggle && lines.every(l => l.startsWith(prefix));
      const nextLines = lines.map(l => {
        if (allHave) return l.slice(prefix.length);
        return prefix + l.replace(/^#{1,6}\s+/, "");
      });
      const joined = nextLines.join("\n");
      this.applyTextareaEdit(ta, lineStart, blockEnd, joined, lineStart, lineStart + joined.length);
    },

    insertSnippet(snippet) {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const pos = start + snippet.length;
      this.applyTextareaEdit(ta, start, end, snippet, pos, pos);
    },

    insertLink() {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = ta.value.slice(start, end);
      const label = selected || "texto do link";
      const snippet = `[${label}](https://)`;
      const urlStart = start + label.length + 3;
      this.applyTextareaEdit(ta, start, end, snippet, urlStart, urlStart + 8);
    },

    insertTable() {
      this.insertSnippet("\n| Coluna 1 | Coluna 2 | Coluna 3 |\n| :--- | :---: | ---: |\n| Valor A | Valor B | Valor C |\n| Valor D | Valor E | Valor F |\n\n");
    },

    insertCodeBlock() {
      this.wrapSelection("\n```javascript\n", "\n```\n", "// seu código aqui");
    },

    insertMathBlock() {
      this.wrapSelection("\n$$\n", "\n$$\n", "f(x) = \\int_{-\\infty}^{\\infty} \\hat{f}(\\xi) e^{2\\pi i \\xi x} d\\xi");
    },

    insertMermaidBlock() {
      this.insertSnippet("\n```mermaid\nflowchart TD\n  A[Início] --> B[Processo]\n  B --> C[Resultado]\n```\n\n");
    },

    renderGutter(text) {
      const gutter = document.getElementById("md-studio-gutter");
      if (!gutter) return;
      const lines = (text || "").split("\n").length;
      let html = "";
      for (let i = 1; i <= lines; i++) {
        html += `<div class="md-studio-gutter-line">${i}</div>`;
      }
      gutter.innerHTML = html;
      const ta = document.getElementById("md-studio-textarea");
      if (ta) gutter.scrollTop = ta.scrollTop;
    },

    syncEditorScroll(ta) {
      const gutter = document.getElementById("md-studio-gutter");
      if (gutter) gutter.scrollTop = ta.scrollTop;
      if (!this.state.syncScroll || this.state.viewMode !== "split") return;
      if (this._scrollSyncLock === "preview") return;
      const preview = document.getElementById("md-studio-preview");
      if (!preview) return;
      const maxEd = Math.max(1, ta.scrollHeight - ta.clientHeight);
      const maxPv = Math.max(1, preview.scrollHeight - preview.clientHeight);
      const ratio = ta.scrollTop / maxEd;
      this._scrollSyncLock = "editor";
      preview.scrollTop = ratio * maxPv;
      clearTimeout(this._scrollSyncUnlockTimer);
      this._scrollSyncUnlockTimer = setTimeout(() => { this._scrollSyncLock = null; }, 60);
    },

    syncPreviewScroll(preview) {
      if (!this.state.syncScroll || this.state.viewMode !== "split") return;
      if (this._scrollSyncLock === "editor") return;
      const ta = document.getElementById("md-studio-textarea");
      if (!ta) return;
      const maxPv = Math.max(1, preview.scrollHeight - preview.clientHeight);
      const maxEd = Math.max(1, ta.scrollHeight - ta.clientHeight);
      const ratio = preview.scrollTop / maxPv;
      this._scrollSyncLock = "preview";
      ta.scrollTop = ratio * maxEd;
      const gutter = document.getElementById("md-studio-gutter");
      if (gutter) gutter.scrollTop = ta.scrollTop;
      clearTimeout(this._scrollSyncUnlockTimer);
      this._scrollSyncUnlockTimer = setTimeout(() => { this._scrollSyncLock = null; }, 60);
    },

    updateCursorStats(ta) {
      const statsEl = document.getElementById("md-studio-stats");
      if (!statsEl || !ta) return;
      const val = ta.value || "";
      const pos = typeof ta.selectionStart === "number" ? ta.selectionStart : 0;
      const before = val.slice(0, pos);
      const linesBefore = before.split("\n");
      const ln = linesBefore.length;
      const col = linesBefore[linesBefore.length - 1].length + 1;
      const totalLines = val.split("\n").length;
      const words = val.trim() ? val.trim().split(/\s+/).length : 0;
      const chars = val.length;
      const readMin = Math.max(1, Math.ceil(words / 200));
      statsEl.textContent = `Ln ${ln}, Col ${col} · ${totalLines} linhas · ${words} palavras · ${chars} caracteres · ~${readMin} min leitura`;
    },

    parseHeadings(text) {
      const lines = (text || "").split("\n");
      const headings = [];
      let inFence = false;
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (/^(```|~~~)/.test(trimmed)) {
          inFence = !inFence;
          return;
        }
        if (inFence) return;
        const m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
        if (m) {
          headings.push({
            level: m[1].length,
            text: m[2].replace(/[`*_~]/g, ""),
            line: idx
          });
        }
      });
      return headings;
    },

    renderToc() {
      const tocEl = document.getElementById("md-studio-toc-list");
      const doc = this.getActiveDoc();
      if (!tocEl || !doc) return;
      const headings = this.parseHeadings(doc.content);
      if (!headings.length) {
        tocEl.innerHTML = `<div class="text-xs text-slate-400 dark:text-slate-500 px-2 py-4 text-center">Nenhum título (#) encontrado.</div>`;
        return;
      }
      tocEl.innerHTML = headings.map((h, i) => `
        <button type="button" onclick="MarkdownStudio.jumpToHeading(${h.line}, ${i})"
          title="${esc(h.text)}"
          style="padding-left: ${8 + (h.level - 1) * 10}px"
          class="whitespace-nowrap block min-w-full text-left py-1.5 pr-2.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-brand-600 dark:hover:text-brand-400 transition">
          <span class="font-mono text-[10px] text-slate-400 mr-1">H${h.level}</span>${esc(h.text)}
        </button>
      `).join("");
    },

    jumpToHeading(lineIdx, headingIdx) {
      const ta = document.getElementById("md-studio-textarea");
      if (ta) {
        const lines = ta.value.split("\n");
        let offset = 0;
        for (let i = 0; i < lineIdx && i < lines.length; i++) {
          offset += lines[i].length + 1;
        }
        ta.focus();
        ta.setSelectionRange(offset, offset);
        this.scrollTextareaToOffset(ta, offset);
        this.updateCursorStats(ta);
      }
      const pv = document.getElementById("md-studio-preview");
      if (pv) {
        const target = pv.querySelector(`[data-md-heading-idx="${headingIdx}"]`);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },

    schedulePreviewRender() {
      clearTimeout(this._previewTimer);
      this._previewTimer = setTimeout(() => {
        this.renderPreview();
      }, 80);
    },

    async renderPreview() {
      const pv = document.getElementById("md-studio-preview");
      const doc = this.getActiveDoc();
      if (!pv || !doc) return;

      const text = doc.content || "";
      if (!text.trim()) {
        pv.innerHTML = `<div class="text-sm text-slate-400 dark:text-slate-500 italic py-8 text-center">Nada para visualizar ainda. Comece a digitar no editor.</div>`;
        return;
      }

      if (typeof renderMarkdownRichText === "function") {
        pv.innerHTML = renderMarkdownRichText(text);
      } else {
        pv.textContent = text;
      }

      // Indexar headings para navegação pelo Sumário (TOC)
      pv.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((el, idx) => {
        el.setAttribute("data-md-heading-idx", String(idx));
      });

      // Pós-processar blocos Mermaid e adicionar botão Copiar em blocos de código
      const pres = Array.from(pv.querySelectorAll("pre"));
      for (const pre of pres) {
        const codeEl = pre.querySelector("code");
        const isMermaid = codeEl && (
          codeEl.classList.contains("language-mermaid") ||
          codeEl.classList.contains("mermaid")
        );

        if (isMermaid) {
          const graphDef = codeEl.textContent || "";
          const box = document.createElement("div");
          box.className = "md-studio-mermaid-box";
          box.innerHTML = `<div class="text-xs text-slate-400">Renderizando diagrama Mermaid...</div>`;
          pre.replaceWith(box);
          await this.renderMermaidIntoBox(box, graphDef);
        } else {
          pre.style.position = "relative";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "md-studio-code-copy-btn";
          btn.textContent = "Copiar";
          btn.onclick = () => {
            const raw = codeEl ? codeEl.textContent : pre.textContent;
            navigator.clipboard?.writeText(raw || "").then(() => {
              btn.textContent = "Copiado!";
              setTimeout(() => { btn.textContent = "Copiar"; }, 1400);
            }).catch(() => {});
          };
          pre.appendChild(btn);
        }
      }

      if (typeof hydrateMarkdownAssets === "function") {
        hydrateMarkdownAssets(pv);
      }
    },

    async renderMermaidIntoBox(box, graphDef) {
      if (!window.mermaid) {
        box.innerHTML = `<div class="text-xs text-amber-600 dark:text-amber-400">Mermaid não carregado.</div>`;
        return;
      }
      try {
        const isDark = document.documentElement.classList.contains("dark");
        window.mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? "dark" : "default",
          securityLevel: "loose"
        });
        const id = `md-mermaid-${++this._mermaidSeq}-${Date.now()}`;
        const { svg } = await window.mermaid.render(id, graphDef.trim());
        box.innerHTML = svg;
      } catch (err) {
        box.innerHTML = `<div class="text-xs text-rose-600 dark:text-rose-400 font-mono whitespace-pre-wrap">Erro Mermaid: ${esc(err?.message || err)}</div>`;
      }
    },

    renderDocList() {
      const listEl = document.getElementById("md-studio-doc-list");
      const folderSelect = document.getElementById("md-studio-folder-filter");
      const datalist = document.getElementById("md-studio-folders-list");
      const folders = this.getFolders();

      if (folderSelect) {
        const cur = this.state.folderFilter || "ALL";
        folderSelect.innerHTML = `<option value="ALL">Todas as pastas</option>` +
          folders.map(f => `<option value="${esc(f)}" ${cur === f ? "selected" : ""}>${esc(f)}</option>`).join("");
      }
      if (datalist) {
        datalist.innerHTML = folders.map(f => `<option value="${esc(f)}"></option>`).join("");
      }
      if (!listEl) return;

      const docs = this.getFilteredDocs();
      if (!docs.length) {
        listEl.innerHTML = `<div class="text-xs text-slate-400 dark:text-slate-500 text-center py-6 px-2">Nenhum documento encontrado.</div>`;
        return;
      }

      listEl.innerHTML = docs.map(d => {
        const active = d.id === this.state.activeDocId;
        return `
          <div onclick="MarkdownStudio.selectDoc('${esc(d.id)}')"
            class="group rounded-xl px-2.5 py-2 cursor-pointer border transition ${active ? "bg-brand-50/90 dark:bg-brand-950/50 border-brand-300 dark:border-brand-700" : "border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60"}">
            <div class="flex items-center justify-between gap-1.5">
              <div class="min-w-0 flex-1 flex items-center gap-1.5">
                ${d.isPinned ? `<span title="Fixado" class="text-amber-500 text-[11px] shrink-0">★</span>` : ""}
                <span class="text-xs font-semibold truncate ${active ? "text-brand-700 dark:text-brand-300" : "text-slate-700 dark:text-slate-200"}">${esc(d.title)}</span>
              </div>
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button type="button" onclick="MarkdownStudio.togglePinDoc('${esc(d.id)}', event)" title="${d.isPinned ? "Desafixar" : "Fixar"}" class="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 text-[11px]">★</button>
                <button type="button" onclick="MarkdownStudio.renameDoc('${esc(d.id)}', event)" title="Renomear" class="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 text-[11px]">✎</button>
                <button type="button" onclick="MarkdownStudio.duplicateDoc('${esc(d.id)}', event)" title="Duplicar" class="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 text-[11px]">⧉</button>
                <button type="button" onclick="MarkdownStudio.deleteDoc('${esc(d.id)}', event)" title="Excluir" class="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-500 text-[11px]">✕</button>
              </div>
            </div>
            <div class="mt-0.5 flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
              <span class="truncate">${esc(d.folder || "Geral")}</span>
              <span class="shrink-0">${esc(this.formatDate(d.updatedAt))}</span>
            </div>
          </div>
        `;
      }).join("");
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

    downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    exportMd() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      const name = (doc.title || "documento.md").endsWith(".md") ? doc.title : `${doc.title}.md`;
      this.downloadFile(name, doc.content || "", "text/markdown;charset=utf-8");
    },

    exportHtml() {
      const doc = this.getActiveDoc();
      const pv = document.getElementById("md-studio-preview");
      if (!doc) return;
      const rendered = pv ? pv.innerHTML : (typeof renderMarkdownRichText === "function" ? renderMarkdownRichText(doc.content) : esc(doc.content));
      const base = (doc.title || "documento").replace(/\.(md|markdown|txt)$/i, "");
      const htmlDoc = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(base)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 820px; margin: 2.5rem auto; padding: 0 1.25rem; line-height: 1.7; color: #0f172a; background: #ffffff; }
    h1, h2, h3, h4 { margin-top: 1.6em; margin-bottom: 0.6em; font-weight: 700; line-height: 1.3; }
    h1 { font-size: 2rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.35em; }
    h2 { font-size: 1.45rem; border-bottom: 1px solid #f1f5f9; padding-bottom: 0.25em; }
    pre { background: #0f172a; color: #f8fafc; padding: 1rem; border-radius: 10px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; background: #f1f5f9; padding: 0.15em 0.35em; border-radius: 4px; }
    pre code { background: transparent; padding: 0; }
    blockquote { border-left: 4px solid #6366f1; margin: 1rem 0; padding: 0.5rem 1rem; background: #f8fafc; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { border: 1px solid #cbd5e1; padding: 0.5rem 0.75rem; text-align: left; }
    th { background: #f8fafc; }
    img { max-width: 100%; border-radius: 8px; }
    .md-studio-code-copy-btn { display: none; }
  </style>
</head>
<body>
${rendered}
</body>
</html>`;
      this.downloadFile(`${base}.html`, htmlDoc, "text/html;charset=utf-8");
    },

    copyMarkdown() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      navigator.clipboard?.writeText(doc.content || "").then(() => {
        if (typeof showToast === "function") showToast("Markdown copiado!", "success");
      }).catch(() => {});
    },

    copyHtml() {
      const pv = document.getElementById("md-studio-preview");
      if (!pv) return;
      navigator.clipboard?.writeText(pv.innerHTML || "").then(() => {
        if (typeof showToast === "function") showToast("HTML copiado!", "success");
      }).catch(() => {});
    },

    async exportPdf() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      if (typeof window.html2canvas !== "function") {
        if (typeof showToast === "function") showToast("Biblioteca de exportação PDF não carregada.", "error");
        return;
      }

      if (typeof showToast === "function") showToast("Gerando PDF...", "info");

      const stage = document.createElement("div");
      stage.className = "md-studio-preview md-studio-pdf-export";
      stage.style.cssText = [
        "position: fixed",
        "left: -10000px",
        "top: 0",
        "width: 794px",
        "padding: 36px 44px",
        "background: #ffffff",
        "color: #0f172a",
        "box-sizing: border-box",
        "z-index: -1"
      ].join(";");

      try {
        const text = doc.content || "";
        if (typeof renderMarkdownRichText === "function") {
          stage.innerHTML = renderMarkdownRichText(text);
        } else {
          stage.textContent = text;
        }
        document.body.appendChild(stage);

        if (typeof hydrateMarkdownAssets === "function") {
          await hydrateMarkdownAssets(stage);
        }

        // Renderizar diagramas Mermaid em tema claro com htmlLabels desativado para captura fiel no html2canvas
        const mermaidCodes = Array.from(stage.querySelectorAll("pre > code.language-mermaid, pre > code.mermaid"));
        if (mermaidCodes.length && window.mermaid) {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: "default",
            securityLevel: "loose",
            flowchart: { htmlLabels: false }
          });
          for (const codeEl of mermaidCodes) {
            const pre = codeEl.parentElement;
            const box = document.createElement("div");
            box.className = "md-studio-mermaid-box";
            try {
              const id = `md-pdf-mermaid-${++this._mermaidSeq}-${Date.now()}`;
              const { svg } = await window.mermaid.render(id, (codeEl.textContent || "").trim());
              box.innerHTML = svg;
            } catch (err) {
              box.textContent = `Erro Mermaid: ${err?.message || err}`;
            }
            if (pre) pre.replaceWith(box);
          }
        }

        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

        const canvas = await window.html2canvas(stage, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          logging: false
        });

        const pageW = 595.28;
        const pageH = 841.89;
        const marginX = 28;
        const marginY = 28;
        const usableW = pageW - marginX * 2;
        const usableH = pageH - marginY * 2;

        const pxPerPt = canvas.width / usableW;
        const sliceMaxPxH = Math.max(1, Math.floor(usableH * pxPerPt));

        const pages = [];
        let offsetY = 0;
        while (offsetY < canvas.height) {
          const sliceH = Math.min(sliceMaxPxH, canvas.height - offsetY);
          const sliceCanvas = document.createElement("canvas");
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceH;
          const ctx = sliceCanvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
          }
          const jpgUrl = sliceCanvas.toDataURL("image/jpeg", 0.92);
          const bytes = dataUrlToBytes(jpgUrl);
          const drawW = usableW;
          const drawH = sliceH / pxPerPt;
          const drawY = pageH - marginY - drawH;
          pages.push({
            bytes,
            pxWidth: sliceCanvas.width,
            pxHeight: sliceCanvas.height,
            drawW,
            drawH,
            marginX,
            drawY
          });
          offsetY += sliceH;
        }

        if (!pages.length) {
          throw new Error("Nenhuma página gerada.");
        }

        const pdfBlob = buildPdfFromJpegPages(pages);
        const base = (doc.title || "documento").replace(/\.(md|markdown|txt)$/i, "");
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${base}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);

        if (typeof showToast === "function") showToast("PDF baixado!", "success");
      } catch (err) {
        console.error("Erro ao gerar PDF:", err);
        if (typeof showToast === "function") showToast("Falha ao gerar PDF.", "error");
      } finally {
        stage.remove();
      }
    },

    printPdf() {
      return this.exportPdf();
    },

    toggleExportMenu(ev) {
      if (ev) ev.stopPropagation();
      this.closeFilesMenu();
      const menu = document.getElementById("md-studio-export-menu");
      const btn = document.getElementById("md-studio-export-btn");
      if (!menu) return;
      const isHidden = menu.classList.toggle("hidden");
      if (btn) btn.setAttribute("aria-expanded", isHidden ? "false" : "true");
    },

    closeExportMenu() {
      const menu = document.getElementById("md-studio-export-menu");
      const btn = document.getElementById("md-studio-export-btn");
      if (menu && !menu.classList.contains("hidden")) {
        menu.classList.add("hidden");
      }
      if (btn) btn.setAttribute("aria-expanded", "false");
    },

    attachGlobalListeners() {
      if (this._globalListenersAttached) return;
      this._globalListenersAttached = true;
      document.addEventListener("click", (ev) => {
        const wrap = document.getElementById("md-studio-export-wrap");
        if (wrap && !wrap.contains(ev.target)) {
          this.closeExportMenu();
        }
        const filesWrap = document.getElementById("md-studio-files-wrap");
        if (filesWrap && !filesWrap.contains(ev.target)) {
          this.closeFilesMenu();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          this.closeExportMenu();
          this.closeFilesMenu();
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

      main.innerHTML = `
        <div class="md-studio-shell flex flex-col gap-2.5">
          <!-- Cabeçalho / Barra Superior -->
          <div class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-2.5 flex flex-col gap-2">
            <!-- Linha 1: Arquivos, Sumário, Renomear arquivo/pasta e Exportar -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 sm:flex-1">
                <div id="md-studio-files-wrap" class="relative">
                  <button id="md-studio-files-btn" type="button"
                    data-active="${this.filesMenuOpen ? "true" : "false"}"
                    aria-haspopup="dialog"
                    aria-expanded="${this.filesMenuOpen ? "true" : "false"}"
                    onclick="MarkdownStudio.toggleSidebar(event)"
                    title="Abrir explorador de arquivos"
                    class="md-studio-toggle-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 transition">
                    <span>Arquivos</span>
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  <div id="md-studio-files-popover"
                    class="${this.filesMenuOpen ? "" : "hidden"} absolute left-0 top-full mt-1.5 z-30 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3 flex flex-col gap-2.5 max-h-[65vh]">
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="MarkdownStudio.createNewDoc()"
                        class="flex-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">+ Novo</button>
                      <button type="button" onclick="MarkdownStudio.triggerImport()"
                        class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Importar</button>
                    </div>
                    <input type="text" value="${esc(s.searchQuery || "")}"
                      oninput="MarkdownStudio.state.searchQuery=this.value; MarkdownStudio.renderDocList();"
                      placeholder="Buscar documentos..."
                      class="w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-brand-500" />
                    <select id="md-studio-folder-filter"
                      onchange="MarkdownStudio.state.folderFilter=this.value; MarkdownStudio.saveNow(); MarkdownStudio.renderDocList();"
                      class="w-full px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 outline-none"></select>
                    <div id="md-studio-doc-list" class="flex-1 overflow-y-auto space-y-1 pr-0.5 max-h-[38vh]"></div>
                  </div>
                </div>
                <button type="button" onclick="MarkdownStudio.toggleToc()" title="Alternar sumário (Outline)"
                  class="px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${s.tocOpen ? "bg-brand-50 dark:bg-brand-950/60 border-brand-300 dark:border-brand-700 text-brand-700 dark:text-brand-300" : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}">
                  Sumário
                </button>
              </div>

              <div class="flex items-center justify-center gap-1.5 min-w-0 order-last w-full sm:order-none sm:w-auto">
                <input id="md-studio-title-input" type="text" value="${esc(this.stripMdExt(doc?.title || ""))}"
                  oninput="MarkdownStudio.updateActiveTitle(this.value)"
                  placeholder="Nome do arquivo..."
                  class="w-44 sm:w-56 text-center px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500" />
                <span title="Arquivo Markdown"
                  class="px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 select-none shrink-0">.md</span>
              </div>

              <div class="flex items-center justify-end gap-1.5 sm:flex-1">
                <input id="md-studio-folder-input" type="text" list="md-studio-folders-list" value="${esc(doc?.folder || "Geral")}"
                  onchange="MarkdownStudio.updateActiveFolder(this.value)"
                  placeholder="Pasta"
                  title="Pasta do documento"
                  class="hidden sm:block w-28 px-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 outline-none focus:border-brand-500" />
                <datalist id="md-studio-folders-list"></datalist>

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
                  class="hidden absolute right-0 top-full mt-1.5 z-30 w-44 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg p-1.5 flex flex-col gap-0.5">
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
              </div>
            </div>

            <!-- Linha 2: Opções à esquerda, Editor/Dividido/Preview centralizado, Formatação à direita -->
            <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
              <div class="flex flex-wrap items-center gap-1.5 sm:flex-1">
                <button id="md-studio-wrap-btn" type="button" data-active="${s.wordWrap ? "true" : "false"}" onclick="MarkdownStudio.toggleWordWrap()"
                  title="Quebra de linha automática"
                  class="md-studio-toggle-btn px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 transition">Quebra</button>
                <button id="md-studio-sync-btn" type="button" data-active="${s.syncScroll ? "true" : "false"}" onclick="MarkdownStudio.toggleSyncScroll()"
                  title="Sincronizar rolagem entre Editor e Preview"
                  class="md-studio-toggle-btn px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 transition">Sync</button>
                <button id="md-studio-find-btn" type="button" data-active="${this.findOpen ? "true" : "false"}" onclick="MarkdownStudio.toggleFindBar()"
                  title="Localizar e Substituir (Ctrl+F)"
                  class="md-studio-toggle-btn px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 transition">Localizar</button>
              </div>

              <div class="flex items-center justify-center order-first w-full sm:order-none sm:w-auto">
                <div class="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                  <button type="button" onclick="MarkdownStudio.setViewMode('editor')" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${s.viewMode === "editor" ? "bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm" : "text-slate-600 dark:text-slate-300"}">Editor</button>
                  <button type="button" onclick="MarkdownStudio.setViewMode('split')" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${s.viewMode === "split" ? "bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm" : "text-slate-600 dark:text-slate-300"}">Dividido</button>
                  <button type="button" onclick="MarkdownStudio.setViewMode('preview')" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${s.viewMode === "preview" ? "bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm" : "text-slate-600 dark:text-slate-300"}">Preview</button>
                </div>
              </div>

              <div class="flex items-center justify-end sm:flex-1">
                <button id="md-studio-format-toggle-btn" type="button"
                  data-active="${s.formatBarOpen ? "true" : "false"}"
                  aria-expanded="${showEditor && s.formatBarOpen ? "true" : "false"}"
                  ${showEditor ? "" : 'aria-hidden="true" tabindex="-1" disabled'}
                  onclick="MarkdownStudio.toggleFormatBar()"
                  title="${s.formatBarOpen ? "Ocultar barra de formatação" : "Mostrar barra de formatação"}"
                  class="md-studio-toggle-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 transition ${showEditor ? "" : "invisible pointer-events-none"}">
                  <span>Formatação</span>
                  <svg class="w-3.5 h-3.5 transition-transform duration-150 ${s.formatBarOpen ? "rotate-180" : ""}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>
            </div>

            <!-- Barra de Formatação (Linha 3 colapsável) -->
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
                    class="px-1.5 py-0.5 rounded-md text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">✕</button>
                </div>
                <div id="md-studio-toc-list" class="flex-1 overflow-y-auto space-y-0.5 min-h-0"></div>
              </aside>
            ` : ""}
          </div>

          <!-- Inputs ocultos para importação -->
          <input id="md-studio-import-input" type="file" accept=".md,.markdown,.txt" multiple class="hidden"
            onchange="MarkdownStudio.handleImportFiles(this.files)" />
          <input id="md-studio-img-input" type="file" accept="image/*" class="hidden"
            onchange="MarkdownStudio.handleImageUpload(this.files?.[0])" />
        </div>
      `;

      this.renderDocList();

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

  window.MarkdownStudio = MarkdownStudio;
})();
