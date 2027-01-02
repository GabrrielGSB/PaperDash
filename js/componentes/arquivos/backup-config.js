/* Configurações gerais, preferências de todos os módulos, menus do botão direito e macros de voz no backup global.
   Lê direto do localStorage, então inclui até módulos que não estão baixados ou carregados no momento.
   Chaves por projeto (com ":"), credenciais, caches e estados de sessão ficam sempre de fora. */
(() => {
  const APP_PREFIXES = ["paperdash-show-header-", "paperdash-voz-"];
  const APP_KEYS = new Set([
    "paperdash-theme",
    "paperdash-fontes",
    "paperdash-cores-recentes",
    "paperdash-show-stopwatch",
    "paperdash-header-actions-order",
    "paperdash-header-actions-float",
    "paperdash-header-collapsed",
    "paperdash-header-help",
    "paperdash-header-icon-style",
    "paperdash-header-icon-anim",
    "paperdash-header-title-shadow",
    "paperdash-hidden-nav-tabs",
    "paperdash-nav-tab-order",
    "paperdash-sidebar-collapsed",
    "paperdash-sidebar-hidden",
    "paperdash-programming-os",
    "paperdash-timer-mode",
    "paperdash-backup-inspector",
    "paperdash-backup-shortcut",
    "paperdash-visao-geral-hidden",
    "paperdash-visao-geral-layout",
    "paperdash-secoes-balao"
  ]);

  const RADIAL_KEYS = new Set([
    "paperdash-lousa-menu-circular",
    "paperdash-lousa-frames-in-menu",
    "paperdash-lousa-main-menu-v2",
    "paperdash-lousa-solids-in-menu",
    "paperdash-lousa-stroke-color-in-pens",
    "paperdash-pdf-menu-circular",
    "paperdash-spice-menu-circular",
    "paperdash-model3d-radial-menu"
  ]);

  const MODULE_KEYS = new Set([
    // Lousa
    "paperdash-lousa-prefs",
    "paperdash-lousa-bg-model",
    "paperdash-lousa-camadas-win",
    "paperdash-lousa-files-win",
    "paperdash-lousa-cpp-drawer-size",
    "paperdash-lousa-cpp-floating-size",
    "paperdash-lousa-cpp-plot-floating-size",
    "paperdash-lousa-split-orientation",
    "paperdash-lousa-split-ratio",
    "paperdash-lousa-split-scroll-sync",
    // Quadro
    "paperdash-quadro-prefs-v1",
    "paperdash-quadro-files-win",
    "paperdash-quadro-desc-fs-mode",
    "paperdash-quadro-desc-fs-orient",
    "paperdash-quadro-desc-fs-ratio",
    "paperdash-quadro-desc-fs-scroll-sync",
    // PDF
    "paperdash-pdf-annots-collapsed",
    "paperdash-pdf-annots-sidebar",
    "paperdash-pdf-arquivos-janela",
    "paperdash-pdf-bolinha",
    "paperdash-pdf-botoes-ocultar",
    "paperdash-pdf-botoes-segundos",
    "paperdash-pdf-cores",
    "paperdash-pdf-divisao-orientation",
    "paperdash-pdf-divisao-ratio",
    "paperdash-pdf-popover-offset",
    "paperdash-pdf-view-mode",
    // C/C++ Studio
    "paperdash-cpp-debug-width",
    // LaTeX
    "paperdash-latex-prefs",
    // SPICE
    "paperdash-spice-prefs",
    "paperdash-spice-formas-de-onda",
    // Modelagem 3D
    "paperdash-model3d-branching",
    "paperdash-model3d-colors",
    "paperdash-model3d-cotas",
    "paperdash-model3d-cut-size",
    "paperdash-model3d-import-size",
    "paperdash-model3d-params-size",
    "paperdash-model3d-snap",
    "paperdash-model3d-table-buttons",
    "paperdash-model3d-table-hidden",
    "paperdash-model3d-windows",
    // Gráficos
    "paperdash-graficos-style",
    // Música
    "paperdash-musica-prefs",
    "paperdash-musica-animations",
    "paperdash-musica-files-win"
  ]);

  // Os macros de voz e os IDs deles têm parte própria no backup (voice_macros), e restaurar mescla em vez de gravar por cima
  const VOICE_COMMANDS = "paperdash-voz-comandos", VOICE_ELEMENTS = "paperdash-voz-elementos";
  const isMacroKey = (key) => key === VOICE_COMMANDS || key === VOICE_ELEMENTS;
  const isAppSettingKey = (key) => typeof key === "string" && !key.includes(":") && !isMacroKey(key) && (APP_KEYS.has(key) || APP_PREFIXES.some((p) => key.startsWith(p)));
  const isRadialMenuKey = (key) => typeof key === "string" && !key.includes(":") && RADIAL_KEYS.has(key);
  const isModuleSettingKey = (key) => typeof key === "string" && !key.includes(":") && MODULE_KEYS.has(key);

  function restoreGroup(data, allow) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    let changed = false;
    for (const [key, value] of Object.entries(data)) {
      if (!allow(key) || typeof value !== "string") continue;
      let prev = null;
      try { prev = localStorage.getItem(key); } catch (_) { continue; }
      if (prev === value) continue;
      try {
        localStorage.setItem(key, value);
        changed = true;
      } catch (_) {}
    }
    return changed;
  }

  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // Backups antigos traziam os macros como texto dentro de app_settings
  function restoreMacros(voiceMacros, appSettings) {
    const source = voiceMacros || (appSettings?.[VOICE_COMMANDS] || appSettings?.[VOICE_ELEMENTS]
      ? { commands: appSettings[VOICE_COMMANDS], elements: appSettings[VOICE_ELEMENTS] } : null);
    if (!source) return null;
    try {
      const result = window.PaperVoice?.restoreBackup(source);
      if (!result) return null;
      if (result.unreadable) return "Os macros de voz deste aparelho estão ilegíveis: os do backup não foram importados";
      const { added, existing, disabled, ignored } = result;
      const off = disabled ? ` (${count(disabled, "desativado", "desativados")} por frase repetida)` : "";
      return `Macros de voz: ${count(added, "entrou", "entraram")}${off}, ${existing} já ${existing === 1 ? "existia" : "existiam"}${ignored ? `, ${count(ignored, "ignorado", "ignorados")} por erro no arquivo` : ""}`;
    } catch (err) {
      console.warn("Macros de voz do backup:", err);
      return err?.name === "QuotaExceededError" ? "Os macros de voz do backup não couberam no navegador" : "Os macros de voz do backup não puderam ser restaurados";
    }
  }

  ProjectContent.register("biblioteca", {
    keys: ["app_settings", "voice_macros", "module_settings", "radial_menus", "menu_models", "added_fonts"],

    async collect({ library }, payload) {
      if (!library) return null;
      const appSettings = {};
      const moduleSettings = {};
      const radialMenus = {};
      let len = 0;
      try { len = localStorage.length; } catch (_) { return null; }

      for (let i = 0; i < len; i++) {
        const key = localStorage.key(i);
        if (!key || key.includes(":")) continue;
        const value = localStorage.getItem(key);
        if (typeof value !== "string") continue;
        if (isAppSettingKey(key)) appSettings[key] = value;
        else if (isRadialMenuKey(key)) radialMenus[key] = value;
        else if (isModuleSettingKey(key)) moduleSettings[key] = value;
      }

      const labels = [];
      if (Object.keys(appSettings).length) {
        payload.app_settings = appSettings;
        labels.push("configurações gerais");
      }
      const macros = window.PaperVoice?.backupData();
      if (macros) {
        payload.voice_macros = macros;
        labels.push("macros de voz");
      }
      if (Object.keys(moduleSettings).length) {
        payload.module_settings = moduleSettings;
        labels.push("configurações dos módulos");
      }
      if (Object.keys(radialMenus).length) {
        payload.radial_menus = radialMenus;
        labels.push("menus do botão direito");
      }
      const menuModels = window.PDMenuModels?.backupData();
      if (menuModels) {
        payload.menu_models = menuModels;
        labels.push("modelos de menu");
      }
      const fonts = await window.PDFonts?.backupData();
      if (fonts) {
        payload.added_fonts = fonts;
        labels.push("fontes adicionadas");
      }
      return labels.length ? labels.join(", ") : null;
    },

    async restore({ app_settings, voice_macros, module_settings, radial_menus, menu_models, added_fonts }) {
      const done = [];
      // As fontes entram antes da escolha, que pode apontar para uma delas
      try {
        if (await window.PDFonts?.restoreBackup(added_fonts)) done.push("Fontes adicionadas restauradas");
      } catch (err) {
        console.warn("Fontes do backup:", err);
        done.push("Nem todas as fontes do backup couberam no navegador");
      }
      if (restoreGroup(app_settings, isAppSettingKey)) {
        done.push("Configurações gerais restauradas");
        const theme = app_settings?.["paperdash-theme"];
        if (theme === "dark" || theme === "light") {
          document.documentElement?.classList?.toggle("dark", theme === "dark");
        }
        window.applyHeaderActionsVisibility?.();
        window.applyHeaderActionsOrder?.();
        window.applyFloatingHeaderActions?.();
        window.applyStopwatchVisibility?.();
        window.PDFonts?.reload();
        window.renderNavigation?.();
        window.renderAppSettingsOptions?.();
      }
      const macros = restoreMacros(voice_macros, app_settings);
      if (macros) done.push(macros);
      if (restoreGroup(module_settings, isModuleSettingKey)) {
        done.push("Configurações dos módulos restauradas");
        window.MusicPlayer?.loadPrefs?.();
      }
      if (restoreGroup(radial_menus, isRadialMenuKey)) {
        done.push("Menus do botão direito restaurados");
      }
      // Sem espaço, os modelos ficam de fora e o resto do backup continua sendo restaurado
      try {
        if (window.PDMenuModels?.restoreBackup(menu_models)) done.push("Modelos de menu restaurados");
      } catch (err) {
        console.warn("Modelos de menu do backup:", err);
        done.push("Os modelos de menu do backup não couberam no navegador");
      }
      return done.length ? done : null;
    }
  });
})();
