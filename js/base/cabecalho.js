/* Cabeçalho: título e subtítulo editáveis, progresso de leitura, botões do topo (ordem, soltos, ocultos) e recolher. */

// Os botões do topo vêm ocultos, menos o de Configurações, onde a pessoa liga os que quer ("1" visível, "0" oculto).
// Na cópia de um tutorial, sem escolha guardada eles aparecem: os gravados antes contam com os botões à vista
function isHeaderButtonShown(storageKey) {
  let saved = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch (e) { }
  return saved === null ? !!window.PaperDashCopy?.active : saved !== "0";
}

// Visibilidade dos botões do cabeçalho por projeto (guardada em user_state.header_actions).
// Quando a chave não foi definida no projeto, herda a preferência global do localStorage.
function getProjectHeaderAction(key) {
  const map = APP.currentUserState?.header_actions;
  if (!map || typeof map !== "object" || Array.isArray(map)) return null;
  return typeof map[key] === "boolean" ? map[key] : null;
}

function setProjectHeaderAction(key, shown) {
  if (!APP.currentUserState) return false;
  const prev = APP.currentUserState.header_actions;
  const map = prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {};
  map[key] = !!shown;
  APP.currentUserState.header_actions = map;
  persistUserState(APP.currentUserState);
  return true;
}

function isHeaderActionEnabled(key) {
  const projectVal = getProjectHeaderAction(key);
  if (projectVal !== null) return projectVal;
  if (key === "gdrive") {
    try {
      if (localStorage.getItem("paperdash-show-header-gdrive") === null && localStorage.getItem("paperdash-show-header-backup") === "1") {
        return true;
      }
    } catch (e) { }
  }
  return isHeaderButtonShown(`paperdash-show-header-${key}`);
}

