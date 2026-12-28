// Kernel da Modelagem 3D (OpenCascade via replicad), fora da thread da tela.
import * as rc from "../../../../vendor/replicad/replicad.js";
import "./spline.js";
import { buildForm } from "./kernel-form.js";
import { stretch, volumeOf } from "./kernel-scale.js";
import { continuity, createSurfaces } from "./kernel-surface.js";
import { createMeshes, isStep } from "./kernel-mesh.js";
import { area2, triangulate2 } from "./mesh-core.js";
import { standard } from "./kernel-standard.js";
import { draftFaces, findFaces, fullRound, offsetFaces, piecesOf, pushPull, cutters, removeFaces, replaceFace, splitFaces } from "./kernel-modify.js";
import initOpenCascade from "../../../../vendor/replicad/replicad_single.js";
import { createInspect, meshInertia } from "./kernel-inspect.js";

const ready = initOpenCascade({
  locateFile: (f) => new URL(`../../../../vendor/replicad/${f}`, import.meta.url).href,
}).then((oc) => rc.setOC(oc));

const primitive = ({ type, params: p }) => {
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

const drawing = (loop) => {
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
const sample = (loop) => {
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
const inside = ([x, y], polygon) => polygon.reduce((odd, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd;
}, false);

// Contornos dentro de outros viram furos (e o que está dentro do furo volta a ser sólido)
function profileSolid(loops, make) {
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
function apart(pieces, least = 3) {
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
const extrudeSpan = ({ h, dir, mode, h2 }) => (mode === "sym" ? [-h / 2, h / 2] : mode === "two" ? (dir < 0 ? [-h, h2] : [-h2, h]) : dir < 0 ? [-h, 0] : [0, h]);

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
const flat = (loop) => loop.type === "rect" || (loop.type === "path" && !loop.open && loop.segments.length > 2 && loop.segments.every((s) => !s.via && !s.pts));
function plateOf(loops) {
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
const roundWire = (l, from) => rc.drawSingleCircle(l.r).translate(l.cx, l.cy).sketchOnPlane("XY", from).wire;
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

function extruded(params) {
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
const revolved = ({ loops, axis, angle, flip }) => {
  const way = flip ? -1 : 1;
  // Eixo: "x" ou "y" do desenho, ou uma linha qualquer dele ({ at, dir })
  const line = typeof axis === "object" ? axis : { at: [0, 0], dir: axis === "x" ? [1, 0] : [0, 1] };
  const [dx, dy] = line.dir;
  const origin = [...line.at, 0];
  return profileSolid(loops, (sketch) => sketch.revolve([dx * way, dy * way, 0], { origin, angle }));
};

/* ---------------- sólidos a partir de desenhos em planos diferentes ---------------- */
// Um desenho no espaço vem como { loops, position, rotation, mirror }: o plano dele em relação à peça
const posed = (shape, { position = [0, 0, 0], rotation = [0, 0, 0], mirror }) => {
  if (mirror) shape = shape.mirror("YZ");
  const [rx, ry, rz] = rotation;
  if (rz) shape = shape.rotate(rz, [0, 0, 0], [0, 0, 1]);
  if (ry) shape = shape.rotate(ry, [0, 0, 0], [0, 1, 0]);
  if (rx) shape = shape.rotate(rx, [0, 0, 0], [1, 0, 0]);
  return shape.translate(position);
};
// Direções do plano (u, v e a normal) e a passagem de [u, v] para o espaço
const frameOf = (plane) => {
  const at = (u, v, w = 0) => {
    const vertex = posed(rc.makeVertex([u, v, w]), plane);
    const p = vertex.asTuple ? vertex.asTuple() : rc.getOC().BRep_Tool.Pnt(vertex.wrapped);
    return Array.isArray(p) ? p : [p.X(), p.Y(), p.Z()];
  };
  const origin = at(0, 0);
  const axis = (u, v, w) => at(u, v, w).map((c, i) => c - origin[i]);
  return { origin, x: axis(1, 0, 0), y: axis(0, 1, 0), n: axis(0, 0, 1), at };
};
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const dotOf = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const crossOf = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const wireOf = (loop, plane) => posed(drawing(loop).sketchOnPlane("XY").wire, plane);
// Desenhos que viram sólido ou caminho: construção e pontos soltos ficam de fora
const drawn = (loops) => loops.filter((l) => !l.construction && !(l.segments && !l.segments.length));
const closedOf = (loops) => drawn(loops).filter((l) => !l.open);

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
function startingAt(loop, near) {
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

/* ---------- varredura ---------- */
// Perfil levado pelo caminho. `fixed`: o perfil não gira junto (orientação paralela)
function swept({ profile, path, fixed }) {
  const base = frameOf(path);
  const shape = closedOf(profile.loops);
  if (!shape.length) throw new Error("o perfil precisa ser um contorno fechado");
  const lines = drawn(path.loops);
  if (!lines.length) throw new Error("o desenho do caminho está vazio");
  // Meio do perfil visto no plano do caminho
  const local = frameOf(profile);
  const points = shape.flatMap(sample).map(([u, v]) => local.at(u, v));
  const middle = points.reduce((sum, p) => plus(sum, p, 1 / points.length), [0, 0, 0]);
  const near = [dotOf(plus(middle, base.origin, -1), base.x), dotOf(plus(middle, base.origin, -1), base.y)];
  const gap = (l) => Math.min(...(l.segments ? [l.start, ...l.segments.map((s) => s.to)] : sample(l)).map(([u, v]) => Math.hypot(u - near[0], v - near[1])));
  const line = [...lines].sort((a, b) => gap(a) - gap(b))[0];
  const spine = wireOf(startingAt(line, near), path);
  const moved = profileSolid(shape, (sketch) => {
    const wire = posed(sketch.wire, profile);
    return rc.genericSweep(wire, spine, { transitionMode: "right", ...(fixed && { support: fixedTrihedron(base) }) });
  });
  return moved;
}
// Orientação paralela: o referencial do caminho não gira
const fixedTrihedron = (frame) => {
  const oc = rc.getOC();
  return new oc.gp_Ax2(new oc.gp_Pnt(...frame.origin), new oc.gp_Dir(...frame.n), new oc.gp_Dir(...frame.x));
};

/* ---------- tubo e nervuras: uma seção levada ao longo de cada linha ---------- */
// Começo da linha e direção dela ali
function startOf(wire) {
  const p = wire.startPoint, t = wire.tangentAt(1e-9);
  return { at: p.toTuple(), along: unit(t.toTuple()) };
}
// Contorno da seção no começo da linha: `side` é a direção atravessada no plano do desenho, `up` a normal dele
function sectionWire(section, size, at, side, up) {
  const r = size / 2;
  if (section === "square") return rc.makePolygon([[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => plus(plus(at, side, a), up, b))).outerWire();
  if (section === "triangle") {
    return rc.makePolygon([0, 1, 2].map((i) => { const a = Math.PI / 2 + (i * 2 * Math.PI) / 3; return plus(plus(at, side, r * Math.cos(a)), up, r * Math.sin(a)); })).outerWire();
  }
  return rc.assembleWire([rc.makeCircle(r, at, unit(crossOf(side, up)))]);
}
function piped({ path, d, wall, section }) {
  const frame = frameOf(path);
  const lines = drawn(path.loops);
  if (!lines.length) throw new Error("o desenho do caminho está vazio");
  if (wall && wall * 2 >= d) throw new Error("a parede é grossa demais para esse tubo");
  const pieces = lines.map((line) => {
    const spine = wireOf(line, path);
    const { at, along } = startOf(spine);
    const side = unit(crossOf(frame.n, along));
    const run = (size) => rc.genericSweep(sectionWire(section, size, at, side, frame.n), spine, { transitionMode: "right" });
    const outer = run(d);
    return wall ? outer.cut(run(d - 2 * wall)) : outer;
  });
  return pieces.reduce((a, b) => a.fuse(b));
}

/* ---------- loft ---------- */
function lofted({ sections, ruled }) {
  if (sections.length < 2) throw new Error("o loft precisa de pelo menos dois desenhos");
  // Em cada desenho: o contorno de fora primeiro, depois os furos, do maior para o menor
  const area = (l) => sample(l).reduce((sum, [x, y], i, all) => { const [u, v] = all[(i + 1) % all.length]; return sum + x * v - u * y; }, 0) / 2;
  const sets = sections.map((s) => [...closedOf(s.loops)].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))));
  if (sets.some((s) => !s.length)) throw new Error("cada desenho do loft precisa de um contorno fechado");
  const count = sets[0].length;
  if (sets.some((s) => s.length !== count)) throw new Error("os desenhos precisam ter a mesma quantidade de contornos");
  const run = (i) => rc.loft(sets.map((set, k) => wireOf(set[i], sections[k])), { ruled: !!ruled });
  let solid = run(0);
  for (let i = 1; i < count; i++) solid = solid.cut(run(i));
  return solid;
}

/* ---------- mola e hélice ---------- */
// Hélice que afina (ou abre) sobre um cone; `taper` em graus, positivo abre
function helixWire(radius, pitch, turns, taper, left) {
  const height = pitch * turns;
  if (!taper) return rc.makeHelix(pitch, height, radius, [0, 0, -height / 2], [0, 0, 1], left);
  const oc = rc.getOC();
  const angle = (taper * Math.PI) / 180;
  const slant = pitch / Math.cos(angle);
  const way = (left ? -2 : 2) * Math.PI;
  const line = new oc.Geom2d_Line(new oc.gp_Pnt2d(0, 0), new oc.gp_Dir2d(way, slant));
  const segment = new oc.GC_MakeSegment2d(line.Value(0), line.Value(turns * Math.hypot(way, slant)));
  const axis = new oc.gp_Ax3(new oc.gp_Pnt(0, 0, -height / 2), new oc.gp_Dir(0, 0, 1));
  const cone = new oc.Geom_ConicalSurface(axis, angle, radius);
  const edge = new oc.BRepBuilderAPI_MakeEdge(segment.Value(), cone).Edge();
  const wire = new oc.BRepBuilderAPI_MakeWire(edge).Wire();
  oc.BRepLib.BuildCurves3d(wire);
  return rc.cast(wire);
}
function coiled({ r, pitch, turns, wire, taper = 0, section, left }) {
  if (wire >= pitch - 0.001) throw new Error("o passo precisa ser maior que a seção do fio");
  const end = r + pitch * turns * Math.tan((taper * Math.PI) / 180);
  if (Math.min(r, end) <= wire / 2) throw new Error("o diâmetro é pequeno demais para essa seção");
  const spine = helixWire(r, pitch, turns, taper, left);
  const { at } = startOf(spine);
  // A seção fica no plano que passa pelo eixo, e assim permanece a volta toda
  const radial = unit([at[0], at[1], 0]);
  return rc.genericSweep(sectionWire(section, wire, at, radial, [0, 0, 1]), spine, { frenet: true, transitionMode: "right" });
}

/* ---------- nervura, alma e relevo: crescem a partir de um desenho até a peça ---------- */
const solidsOf = (shape) => [...rc.iterTopo(shape.wrapped, "solid")].map((s) => rc.cast(s));
const extent = (shape, dir) => {
  const [min, max] = shape.boundingBox.bounds;
  const values = [min, max].flatMap((a) => [min, max].flatMap((b) => [min, max].map((c) => dotOf([a[0], b[1], c[2]], dir))));
  return [Math.min(...values), Math.max(...values)];
};
const touches = (shape, point) => {
  const vertex = rc.makeVertex(point);
  const gap = rc.measureDistanceBetween(vertex, shape);
  vertex.delete();
  return gap < 0.01;
};
const reachOf = (shape) => { const [min, max] = shape.boundingBox.bounds; return Math.hypot(...max.map((v, i) => v - min[i])); };

// Alma: cada linha do desenho vira uma parede de espessura `t`, descendo do plano até encontrar a peça
function webbed({ sketch, t, flip }, base) {
  const frame = frameOf(sketch);
  const lines = drawn(sketch.loops);
  if (!lines.length) throw new Error("desenhe as linhas das paredes");
  const center = base.boundingBox.center;
  // O lado da peça primeiro; se por ele não der, o outro
  const near = (dotOf(plus(center, frame.origin, -1), frame.n) >= 0 ? 1 : -1) * (flip ? -1 : 1);
  const depth = reachOf(base) + Math.abs(dotOf(plus(center, frame.origin, -1), frame.n)) + 10;
  const build = (way) => {
    const down = frame.n.map((v) => v * way);
    const top = dotOf(frame.origin, down);
    const added = [];
    for (const line of lines) {
      const spine = wireOf(line, sketch);
      const { at, along } = startOf(spine);
      const side = unit(crossOf(frame.n, along));
      const profile = rc.makePolygon([plus(at, side, -t / 2), plus(at, side, t / 2), plus(plus(at, side, t / 2), down, depth), plus(plus(at, side, -t / 2), down, depth)]).outerWire();
      const ribbon = rc.genericSweep(profile, spine, { transitionMode: "right" });
      // Valem os pedaços que saem do plano do desenho e terminam na peça; o que passa direto fica de fora
      const kept = solidsOf(ribbon.cut(base.clone())).filter((piece) => {
        const [from, to] = extent(piece, down);
        return from < top + 0.01 && to < top + depth - 0.01;
      });
      if (!kept.length) return null;
      added.push(...kept);
    }
    return added;
  };
  const added = build(near) || build(-near);
  if (!added) throw new Error("não há peça por baixo dessas linhas para as paredes chegarem");
  return added.reduce((solid, piece) => solid.fuse(piece), base);
}

// Nervura: a linha aberta preenche, no plano dela, o espaço até a peça; a espessura é para os dois lados
function ribbed({ sketch, t, flip }, base) {
  const frame = frameOf(sketch);
  const lines = drawn(sketch.loops).filter((l) => l.open);
  if (!lines.length) throw new Error("a nervura sai de uma linha aberta");
  const center = base.boundingBox.center;
  const toward = plus(center, frame.origin, -1);
  const target = [dotOf(toward, frame.x), dotOf(toward, frame.y)];
  const far = reachOf(base) * 2 + 20;
  let solid = base;
  for (const line of lines) {
    const points = [line.start, ...line.segments.map((s) => s.to)];
    const [a, b] = [points[0], points.at(-1)];
    const chord = unit([b[0] - a[0], b[1] - a[1]]);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let across = [-chord[1], chord[0]];
    const toPart = (target[0] - mid[0]) * across[0] + (target[1] - mid[1]) * across[1];
    if ((toPart < 0) !== !!flip) across = [-across[0], -across[1]];
    // As pontas seguem na direção em que a linha chegava, para alcançar a peça
    const heading = (segment, from, atEnd) => {
      const to = atEnd ? segment.to : from, other = atEnd ? (segment.pts?.at(-1) || segment.via || from) : (segment.pts?.[0] || segment.via || segment.to);
      return unit([to[0] - other[0], to[1] - other[1]]);
    };
    const head = heading(line.segments[0], a, false);
    const tail = heading(line.segments.at(-1), points.at(-2), true);
    const a2 = [a[0] + head[0] * far, a[1] + head[1] * far], b2 = [b[0] + tail[0] * far, b[1] + tail[1] * far];
    const spine = wireOf(line, sketch);
    const probes = [0.5, 0.05, 0.2, 0.35, 0.65, 0.8, 0.95].map((k) => spine.pointAt(k).toTuple());
    // O lado da peça primeiro; só um dos dois costuma ficar fechado por ela
    const build = (fill) => {
      const shift = (p) => [p[0] + fill[0] * far * 2, p[1] + fill[1] * far * 2];
      const region = { type: "path", start: a2, segments: [{ to: a }, ...line.segments, { to: b2 }, { to: shift(b2) }, { to: shift(a2) }, { to: a2 }] };
      const block = posed(drawing(region).sketchOnPlane("XY").extrude(t).translate([0, 0, -t / 2]), sketch);
      const down = unit(plus(frame.x.map((v) => v * fill[0]), frame.y, fill[1]));
      const limit = extent(base, down)[1] + 0.01;
      const kept = solidsOf(block.cut(solid.clone())).filter((piece) => extent(piece, down)[1] < limit && probes.some((p) => touches(piece, p)));
      return kept.length ? kept : null;
    };
    const kept = build(across) || build([-across[0], -across[1]]);
    if (!kept) throw new Error("a linha precisa chegar até a peça dos dois lados");
    solid = kept.reduce((part, piece) => part.fuse(piece), solid);
  }
  return solid;
}

// Relevo: o contorno é projetado na peça e vira saliência (ou rebaixo) que acompanha a superfície
function embossed({ sketch, d, sunk }, base) {
  const frame = frameOf(sketch);
  const loops = closedOf(sketch.loops);
  if (!loops.length) throw new Error("o relevo precisa de um contorno fechado");
  const center = base.boundingBox.center;
  const way = dotOf(plus(center, frame.origin, -1), frame.n) >= 0 ? 1 : -1;
  const into = frame.n.map((v) => v * way);
  // Desenho apoiado numa face plana: basta subir ou descer reto
  const flat = base.faces.some((face) => face.geomType === "PLANE" && Math.abs(dotOf(face.normalAt().toTuple(), frame.n)) > 0.999
    && Math.abs(dotOf(plus(face.center.toTuple(), frame.origin, -1), frame.n)) < 0.01);
  const far = reachOf(base) + Math.abs(dotOf(plus(center, frame.origin, -1), frame.n)) + 10;
  const prism = (group, from, to) => posed(profileSolid(group, (sketch_) => sketch_.extrude((to - from) * way).translate([0, 0, from * way])), sketch);
  // Cada contorno de fora, com os furos dele, é tratado à parte
  const polygons = loops.map(sample);
  const depth = polygons.map((p, i) => polygons.filter((q, j) => i !== j && inside(p[0], q)).length);
  const groups = loops.map((loop, i) => (depth[i] % 2 ? null : [loop, ...loops.filter((_, j) => depth[j] === depth[i] + 1 && inside(polygons[j][0], polygons[i]))])).filter(Boolean);
  let shell = null;
  if (!flat) {
    try {
      shell = sunk ? base.clone().cut(rc.makeOffset(base.clone(), -d)) : rc.makeOffset(base.clone(), d).cut(base.clone());
    } catch (_) {
      throw new Error("o motor não conseguiu acompanhar essa superfície: desenhe sobre uma face plana");
    }
  }
  let solid = base;
  for (const group of groups) {
    let pieces;
    if (flat) pieces = [sunk ? prism(group, -0.01, d) : prism(group, -d, 0)];
    else {
      const all = solidsOf(prism(group, -d - 0.1, far).intersect(shell.clone()));
      const first = Math.min(...all.map((p) => extent(p, into)[0]));
      pieces = all.filter((p) => extent(p, into)[0] < first + d * 0.5 + 0.01 || all.length === 1);
    }
    if (!pieces.length) throw new Error("o desenho não cai sobre a peça");
    solid = pieces.reduce((part, piece) => (sunk ? part.cut(piece) : part.fuse(piece)), solid);
  }
  // Sobrou solto no ar (ou nada mudou): o desenho está fora da peça
  if (solidsOf(solid).length > solidsOf(base).length || Math.abs(rc.measureVolume(solid) - rc.measureVolume(base)) < 1e-4) {
    throw new Error("o desenho não cai sobre a peça");
  }
  return solid;
}

/* ---------- engrossar ---------- */
function thickened({ faces: refs, t }, base) {
  const oc = rc.getOC();
  const faces = locate(base, refs, base.faces, (face) => ({ point: face.center.toTuple(), dir: face.normalAt().normalized().toTuple() }));
  if (!faces.length) throw new Error("a face escolhida não existe mais");
  const source = faces.length === 1 ? faces[0] : rc.weldShellsAndFaces(faces);
  const maker = new oc.BRepOffsetAPI_MakeThickSolid();
  maker.MakeThickSolidBySimple(source.wrapped, t);
  let solid;
  try {
    maker.Build(new oc.Message_ProgressRange());
    solid = rc.cast(maker.Shape());
  } catch (_) {
    throw new Error("não foi possível engrossar essa face com essa espessura");
  }
  if (rc.measureVolume(solid) < 0) solid = rc.cast(solid.wrapped.Reversed());
  if (rc.measureVolume(solid) < 1e-6) throw new Error("não foi possível engrossar essa face com essa espessura");
  return solid;
}

/* ---------- modificações de faces e corpos ---------- */
const chosenFaces = (base, refs) => {
  const faces = findFaces(base, refs, () => lost++);
  if (!faces.length) throw new Error("a face escolhida não existe mais");
  return faces;
};
const toolsOf = (base, tool) => {
  if (tool.plane) return cutters(base, { plane: tool.plane });
  const wires = drawn(tool.sketch.loops).map((loop) => wireOf(loop, tool.sketch));
  if (!wires.length) throw new Error("o desenho do corte está vazio");
  return cutters(base, { wires, normal: frameOf(tool.sketch).n });
};
const MODIFY = {
  fullfillet: (p, base) => chosenFaces(base, p.faces).reduce((shape, face) => fullRound(shape, face), base),
  presspull: (p, base) => pushPull(base, chosenFaces(base, p.faces), p.d),
  offsetface: (p, base) => offsetFaces(base, chosenFaces(base, p.faces), p.d),
  replaceface: (p, base) => replaceFace(base, chosenFaces(base, p.faces)[0], p.to),
  deleteface: (p, base) => removeFaces(base, chosenFaces(base, p.faces)),
  draft: (p, base) => draftFaces(base, chosenFaces(base, p.faces), p.angle, p.neutral),
  splitface: (p, base) => splitFaces(base, chosenFaces(base, p.faces), toolsOf(base, p.tool)),
  // Um dos corpos em que o corte deixa a peça: o mais parecido com o guardado
  split(p, base) {
    const cells = piecesOf(base, toolsOf(base, p.tool));
    if (cells.length < 2) throw new Error("o corte não atravessa a peça");
    const [best] = nearest(cells, [p.piece]);
    if (!best) throw new Error("o pedaço escolhido não existe mais");
    return best.shape;
  },
};
// Os corpos mais parecidos (meio e volume) com os guardados
function nearest(cells, refs) {
  const chosen = [];
  for (const ref of refs) {
    let best = null, cost = Infinity;
    for (const cell of cells) {
      const c = Math.hypot(...cell.center.map((v, i) => v - ref.center[i])) / (Math.cbrt(ref.volume) || 1) + Math.abs(cell.volume - ref.volume) / (ref.volume || 1);
      if (c < cost && !chosen.includes(cell)) { best = cell; cost = c; }
    }
    if (best && cost < 0.8) chosen.push(best);
    else lost++;
  }
  return chosen;
}

const surfaces = createSurfaces({ wireOf, frameOf, drawn, placed, findFaces, startingAt, toolsOf, miss: () => lost++ });

/* ---------- padrão de recursos ---------- */
// Repete o que o último passo fez na peça (o que ele pôs e o que ele tirou)
async function patterned({ params: p, children: [step] }, meshes) {
  const full = await placed(step, meshes);
  if (!step.children?.length) throw new Error("essa peça não tem um recurso para repetir");
  let base = await placed(step.children[0], meshes);
  if (step.mirror) base = base.mirror("YZ");
  if (step.params.k && step.params.k !== 1) base = base.scale(step.params.k, [0, 0, 0]);
  base = stretched(base, step.params);
  const has = (shape) => solidsOf(shape).length && rc.measureVolume(shape) > 1e-4;
  const added = full.clone().cut(base.clone()), removed = base.cut(full.clone());
  const moves = [];
  if (p.mode === "circle") {
    const axis = [0, 0, 0];
    axis[p.axis ?? 2] = 1;
    const count = Math.min(60, Math.round(p.count));
    // Volta inteira não repete em cima do original
    const step_ = Math.abs(p.angle) >= 359.999 ? p.angle / count : p.angle / (count - 1);
    const center = full.boundingBox.center;
    for (let i = 1; i < count; i++) moves.push((shape) => shape.rotate(step_ * i, center, axis));
  } else {
    const counts = [p.nx, p.ny, p.nz].map((n) => Math.max(1, Math.min(30, Math.round(n || 1))));
    for (let i = 0; i < counts[0]; i++) {
      for (let j = 0; j < counts[1]; j++) {
        for (let k = 0; k < counts[2]; k++) {
          if (i || j || k) moves.push((shape) => shape.translate([i * (p.dx || 0), j * (p.dy || 0), k * (p.dz || 0)]));
        }
      }
    }
  }
  if (!moves.length) return full;
  if (moves.length > 100) throw new Error("são cópias demais de uma vez");
  let result = full;
  for (const move of moves) {
    if (has(added)) result = result.fuse(move(added.clone()));
    if (has(removed)) result = result.cut(move(removed.clone()));
  }
  if (Math.abs(rc.measureVolume(result) - rc.measureVolume(full)) < 1e-4) throw new Error("as cópias caem fora da peça: mude a distância ou o eixo");
  return result.simplify();
}

/* ---------- preenchimento de contorno ---------- */
// Todos os volumes fechados que as peças (e os planos da origem) delimitam
async function cellsOf({ children, params }, meshes) {
  const oc = rc.getOC();
  const tools = [];
  for (const child of children) tools.push(await placed(child, meshes));
  const boxes = tools.map((s) => s.boundingBox.bounds);
  const min = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[0][i])) - 5);
  const max = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[1][i])) + 5);
  const whole = rc.makeBox(min, max);
  const size = Math.hypot(...max.map((v, i) => v - min[i]));
  const normals = { xy: 2, xz: 1, yz: 0 };
  for (const name of params.planes || []) {
    const axis = normals[name], at = params.origin?.[axis] ?? 0;
    const [i, j] = [0, 1, 2].filter((k) => k !== axis);
    const corner = (a, b) => { const p = [0, 0, 0]; p[axis] = at; p[i] = a; p[j] = b; return p; };
    tools.push(rc.makePolygon([corner(min[i] - size, min[j] - size), corner(max[i] + size, min[j] - size), corner(max[i] + size, max[j] + size), corner(min[i] - size, max[j] + size)]));
  }
  const list = (shapes) => {
    const out = new oc.NCollection_List_TopoDS_Shape();
    shapes.forEach((s) => out.Append(s.wrapped));
    return out;
  };
  const splitter = new oc.BRepAlgoAPI_Splitter();
  splitter.SetArguments(list([whole]));
  splitter.SetTools(list(tools));
  splitter.Build(new oc.Message_ProgressRange());
  const inner = solidsOf(rc.cast(splitter.Shape())).filter((cell) => {
    const [lo, hi] = cell.boundingBox.bounds;
    return lo.every((v, i) => v > min[i] + 0.01) && hi.every((v, i) => v < max[i] - 0.01);
  });
  return inner.map((shape) => {
    const props = rc.measureShapeVolumeProperties(shape);
    return { shape, volume: props.volume, center: props.centerOfMass.map((v) => Math.round(v * 1000) / 1000) };
  });
}
async function filled(feature, meshes) {
  const cells = await cellsOf(feature, meshes);
  const chosen = [];
  for (const ref of feature.params.cells) {
    let best = null, cost = Infinity;
    for (const cell of cells) {
      const c = Math.hypot(...cell.center.map((v, i) => v - ref.center[i])) / (Math.cbrt(ref.volume) || 1) + Math.abs(cell.volume - ref.volume) / (ref.volume || 1);
      if (c < cost && !chosen.includes(cell)) { best = cell; cost = c; }
    }
    if (best && cost < 0.6) chosen.push(best);
    else lost++;
  }
  if (!chosen.length) throw new Error("os volumes escolhidos não existem mais");
  return chosen.map((c) => c.shape).reduce((a, b) => a.fuse(b)).simplify();
}

