// Malha de tetraedros para as simulações: uma grade que passa pelas faces planas da peça, com os nós de perto
// da superfície puxados para ela e as células da borda cortadas na superfície. Sem tela.
import { at, bounds, diagonal, makeMesh, normalOf, twins, weld } from "../motor/mesh-core.js";
import { Tree, closestOnTriangle } from "../motor/mesh-edit.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const volumeOf = (p, a, b, c, d) => {
  const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az, vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az, wx = p[d * 3] - ax, wy = p[d * 3 + 1] - ay, wz = p[d * 3 + 2] - az;
  return (ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6;
};

// Superfície de entrada: { p, t, groups:[{start,count}]? } em mm. Cada triângulo ganha o número da face dele
export function surfaceOf({ p, t, groups, strips }) {
  const raw = makeMesh(Float64Array.from(p), Uint32Array.from(t)), faceOf = new Int32Array(raw.t.length / 3).fill(-1);
  (groups || []).forEach((g, i) => { for (let f = g.start / 3; f < (g.start + g.count) / 3; f++) faceOf[f] = i; });
  const m = weld(raw, diagonal(raw) * 1e-6), n = m.t.length / 3, twin = twins(m).twin, areas = new Float64Array(n), normals = [];
  let total = 0, volume = 0;
  for (let f = 0; f < n; f++) {
    const v = normalOf(m, f), l = Math.hypot(...v), [a, b, c] = [0, 1, 2].map((k) => at(m, m.t[f * 3 + k]));
    normals.push(l ? v.map((x) => x / l) : [0, 0, 0]);
    areas[f] = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    total += areas[f];
    volume += dot(a, cross(b, c)) / 6;
  }
  // A solda pode tirar triângulos: a face de cada um vem do triângulo original mais perto
  let face = faceOf;
  if (n !== faceOf.length) {
    const tree = new Tree(raw);
    face = Int32Array.from({ length: n }, (_, f) => faceOf[tree.closest([0, 1, 2].map((k) => (m.p[m.t[f * 3] * 3 + k] + m.p[m.t[f * 3 + 1] * 3 + k] + m.p[m.t[f * 3 + 2] * 3 + k]) / 3)).face]);
  }
  // Tiras de uma parede curva feita de triângulos contam como uma face só
  const count = Math.max(-1, ...face) + 1, area = new Float64Array(count), parent = Array.from({ length: count }, (_, i) => i), root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  face.forEach((g, f) => { if (g >= 0) area[g] += areas[f]; });
  if (strips) for (let i = 0; i < twin.length; i++) {
    if (twin[i] < i) continue;
    const f = Math.floor(i / 3), g = Math.floor(twin[i] / 3), a = face[f], b = face[g];
    if (a < 0 || b < 0 || a === b || Math.max(area[a], area[b]) > total * 0.04) continue;
    if (dot(normals[f], normals[g]) > Math.cos(0.45)) parent[root(a)] = root(b);
  }
  face = face.map((g) => (g < 0 ? g : root(g)));
  return { m, face, normals, areas, twin, total, volume };
}

// Face da peça sob um ponto: { face, normal, point }
export function faceAt(surface, point, normal) {
  const { m } = surface;
  let best = null, score = Infinity;
  for (let f = 0; f < m.t.length / 3; f++) {
    const c = closestOnTriangle(point, at(m, m.t[f * 3]), at(m, m.t[f * 3 + 1]), at(m, m.t[f * 3 + 2])), d = Math.hypot(...sub(c, point)) + (normal ? (1 - dot(surface.normals[f], normal)) * diagonalOf(surface) * 0.02 : 0);
    if (d < score) { score = d; best = { face: surface.face[f], normal: surface.normals[f], point: c, away: Math.hypot(...sub(c, point)) }; }
  }
  return best;
}
const diagonalOf = (s) => (s.diagonal ||= diagonal(s.m));

