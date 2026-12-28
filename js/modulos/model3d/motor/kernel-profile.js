// Do desenho 2D ao sólido no motor: contornos, placas com furos, extrusão, revolução e onde cada um fica. Usado pelo kernel-worker.js.
import * as rc from "../../../../vendor/replicad/replicad.js";
import "./spline.js";

export const primitive = ({ type, params: p }) => {
  if (type === "box") return rc.makeBaseBox(p.x, p.y, p.z).translate([0, 0, -p.z / 2]);
  if (type === "cylinder") return rc.makeCylinder(p.r, p.h, [0, 0, -p.h / 2]);
  if (type === "sphere") return rc.makeSphere(p.r);
  if (type === "cone") {
    const pen = rc.draw([0, 0]).lineTo([p.r1, 0]);
    if (p.r2 > 0) pen.lineTo([p.r2, p.h]);
    return pen.lineTo([0, p.h]).close().sketchOnPlane("XZ").revolve().translate([0, 0, -p.h / 2]);
  }
  // Perfil de um círculo só: em dois arcos, o toro sairia com duas faces e riscos na divisão
  if (type === "torus") return rc.drawSingleCircle(p.tube).translate(p.r, 0).sketchOnPlane("XZ").revolve();
  throw new Error(`Forma desconhecida: ${type}`);
};

export const drawing = (loop) => {
  if (loop.type === "circle") return rc.drawCircle(loop.r).translate(loop.cx, loop.cy);
  if (loop.type === "ellipse") {
    // O motor quer o maior raio primeiro
    const tall = loop.ry > loop.rx;
    return rc.drawEllipse(tall ? loop.ry : loop.rx, tall ? loop.rx : loop.ry).rotate(loop.angle + (tall ? 90 : 0)).translate(loop.cx, loop.cy);
  }
  if (loop.type === "rect") {
    const { x, y, w, h } = loop;
    return rc.draw([x, y]).lineTo([x + w, y]).lineTo([x + w, y + h]).lineTo([x, y + h]).close();
  }
  const pen = rc.draw(loop.start);
  let from = loop.start;
  for (const s of loop.segments) {
    if (s.pts) for (const [c1, c2, end] of globalThis.splineBeziers(from, s)) pen.cubicBezierCurveTo(end, c1, c2);
    else if (s.via) pen.threePointsArcTo(s.to, s.via);
    else pen.lineTo(s.to);
    from = s.to;
  }
  return loop.open ? pen.done() : pen.close();
};

// Um ponto do contorno e um polígono aproximado dele, para saber o que está dentro do quê
export const sample = (loop) => {
  if (loop.type === "circle") return Array.from({ length: 32 }, (_, i) => [loop.cx + loop.r * Math.cos((i / 16) * Math.PI), loop.cy + loop.r * Math.sin((i / 16) * Math.PI)]);
  if (loop.type === "ellipse") {
    const a = (loop.angle * Math.PI) / 180;
    return Array.from({ length: 32 }, (_, i) => {
      const u = loop.rx * Math.cos((i / 16) * Math.PI), v = loop.ry * Math.sin((i / 16) * Math.PI);
      return [loop.cx + u * Math.cos(a) - v * Math.sin(a), loop.cy + u * Math.sin(a) + v * Math.cos(a)];
    });
  }
  if (loop.type === "rect") return [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]];
  return [loop.start, ...loop.segments.flatMap((s, n) => (s.pts ? globalThis.splinePoints(n ? loop.segments[n - 1].to : loop.start, s, 8).slice(1)
    : s.via ? [s.via, s.to] : [s.to]))];
};
export const inside = ([x, y], polygon) => polygon.reduce((odd, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd;
}, false);

// Contornos dentro de outros viram furos (e o que está dentro do furo volta a ser sólido)
export function profileSolid(loops, make) {
  const polygons = loops.map(sample);
  const depth = polygons.map((p, i) => polygons.filter((q, j) => i !== j && inside(p[0], q)).length);
  let solid = null;
  for (const level of [...new Set(depth)].sort((a, b) => a - b)) {
    const pieces = loops.flatMap((loop, i) => (depth[i] === level ? [make(drawing(loop).sketchOnPlane("XY"), loop, level % 2 === 1)] : []));
    for (const piece of apart(pieces)) solid = !solid ? piece : level % 2 ? solid.cut(piece) : solid.fuse(piece);
  }
  return solid;
}
// Junta os pedaços que não se tocam, para cortar ou somar todos numa conta só: uma por furo relê a peça inteira a cada vez, e uma
// chapa com 40 furos levava mais de um segundo
export function apart(pieces, least = 3) {
  if (pieces.length < least) return pieces;
  const groups = [];
  for (const piece of pieces) {
    const [low, high] = piece.boundingBox.bounds, free = (g) => g.every(({ low: a, high: b }) => [0, 1, 2].some((k) => low[k] > b[k] + 1e-4 || high[k] < a[k] - 1e-4));
    let group = groups.find(free);
    if (!group) groups.push((group = []));
    group.push({ piece, low, high });
  }
  return groups.map((g) => (g.length === 1 ? g[0].piece : rc.makeCompound(g.map((x) => x.piece))));
}

