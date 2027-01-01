/* Trilha de Seções: cartões, abrir e fechar, status e o progresso. As marcações no texto, a edição e os aprofundamentos
   (com imagens) ficam em secoes/. */

function applySectionCardOpenUI(secId, isOpen) {
  const wrap = document.getElementById(`section-collapse-${secId}`);
  const hdr = document.getElementById(`section-header-${secId}`);
  const chev = document.getElementById(`section-chevron-${secId}`);
  const btn = document.getElementById(`section-toggle-btn-${secId}`);
  if (wrap) {
    wrap.setAttribute("data-open", isOpen ? "true" : "false");
    if (isOpen) requestAnimationFrame(() => syncAllTypingRiseMirrors(wrap));
  }
  if (hdr) hdr.classList.toggle("border-b", isOpen);
  if (chev) chev.classList.toggle("rotate-90", isOpen);
  if (btn) btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
}

function updateToggleAllSectionsButton() {
  const btn = document.getElementById("sections-toggle-all-btn");
  if (!btn) return;
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;
  btn.className = `px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
  btn.innerHTML = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg><span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>`;
}

function toggleSectionOpen(secId) {
  const currentlyOpen = APP.openSections[secId] !== false;
  const nextOpen = !currentlyOpen;
  APP.openSections[secId] = nextOpen;
  applySectionCardOpenUI(secId, nextOpen);
  updateToggleAllSectionsButton();
}

function toggleAllSections() {
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const nextOpen = !anyOpen;
  sections.forEach(s => {
    APP.openSections[s.id] = nextOpen;
    applySectionCardOpenUI(s.id, nextOpen);
  });
  updateToggleAllSectionsButton();
}

