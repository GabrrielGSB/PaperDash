// Importa SVG e DXF como desenhos do esboço. Só leitura e contas: quem guarda e desenha é o sketch.js.
// Medidas saem em mm, com o V para cima e o conjunto centrado na origem do plano.

const round = (v) => Math.round(v * 1000) / 1000 || 0;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const TURN = Math.PI * 2;
const LIMIT = 5000; // trechos; além disso o esboço fica inutilizável

/* Caminho intermediário: {start, segments: [{to} | {to, via} | {to, c1, c2} | {to, pts}]} */

// Matriz afim [a, b, c, d, e, f], como no SVG
const IDENTITY = [1, 0, 0, 1, 0, 0];
const times = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
// Sem distorção (só girar, mover, escalar por igual, espelhar): círculos continuam círculos
const similar = (m) => {
  const x = Math.hypot(m[0], m[1]), y = Math.hypot(m[2], m[3]);
  return Math.abs(x - y) < 1e-6 * (x || 1) && Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-6 * (x * y || 1);
};
const transform = (m, path) => ({
  ...path,
  start: apply(m, path.start),
  segments: path.segments.map((g) => ({
    to: apply(m, g.to),
    ...(g.via && { via: apply(m, g.via) }), ...(g.c1 && { c1: apply(m, g.c1), c2: apply(m, g.c2) }), ...(g.pts && { pts: g.pts.map((p) => apply(m, p)) }),
  })),
});

// Arco de elipse (centro, raios, giro, ângulo inicial e varredura) em curvas de Bézier de até 90°
function arcBeziers(c, rx, ry, turn, a0, sweep) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const place = (x, y) => [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos];
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / n, k = (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: n }, (_, i) => {
    const a = a0 + i * step, b = a + step;
    return {
      c1: place(rx * (Math.cos(a) - k * Math.sin(a)), ry * (Math.sin(a) + k * Math.cos(a))),
      c2: place(rx * (Math.cos(b) + k * Math.sin(b)), ry * (Math.sin(b) - k * Math.cos(b))),
      to: place(rx * Math.cos(b), ry * Math.sin(b)),
    };
  });
}