// Botões do menu superior que só precisam aparecer ou sumir.
const HEADER_HIDEABLE = [
  { key: "voz", btnId: "header-voice-btn", label: "Ditado por voz", icon: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7"/>' },
  { key: "radial", btnId: "header-radial-btn", label: "Menu circular", icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>' },
  { key: "themebtn", btnId: "header-theme-btn", label: "Botão de tema", icon: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>' },
  { key: "perf", btnId: "header-perf-btn", label: "Desempenho", icon: '<path d="M3.5 17a8.5 8.5 0 1 1 17 0M12 17l4-6"/>' },
  { key: "tutorial", btnId: "header-tutorial-btn", label: "Tutorial", icon: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/>' },
  { key: "gdrive", btnId: "header-gdrive-btn", label: "Backup e arquivos", icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' },
  { key: "import", btnId: "header-import-btn", label: "Importar ou mesclar JSON", icon: '<path d="M12 5v14m7-7H5"/>' },
  { key: "library", btnId: "header-library-btn", label: "Biblioteca Local", icon: '<path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.500 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.500 18s3.332.477 4.500 1.253m0-13C13.168 5.477 14.754 5 16.500 5c1.747 0 3.332.477 4.500 1.253v13C19.832 18.477 18.247 18 16.500 18c-1.746 0-3.332.477-4.500 1.253"/>' }
];

// Janela de desempenho: o arquivo só é carregado no primeiro uso, para não pesar em quem não a abre
function togglePerfMonitor() {
  const open = () => window.PerfMonitor.toggle();
  if (window.PerfMonitor) return open();
  loadScriptOnce("./js/modulos/desempenho/perf-monitor.js").then(open).catch(() => showToast("Não foi possível abrir a janela de desempenho.", "error"));
}

/* ---------------- menu circular do módulo aberto ---------------- */
// Cada módulo com menu circular oferece radialArea() e openMainRadial(x, y) (ver js/modulos/_modelo/LEIA-ME.md)
const OPEN_RADIAL = '[data-open="true"]:not(.radial-ed-ring-box):has(> .pdf-radial-ring)';
let _lastTouched = null;      // onde a pessoa mexeu por último, para saber de qual lado da tela dividida é o menu
let _radialWasOpen = false;   // o toque no botão já fecha o menu aberto: o clique não deve abri-lo de novo

window.addEventListener("pointerdown", (e) => {
  if (e.target.closest?.("#header-radial-btn")) _radialWasOpen = !!document.querySelector(OPEN_RADIAL);
  else _lastTouched = e.target;
}, true);

function openModuleRadial() {
  const wasOpen = _radialWasOpen;
  _radialWasOpen = false;
  if (wasOpen) return;
  const active = moduleOfTab(APP.activeTab);
  const options = allModules().map((module) => ({ module, studio: studioOf(module), area: studioOf(module)?.radialArea?.() }))
    .filter(({ area }) => area?.getClientRects().length);
  const chosen = options.find(({ area }) => area.contains(_lastTouched)) || options.find(({ module }) => module === active) || options[0];
  if (!chosen) return showToast("Não há menu circular nesta tela.", "info");

  // Ao lado do botão, para dentro da tela: perto da mão que o tocou
  const button = document.getElementById("header-radial-btn"), r = button.getBoundingClientRect(), away = 142;
  const edge = button.dataset.edge, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const x = edge === "left" ? cx + away : edge === "right" ? cx - away : cx;
  const y = edge === "left" || edge === "right" ? cy : edge === "bottom" || cy > innerHeight / 2 ? cy - away : cy + away;
  chosen.studio.openMainRadial(x, y);
  keepRadialWhileFar();
}

// Os menus se fecham quando o mouse se afasta. Este abre longe dele: a regra só vale depois que o mouse chega ao menu
function keepRadialWhileFar() {
  const stop = new AbortController(), options = { capture: true, signal: stop.signal };
  const opened = Date.now();
  const guard = (e) => {
    const menu = document.querySelector(OPEN_RADIAL);
    if (!menu) {
      if (Date.now() - opened > 500) stop.abort(); // ainda abrindo, ou já fechado
      return;
    }
    const r = menu.getBoundingClientRect();
    if (Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) > 130) e.stopPropagation();
    else stop.abort();
  };
  window.addEventListener("pointermove", guard, options);
  window.addEventListener("mousemove", guard, options);
  window.addEventListener("pointerdown", () => stop.abort(), options);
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
  window.HeaderTitleSize?.apply?.();
}

function toggleHeaderActionVisibility(key) {
  const next = !isHeaderActionEnabled(key);
  if (!setProjectHeaderAction(key, next)) {
    try {
      localStorage.setItem(`paperdash-show-header-${key}`, next ? "1" : "0");
    } catch (e) { }
  }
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
  // Um subtítulo em texto vale mesmo vazio: foi a pessoa que apagou. Sem o campo, valem autores e revista
  if (typeof p.meta?.subtitle === "string") return p.meta.subtitle.trim();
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
  const header = document.getElementById("app-header");
  if (header?.dataset) delete header.dataset.editingMeta;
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

  syncHeaderMetaEmpty(metaEl, p);

  if (!p) {
    saveHeaderBootSnapshot(null);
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
    syncHeaderMetaEmpty(metaEl, p);
    metaEl.style.cursor = "text";
  }
  saveHeaderBootSnapshot(p);

  const sections = p.sections || [];
  const st = APP.currentUserState?.section_status || {};
  const understood = sections.filter(s => st[s.id] === "understood").length;
  const pct = sections.length ? Math.round((understood / sections.length) * 100) : 0;
  animateReadingProgress(p.paper_id, pct, understood, sections.length);
}

function saveHeaderBootSnapshot(p) {
  try {
    if (!p) {
      localStorage.removeItem("paperdash-boot-header");
      return;
    }
    const title = String(p.meta?.title || p.paper_id || "");
    const subtitle = String(getHeaderMetaDisplayText(p) || "");
    localStorage.setItem("paperdash-boot-header", JSON.stringify({
      title,
      subtitle,
      emptyMeta: !subtitle
    }));
  } catch (e) { }
}

// Sem texto, o subtítulo sai do fluxo para o título crescer e ficar centralizado na vertical
function syncHeaderMetaEmpty(metaEl, p) {
  if (!metaEl?.classList) return;
  const empty = !!p && !getHeaderMetaDisplayText(p);
  metaEl.classList.toggle("is-empty", empty);
  const header = document.getElementById("app-header");
  if (header?.dataset) header.dataset.noSubtitle = empty ? "true" : "false";
  const titleEl = document.getElementById("header-paper-title");
  titleEl?.classList?.toggle("is-solo-title", empty);
  window.HeaderTitleSize?.apply?.();
  if (!p) return void metaEl.removeAttribute("tabindex");
  metaEl.setAttribute("tabindex", "0");
  metaEl.onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    beginHeaderMetaEdit();
  };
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
  saveHeaderBootSnapshot(p);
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
  const header = document.getElementById("app-header");
  if (header?.dataset) header.dataset.editingMeta = "true";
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
  const header = document.getElementById("app-header");
  if (header?.dataset) delete header.dataset.editingMeta;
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
  if (newSubtitle === prevSubtitle) {
    finishHeaderMetaEdit(true);
    return;
  }
  if (!p.meta || typeof p.meta !== "object") p.meta = {};
  p.meta.subtitle = newSubtitle;
  finishHeaderMetaEdit(false);
  document.getElementById("header-paper-meta").textContent = newSubtitle;
  syncHeaderMetaEmpty(document.getElementById("header-paper-meta"), p);
  saveHeaderBootSnapshot(p);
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

/* ---------------- encaixe nas bordas ---------------- */
// Solto perto da borda esquerda, direita ou de baixo, o botão vira um semicírculo preso a ela. As medidas são as do CSS
// (css/componentes/relevo.css). Na posição guardada, `edge` diz a borda; versões antigas a ignoram e leem só x e y
const DOCK = { depth: 30, length: 60, near: 46 };
const DOCK_RADIUS = { left: "0% 100% 100% 0% / 0% 50% 50% 0%", right: "100% 0% 0% 100% / 50% 0% 0% 50%", bottom: "50% 50% 0% 0% / 100% 100% 0% 0%" };
const headerIconOf = (item) => (item.matches(".nav-icon-3d") ? item : item.querySelector(".nav-icon-3d"));
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A borda que atrai um botão nesta posição e a força (0 a 1), ou null
function headerEdgeNear(left, top, width, height) {
  const gaps = { left, right: window.innerWidth - left - width, bottom: window.innerHeight - top - height };
  const edge = Object.keys(gaps).reduce((a, b) => (gaps[b] < gaps[a] ? b : a));
  return gaps[edge] < DOCK.near ? { edge, pull: Math.min(1, 1 - gaps[edge] / DOCK.near) } : null;
}

const dockTotal = (edge) => (edge === "bottom" ? window.innerWidth : window.innerHeight);

// Onde o botão fica ao longo da borda, em fração. Se outro já está ali, vai para o espaço livre mais próximo
function freeDockSpot(el, edge, center) {
  const max = Math.max(4, dockTotal(edge) - DOCK.length - 4), step = DOCK.length + 4;
  const wanted = Math.min(max, Math.max(4, center - DOCK.length / 2));
  const taken = [...document.querySelectorAll(`.header-docked[data-edge="${edge}"]`)]
    .filter((other) => other !== el && other.getClientRects().length)
    .map((other) => parseFloat(edge === "bottom" ? other.style.left : other.style.top));
  const free = [wanted, ...taken.flatMap((at) => [at - step, at + step])]
    .filter((at) => at >= 4 && at <= max && taken.every((other) => Math.abs(other - at) >= step - 0.5))
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  return ((free[0] ?? wanted) - 4) / Math.max(1, max - 4);
}

function undockHeaderAction(el) {
  el.classList.remove("header-docked");
  delete el.dataset.edge;
  el.style.left = el.style.top = "";
}

// Solto: acelera até a borda virando semicírculo, amassa contra ela e assenta. `from` é o retângulo do botão ao ser solto
function settleDockedAction(el, from) {
  const icon = headerIconOf(el), edge = el.dataset.edge, side = edge !== "bottom";
  if (!icon || calmMotion()) return placeMusicPopover();
  const { clientWidth: vw, clientHeight: vh } = document.documentElement;
  const start = parseFloat(side ? el.style.top : el.style.left), middle = start + DOCK.length / 2;
  const along = (side ? from.top + from.height / 2 : from.left + from.width / 2) - middle;
  const across = edge === "left" ? from.left : edge === "right" ? from.right - vw : from.bottom - vh;
  const semi = DOCK_RADIUS[edge], square = getComputedStyle(document.documentElement).fontSize.replace("px", "") * 0.75 + "px";
  // [momento, profundidade, comprimento, cantos, quanto falta para chegar, ritmo até o próximo]
  const frames = [
    [0, side ? from.width : from.height, side ? from.height : from.width, `${square} ${square} ${square} ${square} / ${square} ${square} ${square} ${square}`, 1, "cubic-bezier(0.55, 0, 0.9, 0.45)"],
    [0.46, 23, 68, semi, 0, "cubic-bezier(0.2, 0.7, 0.4, 1)"],
    [0.68, 34, 55, semi, 0, "ease-in-out"],
    [0.86, 28.5, 61.5, semi, 0, "ease-in-out"],
    [1, DOCK.depth, DOCK.length, semi, 0, "linear"]
  ];
  const timing = { duration: 560 };
  icon.animate(frames.map(([offset, depth, length, borderRadius, , easing]) => ({
    offset, easing, borderRadius, width: `${side ? depth : length}px`, height: `${side ? length : depth}px`
  })), timing);
  el.animate(frames.map(([offset, , length, , left, easing]) => {
    const a = along * left + (DOCK.length - length) / 2, b = across * left; // a borda segura um lado; o meio não sai do lugar
    return { offset, easing, translate: side ? `${b}px ${a}px` : `${a}px ${b}px` };
  }), timing).finished.then(placeMusicPopover, () => {});
}

function placeFloatingHeaderAction(el, pos) {
  el.classList.add("header-floating");
  if (el.parentElement !== document.body) document.body.appendChild(el);
  if (DOCK_RADIUS[pos.edge]) {
    const at = Math.min(1, Math.max(0, Number(pos.edge === "bottom" ? pos.x : pos.y) || 0));
    const px = `${Math.round(4 + at * Math.max(0, dockTotal(pos.edge) - DOCK.length - 8))}px`;
    el.classList.add("header-docked");
    el.dataset.edge = pos.edge;
    el.style.left = pos.edge === "bottom" ? px : "";
    el.style.top = pos.edge === "bottom" ? "" : px;
    return;
  }
  undockHeaderAction(el);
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
      const fromEdge = state.item.classList.contains("header-docked") && state.item.dataset.edge;
      ghost.classList.remove("header-floating");
      undockHeaderAction(ghost);
      ghost.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
      ghost.style.cssText = `position:fixed; left:${e.clientX - state.offsetX}px; top:${e.clientY - state.offsetY}px; width:${state.width}px; height:${state.height}px; z-index:90; pointer-events:none; opacity:0.9; transform:scale(1.06);`;
      document.body.appendChild(ghost);
      state.ghost = ghost;
      if (fromEdge) {
        // Desgruda da borda: volta a ser quadrado, com o ponteiro no meio
        const icon = headerIconOf(ghost), size = icon.offsetWidth;
        state.width = state.height = size;
        state.offsetX = state.offsetY = size / 2;
        ghost.style.width = ghost.style.height = `${size}px`;
        const [w, h] = fromEdge === "bottom" ? [DOCK.length, DOCK.depth] : [DOCK.depth, DOCK.length];
        if (!calmMotion()) icon.animate([{ width: `${w}px`, height: `${h}px`, borderRadius: DOCK_RADIUS[fromEdge] }, { width: `${size}px`, height: `${size}px`, borderRadius: getComputedStyle(icon).borderRadius }],
          { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      }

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
    // Perto de uma borda ele treme, cada vez mais: solto ali, é atraído
    const magnet = state.docking ? null : headerEdgeNear(freeLeft, freeTop, state.width, state.height);
    state.edge = magnet?.edge || null;
    state.ghost?.classList.toggle("is-magnet", !!magnet);
    if (magnet) state.ghost?.style.setProperty("--shake", `${(0.6 + magnet.pull * 1.4).toFixed(2)}px`);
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
    st.ghost?.classList.remove("is-magnet");
    const drop = st.ghost && headerIconOf(st.ghost)?.getBoundingClientRect();
    st.item.style.display = "";
    if (bar && st.docking && st.placeholder?.isConnected) {
      st.item.classList.remove("header-floating");
      undockHeaderAction(st.item);
      bar.insertBefore(st.item, st.placeholder);
      saveHeaderFloatPosition(id, null);
    } else if (st.edge && e.type === "pointerup" && drop) {
      const bottom = st.edge === "bottom";
      const at = freeDockSpot(st.item, st.edge, bottom ? drop.left + drop.width / 2 : drop.top + drop.height / 2);
      const pos = { edge: st.edge, x: bottom ? at : st.edge === "right" ? 1 : 0, y: bottom ? 1 : at };
      saveHeaderFloatPosition(id, pos);
      placeFloatingHeaderAction(st.item, pos);
      settleDockedAction(st.item, drop);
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

/* ---------------- capa personalizada do cabeçalho ---------------- */
const HeaderCover = (() => {
  const STORAGE_KEY = "paperdash-header-cover";
  const MAX_SIDE = 1920;
  const DEFAULTS = { assetId: "", posY: 50, overlay: 45 };
  let _loadSeq = 0;

  function clamp(val, min, max, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      return {
        assetId: typeof parsed?.assetId === "string" ? parsed.assetId.trim() : "",
        posY: clamp(parsed?.posY, 0, 100, DEFAULTS.posY),
        overlay: clamp(parsed?.overlay, 0, 85, DEFAULTS.overlay)
      };
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  function saveConfig(cfg) {
    try {
      if (!cfg.assetId) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify({
        assetId: cfg.assetId,
        posY: clamp(cfg.posY, 0, 100, DEFAULTS.posY),
        overlay: clamp(cfg.overlay, 0, 85, DEFAULTS.overlay)
      }));
    } catch (e) { }
  }

  async function deleteAsset(assetId) {
    if (!assetId || !assetId.startsWith("header-cover-")) return;
    const prev = ImageStore._urls?.get(assetId);
    if (prev?.url) {
      try { URL.revokeObjectURL(prev.url); } catch (e) { }
      ImageStore._urls.delete(assetId);
    }
    ImageStore.cache.delete(assetId);
    if (DB.available) {
      try {
        await DB._tx("board_assets", "readwrite", (s) => s.delete(assetId));
      } catch (e) { }
    }
  }

  function applyVars(cfg) {
    const header = document.getElementById("app-header");
    if (!header) return;
    header.style.setProperty("--header-cover-y", `${cfg.posY}%`);
    header.style.setProperty("--header-cover-overlay", (cfg.overlay / 100).toFixed(2));
  }

  function applyVisual(url, cfg) {
    const header = document.getElementById("app-header");
    const has = !!url;
    if (header) {
      if (has) header.setAttribute("data-has-cover", "true");
      else header.removeAttribute("data-has-cover");
    }
    const imgEl = document.querySelector("#header-cover-bg .header-cover-img");
    if (imgEl) imgEl.style.backgroundImage = has ? `url("${url}")` : "";
    applyVars(cfg);
  }

  async function apply() {
    const seq = ++_loadSeq;
    const cfg = loadConfig();
    if (!cfg.assetId) {
      applyVisual("", cfg);
      return;
    }
    const dataUrl = await ImageStore.load(cfg.assetId).catch(() => null);
    if (seq !== _loadSeq) return;
    if (!dataUrl) {
      applyVisual("", cfg);
      return;
    }
    const url = ImageStore.url(cfg.assetId) || dataUrl;
    applyVisual(url, cfg);
  }

  // Redimensiona mantendo a proporção original (para o enquadramento vertical funcionar) e converte para WebP
  function processFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || (file.type && !file.type.startsWith("image/"))) {
        reject(new Error("Escolha um arquivo de imagem válido (WebP, PNG, JPG ou AVIF)."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Não foi possível ler a imagem escolhida."));
      reader.onload = () => {
        const rawUrl = reader.result;
        const img = new Image();
        img.onerror = () => reject(new Error("Imagem inválida ou corrompida."));
        img.onload = () => {
          const nw = img.naturalWidth || 1280;
          const nh = img.naturalHeight || 240;
          const skipReencode = file.type === "image/gif" || file.type === "image/svg+xml";
          if (skipReencode) {
            resolve({ dataUrl: rawUrl, mime: file.type, width: nw, height: nh });
            return;
          }
          const scale = Math.min(1, MAX_SIDE / Math.max(nw, nh));
          const cw = Math.max(1, Math.round(nw * scale));
          const ch = Math.max(1, Math.round(nh * scale));
          const canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({ dataUrl: rawUrl, mime: file.type || "image/png", width: nw, height: nh });
            return;
          }
          ctx.drawImage(img, 0, 0, cw, ch);
          let outMime = "image/webp";
          let outUrl = canvas.toDataURL(outMime, 0.84);
          if (!outUrl.startsWith("data:image/webp")) {
            outMime = "image/jpeg";
            outUrl = canvas.toDataURL(outMime, 0.86);
          }
          resolve({ dataUrl: outUrl, mime: outMime, width: cw, height: ch });
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  async function setFromFile(file) {
    try {
      const processed = await processFile(file);
      const prev = loadConfig();
      const assetId = `header-cover-${Date.now()}`;
      await ImageStore.save(assetId, processed.dataUrl, processed.mime);
      const next = { assetId, posY: prev.assetId ? prev.posY : DEFAULTS.posY, overlay: prev.overlay };
      saveConfig(next);
      if (prev.assetId && prev.assetId !== assetId) await deleteAsset(prev.assetId);
      await apply();
      if (typeof renderAppSettingsOptions === "function") renderAppSettingsOptions();
      showToast("Capa do cabeçalho atualizada.", "success");
    } catch (err) {
      showToast(err?.message || "Não foi possível aplicar a imagem de capa.", "error");
    }
  }

  function pickFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/webp,image/png,image/jpeg,image/avif,image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) setFromFile(file);
    };
    input.click();
  }

  function setPosY(value) {
    const cfg = loadConfig();
    if (!cfg.assetId) return;
    cfg.posY = clamp(value, 0, 100, DEFAULTS.posY);
    saveConfig(cfg);
    applyVars(cfg);
    const label = document.getElementById("header-cover-posy-val");
    if (label) label.textContent = `${cfg.posY}%`;
  }

  function setOverlay(value) {
    const cfg = loadConfig();
    if (!cfg.assetId) return;
    cfg.overlay = clamp(value, 0, 85, DEFAULTS.overlay);
    saveConfig(cfg);
    applyVars(cfg);
    const label = document.getElementById("header-cover-overlay-val");
    if (label) label.textContent = `${cfg.overlay}%`;
  }

  async function remove() {
    const prev = loadConfig();
    saveConfig({ ...DEFAULTS });
    if (prev.assetId) await deleteAsset(prev.assetId);
    await apply();
    if (typeof renderAppSettingsOptions === "function") renderAppSettingsOptions();
    showToast("Capa do cabeçalho removida.", "info");
  }

  function renderSettingsHtml() {
    const cfg = loadConfig();
    const has = !!cfg.assetId;
    return `
      <div class="pd-cover-card">
        <div class="min-w-0">
          <div class="text-xs font-semibold text-slate-900 dark:text-white">Imagem de fundo do cabeçalho</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">Recomendado: 1920 × 100 px • salva em WebP</div>
        </div>
        ${has ? `
          <div class="pd-cover-controls">
            <label class="pd-cover-slider-row">
              <span class="pd-cover-slider-head"><span>Posição vertical</span><strong id="header-cover-posy-val">${cfg.posY}%</strong></span>
              <input type="range" min="0" max="100" step="1" value="${cfg.posY}" aria-label="Posição vertical da capa"
                oninput="HeaderCover.setPosY(this.value)" class="pd-cover-slider" />
            </label>
            <label class="pd-cover-slider-row">
              <span class="pd-cover-slider-head"><span>Contraste do texto</span><strong id="header-cover-overlay-val">${cfg.overlay}%</strong></span>
              <input type="range" min="0" max="85" step="1" value="${cfg.overlay}" aria-label="Contraste do texto sobre a capa"
                oninput="HeaderCover.setOverlay(this.value)" class="pd-cover-slider" />
            </label>
          </div>
        ` : ""}
        <div class="pd-cover-actions">
          <button type="button" onclick="HeaderCover.pickFile()" class="nav-icon-3d header-action-3d pd-set-btn">
            <svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="M21 15l-5-5L5 19" />
            </svg>
            ${has ? "Trocar imagem" : "Escolher imagem"}
          </button>
          ${has ? `
            <button type="button" onclick="HeaderCover.remove()" class="nav-icon-3d header-action-3d pd-set-btn pd-cover-remove-btn">
              <svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
              </svg>
              Remover
            </button>
          ` : ""}
        </div>
      </div>
    `;
  }

  return { init: apply, apply, loadConfig, processFile, setFromFile, pickFile, setPosY, setOverlay, remove, renderSettingsHtml };
})();
window.HeaderCover = HeaderCover;

/* ---------------- tamanho do título do cabeçalho ---------------- */
const HeaderTitleSize = (() => {
  const STORAGE_KEY = "paperdash-header-title-size";
  const MIN_SIZE = 10;
  const LINE_HEIGHT = 1.15;
  let _wheelStep = null;
  let _lastAvailableH = 0;
  let _resizeBound = false;

  function getWheelStep() {
    if (!_wheelStep && typeof wheelStepper === "function") {
      _wheelStep = wheelStepper();
    }
    return _wheelStep;
  }

  function loadSavedSize() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null || raw === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    } catch (e) {
      return null;
    }
  }

  function saveSize(size) {
    try {
      if (size === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, String(Math.round(size)));
    } catch (e) { }
  }

  // Calcula o limite máximo de fonte de acordo com a altura vertical atual do cabeçalho,
  // sem deixar o próprio título inflar a medida num loop.
  function getMaxSize() {
    const header = document.getElementById("app-header");
    const collapsible = document.getElementById("header-collapsible");
    const titleEl = document.getElementById("header-paper-title");
    const metaEl = document.getElementById("header-paper-meta");
    const actionsBar = document.getElementById("header-actions-bar");
    const collapsed = header?.getAttribute("data-collapsed") === "true";

    let availableH = 0;
    if (collapsible && !collapsed) {
      const cs = getComputedStyle(collapsible);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const isRow = cs.flexDirection === "row";
      const actionsH = actionsBar ? actionsBar.getBoundingClientRect().height : 0;
      const stack = titleEl?.closest?.(".header-title-stack");
      const stackMinH = stack ? (parseFloat(getComputedStyle(stack).minHeight) || 40) : 40;
      const minCollapsibleH = Math.max(0, (parseFloat(cs.minHeight) || 0) - padY);
      const metaVisible = !!(metaEl && !metaEl.classList.contains("is-empty") && !metaEl.classList.contains("hidden"));
      const metaH = metaVisible ? metaEl.getBoundingClientRect().height : 0;

      let baseInner;
      if (isRow) {
        if (actionsH > 0) baseInner = Math.max(actionsH, stackMinH, minCollapsibleH);
        else if (collapsible.clientHeight > padY) baseInner = Math.max(stackMinH, collapsible.clientHeight - padY);
        else baseInner = Math.max(stackMinH, minCollapsibleH);
      } else {
        baseInner = Math.max(stackMinH, minCollapsibleH);
      }
      availableH = Math.max(0, baseInner - metaH);
      if (availableH > 0) _lastAvailableH = availableH;
    }

    if (!availableH) availableH = _lastAvailableH || 40;
    return Math.max(MIN_SIZE, Math.floor(availableH / LINE_HEIGHT));
  }

  function getDefaultSize() {
    const titleEl = document.getElementById("header-paper-title");
    if (!titleEl) return 16;
    const fs = parseFloat(getComputedStyle(titleEl).fontSize);
    return Number.isFinite(fs) && fs > 0 ? Math.round(fs) : 16;
  }

  function getCurrentSize() {
    const max = getMaxSize();
    const saved = loadSavedSize();
    const base = saved !== null ? saved : getDefaultSize();
    return Math.min(max, Math.max(MIN_SIZE, base));
  }

  function syncUI() {
    const cur = getCurrentSize();
    const max = getMaxSize();
    const hasCustom = loadSavedSize() !== null;
    const label = `Tamanho do título • ${cur}px (role o mouse • máx. ${max}px)`;
    const btn = document.getElementById("header-title-size-btn");
    if (btn) {
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      btn.setAttribute("data-active", hasCustom ? "true" : "false");
      const badge = btn.querySelector("[data-header-title-size-badge]");
      if (badge) badge.textContent = `${cur}px`;
    }
    const resetBtn = document.getElementById("header-title-size-reset");
    if (resetBtn) resetBtn.classList.toggle("hidden", !hasCustom);
  }

  function apply() {
    const header = document.getElementById("app-header");
    if (!header) return;
    const saved = loadSavedSize();
    if (saved === null) {
      header.removeAttribute("data-custom-title-size");
      header.style.removeProperty("--header-title-size");
    } else {
      const clamped = Math.min(getMaxSize(), Math.max(MIN_SIZE, saved));
      header.setAttribute("data-custom-title-size", "true");
      header.style.setProperty("--header-title-size", `${clamped}px`);
    }
    syncUI();
  }

  function init() {
    apply();
    if (!_resizeBound) {
      _resizeBound = true;
      window.addEventListener("resize", apply);
    }
  }

  function stepBy(delta) {
    if (!delta) return;
    const max = getMaxSize();
    const cur = getCurrentSize();
    const next = Math.min(max, Math.max(MIN_SIZE, cur + delta));
    if (next === cur && loadSavedSize() !== null) return;
    saveSize(next);
    apply();
  }

  function onWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const stepper = getWheelStep();
    const step = stepper ? stepper(e) : -Math.sign(e.deltaY || e.deltaX || 0);
    if (!step) return;
    stepBy(step);
  }

  function onKeyDown(e) {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      stepBy(-1);
    }
  }

  function reset() {
    saveSize(null);
    apply();
  }

  function renderSettingsHtml() {
    const cur = getCurrentSize();
    const max = getMaxSize();
    const hasCustom = loadSavedSize() !== null;
    const label = `Tamanho do título • ${cur}px (role o mouse • máx. ${max}px)`;
    return `
      <div class="pd-cover-card">
        <div class="pd-title-size-row">
          <div class="min-w-0 flex-1 text-xs font-semibold text-slate-900 dark:text-white leading-tight">Tamanho do título do cabeçalho</div>
          <div class="flex items-center gap-2 shrink-0">
            <button id="header-title-size-reset" type="button" onclick="HeaderTitleSize.reset()"
              title="Voltar ao tamanho padrão" aria-label="Voltar ao tamanho padrão"
              class="${hasCustom ? "" : "hidden "}px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">
              Padrão
            </button>
            <button id="header-title-size-btn" type="button"
              data-active="${hasCustom ? "true" : "false"}"
              onwheel="HeaderTitleSize.onWheel(event)"
              onkeydown="HeaderTitleSize.onKeyDown(event)"
              title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"
              class="nav-icon-3d header-action-3d pd-title-size-btn">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5h16v2M12 5v14m-3 0h6" />
              </svg>
              <span data-header-title-size-badge class="absolute -bottom-1 -right-1.5 px-1 py-[1px] rounded-full text-[8.5px] font-bold leading-none bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border border-white/80 dark:border-slate-900 shadow-sm pointer-events-none">${cur}px</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  return { init, apply, getMaxSize, getCurrentSize, loadSavedSize, onWheel, onKeyDown, reset, renderSettingsHtml };
})();
window.HeaderTitleSize = HeaderTitleSize;

/* ---------------- cor do título do cabeçalho ---------------- */
const HeaderTitleColor = (() => {
  const STORAGE_KEY = "paperdash-header-title-color";
  const PALETTE_KEY = "paperdash-header-title-palette";
  const LEGACY_CUSTOM_KEY = "paperdash-header-title-custom-colors";
  const MAX_PALETTE = 20;
  const DEFAULT_PALETTE = [
    { label: "Grafite", hex: "#0f172a" },
    { label: "Branco", hex: "#ffffff" },
    { label: "Índigo", hex: "#6366f1" },
    { label: "Azul", hex: "#0ea5e9" },
    { label: "Verde", hex: "#10b981" },
    { label: "Âmbar", hex: "#f59e0b" },
    { label: "Rosa", hex: "#f43f5e" },
    { label: "Roxo", hex: "#a855f7" }
  ];
  const PRESET_LABELS = new Map(DEFAULT_PALETTE.map((p) => [p.hex, p.label]));
  let _eventsBound = false;
  let _armed = null;

  function normalizeHex(str) {
    if (window.ColorPicker?.normalizeHex) return window.ColorPicker.normalizeHex(str);
    if (typeof str !== "string") return null;
    let s = str.trim();
    if (!s.startsWith("#")) s = `#${s}`;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : null;
  }

  function loadColor() {
    try {
      return normalizeHex(localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      return null;
    }
  }

  function saveColor(hex) {
    try {
      if (!hex) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, hex);
    } catch (e) { }
  }

  function sanitizeList(list) {
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const norm = normalizeHex(item);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
        if (out.length >= MAX_PALETTE) break;
      }
    }
    return out;
  }

  function loadPalette() {
    try {
      const raw = localStorage.getItem(PALETTE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return sanitizeList(parsed);
      }
      const base = DEFAULT_PALETTE.map((p) => p.hex);
      const legacy = JSON.parse(localStorage.getItem(LEGACY_CUSTOM_KEY) || "[]");
      return sanitizeList(Array.isArray(legacy) ? [...base, ...legacy] : base);
    } catch (e) {
      return DEFAULT_PALETTE.map((p) => p.hex);
    }
  }

  function savePalette(list) {
    try {
      localStorage.setItem(PALETTE_KEY, JSON.stringify(sanitizeList(list)));
      localStorage.removeItem(LEGACY_CUSTOM_KEY);
    } catch (e) { }
  }

  function addColor(hex) {
    const norm = normalizeHex(hex);
    if (!norm) return;
    const list = loadPalette();
    if (list.includes(norm)) return;
    savePalette([...list, norm].slice(-MAX_PALETTE));
  }

  function removeColor(hex) {
    const norm = normalizeHex(hex);
    if (!norm) return;
    disarm();
    savePalette(loadPalette().filter((c) => c !== norm));
    refreshSettings();
  }

  function disarm() {
    _armed?.off?.();
    _armed = null;
  }

  function arm(button) {
    disarm();
    const hex = button.getAttribute("data-color");
    const baseLabel = button.getAttribute("data-base-label") || `Cor ${hex}`;
    button.classList.add("is-armed");
    button.setAttribute("aria-label", `Apagar a cor ${hex}`);
    const outside = (e) => { if (e.target !== button) disarm(); };
    const onEsc = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      disarm();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", onEsc, true);
    _armed = {
      button,
      off: () => {
        button.classList.remove("is-armed");
        button.setAttribute("aria-label", baseLabel);
        document.removeEventListener("pointerdown", outside, true);
        window.removeEventListener("keydown", onEsc, true);
      }
    };
  }

  function apply() {
    const titleEl = document.getElementById("header-paper-title");
    if (!titleEl) return;
    const hex = loadColor();
    titleEl.style.color = hex || "";
  }

  function set(hex, { remember = false } = {}) {
    const norm = normalizeHex(hex);
    if (!norm) return;
    if (remember) addColor(norm);
    saveColor(norm);
    apply();
    refreshSettings();
  }

  function reset() {
    saveColor(null);
    apply();
    refreshSettings();
  }

  function openCustom(anchorEl) {
    if (!window.ColorPicker) return;
    const fallback = document.documentElement.classList.contains("dark") ? "#ffffff" : "#0f172a";
    window.ColorPicker.open({
      title: "Cor do título do cabeçalho",
      initialHex: loadColor() || fallback,
      anchorEl,
      onApply: (hex) => set(hex, { remember: true })
    });
  }

  function renderSettingsHtml() {
    const current = loadColor();
    const palette = loadPalette();
    const swatchesHtml = palette.map((hex) => {
      const isCur = current === hex;
      const isLight = hex === "#ffffff";
      const presetName = PRESET_LABELS.get(hex);
      const baseLabel = presetName ? `${presetName} (${hex})` : `Cor ${hex}`;
      const tooltip = presetName
        ? `${presetName} (${hex}) · segure ou clique direito para apagar`
        : `${hex} · segure ou clique direito para apagar`;
      return `<button type="button" data-color="${hex}" data-base-label="${escapeHtml(baseLabel)}"
        title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(baseLabel)}" aria-pressed="${isCur}"
        class="pd-title-color-swatch${isCur ? " is-current" : ""}${isLight ? " is-light" : ""}" style="background:${hex}"></button>`;
    }).join("");

    return `
      <div id="header-title-color-card" class="pd-cover-card">
        <div class="pd-title-color-head">
          <div class="min-w-0 flex-1 text-xs font-semibold text-slate-900 dark:text-white leading-tight">Cor do título do cabeçalho</div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${current ? `<span class="pd-title-color-hex">${current}</span>` : ""}
            <button id="header-title-color-reset" type="button" onclick="HeaderTitleColor.reset()"
              title="Voltar à cor padrão do tema" aria-label="Voltar à cor padrão do tema"
              class="${current ? "" : "hidden "}px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition">
              Padrão
            </button>
          </div>
        </div>
        <div id="header-title-color-strip" class="pd-title-color-strip" role="group" aria-label="Cores do título do cabeçalho">
          ${swatchesHtml}
          <button type="button" data-add="true" onclick="HeaderTitleColor.openCustom(this)"
            title="Adicionar nova cor" aria-label="Adicionar nova cor"
            class="pd-title-color-add">
            <svg fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
      </div>
    `;
  }

  function hydrateSettings(root) {
    disarm();
    const scope = root || document;
    const stripEl = scope.querySelector?.("#header-title-color-strip") || document.getElementById("header-title-color-strip");
    if (!stripEl) return;

    stripEl.querySelectorAll(".pd-title-color-swatch").forEach((btn) => {
      const hex = btn.getAttribute("data-color");
      let timer = 0;
      let held = false;
      const stop = () => clearTimeout(timer);
      btn.addEventListener("pointerdown", (e) => {
        held = false;
        stop();
        if (!e.button && _armed?.button !== btn) {
          timer = setTimeout(() => { held = true; arm(btn); }, 500);
        }
      });
      for (const type of ["pointerup", "pointerleave", "pointercancel"]) btn.addEventListener(type, stop);
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        arm(btn);
      });
      btn.addEventListener("keydown", (e) => {
        if (e.key !== "Delete") return;
        e.preventDefault();
        e.stopPropagation();
        removeColor(hex);
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (held) held = false;
        else if (_armed?.button === btn) removeColor(hex);
        else set(hex);
      });
    });

    const plusBtn = stripEl.querySelector("[data-add]");
    const strip = window.ColorPicker?.strip?.(stripEl, {
      current: loadColor(),
      onApply: (hex) => set(hex),
      skip: loadPalette(),
      before: plusBtn
    });
    strip?.style?.setProperty("--pd-color-size", "24px");
  }

  function refreshSettings() {
    const card = document.getElementById("header-title-color-card");
    if (!card) return;
    const parent = card.parentElement;
    card.outerHTML = renderSettingsHtml();
    hydrateSettings(parent);
  }

  function init() {
    apply();
    if (!_eventsBound) {
      _eventsBound = true;
      window.addEventListener("paperdash:cores", () => {
        if (document.getElementById("header-title-color-card")) refreshSettings();
      });
    }
  }

  return { init, apply, set, reset, openCustom, loadColor, loadPalette, addColor, removeColor, renderSettingsHtml, hydrateSettings };
})();
window.HeaderTitleColor = HeaderTitleColor;

