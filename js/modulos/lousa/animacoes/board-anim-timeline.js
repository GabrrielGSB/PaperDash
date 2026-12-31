/* Linha do tempo completa e gravação de poses (auto-keyframe) para animações da Lousa (Etapa 3).
 * Painel recolhível/redimensionável na base de #board-shell no padrão .radial-ed-win + .header-action-3d.
 * Nunca modifica as coordenadas de repouso de `this.board` ao gravar poses com o cursor fora de 0.
 */
(() => {
  if (typeof BoardEditor === "undefined") return;

  const esc = (v) => escapeHtml(v);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round4 = (v) => Number((Number(v) || 0).toFixed(4));
  const EPS = 1e-3;

  const EASINGS = [
    ["smooth", "Suave"],
    ["linear", "Linear"],
    ["in", "Acelerar"],
    ["out", "Desacelerar"],
    ["spring", "Mola"],
    ["bounce", "Quique"],
    ["elastic", "Elástico"],
    ["hold", "Degrau"]
  ];
  const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
  const LOOPS = [
    ["once", "1×"],
    ["loop", "Loop"],
    ["pingpong", "Vai/volta"],
    ["repeat", "Repetir N×"]
  ];
  const PROP_LABELS = {
    x: "Posição X",
    y: "Posição Y",
    dx: "Desloc. X",
    dy: "Desloc. Y",
    w: "Largura",
    h: "Altura",
    angle: "Ângulo (°)",
    scale: "Escala",
    scaleX: "Escala X",
    scaleY: "Escala Y",
    opacity: "Opacidade",
    blur: "Desfoque",
    color: "Cor",
    textColor: "Cor texto",
    drawProgress: "Desenho",
    flowOffset: "Fluxo",
    panX: "Câmera X",
    panY: "Câmera Y",
    zoom: "Zoom"
  };

  const DEFAULT_PROPS = {
    node: ["x", "y", "w", "h", "angle", "scaleX", "scaleY", "opacity"],
    arrow: ["opacity", "drawProgress", "flowOffset"],
    stroke: ["dx", "dy", "angle", "scale", "opacity", "drawProgress", "flowOffset"],
    cad: ["dx", "dy", "angle", "scale", "opacity", "drawProgress"],
    group: ["dx", "dy", "angle", "scale", "opacity"],
    camera: ["panX", "panY", "zoom"]
  };

  Object.assign(BoardEditor, {
    _animTimelineOpen: false,
    _animTimelineHeight: 248,
    _animTimelineZoom: 110,
    _animAutoKey: false,
    _animTimelineFilterSel: false,
    _animSelectedKeys: [],
    _animCopiedKeys: [],
    _animExpandedTracks: new Set(),
    _animTimelineEl: null,
    _animTimelineKeyBound: false,
    _animScrubbing: false,
    _animKeyDrag: null,

    getActiveTimelineAnimation() {
      const list = this.getAnimations();
      if (this._animId) {
        const cur = list.find(a => a.id === this._animId);
        if (cur) return cur;
      }
      if (list.length) {
        this._animId = list[0].id;
        return list[0];
      }
      const created = this.ensureDefaultAnimation?.();
      if (created) this._animId = created.id;
      return created || null;
    },

    isAnimAutoKeyActive() {
      return !!(this._animTimelineOpen && this._animAutoKey && this.boardAnimationsEnabled !== false);
    },

    guardAnimationBeforeEdit() {
      if (!this._animPoseActive || this.isAnimAutoKeyActive()) return false;
      this.pauseAnimation();
      this._animTime = 0;
      this.clearAnimationPose();
      this._syncTimelinePlayhead();
      if (typeof showToast === "function") {
        showToast("Cursor voltou a 0s para proteger o estado original da Lousa.", "info");
      }
      return true;
    },

    _ensureTimelineEl() {
      const shell = document.getElementById("board-shell");
      if (!shell) return null;
      if (this._animTimelineEl && shell.contains(this._animTimelineEl)) return this._animTimelineEl;
      let el = document.getElementById("board-anim-timeline");
      if (!el) {
        el = document.createElement("section");
        el.id = "board-anim-timeline";
        el.className = "radial-ed-win board-anim-timeline";
        el.setAttribute("aria-label", "Linha do tempo de animações");
        el.hidden = true;
        shell.appendChild(el);
      }
      this._animTimelineEl = el;
      return el;
    },

    _bindTimelineKeysOnce() {
      if (this._animTimelineKeyBound || typeof window === "undefined") return;
      this._animTimelineKeyBound = true;
      window.addEventListener("keydown", (e) => {
        if (!this._animTimelineOpen || !this.board || this.presenting) return;
        if (typeof APP !== "undefined" && APP.activeTab !== "lousa") return;
        const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
        const tgt = e.target;
        const tag = tgt?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tgt?.isContentEditable) return;
        if (this.editingNodeId) return;
        if (this._asking || document.getElementById("confirm-modal")?.classList.contains("flex")) return; // a tecla é da pergunta

        const key = e.key;
        const ctrl = e.ctrlKey || e.metaKey;

        if (key === "Escape" && !ctrl && !e.altKey && this._animTimelineEl?.contains?.(document.activeElement)) {
          take();
          this.closeAnimTimeline();
          return;
        }
        if (key === " " && !ctrl && !e.altKey) {
          take();
          this.toggleTimelinePlay();
          return;
        }
        if ((key === "k" || key === "K") && !ctrl && !e.altKey) {
          take();
          this.recordSelectedPoseAtCursor();
          return;
        }
        if ((key === "m" || key === "M") && !ctrl && !e.altKey) {
          take();
          this.addAnimMarkerAtCursor();
          return;
        }
        if ((key === "," || key === ".") && !ctrl && !e.altKey) {
          take();
          this.stepTimelineFrame(key === "," ? -1 : 1);
          return;
        }
        if ((key === "Delete" || key === "Backspace") && !ctrl && !e.altKey && this._animSelectedKeys.length) {
          take();
          this.deleteSelectedAnimKeys();
          return;
        }
        if (ctrl && (key === "c" || key === "C") && this._animSelectedKeys.length) {
          take();
          this.copySelectedAnimKeys();
          return;
        }
        if (ctrl && (key === "v" || key === "V") && this._animCopiedKeys.length) {
          const hovered = this._animTimelineEl?.matches?.(":hover");
          const focused = this._animTimelineEl?.contains?.(document.activeElement);
          if (hovered || focused || !this.selectedItems?.length) {
            take();
            this.pasteAnimKeysAtCursor();
          }
        }
      }, true);

      // Clicar na Lousa solta os quadros selecionados: Delete/Ctrl+C voltam a valer para os elementos
      window.addEventListener("pointerdown", (e) => {
        if (!this._animTimelineOpen || !this._animSelectedKeys.length) return;
        if (!e.target?.closest?.("#board-viewport") || this._animTimelineEl?.contains(e.target)) return;
        this._animSelectedKeys = [];
        this.renderAnimTimeline();
      }, true);
    },

    openAnimTimeline(animId = null) {
      if (!this.board) return;
      this._bindTimelineKeysOnce();
      const el = this._ensureTimelineEl();
      if (!el) return;
      if (animId && this.getAnimation(animId)) this._animId = animId;
      else this.getActiveTimelineAnimation();
      this._animTimelineOpen = true;
      el.hidden = false;
      el.style.height = `${clamp(this._animTimelineHeight, 168, Math.max(240, window.innerHeight - 140))}px`;
      this.renderAnimTimeline();
      this._syncTimelinePlayhead();
    },

    closeAnimTimeline() {
      this._animTimelineOpen = false;
      this._animAutoKey = false;
      this._stopCurvePreviewDot?.();
      this.pauseAnimation();
      this._animTime = 0;
      this.clearAnimationPose();
      if (this._animTimelineEl) this._animTimelineEl.hidden = true;
    },

    toggleAnimTimeline() {
      if (this._animTimelineOpen) this.closeAnimTimeline();
      else this.openAnimTimeline();
    },

    /* ---------- Gerenciamento de animações ---------- */

    selectTimelineAnimation(id) {
      if (!id || !this.getAnimation(id)) return;
      const wasPlaying = this._animPlaying;
      this.pauseAnimation();
      this._animSelectedKeys = [];
      this._animId = id;
      this._animTime = 0;
      this.clearAnimationPose();
      this.renderAnimTimeline();
      if (wasPlaying) this.playAnimation(id, { from: 0 });
    },

    createTimelineAnimation() {
      this.pushHistory?.();
      const n = this.getAnimations().length + 1;
      const id = this.addAnimation({ name: `Animação ${n}`, duration: 4, fps: 30, loop: "once", tracks: [], marks: [] });
      this._animId = id;
      this._animTime = 0;
      this._animSelectedKeys = [];
      this.clearAnimationPose();
      this.renderAnimTimeline();
      this.renderAnimInspector?.();
    },

    async renameTimelineAnimation() {
      const id = this.getActiveTimelineAnimation()?.id;
      if (!id) return;
      const name = await this.askBoard({ title: "Renomear animação", value: this.getActiveTimelineAnimation().name || "Animação" });
      const trimmed = name?.trim(), anim = this.getAnimations().find(a => a.id === id);
      if (!trimmed || !anim) return;
      this.pushHistory?.();
      anim.name = trimmed;
      this.scheduleSave?.();
      this.renderAnimTimeline();
      this.renderAnimInspector?.();
    },

    duplicateTimelineAnimation() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      this.pushHistory?.();
      const clone = JSON.parse(JSON.stringify(anim));
      delete clone.id;
      clone.name = `${anim.name} (cópia)`;
      const id = this.addAnimation(clone);
      this._animId = id;
      this._animTime = 0;
      this._animSelectedKeys = [];
      this.renderAnimTimeline();
      this.renderAnimInspector?.();
    },

    deleteTimelineAnimation() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      window.BoardFiles.confirm(`Excluir a animação "${anim.name}"?`, () => {
        if (!this.getAnimations().some(a => a.id === anim.id)) return;
        this.pushHistory?.();
        this.removeAnimation(anim.id);
        this._animSelectedKeys = [];
        const rest = this.getAnimations();
        this._animId = rest[0]?.id || null;
        this.renderAnimTimeline();
        this.renderAnimInspector?.();
      });
    },

    setTimelineAnimProp(field, value) {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      this.pushHistory?.();
      if (field === "duration") anim.duration = Math.max(0.1, Number(value) || 4);
      else if (field === "fps") anim.fps = clamp(Math.round(Number(value) || 30), 1, 120);
      else if (field === "speed") anim.speed = Math.max(0.1, Number(value) || 1);
      else if (field === "loop") anim.loop = LOOPS.some(([id]) => id === value) ? value : "once";
      else if (field === "repeatCount") anim.repeatCount = Math.max(1, Math.floor(Number(value) || 1));
      this.scheduleSave?.();
      this.renderAnimTimeline();
    },

    /* ---------- Transporte ---------- */

    toggleTimelinePlay() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      if (this._animPlaying) {
        this.pauseAnimation();
        return;
      }
      const start = this._animTime >= anim.duration - 1e-3 ? 0 : this._animTime;
      this.playAnimation(anim.id, { from: start, manualPreview: true });
    },

    stepTimelineFrame(dir) {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      this.pauseAnimation();
      const dt = 1 / Math.max(1, anim.fps || 30);
      const next = clamp(this._animTime + dir * dt, 0, anim.duration || 4);
      this.seekAnimation(anim.id, round4(next));
    },

    seekTimelineStart() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      this.pauseAnimation();
      this.seekAnimation(anim.id, 0);
    },

    stopTimeline() {
      this.stopAnimation();
      this._syncTimelinePlayhead();
    },

    toggleAutoKey() {
      this._animAutoKey = !this._animAutoKey;
      this.renderAnimTimeline();
      if (typeof showToast === "function") {
        showToast(this._animAutoKey ? "Gravação de poses ligada: mova, redimensione ou gire para criar quadros." : "Gravação de poses desligada.", "info");
      }
    },

    setTimelineZoom(val) {
      const prev = this._animTimelineZoom;
      this._animTimelineZoom = clamp(Number(val) || 110, 40, 320);
      const inner = this._animTimelineEl?.querySelector(".bat-lanes-inner");
      if (!inner) return;
      const ratio = this._animTimelineZoom / prev;
      inner.querySelectorAll('[style*="left"]').forEach(node => {
        node.style.left = `${parseFloat(node.style.left) * ratio}px`;
        if (node.classList.contains("bat-preset-bar")) node.style.width = `${Math.max(16, parseFloat(node.style.width) * ratio)}px`;
      });
      const dur = Math.max(0.1, this.getActiveTimelineAnimation()?.duration || 4);
      inner.style.width = `${Math.max(480, Math.ceil((dur + 0.5) * this._animTimelineZoom))}px`;
    },

    toggleTimelineFilterSel() {
      this._animTimelineFilterSel = !this._animTimelineFilterSel;
      this.renderAnimTimeline();
    },

    /* ---------- Faixas e seleção bidirecional ---------- */

    _timelineTrackLabel(trk) {
      if (!trk?.target) return "Faixa";
      if (trk.target.kind === "camera") return "Câmera";
      const base = this._animFindBase?.(trk.target.kind, trk.target.id);
      if (!base) return `${trk.target.kind} (ausente)`;
      return this._animTargetLabel?.(trk.target.kind, base) || trk.target.id;
    },

    _timelineTrackProps(trk) {
      const set = new Set();
      if (Array.isArray(trk.keys)) for (const k of trk.keys) set.add(k.prop);
      return [...set].sort();
    },

    selectTimelineTrackTarget(trackId) {
      const anim = this.getActiveTimelineAnimation();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk?.target || trk.target.kind === "camera" || trk.target.kind === "group") return;
      const base = this._animFindBase?.(trk.target.kind, trk.target.id);
      if (!base) return;
      this.selectedItems = [{ kind: trk.target.kind, id: trk.target.id }];
      this.syncSelectionDOMClasses?.();
      this.renderContextBar?.();
      this.positionRotateHandle?.();
      if (this._animTimelineFilterSel) this.renderAnimTimeline();
    },

    toggleTimelineTrackExpand(trackId) {
      if (this._animExpandedTracks.has(trackId)) this._animExpandedTracks.delete(trackId);
      else this._animExpandedTracks.add(trackId);
      this.renderAnimTimeline();
    },

    toggleTimelineTrackFlag(trackId, flag) {
      const anim = this.getActiveTimelineAnimation();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk || !["muted", "solo", "locked"].includes(flag)) return;
      this.pushHistory?.();
      trk[flag] = !trk[flag];
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    deleteTimelineTrack(trackId) {
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      const idx = anim.tracks.findIndex(t => t.id === trackId);
      if (idx < 0) return;
      if (anim.tracks[idx].locked) {
        if (typeof showToast === "function") showToast("Desbloqueie a faixa antes de remover.", "info");
        return;
      }
      this.pushHistory?.();
      anim.tracks.splice(idx, 1);
      this._animSelectedKeys = this._animSelectedKeys.filter(s => s.trackId !== trackId);
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderContextBar?.();
      this.renderAnimTimeline();
    },

    addTrackForSelection() {
      const tgt = this.resolveAnimTarget?.();
      if (!tgt) {
        if (typeof showToast === "function") showToast("Selecione um elemento na Lousa primeiro.", "info");
        return;
      }
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;
      let trk = anim.tracks.find(t => t.target?.kind === tgt.kind && t.target?.id === tgt.id && !t.preset);
      if (!trk) {
        this.pushHistory?.();
        trk = {
          id: `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          target: { kind: tgt.kind, id: tgt.id },
          name: tgt.label,
          muted: false,
          solo: false,
          locked: false,
          keys: []
        };
        anim.tracks.push(trk);
        this.scheduleSave?.();
      }
      this._animExpandedTracks.add(trk.id);
      this.renderContextBar?.();
      this.renderAnimTimeline();
    },

    convertTimelineTrack(trackId) {
      const anim = this.getActiveTimelineAnimation();
      const trk = anim?.tracks.find(t => t.id === trackId);
      if (!trk?.preset || !window.BoardAnimPresets) return;
      const base = this._animFindBase?.(trk.target.kind, trk.target.id);
      this.pushHistory?.();
      window.BoardAnimPresets.convertTrackToKeys(trk, base);
      this._animExpandedTracks.add(trk.id);
      this.scheduleSave?.();
      this.renderAnimTimeline();
      this.renderAnimInspector?.();
    },

    /* ---------- Gravação de poses (Auto-Keyframe & + Quadro) ---------- */

    _basePropValue(kind, base, prop) {
      if (!base) return 0;
      if (prop === "scale" || prop === "scaleX" || prop === "scaleY" || prop === "opacity" || prop === "drawProgress" || prop === "zoom") return base[prop] ?? 1;
      if (prop === "angle") return base.angle ?? 0;
      if (prop === "dx" || prop === "dy" || prop === "flowOffset" || prop === "blur") return base[prop] ?? 0;
      return base[prop] ?? 0;
    },

    recordPoseForItems(itemsPoseList, { pushHistory = true } = {}) {
      if (!Array.isArray(itemsPoseList) || !itemsPoseList.length || !window.BoardAnimCore) return 0;
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return 0;
      const t = round4(clamp(this._animTime || 0, 0, Math.max(0.1, anim.duration || 4)));
      if (pushHistory) this.pushHistory?.();

      let count = 0;
      for (const entry of itemsPoseList) {
        if (!entry?.kind || !entry.props) continue;
        const base = entry.base || this._animFindBase?.(entry.kind, entry.id);
        let trk = anim.tracks.find(tr => tr.target?.kind === entry.kind && tr.target?.id === entry.id && !tr.locked && !tr.preset);
        if (!trk) {
          const presetTrk = anim.tracks.find(tr => tr.target?.kind === entry.kind && tr.target?.id === entry.id && !tr.locked && tr.preset);
          if (presetTrk && window.BoardAnimPresets) {
            window.BoardAnimPresets.convertTrackToKeys(presetTrk, base);
            trk = presetTrk;
          } else {
            trk = {
              id: `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              target: { kind: entry.kind, id: entry.id },
              name: this._animTargetLabel?.(entry.kind, base) || entry.id,
              muted: false,
              solo: false,
              locked: false,
              keys: []
            };
            anim.tracks.push(trk);
          }
        }
        if (!Array.isArray(trk.keys)) trk.keys = [];
        for (const [prop, val] of Object.entries(entry.props)) {
          if (val === undefined || Number.isNaN(val)) continue;
          const hasProp = trk.keys.some(k => k.prop === prop);
          if (!hasProp && t > EPS) {
            window.BoardAnimCore.setKey(trk, { t: 0, prop, v: round4(this._basePropValue(entry.kind, base, prop)), ease: "smooth" });
          }
          window.BoardAnimCore.setKey(trk, { t, prop, v: typeof val === "number" ? round4(val) : val, ease: "smooth" });
          count++;
        }
        this._animExpandedTracks.add(trk.id);
      }

      if (count > 0) {
        if (t > (anim.duration || 0)) anim.duration = round4(t);
        this.scheduleSave?.();
        this.seekAnimation(anim.id, t);
        this.renderContextBar?.();
        this.renderAnimTimeline();
      }
      return count;
    },

    recordSelectedPoseAtCursor() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !window.BoardAnimCore) return;
      const sel = this.selectedItems || [];
      if (!sel.length) {
        if (typeof showToast === "function") showToast("Selecione ao menos um elemento para gravar um quadro-chave.", "info");
        return;
      }
      const pose = window.BoardAnimCore.poseAtTime(this.board, anim, this._animTime || 0);
      const list = [];
      for (const s of sel) {
        const base = this._animFindBase?.(s.kind, s.id);
        if (!base) continue;
        if (s.kind === "node") {
          const np = pose.nodes.get(s.id) || {};
          list.push({
            kind: "node",
            id: s.id,
            base,
            props: {
              x: np.x ?? base.x ?? 0,
              y: np.y ?? base.y ?? 0,
              w: np.w ?? base.w ?? 0,
              h: np.h ?? base.h ?? 0,
              angle: np.angle ?? base.angle ?? 0,
              opacity: np.opacity ?? 1
            }
          });
        } else if (s.kind === "arrow") {
          const ap = pose.arrows.get(s.id) || {};
          list.push({ kind: "arrow", id: s.id, base, props: { opacity: ap.opacity ?? 1, drawProgress: ap.drawProgress ?? 1 } });
        } else if (s.kind === "stroke") {
          const sp = pose.strokes.get(s.id) || {};
          list.push({ kind: "stroke", id: s.id, base, props: { dx: sp.dx ?? 0, dy: sp.dy ?? 0, angle: sp.angle ?? 0, opacity: sp.opacity ?? 1, drawProgress: sp.drawProgress ?? 1 } });
        } else if (s.kind === "cad") {
          const cp = pose.cadShapes.get(s.id) || {};
          list.push({ kind: "cad", id: s.id, base, props: { dx: cp.dx ?? 0, dy: cp.dy ?? 0, angle: cp.angle ?? 0, opacity: cp.opacity ?? 1, drawProgress: cp.drawProgress ?? 1 } });
        }
      }
      const n = this.recordPoseForItems(list, { pushHistory: true });
      if (n && typeof showToast === "function") showToast(`Quadro-chave gravado em ${(this._animTime || 0).toFixed(2)}s.`, "success");
    },

    /* ---------- Câmera animada e atalhos de enquadramento ---------- */

    computeViewportForBox(box, pad = 48) {
      const vp = document.getElementById("board-viewport");
      if (!box || !vp) return null;
      const W = Math.max(100, vp.clientWidth || window.innerWidth || 1280);
      const H = Math.max(100, vp.clientHeight || window.innerHeight || 720);
      const bw = Math.max(10, box.maxX - box.minX);
      const bh = Math.max(10, box.maxY - box.minY);
      const availW = Math.max(40, W - pad * 2);
      const availH = Math.max(40, H - pad * 2);
      const zoom = clamp(Math.min(availW / bw, availH / bh), 0.01, 4);
      const panX = (W - bw * zoom) / 2 - box.minX * zoom;
      const panY = (H - bh * zoom) / 2 - box.minY * zoom;
      return { panX: round4(panX), panY: round4(panY), zoom: round4(zoom) };
    },

    ensureCameraTrack(anim) {
      if (!anim) return null;
      let trk = anim.tracks.find(t => t.target?.kind === "camera");
      if (!trk) {
        trk = {
          id: `trk_cam_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          target: { kind: "camera" },
          name: "Câmera",
          muted: false,
          solo: false,
          locked: false,
          keys: []
        };
        anim.tracks.push(trk);
      }
      if (!Array.isArray(trk.keys)) trk.keys = [];
      return trk;
    },

    recordCameraPoseAtCursor(vp = null, { pushHistory = true } = {}) {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !window.BoardAnimCore || !this.board) return false;
      const targetVp = vp || this.board.viewport || { panX: 0, panY: 0, zoom: 1 };
      const t = round4(clamp(this._animTime || 0, 0, Math.max(0.1, anim.duration || 4)));
      if (pushHistory) this.pushHistory?.();
      const trk = this.ensureCameraTrack(anim);
      if (trk.locked) {
        if (typeof showToast === "function") showToast("Desbloqueie a faixa de Câmera para gravar.", "info");
        return false;
      }
      const restVp = this._animSavedViewport || this.board.viewport || { panX: 0, panY: 0, zoom: 1 };
      for (const prop of ["panX", "panY", "zoom"]) {
        if (!trk.keys.some(k => k.prop === prop) && t > EPS) {
          window.BoardAnimCore.setKey(trk, { t: 0, prop, v: round4(restVp[prop] ?? (prop === "zoom" ? 1 : 0)), ease: "smooth" });
        }
        window.BoardAnimCore.setKey(trk, { t, prop, v: round4(targetVp[prop] ?? (prop === "zoom" ? 1 : 0)), ease: "smooth" });
      }
      this._animExpandedTracks.add(trk.id);
      this.scheduleSave?.();
      this.seekAnimation(anim.id, t);
      this.renderAnimTimeline();
      return true;
    },

    frameSelectionInCamera() {
      const sel = this.selectedItems || [];
      if (!sel.length) {
        if (typeof showToast === "function") showToast("Selecione ao menos um elemento para enquadrar.", "info");
        return;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const s of sel) {
        const item = this.findItem?.(s.kind, s.id);
        const b = item && this.getElementBox?.(s.kind, item);
        if (!b) continue;
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      if (!Number.isFinite(minX)) return;
      const vp = this.computeViewportForBox({ minX, minY, maxX, maxY }, 56);
      if (vp && this.recordCameraPoseAtCursor(vp)) {
        if (typeof showToast === "function") showToast("Câmera enquadrada na seleção.", "success");
      }
    },

    frameSlideInCamera() {
      if (!this.board) return;
      const frames = (this.board.nodes || []).filter(n => n.type === "frame");
      let frame = (this.selectedItems || [])
        .filter(s => s.kind === "node")
        .map(s => this.findItem?.("node", s.id))
        .find(n => n?.type === "frame");
      if (!frame && (this.selectedItems || []).length) {
        const s0 = this.selectedItems[0];
        const b = this.getElementBox?.(s0.kind, this.findItem?.(s0.kind, s0.id));
        if (b) frame = frames.find(f => b.minX >= f.x && b.minY >= f.y && b.maxX <= f.x + f.w && b.maxY <= f.y + f.h);
      }
      if (!frame && frames.length === 1) frame = frames[0];
      if (!frame) {
        if (typeof showToast === "function") showToast("Selecione uma região/slide para enquadrar.", "info");
        return;
      }
      const vp = this.computeViewportForBox({ minX: frame.x, minY: frame.y, maxX: frame.x + frame.w, maxY: frame.y + frame.h }, 0);
      if (vp && this.recordCameraPoseAtCursor(vp)) {
        if (typeof showToast === "function") showToast(`Câmera enquadrada em "${frame.text || "Slide"}".`, "success");
      }
    },

    /* ---------- Marcadores (M) ---------- */

    async addAnimMarkerAtCursor() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !window.BoardAnimCore) return;
      const num = (anim.marks?.length || 0) + 1, at = round4(this._animTime || 0); // o cursor de quando a pessoa pediu
      const label = await this.askBoard({ title: "Nome do marcador", value: `Marcador ${num}`, ok: "Adicionar" });
      const now = this.getAnimations().find(a => a.id === anim.id);
      if (label === null || !now) return;
      this.pushHistory?.();
      window.BoardAnimCore.addMark(now, { t: at, label: label.trim() || `Marcador ${num}`, color: "#f59e0b" });
      this.scheduleSave?.();
      this.renderAnimTimeline();
    },

    jumpToAnimMarker(markId) {
      const anim = this.getActiveTimelineAnimation();
      const mark = anim?.marks?.find(m => m.id === markId);
      if (!mark) return;
      this.pauseAnimation();
      this.seekAnimation(anim.id, mark.t);
    },

    async editAnimMarker(markId, event) {
      if (event) event.preventDefault();
      const anim = this.getActiveTimelineAnimation();
      const mark = anim?.marks?.find(m => m.id === markId);
      if (!mark || !window.BoardAnimCore) return;
      const next = await this.askBoard({ title: "Renomear marcador (vazio apaga)", value: mark.label });
      const now = this.getAnimations().find(a => a.id === anim.id), kept = now?.marks?.find(m => m.id === markId);
      if (next === null || !kept) return;
      this.pushHistory?.();
      if (!next.trim()) window.BoardAnimCore.removeMark(now, markId);
      else kept.label = next.trim();
      this.scheduleSave?.();
      this.renderAnimTimeline();
    },

    /* ---------- Seleção e edição de quadros-chave ---------- */

    _isKeySelected(trackId, prop, t) {
      return this._animSelectedKeys.some(s => s.trackId === trackId && s.prop === prop && Math.abs(s.t - t) <= EPS);
    },

    _selectedIndicesForTrack(trk) {
      if (!trk || !Array.isArray(trk.keys)) return [];
      const out = [];
      trk.keys.forEach((k, idx) => {
        if (this._isKeySelected(trk.id, k.prop, k.t)) out.push(idx);
      });
      return out;
    },

    onTimelineKeyPointerDown(e, trackId, prop, t) {
      if (e.button !== 0) return;
      e.stopPropagation();
      const anim = this.getActiveTimelineAnimation();
      const trk = anim?.tracks.find(tr => tr.id === trackId);
      if (!trk) return;
      const numT = Number(t);

      if (e.shiftKey) {
        const exists = this._animSelectedKeys.findIndex(s => s.trackId === trackId && s.prop === prop && Math.abs(s.t - numT) <= EPS);
        if (exists >= 0) this._animSelectedKeys.splice(exists, 1);
        else this._animSelectedKeys.push({ trackId, prop, t: numT });
      } else if (!this._isKeySelected(trackId, prop, numT)) {
        this._animSelectedKeys = [{ trackId, prop, t: numT }];
      }

      if (!trk.locked && Array.isArray(trk.keys)) {
        const startX = e.clientX;
        const origByTrack = new Map();
        for (const s of this._animSelectedKeys) {
          const tObj = anim.tracks.find(tr => tr.id === s.trackId);
          if (!tObj || tObj.locked || !Array.isArray(tObj.keys)) continue;
          if (!origByTrack.has(s.trackId)) origByTrack.set(s.trackId, JSON.parse(JSON.stringify(tObj.keys)));
        }
        const dragItems = [...this._animSelectedKeys];
        let pushed = false;
        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          if (!pushed && Math.abs(dx) < 3) return;
          if (!pushed) {
            this.pushHistory?.();
            pushed = true;
          }
          const rawDt = dx / Math.max(10, this._animTimelineZoom);
          const snap = ev.altKey ? 0 : 1 / Math.max(1, anim.fps || 30);
          const dt = snap > 0 ? Math.round(rawDt / snap) * snap : rawDt;
          const nextSel = [];
          for (const [tid, origKeys] of origByTrack) {
            const tObj = anim.tracks.find(tr => tr.id === tid);
            if (!tObj) continue;
            tObj.keys = JSON.parse(JSON.stringify(origKeys));
            const idxs = [];
            tObj.keys.forEach((k, idx) => {
              if (dragItems.some(s => s.trackId === tid && s.prop === k.prop && Math.abs(s.t - k.t) <= EPS)) idxs.push(idx);
            });
            window.BoardAnimCore.moveKeys(tObj, idxs, dt, { snapStep: snap });
          }
          for (const s of dragItems) {
            if (origByTrack.has(s.trackId)) {
              // mesma conta de moveKeys, que também encaixa na grade
              let moved = Math.max(0, s.t + dt);
              if (dt !== 0 && snap > 0) moved = Math.round(moved / snap) * snap;
              nextSel.push({ trackId: s.trackId, prop: s.prop, t: round4(moved) });
            } else {
              nextSel.push(s);
            }
          }
          this._animSelectedKeys = nextSel;
          this.scheduleSave?.();
          if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
          this.renderAnimTimeline();
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          this.renderAnimTimeline();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      } else {
        this.renderAnimTimeline();
      }
    },

    setSelectedKeysEase(easeName) {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animSelectedKeys.length) return;
      this.pushHistory?.();
      for (const s of this._animSelectedKeys) {
        const trk = anim.tracks.find(tr => tr.id === s.trackId);
        if (!trk || trk.locked || !Array.isArray(trk.keys)) continue;
        const k = trk.keys.find(item => item.prop === s.prop && Math.abs(item.t - s.t) <= EPS);
        if (k) k.ease = easeName;
      }
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    copySelectedAnimKeys() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animSelectedKeys.length) return;
      const items = [];
      let minT = Infinity;
      for (const s of this._animSelectedKeys) {
        const trk = anim.tracks.find(tr => tr.id === s.trackId);
        const k = trk?.keys?.find(item => item.prop === s.prop && Math.abs(item.t - s.t) <= EPS);
        if (!k) continue;
        if (k.t < minT) minT = k.t;
        items.push({ trackId: s.trackId, prop: k.prop, t: k.t, v: k.v, ease: k.ease || "smooth" });
      }
      if (!items.length) return;
      this._animCopiedKeys = items.map(item => ({ ...item, dt: round4(item.t - minT) }));
      if (typeof showToast === "function") showToast(`${items.length} ${items.length === 1 ? "quadro copiado" : "quadros copiados"}.`, "info");
    },

    pasteAnimKeysAtCursor() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animCopiedKeys.length || !window.BoardAnimCore) return;
      this.pushHistory?.();
      const baseT = this._animTime || 0;
      const newSel = [];
      for (const c of this._animCopiedKeys) {
        const trk = anim.tracks.find(tr => tr.id === c.trackId && !tr.locked);
        if (!trk) continue;
        const t = round4(baseT + c.dt);
        window.BoardAnimCore.setKey(trk, { t, prop: c.prop, v: c.v, ease: c.ease });
        newSel.push({ trackId: trk.id, prop: c.prop, t });
      }
      this._animSelectedKeys = newSel;
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    invertSelectedAnimKeys() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animSelectedKeys.length || !window.BoardAnimCore) return;
      this.pushHistory?.();
      const nextSel = [];
      for (const trk of anim.tracks) {
        if (trk.locked) continue;
        const idxs = this._selectedIndicesForTrack(trk);
        if (idxs.length < 2) continue;
        let minT = Infinity, maxT = -Infinity;
        for (const i of idxs) {
          minT = Math.min(minT, trk.keys[i].t);
          maxT = Math.max(maxT, trk.keys[i].t);
        }
        const mirrored = idxs.map(i => ({ trackId: trk.id, prop: trk.keys[i].prop, t: round4(Math.max(0, minT + maxT - trk.keys[i].t)) }));
        window.BoardAnimCore.invertKeys(trk, idxs);
        nextSel.push(...mirrored);
      }
      if (nextSel.length) this._animSelectedKeys = nextSel;
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    distributeSelectedAnimKeys() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animSelectedKeys.length || !window.BoardAnimCore) return;
      this.pushHistory?.();
      for (const trk of anim.tracks) {
        if (trk.locked) continue;
        const idxs = this._selectedIndicesForTrack(trk);
        if (idxs.length >= 3) window.BoardAnimCore.distributeKeys(trk, idxs);
      }
      this._animSelectedKeys = [];
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    deleteSelectedAnimKeys() {
      const anim = this.getActiveTimelineAnimation();
      if (!anim || !this._animSelectedKeys.length || !window.BoardAnimCore) return;
      this.pushHistory?.();
      for (const s of this._animSelectedKeys) {
        const trk = anim.tracks.find(tr => tr.id === s.trackId && !tr.locked);
        if (!trk) continue;
        window.BoardAnimCore.removeKey(trk, s.prop, s.t, EPS);
      }
      this._animSelectedKeys = [];
      this.scheduleSave?.();
      if (this._animPoseActive) this.seekAnimation(anim.id, this._animTime);
      this.renderAnimTimeline();
    },

    /* ---------- Scrubbing, resize e sync leve ---------- */

    _syncTimelinePlayhead() {
      const el = this._animTimelineEl;
      if (!el || !this._animTimelineOpen) return;
      const anim = this.getAnimation(this._animId) || this.getAnimations()[0];
      const dur = anim?.duration || 4;
      const t = clamp(this._animTime || 0, 0, Math.max(dur, this._animTime || 0));
      const needle = el.querySelector("[data-anim-playhead]");
      if (needle) needle.style.left = `${(t * this._animTimelineZoom).toFixed(1)}px`;
      const readout = el.querySelector("[data-anim-time-readout]");
      if (readout) readout.textContent = `${(this._animTime || 0).toFixed(2)}s / ${dur.toFixed(2)}s`;
      const playBtn = el.querySelector("[data-anim-play-btn]");
      if (playBtn) {
        playBtn.title = this._animPlaying ? "Pausar (Espaço)" : "Tocar (Espaço)";
        playBtn.setAttribute("aria-label", playBtn.title);
        playBtn.dataset.active = String(!!this._animPlaying);
        playBtn.innerHTML = this._animPlaying
          ? `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`
          : `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`;
      }
    },

    _bindTimelineRulerScrub(ruler) {
      if (!ruler) return;
      const seekFromEvent = (e) => {
        const anim = this.getActiveTimelineAnimation();
        if (!anim) return;
        const rect = ruler.getBoundingClientRect();
        const x = clamp(e.clientX - rect.left, 0, Math.max(1, (anim.duration || 4) * this._animTimelineZoom));
        const rawT = x / this._animTimelineZoom;
        const snap = e.altKey ? 0 : 1 / Math.max(1, anim.fps || 30);
        const t = snap > 0 ? Math.round(rawT / snap) * snap : rawT;
        this.seekAnimation(anim.id, round4(clamp(t, 0, anim.duration || 4)));
      };
      ruler.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".bat-marker")) return;
        if (e.button !== 0) return;
        e.preventDefault();
        this.pauseAnimation();
        this._animScrubbing = true;
        seekFromEvent(e);
        const onMove = (ev) => { if (this._animScrubbing) seekFromEvent(ev); };
        const onUp = () => {
          this._animScrubbing = false;
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    },

    _bindTimelineResize(handle, win) {
      if (!handle || !win) return;
      handle.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const startY = e.clientY;
        const startH = win.getBoundingClientRect().height;
        const onMove = (ev) => {
          const h = clamp(startH + (startY - ev.clientY), 168, Math.max(240, window.innerHeight - 140));
          this._animTimelineHeight = Math.round(h);
          win.style.height = `${this._animTimelineHeight}px`;
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    },

    /* ---------- Renderização ---------- */

    renderAnimTimeline() {
      const el = this._ensureTimelineEl();
      if (!el || !this._animTimelineOpen) return;
      const anims = this.getAnimations();
      const anim = this.getActiveTimelineAnimation();
      if (!anim) return;

      const dur = Math.max(0.1, anim.duration || 4);
      const zoom = this._animTimelineZoom;
      const laneW = Math.max(480, Math.ceil((dur + 0.5) * zoom));
      const selSet = new Set((this.selectedItems || []).map(s => `${s.kind}:${s.id}`));
      const tracks = (anim.tracks || []).filter(t => {
        if (!this._animTimelineFilterSel || !selSet.size) return true;
        return t.target && selSet.has(`${t.target.kind}:${t.target.id}`);
      });

      const leftScroll = el.querySelector(".bat-labels-scroll")?.scrollTop || 0;
      const rightScrollTop = el.querySelector(".bat-lanes-scroll")?.scrollTop || 0;
      const rightScrollLeft = el.querySelector(".bat-lanes-scroll")?.scrollLeft || 0;

      // Régua
      const tickStep = zoom >= 180 ? 0.25 : (zoom >= 90 ? 0.5 : 1);
      const ticks = [];
      for (let t = 0; t <= dur + 1e-4; t += tickStep) {
        const isMajor = Math.abs(t - Math.round(t)) < 1e-3 || tickStep >= 1;
        ticks.push(`<div class="bat-tick${isMajor ? " is-major" : ""}" style="left:${(t * zoom).toFixed(1)}px">${isMajor ? `<span>${Number(t.toFixed(1))}s</span>` : ""}</div>`);
      }

      const markers = (anim.marks || []).map(m => `
        <button type="button" class="bat-marker" style="left:${(m.t * zoom).toFixed(1)}px;--m-color:${esc(m.color || "#f59e0b")}"
          title="${esc(m.label)} (${m.t.toFixed(2)}s) · Clique: ir · Botão direito: editar/apagar"
          onclick="event.stopPropagation(); BoardEditor.jumpToAnimMarker('${esc(m.id)}')"
          oncontextmenu="BoardEditor.editAnimMarker('${esc(m.id)}', event)">
          <span>${esc(m.label)}</span>
        </button>`).join("");

      const hasSelKeys = this._animSelectedKeys.length > 0;
      const activePathTrk = this._getActiveMotionPathTrack?.() || null;
      let selEase = "smooth";
      if (hasSelKeys) {
        const s0 = this._animSelectedKeys[0];
        const t0 = anim.tracks.find(tr => tr.id === s0.trackId);
        const k0 = t0?.keys?.find(k => k.prop === s0.prop && Math.abs(k.t - s0.t) <= EPS);
        if (k0?.ease) selEase = k0.ease;
      }

      const labelsHtml = [];
      const lanesHtml = [];

      for (const trk of tracks) {
        const lbl = this._timelineTrackLabel(trk);
        const props = this._timelineTrackProps(trk);
        const expanded = this._animExpandedTracks.has(trk.id);
        const isPreset = !!trk.preset;
        const badge = isPreset ? (window.BoardAnimPresets?.get(trk.preset.id)?.label || "Preset") : `${trk.keys?.length || 0}q`;
        const isTargetSel = trk.target && selSet.has(`${trk.target.kind}:${trk.target.id}`);

        labelsHtml.push(`
          <div class="bat-row bat-label-row${isTargetSel ? " is-target-sel" : ""}${trk.muted ? " is-muted" : ""}${trk.locked ? " is-locked" : ""}">
            <button type="button" class="bat-exp" onclick="BoardEditor.toggleTimelineTrackExpand('${esc(trk.id)}')" title="${expanded ? "Recolher" : "Expandir"} propriedades" aria-label="Expandir propriedades">${expanded ? "▾" : "▸"}</button>
            <button type="button" class="bat-name" onclick="BoardEditor.selectTimelineTrackTarget('${esc(trk.id)}')" title="${esc(lbl)} (${esc(badge)})">
              <span class="truncate">${esc(lbl)}</span>
              <span class="bat-badge">${esc(badge)}</span>
            </button>
            <button type="button" class="bat-flag${trk.muted ? " is-on" : ""}" onclick="BoardEditor.toggleTimelineTrackFlag('${esc(trk.id)}','muted')" title="Silenciar (mute)" aria-label="Silenciar">M</button>
            <button type="button" class="bat-flag is-solo${trk.solo ? " is-on" : ""}" onclick="BoardEditor.toggleTimelineTrackFlag('${esc(trk.id)}','solo')" title="Solo" aria-label="Solo">S</button>
            ${trk.target?.kind === "node" ? `<button type="button" class="bat-flag is-path${trk.motionPath?.enabled ? " is-on" : ""}" onclick="BoardEditor.toggleTrackMotionPath('${esc(trk.id)}')" title="Caminho de movimento (curva Bézier)" aria-label="Caminho de movimento">〰</button>` : ""}
            <button type="button" class="bat-flag${trk.locked ? " is-on" : ""}" onclick="BoardEditor.toggleTimelineTrackFlag('${esc(trk.id)}','locked')" title="Travar" aria-label="Travar">${trk.locked ? "🔒" : "🔓"}</button>
            <button type="button" class="bat-flag is-del" onclick="BoardEditor.deleteTimelineTrack('${esc(trk.id)}')" title="Remover faixa" aria-label="Remover faixa">×</button>
          </div>`);

        let summaryInner = "";
        if (isPreset) {
          const st = (Number(trk.preset.start) || 0) + (Number(trk.preset.delay) || 0);
          const d = Math.max(0.05, Number(trk.preset.duration) || 0.6);
          summaryInner = `<button type="button" class="bat-preset-bar" style="left:${(st * zoom).toFixed(1)}px;width:${Math.max(16, d * zoom).toFixed(1)}px"
            title="${esc(badge)} (${st.toFixed(2)}s → ${(st + d).toFixed(2)}s) · Clique para converter em quadros-chave"
            onclick="BoardEditor.convertTimelineTrack('${esc(trk.id)}')">${esc(badge)}</button>`;
        } else if (Array.isArray(trk.keys)) {
          const times = [...new Set(trk.keys.map(k => round4(k.t)))];
          summaryInner = times.map(tt => {
            const anySel = trk.keys.some(k => Math.abs(k.t - tt) <= EPS && this._isKeySelected(trk.id, k.prop, k.t));
            return `<span class="bat-diamond is-summary${anySel ? " is-sel" : ""}" style="left:${(tt * zoom).toFixed(1)}px" title="${tt.toFixed(2)}s"></span>`;
          }).join("");
        }
        lanesHtml.push(`<div class="bat-row bat-lane-row${isTargetSel ? " is-target-sel" : ""}${trk.muted ? " is-muted" : ""}">${summaryInner}</div>`);

        if (expanded) {
          const listProps = props.length ? props : (DEFAULT_PROPS[trk.target?.kind] || ["x", "y", "opacity"]).slice(0, 4);
          for (const prop of listProps) {
            labelsHtml.push(`
              <div class="bat-row bat-label-row is-sub">
                <span class="bat-prop-name">${esc(PROP_LABELS[prop] || prop)}</span>
              </div>`);
            const keys = (trk.keys || []).filter(k => k.prop === prop);
            const diamonds = keys.map(k => {
              const sel = this._isKeySelected(trk.id, k.prop, k.t);
              return `<button type="button" class="bat-diamond${sel ? " is-sel" : ""}"
                style="left:${(k.t * zoom).toFixed(1)}px"
                title="${esc(PROP_LABELS[prop] || prop)} = ${esc(k.v)} em ${k.t.toFixed(2)}s (${esc(k.ease || "smooth")})"
                onpointerdown="BoardEditor.onTimelineKeyPointerDown(event,'${esc(trk.id)}','${esc(k.prop)}',${k.t})"></button>`;
            }).join("");
            lanesHtml.push(`<div class="bat-row bat-lane-row is-sub">${diamonds}</div>`);
          }
        }
      }

      el.innerHTML = `
        <div class="bat-resize-handle" title="Arraste para redimensionar"></div>
        <header class="bat-head">
          <div class="bat-head-group">
            <select class="bat-select" aria-label="Animação ativa" onchange="BoardEditor.selectTimelineAnimation(this.value)">
              ${anims.map(a => `<option value="${esc(a.id)}"${a.id === anim.id ? " selected" : ""}>${esc(a.name)}</option>`).join("")}
            </select>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.createTimelineAnimation()" title="Nova animação">+ Nova</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.renameTimelineAnimation()" title="Renomear">Renomear</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.duplicateTimelineAnimation()" title="Duplicar">Duplicar</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm bat-danger-btn" onclick="BoardEditor.deleteTimelineAnimation()" title="Apagar animação">Apagar</button>
          </div>
          <div class="bat-head-group mr-9">
            <label class="bat-inline-field"><span>Dur (s)</span><input type="number" step="0.5" min="0.1" value="${dur}" onchange="BoardEditor.setTimelineAnimProp('duration',this.value)"></label>
            <label class="bat-inline-field"><span>FPS</span><input type="number" step="1" min="1" max="120" value="${anim.fps || 30}" onchange="BoardEditor.setTimelineAnimProp('fps',this.value)"></label>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.openAnimExportModal?.('${esc(anim.id)}')" title="Exportar vídeo, GIF ou sequência de PNGs">Exportar</button>
          </div>
          <button type="button" onclick="BoardEditor.closeAnimTimeline()" class="radial-ed-close-btn" title="Fechar linha do tempo" aria-label="Fechar linha do tempo">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </header>

        <div class="bat-transport">
          <div class="bat-head-group">
            <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn" onclick="BoardEditor.seekTimelineStart()" title="Início" aria-label="Início">⏮</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn" onclick="BoardEditor.stepTimelineFrame(-1)" title="Quadro anterior (,)" aria-label="Quadro anterior">◀</button>
            <button type="button" data-anim-play-btn class="nav-icon-3d header-action-3d kb-win-icon-btn" onclick="BoardEditor.toggleTimelinePlay()" title="Tocar (Espaço)" aria-label="Tocar"></button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn" onclick="BoardEditor.stepTimelineFrame(1)" title="Próximo quadro (.)" aria-label="Próximo quadro">▶|</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-icon-btn" onclick="BoardEditor.stopTimeline()" title="Parar e restaurar" aria-label="Parar e restaurar">⏹</button>
            <span data-anim-time-readout class="bat-time">${(this._animTime || 0).toFixed(2)}s / ${dur.toFixed(2)}s</span>
            <select class="bat-select is-compact" title="Velocidade" onchange="BoardEditor.setTimelineAnimProp('speed',this.value)">
              ${SPEEDS.map(s => `<option value="${s}"${Math.abs((anim.speed || 1) - s) < 0.01 ? " selected" : ""}>${s}×</option>`).join("")}
            </select>
            <select class="bat-select is-compact" title="Repetição" onchange="BoardEditor.setTimelineAnimProp('loop',this.value)">
              ${LOOPS.map(([id, lbl]) => `<option value="${id}"${anim.loop === id ? " selected" : ""}>${lbl}</option>`).join("")}
            </select>
          </div>
          <div class="bat-head-group">
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm bat-rec-btn${this._animAutoKey ? " is-recording" : ""}" onclick="BoardEditor.toggleAutoKey()" title="Gravar poses automaticamente ao mover, redimensionar ou girar">● Gravar poses</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.recordSelectedPoseAtCursor()" title="Gravar quadro-chave da seleção (K)">+ Quadro (K)</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.addAnimMarkerAtCursor()" title="Adicionar marcador (M)">+ Marcador (M)</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" data-active="${!!this._animOnionEnabled}" onclick="BoardEditor.toggleAnimOnion()" title="Onion Skin (fantasmas anterior e próximo)">Onion</button>
            ${this._animOnionEnabled ? `
              <label class="bat-inline-field" title="Quadros anteriores"><span>Ant</span><input type="number" step="1" min="0" max="5" value="${this._animOnionPrev ?? 2}" onchange="BoardEditor.setAnimOnionOption('prev',this.value)"></label>
              <label class="bat-inline-field" title="Quadros seguintes"><span>Próx</span><input type="number" step="1" min="0" max="5" value="${this._animOnionNext ?? 2}" onchange="BoardEditor.setAnimOnionOption('next',this.value)"></label>
              <label class="bat-inline-field" title="Passo em segundos"><span>Passo</span><input type="number" step="0.05" min="0.02" max="2" value="${this._animOnionStep ?? 0.25}" onchange="BoardEditor.setAnimOnionOption('step',this.value)"></label>
            ` : ""}
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" data-active="${!!this._animCurveEditorOpen}" onclick="BoardEditor.toggleAnimCurveEditor()" title="Editor de curvas Bézier">Curvas</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" data-active="${this._animTimelineFilterSel}" onclick="BoardEditor.toggleTimelineFilterSel()" title="Filtrar pela seleção atual">Só seleção</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.addTrackForSelection()" title="Adicionar faixa para o elemento selecionado">+ Faixa</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.recordCameraPoseAtCursor()" title="Gravar posição atual da câmera neste tempo">+ Câmera</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.frameSelectionInCamera()" title="Enquadrar seleção na câmera">Enq. seleção</button>
            <button type="button" class="nav-icon-3d header-action-3d kb-win-btn is-sm" onclick="BoardEditor.frameSlideInCamera()" title="Enquadrar região/slide na câmera">Enq. slide</button>
            <label class="bat-inline-field" title="Zoom da régua"><span>Zoom</span><input type="range" min="40" max="320" step="10" value="${zoom}" oninput="BoardEditor.setTimelineZoom(this.value)" onchange="BoardEditor.renderAnimTimeline()"></label>
          </div>
        </div>

        ${hasSelKeys ? `
          <div class="bat-keybar">
            <span>${this._animSelectedKeys.length} ${this._animSelectedKeys.length === 1 ? "quadro selecionado" : "quadros selecionados"}</span>
            <select class="bat-select is-compact" title="Curva dos quadros selecionados" onchange="BoardEditor.setSelectedKeysEase(this.value)">
              ${EASINGS.map(([id, lbl]) => `<option value="${id}"${selEase === id ? " selected" : ""}>${lbl}</option>`).join("")}
            </select>
            <button type="button" class="bat-keybtn" aria-label="Copiar quadros selecionados" onclick="BoardEditor.copySelectedAnimKeys()">Copiar</button>
            <button type="button" class="bat-keybtn" aria-label="Colar quadros no cursor" onclick="BoardEditor.pasteAnimKeysAtCursor()"${this._animCopiedKeys.length ? "" : " disabled"}>Colar</button>
            <button type="button" class="bat-keybtn" aria-label="Inverter quadros selecionados" onclick="BoardEditor.invertSelectedAnimKeys()">Inverter</button>
            <button type="button" class="bat-keybtn" aria-label="Distribuir quadros selecionados" onclick="BoardEditor.distributeSelectedAnimKeys()">Distribuir</button>
            <button type="button" class="bat-keybtn is-danger" aria-label="Apagar quadros selecionados" onclick="BoardEditor.deleteSelectedAnimKeys()">Apagar</button>
          </div>
        ` : ""}

        ${activePathTrk ? `
          <div class="bat-pathbar">
            <span>Trajetória: <b>${esc(this._timelineTrackLabel(activePathTrk))}</b></span>
            <label class="bat-check"><input type="checkbox"${activePathTrk.motionPath?.orientToPath ? " checked" : ""} onchange="BoardEditor.toggleMotionPathOrient('${esc(activePathTrk.id)}')"><span>Seguir tangente</span></label>
            <button type="button" class="bat-keybtn" onclick="BoardEditor.addPointToMotionPath('${esc(activePathTrk.id)}')">+ Ponto</button>
            <button type="button" class="bat-keybtn is-danger" onclick="BoardEditor.clearTrackMotionPath('${esc(activePathTrk.id)}')">Limpar trajetória</button>
            <span class="bat-path-hint">Duplo clique na curva adiciona ponto · Botão direito remove · Shift espelha alças</span>
          </div>
        ` : ""}

        ${this._animCurveEditorOpen && this.renderCurveEditorHtml ? this.renderCurveEditorHtml(anim) : ""}

        <div class="bat-body">
          <div class="bat-labels">
            <div class="bat-corner">Faixas (${tracks.length})</div>
            <div class="bat-labels-scroll">${labelsHtml.length ? labelsHtml.join("") : `<div class="bat-empty">Sem faixas. Use <b>+ Faixa</b> ou <b>● Gravar poses</b>.</div>`}</div>
          </div>
          <div class="bat-lanes-scroll">
            <div class="bat-lanes-inner" style="width:${laneW}px">
              <div class="bat-ruler">${ticks.join("")}${markers}</div>
              <div class="bat-lanes">${lanesHtml.join("")}</div>
              <div class="bat-playhead" data-anim-playhead style="left:${((this._animTime || 0) * zoom).toFixed(1)}px"></div>
            </div>
          </div>
        </div>
      `;

      const labelsScrollEl = el.querySelector(".bat-labels-scroll");
      const lanesScrollEl = el.querySelector(".bat-lanes-scroll");
      if (labelsScrollEl) labelsScrollEl.scrollTop = leftScroll;
      if (lanesScrollEl) {
        lanesScrollEl.scrollTop = rightScrollTop;
        lanesScrollEl.scrollLeft = rightScrollLeft;
      }
      if (labelsScrollEl && lanesScrollEl) {
        let syncing = false;
        lanesScrollEl.addEventListener("scroll", () => {
          if (syncing) return;
          syncing = true;
          labelsScrollEl.scrollTop = lanesScrollEl.scrollTop;
          syncing = false;
        });
        labelsScrollEl.addEventListener("scroll", () => {
          if (syncing) return;
          syncing = true;
          lanesScrollEl.scrollTop = labelsScrollEl.scrollTop;
          syncing = false;
        });
      }

      this._bindTimelineRulerScrub(el.querySelector(".bat-ruler"));
      this._bindTimelineResize(el.querySelector(".bat-resize-handle"), el);
      this.bindCurveEditorEvents?.(el, anim);
      this.renderAnimStageOverlays?.();
      this._syncTimelinePlayhead();
    }
  });
})();
