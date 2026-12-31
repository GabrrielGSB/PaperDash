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

  // Draco (Google): comprime a malha de verdade, 5 a 10 vezes. Carrega sob demanda, da pasta vendor;
  // se falhar, vale a compressão simples acima. Arestas ficam na quantização: são linhas, não malha
  // AVISO: o WASM do Draco está embutido em base64 no fim de vendor/draco/draco_encoder.js e
  // draco_decoder.js porque o envio ao GitHub usado na época não aceitava arquivo binário.
  // Isso custa 33% a mais de espaço (633 KB viram 844 KB). Troca pendente: subir os dois
  // arquivos .wasm de verdade para vendor/draco/, apagar o base64 dos JS e carregar o WASM
  // por fetch em loadDraco(), abaixo.
  let draco = null;
  const loadDraco = () => (draco ||= (async () => {
    const load = (name) => new Promise((resolve, reject) => { const el = document.createElement("script"); el.src = `./vendor/draco/${name}.js`; el.onload = resolve; el.onerror = reject; document.head.appendChild(el); });
    await Promise.all([load("draco_encoder"), load("draco_decoder")]);
    const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const encWasm = decode(window.__dracoEncoderWasm), decWasm = decode(window.__dracoDecoderWasm);
    const [encoder, decoder] = await Promise.all([
      window.DracoEncoderModule({ wasmBinary: encWasm }),
      window.DracoDecoderModule({ wasmBinary: decWasm }),
    ]);
    return { encoder, decoder };
  })().catch((e) => { draco = null; throw e; }));

  // Malha inteira num bloco Draco só. O grupo de cada face viaja no atributo de cor
  // (dois canais de 8 bits), porque o Draco reordena triângulos e a seleção de face
  // precisa continuar certa depois de restaurar do cache
  const dracoPack = async (data) => {
    const { encoder: E } = await loadDraco();
    const builder = new E.MeshBuilder(), mesh = new E.Mesh();
    const corners = data.triangles.length;
    const pos = new Float32Array(corners * 3), nor = new Float32Array(corners * 3), col = new Float32Array(corners * 3);
    for (let i = 0; i < corners; i++) for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = data.vertices[data.triangles[i] * 3 + k];
      if (data.normals?.length) nor[i * 3 + k] = data.normals[data.triangles[i] * 3 + k];
    }
    (data.faceGroups || []).forEach((g, gi) => {
      for (let t = g.start / 3; t < (g.start + g.count) / 3; t++) for (let k = 0; k < 3; k++) {
        col[(t * 3 + k) * 3] = (gi % 256) / 255;
        col[(t * 3 + k) * 3 + 1] = Math.floor(gi / 256) / 255;
      }
    });
    builder.AddFacesToMesh(mesh, corners / 3, Uint32Array.from({ length: corners }, (_, i) => i));
    builder.AddFloatAttributeToMesh(mesh, E.POSITION, corners, 3, pos);
    if (data.normals?.length) builder.AddFloatAttributeToMesh(mesh, E.NORMAL, corners, 3, nor);
    if (data.faceGroups?.length) builder.AddFloatAttributeToMesh(mesh, E.COLOR, corners, 3, col);
    const enc = new E.Encoder();
    enc.SetSpeedOptions(5, 5);
    enc.SetAttributeQuantization(E.POSITION, 14);
    enc.SetAttributeQuantization(E.NORMAL, 10);
    enc.SetAttributeQuantization(E.COLOR, 8);
    enc.SetEncodingMethod(E.MESH_EDGEBREAKER_ENCODING);
    const out = new E.DracoInt8Array();
    const size = enc.EncodeMeshToDracoBuffer(mesh, out);
    if (!size) throw new Error("draco");
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) bytes[i] = out.GetValue(i);
    E.destroy(mesh); E.destroy(builder); E.destroy(enc); E.destroy(out);
    return { ...data, packed: 2, draco: bytes, vertices: undefined, normals: undefined, triangles: undefined,
      edges: data.edges ? quantize(data.edges) : data.edges };
  };
  const dracoUnpack = async (data) => {
    const { decoder: D } = await loadDraco();
    const buffer = new D.DecoderBuffer();
    buffer.Init(data.draco, data.draco.length);
    const dec = new D.Decoder(), mesh = new D.Mesh();
    if (!dec.DecodeBufferToMesh(buffer, mesh).ok()) throw new Error("draco");
    const read = (type) => {
      const attr = dec.GetAttribute(mesh, dec.GetAttributeId(mesh, type));
      const arr = new D.DracoFloat32Array();
      dec.GetAttributeFloatForAllPoints(mesh, attr, arr);
      const out = new Float32Array(arr.size());
      for (let i = 0; i < out.length; i++) out[i] = arr.GetValue(i);
      D.destroy(arr);
      return out;
    };
    const vertices = read(D.POSITION);
    const normals = dec.GetAttributeId(mesh, D.NORMAL) >= 0 ? read(D.NORMAL) : new Float32Array(vertices.length);
    const triangles = new Uint32Array(mesh.num_faces() * 3);
    const face = new D.DracoInt32Array();
    for (let i = 0; i < mesh.num_faces(); i++) { dec.GetFaceFromMesh(mesh, i, face); for (let k = 0; k < 3; k++) triangles[i * 3 + k] = face.GetValue(k); }
    let faceGroups = data.faceGroups;
    if (faceGroups?.length && dec.GetAttributeId(mesh, D.COLOR) >= 0) {
      const col = read(D.COLOR);
      const groupOf = (t) => Math.round(col[triangles[t * 3] * 3] * 255) + Math.round(col[triangles[t * 3] * 3 + 1] * 255) * 256;
      const order = Array.from({ length: triangles.length / 3 }, (_, i) => i).sort((a, b) => groupOf(a) - groupOf(b));
      const sorted = new Uint32Array(triangles.length);
      order.forEach((src, dst) => { for (let k = 0; k < 3; k++) sorted[dst * 3 + k] = triangles[src * 3 + k]; });
      triangles.set(sorted);
      const counts = new Array(faceGroups.length).fill(0);
      for (let i = 0; i < triangles.length / 3; i++) counts[groupOf(i)]++;
      let start = 0;
      faceGroups = data.faceGroups.map((g, gi) => { const out = { ...g, start: start * 3, count: counts[gi] * 3 }; start += counts[gi]; return out; });
    }
    D.destroy(buffer); D.destroy(dec); D.destroy(mesh); D.destroy(face);
    return { ...data, packed: undefined, draco: undefined, vertices, normals, triangles,
      ...(data.faceGroups?.length && { faceGroups }),
      edges: data.edges?.data ? unquantize(data.edges) : data.edges };
  };

  window.MeshCache = {
    pack, unpack, dracoPack, dracoUnpack,
    async key({ feature, meshes, detail }) {
      const files = Object.entries(meshes || {}).map(([id, buffer]) => [id, buffer?.byteLength || 0]);
      return JSON.stringify([await kernelMark(), shapeOf(feature), files, detail || "normal"]);
    },

    async get(key) {
      const store = (await open()).transaction(STORE).objectStore(STORE);
      return new Promise((resolve) => {
        const request = store.get(key);
        request.onsuccess = async () => { const data = request.result?.data; resolve(data?.packed === 2 ? await dracoUnpack(data).catch(() => undefined) : unpack(data)); };
        request.onerror = () => resolve(undefined);
      });
    },

    // Passando do limite, saem as mais antigas
    async put(key, data) {
      const store = (await open()).transaction(STORE, "readwrite").objectStore(STORE);
      dracoPack(data).catch(() => pack(data)).then((packed) => store.put({ name: "Forma calculada", at: Date.now(), data: packed }, key));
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
