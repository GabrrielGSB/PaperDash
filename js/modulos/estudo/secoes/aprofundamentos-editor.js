/* A janela que escreve um aprofundamento, com o resultado ao lado e a gravação automática. */

function openDeepDiveEditModal(secId, ddId = null, defaultParentId = null) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;
  const deepDives = sec.deep_dive || [];
  const existing = ddId ? deepDives.find(d => d.id === ddId) : null;

  APP.editingDeepDiveSecId = sec.id;
  APP.editingDeepDiveId = existing ? existing.id : null;

  const headingEl = document.getElementById("dd-edit-modal-heading");
  const badgeEl = document.getElementById("dd-edit-id-badge");
  const titleEl = document.getElementById("dd-edit-title");
  const parentEl = document.getElementById("dd-edit-parent");
  const contentEl = document.getElementById("dd-edit-content");
  const delBtn = document.getElementById("dd-edit-delete-btn");

  if (headingEl) headingEl.textContent = existing ? "Editar Aprofundamento" : "Novo Aprofundamento";
  if (badgeEl) badgeEl.textContent = existing ? `${sec.id} / ${existing.id}` : `${sec.id} / novo`;
  if (titleEl) titleEl.value = existing ? (existing.title || "") : "";
  if (contentEl) contentEl.value = existing ? (existing.content || "") : "";
  if (delBtn) delBtn.classList.toggle("hidden", !existing);

  if (parentEl) {
    const exclude = new Set();
    if (existing) {
      exclude.add(existing.id);
      getDeepDiveDescendantIds(deepDives, existing.id).forEach(id => exclude.add(id));
    }
    const candidates = flattenDeepDiveTreeForSelect(deepDives, exclude);
    parentEl.innerHTML = `<option value="">Nenhum (nível principal)</option>` + candidates.map(({ dd, depth }) => {
      const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
      return `<option value="${escapeHtml(dd.id)}">${prefix}${escapeHtml(dd.title || dd.id)}</option>`;
    }).join("");
    const selectedParent = existing ? (existing.parentId || "") : (defaultParentId || "");
    parentEl.value = (!exclude.has(selectedParent) && deepDives.some(d => d.id === selectedParent)) ? selectedParent : "";
  }

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("dd-edit-glossary-wrap");
  const chipsEl = document.getElementById("dd-edit-glossary-chips");
  if (wrap && chipsEl) {
    if (glossaryTerms.length) {
      wrap.classList.remove("hidden");
      chipsEl.innerHTML = glossaryTerms.map(g => `
        <button type="button" onclick="insertTextInDeepDiveEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
          title="${escapeHtml(g.display || g.term)}"
          class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
          ${escapeHtml(g.term)}
        </button>
      `).join("");
    } else {
      wrap.classList.add("hidden");
      chipsEl.innerHTML = "";
    }
  }

  updateDeepDiveEditPreview();
  openModal("deep-dive-edit-modal");

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddDirtySinceOpen = false;
  APP._ddSnapshot = { paperId: APP.currentPaper.paper_id, secId: sec.id, dives: JSON.stringify(sec.deep_dive || []) };
  bindDeepDiveClose();
  APP._ddAutoSaveTimer = setInterval(() => {
    const modalEl = document.getElementById("deep-dive-edit-modal");
    if (!modalEl || modalEl.classList.contains("hidden")) {
      finishDeepDiveEdit(); // fechada por fora (Esc): grava o fim do texto
      return;
    }
    saveDeepDiveEdit(true);
  }, 1000);

  requestAnimationFrame(() => {
    const modal = document.getElementById("deep-dive-edit-modal");
    initTypingRiseMirrors(modal);
    if (contentEl && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(contentEl, true);
    }
  });
}

// O X guarda o que falta gravar; Cancelar volta ao que havia quando a janela abriu
function bindDeepDiveClose() {
  const modal = document.getElementById("deep-dive-edit-modal");
  for (const button of modal?.querySelectorAll("button") || []) {
    if (!String(button.getAttribute("onclick")).startsWith("closeModal(")) continue;
    button.onclick = button.getAttribute("aria-label")
      ? () => { closeModal("deep-dive-edit-modal"); finishDeepDiveEdit(); }
      : cancelDeepDiveEdit;
  }
}

async function finishDeepDiveEdit() {
  if (!APP._ddAutoSaveTimer) return;
  clearInterval(APP._ddAutoSaveTimer);
  APP._ddAutoSaveTimer = null;
  const changedBefore = APP._ddDirtySinceOpen;
  APP._ddDirtySinceOpen = false;
  if (APP._ddSnapshot?.paperId !== APP.currentPaper?.paper_id) return;
  await saveDeepDiveEdit(true);
  if (changedBefore || APP._ddDirtySinceOpen) renderActiveModule();
  APP._ddDirtySinceOpen = false;
}