const GROWN = { rib: ribbed, web: webbed, emboss: embossed };

// Acabamentos guardam as faces e arestas pela posição relativa na caixa da peça, mais a direção:
// assim a escolha continua valendo quando as medidas de um passo anterior mudam
let lost = 0;
function locate(shape, refs, items, describe) {
  const [min, max] = shape.boundingBox.bounds;
  const diagonal = Math.hypot(...max.map((v, i) => v - min[i])) || 1;
  const candidates = items.map((item) => ({ item, ...describe(item) }));
  const found = new Set();
  for (const ref of refs) {
    const target = ref.at.map((t, i) => min[i] + t * (max[i] - min[i]));
    let best = null, bestCost = 0.3;
    for (const c of candidates) {
      let cost = Math.hypot(...target.map((v, i) => v - c.point[i])) / diagonal;
      if (ref.dir && c.dir) cost += (1 - Math.abs(ref.dir.reduce((sum, v, i) => sum + v * c.dir[i], 0))) * 0.5;
      if (cost < bestCost) { best = c.item; bestCost = cost; }
    }
    if (best) found.add(best);
    else lost++;
  }
  return [...found];
}

// Passo normal das métricas; os finos e os de polegada chegam no próprio passo
const PITCH = { 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 24: 3 };

// Rosca métrica ISO (perfil básico de 60°), helicoidal e à direita, entrando pela face
// Broca para abrir a rosca: é o diâmetro do furo liso
const DRILL = { 3: 2.5, 4: 3.3, 5: 4.2, 6: 5, 8: 6.8, 10: 8.5 };

