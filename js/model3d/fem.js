// Elementos finitos: tensão, vibração, flambagem, calor e impacto sobre a malha de tetraedros de 10 nós.
// Unidades: mm, N, MPa, tonelada, segundo, watt e °C. Sem tela.
const VERT = 0.13819660112501053, HEAD = 0.5854101966249685;
const GAUSS = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((k) => (k === i ? HEAD : VERT)));
const EDGES = [[0, 1], [1, 2], [0, 2], [0, 3], [1, 3], [2, 3]];
// Coordenadas dos 10 nós dentro do tetraedro
const NODES = [...[0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((k) => +(k === i))), ...EDGES.map(([a, b]) => [0, 1, 2, 3].map((k) => (k === a || k === b ? 0.5 : 0)))];
const shape = (l) => [...l.map((v) => v * (2 * v - 1)), ...EDGES.map(([a, b]) => 4 * l[a] * l[b])];
// Massa do elemento, dividida por volume × densidade
const MASS = (() => {
  const m = new Float64Array(100), pairs = [...[0, 1, 2, 3].map((i) => [i]), ...EDGES];
  for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) {
    const A = pairs[a], B = pairs[b], share = A.filter((x) => B.includes(x)).length;
    m[a * 10 + b] = (a < 4 && b < 4 ? (a === b ? 6 : 1) : a < 4 || b < 4 ? (share ? -4 : -6) : a === b ? 32 : share ? 16 : 8) / 420;
  }
  return m;
})();

// Gradientes: g[no × 3] no ponto `l` do elemento, a partir dos gradientes das coordenadas (constantes)
function base(mesh, e, G) {
  const { p, e: E } = mesh, o = e * 10, a = E[o] * 3, b = E[o + 1] * 3, c = E[o + 2] * 3, d = E[o + 3] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], wx = p[d] - p[a], wy = p[d + 1] - p[a + 1], wz = p[d + 2] - p[a + 2];
  const det = ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx);
  G[3] = (vy * wz - vz * wy) / det; G[4] = (vz * wx - vx * wz) / det; G[5] = (vx * wy - vy * wx) / det;
  G[6] = (wy * uz - wz * uy) / det; G[7] = (wz * ux - wx * uz) / det; G[8] = (wx * uy - wy * ux) / det;
  G[9] = (uy * vz - uz * vy) / det; G[10] = (uz * vx - ux * vz) / det; G[11] = (ux * vy - uy * vx) / det;
  for (let k = 0; k < 3; k++) G[k] = -G[3 + k] - G[6 + k] - G[9 + k];
  return det / 6;
}
function slopes(G, l, g) {
  for (let i = 0; i < 4; i++) { const s = 4 * l[i] - 1; for (let k = 0; k < 3; k++) g[i * 3 + k] = s * G[i * 3 + k]; }
  for (let i = 0; i < 6; i++) { const [a, b] = EDGES[i]; for (let k = 0; k < 3; k++) g[12 + i * 3 + k] = 4 * (l[a] * G[b * 3 + k] + l[b] * G[a * 3 + k]); }
}

/* ---------------- matrizes esparsas em blocos ---------------- */
export function patternOf(mesh) {
  const { n, e: E, count, per = 10 } = mesh, start = new Uint32Array(n + 1);
  for (const v of E) start[v + 1]++;
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice(), inside = new Uint32Array(E.length);
  for (let i = 0; i < E.length; i++) inside[fill[E[i]]++] = i;
  const row = new Uint32Array(n + 1), cols = [], mark = new Int32Array(n).fill(-1), where = new Uint32Array(count * per * per), diag = new Uint32Array(n), at = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const list = [];
    for (let j = start[i]; j < start[i + 1]; j++) { const o = Math.floor(inside[j] / per) * per; for (let k = 0; k < per; k++) { const v = E[o + k]; if (mark[v] !== i) { mark[v] = i; list.push(v); } } }
    list.sort((a, b) => a - b);
    for (const v of list) { at[v] = cols.length; if (v === i) diag[i] = cols.length; cols.push(v); }
    row[i + 1] = cols.length;
    for (let j = start[i]; j < start[i + 1]; j++) { const e = Math.floor(inside[j] / per), a = inside[j] % per; for (let k = 0; k < per; k++) where[(e * per + a) * per + k] = at[E[e * per + k]]; }
  }
  return { n, row, col: Uint32Array.from(cols), diag, where };
}
export const matrix = (pattern, bs) => ({ ...pattern, bs, val: new Float64Array(pattern.col.length * bs * bs) });

