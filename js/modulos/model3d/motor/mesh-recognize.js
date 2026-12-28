// Reconhece numa malha as faces de que ela veio: planos, cilindros, cones e esferas, e as linhas entre
// elas. Só contas; quem monta o sólido é o kernel-mesh.js.
import { at, diagonal, flatGroups, nextSide, normalOf, twins } from "./mesh-core.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/* ---------------- contas pequenas ---------------- */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[best][i])) best = j;
    if (Math.abs(M[best][i]) < 1e-14) return null;
    [M[i], M[best]] = [M[best], M[i]];
    for (let j = i + 1; j < n; j++) { const k = M[j][i] / M[i][i]; if (k) for (let c = i; c <= n; c++) M[j][c] -= k * M[i][c]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; }
  return x;
}
// Autovetores de uma matriz simétrica (Jacobi), do menor valor para o maior
function eigen(A) {
  const n = A.length, V = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let rest = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) <= 1e-17 * (Math.abs(A[p][p]) + Math.abs(A[q][q]))) continue;
      rest++;
      const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
      for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
    }
    if (!rest) break;
  }
  return A.map((_, i) => ({ value: A[i][i], vector: V.map((r) => r[i]) })).sort((a, b) => a.value - b.value);
}
const spreadOf = (rows) => {
  const n = rows[0].length, A = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const r of rows) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i][j] += r[i] * r[j];
  return eigen(A);
};
// Direção em que os vetores menos variam
function flattest(vectors, centered) {
  const mean = centered ? vectors.reduce((s, v) => add(s, v, 1 / vectors.length), [0, 0, 0]) : [0, 0, 0];
  const [least, next] = spreadOf(vectors.map((v) => sub(v, mean)));
  return { dir: unit(least.vector), next: next.value };
}

/* ---------------- superfícies ---------------- */
// distance: com sinal; normal: para fora do eixo ou do centro
export const SURFACES = {
  plane: {
    distance: (s, q) => dot(sub(q, s.point), s.dir),
    normal: (s) => s.dir,
  },
  cylinder: {
    distance: (s, q) => size(cross(sub(q, s.point), s.dir)) - s.r,
    normal: (s, q) => { const d = sub(q, s.point); return unit(add(d, s.dir, -dot(d, s.dir))); },
    numbers: (s) => [...s.point, ...s.dir, s.r],
    from: (n) => ({ type: "cylinder", point: n.slice(0, 3), dir: unit(n.slice(3, 6)), r: Math.abs(n[6]) }),
  },
  // point: a ponta; a abre no sentido de dir; angle: meio ângulo
  cone: {
    distance: (s, q) => { const d = sub(q, s.point), h = dot(d, s.dir); return size(add(d, s.dir, -h)) * Math.cos(s.angle) - h * Math.sin(s.angle); },
    normal: (s, q) => { const d = sub(q, s.point), out = unit(add(d, s.dir, -dot(d, s.dir))); return add(out.map((v) => v * Math.cos(s.angle)), s.dir, -Math.sin(s.angle)); },
    numbers: (s) => [...s.point, ...s.dir, s.angle],
    from: (n) => ({ type: "cone", point: n.slice(0, 3), dir: unit(n.slice(3, 6)), angle: n[6] }),
  },
  sphere: {
    distance: (s, q) => size(sub(q, s.point)) - s.r,
    normal: (s, q) => unit(sub(q, s.point)),
    numbers: (s) => [...s.point, s.r],
    from: (n) => ({ type: "sphere", point: n.slice(0, 3), r: Math.abs(n[3]) }),
  },
  // R: do eixo ao centro do tubo; r: o tubo. É a forma do arredondamento de uma borda redonda
  torus: {
    distance: (s, q) => { const d = sub(q, s.point), h = dot(d, s.dir); return Math.hypot(size(add(d, s.dir, -h)) - s.R, h) - s.r; },
    normal: (s, q) => { const d = sub(q, s.point); return unit(sub(d, unit(add(d, s.dir, -dot(d, s.dir))).map((v) => v * s.R))); },
    numbers: (s) => [...s.point, ...s.dir, s.R, s.r],
    from: (n) => ({ type: "torus", point: n.slice(0, 3), dir: unit(n.slice(3, 6)), R: Math.abs(n[6]), r: Math.abs(n[7]) }),
  },
};
export const distanceTo = (s, q) => SURFACES[s.type].distance(s, q);
export const onto = (s, q) => add(q, SURFACES[s.type].normal(s, q), -distanceTo(s, q));
const worst = (s, points) => points.reduce((m, q) => Math.max(m, Math.abs(distanceTo(s, q))), 0);

