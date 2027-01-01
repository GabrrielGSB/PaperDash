/* Abertura do app. Depois de todos os outros arquivos de js/base/ no index.html. */

window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  initSidebar();
  initDesktopNavDrag();
  applyHeaderActionsOrder();
  applyHeaderFloatingActions();
  initHeaderActionsDrag();
  initHeaderCollapse();
  applyStopwatchVisibility();
  applyHeaderActionsVisibility();
  window.HeaderTitleSize?.init?.();
  window.HeaderTitleColor?.init?.();
  window.HeaderIconStyle?.init?.();
  window.HeaderTitleShadow?.init?.();
  requestAnimationFrame(() => document.documentElement.classList.remove("pd-booting"));
  bindSectionHighlightEvents();
  renderStopwatchDisplay();
  // Proteção contra limpeza automática, pedida sozinha (quem concede é o navegador)
  navigator.storage?.persisted?.().then((on) => on || navigator.storage.persist?.()).catch(() => {});
  // Limpeza de dados pedida na página Armazenamento: antes de qualquer módulo abrir os dados
  if (localStorage.getItem("paperdash-clear-pending")) await loadStorageModule().then(() => window.PaperStorage.runPendingClear()).catch(console.warn);
  await ModuleState.refresh().catch(console.warn);
  await loadBootModules();
  if (typeof MusicPlayer !== "undefined") MusicPlayer.init();
  bindDeepDiveImageShortcuts();
  restoreActiveTab();
  if (isNavTabHidden(APP.activeTab)) {
    const firstVisible = getOrderedModules().find(m => !isNavTabHidden(m.id));
    if (firstVisible) APP.activeTab = firstVisible.id;
  }
  const savedPdfMode = localStorage.getItem("paperdash-pdf-view-mode");
  if (["scroll", "single", "double"].includes(savedPdfMode)) {
    APP.pdfViewMode = savedPdfMode;
  }
  APP.pdfAnnotsSidebarOpen = localStorage.getItem("paperdash-pdf-annots-sidebar") === "1";
  APP.pdfAnnotsSidebarCollapsed = localStorage.getItem("paperdash-pdf-annots-collapsed") === "1";
  const savedSplitOri = localStorage.getItem("paperdash-pdf-divisao-orientation");
  if (savedSplitOri === "horizontal" || savedSplitOri === "vertical") {
    APP.splitOrientation = savedSplitOri;
  }
  const savedSplitRatio = parseFloat(localStorage.getItem("paperdash-pdf-divisao-ratio"));
  if (Number.isFinite(savedSplitRatio) && savedSplitRatio >= 20 && savedSplitRatio <= 80) {
    APP.splitRatio = savedSplitRatio;
  }
  initWorkspaceSplitResizer();
  try {
    await DB.open();
    await window.HeaderCover?.init?.();
    try {
      const savedPdf = await DB.getActivePdf();
      if (savedPdf && savedPdf.data) {
        APP.currentPdfRecord = savedPdf;
        const pdfKey = getPdfRecordKey(savedPdf);
        if (pdfKey) {
          const annRec = await DB.getPdfAnnotations(pdfKey);
          APP.currentPdfAnnotations = Array.isArray(annRec?.items) ? annRec.items : [];
        }
      }
    } catch (pdfErr) {
      console.warn("Aviso ao restaurar PDF ativo:", pdfErr);
    }
    updatePdfHeaderIndicator();

    const papers = await DB.getAllPapers();
    if (papers.length) {
      const lastId = localStorage.getItem("paperdash-last-paper");
      const initial = papers.find(p => p.paper_id === lastId) || papers[0];
      await loadPaperById(initial.paper_id);
    } else {
      await createBlankProject({ quiet: true });
    }
  } catch (err) {
    console.error("Erro ao iniciar IndexedDB:", err);
    DB.available = false;
    setEmptyWorkspace();
    showToast("Rodando em memória (IndexedDB indisponível neste contexto).", "info");
  }

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    // Primeira visita: os módulos acabaram de ser separados; já marca os que não estão baixados
    navigator.serviceWorker.addEventListener("controllerchange", () => ModuleState.refresh().then(renderNavigation).catch(console.warn));
    navigator.serviceWorker.register("./sw.js").catch((swErr) => {
      console.warn("Aviso ao registrar Service Worker:", swErr);
    });
    fetchChosenLibraries().catch((err) => console.warn("Bibliotecas dos módulos: continua na próxima abertura.", err));
  }
});
