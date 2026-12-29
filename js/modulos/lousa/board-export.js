/* Exporta a Lousa, ou só a seleção, como PNG. */
Object.assign(BoardEditor, {
  exportSelectionAsPng() {
    if (!this.board || !this.selectedItems.length) return;
    const nodes = [];
    const arrows = [];
    const strokes = [];
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item) continue;
      if (sel.kind === "node") nodes.push(item);
      else if (sel.kind === "arrow") arrows.push(item);
      else if (sel.kind === "stroke") strokes.push(item);
    }
    if (!nodes.length && !arrows.length && !strokes.length) return;
    return this.exportAsPng({ nodes, arrows, strokes, suffix: "grupo" });
  },

  // Pinta o fundo da Lousa por baixo do que já está no canvas; se o desenho falhar, fica só a cor
  async paintBackdrop(canvas, w, h, { color, css }) {
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "destination-over";
    try {
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;${escapeHtml(css)}"></div></foreignObject></svg>`);
      await image.decode();
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    } catch (err) {
      console.warn("Aviso ao desenhar o fundo no PNG:", err);
    }
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  },

  // A caixa de um bloco na imagem, com os painéis abertos ao lado dos blocos de código (a 8px deles). `pose`: onde uma animação o pôs
  exportBox(n, pose = {}) {
    const { x = n.x, y = n.y, w = n.w, h = n.h, angle = n.angle || 0, scaleX = 1, scaleY = 1 } = pose, { inc, out } = this.cppSidePanels(n);
    const cx = x + w / 2, cy = y + h / 2, low = Math.max(h, inc?.h || 0, out?.h || 0) - h / 2;
    const sides = [-w / 2 - (inc ? inc.w + 8 : 0), w / 2 + (out ? out.w + 8 : 0)];
    return this.boxOfPoints(sides.flatMap(dx => [-h / 2, low].map(dy => this.rotatePoint(cx + dx * scaleX, cy + dy * scaleY, cx, cy, angle))));
  },

  // O html2canvas desenha mal os campos: põe o texto baixo demais, junta as linhas de um <textarea>, não faz a seta de um <select> e
  // ignora a cor do texto de exemplo. Troca cada um por um bloco comum, do mesmo tamanho, no mesmo lugar e com o mesmo estilo. Os
  // campos com o texto desenhado por trás (componentes/typing-rise.js) já saem certos, menos quando só mostram o exemplo
  FIELDS: 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="hidden"]), textarea, select',
  embedFields(stage) {
    const KEEP = ["width", "height", "padding", "border", "borderRadius", "backgroundColor", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "tabSize", "opacity"];
    // Primeiro lê todos, depois troca: misturar as duas coisas faz o navegador refazer as contas a cada campo
    const found = [...stage.querySelectorAll(this.FIELDS)].map(field => {
      const list = field.tagName === "SELECT", typed = list ? field.selectedOptions[0]?.text || "" : field.value, shown = typed || field.placeholder || "";
      if (!shown || (typed && field.classList.contains("typing-rise-input"))) return null;
      const css = getComputedStyle(field), hint = typed ? null : getComputedStyle(field, "::placeholder"), style = {}, px = key => parseFloat(css[key]) || 0;
      for (const key of KEEP) style[key] = css[key];
      style.color = (hint || css).color;
      if (hint && hint.opacity !== "1") style.opacity = String(px("opacity") * hint.opacity);
      style.display = css.display === "inline-block" ? "inline-block" : "block";
      if (field.tagName !== "TEXTAREA") style.lineHeight = `${field.clientHeight - px("paddingTop") - px("paddingBottom")}px`; // uma linha só, no meio
      const arrow = list && css.appearance !== "none";
      if (arrow) style.paddingLeft = `${px("paddingLeft") + 4}px`; // a folga que o navegador põe antes do texto da lista
      return { field, shown, style, arrow, x: field.offsetLeft, y: field.offsetTop };
    }).filter(Boolean);
    for (const one of found) {
      const { field, shown, style, arrow } = one, box = one.box = document.createElement("div");
      box.className = field.className;
      box.classList.remove("typing-rise-input"); // nela o texto é transparente
      box.style.cssText = field.style.cssText;
      Object.assign(box.style, style, { flex: "none", boxSizing: "border-box", overflow: "hidden", whiteSpace: field.tagName === "TEXTAREA" ? "pre-wrap" : "pre", overflowWrap: "break-word", verticalAlign: "top" });
      box.textContent = shown;
      if (arrow) {
        if (getComputedStyle(field).position === "static") box.style.position = "relative";
        // Como imagem: um SVG solto aqui dentro não sai
        const sign = this.exportImage(10, 6, 0, () => `<path d="M1 0.8L5 4.8L9 0.8" fill="none" stroke="${style.color}" stroke-width="1.8"/>`);
        Object.assign(sign.style, { left: "auto", right: "5px", margin: "-3px 0 0" });
        box.appendChild(sign);
      }
      field.replaceWith(box);
    }
    // Um bloco comum pode assentar na linha de outro jeito: volta para o lugar do campo
    for (const move of found.map(({ box, x, y }) => ({ box, dx: x - box.offsetLeft, dy: y - box.offsetTop }))) {
      if (Math.abs(move.dx) > 0.5 || Math.abs(move.dy) > 0.5) move.box.style.transform = `translate(${move.dx}px, ${move.dy}px)`;
    }
  },

  EXPORT_HTML_MAX: 2500, // elementos na imagem que ainda saem com todos os detalhes

  async exportAsPng(scope = null) {
    if (!this.board) return;
    const nodes = (scope?.nodes || this.board.nodes).filter(i => !this.isHidden(i));
    const arrows = (scope?.arrows || this.board.arrows).filter(i => !this.isHidden(i));
    const strokes = (scope?.strokes || this.board.strokes).filter(i => !this.isHidden(i));
    const hasContent = nodes.length || arrows.length || strokes.length;
    if (!hasContent) {
      showToast("A lousa está vazia. Adicione elementos antes de exportar.", "info");
      return;
    }
    await window.ensureVendor?.("html2canvas");
    if (typeof window.html2canvas !== "function") {
      showToast("Biblioteca de exportação PNG indisponível (verifique a conexão).", "error");
      return;
    }

    if (this.editingNodeId) {
      this.commitNodeEdit(this.editingNodeId);
    }
    const prevSelected = [...this.selectedItems];
    if (prevSelected.length) {
      this.clearSelection();
      this.syncSelectionDOMClasses();
    }

    let stage = null;
    try {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const expand = (b, extra = 0) => {
        if (!b) return;
        minX = Math.min(minX, b.minX - extra);
        minY = Math.min(minY, b.minY - extra);
        maxX = Math.max(maxX, b.maxX + extra);
        maxY = Math.max(maxY, b.maxY + extra);
      };

      nodes.forEach(n => expand(this.exportBox(n), 8));
      arrows.forEach(a => expand(this.getElementBox("arrow", a), 16));
      strokes.forEach(s => expand(this.getElementBox("stroke", s), Math.max(8, this.strokeReach(s) + 6)));

      if (!Number.isFinite(minX)) return;

      const pad = scope ? 36 : 48;
      const originX = Math.floor(minX - pad);
      const originY = Math.floor(minY - pad);
      const exportW = Math.max(scope ? 120 : 320, Math.ceil(maxX - minX + pad * 2));
      const exportH = Math.max(scope ? 120 : 240, Math.ceil(maxY - minY + pad * 2));

      // Gente demais para o html2canvas: sai a pintura da visão de longe, no tamanho da imagem
      this.listIndex("node");
      const crowded = !this.entriesIn(originX, originY, originX + exportW, originY + exportH, { limit: this.EXPORT_HTML_MAX });
      stage = document.createElement("div");
      stage.className = "board-viewport board-export-stage";
      stage.setAttribute("data-board-bg", this.bgStyle || "dots");
      stage.style.cssText = `position:fixed; left:-99999px; top:0; width:${exportW}px; height:${exportH}px; overflow:hidden; pointer-events:none; background-size:${this.backgroundSizeCss()}; background-position:${-originX}px ${-originY}px;`;

      if (!crowded) this.holdView({ minX: originX, minY: originY, maxX: originX + exportW, maxY: originY + exportH });
      const nodesHost = document.getElementById("board-nodes");
      const svgHost = document.getElementById("board-svg");

      if (nodesHost && !crowded) {
        const nodesClone = nodesHost.cloneNode(true);
        nodesClone.removeAttribute("id");
        for (const el of nodesClone.children) el.style.removeProperty("--board-zoom"); // a imagem não depende do zoom da tela
        nodesClone.style.cssText = "position:absolute; left:0; top:0; width:0; height:0;";
        nodesClone.querySelectorAll("[data-node-id]").forEach(el => {
          const id = el.getAttribute("data-node-id");
          const n = this.nodeById(id);
          if (n) {
            el.style.left = `${n.x - originX}px`;
            el.style.top = `${n.y - originY}px`;
            // O html2canvas não conhece a propriedade rotate, só transform
            if (n.angle) {
              el.style.rotate = "";
              el.style.transform = `rotate(${n.angle}deg)`;
            }
            if (n.effect3d) this.embedEffect3d(el, n);
          }
          el.classList.remove("is-selected");
          el.querySelectorAll(".board-resize-handle").forEach(h => h.remove());
        });
        // Um canvas clonado vem vazio: troca por uma imagem do que está na tela
        const canvases = nodesHost.querySelectorAll("canvas.board-m3d-canvas");
        nodesClone.querySelectorAll("canvas.board-m3d-canvas").forEach((copy, i) => {
          const image = new Image();
          image.src = canvases[i].toDataURL();
          image.className = copy.className;
          copy.replaceWith(image);
        });
        stage.appendChild(nodesClone);
      }

      if (svgHost && !crowded) {
        this.copySlices(stage, this._live.slices, originX, originY, exportW, exportH);
        const smudges = svgHost.parentElement.querySelector(".board-smudges")?.cloneNode(true);
        if (smudges) {
          smudges.setAttribute("width", String(exportW));
          smudges.setAttribute("height", String(exportH));
          smudges.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
          smudges.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px;`;
          this.embedChalkPaints(smudges);
          stage.prepend(smudges);
        }
      }

      document.body.appendChild(stage);
      this.embedShadows(stage);
      this.embedFields(stage);

      const maxDim = 4096;
      const scale = Math.max(0.5, Math.min(2, maxDim / exportW, maxDim / exportH));
      // O fundo é desenhado à parte: o html2canvas não entende todos os desenhos
      const look = getComputedStyle(stage);
      const backdrop = { color: look.backgroundColor, css: `background-color:${look.backgroundColor};background-image:${look.backgroundImage};background-size:${look.backgroundSize};background-position:${look.backgroundPosition}` };
      stage.style.background = "none";
      const canvas = crowded ? this.farSnapshot({ minX: originX, minY: originY, maxX: originX + exportW, maxY: originY + exportH }, Math.min(scale, 4096 / exportW, 4096 / exportH)) : await window.html2canvas(stage, {
        backgroundColor: null,
        scale,
        useCORS: true,
        logging: false
      });
      await this.paintBackdrop(canvas, exportW, exportH, backdrop);

      const fileId = APP.currentPaper?.paper_id || "geral";
      const suffix = scope?.suffix ? `-${scope.suffix}` : "";
      const downloadBlob = (blobUrl, revoke = false) => {
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `paperdash-lousa-${fileId}${suffix}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (revoke) URL.revokeObjectURL(blobUrl);
      };

      if (canvas.toBlob) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (blob) {
          downloadBlob(URL.createObjectURL(blob), true);
        } else {
          downloadBlob(canvas.toDataURL("image/png"), false);
        }
      } else {
        downloadBlob(canvas.toDataURL("image/png"), false);
      }

      this.closeSettingsPopover();
      showToast(scope ? "Região do grupo exportada como PNG." : "Imagem PNG da lousa exportada.", "success");
    } catch (err) {
      console.error("Erro ao exportar PNG da lousa:", err);
      showToast("Não foi possível exportar a imagem da lousa.", "error");
    } finally {
      if (stage) stage.remove();
      this.releaseView();
      if (prevSelected.length) {
        this.selectedItems = prevSelected;
        this.syncSelectionDOMClasses();
      }
    }
  }
});
