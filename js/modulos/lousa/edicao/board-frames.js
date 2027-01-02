/* Regiões da Lousa e modo de apresentação. Uma região é um bloco { type: "frame", preset, w, h, text (o nome), sizeLocked }:
   por dentro ela é vazada, então o que está dentro continua ao alcance do mouse; pega-se pela borda ou pelo nome. */
(() => {
  // [id, nome, largura, altura, etiqueta]: as folhas em 96 px por polegada, as telas no tamanho próprio
  const PRESETS = [
    ["slide", "Slide 16:9", 1280, 720, "16:9"],
    ["slide43", "Slide 4:3", 960, 720, "4:3"],
    ["a4", "Folha A4 em pé", 794, 1123, "A4"],
    ["a4h", "Folha A4 deitada", 1123, 794, "A4"],
    ["insta", "Post do Instagram (4:5)", 1080, 1350, "4:5"],
    ["instasq", "Post do Instagram quadrado", 1080, 1080, "1:1"],
    ["story", "Story do Instagram", 1080, 1920, "9:16"],
    ["fullhd", "Tela Full HD", 1920, 1080, "HD"],
  ].map(([id, label, w, h, tag]) => ({ id, label, w, h, tag }));
  const presetOf = (node) => PRESETS.find((p) => p.id === node?.preset);
  const cleanFrameName = (text) => String(text || "").replace(/\bSlide\s+PowerPoint\b/gi, "Slide");
  const LOCK = `<rect x="5" y="11" width="14" height="9" rx="2"/><path stroke-linecap="round" d="M8 11V8a4 4 0 0 1 8 0v3"/>`;
  const UNLOCK = `<rect x="5" y="11" width="14" height="9" rx="2"/><path stroke-linecap="round" d="M8 11V8a4 4 0 0 1 7.500-2"/>`;

  Object.assign(BoardEditor, {
    FRAME_PRESETS: PRESETS,

    /* ---------- no menu circular ---------- */
    framePresetItems() {
      return PRESETS.map((p) => {
        const k = 18 / Math.max(p.w, p.h), w = p.w * k, h = p.h * k;
        return { id: `frame:${p.id}`, dragShape: `frame:${p.id}`, label: `${p.label} • ${p.w} × ${p.h}`, sizeBadge: p.tag,
          icon: `<rect x="${(12 - w / 2).toFixed(1)}" y="${(12 - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.200" stroke-dasharray="3 2"/>` };
      });
    },

    frameEditItems() {
      const node = this.findItem("node", this.contextNodeId), preset = presetOf(node), locked = node?.sizeLocked !== false;
      const changed = preset && (node.w !== preset.w || node.h !== preset.h);
      return [
        { id: "frame-lock", label: locked ? "Liberar o redimensionamento" : "Bloquear o redimensionamento", active: !locked, icon: locked ? LOCK : UNLOCK },
        { id: "frame-rename", label: "Mudar o nome", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>` },
        { id: "frame-reset", label: preset ? `Voltar ao tamanho original • ${preset.w} × ${preset.h}` : "Voltar ao tamanho original", disabled: !changed, icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h5M5.500 15a7.500 7.500 0 1 0 1-8.500L4 9"/>` },
        { id: "frame-present", label: "Apresentar a partir desta", icon: `<rect x="3" y="4" width="18" height="12" rx="1.500"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 16v3M8 20l4-1 4 1M10.500 7.500v5l4-2.500z"/>` },
      ];
    },

    onFrameItem(id) {
      const node = this.findItem("node", this.contextNodeId);
      this.closeRadialMenu();
      if (!node) return;
      if (id === "frame-rename") return this.renameFrame(node.id);
      // As do mesmo tamanho formam a apresentação
      if (id === "frame-present") return this.startPresentation(this.board.nodes.filter((n) => n.type === "frame" && this.sameFrameSize(n, node)), node.id);
      this.pushHistory();
      if (id === "frame-lock") node.sizeLocked = node.sizeLocked === false;
      else {
        const preset = presetOf(node);
        node.w = preset.w;
        node.h = preset.h;
      }
      this.syncBoundArrows();
      this.scheduleSave();
      this.renderNodesAndSvg();
    },

    /* ---------- a região ---------- */
    addFrame(preset, pos) {
      const count = this.board.nodes.filter((n) => n.type === "frame").length + 1;
      const node = { id: this.genId("node"), type: "frame", preset: preset.id, x: this.snap(pos.x - preset.w / 2), y: this.snap(pos.y - preset.h / 2), w: preset.w, h: preset.h, color: "neutral", text: `${preset.label.replace(/ \(.*/, "")} ${count}`, sizeLocked: true };
      this.board.nodes.push(node);
      this.setSingleSelected("node", node.id);
      return node;
    },

    renderFrameNodeHTML(n, isSel, handles, showHandles) {
      if (typeof n.text === "string" && /\bSlide\s+PowerPoint\b/i.test(n.text)) n.text = cleanFrameName(n.text);
      const color = n.color && n.color !== "neutral" ? this.resolveNodePalette(n.color, n.colorTheme).border : "";
      return `
        <div data-node-id="${n.id}" style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px;${color ? ` --frame:${escapeHtml(color)};` : ""}"
          class="board-node board-frame ${isSel ? "is-selected" : ""}">
          <i class="t"></i><i class="r"></i><i class="b"></i><i class="l"></i>
          <span class="board-frame-name" ondblclick="event.stopPropagation(); BoardEditor.renameFrame('${n.id}')">${escapeHtml(n.text || "Região")}</span>
          ${showHandles && n.sizeLocked === false ? handles.map((h) => `<div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>`).join("") : ""}
        </div>`;
    },

    // Sem estar selecionada, a região só responde na borda e no nome
    isOnFrameEdge(wp, n) {
      const px = Math.max(1, 1 / (this.board.viewport?.zoom || 1)), tol = 8 * px;
      if (this.isItemSelected("node", n.id)) return wp.x >= n.x && wp.x <= n.x + n.w && wp.y >= n.y - 34 * px && wp.y <= n.y + n.h;
      const within = (k) => wp.x >= n.x - k && wp.x <= n.x + n.w + k && wp.y >= n.y - k && wp.y <= n.y + n.h + k;
      return within(tol) && !within(-tol);
    },

    sameFrameSize: (a, b) => Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1,

    // O que está inteiro dentro das regiões arrastadas vai junto com elas
    frameContents(selection) {
      const frames = selection.filter((s) => s.kind === "node").map((s) => this.findItem("node", s.id)).filter((n) => n?.type === "frame");
      if (!frames.length) return [];
      const taken = new Set(selection.map((s) => `${s.kind}:${s.id}`)), out = [];
      const lists = { node: this.board.nodes, arrow: this.board.arrows, stroke: this.board.strokes, cad: this.board.cadShapes || [] };
      for (const [kind, list] of Object.entries(lists)) for (const item of list) {
        if (item.type === "frame" || taken.has(`${kind}:${item.id}`)) continue;
        const b = this.getElementBox(kind, item);
        if (b && frames.some((f) => b.minX >= f.x && b.minY >= f.y && b.maxX <= f.x + f.w && b.maxY <= f.y + f.h)) out.push({ kind, id: item.id });
      }
      return out;
    },

    renameFrame(id) {
      const node = this.findItem("node", id), name = document.querySelector(`#board-nodes > [data-node-id="${CSS.escape(id)}"] .board-frame-name`);
      if (!node || !name || this.refuseLocked(node)) return;
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 80;
      input.value = cleanFrameName(node.text || "");
      input.className = "board-frame-input";
      input.setAttribute("aria-label", "Nome da região");
      name.replaceWith(input);
      let done = false;
      const finish = (keep) => {
        if (done) return;
        done = true;
        const text = input.value.trim();
        if (keep && text && text !== node.text) {
          this.pushHistory();
          node.text = text;
          this.scheduleSave();
        }
        this.renderNodesAndSvg();
      };
      for (const type of ["pointerdown", "dblclick", "wheel"]) input.addEventListener(type, (e) => e.stopPropagation());
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      });
      input.addEventListener("blur", () => finish(true));
      input.focus();
      input.select();
    },

    /* ---------- apresentação ---------- */
    // As regiões escolhidas, se forem duas ou mais do mesmo tamanho
    presentableFrames() {
      const frames = this.selectedItems.filter((s) => s.kind === "node").map((s) => this.findItem("node", s.id)).filter((n) => n?.type === "frame");
      return frames.length > 1 && frames.every((f) => this.sameFrameSize(f, frames[0])) ? frames : [];
    },

    // Ordem de leitura: de cima para baixo, por fileiras, e da esquerda para a direita em cada uma
    orderFrames(frames) {
      const rows = [];
      for (const f of [...frames].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const row = rows.find((r) => Math.abs(r[0].y - f.y) < f.h / 2);
        if (row) row.push(f);
        else rows.push([f]);
      }
      return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
    },

    startPresentation(frames = this.presentableFrames(), startId = null) {
      const shell = document.getElementById("board-shell");
      if (!shell || !frames.length || this.presenting) return;
      const slides = this.orderFrames(frames);
      if (this.activeTool !== "select") this.setTool("select");
      const show = this.presenting = { slides, at: Math.max(0, slides.findIndex((f) => f.id === startId)), viewport: { ...this.board.viewport }, selection: this.selectedItems, stop: new AbortController() };
      this.closeRadialMenu();
      this.closeSettingsPopover?.();
      this.clearAnimStepBadges?.();
      this.stopAnimation?.();
      this.clearSelection();
      this.editingNodeId = null;
      this.renderNodesAndSvg();
      shell.classList.add("is-presenting");

      const stage = show.stage = document.createElement("div");
      stage.id = "board-presentation";
      stage.tabIndex = 0;
      stage.setAttribute("role", "region");
      stage.setAttribute("aria-label", "Apresentação");
      stage.innerHTML = '<div class="board-present-hole"></div><div class="board-present-count" aria-live="polite"></div>';
      shell.appendChild(stage);
      const signal = show.stop.signal;
      stage.addEventListener("click", () => this.stepPresentation(1), { signal });
      stage.addEventListener("wheel", (e) => e.stopPropagation(), { signal });
      for (const type of ["pointerdown", "dblclick"]) stage.addEventListener(type, (e) => e.stopPropagation(), { signal });
      stage.addEventListener("contextmenu", (e) => { e.preventDefault(); this.stepPresentation(-1); }, { signal });
      const STEPS = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1, Home: -Infinity, End: Infinity };
      window.addEventListener("keydown", (e) => {
        // Nada chega aos atalhos da Lousa enquanto a apresentação está aberta; os do navegador (F5, Ctrl…) passam
        e.stopImmediatePropagation();
        if (e.key === "Escape") { e.preventDefault(); return this.endPresentation(); }
        if (!(e.key in STEPS) || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        this.stepPresentation(STEPS[e.key]);
      }, { capture: true, signal });
      window.addEventListener("resize", () => this.showSlide(false), { signal });
      // O Esc da tela cheia do navegador não chega como tecla: sair dela encerra
      document.addEventListener("fullscreenchange", () => {
        if (document.fullscreenElement === shell) show.full = true;
        else if (show.full) this.endPresentation();
      }, { signal });
      shell.requestFullscreen?.().catch(() => { /* sem permissão: preenche só a janela */ });
      stage.focus();
      this.showSlide(false);
    },

    stepPresentation(by) {
      const show = this.presenting;
      if (!show) return;
      if ((by === 1 || by === -1) && this.advancePresentationAnimStep?.(by)) {
        return this.flashSlideCount();
      }
      const next = Math.max(0, Math.min(show.slides.length - 1, show.at + by));
      if (next === show.at) return this.flashSlideCount();
      const from = this.findItem("node", show.slides[show.at].id);
      show.at = next;
      this.showSlide(true, from);
    },

    // Leva a Lousa até a região da vez, do maior tamanho que cabe; o resto da tela fica preto
    showSlide(animate, from = null) {
      const show = this.presenting, vp = document.getElementById("board-viewport"), world = document.getElementById("board-world");
      if (!show || !vp || !world) return;
      const f = this.findItem("node", show.slides[show.at].id) || show.slides[show.at], W = vp.clientWidth, H = vp.clientHeight;
      const zoom = Math.min(W / f.w, H / f.h), left = (W - f.w * zoom) / 2, top = (H - f.h * zoom) / 2;
      const reduced = this.shouldReduceBoardMotion ? this.shouldReduceBoardMotion() : matchMedia("(prefers-reduced-motion: reduce)").matches;
      const move = animate && !reduced ? "0.45s cubic-bezier(0.45, 0, 0.2, 1)" : "";
      world.style.transition = move && `transform ${move}`;
      this.placeBackdrop();
      for (const { el } of this._backdrop?.sheets || []) { void el.offsetWidth; el.style.transition = move && `background-position ${move}, background-size ${move}`; }
      this.board.viewport = { panX: left - f.x * zoom, panY: top - f.y * zoom, zoom };
      // A região que sai fica na página até a passagem acabar. Depois é a vez da próxima, para ela já estar pronta
      const box = (r) => r && [r.x, r.y, r.x + r.w, r.y + r.h];
      this._keepBoxes = [box(f), move && box(from)].filter(Boolean);
      clearTimeout(show.ahead);
      show.ahead = setTimeout(() => {
        const after = this.presenting === show && show.slides[show.at + 1];
        if (this.presenting !== show) return;
        this._keepBoxes = [box(f), after && box(this.findItem("node", after.id))].filter(Boolean);
        this.cameraMoved();
      }, move ? 600 : 250);
      this.applyViewportTransform();
      Object.assign(show.stage.firstElementChild.style, { left: `${left}px`, top: `${top}px`, width: `${f.w * zoom}px`, height: `${f.h * zoom}px` });
      this.startPresentationSlideAnims?.(f);
      this.flashSlideCount();
    },

    flashSlideCount() {
      const { stage, at, slides } = this.presenting, count = stage.querySelector(".board-present-count");
      const totalSteps = this._presentAnim?.plan?.steps?.length || 0;
      const stepLabel = totalSteps ? ` · passo ${this._presentAnim.stepCursor}/${totalSteps}` : "";
      count.textContent = `${at + 1} / ${slides.length}${stepLabel}`;
      count.classList.add("is-on");
      clearTimeout(this._slideCountTimer);
      this._slideCountTimer = setTimeout(() => count.classList.remove("is-on"), 1600);
    },

    endPresentation() {
      const show = this.presenting;
      if (!show) return;
      this.presenting = null;
      this.stopPresentationAnims?.();
      show.stop.abort();
      clearTimeout(show.ahead);
      this._keepBoxes = null;
      clearTimeout(this._slideCountTimer);
      show.stage.remove();
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      document.getElementById("board-shell")?.classList.remove("is-presenting");
      for (const el of [document.getElementById("board-world"), ...(this._backdrop?.sheets || []).map((sheet) => sheet.el)]) if (el) el.style.transition = "";
      this.board.viewport = show.viewport;
      this.selectedItems = show.selection.filter((s) => this.findItem(s.kind, s.id));
      this.applyViewportTransform();
      this.renderNodesAndSvg();
      this.renderContextBar();
    },
  });
})();
