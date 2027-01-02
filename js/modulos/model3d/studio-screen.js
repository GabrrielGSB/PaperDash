// A tela do estúdio: monta a cena, os botões e a faixa de ferramentas, e avisa quando a cena não abre.
// Completa o window.Model3DStudio.
Object.assign(window.Model3DStudio, {
  /* ---------------- tela ---------------- */
  async renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    // O motor compila o OpenCascade em segundo plano enquanto a tela monta: a primeira peça não espera
    (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => { this.worker ||= this.startWorker(); });
    main.innerHTML = `
      <div class="m3d">
        <div class="m3d-bar">
          <button type="button" class="m3d-btn m3d-files-btn" data-act="files" title="Modelos" aria-label="Modelos">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          </button>
          <span class="m3d-sep"></span>
          <div class="m3d-export">
            <button type="button" class="m3d-btn" data-act="export" aria-haspopup="menu" aria-expanded="false">Exportar ▾</button>
            <div class="m3d-menu" role="menu" hidden>
              <button type="button" role="menuitem" data-export="json"><b>JSON</b><span>Modelo completo, com histórico, para importar de volta</span></button>
              <button type="button" role="menuitem" data-export="stl"><b>STL</b><span>Para impressão 3D</span></button>
              <button type="button" role="menuitem" data-export="3mf"><b>3MF</b><span>Impressão 3D, com as peças separadas</span></button>
              <button type="button" role="menuitem" data-export="obj"><b>OBJ</b><span>Para programas de desenho 3D</span></button>
              <button type="button" role="menuitem" data-export="step"><b>STEP</b><span>Para outros programas CAD</span></button>
              <button type="button" role="menuitem" data-export="glb"><b>GLB</b><span>Com cores e animações, para Blender e páginas da web</span></button>
              <button type="button" role="menuitem" data-act="to-board" title="Enviar este modelo para a Lousa"><b>Lousa</b><span>Visualizador 3D, sem edição</span></button>
            </div>
          </div>
          <button type="button" class="m3d-btn" data-act="collab" title="Colaborar: editar este modelo junto com outro aparelho da rede" aria-label="Colaborar"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.3A6.5 6.5 0 0 1 21.5 20"/></svg></button>
          <input class="m3d-field m3d-name" type="text" aria-label="Nome do modelo">
          <span class="m3d-docks">
            <div class="m3d-help">
              <button type="button" class="m3d-btn" data-act="help" title="Atalhos da Modelagem 3D" aria-label="Atalhos da Modelagem 3D" aria-haspopup="dialog" aria-expanded="false"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9a3.5 3.5 0 1 1 5.2 3.1c-1.1.6-1.7 1.3-1.7 2.4v.5M12 19h.01"/></svg></button>
              <div class="m3d-menu m3d-help-menu" role="dialog" aria-label="Atalhos da Modelagem 3D" hidden></div>
            </div>
            <button type="button" class="m3d-btn" data-act="ribbon" title="Ferramentas" aria-label="Ferramentas" aria-expanded="${!!this.ribbonOpen}"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3M3 13h18M10 13v2h4v-2"/></svg></button>
            <button type="button" class="m3d-btn m3d-dock m3d-versions-btn" data-dock="history" title="Versões e histórico do arquivo (clique ou arraste para a cena; Ctrl+S salva uma versão)" aria-label="Versões e histórico do arquivo"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5M12 7v5l3 2"/></svg><span class="m3d-version-n" hidden></span></button>
            <button type="button" class="m3d-btn m3d-dock" data-dock="tree" title="Peças (clique ou arraste para a cena)" aria-label="Peças">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/></svg>
            </button>
            <button type="button" class="m3d-btn m3d-dock" data-dock="props" title="Propriedades (clique ou arraste para a cena)" aria-label="Propriedades">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5"/></svg>
            </button>
            <div class="m3d-settings">
              <button type="button" class="m3d-btn" data-act="settings" title="Configurações" aria-label="Configurações" aria-haspopup="menu" aria-expanded="false"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button>
              <div class="m3d-menu" role="menu" hidden>
                <button type="button" role="menuitem" data-act="radial-editor"><b>Editar o menu circular</b><span>Escolher e ordenar os ícones</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="true" data-act="branching" class="opt-toggle"><b>Ramificação do histórico</b><span>Mudar um passo antigo abre outro ramo</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="${this.cotasOn()}" data-act="showcotas" class="opt-toggle"><b>Mostrar cotas ao selecionar</b><span>Comprimento das linhas selecionadas no esboço</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="${this.assemblyNoticeOn()}" data-act="assembly-notice" class="opt-toggle"><b>Avisar subpeças atualizadas</b><span>Mostra um aviso quando a montagem atualiza uma subpeça sozinha</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="${this.parallelOn()}" data-act="parallel" class="opt-toggle"><b>Processamento paralelo</b><span>Calcula as peças ao mesmo tempo, usando mais núcleos e memória</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="${this.simplifiedOn()}" data-act="simplified" class="opt-toggle"><b>Modo simplificado</b><span>Rosca vira furo liso e a malha sai grossa, para montagem pesada</span></button>
                <button type="button" role="menuitem" data-act="times"><b>Tempo por passo</b><span>Quanto cada passo demora para regenerar</span></button>
                <h5>Seleção de peça (picking)</h5>
                <div class="m3d-pick-seg" role="radiogroup" aria-label="Seleção de peça (picking)">
                  ${[["cpu", "CPU", "Raio com índice espacial; é o padrão"], ["gpu", "GPU", "Quadro de IDs e leitura de pixel"], ["auto", "Automático", "Mede os dois numa montagem grande e usa o que ganhar neste aparelho"]].map(([mode, label, hint]) => `<button type="button" role="radio" aria-checked="${(localStorage.getItem("paperdash-model3d-picking") || "cpu") === mode}" data-act="picking" data-mode="${mode}" title="${hint}">${label}</button>`).join("")}
                </div>
                <h5>Botões da mesa</h5>
                ${this.TABLE_BUTTONS.map(([id, label, text, icon]) => `<button type="button" role="menuitemcheckbox" aria-checked="${this.tableButtonOn(id)}" data-act="table-button" data-button="${id}" class="opt-toggle m3d-table-opt"><b>${label}</b><span>${text}</span>${icon}</button>`).join("")}
                <div class="m3d-font"></div>
              </div>
            </div>
          </span>
        </div>
        <div class="m3d-ribbon" role="toolbar" aria-label="Ferramentas"${this.ribbonOpen ? "" : " hidden"}>
          <div class="m3d-ribbon-group">
            <button type="button" class="m3d-btn m3d-tool" data-act="drawing" title="Desenho 2D: vistas cotadas deste modelo" aria-label="Desenho 2D"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM15 3v4h4M8.5 11h7v5h-7zM8.5 18.5h7M8.5 17.5v2M15.5 17.5v2"/></svg></button>
            <span>Desenho</span>
          </div>
          <div class="m3d-ribbon-group">
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-center" title="Centralizar peças no meio da mesa (Shift: só as selecionadas)" aria-label="Centralizar"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v5M9.500 5.500L12 8l2.500-2.500M12 21v-5M9.500 18.500L12 16l2.500 2.500M3 12h5M5.500 9.500L8 12l-2.500 2.500M21 12h-5M18.500 9.500L16 12l2.500 2.500M12 11.500v1"/></svg></button>
            <span>Centralizar</span>
          </div>
          <div class="m3d-ribbon-group">
            <div class="m3d-ribbon-row">
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-params" title="Parâmetros: medidas com nome, usadas nas cotas" aria-label="Parâmetros"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M11.500 5c-3-1-4 1-4.400 3.400l-1.300 9c-.400 2-1.400 2.600-2.800 2.100M5.500 10.500h6M13 12l7 8M20 12l-7 8"/></svg></button>
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-configs" title="Configurações: variações da mesma peça" aria-label="Configurações da peça"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 10h18M3 15h18M10 5v14"/></svg></button>
            </div>
            <span>Parâmetros</span>
          </div>
          ${this.ribbonTools()}
        </div>
        <div class="m3d-body">
          <aside class="m3d-side m3d-tree" aria-label="Peças"></aside>
          <div class="m3d-stage">
            <div class="m3d-hint" hidden></div>
            <div class="m3d-tools">
              <label title="Encaixe na grade ao mover">Grade
                <select class="m3d-field m3d-snap">
                  ${[0, 0.5, 1, 5, 10].map((v) => `<option value="${v}">${v ? `${String(v).replace(".", ",")} mm` : "livre"}</option>`).join("")}
                </select>
              </label>
              <button type="button" class="m3d-btn m3d-ruler-btn" data-act="ruler" title="Régua: segure e arraste até a grade" aria-label="Régua"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l3 3M13 7l2 2"/></svg></button>
              <button type="button" class="m3d-btn m3d-animate-btn" data-act="animate" title="Animação: linha do tempo e quadros-chave" aria-label="Animação"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M9 4l7 4-7 4zM7 18v-2M12 18v-2M17 18v-2"/></svg></button>
            </div>
            <div class="m3d-busy">Calculando…</div>
            <div class="m3d-timeline" role="toolbar" aria-label="Linha do tempo"></div>
          </div>
          <aside class="m3d-side m3d-props" aria-label="Propriedades"></aside>
          <aside class="m3d-side m3d-history docked" aria-label="Versões e histórico do arquivo"></aside>
          <aside class="m3d-side m3d-branches docked" aria-label="Ramos de edição"></aside>
        </div>
      </div>`;
    const root = main.firstElementChild;
    this.root = root;

    this.bindHistory(root);
    try {
      if (!this.solveJoints) await import("./montagem/joints.js");
      if (!this.playTimeline) await import("./animacao/animation.js");
      if (!this.makeShapes) await import("./animacao/animation-shapes.js");
      if (!this.drawTraces) await import("./animacao/animation-extras.js");
      if (!this.curvesHTML) await import("./animacao/animation-curves.js");
      if (!this.drawAnimation) await import("./animacao/animation-timeline.js");
      await import("./clipboard.js");
      if (!this.massOf) await import("./cena/materials.js");
      if (!this.openElectronicsMenu) await import("./pecas/electronics.js");
    } catch (e) {
      console.error(e);
      if (this.root === root && root.isConnected) this.showSceneError("files");
      return;
    }
    this.bindMaterials(root);
    window.Collab3D?.render();
    this.bindJoints(root);
    this.closeSketch();
    if (!this.model) await this.load();
    if (!this.view) {
      this._viewPromise ||= import("./cena/viewport.js").then((m) =>
        m.createViewport({
        onPick: (id, additive, hit) => (this.anim?.aiming ? this.aimNote(id, hit) : this.toolPanel?.def.pick ? this.toolPanel.def.pick.call(this, id, additive, hit) : this.pick(id, additive, hit)), onTransform: (id, t) => this.applyTransform(id, t),
        // Sobre uma peça: o que fazer com ela. No vazio, sem seleção: criar uma forma
        onRuler: (origin) => this.placeRuler(origin),
        onRulerMenu: (x, y) => this.openRulerMenu(x, y),
        canBox: () => !this.tool && !this.sketch && !this.operating,
        onTableButton: (name, shift) => { if (name === "assembly") this.openAssemblies(); else if (name === "center") this.centerParts(shift); else if (name === "params") { this.paramsFrom = null; this.toggleParameters(); } else if (name === "time") this.toggleAnimation(); },
        onImage: (event) => this.onImageEvent(event), onCamera: () => this.refineDetail?.(),
        onBox: (ids, additive, drag) => this.boxSelect(ids, additive, drag),
        onDimension: (...args) => this.editDimension(...args),
        onContext: (id, x, y) => {
          if (this.finishMarks?.() || this.operating || this.tool?.type === "form") return;
          const sketched = id && this.isFlat(this.model.features.find((f) => f.id === id));
          if (!this.tool && !sketched && !this.selection.includes(id) && this.openElementMenu?.(x, y)) return;
          if (id) { if (!this.selection.includes(id)) this.select(id); this.openPartMenu(x, y); }
          else if (!this.selectedId) this.openShapeMenu(x, y);
        },
      }));
      try {
        this.view = await this._viewPromise;
      } catch (e) {
        this._viewPromise = null;
        console.error(e);
        if (this.root === root && root.isConnected) this.showSceneError(/module|fetch/i.test(e.message) ? "files" : "blocked");
        return;
      }
    }
    if (this.root !== root || !root.isConnected) return;
    root.querySelector(".m3d-stage").prepend(this.view.el);
    if (this.mode) this.view.setGizmoMode(this.mode);
    this.view.setSnap(this.snap);
    this.clearRefine?.();
    this.clearForm?.();
    this.tool = null;
    root.querySelector(".m3d-snap").value = String(this.snap);
    this.bind(root);
    this.bindTree(root);
    window.Model3DFiles.mount(root);
    this.mountParameters(root);
    this.bindImageDrop(root);
    this.refresh();
    // Carregar o motor leva alguns segundos: começa já, e não na primeira operação
    setTimeout(() => { if (this.root === root && root.isConnected) this.worker ||= this.startWorker(); }, 300);
    if (this.view.lost?.()) this.showSceneError("lost");
  },

  // Sem a cena 3D os botões não têm o que fazer: um aviso diz o que houve e como voltar
  showSceneError(kind) {
    const root = this.root;
    if (!root?.isConnected) return;
    this.clearSceneError();
    const box = document.createElement("div");
    box.className = "m3d-scene-error";
    box.setAttribute("role", "alert");
    const [title, text, action] = kind === "files"
      ? ["Faltam arquivos da cena 3D", "O navegador não conseguiu carregá-los. Verifique a internet (ou se o servidor local do PaperDash está ligado) e recarregue. Seu modelo está salvo.", "Recarregar a página"]
      : kind === "lost"
      ? ["A cena 3D parou", "A placa de vídeo foi reiniciada (é comum depois de suspender o computador). Seu modelo está salvo.", "Recarregar a página"]
      : ["O navegador não liberou o 3D", "Depois de a placa de vídeo reiniciar, o navegador pode bloquear o 3D deste site até ser fechado. Seu modelo está salvo: tente de novo e, se não der, feche o navegador por completo e abra outra vez (no Chrome e no Edge, o endereço chrome://restart faz isso).", "Tentar de novo"];
    box.innerHTML = `<b>${title}</b><p>${text}</p><button type="button" class="m3d-btn on">${action}</button>`;
    box.querySelector("button").addEventListener("click", () => (kind === "blocked" ? this.renderWorkspace() : location.reload()));
    root.appendChild(box);
  },

  clearSceneError() {
    this.root?.querySelector(".m3d-scene-error")?.remove();
  },

  bind(root) {
    root.addEventListener("pointerdown", (e) => { this.startWindowDrag(e); this.startRulerDrag(e); });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const d = b.dataset;
      if (d.export) { this.toggleExportMenu(false); this.exportModel(d.export); }
      else if (d.act === "export") this.toggleExportMenu();
      else if (d.act === "ribbon") {
        this.ribbonOpen = !this.ribbonOpen;
        b.setAttribute("aria-expanded", String(this.ribbonOpen));
        this.animateRibbon(root.querySelector(".m3d-ribbon"), this.ribbonOpen);
      }
      else if (d.act === "to-board") {
        if (isNavTabHidden("lousa")) return showToast("A Lousa está oculta. Ative-a em Configurações para enviar.", "info");
        this.toggleExportMenu(false);
        this.sendToBoard();
      }
      else if (d.act === "radial-editor") this.openRadialEditorFromSettings(e.target.closest("button"));
      else if (d.act === "settings") this.toggleSettingsMenu();
      else if (d.act === "help") this.toggleHelpMenu();
      else if (d.act === "branching") this.toggleBranching();
      else if (d.act === "showcotas") this.toggleShowCotas();
      else if (d.act === "assembly-notice") this.toggleAssemblyNotice();
      else if (d.act === "parallel") this.toggleParallel();
      else if (d.act === "simplified") this.toggleSimplified();
      else if (d.act === "times") this.openTimes();
      else if (d.act === "picking") { localStorage.setItem("paperdash-model3d-picking", d.mode); localStorage.removeItem("paperdash-model3d-picking-auto"); this.root.querySelectorAll('[data-act="picking"]').forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === d.mode))); }
      else if (d.act === "table-button") this.toggleTableButton(e.target.closest("[data-button]"));
      else if (d.act === "drawing") this.openDrawing();
      else if (d.act === "ribbon-center") { if (!this.sketch && !this.tool) this.centerParts(e.shiftKey); else showToast("Termine o que está fazendo para centralizar as peças.", "info"); }
      else if (d.act === "ribbon-params") { this.paramsFrom = b; this.toggleParameters(); }
      else if (d.act === "ribbon-configs") this.openConfigs();
      else if (d.act === "animate") this.toggleAnimation();
      else if (d.tool) this.runRibbonTool(d.tool);
      else if (d.act === "collab") window.Collab3D.toggle();
      else if (d.act === "files") window.Model3DFiles.toggle();
      else if (d.act === "duplicate") this.duplicateSelected();
      else if (d.act === "delete") this.removeSelected();
      else if (d.op) this.combine(d.op);
      else if (d.act === "hole") this.toggleHole();
      else if (d.act === "toggle-envelope") this.toggleElectronicEnvelope();
      else if (d.act === "ungroup") this.ungroup();
      else if (d.act === "editsketch") this.editSketch();
      else if (d.act === "editform") this.editForm(this.selectedId);
      else if (d.act === "convertform") this.convertForm(this.selectedId);
      else if (d.act === "freeform") this.unconvertForm(this.selectedId);
      else if (d.coil) this.setCoil(d.coil);
      else if (d.act === "removechild") this.removeChild();
      else if (d.child) this.selectChild(d.child.split("/"));
      else if (d.mirror) this.mirror(Number(d.mirror));
      else if (d.repeat === "path") this.startOperation("patternpath", { ids: this.selectedList().filter((f) => f.type !== "sketch").map((f) => f.id) });
      else if (d.repeat === "feature") this.startOperation("patternfeature", { id: this.selectedId });
      else if (d.repeat) this.repeatSelected(d.repeat === "circle");
      else if (d.eye) this.toggleShown(d.eye);
      else if (d.cotas) this.toggleCotas(d.cotas);
      else if (d.pick && e.detail !== 2) this.select(d.pick, e.shiftKey || e.ctrlKey || e.metaKey);
      else if (d.dock) { if (Date.now() > this.dockClickUntil) this.togglePanel(d.dock); }
      else if (d.close) this.togglePanel(d.close);
    });
    root.addEventListener("input", (e) => {
      if ("electronicControl" in e.target.dataset) this.setElectronicControl(e.target.value);
    });
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.classList.contains("m3d-name")) {
        this.model.name = t.value.trim() || this.model.name;
        this.save();
        this.refresh();
      } else if (t.classList.contains("m3d-snap")) {
        this.setSnap(Number(t.value));
      } else if (t.dataset.rep) {
        const v = parseFloat(String(t.value).replace(",", "."));
        if (Number.isFinite(v)) this.repeat[t.dataset.rep] = v;
      } else if (t.dataset.field) {
        this.setField(t.dataset.field, t.dataset.key, t.value);
      }
    });
  },

  // Abre e recolhe a faixa de ferramentas: a altura cresce ou encolhe e a cena acompanha
  animateRibbon(bar, open) {
    bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    bar.hidden = false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { bar.hidden = !open; return; }
    const full = { height: `${bar.offsetHeight}px`, opacity: 1 };
    // A margem negativa anula o espaço entre a faixa e os vizinhos enquanto ela está recolhida
    const closed = { height: "0px", opacity: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0, borderBottomWidth: 0, marginTop: "-8px" };
    const slide = bar.animate(open ? [closed, full] : [full, closed], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: open ? "none" : "forwards" });
    bar.querySelectorAll(".m3d-ribbon-group").forEach((group, i) => {
      const away = { opacity: 0, transform: "translateY(-10px) scale(0.85)" }, here = { opacity: 1, transform: "none" };
      group.animate(open ? [away, here] : [here, away], { duration: 200, delay: open ? 60 + i * 40 : 0, easing: "ease-out", fill: open ? "backwards" : "forwards" });
    });
    if (!open) slide.onfinish = () => {
      bar.hidden = true;
      bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    };
  },

  // Botões da faixa Ferramentas que abrem janelas: [nome do grupo, [[id, título, ícone, função], …]]
  RIBBON_TOOLS: [
    ["Montagem", [
      ["relations", "Relações: grupos rígidos, vínculos entre movimentos e contato", "M7 7m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0M17 17m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0M9.500 9.500l5 5", "openRelations"],
      ["interference", "Interferência: peças que ocupam o mesmo lugar", "M9 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0", "openInterference"],
      ["bom", "Lista de materiais", "M4 5h16v14H4zM4 10h16M4 14.500h16M9 5v14", "openBOM"],
      ["explode", "Vista explodida", "M9 9h6v6H9zM12 6V2M12 22v-4M6 12H2M22 12h-4M10.500 3.500L12 2l1.500 1.500M10.500 20.500L12 22l1.500-1.500", "openExplode"],
      ["standard", "Peças padrão: parafusos, porcas, arruelas, pinos e rolamentos", "M8 3h8v5H8zM10 8v13h4V8M10 11.500l4-1.500M10 15l4-1.500M10 18.500l4-1.500", "openStandard"],
    ]],
    ["Inspecionar", [
      ["distance", "Distância entre duas peças", "M3 4v16M21 4v16M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3", "openDistance"],
      ["section", "Corte na visualização: ver as peças por dentro", "M4 7l8-4 8 4v10l-8 4-8-4zM12 3v18M12 8l8-1M12 13l8-1M12 18l8-1", "openSection"],
      ["inertia", "Massa e momentos de inércia", "M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 3v5M12 16v5M3 12h5M16 12h5M18.500 5.500a9 9 0 0 1 2 3M20.500 5v3.500H17", "openInertia"],
      ["check", "Análise de superfície: inclinação, zebra e curvatura", "M3 17C7 5 17 5 21 17M7 10.500l2 9M12 8v12M17 10.500l-2 9", "openSurfaceCheck"],
      ["walls", "Espessura das paredes e alcance da ferramenta", "M4 4h5v16H4zM15 4h5v16h-5zM9 12h6M11 10l-2 2 2 2M13 10l2 2-2 2", "openWalls"],
    ]],
    ["Animação", [
      ["animate", "Animação: linha do tempo e quadros-chave", "M3 17h18M7 17v.01M12 17v.01M17 17v.01M9 4l7 4-7 4z", "toggleAnimation"],
    ]],
    ["Aparência", [
      ["looks", "Aparências: biblioteca de materiais e texturas", "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 3a14 14 0 0 1 0 18M4 8.500c5 2.500 11 2.500 16 0M4 15.500c5-2.500 11-2.500 16 0", "openLooks"],
      ["decals", "Decalques: imagem ou texto colado na peça", "M4 4h16v10l-6 6H4zM20 14h-6v6M8 9h8M8 13h4", "openDecals"],
      ["views", "Vistas salvas, lente e estilo visual", "M3 7h4l2-3h6l2 3h4v12H3zM12 13m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0", "openViews"],
      ["render", "Render: imagem realista com luzes e ambiente", "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400", "openRender"],
      ["record", "Gravar animação em vídeo ou GIF", "M3 6h12v12H3zM15 10l6-3v10l-6-3M9 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0", "openRecord"],
    ]],
    ["Simulação", [
      ["static", "Tensão estática: forças, apoios e fator de segurança", "M3 20h18M5 20V9M5 9c5 0 9 1 14 5M19 4v7M16.500 8.500L19 11l2.500-2.500", "openStatic"],
      ["modal", "Frequências naturais (vibração)", "M2 12c2-8 4-8 6 0s4 8 6 0 4-8 6 0M22 5v14", "openModal"],
      ["thermal", "Calor e tensão térmica", "M10 4a2 2 0 1 1 4 0v9.500a4.500 4.500 0 1 1-4 0zM12 9v8M18 5h3M18 9h3", "openThermal"],
      ["buckling", "Flambagem: a carga que entorta uma peça esbelta", "M12 1.500v3M10 3l2 2 2-2M12 5.500c6 5 6 8 0 13M6 21h12M12 5.500v13", "openBuckling"],
      ["impact", "Impacto: queda ou carga rápida", "M4 21h16M8 3h8v8H8zM5 17l3-2M19 17l-3-2M12 13v5", "openImpact"],
      ["shape", "Otimização de forma: tirar material sem perder rigidez", "M3 6h18v12H3zM8 12a2 2 0 1 0 .01 0M14 9.500l4 0-2 5zM12 6v12", "openShape"],
      ["motion", "Movimento com forças: gravidade, motores e molas", "M12 3v3M12 6L6 17M6 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M12 6l5 9M14.500 19a8 8 0 0 0 5-5M20 17.500V14h-3.500", "openMotionForces"],
    ]],
  ],
  ribbonTools() {
    return this.RIBBON_TOOLS.map(([name, tools]) => `<div class="m3d-ribbon-group"><div class="m3d-ribbon-row">${tools.map(([id, title, icon]) => `<button type="button" class="m3d-btn m3d-tool" data-tool="${id}" title="${title}" aria-label="${title.split(":")[0]}"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg></button>`).join("")}</div><span>${name}</span></div>`).join("");
  },
  runRibbonTool(id) {
    if (this.sketch || this.tool || this.operating) return showToast("Termine o que está fazendo antes de abrir essa janela.", "info");
    this[this.RIBBON_TOOLS.flatMap(([, tools]) => tools).find((t) => t[0] === id)[3]]();
  },
});
