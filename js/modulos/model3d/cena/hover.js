// Destaque sob o mouse: arestas e vértices da forma apontada e, mais forte, o vértice, a aresta ou a face do ponteiro.
import * as THREE from "../../../../vendor/three/three.module.js";
import { byPlace } from "../motor/mesh-core.js";

const VERTEX_PX = 10;
const EDGE_PX = 8;
const HOT = 0xfacc15;
const SOFT = 0xddd6fe;

/* ---------------- índice de uma malha ---------------- */
// Blocos de triângulos seguidos, cada um com a sua caixa, e caixas de blocos por cima. O motor entrega os triângulos face a face: os
// vizinhos na lista são vizinhos na peça. Achar o que está sob o mouse olha alguns blocos, e não a malha inteira. Peça importada vem
// ordenada pelo tamanho dos triângulos: aí o índice guarda uma ordem própria, pela posição (`order`)
const BLOCK = 24, FAN = 8, indexes = new WeakMap();
export function indexOf(geometry) {
  const position = geometry.attributes.position, index = geometry.index, kept = indexes.get(geometry);
  if (kept && kept.position === position && kept.version === position.version && kept.index === index) return kept;
  const p = position.array, t = index.array, total = t.length / 3, count = Math.ceil(total / BLOCK), low = new Float32Array(count * 6), levels = [low];
  let order = null;
  // Caixas dos blocos na ordem atual; devolve o tamanho médio delas
  const pack = () => {
    let sum = 0;
    for (let b = 0, o = 0; b < count; b++, o += 6) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let k = b * BLOCK, end = Math.min(total, k + BLOCK); k < end; k++) for (let i = (order ? order[k] : k) * 3, last = i + 3; i < last; i++) {
        const v = t[i] * 3, x = p[v], y = p[v + 1], z = p[v + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      low[o] = x0; low[o + 1] = y0; low[o + 2] = z0; low[o + 3] = x1; low[o + 4] = y1; low[o + 5] = z1;
      sum += Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    }
    return sum / count;
  };
  const mean = pack();
  if (total > 2000) {
    let side = 0;
    const few = Math.ceil(total / 2000);
    for (let f = 0; f < total; f += few) { const a = t[f * 3] * 3, b = t[f * 3 + 1] * 3; side += Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); }
    if (mean > (side / Math.ceil(total / few)) * 15) { order = byPlace(p, t); pack(); }
  }
  while (levels.at(-1).length > FAN * 6) {
    const under = levels.at(-1), n = under.length / 6, up = new Float32Array(Math.ceil(n / FAN) * 6);
    for (let b = 0; b * 6 < up.length; b++) for (let k = 0; k < 6; k++) {
      let v = k < 3 ? Infinity : -Infinity;
      for (let c = b * FAN; c < Math.min(n, (b + 1) * FAN); c++) v = k < 3 ? Math.min(v, under[c * 6 + k]) : Math.max(v, under[c * 6 + k]);
      up[b * 6 + k] = v;
    }
    levels.push(up);
  }
  const made = { position, version: position.version, index, levels, order, triangles: total };
  indexes.set(geometry, made);
  return made;
}
// Passa pelos triângulos dos blocos cuja caixa serve
function eachBlock({ levels, triangles, order }, fits, visit) {
  const walk = (level, from, to) => {
    const boxes = levels[level];
    for (let b = from; b < to; b++) {
      if (!fits(boxes, b * 6)) continue;
      if (level) walk(level - 1, b * FAN, Math.min(levels[level - 1].length / 6, (b + 1) * FAN));
      else for (let k = b * BLOCK, end = Math.min(triangles, k + BLOCK); k < end; k++) visit(order ? order[k] : k);
    }
  };
  walk(levels.length - 1, 0, levels.at(-1).length / 6);
}
// O raio só confere os blocos que atravessa. A conta de cada triângulo continua sendo a do three.js
const plainRaycast = THREE.Mesh.prototype.raycast, localRay = new THREE.Ray(), inverse = new THREE.Matrix4(), sphere = new THREE.Sphere();
export function quickRaycast(raycaster, hits) {
  const g = this.geometry;
  if (!g.index || !g.attributes.position || g.index.count < 600 || Array.isArray(this.material)) return plainRaycast.call(this, raycaster, hits);
  if (g.boundingSphere === null) g.computeBoundingSphere();
  if (!raycaster.ray.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(this.matrixWorld))) return;
  const { origin: o, direction: d } = localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
  const O = [o.x, o.y, o.z], D = [1 / d.x, 1 / d.y, 1 / d.z], slack = g.boundingSphere.radius * 1e-5 + 1e-6, near3 = [];
  const p = g.attributes.position.array, t = g.index.array, [ox, oy, oz] = O, dx = d.x, dy = d.y, dz = d.z;
  eachBlock(indexOf(g), (box, at) => {
    let near = -Infinity, far = Infinity;
    for (let k = 0; k < 3; k++) {
      const low = box[at + k] - slack, high = box[at + k + 3] + slack;
      if (!Number.isFinite(D[k])) { if (O[k] < low || O[k] > high) return false; continue; }
      const a = (low - O[k]) * D[k], b = (high - O[k]) * D[k];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return far >= near && far >= 0;
  }, (f) => {
    // Descarta por alto o que o raio não atravessa, com folga
    const a = t[f * 3] * 3, b = t[f * 3 + 1] * 3, c = t[f * 3 + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2];
    const ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az, vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, down = nx * dx + ny * dy + nz * dz;
    if (down) {
      const sx = ox - ax, sy = oy - ay, sz = oz - az, qx = dy * sz - dz * sy, qy = dz * sx - dx * sz, qz = dx * sy - dy * sx;
      const u = (vx * qx + vy * qy + vz * qz) / down, v = -(ux * qx + uy * qy + uz * qz) / down;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.002) return;
    }
    near3.push(f);
  });
  const ranges = [];
  for (const f of near3.sort((a, b) => a - b)) { if (ranges.at(-1)?.[1] === f) ranges.at(-1)[1]++; else ranges.push([f, f + 1]); }
  const range = g.drawRange, { start, count } = range;
  try {
    for (const [from, to] of ranges) { range.start = from * 3; range.count = (to - from) * 3; plainRaycast.call(this, raycaster, hits); }
  } finally { range.start = start; range.count = count; }
}
// Triângulos (primeiro índice de cada um) nos blocos a até `reach` de um ponto dado no mundo
function trianglesNear(mesh, point, reach) {
  const p = point.clone().applyMatrix4(inverse.copy(mesh.matrixWorld).invert()).toArray(), room = reach / Math.min(1, mesh.matrixWorld.getMaxScaleOnAxis() || 1) + 1e-4, found = [];
  eachBlock(indexOf(mesh.geometry), (box, at) => [0, 1, 2].every((k) => p[k] >= box[at + k] - room && p[k] <= box[at + k + 3] + room), (f) => { found.push(f * 3); });
  return found.sort((a, b) => a - b);
}
// Vértice da malha mais perto de um ponto da tela, a menos de `best` pontos dele (-1: nenhum). `m`: da peça para a tela, em 16 números
export function nearestVertex(geometry, m, { left, top, width, height }, clientX, clientY, best) {
  const p = geometry.attributes.position.array, t = geometry.index.array;
  let found = -1;
  const at = (a, b, c) => {
    const w = m[3] * a + m[7] * b + m[11] * c + m[15];
    return [left + (((m[0] * a + m[4] * b + m[8] * c + m[12]) / w + 1) / 2) * width - clientX, top + ((1 - (m[1] * a + m[5] * b + m[9] * c + m[13]) / w) / 2) * height - clientY, w];
  };
  eachBlock(indexOf(geometry), (box, q) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const [x, y, w] = at(box[q + (i & 1 ? 3 : 0)], box[q + (i & 2 ? 4 : 1)], box[q + (i & 4 ? 5 : 2)]);
      if (!(w > 1e-6)) return true; // atrás da câmera: confere um a um
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x0 <= best && x1 >= -best && y0 <= best && y1 >= -best;
  }, (f) => {
    for (let i = f * 3; i < f * 3 + 3; i++) {
      const v = t[i] * 3, [x, y] = at(p[v], p[v + 1], p[v + 2]), d = Math.hypot(x, y);
      if (d < best || (d === best && found >= 0 && t[i] < found)) { best = d; found = t[i]; }
    }
  });
  return found;
}
export const boxOf = (geometry) => { if (!geometry.boundingBox) geometry.computeBoundingBox(); return geometry.boundingBox; };

function dotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(16, 16, 15, 0, Math.PI * 2);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

// Folga de profundidade para um esboço colado numa face vencer a face mesmo em ângulo raso,
// sem atravessar um sólido até um esboço que está na face oposta.
export function sketchWinsDepth(sketchDist, solidDist) {
  if (!Number.isFinite(sketchDist) || sketchDist < 0) return false;
  if (!Number.isFinite(solidDist)) return true;
  return sketchDist <= solidDist + Math.max(0.25, solidDist * 0.005);
}

// Acha o esboço visível sob o ponteiro: pontos e linhas por distância em pixels, e área fechada por raio.
export function pickSketchAt({ sketches, ray, camera, rect, clientX, clientY, solidDist = Infinity }) {
  if (!sketches) return null;
  const project = (world) => {
    const s = world.clone().project(camera);
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || s.z < -1 || s.z > 1) return null;
    return [rect.left + ((s.x + 1) / 2) * rect.width, rect.top + ((1 - s.y) / 2) * rect.height];
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
  let winner = null;
  for (const line of sketches) {
    if (!line?.visible || !line.userData?.id) continue;
    line.updateMatrixWorld();
    let best = null;
    const consider = (distance, kind) => {
      if (!sketchWinsDepth(distance, solidDist)) return;
      if (!best || (best.kind === "fill" && kind !== "fill") || (best.kind === kind && distance < best.distance) || (best.kind !== "fill" && kind !== "fill" && distance < best.distance)) {
        best = { line, id: line.userData.id, distance, kind };
      }
    };
    // Pontos soltos do esboço
    const dots = line.children[1];
    const dotPos = dots?.visible !== false ? dots?.geometry?.attributes?.position : null;
    if (dotPos?.count) {
      for (let i = 0; i < dotPos.count; i++) {
        p.fromBufferAttribute(dotPos, i).applyMatrix4(dots.matrixWorld);
        const s = project(p);
        if (!s) continue;
        if (Math.hypot(s[0] - clientX, s[1] - clientY) <= VERTEX_PX) consider(camera.position.distanceTo(p), "point");
      }
    }
    // Linhas (bordas e esboços abertos) com tolerância em pixels na tela
    const segPos = line.geometry?.attributes?.position;
    if (segPos?.count >= 2) {
      for (let i = 0; i + 1 < segPos.count; i += 2) {
        a.fromBufferAttribute(segPos, i).applyMatrix4(line.matrixWorld);
        b.fromBufferAttribute(segPos, i + 1).applyMatrix4(line.matrixWorld);
        const sa = project(a), sb = project(b);
        if (!sa || !sb) continue;
        const dx = sb[0] - sa[0], dy = sb[1] - sa[1], len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, ((clientX - sa[0]) * dx + (clientY - sa[1]) * dy) / len2)) : 0;
        if (Math.hypot(sa[0] + t * dx - clientX, sa[1] + t * dy - clientY) <= EDGE_PX) {
          p.copy(a).lerp(b, t);
          consider(camera.position.distanceTo(p), "line");
        }
      }
    }
    // Área interna de contornos fechados
    const fill = line.children[0];
    if (!best && fill?.visible !== false && fill?.geometry?.attributes?.position?.count) {
      const hit = ray.intersectObject(fill, false)[0];
      if (hit) consider(hit.distance, "fill");
    }
    if (!best) continue;
    if (!winner) { winner = best; continue; }
    if (Math.abs(best.distance - winner.distance) < 0.2) {
      if (winner.kind === "fill" && best.kind !== "fill") winner = best;
      else if (best.kind === winner.kind && best.distance < winner.distance) winner = best;
    } else if (best.distance < winner.distance) {
      winner = best;
    }
  }
  return winner;
}

