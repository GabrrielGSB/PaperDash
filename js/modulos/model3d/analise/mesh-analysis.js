// Análises sobre a malha da peça: curvatura, espessura de parede, alcance da ferramenta e distância entre malhas.
// A malha é a da cena: { p, n, t } com uma normal por vértice (faces diferentes não dividem vértices).
import { at, diagonal, makeMesh, weld } from "../motor/mesh-core.js";
import { Tree } from "../motor/mesh-edit.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const at3 = (list, i) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]];
export const treeOf = (p, t) => { const raw = makeMesh(p, t); return new Tree(weld(raw, diagonal(raw) * 1e-6)); };

// Divide as arestas compridas até a malha ter perto de `wanted` vértices
export function refined({ p, n, t }, wanted) {
  let area = 0;
  for (let i = 0; i < t.length; i += 3) { const a = at3(p, t[i]); area += Math.hypot(...cross(sub(at3(p, t[i + 1]), a), sub(at3(p, t[i + 2]), a))) / 2; }
  const size = Math.sqrt((area / wanted) * 1.6), P = Array.from(p), N = Array.from(n);
  let T = Array.from(t);
  for (let round = 0; round < 24; round++) {
    const middle = new Map(), next = [];
    const split = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      if (middle.has(key)) return middle.get(key);
      let id = -1;
      if (Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > size) {
        id = P.length / 3;
        for (let k = 0; k < 3; k++) P.push((P[a * 3 + k] + P[b * 3 + k]) / 2);
        N.push(...unit([0, 1, 2].map((k) => N[a * 3 + k] + N[b * 3 + k])));
      }
      middle.set(key, id);
      return id;
    };
    for (let i = 0; i < T.length; i += 3) {
      const v = [T[i], T[i + 1], T[i + 2]], m = [split(v[0], v[1]), split(v[1], v[2]), split(v[2], v[0])], count = m.filter((x) => x >= 0).length;
      if (!count) next.push(...v);
      else if (count === 3) next.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
      else {
        const s = count === 1 ? m.findIndex((x) => x >= 0) : (m.findIndex((x) => x < 0) + 1) % 3, [a, b, c] = [v[s], v[(s + 1) % 3], v[(s + 2) % 3]], x = m[s], y = m[(s + 1) % 3];
        if (count === 1) next.push(a, x, c, x, b, c);
        else next.push(x, b, y, a, x, y, a, y, c);
      }
    }
    if (next.length === T.length) break;
    T = next;
  }
  return { p: Float64Array.from(P), n: Float64Array.from(N), t: Uint32Array.from(T) };
}

// Curvaturas principais em cada vértice, das normais exatas: { max, min } em 1/mm (positivo: para fora, convexo)
export function curvature({ p, n, t }) {
  const count = p.length / 3, sum = new Float64Array(count * 6), weight = new Float64Array(count), max = new Float32Array(count), min = new Float32Array(count);
  for (let f = 0; f < t.length; f += 3) {
    const v = [t[f], t[f + 1], t[f + 2]], P = v.map((i) => at3(p, i)), N = v.map((i) => at3(n, i)), e = [sub(P[1], P[0]), sub(P[2], P[1]), sub(P[0], P[2])], normal = cross(e[0], e[1]), area = Math.hypot(...normal);
    if (area < 1e-12) continue;
    const longest = e.reduce((a, b) => (Math.hypot(...a) > Math.hypot(...b) ? a : b)), x = unit(longest), y = unit(cross(normal, x));
    // Forma [a b; b c]: a variação da normal ao longo de cada lado, por mínimos quadrados
    let m00 = 0, m01 = 0, m11 = 0, m12 = 0, m22 = 0, r0 = 0, r1 = 0, r2 = 0;
    for (let k = 0; k < 3; k++) {
      const u = dot(e[k], x), w = dot(e[k], y), d = sub(N[(k + 1) % 3], N[k]), du = dot(d, x), dw = dot(d, y);
      m00 += u * u; m01 += u * w; m11 += u * u + w * w; m12 += u * w; m22 += w * w;
      r0 += u * du; r1 += w * du + u * dw; r2 += w * dw;
    }
    // [m00 m01 0; m01 m11 m12; 0 m12 m22]
    const det = m00 * (m11 * m22 - m12 * m12) - m01 * m01 * m22;
    if (Math.abs(det) < 1e-18 * (m11 ** 3 || 1)) continue;
    const a = (r0 * (m11 * m22 - m12 * m12) - m01 * (r1 * m22 - m12 * r2)) / det, b = (m00 * (r1 * m22 - r2 * m12) - r0 * m01 * m22) / det, c = (m00 * (m11 * r2 - m12 * r1) - m01 * m01 * r2 + r0 * m01 * m12) / det;
    // No espaço: a·xx + b·(xy+yx) + c·yy, somado nos três vértices
    const tensor = [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]].map(([i, j]) => a * x[i] * x[j] + b * (x[i] * y[j] + x[j] * y[i]) + c * y[i] * y[j]);
    for (const i of v) { weight[i] += area; for (let k = 0; k < 6; k++) sum[i * 6 + k] += tensor[k] * area; }
  }
  for (let i = 0; i < count; i++) {
    if (!weight[i]) continue;
    const N = unit(at3(n, i)), x = unit(cross(N, Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), y = cross(N, x), s = Array.from({ length: 6 }, (_, k) => sum[i * 6 + k] / weight[i]);
    const by = (u, w) => s[0] * u[0] * w[0] + s[1] * u[1] * w[1] + s[2] * u[2] * w[2] + s[3] * (u[0] * w[1] + u[1] * w[0]) + s[4] * (u[0] * w[2] + u[2] * w[0]) + s[5] * (u[1] * w[2] + u[2] * w[1]);
    const a = by(x, x), b = by(x, y), c = by(y, y), mid = (a + c) / 2, r = Math.hypot((a - c) / 2, b);
    max[i] = mid + r;
    min[i] = mid - r;
  }
  return { max, min };
}

