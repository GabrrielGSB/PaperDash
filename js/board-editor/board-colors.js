/**
 * Cores dos elementos da Lousa: o arco de cores acima da seleção.
 * Uma cor é uma chave de COLORS ("blue"...) ou um hex escolhido pela pessoa. A paleta (cores e ordem) fica nas
 * preferências da Lousa e vale para todos os elementos. Toque aplica, arrastar troca de lugar, segurar parado mostra o ×.
 * Aparecem 5 cores por vez: com mais do que isso, a roda do mouse ou os dois dedos no touchpad passam as outras.
 */
Object.assign(BoardEditor, {
  elementColors: ["blue", "green", "yellow", "rose"],
  _arcPress: null, // gesto em andamento numa cor
  _arcArmed: null, // cor mostrando o × de apagar
  _arcKey: null,   // elemento para o qual o arco está aberto

  _arcScroll: 0,   // quantas cores já passaram para a esquerda

  ARC_VISIBLE: 5,
  ARC: { step: 42, radius: 270, spread: 1.1, band: 40 }, // distância entre as cores, raio mínimo, abertura máxima (rad), espessura

  isHexColor(c) {
    return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
  },

  loadElementColors(saved) {
    if (!Array.isArray(saved)) return;
    this.elementColors = [...new Set(saved.filter(c => this.isHexColor(c) || (c !== "neutral" && Object.hasOwn(this.COLORS, c))))];
  },

  colorSwatch(color) {
    return this.isHexColor(color) ? color : (this.COLORS[color] || this.COLORS.neutral).swatch;
  },

  // Uma cor escolhida é o fundo exato; contorno e texto saem dela
  paletteFromHex(hex) {
    const int = parseInt(hex.slice(1), 16), rgb = [int >> 16, (int >> 8) & 255, int & 255];
    const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 140;
    const border = "#" + rgb.map(v => Math.round(light ? v * 0.7 : v + (255 - v) * 0.35).toString(16).padStart(2, "0")).join("");
    return { bg: hex, border, text: light ? "#0f172a" : "#f8fafc" };
  },

  /* ---------- cores do traço (menu circular, "Cor do traço") ---------- */

  strokeColors: ["ink", "blue", "red", "green", "amber"], // ids de STROKE_COLORS ou hex
  STROKE_COLORS_MAX: 10, // o que cabe na roda sem apertar os ícones
  _strokeArmed: null,

  loadStrokeColors(saved) {
    if (!Array.isArray(saved)) return;
    const known = saved.filter(c => this.isHexColor(c) || this.STROKE_COLORS.some(s => s.id === c));
    this.strokeColors = [...new Set(["ink", ...known])].slice(0, this.STROKE_COLORS_MAX);
  },

  // A cor mostrada é a mesma com que se desenha no tema atual, não uma amostra parecida
  strokeSwatch(id) {
    return this.resolveStrokeHex(id);
  },

  // Ícones de apagar e de adicionar, os mesmos na roda do traço e na do texto
  radialDeleteIcon: color => `<span class="board-radial-delete" style="--c:${color}"><svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg></span>`,
  radialAddIcon: `<span class="kanban-cover-btn is-custom board-radial-add"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg></span>`,

  strokeColorItems() {
    const full = this.strokeColors.length >= this.STROKE_COLORS_MAX;
    return [
      ...this.strokeColors.map(id => {
        const label = `Cor: ${this.STROKE_COLORS.find(c => c.id === id)?.label || id}`;
        // A preto/branco acompanha o tema e é a cor de quem não tem cor: essa fica
        return this._strokeArmed === id
          ? { id: `stroke-delete:${id}`, label: "Apagar esta cor", customIconHtml: this.radialDeleteIcon(this.strokeSwatch(id)) }
          : { id: `color:${id}`, label: id === "ink" ? label : `${label} · segure para apagar`, swatch: this.strokeSwatch(id), active: this.drawColorId === id };
      }),
      { id: "stroke-add", label: full ? `A roda já tem ${this.STROKE_COLORS_MAX} cores: apague uma antes` : "Adicionar uma cor", disabled: full, customIconHtml: this.radialAddIcon }
    ];
  },

  onStrokeColorItem(id) {
    if (id === "stroke-add") {
      this.pickColor({
        title: "Nova cor do traço",
        initialHex: this.isHexColor(this.drawColorId) ? this.drawColorId : "#6366f1",
        anchorEl: document.querySelector('#board-context-menu [data-item-id="stroke-add"]'),
        onApply: hex => {
          if (!this.strokeColors.includes(hex)) this.strokeColors.push(hex);
          this.savePrefs();
          this.setDrawColor(hex);
          this.renderSvgLayer(); // a ponta da seta nesta cor
          this.renderRadialMenu();
        }
      });
      return;
    }
    const color = id.slice("stroke-delete:".length);
    // O que já foi desenhado com ela não muda; quem estava desenhando com ela volta para a preto/branco
    this.strokeColors = this.strokeColors.filter(c => c !== color);
    this._strokeArmed = null;
    this.savePrefs();
    if (this.drawColorId === color) this.drawColorId = "ink";
    this.contextMenuHoverId = null;
    this.renderRadialMenu();
  },

  /* ---------- segurar uma cor numa roda ---------- */

  _radialHoldTimer: null,
  _radialHoldUntil: 0, // até quando ignorar o clique que vem ao soltar

  armRadialColor(id) {
    if (id.startsWith("tstyle:color:")) {
      this._textColorArmed = id.slice(13);
      this.contextMenuHoverId = `tstyle:delete:${this._textColorArmed}`;
    } else {
      this._strokeArmed = id.slice(6);
      this.contextMenuHoverId = `stroke-delete:${this._strokeArmed}`;
    }
    this._radialHoldUntil = Infinity;
    this.renderRadialMenu();
  },

  /* ---------- o elemento que recebe a cor ---------- */

  // Setas, traços e desenhos técnicos usam as cores de traço, que têm outros nomes para o amarelo e o rosa
  STROKE_COLOR_OF: { yellow: "amber", rose: "red" },

  getColorTarget() {
    const single = this.getSingleSelected();
    const item = single && this.findItem(single.kind, single.id);
    if (!item || this.editingNodeId) return null;
    const isNode = single.kind === "node";
    if (isNode && ["image", "cpp-group", "spice-symbol"].includes(item.type)) return null;
    const none = isNode ? "neutral" : "ink";
    return {
      key: `${single.kind}:${single.id}`, item, none,
      prop: isNode ? "color" : "colorId",
      of: color => (isNode ? color : this.STROKE_COLOR_OF[color] || color)
    };
  },

  applyElementColor(color) {
    const target = this.getColorTarget();
    if (!target) return;
    const { item, prop, none } = target, next = target.of(color);
    this.pushHistory();
    item[prop] = item[prop] === next ? none : next; // tocar na cor que já está em uso a tira
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  addElementColor(button) {
    const target = this.getColorTarget();
    if (!target) return;
    const current = target.item[target.prop];
    const onApply = hex => {
      if (!this.elementColors.includes(hex)) this.elementColors.push(hex);
      this.showArcColor(hex);
      this.savePrefs();
      const now = this.getColorTarget();
      if (now && now.item[now.prop] !== hex) this.applyElementColor(hex);
      else this.renderColorArc();
    };
    const initialHex = this.isHexColor(current) ? current : "#6366f1";
    this.pickColor({ title: "Nova cor", initialHex, anchorEl: button, onApply });
  },

  // O seletor de cores do app, que mora no módulo do Quadro
  pickColor({ title, initialHex, anchorEl, onApply }) {
    if (typeof KanbanBoard !== "undefined") {
      KanbanBoard.openColorPicker({ title, initialHex, anchorEl, onApply });
      return;
    }
    // Sem o módulo do Quadro baixado, usa o seletor do navegador
    const input = Object.assign(document.createElement("input"), { type: "color", value: initialHex });
    input.addEventListener("change", () => onApply(input.value.toLowerCase()), { once: true });
    input.click();
  },

  /* ---------- desenho ---------- */

  // Pontos do arco em volta de (0, 0), que fica no meio, na altura das pontas. O arco cresce com a quantidade, as cores não
  arcLayout(count, below = false) {
    const { step, radius, spread } = this.ARC;
    const r = Math.max(radius, (count - 1) * step / spread), half = (count - 1) * step / r / 2, dir = below ? 1 : -1;
    const at = t => { // t pode ser quebrado ou passar das pontas
      const a = t * step / r - half;
      return { x: r * Math.sin(a), y: dir * r * (Math.cos(a) - Math.cos(half)), ux: Math.sin(a), uy: dir * Math.cos(a) }; // u: para fora da curva
    };
    return { r, at, points: Array.from({ length: count }, (_, i) => at(i)), rise: r * (1 - Math.cos(half)), halfWidth: r * Math.sin(half) };
  },

  arcSlots() {
    return Math.min(this.elementColors.length, this.ARC_VISIBLE);
  },

  scrollArc(to) {
    this._arcScroll = Math.max(0, Math.min(this.elementColors.length - this.arcSlots(), to));
  },

  // Rola só o necessário para a cor aparecer
  showArcColor(color) {
    const i = this.elementColors.indexOf(color);
    if (i >= 0) this.scrollArc(Math.max(i - this.ARC_VISIBLE + 1, Math.min(i, this._arcScroll)));
  },

  onArcWheel(e) {
    if (this.elementColors.length <= this.ARC_VISIBLE) return; // sem o que rolar, a roda segue no zoom da Lousa
    e.preventDefault();
    e.stopPropagation();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const px = e.deltaMode === 1 ? delta * 33 : e.deltaMode === 2 ? delta * 100 : delta;
    this.disarmElementColor();
    this.moveArcBy(Math.max(-1, Math.min(1, px / 50)));
    clearTimeout(this._arcSnapTimer);
    this._arcSnapTimer = setTimeout(() => this.moveArcBy(0, true), 140);
  },

  // snap: assenta na cor inteira mais próxima
  moveArcBy(delta, snap = false) {
    this.scrollArc(snap ? Math.round(this._arcScroll) : this._arcScroll + delta);
    const arc = document.getElementById("board-color-arc");
    if (arc && !arc.hidden) this.placeArcItems(arc, this._arcPress?.mode === "drag" ? this._arcPress.el : null);
  },

  renderColorArc() {
    const arc = document.getElementById("board-color-arc");
    if (!arc || this._arcPress?.mode === "drag") return;
    const target = this.getColorTarget();
    arc.hidden = !target;
    if (!target) {
      this._arcKey = this._arcArmed = null;
      return;
    }
    const current = target.item[target.prop] || target.none, colors = this.elementColors;
    const custom = this.isHexColor(current) && !colors.includes(current) ? current : null;
    if (this._arcKey !== target.key) {
      this._arcArmed = null;
      this.showArcColor(colors.find(c => target.of(c) === current));
      arc.classList.remove("is-new");
      void arc.offsetWidth;
      arc.classList.add("is-new");
    }
    this._arcKey = target.key;
    this.scrollArc(this._arcScroll);
    const html = `
      <div class="glass"></div><svg aria-hidden="true"><path /></svg>
      ${colors.map((color, i) => {
        const swatch = this.colorSwatch(color), label = this.COLORS[color]?.label || color, active = target.of(color) === current;
        return `<div class="kanban-cover-swatch-wrap${this._arcArmed === color ? " is-armed" : ""}" data-arc-color="${color}">
          <button type="button" class="kanban-cover-btn${active ? " is-active" : ""}" style="background:${swatch}; border-color:${swatch};"
            title="${label}${active ? " (toque para tirar)" : ""} · arraste para mudar de lugar, segure para apagar" aria-label="${label}" aria-pressed="${active}"
            onpointerdown="BoardEditor.arcPressStart(event, ${i})" onpointermove="BoardEditor.arcPressMove(event)"
            onpointerup="BoardEditor.arcPressEnd(event)" onpointercancel="BoardEditor.arcPressEnd(event, true)"
            onclick="if (!event.detail) BoardEditor.applyElementColor(BoardEditor.elementColors[${i}])"></button>
          <button type="button" class="kanban-cover-delete" onclick="BoardEditor.deleteElementColor(${i})" title="Apagar cor" aria-label="Apagar cor ${label}" tabindex="${this._arcArmed === color ? 0 : -1}">
            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>`;
      }).join("")}
      <div class="kanban-cover-swatch-wrap">
        <button type="button" class="kanban-cover-btn is-custom${custom ? " is-active" : ""}" onclick="BoardEditor.addElementColor(this)" title="Adicionar uma cor" aria-label="Adicionar uma cor">
          <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M12 4v16m8-8H4"/></svg>
        </button>
      </div>`;

    // Mover o elemento passa por aqui a cada passo: refazer o arco igual só faria os pontinhos encolherem de novo
    if (arc.firstChild && this._arcHtml === html) return;
    this._arcHtml = html;
    arc.innerHTML = html;
    this.placeArcItems(arc); // já no lugar e no tamanho antes de aparecer, sem transição
  },

  // Arco e barrinha ficam empilhados acima do elemento (ou abaixo, se não couberem em cima). Tudo em px da tela
  placeColorArc(arc, { x, top, bottom, barHeight, width, height }) {
    const count = this.arcSlots() + 1, { band } = this.ARC, bar = barHeight ? barHeight + 8 : 0;
    const { rise, halfWidth } = this.arcLayout(count);
    const above = top - 12 - bar - band / 2, under = bottom + 12 + bar + band / 2;
    const fitsAbove = above - rise - band / 2 >= 8;
    const below = !fitsAbove && under + rise + band / 2 <= height - 8;
    const y = below ? under : Math.max(above, rise + band / 2 + 8);
    const side = halfWidth + band / 2 + 8;
    const cx = side * 2 > width ? width / 2 : Math.max(side, Math.min(width - side, x));

    arc.style.left = `${Math.round(cx)}px`;
    arc.style.top = `${Math.round(y)}px`;
    this._arcBelow = below;
    this.placeArcItems(arc);
    return { below, barTop: below ? bottom + 12 : y + band / 2 + 8 };
  },

  placeArcItems(arc, skip = null) {
    const slots = this.arcSlots(), scrolls = this.elementColors.length > slots;
    const { r, at, rise, halfWidth } = this.arcLayout(slots + 1, this._arcBelow);
    const a = at(scrolls ? -0.2 : 0), b = at(slots); // rolando, sobra um espaço na ponta para o sinal de "tem mais"
    // O contorno da faixa, para a borda e para recortar o vidro (que é uma caixa comum com desfoque)
    const w = this.ARC.band / 2, turn = this._arcBelow ? 0 : 1;
    const outline = (ox, oy) => {
      const edge = (p, side) => `${(p.x + p.ux * w * side + ox).toFixed(2)} ${(p.y + p.uy * w * side + oy).toFixed(2)}`;
      return `M ${edge(a, 1)} A ${r + w} ${r + w} 0 0 ${turn} ${edge(b, 1)} A ${w} ${w} 0 0 ${turn} ${edge(b, -1)} A ${r - w} ${r - w} 0 0 ${1 - turn} ${edge(a, -1)} A ${w} ${w} 0 0 ${turn} ${edge(a, 1)} Z`;
    };
    arc.querySelectorAll(":scope > svg path").forEach(path => path.setAttribute("d", outline(0, 0)));
    const glass = arc.querySelector(":scope > .glass"), left = halfWidth + w + 12, top = rise + w + 4;
    if (glass) glass.style.cssText = `left:${-left}px; top:${-top}px; width:${left * 2}px; height:${top * 2}px; clip-path:path("${outline(left, top)}");`;
    const order = this._arcPress?.order || this.elementColors;
    arc.querySelectorAll(":scope > .kanban-cover-swatch-wrap").forEach(el => {
      if (el === skip) return;
      let t = slots, out = 0;
      if (el.dataset.arcColor) {
        const i = order.indexOf(el.dataset.arcColor);
        if (i < 0) return;
        t = i - this._arcScroll;
        out = Math.max(0, -t, t - (slots - 1)); // quanto passou da janela: a primeira de fora vira um pontinho, as outras somem
        const inset = Math.min(1, out) * 0.5;
        t = t < 0 ? -inset : Math.min(t, slots - 1 + inset);
      }
      const p = at(t);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.scale = out ? String(1 - 0.7 * Math.min(1, out)) : "";
      el.style.opacity = out ? String(Math.max(0, out <= 1 ? 1 - 0.3 * out : 0.7 - (out - 1) * 2)) : "";
      el.classList.toggle("is-out", out > 0.5);
    });
  },

  /* ---------- tocar, arrastar e segurar ---------- */

  arcPressStart(e, index) {
    if (e.button !== 0 || this._arcPress) return;
    const el = e.currentTarget.parentElement, color = this.elementColors[index];
    if (this._arcArmed === color) {
      this.disarmElementColor();
      return;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { }
    const press = this._arcPress = { pointerId: e.pointerId, el, color, x: e.clientX, y: e.clientY, mode: "tap", order: null };
    press.timer = setTimeout(() => {
      press.mode = "armed";
      this._arcArmed = color;
      el.classList.add("is-armed");
    }, 500);
  },

  arcPressMove(e) {
    const press = this._arcPress;
    if (!press || press.pointerId !== e.pointerId) return;
    if (press.mode !== "drag") {
      if (press.mode !== "scroll" && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      clearTimeout(press.timer);
      // No toque, deslizar o dedo passa as cores; para trocar de lugar, segura antes de arrastar
      if (press.mode === "scroll" || (press.mode === "tap" && e.pointerType === "touch" && this.elementColors.length > this.ARC_VISIBLE)) {
        press.mode = "scroll";
        this.moveArcBy((press.x - e.clientX) / this.ARC.step);
        press.x = e.clientX;
        return;
      }
      this.disarmElementColor();
      this.moveArcBy(0, true);
      press.mode = "drag";
      press.order = [...this.elementColors];
      press.el.classList.add("is-dragging");
    }
    press.clientX = e.clientX;
    press.clientY = e.clientY;
    this.dragArcColor(press);
  },

  dragArcColor(press) {
    const arc = press.el.parentElement, box = arc.getBoundingClientRect(), x = press.clientX - box.left, y = press.clientY - box.top;
    press.el.style.left = `${x}px`;
    press.el.style.top = `${y}px`;
    const slots = this.arcLayout(this.arcSlots() + 1, this._arcBelow).points.slice(0, -1); // o último é o +
    const far = slots.map(p => Math.hypot(p.x - x, p.y - y)), slot = far.indexOf(Math.min(...far));
    const from = press.order.indexOf(press.color), to = Math.min(press.order.length - 1, slot + Math.round(this._arcScroll));
    if (to !== from) press.order.splice(to, 0, press.order.splice(from, 1)[0]);

    // Parada numa ponta com mais cores escondidas daquele lado, a faixa vai rolando sozinha
    const side = x <= slots[0].x ? -1 : x >= slots[slots.length - 1].x ? 1 : 0;
    const more = side < 0 ? this._arcScroll > 0 : this._arcScroll < this.elementColors.length - slots.length;
    clearTimeout(press.edge);
    if (side && more) press.edge = setTimeout(() => {
      this.moveArcBy(side, false);
      this.dragArcColor(press);
    }, 380);
    this.placeArcItems(arc, press.el);
  },

  arcPressEnd(e, cancelled = false) {
    const press = this._arcPress;
    if (!press || press.pointerId !== e.pointerId) return;
    clearTimeout(press.timer);
    clearTimeout(press.edge);
    this._arcPress = null;
    if (press.mode === "scroll") {
      this.moveArcBy(0, true);
    } else if (press.mode === "drag") {
      if (!cancelled) {
        this.elementColors = press.order;
        this.savePrefs();
      }
      press.el.classList.remove("is-dragging");
      this.placeArcItems(press.el.parentElement); // desliza até o lugar
      setTimeout(() => { if (!this._arcPress) this.renderContextBar(); }, 200);
    } else if (press.mode === "tap" && !cancelled) {
      this.applyElementColor(press.color);
    }
  },

  disarmElementColor() {
    this._arcArmed = null;
    document.querySelector("#board-color-arc .is-armed")?.classList.remove("is-armed");
  },

  // Tira da paleta; os elementos que já usam a cor continuam com ela
  deleteElementColor(index) {
    const color = this.elementColors[index];
    const el = document.querySelector(`#board-color-arc [data-arc-color="${color}"]`);
    this._arcArmed = null;
    el?.classList.add("is-deleting");
    setTimeout(() => {
      this.elementColors = this.elementColors.filter(c => c !== color);
      this.savePrefs();
      this.renderContextBar();
    }, 180);
  }
});

// Segurar uma cor da roda do traço ou da do texto por meio segundo mostra o × no lugar dela, como no arco
document.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !e.target.closest?.("#board-context-menu")) return;
  const id = e.target.closest("[data-item-id]")?.dataset.itemId || (e.target.closest(".pdf-radial-ring") && BoardEditor.contextMenuHoverId) || "";
  clearTimeout(BoardEditor._radialHoldTimer);
  if (id.startsWith("tstyle:color:") || (BoardEditor.contextMenuPage === "draw" && id.startsWith("color:") && id !== "color:ink")) {
    BoardEditor._radialHoldTimer = setTimeout(() => BoardEditor.armRadialColor(id), 500);
  }
}, true);
for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => {
  clearTimeout(BoardEditor._radialHoldTimer);
  if (BoardEditor._radialHoldUntil === Infinity) BoardEditor._radialHoldUntil = Date.now() + 80;
}, true);

// Tocar em qualquer outro lugar esconde o ×
window.addEventListener("pointerdown", e => {
  if (BoardEditor._arcArmed && !e.target.closest?.("#board-color-arc .is-armed")) BoardEditor.disarmElementColor();
}, true);
