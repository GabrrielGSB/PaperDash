// Desenho técnico 2D: vistas em 1º diedro (frontal, superior embaixo, lateral esquerda à direita),
// perspectiva, cotas automáticas (dimensões gerais, diâmetros e raios) e cotas marcadas à mão.
(() => {
  const SHEET = { w: 297, h: 210, margin: 10 }; // A4 deitado, em mm
  const SCALES = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
  const scaleName = (s) => (s >= 1 ? `${s}:1` : `1:${Math.round(1 / s)}`);
  const num = (v) => String(Math.round(v * 1000) / 1000 || 0).replace(".", ",");
  const n = (v) => Math.round(v * 100) / 100;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  const bounds = (view) => {
    const all = [...view.visible, ...view.hidden].flat();
    if (!all.length) return { x: 0, y: 0, w: 0, h: 0 };
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };

  const line = (a, b, attrs = "") => `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" ${attrs}/>`;
  const text = (p, value, angle = 0, anchor = "middle") =>
    `<text x="${n(p[0])}" y="${n(p[1])}" text-anchor="${anchor}" transform="rotate(${n(angle)} ${n(p[0])} ${n(p[1])})" font-size="3.2" fill="#000" stroke="none">${escapeHtml(value)}</text>`;
  const arrow = (tip, from) => {
    const len = dist(from, tip) || 1, u = [(tip[0] - from[0]) / len, (tip[1] - from[1]) / len];
    const side = (k) => `${n(tip[0] - u[0] * 2.4 - u[1] * 0.45 * k)},${n(tip[1] - u[1] * 2.4 + u[0] * 0.45 * k)}`;
    return `<polygon points="${n(tip[0])},${n(tip[1])} ${side(1)} ${side(-1)}" fill="#000" stroke="none"/>`;
  };

  // Cota linear em mm de papel: a e b são os pontos medidos; p e q, as pontas da linha de cota
  function dimension(a, b, p, q, value) {
    const extension = (from, to) => {
      const len = dist(from, to);
      if (len < 0.5) return "";
      const u = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
      return line([from[0] + u[0], from[1] + u[1]], [to[0] + u[0] * 1.5, to[1] + u[1] * 1.5]);
    };
    let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    if (angle > 90 || angle <= -90) angle += angle > 0 ? -180 : 180;
    const rad = (angle * Math.PI) / 180;
    const middle = [(p[0] + q[0]) / 2 + Math.sin(rad) * 1.2, (p[1] + q[1]) / 2 - Math.cos(rad) * 1.2];
    const short = dist(p, q) < 6; // sem espaço: setas por fora
    const out = (from, to) => [from[0] + (from[0] - to[0]) * (4 / (dist(from, to) || 1)), from[1] + (from[1] - to[1]) * (4 / (dist(from, to) || 1))];
    return `${extension(a, p)}${extension(b, q)}${line(p, q)}${short
      ? `${line(p, out(p, q))}${line(q, out(q, p))}${arrow(p, out(p, q))}${arrow(q, out(q, p))}`
      : `${arrow(p, q)}${arrow(q, p)}`}${text(middle, value, angle)}`;
  }

  // Posição da linha de cota de uma cota marcada à mão: o terceiro clique decide o sentido
  function placed(a, b, at) {
    const between = (i) => at[i] >= Math.min(a[i], b[i]) && at[i] <= Math.max(a[i], b[i]);
    if (between(0) && !between(1)) return { p: [a[0], at[1]], q: [b[0], at[1]], value: Math.abs(b[0] - a[0]) };
    if (between(1) && !between(0)) return { p: [at[0], a[1]], q: [at[0], b[1]], value: Math.abs(b[1] - a[1]) };
    const len = dist(a, b) || 1, normal = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const off = (at[0] - a[0]) * normal[0] + (at[1] - a[1]) * normal[1];
    const move = (p) => [p[0] + normal[0] * off, p[1] + normal[1] * off];
    return { p: move(a), q: move(b), value: len };
  }

  // Onde cada vista fica na folha e em que escala
  function layout(views, forced) {
    const box = Object.fromEntries(Object.entries(views).map(([k, v]) => [k, bounds(v)]));
    const W = box.front.w, H = box.front.h, D = box.top.h;
    const fit = Math.min((SHEET.w - 90) / (W + D || 1), (SHEET.h - 75) / (H + D || 1));
    const scale = forced || SCALES.find((s) => s <= fit) || SCALES.at(-1);
    const left = 32, top = 28, gap = 28;
    const cells = {
      front: { cx: left + (W * scale) / 2, cy: top + (H * scale) / 2, scale },
      top: { cx: left + (W * scale) / 2, cy: top + H * scale + gap + (D * scale) / 2, scale },
      left: { cx: left + W * scale + gap + (D * scale) / 2, cy: top + (H * scale) / 2, scale },
    };
    const x0 = Math.min(SHEET.w - 90, left + W * scale + gap), x1 = SHEET.w - SHEET.margin - 4;
    const y0 = Math.min(SHEET.h - 95, top + H * scale + 14), y1 = SHEET.h - SHEET.margin - 28;
    cells.iso = {
      cx: (x0 + x1) / 2, cy: (y0 + y1) / 2,
      scale: Math.min(scale, (x1 - x0) / (box.iso.w || 1), (y1 - y0) / (box.iso.h || 1)),
    };
    for (const [k, cell] of Object.entries(cells)) {
      const b = box[k], s = cell.scale;
      cell.box = b;
      cell.toSheet = ([u, v]) => [cell.cx + (u - b.x) * s, cell.cy - (v - b.y) * s];
      cell.toModel = ([x, y]) => [b.x + (x - cell.cx) / s, b.y - (y - cell.cy) / s];
    }
    return { scale, cells };
  }

  // Diâmetros (círculos inteiros) e raios (arcos) de uma vista, com linha de centro
  function circles(view, cell) {
    const found = new Map();
    for (const c of view.circles) {
      const key = [c.c[0], c.c[1], c.r].map((v) => v.toFixed(2)).join();
      const item = found.get(key) || found.set(key, { ...c, angle: 0 }).get(key);
      item.angle += c.angle;
    }
    const groups = new Map();
    let out = "";
    for (const c of found.values()) {
      const full = c.angle > 350;
      if (!full && c.angle < 30) continue;
      if (full) {
        const [x, y] = cell.toSheet(c.c), r = c.r * cell.scale + 2;
        const dash = `stroke-width="0.13" stroke-dasharray="5 1 1 1"`;
        out += line([x - r, y], [x + r, y], dash) + line([x, y - r], [x, y + r], dash);
      }
      const key = `${full ? "d" : "r"}${c.r.toFixed(2)}`;
      (groups.get(key) || groups.set(key, { full, r: c.r, list: [] }).get(key)).list.push(c);
    }
    let turn = 0;
    for (const { full, r, list } of [...groups.values()].slice(0, 8)) {
      const c = list[0], [x, y] = cell.toSheet(c.c);
      // Chamada inclinada para fora; num arco ela parte do meio dele
      const angle = full ? -((45 + 30 * turn++) * Math.PI) / 180 : Math.atan2(-(c.mid[1] - c.c[1]), c.mid[0] - c.c[0]);
      const u = [Math.cos(angle), Math.sin(angle)];
      const tip = [x + u[0] * r * cell.scale, y + u[1] * r * cell.scale];
      const elbow = [tip[0] + u[0] * 7, tip[1] + u[1] * 7];
      const side = u[0] >= 0 ? 1 : -1, end = [elbow[0] + side * 3, elbow[1]];
      const value = `${list.length > 1 ? `${list.length}× ` : ""}${full ? `⌀${num(2 * r)}` : `R${num(r)}`}`;
      out += line(tip, elbow) + line(elbow, end) + arrow(tip, elbow) + text([end[0] + side, end[1] + 1.1], value, 0, side > 0 ? "start" : "end");
    }
    return out;
  }

  Object.assign(window.Model3DStudio, {
    draft: null,

    async openDrawing() {
      const features = this.model.features.filter((f) => this.isShown(f) && f.type !== "sketch" && !f.hole);
      if (!features.length) return showToast("Não há peças sólidas visíveis para desenhar.", "info");
      this.closeDrawing();
      const panel = document.createElement("div");
      panel.className = "m3d-draft";
      panel.innerHTML = `<header>
          <strong>Desenho técnico</strong>
          <label>Escala <select class="m3d-field" data-draft="scale"><option value="">Automática</option>${SCALES.map((s) => `<option value="${s}">${scaleName(s)}</option>`).join("")}</select></label>
          <label><input type="checkbox" data-draft="hidden" checked> Linhas ocultas</label>
          <button type="button" class="m3d-btn" data-draft="dim">Cotar</button>
          <span class="m3d-draft-hint"></span>
          <button type="button" class="m3d-btn" data-draft="print">Imprimir / PDF</button>
          <button type="button" class="m3d-btn" data-draft="svg">Baixar SVG</button>
          <button type="button" class="m3d-btn" data-draft="close" aria-label="Fechar">✕</button>
        </header>
        <div class="m3d-draft-page"><div class="m3d-progress" role="progressbar"><span></span><b></b><i><em></em></i><small></small></div></div>`;
      this.root.appendChild(panel);
      const escape = (e) => {
        if (e.key !== "Escape") return;
        if (this.draft?.picks) this.pickDimension(false);
        else this.closeDrawing();
      };
      document.addEventListener("keydown", escape);
      const draft = (this.draft = { panel, escape, views: null, hidden: true, scale: 0, picks: null });
      panel.addEventListener("click", (e) => this.drawingClick(e));
      panel.addEventListener("change", (e) => {
        const key = e.target.dataset.draft;
        if (key === "scale") draft.scale = Number(e.target.value);
        if (key === "hidden") draft.hidden = e.target.checked;
        this.renderDrawing();
      });
      draft.run = { value: 0, start: Date.now(), timer: setInterval(() => this.showDrawingProgress(), 250) };
      this.drawingProgress("prepare");
      try {
        const views = await this.call("drawing", { features, meshes: this.meshesFor(features) });
        if (this.draft !== draft) return;
        clearInterval(draft.run.timer);
        draft.views = views;
        this.renderDrawing();
      } catch (e) {
        clearInterval(draft.run.timer);
        if (this.draft === draft) panel.querySelector(".m3d-draft-page").innerHTML = `<p>Não foi possível gerar o desenho: ${escapeHtml(e.message)}</p>`;
      }
    },

    closeDrawing() {
      if (!this.draft) return;
      document.removeEventListener("keydown", this.draft.escape);
      clearInterval(this.draft.run?.timer);
      // Fechar no meio do cálculo também interrompe o motor
      if (!this.draft.views) this.cancelJobs(({ op }) => op === "drawing");
      this.draft.panel.remove();
      this.draft = null;
    },

    // O motor avisa a etapa (arquivo importado, depois cada vista). Dentro da etapa o avanço é
    // estimado pelo tempo que a vista anterior levou
    drawingProgress(stage) {
      const run = this.draft?.run;
      if (!run) return;
      const stages = {
        prepare: ["Preparando as peças", 0, 8], read: ["Lendo o arquivo importado", 3, 8], sew: ["Juntando os triângulos", 8, 12],
        unify: ["Simplificando as faces", 12, 25], solid: ["Fechando o sólido", 25, 28],
        "view:front": ["Calculando a vista frontal (1 de 4)", 28, 48], "view:top": ["Calculando a vista superior (2 de 4)", 48, 68],
        "view:left": ["Calculando a vista lateral (3 de 4)", 68, 88], "view:iso": ["Calculando a perspectiva (4 de 4)", 88, 99],
      };
      if (!stages[stage]) return;
      const now = Date.now();
      const expected = run.stage?.startsWith("view:") ? Math.max(1000, now - run.since) : 5000;
      const [label, from, to] = stages[stage];
      Object.assign(run, { stage, label, from, to, since: now, expected });
      this.showDrawingProgress();
    },

    showDrawingProgress() {
      const run = this.draft?.run;
      const box = this.draft?.panel.querySelector(".m3d-progress");
      if (!run?.label || !box) return;
      const share = 0.95 * (1 - Math.exp((-2 * (Date.now() - run.since)) / run.expected));
      run.value = Math.max(run.value, run.from + (run.to - run.from) * share);
      box.querySelector("span").textContent = run.label;
      box.querySelector("b").textContent = `${Math.floor(run.value)}%`;
      box.querySelector("em").style.width = `${run.value}%`;
      box.querySelector("small").textContent = `Há ${Math.round((Date.now() - run.start) / 1000)} s · fechar (✕) cancela`;
      box.setAttribute("aria-valuenow", Math.floor(run.value));
    },

    drawingSVG() {
      const draft = this.draft;
      const { scale, cells } = (draft.layout = layout(draft.views, draft.scale));
      const m = SHEET.margin;
      let body = `<rect x="0" y="0" width="${SHEET.w}" height="${SHEET.h}" fill="#fff" stroke="none"/>
        <rect x="${m}" y="${m}" width="${SHEET.w - 2 * m}" height="${SHEET.h - 2 * m}" stroke-width="0.5"/>`;
      const paths = (list, cell) => list.map((points) => `M${points.map((p) => cell.toSheet(p).map(n).join(" ")).join("L")}`).join("");
      const names = { front: "Vista frontal", top: "Vista superior", left: "Vista lateral esquerda", iso: "Perspectiva" };
      for (const [key, cell] of Object.entries(cells)) {
        const view = draft.views[key];
        if (draft.hidden && key !== "iso") body += `<path d="${paths(view.hidden, cell)}" stroke-width="0.18" stroke-dasharray="1.6 0.8"/>`;
        body += `<path d="${paths(view.visible, cell)}" stroke-width="0.35" stroke-linecap="round" stroke-linejoin="round"/>`;
        body += text([cell.cx, cell.cy + (cell.box.h * cell.scale) / 2 + 6], names[key]);
        if (key !== "iso") body += circles(view, cell);
      }
      // Dimensões gerais: largura e altura na frontal, profundidade na superior
      const overall = (key, axis, value) => {
        const cell = cells[key], b = cell.box;
        const [x0, y0] = cell.toSheet([b.x - b.w / 2, b.y + b.h / 2]), [x1, y1] = cell.toSheet([b.x + b.w / 2, b.y - b.h / 2]);
        return axis === "x"
          ? dimension([x0, y0], [x1, y0], [x0, y0 - 9], [x1, y0 - 9], num(value))
          : dimension([x0, y1], [x0, y0], [x0 - 9, y1], [x0 - 9, y0], num(value));
      };
      body += overall("front", "x", cells.front.box.w) + overall("front", "y", cells.front.box.h) + overall("top", "y", cells.top.box.h);
      // Cotas marcadas à mão: guardadas em mm da vista, valem em qualquer escala
      (this.model.drawing?.dims || []).forEach((d, index) => {
        const cell = cells[d.view], { p, q, value } = placed(d.a, d.b, d.at);
        body += `<g data-dim="${index}"><title>Clique para remover a cota</title>${line(cell.toSheet(p), cell.toSheet(q), 'stroke="transparent" stroke-width="3"')}${dimension(cell.toSheet(d.a), cell.toSheet(d.b), cell.toSheet(p), cell.toSheet(q), num(value))}</g>`;
      });
      // Legenda
      const x = SHEET.w - m - 110, y = SHEET.h - m - 22;
      body += `<rect x="${x}" y="${y}" width="110" height="22" fill="#fff" stroke-width="0.5"/>${line([x, y + 11], [x + 110, y + 11], 'stroke-width="0.25"')}
        ${text([x + 3, y + 7], this.model.name, 0, "start")}${text([x + 107, y + 7], new Date().toLocaleDateString("pt-BR"), 0, "end")}
        ${text([x + 3, y + 18], `Escala ${scaleName(scale)}`, 0, "start")}${text([x + 55, y + 18], "Unidade: mm")}${text([x + 107, y + 18], "1º diedro", 0, "end")}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}mm" height="${SHEET.h}mm" viewBox="0 0 ${SHEET.w} ${SHEET.h}" fill="none" stroke="#000" stroke-width="0.18" font-family="Arial, sans-serif">${body}</svg>`;
    },

    renderDrawing() {
      if (!this.draft?.views) return;
      this.draft.panel.querySelector(".m3d-draft-page").innerHTML = this.drawingSVG();
    },

    // Liga ou desliga a marcação de cota
    pickDimension(on) {
      const draft = this.draft;
      draft.picks = on ? [] : null;
      draft.panel.querySelector('[data-draft="dim"]').classList.toggle("on", on);
      draft.panel.querySelector(".m3d-draft-hint").textContent = on ? "Clique no primeiro ponto" : "";
      draft.panel.querySelectorAll(".m3d-draft-mark").forEach((node) => node.remove());
      draft.panel.querySelector(".m3d-draft-page").classList.toggle("picking", on);
    },

    drawingClick(e) {
      const draft = this.draft;
      const action = e.target.closest("button")?.dataset.draft;
      if (action === "close") return this.closeDrawing();
      if (!draft.views) return;
      if (action === "dim") return this.pickDimension(!draft.picks);
      if (action === "svg") return this.saveDrawing();
      if (action === "print") return this.printDrawing();
      const svg = e.target.closest("svg");
      if (!svg?.parentElement.classList.contains("m3d-draft-page")) return;
      if (!draft.picks) {
        const dim = e.target.closest("[data-dim]");
        if (!dim) return;
        this.model.drawing.dims.splice(Number(dim.dataset.dim), 1);
        this.save();
        return this.renderDrawing();
      }
      const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const sheet = [at.x, at.y];
      const hint = draft.panel.querySelector(".m3d-draft-hint");
      if (draft.picks.length === 2) {
        const [a, b] = draft.picks;
        const cell = draft.layout.cells[a.view];
        ((this.model.drawing ||= {}).dims ||= []).push({ view: a.view, a: a.point, b: b.point, at: cell.toModel(sheet) });
        this.save();
        this.pickDimension(false);
        return this.renderDrawing();
      }
      // Gruda no vértice ou centro mais próximo
      let best = null;
      for (const [view, cell] of Object.entries(draft.layout.cells)) {
        if (view === "iso" || (draft.picks.length && view !== draft.picks[0].view)) continue;
        const data = draft.views[view];
        const points = [...(draft.hidden ? [...data.visible, ...data.hidden] : data.visible).flatMap((l) => [l[0], l.at(-1)]), ...data.circles.map((c) => c.c)];
        for (const point of points) {
          const d = dist(cell.toSheet(point), sheet);
          if (d < 4 && (!best || d < best.d)) best = { view, point, d };
        }
      }
      if (!best) return (hint.textContent = "Clique perto de um canto ou de um centro, na mesma vista");
      draft.picks.push(best);
      const [x, y] = draft.layout.cells[best.view].toSheet(best.point);
      svg.insertAdjacentHTML("beforeend", `<circle class="m3d-draft-mark" cx="${n(x)}" cy="${n(y)}" r="1.2" fill="#f97316" stroke="none"/>`);
      hint.textContent = draft.picks.length === 1 ? "Clique no segundo ponto" : "Clique onde a cota deve ficar";
    },

    saveDrawing() {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([this.drawingSVG()], { type: "image/svg+xml" }));
      link.download = `${this.model.name.replace(/[^\p{L}\p{N}_-]+/gu, "_")}_desenho.svg`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },

    // Impressão numa moldura escondida: no diálogo dá para salvar como PDF
    printDrawing() {
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;width:0;height:0;border:0";
      frame.onload = () => {
        frame.contentWindow.onafterprint = () => frame.remove();
        frame.contentWindow.focus();
        frame.contentWindow.print();
      };
      frame.srcdoc = `<!doctype html><title>${escapeHtml(this.model.name)}</title><style>@page{size:A4 landscape;margin:0}body{margin:0}svg{display:block}</style>${this.drawingSVG()}`;
      document.body.appendChild(frame);
    },
  });
})();