// Vértices um pouco para dentro do triângulo deles: em cima da aresta o raio correria pela face vizinha
const nudged = ({ p, t }) => {
  const count = p.length / 3, out = new Float64Array(p), done = new Uint8Array(count);
  for (let f = 0; f < t.length; f += 3) for (let k = 0; k < 3; k++) {
    const v = t[f + k];
    if (done[v]) continue;
    done[v] = 1;
    for (let c = 0; c < 3; c++) out[v * 3 + c] += ((p[t[f] * 3 + c] + p[t[f + 1] * 3 + c] + p[t[f + 2] * 3 + c]) / 3 - p[v * 3 + c]) * 0.03;
  }
  return out;
};

// Espessura em cada ponto: até a parede oposta, olhando para dentro
export function thickness(mesh, tree, step) {
  const q = nudged(mesh), count = q.length / 3, values = new Float32Array(count), eps = Math.max(1e-5, diagonal(tree.m) * 1e-6);
  let least = Infinity, where = null;
  for (let i = 0; i < count; i++) {
    if (step && i % 2000 === 0) step(i / count);
    const n = unit(at3(mesh.n, i)), a = at3(q, i), dir = n.map((v) => -v), { first } = tree.cast(a.map((v, k) => v - n[k] * eps), dir);
    values[i] = Number.isFinite(first) ? first + eps : 0;
    if (values[i] > eps * 3 && values[i] < least) { least = values[i]; where = [a, a.map((v, k) => v - n[k] * values[i])]; }
  }
  return { values, least, where };
}

// Maior (ou menor, com sign −1) valor do mapa num disco de raio r em volta de cada ponto
function disc(map, w, h, r, sign) {
  const out = new Float32Array(w * h).fill(-Infinity), levels = Math.floor(Math.log2(2 * r + 1)) + 1, table = [new Float32Array(map.length)];
  for (let i = 0; i < map.length; i++) table[0][i] = map[i] * sign;
  for (let l = 1; l < levels; l++) {
    const from = table[l - 1], to = new Float32Array(map.length), half = 1 << (l - 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) to[y * w + x] = Math.max(from[y * w + x], x + half < w ? from[y * w + x + half] : -Infinity);
    table.push(to);
  }
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const reach = Math.floor(Math.sqrt(r * r - dy * dy));
    for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) {
      const row = (y + dy) * w;
      for (let x = 0; x < w; x++) {
        const a = Math.max(0, x - reach), b = Math.min(w - 1, x + reach), l = 31 - Math.clz32(b - a + 1), v = Math.max(table[l][row + a], table[l][row + b - (1 << l) + 1]);
        if (v > out[y * w + x]) out[y * w + x] = v;
      }
    }
  }
  if (sign < 0) for (let i = 0; i < out.length; i++) out[i] = -out[i];
  return out;
}

