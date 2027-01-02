/* O mouse, a caneta e o toque sobre a Lousa: selecionar, mover, redimensionar, ligar setas e desenhar. */
Object.assign(BoardEditor, {
  isPointInNodeBox(wp, node) {
    if (!wp || !node) return false;
    if (node.type === "frame") return this.isOnFrameEdge(wp, node);
    wp = this.toNodeSpace(wp, node);
    return wp.x >= node.x && wp.x <= node.x + node.w && wp.y >= node.y && wp.y <= node.y + node.h;
  },

  findTopNodeAt(wp) {
    if (!this.board?.nodes?.length || !wp) return null;
    // A borda e o nome de uma região ficam um pouco para fora dela
    return this.visibleFromTop("node", wp, 40 / Math.min(1, this.board.viewport?.zoom || 1)).find(n => this.isPointInNodeBox(wp, n)) || null;
  },

  onViewportClick(e) {
    const anchor = e.target.closest('.board-md a[href^="#"]');
    if (!anchor) return;
    e.preventDefault();
    e.stopPropagation();
    this.scrollMdPreviewToHash(anchor);
  },

  onViewportDoubleClick(e) {
    // Duplo clique num desenho técnico abre as ferramentas dele, já com ele escolhido
    // (achado pela posição: o clique prende o ponteiro na Lousa, e o alvo do evento é ela, não o traço)
    if (this.activeTool !== "select" || e.target.closest("[data-node-id], button, input")) return;
    if (this._jumping || this._linkPick || this.linkAt?.(e.clientX, e.clientY)) return; // com link, os dois cliques são dele
    const wp = this.screenToWorld(e.clientX, e.clientY), tol = 9 / (this.board.viewport.zoom || 1);
    const cad = this.visibleFromTop("cad", wp, tol).find(c => this.isPointNearCadShape(wp, c, tol));
    if (cad && this.cadLoop(cad)) {
      if (this.refuseLocked(cad)) return;
      window.CadSketch.pickOnOpen = cad.id;
      this.setTool("cad:select");
    }
  },

  // Com o desenho livre ou a borracha, só a caneta e o mouse riscam: o dedo move a Lousa (a menos que a opção esteja ligada)
  fingerMoves(e) {
    return e.pointerType === "touch" && !this.fingerDraws && (this.activeTool === "draw" || this.activeTool === "erase");
  },

  // Antes do clique que abre as configurações: no primeiro toque da pessoa, a opção já está lá
  noteTouch(e) {
    if (this.touchSeen || (e.pointerType !== "touch" && e.pointerType !== "pen")) return;
    this.touchSeen = true;
    this.savePrefs();
  },

  toggleFingerDraws() {
    this.fingerDraws = !this.fingerDraws;
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  // Uma vez só: quem desenhava com o dedo precisa saber onde ligar de novo
  hintFingerDraws() {
    if (this.fingerHintShown) return;
    this.fingerHintShown = true;
    this.savePrefs();
    showToast("O dedo move a lousa e a caneta desenha. Para desenhar com o dedo, ligue a opção nas configurações da lousa.", "info");
  },

  /* ---------- dois dedos na tela ---------- */
  // Os dois andando é a pinça: zoom e mover. Um parado e o outro passando para a esquerda desfaz; para a direita, refaz.
  TWO_FINGER_START: 14, // px que o dedo que menos andou precisa andar para ser pinça
  TWO_FINGER_SWIPE: 50, // px que o outro anda para desfazer ou refazer
  TWO_FINGER_SHARE: 0.35, // andou menos que esta parte do outro: está parado, só tremeu
  PALM_WIDTH: 60, // um contato mais largo que isto é a mão apoiada

  startTwoFingers(points, swipes = true) {
    return { from: points.map(p => ({ x: p.x, y: p.y })), swipes, mode: null };
  },

  // Devolve "undo" ou "redo" uma vez, quando o gesto se completa. `state.mode` diz o que ele é: null enquanto não dá para saber,
  // "zoom" ou "done", que espera um dos dedos sair
  readTwoFingers(state, points) {
    if (state.mode) return null;
    const [a, b] = state.from.map((from, i) => {
      const dx = points[i].x - from.x;
      return { dx, size: Math.hypot(dx, points[i].y - from.y) };
    });
    const [less, more] = a.size < b.size ? [a, b] : [b, a];
    if (less.size >= more.size * this.TWO_FINGER_SHARE) {
      if (less.size > this.TWO_FINGER_START) state.mode = "zoom";
    } else if (state.swipes && more.size >= this.TWO_FINGER_SWIPE && Math.abs(more.dx) >= this.TWO_FINGER_SWIPE * 0.4) {
      state.mode = "done";
      return more.dx < 0 ? "undo" : "redo";
    }
    return null;
  },

  isFinger(e) {
    return e.pointerType === "touch" && Math.max(e.width || 0, e.height || 0) <= this.PALM_WIDTH;
  },

  runTwoFingers(action) {
    try { navigator.vibrate?.(15); } catch (_) { }
    this[action]();
  },

  onViewportPointerDown(e) {
    if (!this.board) return;
    if (this.canRadialPinch() && e.pointerType !== "mouse") return;
    if (e.target.closest("#board-context-bar")) return;
    if (e.target.closest("textarea") || e.target.closest("[data-node-editor-controls]")) return;
    if (e.target.closest(".board-md a[href]")) return;

    const scrollableHit = this.getScrollableSelectedNodeContent(e.target);
    if (e.pointerType === "mouse" && e.button === 0 && scrollableHit && this.isPointOnContentScrollbar(e, scrollableHit.contentEl)) {
      return;
    }

    // Rejeição de palma: se a caneta está desenhando/apagando, ignora toque acidental na tela
    if ((this.interaction?.mode === "draw" || this.interaction?.mode === "erase") &&
      this.interaction.pointerType === "pen" && e.pointerType === "touch") {
      return;
    }
    if (e.pointerType === "pen") {
      this._penSeenAt = Date.now();
      // A palma encostou antes da caneta: ela deixa de mover a Lousa e de contar como outro dedo
      if (!this.fingerDraws && (this.activeTool === "draw" || this.activeTool === "erase")) {
        this.activePointers.clear();
        this.pinchState = null;
        this._secondFingerTap = null;
        if (this.interaction?.mode === "pan") this.interaction = null;
      }
    } else if (this.fingerMoves(e) && Date.now() - (this._penSeenAt || 0) < this.PALM_AFTER_PEN_MS) {
      return; // com a caneta em uso ou logo acima da tela, é a mão que encostou
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      if (e.pointerType !== "mouse") {
        this._finger1Anchor = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false, finger: this.isFinger(e) };
        this._secondFingerTap = null;
      }
      try { document.getElementById("board-viewport")?.setPointerCapture(e.pointerId); } catch (_) { }
    }

    // Multi-toque (2 dedos): pinça, desfazer e refazer (readTwoFingers) OU 1 dedo parado + 2 cliques com o outro dedo para abrir o menu circular
    if (e.pointerType === "touch" && this.activePointers.size === 2) {
      this._pendingTapCandidate = null;
      this.lastTouchTap = null;
      if (this.interaction?.mode === "draw") {
        this.cleanupLiveDraw(this.interaction);
        if (this.interaction.points?.length > 6) this.commitStroke(this.interaction);
      }
      this.interaction = null;
      this._secondFingerTap = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        moved: false
      };
      const first = this._finger1Anchor;
      const fingers = this.isFinger(e) && (!this.activePointers.has(first?.pointerId) || first.finger);
      this.pinchState = this.startTwoFingers([...this.activePointers.values()], fingers);
      return;
    }
    if (e.pointerType === "touch" && this.activePointers.size > 2) {
      this._secondFingerTap = null;
      this._lastSecondFingerTap = null;
    }

    // No tablet/toque, dois cliques rápidos abrem o menu circular (ou edição de texto em blocos)
    if (e.pointerType !== "mouse" && this.activePointers.size === 1 && !e.target.closest("[data-resize-handle], [data-cad-handle], [data-arrow-endpoint]")) {
      this._pendingTapCandidate = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now()
      };
    } else {
      this._pendingTapCandidate = null;
    }

    if (e.pointerType === "mouse" && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.target.closest("[data-resize-handle], [data-cad-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]")) {
      this._pendingMouseClick = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: Date.now()
      };
    } else {
      this._pendingMouseClick = null;
    }

    if (this.editingNodeId && !e.target.closest(`[data-node-id="${this.editingNodeId}"]`)) {
      this.commitNodeEdit(this.editingNodeId);
    }

    if (e.pointerType !== "mouse" && scrollableHit && this.activePointers.size === 1 &&
      !this.spaceHeld && this.activeTool !== "draw" && this.activeTool !== "arrow" &&
      !e.target.closest("[data-resize-handle], [data-cad-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]")) {
      this.interaction = {
        mode: "scroll-node",
        pointerId: e.pointerId,
        nodeId: scrollableHit.nodeId,
        contentEl: scrollableHit.contentEl,
        startX: e.clientX,
        startY: e.clientY,
        origScrollTop: scrollableHit.contentEl.scrollTop,
        origScrollLeft: scrollableHit.contentEl.scrollLeft,
        canScrollY: scrollableHit.canScrollY,
        canScrollX: scrollableHit.canScrollX,
        moved: false
      };
      return;
    }

    const hasSelection = this.selectedItems.length > 0;
    const hitSelectedHandle = hasSelection && !!e.target.closest("[data-resize-handle], [data-cad-handle], [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]");
    // Na visão de longe o elemento está em uma pintura: é achado pela posição
    const spot = this.isFar() && !hitSelectedHandle && !e.target.closest("#board-nodes > :not(.board-ghost)") ? this.farHit(e.clientX, e.clientY) : null;
    const under = (kind, name) => (spot ? (spot.kind === kind ? { dataset: { [`${kind}Id`]: spot.id } } : null) : e.target.closest(`[data-${name}-id]`));
    const hitArrowEl = under("arrow", "arrow");
    const hitStrokeEl = under("stroke", "stroke");
    const hitCadEl = under("cad", "cad");
    const hitNodeEl = under("node", "node");
    const hitSelectedItem = hasSelection && (
      (hitArrowEl && this.isItemSelected("arrow", hitArrowEl.dataset.arrowId)) ||
      (hitStrokeEl && this.isItemSelected("stroke", hitStrokeEl.dataset.strokeId)) ||
      (hitCadEl && this.isItemSelected("cad", hitCadEl.dataset.cadId)) ||
      (hitNodeEl && this.isItemSelected("node", hitNodeEl.dataset.nodeId))
    );
    const bypassPanForSelection = hasSelection && !this.spaceHeld && !this.tempPanFromDoubleClick && e.button !== 1 && e.button !== 2 && (hitSelectedHandle || hitSelectedItem);

    let tempPanArmedOnDown = false;
    if (e.button === 0 && e.pointerType === "mouse" && this.activeTool === "select" &&
      !this.spaceHeld && !this.tempPanFromDoubleClick &&
      !hitSelectedHandle && !hitArrowEl && !hitStrokeEl && !hitCadEl && !hitNodeEl &&
      this.lastMouseClick && (Date.now() - this.lastMouseClick.time) <= 380 &&
      Math.hypot(e.clientX - this.lastMouseClick.x, e.clientY - this.lastMouseClick.y) <= 10 &&
      !this.linkAt?.(e.clientX, e.clientY)) { // perto de um elemento com link, o segundo clique é para segui-lo
      this.lastMouseClick = null;
      this.tempPanFromDoubleClick = true;
      tempPanArmedOnDown = true;
    }

    const fingerMoves = this.fingerMoves(e);
    if (fingerMoves && this.activeTool === "draw") this.hintFingerDraws();
    const isPanTrigger =
      fingerMoves || !bypassPanForSelection && (
        this.activeTool === "pan" ||
        this.spaceHeld ||
        this.tempPanFromDoubleClick ||
        e.button === 1 ||
        e.button === 2
      );

    if (isPanTrigger) {
      this.interaction = {
        mode: "pan",
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: this.board.viewport.panX,
        origPanY: this.board.viewport.panY,
        isRightClick: e.button === 2,
        rightClickArrowId: e.button === 2 ? (hitArrowEl?.dataset.arrowId || null) : null,
        rightClickNodeId: e.button === 2 ? (hitNodeEl?.dataset.nodeId || null) : null,
        rightClickStrokeId: e.button === 2 ? (hitStrokeEl?.dataset.strokeId || null) : null,
        rightClickCadId: e.button === 2 ? (hitCadEl?.dataset.cadId || null) : null,
        tempPanArmedOnDown,
        moved: false
      };
      this.updateViewportCursor();
      return;
    }

    if (this.activeTool === "erase") {
      this.startToolHold(e);
      this.interaction = {
        mode: "erase",
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        pushed: false,
        moved: false
      };
      this.eraseAtClient(e.clientX, e.clientY, this.interaction);
      return;
    }

    if (this.activeTool === "draw") {
      this.dropSelection();
      this.startToolHold(e);
      const vp = document.getElementById("board-viewport");
      const vpRect = vp ? vp.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      const { panX, panY, zoom } = this.board.viewport;
      const wx = (e.clientX - vpRect.left - panX) / zoom;
      const wy = (e.clientY - vpRect.top - panY) / zoom;

      let liveCanvas = null;
      let ctx = null;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (vp && vpRect.width > 0 && vpRect.height > 0) {
        ({ canvas: liveCanvas, ctx } = this.inkCanvas(vp, vpRect.width, vpRect.height, dpr));
      }

      this.interaction = {
        mode: "draw",
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        colorId: this.drawColorId,
        colorTheme: this.currentColorTheme(),
        width: this.drawWidth,
        seed: this.drawPen === "chalk" ? Math.floor(Math.random() * 1e9) + 1 : 0,
        pen: this.drawPen === "pen" ? null : this.drawPen, // a caneta comum não é guardada no traço
        dpr,
        vpRect,
        panX,
        panY,
        zoom,
        liveCanvas,
        ctx,
        rafId: 0,
        points: [[wx, wy]],
        track: { x: e.clientX, y: e.clientY },
        moved: false
      };
      this.startWritingSound(this.interaction, e);
      return;
    }

    if (this.isCadTool?.(this.activeTool)) return; // quem desenha é a camada do board-cad-sketch.js

    // Com algo selecionado de verdade (e não só pelo mouse ter passado por cima), clicar numa seta ou no próprio selecionado
    // move, como na ferramenta Selecionar. Sem seleção, sobre o corpo de outra seta a nova começa presa nele.
    // As alças e o texto dela respondem sempre
    const picked = this.hasPickedSelection();
    this._hoverArrowId = null;
    const onArrow = e.target.closest("[data-arrow-id], [data-arrow-curve], [data-arrow-elbow]") || hitArrowEl;
    const onArrowPart = e.target.closest("[data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-curvepoint], [data-arrow-curve], [data-arrow-elbow], [data-arrow-tail-edit]");
    if (this.activeTool === "arrow" && !onArrowPart && !(picked && (onArrow || hitSelectedItem || hitSelectedHandle))) {
      this.dropSelection();
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const start = this.resolveArrowEndpointSnap(wp, e.shiftKey);
      const svg = document.getElementById("board-svg");
      const isElbow = this.arrowStyle === "elbow";
      const isCurved = this.arrowStyle === "curved";
      const line = document.createElementNS("http://www.w3.org/2000/svg", isElbow ? "polyline" : isCurved ? "path" : "line");
      const hex = this.resolveStrokeHex(this.drawColorId);
      if (isElbow) {
        line.setAttribute("fill", "none");
        line.setAttribute("stroke-linejoin", "round");
        line.setAttribute("points", `${start.x},${start.y} ${start.x},${start.y}`);
      } else if (isCurved) {
        line.setAttribute("fill", "none");
        line.setAttribute("d", `M ${start.x} ${start.y} L ${start.x} ${start.y}`);
      } else {
        line.setAttribute("x1", String(start.x));
        line.setAttribute("y1", String(start.y));
        line.setAttribute("x2", String(start.x));
        line.setAttribute("y2", String(start.y));
      }
      line.setAttribute("stroke", hex);
      line.setAttribute("stroke-width", "2.5");
      line.setAttribute("stroke-linecap", "butt");
      if (this.arrowStyle === "dashed") line.setAttribute("stroke-dasharray", "7 5");
      const noHead = this.arrowStyle === "line";
      if (!noHead) {
        line.setAttribute("marker-end", `url(#board-arrow-${this.arrowMarkerId(this.drawColorId)})`);
      }
      svg?.appendChild(line);
      this.updateAnchorPreview(!e.shiftKey, start.bind);
      const initAxis = start.bind && (start.bind.ry === 0 || start.bind.ry === 1) && start.bind.rx === 0.5 ? "v" : "h";
      this.interaction = {
        mode: "create-arrow",
        pointerId: e.pointerId,
        colorId: this.drawColorId,
        colorTheme: this.currentColorTheme(),
        arrowStyle: this.arrowStyle,
        noHead,
        elbowAxis: initAxis,
        x1: start.x,
        y1: start.y,
        x2: start.x,
        y2: start.y,
        startBind: start.bind,
        endBind: start.bind,
        pressedArrowId: onArrow?.dataset.arrowId || null,
        liveLine: line
      };
      return;
    }

    // Ferramenta Selecionar
    const resizeHandle = e.target.closest("[data-resize-handle]");
    if (resizeHandle) {
      const nodeId = resizeHandle.dataset.nodeId;
      const dir = resizeHandle.dataset.resizeHandle;
      const node = this.nodeById(nodeId);
      if (!node) return;
      e.stopPropagation();
      this.guardAnimationBeforeEdit?.();
      const animAutoKey = !!this.isAnimAutoKeyActive?.();
      const animPoseBefore = animAutoKey && window.BoardAnimCore
        ? window.BoardAnimCore.poseAtTime(this.board, this.getActiveTimelineAnimation(), this._animTime || 0)
        : null;
      this.pushHistory([["node", node], ...this.arrowsOf(nodeId).flatMap(a => [...this.jointFamily(a.id)].map(id => ["arrow", this.arrowById(id)]))]);
      this.interaction = {
        mode: "resize-node",
        pointerId: e.pointerId,
        nodeId,
        dir,
        startX: e.clientX,
        startY: e.clientY,
        orig: { x: node.x, y: node.y, w: node.w, h: node.h },
        animAutoKey,
        animPoseBefore
      };
      return;
    }

    const arrowCurvePoint = e.target.closest("[data-arrow-curvepoint]");
    if (arrowCurvePoint) {
      const arrId = arrowCurvePoint.dataset.arrowId;
      const idx = parseInt(arrowCurvePoint.dataset.arrowCurvepoint, 10);
      const arr = this.arrowById(arrId);
      if (!arr || !Array.isArray(arr.curvePoints) || !arr.curvePoints[idx]) return;
      e.stopPropagation();
      this.pushHistory([...this.jointFamily(arr.id)].map(id => ["arrow", this.arrowById(id)]));
      this.interaction = {
        mode: "move-arrow-curvepoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        idx
      };
      return;
    }

    const arrowCurve = e.target.closest("[data-arrow-curve]");
    if (arrowCurve) {
      const arrId = arrowCurve.dataset.arrowCurve;
      const arr = this.arrowById(arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory([...this.jointFamily(arr.id)].map(id => ["arrow", this.arrowById(id)]));
      this.interaction = {
        mode: "move-arrow-curve",
        pointerId: e.pointerId,
        arrowId: arrId
      };
      return;
    }

    const arrowWaypoint = e.target.closest("[data-arrow-waypoint]");
    if (arrowWaypoint) {
      const arrId = arrowWaypoint.dataset.arrowId;
      const idx = parseInt(arrowWaypoint.dataset.arrowWaypoint, 10);
      const arr = this.arrowById(arrId);
      if (!arr || !Array.isArray(arr.waypoints) || !arr.waypoints[idx]) return;
      e.stopPropagation();
      this.pushHistory([...this.jointFamily(arr.id)].map(id => ["arrow", this.arrowById(id)]));
      this.interaction = {
        mode: "move-arrow-waypoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        idx
      };
      return;
    }

    const arrowElbow = e.target.closest("[data-arrow-elbow]");
    if (arrowElbow) {
      const arrId = arrowElbow.dataset.arrowElbow;
      const arr = this.arrowById(arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory([...this.jointFamily(arr.id)].map(id => ["arrow", this.arrowById(id)]));
      const axis = arr.elbowAxis || (Math.abs(arr.y2 - arr.y1) > Math.abs(arr.x2 - arr.x1) ? "v" : "h");
      arr.elbowAxis = axis;
      this.interaction = {
        mode: "move-arrow-elbow",
        pointerId: e.pointerId,
        arrowId: arrId,
        axis
      };
      return;
    }

    const cadHandle = e.target.closest("[data-cad-handle]");
    if (cadHandle) return this.startCadHandle(e, cadHandle);

    const arrowEndpoint = e.target.closest("[data-arrow-endpoint]");
    if (arrowEndpoint) {
      const arrId = arrowEndpoint.dataset.arrowId;
      const which = arrowEndpoint.dataset.arrowEndpoint;
      const arr = this.arrowById(arrId);
      if (!arr) return;
      e.stopPropagation();
      this.pushHistory([...this.jointFamily(arr.id)].map(id => ["arrow", this.arrowById(id)]));
      this.interaction = {
        mode: "move-arrow-endpoint",
        pointerId: e.pointerId,
        arrowId: arrId,
        which,
        startX: e.clientX,
        startY: e.clientY,
        orig: { x1: arr.x1, y1: arr.y1, x2: arr.x2, y2: arr.y2 }
      };
      return;
    }

    const arrowHit = hitArrowEl;
    if (arrowHit) {
      this.beginSelectionDrag(e, "arrow", arrowHit.dataset.arrowId);
      return;
    }

    const strokeHit = hitStrokeEl;
    if (strokeHit) {
      this.beginSelectionDrag(e, "stroke", strokeHit.dataset.strokeId);
      return;
    }

    const cadHit = hitCadEl;
    if (cadHit) {
      this.beginSelectionDrag(e, "cad", cadHit.dataset.cadId);
      return;
    }

    const nodeEl = hitNodeEl;
    if (nodeEl) {
      this.beginSelectionDrag(e, "node", nodeEl.dataset.nodeId);
      return;
    }

    this.startMarquee(e);
    this.startImageHold(e); // parado por 2 s: o menu da imagem copiada (board-image-hold.js)
  },

  // Região de seleção (azul da direita->esquerda, amarela da esquerda->direita), a partir de uma área vazia ou de um elemento
  // travado (locked: { kind, id }), que assim não atrapalha. Sem arrastar, o clique no travado o seleciona
  startMarquee(e, locked = null) {
    const additive = e.shiftKey && !this._shiftPrevTool;
    if (!locked && !additive && this.selectedItems.length) {
      this.clearSelection();
      this.syncSelectionDOMClasses();
    }
    const wp = this.screenToWorld(e.clientX, e.clientY);
    this.interaction = {
      mode: "marquee-select",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startWx: wp.x,
      startWy: wp.y,
      endWx: wp.x,
      endWy: wp.y,
      additive,
      baseSelection: additive ? [...this.selectedItems] : [],
      locked,
      moved: false
    };
  },

  // O que um clique em um elemento seleciona (com o grupo dele); com Shift, põe ou tira da seleção. false: saiu da seleção
  selectByClick(kind, id, additive) {
    const unit = this.expandGroupSelection([{ kind, id }]);
    if (additive) {
      const unitKeys = new Set(unit.map(u => `${u.kind}:${u.id}`));
      if (this.isItemSelected(kind, id)) {
        this.selectedItems = this.selectedItems.filter(it => !unitKeys.has(`${it.kind}:${it.id}`));
      } else {
        this.selectedItems = this.expandGroupSelection([...this.selectedItems, ...unit]);
      }
      this.syncSelectionDOMClasses();
      return this.isItemSelected(kind, id);
    }
    const alreadyExact = this.selectedItems.length === unit.length && unit.every(u => this.isItemSelected(u.kind, u.id));
    if (!alreadyExact && (!this.isItemSelected(kind, id) || this.selectedItems.length <= 1)) {
      this.selectedItems = unit;
      this.syncSelectionDOMClasses();
    }
    return true;
  },

  beginSelectionDrag(e, kind, id) {
    if (this.isLocked(this.findItem(kind, id))) return this.startMarquee(e, { kind, id });
    if (!this.selectByClick(kind, id, e.shiftKey && !this._shiftPrevTool)) return;

    const origNodes = [];
    const origArrows = [];
    const origStrokes = [];
    const origCadShapes = [];
    let anchor = null;
    // Uma região leva o que tem dentro; com Alt, vai só ela
    const fixed = sel => this.isLocked(this.findItem(sel.kind, sel.id)); // travado: seleciona, mas não sai do lugar
    const carried = e.altKey ? [] : this.frameContents(this.selectedItems.filter(sel => !fixed(sel)));

    for (const sel of [...this.selectedItems, ...carried]) {
      if (fixed(sel)) continue;
      if (sel.kind === "node") {
        const n = this.nodeById(sel.id);
        if (n) {
          origNodes.push({ id: n.id, x: n.x, y: n.y, item: n });
          if (!anchor) anchor = { x: n.x, y: n.y };
        }
      } else if (sel.kind === "arrow") {
        const a = this.arrowById(sel.id);
        if (a) {
          origArrows.push({
            id: a.id,
            x1: a.x1,
            y1: a.y1,
            x2: a.x2,
            y2: a.y2,
            waypoints: Array.isArray(a.waypoints) ? a.waypoints.map(w => ({ x: w.x, y: w.y })) : null,
            curvePoints: Array.isArray(a.curvePoints) ? a.curvePoints.map(p => ({ x: p.x, y: p.y })) : null
          });
          if (!anchor) anchor = { x: a.x1, y: a.y1 };
        }
      } else if (sel.kind === "stroke") {
        const s = this.findItem("stroke", sel.id);
        if (s && s.points?.length) {
          origStrokes.push({ id: s.id, points: s.points.map(p => [p[0], p[1]]) });
          if (!anchor) anchor = { x: s.points[0][0], y: s.points[0][1] };
        }
      } else if (sel.kind === "cad") {
        const c = this.findItem("cad", sel.id);
        if (c) {
          origCadShapes.push(JSON.parse(JSON.stringify(c)));
          const cb = this.getCadShapeBox?.(c);
          if (!anchor && cb) anchor = { x: cb.minX, y: cb.minY };
        }
      }
    }

    if (!anchor) return;

    // Desenhos presos aos escolhidos (cota, ponto em comum, letras do mesmo texto) vão junto
    const mineCad = new Set(origCadShapes.map(c => c.id));
    const linkedCad = !mineCad.size ? [] : [...this.linkedCadIds([...mineCad])].filter(id => !mineCad.has(id) && !fixed({ kind: "cad", id }));
    for (const id of linkedCad) origCadShapes.push(JSON.parse(JSON.stringify(this.findItem("cad", id))));

    let oMinX = Infinity, oMinY = Infinity, oMaxX = -Infinity, oMaxY = -Infinity;
    const selectedKeys = new Set([...this.selectedItems.map(s => `${s.kind}:${s.id}`), ...linkedCad.map(id => `cad:${id}`), ...carried.map(s => `${s.kind}:${s.id}`)]);
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      const b = item ? this.getElementBox(sel.kind, item) : null;
      if (!b) continue;
      oMinX = Math.min(oMinX, b.minX);
      oMinY = Math.min(oMinY, b.minY);
      oMaxX = Math.max(oMaxX, b.maxX);
      oMaxY = Math.max(oMaxY, b.maxY);
    }
    const origBox = Number.isFinite(oMinX) ? { minX: oMinX, minY: oMinY, maxX: oMaxX, maxY: oMaxY } : null;
    const otherBoxes = this.alignGuidesEnabled ? this.collectBoardAlignBoxes((k, item) => selectedKeys.has(`${k}:${item.id}`)) : [];

    this.guardAnimationBeforeEdit?.();
    const animAutoKey = !!this.isAnimAutoKeyActive?.();
    const animPoseBefore = animAutoKey && window.BoardAnimCore
      ? window.BoardAnimCore.poseAtTime(this.board, this.getActiveTimelineAnimation(), this._animTime || 0)
      : null;
    const near = [...origNodes, ...origArrows].flatMap(o => (o.item ? this.arrowsOf(o.id) : this.arrowsOnArrow(o.id)));
    this.pushHistory([
      ...origNodes.map(o => ["node", o.item]), ...origArrows.map(o => ["arrow", this.arrowById(o.id)]), ...origStrokes.map(o => ["stroke", this.findItem("stroke", o.id)]),
      ...origCadShapes.map(o => ["cad", this.findItem("cad", o.id)]), ...near.flatMap(a => [...this.jointFamily(a.id)].map(id => ["arrow", this.arrowById(id)]))
    ]);
    this.interaction = {
      mode: "move-selection",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      anchor,
      origBox,
      otherBoxes,
      origNodes,
      origArrows,
      origStrokes,
      origCadShapes,
      movedIds: new Set([...origNodes, ...origArrows].map(o => o.id)),
      // Muita coisa de uma vez: durante o arraste só o desenho anda, e as posições são acertadas ao soltar
      bulk: origNodes.length + origArrows.length + origStrokes.length + origCadShapes.length > this.BULK_DRAG && !animAutoKey,
      moved: false,
      animAutoKey,
      animPoseBefore
    };
  },

  BULK_DRAG: 400, // acima disto, o arraste move só o desenho até soltar

  // Leva o que está sendo arrastado para (sdx, sdy) do lugar de onde saiu, com as setas presas
  shiftSelection(it, sdx, sdy) {
    const touched = [], goesAlong = bind => it.movedIds.has(bind.nodeId || bind.arrowId);
    for (const on of it.origNodes) {
      const node = on.item;
      node.x = Math.round(on.x + sdx);
      node.y = Math.round(on.y + sdy);
      const one = !this.isFar() && this._live?.node.get(node.id);
      this.touchItem("node", node);
      if (one) {
        one.el.style.left = `${node.x}px`;
        one.el.style.top = `${node.y}px`;
      } else touched.push(["node", node]);
    }
    for (const oa of it.origArrows) {
      const arr = this.arrowById(oa.id);
      if (!arr) continue;
      arr.x1 = Math.round(oa.x1 + sdx);
      arr.y1 = Math.round(oa.y1 + sdy);
      arr.x2 = Math.round(oa.x2 + sdx);
      arr.y2 = Math.round(oa.y2 + sdy);
      if (oa.waypoints && Array.isArray(arr.waypoints)) {
        arr.waypoints = oa.waypoints.map(w => ({ x: Math.round(w.x + sdx), y: Math.round(w.y + sdy) }));
      }
      if (oa.curvePoints && Array.isArray(arr.curvePoints)) {
        arr.curvePoints = oa.curvePoints.map(p => ({ x: Math.round(p.x + sdx), y: Math.round(p.y + sdy) }));
      }
      if (it.moved) {
        if (arr.startBind && !goesAlong(arr.startBind)) delete arr.startBind;
        if (arr.endBind && !goesAlong(arr.endBind)) delete arr.endBind;
      }
      this.touchItem("arrow", arr);
      touched.push(["arrow", arr]);
    }
    for (const os of it.origStrokes) {
      const stk = this.findItem("stroke", os.id);
      if (!stk) continue;
      stk.points = os.points.map(([px, py]) => [Number((px + sdx).toFixed(1)), Number((py + sdy).toFixed(1))]);
      touched.push(["stroke", stk]);
    }
    for (const oc of it.origCadShapes) {
      const movedCad = JSON.parse(JSON.stringify(oc));
      this.translateCadShape?.(movedCad, sdx, sdy);
      const cad = this.rewriteItem("cad", oc.id, movedCad);
      if (cad) touched.push(["cad", cad]);
    }
    touched.push(...this.followBlocks(it.origNodes.map(on => on.id), it.origArrows.map(oa => oa.id)));
    this.paintItems(touched);
    this.syncCppPortConnectionDots();
  },

  // As setas presas nestes blocos, e as que têm a ponta no corpo de uma dessas setas, vão para o lugar.
  // Devolve as que podem ter mudado: [["arrow", seta], ...]
  followBlocks(nodeIds, arrowIds = []) {
    const ids = new Set(arrowIds);
    for (const id of nodeIds) for (const a of this.arrowsOf(id)) ids.add(a.id);
    this.syncBoundArrows(nodeIds);
    for (const id of [...ids]) for (const kin of this.jointFamily(id)) ids.add(kin);
    return [...ids].map(id => this.arrowById(id)).filter(Boolean).map(a => ["arrow", a]);
  },

  // Arraste de muita coisa: o que está à vista desliza na tela, sem mexer nos dados
  slideSelection(it, sdx, sdy) {
    const live = this._live, shift = sdx || sdy ? `${sdx}px ${sdy}px` : "";
    if (!live) return;
    if (!it.sliding) {
      it.sliding = [];
      if (this.isFar() && it.origBox) {
        // De longe não há elementos na página para deslizar: anda uma moldura do tamanho da seleção
        const box = document.createElement("div"), { minX, minY, maxX, maxY } = it.origBox;
        box.className = "board-slide-box";
        box.style.cssText = `left:${minX}px; top:${minY}px; width:${maxX - minX}px; height:${maxY - minY}px; border-width:${2 / this.board.viewport.zoom}px;`;
        document.getElementById("board-world")?.appendChild(box);
        it.sliding.push(it.slideBox = box);
      }
      for (const [kind, list] of [["node", it.origNodes], ["arrow", it.origArrows], ["stroke", it.origStrokes], ["cad", it.origCadShapes]]) for (const o of list) {
        const el = live[kind].get(o.id)?.el;
        if (el) it.sliding.push(el);
      }
    }
    for (const el of it.sliding) el.style.translate = shift;
    if (live.overlayEl) live.overlayEl.style.translate = shift;
  },

  // Fim do arraste de muita coisa: agora sim, as posições
  settleSlide(it) {
    if (!it.bulk) return;
    it.slideBox?.remove();
    for (const el of it.sliding || []) el.style.translate = "";
    if (this._live?.overlayEl) this._live.overlayEl.style.translate = "";
    if (it.moved) {
      this.shiftSelection(it, it.sdx || 0, it.sdy || 0);
      this.renderNodesAndSvg();
    }
  },

  onViewportPointerMove(e) {
    if (this._toolHold && this._toolHold.pointerId === e.pointerId &&
      Math.hypot(e.clientX - this._toolHold.x, e.clientY - this._toolHold.y) > 10) {
      this.cancelToolHold();
    }
    if (this.activePointers.has(e.pointerId)) {
      // Rejeição de palma: se a caneta está desenhando/apagando, ignora toque acidental na tela
      if ((this.interaction?.mode === "draw" || this.interaction?.mode === "erase") &&
        this.interaction.pointerType === "pen" && e.pointerType === "touch") {
        return;
      }

      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        try { document.getElementById("board-viewport")?.setPointerCapture(e.pointerId); } catch (_) { }
      }
      if (e.pointerType !== "mouse") {
        if (this._finger1Anchor && e.pointerId === this._finger1Anchor.pointerId && !this._finger1Anchor.moved) {
          if (Math.hypot(e.clientX - this._finger1Anchor.x, e.clientY - this._finger1Anchor.y) > 22) {
            this._finger1Anchor.moved = true;
          }
        }
        if (this._secondFingerTap && e.pointerId === this._secondFingerTap.pointerId && !this._secondFingerTap.moved) {
          if (Math.hypot(e.clientX - this._secondFingerTap.x, e.clientY - this._secondFingerTap.y) > 16) {
            this._secondFingerTap.moved = true;
          }
        }
      }
    }

    if (this.pinchState && this.activePointers.size >= 2) {
      this._pendingTapCandidate = null;
      const pts = Array.from(this.activePointers.values()), pinch = this.pinchState;
      const action = this.readTwoFingers(pinch, pts);
      if (action) this.runTwoFingers(action);
      if (pinch.mode !== "zoom") return;
      const newDist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const vp = this.board.viewport;
      const last = pinch.last || { dist: newDist, midX, midY }; // o zoom começa daqui, sem o salto do que já andou
      vp.panX += midX - last.midX;
      vp.panY += midY - last.midY;
      const scaleRatio = newDist / last.dist;
      pinch.last = { dist: newDist, midX, midY };
      if (this.zoomLocked) {
        this.queueCamera();
      } else {
        this.zoomAtPoint(vp.zoom * scaleRatio, midX, midY);
      }
      return;
    }

    if (this._pendingTapCandidate && this._pendingTapCandidate.pointerId === e.pointerId) {
      if (Math.hypot(e.clientX - this._pendingTapCandidate.x, e.clientY - this._pendingTapCandidate.y) > 14) {
        this._pendingTapCandidate = null;
        this.lastTouchTap = null;
      }
    }
    const it = this.interaction;
    if (!it || e.pointerId !== it.pointerId) return;
    const zoom = this.board.viewport.zoom;

    if (it.mode === "scroll-node") {
      const dx = e.clientX - it.startX;
      const dy = e.clientY - it.startY;
      if (Math.hypot(dx, dy) > 4) it.moved = true;
      if (it.canScrollY) it.contentEl.scrollTop = it.origScrollTop - dy / zoom;
      if (it.canScrollX) it.contentEl.scrollLeft = it.origScrollLeft - dx / zoom;
      this._nodeScrollMap.set(it.nodeId, {
        top: it.contentEl.scrollTop,
        left: it.contentEl.scrollLeft
      });
      return;
    }

    if (it.mode === "pan") {
      const dx = e.clientX - it.startX;
      const dy = e.clientY - it.startY;
      if (Math.hypot(dx, dy) > 5) it.moved = true;
      this.board.viewport.panX = it.origPanX + dx;
      this.board.viewport.panY = it.origPanY + dy;
      this.queueCamera();
      return;
    }

    if (it.mode === "erase") {
      it.moved = true;
      // Passada rápida: os pontos que o navegador juntou num evento só também contam
      const steps = e.getCoalescedEvents?.() || [];
      for (const ev of steps.length ? steps : [e]) this.eraseAtClient(ev.clientX, ev.clientY, it);
      return;
    }

    if (it.mode === "draw") {
      const { vpRect, panX, panY } = it;
      const z = it.zoom || zoom;
      const minStep = 2 / z;
      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
      const samples = (evs && evs.length) ? evs : [e];
      const world = (x, y) => [(x - vpRect.left - panX) / z, (y - vpRect.top - panY) / z];
      let added = false;
      for (const ev of samples) {
        const at = it.raw = world(ev.clientX, ev.clientY);
        const last = it.points[it.points.length - 1];
        if (Math.hypot(at[0] - last[0], at[1] - last[1]) >= minStep) {
          it.points.push(at);
          it.moved = true;
          added = true;
        }
      }
      // A ponta vai um pouco além da caneta. Isso só aparece enquanto se desenha, e nunca entra no traço
      it.guess = LiveInk.ahead(it.track, e).map((p) => world(p.x, p.y));
      it.movedAt = performance.now();
      this.queueLiveDraw(it);
      if (!added) return;
      this.moveWritingSound(it, e);
      if (it.points.length >= 4 && this._toolHold?.pointerId === e.pointerId) {
        this.cancelToolHold();
      }
      return;
    }

    if (it.mode === "create-arrow") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const end = this.alignArrowEnd(it, this.resolveArrowEndpointSnap(wp, e.shiftKey), { x: it.x1, y: it.y1 }, e.shiftKey);
      it.x2 = end.x;
      it.y2 = end.y;
      it.endBind = end.bind;
      if (it.arrowStyle === "elbow") {
        if (!it.startBind || it.startBind.arrowId) {
          it.elbowAxis = Math.abs(it.y2 - it.y1) > Math.abs(it.x2 - it.x1) ? "v" : "h";
        }
        const pts = this.getElbowPoints({ x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, elbowAxis: it.elbowAxis, elbowPos: 0.5 });
        it.liveLine.setAttribute("points", this.getElbowRenderPointsStr(pts, 2.5));
      } else if (it.arrowStyle === "curved") {
        const g = this.getCurveGeometry({ x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2 });
        const rc = this.getArrowRenderEnd(g.cx, g.cy, it.x2, it.y2, 2.5);
        it.liveLine.setAttribute("d", `M ${it.x1} ${it.y1} Q ${g.cx} ${g.cy} ${rc.x2} ${rc.y2}`);
      } else if (it.noHead) {
        it.liveLine.setAttribute("x2", String(end.x));
        it.liveLine.setAttribute("y2", String(end.y));
      } else {
        const rc = this.getArrowRenderEnd(it.x1, it.y1, end.x, end.y, 2.5);
        it.liveLine.setAttribute("x2", String(rc.x2));
        it.liveLine.setAttribute("y2", String(rc.y2));
      }
      this.updateAnchorPreview(!e.shiftKey, end.bind);
      return;
    }

    if (it.mode === "marquee-select") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - it.startX, e.clientY - it.startY) > 4) it.moved = true;
      it.endWx = wp.x;
      it.endWy = wp.y;
      if (it.locked && !it.moved) return; // ainda pode ser um clique
      this.updateMarqueeVisual(it);
      let hits = this.evaluateMarqueeSelection(it.startWx, it.startWy, it.endWx, it.endWy);
      if (it.locked) {
        // Como dentro de uma região: a caixa desenhada toda dentro do travado de onde saiu não o leva junto
        const item = this.findItem(it.locked.kind, it.locked.id), box = item && this.getElementBox(it.locked.kind, item);
        if (box && this.boxContains(box, { minX: Math.min(it.startWx, it.endWx), minY: Math.min(it.startWy, it.endWy), maxX: Math.max(it.startWx, it.endWx), maxY: Math.max(it.startWy, it.endWy) })) {
          hits = hits.filter(h => h.kind !== it.locked.kind || h.id !== it.locked.id);
        }
      }
      let nextSelection = hits;
      const distToStart = (sel) => {
        const item = this.findItem(sel.kind, sel.id);
        const b = item && this.getElementBox(sel.kind, item);
        if (!b) return Infinity;
        const dx = it.startWx < b.minX ? b.minX - it.startWx : (it.startWx > b.maxX ? it.startWx - b.maxX : 0);
        const dy = it.startWy < b.minY ? b.minY - it.startWy : (it.startWy > b.maxY ? it.startWy - b.maxY : 0);
        return Math.hypot(dx, dy);
      };
      if (it.additive) {
        const base = new Set(it.baseSelection.map(m => `${m.kind}:${m.id}`));
        nextSelection = [...it.baseSelection, ...hits.filter(h => !base.has(`${h.kind}:${h.id}`))];
      }
      // Mantém na frente quem entrou primeiro na seleção; entre novos itens do mesmo quadro, o mais próximo do ponto inicial vem primeiro
      const nextKeys = new Set(nextSelection.map(s => `${s.kind}:${s.id}`));
      const kept = this.selectedItems.filter(s => nextKeys.has(`${s.kind}:${s.id}`));
      const keptKeys = new Set(kept.map(s => `${s.kind}:${s.id}`));
      const added = nextSelection
        .filter(s => !keptKeys.has(`${s.kind}:${s.id}`))
        .sort((a, b) => distToStart(a) - distToStart(b));
      nextSelection = [...kept, ...added];
      const changed = nextSelection.length !== this.selectedItems.length || nextSelection.some(s => !this.isItemSelected(s.kind, s.id));
      if (changed) {
        this.selectedItems = nextSelection;
        this.syncSelectionDOMClasses();
      }
      return;
    }

    if (it.mode === "move-selection") {
      const dx = (e.clientX - it.startX) / zoom;
      const dy = (e.clientY - it.startY) / zoom;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) it.moved = true;
      const { sdx, sdy } = this.computeMoveAlignment(it, dx, dy, zoom, e.shiftKey);

      it.sdx = sdx;
      it.sdy = sdy;
      if (it.bulk) this.slideSelection(it, sdx, sdy);
      else this.shiftSelection(it, sdx, sdy);
      this.positionContextBar(it.origBox && { minX: it.origBox.minX + sdx, minY: it.origBox.minY + sdy, maxX: it.origBox.maxX + sdx, maxY: it.origBox.maxY + sdy });
      return;
    }

    if (it.mode === "rotate-selection") {
      this.moveRotateSelection(it, e);
      return;
    }

    if (it.mode === "resize-node") {
      const node = this.nodeById(it.nodeId);
      if (!node) return;
      // Num bloco girado, o arraste é lido no sentido dos lados dele
      const [dx, dy] = this.rotatePoint((e.clientX - it.startX) / zoom, (e.clientY - it.startY) / zoom, 0, 0, -(node.angle || 0));
      const minW = node.type === "image" ? 16 : this.isSolidNode(node) ? 24 : (node.type === "cpp-cast" ? 130 : (node.type === "cpp-string" ? 195 : (node.type === "cpp-ternary" ? 200 : (node.type === "cpp-math" ? 185 : ((node.type === "cpp-vector" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter") ? 215 : (node.type === "cpp-group" ? 140 : ((node.type === "cpp-plot" || node.type === "cpp-csv") ? 220 : (this.snapEnabled ? 48 : 64))))))));
      const minH = node.type === "image" ? 16 : this.isSolidNode(node) ? 24 : (node.type === "cpp-cast" ? 150 : (node.type === "cpp-string" ? 118 : (node.type === "cpp-ternary" ? 150 : (node.type === "cpp-math" ? 128 : ((node.type === "cpp-vector" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter") ? 135 : (node.type === "cpp-group" ? 96 : ((node.type === "cpp-plot" || node.type === "cpp-csv") ? 140 : (this.snapEnabled ? 48 : 44))))))));
      let { x, y, w, h } = it.orig;
      if (it.dir.includes("e")) {
        const right = this.snap(it.orig.x + it.orig.w + dx);
        w = Math.max(minW, right - x);
      }
      if (it.dir.includes("s")) {
        const bottom = this.snap(it.orig.y + it.orig.h + dy);
        h = Math.max(minH, bottom - y);
      }
      if (it.dir.includes("w")) {
        const right = it.orig.x + it.orig.w;
        const left = Math.min(right - minW, this.snap(it.orig.x + dx));
        x = left;
        w = right - left;
      }
      if (it.dir.includes("n")) {
        const bottom = it.orig.y + it.orig.h;
        const top = Math.min(bottom - minH, this.snap(it.orig.y + dy));
        y = top;
        h = bottom - top;
      }
      const keepRatio = node.type === "image" && !!node.aspectRatio && it.dir.length === 2 && !e.shiftKey;
      ({ x, y, w, h } = this.snapResize(it, node, { x, y, w, h }, { minW, minH, zoom, free: e.shiftKey, keepRatio }));
      if (keepRatio) {
        const targetH = Math.max(minH, Math.round(w / node.aspectRatio));
        if (it.dir.includes("n")) y = (it.orig.y + it.orig.h) - targetH;
        h = targetH;
      }
      if (this.isSolidNode(node)) {
        Object.assign(node, this.resizeSolid(it, node, { x, y, w, h })); // as medidas da forma mandam no tamanho
      } else {
        node.x = Math.round(x);
        node.y = Math.round(y);
        node.w = Math.round(w);
        node.h = Math.round(h);
      }
      if (node.angle) {
        // O giro é em torno do centro, que mudou: recoloca o bloco para o lado oposto ficar parado
        const o = it.orig;
        const [mx, my] = this.rotatePoint(node.x + node.w / 2, node.y + node.h / 2, o.x + o.w / 2, o.y + o.h / 2, node.angle);
        node.x = Number((mx - node.w / 2).toFixed(2));
        node.y = Number((my - node.h / 2).toFixed(2));
      }
      const el = this.liveEl("node", node.id);
      if (el) {
        el.style.left = `${node.x}px`;
        el.style.top = `${node.y}px`;
        el.style.width = `${node.w}px`;
        el.style.height = `${node.h}px`;
        if (node.type === "cpp-group") {
          this.updateCppGroupMiniatureLayout?.(node, el);
        }
        if (it.solidDims) this.redrawSolid(node);
        this.staleLive("node", node.id); // ao soltar, o bloco é refeito com o tamanho novo
      }
      this.touchItem("node", node);
      this.drawResizeGuides(it, node, zoom);
      this.paintItems(this.followBlocks([node.id])); // mesmo sem setas: o contorno do grupo acompanha
      this.positionContextBar();
      return;
    }

    if (it.mode === "cad-handle") return this.moveCadHandle(e);

    if (it.mode === "move-arrow-endpoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.arrowById(it.arrowId);
      if (!arr) return;
      const res = this.alignArrowEnd(it, this.resolveArrowEndpointSnap(wp, e.shiftKey, arr.id), this.arrowEndRef(arr, it.which), e.shiftKey);
      if (it.which === "start") {
        arr.x1 = res.x;
        arr.y1 = res.y;
        if (res.bind) arr.startBind = res.bind;
        else delete arr.startBind;
      } else {
        arr.x2 = res.x;
        arr.y2 = res.y;
        if (res.bind) arr.endBind = res.bind;
        else delete arr.endBind;
      }
      this.updateAnchorPreview(!e.shiftKey, res.bind);
      this.repaintArrow(arr);
      return;
    }

    if (it.mode === "move-arrow-elbow") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.arrowById(it.arrowId);
      if (!arr) return;
      if (it.axis === "v") {
        const span = arr.y2 - arr.y1;
        const my = this.snap(wp.y);
        arr.elbowPos = Math.abs(span) >= 1 ? (my - arr.y1) / span : 0.5;
      } else {
        const span = arr.x2 - arr.x1;
        const mx = this.snap(wp.x);
        arr.elbowPos = Math.abs(span) >= 1 ? (mx - arr.x1) / span : 0.5;
      }
      this.repaintArrow(arr);
      return;
    }

    if (it.mode === "move-arrow-waypoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.arrowById(it.arrowId);
      if (!arr || !Array.isArray(arr.waypoints) || !arr.waypoints[it.idx]) return;
      arr.waypoints[it.idx] = { x: this.snap(wp.x), y: this.snap(wp.y) };
      this.repaintArrow(arr);
      return;
    }

    if (it.mode === "move-arrow-curve") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.arrowById(it.arrowId);
      if (!arr) return;
      const hx = this.snap(wp.x);
      const hy = this.snap(wp.y);
      const mx = (arr.x1 + arr.x2) / 2;
      const my = (arr.y1 + arr.y2) / 2;
      arr.curveDx = Math.round(2 * (hx - mx));
      arr.curveDy = Math.round(2 * (hy - my));
      this.repaintArrow(arr);
      return;
    }

    if (it.mode === "move-arrow-curvepoint") {
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const arr = this.arrowById(it.arrowId);
      if (!arr || !Array.isArray(arr.curvePoints) || !arr.curvePoints[it.idx]) return;
      arr.curvePoints[it.idx] = { x: this.snap(wp.x), y: this.snap(wp.y) };
      this.repaintArrow(arr);
      return;
    }
  },

  // Uma seta mudou de forma: ela e as que têm a ponta no corpo dela
  repaintArrow(arr) {
    this.touchItem("arrow", arr);
    this.syncArrowJoints();
    this.paintItems([...this.jointFamily(arr.id)].map(id => this.arrowById(id)).filter(Boolean).map(a => ["arrow", a]));
    this.syncCppPortConnectionDots();
    this.positionContextBar();
  },

  // O traço que acabou de ser feito entra na Lousa. Só ele é desenhado
  commitStroke(it) {
    const stroke = {
      id: this.genId("stk"),
      colorId: it.colorId,
      ...(it.colorId && it.colorId !== "ink" && { colorTheme: it.colorTheme || this.currentColorTheme() }),
      width: it.width,
      ...(it.pen && { pen: it.pen }),
      ...(it.seed && { seed: it.seed }),
      points: this.simplifyStrokePoints(it.points, 0.8 / (it.zoom || this.board.viewport?.zoom || 1)).map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])
    };
    this.pushHistory([]);
    this.board.strokes.push(stroke);
    this.paintItems([["stroke", stroke]], { overlay: false });
    this.showEmptyHint();
    window.BoardLayers?.refresh();
    this.scheduleSave(true);
  },

  // Os dois toques: perto da seta escolhida, as opções dela; na imagem escolhida, as dela; no resto, o menu principal
  // Botão direito num elemento que não estava selecionado: seleciona antes (com o grupo), para as ações valerem para ele
  selectRightClicked(it) {
    const hit = [["node", it.rightClickNodeId], ["arrow", it.rightClickArrowId], ["stroke", it.rightClickStrokeId], ["cad", it.rightClickCadId]].find(([, id]) => id);
    if (!hit || this.isItemSelected(hit[0], hit[1]) || !this.findItem(hit[0], hit[1])) return;
    this.selectedItems = this.expandGroupSelection([{ kind: hit[0], id: hit[1] }]);
    this.syncSelectionDOMClasses();
  },

  openRadialByTaps(x, y) {
    this.contextArrowIds = null;
    const single = this.getSingleSelected();
    const wp = this.screenToWorld(x, y);
    const zoom = this.board.viewport?.zoom || 1;
    const selArrow = single?.kind === "arrow" ? this.arrowById(single.id) : null;
    if (selArrow && this.isPointNearArrow(wp, selArrow, 24 / zoom)) {
      this.contextArrowId = selArrow.id;
      this.contextWorldPos = wp;
      this.openRadialMenuAt(x, y, "arrow-edit");
      return;
    }
    const multiArrows = !single
      ? this.selectedItems
          .filter(s => s.kind === "arrow")
          .map(s => this.arrowById(s.id))
          .filter(a => a && !this.isLocked(a))
      : [];
    const hitMultiArrow = multiArrows.length > 1
      ? multiArrows.find(a => this.isPointNearArrow(wp, a, 24 / zoom))
      : null;
    if (hitMultiArrow) {
      this.contextArrowId = hitMultiArrow.id;
      this.contextArrowIds = multiArrows.map(a => a.id);
      this.contextWorldPos = wp;
      this.openRadialMenuAt(x, y, "arrow-edit");
      return;
    }
    const image = single?.kind === "node" ? this.nodeById(single.id) : null;
    if (image?.type === "image" && !this.isLocked(image) && this.isPointInNodeBox(wp, image)) {
      this.contextNodeId = image.id;
      this.openRadialMenuAt(x, y, "node-image");
    } else {
      this.openRadialMenuAt(x, y, "main");
    }
  },

  // Dois toques rápidos com um dedo só. O navegador ainda manda o clique do segundo toque, que cairia no centro do menu e o fecharia
  openRadialByFinger(e) {
    this.openRadialByTaps(e.clientX, e.clientY);
    this._radialHoldUntil = Date.now() + 350;
  },

  // Um dedo parado e dois toques com a caneta, ou o contrário (js/componentes/toque-com-caneta.js). Com o desenho livre, o primeiro
  // toque da caneta já fez um ponto, e com a borracha pode ter apagado algo: ao abrir o menu, isso volta atrás
  bindPenTaps() {
    const steps = () => {
      this.settleJournal();
      return this.history.filter((s) => s.changes.length || s.extra).length;
    };
    let before = null;
    bindPenFingerDoubleTap({
      area: () => document.getElementById("board-viewport"),
      ready: (target) => APP.activeTab === "lousa" && !!this.board && !this.radialOpened && !this.editingNodeId && !this._bulk && !target.closest?.("button, input, textarea, #board-context-bar, #board-color-arc"),
      start: () => {
        this.cancelToolHold();
        before = steps();
      },
      open: (x, y) => {
        if (this.interaction?.mode === "draw") this.cleanupLiveDraw(this.interaction);
        this.interaction = this.pinchState = this._pendingTapCandidate = this.lastTouchTap = this._secondFingerTap = this._lastSecondFingerTap = null;
        this.activePointers.clear();
        this.cancelToolHold();
        for (let extra = steps() - before; extra > 0; extra--) {
          this.undo();
          this.redoStack.pop();
        }
        this.openRadialByTaps(x, y);
      }
    });
  },

  onViewportPointerUp(e) {
    if (e.pointerType === "pen") this._penSeenAt = Date.now();
    if (this._toolHold && this._toolHold.pointerId === e.pointerId) this.cancelToolHold();
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.pinchState = null;

    if (e.pointerType !== "mouse" && this._secondFingerTap && this._secondFingerTap.pointerId === e.pointerId) {
      const secTap = this._secondFingerTap;
      const anchor1 = this._finger1Anchor;
      this._secondFingerTap = null;
      const now = performance.now();
      const isSecondTap = !secTap.moved && (now - secTap.time) < 320 && anchor1 && !anchor1.moved;
      if (isSecondTap && this.activePointers.size === 1) {
        const prev = this._lastSecondFingerTap;
        if (prev && (now - prev.time) < 420 && prev.anchorId === anchor1.pointerId) {
          this._lastSecondFingerTap = null;
          this.openRadialByTaps(secTap.x, secTap.y);
        } else {
          this._lastSecondFingerTap = { time: now, anchorId: anchor1.pointerId };
        }
        return;
      }
      this._lastSecondFingerTap = null;
    }

    if (this.activePointers.size === 0) {
      this._finger1Anchor = null;
      this._secondFingerTap = null;
      this._lastSecondFingerTap = null;
    }

    let doubleTapTriggered = false;
    const tapCand = this._pendingTapCandidate;
    if (tapCand && tapCand.pointerId === e.pointerId) {
      this._pendingTapCandidate = null;
      const now = Date.now();
      const movedDist = Math.hypot(e.clientX - tapCand.x, e.clientY - tapCand.y);
      const writes = (this.activeTool === "draw" || this.activeTool === "erase") && !this.fingerMoves(e); // dois toques são dois pontos
      if (e.pointerType !== "mouse" && !writes &&
        movedDist <= 14 && (!this.interaction || !this.interaction.moved)) {
        if (this.lastTouchTap?.type === e.pointerType && (now - this.lastTouchTap.time) <= 320 && Math.hypot(e.clientX - this.lastTouchTap.x, e.clientY - this.lastTouchTap.y) <= 32) {
          doubleTapTriggered = true;
          this.lastTouchTap = null;
          this._suppressNextNodeDblClickUntil = now + 450;
        } else {
          this.lastTouchTap = { time: now, x: e.clientX, y: e.clientY, type: e.pointerType };
        }
      } else {
        this.lastTouchTap = null;
      }
    }

    const it = this.interaction;
    if (doubleTapTriggered) {
      if (it) {
        if (it.mode === "draw") this.cleanupLiveDraw(it);
        if (it.mode === "create-arrow") {
          it.liveLine?.remove();
          this.updateAnchorPreview(false, null);
          this.setAlignGuidesHtml("");
        }
        if (it.mode === "marquee-select") this.hideMarqueeEl();
        if (it.mode === "move-selection") {
          if (this.history.length) this.history.pop();
          this.setAlignGuidesHtml("");
        }
        this.interaction = null;
        this.updateViewportCursor();
      }
      if (this.fingerMoves(e)) { // escrevendo com a caneta, o dedo não edita nada: abre o menu em qualquer lugar
        this.openRadialByFinger(e);
        return;
      }
      if (this.followLinkAt?.(e.clientX, e.clientY)) return this.closeRadialMenu();
      const wp = this.screenToWorld(e.clientX, e.clientY);
      const hitNode = this.findTopNodeAt(wp);
      const hitTailArrow = this.itemsNear("arrow", wp.x, wp.y, 4).find(a => {
        const g = this.getArrowTailLabelGeometry(a);
        return g && wp.x >= g.minX - 4 && wp.x <= g.maxX + 4 && wp.y >= g.minY - 4 && wp.y <= g.maxY + 4;
      });
      if (hitTailArrow) {
        this.closeRadialMenu();
        this.beginArrowTailEdit(hitTailArrow.id);
      } else if (hitNode && hitNode.type !== "image") {
        this.closeRadialMenu();
        this.beginNodeEdit(hitNode.id, true);
      } else if (e.pointerType === "touch" && !this.isCadTool?.(this.activeTool)) {
        // Num desenho técnico, com Selecionar, os dois toques abrem as ferramentas dele (onViewportDoubleClick)
        const tol = 9 / (this.board.viewport.zoom || 1);
        const cad = this.activeTool === "select" && this.visibleFromTop("cad", wp, tol).find(c => this.isPointNearCadShape(wp, c, tol));
        if (!cad) this.openRadialByFinger(e);
      }
      return;
    }

    const mouseCand = this._pendingMouseClick;
    if (e.pointerType === "mouse" && mouseCand && mouseCand.pointerId === e.pointerId) {
      this._pendingMouseClick = null;
      const now = Date.now();
      const movedDist = Math.hypot(e.clientX - mouseCand.x, e.clientY - mouseCand.y);
      if (e.button === 0 && movedDist <= 6 && (!it || !it.moved) && (this.activeTool === "select" || this.activeTool === "pan")) {
        if (this.lastMouseClick && (now - this.lastMouseClick.time) <= 380 && Math.hypot(e.clientX - this.lastMouseClick.x, e.clientY - this.lastMouseClick.y) <= 10) {
          this.lastMouseClick = null;
          if (this.linkAt?.(e.clientX, e.clientY)) {
            if (it?.mode === "move-selection") {
              if (this.history.length) this.history.pop();
              this.setAlignGuidesHtml("");
            }
            this.interaction = null;
            this.updateViewportCursor();
            this.closeRadialMenu();
            this.followLinkAt(e.clientX, e.clientY);
            return;
          }
          const wp = this.screenToWorld(e.clientX, e.clientY);
          const hitTailArrow = this.itemsNear("arrow", wp.x, wp.y, 4).find(a => {
            const g = this.getArrowTailLabelGeometry(a);
            return g && wp.x >= g.minX - 4 && wp.x <= g.maxX + 4 && wp.y >= g.minY - 4 && wp.y <= g.maxY + 4;
          });
          if (hitTailArrow) {
            if (it?.mode === "move-selection") {
              if (this.history.length) this.history.pop();
              this.setAlignGuidesHtml("");
            }
            this.interaction = null;
            this.updateViewportCursor();
            this.closeRadialMenu();
            this.beginArrowTailEdit(hitTailArrow.id);
            return;
          }
          const hitNode = this.findTopNodeAt(wp);
          if (hitNode && hitNode.type !== "image") {
            if (it?.mode === "move-selection") {
              if (this.history.length) this.history.pop();
              this.setAlignGuidesHtml("");
            }
            this.interaction = null;
            this.updateViewportCursor();
            this._suppressNextNodeDblClickUntil = now + 450;
            this.closeRadialMenu();
            this.beginNodeEdit(hitNode.id, true);
            return;
          }
        } else {
          this.lastMouseClick = { time: now, x: e.clientX, y: e.clientY };
        }
      } else {
        this.lastMouseClick = null;
      }
    }

    if (!it || e.pointerId !== it.pointerId) return;
    this.interaction = null;
    if (it.mode === "pan" && this.tempPanFromDoubleClick && (it.moved || !it.tempPanArmedOnDown)) {
      this.tempPanFromDoubleClick = false;
    }
    this.updateViewportCursor();

    if (it.mode === "pan") {
      if (it.isRightClick && !it.moved) {
        this.contextTextNodeIds = null;
        this.contextArrowIds = null;
        const single = this.getSingleSelected();
        const wp = this.screenToWorld(e.clientX, e.clientY);
        const zoom = this.board.viewport?.zoom || 1;
        const selArrow = single?.kind === "arrow" ? this.arrowById(single.id) : null;
        const selNode = single?.kind === "node" ? this.nodeById(single.id) : null;
        const rightNode = it.rightClickNodeId ? this.nodeById(it.rightClickNodeId) : null;
        this.selectRightClicked(it);
        const multiTextNodes = !single
          ? this.selectedItems
              .filter(s => s.kind === "node")
              .map(s => this.nodeById(s.id))
              .filter(n => this.isTextEditableNode(n))
          : [];
        const hitMultiText = multiTextNodes.length > 1
          ? multiTextNodes.find(n => it.rightClickNodeId === n.id || this.isPointInNodeBox(wp, n))
          : null;
        const multiArrows = !single
          ? this.selectedItems
              .filter(s => s.kind === "arrow")
              .map(s => this.arrowById(s.id))
              .filter(a => a && !this.isLocked(a))
          : [];
        const hitMultiArrow = multiArrows.length > 1
          ? multiArrows.find(a => it.rightClickArrowId === a.id || this.isPointNearArrow(wp, a, 24 / zoom))
          : null;
        // Num elemento travado, o botão direito não oferece as opções dele
        if (this.isLocked(rightNode || this.findItem("arrow", it.rightClickArrowId)) || (selNode && this.isLocked(selNode) && this.isPointInNodeBox(wp, selNode))) {
          this.openRadialMenuAt(e.clientX, e.clientY, "main");
          return;
        }
        const shapeTarget = (selNode && this.isGeometricShapeNode(selNode) && (it.rightClickNodeId === selNode.id || this.isPointInNodeBox(wp, selNode)))
          ? selNode
          : ((rightNode && this.isGeometricShapeNode(rightNode)) ? rightNode : null);
        const shapeHasText = !!(shapeTarget && shapeTarget.text && shapeTarget.text.trim());
        const opTarget = (rightNode && rightNode.type === "cpp-op")
          ? rightNode
          : ((selNode && selNode.type === "cpp-op" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const classTarget = (rightNode && rightNode.type === "cpp-class")
          ? rightNode
          : ((selNode && selNode.type === "cpp-class" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const inputTarget = (rightNode && rightNode.type === "cpp-input")
          ? rightNode
          : ((selNode && selNode.type === "cpp-input" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const ifTarget = (rightNode && rightNode.type === "cpp-if")
          ? rightNode
          : ((selNode && selNode.type === "cpp-if" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const switchTarget = (rightNode && rightNode.type === "cpp-switch")
          ? rightNode
          : ((selNode && selNode.type === "cpp-switch" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const loopTarget = (rightNode && (rightNode.type === "cpp-for" || rightNode.type === "cpp-while" || rightNode.type === "cpp-do-while"))
          ? rightNode
          : ((selNode && (selNode.type === "cpp-for" || selNode.type === "cpp-while" || selNode.type === "cpp-do-while") && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const globalTarget = (rightNode && rightNode.type === "cpp-global")
          ? rightNode
          : ((selNode && selNode.type === "cpp-global" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const matrixTarget = (rightNode && rightNode.type === "cpp-matrix")
          ? rightNode
          : ((selNode && selNode.type === "cpp-matrix" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const structTarget = (rightNode && rightNode.type === "cpp-struct")
          ? rightNode
          : ((selNode && selNode.type === "cpp-struct" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const stdinTarget = (rightNode && rightNode.type === "cpp-stdin")
          ? rightNode
          : ((selNode && selNode.type === "cpp-stdin" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const vectorTarget = (rightNode && rightNode.type === "cpp-vector")
          ? rightNode
          : ((selNode && selNode.type === "cpp-vector" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const mapTarget = (rightNode && rightNode.type === "cpp-map")
          ? rightNode
          : ((selNode && selNode.type === "cpp-map" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const setTarget = (rightNode && rightNode.type === "cpp-set")
          ? rightNode
          : ((selNode && selNode.type === "cpp-set" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const adapterTarget = (rightNode && rightNode.type === "cpp-adapter")
          ? rightNode
          : ((selNode && selNode.type === "cpp-adapter" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const cppTarget = (rightNode && rightNode.type === "cpp")
          ? rightNode
          : ((selNode && selNode.type === "cpp" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const outputTarget = (rightNode && rightNode.type === "cpp-output")
          ? rightNode
          : ((selNode && selNode.type === "cpp-output" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const csvTarget = (rightNode && rightNode.type === "cpp-csv")
          ? rightNode
          : ((selNode && selNode.type === "cpp-csv" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const plotTarget = (rightNode && rightNode.type === "cpp-plot")
          ? rightNode
          : ((selNode && selNode.type === "cpp-plot" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const groupTarget = (rightNode && rightNode.type === "cpp-group")
          ? rightNode
          : ((selNode && selNode.type === "cpp-group" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        const customShapeTarget = (rightNode && rightNode.type === "custom-shape")
          ? rightNode
          : ((selNode && selNode.type === "custom-shape" && this.isPointInNodeBox(wp, selNode)) ? selNode : null);
        if (opTarget) {
          if (!this.isItemSelected("node", opTarget.id)) {
            this.setSingleSelected("node", opTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppOpPopup(opTarget.id, e.clientX, e.clientY);
        } else if (classTarget) {
          if (!this.isItemSelected("node", classTarget.id)) {
            this.setSingleSelected("node", classTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppClassPopup(classTarget.id, e.clientX, e.clientY);
        } else if (inputTarget) {
          if (!this.isItemSelected("node", inputTarget.id)) {
            this.setSingleSelected("node", inputTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppInputPopup(inputTarget.id, e.clientX, e.clientY);
        } else if (ifTarget) {
          if (!this.isItemSelected("node", ifTarget.id)) {
            this.setSingleSelected("node", ifTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppIfPopup(ifTarget.id, e.clientX, e.clientY);
        } else if (switchTarget) {
          if (!this.isItemSelected("node", switchTarget.id)) {
            this.setSingleSelected("node", switchTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppSwitchPopup(switchTarget.id, e.clientX, e.clientY);
        } else if (loopTarget) {
          if (!this.isItemSelected("node", loopTarget.id)) {
            this.setSingleSelected("node", loopTarget.id);
            this.syncSelectionDOMClasses();
          }
          if (loopTarget.type === "cpp-for") this.openCppForPopup(loopTarget.id, e.clientX, e.clientY);
          else if (loopTarget.type === "cpp-do-while") this.openCppDoWhilePopup(loopTarget.id, e.clientX, e.clientY);
          else this.openCppWhilePopup(loopTarget.id, e.clientX, e.clientY);
        } else if (globalTarget) {
          if (!this.isItemSelected("node", globalTarget.id)) {
            this.setSingleSelected("node", globalTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppGlobalPopup(globalTarget.id, e.clientX, e.clientY);
        } else if (matrixTarget) {
          if (!this.isItemSelected("node", matrixTarget.id)) {
            this.setSingleSelected("node", matrixTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppMatrixPopup(matrixTarget.id, e.clientX, e.clientY);
        } else if (structTarget) {
          if (!this.isItemSelected("node", structTarget.id)) {
            this.setSingleSelected("node", structTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppStructPopup(structTarget.id, e.clientX, e.clientY);
        } else if (stdinTarget) {
          if (!this.isItemSelected("node", stdinTarget.id)) {
            this.setSingleSelected("node", stdinTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppStdinPopup(stdinTarget.id, e.clientX, e.clientY);
        } else if (vectorTarget) {
          if (!this.isItemSelected("node", vectorTarget.id)) {
            this.setSingleSelected("node", vectorTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppVectorContextMenu(vectorTarget.id, e.clientX, e.clientY);
        } else if (mapTarget) {
          if (!this.isItemSelected("node", mapTarget.id)) {
            this.setSingleSelected("node", mapTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppMapContextMenu(mapTarget.id, e.clientX, e.clientY);
        } else if (setTarget) {
          if (!this.isItemSelected("node", setTarget.id)) {
            this.setSingleSelected("node", setTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppSetContextMenu(setTarget.id, e.clientX, e.clientY);
        } else if (adapterTarget) {
          if (!this.isItemSelected("node", adapterTarget.id)) {
            this.setSingleSelected("node", adapterTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppAdapterContextMenu(adapterTarget.id, e.clientX, e.clientY);
        } else if (cppTarget) {
          if (!this.isItemSelected("node", cppTarget.id)) {
            this.setSingleSelected("node", cppTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppCodePopup(cppTarget.id, e.clientX, e.clientY);
        } else if (outputTarget) {
          if (!this.isItemSelected("node", outputTarget.id)) {
            this.setSingleSelected("node", outputTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppOutputPopup(outputTarget.id, e.clientX, e.clientY);
        } else if (csvTarget) {
          if (!this.isItemSelected("node", csvTarget.id)) {
            this.setSingleSelected("node", csvTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppCsvPopup(csvTarget.id, e.clientX, e.clientY);
        } else if (plotTarget) {
          if (!this.isItemSelected("node", plotTarget.id)) {
            this.setSingleSelected("node", plotTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppPlotPopup(plotTarget.id, e.clientX, e.clientY);
        } else if (groupTarget) {
          if (!this.isItemSelected("node", groupTarget.id)) {
            this.setSingleSelected("node", groupTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCppGroupPopup(groupTarget.id, e.clientX, e.clientY);
        } else if (customShapeTarget) {
          if (!this.isItemSelected("node", customShapeTarget.id)) {
            this.setSingleSelected("node", customShapeTarget.id);
            this.syncSelectionDOMClasses();
          }
          this.openCustomShapeNodePopup(customShapeTarget.id, e.clientX, e.clientY);
        } else if (selNode?.type === "frame" && (it.rightClickNodeId === selNode.id || this.isPointInNodeBox(wp, selNode))) {
          this.contextNodeId = selNode.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "frame-edit");
        } else if (selArrow && (it.rightClickArrowId === selArrow.id || this.isPointNearArrow(wp, selArrow, 24 / zoom))) {
          this.contextArrowId = selArrow.id;
          this.contextWorldPos = wp;
          this.openRadialMenuAt(e.clientX, e.clientY, "arrow-edit");
        } else if (hitMultiArrow) {
          this.contextArrowId = hitMultiArrow.id;
          this.contextArrowIds = multiArrows.map(a => a.id);
          this.contextWorldPos = wp;
          this.openRadialMenuAt(e.clientX, e.clientY, "arrow-edit");
        } else if (shapeTarget && !shapeHasText) {
          if (!this.isItemSelected("node", shapeTarget.id)) {
            this.setSingleSelected("node", shapeTarget.id);
            this.syncSelectionDOMClasses();
          }
          this._nodeShapeFromTextEdit = false;
          this.contextNodeId = shapeTarget.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "node-shape-edit");
        } else if (rightNode?.type === "image") {
          if (!this.isItemSelected("node", rightNode.id)) {
            this.setSingleSelected("node", rightNode.id);
            this.syncSelectionDOMClasses();
          }
          this.contextNodeId = rightNode.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "node-image");
        } else if (selNode && selNode.type !== "image" && (it.rightClickNodeId === selNode.id || this.isPointInNodeBox(wp, selNode))) {
          this._nodeShapeFromTextEdit = false;
          this.contextNodeId = selNode.id;
          this.openRadialMenuAt(e.clientX, e.clientY, "node-text-edit");
        } else if (hitMultiText) {
          this._nodeShapeFromTextEdit = false;
          this.contextNodeId = hitMultiText.id;
          this.contextTextNodeIds = multiTextNodes.map(n => n.id);
          this.openRadialMenuAt(e.clientX, e.clientY, "node-text-edit");
        } else {
          this.openRadialMenuAt(e.clientX, e.clientY, "main");
        }
        this.addOrderStrip();
      } else {
        this.scheduleViewSave();
      }
      return;
    }

    if (it.mode === "erase") return;

    if (it.mode === "draw") {
      if (it.points.length >= 2) this.commitStroke(it);
      this.cleanupLiveDraw(it);
      return;
    }

    if (it.mode === "create-arrow") {
      it.liveLine?.remove();
      this.updateAnchorPreview(false, null);
      this.setAlignGuidesHtml("");
      const len = Math.hypot(it.x2 - it.x1, it.y2 - it.y1);
      if (len >= 12) {
        this.pushHistory([]);
        const sNd = it.startBind?.nodeId ? this.nodeById(it.startBind.nodeId) : null;
        const eNd = it.endBind?.nodeId ? this.nodeById(it.endBind.nodeId) : null;
        const isCppConn = !!(this.isCppFlowBlockType?.(sNd?.type) || this.isCppFlowBlockType?.(eNd?.type));
        let finalStyle = it.arrowStyle === "line" ? "solid" : (it.arrowStyle || "solid");
        if (isCppConn && finalStyle === "solid") {
          finalStyle = "elbow";
        }
        const arrow = {
          id: this.genId("arr"),
          x1: Math.round(it.x1),
          y1: Math.round(it.y1),
          x2: Math.round(it.x2),
          y2: Math.round(it.y2),
          colorId: it.colorId,
          ...(it.colorId && it.colorId !== "ink" && { colorTheme: it.colorTheme || this.currentColorTheme() }),
          style: finalStyle,
          width: 2.5
        };
        if (it.noHead || it.arrowStyle === "line") arrow.noHead = true;
        if (it.arrowStyle === "labeled") arrow.tailText = "";
        if (arrow.style === "elbow") {
          arrow.elbowAxis = it.elbowAxis || "h";
          arrow.elbowPos = 0.5;
        }
        if (it.startBind) arrow.startBind = it.startBind;
        if (it.endBind) arrow.endBind = it.endBind;
        this.normalizeCppArrowDirection?.(arrow);
        this.board.arrows.push(arrow);
        this.giveDepth(arrow);
        this.setSingleSelected("arrow", arrow.id);
        this.scheduleSave(true);
        this.paintItems([["arrow", arrow]], { overlay: false });
        this.syncSelectionDOMClasses();
        this.syncCppPortConnectionDots();
        if (isCppConn) this.refreshCppFlowOutputs(true);
        if (arrow.style === "labeled") {
          setTimeout(() => this.beginArrowTailEdit(arrow.id), 25);
        }
      } else if (it.pressedArrowId) {
        this.setSingleSelected("arrow", it.pressedArrowId); // só um clique na outra seta: seleciona
        this.syncSelectionDOMClasses();
      }
      return;
    }

    if (it.mode === "marquee-select") {
      this.hideMarqueeEl();
      if (!it.moved && it.locked) {
        this.selectByClick(it.locked.kind, it.locked.id, it.additive);
      } else if (!it.moved && !it.additive) {
        this.clearSelection();
      }
      this.syncSelectionDOMClasses();
      return;
    }

    if (it.mode === "scroll-node") {
      this._nodeScrollMap.set(it.nodeId, {
        top: it.contentEl.scrollTop,
        left: it.contentEl.scrollLeft
      });
      return;
    }

    if (it.mode === "move-selection") {
      this.setAlignGuidesHtml("");
      this.settleSlide(it);
      if (!it.moved && this.history.length) {
        this.history.pop();
      } else if (it.moved && it.animAutoKey && this.isAnimAutoKeyActive?.()) {
        const poses = [];
        let restoredOther = false;
        for (const orig of it.origNodes || []) {
          const node = this.nodeById(orig.id);
          if (!node) continue;
          const dx = (node.x || 0) - (orig.x || 0);
          const dy = (node.y || 0) - (orig.y || 0);
          const bp = it.animPoseBefore?.nodes?.get(orig.id);
          poses.push({
            kind: "node",
            id: orig.id,
            base: orig,
            props: {
              x: (bp?.x ?? orig.x ?? 0) + dx,
              y: (bp?.y ?? orig.y ?? 0) + dy
            }
          });
          node.x = orig.x;
          node.y = orig.y;
          const el = this.liveEl("node", orig.id);
          if (el) {
            el.style.left = `${orig.x}px`;
            el.style.top = `${orig.y}px`;
          }
        }
        for (const orig of it.origArrows || []) {
          const { x1, y1, x2, y2 } = orig, arr = this.arrowById(orig.id);
          if (!arr) continue;
          Object.assign(arr, { x1, y1, x2, y2 }, orig.waypoints && { waypoints: orig.waypoints }, orig.curvePoints && { curvePoints: orig.curvePoints });
          restoredOther = true;
        }
        for (const orig of it.origStrokes || []) {
          const stroke = this.findItem("stroke", orig.id);
          if (stroke) { stroke.points = orig.points; restoredOther = true; }
        }
        for (const orig of it.origCadShapes || []) {
          if (this.rewriteItem("cad", orig.id, orig)) restoredOther = true;
        }
        if (restoredOther) this.renderSvgLayer?.();
        if (poses.length) this.recordPoseForItems?.(poses, { pushHistory: false });
        this.scheduleSave();
      }
      if (it.moved) this.scheduleSave(true);
      this.updateToolbarUI();
      return;
    }

    if (it.mode === "rotate-selection") {
      this.endRotateSelection(it);
      return;
    }

    if (it.mode === "cad-handle") return this.endCadHandle(it);

    if (it.mode === "resize-node" || it.mode === "move-arrow-endpoint" || it.mode === "move-arrow-elbow" || it.mode === "move-arrow-waypoint" || it.mode === "move-arrow-curve" || it.mode === "move-arrow-curvepoint") {
      this.updateAnchorPreview(false, null);
      if (it.mode === "resize-node" || it.mode === "move-arrow-endpoint") this.setAlignGuidesHtml("");
      if (it.mode === "resize-node" && it.animAutoKey && this.isAnimAutoKeyActive?.()) {
        const node = this.nodeById(it.nodeId);
        if (node && it.orig) {
          const dx = (node.x || 0) - (it.orig.x || 0);
          const dy = (node.y || 0) - (it.orig.y || 0);
          const dw = (node.w || 0) - (it.orig.w || 0);
          const dh = (node.h || 0) - (it.orig.h || 0);
          if (dx || dy || dw || dh) {
            const bp = it.animPoseBefore?.nodes?.get(node.id);
            const props = {
              x: (bp?.x ?? it.orig.x ?? 0) + dx,
              y: (bp?.y ?? it.orig.y ?? 0) + dy,
              w: Math.max(8, (bp?.w ?? it.orig.w ?? 0) + dw),
              h: Math.max(8, (bp?.h ?? it.orig.h ?? 0) + dh)
            };
            node.x = it.orig.x;
            node.y = it.orig.y;
            node.w = it.orig.w;
            node.h = it.orig.h;
            if (it.solidDims) {
              node.dims = it.solidDims; // na animação, o desenho só estica
              this.redrawSolid(node);
            }
            const el = this.liveEl("node", node.id);
            if (el) {
              el.style.left = `${it.orig.x}px`;
              el.style.top = `${it.orig.y}px`;
              el.style.width = `${it.orig.w}px`;
              el.style.height = `${it.orig.h}px`;
            }
            this.recordPoseForItems?.([{ kind: "node", id: node.id, base: { ...node, ...it.orig }, props }], { pushHistory: false });
          }
        }
      }
      this.scheduleSave(!it.animAutoKey);
      if (it.mode === "move-arrow-endpoint") this.refreshCppFlowOutputs(true);
      this.updateToolbarUI();
    }
  }
});
