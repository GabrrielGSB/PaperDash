// Geometria das ferramentas de edição do esboço: aparar, estender, quebrar, deslocar e espelhar.
// Só contas: quem guarda o desenho, desfaz e redesenha é o sketch.js.

const TURN = Math.PI * 2;
const round = (v) => Math.round(v * 1000) / 1000 || 0;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mod = (v) => ((v % TURN) + TURN) % TURN;
const angle = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
const on = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
// Marcas de geometria de construção, que as cópias levam junto
const marks = (l) => ({ ...(l.construction && { construction: true }), ...(l.centerline && { centerline: true }) });
const EPS = 0.002; // em mm: os pontos do desenho são guardados com três casas

/* Um trecho é uma reta {a, b} ou um arco {c, r, a0, sweep}; t vai de 0 (começo) a 1 (fim) */
export function curveOf(from, g) {
  if (g.pts) return null;
  if (!g.via) return { a: from, b: g.to };
  const [ax, ay] = from, [bx, by] = g.via, [cx, cy] = g.to;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return { a: from, b: g.to };
  const [sa, sb, sc] = [from, g.via, g.to].map(([x, y]) => x * x + y * y);
  const c = [(sa * (by - cy) + sb * (cy - ay) + sc * (ay - by)) / d, (sa * (cx - bx) + sb * (ax - cx) + sc * (bx - ax)) / d];
  const a0 = angle(c, from);
  let sweep = mod(angle(c, g.to) - a0);
  if (mod(angle(c, g.via) - a0) > sweep) sweep -= TURN;
  return { c, r: dist(c, from), a0, sweep };
}

export const circleCurve = (loop) => ({ c: [loop.cx, loop.cy], r: loop.r, a0: 0, sweep: TURN, full: true });

export const pointAt = (k, t) => (k.c ? on(k.c, k.r, k.a0 + k.sweep * t) : [k.a[0] + (k.b[0] - k.a[0]) * t, k.a[1] + (k.b[1] - k.a[1]) * t]);
const lengthOf = (k) => (k.c ? k.r * Math.abs(k.sweep) : dist(k.a, k.b));

