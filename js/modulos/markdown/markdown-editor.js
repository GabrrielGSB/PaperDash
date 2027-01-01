/* O campo de escrita: teclas, formatação, inserções, localizar e substituir, numeração e rolagem. */
(function () {
  const AUTO_PAIRS = {
    "`": "`",
    "*": "*",
    "_": "_",
    "(": ")",
    "[": "]",
    "{": "}"
  };

  Object.assign(window.MarkdownStudioParts ||= {}, {
    triggerImageUpload() {
      const input = document.getElementById("md-studio-img-input");
      if (input) {
        input.value = "";
        input.click();
      }
    },

    // A imagem vai para o depósito do app e o texto guarda só o endereço curto (pd-asset://id)
    async handleImageUpload(file) {
      if (!file) return;
      const state = this.state, docId = state.activeDocId;
      try {
        const { dataUrl } = await ImageStore.normalize(file);
        const id = `md-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        await ImageStore.save(id, dataUrl, /^data:([^;,]+)/.exec(dataUrl)?.[1] || "image/png");
        if (state !== this.state || state.activeDocId !== docId) return;
        const alt = (file.name || "imagem").replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "");
        this.insertSnippet(`![${alt}](pd-asset://${id})`);
      } catch (err) {
        console.warn("Aviso ao inserir imagem no Markdown:", err);
        if (typeof showToast === "function") showToast("Não foi possível inserir a imagem.", "error");
      }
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
      const length = this.findQuery.length;
      const current = this.findMatches[this.findIndex];
      // Se nenhuma ocorrência está marcada, o primeiro passo vai à mais próxima do cursor, sem pular
      if (dir && !(ta.selectionStart === current && ta.selectionEnd === current + length)) {
        const next = this.findMatches.findIndex(m => m >= ta.selectionStart);
        const count = this.findMatches.length;
        this.findIndex = dir > 0 ? Math.max(0, next) : ((next < 0 ? count : next) - 1 + count) % count;
      } else {
        this.findIndex = (this.findIndex + dir + this.findMatches.length) % this.findMatches.length;
      }
      const start = this.findMatches[this.findIndex];
      const end = start + length;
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
      // Segue para a ocorrência depois do texto que acabou de entrar
      if (this.findMatches.length) {
        this.findIndex = Math.max(0, this.findMatches.findIndex(m => m >= start + rep.length));
        this.stepFind(0);
      }
    },

    replaceAllMatches() {
      const ta = document.getElementById("md-studio-textarea");
      if (!ta || !this.findQuery) return;
      const escaped = this.findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(escaped, "gi");
      const count = (ta.value.match(re) || []).length;
      if (!count) return;
      const rep = this.replaceQuery ?? "";
      ta.value = ta.value.replace(re, () => rep); // o texto novo entra como foi escrito, mesmo com "$"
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

      const plain = !mod && !e.altKey && ta.selectionStart === ta.selectionEnd;
      if (plain) {
        const pos = ta.selectionStart;
        // Digitar o fechamento que já está ali só passa por cima dele
        if (e.key.length === 1 && ")]}*_`".includes(e.key) && ta.value[pos] === e.key) {
          e.preventDefault();
          ta.setSelectionRange(pos + 1, pos + 1);
          this.updateCursorStats(ta);
          return;
        }
        // Espaço logo depois do * ou _ de abertura (item de lista, conta, sublinhado solto): tira o par posto sozinho
        const before = ta.value[pos - 1];
        if (e.key === " " && (before === "*" || before === "_") && ta.value[pos] === before && ta.value[pos - 2] !== before) {
          e.preventDefault();
          ta.value = ta.value.slice(0, pos) + " " + ta.value.slice(pos + 1);
          ta.setSelectionRange(pos + 1, pos + 1);
          this.onTextareaValueChanged(ta, true);
          return;
        }
      }

      // Auto-fechamento apenas quando NÃO há seleção (seleção já é tratada por typing-rise.js)
      if (!mod && !e.altKey && AUTO_PAIRS[e.key] && ta.selectionStart === ta.selectionEnd) {
        const pos = ta.selectionStart;
        const close = AUTO_PAIRS[e.key];
        // Asterisco, sublinhado e crase só abrem par no começo de uma palavra
        if ("*_`".includes(e.key) && pos && !/[\s([{]/.test(ta.value[pos - 1])) return;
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

      const lineStart = start ? val.lastIndexOf("\n", start - 1) + 1 : 0;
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
      const lineStart = start ? val.lastIndexOf("\n", start - 1) + 1 : 0;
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
    }
  });
})();
