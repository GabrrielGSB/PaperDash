/* Glossário: termos, siglas e símbolos, grupos, arquivados e edição. */

function isGlossaryArchived(id) {
  return !!(APP.currentUserState?.archived_glossary?.[id]);
}

function getArchivedGlossaryCount() {
  const list = APP.currentPaper?.glossary || [];
  return list.reduce((acc, g) => acc + (isGlossaryArchived(g.id) ? 1 : 0), 0);
}

async function toggleGlossaryArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};

  const wasArchived = !!APP.currentUserState.archived_glossary[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_glossary[id];
  } else {
    APP.currentUserState.archived_glossary[id] = true;
  }

  if (APP.glossaryShowArchived && getArchivedGlossaryCount() === 0) {
    APP.glossaryShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Definição reativada no glossário." : "Definição arquivada.", "info");
}

function toggleGlossaryArchivedView() {
  APP.glossaryShowArchived = !APP.glossaryShowArchived;
  renderActiveModule();
}

function getGlossaryGroups() {
  const groups = APP.currentUserState?.glossary_groups;
  return Array.isArray(groups) ? groups : [];
}

function getGlossaryItemGroupIds(id) {
  const map = APP.currentUserState?.glossary_item_groups;
  return Array.isArray(map?.[id]) ? map[id] : [];
}

function setGlossaryGroupFilter(groupId) {
  APP.glossaryGroup = groupId || "all";
  renderActiveModule();
}

function openGlossaryGroupModal(groupId = null) {
  if (!APP.currentPaper) return;
  const groups = getGlossaryGroups();
  const existing = groupId ? groups.find(g => g.id === groupId) : null;
  APP.glossaryGroupModalEditId = existing ? existing.id : null;
  APP.glossaryGroupModalSelectedIds = new Set();

  const list = APP.currentPaper.glossary || [];
  if (existing) {
    list.forEach(item => {
      if (getGlossaryItemGroupIds(item.id).includes(existing.id)) {
        APP.glossaryGroupModalSelectedIds.add(item.id);
      }
    });
  }

  const titleEl = document.getElementById("glossary-group-modal-title");
  const nameInput = document.getElementById("glossary-group-name-input");
  const filterInput = document.getElementById("glossary-group-filter-input");
  const deleteBtn = document.getElementById("glossary-group-delete-btn");

  if (titleEl) titleEl.textContent = existing ? "Editar Grupo do Glossário" : "Novo Grupo do Glossário";
  if (nameInput) nameInput.value = existing ? existing.name : "";
  if (filterInput) filterInput.value = "";
  if (deleteBtn) deleteBtn.classList.toggle("hidden", !existing);

  renderGlossaryGroupModalItems();
  openModal("glossary-group-modal");
  setTimeout(() => nameInput?.focus(), 40);
}

