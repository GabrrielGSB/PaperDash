// Malhas: árvore de caixas, reduzir triângulos, refazer triângulos e operações booleanas.
import { at, axesOf, bounds, contains, diagonal, inside2, area2, inspect, join, makeMesh, nextSide, normalOf, pieces, pick, triangulate2, twins, weld } from "./mesh-core.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/* ---------------- árvore de caixas ---------------- */
export class Tree {
  constructor(m) {
    this.m = m;
    const count = m.t.length / 3;
    this.order = Uint32Array.from({ length: count }, (_, i) => i);
    this.box = new Float64Array(count * 6);
    const middle = new Float64Array(count * 3);
    for (let f = 0; f < count; f++) {
      for (let k = 0; k < 3; k++) {
        const v = [m.p[m.t[f * 3] * 3 + k], m.p[m.t[f * 3 + 1] * 3 + k], m.p[m.t[f * 3 + 2] * 3 + k]];
        this.box[f * 6 + k] = Math.min(...v);
        this.box[f * 6 + 3 + k] = Math.max(...v);
        middle[f * 3 + k] = (v[0] + v[1] + v[2]) / 3;
      }
    }
    this.nodes = []; // [min×3, max×3, começo, quantos (0: tem filhos), filho a, filho b]
    const build = (from, size) => {
      const node = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, from, size, 0, 0], id = this.nodes.push(node) - 1;
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = from; i < from + size; i++) {
        const f = this.order[i];
        for (let k = 0; k < 3; k++) {
          node[k] = Math.min(node[k], this.box[f * 6 + k]);
          node[k + 3] = Math.max(node[k + 3], this.box[f * 6 + 3 + k]);
          low[k] = Math.min(low[k], middle[f * 3 + k]);
          high[k] = Math.max(high[k], middle[f * 3 + k]);
        }
      }
      if (size <= 6) return id;
      const spread = high.map((v, k) => v - low[k]), axis = spread.indexOf(Math.max(...spread)), cut = (low[axis] + high[axis]) / 2;
      let i = from, j = from + size - 1;
      while (i <= j) {
        if (middle[this.order[i] * 3 + axis] < cut) i++;
        else { const s = this.order[i]; this.order[i] = this.order[j]; this.order[j--] = s; }
      }
      const half = i === from || i === from + size ? size >> 1 : i - from;
      node[7] = 0;
      node[8] = build(from, half);
      node[9] = build(from + half, size - half);
      return id;
    };
    if (count) build(0, count);
  }

  // Triângulos cuja caixa toca a caixa pedida
  touching(min, max, visit) {
    const stack = this.nodes.length ? [0] : [];
    while (stack.length) {
      const n = this.nodes[stack.pop()];
      if (n[0] > max[0] || n[1] > max[1] || n[2] > max[2] || n[3] < min[0] || n[4] < min[1] || n[5] < min[2]) continue;
      if (!n[7]) { stack.push(n[8], n[9]); continue; }
      for (let i = n[6]; i < n[6] + n[7]; i++) {
        const f = this.order[i], b = this.box, o = f * 6;
        if (b[o] <= max[0] && b[o + 1] <= max[1] && b[o + 2] <= max[2] && b[o + 3] >= min[0] && b[o + 4] >= min[1] && b[o + 5] >= min[2]) visit(f);
      }
    }
  }

  // Ponto da malha mais perto de q: { point, face, distance }
  closest(q, limit = Infinity) {
    let best = null, d2 = limit * limit;
    const far = (n) => { let s = 0; for (let k = 0; k < 3; k++) { const d = Math.max(n[k] - q[k], 0, q[k] - n[k + 3]); s += d * d; } return s; };
    const visit = (id) => {
      const n = this.nodes[id];
      if (n[7]) {
        for (let i = n[6]; i < n[6] + n[7]; i++) {
          const f = this.order[i], c = closestOnTriangle(q, at(this.m, this.m.t[f * 3]), at(this.m, this.m.t[f * 3 + 1]), at(this.m, this.m.t[f * 3 + 2]));
          const d = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2;
          if (d < d2) { d2 = d; best = { point: c, face: f }; }
        }
        return;
      }
      const a = far(this.nodes[n[8]]), b = far(this.nodes[n[9]]);
      for (const [d, child] of a < b ? [[a, n[8]], [b, n[9]]] : [[b, n[9]], [a, n[8]]]) if (d < d2) visit(child);
    };
    if (this.nodes.length) visit(0);
    return best && { ...best, distance: Math.sqrt(d2) };
  }

  // Quantas vezes uma reta que sai de q atravessa a malha (com sinal), e a distância até a primeira
  // `hits`: lista que recebe a distância de cada travessia
  cast(q, dir, hits) {
    let count = 0, first = Infinity, unsure = false;
    const stack = this.nodes.length ? [0] : [], inverse = dir.map((v) => 1 / v);
    while (stack.length) {
      const n = this.nodes[stack.pop()];
      let near = 0, away = Infinity;
      for (let k = 0; k < 3; k++) {
        const a = (n[k] - q[k]) * inverse[k], b = (n[k + 3] - q[k]) * inverse[k];
        near = Math.max(near, Math.min(a, b));
        away = Math.min(away, Math.max(a, b));
      }
      if (near > away * (1 + 1e-12)) continue;
      if (!n[7]) { stack.push(n[8], n[9]); continue; }
      for (let i = n[6]; i < n[6] + n[7]; i++) {
        const f = this.order[i], a = at(this.m, this.m.t[f * 3]), e1 = sub(at(this.m, this.m.t[f * 3 + 1]), a), e2 = sub(at(this.m, this.m.t[f * 3 + 2]), a);
        const h = cross(dir, e2), det = dot(e1, h);
        if (Math.abs(det) < 1e-14) continue;
        const s = sub(q, a), u = dot(s, h) / det;
        if (u < -1e-9 || u > 1 + 1e-9) continue;
        const w = cross(s, e1), v = dot(dir, w) / det;
        if (v < -1e-9 || u + v > 1 + 1e-9) continue;
        const t = dot(e2, w) / det;
        if (t <= 0) continue;
        if (Math.min(u, v, 1 - u - v) < 1e-7) unsure = true; // passou por uma aresta
        count += det > 0 ? 1 : -1;
        first = Math.min(first, t);
        hits?.push(t);
      }
    }
    return { count, first, unsure };
  }

  // Onde o segmento que sai de q atravessa a malha, em ordem
  crossings(q, dir, length) {
    const hits = [];
    this.cast(q, dir, hits);
    return hits.filter((t) => t < length).sort((a, b) => a - b).filter((t, i, list) => !i || t - list[i - 1] > 1e-6);
  }

  inside(q) {
    for (const dir of [[0.5773, 0.5211, 0.6286], [-0.3123, 0.8121, 0.4929], [0.7071, -0.6113, 0.3554], [0.1013, 0.2127, -0.9719]]) {
      const { count, unsure } = this.cast(q, dir);
      if (!unsure) return count !== 0;
    }
    return contains(this.m, q);
  }
}

