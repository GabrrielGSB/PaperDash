/* Área de destaque: um retângulo da página que vira um recorte, para ver em cima de qualquer outro trecho do PDF.
   Guarda-se só a posição, junto das marcações ({ id, kind: "area", name, page, x, y, w, h, view }, de 0 a 1); a imagem é desenhada na hora, a
   partir do PDF, e por isso continua nítida ao aumentar. Não conta como marcação: fica fora do painel, da borracha e da exportação. */
Object.assign(window.PDFViewerParts ||= {}, {
  areaDraft: null, // { wrap, page, el, x, y, w, h }: escolhida e ainda não salva
  areaDrag: null,
  AREA_TOP: 44, // o espaço dos botões acima da janela do recorte
  areaClick: null,
  areaPage: 0, // grupo de áreas mostrado no menu
  areaBack: "text", // a ferramenta para a qual se volta depois
  areaViews: new Map(), // id → janela aberta
  areaOpening: new Set(), // ids que ainda vão virar janela
  areaThumbs: new Map(), // id → miniatura pronta

  getAreas() {
    const ok = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
    return (APP.currentPdfAnnotations || []).filter((a) => a?.kind === "area" && Number.isInteger(a.page) && a.page >= 1 && (!this.numPages || a.page <= this.numPages) && [a.x, a.y, a.w, a.h].every(ok) && a.w > 0 && a.h > 0);
  },
  // O nome dado pela pessoa. As áreas criadas antes de haver nome usam a posição na lista
  areaName(area) { return area.name || `Destaque ${this.getAreas().findIndex((a) => a.id === area.id) + 1}`; },
  newAreaName() {
    const used = new Set(this.getAreas().map((a) => this.areaName(a)));
    let n = 1;
    while (used.has(`Destaque ${n}`)) n++;
    return `Destaque ${n}`;
  },
  async renameArea(id, text) {
    const name = String(text).replace(/\s+/g, " ").trim().slice(0, 60), area = this.getAreas().find((a) => a.id === id);
    if (!area || !name || name === this.areaName(area)) return;
    area.name = name;
    await this.persistCurrentPdfAnnotations();
  },
  // As marcações de verdade, sem os recortes
  getMarks() { return (APP.currentPdfAnnotations || []).filter((a) => a?.kind !== "area"); },

  /* ---------- escolher ---------- */
  startAreaTool() {
    if (APP.pdfMarkTool !== "area") this.areaBack = APP.pdfMarkTool;
    this.setMarkTool("area");
    this.closePdfContextMenu();
    showToast("Arraste sobre a página para escolher a área.", "info");
  },

  // No submenu, segurar uma área mostra o × no meio dela; tocar no × apaga, e em qualquer outro lugar o × some
  bindAreaHold() {
    const menu = document.getElementById("pdf-context-menu");
    if (!menu) return;
    let timer = 0, start = null, held = false;
    // O setor inteiro da roda vale como o botão dele
    const buttonOf = (e) => {
      const id = e.target.closest("[data-item-id]")?.dataset.itemId || (e.target.closest(".pdf-radial-ring") && this.contextMenuHoverId);
      return id?.startsWith?.("area_open:") ? menu.querySelector(`[data-item-id="${id}"]`) : null;
    };
    const disarm = (except) => menu.querySelectorAll(".is-armed").forEach((btn) => { if (btn !== except) btn.classList.remove("is-armed"); });
    const stop = () => clearTimeout(timer);

    menu.addEventListener("pointerdown", (e) => {
      stop();
      held = false;
      const btn = buttonOf(e);
      disarm(btn);
      if (!btn || btn.classList.contains("is-armed") || e.isPrimary === false || (e.pointerType === "mouse" && e.button !== 0)) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        held = true;
        btn.classList.add("is-armed");
        menu.querySelector(".pdf-area-preview")?.remove();
        const caption = menu.querySelector(".pdf-radial-caption");
        if (caption) caption.textContent = "Toque no × para apagar a área";
      }, 500);
    }, true);
    menu.addEventListener("pointermove", (e) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) stop(); });
    for (const type of ["pointerup", "pointercancel"]) menu.addEventListener(type, stop);
    menu.addEventListener("contextmenu", (e) => e.preventDefault()); // segurar o dedo não pode abrir o menu do sistema
    menu.addEventListener("click", (e) => {
      const btn = buttonOf(e), armed = btn?.classList.contains("is-armed");
      if (!held && !armed) return;
      e.stopPropagation(); // nem abre a área, nem conta como escolha
      e.preventDefault();
      if (held) { held = false; return; } // foi o fim do toque que mostrou o ×
      const area = this.getAreas()[Number(btn.dataset.itemId.split(":")[1])];
      if (!area) return;
      btn.classList.add("is-deleting");
      setTimeout(() => this.deleteArea(area.id), calmMotion() ? 0 : 180);
    }, true);
  },

  bindAreas(vp) {
    this.bindAreaHold();
    vp.addEventListener("pointerdown", (e) => {
      if (!APP.pdfMarkMode || APP.pdfMarkTool !== "area" || !this.pdfDoc || this.areaDrag || (e.pointerType === "mouse" && e.button !== 0)) return;
      const layer = e.target.closest(".pdf-draw-layer"), wrap = layer?.closest(".pdf-page-wrap");
      if (!wrap) return;
      e.preventDefault();
      try { layer.setPointerCapture(e.pointerId); } catch (_) { }
      this.clearAreaDraft();
      const el = document.createElement("div");
      el.className = "pdf-area-draft";
      wrap.appendChild(el);
      this.areaDraft = { wrap, page: parseInt(wrap.dataset.page, 10), el, x: 0, y: 0, w: 0, h: 0 };
      this.areaDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    vp.addEventListener("pointermove", (e) => {
      const drag = this.areaDrag, draft = this.areaDraft;
      if (!drag || !draft || e.pointerId !== drag.id) return;
      Object.assign(draft, this.areaBetween(drag, { x: e.clientX, y: e.clientY }, draft.wrap.getBoundingClientRect()));
      for (const [side, value] of [["left", draft.x], ["top", draft.y], ["width", draft.w], ["height", draft.h]]) draft.el.style[side] = `${value * 100}%`;
    });
    const end = (e) => {
      if (e.pointerId !== this.areaDrag?.id) return;
      this.areaDrag = null;
      this.lastStrokeFinishTime = performance.now();
      const draft = this.areaDraft, box = draft?.wrap.getBoundingClientRect();
      if (!draft || e.type === "pointercancel" || draft.w * box.width < 12 || draft.h * box.height < 12) return this.clearAreaDraft(); // um toque sem querer
      this.showAreaActions(draft, box);
    };
    vp.addEventListener("pointerup", end);
    vp.addEventListener("pointercancel", end);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (this.areaDraft) this.cancelArea();
      else {
        const open = [...this.areaViews].filter(([, el]) => !el.classList.contains("is-min")).at(-1); // as minimizadas ficam
        if (!open || !this.isPanelVisible()) return;
        this.dismissAreaView(open[0]);
      }
      e.preventDefault();
    });
  },

  // O retângulo entre dois pontos da tela, de 0 a 1 na página e sem sair dela
  areaBetween(a, b, box) {
    const at = (value, start, size) => Math.min(1, Math.max(0, (value - start) / size)), round = (v) => +v.toFixed(5);
    const x0 = at(Math.min(a.x, b.x), box.left, box.width), x1 = at(Math.max(a.x, b.x), box.left, box.width);
    const y0 = at(Math.min(a.y, b.y), box.top, box.height), y1 = at(Math.max(a.y, b.y), box.top, box.height);
    return { x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0) };
  },

  showAreaActions(draft, box) {
    const bar = document.createElement("div"), width = 178, height = 34, gap = 8;
    bar.className = "pdf-area-actions";
    bar.innerHTML = `<button type="button" class="pdf-btn is-text" data-do="cancel">Cancelar</button><button type="button" class="pdf-btn is-text is-on" data-do="save">Salvar</button>`;
    // Embaixo da área; sem espaço, em cima; sem nenhum dos dois, dentro
    const top = draft.y * box.height, bottom = (draft.y + draft.h) * box.height;
    const y = bottom + gap + height <= box.height ? bottom + gap : top - gap - height >= 0 ? top - gap - height : bottom - gap - height;
    const x = Math.max(4, Math.min(box.width - width - 4, (draft.x + draft.w) * box.width - width));
    bar.style.left = `${x / box.width * 100}%`;
    bar.style.top = `${y / box.height * 100}%`;
    for (const type of ["pointerdown", "touchstart", "dblclick", "contextmenu"]) bar.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    bar.addEventListener("click", (e) => {
      e.stopPropagation();
      const action = e.target.closest("[data-do]")?.dataset.do;
      if (action === "save") this.saveArea();
      else if (action === "cancel") this.cancelArea();
    });
    draft.bar = bar;
    draft.wrap.appendChild(bar);
  },

  clearAreaDraft() {
    this.areaDraft?.el.remove();
    this.areaDraft?.bar?.remove();
    this.areaDraft = this.areaDrag = null;
  },

  leaveAreaTool() {
    this.clearAreaDraft();
    if (APP.pdfMarkTool === "area") this.setMarkTool(this.areaBack === "area" ? "text" : this.areaBack);
  },
  cancelArea() { this.leaveAreaTool(); },

  async saveArea() {
    const draft = this.areaDraft;
    if (!draft || draft.saving) return;
    draft.saving = true;
    draft.bar?.remove();
    const area = { id: `ar_${Date.now()}_${Math.floor(Math.random() * 1000)}`, kind: "area", name: this.newAreaName(), page: draft.page, x: draft.x, y: draft.y, w: draft.w, h: draft.h, createdAt: new Date().toISOString() };
    APP.currentPdfAnnotations.push(area);
    const stored = this.persistCurrentPdfAnnotations();
    if (!calmMotion()) {
      draft.el.classList.add("is-saving"); // a área se preenche de baixo para cima e some
      await new Promise((done) => setTimeout(done, 720));
    }
    await stored;
    if (this.areaDraft === draft) this.leaveAreaTool();
  },

  async deleteArea(id) {
    this.closeAreaView(id);
    this.areaThumbs.delete(id);
    APP.currentPdfAnnotations = APP.currentPdfAnnotations.filter((a) => !(a.kind === "area" && a.id === id));
    await this.persistCurrentPdfAnnotations();
    if (this.contextMenuPage === "areas" && !this.getAreas().length) this.contextMenuPage = this.menuStack.pop() || "main"; // era a última
    this.contextMenuHoverId = null;
    this.renderPdfContextMenu();
  },

  /* ---------- no menu circular ---------- */
  // Um toque escolhe uma área nova; dois, com alguma já salva, mostram as áreas
  onAreaItem() {
    if (!this.getAreas().length) return this.startAreaTool();
    if (this.areaClick) {
      clearTimeout(this.areaClick);
      this.areaClick = null;
      this.areaPage = 0;
      this.areaThumbs.clear(); // as marcações podem ter mudado
      return this.goToMenuPage("areas");
    }
    this.areaClick = setTimeout(() => {
      this.areaClick = null;
      this.startAreaTool();
    }, 300);
  },

  areaMenuItems() {
    const all = this.getAreas(), size = 7, pages = Math.ceil(all.length / size), from = (this.areaPage % Math.max(1, pages)) * size;
    return [
      ...all.slice(from, from + size).map((area, i) => ({ id: `area_open:${from + i}`, label: `${this.areaName(area)} • página ${area.page} · segure para apagar`, thumb: from + i })),
      ...(pages > 1 ? [{ id: "area_more", label: "Mais áreas", icon: '<path stroke-linecap="round" d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>' }] : []),
      { id: "area_new", label: "Nova área", icon: '<path stroke-linecap="round" d="M12 5v14M5 12h14"/>' }
    ];
  },

  onAreaMenuItem(itemId) {
    if (itemId === "area_new") return this.startAreaTool();
    if (itemId === "area_more") {
      this.areaPage++;
      this.contextMenuHoverId = null;
      return this.renderPdfContextMenu();
    }
    const area = this.getAreas()[Number(itemId.split(":")[1])];
    this.closePdfContextMenu();
    if (area) this.openAreaView(area);
  },

  // As miniaturas e, com o mouse em cima, a prévia maior ao lado da roda
  async paintAreaMenu(menu) {
    const areas = this.getAreas();
    for (const spot of menu.querySelectorAll("[data-area-thumb]")) {
      const area = areas[Number(spot.dataset.areaThumb)], image = area && await this.areaThumb(area);
      if (image && spot.isConnected) spot.style.backgroundImage = `url(${image})`;
    }
  },
  async areaThumb(area) {
    if (!this.areaThumbs.has(area.id)) {
      const canvas = await this.drawArea(area, 320).catch((err) => { console.warn("Miniatura da área:", err); return null; });
      if (!canvas) return "";
      this.areaThumbs.set(area.id, canvas.toDataURL("image/png"));
    }
    return this.areaThumbs.get(area.id);
  },
  async previewArea(hoverId) {
    const menu = document.getElementById("pdf-context-menu"), id = hoverId?.startsWith?.("area_open:") ? hoverId : "";
    menu?.querySelector(".pdf-area-preview")?.remove();
    const area = id && this.getAreas()[Number(id.split(":")[1])], image = area && await this.areaThumb(area);
    if (!image || this.contextMenuHoverId !== id || !this.contextMenuCenter || menu.querySelector(".pdf-area-preview")) return;
    const box = document.createElement("div");
    box.className = `pdf-area-preview${this.contextMenuCenter.y > 330 ? "" : " is-below"}`;
    box.innerHTML = `<img src="${image}" alt="">`;
    menu.appendChild(box);
  },

  /* ---------- a imagem ---------- */
  // Desenha o recorte, com as marcações que estiverem nele. width: largura pedida, em px da imagem
  async drawArea(area, width) {
    const page = await this.pdfDoc.getPage(area.page), base = page.getViewport({ scale: 1 });
    let scale = width / (area.w * base.width);
    const pixels = area.w * area.h * base.width * base.height;
    scale = Math.max(0.1, Math.min(scale, Math.sqrt(9e6 / pixels), 6)); // o limite de memória dos celulares
    const view = page.getViewport({ scale }), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
    canvas.width = Math.max(1, Math.round(area.w * view.width));
    canvas.height = Math.max(1, Math.round(area.h * view.height));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const left = area.x * view.width, top = area.y * view.height;
    await page.render({ canvasContext: ctx, viewport: view, transform: [1, 0, 0, 1, -left, -top] }).promise;
    ctx.setTransform(1, 0, 0, 1, -left, -top);
    for (const mark of this.getMarks()) {
      if (mark.page !== area.page) continue;
      const cfg = this.colorCfg(mark.color), pen = mark.style === "pen";
      if (mark.kind === "stroke") {
        // O caminho é que vai para px: se fosse a tela a esticar, a espessura esticaria junto
        const flat = new Path2D();
        flat.addPath(new Path2D(this.buildSmoothSvgPath(mark.points, false)), new DOMMatrix([view.width, 0, 0, view.height, 0, 0]));
        ctx.strokeStyle = pen ? cfg.strokePen : cfg.strokeHi;
        ctx.lineWidth = (mark.width || (pen ? 2.4 : 14)) * scale;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.stroke(flat);
      } else {
        ctx.fillStyle = cfg.bg;
        for (const r of mark.rects || []) ctx.fillRect(r.x * view.width, r.y * view.height, r.w * view.width, r.h * view.height);
      }
    }
    return canvas;
  },

  /* ---------- a janela do recorte ---------- */
  // view ({ min, left, top, width }, em px) está na área enquanto a janela dela estiver na tela, aberta ou minimizada
  keepAreaView(id, el) {
    const area = this.getAreas().find((a) => a.id === id);
    if (!area || this.areaViews.get(id) !== el) return;
    const view = { min: el.classList.contains("is-min"), left: Math.round(parseFloat(el.style.left)), top: Math.round(parseFloat(el.style.top)), width: Math.round(parseFloat(el.style.width)) };
    if (JSON.stringify(view) === JSON.stringify(area.view)) return;
    area.view = view;
    this.persistCurrentPdfAnnotations();
  },

  // O documento abriu, ou o leitor voltou à tela: as áreas que ficaram nela voltam para onde estavam
  async restoreAreaViews() {
    for (const area of this.getAreas()) {
      const { view } = area;
      if (view && [view.left, view.top, view.width].every(Number.isFinite) && !this.areaViews.has(area.id)) {
        await this.openAreaView(area, view).catch((err) => console.warn("Área de destaque:", err));
      }
    }
  },

  // view: como ela estava, ao voltar com o documento
  async openAreaView(area, view = null) {
    const old = this.areaViews.get(area.id);
    if (old) { // já aberta: vem para a frente e pisca
      document.body.appendChild(old);
      if (old.classList.contains("is-min")) return this.restoreAreaView(old, area);
      old.classList.remove("is-new");
      void old.offsetWidth;
      old.classList.add("is-new");
      return;
    }
    if (this.areaOpening.has(area.id)) return;
    this.areaOpening.add(area.id);
    const doc = this.pdfDoc, page = await doc.getPage(area.page).finally(() => this.areaOpening.delete(area.id));
    if (this.pdfDoc !== doc || !this.isPanelVisible() || !this.getAreas().some((a) => a.id === area.id)) return; // trocou de PDF enquanto isso
    const base = page.getViewport({ scale: 1 }), ratio = (area.w * base.width) / (area.h * base.height);
    const maxW = window.innerWidth * 0.8, maxH = window.innerHeight * 0.7;
    // Do tamanho em que o trecho aparece na página, sem passar da tela nem ficar miúdo
    let width = Math.max(200, area.w * base.width * (APP.pdfZoom || 1));
    width = view ? Math.max(120, Math.min(view.width, window.innerWidth * 1.5)) : Math.min(width, maxW, maxH * ratio);
    const el = document.createElement("section");
    el.className = "pdf-area-view is-new";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", `${this.areaName(area)}, página ${area.page}`);
    const icon = (d) => `<svg fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    el.innerHTML = `
      <div class="pdf-area-picture"></div>
      <div class="pdf-area-tools">
        <button type="button" class="pdf-btn is-small is-danger" data-do="delete" title="Excluir esta área" aria-label="Excluir esta área">${icon("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3")}</button>
        <button type="button" class="pdf-btn is-small" data-do="minimize" title="Minimizar" aria-label="Minimizar">${icon("M6 18h12")}</button>
        <button type="button" class="pdf-btn is-small" data-do="close" title="Fechar" aria-label="Fechar">${icon("M6 18L18 6M6 6l12 12")}</button>
      </div>
      <div class="pdf-area-grip" title="Arraste para mudar o tamanho" aria-hidden="true"></div>
      <div class="pdf-area-chip">
        <span class="pdf-area-name"><span tabindex="0" role="button" title="Toque para abrir, arraste para mover"></span><input type="text" maxlength="60" aria-label="Nome do destaque" spellcheck="false" hidden></span>
        <button type="button" data-do="rename" title="Renomear" aria-label="Renomear">${icon("M4 20h4L19 9l-4-4L4 16zM13 7l4 4")}</button>
      </div>`;
    el.querySelector(".pdf-area-name > span").textContent = this.areaName(area);
    el.style.width = `${width}px`;
    el.style.aspectRatio = String(ratio);
    el.style.left = `${Math.round((window.innerWidth - width) / 2)}px`;
    el.style.top = `${Math.round((window.innerHeight - width / ratio) / 2)}px`;
    this.areaViews.set(area.id, el);
    window.PDFonts?.scope(el, "pdf");
    document.body.appendChild(el);
    if (view) {
      el.classList.toggle("is-min", !!view.min);
      if (view.min) this.placeAreaView(el, view.left, view.top);
      else this.dragAreaView(el, view.left, view.top);
    }
    this.bindAreaView(el, area, ratio);
    if (!view) this.keepAreaView(area.id, el);
    if (!view?.min) await this.paintAreaView(el, area);
  },

  async paintAreaView(el, area) {
    const wanted = Math.round(el.offsetWidth * Math.min(window.devicePixelRatio || 1, 2.5));
    if (wanted <= (el.paintedWidth || 0)) return;
    el.paintedWidth = wanted;
    try {
      const canvas = await this.drawArea(area, wanted);
      if (el.paintedWidth === wanted) el.querySelector(".pdf-area-picture").replaceChildren(canvas);
    } catch (err) {
      console.warn("Área de destaque:", err);
    }
  },

  bindAreaView(el, area, ratio) {
    let grab = null;
    el.addEventListener("pointerdown", (e) => {
      if ((e.pointerType === "mouse" && e.button !== 0) || e.target.closest("button, input") || grab) return;
      e.preventDefault();
      if (el !== document.body.lastElementChild) document.body.appendChild(el); // a tocada fica por cima
      const box = el.getBoundingClientRect();
      grab = { id: e.pointerId, size: !!e.target.closest(".pdf-area-grip"), x: e.clientX, y: e.clientY, left: box.left, top: box.top, width: box.width };
      el.setPointerCapture(e.pointerId);
      el.classList.add("is-moving");
    });
    el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== grab?.id) return;
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
      if (el.classList.contains("is-min")) {
        if (!grab.moved && Math.hypot(dx, dy) < 6) return;
        grab.moved = true;
        return this.placeAreaView(el, grab.left + dx, grab.top + dy);
      }
      if (grab.size) {
        const width = grab.width + Math.max(dx, dy * ratio);
        el.style.width = `${Math.max(120, 70 * ratio, Math.min(width, window.innerWidth * 1.5))}px`;
        return;
      }
      this.dragAreaView(el, grab.left + dx, grab.top + dy);
    });
    el.addEventListener("pointerup", (e) => {
      if (e.pointerId === grab?.id && !grab.moved && el.classList.contains("is-min")) this.restoreAreaView(el, area);
    });
    el.addEventListener("lostpointercapture", () => {
      if (grab?.size) this.paintAreaView(el, area); // maior: desenha de novo, nítida
      grab = null;
      el.classList.remove("is-moving");
      this.keepAreaView(area.id, el);
    });
    el.addEventListener("click", (e) => {
      const action = e.target.closest("[data-do]")?.dataset.do;
      if (action === "close") this.dismissAreaView(area.id);
      else if (action === "delete") this.deleteArea(area.id);
      else if (action === "minimize") this.minimizeAreaView(el, area.id);
      else if (action === "rename") this.editAreaName(el);
    });
    this.bindAreaName(el, area);
  },

  /* ---------- minimizada: uma etiqueta com o nome ---------- */
  // Um pedaço fica sempre à vista, para dar para puxar de volta, e os botões, que ficam em cima dela, não saem da tela
  dragAreaView(el, left, top) {
    el.style.left = `${Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, left))}px`;
    el.style.top = `${Math.max(this.AREA_TOP, Math.min(window.innerHeight - 40, top))}px`;
  },
  // Inteira na tela, se couber
  placeAreaView(el, left, top) {
    el.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, left)))}px`;
    el.style.top = `${Math.round(Math.max(el.classList.contains("is-min") ? 8 : this.AREA_TOP, Math.min(window.innerHeight - el.offsetHeight - 8, top)))}px`;
  },

  // Troca a forma mantendo o canto de cima à direita, onde fica o botão de minimizar
  switchAreaView(el, small) {
    const box = el.getBoundingClientRect();
    el.classList.remove("is-new");
    el.classList.toggle("is-min", small);
    this.placeAreaView(el, box.right - el.offsetWidth, box.top);
    void el.offsetWidth;
    el.classList.add("is-new");
  },
  minimizeAreaView(el, id) {
    this.switchAreaView(el, true);
    this.keepAreaView(id, el);
    el.querySelector(".pdf-area-name > span").focus({ preventScroll: true });
  },
  restoreAreaView(el, area) {
    this.switchAreaView(el, false);
    this.keepAreaView(area.id, el);
    return this.paintAreaView(el, area);
  },

  editAreaName(el) {
    const label = el.querySelector(".pdf-area-name > span"), input = el.querySelector(".pdf-area-name > input");
    input.value = label.textContent;
    input.hidden = false;
    el.classList.add("is-naming");
    input.focus();
    input.select();
  },

  // O campo fica por cima do texto, que continua ali dando a largura: a etiqueta cresce e encolhe enquanto se escreve
  bindAreaName(el, area) {
    const label = el.querySelector(".pdf-area-name > span"), input = el.querySelector(".pdf-area-name > input");
    const show = (text) => {
      label.textContent = text;
      this.placeAreaView(el, parseFloat(el.style.left), parseFloat(el.style.top));
    };
    const finish = async (keep) => {
      if (input.hidden) return;
      input.hidden = true;
      el.classList.remove("is-naming");
      if (keep) await this.renameArea(area.id, input.value);
      const now = this.getAreas().find((a) => a.id === area.id) || area;
      show(this.areaName(now));
      el.setAttribute("aria-label", `${this.areaName(now)}, página ${area.page}`);
      this.keepAreaView(area.id, el); // o nome maior pode ter empurrado a etiqueta
    };
    input.addEventListener("input", () => show(input.value || " "));
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (e) => {
      e.stopPropagation(); // as teclas são do nome, não do leitor
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        finish(e.key === "Enter");
      }
    });
    label.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.restoreAreaView(el, area);
    });
  },

  // Fechada pela pessoa: não volta com o documento
  dismissAreaView(id) {
    const area = this.getAreas().find((a) => a.id === id);
    this.closeAreaView(id);
    if (!area?.view) return;
    delete area.view;
    this.persistCurrentPdfAnnotations();
  },
  // Só tira da tela
  closeAreaView(id) {
    this.areaViews.get(id)?.remove();
    this.areaViews.delete(id);
  },
  closeAreaViews() { for (const id of [...this.areaViews.keys()]) this.closeAreaView(id); }
});
