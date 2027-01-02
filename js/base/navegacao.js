/* Barra lateral e navegação do celular: ordem, abas ocultas, arrastar, menus e troca de aba. */

function getNavTabOrder() {
  const defaultIds = MODULES.map(m => m.id);
  const validIds = new Set(defaultIds);
  try {
    const raw = localStorage.getItem("paperdash-nav-tab-order");
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return defaultIds;
    const seen = new Set();
    const clean = [];
    for (const id of parsed) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        clean.push(id);
      }
    }
    for (const id of defaultIds) {
      if (!seen.has(id)) clean.push(id);
    }
    return clean;
  } catch (e) {
    return defaultIds;
  }
}

function saveNavTabOrder(orderIds) {
  try {
    localStorage.setItem("paperdash-nav-tab-order", JSON.stringify(orderIds));
  } catch (e) { }
}

function getOrderedModules() {
  const order = getNavTabOrder();
  const byId = new Map(MODULES.map(m => [m.id, m]));
  return order.map(id => byId.get(id)).filter(Boolean);
}

// Abas ocultas da barra lateral por projeto (user_state.hidden_nav_tabs).
// Sem definição no projeto, herda a preferência global do localStorage.
function saveHiddenNavTabs(hiddenList) {
  const clean = Array.from(new Set(hiddenList));
  if (APP.currentUserState) {
    APP.currentUserState.hidden_nav_tabs = clean;
    persistUserState(APP.currentUserState);
    return;
  }
  try {
    localStorage.setItem("paperdash-hidden-nav-tabs", JSON.stringify(clean));
  } catch (e) { }
}

function getHiddenNavTabs() {
  try {
    const projectHidden = APP.currentUserState?.hidden_nav_tabs;
    let parsed;
    if (Array.isArray(projectHidden)) {
      parsed = projectHidden;
    } else {
      const raw = localStorage.getItem("paperdash-hidden-nav-tabs");
      parsed = raw ? JSON.parse(raw) : [];
    }
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set(MODULES.map(m => m.id));
    const hidden = parsed.filter(id => validIds.has(id));
    // A barra nunca fica vazia: com tudo oculto, volta a mostrar todos
    return new Set(hidden).size < MODULES.length ? hidden : [];
  } catch (e) {
    return [];
  }
}

function isNavTabHidden(tabId) {
  return getHiddenNavTabs().includes(tabId);
}

// Ao trocar de projeto, evita ficar em uma aba que está oculta na barra lateral dele
function ensureVisibleActiveTab() {
  const hidden = new Set(getHiddenNavTabs());
  if (!hidden.size) return false;
  const visible = getOrderedModules().filter(m => !hidden.has(m.id));
  if (!visible.length) return false;
  if (hidden.has(APP.lastStudyTab)) {
    const fallbackStudy = visible.find(m => m.id !== "pdf") || visible[0];
    if (fallbackStudy) APP.lastStudyTab = fallbackStudy.id;
  }
  if (hidden.has(APP.activeTab)) {
    APP.activeTab = visible[0].id;
    return true;
  }
  return false;
}

function focusOnlyNavTab(targetId) {
  if (!MODULES.some(m => m.id === targetId)) return;
  const hidden = MODULES.filter(m => m.id !== targetId).map(m => m.id);
  saveHiddenNavTabs(hidden);
  if (targetId !== "pdf") APP.lastStudyTab = targetId;
  if (APP.activeTab !== targetId) {
    switchTab(targetId);
  } else {
    renderNavigation();
  }
  renderAppSettingsOptions();
  const label = MODULES.find(m => m.id === targetId)?.label || targetId;
  showToast(`Exibindo apenas: ${label}.`, "info");
}

function showAllNavTabs() {
  saveHiddenNavTabs([]);
  renderNavigation();
  renderAppSettingsOptions();
  showToast("Todos os menus laterais ativados.", "info");
}

