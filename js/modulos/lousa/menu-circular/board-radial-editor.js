// A Lousa no editor dos menus circulares (js/componentes/radial-editor.js)
Object.assign(BoardEditor, {
  RADIAL_EDITOR_LIMITS: window.RadialMenuEditor.LIMITS,

  getRadialEditorChildren(parentId) {
    const collect = (pageIds) => {
      const seen = new Set();
      const out = [];
      for (const pid of pageIds) {
        for (const it of this.getDefaultRadialPageItems(pid)) {
          if (!it?.id || it.disabled || seen.has(it.id)) continue;
          seen.add(it.id);
          out.push(it);
        }
      }
      return out;
    };
    if (parentId === "page:shapes") return collect(["shapes", "flowchart"]);
    if (parentId === "page:solids") return collect(["solids"]);
    if (parentId === "page:arrow") return collect(["arrow"]);
    if (parentId === "page:draw") return collect(["draw"]);
    if (parentId === "page:frames") return collect(["frames"]);
    if (parentId === "page:cad") return collect(["cad", "cad-edit"]);
    if (parentId === "page:code-blocks") {
      return collect(["code-blocks", "code-extra", "code-tertiary", "code-io", "code-cond", "code-loops"]);
    }
    return [];
  },

  openRadialMenuEditor(from = {}) {
    this.closeRadialMenu();
    window.RadialMenuEditor.open({
      ...from, // { origin, onClosed }: de onde a janela surge e o que fazer quando ela volta
      editablePages: this.RADIAL_EDITABLE_PAGES,
      slotKeys: this.SLOT_KEYS,
      getDefaultVariants: (sectionId) => this.DEFAULT_SLOT_VARIANTS[sectionId],
      loadConfig: () => this.loadRadialMenuConfig(),
      saveConfig: (cfg) => this.saveRadialMenuConfig(cfg),
      getDefaultPageItems: (sectionId) => this.getDefaultRadialPageItems(sectionId),
      getCatalogMap: () => this.getRadialItemCatalogMap(),
      getSidebarTopItems: () => this.getDefaultRadialPageItems("main"),
      getSidebarChildren: (parentId) => this.getRadialEditorChildren(parentId),
      getNextSectionId: (pageId, draft) => this.getRadialNextSectionId(pageId, draft),
      ariaLabel: "Editor do Menu Circular",
      allowAddSubmenu: true,
      onAfterSave: () => {
        if (this.radialOpened) {
          this.renderRadialMenu();
        }
      }
    });
  },

  closeRadialMenuEditor() {
    window.RadialMenuEditor.close(true);
  }
});
