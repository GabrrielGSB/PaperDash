/* Cabeçalho: título e subtítulo editáveis, progresso de leitura, botões do topo (ordem, soltos, ocultos) e recolher. */

function isHeaderActionEnabled(key) {
  try {
    return localStorage.getItem(`paperdash-show-header-${key}`) !== "0";
  } catch (e) {
    return true;
  }
}

// Botões do menu superior que só precisam aparecer ou sumir.
const HEADER_HIDEABLE = [
  { key: "themebtn", btnId: "header-theme-btn", label: "Botão de tema", icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>' },
  { key: "perf", btnId: "header-perf-btn", label: "Desempenho", icon: '<path d="M3.5 17a8.5 8.5 0 1 1 17 0M12 17l4-6"/>' },
  { key: "tutorial", btnId: "header-tutorial-btn", label: "Tutorial", icon: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/>' },
  { key: "gdrive", btnId: "header-gdrive-btn", label: "Backup em pasta", icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17v-6M9.500 13.500L12 11l2.500 2.500"/>' },
  { key: "backup", btnId: "backup-btn", label: "Exportar backup", icon: '<path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>' },
  { key: "import", btnId: "header-import-btn", label: "Importar ou mesclar JSON", icon: '<path d="M12 5v14m7-7H5"/>' },
  { key: "library", btnId: "header-library-btn", label: "Biblioteca Local", icon: '<path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.500 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.500 18s3.332.477 4.500 1.253m0-13C13.168 5.477 14.754 5 16.500 5c1.747 0 3.332.477 4.500 1.253v13C19.832 18.477 18.247 18 16.500 18c-1.746 0-3.332.477-4.500 1.253"/>' }
];

// Janela de desempenho: o arquivo só é carregado no primeiro uso, para não pesar em quem não a abre
function togglePerfMonitor() {
  const open = () => window.PerfMonitor.toggle();
  if (window.PerfMonitor) return open();
  loadScriptOnce("./js/modulos/desempenho/perf-monitor.js").then(open).catch(() => showToast("Não foi possível abrir a janela de desempenho.", "error"));
}

function applyHeaderActionsVisibility() {
  HEADER_HIDEABLE.forEach(({ key, btnId }) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const show = isHeaderActionEnabled(key);
    btn.classList.toggle("hidden", !show);
    btn.style.display = show ? "" : "none";
  });
  const musicWrap = document.getElementById("header-music-wrap");
  if (musicWrap) {
    const showMusic = isHeaderActionEnabled("music");
    musicWrap.classList.toggle("hidden", !showMusic);
    musicWrap.style.display = showMusic ? "" : "none";
    if (!showMusic) {
      document.getElementById("music-player-popover")?.classList.add("hidden");
    }
  }
  const pdfBtn = document.getElementById("header-pdf-btn");
  if (pdfBtn) {
    const showPdf = isHeaderActionEnabled("pdf");
    pdfBtn.classList.toggle("hidden", !showPdf);
    pdfBtn.style.display = showPdf ? "" : "none";
  }
}

function toggleHeaderActionVisibility(key) {
  const next = !isHeaderActionEnabled(key);
  try {
    localStorage.setItem(`paperdash-show-header-${key}`, next ? "1" : "0");
  } catch (e) { }
  applyHeaderActionsVisibility();
  renderAppSettingsOptions();
}

function setProgressVisuals(leadPct, darkPct, displayPct, understood, total) {
  const secLead = document.getElementById("sections-progress-lead");
  const secBar = document.getElementById("sections-progress-bar");
  const secText = document.getElementById("sections-progress-text");
  if (secLead) secLead.style.width = `${leadPct.toFixed(2)}%`;
  if (secBar) secBar.style.width = `${darkPct.toFixed(2)}%`;
  if (secText) secText.textContent = `${Math.round(displayPct)}% (${understood}/${total})`;
  // O círculo do cartão de progresso da Visão Geral
  const ringLead = document.getElementById("sections-ring-lead");
  const ringBar = document.getElementById("sections-ring-bar");
  const ringText = document.getElementById("sections-ring-text");
  if (ringLead) ringLead.style.strokeDashoffset = 100 - leadPct;
  if (ringBar) ringBar.style.strokeDashoffset = 100 - darkPct;
  if (ringText) ringText.textContent = `${Math.round(displayPct)}%`;
}

function animateReadingProgress(paperId, targetPct, understood, total) {
  const anim = APP.progressAnim;
  const isNewPaper = anim.paperId !== paperId;
  anim.understood = understood;
  anim.total = total;

  if (isNewPaper) {
    if (anim.rafId) cancelAnimationFrame(anim.rafId);
    anim.rafId = null;
    anim.paperId = paperId;
    anim.currentPct = 0;
    anim.leadPct = 0;
    anim.targetPct = 0;
    setProgressVisuals(0, 0, 0, anim.understood, anim.total);
  }

  if (!isNewPaper && anim.targetPct === targetPct) {
    if (!anim.rafId) {
      setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    }
    return;
  }

  if (anim.rafId) cancelAnimationFrame(anim.rafId);
  anim.targetPct = targetPct;

  const startDark = anim.currentPct;
  const startLead = anim.leadPct;
  const startText = anim.currentPct;

  if (startDark === targetPct && startLead === targetPct) {
    anim.rafId = null;
    setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    return;
  }

  const durationMs = 1000;
  const startTime = performance.now();
  const increasing = targetPct >= startDark;
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOutCubic = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  const step = (now) => {
    const elapsed = now - startTime;
    const t = Math.min(1, Math.max(0, elapsed / durationMs));

    const fastProgress = easeOutCubic(Math.min(1, t / 0.55));
    const delayedT = Math.max(0, Math.min(1, (t - 0.14) / 0.86));
    const followProgress = easeInOutCubic(delayedT);
    const textProgress = easeInOutCubic(t);

    const nextLead = increasing
      ? startLead + (targetPct - startLead) * fastProgress
      : startLead + (targetPct - startLead) * followProgress;

    const nextDark = increasing
      ? startDark + (targetPct - startDark) * followProgress
      : startDark + (targetPct - startDark) * fastProgress;

    const nextText = startText + (targetPct - startText) * textProgress;

    anim.leadPct = nextLead;
    anim.currentPct = nextDark;
    setProgressVisuals(nextLead, nextDark, nextText, anim.understood, anim.total);

    if (t < 1) {
      anim.rafId = requestAnimationFrame(step);
    } else {
      anim.rafId = null;
      anim.leadPct = targetPct;
      anim.currentPct = targetPct;
      setProgressVisuals(targetPct, targetPct, targetPct, anim.understood, anim.total);
    }
  };

  anim.rafId = requestAnimationFrame(step);
}

function getHeaderMetaDisplayText(p) {
  if (!p) return "Espaço vazio — importe um JSON ou clique em Tutorial";
  if (typeof p.meta?.subtitle === "string" && p.meta.subtitle.trim()) {
    return p.meta.subtitle.trim();
  }
  const authors = (p.meta?.authors || []).join(", ");
  const venueYear = [p.meta?.venue, p.meta?.year].filter(Boolean).join(" • ");
  return [authors, venueYear].filter(Boolean).join(" — ");
}

// O nome do arquivo aberto é o nome da aba do navegador
function syncPageTitle() {
  const p = APP.currentPaper;
  document.title = String(p?.meta?.title || p?.paper_id || "").trim() || "PaperDash";
}

function renderHeader() {
  const p = APP.currentPaper;
  syncPageTitle();
  const titleEl = document.getElementById("header-paper-title");
  const titleInput = document.getElementById("header-paper-title-input");
  const metaEl = document.getElementById("header-paper-meta");
  const metaInput = document.getElementById("header-paper-meta-input");
  if (titleInput && !titleInput.classList.contains("hidden")) {
    titleInput.classList.add("hidden");
  }
  if (titleEl) titleEl.classList.remove("hidden");
  if (metaInput && !metaInput.classList.contains("hidden")) {
    metaInput.classList.add("hidden");
  }
  if (metaEl) metaEl.classList.remove("hidden");

  if (!p) {
    if (titleEl) {
      titleEl.textContent = "PaperDash";
      titleEl.removeAttribute("title");
      titleEl.style.cursor = "";
    }
    if (metaEl) {
      metaEl.textContent = "Espaço vazio — importe um JSON ou clique em Tutorial";
      metaEl.removeAttribute("title");
      metaEl.style.cursor = "";
    }
    if (APP.progressAnim.rafId) cancelAnimationFrame(APP.progressAnim.rafId);
    APP.progressAnim = { rafId: null, paperId: null, currentPct: 0, leadPct: 0, targetPct: 0, understood: 0, total: 0 };
    setProgressVisuals(0, 0, 0, 0, 0);
    return;
  }

  if (titleEl) {
    titleEl.textContent = p.meta?.title || p.paper_id;
    titleEl.title = "Duplo clique para editar o título";
    titleEl.style.cursor = "text";
  }
  if (metaEl) {
    metaEl.textContent = getHeaderMetaDisplayText(p);
    metaEl.title = "Duplo clique para editar o subtítulo";
    metaEl.style.cursor = "text";
  }

  const sections = p.sections || [];
  const st = APP.currentUserState?.section_status || {};
  const understood = sections.filter(s => st[s.id] === "understood").length;
  const pct = sections.length ? Math.round((understood / sections.length) * 100) : 0;
  animateReadingProgress(p.paper_id, pct, understood, sections.length);
}

let _headerTitleEditGuard = false;

function beginHeaderTitleEdit() {
  if (!APP.currentPaper) return;
  const titleEl = document.getElementById("header-paper-title");
  const inputEl = document.getElementById("header-paper-title-input");
  if (!titleEl || !inputEl) return;
  _headerTitleEditGuard = false;
  inputEl.value = APP.currentPaper.meta?.title || APP.currentPaper.paper_id || "";
  titleEl.classList.add("hidden");
  inputEl.classList.remove("hidden");
  inputEl.focus();
  inputEl.select();
}

function finishHeaderTitleEdit(restoreOnly = false) {
  const titleEl = document.getElementById("header-paper-title");
  const inputEl = document.getElementById("header-paper-title-input");
  if (!titleEl || !inputEl) return;
  inputEl.classList.add("hidden");
  titleEl.classList.remove("hidden");
  if (restoreOnly && APP.currentPaper) {
    titleEl.textContent = APP.currentPaper.meta?.title || APP.currentPaper.paper_id;
  }
}

function onHeaderTitleKeyDown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    _headerTitleEditGuard = true;
    commitHeaderTitleEdit();
  } else if (e.key === "Escape") {
    e.preventDefault();
    _headerTitleEditGuard = true;
    finishHeaderTitleEdit(true);
  }
}

