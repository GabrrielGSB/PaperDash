/* O resultado ao lado do texto, os diagramas e o sumário. */
(function () {
  const { esc } = window.MarkdownStudioBase;

  Object.assign(window.MarkdownStudioParts ||= {}, {
    toggleToc() {
      this.state.tocOpen = !this.state.tocOpen;
      this.saveNow();
      this.renderWorkspace();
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
        tocEl.innerHTML = `<div class="text-xs text-slate-500 dark:text-slate-500 px-2 py-4 text-center">Nenhum título (#) encontrado.</div>`;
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
        pv.innerHTML = `<div class="text-sm text-slate-500 dark:text-slate-500 italic py-8 text-center">Nada para visualizar ainda. Comece a digitar no editor.</div>`;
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
          box.innerHTML = `<div class="text-xs text-slate-500 dark:text-slate-400">Renderizando diagrama Mermaid...</div>`;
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
    }
  });
})();
