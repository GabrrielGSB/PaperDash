// PaperDash BoardEditor - board-radial-menu.js
Object.assign(BoardEditor, {
  RADIAL_MENU_STORAGE_KEY: "paperdash-lousa-menu-circular",
  RADIAL_EDITABLE_PAGES: [
    { id: "main", label: "Menu Principal" },
    { id: "shapes", label: "Formas" },
    { id: "flowchart", label: "Fluxograma" },
    { id: "solids", label: "Formas tridimensionais" },
    { id: "arrow", label: "Setas" },
    { id: "draw", label: "Cores do traço" },
    { id: "pens", label: "Estilos do desenho livre" },
    { id: "code-blocks", label: "C/C++ (1)" },
    { id: "code-extra", label: "C/C++ (2)" },
    { id: "code-tertiary", label: "C/C++ (3)" },
    { id: "code-io", label: "C/C++ (IO)" },
    { id: "code-cond", label: "C/C++ (Condicionais)" },
    { id: "code-loops", label: "C/C++ (Loops)" },
    { id: "cad", label: "Desenho CAD" },
    { id: "cad-edit", label: "Desenho CAD (2)" },
    { id: "frames", label: "Regiões e apresentação" }
  ],

  loadRadialMenuConfig() {
    if (this._radialMenuConfigCache) return this._radialMenuConfigCache;
    try {
      const raw = localStorage.getItem(this.RADIAL_MENU_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object" && parsed.sections && typeof parsed.sections === "object") {
        this._radialMenuConfigCache = parsed;
        this.moveStrokeColorToPens(parsed);
        this.addSlotVariants(parsed);
        this.renewCadPages(parsed);
        this.addFramesPage(parsed);
        this.renewMainMenu(parsed);
        this.addSolidsPage(parsed);
        return this._radialMenuConfigCache;
      }
    } catch (_) { }
    this.renewMainMenu(null);
    this.addSolidsPage(null);
    this._radialMenuConfigCache = { sections: {} };
    return this._radialMenuConfigCache;
  },

  // Uma vez só: num menu já arrumado no editor, a cor do traço também passa para dentro do desenho livre.
  // Depois disso, vale o lugar em que a pessoa a puser
  moveStrokeColorToPens(cfg) {
    const KEY = "paperdash-lousa-stroke-color-in-pens";
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, "1");
    } catch (_) { return; }
    const { main, pens } = cfg.sections;
    if (Array.isArray(main?.items)) main.items = main.items.filter(id => id !== "page:draw");
    if (Array.isArray(pens?.items) && !pens.items.includes("page:draw")) {
      pens.items.unshift("page:draw");
      if (Number(pens.maxItems) > 0) pens.maxItems = Math.min(16, Math.max(pens.maxItems, pens.items.length));
    }
    this.saveRadialMenuConfig(cfg);
  },

  // Cada espaço do menu guarda até 4 opções: a principal e uma para cada tecla.
  // sections[menu].variants = { id da principal: { shift: id, ctrl: id, alt: id } }
  SLOT_KEYS: { shift: "Shift", ctrl: "Ctrl", alt: "Alt" },
  DEFAULT_SLOT_VARIANTS: {
    main: { "tool:select": { shift: "tool:pan" }, "tool:draw": { shift: "tool:erase" } },
    // As variantes das ferramentas de desenho são as mesmas do esboço 3D
    ...Object.fromEntries(["cad", "cad-edit"].map(page => [page, Object.fromEntries(Object.entries(window.SketchTools.VARIANTS)
      .filter(([id]) => ["fillet", "trim", "pattern"].includes(id) === (page === "cad-edit"))
      .map(([id, v]) => [`cad:${id}`, Object.fromEntries(Object.entries(v).map(([key, item]) => [{ Shift: "shift", Control: "ctrl", Alt: "alt" }[key], `cad:${item[0]}`]))]))]))
  },

  // Menu arrumado antes de existirem as teclas: "Mover tela" passa para o Shift de "Selecionar".
  // Tudo o que é salvo depois tem `variants`, e aí vale o que a pessoa montou
  addSlotVariants(cfg) {
    const main = cfg.sections.main;
    if (!Array.isArray(main?.items) || main.variants) return;
    main.variants = {};
    if (main.items.includes("tool:select")) {
      main.items = main.items.filter(id => id !== "tool:pan");
      main.variants["tool:select"] = { shift: "tool:pan" };
    }
    this.saveRadialMenuConfig(cfg);
  },

  // Uma vez só: num menu já arrumado no editor, as regiões entram depois do último ícone
  addFramesPage(cfg) {
    const KEY = "paperdash-lousa-frames-in-menu", main = cfg.sections.main;
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, "1");
    } catch (_) { return; }
    if (!Array.isArray(main?.items) || main.items.includes("page:frames")) return;
    main.items = [...main.items.slice(0, 15), "page:frames"];
    main.maxItems = Math.min(16, Math.max(Number(main.maxItems) || 0, main.items.length));
    this.saveRadialMenuConfig(cfg);
  },

  // Uma vez só: num menu já arrumado no editor, a borracha passa para uma tecla do desenho livre, e o texto e a imagem
  // vêm de Formas para o menu principal. Sem menu arrumado (null), só marca: o padrão já é assim
  renewMainMenu(cfg) {
    const KEY = "paperdash-lousa-main-menu-v2", MOVED = ["shape:text", "shape-action:image"];
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, "1");
    } catch (_) { return; }
    const { main, shapes } = cfg?.sections || {};
    if (Array.isArray(main?.items)) {
      const slot = main.variants?.["tool:draw"] || {}, key = Object.keys(this.SLOT_KEYS).find(k => !slot[k]);
      if (key && main.items.includes("tool:draw") && main.items.includes("tool:erase") && !main.variants?.["tool:erase"]) {
        main.items = main.items.filter(id => id !== "tool:erase");
        (main.variants ||= {})["tool:draw"] = { ...slot, [key]: "tool:erase" };
      }
      const inside = new Set(Object.values(main.variants || {}).flatMap(v => Object.values(v)));
      const missing = MOVED.filter(id => !main.items.includes(id) && !inside.has(id)).slice(0, Math.max(0, 16 - main.items.length));
      const at = main.items.indexOf("page:shapes") + 1 || main.items.length;
      main.items.splice(at, 0, ...missing);
      main.maxItems = Math.min(16, Math.max(Number(main.maxItems) || 0, main.items.length));
    }
    // Só sai de Formas o que está mesmo no menu principal
    if (Array.isArray(shapes?.items)) {
      const kept = shapes.items.filter(id => !MOVED.includes(id) || (Array.isArray(main?.items) && !main.items.includes(id)));
      if (kept.length) shapes.items = kept;
    }
    if (main || shapes) this.saveRadialMenuConfig(cfg);
  },

  // Uma vez só: em Formas já arrumada no editor, as tridimensionais entram depois do último ícone
  addSolidsPage(cfg) {
    const KEY = "paperdash-lousa-solids-in-menu", shapes = cfg?.sections?.shapes;
    try {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, "1");
    } catch (_) { return; }
    if (!Array.isArray(shapes?.items) || shapes.items.includes("page:solids") || shapes.items.length > 15) return;
    shapes.items.push("page:solids");
    shapes.maxItems = Math.min(16, Math.max(Number(shapes.maxItems) || 0, shapes.items.length));
    this.saveRadialMenuConfig(cfg);
  },

  // Menu arrumado antes de a Lousa ter as ferramentas do esboço: as páginas do desenho CAD voltam ao padrão
  renewCadPages(cfg) {
    if (!cfg.sections.cad || cfg.sections["cad-edit"]) return;
    delete cfg.sections.cad;
    delete cfg.sections["cad-snap"];
    this.saveRadialMenuConfig(cfg);
  },

  // Ferramentas do esboço (js/modulos/model3d/esboco/sketch-tools.js): na primeira página as que desenham, na segunda as que modificam
  cadToolItems(second) {
    const { TOOLS, VARIANTS } = window.SketchTools, edits = ["fillet", "trim", "offset", "mirror", "pattern"], sides = this.cadPolygonSides || 6;
    return TOOLS.filter(([id]) => edits.includes(id) === second)
      .flatMap(([id, label, d]) => [[id, label.replace(/ \(.*$/, ""), d], ...Object.values(VARIANTS[id] || {})])
      .map(([id, label, d]) => ({
        id: `cad:${id}`, label: id === "polygon" ? `Polígono • ${sides} lados (role o mouse)` : id === "select" ? "Selecionar e modificar" : label,
        active: this.activeTool === `cad:${id}`, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`, ...(id === "polygon" && { sizeBadge: String(sides) })
      }));
  },

  saveRadialMenuConfig(cfg) {
    const clean = cfg && typeof cfg === "object" && cfg.sections ? cfg : { sections: {} };
    this._radialMenuConfigCache = JSON.parse(JSON.stringify(clean));
    try {
      localStorage.setItem(this.RADIAL_MENU_STORAGE_KEY, JSON.stringify(this._radialMenuConfigCache));
    } catch (_) { }
  },

  // O botão do menu superior (openModuleRadial, em js/base/cabecalho.js)
  radialArea() {
    return APP.activeTab === "lousa" && this.board ? document.getElementById("board-viewport") : null;
  },

  openMainRadial(x, y) {
    this.openRadialMenuAt(x, y, this.isCadTool?.(this.activeTool) ? "cad" : "main");
  },

  openRadialMenuAt(clientX, clientY, page = "main") {
    clearTimeout(this.radialCloseTimer);
    const menu = document.getElementById("board-context-menu");
    if (!menu || APP.activeTab !== "lousa") return;
    // As opções de um elemento travado não abrem
    const target = page === "arrow-edit" ? this.findItem("arrow", this.contextArrowId) : /^(node|frame)-/.test(page) ? this.findItem("node", this.contextNodeId) : null;
    if (this.refuseLocked(target)) return;
    this.contextMenuPage = page;
    this.contextMenuHoverId = null;
    this.radialOpened = true;
    this._radialLayers = {}; // ao abrir, todo espaço mostra a opção principal

    const size = 224;
    const half = size / 2;
    const margin = 14;
    const cx = Math.min(Math.max(clientX, half + margin), window.innerWidth - half - margin);
    const cy = Math.min(Math.max(clientY, half + margin), window.innerHeight - half - margin);

    menu.style.left = `${Math.round(cx - half)}px`;
    menu.style.top = `${Math.round(cy - half)}px`;
    menu.classList.remove("hidden");
    menu.setAttribute("data-open", "false");
    this.renderRadialMenu();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.radialOpened) menu.setAttribute("data-open", "true");
      });
    });
  },

  closeRadialMenu() {
    if (this._textSel) this.endTextStyle();
    this._strokeArmed = this._capturedArmed = this._arcMenuColor = null;
    document.getElementById("board-saved-subflow-ctx-menu")?.remove();
    document.getElementById("board-custom-shape-ctx-menu")?.remove();
    const menu = document.getElementById("board-context-menu");
    this.radialOpened = false;
    this._radialOutsideTapId = null;
    this.contextMenuHoverId = null;
    this.contextMenuPage = "main";
    this.contextTextNodeIds = null;
    this.contextArrowIds = null;
    this.radialPinchPointers.clear();
    this.radialPinchState = null;
    if (!menu || menu.classList.contains("hidden")) return;
    if (menu.getAttribute("data-open") === "false") return;
    menu.setAttribute("data-open", "false");
    clearTimeout(this.radialCloseTimer);
    this.radialCloseTimer = setTimeout(() => {
      if (!this.radialOpened) {
        menu.classList.add("hidden");
        menu.innerHTML = "";
      }
    }, 220);
  },

  // O item "Ordem", só quando há o que mexer
  orderMenuItem() {
    return !!this.board && this.orderPick().free.length > 0 && { id: "page:order", label: "Ordem", icon: `<rect x="8" y="4" width="12" height="12" rx="2" fill="currentColor" fill-opacity="0.22"/><rect x="4" y="8" width="12" height="12" rx="2" stroke-dasharray="2.5 2"/>` };
  },

  // Nós selecionados com largura e altura para "Igualar dimensões" (o primeiro selecionado é a referência)
  getMatchSizeSelection() {
    if (!this.board || !Array.isArray(this.selectedItems) || this.selectedItems.length < 2) return null;
    const nodes = [];
    const seen = new Set();
    for (const sel of this.selectedItems) {
      if (sel.kind !== "node" || seen.has(sel.id)) continue;
      const node = this.nodeById(sel.id);
      if (!node || !Number.isFinite(node.w) || !Number.isFinite(node.h)) continue;
      seen.add(sel.id);
      nodes.push(node);
    }
    if (nodes.length < 2) return null;
    const ref = nodes[0];
    const targets = nodes.slice(1).filter(n => !this.isLocked(n) && !(n.type === "frame" && n.sizeLocked !== false));
    return { ref, nodes, targets };
  },

  // O item "Igualar dimensões", só quando há 2 ou mais elementos redimensionáveis selecionados
  matchSizeMenuItem() {
    const pick = this.getMatchSizeSelection();
    if (!pick || !pick.targets.length) return false;
    const w = Math.round(pick.ref.w);
    const h = Math.round(pick.ref.h);
    const anyDiff = pick.targets.some(n => Math.round(n.w) !== w || Math.round(n.h) !== h);
    return {
      id: "match-size",
      label: `Igualar dimensões • ${w} × ${h}`,
      disabled: !anyDiff,
      icon: `<rect x="3" y="3" width="8.5" height="8.5" rx="1.5" fill="currentColor" fill-opacity="0.22"/><rect x="12.5" y="12.5" width="8.5" height="8.5" rx="1.5"/><path stroke-linecap="round" d="M5 16h4.5M5 19h4.5"/>`
    };
  },

  getDefaultRadialPageItems(page = "main") {
    let raw = [];
    if (page === "recent-colors") return this.recentColorItems();
    if (page === "arc-color") return this.arcColorMenuItems();
    if (page === "link") return this.linkPageItems();
    if (page === "order") {
      return this.ORDER_ACTIONS.map(a => ({ id: `order:${a.how}`, label: `${a.label} (${a.keys})`, disabled: !this.planArrange(a.how).length, icon: `<g stroke-linecap="round" stroke-linejoin="round">${a.icon}</g>` }));
    }
    if (page === "text-style") return this.textStyleItems();
    if (page === "node-image") {
      const node = this.nodeById(this.contextNodeId), item = (id, icon, label) => ({ id, label, icon: `<g stroke-linecap="round" stroke-linejoin="round">${this.CONTEXT_ICONS[icon]}</g>` });
      return [item("image-cut", "cut", "Tirar fundo"), ...(this.hasOriginalImage(node) ? [item("image-restore", "restore", "Restaurar original")] : []), this.matchSizeMenuItem(), this.linkMenuItem?.(), this.orderMenuItem()].filter(Boolean);
    }
    if (page === "draw") {
      raw = this.strokeColorItems();
    } else if (page === "pens") {
      raw = [
        { id: "page:draw", label: "Cor do traço", swatch: this.strokeSwatch(this.drawColorId) },
        ...this.PEN_STYLES.map(p => ({ id: `pen:${p.id}`, label: p.label, active: this.drawPen === p.id, icon: p.icon }))
      ];
    } else if (page === "node-shape-edit") {
      const node = this.nodeById(this.contextNodeId);
      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(node);
      const pctText = noFill ? "100%" : `${Math.round((1 - fillOpacity) * 100)}%`;
      raw = [
        {
          id: "shape-fill-opacity",
          label: `Transparência do fundo • ${pctText} (role o mouse)`,
          active: !noFill && fillOpacity < 1,
          sizeBadge: pctText,
          icon: `<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 010 16V4z" fill="currentColor" fill-opacity="0.35" stroke="none"/>`
        },
        {
          id: "shape-toggle-no-fill",
          label: noFill ? "Restaurar fundo" : "Tirar fundo (só contorno)",
          active: noFill,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><path stroke-linecap="round" d="M5 19L19 5"/>`
        },
        {
          id: "shape-toggle-dashed",
          label: dashedBorder ? "Contorno sólido" : "Contorno pontilhado",
          active: dashedBorder,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3.2 3.2"/>`
        },
        {
          id: "shape-toggle-no-border",
          label: noBorder ? "Mostrar contorno" : "Sem contorno (só dentro)",
          active: noBorder,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity="0.38" stroke="none"/>`
        },
        !this.isSolidNode(node) && {
          id: "shape-toggle-3d",
          label: node?.effect3d ? "Tirar efeito 3D" : "Efeito 3D",
          active: !!node?.effect3d,
          icon: `<path stroke="none" d="M16 8l4-4v12l-4 4zM4 8l4-4h12l-4 4z" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 8h12v12H4zM4 8l4-4h12v12l-4 4M16 8l4-4"/>`
        },
        this.matchSizeMenuItem(),
        this.linkMenuItem?.(), this.orderMenuItem(),
        {
          id: "anim:open",
          label: "Animar",
          active: !!(node && this.countTargetAnimations?.("node", node.id) > 0),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h4l2-5 3 10 2-5h3"/>`
        }
      ].filter(Boolean);
    } else if (page === "node-text-edit") {
      const nodes = this.getContextTextNodes();
      const node = this.nodeById(this.contextNodeId) || nodes[0];
      const sizes = [...new Set(nodes.map(n => this.getNodeTextProps(n).fontSize))];
      const sameSize = sizes.length <= 1;
      const fontSize = sizes.length === 1 ? sizes[0] : this.getNodeTextProps(node).fontSize;
      const fsText = sameSize ? `${fontSize}px` : "±";
      const sizeLabel = sameSize
        ? `Tamanho do texto • ${fontSize}px (role o mouse)`
        : `Tamanho do texto • vários (${nodes.length} elementos, role o mouse)`;
      raw = [
        {
          id: "node-size",
          label: sizeLabel,
          active: true,
          sizeBadge: fsText,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5h16v2M12 5v14m-3 0h6"/>`
        },
        {
          id: "page:text-align",
          label: "Alinhamento do texto",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16M4 9.500h10M4 14h16M4 18.500h7"/>`
        },
        {
          id: "node-fit-text",
          label: "Ajustar ao tamanho do texto",
          disabled: !nodes.some(n => n?.text?.trim()),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8 10h8M8 14h5"/>`
        },
        {
          id: "node-one-line",
          label: "Deixar em uma linha só",
          disabled: !nodes.some(n => n?.text?.trim()),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M7 12h10M6.500 8.500L3 12l3.500 3.500M17.500 8.500L21 12l-3.500 3.500"/>`
        },
        {
          id: "anim:open",
          label: "Animar",
          active: nodes.some(n => this.countTargetAnimations?.("node", n.id) > 0),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h4l2-5 3 10 2-5h3"/>`
        }
      ];
    } else if (page === "text-align") {
      const nodes = this.getContextTextNodes();
      const props = nodes.length ? nodes.map(n => this.getNodeTextProps(n)) : [this.getNodeTextProps(this.nodeById(this.contextNodeId))];
      const aligns = new Set(props.map(p => p.align));
      const valigns = new Set(props.map(p => p.valign));
      const align = aligns.size === 1 ? [...aligns][0] : null;
      const valign = valigns.size === 1 ? [...valigns][0] : null;
      raw = [
        {
          id: "node-align:right",
          label: "Alinhar texto à direita",
          active: align === "right",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M10 10h10M6 14h14M12 18h8"/>`
        },
        {
          id: "node-valign:top",
          label: "Alinhar texto ao topo",
          active: valign === "top",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16M8 9h8M10 13h4"/>`
        },
        {
          id: "node-valign:bottom",
          label: "Alinhar texto embaixo",
          active: valign === "bottom",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M10 11h4M8 15h8M4 19h16"/>`
        },
        {
          id: "node-valign:middle",
          label: "Centralizar verticalmente",
          active: valign === "middle",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 12h16M8 7h8M8 17h8"/>`
        },
        {
          id: "node-align:center",
          label: "Centralizar texto",
          active: align === "center",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M7 10h10M5 14h14M8 18h8"/>`
        },
        {
          id: "node-align:justify",
          label: "Justificar (linhas do mesmo comprimento)",
          active: align === "justify",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16"/>`
        },
        {
          id: "node-align:left",
          label: "Alinhar texto à esquerda",
          active: align === "left",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 10h10M4 14h14M4 18h8"/>`
        }
      ];
    } else if (page === "arrow-edit") {
      const arrows = this.getContextArrows();
      const arr = this.arrowById(this.contextArrowId) || arrows[0];
      const isMulti = arrows.length > 1;
      const isDashed = arrows.length > 0 && arrows.every(a => a.dashed || a.style === "dashed");
      const isRounded = arrows.length > 0 && arrows.every(a => !!a.rounded);
      const isCurved = arrows.length > 0 && arrows.every(a => a.style === "curved");
      const isNoHead = arrows.length > 0 && arrows.every(a => a.noHead || a.style === "line");
      const sNode = !isMulti && arr?.startBind?.nodeId ? this.nodeById(arr.startBind.nodeId) : null;
      const eNode = !isMulti && arr?.endBind?.nodeId ? this.nodeById(arr.endBind.nodeId) : null;
      const isCppPair = !!(sNode && eNode && (this.isCppFlowBlockType?.(sNode.type) || (sNode.type === "custom-shape" && sNode.innerNodes?.length)) && (this.isCppFlowBlockType?.(eNode.type) || (eNode.type === "custom-shape" && eNode.innerNodes?.length)));
      const widths = [...new Set(arrows.map(a => this.arrowWidth(a)))];
      const sameWidth = widths.length <= 1;
      const widthText = sameWidth ? `${this.formatDrawWidth(widths[0] ?? this.arrowWidth(arr))}px` : "±";
      const widthLabel = sameWidth
        ? `Grossura • ${widthText} (role o mouse)`
        : `Grossura • várias (${arrows.length} setas, role o mouse)`;
      raw = [
        {
          id: "arrow-width",
          label: widthLabel,
          active: true,
          sizeBadge: widthText,
          icon: `<path stroke="none" fill="currentColor" d="M3 5.500h18v1H3zM3 10.500h18v2.500H3zM3 16.500h18v4.500H3z"/>`
        },
        {
          id: "arrow-add-point",
          label: "Adicionar ponto (90°)",
          disabled: isMulti,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/>`
        },
        {
          id: "arrow-add-curve-point",
          label: "Adicionar ponto de curva",
          disabled: isMulti,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 17c3-7 9-10 16-10"/><circle cx="11" cy="10" r="2.2" fill="currentColor"/>`
        },
        {
          id: "arrow-toggle-dashed",
          label: isDashed ? "Remover pontilhado" : "Tornar pontilhada",
          active: isDashed,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2.5 3.5" d="M5 19L17 7"/><path stroke-linecap="round" stroke-linejoin="round" d="M11 5h8v8"/>`
        },
        {
          id: "arrow-toggle-rounded",
          label: isRounded ? "Bordas retas" : "Arredondar bordas",
          active: isRounded,
          icon: isRounded
            ? `<path stroke-linecap="round" stroke-linejoin="miter" d="M5 19V6h14"/><path stroke-linecap="round" stroke-linejoin="round" d="M15.500 2.500L19 6l-3.500 3.500"/>`
            : `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19v-6a7 7 0 0 1 7-7h7"/><path stroke-linecap="round" stroke-linejoin="round" d="M15.500 2.500L19 6l-3.500 3.500"/>`
        },
        {
          id: "arrow-toggle-curved",
          label: isCurved ? "Tornar reta" : "Tornar curva",
          active: isCurved,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18C6 9 12 6 19 6m0 0l-4-3.5M19 6l-4 3.5"/>`
        },
        {
          id: "arrow-toggle-head",
          label: isNoHead ? "Adicionar cabeça da seta" : "Remover cabeça da seta",
          active: isNoHead,
          icon: isNoHead
            ? `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>`
            : `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5"/>`
        },
        {
          id: "arrow-edit-tail-text",
          label: typeof arr?.tailText === "string" || arr?.style === "labeled" ? "Editar texto da seta" : "Adicionar texto na ponta",
          active: !isMulti && !!(arr && (arr.style === "labeled" || (arr.tailText && arr.tailText.trim()))),
          disabled: isMulti,
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h10M9 7v10m4-5h7m0 0l-3-3m3 3l-3 3"/>`
        },
        ...(isCppPair ? [{
          id: "arrow-insert-delay",
          label: "Adicionar atraso (Delay)",
          icon: `<circle cx="12" cy="12" r="8"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="20" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l2.5 2"/>`
        }] : []),
        {
          id: "anim:open",
          label: "Animar",
          active: arrows.some(a => this.countTargetAnimations?.("arrow", a.id) > 0),
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h4l2-5 3 10 2-5h3"/>`
        }
      ];
    } else if (page === "arrow") {
      raw = [
        {
          id: "arrow-style:solid",
          label: "Seta padrão",
          active: this.activeTool === "arrow" && this.arrowStyle === "solid",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5m0 0h-8m8 0v8"/>`
        },
        {
          id: "arrow-style:line",
          label: "Reta (sem cabeça)",
          active: this.activeTool === "arrow" && this.arrowStyle === "line",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 19L19 5"/>`
        },
        {
          id: "arrow-style:dashed",
          label: "Seta pontilhada",
          active: this.activeTool === "arrow" && this.arrowStyle === "dashed",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2.5 3.5" d="M5 19L17 7"/><path stroke-linecap="round" stroke-linejoin="round" d="M11 5h8v8"/>`
        },
        {
          id: "arrow-style:elbow",
          label: "Seta em L (90°)",
          active: this.activeTool === "arrow" && this.arrowStyle === "elbow",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18V9a2 2 0 012-2h11m0 0l-4-4m4 4l-4 4"/>`
        },
        {
          id: "arrow-style:curved",
          label: "Seta curva",
          active: this.activeTool === "arrow" && this.arrowStyle === "curved",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M5 18C6 9 12 6 19 6m0 0l-4-3.5M19 6l-4 3.5"/>`
        },
        {
          id: "arrow-style:labeled",
          label: "Seta com texto",
          active: this.activeTool === "arrow" && this.arrowStyle === "labeled",
          icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7h6M7 7v10m4-5h9m0 0l-3.5-3.5M19 12l-3.5 3.5"/>`
        }
      ];
    } else if (page === "shapes") {
      raw = [
        { id: "shape:rect", dragShape: "rect", label: "Retângulo", icon: `<rect x="3" y="5" width="18" height="14" rx="3"/>` },
        { id: "shape:ellipse", dragShape: "ellipse", label: "Elipse", icon: `<ellipse cx="12" cy="12" rx="8.5" ry="7"/>` },
        { id: "shape:diamond", dragShape: "diamond", label: "Losango", icon: `<polygon points="12,3 21,12 12,21 3,12"/>` },
        { id: "page:flowchart", label: "Fluxograma (mais formas)", icon: `<rect x="3" y="3" width="7" height="5" rx="2.5"/><polygon points="17,10 22,14 17,18 12,14"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 8v6h5.5M17 18v3"/>` },
        { id: "page:solids", label: "Formas tridimensionais", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M2.5 11.5l5.500-2.700 5.500 2.700v6L8 20.500l-5.500-3zM2.500 11.500L8 14.500l5.500-3M8 14.500v6"/><circle cx="17" cy="7" r="4.300"/><path stroke-linecap="round" stroke-width="1.300" d="M12.700 7c0 2 8.600 2 8.600 0"/>` },
        { id: "page:custom-shapes", label: "Minhas Formas", icon: `<rect x="3" y="4" width="18" height="16" rx="3"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 14l2.5-4 2.5 3 2-2 2 3"/>` },
        { id: "shape-action:new-custom-shape", label: "Nova Forma", icon: `<rect x="3" y="4" width="18" height="16" rx="3" stroke-dasharray="3 2.5"/><path stroke-linecap="round" d="M12 8.5v7M8.5 12h7"/>` },
      ];
    } else if (page === "solids") {
      raw = this.solidMenuItems();
    } else if (page === "custom-shapes") {
      const savedShapes = this.getCustomShapes?.() || [];
      if (!savedShapes.length) {
        raw = [
          {
            id: "custom-shape:empty",
            label: "Nenhuma forma criada (use Formas → Nova Forma)",
            disabled: true,
            icon: `<rect x="3" y="4" width="18" height="16" rx="3" stroke-dasharray="3 2.5"/><path stroke-linecap="round" d="M8 12h8"/>`
          }
        ];
      } else {
        raw = savedShapes.map(cs => ({
          id: `custom-shape-item:${cs.id}`,
          dragShape: `custom-shape:${cs.id}`,
          customShapeId: cs.id,
          customIconHtml: cs.iconSvg || "",
          label: `${cs.name} • arraste (botão direito: excluir)`,
          icon: `<rect x="4" y="4" width="16" height="16" rx="3"/>`
        }));
      }
    } else if (page === "flowchart") {
      raw = [
        { id: "shape:pill", dragShape: "pill", label: "Início / Fim", icon: `<rect x="3" y="7" width="18" height="10" rx="5"/>` },
        { id: "shape:rect", dragShape: "rect", label: "Processo", icon: `<rect x="3" y="5" width="18" height="14" rx="2.5"/>` },
        { id: "shape:diamond", dragShape: "diamond", label: "Decisão", icon: `<polygon points="12,3 21,12 12,21 3,12"/>` },
        { id: "shape:parallelogram", dragShape: "parallelogram", label: "Entrada / Saída", icon: `<polygon points="6,5 21,5 18,19 3,19"/>` },
        { id: "shape:document", dragShape: "document", label: "Documento", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 4h16v13q-4 3-8 0t-8 1Z"/>` },
        { id: "shape:database", dragShape: "database", label: "Banco de Dados", icon: `<ellipse cx="12" cy="6.5" rx="7.5" ry="3"/><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 6.5v11c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-11"/>` },
        { id: "shape:hexagon", dragShape: "hexagon", label: "Preparação / Loop", icon: `<polygon points="6.5,5 17.5,5 21.5,12 17.5,19 6.5,19 2.5,12"/>` }
      ];
    } else if (page === "code-blocks") {
      raw = [
        { id: "shape:cpp", dragShape: "cpp", label: "Bloco", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9.5L5.5 12l3 2.5M15.5 9.5l3 2.5-3 2.5M13 8.5l-2 7"/>` },
        { id: "page:code-io", label: "IO", icon: `<rect x="3" y="5" width="18" height="14" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 10h8m0 0l-2-2m2 2l-2 2M17 14H9m0 0l2-2m-2 2l2 2"/>` },
        { id: "shape:cpp-global", dragShape: "cpp-global", label: "Variáveis Globais", icon: `<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="3.5" ry="8"/><path stroke-linecap="round" d="M4.5 9.5h15M4.5 14.5h15"/>` },
        { id: "shape:cpp-func", dragShape: "cpp-func", label: "Função", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="9" r="1.5" fill="currentColor"/><circle cx="3" cy="15" r="1.5" fill="currentColor"/><circle cx="21" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 15c0-3 1.5-6 3-6s1.5 3 3 6M8.5 12h7"/>` },
        { id: "shape:cpp-op", dragShape: "cpp-op", label: "Operação", icon: `<rect x="4" y="4" width="16" height="16" rx="2.5"/><circle cx="4" cy="9" r="1.5" fill="currentColor"/><circle cx="4" cy="15" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.5 12h5M12 9.5v5"/>` },
        { id: "shape:cpp-delay", dragShape: "cpp-delay", label: "Atraso (Delay)", icon: `<circle cx="12" cy="12" r="8"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="20" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l2.5 2"/>` },
        { id: "page:code-cond", label: "Condicionais", icon: `<polygon points="12,3 21,12 12,21 3,12"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 8.5v4m0 3.5h.01"/>` },
        { id: "page:code-loops", label: "Loops", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 12a8 8 0 0114.93-4M20 4v4h-4M20 12a8 8 0 01-14.93 4M4 20v-4h4"/>` }
      ];
    } else if (page === "code-extra") {
      raw = [
        { id: "shape:cpp-random", dragShape: "cpp-random", label: "Aleatório", icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/>` },
        { id: "shape:cpp-cast", dragShape: "cpp-cast", label: "Cast", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.5" fill="currentColor"/><circle cx="21" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 9.5h8l-2.2-2M16 14.5H8l2.2 2"/>` },
        { id: "shape:cpp-class", dragShape: "cpp-class", label: "Classe", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 8h10M7 12h6M7 16h8"/>` },
        { id: "shape:cpp-struct", dragShape: "cpp-struct", label: "Struct", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 8h6M7 12h10M7 16h8"/>` },
        { id: "shape:cpp-string", dragShape: "cpp-string", label: "String / Texto", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 15l2.5-6 2.5 6M8.3 13.3h3.4M14.5 11.5h3v3.5h-3z"/>` },
        { id: "shape:cpp-vector", dragShape: "cpp-vector", label: "Vector (std::vector)", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 8v8h1.8M16.5 8v8h-1.8M10 12h4"/>` },
        { id: "shape:cpp-math", dragShape: "cpp-math", label: "Matemática (<cmath>)", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 14.5l2 2 2.5-7h3.5M13.5 12l2.5 3.5M16 12l-2.5 3.5"/>` },
        { id: "shape:cpp-matrix", dragShape: "cpp-matrix", label: "Matriz", icon: `<rect x="3" y="4" width="16" height="16" rx="2.5"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 9h2m4 0h2M7 12h2m4 0h2M7 15h2m4 0h2"/>` },
        { id: "shape:cpp-plot", dragShape: "cpp-plot", label: "Gráfico / Plot", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 16V8m0 8h10M9 13l2.5-3 2.5 2 2.5-4"/>` },
        { id: "shape:cpp-csv", dragShape: "cpp-csv", label: "CSV", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 9h10M7 13h10M7 17h10M11 9v8M15 9v8"/>` }
      ];
    } else if (page === "code-tertiary") {
      raw = [
        {
          id: "page:code-subflows",
          label: "Subfluxos",
          icon: `<rect x="3" y="4" width="18" height="16" rx="3"/><rect x="6.5" y="8" width="4.5" height="3.5" rx="0.8"/><rect x="13" y="12.5" width="4.5" height="3.5" rx="0.8"/><path stroke-linecap="round" d="M11 9.75h1.5v4.5H13"/>`
        },
        {
          id: "shape:cpp-map",
          dragShape: "cpp-map",
          label: "Map / Dicionário",
          icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 9h3M13.5 9h3M11 9l2 0M7.5 12h3M13.5 12h3M7.5 15h3M13.5 15h3"/>`
        },
        {
          id: "shape:cpp-set",
          dragShape: "cpp-set",
          label: "Set / Conjunto",
          icon: `<circle cx="9.5" cy="12" r="5.5"/><circle cx="14.5" cy="12" r="5.5"/>`
        },
        {
          id: "shape:cpp-adapter",
          dragShape: "cpp-adapter",
          label: "Stack / Queue / Deque",
          icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 9h9M7.5 12h9M7.5 15h9"/>`
        }
      ];
    } else if (page === "code-subflows") {
      const saved = this.getSavedSubflows?.() || [];
      if (!saved.length) {
        raw = [
          {
            id: "subflow:empty",
            label: "Nenhum subfluxo salvo (botão direito em um Subfluxo → Salvar no menu)",
            disabled: true,
            icon: `<rect x="3" y="4" width="18" height="16" rx="3"/><path stroke-linecap="round" d="M8 12h8"/>`
          }
        ];
      } else {
        raw = saved.map(sf => ({
          id: `subflow:${sf.id}`,
          dragShape: `cpp-saved-subflow:${sf.id}`,
          savedSubflowId: sf.id,
          label: `${sf.name} • arraste (botão direito: excluir)`,
          sizeBadge: String(sf.innerNodes?.length || 0),
          icon: `<rect x="3" y="4" width="18" height="16" rx="3"/><rect x="6.5" y="8" width="4.5" height="3.5" rx="0.8"/><rect x="13" y="12.5" width="4.5" height="3.5" rx="0.8"/><path stroke-linecap="round" d="M11 9.75h1.5v4.5H13"/>`
        }));
      }
    } else if (page === "code-io") {
      raw = [
        { id: "shape:cpp-input", dragShape: "cpp-input", label: "Entrada", icon: `<rect x="3" y="5" width="16" height="14" rx="2.5"/><circle cx="19" cy="9" r="1.6" fill="currentColor"/><circle cx="19" cy="15" r="1.6" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 10h6M7 14h4"/>` },
        { id: "shape:cpp-stdin", dragShape: "cpp-stdin", label: "Entrada (stdin)", icon: `<rect x="3" y="5" width="18" height="14" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 10l3 2.5L7 15M12 15h5"/>` },
        { id: "shape:cpp-output", dragShape: "cpp-output", label: "Saída", icon: `<rect x="5" y="5" width="16" height="14" rx="2.5"/><circle cx="5" cy="12" r="1.6" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 10h8v5H9z"/>` }
      ];
    } else if (page === "code-cond") {
      raw = [
        { id: "shape:cpp-if", dragShape: "cpp-if", label: "IF / ELSE", icon: `<polygon points="12,3 21,12 12,21 3,12"/><circle cx="3" cy="12" r="1.5" fill="currentColor"/><circle cx="21" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.5 10.5h5M12 8.5v7"/>` },
        { id: "shape:cpp-switch", dragShape: "cpp-switch", label: "SWITCH / CASE", icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9h7M8.5 12h7M8.5 15h4.5"/>` },
        { id: "shape:cpp-ternary", dragShape: "cpp-ternary", label: "Ternário (?:)", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="3" cy="9" r="1.4" fill="currentColor"/><circle cx="3" cy="15" r="1.4" fill="currentColor"/><circle cx="21" cy="12" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 9.2c0-1.4 1-2.2 2.2-2.2s2.2.8 2.2 2c0 1.6-2.2 1.9-2.2 3.4M10.2 15.3h.01M15 8.5h2.5M15 12h2.5M15 15.5h2.5"/>` }
      ];
    } else if (page === "code-loops") {
      raw = [
        { id: "shape:cpp-for", dragShape: "cpp-for", label: "FOR", icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M8 9.5h8M14 7.5l2 2-2 2M8 14.5h5"/>` },
        { id: "shape:cpp-while", dragShape: "cpp-while", label: "WHILE", icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 12a3.5 3.5 0 116-2.4M15.5 7.5v2.2h-2.2"/>` },
        { id: "shape:cpp-do-while", dragShape: "cpp-do-while", label: "DO / WHILE", icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="4" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="12" r="1.5" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3.5 3.5 0 11-6 2.4M8.5 16.5v-2.2h2.2"/>` }
      ];
    } else if (page === "frames") {
      raw = this.framePresetItems();
    } else if (page === "frame-edit") {
      raw = this.frameEditItems();
    } else if (page === "cad" || page === "cad-edit") {
      raw = this.cadToolItems(page === "cad-edit");
    } else {
      const wText = `${this.formatDrawWidth(this.drawWidth)}px`;
      const arrow = this.getDefaultRadialPageItems("arrow").find(it => it.id === `arrow-style:${this.arrowStyle}`);
      raw = [
        { id: "tool:select", label: "Selecionar", active: this.activeTool === "select", icon: this.getToolIconSvg("select") },
        { id: "tool:pan", label: "Mover tela", active: this.activeTool === "pan", icon: this.getToolIconSvg("pan") },
        { id: "page:arrow", label: `Setas: ${arrow.label} (dois cliques: tipos)`, active: this.activeTool === "arrow", icon: arrow.icon },
        { id: "tool:draw", label: `${this.drawPenLabel()} • ${wText} (role o mouse; dois cliques: estilos)`, active: this.activeTool === "draw", icon: this.getToolIconSvg("draw"), sizeBadge: wText },
        { id: "tool:erase", label: "Borracha (ou segure ~1s na lousa)", active: this.activeTool === "erase", icon: this.getToolIconSvg("erase") },
        { id: "page:shapes", label: "Formas (arrastar)", icon: `<rect x="4" y="4" width="7" height="7" rx="1.5"/><circle cx="16.5" cy="7.5" r="3.5"/><polygon points="12,13 18,20 6,20"/>` },
        { id: "shape:text", dragShape: "text", label: "Texto / Markdown", icon: `<rect x="2.5" y="3.5" width="19" height="17" rx="4" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 13l2.900-6.500L11.800 13M7 10.800h3.800M17.800 8.600V13"/><circle cx="15.900" cy="10.900" r="2"/><path stroke-linecap="round" stroke-opacity="0.6" d="M6 16.700h8.500"/><path stroke-linecap="round" stroke="#a78bfa" d="M17.800 15.400v2.600"/>` },
        { id: "shape-action:image", label: "Imagem (selecionar arquivo)", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9" r="1.4" fill="currentColor"/><path stroke-linecap="round" stroke-linejoin="round" d="M21 15l-5-5L5 20"/>` },
        { id: "page:cad", label: "Desenho CAD", active: !!this.isCadTool?.(this.activeTool), icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 20V5l15 15H4z"/><path stroke-linecap="round" d="M8 16v-4.5l4.5 4.5H8z"/>` },
        { id: "page:frames", label: "Regiões e apresentação (arrastar)", icon: `<rect x="3" y="4" width="18" height="12" rx="1.500"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 16v3M8 20l4-1 4 1M7 12l3-3 2.500 2L17 7.500"/>` },
        { id: "page:code-blocks", label: "C/C++", icon: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9.5L5.5 12l3 2.5M15.5 9.5l3 2.5-3 2.5M13 8.5l-2 7"/>` },
        this.matchSizeMenuItem(),
        this.linkMenuItem?.(), this.orderMenuItem(),
        { id: "undo", label: "Desfazer", disabled: !this.history.length, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 14l-4-4m0 0l4-4m-4 4h11a4 4 0 010 8h-1"/>` },
        { id: "clear-board", label: "Limpar lousa", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>` }
      ].filter(Boolean);
    }
    if (page === "node-text-edit" || page === "arrow-edit" || page === "frame-edit") raw = [...raw, this.matchSizeMenuItem(), this.linkMenuItem?.(), this.orderMenuItem()].filter(Boolean);
    return raw;
  },

  getRadialItemCatalogMap() {
    const map = new Map();
    for (const sec of this.RADIAL_EDITABLE_PAGES) {
      const items = this.getDefaultRadialPageItems(sec.id);
      for (const it of items) {
        if (it?.id && !map.has(it.id)) {
          map.set(it.id, it);
        }
      }
    }
    return map;
  },

  getRadialNextSectionId(page, cfgOverride = null) {
    const cfg = cfgOverride || this.loadRadialMenuConfig();
    const sec = cfg?.sections?.[page];
    if (sec && Object.prototype.hasOwnProperty.call(sec, "nextSectionId")) {
      return sec.nextSectionId || null;
    }
    if (page === "code-blocks") return "code-extra";
    if (page === "code-extra") return "code-tertiary";
    if (page === "cad") return "cad-edit";
    return null;
  },

  getRadialMenuItems(pageOverride = null) {
    const page = pageOverride || this.contextMenuPage || "main";
    const defaults = this.getDefaultRadialPageItems(page);
    let raw = defaults;

    const cfg = this.loadRadialMenuConfig();
    const sec = cfg.sections?.[page];
    const custom = Array.isArray(sec?.items);
    const variants = (custom ? sec.variants : this.DEFAULT_SLOT_VARIANTS[page]) || {};
    if (!custom) {
      const inside = new Set(Object.values(variants).flatMap(v => Object.values(v)));
      raw = defaults.filter(it => !inside.has(it.id));
    }
    if (sec && Array.isArray(sec.items)) {
      const defaultMap = new Map(defaults.map(it => [it.id, it]));
      const catalog = this.getRadialItemCatalogMap();
      const mapped = sec.items
        .map(id => defaultMap.get(id) || defaultMap.get(id.replace(/^color:/, "stroke-delete:")) || catalog.get(id)) // o × fica no lugar da cor
        .filter(Boolean);
      const maxN = Number(sec.maxItems);
      raw = Number.isFinite(maxN) && maxN > 0 ? mapped.slice(0, maxN) : mapped;
      // Página de cores arrumada no editor antes de haver cores próprias: as novas, o + e o × entram mesmo assim
      if (page === "draw") raw = [...raw, ...defaults.filter(it => !raw.includes(it) && !/^color:[a-z]/.test(it.id))];
    }

    if (page === "draw" && custom) {
      const rank = it => (/^captured/.test(it.id) ? 1 : it.id === "stroke-add" ? 2 : it.id === "stroke-dropper" ? 3 : 0);
      raw = [...raw].sort((a, b) => rank(a) - rank(b));
    }

    // Num menu arrumado no editor antes de existirem Ordem ou Igualar dimensões, elas entram mesmo assim
    for (const extra of custom && page !== "order" ? defaults.filter(it => it.id === "page:order" || it.id === "page:link" || it.id === "link:new") : []) {
      if (!raw.some(it => it.id === extra.id)) raw = [...raw, extra];
    }
    const matchSize = custom && page !== "order" && defaults.find(it => it.id === "match-size");
    if (matchSize && !raw.some(it => it.id === matchSize.id)) raw = [...raw, matchSize];
    const fitText = custom && page === "node-text-edit" && defaults.find(it => it.id === "node-fit-text");
    if (fitText && !raw.some(it => it.id === fitText.id)) raw = [...raw, fitText];

    if (Object.keys(variants).length) {
      let catalog = null;
      const find = id => defaults.find(it => it.id === id) || (catalog ||= this.getRadialItemCatalogMap()).get(id);
      raw = raw.map(base => {
        const slot = {};
        for (const key of Object.keys(this.SLOT_KEYS)) {
          const it = variants[base.id]?.[key] && find(variants[base.id][key]);
          if (it) slot[key] = it;
        }
        if (!Object.keys(slot).length) return base;
        const layer = this._radialLayers?.[page]?.[base.id];
        return { ...(slot[layer] || base), slot: { base, variants: slot, layer: slot[layer] ? layer : null } };
      });
    }

    const step = (Math.PI * 2) / Math.max(1, raw.length);
    return raw.map((it, idx) => ({
      ...it,
      angle: -Math.PI / 2 + idx * step
    }));
  },

  // Shift, Ctrl ou Alt sobre um espaço mostra a opção daquela tecla; a mesma tecla de novo volta para a principal.
  // Devolve se o espaço tinha essa opção
  toggleRadialLayer(key, itemId = this.contextMenuHoverId) {
    const slot = this.getRadialMenuItems().find(it => it.id === itemId)?.slot;
    if (!slot?.variants[key]) return false;
    this.showRadialLayer(slot, slot.layer === key ? null : key);
    return true;
  },

  // Põe à mostra a opção de uma tecla; sem tecla, a principal
  showRadialLayer(slot, key) {
    const layers = ((this._radialLayers ||= {})[this.contextMenuPage || "main"] ||= {});
    if (key) layers[slot.base.id] = key;
    else delete layers[slot.base.id];
    this.contextMenuHoverId = (key ? slot.variants[key] : slot.base).id;
    this._radialFlip = this.contextMenuHoverId;
    this.renderRadialMenu();
    this._radialFlip = null;
    this.updateRadialHoverUI(this.contextMenuHoverId);
  },

  // O item sob o dedo: o ícone ou o setor dele
  radialItemAt(e) {
    const menu = e.target.closest?.("#board-context-menu");
    if (!menu) return null;
    const items = this.getRadialMenuItems(), id = e.target.closest("[data-item-id]")?.dataset.itemId;
    if (id || !e.target.closest(".pdf-radial-ring")) return items.find(it => it.id === id) || null;
    const box = menu.getBoundingClientRect(), angle = Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2);
    const away = it => Math.abs(Math.atan2(Math.sin(it.angle - angle), Math.cos(it.angle - angle)));
    return items.reduce((best, it) => (!best || away(it) < away(best) ? it : best), null);
  },

  // No toque: a opção seguinte do espaço; depois da última, volta para a principal
  nextRadialLayer(id) {
    this.endSlotSwipe();
    const slot = this.getRadialMenuItems().find(it => it.id === id)?.slot;
    if (!slot) return;
    const keys = Object.keys(slot.variants), next = keys[keys.indexOf(slot.layer) + 1];
    this._radialHoldUntil = Infinity; // o clique de quando o dedo solta não conta (board-colors.js)
    this.toggleRadialLayer(next || slot.layer, id);
  },

  // Arrastar um espaço para fora, na direção em que ele está no círculo. Cada SLOT_STEP a mais passa para outra opção, e trazer
  // o dedo de volta desfaz. Quem escolhe é soltar: assim dá para passar pelas opções de um espaço que tem três ou quatro
  SLOT_PULL: 24, // px até a primeira troca
  SLOT_STEP: 20,

  moveSlotSwipe(e) {
    const swipe = this._slotSwipe;
    if (swipe?.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    const out = dx * Math.cos(swipe.angle) + dy * Math.sin(swipe.angle), side = Math.abs(dy * Math.cos(swipe.angle) - dx * Math.sin(swipe.angle));
    if (Math.hypot(dx, dy) > 12) clearTimeout(this._radialSlotTimer); // andou: não está segurando
    if (!swipe.steps && side >= out) return; // para o lado não é este gesto
    const keys = [null, ...Object.keys(swipe.slot.variants)];
    const steps = out < this.SLOT_PULL ? 0 : Math.min(keys.length - 1, 1 + Math.floor((out - this.SLOT_PULL) / this.SLOT_STEP));
    if (steps === swipe.steps) return;
    swipe.steps = steps;
    this._radialHoldUntil = Infinity; // o clique de quando o dedo solta não conta: quem escolhe é o soltar
    this.showRadialLayer(swipe.slot, keys[(keys.indexOf(swipe.slot.layer) + steps) % keys.length]);
  },

  // cancel: outro dedo encostou ou o navegador interrompeu. O espaço volta a mostrar o que mostrava
  endSlotSwipe(cancel = true) {
    clearTimeout(this._radialSlotTimer);
    const swipe = this._slotSwipe;
    this._slotSwipe = null;
    if (!swipe?.steps || !this.radialOpened) return;
    if (cancel) {
      this.showRadialLayer(swipe.slot, swipe.slot.layer);
      return;
    }
    const item = this.getRadialMenuItems().find(it => it.slot?.base.id === swipe.slot.base.id);
    this._radialHoldUntil = this._drawClickAt = this._arrowClickAt = 0; // não é o segundo clique que abre os estilos
    if (item && !item.disabled) this.handleRadialItemClick(item.id);
    this._drawClickAt = this._arrowClickAt = 0;
    this._radialHoldUntil = Date.now() + 350;
  },

  // "Selecionar · Shift: Mover tela"
  slotLabel(it) {
    if (!it.slot) return it.label;
    const name = item => item.label.split(/ [•(]|: /)[0];
    const { base, variants, layer } = it.slot;
    return [it.label, ...Object.entries(variants).map(([key, item]) => `${this.SLOT_KEYS[key]}: ${key === layer ? `voltar a ${name(base)}` : name(item)}`)].join(" · ");
  },

  // Um ponto por tecla ocupada; aceso, é a opção à mostra. Contornado, a ferramenta em uso está ali dentro
  slotDotsHtml(items) {
    return window.radialSlotDots(items.filter(it => it.slot).map(({ angle, slot: { variants, layer } }) => ({
      angle, dots: Object.entries(variants).map(([key, item]) => key === layer ? "is-on" : item.active ? "is-active" : "")
    })));
  },

  updateRadialHoverUI(hoverId) {
    this.contextMenuHoverId = hoverId;
    const menu = document.getElementById("board-context-menu");
    if (!menu) return;
    menu.querySelectorAll(".pdf-radial-item").forEach(btn => {
      btn.setAttribute("data-hovered", btn.dataset.itemId === hoverId ? "true" : "false");
    });
    const hubBtn = menu.querySelector(".pdf-radial-hub-btn");
    if (hubBtn) hubBtn.setAttribute("data-hovered", hoverId === "hub" ? "true" : "false");
    menu.querySelectorAll("[data-hub-action]").forEach(btn => {
      btn.setAttribute("data-hovered", btn.dataset.hubAction === hoverId ? "true" : "false");
    });

    const cap = menu.querySelector(".pdf-radial-caption");
    if (!cap) return;
    let label = "";
    if (hoverId && hoverId.startsWith("page:") && menu.querySelector(`[data-hub-action="${hoverId}"]`)) {
      const nextId = hoverId.slice(5);
      const cfg = this.loadRadialMenuConfig();
      label = cfg.sections?.[nextId]?.label || (nextId === "code-extra" ? "Mais blocos" : "Mais opções");
    } else if (hoverId === "hub") {
      const ctxNode = this.contextMenuPage === "node-text-edit" && this.getContextTextNodes().length <= 1 ? this.nodeById(this.contextNodeId) : null;
      if (this.contextMenuPage === "node-text-edit" && this.isGeometricShapeNode(ctxNode)) {
        label = "Estilo da forma (fundo e contorno)";
      } else {
        label = (this.contextMenuPage === "main" || this.contextMenuPage === "text-style" || (this.contextMenuPage === "node-shape-edit" && !this._nodeShapeFromTextEdit) || this.contextMenuPage === "arrow-edit" || this.contextMenuPage === "frame-edit" || this.contextMenuPage === "node-text-edit")
          ? "Fechar menu"
          : "Voltar";
      }
    } else if (hoverId) {
      const item = this.getRadialMenuItems().find(it => it.id === hoverId);
      if (item) label = this.slotLabel(item);
    }
    cap.textContent = label;
    cap.setAttribute("data-visible", label ? "true" : "false");
  },

  handleRadialItemClick(itemId) {
    if (Date.now() < this._radialHoldUntil) return; // o soltar do dedo depois de segurar uma cor
    if (this._strokeArmed && !itemId.startsWith("stroke-delete:")) {
      this._strokeArmed = null; // tocar em outro lugar da roda só esconde o ×
      this.renderRadialMenu();
      return;
    }
    // Clique no setor, fora do ícone. No próprio ícone, quem coloca é o soltar do arraste (onPaletteDragEnd)
    const shape = this.getRadialMenuItems().find(it => it.id === itemId)?.dragShape;
    if (shape) {
      this.placePaletteAtCenter(shape);
      return;
    }
    if (itemId === "stroke-add" || itemId.startsWith("stroke-delete:")) {
      this.onStrokeColorItem(itemId);
      return;
    }
    if (itemId === "arc-color:edit" || itemId === "arc-color:delete") {
      this.runArcColorMenuAction(itemId.slice(10));
      return;
    }
    if (itemId.startsWith("tstyle:")) {
      this.onTextStyleItem(itemId);
      return;
    }
    if (itemId === "hub" && (this.contextMenuPage === "text-style" || this.contextMenuPage === "arc-color")) {
      this.closeRadialMenu();
      return;
    }
    if (itemId === "stroke-dropper") {
      this.pickRadialColor("draw");
      return;
    }
    if (itemId.startsWith("captured-delete:")) {
      this.forgetColor(itemId.slice(16));
      return;
    }
    if (this._capturedArmed) {
      this._capturedArmed = null; // tocar em outro lugar da roda só esconde o ×
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("captured:")) {
      const hex = itemId.slice(9), page = this.contextMenuPage === "recent-colors" ? this._recentFrom : this.contextMenuPage;
      if (page !== "text-style") this.applyPickedColor("draw", hex);
      else {
        this.styleSelectedText({ color: this.selectedTextStyle().color === hex ? null : hex });
        this.renderRadialMenu();
      }
      return;
    }
    if (itemId === "hub") {
      if (this.contextMenuPage === "recent-colors") {
        this.contextMenuPage = this._recentFrom || "main";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "link") {
        this.contextMenuPage = this._linkFrom || "main";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "order") {
        this.contextMenuPage = this._orderFrom || "main";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "text-align") {
        this.contextMenuPage = "node-text-edit";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "draw") {
        this.contextMenuPage = this._strokeColorFrom || "pens"; // volta para onde ela foi aberta
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "flowchart" || this.contextMenuPage === "solids" || this.contextMenuPage === "custom-shapes") {
        this.contextMenuPage = "shapes";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "code-cond" || this.contextMenuPage === "code-loops" || this.contextMenuPage === "code-io" || this.contextMenuPage === "code-extra") {
        this.contextMenuPage = "code-blocks";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "code-tertiary") {
        this.contextMenuPage = "code-extra";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "code-subflows") {
        this.contextMenuPage = "code-tertiary";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "cad-edit") {
        this.contextMenuPage = "cad";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "node-shape-edit" && this._nodeShapeFromTextEdit) {
        this._nodeShapeFromTextEdit = false;
        this.contextMenuPage = "node-text-edit";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else if (this.contextMenuPage === "node-text-edit") {
        const ctxNode = this.getContextTextNodes().length <= 1 ? this.nodeById(this.contextNodeId) : null;
        if (this.isGeometricShapeNode(ctxNode)) {
          this._nodeShapeFromTextEdit = true;
          this.contextMenuPage = "node-shape-edit";
          this.contextMenuHoverId = null;
          this.renderRadialMenu();
        } else {
          this.closeRadialMenu();
        }
      } else if (this.contextMenuPage !== "main" && this.contextMenuPage !== "arrow-edit" && this.contextMenuPage !== "frame-edit" && this.contextMenuPage !== "node-image" && this.contextMenuPage !== "node-text-edit" && this.contextMenuPage !== "node-shape-edit") {
        const cfg = this.loadRadialMenuConfig();
        const prevSec = cfg.sections?.[this.contextMenuPage]?.prevSectionId;
        this.contextMenuPage = (prevSec && (prevSec === "main" || cfg.sections?.[prevSec])) ? prevSec : "main";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
      } else {
        this.closeRadialMenu();
      }
      return;
    }
    if (itemId.startsWith("frame-")) {
      this.onFrameItem(itemId);
      return;
    }
    if (itemId === "page:node-shape-edit") {
      this._nodeShapeFromTextEdit = true;
      this.contextMenuPage = "node-shape-edit";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId === "node-size" || itemId === "arrow-width" || itemId === "shape-fill-opacity") {
      return;
    }
    if (itemId === "shape-toggle-no-fill") {
      this.toggleContextNodeShapeProp("noFill");
      return;
    }
    if (itemId === "shape-toggle-dashed") {
      this.toggleContextNodeShapeProp("dashedBorder");
      return;
    }
    if (itemId === "shape-toggle-no-border") {
      this.toggleContextNodeShapeProp("noBorder");
      return;
    }
    if (itemId === "shape-toggle-3d") {
      this.toggleContextNodeShapeProp("effect3d");
      return;
    }
    if (itemId === "page:link") {
      this._linkFrom = this.contextMenuPage;
      this.contextMenuPage = "link";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("link:")) {
      this.closeRadialMenu();
      this.runLinkAction(itemId.slice(5));
      return;
    }
    if (itemId === "page:order") {
      this._orderFrom = this.contextMenuPage;
      this.contextMenuPage = "order";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("order:")) {
      this.arrangeSelected(itemId.slice(6));
      this.renderRadialMenu(); // a página fica aberta, para repetir
      return;
    }
    if (itemId === "match-size") {
      this.closeRadialMenu();
      this.matchSelectedDimensions();
      return;
    }
    if (itemId === "node-fit-text") {
      const ids = this.getContextTextNodes().map(n => n.id);
      this.closeRadialMenu();
      this.fitNodeToText(ids.length ? ids : this.contextNodeId);
      return;
    }
    if (itemId === "node-one-line") {
      const ids = this.getContextTextNodes().map(n => n.id);
      this.closeRadialMenu();
      this.fitNodeToOneLine(ids.length ? ids : this.contextNodeId);
      return;
    }
    if (itemId.startsWith("node-align:")) {
      this.setContextNodeTextProp("textAlign", itemId.slice(11));
      return;
    }
    if (itemId.startsWith("node-valign:")) {
      this.setContextNodeTextProp("textValign", itemId.slice(12));
      return;
    }
    if (itemId === "arrow-add-point") {
      this.addWaypointToContextArrow();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "arrow-add-curve-point") {
      this.addCurvePointToContextArrow();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-dashed") {
      this.toggleDashedOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-rounded") {
      this.toggleRoundedOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-curved") {
      this.toggleCurvedOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-toggle-head") {
      this.toggleHeadOnContextArrow();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "arrow-edit-tail-text") {
      const targetId = this.contextArrowId;
      this.closeRadialMenu();
      if (targetId) this.beginArrowTailEdit(targetId);
      return;
    }
    if (itemId === "arrow-insert-delay") {
      this.insertDelayOnContextArrow?.();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "anim:open") {
      const target = this.contextMenuPage === "arrow-edit" && this.contextArrowId
        ? { kind: "arrow", id: this.contextArrowId }
        : this.contextNodeId
          ? { kind: "node", id: this.contextNodeId }
          : null;
      this.closeRadialMenu();
      this.openAnimInspector?.(target);
      return;
    }

    if (itemId.startsWith("pen:")) {
      this.setDrawPen(itemId.slice(4));
      // De volta ao menu principal, onde o ícone do desenho livre já é o do estilo escolhido
      this.contextMenuPage = "main";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    // Desenho livre: um clique liga; o segundo, logo em seguida, abre os estilos. O menu é redesenhado
    // no primeiro, então o navegador não veria um duplo clique
    if (itemId === "tool:draw") {
      const now = performance.now(), again = now - (this._drawClickAt || -1000) < 420;
      this._drawClickAt = again ? 0 : now;
      if (again && this.radialOpened) {
        this.contextMenuPage = "pens";
        this.contextMenuHoverId = null;
        this.renderRadialMenu();
        return;
      }
    }
    if (itemId.startsWith("tool:")) {
      this.setTool(itemId.slice(5));
      this.updateViewportCursor();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "page:arrow") {
      // Como no desenho livre: um clique usa a seta escolhida, dois abrem os tipos
      const now = performance.now(), again = now - (this._arrowClickAt || -1000) < 420;
      this._arrowClickAt = again ? 0 : now;
      if (!again || !this.radialOpened) {
        this.setTool("arrow");
        this.updateViewportCursor();
        this.renderRadialMenu();
        return;
      }
      this.contextMenuPage = "arrow";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("arrow-style:")) {
      const st = itemId.slice(12);
      this.arrowStyle = this.ARROW_STYLES.includes(st) ? st : "solid";
      this.savePrefs();
      this.activeTool = "arrow";
      this.updateToolbarUI();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "image-cut" || itemId === "image-restore") {
      const { left, top, width, height } = document.getElementById("board-context-menu").getBoundingClientRect(), id = this.contextNodeId;
      this.closeRadialMenu();
      if (itemId === "image-restore") this.restoreOriginalImage(id);
      else this.openImageCut(id, { x: left + width / 2 - 16, y: top + height / 2 - 16, width: 32, height: 32 });
      return;
    }
    if (itemId === "shape-action:image") {
      const menu = document.getElementById("board-context-menu");
      let wp = null;
      if (menu) {
        const r = menu.getBoundingClientRect();
        wp = this.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
      }
      this.closeRadialMenu();
      this.triggerImageUpload(wp);
      return;
    }
    if (itemId === "shape-action:new-custom-shape") {
      this.closeRadialMenu();
      this.startCustomShapeCreation?.();
      return;
    }
    if (itemId === "page:custom-shapes") {
      this.contextMenuPage = "custom-shapes";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId === "page:cad") {
      this.contextMenuPage = "cad";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("cad:")) {
      this.setTool(itemId);
      this.updateViewportCursor();
      this.closeRadialMenu();
      return;
    }
    if (itemId === "page:draw") {
      this._strokeColorFrom = this.contextMenuPage;
      this.contextMenuPage = "draw";
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("page:")) {
      const targetPage = itemId.slice(5);
      const nextItems = this.getRadialMenuItems(targetPage);
      if (!nextItems.length) return;
      this.contextMenuPage = targetPage;
      this.contextMenuHoverId = null;
      this.renderRadialMenu();
      return;
    }
    if (itemId.startsWith("color:")) {
      this.setDrawColor(itemId.slice(6));
      this.updateViewportCursor();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "width:dynamic") {
      this.activeTool = "draw";
      this.updateViewportCursor();
      return;
    }
    if (itemId === "toggle-palette") {
      this.togglePalette();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "undo") {
      this.undo();
      this.renderRadialMenu();
      return;
    }
    if (itemId === "clear-board") {
      this.confirmClear();
      this.closeRadialMenu();
    }
  },

  ARROW_STYLES: ["solid", "line", "dashed", "elbow", "curved", "labeled"],

  drawPenLabel() {
    return this.drawPen === "pen" ? "Desenho livre" : `Desenho livre: ${this.penOf({ pen: this.drawPen }).label}`;
  },

  formatDrawWidth(w) {
    return Number(Number(w || 3).toFixed(2)).toString();
  },

  canRadialPinchWidth() {
    return APP.activeTab === "lousa" && !!this.radialOpened && this.contextMenuPage === "main" && this.activeTool === "draw";
  },

  canRadialPinchNodeSize() {
    return APP.activeTab === "lousa" && !!this.radialOpened && this.contextMenuPage === "node-text-edit" && this.getContextTextNodes().length > 0;
  },

  canRadialPinchArrow() {
    return APP.activeTab === "lousa" && !!this.radialOpened && this.contextMenuPage === "arrow-edit" && this.getContextArrows().length > 0;
  },

  canRadialPinch() {
    return this.canRadialPinchWidth() || this.canRadialPinchNodeSize() || this.canRadialPinchArrow();
  },

  toggleContextNodeShapeProp(prop) {
    const node = this.nodeById(this.contextNodeId);
    if (!this.isGeometricShapeNode(node)) return;
    this.pushHistory();
    const next = !node[prop];
    node[prop] = next;
    if (prop === "noFill" && next) {
      node.noBorder = false;
    } else if (prop === "noBorder" && next) {
      node.noFill = false;
      node.dashedBorder = false;
    } else if (prop === "dashedBorder" && next) {
      node.noBorder = false;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.renderRadialMenu();
  },

  // O bloco é refeito a partir do dado: mexer só no estilo dele deixaria a tela diferente do guardado (no Desfazer, ficaria o novo)
  repaintContextNode(node) {
    this.staleLive("node", node.id);
    if (this.editingNodeId !== node.id) return this.paintItems([["node", node]], { overlay: false });
    const content = document.querySelector(`[data-node-id="${node.id}"] .board-node-content`); // escrevendo, o campo não é refeito
    if (content && node.fontSize) content.style.fontSize = `${node.fontSize}px`;
  },

  applyNodeFillOpacityUI(node, nextOpacity, captionHint = "role o mouse") {
    node.fillOpacity = nextOpacity;
    node.noFill = false;
    this.scheduleSave();
    this.repaintContextNode(node);
    const pctText = `${Math.round((1 - nextOpacity) * 100)}%`;
    const label = `Transparência do fundo • ${pctText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="shape-fill-opacity"]');
    if (btn) {
      btn.setAttribute("data-active", nextOpacity < 1 ? "true" : "false");
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = pctText;
    }
    const noFillBtn = document.querySelector('#board-context-menu [data-item-id="shape-toggle-no-fill"]');
    if (noFillBtn) noFillBtn.setAttribute("data-active", "false");
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "shape-fill-opacity" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onNodeFillOpacityWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const node = this.nodeById(this.contextNodeId);
    if (!this.isGeometricShapeNode(node)) return;
    const cur = node.noFill ? 0 : (typeof node.fillOpacity === "number" ? node.fillOpacity : 1);
    // Com Shift o passo é de 10%. Alguns navegadores trocam deltaY por deltaX quando Shift está apertado
    const wheelDelta = e.deltaY || e.deltaX;
    if (!wheelDelta) return;
    const delta = (wheelDelta < 0 ? -0.01 : 0.01) * (e.shiftKey ? 10 : 1); // rolar para cima aumenta a transparência
    const next = Math.min(1, Math.max(0, Math.round((cur + delta) * 100) / 100));
    if (next === cur && !node.noFill) return;
    if (this._nodeWheelHistoryId !== node.id) {
      this.pushHistory();
      this._nodeWheelHistoryId = node.id;
    }
    clearTimeout(this._nodeWheelHistoryTimer);
    this._nodeWheelHistoryTimer = setTimeout(() => { this._nodeWheelHistoryId = null; }, 600);
    this.fadeRadialMenuExcept("shape-fill-opacity");
    this.applyNodeFillOpacityUI(node, next, "role o mouse");
  },

  isTextEditableNode(node) {
    if (!node || this.isLocked(node)) return false;
    if (node.type === "image" || node.type === "model3d" || node.type === "frame" || node.type === "custom-shape") return false;
    if (node.type === "cpp" || String(node.type || "").startsWith("cpp-")) return false;
    return true;
  },

  getContextTextNodes() {
    if (Array.isArray(this.contextTextNodeIds) && this.contextTextNodeIds.length) {
      return this.contextTextNodeIds.map(id => this.nodeById(id)).filter(n => this.isTextEditableNode(n));
    }
    const node = this.nodeById(this.contextNodeId);
    return this.isTextEditableNode(node) ? [node] : [];
  },

  // Alarga o(s) elemento(s) até nenhuma linha ser cortada pela largura. As quebras feitas com Enter continuam
  fitNodeToOneLine(nodeIdOrIds) {
    const ids = Array.isArray(nodeIdOrIds) ? nodeIdOrIds : [nodeIdOrIds];
    const MAX = 8000, SLACK = 8;
    const updates = [];
    let hitMax = false;
    for (const nodeId of ids) {
      const node = this.nodeById(nodeId);
      const el = node && document.querySelector(`#board-nodes > [data-node-id="${nodeId}"]`), content = el?.querySelector(":scope > .board-node-content");
      if (!content || !node.text?.trim()) continue;

      // Mede uma cópia do texto já pronto (Markdown, fórmulas, letras de vários tamanhos), sem limite de largura
      const probe = content.cloneNode(true);
      probe.style.cssText += "position:absolute; left:0; top:0; width:max-content; height:auto; visibility:hidden; white-space:nowrap; overflow:visible; contain:none; content-visibility:visible;";
      probe.querySelectorAll("*").forEach(child => { child.style.contentVisibility = "visible"; });
      el.appendChild(probe);
      // Folga maior que a barra de rolagem (6px): se ela surgir por um instante, não corta a linha e some sozinha
      const w = Math.max(64, Math.min(MAX, Math.ceil(probe.offsetWidth + el.offsetWidth - el.clientWidth) + SLACK));
      const needed = Math.ceil(probe.offsetHeight + el.offsetHeight - el.clientHeight) + 1;
      probe.remove();
      // A célula de texto fica da altura do texto; as formas só crescem se faltar espaço
      const h = Math.max(node.type === "text" ? 32 : node.h, needed);
      if (w === node.w && h === node.h) continue;
      if (w === MAX) hitMax = true;
      updates.push({ node, w, h });
    }
    if (!updates.length) return;

    this.pushHistory();
    for (const { node, w, h } of updates) {
      const { align, valign } = this.getNodeTextProps(node), old = { x: node.x, y: node.y, w: node.w, h: node.h };
      node.w = w;
      node.h = h;
      // O texto fica onde estava: o elemento cresce para o lado oposto ao do alinhamento
      let x = old.x + (old.w - w) * (align === "center" ? 0.5 : align === "right" ? 1 : 0), y = old.y + (old.h - h) * (valign === "middle" ? 0.5 : valign === "bottom" ? 1 : 0);
      if (node.angle) {
        const [mx, my] = this.rotatePoint(x + w / 2, y + h / 2, old.x + old.w / 2, old.y + old.h / 2, node.angle);
        x = mx - w / 2;
        y = my - h / 2;
      }
      node.x = Math.round(x);
      node.y = Math.round(y);
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    if (hitMax) showToast("O texto é longo demais para uma linha só; o elemento foi até a largura máxima.", "info");
  },

  // Ajusta largura e altura do(s) elemento(s) às dimensões mínimas exatas para o texto interno, sem quebrar linhas extras nem gerar barra de rolagem
  fitNodeToText(nodeIdOrIds) {
    const ids = Array.isArray(nodeIdOrIds) ? nodeIdOrIds : [nodeIdOrIds];
    const MAX = 8000;
    const updates = [];

    for (const nodeId of ids) {
      const node = this.nodeById(nodeId);
      const el = node && document.querySelector(`#board-nodes > [data-node-id="${nodeId}"]`), content = el?.querySelector(":scope > .board-node-content");
      if (!content || !node.text?.trim()) continue;

      const cs = getComputedStyle(el);
      const contentCs = getComputedStyle(content);
      const isHiddenOverflow = contentCs.overflowY === "hidden";
      const borderW = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
      const borderH = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      const minW = 24;
      const minH = 24;
      const minInnerW = Math.max(8, Math.ceil(minW - borderW));
      const minInnerH = Math.max(8, Math.ceil(minH - borderH));

      const probe = content.cloneNode(true);
      probe.style.cssText += `position:absolute; left:0; top:0; box-sizing:border-box; visibility:hidden; pointer-events:none; overflow:${isHiddenOverflow ? "hidden" : "auto"}; contain:none; content-visibility:visible;`;
      probe.querySelectorAll("*").forEach(child => { child.style.contentVisibility = "visible"; });
      const inner = probe.firstElementChild;
      if (inner) {
        inner.style.marginTop = "0";
        inner.style.marginBottom = "0";
      }
      el.appendChild(probe);

      // 1) Parte da largura atual; se algo interno já estoura na horizontal (fórmula, código, tabela), expande só o necessário
      let hi = Math.max(minInnerW, Math.round(node.w - borderW));
      probe.style.width = `${hi}px`;
      probe.style.height = "auto";
      if (probe.scrollWidth > probe.clientWidth) {
        hi = Math.min(MAX, Math.ceil(probe.scrollWidth));
        probe.style.width = `${hi}px`;
      }
      const baseH = Math.max(minInnerH, Math.ceil(probe.scrollHeight));

      // 2) Busca binária pela menor largura possível que não gera quebra extra de linha nem estouro horizontal
      let lo = minInnerW;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        probe.style.width = `${mid}px`;
        if (probe.scrollWidth <= probe.clientWidth && probe.scrollHeight <= baseH) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      let bestInnerW = hi;
      probe.style.width = `${bestInnerW}px`;

      // 3) Altura mínima exata na largura encontrada:
      //    - Com overflow:hidden (formas como retângulo, elipse, losango), basta não cortar o conteúdo interno.
      //    - Com overflow:auto (texto, formas, etc.), reduz até o limite exato em que não surge barra de rolagem.
      let bestInnerH;
      if (isHiddenOverflow && inner) {
        bestInnerH = Math.max(minInnerH, Math.ceil(inner.offsetTop + Math.max(inner.offsetHeight, inner.scrollHeight)));
        probe.style.height = `${bestInnerH}px`;
      } else {
        bestInnerH = Math.max(minInnerH, Math.ceil(probe.scrollHeight));
        probe.style.height = `${bestInnerH}px`;
        let guard = 0;
        while (probe.scrollHeight > probe.clientHeight && bestInnerH < MAX && guard++ < 64) {
          bestInnerH += 1;
          probe.style.height = `${bestInnerH}px`;
        }
        while (bestInnerH > minInnerH) {
          probe.style.height = `${bestInnerH - 1}px`;
          if (probe.scrollHeight <= probe.clientHeight && probe.scrollWidth <= probe.clientWidth) {
            bestInnerH -= 1;
          } else {
            probe.style.height = `${bestInnerH}px`;
            break;
          }
        }
      }
      if (probe.scrollWidth > probe.clientWidth) {
        bestInnerW = Math.min(MAX, bestInnerW + Math.ceil(probe.scrollWidth - probe.clientWidth));
      }
      probe.remove();

      const w = Math.max(minW, Math.min(MAX, Math.ceil(bestInnerW + borderW)));
      const h = Math.max(minH, Math.min(MAX, Math.ceil(bestInnerH + borderH)));
      if (w === Math.round(node.w) && h === Math.round(node.h)) continue;
      updates.push({ node, w, h });
    }
    if (!updates.length) return;

    this.pushHistory();
    for (const { node, w, h } of updates) {
      const { align, valign } = this.getNodeTextProps(node), old = { x: node.x, y: node.y, w: node.w, h: node.h };
      if (this.isSolidNode?.(node)) {
        const next = this.resizeSolid(
          { dir: "se", orig: old },
          node,
          { x: old.x, y: old.y, w, h }
        );
        node.w = Math.round(next.w);
        node.h = Math.round(next.h);
      } else {
        node.w = w;
        node.h = h;
        let x = old.x + (old.w - w) * (align === "center" ? 0.5 : align === "right" ? 1 : 0);
        let y = old.y + (old.h - h) * (valign === "middle" ? 0.5 : valign === "bottom" ? 1 : 0);
        if (node.angle) {
          const [mx, my] = this.rotatePoint(x + w / 2, y + h / 2, old.x + old.w / 2, old.y + old.h / 2, node.angle);
          x = mx - w / 2;
          y = my - h / 2;
        }
        node.x = Math.round(x);
        node.y = Math.round(y);
      }
      this.touchItem("node", node);
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.positionContextBar?.();
  },

  // Copia largura e altura do primeiro elemento selecionado para todos os demais selecionados
  matchSelectedDimensions() {
    const pick = this.getMatchSizeSelection();
    if (!pick || !pick.targets.length) return;
    const targetW = Math.max(16, Math.round(pick.ref.w));
    const targetH = Math.max(16, Math.round(pick.ref.h));
    const updates = pick.targets.filter(n => Math.round(n.w) !== targetW || Math.round(n.h) !== targetH);
    if (!updates.length) return;

    this.pushHistory();
    for (const node of updates) {
      if (this.isSolidNode?.(node)) {
        const next = this.resizeSolid(
          { dir: "se", orig: { x: node.x, y: node.y, w: node.w, h: node.h } },
          node,
          { x: node.x, y: node.y, w: targetW, h: targetH }
        );
        node.w = Math.round(next.w);
        node.h = Math.round(next.h);
      } else {
        node.w = targetW;
        node.h = targetH;
      }
      this.touchItem("node", node);
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.positionContextBar?.();
  },

  setContextNodeTextProp(prop, value) {
    const nodes = this.getContextTextNodes();
    const changed = nodes.filter(n => n[prop] !== value);
    if (!changed.length) return;
    this.pushHistory();
    changed.forEach(n => { n[prop] = value; });
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.renderRadialMenu();
  },

  applyNodeFontSizeUI(nodeOrNodes, nextSize, captionHint = "role o mouse") {
    const nodes = Array.isArray(nodeOrNodes) ? nodeOrNodes : [nodeOrNodes];
    if (!nodes.length) return;
    nodes.forEach(node => {
      node.fontSize = nextSize;
      this.repaintContextNode(node);
    });
    this.scheduleSave();
    const fsText = `${nextSize}px`;
    const label = `Tamanho do texto • ${fsText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="node-size"]');
    if (btn) {
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = fsText;
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "node-size" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  // Enquanto a roda do mouse ajusta um valor, o menu quase some para dar para ver o bloco atrás
  fadeRadialMenuExcept(itemId) {
    const menuEl = document.getElementById("board-context-menu");
    if (!menuEl) return;
    Array.from(menuEl.children).forEach(ch => {
      if (ch.getAttribute("data-item-id") !== itemId) {
        ch.style.transition = "opacity 0.15s ease";
        ch.style.opacity = "0.1";
      } else {
        ch.style.opacity = "1";
      }
    });
    clearTimeout(this._nodeWheelOpacityTimer);
    this._nodeWheelOpacityTimer = setTimeout(() => {
      const m = document.getElementById("board-context-menu");
      if (!m) return;
      Array.from(m.children).forEach(ch => {
        ch.style.opacity = "";
      });
    }, 650);
  },

  onNodeFontSizeWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const nodes = this.getContextTextNodes(), step = this.fontWheelStep(e);
    if (!nodes.length || !step) return; // gesto que ainda não vale um passo: não iguala os tamanhos
    const primary = this.nodeById(this.contextNodeId) || nodes[0];
    const cur = typeof primary.fontSize === "number" ? primary.fontSize : 13;
    const next = Math.min(72, Math.max(8, cur + step));
    if (nodes.every(n => (typeof n.fontSize === "number" ? n.fontSize : 13) === next)) return;
    const historyKey = nodes.map(n => n.id).join(",");
    if (this._nodeWheelHistoryId !== historyKey) {
      this.pushHistory();
      this._nodeWheelHistoryId = historyKey;
    }
    clearTimeout(this._nodeWheelHistoryTimer);
    this._nodeWheelHistoryTimer = setTimeout(() => { this._nodeWheelHistoryId = null; }, 600);
    this.fadeRadialMenuExcept("node-size");
    this.applyNodeFontSizeUI(nodes, next, "role o mouse");
  },

  getContextArrows() {
    if (Array.isArray(this.contextArrowIds) && this.contextArrowIds.length) {
      return this.contextArrowIds.map(id => this.arrowById(id)).filter(a => a && !this.isLocked(a));
    }
    const arr = this.arrowById(this.contextArrowId);
    return arr && !this.isLocked(arr) ? [arr] : [];
  },

  arrowWidth(arr) { return Number(arr?.width) || 2.5; },

  // A linha e a ponta engrossam juntas: a ponta é desenhada na proporção da linha
  applyArrowWidthUI(arrOrArrows, next, captionHint = "role o mouse") {
    const arrows = Array.isArray(arrOrArrows) ? arrOrArrows : [arrOrArrows];
    if (!arrows.length) return;
    arrows.forEach(arr => { arr.width = next; });
    this.scheduleSave();
    this.renderSvgLayer();
    const wText = `${this.formatDrawWidth(next)}px`, label = `Grossura • ${wText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="arrow-width"]');
    if (btn) {
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = wText;
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "arrow-width" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onArrowWidthWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const arrows = this.getContextArrows(), step = this.fontWheelStep(e);
    if (!arrows.length || !step) return; // gesto que ainda não vale um passo: não iguala as grossuras
    const primary = this.arrowById(this.contextArrowId) || arrows[0];
    const cur = this.arrowWidth(primary), next = Math.min(24, Math.max(0.5, cur + step * 0.5));
    if (arrows.every(a => this.arrowWidth(a) === next)) return;
    const historyKey = arrows.map(a => a.id).join(",");
    if (this._nodeWheelHistoryId !== historyKey) {
      this.pushHistory();
      this._nodeWheelHistoryId = historyKey;
    }
    clearTimeout(this._nodeWheelHistoryTimer);
    this._nodeWheelHistoryTimer = setTimeout(() => { this._nodeWheelHistoryId = null; }, 600);
    this.fadeRadialMenuExcept("arrow-width");
    this.applyArrowWidthUI(arrows, next);
  },

  applyDrawWidthUI(next, captionHint = "role o mouse") {
    this.drawWidth = next;
    this.activeTool = "draw";
    this.updateViewportCursor();
    const wText = `${this.formatDrawWidth(next)}px`;
    const label = `${this.drawPenLabel()} • ${wText} (${captionHint})`;
    const btn = document.querySelector('#board-context-menu [data-item-id="tool:draw"]');
    if (btn) {
      btn.setAttribute("data-active", "true");
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = wText;
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && (this.contextMenuHoverId === "tool:draw" || captionHint === "gesto de pinça")) {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  },

  onDynamicWidthWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const next = Math.min(24, Math.max(0.25, Math.round((this.drawWidth + penWidthStep(e) * 0.25) * 4) / 4));
    if (next === this.drawWidth) return;
    this.applyDrawWidthUI(next, "role o mouse");
  },

  renderRadialMenu() {
    const menu = document.getElementById("board-context-menu");
    if (!menu || menu.classList.contains("hidden")) return;

    const items = this.getRadialMenuItems();
    const radius = 78;
    const hoverShift = 8;
    const ctxNode = this.contextMenuPage === "node-text-edit" && this.getContextTextNodes().length <= 1 ? this.nodeById(this.contextNodeId) : null;
    const isTextShapeHub = this.contextMenuPage === "node-text-edit" && this.isGeometricShapeNode(ctxNode);
    const isSub = (this.contextMenuPage === "node-shape-edit" && this._nodeShapeFromTextEdit)
      || (this.contextMenuPage !== "main" && this.contextMenuPage !== "node-image" && this.contextMenuPage !== "text-style" && this.contextMenuPage !== "arrow-edit" && this.contextMenuPage !== "frame-edit" && this.contextMenuPage !== "node-text-edit" && this.contextMenuPage !== "node-shape-edit");
    const hubIcon = isTextShapeHub
      ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 2.5"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.35"/></svg>`
      : isSub
        ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;

    const itemsHtml = items.map(it => {
      const rx = +(Math.cos(it.angle) * radius).toFixed(2);
      const ry = +(Math.sin(it.angle) * radius).toFixed(2);
      const rxh = +(Math.cos(it.angle) * (radius + hoverShift)).toFixed(2);
      const ryh = +(Math.sin(it.angle) * (radius + hoverShift)).toFixed(2);
      const inner = it.swatch
        ? `<span class="w-5 h-5 rounded-full border border-slate-900/20 shadow-sm" style="background:${it.swatch}"></span>`
        : it.customIconHtml
          ? `<span class="w-6 h-6 flex items-center justify-center pointer-events-none">${it.customIconHtml}</span>`
          : it.badge
            ? `<span class="text-[9.5px] font-bold tracking-tight leading-none">${escapeHtml(it.badge)}</span>`
            : `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">${it.icon}</svg>${it.sizeBadge ? `<span data-draw-width-badge class="absolute -bottom-1 -right-1.5 px-1 py-[1px] rounded-full text-[8.5px] font-bold leading-none bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border border-white/80 dark:border-slate-900 shadow-sm pointer-events-none">${escapeHtml(it.sizeBadge)}</span>` : ""}`;

      return `
        <button type="button" data-item-id="${it.id}" data-swatch="${it.swatch ? 'true' : 'false'}"
          data-active="${it.active ? 'true' : 'false'}"
          data-hovered="${this.contextMenuHoverId === it.id ? 'true' : 'false'}"
          ${it.disabled ? "disabled" : ""}
          ${it.dragShape ? `onpointerdown="BoardEditor.startPaletteDrag(event, '${it.dragShape}')"` : ""}
          ${it.savedSubflowId ? `oncontextmenu="BoardEditor.openSavedSubflowMenuCtx(event, '${it.savedSubflowId}')"` : ""}
          ${it.customShapeId ? `oncontextmenu="BoardEditor.openCustomShapeMenuCtx(event, '${it.customShapeId}')"` : ""}
          ${it.id === "tool:draw" ? `onwheel="BoardEditor.onDynamicWidthWheel(event)"` : ""}
          ${it.id === "cad:polygon" ? `onwheel="BoardEditor.onCadPolygonSidesWheel(event)"` : ""}
          ${it.id === "tstyle:size" ? `onwheel="BoardEditor.onTextSizeWheel(event)"` : ""}
          ${it.id === "node-size" ? `onwheel="BoardEditor.onNodeFontSizeWheel(event)"` : ""}
          ${it.id === "arrow-width" ? `onwheel="BoardEditor.onArrowWidthWheel(event)"` : ""}
          ${it.id === "shape-fill-opacity" ? `onwheel="BoardEditor.onNodeFillOpacityWheel(event)"` : ""}
          onmouseenter="BoardEditor.updateRadialHoverUI('${it.id}')"
          onclick="event.stopPropagation(); ${it.dragShape ? "if (!event.detail) " : ""}BoardEditor.handleRadialItemClick('${it.id}')"
          title="${escapeHtml(this.slotLabel(it))}" aria-label="${escapeHtml(this.slotLabel(it))}"
          style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px; ${it.dragShape ? "touch-action:none; cursor:grab;" : ""}"
          class="pdf-radial-item${this._radialFlip === it.id ? " is-flipping" : ""}">
          ${inner}
        </button>
      `;
    }).join("");

    const nextSecId = this.getRadialNextSectionId(this.contextMenuPage);
    const nextSecValid = !!(nextSecId && this.getRadialMenuItems(nextSecId).length > 0);
    const cfg = this.loadRadialMenuConfig();
    const hubNextPage = nextSecValid
      ? {
          id: `page:${nextSecId}`,
          title: cfg.sections?.[nextSecId]?.label || (nextSecId === "code-extra" ? "Mais blocos" : nextSecId === "cad-edit" ? "Modificar o desenho" : "Mais opções")
        }
      : null;
    const hasExtraHub = !!hubNextPage;
    menu.innerHTML = `
      <div class="pdf-radial-ring" onclick="if(BoardEditor.contextMenuHoverId && BoardEditor.contextMenuHoverId !== 'hub') BoardEditor.handleRadialItemClick(BoardEditor.contextMenuHoverId);"></div>
      ${itemsHtml}
      ${this.slotDotsHtml(items)}
      <div class="pdf-radial-hub" style="${hasExtraHub ? "gap:6px;" : ""}">
        <button type="button" class="pdf-radial-hub-btn" data-hovered="${this.contextMenuHoverId === 'hub' ? 'true' : 'false'}"
          style="${hasExtraHub ? "width:34px; height:34px;" : ""}"
          onmouseenter="BoardEditor.updateRadialHoverUI('hub')"
          onclick="event.stopPropagation(); BoardEditor.handleRadialItemClick('hub')"
          title="${isSub ? 'Voltar' : 'Fechar menu'}" aria-label="${isSub ? 'Voltar' : 'Fechar menu'}">
          ${hubIcon}
        </button>
        ${hubNextPage ? `
          <button type="button" class="pdf-radial-hub-btn" data-hub-action="${hubNextPage.id}" data-hovered="${this.contextMenuHoverId === hubNextPage.id ? 'true' : 'false'}"
            style="width:34px; height:34px;"
            onmouseenter="BoardEditor.updateRadialHoverUI('${hubNextPage.id}')"
            onclick="event.stopPropagation(); BoardEditor.handleRadialItemClick('${hubNextPage.id}')"
            title="${hubNextPage.title}" aria-label="${hubNextPage.title}">
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
          </button>
        ` : ""}
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>
    `;
  }
});

// Com o mouse sobre um espaço do menu aberto, Shift, Ctrl e Alt trocam a opção dele
window.addEventListener("keydown", (e) => {
  const key = { Shift: "shift", Control: "ctrl", Alt: "alt" }[e.key];
  if (!key || APP.activeTab !== "lousa" || !BoardEditor.radialOpened) return;
  if (!e.repeat && !BoardEditor.toggleRadialLayer(key)) return;
  e.preventDefault(); // o Alt sozinho levaria o foco para o menu do navegador
}, true);
window.addEventListener("keyup", (e) => {
  if (e.key === "Alt" && APP.activeTab === "lousa" && BoardEditor.radialOpened) e.preventDefault();
}, true);

// Sem teclado: arrastar o espaço para fora do círculo passa para a opção seguinte e já a escolhe; segurar o dedo nele só a mostra
document.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") return;
  BoardEditor.endSlotSwipe(); // um segundo dedo é a pinça
  const item = e.isPrimary && BoardEditor.radialItemAt(e);
  if (!item?.slot) return;
  // Uma forma arrastada vai para a Lousa: nela, só segurar troca
  if (!item.dragShape) BoardEditor._slotSwipe = { pointerId: e.pointerId, slot: item.slot, angle: item.angle, steps: 0, x: e.clientX, y: e.clientY };
  BoardEditor._radialSlotTimer = setTimeout(() => BoardEditor.nextRadialLayer(item.id), 500);
}, true);
document.addEventListener("pointermove", (e) => BoardEditor.moveSlotSwipe(e), true);
for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => BoardEditor.endSlotSwipe(type === "pointercancel"), true);

// Atalhos do menu circular na Lousa: o mesmo que escolher o ícone, com o elemento caindo onde o mouse está
(window.RadialShortcutRunners ||= {}).board = {
  active: () => APP.activeTab === "lousa" && !!BoardEditor.board && !!document.getElementById("board-viewport")?.offsetParent,
  describe(id) {
    const label = BoardEditor.getRadialItemCatalogMap().get(id)?.label;
    return label && (id.startsWith("page:") ? `Abrir o submenu "${label}"` : label);
  },
  run(id, x, y) {
    const editor = BoardEditor;
    const at = window.RadialShortcuts.within(document.getElementById("board-viewport"), x, y);
    const item = editor.getRadialItemCatalogMap().get(id);
    if (!item) return;
    editor.closeRadialMenu();
    if (item.dragShape) {
      editor.placePaletteItem(item.dragShape, editor.screenToWorld(at.x, at.y));
    } else if (id === "shape-action:image") {
      editor.triggerImageUpload(editor.screenToWorld(at.x, at.y));
    } else if (id.startsWith("page:")) {
      editor.openRadialMenuAt(at.x, at.y);
      if (id === "page:arrow") editor._arrowClickAt = performance.now(); // o atalho abre os tipos direto
      editor.handleRadialItemClick(id);
    } else {
      editor.handleRadialItemClick(id);
      if (!editor.radialOpened) editor.contextMenuPage = "main";
      editor.updateToolbarUI();
    }
  },
};
