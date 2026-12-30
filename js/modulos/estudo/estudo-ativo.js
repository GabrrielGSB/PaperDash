/* Estudo Ativo: flashcards e log de dúvidas (Q&A). */

function buildStudyHTML() {
  const allCards = APP.currentPaper.flashcards || [];
  const fcCount = allCards.filter(c => !isFlashcardArchived(c.id)).length;
  const qaCount = (APP.currentPaper.qa_log || []).length;

  return `
    <div class="space-y-5">
      <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button onclick="APP.activeStudySubtab='flashcards'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'flashcards' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Flashcards (${fcCount})
        </button>
        <button onclick="APP.activeStudySubtab='qa'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'qa' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Log de Dúvidas Q&A (${qaCount})
        </button>
      </div>

      ${APP.activeStudySubtab === "flashcards" ? buildFlashcardsSubtab() : buildQaSubtab()}
    </div>
  `;
}

function isFlashcardArchived(id) {
  return !!(APP.currentUserState?.archived_flashcards?.[id]);
}

function getArchivedFlashcardsCount() {
  const cards = APP.currentPaper?.flashcards || [];
  return cards.reduce((acc, c) => acc + (isFlashcardArchived(c.id) ? 1 : 0), 0);
}

async function toggleFlashcardArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_flashcards) APP.currentUserState.archived_flashcards = {};

  const wasArchived = !!APP.currentUserState.archived_flashcards[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_flashcards[id];
  } else {
    APP.currentUserState.archived_flashcards[id] = true;
    delete APP.fcRevealed[id];
  }

  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Flashcard restaurado." : "Flashcard arquivado.", "info");
}

function toggleFlashcardsArchivedView() {
  APP.fcShowArchived = !APP.fcShowArchived;
  renderActiveModule();
}