// Boca do furo para a cabeça do parafuso, por M: folga de passagem (ISO 273), rebaixo (diâmetro e
// fundura, para o Allen ISO 4762) e diâmetro do escareado (cabeça chata ISO 10642, 90°)
const HEADS = {
  2: [2.4, 4.4, 2.2, 4.4], 2.5: [2.9, 5.5, 2.7, 5.5], 3: [3.4, 6.5, 3.4, 6.7], 4: [4.5, 8, 4.4, 9], 5: [5.5, 10, 5.4, 11.2],
  6: [6.6, 11, 6.4, 13.4], 8: [9, 15, 8.6, 17.9], 10: [11, 18, 10.6, 22.4], 12: [13.5, 20, 12.6, 26.9], 14: [15.5, 24, 14.6, 30.8],
  16: [17.5, 26, 16.6, 33.6], 18: [20, 30, 18.6, 36], 20: [22, 33, 20.6, 40.3], 24: [26, 40, 24.8, 40.3],
};
const headOf = (m) => HEADS[m] || [1.1 * m, 1.75 * m, 1.07 * m, 2.1 * m]; // roscas em polegada: proporcional
const pitchOf = (m, pitch) => pitch || PITCH[m] || Math.max(0.5, m * 0.15);
// Broca para abrir a rosca: a tabela nas M de passo normal; nas demais, diâmetro menos o passo
const drillOf = (m, pitch) => (pitchOf(m, pitch) === PITCH[m] && DRILL[m]) || m - pitchOf(m, pitch);

// Todos os furos do passo numa operação só; os pontos se referem à caixa da peça antes deles
function cutHoles({ holes = [], ...first }, shape) {
  const bounds = shape.boundingBox.bounds;
  const cut = first.external ? cutBolt : cutThread;
  // Um furo marcado de outro tamanho não herda o passo fino do principal
  const all = [first, ...holes.map((hole) => ({ ...first, ...(hole.m !== first.m && { pitch: 0 }), ...hole }))];
  // Várias roscas: encaixadas de uma vez, se couber; senão, uma a uma
  if (all.length > 1 && !first.external && !first.plain && !first.preview) {
    const parts = [];
    for (const hole of all) { const part = cutThread(hole, shape, bounds, true, true); if (!part) break; parts.push(part); }
    const made = parts.length === all.length && fitThreads(shape, parts);
    if (made) return parts.reduce((part, { finish }) => finish(part), made);
  }
  return all.reduce((part, hole) => cut(hole, part, bounds, holes.length > 0), shape);
}

// Leva uma ferramenta feita em volta de Z (entrando para baixo) até o ponto e a direção da face
function placer([nx, ny, nz], point) {
  const angle = (Math.acos(Math.max(-1, Math.min(1, nz))) * 180) / Math.PI;
  return (tool) => {
    if (angle > 0.01) tool = tool.rotate(angle, [0, 0, 0], Math.hypot(nx, ny) > 1e-6 ? [-ny, nx, 0] : [1, 0, 0]);
    return tool.translate(point);
  };
}
const inBounds = ([min, max], at) => at.map((t, i) => min[i] + t * (max[i] - min[i]));

// Vão da rosca: o perfil (4 cantos [raio, altura]) percorrendo uma hélice à direita, de -depth até a face.
// Superfícies regradas entre hélices exatas, uma por volta: com uma face só para todas as voltas,
// a malha saía com triângulos atravessando o furo (M3, por exemplo)
function groove(corners, pitch, depth) {
  const turns = Math.ceil((depth + pitch) / pitch);
  const faces = [];
  for (let turn = 0; turn < turns; turn++) {
    const helices = corners.map(([r, z]) => rc.makeHelix(pitch, pitch, r, [0, 0, z - depth + turn * pitch]));
    const cap = (end) => rc.makePolygon(helices.map((h) => [h[end].x, h[end].y, h[end].z]));
    faces.push(...helices.map((h, i) => rc.loft([h, helices[(i + 1) % 4]], { ruled: true }, true)));
    if (turn === 0) faces.push(cap("startPoint"));
    if (turn === turns - 1) faces.push(cap("endPoint"));
  }
  return rc.makeSolid(faces);
}

