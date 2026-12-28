/* O menu e a janela de configuração do bloco de CSV. */
Object.assign(BoardEditor, {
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
  }
});