// y = A x. Um valor por nó pode multiplicar um vetor de 3 por nó (massa, rigidez geométrica)
export function multiply(A, x, y) {
  const { n, row, col, val, bs } = A;
  if (bs === 3) for (let i = 0; i < n; i++) {
    let a = 0, b = 0, c = 0;
    for (let j = row[i], o = j * 9; j < row[i + 1]; j++, o += 9) {
      const v = col[j] * 3, X = x[v], Y = x[v + 1], Z = x[v + 2];
      a += val[o] * X + val[o + 1] * Y + val[o + 2] * Z;
      b += val[o + 3] * X + val[o + 4] * Y + val[o + 5] * Z;
      c += val[o + 6] * X + val[o + 7] * Y + val[o + 8] * Z;
    }
    y[i * 3] = a; y[i * 3 + 1] = b; y[i * 3 + 2] = c;
  }
  else if (x.length === n) for (let i = 0; i < n; i++) { let a = 0; for (let j = row[i]; j < row[i + 1]; j++) a += val[j] * x[col[j]]; y[i] = a; }
  else for (let i = 0; i < n; i++) {
    let a = 0, b = 0, c = 0;
    for (let j = row[i]; j < row[i + 1]; j++) { const v = col[j] * 3, s = val[j]; a += s * x[v]; b += s * x[v + 1]; c += s * x[v + 2]; }
    y[i * 3] = a; y[i * 3 + 1] = b; y[i * 3 + 2] = c;
  }
  return y;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/* ---------------- montagem ---------------- */
// material: { E, nu, rho (t/mm³), alpha, k (W/mm·K), yield }; mesh.part diz o de cada elemento
export function stiffness(mesh, pattern, materials, scale) {
  const K = matrix(pattern, 3), G = new Float64Array(12), g = new Float64Array(30), ke = new Float64Array(900), { val } = K;
  for (let e = 0; e < mesh.count; e++) {
    const m = materials[mesh.part[e]], s = scale ? scale[e] : 1, lam = (s * m.E * m.nu) / ((1 + m.nu) * (1 - 2 * m.nu)), mu = (s * m.E) / (2 * (1 + m.nu)), w = base(mesh, e, G) / 4;
    ke.fill(0);
    for (const l of GAUSS) {
      slopes(G, l, g);
      for (let a = 0; a < 10; a++) for (let b = a; b < 10; b++) {
        const A = a * 3, B = b * 3, d = mu * (g[A] * g[B] + g[A + 1] * g[B + 1] + g[A + 2] * g[B + 2]) * w, o = (a * 10 + b) * 9;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) ke[o + i * 3 + j] += w * (lam * g[A + i] * g[B + j] + mu * g[A + j] * g[B + i]) + (i === j ? d : 0);
      }
    }
    for (let a = 0; a < 10; a++) for (let b = a; b < 10; b++) {
      const o = (a * 10 + b) * 9, u = pattern.where[e * 100 + a * 10 + b] * 9, v = pattern.where[e * 100 + b * 10 + a] * 9;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { val[u + i * 3 + j] += ke[o + i * 3 + j]; if (a !== b) val[v + j * 3 + i] += ke[o + i * 3 + j]; }
    }
  }
  return K;
}
const spreadScalar = (mesh, pattern, fn) => { const A = matrix(pattern, 1), k = new Float64Array(100); for (let e = 0; e < mesh.count; e++) { fn(e, k); for (let i = 0; i < 100; i++) A.val[pattern.where[e * 100 + i]] += k[i]; } return A; };
export function massMatrix(mesh, pattern, materials) {
  const G = new Float64Array(12);
  return spreadScalar(mesh, pattern, (e, k) => { const m = base(mesh, e, G) * materials[mesh.part[e]].rho; for (let i = 0; i < 100; i++) k[i] = MASS[i] * m; });
}
// Massa concentrada nos nós
export function lumped(mesh, materials) {
  const out = new Float64Array(mesh.n), G = new Float64Array(12), trace = 4 * MASS[0] + 6 * MASS[44];
  for (let e = 0; e < mesh.count; e++) { const m = base(mesh, e, G) * materials[mesh.part[e]].rho; for (let a = 0; a < 10; a++) out[mesh.e[e * 10 + a]] += (m * MASS[a * 11]) / trace; }
  return out;
}
export function conduction(mesh, pattern, materials) {
  const G = new Float64Array(12), g = new Float64Array(30);
  return spreadScalar(mesh, pattern, (e, k) => {
    const w = (base(mesh, e, G) / 4) * materials[mesh.part[e]].k;
    k.fill(0);
    for (const l of GAUSS) { slopes(G, l, g); for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) k[a * 10 + b] += w * (g[a * 3] * g[b * 3] + g[a * 3 + 1] * g[b * 3 + 1] + g[a * 3 + 2] * g[b * 3 + 2]); }
  });
}
// Rigidez que as tensões acrescentam (ou tiram), para a flambagem
export function geometric(mesh, pattern, materials, u, temps) {
  const G = new Float64Array(12), g = new Float64Array(30), s = new Float64Array(6);
  return spreadScalar(mesh, pattern, (e, k) => {
    const w = base(mesh, e, G) / 4;
    k.fill(0);
    for (const l of GAUSS) {
      slopes(G, l, g);
      stressAt(mesh, e, g, l, materials[mesh.part[e]], u, temps, s);
      for (let b = 0; b < 10; b++) {
        const x = g[b * 3], y = g[b * 3 + 1], z = g[b * 3 + 2], X = s[0] * x + s[3] * y + s[5] * z, Y = s[3] * x + s[1] * y + s[4] * z, Z = s[5] * x + s[4] * y + s[2] * z;
        for (let a = 0; a < 10; a++) k[a * 10 + b] += w * (g[a * 3] * X + g[a * 3 + 1] * Y + g[a * 3 + 2] * Z);
      }
    }
  });
}
// Tensão num ponto do elemento: [xx, yy, zz, xy, yz, zx]. temps: { t, ref }
function stressAt(mesh, e, g, l, m, u, temps, s) {
  let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0, heat = 0;
  for (let a = 0; a < 10; a++) {
    const v = mesh.e[e * 10 + a] * 3, x = g[a * 3], y = g[a * 3 + 1], z = g[a * 3 + 2], X = u[v], Y = u[v + 1], Z = u[v + 2];
    xx += x * X; yy += y * Y; zz += z * Z;
    xy += y * X + x * Y; yz += z * Y + y * Z; zx += z * X + x * Z;
  }
  if (temps) { const N = shape(l); for (let a = 0; a < 10; a++) heat += N[a] * (temps.t[mesh.e[e * 10 + a]] - temps.ref); heat *= m.alpha; }
  const lam = (m.E * m.nu) / ((1 + m.nu) * (1 - 2 * m.nu)), mu = m.E / (2 * (1 + m.nu)), t = lam * (xx + yy + zz - 3 * heat);
  s[0] = t + 2 * mu * (xx - heat); s[1] = t + 2 * mu * (yy - heat); s[2] = t + 2 * mu * (zz - heat);
  s[3] = mu * xy; s[4] = mu * yz; s[5] = mu * zx;
}
export const mises = (s, o = 0) => Math.sqrt(Math.max(0, ((s[o] - s[o + 1]) ** 2 + (s[o + 1] - s[o + 2]) ** 2 + (s[o + 2] - s[o]) ** 2) / 2 + 3 * (s[o + 3] ** 2 + s[o + 4] ** 2 + s[o + 5] ** 2)));
// Forças que a dilatação faria
export function heatLoad(mesh, materials, temps, f = new Float64Array(mesh.n * 3)) {
  const G = new Float64Array(12), g = new Float64Array(30);
  for (let e = 0; e < mesh.count; e++) {
    const m = materials[mesh.part[e]], w = base(mesh, e, G) / 4, bulk = m.E / (1 - 2 * m.nu);
    for (const l of GAUSS) {
      slopes(G, l, g);
      const N = shape(l);
      let heat = 0;
      for (let a = 0; a < 10; a++) heat += N[a] * (temps.t[mesh.e[e * 10 + a]] - temps.ref);
      for (let a = 0; a < 10; a++) for (let k = 0; k < 3; k++) f[mesh.e[e * 10 + a] * 3 + k] += w * bulk * m.alpha * heat * g[a * 3 + k];
    }
  }
  return f;
}
// Tensões nos nós: média dos elementos do mesmo material; onde dois materiais se tocam fica a maior.
// `jump`: quanto os elementos vizinhos discordam (malha grossa dá salto grande)
export function nodalStress(mesh, materials, u, temps, check = true) {
  const many = materials.length > 1 ? materials.length : 1, n = mesh.n, sum = new Float64Array(n * many * 6), weight = new Float64Array(n * many), G = new Float64Array(12), g = new Float64Array(30), s = new Float64Array(6), energy = new Float64Array(2);
  const centre = [0.25, 0.25, 0.25, 0.25], mid = new Float64Array(mesh.count * 6);
  for (let e = 0; e < mesh.count; e++) {
    const part = mesh.part[e], m = materials[part], w = base(mesh, e, G);
    for (let a = 0; a < 10; a++) {
      slopes(G, NODES[a], g);
      stressAt(mesh, e, g, NODES[a], m, u, temps, s);
      const v = mesh.e[e * 10 + a] * many + (many > 1 ? part : 0);
      weight[v] += w;
      for (let k = 0; k < 6; k++) sum[v * 6 + k] += s[k] * w;
    }
    slopes(G, centre, g);
    stressAt(mesh, e, g, centre, m, u, temps, s);
    mid.set(s, e * 6);
  }
  const vm = new Float64Array(n), use = new Float64Array(n), out = new Float64Array(n * 6);
  for (let i = 0; i < n; i++) for (let j = 0; j < many; j++) {
    const v = i * many + j;
    if (!weight[v]) continue;
    for (let k = 0; k < 6; k++) s[k] = sum[v * 6 + k] / weight[v];
    const value = mises(s);
    if (value >= vm[i]) { vm[i] = value; out.set(s, i * 6); }
    use[i] = Math.max(use[i], value / (materials[j].yield || Infinity));
  }
  if (check) for (let e = 0; e < mesh.count; e++) {
    const w = base(mesh, e, G), avg = new Float64Array(6);
    for (let a = 0; a < 4; a++) for (let k = 0; k < 6; k++) { const v = mesh.e[e * 10 + a] * many + (many > 1 ? mesh.part[e] : 0); avg[k] += sum[v * 6 + k] / weight[v] / 4; }
    energy[0] += w * mises(avg.map((x, k) => x - mid[e * 6 + k])) ** 2;
    energy[1] += w * mises(mid, e * 6) ** 2;
  }
  return { vm, use, s: out, jump: energy[1] ? Math.sqrt(energy[0] / energy[1]) : 0 };
}

