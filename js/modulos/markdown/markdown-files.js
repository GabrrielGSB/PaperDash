/* Os documentos e as pastas: criar, renomear, mover, excluir e importar. */
(function () {
  const { createFolderObj, createDoc } = window.MarkdownStudioBase;

  Object.assign(window.MarkdownStudioParts ||= {}, {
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

    // Pergunta antes, na mesma janela de confirmação do app
    deleteItem(kind, id) {
      const item = kind === "folder" ? this.getFolderById(id) : this.getDocById(id);
      const text = document.getElementById("confirm-modal-text"), btn = document.getElementById("confirm-modal-btn");
      if (!item || !text || !btn) return;
      const state = this.state;
      text.textContent = kind === "folder"
        ? `Excluir a pasta "${item.name}" e tudo que está dentro dela? Isso não pode ser desfeito.`
        : `Excluir o documento "${this.stripMdExt(item.title)}.md"? Isso não pode ser desfeito.`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        if (state !== this.state) return;
        window.PDFileFx.leave(document.getElementById("md-studio-ex-grid"), id, () => this.removeItem(kind, id));
      };
      openModal("confirm-modal");
      btn.focus();
    },

    removeItem(kind, id) {
      const item = kind === "folder" ? this.getFolderById(id) : this.getDocById(id);
      if (!item) return;
      const label = kind === "folder" ? item.name : this.stripMdExt(item.title);
      let activeDeleted = false;
      const linkIds = this.state.docs.map(d => d.vinculo?.id).filter(Boolean);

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
      linkIds.forEach(linkId => this.forgetLink(linkId));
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
      if (window.LinkedFile?.supported()) {
        this.importLinked().catch(err => {
          console.warn("Aviso ao importar com vínculo:", err);
          this.pickImportFiles();
        });
        return;
      }
      this.pickImportFiles();
    },

    pickImportFiles() {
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
      let failed = 0;
      // Grava e mostra quando todos terminaram, com erro ou não
      const finish = () => {
        if (loaded + failed < arr.length) return;
        if (loaded) {
          this.saveNow();
          this.renderWorkspace();
          if (typeof showToast === "function") showToast(`${loaded} arquivo(s) Markdown importado(s).`, "success");
        }
        if (failed && typeof showToast === "function") showToast(`${failed} arquivo(s) não puderam ser lidos.`, "error");
      };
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
          finish();
        };
        reader.onerror = () => {
          failed++;
          finish();
        };
        reader.readAsText(file);
      });
    },

    stripMdExt(title) {
      return String(title || "").replace(/\.(md|markdown)$/i, "");
    }
  });
})();
