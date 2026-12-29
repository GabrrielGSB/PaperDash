/* Aplicação visual não destrutiva e loop único rAF para animações da Lousa (Etapa 1).
 * Nunca modifica coordenadas/estilos salvos em `this.board`: ao parar, restaura tudo idêntico ao repouso.
 */
(() => {
  if (typeof BoardEditor === "undefined") return;

  // Quanto falta para medir é o que mais pesava: perguntar o comprimento de um traço obriga o navegador a refazer as contas da
  // página. Cada caminho é medido uma vez, e de novo só se o desenho dele mudar
  const lengths = new WeakMap(); // elemento → { shape, len }
  const lineLength = (el) => {
    if (el.tagName === "line") return Math.hypot(el.getAttribute("x2") - el.getAttribute("x1"), el.getAttribute("y2") - el.getAttribute("y1"));
    const shape = el.getAttribute("d") || el.getAttribute("points") || "", had = lengths.get(el);
    if (had && had.shape === shape) return had.len;
    let len = 0;
    try { len = el.getTotalLength(); } catch (_) { len = 0; }
    lengths.set(el, { shape, len });
    return len;
  };

  // Anota o que a pose muda em um elemento; flush() leva à página só quem mudou. O valor não vai para o estilo: a cada mudança
  // nele, o navegador confere todas as regras do app de novo. Vai em uma animação parada no fim, que pula essa parte
  const changed = new Set();
  const put = (el, prop, value) => {
    const had = el._pose ||= {};
    if (had[prop] === value) return;
    had[prop] = value;
    changed.add(el);
  };
  // `plain`: no próprio estilo. A exportação copia os elementos, e a cópia não leva a animação
  const flush = (plain) => {
    for (const el of changed) {
      const pose = el._pose || {};
      if (plain || typeof el.animate !== "function") {
        dropFlight(el);
        for (const prop in pose) el.style[prop] = pose[prop];
        continue;
      }
      const frame = {};
      let some = false;
      for (const prop in pose) if (pose[prop] !== "") { frame[prop] = pose[prop]; some = true; }
      if (!some) dropFlight(el);
      else if (el._flight) el._flight.effect.setKeyframes(frame);
      else {
        el._flight = el.animate(frame, { duration: 1000, fill: "both" });
        el._flight.pause();
        el._flight.currentTime = 1000;
      }
    }
    changed.clear();
  };
  const dropFlight = (el) => {
    el._flight?.cancel();
    el._flight = null;
  };
  // Medidas e origem ficam no estilo mesmo
  const setStyle = (el, prop, value) => { if (el.style[prop] !== value) el.style[prop] = value; };

  const setDashProgress = (el, drawProgress, flowOffset, { dashArray } = {}) => {
    if (!el || typeof el.getTotalLength !== "function") return;
    if (drawProgress === undefined && flowOffset === undefined) return;
    const attrDash = el.getAttribute("stroke-dasharray");
    const hasCustomDash = !!(attrDash && attrDash !== "none");
    if (drawProgress !== undefined) {
      const len = lineLength(el);
      if (!Number.isFinite(len) || len <= 0) return;
      const clamped = Math.max(0, Math.min(1, drawProgress));
      if (clamped <= 0.001) {
        put(el, "strokeDasharray", `${len}`);
        put(el, "strokeDashoffset", `${len}`);
        put(el, "visibility", "hidden");
      } else if (flowOffset !== undefined && clamped >= 0.999) {
        put(el, "visibility", "");
        put(el, "strokeDasharray", hasCustomDash ? "" : dashArray || "12 8");
        put(el, "strokeDashoffset", `${flowOffset}`);
      } else {
        put(el, "visibility", "");
        put(el, "strokeDasharray", `${len}`);
        put(el, "strokeDashoffset", `${len * (1 - clamped)}`);
      }
    } else {
      put(el, "visibility", "");
      if (!hasCustomDash) put(el, "strokeDasharray", dashArray || "12 8");
      put(el, "strokeDashoffset", `${flowOffset}`);
    }
  };

  // As linhas de um traço ou desenho que a animação pinta aos poucos
  const parts = new WeakMap(); // elemento → { selector, list }
  const partsOf = (el, selector) => {
    const had = parts.get(el);
    if (had && had.selector === selector) return had.list;
    const list = [...el.querySelectorAll(selector)];
    parts.set(el, { selector, list });
    return list;
  };
  const STROKE_PARTS = ":is(path, polyline, line):not([stroke=transparent])";
  const CAD_PARTS = ":is(path, polyline, line, circle, ellipse, rect):not([stroke=transparent])";

  const setGroupStrokeProgress = (groupEl, drawProgress, flowOffset, selector) => {
    if (!groupEl || (drawProgress === undefined && flowOffset === undefined)) return;
    const segs = partsOf(groupEl, selector);
    if (drawProgress === undefined) {
      for (const p of segs) setDashProgress(p, undefined, flowOffset);
      return;
    }
    let totalLen = 0;
    for (const el of segs) totalLen += lineLength(el) || 0;
    if (!(totalLen > 0)) return;
    const targetLen = Math.max(0, Math.min(1, drawProgress)) * totalLen;
    let acc = 0;
    for (const el of segs) {
      const len = lineLength(el);
      if (!(len > 0)) continue;
      setDashProgress(el, Math.max(0, Math.min(1, (targetLen - acc) / len)), flowOffset);
      acc += len;
    }
  };

  // O bloco como ele está guardado
  const restNode = (el, base) => {
    el._pose = null;
    changed.delete(el);
    dropFlight(el);
    for (const prop of ["translate", "scale", "transform", "opacity", "filter"]) el.style[prop] = "";
    el.style.rotate = base?.angle ? `${base.angle}deg` : "";
    el.style.width = base?.w !== undefined ? `${base.w}px` : "";
    el.style.height = base?.h !== undefined ? `${base.h}px` : "";
  };

  // Ordem CSS Transforms Level 2: translate -> rotate -> scale (bate exatamente com resolveNodePort)
  const poseNode = (el, base, np) => {
    const dx = np.x !== undefined ? np.x - (base.x || 0) : 0;
    const dy = np.y !== undefined ? np.y - (base.y || 0) : 0;
    const sx = np.scaleX ?? 1;
    const sy = np.scaleY ?? 1;
    put(el, "translate", (dx !== 0 || dy !== 0) ? `${dx}px ${dy}px` : "");
    if (np.angle !== undefined) put(el, "rotate", `${np.angle}deg`);
    put(el, "scale", (sx !== 1 || sy !== 1) ? `${sx} ${sy}` : "");
    setStyle(el, "width", np.w !== undefined ? `${np.w}px` : (base.w !== undefined ? `${base.w}px` : ""));
    setStyle(el, "height", np.h !== undefined ? `${np.h}px` : (base.h !== undefined ? `${base.h}px` : ""));
    put(el, "opacity", np.opacity !== undefined ? String(np.opacity) : "");
    put(el, "filter", np.blur ? `blur(${np.blur}px)` : "");
  };

  // busy: a animação está tocando, e ninguém clica nas setas: a área invisível de clique delas fica parada
  const poseArrow = (host, ap, busy) => {
    for (const el of partsOf(host, "[data-arrow-id]")) {
      if (busy && el.getAttribute("stroke") === "transparent") continue;
      const isHead = el.tagName === "polygon" || el.hasAttribute("data-arrow-head");
      if (isHead) {
        if (ap.drawProgress !== undefined && ap.drawProgress < 0.9) put(el, "opacity", "0");
        else if (ap.opacity !== undefined) put(el, "opacity", String(ap.opacity));
        else if (ap.drawProgress !== undefined) put(el, "opacity", "1");
        continue;
      }
      if (ap.opacity !== undefined) put(el, "opacity", String(ap.opacity));
      if (el.tagName === "line") for (const end of ["x1", "y1", "x2", "y2"]) if (ap[end] !== undefined && Number(el.getAttribute(end)) !== ap[end]) el.setAttribute(end, ap[end]);
      if ((el.tagName === "line" || el.tagName === "path" || el.tagName === "polyline") && el.getAttribute("stroke") !== "transparent") {
        if (ap.width !== undefined) el.setAttribute("stroke-width", ap.width);
        if (ap.color !== undefined) el.setAttribute("stroke", ap.color);
        if (ap.drawProgress !== undefined) {
          if (el.hasAttribute("marker-end") && !el.dataset.animMarkerEnd) el.dataset.animMarkerEnd = el.getAttribute("marker-end");
          if (el.dataset.animMarkerEnd) {
            const head = ap.drawProgress < 0.9 ? "none" : el.dataset.animMarkerEnd;
            if (el.getAttribute("marker-end") !== head) el.setAttribute("marker-end", head);
          }
        }
        setDashProgress(el, ap.drawProgress, ap.flowOffset);
      }
    }
  };

  // Traço livre ou desenho técnico
  const poseDrawing = (g, p, selector) => {
    if (!g) return;
    const turns = [];
    if (p.dx || p.dy) turns.push(`translate(${p.dx || 0}px, ${p.dy || 0}px)`);
    if (p.angle) turns.push(`rotate(${p.angle}deg)`);
    if (p.scale && p.scale !== 1) turns.push(`scale(${p.scale})`);
    if (turns.length) {
      setStyle(g, "transformBox", "fill-box");
      setStyle(g, "transformOrigin", "center");
    }
    put(g, "transform", turns.join(" "));
    if (p.opacity !== undefined) put(g, "opacity", String(p.opacity));
    setGroupStrokeProgress(g, p.drawProgress, p.flowOffset, selector);
  };

  const POSE_KEYS = { node: "nodes", arrow: "arrows", stroke: "strokes", cad: "cadShapes" };
  const GUESTS_MAX = 300; // convidados na página ao mesmo tempo

  Object.assign(BoardEditor, {
    _animPlaying: false,
    _animId: null,
    _animTime: 0,
    _animElapsed: 0,
    _animRaf: 0,
    _animLastTs: 0,
    _animPoseActive: false,
    _animSavedViewport: null,
    _animPose: null, // a pose na tela agora
    _animTouchedNodes: new Set(),
    _animGuests: new Map(), // "tipo:id" → [tipo, id] de quem está na página por causa da animação; ver callAnimGuests()
    _animTouchedSvg: false,
    _animTouchedPieces: new Map(), // setas, traços e desenhos mudados pela animação: serão refeitos no fim
    _animTickMs: 0,
    _animAvgTickMs: 0,
    _animBoundVis: false,
    _presentAnim: null,

    // Volta a escrever tudo na próxima pose, do jeito que a hora pede
    restartPose() {
      for (const kind in POSE_KEYS) for (const { el } of this._live?.[kind].values() || []) for (const one of [el, ...el.querySelectorAll("*")]) if (one._pose) { dropFlight(one); one._pose = null; }
    },

    _getAnimNodeEl(id) {
      return this.liveEl("node", id); // null: fora da vista
    },

    shouldReduceBoardMotion() {
      if (this.boardAnimationsEnabled === false) return true;
      return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    },

    bindAnimVisibilityOnce() {
      if (this._animBoundVis || typeof document === "undefined") return;
      this._animBoundVis = true;
      document.addEventListener("visibilitychange", () => {
        if (document.hidden && this._animPlaying) {
          cancelAnimationFrame(this._animRaf);
          this._animRaf = 0;
          this._animLastTs = 0;
        } else if (!document.hidden && this._animPlaying && !this._animRaf) {
          this._animLastTs = performance.now();
          this._animRaf = requestAnimationFrame((ts) => this._stepAnimationFrame(ts));
        }
      });
    },

    getAnimations() {
      if (!this.board) return [];
      if (!Array.isArray(this.board.animations)) this.board.animations = [];
      return this.board.animations;
    },

    getAnimation(id) {
      return this.getAnimations().find(a => a.id === id) || null;
    },

    addAnimation(spec = {}) {
      if (!this.board || !window.BoardAnimCore) return null;
      const anim = window.BoardAnimCore.createAnimation(spec);
      this.getAnimations().push(anim);
      this.scheduleSave?.();
      return anim.id;
    },

    removeAnimation(id) {
      if (!this.board) return false;
      if (this._animId === id) this.stopAnimation();
      const list = this.getAnimations();
      const idx = list.findIndex(a => a.id === id);
      if (idx < 0) return false;
      list.splice(idx, 1);
      this.scheduleSave?.();
      return true;
    },

    // A pose de um elemento que está na página
    poseLive(kind, id, el, p) {
      if (kind === "node") {
        const base = window.BoardAnimCore.indexOf(this.board).nodes.get(id);
        if (!base) return;
        poseNode(el, base, p);
        this._animTouchedNodes.add(id);
        return;
      }
      this._animTouchedSvg = true;
      if (!this._animTouchedPieces.has(`${kind}:${id}`)) this._animTouchedPieces.set(`${kind}:${id}`, [kind, id]);
      el.classList.add("is-posed");
      if (kind === "arrow") poseArrow(el, p, this.isAnimRunning());
      else if (kind === "stroke") poseDrawing(partsOf(el, "[data-stroke-id]")[0], p, STROKE_PARTS);
      else poseDrawing(partsOf(el, "[data-cad-id]")[0], p, CAD_PARTS);
    },

    // Elementos que acabaram de ser postos na página, ou de volta ao lugar guardado, no meio de uma animação: [{ kind, id, el }]
    poseFresh(list) {
      const pose = this._animPose;
      if (!pose || !this._animPoseActive) return;
      for (const { kind, id, el } of list) {
        const p = pose[POSE_KEYS[kind]].get(id);
        if (!p) continue;
        el._pose = null;
        this.poseLive(kind, id, el, p);
      }
      flush(!!this._hold);
    },

    // Onde a pose põe um elemento, a partir da ficha dele: [x0, y0, x1, y1]
    posedBox(e, p) {
      if (e.kind === "arrow") {
        const { x1 = e.item.x1, y1 = e.item.y1, x2 = e.item.x2, y2 = e.item.y2 } = p, pad = 20;
        return [Math.min(x1, x2) - pad, Math.min(y1, y2) - pad, Math.max(x1, x2) + pad, Math.max(y1, y2) + pad];
      }
      const node = e.kind === "node", dx = node ? (p.x ?? e.item.x) - e.item.x : p.dx || 0, dy = node ? (p.y ?? e.item.y) - e.item.y : p.dy || 0;
      const grow = Math.max(1, Math.abs(p.scaleX ?? p.scale ?? 1), Math.abs(p.scaleY ?? p.scale ?? 1), (p.w ?? 0) / (e.item.w || 1), (p.h ?? 0) / (e.item.h || 1)) - 1, gx = (e.x1 - e.x0) * grow, gy = (e.y1 - e.y0) * grow;
      return [e.x0 + dx - gx, e.y0 + dy - gy, e.x1 + dx + gx, e.y1 + dy + gy];
    },

    // Quem a animação traz para dentro da vista, com o lugar guardado fora dela, e, na visão de longe, todos os que ela mexe à
    // vista: entram na página como convidados, até a pose acabar
    callAnimGuests(pose) {
      const live = this._live, guests = this._animGuests, far = this.isFar(), h = this._hold?.box;
      if (!live || guests.size >= GUESTS_MAX) return;
      const [x0, y0, x1, y1] = h ? [h.minX, h.minY, h.maxX, h.maxY] : this.viewBox(far ? 0 : this.VIEW_PAD), fresh = [];
      for (const kind in POSE_KEYS) for (const [id, p] of pose[POSE_KEYS[kind]]) {
        if (guests.size >= GUESTS_MAX) break;
        if (guests.has(`${kind}:${id}`)) continue;
        const e = this.entryOf(kind, id);
        if (!e || (!far && e.x0 <= x1 && e.x1 >= x0 && e.y0 <= y1 && e.y1 >= y0) || this.isHidden(e.item)) continue; // o lugar guardado já está à vista
        const box = this.posedBox(e, p);
        if (!(box[0] <= x1 && box[2] >= x0 && box[1] <= y1 && box[3] >= y0)) continue;
        guests.set(`${kind}:${id}`, [kind, id]);
        fresh.push(e);
      }
      if (!fresh.length) return;
      this._depth = this.depthReader();
      this.withCppPass(() => this.paintEntries(live, fresh));
      this._depth = null;
      if (far) this.farTouched(fresh.map(e => [e.x0, e.y0, e.x1, e.y1])); // saem da pintura
    },

    applyAnimationPose(pose) {
      if (!pose || !this.board) return;
      this._animPoseActive = true;

      // Câmera primeiro (temporária, restaurada em clearAnimationPose): é ela que diz quem está à vista
      if (pose.camera && this.board.viewport) {
        if (!this._animSavedViewport) this._animSavedViewport = { ...this.board.viewport };
        if (pose.camera.panX !== undefined) this.board.viewport.panX = pose.camera.panX;
        if (pose.camera.panY !== undefined) this.board.viewport.panY = pose.camera.panY;
        if (pose.camera.zoom !== undefined) this.board.viewport.zoom = pose.camera.zoom;
        this.applyViewportTransform?.();
      }

      this.followPoseJoints(pose);
      this._animPose = pose;
      // Blocos que a pose anterior mexia e esta não (sem alterar `board.nodes`)
      const baseNodes = window.BoardAnimCore.indexOf(this.board).nodes;
      for (const id of this._animTouchedNodes) {
        if (pose.nodes.has(id)) continue;
        const el = this._getAnimNodeEl(id);
        if (el) restNode(el, baseNodes.get(id));
        this._animTouchedNodes.delete(id);
      }
      this.callAnimGuests(pose);

      // Um traço em imagem (motor/board-ink.js) volta a ser desenho para se mexer
      const inks = this._live ? [...pose.strokes.keys()].filter(id => this._live.stroke.get(id)?.ink).map(id => this.entryOf("stroke", id)).filter(Boolean) : [];
      if (inks.length) {
        for (const e of inks) this.staleLive("stroke", e.id);
        this._depth = this.depthReader();
        this.paintEntries(this._live, inks);
        this._depth = null;
      }

      // Só quem está na página. Primeiro as medidas de todos, depois as mudanças: misturar as duas coisas faz o navegador refazer
      // as contas da página a cada elemento
      const live = this._live, todo = [];
      for (const kind in POSE_KEYS) {
        const map = pose[POSE_KEYS[kind]], here = live?.[kind];
        if (!here || !map.size) continue;
        if (map.size <= here.size) { for (const [id, p] of map) { const one = here.get(id); if (one) todo.push([kind, id, one.el, p]); } }
        else for (const one of here.values()) { const p = map.get(one.id); if (p) todo.push([kind, one.id, one.el, p]); }
      }
      for (const [kind, , el, p] of todo) {
        if (kind === "node" || p.drawProgress === undefined) continue;
        for (const line of partsOf(kind === "arrow" ? el : partsOf(el, `[data-${kind}-id]`)[0] || el, kind === "arrow" ? "[data-arrow-id]" : kind === "stroke" ? STROKE_PARTS : CAD_PARTS)) if (typeof line.getTotalLength === "function") lineLength(line);
      }
      for (const [kind, id, el, p] of todo) if (!(kind === "node" && live.node.get(id)?.ghost)) this.poseLive(kind, id, el, p);
      flush(!!this._hold);
      this.renderAnimStageOverlays?.();
    },

    clearAnimationPose() {
      const hadSvg = this._animTouchedSvg, hadGuests = this._animGuests.size > 0;
      const hadViewport = !!this._animSavedViewport;
      if (this._animSavedViewport && this.board) {
        this.board.viewport = this._animSavedViewport;
        this._animSavedViewport = null;
        this.applyViewportTransform?.();
      }
      for (const id of this._animTouchedNodes) {
        const el = this._getAnimNodeEl(id);
        if (el) restNode(el, this.nodeById(id));
      }
      this._animTouchedNodes.clear();
      this._animGuests.clear();
      for (const [kind, id] of this._animTouchedPieces.values()) this.staleLive(kind, id);
      this._animTouchedPieces.clear();
      this._animTouchedSvg = false;
      this._animPoseActive = false;
      this._animPose = null;
      if (hadSvg || hadGuests || (hadViewport && this.editingNodeId)) {
        this.renderNodesAndSvg?.();
      }
      this.clearAnimStageOverlays?.();
    },

    seekAnimation(id, t) {
      const anim = this.getAnimation(id);
      if (!anim || !window.BoardAnimCore) return false;
      this._animId = anim.id;
      this._animTime = Math.max(0, Number(t) || 0);
      const t0 = performance.now();
      const pose = window.BoardAnimCore.poseAtTime(this.board, anim, this._animTime);
      this.applyAnimationPose(pose);
      this._animTickMs = performance.now() - t0;
      this._animAvgTickMs = this._animAvgTickMs ? (this._animAvgTickMs * 0.8 + this._animTickMs * 0.2) : this._animTickMs;
      this._syncTimelinePlayhead?.();
      return true;
    },

    playAnimation(id, { from = null, manualPreview = false } = {}) {
      if (this.boardAnimationsEnabled === false) {
        if (typeof showToast === "function") showToast("Animações da Lousa estão desativadas nas configurações.", "info");
        return false;
      }
      const anim = this.getAnimation(id);
      if (!anim || !window.BoardAnimCore) return false;
      if (!manualPreview && this.shouldReduceBoardMotion()) {
        this.seekAnimation(anim.id, anim.duration || 0);
        return true;
      }
      this.bindAnimVisibilityOnce();
      if (this._animRaf) cancelAnimationFrame(this._animRaf);
      this._animId = anim.id;
      this._animTime = from !== null ? Math.max(0, Number(from) || 0) : 0;
      this._animElapsed = this._animTime;
      this._animPlaying = true;
      this._animLastTs = performance.now();
      this.seekAnimation(anim.id, this._animTime);
      this._syncTimelinePlayhead?.();
      this._animRaf = requestAnimationFrame((ts) => this._stepAnimationFrame(ts));
      return true;
    },

    _stepAnimationFrame(ts) {
      if (!this._animPlaying) return;
      this.paceOn();
      const anim = this.getAnimation(this._animId);
      if (!anim || !window.BoardAnimCore) {
        this.stopAnimation();
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (ts - (this._animLastTs || ts)) / 1000));
      this._animLastTs = ts;
      this._animElapsed += dt * (anim.speed > 0 ? anim.speed : 1);
      this._animTime = window.BoardAnimCore.timeAt({ ...anim, speed: 1 }, this._animElapsed);
      const t0 = performance.now();
      const pose = window.BoardAnimCore.poseAtTime(this.board, anim, this._animTime);
      this.applyAnimationPose(pose);
      this._animTickMs = performance.now() - t0;
      this._animAvgTickMs = this._animAvgTickMs ? (this._animAvgTickMs * 0.8 + this._animTickMs * 0.2) : this._animTickMs;

      const total = anim.loop === "repeat" ? anim.duration * Math.max(1, anim.repeatCount || 1) : anim.duration;
      if (anim.loop !== "loop" && anim.loop !== "pingpong" && this._animElapsed >= total) {
        this._animPlaying = false;
        this._animRaf = 0;
        this.applyAnimationPose(pose); // parada, a área de clique das setas também vai para o lugar
        this._syncTimelinePlayhead?.();
        return;
      }
      this._syncTimelinePlayhead?.();
      this._animRaf = requestAnimationFrame((nextTs) => this._stepAnimationFrame(nextTs));
    },

    pauseAnimation() {
      const was = this._animPlaying;
      this._animPlaying = false;
      if (was && this._animPose) this.applyAnimationPose(this._animPose);
      if (this._animRaf) {
        cancelAnimationFrame(this._animRaf);
        this._animRaf = 0;
      }
      this._animLastTs = 0;
      this._syncTimelinePlayhead?.();
    },

    stopAnimation() {
      this.pauseAnimation();
      this._animTime = 0;
      this._animId = null;
      this.clearAnimationPose();
      this._syncTimelinePlayhead?.();
    },

    getActiveAnimationStats() {
      const anim = this._animId ? this.getAnimation(this._animId) : null;
      return {
        playing: this._animPlaying,
        activeId: this._animId,
        time: this._animTime,
        tracks: anim ? anim.tracks.filter(t => !t.muted).length : 0,
        lastTickMs: this._animTickMs,
        avgTickMs: this._animAvgTickMs,
        totalAnimations: this.getAnimations().length
      };
    },

    /* ---------- Selos numerados fora da apresentação ---------- */

    clearAnimStepBadges() {
      const host = document.getElementById("board-anim-badges");
      if (host) host.innerHTML = "";
    },

    renderAnimStepBadges() {
      if (!this.board || this.presenting || this.boardAnimationsEnabled === false || !window.BoardAnimCore) {
        this.clearAnimStepBadges();
        return;
      }
      const world = document.getElementById("board-world");
      if (!world) return;
      const anims = this.getAnimations();
      const active = (this._animId && this.getAnimation(this._animId)) || null;
      const sourceAnims = active ? [active] : anims;
      const allTracks = sourceAnims.flatMap(a => (a.tracks || []).filter(t => t && !t.muted));
      if (!allTracks.length) {
        this.clearAnimStepBadges();
        return;
      }

      let host = document.getElementById("board-anim-badges");
      if (!host) {
        host = document.createElement("div");
        host.id = "board-anim-badges";
        host.setAttribute("aria-hidden", "true");
        world.appendChild(host);
      }
      const plan = window.BoardAnimCore.planSlideSteps(allTracks);
      const labelsByNode = new Map();
      const addLabel = (nodeId, lbl, kind) => {
        if (!labelsByNode.has(nodeId)) labelsByNode.set(nodeId, []);
        const arr = labelsByNode.get(nodeId);
        if (!arr.some(x => x.lbl === lbl)) arr.push({ lbl, kind });
      };
      for (const item of plan.enterGroup.items) {
        if (item.track.target?.kind === "node") addLabel(item.track.target.id, "▶", "enter");
      }
      plan.steps.forEach((step, idx) => {
        for (const item of step.items) {
          if (item.track.target?.kind === "node") addLabel(item.track.target.id, String(idx + 1), "step");
        }
      });
      for (const item of plan.continuous) {
        if (item.track.target?.kind === "node") addLabel(item.track.target.id, "∞", "cont");
      }

      host.innerHTML = [...labelsByNode.entries()].map(([id, items]) => {
        const n = this.nodeById(id);
        if (!n) return "";
        const text = items.map(x => x.lbl).join(",");
        const kind = items[0]?.kind || "step";
        return `<span class="board-anim-step-badge is-${kind}" style="left:${(n.x || 0) - 8}px;top:${(n.y || 0) - 8}px" title="Ordem de animação: ${text}">${text}</span>`;
      }).join("");
    },

    /* ---------- Runner de passos na Apresentação ---------- */

    _collectSlideAnimTracks(frame) {
      if (!frame || !this.board) return [];
      const seen = new Set();
      const out = [];
      const push = (t) => {
        if (!t || t.muted) return;
        const key = t.id || t;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(t);
      };
      const insideFrame = (kind, id) => {
        if (kind === "camera") return true;
        if (kind === "group") {
          const lists = [
            ...(this.board.nodes || []).filter(n => n.groupId === id).map(i => ["node", i]),
            ...(this.board.arrows || []).filter(a => a.groupId === id).map(i => ["arrow", i]),
            ...(this.board.strokes || []).filter(s => s.groupId === id).map(i => ["stroke", i]),
            ...(this.board.cadShapes || []).filter(c => c.groupId === id).map(i => ["cad", i])
          ];
          return lists.some(([k, item]) => {
            const b = this.getElementBox?.(k, item);
            return b && b.minX >= frame.x && b.minY >= frame.y && b.maxX <= frame.x + frame.w && b.maxY <= frame.y + frame.h;
          });
        }
        const item = this.findItem?.(kind, id);
        if (!item || item.type === "frame") return false;
        const b = this.getElementBox?.(kind, item);
        return !!(b && b.minX >= frame.x && b.minY >= frame.y && b.maxX <= frame.x + frame.w && b.maxY <= frame.y + frame.h);
      };

      for (const anim of this.getAnimations()) {
        const scoped = anim.scope?.kind === "frame" && anim.scope?.frameId === frame.id;
        for (const trk of anim.tracks || []) {
          if (!trk || trk.muted) continue;
          if (scoped || (trk.target && insideFrame(trk.target.kind, trk.target.id))) push(trk);
        }
      }
      return out;
    },

    _isEnterPresetTrack(trk) {
      if (!trk?.preset) {
        // Quadros-chave que começam invisíveis e terminam visíveis também são uma entrada
        const op = (trk?.keys || []).filter(k => k.prop === "opacity").sort((a, b) => a.t - b.t);
        return op.length > 1 && Number(op[0].v) === 0 && Number(op[op.length - 1].v) > 0;
      }
      if (trk.preset.category === "enter") return true;
      const def = window.BoardAnimPresets?.get?.(trk.preset.id);
      return def?.category === "enter";
    },

    _mergeAnimPose(target, src) {
      for (const key of ["nodes", "arrows", "strokes", "cadShapes"]) {
        for (const [id, val] of src[key]) {
          target[key].set(id, { ...(target[key].get(id) || {}), ...val });
        }
      }
      if (src.camera) target.camera = { ...(target.camera || {}), ...src.camera };
    },

    _evalPresentationPose(nowTs) {
      const st = this._presentAnim;
      if (!st || !window.BoardAnimCore) return null;
      const merged = { nodes: new Map(), arrows: new Map(), strokes: new Map(), cadShapes: new Map(), camera: null };
      // Quem já terminou, ou ainda não começou, dá sempre a mesma pose: a conta é feita uma vez
      const index = window.BoardAnimCore.indexOf(this.board), done = st.done?.index === index ? st.done : (st.done = { index, byTrack: new Map() });
      const evalOne = (trk, localT, dur, loop = "once") => {
        const had = done.byTrack.get(trk);
        if (had && had.t === localT && had.dur === dur && had.loop === loop) return this._mergeAnimPose(merged, had.pose);
        const tmp = { id: "__pres__", duration: Math.max(0.05, dur), loop, speed: 1, tracks: [trk] };
        const pose = window.BoardAnimCore.poseAt(this.board, tmp, localT, { follow: false });
        done.byTrack.set(trk, { t: localT, dur, loop, pose });
        this._mergeAnimPose(merged, pose);
      };

      // 1. Passos futuros de entrada ficam ocultos em t = 0 até o clique
      for (let s = st.stepCursor; s < st.plan.steps.length; s++) {
        for (const item of st.plan.steps[s].items) {
          if (this._isEnterPresetTrack(item.track)) evalOne(item.track, 0, item.duration);
        }
      }

      // 2. Grupo de entrada do slide
      if (st.plan.enterGroup.items.length) {
        const isRunning = st.runningGroup === "enter";
        const elapsed = isRunning ? Math.max(0, (nowTs - st.runningStartTs) / 1000) : Infinity;
        for (const item of st.plan.enterGroup.items) {
          const lt = isRunning ? Math.max(0, Math.min(item.duration, elapsed - item.offset)) : item.duration;
          evalOne(item.track, lt, item.duration);
        }
      }

      // 3. Passos concluídos e passo ativo
      for (let s = 0; s < st.stepCursor; s++) {
        const isRunning = st.runningGroup === s;
        const elapsed = isRunning ? Math.max(0, (nowTs - st.runningStartTs) / 1000) : Infinity;
        for (const item of st.plan.steps[s].items) {
          const lt = isRunning ? Math.max(0, Math.min(item.duration, elapsed - item.offset)) : item.duration;
          evalOne(item.track, lt, item.duration);
        }
      }

      // 4. Faixas contínuas
      const contElapsed = Math.max(0, (nowTs - st.contStartTs) / 1000);
      for (const item of st.plan.continuous) {
        evalOne(item.track, contElapsed, item.duration, "loop");
      }

      window.BoardAnimCore.followArrows(this.board, merged); // uma vez só, com a pose de todos os blocos
      return merged;
    },

    _stepPresentationAnimFrame(ts) {
      const st = this._presentAnim;
      if (!st || !this.presenting) return;
      this.paceOn();
      const pose = this._evalPresentationPose(ts);
      if (pose) this.applyAnimationPose(pose);

      let groupRunning = false;
      if (st.runningGroup === "enter") {
        if ((ts - st.runningStartTs) / 1000 < st.plan.enterGroup.totalDuration) groupRunning = true;
        else st.runningGroup = null;
      } else if (typeof st.runningGroup === "number") {
        const grp = st.plan.steps[st.runningGroup];
        if (grp && (ts - st.runningStartTs) / 1000 < grp.totalDuration) groupRunning = true;
        else st.runningGroup = null;
      }

      if (groupRunning || st.plan.continuous.length > 0) {
        st.raf = requestAnimationFrame((nextTs) => this._stepPresentationAnimFrame(nextTs));
      } else {
        st.raf = 0;
      }
    },

    startPresentationSlideAnims(frame) {
      this.stopPresentationAnims();
      if (!frame || this.shouldReduceBoardMotion() || !window.BoardAnimCore) return null;
      const tracks = this._collectSlideAnimTracks(frame);
      if (!tracks.length) return null;
      const plan = window.BoardAnimCore.planSlideSteps(tracks);
      const now = performance.now();
      const st = this._presentAnim = {
        frameId: frame.id,
        plan,
        stepCursor: 0,
        runningGroup: plan.enterGroup.items.length ? "enter" : null,
        runningStartTs: now,
        contStartTs: now,
        raf: 0
      };
      const pose = this._evalPresentationPose(now);
      if (pose) this.applyAnimationPose(pose);
      if (st.runningGroup !== null || plan.continuous.length) {
        st.raf = requestAnimationFrame((ts) => this._stepPresentationAnimFrame(ts));
      }
      return st;
    },

    advancePresentationAnimStep(dir) {
      const st = this._presentAnim;
      if (!st || !st.plan?.steps?.length) return false;
      const now = performance.now();
      if (dir === 1 && st.stepCursor < st.plan.steps.length) {
        st.runningGroup = st.stepCursor;
        st.stepCursor += 1;
        st.runningStartTs = now;
        const pose = this._evalPresentationPose(now);
        if (pose) this.applyAnimationPose(pose);
        if (!st.raf) st.raf = requestAnimationFrame((ts) => this._stepPresentationAnimFrame(ts));
        return true;
      }
      if (dir === -1 && st.stepCursor > 0) {
        st.stepCursor -= 1;
        st.runningGroup = null;
        const pose = this._evalPresentationPose(now);
        if (pose) this.applyAnimationPose(pose);
        return true;
      }
      return false;
    },

    stopPresentationAnims() {
      const st = this._presentAnim;
      if (st?.raf) cancelAnimationFrame(st.raf);
      this._presentAnim = null;
      this.clearAnimationPose();
    }
  });
})();
