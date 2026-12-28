/* As seis abas de estudo no contrato dos módulos (ver js/modulos/_modelo/LEIA-ME.md). */

/* ------------------------------ contrato dos módulos ------------------------------ */
window.StudyModules = {
  onThemeChange(tab) {
    if (APP.currentPaper && tab === "overview") postRenderOverview();
  },

  renderWorkspace(tab) {
    const main = document.getElementById("main-content");
    if (tab === "overview" && isUntouchedProject(APP.currentPaper)) {
      main.innerHTML = buildEmptyStateHTML();
      return;
    }
    switch (tab) {
      case "overview": main.innerHTML = buildOverviewHTML(); postRenderOverview(); break;
      case "glossary": main.innerHTML = buildGlossaryHTML(); break;
      case "sections": main.innerHTML = buildSectionsHTML(); initTypingRiseMirrors(main); hydrateMarkdownAssets(main); applySectionHighlightsToDOM(main); break;
      case "vault": main.innerHTML = buildVaultHTML(); break;
      case "results": main.innerHTML = buildResultsHTML(); break;
      case "study": main.innerHTML = buildStudyHTML(); break;
    }
    initCustomSelects(main);
  }
};
