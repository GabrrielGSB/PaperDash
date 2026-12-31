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

  // Compressão da malha guardada: vértice e aresta viram 16 bits relativos à caixa da peça
  // (erro menor que um centésimo de milímetro numa peça comum), normal vira 8 bits por eixo,
  // triângulo vira diferença em varint. Sem biblioteca: é conta simples e o cache é só um atalho
  const quantize = (values) => {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = hi - lo || 1, out = new Uint16Array(values.length);
    for (let i = 0; i < values.length; i++) out[i] = Math.round((values[i] - lo) / span * 65535);
    return { lo, span, data: out };
  };
  const unquantize = ({ lo, span, data }) => Float32Array.from(data, (v) => lo + v / 65535 * span);
  const pack = (data) => {
    if (!data?.vertices || !data?.triangles) return data;
    const bytes = [];
    let prev = 0;
    for (const t of data.triangles) { let d = (t - prev) * 2 + (t < prev ? 1 : 0); if (t < prev) d = (prev - t) * 2 - 1; prev = t; while (d >= 128) { bytes.push((d % 128) + 128); d = Math.floor(d / 128); } bytes.push(d); }
    return { ...data, packed: 1, vertices: quantize(data.vertices), edges: data.edges ? quantize(data.edges) : data.edges,
      normals: Int8Array.from(data.normals || [], (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127)),
      triangles: Uint8Array.from(bytes) };
  };
  const unpack = (data) => {
    if (!data?.packed) return data;
    const triangles = []; let prev = 0;
    for (let i = 0; i < data.triangles.length;) { let d = 0, shift = 1; while (data.triangles[i] >= 128) { d += (data.triangles[i++] - 128) * shift; shift *= 128; } d += data.triangles[i++] * shift; prev += d % 2 ? -(d + 1) / 2 : d / 2; triangles.push(prev); }
    return { ...data, packed: undefined, vertices: unquantize(data.vertices), edges: data.edges?.data ? unquantize(data.edges) : data.edges,
      normals: Float32Array.from(data.normals, (v) => v / 127), triangles: Uint32Array.from(triangles) };
  };

  window.MeshCache = {
    pack, unpack,
    async key({ feature, meshes, detail }) {
      const files = Object.entries(meshes || {}).map(([id, buffer]) => [id, buffer?.byteLength || 0]);
      return JSON.stringify([await kernelMark(), shapeOf(feature), files, detail || "normal"]);
    },

    async get(key) {
      const store = (await open()).transaction(STORE).objectStore(STORE);
      return new Promise((resolve) => {
        const request = store.get(key);
        request.onsuccess = () => resolve(unpack(request.result?.data));
        request.onerror = () => resolve(undefined);
      });
    },

    // Passando do limite, saem as mais antigas
    async put(key, data) {
      const store = (await open()).transaction(STORE, "readwrite").objectStore(STORE);
      store.put({ name: "Forma calculada", at: Date.now(), data: pack(data) }, key);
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