export function createHover({ scene, camera, canvas, parts, sketches = null, ray, render, busy, front = (list) => list[0] }) {
  const group = new THREE.Group();
  group.renderOrder = 10;
  const marks = new THREE.Group(); // o que já foi escolhido para um acabamento
  marks.renderOrder = 10;
  scene.add(group, marks);
  const texture = dotTexture();
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8);
  let shown = null; // chave do que está destacado, para não redesenhar à toa
  let soft = null; // arestas e vértices claros da peça apontada: { topo, parts }
  let mode = null; // { skip, only, dot } enquanto uma ferramenta pede um clique

  const empty = (from) => {
    for (const o of from.children) {
      if (o.geometry !== tube) o.geometry.dispose();
      o.material.dispose();
    }
    from.clear();
    render();
  };
  const clear = () => {
    if (!shown) return;
    shown = soft = null;
    empty(group);
  };

  const visibleParts = () => parts.children.filter((m) => m.visible && m.userData.id !== mode?.skip && (!mode?.only || m.userData.id === mode.only));
  const toScreen = (p, r) => {
    const s = p.clone().project(camera);
    return [r.left + ((s.x + 1) / 2) * r.width, r.top + ((1 - s.y) / 2) * r.height];
  };
  const at = (mesh, attribute, i) => new THREE.Vector3().fromBufferAttribute(attribute, i).applyMatrix4(mesh.matrixWorld);
  // Nada na frente do ponto: a câmera o enxerga
  const seen = (point) => {
    const distance = camera.position.distanceTo(point);
    ray.set(camera.position, point.clone().sub(camera.position).normalize());
    const hit = front(ray.intersectObjects(visibleParts(), false));
    return !hit || hit.distance > distance - Math.max(0.3, distance * 0.004);
  };

  // Arestas da peça como listas de segmentos no mundo, e os vértices onde elas terminam. Ficam guardadas até a peça mudar de forma ou de lugar
  const topologies = new WeakMap();
  const sameNumbers = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const topology = (mesh) => {
    const lines = mesh.children[0].geometry.attributes.position, matrix = mesh.matrixWorld.elements, kept = topologies.get(mesh);
    if (kept && kept.lines === lines && kept.version === lines?.version && kept.groups === mesh.userData.edgeGroups && kept.geometry === mesh.geometry && kept.shape === mesh.geometry.attributes.position.version && sameNumbers(kept.matrix, matrix)) return kept;
    const edges = [], corners = new Map(), made = { lines, version: lines?.version, groups: mesh.userData.edgeGroups, geometry: mesh.geometry, shape: mesh.geometry.attributes.position?.version, matrix: [...matrix], edges, corners: [], faces: new Map(), flat: new Map(), screen: null };
    topologies.set(mesh, made);
    if (!lines) return made;
    for (const { start, count } of mesh.userData.edgeGroups || []) {
      const points = [];
      for (let i = start; i < start + count; i++) points.push(at(mesh, lines, i));
      if (!points.length) continue;
      edges.push(points);
      const first = points[0], last = points[points.length - 1];
      if (first.distanceTo(last) < 1e-3) continue; // círculo fechado não tem ponta
      for (const p of [first, last]) corners.set(p.toArray().map((v) => v.toFixed(3)).join(","), p);
    }
    made.corners = [...corners.values()];
    return made;
  };
  // Onde as arestas e os vértices da peça caem na tela: só muda quando a câmera (ou a peça) muda
  const onScreen = (topo, r) => {
    const view = [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements, r.left, r.top, r.width, r.height];
    if (topo.screen && sameNumbers(topo.screen.view, view)) return topo.screen;
    const put = (list) => {
      const out = new Float64Array(list.length * 2);
      list.forEach((p, i) => { const s = toScreen(p, r); out[i * 2] = s[0]; out[i * 2 + 1] = s[1]; });
      return out;
    };
    // Cada aresta com a caixa dela na tela, para descartar de uma vez as que estão longe
    const edges = topo.edges.map((points) => {
      const xy = put(points);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
      return { xy, x0, y0, x1, y1 };
    });
    return (topo.screen = { view, corners: put(topo.corners), edges });
  };
  // A peça está longe do ponteiro na tela? Olha os cantos da caixa dela. Na dúvida (atrás da câmera), não
  const spot = new THREE.Vector4();
  const farFrom = (mesh, e, r) => {
    const { min, max } = boxOf(mesh.geometry);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      spot.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      if (!(spot.w > 1e-6)) return false;
      const x = r.left + ((spot.x / spot.w + 1) / 2) * r.width, y = r.top + ((1 - spot.y / spot.w) / 2) * r.height;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const room = Math.max(VERTEX_PX, EDGE_PX) + 2;
    return e.clientX < x0 - room || e.clientX > x1 + room || e.clientY < y0 - room || e.clientY > y1 + room;
  };

  // Triângulos da face apontada (em peça importada: os vizinhos no mesmo plano). Os pontos só são montados se alguém os usar.
  // `holds`: o triângulo que começa nesse índice é da face?
  const facePoints = (hit) => {
    const mesh = hit.object, index = mesh.geometry.index, position = mesh.geometry.attributes.position, topo = topology(mesh);
    const tri = (i) => [0, 1, 2].map((k) => at(mesh, position, index.getX(i + k)));
    const lazy = (key, list, holds) => { let points = null; return { key, holds, get points() { return (points ||= list().flatMap(tri)); } }; };
    const offset = hit.faceIndex * 3;
    const found = (mesh.userData.faceGroups || []).find((g) => offset >= g.start && offset < g.start + g.count);
    if (found && !mesh.userData.imported) {
      let face = topo.faces.get(found.start);
      if (!face) {
        const end = found.start + found.count;
        face = lazy(found.start, () => { const list = []; for (let i = found.start; i < end; i += 3) list.push(i); return list; }, (i) => i >= found.start && i < end);
        topo.faces.set(found.start, face);
      }
      return face;
    }
    let face = topo.flat.get(offset);
    if (face) return face;
    const plane = new THREE.Plane().setFromCoplanarPoints(...tri(offset));
    // O plano nas coordenadas da peça: a distância continua sendo a do mundo
    const m = mesh.matrixWorld.elements, n = plane.normal, a = n.x * m[0] + n.y * m[1] + n.z * m[2], b = n.x * m[4] + n.y * m[5] + n.z * m[6], c = n.x * m[8] + n.y * m[9] + n.z * m[10], w = n.x * m[12] + n.y * m[13] + n.z * m[14] + plane.constant;
    let all = null;
    const list = () => {
      if (all) return all;
      all = [];
      const p = position.array, t = index.array, close = (v) => Math.abs(a * p[v] + b * p[v + 1] + c * p[v + 2] + w) < 0.01;
      eachBlock(indexOf(mesh.geometry), (box, q) => {
        const low = a * box[q + (a > 0 ? 0 : 3)] + b * box[q + (b > 0 ? 1 : 4)] + c * box[q + (c > 0 ? 2 : 5)] + w, high = a * box[q + (a > 0 ? 3 : 0)] + b * box[q + (b > 0 ? 4 : 1)] + c * box[q + (c > 0 ? 5 : 2)] + w;
        return low < 0.011 && high > -0.011;
      }, (f) => { const i = f * 3; if (close(t[i] * 3) && close(t[i + 1] * 3) && close(t[i + 2] * 3)) all.push(i); });
      return all.sort((x, y) => x - y);
    };
    let members = null;
    face = lazy(plane.normal.toArray().concat(plane.constant).map((v) => v.toFixed(2)).join(","), list, (i) => (members ||= new Set(list())).has(i));
    if (topo.flat.size > 40) topo.flat.clear();
    topo.flat.set(offset, face);
    return face;
  };
  // Pontos de um triângulo no mundo
  const triangleAt = (mesh, i) => { const { index, attributes: { position } } = mesh.geometry; return new THREE.Triangle(...[0, 1, 2].map((k) => at(mesh, position, index.getX(i + k)))); };
  // Arestas que contornam a face: o meio delas está em cima dela
  const nearFace = (mesh, face, point, reach) => {
    const near = new THREE.Vector3();
    return trianglesNear(mesh, point, reach).some((i) => face.holds(i) && triangleAt(mesh, i).closestPointToPoint(point, near).distanceTo(point) < reach);
  };
  const edgesOn = (mesh, topo, face) => (face.edges ||= topo.edges.filter((points) => nearFace(mesh, face, middle(points).point, 0.02)));

  const add = (object, order, into = group) => {
    object.renderOrder = order;
    object.frustumCulled = false;
    into.add(object);
  };
  const surface = (points, color, into) => add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  })), 10, into);
  const dots = (points, color, size, order, into = group) => add(new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.PointsMaterial({ color, size: size * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, map: texture, alphaTest: 0.5, transparent: true, depthTest: order < 12 })), order, into);
  // Linhas do WebGL têm 1 px; a aresta apontada vira um tubo fino de uns 4 px
  const thickEdge = (points, color = HOT, into = group) => {
    const material = new THREE.MeshBasicMaterial({ color, depthTest: false });
    const up = new THREE.Vector3(0, 1, 0);
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / canvas.clientHeight;
    for (let i = 0; i + 1 < points.length; i += 2) {
      const a = points[i], dir = points[i + 1].clone().sub(a);
      const radius = 2 * pixel * camera.position.distanceTo(a);
      const piece = new THREE.Mesh(tube, material);
      piece.position.copy(a).addScaledVector(dir, 0.5);
      piece.scale.set(radius, dir.length() + radius, radius);
      piece.quaternion.setFromUnitVectors(up, dir.normalize());
      add(piece, 13, into);
    }
  };

  // O que está sob o ponteiro: vértice, aresta ou face
  const find = (e) => {
    const r = canvas.getBoundingClientRect();
    const pointer = () => ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    pointer();
    const hit = front(ray.intersectObjects(visibleParts(), false));

    // Vértice e aresta mais perto do ponteiro; na borda da forma ele pode estar um pouco fora dela
    const corners = [], edges = [];
    for (const mesh of visibleParts()) {
      mesh.updateMatrixWorld();
      if (farFrom(mesh, e, r)) continue;
      const topo = topology(mesh), screen = onScreen(topo, r), X = e.clientX, Y = e.clientY;
      topo.corners.forEach((point, n) => {
        const d = Math.hypot(screen.corners[n * 2] - X, screen.corners[n * 2 + 1] - Y);
        if (d <= VERTEX_PX) corners.push({ d, mesh, point, key: `v${n}` });
      });
      topo.edges.forEach((points, n) => {
        const { xy, x0, y0, x1, y1 } = screen.edges[n];
        if (X < x0 - EDGE_PX || X > x1 + EDGE_PX || Y < y0 - EDGE_PX || Y > y1 + EDGE_PX) return;
        let best = null;
        for (let i = 0; i + 1 < points.length; i += 2) {
          const ax = xy[i * 2], ay = xy[i * 2 + 1], bx = xy[i * 2 + 2], by = xy[i * 2 + 3];
          const length = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = length ? Math.max(0, Math.min(1, ((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / length)) : 0;
          const d = Math.hypot(ax + t * (bx - ax) - X, ay + t * (by - ay) - Y);
          if (d <= EDGE_PX && (!best || d < best.d)) best = { d, i, t };
        }
        if (best) edges.push({ d: best.d, mesh, points, point: points[best.i].clone().lerp(points[best.i + 1], best.t), key: `e${n}` });
      });
    }
    const nearest = (list) => list.sort((a, b) => a.d - b.d).find((c) => seen(c.point));
    const vertex = nearest(corners);
    const edge = !vertex && nearest(edges);
    const target = vertex || edge;
    const mesh = target ? target.mesh : hit?.object;
    if (!mesh) return null;
    pointer();
    return { mesh, hit, vertex, edge, face: !target && hit?.object === mesh && facePoints(hit), topo: topology(mesh) };
  };

  // Meio de uma aresta, medindo pelo comprimento (vale para arcos), e a direção ali
  const middle = (points) => {
    const pieces = [];
    for (let i = 0; i + 1 < points.length; i += 2) pieces.push([points[i], points[i + 1], points[i].distanceTo(points[i + 1])]);
    let left = pieces.reduce((sum, p) => sum + p[2], 0) / 2;
    for (const [a, b, length] of pieces) {
      if (left <= length) return { point: a.clone().lerp(b, length ? left / length : 0), dir: b.clone().sub(a).normalize() };
      left -= length;
    }
    return { point: points[0].clone(), dir: new THREE.Vector3() };
  };
  const normalOf = (a, b, c) => b.clone().sub(a).cross(c.clone().sub(a));

  // Centro de uma face plana (pela área); face curva não tem centro na superfície
  const center = (points) => {
    const sum = new THREE.Vector3(), first = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < points.length; i += 3) {
      const n = normalOf(points[i], points[i + 1], points[i + 2]);
      const size = n.length();
      if (size < 1e-9) continue;
      n.divideScalar(size);
      if (!area) first.copy(n);
      else if (n.dot(first) < 0.999) return null;
      area += size;
      sum.addScaledVector(points[i].clone().add(points[i + 1]).add(points[i + 2]), size / 3);
    }
    return area ? sum.divideScalar(area) : null;
  };

  // Ponto em que uma peça encostada gruda
  const anchor = ({ vertex, edge, face, hit }) =>
    vertex ? vertex.point : edge ? middle(edge.points).point : center(face.points) || hit.point;

  // Posição relativa na caixa da peça (nas coordenadas dela)
  const relative = (mesh, world) => {
    const { min, max } = boxOf(mesh.geometry);
    return mesh.worldToLocal(world.clone()).toArray().map((v, i) => {
      const size = max.getComponent(i) - min.getComponent(i);
      return size > 1e-6 ? Math.round(((v - min.getComponent(i)) / size) * 1e5) / 1e5 : 0.5;
    });
  };
  const localDir = (mesh, world) => world.clone().applyQuaternion(mesh.quaternion.clone().invert()).toArray().map((v) => Math.round(v * 1e5) / 1e5);
  const edgeRef = (mesh, points) => {
    const { point, dir } = middle(points);
    return { key: `e${point.toArray().map((v) => v.toFixed(2)).join(",")}`, at: relative(mesh, point), dir: localDir(mesh, dir), points };
  };
  const faceRef = (mesh, face) => {
    const centroid = new THREE.Vector3(), normal = new THREE.Vector3();
    let area = 0, biggest = 0, on = centroid;
    for (let i = 0; i < face.points.length; i += 3) {
      const n = normalOf(face.points[i], face.points[i + 1], face.points[i + 2]);
      const size = n.length();
      area += size;
      normal.add(n);
      const middleOf = face.points[i].clone().add(face.points[i + 1]).add(face.points[i + 2]);
      centroid.addScaledVector(middleOf, size / 3);
      if (size > biggest) { biggest = size; on = middleOf.multiplyScalar(1 / 3); }
    }
    centroid.divideScalar(area || 1);
    // Face que dá a volta não tem uma direção só
    const flat = normal.length() > area * 0.9;
    // `on`: um ponto em cima da face (o meio dela pode cair num furo, ou no eixo de um cilindro)
    return { key: `f${face.key}`, at: relative(mesh, centroid), on: relative(mesh, on), dir: flat ? localDir(mesh, normal.normalize()) : null, face: face.points };
  };
  // Arestas que contornam uma face
  const around = (mesh, topo, face) => edgesOn(mesh, topo, face).map((points) => edgeRef(mesh, points));

  const cornerRef = (mesh, point) => ({ key: `v${point.toArray().map((v) => v.toFixed(2)).join(",")}`, at: relative(mesh, point), corner: true, point });

  // Esboço sob o ponteiro (só fora de ferramentas que pedem face/aresta de um sólido)
  const sketchAt = (e, solidHit) => {
    if (!sketches || mode) return null;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const solid = solidHit === undefined ? front(ray.intersectObjects(visibleParts(), false)) : solidHit;
    return pickSketchAt({ sketches: sketches.values(), ray, camera, rect: r, clientX: e.clientX, clientY: e.clientY, solidDist: solid?.distance ?? Infinity });
  };

  const highlightSketch = (line) => {
    line.updateMatrixWorld();
    const segPos = line.geometry?.attributes?.position;
    if (segPos?.count >= 2) {
      const pts = [];
      for (let i = 0; i < segPos.count; i++) pts.push(at(line, segPos, i));
      if (pts.length <= 600) thickEdge(pts, HOT, group);
      else add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: HOT, depthTest: false })), 13, group);
    }
    const fill = line.children[0];
    if (fill?.visible !== false && fill?.geometry?.attributes?.position?.count) {
      const mesh = new THREE.Mesh(
        fill.geometry.clone(),
        new THREE.MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      mesh.applyMatrix4(fill.matrixWorld);
      add(mesh, 11, group);
    }
    const dotObj = line.children[1];
    const dotPos = dotObj?.visible !== false ? dotObj?.geometry?.attributes?.position : null;
    if (dotPos?.count) {
      const pts = [];
      for (let i = 0; i < dotPos.count; i++) pts.push(at(dotObj, dotPos, i));
      dots(pts, HOT, 12, 13, group);
    }
  };

  // Ponto e direção para encostar. Num vértice ou aresta há mais de uma face: vale a mais voltada
  // para cima entre as que a câmera vê (empilhar é o caso comum)
  const pickAt = (e) => {
    if (sketchAt(e)) return null;
    const found = find(e);
    if (!found) return null;
    const { mesh, hit, vertex, edge } = found;
    const point = anchor(found);
    let normal = null;
    if (vertex || edge) {
      const toCamera = camera.position.clone().sub(point).normalize();
      let best = -Infinity;
      for (const i of trianglesNear(mesh, point, 0.01)) {
        const triangle = triangleAt(mesh, i);
        if (triangle.closestPointToPoint(point, new THREE.Vector3()).distanceTo(point) > 0.01) continue;
        const n = triangle.getNormal(new THREE.Vector3());
        if (n.dot(toCamera) <= 0) continue;
        const score = n.z + 0.01 * n.dot(toCamera);
        if (score > best) { best = score; normal = n; }
      }
    }
    if (!normal && hit?.object === mesh) normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    if (!normal) return null;
    const { face, topo } = found;
    return {
      id: mesh.userData.id, point: point.toArray(), normal: normal.toArray(),
      kind: vertex ? "vertex" : edge ? "edge" : "face",
      ref: vertex ? cornerRef(mesh, vertex.point) : edge ? edgeRef(mesh, edge.points) : face ? faceRef(mesh, face) : null,
      edges: face ? around(mesh, topo, face) : [],
      at: relative(mesh, point), localNormal: localDir(mesh, normal),
    };
  };

  const update = (e) => {
    if (e.pointerType === "touch" || e.buttons || busy()) return clear();
    const sk = sketchAt(e);
    if (sk) {
      const key = ["sketch", sk.line.uuid, sk.line.geometry.uuid, camera.position.toArray().map((v) => v.toFixed(1))].join("|");
      if (key === shown) return;
      clear();
      shown = key;
      highlightSketch(sk.line);
      render();
      return;
    }
    const found = find(e);
    if (!found) return clear();
    const { mesh, hit, vertex, edge, face, topo } = found;
    const target = vertex || edge;
    const hold = mode?.dot ? anchor(found) : null; // mostra onde vai grudar
    const key = [mesh.uuid, mesh.geometry.uuid, target ? target.key : `f${face.key}`, hold ? hold.toArray().map((v) => v.toFixed(2)) : "", camera.position.toArray().map((v) => v.toFixed(1))].join("|");
    if (key === shown) return;
    // Mesma peça: troca só o que está sob o ponteiro
    if (soft?.topo === topo) for (const o of group.children.filter((c) => !soft.parts.includes(c))) {
      group.remove(o);
      if (o.geometry !== tube) o.geometry.dispose();
      o.material.dispose();
    } else clear();
    shown = key;

    if (soft?.topo !== topo) {
      if (topo.edges.length) add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(topo.edges.flat()), new THREE.LineBasicMaterial({ color: SOFT })), 11);
      if (topo.corners.length) dots(topo.corners, SOFT, 6, 11);
      soft = { topo, parts: [...group.children] };
    }
    if (face) surface(face.points, HOT, group);
    else if (vertex) dots([vertex.point], HOT, 13, 13);
    else thickEdge(edge.points);
    if (hold) dots([hold], 0xffffff, 10, 14);
    render();
  };

  canvas.addEventListener("pointermove", update);
  canvas.addEventListener("pointerdown", clear);
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("wheel", clear, { passive: true });
  // Reencontra na forma as arestas, cantos e faces guardados num acabamento
  const restore = (id, { edges, corners, faces }) => {
    const mesh = parts.children.find((m) => m.userData.id === id);
    if (!mesh) return [];
    mesh.updateMatrixWorld();
    const topo = topology(mesh);
    const nearest = (refs, candidates) => (refs || []).map((ref) => {
      let best = null, cost = 0.3;
      for (const c of candidates) {
        let value = Math.hypot(...ref.at.map((t, i) => t - c.at[i]));
        if (ref.dir && c.dir) value += (1 - Math.abs(ref.dir.reduce((sum, v, i) => sum + v * c.dir[i], 0))) * 0.5;
        if (value < cost) { best = c; cost = value; }
      }
      return best;
    }).filter(Boolean);
    const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const allFaces = faces?.length ? (mesh.userData.faceGroups || []).map((g) => {
      const points = [];
      for (let i = g.start; i < g.start + g.count; i++) points.push(at(mesh, position, index.getX(i)));
      return faceRef(mesh, { key: g.start, points });
    }) : [];
    return [
      ...nearest(edges, topo.edges.map((points) => edgeRef(mesh, points))),
      ...nearest(corners, topo.corners.map((point) => cornerRef(mesh, point))),
      ...nearest(faces, allFaces),
    ];
  };

  // Onde nasce a seta de ajuste de uma escolha e para onde ela aponta: a média das faces vizinhas
  const arrowFor = (id, ref) => {
    const mesh = parts.children.find((m) => m.userData.id === id);
    if (!mesh) return null;
    mesh.updateMatrixWorld();
    const point = ref.point ? ref.point.clone()
      : ref.points ? middle(ref.points).point
      : ref.face.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(ref.face.length);
    const normals = [];
    for (const i of trianglesNear(mesh, point, 0.02)) {
      const triangle = triangleAt(mesh, i);
      if (triangle.closestPointToPoint(point, new THREE.Vector3()).distanceTo(point) > 0.02) continue;
      const n = triangle.getNormal(new THREE.Vector3());
      if (!normals.some((m) => m.dot(n) > 0.95)) normals.push(n);
    }
    const dir = normals.reduce((sum, n) => sum.add(n), new THREE.Vector3());
    if (dir.lengthSq() < 1e-6) return null;
    return { point: point.toArray(), dir: dir.normalize().toArray() };
  };

  // Onde o furo cairia com o mouse ali. Um ponto de esboço sobre a face vem antes de tudo; depois o ímã
  // puxa para o centro da face, os cantos, o meio das arestas e as próprias arestas; com `free` o ponto fica exatamente sob o mouse
  const SNAP_PX = 12, MARK_PX = 30; // o ponto de esboço foi posto de propósito: puxa de mais longe
  const placeAt = (id, e, free, marks = []) => {
    const mesh = visibleParts().find((m) => m.userData.id === id);
    if (!mesh) return null;
    const r = canvas.getBoundingClientRect();
    mesh.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return null;
    const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    let point = hit.point, snap = null;
    if (!free) {
      const face = facePoints(hit);
      const topo = topology(mesh);
      const edges = edgesOn(mesh, topo, face);
      const distance = (p) => {
        const [x, y] = toScreen(p, r);
        return Math.hypot(x - e.clientX, y - e.clientY);
      };
      // Centro da face plana: o meio do contorno, mesmo que já exista um furo ali
      const spots = [];
      if (face.center === undefined) face.center = center(face.points) && new THREE.Box3().setFromPoints(face.points).getCenter(new THREE.Vector3());
      if (face.center) spots.push([face.center, "centro"]);
      for (const points of edges) {
        const first = points[0], last = points[points.length - 1];
        if (first.distanceTo(last) < 1e-3) continue;
        spots.push([first, "canto"], [last, "canto"], [middle(points).point, "meio da aresta"]);
      }
      let best = MARK_PX;
      for (const p of marks) {
        const d = distance(p);
        if (d < best && nearFace(mesh, face, p, 0.1)) { best = d; point = p; snap = "ponto do esboço"; }
      }
      if (!snap) best = SNAP_PX;
      for (const [p, name] of snap ? [] : spots) {
        const d = distance(p);
        if (d < best) { best = d; point = p; snap = name; }
      }
      if (!snap) {
        let close = SNAP_PX * 0.7;
        for (const points of edges) {
          for (let i = 0; i + 1 < points.length; i += 2) {
            const [ax, ay] = toScreen(points[i], r), [bx, by] = toScreen(points[i + 1], r);
            const length = (bx - ax) ** 2 + (by - ay) ** 2;
            const t = length ? Math.max(0, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / length)) : 0;
            const d = Math.hypot(ax + t * (bx - ax) - e.clientX, ay + t * (by - ay) - e.clientY);
            if (d < close) { close = d; point = points[i].clone().lerp(points[i + 1], t); snap = "aresta"; }
          }
        }
      }
    }
    return { id, point: point.toArray(), normal: normal.toArray(), at: relative(mesh, point), localNormal: localDir(mesh, normal), snap };
  };

  return {
    clear,
    placeAt,
    pickAt,
    sketchAt,
    arrowFor,
    restore,
    setMode(value) {
      mode = value;
      clear();
      empty(marks);
    },
    setMarks(list) {
      empty(marks);
      for (const item of list) {
        if (item.face) surface(item.face, 0x22c55e, marks);
        else if (item.point) dots([item.point], 0x22c55e, 14, 13, marks);
        else thickEdge(item.points, 0x22c55e, marks);
      }
      render();
    },
  };
}
