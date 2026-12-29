// Menus circulares personalizáveis, com o mesmo editor da Lousa (window.RadialMenuEditor).
// Cada menu é uma seção; sem nada salvo, os menus aparecem como de fábrica.
(() => {
  const KEY = "paperdash-model3d-radial-menu";
  // Itens criados depois do editor: num menu já salvo eles entram no fim, até a próxima vez que for salvo
  const LATER = ["joint", "component", "electronics", "polygon", "ellipse", "slot", "spline", "conic", "point", "text", "fillet", "trim", "offset", "mirror", "color", "pattern", "coil", "thicken", "fill", "faceops", "construct", "component3d", "stitch", "surfaceops", "form", "formedit", "formfree"];
  const PAGES = [
    { id: "main", label: "Menu principal" },
    { id: "sketch", label: "Dentro do esboço" },
    { id: "sketch2", label: "Mais ferramentas do esboço" },
    { id: "sketch3", label: "Medidas do esboço" },
    { id: "part", label: "Peça selecionada" },
    { id: "multi", label: "Várias peças selecionadas" },
    { id: "element", label: "Face, aresta e vértice" },
  ];

  // O menu do esboço é dividido em dois: estas ficam no primeiro; o resto, no da seta
  const SKETCH_MAIN = ["select", "line", "arc", "rect", "circle", "polygon", "ellipse", "slot", "fillet"];
  const SKETCH_MEASURE = ["ruler"];
  const onPage = (page, id) => (page === "sketch" ? SKETCH_MAIN.includes(id)
    : page === "sketch2" ? !SKETCH_MAIN.includes(id) && !SKETCH_MEASURE.includes(id)
    : page === "sketch3" ? SKETCH_MEASURE.includes(id) : true);
  const nextOf = (page, section) => (section && "nextSectionId" in section ? section.nextSectionId || null : page === "sketch" ? "sketch2" : page === "sketch2" ? "sketch3" : null);

  // Um menu do esboço salvo antes da divisão é repartido do mesmo jeito, mantendo a ordem escolhida
  const split = (cfg) => {
    const section = cfg.sections.sketch;
    if (!Array.isArray(section?.items) || cfg.known?.includes("page:sketch2") || section.nextSectionId || cfg.sections.sketch2) return cfg;
    const shown = section.items.slice(0, Number(section.maxItems) || section.items.length);
    const first = shown.filter((id) => SKETCH_MAIN.includes(id)), rest = shown.filter((id) => !SKETCH_MAIN.includes(id));
    cfg.sections.sketch = { ...section, items: first, maxItems: first.length, nextSectionId: "sketch2" };
    if (rest.length) cfg.sections.sketch2 = { items: rest, maxItems: rest.length };
    return cfg;
  };

  // Miolo do botão: imagem dataURL (prévia 3D), "#texto", marcação SVG (formas) ou o traçado de um ícone
  const inner = (path) => (path.startsWith("data:image/")
    ? `<img class="w-9 h-9 object-contain pointer-events-none select-none" src="${path}" alt="" draggable="false" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">`
    : path.startsWith("#")
    ? `<span class="text-[11px] font-bold leading-none pointer-events-none">${path.slice(1)}</span>`
    : path.startsWith("<")
    ? `<svg class="pointer-events-none" width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`
    : `<svg class="w-5 h-5 pointer-events-none" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`);

  // Atalhos fixos do módulo: ao criar ou mudar um no código, atualize aqui (é o que o botão "?" mostra)
  const FIXED = [
    ["Na cena", [
      ["Ctrl+Z", "Desfazer"],
      ["Ctrl+Y · Ctrl+Shift+Z", "Refazer"],
      ["Ctrl+S", "Salvar uma versão do modelo"],
      ["Ctrl+C · Ctrl+V", "Copiar e colar peças"],
      ["Ctrl+D", "Duplicar o que está selecionado"],
      ["Delete · Backspace", "Apagar o que está selecionado"],
      ["Shift+clique · Ctrl+clique", "Selecionar mais de uma peça"],
      ["Esc", "Fechar o menu, sair da ferramenta ou soltar a seleção"],
    ]],
    ["Na forma livre", [
      ["W · E · R", "Mover, girar ou escalar o que está escolhido"],
      ["Shift+clique · Ctrl+clique", "Escolher mais pontos, arestas e faces"],
      ["Duplo clique numa aresta", "Escolher o laço inteiro"],
      ["Ctrl+A", "Escolher todos os pontos"],
      ["C", "Vincar ou desvincar as arestas"],
      ["Enter · Esc", "Concluir a edição"],
    ]],
    ["No esboço", [
      ["Enter", "Salvar o esboço e sair"],
      ["P", "Projetar as arestas selecionadas no plano"],
      ["I", "Trazer o corte das peças pelo plano do esboço"],
      ["Shift · Ctrl no Retângulo", "Pelo centro · por 3 pontos"],
      ["Shift · Ctrl no Polígono", "Circunscrito · por um lado"],
      ["+ · − · roda do mouse", "Lados do polígono"],
      ["Shift · Ctrl · Alt nas cotas da elipse", "Diâmetro · ângulo com os eixos · com uma reta"],
      ["Segurar a cota + botão direito", "Apagar a cota"],
      ["Shift · Ctrl · Alt na Cota de uma reta", "Ângulo com os eixos · com as retas ligadas · com a reta que você clicar"],
      ["Shift · Ctrl no Rasgo", "Pelo centro · pelo comprimento total"],
      ["Roda na Cônica", "Muda o rho (0,5 é parábola)"],
      ["Shift na Spline", "Por pontos de controle · Enter ou botão direito termina"],
      ["Shift · Ctrl no Arco", "Pelo centro · tangente"],
      ["Shift · Ctrl · Alt no Círculo", "Por 2 pontos · por 3 pontos · tangente"],
      ["Shift+clique", "Juntar mais de um traço na seleção"],
      ["Ctrl+Z", "Desfazer no esboço"],
      ["Ctrl+C · Ctrl+V", "Copiar e colar traços"],
      ["Delete · Backspace", "Apagar os traços selecionados"],
      ["Esc", "Soltar a seleção ou o traço em andamento; depois, cancelar o esboço"],
    ]],
    ["Operações (extrudar, revolucionar, filete…)", [
      ["Enter", "Aplicar"],
      ["Esc", "Cancelar"],
      ["Roda do mouse", "Ajustar o valor da operação em andamento"],
      ["Alt+roda", "Ajuste fino do valor"],
      ["Shift+roda", "Zoom enquanto escolhe um valor"],
    ]],
    ["Menu circular", [
      ["Shift ou Ctrl sobre um ícone", "Trocar para a variante da ferramenta (quando houver)"],
    ]],
    ["Janela de arquivos", [
      ["Enter", "Abrir o item selecionado"],
      ["F2", "Renomear"],
      ["Delete", "Excluir"],
      ["Esc", "Fechar a janela"],
    ]],
  ];

  // Um segundo menu salvo antes de existir o terceiro ganha a seta até ele
  const extend = (cfg) => {
    const section = cfg.sections.sketch2;
    if (section && !section.nextSectionId && !cfg.sections.sketch3 && !cfg.known?.includes("page:sketch3")) {
      const { nextSectionId, ...rest } = section;
      cfg.sections.sketch2 = rest;
    }
    return cfg;
  };

  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved?.sections) return extend(split(saved));
    } catch (_) { }
    return { sections: {} };
  };

  // O editor precisa ver o mesmo que o menu mostra: os itens novos, que o menu põe no fim de um
  // menu já salvo, entram também na lista do editor (e ficam gravados quando salvar)
  const loadForEditor = (pages) => {
    const cfg = load();
    for (const [page, section] of Object.entries(cfg.sections)) {
      if (!Array.isArray(section?.items)) continue;
      const added = (pages[page] || []).map((i) => i[0]).filter((id) => LATER.includes(id) && !cfg.known?.includes(id) && !section.items.includes(id));
      if (!added.length) continue;
      section.items = [...section.items.slice(0, Number(section.maxItems) || section.items.length), ...added];
      section.maxItems = Math.max(Number(section.maxItems) || 0, section.items.length);
    }
    return cfg;
  };

  (window.RadialShortcutRunners ||= {}).m3d = {
    active: () => {
      const studio = window.Model3DStudio;
      return APP.activeTab === "model3d" && !!studio.model && !!studio.view?.el?.isConnected && !studio.root?.querySelector(".m3d-draft");
    },
    run: (id, x, y) => window.Model3DStudio.runRadialShortcut(id, x, y),
  };

  Object.assign(window.Model3DStudio, {
    radialInner: inner,

    // Tudo o que cada menu pode ter: [id, nome, ícone]
    radialPages() {
      const icon = this.RADIAL_ICONS, kinds = this.REFINE_KINDS;
      const pick = (id, label) => [id, label, icon[id]];
      const sketch = ["sketch", "Desenhar esboço", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"];
      const onFace = ["sketch", "Esboçar nesta face", sketch[2]];
      const remove = pick("remove", "Excluir");
      const hole = pick("hole", "Furo ou sólido");
      const common = [pick("translate", "Mover")];
      const color = ["color", "Cor", "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"];
      const electronics = ["electronics", "Eletrônica (SPICE 3D)", this.ELECTRONICS_ICON || "M7 7h10v10H7zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4"];
      return {
        main: [...this.shapeItems(), sketch, ["form", "Forma livre", this.SOLID_ICONS.form], ["construct", "Construção (plano, eixo, ponto)", this.SOLID_ICONS.construct], electronics, pick("import", "Importar (STL, OBJ, 3MF, STEP)"), ["component", "Inserir outro modelo", "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM7.5 14v6M4.5 17h6"]],
        sketch: this.SKETCH_TOOLS.filter(([id]) => onPage("sketch", id)),
        sketch2: [...this.SKETCH_TOOLS.filter(([id]) => onPage("sketch2", id)), ["cancel", "Cancelar o esboço", "M6 6l12 12M18 6L6 18"]],
        sketch3: this.SKETCH_TOOLS.filter(([id]) => onPage("sketch3", id)),
        part: [...common, pick("rotate", "Girar"), pick("scale", "Escalar"), hole, pick("mirror", "Espelhar"), ["joint", "Junta", "M8 8a4 4 0 1 0 .01 0M16 16a4 4 0 1 0 .01 0M11 13l2-2"], pick("repeat", "Repetir"), pick("stick", "Encostar numa face"),
          ["refine", "Modificar (filete, casca, dividir…)", "M4 20V12a8 8 0 0 1 8-8h8M15 14v6M12 17h6"], onFace,
          color, ["editsketch", "Editar esboço", "M4 20h16M6 15l9-9 3 3-9 9H6z"], ["tune", "Editar acabamento", "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6"], pick("ungroup", "Desagrupar"), ["formedit", "Editar forma livre", this.SOLID_ICONS.formedit], ["formfree", "Voltar a forma livre", this.SOLID_ICONS.formfree], remove],
        multi: [...common, ["stitch", "Costurar superfícies", this.SOLID_ICONS.stitch], pick("group", "Agrupar"), ["component3d", "Criar componente (corpos separados)", "M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10M8 5l8 4"], pick("subtract", "Subtrair (do 1º selecionado)"), pick("intersect", "Interseção"), pick("align", "Alinhar"), ["fill", "Preencher contorno", this.SOLID_ICONS.fill], hole, pick("mirror", "Espelhar"), color, remove],
        element: [["measure", "Medir", "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3"], ...Object.entries(kinds).map(([id, k]) => [id, k.label, k.icon]), onFace, ["thicken", "Engrossar", this.SOLID_ICONS.thicken], ["faceops", "Editar face", this.SOLID_ICONS.faceops], ["surfaceops", "Superfície", this.SOLID_ICONS.surfaces], ["construct", "Construção (plano, eixo, ponto)", this.SOLID_ICONS.construct]],
      };
    },

    // Ações que valem em qualquer menu (as demais só aparecem onde fazem sentido)
    radialCommands() {
      const inSketch = () => !!this.sketch, free = () => !this.sketch && !this.tool, has = () => free() && this.selection.length > 0;
      const commands = [
        ["undo", "Desfazer", "M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6", () => true, () => (this.sketch ? this.undoSketch() : this.undo())],
        ["redo", "Refazer", "M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6", free, () => this.redo()],
        ["duplicate", "Duplicar", "M9 9h11v11H9zM5 15H4V4h11v1", has, () => this.duplicateSelected()],
        ["delete", "Apagar o selecionado", this.RADIAL_ICONS.remove, () => (this.sketch ? this.selectedSketch().length > 0 : has()), () => (this.sketch ? this.eraseSketchPick() : this.removeSelected())],
        ["save", "Salvar esboço", "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6", inSketch, () => this.saveSketch()],
        ["toboard", "Enviar para a Lousa", "M3 4h18v13H3zM12 17v4M8 21h8", () => free() && !isNavTabHidden("lousa"), () => this.sendToBoard()],
      ];
      // As formas, o esboço novo e as ferramentas do esboço também podem ir para outros menus
      for (const [id, label, path] of this.radialPages().main.filter((i) => !["component", "construct", "form"].includes(i[0]))) {
        commands.push([id, label, path, free, () => (id === "sketch" ? this.startSketch() : id === "import" ? this.importSTL() : id === "electronics" ? this.openElectronicsMenu() : this.addShape(id))]);
      }
      // Fora do esboço, uma ferramenta de desenho já abre um esboço novo com ela
      for (const [id, label, path] of this.SKETCH_TOOLS) {
        commands.push([id, label, path, () => inSketch() || (id !== "select" && free()), () => {
          if (this.sketch) this.setSketchTool(id);
          else this.startSketch(null, () => this.setSketchTool(id));
        }]);
      }
      return commands;
    },

    // Aplica a personalização a um menu: ordem, o que sai, o que entra e os submenus
    radialLayout(page, context, choose) {
      const cfg = load();
      const section = cfg.sections[page];
      const plain = context.map((item) => ({ item, run: () => choose(item[0]) }));
      if (!Array.isArray(section?.items)) return { list: plain.filter((e) => onPage(page, e.item[0])), next: nextOf(page, section) };
      const here = new Map(plain.map((e) => [e.item[0], e]));
      const commands = new Map(this.radialCommands().map((c) => [c[0], c]));
      const list = [];
      for (const id of section.items) {
        if (here.has(id)) list.push(here.get(id));
        else if (id.startsWith("page:")) {
          const target = id.slice(5);
          list.push({ item: [id, this.radialPageLabel(target, cfg), "M4 6h16M4 12h16M4 18h16"], page: target });
        } else {
          const command = commands.get(id);
          if (command?.[3]()) list.push({ item: command.slice(0, 3), run: command[4] });
        }
      }
      // Itens que só existem naquele momento (fora do catálogo) não se perdem
      const known = new Set(Object.values(this.radialPages()).flat().map((i) => i[0]));
      list.push(...plain.filter((e) => !known.has(e.item[0]) && !section.items.includes(e.item[0])));
      const added = plain.filter((e) => onPage(page, e.item[0]) && LATER.includes(e.item[0]) && !cfg.known?.includes(e.item[0]) && !section.items.includes(e.item[0]));
      list.push(...added);
      const max = (Number(section.maxItems) || list.length) + added.length;
      return { list: list.slice(0, max), next: nextOf(page, section) };
    },

    radialPageLabel(id, cfg = load()) {
      return PAGES.find((p) => p.id === id)?.label || cfg.sections[id]?.label || "Submenu";
    },

    // As peças para os comandos de voz (o contrato está em js/modulos/_modelo/LEIA-ME.md)
    elementos: {
      ui: ".m3d-props, .m3d-colors",
      list: () => (window.Model3DStudio.model?.features || []).map((f) => ({ id: f.id, label: f.name || "Peça" })),
      at: (node, x, y) => {
        const { view } = window.Model3DStudio;
        return node?.tagName === "CANVAS" && view?.el.contains(node) && !window.Model3DStudio.sketch ? view.itemAt(x, y) : null;
      },
      // As setas de mover e girar são da peça escolhida, e ficam para fora dela
      tool: () => !!window.Model3DStudio.view?.onGizmo(),
      box(id) {
        const { view } = window.Model3DStudio, b = view?.bounds(id);
        if (!b) return null;
        const points = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => view.worldScreen([n & 1 ? b.max[0] : b.min[0], n & 2 ? b.max[1] : b.min[1], n & 4 ? b.max[2] : b.min[2]]));
        const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), left = Math.min(...xs), top = Math.min(...ys);
        return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
      },
      selected: () => { const list = window.Model3DStudio.selectedList(); return list.length === 1 ? list[0].id : null; },
      select: (id) => {
        if (!window.Model3DStudio.model?.features.some((f) => f.id === id)) return false;
        window.Model3DStudio.select(id);
        return true;
      }
    },

    // Nada neste ponto: o botão direito abriria o menu de criar formas
    isEmptyAt(x, y) {
      return !!this.view && !this.sketch && !this.tool && !this.selectedId && !this.view.itemAt(x, y);
    },

    // O botão do menu superior (openModuleRadial, em js/base/cabecalho.js)
    radialArea() {
      return APP.activeTab === "model3d" && this.model && this.view?.el || null;
    },

    // empty: o menu do vazio, mesmo com uma peça escolhida ou naquele ponto (comandos de voz)
    openMainRadial(x, y, empty = false) {
      if (this.sketch) this.openSketchMenu(x, y);
      else if (!empty && this.selectedList().length) this.openPartMenu(x, y);
      else this.openShapeMenu(x, y);
    },

    // Atalho do menu circular: faz o que o ícone faria no menu que abriria agora
    runRadialShortcut(id, x, y) {
      const at = window.RadialShortcuts.within(this.view.el, x, y);
      const open = () => this.openMainRadial(at.x, at.y);
      const unavailable = () => showToast("Esse item do menu circular não se aplica agora.", "info");
      if (id.startsWith("page:")) {
        open();
        const button = document.querySelector(`#m3d-context-menu [data-item-id="${CSS.escape(id)}"]`);
        if (button) button.click();
        else { this.closeRadial(); unavailable(); }
        return;
      }
      // Primeiro o menu do momento; depois o da face ou aresta sob o mouse
      for (const probe of [open, () => !this.sketch && !this.tool && this.openElementMenu?.(at.x, at.y)]) {
        this.radialProbe = [];
        let menus;
        try { probe(); } finally { menus = this.radialProbe; this.radialProbe = null; }
        const menu = menus.find((m) => !m.disabled && m.items.some((i) => i[0] === id));
        if (menu) {
          this.closeRadial();
          return menu.onChoose(id);
        }
        this.closeRadial(true);
      }
      const command = this.radialCommands().find((c) => c[0] === id);
      if (command?.[3]()) command[4]();
      else unavailable();
    },

    // Conteúdo do botão "?": os atalhos criados no menu circular e os fixos do módulo
    shortcutsHelp() {
      const names = new Map();
      for (const item of [...Object.values(this.radialPages()).flat(), ...this.radialCommands()]) {
        if (!names.has(item[0])) names.set(item[0], item[1]);
      }
      const mine = Object.entries(load().shortcuts || {}).map(([id, keys]) =>
        [keys, id.startsWith("page:") ? `Abrir o submenu "${this.radialPageLabel(id.slice(5))}"` : names.get(id) || id]);
      const list = (rows) => `<dl>${rows.map(([keys, text]) => `<dt><kbd>${escapeHtml(keys)}</kbd></dt><dd>${escapeHtml(text)}</dd>`).join("")}</dl>`;
      return `<h4>Seus atalhos do menu circular</h4>
        ${mine.length ? list(mine) : "<p>Nenhum ainda. Em Configurações → Editar o menu circular, clique com o botão direito num ícone e escolha Inserir atalho.</p>"}
        ${FIXED.map(([title, rows]) => `<h4>${title}</h4>${list(rows)}`).join("")}`;
    },

    openRadialEditor(from = {}) {
      if (!window.RadialMenuEditor) return showToast("Editor do menu circular indisponível.", "error");
      this.closeRadial(true);
      const pages = this.radialPages();
      const entry = ([id, label, path]) => ({ id, label, rawInnerHtml: inner(path) });
      const catalog = new Map();
      for (const item of [...Object.values(pages).flat(), ...this.radialCommands().map((c) => c.slice(0, 3))]) {
        if (!catalog.has(item[0])) catalog.set(item[0], entry(item));
      }
      const general = ["undo", "redo", "duplicate", "delete", "save", "toboard"];
      const groups = [...PAGES.map((p) => ({ id: `page:${p.id}`, label: p.label })), { id: "page:general", label: "Geral" }];
      const icons = { main: pages.main[0][2], sketch: pages.main.find((i) => i[0] === "sketch")[2], sketch2: pages.sketch2[0][2], sketch3: pages.sketch3[0][2], part: this.RADIAL_ICONS.translate, multi: this.RADIAL_ICONS.group, element: pages.element[0][2], general: "M12 3v18M3 12h18" };
      for (const g of groups) catalog.set(g.id, { id: g.id, label: g.label, rawInnerHtml: inner(icons[g.id.slice(5)]) });
      window.RadialMenuEditor.open({
        ...from, // { origin, onClosed }: de onde a janela surge e o que fazer quando ela volta
        editablePages: PAGES,
        sectionPicker: true,
        loadConfig: () => loadForEditor(pages),
        saveConfig: (cfg) => {
          cfg.known = [...catalog.keys()];
          try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (_) { showToast("Não foi possível salvar o menu.", "error"); }
        },
        getDefaultPageItems: (id) => (pages[id] || []).map(entry),
        getCatalogMap: () => catalog,
        getSidebarTopItems: () => groups.map((g) => catalog.get(g.id)),
        getSidebarChildren: (parent) => {
          const id = String(parent || "").slice(5);
          return id === "general" ? general.map((c) => catalog.get(c)) : (pages[id] || []).map(entry);
        },
        getNextSectionId: (id, draft) => nextOf(id, draft?.sections?.[id]),
        allowAddSubmenu: true,
        ariaLabel: "Editor do Menu Circular da Modelagem 3D",
      });
    },
  });
})();