/* ---------------- superfícies ---------------- */
// Triângulos da superfície (6 nós cada) que ficam numa das faces pedidas: { list, area }
export function patch(mesh, faces) {
  const want = new Set(faces), list = [];
  let area = 0;
  for (let i = 0; i < mesh.face.length; i++) if (want.has(mesh.face[i])) { list.push(i); area += areaOf(mesh, i)[3]; }
  return { list, area };
}
// Normal vezes área, e a área
export function areaOf({ p, skin }, i) {
  const a = skin[i * 6] * 3, b = skin[i * 6 + 1] * 3, c = skin[i * 6 + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const x = (uy * vz - uz * vy) / 2, y = (uz * vx - ux * vz) / 2, z = (ux * vy - uy * vx) / 2;
  return [x, y, z, Math.hypot(x, y, z)];
}
// Força total espalhada pela face, ou pressão contra ela (MPa)
export function surfaceLoad(mesh, faces, { force, pressure }, f) {
  const { list, area } = patch(mesh, faces);
  for (const i of list) {
    const n = areaOf(mesh, i), v = force ? force.map((x) => (x * n[3]) / area) : [0, 1, 2].map((k) => -pressure * n[k]);
    for (let a = 3; a < 6; a++) for (let k = 0; k < 3; k++) f[mesh.skin[i * 6 + a] * 3 + k] += v[k] / 3;
  }
  return area;
}
// Peso: `g` em mm/s²
export function gravityLoad(mesh, materials, g, f) {
  const G = new Float64Array(12);
  for (let e = 0; e < mesh.count; e++) { const m = base(mesh, e, G) * materials[mesh.part[e]].rho; for (let a = 0; a < 10; a++) for (let k = 0; k < 3; k++) f[mesh.e[e * 10 + a] * 3 + k] += m * (a < 4 ? -0.05 : 0.2) * g[k]; }
  return f;
}

/* ---------------- apoios ---------------- */
// Lista de { faces, slide } → função que tira de um vetor o que os apoios impedem
export function holder(mesh, supports) {
  const held = new Map();
  for (const { faces, slide } of supports) for (const i of patch(mesh, faces).list) {
    const [x, y, z, l] = areaOf(mesh, i);
    for (let a = 0; a < 6; a++) {
      const v = mesh.skin[i * 6 + a], list = held.get(v) || [];
      if (!slide) { held.set(v, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]); continue; }
      // Direções já presas saem da nova
      const n = [x / l, y / l, z / l];
      for (const h of list) { const d = h[0] * n[0] + h[1] * n[1] + h[2] * n[2]; for (let k = 0; k < 3; k++) n[k] -= d * h[k]; }
      const left = Math.hypot(...n);
      if (left > 0.35 && list.length < 3) held.set(v, [...list, n.map((q) => q / left)]);
    }
  }
  return holding(held);
}
// held: nó → direções presas (vetores perpendiculares entre si)
export function holding(held) {
  const nodes = Uint32Array.from(held.keys()), full = nodes.filter((v) => held.get(v).length === 3), some = [...held].filter(([, l]) => l.length < 3);
  return {
    size: held.size, nodes,
    apply(x) {
      for (const v of full) { x[v * 3] = 0; x[v * 3 + 1] = 0; x[v * 3 + 2] = 0; }
      for (const [v, list] of some) for (const h of list) { const d = x[v * 3] * h[0] + x[v * 3 + 1] * h[1] + x[v * 3 + 2] * h[2]; for (let k = 0; k < 3; k++) x[v * 3 + k] -= d * h[k]; }
      return x;
    },
  };
}
export const FREE = { size: 0, nodes: [], apply: (x) => x };

