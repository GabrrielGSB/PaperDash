// PaperDash BoardEditor - board-custom-shapes.js
/* Formas próprias: a lista guardada, criar, editar, gerar o desenho e pôr na Lousa. O SPICE Studio carrega só este arquivo para usar computeCustomElementsTightBounds, que tem de ficar aqui. */
Object.assign(BoardEditor, {
  CUSTOM_SHAPES_STORAGE_KEY: "paperdash-lousa-formas",


  getCustomShapes() {
    try {
      const raw = localStorage.getItem(this.CUSTOM_SHAPES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  },


  setCustomShapes(list) {
    try {
      localStorage.setItem(this.CUSTOM_SHAPES_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
      return true;
    } catch (e) {
      console.warn("Erro ao salvar formas personalizadas:", e);
      return false;
    }
  },


  deleteCustomShape(shapeId) {
    document.getElementById("board-custom-shape-ctx-menu")?.remove();
    const prev = this.getCustomShapes();
    const next = prev.filter(s => s.id !== shapeId);
    if (next.length === prev.length) return false;
    this.setCustomShapes(next);
    if (this.radialOpened && this.contextMenuPage === "custom-shapes") {
      this.contextMenuHoverId = null;
      this.renderRadialMenu?.();
    }
    if (typeof showToast === "function") showToast("Forma personalizada excluída.", "info");
    return true;
  },


  openCustomShapeMenuCtx(event, shapeId) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    document.getElementById("board-custom-shape-ctx-menu")?.remove();
    const menu = document.createElement("div");
    menu.id = "board-custom-shape-ctx-menu";
    const clientX = event?.clientX ?? 120;
    const clientY = event?.clientY ?? 120;
    const left = Math.max(8, Math.min(window.innerWidth - 180, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 104, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:135; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.5); min-width:158px; display:flex; flex-direction:column; gap:2px;`;
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    menu.innerHTML = `
      <button type="button" onclick="event.stopPropagation(); BoardEditor.editCustomShape('${shapeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>✎</span><span>Editar</span>
      </button>
      <button type="button" onclick="event.stopPropagation(); BoardEditor.deleteCustomShape('${shapeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#fca5a5; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🗑</span><span>Excluir</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-custom-shape-ctx-menu")) {
        document.getElementById("board-custom-shape-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },


  getSavedSubflowPorts(subflowId) {
    if (!subflowId) return { subflow: null, exposedInputs: [], exposedOutputs: [] };
    const sf = this.getSavedSubflows?.().find(s => s.id === subflowId);
    if (!sf) return { subflow: null, exposedInputs: [], exposedOutputs: [] };
    const tmpGroup = {
      type: "cpp-group",
      innerNodes: JSON.parse(JSON.stringify(Array.isArray(sf.innerNodes) ? sf.innerNodes : [])),
      innerArrows: JSON.parse(JSON.stringify(Array.isArray(sf.innerArrows) ? sf.innerArrows : [])),
      ...(Array.isArray(sf._pinnedOutKeys) && sf._pinnedOutKeys.length ? { _pinnedOutKeys: [...sf._pinnedOutKeys] } : {})
    };
    const { exposedInputs, exposedOutputs } = this.computeCppGroupPorts(tmpGroup);
    return { subflow: sf, exposedInputs, exposedOutputs };
  },


  startCustomShapeCreation() {
    if (!this.board || this._customShapeDraft) return;
    this.closeRadialMenu?.();
    this.closeCppLoopPopups?.();
    this.closeCppOpPopup?.();
    this.closeCppClassPopup?.();
    this.closeCppInputPopup?.();
    this.closeCppIfPopup?.();
    this.closeCppSwitchPopup?.();
    this.closeCppOutputPopup?.();

    const frame = { x: 180, y: 120, w: 360, h: 240 };
    this._customShapeDraft = {
      name: "Nova Forma",
      frame,
      portMode: null,
      ports: [],
      subflowId: "",
      subflowExposedInputs: [],
      subflowExposedOutputs: [],
      oob: false,
      prevNodes: this.board.nodes,
      prevArrows: this.board.arrows,
      prevStrokes: this.board.strokes,
      prevCadShapes: this.board.cadShapes || [],
      prevViewport: { ...(this.board.viewport || { panX: 0, panY: 0, zoom: 1 }) },
      prevSelected: [...(this.selectedItems || [])],
      prevHistory: { history: this.history, redoStack: this.redoStack, _journal: this._journal }
    };
    if (this._journal) this.settleJournal();
    this.resetHistory(); // a forma tem o próprio Desfazer; o da Lousa volta quando ela terminar

    this.board.nodes = [];
    this.board.arrows = [];
    this.board.strokes = [];
    this.board.cadShapes = [];
    this.cancelCadDraft?.(false);
    this.selectedItems = [];
    this.editingNodeId = null;

    const vpEl = typeof document !== "undefined" ? document.getElementById("board-viewport") : null;
    const rect = vpEl ? vpEl.getBoundingClientRect() : { width: 1000, height: 640 };
    const vw = rect.width || 1000;
    const vh = rect.height || 640;
    this.board.viewport = {
      zoom: 1,
      panX: Math.round(vw / 2 - (frame.x + frame.w / 2)),
      panY: Math.round(vh / 2 - (frame.y + frame.h / 2))
    };

    this.applyViewportTransform?.();
    this.renderNodesAndSvg();
    this.renderCustomShapeDraftUI();
    this.checkCustomShapeBounds();
  },


  loadShapeDataIntoDraft({ name, elements, defaultW, defaultH, ports, subflow, editingShapeId = null, editingPlacedNodeId = null }) {
    this.startCustomShapeCreation();
    const draft = this._customShapeDraft;
    if (!draft) return false;

    const baseW = Math.max(24, Number(elements?.baseW) || Number(defaultW) || 180);
    const baseH = Math.max(24, Number(elements?.baseH) || Number(defaultH) || 120);
    const pad = 44;
    const frameW = Math.max(240, Math.round(baseW + pad * 2));
    const frameH = Math.max(160, Math.round(baseH + pad * 2));
    const frameX = 180;
    const frameY = 120;
    draft.frame = { x: frameX, y: frameY, w: frameW, h: frameH };

    const ox = Math.round(frameX + (frameW - baseW) / 2);
    const oy = Math.round(frameY + (frameH - baseH) / 2);

    const els = elements || {};
    this.board.nodes = (els.nodes || []).map(n => {
      const c = JSON.parse(JSON.stringify(n));
      c.x = (Number(c.x) || 0) + ox;
      c.y = (Number(c.y) || 0) + oy;
      return c;
    });
    this.board.strokes = (els.strokes || []).map(s => {
      const c = JSON.parse(JSON.stringify(s));
      c.points = (c.points || []).map(([px, py]) => [px + ox, py + oy]);
      return c;
    });
    this.board.arrows = (els.arrows || []).map(a => {
      const c = JSON.parse(JSON.stringify(a));
      c.x1 = (Number(c.x1) || 0) + ox;
      c.y1 = (Number(c.y1) || 0) + oy;
      c.x2 = (Number(c.x2) || 0) + ox;
      c.y2 = (Number(c.y2) || 0) + oy;
      if (Array.isArray(c.waypoints)) c.waypoints = c.waypoints.map(p => ({ x: p.x + ox, y: p.y + oy }));
      if (Array.isArray(c.curvePoints)) c.curvePoints = c.curvePoints.map(p => ({ x: p.x + ox, y: p.y + oy }));
      return c;
    });
    this.board.cadShapes = (els.cadShapes || []).map(c =>
      this.cloneCadShape ? this.cloneCadShape(c, ox, oy) : JSON.parse(JSON.stringify(c))
    );

    draft.editingShapeId = editingShapeId;
    draft.editingPlacedNodeId = editingPlacedNodeId;
    draft.name = String(name || "Nova Forma");
    draft.ports = (ports || []).map((p, idx) => ({
      portId: p.portId || `p_${idx}`,
      kind: p.kind || "in",
      wx: Math.round((ox + (Number(p.rx) || 0) * baseW) * 10) / 10,
      wy: Math.round((oy + (Number(p.ry) || 0) * baseH) * 10) / 10,
      label: String(p.label || `p${idx + 1}`),
      labelDx: Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0,
      labelDy: Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18,
      value: p.value !== undefined ? String(p.value) : (p.defaultValue !== undefined ? String(p.defaultValue) : "0"),
      defaultValue: p.defaultValue !== undefined ? String(p.defaultValue) : (p.value !== undefined ? String(p.value) : "0"),
      visible: p.visible === true,
      boundInPortId: p.boundInPortId || "",
      boundOutPortId: p.boundOutPortId || ""
    }));

    if (subflow && Array.isArray(subflow.innerNodes)) {
      draft.subflowId = subflow.subflowId || "__snapshot__";
      draft.editingSubflowSnapshot = JSON.parse(JSON.stringify(subflow));
      const fromSaved = this.getSavedSubflowPorts(subflow.subflowId);
      if (fromSaved.subflow) {
        draft.subflowExposedInputs = fromSaved.exposedInputs;
        draft.subflowExposedOutputs = fromSaved.exposedOutputs;
      } else {
        const tmpGroup = {
          type: "cpp-group",
          innerNodes: JSON.parse(JSON.stringify(subflow.innerNodes || [])),
          innerArrows: JSON.parse(JSON.stringify(subflow.innerArrows || [])),
          ...(Array.isArray(subflow._pinnedOutKeys) ? { _pinnedOutKeys: [...subflow._pinnedOutKeys] } : {})
        };
        const computed = this.computeCppGroupPorts(tmpGroup);
        draft.subflowExposedInputs = computed.exposedInputs;
        draft.subflowExposedOutputs = computed.exposedOutputs;
      }
    }

    const vpEl = typeof document !== "undefined" ? document.getElementById("board-viewport") : null;
    const rect = vpEl ? vpEl.getBoundingClientRect() : { width: 1000, height: 640 };
    const vw = rect.width || 1000;
    const vh = rect.height || 640;
    this.board.viewport = {
      zoom: 1,
      panX: Math.round(vw / 2 - (frameX + frameW / 2)),
      panY: Math.round(vh / 2 - (frameY + frameH / 2))
    };

    this.applyViewportTransform?.();
    this.renderNodesAndSvg();
    this.renderCustomShapeDraftUI();
    this.checkCustomShapeBounds();
    return true;
  },


  editCustomShape(shapeId) {
    document.getElementById("board-custom-shape-ctx-menu")?.remove();
    if (!this.board || this._customShapeDraft) return false;
    const shapeDef = this.getCustomShapes().find(s => s.id === shapeId);
    if (!shapeDef) return false;
    return this.loadShapeDataIntoDraft({
      name: shapeDef.name,
      elements: shapeDef.elements,
      defaultW: shapeDef.defaultW,
      defaultH: shapeDef.defaultH,
      ports: shapeDef.ports,
      subflow: shapeDef.subflow,
      editingShapeId: shapeDef.id
    });
  },


  editPlacedCustomShapeNode(nodeId) {
    this.closeCustomShapeNodePopup();
    if (!this.board || this._customShapeDraft) return false;
    const node = this.board.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return false;
    const subflow = Array.isArray(node.innerNodes) && node.innerNodes.length
      ? {
          subflowId: "__placed_snapshot__",
          name: node.groupName || node.customShapeName || "Subfluxo",
          innerNodes: node.innerNodes,
          innerArrows: node.innerArrows || [],
          ...(Array.isArray(node._pinnedOutKeys) ? { _pinnedOutKeys: [...node._pinnedOutKeys] } : {})
        }
      : null;
    return this.loadShapeDataIntoDraft({
      name: node.customShapeName || node.groupName || "Forma",
      elements: node.customElements,
      defaultW: node.w,
      defaultH: node.h,
      ports: node.customPorts,
      subflow,
      editingPlacedNodeId: node.id
    });
  },


  cancelCustomShapeCreation() {
    const draft = this._customShapeDraft;
    if (!draft) return;
    this.closeRadialMenu?.();
    this.cancelCadDraft?.(false);
    this._customShapeDraft = null;
    if (this.board) {
      this.board.nodes = draft.prevNodes || [];
      this.board.arrows = draft.prevArrows || [];
      this.board.strokes = draft.prevStrokes || [];
      this.board.cadShapes = draft.prevCadShapes || [];
      this.board.viewport = draft.prevViewport || { panX: 120, panY: 80, zoom: 1 };
      Object.assign(this, draft.prevHistory);
    }
    this.selectedItems = [];
    this.editingNodeId = null;

    document.getElementById("board-custom-shape-frame")?.remove();
    document.getElementById("board-custom-shape-toolbar")?.remove();
    document.getElementById("board-custom-shape-subflow-panel")?.remove();
    document.getElementById("board-custom-shape-oob-alert")?.remove();
    document.getElementById("board-custom-shape-port-popover")?.remove();

    this.applyViewportTransform?.();
    this.renderNodesAndSvg();
    this.updateToolbarUI?.();
  },


  setCustomShapeName(val) {
    if (!this._customShapeDraft) return;
    this._customShapeDraft.name = String(val || "").trim() || "Nova Forma";
  },


  onCustomShapeSubflowChange(subflowId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    draft.subflowId = String(subflowId || "");
    const { exposedInputs, exposedOutputs } = this.getSavedSubflowPorts(draft.subflowId);
    draft.subflowExposedInputs = exposedInputs;
    draft.subflowExposedOutputs = exposedOutputs;

    const validInIds = new Set(exposedInputs.map(p => p.portId));
    const validOutIds = new Set(exposedOutputs.map(p => p.portId));
    draft.ports.forEach(p => {
      if (p.boundInPortId && !validInIds.has(p.boundInPortId)) p.boundInPortId = "";
      if (p.boundOutPortId && !validOutIds.has(p.boundOutPortId)) p.boundOutPortId = "";
    });

    // Auto-assign sequentially when empty to make mapping immediate
    let autoInIdx = 0;
    let autoOutIdx = 0;
    draft.ports.forEach(p => {
      if ((p.kind === "in" || p.kind === "inout" || p.kind === "config") && !p.boundInPortId && exposedInputs[autoInIdx]) {
        p.boundInPortId = exposedInputs[autoInIdx++].portId;
      }
      if ((p.kind === "out" || p.kind === "inout") && !p.boundOutPortId && exposedOutputs[autoOutIdx]) {
        p.boundOutPortId = exposedOutputs[autoOutIdx++].portId;
      }
    });

    this.renderCustomShapeSubflowPanel();
  },


  computeCustomElementsTightBounds(nodes, strokes, arrows, cadShapes = []) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of (nodes || [])) {
      if (n.angle) {
        for (const [px, py] of this.getNodeCorners(n)) {
          minX = Math.min(minX, px);
          minY = Math.min(minY, py);
          maxX = Math.max(maxX, px);
          maxY = Math.max(maxY, py);
        }
        continue;
      }
      minX = Math.min(minX, Number(n.x) || 0);
      minY = Math.min(minY, Number(n.y) || 0);
      maxX = Math.max(maxX, (Number(n.x) || 0) + (Number(n.w) || 80));
      maxY = Math.max(maxY, (Number(n.y) || 0) + (Number(n.h) || 50));
    }
    for (const s of (strokes || [])) {
      const pad = Math.max(2, this.strokeReach(s) / 2);
      for (const [px, py] of (s.points || [])) {
        minX = Math.min(minX, px - pad);
        minY = Math.min(minY, py - pad);
        maxX = Math.max(maxX, px + pad);
        maxY = Math.max(maxY, py + pad);
      }
    }
    for (const a of (arrows || [])) {
      const pts = [[a.x1, a.y1], [a.x2, a.y2], ...(a.waypoints || []).map(p => [p.x, p.y]), ...(a.curvePoints || []).map(p => [p.x, p.y])];
      for (const [px, py] of pts) {
        minX = Math.min(minX, (Number(px) || 0) - 3);
        minY = Math.min(minY, (Number(py) || 0) - 3);
        maxX = Math.max(maxX, (Number(px) || 0) + 3);
        maxY = Math.max(maxY, (Number(py) || 0) + 3);
      }
    }
    for (const c of (cadShapes || [])) {
      const b = this.getCadShapeBox?.(c);
      if (!b) continue;
      const pad = Math.max(2, (Number(c.width) || 2) / 2);
      minX = Math.min(minX, b.minX - pad);
      minY = Math.min(minY, b.minY - pad);
      maxX = Math.max(maxX, b.maxX + pad);
      maxY = Math.max(maxY, b.maxY + pad);
    }
    if (!Number.isFinite(minX)) return null;
    const w = Math.max(24, Math.round(maxX - minX));
    const h = Math.max(24, Math.round(maxY - minY));
    return { minX, minY, maxX: minX + w, maxY: minY + h, w, h };
  },


  buildCustomShapeSvg(elements, overrideColorKey = null, forIcon = false, overrideColorTheme = null) {
    if (!elements) return "";
    const baseW = Math.max(24, Number(elements.baseW) || 120);
    const baseH = Math.max(24, Number(elements.baseH) || 80);
    const useOverride = !!(overrideColorKey && overrideColorKey !== "neutral");
    const overridePal = useOverride ? this.resolveNodePalette(overrideColorKey, overrideColorTheme) : null;

    const nodesSvg = (elements.nodes || []).map(n => {
      const pal = useOverride ? overridePal : this.resolveNodePalette(n.color || "neutral", n.colorTheme);
      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(n);
      const fill = noFill ? "none" : pal.bg;
      const fillOp = (!noFill && fillOpacity < 1) ? ` fill-opacity="${fillOpacity.toFixed(2)}"` : "";
      const stroke = noBorder ? "none" : pal.border;
      const dash = (!noBorder && dashedBorder) ? ' stroke-dasharray="6 4"' : "";
      const x = Number(n.x) || 0, y = Number(n.y) || 0, w = Number(n.w) || 80, h = Number(n.h) || 50;
      const sw = forIcon ? Math.max(2, Math.round(Math.max(baseW, baseH) / 14)) : 2;
      let geom = "";
      if (n.type === "ellipse" || n.type === "pill") {
        geom = n.type === "ellipse"
          ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`
          : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      } else if (n.type === "diamond") {
        geom = `<polygon points="${x + w * 0.5},${y + h * 0.02} ${x + w * 0.98},${y + h * 0.5} ${x + w * 0.5},${y + h * 0.98} ${x + w * 0.02},${y + h * 0.5}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      } else if (n.type === "parallelogram") {
        geom = `<polygon points="${x + w * 0.16},${y + h * 0.02} ${x + w * 0.98},${y + h * 0.02} ${x + w * 0.84},${y + h * 0.98} ${x + w * 0.02},${y + h * 0.98}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      } else if (n.type === "hexagon") {
        geom = `<polygon points="${x + w * 0.14},${y + h * 0.02} ${x + w * 0.86},${y + h * 0.02} ${x + w * 0.98},${y + h * 0.5} ${x + w * 0.86},${y + h * 0.98} ${x + w * 0.14},${y + h * 0.98} ${x + w * 0.02},${y + h * 0.5}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      } else if (n.type === "document") {
        geom = `<path d="M${x + w * 0.02},${y + h * 0.02} H${x + w * 0.98} V${y + h * 0.82} Q${x + w * 0.74},${y + h * 0.97} ${x + w * 0.5},${y + h * 0.85} T${x + w * 0.02},${y + h * 0.88} Z" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} stroke-linejoin="round" vector-effect="non-scaling-stroke" />`;
      } else if (n.type === "database") {
        geom = `<path d="M${x + w * 0.02},${y + h * 0.16} A${w * 0.48},${h * 0.14} 0 0,1 ${x + w * 0.98},${y + h * 0.16} V${y + h * 0.84} A${w * 0.48},${h * 0.14} 0 0,1 ${x + w * 0.02},${y + h * 0.84} Z" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" /><ellipse cx="${x + w * 0.5}" cy="${y + h * 0.16}" rx="${w * 0.48}" ry="${h * 0.14}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      } else if (this.isSolidNode(n)) {
        const size = this.solidDrawing(n);
        geom = `<g transform="translate(${x}, ${y}) scale(${(w / size.w).toFixed(4)}, ${(h / size.h).toFixed(4)})">${this.solidSvgBody(n, { fill, fillOpacity, stroke, dash, strokeWidth: sw })}</g>`;
      } else if (n.type === "custom-shape" && n.customElements) {
        const inner = this.buildCustomShapeSvg(n.customElements, useOverride ? overrideColorKey : n.color, forIcon, useOverride ? overrideColorTheme : n.colorTheme);
        geom = `<g transform="translate(${x}, ${y}) scale(${(w / Math.max(1, n.customElements.baseW)).toFixed(4)}, ${(h / Math.max(1, n.customElements.baseH)).toFixed(4)})">${inner.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
      } else {
        geom = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      }
      const txt = (!forIcon && n.text && String(n.text).trim())
        ? `<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central" fill="${pal.text}" font-size="${n.fontSize || 13}" font-weight="600" style="font-family: var(--pd-font, system-ui, -apple-system, sans-serif)">${escapeHtml(String(n.text).trim().split("\n")[0])}</text>`
        : "";
      if (n.effect3d && !forIcon) geom = `<g style="filter:${this.FILTER_3D}">${this.sideShapes3d(n, geom)}${geom}</g>`;
      return n.angle ? `<g transform="rotate(${n.angle} ${x + w / 2} ${y + h / 2})">${geom}${txt}</g>` : geom + txt;
    }).join("");

    const strokesSvg = (elements.strokes || []).map(s => {
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(s.colorId, s.colorTheme);
      const d = this.buildSmoothPath(s.points || []);
      const sw = forIcon ? Math.max(Number(s.width) || 3, Math.max(baseW, baseH) / 14) : (s.width || 3);
      if (!forIcon) return this.penMarkup(s, hex);
      return `<path d="${d}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
    }).join("");

    const arrowsSvg = (elements.arrows || []).map(a => {
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(a.colorId || "ink", a.colorTheme);
      const sw = forIcon ? Math.max(Number(a.width) || 2.5, Math.max(baseW, baseH) / 16) : (a.width || 2.5);
      const dash = (a.dashed || a.style === "dashed") ? ' stroke-dasharray="7 5"' : "";
      if (a.style === "elbow") {
        if (a.rounded) return `<path d="${this.roundedElbowPath(this.getElbowPoints(a))}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash} />`;
        const pts = this.getElbowPoints(a).map(p => `${p[0]},${p[1]}`).join(" ");
        return `<polyline points="${pts}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dash} />`;
      }
      return `<line x1="${a.x1}" y1="${a.y1}" x2="${a.x2}" y2="${a.y2}" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round"${dash} />`;
    }).join("");

    const cadSvg = (elements.cadShapes || []).map(c => {
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(c.colorId || "ink", c.colorTheme);
      const sw = forIcon ? Math.max(Number(c.width) || 2, Math.max(baseW, baseH) / 16) : (c.width || 2);
      return this.buildCadShapeSvgMarkup?.(c, { forBoard: false, overrideStrokeHex: hex, strokeWidthOverride: sw, forIcon }) || "";
    }).join("");

    const sizeAttr = forIcon ? `class="w-full h-full" preserveAspectRatio="xMidYMid meet"` : `class="w-full h-full block" preserveAspectRatio="none"`;
    return `<svg viewBox="0 0 ${baseW} ${baseH}" ${sizeAttr} style="overflow:visible;">${nodesSvg}${strokesSvg}${cadSvg}${arrowsSvg}</svg>`;
  },


  finishCustomShapeCreation() {
    const draft = this._customShapeDraft;
    if (!draft || !this.board) return null;
    if (!this.checkCustomShapeBounds()) {
      if (typeof showToast === "function") showToast("Existem elementos fora da região delimitada.", "error");
      return null;
    }

    const bounds = this.computeCustomElementsTightBounds(this.board.nodes, this.board.strokes, this.board.arrows, this.board.cadShapes);
    if (!bounds) {
      if (typeof showToast === "function") showToast("Desenhe ou adicione pelo menos uma forma dentro da área.", "info");
      return null;
    }

    const shiftNode = (n) => {
      const c = JSON.parse(JSON.stringify(n));
      c.x = Number(((c.x || 0) - bounds.minX).toFixed(2));
      c.y = Number(((c.y || 0) - bounds.minY).toFixed(2));
      return c;
    };
    const shiftStroke = (s) => {
      const c = JSON.parse(JSON.stringify(s));
      c.points = (c.points || []).map(([px, py]) => [Number((px - bounds.minX).toFixed(2)), Number((py - bounds.minY).toFixed(2))]);
      return c;
    };
    const shiftArrow = (a) => {
      const c = JSON.parse(JSON.stringify(a));
      c.x1 = Number(((c.x1 || 0) - bounds.minX).toFixed(2));
      c.y1 = Number(((c.y1 || 0) - bounds.minY).toFixed(2));
      c.x2 = Number(((c.x2 || 0) - bounds.minX).toFixed(2));
      c.y2 = Number(((c.y2 || 0) - bounds.minY).toFixed(2));
      if (Array.isArray(c.waypoints)) c.waypoints = c.waypoints.map(p => ({ x: Number((p.x - bounds.minX).toFixed(2)), y: Number((p.y - bounds.minY).toFixed(2)) }));
      if (Array.isArray(c.curvePoints)) c.curvePoints = c.curvePoints.map(p => ({ x: Number((p.x - bounds.minX).toFixed(2)), y: Number((p.y - bounds.minY).toFixed(2)) }));
      return c;
    };
    const shiftCad = (c) => (this.cloneCadShape ? this.cloneCadShape(c, -bounds.minX, -bounds.minY) : JSON.parse(JSON.stringify(c)));

    const elements = {
      baseW: bounds.w,
      baseH: bounds.h,
      nodes: (this.board.nodes || []).map(shiftNode),
      strokes: (this.board.strokes || []).map(shiftStroke),
      arrows: (this.board.arrows || []).map(shiftArrow),
      cadShapes: (this.board.cadShapes || []).map(shiftCad)
    };

    const clamp01 = (v) => Math.max(0, Math.min(1, Number(v.toFixed(4))));
    const ports = draft.ports.map((p, idx) => ({
      portId: p.portId || `p_${idx}`,
      kind: p.kind || "in",
      rx: p.kind === "config" ? Number(((p.wx - bounds.minX) / bounds.w).toFixed(4)) : clamp01((p.wx - bounds.minX) / bounds.w),
      ry: p.kind === "config" ? Number(((p.wy - bounds.minY) / bounds.h).toFixed(4)) : clamp01((p.wy - bounds.minY) / bounds.h),
      label: String(p.label || `p${idx + 1}`).trim(),
      labelDx: Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0,
      labelDy: Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18,
      value: p.value !== undefined ? String(p.value) : (p.defaultValue !== undefined ? String(p.defaultValue) : "0"),
      defaultValue: p.defaultValue !== undefined ? String(p.defaultValue) : (p.value !== undefined ? String(p.value) : "0"),
      visible: p.visible === true,
      boundInPortId: p.boundInPortId || "",
      boundOutPortId: p.boundOutPortId || ""
    }));

    const { subflow: savedSf } = this.getSavedSubflowPorts(draft.subflowId);
    const resolvedSubflow = savedSf
      ? {
          subflowId: savedSf.id,
          name: savedSf.name || "Subfluxo",
          innerNodes: JSON.parse(JSON.stringify(savedSf.innerNodes || [])),
          innerArrows: JSON.parse(JSON.stringify(savedSf.innerArrows || [])),
          ...(Array.isArray(savedSf._pinnedOutKeys) && savedSf._pinnedOutKeys.length ? { _pinnedOutKeys: [...savedSf._pinnedOutKeys] } : {})
        }
      : ((draft.subflowId && draft.editingSubflowSnapshot) ? JSON.parse(JSON.stringify(draft.editingSubflowSnapshot)) : null);

    if (draft.editingPlacedNodeId) {
      const targetId = draft.editingPlacedNodeId;
      const nextName = String(draft.name || "Nova Forma").trim() || "Nova Forma";
      this.cancelCustomShapeCreation();
      const placed = this.board?.nodes.find(n => n.id === targetId && n.type === "custom-shape");
      if (placed) {
        this.pushHistory();
        placed.customShapeName = nextName;
        placed.w = bounds.w;
        placed.h = bounds.h;
        placed.customElements = elements;
        placed.customPorts = ports;
        if (resolvedSubflow) {
          placed.innerNodes = JSON.parse(JSON.stringify(resolvedSubflow.innerNodes || []));
          placed.innerArrows = JSON.parse(JSON.stringify(resolvedSubflow.innerArrows || []));
          placed.groupName = resolvedSubflow.name || nextName;
          if (Array.isArray(resolvedSubflow._pinnedOutKeys)) placed._pinnedOutKeys = [...resolvedSubflow._pinnedOutKeys];
          else delete placed._pinnedOutKeys;
          this.computeCppGroupPorts(placed);
        } else {
          delete placed.innerNodes;
          delete placed.innerArrows;
          delete placed._pinnedOutKeys;
          delete placed.groupName;
        }
        this.setSingleSelected("node", placed.id);
        this.syncBoundArrows?.();
        this.scheduleSave();
        this.renderNodesAndSvg();
        this.refreshCppFlowOutputs?.(true);
        if (typeof showToast === "function") showToast(`Forma "${nextName}" atualizada na lousa!`, "success");
      }
      return placed || null;
    }

    const list = this.getCustomShapes();
    const existingIdx = draft.editingShapeId ? list.findIndex(s => s.id === draft.editingShapeId) : -1;
    const existing = existingIdx >= 0 ? list[existingIdx] : null;
    const shapeDef = {
      id: existing ? existing.id : `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(draft.name || "Nova Forma").trim() || "Nova Forma",
      defaultW: bounds.w,
      defaultH: bounds.h,
      defaultColor: existing?.defaultColor || "neutral",
      elements,
      ports,
      iconSvg: this.buildCustomShapeSvg(elements, null, true),
      subflow: resolvedSubflow,
      createdAt: existing?.createdAt || new Date().toISOString(),
      ...(existing ? { updatedAt: new Date().toISOString() } : {})
    };

    if (existingIdx >= 0) {
      list[existingIdx] = shapeDef;
    } else {
      list.push(shapeDef);
    }
    this.setCustomShapes(list);
    this.cancelCustomShapeCreation();
    if (typeof showToast === "function") {
      showToast(existing ? `Forma "${shapeDef.name}" atualizada!` : `Forma "${shapeDef.name}" salva em Minhas Formas!`, "success");
    }
    return shapeDef;
  },


  instantiateCustomShape(shapeDef, worldPos) {
    if (!shapeDef || !this.board) return null;
    const w = Math.round(Number(shapeDef.defaultW) || 180);
    const h = Math.round(Number(shapeDef.defaultH) || 120);
    const node = {
      id: this.genId ? this.genId("node") : `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "custom-shape",
      customShapeId: shapeDef.id,
      customShapeName: shapeDef.name || "Forma",
      x: this.snap ? this.snap(worldPos.x - w / 2) : Math.round(worldPos.x - w / 2),
      y: this.snap ? this.snap(worldPos.y - h / 2) : Math.round(worldPos.y - h / 2),
      w,
      h,
      color: shapeDef.defaultColor || "neutral",
      customElements: JSON.parse(JSON.stringify(shapeDef.elements || { baseW: w, baseH: h, nodes: [], strokes: [], arrows: [] })),
      customPorts: JSON.parse(JSON.stringify(Array.isArray(shapeDef.ports) ? shapeDef.ports : []))
    };

    if (shapeDef.subflow && Array.isArray(shapeDef.subflow.innerNodes)) {
      const innerNodes = JSON.parse(JSON.stringify(shapeDef.subflow.innerNodes));
      const innerArrows = JSON.parse(JSON.stringify(shapeDef.subflow.innerArrows || []));
      const pinnedOutKeys = Array.isArray(shapeDef.subflow._pinnedOutKeys) ? [...shapeDef.subflow._pinnedOutKeys] : null;
      const remap = (nodesList, arrowsList, pinnedKeys) => {
        const idMap = new Map();
        for (const n of nodesList) {
          const oldId = n.id;
          const newId = this.genId ? this.genId("node") : `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          idMap.set(oldId, newId);
          n.id = newId;
          if (n.type === "cpp-group" && Array.isArray(n.innerNodes)) {
            remap(n.innerNodes, n.innerArrows || [], n._pinnedOutKeys);
          }
        }
        for (const a of arrowsList) {
          a.id = this.genId ? this.genId("arr") : `arr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          if (a.startBind?.nodeId && idMap.has(a.startBind.nodeId)) a.startBind.nodeId = idMap.get(a.startBind.nodeId);
          if (a.endBind?.nodeId && idMap.has(a.endBind.nodeId)) a.endBind.nodeId = idMap.get(a.endBind.nodeId);
        }
        if (Array.isArray(pinnedKeys)) {
          for (let i = 0; i < pinnedKeys.length; i++) {
            const [nid, pid] = String(pinnedKeys[i]).split(":");
            if (idMap.has(nid)) pinnedKeys[i] = `${idMap.get(nid)}:${pid}`;
          }
        }
      };
      remap(innerNodes, innerArrows, pinnedOutKeys);
      node.innerNodes = innerNodes;
      node.innerArrows = innerArrows;
      node.groupName = shapeDef.subflow.name || shapeDef.name || "Subfluxo";
      if (pinnedOutKeys?.length) node._pinnedOutKeys = pinnedOutKeys;
      this.computeCppGroupPorts(node);
    }

    this.board.nodes.push(node);
    this.setSingleSelected("node", node.id);
    this.editingNodeId = null;
    return node;
  }
});