export function closestOnTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return mix(a, b, d1 / (d1 - d3 || 1));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return mix(a, c, d2 / (d2 - d6 || 1));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return mix(b, c, (d4 - d3) / (d4 - d3 + (d5 - d6) || 1));
  const den = va + vb + vc || 1, v = vb / den, w = vc / den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

/* ---------------- malha que muda ---------------- */
class Live {
  constructor(m) {
    this.p = Array.from({ length: m.p.length / 3 }, (_, i) => at(m, i));
    this.t = Array.from({ length: m.t.length / 3 }, (_, f) => [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]]);
    this.of = this.p.map(() => []);
    this.t.forEach((t, f) => t.forEach((v) => this.of[v].push(f)));
    this.count = this.t.length;
  }
  normal(t) { return cross(sub(this.p[t[1]], this.p[t[0]]), sub(this.p[t[2]], this.p[t[0]])); }
  facesOn(a, b) { return this.of[a].filter((f) => this.t[f].includes(b)); }
  around(v) { const out = new Set(); for (const f of this.of[v]) for (const w of this.t[f]) if (w !== v) out.add(w); return out; }
  *edges() {
    for (let f = 0; f < this.t.length; f++) {
      const t = this.t[f];
      if (!t) continue;
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3];
        if (a < b || this.facesOn(a, b).length === 1) yield [a, b];
      }
    }
  }
  // Os dois lados continuam uma superfície só, e nenhum triângulo vira do avesso
  canCollapse(a, b, to, least = 0.2) {
    const faces = this.facesOn(a, b), common = [...this.around(a)].filter((v) => this.around(b).has(v));
    if (common.length !== faces.length) return false;
    for (const v of [a, b]) {
      for (const f of this.of[v]) {
        if (faces.includes(f)) continue;
        const t = this.t[f], n = this.normal(t), q = t.map((w) => (w === v ? to : this.p[w]));
        const m = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = Math.hypot(...m), s = Math.hypot(...n);
        if (s > 1e-14 && dot(n, m) < least * l * s) return false;
        const longest = Math.max(...q.map((c, i) => { const d = sub(q[(i + 1) % 3], c); return dot(d, d); }));
        if (l < longest * 1e-4 && l < s * 0.5) return false;
      }
    }
    return true;
  }
  // b entra em a, que vai para `to`
  collapse(a, b, to) {
    for (const f of this.facesOn(a, b)) this.remove(f);
    for (const f of this.of[b]) { const t = this.t[f]; t[t.indexOf(b)] = a; this.of[a].push(f); }
    this.of[b] = [];
    this.p[a] = to;
  }
  remove(f) {
    for (const v of this.t[f]) this.of[v].splice(this.of[v].indexOf(f), 1);
    this.t[f] = null;
    this.count--;
  }
  add(t) {
    const f = this.t.push(t) - 1;
    for (const v of t) this.of[v].push(f);
    this.count++;
    return f;
  }
  mesh() { return weld(makeMesh(this.p.flat(), this.t.filter(Boolean).flat()), 0); }
}

