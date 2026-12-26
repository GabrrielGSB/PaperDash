// Desenho técnico 2D: vistas em 1º diedro, cortes, detalhes e vistas auxiliares, cotas presas à peça,
// tolerâncias, anotações, balões com lista de materiais, legenda e exportação. A folha é montada no
// drawing-sheet.js e tudo o que o usuário faz aqui fica em model.drawing.
(() => {
  const D = globalThis.DrawingSheet, { num, dist } = D;
  const esc = (v) => escapeHtml(String(v ?? ""));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const FASTENERS = ["capscrew", "flatscrew", "hexbolt", "setscrew", "nut", "locknut", "washer", "dowel"];

  // Ferramentas: o que cada uma pede, clique a clique. "ponto" gruda num canto; "reta", numa aresta;
  // "borda", em qualquer ponto de um traço; "livre" é onde se clicar
  const TOOLS = {
    linear: { group: "Cotar", label: "Distância", steps: [["ponto", "Clique no primeiro ponto"], ["ponto", "Clique no segundo ponto"], ["livre", "Clique onde a cota deve ficar"]] },
    chain: { group: "Cotar", label: "Em cadeia", many: true, steps: [["ponto", "Clique nos pontos, um a um; Enter ou “Pronto” termina"], ["livre", "Clique onde as cotas devem ficar"]] },
    base: { group: "Cotar", label: "Por linha de base", many: true, steps: [["ponto", "Clique primeiro na base e depois nos outros pontos; Enter ou “Pronto” termina"], ["livre", "Clique onde as cotas devem ficar"]] },
    angle: { group: "Cotar", label: "Ângulo", steps: [["reta", "Clique na primeira aresta"], ["reta", "Clique na segunda aresta"], ["livre", "Clique onde a cota deve ficar"]] },
    section: { group: "Vista", label: "Corte", steps: [["solto", "Clique onde a linha de corte começa (gruda em cantos e centros)"], ["solto", "Clique onde ela termina"], ["livre", "Clique do lado para onde se olha"]] },
    detail: { group: "Vista", label: "Detalhe ampliado", steps: [["solto", "Clique no meio do detalhe"], ["livre", "Clique até onde o círculo vai"]] },
    aux: { group: "Vista", label: "Auxiliar", steps: [["reta", "Clique na aresta inclinada que a vista deve mostrar de frente"], ["livre", "Clique do lado para onde se olha"]] },
    note: { group: "Anotar", label: "Texto ou chamada", steps: [["qualquer", "Clique no ponto a chamar; fora das vistas, o texto fica solto"], ["livre", "Clique onde o texto deve ficar"]] },
    balloon: { group: "Anotar", label: "Balão", steps: [["ponto", "Clique num canto da peça"], ["livre", "Clique onde o balão deve ficar"]] },
    balloons: { group: "Anotar", label: "Balões automáticos" },
    gdt: { group: "Anotar", label: "Tolerância geométrica", steps: [["borda", "Clique no contorno que recebe a tolerância"], ["livre", "Clique onde o quadro deve ficar"]] },
    datum: { group: "Anotar", label: "Referência (letra)", steps: [["borda", "Clique no contorno de referência"], ["livre", "Clique onde a letra deve ficar"]] },
    finish: { group: "Anotar", label: "Acabamento superficial", steps: [["borda", "Clique no contorno acabado"], ["livre", "Clique onde o símbolo deve ficar"]] },
  };
  const NAMES = { linear: "Cota", chain: "Cotas em cadeia", base: "Cotas por linha de base", angle: "Cota de ângulo", note: "Texto", balloon: "Balão", gdt: "Tolerância geométrica", datum: "Referência", finish: "Acabamento superficial" };
  // Notas e quadros guardam o deslocamento em mm de papel; as cotas, em mm da vista
  const onPaper = (item) => !["linear", "chain", "base", "angle"].includes(item.type);

  Object.assign(window.Model3DStudio, {
    draft: null,

    async openDrawing() {
      const features = this.model.features.filter((f) => this.isShown(f) && !this.isFlat(f) && !f.hole);
      if (!features.length) return showToast("Não há peças sólidas visíveis para desenhar.", "info");
      this.closeDrawing();
      this.closeTool?.();
      const panel = document.createElement("div");
      panel.className = "m3d-draft";
      const menu = (group) => `<select class="m3d-field" data-draft-tool aria-label="${group}"><option value="">${group}…</option>${Object.entries(TOOLS).filter(([, t]) => t.group === group).map(([id, t]) => `<option value="${id}">${t.label}</option>`).join("")}</select>`;
      panel.innerHTML = `<header>
          <strong>Desenho técnico</strong>
          ${menu("Vista")}${menu("Cotar")}${menu("Anotar")}
          <button type="button" class="m3d-btn" data-draft="sheet">Folha e legenda</button>
          <button type="button" class="m3d-btn" data-draft="undo" title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
          <button type="button" class="m3d-btn" data-draft="redo" title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button>
          <span class="m3d-draft-hint" role="status"></span>
          <button type="button" class="m3d-btn on" data-draft="ready" hidden>Pronto</button>
          <select class="m3d-field" data-draft-export aria-label="Exportar"><option value="">Exportar…</option><option value="print">Imprimir ou PDF</option><option value="svg">SVG</option><option value="dxf">DXF da folha</option><option value="real">DXF de uma vista em tamanho real</option></select>
          <button type="button" class="m3d-btn" data-draft="close" aria-label="Fechar">✕</button>
        </header>
        <div class="m3d-draft-body"><div class="m3d-draft-page"><div class="m3d-progress" role="progressbar"><span></span><b></b><i><em></em></i><small></small></div></div><aside class="m3d-draft-edit" hidden></aside></div>`;
      this.root.appendChild(panel);
      const keys = (e) => this.drawingKey(e);
      document.addEventListener("keydown", keys, true);
      const doc = (this.model.drawing ||= {});
      doc.items ||= [];
      doc.views ||= [];
      const draft = (this.draft = { panel, keys, features, data: {}, anchors: [], tool: null, picks: [], selected: null, undo: [], redo: [], fields: {} });
      panel.addEventListener("click", (e) => this.drawingClick(e));
      panel.addEventListener("pointerdown", (e) => this.drawingDrag(e));
      panel.addEventListener("change", (e) => this.drawingChange(e));
      if (await this.computeViews()) {
        this.adoptOldDimensions();
        this.renderDrawing();
        this.fillDrawingFields().then(() => { if (this.draft === draft) this.renderDrawing(); });
      }
    },

    closeDrawing() {
      const draft = this.draft;
      if (!draft) return;
      document.removeEventListener("keydown", draft.keys, true);
      clearInterval(draft.run?.timer);
      // Fechar no meio do cálculo também interrompe o motor
      if (draft.run) this.cancelJobs(({ op }) => op === "drawing");
      draft.panel.remove();
      this.draft = null;
    },

    /* ---------------- vistas pedidas ao motor ---------------- */
    // Só as que ainda não foram calculadas
    async computeViews() {
      const doc = this.model.drawing, held = doc.views.filter((v) => v.pts);
      // Linhas de corte presas a cantos: primeiro as vistas inteiras, para saber onde os cantos estão agora
      if (!this.draft.anchors.length && held.length) {
        if (!(await this.requestViews([...Object.keys(D.CAMERAS)]))) return false;
        for (const v of held) this.followCorners(v);
        this.dropChangedSections();
      }
      return this.requestViews();
    },
    followCorners(view) {
      const draft = this.draft, doc = this.model.drawing, camera = D.cameraOf(view.from, doc);
      if (!camera || !draft.data[view.from]) return;
      const [a, b] = view.pts.map((pt) => D.resolve(pt, view.from, draft.data, draft.anchors, doc));
      if (a.lost || b.lost || dist(a.p, b.p) < 1e-6 || (dist(a.p, view.a) < 1e-6 && dist(b.p, view.b) < 1e-6)) return;
      const next = D.cameraFrom(camera, a.p, b.p, view.flip);
      Object.assign(view, { a: a.p, b: b.p, side: next.side, camera: { dir: next.dir, x: next.x }, point: next.point });
    },
    async requestViews(only) {
      const draft = this.draft, doc = this.model.drawing, offsets = doc.exploded ? Object.fromEntries(this.explodeOffsets()) : null;
      const whole = draft.features.filter((f) => f.type === "standard" && FASTENERS.includes(f.params.kind)).map((f) => f.id);
      const wanted = [
        ...Object.entries(D.CAMERAS).map(([key, c]) => ({ key, dir: c.dir, x: c.x, hidden: key !== "iso", ...(key === "iso" && offsets && { shift: offsets }) })),
        ...doc.views.filter((v) => v.type !== "detail").map((v) => ({ key: v.id, dir: v.camera.dir, x: v.camera.x, hidden: v.type === "aux", ...(v.type === "section" && { cut: { point: v.point, whole: v.all ? [] : whole } }) })),
      ].filter((v) => !draft.data[v.key] && (!only || only.includes(v.key)));
      if (!wanted.length) return true;
      const page = draft.panel.querySelector(".m3d-draft-page");
      if (!page.querySelector(".m3d-progress")) page.insertAdjacentHTML("beforeend", '<div class="m3d-progress over" role="progressbar"><span></span><b></b><i><em></em></i><small></small></div>');
      draft.run = { value: 0, start: Date.now(), keys: wanted.map((v) => v.key), timer: setInterval(() => this.showDrawingProgress(), 250) };
      this.drawingProgress("prepare");
      try {
        const out = await this.call("drawing", { features: draft.features, meshes: this.meshesFor(draft.features), views: wanted, anchors: !draft.anchors.length });
        if (this.draft !== draft) return false;
        Object.assign(draft.data, out.views);
        if (out.anchors.length) draft.anchors = out.anchors;
        if (offsets && out.views.iso) out.views.iso.shift = offsets;
        return true;
      } catch (e) {
        if (this.draft === draft) {
          if (Object.keys(draft.data).length) showToast(`Não foi possível gerar a vista: ${e.message}`, "error");
          else page.innerHTML = `<p>Não foi possível gerar o desenho: ${esc(e.message)}</p>`;
        }
        return false;
      } finally {
        clearInterval(draft.run?.timer);
        draft.run = null;
        page.querySelector(".m3d-progress.over")?.remove();
      }
    },
    // O motor avisa a etapa (arquivo importado, depois cada vista). Dentro da etapa o avanço é
    // estimado pelo tempo que a vista anterior levou
    drawingProgress(stage) {
      const run = this.draft?.run;
      if (!run) return;
      const fixed = { prepare: ["Preparando as peças", 0, 8], read: ["Lendo o arquivo importado", 3, 8], sew: ["Juntando os triângulos", 8, 12], unify: ["Simplificando as faces", 12, 25], solid: ["Fechando o sólido", 25, 28] };
      let found = fixed[stage];
      if (!found && stage.startsWith("view:")) {
        const key = stage.slice(5), i = run.keys.indexOf(key), share = 71 / run.keys.length, def = this.model.drawing.views.find((v) => v.id === key);
        const name = D.CAMERAS[key]?.name.toLowerCase() || (def?.type === "section" ? `corte ${def.letter}-${def.letter}` : `vista ${def?.letter || ""}`);
        found = [`Calculando: ${name} (${i + 1} de ${run.keys.length})`, 28 + i * share, 28 + (i + 1) * share];
      }
      if (!found) return;
      const now = Date.now(), expected = run.stage?.startsWith("view:") ? Math.max(1000, now - run.since) : 5000, [label, from, to] = found;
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

    /* ---------------- documento ---------------- */
    // Cotas dos desenhos feitos antes de elas se prenderem à peça
    adoptOldDimensions() {
      const doc = this.model.drawing, draft = this.draft;
      for (const d of doc.dims || []) {
        const pts = [d.a, d.b].map((p) => D.refOf(p, d.view, draft.data, draft.anchors, doc));
        doc.items.push({ id: this.uid("i"), type: "linear", view: d.view, pts, axis: D.axisFor([d.a, d.b], d.at), off: [d.at[0] - d.a[0], d.at[1] - d.a[1]] });
      }
      if (doc.dims) { delete doc.dims; this.save(); }
    },
    async fillDrawingFields() {
      const draft = this.draft, solid = draft.features.filter((f) => !this.isSurface?.(f)), kinds = new Set(solid.map((f) => this.MATERIALS[this.materialKey(f)][0]));
      Object.assign(draft.fields, { title: this.model.name, date: new Date().toLocaleDateString("pt-BR"), sheet: "1/1", material: kinds.size === 1 ? [...kinds][0] : kinds.size ? "Vários" : "" });
      const grams = await Promise.all(solid.map(async (f) => ((await this.massOf(f)).volume / 1000) * this.densityOf(f))).then((list) => list.reduce((a, b) => a + b, 0), () => 0);
      if (grams) draft.fields.mass = grams >= 1000 ? `${num(grams / 1000, 3)} kg` : `${num(grams, 1)} g`;
    },
    drawingContext() {
      const doc = this.model.drawing, own = Object.fromEntries(Object.entries(doc.fields || {}).filter(([, v]) => v !== ""));
      return { data: this.draft.data, anchors: this.draft.anchors, doc, rows: this.bomRows(), fields: { ...this.draft.fields, ...own } };
    },
    renderDrawing() {
      const draft = this.draft;
      if (!draft?.data.front) return;
      draft.sheet = D.compose(this.drawingContext());
      const page = draft.panel.querySelector(".m3d-draft-page"), busy = page.querySelector(".m3d-progress.over");
      page.innerHTML = D.toSVG(draft.sheet);
      if (busy) page.appendChild(busy);
      page.querySelectorAll(`[data-item="${draft.selected?.item}"], [data-view="${draft.selected?.view}"]`).forEach((g) => g.classList.add("chosen"));
      this.markPicks();
      draft.panel.querySelector('[data-draft="undo"]').disabled = !draft.undo.length;
      draft.panel.querySelector('[data-draft="redo"]').disabled = !draft.redo.length;
    },
    // Toda mudança na folha passa por aqui: guarda como estava, salva e redesenha
    changeDrawing(change) {
      const draft = this.draft;
      draft.undo.push(JSON.stringify(this.model.drawing));
      if (draft.undo.length > 100) draft.undo.shift();
      draft.redo = [];
      change(this.model.drawing);
      this.save();
      this.renderDrawing();
      this.renderDrawingEdit();
    },
    async stepDrawing(back) {
      const draft = this.draft, from = back ? draft.undo : draft.redo, to = back ? draft.redo : draft.undo;
      if (!from.length) return;
      const was = this.model.drawing.exploded;
      to.push(JSON.stringify(this.model.drawing));
      this.model.drawing = JSON.parse(from.pop());
      if (!!was !== !!this.model.drawing.exploded) delete draft.data.iso;
      this.dropChangedSections();
      draft.selected = null;
      this.save();
      if (await this.computeViews()) { this.renderDrawing(); this.renderDrawingEdit(); }
    },
    // Cortes com a linha ou o lado mudados precisam de outra conta
    dropChangedSections() {
      const draft = this.draft;
      for (const v of this.model.drawing.views) {
        const key = JSON.stringify([v.camera, v.point, v.all]);
        if (draft.data[v.id] && draft.made?.[v.id] && draft.made[v.id] !== key) delete draft.data[v.id];
        (draft.made ||= {})[v.id] = key;
      }
    },

    /* ---------------- ferramentas ---------------- */
    startDrawingTool(type) {
      const draft = this.draft;
      this.stopDrawingTool();
      if (type === "balloons") return this.autoBalloons();
      draft.tool = { type, def: TOOLS[type], step: 0 };
      draft.selected = null;
      this.renderDrawingEdit();
      this.renderDrawing();
      this.drawingHint();
      draft.panel.querySelector(".m3d-draft-page").classList.add("picking");
    },
    stopDrawingTool() {
      const draft = this.draft;
      draft.tool = null;
      draft.picks = [];
      draft.panel.querySelector(".m3d-draft-page").classList.remove("picking");
      this.markPicks();
      this.drawingHint();
    },
    drawingHint(extra) {
      const { panel, tool, picks } = this.draft;
      panel.querySelector(".m3d-draft-hint").textContent = extra || (tool ? tool.def.steps[tool.step][1] : "");
      panel.querySelector('[data-draft="ready"]').hidden = !(tool?.def.many && tool.step === 0 && picks.length > 1);
    },
    markPicks() {
      const { panel, sheet, picks } = this.draft, svg = panel.querySelector(".m3d-draft-page svg");
      if (!svg || !sheet) return;
      svg.querySelectorAll(".m3d-draft-mark").forEach((node) => node.remove());
      for (const pick of picks) {
        const S = sheet.cells[pick.view]?.toSheet || ((p) => p), points = (pick.line || [pick.p]).map(S);
        svg.insertAdjacentHTML("beforeend", points.length > 1 ? `<line class="m3d-draft-mark" x1="${points[0][0]}" y1="${points[0][1]}" x2="${points[1][0]}" y2="${points[1][1]}" stroke="#f97316" stroke-width="0.9"/>` : `<circle class="m3d-draft-mark" cx="${points[0][0]}" cy="${points[0][1]}" r="1.2" fill="#f97316" stroke="none"/>`);
      }
    },

    // O que há perto do ponto clicado na folha. `only`: vista em que a ferramenta começou
    snapOnSheet(at, kind, only) {
      const { data, sheet } = this.draft, doc = this.model.drawing;
      let best = null;
      for (const cell of Object.values(sheet.cells)) {
        if (only && cell.key !== only) continue;
        const def = cell.def, view = data[def?.type === "detail" ? def.from : cell.key], inside = (p) => def?.type !== "detail" || dist(p, def.c) <= def.r * 1.001;
        const lines = doc.nohidden || cell.key === "iso" || def?.type === "section" ? view.visible : [...view.visible, ...view.hidden];
        const offer = (p, d, more) => { if (inside(p) && (!best || d < best.d)) best = { view: cell.key, p, d, ...more }; };
        if (kind !== "reta") {
          for (const p of [...lines.flatMap((l) => [l[0], l.at(-1)]), ...(view.circles || []).map((c) => c.c)]) { const d = dist(cell.toSheet(p), at); if (d < 4) offer(p, d); }
        }
        if (kind === "reta" || (kind === "borda" && !best)) for (const line of lines) {
          if (kind === "reta" && line.length !== 2) continue;
          for (let i = 0; i + 1 < line.length; i++) {
            const [a, b] = [cell.toSheet(line[i]), cell.toSheet(line[i + 1])], v = [b[0] - a[0], b[1] - a[1]], l2 = v[0] ** 2 + v[1] ** 2;
            if (l2 < 1e-9) continue;
            const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * v[0] + (at[1] - a[1]) * v[1]) / l2)), foot = [a[0] + v[0] * t, a[1] + v[1] * t], d = dist(foot, at);
            if (d < 3) offer(cell.toModel(foot), d, kind === "reta" ? { line: [line[0], line[1]] } : { free: true });
          }
        }
      }
      return best;
    },
    cellAt(at) {
      return Object.values(this.draft.sheet.cells).find((c) => Math.abs(at[0] - c.cx) <= (c.box.w * c.scale) / 2 + 6 && Math.abs(at[1] - c.cy) <= (c.box.h * c.scale) / 2 + 6);
    },

    pickOnSheet(at) {
      const draft = this.draft, { tool, picks, sheet } = draft, [kind] = tool.def.steps[tool.step], view = picks[0]?.view;
      if (kind === "livre") return this.finishDrawingTool(at);
      let found = this.snapOnSheet(at, kind, view);
      if (!found && (kind === "solto" || kind === "qualquer")) {
        const cell = view ? sheet.cells[view] : this.cellAt(at);
        if (cell) found = { view: cell.key, p: cell.toModel(at) };
        else if (kind === "qualquer") return this.finishDrawingTool(at);
      }
      if (!found) return this.drawingHint(kind === "reta" ? "Clique mais perto de uma aresta reta" : kind === "borda" ? "Clique mais perto de um traço" : kind === "solto" ? "Clique em cima de uma vista" : `Clique perto de um canto ou de um centro${view ? ", na mesma vista" : ""}`);
      const def = this.model.drawing.views.find((v) => v.id === found.view);
      if (tool.def.group === "Vista" && def?.type === "detail") return this.drawingHint("Parta de uma vista inteira, e não de um detalhe");
      if (tool.def.many && picks.some((p) => dist(p.p, found.p) < 1e-6)) return;
      picks.push(found);
      if (!tool.def.many) tool.step++;
      this.markPicks();
      this.drawingHint();
    },
    readyDrawingTool() {
      const { tool, picks } = this.draft;
      if (!tool?.def.many || tool.step || picks.length < 2) return;
      tool.step = 1;
      this.drawingHint();
    },

    nextLetter(type) {
      const doc = this.model.drawing, used = new Set(type === "datum" ? doc.items.filter((i) => i.type === "datum").map((i) => i.letter) : doc.views.map((v) => v.letter));
      return [...D.LETTERS].find((l) => !used.has(l)) || "Z";
    },
    async finishDrawingTool(at) {
      const draft = this.draft, { tool, picks, sheet } = draft, doc = this.model.drawing, { type } = tool;
      const cell = sheet.cells[picks[0]?.view], model = cell?.toModel(at), ref = (p, view = picks[0].view) => D.refOf(p, view, draft.data, draft.anchors, doc);
      const add = (item) => {
        this.stopDrawingTool();
        const made = { id: this.uid("i"), type, ...item };
        draft.selected = { item: made.id };
        this.changeDrawing((d) => d.items.push(made));
        return made;
      };
      const from = (p) => [round(model[0] - p[0]), round(model[1] - p[1])], paper = (p) => { const s = cell.toSheet(p); return [round(at[0] - s[0]), round(at[1] - s[1])]; };
      if (["linear", "chain", "base"].includes(type)) {
        const points = picks.map((p) => p.p);
        return add({ view: cell.key, pts: points.map((p) => ref(p)), axis: D.axisFor(points, model), off: from(points[0]) });
      }
      if (type === "angle") {
        const pts = picks.flatMap((p) => p.line), found = D.angleBetween(pts, model);
        if (!found) { this.stopDrawingTool(); return showToast("As duas arestas são paralelas: não há ângulo entre elas.", "info"); }
        return add({ view: cell.key, pts: pts.map((p) => ref(p)), off: from(found.c) });
      }
      if (type === "note") {
        if (!picks.length) return add({ at: at.map(round), text: "Texto" });
        // Num círculo a chamada já nasce com o diâmetro
        const circle = (draft.data[cell.def?.type === "detail" ? cell.def.from : cell.key].circles || []).filter((c) => c.angle > 350 && (dist(c.c, picks[0].p) < 1e-6 || Math.abs(dist(c.c, picks[0].p) - c.r) < 1e-3))[0];
        return add({ view: cell.key, pts: [ref(picks[0].p)], off: paper(picks[0].p), text: circle ? `⌀${num(circle.r * 2)}` : "Texto" });
      }
      if (type === "balloon") {
        const pt = ref(picks[0].p);
        if (!pt.ref) { this.drawingHint("Clique num canto que seja de uma peça"); draft.picks = []; tool.step = 0; return this.markPicks(); }
        return add({ view: cell.key, pts: [pt], off: paper(picks[0].p), part: pt.ref.f });
      }
      if (["gdt", "datum", "finish"].includes(type)) {
        const extra = { gdt: { symbol: "pos", value: "0,1", datums: "" }, datum: { letter: this.nextLetter("datum") }, finish: { value: "Ra 3,2", kind: "machined" } }[type];
        return add({ view: cell.key, pts: [ref(picks[0].p)], off: paper(picks[0].p), ...extra });
      }
      /* vistas novas */
      let view;
      if (type === "detail") {
        const r = dist(model, picks[0].p);
        if (r * cell.scale < 2) return this.drawingHint("O círculo ficou pequeno demais: clique mais longe do meio");
        view = { type, from: cell.key, c: picks[0].p.map(round), r: round(r), factor: 2, letter: this.nextLetter() };
      } else {
        const [a, b] = type === "aux" ? picks[0].line : picks.map((p) => p.p);
        if (dist(a, b) < 1e-6) return this.stopDrawingTool();
        const e = D.unit([b[0] - a[0], b[1] - a[1]]), flip = (model[0] - a[0]) * -e[1] + (model[1] - a[1]) * e[0] < 0;
        const camera = D.cameraFrom(D.cameraOf(cell.key, doc), a, b, flip);
        view = { type, from: cell.key, a, b, flip, side: camera.side, camera: { dir: camera.dir, x: camera.x }, point: camera.point, letter: this.nextLetter(), pts: [ref(a), ref(b)] };
      }
      view.id = this.uid("v");
      this.stopDrawingTool();
      draft.undo.push(JSON.stringify(doc));
      draft.redo = [];
      doc.views.push(view);
      this.dropChangedSections();
      if (!(await this.computeViews())) {
        if (this.draft !== draft) return;
        doc.views = doc.views.filter((v) => v !== view);
        draft.undo.pop();
        return;
      }
      draft.selected = { view: view.id };
      this.save();
      this.renderDrawing();
      this.renderDrawingEdit();
    },

    // Um balão por linha da lista, em volta da perspectiva (ou da frontal, sem ela)
    autoBalloons() {
      const draft = this.draft, doc = this.model.drawing, cell = draft.sheet.cells.iso || draft.sheet.cells.front, view = cell && draft.data[cell.key];
      if (!cell) return showToast("Mostre a perspectiva para numerar as peças.", "info");
      const seen = new Set(view.visible.flatMap((l) => [l[0], l.at(-1)]).map((p) => p.map((v) => v.toFixed(2)).join())), made = [];
      for (const row of this.bomRows()) {
        if (doc.items.some((i) => i.type === "balloon" && row.tops.includes(i.part))) continue;
        const spots = draft.anchors.filter((a) => row.tops.includes(a.id)).flatMap((a) => a.points.map((q, i) => ({ a, p: D.project(D.CAMERAS[cell.key], q.map((v, k) => v + (view.shift?.[a.id]?.[k] || 0))) })));
        const visible = spots.filter((s) => seen.has(s.p.map((v) => v.toFixed(2)).join()));
        const center = [cell.box.x, cell.box.y], best = (visible.length ? visible : spots).sort((p, q) => dist(q.p, center) - dist(p.p, center))[0];
        if (best) made.push({ row, ...best, sheet: cell.toSheet(best.p) });
      }
      if (!made.length) return showToast("Todas as peças já têm balão.", "info");
      const rx = (cell.box.w * cell.scale) / 2 + 9, ry = (cell.box.h * cell.scale) / 2 + 9;
      // Na ordem do ângulo e afastados entre si, para as linhas não se cruzarem
      made.forEach((m) => { m.angle = Math.atan2(m.sheet[1] - cell.cy, m.sheet[0] - cell.cx); });
      made.sort((a, b) => a.angle - b.angle);
      const gap = Math.min(0.42, (Math.PI * 2) / made.length);
      made.forEach((m, i) => { if (i) m.angle = Math.max(m.angle, made[i - 1].angle + gap); });
      this.changeDrawing((d) => made.forEach((m) => d.items.push({ id: this.uid("i"), type: "balloon", view: cell.key, part: m.a.id, pts: [D.refOf(m.p, cell.key, draft.data, draft.anchors, doc)], off: [round(cell.cx + rx * Math.cos(m.angle) - m.sheet[0]), round(cell.cy + ry * Math.sin(m.angle) - m.sheet[1])] })));
      if (!doc.table) this.changeDrawing((d) => { d.table = true; });
    },

    /* ---------------- cliques, arraste e teclado ---------------- */
    sheetPoint(e) {
      const svg = this.draft.panel.querySelector(".m3d-draft-page svg"), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      return [p.x, p.y];
    },
    drawingClick(e) {
      const draft = this.draft, action = e.target.closest("button")?.dataset.draft;
      if (action === "close") return this.closeDrawing();
      if (!draft.data.front || draft.run) return;
      if (action === "sheet") { draft.selected = draft.selected?.sheet ? null : { sheet: true }; this.stopDrawingTool(); this.renderDrawing(); return this.renderDrawingEdit(); }
      if (action === "undo" || action === "redo") return this.stepDrawing(action === "undo");
      if (action === "ready") return this.readyDrawingTool();
      if (action) return this.drawingEditClick(action);
      if (draft.dragged) { draft.dragged = false; return; }
      if (!e.target.closest(".m3d-draft-page svg")) return;
      if (draft.tool) return this.pickOnSheet(this.sheetPoint(e));
      const item = e.target.closest("[data-item]"), view = e.target.closest("[data-view]"), block = e.target.closest("[data-block]");
      draft.selected = item ? { item: item.dataset.item } : view ? { view: view.dataset.view } : block ? { sheet: true } : null;
      this.renderDrawing();
      this.renderDrawingEdit();
    },
    drawingDrag(down) {
      const draft = this.draft;
      if (down.button !== 0 || draft.tool || draft.run || !draft.sheet || !down.target.closest(".m3d-draft-page svg")) return;
      const doc = this.model.drawing, item = doc.items.find((i) => i.id === down.target.closest("[data-item]")?.dataset.item), key = !item && down.target.closest("[data-view]")?.dataset.view;
      if (!item && !key) return;
      const start = this.sheetPoint(down), before = JSON.stringify(doc), was = item ? clone(item) : clone(doc.pos || {}), cell = draft.sheet.cells[item ? item.view : key];
      let moved = false;
      draft.dragged = false;
      const move = (e) => {
        const at = this.sheetPoint(e), d = [at[0] - start[0], at[1] - start[1]];
        if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return;
        moved = true;
        if (item) {
          if (item.at) item.at = [round(was.at[0] + d[0]), round(was.at[1] + d[1])];
          else if (onPaper(item)) item.off = [round(was.off[0] + d[0]), round(was.off[1] + d[1])];
          else item.off = [round(was.off[0] + d[0] / cell.scale), round(was.off[1] - d[1] / cell.scale)];
        } else {
          // A superior e a lateral ficam alinhadas com a frontal, que leva as duas
          const pos = (doc.pos ||= {}), shift = (k, x, y) => { pos[k] = [round((was[k]?.[0] || 0) + x), round((was[k]?.[1] || 0) + y)]; };
          if (key === "front") ["front", "top", "left"].forEach((k) => shift(k, d[0], d[1]));
          else if (key === "top") shift(key, 0, d[1]);
          else if (key === "left") shift(key, d[0], 0);
          else shift(key, d[0], d[1]);
        }
        this.renderDrawing();
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        if (!moved || this.draft !== draft) return;
        draft.dragged = true;
        setTimeout(() => { draft.dragged = false; }, 50);
        draft.undo.push(before);
        draft.redo = [];
        this.save();
        this.renderDrawing();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
    },
    drawingKey(e) {
      const draft = this.draft, typing = e.target.closest?.("input, textarea, select");
      if (!draft || !draft.panel.isConnected) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        if (typing && draft.panel.contains(typing)) return typing.blur();
        if (draft.tool) return this.stopDrawingTool();
        if (draft.selected) { draft.selected = null; this.renderDrawing(); return this.renderDrawingEdit(); }
        return this.closeDrawing();
      }
      if (typing) return;
      if (e.key === "Enter" && draft.tool) { e.preventDefault(); return this.readyDrawingTool(); }
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) { e.preventDefault(); e.stopPropagation(); return this.stepDrawing(key === "z" && !e.shiftKey); }
      if ((e.key === "Delete" || e.key === "Backspace") && draft.selected && !draft.selected.sheet) { e.preventDefault(); e.stopPropagation(); this.drawingEditClick("remove"); }
    },

    /* ---------------- edição do que foi escolhido ---------------- */
    renderDrawingEdit() {
      const draft = this.draft, doc = this.model.drawing, box = draft.panel.querySelector(".m3d-draft-edit"), s = draft.selected;
      const item = doc.items.find((i) => i.id === s?.item), view = doc.views.find((v) => v.id === s?.view), base = D.CAMERAS[s?.view];
      const field = (key, label, value, extra = "") => `<label><span>${label}</span><input class="m3d-field" data-edit="${key}" value="${esc(value)}" ${extra}></label>`;
      const choose = (key, label, value, options) => `<label><span>${label}</span><select class="m3d-field" data-edit="${key}">${options.map(([v, l]) => `<option value="${esc(v)}"${String(value ?? "") === String(v) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
      const check = (key, label, on) => `<label class="check"><input type="checkbox" data-edit="${key}"${on ? " checked" : ""}><span>${label}</span></label>`;
      const button = (action, label, danger) => `<button type="button" class="m3d-btn${danger ? " danger" : ""}" data-draft="${action}">${label}</button>`;
      let html = "";
      if (item) {
        const lost = draft.sheet.lost.includes(item.id);
        html = `<h4>${NAMES[item.type]}</h4>${lost ? "<p>A peça ou o canto desta anotação não existe mais. Remova e marque de novo.</p>" : ""}`;
        if (!onPaper(item)) html += `${field("prefix", "Antes do valor", item.prefix, 'placeholder="4×, M…"')}${field("text", "No lugar do valor", item.text, 'placeholder="medida real"')}
          ${choose("tol", "Tolerância", item.tol, [["", "Nenhuma"], ["pm", "± simétrica"], ["updown", "Superior e inferior"], ["fit", "Ajuste"]])}
          ${item.tol === "pm" ? field("up", "±", item.up) : item.tol === "updown" ? field("up", "Superior", item.up) + field("low", "Inferior", item.low) : item.tol === "fit" ? field("fit", "Ajuste", item.fit, 'placeholder="H7, g6…"') : ""}
          ${["linear", "chain", "base"].includes(item.type) ? choose("axis", "Direção", item.axis, [["x", "Horizontal"], ["y", "Vertical"], ["free", "Entre os pontos"]]) : ""}`;
        else if (item.type === "note") html += `<label class="tall"><span>Texto</span><textarea class="m3d-field" rows="4" data-edit="text">${esc(item.text)}</textarea></label>${field("size", "Altura (mm)", num(item.size || 3.2))}`;
        else if (item.type === "balloon") html += `<p>${esc(this.nameOf(item.part))}: o número vem da lista de materiais.</p>`;
        else if (item.type === "gdt") html += `${choose("symbol", "Símbolo", item.symbol, Object.entries(D.GDT).map(([k, [name]]) => [k, name]))}${field("value", "Valor", item.value)}${check("dia", "Zona cilíndrica (⌀)", item.dia)}${choose("mod", "Condição", item.mod, [["", "Nenhuma"], ["m", "Máximo material (M)"], ["l", "Mínimo material (L)"]])}${field("datums", "Referências", item.datums, 'placeholder="A B C"')}`;
        else if (item.type === "datum") html += field("letter", "Letra", item.letter, 'maxlength="2"');
        else if (item.type === "finish") html += `${field("value", "Rugosidade", item.value)}${choose("kind", "Processo", item.kind, [["machined", "Com retirada de material"], ["none", "Sem retirada de material"], ["any", "Qualquer"]])}`;
        html += `<div class="m3d-actions">${button("remove", "Remover", true)}</div>`;
      } else if (view) {
        html = `<h4>${{ section: "Corte", detail: "Detalhe", aux: "Vista auxiliar" }[view.type]}</h4>${field("letter", "Letra", view.letter, 'maxlength="2"')}
          ${view.type === "detail" ? field("factor", "Ampliação (×)", num(view.factor)) + field("r", "Raio (mm)", num(view.r)) : ""}
          ${view.type === "section" ? check("all", "Cortar também parafusos, porcas e pinos", view.all) : ""}
          <div class="m3d-actions">${view.type === "detail" ? "" : button("flip", "Olhar do outro lado")}${button("remove", "Remover", true)}</div>`;
      } else if (base) html = `<h4>${base.name}</h4><p>Arraste para mudar de lugar.</p><div class="m3d-actions">${button("remove", "Ocultar vista")}</div>`;
      else if (s?.sheet) {
        const own = doc.fields || {};
        html = `<h4>Folha</h4>${choose("sheet", "Tamanho", doc.sheet || "A4", Object.keys(D.SHEETS).map((k) => [k, k]))}${choose("portrait", "Posição", doc.portrait ? "1" : "", [["", "Deitada"], ["1", "Em pé"]])}
          ${choose("scale", "Escala", doc.scale || "", [["", `Automática (${D.scaleName(draft.sheet.scale)})`], ...D.SCALES.map((v) => [v, D.scaleName(v)])])}
          ${check("nohidden", "Linhas ocultas", !doc.nohidden)}${check("noauto", "Cotas automáticas", !doc.noauto)}${check("table", "Lista de materiais", doc.table)}${check("exploded", "Perspectiva explodida", doc.exploded)}
          ${Object.entries(D.CAMERAS).map(([k, c]) => check(`off.${k}`, c.name, !doc.off?.[k])).join("")}
          <div class="m3d-actions">${button("arrange", "Rearrumar as vistas")}</div>
          <h4>Legenda</h4>${D.FIELDS.flat().filter(([k]) => !["scale", "angle"].includes(k)).map(([k, name]) => field(`fields.${k}`, name, own[k] ?? "", `placeholder="${esc(draft.fields[k] ?? "")}"`)).join("")}`;
      }
      box.innerHTML = html;
      box.hidden = !html;
    },

    async drawingChange(e) {
      const t = e.target, draft = this.draft;
      if (t.dataset.draftTool !== undefined) { const type = t.value; t.value = ""; t.blur(); if (type && draft.data.front && !draft.run) this.startDrawingTool(type); return; }
      if (t.dataset.draftExport !== undefined) { const what = t.value; t.value = ""; t.blur(); if (what && draft.data.front) this.exportDrawing(what); return; }
      const key = t.dataset.edit;
      if (!key) return;
      const value = t.type === "checkbox" ? t.checked : t.value.trim(), s = draft.selected;
      const positive = (v, low = 0) => (read(v) > low ? read(v) : null);
      this.changeDrawing((doc) => {
        const item = doc.items.find((i) => i.id === s?.item), view = doc.views.find((v) => v.id === s?.view), put = (o, k, v) => { if (v === "" || v === false || v === null) delete o[k]; else o[k] = v; };
        if (item) {
          if (key === "size") put(item, key, positive(value, 0.5) && Math.min(30, read(value)));
          else put(item, key, key === "text" && item.type === "note" ? t.value : value);
        } else if (view) {
          if (key === "factor" || key === "r") { if (positive(value)) view[key] = Math.min(key === "factor" ? 100 : 1e5, read(value)); }
          else if (key !== "letter" || value) put(view, key, key === "letter" ? value.toUpperCase() : value);
        } else if (key.startsWith("fields.")) put((doc.fields ||= {}), key.slice(7), value);
        else if (key.startsWith("off.")) put((doc.off ||= {}), key.slice(4), !value);
        else if (key === "nohidden" || key === "noauto") put(doc, key, !value);
        else if (key === "scale") put(doc, key, Number(value) || "");
        else put(doc, key, value);
      });
      if (key === "exploded") delete draft.data.iso;
      if (key === "all") this.dropChangedSections();
      if ((key === "exploded" || key === "all") && await this.computeViews()) this.renderDrawing();
    },
    async drawingEditClick(action) {
      const draft = this.draft, s = draft.selected;
      if (action === "arrange") return this.changeDrawing((doc) => { delete doc.pos; });
      if (action === "remove") {
        draft.selected = null;
        return this.changeDrawing((doc) => {
          if (s.item) doc.items = doc.items.filter((i) => i.id !== s.item);
          else if (D.CAMERAS[s.view]) (doc.off ||= {})[s.view] = true;
          else {
            // Vão junto as vistas tiradas dela e o que estava marcado nelas
            const gone = new Set([s.view]);
            for (let again = true; again;) { again = false; for (const v of doc.views) if (gone.has(v.from) && !gone.has(v.id)) { gone.add(v.id); again = true; } }
            doc.views = doc.views.filter((v) => !gone.has(v.id));
            doc.items = doc.items.filter((i) => !gone.has(i.view));
          }
        });
      }
      if (action === "flip") {
        this.changeDrawing((doc) => {
          const v = doc.views.find((i) => i.id === s.view), camera = D.cameraFrom(D.cameraOf(v.from, doc), v.a, v.b, !v.flip);
          Object.assign(v, { flip: !v.flip, side: camera.side, camera: { dir: camera.dir, x: camera.x }, point: camera.point });
          doc.items = doc.items.filter((i) => i.view !== v.id);
          if (doc.pos) delete doc.pos[v.id];
        });
        delete draft.data[s.view];
        this.dropChangedSections();
        if (await this.computeViews()) this.renderDrawing();
      }
    },

    /* ---------------- saída ---------------- */
    exportDrawing(what) {
      const draft = this.draft, name = this.model.name.replace(/[^\p{L}\p{N}_-]+/gu, "_");
      if (what === "print") return this.printDrawing();
      if (what === "svg") return this.download(new Blob([D.toSVG(draft.sheet, true)], { type: "image/svg+xml" }), `${name}_desenho.svg`);
      if (what === "dxf") return this.download(new Blob([D.toDXF(draft.sheet)], { type: "image/vnd.dxf" }), `${name}_desenho.dxf`);
      const key = draft.selected?.view || "front", def = this.model.drawing.views.find((v) => v.id === key), view = draft.data[def?.type === "detail" ? def.from : key];
      const label = def ? `${def.type === "section" ? "corte" : "vista"}_${def.letter}` : { front: "frontal", top: "superior", left: "lateral", iso: "perspectiva" }[key];
      this.download(new Blob([D.viewDXF(view, false)], { type: "image/vnd.dxf" }), `${name}_${label}_1-1.dxf`);
      if (!draft.selected?.view) showToast("Saiu a vista frontal. Para outra, clique nela antes de exportar.", "info");
    },
    // Impressão numa moldura escondida: no diálogo dá para salvar como PDF
    printDrawing() {
      const { W, H } = this.draft.sheet, frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;width:0;height:0;border:0";
      frame.onload = () => {
        frame.contentWindow.onafterprint = () => frame.remove();
        frame.contentWindow.focus();
        frame.contentWindow.print();
      };
      frame.srcdoc = `<!doctype html><title>${esc(this.model.name)}</title><style>@page{size:${W}mm ${H}mm;margin:0}body{margin:0}svg{display:block}</style>${D.toSVG(this.draft.sheet, true)}`;
      document.body.appendChild(frame);
    },
  });
})();