/* ---------------- resolver ---------------- */
// Pré-condicionador: Gauss-Seidel simétrico por blocos mais uma correção grossa, em que cada região da peça
// se move como corpo rígido. `extra`: A + extra·M (M por nó, com um valor)
export function preconditioner(A, p, hold = FREE, { regions = 128, shift = 0, M = null } = {}) {
  const { n, row, col, bs, diag } = A, b2 = bs * bs, val = shift && M ? Float64Array.from(A.val) : A.val, D = new Float64Array(n * b2);
  if (shift && M) for (let j = 0; j < col.length; j++) for (let k = 0; k < bs; k++) val[j * b2 + k * (bs + 1)] += shift * M.val[j];
  for (let i = 0; i < n; i++) {
    const o = diag[i] * b2;
    if (bs === 1) { D[i] = 1 / val[o]; continue; }
    const [a, b, c, d, e, f, g, h, k] = val.subarray(o, o + 9), x = e * k - f * h, y = f * g - d * k, z = d * h - e * g, det = a * x + b * y + c * z;
    D.set([x / det, (c * h - b * k) / det, (b * f - c * e) / det, y / det, (a * k - c * g) / det, (c * d - a * f) / det, z / det, (b * g - a * h) / det, (a * e - b * d) / det], i * 9);
  }
  // Regiões: divisão da peça ao meio, várias vezes
  const levels = Math.max(0, Math.round(Math.log2(Math.min(regions, Math.max(1, n / 60))))), count = 1 << levels, region = new Uint16Array(n), order = Uint32Array.from({ length: n }, (_, i) => i);
  const divide = (from, to, level, name) => {
    if (level === levels) { for (let i = from; i < to; i++) region[order[i]] = name; return; }
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { const v = p[order[i] * 3 + k]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
    const size = high.map((v, k) => v - low[k]), axis = size.indexOf(Math.max(...size)), half = (from + to) >> 1;
    order.subarray(from, to).sort((a, b) => p[a * 3 + axis] - p[b * 3 + axis]);
    divide(from, half, level + 1, name * 2);
    divide(half, to, level + 1, name * 2 + 1);
  };
  divide(0, n, 0, 0);
  const modes = bs === 1 ? 1 : 6, size = count * modes, middle = new Float64Array(count * 3), many = new Float64Array(count), Z = new Float64Array(n * bs * modes);
  for (let i = 0; i < n; i++) { many[region[i]]++; for (let k = 0; k < 3; k++) middle[region[i] * 3 + k] += p[i * 3 + k]; }
  for (let r = 0; r < count; r++) for (let k = 0; k < 3; k++) middle[r * 3 + k] /= many[r] || 1;
  const column = new Float64Array(n * bs);
  for (let m = 0; m < modes; m++) {
    column.fill(0);
    for (let i = 0; i < n; i++) {
      const o = region[i] * 3, x = p[i * 3] - middle[o], y = p[i * 3 + 1] - middle[o + 1], z = p[i * 3 + 2] - middle[o + 2];
      if (bs === 1) column[i] = 1;
      else if (m < 3) column[i * 3 + m] = 1;
      else if (m === 3) { column[i * 3 + 1] = -z; column[i * 3 + 2] = y; }
      else if (m === 4) { column[i * 3] = z; column[i * 3 + 2] = -x; }
      else { column[i * 3] = -y; column[i * 3 + 1] = x; }
    }
    hold.apply(column);
    for (let i = 0; i < n * bs; i++) Z[i * modes + m] = column[i];
  }
  const C = new Float64Array(size * size), t = new Float64Array(bs * modes);
  for (let i = 0; i < n; i++) for (let j = row[i]; j < row[i + 1]; j++) {
    const v = col[j], o = j * b2, R = region[i] * modes, S = region[v] * modes;
    if (S > R) continue;
    for (let a = 0; a < bs; a++) for (let m = 0; m < modes; m++) { let s = 0; for (let b = 0; b < bs; b++) s += val[o + a * bs + b] * Z[(v * bs + b) * modes + m]; t[a * modes + m] = s; }
    for (let q = 0; q < modes; q++) for (let m = 0; m < modes; m++) { let s = 0; for (let a = 0; a < bs; a++) s += Z[(i * bs + a) * modes + q] * t[a * modes + m]; C[(R + q) * size + S + m] += s; }
  }
  // Cholesky; direção sem rigidez (toda presa) fica de fora
  const top = Float64Array.from({ length: size }, (_, i) => C[i * size + i]);
  for (let i = 0; i < size; i++) {
    const I = i * size;
    for (let j = 0; j <= i; j++) {
      const J = j * size;
      let s = C[I + j];
      for (let k = 0; k < j; k++) s -= C[I + k] * C[J + k];
      if (i === j) C[I + i] = s > top[i] * 1e-10 ? Math.sqrt(s) : 0;
      else C[I + j] = C[J + j] ? s / C[J + j] : 0;
    }
  }
  const q = new Float64Array(size), w = new Float64Array(n * bs);
  return (r, z) => {
    // Ida e volta do Gauss-Seidel
    if (bs === 3) {
      for (let i = 0; i < n; i++) {
        let a = r[i * 3], b = r[i * 3 + 1], c = r[i * 3 + 2];
        for (let j = row[i], o = j * 9; j < diag[i]; j++, o += 9) { const v = col[j] * 3, X = w[v], Y = w[v + 1], W = w[v + 2]; a -= val[o] * X + val[o + 1] * Y + val[o + 2] * W; b -= val[o + 3] * X + val[o + 4] * Y + val[o + 5] * W; c -= val[o + 6] * X + val[o + 7] * Y + val[o + 8] * W; }
        const o = i * 9;
        w[i * 3] = D[o] * a + D[o + 1] * b + D[o + 2] * c; w[i * 3 + 1] = D[o + 3] * a + D[o + 4] * b + D[o + 5] * c; w[i * 3 + 2] = D[o + 6] * a + D[o + 7] * b + D[o + 8] * c;
      }
      for (let i = n - 1; i >= 0; i--) {
        let a = 0, b = 0, c = 0;
        for (let j = diag[i] + 1, o = j * 9; j < row[i + 1]; j++, o += 9) { const v = col[j] * 3, X = z[v], Y = z[v + 1], W = z[v + 2]; a += val[o] * X + val[o + 1] * Y + val[o + 2] * W; b += val[o + 3] * X + val[o + 4] * Y + val[o + 5] * W; c += val[o + 6] * X + val[o + 7] * Y + val[o + 8] * W; }
        const o = i * 9;
        z[i * 3] = w[i * 3] - (D[o] * a + D[o + 1] * b + D[o + 2] * c); z[i * 3 + 1] = w[i * 3 + 1] - (D[o + 3] * a + D[o + 4] * b + D[o + 5] * c); z[i * 3 + 2] = w[i * 3 + 2] - (D[o + 6] * a + D[o + 7] * b + D[o + 8] * c);
      }
    } else {
      for (let i = 0; i < n; i++) { let a = r[i]; for (let j = row[i]; j < diag[i]; j++) a -= val[j] * w[col[j]]; w[i] = D[i] * a; }
      for (let i = n - 1; i >= 0; i--) { let a = 0; for (let j = diag[i] + 1; j < row[i + 1]; j++) a += val[j] * z[col[j]]; z[i] = w[i] - D[i] * a; }
    }
    q.fill(0);
    for (let i = 0; i < n; i++) { const R = region[i] * modes; for (let a = 0; a < bs; a++) { const v = r[i * bs + a]; if (v) for (let m = 0; m < modes; m++) q[R + m] += Z[(i * bs + a) * modes + m] * v; } }
    for (let i = 0; i < size; i++) { const I = i * size; if (!C[I + i]) { q[i] = 0; continue; } let s = q[i]; for (let k = 0; k < i; k++) s -= C[I + k] * q[k]; q[i] = s / C[I + i]; }
    for (let i = size - 1; i >= 0; i--) { const I = i * size; if (!C[I + i]) continue; q[i] /= C[I + i]; const s = q[i]; for (let k = 0; k < i; k++) q[k] -= C[I + k] * s; }
    for (let i = 0; i < n; i++) { const R = region[i] * modes; for (let a = 0; a < bs; a++) { let s = 0; for (let m = 0; m < modes; m++) s += Z[(i * bs + a) * modes + m] * q[R + m]; z[i * bs + a] += s; } }
    hold.apply(z);
    return z;
  };
}

// Gradiente conjugado: A x = b no espaço que os apoios deixam livre
export function conjugate({ apply, prepare, hold = FREE, b, x = new Float64Array(b.length), tolerance = 1e-7, limit = 4000, progress }) {
  const n = b.length, r = new Float64Array(n), z = new Float64Array(n), q = new Float64Array(n);
  apply(x, q);
  for (let i = 0; i < n; i++) r[i] = b[i] - q[i];
  hold.apply(r);
  const size = Math.sqrt(dot(hold.apply(Float64Array.from(b)), b)) || 1;
  let error = Math.sqrt(dot(r, r)) / size;
  if (error < tolerance) return { x, steps: 0, error };
  prepare(r, z);
  const d = Float64Array.from(z), begin = Math.log(Math.max(error, tolerance * 10));
  let rho = dot(r, z), steps = 0;
  for (; steps < limit; steps++) {
    hold.apply(apply(d, q));
    const curve = dot(d, q);
    if (!(curve > 0)) break;
    const a = rho / curve;
    for (let i = 0; i < n; i++) { x[i] += a * d[i]; r[i] -= a * q[i]; }
    error = Math.sqrt(dot(r, r)) / size;
    if (error < tolerance) break;
    if (!(steps & 7)) progress?.(Math.min(1, Math.max(0, (begin - Math.log(error)) / (begin - Math.log(tolerance)))));
    prepare(r, z);
    const next = dot(r, z), k = next / rho;
    rho = next;
    for (let i = 0; i < n; i++) d[i] = z[i] + k * d[i];
  }
  return { x, steps, error };
}

/* ---------------- autovalores ---------------- */
// Matriz simétrica cheia: valores em ordem crescente e vetores nas colunas (Jacobi)
export function symmetric(A, n) {
  const a = Float64Array.from(A), v = new Float64Array(n * n);
  for (let i = 0; i < n; i++) v[i * n + i] = 1;
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0, all = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const s = a[i * n + j] ** 2; all += s; if (i !== j) off += s; }
    if (off <= all * 1e-26) break;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const g = a[i * n + j];
      if (Math.abs(g) < 1e-300) continue;
      const th = (a[j * n + j] - a[i * n + i]) / (2 * g), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k * n + i], y = a[k * n + j]; a[k * n + i] = c * x - s * y; a[k * n + j] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[i * n + k], y = a[j * n + k]; a[i * n + k] = c * x - s * y; a[j * n + k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = v[k * n + i], y = v[k * n + j]; v[k * n + i] = c * x - s * y; v[k * n + j] = s * x + c * y; }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i * n + i] - a[j * n + j]);
  return { values: order.map((i) => a[i * n + i]), vectors: order.map((i) => Float64Array.from({ length: n }, (_, k) => v[k * n + i])) };
}
// Soma de vetores com pesos, quatro por vez
function blend(list, k, size) {
  const to = new Float64Array(size), zero = new Float64Array(size);
  for (let i = 0; i < list.length; i += 4) {
    const [a, b = zero, c = zero, d = zero] = list.slice(i, i + 4), p = k[i], q = k[i + 1] || 0, r = k[i + 2] || 0, s = k[i + 3] || 0;
    for (let j = 0; j < size; j++) to[j] += p * a[j] + q * b[j] + r * c[j] + s * d[j];
  }
  return to;
}
// Menores valores de A x = v B x (B positiva), por LOBPCG. A e B: funções (x, y) → y
export function lowest({ A, B, prepare, hold = FREE, size, want, extra = 4, limit = 150, tolerance = 1e-3, enough, progress }) {
  const m = want + extra, make = () => hold.apply(Float64Array.from({ length: size }, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }));
  let seed = 20250613;
  const wrap = (x) => ({ x, a: hold.apply(A(x, new Float64Array(size))), b: hold.apply(B(x, new Float64Array(size))) });
  const mixTo = (list, k) => ({ x: blend(list.map((v) => v.x), k, size), a: blend(list.map((v) => v.a), k, size), b: blend(list.map((v) => v.b), k, size) });
  // Base ortonormal em B, sem as direções repetidas
  const ritz = (list, take) => {
    const n = list.length, gb = new Float64Array(n * n), ga = new Float64Array(n * n);
    const scale = list.map((v) => 1 / Math.sqrt(Math.max(1e-300, dot(v.x, v.b))));
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { gb[i * n + j] = gb[j * n + i] = dot(list[i].x, list[j].b) * scale[i] * scale[j]; ga[i * n + j] = ga[j * n + i] = ((dot(list[i].x, list[j].a) + dot(list[j].x, list[i].a)) / 2) * scale[i] * scale[j]; }
    const e = symmetric(gb, n), keep = e.values.map((v, i) => [v, i]).filter(([v]) => v > e.values[n - 1] * 1e-11), k = keep.length, T = keep.map(([v, i]) => e.vectors[i].map((x) => x / Math.sqrt(v))), h = new Float64Array(k * k);
    for (let i = 0; i < k; i++) { const row = new Float64Array(n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) row[c] += T[i][r] * ga[r * n + c]; for (let j = 0; j < k; j++) h[i * k + j] = dot(row, T[j]); }
    const s = symmetric(h, k);
    return s.vectors.slice(0, take).map((y, i) => { const c = new Float64Array(n); for (let j = 0; j < k; j++) for (let r = 0; r < n; r++) c[r] += y[j] * T[j][r]; return { value: s.values[i], c: c.map((v, r) => v * scale[r]) }; });
  };
  let X = [];
  { const z = new Float64Array(size), start = Array.from({ length: m }, () => { const v = make(); prepare(v, z); return wrap(Float64Array.from(z)); }); X = ritz(start, m).map((r) => ({ ...mixTo(start, r.c), value: r.value })); }
  let P = [], steps = 0, worst = Infinity;
  for (; steps < limit; steps++) {
    const W = [], errors = [];
    X.forEach((v, i) => {
      const r = new Float64Array(size);
      for (let j = 0; j < size; j++) r[j] = v.a[j] - v.value * v.b[j];
      const e = Math.sqrt(dot(r, r)) / (Math.sqrt(dot(v.a, v.a)) + Math.abs(v.value) * Math.sqrt(dot(v.b, v.b)) || 1);
      if (i < want) errors.push(e);
      if (e > tolerance * 0.3) W.push(wrap(Float64Array.from(prepare(r, new Float64Array(size)))));
    });
    worst = Math.max(...errors);
    progress?.(Math.min(0.99, Math.max(steps / limit, 1 - Math.log(Math.max(worst / tolerance, 1)) / Math.log(1 / tolerance))));
    if (worst < tolerance || !W.length || enough?.(X, steps)) break;
    const all = [...X, ...W, ...P], found = ritz(all, m);
    P = found.map((r) => mixTo(all.slice(X.length), r.c.slice(X.length)));
    X = found.map((r, i) => { const part = mixTo(X, r.c.slice(0, X.length)); for (const key of ["x", "a", "b"]) { const to = part[key], from = P[i][key]; for (let j = 0; j < size; j++) to[j] += from[j]; } return { ...part, value: r.value }; });
  }
  return { values: X.slice(0, want).map((v) => v.value), vectors: X.slice(0, want).map((v) => v.x), steps, error: worst };
}

