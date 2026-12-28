/* Modelo animado em .glb (glTF 2.0): peças, materiais e todas as animações, com as juntas já calculadas em cada quadro.
   O estúdio usa milímetros e Z para cima; o glTF, metros e Y para cima. A troca é feita ponto a ponto, sem um nó girado por fora.
   A primeira metade não usa a tela; a segunda completa o window.Model3DStudio. */
import * as THREE from "../../../../vendor/three/three.module.js";

const MM = 0.001, IDENTITY = [0, 0, 0, 1];
export const toMeters = ([x, y, z]) => [x * MM, z * MM, -y * MM || 0];
const turned = (rotation) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(THREE.MathUtils.degToRad))); return [q.x, q.z, -q.y || 0, q.w]; };
const same = (a, b, e = 1e-6) => a.every((v, k) => Math.abs(v - b[k]) <= e);
// A câmera do glTF olha para -Z, com Y para cima
const aim = ({ position, target }) => { const eye = new THREE.Vector3(...toMeters(position)), m = new THREE.Matrix4().lookAt(eye, new THREE.Vector3(...toMeters(target)), new THREE.Vector3(0, 1, 0)); return { translation: eye.toArray(), rotation: new THREE.Quaternion().setFromRotationMatrix(m).toArray() }; };

/* ---------------- arquivo ---------------- */
/* parts: [{ id, name, position, rotation (graus), pieces: [{ position, normal, uv?, tangent?, index, material }] }], em milímetros
   material: { key, color: [r, g, b] linear, alpha, metal, rough, double, blend, clearcoat, clearcoatRough, glass, ior, emissive, map, normalMap }
   map e normalMap: { key, bytes, mime }
   clips: [{ name, times: [s], poses: [Map(peça → { position, rotation, hidden })], cameras?: [{ position, target }] }]
   camera: { position, target, fov } */
