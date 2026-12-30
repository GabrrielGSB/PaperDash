/* Agrupar blocos num subfluxo: criar, desfazer, entrar, sair, renomear e guardar no menu. */
Object.assign(BoardEditor, {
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
            style="width:100%; background:#020617; color:#f8fafc; border:1px solid #334155; border-radius:8px; padding:8px 10px; font-size:13px; font-weight:600;" />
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
      .map(s => this.nodeById(s.id))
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
    for (const item of [...restoredNodes, ...restoredArrows]) { delete item.z; delete item.layer; } // voltam por cima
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

    this.leaveLevel();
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
    this.resetHistory();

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
    this.leaveLevel();
    while (this._groupStack.length > targetLen) {
      const frame = this._groupStack.pop();
      // O bloco do grupo e as setas dele podem mudar abaixo, fora do diário
      this.noteUnsaved(`node:${frame.groupNodeId}`);
      for (const arr of frame.parentArrows) if (arr.startBind?.nodeId === frame.groupNodeId || arr.endBind?.nodeId === frame.groupNodeId) this.noteUnsaved(`arrow:${arr.id}`);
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

    this.resetHistory();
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
      crumbs.push(`<span class="text-slate-500 dark:text-slate-400">/</span>`);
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
