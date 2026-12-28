/* Aplicação visual não destrutiva e loop único rAF para animações da Lousa (Etapa 1).
 * Nunca modifica coordenadas/estilos salvos em `this.board`: ao parar, restaura tudo idêntico ao repouso.
 */
(() => {
  if (typeof BoardEditor === "undefined") return;

  const setDashProgress = (el, drawProgress, flowOffset, { dashArray } = {}) => {
    if (!el || typeof el.getTotalLength !== "function") return;
    if (drawProgress === undefined && flowOffset === undefined) return;
    let len = 0;
    try { len = el.getTotalLength(); } catch (_) { return; }
    if (!Number.isFinite(len) || len <= 0) return;
    const attrDash = el.getAttribute("stroke-dasharray");
    const hasCustomDash = !!(attrDash && attrDash !== "none");
    if (drawProgress !== undefined) {
      const clamped = Math.max(0, Math.min(1, drawProgress));
      if (clamped <= 0.001) {
        el.style.strokeDasharray = `${len}`;
        el.style.strokeDashoffset = `${len}`;
        el.style.visibility = "hidden";
      } else if (flowOffset !== undefined && clamped >= 0.999) {
        el.style.visibility = "";
        if (!hasCustomDash) el.style.strokeDasharray = dashArray || "12 8";
        else el.style.strokeDasharray = "";
        el.style.strokeDashoffset = `${flowOffset}`;
      } else {
        el.style.visibility = "";
        el.style.strokeDasharray = `${len}`;
        el.style.strokeDashoffset = `${len * (1 - clamped)}`;
      }
    } else if (flowOffset !== undefined) {
      el.style.visibility = "";
      if (!hasCustomDash) el.style.strokeDasharray = dashArray || "12 8";
      el.style.strokeDashoffset = `${flowOffset}`;
    }
  };

  const setGroupStrokeProgress = (groupEl, drawProgress, flowOffset, opts = {}, selector = "path, polyline, line") => {
    if (!groupEl || (drawProgress === undefined && flowOffset === undefined)) return;
    const segs = [...groupEl.querySelectorAll(selector)].filter(p => p.getAttribute("stroke") !== "transparent");
    if (!segs.length) return;
    if (drawProgress === undefined) {
      segs.forEach(p => setDashProgress(p, undefined, flowOffset, opts));
      return;
    }
    const measured = [];
    let totalLen = 0;
    for (const el of segs) {
      if (typeof el.getTotalLength !== "function") continue;
      let len = 0;
      try { len = el.getTotalLength(); } catch (_) { len = 0; }
      if (!Number.isFinite(len) || len <= 0) continue;
      measured.push({ el, len });
      totalLen += len;
    }
    if (!measured.length || totalLen <= 0) return;
    const targetLen = Math.max(0, Math.min(1, drawProgress)) * totalLen;
    let acc = 0;
    for (const seg of measured) {
      const segProg = Math.max(0, Math.min(1, (targetLen - acc) / seg.len));
      setDashProgress(seg.el, segProg, flowOffset, opts);
      acc += seg.len;
    }
  };

  Object.assign(BoardEditor, {
    _animPlaying: false,
    _animId: null,
    _animTime: 0,
    _animElapsed: 0,
    _animRaf: 0,
    _animLastTs: 0,
    _animPoseActive: false,
    _animSavedViewport: null,
    _animTouchedNodes: new Set(),
    _animTouchedSvg: false,
    _animTickMs: 0,
    _animAvgTickMs: 0,
    _animNodeCache: null,
    _animBoundVis: false,
    _presentAnim: null,

    _getAnimNodeEl(id) {
      if (!this._animNodeCache) this._animNodeCache = new Map();
      const cached = this._animNodeCache.get(id);
      if (cached && cached.isConnected) return cached;
      const el = document.querySelector(`#board-nodes > [data-node-id="${CSS.escape(id)}"]`);
      if (el) this._animNodeCache.set(id, el);
      else this._animNodeCache.delete(id);
      return el;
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

    applyAnimationPose(pose) {
      if (!pose || !this.board) return;
      this._animPoseActive = true;

      // 1. Nós DOM (sem alterar `board.nodes`)
      const baseNodes = new Map((this.board.nodes || []).map(n => [n.id, n]));
      for (const id of this._animTouchedNodes) {
        if (!pose.nodes.has(id)) {
          const el = this._getAnimNodeEl(id);
          const base = baseNodes.get(id);
          if (el) {
            el.style.translate = "";
            el.style.scale = "";
            el.style.transform = "";
            el.style.opacity = "";
            el.style.filter = "";
            el.style.rotate = base?.angle ? `${base.angle}deg` : "";
            el.style.width = base?.w !== undefined ? `${base.w}px` : "";
            el.style.height = base?.h !== undefined ? `${base.h}px` : "";
          }
          this._animTouchedNodes.delete(id);
        }
      }
      for (const [id, np] of pose.nodes) {
        const base = baseNodes.get(id);
        const el = this._getAnimNodeEl(id);
        if (!base || !el) continue;
        const dx = np.x !== undefined ? np.x - (base.x || 0) : 0;
        const dy = np.y !== undefined ? np.y - (base.y || 0) : 0;
        const sx = np.scaleX ?? 1;
        const sy = np.scaleY ?? 1;
        // Ordem CSS Transforms Level 2: translate -> rotate -> scale (bate exatamente com resolveNodePort)
        el.style.transform = "";
        el.style.translate = (dx !== 0 || dy !== 0) ? `${dx}px ${dy}px` : "";
        if (np.angle !== undefined) el.style.rotate = `${np.angle}deg`;
        el.style.scale = (sx !== 1 || sy !== 1) ? `${sx} ${sy}` : "";
        el.style.width = np.w !== undefined ? `${np.w}px` : (base.w !== undefined ? `${base.w}px` : "");
        el.style.height = np.h !== undefined ? `${np.h}px` : (base.h !== undefined ? `${base.h}px` : "");
        el.style.opacity = np.opacity !== undefined ? String(np.opacity) : "";
        el.style.filter = np.blur ? `blur(${np.blur}px)` : "";
        this._animTouchedNodes.add(id);
      }

      // 2. Setas SVG
      this.followPoseJoints(pose);
      const svg = document.querySelector("#board-world > .board-slices");
      if (svg && pose.arrows.size) {
        this._animTouchedSvg = true;
        for (const [id, ap] of pose.arrows) {
          const els = svg.querySelectorAll(`[data-arrow-id="${CSS.escape(id)}"]`);
          els.forEach(el => {
            const isHead = el.tagName === "polygon" || el.hasAttribute("data-arrow-head");
            if (isHead) {
              if (ap.drawProgress !== undefined && ap.drawProgress < 0.9) {
                el.style.opacity = "0";
              } else if (ap.opacity !== undefined) {
                el.style.opacity = String(ap.opacity);
              } else if (ap.drawProgress !== undefined) {
                el.style.opacity = "1";
              }
              return;
            }
            if (ap.opacity !== undefined) el.style.opacity = String(ap.opacity);
            if (el.tagName === "line" && (ap.x1 !== undefined || ap.y1 !== undefined || ap.x2 !== undefined || ap.y2 !== undefined)) {
              if (ap.x1 !== undefined) el.setAttribute("x1", ap.x1);
              if (ap.y1 !== undefined) el.setAttribute("y1", ap.y1);
              if (ap.x2 !== undefined) el.setAttribute("x2", ap.x2);
              if (ap.y2 !== undefined) el.setAttribute("y2", ap.y2);
            }
            if ((el.tagName === "line" || el.tagName === "path" || el.tagName === "polyline") && el.getAttribute("stroke") !== "transparent") {
              if (ap.width !== undefined) el.setAttribute("stroke-width", ap.width);
              if (ap.color !== undefined) el.setAttribute("stroke", ap.color);
              if (ap.drawProgress !== undefined) {
                if (el.hasAttribute("marker-end") && !el.dataset.animMarkerEnd) {
                  el.dataset.animMarkerEnd = el.getAttribute("marker-end");
                }
                if (el.dataset.animMarkerEnd) {
                  if (ap.drawProgress < 0.9) el.setAttribute("marker-end", "none");
                  else el.setAttribute("marker-end", el.dataset.animMarkerEnd);
                }
              }
              setDashProgress(el, ap.drawProgress, ap.flowOffset);
            }
          });
        }
      }

      // 3. Traços livres (strokes)
      if (svg && pose.strokes.size) {
        this._animTouchedSvg = true;
        for (const [id, sp] of pose.strokes) {
          const g = svg.querySelector(`[data-stroke-id="${CSS.escape(id)}"]`);
          if (!g) continue;
          const tParts = [];
          if (sp.dx || sp.dy) tParts.push(`translate(${sp.dx || 0}px, ${sp.dy || 0}px)`);
          if (sp.angle) tParts.push(`rotate(${sp.angle}deg)`);
          if (sp.scale && sp.scale !== 1) tParts.push(`scale(${sp.scale})`);
          if (tParts.length) {
            g.style.transformBox = "fill-box";
            g.style.transformOrigin = "center";
            g.style.transform = tParts.join(" ");
          } else {
            g.style.transform = "";
          }
          if (sp.opacity !== undefined) g.style.opacity = String(sp.opacity);
          if (sp.drawProgress !== undefined || sp.flowOffset !== undefined) {
            setGroupStrokeProgress(g, sp.drawProgress, sp.flowOffset, {}, "path, polyline, line");
          }
        }
      }

      // 4. Formas CAD
      if (svg && pose.cadShapes.size) {
        this._animTouchedSvg = true;
        for (const [id, cp] of pose.cadShapes) {
          const g = svg.querySelector(`[data-cad-id="${CSS.escape(id)}"]`);
          if (!g) continue;
          const tParts = [];
          if (cp.dx || cp.dy) tParts.push(`translate(${cp.dx || 0}px, ${cp.dy || 0}px)`);
          if (cp.angle) tParts.push(`rotate(${cp.angle}deg)`);
          if (cp.scale && cp.scale !== 1) tParts.push(`scale(${cp.scale})`);
          if (tParts.length) {
            g.style.transformBox = "fill-box";
            g.style.transformOrigin = "center";
            g.style.transform = tParts.join(" ");
          } else {
            g.style.transform = "";
          }
          if (cp.opacity !== undefined) g.style.opacity = String(cp.opacity);
          if (cp.drawProgress !== undefined || cp.flowOffset !== undefined) {
            setGroupStrokeProgress(g, cp.drawProgress, cp.flowOffset, {}, "path, polyline, line, circle, ellipse, rect");
          }
        }
      }

      // 5. Câmera (temporária, restaurada em clearAnimationPose)
      if (pose.camera && this.board.viewport) {
        if (!this._animSavedViewport) this._animSavedViewport = { ...this.board.viewport };
        if (pose.camera.panX !== undefined) this.board.viewport.panX = pose.camera.panX;
        if (pose.camera.panY !== undefined) this.board.viewport.panY = pose.camera.panY;
        if (pose.camera.zoom !== undefined) this.board.viewport.zoom = pose.camera.zoom;
        this.applyViewportTransform?.();
      }
      this.renderAnimStageOverlays?.();
    },

    clearAnimationPose() {
      const hadSvg = this._animTouchedSvg;
      const hadViewport = !!this._animSavedViewport;
      if (this._animSavedViewport && this.board) {
        this.board.viewport = this._animSavedViewport;
        this._animSavedViewport = null;
        this.applyViewportTransform?.();
      }
      if (this._animTouchedNodes.size) {
        const baseNodes = new Map((this.board?.nodes || []).map(n => [n.id, n]));
        for (const id of this._animTouchedNodes) {
          const el = this._getAnimNodeEl(id);
          const base = baseNodes.get(id);
          if (el) {
            el.style.translate = "";
            el.style.scale = "";
            el.style.transform = "";
            el.style.opacity = "";
            el.style.filter = "";
            el.style.rotate = base?.angle ? `${base.angle}deg` : "";
            el.style.width = base?.w !== undefined ? `${base.w}px` : "";
            el.style.height = base?.h !== undefined ? `${base.h}px` : "";
          }
        }
        this._animTouchedNodes.clear();
      }
      if (this._animNodeCache) this._animNodeCache.clear();
      this._animTouchedSvg = false;
      this._animPoseActive = false;
      if (hadSvg || (hadViewport && this.editingNodeId)) {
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
        this._syncTimelinePlayhead?.();
        return;
      }
      this._syncTimelinePlayhead?.();
      this._animRaf = requestAnimationFrame((nextTs) => this._stepAnimationFrame(nextTs));
    },

    pauseAnimation() {
      this._animPlaying = false;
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

      const nodesById = new Map((this.board.nodes || []).map(n => [n.id, n]));
      host.innerHTML = [...labelsByNode.entries()].map(([id, items]) => {
        const n = nodesById.get(id);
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
      const evalOne = (trk, localT, dur, loop = "once") => {
        const tmp = { id: "__pres__", duration: Math.max(0.05, dur), loop, speed: 1, tracks: [trk] };
        const p = window.BoardAnimCore.poseAt(this.board, tmp, localT);
        this._mergeAnimPose(merged, p);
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

      return merged;
    },

    _stepPresentationAnimFrame(ts) {
      const st = this._presentAnim;
      if (!st || !this.presenting) return;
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
