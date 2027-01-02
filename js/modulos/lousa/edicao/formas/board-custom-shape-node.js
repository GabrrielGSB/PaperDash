/* A forma própria já posta na Lousa: o desenho, as portas, o menu e a configuração. */
Object.assign(BoardEditor, {
  inferCustomShapeConfigLiteral(rawValue) {
    const s = String(rawValue ?? "").trim();
    if (!s) return { cppType: "int", cppExpr: "0", previewValue: "0" };
    const low = s.toLowerCase();
    if (low === "true" || low === "false") {
      return { cppType: "bool", cppExpr: low, previewValue: low };
    }
    if (/^[+-]?\d+$/.test(s)) {
      return { cppType: "int", cppExpr: s, previewValue: s };
    }
    if (/^[+-]?(?:\d+\.\d*|\.\d+|\d+(?:\.\d+)?[eE][+-]?\d+)$/.test(s)) {
      let norm = s;
      if (norm.startsWith(".")) norm = "0" + norm;
      else if (norm.startsWith("-.")) norm = "-0" + norm.slice(1);
      else if (norm.startsWith("+.")) norm = "+0" + norm.slice(1);
      if (norm.endsWith(".")) norm += "0";
      return { cppType: "double", cppExpr: norm, previewValue: norm };
    }
    let unquoted = s;
    if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
      unquoted = s.slice(1, -1);
    }
    const lit = this.toCppStringLiteral ? this.toCppStringLiteral(unquoted) : JSON.stringify(unquoted);
    return { cppType: "string", cppExpr: `std::string(${lit})`, previewValue: JSON.stringify(unquoted) };
  },


  buildCustomShapePortsHTML(node) {
    const ports = Array.isArray(node.customPorts) ? node.customPorts : [];
    const showLabels = node.hidePortLabels !== true;
    return ports.map(p => {
      const leftPct = ((p.rx ?? 0) * 100).toFixed(3);
      const topPct = ((p.ry ?? 0.5) * 100).toFixed(3);
      const ldx = Number.isFinite(Number(p.labelDx)) ? Number(p.labelDx) : 0;
      const ldy = Number.isFinite(Number(p.labelDy)) ? Number(p.labelDy) : -18;
      const lblText = String(p.label || p.portId || "").trim();

      if (p.kind === "config") {
        if (p.visible !== true) return "";
        const val = String(p.value ?? p.defaultValue ?? "0");
        const inf = this.inferCustomShapeConfigLiteral(val);
        return `
          <div data-custom-config-input-wrap="${p.portId}"
            onpointerdown="event.stopPropagation()"
            onclick="event.stopPropagation()"
            style="position:absolute; left:${leftPct}%; top:${topPct}%; transform:translate(-50%,-50%); z-index:26; display:inline-flex; align-items:center; gap:3px; background:#0f172a; border:1px solid #d97706; border-radius:7px; padding:2px 5px; box-shadow:0 3px 10px rgba(2,6,23,0.4);">
            ${showLabels && lblText ? `<span data-custom-port-node-label="${p.portId}" style="position:absolute; left:calc(50% + ${ldx}px); top:calc(50% + ${ldy}px); transform:translate(-50%,-50%); pointer-events:none; background:#0f172a; color:#fde68a; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700; white-space:nowrap; box-shadow:0 1px 4px rgba(2,6,23,0.35);">${escapeHtml(lblText)}</span>` : ""}
            <input type="text" data-custom-config-inline="${node.id}:${p.portId}" value="${escapeHtml(val)}"
              oninput="BoardEditor.onCustomShapeInlineConfigInput('${node.id}', '${p.portId}', this.value)"
              onkeydown="event.stopPropagation()"
              style="width:54px; background:#020617; color:#fef3c7; border:1px solid #334155; border-radius:4px; padding:1px 4px; font-family:ui-monospace,monospace; font-size:10.5px; font-weight:700; outline:none; text-align:center;" />
            <span data-custom-config-type="${node.id}:${p.portId}" style="font-size:9px; font-weight:700; color:#fbbf24; font-family:ui-monospace,monospace;">${escapeHtml(inf.cppType)}</span>
          </div>
        `;
      }

      const dotStyle = p.kind === "in"
        ? "background:#0284c7;"
        : (p.kind === "out"
          ? "background:#16a34a;"
          : "background:linear-gradient(90deg, #0284c7 50%, #16a34a 50%);");
      const kindCls = p.kind === "out" ? "cpp-port-pin-out" : "cpp-port-pin-in";
      const kindLbl = p.kind === "in" ? "Entrada" : (p.kind === "out" ? "Saída" : "Entrada/Saída");
      return `
        <div data-cpp-port="${p.portId}" title="${escapeHtml(kindLbl)}: ${escapeHtml(lblText)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${p.portId}')"
          style="left:${leftPct}%; top:${topPct}%; right:auto; transform:translate(-50%,-50%);"
          class="cpp-port-pin ${kindCls}">
          <span class="cpp-port-dot" style="${dotStyle}"></span>
          ${showLabels && lblText ? `<span data-custom-port-node-label="${p.portId}" style="position:absolute; left:calc(50% + ${ldx}px); top:calc(50% + ${ldy}px); transform:translate(-50%,-50%); pointer-events:none; background:#0f172a; color:#f8fafc; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700; white-space:nowrap; box-shadow:0 1px 4px rgba(2,6,23,0.35);">${escapeHtml(lblText)}</span>` : ""}
        </div>
      `;
    }).join("");
  },


  renderCustomShapeNodeHTML(n, isSel, handles, showHandles) {
    if (Array.isArray(n.innerNodes)) this.computeCppGroupPorts(n);
    const svgHtml = this.buildCustomShapeSvg(n.customElements, n.color || "neutral", false, n.colorTheme);
    const hasSubflow = Array.isArray(n.innerNodes) && n.innerNodes.length > 0;
    const showSubflowBadge = hasSubflow && n.hideSubflowName !== true;
    return `
      <div data-node-id="${n.id}"
        ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none;"
        class="board-node ${isSel ? "is-selected" : ""}">
        <div style="position:relative; z-index:2; pointer-events:none;" class="w-full h-full">
          ${svgHtml}
        </div>
        ${showSubflowBadge ? `
          <span data-custom-subflow-badge="${n.id}" title="${escapeHtml(n.groupName || n.customShapeName || "Subfluxo")}"
            style="position:absolute; top:4px; left:6px; z-index:4; background:rgba(79,70,229,0.88); color:#ffffff; padding:1px 5px; border-radius:6px; font-size:9px; font-weight:700; pointer-events:none;">
            ${escapeHtml(n.groupName || "Subfluxo")}
          </span>
        ` : ""}
        <div data-cpp-ports="${n.id}">
          ${this.buildCustomShapePortsHTML(n)}
        </div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  closeCustomShapeNodePopup() {
    document.getElementById("board-custom-shape-node-ctx-menu")?.remove();
  },


  toggleCustomShapePortLabels(nodeId) {
    this.closeCustomShapeNodePopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    this.pushHistory();
    node.hidePortLabels = !(node.hidePortLabels === true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  openCustomShapeNodePopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup?.();
    this.closeCppClassPopup?.();
    this.closeCppInputPopup?.();
    this.closeCppIfPopup?.();
    this.closeCppSwitchPopup?.();
    this.closeCppOutputPopup?.();
    this.closeCppLoopPopups?.();
    this.closeCustomShapeNodePopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const isHidden = node.hidePortLabels === true;
    const hasSubflow = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
    const menu = document.createElement("div");
    menu.id = "board-custom-shape-node-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 235, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - (hasSubflow ? 190 : 146), Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:215px; display:flex; flex-direction:column; gap:2px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCustomShapeConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#fde68a; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
      <button type="button" onclick="BoardEditor.editPlacedCustomShapeNode('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>✎</span><span>Editar forma</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCustomShapePortLabels('${nodeId}')"
        style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🏷 Nome das portas</span>
        <span style="font-size:10px; padding:2px 6px; border-radius:9999px; background:${isHidden ? "#334155" : "#0284c7"}; color:#ffffff;">${isHidden ? "Oculto" : "Visível"}</span>
      </button>
      ${hasSubflow ? `
        <button type="button" onclick="BoardEditor.closeCustomShapeNodePopup(); BoardEditor.enterCppGroup('${nodeId}')"
          style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#a5b4fc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
          onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
          <span>🔍</span><span>Zoom (abrir subfluxo)</span>
        </button>
      ` : ""}
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-custom-shape-node-ctx-menu")) {
        this.closeCustomShapeNodePopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },


  onCustomShapeInlineConfigInput(nodeId, portId, rawValue) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const p = (node.customPorts || []).find(item => item.portId === portId && item.kind === "config");
    if (!p) return;
    p.value = String(rawValue ?? "");
    const typeEl = document.querySelector(`[data-custom-config-type="${nodeId}:${portId}"]`);
    if (typeEl) {
      typeEl.textContent = this.inferCustomShapeConfigLiteral(p.value).cppType;
    }
    this.scheduleSave();
    this.refreshCppFlowOutputs?.(true);
  },


  closeCustomShapeConfigModal() {
    document.getElementById("board-custom-shape-config-modal")?.remove();
  },


  openCustomShapeConfigModal(nodeId) {
    this.closeCustomShapeNodePopup();
    this.closeCustomShapeConfigModal();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const cfgPorts = (node.customPorts || []).filter(p => p.kind === "config");
    const hasSubflow = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
    const modal = document.createElement("div");
    modal.id = "board-custom-shape-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:130; background:rgba(2,6,23,0.62); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (e) => { if (e.target === modal) this.closeCustomShapeConfigModal(); };

    const subflowVisRow = hasSubflow ? `
      <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0; cursor:pointer;">
        <span>Mostrar nome do subfluxo na forma</span>
        <input id="cs-cfg-show-subflow" type="checkbox" ${node.hideSubflowName !== true ? "checked" : ""}
          style="width:15px; height:15px; accent-color:#4f46e5; cursor:pointer;" />
      </label>
    ` : "";

    const rowsHtml = !cfgPorts.length
      ? `<div style="font-size:12px; color:#94a3b8; font-style:italic; padding:8px 0;">Nenhuma porta de configuração posicionada nesta forma.</div>`
      : cfgPorts.map(p => {
          const val = p.value !== undefined ? String(p.value) : (p.defaultValue !== undefined ? String(p.defaultValue) : "0");
          const inf = this.inferCustomShapeConfigLiteral(val);
          return `
            <div style="display:flex; flex-direction:column; gap:8px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <span style="font-size:12px; font-weight:700; color:#f8fafc;">${escapeHtml(p.label || p.portId)}</span>
                <span id="cs-cfg-type-${p.portId}" style="font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:9999px; background:#1e293b; color:#fbbf24; font-family:ui-monospace,monospace;">${escapeHtml(inf.cppType)}</span>
              </div>
              <input id="cs-cfg-val-${p.portId}" type="text" value="${escapeHtml(val)}" placeholder="Ex: 10, 3.5, true, false"
                oninput="const t=BoardEditor.inferCustomShapeConfigLiteral(this.value).cppType; const el=document.getElementById('cs-cfg-type-${p.portId}'); if(el) el.textContent=t;"
                onkeydown="if(event.key==='Enter'){event.preventDefault();BoardEditor.saveCustomShapeConfigModal('${nodeId}');}"
                style="width:100%; background:#0f172a; color:#fef3c7; border:1px solid #334155; border-radius:8px; padding:7px 10px; font-family:ui-monospace,monospace; font-size:13px; font-weight:600; outline:none;" />
              <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:11.5px; font-weight:600; color:#cbd5e1; cursor:pointer;">
                <span>Mostrar campo na forma</span>
                <input id="cs-cfg-vis-${p.portId}" type="checkbox" ${p.visible === true ? "checked" : ""}
                  style="width:15px; height:15px; accent-color:#d97706; cursor:pointer;" />
              </label>
            </div>
          `;
        }).join("");

    modal.innerHTML = `
      <div style="width:100%; max-width:400px; background:#0f172a; border:1px solid #334155; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.65); overflow:hidden;">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; border-bottom:1px solid #1e293b;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="padding:2px 7px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase; background:#d97706; color:#ffffff;">Config</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações — ${escapeHtml(node.customShapeName || "Forma")}</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCustomShapeConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:14px 16px; display:flex; flex-direction:column; gap:10px; max-height:360px; overflow:auto;">
          ${subflowVisRow}
          ${rowsHtml}
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; padding:12px 16px; border-top:1px solid #1e293b;">
          <button type="button" onclick="BoardEditor.closeCustomShapeConfigModal()"
            style="background:#1e293b; color:#e2e8f0; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
          <button type="button" onclick="BoardEditor.saveCustomShapeConfigModal('${nodeId}')"
            style="background:#d97706; color:#ffffff; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer;">Salvar</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },


  saveCustomShapeConfigModal(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "custom-shape");
    if (!node) return;
    const cfgPorts = (node.customPorts || []).filter(p => p.kind === "config");
    this.pushHistory();
    const showSubEl = document.getElementById("cs-cfg-show-subflow");
    if (showSubEl) {
      node.hideSubflowName = !showSubEl.checked;
    }
    cfgPorts.forEach(p => {
      const vEl = document.getElementById(`cs-cfg-val-${p.portId}`);
      const visEl = document.getElementById(`cs-cfg-vis-${p.portId}`);
      if (vEl) p.value = String(vEl.value ?? "");
      if (visEl) p.visible = !!visEl.checked;
    });
    this.closeCustomShapeConfigModal();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs?.(true);
  }
});