function setHiddenNavTab(tabId, hide) {
  const hidden = new Set(getHiddenNavTabs());
  if (hide) {
    if (hidden.has(tabId)) return false;
    const remainingVisible = MODULES.filter(m => m.id !== tabId && !hidden.has(m.id));
    if (!remainingVisible.length) {
      showToast("Mantenha pelo menos um ícone visível na barra lateral.", "info");
      return false;
    }
    hidden.add(tabId);
  } else {
    if (!hidden.has(tabId)) return false;
    hidden.delete(tabId);
  }
  saveHiddenNavTabs(Array.from(hidden));

  const orderedModules = getOrderedModules();
  const visibleModules = orderedModules.filter(m => !hidden.has(m.id));
  if (hidden.has(APP.lastStudyTab)) {
    const fallbackStudy = visibleModules.find(m => m.id !== "pdf") || visibleModules[0];
    if (fallbackStudy) APP.lastStudyTab = fallbackStudy.id;
  }
  if (hidden.has(APP.activeTab) && visibleModules.length) {
    switchTab(visibleModules[0].id);
  } else {
    renderNavigation();
  }
  renderAppSettingsOptions();
  return true;
}

function toggleHiddenNavTab(tabId) {
  setHiddenNavTab(tabId, !isNavTabHidden(tabId));
}

