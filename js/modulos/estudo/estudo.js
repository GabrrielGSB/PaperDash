/* As seis abas de estudo no contrato dos módulos (ver js/modulos/_modelo/LEIA-ME.md). */

/* ------------------------------ contrato dos módulos ------------------------------ */
// Filtros, buscas e edição de mapa são de um documento: ao abrir outro, voltam ao começo
function resetStudyFilters() {
  const id = APP.currentPaper?.paper_id;
  if (!id || id === APP.studyPaperId) return;
  if (APP.studyPaperId) {
    Object.assign(APP, { vaultSection: "all", vaultKind: "all", qaSection: "all", qaSearch: "", glossarySearch: "", glossaryKind: "all", glossaryGroup: "all", highlightVaultId: null, editingMermaidKind: null });
  }
  APP.studyPaperId = id;
}

window.StudyModules = {
  // Seção "Estudo" das Configurações gerais
  renderSettings(box) {
    window.PDFonts?.row?.("estudo", box);
  },

  onThemeChange(tab) {
    if (APP.currentPaper && tab === "visao-geral") postRenderOverview();
  },

  renderWorkspace(tab) {
    resetStudyFilters();
    const main = document.getElementById("main-content");
    if (tab === "visao-geral" && isUntouchedProject(APP.currentPaper)) {
      main.innerHTML = buildEmptyStateHTML();
      return;
    }
    switch (tab) {
      case "visao-geral": main.innerHTML = buildOverviewHTML(); postRenderOverview(); break;
      case "glossario": main.innerHTML = buildGlossaryHTML(); break;
      case "secoes": main.innerHTML = buildSectionsHTML(); initTypingRiseMirrors(main); hydrateMarkdownAssets(main); applySectionHighlightsToDOM(main); break;
      case "cofre": main.innerHTML = buildVaultHTML(); break;
      case "criticas": main.innerHTML = buildResultsHTML(); break;
      case "estudo-ativo": main.innerHTML = buildStudyHTML(); break;
    }
    initCustomSelects(main);
  }
};