/* ---------------- estudos ---------------- */
const sum3 = (x) => { const s = [0, 0, 0]; for (let i = 0; i < x.length; i++) s[i % 3] += x[i]; return s; };
// loads: [{ faces, force | pressure }], gravity: [x, y, z] em mm/s²
export function loadVector(mesh, materials, loads, gravity) {
  const f = new Float64Array(mesh.n * 3);
  for (const l of loads) surfaceLoad(mesh, l.faces, l, f);
  if (gravity) gravityLoad(mesh, materials, gravity, f);
  return f;
}
export function staticStudy(mesh, materials, { supports, loads = [], gravity, temps, progress = () => {} }) {
  const pattern = patternOf(mesh), hold = holder(mesh, supports), K = stiffness(mesh, pattern, materials);
  progress(0.15);
  const f = loadVector(mesh, materials, loads, gravity), applied = sum3(f);
  if (temps) heatLoad(mesh, materials, temps, f);
  const prepare = preconditioner(K, mesh.p, hold);
  progress(0.25);
  const out = conjugate({ apply: (x, y) => multiply(K, x, y), prepare, hold, b: f, progress: (v) => progress(0.25 + v * 0.65) });
  if (out.error > 1e-4) throw new Error("o cálculo não fechou: confira se os apoios seguram a peça em todas as direções");
  const stress = nodalStress(mesh, materials, out.x, temps), reaction = multiply(K, out.x, new Float64Array(f.length));
  for (let i = 0; i < f.length; i++) reaction[i] -= f[i];
  return { u: out.x, ...stress, applied, reaction: sum3(reaction), steps: out.steps, K, pattern, hold, prepare, f };
}
// Três translações e três giros, ortonormais em relação à massa: { x, b = M x }
function rigidModes({ n, p }, M) {
  const list = [];
  for (let m = 0; m < 6; m++) {
    const x = new Float64Array(n * 3), b = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { const X = p[i * 3], Y = p[i * 3 + 1], Z = p[i * 3 + 2]; x.set([[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, -Z, Y], [Z, 0, -X], [-Y, X, 0]][m], i * 3); }
    for (let pass = 0; pass < 2; pass++) for (const r of list) { const d = dot(r.b, x); for (let i = 0; i < x.length; i++) x[i] -= d * r.x[i]; }
    multiply(M, x, b);
    const s = 1 / Math.sqrt(dot(x, b));
    for (let i = 0; i < x.length; i++) { x[i] *= s; b[i] *= s; }
    list.push({ x, b });
  }
  return list;
}
export function modalStudy(mesh, materials, { supports, want = 6, progress = () => {} }) {
  const pattern = patternOf(mesh), hold = supports.length ? holder(mesh, supports) : FREE, K = stiffness(mesh, pattern, materials), M = massMatrix(mesh, pattern, materials);
  // Peça solta: um empurrão pequeno em todos os valores, tirado no fim
  const free = !hold.size, spread = [0, 1, 2].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < mesh.p.length; i += 3) { a = Math.min(a, mesh.p[i]); b = Math.max(b, mesh.p[i]); } return b - a; }), m = materials[0], shift = ((m.E / m.rho) / Math.max(...spread) ** 2) * (free ? 0.01 : 1e-7) * Math.min(1, (Math.min(...spread) / Math.max(...spread)) ** 2 * 10);
  const plain = preconditioner(K, mesh.p, hold, { shift, M }), t = new Float64Array(mesh.n * 3), rigid = free ? rigidModes(mesh, M) : [];
  // Os seis movimentos sem deformação já são conhecidos: saem de cada vetor em vez de serem procurados
  const prepare = (r, z) => { plain(r, z); for (const { x, b } of rigid) { const d = dot(b, z); for (let i = 0; i < z.length; i++) z[i] -= d * x[i]; } return z; };
  progress(0.15);
  const out = lowest({ A: (x, y) => { multiply(K, x, y); multiply(M, x, t); for (let i = 0; i < y.length; i++) y[i] += shift * t[i]; return y; }, B: (x, y) => multiply(M, x, y), prepare, hold, size: mesh.n * 3, want, progress: (v) => progress(0.15 + v * 0.85) });
  const modes = out.values.map((v, i) => ({ hz: Math.sqrt(Math.max(0, v - shift)) / (2 * Math.PI), u: out.vectors[i] }));
  return { modes, free, steps: out.steps, error: out.error };
}
export function bucklingStudy(mesh, materials, { want = 3, progress = () => {}, ...rest }) {
  const s = staticStudy(mesh, materials, { ...rest, progress: (v) => progress(v * 0.4) }), S = geometric(mesh, s.pattern, materials, s.u, rest.temps);
  // −S x = μ K x: os maiores μ são as menores cargas (carga crítica = 1/μ)
  const out = lowest({ A: (x, y) => multiply(S, x, y), B: (x, y) => multiply(s.K, x, y), prepare: s.prepare, hold: s.hold, size: mesh.n * 3, want, limit: 120, tolerance: 2e-3, enough: (X, step) => step > 25 && X[0].value > -1e-5, progress: (v) => progress(0.4 + v * 0.6) });
  return { static: s, modes: out.values.map((v, i) => ({ factor: v < 0 ? -1 / v : Infinity, u: out.vectors[i] })).filter((m) => Number.isFinite(m.factor) && m.factor < 1e5), steps: out.steps };
}
// fixed: [{ faces, t }], flux: [{ faces, watts }], air: [{ faces, h (W/m²K), t }]; faces null: toda a superfície livre
const FILM = [[6, -1, -1, 0, -4, 0], [-1, 6, -1, 0, 0, -4], [-1, -1, 6, -4, 0, 0], [0, 0, -4, 32, 16, 16], [-4, 0, 0, 16, 32, 16], [0, -4, 0, 16, 16, 32]];
export function thermalStudy(mesh, materials, { fixed = [], flux = [], air = [], progress = () => {} }) {
  const pattern = patternOf(mesh), K = conduction(mesh, pattern, materials), b = new Float64Array(mesh.n), set = new Map(), used = new Set([...fixed, ...flux, ...air].flatMap((x) => x.faces || []));
  const listOf = (x) => (x.faces ? patch(mesh, x.faces).list : [...mesh.face.keys()].filter((i) => !used.has(mesh.face[i])));
  const pure = Float64Array.from(K.val), films = [];
  for (const x of flux) { const { list, area } = patch(mesh, x.faces); for (const i of list) for (let a = 3; a < 6; a++) b[mesh.skin[i * 6 + a]] += (x.watts * areaOf(mesh, i)[3]) / area / 3; }
  const index = (i, j) => { let a = pattern.row[i], c = pattern.row[i + 1] - 1; while (a < c) { const m = (a + c) >> 1; if (pattern.col[m] < j) a = m + 1; else c = m; } return a; };
  for (const x of air) { const h = x.h * 1e-6, list = listOf(x); films.push([x, h, list]); for (const i of list) { const A = areaOf(mesh, i)[3], v = [...mesh.skin.subarray(i * 6, i * 6 + 6)]; for (let a = 0; a < 6; a++) { for (let c = 0; c < 6; c++) K.val[index(v[a], v[c])] += (h * A * FILM[a][c]) / 180; if (a > 2) b[v[a]] += (h * A * x.t) / 3; } } }
  for (const x of fixed) for (const i of patch(mesh, x.faces).list) for (let a = 0; a < 6; a++) set.set(mesh.skin[i * 6 + a], x.t);
  const hold = { apply(x) { for (const v of set.keys()) x[v] = 0; return x; } }, t = new Float64Array(mesh.n), first = fixed[0]?.t ?? air[0]?.t ?? 20;
  t.fill(first);
  for (const [v, x] of set) t[v] = x;
  const out = conjugate({ apply: (x, y) => multiply(K, x, y), prepare: preconditioner(K, mesh.p, hold), hold, b, x: t, tolerance: 1e-9, progress });
  // Quando a parte de b que sobra é só dos nós presos, o tamanho do erro é medido pelo começo: confere pelo calor
  const heat = multiply({ ...K, val: pure }, t, new Float64Array(mesh.n));
  let into = 0;
  for (const v of set.keys()) into += heat[v];
  const airs = films.map(([x, h, list]) => list.reduce((s, i) => { const A = areaOf(mesh, i)[3]; let m = 0; for (let a = 3; a < 6; a++) m += t[mesh.skin[i * 6 + a]] / 3; return s + h * A * (m - x.t); }, 0));
  // Fluxo de calor nos nós, em W/m²
  const flow = new Float64Array(mesh.n), weight = new Float64Array(mesh.n), G = new Float64Array(12), g = new Float64Array(30), q = new Float64Array(mesh.n * 3);
  for (let e = 0; e < mesh.count; e++) { const w = base(mesh, e, G), k = materials[mesh.part[e]].k; for (let a = 0; a < 10; a++) { slopes(G, NODES[a], g); const v = mesh.e[e * 10 + a]; weight[v] += w; for (let c = 0; c < 10; c++) for (let j = 0; j < 3; j++) q[v * 3 + j] -= w * k * g[c * 3 + j] * t[mesh.e[e * 10 + c]]; } }
  for (let i = 0; i < mesh.n; i++) flow[i] = (Math.hypot(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]) / weight[i]) * 1e6;
  return { t, flow, into, air: airs, steps: out.steps };
}