function renderGlossaryGroupModalItems() {
  const container = document.getElementById("glossary-group-items-list");
  if (!container || !APP.currentPaper) return;
  const q = (document.getElementById("glossary-group-filter-input")?.value || "").trim().toLowerCase();
  const list = (APP.currentPaper.glossary || []).filter(g => {
    if (!q) return true;
    return (g.term || "").toLowerCase().includes(q)
      || (g.display || "").toLowerCase().includes(q)
      || (g.meaning || "").toLowerCase().includes(q);
  });

  if (!list.length) {
    container.innerHTML = `<div class="p-4 text-center text-xs text-slate-500 dark:text-slate-400">Nenhuma definição encontrada.</div>`;
    return;
  }

  container.innerHTML = list.map(g => {
    const checked = APP.glossaryGroupModalSelectedIds.has(g.id);
    const archived = isGlossaryArchived(g.id);
    return `
      <label class="flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition ${checked
        ? 'border-brand-400 bg-brand-50/70 dark:bg-brand-950/30 dark:border-brand-700'
        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <input type="checkbox" ${checked ? "checked" : ""}
          onchange="toggleGlossaryGroupModalItem('${escapeHtml(g.id)}', this.checked)"
          class="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(g.display || g.term || g.id)}</span>
            ${archived ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300">Arquivada</span>` : ""}
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(g.meaning || "")}</div>
        </div>
      </label>
    `;
  }).join("");
}

function toggleGlossaryGroupModalItem(id, checked) {
  if (checked) APP.glossaryGroupModalSelectedIds.add(id);
  else APP.glossaryGroupModalSelectedIds.delete(id);
  renderGlossaryGroupModalItems();
}

async function saveGlossaryGroupModal() {
  if (!APP.currentPaper) return;
  const nameInput = document.getElementById("glossary-group-name-input");
  const name = (nameInput?.value || "").trim();
  if (!name) {
    showToast("Digite um nome para o grupo.", "error");
    nameInput?.focus();
    return;
  }

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!Array.isArray(APP.currentUserState.glossary_groups)) APP.currentUserState.glossary_groups = [];
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};

  let groupId = APP.glossaryGroupModalEditId;
  const isNew = !groupId;
  if (isNew) {
    groupId = "ggrp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    APP.currentUserState.glossary_groups.push({ id: groupId, name });
  } else {
    const grp = APP.currentUserState.glossary_groups.find(g => g.id === groupId);
    if (grp) grp.name = name;
  }

  const list = APP.currentPaper.glossary || [];
  list.forEach(item => {
    const cur = Array.isArray(APP.currentUserState.glossary_item_groups[item.id])
      ? APP.currentUserState.glossary_item_groups[item.id].filter(gid => gid !== groupId)
      : [];
    if (APP.glossaryGroupModalSelectedIds.has(item.id)) {
      cur.push(groupId);
    }
    if (cur.length) APP.currentUserState.glossary_item_groups[item.id] = cur;
    else delete APP.currentUserState.glossary_item_groups[item.id];
  });

  APP.glossaryGroup = groupId;
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast(isNew ? `Grupo "${name}" criado.` : `Grupo "${name}" atualizado.`, "success");
}

async function deleteEditingGlossaryGroup() {
  const groupId = APP.glossaryGroupModalEditId;
  if (!groupId || !APP.currentUserState) return;
  APP.currentUserState.glossary_groups = getGlossaryGroups().filter(g => g.id !== groupId);
  const map = APP.currentUserState.glossary_item_groups || {};
  Object.keys(map).forEach(itemId => {
    const next = (map[itemId] || []).filter(gid => gid !== groupId);
    if (next.length) map[itemId] = next;
    else delete map[itemId];
  });
  if (APP.glossaryGroup === groupId) APP.glossaryGroup = "all";
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast("Grupo removido.", "info");
}

async function toggleGlossaryItemGroup(itemId, groupId) {
  if (!APP.currentPaper || !itemId || !groupId) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const cur = getGlossaryItemGroupIds(itemId);
  const exists = cur.includes(groupId);
  const next = exists ? cur.filter(gid => gid !== groupId) : [...cur, groupId];
  if (next.length) APP.currentUserState.glossary_item_groups[itemId] = next;
  else delete APP.currentUserState.glossary_item_groups[itemId];
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function toggleGlossaryCardGroupMenu(event, itemId) {
  event.stopPropagation();
  const menu = document.getElementById(`glossary-card-group-menu-${itemId}`);
  if (!menu) return;
  const willOpen = menu.classList.contains("hidden");
  document.querySelectorAll("[data-glossary-group-menu]").forEach(el => el.classList.add("hidden"));
  if (willOpen) menu.classList.remove("hidden");
}

function updateGlossaryEditTermHint() {
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const hintEl = document.getElementById("glossary-edit-term-hint");
  if (!hintEl) return;
  if (kind === "symbol") {
    hintEl.textContent = "Para símbolos, use LaTeX puro sem $ (ex.: \\alpha, W_{ij}, \\mathbb{R}^d).";
  } else if (kind === "acronym") {
    hintEl.textContent = "Sigla exata como aparece no texto (ex.: MLP, SGD).";
  } else {
    hintEl.textContent = "Nome exato do conceito para destaque inline nos textos.";
  }
}

function renderGlossaryEditGroups() {
  const wrap = document.getElementById("glossary-edit-groups-wrap");
  const listEl = document.getElementById("glossary-edit-groups-list");
  if (!wrap || !listEl) return;
  const groups = getGlossaryGroups();
  if (!groups.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = groups.map(gr => {
    const active = APP.glossaryEditSelectedGroupIds.has(gr.id);
    return `
      <button type="button" onclick="toggleGlossaryEditGroup('${escapeHtml(gr.id)}')"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${escapeHtml(gr.name)}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleGlossaryEditGroup(groupId) {
  if (!groupId) return;
  if (APP.glossaryEditSelectedGroupIds.has(groupId)) {
    APP.glossaryEditSelectedGroupIds.delete(groupId);
  } else {
    APP.glossaryEditSelectedGroupIds.add(groupId);
  }
  renderGlossaryEditGroups();
}

function openGlossaryEditModal(itemId = null) {
  const isNew = !itemId;
  const item = isNew ? null : (APP.currentPaper?.glossary || []).find(g => g.id === itemId);
  if (!isNew && !item) return;

  APP.editingGlossaryId = isNew ? null : item.id;
  APP.glossaryEditSelectedGroupIds = new Set(
    isNew
      ? (APP.glossaryGroup && APP.glossaryGroup !== "all" ? [APP.glossaryGroup] : [])
      : getGlossaryItemGroupIds(item.id)
  );

  const titleEl = document.getElementById("glossary-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Glossário" : "Editar Item do Glossário";
  const delBtn = document.getElementById("glossary-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.glossaryKind && APP.glossaryKind !== "all") ? APP.glossaryKind : "concept";
  document.getElementById("glossary-edit-kind").value = isNew ? defaultKind : (item.kind || "concept");
  document.getElementById("glossary-edit-term").value = isNew ? "" : (item.term || "");
  document.getElementById("glossary-edit-display").value = isNew ? "" : (item.display || "");
  document.getElementById("glossary-edit-meaning").value = isNew ? "" : (item.meaning || "");
  document.getElementById("glossary-edit-archived").checked = isNew ? false : isGlossaryArchived(item.id);

  const firstSeenEl = document.getElementById("glossary-edit-first-seen");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curFirstSeen = isNew ? "" : (item.first_seen || "");
  const hasKnownSection = !curFirstSeen || sections.some(s => s.id === curFirstSeen);
  firstSeenEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSection ? [`<option value="${escapeHtml(curFirstSeen)}">${escapeHtml(curFirstSeen)}</option>`] : [])
  ].join("");
  firstSeenEl.value = curFirstSeen;

  renderGlossaryEditGroups();
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
  openModal("glossary-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("glossary-edit-modal"));
    if (isNew) document.getElementById("glossary-edit-term")?.focus();
  });
}

