/* A barra de opções que acompanha o que está selecionado: só ícones, nos botões afundados do app. O nome fica no title e no aria-label. */
Object.assign(BoardEditor, {
  CONTEXT_ICONS: {
    present: '<path fill="currentColor" stroke="none" d="M8 5.14v14l11-7z"/><path d="M4 5v14"/>',
    run: '<path fill="currentColor" stroke="none" d="M8 5.14v14l11-7z"/>',
    running: '<path d="M12 3a9 9 0 1 1-9 9"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
    subflow: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h4v4H7zM13 13h4v4h-4zM11 10h4v3"/>',
    enter: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.8v5.4M7.8 10.5h5.4"/>',
    rename: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    group: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    ungroup: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/><path d="M15 9l4-4M5 19l4-4"/>',
    png: '<path d="M12 3v11M8 10l4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    aspect: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12V9h3M17 12v3h-3"/>',
    dashed: '<path d="M3 12h4M10 12h4M17 12h4"/>',
    animate: '<path d="M5 12h4l2-5 3 10 2-5h3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 8 0V11"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 7.700-1.500"/>',
    duplicate: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    delete: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
  },

  // active: ligado (roxo). tone: "is-danger" ou "is-go", a cor do ícone
  contextButton(icon, label, call, { active = false, tone = "", disabled = false } = {}) {
    return `<button type="button" class="nav-icon-3d header-action-3d board-ctx-btn ${tone}" onclick="BoardEditor.${call}" title="${label}" aria-label="${label}"${active ? ' data-active="true"' : ""}${disabled ? " disabled" : ""}>
      <svg${icon === "running" ? ' class="is-turning"' : ""} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${this.CONTEXT_ICONS[icon]}</svg>
    </button>`;
  },

  renderContextBar() {
    const bar = document.getElementById("board-context-bar");
    if (!bar) return;
    if (!this.selectedItems.length || this.editingNodeId) {
      bar.classList.add("hidden");
      bar.classList.remove("flex");
      this.renderColorArc();
      this.positionRotateHandle();
      return;
    }

    let html = "";
    const locked = this.selectionLocked(); // travado: só dá para destravar ou copiar
    if (!locked && this.selectedItems.length > 1) {
      const { groupIds, isSingleGroup } = this.getSelectionGroupInfo();
      const selectedCppFlowNodes = this.selectedItems
        .filter(s => s.kind === "node")
        .map(s => this.board.nodes.find(n => n.id === s.id))
        .filter(Boolean);
      const hasCppOut = selectedCppFlowNodes.some(n => n.type === "cpp-output" || n.type === "cpp-plot" || this.isCppCsvSinkNode?.(n));
      const hasCppSrc = selectedCppFlowNodes.some(n => n.type === "cpp-input" || n.type === "cpp-func" || n.type === "cpp-op" || n.type === "cpp-matrix" || n.type === "cpp-if" || n.type === "cpp-switch" || n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while" || n.type === "cpp-random" || n.type === "cpp-cast" || n.type === "cpp-delay" || n.type === "cpp-string" || n.type === "cpp-math" || n.type === "cpp-ternary" || n.type === "cpp-map" || n.type === "cpp-set" || n.type === "cpp-adapter" || n.type === "cpp-vector" || n.type === "cpp-csv" || n.type === "cpp-group" || (n.type === "custom-shape" && Array.isArray(n.innerNodes) && n.innerNodes.length > 0));
      const canRunCppFlow = hasCppOut && hasCppSrc;
      const cppFlowGroupCount = selectedCppFlowNodes.filter(n => this.isCppFlowBlockType?.(n.type)).length;
      const executedFlowOut = selectedCppFlowNodes.find(n => (n.type === "cpp-output" || n.type === "cpp-plot" || n.type === "cpp-csv") && n.cppFlowRun?.code);
      const showFlowCodeTab = canRunCppFlow && !!executedFlowOut;
      const running = !!this._runningCppFlow;
      html = [
        this.presentableFrames().length && this.contextButton("present", "Apresentar em tela cheia (setas do teclado passam)", "startPresentation()"),
        showFlowCodeTab && this.contextButton("code", "Ver código C/C++ completo executado", "openCppFlowCodeModal()"),
        canRunCppFlow && this.contextButton(running ? "running" : "run", running ? "Executando..." : "Executar C/C++ (Ctrl+Enter)", "runSelectedCppFlow()", { tone: "is-go", disabled: running }),
        cppFlowGroupCount >= 1 && this.contextButton("subflow", "Agrupar blocos C/C++ em Subfluxo", "groupSelectionIntoCppGroup()"),
        !isSingleGroup && this.contextButton("group", "Agrupar selecionados (Ctrl+G)", "groupSelected()"),
        groupIds.size > 0 && this.contextButton("ungroup", "Desagrupar (Ctrl+Shift+G)", "ungroupSelected()"),
        groupIds.size > 0 && this.contextButton("png", "Exportar região deste grupo como PNG", "exportSelectionAsPng()")
      ].filter(Boolean).join("");
    } else if (!locked) {
      const single = this.selectedItems[0];
      if (single.kind === "node") {
        const node = this.board.nodes.find(n => n.id === single.id);
        if (!node) { bar.classList.add("hidden"); return; }
        if (node.type === "image") {
          html = this.contextButton("aspect", "Restaurar proporção original", `resetImageAspect('${node.id}')`);
        } else if (node.type === "custom-shape") {
          if (Array.isArray(node.innerNodes) && node.innerNodes.length) html = this.contextButton("enter", "Abrir Subfluxo (Zoom)", `enterCppGroup('${node.id}')`);
        } else if (node.type === "cpp-group") {
          html = this.contextButton("enter", "Abrir Subfluxo (Zoom)", `enterCppGroup('${node.id}')`)
            + this.contextButton("rename", "Renomear Subfluxo", `openCppGroupRenameModal('${node.id}')`)
            + this.contextButton("ungroup", "Desagrupar Subfluxo", `ungroupCppGroupNode('${node.id}')`);
        } else if (this.isCppFlowBlockType?.(node.type)) {
          html = this.contextButton("subflow", "Criar Subfluxo a partir deste bloco", "groupSelectionIntoCppGroup()");
        }
      } else if (single.kind === "cad") {
        const cad = (this.board.cadShapes || []).find(c => c.id === single.id);
        if (!cad) { bar.classList.add("hidden"); return; }
        if (cad.cadKind !== "dimension") html = this.contextButton("dashed", "Tracejado", "toggleSelectedCadDashed()", { active: !!cad.dashed });
      }
    }

    // Estas valem para qualquer seleção
    const animTarget = !locked && this.resolveAnimTarget?.();
    if (animTarget) {
      const animCount = this.countTargetAnimations?.(animTarget.kind, animTarget.id) || 0;
      html += this.contextButton("animate", animCount ? `Animar (${animCount})` : "Animar", "openAnimInspector()", { active: animCount > 0 });
    }
    const many = this.selectedItems.length > 1 ? ` selecionados (${this.selectedItems.length})` : "";
    html += this.contextButton("duplicate", `Duplicar${many}`, "duplicateSelected()");
    html += this.contextButton(locked ? "lock" : "unlock", `${locked ? "Destravar" : "Travar"}${many}`, "toggleLockSelected()", { active: locked });
    if (!locked) html += this.contextButton("delete", `Apagar${many}`, "deleteSelected()", { tone: "is-danger" });

    bar.innerHTML = html;
    bar.classList.remove("hidden");
    bar.classList.add("flex");
    this.renderColorArc();
    this.positionContextBar();
  },

  positionContextBar() {
    this.positionRotateHandle();
    const bar = document.getElementById("board-context-bar");
    const vp = document.getElementById("board-viewport");
    const arc = document.getElementById("board-color-arc");
    if (!bar || !vp || !this.selectedItems.length || this.editingNodeId) return;
    const showBar = !bar.classList.contains("hidden"), showArc = !!arc && !arc.hidden;
    if (!showBar && !showArc) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const sel of this.selectedItems) {
      let item = null;
      if (sel.kind === "node") item = this.board.nodes.find(n => n.id === sel.id);
      else if (sel.kind === "arrow") item = this.board.arrows.find(a => a.id === sel.id);
      else if (sel.kind === "stroke") item = this.board.strokes.find(s => s.id === sel.id);
      else if (sel.kind === "cad") item = (this.board.cadShapes || []).find(c => c.id === sel.id);
      const b = item ? this.getElementBox(sel.kind, item) : null;
      if (!b) continue;
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, item.type === "frame" ? b.minY - 34 * Math.max(1, 1 / this.board.viewport.zoom) : b.minY); // o nome da região fica em cima dela
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    if (!Number.isFinite(minX)) return;

    const pt = this.worldToScreen((minX + maxX) / 2, minY);
    if (this._rotateSpot) pt.y = Math.min(pt.y, this._rotateSpot.y - 14); // o botão de girar pode estar em cima
    const bw = bar.offsetWidth || 200;
    const bh = bar.offsetHeight || 34;
    let stacked = null;
    if (showArc) {
      const bottom = Math.max(this.worldToScreen(0, maxY).y, this._rotateSpot ? this._rotateSpot.y + 15 : -Infinity);
      stacked = this.placeColorArc(arc, { x: pt.x, top: pt.y, bottom, barHeight: showBar ? bh : 0, width: vp.clientWidth, height: vp.clientHeight });
    }
    if (!showBar) return;
    const left = Math.max(8, Math.min(vp.clientWidth - bw - 8, pt.x - bw / 2));
    const top = stacked ? stacked.barTop : pt.y - bh - 12 < 8 ? Math.min(vp.clientHeight - bh - 8, pt.y + 18) : pt.y - bh - 12;
    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
  }
});