// Ajuste fino por mínimos quadrados (Levenberg–Marquardt, com derivadas numéricas)
function polish(surface, all, scale) {
  const points = all.length > 240 ? all.filter((_, i) => i % Math.ceil(all.length / 240) === 0) : all, kind = SURFACES[surface.type];
  let x = kind.numbers(surface), s = surface, damping = 1e-3;
  const cost = (f) => points.reduce((sum, q) => sum + kind.distance(f, q) ** 2, 0);
  let now = cost(s);
  for (let round = 0; round < 25 && now > 1e-20 * points.length * scale * scale; round++) {
    const step = x.map((_, i) => (surface.type !== "sphere" && i > 2 && (i < 6 || surface.type === "cone") ? 1e-6 : 1e-6 * scale));
    const moved = x.map((_, i) => kind.from(x.map((v, k) => (k === i ? v + step[i] : v))));
    const JTJ = x.map(() => x.map(() => 0)), JTr = x.map(() => 0);
    for (const q of points) {
      const r = kind.distance(s, q), row = moved.map((f, i) => (kind.distance(f, q) - r) / step[i]);
      row.forEach((a, i) => { JTr[i] -= a * r; row.forEach((b, j) => { JTJ[i][j] += a * b; }); });
    }
    let better = false;
    for (let k = 0; k < 8; k++) {
      const d = solve(JTJ.map((r, i) => r.map((v, j) => (i === j ? v * (1 + damping) + 1e-12 : v))), JTr);
      if (d) {
        const next = kind.from(x.map((v, i) => v + d[i])), c = cost(next);
        if (c < now) { better = now - c > now * 1e-6; now = c; s = next; x = kind.numbers(next); damping /= 5; break; }
      }
      damping *= 6;
    }
    if (!better) break;
  }
  return s;
}

const circleIn = (points, axis) => {
  // Círculo que passa pelos pontos vistos ao longo do eixo
  const u = unit(cross(Math.abs(axis[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], axis)), v = cross(axis, u), o = points[0];
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  for (const q of points) {
    const d = sub(q, o), x = dot(d, u), y = dot(d, v), row = [2 * x, 2 * y, 1], w = x * x + y * y;
    row.forEach((a, i) => { b[i] += a * w; row.forEach((c, j) => { A[i][j] += a * c; }); });
  }
  const x = solve(A, b);
  if (!x) return null;
  const r2 = x[2] + x[0] ** 2 + x[1] ** 2;
  return r2 > 0 ? { center: add(add(o, u, x[0]), v, x[1]), r: Math.sqrt(r2) } : null;
};

const FIT = {
  cylinder(points, facets) {
    const { dir, next } = flattest(facets.map((f) => f.normal));
    if (next < 1e-7) return null;
    const c = circleIn(points, dir);
    return c && { type: "cylinder", point: c.center, dir, r: c.r };
  },
  cone(points, facets) {
    const { dir, next } = flattest(facets.map((f) => f.normal), true);
    if (next < 1e-9) return null;
    // Os planos das faces passam todos pela ponta
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0], o = points[0];
    for (const { normal: n, point } of facets) { const d = dot(n, sub(point, o)); n.forEach((a, i) => { b[i] += a * d; n.forEach((c, j) => { A[i][j] += a * c; }); }); }
    const x = solve(A, b);
    if (!x) return null;
    const tip = add(o, x), mean = points.reduce((s, q) => s + dot(sub(q, tip), dir), 0), axis = mean < 0 ? dir.map((v) => -v) : dir;
    let sum = 0, count = 0;
    for (const q of points) { const d = sub(q, tip), h = dot(d, axis); if (size(d) > 1e-6) { sum += Math.atan2(size(add(d, axis, -h)), h); count++; } }
    const angle = sum / count;
    return angle > 0.01 && angle < 1.5 ? { type: "cone", point: tip, dir: axis, angle } : null;
  },
  sphere(points) {
    const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), b = [0, 0, 0, 0], o = points[0];
    for (const q of points) { const d = sub(q, o), row = [2 * d[0], 2 * d[1], 2 * d[2], 1], w = dot(d, d); row.forEach((a, i) => { b[i] += a * w; row.forEach((c, j) => { A[i][j] += a * c; }); }); }
    const x = solve(A, b);
    if (!x) return null;
    const r2 = x[3] + x[0] ** 2 + x[1] ** 2 + x[2] ** 2;
    return r2 > 0 ? { type: "sphere", point: add(o, x), r: Math.sqrt(r2) } : null;
  },
  torus(points, facets, scale) {
    // Toda normal de uma superfície de revolução cruza o eixo: em coordenadas de Plücker isso é linear
    const o = points[0], k = 1 / (Math.max(...points.map((q) => size(sub(q, o)))) || scale);
    const [first] = spreadOf(facets.map(({ normal: n, point }) => [...cross(sub(point, o).map((v) => v * k), n), ...n]));
    const d = first.vector.slice(0, 3), w = first.vector.slice(3), l = size(d);
    if (l < 1e-4) return null;
    const dir = d.map((v) => v / l), base = add(o, cross(dir, w).map((v) => v / l / k));
    // No plano (distância ao eixo, altura) os pontos formam um círculo
    const flat = points.map((q) => { const e = sub(q, base), h = dot(e, dir); return [size(add(e, dir, -h)), h, 0]; });
    const c = circleIn(flat, [0, 0, 1]);
    return c && c.center[0] > c.r * 0.02 ? { type: "torus", point: add(base, dir, c.center[1]), dir, R: c.center[0], r: c.r } : null;
  },
};

