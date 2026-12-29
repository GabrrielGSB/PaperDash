/**
 * Efeito 3D das formas geométricas (`effect3d` no bloco) e a janela "Elementos" das configurações da Lousa: como os elementos nascem.
 * O que se escolhe na janela vale só para os que forem colocados daqui em diante; os que já estão na Lousa ficam como estão.
 * Também leva o efeito 3D e as sombras para a imagem e o vídeo exportados, onde o html2canvas os perderia.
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

  // Formas em SVG: a espessura são cópias da silhueta, cada uma 1px mais para baixo e para a direita. sx e sy: px da Lousa em
  // unidades do desenho. A sombra macia, por fora, é o único filtro
  FILTER_3D: "drop-shadow(6px 9px 8px rgba(15, 23, 42, 0.32))",
  sideShapes3d(node, shapes, sx = 1, sy = 1) {
    const side = this.sideColor3d(node), n = value => Number(value.toFixed(3));
    const flat = shapes.replace(/ (fill|stroke)="(?!none")[^"]*"/g, ` $1="${side}"`).replace(/ data-shape-svg-el="1"/g, "");
    return Array.from({ length: this.DEPTH_3D }, (_, i) => this.DEPTH_3D - i).map(d => `<g transform="translate(${n(d * sx)} ${n(d * sy)})">${flat}</g>`).join("");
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
    const from = svg.indexOf(">", svg.indexOf("<svg")) + 1, sides = this.sideShapes3d(node, svg.slice(from, svg.lastIndexOf("</svg>")), 100 / node.w, 100 / node.h);
    return lit.replace(/<svg [^>]*>/, open => open.replace("<svg ", `<svg data-shape-3d="1" style="overflow:visible; filter:${this.FILTER_3D};" `) + sides);
  },

  /* ---------- na exportação ---------- */

  // Uma imagem de `w` por `h`, com margem `m`, no centro do bloco. `draw(x, y)` devolve o miolo do SVG, com o bloco em x, y
  exportImage(w, h, m, draw) {
    const W = Math.ceil(w) + m * 2, H = Math.ceil(h) + m * 2, image = new Image();
    image.alt = "";
    image.style.cssText = `position:absolute; left:50%; top:50%; margin:${-H / 2}px 0 0 ${-W / 2}px; width:${W}px; height:${H}px; max-width:none;`;
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${draw((W - w) / 2, (H - h) / 2)}</svg>`);
    return image;
  },

  // Um bloco vazio com o estilo dado, desenhado pelo navegador
  exportFace(w, h, m, style) {
    return this.exportImage(w, h, m, (x, y) => {
      const face = document.createElement("div");
      face.style.cssText = `position:absolute; left:${x}px; top:${y}px; box-sizing:border-box; width:${w}px; height:${h}px;`;
      Object.assign(face.style, style);
      return `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(face)}</foreignObject>`;
    });
  },

  // A forma 3D vira uma imagem pronta, com margem para a espessura e a sombra. O html2canvas ignora filtros, perde as sombras
  // quando a escala não é 1 e tira do lugar um SVG dentro de outro
  embedEffect3d(el, node) {
    const shape = el.querySelector("svg[data-shape-3d]"), css = el.style;
    if (!shape && !css.boxShadow) return;
    const w = parseFloat(css.width) || node.w, h = parseFloat(css.height) || node.h; // numa animação, o tamanho é o do quadro
    if (shape) {
      shape.removeAttribute("class");
      shape.style.cssText = "overflow:visible;";
      shape.replaceWith(this.exportImage(w, h, 40, (x, y) => {
        Object.entries({ x, y, width: w, height: h }).forEach(([k, v]) => shape.setAttribute(k, v));
        return `<defs>${this.LIGHT_3D}</defs><g style="filter:${this.FILTER_3D}">${new XMLSerializer().serializeToString(shape)}</g>`;
      }));
    } else {
      const { background, border, borderRadius, boxShadow } = css;
      el.prepend(this.exportFace(w, h, 40, { background, border, borderRadius, boxShadow }));
      css.background = css.boxShadow = "none";
      css.borderColor = "transparent"; // o contorno continua contando no lugar do texto
    }
  },

  // Quem tem sombra além das formas 3D: os blocos (post-it, C++...) e, nos de C++, os conectores, as abas e os painéis do lado
  SHADOWED: ".board-node, .cpp-port-dot, .cpp-includes-tab, .cpp-output-tab, .cpp-side-pop, .cpp-side-pop-left",

  // As outras sombras, com a exportação já na página: elas podem vir de uma classe. Primeiro lê todas, depois muda: misturar as
  // duas coisas faz o navegador refazer as contas a cada bloco
  embedShadows(stage) {
    const found = [...stage.querySelectorAll(this.SHADOWED)].map(el => {
      const { boxShadow, borderRadius, width, height, overflow, zIndex } = getComputedStyle(el);
      return { el, boxShadow, borderRadius, w: parseFloat(width), h: parseFloat(height), beside: overflow !== "visible" && { x: el.offsetLeft, y: el.offsetTop, zIndex } };
    }).filter(one => one.boxShadow !== "none");
    for (const { el, boxShadow, borderRadius, w, h, beside } of found) {
      // Até onde a sombra chega: no máximo a soma das medidas de uma delas (deslocamento, desfoque e tamanho)
      const reach = Math.max(...boxShadow.split(/,(?![^(]*\))/).map(one => (one.match(/-?[\d.]+px/g) || []).reduce((sum, v) => sum + Math.abs(parseFloat(v)), 0)));
      const image = this.exportFace(w, h, Math.ceil(reach), { borderRadius, boxShadow });
      if (beside) { // um painel que corta o que passa da borda: a sombra fica antes dele, no mesmo lugar
        Object.assign(image.style, { left: `${beside.x + w / 2}px`, top: `${beside.y + h / 2}px`, zIndex: beside.zIndex });
        el.before(image);
      } else el.prepend(image);
      el.style.boxShadow = "none";
    }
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
