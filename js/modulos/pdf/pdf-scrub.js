/* A bolinha de rolagem do modo "Tira longa": no lugar da barra fina, um círculo fácil de pegar com o dedo, com a página atual.
   Arrastar percorre o documento inteiro. Liga e desliga nas configurações do PDF; desligada, volta a barra do navegador. */
Object.assign(window.PDFViewerParts ||= {}, {
  scrubOn: true,
  scrubbing: false, // arrastando depressa: as páginas por onde ela só passa não são desenhadas (ver renderPage)
  scrubDrag: null,
  scrubRest: null,

  initScrub() {
    this.scrubOn = localStorage.getItem("paperdash-pdf-bolinha") !== "0";
    const vp = document.getElementById("pdf-viewport"), rail = document.getElementById("pdf-scrub"), knob = rail?.querySelector("button");
    if (!vp || !knob) return;

    vp.addEventListener("scroll", () => {
      if (!this.scrubFrame) this.scrubFrame = requestAnimationFrame(() => { this.scrubFrame = 0; this.syncScrub(); });
    }, { passive: true });
    // Muda com o tamanho do leitor e com o das páginas (zoom, outro PDF)
    this.scrubSizes = new ResizeObserver(() => this.syncScrub());
    this.scrubSizes.observe(vp);

    knob.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      knob.focus({ preventScroll: true });
      knob.setPointerCapture(e.pointerId);
      this.scrubDrag = { id: e.pointerId, grab: e.clientY - knob.getBoundingClientRect().top };
      rail.classList.add("is-dragging");
    });
    knob.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.scrubDrag?.id) return;
      const box = rail.getBoundingClientRect(), way = box.height - knob.offsetHeight;
      this.scrubTo(vp, (e.clientY - this.scrubDrag.grab - box.top) / Math.max(1, way));
    });
    const drop = (e) => {
      if (e.pointerId !== this.scrubDrag?.id) return;
      this.scrubDrag = null;
      rail.classList.remove("is-dragging");
      this.settleScrub(vp);
    };
    knob.addEventListener("pointerup", drop);
    knob.addEventListener("pointercancel", drop);
    knob.addEventListener("keydown", (e) => {
      const page = { ArrowUp: this.currentPage - 1, ArrowDown: this.currentPage + 1, PageUp: this.currentPage - 10, PageDown: this.currentPage + 10, Home: 1, End: this.numPages }[e.key];
      if (page === undefined) return;
      e.preventDefault();
      this.goToPage(page);
    });
    this.syncScrub();
  },

  scrubTo(vp, fraction) {
    this.scrubbing = true;
    vp.scrollTop = Math.min(1, Math.max(0, fraction)) * (vp.scrollHeight - vp.clientHeight);
    this.syncCurrentPageFromScroll();
    this.syncScrub();
    // Parou um instante, mesmo sem soltar: mostra as páginas dali
    clearTimeout(this.scrubRest);
    this.scrubRest = setTimeout(() => this.settleScrub(vp), 120);
  },

  settleScrub(vp) {
    clearTimeout(this.scrubRest);
    this.scrubbing = false;
    const box = vp.getBoundingClientRect();
    vp.querySelectorAll(".pdf-page-wrap").forEach((wrap) => {
      const r = wrap.getBoundingClientRect();
      if (r.bottom > box.top - 250 && r.top < box.bottom + 250) this.renderPage(parseInt(wrap.dataset.page, 10));
    });
  },

  syncScrub() {
    const vp = document.getElementById("pdf-viewport"), rail = document.getElementById("pdf-scrub"), knob = rail?.querySelector("button");
    if (!vp || !knob) return;
    const room = vp.scrollHeight - vp.clientHeight, way = rail.clientHeight - knob.offsetHeight;
    const wanted = this.scrubOn && !!this.pdfDoc && APP.pdfViewMode === "scroll" && !!vp.querySelector(".pdf-page-wrap");
    const show = wanted && room > 4 && way > 40; // painel baixo demais: não há por onde andar
    vp.classList.toggle("has-scrub", show);
    rail.classList.toggle("is-off", !show);
    if (!show) return;
    knob.style.transform = `translateY(${Math.round((vp.scrollTop / room) * way)}px)`;
    knob.querySelector("b").textContent = this.currentPage;
    knob.querySelector("b").classList.toggle("is-long", this.currentPage > 999);
    knob.querySelector("span").textContent = `Página ${this.currentPage} de ${this.numPages}`;
    knob.setAttribute("aria-valuemax", this.numPages);
    knob.setAttribute("aria-valuenow", this.currentPage);
  },

  toggleScrub() {
    this.scrubOn = !this.scrubOn;
    try { localStorage.setItem("paperdash-pdf-bolinha", this.scrubOn ? "1" : "0"); } catch (e) { }
    this.syncScrub();
    this.renderScrubOption();
  },

  renderScrubOption() {
    const host = document.getElementById("pdf-scrub-option");
    if (!host) return;
    host.innerHTML = `
      <button type="button" role="switch" aria-checked="${this.scrubOn}" onclick="PDFViewer.toggleScrub()" class="opt-toggle">
        <b>Bolinha de rolagem</b>
        <span>Na Tira longa, um círculo com a página atual no lugar da barra fina. Arraste-o para percorrer o PDF.</span>
      </button>
    `;
  }
});