// Medidas quase redondas viram redondas, se os pontos continuarem em cima
function neat(surface, points, tolerance) {
  const good = Math.max(worst(surface, points) * 1.5, tolerance * 0.2);
  let s = surface;
  const attempt = (next) => { if (next && worst(next, points) <= good) s = next; };
  if (s.dir) {
    const k = s.dir.findIndex((v) => Math.abs(v) > 0.99999);
    if (k >= 0) {
      const dir = [0, 0, 0];
      dir[k] = Math.sign(s.dir[k]);
      const c = s.type === "cylinder" && circleIn(points, dir);
      attempt(s.type === "cylinder" ? c && { ...s, dir, point: c.center, r: c.r } : { ...s, dir });
    }
  }
  if (s.r) attempt({ ...s, r: Math.round(s.r * 1000) / 1000 });
  if (s.R) attempt({ ...s, R: Math.round(s.R * 1000) / 1000 });
  attempt({ ...s, point: s.point.map((v) => Math.round(v * 1000) / 1000 || 0) });
  if (s.angle) attempt({ ...s, angle: (Math.round((s.angle * 180) / Math.PI * 1000) / 1000) * (Math.PI / 180) });
  return s;
}

/* ---------------- regiões ---------------- */
// `angle`: maior dobra (graus) entre dois triângulos da mesma face curva; `tolerance`: folga em mm
export function recognize(m, { angle = 30, tolerance = 0.01, skip = new Set() } = {}) {
  const { twin } = twins(m), { of, count } = flatGroups(m, twin, 0.05), scale = diagonal(m);
  if (count > 30000) throw new Error("a malha tem faces demais para reconhecer: use Reduzir malha antes");
  const facets = Array.from({ length: count }, (_, id) => ({ id, faces: [], sum: [0, 0, 0], area: 0, verts: new Set(), near: new Map(), region: -1 }));
  of.forEach((g, f) => {
    const n = normalOf(m, f), o = facets[g];
    o.faces.push(f);
    o.sum = add(o.sum, n);
    for (let k = 0; k < 3; k++) o.verts.add(m.t[f * 3 + k]);
  });
  for (const o of facets) {
    o.area = size(o.sum) / 2;
    o.normal = unit(o.sum);
    o.points = [...o.verts].map((v) => at(m, v));
    // Um ponto de dentro dela: num anel ou numa face recortada o meio dos cantos cairia fora
    let inner = o.points;
    if (o.faces.length > 4) {
      const wide = o.faces.reduce((b, f) => (size(normalOf(m, f)) > size(normalOf(m, b)) ? f : b), o.faces[0]);
      inner = [0, 1, 2].map((k) => at(m, m.t[wide * 3 + k]));
    }
    o.point = inner.reduce((s, q) => add(s, q, 1 / inner.length), [0, 0, 0]);
    o.reach = Math.max(...o.points.map((q) => size(sub(q, o.point))));
  }
  for (let i = 0; i < twin.length; i++) {
    if (twin[i] < 0) continue;
    const a = of[Math.floor(i / 3)], b = of[Math.floor(twin[i] / 3)];
    if (a !== b) facets[a].near.set(b, Math.acos(Math.max(-1, Math.min(1, dot(facets[a].normal, facets[b].normal)))));
  }
  const bend = (angle * Math.PI) / 180 + 1e-3;
  const off = (s, f) => Math.max(...f.points.map((q) => { const d = Math.abs(dot(SURFACES[s.type].normal(s, q), f.normal)); return size(q.map((v, i) => v - s.point[i])) < 1e-6 ? 0 : Math.acos(Math.min(1, d)); }));
  const fits = (s, f, way) => f.region < 0 && f.points.every((q) => Math.abs(distanceTo(s, q)) < tolerance)
    && Math.sign(dot(SURFACES[s.type].normal(s, f.point), f.normal)) === way && inner(s, f, off(s, f));
  // Cantos em cima não bastam: o meio da face só se afasta o que a corda se afasta do arco
  const inner = (s, f, turn) => turn < bend * 0.75 && Math.abs(distanceTo(s, f.point)) < tolerance + turn * f.reach;
  // No meio da face a normal dela é a da superfície: o que só encosta pelos cantos não é parte
  const lies = (s, f) => Math.acos(Math.max(-1, Math.min(1, Math.abs(dot(SURFACES[s.type].normal(s, f.point), f.normal))))) <= off(s, f) * 0.75 + 0.003;
  const spread = (s, seeds) => {
    const way = Math.sign(dot(SURFACES[s.type].normal(s, seeds[0].point), seeds[0].normal)) || 1;
    const taken = new Set(seeds.filter((f) => fits(s, f, way) && lies(s, f)).slice(0, 1)), stack = [...taken];
    while (stack.length) {
      const from = stack.pop(), n = SURFACES[s.type].normal(s, from.point);
      for (const [id, fold] of from.near) {
        const f = facets[id];
        if (fold > bend || taken.has(f) || !fits(s, f, way) || !lies(s, f)) continue;
        // A dobra entre as duas tem de ser a que a superfície faz de uma à outra
        const turn = Math.acos(Math.max(-1, Math.min(1, dot(n, SURFACES[s.type].normal(s, f.point)))));
        if (turn < fold * 0.25 - 0.004) continue;
        taken.add(f);
        stack.push(f);
      }
    }
    // Um chanfro ou rebaixo reto cujos cantos caem na superfície é bem mais largo que os demais
    const list = [...taken], wide = list.map((f) => off(s, f)), sorted = [...wide].sort((a, b) => a - b), usual = sorted[Math.floor((sorted.length - 1) * (sorted.length < 8 ? 0.5 : 0.75))] || 0;
    const kept = new Set(list.filter((_, i) => wide[i] <= usual * 1.8 + 0.01));
    // Ilhas cercadas pela própria superfície são dela, seja qual for o tamanho do triângulo
    const seen = new Set();
    for (const f of [...kept]) for (const id of f.near.keys()) {
      const first = facets[id];
      if (kept.has(first) || seen.has(first) || !fits(s, first, way)) continue;
      const island = [first];
      let closed = true;
      seen.add(first);
      for (let i = 0; i < island.length && closed; i++) for (const next of island[i].near.keys()) {
        const n = facets[next];
        if (kept.has(n) || island.includes(n)) continue;
        if (seen.has(n) || island.length > 60 || !fits(s, n, way)) { closed = false; break; }
        seen.add(n);
        island.push(n);
      }
      if (closed) island.forEach((n) => kept.add(n));
    }
    return { way, list: [...kept] };
  };
  const pointsOf = (list) => [...new Set(list.flatMap((f) => [...f.verts]))].map((v) => at(m, v));
  // A melhor superfície que passa por uma face e pelas vizinhas dela
  const around = (seed) => {
    let best = null, before = 0;
    for (const want of [4, 12, 36]) {
      // Vizinhos de tamanho parecido primeiro: uma face plana tangente é bem maior que as tiras da curva
      const patch = [seed], seen = new Set([seed.id]);
      for (let i = 0; i < patch.length && patch.length < want; i++) {
        const near = [...patch[i].near].filter(([id, fold]) => fold <= bend && !seen.has(id) && facets[id].region < 0 && facets[id].area > 0);
        near.sort((a, b) => Math.abs(Math.log(facets[a[0]].area / seed.area)) - Math.abs(Math.log(facets[b[0]].area / seed.area)));
        for (const [id] of near) { if (patch.length >= want) break; seen.add(id); patch.push(facets[id]); }
      }
      if (patch.length < 3 || patch.length === before) break;
      before = patch.length;
      const points = pointsOf(patch);
      for (const type of ["cylinder", "cone", "sphere", "torus"]) {
        if ((type === "sphere" && patch.length < 5) || (type === "torus" && patch.length < 10)) continue;
        let s = FIT[type](points, patch, scale);
        if (!s || !(worst(s, points) < scale)) continue;
        if (worst(s, points) > tolerance * 0.3) s = polish(s, points, scale);
        if (worst(s, points) > tolerance || (s.r ?? 0) > scale * 20 || (type === "torus" && !(s.R > s.r * 0.02 && s.R < scale * 20))) continue;
        let grown = spread(s, patch);
        if (grown.list.length < 3) continue;
        // Com a região inteira o ajuste fica bem melhor, e pode alcançar mais longe
        for (let k = 0; k < 4; k++) {
          const wide = pointsOf(grown.list), next = polish(s, wide, scale);
          if (worst(next, wide) > tolerance) break;
          s = next;
          const more = spread(s, grown.list), done = more.list.length <= grown.list.length;
          if (more.list.length >= grown.list.length) grown = more;
          if (done) break;
        }
        const area = grown.list.reduce((sum, f) => sum + f.area, 0);
        if (grown.list.length < { cylinder: 3, cone: 3, sphere: 6, torus: 10 }[type] || grown.list.some((f) => skip.has(f.id))) continue;
        if (!best || area > best.area * 1.01) best = { surface: s, area, ...grown };
      }
    }
    return best;
  };
  const regions = [], start = Date.now();
  const accept = (best) => {
    best.surface = neat(best.surface, pointsOf(best.list), tolerance);
    best.bend = Math.max(...best.list.map((f) => off(best.surface, f)));
    best.list.forEach((f) => { f.region = regions.length; });
    regions.push({ surface: best.surface, way: best.way, facets: best.list, bend: best.bend, area: best.area });
  };
  // Primeiro as maiores, a partir de faces espalhadas pela peça; assim uma tira solta não corta uma superfície
  const free = () => facets.filter((f) => f.region < 0 && f.area > 0 && !skip.has(f.id) && [...f.near].some(([id, fold]) => fold <= bend && facets[id].region < 0));
  const LIMIT = 15000;
  for (let round = 0; round < 40 && Date.now() - start < LIMIT; round++) {
    const seeds = free().sort((a, b) => a.area - b.area), found = [], seen = new Set(), every = Math.max(1, seeds.length / 40);
    for (let i = every / 2; i < seeds.length; i += every) {
      const seed = seeds[Math.floor(i)];
      if (seen.has(seed)) continue;
      const best = around(seed);
      if (!best) continue;
      found.push(best);
      best.list.forEach((f) => seen.add(f));
    }
    let taken = 0;
    for (const best of found.sort((a, b) => b.area - a.area)) if (best.list.every((f) => f.region < 0)) { accept(best); taken++; }
    if (!taken) break;
  }
  // Depois o que sobrou, face a face: furos e cantos pequenos
  let misses = 0;
  for (const seed of free().sort((a, b) => a.area - b.area)) {
    if (seed.region >= 0) continue;
    if (misses > 600 || Date.now() - start > LIMIT) break;
    const best = around(seed);
    if (best) accept(best); else misses++;
  }
  // Tiras que só imitam uma forma livre: na divisa com a vizinha a dobra não é um canto nem uma tangência
  const doubtful = regions.map(() => [0, 0]), normalAt = (f, q) => { const r = regions[f.region]; return r ? SURFACES[r.surface.type].normal(r.surface, q).map((v) => v * r.way) : f.normal; };
  for (let i = 0; i < twin.length; i++) {
    if (twin[i] < 0) continue;
    const a = facets[of[Math.floor(i / 3)]], b = facets[of[Math.floor(twin[i] / 3)]];
    if (a.region < 0 || a.region === b.region) continue;
    const p = at(m, m.t[i]), q = at(m, m.t[nextSide(i)]), l = size(sub(p, q)), mine = regions[a.region], other = regions[b.region];
    const gap = Math.acos(Math.max(-1, Math.min(1, dot(normalAt(a, p), normalAt(b, p)))));
    doubtful[a.region][1] += l;
    if (gap > 0.03 && gap < Math.max(mine.bend, other?.bend || 0) * 2.4) doubtful[a.region][0] += l;
  }
  const kept = regions.filter((r, i) => {
    if (doubtful[i][0] <= doubtful[i][1] * 0.4 || doubtful[i][0] < Math.sqrt(r.area) * 0.3) return true;
    r.facets.forEach((f) => { f.region = -1; });
    return false;
  });
  kept.forEach((r, i) => r.facets.forEach((f) => { f.region = i; }));
  regions.splice(0, regions.length, ...kept);
  for (const f of facets) {
    if (f.region >= 0) continue;
    f.region = regions.length;
    const d = f.points.reduce((s, q) => s + dot(q, f.normal), 0) / f.points.length;
    regions.push({ surface: { type: "plane", point: add(f.point, f.normal, d - dot(f.point, f.normal)), dir: f.normal }, way: 1, facets: [f], area: f.area, bend: 0 });
  }
  const region = Int32Array.from(of, (g) => facets[g].region);
  for (const r of regions) r.faces = r.facets.flatMap((f) => f.faces);
  return { regions, region, twin, ...outline(m, twin, region, regions) };
}