/* Rosca guardada. Cortar as hélices leva segundos, e o resultado só depende do tamanho e do passo: ele é feito uma vez, num pedaço de
   barra comprido, e depois só aparado na altura e encaixado na peça, no lugar de um miolo liso do mesmo tamanho.
   kind: "in" (furo) ou "out" (pino); column: raio do miolo; reach: até onde a peça é aberta em volta dele; make(long): o pedaço de
   barra com a rosca de `long` mm, da altura 0 para baixo, mais TAIL passos lisos no fim.
   Devolve { zone: o que abrir na peça, piece: o miolo com a rosca, change: quanto o volume muda }, ou null quando o encaixe não serve
   (o miolo não é uma coluna cheia) ou não vale: na primeira vez que um tamanho aparece */
let again = false; // o pedido é um quadro de animação: outros iguais vêm logo atrás
const threads = new Map(), seenThreads = new Set(), TAIL = 0.9;
function threadPiece(shape, { kind, m, pitch, depth, column, reach, place, make, often }) {
  const key = `${kind}|${m}|${pitch}`, low = depth + TAIL * pitch, bar = (radius, from, to) => rc.makeCylinder(radius, to - from, [0, 0, from]);
  if (!often && !again && !seenThreads.has(key)) { seenThreads.add(key); return null; }
  try {
    const zone = () => place(bar(reach, -low, 1)), core = shape.clone().intersect(zone()), filled = rc.measureVolume(core), tall = filled / (Math.PI * column ** 2);
    if (!(tall > pitch) || tall > low + 1e-4) return null;
    const through = tall < low - 1e-4, bottom = through ? tall : low;
    // Só serve uma coluna cheia, da face para dentro: o que sobra dela fora desse cilindro tem de ser nada
    if (rc.measureVolume(core.intersect(place(bar(column, -bottom, 0)))) < filled * (1 - 1e-6)) return null;
    let kept = threads.get(key);
    if (!kept || kept.long < depth) {
      const long = Math.ceil(depth / pitch + 2) * pitch;
      kept = { long, shape: make(long), cuts: new Map() };
    }
    threads.delete(key);
    threads.set(key, kept);
    if (threads.size > 4) threads.delete(threads.keys().next().value);
    const size = `${depth.toFixed(6)}|${bottom.toFixed(4)}`;
    let piece = kept.cuts.get(size);
    if (!piece) {
      const wide = column * 4 + 10, far = kept.long + 10 * pitch;
      piece = kept.shape.clone().translate([0, 0, kept.long - depth]).cut(rc.makeBaseBox(wide, wide, far), { simplify: false });
      if (through) piece = piece.cut(rc.makeBaseBox(wide, wide, far).translate([0, 0, -bottom - far]), { simplify: false });
      if (kept.cuts.size > 5) kept.cuts.delete(kept.cuts.keys().next().value);
      kept.cuts.set(size, piece);
    }
    return { zone: zone(), piece: place(piece.clone()), change: rc.measureVolume(piece) - filled, filled };
  } catch (_) { return null; }
}
// Abre os miolos e encaixa as roscas, todas de uma vez. null: uma encosta na outra, ou o volume não bateu
function fitThreads(shape, parts) {
  try {
    const zones = apart(parts.map((p) => p.zone), 2);
    if (zones.length !== 1) return null;
    const want = rc.measureVolume(shape) + parts.reduce((sum, p) => sum + p.change, 0), pieces = parts.length > 1 ? rc.makeCompound(parts.map((p) => p.piece)) : parts[0].piece;
    const out = shape.clone().cut(zones[0], { simplify: false }).fuse(pieces, { optimisation: "sameFace" });
    return Math.abs(rc.measureVolume(out) - want) < Math.max(1e-3, parts.reduce((sum, p) => sum + p.filled, 0) * 1e-5) ? out : null;
  } catch (_) { return null; }
}

// Rebaixo (bore) ou escareado (sink) na boca de um furo de raio `radius`
function mouth(head, m, radius) {
  const [, bore, deep, sink] = headOf(m);
  if (head === "bore") return rc.makeCylinder(bore / 2, deep + 1, [0, 0, -deep]);
  const wide = sink / 2, down = wide - radius; // 90°: desce o mesmo que fecha
  return rc.draw([0, -down]).lineTo([radius, -down]).lineTo([wide, 0]).lineTo([wide, 1]).lineTo([0, 1]).close().sketchOnPlane("XZ").revolve();
}

// Rosca métrica ISO ou unificada (perfil básico de 60°), helicoidal e à direita, entrando pela face.
// `head`: "bore" ou "sink"; `fit: "pass"`: furo liso na folga de passagem do parafuso
function cutThread({ m, pitch: chosen, depth, at, normal, preview, plain, head, fit }, shape, bounds, several, onlyPiece) {
  const pitch = pitchOf(m, chosen);
  const major = m / 2, minor = Math.max(0.2, (m - 1.0825 * pitch) / 2);
  const place = placer(normal, inBounds(bounds, at));
  const bore = (radius) => rc.makeCylinder(radius, depth + 1, [0, 0, -depth]);
  const finish = (part, radius) => (head ? part.cut(place(mouth(head, m, radius))) : part);
  if (plain) {
    const radius = (fit === "pass" ? headOf(m)[0] : drillOf(m, chosen)) / 2;
    return finish(shape.cut(place(bore(radius))), radius);
  }
  // Enquanto a profundidade é escolhida, um furo liso no diâmetro M: a rosca leva segundos
  if (preview) return finish(shape.cut(place(bore(major))), major);
  // O vão tem 3/4 do passo no diâmetro menor (crista plana de P/4) e 1/8 no maior (fundo de P/8).
  // Ele entra um pouco no miolo para não sobrar face coincidente
  const inner = minor - 0.05;
  const wide = (0.75 * pitch) / 2 + 0.05 * Math.tan(Math.PI / 6), narrow = pitch / 16;
  const profile = [[inner, -wide], [major, -narrow], [major, narrow], [inner, wide]], column = major + 0.4 * pitch;
  const part = threadPiece(shape, { kind: "in", m, pitch, depth, column, reach: column, place, often: several, make: (long) => rc.makeCylinder(column, long + TAIL * pitch, [0, 0, -long - TAIL * pitch]).cut(groove(profile, pitch, long), { simplify: false }).cut(rc.makeCylinder(minor, long + 1, [0, 0, -long]), { simplify: false }) });
  if (onlyPiece) return part && { ...part, finish: (made) => finish(made, minor) };
  const quick = part && fitThreads(shape, [part]);
  if (quick) return finish(quick, minor);
  const ridge = groove(profile, pitch, depth);
  if (!several) step("thread-ridge");
  // O filete primeiro e o furo depois: na ordem contrária o motor ignorava o filete em alguns tamanhos
  const threaded = shape.cut(place(ridge));
  if (rc.measureVolume(shape) - rc.measureVolume(threaded) < 1e-3) throw new Error("não foi possível gerar a rosca neste ponto");
  if (!several) step("thread-core");
  const holed = finish(threaded.cut(place(bore(minor))), minor);
  if (!several) step("thread-mesh");
  return holed;
}

// Ponta redonda de um pino: a face plana no ponto, cujo contorno é um círculo em volta dele
function pinEnd(shape, point, normal) {
  for (const face of shape.faces) {
    if (face.geomType !== "PLANE") continue;
    const n = face.normalAt().normalized().toTuple();
    if (n.reduce((sum, v, i) => sum + v * normal[i], 0) < 0.99) continue;
    const edges = face.outerWire().edges;
    if (!edges.every((e) => e.geomType === "CIRCLE")) continue;
    // Três pontos do contorno dão o centro
    const [a, b, c] = (edges.length > 1 ? [edges[0].pointAt(0), edges[0].pointAt(0.5), edges[0].pointAt(1)] : [0, 1 / 3, 2 / 3].map((t) => edges[0].pointAt(t))).map((v) => v.toTuple());
    const sub = (u, v) => u.map((x, i) => x - v[i]);
    const dot = (u, v) => u.reduce((sum, x, i) => sum + x * v[i], 0);
    const u = sub(a, c), v = sub(b, c);
    const den = 2 * (dot(u, u) * dot(v, v) - dot(u, v) ** 2);
    if (Math.abs(den) < 1e-9) continue;
    const s = (dot(v, v) * (dot(u, u) - dot(u, v))) / den, t = (dot(u, u) * (dot(v, v) - dot(u, v))) / den;
    const center = c.map((x, i) => x + s * u[i] + t * v[i]);
    const radius = Math.hypot(...sub(a, center));
    const off = sub(point, center);
    if (Math.abs(dot(off, normal)) < 0.05 && Math.hypot(...off) < radius + 0.05) return { center, radius };
  }
  return null;
}

// Rosca externa: torneia a ponta até o diâmetro M e abre o vão em volta
function cutBolt({ m, pitch: chosen, depth, at, normal, preview }, shape, bounds) {
  const pin = pinEnd(shape, inBounds(bounds, at), normal);
  if (!pin) throw new Error("a rosca externa começa na ponta redonda de um pino");
  if (m / 2 > pin.radius + 0.01) throw new Error(`o pino tem só ${Math.round(pin.radius * 200) / 100} mm de diâmetro`);
  const pitch = pitchOf(m, chosen);
  const major = m / 2, minor = major - 0.5413 * pitch;
  if (minor < 0.2) throw new Error("o passo é grande demais para esse diâmetro");
  const place = placer(normal, pin.center);
  const ring = (inner) => rc.makeCylinder(pin.radius + 1, depth + 1, [0, 0, -depth]).cut(rc.makeCylinder(inner, depth + 3, [0, 0, -depth - 1]));
  const turned = pin.radius - major > 0.005 ? shape.cut(place(ring(major))) : shape;
  // Na prévia, só o rebaixo até o diâmetro menor: a rosca leva segundos
  if (preview) return shape.cut(place(ring(minor)));
  step("thread-ridge");
  // O vão tem 7/8 do passo por fora (crista plana de P/8) e 1/4 no fundo; passa um pouco da superfície
  const outer = major + 0.05;
  const wide = (7 * pitch) / 16 + 0.05 * Math.tan(Math.PI / 6), narrow = pitch / 8;
  const profile = [[outer, wide], [minor, narrow], [minor, -narrow], [outer, -wide]];
  const part = threadPiece(turned, { kind: "out", m, pitch, depth, column: major, reach: pin.radius + 1, place, make: (long) => rc.makeCylinder(major, long + TAIL * pitch, [0, 0, -long - TAIL * pitch]).cut(groove(profile, pitch, long), { simplify: false }) });
  const quick = part && fitThreads(turned, [part]);
  if (quick) return quick;
  const threaded = turned.cut(place(groove(profile, pitch, depth)));
  if (rc.measureVolume(turned) - rc.measureVolume(threaded) < 1e-3) throw new Error("não foi possível gerar a rosca neste pino");
  step("thread-mesh");
  return threaded;
}