// Setas para cima e para baixo trocam de menu, na ordem da barra lateral
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  // Quem está digitando ou com uma janela aberta continua usando as setas normalmente
  if (e.target.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
  const dialogs = document.querySelectorAll("[id$='-modal'], [role='dialog'], #pdf-link-picker");
  if (Array.from(dialogs).some(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden")) return;

  const hasPaper = !!APP.currentPaper;
  const tabs = getOrderedModules().filter(m => !isNavTabHidden(m.id) && (hasPaper || !m.needsPaper)).map(m => m.id);
  if (!tabs.length) return;
  e.preventDefault();
  const i = tabs.indexOf(APP.activeTab);
  const step = e.key === "ArrowDown" ? 1 : -1;
  switchTab(tabs[i < 0 ? 0 : (i + step + tabs.length) % tabs.length]);
});

function moduleNavClass(id) {
  return ModuleState.canOpen(id) ? "" : "storage-nav-missing ";
}

// Destaque da barra lateral: uma tecla roxa só, que desliza por cima das outras até o módulo aberto e lá afunda.
// Fica entre o fundo e o ícone dos botões, então os desenhos continuam à vista enquanto ela passa
let _navGlide = null; // { id, from, start, duration }: o deslize em andamento

function navGliderTop(nav) {
  const glider = nav.querySelector(".nav-glider");
  return glider?.offsetHeight ? glider.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop : null;
}

function placeNavGlider(nav, from = null) {
  const button = nav.querySelector('[data-active="true"]')?.closest("button");
  nav.querySelector(".nav-glider")?.remove();
  if (!button) { _navGlide = null; return; }
  const glider = document.createElement("div");
  glider.className = "nav-glider";
  glider.setAttribute("aria-hidden", "true");
  glider.style.top = `${button.offsetTop}px`;
  glider.style.height = `${button.offsetHeight}px`;
  nav.appendChild(glider);
  if (!nav._gliderWatch && typeof ResizeObserver === "function") {
    // Barra que estava escondida, ou que mudou de altura: o destaque volta para o lugar
    nav._gliderWatch = new ResizeObserver(() => {
      const open = nav.querySelector('[data-active="true"]')?.closest("button"), el = nav.querySelector(".nav-glider");
      if (!open || !el) return;
      el.style.top = `${open.offsetTop}px`;
      el.style.height = `${open.offsetHeight}px`;
    });
    nav._gliderWatch.observe(nav);
  }

  const id = button.dataset.navTabId, now = performance.now();
  const same = _navGlide?.id === id;
  const going = same && now - _navGlide.start < _navGlide.duration; // a barra foi redesenhada no meio do deslize
  if (!going) {
    const known = _navGlide && !same && from !== null && button.offsetHeight > 0;
    const steps = known ? Math.abs(from - button.offsetTop) / Math.max(1, button.offsetHeight) : 0;
    _navGlide = { id, from: known ? from : null, start: now, duration: known ? Math.min(760, 420 + steps * 45) : 0 };
  }
  if (!_navGlide.duration || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const raised = "inset 0 1px 0 #a5b4fc, inset 0 0 0 #a5b4fc, 3px 3px 0 #312e81, 2px 6px 6px rgba(49, 46, 129, 0.55)";
  const quiet = document.documentElement.classList.contains("dark") ? "#cbd5e1" : "#475569";
  const { duration, start } = _navGlide, delta = _navGlide.from - button.offsetTop;
  const run = (el, frames) => { const a = el.animate(frames, { duration }); a.currentTime = now - start; };
  run(glider, [
    { transform: `translate(0, ${delta}px)`, boxShadow: raised, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    { transform: "translate(0, 0)", boxShadow: raised, offset: 0.68, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
    { transform: "scale(0.94)", offset: 0.86, easing: "ease-out" },
    {}
  ]);
  for (const el of button.children) {
    run(el, [
      { color: quiet, transform: "none", offset: 0 },
      { color: quiet, transform: "none", offset: 0.5 },
      { color: "#fff", transform: "none", offset: 0.68 },
      { transform: "scale(0.84)", offset: 0.86 },
      {}
    ]);
  }
}

// Módulo aberto, para voltar a ele ao recarregar: primeiro o desta aba do navegador; numa aba nova, o último usado
const LAST_TAB_KEY = "paperdash-last-tab";

// Guarda o último módulo de trabalho aberto no projeto (ignora a tela oculta de Armazenamento)
function rememberProjectTab(tabId = APP.activeTab) {
  if (!APP.currentUserState || !tabId || tabId === "armazenamento") return;
  if (!MODULES.some(m => m.id === tabId)) return;
  if (APP.currentUserState.last_tab === tabId) return;
  APP.currentUserState.last_tab = tabId;
  return persistUserState(APP.currentUserState);
}

// Restaura o último módulo aberto neste projeto, com fallback se estiver oculto ou não baixado
function restoreProjectTab() {
  const saved = APP.currentUserState?.last_tab;
  if (typeof saved !== "string" || !saved || saved === "armazenamento") return false;
  const valid = getOrderedModules().some(m => m.id === saved);
  const canOpen = typeof ModuleState === "undefined" || ModuleState.canOpen(saved);
  if (valid && canOpen && !isNavTabHidden(saved)) {
    APP.activeTab = saved;
    if (saved !== "pdf") APP.lastStudyTab = saved;
    return true;
  }
  const fallback = getOrderedModules().find(m => !isNavTabHidden(m.id) && (typeof ModuleState === "undefined" || ModuleState.canOpen(m.id)));
  if (fallback) {
    APP.activeTab = fallback.id;
    if (fallback.id !== "pdf") APP.lastStudyTab = fallback.id;
    return true;
  }
  return false;
}

function rememberActiveTab() {
  try {
    sessionStorage.setItem(LAST_TAB_KEY, APP.activeTab);
    localStorage.setItem(LAST_TAB_KEY, APP.activeTab);
  } catch (_) { /* sem armazenamento, a página abre no primeiro módulo */ }
  rememberProjectTab(APP.activeTab);
}

function restoreActiveTab() {
  let saved = null;
  try { saved = sessionStorage.getItem(LAST_TAB_KEY) || localStorage.getItem(LAST_TAB_KEY); } catch (_) { return; }
  if (!saved || (saved !== "armazenamento" && !getOrderedModules().some(m => m.id === saved)) || !ModuleState.canOpen(saved)) return;
  APP.activeTab = saved;
  if (saved !== "pdf" && saved !== "armazenamento") APP.lastStudyTab = saved;
}

function renderNavigation() {
  rememberActiveTab();
  const desktop = document.getElementById("desktop-nav");
  const mobile = document.getElementById("mobile-nav");
  const hasPaper = !!APP.currentPaper;
  const visibleModules = getOrderedModules().filter(m => !isNavTabHidden(m.id));

  const gliderTop = navGliderTop(desktop);
  desktop.innerHTML = visibleModules.map(m => {
    const enabled = hasPaper || !m.needsPaper;
    const active = enabled && APP.activeTab === m.id;
    return `
      <button data-nav-tab-id="${m.id}" onclick="switchTab('${m.id}')" title="${m.label} (arraste para reordenar)" aria-label="${m.label}" style="touch-action:none;" class="${moduleNavClass(m.id)}${active ? 'is-open-tab ' : ''}relative w-full flex items-center py-2 rounded-xl text-sm font-medium transition-colors duration-200 select-none ${active ? 'text-violet-700 dark:text-violet-300 font-semibold' : enabled ? 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60' : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/60 dark:hover:bg-slate-800/40'}">
        <span class="nav-icon-3d" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="sidebar-label truncate">${m.label}</span>
      </button>
    `;
  }).join("");
  placeNavGlider(desktop, gliderTop);

  const MOBILE_NAV_MAX = 6;
  const isEnabled = (m) => hasPaper || !m.needsPaper;
  const useOverflow = visibleModules.length > MOBILE_NAV_MAX;
  const mainMods = useOverflow ? visibleModules.slice(0, MOBILE_NAV_MAX - 1) : visibleModules;
  const moreMods = useOverflow ? visibleModules.slice(MOBILE_NAV_MAX - 1) : [];
  const mobileBtn = (m, onclick, forceActive = false) => {
    const enabled = forceActive || isEnabled(m);
    const active = forceActive || (enabled && APP.activeTab === m.id);
    return `
      <button onclick="${onclick}" class="${moduleNavClass(m.id)}flex flex-col items-center justify-center py-1 rounded-lg transition-all duration-200 ${active ? 'text-brand-600 dark:text-brand-400 font-semibold' : enabled ? 'text-slate-500 dark:text-slate-400' : 'text-slate-400 dark:text-slate-600'}">
        <span class="nav-icon-3d mb-0.5 !w-7 !h-7" data-active="${active ? 'true' : 'false'}">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
        </span>
        <span class="text-[10px] leading-tight truncate max-w-full">${m.short}</span>
      </button>
    `;
  };

  if (mobile) {
    mobile.style.gridTemplateColumns = `repeat(${Math.max(1, mainMods.length + (useOverflow ? 1 : 0))}, minmax(0, 1fr))`;
    let html = mainMods.map(m => mobileBtn(m, `switchTab('${m.id}')`)).join("");
    if (useOverflow) {
      const moreActive = moreMods.some(m => isEnabled(m) && APP.activeTab === m.id);
      html += mobileBtn({
        id: "__more",
        short: "Mais",
        icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h.01M12 12h.01M19 12h.01"/>'
      }, "toggleMobileMoreSheet()", moreActive);
    }
    mobile.innerHTML = html;
  }
  renderMobileMoreSheet(moreMods, isEnabled);
  for (const module of allModules()) studioOf(module)?.onNavigationChange?.();
}

function renderMobileMoreSheet(moreMods, isEnabled) {
  let sheet = document.getElementById("mobile-more-sheet");
  if (!moreMods.length) {
    if (sheet) sheet.remove();
    return;
  }
  if (!sheet) {
    sheet = document.createElement("div");
    sheet.id = "mobile-more-sheet";
    sheet.className = "mobile-more-sheet hidden";
    document.body.appendChild(sheet);
  }
  const wasOpen = !sheet.classList.contains("hidden");
  sheet.innerHTML = `
    <div class="mobile-more-backdrop" onclick="toggleMobileMoreSheet(false)"></div>
    <div class="mobile-more-panel">
      <div class="mobile-more-handle"></div>
      <div class="mobile-more-grid">
        ${moreMods.map(m => {
          const enabled = isEnabled(m);
          const active = enabled && APP.activeTab === m.id;
          return `
            <button onclick="toggleMobileMoreSheet(false);switchTab('${m.id}')" class="mobile-more-item ${moduleNavClass(m.id)}${active ? 'is-active' : ''} ${enabled ? '' : 'is-disabled'}">
              <span class="nav-icon-3d mb-0.5 !w-7 !h-7" data-active="${active ? 'true' : 'false'}">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>
              </span>
              <span>${m.short}</span>
            </button>`;
        }).join("")}
      </div>
    </div>`;
  sheet.classList.toggle("hidden", !wasOpen);
}

function toggleMobileMoreSheet(force) {
  const sheet = document.getElementById("mobile-more-sheet");
  if (!sheet) return;
  const open = typeof force === "boolean" ? force : sheet.classList.contains("hidden");
  sheet.classList.toggle("hidden", !open);
}

function triggerTabEnterAnim(el) {
  if (!el) return;
  el.classList.remove("tab-panel-leave", "tab-panel-enter");
  void el.offsetWidth;
  el.classList.add("tab-panel-enter");
  clearTimeout(el._tabEnterTimer);
  el._tabEnterTimer = setTimeout(() => el.classList.remove("tab-panel-enter"), 380);
}

let _navDragState = null;
let _navPressTimer = null;
let _navDragSuppressClickUntil = 0;

function cancelNavPendingPress() {
  if (_navPressTimer) {
    clearTimeout(_navPressTimer);
    _navPressTimer = null;
  }
}

function setNavGhostPos(st, clientX, clientY) {
  if (!st?.ghostEl) return;
  const x = clientX - st.offsetX;
  const y = clientY - st.offsetY;
  st.ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function activateNavDrag(st, clientX, clientY) {
  cancelNavPendingPress();
  if (!st || st.active) return;
  st.active = true;

  const ghost = st.sourceEl.cloneNode(true);
  ghost.removeAttribute("onclick");
  ghost.classList.add("nav-drag-ghost");
  const sidebar = document.getElementById("desktop-sidebar");
  if (sidebar?.dataset.collapsed === "true") {
    ghost.dataset.collapsed = "true";
  }
  ghost.style.width = `${st.width}px`;
  ghost.style.height = `${st.height}px`;
  document.body.appendChild(ghost);
  st.ghostEl = ghost;
  setNavGhostPos(st, clientX, clientY);

  const placeholder = document.createElement("div");
  placeholder.className = "nav-drop-placeholder";
  placeholder.style.height = `${Math.max(32, st.height)}px`;
  st.placeholderEl = placeholder;

  st.sourceEl.classList.add("is-nav-dragging");
  st.sourceEl.parentNode.insertBefore(placeholder, st.sourceEl.nextSibling);
  document.body.classList.add("nav-dragging-active");

  const nav = document.getElementById("desktop-nav");
  try { nav?.setPointerCapture(st.pointerId); } catch (_) { }
}

function closeNavTabContextMenu() {
  document.getElementById("nav-tab-context-menu")?.remove();
}

// Nas Configurações, o botão direito (ou segurar parado) num ícone oferece deixar só ele; arrastar pelos ícones liga ou desliga vários de uma vez.
const NAV_TOGGLE = "#app-sidebar-visibility-options .pd-tog";
const NAV_TOGGLE_ROW = "#app-sidebar-visibility-options .pd-tog-row";
function navModuleOfToggle(toggle) {
  return toggle?.parentElement ? getOrderedModules()[Array.from(toggle.parentElement.children).indexOf(toggle)] : null;
}
function openOnlyNavMenu(toggle, x, y) {
  const module = navModuleOfToggle(toggle);
  if (module) openNavTabContextMenu(module.id, x, y, module.label);
}

document.addEventListener("contextmenu", (e) => {
  const toggle = e.target.closest?.(NAV_TOGGLE);
  if (!toggle) return;
  e.preventDefault();
  openOnlyNavMenu(toggle, e.clientX, e.clientY);
});

(function bindNavToggleGestures() {
  let press = null;
  let drag = null;
  let suppressClick = false;
  let suppressTimer = null;
  const armSuppressClick = () => {
    suppressClick = true;
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => { suppressClick = false; }, 120);
  };
  const cancelPress = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  const finish = () => {
    cancelPress();
    if (drag?.active) armSuppressClick();
    drag = null;
  };
  const applyOver = (toggle) => {
    const mod = navModuleOfToggle(toggle);
    if (!mod || !drag) return;
    if (drag.targetHide === null) drag.targetHide = !isNavTabHidden(mod.id);
    if (drag.visited.has(mod.id)) return;
    drag.visited.add(mod.id);
    setHiddenNavTab(mod.id, drag.targetHide);
  };
  document.addEventListener("pointerdown", (e) => {
    cancelPress();
    drag = null;
    suppressClick = false;
    if (e.button !== 0) return;
    const toggle = e.target.closest?.(NAV_TOGGLE);
    const row = toggle || e.target.closest?.(NAV_TOGGLE_ROW);
    if (!row) return;
    const { clientX: x, clientY: y, pointerId } = e;
    const startMod = navModuleOfToggle(toggle);
    drag = {
      pointerId, x, y,
      startId: startMod ? startMod.id : null,
      targetHide: startMod ? !isNavTabHidden(startMod.id) : null,
      active: false,
      visited: new Set()
    };
    if (toggle) {
      press = {
        x, y,
        timer: setTimeout(() => {
          press = null;
          drag = null;
          armSuppressClick();
          openOnlyNavMenu(toggle, x, y);
        }, 500)
      };
    }
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) { finish(); return; }
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(NAV_TOGGLE);
    const hitMod = navModuleOfToggle(hit);
    const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6;
    if (!drag.active) {
      if (!moved && (!hitMod || hitMod.id === drag.startId)) return;
      cancelPress();
      drag.active = true;
      if (drag.startId && drag.targetHide !== null) {
        drag.visited.add(drag.startId);
        setHiddenNavTab(drag.startId, drag.targetHide);
      }
    }
    e.preventDefault();
    if (hit) applyOver(hit);
  });
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);
  document.addEventListener("click", (e) => {
    if (!suppressClick || !e.target.closest?.(NAV_TOGGLE)) return;
    suppressClick = false;
    clearTimeout(suppressTimer);
    e.preventDefault();
    e.stopPropagation();
  }, true);
})();

// Botão direito num canto vazio da barra lateral: traz todos os ícones de volta sem abrir as Configurações.
document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest?.("#desktop-sidebar") || e.target.closest("button")) return;
  e.preventDefault();
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  menu.className = "fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
  menu.innerHTML = `<button type="button" class="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left">
    <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg><span>Mostrar todos</span></button>`;
  menu.firstElementChild.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    showAllNavTabs();
  });
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - r.width - 8, e.clientX)))}px`;
  menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - r.height - 8, e.clientY)))}px`;
});

