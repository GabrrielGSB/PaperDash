// Formas já calculadas, guardadas no navegador: ao recarregar, a peça aparece sem refazer roscas e filetes.
// É só um atalho: apagar este banco não perde nada, o motor calcula de novo.
(() => {
  const DB = "paperdash-m3d-cache", STORE = "meshes", LIMIT = 150;
  let db = null, kernel = null;

  const open = () => (db ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE).createIndex("at", "at");
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); db = null; };
      resolve(request.result);
    };
    request.onerror = () => { db = null; reject(request.error); };
  }));

  // Muda o motor, muda a chave: forma calculada pela versão anterior não é reaproveitada
  const KERNEL = ["kernel-worker", "kernel-profile", "kernel-sweep", "kernel-modify", "kernel-surface", "kernel-scale", "kernel-form", "kernel-mesh", "mesh-core", "mesh-edit", "mesh-recognize", "kernel-standard", "kernel-inspect", "standard-data", "subd", "spline"];
  const kernelMark = () => (kernel ||= Promise.all(KERNEL.map((name) => fetch(`./js/modulos/model3d/motor/${name}.js`).then((r) => { if (!r.ok) throw new Error(`Motor 3D: ${name}.js não encontrado.`); return r.text(); }))).then((texts) => {
    const text = texts.join("");
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
  }).catch((e) => { kernel = null; throw e; }));

  // Só o que muda a forma: nome, cor e, na peça de fora, posição e giro ficam de fora. Corpo oculto num componente conta: ele não é desenhado
  const shapeOf = (f, child) => [f.type, f.params, !!f.mirror, child ? [!!f.hole, f.rotation, f.position, ...(f.visible === false ? ["oculta"] : [])] : 0,
    (f.children || []).map((c) => shapeOf(c, true))];

  window.MeshCache = {
    async key({ feature, meshes, detail }) {
      const files = Object.entries(meshes || {}).map(([id, buffer]) => [id, buffer?.byteLength || 0]);
      return JSON.stringify([await kernelMark(), shapeOf(feature), files, detail || "normal"]);
    },

    async get(key) {
      const store = (await open()).transaction(STORE).objectStore(STORE);
      return new Promise((resolve) => {
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result?.data);
        request.onerror = () => resolve(undefined);
      });
    },

    // Passando do limite, saem as mais antigas
    async put(key, data) {
      const store = (await open()).transaction(STORE, "readwrite").objectStore(STORE);
      store.put({ name: "Forma calculada", at: Date.now(), data }, key);
      store.count().onsuccess = (e) => {
        let extra = e.target.result - LIMIT;
        if (extra <= 0) return;
        store.index("at").openKeyCursor().onsuccess = (c) => {
          const cursor = c.target.result;
          if (!cursor || extra-- <= 0) return;
          store.delete(cursor.primaryKey);
          cursor.continue();
        };
      };
    },
  };
})();