// A ferramenta (cilindro de raio r) chega em cada ponto por alguma das direções? 1 alcança, 0 não. `dirs`: de onde ela vem.
// Por direção: o relevo visto dali, até onde a ferramenta desce em cada lugar e o que sobra depois que ela passa por tudo
export function access(mesh, tree, dirs, r, step, cells = 360) {
  const q = nudged(mesh), count = q.length / 3, values = new Float32Array(count), m = tree.m, size = diagonal(m);
  dirs.forEach((d, turn) => {
    const z = unit(d), x = unit(cross(z, Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), y = cross(z, x), total = m.p.length / 3, P = new Float64Array(m.p.length);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < total; i++) { const v = at(m, i); P[i * 3] = dot(v, x); P[i * 3 + 1] = dot(v, y); P[i * 3 + 2] = dot(v, z); x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
    // Em volta da peça a ferramenta passa livre: a folga precisa caber nela
    const px = Math.max((x1 - x0 + 2 * r) / cells, (y1 - y0 + 2 * r) / cells, 1e-6), rp = r / px, pad = Math.ceil(rp) + 3, w = Math.ceil((x1 - x0) / px) + 2 * pad, h = Math.ceil((y1 - y0) / px) + 2 * pad, ox = x0 - pad * px, oy = y0 - pad * px, map = new Float32Array(w * h).fill(-1e30);
    for (let f = 0; f < m.t.length; f += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = m.t[f + k] * 3; return [(P[v] - ox) / px, (P[v + 1] - oy) / px, P[v + 2]]; });
      const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (det <= 1e-9) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)); j <= Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5)); j++) for (let i = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)); i <= Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)); i++) {
        const u = i + 0.5 - a[0], v = j + 0.5 - a[1], s = (u * (c[1] - a[1]) - v * (c[0] - a[0])) / det, t = (v * (b[0] - a[0]) - u * (b[1] - a[1])) / det;
        if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
        const height = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]);
        if (height > map[j * w + i]) map[j * w + i] = height;
      }
    }
    step?.((turn + 0.3) / dirs.length);
    const left = rp >= 0.5 ? disc(disc(map, w, h, rp, 1), w, h, rp, -1) : map;
    step?.((turn + 0.9) / dirs.length);
    for (let i = 0; i < count; i++) {
      if (values[i]) continue;
      const n = unit(at3(mesh.n, i)), up = dot(n, z);
      if (up < -0.01) continue;
      // Parede: olha logo ao lado dela, do lado de fora
      const p = at3(q, i), side = n.map((v, k) => v - z[k] * up), lateral = Math.hypot(...side), out = lateral > 0.05 ? (1.6 * px) / lateral : 0;
      const a = Math.floor((dot(p, x) + dot(side, x) * out - ox) / px), b = Math.floor((dot(p, y) + dot(side, y) * out - oy) / px);
      if (a < 0 || b < 0 || a >= w || b >= h || left[b * w + a] <= dot(p, z) + size * 1e-4 + px * lateral * 0.5) values[i] = 1;
    }
  });
  return values;
}

// Menor distância entre duas malhas, dos vértices e dos meios das arestas de uma até a outra
export function meshDistance(A, B) {
  const ta = new Tree(A), tb = new Tree(B);
  let best = { distance: Infinity, a: null, b: null };
  for (const [m, other, swap] of [[A, tb, false], [B, ta, true]]) {
    const test = (q) => { const c = other.closest(q, best.distance); if (c && c.distance < best.distance) best = { distance: c.distance, a: swap ? c.point : q, b: swap ? q : c.point }; };
    for (let i = 0; i < m.p.length / 3; i++) test(at(m, i));
    for (let i = 0; i < m.t.length; i += 3) for (let k = 0; k < 3; k++) { const p = at(m, m.t[i + k]), q = at(m, m.t[i + ((k + 1) % 3)]); for (const s of [0.25, 0.5, 0.75]) test(p.map((v, c) => v + (q[c] - v) * s)); }
  }
  // Uma dentro da outra
  if (ta.inside(at(B, 0)) || tb.inside(at(A, 0))) best = { ...best, distance: 0 };
  return best;
}