function onHeaderTitleBlur() {
  if (_headerTitleEditGuard) {
    _headerTitleEditGuard = false;
    return;
  }
  commitHeaderTitleEdit();
}

async function commitHeaderTitleEdit() {
  const p = APP.currentPaper;
  const inputEl = document.getElementById("header-paper-title-input");
  if (!p || !inputEl || inputEl.classList.contains("hidden")) {
    finishHeaderTitleEdit(true);
    return;
  }
  const newTitle = inputEl.value.trim();
  const prevTitle = p.meta?.title || p.paper_id;
  if (!newTitle) {
    finishHeaderTitleEdit(true);
    showToast("O título não pode ficar vazio.", "error");
    return;
  }
  if (newTitle === prevTitle) {
    finishHeaderTitleEdit(true);
    return;
  }
  if (!p.meta || typeof p.meta !== "object") p.meta = {};
  p.meta.title = newTitle;
  finishHeaderTitleEdit(false);
  document.getElementById("header-paper-title").textContent = newTitle;
  syncPageTitle();
  if (DB.available) {
    try {
      await DB.savePaper(p);
    } catch (err) {
      console.warn("Erro ao salvar título no IndexedDB:", err);
      showToast("Título atualizado em memória (erro ao gravar no IndexedDB).", "info");
      return;
    }
  }
  showToast("Título atualizado.", "success");
}

