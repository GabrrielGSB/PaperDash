/* O resultado ao lado do texto: a prévia instantânea, a compilação pelo servidor local e o PDF. */
(function (root) {
  "use strict";
  const { escHtml, dataUrlToBytes } = root.LatexFiles;
  const { parseLatexProject } = root.LatexParser;

  Object.assign(root.LatexStudio, {
    /* -------------------- BRIDGE PDF REAL -------------------- */
    async checkBridgeHealth() {
      try {
        const ctrl = typeof AbortController === "function" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
        const res = await fetch(`${this.state.bridgeUrl}/health`, {
          cache: "no-store",
          signal: ctrl?.signal
        });
        if (timer) clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          this.state.bridgeOnline = true;
          this.state.bridgeInfo = data;
        } else {
          this.state.bridgeOnline = false;
        }
      } catch (_) {
        this.state.bridgeOnline = false;
      }
      this.updateBridgeStatusUI();
    },

    // Offline: pede ao server/paperdash_server.py que ligue a bridge. Online: só reconfere.
    async startBridge() {
      if (this.state.bridgeStarting) return;
      await this.checkBridgeHealth();
      if (this.state.bridgeOnline) return;
      this.state.bridgeStarting = true;
      this.updateBridgeStatusUI();
      let asked = false;
      try {
        const res = await fetch("./api/bridge/latex/start", { method: "POST", headers: { "X-PaperDash": "1" } });
        asked = res.ok && (await res.json()).ok === true;
      } catch (_) { /* servidor comum, sem a rota */ }
      for (let i = 0; asked && i < 30 && !this.state.bridgeOnline; i++) {
        await new Promise(r => setTimeout(r, 500));
        await this.checkBridgeHealth();
      }
      this.state.bridgeStarting = false;
      this.updateBridgeStatusUI();
      if (!this.state.bridgeOnline && typeof showToast === "function") {
        showToast(asked
          ? "A bridge não respondeu. Rode server/start_latex_bridge para ver o erro."
          : "Para ligar por aqui, abra o PaperDash com server/start_paperdash.", "warning");
      }
    },

    updateBridgeStatusUI() {
      const el = document.getElementById("latex-studio-bridge-status");
      if (!el) return;
      el.classList.remove("on", "off", "busy");
      el.title = this.state.bridgeOnline ? "Clique para verificar a conexão" : "Ligar o servidor LaTeX";
      if (this.state.bridgeStarting) {
        el.classList.add("busy");
        el.innerHTML = `<span class="bridge-dot"></span><span>Ligando...</span>`;
      } else if (this.state.bridgeBusy) {
        el.classList.add("busy");
        el.innerHTML = `<span class="bridge-dot"></span><span>Compilando...</span>`;
      } else if (this.state.bridgeOnline) {
        el.classList.add("on");
        el.innerHTML = `<span class="bridge-dot"></span><span>Bridge conectada</span>`;
      } else {
        el.classList.add("off");
        el.innerHTML = `<span class="bridge-dot"></span><span>Ligar servidor</span>`;
      }
      const notice = document.getElementById("latex-studio-bridge-notice");
      if (notice) {
        notice.classList.toggle("open", this.state.engine === "pdf" && !this.state.bridgeOnline && !this.state.lastPdfBase64);
      }
    },

    async compile() {
      const proj = this.getActiveProject();
      if (!proj || this.state.bridgeBusy) return;
      if (this.state.engine === "instant") {
        this.renderInstantPreview(true);
        this.state.logOpen = true;
        this.renderLogDrawer();
        if (typeof showToast === "function") showToast("Preview instantâneo atualizado.", "info");
        return;
      }
      this.state.bridgeBusy = true;
      this.updateBridgeStatusUI();
      try {
        const res = await fetch(`${this.state.bridgeUrl}/compile`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            files: proj.files.map(f => ({ path: f.path, content: f.content, kind: f.kind })),
            entrypoint: proj.entrypoint,
            engine: proj.enginePreference || "pdflatex",
            bibTool: "bibtex",
            synctex: true
          })
        });
        const data = await res.json();
        if (this.getActiveProject() !== proj) return; // o projeto foi trocado enquanto compilava
        this.state.bridgeOnline = true;
        this.state.diagnostics = Array.isArray(data.diagnostics) ? data.diagnostics : [];
        this.state.rawLog = data.rawLog || "";
        this.state.lastJobId = data.jobId || "";
        if (data.ok && data.pdfBase64) {
          this.state.lastPdfBase64 = data.pdfBase64;
          await this.renderPdfPreview();
          if (typeof showToast === "function") showToast(`PDF compilado em ${data.compileMs || 0} ms.`, "success");
        } else {
          this.state.logOpen = true;
          if (typeof showToast === "function") showToast("Falha na compilação. Verifique o log.", "error");
        }
      } catch (_) {
        if (this.getActiveProject() !== proj) return;
        this.state.bridgeOnline = false;
        this.state.rawLog = "Bridge local não conectada em " + this.state.bridgeUrl + ".\nExecute server/start_latex_bridge.sh ou .bat.";
        this.state.diagnostics = [{
          severity: "erro",
          file: proj.entrypoint,
          line: 1,
          message: `Bridge local indisponível em ${this.state.bridgeUrl}.`
        }];
        this.state.logOpen = true;
      } finally {
        this.state.bridgeBusy = false;
        this.updateBridgeStatusUI();
        this.renderLogDrawer();
        this.renderGutter();
      }
    },

    async renderPdfPreview() {
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      if (!host || !this.state.lastPdfBase64) return;
      if (!root.pdfjsLib && typeof loadPdfViewerModule === "function") {
        try { await loadPdfViewerModule(); } catch (_) { /* fallback */ }
      }
      if (!root.pdfjsLib) {
        host.innerHTML = `<div class="latex-studio-pdf-fallback">PDF compilado com sucesso. Use <strong>Exportar → PDF</strong> para baixar.</div>`;
        return;
      }
      try {
        const bytes = dataUrlToBytes(`data:application/pdf;base64,${this.state.lastPdfBase64}`);
        const pdf = await root.pdfjsLib.getDocument({ data: bytes }).promise;
        this.state.pdfNumPages = pdf.numPages;
        this.state.pdfPage = Math.max(1, Math.min(this.state.pdfPage, pdf.numPages));
        const page = await pdf.getPage(this.state.pdfPage);
        // 100% = largura ajustada ao painel (limitada a 1.3x da página); o zoom multiplica essa base.
        const baseWidth = page.getViewport({ scale: 1 }).width;
        const fitWidth = Math.min(baseWidth * 1.3, host.clientWidth || baseWidth * 1.3);
        const cssWidth = fitWidth * (this.state.pdfScale || 1);
        const vp = page.getViewport({ scale: (cssWidth / baseWidth) * (root.devicePixelRatio || 1) });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = "auto";
        canvas.dataset.fitWidth = fitWidth;
        canvas.dataset.baseWidth = baseWidth;
        this._pdfDoc = pdf;
        const token = this._pdfRenderToken = (this._pdfRenderToken || 0) + 1;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        if (token !== this._pdfRenderToken) return; // um zoom mais recente já está renderizando
        host.innerHTML = "";
        host.appendChild(canvas);
        const pgInfo = document.getElementById("latex-studio-pdf-page-info");
        if (pgInfo) pgInfo.textContent = `/ ${this.state.pdfNumPages}`;
        const pgInput = document.getElementById("latex-studio-pdf-page-input");
        if (pgInput) { pgInput.max = this.state.pdfNumPages; pgInput.value = this.state.pdfPage; }
      } catch (err) {
        host.innerHTML = `<div class="latex-studio-pdf-fallback">Erro ao exibir PDF: ${escHtml(err?.message || err)}</div>`;
      }
    },

    // Redimensiona o canvas na hora e re-renderiza (nítido) quando o zoom para.
    // `anchor` ({x, y} do mouse) mantém o ponto sob o cursor parado.
    updatePdfZoomLabel() {
      const btn = document.getElementById("latex-studio-pdf-zoom-btn");
      if (!btn) return;
      const fit = this.state.pdfScale === 1;
      btn.textContent = `${Math.round(this.state.pdfScale * 100)}%`;
      btn.className = "h-7 px-1.5 inline-flex items-center justify-center rounded-lg text-[11px] font-medium tabular-nums transition " +
        (fit ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800");
    },

    goToPdfPage(page) {
      this.state.pdfPage = Math.max(1, Math.min(this.state.pdfNumPages || 1, page || 1));
      const input = document.getElementById("latex-studio-pdf-page-input");
      if (input) input.value = this.state.pdfPage;
      this.renderPdfPreview();
    },

    setPdfZoom(scale, anchor) {
      this.state.pdfScale = Math.max(0.5, Math.min(3, +scale.toFixed(2)));
      this.updatePdfZoomLabel();
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      const scroller = document.getElementById("latex-studio-paper-scroll");
      const canvas = host?.querySelector("canvas");
      if (canvas) {
        const before = canvas.getBoundingClientRect();
        canvas.style.width = `${canvas.dataset.fitWidth * this.state.pdfScale}px`;
        if (anchor && before.width) {
          const after = canvas.getBoundingClientRect();
          const k = after.width / before.width;
          host.scrollLeft += after.left + (anchor.x - before.left) * k - anchor.x;
          if (scroller) scroller.scrollTop += after.top + (anchor.y - before.top) * k - anchor.y;
        }
      }
      clearTimeout(this._pdfZoomTimer);
      this._pdfZoomTimer = setTimeout(() => this.renderPdfPreview(), 150);
    },

    setEngine(engine) {
      if (engine !== "instant" && engine !== "pdf") return;
      this.state.engine = engine;
      this.persistPrefs();
      document.querySelectorAll("[data-lx-engine]").forEach(btn => {
        const act = btn.dataset.lxEngine === engine;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-pressed", String(act));
      });
      const sheet = document.getElementById("latex-studio-sheet");
      const pdfWrap = document.getElementById("latex-studio-pdf-wrap");
      if (sheet) sheet.classList.toggle("hidden", engine !== "instant");
      if (pdfWrap) pdfWrap.classList.toggle("hidden", engine !== "pdf");
      document.getElementById("latex-studio-pdf-toolbar")?.classList.toggle("hidden", engine !== "pdf");
      this.updateBridgeStatusUI();
      if (engine === "pdf") {
        this.checkBridgeHealth();
        if (this.state.lastPdfBase64) this.renderPdfPreview();
      } else {
        this.renderInstantPreview(false);
      }
    },

    /* -------------------- RENDER INSTANTÂNEO (FOLHA A4) -------------------- */
    schedulePreview() {
      clearTimeout(this._previewTimer);
      // No motor PDF a folha está escondida, mas o sumário e as sugestões de \ref e \cite vêm da mesma leitura
      this._previewTimer = setTimeout(() => this.renderInstantPreview(false), 250);
    },

    renderInstantPreview(forceDiag) {
      const proj = this.getActiveProject();
      const sheet = document.getElementById("latex-studio-sheet");
      if (!proj || !sheet) return;
      const parsed = parseLatexProject(proj);
      this.state.lastParse = parsed;
      if (this.state.engine === "instant" || forceDiag) {
        this.state.diagnostics = parsed.diagnostics;
      }
      sheet.innerHTML = parsed.html;
      sheet.classList.toggle("dark", !this.state.paperLightMode);
      sheet.querySelectorAll("[data-lx-ref]").forEach(a => {
        a.addEventListener("click", (ev) => {
          ev.preventDefault();
          const key = a.dataset.lxRef;
          const target = sheet.querySelector(`#lx-lbl-${CSS.escape ? CSS.escape(key) : key}`);
          if (target) target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
        });
      });
      this.renderToc();
      this.renderGutter();
      this.renderLogDrawer();
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
