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
      if (kind !== "arrow" || !(item.startBind || item.endBind) || item.manualOrder) return z;
      // Setas presas a blocos ficam logo abaixo deles por padrão (até serem reordenadas manualmente)
      for (const bind of [item.startBind, item.endBind]) {
        const n = bind?.nodeId && this.nodeById(bind.nodeId);
        if (n) z = Math.min(z, own(n) - 1);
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
    refs.forEach(r => { if (r.kind === "arrow") { const a = this.arrowById(r.id); if (a) a.manualOrder = true; } });
    rest.forEach((item, i) => { item.z = i + 1; });
  },

  // Ordem da seleção dentro da camada de cada um. how: "front", "forward", "backward" ou "back". O grupo selecionado inteiro
  // anda como um bloco; um membro selecionado sozinho (pela janela de camadas) anda só dentro do grupo
  ORDER_ACTIONS: [
    { how: "front", label: "Trazer para a frente", keys: "Ctrl+Shift+]", icon: '<path d="M5 4h14M12 20V9M7 13l5-5 5 5"/>' },
    { how: "forward", label: "Avançar uma", keys: "Ctrl+]", icon: '<path d="M12 19V5M6 11l6-6 6 6"/>' },
    { how: "back", label: "Enviar para trás", keys: "Ctrl+Shift+[", icon: '<path d="M5 20h14M12 4v11M7 11l5 5 5-5"/>' },
    { how: "backward", label: "Recuar uma", keys: "Ctrl+[", icon: '<path d="M12 5v14M6 13l6 6 6-6"/>' }
  ],

  // O que há para mexer na ordem: os selecionados soltos e, se for um pedaço de um grupo, o grupo a que ele se limita
  orderPick() {
    const items = this.selectedItems.map(r => this.findItem(r.kind, r.id)).filter(i => i && !this.isHidden(i));
    const free = items.filter(i => !this.isLocked(i));
    const gid = items[0]?.groupId;
    const within = gid && items.every(i => i.groupId === gid) && items.length < this.getGroupMembers(gid).length ? gid : null;
    return { items, free, within };
  },

  // Os movimentos que a ação faria: [{ refs, id (camada), above }]. Vazio: já está no limite
  planArrange(how) {
    if (!this.board || !this.selectedItems.length) return [];
    const { free, within } = this.orderPick(), moving = new Set(free);
    if (!moving.size) return [];
    if (!within) {
      for (const r of this.expandGroupSelection(this.selectedItems)) {
        const item = this.findItem(r.kind, r.id);
        if (item && !this.isHidden(item) && !this.isLocked(item)) moving.add(item);
      }
    }
    this.ensureDepth();
    const depth = this.depthReader();
    const order = this.elementLists().flatMap(([kind, list]) => list.map(item => ({ kind, item, z: depth(kind, item) }))).sort((a, b) => a.z - b.z);
    const box = o => this.getElementBox(o.kind, o.item);
    const touches = (a, b) => !!a && !!b && a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
    const up = how === "front" || how === "forward", plans = [];
    for (const layer of this.layers()) {
      const inside = order.filter(o => this.layerOf(o.item).id === layer.id), mine = inside.filter(o => moving.has(o.item));
      if (!mine.length) continue;
      const scope = within ? inside.filter(o => o.item.groupId === within) : inside;
      const refs = mine.map(o => ({ kind: o.kind, id: o.item.id }));
      const under = (o) => inside.slice(0, inside.indexOf(o)).reverse().find(x => !moving.has(x.item))?.item || "bottom";
      if (how === "front" || how === "back") {
        const end = how === "front" ? scope.slice(-mine.length) : scope.slice(0, mine.length);
        if (end.every(o => moving.has(o.item))) continue;
        plans.push({ refs, id: layer.id, above: how === "front" ? scope.findLast(o => !moving.has(o.item)).item : under(scope[0]) });
        continue;
      }
      // Um passo: passa pelo vizinho que cobre (ou é coberto); sem nenhum, pelo próximo da fila
      const edge = scope.indexOf(mine[up ? mine.length - 1 : 0]);
      const beyond = (up ? scope.slice(edge + 1) : scope.slice(0, edge).reverse()).filter(o => !moving.has(o.item));
      const boxes = mine.map(box);
      const next = beyond.find(o => boxes.some(b => touches(b, box(o)))) || beyond[0];
      if (!next) continue;
      // Um grupo é passado por inteiro
      const gid = !within && next.item.groupId, group = gid ? inside.filter(o => o.item.groupId === gid && !moving.has(o.item)) : [next];
      plans.push({ refs, id: layer.id, above: up ? group.at(-1).item : under(group[0]) });
    }
    return plans;
  },

  arrangeSelected(how) {
    const plans = this.planArrange(how);
    if (!plans.length) {
      const { items, free } = this.orderPick();
      if (items.length && !free.length) this.refuseLocked(items[0]);
      return;
    }
    this.pushHistory();
    for (const p of plans) this.placeInLayer(p.refs, p.id, p.above);
    this.commitLayers();
  },

  // A faixa "Ordem" no pé das janelas que o botão direito abre nos blocos de C/C++, subfluxos e formas próprias
  addOrderStrip() {
    const menu = document.body?.lastElementChild;
    if (!menu?.id?.endsWith("-ctx-menu") || menu.querySelector(".board-order-strip:not(.board-link-strip)")) return;
    this.addLinkStrip?.(menu);
    if (!this.orderPick().free.length) return;
    const strip = document.createElement("div");
    strip.className = "board-order-strip";
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Ordem");
    const buttons = [...this.ORDER_ACTIONS].sort((a, b) => ["front", "forward", "backward", "back"].indexOf(a.how) - ["front", "forward", "backward", "back"].indexOf(b.how));
    strip.innerHTML = `<span>Ordem</span>${buttons.map(a => `<button type="button" data-order="${a.how}" title="${a.label} (${a.keys})" aria-label="${a.label}"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${a.icon}</svg></button>`).join("")}`;
    const refresh = () => strip.querySelectorAll("button").forEach(b => { b.disabled = !this.planArrange(b.dataset.order).length; });
    strip.addEventListener("click", (e) => {
      e.stopPropagation();
      const how = e.target.closest("button")?.dataset.order;
      if (!how) return;
      this.arrangeSelected(how);
      refresh();
    });
    menu.appendChild(strip);
    refresh();
    // A janela cresceu: continua dentro da tela
    const r = menu.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8) menu.style.top = `${Math.max(8, window.innerHeight - 8 - r.height)}px`;
  },

  // O nome do grupo fica nos próprios elementos (groupLabel), para valer também ao salvar, copiar e exportar
  renameGroup(groupId, name) {
    const items = this.getGroupMembers(groupId).map(r => this.findItem(r.kind, r.id)).filter(Boolean);
    const clean = String(name || "").trim().slice(0, 60);
    if (!items.length || !clean || clean === items.find(i => i.groupLabel)?.groupLabel) return;
    this.pushHistory();
    for (const item of items) item.groupLabel = clean;
    this.commitLayers();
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