// Arestas vivas e cantos
function featuresOf({ m, normals, twin }, cell) {
  const count = new Map(), lines = [], cells = new Map(), ends = new Map();
  for (let i = 0; i < twin.length; i++) {
    if (twin[i] >= 0 && twin[i] < i) continue;
    if (twin[i] >= 0 && dot(normals[Math.floor(i / 3)], normals[Math.floor(twin[i] / 3)]) > Math.cos(0.6)) continue;
    const a = m.t[i], b = m.t[i % 3 === 2 ? i - 2 : i + 1];
    lines.push([at(m, a), at(m, b)]);
    for (const [v, w] of [[a, b], [b, a]]) { count.set(v, (count.get(v) || 0) + 1); ends.set(v, [...(ends.get(v) || []), sub(at(m, w), at(m, v))]); }
  }
  const corners = [...count].filter(([v, n]) => { if (n !== 2) return true; const [a, b] = ends.get(v); return -dot(a, b) / (Math.hypot(...a) * Math.hypot(...b)) < 0.8; }).map(([v]) => at(m, v));
  const key = (q) => q.map((v) => Math.floor(v / cell)).join();
  lines.forEach(([a, b], i) => {
    const steps = Math.ceil((Math.hypot(...sub(b, a)) / cell) * 2) + 1;
    for (let s = 0; s <= steps; s++) { const k = key(a.map((v, j) => v + ((b[j] - v) * s) / steps)), list = cells.get(k); if (!list) cells.set(k, [i]); else if (list.at(-1) !== i) list.push(i); }
  });
  const nearest = (q, limit) => {
    let best = null, d = limit;
    const seen = new Set();
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const i of cells.get(key([q[0] + x * cell, q[1] + y * cell, q[2] + z * cell])) || []) {
      if (seen.has(i)) continue;
      seen.add(i);
      const [a, b] = lines[i], u = sub(b, a), t = Math.min(1, Math.max(0, dot(sub(q, a), u) / (dot(u, u) || 1))), c = a.map((v, k) => v + u[k] * t), l = Math.hypot(...sub(c, q));
      if (l < d) { d = l; best = c; }
    }
    return best;
  };
  return { corners, nearest };
}

