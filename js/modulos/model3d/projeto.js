/* Os modelos 3D no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com a Modelagem 3D fechada. */
(() => {
  const keyOf = (base, paperId) => (paperId ? projectKey(base, paperId) : base);

  ProjectContent.register("model3d", {
    keys: ["model3d"],
    reloads: true,

    async collect({ paperId }, payload) {
      try {
        // O modelo em branco criado ao abrir a aba não conta
        const models = (await projectRecords(await DB.getAllModels3d(), m => DB.saveModel3d(m), projectRef(paperId)))
          .filter(m => m.features?.length || m.versions?.length || Object.keys(m.images || {}).length
            || m.folder_id || !/^Modelo( \d+)?$/.test(m.name || "")); // guardado numa pasta ou renomeado também conta
        const folders = readStoredList(keyOf("paperdash-model3d-folders", paperId));
        const images = [];
        for (const image of readStoredList(keyOf("paperdash-model3d-images", paperId))) {
          const asset = DB.available ? await DB.getBoardAsset(image.id) : null;
          if (asset?.data_url) images.push({ ...image, data_url: asset.data_url });
        }
        if (!models.length && !folders.length && !images.length) return null;
        payload.model3d = { models: encodeBackupBinary(models), folders, images };
        return "modelos 3D";
      } catch (err) {
        console.warn("Aviso ao ler os modelos 3D para backup:", err);
        return null;
      }
    },

    // Junta por identificador: o que já existe aqui só é trocado por uma cópia mais nova
    async restore({ model3d: data }, { targetId }) {
      if (!data) return null;
      const current = new Map(((await DB.getAllModels3d()) || []).map(m => [m.model_id, m]));
      let count = 0;
      for (const raw of data.models || []) {
        if (!raw?.model_id || !Array.isArray(raw.features)) continue;
        const old = current.get(raw.model_id);
        if (old && String(old.updated_at || "") >= String(raw.updated_at || "")) continue;
        const model = decodeBackupBinary(raw);
        if (targetId) model.paper_ref = projectRef(targetId);
        await DB.saveModel3d(model);
        count++;
      }
      const mergeList = (base, incoming) => {
        const key = keyOf(base, targetId), list = readStoredList(key), ids = new Set(list.map(i => i.id));
        const added = incoming.filter(i => i?.id && !ids.has(i.id));
        if (added.length) localStorage.setItem(key, JSON.stringify(list.concat(added)));
      };
      mergeList("paperdash-model3d-folders", data.folders || []);
      for (const image of data.images || []) {
        if (!image?.id || !image.data_url || !DB.available) continue;
        if (!(await DB.getBoardAsset(image.id))) {
          await DB.saveBoardAsset({ asset_id: image.id, data_url: image.data_url, mime: "image/png", created_at: new Date().toISOString() });
        }
      }
      mergeList("paperdash-model3d-images", (data.images || []).map(({ data_url, ...meta }) => meta));
      return count ? `${count} modelo(s) 3D restaurado(s)` : null;
    },

    async move({ from, to }) {
      for (const m of (await DB.getAllModels3d()) || []) if (m.paper_ref === from) await DB.saveModel3d({ ...m, paper_ref: to });
    },

    async clear({ ref }) {
      for (const m of (await DB.getAllModels3d()) || []) if (m.paper_ref === ref) await DB.deleteModel3d(m.model_id);
    }
  });
})();
