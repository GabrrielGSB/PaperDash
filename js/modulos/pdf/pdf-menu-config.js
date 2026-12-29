/* O menu circular do PDF arrumado pela pessoa, com o mesmo editor da Lousa (js/componentes/radial-editor.js): ordem, ícones ocultos,
   submenus, até quatro opções por espaço (a principal e as de Shift, Ctrl e Alt) e atalhos de teclado.
   Guarda { sections: { menu: { items, maxItems, variants, nextSectionId, label } }, shortcuts, known }. `known` são os itens que existiam
   ao salvar: um criado depois (uma ferramenta nova, uma cor nova) entra no fim do menu dele, e um ocultado continua oculto. */
Object.assign(window.PDFViewerParts ||= {}, {
  MENU_KEY: "paperdash-pdf-menu-circular",
  MENU_PAGES: [
    { id: "main", label: "Menu principal" },
    { id: "draw", label: "Mão livre" },
    { id: "shapes", label: "Formas" }
  ],
  SLOT_KEYS: { shift: "Shift", ctrl: "Ctrl", alt: "Alt" },
  menuConfig: null,
  menuLayers: {}, // menu → { id da principal: tecla cuja opção está à mostra }
  menuStack: [], // por onde se chegou ao submenu aberto
  menuFlip: null,
  menuHoldUntil: 0, // o clique que vem ao soltar, depois de trocar de opção, não conta
  slotSwipe: null,
  slotTimer: null,

  /* ---------- guardar ---------- */
  loadMenuConfig() {
    if (this.menuConfig) return this.menuConfig;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.MENU_KEY)); } catch (_) { }
    this.menuConfig = saved?.sections && typeof saved.sections === "object" ? saved : { sections: {} };
    this.addColorsPage(this.menuConfig);
    return this.menuConfig;
  },
  // Menu arrumado antes de existir "Cor do traço": as cores saem da Mão livre, o laser passa para lá e o submenu fica no lugar dele
  addColorsPage({ sections: { main, draw }, known }) {
    if (!known || known.includes("page:colors")) return;
    if (Array.isArray(draw?.items)) {
      draw.items = draw.items.filter((id) => !id.startsWith("color_"));
      if (!draw.items.includes("laser")) draw.items.push("laser");
      draw.maxItems = Math.max(Number(draw.maxItems) || 0, draw.items.length);
    }
    const at = Array.isArray(main?.items) ? main.items.indexOf("laser") : -1;
    if (at < 0 || main.variants?.laser) return; // sem o laser ali, ou com opções nele: o submenu entra no fim
    main.items[at] = "page:colors";
  },
  saveMenuConfig(cfg) {
    this.menuConfig = JSON.parse(JSON.stringify({ ...cfg, known: [...this.menuCatalog().keys()] }));
    this.menuLayers = {};
    try { localStorage.setItem(this.MENU_KEY, JSON.stringify(this.menuConfig)); } catch (_) { showToast("Não foi possível salvar o menu.", "error"); }
  },

  // Tudo o que pode estar em um menu, por id
  menuCatalog() {
    const map = new Map();
    for (const page of this.MENU_PAGES) for (const item of this.getDefaultMenuItems(page.id)) if (!map.has(item.id)) map.set(item.id, item);
    for (const item of this.colorMenuItems()) if (!map.has(item.id)) map.set(item.id, item);
    return map;
  },

  /* ---------- montar um menu ---------- */
  getContextMenuItems(page = this.contextMenuPage || "main") {
    const list = page === "areas" ? this.areaMenuItems() : this.arrangeMenu(page), step = (Math.PI * 2) / Math.max(1, list.length);
    return list.map((item, i) => ({ ...item, angle: -Math.PI / 2 + i * step }));
  },

  arrangeMenu(page) {
    const defaults = this.getDefaultMenuItems(page), cfg = this.loadMenuConfig(), section = cfg.sections[page];
    if (!Array.isArray(section?.items)) return defaults;
    const catalog = this.menuCatalog(), find = (id) => defaults.find((item) => item.id === id) || catalog.get(id);
    const variants = section.variants || {}, known = new Set(cfg.known || []);
    const placed = new Set([...section.items, ...Object.values(variants).flatMap((slot) => Object.values(slot))]);
    const max = Number(section.maxItems) || section.items.length;
    const list = [
      ...section.items.map(find).filter(Boolean).slice(0, max),
      ...defaults.filter((item) => !known.has(item.id) && !placed.has(item.id))
    ].map((base) => {
      const slot = {};
      for (const key of Object.keys(this.SLOT_KEYS)) {
        const item = variants[base.id]?.[key] && find(variants[base.id][key]);
        if (item) slot[key] = item;
      }
      if (!Object.keys(slot).length) return base;
      const layer = this.menuLayers[page]?.[base.id];
      return { ...(slot[layer] || base), slot: { base, variants: slot, layer: slot[layer] ? layer : null } };
    });
    // Um menu principal sem nada deixaria a pessoa sem ferramentas
    return list.length || page !== "main" ? list : defaults;
  },

  nextMenuPage(page, cfg = this.loadMenuConfig()) { return cfg?.sections?.[page]?.nextSectionId || null; },
  menuPageLabel(page) { return this.loadMenuConfig().sections[page]?.label || this.MENU_PAGES.find((p) => p.id === page)?.label || (page === "colors" && "Cor do traço") || "Mais opções"; },

  goToMenuPage(page) {
    this.menuStack.push(this.contextMenuPage);
    this.contextMenuPage = page;
    this.contextMenuHoverId = null;
    this.renderPdfContextMenu();
  },
  leaveMenuPage() {
    this.colorArmed = null;
    this.contextMenuPage = this.menuStack.pop() || "main";
    this.contextMenuHoverId = null;
    this.renderPdfContextMenu();
  },

  /* ---------- quatro opções por espaço ---------- */
  // Shift, Ctrl ou Alt sobre um espaço mostra a opção daquela tecla; a mesma tecla de novo volta para a principal
  toggleMenuLayer(key, itemId = this.contextMenuHoverId) {
    const page = this.contextMenuPage, slot = this.getContextMenuItems().find((item) => item.id === itemId)?.slot;
    if (!slot?.variants[key]) return false;
    const layers = (this.menuLayers[page] ||= {}), back = slot.layer === key;
    if (back) delete layers[slot.base.id];
    else layers[slot.base.id] = key;
    this.contextMenuHoverId = this.menuFlip = back ? slot.base.id : slot.variants[key].id;
    this.renderPdfContextMenu();
    this.menuFlip = null;
    return true;
  },

  // No toque: a opção seguinte do espaço; depois da última, volta para a principal
  nextMenuLayer(id) {
    this.endMenuSwipe();
    const slot = this.getContextMenuItems().find((item) => item.id === id)?.slot;
    if (!slot) return;
    const keys = Object.keys(slot.variants), next = keys[keys.indexOf(slot.layer) + 1];
    this.menuHoldUntil = Infinity;
    this.toggleMenuLayer(next || slot.layer, id);
  },
  endMenuSwipe() {
    clearTimeout(this.slotTimer);
    this.slotSwipe = null;
  },

  // "Mão livre · Shift: Borracha"
  menuItemLabel(item) {
    if (!item.slot) return item.label;
    const name = (it) => it.label.split(/ [•(]|: /)[0], { base, variants, layer } = item.slot;
    return [item.label, ...Object.entries(variants).map(([key, it]) => `${this.SLOT_KEYS[key]}: ${key === layer ? `voltar a ${name(base)}` : name(it)}`)].join(" · ");
  },
  menuDotsHtml(items) {
    return window.radialSlotDots(items.filter((item) => item.slot).map(({ angle, slot: { variants, layer } }) => ({
      angle, dots: Object.entries(variants).map(([key, item]) => (key === layer ? "is-on" : item.active ? "is-active" : ""))
    })));
  },

  // O item sob o dedo: o ícone ou o setor dele
  menuItemAt(e) {
    const menu = e.target.closest?.("#pdf-context-menu");
    if (!menu) return null;
    const items = this.getContextMenuItems(), id = e.target.closest("[data-item-id]")?.dataset.itemId;
    if (id || !e.target.closest(".pdf-radial-ring")) return items.find((item) => item.id === id) || null;
    const box = menu.getBoundingClientRect(), angle = Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2);
    const away = (item) => Math.abs(Math.atan2(Math.sin(item.angle - angle), Math.cos(item.angle - angle)));
    return items.reduce((best, item) => (!best || away(item) < away(best) ? item : best), null);
  },

  bindMenuSlots() {
    window.addEventListener("keydown", (e) => {
      const key = { Shift: "shift", Control: "ctrl", Alt: "alt" }[e.key];
      if (!key || !this.isContextMenuOpen()) return;
      if (!e.repeat && !this.toggleMenuLayer(key)) return;
      e.preventDefault(); // o Alt sozinho levaria o foco para o menu do navegador
      e.stopImmediatePropagation(); // com a tela dividida, a tecla é do menu aberto
    }, true);
    window.addEventListener("keyup", (e) => { if (e.key === "Alt" && this.isContextMenuOpen()) e.preventDefault(); }, true);

    // Sem teclado: arrastar o espaço para cima, ou segurar o dedo nele, passa para a opção seguinte
    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      this.endMenuSwipe(); // um segundo dedo é a pinça
      const item = e.isPrimary && this.isContextMenuOpen() && this.menuItemAt(e);
      if (!item?.slot) return;
      this.slotSwipe = { id: e.pointerId, item: item.id, x: e.clientX, y: e.clientY };
      this.slotTimer = setTimeout(() => this.nextMenuLayer(item.id), 500);
    }, true);
    document.addEventListener("pointermove", (e) => {
      const swipe = this.slotSwipe;
      if (swipe?.id !== e.pointerId) return;
      const dx = e.clientX - swipe.x, up = swipe.y - e.clientY;
      if (Math.hypot(dx, up) > 12) clearTimeout(this.slotTimer); // andou: não está segurando
      if (up >= 24 && up > Math.abs(dx)) this.nextMenuLayer(swipe.item);
    }, true);
    for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => {
      this.endMenuSwipe();
      if (this.menuHoldUntil === Infinity) this.menuHoldUntil = Date.now() + 80;
    }, true);
  },

  /* ---------- editor ---------- */
  openMenuEditor(from = {}) {
    this.closePdfContextMenu();
    window.RadialMenuEditor.open({
      ...from, // { origin, onClosed }: de onde a janela surge e o que fazer quando ela volta
      ariaLabel: "Editor do Menu Circular do PDF",
      editablePages: this.MENU_PAGES,
      slotKeys: this.SLOT_KEYS,
      allowAddSubmenu: true,
      getDefaultVariants: () => ({}),
      loadConfig: () => this.menuConfigForEditor(),
      saveConfig: (cfg) => this.saveMenuConfig(cfg),
      getDefaultPageItems: (page) => this.getDefaultMenuItems(page),
      getCatalogMap: () => this.menuCatalog(),
      getSidebarTopItems: () => this.getDefaultMenuItems("main"),
      getSidebarChildren: (parent) => (parent === "page:colors" ? this.colorMenuItems() : ["page:draw", "page:shapes"].includes(parent) ? this.getDefaultMenuItems(parent.slice(5)) : []),
      getNextSectionId: (page, draft) => this.nextMenuPage(page, draft)
    });
  },

  // O editor precisa ver o mesmo que o menu mostra: os itens criados depois do último salvamento já no lugar deles
  menuConfigForEditor() {
    const cfg = JSON.parse(JSON.stringify(this.loadMenuConfig())), known = new Set(cfg.known || []);
    for (const [page, section] of Object.entries(cfg.sections)) {
      if (!Array.isArray(section?.items)) continue;
      const placed = new Set([...section.items, ...Object.values(section.variants || {}).flatMap((slot) => Object.values(slot))]);
      const added = this.getDefaultMenuItems(page).map((item) => item.id).filter((id) => !known.has(id) && !placed.has(id));
      if (!added.length) continue;
      const max = Number(section.maxItems) || section.items.length;
      section.items = [...section.items.slice(0, max), ...added, ...section.items.slice(max)];
      section.maxItems = Math.min(16, max + added.length);
    }
    return cfg;
  },

  openMenuEditorFromSettings(button) {
    const origin = button.getBoundingClientRect();
    closeModal("pdf-settings-modal");
    this.openMenuEditor({ origin, onClosed: () => openPdfSettingsModal() });
  },

  /* ---------- atalhos ---------- */
  bindMenuShortcuts() {
    const viewer = this;
    const runner = {
      // Com a tela dividida, valem quando o mouse está no PDF; senão, são os do outro módulo
      active: () => !!viewer.pdfDoc && viewer.isPanelVisible() && !document.querySelector("#pdf-settings-modal.flex") && (APP.activeTab === "pdf" || !!document.getElementById("pdf-panel")?.matches(":hover")),
      describe(id) {
        const label = viewer.menuCatalog().get(id)?.label;
        return label && (id.startsWith("page:") ? `Abrir o submenu "${label}"` : label);
      },
      run: (id, x, y) => viewer.runMenuShortcut(id, x, y)
    };
    // Na frente dos outros: quem está com o mouse no PDF quer os atalhos dele
    const all = (window.RadialShortcutRunners ||= {}), others = { ...all };
    for (const name of Object.keys(all)) delete all[name];
    Object.assign(all, { pdf: runner }, others);
  },

  // O mesmo que escolher o ícone; as ferramentas de marcação ligam o modo de marcação
  runMenuShortcut(id, x, y) {
    const item = this.menuCatalog().get(id);
    if (!item) return;
    if (id === "undo") return void (item.disabled ? showToast("Nada para desfazer.", "info") : this.undoLastStroke());
    if (id === "exit") return void (APP.pdfMarkMode && this.toggleMarkMode(false));
    if (!APP.pdfMarkMode) this.toggleMarkMode(true);
    if (id.startsWith("page:")) {
      const at = window.RadialShortcuts.within(document.getElementById("pdf-viewport"), x, y);
      this.openPdfContextMenu(at.x, at.y);
      return this.handleContextMenuItemClick(id);
    }
    if (id === "area") return this.startAreaTool();
    this.handleContextMenuItemClick(id);
    showToast(item.label.split(/ [•(]/)[0], "info");
  }
});
