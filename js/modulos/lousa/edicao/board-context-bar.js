/* A barra de opções que acompanha o que está selecionado. */
Object.assign(BoardEditor, {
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
    if (this.selectedItems.length > 1) {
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
      html = `
        ${this.presentableFrames().length ? `
          <button type="button" onclick="BoardEditor.startPresentation()" title="Apresentar em tela cheia (setas do teclado passam)"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-600 hover:bg-brand-700 text-white inline-flex items-center gap-1 shrink-0">
            <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.140v14l11-7-11-7z"/></svg>Apresentar
          </button>
        ` : ""}
        ${showFlowCodeTab ? `
          <button type="button" onclick="BoardEditor.openCppFlowCodeModal()" title="Ver código C/C++ completo executado"
            style="background:#4f46e5; color:#ffffff;"
            class="cpp-flow-code-tab px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
            <span class="shrink-0">&lt;</span><span class="cpp-flow-code-label">Código</span>
          </button>
        ` : ""}
        ${canRunCppFlow ? `
          <button type="button" onclick="BoardEditor.runSelectedCppFlow()" ${this._runningCppFlow ? "disabled" : ""}
            title="${this._runningCppFlow ? "Executando..." : "Executar C/C++ (Ctrl+Enter)"}" aria-label="Executar C/C++"
            class="px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-75 inline-flex items-center justify-center">
            ${this._runningCppFlow
            ? `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle><path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>`
            : `<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5.14v14l11-7-11-7z"/></svg>`}
          </button>
        ` : ""}
        ${cppFlowGroupCount >= 1 ? `
          <button type="button" onclick="BoardEditor.groupSelectionIntoCppGroup()" title="Agrupar blocos C/C++ em Subfluxo"
            style="background:#4f46e5; color:#ffffff;"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:opacity-90">
            Subfluxo
          </button>
        ` : ""}
        ${!isSingleGroup ? `
          <button type="button" onclick="BoardEditor.groupSelected()" title="Agrupar selecionados (Ctrl+G)"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60">
            Agrupar
          </button>
        ` : ""}
        ${groupIds.size > 0 ? `
          <button type="button" onclick="BoardEditor.ungroupSelected()" title="Desagrupar (Ctrl+Shift+G)"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">
            Desagrupar
          </button>
          <button type="button" onclick="BoardEditor.exportSelectionAsPng()" title="Exportar região deste grupo como PNG"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60">
            Exportar PNG
          </button>
        ` : ""}
        <button type="button" onclick="BoardEditor.deleteSelected()" title="Apagar todos os selecionados"
          class="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50">
          Apagar selecionados (${this.selectedItems.length})
        </button>
      `;
    } else {
      const single = this.selectedItems[0];
      if (single.kind === "node") {
        const node = this.board.nodes.find(n => n.id === single.id);
        if (!node) { bar.classList.add("hidden"); return; }
        if (node.type === "image") {
          html = `
            <button type="button" onclick="BoardEditor.resetImageAspect('${node.id}')" title="Restaurar proporção original"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Proporção</button>
          `;
        } else if (node.type === "custom-shape") {
          const hasSub = Array.isArray(node.innerNodes) && node.innerNodes.length > 0;
          html = `
            ${hasSub ? `
              <button type="button" onclick="BoardEditor.enterCppGroup('${node.id}')" title="Abrir Subfluxo (Zoom)"
                style="background:#4f46e5; color:#ffffff;"
                class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Zoom</button>
            ` : ""}
          `;
        } else if (node.type === "cpp-group") {
          html = `
            <button type="button" onclick="BoardEditor.enterCppGroup('${node.id}')" title="Abrir Subfluxo (Zoom)"
              style="background:#4f46e5; color:#ffffff;"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Zoom</button>
            <button type="button" onclick="BoardEditor.openCppGroupRenameModal('${node.id}')" title="Renomear Subfluxo"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Renomear</button>
            <button type="button" onclick="BoardEditor.ungroupCppGroupNode('${node.id}')" title="Desagrupar Subfluxo"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700">Desagrupar</button>
          `;
        } else {
          const canSingleSubflow = this.isCppFlowBlockType?.(node.type) && node.type !== "cpp-group";
          html = `
            ${canSingleSubflow ? `
              <button type="button" onclick="BoardEditor.groupSelectionIntoCppGroup()" title="Criar Subfluxo a partir deste bloco"
                style="background:#4f46e5; color:#ffffff;"
                class="px-2 py-0.5 rounded-lg text-[11px] font-semibold hover:opacity-90">Subfluxo</button>
            ` : ""}
          `;
        }
      } else if (single.kind === "cad") {
        const cad = (this.board.cadShapes || []).find(c => c.id === single.id);
        if (!cad) { bar.classList.add("hidden"); return; }
        html = `
          ${cad.cadKind !== "dimension" ? `
            <button type="button" onclick="BoardEditor.toggleSelectedCadDashed()"
              class="px-2 py-0.5 rounded-lg text-[11px] font-semibold ${cad.dashed ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'} hover:opacity-90">Tracejado</button>
          ` : ""}
        `;
      }
    }

    const animTarget = this.resolveAnimTarget?.();
    if (animTarget) {
      const animCount = this.countTargetAnimations?.(animTarget.kind, animTarget.id) || 0;
      html += `
        <button type="button" onclick="BoardEditor.openAnimInspector()" title="Animar elemento selecionado"
          class="px-2 py-0.5 rounded-lg text-[11px] font-semibold ${animCount ? "bg-indigo-600 text-white" : "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"} hover:opacity-90 inline-flex items-center gap-1 shrink-0">
          <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h4l2-5 3 10 2-5h3"/></svg>
          <span>Animar${animCount ? ` (${animCount})` : ""}</span>
        </button>
      `;
    }

    bar.innerHTML = html;
    bar.classList.toggle("hidden", !html.trim());
    bar.classList.toggle("flex", !!html.trim());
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