/* ---------------- reduzir ---------------- */
// Junta pontas de arestas pela de menor desvio (quádricas), até sobrar `keep` dos triângulos
// ou até o desvio passar de `limit` mm
export function reduce(m, { keep = 0.5, limit = 0 } = {}) {
  const live = new Live(m), target = Math.max(4, Math.round(live.count * keep));
  const Q = live.p.map(() => new Float64Array(10));
  const plane = (q, n, d, w) => {
    const [a, b, c] = n;
    q[0] += w * a * a; q[1] += w * a * b; q[2] += w * a * c; q[3] += w * a * d; q[4] += w * b * b;
    q[5] += w * b * c; q[6] += w * b * d; q[7] += w * c * c; q[8] += w * c * d; q[9] += w * d * d;
  };
  const weight = live.p.map(() => 0);
  live.t.forEach((t) => {
    const n = live.normal(t), l = Math.hypot(...n);
    if (l < 1e-14) return;
    const u = n.map((v) => v / l), d = -dot(u, live.p[t[0]]);
    for (const v of t) { plane(Q[v], u, d, l); weight[v] += l; }
    // Borda aberta: um plano em pé sobre ela segura o contorno
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if (live.facesOn(a, b).length !== 1) continue;
      const e = sub(live.p[b], live.p[a]), w = cross(e, u), s = Math.hypot(...w) || 1, z = w.map((v) => v / s);
      for (const v of [a, b]) plane(Q[v], z, -dot(z, live.p[a]), dot(e, e) * 10);
    }
  });
  const error = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const best = (a, b) => {
    const q = Q[a].map((v, i) => v + Q[b][i]), A = live.p[a], B = live.p[b], options = [A, B, mix(A, B, 0.5)];
    // O ponto de menor desvio, quando o sistema tem solução firme
    const c = [q[4] * q[7] - q[5] * q[5], q[2] * q[5] - q[1] * q[7], q[1] * q[5] - q[2] * q[4]], det = q[0] * c[0] + q[1] * c[1] + q[2] * c[2];
    const trace = q[0] + q[4] + q[7];
    if (Math.abs(det) > 1e-7 * trace ** 3) {
      const inv = [[c[0], c[1], c[2]], [c[1], q[0] * q[7] - q[2] * q[2], q[1] * q[2] - q[0] * q[5]], [c[2], q[1] * q[2] - q[0] * q[5], q[0] * q[4] - q[1] * q[1]]];
      const x = inv.map((r) => -(r[0] * q[3] + r[1] * q[6] + r[2] * q[8]) / det), e = sub(B, A), from = sub(x, mix(A, B, 0.5));
      if (dot(from, from) < dot(e, e) * 4) options.unshift(x);
    }
    let point = null, cost = Infinity;
    for (const o of options) { const v = Math.max(0, error(q, o)); if (v < cost) { cost = v; point = o; } }
    const e = sub(A, B);
    // Em regiões planas todas empatam: as arestas curtas primeiro
    return { point, off: Math.sqrt(cost / (weight[a] + weight[b] || 1)), cost: cost + dot(e, e) * trace * 1e-9 };
  };
  const heap = [], stamp = new Uint32Array(live.p.length);
  const push = (item) => { let i = heap.push(item) - 1; while (i) { const j = (i - 1) >> 1; if (heap[j].cost <= item.cost) break; heap[i] = heap[j]; i = j; } heap[i] = item; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (true) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1].cost < heap[j].cost) j++; if (heap[j].cost >= last.cost) break; heap[i] = heap[j]; i = j; }
      heap[i] = last;
    }
    return top;
  };
  const queue = (a, b) => push({ a, b, sa: stamp[a], sb: stamp[b], ...best(a, b) });
  for (const [a, b] of live.edges()) queue(a, b);
  let worst = 0;
  while (heap.length && live.count > target) {
    const e = pop();
    if (stamp[e.a] !== e.sa || stamp[e.b] !== e.sb || !live.of[e.a].length || !live.of[e.b].length) continue;
    if (limit && e.off > limit) continue;
    if (!live.canCollapse(e.a, e.b, e.point)) continue;
    worst = Math.max(worst, e.off);
    live.collapse(e.a, e.b, e.point);
    for (let i = 0; i < 10; i++) Q[e.a][i] += Q[e.b][i];
    weight[e.a] += weight[e.b];
    stamp[e.a]++;
    stamp[e.b]++;
    for (const v of live.around(e.a)) queue(e.a, v);
  }
  return { mesh: live.mesh(), off: worst };
}

