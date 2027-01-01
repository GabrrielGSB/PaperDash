/* Os projetos do LaTeX no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o LaTeX fechado. */
(() => {
  // O LaTeX tem um banco próprio (StorageManager, em documento/latex-storage.js). Sem pedir uma versão, vale a que já existe
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("PaperDashLatexDB");
      request.onupgradeneeded = () => {
        for (const store of ["projects", "snapshots"]) request.result.createObjectStore(store, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // Abre e fecha a cada uso: uma conexão parada impediria apagar o banco em Armazenamento
  async function run(mode, action) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("projects", mode), request = action(tx.objectStore("projects"));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  const all = () => run("readonly", store => store.getAll());
  const save = (project) => run("readwrite", store => store.put(project));

  // O artigo de exemplo com que todo projeto nasce, se ninguém mexeu nele
  const untouched = (project) => project.name === "Artigo_SBC_2026" && project.createdAt === project.updatedAt;

  ProjectContent.register("latex", {
    keys: ["latex"],
    reloads: true,

    async collect({ paperId }, payload) {
      try {
        await window.LatexStudio?.saveNow(); // o que falta gravar
        const projects = (await projectRecords(await all(), save, projectRef(paperId))).filter(project => !untouched(project));
        if (!projects.length) return null;
        payload.latex = { projects };
        return "projetos LaTeX";
      } catch (err) {
        console.warn("Aviso ao ler os projetos LaTeX para backup:", err);
        if (typeof showToast === "function") showToast("Este backup saiu sem os projetos LaTeX: não foi possível lê-los.", "error");
        return null;
      }
    },

    // Junta por identificador: o que já existe aqui só é trocado por uma cópia mais nova
    async restore({ latex: data }, { targetId }) {
      if (!Array.isArray(data?.projects)) return null;
      const current = new Map((await all()).map(project => [project.id, project]));
      let count = 0;
      for (const project of data.projects) {
        if (!project?.id || !Array.isArray(project.files)) continue;
        const old = current.get(project.id);
        if (old && (old.updatedAt || 0) >= (project.updatedAt || 0)) continue;
        await save(targetId ? { ...project, paper_ref: projectRef(targetId) } : project);
        count++;
      }
      return count ? `${count} projeto(s) LaTeX restaurado(s)` : null;
    },

    async move({ from, to }) {
      for (const project of await all()) if (project.paper_ref === from) await save({ ...project, paper_ref: to });
    },

    async clear({ ref }) {
      for (const project of await all()) if (project.paper_ref === ref) await run("readwrite", store => store.delete(project.id));
    },

    async warning(paperId) {
      const count = (await all()).filter(project => project.paper_ref === projectRef(paperId) && !untouched(project)).length;
      return count ? `${count} ${count === 1 ? "projeto" : "projetos"} LaTeX` : null;
    }
  });
})();
