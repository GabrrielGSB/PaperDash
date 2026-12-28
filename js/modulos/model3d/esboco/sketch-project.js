// Traz para o esboço o que está fora dele: arestas e cortes das peças e arquivos SVG ou DXF, com os botões soltos.
// Completa o window.Model3DStudio.
(() => {
  const { round, dist, asPath, whole, pointsOf, chainOf, rebuild, projected, joined } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    /* ---------------- projetar elementos das peças ---------------- */
    // Vértice, aresta ou face de uma peça sob o ponteiro, com as linhas dele no mundo
    partRef(e) {
      const found = this.view.elementAt(e.clientX, e.clientY);
      if (!found) return null;
      const line = (points) => points.filter((_, i) => !i || i % 2).map((p) => p.toArray());
      const key = `${found.id}:${found.ref?.key || found.kind}`;
      if (found.kind === "vertex") return { key, point: found.ref.point.toArray(), lines: [] };
      const edges = found.kind === "edge" ? [found.ref] : found.edges;
      return edges.length ? { key, lines: edges.map((edge) => line(edge.points)) } : null;
    },

    // Traz o desenho de um arquivo SVG ou DXF para o esboço, centrado na origem
    importSketchFile() {
      const s = this.sketch;
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".svg,.dxf";
      input.addEventListener("change", async () => {
        const file = input.files[0];
        if (!file) return;
        let loops;
        try {
          const { importDrawing } = await import("./sketch-import.js");
          loops = importDrawing(file.name, await file.text());
        } catch (e) {
          console.error(e);
          return showToast(`Não foi possível importar: ${e.message}.`, "error");
        }
        if (this.sketch !== s) return;
        if (!loops.length) return showToast("O arquivo não tem traços para desenhar (textos e imagens ficam de fora).", "warning");
        this.keep();
        s.loops = [...s.loops, ...loops];
        s.draft = null;
        this.setSketchSelection([]);
        this.renderSketchBar();
        this.drawSketch();
        const open = loops.filter((l) => l.open).length;
        showToast(`Importado: ${loops.length} contorno(s)${open ? `, ${open} aberto(s)` : ""}.`, "success");
      });
      input.click();
    },

    // Botões soltos sobre o esboço. Cada esboço começa com eles no canto de baixo, à direita;
    // dá para arrastar e puxar o canto para mudar o tamanho (o tamanho fica guardado)
    mountCutButton() {
      this.sketch.cutButton = this.mountFloatButton("intersect", {
        name: "Interseção", sizeKey: "paperdash-model3d-cut-size", press: () => this.intersectSketch(),
        text: "Traz para o esboço o contorno onde o plano dele atravessa as peças.",
        tips: [
          "<kbd>Clique</kbd> ou <kbd>I</kbd> faz a interseção",
          "Com uma aresta ou face escolhida, corta só aquela peça",
          "Retas, arcos e círculos saem como tal; o resto, em retas curtas",
        ],
      });
    },

    mountImportButton() {
      this.sketch.importButton = this.mountFloatButton("import", {
        name: "Importar SVG/DXF", sizeKey: "paperdash-model3d-import-size", press: () => this.importSketchFile(),
        text: "Traz o desenho de um arquivo SVG ou DXF para o esboço, centrado na origem.",
        tips: [
          "<kbd>Clique</kbd> escolhe o arquivo",
          "Medidas em mm; textos e imagens ficam de fora",
          "DXF precisa ser ASCII",
        ],
      });
    },

    mountFloatButton(id, { name, sizeKey, press, text, tips, signal = this.sketch?.listeners.signal }) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `m3d-cut m3d-float-${id}`;
      button.setAttribute("aria-label", name);
      button.innerHTML = `${this.TABLE_BUTTONS.find(([key]) => key === id)[3]}<i></i>`;
      const resize = (size) => { button.style.width = button.style.height = `${Math.min(120, Math.max(30, size))}px`; };
      resize(Number(localStorage.getItem(sizeKey)) || 48);
      let drag = null;
      button.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, left: button.offsetLeft, top: button.offsetTop, size: button.offsetWidth, grip: e.target.tagName === "I", moved: false };
      });
      button.addEventListener("pointermove", (e) => {
        e.stopPropagation();
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) <= 5) return;
        if (!drag.moved) {
          // Solta do canto: daqui em diante vale a posição pela esquerda e pelo alto
          Object.assign(button.style, { left: `${drag.left}px`, top: `${drag.top}px`, right: "auto", bottom: "auto" });
          drag.moved = true;
        }
        if (drag.grip) return resize(drag.size + Math.max(dx, dy));
        const room = this.view.el;
        button.style.left = `${Math.max(0, Math.min(room.clientWidth - button.offsetWidth, drag.left + dx))}px`;
        button.style.top = `${Math.max(0, Math.min(room.clientHeight - button.offsetHeight, drag.top + dy))}px`;
      });
      button.addEventListener("pointerup", (e) => {
        e.stopPropagation();
        if (!drag) return;
        const { moved, grip } = drag;
        drag = null;
        if (grip) localStorage.setItem(sizeKey, String(button.offsetWidth));
        else if (!moved) press();
      });
      button.addEventListener("pointercancel", () => { drag = null; });
      // Botão direito: tutorial (sem abrir o menu do esboço)
      let close = null;
      button.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        close = this.view.showTutorial(e, name, text, [
          ...tips,
          "<kbd>Arraste</kbd> o botão para mudar de lugar",
          "<kbd>Puxe o canto</kbd> para mudar o tamanho",
          "Para escondê-lo: engrenagem → Botões da mesa",
        ]);
      });
      signal?.addEventListener("abort", () => close?.());
      signal?.addEventListener("abort", () => button.remove());
      this.view.el.appendChild(button);
      return button;
    },

    // Traz para o esboço o corte das peças pelo plano dele: só das que têm algo escolhido; sem escolha, de todas
    intersectSketch() {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      const chosen = new Set(s.refs.map((ref) => ref.key.split(":")[0]));
      const own = [s.edit].flat()[0];
      const parts = this.model.features.filter((f) => !this.isFlat(f) && !f.hole && f.id !== own && this.isShown(f) && (!chosen.size || chosen.has(String(f.id))));
      const cuts = parts.flatMap((f) => {
        const lines = this.geo.sectionLines(this.view.sectionOf(s.plane, f.id));
        return lines.length ? [{ key: f.id, lines }] : [];
      });
      if (!cuts.length) return showToast("O plano do esboço não atravessa nenhuma peça.", "info");
      this.projectSketch(cuts);
    },

    // Desenha no esboço a sombra dos elementos escolhidos (ou do que está sob o ponteiro).
    // `cut`: traços já no plano (interseção), que entram do mesmo jeito
    projectSketch(cut) {
      const s = this.sketch;
      const under = !cut && !s.refs.length && s.mouse ? this.partRef(s.mouse) : null;
      const refs = cut || (under ? [under] : s.refs);
      if (!refs.length) return showToast("Aponte ou escolha um vértice, aresta ou face de uma peça e aperte P.", "info");
      const flat = (point) => (cut ? point : this.view.planeCoords(s.plane, point)).map(round);
      const same = (a, b) => dist(a, b) < 0.01;
      const circles = s.loops.filter((l) => l.type === "circle");
      // Contornos abertos que já existem entram na emenda; os fechados só servem para não repetir
      const used = new Set(s.loops.flatMap((l, i) => (l.type === "path" && l.open && !l.construction && l.segments.length ? [i] : [])));
      const chains = [...used].map((i) => chainOf(s.loops[i], i));
      const sides = s.loops.flatMap((l) => {
        if (whole(l)) return [];
        const path = l.type === "rect" ? asPath(l) : l;
        const nodes = [path.start, ...path.segments.map((g) => g.to)];
        return path.segments.flatMap((g, k) => (g.pts ? [] : [[nodes[k], g.to, g.via]]));
      });
      const isNew = (from, { to, via }) => {
        if (same(from, to) || sides.some(([a, b, v]) => !v === !via && (!via || same(v, via)) && ((same(a, from) && same(b, to)) || (same(a, to) && same(b, from))))) return false;
        sides.push([from, to, via]);
        return true;
      };
      const loose = []; // pontos soltos
      let added = 0;
      const addPoint = (p) => {
        if (s.loops.some((l) => pointsOf(l).some((q) => same(p, q))) || loose.some((q) => same(p, q))) return;
        loose.push(p);
        added++;
      };
      const addPiece = (start, segments) => {
        let from = start;
        for (const g of segments) {
          if (isNew(from, g)) { chains.push({ start: from, segments: [g] }); added++; }
          from = g.to;
        }
      };
      for (const ref of refs) {
        if (ref.point) addPoint(flat(ref.point));
        for (const line of ref.lines) {
          const shape = projected(line.map(flat));
          if (shape.type === "point") addPoint(shape.p);
          else if (shape.type === "circle") {
            if (circles.some((c) => same([c.cx, c.cy], [shape.cx, shape.cy]) && Math.abs(c.r - shape.r) < 0.01)) continue;
            circles.push(shape);
            added++;
          } else addPiece(shape.start, shape.segments);
        }
      }
      if (!added) return showToast("Isso já está no esboço.", "info");
      this.keep();
      const [loops, constraints] = rebuild(s.loops, s.constraints, used, joined(chains));
      const drawn = [...loops, ...circles.filter((c) => !s.loops.includes(c))];
      // Uma aresta vista de ponta vira um ponto; se ele já é ponta de uma linha, não precisa dele
      const taken = drawn.flatMap(pointsOf);
      const dots = loose.filter((p) => !taken.some((q) => same(p, q)));
      s.loops = [...drawn, ...dots.map((start) => ({ type: "path", open: true, start, segments: [] }))];
      s.constraints = constraints;
      s.refs = [];
      s.ghost = s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },
  });
})();