/* ---------------- refazer ---------------- */
// Triângulos do tamanho pedido, quase iguais: divide as arestas longas, junta as curtas, troca diagonais
// e espalha os pontos sobre a superfície original. As quinas acima de `sharp` graus ficam
export function remesh(source, { size, sharp = 30, rounds = 5 }) {
  let area = 0;
  for (let f = 0; f < source.t.length / 3; f++) area += Math.hypot(...normalOf(source, f)) / 2;
  if (area / (0.433 * size * size) > 300000) throw new Error("a aresta pedida daria triângulos demais: use uma maior");
  const live = new Live(source), tree = new Tree(source), cos = Math.cos((sharp * Math.PI) / 180);
  const far = (a, b) => Math.hypot(...sub(live.p[a], live.p[b]));
  const isCrease = (a, b) => {
    const f = live.facesOn(a, b);
    if (f.length !== 2) return true;
    const [n, m] = f.map((i) => live.normal(live.t[i])), l = Math.hypot(...n) * Math.hypot(...m);
    return l > 1e-20 && dot(n, m) < cos * l;
  };
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const crease = new Set();
  for (const [a, b] of live.edges()) if (isCrease(a, b)) crease.add(key(a, b));
  const has = (a, b) => crease.has(key(a, b));
  const degree = live.p.map(() => 0);
  for (const k of crease) for (const v of k.split(",")) degree[v]++;
  // Canto: onde não passam exatamente duas quinas, ou onde a quina dobra
  const fixed = live.p.map((_, v) => {
    if (!degree[v]) return false;
    if (degree[v] !== 2) return true;
    const [a, b] = [...live.around(v)].filter((w) => has(v, w));
    const u = sub(live.p[a], live.p[v]), w = sub(live.p[b], live.p[v]);
    return dot(u, w) > -Math.cos(Math.PI / 6) * Math.hypot(...u) * Math.hypot(...w);
  });
  const long = (size * 4) / 3, short = (size * 4) / 5;
  const divide = (a, b) => {
    const v = live.p.push(mix(live.p[a], live.p[b], 0.5)) - 1;
    live.of.push([]);
    const line = has(a, b);
    degree.push(line ? 2 : 0);
    fixed.push(false);
    if (line) { crease.delete(key(a, b)); crease.add(key(a, v)); crease.add(key(v, b)); }
    for (const f of live.facesOn(a, b)) {
      const t = live.t[f];
      const one = t.map((w) => (w === b ? v : w)), two = t.map((w) => (w === a ? v : w));
      live.remove(f);
      live.add(one);
      live.add(two);
    }
    return v;
  };
  const splitLong = () => {
    // Por rodadas, as mais compridas primeiro: fora dessa ordem nascem lascas sem fim
    for (let k = 0; k < 40; k++) {
      const queue = [...live.edges()].map(([a, b]) => [a, b, far(a, b)]).filter((e) => e[2] > long).sort((x, y) => y[2] - x[2]);
      if (!queue.length) break;
      for (const [a, b, l] of queue) {
        if (l < queue[0][2] * 0.5) break; // as bem menores esperam a rodada seguinte
        if (live.facesOn(a, b).length) divide(a, b);
      }
    }
  };
  for (let round = 0; round < rounds; round++) {
    splitLong();
    // Juntar as curtas
    for (const [a, b] of [...live.edges()]) {
      if (!live.of[a].length || !live.of[b].length || !live.facesOn(a, b).length || far(a, b) >= short) continue;
      const line = has(a, b);
      let [stay, go] = [a, b];
      if (fixed[go] || (degree[go] && !degree[stay])) [stay, go] = [go, stay];
      if (fixed[go] || (degree[go] && !line)) continue;
      const to = fixed[stay] || (degree[stay] && !line) || degree[stay] !== degree[go] ? live.p[stay] : mix(live.p[a], live.p[b], 0.5);
      if ([...live.around(go)].some((w) => w !== stay && Math.hypot(...sub(live.p[w], to)) > long)) continue;
      // Duas quinas não podem cair uma sobre a outra
      if ([...live.around(go)].some((w) => w !== stay && has(go, w) && has(stay, w))) continue;
      if (!live.canCollapse(stay, go, to, 0.5)) continue;
      const moved = [...live.around(go)].filter((w) => w !== stay && has(go, w));
      if (line) crease.delete(key(a, b));
      for (const w of moved) { crease.delete(key(go, w)); crease.add(key(stay, w)); }
      live.collapse(stay, go, to);
    }
    // Trocar a diagonal quando deixa os vértices mais perto de seis vizinhos
    for (const [a, b] of [...live.edges()]) {
      if (has(a, b)) continue;
      const faces = live.facesOn(a, b);
      if (faces.length !== 2) continue;
      const [c, d] = faces.map((f) => live.t[f].find((v) => v !== a && v !== b));
      if (c === d || live.facesOn(c, d).length) continue;
      const want = (v) => (degree[v] ? 4 : 6), off = (v, k) => (live.of[v].length + k - want(v)) ** 2;
      if (off(a, -1) + off(b, -1) + off(c, 1) + off(d, 1) >= off(a, 0) + off(b, 0) + off(c, 0) + off(d, 0)) continue;
      const first = live.t[faces[0]], forward = first[(first.indexOf(a) + 1) % 3] === b;
      const [one, two] = forward ? [[a, d, c], [b, c, d]] : [[a, c, d], [b, d, c]];
      const n = live.normal(live.t[faces[0]]), m = live.normal(live.t[faces[1]]), ln = Math.hypot(...n), lm = Math.hypot(...m);
      const ok = [one, two].every((t) => { const q = live.normal(t), l = Math.hypot(...q); return l > size * size * 0.02 && dot(q, n) > 0.9 * l * ln && dot(q, m) > 0.9 * l * lm; });
      if (!ok) continue;
      faces.forEach((f) => live.remove(f));
      live.add(one);
      live.add(two);
    }
    // Espalhar: cada ponto vai para o meio dos vizinhos, sem sair da superfície (ou da quina)
    const next = live.p.map((p, v) => {
      if (!live.of[v].length || fixed[v]) return p;
      const near = [...live.around(v)].filter((w) => !degree[v] || has(v, w));
      if (!near.length || (degree[v] && near.length !== 2)) return p;
      const middle = near.reduce((s, w) => s.map((c, k) => c + live.p[w][k] / near.length), [0, 0, 0]);
      if (degree[v]) {
        // Ao longo da quina: só se ela for reta ali; em curva, o ponto sairia dela
        const [a, b] = near.map((w) => live.p[w]), d = sub(b, a), l = Math.hypot(...d) || 1;
        return Math.hypot(...cross(sub(p, a), d)) / l < size * 1e-3 ? mix(p, middle, 0.5) : p;
      }
      const n = live.of[v].reduce((s, f) => { const m = live.normal(live.t[f]); return s.map((c, k) => c + m[k]); }, [0, 0, 0]), l = Math.hypot(...n) || 1;
      const move = sub(middle, p), along = dot(move, n) / l;
      const target = p.map((c, k) => c + 0.7 * (move[k] - (n[k] / l) * along));
      return tree.closest(target)?.point || p;
    });
    const before = live.p;
    live.p = next;
    // Desfaz o que deixou triângulo do avesso
    for (let k = 0; k < 3; k++) {
      let undone = 0;
      for (const t of live.t) {
        if (!t) continue;
        const n = live.normal(t), old = cross(sub(before[t[1]], before[t[0]]), sub(before[t[2]], before[t[0]]));
        if (dot(n, old) <= 0.2 * Math.hypot(...n) * Math.hypot(...old)) for (const v of t) if (live.p[v] !== before[v]) { live.p[v] = before[v]; undone++; }
      }
      if (!undone) break;
    }
  }
  return live.mesh();
}

