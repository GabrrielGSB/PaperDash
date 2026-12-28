// PaperDash BoardEditor - board-cpp-menus.js
Object.assign(BoardEditor, {
  openCppOpPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    const menu = document.createElement("div");
    menu.id = "board-cpp-op-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 180, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 64, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:154px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.openCppOpConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-op-ctx-menu")) {
        this.closeCppOpPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppOpPopup() {
    document.getElementById("board-cpp-op-ctx-menu")?.remove();
  },

  openCppClassPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-class");
    if (!node) return;
    const isCollapsed = !!node.cppCollapsed;
    const menu = document.createElement("div");
    menu.id = "board-cpp-class-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 230, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 176, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:210px; display:flex; flex-direction:column; gap:2px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppClassToCode('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Expandir e ajustar zoom</span>
      </button>
      <button type="button" onclick="BoardEditor.foldCppClassByDepth('${nodeId}', 0)"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>▸</span><span>Colapsar tudo</span>
      </button>
      <button type="button" onclick="BoardEditor.foldCppClassByDepth('${nodeId}', 1)"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>▾</span><span>Colapsar métodos</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCppClassMinimize('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>${isCollapsed ? "▢" : "▬"}</span><span>${isCollapsed ? "Restaurar bloco" : "Minimizar bloco"}</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-class-ctx-menu")) {
        this.closeCppClassPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  foldCppClassByDepth(nodeId, targetDepth = 1) {
    this.closeCppClassPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-class");
    if (!node) return;
    this.pushHistory();
    node.cppCollapsed = false;
    const full = this.getExpandedCppCode(node);
    const lineStarts = [0];
    for (let i = 0; i < full.length; i++) if (full[i] === "\n") lineStarts.push(i + 1);
    const lineOf = (idx) => {
      let lo = 0, hi = lineStarts.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lineStarts[mid] <= idx) lo = mid + 1;
        else hi = mid - 1;
      }
      return hi;
    };

    const stack = [];
    const targets = [];
    let inStr = null, inSL = false, inML = false;
    for (let i = 0; i < full.length; i++) {
      const c = full[i];
      if (inSL) { if (c === "\n") inSL = false; continue; }
      if (inML) { if (c === "*" && full[i + 1] === "/") { inML = false; i++; } continue; }
      if (inStr) { if (c === "\\") { i++; continue; } if (c === inStr) inStr = null; continue; }
      if (c === "/" && full[i + 1] === "/") { inSL = true; i++; continue; }
      if (c === "/" && full[i + 1] === "*") { inML = true; i++; continue; }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === "{") {
        stack.push({ openIdx: i, openLine: lineOf(i), depth: stack.length });
      } else if (c === "}" && stack.length) {
        const top = stack.pop();
        if (top.depth === targetDepth && lineOf(i) > top.openLine) {
          targets.push({ openIdx: top.openIdx, closeIdx: i });
        }
      }
    }

    if (!targets.length) {
      node.text = full;
      node.cppFoldedList = [];
      this.scheduleSave();
      this.renderNodesAndSvg();
      return;
    }

    targets.sort((a, b) => a.openIdx - b.openIdx);
    let result = "";
    let cursor = 0;
    const folded = [];
    for (const t of targets) {
      result += full.slice(cursor, t.openIdx) + "{ ... }";
      folded.push(full.slice(t.openIdx + 1, t.closeIdx));
      cursor = t.closeIdx + 1;
    }
    result += full.slice(cursor);
    node.text = result;
    node.cppFoldedList = folded;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  closeCppClassPopup() {
    document.getElementById("board-cpp-class-ctx-menu")?.remove();
  },

  openCppInputPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-input");
    const autoFit = !!(node && node.cppInputAutoFit);
    const menu = document.createElement("div");
    menu.id = "board-cpp-input-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 104, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:210px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppInputToText('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCppInputAutoFit('${nodeId}')"
        style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span style="display:flex; align-items:center; gap:8px;"><span>↔</span><span>Auto-ajustar ao digitar</span></span>
        <span style="font-size:11px; color:${autoFit ? "#34d399" : "#64748b"};">${autoFit ? "ON" : "OFF"}</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-input-ctx-menu")) {
        this.closeCppInputPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppInputPopup() {
    document.getElementById("board-cpp-input-ctx-menu")?.remove();
  },

  _applyCppInputAutoFit(node, domOnly = false) {
    if (!node || node.type !== "cpp-input") return;
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(10, ...lines.map(l => l.length));
    const nextW = Math.ceil(maxChars * 8.5 + 20);
    const nextH = Math.max(68, Math.ceil(lines.length * 19.5 + 50));
    if (node.w === nextW && node.h === nextH) return;
    node.w = nextW;
    node.h = nextH;
    if (domOnly) {
      const el = document.querySelector(`[data-node-id="${node.id}"]`);
      if (el) {
        el.style.width = `${nextW}px`;
        el.style.height = `${nextH}px`;
      }
      if (this.syncBoundArrows()) this.renderSvgLayer();
    }
  },

  toggleCppInputAutoFit(nodeId) {
    this.closeCppInputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-input");
    if (!node) return;
    this.pushHistory();
    node.cppInputAutoFit = !node.cppInputAutoFit;
    if (node.cppInputAutoFit) {
      this._applyCppInputAutoFit(node, false);
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppInputToText(nodeId) {
    this.closeCppInputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-input");
    if (!node) return;
    this.pushHistory();
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(10, ...lines.map(l => l.length));
    // node.w = Math.max(300, Math.min(100, Math.ceil(maxChars * 3.0)));
    node.w = Math.ceil(maxChars * 8.5 + 20);
    node.h = Math.max(68, Math.min(900, Math.ceil(lines.length * 19.5 + 50)));

    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppIfPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppLoopPopups();
    const menu = document.createElement("div");
    menu.id = "board-cpp-if-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 64, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppIfToText('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-if-ctx-menu")) {
        this.closeCppIfPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppIfPopup() {
    document.getElementById("board-cpp-if-ctx-menu")?.remove();
  },

  fitCppIfToText(nodeId) {
    this.closeCppIfPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    this.pushHistory();
    const cfg = this.getCppIfConfig(node);
    const allLines = [
      ...cfg.conditions.map(c => `else if (${c}) {`),
      ...cfg.bodies.flatMap(b => String(b || "").split("\n")),
      ...(cfg.mode !== "if" ? String(cfg.elseBody || "").split("\n") : [])
    ];
    const maxChars = Math.max(18, ...allLines.map(l => l.length));
    let totalBodyLines = 0;
    cfg.bodies.forEach(b => { totalBodyLines += Math.max(2, String(b || "").split("\n").length); });
    if (cfg.mode !== "if") totalBodyLines += Math.max(2, String(cfg.elseBody || "").split("\n").length);
    const branchCount = cfg.conditions.length + (cfg.mode !== "if" ? 1 : 0);
    node.w = Math.max(240, Math.min(820, Math.ceil(maxChars * 7.4 + 44)));
    node.h = Math.max(180, Math.min(1100, branchCount * 46 + totalBodyLines * 26 + 60));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppSwitchPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppOutputPopup();
    this.closeCppSwitchPopup();
    this.closeCppLoopPopups();
    const menu = document.createElement("div");
    menu.id = "board-cpp-switch-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 64, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppSwitchToText('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-switch-ctx-menu")) {
        this.closeCppSwitchPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppSwitchPopup() {
    document.getElementById("board-cpp-switch-ctx-menu")?.remove();
  },

  fitCppSwitchToText(nodeId) {
    this.closeCppSwitchPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    this.pushHistory();
    const cfg = this.getCppSwitchConfig(node);
    const allLines = [
      `switch (${cfg.expr}) {`,
      ...cfg.cases.map(c => `case ${c.value}: {`),
      ...cfg.cases.flatMap(c => String(c.body || "").split("\n")),
      ...(cfg.hasDefault ? String(cfg.defaultBody || "").split("\n") : [])
    ];
    const maxChars = Math.max(18, ...allLines.map(l => l.length));
    let totalBodyLines = 0;
    cfg.cases.forEach(c => { totalBodyLines += Math.max(2, String(c.body || "").split("\n").length); });
    if (cfg.hasDefault) totalBodyLines += Math.max(2, String(cfg.defaultBody || "").split("\n").length);
    const branchCount = cfg.cases.length + (cfg.hasDefault ? 1 : 0);
    node.w = Math.max(240, Math.min(820, Math.ceil(maxChars * 7.4 + 48)));
    node.h = Math.max(200, Math.min(1200, branchCount * 46 + totalBodyLines * 28 + 100));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppFitCtxMenu(menuId, handlerCall, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const menu = document.createElement("div");
    menu.id = menuId;
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 64, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="${handlerCall}"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest(`#${menuId}`)) {
        document.getElementById(menuId)?.remove();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppLoopPopups() {
    document.getElementById("board-cpp-for-ctx-menu")?.remove();
    document.getElementById("board-cpp-while-ctx-menu")?.remove();
    document.getElementById("board-cpp-do-while-ctx-menu")?.remove();
    document.getElementById("board-cpp-global-ctx-menu")?.remove();
    document.getElementById("board-cpp-matrix-ctx-menu")?.remove();
    document.getElementById("board-cpp-struct-ctx-menu")?.remove();
    document.getElementById("board-cpp-stdin-ctx-menu")?.remove();
    document.getElementById("board-cpp-code-ctx-menu")?.remove();
    document.getElementById("board-cpp-csv-ctx-menu")?.remove();
    document.getElementById("board-cpp-plot-ctx-menu")?.remove();
    document.getElementById("board-cpp-group-ctx-menu")?.remove();
    document.getElementById("board-saved-subflow-ctx-menu")?.remove();
  },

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
  },

  openCppCsvPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const menu = document.createElement("div");
    menu.id = "board-cpp-csv-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 230, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 150, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:210px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.triggerCppCsvFilePick('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>📂</span><span>Carregar arquivo CSV</span>
      </button>
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.downloadCppCsv('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⬇</span><span>Baixar CSV</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppCsvConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-csv-ctx-menu")) {
        this.closeCppLoopPopups();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  openCppCsvConfigModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    this.closeCppCsvConfigModal();
    const cfg = this.getCppCsvConfig(node);
    const modal = document.createElement("div");
    modal.id = "board-cpp-csv-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppCsvConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:420px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#064e3b; color:#6ee7b7; border:1px solid #047857; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">CSV</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações do CSV</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppCsvConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Nome do arquivo</span>
            <input id="cpp-csv-cfg-name" type="text" value="${escapeHtml(cfg.fileName)}"
              style="width:160px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Delimitador</span>
            <select id="cpp-csv-cfg-delim" style="width:160px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px;">
              <option value="auto" ${cfg.delimiter === "auto" ? "selected" : ""}>Automático</option>
              <option value="," ${cfg.delimiter === "," ? "selected" : ""}>Vírgula (,)</option>
              <option value=";" ${cfg.delimiter === ";" ? "selected" : ""}>Ponto e vírgula (;)</option>
              <option value="\t" ${cfg.delimiter === "\t" ? "selected" : ""}>Tabulação (\\t)</option>
            </select>
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>1ª linha é cabeçalho</span>
            <input id="cpp-csv-cfg-header" type="checkbox" ${cfg.hasHeader ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#10b981; cursor:pointer;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Valores / Conversão</span>
            <select id="cpp-csv-cfg-policy" style="width:160px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px;">
              <option value="zero" ${cfg.invalidPolicy === "zero" ? "selected" : ""}>Inválidos -> 0</option>
              <option value="skip" ${cfg.invalidPolicy === "skip" ? "selected" : ""}>Ignorar linha inválida</option>
              <option value="string" ${cfg.invalidPolicy === "string" ? "selected" : ""}>Forçar texto (string)</option>
            </select>
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Habilitar entradas para gerar CSV de vectors</span>
            <input id="cpp-csv-cfg-export-en" type="checkbox" ${cfg.enableExportInputs ? "checked" : ""}
              onchange="document.getElementById('cpp-csv-cfg-inputs-row').style.opacity = this.checked ? '1' : '0.45';"
              style="width:16px; height:16px; accent-color:#10b981; cursor:pointer;" />
          </label>
          <label id="cpp-csv-cfg-inputs-row" style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0; opacity:${cfg.enableExportInputs ? "1" : "0.45"};">
            <span>Qtd. de entradas (vectors)</span>
            <input id="cpp-csv-cfg-inputs-cnt" type="number" min="1" max="6" step="1" value="${cfg.exportInputCount}"
              style="width:80px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppCsvConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppCsvConfig('${nodeId}')"
              style="background:#059669; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  closeCppCsvConfigModal() {
    document.getElementById("board-cpp-csv-config-modal")?.remove();
  },

  saveCppCsvConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    const nameEl = document.getElementById("cpp-csv-cfg-name");
    const delimEl = document.getElementById("cpp-csv-cfg-delim");
    const hdrEl = document.getElementById("cpp-csv-cfg-header");
    const polEl = document.getElementById("cpp-csv-cfg-policy");
    const expEl = document.getElementById("cpp-csv-cfg-export-en");
    const cntEl = document.getElementById("cpp-csv-cfg-inputs-cnt");
    this.closeCppCsvConfigModal();

    this.pushHistory();
    node.cppCsvFileName = (nameEl?.value || "dados.csv").trim() || "dados.csv";
    node.cppCsvDelimiter = delimEl?.value || "auto";
    node.cppCsvHasHeader = hdrEl ? !!hdrEl.checked : true;
    node.cppCsvInvalidPolicy = polEl?.value || "zero";
    node.cppCsvEnableInputs = expEl ? !!expEl.checked : false;
    const cnt = parseInt(cntEl?.value || "1", 10);
    node.cppCsvInputCount = Number.isFinite(cnt) ? Math.max(1, Math.min(6, cnt)) : 1;
    if (!node.cppCsvEnableInputs) {
      delete node.cppCsvGeneratedText;
    }
    this.refreshCppFlowOutputs(true);
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  toggleCppLoopHideNewAcc(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    this.pushHistory();
    node.loopHideNewAcc = !node.loopHideNewAcc;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.closeCppLoopPopups();
  },

  _openLoopBlockCtxMenu(id, fitHandler, nodeId, clientX, clientY) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node) return;
    const bcfg = this.getCppLoopBlockConfig?.(node) || { bodyMode: "code", accumType: "vector<double>" };
    const menu = document.createElement("div");
    menu.id = id;
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 160, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    const nextMode = bcfg.bodyMode === "blocks" ? "code" : "blocks";
    menu.innerHTML = `
      <button type="button" onclick="${fitHandler}"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar ao texto</span>
      </button>
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.setCppLoopBodyMode('${node.id}', '${nextMode}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⇄</span><span>${bcfg.bodyMode === "blocks" ? "Usar código direto" : "Usar corpo por blocos"}</span>
      </button>
      <button type="button" onclick="BoardEditor.enterCppLoopBody('${node.id}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#a5b4fc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🔍</span><span>Editar Corpo</span>
      </button>
      ${bcfg.bodyMode === "blocks" && bcfg.accumType !== "none" ? `
        <button type="button" onclick="BoardEditor.toggleCppLoopHideNewAcc('${node.id}')"
          style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
          onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
          <span style="display:flex; align-items:center; gap:8px;"><span>👁</span><span>Esconder "novo acc"</span></span>
          <span style="font-size:11px; color:${node.loopHideNewAcc === true ? "#34d399" : "#64748b"};">${node.loopHideNewAcc === true ? "ON" : "OFF"}</span>
        </button>
      ` : ""}
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest(`#${id}`)) {
        this.closeCppLoopPopups();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  openCppForPopup(nodeId, clientX, clientY) {
    this._openLoopBlockCtxMenu("board-cpp-for-ctx-menu", `BoardEditor.fitCppForToText('${nodeId}')`, nodeId, clientX, clientY);
  },

  openCppWhilePopup(nodeId, clientX, clientY) {
    this._openLoopBlockCtxMenu("board-cpp-while-ctx-menu", `BoardEditor.fitCppWhileToText('${nodeId}')`, nodeId, clientX, clientY);
  },

  openCppDoWhilePopup(nodeId, clientX, clientY) {
    this._openLoopBlockCtxMenu("board-cpp-do-while-ctx-menu", `BoardEditor.fitCppDoWhileToText('${nodeId}')`, nodeId, clientX, clientY);
  },

  openCppGlobalPopup(nodeId, clientX, clientY) {
    this.openCppFitCtxMenu("board-cpp-global-ctx-menu", `BoardEditor.fitCppGlobalToText('${nodeId}')`, clientX, clientY);
  },

  openCppMatrixPopup(nodeId, clientX, clientY) {
    this.openCppFitCtxMenu("board-cpp-matrix-ctx-menu", `BoardEditor.fitCppMatrixToText('${nodeId}')`, clientX, clientY);
  },

  openCppStdinPopup(nodeId, clientX, clientY) {
    this.openCppFitCtxMenu("board-cpp-stdin-ctx-menu", `BoardEditor.fitCppStdinToText('${nodeId}')`, clientX, clientY);
  },

  fitCppStdinToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-stdin");
    if (!node) return;
    this.pushHistory();
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(16, ...lines.map(l => l.length));
    node.w = Math.max(190, Math.min(680, Math.ceil(maxChars * 7.5 + 36)));
    node.h = Math.max(115, Math.min(700, Math.ceil(lines.length * 19.5 + 58)));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppMatrixToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    this.pushHistory();
    const mat = this.getCppMatrixData(node);
    const maxCellChars = Math.max(3, ...mat.values.flat().map(v => String(v ?? "").length));
    const cellW = Math.max(46, Math.ceil(maxCellChars * 7.5 + 18));
    node.w = Math.max(220, Math.min(920, mat.cols * cellW + (mat.cols - 1) * 6 + 24));
    node.h = Math.max(150, Math.min(760, mat.rows * 34 + 68));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppStructPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-struct");
    if (!node) return;
    const isCollapsed = !!node.cppCollapsed;
    const menu = document.createElement("div");
    menu.id = "board-cpp-struct-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 104, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppStructToText('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCppStructMinimize('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>${isCollapsed ? "▢" : "—"}</span><span>${isCollapsed ? "Expandir bloco" : "Minimizar (apenas título)"}</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-struct-ctx-menu")) {
        document.getElementById("board-cpp-struct-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  toggleCppStructMinimize(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-struct");
    if (!node) return;
    this.pushHistory();
    if (!node.cppCollapsed) {
      const structM = String(node.text || "").match(/\bstruct\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
      const nameLen = structM ? structM[1].length : 0;
      node.cppSavedW = node.w;
      node.cppSavedH = node.h;
      node.cppCollapsed = true;
      node.w = Math.max(100, Math.round(86 + nameLen * 7.2));
      node.h = 34;
    } else {
      node.cppCollapsed = false;
      node.w = node.cppSavedW || 290;
      node.h = node.cppSavedH || 185;
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppStructToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-struct");
    if (!node) return;
    this.pushHistory();
    node.cppCollapsed = false;
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(18, ...lines.map(l => l.length));
    node.w = Math.max(220, Math.min(760, Math.ceil(maxChars * 7.5 + 36)));
    node.h = Math.max(120, Math.min(900, Math.ceil(lines.length * 19.5 + 58)));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppGlobalToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-global");
    if (!node) return;
    this.pushHistory();
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(18, ...lines.map(l => l.length));
    node.w = Math.max(200, Math.min(720, Math.ceil(maxChars * 7.5 + 36)));
    node.h = Math.max(110, Math.min(800, Math.ceil(lines.length * 19.5 + 58)));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppLoopToText(node, allLines, bodyLineCount, minW, minH) {
    this.pushHistory();
    const maxChars = Math.max(18, ...allLines.map(l => l.length));
    node.w = Math.max(minW, Math.min(820, Math.ceil(maxChars * 7.4 + 48)));
    node.h = Math.max(minH, Math.min(1100, bodyLineCount * 18 + 132));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppForToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-for");
    if (!node) return;
    const cfg = this.getCppForConfig(node);
    const bodyLines = String(cfg.body || "").split("\n");
    const headerLine = `for (${cfg.init}; ${cfg.cond}; ${cfg.step}) {`;
    this.fitCppLoopToText(node, [headerLine, ...bodyLines], Math.max(2, bodyLines.length), 290, 175);
  },

  fitCppWhileToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-while");
    if (!node) return;
    const cfg = this.getCppWhileConfig(node);
    const bodyLines = String(cfg.body || "").split("\n");
    const headerLine = `while (${cfg.cond}) {`;
    this.fitCppLoopToText(node, [headerLine, ...bodyLines], Math.max(2, bodyLines.length), 240, 165);
  },

  fitCppDoWhileToText(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-do-while");
    if (!node) return;
    const cfg = this.getCppWhileConfig(node);
    const bodyLines = String(cfg.body || "").split("\n");
    const footerLine = `} while (${cfg.cond});`;
    this.fitCppLoopToText(node, [footerLine, ...bodyLines], Math.max(2, bodyLines.length), 240, 175);
  },

  openCppOutputPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppLoopPopups();
    this.closeCppOutputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
    const autoScroll = node ? node.cppOutAutoScroll !== false : true;
    const menu = document.createElement("div");
    menu.id = "board-cpp-output-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 220, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 144, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:196px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.fitCppOutputToText('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⤢</span><span>Ajustar tamanho ao texto</span>
      </button>
      <button type="button" onclick="BoardEditor.toggleCppAutoScroll('${nodeId}')"
        style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span style="display:flex; align-items:center; gap:8px;"><span>↕</span><span>Auto rolamento</span></span>
        <span style="font-size:11px; color:${autoScroll ? "#34d399" : "#64748b"};">${autoScroll ? "ON" : "OFF"}</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppOutputConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configuração</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-output-ctx-menu")) {
        this.closeCppOutputPopup();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  closeCppOutputPopup() {
    document.getElementById("board-cpp-output-ctx-menu")?.remove();
  },

  openCppOutputConfigModal(nodeId) {
    this.closeCppOutputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
    if (!node) return;
    this.closeCppOutputConfigModal();
    const showLines = node.cppOutLineNumbers !== false;
    const showTs = node.cppOutTimestamps === true;
    const modal = document.createElement("div");
    modal.id = "board-cpp-output-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppOutputConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:380px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#78350f; color:#fde68a; border:1px solid #b45309; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Saída</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configuração</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppOutputConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:14px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Exibir número de linhas na saída</span>
            <input id="cpp-out-cfg-lines" type="checkbox" ${showLines ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#f59e0b; cursor:pointer;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Exibir timestamp em cada linha da saída</span>
            <input id="cpp-out-cfg-ts" type="checkbox" ${showTs ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#f59e0b; cursor:pointer;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppOutputConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppOutputConfig('${nodeId}')"
              style="background:#d97706; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  closeCppOutputConfigModal() {
    document.getElementById("board-cpp-output-config-modal")?.remove();
  },

  saveCppOutputConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
    if (!node) return;
    const cb = document.getElementById("cpp-out-cfg-lines");
    const tsCb = document.getElementById("cpp-out-cfg-ts");
    const nextLines = cb ? !!cb.checked : true;
    const nextTs = tsCb ? !!tsCb.checked : false;
    this.closeCppOutputConfigModal();
    const curLines = node.cppOutLineNumbers !== false;
    const curTs = node.cppOutTimestamps === true;
    if (curLines === nextLines && curTs === nextTs) return;
    this.pushHistory();
    node.cppOutLineNumbers = nextLines;
    node.cppOutTimestamps = nextTs;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppCodePopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp");
    const autoScroll = node ? node.cppOutAutoScroll !== false : true;
    const menu = document.createElement("div");
    menu.id = "board-cpp-code-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 230, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 104, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:210px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.toggleCppAutoScroll('${nodeId}')"
        style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span style="display:flex; align-items:center; gap:8px;"><span>↕</span><span>Auto rolamento (saída)</span></span>
        <span style="font-size:11px; color:${autoScroll ? "#34d399" : "#64748b"};">${autoScroll ? "ON" : "OFF"}</span>
      </button>
      <button type="button" onclick="BoardEditor.openCppCodeConfigModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⚙</span><span>Configurações</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-code-ctx-menu")) {
        this.closeCppLoopPopups();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  toggleCppAutoScroll(nodeId) {
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-output" || n.type === "cpp"));
    if (!node) return;
    this.pushHistory();
    node.cppOutAutoScroll = !(node.cppOutAutoScroll !== false);
    this.scheduleSave();
    this.renderNodesAndSvg();
    if (node.cppOutAutoScroll) {
      this.applyCppAutoScrollDOM?.(nodeId);
    }
  },

  openCppCodeConfigModal(nodeId) {
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp");
    if (!node) return;
    this.closeCppCodeConfigModal();
    const showLines = node.cppLineNumbers === true;
    const curTimeout = Number(node.cppTimeout) > 0 ? Number(node.cppTimeout) : "";
    const modal = document.createElement("div");
    modal.id = "board-cpp-code-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppCodeConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:380px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#1e293b; color:#cbd5e1; border:1px solid #334155; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">C/C++</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppCodeConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:14px;">
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; cursor:pointer; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Exibir número da linha à esquerda</span>
            <input id="cpp-code-cfg-lines" type="checkbox" ${showLines ? "checked" : ""}
              style="width:16px; height:16px; accent-color:#6366f1; cursor:pointer;" />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border-radius:10px; background:#020617; border:1px solid #1e293b; font-size:12px; font-weight:600; color:#e2e8f0;">
            <span>Timeout de execução / stdin (s)</span>
            <input id="cpp-code-cfg-timeout" type="number" min="1" max="3600" step="1" placeholder="auto (1800s stdin)" value="${curTimeout}"
              style="width:130px; padding:5px 8px; border-radius:6px; background:#0f172a; border:1px solid #334155; color:#f8fafc; font-size:12px; text-align:right;" />
          </label>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppCodeConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppCodeConfig('${nodeId}')"
              style="background:#4f46e5; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  closeCppCodeConfigModal() {
    document.getElementById("board-cpp-code-config-modal")?.remove();
  },

  saveCppCodeConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp");
    if (!node) return;
    const cb = document.getElementById("cpp-code-cfg-lines");
    const nextVal = cb ? !!cb.checked : false;
    const tmEl = document.getElementById("cpp-code-cfg-timeout");
    const rawTm = tmEl ? parseFloat(tmEl.value) : NaN;
    const nextTimeout = Number.isFinite(rawTm) && rawTm > 0 ? Math.max(1, Math.min(3600, rawTm)) : null;
    this.closeCppCodeConfigModal();
    if ((node.cppLineNumbers === true) === nextVal && (node.cppTimeout ?? null) === nextTimeout) return;
    this.pushHistory();
    node.cppLineNumbers = nextVal;
    if (nextTimeout !== null) node.cppTimeout = nextTimeout;
    else delete node.cppTimeout;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppOutputToText(nodeId) {
    this.closeCppOutputPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
    if (!node) return;
    this.pushHistory();
    const evalRes = this.evaluateCppOutputNode(nodeId);
    const textLines = [];
    if (evalRes.executed && !evalRes.ok) {
      textLines.push(...String(evalRes.stderr || "Erro").split("\n"));
    } else {
      (evalRes.items || []).forEach(it => {
        textLines.push(`${it.label}${it.type ? ` (${it.type})` : ""}  ${it.value}`);
      });
      (evalRes.warnings || []).forEach(w => textLines.push(`⚠ ${w}`));
      if (evalRes.executed && evalRes.stdout) {
        textLines.push(...String(evalRes.stdout).split("\n"));
      }
    }
    if (!textLines.length) textLines.push("Conecte uma Entrada ou Função");
    const maxChars = Math.max(18, ...textLines.map(l => l.length));
    node.w = Math.max(120, Math.min(400, Math.ceil(maxChars * 7.5 + 20)));
    node.h = Math.max(60, Math.min(600, Math.ceil(textLines.length * 22 + 64)));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  fitCppClassToCode(nodeId) {
    this.closeCppClassPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-class");
    if (!node) return;
    this.pushHistory();
    node.cppCollapsed = false;
    const lines = String(node.text || "").split("\n");
    const maxChars = Math.max(24, ...lines.map(l => l.length));
    node.w = Math.max(300, Math.min(960, Math.ceil(maxChars * 7.6 + 44)));
    node.h = Math.max(140, Math.min(1400, Math.ceil(lines.length * 19.5 + 58)));
    this.syncBoundArrows();
    this.renderNodesAndSvg();

    const vp = document.getElementById("board-viewport");
    if (vp && this.board.viewport) {
      const vpW = vp.clientWidth || window.innerWidth;
      const vpH = vp.clientHeight || window.innerHeight;
      const pad = 48;
      const fitZoom = Math.max(0.25, Math.min(1, (vpW - pad * 2) / node.w, (vpH - pad * 2) / node.h));
      this.board.viewport.zoom = Number(fitZoom.toFixed(3));
      this.board.viewport.panX = Math.round((vpW - node.w * fitZoom) / 2 - node.x * fitZoom);
      this.board.viewport.panY = Math.round((vpH - node.h * fitZoom) / 2 - node.y * fitZoom);
      this.applyViewportTransform();
    }
    this.scheduleSave();
  },

  toggleCppClassMinimize(nodeId) {
    this.closeCppClassPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-class");
    if (!node) return;
    this.pushHistory();
    if (!node.cppCollapsed) {
      const clsInfo = this.parseCppClassInfo(node.text || "");
      const nameLen = clsInfo.valid ? clsInfo.name.length : 0;
      node.cppSavedW = node.w;
      node.cppSavedH = node.h;
      node.cppCollapsed = true;
      node.w = Math.max(100, Math.round(86 + nameLen * 7.2));
      node.h = 34;
    } else {
      node.cppCollapsed = false;
      node.w = node.cppSavedW || 340;
      node.h = node.cppSavedH || 230;
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  openCppOpConfigModal(nodeId) {
    this.closeCppOpPopup();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-op");
    if (!node) return;
    const cfg = this.getCppOpConfig(node);
    this.closeCppOpConfigModal();

    const modal = document.createElement("div");
    modal.id = "board-cpp-op-config-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:125; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppOpConfigModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:440px; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#0c4a6e; color:#7dd3fc; border:1px solid #0369a1; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; text-transform:uppercase;">Operação</span>
            <h3 style="margin:0; font-size:14px; font-weight:700; color:#f8fafc;">Configurações do bloco</h3>
          </div>
          <button type="button" onclick="BoardEditor.closeCppOpConfigModal()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer; padding:4px 8px;">✕</button>
        </div>
        <div style="padding:16px; display:flex; flex-direction:column; gap:14px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <label style="display:flex; flex-direction:column; gap:6px; font-size:12px; color:#cbd5e1;">
              <span>Entradas (N)</span>
              <input id="cpp-op-cfg-in" type="number" min="1" max="12" value="${cfg.inputs}"
                style="background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:8px 10px; font-size:13px; font-weight:600;" />
            </label>
            <label style="display:flex; flex-direction:column; gap:6px; font-size:12px; color:#cbd5e1;">
              <span>Saídas (M)</span>
              <input id="cpp-op-cfg-out" type="number" min="1" max="12" value="${cfg.outputs}"
                oninput="BoardEditor.updateCppOpConfigModalOutputs()"
                style="background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:8px 10px; font-size:13px; font-weight:600;" />
            </label>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div style="display:flex; align-items:center; justify-content:space-between;">
              <span style="font-size:12px; font-weight:600; color:#cbd5e1;">Expressões por saída</span>
              <span style="font-size:10px; color:#94a3b8;">Ex: +++, ++-, *, **, /, //</span>
            </div>
            <div id="cpp-op-cfg-exprs" style="display:flex; flex-direction:column; gap:8px; max-height:220px; overflow:auto;"></div>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:6px; border-top:1px solid #1e293b;">
            <button type="button" onclick="BoardEditor.closeCppOpConfigModal()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppOpConfig('${nodeId}')"
              style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this._cppOpDraftExprs = [...cfg.exprs];
    this.updateCppOpConfigModalOutputs();
  },

  updateCppOpConfigModalOutputs() {
    const outInput = document.getElementById("cpp-op-cfg-out");
    const host = document.getElementById("cpp-op-cfg-exprs");
    if (!outInput || !host) return;
    const existing = Array.from(host.querySelectorAll("input[data-op-expr-idx]")).map(el => el.value);
    if (existing.length) this._cppOpDraftExprs = existing;
    const count = Math.max(1, Math.min(12, parseInt(outInput.value, 10) || 1));
    let html = "";
    for (let i = 0; i < count; i++) {
      const val = this._cppOpDraftExprs?.[i] ?? "+";
      html += `
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:11px; color:#94a3b8; width:58px; flex-shrink:0;">Saída ${i + 1}:</span>
          <input type="text" data-op-expr-idx="${i}" value="${escapeHtml(val)}" placeholder="+++, ++-, *, **, /, //"
            style="flex:1; background:#020617; color:#38bdf8; border:1px solid #334155; border-radius:8px; padding:7px 10px; font-family:ui-monospace,monospace; font-size:13px; font-weight:600;" />
        </div>
      `;
    }
    host.innerHTML = html;
  },

  closeCppOpConfigModal() {
    document.getElementById("board-cpp-op-config-modal")?.remove();
  },

  saveCppOpConfig(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-op");
    if (!node) return;
    const inVal = Math.max(1, Math.min(12, parseInt(document.getElementById("cpp-op-cfg-in")?.value, 10) || 1));
    const outVal = Math.max(1, Math.min(12, parseInt(document.getElementById("cpp-op-cfg-out")?.value, 10) || 1));
    const exprInputs = Array.from(document.querySelectorAll("#cpp-op-cfg-exprs input[data-op-expr-idx]"));
    const exprs = [];
    for (let i = 0; i < outVal; i++) {
      exprs.push(this.normalizeCppOpOperators(exprInputs[i]?.value ?? "+"));
    }
    this.pushHistory();
    node.opInputs = inVal;
    node.opOutputs = outVal;
    node.opExprs = exprs;
    const minH = Math.max(110, Math.max(inVal, outVal) * 28 + 56);
    if ((node.h || 130) < minH) node.h = minH;
    this.closeCppOpConfigModal();
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  openCppGroupPopup(nodeId, clientX, clientY) {
    this.closeCppOpPopup();
    this.closeCppClassPopup();
    this.closeCppInputPopup();
    this.closeCppIfPopup();
    this.closeCppSwitchPopup();
    this.closeCppOutputPopup();
    this.closeCppLoopPopups();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-group");
    if (!node) return;
    const menu = document.createElement("div");
    menu.id = "board-cpp-group-ctx-menu";
    const left = Math.max(8, Math.min(window.innerWidth - 210, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 190, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:110; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.45); min-width:190px; display:flex; flex-direction:column; gap:2px;`;
    menu.innerHTML = `
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.enterCppGroup('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🔍</span><span>Zoom (abrir subfluxo)</span>
      </button>
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.openCppGroupRenameModal('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#f8fafc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>✎</span><span>Renomear subfluxo</span>
      </button>
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.saveCppGroupToMenu('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#a5b4fc; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>💾</span><span>Salvar no menu</span>
      </button>
      <button type="button" onclick="BoardEditor.closeCppLoopPopups(); BoardEditor.ungroupCppGroupNode('${nodeId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#fca5a5; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>⊟</span><span>Desagrupar subfluxo</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-cpp-group-ctx-menu")) {
        this.closeCppLoopPopups();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  openCppGroupRenameModal(nodeId) {
    document.getElementById("board-cpp-group-rename-modal")?.remove();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-group");
    if (!node) return;
    const modal = document.createElement("div");
    modal.id = "board-cpp-group-rename-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:130; background:rgba(2,6,23,0.62); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    modal.innerHTML = `
      <div style="width:100%; max-width:360px; background:#0f172a; border:1px solid #334155; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.65); overflow:hidden;">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; border-bottom:1px solid #1e293b;">
          <span style="font-size:13px; font-weight:700; color:#f8fafc;">Renomear Subfluxo</span>
          <button type="button" onclick="document.getElementById('board-cpp-group-rename-modal')?.remove()"
            style="background:transparent; color:#94a3b8; border:none; font-size:15px; cursor:pointer;">✕</button>
        </div>
        <div style="padding:14px 16px; display:flex; flex-direction:column; gap:12px;">
          <input id="cpp-group-rename-input" type="text" value="${escapeHtml(node.groupName || "Subfluxo")}"
            onkeydown="if(event.key==='Enter'){event.preventDefault();BoardEditor.saveCppGroupRename('${nodeId}');}"
            style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:8px 10px; font-size:13px; font-weight:600; outline:none;" />
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" onclick="document.getElementById('board-cpp-group-rename-modal')?.remove()"
              style="background:#1e293b; color:#e2e8f0; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Cancelar</button>
            <button type="button" onclick="BoardEditor.saveCppGroupRename('${nodeId}')"
              style="background:#4f46e5; color:#ffffff; border:none; padding:7px 14px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">Salvar</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const inp = document.getElementById("cpp-group-rename-input");
    if (inp) { inp.focus(); inp.select(); }
  },

  saveCppGroupRename(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-group");
    const inp = document.getElementById("cpp-group-rename-input");
    if (!node || !inp) return;
    const next = String(inp.value || "").trim() || "Subfluxo";
    document.getElementById("board-cpp-group-rename-modal")?.remove();
    if (node.groupName === next) return;
    this.pushHistory();
    node.groupName = next;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  resolveBindAnchorPort(node, bind, kind) {
    if (!node || !bind) return null;
    const anchors = this.getNodeAnchors(node).filter(a => a.kind === kind);
    if (!anchors.length) return null;
    if (bind.portId) {
      const byId = anchors.find(a => a.portId === bind.portId);
      if (byId) return byId;
    }
    if (typeof bind.rx === "number" && typeof bind.ry === "number") {
      let best = anchors[0];
      let bestD = Infinity;
      for (const a of anchors) {
        const d = Math.hypot((a.rx ?? 0) - bind.rx, (a.ry ?? 0) - bind.ry);
        if (d < bestD) { bestD = d; best = a; }
      }
      if (bestD < 0.25) return best;
    }
    return anchors[0];
  },

  groupSelectionIntoCppGroup() {
    if (!this.board) return;
    this.normalizeAllCppArrows?.();
    const selNodes = this.selectedItems
      .filter(s => s.kind === "node")
      .map(s => this.board.nodes.find(n => n.id === s.id))
      .filter(n => n && this.isCppFlowBlockType?.(n.type));
    if (selNodes.length < 1) {
      if (typeof showToast === "function") showToast("Selecione pelo menos 1 bloco C/C++ para criar um Subfluxo.", "info");
      return null;
    }

    this.pushHistory();
    const selSet = new Set(selNodes.map(n => n.id));
    const innerNodesRaw = this.board.nodes.filter(n => selSet.has(n.id));
    const innerArrowsRaw = [];
    const extInArrows = [];
    const extOutArrows = [];
    const keepArrows = [];

    for (const arr of (this.board.arrows || [])) {
      const sIn = selSet.has(arr.startBind?.nodeId);
      const eIn = selSet.has(arr.endBind?.nodeId);
      if (sIn && eIn) innerArrowsRaw.push(arr);
      else if (!sIn && eIn) { extInArrows.push(arr); keepArrows.push(arr); }
      else if (sIn && !eIn) { extOutArrows.push(arr); keepArrows.push(arr); }
      else keepArrows.push(arr);
    }

    const innerNodes = JSON.parse(JSON.stringify(innerNodesRaw));
    const innerArrows = JSON.parse(JSON.stringify(innerArrowsRaw));
    const innerById = new Map(innerNodes.map(n => [n.id, n]));

    // Ensure boundary outputs that also drive internal nodes remain exposed on the group node
    const pinnedOutKeys = [];
    for (const arr of extOutArrows) {
      const src = innerById.get(arr.startBind.nodeId);
      const anch = this.resolveBindAnchorPort(src, arr.startBind, "out");
      if (src && anch) pinnedOutKeys.push(`${src.id}:${anch.portId}`);
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of innerNodes) {
      minX = Math.min(minX, n.x || 0);
      minY = Math.min(minY, n.y || 0);
      maxX = Math.max(maxX, (n.x || 0) + (n.w || 160));
      maxY = Math.max(maxY, (n.y || 0) + (n.h || 100));
    }
    const existingCount = this.board.nodes.filter(n => n.type === "cpp-group").length;
    const groupNode = {
      id: this.genId ? this.genId("node") : `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: "cpp-group",
      x: Math.round((minX + maxX) / 2 - 170),
      y: Math.round((minY + maxY) / 2 - 110),
      w: 340,
      h: 220,
      color: "slate",
      groupName: `Subfluxo ${existingCount + 1}`,
      innerNodes,
      innerArrows,
      ...(pinnedOutKeys.length ? { _pinnedOutKeys: [...new Set(pinnedOutKeys)] } : {})
    };

    const { exposedInputs, exposedOutputs } = this.computeCppGroupPorts(groupNode);
    const portRows = Math.max(exposedInputs.length, exposedOutputs.length);
    if (portRows > 4) {
      groupNode.h = Math.max(220, portRows * 36 + 64);
      groupNode.y = Math.round((minY + maxY) / 2 - groupNode.h / 2);
    }
    const groupAnchors = this.getCppGroupAnchors(groupNode);

    for (const arr of extInArrows) {
      const targetInner = innerById.get(arr.endBind.nodeId);
      const innerAnch = this.resolveBindAnchorPort(targetInner, arr.endBind, "in");
      const targetPortId = innerAnch?.portId || arr.endBind.portId;
      const expIn = exposedInputs.find(ei => ei.innerNodeId === arr.endBind.nodeId && ei.innerPortId === targetPortId)
        || exposedInputs.find(ei => ei.innerNodeId === arr.endBind.nodeId);
      if (expIn) {
        const gAnch = groupAnchors.find(a => a.portId === expIn.portId);
        arr.endBind = {
          nodeId: groupNode.id,
          portId: expIn.portId,
          rx: gAnch ? gAnch.rx : 0,
          ry: gAnch ? gAnch.ry : 0.5
        };
      }
    }

    for (const arr of extOutArrows) {
      const srcInner = innerById.get(arr.startBind.nodeId);
      const innerAnch = this.resolveBindAnchorPort(srcInner, arr.startBind, "out");
      const srcPortId = innerAnch?.portId || arr.startBind.portId;
      const expOut = exposedOutputs.find(eo => eo.innerNodeId === arr.startBind.nodeId && eo.innerPortId === srcPortId)
        || exposedOutputs.find(eo => eo.innerNodeId === arr.startBind.nodeId);
      if (expOut) {
        const gAnch = groupAnchors.find(a => a.portId === expOut.portId);
        arr.startBind = {
          nodeId: groupNode.id,
          portId: expOut.portId,
          rx: gAnch ? gAnch.rx : 1,
          ry: gAnch ? gAnch.ry : 0.5
        };
      }
    }

    this.board.nodes = this.board.nodes.filter(n => !selSet.has(n.id));
    this.board.nodes.push(groupNode);
    this.board.arrows = keepArrows;
    this.setSingleSelected("node", groupNode.id);
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    return groupNode;
  },

  ungroupCppGroupNode(nodeId) {
    if (!this.board) return false;
    const groupNode = this.board.nodes.find(n => n.id === nodeId && n.type === "cpp-group");
    if (!groupNode) return false;
    this.pushHistory();
    this.computeCppGroupPorts(groupNode);
    const expIns = Array.isArray(groupNode.exposedInputs) ? groupNode.exposedInputs : [];
    const expOuts = Array.isArray(groupNode.exposedOutputs) ? groupNode.exposedOutputs : [];

    const restoredNodes = JSON.parse(JSON.stringify(Array.isArray(groupNode.innerNodes) ? groupNode.innerNodes : []));
    const restoredArrows = JSON.parse(JSON.stringify(Array.isArray(groupNode.innerArrows) ? groupNode.innerArrows : []));

    if (restoredNodes.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of restoredNodes) {
        minX = Math.min(minX, n.x || 0);
        minY = Math.min(minY, n.y || 0);
        maxX = Math.max(maxX, (n.x || 0) + (n.w || 160));
        maxY = Math.max(maxY, (n.y || 0) + (n.h || 100));
      }
      const inCx = (minX + maxX) / 2;
      const inCy = (minY + maxY) / 2;
      const grpCx = (groupNode.x || 0) + (groupNode.w || 340) / 2;
      const grpCy = (groupNode.y || 0) + (groupNode.h || 220) / 2;
      const dx = Math.round(grpCx - inCx);
      const dy = Math.round(grpCy - inCy);
      restoredNodes.forEach(n => { n.x = (n.x || 0) + dx; n.y = (n.y || 0) + dy; });
      restoredArrows.forEach(a => {
        a.x1 = (a.x1 || 0) + dx; a.y1 = (a.y1 || 0) + dy;
        a.x2 = (a.x2 || 0) + dx; a.y2 = (a.y2 || 0) + dy;
      });
    }

    const restoredById = new Map(restoredNodes.map(n => [n.id, n]));
    for (const arr of (this.board.arrows || [])) {
      if (arr.endBind?.nodeId === groupNode.id) {
        const expIn = expIns.find(ei => ei.portId === arr.endBind.portId) || expIns[0];
        const innerN = expIn ? restoredById.get(expIn.innerNodeId) : null;
        if (expIn && innerN) {
          const anch = this.getNodeAnchors(innerN).find(a => a.portId === expIn.innerPortId && a.kind === "in");
          arr.endBind = {
            nodeId: innerN.id,
            portId: expIn.innerPortId,
            rx: anch ? anch.rx : 0,
            ry: anch ? anch.ry : 0.5
          };
        } else {
          arr.endBind = null;
        }
      }
      if (arr.startBind?.nodeId === groupNode.id) {
        const expOut = expOuts.find(eo => eo.portId === arr.startBind.portId) || expOuts[0];
        const innerN = expOut ? restoredById.get(expOut.innerNodeId) : null;
        if (expOut && innerN) {
          const anch = this.getNodeAnchors(innerN).find(a => a.portId === expOut.innerPortId && a.kind === "out");
          arr.startBind = {
            nodeId: innerN.id,
            portId: expOut.innerPortId,
            rx: anch ? anch.rx : 1,
            ry: anch ? anch.ry : 0.5
          };
        } else {
          arr.startBind = null;
        }
      }
    }

    this.board.nodes = this.board.nodes.filter(n => n.id !== groupNode.id);
    this.board.nodes.push(...restoredNodes);
    this.board.arrows.push(...restoredArrows);
    this.selectedItems = restoredNodes.map(n => ({ kind: "node", id: n.id }));
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    return true;
  },

  enterCppGroup(nodeId) {
    if (!this.board) return false;
    const groupNode = this.board.nodes.find(n => n.id === nodeId && (n.type === "cpp-group" || (n.type === "custom-shape" && Array.isArray(n.innerNodes))));
    if (!groupNode) return false;
    this.closeRadialMenu?.();
    this.closeCppLoopPopups();
    if (!Array.isArray(groupNode.innerNodes)) groupNode.innerNodes = [];
    if (!Array.isArray(groupNode.innerArrows)) groupNode.innerArrows = [];

    this._groupStack = this._groupStack || [];
    this._groupStack.push({
      groupNodeId: groupNode.id,
      groupName: groupNode.groupName || "Subfluxo",
      parentNodes: this.board.nodes,
      parentArrows: this.board.arrows,
      parentStrokes: this.board.strokes || [],
      parentCadShapes: this.board.cadShapes || [],
      parentViewport: { ...(this.board.viewport || { panX: 0, panY: 0, zoom: 1 }) }
    });

    this.board.nodes = groupNode.innerNodes;
    this.board.arrows = groupNode.innerArrows;
    this.board.strokes = [];
    this.board.cadShapes = [];
    this.selectedItems = [];
    this.editingNodeId = null;
    this.history = [];

    // Center viewport over inner nodes when inside a browser DOM viewport
    const vpEl = typeof document !== "undefined" ? document.getElementById("board-viewport") : null;
    if (groupNode.innerNodes.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of groupNode.innerNodes) {
        minX = Math.min(minX, n.x || 0);
        minY = Math.min(minY, n.y || 0);
        maxX = Math.max(maxX, (n.x || 0) + (n.w || 160));
        maxY = Math.max(maxY, (n.y || 0) + (n.h || 100));
      }
      const rect = vpEl ? vpEl.getBoundingClientRect() : { width: 1000, height: 640 };
      const vw = rect.width || 1000;
      const vh = rect.height || 640;
      const bw = Math.max(200, maxX - minX + 160);
      const bh = Math.max(160, maxY - minY + 160);
      const zoom = Math.max(0.45, Math.min(1.15, Math.min(vw / bw, vh / bh)));
      this.board.viewport = {
        zoom,
        panX: vw / 2 - ((minX + maxX) / 2) * zoom,
        panY: vh / 2 - ((minY + maxY) / 2) * zoom
      };
    }

    this.applyViewportTransform();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    return true;
  },

  exitCppGroupLevel(toLevel = null) {
    if (!this.board || !this._groupStack?.length) return false;
    const targetLen = toLevel === null ? this._groupStack.length - 1 : Math.max(0, Math.min(this._groupStack.length, toLevel));
    if (targetLen >= this._groupStack.length) return false;

    this.closeRadialMenu?.();
    this.closeCppLoopPopups();
    this.editingNodeId = null;

    let lastGroupId = null;
    while (this._groupStack.length > targetLen) {
      const frame = this._groupStack.pop();
      const groupNode = frame.parentNodes.find(n => n.id === frame.groupNodeId && (
        frame.isLoopBody ? (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while") : (n.type === "cpp-group" || n.type === "custom-shape")
      ));
      if (groupNode) {
        groupNode.innerNodes = this.board.nodes;
        groupNode.innerArrows = this.board.arrows;
        if (!frame.isLoopBody) {
          this.computeCppGroupPorts(groupNode);
        }
        if (groupNode.type === "cpp-group") {
          const validInIds = new Set((groupNode.exposedInputs || []).map(p => p.portId));
          const validOutIds = new Set((groupNode.exposedOutputs || []).map(p => p.portId));
          const gAnchors = this.getCppGroupAnchors(groupNode);
          for (const arr of frame.parentArrows) {
            if (arr.endBind?.nodeId === groupNode.id && !validInIds.has(arr.endBind.portId)) {
              arr.endBind = null;
            } else if (arr.endBind?.nodeId === groupNode.id) {
              const a = gAnchors.find(item => item.portId === arr.endBind.portId);
              if (a) { arr.endBind.rx = a.rx; arr.endBind.ry = a.ry; }
            }
            if (arr.startBind?.nodeId === groupNode.id && !validOutIds.has(arr.startBind.portId)) {
              arr.startBind = null;
            } else if (arr.startBind?.nodeId === groupNode.id) {
              const a = gAnchors.find(item => item.portId === arr.startBind.portId);
              if (a) { arr.startBind.rx = a.rx; arr.startBind.ry = a.ry; }
            }
          }
        }
        lastGroupId = groupNode.id;
      }
      this.board.nodes = frame.parentNodes;
      this.board.arrows = frame.parentArrows;
      this.board.strokes = frame.parentStrokes;
      this.board.cadShapes = frame.parentCadShapes || [];
      this.board.viewport = frame.parentViewport;
    }

    this.history = [];
    if (lastGroupId && this.board.nodes.some(n => n.id === lastGroupId)) {
      this.setSingleSelected("node", lastGroupId);
    } else {
      this.selectedItems = [];
    }
    this.syncBoundArrows();
    this.applyViewportTransform();
    this.renderNodesAndSvg();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
    return true;
  },

  renderCppGroupBreadcrumb() {
    const existing = typeof document !== "undefined" ? document.getElementById("board-cpp-group-breadcrumb") : null;
    if (!this._groupStack?.length) {
      existing?.remove();
      return;
    }
    const host = document.getElementById("board-viewport") || document.body;
    if (!host) return;
    let bar = existing;
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "board-cpp-group-breadcrumb";
      bar.setAttribute("onpointerdown", "event.stopPropagation()");
      bar.setAttribute("onwheel", "event.stopPropagation()");
      bar.style.cssText = "position:absolute; top:12px; left:12px; z-index:40; border:1px solid rgba(99,102,241,0.5);";
      bar.className = "flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-lg text-xs";
      host.appendChild(bar);
    }
    const crumbs = [
      `<button type="button" onclick="BoardEditor.exitCppGroupLevel(0)" class="px-1.5 py-0.5 rounded font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer">Lousa</button>`
    ];
    this._groupStack.forEach((frame, idx) => {
      crumbs.push(`<span class="text-slate-400">/</span>`);
      const isLast = idx === this._groupStack.length - 1;
      const label = escapeHtml(frame.groupName || "Subfluxo");
      if (isLast) {
        crumbs.push(`<span class="px-1.5 py-0.5 rounded font-bold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200">${label}</span>`);
      } else {
        crumbs.push(`<button type="button" onclick="BoardEditor.exitCppGroupLevel(${idx + 1})" class="px-1.5 py-0.5 rounded font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer">${label}</button>`);
      }
    });
    bar.innerHTML = `
      <button type="button" onclick="BoardEditor.exitCppGroupLevel()" title="Voltar um nível (Esc)"
        style="background:#4f46e5; color:#ffffff;"
        class="px-2 py-0.5 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90">
        <span>←</span><span>Voltar</span>
      </button>
      <div class="flex items-center gap-1 pl-1">${crumbs.join("")}</div>
    `;
  },

  SAVED_SUBFLOWS_STORAGE_KEY: "paperdash-lousa-subfluxos",

  getSavedSubflows() {
    try {
      const raw = localStorage.getItem(this.SAVED_SUBFLOWS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  },

  setSavedSubflows(list) {
    try {
      localStorage.setItem(this.SAVED_SUBFLOWS_STORAGE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
      return true;
    } catch (e) {
      console.warn("Erro ao salvar subfluxos:", e);
      return false;
    }
  },

  saveCppGroupToMenu(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-group");
    if (!node) return null;
    const list = this.getSavedSubflows();
    const item = {
      id: `sf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(node.groupName || "Subfluxo").trim() || "Subfluxo",
      w: Math.round(Number(node.w) || 340),
      h: Math.round(Number(node.h) || 220),
      innerNodes: JSON.parse(JSON.stringify(Array.isArray(node.innerNodes) ? node.innerNodes : [])),
      innerArrows: JSON.parse(JSON.stringify(Array.isArray(node.innerArrows) ? node.innerArrows : [])),
      ...(Array.isArray(node._pinnedOutKeys) && node._pinnedOutKeys.length ? { _pinnedOutKeys: [...node._pinnedOutKeys] } : {}),
      savedAt: new Date().toISOString()
    };
    list.push(item);
    this.setSavedSubflows(list);
    if (this.radialOpened && this.contextMenuPage === "code-subflows") {
      this.renderRadialMenu?.();
    }
    if (typeof showToast === "function") showToast(`Subfluxo "${item.name}" salvo no menu!`, "success");
    return item;
  },

  deleteSavedSubflow(subflowId) {
    document.getElementById("board-saved-subflow-ctx-menu")?.remove();
    const prev = this.getSavedSubflows();
    const next = prev.filter(s => s.id !== subflowId);
    if (next.length === prev.length) return false;
    this.setSavedSubflows(next);
    if (this.radialOpened && this.contextMenuPage === "code-subflows") {
      this.contextMenuHoverId = null;
      this.renderRadialMenu?.();
    }
    if (typeof showToast === "function") showToast("Subfluxo removido do menu.", "info");
    return true;
  },

  openSavedSubflowMenuCtx(event, subflowId) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    document.getElementById("board-saved-subflow-ctx-menu")?.remove();
    const menu = document.createElement("div");
    menu.id = "board-saved-subflow-ctx-menu";
    const clientX = event?.clientX ?? 120;
    const clientY = event?.clientY ?? 120;
    const left = Math.max(8, Math.min(window.innerWidth - 180, Math.round(clientX)));
    const top = Math.max(8, Math.min(window.innerHeight - 64, Math.round(clientY)));
    menu.style.cssText = `position:fixed; left:${left}px; top:${top}px; z-index:135; background:#0f172a; border:1px solid #334155; border-radius:12px; padding:4px; box-shadow:0 12px 32px rgba(2,6,23,0.5); min-width:158px;`;
    menu.setAttribute("onpointerdown", "event.stopPropagation()");
    menu.innerHTML = `
      <button type="button" onclick="event.stopPropagation(); BoardEditor.deleteSavedSubflow('${subflowId}')"
        style="width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:8px; background:transparent; color:#fca5a5; font-size:12px; font-weight:600; cursor:pointer; text-align:left;"
        onmouseenter="this.style.background='#1e293b'" onmouseleave="this.style.background='transparent'">
        <span>🗑</span><span>Excluir</span>
      </button>
    `;
    document.body.appendChild(menu);
    const onOutside = (ev) => {
      if (!ev.target.closest("#board-saved-subflow-ctx-menu")) {
        document.getElementById("board-saved-subflow-ctx-menu")?.remove();
        window.removeEventListener("pointerdown", onOutside, true);
      }
    };
    setTimeout(() => window.addEventListener("pointerdown", onOutside, true), 0);
  },

  instantiateSavedSubflow(subflow, worldPos) {
    if (!subflow || !this.board) return null;
    const w = Math.round(Number(subflow.w) || 340);
    const h = Math.round(Number(subflow.h) || 220);
    const innerNodes = JSON.parse(JSON.stringify(Array.isArray(subflow.innerNodes) ? subflow.innerNodes : []));
    const innerArrows = JSON.parse(JSON.stringify(Array.isArray(subflow.innerArrows) ? subflow.innerArrows : []));

    const idMap = new Map();
    const remapInnerRecursive = (nodesList, arrowsList, pinnedKeys) => {
      for (const n of nodesList) {
        const oldId = n.id;
        const newId = this.genId ? this.genId("node") : `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        idMap.set(oldId, newId);
        n.id = newId;
        if (n.type === "cpp-group" && Array.isArray(n.innerNodes)) {
          remapInnerRecursive(n.innerNodes, n.innerArrows || [], n._pinnedOutKeys);
        }
      }
      for (const a of arrowsList) {
        a.id = this.genId ? this.genId("arr") : `arr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (a.startBind?.nodeId && idMap.has(a.startBind.nodeId)) {
          a.startBind.nodeId = idMap.get(a.startBind.nodeId);
        }
        if (a.endBind?.nodeId && idMap.has(a.endBind.nodeId)) {
          a.endBind.nodeId = idMap.get(a.endBind.nodeId);
        }
      }
      if (Array.isArray(pinnedKeys)) {
        for (let i = 0; i < pinnedKeys.length; i++) {
          const [nid, pid] = String(pinnedKeys[i]).split(":");
          if (idMap.has(nid)) pinnedKeys[i] = `${idMap.get(nid)}:${pid}`;
        }
      }
    };
    const pinnedOutKeys = Array.isArray(subflow._pinnedOutKeys) ? [...subflow._pinnedOutKeys] : null;
    remapInnerRecursive(innerNodes, innerArrows, pinnedOutKeys);

    const node = {
      id: this.genId ? this.genId("node") : `node_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "cpp-group",
      x: this.snap ? this.snap(worldPos.x - w / 2) : Math.round(worldPos.x - w / 2),
      y: this.snap ? this.snap(worldPos.y - h / 2) : Math.round(worldPos.y - h / 2),
      w,
      h,
      color: "slate",
      groupName: String(subflow.name || "Subfluxo"),
      innerNodes,
      innerArrows,
      ...(pinnedOutKeys?.length ? { _pinnedOutKeys: pinnedOutKeys } : {})
    };
    this.computeCppGroupPorts(node);
    this.board.nodes.push(node);
    this.setSingleSelected("node", node.id);
    this.editingNodeId = null;
    return node;
  }
});
