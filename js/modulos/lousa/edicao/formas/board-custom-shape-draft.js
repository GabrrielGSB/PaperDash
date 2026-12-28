/* A tela de criação de uma forma: a moldura, os limites e o painel do subfluxo. */
Object.assign(BoardEditor, {
  startCustomShapeFrameResize(e, dir) {
    const draft = this._customShapeDraft;
    if (!draft) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const orig = { ...draft.frame };
    const startX = e.clientX;
    const startY = e.clientY;
    const zoom = this.board?.viewport?.zoom || 1;
    const minW = 100;
    const minH = 80;
    const onMove = (ev) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      let { x, y, w, h } = orig;
      if (dir.includes("e")) w = Math.max(minW, orig.w + dx);
      if (dir.includes("s")) h = Math.max(minH, orig.h + dy);
      if (dir.includes("w")) {
        const right = orig.x + orig.w;
        x = Math.min(right - minW, orig.x + dx);
        w = right - x;
      }
      if (dir.includes("n")) {
        const bottom = orig.y + orig.h;
        y = Math.min(bottom - minH, orig.y + dy);
        h = bottom - y;
      }
      draft.frame = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      this.renderCustomShapeFrameOverlay();
      this.checkCustomShapeBounds();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      this.checkCustomShapeBounds();
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  },


  checkCustomShapeBounds() {
    const draft = this._customShapeDraft;
    if (!draft || !this.board) return true;
    const f = draft.frame;
    const tol = 1.5;
    let outOfBounds = false;
    const ptOutside = (px, py) => px < f.x - tol || px > f.x + f.w + tol || py < f.y - tol || py > f.y + f.h + tol;

    for (const n of (this.board.nodes || [])) {
      if (this.getNodeCorners(n).some(([px, py]) => ptOutside(px, py))) {
        outOfBounds = true;
        break;
      }
    }
    if (!outOfBounds) {
      for (const s of (this.board.strokes || [])) {
        for (const [px, py] of (s.points || [])) {
          if (ptOutside(px, py)) { outOfBounds = true; break; }
        }
        if (outOfBounds) break;
      }
    }
    if (!outOfBounds) {
      for (const a of (this.board.arrows || [])) {
        if (ptOutside(a.x1, a.y1) || ptOutside(a.x2, a.y2)) { outOfBounds = true; break; }
        for (const wp of (a.waypoints || [])) {
          if (ptOutside(wp.x, wp.y)) { outOfBounds = true; break; }
        }
        for (const cp of (a.curvePoints || [])) {
          if (ptOutside(cp.x, cp.y)) { outOfBounds = true; break; }
        }
        if (outOfBounds) break;
      }
    }
    if (!outOfBounds) {
      for (const c of (this.board.cadShapes || [])) {
        const b = this.getCadShapeBox?.(c);
        if (b && (b.minX < f.x - tol || b.maxX > f.x + f.w + tol || b.minY < f.y - tol || b.maxY > f.y + f.h + tol)) {
          outOfBounds = true;
          break;
        }
      }
    }

    draft.oob = outOfBounds;
    const frameEl = document.getElementById("board-custom-shape-frame");
    if (frameEl) {
      frameEl.style.outlineColor = outOfBounds ? "#ef4444" : "#6366f1";
      frameEl.style.outlineStyle = outOfBounds ? "solid" : "dashed";
    }

    const existingAlert = document.getElementById("board-custom-shape-oob-alert");
    if (outOfBounds) {
      if (!existingAlert) {
        const host = document.getElementById("toast-container") || document.body;
        const alertEl = document.createElement("div");
        alertEl.id = "board-custom-shape-oob-alert";
        alertEl.style.cssText = host.id === "toast-container"
          ? "pointer-events:auto; background:#dc2626; color:#ffffff; border:1px solid #fecaca; border-radius:12px; padding:10px 14px; font-size:12.5px; font-weight:700; box-shadow:0 12px 30px rgba(220,38,38,0.38); text-align:center;"
          : "position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:160; pointer-events:auto; background:#dc2626; color:#ffffff; border:1px solid #fecaca; border-radius:12px; padding:10px 14px; font-size:12.5px; font-weight:700; box-shadow:0 12px 30px rgba(220,38,38,0.38); text-align:center;";
        alertEl.textContent = "Elemento fora da região delimitada! Mova ou apague itens fora da borda para salvar.";
        host.appendChild(alertEl);
      }
    } else {
      existingAlert?.remove();
    }

    const saveBtn = document.getElementById("custom-shape-save-btn");
    const hasContent = (this.board.nodes.length + this.board.strokes.length + this.board.arrows.length + (this.board.cadShapes?.length || 0)) > 0;
    if (saveBtn) {
      saveBtn.disabled = outOfBounds || !hasContent;
      saveBtn.style.opacity = (outOfBounds || !hasContent) ? "0.45" : "1";
      saveBtn.style.cursor = (outOfBounds || !hasContent) ? "not-allowed" : "pointer";
    }
    return !outOfBounds;
  },


  renderCustomShapeFrameOverlay() {
    const draft = this._customShapeDraft;
    const world = document.getElementById("board-world");
    if (!draft || !world) {
      document.getElementById("board-custom-shape-frame")?.remove();
      return;
    }
    let frameEl = document.getElementById("board-custom-shape-frame");
    if (!frameEl) {
      frameEl = document.createElement("div");
      frameEl.id = "board-custom-shape-frame";
      world.appendChild(frameEl);
    }
    const f = draft.frame;
    frameEl.style.cssText = `position:absolute; left:${f.x}px; top:${f.y}px; width:${f.w}px; height:${f.h}px; border:none; outline:2px ${draft.oob ? "solid #ef4444" : "dashed #6366f1"}; outline-offset:-2px; border-radius:10px; background:rgba(99,102,241,0.03); pointer-events:none; z-index:15; box-sizing:border-box;`;

    const handlesHtml = this.RESIZE_HANDLES.map(h => `
      <div data-custom-frame-handle="${h.dir}"
        onpointerdown="BoardEditor.startCustomShapeFrameResize(event, '${h.dir}')"
        style="${h.style} pointer-events:auto; background:#6366f1; border-color:#ffffff;"
        class="board-resize-handle"></div>
    `).join("");

    const portsHtml = draft.ports.map(p => {
      const px = Number((p.wx - f.x).toFixed(2));
      const py = Number((p.wy - f.y).toFixed(2));
      const ldx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
      const ldy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
      const bg = p.kind === "in"
        ? "#0284c7"
        : (p.kind === "out"
          ? "#16a34a"
          : (p.kind === "config"
            ? "#d97706"
            : "linear-gradient(90deg, #0284c7 50%, #16a34a 50%)"));
      const dotBorder = p.kind === "config" ? "2px dashed #fef3c7" : "2px solid #ffffff";
      return `
        <div data-custom-port-idx="${p.portId}"
          onpointerdown="BoardEditor.startCustomShapePortDrag(event, '${p.portId}')"
          title="${escapeHtml(p.label)} (${p.kind}) — arraste para mover, clique para editar"
          style="position:absolute; left:${px}px; top:${py}px; transform:translate(-50%,-50%); pointer-events:auto; cursor:grab; z-index:25;">
          <span style="width:14px; height:14px; border-radius:9999px; background:${bg}; border:${dotBorder}; box-shadow:0 2px 6px rgba(2,6,23,0.45); display:flex; align-items:center; justify-content:center; font-size:8px; color:#ffffff; font-weight:800;">${p.kind === "config" ? "⚙" : ""}</span>
        </div>
        <div data-custom-port-label="${p.portId}"
          onpointerdown="BoardEditor.startCustomShapePortLabelDrag(event, '${p.portId}')"
          title="Arraste para posicionar o texto da porta ou clique para editar"
          style="position:absolute; left:${px + ldx}px; top:${py + ldy}px; transform:translate(-50%,-50%); pointer-events:auto; cursor:move; z-index:26; background:#0f172a; color:#f8fafc; padding:1px 6px; border-radius:5px; font-size:10px; font-weight:700; white-space:nowrap; box-shadow:0 2px 6px rgba(2,6,23,0.35); border:1px solid rgba(148,163,184,0.35);">
          ${escapeHtml(p.label)}
        </div>
      `;
    }).join("");

    const clickOverlayHtml = draft.portMode ? `
      <div data-custom-port-overlay="1"
        onpointerdown="BoardEditor.placeCustomShapePortAtClient(event)"
        style="position:absolute; inset:-14px; pointer-events:auto; cursor:crosshair; z-index:20;"></div>
    ` : "";

    frameEl.innerHTML = `
      <button type="button"
        onpointerdown="event.stopPropagation()"
        onclick="event.stopPropagation(); BoardEditor.cancelCustomShapeCreation()"
        title="Cancelar criação de forma"
        style="position:absolute; top:-34px; right:0; width:26px; height:26px; border-radius:9999px; border:none; background:#dc2626; color:#ffffff; font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center; cursor:pointer; pointer-events:auto; box-shadow:0 4px 12px rgba(220,38,38,0.4);">
        ✕
      </button>
      ${clickOverlayHtml}
      ${handlesHtml}
      ${portsHtml}
    `;
  },


  renderCustomShapeSubflowPanel() {
    const draft = this._customShapeDraft;
    const host = document.getElementById("board-viewport") || document.body;
    if (!draft || !host) {
      document.getElementById("board-custom-shape-subflow-panel")?.remove();
      return;
    }
    let panel = document.getElementById("board-custom-shape-subflow-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "board-custom-shape-subflow-panel";
      panel.setAttribute("onpointerdown", "event.stopPropagation()");
      panel.setAttribute("onwheel", "event.stopPropagation()");
      panel.style.cssText = "position:absolute; top:12px; right:12px; z-index:45; width:264px; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:10px; box-shadow:0 14px 32px rgba(2,6,23,0.45); color:#f8fafc; display:flex; flex-direction:column; gap:8px;";
      host.appendChild(panel);
    }

    const savedSubflows = this.getSavedSubflows?.() || [];
    const snapInSaved = draft.editingSubflowSnapshot && savedSubflows.some(s => s.id === draft.subflowId);
    const optionsHtml = [
      `<option value="" ${!draft.subflowId ? "selected" : ""}>Subfluxo associado</option>`,
      ...(draft.editingSubflowSnapshot && draft.subflowId && !snapInSaved
        ? [`<option value="${escapeHtml(draft.subflowId)}" selected>${escapeHtml(draft.editingSubflowSnapshot.name || "Subfluxo salvo")}</option>`]
        : []),
      ...savedSubflows.map(sf => `<option value="${sf.id}" ${draft.subflowId === sf.id ? "selected" : ""}>${escapeHtml(sf.name || "Subfluxo")}</option>`)
    ].join("");

    let mappingHtml = "";
    if (draft.subflowId) {
      if (!draft.ports.length) {
        mappingHtml = `<div style="font-size:11px; color:#94a3b8; font-style:italic;">Posicione portas na forma para associar ao subfluxo.</div>`;
      } else {
        const expIns = draft.subflowExposedInputs || [];
        const expOuts = draft.subflowExposedOutputs || [];
        mappingHtml = `<div style="display:flex; flex-direction:column; gap:6px; max-height:190px; overflow:auto; border-top:1px solid #1e293b; padding-top:6px;">
          ${draft.ports.map(p => {
            const needIn = p.kind === "in" || p.kind === "inout" || p.kind === "config";
            const needOut = p.kind === "out" || p.kind === "inout";
            const inSel = needIn ? `
              <select onchange="BoardEditor.setCustomShapePortBinding('${p.portId}', 'in', this.value)"
                style="flex:1; min-width:0; background:#020617; color:#7dd3fc; border:1px solid #334155; border-radius:6px; padding:3px 6px; font-size:11px;">
                <option value="">Entrada subfluxo...</option>
                ${expIns.map(ei => `<option value="${ei.portId}" ${p.boundInPortId === ei.portId ? "selected" : ""}>in: ${escapeHtml(ei.label)}</option>`).join("")}
              </select>` : "";
            const outSel = needOut ? `
              <select onchange="BoardEditor.setCustomShapePortBinding('${p.portId}', 'out', this.value)"
                style="flex:1; min-width:0; background:#020617; color:#86efac; border:1px solid #334155; border-radius:6px; padding:3px 6px; font-size:11px;">
                <option value="">Saída subfluxo...</option>
                ${expOuts.map(eo => `<option value="${eo.portId}" ${p.boundOutPortId === eo.portId ? "selected" : ""}>out: ${escapeHtml(eo.label)}</option>`).join("")}
              </select>` : "";
            return `
              <div style="display:flex; flex-direction:column; gap:4px; background:#020617; padding:6px 8px; border-radius:8px; border:1px solid #1e293b;">
                <div style="font-size:11px; font-weight:700; color:#e2e8f0;">${escapeHtml(p.label)} <span style="color:#94a3b8; font-weight:500;">(${p.kind})</span></div>
                <div style="display:flex; gap:4px;">${inSel}${outSel}</div>
              </div>
            `;
          }).join("")}
        </div>`;
      }
    }

    panel.innerHTML = `
      <select id="custom-shape-subflow-select" onchange="BoardEditor.onCustomShapeSubflowChange(this.value)"
        style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:7px 10px; font-size:12px; font-weight:600; outline:none;">
        ${optionsHtml}
      </select>
      ${mappingHtml}
    `;
  },


  renderCustomShapeDraftUI() {
    const draft = this._customShapeDraft;
    const host = document.getElementById("board-viewport") || document.body;
    if (!draft || !host) {
      document.getElementById("board-custom-shape-toolbar")?.remove();
      document.getElementById("board-custom-shape-subflow-panel")?.remove();
      document.getElementById("board-custom-shape-frame")?.remove();
      return;
    }

    let bar = document.getElementById("board-custom-shape-toolbar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "board-custom-shape-toolbar";
      bar.setAttribute("onpointerdown", "event.stopPropagation()");
      bar.setAttribute("onwheel", "event.stopPropagation()");
      bar.style.cssText = "position:absolute; top:12px; left:12px; z-index:45; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:6px 8px; box-shadow:0 14px 32px rgba(2,6,23,0.45); display:flex; flex-wrap:wrap; align-items:center; gap:6px;";
      host.appendChild(bar);
    }

    const modeBtn = (mode, label, colorHex) => {
      const active = draft.portMode === mode;
      return `
        <button type="button" onclick="BoardEditor.setCustomShapePortMode('${mode}')"
          style="padding:6px 10px; border-radius:8px; border:1px solid ${active ? colorHex : "#334155"}; background:${active ? colorHex : "#1e293b"}; color:#ffffff; font-size:11.5px; font-weight:600; cursor:pointer;">
          ${label}
        </button>
      `;
    };

    const hasContent = (this.board.nodes.length + this.board.strokes.length + this.board.arrows.length) > 0;
    const canSave = !draft.oob && hasContent;
    bar.innerHTML = `
      <input id="custom-shape-name-input" type="text" value="${escapeHtml(draft.name)}"
        oninput="BoardEditor.setCustomShapeName(this.value)" placeholder="Nome da forma"
        style="width:140px; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:5px 8px; font-size:12px; font-weight:600; outline:none;" />
      ${modeBtn("in", "+ Porta Entrada", "#0284c7")}
      ${modeBtn("out", "+ Porta Saída", "#16a34a")}
      ${modeBtn("inout", "+ Porta Ent/Saída", "#4f46e5")}
      ${modeBtn("config", "+ Porta Config", "#d97706")}
      <button id="custom-shape-save-btn" type="button" onclick="BoardEditor.finishCustomShapeCreation()" ${canSave ? "" : "disabled"}
        style="padding:6px 12px; border-radius:8px; border:none; background:#16a34a; color:#ffffff; font-size:11.5px; font-weight:700; opacity:${canSave ? "1" : "0.45"}; cursor:${canSave ? "pointer" : "not-allowed"};">
        ✓ Concluir Forma
      </button>
    `;

    this.renderCustomShapeFrameOverlay();
    this.renderCustomShapeSubflowPanel();
  }
});
