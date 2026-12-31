/* A barra que aparece ao selecionar um texto para grifar: o arco de cores da Lousa (aparencia/board-colors.js), com o comentário junto.
   Toque numa cor grifa, arrastar troca a cor de lugar, segurar parado mostra o × de apagar. Arrastando pela alça ou pela faixa, a barra
   muda de lugar, e a forma segue a posição: ao lado do trecho é reta; por cima ou por baixo, curva aos poucos ao se afastar. */
Object.assign(window.PDFViewerParts ||= {}, {
  MARK_COLORS_KEY: "paperdash-pdf-cores",
  ARC: { step: 37, band: 42, visible: 5, spread: 1.05 }, // distância entre os botões, espessura, cores à vista e abertura (rad)
  markColors: ["yellow", "green", "blue", "pink"], // chaves de HIGHLIGHT_COLORS ou hex escolhidos pela pessoa
  arcScroll: 0,
  arcPress: null, // gesto em andamento numa cor
  arcArmed: null, // cor mostrando o ×
  arcBend: 1, // forma desenhada agora: 1 = acima do trecho, 0 = ao lado, -1 = abaixo
  pickingColor: false,

  /* ---------- cores ---------- */
  isHexColor: (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c),
  isMarkColor(c) { return Object.hasOwn(this.HIGHLIGHT_COLORS, c) || this.isHexColor(c); },

  // As cores de desenhar de uma marcação. Uma cor desconhecida (arquivo importado) vira amarelo
  colorCfg(key) {
    if (Object.hasOwn(this.HIGHLIGHT_COLORS, key)) return this.HIGHLIGHT_COLORS[key];
    if (!this.isHexColor(key)) return this.HIGHLIGHT_COLORS.yellow;
    const { r, g, b } = ColorPicker.hexToRgb(key), soft = (a) => `rgba(${r}, ${g}, ${b}, ${a})`;
    return { label: key.toUpperCase(), bg: soft(0.38), strokeHi: soft(0.4), strokePen: key, swatch: key };
  },

  loadMarkColors() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.MARK_COLORS_KEY)); } catch (_) { }
    const known = Array.isArray(saved) ? [...new Set(saved.filter((c) => this.isMarkColor(c)))] : [];
    if (known.length) this.markColors = known;
    if (!this.markColors.includes(APP.pdfHighlightColor)) APP.pdfHighlightColor = this.markColors[0];
  },
  saveMarkColors() { try { localStorage.setItem(this.MARK_COLORS_KEY, JSON.stringify(this.markColors)); } catch (_) { } },

  // [normais][capturadas com o conta-gotas]
  arcColors() { return [...this.markColors, ...(this.capturedColors?.() || [])]; },
  arcDropper: () => (typeof ColorPicker !== "undefined" && ColorPicker.canPick ? 1 : 0),

  /* ---------- desenho ---------- */
  renderSelectionPopover() {
    const pop = document.getElementById("pdf-selection-popover");
    if (!pop) return;
    const modal = document.getElementById("pdf-highlight-modal"), modalOpen = modal && !modal.classList.contains("hidden");
    if (!APP.pdfMarkMode || !APP.pendingPdfSelection || !this.isPanelVisible() || modalOpen) {
      pop.classList.add("hidden");
      pop.innerHTML = "";
      this.arcPress = this.arcArmed = null;
      return;
    }
    if (this.arcPress?.mode === "drag") return;
    const isNew = pop.classList.contains("hidden");
    if (isNew) this.showArcColor(APP.pdfHighlightColor);
    this.scrollMarkColors(this.arcScroll);

    const tool = (slot, cls, action, label, path) => `<div class="pdf-arc-item" data-slot="${slot}"><button type="button" class="pdf-arc-btn ${cls}" ${action ? `data-arc-do="${action}"` : ""} title="${label}" aria-label="${label}">
      <svg fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button></div>`;
    pop.innerHTML = `
      <svg class="pdf-arc-art" aria-hidden="true"><path class="lip" /></svg><div class="glass"></div>
      <svg class="pdf-arc-art" aria-hidden="true"><clipPath id="pdf-arc-clip"><path /></clipPath><g clip-path="url(#pdf-arc-clip)"><path class="shade" /></g></svg>
      ${tool("grip", "is-grip", "", "Arraste para mudar a barra de lugar", '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>')}
      ${this.arcColors().map((color) => {
        const cfg = this.colorCfg(color), on = APP.pdfHighlightColor === color, hint = this.markColors.includes(color) ? "arraste para mudar de lugar, segure para apagar" : "segure para apagar";
        return `<div class="pdf-arc-item${this.arcArmed === color ? " is-armed" : ""}" data-arc-color="${color}">
          <button type="button" class="pdf-arc-btn${on ? " is-active" : ""}" style="background:${cfg.swatch}" title="Grifar: ${cfg.label} · ${hint}" aria-label="Grifar em ${cfg.label}" aria-pressed="${on}"></button>
          <button type="button" class="pdf-arc-delete" data-arc-do="delete" title="Apagar cor" aria-label="Apagar cor ${cfg.label}" tabindex="${this.arcArmed === color ? 0 : -1}">
            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
        </div>`;
      }).join("")}
      ${tool("add", "is-custom", "add", "Adicionar uma cor", '<path d="M12 4v16m8-8H4"/>')}
      ${this.arcDropper() ? tool("dropper", "is-tool", "dropper", "Conta-gotas: pegar uma cor da tela", ColorPicker.DROPPER) : ""}
      ${tool("comment", "is-tool", "comment", "Grifar e adicionar comentário", '<path d="M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>')}
      ${tool("close", "is-tool", "close", "Cancelar seleção", '<path d="M6 18L18 6M6 6l12 12"/>')}`;
    pop.classList.remove("hidden");
    pop.classList.toggle("is-new", isNew);
    this.positionSelectionPopover(isNew);
  },

  // As capturadas abrem mais o arco; o que não cabe na tela passa rolando
  arcSlots() {
    const fit = Math.floor(((window.innerWidth || Infinity) - this.ARC.band - 32) / this.ARC.step) - 3 - this.arcDropper();
    const extra = this.arcColors().length - this.markColors.length;
    return Math.max(1, Math.min(this.arcColors().length, this.ARC.visible + extra, Math.max(this.ARC.visible, fit)));
  },

  // A caixa tem sempre o mesmo tamanho, para a barra não pular quando muda de forma
  arcBox() {
    const { step, band, spread } = this.ARC, length = (this.arcSlots() + 3 + this.arcDropper()) * step; // alça + cores + botões
    return { length, width: length + band + 8, height: band + 12 + (length / spread) * (1 - Math.cos(spread / 2)) };
  },

  // Um ponto da curva, a s px do meio dela. (0, 0) é o centro da caixa; u aponta para fora, por cima
  arcAt(s, bend = this.arcBend) {
    const { length } = this.arcBox(), k = (bend * this.ARC.spread) / length;
    if (Math.abs(k) < 1e-6) return { x: s, y: 0, ux: 0, uy: -1 };
    const rise = (1 - Math.cos((k * length) / 2)) / k;
    return { x: Math.sin(k * s) / k, y: (1 - Math.cos(k * s)) / k - rise / 2, ux: Math.sin(k * s), uy: -Math.cos(k * s) };
  },

  placeArcItems(skip = null) {
    const pop = document.getElementById("pdf-selection-popover");
    if (!pop?.firstElementChild) return;
    const { step, band } = this.ARC, { length, width, height } = this.arcBox(), w = band / 2, cx = width / 2, cy = height / 2;
    pop.style.width = `${width}px`;
    pop.style.height = `${height}px`;

    const steps = 28, edge = (side) => Array.from({ length: steps + 1 }, (_, i) => {
      const p = this.arcAt(-length / 2 + (length * i) / steps);
      return `${(cx + p.x + p.ux * w * side).toFixed(1)} ${(cy + p.y + p.uy * w * side).toFixed(1)}`;
    });
    const top = edge(1), low = edge(-1).reverse();
    const outline = `M ${top.join(" L ")} A ${w} ${w} 0 0 1 ${low[0]} L ${low.join(" L ")} A ${w} ${w} 0 0 1 ${top[0]} Z`;
    pop.querySelectorAll(".pdf-arc-art path").forEach((path) => path.setAttribute("d", outline));
    pop.querySelector(".glass").style.clipPath = `path("${outline}")`;

    const slots = this.arcSlots(), order = this.arcPress?.order || this.arcColors(), at = (slot) => this.arcAt(-length / 2 + slot * step);
    const d = this.arcDropper(), fixed = { grip: 0, add: slots + 1, dropper: slots + 2, comment: slots + 2 + d, close: slots + 3 + d };
    pop.querySelectorAll(".pdf-arc-item").forEach((el) => {
      if (el === skip) return;
      let slot = fixed[el.dataset.slot], out = 0;
      if (el.dataset.arcColor) {
        const t = order.indexOf(el.dataset.arcColor) - this.arcScroll;
        out = Math.max(0, -t, t - (slots - 1)); // a primeira de fora vira um pontinho, sinal de que há mais; as outras somem
        slot = 1 + Math.min(slots - 1, Math.max(0, t)) + Math.sign(t) * Math.min(1, out) * 0.5;
      }
      const p = at(slot);
      el.style.left = `${cx + p.x}px`;
      el.style.top = `${cy + p.y}px`;
      el.style.scale = out ? String(1 - 0.72 * Math.min(1, out)) : "";
      el.style.opacity = out ? String(Math.max(0, out <= 1 ? 1 - 0.3 * out : 0.7 - (out - 1) * 2)) : "";
      el.classList.toggle("is-out", out > 0.5);
    });
  },

  // Quanto a barra curva, de -1 (abaixo do trecho) a 1 (acima). Ao lado dele, à direita ou à esquerda, é sempre reta, em qualquer
  // altura. Por cima ou por baixo, curva aos poucos, conforme se afasta
  bendFor(left, top) {
    const rect = APP.pendingPdfSelection?.anchorRect;
    if (!rect) return 1;
    const { width, height } = this.arcBox(), x = left + width / 2, y = top + height / 2;
    const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    const beside = Math.max(0, rect.left - x, x - rect.right); // o quanto o meio da barra saiu de cima do trecho
    const away = Math.max(rect.top - y, y - rect.bottom);
    return ease(1 - beside / (width * 0.35)) * ease((away - 16) / 38) * (y < (rect.top + rect.bottom) / 2 ? 1 : -1);
  },

  // A forma persegue a pedida, para acompanhar o arrasto sem trancos
  bendArc(to, now = false) {
    this.arcBendTo = to;
    if (now || calmMotion()) {
      cancelAnimationFrame(this.arcFrame);
      this.arcFrame = 0;
      this.arcBend = to;
      return this.placeArcItems();
    }
    if (this.arcFrame || Math.abs(to - this.arcBend) < 0.004) return;
    const pop = document.getElementById("pdf-selection-popover");
    pop?.classList.add("is-bending"); // os botões acompanham a curva quadro a quadro, sem transição própria
    let last = performance.now();
    const frame = (time) => {
      const step = 1 - Math.exp(-Math.max(1, time - last) / 55), rest = this.arcBendTo - this.arcBend;
      last = time;
      const done = Math.abs(rest) < 0.004;
      this.arcBend = done ? this.arcBendTo : this.arcBend + rest * step;
      this.placeArcItems(this.arcPress?.mode === "drag" ? this.arcPress.el : null);
      this.arcFrame = done ? 0 : requestAnimationFrame(frame);
      if (done) pop?.classList.remove("is-bending");
    };
    this.arcFrame = requestAnimationFrame(frame);
  },

  positionSelectionPopover(isNew = false) {
    const pop = document.getElementById("pdf-selection-popover"), vp = document.getElementById("pdf-viewport");
    if (!pop || pop.classList.contains("hidden") || !APP.pendingPdfSelection) return;
    let rect = APP.pendingPdfSelection.anchorRect;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0)) {
        rect = APP.pendingPdfSelection.anchorRect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }
    }
    if (!rect) return;
    if (vp) {
      const box = vp.getBoundingClientRect();
      pop.classList.toggle("is-away", rect.bottom < box.top || rect.top > box.bottom);
    }

    const { width, height } = this.arcBox(), saved = getSecPopoverOffset("paperdash-pdf-popover-offset");
    const fit = (value, size, room) => Math.max(12, Math.min(room - size - 12, value));
    let left, top;
    if (saved) { // o lugar escolhido arrastando a barra, contado a partir do trecho
      left = rect.right + saved.dx;
      top = rect.top + saved.dy;
    } else {
      // No toque, o sistema mostra o menu dele colado ao trecho: a barra deixa o espaço livre
      const gap = performance.now() - (this.lastTouchActivity || -1e9) < 5000 ? 48 : 12;
      left = (rect.left + rect.right) / 2 - width / 2;
      top = rect.top - height - gap;
      if (top < 12) top = rect.bottom + gap;
    }
    left = fit(left, width, window.innerWidth);
    top = fit(top, height, window.innerHeight);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    this.bendArc(this.bendFor(left, top), isNew);
    this.placeArcItems();
  },

  /* ---------- passar as cores ---------- */
  scrollMarkColors(to) { this.arcScroll = Math.max(0, Math.min(this.arcColors().length - this.arcSlots(), to)); },
  showArcColor(color) {
    const i = this.arcColors().indexOf(color);
    if (i >= 0) this.scrollMarkColors(Math.max(i - this.ARC.visible + 1, Math.min(i, Math.round(this.arcScroll))));
  },
  // snap: assenta na cor inteira mais próxima
  moveArcBy(delta, snap = false) {
    this.scrollMarkColors(snap ? Math.round(this.arcScroll) : this.arcScroll + delta);
    this.placeArcItems(this.arcPress?.mode === "drag" ? this.arcPress.el : null);
  },

  /* ---------- tocar, arrastar e segurar ---------- */
  bindColorArc() {
    const pop = document.getElementById("pdf-selection-popover");
    if (!pop) return;
    this.loadMarkColors();
    // Antes do arrastar da barra: numa cor, o gesto é da cor
    pop.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".pdf-arc-delete")) return e.stopImmediatePropagation();
      const el = e.target.closest("[data-arc-color]");
      if (el) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.arcPressStart(e, el);
      } else this.disarmMarkColor();
    });
    bindDraggableSelectionPopover(pop, (left, top) => {
      const rect = APP.pendingPdfSelection?.anchorRect;
      if (rect) saveSecPopoverOffset(left - rect.right, top - rect.top, "paperdash-pdf-popover-offset");
    }, (left, top) => this.bendArc(this.bendFor(left, top)));

    pop.addEventListener("pointermove", (e) => this.arcPressMove(e));
    pop.addEventListener("pointerup", (e) => this.arcPressEnd(e));
    pop.addEventListener("pointercancel", (e) => this.arcPressEnd(e, true));
    pop.addEventListener("click", (e) => {
      const action = e.target.closest("[data-arc-do]")?.dataset.arcDo, color = e.target.closest("[data-arc-color]")?.dataset.arcColor;
      if (action === "delete") this.deleteMarkColor(color);
      else if (action === "add") this.addMarkColor(e.target.closest("button"));
      else if (action === "dropper") this.pickMarkColor();
      else if (action === "comment") this.commitPendingHighlight(true);
      else if (action === "close") this.clearPendingSelection();
      else if (color && !e.detail) this.commitPendingHighlight(false, color); // pelo teclado; o toque passa por arcPressEnd
    });
    pop.addEventListener("wheel", (e) => {
      if (this.arcColors().length <= this.arcSlots()) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.disarmMarkColor();
      this.moveArcBy(Math.max(-1, Math.min(1, (e.deltaMode === 1 ? delta * 33 : delta) / 50)));
      clearTimeout(this.arcSnap);
      this.arcSnap = setTimeout(() => this.moveArcBy(0, true), 140);
    }, { passive: false });
    pop.addEventListener("keydown", (e) => {
      const color = e.key === "Delete" && e.target.closest("[data-arc-color]")?.dataset.arcColor;
      if (!color || this.markColors.includes(color)) return;
      e.preventDefault();
      e.stopPropagation();
      this.deleteMarkColor(color);
    });
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !this.arcArmed) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.disarmMarkColor();
    }, true);
    // Tocar em qualquer outro lugar esconde o ×
    window.addEventListener("pointerdown", (e) => { if (this.arcArmed && !e.target.closest?.(".pdf-arc-item.is-armed")) this.disarmMarkColor(); }, true);
  },

  arcPressStart(e, el) {
    if (e.button !== 0 || this.arcPress) return;
    const color = el.dataset.arcColor;
    if (this.arcArmed === color) return this.disarmMarkColor();
    try { el.setPointerCapture(e.pointerId); } catch (_) { }
    const press = this.arcPress = { id: e.pointerId, el, color, x: e.clientX, y: e.clientY, mode: "tap", order: null };
    press.timer = setTimeout(() => {
      press.mode = "armed";
      if (this.markColors.length < 2 && this.markColors.includes(color)) return showToast("A barra precisa de pelo menos uma cor.", "info");
      this.arcArmed = color;
      el.classList.add("is-armed");
    }, 500);
  },

  arcPressMove(e) {
    const press = this.arcPress;
    if (!press || press.id !== e.pointerId) return;
    if (press.mode !== "drag") {
      if (press.mode !== "scroll" && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      clearTimeout(press.timer);
      // No toque, deslizar o dedo passa as cores; para trocar de lugar, segura antes de arrastar
      // Uma capturada não muda de lugar: arrastar passa as cores
      if (press.mode === "scroll" || !this.markColors.includes(press.color) || (press.mode === "tap" && e.pointerType === "touch" && this.arcColors().length > this.arcSlots())) {
        press.mode = "scroll";
        this.moveArcBy((press.x - e.clientX) / this.ARC.step);
        press.x = e.clientX;
        return;
      }
      this.disarmMarkColor();
      this.moveArcBy(0, true);
      press.mode = "drag";
      press.order = this.arcColors();
      press.el.classList.add("is-dragging");
    }
    press.clientX = e.clientX;
    press.clientY = e.clientY;
    this.dragMarkColor(press);
  },

  dragMarkColor(press) {
    const box = press.el.parentElement.getBoundingClientRect(), x = press.clientX - box.left, y = press.clientY - box.top;
    press.el.style.left = `${x}px`;
    press.el.style.top = `${y}px`;
    const { length, width, height } = this.arcBox(), count = this.arcSlots();
    const spots = Array.from({ length: count }, (_, i) => this.arcAt(-length / 2 + (i + 1) * this.ARC.step)).map((p) => ({ x: p.x + width / 2, y: p.y + height / 2 }));
    const far = spots.map((p) => Math.hypot(p.x - x, p.y - y)), slot = far.indexOf(Math.min(...far));
    const from = press.order.indexOf(press.color), to = Math.min(this.markColors.length - 1, slot + Math.round(this.arcScroll));
    if (to !== from) press.order.splice(to, 0, press.order.splice(from, 1)[0]);
    // Parada numa ponta com mais cores escondidas daquele lado, a faixa vai rolando sozinha
    const side = x <= spots[0].x ? -1 : x >= spots[count - 1].x ? 1 : 0;
    const more = side < 0 ? this.arcScroll > 0 : this.arcScroll < this.arcColors().length - count;
    clearTimeout(press.edge);
    if (side && more) press.edge = setTimeout(() => {
      this.moveArcBy(side);
      this.dragMarkColor(press);
    }, 380);
    this.placeArcItems(press.el);
  },

  arcPressEnd(e, cancelled = false) {
    const press = this.arcPress;
    if (!press || press.id !== e.pointerId) return;
    clearTimeout(press.timer);
    clearTimeout(press.edge);
    this.arcPress = null;
    if (press.mode === "scroll") this.moveArcBy(0, true);
    else if (press.mode === "drag") {
      if (!cancelled) {
        this.markColors = press.order.slice(0, this.markColors.length);
        this.saveMarkColors();
        this.renderPdfContextMenu();
      }
      press.el.classList.remove("is-dragging");
      this.placeArcItems(); // desliza até o lugar
    } else if (press.mode === "tap" && !cancelled) this.commitPendingHighlight(false, press.color);
  },

  disarmMarkColor() {
    this.arcArmed = null;
    document.querySelector(".pdf-arc-item.is-armed")?.classList.remove("is-armed");
  },

  // Tira da barra; o que já foi grifado com a cor continua como está
  deleteMarkColor(color) {
    const captured = !this.markColors.includes(color);
    if (!captured && this.markColors.length < 2) return;
    this.arcArmed = null;
    document.querySelector(`.pdf-arc-item[data-arc-color="${color}"]`)?.classList.add("is-deleting");
    setTimeout(() => {
      if (captured) return this.removeMarkColor(color);
      this.markColors = this.markColors.filter((c) => c !== color);
      if (APP.pdfHighlightColor === color) APP.pdfHighlightColor = this.markColors[0];
      this.saveMarkColors();
      this.renderSelectionPopover();
      this.renderPdfContextMenu();
    }, 180);
  },

  // Pega uma cor da tela e já grifa com ela
  async pickMarkColor() {
    this.pickingColor = true; // a captura não pode desfazer o trecho guardado
    const hex = await ColorPicker.pick();
    this.pickingColor = false;
    if (hex) this.commitPendingHighlight(false, hex);
  },

  // Como na Lousa, a cor nova entra na barra e já é usada
  addMarkColor(button) {
    // Escrever na janela de cores desfaz a seleção do texto: até ela fechar, vale o trecho guardado
    this.pickingColor = true;
    const wait = setInterval(() => {
      if (ColorPicker.isOpen) return;
      clearInterval(wait);
      this.pickingColor = false;
    }, 200);
    ColorPicker.open({
      title: "Nova cor", initialHex: this.colorCfg(APP.pdfHighlightColor).swatch, anchorEl: button,
      onApply: (hex) => {
        if (!this.markColors.includes(hex)) this.markColors.push(hex);
        this.saveMarkColors();
        this.showArcColor(hex);
        this.renderPdfContextMenu();
        this.commitPendingHighlight(false, hex);
      }
    });
  }
});
