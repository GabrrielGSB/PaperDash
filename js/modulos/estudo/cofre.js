/* Cofre Técnico: equações, teoremas, algoritmos e definições, com provas passo a passo. */

function toggleVaultDetails() {
  APP.vaultHideDetails = !APP.vaultHideDetails;
  renderActiveModule();
}

function buildVaultHTML() {
  const items = APP.currentPaper.technical_vault || [];
  const sections = APP.currentPaper.sections || [];
  const kindLabels = { all: "Todos", equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };
  const hidden = APP.vaultHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";

  const filtered = items.filter(it => {
    const mKind = APP.vaultKind === "all" || it.kind === APP.vaultKind;
    const mSec = APP.vaultSection === "all" || it.section_ref === APP.vaultSection;
    return mKind && mSec;
  });

  return `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 min-w-0">
          <select onchange="APP.vaultSection=this.value; renderActiveModule();" class="min-w-0 max-w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none">
            <option value="all" ${APP.vaultSection === "all" ? "selected" : ""}>Todas as Seções</option>
            ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.vaultSection === s.id ? "selected" : ""}>${escapeHtml(s.title)}</option>`).join("")}
          </select>
          <button onclick="toggleVaultDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button type="button" onclick="openVaultEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo item</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0">
          ${Object.entries(kindLabels).map(([k, lbl]) => `
            <button onclick="APP.vaultKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.vaultKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
          `).join("")}
        </div>
      </div>

      <div class="space-y-4">
        ${filtered.length ? filtered.map(it => {
    const mode = APP.vaultModes[it.id] || "both";
    const sec = sections.find(s => s.id === it.section_ref);
    const isHighlighted = APP.highlightVaultId === it.id;

    return `
            <div data-vault-card="${escapeHtml(it.id)}" class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${isHighlighted ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-slate-200 dark:border-slate-800'} shadow-sm space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase shrink-0 ${kindColors[it.kind] || 'bg-slate-100'}">${kindLabels[it.kind] || escapeHtml(it.kind)}</span>
                  <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(it.label)}</h3>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" onclick="openVaultEditModal('${escapeJsArg(it.id)}')"
                    title="Editar item do Cofre Técnico" aria-label="Editar ${escapeHtml(it.label || 'item')}"
                    class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                  ${it.proof ? `
                    <button onclick="openVaultProofModal('${escapeJsArg(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                      <span>Ver Prova${Array.isArray(it.proof?.steps) && it.proof.steps.length ? ` (${it.proof.steps.length})` : ""}</span>
                    </button>
                  ` : `
                    <button onclick="openVaultProofModal('${escapeJsArg(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-400 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                      <span>Adicionar Prova</span>
                    </button>
                  `}
                  ${sec ? `<button onclick="jumpToSection('${escapeJsArg(sec.id)}')" class="text-xs text-brand-600 dark:text-brand-400 hover:underline">${escapeHtml(sec.title)}</button>` : ""}
                </div>
              </div>

              ${it.latex ? `
                <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                  ${renderLatexExpr(it.latex, true)}
                </div>
              ` : ""}

              ${!hidden ? `
                <div class="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl w-fit">
                  ${[["both", "Ambos"], ["intuition", "Intuição"], ["formal", "Formalismo & Premissas"]].map(([m, lbl]) => `
                    <button onclick="APP.vaultModes['${escapeJsArg(it.id)}']='${m}'; renderActiveModule();" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${mode === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">${lbl}</button>
                  `).join("")}
                </div>

                <div class="grid grid-cols-1 ${mode === 'both' ? 'md:grid-cols-2' : ''} gap-3">
                  ${(mode === "both" || mode === "intuition") ? `
                    <div class="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">Intuição</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.intuition)}</p>
                    </div>
                  ` : ""}
                  ${(mode === "both" || mode === "formal") ? `
                    <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Formalismo & Premissas</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.formal_notes)}</p>
                    </div>
                  ` : ""}
                </div>
              ` : ""}

              ${(it.related_glossary_ids || []).length ? `
                <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span class="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Variáveis / Termos:</span>
                  ${it.related_glossary_ids.map(gid => {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeJsArg(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).join("")}
                </div>
              ` : ""}
            </div>
          `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhum item técnico encontrado para este filtro.</div>`}
      </div>
    </div>
  `;
}

function buildProofPromptText(item) {
  const paperTitle = APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id || "artigo atual";
  const paperId = APP.currentPaper?.paper_id || "id-do-documento";
  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindText = kindLabels[item.kind] || "Item";
  const eqInfo = item.latex ? `\n${kindText} em LaTeX: ${item.latex}` : "";
  return `Prove passo a passo de forma completa e bem estruturada o item "${item.label}" (vault_id: "${item.id}") do artigo "${paperTitle}" (paper_id: "${paperId}").${eqInfo}\n\nAo final da explicação, gere o patch especial do PaperDash usando "technical_vault_proof_upsert" para o vault_id "${item.id}" seguindo o paperDashSkill.md.`;
}

function openImportFromProofModal() {
  closeModal("vault-proof-modal");
  openImportModal();
}

async function copyProofPrompt(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;
  const text = buildProofPromptText(item);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.getElementById("proof-prompt-preview");
      if (ta) {
        ta.select();
        document.execCommand("copy");
      }
    }
    showToast("Prompt copiado! Cole no chat da IA para gerar o patch da prova.", "success");
  } catch (err) {
    showToast("Selecione e copie o prompt manualmente na caixa abaixo.", "info");
  }
}

function openVaultProofModal(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;

  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };

  const kindEl = document.getElementById("proof-modal-kind");
  const titleEl = document.getElementById("proof-modal-title");
  const subEl = document.getElementById("proof-modal-subtitle");
  const secBtn = document.getElementById("proof-modal-section-btn");
  const bodyEl = document.getElementById("proof-modal-body");
  const footerLeftEl = document.getElementById("proof-modal-footer-left");

  kindEl.className = `px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${kindColors[item.kind] || "bg-slate-100 text-slate-600"}`;
  kindEl.textContent = kindLabels[item.kind] || item.kind;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === item.section_ref);
  if (sec) {
    secBtn.classList.remove("hidden");
    secBtn.textContent = `${sec.title} →`;
    secBtn.onclick = () => {
      closeModal("vault-proof-modal");
      jumpToSection(sec.id);
    };
  } else {
    secBtn.classList.add("hidden");
    secBtn.onclick = null;
  }

  const proof = item.proof;
  if (!proof) {
    const kindSubject = {
      equation: "Esta equação",
      theorem: "Este teorema",
      algorithm: "Este algoritmo",
      definition: "Esta definição"
    }[item.kind] || "Este item";
    titleEl.textContent = `Adicionar Prova — ${item.label}`;
    subEl.textContent = "Peça a demonstração para a IA e cole o patch de atualização gerado.";
    const promptText = buildProofPromptText(item);

    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}

      <div class="p-4 rounded-2xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/80 dark:border-brand-900/50 space-y-3">
        <div class="space-y-1">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">Como adicionar a prova</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            ${kindSubject} ainda não possui uma demonstração vinculada. Copie o prompt abaixo, envie para a sua IA junto com o artigo e depois importe o JSON de patch retornado.
          </p>
        </div>
        <textarea id="proof-prompt-preview" readonly rows="5"
          class="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 font-mono text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(promptText)}</textarea>
        <div class="flex flex-wrap items-center gap-2">
          <button onclick="copyProofPrompt('${escapeJsArg(item.id)}')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Copiar prompt para IA
          </button>
          <button onclick="openImportFromProofModal()"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            Importar Patch JSON
          </button>
        </div>
      </div>
    `;
    footerLeftEl.innerHTML = "";
    openModal("vault-proof-modal");
    return;
  }

  if (typeof proof === "string") {
    titleEl.textContent = `Prova — ${item.label}`;
    subEl.textContent = "Demonstração vinculada a este item do Cofre Técnico.";
    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}
      <div class="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        ${renderRichText(proof)}
      </div>
    `;
  } else {
    titleEl.textContent = proof.title || `Prova — ${item.label}`;
    subEl.textContent = proof.title ? item.label : "Demonstração estruturada passo a passo";

    const assumptions = Array.isArray(proof.assumptions) ? proof.assumptions.filter(Boolean) : [];
    const steps = Array.isArray(proof.steps) ? proof.steps : [];
    const statementLatex = proof.statement && proof.statement !== item.latex ? proof.statement : "";

    const relatedChips = (item.related_glossary_ids || []).map(gid => {
      const g = (APP.currentPaper?.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeJsArg(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).filter(Boolean).join("");

    bodyEl.innerHTML = `
      ${(item.latex || statementLatex) ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Enunciado / Alvo</div>
          ${item.latex ? `<div class="overflow-x-auto text-center">${renderLatexExpr(item.latex, true)}</div>` : ""}
          ${statementLatex ? `<div class="overflow-x-auto text-center pt-1 border-t border-slate-200/70 dark:border-slate-800">${renderLatexExpr(statementLatex, true)}</div>` : ""}
        </div>
      ` : ""}

      ${proof.strategy ? `
        <div class="p-4 rounded-xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/70 dark:border-brand-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-1">Estratégia da Prova</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.strategy)}</p>
        </div>
      ` : ""}

      ${assumptions.length ? `
        <div class="p-4 rounded-xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-2">Hipóteses & Premissas (${assumptions.length})</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${assumptions.map(a => `<li class="flex items-start gap-2"><span class="text-sky-500 mt-1">•</span><span>${renderRichText(a)}</span></li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${steps.length ? `
        <div class="space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Passos da Demonstração (${steps.length})</div>
          <div class="space-y-3">
            ${steps.map((st, idx) => {
      const num = st.step_number || (idx + 1);
      return `
                <div class="p-4 rounded-xl bg-white dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">${escapeHtml(String(num))}</span>
                      <h4 class="text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(st.title || `Passo ${num}`)}</h4>
                    </div>
                    ${st.justification ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">${escapeHtml(st.justification)}</span>` : ""}
                  </div>
                  ${st.explanation ? `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(st.explanation)}</p>` : ""}
                  ${st.latex ? `
                    <div class="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                      ${renderLatexExpr(st.latex, true)}
                    </div>
                  ` : ""}
                </div>
              `;
    }).join("")}
          </div>
        </div>
      ` : ""}

      ${proof.conclusion ? `
        <div class="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Conclusão</span>
            <span class="text-xs font-bold text-emerald-700 dark:text-emerald-400" title="Q.E.D.">∎ Q.E.D.</span>
          </div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(proof.conclusion)}</p>
        </div>
      ` : ""}

      ${proof.notes ? `
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Observações</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.notes)}</p>
        </div>
      ` : ""}

      ${relatedChips ? `
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Variáveis / Termos:</span>
          ${relatedChips}
        </div>
      ` : ""}
    `;
  }

  footerLeftEl.innerHTML = `
    <button onclick="openImportFromProofModal()"
      class="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
      Atualizar via Patch
    </button>
    <button type="button" onclick="closeModal('vault-proof-modal'); openVaultEditModal('${escapeJsArg(item.id)}', true)"
      class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 transition">
      Editar Prova
    </button>
  `;

  openModal("vault-proof-modal");
}

function renderVaultEditGlossaryList() {
  const wrap = document.getElementById("vault-edit-glossary-wrap");
  const listEl = document.getElementById("vault-edit-glossary-list");
  if (!wrap || !listEl) return;
  const glossary = APP.currentPaper?.glossary || [];
  if (!glossary.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = glossary.map(g => {
    const active = APP.vaultEditSelectedGlossaryIds.has(g.id);
    const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    return `
      <button type="button" onclick="toggleVaultEditGlossary('${escapeJsArg(g.id)}')"
        title="${escapeHtml(g.display || g.term || '')}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${label}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleVaultEditGlossary(gid) {
  if (!gid) return;
  if (APP.vaultEditSelectedGlossaryIds.has(gid)) {
    APP.vaultEditSelectedGlossaryIds.delete(gid);
  } else {
    APP.vaultEditSelectedGlossaryIds.add(gid);
  }
  renderVaultEditGlossaryList();
}

function updateVaultEditLatexPreview() {
  const latex = document.getElementById("vault-edit-latex")?.value || "";
  const preview = document.getElementById("vault-edit-latex-preview");
  if (!preview) return;
  if (!latex.trim()) {
    preview.classList.add("hidden");
    preview.innerHTML = "";
    return;
  }
  preview.classList.remove("hidden");
  preview.innerHTML = renderLatexExpr(latex.trim(), true);
}

function updateVaultEditRichPreview() {
  const preview = document.getElementById("vault-edit-rich-preview");
  if (!preview) return;
  const intuition = document.getElementById("vault-edit-intuition")?.value || "";
  const formal = document.getElementById("vault-edit-formal")?.value || "";
  if (!intuition.trim() && !formal.trim()) {
    preview.innerHTML = `<span class="text-xs text-slate-500 dark:text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  preview.innerHTML = `
    ${intuition.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">Intuição</div><p class="leading-relaxed">${renderRichText(intuition)}</p></div>` : ""}
    ${formal.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5">Formalismo &amp; Premissas</div><p class="leading-relaxed">${renderRichText(formal)}</p></div>` : ""}
  `;
}

function insertLatexInVaultEditor(prefix, suffix, placeholder) {
  const fieldId = APP.vaultEditActiveField || "vault-edit-intuition";
  const el = document.getElementById(fieldId) || document.getElementById("vault-edit-intuition");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateVaultEditRichPreview();
}

function toggleVaultEditProofSection() {
  const checked = !!document.getElementById("vault-edit-has-proof")?.checked;
  const box = document.getElementById("vault-edit-proof-fields");
  if (box) box.classList.toggle("hidden", !checked);
}

function renderVaultEditProofSteps() {
  const container = document.getElementById("vault-edit-proof-steps");
  if (!container) return;
  const steps = APP.vaultEditProofSteps || [];
  if (!steps.length) {
    container.innerHTML = `<div class="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">Nenhum passo adicionado ainda.</div>`;
    return;
  }
  container.innerHTML = steps.map((st, idx) => `
    <div class="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-brand-600 dark:text-brand-400">Passo ${idx + 1}</span>
        <button type="button" onclick="removeVaultEditProofStep(${idx})"
          class="text-[11px] font-semibold text-rose-600 hover:underline">Remover</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input type="text" value="${escapeHtml(st.title || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].title = this.value"
          placeholder="Título do passo"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
        <input type="text" value="${escapeHtml(st.justification || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].justification = this.value"
          placeholder="Justificativa (opcional)"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
      </div>
      <textarea rows="2" oninput="APP.vaultEditProofSteps[${idx}].explanation = this.value"
        placeholder="Explicação do passo (aceita $...$)"
        class="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(st.explanation || '')}</textarea>
      <input type="text" value="${escapeHtml(st.latex || '')}"
        oninput="APP.vaultEditProofSteps[${idx}].latex = this.value"
        placeholder="Equação LaTeX do passo (opcional, sem $)"
        class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
    </div>
  `).join("");
}

function addVaultEditProofStep() {
  if (!Array.isArray(APP.vaultEditProofSteps)) APP.vaultEditProofSteps = [];
  APP.vaultEditProofSteps.push({ title: "", justification: "", explanation: "", latex: "" });
  renderVaultEditProofSteps();
}

function removeVaultEditProofStep(idx) {
  if (!Array.isArray(APP.vaultEditProofSteps)) return;
  APP.vaultEditProofSteps.splice(idx, 1);
  renderVaultEditProofSteps();
}

// Um tipo que veio de fora e não está na lista vira mais uma opção, em vez de ser apagado ao salvar
function setSelectValue(select, value) {
  if (!Array.from(select.querySelectorAll("option")).some(o => o.value === value)) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  }
  select.value = value;
}

function openVaultEditModal(vaultId = null, focusProof = false) {
  const isNew = !vaultId;
  const item = isNew ? null : (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!isNew && !item) return;

  APP.editingVaultId = isNew ? null : item.id;
  APP.vaultEditActiveField = "vault-edit-intuition";
  APP.vaultEditSelectedGlossaryIds = new Set(
    !isNew && Array.isArray(item.related_glossary_ids) ? item.related_glossary_ids : []
  );

  const titleEl = document.getElementById("vault-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Cofre Técnico" : "Editar Item do Cofre Técnico";
  const delBtn = document.getElementById("vault-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.vaultKind && APP.vaultKind !== "all") ? APP.vaultKind : "equation";
  setSelectValue(document.getElementById("vault-edit-kind"), isNew ? defaultKind : (item.kind || "equation"));
  document.getElementById("vault-edit-label").value = isNew ? "" : (item.label || "");
  document.getElementById("vault-edit-latex").value = isNew ? "" : (item.latex || "");
  document.getElementById("vault-edit-intuition").value = isNew ? "" : (item.intuition || "");
  document.getElementById("vault-edit-formal").value = isNew ? "" : (item.formal_notes || "");

  const sectionEl = document.getElementById("vault-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? (APP.vaultSection && APP.vaultSection !== "all" ? APP.vaultSection : "") : (item.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  const hasProof = !isNew && !!item.proof;
  document.getElementById("vault-edit-has-proof").checked = hasProof;
  const p = (!isNew && item.proof && typeof item.proof === "object") ? item.proof : {};
  const legacyText = (!isNew && typeof item.proof === "string") ? item.proof : "";
  document.getElementById("vault-edit-proof-title").value = p.title || "";
  document.getElementById("vault-edit-proof-statement").value = p.statement || "";
  document.getElementById("vault-edit-proof-strategy").value = p.strategy || legacyText;
  document.getElementById("vault-edit-proof-assumptions").value = Array.isArray(p.assumptions) ? p.assumptions.join("\n") : "";
  document.getElementById("vault-edit-proof-conclusion").value = p.conclusion || "";
  document.getElementById("vault-edit-proof-notes").value = p.notes || "";
  APP.vaultEditProofSteps = Array.isArray(p.steps)
    ? p.steps.map(st => ({
      ...st,
      title: st.title || "",
      justification: st.justification || "",
      explanation: st.explanation || "",
      latex: st.latex || ""
    }))
    : [];

  toggleVaultEditProofSection();
  renderVaultEditProofSteps();
  renderVaultEditGlossaryList();
  updateVaultEditLatexPreview();
  updateVaultEditRichPreview();
  openModal("vault-edit-modal");

  requestAnimationFrame(() => {
    const modal = document.getElementById("vault-edit-modal");
    initTypingRiseMirrors(modal);
    if (isNew) {
      document.getElementById("vault-edit-label")?.focus();
    } else if (focusProof) {
      document.getElementById("vault-edit-has-proof")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

async function saveVaultEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingVaultId;
  let item = isNew ? null : (APP.currentPaper.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!isNew && !item) return;

  const kind = document.getElementById("vault-edit-kind").value;
  const label = document.getElementById("vault-edit-label").value.trim();
  const sectionRef = document.getElementById("vault-edit-section").value.trim();
  const latex = document.getElementById("vault-edit-latex").value.trim();
  const intuition = document.getElementById("vault-edit-intuition").value.trim();
  const formal = document.getElementById("vault-edit-formal").value.trim();

  if (!label) {
    showToast("O rótulo / título não pode ficar vazio.", "error");
    document.getElementById("vault-edit-label")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.technical_vault)) APP.currentPaper.technical_vault = [];
    const prefixMap = { equation: "eq_", theorem: "thm_", algorithm: "alg_", definition: "def_" };
    const prefix = prefixMap[kind] || "v_";
    const newId = prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.technical_vault.push(item);
  }

  item.kind = kind;
  item.label = label;
  if (sectionRef) item.section_ref = sectionRef;
  else delete item.section_ref;
  if (latex) item.latex = latex;
  else delete item.latex;
  item.intuition = intuition;
  item.formal_notes = formal;

  const validGlossaryIds = new Set((APP.currentPaper?.glossary || []).map(g => g.id));
  item.related_glossary_ids = Array.from(APP.vaultEditSelectedGlossaryIds).filter(gid => validGlossaryIds.has(gid));

  const hasProof = !!document.getElementById("vault-edit-has-proof")?.checked;
  if (hasProof) {
    const pTitle = document.getElementById("vault-edit-proof-title").value.trim();
    const pStatement = document.getElementById("vault-edit-proof-statement").value.trim();
    const pStrategy = document.getElementById("vault-edit-proof-strategy").value.trim();
    const pAssumptions = document.getElementById("vault-edit-proof-assumptions").value
      .split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const pConclusion = document.getElementById("vault-edit-proof-conclusion").value.trim();
    const pNotes = document.getElementById("vault-edit-proof-notes").value.trim();
    const pSteps = (APP.vaultEditProofSteps || [])
      .map((st) => {
        const out = { ...st };
        delete out.step_number;
        for (const key of ["title", "justification", "explanation", "latex"]) {
          const value = String(st[key] ?? "").trim();
          if (value) out[key] = value;
          else delete out[key];
        }
        return out;
      })
      .filter(st => Object.keys(st).length)
      .map((st, idx) => ({ step_number: idx + 1, ...st }));

    // Parte da prova que já existe: os campos que a janela não mostra continuam
    const proofObj = isPlainObject(item.proof) ? { ...item.proof } : {};
    const fields = { title: pTitle, statement: pStatement, strategy: pStrategy, assumptions: pAssumptions, steps: pSteps, conclusion: pConclusion, notes: pNotes };
    for (const [key, value] of Object.entries(fields)) {
      if (value.length) proofObj[key] = value;
      else delete proofObj[key];
    }

    if (Object.keys(proofObj).length) item.proof = proofObj;
    else delete item.proof;
  } else {
    delete item.proof;
  }

  const saved = await persistPaper(APP.currentPaper);

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  if (saved) showToast(isNew ? "Item adicionado ao Cofre Técnico." : "Item do Cofre Técnico atualizado.", "success");
}

function promptDeleteEditingVaultItem() {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!item) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${item.label || item.id}" do Cofre Técnico?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteVaultItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteVaultItem(item.id);
  }
}

async function executeDeleteVaultItem(vaultId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.technical_vault)) return;
  APP.currentPaper.technical_vault = APP.currentPaper.technical_vault.filter(v => v.id !== vaultId);

  const saved = await persistPaper(APP.currentPaper);

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  if (saved) showToast("Item removido do Cofre Técnico.", "info");
}