// Trecho que o sólido ocupa na normal do plano, contado a partir do desenho (o mesmo de extrude.js)
export const extrudeSpan = ({ h, dir, mode, h2 }) => (mode === "sym" ? [-h / 2, h / 2] : mode === "two" ? (dir < 0 ? [-h, h2] : [-h2, h]) : dir < 0 ? [-h, 0] : [0, h]);

// Um contorno só, do plano do desenho até `length` (com sinal), com a parede inclinada: positivo abre,
// negativo fecha. O motor não inclina todo tipo de parede, então há dois jeitos, e o resultado é conferido
function slanted(loop, length, taper) {
  const prism = () => drawing(loop).sketchOnPlane("XY").extrude(length);
  if (!taper) return prism();
  const offset = Math.abs(length) * Math.tan((taper * Math.PI) / 180);
  const straight = rc.measureVolume(prism());
  const draft = () => prism().draft(-taper * Math.sign(length), (faces) => faces.when(({ element }) => Math.abs(element.normalAt().z) < 0.5));
  // Liga o contorno ao seu deslocado, na outra ponta
  const loft = () => {
    const far = loop.type !== "circle" ? drawing(loop).offset(offset, { lineJoinType: "miter" })
      : loop.r + offset > 0 && rc.drawCircle(loop.r + offset).translate(loop.cx, loop.cy);
    return drawing(loop).sketchOnPlane("XY").loftWith(far.sketchOnPlane("XY", length), { ruled: true });
  };
  const flat = loop.type === "rect" || loop.segments?.every((g) => !g.via && !g.pts);
  for (const way of flat ? [draft, loft] : [loft, draft]) {
    try {
      const solid = way();
      const volume = rc.measureVolume(solid);
      if (offset > 0 ? volume > straight : volume > 0 && volume < straight) return solid;
    } catch (_) { /* tenta o outro jeito */ }
  }
  throw new Error("taper");
}

// Corta o que passa do plano de destino ("até a face")
function trimmed(solid, { point, normal }, sign, reach) {
  const length = Math.hypot(...normal) * (Math.sign(normal[2] * sign) || 1);
  const n = normal.map((v) => v / length); // aponta para o lado que sai
  const at = point[2] + (n[0] * point[0] + n[1] * point[1]) / n[2];
  const size = reach * 8;
  let beyond = rc.makeBaseBox(size, size, size);
  const turn = (Math.acos(Math.max(-1, Math.min(1, n[2]))) * 180) / Math.PI;
  if (turn > 1e-6) beyond = beyond.rotate(turn, [0, 0, 0], Math.hypot(n[0], n[1]) > 1e-9 ? [-n[1], n[0], 0] : [1, 0, 0]);
  return solid.cut(beyond.translate([0, 0, at]));
}

