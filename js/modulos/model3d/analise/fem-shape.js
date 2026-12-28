// Otimização de forma: a peça vira cubinhos, e o cálculo tira material de onde ele menos ajuda até sobrar a
// fração pedida. O resultado sai como superfície fechada. Sem tela.
import { at, bounds, diagonal, makeMesh, pick, twins, weld } from "../motor/mesh-core.js";
import { Tree } from "../motor/mesh-edit.js";
import { conjugate, holding, matrix, multiply, patternOf, preconditioner } from "./fem.js";

// Rigidez de um cubo de lados a, b, c com E = 1
function cube([a, b, c], nu) {
  const k = new Float64Array(576), lam = nu / ((1 + nu) * (1 - 2 * nu)), mu = 1 / (2 * (1 + nu)), q = 1 / Math.sqrt(3);
  for (const x of [-q, q]) for (const y of [-q, q]) for (const z of [-q, q]) {
    const g = [];
    for (let i = 0; i < 8; i++) { const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]; g.push([(s[0] * (1 + s[1] * y) * (1 + s[2] * z)) / 4 / a, (s[1] * (1 + s[0] * x) * (1 + s[2] * z)) / 4 / b, (s[2] * (1 + s[0] * x) * (1 + s[1] * y)) / 4 / c]); }
    const w = (a * b * c) / 8;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const d = mu * (g[i][0] * g[j][0] + g[i][1] * g[j][1] + g[i][2] * g[j][2]); for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) k[(i * 3 + r) * 24 + j * 3 + s] += w * (lam * g[i][r] * g[j][s] + mu * g[i][s] * g[j][r] + (r === s ? d : 0)); }
  }
  return k;
}