async function refined({ type, params: p, children }, meshes) {
  const base = await placed(children[0], meshes);
  if (type === "thread") return cutHoles(p, base);
  if (MODIFY[type]) return MODIFY[type](p, base);
  if (GROWN[type]) return GROWN[type](p, base).simplify();
  if (type === "thicken") {
    const added = thickened(p, base);
    if (!p.join) return added;
    // Para fora soma na peça; para dentro, tira dela
    const whole = await placed(children[0], meshes);
    return (p.t < 0 ? whole.cut(added) : whole.fuse(added)).simplify();
  }
  const size = type === "fillet" ? p.r : p.d;
  // Os cantos são lidos na peça original, antes de as arestas mudarem
  const corners = type === "shell" ? [] : findCorners(base, p.corners || [], size);
  let shape = base;
  try {
    if (type === "shell") {
      const faces = locate(base, p.faces, base.faces, (face) => ({ point: face.center.toTuple(), dir: face.normalAt().normalized().toTuple() }));
      if (!faces.length) return base;
      return base.shell({ thickness: p.t, filter: { find: () => faces } });
    }
    const chosen = p.edges && locate(base, p.edges, base.edges, (edge) => ({ point: edge.pointAt(0.5).toTuple(), dir: edge.tangentAt(0.5).normalized().toTuple() }));
    // Filete de raio variável: `r` numa ponta da aresta e `r2` na outra
    const radius = type === "fillet" && p.r2 > 0 && p.r2 !== p.r ? (p.swap ? [p.r2, p.r] : [p.r, p.r2]) : size;
    if (!chosen || chosen.length) {
      const pick = chosen ? (edge) => (chosen.some((c) => c.isSame(edge)) ? radius : null) : radius;
      shape = type === "fillet" ? base.fillet(pick) : base.chamfer(pick);
    }
    for (const corner of corners) shape = shape.cut(cornerTool(type, corner, size));
    return shape;
  } catch (e) {
    throw new Error("o valor é grande demais para essa forma");
  }
}

// Acha os vértices escolhidos e, em cada um, a direção das três arestas retas que saem dele
function findCorners(shape, refs, size) {
  if (!refs.length) return [];
  const edges = shape.edges.map((edge) => ({ edge, ends: [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()] }));
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const vertices = [];
  for (const { ends } of edges) for (const end of ends) if (!vertices.some((v) => distance(v, end) < 1e-4)) vertices.push(end);
  return locate(shape, refs, vertices, (vertex) => ({ point: vertex })).map((vertex) => {
    const directions = [];
    for (const { edge, ends } of edges) {
      const i = ends.findIndex((end) => distance(end, vertex) < 1e-4);
      if (i < 0) continue;
      const other = ends[1 - i], length = distance(vertex, other);
      if (length < 1e-4) continue;
      const u = other.map((v, k) => (v - vertex[k]) / length);
      if (directions.some((d) => distance(d, u) < 1e-4)) continue;
      if (edge.geomType !== "LINE") throw new Error("um canto só pode ser tratado onde se encontram três arestas retas");
      if (size >= length) throw new Error("o valor é maior que a aresta");
      directions.push(u);
    }
    if (directions.length !== 3) throw new Error("um canto só pode ser tratado onde se encontram três arestas retas");
    return { vertex, directions };
  });
}

const solidOf = (faces) => rc.makeSolid(faces.map((points) => rc.makePolygon(points)));

// O material a tirar de um canto, sem mexer no resto das arestas.
// Chanfro: um plano pelos três pontos a "size" do vértice. Filete: o que, dessa mesma ponta, sobra fora
// de uma esfera que toca as três arestas nesses pontos (deixa um arco tangente em cada face).
function cornerTool(type, { vertex, directions: [a, b, c] }, size) {
  const at = (x, y, z) => vertex.map((v, i) => v + a[i] * x + b[i] * y + c[i] * z);
  // A ponta do canto: termina no plano dos três pontos e passa um pouco para fora das faces
  const points = [at(size, 0, 0), at(0, size, 0), at(0, 0, size)];
  const middle = vertex.map((_, i) => (points[0][i] + points[1][i] + points[2][i]) / 3);
  const [p, q, r] = points.map((point) => point.map((v, i) => middle[i] + (v - middle[i]) * 1.6));
  const apex = vertex.map((v, i) => 2 * v - middle[i]);
  const tip = solidOf([[p, q, r], [apex, q, p], [apex, r, q], [apex, p, r]]);
  if (type === "chamfer") return tip;
  // Centro da esfera: (C - V)·u = size para as três direções
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const volume = dot(a, cross(b, c));
  if (Math.abs(volume) < 1e-6) throw new Error("as três arestas do canto estão no mesmo plano");
  const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
  const center = vertex.map((v, i) => v + (size * (bc[i] + ca[i] + ab[i])) / volume);
  const radius = Math.sqrt(Math.max(0, dot(center.map((v, i) => v - vertex[i]), center.map((v, i) => v - vertex[i])) - size * size));
  return tip.cut(rc.makeSphere(radius).translate(center));
}

// STEP importado: centrado na origem, como as outras formas (os de triângulos ficam no kernel-mesh.js)
// Abrir um arquivo grande demora: o resultado fica guardado para os próximos pedidos
const opened = new Map();
const fingerprint = (buffer) => {
  let hash = 2166136261;
  for (const byte of new Uint8Array(buffer)) hash = Math.imul(hash ^ byte, 16777619);
  return `${buffer.byteLength}:${hash >>> 0}`;
};

// Etapa do pedido em andamento, para a barra de progresso
let report = () => {};
const step = (stage) => report(stage);

async function imported(buffer) {
  if (!buffer) throw new Error("O arquivo importado desta peça não foi encontrado.");
  const key = fingerprint(buffer);
  if (!opened.has(key)) {
    opened.set(key, await open(buffer));
    if (opened.size > 4) {
      const [oldest, shape] = opened.entries().next().value;
      opened.delete(oldest);
      shape.delete();
    }
  }
  // Quem usa a forma pode consumi-la: vai sempre uma cópia
  return opened.get(key).clone();
}

async function open(buffer) {
  const shape = await rc.importSTEP(new Blob([buffer]));
  const [x, y, z] = shape.boundingBox.center;
  return shape.translate([-x, -y, -z]);
}

const triangles = createMeshes({ placed: (f, meshes) => placed(f, meshes), fingerprint, miss: () => lost++ });

const fuseAll = (shapes) => shapes.reduce((a, b) => a.fuse(b));

// "group" une os sólidos e tira os furos; "subtract" tira do primeiro os demais; "intersect" fica só o comum
async function grouped({ params, children }, meshes) {
  // Componente: os corpos não se unem, só andam juntos; os escondidos ficam de fora
  if (params.op === "component") {
    const shown = children.filter((c) => c.visible !== false);
    let bodies = [];
    for (const child of shown.filter((c) => !c.hole)) bodies.push(await placed(child, meshes));
    for (const child of shown.filter((c) => c.hole)) {
      const hole = await placed(child, meshes);
      bodies = bodies.map((body) => body.cut(hole.clone()));
    }
    if (!bodies.length) throw new Error("o componente não tem corpos à vista");
    return rc.makeCompound(bodies);
  }
  const parts = [];
  for (const child of children) await triangles.requireClosed(child, meshes);
  for (const child of children) parts.push({ hole: !!child.hole, shape: await placed(child, meshes) });
  const shapes = parts.map((p) => p.shape);
  if (params.op === "intersect") return shapes.reduce((a, b) => a.intersect(b));
  if (params.op === "subtract") return apart(shapes.slice(1)).reduce((a, b) => a.cut(b), shapes[0]);
  const solids = parts.filter((p) => !p.hole).map((p) => p.shape);
  const holes = parts.filter((p) => p.hole).map((p) => p.shape);
  if (!solids.length) return fuseAll(holes);
  return apart(holes).reduce((a, b) => a.cut(b), fuseAll(solids));
}

// Forma nas coordenadas da própria peça (centrada na origem)
async function build(feature, meshes) {
  let shape;
  // Só triângulos: espelho e escalas já vêm aplicados
  if (triangles.isMesh(feature, meshes)) {
    step("sew");
    return triangles.solid(feature, meshes);
  }
  if (feature.type === "group") shape = await grouped(feature, meshes);
  else if (feature.type === "mesh") shape = await imported(meshes[feature.params.mesh]);
  else if (feature.type === "extrude") shape = extruded(feature.params);
  else if (feature.type === "revolve") shape = revolved(feature.params);
  else if (feature.type === "sweep") shape = swept(feature.params);
  else if (feature.type === "loft") shape = lofted(feature.params);
  else if (feature.type === "pipe") shape = piped(feature.params);
  else if (feature.type === "coil") shape = coiled(feature.params);
  else if (feature.type === "standard") {
    shape = standard(feature.params, (part, m, depth, end, external) => {
      const hole = { m, pitch: 0, depth: external ? depth : depth + 2 * pitchOf(m), at: [0.5, 0.5, end > 0 ? 1 : 0], normal: [0, 0, end] };
      return (external ? cutBolt : cutThread)(hole, part, part.boundingBox.bounds);
    });
  }
  else if (feature.type === "electronic") {
    // Envelope B-Rep estanque com folga configurável (mm) para recortes booleanos em gabinetes
    const [x0, y0, z0, x1, y1, z1] = feature.params.box || [-5, -5, -5, 5, 5, 5];
    const c = Math.max(0, Number(feature.params.clearance) || 0);
    const dx = Math.max(0.2, (x1 - x0) + 2 * c);
    const dy = Math.max(0.2, (y1 - y0) + 2 * c);
    const dz = Math.max(0.2, (z1 - z0) + 2 * c);
    shape = rc.makeBaseBox(dx, dy, dz).translate([(x0 + x1) / 2, (y0 + y1) / 2, z0 - c]);
  }
  else if (feature.type === "fill") shape = await filled(feature, meshes);
  else if (feature.type === "pattern") shape = await patterned(feature, meshes);
  else if (feature.type === "surface") shape = await surfaces.build(feature, meshes);
  else if (feature.type === "form") shape = buildForm(feature.params);
  else if (feature.type === "meshsolid") shape = (await triangles.converted(feature, meshes)).shape;
  else if (["fillet", "chamfer", "shell", "thread", "rib", "web", "emboss", "thicken"].includes(feature.type) || MODIFY[feature.type]) shape = await refined(feature, meshes);
  else shape = primitive(feature);
  if (feature.mirror) shape = shape.mirror("YZ");
  const k = feature.params.k;
  if (k && k !== 1) shape = shape.scale(k, [0, 0, 0]);
  return feature.type === "form" ? shape : stretched(shape, feature.params);
}

// Escala própria de cada eixo (nas coordenadas da peça), além da escala por igual
const stretched = (shape, { sx = 1, sy = 1, sz = 1 }) => (sx === 1 && sy === 1 && sz === 1 ? shape : stretch(shape, [sx, sy, sz]));