// Tetraedros de 4 nós: { p, tets, volume }. `size`: lado das células, em mm
export function tetrahedra(surface, size, progress = () => {}) {
  const { m, areas, normals } = surface, tree = new Tree(m), [low, high] = bounds(m), eps = diagonalOf(surface) * 1e-7;
  // Linhas da grade: passam pelas faces planas alinhadas aos eixos
  const lines = [0, 1, 2].map((k) => {
    const planes = new Map();
    for (let f = 0; f < areas.length; f++) if (Math.abs(normals[f][k]) > 0.99999) { const v = Math.round(at(m, m.t[f * 3])[k] / eps / 100) * eps * 100; planes.set(v, (planes.get(v) || 0) + areas[f]); }
    const chosen = [low[k], high[k]];
    for (const [v, a] of [...planes].sort((x, y) => y[1] - x[1])) if (a > size * size * 0.5 && chosen.every((c) => Math.abs(c - v) > size * 0.3)) chosen.push(v);
    chosen.sort((a, b) => a - b);
    const out = [chosen[0]];
    for (let i = 1; i < chosen.length; i++) { const from = chosen[i - 1], n = Math.max(1, Math.round((chosen[i] - from) / size)); for (let j = 1; j <= n; j++) out.push(j === n ? chosen[i] : from + ((chosen[i] - from) * j) / n); }
    return out;
  });
  const [X, Y, Z] = lines, nx = X.length, ny = Y.length, nz = Z.length, id = (i, j, k) => (k * ny + j) * nx + i, total = nx * ny * nz;
  if (total > 900000) throw new Error("malha fina demais para esta peça");
  const p = new Float64Array(total * 3), room = new Float64Array(total), gap = (L, i) => Math.min(i ? L[i] - L[i - 1] : Infinity, i < L.length - 1 ? L[i + 1] - L[i] : Infinity);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = id(i, j, k); p.set([X[i], Y[j], Z[k]], v * 3); room[v] = Math.min(gap(X, i), gap(Y, j), gap(Z, k)); }
  // Seis tetraedros por célula, espelhados de uma para a outra
  const WAYS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], cellTets = (i, j, k, visit) => {
    const flip = [i & 1, j & 1, k & 1];
    for (const way of WAYS) {
      const c = [0, 0, 0], v = [];
      const node = () => id(i + (flip[0] ? 1 - c[0] : c[0]), j + (flip[1] ? 1 - c[1] : c[1]), k + (flip[2] ? 1 - c[2] : c[2]));
      v.push(node());
      for (const a of way) { c[a] = 1; v.push(node()); }
      visit(v[0], v[1], v[2], v[3]);
    }
  };
  const closed = (q) => !!tree.closest(q, eps * 20) || tree.inside(q), q3 = (v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
  // 0: fora, 1: dentro, 2: na superfície
  const state = new Uint8Array(total), near = [];
  for (let v = 0; v < total; v++) {
    const q = q3(v), hit = tree.closest(q, room[v] * 0.45);
    if (hit && hit.distance < eps * 20) state[v] = 2;
    if (hit) near.push([v, hit.point, hit.distance]);
    if (!state[v]) state[v] = tree.inside(q) ? 1 : 0;
    if (!(v & 1023)) progress((v / total) * 0.6);
  }
  // Puxar para a superfície: cantos primeiro, depois arestas vivas, depois as faces
  const sharp = featuresOf(surface, size), sign = new Map(), tetsAt = (v) => {
    const i = v % nx, j = Math.floor(v / nx) % ny, k = Math.floor(v / nx / ny), list = [];
    for (let c = Math.max(0, k - 1); c <= Math.min(nz - 2, k); c++) for (let b = Math.max(0, j - 1); b <= Math.min(ny - 2, j); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 2, i); a++) cellTets(a, b, c, (...t) => { if (t.includes(v)) list.push(t); });
    return list;
  };
  const pull = (v, to) => {
    const old = q3(v), around = tetsAt(v), before = around.map((t) => volumeOf(p, ...t));
    p.set(to, v * 3);
    // O tetraedro não pode virar do avesso nem ficar achatado
    if (around.every((t, i) => { const s = `${t}`, first = sign.get(s) ?? before[i]; sign.set(s, first); return volumeOf(p, ...t) / first > 0.12; })) { state[v] = 2; return true; }
    p.set(old, v * 3);
    return false;
  };
  const done = new Set(), byNode = new Map(near.map((n) => [n[0], n]));
  const axis = (L, x) => { let a = 0, b = L.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (L[c] <= x) a = c; else b = c; } return x - L[a] < L[b] - x ? a : b; };
  for (const c of sharp.corners) { const v = id(axis(X, c[0]), axis(Y, c[1]), axis(Z, c[2])); if (!done.has(v) && Math.hypot(...sub(q3(v), c)) < room[v] * 0.6 && (Math.hypot(...sub(q3(v), c)) < eps * 20 || pull(v, c))) done.add(v); }
  for (const [v] of near) { if (done.has(v)) continue; const c = sharp.nearest(q3(v), room[v] * 0.42); if (c && (Math.hypot(...sub(q3(v), c)) < eps * 20 || pull(v, c))) done.add(v); }
  for (const [v, c, d] of near.sort((a, b) => a[2] - b[2])) if (!done.has(v) && d >= eps * 20 && d < room[v] * 0.38) pull(v, c);
  progress(0.7);
  // Cortes nas arestas que saem da peça
  const points = Array.from(p), cuts = new Map(), extra = [];
  const cutOf = (a, b) => {
    const key = a * total + b;
    if (cuts.has(key)) return cuts.get(key);
    const from = q3(a), to = q3(b), way = sub(to, from), length = Math.hypot(...way);
    let t;
    if (state[a] === 1) { const hit = tree.crossings(from, way.map((v) => v / length), length * (1 + 1e-9))[0]; t = hit === undefined ? 1 : hit / length; }
    else {
      const on = (s) => closed(from.map((v, k) => v + way[k] * s));
      t = 0;
      if (on(0.08)) { let lo = 0.08, hi = 1; for (const s of [0.3, 0.55, 0.8]) if (on(s)) lo = s; else { hi = s; break; } for (let i = 0; i < 9; i++) { const c = (lo + hi) / 2; if (on(c)) lo = c; else hi = c; } t = lo; }
    }
    let v = a;
    if (t > 0.05) { t = Math.min(t, 0.985); v = points.length / 3; points.push(...from.map((x, k) => x + way[k] * t)); extra.push(v); }
    cuts.set(key, v);
    return v;
  };
  const tets = [], onSkin = (v) => v >= total || state[v] === 2;
  const add = (a, b, c, d, check) => {
    if (a === b || a === c || a === d || b === c || b === d || c === d) return;
    const vol = volumeOf(points, a, b, c, d), edges = [[a, b], [a, c], [a, d], [b, c], [b, d], [c, d]].map(([x, y]) => Math.hypot(points[x * 3] - points[y * 3], points[x * 3 + 1] - points[y * 3 + 1], points[x * 3 + 2] - points[y * 3 + 2])), long = Math.max(...edges);
    if (Math.abs(vol) < 0.0006 * long ** 3) return;
    if (check && onSkin(a) && onSkin(b) && onSkin(c) && onSkin(d) && !tree.inside([0, 1, 2].map((k) => (points[a * 3 + k] + points[b * 3 + k] + points[c * 3 + k] + points[d * 3 + k]) / 4))) return;
    if (vol > 0) tets.push(a, b, c, d); else tets.push(a, c, b, d);
  };
  // Prisma abc–def em três tetraedros; a diagonal de cada lado sai do nó de menor número
  const prism = (a, b, c, d, e, f) => {
    const v = [a, b, c, d, e, f], s = v.indexOf(Math.min(...v)), [A, B, C, D, E, F] = [[0, 1, 2, 3, 4, 5], [1, 2, 0, 4, 5, 3], [2, 0, 1, 5, 3, 4], [3, 5, 4, 0, 2, 1], [4, 3, 5, 1, 0, 2], [5, 4, 3, 2, 1, 0]][s].map((i) => v[i]);
    if (Math.min(B, F) < Math.min(C, E)) { add(A, B, C, F, true); add(A, B, F, E, true); add(A, E, F, D, true); }
    else { add(A, B, C, E, true); add(A, E, C, F, true); add(A, E, F, D, true); }
  };
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) cellTets(i, j, k, (...t) => {
      const In = t.filter((v) => state[v]), out = t.filter((v) => !state[v]);
      if (!In.length) return;
      if (!out.length) return add(...t, true);
      if (In.length === 1) add(In[0], ...out.map((o) => cutOf(In[0], o)), true);
      else if (In.length === 2) prism(In[0], cutOf(In[0], out[0]), cutOf(In[0], out[1]), In[1], cutOf(In[1], out[0]), cutOf(In[1], out[1]));
      else prism(In[0], In[1], In[2], ...In.map((v) => cutOf(v, out[0])));
    });
    progress(0.7 + (0.3 * (k + 1)) / (nz - 1));
  }
  // Só os nós usados
  const map = new Map(), used = [], out = new Uint32Array(tets.length);
  for (let i = 0; i < tets.length; i++) { let v = map.get(tets[i]); if (v === undefined) { v = used.length / 3; map.set(tets[i], v); used.push(points[tets[i] * 3], points[tets[i] * 3 + 1], points[tets[i] * 3 + 2]); } out[i] = v; }
  const pts = Float64Array.from(used);
  smooth(pts, out);
  let volume = 0;
  for (let i = 0; i < out.length; i += 4) volume += volumeOf(pts, out[i], out[i + 1], out[i + 2], out[i + 3]);
  return { p: pts, tets: out, volume };
}