// t do ponto na reta ou no círculo inteiro do trecho (pode sair de 0…1: é assim que se estende)
const along = (k, p) => {
  if (!k.c) {
    const v = [k.b[0] - k.a[0], k.b[1] - k.a[1]];
    return ((p[0] - k.a[0]) * v[0] + (p[1] - k.a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1);
  }
  return mod((angle(k.c, p) - k.a0) * Math.sign(k.sweep)) / Math.abs(k.sweep);
};

export function closest(k, p) {
  let t = along(k, p);
  const max = k.c ? TURN / Math.abs(k.sweep) : 1;
  // No arco, o que passa do fim e está mais perto do começo conta como começo
  if (k.c && !k.full && t > 1 && t > (1 + max) / 2) t = 0;
  t = Math.max(0, Math.min(1, t));
  return { t, d: dist(pointAt(k, t), p) };
}

// Há ponto desta curva no alcance do trecho ou círculo "outro"?
const within = (k, p) => {
  const t = along(k, p), slack = EPS / (lengthOf(k) || 1);
  if (k.full) return true;
  if (!k.c) return t >= -slack && t <= 1 + slack;
  return t <= 1 + slack || t >= TURN / Math.abs(k.sweep) - slack;
};

// Onde as retas/círculos que carregam os dois trechos se cruzam (encostar conta, com folga)
function meetings(k, m) {
  if (!k.c && !m.c) {
    const u = [k.b[0] - k.a[0], k.b[1] - k.a[1]], v = [m.b[0] - m.a[0], m.b[1] - m.a[1]];
    const cross = u[0] * v[1] - u[1] * v[0];
    if (Math.abs(cross) < 1e-9) return [];
    const t = ((m.a[0] - k.a[0]) * v[1] - (m.a[1] - k.a[1]) * v[0]) / cross;
    return [[k.a[0] + u[0] * t, k.a[1] + u[1] * t]];
  }
  if (!k.c || !m.c) {
    const line = k.c ? m : k, circle = k.c ? k : m;
    const v = [line.b[0] - line.a[0], line.b[1] - line.a[1]], size = Math.hypot(...v);
    if (size < 1e-9) return [];
    const u = [v[0] / size, v[1] / size];
    const s = (circle.c[0] - line.a[0]) * u[0] + (circle.c[1] - line.a[1]) * u[1];
    const foot = [line.a[0] + u[0] * s, line.a[1] + u[1] * s];
    const gap = circle.r - dist(foot, circle.c);
    if (gap < -EPS) return [];
    const half = Math.sqrt(Math.max(0, circle.r ** 2 - (circle.r - Math.max(0, gap)) ** 2));
    return half < EPS ? [foot] : [-half, half].map((h) => [foot[0] + u[0] * h, foot[1] + u[1] * h]);
  }
  const d = dist(k.c, m.c);
  if (d < 1e-9 || d > k.r + m.r + EPS || d < Math.abs(k.r - m.r) - EPS) return [];
  const x = (d * d + k.r * k.r - m.r * m.r) / (2 * d), h = Math.sqrt(Math.max(0, k.r * k.r - x * x));
  const u = [(m.c[0] - k.c[0]) / d, (m.c[1] - k.c[1]) / d];
  const mid = [k.c[0] + u[0] * x, k.c[1] + u[1] * x];
  return h < EPS ? [mid] : [-h, h].map((s) => [mid[0] - u[1] * s, mid[1] + u[0] * s]);
}

/* Onde "target" é cortado pelos outros trechos: lista de t (dentro de 0…1, ou fora, com `beyond`) */
export function cuts(target, others, beyond = false) {
  const found = [], slack = EPS / (lengthOf(target) || 1);
  for (const other of others) {
    for (const p of meetings(target, other)) {
      if (!within(other, p)) continue;
      const t = along(target, p);
      if (!beyond && !target.full && (t <= slack || t >= 1 - slack)) continue;
      // Na reta que não se quer prolongar, fica só o que cai sobre o próprio trecho
      found.push(t);
    }
  }
  return [...new Set(found.map((t) => Math.round(t * 1e7) / 1e7))].sort((a, b) => a - b);
}

// Pedaço de um trecho entre t0 e t1, no formato do desenho
export function piece(k, t0, t1) {
  const end = pointAt(k, t1).map(round);
  return k.c ? { to: end, via: pointAt(k, (t0 + t1) / 2).map(round) } : { to: end };
}

/* Prolonga a ponta (`end`: 1 = fim, 0 = começo) até o primeiro cruzamento; devolve o novo t */
export function extension(k, others, end) {
  const found = cuts(k, others, true);
  const slack = EPS / (lengthOf(k) || 1);
  if (!k.c) {
    const t = end ? found.find((v) => v > 1 + slack) : [...found].reverse().find((v) => v < -slack);
    return t ?? null;
  }
  const turn = TURN / Math.abs(k.sweep);
  const free = found.filter((v) => v > 1 + slack && v < turn - slack);
  if (!free.length) return null;
  return end ? free[0] : free.at(-1) - turn; // antes do começo: t negativo
}

/* Espelho de um desenho na reta que passa por a e b */
export const mirrored = (loop, a, b) => ({ ...reflected(loop, a, b), ...marks(loop) });
function reflected(loop, a, b) {
  const size = dist(a, b), u = [(b[0] - a[0]) / size, (b[1] - a[1]) / size];
  const flip = (p) => {
    const s = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
    return [round(2 * (a[0] + u[0] * s) - p[0]), round(2 * (a[1] + u[1] * s) - p[1])];
  };
  if (loop.type === "circle") { const [cx, cy] = flip([loop.cx, loop.cy]); return { type: "circle", cx, cy, r: loop.r }; }
  if (loop.type === "ellipse") {
    const [cx, cy] = flip([loop.cx, loop.cy]);
    return { ...loop, cx, cy, angle: round((mod(2 * Math.atan2(u[1], u[0]) - (loop.angle * Math.PI) / 180) * 180) / Math.PI) };
  }
  if (loop.type === "rect") {
    const corners = [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]].map(flip);
    return { type: "path", start: corners[0], segments: [...corners.slice(1), corners[0]].map((to) => ({ to: [...to] })) };
  }
  return {
    type: "path", ...(loop.open && { open: true }), start: flip(loop.start),
    segments: loop.segments.map((g) => ({ ...g, to: flip(g.to), ...(g.via && { via: flip(g.via) }), ...(g.pts && { pts: g.pts.map(flip) }), ...(g.g2 && { g2: globalThis.mapG2(g.g2, flip) }) })),
  };
}