/* ---------------- SVG ---------------- */
// Arco do `d` (pontas, raios e bandeiras) para centro e varredura, como manda a especificação
function svgArc(from, rx, ry, degrees, large, clockwise, to, keepCircle) {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (dist(from, to) < 1e-9) return [];
  if (!rx || !ry) return [{ to }];
  const turn = (degrees * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const dx = (from[0] - to[0]) / 2, dy = (from[1] - to[1]) / 2;
  const x = cos * dx + sin * dy, y = -sin * dx + cos * dy;
  const grow = Math.sqrt(Math.max(1, (x * x) / (rx * rx) + (y * y) / (ry * ry)));
  rx *= grow;
  ry *= grow;
  const below = rx * rx * y * y + ry * ry * x * x;
  const k = (large === clockwise ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const cx = (k * rx * y) / ry, cy = (-k * ry * x) / rx;
  const center = [cos * cx - sin * cy + (from[0] + to[0]) / 2, sin * cx + cos * cy + (from[1] + to[1]) / 2];
  const a0 = Math.atan2((y - cy) / ry, (x - cx) / rx);
  let sweep = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - a0;
  if (clockwise && sweep < 0) sweep += TURN;
  if (!clockwise && sweep > 0) sweep -= TURN;
  if (keepCircle && Math.abs(rx - ry) < 1e-6 * rx) {
    const a = a0 + sweep / 2 + turn;
    return [{ to, via: [center[0] + rx * Math.cos(a), center[1] + rx * Math.sin(a)] }];
  }
  const curves = arcBeziers(center, rx, ry, turn, a0, sweep);
  curves.at(-1).to = to;
  return curves;
}

function pathData(d, keepCircle) {
  const paths = [];
  let at = 0, path = null, point = [0, 0], start = [0, 0], last = null, command = "";
  const skip = () => { while (/[\s,]/.test(d[at] || "")) at++; };
  const number = () => {
    skip();
    const found = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(d.slice(at, at + 40));
    if (!found) throw new Error("caminho inválido");
    at += found[0].length;
    return Number(found[0]);
  };
  const flag = () => { skip(); return d[at++] === "1"; };
  const push = (...segments) => {
    if (!path) paths.push(path = { start: point, segments: [] });
    path.segments.push(...segments);
    if (segments.length) point = segments.at(-1).to;
  };
  while (true) {
    skip();
    if (at >= d.length) break;
    if (/[a-zA-Z]/.test(d[at])) command = d[at++];
    else if (command === "M") command = "L";
    else if (command === "m") command = "l";
    const type = command.toUpperCase(), base = command === type ? [0, 0] : point;
    const pair = () => { const x = number(), y = number(); return [base[0] + x, base[1] + y]; };
    let control = null;
    if (type === "M") {
      point = start = pair();
      path = null;
    } else if (type === "Z") {
      if (path && dist(point, start) > 1e-9) path.segments.push({ to: start });
      if (path) path.closed = true;
      point = start;
      path = null;
      command = "";
    } else if (type === "L") push({ to: pair() });
    else if (type === "H") push({ to: [base[0] + number(), point[1]] });
    else if (type === "V") push({ to: [point[0], base[1] + number()] });
    else if (type === "C" || type === "S") {
      const c1 = type === "C" ? pair() : last?.cubic ? [2 * point[0] - last.cubic[0], 2 * point[1] - last.cubic[1]] : point;
      const c2 = pair(), to = pair();
      control = { cubic: c2 };
      push({ c1, c2, to });
    } else if (type === "Q" || type === "T") {
      const q = type === "Q" ? pair() : last?.quad ? [2 * point[0] - last.quad[0], 2 * point[1] - last.quad[1]] : point;
      const to = pair(), from = point;
      control = { quad: q };
      push({ c1: [from[0] + (2 / 3) * (q[0] - from[0]), from[1] + (2 / 3) * (q[1] - from[1])], c2: [to[0] + (2 / 3) * (q[0] - to[0]), to[1] + (2 / 3) * (q[1] - to[1])], to });
    } else if (type === "A") {
      const rx = number(), ry = number(), degrees = number(), large = flag(), clockwise = flag();
      push(...svgArc(point, rx, ry, degrees, large, clockwise, pair(), keepCircle));
    } else throw new Error("caminho inválido");
    last = control;
  }
  return paths.filter((p) => p.segments.length);
}

function svgMatrix(text) {
  let m = IDENTITY;
  for (const [, name, args] of (text || "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args.trim().split(/[\s,]+/).map(Number);
    const rad = ((v[0] || 0) * Math.PI) / 180;
    const next = name === "matrix" ? v
      : name === "translate" ? [1, 0, 0, 1, v[0], v[1] || 0]
      : name === "scale" ? [v[0], 0, 0, v[1] ?? v[0], 0, 0]
      : name === "rotate" ? times(times([1, 0, 0, 1, v[1] || 0, v[2] || 0], [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0]), [1, 0, 0, 1, -(v[1] || 0), -(v[2] || 0)])
      : name === "skewX" ? [1, 0, Math.tan(rad), 1, 0, 0]
      : name === "skewY" ? [1, Math.tan(rad), 0, 1, 0, 0] : IDENTITY;
    m = times(m, next);
  }
  return m;
}

const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, q: 0.25, px: 25.4 / 96, "": 25.4 / 96 };
const length = (text) => {
  const found = /^\s*([\d.eE+-]+?)\s*(mm|cm|in|pt|pc|q|px)?\s*$/i.exec(text || "");
  return found ? Number(found[1]) * MM[(found[2] || "").toLowerCase()] : null;
};

function readSVG(text) {
  const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (root.localName !== "svg") throw new Error("não é um SVG");
  const out = [];
  const box = (root.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  const width = length(root.getAttribute("width"));
  const scale = width && box[2] > 0 ? width / box[2] : MM.px;
  const visit = (node, matrix) => {
    const tag = node.localName;
    if (["defs", "clipPath", "mask", "symbol", "pattern", "marker", "style", "metadata", "text"].includes(tag)) return;
    if (node.getAttribute("display") === "none" || /display\s*:\s*none/.test(node.getAttribute("style") || "")) return;
    const m = times(matrix, svgMatrix(node.getAttribute("transform")));
    const n = (name) => parseFloat(node.getAttribute(name)) || 0;
    const add = (path) => out.push(transform(m, path));
    const round_ = similar(m);
    if (tag === "path") pathData(node.getAttribute("d") || "", round_).forEach(add);
    else if (tag === "line") add({ start: [n("x1"), n("y1")], segments: [{ to: [n("x2"), n("y2")] }] });
    else if (tag === "polyline" || tag === "polygon") {
      const v = (node.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
      const points = Array.from({ length: Math.floor(v.length / 2) }, (_, i) => [v[2 * i], v[2 * i + 1]]);
      if (tag === "polygon" && points.length > 2) points.push(points[0]);
      if (points.length > 1) add({ start: points[0], segments: points.slice(1).map((to) => ({ to })) });
    } else if (tag === "rect" && n("width") > 0 && n("height") > 0) {
      const x = n("x"), y = n("y"), w = n("width"), h = n("height");
      const rx = Math.min(n("rx") || n("ry"), w / 2), ry = Math.min(n("ry") || n("rx"), h / 2);
      const d = rx && ry
        ? `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`
        : `M${x},${y}H${x + w}V${y + h}H${x}Z`;
      pathData(d, round_).forEach(add);
    } else if (tag === "circle" || tag === "ellipse") {
      const c = [n("cx"), n("cy")], rx = tag === "circle" ? n("r") : n("rx"), ry = tag === "circle" ? n("r") : n("ry");
      if (rx > 0 && ry > 0) {
        if (round_) {
          const k = Math.hypot(m[0], m[1]), center = apply(m, c);
          out.push(Math.abs(rx - ry) < 1e-9 ? { type: "circle", c: center, r: rx * k }
            : { type: "ellipse", c: center, rx: rx * k, ry: ry * k, turn: Math.atan2(m[1], m[0]) });
        } else add({ start: [c[0] + rx, c[1]], segments: arcBeziers(c, rx, ry, 0, 0, TURN) });
      }
    } else for (const child of node.children) visit(child, m);
  };
  // O Y do SVG desce; o do esboço sobe
  visit(root, [scale, 0, 0, -scale, 0, 0]);
  return out;
}

/* ---------------- DXF ---------------- */
const UNITS = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 13: 0.001, 14: 100 };

// Arco por centro, raio, ângulo inicial e varredura (anti-horária quando positiva)
function circularArc(c, r, a0, sweep) {
  const on = (a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  return { start: on(a0), segments: [{ via: on(a0 + sweep / 2), to: on(a0 + sweep) }] };
}

// Polilinha com "bulge": tangente de um quarto do ângulo do arco até o ponto seguinte
function polyline(vertices, closed) {
  if (vertices.length < 2) return null;
  const list = closed ? [...vertices, vertices[0]] : vertices;
  return {
    start: list[0].p,
    segments: list.slice(1).map((v, i) => {
      const a = list[i].p, b = v.p, bulge = list[i].bulge;
      return bulge ? { to: b, via: [(a[0] + b[0]) / 2 + ((b[1] - a[1]) * bulge) / 2, (a[1] + b[1]) / 2 - ((b[0] - a[0]) * bulge) / 2] } : { to: b };
    }),
  };
}

// NURBS avaliada por de Boor, virando uma spline pelos pontos amostrados
function nurbs(degree, knots, controls, weights) {
  if (controls.length <= degree || knots.length < controls.length + degree + 1) return null;
  const at = (t) => {
    let k = degree;
    while (k < controls.length - 1 && t >= knots[k + 1]) k++;
    const d = Array.from({ length: degree + 1 }, (_, j) => {
      const i = j + k - degree, w = weights[i] ?? 1;
      return [controls[i][0] * w, controls[i][1] * w, w];
    });
    for (let r = 1; r <= degree; r++) {
      for (let j = degree; j >= r; j--) {
        const i = j + k - degree, span = knots[i + degree - r + 1] - knots[i];
        const alpha = span ? (t - knots[i]) / span : 0;
        d[j] = d[j].map((v, axis) => (1 - alpha) * d[j - 1][axis] + alpha * v);
      }
    }
    return [d[degree][0] / d[degree][2], d[degree][1] / d[degree][2]];
  };
  const from = knots[degree], to = knots[controls.length];
  if (degree === 1) return { start: controls[0], segments: controls.slice(1).map((p) => ({ to: p })) };
  const n = Math.min(64, Math.max(8, (controls.length - degree) * 6));
  const points = Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
  return { start: points[0], segments: [{ pts: points.slice(1, -1), to: points[n] }] };
}

function readDXF(text) {
  if (text.startsWith("AutoCAD Binary DXF")) throw new Error("DXF binário não é suportado: salve como DXF ASCII");
  const lines = text.split(/\r\n|\r|\n/);
  const entities = [], blocks = new Map();
  let section = "", block = null, entity = null, units = 0, header = "";
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim()), value = lines[i + 1].trim();
    if (code === 0) {
      entity = null;
      if (value === "SECTION") section = "?";
      else if (value === "ENDSEC") section = "";
      else if (value === "BLOCK") block = { name: "", base: [0, 0], entities: [], head: true };
      else if (value === "ENDBLK") block = null;
      else if (section === "ENTITIES" || section === "BLOCKS") {
        if (block) block.head = false;
        entity = { type: value, codes: [] };
        (block ? block.entities : entities).push(entity);
      }
    } else if (section === "?" && code === 2) section = value;
    else if (section === "HEADER") {
      if (code === 9) header = value;
      else if (header === "$INSUNITS" && code === 70) units = Number(value);
    } else if (entity) entity.codes.push([code, value]);
    else if (block?.head) {
      if (code === 2) { block.name = value; blocks.set(value, block); }
      if (code === 10) block.base[0] = Number(value);
      if (code === 20) block.base[1] = Number(value);
    }
  }
  if (!entities.length && !blocks.size) throw new Error("não é um DXF");

  const out = [];
  const visit = (list, matrix, depth) => {
    for (let index = 0; index < list.length; index++) {
      const e = list[index];
      const all = (code) => e.codes.filter((c) => c[0] === code).map((c) => c[1]);
      const one = (code, fallback = 0) => { const found = e.codes.find((c) => c[0] === code); return found ? Number(found[1]) : fallback; };
      const point = (x = 10, y = 20) => [one(x), one(y)];
      if (one(67) === 1) continue; // espaço do papel
      // Normal para baixo: o X da entidade fica espelhado (comum em arcos espelhados)
      const flipped = one(230, 1) < 0 && ["CIRCLE", "ARC", "LWPOLYLINE", "POLYLINE", "INSERT"].includes(e.type);
      const m = flipped ? times(matrix, [-1, 0, 0, 1, 0, 0]) : matrix;
      const add = (path) => path && out.push(transform(m, path));
      if (e.type === "LINE") add({ start: point(), segments: [{ to: point(11, 21) }] });
      else if (e.type === "CIRCLE" || e.type === "ARC") {
        const c = point(), r = one(40);
        if (!(r > 0)) continue;
        const a0 = (one(50) * Math.PI) / 180;
        const sweep = e.type === "CIRCLE" ? TURN : (((one(51) * Math.PI) / 180 - a0) % TURN + TURN) % TURN || TURN;
        if (e.type === "ARC" && TURN - sweep > 1e-6) { add(circularArc(c, r, a0, sweep)); continue; }
        if (similar(m)) out.push({ type: "circle", c: apply(m, c), r: r * Math.hypot(m[0], m[1]) });
        else add({ start: [c[0] + r, c[1]], segments: arcBeziers(c, r, r, 0, 0, TURN) });
      } else if (e.type === "ELLIPSE") {
        const c = point(), [ax, ay] = point(11, 21), rx = Math.hypot(ax, ay), ry = rx * one(40, 1);
        if (!(rx > 0 && ry > 0)) continue;
        const turn = Math.atan2(ay, ax), a0 = one(41);
        const sweep = (((one(42, TURN) - a0) % TURN) + TURN) % TURN;
        if ((sweep < 1e-6 || TURN - sweep < 1e-6) && similar(m)) {
          const k = Math.hypot(m[0], m[1]), axis = [m[0] * Math.cos(turn) + m[2] * Math.sin(turn), m[1] * Math.cos(turn) + m[3] * Math.sin(turn)];
          out.push({ type: "ellipse", c: apply(m, c), rx: rx * k, ry: ry * k, turn: Math.atan2(axis[1], axis[0]) });
        } else {
          const curves = arcBeziers(c, rx, one(230, 1) < 0 ? -ry : ry, turn, a0, sweep < 1e-6 ? TURN : sweep);
          const sign = one(230, 1) < 0 ? -1 : 1;
          add({ start: [c[0] + rx * Math.cos(a0) * Math.cos(turn) - sign * ry * Math.sin(a0) * Math.sin(turn), c[1] + rx * Math.cos(a0) * Math.sin(turn) + sign * ry * Math.sin(a0) * Math.cos(turn)], segments: curves });
        }
      } else if (e.type === "LWPOLYLINE") {
        const vertices = [];
        for (const [code, value] of e.codes) {
          if (code === 10) vertices.push({ p: [Number(value), 0], bulge: 0 });
          else if (code === 20 && vertices.length) vertices.at(-1).p[1] = Number(value);
          else if (code === 42 && vertices.length) vertices.at(-1).bulge = Number(value);
        }
        add(polyline(vertices, one(70) & 1));
      } else if (e.type === "POLYLINE") {
        const vertices = [];
        const closed = one(70) & 1;
        if (one(70) & (16 | 64)) continue; // malhas 3D
        while (list[index + 1]?.type === "VERTEX") {
          const v = list[++index];
          const read = (code) => Number(v.codes.find((c) => c[0] === code)?.[1] || 0);
          if (!(read(70) & 16)) vertices.push({ p: [read(10), read(20)], bulge: read(42) });
        }
        add(polyline(vertices, closed));
      } else if (e.type === "SPLINE") {
        const pairs = (x, y) => { const v = all(y).map(Number); return all(x).map((value, i) => [Number(value), v[i] || 0]); };
        const controls = pairs(10, 20), fit = pairs(11, 21);
        if (controls.length) add(nurbs(one(71, 3), all(40).map(Number), controls, all(41).map(Number)));
        else if (fit.length > 1) add({ start: fit[0], segments: [fit.length > 2 ? { pts: fit.slice(1, -1), to: fit.at(-1) } : { to: fit[1] }] });
      } else if (e.type === "INSERT" && depth < 8) {
        const inner = blocks.get(all(2)[0]);
        if (!inner) continue;
        const a = (one(50) * Math.PI) / 180;
        const place = times(times([1, 0, 0, 1, ...point()], [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
          times([one(41, 1), 0, 0, one(42, 1), 0, 0], [1, 0, 0, 1, -inner.base[0], -inner.base[1]]));
        visit(inner.entities, times(m, place), depth + 1);
      }
      if (out.length > LIMIT) return;
    }
  };
  const scale = UNITS[units] || 1;
  visit(entities, [scale, 0, 0, scale, 0, 0], 0);
  return out;
}

/* ---------------- montagem ---------------- */
// Cúbica vira reta (se for uma) ou spline passando por três pontos dela
function segmentOf(from, g) {
  if (!g.c1) return g;
  const off = (p) => Math.abs((g.to[0] - from[0]) * (p[1] - from[1]) - (g.to[1] - from[1]) * (p[0] - from[0])) / (dist(from, g.to) || 1);
  if (dist(from, g.to) > 0.001 && off(g.c1) < 0.001 && off(g.c2) < 0.001) return { to: g.to };
  const at = (t) => {
    const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((i) => k[0] * from[i] + k[1] * g.c1[i] + k[2] * g.c2[i] + k[3] * g.to[i]);
  };
  return { pts: [at(0.25), at(0.5), at(0.75)], to: g.to };
}

const reversed = (path) => {
  const nodes = [path.start, ...path.segments.map((g) => g.to)];
  return { start: nodes.at(-1), segments: path.segments.map((g, i) => ({ ...g, to: nodes[i], ...(g.c1 && { c1: g.c2, c2: g.c1 }), ...(g.pts && { pts: [...g.pts].reverse() }) })).reverse() };
};

// Emenda as pontas que se tocam (DXF costuma vir em linhas soltas)
function chain(paths) {
  const CELL = 0.01;
  const key = (x, y) => `${x},${y}`;
  const ends = new Map();
  const endOf = (p) => p.segments.at(-1).to;
  paths.forEach((path, i) => {
    if (dist(path.start, endOf(path)) < CELL) return;
    for (const p of [path.start, endOf(path)]) {
      const k = key(Math.round(p[0] / CELL), Math.round(p[1] / CELL));
      ends.set(k, [...(ends.get(k) || []), i]);
    }
  });
  const used = new Set();
  const next = (p) => {
    const x = Math.round(p[0] / CELL), y = Math.round(p[1] / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of ends.get(key(x + dx, y + dy)) || []) {
          if (used.has(i)) continue;
          const path = paths[i];
          if (dist(path.start, p) < CELL) { used.add(i); return path; }
          if (dist(endOf(path), p) < CELL) { used.add(i); return reversed(path); }
        }
      }
    }
    return null;
  };
  return paths.flatMap((path, i) => {
    if (used.has(i)) return [];
    used.add(i);
    let { start, segments } = path;
    segments = [...segments];
    for (let back = 0; back < 2; back++) {
      let found;
      while (dist(start, segments.at(-1).to) >= CELL && (found = next(segments.at(-1).to))) segments.push(...found.segments);
      ({ start, segments } = reversed({ start, segments }));
    }
    return [{ start, segments, closed: path.closed }];
  });
}

export function importDrawing(name, text) {
  const items = /\.dxf$/i.test(name) ? readDXF(text) : readSVG(text);
  const paths = chain(items.filter((i) => !i.type));
  const shapes = items.filter((i) => i.type);
  if (paths.reduce((sum, p) => sum + p.segments.length, shapes.length) > LIMIT) throw new Error("desenho grande demais: simplifique antes de importar");

  // Centraliza o conjunto na origem
  const all = [...shapes.flatMap((s) => { const r = s.r || Math.max(s.rx, s.ry); return [[s.c[0] - r, s.c[1] - r], [s.c[0] + r, s.c[1] + r]]; }),
    ...paths.flatMap((p) => [p.start, ...p.segments.flatMap((g) => [g.to, ...(g.via ? [g.via] : []), ...(g.pts || [])])])];
  if (!all.length) return [];
  const mid = [0, 1].map((i) => {
    let low = Infinity, high = -Infinity;
    for (const p of all) { low = Math.min(low, p[i]); high = Math.max(high, p[i]); }
    return (low + high) / 2;
  });
  const move = (p) => [round(p[0] - mid[0]), round(p[1] - mid[1])];

  const loops = shapes.map((s) => {
    const [cx, cy] = move(s.c);
    return s.type === "circle" ? { type: "circle", cx, cy, r: round(s.r) } : { type: "ellipse", cx, cy, rx: round(s.rx), ry: round(s.ry), angle: round((s.turn * 180) / Math.PI) };
  });
  for (const path of paths) {
    let from = path.start;
    const start = move(path.start), segments = [];
    for (const raw of path.segments) {
      const g = segmentOf(from, raw);
      from = raw.to;
      const to = move(g.to), previous = segments.at(-1)?.to || start;
      // Trechos sem tamanho atrapalham o sólido (mas uma curva pode sair e voltar ao mesmo ponto)
      if (!g.via && !g.pts && dist(previous, to) < 0.002) continue;
      segments.push({ to, ...(g.via && { via: move(g.via) }), ...(g.pts && { pts: g.pts.map(move) }) });
    }
    if (!segments.length) continue;
    const closed = dist(start, segments.at(-1).to) < 0.01;
    if (closed) segments.at(-1).to = [...start];
    loops.push({ type: "path", ...(!closed && { open: true }), start, segments });
  }
  return loops;
}
