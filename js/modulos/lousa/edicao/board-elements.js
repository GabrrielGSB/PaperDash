/**
 * Efeito 3D das formas geométricas (`effect3d` no bloco) e a janela "Elementos" das configurações da Lousa: como os elementos nascem.
 * O que se escolhe na janela vale só para os que forem colocados daqui em diante; os que já estão na Lousa ficam como estão.
 */
Object.assign(BoardEditor, {
  elementBorder: true, // contorno nos elementos novos

  elementEffect3d: false, // efeito 3D nas formas novas

  // Aplica o padrão a um bloco recém-criado (chamado por addPaletteElement)
  applyElementDefaults(node) {
    if (!this.elementBorder && (this.isGeometricShapeNode(node) || node.type === "postit" || node.type === "text")) node.noBorder = true;
    if (this.elementEffect3d && this.isGeometricShapeNode(node) && !this.isSolidNode(node)) node.effect3d = true;
    return node;
  },

  // option: "elementBorder" ou "elementEffect3d"
  toggleElementOption(button, option) {
    this[option] = !this[option];
    button.setAttribute("aria-checked", String(this[option]));
    this.savePrefs();
  },

  /* ---------- efeito 3D ---------- */

  DEPTH_3D: 7, // espessura, em px da Lousa

  // A lateral da forma: a cor do contorno, mais escura
  sideColor3d(node) {
    const int = parseInt(this.resolveNodePalette(node.color).border.slice(1), 16);
    return `rgb(${[16, 8, 0].map(shift => Math.round(((int >> shift) & 255) * 0.62)).join(", ")})`;
  },

  // Formas feitas com CSS (retângulo, elipse, pílula): a espessura são sombras sólidas empilhadas
  boxShadow3d(node) {
    const side = this.sideColor3d(node);
    const layers = Array.from({ length: this.DEPTH_3D }, (_, i) => `${i + 1}px ${i + 1}px 0 ${side}`);
    const shine = node.noFill ? [] : ["inset 2px 2px 2px rgba(255, 255, 255, 0.45)", "inset -2px -2px 3px rgba(0, 0, 0, 0.16)"];
    return [...shine, ...layers, "14px 18px 20px rgba(15, 23, 42, 0.32)"].join(", ");
  },

  // Formas em SVG: cada sombra soma 1px à anterior e segue a silhueta
  filter3d(node) {
    return `drop-shadow(1px 1px 0 ${this.sideColor3d(node)}) `.repeat(this.DEPTH_3D) + "drop-shadow(6px 9px 8px rgba(15, 23, 42, 0.32))";
  },

  // A face com a luz vindo de cima, à esquerda
  faceBackground(node, color) {
    return node.effect3d && !node.noFill
      ? `linear-gradient(145deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0) 48%, rgba(0, 0, 0, 0.14)), ${color}`
      : color;
  },

  LIGHT_3D: `<linearGradient id="board-3d-light" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.4"/><stop offset="0.48" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.14"/></linearGradient>`,

  addSvgEffect3d(node, svg) {
    const lit = node.noFill ? svg : svg.replace(/<(?:polygon|path|ellipse) data-shape-svg-el="1"[^>]*>/g, shape => shape + shape
      .replace(' data-shape-svg-el="1"', "")
      .replace(/ fill-opacity="[^"]*"/, "")
      .replace(/ fill="[^"]*"/, ' fill="url(#board-3d-light)"')
      .replace(/ stroke="[^"]*"/, ' stroke="none"'));
    return lit.replace("<svg ", `<svg data-shape-3d="1" style="overflow:visible; filter:${this.filter3d(node)};" `);
  },

  // No PNG o html2canvas ignora filtros e corta o SVG na borda: põe a forma num SVG maior, com o filtro dentro
  embedEffect3d(el, node) {
    const shape = el.querySelector("svg[data-shape-3d]");
    if (!shape) return;
    const ns = "http://www.w3.org/2000/svg", m = 40, outer = document.createElementNS(ns, "svg");
    outer.setAttribute("width", node.w + m * 2);
    outer.setAttribute("height", node.h + m * 2);
    outer.style.cssText = `position:absolute; left:${-m}px; top:${-m}px; width:${node.w + m * 2}px; height:${node.h + m * 2}px; max-width:none;`;
    outer.innerHTML = `<defs>${this.LIGHT_3D}</defs><g style="filter:${this.filter3d(node)}"></g>`;
    shape.replaceWith(outer);
    shape.removeAttribute("class");
    shape.style.cssText = "overflow:visible;";
    Object.entries({ x: m, y: m, width: node.w, height: node.h }).forEach(([k, v]) => shape.setAttribute(k, v));
    outer.lastElementChild.appendChild(shape);
  },

  openElementSettings({ origin, onClosed } = {}) {
    if (document.getElementById("board-elements-backdrop")) return;
    const backdrop = document.createElement("div");
    backdrop.id = "board-elements-backdrop";
    backdrop.className = "radial-ed-backdrop";
    backdrop.innerHTML = `
      <div class="radial-ed-win board-elements-win" role="dialog" aria-modal="true" aria-labelledby="board-elements-title">
        <header>
          <div><h2 id="board-elements-title">Elementos</h2><p>Como os novos elementos aparecem na Lousa</p></div>
          <button type="button" class="files-win-close" data-close title="Fechar" aria-label="Fechar"></button>
        </header>
        <button type="button" role="switch" aria-checked="${this.elementBorder}" onclick="BoardEditor.toggleElementOption(this, 'elementBorder')" class="opt-toggle">
          <b>Contorno por padrão</b>
          <span>Desligado, os novos elementos aparecem sem contorno. Os que já estão na Lousa não mudam.</span>
        </button>
        <button type="button" role="switch" aria-checked="${this.elementEffect3d}" onclick="BoardEditor.toggleElementOption(this, 'elementEffect3d')" class="opt-toggle">
          <b>Efeito 3D por padrão</b>
          <span>Ligado, as novas formas geométricas aparecem com espessura, luz e sombra.</span>
        </button>
      </div>`;

    const animate = closing => origin && window.RadialMenuEditor?._animateWindow(backdrop, origin, closing);
    const close = () => {
      if (!backdrop.id) return;
      backdrop.removeAttribute("id"); // sai do caminho enquanto a animação termina
      backdrop.style.pointerEvents = "none";
      const done = () => { backdrop.remove(); onClosed?.(); };
      const animation = animate(true);
      if (animation) animation.onfinish = done;
      else done();
    };
    backdrop.addEventListener("pointerdown", e => {
      e.stopPropagation();
      if (e.target === backdrop) close();
    });
    backdrop.addEventListener("click", e => { if (e.target.closest("[data-close]")) close(); });
    // Os atalhos da Lousa (V, Delete...) não valem com a janela aberta
    backdrop.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Escape") close();
      if (e.key !== "Tab") return;
      const buttons = [...backdrop.querySelectorAll("button")], i = buttons.indexOf(document.activeElement);
      e.preventDefault();
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    });
    document.body.appendChild(backdrop);
    backdrop.querySelector(".opt-toggle").focus({ preventScroll: true });
    animate(false);
  }
});
