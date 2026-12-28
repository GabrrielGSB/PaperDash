// Sólidos por caminho no motor: varredura, tubo, loft, mola, nervura, alma e relevo. Usado pelo kernel-worker.js.
import * as rc from "../../../../vendor/replicad/replicad.js";
import { drawing, sample, inside, profileSolid, flat, posed, frameOf, plus, dotOf, crossOf, unit, wireOf, drawn, closedOf, startingAt } from "./kernel-profile.js";

/* ---------- varredura ---------- */
// Perfil levado pelo caminho. `fixed`: o perfil não gira junto (orientação paralela)
export function swept({ profile, path, fixed }) {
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
export function piped({ path, d, wall, section }) {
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
export function lofted({ sections, ruled }) {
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
export function coiled({ r, pitch, turns, wire, taper = 0, section, left }) {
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
export const solidsOf = (shape) => [...rc.iterTopo(shape.wrapped, "solid")].map((s) => rc.cast(s));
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
export function webbed({ sketch, t, flip }, base) {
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
export function ribbed({ sketch, t, flip }, base) {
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
export function embossed({ sketch, d, sunk }, base) {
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