/* Deslocamento: distância com sinal (positiva à esquerda do sentido do traço; no círculo, para fora) */
export function offsetDistance(loop, p) {
  if (loop.type === "circle") return dist(p, [loop.cx, loop.cy]) - loop.r;
  if (loop.type === "rect") {
    const out = [Math.max(loop.x - p[0], p[0] - loop.x - loop.w), Math.max(loop.y - p[1], p[1] - loop.y - loop.h)];
    return Math.max(...out) > 0 ? Math.hypot(Math.max(0, out[0]), Math.max(0, out[1])) : Math.max(...out);
  }
  let best = null, from = loop.start;
  for (const g of loop.segments) {
    const k = curveOf(from, g);
    from = g.to;
    if (!k) continue;
    const { t, d } = closest(k, p);
    if (best && d >= best.d) continue;
    const q = pointAt(k, t);
    let dir;
    if (k.c) { const a = angle(k.c, q), s = Math.sign(k.sweep); dir = [-Math.sin(a) * s, Math.cos(a) * s]; }
    else dir = [k.b[0] - k.a[0], k.b[1] - k.a[1]];
    best = { d, side: Math.sign(dir[0] * (p[1] - q[1]) - dir[1] * (p[0] - q[0])) || 1 };
  }
  return best ? best.d * best.side : 0;
}

/* Cópia paralela do contorno a uma distância; null quando não cabe (ou tem curva sem paralela exata) */
export function offsetLoop(loop, d) {
  const copy = parallel(loop, d);
  return copy && { ...copy, ...marks(loop) };
}
function parallel(loop, d) {
  if (loop.type === "circle") return loop.r + d > EPS ? { type: "circle", cx: loop.cx, cy: loop.cy, r: round(loop.r + d) } : null;
  if (loop.type === "rect") {
    return loop.w + 2 * d > EPS && loop.h + 2 * d > EPS ? { type: "rect", x: round(loop.x - d), y: round(loop.y - d), w: round(loop.w + 2 * d), h: round(loop.h + 2 * d) } : null;
  }
  if (loop.type !== "path" || !loop.segments.length || loop.segments.some((g) => g.pts)) return null;
  let from = loop.start;
  const moved = [];
  for (const g of loop.segments) {
    const k = curveOf(from, g);
    from = g.to;
    if (k.c) {
      const r = k.r - d * Math.sign(k.sweep);
      if (r <= EPS) return null;
      moved.push({ ...k, r });
    } else {
      const size = dist(k.a, k.b);
      if (size < EPS) return null;
      const n = [(-(k.b[1] - k.a[1]) / size) * d, ((k.b[0] - k.a[0]) / size) * d];
      moved.push({ a: [k.a[0] + n[0], k.a[1] + n[1]], b: [k.b[0] + n[0], k.b[1] + n[1]] });
    }
  }
  const count = moved.length;
  const ends = moved.map((k) => [pointAt(k, 0), pointAt(k, 1)]);
  // Cantos: os vizinhos deslocados são prolongados ou encurtados até se encontrarem
  for (let i = loop.open ? 1 : 0; i < count; i++) {
    const before = (i - 1 + count) % count;
    const a = ends[before][1], b = ends[i][0];
    if (dist(a, b) < EPS) continue;
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const corner = meetings(moved[before], moved[i]).sort((p, q) => dist(p, middle) - dist(q, middle))[0] || middle;
    ends[before][1] = ends[i][0] = corner;
  }
  const segments = [];
  for (let i = 0; i < count; i++) {
    const k = moved[i], [p, q] = ends[i];
    if (!k.c) {
      // Reta que inverteu de sentido: a distância passou do tamanho do desenho
      if ((q[0] - p[0]) * (k.b[0] - k.a[0]) + (q[1] - p[1]) * (k.b[1] - k.a[1]) <= 0) return null;
      segments.push({ to: q.map(round) });
      continue;
    }
    const a0 = angle(k.c, p), s = Math.sign(k.sweep);
    let sweep = mod((angle(k.c, q) - a0) * s);
    if (sweep > Math.abs(k.sweep) + Math.PI) sweep -= TURN;
    if (sweep <= 0) return null;
    segments.push({ to: q.map(round), via: on(k.c, k.r, a0 + (s * sweep) / 2).map(round) });
  }
  const start = ends[0][0].map(round);
  if (!loop.open) segments.at(-1).to = [...start];
  return { type: "path", ...(loop.open && { open: true }), start, segments };
}