/* ---------------- booleanas ---------------- */
const orient = (a, b, c, d) => {
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = [a[0] - d[0], a[1] - d[1], a[2] - d[2], b[0] - d[0], b[1] - d[1], b[2] - d[2], c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  return ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
};

function combine(A, B, op) {
  const nA = A.p.length / 3, whole = join([A, B]), P = Array.from({ length: whole.p.length / 3 }, (_, i) => at(whole, i));
  const facesA = A.t.length / 3, corners = (f) => [whole.t[f * 3], whole.t[f * 3 + 1], whole.t[f * 3 + 2]];
  const treeB = new Tree(B), treeA = new Tree(A), crossing = new Map(), segments = new Map();
  // Sinal sempre calculado na mesma ordem: triângulos vizinhos concordam
  const side = (p, q, a, b) => {
    const [lo, hi, s] = a < b ? [a, b, 1] : [b, a, -1];
    return s * Math.sign(orient(P[p], P[q], P[lo], P[hi]));
  };
  // Onde a aresta p–q fura o triângulo f, ou -1
  const pierce = (p, q, f) => {
    if (p > q) [p, q] = [q, p];
    const key = `${p},${q},${f}`;
    if (crossing.has(key)) return crossing.get(key);
    const [a, b, c] = corners(f);
    const sp = orient(P[a], P[b], P[c], P[p]), sq = orient(P[a], P[b], P[c], P[q]);
    if (sp === 0 || sq === 0) throw new Error("degenerado");
    let id = -1;
    if (sp > 0 !== sq > 0) {
      const u = side(p, q, a, b), v = side(p, q, b, c), w = side(p, q, c, a);
      if (!u || !v || !w) throw new Error("degenerado");
      if (u === v && v === w) id = P.push(mix(P[p], P[q], sp / (sp - sq))) - 1;
    }
    crossing.set(key, id);
    return id;
  };
  const note = (f, seg) => { if (segments.has(f)) segments.get(f).push(seg); else segments.set(f, [seg]); };
  const onSide = new Map(); // aresta → pontos nela
  const mark = (p, q, id) => { const key = p < q ? `${p},${q}` : `${q},${p}`; if (!onSide.has(key)) onSide.set(key, new Set()); onSide.get(key).add(id); };
  for (let f = 0; f < facesA; f++) {
    const o = f * 6, box = treeA.box;
    treeB.touching([box[o], box[o + 1], box[o + 2]], [box[o + 3], box[o + 4], box[o + 5]], (h) => {
      const g = h + facesA, ta = corners(f), tb = corners(g), ends = [];
      const s = tb.map((v) => orient(P[ta[0]], P[ta[1]], P[ta[2]], P[v]));
      if (s.every((v) => v > 0) || s.every((v) => v < 0)) return;
      for (const [tri, other] of [[ta, g], [tb, f]]) {
        for (let k = 0; k < 3; k++) {
          const p = tri[k], q = tri[(k + 1) % 3], id = pierce(p, q, other);
          if (id >= 0) { ends.push(id); mark(p, q, id); }
        }
      }
      if (!ends.length) return;
      if (ends.length !== 2) throw new Error("degenerado");
      note(f, ends);
      note(g, ends);
    });
  }
  // Cada triângulo cortado vira os polígonos que os cortes desenham nele
  const out = [], cut = new Set();
  for (const segs of segments.values()) for (const [a, b] of segs) cut.add(a < b ? `${a},${b}` : `${b},${a}`);
  for (let f = 0; f < whole.t.length / 3; f++) {
    const tri = corners(f), extra = tri.map((p, k) => onSide.get(p < tri[(k + 1) % 3] ? `${p},${tri[(k + 1) % 3]}` : `${tri[(k + 1) % 3]},${p}`));
    if (!segments.has(f) && !extra.some(Boolean)) { out.push({ f, t: tri }); continue; }
    const [u, v] = axesOf(cross(sub(P[tri[1]], P[tri[0]]), sub(P[tri[2]], P[tri[0]]))), flat = (i) => [dot(P[i], u), dot(P[i], v)];
    const links = new Map(), link = (a, b) => { if (!links.has(a)) links.set(a, new Set()); links.get(a).add(b); };
    tri.forEach((p, k) => {
      const q = tri[(k + 1) % 3], d = sub(P[q], P[p]);
      const chain = [p, ...[...(extra[k] || [])].sort((a, b) => dot(sub(P[a], P[b]), d)), q];
      for (let i = 1; i < chain.length; i++) link(chain[i - 1], chain[i]); // só no sentido do contorno
    });
    for (const [a, b] of segments.get(f) || []) { link(a, b); link(b, a); }
    // Contornos: em cada ponto segue pela saída mais à direita... do lado de dentro, à esquerda de quem anda
    const q2 = new Map([...links.keys()].map((i) => [i, flat(i)])), used = new Set(), rings = [];
    for (const [a, list] of links) for (const b of list) {
      if (used.has(`${a},${b}`)) continue;
      const ring = [];
      let x = a, y = b;
      while (!used.has(`${x},${y}`)) {
        used.add(`${x},${y}`);
        ring.push(x);
        const back = Math.atan2(q2.get(x)[1] - q2.get(y)[1], q2.get(x)[0] - q2.get(y)[0]);
        let best = null, least = Infinity;
        for (const z of links.get(y) || []) {
          // Primeira saída no sentido horário a partir de onde veio
          let angle = back - Math.atan2(q2.get(z)[1] - q2.get(y)[1], q2.get(z)[0] - q2.get(y)[0]);
          while (angle <= 1e-12) angle += Math.PI * 2;
          if (z === x) angle = Math.PI * 2;
          if (angle < least) { least = angle; best = z; }
        }
        if (best === null) throw new Error("degenerado");
        [x, y] = [y, best];
      }
      rings.push(ring);
    }
    const sized = rings.map((ring) => ({ ring, q: ring.map((i) => q2.get(i)) })).map((r) => ({ ...r, area: area2(r.q), holes: [] }));
    const outers = sized.filter((r) => r.area > 0).sort((a, b) => a.area - b.area);
    for (const r of sized.filter((i) => i.area <= 0)) {
      if (r.ring.length < 3) continue;
      const mine = new Set(r.ring), home = outers.find((o) => o.area > -r.area && !o.ring.some((i) => mine.has(i)) && inside2(r.q[0], o.q));
      if (home) home.holes.push(r);
    }
    for (const o of outers) {
      const ids = [...o.ring, ...o.holes.flatMap((h) => h.ring)], t = triangulate2(o.q, o.holes.map((h) => h.q));
      for (let i = 0; i < t.length; i += 3) out.push({ f, t: [ids[t[i]], ids[t[i + 1]], ids[t[i + 2]]] });
    }
  }
  // Regiões separadas pelos cortes: basta conferir um ponto de cada
  const flatP = Float64Array.from(P.flat());
  const kept = [];
  for (const first of [true, false]) {
    const list = out.filter((o) => o.f < facesA === first), m = { p: flatP, t: Uint32Array.from(list.flatMap((o) => o.t)) };
    if (!list.length) continue;
    const { twin } = twins(m);
    for (let i = 0; i < twin.length; i++) { const a = m.t[i], b = m.t[nextSide(i)]; if (cut.has(a < b ? `${a},${b}` : `${b},${a}`)) twin[i] = -1; }
    const { of, count } = pieces(m, twin), biggest = new Int32Array(count).fill(-1), size = new Float64Array(count);
    for (let f = 0; f < of.length; f++) { const a = Math.hypot(...normalOf(m, f)); if (a > size[of[f]]) { size[of[f]] = a; biggest[of[f]] = f; } }
    const other = first ? treeB : treeA;
    const within = Array.from(biggest, (f) => f >= 0 && other.inside([0, 1, 2].map((k) => (flatP[m.t[f * 3] * 3 + k] + flatP[m.t[f * 3 + 1] * 3 + k] + flatP[m.t[f * 3 + 2] * 3 + k]) / 3)));
    const want = op === "intersect" ? true : op === "cut" ? !first : false, turn = op === "cut" && !first;
    for (let f = 0; f < of.length; f++) {
      if (biggest[of[f]] < 0 || within[of[f]] !== want) continue;
      const [a, b, c] = [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]];
      kept.push(...(turn ? [a, c, b] : [a, b, c]));
    }
  }
  return makeMesh(flatP, kept);
}

