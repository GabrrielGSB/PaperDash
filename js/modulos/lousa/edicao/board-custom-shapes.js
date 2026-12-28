// PaperDash BoardEditor - board-custom-shapes.js
Object.assign(BoardEditor, {
  CUSTOM_SHAPES_STORAGE_KEY: "paperdash_custom_shapes_v1",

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
      prevSelected: [...(this.selectedItems || [])]
    };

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

  setCustomShapePortMode(mode) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    draft.portMode = draft.portMode === mode ? null : mode;
    this.renderCustomShapeDraftUI();
    this.renderCustomShapeFrameOverlay();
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

  setCustomShapePortBinding(portId, dir, targetSubPortId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    if (dir === "in") p.boundInPortId = targetSubPortId || "";
    else p.boundOutPortId = targetSubPortId || "";
  },

  setCustomShapePortKind(portId, nextKind) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    const p = draft.ports.find(item => item.portId === portId);
    if (!p || !["in", "out", "inout", "config"].includes(nextKind)) return;
    p.kind = nextKind;
    if (nextKind === "in" || nextKind === "config") p.boundOutPortId = "";
    if (nextKind === "out") p.boundInPortId = "";
    if (nextKind === "config" && p.value === undefined) {
      p.value = "0";
      p.defaultValue = "0";
      p.visible = false;
    }
    document.getElementById("board-custom-shape-port-popover")?.remove();
    this.renderCustomShapeFrameOverlay();
    this.renderCustomShapeSubflowPanel();
  },

  setCustomShapeDraftPortValue(portId, val) {
    const p = this._customShapeDraft?.ports.find(item => item.portId === portId);
    if (!p) return;
    p.value = String(val ?? "");
    p.defaultValue = p.value;
  },

  renameCustomShapePort(portId, nextLabel) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    p.label = String(nextLabel || "").trim() || portId;
    this.renderCustomShapeFrameOverlay();
    this.renderCustomShapeSubflowPanel();
  },

  removeCustomShapePort(portId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    draft.ports = draft.ports.filter(item => item.portId !== portId);
    document.getElementById("board-custom-shape-port-popover")?.remove();
    this.renderCustomShapeFrameOverlay();
    this.renderCustomShapeSubflowPanel();
  },

  openCustomShapePortPopover(portId, clientX, clientY) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    document.getElementById("board-custom-shape-port-popover")?.remove();
    const pop = document.createElement("div");
    pop.id = "board-custom-shape-port-popover";
    const left = Math.max(8, Math.min(window.innerWidth - 230, Math.round(clientX + 8)));
    const top = Math.max(8, Math.min(window.innerHeight - 170, Math.round(clientY + 8)));
    pop.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:135; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:10px; box-shadow:0 16px 36px rgba(2,6,23,0.55); width:215px; display:flex; flex-direction:column; gap:8px;`;
    pop.setAttribute("onpointerdown", "event.stopPropagation()");
    pop.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <span style="font-size:11px; font-weight:700; color:#e2e8f0;">Editar Porta (${escapeHtml(p.portId)})</span>
        <button type="button" onclick="document.getElementById('board-custom-shape-port-popover')?.remove()"
          style="background:transparent; color:#94a3b8; border:none; cursor:pointer; font-size:13px;">✕</button>
      </div>
      <input type="text" value="${escapeHtml(p.label || p.portId)}" placeholder="Nome da porta"
        oninput="BoardEditor.renameCustomShapePort('${p.portId}', this.value)"
        onkeydown="if(event.key==='Enter'){document.getElementById('board-custom-shape-port-popover')?.remove();}"
        style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:7px; padding:5px 8px; font-size:11.5px; font-weight:600; outline:none;" />
      <select onchange="BoardEditor.setCustomShapePortKind('${p.portId}', this.value)"
        style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:7px; padding:5px 8px; font-size:11.5px; font-weight:600;">
        <option value="in" ${p.kind === "in" ? "selected" : ""}>Entrada (in)</option>
        <option value="out" ${p.kind === "out" ? "selected" : ""}>Saída (out)</option>
        <option value="inout" ${p.kind === "inout" ? "selected" : ""}>Entrada / Saída (inout)</option>
        <option value="config" ${p.kind === "config" ? "selected" : ""}>Configuração (invisível)</option>
      </select>
      ${p.kind === "config" ? `
        <input type="text" value="${escapeHtml(p.defaultValue ?? p.value ?? "0")}" placeholder="Valor padrão (ex: 0, 3.5, true)"
          oninput="BoardEditor.setCustomShapeDraftPortValue('${p.portId}', this.value)"
          style="width:100%; background:#020617; color:#fbbf24; border:1px solid #334155; border-radius:7px; padding:5px 8px; font-size:11.5px; font-family:ui-monospace,monospace; font-weight:600; outline:none;" />
      ` : ""}
      <button type="button" onclick="BoardEditor.removeCustomShapePort('${p.portId}')"
        style="width:100%; background:#7f1d1d; color:#fecaca; border:none; border-radius:7px; padding:5px 8px; font-size:11.5px; font-weight:600; cursor:pointer;">
        Remover porta
      </button>
    `;
    document.body.appendChild(pop);
    const onOut = (ev) => {
      if (!ev.target.closest("#board-custom-shape-port-popover")) {
        document.getElementById("board-custom-shape-port-popover")?.remove();
        window.removeEventListener("pointerdown", onOut, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOut, true), 0);
  },

  snapCustomShapePortCoords(rawWx, rawWy) {
    const draft = this._customShapeDraft;
    if (!draft || !this.board) return { wx: rawWx, wy: rawWy, snapKind: null };
    const zoom = this.board?.viewport?.zoom || 1;
    const cornerTol = 14 / zoom;
    const edgeTol = 18 / zoom;

    const corners = [];
    const segments = [];
    const ellipses = [];

    const addPoly = (pts, closed = true) => {
      for (let i = 0; i < pts.length; i++) {
        corners.push(pts[i]);
        if (i + 1 < pts.length) segments.push([pts[i], pts[i + 1]]);
      }
      if (closed && pts.length > 2) {
        segments.push([pts[pts.length - 1], pts[0]]);
      }
    };

    for (const n of (this.board.nodes || [])) {
      const x = Number(n.x) || 0;
      const y = Number(n.y) || 0;
      const w = Number(n.w) || 80;
      const h = Number(n.h) || 50;
      if (n.type === "diamond") {
        addPoly([[x + w * 0.5, y + h * 0.02], [x + w * 0.98, y + h * 0.5], [x + w * 0.5, y + h * 0.98], [x + w * 0.02, y + h * 0.5]]);
      } else if (n.type === "parallelogram") {
        addPoly([[x + w * 0.16, y + h * 0.02], [x + w * 0.98, y + h * 0.02], [x + w * 0.84, y + h * 0.98], [x + w * 0.02, y + h * 0.98]]);
      } else if (n.type === "hexagon") {
        addPoly([[x + w * 0.14, y + h * 0.02], [x + w * 0.86, y + h * 0.02], [x + w * 0.98, y + h * 0.5], [x + w * 0.86, y + h * 0.98], [x + w * 0.14, y + h * 0.98], [x + w * 0.02, y + h * 0.5]]);
      } else if (n.type === "ellipse") {
        const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
        corners.push([cx, y], [x + w, cy], [cx, y + h], [x, cy]);
        ellipses.push({ cx, cy, rx, ry });
      } else {
        addPoly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
      }
    }

    for (const s of (this.board.strokes || [])) {
      const pts = s.points || [];
      if (pts.length >= 2) {
        corners.push(pts[0], pts[pts.length - 1]);
        for (let i = 0; i + 1 < pts.length; i++) {
          segments.push([pts[i], pts[i + 1]]);
        }
      }
    }

    for (const a of (this.board.arrows || [])) {
      const pts = [[a.x1, a.y1], ...(a.waypoints || []).map(p => [p.x, p.y]), [a.x2, a.y2]];
      addPoly(pts, false);
    }

    for (const c of (this.board.cadShapes || [])) {
      if (c.cadKind === "circle") {
        const r = Math.abs(Number(c.r) || 0);
        corners.push([c.cx, c.cy], [c.cx + r, c.cy], [c.cx - r, c.cy], [c.cx, c.cy + r], [c.cx, c.cy - r]);
        ellipses.push({ cx: c.cx, cy: c.cy, rx: r, ry: r });
      } else if (c.cadKind === "arc") {
        corners.push([c.x1, c.y1], [c.x2, c.y2]);
        if (c.cx !== undefined && !c.collinear) corners.push([c.cx, c.cy]);
        const arcPts = this.sampleCadArcPoints?.(c, 24) || [];
        addPoly(arcPts, false);
      } else {
        if (c.cadKind === "rect") {
          corners.push([(c.x || 0) + (c.w || 0) / 2, (c.y || 0) + (c.h || 0) / 2]);
        } else if (c.cadKind === "polygon" && c.cx !== undefined) {
          corners.push([c.cx, c.cy]);
        }
        const segs = this.getCadShapeSegments?.(c) || [];
        for (const [x1, y1, x2, y2] of segs) {
          corners.push([x1, y1], [x2, y2]);
          segments.push([[x1, y1], [x2, y2]]);
        }
      }
    }

    // 1. Prioriza quinas (corners)
    let bestCorner = null;
    let bestCornerDist = cornerTol;
    for (const [cx, cy] of corners) {
      const d = Math.hypot(rawWx - cx, rawWy - cy);
      if (d <= bestCornerDist) {
        bestCornerDist = d;
        bestCorner = { wx: cx, wy: cy };
      }
    }
    if (bestCorner) {
      return { wx: Math.round(bestCorner.wx * 10) / 10, wy: Math.round(bestCorner.wy * 10) / 10, snapKind: "corner" };
    }

    // 2. Desliza sobre bordas (segmentos e elipses)
    let bestEdge = null;
    let bestEdgeDist = edgeTol;
    for (const [p1, p2] of segments) {
      const vx = p2[0] - p1[0];
      const vy = p2[1] - p1[1];
      const len2 = vx * vx + vy * vy;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((rawWx - p1[0]) * vx + (rawWy - p1[1]) * vy) / len2));
      const px = p1[0] + t * vx;
      const py = p1[1] + t * vy;
      const d = Math.hypot(rawWx - px, rawWy - py);
      if (d <= bestEdgeDist) {
        bestEdgeDist = d;
        bestEdge = { wx: px, wy: py };
      }
    }
    for (const el of ellipses) {
      if (el.rx < 1 || el.ry < 1) continue;
      const ang = Math.atan2((rawWy - el.cy) / el.ry, (rawWx - el.cx) / el.rx);
      const px = el.cx + el.rx * Math.cos(ang);
      const py = el.cy + el.ry * Math.sin(ang);
      const d = Math.hypot(rawWx - px, rawWy - py);
      if (d <= bestEdgeDist) {
        bestEdgeDist = d;
        bestEdge = { wx: px, wy: py };
      }
    }
    if (bestEdge) {
      return { wx: Math.round(bestEdge.wx * 10) / 10, wy: Math.round(bestEdge.wy * 10) / 10, snapKind: "edge" };
    }

    return { wx: Math.round(rawWx * 10) / 10, wy: Math.round(rawWy * 10) / 10, snapKind: null };
  },

  placeCustomShapePortAtClient(e) {
    const draft = this._customShapeDraft;
    if (!draft || !draft.portMode) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const wp = this.screenToWorld(e.clientX, e.clientY);
    const f = draft.frame;
    const clampedX = Math.max(f.x, Math.min(f.x + f.w, wp.x));
    const clampedY = Math.max(f.y, Math.min(f.y + f.h, wp.y));
    const kind = draft.portMode;
    const snapped = kind === "config"
      ? { wx: Math.round(clampedX * 10) / 10, wy: Math.round(clampedY * 10) / 10, snapKind: null }
      : this.snapCustomShapePortCoords(clampedX, clampedY);
    const wx = Math.max(f.x, Math.min(f.x + f.w, snapped.wx));
    const wy = Math.max(f.y, Math.min(f.y + f.h, snapped.wy));
    const idx = draft.ports.length;
    const prefix = kind === "in" ? "E" : (kind === "out" ? "S" : (kind === "config" ? "Cfg" : "E/S"));
    draft.ports.push({
      portId: `p_${idx}_${Date.now().toString(36).slice(-3)}`,
      kind,
      wx,
      wy,
      snapKind: snapped.snapKind,
      label: `${prefix}${idx + 1}`,
      labelDx: 0,
      labelDy: -18,
      value: "0",
      defaultValue: "0",
      visible: false,
      boundInPortId: "",
      boundOutPortId: ""
    });
    this.renderCustomShapeFrameOverlay();
    this.renderCustomShapeSubflowPanel();
  },

  startCustomShapePortDrag(e, portId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    const onMove = (ev) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 4) moved = true;
      if (!moved) return;
      const wp = this.screenToWorld(ev.clientX, ev.clientY);
      const f = draft.frame;
      const clampedX = Math.max(f.x, Math.min(f.x + f.w, wp.x));
      const clampedY = Math.max(f.y, Math.min(f.y + f.h, wp.y));
      const snapped = p.kind === "config"
        ? { wx: Math.round(clampedX * 10) / 10, wy: Math.round(clampedY * 10) / 10, snapKind: null }
        : this.snapCustomShapePortCoords(clampedX, clampedY);
      p.wx = Math.max(f.x, Math.min(f.x + f.w, snapped.wx));
      p.wy = Math.max(f.y, Math.min(f.y + f.h, snapped.wy));
      p.snapKind = snapped.snapKind;
      this.renderCustomShapeFrameOverlay();
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      if (!moved) {
        this.openCustomShapePortPopover(portId, ev.clientX, ev.clientY);
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  },

  startCustomShapePortLabelDrag(e, portId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origDx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
    const origDy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
    const zoom = this.board?.viewport?.zoom || 1;
    let moved = false;
    const onMove = (ev) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 4) moved = true;
      if (!moved) return;
      p.labelDx = Math.round(origDx + (ev.clientX - startX) / zoom);
      p.labelDy = Math.round(origDy + (ev.clientY - startY) / zoom);
      this.renderCustomShapeFrameOverlay();
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      if (!moved) {
        this.openCustomShapePortPopover(portId, ev.clientX, ev.clientY);
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  },

  startCustomShapeFrameResize(e, dir) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const orig = { ...draft.frame };
    const startX = e.clientX;
    const startY = e.clientY;
    const zoom = this.board?.viewport?.zoom || 1;
    const minW = 100;
    const minH = 80;
    const onMove = (ev) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      let { x, y, w, h } = orig;
      if (dir.includes("e")) w = Math.max(minW, orig.w + dx);
      if (dir.includes("s")) h = Math.max(minH, orig.h + dy);
      if (dir.includes("w")) {
        const right = orig.x + orig.w;
        x = Math.min(right - minW, orig.x + dx);
        w = right - x;
      }
      if (dir.includes("n")) {
        const bottom = orig.y + orig.h;
        y = Math.min(bottom - minH, orig.y + dy);
        h = bottom - y;
      }
      draft.frame = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      this.renderCustomShapeFrameOverlay();
      this.checkCustomShapeBounds();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      this.checkCustomShapeBounds();
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  },

  startCustomShapePortLabelDrag(e, portId) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const p = draft.ports.find(item => item.portId === portId);
    if (!p) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origDx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
    const origDy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
    const zoom = this.board?.viewport?.zoom || 1;
    let moved = false;
    const onMove = (ev) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 4) moved = true;
      if (!moved) return;
      p.labelDx = Math.round(origDx + (ev.clientX - startX) / zoom);
      p.labelDy = Math.round(origDy + (ev.clientY - startY) / zoom);
      this.renderCustomShapeFrameOverlay();
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      if (!moved) {
        this.openCustomShapePortPopover(portId, ev.clientX, ev.clientY);
      }
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  },

  checkCustomShapeBounds() {
    const draft = this._customShapeDraft;
    if (!draft || !this.board) return true;
    const f = draft.frame;
    const tol = 1.5;
    let outOfBounds = false;
    const ptOutside = (px, py) => px < f.x - tol || px > f.x + f.w + tol || py < f.y - tol || py > f.y + f.h + tol;

    for (const n of (this.board.nodes || [])) {
      if (this.getNodeCorners(n).some(([px, py]) => ptOutside(px, py))) {
        outOfBounds = true;
        break;
      }
    }
    if (!outOfBounds) {
      for (const s of (this.board.strokes || [])) {
        for (const [px, py] of (s.points || [])) {
          if (ptOutside(px, py)) { outOfBounds = true; break; }
        }
        if (outOfBounds) break;
      }
    }
    if (!outOfBounds) {
      for (const a of (this.board.arrows || [])) {
        if (ptOutside(a.x1, a.y1) || ptOutside(a.x2, a.y2)) { outOfBounds = true; break; }
        for (const wp of (a.waypoints || [])) {
          if (ptOutside(wp.x, wp.y)) { outOfBounds = true; break; }
        }
        for (const cp of (a.curvePoints || [])) {
          if (ptOutside(cp.x, cp.y)) { outOfBounds = true; break; }
        }
        if (outOfBounds) break;
      }
    }
    if (!outOfBounds) {
      for (const c of (this.board.cadShapes || [])) {
        const b = this.getCadShapeBox?.(c);
        if (b && (b.minX < f.x - tol || b.maxX > f.x + f.w + tol || b.minY < f.y - tol || b.maxY > f.y + f.h + tol)) {
          outOfBounds = true;
          break;
        }
      }
    }

    draft.oob = outOfBounds;
    const frameEl = document.getElementById("board-custom-shape-frame");
    if (frameEl) {
      frameEl.style.outlineColor = outOfBounds ? "#ef4444" : "#6366f1";
      frameEl.style.outlineStyle = outOfBounds ? "solid" : "dashed";
    }

    const existingAlert = document.getElementById("board-custom-shape-oob-alert");
    if (outOfBounds) {
      if (!existingAlert) {
        const host = document.getElementById("toast-container") || document.body;
        const alertEl = document.createElement("div");
        alertEl.id = "board-custom-shape-oob-alert";
        alertEl.style.cssText = host.id === "toast-container"
          ? "pointer-events:auto; background:#dc2626; color:#ffffff; border:1px solid #fecaca; border-radius:12px; padding:10px 14px; font-size:12.5px; font-weight:700; box-shadow:0 12px 30px rgba(220,38,38,0.38); text-align:center;"
          : "position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:160; pointer-events:auto; background:#dc2626; color:#ffffff; border:1px solid #fecaca; border-radius:12px; padding:10px 14px; font-size:12.5px; font-weight:700; box-shadow:0 12px 30px rgba(220,38,38,0.38); text-align:center;";
        alertEl.textContent = "Elemento fora da região delimitada! Mova ou apague itens fora da borda para salvar.";
        host.appendChild(alertEl);
      }
    } else {
      existingAlert?.remove();
    }

    const saveBtn = document.getElementById("custom-shape-save-btn");
    const hasContent = (this.board.nodes.length + this.board.strokes.length + this.board.arrows.length + (this.board.cadShapes?.length || 0)) > 0;
    if (saveBtn) {
      saveBtn.disabled = outOfBounds || !hasContent;
      saveBtn.style.opacity = (outOfBounds || !hasContent) ? "0.45" : "1";
      saveBtn.style.cursor = (outOfBounds || !hasContent) ? "not-allowed" : "pointer";
    }
    return !outOfBounds;
  },

  renderCustomShapeFrameOverlay() {
    const draft = this._customShapeDraft;
    const world = document.getElementById("board-world");
    if (!draft || !world) {
      document.getElementById("board-custom-shape-frame")?.remove();
      return;
    }
    let frameEl = document.getElementById("board-custom-shape-frame");
    if (!frameEl) {
      frameEl = document.createElement("div");
      frameEl.id = "board-custom-shape-frame";
      world.appendChild(frameEl);
    }
    const f = draft.frame;
    frameEl.style.cssText = `position:absolute; left:${f.x}px; top:${f.y}px; width:${f.w}px; height:${f.h}px; border:none; outline:2px ${draft.oob ? "solid #ef4444" : "dashed #6366f1"}; outline-offset:-2px; border-radius:10px; background:rgba(99,102,241,0.03); pointer-events:none; z-index:15; box-sizing:border-box;`;

    const handlesHtml = this.RESIZE_HANDLES.map(h => `
      <div data-custom-frame-handle="${h.dir}"
        onpointerdown="BoardEditor.startCustomShapeFrameResize(event, '${h.dir}')"
        style="${h.style} pointer-events:auto; background:#6366f1; border-color:#ffffff;"
        class="board-resize-handle"></div>
    `).join("");

    const portsHtml = draft.ports.map(p => {
      const px = Number((p.wx - f.x).toFixed(2));
      const py = Number((p.wy - f.y).toFixed(2));
      const ldx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
      const ldy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
      const bg = p.kind === "in"
        ? "#0284c7"
        : (p.kind === "out"
          ? "#16a34a"
          : (p.kind === "config"
            ? "#d97706"
            : "linear-gradient(90deg, #0284c7 50%, #16a34a 50%)"));
      const dotBorder = p.kind === "config" ? "2px dashed #fef3c7" : "2px solid #ffffff";
      return `
        <div data-custom-port-idx="${p.portId}"
          onpointerdown="BoardEditor.startCustomShapePortDrag(event, '${p.portId}')"
          title="${escapeHtml(p.label)} (${p.kind}) — arraste para mover, clique para editar"
          style="position:absolute; left:${px}px; top:${py}px; transform:translate(-50%,-50%); pointer-events:auto; cursor:grab; z-index:25;">
          <span style="width:14px; height:14px; border-radius:9999px; background:${bg}; border:${dotBorder}; box-shadow:0 2px 6px rgba(2,6,23,0.45); display:flex; align-items:center; justify-content:center; font-size:8px; color:#ffffff; font-weight:800;">${p.kind === "config" ? "⚙" : ""}</span>
        </div>
        <div data-custom-port-label="${p.portId}"
          onpointerdown="BoardEditor.startCustomShapePortLabelDrag(event, '${p.portId}')"
          title="Arraste para posicionar o texto da porta ou clique para editar"
          style="position:absolute; left:${px + ldx}px; top:${py + ldy}px; transform:translate(-50%,-50%); pointer-events:auto; cursor:move; z-index:26; background:#0f172a; color:#f8fafc; padding:1px 6px; border-radius:5px; font-size:10px; font-weight:700; white-space:nowrap; box-shadow:0 2px 6px rgba(2,6,23,0.35); border:1px solid rgba(148,163,184,0.35);">
          ${escapeHtml(p.label)}
        </div>
      `;
    }).join("");

    const clickOverlayHtml = draft.portMode ? `
      <div data-custom-port-overlay="1"
        onpointerdown="BoardEditor.placeCustomShapePortAtClient(event)"
        style="position:absolute; inset:-14px; pointer-events:auto; cursor:crosshair; z-index:20;"></div>
    ` : "";

    frameEl.innerHTML = `
      <button type="button"
        onpointerdown="event.stopPropagation()"
        onclick="event.stopPropagation(); BoardEditor.cancelCustomShapeCreation()"
        title="Cancelar criação de forma"
        style="position:absolute; top:-34px; right:0; width:26px; height:26px; border-radius:9999px; border:none; background:#dc2626; color:#ffffff; font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center; cursor:pointer; pointer-events:auto; box-shadow:0 4px 12px rgba(220,38,38,0.4);">
        ✕
      </button>
      ${clickOverlayHtml}
      ${handlesHtml}
      ${portsHtml}
    `;
  },

  renderCustomShapeSubflowPanel() {
    const draft = this._customShapeDraft;
    const host = document.getElementById("board-viewport") || document.body;
    if (!draft || !host) {
      document.getElementById("board-custom-shape-subflow-panel")?.remove();
      return;
    }
    let panel = document.getElementById("board-custom-shape-subflow-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "board-custom-shape-subflow-panel";
      panel.setAttribute("onpointerdown", "event.stopPropagation()");
      panel.setAttribute("onwheel", "event.stopPropagation()");
      panel.style.cssText = "position:absolute; top:12px; right:12px; z-index:45; width:264px; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:10px; box-shadow:0 14px 32px rgba(2,6,23,0.45); color:#f8fafc; display:flex; flex-direction:column; gap:8px;";
      host.appendChild(panel);
    }

    const savedSubflows = this.getSavedSubflows?.() || [];
    const snapInSaved = draft.editingSubflowSnapshot && savedSubflows.some(s => s.id === draft.subflowId);
    const optionsHtml = [
      `<option value="" ${!draft.subflowId ? "selected" : ""}>Subfluxo associado</option>`,
      ...(draft.editingSubflowSnapshot && draft.subflowId && !snapInSaved
        ? [`<option value="${escapeHtml(draft.subflowId)}" selected>${escapeHtml(draft.editingSubflowSnapshot.name || "Subfluxo salvo")}</option>`]
        : []),
      ...savedSubflows.map(sf => `<option value="${sf.id}" ${draft.subflowId === sf.id ? "selected" : ""}>${escapeHtml(sf.name || "Subfluxo")}</option>`)
    ].join("");

    let mappingHtml = "";
    if (draft.subflowId) {
      if (!draft.ports.length) {
        mappingHtml = `<div style="font-size:11px; color:#94a3b8; font-style:italic;">Posicione portas na forma para associar ao subfluxo.</div>`;
      } else {
        const expIns = draft.subflowExposedInputs || [];
        const expOuts = draft.subflowExposedOutputs || [];
        mappingHtml = `<div style="display:flex; flex-direction:column; gap:6px; max-height:190px; overflow:auto; border-top:1px solid #1e293b; padding-top:6px;">
          ${draft.ports.map(p => {
            const needIn = p.kind === "in" || p.kind === "inout" || p.kind === "config";
            const needOut = p.kind === "out" || p.kind === "inout";
            const inSel = needIn ? `
              <select onchange="BoardEditor.setCustomShapePortBinding('${p.portId}', 'in', this.value)"
                style="flex:1; min-width:0; background:#020617; color:#7dd3fc; border:1px solid #334155; border-radius:6px; padding:3px 6px; font-size:11px;">
                <option value="">Entrada subfluxo...</option>
                ${expIns.map(ei => `<option value="${ei.portId}" ${p.boundInPortId === ei.portId ? "selected" : ""}>in: ${escapeHtml(ei.label)}</option>`).join("")}
              </select>` : "";
            const outSel = needOut ? `
              <select onchange="BoardEditor.setCustomShapePortBinding('${p.portId}', 'out', this.value)"
                style="flex:1; min-width:0; background:#020617; color:#86efac; border:1px solid #334155; border-radius:6px; padding:3px 6px; font-size:11px;">
                <option value="">Saída subfluxo...</option>
                ${expOuts.map(eo => `<option value="${eo.portId}" ${p.boundOutPortId === eo.portId ? "selected" : ""}>out: ${escapeHtml(eo.label)}</option>`).join("")}
              </select>` : "";
            return `
              <div style="display:flex; flex-direction:column; gap:4px; background:#020617; padding:6px 8px; border-radius:8px; border:1px solid #1e293b;">
                <div style="font-size:11px; font-weight:700; color:#e2e8f0;">${escapeHtml(p.label)} <span style="color:#94a3b8; font-weight:500;">(${p.kind})</span></div>
                <div style="display:flex; gap:4px;">${inSel}${outSel}</div>
              </div>
            `;
          }).join("")}
        </div>`;
      }
    }

    panel.innerHTML = `
      <select id="custom-shape-subflow-select" onchange="BoardEditor.onCustomShapeSubflowChange(this.value)"
        style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:7px 10px; font-size:12px; font-weight:600; outline:none;">
        ${optionsHtml}
      </select>
      ${mappingHtml}
    `;
  },

  renderCustomShapeDraftUI() {
    const draft = this._customShapeDraft;
    const host = document.getElementById("board-viewport") || document.body;
    if (!draft || !host) {
      document.getElementById("board-custom-shape-toolbar")?.remove();
      document.getElementById("board-custom-shape-subflow-panel")?.remove();
      document.getElementById("board-custom-shape-frame")?.remove();
      return;
    }

    let bar = document.getElementById("board-custom-shape-toolbar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "board-custom-shape-toolbar";
      bar.setAttribute("onpointerdown", "event.stopPropagation()");
      bar.setAttribute("onwheel", "event.stopPropagation()");
      bar.style.cssText = "position:absolute; top:12px; left:12px; z-index:45; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:6px 8px; box-shadow:0 14px 32px rgba(2,6,23,0.45); display:flex; flex-wrap:wrap; align-items:center; gap:6px;";
      host.appendChild(bar);
    }

    const modeBtn = (mode, label, colorHex) => {
      const active = draft.portMode === mode;
      return `
        <button type="button" onclick="BoardEditor.setCustomShapePortMode('${mode}')"
          style="padding:6px 10px; border-radius:8px; border:1px solid ${active ? colorHex : "#334155"}; background:${active ? colorHex : "#1e293b"}; color:#ffffff; font-size:11.5px; font-weight:600; cursor:pointer;">
          ${label}
        </button>
      `;
    };

    const hasContent = (this.board.nodes.length + this.board.strokes.length + this.board.arrows.length) > 0;
    const canSave = !draft.oob && hasContent;
    bar.innerHTML = `
      <input id="custom-shape-name-input" type="text" value="${escapeHtml(draft.name)}"
        oninput="BoardEditor.setCustomShapeName(this.value)" placeholder="Nome da forma"
        style="width:140px; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:5px 8px; font-size:12px; font-weight:600; outline:none;" />
      ${modeBtn("in", "+ Porta Entrada", "#0284c7")}
      ${modeBtn("out", "+ Porta Saída", "#16a34a")}
      ${modeBtn("inout", "+ Porta Ent/Saída", "#4f46e5")}
      ${modeBtn("config", "+ Porta Config", "#d97706")}
      <button id="custom-shape-save-btn" type="button" onclick="BoardEditor.finishCustomShapeCreation()" ${canSave ? "" : "disabled"}
        style="padding:6px 12px; border-radius:8px; border:none; background:#16a34a; color:#ffffff; font-size:11.5px; font-weight:700; opacity:${canSave ? "1" : "0.45"}; cursor:${canSave ? "pointer" : "not-allowed"};">
        ✓ Concluir Forma
      </button>
    `;

    this.renderCustomShapeFrameOverlay();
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

  buildCustomShapeSvg(elements, overrideColorKey = null, forIcon = false) {
    if (!elements) return "";
    const baseW = Math.max(24, Number(elements.baseW) || 120);
    const baseH = Math.max(24, Number(elements.baseH) || 80);
    const useOverride = !!(overrideColorKey && overrideColorKey !== "neutral");
    const overridePal = useOverride ? this.resolveNodePalette(overrideColorKey) : null;

    const nodesSvg = (elements.nodes || []).map(n => {
      const pal = useOverride ? overridePal : this.resolveNodePalette(n.color || "neutral");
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
      } else if (n.type === "custom-shape" && n.customElements) {
        const inner = this.buildCustomShapeSvg(n.customElements, useOverride ? overrideColorKey : n.color, forIcon);
        geom = `<g transform="translate(${x}, ${y}) scale(${(w / Math.max(1, n.customElements.baseW)).toFixed(4)}, ${(h / Math.max(1, n.customElements.baseH)).toFixed(4)})">${inner.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
      } else {
        const r = n.type === "postit" ? 6 : 12;
        geom = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${fillOp} stroke="${stroke}" stroke-width="${sw}"${dash} vector-effect="non-scaling-stroke" />`;
      }
      const txt = (!forIcon && n.text && String(n.text).trim())
        ? `<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central" fill="${pal.text}" font-size="${n.fontSize || 13}" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeHtml(String(n.text).trim().split("\n")[0])}</text>`
        : "";
      if (n.effect3d && !forIcon) geom = `<g style="filter:${this.filter3d(n)}">${geom}</g>`;
      return n.angle ? `<g transform="rotate(${n.angle} ${x + w / 2} ${y + h / 2})">${geom}${txt}</g>` : geom + txt;
    }).join("");

    const strokesSvg = (elements.strokes || []).map(s => {
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(s.colorId);
      const d = this.buildSmoothPath(s.points || []);
      const sw = forIcon ? Math.max(Number(s.width) || 3, Math.max(baseW, baseH) / 14) : (s.width || 3);
      if (!forIcon) return this.penMarkup(s, hex);
      return `<path d="${d}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
    }).join("");

    const arrowsSvg = (elements.arrows || []).map(a => {
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(a.colorId || "ink");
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
      const hex = useOverride ? overridePal.border : this.resolveStrokeHex(c.colorId || "ink");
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
  },

  inferCustomShapeConfigLiteral(rawValue) {
    const s = String(rawValue ?? "").trim();
    if (!s) return { cppType: "int", cppExpr: "0", previewValue: "0" };
    const low = s.toLowerCase();
    if (low === "true" || low === "false") {
      return { cppType: "bool", cppExpr: low, previewValue: low };
    }
    if (/^[+-]?\d+$/.test(s)) {
      return { cppType: "int", cppExpr: s, previewValue: s };
    }
    if (/^[+-]?(?:\d+\.\d*|\.\d+|\d+(?:\.\d+)?[eE][+-]?\d+)$/.test(s)) {
      let norm = s;
      if (norm.startsWith(".")) norm = "0" + norm;
      else if (norm.startsWith("-.")) norm = "-0" + norm.slice(1);
      else if (norm.startsWith("+.")) norm = "+0" + norm.slice(1);
      if (norm.endsWith(".")) norm += "0";
      return { cppType: "double", cppExpr: norm, previewValue: norm };
    }
    let unquoted = s;
    if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
      unquoted = s.slice(1, -1);
    }
    const lit = this.toCppStringLiteral ? this.toCppStringLiteral(unquoted) : JSON.stringify(unquoted);
    return { cppType: "string", cppExpr: `std::string(${lit})`, previewValue: JSON.stringify(unquoted) };
  },

  buildCustomShapePortsHTML(node) {
    const ports = Array.isArray(node.customPorts) ? node.customPorts : [];
    const showLabels = node.hidePortLabels !== true;
    return ports.map(p => {
      const leftPct = ((p.rx ?? 0) * 100).toFixed(3);
      const topPct = ((p.ry ?? 0.5) * 100).toFixed(3);
      const ldx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
      const ldy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
      const lblText = String(p.label || p.portId || "").trim();

      if (p.kind === "config") {
        if (p.visible !== true) return "";
        const val = String(p.value ?? p.defaultValue ?? "0");
        const inf = this.inferCustomShapeConfigLiteral(val);
        return `
          <div data-custom-config-input-wrap="${p.portId}"
            onpointerdown="event.stopPropagation()"
            onclick="event.stopPropagation()"
            style="position:absolute; left:${leftPct}%; top:${topPct}%; transform:translate(-50%,-50%); z-index:26; display:inline-flex; align-items:center; gap:3px; background:#0f172a; border:1px solid #d97706; border-radius:7px; padding:2px 5px; box-shadow:0 3px 10px rgba(2,6,23,0.4);">
            ${showLabels && lblText ? `<span data-custom-port-node-label="${p.portId}" style="position:absolute; left:calc(50% + ${ldx}px); top:calc(50% + ${ldy}px); transform:translate(-50%,-50%); pointer-events:none; background:#0f172a; color:#fde68a; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700; white-space:nowrap; box-shadow:0 1px 4px rgba(2,6,23,0.35);">${escapeHtml(lblText)}</span>` : ""}
            <input type="text" data-custom-config-inline="${node.id}:${p.portId}" value="${escapeHtml(val)}"
              oninput="BoardEditor.onCustomShapeInlineConfigInput('${node.id}', '${p.portId}', this.value)"
              onkeydown="event.stopPropagation()"
              style="width:54px; background:#020617; color:#fef3c7; border:1px solid #334155; border-radius:4px; padding:1px 4px; font-family:ui-monospace,monospace; font-size:10.5px; font-weight:700; outline:none; text-align:center;" />
            <span data-custom-config-type="${node.id}:${p.portId}" style="font-size:9px; font-weight:700; color:#fbbf24; font-family:ui-monospace,monospace;">${escapeHtml(inf.cppType)}</span>
          </div>
        `;
      }

      const dotStyle = p.kind === "in"
        ? "background:#0284c7;"
        : (p.kind === "out"
          ? "background:#16a34a;"
          : "background:linear-gradient(90deg, #0284c7 50%, #16a34a 50%);");
      const kindCls = p.kind === "out" ? "cpp-port-pin-out" : "cpp-port-pin-in";
      const kindLbl = p.kind === "in" ? "Entrada" : (p.kind === "out" ? "Saída" : "Entrada/Saída");
      return `
        <div data-cpp-port="${p.portId}" title="${escapeHtml(kindLbl)}: ${escapeHtml(lblText)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${p.portId}')"
          style="left:${leftPct}%; top:${topPct}%; right:auto; transform:translate(-50%,-50%);"
          class="cpp-port-pin ${kindCls}">
          <span class="cpp-port-dot" style="${dotStyle}"></span>
          ${showLabels && lblText ? `<span data-custom-port-node-label="${p.portId}" style="position:absolute; left:calc(50% + ${ldx}px); top:calc(50% + ${ldy}px); transform:translate(-50%,-50%); pointer-events:none; background:#0f172a; color:#f8fafc; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700; white-space:nowrap; box-shadow:0 1px 4px rgba(2,6,23,0.35);">${escapeHtml(lblText)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  renderCustomShapeNodeHTML(n, isSel, handles, showHandles) {
    if (Array.isArray(n.innerNodes)) this.computeCppGroupPorts(n);
    const svgHtml = this.buildCustomShapeSvg(n.customElements, n.color || "neutral", false);
    const hasSubflow = Array.isArray(n.innerNodes) && n.innerNodes.length > 0;
    const showSubflowBadge = hasSubflow && n.hideSubflowName !== true;
    return `
      <div data-node-id="${n.id}"
        ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none;"
        class="board-node ${isSel ? "is-selected" : ""}">
        <div style="position:relative; z-index:2; pointer-events:none;" class="w-full h-full">
          ${svgHtml}
        </div>
        ${showSubflowBadge ? `
          <span data-custom-subflow-badge="${n.id}" title="${escapeHtml(n.groupName || n.customShapeName || "Subfluxo")}"
            style="position:absolute; top:4px; left:6px; z-index:4; background:rgba(79,70,229,0.88); color:#ffffff; padding:1px 5px; border-radius:6px; font-size:9px; font-weight:700; pointer-events:none;">
            ${escapeHtml(n.groupName || "Subfluxo")}
          </span>
        ` : ""}
        <div data-cpp-ports="${n.id}">
          ${this.buildCustomShapePortsHTML(n)}
        </div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  closeCustomShapeNodePopup() {
    document.getElementById("board-custom-shape-node-ctx-menu")?.remove();
  },

  toggleCustomShapePortLabels(nodeId) {
    this.closeCustomShapeNodePopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    this.pushHistory();
    node.hidePortLabels = !(node.hidePortLabels === true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCustomShapeNodePopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup?.();
    this.closeCppClassPopup?.();
    this.closeCppInputPopup?.();
    this.closeCppIfPopup?.();
    this.closeCppSwitchPopup?.();
    this.closeCppOutputPopup?.();
    this.closeCppLoopPopups?.();
    this.closeCustomShapeNodePopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const isHidden = node.hidePortLabels === true;
    const hasSubflow = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
    const menu = document.createElement("div");
    menu.id = "board-custom-shape-node-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 235, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - (hasSubflow ? 190 : 146), Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:215px; display:flex; flex-direction:column; gap:2px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCustomShapeConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#fde68a; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
      <button type="button" onclick="BoardEditor.editPlacedCustomShapeNode('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>✎</span><span>Editar forma</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCustomShapePortLabels('${nodeId}')"
        style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🏷 Nome das portas</span>
        <span style="font-size:10px; padding:2px 6px; border-radius:9999px; background:${isHidden ? "#334155" : "#0284c7"}; color:#ffffff;">${isHidden ? "Oculto" : "Visível"}</span>
      </button>
      ${hasSubflow ? `
        <button type="button" onclick="BoardEditor.closeCustomShapeNodePopup(); BoardEditor.enterCppGroup('${nodeId}')"
          style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#a5b4fc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
          onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
          <span>🔍</span><span>Zoom (abrir subfluxo)</span>
        </button>
      ` : ""}
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-custom-shape-node-ctx-menu")) {
        this.closeCustomShapeNodePopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  onCustomShapeInlineConfigInput(nodeId, portId, rawValue) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const p = (node.customPorts || []).find(item => item.portId === portId && item.kind === "config");
    if (!p) return;
    p.value = String(rawValue ?? "");
    const typeEl = document.querySelector(`[data-custom-config-type="${nodeId}:${portId}"]`);
    if (typeEl) {
      typeEl.textContent = this.inferCustomShapeConfigLiteral(p.value).cppType;
    }
    this.scheduleSave();
    this.refreshCppFlowOutputs?.(true);
  },

  closeCustomShapeConfigModal() {
    document.getElementById("board-custom-shape-config-modal")?.remove();
  },

  openCustomShapeConfigModal(nodeId) {
    this.closeCustomShapeNodePopup();
    this.closeCustomShapeConfigModal();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const cfgPorts = (node.customPorts || []).filter(p => p.kind === "config");
    const hasSubflow = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
    const modal = document.createElement("div");
    modal.id = "board-custom-shape-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:130; background:rgba(2,6,23,0.62); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (e) => { if (e.target === modal) this.closeCustomShapeConfigModal(); };

    const subflowVisRow = hasSubflow ? `
      <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0; cursor:pointer;">
        <span>Mostrar nome do subfluxo na forma</span>
        <input id="cs-cfg-show-subflow" type="checkbox" ${node.hideSubflowName !== true ? "checked" : ""}
          style="width:15px; height:15px; accent-color:#4f46e5; cursor:pointer;" />
      </label>
    ` : "";

    const rowsHtml = !cfgPorts.length
      ? `<div style="font-size:12px; color:#94a3b8; font-style:italic; padding:8px 0;">Nenhuma porta de configuração posicionada nesta forma.</div>`
      : cfgPorts.map(p => {
          const val = p.value !== undefined ? String(p.value) : (p.defaultValue !== undefined ? String(p.defaultValue) : "0");
          const inf = this.inferCustomShapeConfigLiteral(val);
          return `
            <div style="display:flex; flex-direction:column; gap:8px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <span style="font-size:12px; font-weight:700; color:#f8fafc;">${escapeHtml(p.label || p.portId)}</span>
                <span id="cs-cfg-type-${p.portId}" style="font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:9999px; background:#1e293b; color:#fbbf24; font-family:ui-monospace,monospace;">${escapeHtml(inf.cppType)}</span>
              </div>
              <input id="cs-cfg-val-${p.portId}" type="text" value="${escapeHtml(val)}" placeholder="Ex: 10, 3.5, true, false"
                oninput="const t=BoardEditor.inferCustomShapeConfigLiteral(this.value).cppType; const el=document.getElementById('cs-cfg-type-${p.portId}'); if(el) el.textContent=t;"
                onkeydown="if(event.key==='Enter'){event.preventDefault();BoardEditor.saveCustomShapeConfigModal('${nodeId}');}"
                style="width:100%; background:#0f172a; color:#fef3c7; border:1px solid #334155; border-radius:8px; padding:7px 10px; font-family:ui-monospace,monospace; font-size:13px; font-weight:600; outline:none;" />
              <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:11.5px; font-weight:600; color:#cbd5e1; cursor:pointer;">
                <span>Mostrar campo na forma</span>
                <input id="cs-cfg-vis-${p.portId}" type="checkbox" ${p.visible === true ? "checked" : ""}
                  style="width:15px; height:15px; accent-color:#d97706; cursor:pointer;" />
              </label>
            </div>
          `;
        }).join("");

    modal.innerHTML = `
      <div style="width:100%; max-width:400px; background:#0f172a; border:1px solid #334155; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.65); overflow:hidden;">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; border-bottom:1px solid #1e293b;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="padding:2px 7px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase; background:#d97706; color:#ffffff;">Config</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações — ${escapeHtml(node.customShapeName || "Forma")}</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCustomShapeConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:14px 16px; display:flex; flex-direction:column; gap:10px; max-height:360px; overflow:auto;">
          ${subflowVisRow}
          ${rowsHtml}
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; padding:12px 16px; border-top:1px solid #1e293b;">
          <button type="button" onclick="BoardEditor.closeCustomShapeConfigModal()"
            style="background:#1e293b; color:#e2e8f0; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
          <button type="button" onclick="BoardEditor.saveCustomShapeConfigModal('${nodeId}')"
            style="background:#d97706; color:#ffffff; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer;">Salvar</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  saveCustomShapeConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const cfgPorts = (node.customPorts || []).filter(p => p.kind === "config");
    this.pushHistory();
    const showSubEl = document.getElementById("cs-cfg-show-subflow");
    if (showSubEl) {
      node.hideSubflowName = !showSubEl.checked;
    }
    cfgPorts.forEach(p => {
      const vEl = document.getElementById(`cs-cfg-val-${p.portId}`);
      const visEl = document.getElementById(`cs-cfg-vis-${p.portId}`);
      if (vEl) p.value = String(vEl.value ?? "");
      if (visEl) p.visible = !!visEl.checked;
    });
    this.closeCustomShapeConfigModal();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs?.(true);
  }
});
