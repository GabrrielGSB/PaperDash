/* Trilha de Seções: cartões, status, marcações no texto e aprofundamentos (com imagens). */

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

    const key = `${scopeEl.dataset.secId}::${scopeEl.dataset.secHlScope}`;
    const list = byKey.get(key);
    if (!list || !list.length) return;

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
  if (APP.activeTab !== "sections" || !pending || modalOpen) {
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
      class="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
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
  if (APP.activeTab !== "sections" || !APP.currentPaper || !APP.currentUserState) return;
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
  await persistUserState(APP.currentUserState);
  showToast("Trecho marcado.", "success");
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
    await persistUserState(APP.currentUserState);
    applySectionHighlightsToDOM(document.getElementById("main-content"));
    closeModal("sec-highlight-modal");
    showToast("Marcação atualizada.", "success");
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
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  renderSectionSelectionPopover();
  closeModal("sec-highlight-modal");
  showToast("Marcação e comentário salvos.", "success");
}

async function deleteEditingSectionHighlight() {
  if (!APP.editingSecHighlightId || !APP.currentUserState) return;
  const list = APP.currentUserState.section_highlights || [];
  const idx = list.findIndex(h => h.id === APP.editingSecHighlightId);
  if (idx < 0) return;
  list.splice(idx, 1);
  APP.editingSecHighlightId = null;
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  closeModal("sec-highlight-modal");
  showToast("Marcação removida.", "info");
}