// "fuse", "cut" ou "intersect" de duas malhas fechadas. A segunda anda alguns milionésimos para nenhuma
// face cair exatamente sobre outra; a sobra some ao juntar os vértices
export function boolean(A, B, op) {
  for (const m of [A, B]) if (!inspect(m).closed) throw new Error("a malha está aberta: use Reparar malha antes");
  const size = Math.max(diagonal(A), diagonal(B)), [a0, a1] = bounds(A), [b0, b1] = bounds(B);
  if ([0, 1, 2].some((k) => a0[k] > b1[k] || b0[k] > a1[k])) {
    if (op === "intersect") throw new Error("as peças não se cruzam");
    return op === "cut" ? A : join([A, B]);
  }
  let failed = null;
  for (const [n, shift] of [[1.13, 0.71, 0.93], [-0.83, 1.21, -0.67], [0.57, -1.07, 1.31], [-1.41, -0.59, 0.77]].entries()) {
    const step = size * 2e-8 * 4 ** n, moved = makeMesh(B.p.map((v, i) => v + shift[i % 3] * step), B.t);
    let raw;
    try { raw = combine(A, moved, op); } catch (e) { failed = e; continue; }
    if (!raw.t.length) throw new Error(op === "intersect" ? "as peças não se cruzam" : "não sobrou nada da peça");
    const tidy = weld(raw, step * 6);
    if (inspect(tidy).closed) return tidy;
    const exact = weld(raw, 0);
    if (inspect(exact).closed) return exact;
    failed = new Error("não fechou");
  }
  throw new Error(`as malhas não puderam ser combinadas (${failed.message})`);
}

export { pick };