// Mesma ordem do Euler "XYZ" do three.js (no ponto: primeiro Z, depois Y, depois X)
async function placed(feature, meshes) {
  let shape = await build(feature, meshes);
  const [rx, ry, rz] = feature.rotation;
  if (rz) shape = shape.rotate(rz, [0, 0, 0], [0, 0, 1]);
  if (ry) shape = shape.rotate(ry, [0, 0, 0], [0, 1, 0]);
  if (rx) shape = shape.rotate(rx, [0, 0, 0], [1, 0, 0]);
  return shape.translate(feature.position);
}

const QUALITY = { tolerance: 0.02, angularTolerance: 0.1 };

async function allPlaced(features, meshes) {
  const shapes = [];
  for (const f of features) shapes.push(await placed(f, meshes));
  return shapes;
}

// Centro e raio do círculo que passa por três pontos
const circleThrough = (a, b, c) => {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const [p, q, r] = [a, b, c].map(([x, y]) => x * x + y * y);
  const center = [(p * (b[1] - c[1]) + q * (c[1] - a[1]) + r * (a[1] - b[1])) / d, (p * (c[0] - b[0]) + q * (a[0] - c[0]) + r * (b[0] - a[0])) / d];
  return { c: center, r: Math.hypot(a[0] - center[0], a[1] - center[1]) };
};

// Cantos e centros dos círculos de uma forma, sempre na mesma ordem: as cotas se prendem a eles
function cornersOf(shape) {
  const points = [], centers = [], seen = new Set(), edges = shape.edges;
  if (edges.length > 6000) return { points, centers };
  const add = (p, center) => { const key = p.map((v) => Math.round(v * 1e4)).join(); if (!seen.has(key)) { seen.add(key); if (center) centers.push(points.length); points.push(p.map((v) => Math.round(v * 1e6) / 1e6)); } };
  for (const edge of edges) {
    const at = (t) => edge.pointAt(t).toTuple();
    add(at(0));
    add(at(1));
    if (edge.geomType !== "CIRCLE") continue;
    const [a, b, c] = [at(0), at(1 / 3), at(2 / 3)], u = a.map((v, i) => v - c[i]), v = b.map((w, i) => w - c[i]), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const den = 2 * (dot(u, u) * dot(v, v) - dot(u, v) ** 2);
    if (Math.abs(den) < 1e-12) continue;
    const s = (dot(v, v) * (dot(u, u) - dot(u, v))) / den, t = (dot(u, u) * (dot(v, v) - dot(u, v))) / den;
    add(c.map((w, i) => w + s * u[i] + t * v[i]), true);
  }
  return { points, centers };
}

// Superfícies que fecham em si mesmas (cilindro, cone, esfera, toro) têm uma aresta de emenda:
// a mesma aresta aparece duas vezes na própria face. Ela não é um canto da peça, então não é desenhada.
const withoutSeams = (shape, { lines, edgeGroups }) => {
  const oc = rc.getOC();
  const { TopAbs_EDGE, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum;
  const seams = new Set();
  for (const face of shape.faces) {
    const explorer = new oc.TopExp_Explorer(face.wrapped, TopAbs_EDGE, TopAbs_SHAPE);
    const seen = [];
    for (; explorer.More(); explorer.Next()) {
      const edge = explorer.Current();
      if (seen.some((other) => other.IsSame(edge))) seams.add(oc.ReplicadShapeHasher.HashCode(edge, rc.HASH_CODE_MAX));
      seen.push(edge);
    }
    seen.forEach((edge) => edge.delete());
    explorer.delete();
    face.delete();
  }
  if (!seams.size) return { lines, edgeGroups };
  const kept = { lines: [], edgeGroups: [] };
  for (const group of edgeGroups) {
    if (seams.has(group.edgeId)) continue;
    // início e tamanho contam vértices; cada vértice são três números
    kept.edgeGroups.push({ ...group, start: kept.lines.length / 3 });
    for (let i = group.start * 3; i < (group.start + group.count) * 3; i++) kept.lines.push(lines[i]);
  }
  return kept;
};

/* A malha de uma chapa com vários furos sai direto do desenho, sem montar o sólido: as duas tampas são iguais e as paredes, retas.
   Os pontos de cada círculo são os que o OpenCascade daria. Devolve null se a peça não é esse caso */
const rounds = new Map(); // raio → pontos do círculo com centro na origem
function roundPoints(radius) {
  if (!rounds.has(radius)) {
    if (rounds.size > 200) rounds.clear();
    const wall = rc.basicFaceExtrusion(rc.makeFace(roundWire({ r: radius, cx: 0, cy: 0 }, 0)), new rc.Vector([0, 0, 1])), { lines, edgeGroups } = (wall.mesh(SCREEN), wall.meshEdges(SCREEN)), points = [];
    const ring = edgeGroups.find((g) => g.count > 2 && lines[g.start * 3 + 2] < 0.5);
    for (let i = ring.start; i < ring.start + ring.count; i += 2) points.push([lines[i * 3], lines[i * 3 + 1]]);
    wall.delete();
    rounds.set(radius, points);
  }
  return rounds.get(radius);
}
function plateMesh({ type, params: p, mirror }) {
  if (type !== "extrude" || mirror || p.taper || p.to || (p.k && p.k !== 1) || ["sx", "sy", "sz"].some((k) => (p[k] ?? 1) !== 1) || p.loops.length <= DRILLED) return null;
  const plate = plateOf(p.loops);
  if (!plate) return null;
  const [lo, hi] = extrudeSpan(p), z = [(lo - hi) / 2, (hi - lo) / 2], order = [plate.outer, ...[...p.loops.keys()].filter((i) => i !== plate.outer)];
  // O material fica sempre à esquerda de quem anda pelo contorno
  const rings = order.map((i, at) => {
    const l = p.loops[i], round = l.type === "circle", points = round ? roundPoints(l.r).map(([x, y]) => [x + l.cx, y + l.cy]) : sample(l).filter(([x, y], n, all) => { const [u, v] = all[(n + all.length - 1) % all.length]; return Math.hypot(x - u, y - v) > 1e-7; });
    return { round, l, points: area2(points) > 0 === (at === 0) ? points : [points[0], ...points.slice(1).reverse()] };
  });
  const flat = rings.flatMap((x) => x.points), cap = triangulate2(rings[0].points, rings.slice(1).map((x) => x.points)), sizes = rings.map((x) => Math.abs(area2(x.points)));
  let got = 0;
  for (let i = 0; i < cap.length; i += 3) got += area2([flat[cap[i]], flat[cap[i + 1]], flat[cap[i + 2]]]);
  const want = sizes[0] - sizes.slice(1).reduce((a, b) => a + b, 0);
  if (Math.abs(got - want) > want * 1e-6) return null;
  const out = { vertices: [], normals: [], triangles: [], faceGroups: [] }, edges = { lines: [], edgeGroups: [] };
  const face = (points, normals, triangles) => { const base = out.vertices.length / 3, start = out.triangles.length; for (const q of points) out.vertices.push(...q); for (const n of normals) out.normals.push(...n); for (const t of triangles) out.triangles.push(base + t); out.faceGroups.push({ start, count: triangles.length, faceId: out.faceGroups.length + 1 }); };
  const edge = (points) => { const start = edges.lines.length / 3; for (let i = 0; i + 1 < points.length; i++) edges.lines.push(...points[i], ...points[i + 1]); edges.edgeGroups.push({ start, count: (points.length - 1) * 2, edgeId: edges.edgeGroups.length + 1 }); };
  for (const { round, l, points } of rings) {
    const n = points.length, sign = round && area2(points) < 0 ? -1 : 1, next = (i) => points[(i + 1) % n];
    if (round) {
      // A emenda tem dois pontos no mesmo lugar, para a parede fechar
      const closed = [...points, points[0]], out2 = closed.map(([x, y]) => [((x - l.cx) / l.r) * sign, ((y - l.cy) / l.r) * sign, 0]);
      face(z.flatMap((h) => closed.map(([x, y]) => [x, y, h])), [...out2, ...out2], points.flatMap((_, i) => [i, i + 1, n + 1 + i + 1, i, n + 1 + i + 1, n + 1 + i]));
      for (const h of z) edge(closed.map(([x, y]) => [x, y, h]));
    } else points.forEach((a, i) => {
      const b = next(i), long = Math.hypot(b[0] - a[0], b[1] - a[1]), side = [(b[1] - a[1]) / long, (a[0] - b[0]) / long, 0];
      face([[...a, z[0]], [...b, z[0]], [...b, z[1]], [...a, z[1]]], [side, side, side, side], [0, 1, 2, 0, 2, 3]);
      for (const h of z) edge([[...a, h], [...b, h]]);
      edge([[...a, z[0]], [...a, z[1]]]);
    });
  }
  const turned = cap.map((_, i) => cap[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]);
  [[z[0], -1, turned], [z[1], 1, cap]].forEach(([h, way, t]) => face(flat.map(([x, y]) => [x, y, h]), flat.map(() => [0, 0, way]), t));
  return { mesh: out, edges };
}

/* Triângulos e arestas para a tela. O OpenCascade é lento em faces planas com muitos furos: uma tampa com 40 levava mais que as
   40 paredes juntas. Essas faces são feitas aqui, pelos contornos, com os mesmos pontos que as paredes vizinhas usam nas bordas.
   As outras seguem por ele. Se algum contorno não fechar, ou a área não bater, a peça inteira vai por ele */
const SCREEN = { tolerance: 0.05, angularTolerance: 0.2 }, DRILLED = 4; // a partir de quantos furos vale a pena
function screenMesh(shape) {
  try { const quick = drilledMesh(shape); if (quick) return quick; } catch (_) { /* vai pelo caminho de sempre */ }
  return { mesh: shape.mesh(SCREEN), edges: shape.meshEdges(SCREEN) };
}
function drilledMesh(shape) {
  const oc = rc.getOC(), faces = shape.faces, count = (face) => { const w = face.wires, n = w.length; w.forEach((x) => x.delete()); return n - 1; };
  const flat = faces.map((f) => f.geomType === "PLANE" && count(f) >= DRILLED);
  if (!flat.some(Boolean) || flat.every(Boolean)) return null;
  // Só as outras faces passam por ele; as bordas que elas dividem com as planas já saem prontas
  const rest = rc.makeCompound(faces.filter((_, i) => !flat[i]).map((f) => f.clone())), part = rest.mesh(SCREEN), sides = rest.meshEdges(SCREEN), idOf = (x) => oc.ReplicadShapeHasher.HashCode(x.wrapped, rc.HASH_CODE_MAX);
  rest.delete();
  const lineOf = new Map(sides.edgeGroups.map((g) => [g.edgeId, sides.lines.slice(g.start * 3, (g.start + g.count) * 3)])), groupOf = new Map(part.faceGroups.map((g) => [g.faceId, g]));
  const out = { vertices: [], normals: [], triangles: [], faceGroups: [] }, name = (p) => p.map((v) => Math.round(v * 1e4)).join();
  const add = (list, more) => { for (let i = 0; i < more.length; i++) list.push(more[i]); };
  // Aresta entre duas faces planas furadas: é reta, e bastam as pontas
  const pointsOf = (edge) => {
    const id = idOf(edge);
    if (!lineOf.has(id)) { if (edge.geomType !== "LINE") throw new Error("borda"); lineOf.set(id, [...edge.startPoint.toTuple(), ...edge.endPoint.toTuple()]); }
    const l = lineOf.get(id), list = [];
    // Os segmentos vêm aos pares: fica um ponto de cada
    for (let i = 0; i < l.length; i += 6) list.push([l[i], l[i + 1], l[i + 2]]);
    list.push([l[l.length - 3], l[l.length - 2], l[l.length - 1]]);
    return list;
  };
  const ringOf = (wire) => {
    const pieces = wire.edges.map(pointsOf), ring = pieces.shift();
    while (pieces.length) {
      const end = name(ring.at(-1)), i = pieces.findIndex((p) => name(p[0]) === end || name(p.at(-1)) === end);
      if (i < 0) { if (ring.turned) throw new Error("contorno aberto"); ring.reverse(); ring.turned = true; continue; }
      const [p] = pieces.splice(i, 1);
      if (name(p[0]) !== end) p.reverse();
      add(ring, p.slice(1));
    }
    if (name(ring[0]) !== name(ring.at(-1))) throw new Error("contorno aberto");
    ring.pop();
    return ring;
  };
  faces.forEach((face, i) => {
    const base = out.vertices.length / 3, start = out.triangles.length;
    if (!flat[i]) {
      const g = groupOf.get(idOf(face)), used = new Map();
      if (!g) throw new Error("face");
      for (let k = g.start; k < g.start + g.count; k++) {
        const v = part.triangles[k];
        if (!used.has(v)) { used.set(v, base + used.size); for (let a = 0; a < 3; a++) { out.vertices.push(part.vertices[v * 3 + a]); out.normals.push(part.normals[v * 3 + a]); } }
        out.triangles.push(used.get(v));
      }
    } else {
      const n = face.normalAt().normalized().toTuple(), rings = face.wires.map(ringOf), k = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs))), [a, b] = [(k + 1) % 3, (k + 2) % 3], flip = n[k] < 0;
      // Deitada no plano em que ela aparece maior, sem espelhar
      const rings2 = rings.map((r) => r.map((p) => (flip ? [p[b], p[a]] : [p[a], p[b]]))), sizes = rings2.map((r) => Math.abs(area2(r))), big = sizes.indexOf(Math.max(...sizes)), order = [big, ...[...rings.keys()].filter((x) => x !== big)];
      const outer = rings2[big], turned = area2(outer) < 0, t = triangulate2(turned ? [...outer].reverse() : outer, order.slice(1).map((x) => rings2[x])), points = order.flatMap((x, at) => (at === 0 && turned ? [...rings[x]].reverse() : rings[x]));
      const all = order.flatMap((x, at) => (at === 0 && turned ? [...rings2[x]].reverse() : rings2[x])), want = sizes[big] * 2 - sizes.reduce((sum, v) => sum + v, 0);
      let got = 0;
      for (let q = 0; q < t.length; q += 3) got += Math.abs(area2([all[t[q]], all[t[q + 1]], all[t[q + 2]]]));
      if (Math.abs(got - want) > want * 1e-6) throw new Error("área");
      for (const p of points) { add(out.vertices, p); add(out.normals, n); }
      for (const v of t) out.triangles.push(base + v);
    }
    out.faceGroups.push({ start, count: out.triangles.length - start, faceId: idOf(face) });
  });
  const edges = { lines: [], edgeGroups: [] };
  for (const edge of shape.edges) {
    const id = idOf(edge);
    if (!lineOf.has(id)) pointsOf(edge);
    const line = lineOf.get(id);
    edges.edgeGroups.push({ start: edges.lines.length / 3, count: line.length / 3, edgeId: id });
    add(edges.lines, line);
  }
  return { mesh: out, edges };
}

