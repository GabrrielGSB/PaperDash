/**
 * Girar elementos da Lousa. O ângulo é em graus, no sentido horário, contado a partir da vertical.
 * Blocos guardam `angle` e são girados na hora de desenhar; traços, setas e desenhos técnicos têm os pontos girados
 * (e guardam `angle` só para o próximo giro continuar de onde este parou).
 */
Object.assign(BoardEditor, {
  ROTATE_LOCK: 7,     // a quantos graus de um ângulo reto o giro trava
  ROTATE_FINE: 0.2,   // com Shift, quanto do movimento da mão vira giro
  ROTATE_GAP: 32,     // do elemento ao botão, em px de tela

  normAngle(deg) {
    const a = ((deg % 360) + 360) % 360;
    return Math.abs(a - 360) < 0.005 ? 0 : a;
  },

  rotatePoint(x, y, cx, cy, deg) {
    const quarter = deg / 90;
    const [cos, sin] = Number.isInteger(quarter) // nos ângulos retos, sem sobras de arredondamento
      ? [[1, 0], [0, 1], [-1, 0], [0, -1]][((quarter % 4) + 4) % 4]
      : [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
    const dx = x - cx, dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  },

  // Do mundo para dentro do bloco: onde o ponto estaria se o bloco não estivesse girado
  toNodeSpace(wp, node) {
    if (!node.angle) return wp;
    const [x, y] = this.rotatePoint(wp.x, wp.y, node.x + node.w / 2, node.y + node.h / 2, -node.angle);
    return { x, y };
  },

  fromNodeSpace(x, y, node) {
    return node.angle ? this.rotatePoint(x, y, node.x + node.w / 2, node.y + node.h / 2, node.angle) : [x, y];
  },

  getNodeCorners(n) {
    const w = n.w || 0, h = n.h || 0;
    return [[n.x, n.y], [n.x + w, n.y], [n.x + w, n.y + h], [n.x, n.y + h]].map(([x, y]) => this.fromNodeSpace(x, y, n));
  },

  // Em edição o bloco fica reto, para dar para ler e escrever
  applyNodeAngles() {
    for (const n of this.board?.nodes || []) {
      if (!n.angle || this.editingNodeId === n.id) continue;
      const el = document.querySelector(`#board-nodes > [data-node-id="${n.id}"]`);
      if (el) el.style.rotate = `${n.angle}deg`;
    }
  },

  /* ---------- a seleção como uma caixa girada ---------- */

  getRotationPoints(kind, item) {
    if (kind === "node") return this.getNodeCorners(item);
    if (kind === "stroke") return item.points || [];
    if (kind === "arrow") {
      if (item.style === "elbow") return this.getElbowPoints(item);
      if (item.style === "curved") return this.getCurveGeometry(item).samples;
      return [[item.x1, item.y1], [item.x2, item.y2]];
    }
    if (item.cadKind === "sketch") return this.cadLoopPoints(item.loop);
    if (item.cadKind === "arc") return this.sampleCadArcPoints(item, 24);
    if (item.cadKind === "circle") {
      const { cx, cy, r } = item;
      return [[cx - r, cy], [cx + r, cy], [cx, cy - r], [cx, cy + r]];
    }
    return this.getCadShapeSegments(item).flatMap(([x1, y1, x2, y2]) => [[x1, y1], [x2, y2]]);
  },

  // { cx, cy, hw, hh, angle }: centro, metades da largura e da altura, e quanto a seleção já está girada
  getRotationFrame() {
    const picked = this.selectedItems.map(s => ({ kind: s.kind, item: this.findItem(s.kind, s.id) })).filter(p => p.item);
    if (picked.some(p => p.item.type === "frame")) return null; // as regiões ficam sempre retas
    if (!picked.length || (picked.length === 1 && (picked[0].item.cadKind === "circle" || picked[0].item.loop?.type === "circle"))) return null;
    const points = picked.flatMap(p => this.getRotationPoints(p.kind, p.item));
    if (points.length < 2) return null;

    const { kind, item } = picked[0];
    const isLine = picked.length === 1 && (kind === "arrow" || item.cadKind === "line" || item.cadKind === "dimension");
    const first = item.angle || 0;
    // Seta ou reta sozinha: vale a direção dela. Várias coisas juntas: só têm um ângulo se for o mesmo em todas
    const angle = isLine
      ? this.normAngle(Math.atan2(item.x2 - item.x1, item.y1 - item.y2) * 180 / Math.PI)
      : (picked.every(p => Math.abs((p.item.angle || 0) - first) < 0.05) ? first : 0);

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [px, py] of points) {
      const [x, y] = this.rotatePoint(px, py, 0, 0, -angle);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const [cx, cy] = this.rotatePoint((minX + maxX) / 2, (minY + maxY) / 2, 0, 0, angle);
    const tail = kind === "arrow" && picked.length === 1 ? this.getArrowTailLabelGeometry(item) : null;
    return { cx, cy, hw: (maxX - minX) / 2, hh: (maxY - minY) / 2 + (tail ? tail.boxW + 7 : 0), angle };
  },

  // Devolve o elemento original girado `deg` em torno de (cx, cy)
  rotatedCopy(kind, orig, cx, cy, deg) {
    const item = JSON.parse(JSON.stringify(orig));
    if (!deg) return item;
    const spin = (x, y) => this.rotatePoint(x, y, cx, cy, deg).map(v => Number(v.toFixed(2)));
    const spinXY = p => { const [x, y] = spin(p.x, p.y); return { ...p, x, y }; };
    const spinKeys = (kx, ky) => { if (typeof item[kx] === "number") [item[kx], item[ky]] = spin(item[kx], item[ky]); };
    const angle = Number(this.normAngle((orig.angle || 0) + deg).toFixed(1)) % 360;
    if (angle) item.angle = angle;
    else delete item.angle;

    if (kind === "node") {
      const [mx, my] = spin(orig.x + orig.w / 2, orig.y + orig.h / 2);
      item.x = Number((mx - orig.w / 2).toFixed(2));
      item.y = Number((my - orig.h / 2).toFixed(2));
    } else if (kind === "stroke") {
      item.points = orig.points.map(([x, y, ...rest]) => [...spin(x, y), ...rest]);
    } else if (kind === "arrow") {
      if (orig.style === "curved" && !orig.curvePoints?.length && typeof orig.curveDx !== "number") {
        const def = this.getDefaultCurveDelta(orig.x1, orig.y1, orig.x2, orig.y2);
        item.curveDx = def.dx;
        item.curveDy = def.dy;
      }
      if (typeof item.curveDx === "number") {
        [item.curveDx, item.curveDy] = this.rotatePoint(item.curveDx, item.curveDy || 0, 0, 0, deg).map(v => Number(v.toFixed(2)));
      }
      if (orig.style === "elbow" && Math.round(deg / 90) % 2) {
        const axis = orig.elbowAxis || (Math.abs(orig.y2 - orig.y1) > Math.abs(orig.x2 - orig.x1) ? "v" : "h");
        item.elbowAxis = axis === "v" ? "h" : "v";
      }
      spinKeys("x1", "y1");
      spinKeys("x2", "y2");
      if (item.waypoints) item.waypoints = item.waypoints.map(spinXY);
      if (item.curvePoints) item.curvePoints = item.curvePoints.map(spinXY);
    } else if (kind === "cad" && orig.cadKind === "sketch") {
      if (orig.loop) this.rotateCadLoop(item, cx, cy, deg);
    } else if (kind === "cad") {
      if (orig.cadKind === "rect") {
        // Um retângulo só sabe ficar reto: girado, vira um contorno fechado de quatro pontos
        const { x, y, w, h } = orig;
        ["x", "y", "w", "h"].forEach(k => delete item[k]);
        item.cadKind = "polyline";
        item.closed = true;
        item.points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => spin(...p));
        return item;
      }
      [["x1", "y1"], ["xm", "ym"], ["x2", "y2"], ["cx", "cy"]].forEach(([kx, ky]) => spinKeys(kx, ky));
      if (Array.isArray(item.points)) item.points = item.points.map(([x, y]) => spin(x, y));
      if (item.cadKind === "polygon") item.rotation = (orig.rotation ?? -Math.PI / 2) + deg * Math.PI / 180;
    }
    return item;
  },

  /* ---------- botão de girar ---------- */

  // Embaixo do elemento; se ali não aparece na tela, em cima ou nos lados. A direção acompanha o giro
  rotateHandleSpot(frame, side = null) {
    const vp = document.getElementById("board-viewport");
    const c = this.worldToScreen(frame.cx, frame.cy), zoom = this.board.viewport.zoom, edge = 22;
    const at = s => {
      const rad = (frame.angle + s) * Math.PI / 180, ux = Math.sin(rad), uy = -Math.cos(rad);
      const reach = (s % 180 ? frame.hw : frame.hh) * zoom + this.ROTATE_GAP;
      return { side: s, ux, uy, x: c.x + ux * reach, y: c.y + uy * reach };
    };
    if (side !== null) return at(side);
    const fits = p => p.x >= edge && p.y >= edge && p.x <= vp.clientWidth - edge && p.y <= vp.clientHeight - edge;
    const spot = [180, 0, 90, 270].map(at).find(fits);
    if (spot) return spot;
    const below = at(180);
    below.x = Math.max(edge, Math.min(vp.clientWidth - edge, below.x));
    below.y = Math.max(edge, Math.min(vp.clientHeight - edge, below.y));
    return below;
  },

  positionRotateHandle() {
    const btn = document.getElementById("board-rotate-handle");
    if (!btn) return;
    const it = this.interaction?.mode === "rotate-selection" ? this.interaction : null;
    const show = this.board && this.selectedItems.length && !this.editingNodeId;
    const frame = !show ? null : it ? { ...it.frame, angle: it.shown } : this.getRotationFrame();
    const spot = frame && this.rotateHandleSpot(frame, it ? it.side : null);
    this._rotateSpot = spot || null;
    btn.hidden = !spot;
    btn.classList.toggle("is-turning", !!it);
    if (spot) {
      btn.style.left = `${spot.x.toFixed(1)}px`;
      btn.style.top = `${spot.y.toFixed(1)}px`;
      this.orientResizeCursors();
    }
    this.drawRotateGuide(it, frame, spot);
  },

  // As setas do cursor nas alças de redimensionar acompanham o bloco girado
  orientResizeCursors() {
    const single = this.getSingleSelected();
    if (single?.kind !== "node") return;
    const turn = Math.round((this.findItem("node", single.id)?.angle || 0) / 45);
    const cursors = ["nwse", "ns", "nesw", "ew"];
    document.querySelectorAll(`#board-nodes > [data-node-id="${single.id}"] > .board-resize-handle`).forEach(h => {
      const i = this.RESIZE_HANDLES.findIndex(r => r.dir === h.dataset.resizeHandle);
      if (i >= 0) h.style.cursor = `${cursors[(i + turn) % 4]}-resize`;
    });
  },

  // Enquanto gira: a vertical tracejada, a direção atual, o arco entre as duas e o ângulo escrito
  drawRotateGuide(it, frame, spot) {
    const guide = document.getElementById("board-rotate-guide"), label = document.getElementById("board-rotate-label");
    if (!guide || !label) return;
    guide.toggleAttribute("hidden", !it);
    label.hidden = !it;
    if (!it) return;
    const c = this.worldToScreen(frame.cx, frame.cy);
    const len = Math.max(56, Math.min(170, frame.hh * this.board.viewport.zoom + 24)), r = Math.min(34, len * 0.5);
    const rad = it.shown * Math.PI / 180, ux = Math.sin(rad), uy = -Math.cos(rad);
    guide.classList.toggle("is-locked", it.locked);
    guide.innerHTML = `
      <line class="up" x1="${c.x}" y1="${c.y}" x2="${c.x}" y2="${c.y - len}" />
      ${it.shown ? `<path d="M ${c.x} ${c.y - r} A ${r} ${r} 0 ${it.shown > 180 ? 1 : 0} 1 ${c.x + ux * r} ${c.y + uy * r}" />` : ""}
      <line x1="${c.x}" y1="${c.y}" x2="${c.x + ux * len}" y2="${c.y + uy * len}" />
      <circle cx="${c.x}" cy="${c.y}" r="3.5" />`;
    label.textContent = `${it.shown.toFixed(it.fine || it.shown % 1 ? 1 : 0).replace(".", ",")}°`;
    label.classList.toggle("is-locked", it.locked);
    const vp = document.getElementById("board-viewport");
    label.style.left = `${Math.max(36, Math.min(vp.clientWidth - 36, spot.x + spot.ux * 42))}px`;
    label.style.top = `${Math.max(20, Math.min(vp.clientHeight - 20, spot.y + spot.uy * 36))}px`;
  },

  /* ---------- gesto ---------- */

  startRotateSelection(e) {
    if (e.button !== 0 || !this.board || this.interaction) return;
    const frame = this.getRotationFrame();
    if (!frame) return;
    e.preventDefault();
    e.stopPropagation();
    this._pendingTapCandidate = null;
    this._pendingMouseClick = null;
    this.guardAnimationBeforeEdit?.();
    const animAutoKey = !!this.isAnimAutoKeyActive?.();
    const animPoseBefore = animAutoKey && window.BoardAnimCore
      ? window.BoardAnimCore.poseAtTime(this.board, this.getActiveTimelineAnimation(), this._animTime || 0)
      : null;
    this.interaction = {
      mode: "rotate-selection",
      pointerId: e.pointerId,
      frame,
      side: (this._rotateSpot || this.rotateHandleSpot(frame)).side,
      items: this.selectedItems.map(s => ({ ...s, orig: JSON.parse(JSON.stringify(this.findItem(s.kind, s.id) || null)) })).filter(s => s.orig),
      startX: e.clientX,
      startY: e.clientY,
      last: this.pointerAngle(e, frame),
      turn: 0,
      shown: frame.angle,
      locked: frame.angle % 90 === 0,
      fine: false,
      moved: false,
      animAutoKey,
      animPoseBefore
    };
    try { document.getElementById("board-viewport").setPointerCapture(e.pointerId); } catch (_) { }
    document.getElementById("board-context-bar")?.classList.add("hidden");
    const arc = document.getElementById("board-color-arc");
    if (arc) arc.hidden = true;
    this.positionRotateHandle();
  },

  pointerAngle(e, frame) {
    const wp = this.screenToWorld(e.clientX, e.clientY);
    return Math.atan2(wp.x - frame.cx, frame.cy - wp.y) * 180 / Math.PI;
  },

  // Do giro da mão para o ângulo do elemento: trava perto dos ângulos retos, ou vai de décimo em décimo com Shift
  resolveRotateAngle(raw, fine) {
    const right = Math.round(raw / 90) * 90;
    const angle = fine ? Math.round(raw * 10) / 10 : (Math.abs(raw - right) <= this.ROTATE_LOCK ? right : Math.round(raw));
    return { angle: Number(this.normAngle(angle).toFixed(1)) % 360, locked: Math.abs(angle - right) < 0.05 };
  },

  moveRotateSelection(it, e) {
    if (!it.moved && Math.hypot(e.clientX - it.startX, e.clientY - it.startY) < 3) return;
    const now = this.pointerAngle(e, it.frame);
    const step = ((now - it.last + 540) % 360) - 180;
    it.last = now;
    // Ao apertar o Shift, o ajuste fino parte do ângulo que está na tela, sem salto
    if (e.shiftKey && !it.fine) it.turn = it.shown - it.frame.angle;
    it.fine = e.shiftKey;
    it.turn += step * (it.fine ? this.ROTATE_FINE : 1);
    if (!it.moved) {
      this.pushHistory();
      it.moved = true;
    }

    const { angle, locked } = this.resolveRotateAngle(it.frame.angle + it.turn, it.fine);
    it.shown = angle;
    it.locked = locked;
    this.applyRotation(it, angle - it.frame.angle);
    this.positionRotateHandle();
  },

  applyRotation(it, deg) {
    const { cx, cy } = it.frame;
    const turning = new Set(it.items.filter(s => s.kind === "node").map(s => s.id));
    const lists = { node: this.board.nodes, arrow: this.board.arrows, stroke: this.board.strokes, cad: this.board.cadShapes || [] };
    for (const s of it.items) {
      const i = lists[s.kind].findIndex(x => x.id === s.id);
      if (i < 0) continue;
      const next = this.rotatedCopy(s.kind, s.orig, cx, cy, deg);
      if (s.kind === "node") {
        // Mesmo objeto: há partes da Lousa que guardam a referência do bloco
        const node = lists.node[i];
        node.x = next.x;
        node.y = next.y;
        if (next.angle) node.angle = next.angle;
        else delete node.angle;
        const el = document.querySelector(`#board-nodes > [data-node-id="${s.id}"]`);
        if (el) {
          el.style.left = `${node.x}px`;
          el.style.top = `${node.y}px`;
          el.style.rotate = node.angle ? `${node.angle}deg` : "";
        }
        continue;
      }
      if (s.kind === "arrow" && deg) {
        // Como ao mover: a ponta presa num bloco que não está girando se solta
        if (next.startBind && !turning.has(next.startBind.nodeId)) delete next.startBind;
        if (next.endBind && !turning.has(next.endBind.nodeId)) delete next.endBind;
      }
      lists[s.kind][i] = next;
    }
    this.syncBoundArrows();
    this.renderSvgLayer();
  },

  endRotateSelection(it) {
    if (it.moved) {
      if (it.animAutoKey && this.isAnimAutoKeyActive?.()) {
        const poses = [];
        const lists = { node: this.board.nodes, arrow: this.board.arrows, stroke: this.board.strokes, cad: this.board.cadShapes || [] };
        for (const s of it.items || []) {
          const i = lists[s.kind].findIndex(x => x.id === s.id);
          if (i < 0) continue;
          if (s.kind === "node") {
            const node = lists.node[i];
            const origAngle = s.orig.angle || 0;
            const dAngle = (node.angle || 0) - origAngle;
            const dx = (node.x || 0) - (s.orig.x || 0);
            const dy = (node.y || 0) - (s.orig.y || 0);
            const bp = it.animPoseBefore?.nodes?.get(s.id);
            poses.push({
              kind: "node",
              id: s.id,
              base: s.orig,
              props: {
                angle: (bp?.angle ?? origAngle) + dAngle,
                x: (bp?.x ?? s.orig.x ?? 0) + dx,
                y: (bp?.y ?? s.orig.y ?? 0) + dy
              }
            });
            node.x = s.orig.x;
            node.y = s.orig.y;
            if (s.orig.angle) node.angle = s.orig.angle;
            else delete node.angle;
            const el = document.querySelector(`#board-nodes > [data-node-id="${s.id}"]`);
            if (el) {
              el.style.left = `${node.x}px`;
              el.style.top = `${node.y}px`;
              el.style.rotate = node.angle ? `${node.angle}deg` : "";
            }
          } else {
            lists[s.kind][i] = s.orig;
          }
        }
        this.syncBoundArrows();
        this.renderSvgLayer();
        if (poses.length) this.recordPoseForItems?.(poses, { pushHistory: false });
      }
      if (it.items.some(s => s.kind === "arrow")) this.refreshCppFlowOutputs(true);
      this.scheduleSave();
    }
    this.updateToolbarUI();
    this.renderContextBar();
  }
});
