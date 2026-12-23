// Menus circulares personalizáveis, com o mesmo editor da Lousa (window.RadialMenuEditor).
// Cada menu é uma seção; sem nada salvo, os menus aparecem como de fábrica.
(() => {
  const KEY = "paperdash-m3d-radial-menu";
  // Itens criados depois do editor: num menu já salvo eles entram no fim, até a próxima vez que for salvo
  const LATER = ["joint", "component"];
  const PAGES = [
    { id: "main", label: "Menu principal (área vazia)" },
    { id: "sketch", label: "Dentro do esboço" },
    { id: "part", label: "Peça selecionada" },
    { id: "multi", label: "Várias peças selecionadas" },
    { id: "element", label: "Face, aresta e vértice" },
  ];

  // Miolo do botão: "#texto", marcação SVG (formas) ou o traçado de um ícone
  const inner = (path) => (path.startsWith("#")
    ? `<span class="text-[11px] font-bold leading-none pointer-events-none">${path.slice(1)}</span>`
    : path.startsWith("<")
    ? `<svg class="pointer-events-none" width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`
    : `<svg class="w-5 h-5 pointer-events-none" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`);

  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved?.sections) return saved;
    } catch (_) { }
    return { sections: {} };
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
      return {
        main: [...this.shapeItems(), sketch, pick("import", "Importar STL ou STEP"), ["component", "Inserir outro modelo", "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM7.5 14v6M4.5 17h6"]],
        sketch: [...this.SKETCH_TOOLS, ...this.solidItems(true), ["cancel", "Cancelar o esboço", "M6 6l12 12M18 6L6 18"]],
        part: [...common, pick("rotate", "Girar"), pick("scale", "Escalar"), hole, pick("mirror", "Espelhar"), ["joint", "Junta", "M8 8a4 4 0 1 0 .01 0M16 16a4 4 0 1 0 .01 0M11 13l2-2"], pick("repeat", "Repetir"), pick("stick", "Encostar numa face"),
          ["refine", "Filete, chanfro, casca e rosca", "M4 20V12a8 8 0 0 1 8-8h8M15 14v6M12 17h6"], onFace,
          ["editsketch", "Editar esboço", "M4 20h16M6 15l9-9 3 3-9 9H6z"], ["tune", "Editar acabamento", "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6"], pick("ungroup", "Desagrupar"), remove],
        multi: [...common, pick("group", "Agrupar"), pick("subtract", "Subtrair (do 1º selecionado)"), pick("intersect", "Interseção"), pick("align", "Alinhar"), hole, pick("mirror", "Espelhar"), remove],
        element: [["measure", "Medir", "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3"], ...Object.entries(kinds).map(([id, k]) => [id, k.label, k.icon]), onFace],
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
        ["toboard", "Enviar para a Lousa", "M3 4h18v13H3zM12 17v4M8 21h8", free, () => this.sendToBoard()],
      ];
      // As formas, o esboço novo e as ferramentas do esboço também podem ir para outros menus
      for (const [id, label, path] of this.radialPages().main.filter((i) => i[0] !== "component")) {
        commands.push([id, label, path, free, () => (id === "sketch" ? this.startSketch() : id === "import" ? this.importSTL() : this.addShape(id))]);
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
      if (!Array.isArray(section?.items)) return { list: plain, next: null };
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
      const added = plain.filter((e) => LATER.includes(e.item[0]) && !cfg.known?.includes(e.item[0]) && !section.items.includes(e.item[0]));
      list.push(...added);
      const max = (Number(section.maxItems) || list.length) + added.length;
      return { list: list.slice(0, max), next: section.nextSectionId || null };
    },

    radialPageLabel(id, cfg = load()) {
      return PAGES.find((p) => p.id === id)?.label || cfg.sections[id]?.label || "Submenu";
    },

    openRadialEditor() {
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
      const icons = { main: pages.main[0][2], sketch: pages.main.find((i) => i[0] === "sketch")[2], part: this.RADIAL_ICONS.translate, multi: this.RADIAL_ICONS.group, element: pages.element[0][2], general: "M12 3v18M3 12h18" };
      for (const g of groups) catalog.set(g.id, { id: g.id, label: g.label, rawInnerHtml: inner(icons[g.id.slice(5)]) });
      window.RadialMenuEditor.open({
        editablePages: PAGES,
        sectionPicker: true,
        loadConfig: load,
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
        getNextSectionId: (id, draft) => draft?.sections?.[id]?.nextSectionId || null,
        allowAddSubmenu: true,
        ariaLabel: "Editor do Menu Circular da Modelagem 3D",
      });
    },
  });
})();
