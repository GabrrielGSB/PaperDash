/* Inspetor rápido de animações de elementos da Lousa (Etapa 2).
 * Janela flutuante em vidro 3D (.radial-ed-win) com botões .header-action-3d.
 */
(() => {
  if (typeof BoardEditor === "undefined") return;

  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(String(s ?? "")) : String(s ?? ""));
  const TRIGGERS = [
    ["on-click", "Ao clicar"],
    ["with-previous", "Com anterior"],
    ["after-previous", "Após anterior"],
    ["on-slide-enter", "Ao entrar no slide"],
    ["continuous", "Contínuo"]
  ];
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
  const LOOPS = [
    ["once", "Uma vez"],
    ["loop", "Loop contínuo"],
    ["pingpong", "Vai e volta"],
    ["repeat", "Repetir N×"]
  ];

  Object.assign(BoardEditor, {
    _animInspectorTarget: null,
    _animInspectorCat: "enter",
    _animInspectorTrackId: null,
    _animInspectorEl: null,
    _animPreviewActive: false,

    ensureDefaultAnimation() {
      const list = this.getAnimations();
      if (this._animId) {
        const cur = list.find(a => a.id === this._animId);
        if (cur) return cur;
      }
      if (list.length) return list[0];
      const id = this.addAnimation({ name: "Animação 1", duration: 4, loop: "once", tracks: [] });
      return this.getAnimation(id);
    },

    resolveAnimTarget(explicitTarget = null) {
      if (explicitTarget && explicitTarget.kind && explicitTarget.id) {
        const base = this._animFindBase(explicitTarget.kind, explicitTarget.id);
        return base ? { ...explicitTarget, label: this._animTargetLabel(explicitTarget.kind, base), base } : null;
      }
      const sel = this.selectedItems || [];
      if (!sel.length) return null;
      if (sel.length === 1) {
        const s = sel[0];
        const base = this._animFindBase(s.kind, s.id);
        return base ? { kind: s.kind, id: s.id, label: this._animTargetLabel(s.kind, base), base } : null;
      }
      const gInfo = this.getSelectionGroupInfo?.();
      if (gInfo?.isSingleGroup && gInfo.groupIds.size === 1) {
        const gid = [...gInfo.groupIds][0];
        return { kind: "group", id: gid, label: "Grupo selecionado", base: null };
      }
      const first = sel[0];
      const base = this._animFindBase(first.kind, first.id);
      return base ? { kind: first.kind, id: first.id, label: this._animTargetLabel(first.kind, base), base } : null;
    },

    _animFindBase(kind, id) {
      if (!this.board) return null;
      if (kind === "node") return (this.board.nodes || []).find(n => n.id === id) || null;
      if (kind === "arrow") return (this.board.arrows || []).find(a => a.id === id) || null;
      if (kind === "stroke") return (this.board.strokes || []).find(s => s.id === id) || null;
      if (kind === "cad") return (this.board.cadShapes || []).find(c => c.id === id) || null;
      if (kind === "group") return { id };
      return null;
    },

    _animTargetLabel(kind, item) {
      if (kind === "group") return "Grupo";
      if (kind === "arrow") return item?.tailText?.trim() || "Seta";
      if (kind === "stroke") return "Traço livre";
      if (kind === "cad") return "Desenho CAD";
      const txt = String(item?.text || "").replace(/\s+/g, " ").trim();
      if (txt) return txt.length > 24 ? `${txt.slice(0, 23)}…` : txt;
      const names = { postit: "Post-it", text: "Texto", rect: "Retângulo", ellipse: "Elipse", diamond: "Losango", image: "Imagem", frame: "Região" };
      return names[item?.type] || "Elemento";
    },

    getTargetTracks(kind, id) {
      const anim = this.getAnimations().find(a => a.id === this._animId) || this.getAnimations()[0];
      if (!anim) return [];
      return anim.tracks.filter(t => t.target?.kind === kind && t.target?.id === id);
    },

    countTargetAnimations(kind, id) {
      return this.getTargetTracks(kind, id).length;
    },

    _previewPresetHover(presetId) {
      const tgt = this._animInspectorTarget;
      if (!tgt || !window.BoardAnimPresets || !window.BoardAnimCore || this.boardAnimationsEnabled === false) return;
      const def = window.BoardAnimPresets.get(presetId);
      if (!def) return;
      this._stopPresetHover();
      const tmp = {
        id: "__preview__",
        duration: def.duration || 0.7,
        loop: "once",
        speed: 1,
        tracks: [{
          id: "__p__",
          target: { kind: tgt.kind, id: tgt.id },
          preset: { id: presetId, start: 0, duration: def.duration || 0.7, delay: 0, ease: def.ease, params: { ...(def.params || {}) } }
        }]
      };
      // Cursor e animação ativa ficam como estão: a prévia tem relógio próprio
      this._animPreviewRestore = this._animPoseActive && this._animId ? { id: this._animId, time: this._animTime } : null;
      this.pauseAnimation();
      this.clearAnimationPose();
      this._animPreviewActive = true;
      let elapsed = 0, last = performance.now();
      const step = (ts) => {
        if (!this._animPreviewActive) return;
        elapsed += Math.min(0.1, Math.max(0, (ts - last) / 1000));
        last = ts;
        this.applyAnimationPose(window.BoardAnimCore.poseAt(this.board, tmp, elapsed));
        this._animRaf = elapsed < tmp.duration ? requestAnimationFrame(step) : 0;
      };
      this.applyAnimationPose(window.BoardAnimCore.poseAt(this.board, tmp, 0));
      this._animRaf = requestAnimationFrame(step);
    },

    _stopPresetHover() {
      if (!this._animPreviewActive) return;
      this._animPreviewActive = false;
      this.pauseAnimation();
      this.clearAnimationPose();
      const back = this._animPreviewRestore;
      this._animPreviewRestore = null;
      if (back) this.seekAnimation(back.id, back.time);
    },

    openAnimInspector(explicitTarget = null) {
      const target = this.resolveAnimTarget(explicitTarget);
      if (!target) {
        if (typeof showToast === "function") showToast("Selecione um elemento para animar.", "info");
        return;
      }
      this._animInspectorTarget = target;
      const tracks = this.getTargetTracks(target.kind, target.id);
      this._animInspectorTrackId = tracks[0]?.id || null;
      if (target.kind === "arrow" || target.kind === "stroke" || target.kind === "cad") {
        this._animInspectorCat = "draw";
      } else if (window.BoardAnimPresets) {
        const hasAny = window.BoardAnimPresets.list(this._animInspectorCat).some(p => !p.targets || p.targets.includes(target.kind));
        if (!hasAny) this._animInspectorCat = "enter";
      }
      if (!this._animInspectorEl) {
        const el = document.createElement("aside");
        el.id = "board-anim-inspector";
        el.className = "radial-ed-win board-anim-win";
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-label", "Animações do elemento");
        document.body.appendChild(el);
        this._animInspectorEl = el;
      }
      this._animInspectorEl.hidden = false;
      this.renderAnimInspector();
    },

    closeAnimInspector() {
      this._stopPresetHover();
      // Sem a linha do tempo não há cursor: um "Sumir" testado deixaria o elemento invisível
      if (!this._animTimelineOpen && this._animPoseActive) this.stopAnimation();
      if (this._animInspectorEl) this._animInspectorEl.hidden = true;
      this._animInspectorTarget = null;
      this._animInspectorTrackId = null;
    },

    _bindAnimDrag(head, win) {
      if (!head || head._dragBound) return;
      head._dragBound = true;
      let grab = null;
      head.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        try { head.setPointerCapture(e.pointerId); } catch (_) {}
        e.preventDefault();
      });
      head.addEventListener("pointermove", (e) => {
        if (!grab) return;
        const x = Math.max(8, Math.min(window.innerWidth - 100, e.clientX - grab.dx));
        const y = Math.max(8, Math.min(window.innerHeight - 60, e.clientY - grab.dy));
        win.style.left = `${Math.round(x)}px`;
        win.style.top = `${Math.round(y)}px`;
        win.style.right = "auto";
      });
      head.addEventListener("lostpointercapture", () => { grab = null; });
    },

    _applyAnimPreset(presetId) {
      const tgt = this._animInspectorTarget;
      const def = window.BoardAnimPresets?.get(presetId);
      if (!tgt || !def) return;
      this._stopPresetHover();
      const anim = this.ensureDefaultAnimation();
      const trk = {
        id: `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        target: { kind: tgt.kind, id: tgt.id },
        name: `${tgt.label} · ${def.label}`,
        muted: false,
        locked: false,
        preset: {
          id: def.id,
          category: def.category,
          start: 0,
          duration: def.duration || 0.6,
          delay: 0,
          ease: def.ease || "smooth",
          repeat: 1,
          params: { ...(def.params || {}) }
        },
        trigger: { type: "on-click", stepIndex: anim.tracks.length, delay: 0 }
      };
      this.pushHistory?.();
      anim.tracks.push(trk);
      anim.duration = Math.max(anim.duration || 0, (trk.preset.start + trk.preset.duration) || 1);
      this._animInspectorTrackId = trk.id;
      this.scheduleSave?.();
      this.renderContextBar?.();
      this.renderAnimInspector();
      if (this.boardAnimationsEnabled !== false) this.playAnimation(anim.id);
    },

    _removeAnimTrack(trackId) {
      const anim = this.ensureDefaultAnimation();
      const idx = anim.tracks.findIndex(t => t.id === trackId);
      if (idx < 0) return;
      this.pushHistory?.();
      this.stopAnimation();
      anim.tracks.splice(idx, 1);
      if (this._animInspectorTrackId === trackId) {
        const rest = this.getTargetTracks(this._animInspectorTarget?.kind, this._animInspectorTarget?.id);
        this._animInspectorTrackId = rest[0]?.id || null;
      }
      this.scheduleSave?.();
      this.renderContextBar?.();
      this.renderAnimInspector();
    },

    _moveAnimTrack(trackId, dir) {
      const anim = this.ensureDefaultAnimation();
      const idx = anim.tracks.findIndex(t => t.id === trackId);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= anim.tracks.length) return;
      this.pushHistory?.();
      const [item] = anim.tracks.splice(idx, 1);
      anim.tracks.splice(next, 0, item);
      anim.tracks.forEach((t, i) => {
        if (!t.trigger) t.trigger = { type: "on-click", stepIndex: i, delay: 0 };
        else t.trigger.stepIndex = i;
      });
      this.scheduleSave?.();
      this.renderAnimInspector();
    },

    _convertAnimTrack(trackId) {
      const anim = this.ensureDefaultAnimation();
      const trk = anim.tracks.find(t => t.id === trackId);
      if (!trk?.preset || !window.BoardAnimPresets) return;
      const base = this._animFindBase(trk.target.kind, trk.target.id);
      this.pushHistory?.();
      window.BoardAnimPresets.convertTrackToKeys(trk, base);
      this.scheduleSave?.();
      this.renderAnimInspector();
      if (typeof showToast === "function") showToast("Preset convertido em quadros-chave.", "success");
    },

    _updateAnimTrackField(trackId, field, value) {
      const anim = this.ensureDefaultAnimation();
      const trk = anim.tracks.find(t => t.id === trackId);
      if (!trk) return;
      if (field === "trigger.type") {
        trk.trigger = { ...(trk.trigger || { stepIndex: 0, delay: 0 }), type: value };
      } else if (field === "anim.loop") {
        anim.loop = value;
      } else if (trk.preset) {
        if (field === "direction" || field === "distance") {
          trk.preset.params = { ...(trk.preset.params || {}), [field]: field === "distance" ? Number(value) : value };
        } else {
          trk.preset[field] = ["start", "duration", "delay", "repeat"].includes(field) ? Math.max(0, Number(value) || 0) : value;
        }
        const need = (Number(trk.preset.start) || 0) + (Number(trk.preset.delay) || 0) + (Number(trk.preset.duration) || 0);
        if (need > anim.duration) anim.duration = Number(need.toFixed(2));
      }
      this.scheduleSave?.();
    },

    renderAnimInspector() {
      const win = this._animInspectorEl;
      const tgt = this._animInspectorTarget;
      if (!win || !tgt || !window.BoardAnimPresets) return;
      const anim = this.ensureDefaultAnimation();
      const tracks = this.getTargetTracks(tgt.kind, tgt.id);
      const selected = tracks.find(t => t.id === this._animInspectorTrackId) || tracks[0] || null;
      this._animInspectorTrackId = selected?.id || null;
      const cats = window.BoardAnimPresets.CATEGORIES;
      const presets = window.BoardAnimPresets.list(this._animInspectorCat)
        .filter(p => !p.targets || p.targets.includes(tgt.kind));
      const selDef = selected?.preset ? window.BoardAnimPresets.get(selected.preset.id) : null;

      win.innerHTML = `
        <header class="board-anim-head">
          <div class="min-w-0">
            <div class="text-xs font-bold truncate">Animar · ${esc(tgt.label)}</div>
            <div class="text-[10.5px] opacity-70 truncate">${esc(anim.name)} · ${tracks.length} ${tracks.length === 1 ? "faixa" : "faixas"}</div>
          </div>
          <div class="flex items-center gap-1.5 mr-9">
            <button type="button" onclick="BoardEditor.openAnimTimeline?.('${esc(anim.id)}')" title="Abrir linha do tempo" aria-label="Abrir linha do tempo" class="nav-icon-3d header-action-3d kb-win-icon-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M3 12h12M3 18h16M15 4v16"/></svg>
            </button>
            <button type="button" onclick="BoardEditor.playAnimation('${esc(anim.id)}', { manualPreview: true })" title="Tocar animação" aria-label="Tocar animação" class="nav-icon-3d header-action-3d kb-win-icon-btn">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            </button>
            <button type="button" onclick="BoardEditor.stopAnimation()" title="Parar e restaurar" aria-label="Parar e restaurar" class="nav-icon-3d header-action-3d kb-win-icon-btn">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>
            </button>
          </div>
          <button type="button" onclick="BoardEditor.closeAnimInspector()" class="radial-ed-close-btn" title="Fechar" aria-label="Fechar">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </header>

        <div class="board-anim-body">
          <div class="board-anim-tabs" role="tablist">
            ${cats.map(c => `<button type="button" role="tab" aria-selected="${this._animInspectorCat === c.id}" data-active="${this._animInspectorCat === c.id}"
              onclick="BoardEditor._animInspectorCat='${c.id}'; BoardEditor.renderAnimInspector();"
              class="nav-icon-3d header-action-3d kb-win-btn is-sm">${esc(c.label)}</button>`).join("")}
          </div>

          <div class="board-anim-grid">
            ${presets.length ? presets.map(p => `
              <button type="button" class="board-anim-preset"
                onmouseenter="BoardEditor._previewPresetHover('${p.id}')"
                onmouseleave="BoardEditor._stopPresetHover()"
                onclick="BoardEditor._applyAnimPreset('${p.id}')"
                title="Aplicar ${esc(p.label)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p.icon}"/></svg>
                <span>${esc(p.label)}</span>
              </button>`).join("") : `<div class="text-[11px] opacity-65 col-span-full py-2">Nenhum preset desta categoria para este tipo de elemento.</div>`}
          </div>

          ${tracks.length ? `
            <div class="board-anim-sec">
              <div class="board-anim-sec-title">Faixas neste elemento</div>
              <div class="space-y-1">
                ${tracks.map((t, i) => {
                  const lbl = t.preset ? (window.BoardAnimPresets.get(t.preset.id)?.label || t.preset.id) : (t.expr ? "Fórmula" : "Quadros-chave");
                  const isSel = selected?.id === t.id;
                  return `<div class="board-anim-track-row${isSel ? " is-active" : ""}">
                    <button type="button" class="board-anim-track-pick" onclick="BoardEditor._animInspectorTrackId='${esc(t.id)}'; BoardEditor.renderAnimInspector();">
                      <span class="board-anim-step">${i + 1}</span>
                      <span class="truncate">${esc(lbl)}</span>
                    </button>
                    <button type="button" onclick="BoardEditor._moveAnimTrack('${esc(t.id)}', -1)" title="Subir ordem" aria-label="Subir ordem" class="board-anim-mini">↑</button>
                    <button type="button" onclick="BoardEditor._moveAnimTrack('${esc(t.id)}', 1)" title="Descer ordem" aria-label="Descer ordem" class="board-anim-mini">↓</button>
                    <button type="button" onclick="BoardEditor._removeAnimTrack('${esc(t.id)}')" title="Remover faixa" aria-label="Remover faixa" class="board-anim-mini is-danger">×</button>
                  </div>`;
                }).join("")}
              </div>
            </div>
          ` : ""}

          ${selected ? `
            <div class="board-anim-sec">
              <div class="board-anim-sec-title">Ajustes da faixa</div>
              ${selected.preset ? `
                <div class="board-anim-fields">
                  <label><span>Início (s)</span><input type="number" step="0.1" min="0" value="${selected.preset.start ?? 0}" onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','start',this.value)"></label>
                  <label><span>Duração (s)</span><input type="number" step="0.1" min="0.05" value="${selected.preset.duration ?? 0.6}" onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','duration',this.value)"></label>
                  <label><span>Atraso (s)</span><input type="number" step="0.1" min="0" value="${selected.preset.delay ?? 0}" onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','delay',this.value)"></label>
                  <label><span>Curva</span><select onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','ease',this.value)">${EASINGS.map(([id, l]) => `<option value="${id}"${selected.preset.ease === id ? " selected" : ""}>${l}</option>`).join("")}</select></label>
                  <label><span>Repetição</span><select onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','anim.loop',this.value)">${LOOPS.map(([id, l]) => `<option value="${id}"${anim.loop === id ? " selected" : ""}>${l}</option>`).join("")}</select></label>
                  <label><span>Gatilho</span><select onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','trigger.type',this.value)">${TRIGGERS.map(([id, l]) => `<option value="${id}"${(selected.trigger?.type || "on-click") === id ? " selected" : ""}>${l}</option>`).join("")}</select></label>
                  ${selDef?.directional ? `
                    <label><span>Direção</span><select onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','direction',this.value)">${[["left","Esquerda"],["right","Direita"],["up","Cima"],["down","Baixo"]].map(([id, l]) => `<option value="${id}"${(selected.preset.params?.direction || "left") === id ? " selected" : ""}>${l}</option>`).join("")}</select></label>
                    <label><span>Distância (px)</span><input type="number" step="4" min="0" value="${selected.preset.params?.distance ?? 64}" onchange="BoardEditor._updateAnimTrackField('${esc(selected.id)}','distance',this.value)"></label>
                  ` : ""}
                </div>
                <div class="flex flex-wrap items-center gap-2 pt-2">
                  <button type="button" onclick="BoardEditor.playAnimation('${esc(anim.id)}', { manualPreview: true })" class="nav-icon-3d header-action-3d kb-win-btn is-sm" data-active="true">Testar</button>
                  <button type="button" onclick="BoardEditor._convertAnimTrack('${esc(selected.id)}')" class="nav-icon-3d header-action-3d kb-win-btn is-sm">Converter em quadros-chave</button>
                </div>
              ` : `<div class="text-[11px] opacity-75">Esta faixa já usa ${selected.expr ? "fórmulas" : "quadros-chave"} (${selected.keys?.length || 0} quadros).</div>`}
            </div>
          ` : ""}
        </div>
      `;
      this._bindAnimDrag(win.querySelector(".board-anim-head"), win);
    }
  });
})();
