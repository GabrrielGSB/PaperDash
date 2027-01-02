// Os modelos do projeto: abrir, criar, renomear, mover, duplicar, excluir e trocar de projeto.
// Completa o window.Model3DStudio.
Object.assign(window.Model3DStudio, {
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
    delete copy.detachedFrom;
    delete copy.assembly; // a cópia de uma montagem não leva as subpeças; a de uma subpeça é mais uma da mesma montagem
    copy.name = this.freeName(`${src.name} (cópia)`);
    this.models.push(copy);
    this.persist(copy);
    return copy.model_id;
  },

  deleteModel(id) {
    // Subpeça excluída: as cópias dela na montagem ficam, sem vínculo
    const gone = this.models.find((m) => m.model_id === id), main = gone && this.parentOf?.(gone);
    if (main) this.unlinkUses(main, id);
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
});
