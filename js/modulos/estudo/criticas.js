/* Críticas: comparações, reprodutibilidade e avaliação do documento. */

function buildResultsHTML() {
  const res = APP.currentPaper.results || {};
  const repro = APP.currentPaper.meta?.reproducibility || {};

  return `
    <div class="space-y-5">
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-2">Contexto & Comparação</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(res.setup)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Reprodutibilidade</div>
          <div class="flex flex-wrap gap-2">
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_code ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_code ? "✓ Código Disponível" : "✕ Sem Código"}
            </span>
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_dataset ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_dataset ? "✓ Dataset Disponível" : "✕ Sem Dataset"}
            </span>
          </div>
          ${repro.notes ? `<p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${renderRichText(repro.notes)}</p>` : ""}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-2">Avaliação Crítica</div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(res.critical_takeaway)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">Limitações Mapeadas</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${(APP.currentPaper.overview?.limitations || []).map(l => `<li class="flex items-start gap-2"><span class="text-rose-500 mt-1">•</span><span>${renderRichText(l)}</span></li>`).join("")}
          </ul>
        </div>
      </div>
    </div>
  `;
}