function onGlossaryEditKindChange() {
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
}

function insertLatexInGlossaryEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("glossary-edit-meaning");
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
  updateGlossaryEditPreview();
}

function updateGlossaryEditPreview() {
  const previewEl = document.getElementById("glossary-edit-preview");
  if (!previewEl) return;
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const term = document.getElementById("glossary-edit-term")?.value || "";
  const display = document.getElementById("glossary-edit-display")?.value || "";
  const meaning = document.getElementById("glossary-edit-meaning")?.value || "";

  const kindLabels = { symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const termHtml = term.trim()
    ? (kind === "symbol" ? renderLatexExpr(term.trim(), false) : escapeHtml(term.trim()))
    : `<span class="opacity-40 italic text-xs">Termo</span>`;

  previewEl.innerHTML = `
    <div class="flex items-center gap-2.5">
      <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-sm text-slate-900 dark:text-white shrink-0">${termHtml}</span>
      <div class="min-w-0">
        <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(display.trim() || "—")}</div>
        <span class="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[kind] || kind}</span>
      </div>
    </div>
    ${meaning.trim()
      ? `<p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(meaning, false)}</p>`
      : `<p class="text-xs text-slate-500 dark:text-slate-400 italic">Nenhum significado informado ainda.</p>`}
  `;
}

async function saveGlossaryEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingGlossaryId;
  let item = isNew ? null : (APP.currentPaper.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!isNew && !item) return;

  const kind = document.getElementById("glossary-edit-kind").value;
  const term = document.getElementById("glossary-edit-term").value.trim();
  const display = document.getElementById("glossary-edit-display").value.trim();
  const meaning = document.getElementById("glossary-edit-meaning").value.trim();
  const firstSeen = document.getElementById("glossary-edit-first-seen").value.trim();
  const archived = !!document.getElementById("glossary-edit-archived").checked;

  if (!term) {
    showToast("O termo / símbolo não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-term")?.focus();
    return;
  }
  if (!meaning) {
    showToast("O significado não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-meaning")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.glossary)) APP.currentPaper.glossary = [];
    const newId = "g_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.glossary.push(item);
  }

  item.kind = kind;
  item.term = term;
  item.display = display || term;
  item.meaning = meaning;
  if (firstSeen) item.first_seen = firstSeen;
  else delete item.first_seen;

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};
  if (archived) APP.currentUserState.archived_glossary[item.id] = true;
  else delete APP.currentUserState.archived_glossary[item.id];

  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const validGroupIds = new Set(getGlossaryGroups().map(gr => gr.id));
  const nextGroupIds = Array.from(APP.glossaryEditSelectedGroupIds).filter(gid => validGroupIds.has(gid));
  if (nextGroupIds.length) APP.currentUserState.glossary_item_groups[item.id] = nextGroupIds;
  else delete APP.currentUserState.glossary_item_groups[item.id];

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição do glossário no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }
  await persistUserState(APP.currentUserState);

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast(isNew ? "Item adicionado ao glossário." : "Item do glossário atualizado.", "success");
}

