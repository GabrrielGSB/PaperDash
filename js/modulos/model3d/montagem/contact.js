// Contato entre peças: diz se duas malhas se atravessam. Encostar não conta (há uma folga de projeto).
import * as THREE from "../../../../vendor/three/three.module.js";
import { at, diagonal, makeMesh, normalOf, weld } from "../motor/mesh-core.js";
import { Tree } from "../motor/mesh-edit.js";
import { between, solve } from "./joints-solve.js";

const SLACK = 0.06; // mm: um pouco acima do erro dos triângulos da tela
const trees = new WeakMap(); // geometria da cena → { mesh, tree, box }

export function solidOf(geometry) {
  let solid = trees.get(geometry);
  if (!solid) {
    const raw = makeMesh(geometry.attributes.position.array, geometry.index.array), mesh = weld(raw, diagonal(raw) * 1e-6);
    solid = { mesh, tree: new Tree(mesh) };
    const box = new THREE.Box3();
    for (let i = 0; i < mesh.p.length; i += 3) box.expandByPoint(new THREE.Vector3(mesh.p[i], mesh.p[i + 1], mesh.p[i + 2]));
    solid.box = box;
    // Pontos bem de dentro: acusam peças iguais no mesmo lugar, em que nenhuma aresta atravessa a outra
    solid.core = [];
    for (let i = 0, step = Math.max(1, Math.floor(mesh.t.length / 3 / 12)); i < mesh.t.length / 3; i += step) {
      const n = normalOf(mesh, i), l = Math.hypot(...n), c = [0, 1, 2].map((k) => (at(mesh, mesh.t[i * 3])[k] + at(mesh, mesh.t[i * 3 + 1])[k] + at(mesh, mesh.t[i * 3 + 2])[k]) / 3);
      if (!l) continue;
      const way = n.map((v) => -v / l), { first } = solid.tree.cast(c.map((v, k) => v + way[k] * 1e-4), way);
      if (Number.isFinite(first)) solid.core.push(c.map((v, k) => v + way[k] * first / 2));
    }
    trees.set(geometry, solid);
  }
  return solid;
}
const matrixOf = (f) => new THREE.Matrix4().compose(new THREE.Vector3(...f.position),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(THREE.MathUtils.degToRad))), new THREE.Vector3(1, 1, 1));

// A atravessa B? Compara os triângulos de A, levados para o sistema de B, com a árvore de B
function pierces(a, b, toB, slack) {
  const { p, t } = a.mesh, moved = new Float64Array(p.length), v = new THREE.Vector3(), flat = b.box.clone().expandByScalar(-slack);
  if (flat.isEmpty()) return false;
  for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(toB); moved[i] = v.x; moved[i + 1] = v.y; moved[i + 2] = v.z; }
  const at = (i) => [moved[i * 3], moved[i * 3 + 1], moved[i * 3 + 2]], within = (q) => q[0] > flat.min.x && q[0] < flat.max.x && q[1] > flat.min.y && q[1] < flat.max.y && q[2] > flat.min.z && q[2] < flat.max.z;
  const deep = (q) => within(q) && b.tree.inside(q) && b.tree.closest(q).distance > slack;
  if (a.core.some((q) => deep(v.set(...q).applyMatrix4(toB).toArray()))) return true;
  const step = Math.max(1, Math.floor(t.length / 3 / 1500));
  for (let f = 0; f < t.length; f += 3 * step) {
    const [x, y, z] = [at(t[f]), at(t[f + 1]), at(t[f + 2])];
    if (deep(x.map((c, i) => (c + y[i] + z[i]) / 3)) || deep(x.map((c, i) => (c + y[i]) / 2))) return true;
  }
  // Arestas que entram por uma face e seguem adiante
  const seen = new Set(), n = p.length / 3;
  for (let i = 0; i < t.length; i++) {
    const from = t[i], to = t[i % 3 === 2 ? i - 2 : i + 1], key = from < to ? from * n + to : to * n + from;
    if (seen.has(key)) continue;
    seen.add(key);
    const q = at(from), r = at(to), d = r.map((c, k) => c - q[k]), length = Math.hypot(...d);
    if (length < slack * 2 || [0, 1, 2].some((k) => Math.max(q[k], r[k]) < flat.min.getComponent(k) || Math.min(q[k], r[k]) > flat.max.getComponent(k))) continue;
    // Meio de cada trecho entre duas travessias: se está dentro e longe da pele, atravessou
    const hits = b.tree.crossings(q, d.map((c) => c / length), length);
    if (!hits.length) continue;
    const stops = [0, ...hits, length];
    for (let k = 1; k < stops.length; k++) if (deep(q.map((c, j) => c + (d[j] / length) * (stops[k] + stops[k - 1]) / 2))) return true;
  }
  return false;
}

export function collide(fa, ga, fb, gb, slack = SLACK) {
  const a = solidOf(ga), b = solidOf(gb), ma = matrixOf(fa), mb = matrixOf(fb);
  if (!a.box.clone().applyMatrix4(ma).intersectsBox(b.box.clone().applyMatrix4(mb))) return false;
  return pierces(a, b, mb.clone().invert().multiply(ma), slack) || pierces(b, a, ma.clone().invert().multiply(mb), slack);
}

// Pares de peças dos conjuntos de contato ligados
export const pairsOf = (joints) => {
  const out = new Map();
  for (const c of joints.filter((j) => j.type === "contact" && !j.off)) c.parts.forEach((a, i) => c.parts.slice(i + 1).forEach((b) => out.set([a, b].sort().join("|"), [a, b])));
  return [...out.values()];
};
// `geometry(id)`: a geometria da peça na cena, ou null
export function touching(state, geometry, pairs = pairsOf(state.joints || []), slack = SLACK) {
  const byId = new Map(state.features.map((f) => [f.id, f]));
  return pairs.filter(([a, b]) => {
    const fa = byId.get(a), fb = byId.get(b), ga = fa && geometry(a), gb = fb && geometry(b);
    return ga && gb && collide(fa, ga, fb, gb, slack);
  });
}

// O movimento de `before` para `after` para no primeiro contato. Devolve o estado final, ou null se nada bateu
export function stopAtContact(before, after, geometry) {
  const pairs = pairsOf(after.joints || []);
  if (!pairs.length) return null;
  // Pares que já se atravessavam não prendem ninguém
  const clear = pairs.filter((pair) => !touching(before, geometry, [pair]).length);
  if (!clear.length) return null;
  const state = (t) => { const s = between(before, after, t); solve(s); return s; };
  const old = new Map(before.features.map((f) => [f.id, f]));
  const travel = Math.max(0, ...after.features.map((f) => { const w = old.get(f.id); return w ? Math.hypot(...f.position.map((v, i) => v - w.position[i])) + Math.max(...f.rotation.map((v, i) => Math.abs(v - w.rotation[i]))) * 0.5 : 0; }));
  if (!travel) return null;
  const steps = Math.min(60, Math.max(8, Math.ceil(travel / 2)));
  let free = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!touching(state(t), geometry, clear).length) { free = t; continue; }
    // A folga serve para o repouso não contar; o ponto de parada é o do encosto justo
    let low = free, high = t;
    const fine = clear.filter((pair) => !touching(state(low), geometry, [pair], 0.002).length);
    const hit = (s) => touching(s, geometry, clear).length || touching(s, geometry, fine, 0.002).length;
    for (let k = 0; k < 12; k++) { const mid = (low + high) / 2; if (hit(state(mid))) high = mid; else low = mid; }
    return state(low);
  }
  return null;
}