export function buildGLB({ name, parts, clips = [], camera }) {
  const chunks = [], json = { asset: { version: "2.0", generator: "PaperDash" }, scene: 0, scenes: [{ name, nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const used = new Set(), materials = new Map(), images = new Map(), nodeOf = new Map();
  let size = 0;
  const view = (bytes, target) => {
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.byteLength, ...(target && { target }) });
    chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), new Uint8Array(pad));
    size += bytes.byteLength + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (array, type, { target, limits } = {}) => {
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type], out = { bufferView: view(array, target), componentType: array instanceof Uint32Array ? 5125 : 5126, count: array.length / width, type };
    if (limits) {
      out.min = new Array(width).fill(Infinity); out.max = new Array(width).fill(-Infinity);
      array.forEach((v, i) => { const k = i % width; if (v < out.min[k]) out.min[k] = v; if (v > out.max[k]) out.max[k] = v; });
    }
    json.accessors.push(out);
    return json.accessors.length - 1;
  };
  const texture = ({ key, bytes, mime }) => {
    if (!images.has(key)) {
      json.samplers ||= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
      (json.images ||= []).push({ bufferView: view(bytes), mimeType: mime });
      (json.textures ||= []).push({ sampler: 0, source: json.images.length - 1 });
      images.set(key, json.textures.length - 1);
    }
    return { index: images.get(key) };
  };
  const material = (m) => {
    if (materials.has(m.key)) return materials.get(m.key);
    const extensions = {}, use = (ext, value) => { used.add(ext); extensions[ext] = value; };
    if (m.clearcoat) use("KHR_materials_clearcoat", { clearcoatFactor: m.clearcoat, clearcoatRoughnessFactor: m.clearcoatRough ?? 0.1 });
    if (m.glass) {
      use("KHR_materials_transmission", { transmissionFactor: m.glass });
      use("KHR_materials_volume", { thicknessFactor: 4 * MM, attenuationDistance: 25 * MM, attenuationColor: m.color });
      use("KHR_materials_ior", { ior: m.ior || 1.5 });
    }
    json.materials.push({
      ...(m.name && { name: m.name }),
      pbrMetallicRoughness: { baseColorFactor: [...m.color, m.alpha ?? 1], metallicFactor: m.metal ?? 0, roughnessFactor: m.rough ?? 0.5, ...(m.map && { baseColorTexture: texture(m.map) }) },
      ...(m.normalMap && { normalTexture: texture(m.normalMap) }), ...(m.emissive?.some(Boolean) && { emissiveFactor: m.emissive }),
      ...(m.blend && { alphaMode: "BLEND" }), ...(m.double && { doubleSided: true }), ...(Object.keys(extensions).length && { extensions }),
    });
    materials.set(m.key, json.materials.length - 1);
    return json.materials.length - 1;
  };
  const swap = (list, scale) => { const out = new Float32Array(list.length); for (let i = 0; i < list.length; i += 3) { out[i] = list[i] * scale; out[i + 1] = list[i + 2] * scale; out[i + 2] = -list[i + 1] * scale || 0; } return out; };
  // Normais com comprimento 1, como o formato exige
  const unit = (list) => { for (let i = 0; i < list.length; i += 3) { const l = Math.hypot(list[i], list[i + 1], list[i + 2]); if (l > 1e-9) for (let k = 0; k < 3; k++) list[i + k] /= l; else { list[i] = list[i + 2] = 0; list[i + 1] = 1; } } return list; };
  const node = (n) => { json.nodes.push(n); json.scenes[0].nodes.push(json.nodes.length - 1); return json.nodes.length - 1; };

  for (const part of parts) {
    const primitives = part.pieces.filter((p) => p.index.length).map((p) => ({
      attributes: { POSITION: accessor(swap(p.position, MM), "VEC3", { target: 34962, limits: true }), NORMAL: accessor(unit(swap(p.normal, 1)), "VEC3", { target: 34962 }), ...(p.uv && { TEXCOORD_0: accessor(p.uv, "VEC2", { target: 34962 }) }), ...(p.tangent && p.material.normalMap && { TANGENT: accessor(p.tangent, "VEC4", { target: 34962 }) }) },
      indices: accessor(p.index instanceof Uint32Array ? p.index : new Uint32Array(p.index), "SCALAR", { target: 34963 }), material: material(p.material),
    }));
    if (!primitives.length) continue;
    json.meshes.push({ name: part.name, primitives });
    nodeOf.set(part.id, node({ name: part.name, mesh: json.meshes.length - 1, translation: toMeters(part.position), rotation: turned(part.rotation) }));
  }
  let eye;
  if (camera) {
    json.cameras = [{ type: "perspective", perspective: { yfov: THREE.MathUtils.degToRad(camera.fov || 45), znear: MM } }];
    eye = node({ name: "Câmera", camera: 0, ...aim(camera) });
  }

  for (const clip of clips) {
    const samplers = [], channels = [], clocks = new Map();
    // Só os quadros que fazem falta: no meio de um trecho parado, nenhum
    const track = (target, path, list, rest, step) => {
      if (list.every((v) => same(v, rest))) return;
      const keep = list.map((_, i) => i).filter((i) => !i || i === list.length - 1 || !same(list[i], list[i - 1], 1e-7) || (!step && !same(list[i], list[i + 1], 1e-7))), mark = keep.join();
      if (!clocks.has(mark)) clocks.set(mark, accessor(Float32Array.from(keep, (i) => clip.times[i]), "SCALAR", { limits: true }));
      samplers.push({ input: clocks.get(mark), output: accessor(Float32Array.from(keep.flatMap((i) => list[i])), path === "rotation" ? "VEC4" : "VEC3"), interpolation: step ? "STEP" : "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: target, path } });
    };
    // q e -q são o mesmo giro; trocar de um para o outro no caminho faria a peça dar a volta
    const steady = (list) => { for (let i = 1; i < list.length; i++) if (list[i].reduce((s, v, k) => s + v * list[i - 1][k], 0) < 0) list[i] = list[i].map((v) => -v); return list; };
    for (const part of parts) {
      const target = nodeOf.get(part.id);
      if (target === undefined) continue;
      const poses = clip.poses.map((p) => p.get(part.id) || part), first = turned(part.rotation), turns = poses.map((p) => turned(p.rotation));
      if (turns[0].reduce((s, v, k) => s + v * first[k], 0) < 0) turns[0] = turns[0].map((v) => -v);
      track(target, "translation", poses.map((p) => toMeters(p.position)), toMeters(part.position));
      track(target, "rotation", steady(turns), first);
      // O formato não tem "escondida": a peça some com tamanho zero
      track(target, "scale", poses.map((p) => (p.hidden ? [0, 0, 0] : [1, 1, 1])), [1, 1, 1], true);
    }
    if (eye !== undefined && clip.cameras) {
      const spots = clip.cameras.map(aim), rest = json.nodes[eye];
      if (spots[0].rotation.reduce((s, v, k) => s + v * rest.rotation[k], 0) < 0) spots[0].rotation = spots[0].rotation.map((v) => -v);
      track(eye, "translation", spots.map((s) => s.translation), rest.translation);
      track(eye, "rotation", steady(spots.map((s) => s.rotation)), rest.rotation);
    }
    if (channels.length) (json.animations ||= []).push({ name: clip.name, samplers, channels });
  }

  if (used.size) json.extensionsUsed = [...used];
  json.buffers.push({ byteLength: size });
  for (const k of ["meshes", "materials", "accessors", "bufferViews"]) if (!json[k].length) delete json[k];
  const text = new TextEncoder().encode(JSON.stringify(json)), gap = (4 - (text.length % 4)) % 4, out = new Uint8Array(28 + text.length + gap + size), data = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length + gap, 0x4e4f534a].forEach((v, i) => data.setUint32(i * 4, v, true));
  out.set(text, 20);
  out.fill(32, 20 + text.length, 20 + text.length + gap);
  let at = 20 + text.length + gap;
  data.setUint32(at, size, true);
  data.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/* ---------------- texturas ---------------- */
// No estúdio a textura é projetada pelos três eixos da peça. Aqui cada triângulo fica com o eixo que ele mais encara, e os
// vértices entre dois eixos são repetidos. A tangente diz para onde a textura corre: sem ela, cada programa orienta o relevo do
// seu jeito. `up`: imagens começam em cima, os desenhos do estúdio embaixo
export function boxUV({ position, normal, index }, { size = 20, turn = 0, up }) {
  const c = Math.cos(THREE.MathUtils.degToRad(turn)), s = Math.sin(THREE.MathUtils.degToRad(turn)), k = 1 / Math.max(0.05, size), made = new Map(), out = { position: [], normal: [], uv: [], index: new Uint32Array(index.length) };
  for (let i = 0; i < index.length; i += 3) {
    const n = [0, 1, 2].map((a) => Math.abs(normal[index[i] * 3 + a] + normal[index[i + 1] * 3 + a] + normal[index[i + 2] * 3 + a])), axis = n.indexOf(Math.max(...n));
    for (let j = i; j < i + 3; j++) {
      const v = index[j], key = v * 3 + axis;
      if (!made.has(key)) {
        made.set(key, out.uv.length / 2);
        const p = [0, 1, 2].map((a) => position[v * 3 + a]), a = p[axis ? 0 : 1] * k, b = p[axis === 2 ? 1 : 2] * k, w = s * a + c * b;
        out.position.push(...p);
        out.normal.push(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]);
        out.uv.push(c * a - s * b, up ? 1 - w : w);
      }
      out.index[j] = made.get(key);
    }
  }
  const tangent = new Float32Array(out.uv.length * 2), N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3();
  for (const [key, at] of made) {
    const axis = key % 3, e1 = axis ? 0 : 1, e2 = axis === 2 ? 1 : 2;
    N.fromArray(out.normal, at * 3).normalize();
    T.set(0, 0, 0).setComponent(e1, c).setComponent(e2, -s);
    B.set(0, 0, 0).setComponent(e1, -s).setComponent(e2, -c); // para cima na imagem: contra o V
    const side = N.dot(new THREE.Vector3().crossVectors(T, B)) < 0 ? -1 : 1;
    T.addScaledVector(N, -N.dot(T));
    if (T.length() < 0.05) T.crossVectors(B, N).multiplyScalar(side); // a normal corre quase ao longo da textura
    T.normalize();
    tangent.set([T.x, T.z, -T.y || 0, side], at * 4);
  }
  return { ...out, uv: new Float32Array(out.uv), tangent };
}
// Desenho do estúdio (RGB: cor, A: altura) em duas imagens. steep: relevo em mm, por mm de uma repetição
export function splitTexture(data, n, steep) {
  const color = new Uint8ClampedArray(data), normal = new Uint8ClampedArray(data.length), h = (i, j) => data[(((j + n) % n) * n + ((i + n) % n)) * 4 + 3] / 255;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = (j * n + i) * 4, x = -((h(i + 1, j) - h(i - 1, j)) / 2) * n * steep, y = ((h(i, j + 1) - h(i, j - 1)) / 2) * n * steep, l = Math.hypot(x, y, 1);
    color[at + 3] = 255;
    normal.set([(x / l + 1) * 127.5, (y / l + 1) * 127.5, (1 / l + 1) * 127.5, 255], at);
  }
  return { color, normal };
}

