/* =========================================================================
   SPICE Studio 3D — spice-3d-batch.js
   Deixa a bancada leve: junta as malhas das peças por material e troca o vidro
   por transparência comum. Uma placa cheia cai de mais de mil chamadas de
   desenho para cerca de cem. Mudou uma peça, só os materiais dela são refeitos.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";

/* O vidro (transmission) obriga a desenhar a cena toda duas vezes. A cópia é da bancada: o material
   original é dividido com a Modelagem 3D e não pode mudar. Brilho e opacidade são lidos do original,
   que é o que setLevel() do LED altera */
const lightCopies = new WeakMap();
export function lightMaterial(source) {
  if (!source.isMeshPhysicalMaterial) return source;
  let copy = lightCopies.get(source);
  if (copy) return copy;
  const glass = source.transmission > 0, see = glass || source.transparent;
  copy = new THREE.MeshStandardMaterial({
    map: source.map, normalMap: source.normalMap, roughness: source.roughness, metalness: source.metalness,
    side: source.side, transparent: see, depthWrite: see ? false : source.depthWrite
  });
  copy.color = source.color;
  copy.emissive = source.emissive;
  // Vidro sem opacidade própria ficaria maciço
  const faint = glass && source.opacity >= 1 ? 0.5 : 1;
  Object.defineProperty(copy, "opacity", { get: () => source.opacity * faint, set() {} });
  Object.defineProperty(copy, "emissiveIntensity", { get: () => source.emissiveIntensity, set() {} });
  lightCopies.set(source, copy);
  return copy;
}

const canJoin = (m) => m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && !Array.isArray(m.material)
  && !m.material.vertexColors && !!m.geometry.attributes.normal;

/** Uma malha só com as de `list` ([{ geometry, matrix }]), com a origem no centro, para a ordem das transparências. */
export function join(list, material) {
  let points = 0, corners = 0;
  for (const { geometry: g } of list) {
    points += g.attributes.position.count;
    corners += g.index ? g.index.count : g.attributes.position.count;
  }
  const position = new Float32Array(points * 3), normal = new Float32Array(points * 3), uv = new Float32Array(points * 2);
  const index = new Uint32Array(corners), v = new THREE.Vector3(), turn = new THREE.Matrix3(), box = new THREE.Box3();
  let p = 0, c = 0;
  for (const { geometry: g, matrix } of list) {
    const at = g.attributes, n = at.position.count;
    turn.getNormalMatrix(matrix);
    for (let i = 0; i < n; i++) {
      box.expandByPoint(v.fromBufferAttribute(at.position, i).applyMatrix4(matrix));
      v.toArray(position, (p + i) * 3);
      v.fromBufferAttribute(at.normal, i).applyMatrix3(turn).normalize().toArray(normal, (p + i) * 3);
      if (at.uv) { uv[(p + i) * 2] = at.uv.getX(i); uv[(p + i) * 2 + 1] = at.uv.getY(i); }
    }
    const total = g.index ? g.index.count : n, mirrored = matrix.determinant() < 0;
    for (let i = 0; i < total; i++) {
      // Peça espelhada: inverte o triângulo, para a face continuar virada para fora
      const k = mirrored ? i - (i % 3) + (2 - (i % 3)) : i;
      index[c + i] = p + (g.index ? g.index.getX(k) : k);
    }
    p += n;
    c += total;
  }
  const middle = box.getCenter(new THREE.Vector3());
  for (let i = 0; i < position.length; i += 3) {
    position[i] -= middle.x;
    position[i + 1] -= middle.y;
    position[i + 2] -= middle.z;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(middle);
  return mesh;
}

/**
 * createBatch(): { group, set, remove, flush, clear }
 * set(id, objeto) põe ou troca uma peça, na posição em que ela está; remove(id) a tira. Nada aparece até flush().
 * A peça original não entra na cena. Quem move uma parte dela (o botão da chave) chama set() de novo.
 */
export function createBatch() {
  const group = new THREE.Group();
  const parts = new Map(); // id -> { keys, loose }
  const buckets = new Map(); // chave -> { material, items: Map(id -> [{ geometry, matrix }]), mesh }
  const dirty = new Set();

  const remove = (id) => {
    const part = parts.get(id);
    if (!part) return;
    for (const key of part.keys) { buckets.get(key)?.items.delete(id); dirty.add(key); }
    for (const extra of part.loose) { group.remove(extra); extra.dispose?.(); }
    parts.delete(id);
  };

  const set = (id, object) => {
    remove(id);
    const part = { keys: new Set(), loose: [] };
    parts.set(id, part);
    object.updateMatrixWorld(true);
    object.traverseVisible((m) => {
      if (!m.isMesh && !m.isLine && !m.isPoints && !m.isSprite) return;
      if (!canJoin(m)) {
        const extra = m.clone(false);
        extra.material = Array.isArray(m.material) ? m.material.map(lightMaterial) : lightMaterial(m.material);
        m.matrixWorld.decompose(extra.position, extra.quaternion, extra.scale);
        group.add(extra);
        part.loose.push(extra);
        return;
      }
      const material = lightMaterial(m.material);
      // Transparente não se junta entre peças: a ordem de longe para perto se perderia
      const key = material.transparent ? `${material.uuid}|${id}|${m.renderOrder}` : `${material.uuid}|${m.renderOrder}`;
      if (!buckets.has(key)) buckets.set(key, { material, order: m.renderOrder, items: new Map(), mesh: null });
      const { items } = buckets.get(key);
      if (!items.has(id)) items.set(id, []);
      items.get(id).push({ geometry: m.geometry, matrix: m.matrixWorld.clone() });
      part.keys.add(key);
      dirty.add(key);
    });
  };

  /** Refaz só as malhas dos materiais que mudaram. Devolve quantas foram refeitas. */
  const flush = () => {
    let made = 0;
    for (const key of dirty) {
      const bucket = buckets.get(key);
      if (!bucket) continue;
      if (bucket.mesh) { group.remove(bucket.mesh); bucket.mesh.geometry.dispose(); bucket.mesh = null; }
      const list = [...bucket.items.values()].flat();
      if (!list.length) { buckets.delete(key); continue; }
      bucket.mesh = join(list, bucket.material);
      bucket.mesh.renderOrder = bucket.order;
      group.add(bucket.mesh);
      made++;
    }
    dirty.clear();
    return made;
  };

  const clear = () => { for (const id of [...parts.keys()]) remove(id); flush(); };

  return { group, set, remove, flush, clear };
}