/* ---------------- estilo dos ícones dos botões do cabeçalho (3D / 2D) ---------------- */
const HeaderIconStyle = (() => {
  const STORAGE_KEY = "paperdash-header-icon-style";
  const ANIM_STORAGE_KEY = "paperdash-header-icon-anim";
  const DEFAULT_STYLE = "3d";
  const STYLES = [
    { id: "3d", label: "3D" },
    { id: "2d", label: "2D" }
  ];
  const VALID_IDS = new Set(STYLES.map((s) => s.id));
  const BUTTON_MAP = {
    pdf: "header-pdf-btn",
    library: "header-library-btn",
    import: "header-import-btn",
    stopwatch: "header-stopwatch-btn",
    music: "header-music-btn",
    gdrive: "header-gdrive-btn",
    themebtn: "header-theme-btn",
    tutorial: "header-tutorial-btn",
    perf: "header-perf-btn",
    voz: "header-voice-btn",
    radial: "header-radial-btn",
    settings: "settings-btn"
  };

  const wrap2d = (inner, extraClass = "") =>
    `<svg class="pd-icon-2d${extraClass ? ` ${extraClass}` : ""}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

  // Ícones 2D clássicos preservados para alternância com o estilo 3D (com grupos animados equivalentes).
  const ICONS_2D = {
    stopwatch: wrap2d('<path d="M10 2h4M12 2v3M19.5 6.5l-1.5 1.5"/><circle cx="12" cy="13" r="8"/><g class="pd-i2d-hand"><path d="M12 9v4l2.5 2.5"/></g>'),
    music: wrap2d('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    pdf: wrap2d('<path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/><path d="M13 3.5V9h5.5M9 13h6M9 17h4"/>'),
    voz: wrap2d('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7"/>'),
    radial: wrap2d('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>'),
    themebtn:
      wrap2d('<g class="pd-i2d-sun-rotor"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></g>', "pd-theme-sun") +
      wrap2d('<g class="pd-i2d-moon-rotor"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></g>', "pd-theme-moon"),
    perf: wrap2d('<path d="M3.5 17a8.5 8.5 0 1 1 17 0"/><g class="pd-i2d-needle"><path d="M12 17l4-6"/></g>'),
    tutorial: wrap2d('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3z"/>'),
    gdrive: wrap2d('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    import: wrap2d('<path d="M12 5v14m7-7H5"/>'),
    library: wrap2d('<path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.500 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.500 18s3.332.477 4.500 1.253m0-13C13.168 5.477 14.754 5 16.500 5c1.747 0 3.332.477 4.500 1.253v13C19.832 18.477 18.247 18 16.500 18c-1.746 0-3.332.477-4.500 1.253"/>'),
    settings: wrap2d('<g class="pd-i2d-gear-rotor"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></g>')
  };

  let _icons3d = null;

  function captureOriginal3d() {
    if (_icons3d) return _icons3d;
    _icons3d = {};
    for (const [key, btnId] of Object.entries(BUTTON_MAP)) {
      const btn = document.getElementById(btnId);
      if (!btn) continue;
      const svgs = Array.from(btn.children).filter((el) => el.tagName?.toLowerCase() === "svg" && el.classList.contains("pd-icon-3d"));
      if (svgs.length) _icons3d[key] = svgs.map((el) => el.outerHTML).join("");
    }
    return _icons3d;
  }

  function get() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_IDS.has(saved)) return saved;
    } catch (e) { }
    return DEFAULT_STYLE;
  }

  function animationsEnabled() {
    try {
      return localStorage.getItem(ANIM_STORAGE_KEY) !== "0";
    } catch (e) {
      return true;
    }
  }

  function applyAnimations(enabled = animationsEnabled()) {
    document.documentElement.dataset.headerIconAnim = enabled ? "on" : "off";
  }

  function setAnimations(enabled) {
    const next = !!enabled;
    try {
      if (next) localStorage.removeItem(ANIM_STORAGE_KEY);
      else localStorage.setItem(ANIM_STORAGE_KEY, "0");
    } catch (e) { }
    applyAnimations(next);
    refreshSettingsCard();
  }

  function toggleAnimations() {
    setAnimations(!animationsEnabled());
  }

  function refreshSettingsCard() {
    const card = document.getElementById("header-icon-style-card");
    if (card) card.outerHTML = renderSettingsHtml();
  }

  function getIconMarkup(key, style = get()) {
    const originals = captureOriginal3d();
    if (style === "2d") return ICONS_2D[key] || originals[key] || "";
    return originals[key] || ICONS_2D[key] || "";
  }

  function apply(style = get()) {
    const target = VALID_IDS.has(style) ? style : DEFAULT_STYLE;
    captureOriginal3d();
    document.documentElement.dataset.headerIconStyle = target;
    applyAnimations();
    for (const [key, btnId] of Object.entries(BUTTON_MAP)) {
      const btn = document.getElementById(btnId);
      const markup = getIconMarkup(key, target);
      if (!btn || !markup) continue;
      // Evita que trocar o SVG no botão de backup reative uma animação antiga de salvamento
      if (btnId === "header-gdrive-btn") btn.classList.remove("is-autosaved", "is-autosave-fail");
      Array.from(btn.children).forEach((child) => {
        if (child.tagName?.toLowerCase() === "svg") child.remove();
      });
      btn.insertAdjacentHTML("afterbegin", markup);
    }
  }

  function set(style) {
    const next = VALID_IDS.has(style) ? style : DEFAULT_STYLE;
    try {
      if (next === DEFAULT_STYLE) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch (e) { }
    apply(next);
    if (typeof renderAppSettingsOptions === "function") renderAppSettingsOptions();
  }

  function renderToggleIcon(key) {
    return getIconMarkup(key, get());
  }

  function renderSettingsHtml() {
    const current = get();
    const animOn = animationsEnabled();
    const optionsHtml = STYLES.map((style) => {
      const selected = current === style.id;
      const preview = getIconMarkup("settings", style.id);
      return `
        <button type="button" onclick="HeaderIconStyle.set('${style.id}')"
          aria-pressed="${selected}"
          class="pd-icon-style-opt${selected ? " is-selected" : ""}">
          <span class="pd-icon-style-preview" aria-hidden="true">${preview}</span>
          <strong class="pd-icon-style-label">${escapeHtml(style.label)}</strong>
        </button>
      `;
    }).join("");

    return `
      <div id="header-icon-style-card" class="pd-cover-card">
        <div class="text-xs font-semibold text-slate-900 dark:text-white leading-tight">Estilo dos ícones do cabeçalho</div>
        <div class="pd-icon-style-grid" role="group" aria-label="Estilo dos ícones do cabeçalho">
          ${optionsHtml}
        </div>
        <button type="button" role="switch" aria-checked="${animOn}" onclick="HeaderIconStyle.toggleAnimations()" class="opt-toggle">
          <b>Animações dos ícones</b>
          <span>Efeitos ao passar o mouse nos botões do cabeçalho.</span>
        </button>
      </div>
    `;
  }

  function init() {
    captureOriginal3d();
    apply();
  }

  return { init, apply, get, set, animationsEnabled, setAnimations, toggleAnimations, STYLES, renderToggleIcon, renderSettingsHtml };
})();
window.HeaderIconStyle = HeaderIconStyle;

/* ---------------- sombra do título do cabeçalho ---------------- */
const HeaderTitleShadow = (() => {
  const STORAGE_KEY = "paperdash-header-title-shadow";

  function enabled() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== "0";
    } catch (e) {
      return true;
    }
  }

  function apply(on = enabled()) {
    document.documentElement.dataset.headerTitleShadow = on ? "on" : "off";
  }

  function set(on) {
    const next = !!on;
    try {
      if (next) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, "0");
    } catch (e) { }
    apply(next);
    const btn = document.getElementById("header-title-shadow-toggle");
    if (btn) btn.setAttribute("aria-checked", String(next));
  }

  function toggle() {
    set(!enabled());
  }

  function renderSettingsHtml() {
    const on = enabled();
    return `
      <button id="header-title-shadow-toggle" type="button" role="switch" aria-checked="${on}"
        onclick="HeaderTitleShadow.toggle()" class="opt-toggle">
        <b>Sombra do título do cabeçalho</b>
        <span>Realça as letras do título e do subtítulo no topo.</span>
      </button>
    `;
  }

  function init() {
    apply();
  }

  return { init, apply, enabled, set, toggle, renderSettingsHtml };
})();
window.HeaderTitleShadow = HeaderTitleShadow;
