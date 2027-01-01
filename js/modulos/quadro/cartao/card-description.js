/* A descrição do cartão: escrever, ver o resultado, achar no texto o ponto clicado e importar um arquivo .md. */
Object.assign(KanbanBoard, {
  toggleCardDescCollapse() {
    this.setCardDescCollapsed(!this.cardDescCollapsed);
  },

  setCardDescCollapsed(collapsed) {
    this.cardDescCollapsed = !!collapsed;
    if (this.cardDescCollapsed && this.isEditingCardDesc) {
      this.setCardDescEditMode(false);
    }
    const body = document.getElementById("kanban-card-desc-body");
    const hint = document.getElementById("kanban-card-desc-hint");
    const btn = document.getElementById("kanban-card-desc-collapse-btn");

    if (body) body.classList.toggle("hidden", this.cardDescCollapsed);
    if (hint) hint.classList.toggle("hidden", this.cardDescCollapsed);
    if (btn) {
      btn.setAttribute("aria-expanded", String(!this.cardDescCollapsed));
      btn.title = this.cardDescCollapsed ? "Expandir descrição" : "Recolher descrição";
    }
  },

  setCardDescEditMode(editing, caretPos = null) {
    this.isEditingCardDesc = !!editing;
    const preview = document.getElementById("kanban-card-desc-preview");
    const wrap = document.getElementById("kanban-card-desc-editor-wrap");
    const ta = document.getElementById("kanban-card-desc-input");
    const hint = document.getElementById("kanban-card-desc-hint");

    if (preview) preview.classList.toggle("hidden", this.isEditingCardDesc);
    if (wrap) wrap.classList.toggle("hidden", !this.isEditingCardDesc);
    if (hint) {
      hint.textContent = this.isEditingCardDesc
        ? "Esc ou clique fora para visualizar"
        : "Clique 3× para editar";
    }

    if (this.isEditingCardDesc && ta) {
      if (ta.dataset) ta.dataset.typingRise = "1";
      if (typeof initTypingRiseMirrors === "function" && wrap) {
        initTypingRiseMirrors(wrap);
      }
      if (typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(ta, true);
      }
      ta.focus({ preventScroll: true });
      const pos = caretPos == null
        ? ta.value.length
        : Math.max(0, Math.min(ta.value.length, caretPos));
      ta.setSelectionRange(pos, pos);
      this.scrollTextareaToCaret(ta, pos);
      try {
        ta.scrollIntoView({ block: "nearest", behavior: "instant" });
      } catch (_) {
        ta.scrollIntoView({ block: "nearest" });
      }
      if (typeof syncTypingRiseMirror === "function") {
        syncTypingRiseMirror(ta, true);
      }
      requestAnimationFrame(() => {
        if (!this.isEditingCardDesc || !ta.isConnected) return;
        this.scrollTextareaToCaret(ta, pos);
        if (typeof syncTypingRiseMirror === "function") {
          syncTypingRiseMirror(ta, true);
        }
      });
    } else {
      this.updateCardDescPreview();
    }
  },

  scrollTextareaToCaret(ta, pos) {
    if (!ta || ta.clientWidth === 0 || ta.clientHeight === 0) return;
    const cs = window.getComputedStyle(ta);
    const div = document.createElement("div");
    div.style.position = "fixed";
    div.style.visibility = "hidden";
    div.style.top = "-9999px";
    div.style.left = "-9999px";
    div.style.pointerEvents = "none";
    div.style.boxSizing = cs.boxSizing;
    div.style.width = `${ta.clientWidth}px`;
    div.style.paddingTop = cs.paddingTop;
    div.style.paddingRight = cs.paddingRight;
    div.style.paddingBottom = cs.paddingBottom;
    div.style.paddingLeft = cs.paddingLeft;
    div.style.fontFamily = cs.fontFamily;
    div.style.fontSize = cs.fontSize;
    div.style.fontWeight = cs.fontWeight;
    div.style.fontStyle = cs.fontStyle;
    div.style.letterSpacing = cs.letterSpacing;
    div.style.wordSpacing = cs.wordSpacing;
    div.style.lineHeight = cs.lineHeight;
    div.style.tabSize = cs.tabSize;
    div.style.whiteSpace = "pre-wrap";
    div.style.overflowWrap = "break-word";
    div.style.wordBreak = "normal";

    div.textContent = ta.value.slice(0, pos);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    div.appendChild(marker);
    document.body.appendChild(div);
    const markerTop = marker.offsetTop;
    document.body.removeChild(div);

    const lineH = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 14) * 1.5 || 20;
    const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
    const targetScrollTop = Math.max(
      0,
      Math.min(maxScroll, markerTop - Math.floor(ta.clientHeight / 2) + Math.floor(lineH / 2))
    );
    ta.scrollTop = targetScrollTop;
    const mirror = ta._typingRiseState?.mirror;
    if (mirror) {
      mirror.scrollTop = ta.scrollTop;
      mirror.scrollLeft = ta.scrollLeft;
    }
  },

  onCardDescPreviewClick(e) {
    if (e.detail !== 3) return;
    const preview = document.getElementById("kanban-card-desc-preview");
    const rawText = document.getElementById("kanban-card-desc-input")?.value || "";
    const caretPos = preview
      ? this.findRawOffsetFromRenderedClick(preview, rawText, e.clientX, e.clientY)
      : rawText.length;
    try {
      window.getSelection()?.removeAllRanges?.();
    } catch (_) {}
    this.setCardDescEditMode(true, caretPos);
  },

  findRawOffsetFromRenderedClick(previewEl, rawText, clientX, clientY) {
    if (!rawText || !rawText.trim()) return 0;
    let node = null;
    let offset = 0;
    if (typeof document.caretPositionFromPoint === "function") {
      const pos = document.caretPositionFromPoint(clientX, clientY);
      if (pos) {
        node = pos.offsetNode;
        offset = pos.offset;
      }
    } else if (typeof document.caretRangeFromPoint === "function") {
      const range = document.caretRangeFromPoint(clientX, clientY);
      if (range) {
        node = range.startContainer;
        offset = range.startOffset;
      }
    }
    if (!node || !previewEl.contains(node)) return rawText.length;

    let renderedPrefix = "";
    try {
      const r = document.createRange();
      r.setStart(previewEl, 0);
      r.setEnd(node, offset);
      renderedPrefix = r.toString();
    } catch (_) {
      return rawText.length;
    }

    const renderedFull = previewEl.innerText || previewEl.textContent || "";
    const expectedRatio = renderedPrefix.length / Math.max(1, renderedFull.length);
    const expectedPos = Math.round(expectedRatio * rawText.length);

    const before = renderedPrefix.slice(-24).replace(/\s+/g, " ").trimStart();
    const after = renderedFull.slice(renderedPrefix.length, renderedPrefix.length + 24).replace(/\s+/g, " ").trimEnd();

    const findClosestIndex = (haystack, needle, target, addLen = 0) => {
      if (!needle) return -1;
      let best = -1;
      let bestDist = Infinity;
      let from = 0;
      while (from <= haystack.length - needle.length) {
        const idx = haystack.indexOf(needle, from);
        if (idx === -1) break;
        const pos = idx + addLen;
        const dist = Math.abs(pos - target);
        if (dist < bestDist) {
          bestDist = dist;
          best = pos;
        }
        from = idx + 1;
      }
      return best;
    };

    const lengths = [18, 12, 8, 5, 3];
    if (before) {
      const afterProbe = after.slice(0, 4);
      for (const len of lengths) {
        if (before.length < len) continue;
        const sub = before.slice(-len);
        const idx = findClosestIndex(rawText, sub, expectedPos, sub.length);
        if (idx !== -1) {
          if (afterProbe) {
            const ahead = rawText.slice(idx, idx + 12);
            if (ahead.includes(afterProbe)) return idx;
          } else {
            return idx;
          }
        }
      }
      for (const len of lengths) {
        if (before.length < len) continue;
        const sub = before.slice(-len);
        const idx = findClosestIndex(rawText, sub, expectedPos, sub.length);
        if (idx !== -1) return idx;
      }
    } else if (after) {
      for (const len of lengths) {
        if (after.length < len) continue;
        const sub = after.slice(0, len);
        const idx = findClosestIndex(rawText, sub, expectedPos, 0);
        if (idx !== -1) return idx;
      }
    }

    return Math.max(0, Math.min(rawText.length, expectedPos));
  },

  onCardDescBlur() {
    this.setCardDescEditMode(false);
  },

  onCardDescKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.setCardDescEditMode(false);
    }
  },

  updateCardDescPreview() {
    const preview = document.getElementById("kanban-card-desc-preview");
    const val = document.getElementById("kanban-card-desc-input")?.value || "";
    if (!preview) return;
    if (!val.trim()) {
      preview.innerHTML = `<span class="text-xs text-slate-500 dark:text-slate-400 italic">Sem descrição ainda. Clique 3 vezes para editar...</span>`;
      return;
    }
    preview.innerHTML = typeof linkifyHtmlGlossaryTerms === "function"
      ? linkifyHtmlGlossaryTerms(renderMarkdownRichText(val))
      : renderRichText(val);
  },

  triggerImportDescMd() {
    // Onde o navegador deixa, a importação já fica vinculada ao arquivo
    if (this.cardLinkSupported?.()) return this.importLinkedDescMd();
    const input = document.getElementById("kanban-card-desc-md-input");
    if (!input) return;
    input.value = "";
    input.click();
  },

  onCardDescMdFileChange(input) {
    const file = input?.files?.[0];
    if (file) this.importDescMdFile(file);
    if (input) input.value = "";
  },

  async importDescMdFile(file) {
    const isMd = !!file && (/\.(md|markdown)$/i.test(file.name || "") || file.type === "text/markdown");
    if (!isMd) {
      if (typeof showToast === "function") showToast("Selecione um arquivo .md válido.", "error");
      return;
    }
    let text = "";
    try {
      if (typeof file.text === "function") {
        text = await file.text();
      } else {
        text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error || new Error("read error"));
          reader.readAsText(file);
        });
      }
    } catch (_) {
      if (typeof showToast === "function") showToast("Não foi possível ler o arquivo .md.", "error");
      return;
    }
    text = this.unwrapMarkdownSoftBreaks(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"));
    this.setCardDescText(text);
    if (typeof showToast === "function") showToast("Arquivo .md importado para a descrição.", "success");
  },

  // Troca o texto da descrição na janela, também na tela cheia
  setCardDescText(text) {
    const ta = document.getElementById("kanban-card-desc-input");
    if (!ta) return;
    ta.value = text;
    if (this.cardDescCollapsed) this.setCardDescCollapsed(false);
    this.updateCardDescPreview();
    if (this.isEditingCardDesc && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(ta, true);
    }
    if (this.descFullscreenOpen) {
      const fsTa = document.getElementById("kanban-desc-fs-textarea");
      const fsPv = document.getElementById("kanban-desc-fs-preview");
      if (fsTa) {
        fsTa.value = text;
        if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(fsTa, true);
      }
      if (fsPv && this.descFsMode !== "raw") fsPv.innerHTML = this.renderDescMarkdown(text);
    }
  },

  // Junta quebras de linha suaves (hard-wrap de 80 cols) ao importar arquivos .md para manter o editor limpo
  unwrapMarkdownSoftBreaks(text) {
    const lines = String(text || "").split("\n");
    const out = [];
    let i = 0;

    // Preserva YAML frontmatter no topo
    if (lines[0] && /^---\s*$/.test(lines[0])) {
      let end = -1;
      for (let j = 1; j < lines.length; j++) {
        if (/^(?:---|\.\.\.)\s*$/.test(lines[j])) { end = j; break; }
      }
      if (end > 0) {
        for (let j = 0; j <= end; j++) out.push(lines[j]);
        i = end + 1;
      }
    }

    const isBlank = (l) => /^\s*$/.test(l);
    const isFence = (l) => l.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    const isHardBreak = (l) => /(?: {2,}|\\)$/.test(l);
    const isSetextUnderline = (l) => /^[ ]{0,3}(?:=+|-+)\s*$/.test(l);
    const isBlockStart = (l) =>
      /^[ ]{0,3}#{1,6}(?:\s|$)/.test(l) ||
      /^[ ]{0,3}>/.test(l) ||
      /^[ ]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(l) ||
      /^[ ]{0,3}(?:[-*+]|\d+[.)])\s+/.test(l) ||
      /^[ ]{0,3}\|/.test(l) ||
      /^[ ]{0,3}<\/?[a-zA-Z!/?]/.test(l) ||
      /^[ ]{0,3}\[[^\]]+\]:\s/.test(l) ||
      /^(?: {4}|\t)/.test(l);
    const isListStart = (l) => /^[ ]{0,3}(?:[-*+]|\d+[.)])\s+/.test(l);

    let inFence = null;
    let inMath = false;
    let curCanJoin = false;
    let curInList = false;

    for (; i < lines.length; i++) {
      const line = lines[i];

      // Bloco de código cercado (``` ou ~~~)
      if (inFence) {
        out.push(line);
        const closeRe = new RegExp(`^[ ]{0,3}${inFence[0]}{${inFence.length},}\\s*$`);
        if (closeRe.test(line)) inFence = null;
        continue;
      }
      const fenceMatch = isFence(line);
      if (fenceMatch && !inMath) {
        inFence = fenceMatch[1];
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Bloco matemático ($$ ... $$)
      if (inMath) {
        out.push(line);
        if (/\$\$\s*$/.test(line)) inMath = false;
        continue;
      }
      if (/^[ ]{0,3}\$\$/.test(line)) {
        out.push(line);
        // Só entra em modo multi-linha se não fechar na mesma linha
        const trimmed = line.trim();
        if (!(trimmed.length > 2 && trimmed.endsWith("$$"))) {
          inMath = true;
        }
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Linha em branco separa blocos
      if (isBlank(line)) {
        out.push("");
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Linha de tabela (contém | e não é texto comum com barra isolada se próxima/atual começar com | ou separador)
      const isTableLine = /^[ ]{0,3}\|/.test(line) || (/^\s*:?-{3,}:?\s*\|/.test(line));
      if (isTableLine) {
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      // Sublinhado Setext preserva a linha anterior
      if (isSetextUnderline(line)) {
        out.push(line);
        curCanJoin = false;
        curInList = false;
        continue;
      }

      const nextLine = lines[i + 1];
      const nextIsSetext = nextLine !== undefined && isSetextUnderline(nextLine);
      const listStart = isListStart(line);

      if (curCanJoin && !isBlockStart(line) && !nextIsSetext) {
        // Continuação suave: em lista aceita indentação de até 4+ espaços se curInList for verdadeiro
        const prevIdx = out.length - 1;
        out[prevIdx] = `${out[prevIdx]} ${line.trim()}`;
        curCanJoin = !isHardBreak(line);
        continue;
      }

      // Em item de lista, uma linha indentada que não abre outro item/bloco continua o item
      if (curInList && curCanJoin && /^(?: {1,4}|\t)\S/.test(line) && !isListStart(line) && !isFence(line) && !/^[ ]{0,3}>/.test(line) && !/^[ ]{0,3}\$\$/.test(line) && !nextIsSetext) {
        const prevIdx = out.length - 1;
        out[prevIdx] = `${out[prevIdx]} ${line.trim()}`;
        curCanJoin = !isHardBreak(line);
        continue;
      }

      out.push(line);
      if (listStart) {
        curInList = true;
        curCanJoin = !isHardBreak(line) && !nextIsSetext;
      } else if (isBlockStart(line) || nextIsSetext) {
        curInList = false;
        curCanJoin = false;
      } else {
        curInList = false;
        curCanJoin = !isHardBreak(line);
      }
    }

    return out.join("\n");
  },

  renderDescMarkdown(val, emptyText = "Sem descrição ainda...") {
    if (!val || !val.trim()) {
      return `<span class="text-xs text-slate-500 dark:text-slate-400 italic">${escapeHtml(emptyText)}</span>`;
    }
    return typeof linkifyHtmlGlossaryTerms === "function"
      ? linkifyHtmlGlossaryTerms(renderMarkdownRichText(val))
      : renderRichText(val);
  }
});
