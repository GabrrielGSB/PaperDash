/* Arrastar um elemento novo do menu para a Lousa, com a prévia dele. */
Object.assign(BoardEditor, {
  togglePalette() {
    this.paletteOpen = !this.paletteOpen;
    const pal = document.getElementById("board-palette");
    if (pal) {
      pal.classList.toggle("hidden", !this.paletteOpen);
      pal.classList.toggle("flex", this.paletteOpen);
    }
  },

  getPaletteShapeDef(shapeType) {
    if (typeof shapeType === "string" && shapeType.startsWith("custom-shape:")) {
      const csId = shapeType.slice("custom-shape:".length);
      const cs = this.getCustomShapes?.().find(s => s.id === csId);
      if (!cs) return null;
      return {
        label: cs.name || "Forma",
        defaultW: Math.round(Number(cs.defaultW) || 180),
        defaultH: Math.round(Number(cs.defaultH) || 120),
        defaultColor: cs.defaultColor || "neutral",
        customShape: cs
      };
    }
    if (typeof shapeType === "string" && shapeType.startsWith("cpp-saved-subflow:")) {
      const sfId = shapeType.slice("cpp-saved-subflow:".length);
      const sf = this.getSavedSubflows?.().find(s => s.id === sfId);
      if (!sf) return null;
      return {
        label: sf.name || "Subfluxo",
        defaultW: Math.round(Number(sf.w) || 340),
        defaultH: Math.round(Number(sf.h) || 220),
        defaultColor: "slate",
        savedSubflow: sf
      };
    }
    if (typeof shapeType === "string" && shapeType.startsWith("frame:")) {
      const preset = this.FRAME_PRESETS.find(p => `frame:${p.id}` === shapeType);
      return preset ? { label: preset.label, defaultW: preset.w, defaultH: preset.h, defaultColor: "neutral", frame: preset } : null;
    }
    return this.SHAPE_DEFS[shapeType] || null;
  },

  startPaletteDrag(e, shapeType) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const def = this.getPaletteShapeDef(shapeType);
    if (!def) return;
    this.paletteDrag = {
      pointerId: e.pointerId,
      shapeType,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      ghostEl: null
    };
  },

  onPaletteDragMove(e) {
    const d = this.paletteDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (!d.moved && dist >= 6) {
      d.moved = true;
      this.closeRadialMenu();
      const def = this.getPaletteShapeDef(d.shapeType);
      if (!def) return;
      const ghost = this.buildPaletteGhost(d.shapeType, def);
      if (!ghost) return;
      document.body.appendChild(ghost);
      d.ghostEl = ghost;
      this.dropSelection();
      d.alignCtx = ghost._alignGeom
        ? { anchor: ghost._alignGeom.anchor, origBox: ghost._alignGeom.origBox, otherBoxes: this.collectBoardAlignBoxes() }
        : null;
    }
    if (d.ghostEl) {
      const vp = document.getElementById("board-viewport");
      const rect = vp ? vp.getBoundingClientRect() : null;
      const inside = !!rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (inside && d.alignCtx) {
        const rawPos = this.screenToWorld(e.clientX, e.clientY);
        const zoom = this.board.viewport?.zoom || 1;
        const { sdx, sdy } = this.computeMoveAlignment(d.alignCtx, rawPos.x, rawPos.y, zoom, e.shiftKey);
        const scr = this.worldToScreen(sdx, sdy);
        d.ghostEl.style.left = `${rect.left + scr.x}px`;
        d.ghostEl.style.top = `${rect.top + scr.y}px`;
      } else {
        if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
        d.ghostEl.style.left = `${e.clientX}px`;
        d.ghostEl.style.top = `${e.clientY}px`;
      }
    }
  },

  onPaletteDragEnd(e) {
    const d = this.paletteDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    const moved = d.moved;
    const shapeType = d.shapeType;
    const alignCtx = d.alignCtx;
    this.clearPaletteGhost();

    const vp = document.getElementById("board-viewport");
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;

    if (!moved) {
      // Segurar o dedo num espaço com mais de uma opção só troca a opção
      if (Date.now() >= this._radialHoldUntil) this.placePaletteAtCenter(shapeType);
      return;
    }
    if (!inside) return;

    const rawPos = this.screenToWorld(e.clientX, e.clientY);
    let worldPos = rawPos;
    if (alignCtx) {
      const zoom = this.board.viewport?.zoom || 1;
      const { sdx, sdy } = this.computeMoveAlignment(alignCtx, rawPos.x, rawPos.y, zoom, e.shiftKey);
      this.setAlignGuidesHtml("");
      worldPos = { x: sdx, y: sdy };
    }
    this.placePaletteItem(shapeType, worldPos);
  },

  // Só um clique no item: ele aparece no meio do que se vê da Lousa. Se já há um elemento bem ali, fica um pouco ao lado
  placePaletteAtCenter(shapeType) {
    const vp = document.getElementById("board-viewport"), def = this.getPaletteShapeDef(shapeType);
    if (!vp || !def) return;
    const rect = vp.getBoundingClientRect(), at = this.screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const middles = [
      ...this.board.nodes.filter(n => n.type !== "frame" || def.frame).map(n => [n.x + n.w / 2, n.y + n.h / 2]),
      ...this.board.arrows.map(a => [(a.x1 + a.x2) / 2, (a.y1 + a.y2) / 2])
    ];
    const near = Math.max(14, this.snapEnabled ? this.SNAP_STEP : 0);
    while (middles.some(([x, y]) => Math.abs(x - at.x) < near && Math.abs(y - at.y) < near)) {
      at.x += near * 2;
      at.y += near * 2;
    }
    this.closeRadialMenu();
    this.placePaletteItem(shapeType, at);
  },

  // Coloca o item na Lousa, já selecionado, salvo e podendo ser desfeito
  placePaletteItem(shapeType, worldPos) {
    const def = this.getPaletteShapeDef(shapeType);
    if (!def) return;
    this.pushHistory();
    const idsBefore = new Set([...this.board.nodes, ...this.board.arrows].map(item => item.id));

    this.addPaletteElement(shapeType, def, worldPos);

    this.activeTool = "select";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    this.popInNewElements(idsBefore);
    if (def.frame) this.offerFrameZoom(this.board.nodes.at(-1)); // não cabe na tela: oferece ajustar o zoom
  },

  // Coloca na Lousa o item escolhido no menu circular (sem salvar nem redesenhar)
  addPaletteElement(shapeType, def, worldPos) {
    if (def.customShape) {
      this.instantiateCustomShape(def.customShape, worldPos);
    } else if (def.savedSubflow) {
      this.instantiateSavedSubflow(def.savedSubflow, worldPos);
    } else if (def.frame) {
      this.addFrame(def.frame, worldPos);
    } else if (shapeType === "arrow") {
      const half = def.defaultW / 2;
      const baseY = this.snap(worldPos.y);
      const arrow = {
        id: this.genId("arr"),
        x1: this.snap(worldPos.x - half),
        y1: baseY,
        x2: this.snap(worldPos.x + half),
        y2: baseY,
        colorId: "ink",
        width: 2.5
      };
      this.board.arrows.push(arrow);
      this.setSingleSelected("arrow", arrow.id);
    } else {
      const node = {
        id: this.genId("node"),
        type: shapeType,
        x: this.snap(worldPos.x - def.defaultW / 2),
        y: this.snap(worldPos.y - def.defaultH / 2),
        w: def.defaultW,
        h: def.defaultH,
        color: def.defaultColor,
        text: def.defaultText || "",
        ...(def.dims && { dims: { ...def.dims } }) // medidas das formas 3D (board-solids.js)
      };
      this.board.nodes.push(this.applyElementDefaults(node));
      this.setSingleSelected("node", node.id);
      this.editingNodeId = null;
    }
  },

  // Prévia do próprio elemento, desenhado como ficará na Lousa. Ele entra na Lousa só o tempo de ser copiado.
  buildPaletteGhost(shapeType, def) {
    const board = this.board;
    const { nodes, arrows } = board;
    const selected = this.selectedItems, editing = this.editingNodeId;
    const zoom = board.viewport?.zoom || 1;
    const ghost = document.createElement("div");
    ghost.className = "board-drag-preview";
    board.nodes = nodes.slice();
    board.arrows = arrows.slice();
    try {
      this.addPaletteElement(shapeType, def, { x: 0, y: 0 });
      const node = board.nodes[nodes.length];
      const arrow = board.arrows[arrows.length];
      this.selectedItems = [];
      this.renderNodesAndSvg();
      const inner = document.createElement("div");
      inner.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;transform:scale(${zoom})`;
      let w = 0, h = 0;
      if (node) {
        const el = document.querySelector(`#board-nodes .board-node[data-node-id="${node.id}"]`);
        if (!el) return null;
        const copy = el.cloneNode(true);
        copy.style.left = "0px";
        copy.style.top = "0px";
        inner.appendChild(copy);
        w = node.w;
        h = node.h;
        ghost._alignGeom = {
          origBox: { minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2 },
          anchor: { x: -w / 2, y: -h / 2 }
        };
      } else if (arrow) {
        w = Math.abs(arrow.x2 - arrow.x1) || def.defaultW;
        h = 24;
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("width", w);
        svg.setAttribute("height", h);
        svg.setAttribute("overflow", "visible");
        svg.setAttribute("viewBox", `${Math.min(arrow.x1, arrow.x2)} ${arrow.y1 - h / 2} ${w} ${h}`);
        document.querySelectorAll(`#board-world > .board-slices [data-arrow-id="${arrow.id}"]`).forEach(el => {
          if (el.tagName !== "circle" && el.getAttribute("stroke") !== "transparent") svg.appendChild(el.cloneNode(true));
        });
        inner.appendChild(svg);
        ghost._alignGeom = {
          origBox: { minX: -w / 2, minY: 0, maxX: w / 2, maxY: 0 },
          anchor: { x: -w / 2, y: 0 }
        };
      } else {
        return null;
      }
      inner.querySelectorAll("*").forEach(n => ["id", "data-node-id", "data-arrow-id"].forEach(attr => n.removeAttribute(attr)));
      ghost.style.width = `${w * zoom}px`;
      ghost.style.height = `${h * zoom}px`;
      ghost.appendChild(inner);
      return ghost;
    } finally {
      board.nodes = nodes;
      board.arrows = arrows;
      this.selectedItems = selected;
      this.editingNodeId = editing;
      this.renderNodesAndSvg();
    }
  },

  clearPaletteGhost() {
    if (this.paletteDrag?.ghostEl) {
      this.paletteDrag.ghostEl.remove();
    }
    if (this.alignGuidesHtml) this.setAlignGuidesHtml("");
    this.paletteDrag = null;
  }
});