/* ---------------- contornos ---------------- */
// Contorno de cada região, dividido em trechos entre dois encontros de três ou mais regiões
function outline(m, twin, region, regions) {
  const border = (i) => twin[i] < 0 || region[Math.floor(i / 3)] !== region[Math.floor(twin[i] / 3)];
  const degree = new Map();
  for (let i = 0; i < twin.length; i++) {
    if (!border(i) || (twin[i] >= 0 && twin[i] < i)) continue;
    for (const v of [m.t[i], m.t[nextSide(i)]]) degree.set(v, (degree.get(v) || 0) + 1);
  }
  const chains = new Map(), used = new Uint8Array(twin.length);
  for (const r of regions) r.loops = [];
  for (let s = 0; s < twin.length; s++) {
    if (used[s] || !border(s)) continue;
    const own = region[Math.floor(s / 3)], loop = [];
    let i = s;
    do {
      used[i] = 1;
      loop.push(i);
      let j = nextSide(i), guard = 0;
      while (!border(j) && guard++ < 10000) j = nextSide(twin[j]);
      i = j;
    } while (i !== s && !used[i]);
    // Começa num encontro; contorno sem nenhum começa no menor vértice, igual dos dois lados
    let first = loop.findIndex((k) => degree.get(m.t[k]) !== 2);
    const whole = first < 0;
    if (whole) first = loop.reduce((b, k, n) => (m.t[k] < m.t[loop[b]] ? n : b), 0);
    const turned = [...loop.slice(first), ...loop.slice(0, first)], list = [];
    for (const k of turned) {
      if (!list.length || (!whole && degree.get(m.t[k]) !== 2)) list.push([]);
      list.at(-1).push(k);
    }
    regions[own].loops.push(list.map((sides) => {
      const n = m.p.length / 3, id = Math.min(...sides.map((k) => { const a = m.t[k], b = m.t[nextSide(k)]; return a < b ? a * n + b : b * n + a; }));
      if (!chains.has(id)) {
        const other = twin[sides[0]] < 0 ? own : region[Math.floor(twin[sides[0]] / 3)];
        chains.set(id, { id, a: own, b: other, whole, points: [...sides.map((k) => at(m, m.t[k])), at(m, m.t[nextSide(sides.at(-1))])] });
      }
      return id;
    }));
  }
  return { chains };
}

