/* Marcações coloridas no texto das seções: escolher o trecho, a cor e a nota, gravar e mostrar. */

const SEC_HIGHLIGHT_COLORS = {
  yellow: { label: "Amarelo", bg: "rgba(250, 204, 21, 0.40)", swatch: "#facc15" },
  green: { label: "Verde", bg: "rgba(74, 222, 128, 0.36)", swatch: "#4ade80" },
  blue: { label: "Azul", bg: "rgba(96, 165, 250, 0.36)", swatch: "#60a5fa" },
  pink: { label: "Rosa", bg: "rgba(244, 114, 182, 0.36)", swatch: "#f472b6" }
};

function getSecVisibleTextNodes(root) {
  const nodes = [];
  if (!root) return nodes;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(".katex-mathml, script, style, textarea, input")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cur;
  while ((cur = walker.nextNode())) nodes.push(cur);
  return nodes;
}

function computeSecRangeOffsets(root, range) {
  const nodes = getSecVisibleTextNodes(root);
  let acc = 0;
  let minStart = Infinity;
  let maxEnd = -1;
  for (const node of nodes) {
    const len = node.nodeValue.length;
    let intersects = false;
    try { intersects = range.intersectsNode(node); } catch (_) { intersects = false; }
    if (intersects) {
      const sOff = node === range.startContainer ? range.startOffset : 0;
      const eOff = node === range.endContainer ? range.endOffset : len;
      if (eOff > sOff) {
        minStart = Math.min(minStart, acc + sOff);
        maxEnd = Math.max(maxEnd, acc + eOff);
      }
    }
    acc += len;
  }
  if (!Number.isFinite(minStart) || maxEnd <= minStart) return null;
  return { start: minStart, end: maxEnd };
}

// Onde o grifo está agora. A posição guardada vale enquanto o texto ali for o mesmo; senão procura o trecho
// no mesmo campo e nos outros pontos-chave da seção. Sem achar, não desenha (o grifo continua guardado)
function locateSecHighlight(hl, scopes) {
  const own = scopes.filter(el => el.dataset.secId === hl.secId);
  const home = own.find(el => el.dataset.secHlScope === hl.scope);
  const squeeze = (text) => String(text || "").replace(/\s+/g, "");
  const wanted = squeeze(hl.text);
  if (!wanted) return home ? { el: home, start: hl.start, end: hl.end } : null;
  const textOf = (el) => getSecVisibleTextNodes(el).map(n => n.nodeValue).join("");
  if (home && squeeze(textOf(home).slice(hl.start, hl.end)) === wanted) return { el: home, start: hl.start, end: hl.end };
  const movable = (scope) => scope === "summary" || String(scope).startsWith("kp-");
  const others = movable(hl.scope) ? own.filter(el => el !== home && movable(el.dataset.secHlScope)) : [];
  for (const el of home ? [home, ...others] : others) {
    const full = textOf(el);
    const map = []; // posição no texto sem espaços → posição no texto
    let flat = "";
    for (let i = 0; i < full.length; i++) if (!/\s/.test(full[i])) { map.push(i); flat += full[i]; }
    let best = -1;
    for (let at = flat.indexOf(wanted); at >= 0; at = flat.indexOf(wanted, at + 1)) {
      if (best < 0 || Math.abs(map[at] - hl.start) < Math.abs(map[best] - hl.start)) best = at;
    }
    if (best >= 0) return { el, start: map[best], end: map[best + wanted.length - 1] + 1 };
  }
  return null;
}