// supports: [{ faces, slide }], loads: [{ faces, force | pressure }], keep: fração do volume que fica
export function optimise(surface, material, { supports, loads, gravity, keep = 0.4, cells = 9000, rounds = 45, progress = () => {} }) {
  const { m, face, normals } = surface, tree = new Tree(m), [low, high] = bounds(m), size = high.map((v, k) => v - low[k]), h = Math.cbrt(surface.volume / cells), n = size.map((v) => Math.max(2, Math.round(v / h))), s = size.map((v, k) => v / n[k]), [nx, ny, nz] = n;
  const cell = (i, j, k) => (k * ny + j) * nx + i, all = nx * ny * nz, number = new Int32Array(all).fill(-1), middles = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = [low[0] + (i + 0.5) * s[0], low[1] + (j + 0.5) * s[1], low[2] + (k + 0.5) * s[2]]; if (tree.inside(q)) { number[cell(i, j, k)] = middles.length; middles.push([i, j, k]); } }
  const count = middles.length;
  if (count < 200) throw new Error("a peça é fina demais para esta qualidade");
  const nodes = new Map(), e = new Uint32Array(count * 8), p = [], node = (i, j, k) => { const key = (k * (ny + 1) + j) * (nx + 1) + i; let v = nodes.get(key); if (v === undefined) { v = p.length / 3; nodes.set(key, v); p.push(low[0] + i * s[0], low[1] + j * s[1], low[2] + k * s[2]); } return v; };
  middles.forEach(([i, j, k], c) => { for (let v = 0; v < 8; v++) e[c * 8 + v] = node(i + (v & 1), j + ((v >> 1) & 1), k + (v >> 2)); });
  const mesh = { n: p.length / 3, p: Float64Array.from(p), e, count, per: 8 }, pattern = patternOf(mesh), H = Math.max(...s);
  // Nós encostados numa face da peça
  const close = (faces) => {
    const list = [];
    face.forEach((g, f) => { if (faces.includes(g)) list.push(f); });
    const part = new Tree(pick(m, list)), out = [];
    for (let v = 0; v < mesh.n; v++) { const hit = part.closest([p[v * 3], p[v * 3 + 1], p[v * 3 + 2]], H * 0.8); if (hit) out.push([v, normals[list[hit.face]]]); }
    if (!out.length) throw new Error("uma das faces escolhidas ficou menor que os cubos do cálculo: use uma qualidade maior");
    return out;
  };
  const held = new Map(), solid = new Uint8Array(count), marked = new Set(), f = new Float64Array(mesh.n * 3);
  for (const x of supports) for (const [v, d] of close(x.faces)) { marked.add(v); if (!x.slide) held.set(v, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]); else if (!held.has(v)) held.set(v, [d]); }
  for (const x of loads) {
    const list = close(x.faces);
    let area = 0;
    face.forEach((g, i) => { if (x.faces.includes(g)) area += surface.areas[i]; });
    for (const [v, d] of list) { marked.add(v); const w = x.force || d.map((c) => -c * x.pressure * area); for (let k = 0; k < 3; k++) f[v * 3 + k] += w[k] / list.length; }
  }
  // Em volta de apoios e cargas o material fica
  for (let c = 0; c < count; c++) for (let v = 0; v < 8; v++) if (marked.has(e[c * 8 + v])) solid[c] = 1;
  const fixed = solid.reduce((a, b) => a + b, 0), hold = holding(held), k0 = cube(s, material.nu), K = matrix(pattern, 3), rho = new Float64Array(count).fill(keep), power = 3, least = 1e-5;
  if (fixed > keep * count * 0.95) throw new Error("os apoios e as cargas já ocupam a parte do volume que deveria sobrar: aumente a fração ou diminua as faces");
  // Vizinhos para suavizar
  const near = middles.map(([i, j, k]) => { const list = []; for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b, z = k + c, w = 1.8 - Math.hypot(a, b, c); if (w > 0 && x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && number[cell(x, y, z)] >= 0) list.push(number[cell(x, y, z)], w); } return list; });
  for (let c = 0; c < count; c++) if (solid[c]) rho[c] = 1;
  let u = new Float64Array(mesh.n * 3), first = 0, last = 0, change = 1;
  const weight = material.rho * s[0] * s[1] * s[2], ue = new Float64Array(24);
  for (let round = 0; round < rounds; round++) {
    K.val.fill(0);
    for (let c = 0; c < count; c++) { const E = material.E * (least + (1 - least) * rho[c] ** power); for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { const o = pattern.where[c * 64 + a * 8 + b] * 9; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) K.val[o + r * 3 + q] += E * k0[(a * 3 + r) * 24 + b * 3 + q]; } }
    const load = Float64Array.from(f);
    if (gravity) for (let c = 0; c < count; c++) for (let a = 0; a < 8; a++) for (let k = 0; k < 3; k++) load[e[c * 8 + a] * 3 + k] += (weight * rho[c] * gravity[k]) / 8;
    const out = conjugate({ apply: (x, y) => multiply(K, x, y), prepare: preconditioner(K, mesh.p, hold), hold, b: load, x: u, tolerance: 1e-3, limit: 1500 });
    if (out.error > 0.05) throw new Error("os apoios não seguram a peça em todas as direções");
    u = out.x;
    const slope = new Float64Array(count);
    let work = 0;
    for (let c = 0; c < count; c++) {
      for (let a = 0; a < 8; a++) for (let k = 0; k < 3; k++) ue[a * 3 + k] = u[e[c * 8 + a] * 3 + k];
      let q = 0;
      for (let a = 0; a < 24; a++) { let t = 0; for (let b = 0; b < 24; b++) t += k0[a * 24 + b] * ue[b]; q += t * ue[a]; }
      work += material.E * (least + (1 - least) * rho[c] ** power) * q;
      slope[c] = power * (1 - least) * rho[c] ** (power - 1) * material.E * q;
    }
    if (!round) first = work;
    last = work;
    const smooth = new Float64Array(count);
    for (let c = 0; c < count; c++) { const l = near[c]; let a = 0, w = 0; for (let i = 0; i < l.length; i += 2) { a += l[i + 1] * rho[l[i]] * slope[l[i]]; w += l[i + 1]; } smooth[c] = a / w / Math.max(0.001, rho[c]); }
    let a = 0, b = Math.max(...smooth) * 100 || 1;
    const next = new Float64Array(count);
    for (let i = 0; i < 70; i++) {
      const l = (a + b) / 2;
      let v = 0;
      for (let c = 0; c < count; c++) { next[c] = solid[c] ? 1 : Math.max(0.001, rho[c] - 0.2, Math.min(1, rho[c] + 0.2, rho[c] * Math.sqrt(smooth[c] / l))); v += next[c]; }
      if (v > keep * count) a = l; else b = l;
    }
    change = 0;
    for (let c = 0; c < count; c++) { change = Math.max(change, Math.abs(next[c] - rho[c])); rho[c] = next[c]; }
    progress((round + 1) / rounds);
    if (change < 0.02) break;
  }
  return { ...skinOfDensity({ surface, tree, low, s, n, number, rho, keep, H }), first, last, cells: count };
}