let _headerMetaEditGuard = false;

function beginHeaderMetaEdit() {
  if (!APP.currentPaper) return;
  const metaEl = document.getElementById("header-paper-meta");
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!metaEl || !inputEl) return;
  _headerMetaEditGuard = false;
  inputEl.value = getHeaderMetaDisplayText(APP.currentPaper);
  metaEl.classList.add("hidden");
  inputEl.classList.remove("hidden");
  inputEl.focus();
  inputEl.select();
}

function finishHeaderMetaEdit(restoreOnly = false) {
  const metaEl = document.getElementById("header-paper-meta");
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!metaEl || !inputEl) return;
  inputEl.classList.add("hidden");
  metaEl.classList.remove("hidden");
  if (restoreOnly && APP.currentPaper) {
    metaEl.textContent = getHeaderMetaDisplayText(APP.currentPaper);
  }
}

function onHeaderMetaKeyDown(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    _headerMetaEditGuard = true;
    commitHeaderMetaEdit();
  } else if (e.key === "Escape") {
    e.preventDefault();
    _headerMetaEditGuard = true;
    finishHeaderMetaEdit(true);
  }
}

function onHeaderMetaBlur() {
  if (_headerMetaEditGuard) {
    _headerMetaEditGuard = false;
    return;
  }
  commitHeaderMetaEdit();
}