/* ---------------- impacto ---------------- */
const envelope = (into, now) => { for (let i = 0; i < now.length; i++) if (now[i] > into[i]) into[i] = now[i]; };
const largest = (u) => { let m = 0; for (let i = 0; i < u.length; i += 3) m = Math.max(m, u[i] ** 2 + u[i + 1] ** 2 + u[i + 2] ** 2); return Math.sqrt(m); };
// Queda num piso rígido: `down` direção da queda, `speed` em mm/s
export function dropStudy(mesh, materials, { down, speed, gravity = 9810, progress = () => {}, frames = 60 }) {
  const pattern = patternOf(mesh), K = stiffness(mesh, pattern, materials), n = mesh.n, m = lumped(mesh, materials), real = m.reduce((a, b) => a + b, 0);
  // Passo de tempo: poucos nós muito rígidos ganham massa para não segurar o cálculo todo
  const step = new Float64Array(n);
  for (let i = 0; i < n; i++) { let worst = 0; for (let a = 0; a < 3; a++) { let s = 0; for (let j = K.row[i]; j < K.row[i + 1]; j++) for (let b = 0; b < 3; b++) s += Math.abs(K.val[j * 9 + a * 3 + b]); worst = Math.max(worst, s); } step[i] = 2 * Math.sqrt(m[i] / worst); }
  const dt = [...step].sort((a, b) => a - b)[Math.floor(n * 0.03)] * 1.05;
  for (let i = 0; i < n; i++) if (step[i] < dt) m[i] *= (dt / step[i]) ** 2;
  const added = m.reduce((a, b) => a + b, 0) / real - 1;
  const u = new Float64Array(n * 3), v = new Float64Array(n * 3), F = new Float64Array(n * 3), gap = new Float64Array(n);
  let low = -Infinity, long = 0;
  for (let i = 0; i < n; i++) { v.set(down.map((d) => d * speed), i * 3); gap[i] = down[0] * mesh.p[i * 3] + down[1] * mesh.p[i * 3 + 1] + down[2] * mesh.p[i * 3 + 2]; low = Math.max(low, gap[i]); long = Math.max(long, -gap[i]); }
  for (let i = 0; i < n; i++) gap[i] = low - gap[i];
  const soft = Math.min(...materials.map((x) => Math.sqrt(x.E / x.rho))), size = low + long || 1, stop = Math.min(400000, Math.ceil(((size / soft) * 400) / dt));
  let every = Math.max(1, Math.round((size / soft) * 0.12 / dt)), history = [], list = [], quiet = 0, impulse = 0, count = 0, s = 0, peak = 0, touched = false;
  const vmax = new Float64Array(n), use = new Float64Array(n);
  let top = { value: 0, time: 0 };
  const snap = (time) => {
    const r = nodalStress(mesh, materials, u, null, false), value = r.vm.reduce((a, b) => Math.max(a, b), 0);
    envelope(vmax, r.vm);
    envelope(use, r.use);
    if (value > top.value) top = { value, time };
    // Para a tela: deformação sem a queda junto
    list.push({ time, u: Float32Array.from(u), vm: Float32Array.from(r.vm) });
    if (list.length > frames) { list = list.filter((_, i) => !(i & 1)); every *= 2; }
    return value;
  };
  let value = snap(0);
  for (s = 1; s <= stop; s++) {
    multiply(K, u, F);
    let push = 0, out = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 3, w = dt / m[i];
      for (let k = 0; k < 3; k++) { v[a + k] += (gravity * down[k]) * dt - F[a + k] * w; }
      const speedDown = v[a] * down[0] + v[a + 1] * down[1] + v[a + 2] * down[2], at = u[a] * down[0] + u[a + 1] * down[1] + u[a + 2] * down[2], over = at + speedDown * dt - gap[i];
      if (over > 0) { const fix = over / dt; for (let k = 0; k < 3; k++) v[a + k] -= fix * down[k]; push += m[i] * fix; }
      for (let k = 0; k < 3; k++) u[a + k] += v[a + k] * dt;
      out += m[i] * (v[a] * down[0] + v[a + 1] * down[1] + v[a + 2] * down[2]);
    }
    impulse += push;
    count++;
    if (push) { touched = true; quiet = 0; } else if (touched) quiet++;
    if (s % every === 0) {
      const time = s * dt, force = impulse / (count * dt);
      value = snap(time);
      history.push([time * 1000, force, value]);
      peak = Math.max(peak, force);
      impulse = count = 0;
      // Quando já subiu e largou o piso, acabou
      if (touched && out < 0 && quiet * dt > Math.max((size / soft) * 1.5, s * dt * 0.1)) break;
      progress(Math.min(0.98, Math.max(s / stop, 0.5 * (1 - out / (real * speed)))));
    }
  }
  return { frames: list, history, vm: vmax, use, peak, top, time: s * dt, added, rebound: s <= stop };
}
// Carga que varia no tempo sobre a peça apoiada. shape(t) multiplica as cargas; `ends`: duração em s
export function pulseStudy(mesh, materials, { supports, loads, gravity, curve, ends, steps = 120, damping = 0.02, progress = () => {} }) {
  const pattern = patternOf(mesh), hold = holder(mesh, supports), K = stiffness(mesh, pattern, materials), M = massMatrix(mesh, pattern, materials), n = mesh.n * 3, f = loadVector(mesh, materials, loads, gravity);
  const dt = ends / steps, a0 = 4 / dt ** 2, mix = matrix(pattern, 3);
  // Amortecimento: fração `damping` do crítico na frequência principal, estimada pela resposta parada
  const plain = preconditioner(K, mesh.p, hold), still = conjugate({ apply: (x, y) => multiply(K, x, y), prepare: plain, hold, b: f, tolerance: 1e-6 }).x, t = new Float64Array(n);
  const energy = dot(multiply(K, still, t), still), weight = dot(multiply(M, still, t), still), omega = Math.sqrt(energy / (weight || 1)), beta = (2 * damping) / (omega || 1), c = 1 + (2 * beta) / dt;
  for (let j = 0; j < pattern.col.length; j++) for (let k = 0; k < 9; k++) mix.val[j * 9 + k] = K.val[j * 9 + k] * c + (k % 4 ? 0 : a0 * M.val[j]);
  const prepare = preconditioner(mix, mesh.p, hold), u = new Float64Array(n), v = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n), q = new Float64Array(n), vm = new Float64Array(mesh.n), use = new Float64Array(mesh.n), frames = [{ time: 0, u: new Float32Array(n), vm: new Float32Array(mesh.n) }], history = [[0, 0, 0]];
  let top = { value: 0, time: 0 }, x = new Float64Array(n);
  for (let s = 1; s <= steps; s++) {
    const time = s * dt, load = curve(time);
    for (let i = 0; i < n; i++) q[i] = a0 * u[i] + (4 / dt) * v[i] + a[i];
    multiply(M, q, b);
    for (let i = 0; i < n; i++) q[i] = beta * ((2 / dt) * u[i] + v[i]);
    multiply(K, q, t);
    for (let i = 0; i < n; i++) { b[i] += t[i] + load * f[i]; x[i] = u[i] + dt * v[i]; }
    conjugate({ apply: (p, y) => multiply(mix, p, y), prepare, hold, b, x, tolerance: 1e-5 });
    for (let i = 0; i < n; i++) { const next = a0 * (x[i] - u[i]) - (4 / dt) * v[i] - a[i]; v[i] += (dt / 2) * (a[i] + next); a[i] = next; u[i] = x[i]; }
    const r = nodalStress(mesh, materials, u, null, false), value = r.vm.reduce((m, y) => Math.max(m, y), 0);
    envelope(vm, r.vm);
    envelope(use, r.use);
    if (value > top.value) top = { value, time };
    history.push([time * 1000, largest(u), value]);
    if (!(s % Math.ceil(steps / 60))) frames.push({ time, u: Float32Array.from(u), vm: Float32Array.from(r.vm) });
    progress(s / steps);
  }
  return { frames, history, vm, use, top, still: largest(still), hz: omega / (2 * Math.PI) };
}
