/* Os menus e as janelas de configuração dos blocos de saída e de código. */
Object.assign(BoardEditor, {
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
  }
});