function buildSectionsHTML() {
  const sections = [...(APP.currentPaper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const statusMap = {
    todo: { label: "A ler", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
    reading: { label: "Lendo", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
    understood: { label: "Entendido", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
    review: { label: "Revisar", cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" }
  };

  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;

  const stMap = APP.currentUserState?.section_status || {};
  const totalSec = sections.length;
  const understoodSec = sections.filter(s => stMap[s.id] === "understood").length;
  const targetPctSec = totalSec ? (understoodSec / totalSec) * 100 : 0;
  const animMatch = APP.progressAnim?.paperId === APP.currentPaper?.paper_id;
  const curLeadPct = animMatch ? APP.progressAnim.leadPct : targetPctSec;
  const curBarPct = animMatch ? APP.progressAnim.currentPct : targetPctSec;

  return `
    <div class="space-y-4">
      ${sections.length ? `
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div id="sections-progress-wrap" data-visible="${APP.headerCollapsed ? 'true' : 'false'}"
            class="sections-progress-wrap flex items-center gap-2 flex-1 max-w-md text-xs">
            <span class="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">Progresso:</span>
            <div class="relative flex-1 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div id="sections-progress-lead" class="absolute inset-y-0 left-0 bg-indigo-300 dark:bg-brand-200/80 rounded-full" style="width: ${curLeadPct.toFixed(2)}%"></div>
              <div id="sections-progress-bar" class="absolute inset-y-0 left-0 bg-brand-600 dark:bg-brand-500 rounded-full" style="width: ${curBarPct.toFixed(2)}%"></div>
            </div>
            <span id="sections-progress-text" class="font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">${Math.round(curBarPct)}% (${understoodSec}/${totalSec})</span>
          </div>
          <button id="sections-toggle-all-btn" onclick="toggleAllSections()" class="ml-auto px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg>
            <span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>
          </button>
        </div>
      ` : ""}
      ${sections.map(sec => {
    const stored = APP.currentUserState?.section_status?.[sec.id];
    const st = Object.hasOwn(statusMap, stored) ? stored : "todo";
    const isOpen = APP.openSections[sec.id] !== false;
    const vaultCount = (APP.currentPaper.technical_vault || []).filter(v => v.section_ref === sec.id).length;
    const qaCount = (APP.currentPaper.qa_log || []).filter(q => q.section_ref === sec.id).length;
    const deepDives = sec.deep_dive || [];

    return `
          <div id="section-card-${escapeHtml(sec.id)}" class="section-card-floating rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/70 overflow-hidden">
            <div id="section-header-${escapeHtml(sec.id)}" class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-b from-white via-slate-50/80 to-slate-100/50 dark:from-slate-800/60 dark:via-slate-800/40 dark:to-slate-900/40 border-slate-200/70 dark:border-slate-800 ${isOpen ? 'border-b' : ''}">
              <button id="section-toggle-btn-${escapeHtml(sec.id)}" onclick="toggleSectionOpen('${escapeJsArg(sec.id)}')" aria-expanded="${isOpen ? 'true' : 'false'}" class="flex items-center gap-2.5 text-left min-w-0 flex-1">
                <svg id="section-chevron-${escapeHtml(sec.id)}" class="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(sec.title)}</h3>
              </button>

              <div class="flex flex-wrap items-center gap-2">
                ${sec.page ? `<button onclick="jumpToPdfPage(${Number(sec.page)})" title="Abrir página ${Number(sec.page)} no leitor de PDF" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/40 dark:hover:text-brand-300 transition">p. ${Number(sec.page)}</button>` : ""}
                ${vaultCount ? `<button onclick="jumpToVaultBySection('${escapeJsArg(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition">${vaultCount} item(ns) técnico(s)</button>` : ""}
                ${qaCount ? `<button onclick="jumpToQaBySection('${escapeJsArg(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition">${qaCount} dúvida(s)</button>` : ""}

                <button onclick="openSectionEditModal('${escapeJsArg(sec.id)}')" title="Editar texto da seção" aria-label="Editar texto da seção"
                  class="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>

                <select onchange="updateSectionStatus('${escapeJsArg(sec.id)}', this.value)" class="px-2.5 py-1 rounded-lg text-xs font-semibold border-0 outline-none cursor-pointer ${statusMap[st].cls}">
                  ${Object.entries(statusMap).map(([k, info]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${info.label}</option>`).join("")}
                </select>
              </div>
            </div>

            <div id="section-collapse-${escapeHtml(sec.id)}" class="section-collapse-wrap" data-open="${isOpen ? 'true' : 'false'}">
              <div class="section-collapse-inner">
                <div class="p-4 sm:p-5 space-y-4">
                  <div data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="summary" class="board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderSectionText(sec.summary)}</div>

                  ${(sec.key_points || []).length ? `
                    <div class="space-y-1.5">
                      <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pontos-Chave</div>
                      <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        ${sec.key_points.map((kp, kpIdx) => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-1">•</span><div data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="kp-${kpIdx}" class="board-md min-w-0 flex-1">${renderSectionText(kp)}</div></li>`).join("")}
                      </ul>
                    </div>
                  ` : ""}

                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Aprofundamentos (${deepDives.length})</span>
                      <button type="button" onclick="openDeepDiveEditModal('${escapeJsArg(sec.id)}', null)"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                        <span>Novo</span>
                      </button>
                    </div>
                    ${(() => {
      if (!deepDives.length) {
        return `<div class="text-xs text-slate-500 dark:text-slate-400 italic">Nenhum aprofundamento ainda. Clique em "+ Novo" ou use um patch no chat para adicionar detalhes desta seção.</div>`;
      }
      const byParent = buildDeepDiveChildrenMap(deepDives);
      const roots = byParent.get("") || [];
      return roots.map((dd, ddIdx) => renderSectionDeepDiveCard(sec, dd, roots, ddIdx, byParent, 0)).join("");
    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
  }).join("")}
    </div>
  `;
}

function understoodPercent() {
  const sections = APP.currentPaper?.sections || [];
  const map = APP.currentUserState?.section_status || {};
  return sections.length ? (sections.filter(sec => map[sec.id] === "understood").length / sections.length) * 100 : 0;
}

async function updateSectionStatus(secId, status) {
  const before = understoodPercent();
  APP.currentUserState.section_status[secId] = status;
  const after = understoodPercent();
  await persistUserState(APP.currentUserState); // se falhar, ela mesma avisa
  renderHeader();
  renderActiveModule();
  if (after !== before) showProgressRing(before, after);
}

// Círculo no canto da tela: surge com o progresso de antes, a borda se preenche (ou se esvazia) até o de agora e ele some
function showProgressRing(from, to) {
  let ring = document.getElementById("progress-ring");
  if (!ring) {
    ring = document.createElement("div");
    ring.id = "progress-ring";
    ring.setAttribute("role", "status");
    ring.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="52"/><circle class="fill" cx="60" cy="60" r="52" pathLength="100"/></svg><span aria-hidden="true">Progresso<b></b></span>`;
    ring.querySelector(".fill").style.strokeDashoffset = 100 - from;
    document.body.appendChild(ring);
    void ring.offsetWidth; // sem isto ele já nasceria no estado final, sem animar
    // O número lê a própria borda a cada quadro: os dois andam sempre juntos
    const fill = ring.querySelector(".fill"), number = ring.querySelector("b");
    const count = () => {
      if (!ring.isConnected) return;
      number.textContent = `${Math.round(100 - parseFloat(getComputedStyle(fill).strokeDashoffset))}%`;
      requestAnimationFrame(count);
    };
    count();
  }
  ring.setAttribute("aria-label", `Progresso de leitura: ${Math.round(to)}%`);
  ring.classList.add("is-on");
  clearTimeout(showProgressRing.fill);
  clearTimeout(showProgressRing.hide);
  clearTimeout(showProgressRing.drop);
  showProgressRing.fill = setTimeout(() => { ring.querySelector(".fill").style.strokeDashoffset = 100 - to; }, 350);
  showProgressRing.hide = setTimeout(() => {
    ring.classList.remove("is-on");
    showProgressRing.drop = setTimeout(() => ring.remove(), 400);
  }, 4500);
}

// Resumo e pontos-chave em Markdown. Sem as quebras de linha entre as tags, que contariam como texto
// e deslocariam os grifos já salvos (eles são guardados por posição).
function renderSectionText(text) {
  return renderDeepDiveContent(text).replace(/>\n+</g, "><").trim();
}

// A espera da prévia em secoes/aprofundamentos-editor.js
let _ddPreviewTimer = null;
