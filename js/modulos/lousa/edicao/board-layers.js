/**
 * Camadas da Lousa: quem fica por cima de quem, o que está oculto e o que está travado.
 * Cada elemento tem a altura `z` (cresce a cada elemento novo, que por isso nasce por cima) e, havendo mais de uma camada, o id
 * da sua em `layer`. `board.layers` é [{ id, name, pos, hidden, locked }], de baixo para cima por `pos`; vazia, a Lousa tem uma
 * camada só. `hidden` e `locked` também existem em cada elemento. A janela está em board-layers-win.js.
 */
Object.assign(BoardEditor, {
  BASE_LAYER: { id: "base", name: "Camada 1", pos: 0 },
  LAYER_SPAN: 1000000, // alturas reservadas para cada camada
  LAYERS_MAX: 60,
  _activeLayerId: null, // onde os elementos novos entram; sem escolha, a de cima

  /* ---------- leitura ---------- */

  layers() {
    const list = this.board?.layers;
    return Array.isArray(list) && list.length ? [...list].sort((a, b) => (a.pos || 0) - (b.pos || 0)) : [this.BASE_LAYER];
  },

  // As camadas pelo id. Refeita a cada desenho e quando a lista muda; `first` é a de baixo, para quem não tem camada
  layerTable() {
    const list = this.board?.layers, had = this._layerTable;
    if (had && had.list === list && had.size === (list?.length || 0)) return had;
    const all = this.layers();
    return (this._layerTable = { list, size: list?.length || 0, byId: new Map(all.map(l => [l.id, l])), first: all[0] });
  },

  layerOf(item) {
    const table = this.layerTable();
    return table.byId.get(item?.layer) || table.first;
  },

  isHidden(item) { return !!item && (!!item.hidden || !!this.layerOf(item).hidden); },
  isLocked(item) { return !!item && (!!item.locked || !!this.layerOf(item).locked); },

  elementLists(board = this.board) {
    return [["node", board.nodes || []], ["stroke", board.strokes || []], ["cad", board.cadShapes || []], ["arrow", board.arrows || []]];
  },

  // A camada dos elementos novos. Uma oculta ou travada não serve: o elemento sumiria ou nasceria preso
  activeLayer() {
    const usable = this.layers().filter(l => !l.hidden && !l.locked);
    return usable.find(l => l.id === this._activeLayerId) || usable.at(-1) || null;
  },

  // Dá altura a quem ainda não tem. Lousa antiga: a ordem de sempre (blocos, traços, desenhos e setas). Elemento novo: por cima
  ensureDepth() {
    const lists = this.elementLists(), layered = this.board.layers?.length;
    let top = 0, missing = false, stamp = 0, i = 0;
    for (const [, list] of lists) for (const item of list) {
      if (!Number.isFinite(item.z)) missing = true;
      else {
        if (item.z > top) top = item.z;
        stamp += item.z * (1 + (++i % 997)); // muda se alguém trocar de altura ou de lugar na lista
      }
      if (layered && item.layer) stamp += item.layer.length * i + item.layer.charCodeAt(item.layer.length - 1);
    }
    this._topZ = top;
    this._depthStamp = `${stamp}:${i}:${layered ? this.layers().map(l => l.id).join() : ""}`;
    if (!missing && !layered) return;
    for (const [, list] of lists) for (const item of list) this.giveDepth(item);
  },

  // Um elemento só; os gestos usam esta, para não olhar todos
  _topZ: 0, // a maior altura, na última conferência
  giveDepth(item) {
    if (!Number.isFinite(item.z)) item.z = ++this._topZ;
    else if (item.z > this._topZ) this._topZ = item.z;
    if (this.board.layers?.length && !item.layer) item.layer = (this.activeLayer() || this.pushLayer()).id;
  },

  // Função que dá a altura de um elemento na tela (z-index, sempre inteiro)
  depthReader() {
    const all = this.layers(), rank = new Map(all.map((l, i) => [l.id, i]));
    const own = item => 2 * ((rank.get(item.layer) || 0) * this.LAYER_SPAN + (item.z || 0));
    return (kind, item) => {
      let z = own(item);
      if (kind !== "arrow" || !(item.startBind || item.endBind)) return z;
      // A seta de um bloco de C/C++ fica logo abaixo dele, para não cobrir a porta de onde sai a próxima
      for (const bind of [item.startBind, item.endBind]) {
        const n = bind?.nodeId && this.nodeById(bind.nodeId);
        if (n?.type?.startsWith("cpp")) z = Math.min(z, own(n) - 1);
      }
      return z;
    };
  },

  // Elementos de um tipo, do de cima para o de baixo, sem os ocultos. Com `at`, só os que têm a caixa a até `tol` desse ponto
  visibleFromTop(kind, at = null, tol = 0) {
    const depth = this.depthReader();
    return (at ? this.itemsNear(kind, at.x, at.y, tol) : this.listOf(kind)).filter(i => !this.isHidden(i)).sort((a, b) => depth(kind, b) - depth(kind, a));
  },

  /* ---------- fora da tela ---------- */

  // Uma cópia desenhada destes elementos, mesmo dos que não estão na página, para exportar e para as miniaturas.
  // items: { nodes, arrows, strokes, cadShapes }. Devolve { nodes, slices }: dois <div> ainda soltos
  drawApart(items) {
    const nodes = document.createElement("div"), slices = document.createElement("div"), depth = this.depthReader(), kept = this.selectedItems;
    this.selectedItems = [];
    this._plainInk = true;
    try {
      this.withCppPass(() => {
        for (const [kind, list] of this.elementLists(items)) {
          const shown = list.filter(i => !this.isHidden(i) && !(kind === "stroke" && this.isSmudge(i))), els = this.makeElements(shown.map(i => this.itemHTML(kind, i)));
          els.forEach((el, i) => {
            el.style.zIndex = String(depth(kind, shown[i]));
            if (kind === "node" && shown[i].angle) el.style.rotate = `${shown[i].angle}deg`;
          });
          (kind === "node" ? nodes : slices).append(...els);
        }
      });
    } finally { this.selectedItems = kept; this._plainInk = false; }
    return { nodes, slices };
  },

  // As folhas de setas, traços e desenhos dentro da imagem que vai ser exportada. Cada uma leva as pontas de seta e as luzes,
  // que na tela são comuns
  copySlices(stage, slices, x, y, w, h) {
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    defs.innerHTML = this.svgDefs();
    for (const sheet of slices.querySelectorAll(":scope > svg")) {
      const copy = sheet.cloneNode(true);
      copy.setAttribute("width", String(w));
      copy.setAttribute("height", String(h));
      copy.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
      copy.style.cssText = `position:absolute; left:0; top:0; width:${w}px; height:${h}px; overflow:visible; pointer-events:none; z-index:${sheet.style.zIndex};`;
      copy.prepend(defs.cloneNode(true));
      this.embedChalkPaints(copy);
      stage.appendChild(copy);
    }
  },

  /* ---------- mudar a ordem ---------- */

  // Leva elementos para uma camada, logo acima de `above` (um elemento dela), para o fundo ("bottom") ou para o topo (padrão)
  placeInLayer(refs, layerId, above = null) {
    const depth = this.depthReader(), moving = new Set(refs.map(r => this.findItem(r.kind, r.id)).filter(Boolean));
    if (!moving.size || moving.has(above)) return;
    const order = this.elementLists().flatMap(([kind, list]) => list.map(item => ({ item, z: depth(kind, item) }))).sort((a, b) => a.z - b.z).map(o => o.item);
    const moved = order.filter(i => moving.has(i)), rest = order.filter(i => !moving.has(i));
    const inside = i => this.layerOf(i).id === layerId;
    let at = above === "bottom" ? rest.findIndex(inside) : above ? rest.indexOf(above) + 1 : rest.findLastIndex(inside) + 1;
    if (at < 0) at = rest.length;
    rest.splice(at, 0, ...moved);
    if (this.board.layers?.length) moved.forEach(i => { i.layer = layerId; });
    rest.forEach((item, i) => { item.z = i + 1; });
  },

  /* ---------- camadas ---------- */

  commitLayers() {
    // O que ficou oculto não pode continuar selecionado
    this.selectedItems = this.selectedItems.filter(s => !this.isHidden(this.findItem(s.kind, s.id)));
    if (this.editingNodeId && this.isHidden(this.findItem("node", this.editingNodeId))) this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
  },

  // A camada única passa a existir de verdade, e tudo o que há na Lousa entra nela (também fora do subfluxo aberto)
  ensureLayers() {
    if (this.board.layers?.length) return;
    this.board.layers = [{ ...this.BASE_LAYER }];
    const outer = (this._groupStack || []).flatMap(f => [f.parentNodes, f.parentArrows, f.parentStrokes, f.parentCadShapes || []]).flat();
    for (const item of [...outer, ...this.elementLists().flatMap(([, list]) => list)]) item.layer = this.BASE_LAYER.id;
  },

  pushLayer(name) {
    this.ensureLayers();
    const all = this.layers(), used = new Set(all.map(l => l.name));
    let n = all.length + 1;
    while (used.has(`Camada ${n}`)) n++;
    const layer = { id: this.genId("lay"), name: name || `Camada ${n}`, pos: (all.at(-1).pos || 0) + 1 };
    this.board.layers.push(layer);
    this._activeLayerId = layer.id;
    return layer;
  },

  addLayer() {
    if (!this.board) return null;
    if (this.layers().length >= this.LAYERS_MAX) return showToast(`A Lousa já tem ${this.LAYERS_MAX} camadas.`, "warning");
    this.pushHistory();
    const layer = this.pushLayer();
    this.commitLayers();
    return layer;
  },

  // A camada sai; os elementos dela passam para a de baixo (ou para a de cima, se ela for a primeira)
  removeLayer(id) {
    const all = this.layers(), i = all.findIndex(l => l.id === id);
    if (all.length < 2 || i < 0) return;
    this.pushHistory();
    const heir = all[i - 1] || all[i + 1];
    const refs = this.elementLists().flatMap(([kind, list]) => list.filter(item => this.layerOf(item).id === id).map(item => ({ kind, id: item.id })));
    this.placeInLayer(refs, heir.id, i ? null : "bottom");
    this.board.layers = this.board.layers.filter(l => l.id !== id);
    this.commitLayers();
  },

  renameLayer(id, name) {
    const clean = String(name || "").trim().slice(0, 60);
    if (!clean || clean === this.layers().find(l => l.id === id)?.name) return;
    this.pushHistory();
    this.ensureLayers();
    this.board.layers.find(l => l.id === id).name = clean;
    this.commitLayers();
  },

  // step: 1 sobe, -1 desce
  moveLayer(id, step) {
    const all = this.layers(), i = all.findIndex(l => l.id === id), other = all[i + step];
    if (i < 0 || !other) return;
    this.pushHistory();
    [all[i], all[i + step]] = [other, all[i]];
    all.forEach((l, pos) => { l.pos = pos; });
    this.commitLayers();
  },

  // prop: "hidden" ou "locked"
  toggleLayer(id, prop) {
    this.pushHistory();
    this.ensureLayers();
    const layer = this.board.layers.find(l => l.id === id);
    if (layer?.[prop]) delete layer[prop];
    else if (layer) layer[prop] = true;
    this.commitLayers();
  },

  toggleElementFlag(refs, prop, on) {
    const items = refs.map(r => this.findItem(r.kind, r.id)).filter(Boolean);
    if (!items.length) return;
    this.pushHistory();
    const next = on ?? !items.every(i => i[prop]);
    for (const item of items) {
      if (next) item[prop] = true;
      else delete item[prop];
    }
    this.commitLayers();
  },

  /* ---------- travar ---------- */

  selectionLocked() {
    return this.selectedItems.length > 0 && this.selectedItems.every(s => this.isLocked(this.findItem(s.kind, s.id)));
  },

  toggleLockSelected() {
    if (!this.selectedItems.length) return;
    const unlock = this.selectionLocked();
    const held = unlock && this.selectedItems.map(s => this.layerOf(this.findItem(s.kind, s.id))).find(l => l.locked);
    if (held) {
      showToast(`A camada "${held.name}" está travada. Destrave-a na janela de camadas.`, "info");
      return window.BoardLayers?.toggle(true);
    }
    this.toggleElementFlag(this.selectedItems, "locked", !unlock);
    showToast(unlock ? "Destravado." : "Travado.", "info");
  },

  // Avisa e devolve true se o elemento não pode ser mexido
  refuseLocked(item) {
    if (!this.isLocked(item)) return false;
    showToast("Este elemento está travado. Selecione-o e clique no cadeado para destravar.", "info");
    return true;
  }
});
