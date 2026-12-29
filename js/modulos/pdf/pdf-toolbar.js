/* A barra do leitor e a tela de quando não há PDF aberto. O visual fica em css/modulos/pdf.css: .pdf-btn é o botão
   afundado, .pdf-well o rebaixo que junta botões de um mesmo assunto, e .is-on o que está ligado. */
const PDF_ICONS = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  search: '<path d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mark: '<path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/>',
  sideBySide: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  stacked: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>',
  expand: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/>',
  close: '<path d="M6 18L18 6M6 6l12 12"/>'
};
const pdfIcon = (name) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${PDF_ICONS[name]}</svg>`;
// opts: on (ligado; sem ele o botão não é de ligar), cls, extra (HTML depois do ícone)
function pdfButton(icon, title, action, { on, cls = "", extra = "", label = title } = {}) {
  return `<button type="button" onclick="${action}" title="${title}" aria-label="${label}"${on === undefined ? "" : ` aria-pressed="${!!on}"`} class="pdf-btn ${on ? "is-on" : ""} ${cls}">${pdfIcon(icon)}${extra}</button>`;
}
// A caixa da página tem a largura dos dígitos que mostra (a conta está no CSS)
const fitPageInput = (input) => input.style.setProperty("--digits", Math.max(1, input.value.length));

Object.assign(window.PDFViewerParts ||= {}, {
  // Um clique liga e desliga a marcação; dois, rápidos, mostram ou ocultam o painel de marcações. O primeiro espera um
  // instante pelo segundo, para dois cliques não ligarem e desligarem a marcação no caminho
  onMarkButton(event) {
    if (!event.detail) return this.toggleMarkMode(); // pelo teclado
    if (this.markClick) {
      clearTimeout(this.markClick);
      this.markClick = null;
      const open = !APP.pdfAnnotsSidebarOpen;
      if (open && APP.pdfAnnotsSidebarCollapsed) this.toggleAnnotationsSidebarCollapsed(false);
      return this.toggleAnnotationsSidebar(open);
    }
    this.markClick = setTimeout(() => {
      this.markClick = null;
      this.toggleMarkMode();
    }, 260);
  },

  // Só o número de marcações, no botão delas
  syncMarkCount() {
    const button = document.querySelector("#pdf-toolbar .pdf-btn.is-mark");
    if (!button) return;
    const marks = this.getMarks().length, old = button.querySelector(".pdf-btn-count");
    if (!marks) return void old?.remove();
    if (old) old.textContent = marks;
    else button.insertAdjacentHTML("beforeend", `<span class="pdf-btn-count">${marks}</span>`);
  },

  renderToolbar() {
    const tb = document.getElementById("pdf-toolbar");
    if (!tb) return;

    let mainBar = tb.querySelector("#pdf-toolbar-main");
    let searchWrap = tb.querySelector("#pdf-search-wrap");
    let searchInner = tb.querySelector("#pdf-search-inner");
    if (!mainBar || !searchWrap || !searchInner) {
      tb.innerHTML = `
        <div id="pdf-toolbar-main" class="w-full"></div>
        <div id="pdf-search-wrap" class="section-collapse-wrap w-full" data-open="false">
          <div id="pdf-search-inner" class="section-collapse-inner"></div>
        </div>
      `;
      mainBar = tb.querySelector("#pdf-toolbar-main");
      searchWrap = tb.querySelector("#pdf-search-wrap");
      searchInner = tb.querySelector("#pdf-search-inner");
    }

    const isDedicatedTab = APP.activeTab === "pdf";
    const isDesktopWide = window.innerWidth >= 1024;
    const rec = APP.currentPdfRecord;

    const filesButton = pdfButton("folder", "Gerenciador de arquivos", "PdfFiles.toggle()", { on: PdfFiles.open }).replace("<button ", '<button id="pdf-files-btn" ');

    if (!rec) {
      mainBar.innerHTML = `
        <div class="pdf-bar">
          ${filesButton}
          <div class="pdf-name"><b>Leitor de PDF</b></div>
          <div class="pdf-bar-tools">
            <div class="pdf-bar-group">
              ${!isDedicatedTab ? pdfButton("expand", "Abrir em Aba Dedicada", "switchTab('pdf')") + pdfButton("close", "Fechar Split View", "closePdfSplit()", { cls: "is-danger" }) : ""}
            </div>
          </div>
        </div>
      `;
      searchWrap.setAttribute("data-open", "false");
      this.renderAnnotationsSidebar();
      return;
    }

    const zoomPct = Math.round(APP.pdfZoom * 100);
    const visiblePages = this.getVisiblePagesForMode();
    const displayPageVal = APP.pdfViewMode === "double" && visiblePages.length ? visiblePages[0] : this.currentPage;
    const pageSuffix = APP.pdfViewMode === "double" && visiblePages.length === 2
      ? `–${visiblePages[1]} / ${this.numPages || "?"}`
      : `/ ${this.numPages || "?"}`;

    const marks = this.getMarks().length;
    const vertical = APP.splitOrientation === "vertical";
    mainBar.innerHTML = `
      <div class="pdf-bar">
        ${filesButton}
        ${pdfButton("search", "Buscar no PDF", "PDFViewer.toggleSearchBar()", { on: this.searchOpen })}
        <div class="pdf-name" title="${escapeHtml(rec.fileName)} (${this.formatBytes(rec.size)})">
          <input id="pdf-title-input" type="text" value="${escapeHtml(this.stripPdfExt(rec.fileName))}" placeholder="Nome do arquivo..." aria-label="Nome do arquivo" spellcheck="false" autocomplete="off"
            onchange="PDFViewer.renameActivePdf(this.value)"
            onkeydown="if (event.key === 'Enter') this.blur(); else if (event.key === 'Escape') { event.stopPropagation(); this.value = this.defaultValue; this.blur(); }" />
          <span class="pdf-ext" title="Arquivo PDF">.pdf</span>
        </div>
        <div class="pdf-bar-tools">
          <div class="pdf-well">
            ${pdfButton("prev", "Página anterior", "PDFViewer.stepPage(-1)")}
            <input id="pdf-page-input" type="number" min="1" max="${Math.max(1, this.numPages)}" value="${displayPageVal}" style="--digits:${String(displayPageVal).length}" aria-label="Página" oninput="fitPageInput(this)" onchange="PDFViewer.goToPage(parseInt(this.value || '1', 10))" />
            <span class="pdf-well-text">${pageSuffix}</span>
            ${pdfButton("next", "Próxima página", "PDFViewer.stepPage(1)")}
          </div>
          <div class="pdf-well">
            ${pdfButton("minus", "Diminuir zoom", "PDFViewer.changeZoom(-0.15)")}
            <button type="button" id="pdf-zoom-btn" onclick="PDFViewer.fitWidth()" title="Ajustar à largura" class="pdf-btn is-text ${APP.pdfFitWidth ? "is-on" : ""}">${zoomPct}%</button>
            ${pdfButton("plus", "Aumentar zoom", "PDFViewer.changeZoom(0.15)")}
          </div>
          <div class="pdf-bar-group">
            ${pdfButton("mark", `${APP.pdfMarkMode ? "Desativar" : "Ativar"} modo de marcação (ou duplo clique no centro) · dois cliques aqui: painel de marcações`, "PDFViewer.onMarkButton(event)",
              { on: APP.pdfMarkMode, cls: "is-mark", label: "Modo de marcação", extra: marks ? `<span class="pdf-btn-count">${marks}</span>` : "" })}
            ${isDesktopWide && !isDedicatedTab ? pdfButton("expand", "Abrir em Aba Dedicada", "togglePdfMode()") : ""}
            ${isDesktopWide && !isDedicatedTab ? pdfButton(vertical ? "sideBySide" : "stacked", vertical ? "Split View: Lado a lado" : "Split View: Cima e baixo", "toggleSplitOrientation()", { label: "Alternar orientação do Split View" }) : ""}
            ${!isDedicatedTab ? pdfButton("close", "Fechar Split View", "closePdfSplit()", { cls: "is-danger" }) : ""}
          </div>
        </div>
      </div>
    `;

    if (this.searchOpen) {
      const hasQuery = !!APP.pdfSearchQuery.trim();
      const totalOcc = this.searchOccurrences.length;
      const occText = totalOcc === 0
        ? "0 ocorrências"
        : `${this.searchMatchIdx + 1} de ${totalOcc} ${totalOcc === 1 ? "ocorrência" : "ocorrências"}`;
      const hlCfg = this.colorCfg(this.searchHighlightColor);
      const wasClosed = searchWrap.getAttribute("data-open") !== "true";

      const arrowHtml = hasQuery
        ? pdfButton("next", this.searchOptionsOpen ? "Ocultar opções de busca" : "Mais opções de busca", "PDFViewer.toggleSearchOptions()", { on: this.searchOptionsOpen, cls: "is-turn", label: "Mais opções de busca" })
        : "";

      const off = totalOcc ? "" : "disabled";
      const optionsHtml = hasQuery && this.searchOptionsOpen ? `
        <div class="pdf-search-options">
          <div>
            <span class="pdf-search-total">${occText}</span>
            <button type="button" onclick="PDFViewer.stepSearch(-1)" ${off} title="Ocorrência anterior" aria-label="Ocorrência anterior" class="pdf-btn is-small">${pdfIcon("prev")}</button>
            <button type="button" onclick="PDFViewer.stepSearch(1)" ${off} title="Próxima ocorrência" aria-label="Próxima ocorrência" class="pdf-btn is-small">${pdfIcon("next")}</button>
          </div>
          <div>
            <button type="button" onclick="PDFViewer.cycleSearchHighlightColor()" title="Trocar cor da marcação (atual: ${hlCfg.label})" aria-label="Trocar cor da marcação" class="pdf-swatch" style="--c:${hlCfg.swatch}"></button>
            <button type="button" onclick="PDFViewer.autoHighlightCurrentSearchResult()" ${off} title="Marcar apenas a ocorrência selecionada" class="pdf-btn is-small is-text">Marcar atual</button>
            <button type="button" onclick="PDFViewer.autoHighlightSearchResults()" ${off} title="Marcar todas as ocorrências encontradas" class="pdf-btn is-small is-text">Marcar todas</button>
            <button type="button" onclick="PDFViewer.toggleSearchCaseSensitive()" title="Pesquisar respeitando maiúsculas e minúsculas" aria-pressed="${!!this.searchCaseSensitive}" class="pdf-btn is-small is-text ${this.searchCaseSensitive ? "is-on" : ""}">Aa</button>
          </div>
        </div>
      ` : "";

      const existingInput = searchInner.querySelector("#pdf-search-input");
      const existingArrowSlot = searchInner.querySelector("#pdf-search-arrow-slot");
      const existingOptionsSlot = searchInner.querySelector("#pdf-search-options-slot");

      if (!wasClosed && existingInput && existingArrowSlot && existingOptionsSlot) {
        if (existingInput.value !== APP.pdfSearchQuery) {
          existingInput.value = APP.pdfSearchQuery;
          this.syncSearchInputMirror(false, true);
        }
        existingArrowSlot.innerHTML = arrowHtml;
        existingOptionsSlot.innerHTML = optionsHtml;
      } else {
        searchInner.innerHTML = `
          <div class="pdf-search-row">
            <svg class="pdf-search-connector" viewBox="0 0 28 24" aria-hidden="true">
              <path d="M 14 0 L 14 13 Q 14 19.5 20.5 19.5 L 27 19.5" />
            </svg>
            <div class="pdf-search-bar-reveal">
              <div class="pdf-search-input-shell flex-1 min-w-0 flex">
                <div id="pdf-search-mirror" aria-hidden="true" class="pdf-search-mirror px-2.5 text-xs"></div>
                <input id="pdf-search-input" type="text" value="${escapeHtml(APP.pdfSearchQuery)}" placeholder="Buscar no PDF..."
                  onkeydown="if(event.key==='Enter'){ event.preventDefault(); PDFViewer.runSearch(this.value, event.shiftKey ? -1 : 1); }"
                  oncompositionstart="PDFViewer._searchComposing = true"
                  oncompositionend="PDFViewer._searchComposing = false; PDFViewer.syncSearchInputMirror(true, false)"
                  onscroll="PDFViewer.syncSearchMirrorScroll()"
                  oninput="PDFViewer.onSearchInputChange(this.value)"
                  class="w-full min-w-0 px-2.5 text-xs outline-none" />
              </div>
              <span id="pdf-search-arrow-slot" class="shrink-0">${arrowHtml}</span>
            </div>
            <div id="pdf-search-options-slot">${optionsHtml}</div>
          </div>
        `;
        this._searchMirrorPrevVal = "";
        this.syncSearchInputMirror(false, true);
      }

      if (wasClosed) {
        searchWrap.setAttribute("data-open", "false");
        void searchWrap.offsetWidth;
        requestAnimationFrame(() => searchWrap.setAttribute("data-open", "true"));
      } else {
        searchWrap.setAttribute("data-open", "true");
      }
    } else {
      searchWrap.setAttribute("data-open", "false");
    }
    this.renderAnnotationsSidebar();
  },

  renderEmptyUpload() {
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    queueMicrotask(() => this.syncScrub());
    vp.style.touchAction = "pan-x pan-y";
    vp.innerHTML = `
      <div class="pdf-empty-wrap">
        <div id="pdf-dropzone" class="pdf-empty"
          ondragover="event.preventDefault(); this.classList.add('is-over')"
          ondragleave="this.classList.remove('is-over')"
          ondrop="PDFViewer.handleDrop(event)">
          <span class="pdf-empty-icon">
            <svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" fill="currentColor" fill-opacity="0.16" />
              <path d="M12 17v-6m-3 3l3-3 3 3" />
            </svg>
          </span>
          <h3>Nenhum PDF carregado</h3>
          <p>Selecione um arquivo <b>.pdf</b> ou solte-o aqui. Ele fica guardado neste navegador, e você pode ter <b>vários</b>, em pastas, no gerenciador de arquivos.</p>
          <div class="pdf-empty-actions">
            <button type="button" onclick="triggerPdfUpload()" class="pdf-btn is-text is-on">Selecionar arquivo PDF</button>
            <button type="button" onclick="PDFViewer.loadTutorialTestPdf()" class="pdf-btn is-text">Carregar PDF de teste</button>
          </div>
        </div>
      </div>
    `;
  },

  handleDrop(e) {
    e.preventDefault();
    const dz = document.getElementById("pdf-dropzone");
    if (dz) dz.classList.remove("is-over");
    const file = e.dataTransfer?.files?.[0];
    if (file) this.readAndLoadFile(file);
  }
});
