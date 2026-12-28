/* Etapa 4: Editor de Trajetórias Curvas (motionPath), Onion Skin e Editor de Curvas Bézier.
 * Todos os overlays sobre a Lousa vivem em #board-world (pan/zoom automáticos) e são não destrutivos.
 */
(() => {
  if (typeof BoardEditor === "undefined") return;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(String(s ?? "")) : String(s ?? ""));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round1 = (v) => Number((Number(v) || 0).toFixed(1));
  const round2 = (v) => Number((Number(v) || 0).toFixed(2));
  const EPS = 1e-3;

  const CURVE_PRESETS = [
    { id: "smooth", label: "Suave", value: "smooth" },
    { id: "linear", label: "Linear", value: "linear" },
    { id: "in", label: "Acelerar", value: "in" },
    { id: "out", label: "Desacelerar", value: "out" },
    { id: "anticipate", label: "Anticipate", value: [0.36, -0.35, 0.72, 1] },
    { id: "overshoot", label: "Overshoot", value: [0.34, 1.45, 0.64, 1] },
    { id: "spring", label: "Mola", value: "spring" },
    { id: "bounce", label: "Quique", value: "bounce" },
    { id: "elastic", label: "Elástico", value: "elastic" },
    { id: "hold", label: "Degrau", value: "hold" }
  ];

  const makeSvg = (tag, attrs = {}) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    return el;
  };

  Object.assign(BoardEditor, {
    _animMotionPathTrackId: null,
    _animOnionEnabled: false,
    _animOnionPrev: 2,
    _animOnionNext: 2,
    _animOnionStep: 0.25,
    _animCurveEditorOpen: false,
    _animCurvePreviewRaf: 0,

    /* ---------- Controles de trajetória (motionPath) ---------- */

    _getActiveMotionPathTrack() {
      const anim = this.getActiveTimelineAnimation?.();
      if (!anim) return null;
      if (this._animMotionPathTrackId) {
        const found = anim.tracks.find(t => t.id === this._animMotionPathTrackId && t.motionPath?.enabled);
        if (found) return found;
      }
      if (this._animSelectedKeys?.length) {
        const tid = this._animSelectedKeys[0].trackId;
        const found = anim.tracks.find(t => t.id === tid && t.motionPath?.enabled);
        if (found) {
          this._animMotionPathTrackId = found.id;
          return found;
        }
      }
      const any = anim.tracks.find(t => t.motionPath?.enabled);
      if (any) {
        this._animMotionPathTrackId = any.id;
        return any;
      }
      return null;
    },

    toggleTrackMotionPath(trackId) {
      const anim = this.getActiveTimelineAnimation?.();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk || trk.target?.kind !== "node" || !window.BoardAnimCore) return;
      if (trk.locked) {
        if (typeof showToast === "function") showToast("Desbloqueie a faixa para editar a trajetória.", "info");
        return;
      }
      this.pushHistory?.();
      if (!trk.motionPath) {
        const base = this._animFindBase?.("node", trk.target.id);
        trk.motionPath = window.BoardAnimCore.createMotionPath(base || { x: 0, y: 0, w: 120, h: 60 });
        this._animMotionPathTrackId = trk.id;
      } else {
        trk.motionPath.enabled = !trk.motionPath.enabled;
        this._animMotionPathTrackId = trk.motionPath.enabled ? trk.id : null;
      }
      this.scheduleSave?.();
      if (this._animPoseActive || trk.motionPath.enabled) this.seekAnimation(anim.id, this._animTime || 0);
      this.renderAnimTimeline?.();
      this.renderMotionPathOverlay();
    },

    toggleMotionPathOrient(trackId) {
      const anim = this.getActiveTimelineAnimation?.();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk?.motionPath || trk.locked) return;
      this.pushHistory?.();
      trk.motionPath.orientToPath = !trk.motionPath.orientToPath;
      this.scheduleSave?.();
      this.seekAnimation(anim.id, this._animTime || 0);
      this.renderAnimTimeline?.();
      this.renderMotionPathOverlay();
    },

    addPointToMotionPath(trackId) {
      const anim = this.getActiveTimelineAnimation?.();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk?.motionPath?.points?.length || trk.locked || !window.BoardAnimCore) return;
      const pts = trk.motionPath.points;
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const dx = (last.x - prev.x) * 0.5;
      const dy = (last.y - prev.y) * 0.5;
      this.pushHistory?.();
      window.BoardAnimCore.addMotionPathPoint(trk.motionPath, {
        x: last.x + (Math.abs(dx) < 20 ? 120 : dx),
        y: last.y + dy
      });
      this.scheduleSave?.();
      this.seekAnimation(anim.id, this._animTime || 0);
      this.renderMotionPathOverlay();
    },

    clearTrackMotionPath(trackId) {
      const anim = this.getActiveTimelineAnimation?.();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk?.motionPath || trk.locked) return;
      this.pushHistory?.();
      delete trk.motionPath;
      if (this._animMotionPathTrackId === trackId) this._animMotionPathTrackId = null;
      this.scheduleSave?.();
      this.seekAnimation(anim.id, this._animTime || 0);
      this.renderAnimTimeline?.();
      this.renderMotionPathOverlay();
    },

    _ensureMotionPathOverlayEl() {
      const world = document.getElementById("board-world");
      if (!world) return null;
      let svg = document.getElementById("board-anim-overlay");
      if (!svg) {
        svg = makeSvg("svg", { id: "board-anim-overlay", overflow: "visible", width: "1", height: "1" });
        world.appendChild(svg);
      }
      return svg;
    },

    _pathSvgD(pts) {
      if (!Array.isArray(pts) || pts.length < 2) return "";
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const c1 = a.c2 || a;
        const c2 = b.c1 || b;
        d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
      }
      return d;
    },

    _startMotionPathDrag(e, trk, kind, idx, handleKey = null) {
      if (e.button !== 0 || trk.locked) return;
      e.preventDefault();
      e.stopPropagation();
      const anim = this.getActiveTimelineAnimation?.();
      const pt = trk.motionPath.points[idx];
      if (!pt || !anim) return;

      const startWorld = this.screenToWorld(e.clientX, e.clientY);
      const origPt = {
        x: pt.x,
        y: pt.y,
        c1: pt.c1 ? { ...pt.c1 } : null,
        c2: pt.c2 ? { ...pt.c2 } : null
      };
      let pushed = false;

      const onMove = (ev) => {
        const cur = this.screenToWorld(ev.clientX, ev.clientY);
        const dx = cur.x - startWorld.x;
        const dy = cur.y - startWorld.y;
        if (!pushed && Math.hypot(dx, dy) < 1) return;
        if (!pushed) {
          this.pushHistory?.();
          pushed = true;
        }
        if (kind === "anchor") {
          pt.x = round1(origPt.x + dx);
          pt.y = round1(origPt.y + dy);
          if (origPt.c1) pt.c1 = { x: round1(origPt.c1.x + dx), y: round1(origPt.c1.y + dy) };
          if (origPt.c2) pt.c2 = { x: round1(origPt.c2.x + dx), y: round1(origPt.c2.y + dy) };
        } else if (kind === "handle" && handleKey) {
          const baseH = origPt[handleKey] || { x: origPt.x, y: origPt.y };
          const nx = round1(baseH.x + dx);
          const ny = round1(baseH.y + dy);
          pt[handleKey] = { x: nx, y: ny };
          if (ev.shiftKey) {
            const other = handleKey === "c1" ? "c2" : "c1";
            if (pt[other]) {
              pt[other] = { x: round1(2 * pt.x - nx), y: round1(2 * pt.y - ny) };
            }
          }
        }
        this.scheduleSave?.();
        this.seekAnimation(anim.id, this._animTime || 0);
        this.renderMotionPathOverlay();
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },

    renderMotionPathOverlay() {
      const svg = document.getElementById("board-anim-overlay");
      if (!this._animTimelineOpen || !this.board) {
        if (svg) svg.innerHTML = "";
        return;
      }
      const trk = this._getActiveMotionPathTrack();
      if (!trk?.motionPath?.enabled || !Array.isArray(trk.motionPath.points) || trk.motionPath.points.length < 2) {
        if (svg) svg.innerHTML = "";
        return;
      }
      const host = this._ensureMotionPathOverlayEl();
      if (!host) return;
      host.innerHTML = "";

      const pts = trk.motionPath.points;
      const d = this._pathSvgD(pts);

      // Caminho principal (duplo clique adiciona ponto)
      const pathEl = makeSvg("path", { d, class: "bamp-path", fill: "none" });
      pathEl.addEventListener("pointerdown", (e) => e.stopPropagation());
      pathEl.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (trk.locked || !window.BoardAnimCore) return;
        const wp = this.screenToWorld(e.clientX, e.clientY);
        // Descobre o segmento mais próximo
        let bestIdx = pts.length - 2;
        let bestDist = Infinity;
        for (let i = 0; i < pts.length - 1; i++) {
          const mid = window.BoardAnimCore.evalMotionPath(
            { enabled: true, points: [pts[i], pts[i + 1]] },
            0.5
          );
          if (!mid) continue;
          const dist = Math.hypot(mid.x - wp.x, mid.y - wp.y);
          if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        }
        this.pushHistory?.();
        window.BoardAnimCore.addMotionPathPoint(trk.motionPath, { x: wp.x, y: wp.y }, bestIdx);
        this.scheduleSave?.();
        const anim = this.getActiveTimelineAnimation?.();
        if (anim) this.seekAnimation(anim.id, this._animTime || 0);
        this.renderMotionPathOverlay();
      });
      host.appendChild(pathEl);

      // Pontinhos de direção/tempo ao longo da curva
      if (window.BoardAnimCore) {
        const samples = Math.max(6, (pts.length - 1) * 5);
        for (let i = 1; i < samples; i++) {
          const mp = window.BoardAnimCore.evalMotionPath(trk.motionPath, i / samples);
          if (!mp) continue;
          host.appendChild(makeSvg("circle", { cx: mp.x, cy: mp.y, r: "2.4", class: "bamp-tick" }));
        }
      }

      // Alças de controle e âncoras
      pts.forEach((pt, idx) => {
        for (const hKey of ["c1", "c2"]) {
          const h = pt[hKey];
          if (!h) continue;
          if (hKey === "c1" && idx === 0) continue;
          if (hKey === "c2" && idx === pts.length - 1) continue;
          host.appendChild(makeSvg("line", { x1: pt.x, y1: pt.y, x2: h.x, y2: h.y, class: "bamp-stem" }));
          const hEl = makeSvg("circle", { cx: h.x, cy: h.y, r: "5", class: "bamp-handle" });
          hEl.addEventListener("pointerdown", (e) => this._startMotionPathDrag(e, trk, "handle", idx, hKey));
          host.appendChild(hEl);
        }
        const aEl = makeSvg("circle", {
          cx: pt.x,
          cy: pt.y,
          r: idx === 0 || idx === pts.length - 1 ? "7" : "6",
          class: `bamp-anchor${idx === 0 ? " is-start" : ""}${idx === pts.length - 1 ? " is-end" : ""}`
        });
        aEl.addEventListener("pointerdown", (e) => this._startMotionPathDrag(e, trk, "anchor", idx));
        aEl.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (trk.locked || !window.BoardAnimCore) return;
          if (pts.length <= 2) {
            if (typeof showToast === "function") showToast("A trajetória precisa de pelo menos 2 pontos.", "info");
            return;
          }
          this.pushHistory?.();
          window.BoardAnimCore.removeMotionPathPoint(trk.motionPath, idx);
          this.scheduleSave?.();
          const anim = this.getActiveTimelineAnimation?.();
          if (anim) this.seekAnimation(anim.id, this._animTime || 0);
          this.renderMotionPathOverlay();
        });
        host.appendChild(aEl);
      });
    },

    /* ---------- Onion Skin ---------- */

    toggleAnimOnion() {
      this._animOnionEnabled = !this._animOnionEnabled;
      this.renderAnimTimeline?.();
      this.renderOnionSkin();
    },

    setAnimOnionOption(field, value) {
      const n = Number(value);
      if (field === "prev") this._animOnionPrev = clamp(Math.round(Number.isFinite(n) ? n : 2), 0, 5);
      else if (field === "next") this._animOnionNext = clamp(Math.round(Number.isFinite(n) ? n : 2), 0, 5);
      else if (field === "step") this._animOnionStep = clamp(Number.isFinite(n) && n > 0 ? n : 0.25, 0.02, 2);
      this.renderOnionSkin();
    },

    _ensureOnionEl() {
      const world = document.getElementById("board-world");
      if (!world) return null;
      let host = document.getElementById("board-anim-onion");
      if (!host) {
        host = document.createElement("div");
        host.id = "board-anim-onion";
        host.setAttribute("aria-hidden", "true");
        world.insertBefore(host, world.firstChild);
      }
      return host;
    },

    clearOnionSkin() {
      const host = document.getElementById("board-anim-onion");
      if (host) host.innerHTML = "";
    },

    renderOnionSkin() {
      if (!this._animOnionEnabled || !this._animTimelineOpen || !this.board || !window.BoardAnimCore) {
        this.clearOnionSkin();
        return;
      }
      const anim = this.getActiveTimelineAnimation?.();
      if (!anim) { this.clearOnionSkin(); return; }
      const host = this._ensureOnionEl();
      if (!host) return;
      host.innerHTML = "";

      const baseNodes = new Map((this.board.nodes || []).map(n => [n.id, n]));
      const tNow = this._animTime || 0;
      const step = Math.max(0.02, Number(this._animOnionStep) || 0.25);
      const dur = Math.max(0.1, anim.duration || 4);

      const drawGhosts = (dir, count) => {
        for (let k = 1; k <= count; k++) {
          const gt = tNow + dir * k * step;
          if (gt < -1e-4 || gt > dur + 1e-4) continue;
          const pose = window.BoardAnimCore.poseAtTime(this.board, anim, clamp(gt, 0, dur));
          const alpha = Number((0.36 / k).toFixed(3));
          for (const [id, np] of pose.nodes) {
            const base = baseNodes.get(id);
            if (!base) continue;
            const x = np.x ?? base.x ?? 0;
            const y = np.y ?? base.y ?? 0;
            const w = np.w ?? base.w ?? 100;
            const h = np.h ?? base.h ?? 60;
            const angle = np.angle ?? base.angle ?? 0;
            const sx = np.scaleX ?? 1;
            const sy = np.scaleY ?? 1;
            const ghost = document.createElement("div");
            ghost.className = `ba-onion-ghost ${dir < 0 ? "is-prev" : "is-next"}`;
            ghost.style.left = `${x}px`;
            ghost.style.top = `${y}px`;
            ghost.style.width = `${w}px`;
            ghost.style.height = `${h}px`;
            ghost.style.opacity = String(alpha);
            if (angle) ghost.style.rotate = `${angle}deg`;
            if (sx !== 1 || sy !== 1) ghost.style.scale = `${sx} ${sy}`;
            if (base.type === "ellipse") ghost.style.borderRadius = "999px";
            else if (base.type === "diamond") ghost.style.clipPath = "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)";
            host.appendChild(ghost);
          }
        }
      };

      drawGhosts(-1, this._animOnionPrev || 0);
      drawGhosts(1, this._animOnionNext || 0);
    },

    renderAnimStageOverlays() {
      this.renderMotionPathOverlay();
      this.renderOnionSkin();
    },

    clearAnimStageOverlays() {
      const svg = document.getElementById("board-anim-overlay");
      if (svg) svg.innerHTML = "";
      this.clearOnionSkin();
    },

    /* ---------- Editor de curvas Bézier (expansível na linha do tempo) ---------- */

    toggleAnimCurveEditor() {
      this._animCurveEditorOpen = !this._animCurveEditorOpen;
      if (!this._animCurveEditorOpen) this._stopCurvePreviewDot();
      this.renderAnimTimeline?.();
    },

    _getSelectedEaseSpec(anim) {
      if (this._animSelectedKeys?.length && anim) {
        const s0 = this._animSelectedKeys[0];
        const t0 = anim.tracks.find(tr => tr.id === s0.trackId);
        const k0 = t0?.keys?.find(k => k.prop === s0.prop && Math.abs(k.t - s0.t) <= EPS);
        if (k0?.ease !== undefined) return k0.ease;
      }
      return "smooth";
    },

    _applySelectedKeysCubic(easeSpec) {
      const anim = this.getActiveTimelineAnimation?.();
      if (!anim || !this._animSelectedKeys?.length) return;
      for (const s of this._animSelectedKeys) {
        const trk = anim.tracks.find(tr => tr.id === s.trackId && !tr.locked);
        const k = trk?.keys?.find(item => item.prop === s.prop && Math.abs(item.t - s.t) <= EPS);
        if (k) k.ease = Array.isArray(easeSpec) ? [...easeSpec] : easeSpec;
      }
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime || 0);
    },

    _buildCurvePathD(easeSpec) {
      const W = 180, H = 120;
      if (Array.isArray(easeSpec) && easeSpec.length === 4) {
        const [x1, y1, x2, y2] = easeSpec;
        return `M 0 ${H} C ${(x1 * W).toFixed(1)} ${((1 - y1) * H).toFixed(1)}, ${(x2 * W).toFixed(1)} ${((1 - y2) * H).toFixed(1)}, ${W} 0`;
      }
      if (!window.BoardAnimCore) return `M 0 ${H} L ${W} 0`;
      const steps = 48;
      let d = "";
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const v = window.BoardAnimCore.ease(easeSpec, u);
        const x = (u * W).toFixed(1);
        const y = ((1 - v) * H).toFixed(1);
        d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
      }
      return d;
    },

    renderCurveEditorHtml(anim) {
      if (!this._animCurveEditorOpen) return "";
      const easeSpec = this._getSelectedEaseSpec(anim);
      const bz = window.BoardAnimCore
        ? window.BoardAnimCore.cubicBezierFromEase(easeSpec)
        : [0.42, 0, 0.58, 1];
      const [x1, y1, x2, y2] = bz;
      const W = 180, H = 120;
      const p1x = (x1 * W).toFixed(1), p1y = ((1 - y1) * H).toFixed(1);
      const p2x = (x2 * W).toFixed(1), p2y = ((1 - y2) * H).toFixed(1);
      const d = this._buildCurvePathD(easeSpec);
      const hasSel = this._animSelectedKeys?.length > 0;
      const specKey = Array.isArray(easeSpec) ? easeSpec.join(",") : String(easeSpec);

      return `
        <div class="bat-curve-drawer" data-curve-drawer>
          <div class="bat-curve-graph-wrap">
            <svg class="bat-curve-svg" viewBox="-24 -28 228 176" aria-label="Editor de curva Bézier">
              <rect x="0" y="0" width="${W}" height="${H}" class="bat-curve-box" />
              <line x1="0" y1="60" x2="${W}" y2="60" class="bat-curve-grid" />
              <line x1="90" y1="0" x2="90" y2="${H}" class="bat-curve-grid" />
              <line x1="0" y1="${H}" x2="${W}" y2="0" class="bat-curve-linear" />
              <line data-stem-1 x1="0" y1="${H}" x2="${p1x}" y2="${p1y}" class="bat-curve-stem" />
              <line data-stem-2 x1="${W}" y1="0" x2="${p2x}" y2="${p2y}" class="bat-curve-stem" />
              <path data-curve-path d="${d}" class="bat-curve-line" fill="none" />
              <circle cx="0" cy="${H}" r="3.5" class="bat-curve-end" />
              <circle cx="${W}" cy="0" r="3.5" class="bat-curve-end" />
              <circle data-handle="1" cx="${p1x}" cy="${p1y}" r="6.5" class="bat-curve-handle" />
              <circle data-handle="2" cx="${p2x}" cy="${p2y}" r="6.5" class="bat-curve-handle" />
            </svg>
            <div class="bat-curve-preview" title="Prévia ao vivo da curva">
              <div class="bat-curve-dot" data-curve-dot></div>
            </div>
          </div>
          <div class="bat-curve-controls">
            <div class="bat-curve-hint">${hasSel ? "Alças aplicam a curva aos quadros selecionados." : "Selecione um quadro-chave na linha do tempo para aplicar."}</div>
            <div class="bat-curve-inputs">
              <label><span>x1</span><input type="number" step="0.02" min="0" max="1" value="${round2(x1)}" data-bz="0"></label>
              <label><span>y1</span><input type="number" step="0.05" min="-0.6" max="1.6" value="${round2(y1)}" data-bz="1"></label>
              <label><span>x2</span><input type="number" step="0.02" min="0" max="1" value="${round2(x2)}" data-bz="2"></label>
              <label><span>y2</span><input type="number" step="0.05" min="-0.6" max="1.6" value="${round2(y2)}" data-bz="3"></label>
            </div>
            <div class="bat-curve-chips">
              ${CURVE_PRESETS.map(p => {
                const pKey = Array.isArray(p.value) ? p.value.join(",") : p.value;
                return `<button type="button" class="bat-curve-chip${pKey === specKey ? " is-active" : ""}" data-curve-preset="${esc(p.id)}">${esc(p.label)}</button>`;
              }).join("")}
            </div>
          </div>
        </div>
      `;
    },

    _stopCurvePreviewDot() {
      if (this._animCurvePreviewRaf) {
        cancelAnimationFrame(this._animCurvePreviewRaf);
        this._animCurvePreviewRaf = 0;
      }
    },

    _startCurvePreviewDot(container, easeSpec) {
      this._stopCurvePreviewDot();
      const dot = container?.querySelector("[data-curve-dot]");
      if (!dot || !window.BoardAnimCore) return;
      const start = performance.now();
      const period = 1400;
      const tick = (ts) => {
        if (!this._animTimelineOpen || !this._animCurveEditorOpen || !dot.isConnected) {
          this._animCurvePreviewRaf = 0;
          return;
        }
        const raw = ((ts - start) % period) / period;
        const u = clamp(raw / 0.72, 0, 1);
        const v = window.BoardAnimCore.ease(easeSpec, u);
        dot.style.left = `calc(${(clamp(v, -0.25, 1.25) * 100).toFixed(1)}% - 6px)`;
        this._animCurvePreviewRaf = requestAnimationFrame(tick);
      };
      this._animCurvePreviewRaf = requestAnimationFrame(tick);
    },

    bindCurveEditorEvents(container, anim) {
      this._stopCurvePreviewDot();
      const drawer = container?.querySelector("[data-curve-drawer]");
      if (!drawer) return;
      const svg = drawer.querySelector(".bat-curve-svg");
      const pathEl = drawer.querySelector("[data-curve-path]");
      const stem1 = drawer.querySelector("[data-stem-1]");
      const stem2 = drawer.querySelector("[data-stem-2]");
      const h1 = drawer.querySelector('[data-handle="1"]');
      const h2 = drawer.querySelector('[data-handle="2"]');
      const inputs = [...drawer.querySelectorAll("input[data-bz]")];
      const W = 180, H = 120;

      let activeSpec = this._getSelectedEaseSpec(anim);
      const syncVisual = (spec) => {
        activeSpec = spec;
        const bz = window.BoardAnimCore ? window.BoardAnimCore.cubicBezierFromEase(spec) : [0.42, 0, 0.58, 1];
        const [x1, y1, x2, y2] = bz;
        const p1x = (x1 * W).toFixed(1), p1y = ((1 - y1) * H).toFixed(1);
        const p2x = (x2 * W).toFixed(1), p2y = ((1 - y2) * H).toFixed(1);
        if (pathEl) pathEl.setAttribute("d", this._buildCurvePathD(spec));
        if (stem1) { stem1.setAttribute("x2", p1x); stem1.setAttribute("y2", p1y); }
        if (stem2) { stem2.setAttribute("x2", p2x); stem2.setAttribute("y2", p2y); }
        if (h1) { h1.setAttribute("cx", p1x); h1.setAttribute("cy", p1y); }
        if (h2) { h2.setAttribute("cx", p2x); h2.setAttribute("cy", p2y); }
        inputs.forEach((inp, i) => { inp.value = String(round2(bz[i])); });
        this._startCurvePreviewDot(drawer, spec);
      };

      const startDrag = (handleIdx, e) => {
        if (e.button !== 0 || !svg) return;
        e.preventDefault();
        e.stopPropagation();
        const bz = window.BoardAnimCore ? window.BoardAnimCore.cubicBezierFromEase(activeSpec) : [0.42, 0, 0.58, 1];
        let pushed = false;
        const onMove = (ev) => {
          const rect = svg.getBoundingClientRect();
          const vbX = -24 + ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 228;
          const vbY = -28 + ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 176;
          const nx = round2(clamp(vbX / W, 0, 1));
          const ny = round2(clamp(1 - vbY / H, -0.6, 1.6));
          if (!pushed) {
            this.pushHistory?.();
            pushed = true;
          }
          if (handleIdx === 1) { bz[0] = nx; bz[1] = ny; }
          else { bz[2] = nx; bz[3] = ny; }
          syncVisual([...bz]);
          this._applySelectedKeysCubic([...bz]);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      };

      h1?.addEventListener("pointerdown", (e) => startDrag(1, e));
      h2?.addEventListener("pointerdown", (e) => startDrag(2, e));

      inputs.forEach(inp => {
        inp.addEventListener("change", () => {
          const bz = window.BoardAnimCore ? window.BoardAnimCore.cubicBezierFromEase(activeSpec) : [0.42, 0, 0.58, 1];
          const idx = Number(inp.dataset.bz);
          const v = Number(inp.value);
          if (!Number.isFinite(v)) return;
          bz[idx] = round2(idx === 0 || idx === 2 ? clamp(v, 0, 1) : clamp(v, -0.6, 1.6));
          this.pushHistory?.();
          syncVisual([...bz]);
          this._applySelectedKeysCubic([...bz]);
        });
      });

      drawer.querySelectorAll("[data-curve-preset]").forEach(btn => {
        btn.addEventListener("click", () => {
          const p = CURVE_PRESETS.find(item => item.id === btn.dataset.curvePreset);
          if (!p) return;
          const val = Array.isArray(p.value) ? [...p.value] : p.value;
          this.pushHistory?.();
          this._applySelectedKeysCubic(val);
          this.renderAnimTimeline?.();
        });
      });

      this._startCurvePreviewDot(drawer, activeSpec);
    }
  });
})();
