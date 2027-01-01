/* A janela que edita o texto de uma seção, com o resultado ao lado. */

function openSectionEditModal(secId) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;

  APP.editingSectionId = sec.id;
  APP.sectionEditActiveField = "section-edit-summary";

  document.getElementById("section-edit-id-badge").textContent = sec.id;
  document.getElementById("section-edit-title").value = sec.title || "";
  document.getElementById("section-edit-summary").value = sec.summary || "";
  document.getElementById("section-edit-keypoints").value = (sec.key_points || []).join("\n");

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("section-edit-glossary-wrap");
  const chipsEl = document.getElementById("section-edit-glossary-chips");

  if (glossaryTerms.length) {
    wrap.classList.remove("hidden");
    chipsEl.innerHTML = glossaryTerms.map(g => `
      <button type="button" onclick="insertTextInSectionEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
        title="${escapeHtml(g.display || g.term)}"
        class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
        ${escapeHtml(g.term)}
      </button>
    `).join("");
  } else {
    wrap.classList.add("hidden");
    chipsEl.innerHTML = "";
  }

  updateSectionEditPreview();
  openModal("section-edit-modal");
  requestAnimationFrame(() => {
    const modal = document.getElementById("section-edit-modal");
    initTypingRiseMirrors(modal);
  });
}

function getActiveSectionEditorField() {
  const id = APP.sectionEditActiveField || "section-edit-summary";
  return document.getElementById(id) || document.getElementById("section-edit-summary");
}

function insertTextInSectionEditor(snippet) {
  const el = getActiveSectionEditorField();
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateSectionEditPreview();
}

function insertLatexInSectionEditor(prefix, suffix, placeholder) {
  const el = getActiveSectionEditorField();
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
  updateSectionEditPreview();
}

function updateSectionEditPreview() {
  const previewEl = document.getElementById("section-edit-preview");
  if (!previewEl) return;
  const summary = document.getElementById("section-edit-summary")?.value || "";
  const rawPoints = document.getElementById("section-edit-keypoints")?.value || "";
  const points = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!summary.trim() && !points.length) {
    previewEl.innerHTML = `<span class="text-xs text-slate-500 dark:text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }

  previewEl.innerHTML = `
    ${summary.trim() ? `<div class="board-md">${renderSectionText(summary)}</div>` : ""}
    ${points.length ? `
      <ul class="space-y-1.5">
        ${points.map(kp => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-0.5">•</span><div class="board-md min-w-0 flex-1">${renderSectionText(kp)}</div></li>`).join("")}
      </ul>
    ` : ""}
  `;
}

async function saveSectionEdit() {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingSectionId);
  if (!sec) return;

  const titleVal = document.getElementById("section-edit-title").value.trim();
  const summaryVal = document.getElementById("section-edit-summary").value.trim();
  const rawPoints = document.getElementById("section-edit-keypoints").value;
  const pointsVal = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!titleVal) {
    showToast("O título da seção não pode ficar vazio.", "error");
    return;
  }

  sec.title = titleVal;
  sec.summary = summaryVal;
  sec.key_points = pointsVal;

  const saved = await persistPaper(APP.currentPaper);

  closeModal("section-edit-modal");
  APP.editingSectionId = null;
  renderActiveModule();
  if (saved) showToast("Texto da seção atualizado.", "success");
  await askAboutLostHighlights(sec);
}

// Grifos cujo trecho sumiu do texto da seção. Ficam guardados (e voltam se o trecho voltar), a não ser que a pessoa apague
async function askAboutLostHighlights(sec) {
  const squeeze = (text) => String(text).replace(/\s+/g, "");
  const visible = (markdown) => {
    const box = document.createElement("div");
    box.innerHTML = renderSectionText(markdown || "");
    box.querySelectorAll(".katex-mathml").forEach(el => el.remove());
    return squeeze(box.textContent);
  };
  const mine = (APP.currentUserState?.section_highlights || [])
    .filter(hl => hl?.secId === sec.id && hl.text && (hl.scope === "summary" || String(hl.scope).startsWith("kp-")));
  if (!mine.length) return;
  const texts = [sec.summary, ...(sec.key_points || [])].map(visible);
  const lost = mine.filter(hl => !texts.some(text => text.includes(squeeze(hl.text))));
  if (!lost.length) return;
  const quoted = lost.map(hl => `"${hl.text.length > 60 ? `${hl.text.slice(0, 60)}…` : hl.text}"`).join(", ");
  const choice = await askChoice({
    title: lost.length > 1 ? "Grifos sem o trecho" : "Grifo sem o trecho",
    message: `O texto mudou e não tem mais ${quoted}. Se mantiver, o grifo fica oculto e volta quando o trecho voltar.`,
    primary: lost.length > 1 ? "Apagar grifos" : "Apagar grifo",
    cancel: "Manter"
  });
  if (choice !== "primary") return;
  APP.currentUserState.section_highlights = APP.currentUserState.section_highlights.filter(hl => !lost.includes(hl));
  await persistUserState(APP.currentUserState);
}
