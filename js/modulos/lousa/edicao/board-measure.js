/**
 * Medidas: com Alt segurado, as distâncias do que está selecionado. Um elemento (ou grupo): até o vizinho mais próximo de cada
 * lado e, estando sobre outro elemento, até as bordas dele; com o ponteiro sobre outro, até esse. Dois: de um ao outro.
 * Quais aparecem (horizontal, vertical, diagonal) é escolhido nas configurações (measureShow).
 * O desenho sai junto com as alças (paintOverlay), então acompanha o arraste sozinho; enquanto aparece, as guias somem.
 */
Object.assign(BoardEditor, {
  measureShow: { h: true, v: true, d: false },
  MEASURE_AXES: [
    ["h", "Horizontal", '<path d="M3 5v14M21 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/>'],
    ["v", "Vertical", '<path d="M5 3h14M5 21h14M12 7v10M9 10l3-3 3 3M9 14l3 3 3-3"/>'],
    ["d", "Diagonal", '<path d="M6 18L18 6M6 12v6h6M12 6h6v6"/>']
  ],
  _measure: null, // com Alt segurado: { hover: "tipo:id" do elemento sob o ponteiro, ou null }

  loadMeasureShow(saved) {
    for (const [axis] of this.MEASURE_AXES) if (typeof saved?.[axis] === "boolean") this.measureShow = { ...this.measureShow, [axis]: saved[axis] };
  },

  toggleMeasureAxis(axis) {
    this.measureShow = { ...this.measureShow, [axis]: !this.measureShow[axis] };
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
    if (typeof renderAppSettingsOptions === "function" && document.getElementById("app-board-measure")) renderAppSettingsOptions();
  },

  // A fileira das três opções, igual no menu da Lousa e nas Configurações do app
  measureOptionsHTML(id = "board-measure-options") {
    return `<div class="board-measure-options" id="${id}" role="group" aria-label="Medidas ao segurar Alt">
      <b>Medidas ao segurar Alt</b>
      <span>Escolha as distâncias que aparecem.</span>
      <div>${this.MEASURE_AXES.map(([axis, label, icon]) => `
        <button type="button" data-measure="${axis}" aria-pressed="${this.measureShow[axis]}" onclick="BoardEditor.toggleMeasureAxis('${axis}')">
          <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}
        </button>`).join("")}
      </div>
    </div>`;
  },

  /* ---------- ligar e desligar ---------- */

  startMeasure() {
    if (this._measure || !this.board || !this.selectedItems.length || this.editingNodeId || this.radialOpened) return false;
    this._measure = { hover: null };
    document.body?.classList.add("board-measuring"); // as barras da seleção saem da frente
    const guides = document.getElementById("board-guides-overlay");
    if (guides) guides.innerHTML = "";
    this.paintOverlay();
    return true;
  },

  stopMeasure() {
    if (!this._measure) return;
    this._measure = null;
    document.body?.classList.remove("board-measuring");
    this.paintOverlay();
  },

  hoverMeasure(target) {
    if (!this._measure) return;
    const el = target?.closest?.("[data-node-id], [data-arrow-id], [data-stroke-id], [data-cad-id]"), data = el?.dataset;
    const found = data && [["node", data.nodeId], ["arrow", data.arrowId], ["stroke", data.strokeId], ["cad", data.cadId]].find(([, id]) => id);
    const hover = found && !this.isItemSelected(found[0], found[1]) ? `${found[0]}:${found[1]}` : null;
    if (hover === this._measure.hover) return;
    this._measure.hover = hover;
    this.paintOverlay();
  },

  /* ---------- a conta ---------- */

  unionBox(boxes) {
    return boxes.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
  },

  // Uma linha de medida: só existe se houver distância
  measureLine(out, axis, x1, y1, x2, y2) {
    const value = Math.hypot(x2 - x1, y2 - y1);
    if (value >= 0.5 && this.measureShow[axis]) out.push({ axis, x1, y1, x2, y2, value: Math.round(value) });
  },

  boxContains(a, b) { return a.minX <= b.minX && a.minY <= b.minY && a.maxX >= b.maxX && a.maxY >= b.maxY; },

  // De uma caixa às bordas da que a envolve
  measureInside(out, inner, outer, sides = ["left", "right", "top", "bottom"]) {
    const cx = (inner.minX + inner.maxX) / 2, cy = (inner.minY + inner.maxY) / 2;
    if (sides.includes("left")) this.measureLine(out, "h", outer.minX, cy, inner.minX, cy);
    if (sides.includes("right")) this.measureLine(out, "h", inner.maxX, cy, outer.maxX, cy);
    if (sides.includes("top")) this.measureLine(out, "v", cx, outer.minY, cx, inner.minY);
    if (sides.includes("bottom")) this.measureLine(out, "v", cx, inner.maxY, cx, outer.maxY);
  },

  // Entre duas caixas: os vãos. Com vão nos dois eixos, um triângulo entre os cantos mais próximos, e a diagonal é a hipotenusa
  measurePair(out, a, b) {
    if (this.boxContains(a, b)) return this.measureInside(out, b, a);
    if (this.boxContains(b, a)) return this.measureInside(out, a, b);
    const middle = (lo, hi) => (Math.max(a[lo], b[lo]) + Math.min(a[hi], b[hi])) / 2;
    const [left, right] = a.minX <= b.minX ? [a, b] : [b, a], [top, bottom] = a.minY <= b.minY ? [a, b] : [b, a];
    const dx = right.minX - left.maxX, dy = bottom.minY - top.maxY;
    if (dx > 0 && dy > 0) {
      const x1 = left.maxX, y1 = left === top ? left.maxY : left.minY, x2 = right.minX, y2 = left === top ? right.minY : right.maxY;
      this.measureLine(out, "h", x1, y1, x2, y1);
      this.measureLine(out, "v", x2, Math.min(y1, y2), x2, Math.max(y1, y2));
      this.measureLine(out, "d", x1, y1, x2, y2);
    } else if (dx > 0) {
      const y = middle("minY", "maxY");
      this.measureLine(out, "h", left.maxX, y, right.minX, y);
    } else if (dy > 0) {
      const x = middle("minX", "maxX");
      this.measureLine(out, "v", x, top.maxY, x, bottom.minY);
    }
  },

  // { lines: [{ axis, x1, y1, x2, y2, value }], targets: [{ box, fill }] }
  measures() {
    const lines = [], targets = [], empty = { lines, targets };
    if (!this.board || !this.selectedItems.length) return empty;
    // Um grupo conta como um só
    const units = new Map(), picked = new Set();
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id), box = item && this.getElementBox(sel.kind, item);
      if (!box) continue;
      picked.add(item);
      const key = item.groupId || `${sel.kind}:${sel.id}`;
      units.set(key, units.has(key) ? this.unionBox([units.get(key), box]) : box);
    }
    if (!units.size) return empty;
    const [hoverKind, hoverId] = (this._measure?.hover || ":").split(/:(.*)/s);
    const hovered = hoverId && this.findItem(hoverKind, hoverId), hoverBox = hovered && !this.isHidden(hovered) && this.getElementBox(hoverKind, hovered);
    const subject = this.unionBox([...units.values()]);
    if (hoverBox) {
      targets.push({ box: hoverBox, fill: true });
      this.measurePair(lines, subject, hoverBox);
      return { lines, targets };
    }
    if (units.size === 2) {
      const [a, b] = units.values();
      targets.push({ box: b, fill: true });
      this.measurePair(lines, a, b);
      return { lines, targets };
    }

    const others = [];
    for (const kind of ["node", "arrow", "stroke", "cad"]) {
      for (const e of this.listIndex(kind).entries) {
        if (picked.has(e.item) || e.x0 !== e.x0 || this.isHidden(e.item)) continue;
        others.push({ kind, item: e.item, box: { minX: e.x0, minY: e.y0, maxX: e.x1, maxY: e.y1 } });
      }
    }
    // Sobre qual está: o menor bloco que o envolve
    const area = b => (b.maxX - b.minX) * (b.maxY - b.minY);
    const host = others.filter(o => o.kind === "node" && this.boxContains(o.box, subject)).sort((a, b) => area(a.box) - area(b.box))[0]?.box;

    const sides = {
      left: { axis: "h", gap: o => subject.minX - o.maxX },
      right: { axis: "h", gap: o => o.minX - subject.maxX },
      top: { axis: "v", gap: o => subject.minY - o.maxY },
      bottom: { axis: "v", gap: o => o.minY - subject.maxY }
    };
    for (const [side, { axis, gap }] of Object.entries(sides)) {
      const [lo, hi] = axis === "h" ? ["minY", "maxY"] : ["minX", "maxX"];
      let best = null;
      for (const { box } of others) {
        const d = gap(box);
        if (d < 0 || box[lo] >= subject[hi] || box[hi] <= subject[lo] || (host && !this.boxContains(host, box))) continue;
        if (!best || d < best.d) best = { box, d };
      }
      if (!best || !this.measureShow[axis]) continue;
      targets.push({ box: best.box, fill: false });
      // Sai do meio do lado do selecionado; se o vizinho não chega até ali, uma extensão vai da borda dele à ponta
      const at = (subject[lo] + subject[hi]) / 2, edge = Math.max(best.box[lo], Math.min(best.box[hi], at)), before = lines.length;
      if (side === "left") this.measureLine(lines, "h", best.box.maxX, at, subject.minX, at);
      if (side === "right") this.measureLine(lines, "h", subject.maxX, at, best.box.minX, at);
      if (side === "top") this.measureLine(lines, "v", at, best.box.maxY, at, subject.minY);
      if (side === "bottom") this.measureLine(lines, "v", at, subject.maxY, at, best.box.minY);
      if (lines.length > before && edge !== at) {
        const face = best.box[{ left: "maxX", right: "minX", top: "maxY", bottom: "minY" }[side]];
        lines[before].extension = axis === "h" ? [face, edge, face, at] : [edge, face, at, face];
      }
    }
    if (host) {
      targets.push({ box: host, fill: true });
      this.measureInside(lines, subject, host);
    }
    return { lines, targets };
  },

  /* ---------- o desenho ---------- */

  // Onde fica cada rótulo (px: um px de tela). Curta a linha, vai para o lado; em cima de outro, anda pela própria linha
  measureLabels(lines, px) {
    const placed = [], cover = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
    for (const line of [...lines].sort((a, b) => (a.axis === "d") - (b.axis === "d"))) {
      const { axis, x1, y1, x2, y2, value } = line, len = Math.hypot(x2 - x1, y2 - y1);
      const label = { line, x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: (String(value).length * 6.6 + 10) * px, h: 16 * px };
      if (axis === "h" && len < label.w + 8 * px) label.y -= label.h / 2 + 6 * px;
      if (axis === "v" && len < label.h + 8 * px) label.x += label.w / 2 + 6 * px;
      const at = { x: label.x, y: label.y }, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      for (let step = 1; step <= 8 && placed.some(p => cover(p, label)); step++) {
        const far = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 18 * px;
        label.x = at.x + ux * far;
        label.y = at.y + uy * far;
      }
      placed.push(label);
    }
    return placed;
  },

  measureHTML() {
    if (!this._measure) return "";
    const { lines, targets } = this.measures(), px = 1 / (this.board.viewport?.zoom || 1);
    const dark = this.isDarkMode() || !!this.isChalkboard?.();
    const boxes = targets.map(({ box: b, fill }) => `<rect class="board-measure-target${fill ? " is-filled" : ""}" x="${b.minX}" y="${b.minY}" width="${b.maxX - b.minX}" height="${b.maxY - b.minY}" stroke-width="${px}" />`).join("");
    const drawn = lines.map(({ axis, x1, y1, x2, y2, extension: e }) => {
      const len = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / len * 4 * px, ny = (x2 - x1) / len * 4 * px;
      const path = `M${x1} ${y1}L${x2} ${y2}`, caps = `M${x1 - nx} ${y1 - ny}L${x1 + nx} ${y1 + ny}M${x2 - nx} ${y2 - ny}L${x2 + nx} ${y2 + ny}`;
      const reach = e ? `<path class="board-measure-extension" d="M${e[0]} ${e[1]}L${e[2]} ${e[3]}" stroke-width="${px}" stroke-dasharray="${2 * px} ${3 * px}" />` : "";
      return `<g class="board-measure-line" data-axis="${axis}">${reach}
        <path class="board-measure-halo" d="${path}${caps}" stroke-width="${3 * px}" />
        <path d="${path}" stroke-width="${px}"${axis === "d" ? ` stroke-dasharray="${5 * px} ${4 * px}"` : ""} /><path d="${caps}" stroke-width="${px}" />
      </g>`;
    }).join("");
    const labels = this.measureLabels(lines, px).map(({ line, x, y, w, h }) => `<g class="board-measure-label">
        <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${4 * px}" />
        <text x="${x}" y="${y}" font-size="${11 * px}" text-anchor="middle" dominant-baseline="central">${line.value}</text>
      </g>`).join("");
    return `<g class="board-measure${dark ? " is-dark" : ""}" pointer-events="none">${boxes}${drawn}${labels}</g>`;
  }
});

// Alt segurado mostra as medidas; soltar (ou sair da janela) esconde
window.addEventListener?.("keydown", (e) => {
  if (e.key !== "Alt" || APP.activeTab !== "lousa") return;
  const tag = (document.activeElement?.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
  if (BoardEditor.startMeasure() || BoardEditor._measure) e.preventDefault(); // sem isso, o Alt iria para o menu do navegador
});
window.addEventListener?.("keyup", (e) => {
  if (e.key !== "Alt" || !BoardEditor._measure) return;
  e.preventDefault();
  BoardEditor.stopMeasure();
});
window.addEventListener?.("blur", () => BoardEditor.stopMeasure());
window.addEventListener?.("pointermove", (e) => {
  if (!BoardEditor._measure) return;
  if (!e.altKey) BoardEditor.stopMeasure(); // o Alt foi solto fora da janela
  else BoardEditor.hoverMeasure(e.target);
}, true);