async function cancelDeepDiveEdit() {
  clearInterval(APP._ddAutoSaveTimer);
  APP._ddAutoSaveTimer = null;
  APP._ddDirtySinceOpen = false;
  closeModal("deep-dive-edit-modal");
  const snapshot = APP._ddSnapshot;
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === snapshot?.secId);
  APP.editingDeepDiveSecId = null;
  APP.editingDeepDiveId = null;
  if (!sec || snapshot.paperId !== APP.currentPaper.paper_id || JSON.stringify(sec.deep_dive || []) === snapshot.dives) return;
  sec.deep_dive = JSON.parse(snapshot.dives);
  await persistPaper(APP.currentPaper);
  renderActiveModule();
}

function insertTextInDeepDiveEditor(snippet) {
  const el = document.getElementById("dd-edit-content");
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateDeepDiveEditPreview();
}

function insertLatexInDeepDiveEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("dd-edit-content");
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
  updateDeepDiveEditPreview();
}

function scheduleDeepDiveEditPreview() {
  clearTimeout(_ddPreviewTimer);
  _ddPreviewTimer = setTimeout(updateDeepDiveEditPreview, 140);
}

function updateDeepDiveEditPreview() {
  const previewEl = document.getElementById("dd-edit-preview");
  if (!previewEl) return;
  const content = document.getElementById("dd-edit-content")?.value || "";
  if (!content.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-500 dark:text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = renderDeepDiveContent(content);
  hydrateMarkdownAssets(previewEl);
}

async function saveDeepDiveEdit(isAutoSave = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingDeepDiveSecId);
  if (!sec) return;
  const titleVal = (document.getElementById("dd-edit-title")?.value || "").trim();
  const contentVal = (document.getElementById("dd-edit-content")?.value || "").trim();
  let parentVal = (document.getElementById("dd-edit-parent")?.value || "").trim() || null;
  if (!titleVal) {
    if (!isAutoSave) showToast("O título do tópico não pode ficar vazio.", "error");
    return;
  }

  sec.deep_dive = sec.deep_dive || [];
  let savedId = APP.editingDeepDiveId;
  let changed = false;
  if (savedId) {
    const forbidden = getDeepDiveDescendantIds(sec.deep_dive, savedId);
    forbidden.add(savedId);
    if (parentVal && (forbidden.has(parentVal) || !sec.deep_dive.some(d => d.id === parentVal))) {
      parentVal = null;
    }
    const idx = sec.deep_dive.findIndex(d => d.id === savedId);
    if (idx >= 0) {
      const prev = sec.deep_dive[idx];
      const updated = { ...prev, title: titleVal, content: contentVal };
      if (parentVal) updated.parentId = parentVal;
      else delete updated.parentId;
      if (prev.title !== updated.title || prev.content !== updated.content || (prev.parentId || null) !== (updated.parentId || null)) {
        sec.deep_dive[idx] = updated;
        changed = true;
      }
    } else {
      const item = { id: savedId, title: titleVal, content: contentVal };
      if (parentVal) item.parentId = parentVal;
      sec.deep_dive.push(item);
      changed = true;
    }
  } else {
    savedId = `dd_${Date.now().toString(36)}`;
    if (parentVal && !sec.deep_dive.some(d => d.id === parentVal)) parentVal = null;
    const item = { id: savedId, title: titleVal, content: contentVal };
    if (parentVal) item.parentId = parentVal;
    sec.deep_dive.push(item);
    APP.editingDeepDiveId = savedId;
    changed = true;
  }
  if (parentVal) {
    const byId = new Map(sec.deep_dive.map(d => [d.id, d]));
    let curId = parentVal;
    const seen = new Set();
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      APP.openDeepDives[curId] = true;
      curId = byId.get(curId)?.parentId || null;
    }
  }
  APP.openDeepDives[savedId] = true;

  const saved = changed ? await persistPaper(APP.currentPaper) : true;

  if (isAutoSave) {
    if (changed) APP._ddDirtySinceOpen = true;
    return;
  }

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddAutoSaveTimer = null;
  APP._ddDirtySinceOpen = false;
  closeModal("deep-dive-edit-modal");
  APP.editingDeepDiveSecId = null;
  APP.editingDeepDiveId = null;
  renderActiveModule();
  if (saved) showToast("Aprofundamento salvo.", "success");
}
