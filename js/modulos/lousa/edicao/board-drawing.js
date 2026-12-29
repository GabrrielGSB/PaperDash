/* Desenho livre e borracha, e a animação de quem entra ou sai da Lousa. */
Object.assign(BoardEditor, {
  isPointNearStroke(wp, stroke, tolWorld) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || !pts.length || this.isSmudge(stroke)) return false;
    const tol = tolWorld + this.strokeReach(stroke) / 2;
    if (pts.length === 1) return Math.hypot(wp.x - pts[0][0], wp.y - pts[0][1]) <= tol;
    for (let i = 1; i < pts.length; i++) {
      if (this.pointToSegmentDist(wp.x, wp.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= tol) return true;
    }
    return false;
  },

  // Deixa uma cópia do que vai ser apagado sumindo por cima da Lousa. Chamar antes de redesenhar. Só o que está na página
  fadeOutElements(items) {
    const world = document.getElementById("board-world");
    if (!world || !items.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ghosts = [];
    for (const { kind, id } of items) {
      const el = this.liveEl(kind, id);
      if (!el) continue;
      const copy = el.cloneNode(true);
      // A cópia de um canvas nasce vazia
      const inks = copy.querySelectorAll("canvas");
      el.querySelectorAll("canvas").forEach((from, i) => { if (from.width && from.height) inks[i].getContext("2d")?.drawImage(from, 0, 0); });
      // Áreas invisíveis de clique ficam de fora
      if (kind !== "node") copy.querySelectorAll('[stroke="transparent"]').forEach(hit => hit.remove());
      [copy, ...copy.querySelectorAll("*")].forEach(n => {
        ["id", "data-node-id", "data-arrow-id", "data-stroke-id", "data-cad-id"].forEach(a => n.removeAttribute(a));
        n.style.pointerEvents = "none";
      });
      if (kind !== "node") copy.classList.add("board-fade-layer");
      copy.classList.remove("is-selected");
      copy.classList.add("board-fade-out");
      ghosts.push(copy);
      if (ghosts.length >= 60) break;
    }
    world.append(...ghosts);
    setTimeout(() => ghosts.forEach(el => el.remove()), 520);
  },

  // Faz surgir o que acabou de ser colocado: [["node" ou "arrow", elemento], ...]. Chamar depois de redesenhar.
  popInNewElements(added) {
    const els = added.slice(0, 60).map(([kind, item]) => this.liveEl(kind, item.id)).filter(Boolean);
    els.forEach(el => el.classList.add("board-pop-in"));
    setTimeout(() => els.forEach(el => el.classList.remove("board-pop-in")), 550);
  },

  // Há algo selecionado que não seja só a seta sob o mouse?
  hasPickedSelection() {
    const single = this.getSingleSelected();
    return this.selectedItems.length > 0 && !(single?.kind === "arrow" && single.id === this._hoverArrowId);
  },

  // Com a ferramenta de seta, passar o mouse sobre uma seta já mostra as alças dela, se nada estiver selecionado
  hoverSelectArrow(e) {
    if (APP.activeTab !== "lousa" || !this.board || this.activeTool !== "arrow") return;
    if (e.pointerType !== "mouse" || e.buttons || this.interaction || this.radialOpened) return;
    if (document.getElementById("board-arrow-tail-editor")) return;
    const el = e.target.closest?.("#board-world :is([data-arrow-id], [data-arrow-curve], [data-arrow-elbow])");
    const id = el ? (el.dataset.arrowId || el.dataset.arrowCurve || el.dataset.arrowElbow) : null;
    if (id) {
      if (this.isItemSelected("arrow", id) || this.hasPickedSelection()) return;
      this.setSingleSelected("arrow", id);
      this._hoverArrowId = id;
    } else {
      if (!this._hoverArrowId) return;
      if (this.isItemSelected("arrow", this._hoverArrowId)) this.clearSelection();
      this._hoverArrowId = null;
    }
    this.renderSvgLayer();
  },

  endShiftSelect() {
    const prev = this._shiftPrevTool;
    if (!prev) return;
    this._shiftPrevTool = null;
    // Se outra ferramenta foi escolhida enquanto o Shift estava apertado, ela fica
    if (this.activeTool !== "select") return;
    this.activeTool = prev;
    this.updateViewportCursor();
    this.updateToolbarUI();
  },

  eraseAtClient(clientX, clientY, it) {
    if (!this.board) return;
    const wp = this.screenToWorld(clientX, clientY);
    const zoom = this.board.viewport?.zoom || 1;
    const tol = 9 / zoom;
    const free = item => !this.isHidden(item) && !this.isLocked(item);
    const hitNodes = this.visibleFromTop("node", wp, 40 / Math.min(1, zoom)).reverse().filter(n => free(n) && this.isPointInNodeBox(wp, n));
    const hitArrows = this.itemsNear("arrow", wp.x, wp.y, tol + 12).filter(a => free(a) && this.isPointNearArrow(wp, a, tol + (a.width || 2.5) / 2));
    const hitStrokes = this.itemsNear("stroke", wp.x, wp.y, tol + 60).filter(s => free(s) && this.isPointNearStroke(wp, s, tol));
    const hitCad = this.itemsNear("cad", wp.x, wp.y, tol + 12).filter(c => free(c) && this.isPointNearCadShape?.(wp, c, tol));
    this.wipeChalk(wp, hitStrokes, it);
    if (!hitNodes.length && !hitArrows.length && !hitStrokes.length && !hitCad.length) return;
    if (it && !it.pushed) {
      const hit = [...hitNodes.map(n => ["node", n]), ...hitArrows.map(a => ["arrow", a]), ...hitStrokes.map(s => ["stroke", s]), ...hitCad.map(c => ["cad", c])];
      this.pushHistory([...hit, ...hit.flatMap(([kind, i]) => (kind === "node" ? this.arrowsOf(i.id) : kind === "arrow" ? this.arrowsOnArrow(i.id) : [])).map(a => ["arrow", a])]);
      it.pushed = true;
    }
    this.fadeOutElements([
      ...hitNodes.slice(-1).map(n => ({ kind: "node", id: n.id })),
      ...hitArrows.map(a => ({ kind: "arrow", id: a.id })),
      ...hitStrokes.map(s => ({ kind: "stroke", id: s.id })),
      ...hitCad.map(c => ({ kind: "cad", id: c.id }))
    ]);
    // Em cada passada apaga apenas o elemento mais ao topo sob a borracha: nós têm prioridade sobre traços/setas
    const top = hitNodes[hitNodes.length - 1], gone = [["arrow", hitArrows], ["stroke", hitStrokes], ["cad", hitCad], ["node", top ? [top] : []]];
    if (top && this.editingNodeId === top.id) this.editingNodeId = null;
    for (const [kind, list] of gone) if (list.length) this.takeOut(kind, list.map(i => i.id));
    if (this.selectedItems.length) {
      this.clearSelection();
      this.syncSelectionDOMClasses();
    }
    this.showEmptyHint();
    window.BoardLayers?.refresh();
    this.scheduleSave(true);
    if (top?.type.startsWith("cpp") || hitArrows.some(a => a.startBind?.nodeId || a.endBind?.nodeId)) {
      this.refreshCppFlowOutputs();
      this.syncCppPortConnectionDots();
    }
  },

  // Tira elementos da Lousa e da página. As setas que estavam presas neles ficam soltas onde estão
  takeOut(kind, ids) {
    const live = this.liveView(), loose = kind === "node" ? ids.flatMap(id => this.arrowsOf(id)) : kind === "arrow" ? ids.flatMap(id => this.arrowsOnArrow(id)) : [];
    this.removeItems(kind, new Set(ids));
    if (live) for (const id of ids) { const one = live[kind].get(id); if (one) this.dropLive(live, one); }
    if (kind === "node" && loose.length) {
      this.syncBoundArrows(ids);
      this.paintItems(loose.filter(a => this.arrowById(a.id)).map(a => ["arrow", a]), { overlay: false });
    } else if (loose.length) this.syncArrowJoints();
    if (this.isFar()) this.farTouched([]);
  },

  cleanupLiveDraw(it) {
    if (!it) return;
    if (it.sound) this.stopWritingSound();
    if (it.rafId) {
      cancelAnimationFrame(it.rafId);
      it.rafId = 0;
    }
    if (it.liveCanvas) it.liveCanvas.style.display = "none"; // serve para o próximo traço
    it.livePath?.remove();
  },

  flushLiveDraw(it) {
    if (!it || it.mode !== "draw") return;
    const ctx = it.ctx;
    const pts = it.points;
    if (!ctx || !pts || pts.length < 2) return;
    if (it.pen) return this.drawLivePen(it);
    const { panX, panY, zoom } = it;
    let i = Math.max(1, it.drawnCount || 1);
    ctx.beginPath();
    if (i === 1) {
      const p0x = pts[0][0] * zoom + panX;
      const p0y = pts[0][1] * zoom + panY;
      const p1x = pts[1][0] * zoom + panX;
      const p1y = pts[1][1] * zoom + panY;
      ctx.moveTo(p0x, p0y);
      if (pts.length === 2) {
        ctx.lineTo(p1x, p1y);
      } else {
        ctx.lineTo((p0x + p1x) / 2, (p0y + p1y) / 2);
      }
      i = 2;
    } else {
      const prev = pts[i - 2];
      const curr = pts[i - 1];
      ctx.moveTo(((prev[0] + curr[0]) / 2) * zoom + panX, ((prev[1] + curr[1]) / 2) * zoom + panY);
    }
    for (; i < pts.length; i++) {
      const c = pts[i - 1];
      const n = pts[i];
      ctx.quadraticCurveTo(
        c[0] * zoom + panX,
        c[1] * zoom + panY,
        ((c[0] + n[0]) / 2) * zoom + panX,
        ((c[1] + n[1]) / 2) * zoom + panY
      );
    }
    ctx.stroke();
    it.drawnCount = pts.length;
  },

  simplifyStrokePoints(points, tolerance = 0.8) {
    if (!Array.isArray(points) || points.length <= 4) return points;
    const sqTol = tolerance * tolerance;
    const sqSegDist = (p, a, b) => {
      let x = a[0], y = a[1];
      let dx = b[0] - x, dy = b[1] - y;
      if (dx !== 0 || dy !== 0) {
        const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
        if (t > 1) { x = b[0]; y = b[1]; }
        else if (t > 0) { x += dx * t; y += dy * t; }
      }
      dx = p[0] - x; dy = p[1] - y;
      return dx * dx + dy * dy;
    };
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [first, last] = stack.pop();
      let maxSq = sqTol, idx = -1;
      for (let i = first + 1; i < last; i++) {
        const d = sqSegDist(points[i], points[first], points[last]);
        if (d > maxSq) { maxSq = d; idx = i; }
      }
      if (idx !== -1) {
        keep[idx] = 1;
        stack.push([first, idx], [idx, last]);
      }
    }
    const out = [];
    for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
    return out;
  },

  startToolHold(e) {
    this.cancelToolHold();
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const hold = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, timer: null };
    hold.timer = setTimeout(() => {
      if (this._toolHold !== hold) return;
      this._toolHold = null;
      if (!this.activePointers.has(hold.pointerId) || this.activePointers.size !== 1) return;
      const it = this.interaction;
      if (it && it.pointerId === hold.pointerId) {
        if (it.mode === "draw") this.cleanupLiveDraw(it);
        this.interaction = null;
      }
      const toErase = this.activeTool === "draw";
      this.setTool(toErase ? "erase" : "draw");
      this.updateViewportCursor();
      if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) { } }
      showToast(toErase ? "Borracha ativada (segure novamente para voltar ao desenho)." : "Desenho livre ativado.", "info");
    }, 1000);
    this._toolHold = hold;
  },

  cancelToolHold() {
    if (this._toolHold) {
      clearTimeout(this._toolHold.timer);
      this._toolHold = null;
    }
  },

  segmentIntersectsBox(x1, y1, x2, y2, box) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - box.minX],
      [dx, box.maxX - x1],
      [-dy, y1 - box.minY],
      [dy, box.maxY - y1]
    ];
    for (const [p, q] of checks) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }
});