const FACES = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];
// Faces de fora da malha: triângulos com a frente para fora, e o tetraedro de cada um
export function skinOf(tets) {
  const seen = new Map(), n = tets.reduce((a, b) => Math.max(a, b), 0) + 1;
  for (let e = 0; e < tets.length; e += 4) for (const f of FACES) {
    const v = f.map((k) => tets[e + k]), s = [...v].sort((a, b) => a - b), key = (s[0] * n + s[1]) * 4194304 + s[2];
    if (seen.has(key)) seen.set(key, null); else seen.set(key, [v, e / 4]);
  }
  return [...seen.values()].filter(Boolean);
}
// Nós de dentro vão para o meio dos vizinhos quando isso melhora o pior tetraedro em volta
function smooth(p, tets) {
  const n = p.length / 3, fixed = new Uint8Array(n), around = Array.from({ length: n }, () => []);
  for (const [v] of skinOf(tets)) for (const i of v) fixed[i] = 1;
  for (let e = 0; e < tets.length; e += 4) for (let k = 0; k < 4; k++) around[tets[e + k]].push(e);
  const quality = (e) => { let l = 0; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) for (let k = 0; k < 3; k++) l += (p[tets[e + a] * 3 + k] - p[tets[e + b] * 3 + k]) ** 2; return volumeOf(p, tets[e], tets[e + 1], tets[e + 2], tets[e + 3]) / (l / 6) ** 1.5; };
  for (let round = 0; round < 3; round++) for (let v = 0; v < n; v++) {
    if (fixed[v]) continue;
    const worst = Math.min(...around[v].map(quality));
    if (worst > 0.06) continue;
    const near = new Set(around[v].flatMap((e) => [tets[e], tets[e + 1], tets[e + 2], tets[e + 3]])), old = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]], to = [0, 0, 0];
    near.delete(v);
    for (const w of near) for (let k = 0; k < 3; k++) to[k] += p[w * 3 + k] / near.size;
    let good = false;
    for (const t of [1, 0.5, 0.25]) { for (let k = 0; k < 3; k++) p[v * 3 + k] = old[k] + (to[k] - old[k]) * t; if (Math.min(...around[v].map(quality)) > worst * 1.05) { good = true; break; } }
    if (!good) p.set(old, v * 3);
  }
}

