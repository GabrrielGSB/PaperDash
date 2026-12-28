/* As portas da forma em criação: pôr, arrastar, encaixar, renomear e ligar ao subfluxo. */
Object.assign(BoardEditor, {
  setCustomShapePortMode(mode) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    draft.portMode = draft.portMode === mode ? null : mode;
    this.renderCustomShapeDraftUI();
    this.renderCustomShapeFrameOverlay();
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
  }
});