/* Cópia de um desenho com os pontos levados por `to` (translação ou giro, para os padrões) */
function mapped(loop, to, turn = 0) {
  if (loop.type === "circle" || loop.type === "ellipse") {
    const [cx, cy] = to([loop.cx, loop.cy]);
    return { ...loop, cx, cy, ...(loop.type === "ellipse" && { angle: round((((loop.angle + turn) % 360) + 360) % 360) }) };
  }
  if (loop.type === "rect") {
    const corners = [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]].map(to);
    if (!turn) return { type: "rect", x: corners[0][0], y: corners[0][1], w: loop.w, h: loop.h };
    return { type: "path", start: corners[0], segments: [...corners.slice(1), corners[0]].map((p) => ({ to: [...p] })) };
  }
  return {
    ...loop, start: to(loop.start),
    segments: loop.segments.map((g) => ({ ...g, to: to(g.to), ...(g.via && { via: to(g.via) }), ...(g.pts && { pts: g.pts.map(to) }), ...(g.g2 && { g2: globalThis.mapG2(g.g2, to) }) })),
  };
}

export const moved = (loop, dx, dy) => ({ ...mapped(loop, ([x, y]) => [round(x + dx), round(y + dy)]), ...marks(loop) });

export function rotated(loop, c, degrees) {
  const a = (degrees * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return { ...mapped(loop, ([x, y]) => [round(c[0] + (x - c[0]) * cos - (y - c[1]) * sin), round(c[1] + (x - c[0]) * sin + (y - c[1]) * cos)], degrees), ...marks(loop) };
}

/* Interseção: os trechos soltos em que os triângulos cruzam o plano viram linhas contínuas, repartidas onde
   há quina ou onde a reta vira curva, para cada pedaço ser reconhecido (reta, arco ou círculo) */
export function sectionLines(segments) {
  const key = (p) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
  const nodes = new Map(); // ponto → vizinhos
  for (const [a, b] of segments) {
    const [i, j] = [key(a), key(b)];
    if (i === j) continue;
    if (!nodes.has(i)) nodes.set(i, { p: a, next: new Set() });
    if (!nodes.has(j)) nodes.set(j, { p: b, next: new Set() });
    nodes.get(i).next.add(j);
    nodes.get(j).next.add(i);
  }
  const chains = [];
  const walk = (start) => {
    const points = [nodes.get(start).p];
    let at = start;
    while (nodes.get(at).next.size) {
      const to = nodes.get(at).next.values().next().value;
      nodes.get(at).next.delete(to);
      nodes.get(to).next.delete(at);
      points.push(nodes.get(to).p);
      at = to;
    }
    if (points.length > 1) chains.push(points);
  };
  for (const [id, node] of nodes) if (node.next.size === 1) walk(id); // primeiro as abertas
  for (const [id, node] of nodes) while (node.next.size) walk(id);

  const turnAt = (a, b, c) => Math.abs(mod(angle(b, c) - angle(a, b) + Math.PI) - Math.PI);
  return chains.flatMap((chain) => {
    const closed = key(chain[0]) === key(chain.at(-1));
    let pts = closed ? chain.slice(0, -1) : chain;
    // Pontos no meio de uma reta (diagonais dos triângulos) saem
    const around = (list, i) => [list[(i - 1 + list.length) % list.length], list[i], list[(i + 1) % list.length]];
    pts = pts.filter((p, i) => (!closed && (!i || i === pts.length - 1)) || turnAt(...around(pts, i)) > 0.004);
    const breaks = pts.map((p, i) => {
      if (!closed && (!i || i === pts.length - 1)) return true;
      const [a, b, c] = around(pts, i);
      const ratio = dist(a, b) / (dist(b, c) || 1);
      return turnAt(a, b, c) > 0.5 || ratio > 2.5 || ratio < 0.4;
    });
    const first = breaks.indexOf(true);
    if (closed) {
      if (first < 0) return [[...pts, pts[0]]];
      pts = [...pts.slice(first), ...pts.slice(0, first), pts[first]];
      breaks.push(...breaks.splice(0, first), true);
    }
    const out = [];
    let piece = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      piece.push(pts[i]);
      if (breaks[i] || i === pts.length - 1) { out.push(piece); piece = [pts[i]]; }
    }
    return out;
  });
}