function openNavTabContextMenu(tabId, clientX, clientY, onlyLabel = "") {
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  if (onlyLabel) {
    menu.dataset.only = "true";
    menu.className = "fixed pd-nav-only-menu";
  } else {
    menu.className = "fixed z-[70] min-w-[120px] p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
  }

  const btn = document.createElement("button");
  btn.type = "button";
  if (onlyLabel) {
    btn.className = "pd-nav-only-btn";
    btn.innerHTML = `<span class="pd-nav-only-icon" aria-hidden="true"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg></span><span class="pd-nav-only-label">Apenas ${escapeHtml(onlyLabel)}</span>`;
  } else {
    btn.className = "w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left";
    btn.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/></svg><span>Ocultar</span>`;
  }
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    if (onlyLabel) focusOnlyNavTab(tabId);
    else toggleHiddenNavTab(tabId);
  });

  menu.appendChild(btn);
  if (!onlyLabel) {
    const only = document.createElement("button");
    only.type = "button";
    only.className = btn.className;
    only.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg><span>Mostrar apenas</span>`;
    only.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeNavTabContextMenu();
      focusOnlyNavTab(tabId);
    });
    menu.appendChild(only);
  }
  document.body.appendChild(menu);

  const r = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - r.width - 8, clientX));
  const top = Math.max(8, Math.min(window.innerHeight - r.height - 8, clientY));
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function initDesktopNavDrag() {
  if (window._desktopNavDragBound) return;
  window._desktopNavDragBound = true;

  document.addEventListener("contextmenu", (e) => {
    const btn = e.target.closest("#desktop-nav button[data-nav-tab-id]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    cancelNavPendingPress();
    openNavTabContextMenu(btn.dataset.navTabId, e.clientX, e.clientY);
  });

  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#nav-tab-context-menu")) {
      closeNavTabContextMenu();
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const btn = e.target.closest("#desktop-nav button[data-nav-tab-id]");
    if (!btn) return;
    cancelNavPendingPress();
    const rect = btn.getBoundingClientRect();
    const candidate = {
      id: btn.dataset.navTabId,
      sourceEl: btn,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      ghostEl: null,
      placeholderEl: null
    };
    _navDragState = candidate;
    _navPressTimer = setTimeout(() => {
      if (_navDragState && _navDragState.pointerId === e.pointerId && !_navDragState.active) {
        activateNavDrag(_navDragState, _navDragState.lastX, _navDragState.lastY);
      }
    }, 210);
  });

  document.addEventListener("pointermove", (e) => {
    const st = _navDragState;
    if (!st || e.pointerId !== st.pointerId) return;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (!st.active) {
      if (st.pointerType === "mouse") {
        if (dist < 6) return;
        activateNavDrag(st, e.clientX, e.clientY);
      } else if (dist > 12) {
        cancelNavPendingPress();
        _navDragState = null;
        return;
      } else {
        return;
      }
    }

    setNavGhostPos(st, e.clientX, e.clientY);

    const nav = document.getElementById("desktop-nav");
    if (!nav || !st.placeholderEl) return;
    const siblings = Array.from(nav.querySelectorAll("button[data-nav-tab-id]")).filter(el => el !== st.sourceEl);
    let insertBeforeEl = null;
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) {
        insertBeforeEl = sib;
        break;
      }
    }
    if (insertBeforeEl) {
      if (st.placeholderEl.nextSibling !== insertBeforeEl) {
        nav.insertBefore(st.placeholderEl, insertBeforeEl);
      }
    } else if (nav.lastElementChild !== st.placeholderEl) {
      nav.appendChild(st.placeholderEl);
    }
  });

  const finishNavDrag = (e, commit) => {
    cancelNavPendingPress();
    const st = _navDragState;
    if (!st || (e && e.pointerId !== st.pointerId)) return;
    _navDragState = null;
    if (!st.active) return;

    _navDragSuppressClickUntil = Date.now() + 260;
    const nav = document.getElementById("desktop-nav");
    let visibleOrder = null;
    if (commit && nav && st.placeholderEl && st.placeholderEl.parentNode === nav) {
      visibleOrder = [];
      for (const child of Array.from(nav.children)) {
        if (child === st.placeholderEl) {
          visibleOrder.push(st.id);
        } else if (child !== st.sourceEl && child.dataset?.navTabId) {
          visibleOrder.push(child.dataset.navTabId);
        }
      }
    }

    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.sourceEl?.classList.remove("is-nav-dragging");
    document.body.classList.remove("nav-dragging-active");
    try { nav?.releasePointerCapture(st.pointerId); } catch (_) { }

    if (visibleOrder && visibleOrder.length) {
      const fullOrder = getNavTabOrder();
      const visibleSet = new Set(visibleOrder);
      let vIdx = 0;
      const nextOrder = fullOrder.map(id => (visibleSet.has(id) ? visibleOrder[vIdx++] : id));
      saveNavTabOrder(nextOrder);
      renderNavigation();
      const settingsModal = document.getElementById("app-settings-modal");
      if (settingsModal && !settingsModal.classList.contains("hidden")) {
        renderAppSettingsOptions();
      }
    }
  };

  document.addEventListener("pointerup", (e) => finishNavDrag(e, true));
  document.addEventListener("pointercancel", (e) => finishNavDrag(e, false));
}

