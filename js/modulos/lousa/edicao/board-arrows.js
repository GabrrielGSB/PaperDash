// PaperDash BoardEditor - board-arrows.js
/* As setas: os pontos de encaixe, a ligação com os elementos, o caminho e o desenho. */
Object.assign(BoardEditor, {
  NO_HEAD_BLOCKS: new Set(["cpp", "cpp-input", "cpp-func", "cpp-op", "cpp-output", "cpp-matrix", "cpp-class", "cpp-if", "cpp-switch", "cpp-for", "cpp-while", "cpp-do-while", "cpp-global", "cpp-random", "cpp-cast", "cpp-delay", "cpp-struct", "cpp-string", "cpp-math", "cpp-ternary", "cpp-map", "cpp-set", "cpp-adapter", "cpp-vector", "cpp-stdin", "cpp-plot", "cpp-csv", "cpp-group", "cpp-loop-iter", "cpp-loop-ret", "custom-shape"]),

  ANCHOR_POINTS: (() => {
    const box = [
      { rx: 0, ry: 0 },
      { rx: 0.5, ry: 0 },
      { rx: 1, ry: 0 },
      { rx: 1, ry: 0.5 },
      { rx: 1, ry: 1 },
      { rx: 0.5, ry: 1 },
      { rx: 0, ry: 1 },
      { rx: 0, ry: 0.5 }
    ];
    return {
      rect: box,
      text: box,
      image: box,
      ellipse: [
        { rx: 0.5, ry: 0 },
        { rx: 0.854, ry: 0.146 },
        { rx: 1, ry: 0.5 },
        { rx: 0.854, ry: 0.854 },
        { rx: 0.5, ry: 1 },
        { rx: 0.146, ry: 0.854 },
        { rx: 0, ry: 0.5 },
        { rx: 0.146, ry: 0.146 }
      ],
      diamond: [
        { rx: 0.5, ry: 0.02 },
        { rx: 0.74, ry: 0.26 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.74, ry: 0.74 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.26, ry: 0.74 },
        { rx: 0.02, ry: 0.5 },
        { rx: 0.26, ry: 0.26 }
      ],
      pill: [
        { rx: 0.5, ry: 0 },
        { rx: 0.85, ry: 0.14 },
        { rx: 1, ry: 0.5 },
        { rx: 0.85, ry: 0.86 },
        { rx: 0.5, ry: 1 },
        { rx: 0.15, ry: 0.86 },
        { rx: 0, ry: 0.5 },
        { rx: 0.15, ry: 0.14 }
      ],
      parallelogram: [
        { rx: 0.16, ry: 0.02 },
        { rx: 0.57, ry: 0.02 },
        { rx: 0.98, ry: 0.02 },
        { rx: 0.91, ry: 0.5 },
        { rx: 0.84, ry: 0.98 },
        { rx: 0.43, ry: 0.98 },
        { rx: 0.02, ry: 0.98 },
        { rx: 0.09, ry: 0.5 }
      ],
      document: [
        { rx: 0.02, ry: 0.02 },
        { rx: 0.5, ry: 0.02 },
        { rx: 0.98, ry: 0.02 },
        { rx: 0.98, ry: 0.45 },
        { rx: 0.98, ry: 0.82 },
        { rx: 0.5, ry: 0.86 },
        { rx: 0.02, ry: 0.88 },
        { rx: 0.02, ry: 0.45 }
      ],
      database: [
        { rx: 0.5, ry: 0.02 },
        { rx: 0.98, ry: 0.16 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.98, ry: 0.84 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.02, ry: 0.84 },
        { rx: 0.02, ry: 0.5 },
        { rx: 0.02, ry: 0.16 }
      ],
      hexagon: [
        { rx: 0.14, ry: 0.02 },
        { rx: 0.5, ry: 0.02 },
        { rx: 0.86, ry: 0.02 },
        { rx: 0.98, ry: 0.5 },
        { rx: 0.86, ry: 0.98 },
        { rx: 0.5, ry: 0.98 },
        { rx: 0.14, ry: 0.98 },
        { rx: 0.02, ry: 0.5 }
      ]
    };
  })(),


  getNodeAnchors(node) {
    if (node?.type === "frame") return []; // uma região não recebe setas: elas são do que está dentro
    const anchors = this.getUprightNodeAnchors(node);
    if (!node?.angle) return anchors;
    return anchors.map(a => {
      const [x, y] = this.fromNodeSpace(a.x, a.y, node);
      return { ...a, x: Math.round(x), y: Math.round(y) };
    });
  },


  // Os pontos de encaixe como se o bloco não estivesse girado
  getUprightNodeAnchors(node) {
    if (!node) return [];
    if (node.type === "cpp-func") {
      return this.getCppFuncAnchors(node);
    }
    if (node.type === "cpp-input") {
      return this.getCppInputAnchors(node);
    }
    if (node.type === "cpp-output") {
      return this.getCppOutputAnchors(node);
    }
    if (node.type === "cpp-op") {
      return this.getCppOpAnchors(node);
    }
    if (node.type === "cpp-matrix") {
      return this.getCppMatrixAnchors(node);
    }
    if (node.type === "cpp-class" || node.type === "cpp-global" || node.type === "cpp-struct" || node.type === "cpp-stdin") {
      return [];
    }
    if (node.type === "cpp-if") {
      return this.getCppIfAnchors(node);
    }
    if (node.type === "cpp-switch") {
      return this.getCppSwitchAnchors(node);
    }
    if (node.type === "cpp-for" || node.type === "cpp-while" || node.type === "cpp-do-while") {
      return this.getCppLoopAnchors(node);
    }
    if (node.type === "cpp-random") {
      return this.getCppRandomAnchors(node);
    }
    if (node.type === "cpp-cast") {
      return this.getCppCastAnchors(node);
    }
    if (node.type === "cpp-delay") {
      return this.getCppDelayAnchors(node);
    }
    if (node.type === "cpp-string") {
      return this.getCppStringAnchors(node);
    }
    if (node.type === "cpp-vector") {
      return this.getCppVectorAnchors(node);
    }
    if (node.type === "cpp-math") {
      return this.getCppMathAnchors(node);
    }
    if (node.type === "cpp-ternary") {
      return this.getCppTernaryAnchors(node);
    }
    if (node.type === "cpp-map") {
      return this.getCppMapAnchors(node);
    }
    if (node.type === "cpp-set") {
      return this.getCppSetAnchors(node);
    }
    if (node.type === "cpp-adapter") {
      return this.getCppAdapterAnchors(node);
    }
    if (node.type === "cpp-loop-iter") {
      return this.getCppLoopIterAnchors(node);
    }
    if (node.type === "cpp-loop-ret") {
      return this.getCppLoopRetAnchors(node);
    }
    if (node.type === "cpp-plot") {
      return this.getCppPlotAnchors(node);
    }
    if (node.type === "cpp-csv") {
      return this.getCppCsvAnchors(node);
    }
    if (node.type === "cpp-group") {
      return this.getCppGroupAnchors(node);
    }
    if (node.type === "custom-shape") {
      return this.getCustomShapeAnchors(node);
    }
    if (this.isSolidNode(node)) return this.getSolidAnchors(node);
    const pts = this.ANCHOR_POINTS[node.type];
    if (!pts) return [];
    return pts.map(p => {
      const [ax, ay] = this.nodeBindPoint(node, p.rx, p.ry);
      return {
        nodeId: node.id,
        rx: p.rx,
        ry: p.ry,
        x: Math.round(ax),
        y: Math.round(ay)
      };
    });
  },

  // Ponto exato de encaixe no espaço do bloco (nos cantos do retângulo arredondado, encosta na curva do border-radius)
  nodeBindPoint(node, rx, ry) {
    if (node?.type === "rect" && (rx === 0 || rx === 1) && (ry === 0 || ry === 1)) {
      const r = Math.min(14, (Number(node.w) || 0) / 2, (Number(node.h) || 0) / 2);
      const d = r * (1 - Math.SQRT1_2);
      return [node.x + (rx === 0 ? d : node.w - d), node.y + (ry === 0 ? d : node.h - d)];
    }
    return [node.x + node.w * rx, node.y + node.h * ry];
  },

  // Ponto interno (atrás do bloco) para onde a extremidade presa da seta se estende sem deixar vão na borda
  boundArrowInsetPoint(a, endKey, noHead = false) {
    if (endKey === "endBind" && !noHead) return null;
    const bind = a?.[endKey];
    if (!bind?.nodeId || bind.portId) return null;
    const n = this.nodeById(bind.nodeId);
    if (!n) return null;
    if (n.type === "frame" || n.type === "spice-symbol" || n.type === "image" || n.type === "custom-shape" || n.type?.startsWith("cpp") || this.isSolidNode?.(n)) return null;
    if (n.type === "text" && (!n.color || n.color === "neutral")) return null;
    const { noFill, fillOpacity } = this.getNodeShapeStyleProps ? this.getNodeShapeStyleProps(n) : { noFill: false, fillOpacity: 1 };
    if (noFill || fillOpacity < 1) return null;
    if (a.manualOrder) {
      const depth = this._depth || this.depthReader?.();
      if (depth && depth("arrow", a) >= depth("node", n)) return null;
    }
    const px = endKey === "startBind" ? a.x1 : a.x2;
    const py = endKey === "startBind" ? a.y1 : a.y2;
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    const dx = cx - px, dy = cy - py, len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const inset = Math.min(12, Math.min(n.w, n.h) * 0.25, len * 0.5);
    return [Number((px + (dx / len) * inset).toFixed(1)), Number((py + (dy / len) * inset).toFixed(1))];
  },


  findNearestNodeAnchor(wx, wy) {
    if (!this.board) return null;
    const zoom = this.board.viewport?.zoom || 1;
    const maxDist = this.ANCHOR_RADIUS_PX / zoom;
    let best = null;
    let bestDist = maxDist;
    for (const n of this.itemsNear("node", wx, wy, maxDist + 60)) {
      if (this.isHidden(n)) continue;
      for (const a of this.getNodeAnchors(n)) {
        const d = Math.hypot(wx - a.x, wy - a.y);
        if (d <= bestDist) {
          bestDist = d;
          best = a;
        }
      }
    }
    return best;
  },


  // Primeiro os encaixes dos blocos; depois, o corpo de outra seta. selfId: a seta dona da ponta, se já existe
  resolveArrowEndpointSnap(wp, shiftHeld, selfId = null) {
    if (!shiftHeld) {
      const anchor = this.findNearestNodeAnchor(wp.x, wp.y);
      if (anchor) {
        return {
          x: anchor.x,
          y: anchor.y,
          bind: anchor.portId
            ? { nodeId: anchor.nodeId, rx: anchor.rx, ry: anchor.ry, portId: anchor.portId }
            : { nodeId: anchor.nodeId, rx: anchor.rx, ry: anchor.ry }
        };
      }
      const joint = this.findArrowJoint(wp.x, wp.y, selfId);
      if (joint) return joint;
      return { x: this.snap(wp.x), y: this.snap(wp.y), bind: null };
    }
    return { x: Math.round(wp.x), y: Math.round(wp.y), bind: null };
  },


  // Leva as pontas presas para o lugar delas. only: só as setas destes blocos (ids). Devolve true se alguma mudou
  // among: só estas setas
  syncBoundArrows(only = null, among = null) {
    if (!this.board) return false;
    let changed = false;
    const list = among || (only ? new Set([...only].flatMap(id => this.arrowsOf(id))) : this.board.arrows);
    const spots = new Map(); // os encaixes de um bloco servem para todas as setas dele
    const settle = (arr, key, x, y) => {
      const bind = arr[key];
      if (!bind || bind.arrowId) return false;
      const n = this.nodeById(bind.nodeId);
      if (!n) { delete arr[key]; return true; }
      let at = null;
      if (bind.portId) {
        if (!spots.has(n)) spots.set(n, this.getNodeAnchors(n));
        const match = spots.get(n).find(a => a.portId === bind.portId);
        if (match) {
          bind.rx = match.rx;
          bind.ry = match.ry;
          at = [match.x, match.y];
        }
      }
      at ||= this.fromNodeSpace(...this.nodeBindPoint(n, bind.rx, bind.ry), n).map(Math.round);
      if (arr[x] === at[0] && arr[y] === at[1]) return false;
      arr[x] = at[0];
      arr[y] = at[1];
      return true;
    };
    for (const arr of list) {
      const start = settle(arr, "startBind", "x1", "y1"), end = settle(arr, "endBind", "x2", "y2");
      if (!start && !end) continue;
      changed = true;
      this.touchItem("arrow", arr);
    }
    return !!this.syncArrowJoints() || changed; // depois dos blocos: a seta de baixo já está no lugar
  },


  updateAnchorPreview(show, activeBind) {
    if (!show || !this.board) {
      this.anchorPreviewHtml = "";
      if (this._live) this._live.overlay = null;
      const overlay = document.getElementById("board-anchor-overlay");
      if (overlay) overlay.innerHTML = "";
      return;
    }
    let html = this.jointPreviewHtml(activeBind);
    // Só os blocos perto da tela, e nenhum se forem tantos que as bolinhas cobririam tudo
    this.listIndex("node");
    for (const { item: n } of this.entriesIn(...this.viewBox(40), { only: "node", limit: 400 }) || []) {
      if (this.isHidden(n)) continue;
      for (const a of this.getNodeAnchors(n)) {
        const isActive = activeBind && activeBind.nodeId === a.nodeId && activeBind.rx === a.rx && activeBind.ry === a.ry;
        html += isActive
          ? `<circle cx="${a.x}" cy="${a.y}" r="8" fill="#2563eb" fill-opacity="0.22" stroke="#2563eb" stroke-width="2" /><circle cx="${a.x}" cy="${a.y}" r="4" fill="#2563eb" />`
          : `<circle cx="${a.x}" cy="${a.y}" r="3.5" fill="#ffffff" stroke="#0284c7" stroke-width="1.5" opacity="0.85" />`;
      }
    }
    if (this._live) this._live.overlay = null;
    this.anchorPreviewHtml = html;
    const overlay = document.getElementById("board-anchor-overlay");
    if (overlay) overlay.innerHTML = html;
  },


  getArrowTailLabelGeometry(a) {
    if (!a || (a.style !== "labeled" && typeof a.tailText !== "string")) return null;
    let refX = a.x2;
    let refY = a.y2;
    if (a.style === "elbow") {
      const pts = this.getElbowPoints(a);
      if (pts.length > 1) {
        refX = pts[1][0];
        refY = pts[1][1];
      }
    } else if (a.style === "curved") {
      const cg = this.getCurveGeometry(a);
      refX = cg.cx;
      refY = cg.cy;
    }
    const dx = a.x1 - refX;
    const dy = a.y1 - refY;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const editing = this._tailEdit?.id === a.id; // durante a escrita, a etiqueta acompanha o que está sendo digitado
    const raw = (editing ? this._tailEdit.draft : a.tailText || "").trim();
    const hasText = !!raw;
    const displayText = hasText ? raw : "Texto";
    const boxW = Math.max(46, Math.round(displayText.length * 7.4 + 18));
    const boxH = 24;
    const tx = Number((a.x1 + ux * (boxW / 2 + 7)).toFixed(1));
    const ty = Number((a.y1 + uy * (boxH / 2 + 7)).toFixed(1));
    return {
      tx,
      ty,
      boxW,
      boxH,
      minX: tx - boxW / 2,
      minY: ty - boxH / 2,
      maxX: tx + boxW / 2,
      maxY: ty + boxH / 2,
      displayText,
      hasText
    };
  },


  getElbowPoints(a) {
    const axis0 = a.elbowAxis || (Math.abs(a.y2 - a.y1) > Math.abs(a.x2 - a.x1) ? "v" : "h");
    if (Array.isArray(a.waypoints) && a.waypoints.length) {
      const pts = [[a.x1, a.y1]];
      let prev = pts[0];
      let axis = axis0;
      const targets = [...a.waypoints.map(w => [w.x, w.y]), [a.x2, a.y2]];
      for (const t of targets) {
        if (t[0] !== prev[0] && t[1] !== prev[1]) {
          const corner = axis === "v" ? [prev[0], t[1]] : [t[0], prev[1]];
          pts.push(corner);
          axis = axis === "v" ? "h" : "v";
        }
        pts.push([t[0], t[1]]);
        prev = t;
      }
      return pts;
    }
    const pos = typeof a.elbowPos === "number" ? a.elbowPos : 0.5;
    if (axis0 === "v") {
      const my = Math.round(a.y1 + (a.y2 - a.y1) * pos);
      return [[a.x1, a.y1], [a.x1, my], [a.x2, my], [a.x2, a.y2]];
    }
    const mx = Math.round(a.x1 + (a.x2 - a.x1) * pos);
    return [[a.x1, a.y1], [mx, a.y1], [mx, a.y2], [a.x2, a.y2]];
  },


  pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  },


  getDefaultCurveDelta(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return { dx: 0, dy: -48 };
    const mag = Math.min(120, Math.max(44, len * 0.32));
    return {
      dx: Math.round((-dy / len) * mag),
      dy: Math.round((dx / len) * mag)
    };
  },


  getCurveGeometry(a, sw = 2.5) {
    if (Array.isArray(a.curvePoints) && a.curvePoints.length) {
      const all = [[a.x1, a.y1], ...a.curvePoints.map(p => [p.x, p.y]), [a.x2, a.y2]];
      const segs = [];
      const samples = [all[0]];
      for (let i = 0; i < all.length - 1; i++) {
        const pPrev = all[Math.max(0, i - 1)];
        const p0 = all[i];
        const p1 = all[i + 1];
        const pNext = all[Math.min(all.length - 1, i + 2)];
        const cp1 = [Number((p0[0] + (p1[0] - pPrev[0]) / 6).toFixed(1)), Number((p0[1] + (p1[1] - pPrev[1]) / 6).toFixed(1))];
        const cp2 = [Number((p1[0] - (pNext[0] - p0[0]) / 6).toFixed(1)), Number((p1[1] - (pNext[1] - p0[1]) / 6).toFixed(1))];
        segs.push({ cp1, cp2, p1 });
        for (let k = 1; k <= 4; k++) {
          const t = k / 4;
          const u = 1 - t;
          samples.push([
            u * u * u * p0[0] + 3 * u * u * t * cp1[0] + 3 * u * t * t * cp2[0] + t * t * t * p1[0],
            u * u * u * p0[1] + 3 * u * u * t * cp1[1] + 3 * u * t * t * cp2[1] + t * t * t * p1[1]
          ]);
        }
      }
      const fullD = `M ${all[0][0]} ${all[0][1]} ` + segs.map(s => `C ${s.cp1[0]} ${s.cp1[1]}, ${s.cp2[0]} ${s.cp2[1]}, ${s.p1[0]} ${s.p1[1]}`).join(" ");
      const lastIdx = segs.length - 1;
      const lastSeg = segs[lastIdx];
      const pPrevAnchor = all[all.length - 2];
      const tangRef = Math.hypot(a.x2 - lastSeg.cp2[0], a.y2 - lastSeg.cp2[1]) >= 1 ? lastSeg.cp2 : pPrevAnchor;
      const rc = this.getArrowRenderEnd(tangRef[0], tangRef[1], a.x2, a.y2, sw);
      const renderD = `M ${all[0][0]} ${all[0][1]} ` + segs.map((s, idx) => {
        const endPt = idx === lastIdx ? [rc.x2, rc.y2] : s.p1;
        return `C ${s.cp1[0]} ${s.cp1[1]}, ${s.cp2[0]} ${s.cp2[1]}, ${endPt[0]} ${endPt[1]}`;
      }).join(" ");
      return {
        fullD,
        renderD,
        handles: a.curvePoints.map((p, idx) => ({ kind: "point", idx, x: p.x, y: p.y })),
        samples
      };
    }

    const mx = (a.x1 + a.x2) / 2;
    const my = (a.y1 + a.y2) / 2;
    let cdx = typeof a.curveDx === "number" ? a.curveDx : null;
    let cdy = typeof a.curveDy === "number" ? a.curveDy : null;
    if (cdx === null || cdy === null) {
      const def = this.getDefaultCurveDelta(a.x1, a.y1, a.x2, a.y2);
      cdx = def.dx;
      cdy = def.dy;
    }
    const cx = Math.round(mx + cdx);
    const cy = Math.round(my + cdy);
    const hx = Math.round(0.25 * a.x1 + 0.5 * cx + 0.25 * a.x2);
    const hy = Math.round(0.25 * a.y1 + 0.5 * cy + 0.25 * a.y2);
    const rc = this.getArrowRenderEnd(cx, cy, a.x2, a.y2, sw);
    const samples = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const u = 1 - t;
      samples.push([
        u * u * a.x1 + 2 * u * t * cx + t * t * a.x2,
        u * u * a.y1 + 2 * u * t * cy + t * t * a.y2
      ]);
    }
    return {
      cx,
      cy,
      hx,
      hy,
      fullD: `M ${a.x1} ${a.y1} Q ${cx} ${cy} ${a.x2} ${a.y2}`,
      renderD: `M ${a.x1} ${a.y1} Q ${cx} ${cy} ${rc.x2} ${rc.y2}`,
      handles: [{ kind: "single", x: hx, y: hy }],
      samples
    };
  },


  isPointNearArrow(wp, arr, tolWorld) {
    if (!arr) return false;
    if (arr.style === "elbow" || arr.style === "curved") {
      const pts = arr.style === "elbow" ? this.getElbowPoints(arr) : this.getCurveGeometry(arr).samples;
      for (let i = 1; i < pts.length; i++) {
        if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tolWorld) {
          return true;
        }
      }
      return false;
    }
    return this.pointToSegmentDist(wp.x, wp.y, arr.x1, arr.y1, arr.x2, arr.y2) <= tolWorld;
  },


  getElbowRenderPointsStr(pts, sw = 2.5) {
    // Remove pontos duplicados no final para que a ponta aponte na direção real do último segmento
    const clean = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const prev = clean[clean.length - 1];
      if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= 0.5 || i === pts.length - 1) {
        clean.push(pts[i]);
      }
    }
    if (clean.length >= 2) {
      const pLast = clean[clean.length - 1];
      let pPrev = clean[clean.length - 2];
      for (let i = clean.length - 2; i >= 0; i--) {
        if (Math.hypot(pLast[0] - clean[i][0], pLast[1] - clean[i][1]) >= 1) {
          pPrev = clean[i];
          break;
        }
      }
      const rc = this.getArrowRenderEnd(pPrev[0], pPrev[1], pLast[0], pLast[1], sw);
      clean[clean.length - 1] = [rc.x2, rc.y2];
    }
    return clean.map(p => `${p[0]},${p[1]}`).join(" ");
  },


  // Caminho em cotovelo com os cantos em curva. Num trecho curto, a curva encolhe para caber
  roundedElbowPath(pts, radius = 16) {
    const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) >= 0.5);
    const at = v => v.map(n => Number(n.toFixed(2))).join(" ");
    let d = `M ${at(p[0])}`;
    for (let i = 1; i < p.length - 1; i++) {
      const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
      const before = Math.hypot(b[0] - a[0], b[1] - a[1]), after = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const r = Math.min(radius, before / 2, after / 2);
      const near = (q, len) => [b[0] + (q[0] - b[0]) * r / len, b[1] + (q[1] - b[1]) * r / len];
      d += ` L ${at(near(a, before))} Q ${at(b)} ${at(near(c, after))}`;
    }
    return `${d} L ${at(p[p.length - 1])}`;
  },


  getArrowRenderEnd(x1, y1, x2, y2, strokeWidth = 2.5) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return { x2, y2 };
    // Marker viewBox 0..10 com refX=5.0, ponta em 9.4 e markerWidth=6.2 -> ponta fica 4.4 * 0.62 * strokeWidth à frente do fim da linha
    const tipOffset = Math.min(len * 0.5, 4.4 * 0.62 * strokeWidth);
    return {
      x2: Number((x2 - (dx / len) * tipOffset).toFixed(2)),
      y2: Number((y2 - (dy / len) * tipOffset).toFixed(2))
    };
  },


  arrowMarkerId(colorId) {
    return this.isHexColor(colorId) ? `x${colorId.slice(1)}` : colorId || "ink";
  },


  // Refaz as setas, os traços e os desenhos que mudaram
  renderSvgLayer() {
    if (!this.board || !this.liveView()) return;
    window.BoardAnimCore?.forget(); // a Lousa pode ter mudado: o índice da animação se refaz quando for preciso
    this.settleBoard();
    this.paintView();
    this.afterSvgPaint();
  },

  afterSvgPaint() {
    if (this._tailEdit && !document.getElementById("board-arrow-tail-editor")) this._tailEdit = null; // a Lousa foi refeita no meio da escrita
    this.renderSmudges(this._live.svg);
    this.syncCppPortConnectionDots();
    if (this._customShapeDraft) this.checkCustomShapeBounds?.();
    window.CadSketch?.pull();
    window.BoardLayers?.refresh();
  },

  // As pontas das setas nas cores do app e nas escolhidas pela pessoa, e as luzes do efeito 3D
  svgDefs() {
    const own = this._markerColors ||= new Set();
    for (const c of [...this.strokeColors, this.drawColorId]) if (this.isHexColor(c)) own.add(c);
    const dark = this.isDarkMode();
    return [...this.STROKE_COLORS, ...[...own].map(c => ({ id: this.arrowMarkerId(c), light: c, dark: c }))].map(c => {
      const hex = dark ? c.dark : c.light;
      return `
        <marker id="board-arrow-${c.id}" viewBox="0 0 10 10" refX="5.0" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0.5 1.4 L 9.4 5 L 0.5 8.6 L 2.3 5 Z" fill="${hex}" />
        </marker>
        <marker id="board-arrow-${c.id}-round" viewBox="0 0 10 10" refX="5.0" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 1.7 2.6 L 8.2 5 L 1.7 7.4 L 3 5 Z" fill="${hex}" stroke="${hex}" stroke-width="2.4" stroke-linejoin="round" />
        </marker>`;
    }).join("") + this.LIGHT_3D + this.SOLID_LIGHT;
  },

  // `ink`: o desenho do traço, se não for o de sempre (motor/board-ink.js)
  strokeHTML(s, ink = null) {
    const hex = this.resolveStrokeHex(s.colorId, s.colorTheme), isSel = this.isItemSelected("stroke", s.id), d = this.strokePath(s);
    return `
        <g data-stroke-id="${s.id}" style="cursor:move; pointer-events:stroke;">
          <path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(14, this.strokeReach(s) + 10)}" stroke-linecap="round" stroke-linejoin="round" />
          ${isSel ? `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="${this.strokeReach(s) + 5}" stroke-opacity="0.35" stroke-linecap="round" stroke-linejoin="round" />` : ""}
          ${ink ?? this.penMarkup(s, hex)}
        </g>`;
  },

  // O caminho de um traço, guardado enquanto os pontos forem os mesmos
  _strokePaths: new WeakMap(), // pontos → caminho
  strokePath(s) {
    if (!s.points) return "";
    const had = this._strokePaths.get(s.points);
    if (had?.size === s.points.length) return had.d;
    const d = this.buildSmoothPath(s.points);
    this._strokePaths.set(s.points, { size: s.points.length, d });
    return d;
  },

  // As alças da seta selecionada ficam na folha de cima, mesmo com ela embaixo de um bloco
  arrowHandlesHTML() {
    const single = this.getSingleSelected(), a = single?.kind === "arrow" && this.arrowById(single.id);
    if (!a || this.isHidden(a) || this.isLocked(a)) return "";
    let handles = "";
    this.arrowHTML(a, html => { handles = html; return ""; });
    return handles;
  },

  // `lift` recebe as alças, se quem chama as quiser
  arrowHTML(a, lift = null) {
    const hex = this.resolveStrokeHex(a.colorId || "ink", a.colorTheme);
    const markerKey = (a.colorTheme || this.isHexColor(a.colorId)) ? hex : a.colorId;
    if (this.isHexColor(markerKey)) (this._markerColors ||= new Set()).add(markerKey);
    const isSel = this.isItemSelected("arrow", a.id);
    const showEndpoints = !!lift;
    const sw = a.width || 2.5, dash = Math.max(1, sw / 2.5); // o pontilhado abre junto com a grossura
    const isDashed = !!(a.dashed || a.style === "dashed");
    // Ligada a um bloco de código, a seta não tem ponta
    const isCppCodeId = nid => this.NO_HEAD_BLOCKS.has(nid && this.nodeById(nid)?.type);
    const noHead = !!(a.noHead || a.style === "line" || isCppCodeId(a.startBind?.nodeId) || isCppCodeId(a.endBind?.nodeId));
    const markerAttr = noHead ? "" : `marker-end="url(#board-arrow-${this.arrowMarkerId(markerKey)}${a.rounded ? "-round" : ""})"`;
    const cap = a.rounded ? "round" : "butt";
    const tailG = this.getArrowTailLabelGeometry(a);
    const tailBg = this.isDarkMode() ? "#0f172a" : "#ffffff";
    const tailBorder = tailG?.hasText ? hex : (this.isDarkMode() ? "#475569" : "#94a3b8");
    const tailTextColor = tailG?.hasText ? hex : (this.isDarkMode() ? "#94a3b8" : "#64748b");
    const tailHtml = tailG ? `
      <g data-arrow-tail-edit="${a.id}" data-arrow-id="${a.id}" ondblclick="event.stopPropagation(); BoardEditor.beginArrowTailEdit('${a.id}')" style="cursor:text; pointer-events:all;">
        <rect x="${tailG.minX}" y="${tailG.minY}" width="${tailG.boxW}" height="${tailG.boxH}" rx="7"
          fill="${tailBg}" fill-opacity="0.96" stroke="${tailBorder}" stroke-width="${tailG.hasText ? 1.4 : 1.2}"
          ${tailG.hasText ? "" : 'stroke-dasharray="4 3"'} />
        <text x="${tailG.tx}" y="${tailG.ty}" text-anchor="middle" dominant-baseline="central"
          fill="${tailTextColor}" font-size="12" font-weight="${tailG.hasText ? '600' : '500'}"
          font-style="${tailG.hasText ? 'normal' : 'italic'}"
          style="font-family: var(--pd-font, system-ui, -apple-system, sans-serif)">${this._tailEdit?.id === a.id ? "" : escapeHtml(tailG.displayText)}</text>
      </g>` : "";
    const inStart = this.boundArrowInsetPoint(a, "startBind", noHead);
    const inEnd = this.boundArrowInsetPoint(a, "endBind", noHead);
    if (a.style === "elbow") {
      const pts = this.getElbowPoints(a);
      const fullPtsStr = pts.map(p => `${p[0]},${p[1]}`).join(" ");
      const drawPts = [...(inStart ? [inStart] : []), ...pts, ...(inEnd ? [inEnd] : [])];
      const renderPtsStr = noHead ? drawPts.map(p => `${p[0]},${p[1]}`).join(" ") : this.getElbowRenderPointsStr(drawPts, sw);
      const shape = str => a.rounded ? `path d="${this.roundedElbowPath(str.split(" ").map(p => p.split(",").map(Number)))}"` : `polyline points="${str}"`;
      const hasWaypoints = Array.isArray(a.waypoints) && a.waypoints.length > 0;
      const axis = a.elbowAxis || (Math.abs(a.y2 - a.y1) > Math.abs(a.x2 - a.x1) ? "v" : "h");
      const hx = (pts[1][0] + pts[2][0]) / 2;
      const hy = (pts[1][1] + pts[2][1]) / 2;
      const midHandlesHtml = hasWaypoints
        ? a.waypoints.map((w, idx) => `<circle data-arrow-waypoint="${idx}" data-arrow-id="${a.id}" cx="${w.x}" cy="${w.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`).join("")
        : `<rect data-arrow-elbow="${a.id}" x="${hx - 5}" y="${hy - 5}" width="10" height="10" rx="2" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:${axis === "v" ? "ns-resize" : "ew-resize"}; pointer-events:all;" />`;
      return `
        <g>
          <${shape(fullPtsStr)} data-arrow-id="${a.id}" fill="none" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}" stroke-linejoin="round" style="cursor:move; pointer-events:stroke;" />
          ${isSel ? `<${shape(renderPtsStr)} fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linejoin="round" stroke-linecap="butt" pointer-events="none" />` : ""}
          <${shape(renderPtsStr)} data-arrow-id="${a.id}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
          ${showEndpoints ? lift(`
            <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ${midHandlesHtml}
            <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
          `) : ""}
          ${tailHtml}
        </g>`;
    }
    if (a.style === "curved") {
      const g = this.getCurveGeometry(a, sw);
      let curvePathD = noHead ? g.fullD : g.renderD;
      if (inStart) curvePathD = curvePathD.replace(/^M\s+[-\d.]+\s+[-\d.]+/, `M ${inStart[0]} ${inStart[1]} L ${a.x1} ${a.y1}`);
      if (inEnd) curvePathD += ` L ${inEnd[0]} ${inEnd[1]}`;
      const curveHandlesHtml = g.handles.map(h => h.kind === "point"
        ? `<circle data-arrow-curvepoint="${h.idx}" data-arrow-id="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
        : `<circle data-arrow-curve="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
      ).join("");
      return `
        <g>
          <path data-arrow-id="${a.id}" d="${g.fullD}" fill="none" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}" style="cursor:move; pointer-events:stroke;" />
          ${isSel ? `<path d="${curvePathD}" fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linejoin="round" stroke-linecap="butt" pointer-events="none" />` : ""}
          <path data-arrow-id="${a.id}" d="${curvePathD}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
          ${showEndpoints ? lift(`
            <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ${curveHandlesHtml}
            <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
          `) : ""}
          ${tailHtml}
        </g>`;
    }
    const rc = noHead ? { x2: a.x2, y2: a.y2 } : this.getArrowRenderEnd(a.x1, a.y1, a.x2, a.y2, sw);
    const straightD = (inStart || inEnd) ? `M ${(inStart || [a.x1, a.y1]).join(" ")}${inStart ? ` L ${a.x1} ${a.y1}` : ""} L ${rc.x2} ${rc.y2}${inEnd ? ` L ${inEnd[0]} ${inEnd[1]}` : ""}` : null;
    return `
      <g>
        <line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${a.x2}" y2="${a.y2}" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}" style="cursor:move; pointer-events:stroke;" />
        ${isSel ? (straightD ? `<path d="${straightD}" fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linejoin="round" stroke-linecap="butt" pointer-events="none" />` : `<line x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linecap="butt" pointer-events="none" />`) : ""}
        ${straightD ? `<path data-arrow-id="${a.id}" d="${straightD}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />` : `<line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="${hex}" stroke-width="${sw}" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />`}
        ${showEndpoints ? lift(`
          <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
          <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
        `) : ""}
        ${tailHtml}
      </g>`;
  },

  groupOutlinesHTML() {
    let html = "";
    const done = new Set();
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item?.groupId || done.has(item.groupId)) continue;
      done.add(item.groupId);
      const members = this.getGroupMembers(item.groupId);
      if (members.length < 2) continue;
      let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
      for (const m of members) {
        const e = this.entryOf(m.kind, m.id);
        if (!e || e.x0 !== e.x0) continue;
        gMinX = Math.min(gMinX, e.x0);
        gMinY = Math.min(gMinY, e.y0);
        gMaxX = Math.max(gMaxX, e.x1);
        gMaxY = Math.max(gMaxY, e.y1);
      }
      if (Number.isFinite(gMinX)) {
        html += `<rect x="${gMinX - 8}" y="${gMinY - 8}" width="${(gMaxX - gMinX) + 16}" height="${(gMaxY - gMinY) + 16}" rx="10" fill="none" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none" />`;
      }
    }
    return html;
  },


  startArrowFromPort(e, nodeId, portId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const node = this.nodeById(nodeId);
    if (!node) return;
    const anchor = this.getNodeAnchors(node).find(a => a.portId === portId);
    if (!anchor) return;
    const svg = document.getElementById("board-svg");
    const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    line.setAttribute("fill", "none");
    line.setAttribute("stroke-linejoin", "round");
    line.setAttribute("points", `${anchor.x},${anchor.y} ${anchor.x},${anchor.y}`);
    line.setAttribute("stroke", this.resolveStrokeHex(this.drawColorId));
    line.setAttribute("stroke-width", "2.5");
    line.setAttribute("stroke-linecap", "butt");
    svg?.appendChild(line);

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { document.getElementById("board-viewport")?.setPointerCapture(e.pointerId); } catch (_) { }

    this.interaction = {
      mode: "create-arrow",
      pointerId: e.pointerId,
      colorId: this.drawColorId,
      colorTheme: this.currentColorTheme(),
      arrowStyle: "elbow",
      elbowAxis: (anchor.rx === 0 || anchor.rx === 1) ? "h" : "v",
      noHead: true,
      x1: anchor.x,
      y1: anchor.y,
      x2: anchor.x,
      y2: anchor.y,
      startBind: { nodeId: node.id, rx: anchor.rx, ry: anchor.ry, portId: anchor.portId },
      endBind: null,
      liveLine: line
    };
  },


  findIncomingArrowInList(nodes, arrows, nodeId, portId, fallbackIdx = 0) {
    if (!arrows?.length) return null;
    const coming = this.cppArrowsInto(arrows, nodeId).filter(a => a.startBind?.nodeId);
    const direct = coming.find(a => a.endBind.portId === portId);
    if (direct || !coming.length) return direct || null;
    // Se a seta foi conectada pela ferramenta Seta sem portId exato, casa pela âncora mais próxima
    const node = this.cppNodeIn(nodes, nodeId);
    if (!node) return null;
    const anchors = this.cppAnchorsOf(node).filter(a => a.kind === "in" || a.kind === "inout");
    const target = anchors.find(a => a.portId === portId) || anchors[fallbackIdx];
    if (!target) return null;
    const match = coming.find(a => Math.hypot(a.endBind.rx - target.rx, a.endBind.ry - target.ry) < 0.08);
    if (match) return match;
    return anchors.length === 1 ? coming[0] : null;
  },


  findIncomingArrowToNodePort(nodeId, portId, fallbackIdx = 0) {
    return this.findIncomingArrowInList(this.board?.nodes, this.board?.arrows, nodeId, portId, fallbackIdx);
  },


  normalizeCppArrowDirection(arrow) {
    if (!arrow?.startBind?.nodeId || !arrow?.endBind?.nodeId || !this.board) return false;
    const sNode = this.cppNodeIn(this.board.nodes, arrow.startBind.nodeId);
    const eNode = this.cppNodeIn(this.board.nodes, arrow.endBind.nodeId);
    if (!sNode || !eNode) return false;
    const hasPorts = n => n.type.startsWith("cpp") || n.type === "custom-shape"; // só eles têm entrada e saída
    if (!hasPorts(sNode) || !hasPorts(eNode)) return false;
    const sAnchors = this.cppAnchorsOf(sNode);
    const eAnchors = this.cppAnchorsOf(eNode);
    const sAnchor = sAnchors.find(a => a.portId === arrow.startBind.portId)
      || sAnchors.find(a => Math.hypot((a.rx ?? -1) - (arrow.startBind.rx ?? -2), (a.ry ?? -1) - (arrow.startBind.ry ?? -2)) < 0.08);
    const eAnchor = eAnchors.find(a => a.portId === arrow.endBind.portId)
      || eAnchors.find(a => Math.hypot((a.rx ?? -1) - (arrow.endBind.rx ?? -2), (a.ry ?? -1) - (arrow.endBind.ry ?? -2)) < 0.08);
    if ((sAnchor?.kind === "in" && (eAnchor?.kind === "out" || eAnchor?.kind === "inout"))
      || (sAnchor?.kind === "inout" && eAnchor?.kind === "out")) {
      const tmpBind = arrow.startBind;
      arrow.startBind = arrow.endBind;
      arrow.endBind = tmpBind;
      const tx = arrow.x1, ty = arrow.y1;
      arrow.x1 = arrow.x2; arrow.y1 = arrow.y2;
      arrow.x2 = tx; arrow.y2 = ty;
      return true;
    }
    return false;
  },


  // Uma vez por cálculo basta (withCppPass, em board-cpp-eval.js)
  normalizeAllCppArrows() {
    if (!this.board?.arrows?.length) return false;
    const pass = this._cppPass;
    if (!pass) return this.withCppPass(() => this.normalizeAllCppArrows());
    if (pass.checked.has(this.board.arrows)) return false;
    pass.checked.add(this.board.arrows);
    let changed = false;
    this.board.arrows.forEach(a => {
      if (this.normalizeCppArrowDirection(a)) changed = true;
    });
    if (changed) {
      pass.into.clear();
      pass.values = new WeakMap();
    }
    return changed;
  }
});
