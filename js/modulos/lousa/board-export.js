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

  async exportAsPng(scope = null) {
    if (!this.board) return;
    const nodes = scope?.nodes || this.board.nodes;
    const arrows = scope?.arrows || this.board.arrows;
    const strokes = scope?.strokes || this.board.strokes;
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

      nodes.forEach(n => expand(this.getElementBox("node", n), 8));
      arrows.forEach(a => expand(this.getElementBox("arrow", a), 16));
      strokes.forEach(s => expand(this.getElementBox("stroke", s), Math.max(8, this.strokeReach(s) + 6)));

      if (!Number.isFinite(minX)) return;

      const pad = scope ? 36 : 48;
      const originX = Math.floor(minX - pad);
      const originY = Math.floor(minY - pad);
      const exportW = Math.max(scope ? 120 : 320, Math.ceil(maxX - minX + pad * 2));
      const exportH = Math.max(scope ? 120 : 240, Math.ceil(maxY - minY + pad * 2));

      stage = document.createElement("div");
      stage.className = "board-viewport board-export-stage";
      stage.setAttribute("data-board-bg", this.bgStyle || "dots");
      stage.style.cssText = `position:fixed; left:-99999px; top:0; width:${exportW}px; height:${exportH}px; overflow:hidden; pointer-events:none; background-size:${this.backgroundSizeCss()}; background-position:${-originX}px ${-originY}px;`;

      const nodesHost = document.getElementById("board-nodes");
      const svgHost = document.getElementById("board-svg");

      if (nodesHost) {
        const nodesClone = nodesHost.cloneNode(true);
        nodesClone.removeAttribute("id");
        nodesClone.style.cssText = "position:absolute; left:0; top:0; width:0; height:0;";
        nodesClone.querySelectorAll("[data-node-id]").forEach(el => {
          const id = el.getAttribute("data-node-id");
          const n = this.board.nodes.find(item => item.id === id);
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

      if (svgHost) {
        const svgClone = svgHost.cloneNode(true);
        svgClone.removeAttribute("id");
        svgClone.setAttribute("width", String(exportW));
        svgClone.setAttribute("height", String(exportH));
        svgClone.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
        svgClone.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px; overflow:visible; pointer-events:none;`;
        svgClone.querySelectorAll("#board-anchor-overlay, #board-guides-overlay, [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]").forEach(el => el.remove());
        this.embedChalkPaints(svgClone);
        stage.appendChild(svgClone);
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

      const maxDim = 4096;
      const scale = Math.max(0.5, Math.min(2, maxDim / exportW, maxDim / exportH));
      // O fundo é desenhado à parte: o html2canvas não entende todos os desenhos
      const look = getComputedStyle(stage);
      const backdrop = { color: look.backgroundColor, css: `background-color:${look.backgroundColor};background-image:${look.backgroundImage};background-size:${look.backgroundSize};background-position:${look.backgroundPosition}` };
      stage.style.background = "none";
      const canvas = await window.html2canvas(stage, {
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
      if (prevSelected.length) {
        this.selectedItems = prevSelected;
        this.syncSelectionDOMClasses();
      }
    }
  }
});
