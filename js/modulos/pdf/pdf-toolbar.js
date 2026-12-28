/* A barra do leitor e a tela de quando não há PDF aberto. */
Object.assign(window.PDFViewerParts ||= {}, {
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

    if (!rec) {
      mainBar.innerHTML = `
        <div class="w-full flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">Leitor de PDF</span>
            <span class="text-[11px] text-slate-400 hidden sm:inline">• Limite: 1 arquivo ativo</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button onclick="openPdfSettingsModal()" title="Configurações do leitor de PDF" aria-label="Configurações do leitor de PDF" class="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            </button>
            ${isDedicatedTab && isDesktopWide ? `
              <button onclick="togglePdfMode()" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Split View</button>
            ` : !isDedicatedTab ? `
              <button onclick="switchTab('pdf')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Aba Dedicada</button>
              <button onclick="closePdfSplit()" title="Fechar Split View" aria-label="Fechar Split View" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            ` : ""}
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

    mainBar.innerHTML = `
      <div class="w-full flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 shrink-0">
          <button onclick="PDFViewer.toggleSearchBar()" title="Buscar no PDF" aria-label="Buscar no PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg ${this.searchOpen ? 'bg-brand-600 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'} transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"/></svg>
          </button>
        </div>

        <div class="flex-1 min-w-0 flex items-center justify-center px-1">
          <div class="flex items-center gap-2 min-w-0 max-w-full h-7">
            <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            <span class="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title="${escapeHtml(rec.fileName)} (${this.formatBytes(rec.size)})">${escapeHtml(rec.fileName)}</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button onclick="PDFViewer.stepPage(-1)" title="Página anterior" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&lsaquo;</button>
          <div class="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 h-7">
            <input id="pdf-page-input" type="number" min="1" max="${Math.max(1, this.numPages)}" value="${displayPageVal}" onchange="PDFViewer.goToPage(parseInt(this.value || '1', 10))" class="w-11 h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-center text-xs tabular-nums outline-none focus:ring-2 focus:ring-brand-500" />
            <span class="tabular-nums text-slate-400">${pageSuffix}</span>
          </div>
          <button onclick="PDFViewer.stepPage(1)" title="Próxima página" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&rsaquo;</button>

          <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>

          <button onclick="PDFViewer.changeZoom(-0.15)" title="Diminuir zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">-</button>
          <button id="pdf-zoom-btn" onclick="PDFViewer.fitWidth()" title="Ajustar à largura" class="h-7 px-1.5 inline-flex items-center justify-center rounded-lg text-[11px] font-medium tabular-nums ${APP.pdfFitWidth ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'} transition">${zoomPct}%</button>
          <button onclick="PDFViewer.changeZoom(0.15)" title="Aumentar zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">+</button>

          <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>

          <button onclick="PDFViewer.toggleMarkMode()" title="${APP.pdfMarkMode ? 'Desativar modo de marcação (ou duplo clique no centro)' : 'Ativar modo de marcação (ou duplo clique no centro)'}" aria-label="Modo de marcação" class="relative h-7 w-7 inline-flex items-center justify-center rounded-lg ${APP.pdfMarkMode ? 'bg-amber-500 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'} transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
            ${(APP.currentPdfAnnotations || []).length ? `<span class="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">${APP.currentPdfAnnotations.length}</span>` : ""}
          </button>

          <button onclick="openPdfSettingsModal()" title="Configurações do leitor de PDF" aria-label="Configurações do leitor de PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          </button>

          ${isDesktopWide ? `
            <button onclick="togglePdfMode()" title="${isDedicatedTab ? "Abrir em Split View" : "Abrir em Aba Dedicada"}" aria-label="${isDedicatedTab ? "Abrir em Split View" : "Abrir em Aba Dedicada"}" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 transition">
              ${isDedicatedTab
          ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
          : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/></svg>`}
            </button>
          ` : ""}

          ${isDesktopWide && !isDedicatedTab ? `
            <button onclick="toggleSplitOrientation()" title="${APP.splitOrientation === "vertical" ? "Split View: Lado a lado" : "Split View: Cima e baixo"}" aria-label="Alternar orientação do Split View" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
              ${APP.splitOrientation === "vertical"
          ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
          : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`}
            </button>
          ` : ""}

          <button onclick="triggerPdfUpload()" title="Trocar PDF (substitui o PDF atual mantendo suas notas)" aria-label="Trocar PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
          </button>

          <button onclick="PDFViewer.removeActivePdf()" title="Remover PDF" class="h-7 w-7 inline-flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>

          ${!isDedicatedTab ? `
            <button onclick="closePdfSplit()" title="Fechar Split View" aria-label="Fechar Split View" class="h-7 w-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          ` : ""}
        </div>
      </div>

    `;

    if (this.searchOpen) {
      const hasQuery = !!APP.pdfSearchQuery.trim();
      const totalOcc = this.searchOccurrences.length;
      const occText = totalOcc === 0
        ? "0 ocorrências"
        : `${this.searchMatchIdx + 1} de ${totalOcc} ${totalOcc === 1 ? "ocorrência" : "ocorrências"}`;
      const hlCfg = this.HIGHLIGHT_COLORS[this.searchHighlightColor] || this.HIGHLIGHT_COLORS.yellow;
      const wasClosed = searchWrap.getAttribute("data-open") !== "true";

      const arrowHtml = hasQuery ? `
        <button type="button" onclick="PDFViewer.toggleSearchOptions()" title="${this.searchOptionsOpen ? 'Ocultar opções de busca' : 'Mais opções de busca'}" aria-label="Mais opções de busca"
          class="p-1.5 rounded-lg border ${this.searchOptionsOpen ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'} transition shrink-0">
          <svg class="w-3.5 h-3.5 transition-transform" style="${this.searchOptionsOpen ? 'transform: rotate(180deg);' : ''}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      ` : "";

      const optionsHtml = hasQuery && this.searchOptionsOpen ? `
        <div style="width: 12%; min-width: 260px; max-width: 100%;" class="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-medium tabular-nums text-slate-600 dark:text-slate-300">${occText}</span>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" onclick="PDFViewer.stepSearch(-1)" ${!totalOcc ? 'disabled' : ''} title="Ocorrência anterior" class="px-2 py-0.5 rounded-md text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40">&lsaquo;</button>
              <button type="button" onclick="PDFViewer.stepSearch(1)" ${!totalOcc ? 'disabled' : ''} title="Próxima ocorrência" class="px-2 py-0.5 rounded-md text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40">&rsaquo;</button>
            </div>
          </div>
          <div class="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
            <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
              <button type="button" onclick="PDFViewer.cycleSearchHighlightColor()" title="Trocar cor da marcação (atual: ${hlCfg.label})" aria-label="Trocar cor da marcação"
                class="w-4 h-4 rounded-full shrink-0 border border-black/20 dark:border-white/30 shadow-sm transition hover:scale-110"
                style="background:${hlCfg.swatch};"></button>
              <button type="button" onclick="PDFViewer.autoHighlightCurrentSearchResult()" ${!totalOcc ? 'disabled' : ''} title="Marcar apenas a ocorrência selecionada"
                class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400 dark:hover:border-brand-500 disabled:opacity-40 transition">
                Marcar atual
              </button>
              <button type="button" onclick="PDFViewer.autoHighlightSearchResults()" ${!totalOcc ? 'disabled' : ''} title="Marcar todas as ocorrências encontradas"
                class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400 dark:hover:border-brand-500 disabled:opacity-40 transition">
                Marcar todas
              </button>
            </div>
            <button type="button" onclick="PDFViewer.toggleSearchCaseSensitive()" title="Pesquisar respeitando maiúsculas e minúsculas"
              class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0 ${this.searchCaseSensitive ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
              Aa
            </button>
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
          <div style="padding: 6px 10px 4px 27px;" class="relative w-full flex flex-col items-start gap-1.5">
            <svg class="pdf-search-connector" viewBox="0 0 28 24" aria-hidden="true">
              <path d="M 14 0 L 14 13 Q 14 19.5 20.5 19.5 L 27 19.5" />
            </svg>
            <div style="width: 12%; min-width: 220px; max-width: 100%;" class="pdf-search-bar-reveal flex items-center gap-1.5">
              <div class="pdf-search-input-shell flex-1 min-w-0 flex">
                <div id="pdf-search-mirror" aria-hidden="true" class="pdf-search-mirror px-2.5 py-1 text-xs"></div>
                <input id="pdf-search-input" type="text" value="${escapeHtml(APP.pdfSearchQuery)}" placeholder="Buscar no PDF..."
                  onkeydown="if(event.key==='Enter'){ event.preventDefault(); PDFViewer.runSearch(this.value, event.shiftKey ? -1 : 1); }"
                  oncompositionstart="PDFViewer._searchComposing = true"
                  oncompositionend="PDFViewer._searchComposing = false; PDFViewer.syncSearchInputMirror(true, false)"
                  onscroll="PDFViewer.syncSearchMirrorScroll()"
                  oninput="PDFViewer.onSearchInputChange(this.value)"
                  class="w-full min-w-0 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs outline-none" />
              </div>
              <span id="pdf-search-arrow-slot" class="shrink-0">${arrowHtml}</span>
            </div>
            <div id="pdf-search-options-slot" class="w-full">${optionsHtml}</div>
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
    vp.style.touchAction = "pan-x pan-y";
    vp.innerHTML = `
      <div class="min-h-[55vh] flex items-center justify-center p-2">
        <div id="pdf-dropzone"
          ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40','dark:bg-brand-950/30')"
          ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40','dark:bg-brand-950/30')"
          ondrop="PDFViewer.handleDrop(event)"
          class="max-w-md w-full text-center p-7 rounded-3xl bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 shadow-sm space-y-4 transition">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 11v6m-3-3l3-3 3 3" />
            </svg>
          </div>
          <div class="space-y-1.5">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">Nenhum PDF carregado</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Selecione ou arraste um arquivo <code class="font-mono">.pdf</code>. Apenas <strong>1 PDF</strong> fica salvo por vez no <code class="font-mono">IndexedDB</code>: ao carregar outro, ele substitui o anterior sem alterar seu JSON ou anotações.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button onclick="triggerPdfUpload()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
              Selecionar arquivo PDF
            </button>
            <button onclick="PDFViewer.loadTutorialTestPdf()" class="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
              Carregar PDF de teste
            </button>
          </div>
        </div>
      </div>
    `;
  },

  handleDrop(e) {
    e.preventDefault();
    const dz = document.getElementById("pdf-dropzone");
    if (dz) dz.classList.remove("border-brand-500", "bg-brand-50/40", "dark:bg-brand-950/30");
    const file = e.dataTransfer?.files?.[0];
    if (file) this.readAndLoadFile(file);
  }
});