function applySectionHighlightsToDOM(root = document) {
  if (!root) return;
  const all = Array.isArray(APP.currentUserState?.section_highlights)
    ? APP.currentUserState.section_highlights
    : [];
  const byKey = new Map();
  all.forEach(hl => {
    if (!hl || !hl.secId || !hl.scope) return;
    const key = `${hl.secId}::${hl.scope}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(hl);
  });

  root.querySelectorAll("[data-sec-hl-scope][data-sec-id]").forEach(scopeEl => {
    scopeEl.querySelectorAll("mark.sec-hl-mark").forEach(m => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
    });
    scopeEl.normalize();

  });

  // Os trechos podem ter mudado de lugar: cada grifo é reencontrado pelo texto antes de ser desenhado
  const scopes = Array.from(root.querySelectorAll("[data-sec-hl-scope][data-sec-id]"));
  const placed = new Map();
  byKey.forEach(list => list.forEach(hl => {
    const spot = locateSecHighlight(hl, scopes);
    if (!spot) return;
    if (!placed.has(spot.el)) placed.set(spot.el, []);
    placed.get(spot.el).push({ ...hl, start: spot.start, end: spot.end });
  }));

  placed.forEach((list, scopeEl) => {
    const sorted = [...list].sort((a, b) => (b.start || 0) - (a.start || 0));
    for (const hl of sorted) {
      const nodes = getSecVisibleTextNodes(scopeEl);
      const cfg = SEC_HIGHLIGHT_COLORS[hl.color] || SEC_HIGHLIGHT_COLORS.yellow;
      const hasComment = !!(hl.comment && hl.comment.trim());
      let acc = 0;
      const slices = [];
      for (const node of nodes) {
        const len = node.nodeValue.length;
        const nStart = acc;
        const nEnd = acc + len;
        const s = Math.max(hl.start, nStart) - nStart;
        const e = Math.min(hl.end, nEnd) - nStart;
        if (e > s) slices.push({ node, s, e });
        acc = nEnd;
      }
      for (let i = slices.length - 1; i >= 0; i--) {
        const { node, s, e } = slices[i];
        if (!node.isConnected) continue;
        const mark = document.createElement("mark");
        mark.className = `sec-hl-mark${hasComment ? " has-comment" : ""}`;
        mark.dataset.secHlId = hl.id;
        mark.style.backgroundColor = cfg.bg;
        if (hasComment) mark.title = hl.comment;
        const target = s > 0 ? node.splitText(s) : node;
        if (e - s < target.nodeValue.length) target.splitText(e - s);
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }
  });
}

function clearSectionPendingSelection() {
  APP.pendingSecSelection = null;
  renderSectionSelectionPopover();
}

function renderSectionSelectionPopover() {
  const pop = document.getElementById("sec-selection-popover");
  if (!pop) return;
  const pending = APP.pendingSecSelection;
  const modal = document.getElementById("sec-highlight-modal");
  const modalOpen = modal && !modal.classList.contains("hidden");
  if (APP.activeTab !== "secoes" || !pending || modalOpen) {
    pop.classList.add("hidden");
    pop.classList.remove("flex");
    pop.innerHTML = "";
    return;
  }

  const curColor = APP.secHighlightColor || "yellow";
  const swatches = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = curColor === k;
    return `<button type="button" onclick="commitSectionHighlight(false, '${k}')" title="Grifar em ${cfg.label}" aria-label="Grifar em ${cfg.label}" class="w-6 h-6 rounded-full border-2 transition hover:scale-110 ${active ? 'border-slate-900 dark:border-white ring-2 ring-brand-500/30' : 'border-white dark:border-slate-800 shadow-sm'}" style="background:${cfg.swatch}"></button>`;
  }).join("");

  pop.innerHTML = `
    <div class="flex items-center gap-1.5">${swatches}</div>
    <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
    <button type="button" onclick="commitSectionHighlight(true)" title="Grifar e adicionar comentário" aria-label="Grifar e adicionar comentário"
      class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-600 hover:bg-brand-700 text-white transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
    </button>
    <button type="button" onclick="window.getSelection()?.removeAllRanges(); clearSectionPendingSelection()" title="Cancelar seleção" aria-label="Cancelar seleção"
      class="p-1 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
    </button>
  `;

  pop.classList.remove("hidden");
  pop.classList.add("flex");
  const rect = pending.anchorRect;
  if (!rect) return;
  const popW = pop.offsetWidth || 220;
  const popH = pop.offsetHeight || 38;
  const savedOff = getSecPopoverOffset();
  let left = savedOff ? (rect.right + savedOff.dx) : (rect.right + 8);
  left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
  let top = savedOff ? (rect.top + savedOff.dy) : (rect.top - popH - 10);
  if (!savedOff && top < 12) top = Math.min(window.innerHeight - popH - 12, rect.bottom + 10);
  top = Math.max(12, Math.min(window.innerHeight - popH - 12, top));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function captureSectionSelectionForHighlight() {
  if (APP.activeTab !== "secoes" || !APP.currentPaper || !APP.currentUserState) return;
  const modal = document.getElementById("sec-highlight-modal");
  if (modal && !modal.classList.contains("hidden")) return;

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const range = sel.getRangeAt(0);
  const commonEl = range.commonAncestorContainer.nodeType === 3
    ? range.commonAncestorContainer.parentElement
    : range.commonAncestorContainer;
  if (!commonEl || commonEl.closest("input, textarea, select, [contenteditable]")) return;
  const scopeEl = commonEl.closest("[data-sec-hl-scope][data-sec-id]");
  if (!scopeEl) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const offsets = computeSecRangeOffsets(scopeEl, range);
  if (!offsets) return;

  const rects = range.getClientRects();
  const r = (rects && rects.length) ? rects[rects.length - 1] : range.getBoundingClientRect();
  APP.pendingSecSelection = {
    secId: scopeEl.dataset.secId,
    scope: scopeEl.dataset.secHlScope,
    start: offsets.start,
    end: offsets.end,
    text,
    anchorRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  };
  renderSectionSelectionPopover();
}

async function commitSectionHighlight(openComment = false, colorOverride = null) {
  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) return;
  const color = (colorOverride && SEC_HIGHLIGHT_COLORS[colorOverride])
    ? colorOverride
    : (APP.secHighlightColor || "yellow");
  APP.secHighlightColor = color;

  if (openComment) {
    APP.editingSecHighlightId = null;
    openSectionHighlightModalWithData({
      isNew: true,
      secId: pending.secId,
      text: pending.text,
      color,
      comment: ""
    });
    return;
  }

  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  const item = {
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color,
    comment: "",
    createdAt: new Date().toISOString()
  };
  APP.currentUserState.section_highlights.push(item);
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  renderSectionSelectionPopover();
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  const saved = await persistUserState(APP.currentUserState);
  if (saved) showToast("Trecho marcado.", "success");
}

function renderSectionHighlightModalColors() {
  const el = document.getElementById("sec-hl-color-picker");
  if (!el) return;
  el.innerHTML = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = (APP.editingSecHighlightColor || "yellow") === k;
    return `<button type="button" onclick="APP.editingSecHighlightColor='${k}'; renderSectionHighlightModalColors();" title="${cfg.label}" class="px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}"><span class="w-3 h-3 rounded-full" style="background:${cfg.swatch}"></span><span>${cfg.label}</span></button>`;
  }).join("");
}

function openSectionHighlightModalWithData({ isNew, secId, text, color, comment }) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  document.getElementById("sec-hl-modal-title").textContent = isNew ? "Novo grifo com comentário" : "Marcação na Seção";
  document.getElementById("sec-hl-modal-meta").textContent = sec?.title ? sec.title : (secId || "");
  document.getElementById("sec-hl-quote").textContent = `"${text}"`;
  document.getElementById("sec-hl-comment").value = comment || "";
  document.getElementById("sec-hl-delete-btn").classList.toggle("hidden", isNew);
  APP.editingSecHighlightColor = color || "yellow";
  renderSectionHighlightModalColors();
  openModal("sec-highlight-modal");
  renderSectionSelectionPopover();
  setTimeout(() => document.getElementById("sec-hl-comment")?.focus(), 20);
}

function openSectionHighlightModal(hlId) {
  const list = APP.currentUserState?.section_highlights || [];
  const hl = list.find(h => h.id === hlId);
  if (!hl) return;
  APP.editingSecHighlightId = hl.id;
  openSectionHighlightModalWithData({
    isNew: false,
    secId: hl.secId,
    text: hl.text,
    color: hl.color || "yellow",
    comment: hl.comment || ""
  });
}

async function saveSectionHighlightModal() {
  const commentVal = (document.getElementById("sec-hl-comment")?.value || "").trim();
  const colorVal = APP.editingSecHighlightColor || "yellow";

  if (APP.editingSecHighlightId) {
    const hl = (APP.currentUserState?.section_highlights || []).find(h => h.id === APP.editingSecHighlightId);
    if (!hl) { closeModal("sec-highlight-modal"); return; }
    hl.color = colorVal;
    hl.comment = commentVal;
    APP.editingSecHighlightId = null;
    const saved = await persistUserState(APP.currentUserState);
    applySectionHighlightsToDOM(document.getElementById("main-content"));
    closeModal("sec-highlight-modal");
    if (saved) showToast("Marcação atualizada.", "success");
    return;
  }

  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) {
    closeModal("sec-highlight-modal");
    return;
  }
  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  APP.currentUserState.section_highlights.push({
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color: colorVal,
    comment: commentVal,
    createdAt: new Date().toISOString()
  });
  APP.secHighlightColor = colorVal;
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  const saved = await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  renderSectionSelectionPopover();
  closeModal("sec-highlight-modal");
  if (saved) showToast("Marcação e comentário salvos.", "success");
}

async function deleteEditingSectionHighlight() {
  if (!APP.editingSecHighlightId || !APP.currentUserState) return;
  const list = APP.currentUserState.section_highlights || [];
  const idx = list.findIndex(h => h.id === APP.editingSecHighlightId);
  if (idx < 0) return;
  list.splice(idx, 1);
  APP.editingSecHighlightId = null;
  const saved = await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  closeModal("sec-highlight-modal");
  if (saved) showToast("Marcação removida.", "info");
}

function bindSectionHighlightEvents() {
  if (window._secHighlightEventsBound) return;
  window._secHighlightEventsBound = true;
  let isPointerDown = false;
  const main = document.getElementById("main-content");
  if (main) {
    main.addEventListener("mousedown", () => {
      if (APP.activeTab === "secoes") isPointerDown = true;
    });
    main.addEventListener("touchstart", () => {
      if (APP.activeTab === "secoes") isPointerDown = true;
    }, { passive: true });
    main.addEventListener("click", (e) => {
      if (APP.activeTab !== "secoes") return;
      const mark = e.target.closest("mark.sec-hl-mark[data-sec-hl-id]");
      if (!mark) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      e.stopPropagation();
      openSectionHighlightModal(mark.dataset.secHlId);
    });
  }
  const onRelease = (delay) => {
    if (APP.activeTab !== "secoes") return;
    isPointerDown = false;
    setTimeout(captureSectionSelectionForHighlight, delay);
  };
  document.addEventListener("mouseup", () => onRelease(10));
  document.addEventListener("touchend", () => onRelease(60), { passive: true });
  document.addEventListener("touchcancel", () => { isPointerDown = false; });
  document.addEventListener("selectionchange", () => {
    if (APP.activeTab !== "secoes") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      if (APP.pendingSecSelection) clearSectionPendingSelection();
      return;
    }
    if (!isPointerDown) return;
  });
  document.addEventListener("mousedown", (e) => {
    const pop = document.getElementById("sec-selection-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target)) {
      clearSectionPendingSelection();
    }
  });

  bindDraggableSelectionPopover(document.getElementById("sec-selection-popover"), (left, top) => {
    const rect = APP.pendingSecSelection?.anchorRect;
    if (rect) saveSecPopoverOffset(left - rect.right, top - rect.top);
  });
}
