/* Do texto para o PDF e do PDF para o texto: achar no outro lado o ponto clicado. */
(function (root) {
  "use strict";
  const { normalizePath } = root.LatexFiles;

  Object.assign(root.LatexStudio, {
    /* -------------------- SINCRONIA PDF <-> CÓDIGO -------------------- */
    async synctex(body) {
      if (!this.state.lastJobId) return null;
      try {
        const res = await fetch(`${this.state.bridgeUrl}/synctex`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: this.state.lastJobId, ...body })
        });
        const data = await res.json();
        return data.ok ? data : null;
      } catch (_) { return null; }
    },

    // Comparação sem acentos: o pdflatex costuma extrair "á" como "´a".
    syncNorm(text) {
      return String(text || "").replace(/[´`^~¨¸ˆ˜]/g, "").normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").toLowerCase();
    },

    // Palavras de uma página com suas caixas (em pontos, origem no topo).
    async pdfPageWords(pageNo) {
      const page = await this._pdfDoc.getPage(pageNo);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const measure = document.createElement("canvas").getContext("2d");
      measure.font = "100px serif";
      const lines = [];
      content.items.filter(it => it.str).forEach(it => {
        const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
        let line = lines.find(l => Math.abs(l.y - y) < 2.5);
        if (!line) lines.push(line = { y, items: [] });
        line.items.push({ str: it.str, x, width: it.width, size });
      });
      const words = [];
      lines.forEach(line => {
        let text = "";
        const chars = [];
        let end = null;
        line.items.sort((a, b) => a.x - b.x).forEach(it => {
          if (end != null && it.x - end > it.size * 0.18) { text += " "; chars.push(null); }
          const total = measure.measureText(it.str).width || 1;
          let done = "";
          for (const ch of it.str) {
            const x0 = it.x + it.width * (measure.measureText(done).width / total);
            done += ch;
            const x1 = it.x + it.width * (measure.measureText(done).width / total);
            for (let k = 0; k < ch.length; k++) chars.push({ x0, x1, size: it.size });
            text += ch;
          }
          end = it.x + it.width;
        });
        const re = /[\p{L}\p{N}\p{M}´`^~¨¸ˆ˜]+/gu;
        let m;
        while ((m = re.exec(text))) {
          const first = chars[m.index], last = chars[m.index + m[0].length - 1];
          const norm = this.syncNorm(m[0]);
          if (first && last && norm) {
            words.push({ norm, page: pageNo, x0: first.x0, x1: last.x1, y: line.y, size: first.size });
          }
        }
      });
      return words;
    },

    // Duplo clique no PDF: seleciona a palavra correspondente no código.
    async syncPdfToSource(canvas, clientX, clientY) {
      if (!this._pdfDoc) return;
      const rect = canvas.getBoundingClientRect();
      const k = Number(canvas.dataset.baseWidth) / rect.width;
      const x = (clientX - rect.left) * k;
      const y = (clientY - rect.top) * k;
      const pageNo = this.state.pdfPage;
      const words = await this.pdfPageWords(pageNo);
      const word = words.find(w => x >= w.x0 - 1 && x <= w.x1 + 1 && y >= w.y - w.size && y <= w.y + w.size * 0.3);
      if (!word) return;
      const hit = await this.synctex({ mode: "inverse", page: pageNo, x, y });
      const proj = this.getActiveProject();
      if (!proj) return;
      const texts = proj.files.filter(f => f.kind !== "image");
      const hitPath = hit ? normalizePath(hit.file) : "";
      const hitFile = hit && texts.find(f => hitPath === normalizePath(f.path) || hitPath.endsWith(`/${normalizePath(f.path)}`));
      let best = null;
      texts.forEach(f => {
        (f.content || "").split("\n").forEach((line, idx) => {
          const re = /[\p{L}\p{N}\p{M}]+/gu;
          let m;
          while ((m = re.exec(line))) {
            if (this.syncNorm(m[0]) !== word.norm) continue;
            // Perto da linha do SyncTeX vence; comandos (\palavra) só em último caso.
            const score = (f === hitFile ? Math.abs(idx + 1 - hit.line) : 100000 + idx)
              + (line[m.index - 1] === "\\" ? 0.5 : 0);
            if (!best || score < best.score) best = { score, file: f, line: idx, col: m.index, len: m[0].length };
          }
        });
      });
      if (best) this.selectInEditor(best.file, best.line, best.col, best.len);
      else if (hitFile) this.jumpToFileLine(hitFile.path, hit.line);
      else if (typeof showToast === "function") showToast("Não achei essa palavra no código.", "info");
    },

    selectInEditor(file, lineIdx, col, len) {
      if (this.state.viewMode === "preview") this.setViewMode("split");
      this.openFileTab(file.id);
      requestAnimationFrame(() => {
        const ta = document.getElementById("latex-studio-textarea");
        const hl = document.getElementById("latex-studio-highlight");
        if (!ta || !hl) return;
        const lines = ta.value.split("\n");
        const pos = lines.slice(0, lineIdx).reduce((n, l) => n + l.length + 1, 0) + col;
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(pos, pos + len);
        // altura real no <pre>, que acompanha a quebra de linha
        const walker = document.createTreeWalker(hl, NodeFilter.SHOW_TEXT);
        let node, seen = 0;
        while ((node = walker.nextNode())) {
          if (seen + node.length > pos) {
            const range = document.createRange();
            range.setStart(node, pos - seen);
            range.setEnd(node, pos - seen + 1);
            ta.scrollTop = Math.max(0, hl.scrollTop + range.getBoundingClientRect().top - hl.getBoundingClientRect().top - ta.clientHeight / 2);
            break;
          }
          seen += node.length;
        }
        this.syncEditorScroll(ta);
        this.updateCursorStats(ta);
      });
    },

    // Triplo clique no código: mostra a palavra no PDF.
    async syncSourceToPdf(offset) {
      const ta = document.getElementById("latex-studio-textarea");
      const file = this.getActiveFile();
      if (!ta || !file || this.state.engine !== "pdf") return;
      if (!this._pdfDoc || !this.state.lastPdfBase64) {
        if (typeof showToast === "function") showToast("Compile o PDF antes de localizar palavras.", "info");
        return;
      }
      const text = ta.value;
      const isWord = (c) => /[\p{L}\p{N}\p{M}]/u.test(c || "");
      let a = offset, b = offset;
      while (a > 0 && isWord(text[a - 1])) a--;
      while (isWord(text[b])) b++;
      if (a === b) return;
      ta.setSelectionRange(a, b);
      const norm = this.syncNorm(text.slice(a, b));
      const before = text.slice(0, a).split("\n");
      const hit = await this.synctex({ mode: "forward", file: file.path, line: before.length, col: before[before.length - 1].length + 1 });
      const pages = Array.from({ length: this._pdfDoc.numPages }, (_, i) => i + 1);
      if (hit) pages.sort((p, q) => Math.abs(p - hit.page) - Math.abs(q - hit.page));
      let target = null;
      for (const pageNo of pages) {
        const found = (await this.pdfPageWords(pageNo)).filter(w => w.norm === norm);
        if (hit) found.sort((u, v) => Math.abs(u.y - hit.y) - Math.abs(v.y - hit.y));
        if (found.length) { target = found[0]; break; }
      }
      if (!target) {
        if (typeof showToast === "function") showToast("Essa palavra não aparece no PDF. Recompile se o texto mudou.", "info");
        return;
      }
      if (this.state.viewMode === "editor") this.setViewMode("split");
      this.state.pdfPage = target.page;
      await this.renderPdfPreview();
      this.flashPdfWord(target);
    },

    flashPdfWord(word) {
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      const scroller = document.getElementById("latex-studio-paper-scroll");
      const canvas = host?.querySelector("canvas");
      if (!canvas || !scroller) return;
      const k = canvas.getBoundingClientRect().width / Number(canvas.dataset.baseWidth);
      const mark = document.createElement("div");
      mark.className = "latex-studio-sync-mark";
      mark.style.cssText = `left:${canvas.offsetLeft + word.x0 * k - 2}px;top:${canvas.offsetTop + (word.y - word.size * 0.85) * k}px;width:${(word.x1 - word.x0) * k + 4}px;height:${word.size * 1.1 * k}px`;
      host.appendChild(mark);
      const m = mark.getBoundingClientRect(), view = scroller.getBoundingClientRect(), h = host.getBoundingClientRect();
      scroller.scrollTop += m.top - view.top - view.height / 2;
      host.scrollLeft += m.left - h.left - h.width / 2;
      setTimeout(() => mark.remove(), 2500);
    },

    bindSync() {
      document.getElementById("latex-studio-paper-scroll")?.addEventListener("dblclick", (ev) => {
        const canvas = ev.target.closest?.("#latex-studio-pdf-canvas-wrap canvas");
        if (!canvas) return;
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        this.syncPdfToSource(canvas, ev.clientX, ev.clientY);
      });
      document.getElementById("latex-studio-textarea")?.addEventListener("click", (ev) => {
        if (ev.detail !== 3) return;
        this.syncSourceToPdf(this.textOffsetAt(ev.clientX, ev.clientY));
      });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
