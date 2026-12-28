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

  layerOf(item) {
    const all = this.layers();
    return all.find(l => l.id === item?.layer) || all[0];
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
    const all = this.elementLists().flatMap(([, list]) => list);
    let top = 0, missing = false;
    for (const item of all) {
      if (Number.isFinite(item.z)) top = Math.max(top, item.z);
      else missing = true;
    }
    const layered = this.board.layers?.length;
    if (!missing && !layered) return;
    let active = null;
    for (const item of all) {
      if (!Number.isFinite(item.z)) item.z = ++top;
      if (layered && !item.layer) item.layer = (active ||= this.activeLayer() || this.pushLayer()).id;
    }
  },

  // Função que dá a altura de um elemento na tela (z-index, sempre inteiro)
  depthReader() {
    const all = this.layers(), rank = new Map(all.map((l, i) => [l.id, i]));
    const own = item => 2 * ((rank.get(item.layer) || 0) * this.LAYER_SPAN + (item.z || 0));
    let nodes = null;
    return (kind, item) => {
      const z = own(item);
      if (kind !== "arrow" || !(item.startBind || item.endBind)) return z;
      // A seta de um bloco de C/C++ fica logo abaixo dele, para não cobrir a porta de onde sai a próxima
      nodes ||= new Map(this.board.nodes.map(n => [n.id, n]));
      const ends = [item.startBind, item.endBind].map(b => b && nodes.get(b.nodeId)).filter(n => n?.type?.startsWith("cpp"));
      return Math.min(z, ...ends.map(n => own(n) - 1));
    };
  },

  // Elementos de um tipo, do de cima para o de baixo, sem os ocultos
  visibleFromTop(kind) {
    const depth = this.depthReader(), list = this.elementLists().find(([k]) => k === kind)[1];
    return list.filter(i => !this.isHidden(i)).sort((a, b) => depth(kind, b) - depth(kind, a));
  },

  /* ---------- desenho ---------- */

  // Depois de os blocos serem refeitos: altura e trava de cada um
  applyNodeDepth(host) {
    const depth = this.depthReader(), nodes = new Map(this.board.nodes.map(n => [n.id, n]));
    for (const el of host.children) {
      const node = nodes.get(el.dataset.nodeId);
      if (!node) continue;
      el.style.zIndex = this.editingNodeId === node.id ? "1999999999" : String(depth("node", node));
      el.classList.toggle("is-locked", this.isLocked(node));
    }
  },

  // Setas, traços e desenhos: os que estão em sequência dividem uma folha SVG; um bloco entre eles separa as folhas.
  // pieces: [{ kind, item, html }]
  renderSlices(svg, pieces) {
    let host = svg.parentElement.querySelector(":scope > .board-slices");
    if (!host) {
      host = document.createElement("div");
      host.className = "board-slices";
      svg.before(host);
    }
    const depth = this.depthReader();
    const stack = [
      ...this.board.nodes.filter(n => !this.isHidden(n)).map(n => ({ z: depth("node", n) })),
      ...pieces.filter(p => !this.isHidden(p.item)).map(p => ({ z: depth(p.kind, p.item), html: p.html }))
    ].sort((a, b) => a.z - b.z);
    const slices = [];
    let open = null;
    for (const { z, html } of stack) {
      if (html === undefined) { open = null; continue; }
      if (!open) slices.push(open = { z, html: "" });
      open.html += html;
    }
    host.innerHTML = slices.map(s => `<svg overflow="visible" width="1" height="1" shape-rendering="geometricPrecision" style="z-index:${s.z}">${s.html}</svg>`).join("");
  },

  // As mesmas folhas dentro da imagem que vai ser exportada. Cada uma leva as pontas de seta e as luzes, que na tela são comuns
  copySlices(stage, svgHost, x, y, w, h) {
    const defs = svgHost.querySelector(":scope > defs");
    svgHost.parentElement.querySelectorAll(":scope > .board-slices > svg").forEach(slice => {
      const copy = slice.cloneNode(true);
      copy.setAttribute("width", String(w));
      copy.setAttribute("height", String(h));
      copy.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
      copy.style.cssText = `position:absolute; left:0; top:0; width:${w}px; height:${h}px; overflow:visible; pointer-events:none; z-index:${slice.style.zIndex};`;
      if (defs) copy.prepend(defs.cloneNode(true));
      this.embedChalkPaints(copy);
      stage.appendChild(copy);
    });
  },

  /* ---------- mudar a ordem ---------- */

  // Cópias recém-criadas: por cima de tudo, na mesma ordem entre elas, à vista e soltas
  raiseCopies(items) {
    const depth = this.depthReader();
    const order = items.map(item => ({ item, z: depth("node", item) })).sort((a, b) => a.z - b.z);
    for (const { item } of order) for (const key of ["z", "layer", "hidden", "locked"]) delete item[key];
    let top = Math.max(0, ...this.elementLists().flatMap(([, list]) => list.map(i => i.z || 0)));
    for (const { item } of order) item.z = ++top;
  },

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
