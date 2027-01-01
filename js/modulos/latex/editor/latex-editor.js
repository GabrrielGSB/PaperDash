/* O editor: numeração das linhas, teclado, sugestões, localizar e substituir, sumário e avisos da compilação. */
(function (root) {
  "use strict";
  const { escHtml, normalizePath, baseOf } = root.LatexFiles;
  const { StorageManager } = root.LatexStorage;
  const { LATEX_COMMANDS } = root.LatexTemplates;
  const { highlightLatex } = root.LatexParser;

  Object.assign(root.LatexStudio, {
    /* -------------------- EDITOR -------------------- */
    syncEditorVisuals() {
      const ta = document.getElementById("latex-studio-textarea");
      const hl = document.getElementById("latex-studio-highlight");
      const file = this.getActiveFile();
      if (!ta || !hl) return;
      hl.innerHTML = highlightLatex(ta.value, file?.kind || "tex");
      this.renderGutter();
      this.syncEditorScroll(ta);
      this.updateCursorStats(ta);
    },

    renderGutter() {
      const gutter = document.getElementById("latex-studio-gutter");
      const ta = document.getElementById("latex-studio-textarea");
      const file = this.getActiveFile();
      if (!gutter || !ta) return;
      const total = ta.value.split("\n").length;
      const curPath = file ? normalizePath(file.path) : "";
      const diagByLine = new Map();
      (this.state.diagnostics || []).forEach(d => {
        if (normalizePath(d.file) === curPath) {
          const prev = diagByLine.get(d.line);
          if (!prev || d.severity === "erro") diagByLine.set(d.line, d.severity);
        }
      });
      let out = "";
      for (let i = 1; i <= total; i++) {
        const sev = diagByLine.get(i);
        const cls = sev === "erro" ? " is-err" : (sev === "aviso" ? " is-warn" : "");
        out += `<div class="latex-studio-gutter-line${cls}">${i}</div>`;
      }
      gutter.innerHTML = out;
      this.sizeGutterLines();
    },

    // Com quebra de linha, cada número precisa ter a altura que a sua linha ocupa.
    sizeGutterLines() {
      const gutter = document.getElementById("latex-studio-gutter");
      const ta = document.getElementById("latex-studio-textarea");
      const wrapped = document.getElementById("latex-studio-editor-wrap")?.classList.contains("wrapped");
      if (!gutter || !ta || !wrapped || !ta.clientWidth) return;
      const mirror = document.createElement("div");
      const style = getComputedStyle(ta);
      ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "tabSize",
        "paddingLeft", "paddingRight", "whiteSpace", "overflowWrap", "wordBreak"].forEach(k => { mirror.style[k] = style[k]; });
      Object.assign(mirror.style, { position: "absolute", visibility: "hidden", top: "0", left: "0", boxSizing: "border-box", width: `${ta.clientWidth}px` });
      ta.value.split("\n").forEach(line => {
        const row = document.createElement("div");
        row.textContent = line || "\u200b";
        mirror.appendChild(row);
      });
      ta.parentElement.appendChild(mirror);
      const heights = Array.from(mirror.children, row => row.getBoundingClientRect().height);
      mirror.remove();
      heights.forEach((h, i) => { if (gutter.children[i]) gutter.children[i].style.height = `${h}px`; });
      gutter.scrollTop = ta.scrollTop;
    },

    // A largura do editor muda (divisória, janela, menu): as quebras mudam junto.
    bindGutterResize() {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || typeof ResizeObserver !== "function") return;
      this._gutterObserver?.disconnect();
      let width = 0;
      this._gutterObserver = new ResizeObserver(() => {
        if (ta.clientWidth === width) return;
        width = ta.clientWidth;
        this.renderGutter();
      });
      this._gutterObserver.observe(ta);
    },

    syncEditorScroll(ta) {
      const hl = document.getElementById("latex-studio-highlight");
      const gutter = document.getElementById("latex-studio-gutter");
      if (hl) { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; }
      if (gutter) gutter.scrollTop = ta.scrollTop;
      if (this.state.syncScroll && this.state.engine === "instant" && !this._scrollSyncLock) {
        const ps = document.getElementById("latex-studio-paper-scroll");
        if (ps) {
          const maxO = ta.scrollHeight - ta.clientHeight;
          const maxD = ps.scrollHeight - ps.clientHeight;
          if (maxO > 0 && maxD > 0) {
            this._scrollSyncLock = true;
            ps.scrollTop = (ta.scrollTop / maxO) * maxD;
            requestAnimationFrame(() => { this._scrollSyncLock = false; });
          }
        }
      }
    },

    updateCursorStats(ta) {
      const el = document.getElementById("latex-studio-stats");
      if (!el || !ta) return;
      const val = ta.value || "";
      const before = val.slice(0, ta.selectionStart || 0);
      const lines = before.split("\n");
      const ln = lines.length;
      const col = lines[lines.length - 1].length + 1;
      const totalLines = val.split("\n").length;
      const words = (val.trim().match(/\S+/g) || []).length;
      el.textContent = `Ln ${ln}, Col ${col} · ${totalLines} linhas · ${words} palavras · ${val.length} caracteres`;
    },

    onEditorInput(ta) {
      const file = this.getActiveFile();
      if (file) {
        file.content = ta.value;
        file.updatedAt = Date.now();
      }
      this.syncEditorVisuals();
      this.schedulePreview();
      this.scheduleSave();
      this.updateAutocomplete(ta);
      if (this.state.findOpen) this.updateFindMatches();
    },

    onEditorKeyDown(e, ta) {
      // O cursor saiu do lugar das sugestões: elas não valem mais
      if (this._acItems.length && ta.selectionStart !== this._acRange?.[1]) this.closeAutocomplete();
      if (this._acItems.length) {
        if (e.key === "ArrowDown") { e.preventDefault(); this._acIndex = (this._acIndex + 1) % this._acItems.length; this.renderAutocompleteMenu(); return; }
        if (e.key === "ArrowUp") { e.preventDefault(); this._acIndex = (this._acIndex - 1 + this._acItems.length) % this._acItems.length; this.renderAutocompleteMenu(); return; }
        if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); this.applyAutocomplete(this._acItems[this._acIndex]); return; }
        if (e.key === "Escape") { this.closeAutocomplete(); return; }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "Enter") { e.preventDefault(); this.compile(); return; }
      if (mod && !e.shiftKey) {
        const k = e.key.toLowerCase();
        if (k === "b") { e.preventDefault(); this.wrapSelection("\\textbf{", "}", "texto"); return; }
        if (k === "i") { e.preventDefault(); this.wrapSelection("\\textit{", "}", "texto"); return; }
        if (k === "m") { e.preventDefault(); this.wrapSelection("$", "$", "x"); return; }
        if (k === "f") { e.preventDefault(); this.toggleFindBar(true); return; }
        if (k === "s") {
          e.preventDefault();
          this.saveNow().then((ok) => {
            if (typeof showToast === "function") showToast(ok ? "Projeto salvo." : "Não foi possível salvar o projeto.", ok ? "success" : "error");
          });
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        this.handleIndent(ta, e.shiftKey);
        return;
      }

      // Auto-fechamento de \begin{nome} ao apertar Enter
      if (e.key === "Enter" && !mod) {
        const pos = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf("\n", pos - 1) + 1;
        const curLine = ta.value.slice(lineStart, pos);
        const bm = /\\begin\s*\{([a-zA-Z*]+)\}\s*$/.exec(curLine);
        const name = bm?.[1].replace("*", "\\*");
        const count = (edge) => (ta.value.match(new RegExp(`\\\\${edge}\\s*\\{${name}\\}`, "g")) || []).length;
        if (bm && count("end") < count("begin")) {
          e.preventDefault();
          const insert = `\n  \n\\end{${bm[1]}}`;
          ta.setRangeText(insert, pos, ta.selectionEnd, "end");
          ta.setSelectionRange(pos + 3, pos + 3);
          this.onEditorInput(ta);
          return;
        }
      }

      // Auto-fechamento de pares { } [ ] $ $
      const pairs = { "{": "}", "[": "]", "$": "$" };
      if (!mod && !e.altKey && ta.selectionStart === ta.selectionEnd) {
        const pos = ta.selectionStart;
        // \$, \{ e \[ são escritos como estão
        if (/\\*$/.exec(ta.value.slice(0, pos))[0].length % 2) return;
        // Digitar o fechamento que já está ali só passa por cima dele
        if ("}]$".includes(e.key) && ta.value[pos] === e.key) {
          const plain = ta.value.replace(/\\[\s\S]/g, "  ");
          const count = (text, c) => text.split(c).length - 1;
          const closing = e.key === "$"
            ? count(plain.slice(0, pos), "$") % 2 === 1
            : count(plain, e.key === "}" ? "{" : "[") <= count(plain, e.key);
          if (closing) {
            e.preventDefault();
            ta.setSelectionRange(pos + 1, pos + 1);
            this.closeAutocomplete();
            this.updateCursorStats(ta);
            return;
          }
        }
        if (!pairs[e.key]) return;
        e.preventDefault();
        ta.setRangeText(e.key + pairs[e.key], pos, pos, "end");
        ta.setSelectionRange(pos + 1, pos + 1);
        this.onEditorInput(ta);
      }
    },

    handleIndent(ta, outdent) {
      const val = ta.value;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const nl = val.indexOf("\n", end);
      const blockEnd = nl === -1 ? val.length : nl;
      const old = val.slice(lineStart, blockEnd);
      const changed = old.split("\n").map(l => outdent ? l.replace(/^ {1,2}/, "") : "  " + l);
      const lines = changed.join("\n");
      ta.setRangeText(lines, lineStart, blockEnd, "end");
      // A seleção continua sobre o mesmo texto
      const first = changed[0].length - old.split("\n")[0].length;
      const from = Math.max(lineStart, start + first);
      ta.setSelectionRange(from, start === end ? from : Math.max(from, end + lines.length - old.length));
      this.onEditorInput(ta);
    },

    wrapSelection(before, after, placeholder = "") {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta) return;
      const ini = ta.selectionStart, fim = ta.selectionEnd;
      const inner = ta.value.slice(ini, fim) || placeholder;
      ta.setRangeText(before + inner + after, ini, fim, "end");
      ta.setSelectionRange(ini + before.length, ini + before.length + inner.length);
      ta.focus();
      this.onEditorInput(ta);
    },

    insertSnippet(text, cursorOffset = null) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta) return;
      const ini = ta.selectionStart, fim = ta.selectionEnd;
      ta.setRangeText(text, ini, fim, "end");
      const pos = cursorOffset != null ? ini + cursorOffset : ini + text.length;
      ta.setSelectionRange(pos, pos);
      ta.focus();
      this.onEditorInput(ta);
    },

    /* -------------------- AUTOCOMPLETE (\, \cite, \ref) -------------------- */
    updateAutocomplete(ta) {
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos);
      const citeM = /\\cite(?:p|t)?\s*(?:\[[^\]]*\]\s*){0,2}\{(?:[^{}]*,)?\s*([^{},]*)$/.exec(before);
      const refM = /\\(?:eq)?ref\s*\{([^}]*)$/.exec(before);
      const cmdM = /(\\[a-zA-Z]*)$/.exec(before);

      const imgM = /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^}]*)$/.exec(before);

      if (imgM) {
        const q = imgM[1].toLowerCase();
        const paths = (this.getActiveProject()?.files || []).filter(f => f.kind === "image").map(f => normalizePath(f.path));
        this._acItems = paths.filter(x => x.toLowerCase().includes(q)).slice(0, 8);
        this._acRange = [pos - imgM[1].length, pos];
      } else if (citeM) {
        const q = citeM[1].toLowerCase();
        const keys = Object.keys(this.state.lastParse?.bibMap || {}).filter(k => k.toLowerCase().includes(q));
        this._acItems = keys.slice(0, 8);
        this._acRange = [pos - citeM[1].length, pos];
      } else if (refM) {
        const q = refM[1].toLowerCase();
        const keys = Object.keys(this.state.lastParse?.labels || {}).filter(k => k.toLowerCase().includes(q));
        this._acItems = keys.slice(0, 8);
        this._acRange = [pos - refM[1].length, pos];
      } else if (cmdM && cmdM[1].length >= 2) {
        const q = cmdM[1].toLowerCase();
        this._acItems = LATEX_COMMANDS.filter(c => c.toLowerCase().startsWith(q)).slice(0, 8);
        this._acRange = [pos - cmdM[1].length, pos];
      } else {
        this.closeAutocomplete();
        return;
      }
      this._acIndex = 0;
      this.renderAutocompleteMenu();
    },

    renderAutocompleteMenu() {
      const el = document.getElementById("latex-studio-ac-menu");
      if (!el) return;
      if (!this._acItems.length) { el.classList.add("hidden"); return; }
      el.classList.remove("hidden");
      el.innerHTML = this._acItems.map((it, idx) =>
        `<button type="button" class="latex-studio-ac-item${idx === this._acIndex ? " active" : ""}" data-ac-idx="${idx}">${escHtml(it)}</button>`
      ).join("");
      el.querySelectorAll("[data-ac-idx]").forEach(btn => {
        btn.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          this.applyAutocomplete(this._acItems[Number(btn.dataset.acIdx)]);
        });
      });
    },

    applyAutocomplete(item) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || !item || !this._acRange) return;
      const [s, e] = this._acRange;
      if (ta.selectionStart !== e) { this.closeAutocomplete(); return; }
      ta.setRangeText(item, s, e, "end");
      const braceIdx = item.indexOf("{}");
      const pos = braceIdx >= 0 ? s + braceIdx + 1 : s + item.length;
      ta.setSelectionRange(pos, pos);
      this.closeAutocomplete();
      this.onEditorInput(ta);
    },

    closeAutocomplete() {
      this._acItems = [];
      this._acRange = null;
      const el = document.getElementById("latex-studio-ac-menu");
      if (el) el.classList.add("hidden");
    },

    /* -------------------- LOCALIZAR E SUBSTITUIR -------------------- */
    toggleFindBar(force) {
      this.state.findOpen = typeof force === "boolean" ? force : !this.state.findOpen;
      const bar = document.getElementById("latex-studio-find-bar");
      if (bar) bar.classList.toggle("open", this.state.findOpen);
      if (this.state.findOpen) {
        requestAnimationFrame(() => {
          const inp = document.getElementById("latex-studio-find-input");
          if (inp) { inp.focus(); inp.select(); this.updateFindMatches(); }
        });
      }
    },

    findFlags(flags) {
      return this.state.findCase ? flags : `${flags}i`;
    },

    updateFindMatches() {
      const ta = document.getElementById("latex-studio-textarea");
      const countEl = document.getElementById("latex-studio-find-count");
      this.state.findMatches = [];
      const q = this.state.findQuery;
      if (!ta || !q) {
        this.state.findIndex = -1;
        if (countEl) countEl.textContent = "0/0";
        return;
      }
      try {
        const re = this.state.findRegex
          ? new RegExp(q, this.findFlags("g"))
          : new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), this.findFlags("g"));
        let m;
        while ((m = re.exec(ta.value)) !== null) {
          this.state.findMatches.push([m.index, m.index + m[0].length]);
          if (m[0].length === 0) re.lastIndex++;
        }
      } catch (_) {
        // regex inválida
      }
      this.state.findIndex = this.state.findMatches.length ? 0 : -1;
      if (countEl) countEl.textContent = `${this.state.findIndex + 1}/${this.state.findMatches.length}`;
    },

    stepFind(dir = 1) {
      const ta = document.getElementById("latex-studio-textarea");
      const list = this.state.findMatches;
      if (!ta || !list.length) return;
      this.state.findIndex = (this.state.findIndex + dir + list.length) % list.length;
      const [s, e] = list[this.state.findIndex];
      ta.focus();
      ta.setSelectionRange(s, e);
      const countEl = document.getElementById("latex-studio-find-count");
      if (countEl) countEl.textContent = `${this.state.findIndex + 1}/${list.length}`;
    },

    replaceMatch(all = false) {
      const ta = document.getElementById("latex-studio-textarea");
      const q = this.state.findQuery;
      if (!ta || !q) return;
      const replacement = this.state.replaceQuery || "";
      // Na busca comum a troca entra como foi escrita ("$$" não vira "$"); na expressão regular, $1 vale
      const value = this.state.findRegex ? replacement : () => replacement;
      let re;
      try {
        re = new RegExp(this.state.findRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), this.findFlags(all ? "g" : "y"));
      } catch (_) {
        return; // regex inválida
      }
      if (all) {
        ta.value = ta.value.replace(re, value);
        this.onEditorInput(ta);
        this.updateFindMatches();
        return;
      }
      const pair = this.state.findMatches[this.state.findIndex];
      if (!pair) return;
      re.lastIndex = pair[0];
      const whole = ta.value.replace(re, value);
      const inserted = whole.slice(pair[0], whole.length - (ta.value.length - pair[1]));
      ta.setRangeText(inserted, pair[0], pair[1], "end");
      this.onEditorInput(ta);
      this.updateFindMatches();
      // Segue para a ocorrência depois da que foi trocada
      const next = this.state.findMatches.findIndex(([s]) => s >= pair[0] + inserted.length);
      if (next > 0) this.state.findIndex = next;
      const countEl = document.getElementById("latex-studio-find-count");
      if (countEl && next > 0) countEl.textContent = `${next + 1}/${this.state.findMatches.length}`;
    },

    /* -------------------- SUMÁRIO & LOG -------------------- */
    renderToc() {
      const list = document.getElementById("latex-studio-toc-list");
      if (!list) return;
      const toc = this.state.lastParse?.toc || [];
      if (!toc.length) {
        list.innerHTML = `<p class="latex-studio-toc-empty">Nenhuma seção encontrada ainda. Use \\section{...}.</p>`;
        return;
      }
      const entryPath = normalizePath(this.getActiveProject()?.entrypoint || "main.tex");
      list.innerHTML = toc.map((t, i) => `
        <button type="button" class="latex-studio-toc-item lvl${t.level}"
          onclick="LatexStudio.jumpToToc(${i})"
          title="${escHtml(t.num + " " + t.title)} (${escHtml(t.filePath)}:${t.line})">
          <span class="latex-studio-toc-badge" aria-hidden="true">${escHtml(t.num)}</span>
          <span class="latex-studio-toc-label">${escHtml(t.title)}</span>
          ${normalizePath(t.filePath) !== entryPath ? `<span class="latex-studio-toc-file">${escHtml(baseOf(t.filePath))}</span>` : ""}
        </button>
      `).join("");
    },

    jumpToToc(idx) {
      const item = this.state.lastParse?.toc?.[idx];
      if (!item) return;
      this.jumpToFileLine(item.filePath, item.line);
      const sheet = document.getElementById("latex-studio-sheet");
      const anchor = sheet?.querySelector(`#${item.anchorId}`);
      if (anchor) anchor.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    },

    jumpToFileLine(filePath, lineNo) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const target = proj.files.find(f => normalizePath(f.path) === normalizePath(filePath));
      if (!target || target.kind === "image") return;
      this.openFileTab(target.id);
      requestAnimationFrame(() => {
        const ta = document.getElementById("latex-studio-textarea");
        if (!ta) return;
        const lines = ta.value.split("\n");
        let pos = 0;
        for (let i = 0; i < Math.max(0, lineNo - 1) && i < lines.length; i++) pos += lines[i].length + 1;
        ta.focus();
        ta.setSelectionRange(pos, pos + (lines[lineNo - 1]?.length || 0));
        ta.scrollTop = Math.max(0, (lineNo - 3) * 21.5);
        this.syncEditorScroll(ta);
        this.updateCursorStats(ta);
      });
    },

    renderLogDrawer() {
      const drawer = document.getElementById("latex-studio-log-drawer");
      const sum = document.getElementById("latex-studio-log-summary");
      const body = document.getElementById("latex-studio-log-body");
      if (!drawer || !body || !sum) return;
      drawer.classList.toggle("open", this.state.logOpen);
      const diags = this.state.diagnostics || [];
      const nErr = diags.filter(d => d.severity === "erro").length;
      const nWarn = diags.filter(d => d.severity === "aviso").length;
      sum.innerHTML = `<span class="${nErr ? "n-erro" : "n-ok"}">${nErr} erro(s)</span> · <span class="${nWarn ? "n-warn" : ""}">${nWarn} aviso(s)</span>`;
      const diagHtml = diags.map((d, i) => `
        <button type="button" class="latex-studio-diag" onclick="LatexStudio.jumpToDiag(${i})">
          <span class="sev ${d.severity}">${escHtml(d.severity)}</span>
          <span class="where">${escHtml(d.file)}:${d.line}</span>
          <span class="msg">${escHtml(d.message)}</span>
        </button>
      `).join("");
      const rawHtml = this.state.rawLog
        ? `<div class="latex-studio-log-line">${escHtml(this.state.rawLog.slice(-4000))}</div>`
        : (!diags.length ? `<div class="latex-studio-log-line cmd">Nenhum erro ou aviso estrutural encontrado.</div>` : "");
      body.innerHTML = diagHtml + rawHtml;
    },

    jumpToDiag(idx) {
      const d = this.state.diagnostics?.[idx];
      if (!d) return;
      this.jumpToFileLine(d.file, d.line || 1);
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