/* ---------------- estúdio ---------------- */
const LARGEST = 2048;
const encode = (canvas, mime) => new Promise((done, fail) => canvas.toBlob(async (b) => (b ? done(new Uint8Array(await b.arrayBuffer())) : fail(new Error("uma textura não pôde ser gravada"))), mime, 0.92));
const drawn = async (pixels, n) => { const c = Object.assign(document.createElement("canvas"), { width: n, height: n }), g = c.getContext("2d"), image = g.createImageData(n, n); image.data.set(pixels); g.putImageData(image, 0, 0); return encode(c, "image/png"); };
// Uma textura do three.js; null se a imagem não chegou a carregar
async function picture(texture, opaque) {
  let { image } = texture;
  for (let i = 0; i < 50 && !(image?.width || image?.naturalWidth); i++) { await new Promise((r) => setTimeout(r, 100)); image = texture.image; }
  const w = image?.naturalWidth || image?.width, h = image?.naturalHeight || image?.height;
  if (!w || !h) return null;
  const k = Math.min(1, LARGEST / Math.max(w, h)), c = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), g = c.getContext("2d");
  if (image.data) { const i = new ImageData(new Uint8ClampedArray(image.data), w, h), own = Object.assign(document.createElement("canvas"), { width: w, height: h }); own.getContext("2d").putImageData(i, 0, 0); g.drawImage(own, 0, 0, c.width, c.height); } else g.drawImage(image, 0, 0, c.width, c.height);
  const mime = opaque ? "image/jpeg" : "image/png";
  return { key: `${texture.uuid}|${mime}`, mime, bytes: await encode(c, mime) };
}
// Cada textura é gravada uma vez só: `made` guarda as já pedidas
const once = (made, key, work) => { if (!made.has(key)) made.set(key, work()); return made.get(key); };
const linear = (color) => { const c = new THREE.Color(color); return [c.r, c.g, c.b]; };
const arraysOf = (geometry) => {
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const count = geometry.attributes.position.count, read = (a, n) => { const out = new Float32Array(count * n); for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k); return out; }, { position, normal, uv } = geometry.attributes;
  return { position: read(position, 3), normal: read(normal, 3), uv: uv && read(uv, 2), index: geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: count }, (_, i) => i) };
};