function switchTab(tabId, evenHidden = false) {
  if (Date.now() < _navDragSuppressClickUntil) return;
  if (!evenHidden && isNavTabHidden(tabId)) {
    showToast("Esta aba está oculta nas Configurações.", "info");
    return;
  }
  if (tabId === APP.activeTab) return;
  const prevTab = APP.activeTab;
  if (!APP.tabScrollPositions) APP.tabScrollPositions = {};
  if (prevTab) APP.tabScrollPositions[prevTab] = window.scrollY || window.pageYOffset || 0;
  if (tabId !== "pdf" && tabId !== "armazenamento") APP.lastStudyTab = tabId;
  APP.activeTab = tabId;
  rememberProjectTab(tabId);
  hideGlossaryPopover();
  if (typeof clearSectionPendingSelection === "function") clearSectionPendingSelection();
  renderNavigation();

  const main = document.getElementById("main-content");
  const panel = document.getElementById("pdf-panel");
  const outgoing = prevTab === "pdf" ? panel : main;

  clearTimeout(APP._tabSwitchTimer);
  if (main) main.classList.remove("tab-panel-enter");
  if (panel) panel.classList.remove("tab-panel-enter");

  if (outgoing && !outgoing.classList.contains("hidden")) {
    outgoing.classList.add("tab-panel-leave");
  }

  APP._tabSwitchTimer = setTimeout(() => {
    if (main) main.classList.remove("tab-panel-leave");
    if (panel) panel.classList.remove("tab-panel-leave");
    renderActiveModule();
    const incoming = APP.activeTab === "pdf" ? panel : main;
    triggerTabEnterAnim(incoming);
    const savedY = (APP.tabScrollPositions && APP.tabScrollPositions[APP.activeTab]) || 0;
    if (savedY > 0) {
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: "auto" }));
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, 140);
}