function bindSectionHighlightEvents() {
  if (window._secHighlightEventsBound) return;
  window._secHighlightEventsBound = true;
  let isPointerDown = false;
  const main = document.getElementById("main-content");
  if (main) {
    main.addEventListener("mousedown", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    });
    main.addEventListener("touchstart", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    }, { passive: true });
    main.addEventListener("click", (e) => {
      if (APP.activeTab !== "sections") return;
      const mark = e.target.closest("mark.sec-hl-mark[data-sec-hl-id]");
      if (!mark) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      e.stopPropagation();
      openSectionHighlightModal(mark.dataset.secHlId);
    });
  }
  const onRelease = (delay) => {
    if (APP.activeTab !== "sections") return;
    isPointerDown = false;
    setTimeout(captureSectionSelectionForHighlight, delay);
  };
  document.addEventListener("mouseup", () => onRelease(10));
  document.addEventListener("touchend", () => onRelease(60), { passive: true });
  document.addEventListener("touchcancel", () => { isPointerDown = false; });
  document.addEventListener("selectionchange", () => {
    if (APP.activeTab !== "sections") return;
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

function toggleDeepDiveOpen(ddId) {
  const nextOpen = !APP.openDeepDives[ddId];
  APP.openDeepDives[ddId] = nextOpen;
  const wrap = document.getElementById(`dd-collapse-${ddId}`);
  const chev = document.getElementById(`dd-chevron-${ddId}`);
  const btn = document.getElementById(`dd-toggle-btn-${ddId}`);
  if (wrap) wrap.setAttribute("data-open", nextOpen ? "true" : "false");
  if (chev) chev.style.transform = nextOpen ? "rotate(180deg)" : "";
  if (btn) {
    btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    btn.setAttribute("title", nextOpen ? "Recolher" : "Expandir");
    btn.setAttribute("aria-label", nextOpen ? "Recolher" : "Expandir");
  }
  const stackWrap = wrap?.closest(`[data-dd-stack="${ddId}"]`);
  if (stackWrap) {
    const count = Number(stackWrap.dataset.stackCount || 0);
    stackWrap.style.marginBottom = nextOpen ? "0px" : `${count * 5}px`;
    stackWrap.style.marginRight = nextOpen ? "0px" : `${count * 4}px`;
    stackWrap.querySelectorAll(":scope > [data-dd-stack-layer='1']").forEach(layer => {
      layer.style.display = nextOpen ? "none" : "";
    });
  }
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

function buildDeepDiveChildrenMap(deepDives) {
  const list = Array.isArray(deepDives) ? deepDives : [];
  const validIds = new Set(list.map(d => d.id));
  const byParent = new Map();
  byParent.set("", []);
  list.forEach(d => {
    const p = (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(d);
  });
  return byParent;
}

function getDeepDiveDescendantIds(deepDives, rootId) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return visited;
}

function flattenDeepDiveTreeForSelect(deepDives, excludeIds = new Set()) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const out = [];
  const visited = new Set();
  const walk = (parentId, depth) => {
    const list = byParent.get(parentId) || [];
    for (const d of list) {
      if (visited.has(d.id) || excludeIds.has(d.id)) continue;
      visited.add(d.id);
      out.push({ dd: d, depth });
      walk(d.id, depth + 1);
    }
  };
  walk("", 0);
  return out;
}

function countDeepDiveDescendants(byParent, rootId) {
  let count = 0;
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    count++;
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return count;
}

function renderSectionDeepDiveCard(sec, dd, siblings, ddIdx, byParent, depth = 0) {
  const ddOpen = !!APP.openDeepDives[dd.id];
  const children = byParent.get(dd.id) || [];
  const childCount = children.length;
  const totalDescendants = countDeepDiveDescendants(byParent, dd.id);
  const stackCount = Math.min(totalDescendants, 3);
  const canReorder = siblings.length > 1;
  const secIdEsc = escapeHtml(sec.id);
  const ddIdEsc = escapeHtml(dd.id);

  let stackLayers = "";
  for (let k = stackCount; k >= 1; k--) {
    const opacity = (1 - (k - 1) * 0.16).toFixed(2);
    stackLayers += `<div aria-hidden="true" data-dd-stack-layer="1" class="pointer-events-none absolute rounded-xl border border-slate-300/90 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-800/80" style="inset:0; transform:translate(${k * 4}px, ${k * 4}px); z-index:${5 - k}; opacity:${opacity}; ${ddOpen ? "display:none;" : ""}"></div>`;
  }

  const cardInner = `
    <div data-dd-card="${ddIdEsc}" style="position:relative; z-index:10;" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition"
      ${canReorder ? `ondragover="onDeepDiveDragOver(event, '${secIdEsc}')" ondragleave="onDeepDiveDragLeave(event)" ondrop="onDeepDiveDrop(event, '${secIdEsc}', '${ddIdEsc}')"` : ""}>
      <div class="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2"
        ${canReorder ? `draggable="true" ondragstart="onDeepDiveDragStart(event, '${secIdEsc}', '${ddIdEsc}')" ondragend="onDeepDiveDragEnd()"` : ""}>
        <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" class="flex-1 min-w-0 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 py-0.5">
          <span class="truncate">${escapeHtml(dd.title)}</span>
        </button>
        <div class="flex items-center gap-1 shrink-0">
          ${canReorder ? `
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', -1)" ${ddIdx === 0 ? "disabled" : ""} style="${ddIdx === 0 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para cima" aria-label="Mover para cima"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
            </button>
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', 1)" ${ddIdx === siblings.length - 1 ? "disabled" : ""} style="${ddIdx === siblings.length - 1 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para baixo" aria-label="Mover para baixo"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          ` : ""}
          <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', '${ddIdEsc}')" title="Editar aprofundamento" aria-label="Editar aprofundamento"
            class="p-1 rounded-md text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button type="button" onclick="deleteSectionDeepDive('${secIdEsc}', '${ddIdEsc}')" title="Excluir aprofundamento" aria-label="Excluir aprofundamento"
            class="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
          ${totalDescendants > 0 ? `
            <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')"
              title="${totalDescendants} ${totalDescendants === 1 ? 'aprofundamento aninhado' : 'aprofundamentos aninhados'}"
              aria-label="${totalDescendants} filhos"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none bg-brand-100 dark:bg-brand-950/80 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-200/70 dark:hover:bg-brand-900/70 transition">
              +${totalDescendants}
            </button>
          ` : ""}
          <button id="dd-toggle-btn-${ddIdEsc}" type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" title="${ddOpen ? 'Recolher' : 'Expandir'}" aria-label="${ddOpen ? 'Recolher' : 'Expandir'}" aria-expanded="${ddOpen ? 'true' : 'false'}"
            class="p-1 rounded-md text-brand-600 dark:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg id="dd-chevron-${ddIdEsc}" class="w-4 h-4 transition-transform duration-200" style="${ddOpen ? 'transform:rotate(180deg);' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
          </button>
        </div>
      </div>
      <div id="dd-collapse-${ddIdEsc}" class="section-collapse-wrap" data-open="${ddOpen ? 'true' : 'false'}">
        <div class="section-collapse-inner">
          <div data-sec-id="${secIdEsc}" data-sec-hl-scope="dd-${ddIdEsc}" class="p-4 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderDeepDiveContent(dd.content)}</div>
          ${childCount > 0 ? `
            <div class="px-4 pb-5 pt-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
              <div class="flex items-center justify-end gap-2 pl-1">
                <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', null, '${ddIdEsc}')"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 hover:bg-brand-50 dark:hover:bg-brand-950/60 text-slate-600 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-slate-200 dark:border-slate-700 transition">
                  + Novo
                </button>
              </div>
              <div class="pl-3 ml-1 border-l-2 border-brand-300/70 dark:border-brand-700/60 space-y-2.5">
                ${children.map((child, cIdx) => renderSectionDeepDiveCard(sec, child, children, cIdx, byParent, depth + 1)).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    </div>
  `;

  if (stackCount > 0) {
    return `
      <div data-dd-stack="${ddIdEsc}" data-stack-count="${stackCount}" class="relative" style="isolation:isolate; margin-bottom:${ddOpen ? 0 : stackCount * 5}px; margin-right:${ddOpen ? 0 : stackCount * 4}px;">
        ${stackLayers}
        ${cardInner}
      </div>
    `;
  }
  return cardInner;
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
    const st = APP.currentUserState?.section_status?.[sec.id] || "todo";
    const isOpen = APP.openSections[sec.id] !== false;
    const vaultCount = (APP.currentPaper.technical_vault || []).filter(v => v.section_ref === sec.id).length;
    const qaCount = (APP.currentPaper.qa_log || []).filter(q => q.section_ref === sec.id).length;
    const deepDives = sec.deep_dive || [];

    return `
          <div id="section-card-${escapeHtml(sec.id)}" class="section-card-floating rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/70 overflow-hidden">
            <div id="section-header-${escapeHtml(sec.id)}" class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-b from-white via-slate-50/80 to-slate-100/50 dark:from-slate-800/60 dark:via-slate-800/40 dark:to-slate-900/40 border-slate-200/70 dark:border-slate-800 ${isOpen ? 'border-b' : ''}">
              <button id="section-toggle-btn-${escapeHtml(sec.id)}" onclick="toggleSectionOpen('${escapeHtml(sec.id)}')" aria-expanded="${isOpen ? 'true' : 'false'}" class="flex items-center gap-2.5 text-left min-w-0 flex-1">
                <svg id="section-chevron-${escapeHtml(sec.id)}" class="w-4 h-4 text-slate-400 shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(sec.title)}</h3>
              </button>

              <div class="flex flex-wrap items-center gap-2">
                ${sec.page ? `<button onclick="jumpToPdfPage(${Number(sec.page)})" title="Abrir página ${Number(sec.page)} no leitor de PDF" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/40 dark:hover:text-brand-300 transition">p. ${Number(sec.page)}</button>` : ""}
                ${vaultCount ? `<button onclick="jumpToVaultBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition">${vaultCount} item(ns) técnico(s)</button>` : ""}
                ${qaCount ? `<button onclick="jumpToQaBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition">${qaCount} dúvida(s)</button>` : ""}

                <button onclick="openSectionEditModal('${escapeHtml(sec.id)}')" title="Editar texto da seção" aria-label="Editar texto da seção"
                  class="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>

                <select onchange="updateSectionStatus('${escapeHtml(sec.id)}', this.value)" class="px-2.5 py-1 rounded-lg text-xs font-semibold border-0 outline-none cursor-pointer ${statusMap[st].cls}">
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
                      <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Pontos-Chave</div>
                      <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        ${sec.key_points.map((kp, kpIdx) => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-1">•</span><div data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="kp-${kpIdx}" class="board-md min-w-0 flex-1">${renderSectionText(kp)}</div></li>`).join("")}
                      </ul>
                    </div>
                  ` : ""}

                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Aprofundamentos (${deepDives.length})</span>
                      <button type="button" onclick="openDeepDiveEditModal('${escapeHtml(sec.id)}', null)"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                        <span>Novo</span>
                      </button>
                    </div>
                    ${(() => {
      if (!deepDives.length) {
        return `<div class="text-xs text-slate-400 italic">Nenhum aprofundamento ainda. Clique em "+ Novo" ou use um patch no chat para adicionar detalhes desta seção.</div>`;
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
  await persistUserState(APP.currentUserState);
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

// Resumo e pontos-chave em Markdown. Sem as quebras de linha entre as tags, que contariam como texto
// e deslocariam os grifos já salvos (eles são guardados por posição).
function renderSectionText(text) {
  return renderDeepDiveContent(text).replace(/>\n+</g, "><").trim();
}

function updateSectionEditPreview() {
  const previewEl = document.getElementById("section-edit-preview");
  if (!previewEl) return;
  const summary = document.getElementById("section-edit-summary")?.value || "";
  const rawPoints = document.getElementById("section-edit-keypoints")?.value || "";
  const points = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!summary.trim() && !points.length) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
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

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição da seção no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("section-edit-modal");
  APP.editingSectionId = null;
  renderActiveModule();
  showToast("Texto da seção atualizado.", "success");
}

let _ddPreviewTimer = null;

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
  APP._ddAutoSaveTimer = setInterval(() => {
    const modalEl = document.getElementById("deep-dive-edit-modal");
    if (!modalEl || modalEl.classList.contains("hidden")) {
      clearInterval(APP._ddAutoSaveTimer);
      APP._ddAutoSaveTimer = null;
      if (APP._ddDirtySinceOpen) {
        APP._ddDirtySinceOpen = false;
        renderActiveModule();
      }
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
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = renderDeepDiveContent(content);
  hydrateMarkdownAssets(previewEl);
}

function resetDeepDiveImageDraft() {
  APP._ddImgDraft = {
    items: [],
    sizePct: 60,
    sizeEdited: false,
    align: "center",
    layout: "stack",
    urlInput: ""
  };
}

function openDeepDiveImageModal() {
  resetDeepDiveImageDraft();
  renderDeepDiveImageModal();
  openModal("dd-image-modal");
}

function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Erro ao ler imagem."));
    reader.readAsDataURL(file);
  });
}

async function handleDeepDiveImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith("image/"));
  if (!files.length) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();

  for (const file of files) {
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const baseName = String(file.name || "Imagem").replace(/\.[^.]+$/, "");
      APP._ddImgDraft.items.push({
        id: `ddimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        alt: baseName || "Imagem",
        dataUrl,
        externalUrl: null,
        mime: file.type || "image/png"
      });
    } catch (err) {
      console.warn("Erro ao carregar imagem:", err);
    }
  }

  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function addDeepDiveImageUrl() {
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const inp = document.getElementById("dd-img-url-input");
  const url = (inp?.value || "").trim();
  if (!url) {
    showToast("Informe uma URL de imagem válida.", "info");
    inp?.focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    showToast("A URL precisa começar com http:// ou https://.", "error");
    inp?.focus();
    return;
  }
  APP._ddImgDraft.items.push({
    id: `ddurl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    alt: "Imagem",
    dataUrl: url,
    externalUrl: url,
    mime: ""
  });
  APP._ddImgDraft.urlInput = "";
  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function removeDeepDiveImageDraftItem(idx) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.items.splice(idx, 1);
  renderDeepDiveImageModal();
}

function updateDeepDiveImageAlt(idx, val) {
  if (!APP._ddImgDraft?.items?.[idx]) return;
  APP._ddImgDraft.items[idx].alt = val;
}

function setDeepDiveImageLayout(layout) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.layout = layout === "row" ? "row" : "stack";
  if (APP._ddImgDraft.layout === "row" && APP._ddImgDraft.items.length >= 2 && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function setDeepDiveImageAlign(align) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.align = ["left", "center", "right"].includes(align) ? align : "center";
  renderDeepDiveImageModal();
}

function setDeepDiveImageSize(pct, fromSlider = false) {
  if (!APP._ddImgDraft) return;
  const clamped = Math.max(15, Math.min(100, Math.round(Number(pct) || 60)));
  APP._ddImgDraft.sizePct = clamped;
  APP._ddImgDraft.sizeEdited = true;
  if (fromSlider) {
    const lbl = document.getElementById("dd-img-size-label");
    if (lbl) lbl.textContent = `${clamped}%`;
    const preview = document.getElementById("dd-img-live-preview");
    if (preview) {
      preview.querySelectorAll("img").forEach(img => { img.style.width = `${clamped}%`; });
    }
    return;
  }
  renderDeepDiveImageModal();
}

function renderDeepDiveImageModal() {
  const body = document.getElementById("dd-image-modal-body");
  if (!body) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const d = APP._ddImgDraft;
  const isRow = d.layout === "row" && d.items.length > 1;
  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");

  const presets = [
    { label: "Pequena (25%)", val: 25 },
    { label: "Média (50%)", val: 50 },
    { label: "Grande (75%)", val: 75 },
    { label: "Total (100%)", val: 100 }
  ];

  const previewInner = d.items.length
    ? (isRow
      ? `<div class="dd-img-row ${alignClass}">${d.items.map(it => `<img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" />`).join("")}</div>`
      : d.items.map(it => `<div class="dd-img-wrap ${alignClass}"><img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" /></div>`).join(""))
    : `<div class="py-5 text-center text-xs text-slate-400 italic">Adicione uma ou mais imagens acima para visualizar como ficará no texto.</div>`;

  body.innerHTML = `
    <input id="dd-img-file-input" type="file" accept="image/*" multiple class="hidden"
      onchange="handleDeepDiveImageFiles(this.files); this.value='';" />

    <div
      ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40');"
      ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40');"
      ondrop="event.preventDefault(); this.classList.remove('border-brand-500','bg-brand-50/40'); handleDeepDiveImageFiles(event.dataTransfer?.files);"
      class="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 text-center space-y-2 transition">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onclick="document.getElementById('dd-img-file-input')?.click()"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Escolher imagem(ns)</span>
        </button>
      </div>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        Selecione uma ou várias imagens, arraste aqui ou cole com <strong>Ctrl+V</strong>.
      </p>
      <div class="flex items-center gap-2 pt-1 max-w-md mx-auto">
        <input id="dd-img-url-input" type="url" value="${escapeHtml(d.urlInput || '')}"
          placeholder="Ou cole uma URL (https://...)"
          oninput="if(APP._ddImgDraft) APP._ddImgDraft.urlInput=this.value;"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addDeepDiveImageUrl();}"
          class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
        <button type="button" onclick="addDeepDiveImageUrl()"
          class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition shrink-0">
          + URL
        </button>
      </div>
    </div>

    ${d.items.length ? `
      <div class="space-y-1.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Imagens selecionadas (${d.items.length})
        </div>
        <div class="space-y-1.5 max-h-36 overflow-y-auto pr-1">
          ${d.items.map((it, idx) => `
            <div class="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <img src="${escapeHtml(it.dataUrl)}" alt="" class="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900" />
              <input type="text" value="${escapeHtml(it.alt || '')}" placeholder="Descrição / texto alternativo"
                oninput="updateDeepDiveImageAlt(${idx}, this.value)"
                class="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
              <button type="button" onclick="removeDeepDiveImageDraftItem(${idx})" title="Remover imagem"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Posição no texto</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${[
      { id: "left", label: "Esquerda" },
      { id: "center", label: "Centro" },
      { id: "right", label: "Direita" }
    ].map(p => `
            <button type="button" onclick="setDeepDiveImageAlign('${p.id}')"
              class="px-2 py-1.5 rounded-lg text-xs font-semibold border transition ${d.align === p.id
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
              ${p.label}
            </button>
          `).join("")}
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Disposição</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" onclick="setDeepDiveImageLayout('stack')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'stack'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Empilhadas
          </button>
          <button type="button" onclick="setDeepDiveImageLayout('row')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'row'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Lado a lado
          </button>
        </div>
      </div>
    </div>

    <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tamanho ${d.layout === "row" && d.items.length > 1 ? "de cada imagem na linha" : "no texto"}</span>
        <span id="dd-img-size-label" class="text-xs font-bold tabular-nums text-brand-600 dark:text-brand-400">${d.sizePct}%</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${presets.map(pr => `
          <button type="button" onclick="setDeepDiveImageSize(${pr.val})"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${d.sizePct === pr.val
          ? 'bg-brand-600 text-white border-brand-600'
          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            ${pr.label}
          </button>
        `).join("")}
      </div>
      <input type="range" min="15" max="100" step="1" value="${d.sizePct}"
        oninput="setDeepDiveImageSize(this.value, true)"
        class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
    </div>

    <div class="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Pré-visualização</div>
      <div id="dd-img-live-preview" class="board-md text-xs text-slate-600 dark:text-slate-300">${previewInner}</div>
    </div>
  `;
}

async function insertImagesIntoDeepDiveEditor() {
  const d = APP._ddImgDraft;
  if (!d || !d.items.length) {
    showToast("Carregue pelo menos uma imagem antes de inserir.", "info");
    return;
  }

  const resolvedTags = [];
  for (const item of d.items) {
    let src = "";
    if (item.externalUrl) {
      src = item.externalUrl;
    } else if (item.dataUrl) {
      const assetId = item.id;
      try {
        await ImageStore.save(assetId, item.dataUrl, item.mime || "image/png");
      } catch (err) {
        console.warn("Aviso ao salvar imagem do aprofundamento no IndexedDB:", err);
      }
      src = `pd-asset://${assetId}`;
    }
    if (!src) continue;
    const altSafe = escapeHtml(item.alt || "Imagem");
    resolvedTags.push(`<img src="${escapeHtml(src)}" alt="${altSafe}" style="width: ${d.sizePct}%;" />`);
  }

  if (!resolvedTags.length) return;

  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");
  let snippet = "";
  if (d.layout === "row" && resolvedTags.length > 1) {
    snippet = `<div class="dd-img-row ${alignClass}">\n  ${resolvedTags.join("\n  ")}\n</div>`;
  } else {
    snippet = resolvedTags.map(tag => `<div class="dd-img-wrap ${alignClass}">${tag}</div>`).join("\n");
  }

  closeModal("dd-image-modal");
  insertTextInDeepDiveEditor(`\n\n${snippet}\n\n`);
  const previewEl = document.getElementById("dd-edit-preview");
  if (previewEl) hydrateMarkdownAssets(previewEl);
}

function bindDeepDiveImageShortcuts() {
  if (window._ddImgShortcutsBound) return;
  window._ddImgShortcutsBound = true;

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "m") {
      const imgModal = document.getElementById("dd-image-modal");
      const ddModal = document.getElementById("deep-dive-edit-modal");
      if (imgModal && !imgModal.classList.contains("hidden")) {
        e.preventDefault();
        return;
      }
      if (ddModal && !ddModal.classList.contains("hidden")) {
        e.preventDefault();
        openDeepDiveImageModal();
        return;
      }
      if (APP.activeTab === "sections" && APP.currentPaper) {
        const anyModalOpen = Array.from(document.querySelectorAll('[id$="-modal"]')).some(el => !el.classList.contains("hidden"));
        if (anyModalOpen) return;
        e.preventDefault();
        let targetSec = null;
        let targetDd = null;
        for (const sec of (APP.currentPaper.sections || [])) {
          for (const dd of (sec.deep_dive || [])) {
            if (APP.openDeepDives?.[dd.id]) {
              targetSec = sec;
              targetDd = dd;
              break;
            }
          }
          if (targetDd) break;
        }
        if (targetSec && targetDd) {
          openDeepDiveEditModal(targetSec.id, targetDd.id);
          openDeepDiveImageModal();
        } else {
          showToast("Abra ou edite um aprofundamento para inserir imagens com Ctrl+M.", "info");
        }
      }
    }
  });

  document.addEventListener("paste", (e) => {
    const imgModal = document.getElementById("dd-image-modal");
    if (!imgModal || imgModal.classList.contains("hidden")) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items
      .filter(it => it.type && it.type.startsWith("image/"))
      .map(it => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length) {
      e.preventDefault();
      handleDeepDiveImageFiles(imgFiles);
    }
  });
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

  if (changed && DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar aprofundamento no IndexedDB:", err);
      if (!isAutoSave) showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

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
  showToast("Aprofundamento salvo.", "success");
}

async function executeDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;

  const toRemove = getDeepDiveDescendantIds(sec.deep_dive, ddId);
  toRemove.add(ddId);
  sec.deep_dive = sec.deep_dive.filter(d => !toRemove.has(d.id));
  toRemove.forEach(id => { delete APP.openDeepDives[id]; });

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir aprofundamento no IndexedDB:", err);
      showToast("Excluído em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  if (fromModal) {
    closeModal("deep-dive-edit-modal");
    APP.editingDeepDiveSecId = null;
    APP.editingDeepDiveId = null;
  }
  renderActiveModule();
  showToast(toRemove.size > 1 ? `Aprofundamento e ${toRemove.size - 1} filho(s) excluídos.` : "Aprofundamento excluído.", "info");
}

function promptDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const target = sec.deep_dive.find(d => d.id === ddId);
  if (!target) return;
  const descCount = getDeepDiveDescendantIds(sec.deep_dive, ddId).size;

  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = descCount > 0
      ? `Tem certeza que deseja excluir "${target.title || ddId}" e seus ${descCount} aprofundamento(s) filho(s)?`
      : `Tem certeza que deseja excluir "${target.title || ddId}"?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteSectionDeepDive(secId, ddId, fromModal);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteSectionDeepDive(secId, ddId, fromModal);
  }
}

function deleteSectionDeepDive(secId, ddId) {
  promptDeleteSectionDeepDive(secId, ddId, false);
}

function deleteCurrentDeepDiveFromModal() {
  if (!APP.editingDeepDiveSecId || !APP.editingDeepDiveId) return;
  promptDeleteSectionDeepDive(APP.editingDeepDiveSecId, APP.editingDeepDiveId, true);
}

function captureDeepDivePositions(secId) {
  const map = new Map();
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return map;
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    map.set(el.dataset.ddCard, el.getBoundingClientRect().top);
  });
  return map;
}

function animateDeepDiveReorder(secId, prevTops, movedDdId) {
  if (!prevTops || !prevTops.size) return;
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return;
  const animated = [];
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    const id = el.dataset.ddCard;
    const prevTop = prevTops.get(id);
    if (prevTop === undefined) return;
    const dy = prevTop - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    if (id === movedDdId) {
      el.style.position = "relative";
      el.style.zIndex = "5";
    }
    animated.push(el);
  });
  if (!animated.length) return;
  void secCard.offsetHeight;
  requestAnimationFrame(() => {
    animated.forEach(el => {
      el.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translateY(0)";
      const cleanup = () => {
        el.style.transition = "";
        el.style.transform = "";
        el.style.position = "";
        el.style.zIndex = "";
      };
      el.addEventListener("transitionend", cleanup, { once: true });
      setTimeout(cleanup, 320);
    });
  });
}

async function moveSectionDeepDive(secId, ddId, delta) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive) || sec.deep_dive.length < 2) return;
  const validIds = new Set(sec.deep_dive.map(d => d.id));
  const normParent = (d) => (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
  const curItem = sec.deep_dive.find(d => d.id === ddId);
  if (!curItem) return;
  const parentKey = normParent(curItem);
  const siblings = sec.deep_dive.filter(d => normParent(d) === parentKey);
  const sibIdx = siblings.findIndex(d => d.id === ddId);
  const nextSibIdx = sibIdx + delta;
  if (sibIdx < 0 || nextSibIdx < 0 || nextSibIdx >= siblings.length) return;

  const otherId = siblings[nextSibIdx].id;
  const idxA = sec.deep_dive.findIndex(d => d.id === ddId);
  const idxB = sec.deep_dive.findIndex(d => d.id === otherId);
  if (idxA < 0 || idxB < 0) return;

  const prevTops = captureDeepDivePositions(secId);
  const tmp = sec.deep_dive[idxA];
  sec.deep_dive[idxA] = sec.deep_dive[idxB];
  sec.deep_dive[idxB] = tmp;

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar ordem dos aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragStart(e, secId, ddId) {
  e.stopPropagation();
  APP._draggingDeepDive = { secId, ddId };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ddId);
  }
}

function onDeepDiveDragOver(e, secId) {
  if (!APP._draggingDeepDive || APP._draggingDeepDive.secId !== secId) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  e.currentTarget.classList.add("ring-2", "ring-brand-500");
}

function onDeepDiveDragLeave(e) {
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
}

async function onDeepDiveDrop(e, secId, targetDdId) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
  const drag = APP._draggingDeepDive;
  APP._draggingDeepDive = null;
  if (!drag || drag.secId !== secId || drag.ddId === targetDdId) return;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const fromIdx = sec.deep_dive.findIndex(d => d.id === drag.ddId);
  const toIdx = sec.deep_dive.findIndex(d => d.id === targetDdId);
  if (fromIdx < 0 || toIdx < 0) return;
  const fromParent = sec.deep_dive[fromIdx].parentId || "";
  const toParent = sec.deep_dive[toIdx].parentId || "";
  if (fromParent !== toParent) return;

  const prevTops = captureDeepDivePositions(secId);
  const [item] = sec.deep_dive.splice(fromIdx, 1);
  sec.deep_dive.splice(toIdx, 0, item);

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, drag.ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao reordenar aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragEnd() {
  APP._draggingDeepDive = null;
}