Object.assign(window.Model3DStudio, {
  // Uma peça comum com a aparência dela
  async lookPiece(geometry, look, double, made = new Map()) {
    const { drawnTexture } = await import("../cena/textures.js"), base = arraysOf(geometry), m = { key: JSON.stringify([look, double]), name: look.key, color: linear(look.color), metal: look.metal, rough: look.rough, clearcoat: look.clearcoat, clearcoatRough: look.clearcoatRoughness, glass: look.glass, ior: look.ior, double };
    delete base.uv;
    let up = false;
    if (look.image) {
      const { imageTexture } = await import("../cena/textures.js");
      m.map = await once(made, look.image, () => picture(imageTexture(look.image), true));
      up = true;
    } else if (look.texture) {
      const t = drawnTexture(look.texture, look.base || look.color, look.dark), n = t.image.width, size = look.size || 20, steep = ((look.bump || 0) * Math.min(1.5, size / 14)) / size, key = `${t.uuid}|${steep}`;
      m.map = await once(made, t.uuid, async () => ({ key: t.uuid, mime: "image/png", bytes: await drawn(splitTexture(t.image.data, n, 0).color, n) }));
      if (steep) m.normalMap = await once(made, key, async () => ({ key, mime: "image/png", bytes: await drawn(splitTexture(t.image.data, n, steep).normal, n) }));
    }
    return { ...(m.map ? boxUV(base, { ...look, size: look.size || 20, up }) : base), material: m };
  },
  // Adesivos e textos, um fio acima da face
  async decalPiece({ geometry, map, opacity }, made = new Map()) {
    const base = arraysOf(geometry), image = await once(made, map, () => picture(map));
    if (!image || !base.uv) return null;
    for (let i = 0; i < base.position.length; i++) base.position[i] += base.normal[i] * 0.03;
    for (let i = 1; i < base.uv.length; i += 2) if (map.flipY) base.uv[i] = 1 - base.uv[i];
    return { ...base, material: { key: `${image.key}|${opacity}`, name: "decalque", color: [1, 1, 1], alpha: opacity, rough: 0.45, blend: true, map: image } };
  },
  // Um componente eletrônico é feito de várias malhas. As de mesmo material saem juntas, e as repetidas (os furos de uma
  // protoboard), uma a uma. `f` dá o lugar da peça, que sai da conta
  async visualPieces(visual, f, pictures = new Map()) {
    const place = new THREE.Matrix4().compose(new THREE.Vector3(...f.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(THREE.MathUtils.degToRad))), new THREE.Vector3(1, 1, 1)).invert(), found = [], buckets = new Map();
    visual.updateWorldMatrix(true, true);
    const walk = (o) => { if (!o.visible) return; if (o.isMesh && o.geometry?.attributes?.position) found.push(o); o.children.forEach(walk); };
    walk(visual);
    for (const mesh of found) {
      const many = Array.isArray(mesh.material), groups = many ? mesh.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }], base = arraysOf(mesh.geometry), matrices = [];
      if (mesh.isInstancedMesh) for (let i = 0; i < mesh.count; i++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); matrices.push(m.premultiply(mesh.matrixWorld).premultiply(place)); } else matrices.push(place.clone().multiply(mesh.matrixWorld));
      for (const { start, count, materialIndex } of groups) {
        const m = many ? mesh.material[materialIndex] : mesh.material;
        if (!m || m.visible === false || m.opacity < 0.004) continue;
        const index = base.index.slice(start, Math.min(base.index.length, start + count));
        const map = m.map && base.uv ? await once(pictures, m.map, () => picture(m.map)) : null, glow = m.emissive ? linear(m.emissive).map((v) => Math.min(1, v * (m.emissiveIntensity ?? 1))) : null;
        const material = { name: m.name, color: linear(m.color || "#ffffff"), alpha: m.transparent ? m.opacity : 1, blend: m.transparent, metal: m.metalness ?? 0, rough: m.roughness ?? 0.6, clearcoat: m.clearcoat || 0, clearcoatRough: m.clearcoatRoughness, emissive: glow, double: m.side !== THREE.FrontSide };
        material.key = JSON.stringify([material, map?.key]);
        material.map = map;
        let uv = null;
        if (map) { m.map.updateMatrix(); uv = base.uv.slice(); const p = new THREE.Vector2(); for (let i = 0; i < uv.length; i += 2) { p.set(uv[i], uv[i + 1]).applyMatrix3(m.map.matrix); uv[i] = p.x; uv[i + 1] = m.map.flipY ? 1 - p.y : p.y; } }
        if (!buckets.has(material.key)) buckets.set(material.key, { material, list: [] });
        for (const matrix of matrices) buckets.get(material.key).list.push({ base, uv, index, matrix });
      }
    }
    return [...buckets.values()].map(({ material, list }) => {
      const points = list.reduce((n, x) => n + x.base.position.length, 0), position = new Float32Array(points), normal = new Float32Array(points), uv = material.map && new Float32Array((points / 3) * 2), index = new Uint32Array(list.reduce((n, x) => n + x.index.length, 0)), v = new THREE.Vector3(), turn = new THREE.Matrix3();
      let at = 0, to = 0;
      for (const x of list) {
        turn.getNormalMatrix(x.matrix);
        for (let i = 0; i < x.base.position.length; i += 3) { v.fromArray(x.base.position, i).applyMatrix4(x.matrix).toArray(position, at + i); v.fromArray(x.base.normal, i).applyMatrix3(turn).normalize().toArray(normal, at + i); }
        if (uv) uv.set(x.uv, (at / 3) * 2);
        const flip = x.matrix.determinant() < 0;
        for (let i = 0; i + 2 < x.index.length; i += 3) { index[to++] = at / 3 + x.index[i]; index[to++] = at / 3 + x.index[i + (flip ? 2 : 1)]; index[to++] = at / 3 + x.index[i + (flip ? 1 : 2)]; }
        at += x.base.position.length;
      }
      return { position, normal, index, material, ...(uv && { uv }) };
    });
  },
  // Lugar das peças em cada quadro. Os parâmetros valem nas contas, mas a forma fica a do modelo
  async sampleAnimation(a, ids, progress) {
    const frames = Math.max(1, Math.round(a.seconds * a.fps)), out = { name: a.name, times: [], poses: [], cameras: [] };
    let since = performance.now();
    for (let i = 0; i <= frames; i++) {
      const t = i === frames ? a.seconds : i / a.fps, need = Math.floor(t * a.fps + 1e-6);
      let free = this.freeTime(a, t);
      // A conta de contato para por tempo: continua até este quadro
      while (this.contactMemo?.animation === a && this.contactMemo.pairs.length && this.contactMemo.free.length <= need) { await new Promise((r) => setTimeout(r, 0)); free = this.freeTime(a, t); }
      const pose = this.rawPose(a, free), map = new Map();
      for (const f of pose.features) if (ids.has(f.id)) map.set(f.id, { position: f.position, rotation: f.rotation, hidden: f.shown === false || (f.fade ?? 1) < 0.004 });
      out.times.push(t);
      out.poses.push(map);
      if (pose.camera) out.cameras.push(pose.camera);
      if (performance.now() - since > 40) { progress?.(i / frames); await new Promise((r) => setTimeout(r, 0)); since = performance.now(); }
    }
    if (out.cameras.length <= frames) delete out.cameras;
    return out;
  },
  // O que o formato não leva, em palavras
  glbLosses(animations) {
    const tracks = animations.flatMap((a) => a.tracks.filter((t) => !t.off && (t.keys?.length || t.expr !== undefined || t.pieces))), has = (kind, ...keys) => tracks.some((t) => t.target.kind === kind && (!keys.length || keys.includes(t.target.key)));
    const lens = tracks.some((t) => t.target.kind === "camera" && new Set(t.keys?.map((k) => k.v?.fov)).size > 1);
    return [has("param") && "a mudança de forma por parâmetros", has("part", "opacity") && "a transparência aos poucos", has("part", "color") && "a troca de cor", lens && "o zoom da lente", this.view.style?.() !== "shaded" && "o estilo visual da cena", animations.some((a) => a.notes?.length) && "as legendas e setas"].filter(Boolean);
  },
  async makeGLB(progress) {
    while (this.pending.size) await new Promise((r) => setTimeout(r, 100));
    // Na linha do tempo há quase sempre uma peça selecionada: ali vai o modelo inteiro
    const scope = this.anim ? { list: this.model.features.filter((f) => !this.isFlat(f) && this.isShown(f)), picked: 0 } : this.exportScope(), features = scope.list.filter((f) => !f.hole);
    if (!features.length) throw new Error("não há peças sólidas visíveis");
    const model = this.model, animations = this.animations().filter((a) => a.tracks.length), worn = new Set(this.formsShown?.keys() || []), shown = new Map(this.view.stageParts().map((p) => [p.id, p])), parts = [], lost = [], pictures = new Map();
    const made = await Promise.all(features.map(async (f) => {
      const visual = f.type === "electronic" && this.view.visualOf(f.id), pieces = [];
      if (visual) pieces.push(...(await this.visualPieces(visual, this.posedPart(f), pictures)));
      else {
        let geometry = this.view.geometryOf(f.id), decals = shown.get(f.id)?.decals || [];
        // Com um parâmetro animado, a tela mostra outra forma: a do modelo é pedida ao motor
        if (worn.has(f.id)) {
          const data = await this.call("mesh", { feature: f, meshes: this.meshesFor([f]) });
          geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
          geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
          geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
        }
        if (worn.has(f.id) || !shown.has(f.id)) decals = this.view.decalsOn(geometry, f.decals || []);
        if (!geometry?.index?.count) { lost.push(f.name); return null; }
        pieces.push(await this.lookPiece(geometry, this.renderLook(f), this.isSurface?.(f) || (shown.get(f.id)?.side ?? THREE.FrontSide) !== THREE.FrontSide, pictures));
        for (const d of decals) { const p = await this.decalPiece(d, pictures); if (p) pieces.push(p); }
      }
      return { id: f.id, name: f.name || "Peça", position: f.position, rotation: f.rotation, pieces };
    }));
    parts.push(...made.filter(Boolean));
    const ids = new Set(parts.map((p) => p.id)), clips = [], names = new Set(), memo = this.contactMemo;
    this.contactMemo = null;
    try {
      for (const [i, a] of animations.entries()) {
        const clip = await this.sampleAnimation(a, ids, (t) => progress?.((i + t) / animations.length));
        for (let n = 2, base = clip.name; names.has(clip.name); n++) clip.name = `${base} ${n}`;
        names.add(clip.name);
        clips.push(clip);
        if (this.model !== model) throw new Error("o modelo foi trocado durante a exportação");
      }
    } finally { this.contactMemo = memo; }
    const seen = clips.find((c) => c.cameras)?.cameras[0], bytes = buildGLB({ name: model.name, parts, clips, camera: seen && { ...seen, fov: seen.fov || this.view.getCamera().fov } });
    return { bytes, picked: scope.picked, clips: clips.length, lost: [...lost.map((n) => `a peça "${n}"`), ...this.glbLosses(animations)] };
  },
  async exportGLB() {
    if (this.exportingGLB) return;
    this.exportingGLB = true;
    try {
      const { bytes, clips, lost, picked } = await this.makeGLB();
      this.download(new Blob([bytes], { type: "model/gltf-binary" }), `${this.model.name.replace(/[^\p{L}\p{N}_-]+/gu, "_")}.glb`);
      const what = `${picked ? "Exportadas só as peças selecionadas" : "Modelo exportado"}${clips ? `, com ${clips === 1 ? "1 animação" : `${clips} animações`}` : ""}.`;
      showToast(lost.length ? `${what} O .glb não leva ${lost.length > 1 ? `${lost.slice(0, -1).join(", ")} nem ${lost.at(-1)}` : lost[0]}.` : what, lost.length ? "info" : "success");
    } catch (e) { console.error(e); showToast(`Falha ao exportar: ${e.message}`, "error"); }
    this.exportingGLB = false;
  },
});