function applySidebarState(collapsed) {
  APP.sidebarCollapsed = !!collapsed;
  const aside = document.getElementById("desktop-sidebar");
  const btn = document.getElementById("sidebar-toggle-btn");
  if (aside) aside.setAttribute("data-collapsed", APP.sidebarCollapsed ? "true" : "false");
  if (btn) {
    const label = APP.sidebarCollapsed ? "Expandir menu lateral" : "Recolher menu lateral";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-expanded", APP.sidebarCollapsed ? "false" : "true");
  }
}

function initSidebar() {
  const saved = localStorage.getItem("paperdash-sidebar-collapsed") === "true";
  applySidebarState(saved);
  if (localStorage.getItem("paperdash-sidebar-hidden") === "1") setSidebarHidden(true);
}

// Barra lateral oculta: some por inteiro; o botão que a traz de volta só aparece com o mouse no lugar dele.
function isSidebarHidden() {
  return document.getElementById("desktop-sidebar")?.dataset.hidden === "true";
}

function setSidebarHidden(hidden) {
  const aside = document.getElementById("desktop-sidebar");
  const btn = document.getElementById("sidebar-toggle-btn");
  if (!aside || !btn) return;
  aside.dataset.hidden = String(!!hidden);
  try {
    localStorage.setItem("paperdash-sidebar-hidden", hidden ? "1" : "0");
  } catch (e) { }
  if (hidden) {
    btn.title = "Mostrar barra lateral";
    btn.setAttribute("aria-label", "Mostrar barra lateral");
  } else {
    applySidebarState(APP.sidebarCollapsed); // devolve o título de recolher/expandir
  }
  // quem desenha pelo tamanho da janela se ajusta depois da transição de largura
  setTimeout(() => window.dispatchEvent(new Event("resize")), 850);
}

function openSidebarHideMenu(x, y) {
  closeNavTabContextMenu();
  const menu = document.createElement("div");
  menu.id = "nav-tab-context-menu";
  menu.className = "fixed p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl";
  menu.innerHTML = `<button type="button" class="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left">
    <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M16 9l-3 3 3 3"/></svg><span>Ocultar barra lateral</span></button>`;
  menu.firstElementChild.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeNavTabContextMenu();
    setSidebarHidden(true);
  });
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - r.width - 8, x)))}px`;
  menu.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - r.height - 8, y)))}px`;
}

document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest?.("#sidebar-toggle-btn")) return;
  e.preventDefault();
  if (isSidebarHidden()) setSidebarHidden(false);
  else openSidebarHideMenu(e.clientX, e.clientY);
});

function toggleSidebar() {
  if (isSidebarHidden()) return setSidebarHidden(false);
  applySidebarState(!APP.sidebarCollapsed);
  localStorage.setItem("paperdash-sidebar-collapsed", APP.sidebarCollapsed ? "true" : "false");
}
