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
  ARC_EJECT_DIST: 55, // distância fora da faixa do arco para apagar a cor ao soltar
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

  /* ---------- conta-gotas e recentes (ColorPicker, js/componentes/seletor-de-cor.js) ---------- */

  canDrop() { return typeof ColorPicker !== "undefined" && ColorPicker.canPick; },

  // As cores capturadas, da mais antiga para a mais nova, sem as que já são normais naquele menu (`normals`: cores em hex)
  capturedColors(normals = []) {
    if (typeof ColorPicker === "undefined") return [];
    const have = new Set(normals.map(c => String(c).toLowerCase()));
    return ColorPicker.captured().filter(c => !have.has(c.toLowerCase()));
  },

  forgetColor(hex) {
    this._capturedArmed = null;
    ColorPicker.forget(hex); // o evento "paperdash:cores" redesenha
  },

  /* ---------- nas rodas ---------- */

  RADIAL_MAX: 14, // acima disto os ícones se encostam
  _capturedArmed: null, // cor capturada mostrando o × numa roda

  // As capturadas de uma roda, de "draw" ou "text-style": as que cabem (as mais novas) e todas
  radialCaptured(page) {
    const text = page === "text-style";
    const normals = text ? this.textColors : this.strokeColors.map(id => this.strokeSwatch(id));
    const all = this.capturedColors(normals);
    // Além das normais: o +, o conta-gotas e, no texto, o tamanho e o "voltar ao normal"
    const room = Math.max(0, this.RADIAL_MAX - normals.length - (text ? 4 : 2));
    return { all, shown: room ? all.slice(-room) : [], hidden: all.length > room };
  },

  capturedItem(hex, active = false) {
    return this._capturedArmed === hex
      ? { id: `captured-delete:${hex}`, label: "Apagar esta cor", customIconHtml: this.radialDeleteIcon(hex) }
      : { id: `captured:${hex}`, label: `${hex} · segure para apagar`, swatch: hex, active };
  },

  // O item das rodas; sem a função no navegador, não existe
  dropperItems(id, hidden = false) {
    if (!this.canDrop()) return [];
    return [{ id, label: hidden ? "Conta-gotas · segure para as recentes" : "Conta-gotas", icon: `<g stroke-linecap="round" stroke-linejoin="round">${ColorPicker.DROPPER}</g>` }];
  },

  // Aplica a cor capturada (ou uma recente) a quem a roda coloria. Não entra na paleta da roda
  applyPickedColor(kind, hex) {
    if (kind === "text") {
      if (this._textSel) this.styleSelectedText({ color: hex });
    } else {
      this.setDrawColor(hex);
      this.renderSvgLayer(); // a ponta da seta nesta cor
    }
    if (this.radialOpened) this.renderRadialMenu();
  },

  // Chamada direto no clique, que o navegador exige. A roda do traço fecha; a do texto fica, para não perder o trecho marcado
  async pickRadialColor(kind) {
    if (!this.canDrop()) return;
    const board = this.board, capture = ColorPicker.pick();
    if (kind !== "text") this.closeRadialMenu();
    const hex = await capture;
    if (hex && this.board === board) this.applyPickedColor(kind, hex);
  },

  // Segurar o conta-gotas: a página das recentes
  openRecentColors(id) {
    this._recentFrom = this.contextMenuPage;
    this.contextMenuPage = "recent-colors";
    this.contextMenuHoverId = null;
    this._radialHoldUntil = Infinity;
    this.renderRadialMenu();
  },

  // A página das capturadas: todas, inclusive as que não couberam na roda
  recentColorItems() {
    const text = this._recentFrom === "text-style", current = text ? this.selectedTextStyle().color : this.drawColorId;
    return this.radialCaptured(this._recentFrom).all.map(hex => this.capturedItem(hex, hex === current));
  },

  /* ---------- no arco da cor do elemento ---------- */

  // O que vem depois das cores normais, na ordem: as capturadas, o + e o conta-gotas
  arcTail() {
    const captured = this.capturedColors(this.elementColors.map(c => this.colorSwatch(c)));
    return [...captured, "+", ...(this.canDrop() ? ["dropper"] : [])];
  },

  async pickElementColor() {
    const target = this.getColorTarget();
    if (!target || !this.canDrop()) return;
    const hex = await ColorPicker.pick(), now = this.getColorTarget();
    if (!hex || now?.key !== target.key) return;
    // Igual a uma cor normal: é ela que fica selecionada
    const color = this.elementColors.find(c => this.colorSwatch(c).toLowerCase() === hex.toLowerCase()) || hex;
    if (now.item[now.prop] !== now.of(color)) this.applyElementColor(color);
  },

  // Tocar usa a cor; segurar meio segundo mostra o ×; arrastar para fora do arco também apaga
  capturedPressStart(e, hex) {
    if (e.button !== 0 || this._capturedPress) return;
    const el = e.currentTarget.parentElement;
    if (this._arcArmed === hex) {
      this.deleteCapturedColor(hex, el);
      return;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { }
    const press = this._capturedPress = { pointerId: e.pointerId, el, hex, x: e.clientX, y: e.clientY, mode: "tap", eject: false };
    press.timer = setTimeout(() => {
      press.mode = "armed";
      this._arcArmed = hex;
      el.classList.add("is-armed");
    }, 500);
  },

  capturedPressMove(e) {
    const press = this._capturedPress;
    if (!press || press.pointerId !== e.pointerId) return;
    if (press.mode !== "drag") {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      clearTimeout(press.timer);
      this.disarmElementColor();
      press.mode = "drag";
      press.el.classList.add("is-dragging");
    }
    const arc = press.el.parentElement, box = arc.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    press.el.style.left = `${x}px`;
    press.el.style.top = `${y}px`;
    press.eject = this.arcDistFromBand(x, y) > this.ARC_EJECT_DIST;
    press.el.classList.toggle("is-ejecting", press.eject);
  },

  capturedPressEnd(e, cancelled = false) {
    const press = this._capturedPress;
    if (!press || (e.pointerId !== undefined && press.pointerId !== e.pointerId)) return;
    clearTimeout(press.timer);
    this._capturedPress = null;
    if (press.mode === "drag") {
      press.el.classList.remove("is-dragging", "is-ejecting");
      if (!cancelled && press.eject) this.deleteCapturedColor(press.hex, press.el);
      else this.placeArcItems(press.el.parentElement);
    } else if (press.mode === "tap" && !cancelled && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) {
      this.applyElementColor(press.hex);
    }
  },

  deleteCapturedColor(hex, el) {
    this._arcArmed = null;
    el?.classList.add("is-deleting");
    setTimeout(() => this.forgetColor(hex), 180);
  },

  capturedKey(e, hex) {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    e.stopPropagation(); // o Delete da Lousa apagaria o elemento
    this.forgetColor(hex);
  },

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
      ...this.radialCaptured("draw").shown.map(hex => this.capturedItem(hex, this.drawColorId === hex)),
      { id: "stroke-add", label: full ? `A roda já tem ${this.STROKE_COLORS_MAX} cores: apague uma antes` : "Adicionar uma cor", disabled: full, customIconHtml: this.radialAddIcon },
      ...this.dropperItems("stroke-dropper", this.radialCaptured("draw").hidden)
    ];
  },

  onStrokeColorItem(id) {
    if (id === "stroke-add") {
      ColorPicker.open({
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
    if (id.startsWith("captured:")) {
      this._capturedArmed = id.slice(9);
      this.contextMenuHoverId = `captured-delete:${this._capturedArmed}`;
    } else if (id.startsWith("tstyle:color:")) {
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
    if (!item || this.editingNodeId || this.isLocked(item)) return null;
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
    const clearing = item[prop] === next || next === none;
    this.pushHistory();
    item[prop] = clearing ? none : next; // tocar na cor que já está em uso a tira
    if (clearing) delete item.colorTheme;
    else item.colorTheme = this.currentColorTheme();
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
    ColorPicker.open({ title: "Nova cor", initialHex, anchorEl: button, onApply });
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

  arcTailHTML(color, target, current, custom) {
    const svg = (d, width) => `<svg fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    if (color === "+") return `<button type="button" class="kanban-cover-btn is-custom${custom && !this.capturedColors().includes(custom) ? " is-active" : ""}" onclick="BoardEditor.addElementColor(this)" title="Adicionar uma cor" aria-label="Adicionar uma cor">${svg('<path d="M12 4v16m8-8H4"/>', 2.4)}</button>`;
    if (color === "dropper") return `<button type="button" class="kanban-cover-btn is-custom" onclick="BoardEditor.pickElementColor()" title="Conta-gotas: pegar uma cor da tela" aria-label="Conta-gotas: pegar uma cor da tela">${svg(ColorPicker.DROPPER, 1.9)}</button>`;
    const active = target.of(color) === current;
    return `<button type="button" class="kanban-cover-btn${active ? " is-active" : ""}" style="background-color:${color};" title="${color} · botão direito para editar ou excluir, segure ou jogue fora para apagar" aria-label="Cor ${color}" aria-pressed="${active}"
        onpointerdown="BoardEditor.capturedPressStart(event, '${color}')" onpointermove="BoardEditor.capturedPressMove(event)"
        onpointerup="BoardEditor.capturedPressEnd(event)" onpointercancel="BoardEditor.capturedPressEnd(event, true)"
        oncontextmenu="BoardEditor.openArcColorMenu(event, { kind: 'captured', hex: '${color}' })"
        onkeydown="BoardEditor.capturedKey(event, '${color}')" onclick="if (!event.detail) BoardEditor.applyElementColor('${color}')"></button>`;
  },

  renderColorArc() {
    const arc = document.getElementById("board-color-arc");
    if (!arc || this._arcPress?.mode === "drag" || this._capturedPress?.mode === "drag") return;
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
      <svg aria-hidden="true"><path class="lip" /></svg><div class="glass"></div>
      <svg aria-hidden="true"><clipPath id="board-arc-clip"><path /></clipPath><g clip-path="url(#board-arc-clip)"><path class="shade" /></g></svg>
      ${colors.map((color, i) => {
        const swatch = this.colorSwatch(color), label = this.COLORS[color]?.label || color, active = target.of(color) === current;
        return `<div class="kanban-cover-swatch-wrap${this._arcArmed === color ? " is-armed" : ""}" data-arc-color="${color}">
          <button type="button" class="kanban-cover-btn${active ? " is-active" : ""}" style="background-color:${swatch};"
            title="${label}${active ? " (toque para tirar)" : ""} · botão direito para editar ou excluir, arraste para reordenar ou jogar fora" aria-label="${label}" aria-pressed="${active}"
            onpointerdown="BoardEditor.arcPressStart(event, ${i})" onpointermove="BoardEditor.arcPressMove(event)"
            onpointerup="BoardEditor.arcPressEnd(event)" onpointercancel="BoardEditor.arcPressEnd(event, true)"
            oncontextmenu="BoardEditor.openArcColorMenu(event, { kind: 'element', color: '${color}' })"
            onkeydown="BoardEditor.arcColorKey(event, ${i})"
            onclick="if (!event.detail) BoardEditor.applyElementColor(BoardEditor.elementColors[${i}])"></button>
        </div>`;
      }).join("")}
      ${this.arcTail().map((color, i) => `<div class="kanban-cover-swatch-wrap${this._arcArmed === color ? " is-armed" : ""}" data-arc-at="${i}">${this.arcTailHTML(color, target, current, custom)}</div>`).join("")}`;

    // Mover o elemento passa por aqui a cada passo: refazer o arco igual só faria os pontinhos encolherem de novo
    if (arc.firstChild && this._arcHtml === html) return;
    this._arcHtml = html;
    arc.innerHTML = html;
    this.placeArcItems(arc); // já no lugar e no tamanho antes de aparecer, sem transição
  },

  // Arco e barrinha ficam empilhados acima do elemento (ou abaixo, se não couberem em cima). Tudo em px da tela
  placeColorArc(arc, { x, top, bottom, barHeight, width, height }) {
    const count = this.arcSlots() + this.arcTail().length, { band } = this.ARC, bar = barHeight ? barHeight + 8 : 0;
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

  arcDistFromBand(x, y) {
    const points = this.arcLayout(this.arcSlots() + this.arcTail().length, this._arcBelow).points;
    return Math.min(...points.map(p => Math.hypot(p.x - x, p.y - y)));
  },

  placeArcItems(arc, skip = null) {
    const order = this._arcPress?.visOrder || this._arcPress?.order || this.elementColors;
    const slots = Math.min(order.length, this.ARC_VISIBLE), scrolls = order.length > slots, tail = this.arcTail().length;
    const scroll = Math.max(0, Math.min(order.length - slots, this._arcScroll));
    const { r, at, rise, halfWidth } = this.arcLayout(slots + tail, this._arcBelow);
    const a = at(scrolls ? -0.2 : 0), b = at(slots + tail - 1); // rolando, sobra um espaço na ponta para o sinal de "tem mais"
    // O contorno da faixa, para a borda e para recortar o vidro (que é uma caixa comum com desfoque)
    const w = this.ARC.band / 2, turn = this._arcBelow ? 0 : 1;
    const outline = (ox, oy) => {
      const edge = (p, side) => `${(p.x + p.ux * w * side + ox).toFixed(2)} ${(p.y + p.uy * w * side + oy).toFixed(2)}`;
      return `M ${edge(a, 1)} A ${r + w} ${r + w} 0 0 ${turn} ${edge(b, 1)} A ${w} ${w} 0 0 ${turn} ${edge(b, -1)} A ${r - w} ${r - w} 0 0 ${1 - turn} ${edge(a, -1)} A ${w} ${w} 0 0 ${turn} ${edge(a, 1)} Z`;
    };
    arc.querySelectorAll(":scope > svg path").forEach(path => path.setAttribute("d", outline(0, 0)));
    const glass = arc.querySelector(":scope > .glass"), left = halfWidth + w + 12, top = rise + w + 4;
    if (glass) glass.style.cssText = `left:${-left}px; top:${-top}px; width:${left * 2}px; height:${top * 2}px; clip-path:path("${outline(left, top)}");`;
    arc.querySelectorAll(":scope > .kanban-cover-swatch-wrap").forEach(el => {
      if (el === skip) return;
      let t = slots + Number(el.dataset.arcAt || 0), out = 0;
      if (el.dataset.arcColor) {
        const i = order.indexOf(el.dataset.arcColor);
        if (i < 0) return;
        t = i - scroll;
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
      this.deleteElementColor(index);
      return;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { }
    const press = this._arcPress = { pointerId: e.pointerId, el, color, x: e.clientX, y: e.clientY, mode: "tap", order: null, visOrder: null, eject: false };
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
    const eject = this.arcDistFromBand(x, y) > this.ARC_EJECT_DIST;
    press.eject = eject;
    press.el.classList.toggle("is-ejecting", eject);
    clearTimeout(press.edge);
    if (eject) {
      press.visOrder = press.order.filter(c => c !== press.color);
    } else {
      press.visOrder = null;
      const slots = this.arcLayout(this.arcSlots() + this.arcTail().length, this._arcBelow).points.slice(0, this.arcSlots());
      const far = slots.map(p => Math.hypot(p.x - x, p.y - y)), slot = far.indexOf(Math.min(...far));
      const from = press.order.indexOf(press.color), to = Math.min(press.order.length - 1, slot + Math.round(this._arcScroll));
      if (to !== from) press.order.splice(to, 0, press.order.splice(from, 1)[0]);

      // Parada numa ponta com mais cores escondidas daquele lado, a faixa vai rolando sozinha
      const side = x <= slots[0].x ? -1 : x >= slots[slots.length - 1].x ? 1 : 0;
      const more = side < 0 ? this._arcScroll > 0 : this._arcScroll < this.elementColors.length - slots.length;
      if (side && more) press.edge = setTimeout(() => {
        this.moveArcBy(side, false);
        this.dragArcColor(press);
      }, 380);
    }
    this.placeArcItems(arc, press.el);
  },

  arcPressEnd(e, cancelled = false) {
    const press = this._arcPress;
    if (!press || (e.pointerId !== undefined && press.pointerId !== e.pointerId)) return;
    clearTimeout(press.timer);
    clearTimeout(press.edge);
    this._arcPress = null;
    if (press.mode === "scroll") {
      this.moveArcBy(0, true);
    } else if (press.mode === "drag") {
      press.el.classList.remove("is-dragging", "is-ejecting");
      if (!cancelled && press.eject) {
        this.deleteElementColor(this.elementColors.indexOf(press.color));
        return;
      }
      if (!cancelled) {
        this.elementColors = press.order;
        this.savePrefs();
      }
      this.placeArcItems(press.el.parentElement); // desliza até o lugar
      setTimeout(() => { if (!this._arcPress) this.renderContextBar(); }, 200);
    } else if (press.mode === "tap" && !cancelled) {
      this.applyElementColor(press.color);
    }
  },

  arcColorKey(e, index) {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    e.stopPropagation(); // o Delete da Lousa apagaria o elemento
    this.deleteElementColor(index);
  },

  disarmElementColor() {
    this._arcArmed = null;
    document.querySelector("#board-color-arc .is-armed")?.classList.remove("is-armed");
  },

  // Tira da paleta; os elementos que já usam a cor continuam com ela
  deleteElementColor(index) {
    if (index < 0 || index >= this.elementColors.length) return;
    const color = this.elementColors[index];
    const el = document.querySelector(`#board-color-arc [data-arc-color="${color}"]`);
    this._arcArmed = null;
    el?.classList.add("is-deleting");
    setTimeout(() => {
      this.elementColors = this.elementColors.filter(c => c !== color);
      this.savePrefs();
      this.renderContextBar();
    }, 180);
  },

  /* ---------- menu do botão direito numa cor do arco (editar / excluir) ---------- */

  _arcMenuColor: null,

  openArcColorMenu(e, target) {
    e.preventDefault();
    e.stopPropagation();
    this.disarmElementColor();
    this._arcMenuColor = { ...target, anchorEl: e.currentTarget };
    this.openRadialMenuAt(e.clientX, e.clientY, "arc-color");
  },

  arcColorMenuItems() {
    return [
      { id: "arc-color:edit", label: "Editar cor", icon: '<g stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></g>' },
      { id: "arc-color:delete", label: "Excluir cor", icon: '<g stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M6 6l12 12"/></g>' }
    ];
  },

  runArcColorMenuAction(action) {
    const info = this._arcMenuColor;
    this.closeRadialMenu();
    if (!info) return;
    if (action === "delete") {
      if (info.kind === "captured") this.deleteCapturedColor(info.hex, info.anchorEl?.parentElement);
      else this.deleteElementColor(this.elementColors.indexOf(info.color));
    } else if (action === "edit") {
      this.editArcColor(info);
    }
  },

  editArcColor(info) {
    const initialHex = info.kind === "captured" ? info.hex : this.colorSwatch(info.color);
    ColorPicker.open({
      title: "Editar cor",
      initialHex,
      anchorEl: info.anchorEl,
      onApply: (hex) => {
        if (!this.isHexColor(hex)) return;
        const norm = hex.toLowerCase();
        const now = this.getColorTarget();
        if (info.kind === "captured") {
          if (!this.elementColors.some(c => c.toLowerCase() === norm)) this.elementColors.push(hex);
          this.showArcColor(hex);
          this.savePrefs();
          if (now && String(now.item[now.prop] || "").toLowerCase() === info.hex.toLowerCase() && String(now.item[now.prop] || "").toLowerCase() !== norm) {
            this.applyElementColor(hex);
          } else {
            this.renderColorArc();
          }
          return;
        }
        const idx = this.elementColors.indexOf(info.color);
        if (idx < 0) return;
        const other = this.elementColors.findIndex((c, i) => i !== idx && c.toLowerCase() === norm);
        this.elementColors[idx] = hex;
        if (other >= 0) this.elementColors.splice(other, 1);
        this.savePrefs();
        const oldVal = now && now.of(info.color);
        if (now && now.item[now.prop] === oldVal && now.of(hex) !== oldVal) this.applyElementColor(hex);
        else this.renderColorArc();
      }
    });
  }
});

// Segurar uma cor da roda do traço ou da do texto por meio segundo mostra o × no lugar dela, como no arco
document.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !e.target.closest?.("#board-context-menu")) return;
  const id = e.target.closest("[data-item-id]")?.dataset.itemId || (e.target.closest(".pdf-radial-ring") && BoardEditor.contextMenuHoverId) || "";
  clearTimeout(BoardEditor._radialHoldTimer);
  if (id.startsWith("captured:") || id.startsWith("tstyle:color:") || (BoardEditor.contextMenuPage === "draw" && id.startsWith("color:") && id !== "color:ink")) {
    BoardEditor._radialHoldTimer = setTimeout(() => BoardEditor.armRadialColor(id), 500);
  } else if ((id === "stroke-dropper" || id === "tstyle:dropper") && BoardEditor.radialCaptured(id === "tstyle:dropper" ? "text-style" : "draw").hidden) {
    BoardEditor._radialHoldTimer = setTimeout(() => BoardEditor.openRecentColors(id), 500);
  }
}, true);
for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => {
  clearTimeout(BoardEditor._radialHoldTimer);
  if (BoardEditor._radialHoldUntil === Infinity) BoardEditor._radialHoldUntil = Date.now() + 80;
}, true);

// Delete apaga a cor capturada com o foco na roda; Esc desarma o × ou cancela o arraste no arco
window.addEventListener?.("keydown", e => {
  if (e.key === "Escape" && (BoardEditor._arcArmed || BoardEditor._capturedArmed || BoardEditor._arcPress?.mode === "drag" || BoardEditor._capturedPress?.mode === "drag")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (BoardEditor._arcPress?.mode === "drag") BoardEditor.arcPressEnd({ pointerId: BoardEditor._arcPress.pointerId }, true);
    if (BoardEditor._capturedPress?.mode === "drag") BoardEditor.capturedPressEnd({ pointerId: BoardEditor._capturedPress.pointerId }, true);
    BoardEditor.disarmElementColor();
    if (BoardEditor._capturedArmed) { BoardEditor._capturedArmed = null; BoardEditor.renderRadialMenu(); }
    return;
  }
  const id = (e.key === "Delete" || e.key === "Backspace") && document.activeElement?.closest?.("#board-context-menu [data-item-id]")?.dataset.itemId;
  if (!id || !id.startsWith("captured:")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  BoardEditor.forgetColor(id.slice(9));
}, true);

// Tocar em qualquer outro lugar esconde o ×
window.addEventListener("pointerdown", e => {
  if (BoardEditor._arcArmed && !e.target.closest?.("#board-color-arc .is-armed")) BoardEditor.disarmElementColor();
}, true);

// Uma cor foi capturada: o arco e a roda abertos mostram as recentes novas
window.addEventListener?.("paperdash:cores", () => {
  if (APP.activeTab !== "lousa" || !BoardEditor.board) return;
  BoardEditor.renderColorArc();
  BoardEditor.positionContextBar();
  if (BoardEditor.radialOpened) BoardEditor.renderRadialMenu();
});