// Superfície onde a densidade passa do nível que dá o volume pedido, sem sair da peça original
function skinOfDensity({ surface, tree, low, s, n, number, rho, keep, H }) {
  const [nx, ny, nz] = n, X = nx + 3, Y = ny + 3, Z = nz + 3, id = (i, j, k) => ((k + 1) * Y + j + 1) * X + i + 1, total = X * Y * Z, dens = new Float64Array(total).fill(-1), place = (i, j, k) => [low[0] + i * s[0], low[1] + j * s[1], low[2] + k * s[2]];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    let sum = 0, many = 0;
    for (let v = 0; v < 8; v++) { const a = i - (v & 1), b = j - ((v >> 1) & 1), c = k - (v >> 2); if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue; const x = number[(c * ny + b) * nx + a]; if (x >= 0) { sum += rho[x]; many++; } }
    if (many) dens[id(i, j, k)] = sum / many;
  }
  // Uma camada para fora, para a superfície da peça cortar a densidade e não o contrário
  for (let pass = 0; pass < 2; pass++) { const old = dens.slice(); for (let k = -1; k <= nz + 1; k++) for (let j = -1; j <= ny + 1; j++) for (let i = -1; i <= nx + 1; i++) { const v = id(i, j, k); if (old[v] >= 0) continue; let sum = 0, many = 0; for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b, z = k + c; if (x < -1 || y < -1 || z < -1 || x > nx + 1 || y > ny + 1 || z > nz + 1) continue; const o = old[id(x, y, z)]; if (o >= 0) { sum += o; many++; } } if (many) dens[v] = sum / many; } }
  const wall = new Float64Array(total), points = new Array(total);
  for (let k = -1; k <= nz + 1; k++) for (let j = -1; j <= ny + 1; j++) for (let i = -1; i <= nx + 1; i++) { const v = id(i, j, k), q = place(i, j, k), hit = tree.closest(q, H * 3); points[v] = q; const d = hit ? hit.distance : H * 3; wall[v] = ((d < H * 1e-6 ? -1e-4 : tree.inside(q) ? d : -d) / H) * 0.8; }
  const inside = [...dens.keys()].filter((v) => wall[v] > 0).map((v) => dens[v]).sort((a, b) => b - a), level = Math.min(0.7, Math.max(0.1, inside[Math.min(inside.length - 1, Math.floor(keep * inside.length))])), value = Float64Array.from({ length: total }, (_, v) => Math.min(dens[v] - level, wall[v]) || 1e-9);
  const p = [], t = [], made = new Map(), bound = [];
  const cut = (a, b) => { const key = a < b ? a * total + b : b * total + a; let v = made.get(key); if (v === undefined) { const k = Math.min(0.97, Math.max(0.03, value[a] / (value[a] - value[b]))); v = p.length / 3; made.set(key, v); for (let c = 0; c < 3; c++) p.push(points[a][c] + (points[b][c] - points[a][c]) * k); bound.push(wall[a] + (wall[b] - wall[a]) * k < dens[a] + (dens[b] - dens[a]) * k - level + 0.02); } return v; };
  const tri = (a, b, c, from) => { const A = p.slice(a * 3, a * 3 + 3), B = p.slice(b * 3, b * 3 + 3), C = p.slice(c * 3, c * 3 + 3), u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]), q = from.map((v, k) => v - A[k]); (u[1] * w[2] - u[2] * w[1]) * q[0] + (u[2] * w[0] - u[0] * w[2]) * q[1] + (u[0] * w[1] - u[1] * w[0]) * q[2] < 0 ? t.push(a, b, c) : t.push(a, c, b); };
  const WAYS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (let k = -1; k <= nz; k++) for (let j = -1; j <= ny; j++) for (let i = -1; i <= nx; i++) for (const way of WAYS) {
    const flip = [i & 1, j & 1, k & 1], c = [0, 0, 0], at0 = () => id(i + (flip[0] ? 1 - c[0] : c[0]), j + (flip[1] ? 1 - c[1] : c[1]), k + (flip[2] ? 1 - c[2] : c[2])), v = [at0()];
    for (const a of way) { c[a] = 1; v.push(at0()); }
    const In = v.filter((x) => value[x] > 0), out = v.filter((x) => value[x] <= 0);
    if (!In.length || !out.length) continue;
    if (In.length === 1) tri(...out.map((o) => cut(In[0], o)), points[In[0]]);
    else if (out.length === 1) { const q = out[0], w = points[q], c3 = In.map((o) => cut(o, q)), back = p.slice(c3[0] * 3, c3[0] * 3 + 3).map((x, a) => 2 * x - w[a]); tri(...c3, back); }
    else { const a = cut(In[0], out[0]), b = cut(In[0], out[1]), d = cut(In[1], out[1]), e = cut(In[1], out[0]), mid = points[In[0]].map((x, q) => (x + points[In[1]][q]) / 2); tri(a, b, d, mid); tri(a, d, e, mid); }
  }
  if (!t.length) throw new Error("não sobrou material: aumente a fração do volume");
  // O que é parede da peça original encosta nela; o resto é alisado
  const P = Float64Array.from(p), near = Array.from({ length: P.length / 3 }, () => new Set());
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { near[t[i + k]].add(t[i + ((k + 1) % 3)]); near[t[i + ((k + 1) % 3)]].add(t[i + k]); }
  bound.forEach((b, v) => { if (!b) return; const hit = tree.closest([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], H); if (hit) P.set(hit.point, v * 3); });
  // Beirada: onde a parede original encontra um corte novo. Alisa ao longo dela mesma, sem sair da parede
  const rim = bound.map((b, v) => b && [...near[v]].some((w) => !bound[w])), along = near.map((l, v) => (rim[v] ? [...l].filter((w) => rim[w]) : null));
  for (let pass = 0; pass < 40; pass++) { const k = pass & 1 ? -0.53 : 0.5, old = P.slice(); for (let v = 0; v < near.length; v++) { if (rim[v] && along[v].length > 1) { for (let c = 0; c < 3; c++) { let m = 0; for (const w of along[v]) m += old[w * 3 + c]; P[v * 3 + c] += k * (m / along[v].length - old[v * 3 + c]); } if (pass % 4 === 3) { const hit = tree.closest([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], H); if (hit) P.set(hit.point, v * 3); } } if (bound[v]) continue; for (let c = 0; c < 3; c++) { let m = 0; for (const w of near[v]) m += old[w * 3 + c]; P[v * 3 + c] += k * (m / near[v].size - old[v * 3 + c]); } } }
  // Pedaços soltos que não carregam nada saem
  let mesh = weld(makeMesh(P, Uint32Array.from(t)), H * 1e-4);
  const twin = twins(mesh).twin, group = new Int32Array(mesh.t.length / 3).fill(-1), volumes = [];
  for (let f = 0; f < group.length; f++) {
    if (group[f] >= 0) continue;
    const stack = [f], g = volumes.length;
    let volume = 0;
    group[f] = g;
    while (stack.length) { const x = stack.pop(), [a, b, c] = [0, 1, 2].map((k) => at(mesh, mesh.t[x * 3 + k])); volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (let k = 0; k < 3; k++) { const o = twin[x * 3 + k]; if (o >= 0 && group[Math.floor(o / 3)] < 0) { group[Math.floor(o / 3)] = g; stack.push(Math.floor(o / 3)); } } }
    volumes.push(volume);
  }
  const most = Math.max(...volumes), good = [...group.keys()].filter((f) => Math.abs(volumes[group[f]]) > most * 0.02);
  if (good.length < group.length) mesh = pick(mesh, good);
  return { p: mesh.p, t: mesh.t, volume: volumes.filter((v) => Math.abs(v) > most * 0.02).reduce((a, b) => a + b, 0) };
}