// Forma refeita em triângulos: o sombreado é suavizado e só as quinas de verdade viram aresta.
// A ordem dos triângulos não muda, então as faces continuam valendo
function creased({ vertices, triangles }) {
  const ids = new Map(), corner = [];
  for (const i of triangles) {
    const p = [vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]];
    const key = p.map((v) => Math.round(v * 1000)).join();
    if (!ids.has(key)) ids.set(key, { id: ids.size, p, faces: [] });
    corner.push(ids.get(key));
  }
  const normals = [];
  for (let t = 0; t < corner.length; t += 3) {
    const [a, b, c] = [corner[t].p, corner[t + 1].p, corner[t + 2].p];
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const size = Math.hypot(...n) || 1;
    normals.push({ weighted: n, unit: n.map((v) => v / size) });
    for (let k = 0; k < 3; k++) corner[t + k].faces.push(t / 3);
  }
  const smooth = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.85; // até uns 30°
  const out = { vertices: [], normals: [], lines: [] };
  corner.forEach((point, i) => {
    const own = normals[Math.floor(i / 3)].unit;
    const sum = point.faces.reduce((acc, f) => (smooth(own, normals[f].unit) ? acc.map((v, k) => v + normals[f].weighted[k]) : acc), [0, 0, 0]);
    const size = Math.hypot(...sum) || 1;
    out.vertices.push(...point.p);
    out.normals.push(...sum.map((v) => v / size));
  });
  const sides = new Map();
  for (let t = 0; t < corner.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = corner[t + k], b = corner[t + ((k + 1) % 3)];
      const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
      const found = sides.get(key);
      if (found) found.other = t / 3;
      else sides.set(key, { a, b, face: t / 3 });
    }
  }
  for (const { a, b, face, other } of sides.values()) if (a !== b && (other === undefined || !smooth(normals[face].unit, normals[other].unit))) out.lines.push(...a.p, ...b.p);
  return out;
}

const isStretched = (f) => (f.type !== "form" && ["sx", "sy", "sz"].some((key) => (f.params?.[key] ?? 1) !== 1)) || !!f.children?.some(isStretched);

// Centro de massa pela malha (tetraedros até a origem)
function meshCenter(shape) {
  const { vertices, triangles } = shape.mesh({ tolerance: 0.01, angularTolerance: 0.1 });
  const at = (i) => [vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]];
  let volume = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(triangles[i + k]));
    const six = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    volume += six / 6;
    for (let k = 0; k < 3; k++) sum[k] += (six * (a[k] + b[k] + c[k])) / 24;
  }
  return sum.map((v) => (volume ? v / volume : 0));
}

// Um corpo com a malha para a tela
const shown = ({ shape, volume, center }) => {
  const mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
  const { lines } = withoutSeams(shape, shape.meshEdges({ tolerance: 0.05, angularTolerance: 0.2 }));
  return {
    volume, center,
    data: { vertices: Float32Array.from(mesh.vertices), normals: Float32Array.from(mesh.normals), triangles: Uint32Array.from(mesh.triangles), edges: Float32Array.from(lines) },
  };
};