function buildFlashcardsSubtab() {
  const allCards = APP.currentPaper.flashcards || [];
  const prog = APP.currentUserState?.flashcard_progress || {};
  const showArchived = !!APP.fcShowArchived;
  const archivedCount = getArchivedFlashcardsCount();
  const activeCards = allCards.filter(c => !isFlashcardArchived(c.id));
  const mastered = activeCards.filter(c => prog[c.id]?.rating === "dominei").length;
  const pct = activeCards.length ? Math.round((mastered / activeCards.length) * 100) : 0;

  const filtered = allCards.filter(c => {
    const archived = isFlashcardArchived(c.id);
    if (showArchived ? !archived : archived) return false;
    const mLvl = APP.fcLevel === "all" || c.level === APP.fcLevel;
    const r = prog[c.id]?.rating || "novo";
    const mSt = APP.fcStatus === "all" || r === APP.fcStatus;
    return mLvl && mSt;
  });

  const levelColors = {
    conceito: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    aplicacao: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    critica: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
  };

  return `
    <div class="space-y-4">
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="flex-1 space-y-1.5">
          <div class="flex justify-between text-xs">
            <span class="font-semibold text-slate-700 dark:text-slate-200">Domínio dos Flashcards</span>
            <span class="font-bold text-emerald-600 dark:text-emerald-400">${pct}% (${mastered}/${activeCards.length})</span>
          </div>
          <div class="h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${pct}%"></div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select onchange="APP.fcLevel=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcLevel === 'all' ? 'selected' : ''}>Nível: Todos</option>
            <option value="conceito" ${APP.fcLevel === 'conceito' ? 'selected' : ''}>Conceito</option>
            <option value="aplicacao" ${APP.fcLevel === 'aplicacao' ? 'selected' : ''}>Aplicação</option>
            <option value="critica" ${APP.fcLevel === 'critica' ? 'selected' : ''}>Crítica</option>
          </select>
          <select onchange="APP.fcStatus=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcStatus === 'all' ? 'selected' : ''}>Status: Todos</option>
            <option value="novo" ${APP.fcStatus === 'novo' ? 'selected' : ''}>Não revisado</option>
            <option value="errei" ${APP.fcStatus === 'errei' ? 'selected' : ''}>Errei</option>
            <option value="quase" ${APP.fcStatus === 'quase' ? 'selected' : ''}>Quase</option>
            <option value="dominei" ${APP.fcStatus === 'dominei' ? 'selected' : ''}>Dominei</option>
          </select>
          <button type="button" onclick="openFlashcardEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo flashcard</span>
          </button>
          <button id="flashcards-archived-toggle" type="button" onclick="toggleFlashcardsArchivedView()"
            title="${showArchived ? 'Voltar aos flashcards ativos' : `Ver flashcards arquivados${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar aos flashcards ativos' : 'Ver flashcards arquivados'}"
            class="p-2 rounded-xl border flex items-center gap-1.5 justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
            ${archivedCount ? `<span class="text-[11px] font-semibold tabular-nums">${archivedCount}</span>` : ""}
          </button>
        </div>
      </div>

      ${showArchived ? `
        <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo flashcards arquivados (${archivedCount}). Você pode <strong>Restaurar</strong> ou <strong>Excluir</strong> permanentemente.</span>
          <button type="button" onclick="toggleFlashcardsArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline shrink-0">Voltar</button>
        </div>
      ` : ""}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${filtered.length ? filtered.map(c => {
        const revealed = !!APP.fcRevealed[c.id];
        const p = prog[c.id];
        const archived = isFlashcardArchived(c.id);
        return `
            <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-4">
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${levelColors[c.level] || 'bg-slate-100'}">${escapeHtml(c.level || "geral")}</span>
                  <div class="flex items-center gap-1.5">
                    <span class="text-[11px] text-slate-500 dark:text-slate-400 mr-0.5">
                      ${p ? `Revisões: ${p.reviews} • Último: <strong class="capitalize">${escapeHtml(p.rating)}</strong>` : "Novo"}
                    </span>
                    <button type="button" onclick="openFlashcardEditModal('${escapeHtml(c.id)}')"
                      title="Editar flashcard" aria-label="Editar flashcard"
                      class="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      title="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      aria-label="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      class="p-1 rounded-lg transition ${archived ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                      </svg>
                    </button>
                  </div>
                </div>
                <p class="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(c.question)}</p>

                ${(revealed || archived) ? `
                  <div class="p-3.5 rounded-xl bg-brand-50/70 dark:bg-slate-950 border border-brand-200/70 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    ${renderRichText(c.answer)}
                  </div>
                ` : ""}
              </div>

              <div class="pt-3 border-t border-slate-100 dark:border-slate-800">
                ${archived ? `
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      Restaurar
                    </button>
                    <button type="button" onclick="promptDeleteFlashcardPermanent('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">
                      Excluir
                    </button>
                  </div>
                ` : (!revealed ? `
                  <button onclick="APP.fcRevealed['${escapeHtml(c.id)}']=true; renderActiveModule();" class="w-full py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition">
                    Revelar Resposta
                  </button>
                ` : `
                  <div class="grid grid-cols-3 gap-2">
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'errei')" class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">Errei</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'quase')" class="py-2 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition">Quase</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'dominei')" class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">Dominei</button>
                  </div>
                `)}
              </div>
            </div>
          `;
      }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${showArchived ? "Nenhum flashcard arquivado." : "Nenhum flashcard para este filtro."}</div>`}
      </div>
    </div>
  `;
}

async function rateFlashcard(fcId, rating) {
  const prev = APP.currentUserState.flashcard_progress[fcId] || { reviews: 0 };
  APP.currentUserState.flashcard_progress[fcId] = {
    rating,
    reviews: (prev.reviews || 0) + 1,
    last_reviewed: new Date().toISOString().slice(0, 10)
  };
  APP.fcRevealed[fcId] = false;
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function openFlashcardEditModal(fcId = null) {
  const isNew = !fcId;
  const card = isNew ? null : (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!isNew && !card) return;

  APP.editingFlashcardId = isNew ? null : card.id;
  APP.flashcardEditActiveField = "flashcard-edit-question";

  const titleEl = document.getElementById("flashcard-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Flashcard" : "Editar Flashcard";
  const archBtn = document.getElementById("flashcard-edit-archive-btn");
  if (archBtn) {
    archBtn.classList.toggle("hidden", isNew);
    if (!isNew) {
      archBtn.textContent = isFlashcardArchived(card.id) ? "Desarquivar flashcard" : "Arquivar flashcard";
    }
  }

  const defaultLevel = (isNew && APP.fcLevel && APP.fcLevel !== "all") ? APP.fcLevel : "conceito";
  document.getElementById("flashcard-edit-level").value = isNew ? defaultLevel : (card.level || "conceito");
  document.getElementById("flashcard-edit-question").value = isNew ? "" : (card.question || "");
  document.getElementById("flashcard-edit-answer").value = isNew ? "" : (card.answer || "");

  const sectionEl = document.getElementById("flashcard-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? "" : (card.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  updateFlashcardEditPreview();
  openModal("flashcard-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("flashcard-edit-modal"));
    if (isNew) document.getElementById("flashcard-edit-question")?.focus();
  });
}

function insertLatexInFlashcardEditor(prefix, suffix, placeholder) {
  const fieldId = APP.flashcardEditActiveField || "flashcard-edit-question";
  const el = document.getElementById(fieldId) || document.getElementById("flashcard-edit-question");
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
  updateFlashcardEditPreview();
}

function updateFlashcardEditPreview() {
  const previewEl = document.getElementById("flashcard-edit-preview");
  if (!previewEl) return;
  const question = document.getElementById("flashcard-edit-question")?.value || "";
  const answer = document.getElementById("flashcard-edit-answer")?.value || "";
  if (!question.trim() && !answer.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-500 dark:text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = `
    ${question.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-0.5">Pergunta</div><p class="font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(question)}</p></div>` : ""}
    ${answer.trim() ? `<div class="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/70 dark:border-brand-900/50 text-slate-800 dark:text-slate-200 leading-relaxed"><div class="text-[10px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-0.5">Resposta</div>${renderRichText(answer)}</div>` : ""}
  `;
}

async function saveFlashcardEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingFlashcardId;
  let card = isNew ? null : (APP.currentPaper.flashcards || []).find(c => c.id === APP.editingFlashcardId);
  if (!isNew && !card) return;

  const level = document.getElementById("flashcard-edit-level").value;
  const sectionRef = document.getElementById("flashcard-edit-section").value.trim();
  const question = document.getElementById("flashcard-edit-question").value.trim();
  const answer = document.getElementById("flashcard-edit-answer").value.trim();

  if (!question) {
    showToast("A pergunta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-question")?.focus();
    return;
  }
  if (!answer) {
    showToast("A resposta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-answer")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.flashcards)) APP.currentPaper.flashcards = [];
    const newId = "fc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    card = { id: newId };
    APP.currentPaper.flashcards.push(card);
  }

  card.level = level;
  if (sectionRef) card.section_ref = sectionRef;
  else delete card.section_ref;
  card.question = question;
  card.answer = answer;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar flashcard no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast(isNew ? "Flashcard adicionado." : "Flashcard atualizado.", "success");
}

async function archiveEditingFlashcard() {
  const fcId = APP.editingFlashcardId;
  if (!fcId) return;
  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  await toggleFlashcardArchive(fcId);
}

function promptDeleteFlashcardPermanent(fcId) {
  const card = (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!card) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = "Tem certeza que deseja excluir permanentemente este flashcard?";
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteFlashcard(card.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteFlashcard(card.id);
  }
}

async function executeDeleteFlashcard(fcId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.flashcards)) return;
  APP.currentPaper.flashcards = APP.currentPaper.flashcards.filter(c => c.id !== fcId);
  delete APP.fcRevealed[fcId];

  let stateChanged = false;
  if (APP.currentUserState?.flashcard_progress && APP.currentUserState.flashcard_progress[fcId]) {
    delete APP.currentUserState.flashcard_progress[fcId];
    stateChanged = true;
  }
  if (APP.currentUserState?.archived_flashcards && APP.currentUserState.archived_flashcards[fcId]) {
    delete APP.currentUserState.archived_flashcards[fcId];
    stateChanged = true;
  }
  if (stateChanged) {
    await persistUserState(APP.currentUserState);
  }
  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir flashcard no IndexedDB:", err);
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast("Flashcard excluído permanentemente.", "info");
}

function buildQaItemsHTML() {
  const list = APP.currentPaper.qa_log || [];
  const sections = APP.currentPaper.sections || [];
  const vault = APP.currentPaper.technical_vault || [];
  const q = APP.qaSearch.toLowerCase();

  const filtered = list.filter(item => {
    const mSec = APP.qaSection === "all" || item.section_ref === APP.qaSection;
    const mQ = !q || (item.question || "").toLowerCase().includes(q) || (item.answer || "").toLowerCase().includes(q);
    return mSec && mQ;
  });

  return filtered.length ? filtered.map(qa => {
    const sec = sections.find(s => s.id === qa.section_ref);
    const vItem = vault.find(v => v.id === qa.vault_ref);
    return `
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          ${sec ? `<button onclick="jumpToSection('${escapeHtml(sec.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-brand-600 transition">${escapeHtml(sec.title)}</button>` : ""}
          ${vItem ? `<button onclick="jumpToVaultItem('${escapeHtml(vItem.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:underline">${escapeHtml(vItem.label)}</button>` : ""}
        </div>
        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${renderRichText(qa.question)}</h4>
        <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(qa.answer)}</p>
      </div>
    `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhuma dúvida registrada para este filtro.</div>`;
}

function updateQaList() {
  const container = document.getElementById("qa-results");
  if (container) container.innerHTML = buildQaItemsHTML();
}

function buildQaSubtab() {
  const sections = APP.currentPaper.sections || [];

  return `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.qaSearch)}" oninput="APP.qaSearch=this.value; updateQaList();" placeholder="Buscar nas dúvidas resolvidas..." class="flex-1 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-brand-500" />
        <select onchange="APP.qaSection=this.value; renderActiveModule();" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs outline-none">
          <option value="all" ${APP.qaSection === 'all' ? 'selected' : ''}>Todas as Seções</option>
          ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.qaSection === s.id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join("")}
        </select>
      </div>

      <div id="qa-results" class="space-y-3">
        ${buildQaItemsHTML()}
      </div>
    </div>
  `;
}
