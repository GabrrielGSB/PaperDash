/* Aprofundamentos de uma seção: a árvore, o cartão, abrir e fechar, excluir e mudar a ordem. */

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
              class="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
            </button>
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', 1)" ${ddIdx === siblings.length - 1 ? "disabled" : ""} style="${ddIdx === siblings.length - 1 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para baixo" aria-label="Mover para baixo"
              class="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          ` : ""}
          <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', '${ddIdEsc}')" title="Editar aprofundamento" aria-label="Editar aprofundamento"
            class="p-1 rounded-md text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button type="button" onclick="deleteSectionDeepDive('${secIdEsc}', '${ddIdEsc}')" title="Excluir aprofundamento" aria-label="Excluir aprofundamento"
            class="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition">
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
