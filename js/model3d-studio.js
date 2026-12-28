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
  root: null,
  dockClickUntil: 0,
  saveTimers: {},
  windows: JSON.parse(localStorage.getItem("paperdash-m3d-windows") || "{}"),

  /* ---------------- kernel ---------------- */
  // Barra de progresso dos arquivos importados. O motor avisa a etapa; dentro dela o avanço é
  // estimado pelo tamanho do arquivo (tempos medidos com um STL de 2 MB)
  progress(id, stage) {
    const { op, payload } = this.pending.get(id);
    if (op === "drawing") return this.drawingProgress?.(stage);
    if (stage.startsWith("thread")) return this.bars.get(payload.feature?.id)?.stage(stage);
    const size = (payload.buffer || Object.values(payload.meshes || {})[0])?.byteLength || 0;
    const stages = {
      read: ["Lendo o arquivo", 0, 10, 2], sew: ["Juntando os triângulos", 10, 16, 1.1],
      unify: ["Simplificando as faces", 16, 56, 8], solid: ["Fechando o sólido", 56, 61, 1],
      draw: ["Desenhando a peça", 61, 99, 12],
    };
    if (size < 300000 || !stages[stage]) return; // arquivo pequeno: rápido demais para mostrar
    const [label, from, to, seconds] = stages[stage];
    this.loading ||= { value: 0, timer: setInterval(() => this.drawProgress(), 200) };
    Object.assign(this.loading, { label, from, to, since: Date.now(), expected: seconds * 1000 * (size / 2058234) });
    this.drawProgress();
  },

  drawProgress() {
    const run = this.loading, stage = this.root?.querySelector(".m3d-stage");
    if (!run || !stage) return;
    const share = Math.min(0.97, (Date.now() - run.since) / run.expected);
    run.value = Math.max(run.value, run.from + (run.to - run.from) * share); // nunca volta
    let box = stage.querySelector(".m3d-progress");
    if (!box) {
      box = document.createElement("div");
      box.className = "m3d-progress";
      box.setAttribute("role", "progressbar");
      box.innerHTML = `<span></span><b></b><i><em></em></i>`;
      stage.appendChild(box);
    }
    box.querySelector("span").textContent = run.label;
    box.querySelector("b").textContent = `${Math.floor(run.value)}%`;
    box.querySelector("em").style.width = `${run.value}%`;
    box.setAttribute("aria-valuenow", Math.floor(run.value));
  },

  // Some quando não há mais nenhum pedido com arquivo (a espera cobre a troca de um pedido por outro)
  endProgress() {
    setTimeout(() => {
      const files = [...this.pending.values()].some(({ payload }) => payload.buffer || Object.keys(payload.meshes || {}).length);
      if (files || !this.loading) return;
      clearInterval(this.loading.timer);
      this.loading = null;
      this.root?.querySelector(".m3d-progress")?.remove();
    }, 250);
  },

  // Cálculo de um arquivo importado cuja peça já foi apagada: reinicia o motor em vez de esperar.
  // Os outros pedidos vão para o motor novo
  cancelObsolete() {
    if (!this.pending.size || !this.model?.meshes) return;
    const used = new Set();
    const walk = (f) => {
      if (f.type === "mesh") used.add(f.params.mesh);
      f.children?.forEach(walk);
    };
    this.model.features.forEach(walk);
    const obsolete = ({ op, payload }) => {
      if (op !== "mesh" && op !== "measure" && op !== "mass") return false;
      const ids = Object.keys(payload.meshes || {});
      return ids.length > 0 && ids.every((id) => id in this.model.meshes && !used.has(id));
    };
    this.cancelJobs(obsolete);
  },

  // Reinicia o motor sem os pedidos escolhidos; os outros são refeitos no motor novo
  cancelJobs(obsolete) {
    const jobs = [...this.pending];
    if (!jobs.some(([, job]) => obsolete(job))) return;
    [this.worker, ...this.helpers].forEach((w) => w?.terminate());
    this.worker = null;
    this.helpers = [];
    this.pending.clear();
    for (const [, job] of jobs) {
      if (obsolete(job)) job.reject(Object.assign(new Error("cálculo cancelado"), { cancelled: true }));
      else this.compute(job.op, job.payload).then(job.resolve, job.reject);
    }
    this.busy();
  },

  computing: new Map(), // formas sendo calculadas: a tela e a miniatura esperam o mesmo cálculo

  // A forma de uma peça sai do que já foi guardado no navegador; o resto vai para o motor
  async call(op, payload) {
    if (op !== "mesh" || !window.MeshCache) return this.compute(op, payload);
    const key = await MeshCache.key(payload).catch(() => null);
    if (!key) return this.compute(op, payload);
    let job = this.computing.get(key);
    if (!job) {
      job = (async () => {
        const saved = await MeshCache.get(key).catch(() => null);
        if (saved) return saved;
        const since = performance.now();
        const data = await this.compute(op, payload);
        // Forma rápida de calcular não vale o espaço
        if (performance.now() - since > 300) MeshCache.put(key, data).catch(() => {});
        return data;
      })().finally(() => this.computing.delete(key));
      this.computing.set(key, job);
    }
    return structuredClone(await job);
  },

  // Um motor é o principal; os furos vão para motores extras, um por peça, em paralelo. Assim o
  // principal fica livre para as prévias enquanto as roscas são geradas
  startWorker() {
    const worker = new Worker("./js/model3d/kernel-worker.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      if (data.stage) return this.progress?.(data.id, data.stage);
      this.pending.delete(data.id);
      this.busy();
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
    };
    worker.onerror = (e) => {
      for (const [id, job] of this.pending) {
        if (job.worker !== worker) continue;
        this.pending.delete(id);
        job.reject(new Error(e.message || "O motor 3D não carregou."));
      }
      worker.terminate();
      if (this.worker === worker) this.worker = null;
      this.helpers = this.helpers.filter((w) => w !== worker);
      this.busy();
    };
    return worker;
  },

  workerFor(op, payload) {
    const heavy = op === "mesh" && payload.feature?.type === "thread" && !payload.feature.params.preview;
    if (!heavy) return (this.worker ||= this.startWorker());
    const load = (w) => [...this.pending.values()].filter((job) => job.worker === w).length;
    const idle = this.helpers.find((w) => !load(w));
    if (idle) return idle;
    if (this.helpers.length < Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) {
      this.helpers.push(this.startWorker());
      return this.helpers.at(-1);
    }
    return this.helpers.reduce((best, w) => (load(w) < load(best) ? w : best));
  },

  compute(op, payload) {
    const worker = this.workerFor(op, payload);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, op, payload, worker });
      this.busy();
      worker.postMessage({ id, op, payload });
    });
  },

  busy() {
    this.root?.querySelector(".m3d-busy")?.classList.toggle("on", this.pending.size > 0);
    if (this.loading) this.endProgress();
  },

  /* ---------------- documento ---------------- */
  uid: (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,

  newModel(name) {
    return { model_id: this.uid("m"), name: name || "Modelo sem nome", units: "mm", features: [], updated_at: new Date().toISOString() };
  },

  async load() {
    this.models = await projectRecords(await DB.getAllModels3d(), (m) => DB.saveModel3d(m));
    const last = localStorage.getItem(projectKey("paperdash-m3d-last"));
    this.model = this.models.find((m) => m.model_id === last) || this.models[0];
    if (!this.model) {
      this.model = this.newModel("Modelo 1");
      this.models = [this.model];
    }
    this.resetHistory();
  },

  save() {
    this.persist(this.model);
    localStorage.setItem(projectKey("paperdash-m3d-last"), this.model.model_id);
  },

  persist(model) {
    model.updated_at = new Date().toISOString();
    if (projectRef()) model.paper_ref ||= projectRef();
    clearTimeout(this.saveTimers[model.model_id]);
    this.saveTimers[model.model_id] = setTimeout(() => {
      DB.saveModel3d(model).catch(() => showToast("Não foi possível salvar o modelo.", "error"));
    }, 300);
  },

  // Troca de projeto: os cálculos em andamento são cancelados (as gravações pendentes seguem)
  leaveProject() {
    if (!this.model) return;
    if (window.Collab3D?.session) window.Collab3D.leave();
    this.cancelJobs(() => true);
    this.resetHistory();
  },

  enterProject() {
    this.model = null;
    this.models = null;
    this.reloadImages?.();
    window.Model3DFiles?.reload();
  },

  /* ---------------- modelos (usados pelo gerenciador) ---------------- */
  openModel(id) {
    const model = this.models.find((m) => m.model_id === id);
    if (!model || model === this.model) return;
    this.model = model;
    this.resetHistory();
    this.save();
    this.refresh();
  },

  freeName(base) {
    let name = base;
    for (let n = 2; this.models.some((m) => m.name === name); n++) name = `${base} ${n}`;
    return name;
  },

  createModel(folderId) {
    const model = this.newModel(this.freeName("Modelo"));
    model.folder_id = folderId || null;
    this.models.push(model);
    this.persist(model);
    this.openModel(model.model_id);
    return model.model_id;
  },

  renameModel(id, name) {
    const model = this.models.find((m) => m.model_id === id);
    if (!model) return;
    model.name = name;
    this.persist(model);
    this.refresh();
  },

  moveModel(id, folderId) {
    const model = this.models.find((m) => m.model_id === id);
    if (!model) return;
    model.folder_id = folderId || null;
    this.persist(model);
  },

  duplicateModel(id) {
    const src = this.models.find((m) => m.model_id === id);
    if (!src) return;
    const copy = structuredClone(src);
    copy.model_id = this.uid("m");
    delete copy.versions; // as versões são do arquivo original
    copy.name = this.freeName(`${src.name} (cópia)`);
    this.models.push(copy);
    this.persist(copy);
  },

  deleteModel(id) {
    clearTimeout(this.saveTimers[id]);
    this.models = this.models.filter((m) => m.model_id !== id);
    DB.deleteModel3d(id).catch(() => showToast("Não foi possível excluir o modelo.", "error"));
    if (this.model.model_id !== id) return this.refresh();
    // Sempre há um modelo aberto
    this.model = this.models[0];
    if (!this.model) {
      this.model = this.newModel("Modelo");
      this.models.push(this.model);
    }
    this.resetHistory();
    this.save();
    this.refresh();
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
    Object.assign(this.model, { features, joints });
    this.restoreLine?.(line);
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

  /* ---------------- tela ---------------- */
  async renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    main.innerHTML = `
      <div class="m3d">
        <div class="m3d-bar">
          <button type="button" class="m3d-btn m3d-files-btn" data-act="files" title="Modelos" aria-label="Modelos">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          </button>
          <span class="m3d-sep"></span>
          <div class="m3d-export">
            <button type="button" class="m3d-btn" data-act="export" aria-haspopup="menu" aria-expanded="false">Exportar ▾</button>
            <div class="m3d-menu" role="menu" hidden>
              <button type="button" role="menuitem" data-export="json"><b>JSON</b><span>Modelo completo, com histórico, para importar de volta</span></button>
              <button type="button" role="menuitem" data-export="stl"><b>STL</b><span>Para impressão 3D</span></button>
              <button type="button" role="menuitem" data-export="3mf"><b>3MF</b><span>Impressão 3D, com as peças separadas</span></button>
              <button type="button" role="menuitem" data-export="obj"><b>OBJ</b><span>Para programas de desenho 3D</span></button>
              <button type="button" role="menuitem" data-export="step"><b>STEP</b><span>Para outros programas CAD</span></button>
              <button type="button" role="menuitem" data-export="glb"><b>GLB</b><span>Com cores e animações, para Blender e páginas da web</span></button>
              <button type="button" role="menuitem" data-act="to-board" title="Enviar este modelo para a Lousa"><b>Lousa</b><span>Visualizador 3D, sem edição</span></button>
            </div>
          </div>
          <button type="button" class="m3d-btn" data-act="collab" title="Colaborar: editar este modelo junto com outro aparelho da rede" aria-label="Colaborar"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.3A6.5 6.5 0 0 1 21.5 20"/></svg></button>
          <input class="m3d-field m3d-name" type="text" aria-label="Nome do modelo">
          <span class="m3d-docks">
            <div class="m3d-help">
              <button type="button" class="m3d-btn" data-act="help" title="Atalhos da Modelagem 3D" aria-label="Atalhos da Modelagem 3D" aria-haspopup="dialog" aria-expanded="false"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9a3.5 3.5 0 1 1 5.2 3.1c-1.1.6-1.7 1.3-1.7 2.4v.5M12 19h.01"/></svg></button>
              <div class="m3d-menu m3d-help-menu" role="dialog" aria-label="Atalhos da Modelagem 3D" hidden></div>
            </div>
            <button type="button" class="m3d-btn" data-act="ribbon" title="Ferramentas" aria-label="Ferramentas" aria-expanded="${!!this.ribbonOpen}"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3M3 13h18M10 13v2h4v-2"/></svg></button>
            <button type="button" class="m3d-btn m3d-dock m3d-versions-btn" data-dock="history" title="Versões e histórico do arquivo (clique ou arraste para a cena; Ctrl+S salva uma versão)" aria-label="Versões e histórico do arquivo"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5M12 7v5l3 2"/></svg><span class="m3d-version-n" hidden></span></button>
            <button type="button" class="m3d-btn m3d-dock" data-dock="tree" title="Peças (clique ou arraste para a cena)" aria-label="Peças">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/></svg>
            </button>
            <button type="button" class="m3d-btn m3d-dock" data-dock="props" title="Propriedades (clique ou arraste para a cena)" aria-label="Propriedades">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5"/></svg>
            </button>
            <div class="m3d-settings">
              <button type="button" class="m3d-btn" data-act="settings" title="Configurações" aria-label="Configurações" aria-haspopup="menu" aria-expanded="false"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button>
              <div class="m3d-menu" role="menu" hidden>
                <button type="button" role="menuitem" data-act="radial-editor"><b>Editar o menu circular</b><span>Escolher e ordenar os ícones</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="true" data-act="branching" class="opt-toggle"><b>Ramificação do histórico</b><span>Mudar um passo antigo abre outro ramo</span></button>
                <button type="button" role="menuitemcheckbox" aria-checked="${this.cotasOn()}" data-act="showcotas" class="opt-toggle"><b>Mostrar cotas ao selecionar</b><span>Comprimento das linhas selecionadas no esboço</span></button>
                <h5>Botões da mesa</h5>
                ${this.TABLE_BUTTONS.map(([id, label, text, icon]) => `<button type="button" role="menuitemcheckbox" aria-checked="${this.tableButtonOn(id)}" data-act="table-button" data-button="${id}" class="opt-toggle m3d-table-opt"><b>${label}</b><span>${text}</span>${icon}</button>`).join("")}
              </div>
            </div>
          </span>
        </div>
        <div class="m3d-ribbon" role="toolbar" aria-label="Ferramentas"${this.ribbonOpen ? "" : " hidden"}>
          <div class="m3d-ribbon-group">
            <button type="button" class="m3d-btn m3d-tool" data-act="drawing" title="Desenho 2D: vistas cotadas deste modelo" aria-label="Desenho 2D"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM15 3v4h4M8.5 11h7v5h-7zM8.5 18.5h7M8.5 17.5v2M15.5 17.5v2"/></svg></button>
            <span>Desenho</span>
          </div>
          <div class="m3d-ribbon-group">
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-center" title="Centralizar peças no meio da mesa (Shift: só as selecionadas)" aria-label="Centralizar"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v5M9.500 5.500L12 8l2.500-2.500M12 21v-5M9.500 18.500L12 16l2.500 2.500M3 12h5M5.500 9.500L8 12l-2.500 2.500M21 12h-5M18.500 9.500L16 12l2.500 2.500M12 11.500v1"/></svg></button>
            <span>Centralizar</span>
          </div>
          <div class="m3d-ribbon-group">
            <div class="m3d-ribbon-row">
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-params" title="Parâmetros: medidas com nome, usadas nas cotas" aria-label="Parâmetros"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M11.500 5c-3-1-4 1-4.400 3.400l-1.300 9c-.400 2-1.400 2.600-2.800 2.100M5.500 10.500h6M13 12l7 8M20 12l-7 8"/></svg></button>
            <button type="button" class="m3d-btn m3d-tool" data-act="ribbon-configs" title="Configurações: variações da mesma peça" aria-label="Configurações da peça"><svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 10h18M3 15h18M10 5v14"/></svg></button>
            </div>
            <span>Parâmetros</span>
          </div>
          ${this.ribbonTools()}
        </div>
        <div class="m3d-body">
          <aside class="m3d-side m3d-tree" aria-label="Peças"></aside>
          <div class="m3d-stage">
            <div class="m3d-hint" hidden></div>
            <div class="m3d-tools">
              <label title="Encaixe na grade ao mover">Grade
                <select class="m3d-field m3d-snap">
                  ${[0, 0.5, 1, 5, 10].map((v) => `<option value="${v}">${v ? `${String(v).replace(".", ",")} mm` : "livre"}</option>`).join("")}
                </select>
              </label>
              <button type="button" class="m3d-btn m3d-ruler-btn" data-act="ruler" title="Régua: segure e arraste até a grade" aria-label="Régua"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l3 3M13 7l2 2"/></svg></button>
              <button type="button" class="m3d-btn m3d-animate-btn" data-act="animate" title="Animação: linha do tempo e quadros-chave" aria-label="Animação"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M9 4l7 4-7 4zM7 18v-2M12 18v-2M17 18v-2"/></svg></button>
            </div>
            <div class="m3d-busy">Calculando…</div>
            <div class="m3d-timeline" role="toolbar" aria-label="Linha do tempo"></div>
          </div>
          <aside class="m3d-side m3d-props" aria-label="Propriedades"></aside>
          <aside class="m3d-side m3d-history docked" aria-label="Versões e histórico do arquivo"></aside>
          <aside class="m3d-side m3d-branches docked" aria-label="Ramos de edição"></aside>
        </div>
      </div>`;
    const root = main.firstElementChild;
    this.root = root;

    if (!window.Model3DFiles) await loadScriptOnce("./js/model3d/files-window.js");
    if (!window.MeshCache) await loadScriptOnce("./js/model3d/meshcache.js");
    if (!this.combine) await loadScriptOnce("./js/model3d/tools.js");
    if (!window.splineBeziers) await loadScriptOnce("./js/model3d/spline.js");
    if (!window.SketchTools) await loadScriptOnce("./js/model3d/sketch-tools.js");
    if (!this.startSketch) await loadScriptOnce("./js/model3d/sketch.js");
    if (!this.openSketchElementMenu) await loadScriptOnce("./js/model3d/dimensions.js");
    if (!this.openSketchText) await loadScriptOnce("./js/model3d/sketch-text.js");
    if (!this.startExtrude) await loadScriptOnce("./js/model3d/extrude.js");
    if (!this.startRevolve) await loadScriptOnce("./js/model3d/revolve.js");
    if (!this.startOperation) await loadScriptOnce("./js/model3d/solids.js");
    if (!this.previewModify) await loadScriptOnce("./js/model3d/modify.js");
    if (!this.isFacets) await loadScriptOnce("./js/model3d/mesh-ops.js");
    if (!this.placeConstruction) await loadScriptOnce("./js/model3d/construct.js");
    if (!this.openConfigs) await loadScriptOnce("./js/model3d/configs.js");
    if (!window.StandardParts) await loadScriptOnce("./js/model3d/standard-data.js");
    if (!this.openTool) await loadScriptOnce("./js/model3d/assembly.js");
    if (!this.openSection) await loadScriptOnce("./js/model3d/inspect.js");
    if (!this.openLooks) await loadScriptOnce("./js/model3d/appearance.js");
    if (!this.openStudy) await loadScriptOnce("./js/model3d/simulate.js");
    if (!this.isSurface) await loadScriptOnce("./js/model3d/surface.js");
    if (!window.SubD) await loadScriptOnce("./js/model3d/subd.js");
    if (!this.editForm) await loadScriptOnce("./js/model3d/forms.js");
    if (!this.setMeasure) await loadScriptOnce("./js/model3d/references.js");
    if (!this.treeHTML) await loadScriptOnce("./js/model3d/parts.js");
    if (!this.startRefine) await loadScriptOnce("./js/model3d/refine.js");
    if (!this.placeImage) await loadScriptOnce("./js/model3d/images.js");
    if (!this.radialLayout) await loadScriptOnce("./js/model3d/radial-config.js");
    if (!this.goToStep) await loadScriptOnce("./js/model3d/history.js");
    if (!this.applyStep) await loadScriptOnce("./js/model3d/parametric.js");
    if (!this.showStepCard) await loadScriptOnce("./js/model3d/steppreview.js");
    this.bindHistory(root);
    try {
      if (!this.solveJoints) await import("./model3d/joints.js");
      if (!this.playTimeline) await import("./model3d/animation.js");
      if (!this.makeShapes) await import("./model3d/animation-shapes.js");
      if (!this.drawTraces) await import("./model3d/animation-extras.js");
      if (!this.curvesHTML) await import("./model3d/animation-curves.js");
      if (!this.drawAnimation) await import("./model3d/animation-timeline.js");
      await import("./model3d/clipboard.js");
      if (!this.massOf) await import("./model3d/materials.js");
      if (!this.openElectronicsMenu) await import("./model3d/electronics.js");
    } catch (e) {
      console.error(e);
      if (this.root === root && root.isConnected) this.showSceneError("files");
      return;
    }
    this.bindMaterials(root);
    window.Collab3D?.render();
    if (!window.DrawingSheet) await loadScriptOnce("./js/model3d/drawing-sheet.js");
    if (!this.openDrawing) await loadScriptOnce("./js/model3d/drawing.js");
    this.bindJoints(root);
    this.closeSketch();
    if (!this.model) await this.load();
    if (!this.view) {
      this._viewPromise ||= import("./model3d/viewport.js").then((m) =>
        m.createViewport({
        onPick: (id, additive, hit) => (this.anim?.aiming ? this.aimNote(id, hit) : this.toolPanel?.def.pick ? this.toolPanel.def.pick.call(this, id, additive, hit) : this.pick(id, additive, hit)), onTransform: (id, t) => this.applyTransform(id, t),
        // Sobre uma peça: o que fazer com ela. No vazio, sem seleção: criar uma forma
        onRuler: (origin) => this.placeRuler(origin),
        onRulerMenu: (x, y) => this.openRulerMenu(x, y),
        canBox: () => !this.tool && !this.sketch && !this.operating,
        onTableButton: (name, shift) => { if (name === "center") this.centerParts(shift); else if (name === "params") { this.paramsFrom = null; this.toggleParameters(); } else if (name === "time") this.toggleAnimation(); },
        onImage: (event) => this.onImageEvent(event),
        onBox: (ids, additive, drag) => this.boxSelect(ids, additive, drag),
        onDimension: (...args) => this.editDimension(...args),
        onContext: (id, x, y) => {
          if (this.finishMarks?.() || this.operating || this.tool?.type === "form") return;
          const sketched = id && this.isFlat(this.model.features.find((f) => f.id === id));
          if (!this.tool && !sketched && !this.selection.includes(id) && this.openElementMenu?.(x, y)) return;
          if (id) { if (!this.selection.includes(id)) this.select(id); this.openPartMenu(x, y); }
          else if (!this.selectedId) this.openShapeMenu(x, y);
        },
      }));
      try {
        this.view = await this._viewPromise;
      } catch (e) {
        this._viewPromise = null;
        console.error(e);
        if (this.root === root && root.isConnected) this.showSceneError(/module|fetch/i.test(e.message) ? "files" : "blocked");
        return;
      }
    }
    if (this.root !== root || !root.isConnected) return;
    root.querySelector(".m3d-stage").prepend(this.view.el);
    if (this.mode) this.view.setGizmoMode(this.mode);
    this.view.setSnap(this.snap);
    this.clearRefine?.();
    this.clearForm?.();
    this.tool = null;
    root.querySelector(".m3d-snap").value = String(this.snap);
    this.bind(root);
    this.bindTree(root);
    window.Model3DFiles.mount(root);
    this.mountParameters(root);
    this.bindImageDrop(root);
    this.refresh();
    if (this.view.lost?.()) this.showSceneError("lost");
  },

  // Sem a cena 3D os botões não têm o que fazer: um aviso diz o que houve e como voltar
  showSceneError(kind) {
    const root = this.root;
    if (!root?.isConnected) return;
    this.clearSceneError();
    const box = document.createElement("div");
    box.className = "m3d-scene-error";
    box.setAttribute("role", "alert");
    const [title, text, action] = kind === "files"
      ? ["Faltam arquivos da cena 3D", "O navegador não conseguiu carregá-los. Verifique a internet (ou se o servidor local do PaperDash está ligado) e recarregue. Seu modelo está salvo.", "Recarregar a página"]
      : kind === "lost"
      ? ["A cena 3D parou", "A placa de vídeo foi reiniciada (é comum depois de suspender o computador). Seu modelo está salvo.", "Recarregar a página"]
      : ["O navegador não liberou o 3D", "Depois de a placa de vídeo reiniciar, o navegador pode bloquear o 3D deste site até ser fechado. Seu modelo está salvo: tente de novo e, se não der, feche o navegador por completo e abra outra vez (no Chrome e no Edge, o endereço chrome://restart faz isso).", "Tentar de novo"];
    box.innerHTML = `<b>${title}</b><p>${text}</p><button type="button" class="m3d-btn on">${action}</button>`;
    box.querySelector("button").addEventListener("click", () => (kind === "blocked" ? this.renderWorkspace() : location.reload()));
    root.appendChild(box);
  },

  clearSceneError() {
    this.root?.querySelector(".m3d-scene-error")?.remove();
  },

  bind(root) {
    root.addEventListener("pointerdown", (e) => { this.startWindowDrag(e); this.startRulerDrag(e); });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const d = b.dataset;
      if (d.export) { this.toggleExportMenu(false); this.exportModel(d.export); }
      else if (d.act === "export") this.toggleExportMenu();
      else if (d.act === "ribbon") {
        this.ribbonOpen = !this.ribbonOpen;
        b.setAttribute("aria-expanded", String(this.ribbonOpen));
        this.animateRibbon(root.querySelector(".m3d-ribbon"), this.ribbonOpen);
      }
      else if (d.act === "to-board") {
        if (isNavTabHidden("board")) return showToast("A Lousa está oculta. Ative-a em Configurações para enviar.", "info");
        this.toggleExportMenu(false);
        this.sendToBoard();
      }
      else if (d.act === "radial-editor") this.openRadialEditorFromSettings(e.target.closest("button"));
      else if (d.act === "settings") this.toggleSettingsMenu();
      else if (d.act === "help") this.toggleHelpMenu();
      else if (d.act === "branching") this.toggleBranching();
      else if (d.act === "showcotas") this.toggleShowCotas();
      else if (d.act === "table-button") this.toggleTableButton(e.target.closest("[data-button]"));
      else if (d.act === "drawing") this.openDrawing();
      else if (d.act === "ribbon-center") { if (!this.sketch && !this.tool) this.centerParts(e.shiftKey); else showToast("Termine o que está fazendo para centralizar as peças.", "info"); }
      else if (d.act === "ribbon-params") { this.paramsFrom = b; this.toggleParameters(); }
      else if (d.act === "ribbon-configs") this.openConfigs();
      else if (d.act === "animate") this.toggleAnimation();
      else if (d.tool) this.runRibbonTool(d.tool);
      else if (d.act === "collab") window.Collab3D.toggle();
      else if (d.act === "files") window.Model3DFiles.toggle();
      else if (d.act === "duplicate") this.duplicateSelected();
      else if (d.act === "delete") this.removeSelected();
      else if (d.op) this.combine(d.op);
      else if (d.act === "hole") this.toggleHole();
      else if (d.act === "toggle-envelope") this.toggleElectronicEnvelope();
      else if (d.act === "ungroup") this.ungroup();
      else if (d.act === "editsketch") this.editSketch();
      else if (d.act === "editform") this.editForm(this.selectedId);
      else if (d.act === "convertform") this.convertForm(this.selectedId);
      else if (d.act === "freeform") this.unconvertForm(this.selectedId);
      else if (d.coil) this.setCoil(d.coil);
      else if (d.act === "removechild") this.removeChild();
      else if (d.child) this.selectChild(d.child.split("/"));
      else if (d.mirror) this.mirror(Number(d.mirror));
      else if (d.repeat === "path") this.startOperation("patternpath", { ids: this.selectedList().filter((f) => f.type !== "sketch").map((f) => f.id) });
      else if (d.repeat === "feature") this.startOperation("patternfeature", { id: this.selectedId });
      else if (d.repeat) this.repeatSelected(d.repeat === "circle");
      else if (d.eye) this.toggleShown(d.eye);
      else if (d.cotas) this.toggleCotas(d.cotas);
      else if (d.pick && e.detail !== 2) this.select(d.pick, e.shiftKey || e.ctrlKey || e.metaKey);
      else if (d.dock) { if (Date.now() > this.dockClickUntil) this.togglePanel(d.dock); }
      else if (d.close) this.togglePanel(d.close);
    });
    root.addEventListener("input", (e) => {
      if ("electronicControl" in e.target.dataset) this.setElectronicControl(e.target.value);
    });
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.classList.contains("m3d-name")) {
        this.model.name = t.value.trim() || this.model.name;
        this.save();
        this.refresh();
      } else if (t.classList.contains("m3d-snap")) {
        this.setSnap(Number(t.value));
      } else if (t.dataset.rep) {
        const v = parseFloat(String(t.value).replace(",", "."));
        if (Number.isFinite(v)) this.repeat[t.dataset.rep] = v;
      } else if (t.dataset.field) {
        this.setField(t.dataset.field, t.dataset.key, t.value);
      }
    });
  },

  shapeItems() {
    // Cada forma aparece como um sólido sombreado: claro em cima, escuro do lado
    const [light, mid, dark] = ["#c7d2fe", "#6366f1", "#4338ca"];
    const icons = {
      box: `<path fill="${light}" d="M12 3l8 4.5-8 4.5-8-4.5z"/><path fill="${mid}" d="M4 7.5l8 4.5v9l-8-4.5z"/><path fill="${dark}" d="M20 7.5L12 12v9l8-4.5z"/>`,
      cylinder: `<path fill="${mid}" d="M5 6v12c0 1.7 3.1 3 7 3V6z"/><path fill="${dark}" d="M19 6v12c0 1.7-3.1 3-7 3V6z"/><ellipse fill="${light}" cx="12" cy="6" rx="7" ry="3"/>`,
      sphere: `<defs><radialGradient id="m3d-ball" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#eef2ff"/><stop offset="0.45" stop-color="${mid}"/><stop offset="1" stop-color="#312e81"/></radialGradient></defs><circle fill="url(#m3d-ball)" cx="12" cy="12" r="9.5"/>`,
      cone: `<path fill="${mid}" d="M12 3L5 18c0 1.7 3.1 3 7 3z"/><path fill="${dark}" d="M12 3l7 15c0 1.700-3.100 3-7 3z"/>`,
      coil: `<path fill="none" stroke="${dark}" stroke-width="2.6" stroke-linecap="round" d="M6 6c0 2 12 2 12 0M6 11c0 3 12 3 12 0M6 16c0 3 12 3 12 0"/><path fill="none" stroke="${light}" stroke-width="2.6" stroke-linecap="round" d="M6 6c0-3 12-3 12 0 0 3-12 3-12 5s12 2 12 5-12 3-12 5"/>`,
      torus: `<path fill="${mid}" fill-rule="evenodd" d="M12 5c5.800 0 10.500 3.100 10.500 7s-4.700 7-10.500 7S1.500 15.900 1.500 12 6.200 5 12 5zm0 4.800c-2.200 0-4 1-4 2.200s1.800 2.200 4 2.200 4-1 4-2.200-1.800-2.200-4-2.200z"/><path fill="${dark}" d="M1.5 12c0 3.9 4.700 7 10.500 7s10.500-3.100 10.500-7c-1 2.800-5.300 4.6-10.500 4.6S2.500 14.800 1.500 12z"/><path fill="none" stroke="${light}" stroke-width="1.6" stroke-linecap="round" d="M5 9.5c1.500-1.500 4-2.400 7-2.400"/>`,
    };
    return Object.entries(this.SHAPES).map(([id, shape]) => [id, shape.label, icons[id]]);
  },

  openShapeMenu(x, y) {
    this.openRadial(x, y, [...this.shapeItems(),
      ["sketch", "Desenhar esboço", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"],
      ["form", "Forma livre", this.SOLID_ICONS.form],
      ["construct", "Construção (plano, eixo, ponto)", this.SOLID_ICONS.construct],
      ["electronics", "Eletrônica (SPICE 3D)", this.ELECTRONICS_ICON || "M7 7h10v10H7zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4"],
      ["import", "Importar (STL, OBJ, 3MF, STEP)", "M12 4v11M7.5 11L12 15.5 16.5 11M4 17v3h16v-3"],
      ...(this.otherModels?.().length ? [["component", "Inserir outro modelo", "M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM7.5 14v6M4.5 17h6"]] : [])],
      (type) => (type === "form" ? this.openFormMenu(x, y, () => this.openShapeMenu(x, y)) : type === "construct" ? this.openConstructMenu(x, y, null, () => this.openShapeMenu(x, y)) : type === "electronics" ? this.openElectronicsMenu(x, y, () => this.openShapeMenu(x, y)) : type === "component" ? this.openComponentMenu(x, y) : type === "sketch" ? this.startSketch() : type === "import" ? this.importSTL() : this.addShape(type)), undefined, false, "main");
  },

  // Menu circular igual ao da Lousa (mesmas classes .pdf-radial-*, medidas e animação)
  // `page` liga o menu à personalização (radial-config.js); `sub` vem de um submenu
  openRadial(x, y, items, onChoose, active, disabled, page, sub) {
    this.closeRadial(true);
    // Um atalho só quer saber o que este menu ofereceria agora, sem mostrá-lo
    if (this.radialProbe) return this.radialProbe.push({ items, onChoose, disabled });
    const layout = page && this.radialLayout ? this.radialLayout(page, items, onChoose)
      : { list: items.map((item) => ({ item, run: () => onChoose(item[0]) })), next: null };
    const entries = new Map(layout.list.map((e) => [e.item[0], e]));
    const open = (target) => this.openRadial(x, y, items, onChoose, active, disabled, target, { back: () => this.openRadial(x, y, items, onChoose, active, disabled, page, sub) });
    const next = layout.next && this.radialLayout(layout.next, items, onChoose).list.length ? layout.next : null;
    const menu = document.createElement("div");
    menu.id = "m3d-context-menu";
    menu.className = "fixed z-50 touch-none";
    menu.setAttribute("data-open", "false");
    const itemsHtml = layout.list.map(({ item: [mode, label, path] }, i) => {
      const angle = -Math.PI / 2 + i * (Math.PI * 2 / layout.list.length);
      const at = (r) => [(Math.cos(angle) * r).toFixed(2), (Math.sin(angle) * r).toFixed(2)];
      const [rx, ry] = at(78), [rxh, ryh] = at(86);
      return `<button type="button" class="pdf-radial-item" data-item-id="${mode}" data-label="${label}" data-active="${[].concat(active).includes(mode)}" data-hovered="false"
        ${disabled ? "disabled" : ""} title="${label}" aria-label="${label}" style="--rx:${rx}px; --ry:${ry}px; --rx-hover:${rxh}px; --ry-hover:${ryh}px;">
        ${this.radialInner(path)}
      </button>`;
    }).join("");
    const hubLabel = sub ? "Voltar" : "Fechar menu";
    const hubStyle = next ? ' style="width:34px; height:34px;"' : "";
    menu.innerHTML = `<div class="pdf-radial-ring"></div>${itemsHtml}
      <div class="pdf-radial-hub"${next ? ' style="gap:6px;"' : ""}>
        <button type="button" class="pdf-radial-hub-btn" data-item-id="hub" data-label="${hubLabel}" data-hovered="false" title="${hubLabel}" aria-label="${hubLabel}"${hubStyle}>
          ${sub ? `<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M15.5 19l-7-7 7-7v14z"/></svg>`
            : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`}
        </button>
        ${next ? `<button type="button" class="pdf-radial-hub-btn" data-item-id="next" data-label="${this.radialPageLabel(next)}" data-hovered="false" title="${this.radialPageLabel(next)}"${hubStyle}>
          <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8.5 5l7 7-7 7V5z"/></svg>
        </button>` : ""}
      </div>
      <div class="pdf-radial-caption" data-visible="false"></div>`;
    const half = 112, margin = 14;
    const clamp = (v, max) => Math.min(Math.max(v, half + margin), max - half - margin);
    menu.style.left = `${Math.round(clamp(x, window.innerWidth) - half)}px`;
    menu.style.top = `${Math.round(clamp(y, window.innerHeight) - half)}px`;

    // Shift ou Ctrl sobre um botão com variantes troca o botão enquanto a tecla estiver apertada
    let hovered = null, over = null, worn = null, wornKey = null;
    // Um menu pode trazer as próprias variantes (items.variants); sem elas, valem as das ferramentas
    const variant = (id, key) => (items.variants || this.TOOL_VARIANTS)?.[id]?.[key];
    const keyOf = (e) => (e.shiftKey ? "Shift" : e.ctrlKey ? "Control" : e.altKey ? "Alt" : null);
    const wear = (key) => {
      const next = over && variant(over.dataset.itemId, key) ? over : null;
      if (next === worn && (!next || key === wornKey)) return;
      if (worn && worn !== next) this.swapRadialItem(menu, worn, entries.get(worn.dataset.itemId).item);
      worn = next;
      wornKey = next && key;
      if (worn) this.swapRadialItem(menu, worn, variant(worn.dataset.itemId, key));
      if (over) hover(over);
    };
    this.radialKeys = new AbortController();
    for (const type of ["keydown", "keyup"]) {
      window.addEventListener(type, (e) => {
        if (!["Shift", "Control", "Alt"].includes(e.key)) return;
        // Soltar o Alt levaria o foco para o menu do navegador
        if (e.key === "Alt") e.preventDefault();
        wear(type === "keydown" ? e.key : keyOf(e));
      }, { signal: this.radialKeys.signal });
    }
    const hover = (btn) => {
      over = btn;
      hovered = btn?.dataset.itemId || null;
      menu.querySelectorAll("[data-item-id]").forEach((b) => b.setAttribute("data-hovered", String(b === btn)));
      const cap = menu.querySelector(".pdf-radial-caption");
      cap.textContent = btn?.dataset.label || "";
      cap.setAttribute("data-visible", String(!!btn));
    };
    const choose = (id, key) => {
      const other = variant(id, key)?.[0];
      if (other) {
        this.closeRadial();
        if (items.variants) return onChoose(other);
        return this.sketch ? this.setSketchTool(other) : this.startSketch(null, () => this.setSketchTool(other));
      }
      if (id === "hub" && sub) return sub.back();
      const entry = entries.get(id);
      if (id === "next") return open(next);
      if (entry?.page) return open(entry.page);
      this.closeRadial();
      if (id !== "hub") entry?.run();
    };
    menu.querySelectorAll("[data-item-id]").forEach((b) => {
      b.addEventListener("mouseenter", (e) => { hover(b); wear(keyOf(e)); });
      // Saiu do botão: ele volta ao normal
      b.addEventListener("mouseleave", (e) => {
        // Passar do ícone para o resto do próprio setor mantém a variante
        if (e.relatedTarget?.classList.contains("pdf-radial-ring")) return;
        const was = over; over = null; wear(null); over = was;
      });
      b.addEventListener("click", (e) => { e.stopPropagation(); choose(b.dataset.itemId, keyOf(e)); });
      b.addEventListener("pointerdown", (e) => this.holdShape(b.dataset.itemId, e));
    });
    // Como na Lousa: clicar no anel confirma o item destacado
    menu.querySelector(".pdf-radial-ring").addEventListener("click", (e) => { if (hovered && hovered !== "hub") choose(hovered, keyOf(e)); });
    // O setor inteiro vale como o ícone, também para arrastar
    menu.querySelector(".pdf-radial-ring").addEventListener("pointerdown", (e) => { if (hovered) this.holdShape(hovered, e); });
    menu.addEventListener("contextmenu", (e) => { e.preventDefault(); this.finishMarks?.(); });
    document.body.appendChild(menu);
    requestAnimationFrame(() => requestAnimationFrame(() => menu.setAttribute("data-open", "true")));
  },

  // Troca o ícone de um botão do menu: a fatia atual sai para fora e para baixo e a nova chega por cima
  swapRadialItem(menu, btn, [, label, path]) {
    const slice = menu._radial?.list.find((i) => i.btn === btn)?.path;
    const parts = [btn, slice].filter(Boolean);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let old = [];
    if (!still) {
      menu.querySelectorAll(".m3d-radial-ghost").forEach((g) => g.remove());
      old = parts.map((part) => {
        const ghost = part.cloneNode(true);
        ghost.removeAttribute("data-item-id");
        ghost.classList.add("m3d-radial-ghost");
        part.after(ghost);
        return ghost;
      });
    }
    btn.innerHTML = this.radialInner(path);
    btn.title = btn.dataset.label = label;
    btn.setAttribute("aria-label", label);
    if (still) return;
    const x = parseFloat(btn.style.getPropertyValue("--rx")) / 78, y = parseFloat(btn.style.getPropertyValue("--ry")) / 78;
    const out = `${(x * 30).toFixed(1)}px ${(y * 30 + 26).toFixed(1)}px`;
    const above = `${(x * 30).toFixed(1)}px ${(y * 30 - 26).toFixed(1)}px`;
    // Do botão só o desenho se move: se ele próprio saísse do lugar, escaparia do mouse e desfaria a troca
    const moving = (part) => (part.matches("button") ? [...part.children].filter((c) => !c.classList.contains("radial-key")) : [part]);
    for (const ghost of old.flatMap(moving)) {
      ghost.animate([{ translate: "0px 0px", opacity: 1 }, { translate: out, opacity: 0 }], { duration: 240, easing: "ease-in", fill: "forwards" })
        .finished.finally(() => (ghost.closest(".m3d-radial-ghost") || ghost).remove());
    }
    for (const part of parts.flatMap(moving)) {
      part.animate([{ translate: above, opacity: 0 }, { translate: "0px 0px", opacity: 1 }], { duration: 280, delay: 60, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
    }
  },

  closeRadial(instant) {
    this.radialKeys?.abort();
    const menu = document.getElementById("m3d-context-menu");
    if (this.elementMarked) {
      this.elementMarked = false;
      this.view?.setMarks([]);
    }
    if (!menu) return false;
    const wasOpen = !menu.dataset.closing;
    menu.dataset.closing = "1";
    menu.setAttribute("data-open", "false");
    if (instant) menu.remove();
    else setTimeout(() => menu.remove(), 220);
    return wasOpen;
  },

  // Abre e recolhe a faixa de ferramentas: a altura cresce ou encolhe e a cena acompanha
  animateRibbon(bar, open) {
    bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    bar.hidden = false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { bar.hidden = !open; return; }
    const full = { height: `${bar.offsetHeight}px`, opacity: 1 };
    // A margem negativa anula o espaço entre a faixa e os vizinhos enquanto ela está recolhida
    const closed = { height: "0px", opacity: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0, borderBottomWidth: 0, marginTop: "-8px" };
    const slide = bar.animate(open ? [closed, full] : [full, closed], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: open ? "none" : "forwards" });
    bar.querySelectorAll(".m3d-ribbon-group").forEach((group, i) => {
      const away = { opacity: 0, transform: "translateY(-10px) scale(0.85)" }, here = { opacity: 1, transform: "none" };
      group.animate(open ? [away, here] : [here, away], { duration: 200, delay: open ? 60 + i * 40 : 0, easing: "ease-out", fill: open ? "backwards" : "forwards" });
    });
    if (!open) slide.onfinish = () => {
      bar.hidden = true;
      bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    };
  },

  cotasOn() { return localStorage.getItem("paperdash-m3d-cotas") !== "off"; },

  // Como na Lousa: o menu se recolhe, o editor cresce a partir da opção e depois volta para ela
  openRadialEditorFromSettings(button) {
    const menu = button?.closest(".m3d-menu");
    if (!menu) return this.openRadialEditor();
    const origin = button.getBoundingClientRect();
    const tucked = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px) scale(0.92)" }];
    const leave = menu.animate(tucked, { duration: 220, easing: "ease-in" });
    leave.onfinish = () => this.toggleSettingsMenu(false);
    this.openRadialEditor({
      origin,
      onClosed: () => {
        if (APP.activeTab !== "model3d" || !menu.isConnected) return;
        this.toggleSettingsMenu(true);
        menu.animate([tucked[1], tucked[0]], { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      },
    });
  },

  // Peça pintada como selecionada; não enquanto se trabalha numa face, aresta ou vértice dela
  lit(id) { return this.selection.includes(id) && !(this.tool?.element && this.tool.id === id); },

  // Botões deitados na mesa: cada um se liga ou desliga nas configurações (guardam-se os desligados)
  TABLE_BUTTONS: [["intersect", "Interseção (no esboço)", "Traz o corte das peças pelo plano (I)",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="M128 40l68 38v34M128 40L60 78v34M60 148v30l68 38 68-38v-30"/><path d="M32 130h192" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["center", "Centralizar peças", "Junta as peças no meio da mesa",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><path fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" d="M128 36v46M106 62l22 22 22-22M128 220v-46M106 194l22-22 22 22M36 128h46M62 106l22 22-22 22M220 128h-46M194 106l-22 22 22 22"/><circle cx="128" cy="128" r="17" fill="#fff"/></svg>'],
    ["import", "Importar SVG/DXF (no esboço)", "Traz o desenho de um arquivo para o esboço",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="M56 160v36a16 16 0 0 0 16 16h112a16 16 0 0 0 16-16v-36"/><path d="M128 40v120M84 118l44 44 44-44" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["params", "Parâmetros", "Medidas com nome, para usar nas cotas",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"><path d="M122 56c-28-8-40 6-44 34l-14 96c-4 22-14 28-30 22M50 108h62"/><path d="M134 116l72 80M206 116l-72 80" stroke="#fbbf24" stroke-width="20"/></g></svg>'],
    ["time", "Animação", "Linha do tempo: peças, juntas, câmera e parâmetros",
    '<svg width="30" height="30" viewBox="0 0 256 256" aria-hidden="true"><rect x="8" y="8" width="240" height="240" rx="52" fill="#4f46e5"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><circle cx="128" cy="128" r="84"/><path d="M108 90v76l60-38z" fill="#fbbf24" stroke="#fbbf24"/></g></svg>']],

  hiddenTableButtons() {
    try { return JSON.parse(localStorage.getItem("paperdash-m3d-table-hidden")) || []; } catch (_) { return []; }
  },

  tableButtonOn(id) { return !this.hiddenTableButtons().includes(id); },

  toggleTableButton(button) {
    const id = button.dataset.button;
    const on = this.tableButtonOn(id);
    const hidden = this.hiddenTableButtons().filter((i) => i !== id);
    localStorage.setItem("paperdash-m3d-table-hidden", JSON.stringify(on ? [...hidden, id] : hidden));
    button.setAttribute("aria-checked", String(!on));
    this.refresh();
    if (this.sketch) this.drawSketch();
  },

  toggleSettingsMenu(force) {
    const menu = this.root?.querySelector(".m3d-settings .m3d-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    menu.hidden = !open;
    this.root.querySelector('[data-act="settings"]').setAttribute("aria-expanded", String(open));
  },

  toggleHelpMenu(force) {
    const menu = this.root?.querySelector(".m3d-help-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    if (open) menu.innerHTML = this.shortcutsHelp();
    menu.hidden = !open;
    this.root.querySelector('[data-act="help"]').setAttribute("aria-expanded", String(open));
  },

  toggleExportMenu(force) {
    const menu = this.root?.querySelector(".m3d-menu");
    if (!menu) return;
    const open = force ?? menu.hidden;
    menu.hidden = !open;
    // Como no SPICE: a seta mostra se a Lousa fica acima ou abaixo da Modelagem 3D na barra lateral
    const ids = getOrderedModules().map((m) => m.id);
    const label = menu.querySelector('[data-act="to-board"] b');
    if (label) {
      // Lousa oculta nas configurações: a opção fica apagada, com um traço no lugar da seta
      const off = isNavTabHidden("board"), option = label.parentElement;
      label.textContent = `${off ? "—" : ids.indexOf("board") < ids.indexOf("model3d") ? "↑" : "↓"} Lousa`;
      option.setAttribute("aria-disabled", String(off));
      option.title = off ? "A Lousa está oculta. Ative-a em Configurações para enviar." : "Enviar este modelo para a Lousa";
    }
    this.root.querySelector('[data-act="export"]').setAttribute("aria-expanded", String(open));
  },

  // Peças, Propriedades e Versões: ícones no menu superior que abrem como janelas
  togglePanel(key, open) {
    const win = (this.windows[key] ||= {});
    win.open = open ?? !win.open;
    this.saveWindows();
    this.refresh();
  },

  saveWindows() {
    localStorage.setItem("paperdash-m3d-windows", JSON.stringify(this.windows));
  },

  fillPanel(key, title, body) {
    const panel = this.root.querySelector(`.m3d-${key}`);
    const open = !!this.windows[key]?.open;
    panel.classList.toggle("docked", !open);
    const icon = this.root.querySelector(`[data-dock="${key}"]`);
    icon.classList.toggle("on", open);
    icon.setAttribute("aria-pressed", String(open));
    const scroll = panel.querySelector(".m3d-side-body")?.scrollTop || 0;
    this.placeWindow(key);
    panel.innerHTML = `
      <div class="m3d-side-head">
        <h3>${title}</h3>
        <button type="button" class="m3d-close" data-close="${key}" title="Guardar no menu superior" aria-label="Guardar ${title} no menu superior">✕</button>
      </div>
      <div class="m3d-side-body">${body}</div>
      <span class="m3d-grip" aria-hidden="true"></span>`;
    panel.querySelector(".m3d-side-body").scrollTop = scroll;
  },

  // Posição e tamanho das janelas viram variáveis CSS (ignoradas na tela estreita)
  placeWindow(key) {
    const panel = this.root.querySelector(`.m3d-${key}`);
    for (const [prop, value] of Object.entries(this.windows[key] || {})) {
      if (prop !== "open") panel.style.setProperty(`--${prop}`, `${value}px`);
    }
  },

  // Arrasta um ícone para a cena, move uma janela pelo título ou redimensiona pelo canto
  startWindowDrag(e) {
    const dock = e.target.closest("[data-dock]");
    const handle = e.target.closest(".m3d-grip, .m3d-side-head");
    if (!(dock || handle) || e.button !== 0 || (handle && e.target.closest("button"))) return;
    if (window.matchMedia("(max-width: 800px)").matches) return;
    const key = dock ? dock.dataset.dock : ["tree", "props", "history", "branches"].find((k) => handle.closest(".m3d-side").classList.contains(`m3d-${k}`));
    const panel = this.root.querySelector(`.m3d-${key}`);
    const area = panel.parentElement;
    const source = dock || panel;
    const resize = !!handle?.classList.contains("m3d-grip");
    const start = { px: e.clientX, py: e.clientY, x: panel.offsetLeft, y: panel.offsetTop, w: panel.offsetWidth, h: panel.offsetHeight };
    const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)));
    let moved = false, docking = false;
    e.preventDefault();
    source.setPointerCapture(e.pointerId);
    const front = () => area.querySelectorAll(".m3d-side").forEach((el) => el.classList.toggle("front", el === panel));
    if (!dock) front();
    const move = (ev) => {
      const dx = ev.clientX - start.px, dy = ev.clientY - start.py;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        if (dock) {
          const win = (this.windows[key] ||= {});
          win.h ||= Math.min(360, area.clientHeight - 16);
          this.togglePanel(key, true);
          front();
        }
      }
      const geo = { ...this.windows[key] };
      // Soltar em cima do menu superior guarda a janela
      docking = !resize && ev.clientY < area.getBoundingClientRect().top;
      panel.classList.toggle("docking", docking);
      if (resize) {
        Object.assign(geo, { x: start.x, y: start.y });
        geo.w = clamp(start.w + dx, 160, area.clientWidth - start.x);
        geo.h = clamp(start.h + dy, 120, area.clientHeight - start.y);
      } else {
        const rect = area.getBoundingClientRect();
        const x = dock ? ev.clientX - rect.left - panel.offsetWidth / 2 : start.x + dx;
        const y = dock ? ev.clientY - rect.top - 16 : start.y + dy;
        geo.x = clamp(x, 0, area.clientWidth - panel.offsetWidth);
        geo.y = clamp(y, 0, area.clientHeight - 130);
      }
      this.windows[key] = geo;
      this.placeWindow(key);
    };
    const end = () => {
      source.removeEventListener("pointermove", move);
      panel.classList.remove("docking");
      if (!moved) return;
      if (dock) this.dockClickUntil = Date.now() + 300;
      if (docking) this.togglePanel(key, false);
      else this.saveWindows();
    };
    source.addEventListener("pointermove", move);
    source.addEventListener("lostpointercapture", end, { once: true });
  },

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

    this.fillPanel("tree", "Peças", this.treeHTML() + (this.jointsHTML?.() || ""));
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
    this.fillPanel("props", "Propriedades", many ? `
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

  // Botões da faixa Ferramentas que abrem janelas: [nome do grupo, [[id, título, ícone, função], …]]
  RIBBON_TOOLS: [
    ["Montagem", [
      ["relations", "Relações: grupos rígidos, vínculos entre movimentos e contato", "M7 7m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0M17 17m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0M9.500 9.500l5 5", "openRelations"],
      ["interference", "Interferência: peças que ocupam o mesmo lugar", "M9 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0", "openInterference"],
      ["bom", "Lista de materiais", "M4 5h16v14H4zM4 10h16M4 14.500h16M9 5v14", "openBOM"],
      ["explode", "Vista explodida", "M9 9h6v6H9zM12 6V2M12 22v-4M6 12H2M22 12h-4M10.500 3.500L12 2l1.500 1.500M10.500 20.500L12 22l1.500-1.500", "openExplode"],
      ["standard", "Peças padrão: parafusos, porcas, arruelas, pinos e rolamentos", "M8 3h8v5H8zM10 8v13h4V8M10 11.500l4-1.500M10 15l4-1.500M10 18.500l4-1.500", "openStandard"],
    ]],
    ["Inspecionar", [
      ["distance", "Distância entre duas peças", "M3 4v16M21 4v16M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3", "openDistance"],
      ["section", "Corte na visualização: ver as peças por dentro", "M4 7l8-4 8 4v10l-8 4-8-4zM12 3v18M12 8l8-1M12 13l8-1M12 18l8-1", "openSection"],
      ["inertia", "Massa e momentos de inércia", "M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 3v5M12 16v5M3 12h5M16 12h5M18.500 5.500a9 9 0 0 1 2 3M20.500 5v3.500H17", "openInertia"],
      ["check", "Análise de superfície: inclinação, zebra e curvatura", "M3 17C7 5 17 5 21 17M7 10.500l2 9M12 8v12M17 10.500l-2 9", "openSurfaceCheck"],
      ["walls", "Espessura das paredes e alcance da ferramenta", "M4 4h5v16H4zM15 4h5v16h-5zM9 12h6M11 10l-2 2 2 2M13 10l2 2-2 2", "openWalls"],
    ]],
    ["Animação", [
      ["animate", "Animação: linha do tempo e quadros-chave", "M3 17h18M7 17v.01M12 17v.01M17 17v.01M9 4l7 4-7 4z", "toggleAnimation"],
    ]],
    ["Aparência", [
      ["looks", "Aparências: biblioteca de materiais e texturas", "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 3a14 14 0 0 1 0 18M4 8.500c5 2.500 11 2.500 16 0M4 15.500c5-2.500 11-2.500 16 0", "openLooks"],
      ["decals", "Decalques: imagem ou texto colado na peça", "M4 4h16v10l-6 6H4zM20 14h-6v6M8 9h8M8 13h4", "openDecals"],
      ["views", "Vistas salvas, lente e estilo visual", "M3 7h4l2-3h6l2 3h4v12H3zM12 13m-3.500 0a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0", "openViews"],
      ["render", "Render: imagem realista com luzes e ambiente", "M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400", "openRender"],
      ["record", "Gravar animação em vídeo ou GIF", "M3 6h12v12H3zM15 10l6-3v10l-6-3M9 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0", "openRecord"],
    ]],
    ["Simulação", [
      ["static", "Tensão estática: forças, apoios e fator de segurança", "M3 20h18M5 20V9M5 9c5 0 9 1 14 5M19 4v7M16.500 8.500L19 11l2.500-2.500", "openStatic"],
      ["modal", "Frequências naturais (vibração)", "M2 12c2-8 4-8 6 0s4 8 6 0 4-8 6 0M22 5v14", "openModal"],
      ["thermal", "Calor e tensão térmica", "M10 4a2 2 0 1 1 4 0v9.500a4.500 4.500 0 1 1-4 0zM12 9v8M18 5h3M18 9h3", "openThermal"],
      ["buckling", "Flambagem: a carga que entorta uma peça esbelta", "M12 1.500v3M10 3l2 2 2-2M12 5.500c6 5 6 8 0 13M6 21h12M12 5.500v13", "openBuckling"],
      ["impact", "Impacto: queda ou carga rápida", "M4 21h16M8 3h8v8H8zM5 17l3-2M19 17l-3-2M12 13v5", "openImpact"],
      ["shape", "Otimização de forma: tirar material sem perder rigidez", "M3 6h18v12H3zM8 12a2 2 0 1 0 .01 0M14 9.500l4 0-2 5zM12 6v12", "openShape"],
      ["motion", "Movimento com forças: gravidade, motores e molas", "M12 3v3M12 6L6 17M6 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M12 6l5 9M14.500 19a8 8 0 0 0 5-5M20 17.500V14h-3.500", "openMotionForces"],
    ]],
  ],
  ribbonTools() {
    return this.RIBBON_TOOLS.map(([name, tools]) => `<div class="m3d-ribbon-group"><div class="m3d-ribbon-row">${tools.map(([id, title, icon]) => `<button type="button" class="m3d-btn m3d-tool" data-tool="${id}" title="${title}" aria-label="${title.split(":")[0]}"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg></button>`).join("")}</div><span>${name}</span></div>`).join("");
  },
  runRibbonTool(id) {
    if (this.sketch || this.tool || this.operating) return showToast("Termine o que está fazendo antes de abrir essa janela.", "info");
    this[this.RIBBON_TOOLS.flatMap(([, tools]) => tools).find((t) => t[0] === id)[3]]();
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

  // Recalcula só as formas cujas medidas mudaram; mover e girar não passam pelo motor
  syncScene() {
    const features = this.model.features;
    const ids = new Set(features.map((f) => f.id));
    this.animateParts(ids);
    this.view.keepOnly(ids);
    this.view.setOrigin?.(this.model.origin);
    this.view.setOverlayHook?.(() => this.drawSceneCotas?.());
    const editing = this.sketch?.kind === "sketch" ? this.sketch.edit[0] : null;
    for (const id of this.meshKeys.keys()) if (!ids.has(id)) this.meshKeys.delete(id);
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
      const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children]);
      if (f.type === "electronic") this.syncElectronicVisual?.(f);
      this.view.place(shown, this.lit(f.id));
      if (this.meshKeys.get(f.id) === key) continue;
      this.meshKeys.set(f.id, key);
      const show = (data) => {
        const now = this.model.features.find((i) => i.id === f.id);
        if (!now || this.meshKeys.get(f.id) !== key) return;
        this.view.setGeometry(f.id, data);
        if (now.type === "electronic") this.syncElectronicVisual?.(now);
        if (data.lost) showToast(`"${now.name}": ${data.lost} aresta(s) ou face(s) escolhidas não existem mais.`, "warning");
        const posed = this.posedPart?.(now) || now;
        this.view.place({ ...posed, visible: this.isShown(now) && posed.shown !== false }, this.lit(now.id));
        this.shapeLanded?.(now.id);
        if (this.mode && this.selection.includes(now.id)) this.view.attach(this.selectedId, this.selection);
        this.updateMeasures?.();
        this.updateJointMarks?.();
      };
      // Forma já calculada ao confirmar uma operação: entra agora, sem um instante com a antiga ou sem nada
      if (this.ready?.id === f.id) {
        show(this.ready.data);
        continue;
      }
      this.call("mesh", { feature: f, meshes: this.meshesFor([f]) }).then(show).catch((e) => {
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

// Clique fora ou Esc fecha a lista de exportação
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".m3d-export")) window.Model3DStudio.toggleExportMenu(false);
  if (!e.target.closest(".m3d-settings")) window.Model3DStudio.toggleSettingsMenu(false);
  if (!e.target.closest(".m3d-help")) window.Model3DStudio.toggleHelpMenu(false);
  if (!e.target.closest("#m3d-context-menu")) window.Model3DStudio.closeRadial();
}, true);
// Como na Lousa: afastar o mouse do menu também fecha
window.addEventListener("pointermove", (e) => {
  const menu = e.pointerType === "mouse" && document.getElementById("m3d-context-menu");
  if (!menu || menu.dataset.open !== "true") return;
  const r = menu.getBoundingClientRect();
  const far = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) > 145;
  // Menu aberto longe do mouse (ao lado da peça): só vale depois que o mouse chegar até ele
  if (!far) delete menu.dataset.far;
  else if (!menu.dataset.far) window.Model3DStudio.closeRadial();
});
document.addEventListener("wheel", () => window.Model3DStudio.closeRadial(), { capture: true, passive: true });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  window.Model3DStudio.toggleExportMenu(false);
  window.Model3DStudio.toggleSettingsMenu(false);
  window.Model3DStudio.toggleHelpMenu(false);
});

document.addEventListener("keydown", (e) => {
  const studio = window.Model3DStudio;
  if (APP.activeTab !== "model3d" || !studio.model || studio.sketch || studio.root?.querySelector(".m3d-draft") || document.getElementById("board-radial-editor-backdrop")) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
  const key = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (key === "y" || (e.shiftKey && key === "z"))) studio.redo();
  else if (mod && key === "z") studio.undo();
  else if (mod && key === "d") studio.duplicateSelected();
  else if (key === "delete" || key === "backspace") studio.removeSelected();
  else if (key === "escape" && studio.planePick) studio.cancelPlanePick();
  else if (key === "escape") { if (!studio.closeRadial()) { if (studio.tool) studio.setTool(null); else studio.select(null); } }
  else return;
  e.preventDefault();
});
