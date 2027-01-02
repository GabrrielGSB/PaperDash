// PaperDash — Modelagem 3D (Fase 1): formas, seleção, medidas, árvore, salvar e desfazer.
// O documento (lista de formas e parâmetros) é a fonte da verdade; a malha é só o desenho dele.
window.Model3DStudio = {
  SHAPES: {
    box: { label: "Caixa", params: { x: 20, y: 20, z: 20 } },
    cylinder: { label: "Cilindro", params: { r: 10, h: 20 } },
    sphere: { label: "Esfera", params: { r: 10 } },
    cone: { label: "Cone", params: { r1: 10, r2: 0, h: 20 } },
    torus: { label: "Toro", params: { r: 12, tube: 4 } },
    coil: { label: "Mola", params: { r: 10, pitch: 5, turns: 6, wire: 2, taper: 0, section: "circle" } },
  },
  PARAM_LABELS: {
    length: "Comprimento",
    d: "Distância", t: "Espessura", m: "Rosca M", depth: "Profundidade",
    x: "Largura X", y: "Profund. Y", z: "Altura Z", r: "Raio", h: "Altura",
    r1: "Raio da base", r2: "Raio do topo", tube: "Raio do tubo",
    pitch: "Passo", turns: "Voltas", wire: "Seção (Ø)", taper: "Inclinação (°)", wall: "Parede",
    distance: "Distância", tolerance: "Folga", clearance: "Folga (mm)", gap: "Unir até", keep: "Manter (%)", limit: "Desvio até", edge: "Aresta", sharp: "Cantos (°)",
    nx: "Qtd. X", dx: "Passo X", ny: "Qtd. Y", dy: "Passo Y", nz: "Qtd. Z", dz: "Passo Z", count: "Quantidade", offset: "Deslocar",
  },

  model: null,
  models: [],
  selection: [],
  // A última peça clicada é a principal (gizmo, propriedades)
  get selectedId() { return this.selection.at(-1) || null; },
  set selectedId(id) { this.selection = id ? [id] : []; },
  mode: null, // selecionar não liga ferramenta nenhuma: Mover, Girar e Escalar vêm do menu circular
  undoStack: [],
  redoStack: [],
  view: null,
  worker: null,
  helpers: [], // motores extras, para furos em peças diferentes
  bars: new Map(), // indicador de cada cálculo, pelo id do passo
  holing: new Set(), // peças com furo sendo gerado em segundo plano
  pending: new Map(),
  meshKeys: new Map(),
  landed: new Map(), // peça → chave da forma que está na cena
  root: null,
  dockClickUntil: 0,
  saveTimers: {},
  windows: JSON.parse(localStorage.getItem("paperdash-model3d-windows") || "{}"),

  // Processamento paralelo: desligado de fábrica; quem liga aceita o custo de memória de cada motor extra
  parallelOn() { return localStorage.getItem("paperdash-model3d-paralelo") === "on"; },
  // Modo simplificado (defeaturing): desligado de fábrica; ligado, rosca vira furo liso e a malha sai grossa
  simplifiedOn() { return localStorage.getItem("paperdash-model3d-simplificado") === "on"; },
  helperLimit() { return Math.max(1, (navigator.hardwareConcurrency || 4) - (this.parallelOn() ? 1 : 2)); },

  /* ---------------- documento ---------------- */
  uid: (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,

  newModel(name) {
    return { model_id: this.uid("m"), name: name || "Modelo sem nome", units: "mm", features: [], updated_at: new Date().toISOString() };
  },

  async load() {
    this.models = await projectRecords(await DB.getAllModels3d(), (m) => DB.saveModel3d(m));
    const last = localStorage.getItem(projectKey("paperdash-model3d-last"));
    this.model = this.models.find((m) => m.model_id === last) || this.models[0];
    if (!this.model) {
      this.model = this.newModel("Modelo 1");
      this.models = [this.model];
    }
    this.resetHistory();
  },

  save() {
    this.persist(this.model);
    localStorage.setItem(projectKey("paperdash-model3d-last"), this.model.model_id);
  },

  persist(model) {
    model.updated_at = new Date().toISOString();
    if (projectRef()) model.paper_ref ||= projectRef();
    clearTimeout(this.saveTimers[model.model_id]);
    this.saveTimers[model.model_id] = setTimeout(() => {
      DB.saveModel3d(model).catch(() => showToast("Não foi possível salvar o modelo.", "error"));
    }, 300);
  },

  resetHistory() {
    this.closeSketch?.();
    this.childPath = null;
    this.undoStack = [];
    this.redoStack = [];
    this.selectedId = null;
  },

  // Toda mudança passa por aqui para poder ser desfeita
  change(mutate) {
    const state = () => JSON.stringify([this.model.features, this.model.joints || []]);
    const before = state();
    mutate(this.model.features);
    this.releaseMoved?.(JSON.parse(before)[0], this.model.features);
    this.applyFeatureExpressions?.(this.model.features);
    if (!this.paramsDirty && state() !== before && this.hasSketchReferences?.()) this.paramsDirty = this.paramsFromModel = true;
    const [features, joints] = JSON.parse(before);
    this.solveJoints?.({ features, joints });
    if (state() === before) return;
    const past = JSON.parse(before);
    const previous = { features: past[0], joints: past[1] };
    this.catchUp?.(previous); // cria a linha do tempo (ou a alcança) a partir de como estava antes
    this.undoStack.push(JSON.stringify([...past, this.lineRef?.()]));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    this.recordStep?.(previous);
    this.save();
    this.refresh();
    this.modelMoved?.(previous.features);
  },

  step(from, to) {
    this.cancelOperation?.();
    if (!from.length) return;
    const saved = JSON.parse(from.pop());
    // Mudança nas animações: as peças não mudam
    if (saved.animations) return void to.push(JSON.stringify({ animations: this.swapAnimations(saved.animations) }));
    to.push(JSON.stringify([this.model.features, this.model.joints || [], this.lineRef?.()]));
    const [features, joints, line] = saved;
    const before = this.model.features;
    Object.assign(this.model, { features, joints });
    this.restoreLine?.(line);
    this.syncParts?.(before);
    this.selection = this.selection.filter((id) => this.model.features.some((f) => f.id === id));
    this.save();
    this.refresh();
  },
  undo() {
    // Editando um passo, o desfazer não volta para antes da edição
    if (this.editingStep && this.undoStack.length <= this.editingStep.undoLength) return;
    this.step(this.undoStack, this.redoStack);
  },
  redo() { this.step(this.redoStack, this.undoStack); },

  selected() { return this.model?.features.find((f) => f.id === this.selectedId) || null; },

  addShape(type, at) {
    const def = this.SHAPES[type];
    const count = this.model.features.filter((f) => f.type === type).length + 1;
    const p = { ...def.params };
    const feature = {
      id: this.uid("f"), type, name: `${def.label} ${count}`, params: p,
      position: [at?.[0] || 0, at?.[1] || 0, this.restHeight(type)], rotation: [0, 0, 0], visible: true,
    };
    // A forma entra sem seleção: quem quiser mexer nela clica depois
    this.selectedId = null;
    this.change((list) => list.push(feature));
  },

  // Altura do centro de uma forma nova apoiada no chão
  restHeight(type) {
    const p = this.SHAPES[type].params;
    if (type === "coil") return (p.pitch * p.turns + p.wire) / 2;
    return (p.z || p.h || (type === "torus" ? p.tube * 2 : p.r * 2)) / 2;
  },

  // Segurar uma forma ou componente eletrônico no menu circular e arrastar: a prévia segue o mouse sobre o chão e solta onde ficar
  holdShape(type, down) {
    const isElec = typeof type === "string" && type.startsWith("elec:") && type !== "elec:more";
    if (down.button !== 0 || (!this.SHAPES[type] && !isElec) || this.sketch || this.tool) return;
    const catalogId = isElec ? type.slice(5) : null;
    // No toque o botão segura o ponteiro, e ele sai da tela junto com o menu
    if (down.target.hasPointerCapture?.(down.pointerId)) down.target.releasePointerCapture(down.pointerId);
    const stop = new AbortController();
    let dragging = false, data = null, spot = null;
    // Ponto do chão sob o mouse, encaixado na grade; nada se o mouse estiver fora da cena
    const under = (x, y) => {
      const over = document.elementFromPoint(x, y);
      if (over?.tagName !== "CANVAS" || !this.view.el.contains(over)) return null;
      const point = this.view.groundAt(x, y);
      return point && point.map((v) => (this.snap ? Math.round(v / this.snap) * this.snap : v));
    };
    const restZ = isElec ? -(this.measureElectronicBox?.(catalogId)?.[2] || 0) : this.restHeight(type);
    let shown = false;
    const draw = () => {
      if (stop.signal.aborted || !data) return;
      const position = spot && [...spot, restZ];
      if (position && shown) return this.view.moveGhost(position);
      this.view.setGhost(position ? data : null, position, [0, 0, 0]);
      shown = !!position;
    };
    const end = () => {
      stop.abort();
      if (shown) this.view.setGhost(null);
    };
    const on = (name, fn) => window.addEventListener(name, fn, { signal: stop.signal, capture: true });
    on("pointermove", (e) => {
      if (e.pointerId !== down.pointerId) return;
      if (!dragging) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 8) return;
        dragging = true;
        this.closeRadial(true);
        const feature = isElec
          ? { ...this.electronicFeature(catalogId), id: "ghost", position: [0, 0, 0] }
          : { id: "ghost", type, name: "", params: { ...this.SHAPES[type].params }, position: [0, 0, 0], rotation: [0, 0, 0], visible: true };
        this.call("mesh", { feature, meshes: {} }).then((mesh) => { data = mesh; draw(); }).catch(() => {});
      }
      spot = under(e.clientX, e.clientY);
      draw();
    });
    on("pointerup", (e) => {
      if (e.pointerId !== down.pointerId) return;
      const at = dragging && under(e.clientX, e.clientY);
      end();
      if (at) {
        if (isElec) this.addElectronic(catalogId, at);
        else this.addShape(type, at);
      }
    });
    on("pointercancel", end);
    on("keydown", (e) => {
      if (e.key !== "Escape" || !dragging) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      end();
    });
  },

  removeSelected() {
    const ids = new Set(this.selection);
    if (!ids.size) return;
    this.selection = [];
    this.change((list) => list.splice(0, list.length, ...list.filter((f) => !ids.has(f.id))));
  },

  duplicateSelected() {
    const copies = this.model.features.filter((f) => this.selection.includes(f.id)).map((src) => {
      const copy = JSON.parse(JSON.stringify(src));
      this.unpin?.(copy);
      copy.id = this.uid("f");
      copy.name = `${src.name} (cópia)`;
      copy.position[0] += 10;
      copy.position[1] -= 10;
      return copy;
    });
    if (!copies.length) return;
    this.selection = copies.map((c) => c.id);
    this.change((list) => list.push(...copies));
  },

  select(id, additive) {
    this.childPath = null;
    if (!additive) this.selectedId = id;
    else if (id) this.selection = this.selection.includes(id) ? this.selection.filter((i) => i !== id) : [...this.selection, id];
    this.refresh();
  },

  // Seleção por retângulo; com Shift ou Ctrl soma ao que já estava selecionado
  boxSelect(ids, additive, drag) {
    drag.base ||= [...this.selection];
    const next = additive ? [...new Set([...drag.base, ...ids])] : ids;
    if (next.join() === this.selection.join()) return;
    this.childPath = null;
    this.selection = next;
    this.refresh();
  },

  // Resultado de um arraste no gizmo; a escala vira medida (o B-rep não guarda escala solta)
  applyTransform(id, { position, rotation, scale }) {
    if (this.anim && this.poseMoved(id, { position, rotation, scale })) return;
    this.change((list) => {
      const f = list.find((item) => item.id === id);
      if (!f) return;
      // As outras peças selecionadas acompanham o deslocamento
      const delta = position.map((v, i) => v - f.position[i]);
      list.forEach((o) => {
        if (o !== f && this.selection.includes(o.id)) o.position = o.position.map((v, i) => Math.round((v + delta[i]) * 1000) / 1000);
      });
      f.position = position;
      f.rotation = rotation;
      // Movido à mão, o plano passa a partir de onde ficou
      if (f.type === "plane") f.params = { size: f.params.size, base: { position, rotation }, offset: 0 };
      if (this.isFlat(f) && f.type !== "sketch") return;
      const [sx, sy, sz] = scale.map(Math.abs);
      const changed = [sx, sy, sz].find((s) => Math.abs(s - 1) > 1e-3);
      if (!changed) return;
      this.meshKeys.delete(id); // a malha foi esticada na tela: sempre recalcular a partir das medidas
      // Forma livre: esticar os pontos da gaiola é exato em qualquer direção
      if (f.type === "form") {
        f.params = { ...f.params, cage: { ...f.params.cage, v: f.params.cage.v.map((p) => p.map((c, i) => Math.round(c * [sx, sy, sz][i] * 1000) / 1000)) } };
        return;
      }
      const fix = (v) => Math.max(0.001, Math.round(v * 1000) / 1000);
      const fix2 = (v) => Math.round(v * 1000) / 1000;
      const radial = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
      const p = f.params;
      // As medidas próprias só servem se o novo tamanho couber nelas; senão, a peça é esticada no eixo
      const near = (a, b) => Math.abs(a - b) < 1e-3;
      const round_ = near(sx, sy), even = round_ && near(sy, sz);
      const bent = f.type === "extrude" && p.loops.some((l) => l.type === "circle" || l.segments?.some((g) => g.via));
      const fits = f.type === "box" || (f.type === "extrude" && (round_ || !bent)) || (["cylinder", "cone"].includes(f.type) && round_) || even;
      if (!fits) {
        ["sx", "sy", "sz"].forEach((axis, i) => {
          const factor = [sx, sy, sz][i];
          if (near(factor, 1)) return;
          this.dropExpressions(f, [`params.${axis}`]);
          this.writeMeasure(f, `params.${axis}`, (p[axis] ?? 1) * factor);
        });
        return;
      }
      this.dropExpressions(f, ["x", "y", "z", "r", "r1", "r2", "h", "tube"].map((key) => `params.${key}`));
      // Elipse esticada continua elipse: os novos eixos saem dos dois raios já transformados
      const stretchEllipse = (l, kx, ky) => {
        const a = (l.angle * Math.PI) / 180;
        const u = [l.rx * Math.cos(a) * kx, l.rx * Math.sin(a) * ky], v = [-l.ry * Math.sin(a) * kx, l.ry * Math.cos(a) * ky];
        const turn = Math.atan2(2 * (u[0] * v[0] + u[1] * v[1]), u[0] ** 2 + u[1] ** 2 - v[0] ** 2 - v[1] ** 2) / 2;
        const major = [0, 1].map((i) => u[i] * Math.cos(turn) + v[i] * Math.sin(turn));
        const minor = [0, 1].map((i) => v[i] * Math.cos(turn) - u[i] * Math.sin(turn));
        const r3 = (n) => Math.round(n * 1000) / 1000 || 0;
        return { type: "ellipse", cx: r3(l.cx * kx), cy: r3(l.cy * ky), rx: r3(Math.hypot(...major)), ry: r3(Math.hypot(...minor)), angle: r3((Math.atan2(major[1], major[0]) * 180) / Math.PI) };
      };
      // Esticar muda as medidas: as cotas amarradas deixam de valer
      if (p.constraints) p.constraints = p.constraints.filter((c) => !c.value);
      if (f.type === "extrude") {
        // O contorno estica em X e Y; a altura, em Z
        p.loops = p.loops.map((l) => l.type === "ellipse" ? stretchEllipse(l, sx, sy) : l.type === "rect" ? { type: "rect", x: fix2(l.x * sx), y: fix2(l.y * sy), w: fix(l.w * sx), h: fix(l.h * sy) }
          : l.type === "circle" ? { type: "circle", cx: fix2(l.cx * sx), cy: fix2(l.cy * sy), r: fix(l.r * radial) }
          : { type: "path", start: [fix2(l.start[0] * sx), fix2(l.start[1] * sy)], segments: l.segments.map((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => { const to = (q) => [fix2(q[0] * sx), fix2(q[1] * sy)]; return [k, k === "ctrl" || k === "rho" ? v : k === "pts" ? v.map(to) : to(v)]; }))) });
        p.h = fix(p.h * sz);
        if (p.h2) p.h2 = fix(p.h2 * sz);
        // O plano de "até a face" estica junto
        if (p.to) p.to = { point: p.to.point.map((v, i) => fix2(v * [sx, sy, sz][i])), normal: p.to.normal.map((v, i) => fix2(v / [sx, sy, sz][i])) };
      } else if (f.type === "revolve") {
        const all = (v) => fix2(v * changed);
        if (typeof p.axis === "object") p.axis = { ...p.axis, at: p.axis.at.map(all) };
        p.loops = p.loops.map((l) => l.type === "ellipse" ? stretchEllipse(l, changed, changed) : l.type === "rect" ? { type: "rect", x: all(l.x), y: all(l.y), w: all(l.w), h: all(l.h) }
          : l.type === "circle" ? { type: "circle", cx: all(l.cx), cy: all(l.cy), r: all(l.r) }
          : { type: "path", start: l.start.map(all), segments: l.segments.map((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, k === "ctrl" || k === "rho" ? v : k === "pts" ? v.map((q) => q.map(all)) : v.map(all)]))) });
      } else if (f.children || ["mesh", "sweep", "loft", "pipe", "coil", "standard", "electronic"].includes(f.type)) { p.k = Math.max(0.01, Math.round((p.k || 1) * changed * 1000) / 1000); }
      else if (f.type === "box") { p.x = fix(p.x * sx); p.y = fix(p.y * sy); p.z = fix(p.z * sz); }
      else if (f.type === "cylinder") { p.r = fix(p.r * radial); p.h = fix(p.h * sz); }
      else if (f.type === "cone") { p.r1 = fix(p.r1 * radial); if (p.r2) p.r2 = fix(p.r2 * radial); p.h = fix(p.h * sz); }
      else if (f.type === "sphere") { p.r = fix(p.r * changed); }
      else { p.r = fix(p.r * changed); p.tube = fix(p.tube * changed); }
    });
    this.refresh();
  },

  cotasOn() { return localStorage.getItem("paperdash-model3d-cotas") !== "off"; },

  // Peça pintada como selecionada; não enquanto se trabalha numa face, aresta ou vértice dela
  lit(id) { return this.selection.includes(id) && !(this.tool?.element && this.tool.id === id); },

  setField(field, key, raw) {
    if (this.anim && this.poseField(field, key, raw)) return;
    this.change((list) => {
      const f = this.childPath ? this.resolve(this.childPath, list) : list.find((i) => i.id === this.selectedId);
      if (!f) return;
      if (field === "name") {
        const before = f.name;
        f.name = raw.trim() || f.name;
        this.renameReferences(before, f.name);
      } else this.setMeasure(f, `${field}.${key}`, raw);
    });
    this.refresh();
  },

  // Seção da mola (ou o sentido do enrolamento), pelos botões das propriedades
  setCoil(choice) {
    this.change(() => {
      const f = this.target();
      if (f?.type !== "coil") return;
      if (choice === "left") f.params.left = !f.params.left;
      else f.params.section = choice;
    });
    this.refresh();
  },

  refresh() {
    this.renderParameters?.();
    if (this.paramsDirty) this.rebuildFromParameters?.();
    const root = this.root;
    if (!root?.isConnected || !this.view) return;
    const esc = (s) => escapeHtml(String(s));
    this.cancelObsolete();
    this.stopAnimation?.();
    this.stopTimeline?.(false);
    this.adoptMotion?.();
    const features = this.model.features;
    if (this.childPath && !this.resolve(this.childPath)) this.childPath = null;
    // A peça da ferramenta sumiu (desfazer, apagar, outro modelo): a ferramenta e o menu dela saem junto
    const toolPart = this.tool?.id || this.tool?.child;
    if (toolPart && !features.some((f) => f.id === toolPart)) {
      this.closeRadial?.();
      this.setTool(null);
    }
    // O mesmo para a prévia de extrusão ou revolução cujo desenho (ou sólido em edição) sumiu
    const made = (this.extruding || this.revolving)?.data?.edit;
    if (made && !this.resolve(made)) {
      this.cancelExtrude?.();
      this.cancelRevolve?.();
    }
    const sel = this.target();

    window.Model3DFiles.render();
    root.querySelector(".m3d-name").value = this.model.name;

    this.fillPanel("tree", "Peças", () => this.treeHTML() + (this.jointsHTML?.() || ""));
    this.focusRename();

    // Um campo aceita número ou conta; com conta, mostra a conta e, ao lado, quanto dá
    const num = (field, key, label, value) => {
      const path = `${field}.${key}`, source = this.expressionOf?.(sel, path);
      return `<label${source ? ' class="m3d-driven"' : ""}><span>${label}</span><input class="m3d-field" type="text" inputmode="decimal" list="m3d-refs" data-field="${field}" data-key="${key}" value="${esc(source || String(value).replace(".", ","))}" title="${esc(`Número ou conta. Para citar esta medida: ${this.referenceName(sel, path)}`)}">${source ? `<small>= ${String(value).replace(".", ",")}</small>` : ""}</label>`;
    };
    const btn = (attr, label, title = "") => `<button type="button" class="m3d-btn" ${attr}${title ? ` title="${title}"` : ""}>${label}</button>`;
    const rep = (key, label) => `<label><span>${label}</span><input class="m3d-field" type="number" data-rep="${key}" value="${this.repeat[key]}"></label>`;
    const extras = () => `
      <h4>Espelhar</h4>
      <div class="m3d-actions">${["X", "Y", "Z"].map((a, i) => btn(`data-mirror="${i}"`, a)).join("")}</div>
      <h4>Repetir</h4>
      ${rep("count", "Quantidade")}
      ${rep("x", "Passo X")}${rep("y", "Passo Y")}${rep("z", "Passo Z")}
      <div class="m3d-actions">${btn('data-repeat="line"', "Em linha")}</div>
      ${rep("cx", "Centro X")}${rep("cy", "Centro Y")}
      <div class="m3d-actions">${btn('data-repeat="circle"', "Em círculo")}</div>
      <div class="m3d-actions">${btn('data-repeat="path"', "No caminho", "Cópias ao longo de um desenho salvo")}${this.selection.length === 1 && this.selected()?.children?.length ? btn('data-repeat="feature"', "Recurso", "Repetir o que o último passo fez na peça: furo, rebaixo, ressalto…") : ""}</div>`;
    const many = this.selection.length > 1;
    const size = { k: "Escala (×)", angle: "Ângulo" };
    this.fillPanel("props", "Propriedades", () => many ? `
      <p>${this.selection.length} peças selecionadas.</p>
      ${this.materialHTML?.(this.selectedList()) || ""}
      <div class="m3d-actions">${btn('data-op="group"', "Agrupar")}${btn('data-op="subtract"', "Subtrair", "Do primeiro selecionado")}</div>
      <div class="m3d-actions">${btn('data-op="intersect"', "Interseção")}${btn('data-act="hole"', "Furo")}</div>
      <div class="m3d-actions">${btn('data-op="component"', "Componente", "Juntar como corpos separados de um componente")}</div>
      ${extras()}
      <div class="m3d-actions">${btn('data-act="duplicate"', "Duplicar")}<button type="button" class="m3d-btn danger" data-act="delete">Excluir</button></div>` : sel ? `
      <label><span>Nome</span><input class="m3d-field" type="text" data-field="name" value="${esc(sel.name)}"></label>
      ${this.isFlat(sel) && sel.type !== "plane" ? "" : "<h4>Medidas (mm)</h4>"}
      ${Object.entries(sel.params).filter(([k, v]) => typeof v === "number" && !["op", "mesh", "loops", "dir", "axis", "constraints", "onFace", "edges", "corners", "faces", "at", "normal", "format", "flip", "profile", "path", "sections", "sketch", "section", "left", "ruled", "fixed", "join", "sunk", "cells", "planes", "origin", "to", "neutral", "tool", "piece", "mode", "swap", "size", "base", "hinge", "from", "method", "sym", "edges", "remove", "sx", "sy", "sz", "control"].includes(k)).map(([k, v]) => num("params", k, (k === "d" && { pipe: "Diâmetro", emboss: "Altura" }[sel.type]) || (k === "r2" && sel.type === "fillet" && "Raio final") || size[k] || this.PARAM_LABELS[k] || k, v)).join("")}
      ${sel.type === "electronic" ? `<div class="m3d-actions">${btn('data-act="toggle-envelope"', sel.params.showEnvelope ? "Ocultar envelope B-Rep" : "Mostrar envelope B-Rep", "Exibe a caixa sólida com folga usada em Subtrair/Furo")}</div>
      ${this.electronicHookKind?.(sel.params.catalogId) ? `<label><span>${{ position: "Eixo / Servo", closed: "Chave", level: "Nível / Cor" }[this.electronicHookKind(sel.params.catalogId)]}</span><input type="range" min="0" max="1" step="0.01" data-electronic-control value="${sel.params.control ?? 0.5}"></label>` : ""}` : ""}
      ${sel.type === "coil" ? `<div class="m3d-actions">${[["circle", "○", "Seção redonda"], ["square", "□", "Seção quadrada"], ["triangle", "△", "Seção triangular"]].map(([key, label, title]) => btn(`data-coil="${key}" aria-label="${title}" aria-pressed="${(sel.params.section || "circle") === key}"`, label, title)).join("")}</div>
      <div class="m3d-actions">${btn(`data-coil="left" aria-pressed="${!!sel.params.left}"`, "Enrolar à esquerda")}</div>` : ""}
      ${this.isFlat(sel) ? "" : `<h4>Escala de cada eixo (×)</h4>
      ${["X", "Y", "Z"].map((a, i) => num("params", `s${"xyz"[i]}`, a, sel.params[`s${"xyz"[i]}`] ?? 1)).join("")}`}
      <datalist id="m3d-refs">${this.referenceOptions(sel).map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist>
      <h4>Posição (mm)</h4>
      ${["X", "Y", "Z"].map((a, i) => num("position", i, a, sel.position[i])).join("")}
      <h4>Rotação (graus)</h4>
      ${["X", "Y", "Z"].map((a, i) => num("rotation", i, a, sel.rotation[i])).join("")}
      ${this.childPath ? "" : this.jointHTML?.(sel) || ""}
      ${this.childPath ? "" : this.materialHTML?.([sel]) || ""}
      ${sel.params.loops ? `<div class="m3d-actions">${btn('data-act="editsketch"', "Editar esboço")}</div>` : ""}
      ${sel.type === "form" && !this.childPath ? `<div class="m3d-actions">${btn('data-act="editform"', "Editar forma")}${sel.params.solid ? btn('data-act="freeform"', "Voltar a forma livre") : btn('data-act="convertform"', "Converter em sólido")}</div>` : ""}
      ${this.childPath
        ? `<p>Passo dentro do grupo: a posição é relativa a ele.</p>
          <div class="m3d-actions"><button type="button" class="m3d-btn danger" data-act="removechild">Excluir este passo</button></div>`
        : `${this.isFlat(sel) ? "" : `<div class="m3d-actions">${this.isFreeForm?.(sel) ? "" : btn('data-act="hole"', sel.hole ? "Tornar sólido" : "Tornar furo")}${sel.children ? btn('data-act="ungroup"', sel.type === "group" ? "Desagrupar" : "Remover acabamento") : ""}</div>
          ${extras()}`}
          <div class="m3d-actions">
            <button type="button" class="m3d-btn" data-act="duplicate" title="Ctrl+D">Duplicar</button>
            <button type="button" class="m3d-btn danger" data-act="delete" title="Delete">Excluir</button>
          </div>`}` : `<p>Selecione uma peça na cena ou na lista.</p>${this.materialHTML?.(null) || ""}`);
    if (this.windows.props?.open) this.updateMass?.();

    this.syncScene();
    this.updateRuler();
    this.updateMeasures?.();
        this.updateJointMarks?.();
    this.renderTimeline?.();
    this.renderBranches?.();
    this.renderVersions?.();
    this.renderConfigs?.();
    this.syncImages?.();
    this.toolRefreshed?.();
    this.renderAnimation?.();
  },

  // Anima só o que foi criado ou excluído: abrir outro modelo ou trocar peças por outra (agrupar, restaurar) não conta
  animateParts(ids) {
    const solids = new Set(this.model.features.filter((f) => !this.isFlat(f)).map((f) => f.id));
    const last = this.shownParts;
    if (last?.model === this.model.model_id && last.view === this.view) {
      const added = [...solids].filter((id) => !last.ids.has(id));
      const removed = [...last.ids].filter((id) => !ids.has(id));
      if (!added.length || !removed.length) {
        added.forEach((id) => this.view.appear?.(id));
        removed.forEach((id) => this.view.vanish?.(id));
      }
    }
    this.shownParts = { model: this.model.model_id, view: this.view, ids: solids };
  },

  // Medidas e juntas olham o modelo inteiro: com muitas formas chegando juntas, são refeitas uma vez só, no quadro seguinte
  shapesLanded() {
    this.landing ||= requestAnimationFrame(() => {
      this.landing = null;
      if (!this.model) return;
      this.updateMeasures?.();
      this.updateJointMarks?.();
    });
  },

  // Cena pesada demais para a memória do aparelho: avisa uma vez e os próximos cálculos saem no detalhe leve,
  // em vez de a aba morrer sem explicação no meio do trabalho
  checkTriangles() {
    if (this.triWarned === this.model.model_id) return;
    let total = 0;
    for (const f of this.model.features) total += (this.view.geometryOf(f.id)?.index?.count || 0) / 3;
    const weak = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
    if (total < (weak ? 1_000_000 : 4_000_000)) return;
    this.triWarned = this.model.model_id;
    this.detailOverride = "leve";
    showToast(`Cena com ${Math.round(total / 1000)} mil triângulos: os próximos cálculos usam o detalhe leve para não travar o aparelho.`, "warning");
  },

  // Detalhe pela distância: peça longe ou pequena na tela nasce leve e refina quando a câmera chega perto.
  // Peça escolhida sempre no detalhe cheio; aparelho fraco só refina bem de perto
  detailOf: new Map(),
  detailFor(f) {
    if (this.detailOverride) return this.detailOverride;
    if (this.selection?.includes(f.id)) return "normal";
    const at = this.view?.cameraAt?.();
    if (!at) return null;
    const g = this.view.geometryOf(f.id);
    if (g && !g.boundingSphere) g.computeBoundingSphere();
    const radius = g?.boundingSphere?.radius || Math.max(...Object.values(f.params || {}).filter((v) => typeof v === "number"), 10);
    const [x, y, z] = f.position || [0, 0, 0];
    const dist = Math.hypot(at[0] - x, at[1] - y, at[2] - z);
    const weak = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
    return dist > radius * (weak ? 5 : 12) ? "leve" : "normal";
  },
  refineDetail() {
    if (!this.model || this.tool || this.sketch) return;
    let again = false;
    for (const f of this.model.features) {
      if (this.CONSTRUCTION.includes(f.type) || f.type === "sketch" || f.type === "form") continue;
      // Só refina para mais fino: rebaixar quem já está na tela só gastaria cálculo
      if (this.detailOf.get(f.id) === "leve" && this.detailFor(f) === "normal") { this.meshKeys.delete(f.id); again = true; }
    }
    if (again) this.syncScene();
  },

  // Recalcula só as formas cujas medidas mudaram; mover e girar não passam pelo motor
  syncScene() {
    const features = this.model.features;
    const ids = new Set(features.map((f) => f.id));
    this.animateParts(ids);
    this.view.keepOnly(ids);
    this.view.setOrigin?.(this.model.origin);
    this.view.setOverlayHook?.(() => this.drawSceneCotas?.());
    const editing = this.sketch?.kind === "sketch" ? this.sketch.edit[0] : null;
    for (const known of [this.meshKeys, this.landed]) for (const id of known.keys()) if (!ids.has(id)) known.delete(id);
    for (const f of features) {
      // Peça com um acabamento aberto para edição: a ferramenta cuida do que aparece
      if (this.tool?.path && f.id === this.tool.id) continue;
      const posed = this.posedPart?.(f) || f, shown = { ...posed, visible: this.isShown(f) && f.id !== editing && posed.shown !== false };
      if (this.CONSTRUCTION.includes(f.type)) {
        const key = `${f.type}|${f.params.size}`;
        if (this.meshKeys.get(f.id) !== key) {
          this.meshKeys.set(f.id, key);
          this.view.setConstruction(f.id, f.type, f.params.size);
        }
        this.view.place(shown, this.lit(f.id));
        continue;
      }
      if (f.type === "sketch") {
        const key = JSON.stringify(f.params.loops);
        if (this.meshKeys.get(f.id) !== key) {
          this.meshKeys.set(f.id, key);
          this.view.setSketchLines(f.id, f.params.loops.flatMap((loop) => {
            const line = this.outline(loop);
            return line.slice(1).flatMap((p, i) => [line[i], p]);
          }), f.params.loops.filter((loop) => !loop.open && !loop.construction).map((loop) => this.outline(loop)),
          f.params.loops.filter((loop) => loop.open && !loop.segments.length).map((loop) => loop.start)); // pontos soltos
        }
        this.view.place(shown, this.lit(f.id));
        continue;
      }
      // Forma livre (ou a que está em edição): a superfície sai da própria gaiola, sem passar pelo motor
      if (f.type === "form" && (this.isFreeForm(f) || (this.tool?.type === "form" && this.tool.id === f.id))) {
        const scale = window.SubD.scaleOf(f);
        const key = JSON.stringify(["livre", f.params.cage, scale]);
        if (this.meshKeys.get(f.id) !== key) {
          this.meshKeys.set(f.id, key);
          this.view.setGeometry(f.id, window.SubD.display(f.params.cage, scale));
        }
        this.view.place(shown, this.lit(f.id));
        continue;
      }
      const detail = this.detailFor(f);
      const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children, detail]);
      if (f.type === "electronic") this.syncElectronicVisual?.(f);
      this.view.place(shown, this.lit(f.id));
      if (this.meshKeys.get(f.id) === key) continue;
      this.meshKeys.set(f.id, key);
      const show = (data) => {
        const now = this.model.features.find((i) => i.id === f.id);
        if (!now || this.meshKeys.get(f.id) !== key) return;
        this.view.setGeometry(f.id, data);
        this.landed.set(f.id, key);
        if (now.type === "electronic") this.syncElectronicVisual?.(now);
        if (data.lost) showToast(`"${now.name}": ${data.lost} aresta(s) ou face(s) escolhidas não existem mais.`, "warning");
        const posed = this.posedPart?.(now) || now;
        this.view.place({ ...posed, visible: this.isShown(now) && posed.shown !== false }, this.lit(now.id));
        this.shapeLanded?.(now.id);
        if (data.cost) (this.stepTimes ||= new Map()).set(now.id, { name: now.name, ms: Math.round(data.cost) });
        this.checkTriangles();
        if (this.mode && this.selection.includes(now.id)) this.view.attach(this.selectedId, this.selection);
        this.shapesLanded();
      };
      // Forma já calculada ao confirmar uma operação: entra agora, sem um instante com a antiga ou sem nada
      if (this.ready?.id === f.id) {
        show(this.ready.data);
        continue;
      }
      this.detailOf.set(f.id, detail);
      this.call("mesh", { feature: f, meshes: this.meshesFor([f]), ...(detail && { detail }) }).then(show).catch((e) => {
        this.meshKeys.delete(f.id);
        if (e.cancelled) return;
        showToast(`Não foi possível criar "${f.name}": ${e.message}`, "error");
      });
    }
    // Outra seleção começa sem a ferramenta escolhida na anterior
    const picked = this.selection.join();
    if (picked !== this.modeFor) { this.modeFor = picked; this.mode = null; }
    this.view.attach(this.mode && this.selectedId, this.selection);
    this.syncForm?.();
  },
};
