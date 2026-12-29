/* Os gestos sobre o PDF: mouse, caneta, toque, pinça, rolagem e teclado. */
Object.assign(window.PDFViewerParts ||= {}, {
  flashTapHint(side) {
    const el = document.getElementById(side === "left" ? "pdf-tap-left" : "pdf-tap-right");
    if (!el) return;
    el.classList.remove("opacity-0");
    el.classList.add("opacity-100");
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => {
      el.classList.remove("opacity-100");
      el.classList.add("opacity-0");
    }, 260);
  },

  bindGestures() {
    if (this.gesturesBound) return;
    const vp = document.getElementById("pdf-viewport");
    if (!vp) return;
    this.gesturesBound = true;

    this.bindColorArc();

    vp.addEventListener("scroll", () => {
      this.closePdfContextMenu();
      if (APP.pdfMarkMode && APP.pendingPdfSelection) {
        this.positionSelectionPopover();
      }
    }, { passive: true });

    vp.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button === 2) {
        this.lastMouseRightDown = performance.now();
      }
    });

    vp.addEventListener("contextmenu", (e) => {
      if (!APP.pdfMarkMode || !this.pdfDoc || !this.isPanelVisible()) return;
      if (!e.target.closest(".pdf-page-wrap")) return;
      const isRealMouseRightClick = (performance.now() - (this.lastMouseRightDown || 0)) < 800;
      if (!isRealMouseRightClick) return;
      e.preventDefault();
      this.openPdfContextMenu(e.clientX, e.clientY);
    });

    document.addEventListener("mousedown", (e) => {
      const menu = document.getElementById("pdf-context-menu");
      if (menu && !menu.classList.contains("hidden") && !menu.contains(e.target) && !ColorPicker.isOpen) {
        this.closePdfContextMenu();
      }
    });

    // Um dedo parado e dois toques com a caneta, ou o contrário. O de dois dedos está em endTouch, mais abaixo
    const forgetTouch = () => { this.tapCandidate = this.finger1Anchor = this.secondFingerTap = this.lastSecondFingerTap = this.lastCentralTap = this.pageSwipe = null; };
    bindPenFingerDoubleTap({
      area: () => vp,
      ready: (target) => APP.pdfMarkMode && !!this.pdfDoc && this.isPanelVisible() && !this.isContextMenuOpen() && !!target.closest?.(".pdf-page-wrap"),
      tap: forgetTouch, // o toque não passa a página nem conta como toque duplo no centro
      open: (x, y) => {
        this.cancelActiveStroke();
        forgetTouch();
        window.getSelection()?.removeAllRanges();
        this.openPdfContextMenu(x, y);
      }
    });

    this.bindMenuSlots();
    this.bindMenuColors();
    this.bindMenuShortcuts();
    this.bindWidthPinch(); // também fecha a roda no toque fora dela

    document.addEventListener("mousemove", (e) => {
      if (this.contextMenuCenter) {
        this.handleContextMenuMouseMove(e);
      }
    });

    vp.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey) || !this.pdfDoc) return;
      e.preventDefault();
      const factor = Math.min(1.2, Math.max(0.82, Math.exp(-e.deltaY * 0.0025)));
      const nextZoom = Math.min(this.maxZoom, Math.max(this.minZoom, +((APP.pdfZoom || 1) * factor).toFixed(3)));
      this.previewZoom(nextZoom, e.clientX, e.clientY);
      clearTimeout(this.wheelCommitTimer);
      this.wheelCommitTimer = setTimeout(() => {
        this.commitZoom(APP.pdfZoom, this.lastFocusClient?.x, this.lastFocusClient?.y);
      }, 150);
    }, { passive: false });

    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    const getTouchMid = (t1, t2) => ({ x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 });

    vp.addEventListener("touchstart", (e) => {
      this.lastTouchActivity = performance.now();
      if (!this.pdfDoc) return;
      if (e.touches.length === 2) {
        this.cancelActiveStroke();
        this.tapCandidate = null;
        if (e.cancelable) e.preventDefault();
        clearTimeout(this.wheelCommitTimer);
        vp.style.touchAction = "none";
        const t1 = e.touches[0], t2 = e.touches[1];
        const mid = getTouchMid(t1, t2);
        this.lastFocusClient = mid;
        const secondTouch = (this.finger1Anchor && t1.identifier === this.finger1Anchor.id) ? t2 : t1;
        this.secondFingerTap = {
          id: secondTouch.identifier,
          startX: secondTouch.clientX,
          startY: secondTouch.clientY,
          time: performance.now(),
          moved: false
        };
        this.pinchState = {
          startDist: Math.max(10, getTouchDist(t1, t2)),
          startZoom: APP.pdfZoom || 1,
          anchor: this.getZoomAnchor(mid.x, mid.y),
          prevMid: mid,
          mid
        };
      } else if (e.touches.length === 1 && !this.pinchState) {
        const t = e.touches[0];
        this.secondFingerTap = null;
        this.lastSecondFingerTap = null;
        this.finger1Anchor = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          time: performance.now(),
          moved: false
        };
        this.tapCandidate = {
          x: t.clientX,
          y: t.clientY,
          time: performance.now(),
          cancelled: false
        };
      } else {
        this.secondFingerTap = null;
        this.tapCandidate = null;
      }
    }, { passive: false });

    vp.addEventListener("touchmove", (e) => {
      this.lastTouchActivity = performance.now();
      if (!this.pdfDoc) return;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        if (this.tapCandidate) {
          const dx = t.clientX - this.tapCandidate.x;
          const dy = t.clientY - this.tapCandidate.y;
          if (Math.hypot(dx, dy) > 10) this.tapCandidate.cancelled = true;
        }
        if (this.finger1Anchor && t.identifier === this.finger1Anchor.id) {
          if (Math.hypot(t.clientX - this.finger1Anchor.x, t.clientY - this.finger1Anchor.y) > 22) {
            this.finger1Anchor.moved = true;
          }
        }
      }
      if (!this.pinchState || e.touches.length !== 2) return;
      const t1 = e.touches[0], t2 = e.touches[1];
      if (this.finger1Anchor) {
        const f1 = t1.identifier === this.finger1Anchor.id ? t1 : (t2.identifier === this.finger1Anchor.id ? t2 : null);
        if (f1 && Math.hypot(f1.clientX - this.finger1Anchor.x, f1.clientY - this.finger1Anchor.y) > 22) {
          this.finger1Anchor.moved = true;
        }
      }
      if (this.secondFingerTap && !this.secondFingerTap.moved) {
        const f2 = t1.identifier === this.secondFingerTap.id ? t1 : (t2.identifier === this.secondFingerTap.id ? t2 : null);
        if (f2 && Math.hypot(f2.clientX - this.secondFingerTap.startX, f2.clientY - this.secondFingerTap.startY) > 16) {
          this.secondFingerTap.moved = true;
        }
      }
      if (e.cancelable) e.preventDefault();
      const mid = getTouchMid(t1, t2);
      const dx = mid.x - this.pinchState.prevMid.x;
      const dy = mid.y - this.pinchState.prevMid.y;
      this.pinchState.prevMid = mid;
      this.pinchState.mid = mid;

      if (this.pinchState.anchor) {
        this.pinchState.anchor.vpOffsetX += dx;
        this.pinchState.anchor.vpOffsetY += dy;
      } else {
        vp.scrollLeft -= dx;
        vp.scrollTop -= dy;
      }

      const dist = getTouchDist(t1, t2);
      const distDelta = Math.abs(dist - this.pinchState.startDist);
      const nextZoom = distDelta > 10
        ? Math.min(this.maxZoom, Math.max(this.minZoom, +(this.pinchState.startZoom * (dist / this.pinchState.startDist)).toFixed(3)))
        : (APP.pdfZoom || 1);
      this.applyZoomAtAnchor(nextZoom, this.pinchState.anchor);
    }, { passive: false });

    const endTouch = (e) => {
      this.lastTouchActivity = performance.now();
      if (e.touches.length === 0) {
        vp.style.touchAction = "pan-x pan-y";
      }
      if (this.pinchState && e.touches.length < 2) {
        this.tapCandidate = null;
        const pinchAnchor = this.pinchState.anchor;
        const pinchMid = this.pinchState.mid;
        const secTap = this.secondFingerTap;
        const anchor1 = this.finger1Anchor;
        this.pinchState = null;
        this.secondFingerTap = null;

        const now = performance.now();
        const isSecondTap = secTap && !secTap.moved && (now - secTap.time) < 320 && anchor1 && !anchor1.moved;
        if (isSecondTap && e.touches.length === 1) {
          const prev = this.lastSecondFingerTap;
          if (prev && (now - prev.time) < 420 && prev.anchorId === anchor1.id) {
            this.lastSecondFingerTap = null;
            if (APP.pdfMarkMode && this.pdfDoc && this.isPanelVisible()) {
              window.getSelection()?.removeAllRanges();
              this.openPdfContextMenu(secTap.startX, secTap.startY);
            }
          } else {
            this.lastSecondFingerTap = { time: now, anchorId: anchor1.id };
          }
          return;
        }

        this.lastSecondFingerTap = null;
        if (e.touches.length === 0) {
          this.finger1Anchor = null;
        }
        if (Math.abs((APP.pdfZoom || 1) - (this.renderedZoom || 1)) >= 0.02) {
          this.commitZoom(APP.pdfZoom, pinchMid.x, pinchMid.y, pinchAnchor);
        }
        return;
      }

      if (e.touches.length === 0) {
        this.finger1Anchor = null;
        this.secondFingerTap = null;
        this.lastSecondFingerTap = null;
      }

      if (e.type === "touchend" && this.tapCandidate && !this.tapCandidate.cancelled && e.touches.length === 0 && e.changedTouches.length === 1) {
        this.lastTouchEndTime = performance.now();
        const elapsed = this.lastTouchEndTime - this.tapCandidate.time;
        const tapX = e.changedTouches[0].clientX;
        const tapY = e.changedTouches[0].clientY;
        this.tapCandidate = null;
        const hasSelection = window.getSelection && window.getSelection().toString().trim().length > 0;
        if (elapsed < 280 && !hasSelection && this.pdfDoc && this.isPanelVisible()) {
          const vpRect = vp.getBoundingClientRect();
          const relX = (tapX - vpRect.left) / Math.max(1, vpRect.width);
          if (relX <= 0.20) {
            this.lastCentralTap = null;
            this.flashTapHint("left");
            this.stepPage(-1);
          } else if (relX >= 0.80) {
            this.lastCentralTap = null;
            this.flashTapHint("right");
            this.stepPage(1);
          } else {
            const now = performance.now();
            const prev = this.lastCentralTap;
            if (prev && (now - prev.time) < 340 && Math.hypot(tapX - prev.x, tapY - prev.y) < 36) {
              this.lastCentralTap = null;
              window.getSelection()?.removeAllRanges();
              this.toggleMarkMode();
            } else {
              this.lastCentralTap = { x: tapX, y: tapY, time: now };
            }
          }
        }
      } else if (e.touches.length === 0) {
        this.tapCandidate = null;
      }
    };
    vp.addEventListener("touchend", endTouch);
    vp.addEventListener("touchcancel", endTouch);

    vp.addEventListener("dblclick", (e) => {
      if (!this.pdfDoc || !this.isPanelVisible()) return;
      if (performance.now() - (this.lastTouchEndTime || 0) < 450) return;
      if (!e.target.closest(".pdf-page-wrap")) return;
      const vpRect = vp.getBoundingClientRect();
      const relX = (e.clientX - vpRect.left) / Math.max(1, vpRect.width);
      if (relX > 0.20 && relX < 0.80) {
        window.getSelection()?.removeAllRanges();
        this.toggleMarkMode();
      }
    });

    vp.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || !APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc) return;
      this.isMouseSelecting = true;
      clearTimeout(this.selectionTimer);
      if (APP.pendingPdfSelection) {
        APP.pendingPdfSelection = null;
        this.renderSelectionPopover();
      }
    });

    document.addEventListener("mouseup", () => {
      if (!this.isMouseSelecting) return;
      this.isMouseSelecting = false;
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc || !this.isPanelVisible()) return;
      setTimeout(() => this.captureSelectionForHighlight(), 10);
    });

    document.addEventListener("selectionchange", () => {
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "text" || !this.pdfDoc || !this.isPanelVisible()) return;
      if (this.isMouseSelecting) return;
      clearTimeout(this.selectionTimer);
      this.selectionTimer = setTimeout(() => this.captureSelectionForHighlight(), 140);
    });

    vp.addEventListener("pointerdown", (e) => {
      if (!APP.pdfMarkMode || (APP.pdfMarkTool !== "draw" && APP.pdfMarkTool !== "laser") || !this.pdfDoc) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const svg = e.target.closest(".pdf-draw-layer");
      const wrap = svg?.closest(".pdf-page-wrap");
      if (!svg || !wrap) return;
      const wr = wrap.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) return;

      e.preventDefault();
      try { svg.setPointerCapture(e.pointerId); } catch (_) { }

      const isLaser = APP.pdfMarkTool === "laser";
      if (isLaser) this.resetLaserTimersAndReveal();

      const pageNum = parseInt(wrap.dataset.page, 10);
      const x = +Math.min(1, Math.max(0, (e.clientX - wr.left) / wr.width)).toFixed(4);
      const y = +Math.min(1, Math.max(0, (e.clientY - wr.top) / wr.height)).toFixed(4);

      const cfg = this.colorCfg(APP.pdfHighlightColor);
      const isPen = APP.pdfDrawStyle === "pen";
      const strokeWidthPx = (isLaser ? this.getDrawStrokeWidth("laser") : this.getDrawStrokeWidth(APP.pdfDrawStyle)) * (APP.pdfZoom || 1);

      let liveCanvas = null;
      let ctx = null;
      if (isLaser) {
        const laserEntry = this.getOrCreateLaserCanvas(pageNum, wrap, wr, strokeWidthPx);
        liveCanvas = laserEntry.canvas;
        ctx = laserEntry.ctx;
      } else {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        liveCanvas = document.createElement("canvas");
        liveCanvas.width = Math.max(1, Math.round(wr.width * dpr));
        liveCanvas.height = Math.max(1, Math.round(wr.height * dpr));
        liveCanvas.style.cssText = `position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:12; opacity:${isPen ? "1" : "0.38"};`;
        wrap.appendChild(liveCanvas);
        ctx = liveCanvas.getContext("2d");
        if (ctx) {
          ctx.scale(dpr, dpr);
          ctx.strokeStyle = cfg.strokePen;
          ctx.lineWidth = strokeWidthPx;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
        }
      }

      const shape = !isLaser && this.activeShape ? this.activeShape : null;
      if (shape && ctx) {
        const cfg = this.colorCfg(APP.pdfHighlightColor);
        ctx.strokeStyle = cfg.strokePen;
        ctx.lineWidth = this.getDrawStrokeWidth("pen") * (APP.pdfZoom || 1);
      }

      this.activeStroke = {
        shape,
        pointerId: e.pointerId,
        page: pageNum,
        svg,
        wrap,
        rect: wr,
        liveCanvas,
        ctx,
        strokeWidthPx,
        drawnCount: 1,
        rafId: 0,
        isLaser,
        points: [[x, y]],
        startClient: { x: e.clientX, y: e.clientY },
        maxDistPx: 0
      };
    });

    const flushActiveStrokeRender = (st) => {
      if (!st) return;
      const ctx = st.ctx;
      const pts = st.points;
      const wr = st.rect;
      if (!ctx || !wr || pts.length < 2) return;

      const w = wr.width;
      const h = wr.height;
      let i = Math.max(1, st.drawnCount);
      ctx.beginPath();
      if (i === 1) {
        const p0x = pts[0][0] * w;
        const p0y = pts[0][1] * h;
        const p1x = pts[1][0] * w;
        const p1y = pts[1][1] * h;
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
        ctx.moveTo(((prev[0] + curr[0]) / 2) * w, ((prev[1] + curr[1]) / 2) * h);
      }
      for (; i < pts.length; i++) {
        const c = pts[i - 1];
        const n = pts[i];
        ctx.quadraticCurveTo(c[0] * w, c[1] * h, ((c[0] + n[0]) / 2) * w, ((c[1] + n[1]) / 2) * h);
      }
      ctx.stroke();
      st.drawnCount = pts.length;
    };

    vp.addEventListener("pointermove", (e) => {
      const st = this.activeStroke;
      if (!st || e.pointerId !== st.pointerId) return;
      const wr = st.rect;
      if (!wr || wr.width <= 0 || wr.height <= 0) return;

      if (st.shape) {
        st.maxDistPx = Math.max(st.maxDistPx, Math.hypot(e.clientX - st.startClient.x, e.clientY - st.startClient.y));
        const end = [Math.min(1, Math.max(0, (e.clientX - wr.left) / wr.width)), Math.min(1, Math.max(0, (e.clientY - wr.top) / wr.height))];
        st.shapePoints = this.buildShapePoints(st.shape, st.points[0], end, wr, e.shiftKey);
        if (st.ctx) {
          st.ctx.clearRect(0, 0, wr.width, wr.height);
          st.ctx.beginPath();
          st.shapePoints.forEach(([x, y], i) => st.ctx[i ? "lineTo" : "moveTo"](x * wr.width, y * wr.height));
          st.ctx.stroke();
        }
        return;
      }

      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
      const samples = (evs && evs.length) ? evs : [e];
      let added = false;
      for (const ev of samples) {
        const distPx = Math.hypot(ev.clientX - st.startClient.x, ev.clientY - st.startClient.y);
        if (distPx > st.maxDistPx) st.maxDistPx = distPx;

        const x = +Math.min(1, Math.max(0, (ev.clientX - wr.left) / wr.width)).toFixed(4);
        const y = +Math.min(1, Math.max(0, (ev.clientY - wr.top) / wr.height)).toFixed(4);
        const last = st.points[st.points.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) >= 0.002) {
          st.points.push([x, y]);
          added = true;
        }
      }
      if (!added || st.rafId) return;
      st.rafId = requestAnimationFrame(() => {
        st.rafId = 0;
        flushActiveStrokeRender(st);
      });
    });

    const finishActiveStroke = async (e) => {
      const st = this.activeStroke;
      if (!st || e.pointerId !== st.pointerId) return;
      this.activeStroke = null;
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = 0;
      }
      try { st.svg.releasePointerCapture(e.pointerId); } catch (_) { }

      if (st.isLaser) {
        if (st.points.length >= 2 && st.drawnCount < st.points.length) {
          flushActiveStrokeRender(st);
        } else if (st.points.length === 1 && st.ctx && st.rect) {
          const [px, py] = st.points[0];
          st.ctx.beginPath();
          st.ctx.fillStyle = "#ef4444";
          st.ctx.arc(px * st.rect.width, py * st.rect.height, (st.strokeWidthPx || 3.5) * 0.5, 0, Math.PI * 2);
          st.ctx.fill();
        }
        this.lastStrokeFinishTime = performance.now();
        this.restartLaserFadeTimer();
        return;
      }

      st.liveCanvas?.remove();

      if (st.maxDistPx < 6 || (st.shape ? !st.shapePoints : st.points.length < 2)) {
        return;
      }

      this.lastStrokeFinishTime = performance.now();
      const simplifiedPoints = st.shape ? st.shapePoints : this.simplifyPdfPoints(st.points, 0.0012);

      const item = {
        id: "hl_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        kind: "stroke",
        page: st.page,
        points: simplifiedPoints,
        color: APP.pdfHighlightColor,
        style: st.shape ? "pen" : APP.pdfDrawStyle,
        width: this.getDrawStrokeWidth(st.shape ? "pen" : APP.pdfDrawStyle),
        ...(st.shape ? { shape: st.shape } : {}),
        comment: "",
        createdAt: new Date().toISOString()
      };
      APP.currentPdfAnnotations.push(item);
      await this.persistCurrentPdfAnnotations();
      this.renderPageDraws(item.page, st.svg);
      this.renderToolbar();
    };
    vp.addEventListener("pointerup", finishActiveStroke);
    vp.addEventListener("pointercancel", finishActiveStroke);

    vp.addEventListener("click", (e) => {
      if (!this.pdfDoc || !this.isPanelVisible()) return;
      if (APP.pdfMarkMode && APP.pdfMarkTool === "link") {
        const page = e.target.closest(".pdf-page-wrap");
        if (!page) return;
        const box = page.getBoundingClientRect();
        this.openLinkPicker(parseInt(page.dataset.page, 10), (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
        return;
      }
      // Na ferramenta Seleção o clique só seleciona; não abre o comentário
      if (APP.pdfMarkMode && ["select", "erase", "area"].includes(APP.pdfMarkTool)) return;
      if (performance.now() - (this.lastStrokeFinishTime || 0) < 350) return;
      const selText = window.getSelection ? window.getSelection().toString().trim() : "";
      if (selText) return;
      const wrap = e.target.closest(".pdf-page-wrap");
      if (!wrap) return;
      const pageNum = parseInt(wrap.dataset.page, 10);
      const wr = wrap.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) return;
      const relX = (e.clientX - wr.left) / wr.width;
      const relY = (e.clientY - wr.top) / wr.height;
      const tol = 0.006;

      const pointSegDist = (px, py, x1, y1, x2, y2) => {
        const dx = x2 - x1, dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(px - x1, py - y1);
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      };

      const hit = [...(APP.currentPdfAnnotations || [])].reverse().find(hl => {
        if (hl.page !== pageNum) return false;
        if (hl.kind === "stroke") {
          const pts = hl.points || [];
          const baseW = typeof hl.width === "number" && hl.width > 0 ? hl.width : (hl.style === "pen" ? 2.4 : 14);
          const stTol = Math.max(0.012, Math.min(0.05, baseW * 0.0016));
          for (let i = 0; i < pts.length - 1; i++) {
            if (pointSegDist(relX, relY, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= stTol) return true;
          }
          return false;
        }
        return (hl.rects || []).some(r =>
          relX >= r.x - tol && relX <= r.x + r.w + tol &&
          relY >= r.y - tol && relY <= r.y + r.h + tol
        );
      });
      if (hit) this.openHighlightModal(hit.id);
    });

    ["gesturestart", "gesturechange", "gestureend"].forEach(evt => {
      vp.addEventListener(evt, (e) => {
        if (this.pdfDoc && e.cancelable) e.preventDefault();
      }, { passive: false });
    });

    this.bindStrokeSelection(vp);
    this.bindEraser(vp);
    this.bindAreas(vp);
    this.bindPageSwipe(vp);
    this.bindRightButtonPan(vp);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.closePdfContextMenu();
      }
      const key = e.key.toLowerCase();
      const isRedo = (e.ctrlKey || e.metaKey) && !e.altKey && (key === "y" || (e.shiftKey && key === "z"));
      if (isRedo || ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "z")) {
        if (APP.pdfMarkMode && ["draw", "erase"].includes(APP.pdfMarkTool) && this.pdfDoc && this.isPanelVisible()) {
          const activeTag = document.activeElement?.tagName;
          if (activeTag !== "INPUT" && activeTag !== "TEXTAREA") {
            e.preventDefault();
            if (isRedo) this.redoStroke();
            else this.undoLastStroke();
            return;
          }
        }
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!this.pdfDoc || !this.isPanelVisible()) return;

      const active = document.activeElement;
      const tag = active?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active?.isContentEditable) return;

      const openModalEl = ["import-modal", "library-modal", "confirm-modal", "pdf-settings-modal", "pdf-highlight-modal", "app-settings-modal", "vault-proof-modal", "section-edit-modal"].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden");
      });
      if (openModalEl) return;

      e.preventDefault();
      this.stepPage(e.key === "ArrowRight" ? 1 : -1);
    });
  }
});
