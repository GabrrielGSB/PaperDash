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

  function createFolderObj(name, parentId = null) {
    return {
      id: `mdf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || "Nova pasta").trim() || "Nova pasta",
      parentId: parentId ?? null
    };
  }

  function createDoc(title, content, parentId = null) {
    const now = Date.now();
    return {
      id: `md-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title || "Sem título.md",
      content: content ?? "",
      parentId: parentId ?? null,
      tags: [],
      createdAt: now,
      updatedAt: now,
      isPinned: false
    };
  }

  const storageKey = () => typeof projectKey === "function" ? projectKey(STORAGE_KEY) : STORAGE_KEY;

  function loadState() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.docs) && parsed.docs.length > 0) {
          const migratedWrap = parsed.wrapV2Applied ? !!parsed.wordWrap : true;
          const migratedFormatBar = parsed.formatDefaultV2Applied ? !!parsed.formatBarOpen : false;

          let folders = [];
          let docs = parsed.docs.map(d => ({ ...d }));

          if (!Array.isArray(parsed.folders) || !parsed.foldersV2Applied) {
            folders = Array.isArray(parsed.folders) ? parsed.folders.map(f => ({ ...f })) : [];
            const rootByLower = new Map();
            folders.forEach(f => {
              if ((f.parentId ?? null) === null) {
                rootByLower.set(String(f.name || "").trim().toLowerCase(), f);
              }
            });
            const folderIds = new Set(folders.map(f => f.id));

            docs.forEach(d => {
              if (d.parentId !== undefined) {
                if (d.parentId !== null && !folderIds.has(d.parentId)) {
                  d.parentId = null;
                }
                return;
              }
              const fName = String(d.folder || "").trim();
              if (!fName) {
                d.parentId = null;
                return;
              }
              const key = fName.toLowerCase();
              let folder = rootByLower.get(key);
              if (!folder) {
                folder = createFolderObj(fName, null);
                folders.push(folder);
                folderIds.add(folder.id);
                rootByLower.set(key, folder);
              }
              d.parentId = folder.id;
            });
          } else {
            folders = parsed.folders.map(f => ({
              id: f.id,
              name: String(f.name || "Nova pasta").trim() || "Nova pasta",
              parentId: f.parentId ?? null
            }));
            const folderIds = new Set(folders.map(f => f.id));
            folders.forEach(f => {
              if (f.parentId !== null && !folderIds.has(f.parentId)) {
                f.parentId = null;
              }
            });
            docs.forEach(d => {
              if (d.parentId === undefined) {
                d.parentId = null;
              } else if (d.parentId !== null && !folderIds.has(d.parentId)) {
                d.parentId = null;
              }
            });
          }

          return {
            docs,
            folders,
            foldersV2Applied: true,
            activeDocId: parsed.activeDocId && docs.some(d => d.id === parsed.activeDocId)
              ? parsed.activeDocId
              : docs[0].id,
            viewMode: parsed.viewMode || "split",
            tocOpen: !!parsed.tocOpen,
            wordWrap: migratedWrap,
            wrapV2Applied: true,
            formatBarOpen: migratedFormatBar,
            formatDefaultV2Applied: true,
            syncScroll: parsed.syncScroll !== undefined ? !!parsed.syncScroll : true,
            splitRatio: typeof parsed.splitRatio === "number" ? Math.min(80, Math.max(20, parsed.splitRatio)) : 50
          };
        }
      }
    } catch (_) {
      // fallback para estado inicial
    }
    const geral = { id: "mdf-geral", name: "Geral", parentId: null };
    const welcome = createDoc("Bem-vindo.md", DEFAULT_WELCOME_MD, geral.id);
    welcome.isPinned = true;
    return {
      docs: [welcome],
      folders: [geral],
      foldersV2Applied: true,
      activeDocId: welcome.id,
      viewMode: "split",
      tocOpen: false,
      wordWrap: true,
      wrapV2Applied: true,
      formatBarOpen: false,
      formatDefaultV2Applied: true,
      syncScroll: true,
      splitRatio: 50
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

  function explorerFolderSvg() {
    return `<svg class="md-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
      <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>
      <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
      <path d="M23 27h18M23 32h14M23 37h10" stroke="#365314" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }

  function explorerDocSvg() {
    return `<svg class="md-studio-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">
      <path d="M10 4h24l14 14v38a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M34 4v10a4 4 0 0 0 4 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>
      <path d="M14 24h20M14 51h28" stroke="#cbd5e1" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="10" y="29" width="36" height="17" rx="4" fill="#4f46e5"/>
      <text x="28" y="41.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="800" letter-spacing="0.6">MD</text>
    </svg>`;
  }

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

    leaveProject() {
      if (this._saveTimer) this.saveNow();
      clearTimeout(this._previewTimer);
    },

    enterProject() {
      this.state = loadState();
      this.explorer.cwd = "";
      this.explorer.selected = this.explorer.renaming = null;
    },

    saveNow() {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      try {
        localStorage.setItem(storageKey(), JSON.stringify(this.state));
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

    getFolderById(id) {
      if (!id) return null;
      return (this.state.folders || []).find(f => f.id === id) || null;
    },

    getDocById(id) {
      if (!id) return null;
      return (this.state.docs || []).find(d => d.id === id) || null;
    },

    getItemName(kind, item) {
      if (!item) return "";
      return kind === "folder" ? String(item.name || "") : this.stripMdExt(item.title || "");
    },

    compareNames(a, b) {
      return String(a || "").localeCompare(String(b || ""), "pt-BR", { sensitivity: "base" });
    },

    getSubfolders(parentId) {
      const pid = parentId ?? null;
      return (this.state.folders || [])
        .filter(f => (f.parentId ?? null) === pid)
        .sort((a, b) => this.compareNames(a.name, b.name));
    },

    getDocsInFolder(parentId) {
      const pid = parentId ?? null;
      return (this.state.docs || [])
        .filter(d => (d.parentId ?? null) === pid)
        .sort((a, b) => this.compareNames(this.stripMdExt(a.title), this.stripMdExt(b.title)));
    },

    getBreadcrumbs(folderId) {
      const crumbs = [{ id: null, name: "Documentos" }];
      const chain = [];
      let cur = folderId ? this.getFolderById(folderId) : null;
      const seen = new Set();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        chain.unshift({ id: cur.id, name: cur.name });
        cur = cur.parentId ? this.getFolderById(cur.parentId) : null;
      }
      return crumbs.concat(chain);
    },

    isDescendantFolder(candidateParentId, folderId) {
      let cur = candidateParentId ?? null;
      const seen = new Set();
      while (cur !== null && cur !== undefined && !seen.has(cur)) {
        if (cur === folderId) return true;
        seen.add(cur);
        const f = this.getFolderById(cur);
        cur = f ? (f.parentId ?? null) : null;
      }
      return false;
    },

    uniqueItemName(kind, parentId, base) {
      const siblings = (kind === "folder" ? this.getSubfolders(parentId) : this.getDocsInFolder(parentId))
        .map(item => this.getItemName(kind, item).toLowerCase());
      const cleanBase = String(base || (kind === "folder" ? "Nova pasta" : "Sem título")).trim()
        || (kind === "folder" ? "Nova pasta" : "Sem título");
      if (!siblings.includes(cleanBase.toLowerCase())) return cleanBase;
      let n = 2;
      while (siblings.includes(`${cleanBase} (${n})`.toLowerCase())) n++;
      return `${cleanBase} (${n})`;
    },

    selectDoc(docId) {
      if (this.state.activeDocId === docId) return;
      this.saveNow();
      this.state.activeDocId = docId;
      this.saveNow();
      this.renderWorkspace();
    },

    createNewDoc(parentId) {
      const dest = parentId !== undefined ? (parentId ?? null) : (this.explorer.currentFolderId ?? null);
      const baseName = this.uniqueItemName("doc", dest, "Sem título");
      const doc = createDoc(`${baseName}.md`, `# ${baseName}\n\nComece a escrever…\n`, dest);
      this.state.docs.push(doc);
      this.saveNow();
      this.explorer.selected = { kind: "doc", id: doc.id };
      this.explorer.renaming = { kind: "doc", id: doc.id };
      if (this.explorer.open) {
        this.renderExplorer();
      } else {
        this.state.activeDocId = doc.id;
        this.saveNow();
        this.renderWorkspace();
      }
    },

    createNewFolder(parentId) {
      const dest = parentId !== undefined ? (parentId ?? null) : (this.explorer.currentFolderId ?? null);
      const name = this.uniqueItemName("folder", dest, "Nova pasta");
      const folder = createFolderObj(name, dest);
      this.state.folders.push(folder);
      this.saveNow();
      this.explorer.selected = { kind: "folder", id: folder.id };
      this.explorer.renaming = { kind: "folder", id: folder.id };
      this.renderExplorer();
    },

    deleteItem(kind, id) {
      window.PDFileFx.leave(document.getElementById("md-studio-ex-grid"), id, () => this.removeItem(kind, id));
    },

    removeItem(kind, id) {
      const item = kind === "folder" ? this.getFolderById(id) : this.getDocById(id);
      if (!item) return;
      const label = kind === "folder" ? item.name : this.stripMdExt(item.title);
      let activeDeleted = false;

      if (kind === "doc") {
        activeDeleted = id === this.state.activeDocId;
        this.state.docs = this.state.docs.filter(d => d.id !== id);
      } else {
        const toRemove = new Set([id]);
        let added = true;
        while (added) {
          added = false;
          this.state.folders.forEach(f => {
            if (!toRemove.has(f.id) && toRemove.has(f.parentId)) {
              toRemove.add(f.id);
              added = true;
            }
          });
        }
        const activeDoc = this.getActiveDoc();
        activeDeleted = !!(activeDoc && activeDoc.parentId && toRemove.has(activeDoc.parentId));
        this.state.folders = this.state.folders.filter(f => !toRemove.has(f.id));
        this.state.docs = this.state.docs.filter(d => !(d.parentId && toRemove.has(d.parentId)));
        if (this.explorer.currentFolderId && toRemove.has(this.explorer.currentFolderId)) {
          this.explorer.currentFolderId = null;
        }
      }

      this.explorer.selected = null;
      this.explorer.renaming = null;

      if (this.state.docs.length === 0) {
        const fallback = createDoc("Sem título.md", "# Sem título\n\nComece a escrever…\n", null);
        this.state.docs.push(fallback);
        this.state.activeDocId = fallback.id;
        activeDeleted = true;
      } else if (activeDeleted) {
        this.state.activeDocId = this.state.docs[0].id;
      }

      this.saveNow();
      if (activeDeleted) {
        this.renderWorkspace();
      } else {
        this.renderExplorer();
      }
      if (typeof showToast === "function") {
        showToast(kind === "folder" ? `Pasta "${label}" excluída.` : `Documento "${label}.md" excluído.`, "info");
      }
    },

    deleteDoc(docId, ev) {
      if (ev) ev.stopPropagation();
      this.deleteItem("doc", docId);
    },

    moveItem(kind, id, destFolderId) {
      const destId = destFolderId ?? null;
      if (destId !== null && !this.getFolderById(destId)) return false;
      if (kind === "folder") {
        const folder = this.getFolderById(id);
        if (!folder) return false;
        if (destId === id || this.isDescendantFolder(destId, id) || (folder.parentId ?? null) === destId) return false;
        folder.parentId = destId;
      } else {
        const doc = this.getDocById(id);
        if (!doc) return false;
        if ((doc.parentId ?? null) === destId) return false;
        doc.parentId = destId;
        doc.updatedAt = Date.now();
      }
      this.explorer.selected = null;
      this.saveNow();
      this.renderExplorer();
      return true;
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
      const destFolderId = this.explorer.currentFolderId ?? null;
      let loaded = 0;
      arr.forEach(file => {
        const reader = new FileReader();
        reader.onload = () => {
          const text = typeof reader.result === "string" ? reader.result : "";
          const rawTitle = this.stripMdExt((file.name || "Importado.md").replace(/\.(txt)$/i, ""));
          const uniqueTitle = this.uniqueItemName("doc", destFolderId, rawTitle);
          const doc = createDoc(`${uniqueTitle}.md`, text, destFolderId);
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
    },

    setViewMode(mode) {
      if (!["editor", "split", "preview"].includes(mode)) return;
      this.state.viewMode = mode;
      this.saveNow();
      this.renderWorkspace();
    },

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

    toggleToc() {
      this.state.tocOpen = !this.state.tocOpen;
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

    openFindFromMenu() {
      this.closeConfigMenu();
      if (this.state.viewMode === "preview") {
        this.state.viewMode = "split";
        this.findOpen = true;
        this.saveNow();
        this.renderWorkspace();
        requestAnimationFrame(() => {
          this.toggleFindBar(true);
        });
        return;
      }
      this.toggleFindBar(true);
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

    toggleFindBar(forceState) {
      this.findOpen = typeof forceState === "boolean" ? forceState : !this.findOpen;
      const bar = document.getElementById("md-studio-find-bar");
      if (bar) bar.classList.toggle("hidden", !this.findOpen);
      this.syncConfigMenu();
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
          class="md-studio-toc-item lvl${h.level}"
          title="Título nível ${h.level}: ${esc(h.text)}"
          aria-label="Título nível ${h.level}: ${esc(h.text)}">
          <span class="md-studio-toc-badge" aria-hidden="true">H${h.level}</span>
          <span class="md-studio-toc-label">${esc(h.text)}</span>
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
      await window.ensureVendor?.("mermaid");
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

    openExplorerItem(kind, id) {
      if (kind === "folder") {
        this.navigateExplorer(id);
        return;
      }
      this.selectDoc(id);
      if (window.innerWidth <= 640) {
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
        ${isRen ? "" : 'draggable="true"'} title="${esc(hint)}">
        <div class="md-studio-ex-icon">${kind === "folder" ? explorerFolderSvg() : explorerDocSvg()}</div>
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
        this.openExplorerItem(kind, id);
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
      await Promise.all([window.ensureVendor?.("html2canvas"), window.ensureVendor?.("mermaid")]);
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
      this.closeConfigMenu();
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
              </div>

              <!-- Nome do arquivo; sob ele, meio escondidas, as abinhas Editor/Dividido/Preview -->
              <div class="md-studio-title-zone" id="md-studio-title-zone">
                <div class="md-studio-title-wrap">
                  <input id="md-studio-title-input" type="text" value="${esc(this.stripMdExt(doc?.title || ""))}"
                    oninput="MarkdownStudio.updateActiveTitle(this.value)"
                    onchange="if(MarkdownStudio.explorer.open) MarkdownStudio.renderExplorer();"
                    placeholder="Nome do arquivo..."
                    aria-label="Nome do arquivo"
                    class="w-44 sm:w-56 text-center px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500" />
                  <span title="Arquivo Markdown"
                    class="px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 select-none shrink-0">.md</span>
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
                    class="px-1.5 py-0.5 rounded-md text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">✕</button>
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

  window.MarkdownStudio = MarkdownStudio;
})();
