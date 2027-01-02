// Montagens: um modelo principal (`assembly`) e as subpeças dele (`partOf`), ligados pelo identificador, e não pelo nome ou pela
// pasta. A subpeça entra no principal como componente vinculado (assembly.js), que se atualiza sozinho. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const NOTICE = "paperdash-model3d-assembly-notice";
  // Componentes vinculados, também os que estão dentro de outras peças
  const holders = (list, out = []) => { for (const f of list) { if (f.source) out.push(f); if (f.children) holders(f.children, out); } return out; };

  const hasPiece = (list, id) => list.some((f) => f.id === id || (!!f.children && hasPiece(f.children, id)));

  Object.assign(studio, {
    assemblyNoticeOn() { return localStorage.getItem(NOTICE) !== "off"; },
    toggleAssemblyNotice() {
      const on = !this.assemblyNoticeOn();
      localStorage.setItem(NOTICE, on ? "on" : "off");
      this.root?.querySelector('[data-act="assembly-notice"]')?.setAttribute("aria-checked", String(on));
    },

    assemblies() { return this.models.filter((m) => m.assembly); },
    partsOf(id) { return this.models.filter((m) => m.partOf === id); },
    // O principal de uma subpeça; se ele foi excluído, ela é um modelo comum
    parentOf(model = this.model) { return (model?.partOf && this.models.find((m) => m.model_id === model.partOf && m.assembly)) || null; },
    isModeled(model) { return model.features.some((f) => !this.isFlat(f) && f.visible !== false); },
    // Os componentes do principal que vieram desta subpeça
    usesOf(main, partId) { return holders(main.features).filter((f) => f.source.model === partId); },
    stamps: new WeakMap(), // subpeça → carimbo dela, para os redesenhos
    changedUses(main, stamps = new Map()) {
      const parts = new Set(this.partsOf(main.model_id).map((m) => m.model_id));
      return holders(main.features).filter((f) => parts.has(f.source.model) && this.sourceState(f, main, stamps) === "changed");
    },
    assemblyProgress(main) {
      const parts = this.partsOf(main.model_id);
      return { total: parts.length, modeled: parts.filter((m) => this.isModeled(m)).length, changed: this.changedUses(main, this.stamps).length };
    },

    /* Cria tudo de uma vez a partir do rascunho do gerenciador: { title, folders: [{ id, name, parentId }], files: [{ name, folderId }] }.
       Nas pastas e arquivos do rascunho, `null` é a pasta da própria montagem. Devolve o id do modelo principal */
    createAssembly({ title, folders = [], files = [] }) {
      const name = String(title || "").trim();
      if (!name) return null;
      const manager = window.Model3DFiles, root = { id: this.uid("p"), name, parentId: null };
      const ids = new Map(folders.map((f) => [f.id, this.uid("p")])), folderOf = (id) => ids.get(id) || root.id;
      manager.folders.push(root, ...folders.map((f) => ({ id: ids.get(f.id), name: f.name, parentId: folderOf(f.parentId) })));
      manager.saveFolders();
      const add = (model, folderId) => { model.folder_id = folderId; this.models.push(model); this.persist(model); return model; };
      const main = add(Object.assign(this.newModel(name), { assembly: { created_at: new Date().toISOString() } }), root.id);
      for (const file of files) add(Object.assign(this.newModel(String(file.name || "").trim() || "Subpeça"), { partOf: main.model_id }), folderOf(file.folderId));
      return main.model_id;
    },

    // Nova subpeça numa montagem que já existe
    createPart(mainId, folderId, wanted) {
      const main = this.models.find((m) => m.model_id === mainId && m.assembly);
      if (!main) return null;
      const model = Object.assign(this.newModel(this.freeName(wanted || "Subpeça")), { partOf: mainId, folder_id: folderId || main.folder_id || null });
      this.models.push(model);
      this.persist(model);
      return model.model_id;
    },

    // Liga um modelo que já existia. "other": ele é de outra montagem; "no": não pode ser subpeça
    addExistingPart(partId, mainId, folderId) {
      const part = this.models.find((m) => m.model_id === partId), main = this.models.find((m) => m.model_id === mainId && m.assembly);
      if (!part || !main || part === main || part.assembly) return "no";
      if (this.parentOf(part) && part.partOf !== mainId) return "other";
      part.partOf = mainId;
      delete part.detachedFrom;
      part.folder_id = folderId || main.folder_id || null;
      this.persist(part);
      return "ok";
    },

    // Tira a subpeça da montagem. As cópias ficam no principal, sem vínculo; `erase` apaga também o arquivo
    detachPart(partId, erase) {
      const part = this.models.find((m) => m.model_id === partId), main = part && this.parentOf(part);
      if (!main) return false;
      // O desligar entra no histórico do principal aberto: o Desfazer precisa saber de onde ela saiu
      if (main === this.model && this.usesOf(main, partId).length) part.detachedFrom = main.model_id;
      this.unlinkUses(main, partId);
      delete part.partOf;
      if (erase) this.deleteModel(partId);
      else this.persist(part);
      return true;
    },

    // As cópias ficam no principal, sem vínculo
    unlinkUses(main, partId) {
      if (!this.usesOf(main, partId).length) return;
      const unlink = (list) => holders(list).forEach((f) => { if (f.source.model === partId) delete f.source; });
      if (main === this.model) this.noted("Desligar subpeça", "component", unlink);
      else { unlink(main.features); this.persist(main); }
    },

    // Depois de Desfazer ou Refazer: a subpeça volta (ou sai de novo) junto com o vínculo das cópias. `before`: as peças de antes
    syncParts(before) {
      const main = this.model;
      if (!main.assembly) return;
      for (const part of this.models.filter((m) => m.detachedFrom === main.model_id)) {
        const used = holders(before).filter((f) => f.source.model === part.model_id), has = this.usesOf(main, part.model_id).length > 0;
        if (has === used.length > 0) continue;
        // Sai de novo só quando a cópia continua lá, agora sem vínculo (o Refazer do tirar). Cópia que sumiu é o Desfazer do Trazer
        if (has) part.partOf = main.model_id;
        else if (part.partOf === main.model_id && used.some((f) => hasPiece(main.features, f.id))) delete part.partOf;
        else continue;
        this.persist(part);
      }
    },

    // Principal aberto: traz as subpeças que mudaram, sem tirar do lugar. Chamado por checkLinked
    updateParts() {
      const main = this.model;
      this.partsPending = false;
      if (!this.changedUses(main).length) return;
      setTimeout(() => {
        if (this.model !== main) return;
        // No meio de outra coisa: tenta de novo no próximo redesenho
        if (this.sketch || this.tool || this.operating || this.editingStep || this.anim) { this.partsPending = true; return; }
        const changed = this.changedUses(main);
        if (!changed.length) return;
        const names = [...new Set(changed.map((f) => this.models.find((m) => m.model_id === f.source.model).name))];
        const done = this.updateLinked(changed.map((f) => f.id), true);
        const undo = window.matchMedia?.("(pointer: coarse)").matches ? "" : " Ctrl+Z desfaz.";
        if (done && this.assemblyNoticeOn()) showToast(`${names.length === 1 ? `1 subpeça atualizada: ${names[0]}` : `${names.length} subpeças atualizadas`}.${undo}`, "info");
      });
    },

    /* Importação: os modelos ganham identificadores novos, e as ligações entre os que vieram juntos passam a apontar para eles.
       Subpeça que veio sem o principal entra como modelo comum */
    relinkImported(models, ids) {
      const walk = (node) => {
        if (!node || typeof node !== "object" || ArrayBuffer.isView(node) || node instanceof ArrayBuffer) return;
        const source = node.source;
        if (source && ids.has(source.model)) source.model = ids.get(source.model);
        for (const value of Object.values(node)) walk(value);
      };
      for (const model of models) {
        if (model.partOf) { if (ids.has(model.partOf)) model.partOf = ids.get(model.partOf); else delete model.partOf; }
        walk(model);
      }
      // Principal que veio sem nenhuma subpeça é um modelo comum: assim as peças dele continuam avisando quando o original muda
      for (const model of models) if (model.assembly && !models.some((m) => m.partOf === model.model_id)) delete model.assembly;
    },
  });
})();
