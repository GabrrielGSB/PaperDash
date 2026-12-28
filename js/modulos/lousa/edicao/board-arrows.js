// PaperDash BoardEditor - board-arrows.js
Object.assign(BoardEditor, {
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
      postit: box,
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
    const pts = this.ANCHOR_POINTS[node.type];
    if (!pts) return [];
    return pts.map(p => ({
      nodeId: node.id,
      rx: p.rx,
      ry: p.ry,
      x: Math.round(node.x + node.w * p.rx),
      y: Math.round(node.y + node.h * p.ry)
    }));
  },

  findNearestNodeAnchor(wx, wy) {
    if (!this.board) return null;
    const zoom = this.board.viewport?.zoom || 1;
    const maxDist = this.ANCHOR_RADIUS_PX / zoom;
    let best = null;
    let bestDist = maxDist;
    for (const n of this.board.nodes) {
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

  resolveArrowEndpointSnap(wp, shiftHeld) {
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
      return { x: this.snap(wp.x), y: this.snap(wp.y), bind: null };
    }
    return { x: Math.round(wp.x), y: Math.round(wp.y), bind: null };
  },

  syncBoundArrows() {
    if (!this.board) return false;
    let changed = false;
    const resolveBind = (bind) => {
      const n = this.board.nodes.find(item => item.id === bind.nodeId);
      if (!n) return null;
      const anchors = this.getNodeAnchors(n);
      if (bind.portId && anchors.length) {
        const match = anchors.find(a => a.portId === bind.portId);
        if (match) {
          bind.rx = match.rx;
          bind.ry = match.ry;
          return { x: match.x, y: match.y };
        }
      }
      const [x, y] = this.fromNodeSpace(n.x + n.w * bind.rx, n.y + n.h * bind.ry, n);
      return { x: Math.round(x), y: Math.round(y) };
    };
    for (const arr of this.board.arrows) {
      if (arr.startBind) {
        const pt = resolveBind(arr.startBind);
        if (pt) {
          arr.x1 = pt.x;
          arr.y1 = pt.y;
          changed = true;
        } else {
          delete arr.startBind;
        }
      }
      if (arr.endBind) {
        const pt = resolveBind(arr.endBind);
        if (pt) {
          arr.x2 = pt.x;
          arr.y2 = pt.y;
          changed = true;
        } else {
          delete arr.endBind;
        }
      }
    }
    return changed;
  },

  updateAnchorPreview(show, activeBind) {
    if (!show || !this.board) {
      this.anchorPreviewHtml = "";
      const overlay = document.getElementById("board-anchor-overlay");
      if (overlay) overlay.innerHTML = "";
      return;
    }
    let html = "";
    for (const n of this.board.nodes) {
      for (const a of this.getNodeAnchors(n)) {
        const isActive = activeBind && activeBind.nodeId === a.nodeId && activeBind.rx === a.rx && activeBind.ry === a.ry;
        html += isActive
          ? `<circle cx="${a.x}" cy="${a.y}" r="8" fill="#2563eb" fill-opacity="0.22" stroke="#2563eb" stroke-width="2" /><circle cx="${a.x}" cy="${a.y}" r="4" fill="#2563eb" />`
          : `<circle cx="${a.x}" cy="${a.y}" r="3.5" fill="#ffffff" stroke="#0284c7" stroke-width="1.5" opacity="0.85" />`;
      }
    }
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

  // Escreve sobre a própria etiqueta: ela continua desenhada na seta e só o texto passa a ser um campo sem fundo nem borda
  beginArrowTailEdit(arrowId) {
    const arr = this.board?.arrows.find(a => a.id === arrowId);
    const world = document.getElementById("board-world");
    if (!arr || !world) return;
    if (this._tailEdit?.id === arrowId && document.getElementById("board-arrow-tail-editor")) return;
    document.getElementById("board-arrow-tail-editor")?.blur(); // conclui a edição de outra seta

    const before = arr.tailText;
    if (typeof before !== "string") arr.tailText = "";
    this._tailEdit = { id: arrowId, draft: arr.tailText };

    const inp = document.createElement("input");
    inp.id = "board-arrow-tail-editor";
    inp.type = "text";
    inp.value = arr.tailText;
    inp.placeholder = "Texto";
    inp.setAttribute("aria-label", "Texto da seta");
    inp.autocomplete = "off";
    inp.dataset.typingRise = "1"; // letras animadas, como nos outros campos de escrita (js/componentes/typing-rise.js)
    const host = document.createElement("div");
    host.className = "board-arrow-tail-host";
    host.appendChild(inp);

    // Fica nas coordenadas da Lousa, então segue o zoom e o deslocamento
    const fit = () => {
      const g = this.getArrowTailLabelGeometry(arr);
      host.style.cssText = `left:${g.minX}px; top:${g.minY}px; width:${g.boxW}px; height:${g.boxH}px; --tail-ink:${this.resolveStrokeHex(arr.colorId || "ink")};`;
      this.renderSvgLayer();
      this.positionContextBar();
    };

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const text = save ? inp.value.trim() : (before || "");
      this._tailEdit = null;
      host.remove();
      if (typeof before !== "string") delete arr.tailText;
      if (text !== (before || "")) {
        this.pushHistory();
        // Apagar todo o texto tira a etiqueta, menos na "Seta com texto", que sempre tem uma
        if (text || arr.style === "labeled") arr.tailText = text;
        else delete arr.tailText;
        this.scheduleSave();
      }
      this.renderNodesAndSvg();
    };

    ["pointerdown", "click", "dblclick"].forEach(type => inp.addEventListener(type, ev => ev.stopPropagation()));
    inp.addEventListener("input", () => {
      this._tailEdit.draft = inp.value;
      fit();
    });
    inp.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key !== "Enter" && ev.key !== "Escape") return;
      ev.preventDefault();
      finish(ev.key === "Enter");
    });
    inp.addEventListener("blur", () => finish(true));

    world.appendChild(host);
    fit();
    if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(host); // depois do "input" acima: mede a etiqueta já ajustada
    inp.focus({ preventScroll: true });
    inp.select();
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

  insertDelayOnContextArrow() {
    if (!this.board || !this.contextArrowId) return null;
    const arrIdx = this.board.arrows.findIndex(a => a.id === this.contextArrowId);
    if (arrIdx < 0) return null;
    const arr = this.board.arrows[arrIdx];
    const def = this.SHAPE_DEFS?.["cpp-delay"] || { defaultW: 118, defaultH: 96, defaultColor: "neutral" };
    const w = def.defaultW || 118;
    const h = def.defaultH || 96;
    const mx = this.contextWorldPos ? this.contextWorldPos.x : (arr.x1 + arr.x2) / 2;
    const my = this.contextWorldPos ? this.contextWorldPos.y : (arr.y1 + arr.y2) / 2;

    this.pushHistory();
    const delayNode = {
      id: this.genId("node"),
      type: "cpp-delay",
      x: Math.round(mx - w / 2),
      y: Math.round(my - h / 2),
      w,
      h,
      color: def.defaultColor || "neutral",
      text: "",
      delayValue: 100,
      delayUnit: "ms"
    };
    this.board.nodes.push(delayNode);

    const delayIn = { nodeId: delayNode.id, portId: "in_0", rx: 0, ry: 0.58 };
    const delayOut = { nodeId: delayNode.id, portId: "out_0", rx: 1, ry: 0.58 };
    const a1 = {
      id: this.genId("arr"),
      x1: arr.x1,
      y1: arr.y1,
      x2: delayNode.x,
      y2: Math.round(delayNode.y + h * 0.58),
      colorId: arr.colorId || this.drawColorId || "ink",
      style: "elbow",
      elbowAxis: "h",
      elbowPos: 0.5,
      noHead: true,
      width: arr.width || 2.5,
      ...(arr.startBind ? { startBind: { ...arr.startBind } } : {}),
      endBind: delayIn
    };
    const a2 = {
      id: this.genId("arr"),
      x1: delayNode.x + w,
      y1: Math.round(delayNode.y + h * 0.58),
      x2: arr.x2,
      y2: arr.y2,
      colorId: arr.colorId || this.drawColorId || "ink",
      style: "elbow",
      elbowAxis: "h",
      elbowPos: 0.5,
      noHead: true,
      width: arr.width || 2.5,
      startBind: delayOut,
      ...(arr.endBind ? { endBind: { ...arr.endBind } } : {})
    };
    this.board.arrows.splice(arrIdx, 1, a1, a2);
    this.syncBoundArrows();
    this.setSingleSelected("node", delayNode.id);
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs?.(true);
    return delayNode;
  },

  addWaypointToContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    if (arr.style === "dashed") arr.dashed = true;
    if (arr.style !== "elbow") {
      arr.style = "elbow";
      arr.elbowAxis = Math.abs(arr.y2 - arr.y1) > Math.abs(arr.x2 - arr.x1) ? "v" : "h";
    }
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.waypoints) || !arr.waypoints.length) {
      arr.waypoints = [{ x: nx, y: ny }];
    } else {
      const nodes = [[arr.x1, arr.y1], ...arr.waypoints.map(w => [w.x, w.y]), [arr.x2, arr.y2]];
      let bestIdx = arr.waypoints.length;
      let bestDist = Infinity;
      for (let i = 0; i < nodes.length - 1; i++) {
        const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      arr.waypoints.splice(bestIdx, 0, { x: nx, y: ny });
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleHeadOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const isNoHead = !!(arr.noHead || arr.style === "line");
    if (arr.style === "line") arr.style = "solid";
    arr.noHead = !isNoHead;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleDashedOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    const nextDashed = !(arr.dashed || arr.style === "dashed");
    arr.dashed = nextDashed;
    if (!nextDashed && arr.style === "dashed") {
      arr.style = "solid";
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleRoundedOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    if (arr.rounded) delete arr.rounded;
    else arr.rounded = true;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleCurvedOnContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    if (!arr) return;
    this.pushHistory();
    if (arr.style === "dashed") arr.dashed = true;
    if (arr.style === "curved") {
      arr.style = "solid";
      delete arr.curvePoints;
    } else {
      arr.style = "curved";
      delete arr.waypoints;
      if (typeof arr.curveDx !== "number" || typeof arr.curveDy !== "number") {
        const def = this.getDefaultCurveDelta(arr.x1, arr.y1, arr.x2, arr.y2);
        arr.curveDx = def.dx;
        arr.curveDy = def.dy;
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  addCurvePointToContextArrow() {
    const arr = this.board?.arrows.find(a => a.id === this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    const wasCurved = arr.style === "curved";
    if (arr.style === "dashed") arr.dashed = true;
    arr.style = "curved";
    delete arr.waypoints;
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.curvePoints) || !arr.curvePoints.length) {
      if (wasCurved) {
        const g = this.getCurveGeometry(arr);
        arr.curvePoints = [{ x: g.hx, y: g.hy }];
      } else {
        arr.curvePoints = [{ x: nx, y: ny }];
        this.scheduleSave();
        this.renderNodesAndSvg();
        return;
      }
    }
    const nodes = [[arr.x1, arr.y1], ...arr.curvePoints.map(p => [p.x, p.y]), [arr.x2, arr.y2]];
    let bestIdx = arr.curvePoints.length;
    let bestDist = Infinity;
    for (let i = 0; i < nodes.length - 1; i++) {
      const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    arr.curvePoints.splice(bestIdx, 0, { x: nx, y: ny });
    this.scheduleSave();
    this.renderNodesAndSvg();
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

  renderSvgLayer() {
    const svg = document.getElementById("board-svg");
    if (!svg || !this.board) return;
    if (this._tailEdit && !document.getElementById("board-arrow-tail-editor")) this._tailEdit = null; // a Lousa foi refeita no meio da escrita
    const single = this.getSingleSelected();

    // As pontas das setas nas cores do app e nas escolhidas pela pessoa
    const custom = [...new Set([...this.board.arrows.map(a => a.colorId), ...this.strokeColors, this.drawColorId])].filter(c => this.isHexColor(c)).map(c => ({ id: this.arrowMarkerId(c), light: c, dark: c }));
    const defsHtml = `<defs>${[...this.STROKE_COLORS, ...custom].map(c => {
      const hex = this.isDarkMode() ? c.dark : c.light;
      return `
        <marker id="board-arrow-${c.id}" viewBox="0 0 10 10" refX="5.0" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 0.5 1.4 L 9.4 5 L 0.5 8.6 L 2.3 5 Z" fill="${hex}" />
        </marker>
        <marker id="board-arrow-${c.id}-round" viewBox="0 0 10 10" refX="5.0" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
          <path d="M 1.7 2.6 L 8.2 5 L 1.7 7.4 L 3 5 Z" fill="${hex}" stroke="${hex}" stroke-width="2.4" stroke-linejoin="round" />
        </marker>`;
    }).join("")}${this.LIGHT_3D}</defs>`;

    this.renderSmudges(svg);
    const strokesHtml = this.board.strokes.filter(s => !this.isSmudge(s)).map(s => {
      const hex = this.resolveStrokeHex(s.colorId);
      const isSel = this.isItemSelected("stroke", s.id);
      const d = this.buildSmoothPath(s.points);
      return `
        <g data-stroke-id="${s.id}" style="cursor:move; pointer-events:stroke;">
          <path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(14, this.strokeReach(s) + 10)}" stroke-linecap="round" stroke-linejoin="round" />
          ${isSel ? `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="${this.strokeReach(s) + 5}" stroke-opacity="0.35" stroke-linecap="round" stroke-linejoin="round" />` : ""}
          ${this.penMarkup(s, hex)}
        </g>`;
    }).join("");

    const arrowsHtml = this.board.arrows.map(a => {
      const hex = this.resolveStrokeHex(a.colorId || "ink");
      const isSel = this.isItemSelected("arrow", a.id);
      const showEndpoints = single?.kind === "arrow" && single.id === a.id;
      const sw = a.width || 2.5, dash = Math.max(1, sw / 2.5); // o pontilhado abre junto com a grossura
      const isDashed = !!(a.dashed || a.style === "dashed");
      const isCppCodeId = (nid) => {
        const nd = nid ? this.board.nodes.find(item => item.id === nid) : null;
        return !!(nd && (nd.type === "cpp" || nd.type === "cpp-input" || nd.type === "cpp-func" || nd.type === "cpp-op" || nd.type === "cpp-output" || nd.type === "cpp-matrix" || nd.type === "cpp-class" || nd.type === "cpp-if" || nd.type === "cpp-switch" || nd.type === "cpp-for" || nd.type === "cpp-while" || nd.type === "cpp-do-while" || nd.type === "cpp-global" || nd.type === "cpp-random" || nd.type === "cpp-cast" || nd.type === "cpp-delay" || nd.type === "cpp-struct" || nd.type === "cpp-string" || nd.type === "cpp-math" || nd.type === "cpp-ternary" || nd.type === "cpp-map" || nd.type === "cpp-set" || nd.type === "cpp-adapter" || nd.type === "cpp-vector" || nd.type === "cpp-stdin" || nd.type === "cpp-plot" || nd.type === "cpp-csv" || nd.type === "cpp-group" || nd.type === "cpp-loop-iter" || nd.type === "cpp-loop-ret" || (nd.type === "custom-shape" && Array.isArray(nd.innerNodes) && nd.innerNodes.length > 0)));
      };
      const noHead = !!(a.noHead || a.style === "line" || isCppCodeId(a.startBind?.nodeId) || isCppCodeId(a.endBind?.nodeId));
      const markerAttr = noHead ? "" : `marker-end="url(#board-arrow-${this.arrowMarkerId(a.colorId)}${a.rounded ? "-round" : ""})"`;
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
            font-family="system-ui, -apple-system, sans-serif">${this._tailEdit?.id === a.id ? "" : escapeHtml(tailG.displayText)}</text>
        </g>` : "";
      if (a.style === "elbow") {
        const pts = this.getElbowPoints(a);
        const fullPtsStr = pts.map(p => `${p[0]},${p[1]}`).join(" ");
        const renderPtsStr = noHead ? fullPtsStr : this.getElbowRenderPointsStr(pts, sw);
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
            ${showEndpoints ? `
              <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
              ${midHandlesHtml}
              <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ` : ""}
            ${tailHtml}
          </g>`;
      }
      if (a.style === "curved") {
        const g = this.getCurveGeometry(a, sw);
        const curvePathD = noHead ? g.fullD : g.renderD;
        const curveHandlesHtml = g.handles.map(h => h.kind === "point"
          ? `<circle data-arrow-curvepoint="${h.idx}" data-arrow-id="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
          : `<circle data-arrow-curve="${a.id}" cx="${h.x}" cy="${h.y}" r="5.5" fill="#eff6ff" stroke="#2563eb" stroke-width="2" style="cursor:move; pointer-events:all;" />`
        ).join("");
        return `
          <g>
            <path data-arrow-id="${a.id}" d="${g.fullD}" fill="none" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}" style="cursor:move; pointer-events:stroke;" />
            ${isSel ? `<path d="${curvePathD}" fill="none" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linecap="butt" pointer-events="none" />` : ""}
            <path data-arrow-id="${a.id}" d="${curvePathD}" fill="none" stroke="${hex}" stroke-width="${sw}" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
            ${showEndpoints ? `
              <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
              ${curveHandlesHtml}
              <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            ` : ""}
            ${tailHtml}
          </g>`;
      }
      const rc = noHead ? { x2: a.x2, y2: a.y2 } : this.getArrowRenderEnd(a.x1, a.y1, a.x2, a.y2, sw);
      return `
        <g>
          <line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${a.x2}" y2="${a.y2}" stroke="transparent" stroke-width="${Math.max(18, sw + 12)}" style="cursor:move; pointer-events:stroke;" />
          ${isSel ? `<line x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="#2563eb" stroke-opacity="0.3" stroke-width="${Math.max(8, sw + 6)}" stroke-linecap="butt" pointer-events="none" />` : ""}
          <line data-arrow-id="${a.id}" x1="${a.x1}" y1="${a.y1}" x2="${rc.x2}" y2="${rc.y2}" stroke="${hex}" stroke-width="${sw}" stroke-linecap="${cap}" ${isDashed ? `stroke-dasharray="${7 * dash} ${5 * dash}"` : ""} ${markerAttr} style="cursor:move; pointer-events:stroke;" />
          ${showEndpoints ? `
            <circle data-arrow-endpoint="start" data-arrow-id="${a.id}" cx="${a.x1}" cy="${a.y1}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
            <circle data-arrow-endpoint="end" data-arrow-id="${a.id}" cx="${a.x2}" cy="${a.y2}" r="6.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5" style="cursor:grab; pointer-events:all;" />
          ` : ""}
          ${tailHtml}
        </g>`;
    }).join("");

    let groupOutlinesHtml = "";
    const renderedGroupIds = new Set();
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item?.groupId || renderedGroupIds.has(item.groupId)) continue;
      renderedGroupIds.add(item.groupId);
      const members = this.getGroupMembers(item.groupId);
      if (members.length < 2) continue;
      let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
      for (const m of members) {
        const mi = this.findItem(m.kind, m.id);
        const b = mi ? this.getElementBox(m.kind, mi) : null;
        if (!b) continue;
        gMinX = Math.min(gMinX, b.minX);
        gMinY = Math.min(gMinY, b.minY);
        gMaxX = Math.max(gMaxX, b.maxX);
        gMaxY = Math.max(gMaxY, b.maxY);
      }
      if (Number.isFinite(gMinX)) {
        groupOutlinesHtml += `<rect x="${gMinX - 8}" y="${gMinY - 8}" width="${(gMaxX - gMinX) + 16}" height="${(gMaxY - gMinY) + 16}" rx="10" fill="none" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none" />`;
      }
    }

    const cadHtml = (this.board.cadShapes || []).map(c =>
      this.buildCadShapeSvgMarkup?.(c, { forBoard: true, isSelected: this.isItemSelected("cad", c.id) }) || ""
    ).join("");
    const cadOverlayHtml = this.cadHandlesMarkup?.() || "";

    svg.innerHTML = defsHtml + groupOutlinesHtml + strokesHtml + cadHtml + arrowsHtml + cadOverlayHtml + `<g id="board-anchor-overlay" pointer-events="none">${this.anchorPreviewHtml || ""}</g><g id="board-guides-overlay" pointer-events="none">${this.alignGuidesHtml || ""}</g>`;
    this.syncCppPortConnectionDots();
    if (this._customShapeDraft) this.checkCustomShapeBounds?.();
    window.CadSketch?.pull();
  },

  getCppFuncAnchors(node) {
    if (!node || node.type !== "cpp-func") return [];
    const sig = this.parseCppFunctionSignature(node.text || "");
    const headerRatio = Math.min(0.45, 44 / Math.max(80, node.h || 220));
    const usable = Math.max(0.2, 0.92 - headerRatio);
    const anchors = [];

    sig.inputs.forEach((p, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (sig.inputs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.id,
        kind: "in",
        label: p.name,
        type: p.type,
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });

    sig.outputs.forEach((p, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (sig.outputs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.id,
        kind: "out",
        label: p.name,
        type: p.type,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });

    return anchors;
  },

  startArrowFromPort(e, nodeId, portId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const node = this.board?.nodes.find(n => n.id === nodeId);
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

  getCppInputAnchors(node) {
    if (!node || node.type !== "cpp-input") return [];
    const vars = this.parseCppInputVariables(node.text || "");
    const headerRatio = Math.min(0.45, 36 / Math.max(80, node.h || 150));
    const usable = Math.max(0.25, 0.92 - headerRatio);
    return vars.map((v, idx) => {
      const ry = Number((headerRatio + ((idx + 1) / (vars.length + 1)) * usable).toFixed(4));
      return {
        nodeId: node.id,
        portId: v.id,
        kind: "out",
        label: v.name,
        type: v.type,
        value: v.value,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      };
    });
  },

  getCppOutputAnchors(node) {
    if (!node || node.type !== "cpp-output") return [];
    const ry = 0.58;
    return [{
      nodeId: node.id,
      portId: "in_0",
      kind: "in",
      label: "valor",
      type: "any",
      rx: 0,
      ry,
      x: Math.round(node.x),
      y: Math.round(node.y + node.h * ry)
    }];
  },

  getCppOpAnchors(node) {
    if (!node || node.type !== "cpp-op") return [];
    const cfg = this.getCppOpConfig(node);
    const headerFrac = Math.min(0.45, 40 / Math.max(70, node.h || 130));
    const usable = Math.max(0.2, 0.92 - headerFrac);
    const anchors = [];
    for (let i = 0; i < cfg.inputs; i++) {
      const ry = Number((headerFrac + ((i + 1) / (cfg.inputs + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${i}`,
        kind: "in",
        label: `e${i + 1}`,
        type: "num",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    }
    for (let i = 0; i < cfg.outputs; i++) {
      const ry = Number((headerFrac + ((i + 1) / (cfg.outputs + 1)) * usable).toFixed(4));
      const expr = cfg.exprs[i] || "+";
      anchors.push({
        nodeId: node.id,
        portId: `out_${i}`,
        kind: "out",
        label: expr,
        type: "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    }
    return anchors;
  },

  getCppMatrixAnchors(node) {
    if (!node || node.type !== "cpp-matrix") return [];
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "matriz",
      type: "matrix",
      rx: 1,
      ry,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * ry)
    }];
  },

  getCppIfAnchors(node) {
    if (!node || node.type !== "cpp-if") return [];
    const cfg = this.getCppIfConfig(node);
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 155));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    cfg.vars.forEach((vName, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (cfg.vars.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${idx}`,
        kind: "in",
        label: vName,
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "bool",
      type: "bool",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },

  getCppSwitchAnchors(node) {
    if (!node || node.type !== "cpp-switch") return [];
    const cfg = this.getCppSwitchConfig(node);
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 240));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    cfg.vars.forEach((vName, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (cfg.vars.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: `in_${idx}`,
        kind: "in",
        label: vName,
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "switch",
      type: "auto",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },

  getCppLoopAnchors(node) {
    if (!node || (node.type !== "cpp-for" && node.type !== "cpp-while" && node.type !== "cpp-do-while")) return [];
    const isFor = node.type === "cpp-for";
    const isDoWhile = node.type === "cpp-do-while";
    const cfg = isFor ? this.getCppForConfig(node) : this.getCppWhileConfig(node);
    const bcfg = this.getCppLoopBlockConfig?.(node);
    const isBlocks = bcfg?.bodyMode === "blocks";
    const headerFrac = Math.min(0.45, 38 / Math.max(80, node.h || 185));
    const usable = Math.max(0.25, 0.92 - headerFrac);
    const anchors = [];
    const inDefs = cfg.vars.map((vName, idx) => ({ portId: `in_${idx}`, label: vName, type: "auto" }));
    if (isBlocks && bcfg.accumType !== "none") {
      inDefs.push({ portId: "in_acc", label: "acc ini", type: bcfg.accumType });
      if (node.loopHideNewAcc !== true) {
        inDefs.push({ portId: "in_body_ret", label: "novo acc", type: bcfg.accumType });
      }
    }
    inDefs.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (inDefs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "in",
        label: p.label,
        type: p.type,
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    if (isBlocks) {
      const outDefs = [{ portId: "out_iter", label: bcfg.iterVar || "i", type: "int" }];
      if (bcfg.accumType !== "none") {
        outDefs.push({ portId: "out_body_acc", label: "acc atual", type: bcfg.accumType });
        outDefs.push({ portId: "out_acc", label: "acc fim", type: bcfg.accumType });
      }
      outDefs.forEach((p, idx) => {
        const ry = Number((headerFrac + ((idx + 1) / (outDefs.length + 1)) * usable).toFixed(4));
        anchors.push({
          nodeId: node.id,
          portId: p.portId,
          kind: "out",
          label: p.label,
          type: p.type,
          rx: 1,
          ry,
          x: Math.round(node.x + node.w),
          y: Math.round(node.y + node.h * ry)
        });
      });
      return anchors;
    }
    const outRy = Number((headerFrac + usable * 0.5).toFixed(4));
    anchors.push({
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: isFor ? "for" : (isDoWhile ? "do/while" : "while"),
      type: "auto",
      rx: 1,
      ry: outRy,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * outRy)
    });
    return anchors;
  },

  getCppRandomAnchors(node) {
    if (!node || node.type !== "cpp-random") return [];
    const cfg = this.getCppRandomConfig(node);
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "out_0",
      kind: "out",
      label: "rand",
      type: cfg.cppType,
      rx: 1,
      ry,
      x: Math.round(node.x + node.w),
      y: Math.round(node.y + node.h * ry)
    }];
  },

  getCppCastAnchors(node) {
    if (!node || node.type !== "cpp-cast") return [];
    const cfg = this.getCppCastConfig(node);
    const ry = 0.62;
    return [
      {
        nodeId: node.id,
        portId: "in_0",
        kind: "in",
        label: "valor",
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      },
      {
        nodeId: node.id,
        portId: "out_0",
        kind: "out",
        label: cfg.targetType,
        type: cfg.targetType,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      }
    ];
  },

  getCppDelayAnchors(node) {
    if (!node || node.type !== "cpp-delay") return [];
    const ry = 0.62;
    return [
      {
        nodeId: node.id,
        portId: "in_0",
        kind: "in",
        label: "sinal",
        type: "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      },
      {
        nodeId: node.id,
        portId: "out_0",
        kind: "out",
        label: "atraso",
        type: "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      }
    ];
  },

  getCppGroupAnchors(node) {
    if (!node || node.type !== "cpp-group") return [];
    const ins = Array.isArray(node.exposedInputs) ? node.exposedInputs : [];
    const outs = Array.isArray(node.exposedOutputs) ? node.exposedOutputs : [];
    const anchors = [];
    const headerFrac = 0.22;
    const usable = 0.74;
    ins.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (ins.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "in",
        label: p.label || `in${idx + 1}`,
        type: p.type || "auto",
        rx: 0,
        ry,
        x: Math.round(node.x),
        y: Math.round(node.y + node.h * ry)
      });
    });
    outs.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (outs.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "out",
        label: p.label || `out${idx + 1}`,
        type: p.type || "auto",
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });
    return anchors;
  },

  getCppCsvAnchors(node) {
    if (!node || node.type !== "cpp-csv") return [];
    const cfg = this.getCppCsvConfig(node);
    const csvSource = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : node.text;
    const parsed = this.parseCppCsvData(csvSource || "", cfg);
    const anchors = [];
    const headerFrac = 0.24;
    const usable = 0.72;
    if (cfg.enableExportInputs) {
      for (let i = 0; i < cfg.exportInputCount; i++) {
        const ry = Number((headerFrac + ((i + 1) / (cfg.exportInputCount + 1)) * usable).toFixed(4));
        anchors.push({
          nodeId: node.id,
          portId: `in_${i}`,
          kind: "in",
          label: `vec${i + 1}`,
          type: "vector<double>",
          rx: 0,
          ry,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * ry)
        });
      }
    }
    const outPorts = [
      ...parsed.columns.map((c, idx) => ({
        portId: `out_${idx}`,
        label: c.name,
        type: c.type
      })),
      {
        portId: "out_matrix",
        label: "matriz",
        type: "vector<vector<double>>"
      }
    ];
    outPorts.forEach((p, idx) => {
      const ry = Number((headerFrac + ((idx + 1) / (outPorts.length + 1)) * usable).toFixed(4));
      anchors.push({
        nodeId: node.id,
        portId: p.portId,
        kind: "out",
        label: p.label,
        type: p.type,
        rx: 1,
        ry,
        x: Math.round(node.x + node.w),
        y: Math.round(node.y + node.h * ry)
      });
    });
    return anchors;
  },

  getCppPlotAnchors(node) {
    if (!node || node.type !== "cpp-plot") return [];
    const cfg = this.getCppPlotConfig(node);
    if (cfg.useCustomX) {
      return [
        {
          nodeId: node.id,
          portId: "in_0",
          kind: "in",
          label: "Y",
          type: "vector<double>",
          rx: 0,
          ry: 0.42,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * 0.42)
        },
        {
          nodeId: node.id,
          portId: "in_1",
          kind: "in",
          label: "X",
          type: "vector<double>",
          rx: 0,
          ry: 0.72,
          x: Math.round(node.x),
          y: Math.round(node.y + node.h * 0.72)
        }
      ];
    }
    const ry = 0.56;
    return [{
      nodeId: node.id,
      portId: "in_0",
      kind: "in",
      label: "dados",
      type: "vector<double>",
      rx: 0,
      ry,
      x: Math.round(node.x),
      y: Math.round(node.y + node.h * ry)
    }];
  },

  getCppStringAnchors(node) {
    if (!node || node.type !== "cpp-string") return [];
    const cfg = this.getCppStringConfig(node);
    const outType = (cfg.op === "length" || cfg.op === "find")
      ? "int"
      : (cfg.op === "contains" ? "bool" : (cfg.op === "split" ? "vector<string>" : "string"));
    const ins = cfg.isTwoIn
      ? [
          { nodeId: node.id, portId: "in_0", kind: "in", label: "A", type: "string", rx: 0, ry: 0.44, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.44) },
          { nodeId: node.id, portId: "in_1", kind: "in", label: "B", type: "string", rx: 0, ry: 0.74, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.74) }
        ]
      : [
          { nodeId: node.id, portId: "in_0", kind: "in", label: "texto", type: "string", rx: 0, ry: 0.58, x: Math.round(node.x), y: Math.round(node.y + node.h * 0.58) }
        ];
    return [
      ...ins,
      { nodeId: node.id, portId: "out_0", kind: "out", label: cfg.op, type: outType, rx: 1, ry: 0.58, x: Math.round(node.x + node.w), y: Math.round(node.y + node.h * 0.58) }
    ];
  },

  getCustomShapeAnchors(node) {
    if (!node || node.type !== "custom-shape") return [];
    const ports = (Array.isArray(node.customPorts) ? node.customPorts : []).filter(p => p.kind !== "config");
    return ports.map(p => {
      const rx = Number.isFinite(Number(p.rx)) ? Number(p.rx) : 0.5;
      const ry = Number.isFinite(Number(p.ry)) ? Number(p.ry) : 0.5;
      return {
        nodeId: node.id,
        portId: p.portId,
        kind: p.kind || "in",
        label: p.label || p.portId,
        rx,
        ry,
        x: Math.round(node.x + node.w * rx),
        y: Math.round(node.y + node.h * ry)
      };
    });
  },

  findIncomingArrowInList(nodes, arrows, nodeId, portId, fallbackIdx = 0) {
    if (!arrows?.length) return null;
    const direct = arrows.find(a => a.endBind?.nodeId === nodeId && a.endBind?.portId === portId && a.startBind?.nodeId);
    if (direct) return direct;
    // Se a seta foi conectada pela ferramenta Seta sem portId exato, casa pela âncora mais próxima
    const node = (nodes || []).find(n => n.id === nodeId);
    if (!node) return null;
    const anchors = this.getNodeAnchors(node).filter(a => a.kind === "in" || a.kind === "inout");
    const target = anchors.find(a => a.portId === portId) || anchors[fallbackIdx];
    if (!target) return null;
    const match = arrows.find(a =>
      a.endBind?.nodeId === nodeId &&
      a.startBind?.nodeId &&
      Math.hypot(a.endBind.rx - target.rx, a.endBind.ry - target.ry) < 0.08
    );
    if (match) return match;
    if (anchors.length === 1) {
      return arrows.find(a => a.endBind?.nodeId === nodeId && a.startBind?.nodeId) || null;
    }
    return null;
  },

  findIncomingArrowToNodePort(nodeId, portId, fallbackIdx = 0) {
    return this.findIncomingArrowInList(this.board?.nodes, this.board?.arrows, nodeId, portId, fallbackIdx);
  },

  normalizeCppArrowDirection(arrow) {
    if (!arrow?.startBind?.nodeId || !arrow?.endBind?.nodeId || !this.board) return false;
    const sNode = this.board.nodes.find(n => n.id === arrow.startBind.nodeId);
    const eNode = this.board.nodes.find(n => n.id === arrow.endBind.nodeId);
    if (!sNode || !eNode) return false;
    const sAnchors = this.getNodeAnchors(sNode);
    const eAnchors = this.getNodeAnchors(eNode);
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

  normalizeAllCppArrows() {
    if (!this.board?.arrows?.length) return false;
    let changed = false;
    this.board.arrows.forEach(a => {
      if (this.normalizeCppArrowDirection(a)) changed = true;
    });
    return changed;
  }
});
