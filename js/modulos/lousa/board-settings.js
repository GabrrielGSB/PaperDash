/* A Lousa nas Configurações do app e nos avisos que ele dá aos módulos (tema, tamanho da tela). */
Object.assign(BoardEditor, {
  onThemeChange() { this.renderNodesAndSvg(); },
  onLayoutResize() { this.applyViewportTransform(); },

  renderSettings(box) {
    this.loadPrefs();
    const snapStep = this.SNAP_STEP, presets = [8, 12, 16, 24, 32, 48];
    box.innerHTML = `
    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16M8 4v16M16 4v16" />
            </svg>
          </div>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Tamanho do Snap (px)</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">Passo da grade ao alinhar na lousa: <strong id="app-board-snap-label" class="text-slate-700 dark:text-slate-200">${snapStep}px</strong></div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <input id="app-board-snap-input" type="number" min="1" max="200" step="1" value="${snapStep}"
            aria-label="Tamanho do snap da lousa em pixels"
            onchange="BoardEditor.setSnapStepFromSettings(this.value)"
            oninput="BoardEditor.setSnapStepFromSettings(this.value, true)"
            class="w-16 px-2 py-1 rounded-lg text-xs font-semibold text-right bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500" />
          <span class="text-xs font-medium text-slate-500 dark:text-slate-400">px</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        ${presets.map(px => `
          <button type="button" onclick="BoardEditor.setSnapStepFromSettings(${px})"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${snapStep === px
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${px}px
          </button>
        `).join("")}
      </div>
    </div>
    <div class="mt-3">${this.measureOptionsHTML("app-board-measure")}</div>
    <div class="mt-3">${this.linkBadgeOptionHTML("app-board-link-badge")}</div>
  `;
  },

  setSnapStepFromSettings(rawValue, isTyping = false) {
    const parsed = Math.round(Number(rawValue));
    if (Number.isFinite(parsed) && parsed >= 1) {
      const clamped = this.setSnapStep(parsed), label = document.getElementById("app-board-snap-label");
      if (label) label.textContent = `${clamped}px`;
    }
    if (!isTyping) renderAppSettingsOptions();
  }
});

// A fonte mudou ou terminou de carregar: a pintura de longe é um canvas e precisa ser refeita
window.addEventListener?.("paperdash:fontes", () => {
  if (APP.activeTab !== "lousa" || !BoardEditor.board) return;
  BoardEditor.farChanged();
  BoardEditor.renderNodesAndSvg();
});