async function commitHeaderMetaEdit() {
  const p = APP.currentPaper;
  const inputEl = document.getElementById("header-paper-meta-input");
  if (!p || !inputEl || inputEl.classList.contains("hidden")) {
    finishHeaderMetaEdit(true);
    return;
  }
  const newSubtitle = inputEl.value.trim();
  const prevSubtitle = getHeaderMetaDisplayText(p);
  if (!newSubtitle) {
    finishHeaderMetaEdit(true);
    showToast("O subtítulo não pode ficar vazio.", "error");
    return;
  }
  if (newSubtitle === prevSubtitle) {
    finishHeaderMetaEdit(true);
    return;
  }
  if (!p.meta || typeof p.meta !== "object") p.meta = {};
  p.meta.subtitle = newSubtitle;
  finishHeaderMetaEdit(false);
  document.getElementById("header-paper-meta").textContent = newSubtitle;
  if (DB.available) {
    try {
      await DB.savePaper(p);
    } catch (err) {
      console.warn("Erro ao salvar subtítulo no IndexedDB:", err);
      showToast("Subtítulo atualizado em memória (erro ao gravar no IndexedDB).", "info");
      return;
    }
  }
  showToast("Subtítulo atualizado.", "success");
}

function applyHeaderActionsOrder() {
  const bar = document.getElementById("header-actions-bar");
  if (!bar) return;
  let order = [];
  try {
    order = JSON.parse(localStorage.getItem("paperdash-header-actions-order") || "[]");
  } catch (e) { order = []; }
  if (!Array.isArray(order) || !order.length) return;
  const items = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]"));
  const map = new Map(items.map(el => [el.dataset.headerActionId, el]));
  order.forEach(id => {
    const el = map.get(id);
    if (el) {
      bar.appendChild(el);
      map.delete(id);
    }
  });
  map.forEach(el => bar.appendChild(el));
}

// Botões do topo soltos pela página: id -> posição como fração da janela, para continuarem na tela ao redimensionar.
function getHeaderFloatPositions() {
  try {
    return JSON.parse(localStorage.getItem("paperdash-header-actions-float") || "{}") || {};
  } catch (e) {
    return {};
  }
}

function saveHeaderFloatPosition(id, pos) {
  const all = getHeaderFloatPositions();
  if (pos) all[id] = pos;
  else delete all[id];
  try {
    localStorage.setItem("paperdash-header-actions-float", JSON.stringify(all));
  } catch (e) { }
}

function placeFloatingHeaderAction(el, pos) {
  el.classList.add("header-floating");
  if (el.parentElement !== document.body) document.body.appendChild(el);
  const free = (size, total) => Math.max(0, total - size - 8);
  const clamp = v => Math.min(1, Math.max(0, Number(v) || 0));
  el.style.left = `${Math.round(4 + clamp(pos.x) * free(el.offsetWidth || 40, window.innerWidth))}px`;
  el.style.top = `${Math.round(4 + clamp(pos.y) * free(el.offsetHeight || 40, window.innerHeight))}px`;
}

function applyHeaderFloatingActions() {
  Object.entries(getHeaderFloatPositions()).forEach(([id, pos]) => {
    const el = document.querySelector(`[data-header-action-id="${CSS.escape(id)}"]`);
    if (el) placeFloatingHeaderAction(el, pos);
  });
}

