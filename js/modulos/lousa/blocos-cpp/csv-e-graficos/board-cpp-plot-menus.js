/* Os menus e as janelas do gráfico: dados, aparência, eixos, tela cheia com zoom e salvar em PNG. */
Object.assign(BoardEditor, {
  openCppPlotPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const menu = document.createElement("div");
    menu.id = "board-cpp-plot-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 184, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppPlotFullscreenModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⛶</span><span>Tela cheia</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppPlotVisualConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🎨</span><span>Configuração visual</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppPlotAxisConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>📏</span><span>Configurações de Eixo</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppPlotConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-plot-ctx-menu")) {
        this.closeCppLoopPopups();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },


  openCppPlotConfigModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    this.closeCppPlotConfigModal();
    const cfg = this.getCppPlotConfig(node);
    const modal = document.createElement("div");
    modal.id = "board-cpp-plot-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppPlotConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:410px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#0c4a6e; color:#7dd3fc; border:1px solid #0284c7; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Gráfico</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações do Gráfico</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppPlotConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Usar outro vector como eixo X</span>
            <input id="cpp-plot-cfg-usex" type="checkbox" ${cfg.useCustomX ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#0284c7; cursor:pointer;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppPlotConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppPlotConfig('${nodeId}')"
              style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },


  closeCppPlotConfigModal() {
    document.getElementById("board-cpp-plot-config-modal")?.remove();
  },


  saveCppPlotConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    const useXEl = document.getElementById("cpp-plot-cfg-usex");
    this.closeCppPlotConfigModal();

    this.pushHistory();
    node.cppPlotUseX = useXEl ? !!useXEl.checked : false;
    this.refreshCppFlowOutputs(true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  openCppPlotVisualConfigModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    this.closeCppPlotVisualConfigModal();
    const cfg = this.getCppPlotConfig(node);
    const modal = document.createElement("div");
    modal.id = "board-cpp-plot-visual-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppPlotVisualConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:410px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#0c4a6e; color:#7dd3fc; border:1px solid #0284c7; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Gráfico</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configuração visual</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppPlotVisualConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Região hachurada abaixo da linha</span>
            <input id="cpp-plot-cfg-area" type="checkbox" ${cfg.showArea ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#0284c7; cursor:pointer;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Grossura da linha (px)</span>
            <input id="cpp-plot-cfg-lw" type="number" min="0.5" max="10" step="0.5" value="${cfg.lineWidth}"
              style="width:96px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Tamanho dos pontos (px)</span>
            <input id="cpp-plot-cfg-pt" type="number" min="0" max="12" step="0.5" placeholder="padrão" value="${cfg.pointSize !== null ? cfg.pointSize : ""}"
              style="width:96px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppPlotVisualConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppPlotVisualConfig('${nodeId}')"
              style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },


  closeCppPlotVisualConfigModal() {
    document.getElementById("board-cpp-plot-visual-config-modal")?.remove();
  },


  saveCppPlotVisualConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    const areaEl = document.getElementById("cpp-plot-cfg-area");
    const lwEl = document.getElementById("cpp-plot-cfg-lw");
    const ptEl = document.getElementById("cpp-plot-cfg-pt");
    this.closeCppPlotVisualConfigModal();

    this.pushHistory();
    node.cppPlotShowArea = areaEl ? !!areaEl.checked : true;
    const rawLw = parseFloat(lwEl?.value || "2");
    node.cppPlotLineWidth = Number.isFinite(rawLw) && rawLw > 0 ? Math.max(0.5, Math.min(10, rawLw)) : 2;
    const ptStr = String(ptEl?.value ?? "").trim();
    if (ptStr === "") {
      delete node.cppPlotPointSize;
    } else {
      const rawPt = parseFloat(ptStr);
      if (Number.isFinite(rawPt)) node.cppPlotPointSize = Math.max(0, Math.min(12, rawPt));
    }
    this.refreshCppFlowOutputs(true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  openCppPlotFullscreenModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    this.closeCppPlotFullscreenModal();

    const saved = this._cppPlotFsSize || this.getSavedCppOutputSize?.("paperdash-lousa-cpp-plot-floating-size", 680, 440) || { w: 680, h: 440 };
    const w = Math.min(Math.round(window.innerWidth * 0.9), saved.w);
    const h = Math.min(Math.round(window.innerHeight * 0.85), saved.h);
    const sc = typeof this.worldToScreen === "function" ? this.worldToScreen(node.x + node.w + 16, node.y) : { x: 80, y: 80 };
    const left = this._cppPlotFsPos?.left ?? Math.max(16, Math.min(window.innerWidth - w - 16, Math.round(sc.x)));
    const top = this._cppPlotFsPos?.top ?? Math.max(64, Math.min(window.innerHeight - h - 16, Math.round(sc.y)));
    this._cppPlotFsPos = { left, top };
    this._cppPlotFsState = { nodeId, zoomRange: null, meta: null };

    const card = document.createElement("div");
    card.id = "board-cpp-plot-fs-card";
    card.className = "cpp-floating-win";
    card.onpointerdown = (ev) => ev.stopPropagation();
    card.onwheel = (ev) => ev.stopPropagation();
    card.style.cssText = `position:fixed; left:${left}px; top:${top}px; width:${w}px; height:${h}px; min-width:340px; min-height:240px; max-width:96vw; max-height:92vh; z-index:55; background:#0f172a; border:1px solid #334155; color:#f8fafc; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden; display:flex; flex-direction:column;`;
    card.innerHTML = `
      <div onpointerdown="BoardEditor.startDragCppPlotFullscreen(event)"
        style="background:#020617; border-bottom:1px solid #1e293b; padding:9px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; flex-shrink:0; cursor:grab; user-select:none;">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="background:#0c4a6e; color:#7dd3fc; border:1px solid #0284c7; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Gráfico</span>
          <div onpointerdown="event.stopPropagation()" style="display:inline-flex; gap:3px; background:#0f172a; border:1px solid #1e293b; padding:2px; border-radius:8px;">
            ${[["line", "Linha"], ["bar", "Barra"], ["scatter", "Disp."]].map(([id, lbl]) => `
              <button type="button" data-fs-mode="${id}" onclick="BoardEditor.setCppPlotFullscreenMode('${nodeId}', '${id}')"
                style="padding:3px 8px; border-radius:6px; border:none; font-size:11px; font-weight:600; cursor:pointer; background:transparent; color:#cbd5e1;">${lbl}</button>
            `).join("")}
          </div>
          <span style="font-size:10.5px; color:#64748b;">Arraste no gráfico p/ zoom</span>
        </div>
        <div onpointerdown="event.stopPropagation()" style="display:flex; align-items:center; gap:6px;">
          <button type="button" onclick="BoardEditor.resetCppPlotFullscreenZoom('${nodeId}')"
            style="background:#1e293b; color:#e2e8f0; border:1px solid #334155; padding:4px 9px; border-radius:7px; font-size:11px; font-weight:600; cursor:pointer;">
            ↺ Geral
          </button>
          <button type="button" onclick="BoardEditor.saveCppPlotAsPng('${nodeId}')"
            style="background:#0284c7; color:#ffffff; border:none; padding:4px 9px; border-radius:7px; font-size:11px; font-weight:600; cursor:pointer;">
            🖼 PNG
          </button>
          <button type="button" onclick="BoardEditor.closeCppPlotFullscreenModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:14px; cursor:pointer; padding:3px 7px;">✕</button>
        </div>
      </div>
      <div id="board-cpp-plot-fs-stage"
        onpointerdown="BoardEditor.onCppPlotFsPointerDown(event, '${nodeId}')"
        ondblclick="BoardEditor.resetCppPlotFullscreenZoom('${nodeId}')"
        onwheel="BoardEditor.onCppPlotFsWheel(event, '${nodeId}')"
        style="position:relative; flex:1 1 0%; min-height:0; padding:10px; cursor:crosshair; user-select:none; background:#0f172a;">
        <div id="board-cpp-plot-fs-svg-wrap" style="width:100%; height:100%;"></div>
        <div id="board-cpp-plot-fs-selbox" style="display:none; position:absolute; pointer-events:none; border:1.5px solid #38bdf8; background:rgba(56,189,248,0.18); border-radius:2px;"></div>
      </div>
      <div onpointerdown="BoardEditor.startResizeCppPlotFullscreen(event, '${nodeId}')" title="Arrastar para redimensionar"
        style="position:absolute; right:3px; bottom:3px; width:16px; height:16px; cursor:nwse-resize; display:flex; align-items:flex-end; justify-content:flex-end; color:#64748b; font-size:11px; line-height:1; user-select:none;">◢</div>
    `;
    document.body.appendChild(card);
    this.renderCppPlotFullscreenSVG(nodeId);
  },


  startDragCppPlotFullscreen(e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const card = document.getElementById("board-cpp-plot-fs-card");
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    const r = card.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const onMove = (ev) => {
      const nl = Math.max(8, Math.min(window.innerWidth - r.width - 8, Math.round(r.left + (ev.clientX - startX))));
      const nt = Math.max(8, Math.min(window.innerHeight - r.height - 8, Math.round(r.top + (ev.clientY - startY))));
      card.style.left = `${nl}px`;
      card.style.top = `${nt}px`;
      this._cppPlotFsPos = { left: nl, top: nt };
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (this._cppPlotFsSize?.w && this._cppPlotFsSize?.h) {
        this.saveCppOutputSize?.("paperdash-lousa-cpp-plot-floating-size", this._cppPlotFsSize.w, this._cppPlotFsSize.h);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },


  closeCppPlotFullscreenModal() {
    document.getElementById("board-cpp-plot-fs-card")?.remove();
    document.getElementById("board-cpp-plot-fullscreen-modal")?.remove();
    this._cppPlotFsState = null;
  },


  setCppPlotFullscreenMode(nodeId, plotType) {
    this.setCppPlotType(nodeId, plotType);
    if (this._cppPlotFsState) {
      this._cppPlotFsState.zoomRange = null;
      this.renderCppPlotFullscreenSVG(nodeId);
    }
  },


  resetCppPlotFullscreenZoom(nodeId) {
    if (!this._cppPlotFsState) return;
    this._cppPlotFsState.zoomRange = null;
    this.renderCppPlotFullscreenSVG(nodeId);
  },


  renderCppPlotFullscreenSVG(nodeId) {
    const wrap = document.getElementById("board-cpp-plot-fs-svg-wrap");
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!wrap || !node) return;
    const cfg = this.getCppPlotConfig(node);
    document.querySelectorAll("#board-cpp-plot-fs-card [data-fs-mode]").forEach(btn => {
      const act = btn.getAttribute("data-fs-mode") === cfg.plotType;
      btn.style.background = act ? "#0284c7" : "transparent";
      btn.style.color = act ? "#ffffff" : "#cbd5e1";
    });
    const evalRes = this.evaluateCppPlotNode(nodeId);
    const rect = wrap.getBoundingClientRect();
    const W = Math.max(460, Math.round(rect.width) || 760);
    const H = Math.max(260, Math.round(rect.height) || 440);
    wrap.innerHTML = this.buildCppPlotSVGHTML(node, evalRes, {
      W,
      H,
      padL: 52,
      padR: 18,
      padT: 18,
      padB: 28,
      fontSize: 10.5,
      clipId: `pd_plot_fs_clip_${nodeId}`,
      zoomRange: this._cppPlotFsState?.zoomRange || null,
      onMeta: (meta) => {
        if (this._cppPlotFsState) this._cppPlotFsState.meta = meta;
      }
    });
  },


  startResizeCppPlotFullscreen(e, nodeId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const card = document.getElementById("board-cpp-plot-fs-card");
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    const r = card.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const onMove = (ev) => {
      const nw = Math.max(380, Math.min(Math.round(window.innerWidth * 0.96), Math.round(r.width + (ev.clientX - startX))));
      const nh = Math.max(280, Math.min(Math.round(window.innerHeight * 0.94), Math.round(r.height + (ev.clientY - startY))));
      card.style.width = `${nw}px`;
      card.style.height = `${nh}px`;
      this._cppPlotFsSize = { w: nw, h: nh };
      this.renderCppPlotFullscreenSVG(nodeId);
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (this._cppPlotFsSize?.w && this._cppPlotFsSize?.h) {
        this.saveCppOutputSize?.("paperdash-lousa-cpp-plot-floating-size", this._cppPlotFsSize.w, this._cppPlotFsSize.h);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },


  onCppPlotFsPointerDown(e, nodeId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const stage = document.getElementById("board-cpp-plot-fs-stage");
    const selBox = document.getElementById("board-cpp-plot-fs-selbox");
    const svg = stage?.querySelector("svg");
    const meta = this._cppPlotFsState?.meta;
    if (!stage || !selBox || !svg || !meta) return;
    e.preventDefault();
    const stageRect = stage.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    const clampX = (cx) => Math.max(svgRect.left, Math.min(svgRect.right, cx));
    const clampY = (cy) => Math.max(svgRect.top, Math.min(svgRect.bottom, cy));
    const sx = clampX(e.clientX);
    const sy = clampY(e.clientY);
    let cx = sx, cy = sy;

    const updateBox = () => {
      const x1 = Math.min(sx, cx) - stageRect.left;
      const y1 = Math.min(sy, cy) - stageRect.top;
      const w = Math.abs(cx - sx);
      const h = Math.abs(cy - sy);
      selBox.style.display = (w > 4 && h > 4) ? "block" : "none";
      selBox.style.left = `${x1}px`;
      selBox.style.top = `${y1}px`;
      selBox.style.width = `${w}px`;
      selBox.style.height = `${h}px`;
    };
    const onMove = (ev) => {
      cx = clampX(ev.clientX);
      cy = clampY(ev.clientY);
      updateBox();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      selBox.style.display = "none";
      if (Math.abs(cx - sx) < 10 || Math.abs(cy - sy) < 10) return;

      const toSvgX = (clientX) => ((clientX - svgRect.left) / Math.max(1, svgRect.width)) * meta.W;
      const toSvgY = (clientY) => ((clientY - svgRect.top) / Math.max(1, svgRect.height)) * meta.H;
      const px1 = Math.max(meta.padL, Math.min(meta.padL + meta.plotW, Math.min(toSvgX(sx), toSvgX(cx))));
      const px2 = Math.max(meta.padL, Math.min(meta.padL + meta.plotW, Math.max(toSvgX(sx), toSvgX(cx))));
      const py1 = Math.max(meta.padT, Math.min(meta.padT + meta.plotH, Math.min(toSvgY(sy), toSvgY(cy))));
      const py2 = Math.max(meta.padT, Math.min(meta.padT + meta.plotH, Math.max(toSvgY(sy), toSvgY(cy))));
      if (px2 - px1 < 4 || py2 - py1 < 4) return;

      const fx1 = (px1 - meta.padL) / meta.plotW;
      const fx2 = (px2 - meta.padL) / meta.plotW;
      const fyTop = 1 - (py1 - meta.padT) / meta.plotH;
      const fyBot = 1 - (py2 - meta.padT) / meta.plotH;

      this._cppPlotFsState.zoomRange = {
        minX: meta.minX + fx1 * (meta.maxX - meta.minX),
        maxX: meta.minX + fx2 * (meta.maxX - meta.minX),
        minY: meta.minY + fyBot * (meta.maxY - meta.minY),
        maxY: meta.minY + fyTop * (meta.maxY - meta.minY)
      };
      this.renderCppPlotFullscreenSVG(nodeId);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  },


  onCppPlotFsWheel(e, nodeId) {
    const svg = document.querySelector("#board-cpp-plot-fs-stage svg");
    const meta = this._cppPlotFsState?.meta;
    if (!svg || !meta) return;
    e.preventDefault();
    e.stopPropagation();
    const r = svg.getBoundingClientRect();
    const fx = Math.max(0, Math.min(1, (((e.clientX - r.left) / Math.max(1, r.width)) * meta.W - meta.padL) / meta.plotW));
    const fy = Math.max(0, Math.min(1, 1 - (((e.clientY - r.top) / Math.max(1, r.height)) * meta.H - meta.padT) / meta.plotH));
    const factor = e.deltaY < 0 ? 0.78 : 1.28;
    const curX = meta.minX + fx * (meta.maxX - meta.minX);
    const curY = meta.minY + fy * (meta.maxY - meta.minY);
    const spanX = (meta.maxX - meta.minX) * factor;
    const spanY = (meta.maxY - meta.minY) * factor;
    if (spanX >= (meta.dataMaxX - meta.dataMinX) * 0.999 && spanY >= (meta.dataMaxY - meta.dataMinY) * 0.999 && e.deltaY > 0) {
      this._cppPlotFsState.zoomRange = null;
    } else {
      this._cppPlotFsState.zoomRange = {
        minX: curX - fx * spanX,
        maxX: curX + (1 - fx) * spanX,
        minY: curY - fy * spanY,
        maxY: curY + (1 - fy) * spanY
      };
    }
    this.renderCppPlotFullscreenSVG(nodeId);
  },


  saveCppPlotAsPng(nodeId) {
    const svg = document.querySelector("#board-cpp-plot-fs-stage svg")
      || document.querySelector(`[data-cpp-plot-body="${nodeId}"] svg`);
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.querySelectorAll("[data-plot-latex-fo]").forEach(fo => {
      const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
      txt.setAttribute("x", fo.getAttribute("data-x") || "0");
      txt.setAttribute("y", fo.getAttribute("data-y") || "0");
      txt.setAttribute("text-anchor", "middle");
      txt.setAttribute("font-size", fo.getAttribute("data-fs") || "10");
      txt.setAttribute("font-weight", "600");
      txt.setAttribute("fill", "#cbd5e1");
      txt.textContent = fo.getAttribute("data-fallback") || "";
      fo.replaceWith(txt);
    });
    const vb = (svg.getAttribute("viewBox") || "0 0 800 500").split(/\s+/).map(Number);
    const vw = vb[2] || 800;
    const vh = vb[3] || 500;
    const outW = Math.max(800, Math.round(vw * 2));
    const outH = Math.max(460, Math.round(vh * 2));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(outW));
    clone.setAttribute("height", String(outH));

    const xml = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = document.getElementById("board-cpp-plot-fs-card") || document.documentElement.classList.contains("dark")
        ? "#0f172a"
        : "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, 0, 0, outW, outH);
      URL.revokeObjectURL(svgUrl);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `grafico_${nodeId}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(pngUrl);
      }, "image/png");
    };
    img.src = svgUrl;
  },


  saveCppPlotConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    const areaEl = document.getElementById("cpp-plot-cfg-area");
    const lwEl = document.getElementById("cpp-plot-cfg-lw");
    const ptEl = document.getElementById("cpp-plot-cfg-pt");
    const useXEl = document.getElementById("cpp-plot-cfg-usex");
    this.closeCppPlotConfigModal();

    this.pushHistory();
    node.cppPlotShowArea = areaEl ? !!areaEl.checked : true;
    const rawLw = parseFloat(lwEl?.value || "2");
    node.cppPlotLineWidth = Number.isFinite(rawLw) && rawLw > 0 ? Math.max(0.5, Math.min(10, rawLw)) : 2;
    const ptStr = String(ptEl?.value ?? "").trim();
    if (ptStr === "") {
      delete node.cppPlotPointSize;
    } else {
      const rawPt = parseFloat(ptStr);
      if (Number.isFinite(rawPt)) node.cppPlotPointSize = Math.max(0, Math.min(12, rawPt));
    }
    node.cppPlotUseX = useXEl ? !!useXEl.checked : false;
    this.refreshCppFlowOutputs(true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  openCppPlotAxisConfigModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    this.closeCppPlotAxisConfigModal();
    const cfg = this.getCppPlotConfig(node);
    const modal = document.createElement("div");
    modal.id = "board-cpp-plot-axis-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppPlotAxisConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:410px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#0c4a6e; color:#7dd3fc; border:1px solid #0284c7; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Gráfico</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações de Eixo</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppPlotAxisConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Resolução do eixo X (valores)</span>
            <input id="cpp-plot-cfg-xticks" type="number" min="2" max="20" step="1" value="${cfg.xTicks}"
              style="width:96px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Resolução do eixo Y (valores)</span>
            <input id="cpp-plot-cfg-yticks" type="number" min="2" max="20" step="1" value="${cfg.yTicks}"
              style="width:96px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Nome do eixo X</span>
            <input id="cpp-plot-cfg-xlabel" type="text" placeholder="opcional (aceita $$...$$)" value="${escapeHtml(cfg.xLabel)}"
              style="width:165px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Nome do eixo Y</span>
            <input id="cpp-plot-cfg-ylabel" type="text" placeholder="opcional (aceita $$...$$)" value="${escapeHtml(cfg.yLabel)}"
              style="width:165px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppPlotAxisConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppPlotAxisConfig('${nodeId}')"
              style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },


  closeCppPlotAxisConfigModal() {
    document.getElementById("board-cpp-plot-axis-config-modal")?.remove();
  },


  saveCppPlotAxisConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    const xtEl = document.getElementById("cpp-plot-cfg-xticks");
    const ytEl = document.getElementById("cpp-plot-cfg-yticks");
    const xlEl = document.getElementById("cpp-plot-cfg-xlabel");
    const ylEl = document.getElementById("cpp-plot-cfg-ylabel");
    this.closeCppPlotAxisConfigModal();

    this.pushHistory();
    const rawXt = parseInt(xtEl?.value || "2", 10);
    node.cppPlotXTicks = Number.isFinite(rawXt) ? Math.max(2, Math.min(20, rawXt)) : 2;
    const rawYt = parseInt(ytEl?.value || "2", 10);
    node.cppPlotYTicks = Number.isFinite(rawYt) ? Math.max(2, Math.min(20, rawYt)) : 2;
    node.cppPlotXLabel = String(xlEl?.value ?? "").trim();
    node.cppPlotYLabel = String(ylEl?.value ?? "").trim();
    this.refreshCppFlowOutputs(true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  }
});