// Uma chapa com furos redondos ou de lados retos que não encostam em nada. Devolve { outer: qual é o contorno, area }, ou null
export const flat = (loop) => loop.type === "rect" || (loop.type === "path" && !loop.open && loop.segments.length > 2 && loop.segments.every((s) => !s.via && !s.pts));
export function plateOf(loops) {
  if (loops.length < 3 || !loops.every((l) => l.type === "circle" || flat(l))) return null;
  const GAP = 1e-3, around = loops.map((l) => {
    if (l.type === "circle") return { c: [l.cx, l.cy], r: l.r, area: Math.PI * l.r ** 2 };
    const p = sample(l), c = [0, 1].map((k) => (Math.min(...p.map((q) => q[k])) + Math.max(...p.map((q) => q[k]))) / 2);
    return { c, p, r: Math.max(...p.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1]))), area: Math.abs(p.reduce((sum, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return sum + x * v - u * y; }, 0)) / 2 };
  });
  const outer = around.reduce((best, a, i) => (a.area > around[best].area ? i : best), 0), wall = around[outer], holes = around.filter((_, i) => i !== outer);
  const toEdge = (c) => (wall.p ? (inside(c, wall.p) ? Math.min(...wall.p.map(([ax, ay], i) => { const [bx, by] = wall.p[(i + 1) % wall.p.length], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((c[0] - ax) * dx + (c[1] - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(c[0] - ax - t * dx, c[1] - ay - t * dy); })) : -1) : wall.r - Math.hypot(c[0] - wall.c[0], c[1] - wall.c[1]));
  if (!holes.every((h, i) => toEdge(h.c) > h.r + GAP && holes.every((g, j) => j <= i || Math.hypot(h.c[0] - g.c[0], h.c[1] - g.c[1]) > h.r + g.r + GAP))) return null;
  return { outer, area: wall.area - holes.reduce((sum, h) => sum + h.area, 0) };
}
// O contorno de um círculo numa curva só: em duas, a parede do furo sairia dividida
export const roundWire = (l, from) => rc.drawSingleCircle(l.r).translate(l.cx, l.cy).sketchOnPlane("XY", from).wire;
// A face da chapa já nasce furada e só é levantada, sem cortes. Devolve null se o desenho não é esse caso (aí vale profileSolid)
function pierced(loops, from, length) {
  const plate = plateOf(loops);
  if (!plate) return null;
  const { outer } = plate, wire = (l) => (l.type === "circle" ? roundWire(l, from) : drawing(l).sketchOnPlane("XY", from).wire);
  try {
    const solid = rc.basicFaceExtrusion(rc.addHolesInFace(rc.makeFace(wire(loops[outer])), loops.filter((_, i) => i !== outer).map(wire)), new rc.Vector([0, 0, length]));
    const right = plate.area * Math.abs(length);
    if (Math.abs(rc.measureVolume(solid) - right) < right * 1e-6) return solid;
  } catch (_) { /* fica com os cortes */ }
  return null;
}

export function extruded(params) {
  const { loops, h, dir, taper, to } = params;
  const [lo, hi] = extrudeSpan(params);
  const middle = (lo + hi) / 2;
  const prism = (from, length) => profileSolid(loops, (sketch) => sketch.extrude(length).translate([0, 0, from]));
  if (!taper && !to) return pierced(loops, lo - middle, hi - lo) || prism(lo - middle, hi - lo);
  if (to) {
    const sign = dir < 0 ? -1 : 1;
    const points = loops.flatMap(sample);
    const reach = Math.max(h, ...points.map(([x, y]) => Math.hypot(x, y))) + 1;
    // Parede que abre alcança o plano mais longe do que o desenho: o sólido provisório precisa passar de lá
    const spread = Math.max(0, Math.tan(((taper || 0) * Math.PI) / 180)) * h;
    const length = h + 1 + (spread * 2 * Math.hypot(to.normal[0], to.normal[1])) / Math.abs(to.normal[2]);
    const long = profileSolid(loops, (_, loop, hole) => slanted(loop, length * sign, hole ? -(taper || 0) : taper));
    return trimmed(long, to, sign, reach * 2).translate([0, 0, -middle]);
  }
  // Inclinado: cada lado sai do plano do desenho separado
  const sides = [hi, lo].filter((v) => Math.abs(v) > 1e-9)
    .map((v) => profileSolid(loops, (_, loop, hole) => slanted(loop, v, hole ? -taper : taper)));
  return sides.reduce((a, b) => a.fuse(b)).translate([0, 0, -middle]);
}

// O eixo passa pela origem do esboço; o resultado já vem centrado ao longo dele
// (`flip` gira no sentido contrário: o mesmo ângulo em torno do eixo invertido)
export const revolved = ({ loops, axis, angle, flip }) => {
  const way = flip ? -1 : 1;
  // Eixo: "x" ou "y" do desenho, ou uma linha qualquer dele ({ at, dir })
  const line = typeof axis === "object" ? axis : { at: [0, 0], dir: axis === "x" ? [1, 0] : [0, 1] };
  const [dx, dy] = line.dir;
  const origin = [...line.at, 0];
  return profileSolid(loops, (sketch) => sketch.revolve([dx * way, dy * way, 0], { origin, angle }));
};

/* ---------------- sólidos a partir de desenhos em planos diferentes ---------------- */
// Um desenho no espaço vem como { loops, position, rotation, mirror }: o plano dele em relação à peça
export const posed = (shape, { position = [0, 0, 0], rotation = [0, 0, 0], mirror }) => {
  if (mirror) shape = shape.mirror("YZ");
  const [rx, ry, rz] = rotation;
  if (rz) shape = shape.rotate(rz, [0, 0, 0], [0, 0, 1]);
  if (ry) shape = shape.rotate(ry, [0, 0, 0], [0, 1, 0]);
  if (rx) shape = shape.rotate(rx, [0, 0, 0], [1, 0, 0]);
  return shape.translate(position);
};
// Direções do plano (u, v e a normal) e a passagem de [u, v] para o espaço
export const frameOf = (plane) => {
  const at = (u, v, w = 0) => {
    const vertex = posed(rc.makeVertex([u, v, w]), plane);
    const p = vertex.asTuple ? vertex.asTuple() : rc.getOC().BRep_Tool.Pnt(vertex.wrapped);
    return Array.isArray(p) ? p : [p.X(), p.Y(), p.Z()];
  };
  const origin = at(0, 0);
  const axis = (u, v, w) => at(u, v, w).map((c, i) => c - origin[i]);
  return { origin, x: axis(1, 0, 0), y: axis(0, 1, 0), n: axis(0, 0, 1), at };
};
export const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
export const dotOf = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
export const crossOf = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const wireOf = (loop, plane) => posed(drawing(loop).sketchOnPlane("XY").wire, plane);
// Desenhos que viram sólido ou caminho: construção e pontos soltos ficam de fora
export const drawn = (loops) => loops.filter((l) => !l.construction && !(l.segments && !l.segments.length));
export const closedOf = (loops) => drawn(loops).filter((l) => !l.open);

/* ---------- caminhos ---------- */
const circle3 = ([ax, ay], [bx, by], [cx, cy]) => {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a = ax * ax + ay * ay, b = bx * bx + by * by, c = cx * cx + cy * cy;
  return [(a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d];
};
const asPath = (l) => {
  if (l.type === "rect") {
    return { type: "path", start: [l.x, l.y], segments: [{ to: [l.x + l.w, l.y] }, { to: [l.x + l.w, l.y + l.h] }, { to: [l.x, l.y + l.h] }, { to: [l.x, l.y] }] };
  }
  return l;
};
const reversed = (path) => {
  const froms = [path.start, ...path.segments.map((s) => s.to)];
  const segments = path.segments.map((s, i) => {
    const out = { ...s, to: froms[i] };
    if (s.pts) out.pts = [...s.pts].reverse();
    if (s.g2) out.g2 = { ...(s.g2.b && { a: s.g2.b }), ...(s.g2.a && { b: s.g2.a }) };
    return out;
  }).reverse();
  return { ...path, start: froms.at(-1), segments };
};
// O caminho começa onde o perfil está: a ponta mais próxima de `near` ([u, v]) ou, fechado, o ponto dele
// mais próximo. Sem isso o perfil seria varrido deslocado
export function startingAt(loop, near) {
  const distance = (p) => Math.hypot(p[0] - near[0], p[1] - near[1]);
  if (loop.type === "circle" || loop.type === "ellipse") {
    if (loop.type === "ellipse") return loop;
    const a = Math.atan2(near[1] - loop.cy, near[0] - loop.cx);
    const at = (t) => [loop.cx + loop.r * Math.cos(a + t), loop.cy + loop.r * Math.sin(a + t)];
    return { type: "path", start: at(0), segments: [{ to: at(Math.PI), via: at(Math.PI / 2) }, { to: at(0), via: at(1.5 * Math.PI) }] };
  }
  const path = asPath(loop);
  if (path.open) {
    const end = path.segments.at(-1).to;
    return distance(end) < distance(path.start) - 1e-6 ? reversed(path) : path;
  }
  // Fechado: corta o trecho reto ou em arco no pé mais próximo e começa dali
  let best = null;
  path.segments.forEach((s, i) => {
    const from = i ? path.segments[i - 1].to : path.start;
    if (s.pts) return;
    let foot, halves;
    if (!s.via) {
      const d = [s.to[0] - from[0], s.to[1] - from[1]];
      const t = Math.max(0, Math.min(1, ((near[0] - from[0]) * d[0] + (near[1] - from[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1)));
      foot = [from[0] + d[0] * t, from[1] + d[1] * t];
      halves = [{ to: foot }, { to: s.to }];
    } else {
      const c = circle3(from, s.via, s.to);
      if (!c) return;
      const r = Math.hypot(from[0] - c[0], from[1] - c[1]);
      const angle = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
      const turn = (a, b) => ((b - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      const a0 = angle(from), ccw = turn(a0, angle(s.via)) < turn(a0, angle(s.to));
      const sweep = ccw ? turn(a0, angle(s.to)) : turn(angle(s.to), a0);
      const along = ccw ? turn(a0, angle(near)) : turn(angle(near), a0);
      if (along > sweep) return;
      const at = (t) => { const a = a0 + (ccw ? t : -t); return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; };
      foot = at(along);
      halves = [{ to: foot, via: at(along / 2) }, { to: s.to, via: at((along + sweep) / 2) }];
    }
    if (!best || distance(foot) < best.distance) best = { i, from, foot, halves, distance: distance(foot) };
  });
  if (!best) return path;
  const tail = path.segments.slice(best.i + 1), head = path.segments.slice(0, best.i);
  const [first, second] = best.halves;
  const real = (s, from) => Math.hypot(s.to[0] - from[0], s.to[1] - from[1]) > 1e-4;
  const segments = [...(real(second, best.foot) ? [second] : []), ...tail, ...head, ...(real(first, best.from) ? [first] : [])];
  return { ...path, start: real(second, best.foot) ? best.foot : best.to || path.segments[best.i].to, segments };
}
