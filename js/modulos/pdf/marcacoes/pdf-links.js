// Links do PDF: um marcador na página que abre um cartão do Quadro, um bloco da Lousa,
// um documento Markdown ou um arquivo LaTeX. Salvos junto das marcações (kind: "link").
Object.assign(window.PDFViewerParts ||= {}, {
  LINK_TYPES: { quadro: "Cartão do Quadro", lousa: "Bloco da Lousa", markdown: "Markdown", latex: "LaTeX" },

  async listLinkTargets(type) {
    if ((type === "quadro" && typeof KanbanBoard === "undefined") || (type === "lousa" && typeof BoardEditor === "undefined") || !ModuleState.canOpen(type)) return [];
    if (type === "quadro") {
      const ctx = KanbanBoard.getKanbanId();
      const rec = (KanbanBoard.kanban?.kanban_id === ctx ? KanbanBoard.kanban : APP.kanbanMemory[ctx]) || (DB.available ? await DB.getKanban(ctx) : null);
      return (rec?.cards || []).map(c => ({ type, ctx, id: c.id, label: c.title || "Cartão sem título" }));
    }
    if (type === "lousa") {
      const ctx = BoardEditor.getBoardId();
      const rec = (BoardEditor.board?.board_id === ctx ? BoardEditor.board : APP.boardMemory[ctx]) || (DB.available ? await DB.getBoard(ctx) : null);
      // Blocos agrupados (Ctrl+G) viram um destino só
      const blocks = new Map();
      (rec?.nodes || []).forEach((n, i) => {
        const id = n.groupId || n.id;
        if (!blocks.has(id)) blocks.set(id, []);
        blocks.get(id).push(String(n.title || n.text || "").trim().split("\n")[0].slice(0, 60) || `Bloco ${i + 1} (${n.type})`);
      });
      return [...blocks].map(([id, names]) => ({
        type, ctx, id, preview: this.boardPreviewSvg(rec, id),
        label: names.length > 1 ? `Grupo: ${names.join(" + ").slice(0, 70)} (${names.length} blocos)` : names[0]
      }));
    }
    if (type === "markdown") {
      await loadModule("markdown");
      return (window.MarkdownStudio.state.docs || []).map(d => ({ type, id: d.id, label: d.title || "Sem título.md" }));
    }
    await loadModule("latex");
    await window.LatexStudio.ensureInit();
    return window.LatexStudio.state.projects.flatMap(p => (p.files || [])
      .filter(f => f.kind !== "image")
      .map(f => ({ type, projectId: p.id, id: f.id, label: `${p.name || p.title || "Projeto"} / ${f.path || f.name}` })));
  },

  // Miniatura do bloco (ou do grupo inteiro) na posição em que está na Lousa
  boardPreviewSvg(rec, id) {
    const mine = it => it.groupId === id || it.id === id;
    const nodes = (rec.nodes || []).filter(mine);
    const lines = [
      ...(rec.arrows || []).filter(mine).map(a => [[a.x1, a.y1], [a.x2, a.y2]]),
      ...(rec.strokes || []).filter(mine).map(st => st.points || [])
    ].filter(l => l.length > 1);
    const pts = [...nodes.flatMap(n => [[n.x, n.y], [n.x + n.w, n.y + n.h]]), ...lines.flat()];
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    const x = Math.min(...xs) - 8, y = Math.min(...ys) - 8;
    const w = Math.max(...xs) - x + 8, h = Math.max(...ys) - y + 8;
    const scale = Math.max(w / 112, h / 68); // unidades da Lousa por pixel da miniatura
    const paint = `fill="#eef2ff" stroke="#4f46e5" stroke-width="1.5" vector-effect="non-scaling-stroke"`;
    const shapes = nodes.map(n => {
      const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      const body = n.type === "ellipse"
        ? `<ellipse cx="${cx}" cy="${cy}" rx="${n.w / 2}" ry="${n.h / 2}" ${paint}/>`
        : n.type === "diamond"
          ? `<polygon points="${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}" ${paint}/>`
          : `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.type === "pill" ? n.h / 2 : 8}" ${paint}/>`;
      const text = String(n.title || n.text || "").trim().split("\n")[0];
      const size = 9 * scale;
      const max = Math.floor(n.w / (size * 0.55));
      const label = text && max > 1
        ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${size}" fill="#1e1b4b">${escapeHtml(text.length > max ? text.slice(0, max - 1) + "…" : text)}</text>`
        : "";
      return body + label;
    }).join("");
    const paths = lines.map(l => `<polyline points="${l.map(q => q.join(",")).join(" ")}" fill="none" stroke="#64748b" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`).join("");
    return `<svg class="pdf-link-preview" viewBox="${x} ${y} ${w} ${h}" aria-hidden="true">${paths}${shapes}</svg>`;
  },

  closeLinkPicker() {
    document.getElementById("pdf-link-picker")?.remove();
  },

  openLinkPicker(page, x, y) {
    this.closeLinkPicker();
    const el = document.createElement("div");
    el.id = "pdf-link-picker";
    el.innerHTML = `
      <div class="pdf-win pdf-link-dialog" role="dialog" aria-label="Criar link">
        <div class="pdf-link-head"><strong>Criar link para…</strong><button type="button" class="files-win-close" data-close aria-label="Fechar">×</button></div>
        <div class="pdf-link-tabs">${Object.entries(this.LINK_TYPES).map(([k, v]) => `<button type="button" class="pdf-btn is-small is-text" data-type="${k}">${v}</button>`).join("")}</div>
        <input type="search" class="pdf-field" placeholder="Filtrar…" aria-label="Filtrar">
        <div class="pdf-link-list"></div>
      </div>`;
    document.body.appendChild(el);
    const list = el.querySelector(".pdf-link-list");
    const input = el.querySelector("input");
    let items = [], current = "quadro";
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const shown = items.map((t, i) => [t, i]).filter(([t]) => t.label.toLowerCase().includes(q));
      list.innerHTML = shown.length
        ? shown.map(([t, i]) => `<button type="button" data-i="${i}">${t.preview || ""}<span>${escapeHtml(t.label)}</span></button>`).join("")
        : `<p>Nada encontrado aqui.</p>`;
    };
    const show = async (type) => {
      current = type;
      el.querySelectorAll("[data-type]").forEach(b => {
        b.setAttribute("aria-pressed", b.dataset.type === type);
        b.classList.toggle("is-on", b.dataset.type === type);
      });
      list.innerHTML = `<p>Carregando…</p>`;
      let found = [];
      try { found = await this.listLinkTargets(type); }
      catch (err) { console.warn("Erro ao listar destinos do link:", err); }
      if (current !== type) return;
      items = found;
      draw();
    };
    input.addEventListener("input", draw);
    el.addEventListener("keydown", e => { if (e.key === "Escape") this.closeLinkPicker(); e.stopPropagation(); });
    el.addEventListener("click", async e => {
      if (e.target === el || e.target.closest("[data-close]")) return this.closeLinkPicker();
      const tab = e.target.closest("[data-type]");
      if (tab) return show(tab.dataset.type);
      const row = e.target.closest("[data-i]");
      if (!row) return;
      const { label, preview, ...target } = items[+row.dataset.i];
      this.closeLinkPicker();
      APP.currentPdfAnnotations.push({
        id: "lk_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        kind: "link", page, x: +x.toFixed(4), y: +y.toFixed(4), target, text: label,
        color: APP.pdfHighlightColor, comment: "", createdAt: new Date().toISOString()
      });
      await this.persistCurrentPdfAnnotations();
      this.renderPageHighlights(page);
      this.renderToolbar();
      showToast("Link criado.", "success");
    });
    show(current);
    input.focus();
  },

  // Links criados antes de os módulos mudarem de id, ou vindos de um backup antigo
  linkTarget(link) {
    const target = link.target || {};
    return { ...target, type: PaperDashNames.tab(target.type) };
  },

  async followLink(link) {
    const t = this.linkTarget(link);
    const gone = () => showToast("O destino deste link não existe mais.", "info");
    try {
      // Módulo do destino não baixado: a aba dele oferece o download
      if (!ModuleState.canOpen(t.type)) return switchTab(t.type);
      if (t.type === "quadro" || t.type === "lousa") {
        // O bloco ou o cartão pode estar em outro arquivo deste documento
        if (t.type === "lousa" && BoardIndex.read().files.some(f => f.id === t.ctx)) await BoardEditor.openBoardFile(t.ctx);
        if (t.type === "quadro" && KanbanIndex.read().files.some(f => f.id === t.ctx)) await KanbanBoard.openKanbanFile(t.ctx);
        const ctx = t.type === "quadro" ? KanbanBoard.getKanbanId() : BoardEditor.getBoardId();
        if (t.ctx !== ctx) return showToast("Este link aponta para o quadro de outro artigo.", "info");
      }
      // Na Lousa a conferência é feita abaixo, pois o bloco pode ter sido agrupado depois do link
      if (t.type !== "lousa" && !(await this.listLinkTargets(t.type)).some(x => x.id === t.id && x.projectId === t.projectId)) return gone();
      if (t.type === "quadro") {
        switchTab("quadro");
        await KanbanBoard.renderWorkspace();
        KanbanBoard.openCardModal(t.id);
      } else if (t.type === "lousa") {
        switchTab("lousa");
        const nodes = BoardEditor.board?.nodes || [];
        const hit = nodes.find(n => n.id === t.id || n.groupId === t.id);
        if (!hit) return gone();
        const members = hit.groupId ? nodes.filter(n => n.groupId === hit.groupId) : [hit];
        const minX = Math.min(...members.map(n => n.x)), maxX = Math.max(...members.map(n => n.x + n.w));
        const minY = Math.min(...members.map(n => n.y)), maxY = Math.max(...members.map(n => n.y + n.h));
        // A Lousa é redesenhada e só ganha tamanho depois da troca de aba
        let vp = null;
        for (let i = 0; i < 40 && !vp?.clientWidth; i++) {
          await new Promise(r => setTimeout(r, 50));
          vp = document.getElementById("board-viewport");
        }
        if (!vp) return;
        const view = BoardEditor.board.viewport;
        // Se o grupo não couber na tela, afasta o zoom
        view.zoom = Math.max(0.2, Math.min(view.zoom, (vp.clientWidth - 80) / (maxX - minX), (vp.clientHeight - 80) / (maxY - minY)));
        view.panX = vp.clientWidth / 2 - (minX + maxX) / 2 * view.zoom;
        view.panY = vp.clientHeight / 2 - (minY + maxY) / 2 * view.zoom;
        BoardEditor.applyViewportTransform();
        BoardEditor.selectedItems = hit.groupId ? BoardEditor.getGroupMembers(hit.groupId) : [{ kind: "node", id: hit.id }];
        BoardEditor.renderNodesAndSvg();
      } else if (t.type === "markdown") {
        switchTab("markdown");
        window.MarkdownStudio.selectDoc(t.id);
      } else {
        const studio = window.LatexStudio;
        studio.state.activeProjectId = t.projectId;
        studio.persistPrefs();
        const proj = studio.getActiveProject();
        proj.openFileIds = [...new Set([...(proj.openFileIds || []), t.id])];
        proj.activeFileId = t.id;
        switchTab("latex");
      }
    } catch (err) {
      console.warn("Erro ao abrir link do PDF:", err);
      showToast("Não foi possível abrir o link.", "info");
    }
  },

  async removeLink(link) {
    APP.currentPdfAnnotations.splice(APP.currentPdfAnnotations.indexOf(link), 1);
    await this.persistCurrentPdfAnnotations();
    this.renderPageHighlights(link.page);
    this.renderToolbar();
  },

  renderPageLinks(wrap, pageNum) {
    if (!wrap) return;
    wrap.querySelectorAll(":scope > .pdf-link-chip").forEach(c => c.remove());
    (APP.currentPdfAnnotations || []).filter(a => a.kind === "link" && a.page === pageNum).forEach(link => {
      const chip = document.createElement("div");
      chip.className = "pdf-link-chip";
      chip.style.left = `${link.x * 100}%`;
      chip.style.top = `${link.y * 100}%`;
      chip.title = `${this.LINK_TYPES[this.linkTarget(link).type] || "Link"}: ${link.text}`;
      chip.innerHTML = `<button type="button" class="pdf-link-open">🔗 <span>${escapeHtml(link.text)}</span></button><button type="button" class="pdf-link-remove" title="Remover link" aria-label="Remover link">×</button>`;
      const editing = () => APP.pdfMarkMode && (APP.pdfMarkTool === "select" || APP.pdfMarkTool === "link");
      let drag = null, dragged = false;
      chip.addEventListener("pointerdown", e => {
        e.stopPropagation();
        dragged = false;
        if (!editing() || e.target.closest(".pdf-link-remove")) return;
        drag = { x: e.clientX, y: e.clientY, ox: link.x, oy: link.y, wr: wrap.getBoundingClientRect() };
      });
      chip.addEventListener("pointermove", e => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        if (!dragged) chip.setPointerCapture(e.pointerId);
        dragged = true;
        link.x = +Math.min(1, Math.max(0, drag.ox + dx / drag.wr.width)).toFixed(4);
        link.y = +Math.min(1, Math.max(0, drag.oy + dy / drag.wr.height)).toFixed(4);
        chip.style.left = `${link.x * 100}%`;
        chip.style.top = `${link.y * 100}%`;
      });
      const end = () => {
        if (drag && dragged) this.persistCurrentPdfAnnotations();
        drag = null;
      };
      chip.addEventListener("pointerup", end);
      chip.addEventListener("pointercancel", end);
      chip.addEventListener("click", e => {
        e.stopPropagation();
        if (e.target.closest(".pdf-link-remove")) this.removeLink(link);
        else if (!dragged) this.followLink(link);
      });
      chip.addEventListener("dblclick", e => e.stopPropagation());
      wrap.appendChild(chip);
    });
  }
});