/* ---------------- linhas ---------------- */
// A curva de um trecho: reta, arco, círculo inteiro ou pontos para uma spline. Null: não achou
export function curveOf(chain, A, B, tolerance) {
  const { points, whole } = chain, a = points[0], b = points.at(-1), loose = tolerance * 1.5;
  const over = (q) => Math.max(Math.abs(distanceTo(A, q)), Math.abs(distanceTo(B, q)));
  if (!whole) {
    const d = unit(sub(b, a));
    const straight = points.every((q) => size(cross(sub(q, a), d)) < tolerance);
    if (straight && [0.25, 0.5, 0.75].every((t) => over(add(a, sub(b, a), t)) < loose)) return { type: "line", a, b };
  }
  if (A.type === "plane" && B.type === "plane") return { type: "polyline", points };
  const round = (list) => {
    if (list.length < 3) return null;
    const n = [0, 0, 0];
    // Normal do plano dos pontos pelo maior triângulo com o primeiro e o mais distante
    const o = list[0], far = list.reduce((s, q) => (size(sub(q, o)) > size(sub(s, o)) ? q : s), o);
    const wide = list.reduce((s, q) => { const c = cross(sub(far, o), sub(q, o)); return size(c) > size(s) ? c : s; }, n);
    if (size(wide) < 1e-12) return null;
    let normal = unit(wide);
    // Num plano perpendicular ao eixo a normal exata é a do eixo
    for (const s of [A, B]) if (s.dir && Math.abs(dot(s.dir, normal)) > 0.9999) normal = dot(s.dir, normal) < 0 ? s.dir.map((v) => -v) : s.dir;
    if (list.some((q) => Math.abs(dot(sub(q, o), normal)) > tolerance)) return null;
    const c = circleIn(list, normal);
    if (!c || c.r > 1e5 || list.some((q) => Math.abs(size(sub(q, c.center)) - c.r) > tolerance)) return null;
    const center = add(c.center, normal, dot(sub(o, c.center), normal));
    const u = unit(sub(o, center)), v = cross(normal, u), turn = (q) => { const d = sub(q, center); let t = Math.atan2(dot(d, v), dot(d, u)); if (t < -1e-7) t += Math.PI * 2; return t; };
    const spot = (t) => add(add(center, u, c.r * Math.cos(t)), v, c.r * Math.sin(t));
    if (whole) return [1, 2, 3, 4, 5].every((t) => over(spot(t)) < loose) ? { type: "circle", center, normal, r: c.r } : null;
    // Sentido do arco: o que passa pelo ponto do meio
    const end = turn(b), inner = turn(list[Math.floor(list.length / 2)]), sweep = inner < end ? end : end - Math.PI * 2;
    if (![0.2, 0.5, 0.8].every((t) => over(spot(sweep * t)) < loose)) return null;
    return { type: "arc", a, b, via: spot(sweep / 2), r: c.r };
  };
  const found = points.length > 2 && round(points);
  if (found) return found;
  // Pontos no encontro das duas superfícies, entre os que a malha tem
  const per = Math.max(2, Math.ceil(16 / points.length)), dense = [];
  for (let i = 1; i < points.length; i++) {
    dense.push(points[i - 1]);
    for (let k = 1; k < per; k++) {
      let q = add(points[i - 1], sub(points[i], points[i - 1]), k / per);
      for (let n = 0; n < 200 && over(q) > tolerance * 0.02; n++) {
        const da = distanceTo(A, q), na = SURFACES[A.type].normal(A, q), db = distanceTo(B, q), nb = SURFACES[B.type].normal(B, q), c = dot(na, nb), det = 1 - c * c;
        // As duas de uma vez; quase tangentes, uma de cada
        if (det > 1e-3) q = add(add(q, na, -(da - c * db) / det), nb, -(db - c * da) / det);
        else q = n % 2 ? onto(A, q) : onto(B, q);
      }
      if (!(over(q) < loose) || size(sub(q, points[i])) > size(sub(points[i], points[i - 1])) * 1.5) return null;
      dense.push(q);
    }
  }
  dense.push(b);
  // Pontos quase colados fazem a spline ondular: ficam os bem espaçados
  let length = 0;
  for (let i = 1; i < dense.length; i++) length += size(sub(dense[i], dense[i - 1]));
  const gap = length / Math.min(dense.length, 160) * 0.6, even = [a];
  for (const q of dense.slice(1, -1)) if (size(sub(q, even.at(-1))) > gap && size(sub(q, b)) > gap) even.push(q);
  even.push(b);
  return round(dense) || { type: "spline", points: even, whole, length };
}
