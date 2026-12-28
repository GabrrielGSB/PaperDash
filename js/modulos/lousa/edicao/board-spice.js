/* Recebe do SPICE Studio um esquemático ou um circuito. */
Object.assign(BoardEditor, {
  findFreePlacementForBox(boxW, boxH, margin = 48) {
    const vp = this.board?.viewport || { panX: 120, panY: 80, zoom: 1 };
    const z = vp.zoom || 1;
    const defaultCorner = {
      x: Math.round((80 - vp.panX) / z),
      y: Math.round((80 - vp.panY) / z)
    };
    if (!this.board) return defaultCorner;

    const existingBoxes = [];
    const pushBox = (kind, item) => {
      const b = this.getElementBox(kind, item);
      if (b && Number.isFinite(b.minX) && Number.isFinite(b.minY) && Number.isFinite(b.maxX) && Number.isFinite(b.maxY)) {
        existingBoxes.push(b);
      }
    };
    for (const n of (this.board.nodes || [])) pushBox("node", n);
    for (const a of (this.board.arrows || [])) pushBox("arrow", a);
    for (const s of (this.board.strokes || [])) pushBox("stroke", s);
    for (const c of (this.board.cadShapes || [])) pushBox("cad", c);

    if (!existingBoxes.length) {
      return defaultCorner;
    }

    const overlaps = (x, y, w, h, b, pad) => (
      x - pad < b.maxX &&
      x + w + pad > b.minX &&
      y - pad < b.maxY &&
      y + h + pad > b.minY
    );
    const isBoxFree = (x, y, w, h, pad) => !existingBoxes.some(b => overlaps(x, y, w, h, b, pad));

    let allMinX = Infinity, allMinY = Infinity, allMaxX = -Infinity, allMaxY = -Infinity;
    for (const b of existingBoxes) {
      if (b.minX < allMinX) allMinX = b.minX;
      if (b.minY < allMinY) allMinY = b.minY;
      if (b.maxX > allMaxX) allMaxX = b.maxX;
      if (b.maxY > allMaxY) allMaxY = b.maxY;
    }
    const allCx = (allMinX + allMaxX) / 2;
    const allCy = (allMinY + allMaxY) / 2;

    const primaryCandidates = [
      { x: allMaxX + margin, y: allMinY },
      { x: allMinX, y: allMaxY + margin },
      { x: allMinX - boxW - margin, y: allMinY },
      { x: allMinX, y: allMinY - boxH - margin }
    ];
    for (const cand of primaryCandidates) {
      const cx = Math.round(cand.x);
      const cy = Math.round(cand.y);
      if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
    }

    const nearCandidates = [];
    for (const b of existingBoxes) {
      nearCandidates.push(
        { x: b.maxX + margin, y: b.minY },
        { x: b.minX, y: b.maxY + margin },
        { x: b.minX - boxW - margin, y: b.minY },
        { x: b.minX, y: b.minY - boxH - margin }
      );
    }
    nearCandidates.sort((a, b) => {
      const da = Math.hypot((a.x + boxW / 2) - allCx, (a.y + boxH / 2) - allCy);
      const db = Math.hypot((b.x + boxW / 2) - allCx, (b.y + boxH / 2) - allCy);
      return da - db;
    });
    for (const cand of nearCandidates) {
      const cx = Math.round(cand.x);
      const cy = Math.round(cand.y);
      if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
    }

    const step = Math.max(48, Math.round(Math.min(boxW, boxH) / 2));
    for (let ring = 1; ring <= 12; ring++) {
      const r = ring * step + margin;
      const ringCandidates = [
        { x: allMaxX + r, y: allCy - boxH / 2 },
        { x: allCx - boxW / 2, y: allMaxY + r },
        { x: allMinX - boxW - r, y: allCy - boxH / 2 },
        { x: allCx - boxW / 2, y: allMinY - boxH - r },
        { x: allMaxX + r, y: allMinY - boxH / 2 },
        { x: allMaxX + r, y: allMaxY - boxH / 2 },
        { x: allMinX - boxW - r, y: allMinY - boxH / 2 },
        { x: allMinX - boxW - r, y: allMaxY - boxH / 2 }
      ];
      for (const cand of ringCandidates) {
        const cx = Math.round(cand.x);
        const cy = Math.round(cand.y);
        if (isBoxFree(cx, cy, boxW, boxH, margin)) return { x: cx, y: cy };
      }
    }

    return { x: Math.round(allMaxX + margin), y: Math.round(allMinY) };
  },

  addSpiceSchematicDrawing(schematicData, opts = {}) {
    if (!this.board) {
      const id = this.getBoardId();
      this.board = APP.boardMemory[id] || this.createEmptyBoard(id);
      APP.boardMemory[id] = this.board;
    }
    const S = window.SpiceSymbols;
    const components = Array.isArray(schematicData?.components) ? schematicData.components : [];
    const wires = Array.isArray(schematicData?.wires) ? schematicData.wires : [];
    if (!components.length && !wires.length) return null;

    const preparedComps = [];
    const preparedLabels = [];
    const ptCount = new Map();
    const bumpPt = (x, y) => {
      const k = `${Math.round(x)},${Math.round(y)}`;
      ptCount.set(k, (ptCount.get(k) || 0) + 1);
    };

    let srcMinX = Infinity, srcMinY = Infinity, srcMaxX = -Infinity, srcMaxY = -Infinity;
    const expandBounds = (minX, minY, maxX, maxY) => {
      if (minX < srcMinX) srcMinX = minX;
      if (minY < srcMinY) srcMinY = minY;
      if (maxX > srcMaxX) srcMaxX = maxX;
      if (maxY > srcMaxY) srcMaxY = maxY;
    };

    for (const w of wires) {
      const pts = Array.isArray(w.points) ? w.points : [];
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = pts[i];
        expandBounds(px - 2, py - 2, px + 2, py + 2);
        if (i > 0) {
          bumpPt(pts[i - 1][0], pts[i - 1][1]);
          bumpPt(px, py);
        }
      }
    }

    for (const c of components) {
      const sym = S?.getSymbol?.(c.kind);
      if (!sym) continue;
      const pinsWorld = S.getPinsWorld(c);
      let lMinX = -24, lMinY = -24, lMaxX = 24, lMaxY = 24;
      for (const p of pinsWorld) {
        bumpPt(p.x, p.y);
        const rx = p.x - c.x;
        const ry = p.y - c.y;
        if (rx - 6 < lMinX) lMinX = rx - 6;
        if (ry - 6 < lMinY) lMinY = ry - 6;
        if (rx + 6 > lMaxX) lMaxX = rx + 6;
        if (ry + 6 > lMaxY) lMaxY = ry + 6;
      }
      const vbW = Math.max(24, Math.round(lMaxX - lMinX));
      const vbH = Math.max(24, Math.round(lMaxY - lMinY));
      const wx = c.x + lMinX;
      const wy = c.y + lMinY;
      expandBounds(wx, wy, wx + vbW, wy + vbH);
      preparedComps.push({ c, sym, lMinX, lMinY, vbW, vbH, wx, wy });

      const lo = S.getLabelOffset ? S.getLabelOffset(c, components) : { x: 24, y: -4, anchor: "start" };
      const topText = c.kind === "ground" ? "" : (c.kind === "net_label" ? (c.name || "NET") : c.id);
      const valText = (c.kind === "net_label" || c.kind === "ground") ? "" : (c.value || c.model || c.subckt || "");

      if (topText && !c.hideName) {
        const pos = c.labelOffset
          ? { x: c.labelOffset.x, y: c.labelOffset.y, anchor: "middle" }
          : { x: lo.x, y: lo.y - 6, anchor: lo.anchor };
        const str = String(topText);
        const tw = Math.max(28, Math.ceil(str.length * 7.2 + 8));
        const th = 16;
        const lx = Math.round(c.x + pos.x - (pos.anchor === "middle" ? tw / 2 : pos.anchor === "end" ? tw : 0));
        const ly = Math.round(c.y + pos.y - th / 2);
        expandBounds(lx, ly, lx + tw, ly + th);
        preparedLabels.push({ x: lx, y: ly, w: tw, h: th, text: str, anchor: pos.anchor, spiceLabel: "name", fontSize: 11 });
      }
      if (valText && !c.hideValue) {
        const pos = c.valueOffset
          ? { x: c.valueOffset.x, y: c.valueOffset.y, anchor: "middle" }
          : { x: lo.x, y: lo.y + 10, anchor: lo.anchor };
        const str = String(valText);
        const tw = Math.max(28, Math.ceil(str.length * 6.8 + 8));
        const th = 16;
        const lx = Math.round(c.x + pos.x - (pos.anchor === "middle" ? tw / 2 : 0));
        const ly = Math.round(c.y + pos.y - th / 2);
        expandBounds(lx, ly, lx + tw, ly + th);
        preparedLabels.push({ x: lx, y: ly, w: tw, h: th, text: str, anchor: pos.anchor, spiceLabel: "value", fontSize: 10.5 });
      }
    }

    if (!Number.isFinite(srcMinX)) return null;
    const totalW = Math.max(40, Math.round(srcMaxX - srcMinX));
    const totalH = Math.max(40, Math.round(srcMaxY - srcMinY));
    const dest = this.findFreePlacementForBox(totalW, totalH, 48);
    const dx = Math.round(dest.x - srcMinX);
    const dy = Math.round(dest.y - srcMinY);

    this.pushHistory?.();
    const groupId = this.genId("grp");
    const createdRefs = [];
    const cadShapes = this.ensureBoardCadShapes();

    for (const w of wires) {
      const pts = Array.isArray(w.points) ? w.points : [];
      if (pts.length < 2) continue;
      const id = this.genId("cad");
      cadShapes.push({
        id,
        cadKind: "polyline",
        groupId,
        points: pts.map(([px, py]) => [Math.round(px + dx), Math.round(py + dy)]),
        closed: false,
        colorId: w.color || "ink",
        width: 2
      });
      createdRefs.push({ kind: "cad", id });
    }

    for (const [k, n] of ptCount.entries()) {
      if (n < 3) continue;
      const [jx, jy] = k.split(",").map(Number);
      const id = this.genId("cad");
      cadShapes.push({
        id,
        cadKind: "circle",
        groupId,
        cx: Math.round(jx + dx),
        cy: Math.round(jy + dy),
        r: 3.2,
        colorId: "ink",
        width: 3
      });
      createdRefs.push({ kind: "cad", id });
    }

    for (const item of preparedComps) {
      const id = this.genId("node");
      this.board.nodes.push({
        id,
        type: "spice-symbol",
        groupId,
        x: Math.round(item.wx + dx),
        y: Math.round(item.wy + dy),
        w: item.vbW,
        h: item.vbH,
        viewBox: `${item.lMinX} ${item.lMinY} ${item.vbW} ${item.vbH}`,
        svgBody: item.sym.svgBody,
        rot: item.c.rot || 0,
        flipX: !!item.c.flipX,
        flipY: !!item.c.flipY,
        compKind: item.c.kind,
        ...(item.c.color || item.c.kind === "net_label" ? { inkColor: item.c.color || "amber" } : {}),
        color: "neutral"
      });
      createdRefs.push({ kind: "node", id });
    }

    for (const lbl of preparedLabels) {
      const id = this.genId("node");
      this.board.nodes.push({
        id,
        type: "text",
        spiceLabel: lbl.spiceLabel,
        groupId,
        x: Math.round(lbl.x + dx),
        y: Math.round(lbl.y + dy),
        w: lbl.w,
        h: lbl.h,
        text: lbl.text,
        color: "neutral",
        fontSize: lbl.fontSize,
        textAlign: lbl.anchor === "middle" ? "center" : "left",
        textValign: "middle"
      });
      createdRefs.push({ kind: "node", id });
    }

    this.selectedItems = createdRefs;

    const vpEl = document.getElementById("board-viewport");
    const vw = vpEl?.clientWidth || window.innerWidth || 1200;
    const vh = vpEl?.clientHeight || window.innerHeight || 720;
    const vp = this.board.viewport || (this.board.viewport = { panX: 120, panY: 80, zoom: 1 });
    const z = vp.zoom || 1;
    const screenMinX = dest.x * z + vp.panX;
    const screenMinY = dest.y * z + vp.panY;
    const screenMaxX = (dest.x + totalW) * z + vp.panX;
    const screenMaxY = (dest.y + totalH) * z + vp.panY;
    if (screenMinX < 20 || screenMinY < 20 || screenMaxX > vw - 20 || screenMaxY > vh - 20) {
      vp.panX = Math.round(vw / 2 - (dest.x + totalW / 2) * z);
      vp.panY = Math.round(vh / 2 - (dest.y + totalH / 2) * z);
    }

    this.scheduleSave?.();
    if (document.getElementById("board-nodes")) {
      this.renderNodesAndSvg();
    }
    return { groupId, count: createdRefs.length, box: { x: dest.x, y: dest.y, w: totalW, h: totalH } };
  },

  addSpiceCircuitNode(opts = {}) {
    if (!this.board) return null;
    this.pushHistory?.();
    const id = "n_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    const view = this.getViewportCenterWorld?.() || { x: 200, y: 200 };
    const node = {
      id,
      type: "spice-circuit",
      x: Math.round(view.x - 140),
      y: Math.round(view.y - 95),
      w: 280,
      h: 190,
      circuitId: opts.circuitId || "",
      title: opts.title || "Circuito SPICE",
      thumbnailSvg: opts.thumbnailSvg || "",
      summaryMetrics: opts.summaryMetrics && typeof opts.summaryMetrics === "object" ? opts.summaryMetrics : {},
      color: opts.color || "amber"
    };
    this.board.nodes.push(node);
    this.setSingleSelected("node", id);
    this.scheduleSave?.();
    this.renderNodesAndSvg();
    return node;
  }
});