function promptDeleteEditingGlossaryItem() {
  const item = (APP.currentPaper?.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!item) return;
  const label = item.display || item.term || item.id;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${label}" do glossário?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteGlossaryItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteGlossaryItem(item.id);
  }
}

async function executeDeleteGlossaryItem(itemId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.glossary)) return;
  APP.currentPaper.glossary = APP.currentPaper.glossary.filter(g => g.id !== itemId);

  if (APP.currentUserState) {
    if (APP.currentUserState.archived_glossary) delete APP.currentUserState.archived_glossary[itemId];
    if (APP.currentUserState.glossary_item_groups) delete APP.currentUserState.glossary_item_groups[itemId];
    await persistUserState(APP.currentUserState);
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir item do glossário no IndexedDB:", err);
    }
  }

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast("Item removido do glossário.", "info");
}

function buildGlossaryCardsHTML() {
  const list = APP.currentPaper.glossary || [];
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const activeGroupFilter = APP.glossaryGroup;
  const q = APP.glossarySearch.toLowerCase();
  const filtered = list.filter(g => {
    const archived = isGlossaryArchived(g.id);
    if (showArchived ? !archived : archived) return false;
    const matchGroup = activeGroupFilter === "all" || getGlossaryItemGroupIds(g.id).includes(activeGroupFilter);
    const matchKind = APP.glossaryKind === "all" || g.kind === APP.glossaryKind;
    const matchQ = !q || (g.term || "").toLowerCase().includes(q) || (g.display || "").toLowerCase().includes(q) || (g.meaning || "").toLowerCase().includes(q);
    return matchGroup && matchKind && matchQ;
  });

  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const emptyMsg = showArchived
    ? "Nenhuma definição arquivada."
    : (activeGroupFilter !== "all" ? "Nenhuma definição neste grupo." : "Nenhum termo encontrado.");

  return filtered.length ? filtered.map(g => {
    const termHtml = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    const sec = (APP.currentPaper.sections || []).find(s => s.id === g.first_seen);
    const archived = isGlossaryArchived(g.id);
    const itemGroupIds = getGlossaryItemGroupIds(g.id);
    const itemGroups = groups.filter(gr => itemGroupIds.includes(gr.id));
    return `
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-base text-slate-900 dark:text-white shrink-0">${termHtml}</span>
              <div class="min-w-0">
                <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(g.display || "")}</div>
                <div class="flex flex-wrap items-center gap-1 mt-0.5">
                  <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[g.kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[g.kind] || g.kind}</span>
                  ${itemGroups.map(gr => `
                    <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 hover:bg-brand-100 dark:hover:bg-brand-900/60 transition">
                      ${escapeHtml(gr.name)}
                    </button>
                  `).join("")}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0 relative">
              <button type="button" onclick="openGlossaryEditModal('${escapeHtml(g.id)}')"
                title="Editar item do glossário" aria-label="Editar ${escapeHtml(g.display || g.term || 'item')}"
                class="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              ${groups.length ? `
                <button type="button" onclick="toggleGlossaryCardGroupMenu(event, '${escapeHtml(g.id)}')"
                  title="Colocar em grupo" aria-label="Colocar em grupo"
                  class="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                  </svg>
                </button>
                <div id="glossary-card-group-menu-${escapeHtml(g.id)}" data-glossary-group-menu
                  onclick="event.stopPropagation()"
                  class="hidden absolute right-0 top-7 z-30 w-44 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl space-y-1">
                  <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">Grupos</div>
                  ${groups.map(gr => {
      const inGrp = itemGroupIds.includes(gr.id);
      return `
                      <button type="button" onclick="toggleGlossaryItemGroup('${escapeHtml(g.id)}', '${escapeHtml(gr.id)}')"
                        class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${inGrp
          ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-semibold'
          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                        <span class="truncate">${escapeHtml(gr.name)}</span>
                        ${inGrp ? `<span>✓</span>` : ""}
                      </button>
                    `;
    }).join("")}
                </div>
              ` : ""}
              <button type="button" onclick="toggleGlossaryArchive('${escapeHtml(g.id)}')"
                title="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                aria-label="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition ${archived
        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                ${archived
        ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg><span>Ativar</span>`
        : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>`}
              </button>
            </div>
          </div>
          ${APP.glossaryHideDetails ? "" : `<p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(g.meaning, false)}</p>`}
        </div>
        ${g.first_seen ? `
          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span class="text-slate-500 dark:text-slate-400">Primeira aparição:</span>
            <button onclick="jumpToSection('${escapeHtml(g.first_seen)}')" class="text-brand-600 dark:text-brand-400 hover:underline font-medium">
              ${escapeHtml(sec ? sec.title : g.first_seen)} →
            </button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${emptyMsg}</div>`;
}

function updateGlossaryList() {
  const container = document.getElementById("glossary-results");
  if (container) container.innerHTML = buildGlossaryCardsHTML();
}

function toggleGlossaryDetails() {
  APP.glossaryHideDetails = !APP.glossaryHideDetails;
  const btn = document.getElementById("glossary-details-toggle");
  if (btn) {
    const hidden = APP.glossaryHideDetails;
    const label = hidden ? "Mostrar descrições" : "Ocultar descrições";
    btn.className = `p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = getDetailsToggleInnerHTML(hidden, true);
  }
  updateGlossaryList();
}