// O player abre centralizado logo abaixo do botão. Perto de uma borda ele se alinha à lateral do botão,
// e quando não cabe embaixo vai para cima ou para o lado: nunca cobre o botão.
function placeMusicPopover() {
  const pop = document.getElementById("music-player-popover");
  const button = document.getElementById("header-music-btn");
  if (!pop || !button || !pop.offsetWidth) return;
  const r = button.getBoundingClientRect();
  const gap = 8;
  const edge = 8;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const w = pop.offsetWidth;
  const h = pop.scrollHeight + pop.offsetHeight - pop.clientHeight; // altura do conteúdo com a borda, mesmo que já esteja limitada
  const clamp = (v, max) => Math.max(edge, Math.min(max, v));
  const centered = () => {
    let left = r.left + r.width / 2 - w / 2;
    if (left + w > vw - edge) left = r.right - w;
    else if (left < edge) left = r.left;
    return clamp(left, vw - w - edge);
  };
  const below = vh - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  const besideRight = vw - r.right - gap - edge >= w;
  const besideLeft = r.left - gap - edge >= w;
  let left;
  let top;
  let maxHeight = "";
  if (h <= below) {
    left = centered();
    top = r.bottom + gap;
  } else if (h <= above) {
    left = centered();
    top = r.top - gap - h;
  } else if (besideRight || besideLeft) {
    const height = Math.min(h, vh - edge * 2);
    left = besideRight ? r.right + gap : r.left - gap - w;
    top = clamp(r.top + r.height / 2 - height / 2, vh - height - edge);
    if (height < h) maxHeight = `${height}px`;
  } else {
    // janela pequena: usa o lado com mais espaço e rola o conteúdo
    const height = Math.max(120, Math.max(below, above));
    left = centered();
    top = below >= above ? r.bottom + gap : r.top - gap - height;
    maxHeight = `${height}px`;
  }
  Object.assign(pop.style, {
    right: "auto",
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    maxHeight,
    overflowY: maxHeight ? "auto" : ""
  });
}