// Malha de 10 nós pronta para o cálculo. `parts`: peças de origem ({ p, t }), para o material de cada elemento
export function buildMesh(surface, size, parts = [], progress) {
  const { p, tets, volume } = tetrahedra(surface, size, progress), corners = p.length / 3, points = Array.from(p), middle = new Map(), count = tets.length / 4, e10 = new Uint32Array(count * 10);
  const mid = (a, b) => { const key = a < b ? a * corners + b : b * corners + a; let v = middle.get(key); if (v === undefined) { v = points.length / 3; middle.set(key, v); for (let k = 0; k < 3; k++) points.push((p[a * 3 + k] + p[b * 3 + k]) / 2); } return v; };
  for (let e = 0; e < count; e++) {
    const [a, b, c, d] = tets.subarray(e * 4, e * 4 + 4);
    e10.set([a, b, c, d, mid(a, b), mid(b, c), mid(a, c), mid(a, d), mid(b, d), mid(c, d)], e * 10);
  }
  const all = Float64Array.from(points), part = new Uint16Array(count);
  if (parts.length > 1) {
    const trees = parts.map((x) => { const raw = makeMesh(Float64Array.from(x.p), Uint32Array.from(x.t)), m = weld(raw, diagonal(raw) * 1e-6); return { tree: new Tree(m), box: bounds(m) }; });
    for (let e = 0; e < count; e++) {
      const q = [0, 1, 2].map((k) => (p[tets[e * 4] * 3 + k] + p[tets[e * 4 + 1] * 3 + k] + p[tets[e * 4 + 2] * 3 + k] + p[tets[e * 4 + 3] * 3 + k]) / 4);
      let hit = trees.findIndex(({ tree, box }) => q.every((v, k) => v >= box[0][k] && v <= box[1][k]) && tree.inside(q));
      if (hit < 0) { let d = Infinity; trees.forEach(({ tree }, i) => { const c = tree.closest(q, d); if (c && c.distance < d) { d = c.distance; hit = i; } }); }
      part[e] = Math.max(0, hit);
    }
  }
  // Superfície da malha e a face da peça de cada pedaço dela
  const tree = new Tree(surface.m), skin = [], face = [];
  for (const [[a, b, c]] of skinOf(tets)) {
    const q = [0, 1, 2].map((k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3), hit = tree.closest(q, size);
    if (!hit || hit.distance > size * 0.6) continue;
    skin.push(a, b, c, mid(a, b), mid(b, c), mid(a, c));
    face.push(surface.face[hit.face]);
  }
  // Pedaços soltos uns dos outros
  const parent = Uint32Array.from({ length: corners }, (_, i) => i), root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let e = 0; e < tets.length; e += 4) for (let k = 1; k < 4; k++) parent[root(tets[e + k])] = root(tets[e]);
  const size0 = new Map(), body = new Int32Array(count);
  for (let e = 0; e < count; e++) { const r = root(tets[e * 4]); if (!size0.has(r)) size0.set(r, size0.size); body[e] = size0.get(r); }
  return { p: all, n: all.length / 3, corners, e: e10, count, part, skin: Uint32Array.from(skin), face: Int32Array.from(face), volume, bodies: size0.size, body };
}
