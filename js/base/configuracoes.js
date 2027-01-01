/* Tema claro ou escuro e a janela de Configurações. */

function initTheme() {
  const saved = localStorage.getItem("paperdash-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = saved === "dark" || (!saved && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

function getCurrentTheme() {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function setTheme(theme) {
  if (theme !== "light" && theme !== "dark") return;
  const isDark = theme === "dark";
  document.documentElement.classList.add("theme-anim");
  clearTimeout(setTheme.timer);
  setTheme.timer = setTimeout(() => document.documentElement.classList.remove("theme-anim"), 450);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  localStorage.setItem("paperdash-theme", theme);
  renderAppSettingsOptions();
  studioOf(moduleOfTab(APP.activeTab))?.onThemeChange?.(APP.activeTab);
}

function toggleTheme() {
  setTheme(getCurrentTheme() === "dark" ? "light" : "dark");
}

function placeSettingsModal() {
  const modal = document.getElementById("app-settings-modal");
  const win = modal?.firstElementChild;
  if (!modal || !win || modal.classList.contains("hidden")) return;
  const btn = document.getElementById("settings-btn");
  const r = btn?.getBoundingClientRect();
  if (!r || !r.width || !r.height) {
    Object.assign(win.style, { position: "", left: "", top: "", bottom: "", maxHeight: "", width: "" });
    return;
  }
  const gap = 8;
  const edge = 8;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const w = Math.min(448, vw - edge * 2);
  const below = vh - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  let left = r.left + r.width / 2 - w / 2;
  if (left + w > vw - edge) left = r.right - w;
  else if (left < edge) left = r.left;
  left = Math.max(edge, Math.min(vw - w - edge, left));
  const openBelow = below >= 260 || below >= above;
  const maxH = Math.max(180, Math.min(vh - edge * 2, openBelow ? below : above));
  Object.assign(win.style, {
    position: "fixed",
    width: `${Math.round(w)}px`,
    left: `${Math.round(left)}px`,
    top: openBelow ? `${Math.round(r.bottom + gap)}px` : "auto",
    bottom: openBelow ? "auto" : `${Math.round(vh - r.top + gap)}px`,
    maxHeight: `${Math.round(maxH)}px`
  });
}

// A janela cresce a partir do botão de configurações no cabeçalho e volta para ele ao fechar
function animateSettingsModal(closing) {
  const modal = document.getElementById("app-settings-modal");
  const win = modal?.firstElementChild;
  if (!modal || !win || !win.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  modal.getAnimations().forEach(a => a.cancel());
  win.getAnimations().forEach(a => a.cancel());
  const box = win.getBoundingClientRect();
  const r = document.getElementById("settings-btn")?.getBoundingClientRect();
  const small = (r && r.width && r.height && box.width && box.height)
    ? {
        transform: `translate(${r.left + r.width / 2 - (box.left + box.width / 2)}px, ${r.top + r.height / 2 - (box.top + box.height / 2)}px) scale(${r.width / box.width}, ${r.height / box.height})`,
        opacity: 0
      }
    : { transform: "scale(0.94) translateY(-8px)", opacity: 0 };
  const full = { transform: "none", opacity: 1 };
  const clear = { backgroundColor: "transparent" };
  const timing = {
    duration: closing ? 260 : 340,
    easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: closing ? "forwards" : "none"
  };
  modal.animate(closing ? [{}, clear] : [clear, {}], timing);
  return win.animate(closing ? [full, small] : [small, full], timing);
}

function openSettingsModal() {
  const modal = document.getElementById("app-settings-modal");
  if (modal) {
    delete modal.dataset.closing;
    modal.style.pointerEvents = "";
  }
  renderAppSettingsOptions();
  document.querySelectorAll("#app-settings-modal .pd-sec").forEach(sec => {
    sec.open = false;
    sec.classList.remove("closing");
  });
  openModal("app-settings-modal");
  placeSettingsModal();
  animateSettingsModal(false);
}

window.addEventListener("resize", placeSettingsModal);

// Esc fecha as Configurações sem chegar ao módulo que está atrás; com uma lista ou uma janela de ajuda aberta, fecha só ela
window.addEventListener("keydown", (e) => {
  const modal = document.getElementById("app-settings-modal");
  if (e.key !== "Escape" || !modal || modal.classList.contains("hidden") || modal.dataset.closing === "1" || PDSelect.activeSelect || document.querySelector(".pd-btn-help")) return;
  if (window.ColorPicker?.isOpen) {
    e.preventDefault();
    e.stopImmediatePropagation();
    window.ColorPicker.close();
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  closeModal("app-settings-modal");
}, true);

// Botão só com ícone. Guarda o estado anterior para a transição rodar após o redesenho.
const SETTING_TOGGLE_STATE = {};

function settingToggle(id, on, label, onclick, icons, extraClass = "") {
  const was = id in SETTING_TOGGLE_STATE ? SETTING_TOGGLE_STATE[id] : on;
  SETTING_TOGGLE_STATE[id] = on;
  return `<button type="button" role="switch" aria-checked="${on}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"
    data-tog-id="${escapeHtml(id)}" onclick="${onclick}" class="pd-tog ${extraClass}" data-on="${was}" data-next="${on}">${icons}${extraClass ? "" : '<svg class="pd-tog-slash" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16"/></svg>'}</button>`;
}

function playSettingToggles() {
  document.querySelectorAll("#app-settings-modal .pd-tog").forEach(btn => {
    if (btn.dataset.on === btn.dataset.next) return;
    void btn.offsetWidth; // aplica o estado antigo antes de trocar
    btn.dataset.on = btn.dataset.next;
  });
}

// Arrastar pelos botões do Menu superior nas Configurações para ativar ou desativar vários de uma vez
(() => {
  const TOG_SEL = "#app-theme-options .pd-tog-row .pd-tog";
  let drag = null;
  let suppressClickUntil = 0;

  const setToggleState = (id, targetOn) => {
    if (!id) return;
    if (id === "stopwatch") {
      if (isStopwatchEnabled() !== targetOn) toggleStopwatchVisibility();
      return;
    }
    if (isHeaderActionEnabled(id) !== targetOn) toggleHeaderActionVisibility(id);
  };

  const applyToButton = (btn) => {
    if (!drag || !btn) return;
    const id = btn.dataset.togId;
    if (!id || drag.visited.has(id)) return;
    drag.visited.add(id);
    setToggleState(id, drag.targetOn);
  };

  const endDrag = () => {
    if (!drag) return;
    drag = null;
    suppressClickUntil = Date.now() + 350;
  };

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const btn = e.target.closest?.(TOG_SEL);
    if (!btn) return;
    const id = btn.dataset.togId;
    if (!id) return;
    e.preventDefault();
    const targetOn = btn.getAttribute("aria-checked") !== "true";
    drag = { pointerId: e.pointerId, targetOn, visited: new Set() };
    applyToButton(btn);
  });

  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) {
      endDrag();
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const btn = el?.closest?.(TOG_SEL);
    if (btn) applyToButton(btn);
  });

  document.addEventListener("pointerup", (e) => {
    if (drag && e.pointerId === drag.pointerId) endDrag();
  });
  document.addEventListener("pointercancel", (e) => {
    if (drag && e.pointerId === drag.pointerId) endDrag();
  });
  window.addEventListener("blur", endDrag);

  // Evita que o clique do mouse dispare uma segunda vez após o pointerdown já ter alternado o botão
  document.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil && e.target.closest?.(TOG_SEL)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
})();

// Seções de Configurações: o <details> fecharia na hora, então a altura e a opacidade são animadas aqui.
document.addEventListener("click", (ev) => {
  const summary = ev.target.closest?.("#app-settings-modal .pd-sec > summary");
  if (!summary) return;
  ev.preventDefault();
  const sec = summary.parentElement;
  const body = summary.nextElementSibling;
  const opening = !sec.open || sec.classList.contains("closing");
  // parte de onde a animação anterior estiver, se houver uma em andamento
  const from = sec.open
    ? { height: `${body.offsetHeight}px`, opacity: getComputedStyle(body).opacity }
    : { height: "0px", opacity: 0, marginTop: "0px" };
  body.getAnimations().forEach(a => a.cancel());
  sec.open = true;
  sec.classList.toggle("closing", !opening);
  const to = opening
    ? { height: `${body.scrollHeight}px`, opacity: 1 }
    : { height: "0px", opacity: 0, marginTop: "0px" };
  body.style.overflow = "hidden";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anim = body.animate([from, to], { duration: reduced ? 0 : 280, easing: "ease" });
  // ao abrir, a rolagem acompanha o crescimento para o conteúdo aparecer sozinho,
  // sem deixar o título da seção sair por cima
  const scroller = sec.closest(".board-settings-list") || sec.parentElement;
  const reveal = () => {
    const view = scroller.getBoundingClientRect();
    const box = sec.getBoundingClientRect();
    scroller.scrollTop += Math.max(0, Math.min(box.bottom + 12 - view.bottom, box.top - view.top - 8));
  };
  if (opening) {
    const follow = () => {
      reveal();
      if (anim.playState === "running") requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }
  anim.onfinish = () => {
    if (opening) reveal();
    body.style.overflow = "";
    if (!opening) {
      sec.open = false;
      sec.classList.remove("closing");
    }
  };
});

function renderAppSettingsOptions() {
  const container = document.getElementById("app-theme-options");
  if (!container) return;
  queueMicrotask(playSettingToggles);
  // o redesenho não pode apagar o valor e a unidade que a pessoa escolheu
  const kept = ["app-stopwatch-subtract-val", "app-stopwatch-subtract-unit"]
    .map(id => [id, document.getElementById(id)?.value]).filter(([, value]) => value !== undefined);
  queueMicrotask(() => kept.forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (field) field.value = value;
  }));
  // o cartão é redesenhado a cada ajuste: a lista precisa receber o visual do app de novo
  queueMicrotask(() => PDSelect.init(document.getElementById("app-settings-modal")));

  const showStopwatch = isStopwatchEnabled();
  const showHeaderMusic = isHeaderActionEnabled("music");
  const showHeaderPdf = isHeaderActionEnabled("pdf");
  const svg = (d) => `<svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">${d}</svg>`;
  const headerIcon = (key, fallbackD) => window.HeaderIconStyle?.renderToggleIcon?.(key) || svg(fallbackD);
  container.innerHTML = `
    <div class="pd-tog-row">
      ${settingToggle("stopwatch", showStopwatch, `Cronômetro: ${showStopwatch ? "visível" : "oculto"}`, "toggleStopwatchVisibility()",
        headerIcon("stopwatch", '<path d="M10 2h4M12 2v3m0 4v4l2.5 2.5M19.5 6.5l-1.5 1.5"/><circle cx="12" cy="13" r="8"/>'))}
      ${settingToggle("music", showHeaderMusic, `Player de música: ${showHeaderMusic ? "visível" : "oculto"}`, "toggleHeaderActionVisibility('music')",
        headerIcon("music", '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'))}
      ${settingToggle("pdf", showHeaderPdf, `Leitor de PDF: ${showHeaderPdf ? "visível" : "oculto"}`, "toggleHeaderActionVisibility('pdf')",
        headerIcon("pdf", '<path d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/><path d="M13 3.5V9h5.5M9 13h6M9 17h4"/>'))}
      ${HEADER_HIDEABLE.map(a => {
        const on = isHeaderActionEnabled(a.key);
        return settingToggle(a.key, on, `${a.label}: ${on ? "visível" : "oculto"}`, `toggleHeaderActionVisibility('${a.key}')`, headerIcon(a.key, a.icon));
      }).join("")}
    </div>
    ${window.HeaderHelp ? `
    <button type="button" role="switch" aria-checked="${HeaderHelp.enabled()}" onclick="HeaderHelp.toggle(); renderAppSettingsOptions()" class="opt-toggle">
      <b>Ajuda com botão direito</b>
    </button>` : ""}
  `;

  const headerPersonalizationContainer = document.getElementById("app-personalization-header-options") || document.getElementById("app-personalization-options");
  if (headerPersonalizationContainer) {
    headerPersonalizationContainer.innerHTML = [
      window.HeaderIconStyle ? HeaderIconStyle.renderSettingsHtml() : "",
      window.HeaderTitleSize ? HeaderTitleSize.renderSettingsHtml() : "",
      window.HeaderTitleColor ? HeaderTitleColor.renderSettingsHtml() : "",
      window.HeaderTitleShadow ? HeaderTitleShadow.renderSettingsHtml() : "",
      window.HeaderCover ? HeaderCover.renderSettingsHtml() : ""
    ].filter(Boolean).join("");
    window.HeaderTitleColor?.hydrateSettings?.(headerPersonalizationContainer);
  }

  const stopwatchContainer = document.getElementById("app-stopwatch-options");
  if (stopwatchContainer) stopwatchContainer.innerHTML = `
    <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">${TIMER_STATE.on ? "Alarme (contagem regressiva)" : "Ajustar Tempo do Cronômetro"}</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">${TIMER_STATE.on ? "Tempo restante" : "Tempo atual"}: <strong id="app-stopwatch-current-time" class="font-mono text-slate-700 dark:text-slate-200">${formatStopwatchTime(clockSeconds())}</strong></div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${TIMER_STATE.on ? `<button type="button" onclick="toggleTimer()" title="${TIMER_STATE.running ? "Pausar alarme" : "Iniciar alarme"}" aria-label="${TIMER_STATE.running ? "Pausar alarme" : "Iniciar alarme"}"
            class="pd-lift timer-btn shrink-0 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="${TIMER_STATE.running ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5l11 7-11 7z"}"/></svg>
          </button>` : ""}
          <button type="button" role="switch" aria-checked="${TIMER_STATE.on}" onclick="toggleTimerMode()" title="Modo alarme" aria-label="Modo alarme" data-on="${TIMER_STATE.on}"
            class="pd-lift timer-btn shrink-0 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.500"/><path d="M12 10v3.500l2 1.500M5 4L2.500 6.500M19 4l2.500 2.500"/></svg>
          </button>
        <button type="button" onclick="resetStopwatch()"
          class="pd-lift pd-lift-close px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/70 transition shrink-0">
          Zerar
        </button>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <input id="app-stopwatch-subtract-val" type="number" min="1" step="1" value="5"
          aria-label="Quantidade de tempo"
          class="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500" />
        <select id="app-stopwatch-subtract-unit" aria-label="Unidade de tempo" data-menu-min="0"
          class="px-2 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500">
          <option value="sec">seg</option>
          <option value="min" selected>min</option>
          <option value="hour">h</option>
        </select>
        <button type="button" onclick="adjustStopwatchTimeFromSettings(-1)" title="Retirar tempo" aria-label="Retirar tempo"
          class="pd-lift shrink-0 flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        </button>
        <button type="button" onclick="adjustStopwatchTimeFromSettings(1)" title="Somar tempo" aria-label="Somar tempo"
          class="pd-lift shrink-0 flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 transition">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        </button>
      </div>
    </div>
  `;

  const fontContainer = document.getElementById("app-font-options");
  if (fontContainer) window.PDFonts?.renderSettings?.(fontContainer);

  const voiceContainer = document.getElementById("app-voice-options");
  if (voiceContainer && window.PaperVoice) PaperVoice.renderSettings(voiceContainer);

  // Seções que são de um módulo: ele as desenha (renderSettings). Sem o módulo carregado, a seção some
  document.querySelectorAll("#app-settings-modal [data-module-settings]").forEach(box => {
    const studio = studioOf(moduleById(box.dataset.moduleSettings));
    box.closest(".pd-sec").hidden = !studio?.renderSettings;
    studio?.renderSettings?.(box);
  });

  const sidebarContainer = document.getElementById("app-sidebar-visibility-options");
  if (sidebarContainer) {
    const hiddenTabs = new Set(getHiddenNavTabs());
    sidebarContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
        <div class="pd-tog-row">
          ${getOrderedModules().map(m => {
          const visible = !hiddenTabs.has(m.id);
          return settingToggle(`nav-${m.id}`, visible, `${m.label}: ${visible ? "visível" : "oculto"}`, `toggleHiddenNavTab('${m.id}')`,
            `<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${m.icon}</svg>`);
        }).join("")}
        </div>
        ${hiddenTabs.size ? `
          <div class="flex justify-center">
            <button type="button" onclick="showAllNavTabs()" class="nav-icon-3d header-action-3d pd-set-btn">
              <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              Mostrar todos
            </button>
          </div>
        ` : ""}
      </div>
    `;
  }

  const progContainer = document.getElementById("app-programming-options");
  if (progContainer && typeof PaperDashPlatform !== "undefined") {
    const cfg = PaperDashPlatform.getConfig();
    const detectedCfg = PaperDashPlatform.OS_CONFIGS[cfg.detectedOS] || PaperDashPlatform.OS_CONFIGS.linux;
    const mode = cfg.mode;
    const flagsSummary = [
      cfg.linkMath ? "-lm (C math)" : null,
      cfg.linkPthread ? "-pthread" : null,
      `executável: ${cfg.exeLabel}`,
      `compilador: ${cfg.cppCompiler}/${cfg.cCompiler}`
    ].filter(Boolean).join(" • ");

    progContainer.innerHTML = `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Sistema Operacional (C/C++)</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">
              Detectado: <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(detectedCfg.label)}</strong>${cfg.serverOS ? ` • Bridge: ${escapeHtml(PaperDashPlatform.OS_CONFIGS[cfg.serverOS]?.label || cfg.serverOS)}` : ""}
            </div>
          </div>
          <select aria-label="Sistema operacional para programação C/C++"
            onchange="PaperDashPlatform.setMode(this.value)"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-brand-500">
            <option value="auto" ${mode === "auto" ? "selected" : ""}>Automático (${escapeHtml(cfg.label)})</option>
            <option value="linux" ${mode === "linux" ? "selected" : ""}>Linux</option>
            <option value="windows" ${mode === "windows" ? "selected" : ""}>Windows</option>
            <option value="macos" ${mode === "macos" ? "selected" : ""}>macOS</option>
            <option value="android" ${mode === "android" ? "selected" : ""}>Android (Termux)</option>
          </select>
        </div>
        <div class="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg px-2.5 py-2 space-y-1">
          <div><span class="font-semibold">Perfil ativo:</span> ${escapeHtml(cfg.label)} (${escapeHtml(flagsSummary)})</div>
          <div class="truncate"><span class="font-semibold">Bridge:</span> <code class="font-mono">${escapeHtml(cfg.startCommand)}</code> ou <code class="font-mono">${escapeHtml(cfg.scriptCommand)}</code></div>
        </div>
      </div>
    `;
  }

  const backupContainer = document.getElementById("app-backup-options");
  if (backupContainer) {
    const enabled = typeof BackupPreview !== "undefined" ? BackupPreview.isEnabled() : true;
    backupContainer.innerHTML = `
      ${typeof BackupPreview !== "undefined" ? `
      <button type="button" role="switch" aria-checked="${enabled}"
        onclick="BackupPreview.toggleEnabled(); renderAppSettingsOptions()" class="opt-toggle">
        <b>Revisar conteúdo antes de salvar</b>
        <span>Mostra o tamanho, a origem e o papel de cada estrutura e permite escolher o que vai no backup ao baixar ou salvar em pasta.</span>
      </button>` : ""}
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Backup e arquivos</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Baixe backups (.json) ou salve e restaure em uma pasta do computador
          </div>
        </div>
        <button type="button" onclick="closeModal('app-settings-modal'); if (typeof FolderSync !== 'undefined') FolderSync.open();"
          class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm shrink-0 transition">
          Abrir
        </button>
      </div>
      <div id="app-backup-auto" class="pd-auto p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50"></div>
    `;
    window.AutoBackup?.renderSettings(document.getElementById("app-backup-auto"));
  }
}