function initHeaderActionsDrag() {
  if (window._headerActionsDragBound) return;
  window._headerActionsDragBound = true;
  let state = null;
  let suppressClickUntil = 0;

  const ACTION = "#header-actions-bar > [data-header-action-id], .header-floating[data-header-action-id]";

  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest("#header-actions-bar, .header-floating")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.target.closest("#header-music-btn")) requestAnimationFrame(placeMusicPopover);
  }, true);

  // a lista de músicas muda a altura do player; ele se reposiciona junto
  const musicPop = document.getElementById("music-player-popover");
  if (musicPop && window.ResizeObserver) {
    const observer = new ResizeObserver(() => placeMusicPopover());
    observer.observe(musicPop);
    new MutationObserver(() => placeMusicPopover()).observe(musicPop, { childList: true, subtree: true });
  }

  window.addEventListener("resize", () => {
    applyHeaderFloatingActions();
    placeMusicPopover();
  });

  // Área que "puxa" o botão de volta: o menu superior, do lado dos botões.
  const nearHeader = (x, y) => {
    const header = document.getElementById("app-header");
    const bar = document.getElementById("header-actions-bar");
    if (!header || !bar || header.dataset.collapsed === "true") return false;
    return y <= header.getBoundingClientRect().bottom + 36 && x >= bar.getBoundingClientRect().left - 140;
  };

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest("#music-player-popover")) return;
    const item = e.target.closest(ACTION);
    if (!item) return;
    const rect = item.getBoundingClientRect();
    state = {
      item,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      dragging: false,
      ghost: null,
      placeholder: null
    };
  });

  document.addEventListener("pointermove", (e) => {
    if (!state || e.pointerId !== state.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.dragging) {
      if (Math.hypot(dx, dy) < 6) return;
      state.dragging = true;
      const bar = document.getElementById("header-actions-bar");
      if (!bar) { state = null; return; }

      const ghost = state.item.cloneNode(true);
      ghost.removeAttribute("id");
      ghost.classList.remove("header-floating");
      ghost.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      ghost.style.cssText = `position:fixed; left:${e.clientX - state.offsetX}px; top:${e.clientY - state.offsetY}px; width:${state.width}px; height:${state.height}px; z-index:90; pointer-events:none; opacity:0.9; transform:scale(1.06);`;
      document.body.appendChild(ghost);
      state.ghost = ghost;

      const ph = document.createElement("div");
      ph.className = "rounded-xl border-2 border-dashed border-brand-400/70 bg-brand-50/40 dark:bg-brand-950/30 shrink-0";
      ph.style.width = `${state.width}px`;
      ph.style.height = `${state.height}px`;
      state.placeholder = ph;

      if (state.item.parentElement === bar) bar.insertBefore(ph, state.item.nextSibling);
      state.item.style.display = "none";
    }

    const bar = document.getElementById("header-actions-bar");
    if (!bar || !state.placeholder) return;
    const freeLeft = e.clientX - state.offsetX;
    const freeTop = e.clientY - state.offsetY;
    state.docking = nearHeader(e.clientX, e.clientY);
    state.ghost?.classList.toggle("is-snapped", state.docking);
    if (!state.docking) {
      state.placeholder.remove();
      if (state.ghost) Object.assign(state.ghost.style, { left: `${freeLeft}px`, top: `${freeTop}px` });
      return;
    }
    const siblings = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]")).filter(el => el !== state.item);
    let target = null;
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) {
        target = sib;
        break;
      }
    }
    if (target) bar.insertBefore(state.placeholder, target);
    else bar.appendChild(state.placeholder);
    // ímã: o botão salta para o encaixe em vez de seguir o ponteiro
    const slot = state.placeholder.getBoundingClientRect();
    if (state.ghost) Object.assign(state.ghost.style, { left: `${slot.left}px`, top: `${slot.top}px` });
  });

  const finish = (e) => {
    if (!state || e.pointerId !== state.pointerId) return;
    const st = state;
    state = null;
    if (!st.dragging) return;
    suppressClickUntil = Date.now() + 300;
    const bar = document.getElementById("header-actions-bar");
    const id = st.item.dataset.headerActionId;
    const drop = st.ghost?.getBoundingClientRect();
    st.item.style.display = "";
    if (bar && st.docking && st.placeholder?.isConnected) {
      st.item.classList.remove("header-floating");
      st.item.style.left = st.item.style.top = "";
      bar.insertBefore(st.item, st.placeholder);
      saveHeaderFloatPosition(id, null);
    } else if (!st.docking && e.type === "pointerup" && drop) {
      const frac = (value, size, total) => Math.min(1, Math.max(0, (value - 4) / Math.max(1, total - size - 8)));
      const pos = {
        x: frac(e.clientX - st.offsetX, st.width, window.innerWidth),
        y: frac(e.clientY - st.offsetY, st.height, window.innerHeight)
      };
      saveHeaderFloatPosition(id, pos);
      placeFloatingHeaderAction(st.item, pos);
    }
    st.placeholder?.remove();
    st.ghost?.remove();
    placeMusicPopover();
    if (bar) {
      const order = Array.from(bar.querySelectorAll(":scope > [data-header-action-id]")).map(el => el.dataset.headerActionId);
      try {
        localStorage.setItem("paperdash-header-actions-order", JSON.stringify(order));
      } catch (err) { }
    }
  };

  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
}

function applyHeaderState(collapsed) {
  APP.headerCollapsed = !!collapsed;
  const header = document.getElementById("app-header");
  const btn = document.getElementById("header-toggle-btn");
  if (header) header.setAttribute("data-collapsed", APP.headerCollapsed ? "true" : "false");
  if (btn) {
    const label = APP.headerCollapsed ? "Expandir cabeçalho" : "Recolher cabeçalho";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-expanded", APP.headerCollapsed ? "false" : "true");
  }
  syncPdfLayout();
}

function initHeaderCollapse() {
  const saved = localStorage.getItem("paperdash-header-collapsed") === "true";
  applyHeaderState(saved);
}

function toggleHeaderCollapse() {
  applyHeaderState(!APP.headerCollapsed);
  localStorage.setItem("paperdash-header-collapsed", APP.headerCollapsed ? "true" : "false");
  const secProg = document.getElementById("sections-progress-wrap");
  if (secProg) {
    secProg.setAttribute("data-visible", APP.headerCollapsed ? "true" : "false");
  }
}