const handlers = {
  // Arestas coloridas pela continuidade entre as faces vizinhas
  async continuity({ feature, meshes }) {
    const shape = await build(feature, meshes);
    return continuity(shape);
  },

  // Os pedaços em que um corte deixaria a superfície
  async trimPieces({ feature, meshes, tool }) {
    const shape = await build(feature, meshes);
    return surfaces.pieces(shape, toolsOf(shape, tool)).map(({ shape: face, area, center }) => shown({ shape: face, volume: area, center }));
  },

  // Os corpos em que um corte deixaria a peça, cada um com a malha para mostrar
  async pieces({ feature, meshes, tool }) {
    if (triangles.isMesh(feature, meshes) && !tool?.sketch) return triangles.parts(feature, meshes, tool);
    const shape = await build(feature, meshes);
    return piecesOf(shape, toolsOf(shape, tool)).map(shown);
  },

  // Volumes que um preenchimento de contorno pode guardar, cada um com a malha para mostrar
  async cells({ feature, meshes }) {
    return (await cellsOf(feature, meshes)).map(shown);
  },

  // Diâmetro e centro (na posição relativa à caixa) da ponta redonda clicada, para a rosca externa
  async pin({ feature, meshes, at, normal }) {
    const shape = await build(feature, meshes);
    const [min, max] = shape.boundingBox.bounds;
    const found = pinEnd(shape, inBounds([min, max], at), normal);
    shape.delete();
    return found && { diameter: Math.round(found.radius * 2000) / 1000, at: found.center.map((v, i) => (v - min[i]) / (max[i] - min[i] || 1)) };
  },

  // O que há de errado numa malha, e o tamanho médio das arestas dela
  async meshInfo({ feature, meshes }) {
    return triangles.info(feature, meshes);
  },

  // Conferência da conversão: quantas faces de cada tipo saíram
  async meshFaces({ feature, meshes }) {
    const { shape, tally } = await triangles.converted(feature, meshes);
    const faces = shape.faces.length;
    shape.delete();
    return { ...tally, faces };
  },

  // Um arquivo STL, OBJ ou 3MF antes de entrar no modelo
  async openMesh({ buffer, kind }) {
    return triangles.open(buffer, kind);
  },

  async mesh({ feature, meshes }) {
    lost = 0;
    if (triangles.isMesh(feature, meshes)) return triangles.display(feature, meshes);
    const plate = plateMesh(feature);
    if (plate) return { vertices: Float32Array.from(plate.mesh.vertices), normals: Float32Array.from(plate.mesh.normals), triangles: Uint32Array.from(plate.mesh.triangles), edges: Float32Array.from(plate.edges.lines), faceGroups: plate.mesh.faceGroups, edgeGroups: plate.edges.edgeGroups, imported: false, lost, solid: undefined, faces: undefined };
    const shape = await build(feature, meshes);
    try {
      step("draw");
      const screen = screenMesh(shape), { mesh } = screen, edges = withoutSeams(shape, screen.edges);
      const lines = edges.lines;
      // Esticada e com faces demais: saiu em triângulos
      const facets = isStretched(feature) && mesh.faceGroups.length > 150 ? creased(mesh) : null;
      return {
        vertices: Float32Array.from(facets?.vertices || mesh.vertices),
        normals: Float32Array.from(facets?.normals || mesh.normals),
        triangles: Uint32Array.from(facets ? facets.vertices.slice(0, facets.vertices.length / 3).map((_, i) => i) : mesh.triangles),
        edges: Float32Array.from(facets?.lines || lines),
        faceGroups: mesh.faceGroups,
        edgeGroups: facets ? Array.from({ length: facets.lines.length / 6 }, (_, i) => ({ start: i * 2, count: 2, edgeId: i })) : edges.edgeGroups,
        imported: false,
        lost,
        // Superfície que fechou um volume vira sólido
        solid: feature.type === "surface" ? surfaces.isClosed(shape) : undefined,
        faces: feature.type === "meshsolid" ? triangles.facesOf(feature, meshes) : undefined,
      };
    } finally {
      shape.delete();
    }
  },

  // Valor exato de uma aresta (comprimento), face (área) ou vértice (ângulos entre as arestas)
  async measure({ feature, meshes, kind, ref }) {
    const shape = await build(feature, meshes);
    try {
      if (kind === "edge") {
        const [edge] = locate(shape, [ref], shape.edges, (e) => ({ point: e.pointAt(0.5).toTuple(), dir: e.tangentAt(0.5).normalized().toTuple() }));
        return edge ? { length: edge.length } : null;
      }
      if (kind === "face") {
        const [face] = locate(shape, [ref], shape.faces, (f) => ({ point: f.center.toTuple(), dir: f.normalAt().normalized().toTuple() }));
        if (!face) return null;
        // Além da área: cada lado da face e o ângulo em cada canto dela
        const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
        const sides = [], corners = [];
        for (const edge of face.edges) {
          const middle = edge.pointAt(0.5).toTuple();
          if (sides.some((s) => close(s.middle, middle))) continue;
          sides.push({ middle, length: edge.length });
          const ends = [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()];
          if (close(...ends)) continue; // círculo fechado não tem canto
          ends.forEach((end, i) => {
            const tangent = edge.tangentAt(i).normalized().toTuple();
            let corner = corners.find((c) => close(c.point, end));
            if (!corner) corners.push((corner = { point: end, directions: [] }));
            corner.directions.push(i ? tangent.map((v) => -v) : tangent);
          });
        }
        return {
          area: rc.measureArea(face), sides,
          corners: corners.filter((c) => c.directions.length === 2).map(({ point, directions: [a, b] }) => {
            const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
            return { point, a, b, degrees: (Math.acos(cos) * 180) / Math.PI };
          }),
        };
      }
      const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
      const edges = shape.edges.map((edge) => ({ edge, middle: edge.pointAt(0.5).toTuple(), ends: [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()] }));
      const vertices = [];
      for (const { ends } of edges) for (const end of ends) if (!vertices.some((v) => near(v, end))) vertices.push(end);
      const [vertex] = locate(shape, [ref], vertices, (v) => ({ point: v }));
      if (!vertex) return null;
      const directions = [], seen = [];
      for (const { edge, middle, ends } of edges) {
        const i = ends.findIndex((end) => near(end, vertex));
        if (i < 0 || seen.some((m) => near(m, middle))) continue;
        seen.push(middle);
        const tangent = edge.tangentAt(i).normalized().toTuple();
        directions.push(i ? tangent.map((v) => -v) : tangent);
      }
      const angles = [];
      directions.forEach((a, i) => directions.slice(i + 1).forEach((b) => {
        const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
        angles.push({ degrees: (Math.acos(cos) * 180) / Math.PI, a, b });
      }));
      return { angles: angles.slice(0, 6) };
    } finally {
      shape.delete();
    }
  },

  // Tamanho de um STEP antes de entrar no modelo (também confere se o arquivo abre)
  async bounds({ buffer }) {
    const shape = await imported(buffer);
    try {
      const [min, max] = shape.boundingBox.bounds;
      return max.map((v, i) => v - min[i]);
    } finally {
      shape.delete();
    }
  },

  // Volume (mm³), área (mm²) e centro de massa, nas coordenadas da própria peça
  async mass({ feature, meshes }) {
    if (triangles.isMesh(feature, meshes)) return triangles.mass(feature, meshes);
    const shape = await build(feature, meshes);
    try {
      // Peça esticada: a integração comum erra nas superfícies refeitas
      if (isStretched(feature)) return { volume: volumeOf(shape), area: rc.measureArea(shape), center: meshCenter(shape) };
      const solid = rc.measureShapeVolumeProperties(shape);
      const sign = solid.volume < 0 ? -1 : 1; // sólido importado com as faces viradas
      return { volume: solid.volume * sign, area: rc.measureArea(shape), center: solid.centerOfMass };
    } finally {
      shape.delete();
    }
  },

  // Menor distância entre duas peças, com os pontos. Peça de triângulos: pela malha da cena (quem chama cuida disso)
  async distance({ features, meshes }) {
    const [a, b] = await allPlaced(features, meshes);
    try { return createInspect(rc).distance(a, b); } finally { a.delete(); b.delete(); }
  },
  // Momentos de inércia por unidade de densidade, nas coordenadas da peça
  async inertia({ feature, meshes }) {
    const loose = triangles.isMesh(feature, meshes), shape = loose ? null : await build(feature, meshes);
    if (shape && !isStretched(feature)) try { return createInspect(rc).inertia(shape); } finally { shape.delete(); }
    const { vertices, triangles: t } = await handlers.mesh({ feature, meshes });
    shape?.delete();
    return meshInertia(vertices, t);
  },

  // Peças que ocupam o mesmo lugar: pares, volume comum (mm³) e a forma dele
  async interference({ features, meshes }) {
    const items = [], out = [], failed = [];
    for (const f of features) {
      const shape = await placed(f, meshes), [min, max] = shape.boundingBox.bounds;
      items.push({ f, shape, min, max });
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if ([0, 1, 2].some((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) < 1e-3)) continue;
      try {
        const mesh = triangles.isMesh(a.f, meshes) || triangles.isMesh(b.f, meshes);
        const common = mesh ? await build({ type: "group", params: { op: "intersect", k: 1 }, children: [a.f, b.f] }, meshes) : a.shape.clone().intersect(b.shape.clone());
        const volume = solidsOf(common).length ? Math.abs(volumeOf(common)) : 0;
        // Encostar deixa no máximo uma casquinha de arredondamento
        if (volume > 1e-3) out.push({ a: a.f.id, b: b.f.id, ...shown({ shape: common, volume, center: common.boundingBox.center }) });
      } catch (e) {
        if (!/vazi|empty|null/i.test(e.message || "")) failed.push([a.f.id, b.f.id]);
      }
    }
    items.forEach(({ shape }) => shape.delete());
    return { list: out.sort((p, q) => q.volume - p.volume), failed };
  },

  // Vistas do desenho técnico: cada direção vira linhas visíveis e ocultas no plano da folha.
  // views: [{ key, dir, x, hidden, cut: { point, whole: [ids que não se cortam] }, shift: { id: [x, y, z] } }]
  async drawing({ features, meshes, views, anchors }) {
    const shapes = await allPlaced(features, meshes), out = { views: {}, anchors: [] };
    if (anchors) out.anchors = shapes.map((shape, i) => ({ id: features[i].id, ...cornersOf(shape) }));
    for (const { key, dir, x, hidden: wanted, cut, shift } of views) {
      step(`view:${key}`);
      const view = (out.views[key] = { visible: [], hidden: [], circles: [], hatch: [] }), camera = new rc.ProjectionCamera([0, 0, 0], dir, x);
      const long = Math.hypot(...dir), z = dir.map((v) => v / long), along = z.reduce((a, v, i) => a + v * x[i], 0), xs = x.map((v, i) => v - z[i] * along), size = Math.hypot(...xs), right = xs.map((v) => v / size);
      const up = [z[1] * right[2] - z[2] * right[1], z[2] * right[0] - z[0] * right[2], z[0] * right[1] - z[1] * right[0]];
      const flat = (p) => [right, up].map((axis) => axis.reduce((a, v, i) => a + v * p[i], 0));
      let parts = shapes.map((shape, i) => ({ id: features[i].id, shape: shape.clone() }));
      if (shift) for (const part of parts) if (shift[part.id]) part.shape = part.shape.translate(shift[part.id]);
      if (cut) parts = parts.flatMap((part) => {
        if (cut.whole?.includes(part.id)) return [part];
        const [low, high] = part.shape.boundingBox.bounds, reach = 4 * (Math.hypot(...high.map((v, k) => v - low[k])) + Math.hypot(...low.map((v, k) => (v + high[k]) / 2 - cut.point[k])) + 1);
        // Tira tudo o que está entre o plano e quem olha
        const front = rc.drawRectangle(reach, reach).sketchOnPlane(new rc.Plane(cut.point, right, z)).extrude(reach), rest = part.shape.cut(front);
        if (!solidsOf(rest).length) return [];
        for (const face of rest.faces) {
          if (face.geomType !== "PLANE") continue;
          const normal = face.normalAt().normalized().toTuple(), center = face.center.toTuple();
          if (Math.abs(normal.reduce((a, v, i) => a + v * z[i], 0)) < 0.99999 || Math.abs(center.reduce((a, v, i) => a + (v - cut.point[i]) * z[i], 0)) > 1e-4) continue;
          const segs = [];
          for (const edge of face.edges) {
            const steps = edge.geomType === "LINE" ? 1 : 48;
            const line = Array.from({ length: steps + 1 }, (_, i) => flat(edge.pointAt(i / steps).toTuple()));
            for (let i = 0; i < steps; i++) segs.push([line[i], line[i + 1]]);
          }
          view.hatch.push({ id: part.id, segs });
        }
        return [{ id: part.id, shape: rest }];
      });
      if (parts.length) {
        const whole = parts.length === 1 ? parts[0].shape : rc.makeCompound(parts.map((p) => p.shape));
        const { visible, hidden } = rc.makeProjectedEdges(whole, camera, !!wanted);
        for (const [list, edges] of [[view.visible, visible], [view.hidden, hidden]]) {
          for (const edge of edges) {
            const at = (t) => {
              const p = edge.pointAt(t);
              const point = [p.x, p.y];
              p.delete();
              return point;
            };
            const type = edge.geomType;
            const steps = type === "LINE" ? 1 : 48;
            const points = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
            list.push(points);
            if (type === "CIRCLE" && list === view.visible) {
              const circle = circleThrough(points[0], points[16], points[32]);
              if (circle) view.circles.push({ ...circle, mid: points[24], angle: (edge.length / circle.r) * (180 / Math.PI) });
            }
            edge.delete();
          }
        }
      }
      camera.delete();
    }
    shapes.forEach((s) => s.delete());
    return out;
  },

  // Triângulos no lugar final, para OBJ e 3MF
  async triangles({ features, meshes }) {
    const out = [];
    for (const f of features) {
      if (triangles.isMesh(f, meshes)) {
        const { p, t } = await triangles.placedMesh(f, meshes);
        out.push({ name: f.name, vertices: p, triangles: t });
        continue;
      }
      const shape = await placed(f, meshes);
      const mesh = shape.mesh(QUALITY);
      out.push({ name: f.name, vertices: mesh.vertices, triangles: mesh.triangles });
      shape.delete();
    }
    return out;
  },

  async export({ features, meshes, format }) {
    // Com peças de triângulos o STL sai direto delas
    if (format === "stl" && features.some((f) => triangles.isMesh(f, meshes))) {
      const list = [];
      for (const f of features) list.push(await triangles.placedMesh(f, meshes));
      return new Blob([triangles.stl(list)], { type: "model/stl" });
    }
    const shapes = await allPlaced(features, meshes);
    try {
      const whole = shapes.length === 1 ? shapes[0] : rc.makeCompound(shapes);
      return format === "step" ? whole.blobSTEP() : whole.blobSTL({ ...QUALITY, binary: true });
    } finally {
      shapes.forEach((s) => s.delete());
    }
  },
};

self.onmessage = async ({ data }) => {
  const { id, op, payload } = data;
  try {
    await ready;
    report = (stage) => self.postMessage({ id, stage });
    again = !!payload.again;
    self.postMessage({ id, result: await handlers[op](payload) });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
