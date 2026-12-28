// PaperDash BoardEditor - board-cpp-menus.js
/* Os menus do botão direito e as janelas de configuração dos blocos de C/C++, e o ajuste do tamanho ao texto. Os de saída, CSV, gráfico e grupo estão em arquivos próprios. */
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
  }
});
