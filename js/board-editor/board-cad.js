// PaperDash BoardEditor - board-cad.js
Object.assign(BoardEditor, {
  cadOrtho: false,
  cadOsnap: {
    enabled: true,
    endpoint: true,
    midpoint: true,
    center: true,
    intersection: true,
    perpendicular: true
  },
  cadPolygonSides: 6,
  cadDraft: null,
  cadHoverSnap: null,

  isCadTool(tool) {
    return typeof tool === "string" && tool.startsWith("cad:");
  },

  ensureBoardCadShapes() {
    if (!this.board) return [];
    if (!Array.isArray(this.board.cadShapes)) this.board.cadShapes = [];
    return this.board.cadShapes;
  },

  _cadRound(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  },

  computeArcFrom3Points(p1, pm, p2) {
    const x1 = Number(p1.x ?? p1[0]) || 0;
    const y1 = Number(p1.y ?? p1[1]) || 0;
    const xm = Number(pm.x ?? pm[0]) || 0;
    const ym = Number(pm.y ?? pm[1]) || 0;
    const x2 = Number(p2.x ?? p2[0]) || 0;
    const y2 = Number(p2.y ?? p2[1]) || 0;

    const d = 2 * (x1 * (ym - y2) + xm * (y2 - y1) + x2 * (y1 - ym));
    if (Math.abs(d) < 1e-3) {
      return {
        collinear: true,
        x1, y1, xm, ym, x2, y2,
        cx: (x1 + x2) / 2,
        cy: (y1 + y2) / 2,
        r: Math.hypot(x2 - x1, y2 - y1) / 2
      };
    }

    const aSq = x1 * x1 + y1 * y1;
    const mSq = xm * xm + ym * ym;
    const bSq = x2 * x2 + y2 * y2;
    const cx = (aSq * (ym - y2) + mSq * (y2 - y1) + bSq * (y1 - ym)) / d;
    const cy = (aSq * (x2 - xm) + mSq * (x1 - x2) + bSq * (xm - x1)) / d;
    const r = Math.hypot(x1 - cx, y1 - cy);

    const a1 = Math.atan2(y1 - cy, x1 - cx);
    const am = Math.atan2(ym - cy, xm - cx);
    const a2 = Math.atan2(y2 - cy, x2 - cx);

    const norm = (ang) => {
      const twoPi = Math.PI * 2;
      return ((ang % twoPi) + twoPi) % twoPi;
    };
    const ccwSpan = (from, to) => norm(to - from);
    const span12 = ccwSpan(a1, a2);
    const span1m = ccwSpan(a1, am);
    const sweep = span1m <= span12 ? 1 : 0;
    const sweepSpan = sweep === 1 ? span12 : (Math.PI * 2 - span12);
    const largeArc = sweepSpan > Math.PI ? 1 : 0;

    return {
      collinear: false,
      x1, y1, xm, ym, x2, y2,
      cx: this._cadRound(cx),
      cy: this._cadRound(cy),
      r: this._cadRound(r),
      startAngle: a1,
      endAngle: a2,
      sweep,
      largeArc
    };
  },

  sampleCadArcPoints(item, steps = 28) {
    const geom = (item.cx !== undefined && item.r > 0 && item.sweep !== undefined && !item.collinear)
      ? item
      : this.computeArcFrom3Points(
          { x: item.x1, y: item.y1 },
          { x: item.xm ?? (item.x1 + item.x2) / 2, y: item.ym ?? (item.y1 + item.y2) / 2 },
          { x: item.x2, y: item.y2 }
        );
    if (geom.collinear || !geom.r || geom.r > 1e6) {
      return [[geom.x1, geom.y1], [geom.x2, geom.y2]];
    }
    const a1 = Math.atan2(geom.y1 - geom.cy, geom.x1 - geom.cx);
    const a2 = Math.atan2(geom.y2 - geom.cy, geom.x2 - geom.cx);
    const twoPi = Math.PI * 2;
    let delta = ((a2 - a1) % twoPi + twoPi) % twoPi;
    if (geom.sweep === 0) delta = -(twoPi - delta);
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = a1 + delta * t;
      pts.push([geom.cx + geom.r * Math.cos(ang), geom.cy + geom.r * Math.sin(ang)]);
    }
    return pts;
  },

  computeRegularPolygonPoints(cx, cy, r, sides = 6, rotation = -Math.PI / 2) {
    const n = Math.max(3, Math.min(24, Math.round(sides || 6)));
    const rad = Math.max(1, Number(r) || 1);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const ang = rotation + (i * Math.PI * 2) / n;
      pts.push([
        this._cadRound(cx + rad * Math.cos(ang)),
        this._cadRound(cy + rad * Math.sin(ang))
      ]);
    }
    return pts;
  },

  getCadShapeSegments(item) {
    if (!item) return [];
    const k = item.cadKind;
    if (k === "line" || k === "dimension") {
      return [[Number(item.x1) || 0, Number(item.y1) || 0, Number(item.x2) || 0, Number(item.y2) || 0]];
    }
    if (k === "rect") {
      const x = Number(item.x) || 0;
      const y = Number(item.y) || 0;
      const w = Number(item.w) || 0;
      const h = Number(item.h) || 0;
      return [
        [x, y, x + w, y],
        [x + w, y, x + w, y + h],
        [x + w, y + h, x, y + h],
        [x, y + h, x, y]
      ];
    }
    if (k === "polyline" || k === "polygon") {
      const pts = k === "polygon" && (!item.points || !item.points.length)
        ? this.computeRegularPolygonPoints(item.cx || 0, item.cy || 0, item.r || 10, item.sides || 6, item.rotation ?? -Math.PI / 2)
        : (item.points || []);
      const segs = [];
      for (let i = 1; i < pts.length; i++) {
        segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
      }
      if ((k === "polygon" || item.closed) && pts.length > 2) {
        segs.push([pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]]);
      }
      return segs;
    }
    return [];
  },

  getCadShapeBox(item) {
    if (!item) return null;
    const k = item.cadKind;
    if (k === "line") {
      const x1 = Number(item.x1) || 0, y1 = Number(item.y1) || 0;
      const x2 = Number(item.x2) || 0, y2 = Number(item.y2) || 0;
      return { minX: Math.min(x1, x2), minY: Math.min(y1, y2), maxX: Math.max(x1, x2), maxY: Math.max(y1, y2) };
    }
    if (k === "dimension") {
      const x1 = Number(item.x1) || 0, y1 = Number(item.y1) || 0;
      const x2 = Number(item.x2) || 0, y2 = Number(item.y2) || 0;
      const pad = 16;
      return {
        minX: Math.min(x1, x2) - pad,
        minY: Math.min(y1, y2) - pad,
        maxX: Math.max(x1, x2) + pad,
        maxY: Math.max(y1, y2) + pad
      };
    }
    if (k === "rect") {
      const x = Number(item.x) || 0, y = Number(item.y) || 0;
      const w = Number(item.w) || 0, h = Number(item.h) || 0;
      return { minX: Math.min(x, x + w), minY: Math.min(y, y + h), maxX: Math.max(x, x + w), maxY: Math.max(y, y + h) };
    }
    if (k === "circle") {
      const cx = Number(item.cx) || 0, cy = Number(item.cy) || 0, r = Math.abs(Number(item.r) || 0);
      return { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r };
    }
    if (k === "arc") {
      const pts = this.sampleCadArcPoints(item, 32);
      const xs = pts.map(p => p[0]);
      const ys = pts.map(p => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    if (k === "polyline" || k === "polygon") {
      const pts = k === "polygon" && (!item.points || !item.points.length)
        ? this.computeRegularPolygonPoints(item.cx || 0, item.cy || 0, item.r || 10, item.sides || 6, item.rotation ?? -Math.PI / 2)
        : (item.points || []);
      if (!pts.length) return null;
      const xs = pts.map(p => p[0]);
      const ys = pts.map(p => p[1]);
      return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    return null;
  },

  translateCadShape(item, dx, dy) {
    if (!item) return item;
    const k = item.cadKind;
    if (k === "line" || k === "dimension") {
      item.x1 = this._cadRound((item.x1 || 0) + dx);
      item.y1 = this._cadRound((item.y1 || 0) + dy);
      item.x2 = this._cadRound((item.x2 || 0) + dx);
      item.y2 = this._cadRound((item.y2 || 0) + dy);
    } else if (k === "rect") {
      item.x = this._cadRound((item.x || 0) + dx);
      item.y = this._cadRound((item.y || 0) + dy);
    } else if (k === "circle") {
      item.cx = this._cadRound((item.cx || 0) + dx);
      item.cy = this._cadRound((item.cy || 0) + dy);
    } else if (k === "arc") {
      item.x1 = this._cadRound((item.x1 || 0) + dx);
      item.y1 = this._cadRound((item.y1 || 0) + dy);
      item.xm = this._cadRound((item.xm || 0) + dx);
      item.ym = this._cadRound((item.ym || 0) + dy);
      item.x2 = this._cadRound((item.x2 || 0) + dx);
      item.y2 = this._cadRound((item.y2 || 0) + dy);
      if (item.cx !== undefined) item.cx = this._cadRound((item.cx || 0) + dx);
      if (item.cy !== undefined) item.cy = this._cadRound((item.cy || 0) + dy);
    } else if (k === "polyline" || k === "polygon") {
      if (item.cx !== undefined) item.cx = this._cadRound((item.cx || 0) + dx);
      if (item.cy !== undefined) item.cy = this._cadRound((item.cy || 0) + dy);
      if (Array.isArray(item.points)) {
        item.points = item.points.map(([px, py]) => [this._cadRound(px + dx), this._cadRound(py + dy)]);
      }
    }
    return item;
  },

  cloneCadShape(item, dx = 0, dy = 0, newId = null) {
    const copy = JSON.parse(JSON.stringify(item));
    if (newId) copy.id = newId;
    if (dx || dy) this.translateCadShape(copy, dx, dy);
    return copy;
  },

  isPointNearCadShape(wp, item, tolWorld) {
    if (!wp || !item) return false;
    const tol = (tolWorld || 8) + (item.width || 2) / 2;
    const k = item.cadKind;
    if (k === "circle") {
      const distCenter = Math.hypot(wp.x - (item.cx || 0), wp.y - (item.cy || 0));
      return Math.abs(distCenter - (item.r || 0)) <= tol;
    }
    if (k === "arc") {
      const pts = this.sampleCadArcPoints(item, 28);
      for (let i = 1; i < pts.length; i++) {
        if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tol) return true;
      }
      return false;
    }
    const segs = this.getCadShapeSegments(item);
    for (const [x1, y1, x2, y2] of segs) {
      if (this.pointToSegmentDist(wp.x, wp.y, x1, y1, x2, y2) <= tol) return true;
    }
    return false;
  },

  _intersectSegments(s1, s2) {
    const [x1, y1, x2, y2] = s1;
    const [x3, y3, x4, y4] = s2;
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
    if (t < -1e-4 || t > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
    return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
  },

  findCadSnapPoint(wx, wy, options = {}) {
    if (!this.board || !this.cadOsnap?.enabled) return null;
    const zoom = this.board.viewport?.zoom || 1;
    const tol = (options.tolScreen || 14) / zoom;
    const osnap = this.cadOsnap;
    const origin = options.origin || null;

    const candidates = [];
    const allSegs = [];

    const pushCand = (x, y, kind, priority) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const dist = Math.hypot(wx - x, wy - y);
      if (dist <= tol) {
        candidates.push({ x: this._cadRound(x), y: this._cadRound(y), kind, dist, priority });
      }
    };

    const cadShapes = this.board.cadShapes || [];
    for (const item of cadShapes) {
      if (options.excludeId && item.id === options.excludeId) continue;
      if (item.cadKind === "circle") {
        if (osnap.center) pushCand(item.cx, item.cy, "center", 3);
        if (osnap.endpoint) {
          pushCand(item.cx + item.r, item.cy, "endpoint", 2);
          pushCand(item.cx - item.r, item.cy, "endpoint", 2);
          pushCand(item.cx, item.cy + item.r, "endpoint", 2);
          pushCand(item.cx, item.cy - item.r, "endpoint", 2);
        }
        continue;
      }
      if (item.cadKind === "arc") {
        if (osnap.endpoint) {
          pushCand(item.x1, item.y1, "endpoint", 1);
          pushCand(item.x2, item.y2, "endpoint", 1);
        }
        if (osnap.midpoint && item.xm !== undefined) {
          pushCand(item.xm, item.ym, "midpoint", 2);
        }
        if (osnap.center && item.cx !== undefined && !item.collinear) {
          pushCand(item.cx, item.cy, "center", 3);
        }
        continue;
      }
      if (item.cadKind === "rect" && osnap.center) {
        pushCand((item.x || 0) + (item.w || 0) / 2, (item.y || 0) + (item.h || 0) / 2, "center", 3);
      }
      if (item.cadKind === "polygon" && osnap.center && item.cx !== undefined) {
        pushCand(item.cx, item.cy, "center", 3);
      }

      const segs = this.getCadShapeSegments(item);
      for (const seg of segs) {
        allSegs.push(seg);
        const [x1, y1, x2, y2] = seg;
        if (osnap.endpoint) {
          pushCand(x1, y1, "endpoint", 1);
          pushCand(x2, y2, "endpoint", 1);
        }
        if (osnap.midpoint) {
          pushCand((x1 + x2) / 2, (y1 + y2) / 2, "midpoint", 2);
        }
        if (osnap.perpendicular && origin) {
          const dx = x2 - x1, dy = y2 - y1;
          const len2 = dx * dx + dy * dy;
          if (len2 > 1e-6) {
            const t = ((origin.x - x1) * dx + (origin.y - y1) * dy) / len2;
            if (t >= 0 && t <= 1) {
              pushCand(x1 + t * dx, y1 + t * dy, "perpendicular", 4);
            }
          }
        }
      }
    }

    // Current draft vertices for closing or snapping to own segments
    if (this.cadDraft?.points?.length) {
      for (let i = 0; i < this.cadDraft.points.length; i++) {
        const pt = this.cadDraft.points[i];
        if (osnap.endpoint) pushCand(pt.x, pt.y, "endpoint", 1);
        if (i > 0) {
          const prev = this.cadDraft.points[i - 1];
          const seg = [prev.x, prev.y, pt.x, pt.y];
          allSegs.push(seg);
          if (osnap.midpoint) pushCand((prev.x + pt.x) / 2, (prev.y + pt.y) / 2, "midpoint", 2);
        }
      }
    }

    // Arrows
    for (const a of (this.board.arrows || [])) {
      const seg = [a.x1, a.y1, a.x2, a.y2];
      allSegs.push(seg);
      if (osnap.endpoint) {
        pushCand(a.x1, a.y1, "endpoint", 1);
        pushCand(a.x2, a.y2, "endpoint", 1);
      }
      if (osnap.midpoint) {
        pushCand((a.x1 + a.x2) / 2, (a.y1 + a.y2) / 2, "midpoint", 2);
      }
    }

    // Nodes (corners, midpoints, center)
    for (const n of (this.board.nodes || [])) {
      const x = Number(n.x) || 0, y = Number(n.y) || 0, w = Number(n.w) || 80, h = Number(n.h) || 50;
      if (osnap.center) pushCand(x + w / 2, y + h / 2, "center", 3);
      if (osnap.endpoint) {
        pushCand(x, y, "endpoint", 1);
        pushCand(x + w, y, "endpoint", 1);
        pushCand(x + w, y + h, "endpoint", 1);
        pushCand(x, y + h, "endpoint", 1);
      }
      if (osnap.midpoint) {
        pushCand(x + w / 2, y, "midpoint", 2);
        pushCand(x + w, y + h / 2, "midpoint", 2);
        pushCand(x + w / 2, y + h, "midpoint", 2);
        pushCand(x, y + h / 2, "midpoint", 2);
      }
    }

    // Strokes endpoints
    if (osnap.endpoint) {
      for (const s of (this.board.strokes || [])) {
        if (s.points?.length >= 2 && !this.isSmudge(s)) {
          const pFirst = s.points[0];
          const pLast = s.points[s.points.length - 1];
          pushCand(pFirst[0], pFirst[1], "endpoint", 1);
          pushCand(pLast[0], pLast[1], "endpoint", 1);
        }
      }
    }

    // Segment intersections
    if (osnap.intersection && allSegs.length >= 2 && allSegs.length <= 240) {
      for (let i = 0; i < allSegs.length; i++) {
        for (let j = i + 1; j < allSegs.length; j++) {
          const ix = this._intersectSegments(allSegs[i], allSegs[j]);
          if (ix) pushCand(ix[0], ix[1], "intersection", 1);
        }
      }
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => (a.dist - b.dist) + (a.priority - b.priority) * (1.2 / zoom));
    return candidates[0];
  },

  applyCadOrtho(origin, target, shiftHeld = false) {
    if (!origin || (!this.cadOrtho && !shiftHeld)) return target;
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3) return target;
    const step = this.cadOrtho ? (Math.PI / 2) : (Math.PI / 4);
    const snappedAngle = Math.round(Math.atan2(dy, dx) / step) * step;
    return {
      x: this._cadRound(origin.x + dist * Math.cos(snappedAngle)),
      y: this._cadRound(origin.y + dist * Math.sin(snappedAngle))
    };
  },

  resolveCadPointFromClient(clientX, clientY, { origin = null, shiftKey = false } = {}) {
    const raw = this.screenToWorld(clientX, clientY);
    const snap = this.findCadSnapPoint(raw.x, raw.y, { origin });
    if (snap) {
      return { x: snap.x, y: snap.y, snap };
    }
    const base = this.snapEnabled
      ? { x: this.snap(raw.x), y: this.snap(raw.y) }
      : { x: this._cadRound(raw.x), y: this._cadRound(raw.y) };
    const pt = origin ? this.applyCadOrtho(origin, base, shiftKey) : base;
    return { x: pt.x, y: pt.y, snap: null };
  },

  _parseCadNumeric(str) {
    if (typeof str !== "string") return null;
    const trimmed = str.trim();
    if (!trimmed || trimmed === "-" || trimmed === "." || trimmed === "-.") return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  },

  computeCadDraftGeometry() {
    const d = this.cadDraft;
    if (!d || !d.points?.length) return null;
    const tool = d.tool;
    const p0 = d.points[d.points.length - 1];
    const cursor = d.cursor || p0;
    const val0 = this._parseCadNumeric(d.inputBuf0);
    const val1 = this._parseCadNumeric(d.inputBuf1);

    if (tool === "cad:line" || tool === "cad:polyline" || tool === "cad:dimension") {
      let dx = cursor.x - p0.x;
      let dy = cursor.y - p0.y;
      let liveLen = Math.hypot(dx, dy);
      let liveAngleDeg = -Math.atan2(dy, dx) * (180 / Math.PI);
      if (liveAngleDeg < 0) liveAngleDeg += 360;

      const useLen = val0 !== null ? Math.max(0.1, Math.abs(val0)) : liveLen;
      const useDeg = val1 !== null ? val1 : liveAngleDeg;
      const rad = -useDeg * (Math.PI / 180);
      const target = (val0 !== null || val1 !== null)
        ? {
            x: this._cadRound(p0.x + useLen * Math.cos(rad)),
            y: this._cadRound(p0.y + useLen * Math.sin(rad))
          }
        : { x: cursor.x, y: cursor.y };
      const finalDx = target.x - p0.x;
      const finalDy = target.y - p0.y;
      const finalLen = this._cadRound(Math.hypot(finalDx, finalDy));
      let finalDeg = -Math.atan2(finalDy, finalDx) * (180 / Math.PI);
      if (finalDeg < 0) finalDeg += 360;
      return {
        kind: tool,
        p0,
        target,
        len: finalLen,
        angleDeg: Math.round(finalDeg * 10) / 10
      };
    }

    if (tool === "cad:rect") {
      const origin = d.points[0];
      let dx = cursor.x - origin.x;
      let dy = cursor.y - origin.y;
      if (val0 !== null) {
        const signX = val0 < 0 ? -1 : (dx < 0 && !d.inputBuf0.startsWith("+") ? -1 : 1);
        dx = signX * Math.abs(val0);
      }
      if (val1 !== null) {
        const signY = val1 < 0 ? -1 : (dy < 0 && !d.inputBuf1.startsWith("+") ? -1 : 1);
        dy = signY * Math.abs(val1);
      }
      const x = Math.min(origin.x, origin.x + dx);
      const y = Math.min(origin.y, origin.y + dy);
      const w = Math.abs(dx);
      const h = Math.abs(dy);
      return {
        kind: tool,
        origin,
        x: this._cadRound(x),
        y: this._cadRound(y),
        w: this._cadRound(w),
        h: this._cadRound(h)
      };
    }

    if (tool === "cad:circle" || tool === "cad:polygon") {
      const center = d.points[0];
      const dx = cursor.x - center.x;
      const dy = cursor.y - center.y;
      const liveR = Math.hypot(dx, dy);
      const r = val0 !== null ? Math.max(1, Math.abs(val0)) : liveR;
      let rotation = Math.atan2(dy, dx);
      if (!Number.isFinite(rotation) || liveR < 1e-3) rotation = -Math.PI / 2;
      if (val1 !== null) rotation = -val1 * (Math.PI / 180);
      const sides = this.cadPolygonSides || 6;
      return {
        kind: tool,
        center,
        r: this._cadRound(r),
        sides,
        rotation,
        points: tool === "cad:polygon" ? this.computeRegularPolygonPoints(center.x, center.y, Math.max(1, r), sides, rotation) : null
      };
    }

    if (tool === "cad:arc") {
      const pts = d.points;
      if (pts.length === 1) {
        return { kind: tool, step: 1, p1: pts[0], pm: cursor, p2: null };
      }
      if (pts.length >= 2) {
        const arc = this.computeArcFrom3Points(pts[0], pts[1], cursor);
        return { kind: tool, step: 2, p1: pts[0], pm: pts[1], p2: cursor, arc };
      }
    }
    return null;
  },

  _createCadShapeObject(payload) {
    return {
      id: this.genId("cad"),
      colorId: this.drawColorId || "ink",
      width: Math.max(1.5, Math.min(8, Number(this.drawWidth) || 2)),
      dashed: false,
      ...payload
    };
  },

  commitCadShape(shapeObj) {
    const arr = this.ensureBoardCadShapes();
    this.pushHistory();
    arr.push(shapeObj);
    this.cadDraft = null;
    this.cadHoverSnap = null;
    this.hideCadHud();
    this.scheduleSave();
    this.renderSvgLayer();
    this.checkCustomShapeBounds?.();
    return shapeObj;
  },

  finishCadPolyline(closed = false) {
    const d = this.cadDraft;
    if (!d || d.tool !== "cad:polyline") return false;
    const pts = (d.points || []).map(p => [this._cadRound(p.x), this._cadRound(p.y)]);
    if (pts.length < 2 || (closed && pts.length < 3)) {
      this.cancelCadDraft(false);
      return false;
    }
    const shape = this._createCadShapeObject({
      cadKind: "polyline",
      points: pts,
      closed: !!closed
    });
    this.commitCadShape(shape);
    return true;
  },

  cancelCadDraft(resetToSelect = false) {
    this.cadDraft = null;
    this.cadHoverSnap = null;
    this.hideCadHud();
    if (resetToSelect && this.isCadTool(this.activeTool)) {
      this.setTool("select");
    } else {
      this.renderSvgLayer?.();
    }
  },

  onCadPointerDown(e) {
    if (!this.board || !this.isCadTool(this.activeTool)) return false;
    if (e.button !== 0 && e.pointerType === "mouse") return false;

    const tool = this.activeTool;
    const hasDraft = !!(this.cadDraft && this.cadDraft.tool === tool);
    const origin = hasDraft && this.cadDraft.points.length
      ? (tool === "cad:rect" || tool === "cad:circle" || tool === "cad:polygon"
          ? this.cadDraft.points[0]
          : this.cadDraft.points[this.cadDraft.points.length - 1])
      : null;

    const pt = this.resolveCadPointFromClient(e.clientX, e.clientY, { origin, shiftKey: e.shiftKey });

    if (!hasDraft) {
      this.cadDraft = {
        tool,
        points: [{ x: pt.x, y: pt.y }],
        cursor: { x: pt.x, y: pt.y },
        clientX: e.clientX,
        clientY: e.clientY,
        snap: pt.snap,
        inputField: 0,
        inputBuf0: "",
        inputBuf1: "",
        shiftKey: !!e.shiftKey
      };
      this.cadHoverSnap = pt.snap;
      this.updateCadHud();
      this.renderSvgLayer();
      return true;
    }

    // Update cursor and finish or advance
    this.cadDraft.cursor = { x: pt.x, y: pt.y };
    this.cadDraft.clientX = e.clientX;
    this.cadDraft.clientY = e.clientY;
    this.cadDraft.snap = pt.snap;
    const geom = this.computeCadDraftGeometry();

    if (tool === "cad:line") {
      const target = geom?.target || pt;
      if (Math.hypot(target.x - geom.p0.x, target.y - geom.p0.y) < 0.5) return true;
      this.commitCadShape(this._createCadShapeObject({
        cadKind: "line",
        x1: this._cadRound(geom.p0.x),
        y1: this._cadRound(geom.p0.y),
        x2: this._cadRound(target.x),
        y2: this._cadRound(target.y)
      }));
      return true;
    }

    if (tool === "cad:dimension") {
      const target = geom?.target || pt;
      if (Math.hypot(target.x - geom.p0.x, target.y - geom.p0.y) < 0.5) return true;
      this.commitCadShape(this._createCadShapeObject({
        cadKind: "dimension",
        x1: this._cadRound(geom.p0.x),
        y1: this._cadRound(geom.p0.y),
        x2: this._cadRound(target.x),
        y2: this._cadRound(target.y)
      }));
      return true;
    }

    if (tool === "cad:polyline") {
      const target = geom?.target || pt;
      const lastPt = this.cadDraft.points[this.cadDraft.points.length - 1];
      if (Math.hypot(target.x - lastPt.x, target.y - lastPt.y) >= 0.5) {
        const firstPt = this.cadDraft.points[0];
        if (this.cadDraft.points.length >= 3 && Math.hypot(target.x - firstPt.x, target.y - firstPt.y) <= 2) {
          this.finishCadPolyline(true);
          return true;
        }
        this.cadDraft.points.push({ x: target.x, y: target.y });
        this.cadDraft.inputBuf0 = "";
        this.cadDraft.inputBuf1 = "";
        this.cadDraft.inputField = 0;
        this.updateCadHud();
        this.renderSvgLayer();
      }
      return true;
    }

    if (tool === "cad:rect") {
      if (!geom || geom.w < 0.5 || geom.h < 0.5) return true;
      this.commitCadShape(this._createCadShapeObject({
        cadKind: "rect",
        x: geom.x,
        y: geom.y,
        w: geom.w,
        h: geom.h
      }));
      return true;
    }

    if (tool === "cad:circle") {
      if (!geom || geom.r < 0.5) return true;
      this.commitCadShape(this._createCadShapeObject({
        cadKind: "circle",
        cx: this._cadRound(geom.center.x),
        cy: this._cadRound(geom.center.y),
        r: geom.r
      }));
      return true;
    }

    if (tool === "cad:polygon") {
      if (!geom || geom.r < 0.5) return true;
      this.commitCadShape(this._createCadShapeObject({
        cadKind: "polygon",
        cx: this._cadRound(geom.center.x),
        cy: this._cadRound(geom.center.y),
        r: geom.r,
        sides: geom.sides,
        rotation: geom.rotation,
        points: geom.points
      }));
      return true;
    }

    if (tool === "cad:arc") {
      if (this.cadDraft.points.length === 1) {
        if (Math.hypot(pt.x - this.cadDraft.points[0].x, pt.y - this.cadDraft.points[0].y) < 0.5) return true;
        this.cadDraft.points.push({ x: pt.x, y: pt.y });
        this.updateCadHud();
        this.renderSvgLayer();
        return true;
      }
      if (this.cadDraft.points.length >= 2) {
        const p1 = this.cadDraft.points[0];
        const pm = this.cadDraft.points[1];
        const p2 = { x: pt.x, y: pt.y };
        if (Math.hypot(p2.x - pm.x, p2.y - pm.y) < 0.5) return true;
        const arc = this.computeArcFrom3Points(p1, pm, p2);
        this.commitCadShape(this._createCadShapeObject({
          cadKind: "arc",
          ...arc
        }));
        return true;
      }
    }

    return true;
  },

  onCadPointerMove(e) {
    if (!this.board || !this.isCadTool(this.activeTool) || this.radialOpened) return false;
    const d = this.cadDraft;
    const origin = (d && d.points?.length)
      ? (d.tool === "cad:rect" || d.tool === "cad:circle" || d.tool === "cad:polygon"
          ? d.points[0]
          : d.points[d.points.length - 1])
      : null;

    const pt = this.resolveCadPointFromClient(e.clientX, e.clientY, { origin, shiftKey: e.shiftKey });
    this.cadHoverSnap = pt.snap;
    if (d) {
      d.cursor = { x: pt.x, y: pt.y };
      d.clientX = e.clientX;
      d.clientY = e.clientY;
      d.snap = pt.snap;
      d.shiftKey = !!e.shiftKey;
      this.updateCadHud();
    } else {
      this.updateCadHoverHud(e.clientX, e.clientY, pt);
    }
    this.renderSvgLayer();
    return true;
  },

  onCadDoubleClick(e) {
    if (this.cadDraft && this.cadDraft.tool === "cad:polyline") {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      this.finishCadPolyline(false);
      return true;
    }
    return false;
  },

  onCadKeyDown(e) {
    if (!this.board) return false;
    const inCad = this.isCadTool(this.activeTool) || !!this.cadDraft;
    if (!inCad && e.key !== "F8") return false;

    if (e.key === "F8") {
      e.preventDefault();
      this.cadOrtho = !this.cadOrtho;
      if (this.cadDraft) this.updateCadHud();
      this.renderSvgLayer?.();
      if (typeof showToast === "function") {
        showToast(this.cadOrtho ? "Modo Ortho (90°) ativado." : "Modo Ortho desativado.", "info");
      }
      return true;
    }

    if (!inCad) return false;

    if (e.key === "Escape") {
      e.preventDefault();
      if (this.cadDraft) {
        this.cancelCadDraft(false);
      } else {
        this.cancelCadDraft(true);
      }
      return true;
    }

    const d = this.cadDraft;
    if (!d) return false;

    if (e.key === "Tab") {
      e.preventDefault();
      d.inputField = d.inputField === 0 ? 1 : 0;
      this.updateCadHud();
      return true;
    }

    if (e.key === "Backspace") {
      e.preventDefault();
      if (d.inputField === 0) d.inputBuf0 = d.inputBuf0.slice(0, -1);
      else d.inputBuf1 = d.inputBuf1.slice(0, -1);
      this.updateCadHud();
      this.renderSvgLayer();
      return true;
    }

    if ((e.key === "c" || e.key === "C") && d.tool === "cad:polyline" && d.points.length >= 3) {
      e.preventDefault();
      this.finishCadPolyline(true);
      return true;
    }

    if (/^[0-9.\-]$/.test(e.key)) {
      e.preventDefault();
      const key = d.inputField === 0 ? "inputBuf0" : "inputBuf1";
      if (e.key === "." && d[key].includes(".")) return true;
      if (e.key === "-" && d[key].length > 0) return true;
      d[key] += e.key;
      this.updateCadHud();
      this.renderSvgLayer();
      return true;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const hasNumeric = this._parseCadNumeric(d.inputBuf0) !== null || this._parseCadNumeric(d.inputBuf1) !== null;
      if (d.tool === "cad:polyline" && !hasNumeric) {
        this.finishCadPolyline(false);
        return true;
      }
      const geom = this.computeCadDraftGeometry();
      if (!geom) return true;

      if (d.tool === "cad:line" || d.tool === "cad:dimension") {
        if (Math.hypot(geom.target.x - geom.p0.x, geom.target.y - geom.p0.y) >= 0.5) {
          this.commitCadShape(this._createCadShapeObject({
            cadKind: d.tool === "cad:dimension" ? "dimension" : "line",
            x1: this._cadRound(geom.p0.x),
            y1: this._cadRound(geom.p0.y),
            x2: this._cadRound(geom.target.x),
            y2: this._cadRound(geom.target.y)
          }));
        }
        return true;
      }
      if (d.tool === "cad:polyline" && hasNumeric) {
        const last = d.points[d.points.length - 1];
        if (Math.hypot(geom.target.x - last.x, geom.target.y - last.y) >= 0.5) {
          d.points.push({ x: geom.target.x, y: geom.target.y });
          d.inputBuf0 = "";
          d.inputBuf1 = "";
          d.inputField = 0;
          this.updateCadHud();
          this.renderSvgLayer();
        }
        return true;
      }
      if (d.tool === "cad:rect" && geom.w >= 0.5 && geom.h >= 0.5) {
        this.commitCadShape(this._createCadShapeObject({
          cadKind: "rect",
          x: geom.x,
          y: geom.y,
          w: geom.w,
          h: geom.h
        }));
        return true;
      }
      if (d.tool === "cad:circle" && geom.r >= 0.5) {
        this.commitCadShape(this._createCadShapeObject({
          cadKind: "circle",
          cx: this._cadRound(geom.center.x),
          cy: this._cadRound(geom.center.y),
          r: geom.r
        }));
        return true;
      }
      if (d.tool === "cad:polygon" && geom.r >= 0.5) {
        this.commitCadShape(this._createCadShapeObject({
          cadKind: "polygon",
          cx: this._cadRound(geom.center.x),
          cy: this._cadRound(geom.center.y),
          r: geom.r,
          sides: geom.sides,
          rotation: geom.rotation,
          points: geom.points
        }));
        return true;
      }
      return true;
    }

    return false;
  },

  _ensureCadHudEl() {
    const vp = document.getElementById("board-viewport");
    if (!vp) return null;
    let hud = document.getElementById("board-cad-hud");
    if (!hud) {
      hud = document.createElement("div");
      hud.id = "board-cad-hud";
      hud.style.cssText = "position:absolute; z-index:45; pointer-events:none; display:none; align-items:center; gap:6px; padding:4px 8px; border-radius:8px; background:rgba(15,23,42,0.94); color:#f8fafc; border:1px solid #334155; font-family:ui-monospace,monospace; font-size:11px; font-weight:600; box-shadow:0 8px 20px rgba(2,6,23,0.35); white-space:nowrap;";
      vp.appendChild(hud);
    }
    return hud;
  },

  hideCadHud() {
    const hud = document.getElementById("board-cad-hud");
    if (hud) hud.style.display = "none";
  },

  _positionCadHud(hud, clientX, clientY) {
    const vp = document.getElementById("board-viewport");
    if (!vp || !hud) return;
    const rect = vp.getBoundingClientRect();
    const x = Math.max(8, Math.min(rect.width - 230, (clientX - rect.left) + 16));
    const y = Math.max(8, Math.min(rect.height - 44, (clientY - rect.top) + 18));
    hud.style.left = `${Math.round(x)}px`;
    hud.style.top = `${Math.round(y)}px`;
  },

  _cadSnapBadgeText(snap) {
    if (!snap) return "";
    const labels = {
      endpoint: { txt: "ENDPOINT", color: "#4ade80" },
      midpoint: { txt: "MIDPOINT", color: "#22d3ee" },
      center: { txt: "CENTER", color: "#facc15" },
      intersection: { txt: "INTERSEC", color: "#f87171" },
      perpendicular: { txt: "PERP", color: "#c084fc" }
    };
    const info = labels[snap.kind] || { txt: "SNAP", color: "#94a3b8" };
    return `<span style="color:${info.color}; font-size:10px; font-weight:700; margin-left:2px;">[${info.txt}]</span>`;
  },

  updateCadHoverHud(clientX, clientY, pt) {
    const hud = this._ensureCadHudEl();
    if (!hud) return;
    if (!pt?.snap && !this.cadOrtho) {
      hud.style.display = "none";
      return;
    }
    const parts = [];
    if (pt?.snap) parts.push(this._cadSnapBadgeText(pt.snap));
    if (this.cadOrtho) parts.push(`<span style="color:#38bdf8; font-size:10px;">ORTHO</span>`);
    hud.innerHTML = `<span style="color:#cbd5e1;">X:${Math.round(pt.x)} Y:${Math.round(pt.y)}</span>` + parts.join(" ");
    hud.style.display = "inline-flex";
    this._positionCadHud(hud, clientX, clientY);
  },

  updateCadHud() {
    const d = this.cadDraft;
    const hud = this._ensureCadHudEl();
    if (!hud || !d) {
      if (hud) hud.style.display = "none";
      return;
    }
    const geom = this.computeCadDraftGeometry();
    const boxStyle = (active) => active
      ? "padding:1px 5px; border-radius:4px; background:#1e293b; border:1px solid #38bdf8; color:#ffffff;"
      : "padding:1px 4px; border-radius:4px; color:#cbd5e1;";

    let body = "";
    if (d.tool === "cad:line" || d.tool === "cad:polyline" || d.tool === "cad:dimension") {
      const lTxt = d.inputBuf0 !== "" ? d.inputBuf0 : (geom ? geom.len.toFixed(1) : "0.0");
      const aTxt = d.inputBuf1 !== "" ? d.inputBuf1 : (geom ? geom.angleDeg.toFixed(1) : "0.0");
      body = `<span style="${boxStyle(d.inputField === 0)}">L: ${escapeHtml(lTxt)}px</span>`
        + `<span style="${boxStyle(d.inputField === 1)}">∠: ${escapeHtml(aTxt)}°</span>`;
      if (d.tool === "cad:polyline") {
        body += `<span style="color:#94a3b8; font-size:10px;">(${d.points.length} pts${d.points.length >= 3 ? " • C fecha" : ""})</span>`;
      }
    } else if (d.tool === "cad:rect") {
      const wTxt = d.inputBuf0 !== "" ? d.inputBuf0 : (geom ? geom.w.toFixed(1) : "0.0");
      const hTxt = d.inputBuf1 !== "" ? d.inputBuf1 : (geom ? geom.h.toFixed(1) : "0.0");
      body = `<span style="${boxStyle(d.inputField === 0)}">L: ${escapeHtml(wTxt)}px</span>`
        + `<span style="${boxStyle(d.inputField === 1)}">A: ${escapeHtml(hTxt)}px</span>`;
    } else if (d.tool === "cad:circle" || d.tool === "cad:polygon") {
      const rTxt = d.inputBuf0 !== "" ? d.inputBuf0 : (geom ? geom.r.toFixed(1) : "0.0");
      const degVal = geom ? ((-geom.rotation * 180 / Math.PI) % 360 + 360) % 360 : 0;
      const aTxt = d.inputBuf1 !== "" ? d.inputBuf1 : degVal.toFixed(1);
      body = `<span style="${boxStyle(d.inputField === 0)}">R: ${escapeHtml(rTxt)}px</span>`;
      if (d.tool === "cad:polygon") {
        body += `<span style="${boxStyle(d.inputField === 1)}">∠: ${escapeHtml(aTxt)}°</span>`
          + `<span style="color:#a5b4fc; font-size:10px;">${this.cadPolygonSides} lados</span>`;
      }
    } else if (d.tool === "cad:arc") {
      if (d.points.length === 1) {
        body = `<span style="color:#e2e8f0;">Arco 2/3: clique no ponto da curva</span>`;
      } else {
        const rTxt = geom?.arc?.r ? `${geom.arc.r.toFixed(1)}px` : "--";
        body = `<span style="color:#e2e8f0;">Arco 3/3: clique no fim (R: ${rTxt})</span>`;
      }
    }

    const orthoBadge = (this.cadOrtho || d.shiftKey)
      ? `<span style="color:#38bdf8; font-size:10px; font-weight:700;">ORTHO</span>`
      : "";
    const snapBadge = this._cadSnapBadgeText(d.snap);

    hud.innerHTML = body + orthoBadge + snapBadge;
    hud.style.display = "inline-flex";
    this._positionCadHud(hud, d.clientX || 0, d.clientY || 0);
  },

  buildCadShapeSvgMarkup(item, opts = {}) {
    if (!item) return "";
    const forBoard = !!opts.forBoard;
    const isSel = !!opts.isSelected;
    const forIcon = !!opts.forIcon;
    const hex = opts.overrideStrokeHex || this.resolveStrokeHex(item.colorId || "ink");
    const baseSw = Number(item.width) || 2;
    const sw = opts.strokeWidthOverride || (forIcon ? Math.max(baseSw, 3) : baseSw);
    const dashAttr = item.dashed ? ' stroke-dasharray="7 5"' : "";
    const veAttr = forBoard ? "" : ' vector-effect="non-scaling-stroke"';
    const k = item.cadKind;

    let shapeEl = "";
    let hitEl = "";
    let selEl = "";

    if (k === "line") {
      const x1 = Number(item.x1) || 0, y1 = Number(item.y1) || 0;
      const x2 = Number(item.x2) || 0, y2 = Number(item.y2) || 0;
      shapeEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round"${dashAttr}${veAttr} />`;
      if (forBoard) {
        hitEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" stroke-linecap="round" />`;
        if (isSel) selEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" stroke-linecap="round" pointer-events="none" />`;
      }
    } else if (k === "polyline" || k === "polygon") {
      const pts = k === "polygon" && (!item.points || !item.points.length)
        ? this.computeRegularPolygonPoints(item.cx || 0, item.cy || 0, item.r || 10, item.sides || 6, item.rotation ?? -Math.PI / 2)
        : (item.points || []);
      const ptsStr = pts.map(p => `${p[0]},${p[1]}`).join(" ");
      const tag = (k === "polygon" || item.closed) ? "polygon" : "polyline";
      shapeEl = `<${tag} points="${ptsStr}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${veAttr} />`;
      if (forBoard) {
        hitEl = `<${tag} points="${ptsStr}" fill="none" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" stroke-linecap="round" stroke-linejoin="round" />`;
        if (isSel) selEl = `<${tag} points="${ptsStr}" fill="none" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;
      }
    } else if (k === "rect") {
      const x = Number(item.x) || 0, y = Number(item.y) || 0;
      const w = Math.max(0.5, Number(item.w) || 0), h = Math.max(0.5, Number(item.h) || 0);
      shapeEl = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="miter"${dashAttr}${veAttr} />`;
      if (forBoard) {
        hitEl = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" />`;
        if (isSel) selEl = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" pointer-events="none" />`;
      }
    } else if (k === "circle") {
      const cx = Number(item.cx) || 0, cy = Number(item.cy) || 0, r = Math.max(0.5, Number(item.r) || 0);
      shapeEl = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${hex}" stroke-width="${sw}"${dashAttr}${veAttr} />`;
      if (forBoard) {
        hitEl = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" />`;
        if (isSel) selEl = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" pointer-events="none" />`;
      }
    } else if (k === "arc") {
      const g = (item.cx !== undefined && item.r > 0 && item.sweep !== undefined && !item.collinear)
        ? item
        : this.computeArcFrom3Points(
            { x: item.x1, y: item.y1 },
            { x: item.xm ?? (item.x1 + item.x2) / 2, y: item.ym ?? (item.y1 + item.y2) / 2 },
            { x: item.x2, y: item.y2 }
          );
      const dStr = (g.collinear || !g.r || g.r > 1e6)
        ? `M ${g.x1} ${g.y1} L ${g.x2} ${g.y2}`
        : `M ${g.x1} ${g.y1} A ${g.r} ${g.r} 0 ${g.largeArc} ${g.sweep} ${g.x2} ${g.y2}`;
      shapeEl = `<path d="${dStr}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round"${dashAttr}${veAttr} />`;
      if (forBoard) {
        hitEl = `<path d="${dStr}" fill="none" stroke="transparent" stroke-width="${Math.max(14, sw + 10)}" stroke-linecap="round" />`;
        if (isSel) selEl = `<path d="${dStr}" fill="none" stroke="#2563eb" stroke-opacity="0.32" stroke-width="${sw + 6}" stroke-linecap="round" pointer-events="none" />`;
      }
    } else if (k === "dimension") {
      const x1 = Number(item.x1) || 0, y1 = Number(item.y1) || 0;
      const x2 = Number(item.x2) || 0, y2 = Number(item.y2) || 0;
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const ux = len > 1e-4 ? dx / len : 1, uy = len > 1e-4 ? dy / len : 0;
      const nx = -uy, ny = ux;
      const tick = 7;
      let deg = -Math.atan2(dy, dx) * (180 / Math.PI);
      if (deg < 0) deg += 360;
      const label = `${len.toFixed(1)}px ∠${deg.toFixed(0)}°`;
      const mx = (x1 + x2) / 2 + nx * 13;
      const my = (y1 + y2) / 2 + ny * 13;
      const bgFill = this.isDarkMode?.() ? "#0f172a" : "#ffffff";
      const dimHex = opts.overrideStrokeHex || "#0284c7";
      shapeEl = `
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${dimHex}" stroke-width="${Math.max(1.5, sw)}" stroke-dasharray="4 3"${veAttr} />
        <line x1="${x1 - nx * tick}" y1="${y1 - ny * tick}" x2="${x1 + nx * tick}" y2="${y1 + ny * tick}" stroke="${dimHex}" stroke-width="${Math.max(1.5, sw)}"${veAttr} />
        <line x1="${x2 - nx * tick}" y1="${y2 - ny * tick}" x2="${x2 + nx * tick}" y2="${y2 + ny * tick}" stroke="${dimHex}" stroke-width="${Math.max(1.5, sw)}"${veAttr} />
        ${!forIcon ? `
          <rect x="${mx - 42}" y="${my - 9}" width="84" height="18" rx="4" fill="${bgFill}" fill-opacity="0.92" stroke="${dimHex}" stroke-width="1" />
          <text x="${mx}" y="${my}" text-anchor="middle" dominant-baseline="central" fill="${dimHex}" font-size="10.5" font-weight="700" font-family="ui-monospace,monospace">${escapeHtml(label)}</text>
        ` : ""}
      `;
      if (forBoard) {
        hitEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="16" />`;
        if (isSel) selEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2563eb" stroke-opacity="0.32" stroke-width="8" pointer-events="none" />`;
      }
    }

    if (!forBoard) return shapeEl;
    return `<g data-cad-id="${item.id}" style="cursor:move; pointer-events:all;">${hitEl}${selEl}${shapeEl}</g>`;
  },

  _renderCadSnapMarker(snap) {
    if (!snap) return "";
    const zoom = this.board?.viewport?.zoom || 1;
    const s = 5.5 / zoom;
    const sw = 2 / zoom;
    const x = snap.x;
    const y = snap.y;
    if (snap.kind === "endpoint") {
      return `<rect x="${x - s}" y="${y - s}" width="${s * 2}" height="${s * 2}" fill="rgba(34,197,94,0.22)" stroke="#22c55e" stroke-width="${sw}" />`;
    }
    if (snap.kind === "midpoint") {
      return `<polygon points="${x},${y - s * 1.25} ${x + s * 1.15},${y + s * 0.95} ${x - s * 1.15},${y + s * 0.95}" fill="rgba(6,182,212,0.22)" stroke="#06b6d4" stroke-width="${sw}" />`;
    }
    if (snap.kind === "center") {
      return `<circle cx="${x}" cy="${y}" r="${s * 1.15}" fill="rgba(234,179,8,0.2)" stroke="#eab308" stroke-width="${sw}" />`;
    }
    if (snap.kind === "intersection") {
      return `<g stroke="#ef4444" stroke-width="${sw * 1.15}" stroke-linecap="round"><line x1="${x - s}" y1="${y - s}" x2="${x + s}" y2="${y + s}" /><line x1="${x + s}" y1="${y - s}" x2="${x - s}" y2="${y + s}" /></g>`;
    }
    if (snap.kind === "perpendicular") {
      return `<g stroke="#a855f7" stroke-width="${sw}"><line x1="${x - s}" y1="${y + s}" x2="${x + s}" y2="${y + s}" /><line x1="${x}" y1="${y + s}" x2="${x}" y2="${y - s}" /><rect x="${x}" y="${y + s * 0.1}" width="${s * 0.9}" height="${s * 0.9}" fill="none" /></g>`;
    }
    return "";
  },

  renderCadOverlaySvg() {
    if (!this.board) return "";
    let previewHtml = "";
    const d = this.cadDraft;
    const zoom = this.board.viewport?.zoom || 1;
    const sw = Math.max(1.5, Number(this.drawWidth) || 2);

    if (d && d.points?.length) {
      const geom = this.computeCadDraftGeometry();
      const hex = this.resolveStrokeHex(this.drawColorId || "ink");
      if (d.tool === "cad:line" || d.tool === "cad:dimension") {
        if (geom) {
          previewHtml += this.buildCadShapeSvgMarkup({
            cadKind: d.tool === "cad:dimension" ? "dimension" : "line",
            x1: geom.p0.x,
            y1: geom.p0.y,
            x2: geom.target.x,
            y2: geom.target.y,
            colorId: this.drawColorId || "ink",
            width: sw,
            dashed: true
          }, { forBoard: false, overrideStrokeHex: d.tool === "cad:dimension" ? "#0284c7" : hex });
        }
      } else if (d.tool === "cad:polyline") {
        const committed = d.points.map(p => [p.x, p.y]);
        if (committed.length >= 2) {
          previewHtml += `<polyline points="${committed.map(p => `${p[0]},${p[1]}`).join(" ")}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`;
        }
        if (geom) {
          previewHtml += `<line x1="${geom.p0.x}" y1="${geom.p0.y}" x2="${geom.target.x}" y2="${geom.target.y}" stroke="${hex}" stroke-width="${sw}" stroke-dasharray="6 4" stroke-linecap="round" />`;
        }
      } else if (d.tool === "cad:rect" && geom) {
        previewHtml += `<rect x="${geom.x}" y="${geom.y}" width="${Math.max(0.5, geom.w)}" height="${Math.max(0.5, geom.h)}" fill="rgba(59,130,246,0.06)" stroke="${hex}" stroke-width="${sw}" stroke-dasharray="6 4" />`;
      } else if (d.tool === "cad:circle" && geom) {
        previewHtml += `<line x1="${geom.center.x}" y1="${geom.center.y}" x2="${d.cursor.x}" y2="${d.cursor.y}" stroke="#64748b" stroke-width="${1 / zoom}" stroke-dasharray="4 3" />`;
        previewHtml += `<circle cx="${geom.center.x}" cy="${geom.center.y}" r="${Math.max(0.5, geom.r)}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-dasharray="6 4" />`;
      } else if (d.tool === "cad:polygon" && geom?.points?.length) {
        previewHtml += `<line x1="${geom.center.x}" y1="${geom.center.y}" x2="${d.cursor.x}" y2="${d.cursor.y}" stroke="#64748b" stroke-width="${1 / zoom}" stroke-dasharray="4 3" />`;
        previewHtml += `<polygon points="${geom.points.map(p => `${p[0]},${p[1]}`).join(" ")}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-dasharray="6 4" />`;
      } else if (d.tool === "cad:arc" && geom) {
        if (geom.step === 1) {
          previewHtml += `<line x1="${geom.p1.x}" y1="${geom.p1.y}" x2="${geom.pm.x}" y2="${geom.pm.y}" stroke="${hex}" stroke-width="${sw}" stroke-dasharray="5 4" />`;
        } else if (geom.arc) {
          previewHtml += this.buildCadShapeSvgMarkup({ cadKind: "arc", ...geom.arc, width: sw, dashed: true, colorId: this.drawColorId || "ink" }, { forBoard: false, overrideStrokeHex: hex });
        }
      }
    }

    const activeSnap = d?.snap || this.cadHoverSnap;
    const snapHtml = activeSnap ? this._renderCadSnapMarker(activeSnap) : "";
    return `<g id="board-cad-overlay" pointer-events="none">${previewHtml}${snapHtml}</g>`;
  },

  setSelectedCadColor(colorId) {
    const single = this.getSingleSelected();
    if (single?.kind !== "cad") return;
    const item = (this.board?.cadShapes || []).find(c => c.id === single.id);
    if (!item || item.colorId === colorId) return;
    this.pushHistory();
    item.colorId = colorId;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.checkCustomShapeBounds?.();
  },

  toggleSelectedCadDashed() {
    const single = this.getSingleSelected();
    if (single?.kind !== "cad") return;
    const item = (this.board?.cadShapes || []).find(c => c.id === single.id);
    if (!item) return;
    this.pushHistory();
    item.dashed = !item.dashed;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  onCadPolygonSidesWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 1 : -1;
    const next = Math.max(3, Math.min(16, (this.cadPolygonSides || 6) + delta));
    if (next === this.cadPolygonSides) return;
    this.cadPolygonSides = next;
    const label = `Polígono Regular • ${next} lados (role o mouse)`;
    const btn = document.querySelector('#board-context-menu [data-item-id="cad:polygon"]');
    if (btn) {
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
      const badgeEl = btn.querySelector("[data-draw-width-badge]");
      if (badgeEl) badgeEl.textContent = String(next);
    }
    const cap = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (cap && this.contextMenuHoverId === "cad:polygon") {
      cap.textContent = label;
      cap.setAttribute("data-visible", "true");
    }
  }
});
