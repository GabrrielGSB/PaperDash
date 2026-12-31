// Conversa do estúdio com o motor 3D: pedidos, motores extras, cancelamento e barra de progresso.
// Completa o window.Model3DStudio.
Object.assign(window.Model3DStudio, {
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
      else this.compute(job.op, job.payload, job.aside).then(job.resolve, job.reject);
    }
    this.busy();
  },

  toggleParallel() {
    localStorage.setItem("paperdash-model3d-paralelo", this.parallelOn() ? "off" : "on");
    this.root?.querySelector('[data-act="parallel"]')?.setAttribute("aria-checked", String(this.parallelOn()));
    if (!this.parallelOn()) { this.helpers.forEach((w) => w.terminate()); this.helpers = []; }
  },

  toggleSimplified() {
    localStorage.setItem("paperdash-model3d-simplificado", this.simplifiedOn() ? "off" : "on");
    this.root?.querySelector('[data-act="simplified"]')?.setAttribute("aria-checked", String(this.simplifiedOn()));
    this.meshKeys.clear();
    this.syncScene();
  },

  computing: new Map(), // formas sendo calculadas: a tela e a miniatura esperam o mesmo cálculo

  // A forma de uma peça sai do que já foi guardado no navegador; o resto vai para o motor
  // aside: forma de passagem, como um quadro de animação. Vai para os motores extras e não é guardada: tomaria o lugar das peças
  async call(op, payload, aside) {
    // Aparelho fraco (pouca memória ou poucos núcleos): malha de tela mais grossa, para modelar sem travar
    if (op === "mesh" && (this.simplifiedOn() || payload.simplified)) {
      // Defeaturing: rosca vira furo liso (sem a hélice, que é o cálculo mais caro) e a malha sai no detalhe leve.
      // Só a tela: o modelo, as medidas e a exportação continuam com a rosca de verdade
      const strip = (f) => f && ({ ...f, ...(f.type === "thread" && { params: { ...f.params, preview: true } }), ...(f.children && { children: f.children.map(strip) }) });
      payload = { ...payload, feature: strip(payload.feature), detail: "leve", simplified: true };
    }
    if (op === "mesh" && !payload.detail) payload = { ...payload, detail: this.detailOverride || ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 ? "leve" : "normal") };
    if (op !== "mesh" || !window.MeshCache) return this.compute(op, payload, aside);
    const key = await MeshCache.key(payload).catch(() => null);
    if (!key) return this.compute(op, payload, aside);
    let job = this.computing.get(key);
    if (!job) {
      job = (async () => {
        const saved = await MeshCache.get(key).catch(() => null);
        // Carregamento preguiçoso por referência: peça que veio do cache aparece só com a malha.
        // O sólido exato só é montado quando uma operação pedir — abrir montagem grande não
        // reconstrói em segundo plano o que ninguém tocou
        if (saved) return saved;
        const since = performance.now();
        const data = await this.compute(op, payload, aside);
        // Forma rápida de calcular não vale o espaço. Conta o tempo desde o começo, e não só o do último passo: ao reabrir, são todos
        if (!aside && Math.max(data.cost || 0, performance.now() - since) > 300) this.keepShape(payload.feature?.id, key, data);
        return data;
      })().finally(() => this.computing.delete(key));
      this.computing.set(key, job);
    }
    return structuredClone(await job);
  },

  // Guarda no navegador depois de uma pausa, e só a forma que ficou: no meio de uma sequência de passos, cada um troca a do anterior
  keeping: new Map(), // peça → { key, data }
  keepShape(id, key, data) {
    const { model } = this;
    this.keeping.set(id ?? key, { key, data, model });
    clearTimeout(this.keepTimer);
    this.keepTimer = setTimeout(() => {
      const list = [...this.keeping];
      this.keeping.clear();
      for (const [part, kept] of list) if (kept.model !== this.model || !this.model || this.model.features.some((f) => f.id === part)) MeshCache.put(kept.key, kept.data).catch(() => {});
    }, 1200);
  },

  // Peças que vieram prontas do navegador: com tudo parado, o motor as monta em segundo plano, para a primeira mudança não esperar
  cold: new Set(),
  warmUp(feature) {
    if (feature?.children && feature.id) this.cold.add(feature.id);
    clearTimeout(this.warmTimer);
    if (!this.cold.size) return;
    this.warmTimer = setTimeout(() => {
      if (!this.model) return this.cold.clear();
      if (this.pending.size) return this.warmUp();
      const features = this.model.features.filter((f) => this.cold.has(f.id) && !this.isFacets?.(f));
      this.cold.clear();
      if (features.length) (this.worker ||= this.startWorker()).postMessage({ id: "warm", op: "warm", payload: { features, meshes: this.meshesFor(features) } });
    }, 700);
  },

  // Um motor é o principal; os furos vão para motores extras, um por peça, em paralelo. Assim o
  // principal fica livre para as prévias enquanto as roscas são geradas
  startWorker() {
    const worker = new Worker("./js/modulos/model3d/motor/kernel-worker.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      if (data.stage) return this.progress?.(data.id, data.stage);
      this.pending.delete(data.id);
      this.busy();
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
      // Heap do OpenCascade só cresce (forma intermediária sem delete vaza ~200 KB por reconstrução).
      // Passou do limite e o motor está livre: recicla, e o próximo cálculo nasce limpo
      const limit = ((navigator.deviceMemory || 8) <= 4 ? 384 : 768) * 1048576;
      if (data.result?.heap > limit && ![...this.pending.values()].some((job) => job.worker === worker)) {
        worker.terminate();
        if (this.worker === worker) this.worker = null;
        this.helpers = this.helpers.filter((w) => w !== worker);
      }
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
  workerFor(op, payload, aside) {
    const load = (w) => [...this.pending.values()].filter((job) => job.worker === w).length;
    const heavy = aside || op === "mesh" && payload.feature?.type === "thread" && !payload.feature.params.preview;
    // Paralelo ligado: malha com o motor principal ocupado vai para um extra, e as peças calculam juntas.
    // Uma peça só continua no principal, onde ficam as formas guardadas dela
    if (!heavy && !(op === "mesh" && this.parallelOn() && this.worker && load(this.worker))) return (this.worker ||= this.startWorker());
    const idle = this.helpers.find((w) => !load(w));
    if (idle) return idle;
    if (this.helpers.length < this.helperLimit()) {
      this.helpers.push(this.startWorker());
      return this.helpers.at(-1);
    }
    return this.helpers.reduce((best, w) => (load(w) < load(best) ? w : best));
  },

  compute(op, payload, aside) {
    const worker = this.workerFor(op, payload, aside);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, op, payload, worker, aside });
      this.busy();
      worker.postMessage({ id, op, payload });
    });
  },

  busy() {
    this.root?.querySelector(".m3d-busy")?.classList.toggle("on", this.pending.size > 0);
    if (this.loading) this.endProgress();
  },
});