function getDetailsToggleInnerHTML(hidden, iconOnly = false) {
  const icon = hidden
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>`;
  const svg = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${icon}</svg>`;
  return iconOnly ? svg : `${svg}<span>${hidden ? "Mostrar descrições" : "Ocultar descrições"}</span>`;
}

function buildGlossaryHTML() {
  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const hidden = APP.glossaryHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";
  const archivedCount = getArchivedGlossaryCount();
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const list = APP.currentPaper?.glossary || [];

  return `
    <div class="space-y-4" onclick="document.querySelectorAll('[data-glossary-group-menu]').forEach(el => el.classList.add('hidden'))">
      <div class="flex flex-col lg:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.glossarySearch)}" oninput="APP.glossarySearch=this.value; updateGlossaryList();" placeholder="Buscar símbolo, sigla ou significado..." class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:ring-2 focus:ring-brand-500 outline-none" />
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
            ${Object.entries(kindLabels).map(([k, lbl]) => `
              <button onclick="APP.glossaryKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.glossaryKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
            `).join("")}
          </div>
          <button type="button" onclick="openGlossaryEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo termo</span>
          </button>
          <button type="button" onclick="openGlossaryGroupModal()"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300 transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo grupo</span>
          </button>
          <button id="glossary-details-toggle" onclick="toggleGlossaryDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button id="glossary-archived-toggle" onclick="toggleGlossaryArchivedView()"
            title="${showArchived ? 'Voltar às definições ativas' : `Ver definições arquivadas${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar às definições ativas' : 'Ver definições arquivadas'}"
            class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
          </button>
        </div>
      </div>

      ${groups.length ? `
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="setGlossaryGroupFilter('all')"
            class="px-3 py-1.5 rounded-xl text-xs font-medium transition border ${APP.glossaryGroup === 'all'
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            Todos os grupos
          </button>
          ${groups.map(gr => {
          const count = list.filter(g => !isGlossaryArchived(g.id) && getGlossaryItemGroupIds(g.id).includes(gr.id)).length;
          const active = APP.glossaryGroup === gr.id;
          return `
              <div class="inline-flex items-center rounded-xl border overflow-hidden transition ${active
              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'}">
                <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                  class="px-3 py-1.5 text-xs font-medium flex items-center gap-1.5">
                  <span>${escapeHtml(gr.name)}</span>
                  <span class="text-[10px] opacity-80">(${count})</span>
                </button>
                <button type="button" onclick="openGlossaryGroupModal('${escapeHtml(gr.id)}')"
                  title="Editar grupo" aria-label="Editar grupo ${escapeHtml(gr.name)}"
                  class="pr-2 pl-1 py-1.5 opacity-75 hover:opacity-100 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
              </div>
            `;
        }).join("")}
        </div>
      ` : ""}

      ${showArchived ? `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo definições arquivadas (${archivedCount}). Clique em <strong>Ativar</strong> para restaurá-las.</span>
          <button type="button" onclick="toggleGlossaryArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Voltar</button>
        </div>
      ` : ""}

      <div id="glossary-results" class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${buildGlossaryCardsHTML()}
      </div>
    </div>
  `;
}
