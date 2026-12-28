// Modificações de sólidos no kernel: filete completo, empurrar e puxar, deslocar, substituir e apagar face,
// inclinação, dividir corpo e face. Usado pelo kernel-worker.js.
import * as rc from "../../../../vendor/replicad/replicad.js";

const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export const solidsOf = (shape) => [...rc.iterTopo(shape.wrapped, "solid")].map((s) => rc.cast(s));
const gap = (point, shape) => {
  const vertex = rc.makeVertex(point);
  const distance = rc.measureDistanceBetween(vertex, shape);
  vertex.delete();
  return distance;
};
const normalOf = (face) => unit(face.normalAt().toTuple());
const sizeOf = (shape) => { const [min, max] = shape.boundingBox.bounds; return Math.hypot(...minus(max, min)); };

/* ---------- faces escolhidas ---------- */
// `on`: um ponto em cima da face, relativo à caixa da peça; sem ele vale o meio da face
export function findFaces(shape, refs, miss) {
  const [min, max] = shape.boundingBox.bounds;
  const size = sizeOf(shape);
  const faces = shape.faces;
  const found = [];
  for (const ref of refs) {
    const target = (ref.on || ref.at).map((t, i) => min[i] + t * (max[i] - min[i]));
    let best = null, cost = Math.max(1, size * 0.2);
    for (const face of faces) {
      let value = ref.on ? gap(target, face) : Math.hypot(...minus(face.center.toTuple(), target));
      if (ref.dir) value += (1 - dot(normalOf(face), ref.dir)) * size * 0.25;
      if (value < cost) { best = face; cost = value; }
    }
    if (best && !found.includes(best)) found.push(best);
    else if (!best) miss?.();
  }
  return found;
}

// Pontos espalhados em cima da face (dentro do contorno dela)
function samples(face, steps = 9) {
  const out = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const p = face.pointOnSurface(0.04 + (0.92 * i) / (steps - 1), 0.04 + (0.92 * j) / (steps - 1)).toTuple();
      if (gap(p, face) < 1e-5) out.push(p);
    }
  }
  return out;
}

/* ---------- superfícies: plano, cilindro e esfera ---------- */
function surfaceOf(face) {
  const type = face.geomType;
  if (type === "PLANE") return { type, n: normalOf(face), p: face.center.toTuple() };
  const oc = rc.getOC();
  const adaptor = new oc.BRepAdaptor_Surface(face.wrapped, false);
  const xyz = (v) => [v.X(), v.Y(), v.Z()];
  if (type === "CYLINDRE" || type === "CYLINDER") {
    const cylinder = adaptor.Cylinder();
    const axis = cylinder.Axis();
    return { type: "CYLINDER", p: xyz(axis.Location()), a: unit(xyz(axis.Direction())), r: cylinder.Radius() };
  }
  if (type === "SPHERE") {
    const sphere = adaptor.Sphere();
    return { type, p: xyz(sphere.Location()), r: sphere.Radius() };
  }
  return null;
}
// De que lado da superfície o ponto está (negativo: lado de dentro do plano, ou dentro do cilindro)
function side(surface, point) {
  const d = minus(point, surface.p);
  if (surface.type === "PLANE") return dot(d, surface.n);
  if (surface.type === "SPHERE") return Math.hypot(...d) - surface.r;
  return Math.hypot(...plus(d, surface.a, -dot(d, surface.a))) - surface.r;
}

// Caixa grande que começa no plano (p, n) e segue `height` na direção de n
function block(p, n, size, height) {
  let box = rc.makeBaseBox(size, size, height);
  const angle = (Math.acos(Math.max(-1, Math.min(1, n[2]))) * 180) / Math.PI;
  if (angle > 1e-6) box = box.rotate(angle, [0, 0, 0], Math.hypot(n[0], n[1]) > 1e-9 ? [-n[1], n[0], 0] : [1, 0, 0]);
  return box.translate(p);
}

// O "mundo" em volta da peça, onde os pedaços a acrescentar ou tirar são procurados
function around(shape, extra = 0) {
  const [min, max] = shape.boundingBox.bounds;
  const margin = sizeOf(shape) * 0.6 + Math.abs(extra) + 5;
  const lo = min.map((v) => v - margin), hi = max.map((v) => v + margin);
  const center = lo.map((v, i) => (v + hi[i]) / 2);
  return { box: () => rc.makeBox(lo, hi), lo, hi, center, size: Math.hypot(...minus(hi, lo)) * 2 };
}
const inside = (world, piece) => {
  const [min, max] = piece.boundingBox.bounds;
  return min.every((v, i) => v > world.lo[i] + 0.01) && max.every((v, i) => v < world.hi[i] - 0.01);
};
// Um lado de uma superfície (`sign`: o mesmo de side)
function half(world, surface, sign) {
  if (surface.type === "PLANE") {
    const p = plus(world.center, surface.n, -dot(minus(world.center, surface.p), surface.n));
    return block(p, surface.n.map((v) => v * sign), world.size, world.size);
  }
  const round = surface.type === "SPHERE" ? rc.makeSphere(surface.r).translate(surface.p)
    : rc.makeCylinder(surface.r, world.size * 2, plus(surface.p, surface.a, dot(minus(world.center, surface.p), surface.a) - world.size), surface.a);
  return sign < 0 ? round : world.box().cut(round);
}

// O espaço limitado pelas faces vizinhas das escolhidas, prolongadas, do lado em que as escolhidas estão
function neighbourRegion(shape, faces, world) {
  const chosenEdges = faces.map((face) => face.edges);
  const region = [];
  for (const other of shape.faces) {
    if (faces.some((face) => face.isSame(other))) continue;
    let shared = null;
    const edges = other.edges;
    faces.some((face, i) => {
      const edge = chosenEdges[i].find((e) => edges.some((o) => o.isSame(e)));
      if (edge) shared = { face, middle: edge.pointAt(0.5).toTuple() };
      return !!edge;
    });
    if (!shared) continue;
    const surface = surfaceOf(other);
    if (!surface) throw new Error("uma face vizinha é curva demais para ser prolongada");
    // O lado é o do ponto da face escolhida mais perto da aresta que as duas dividem
    const near = samples(shared.face, 13).map((p) => ({ value: side(surface, p), distance: Math.hypot(...minus(p, shared.middle)) }))
      .filter((s) => Math.abs(s.value) > 1e-4).sort((a, b) => a.distance - b.distance)[0];
    if (near) region.push({ surface, sign: Math.sign(near.value) });
  }
  if (!region.length) throw new Error("não há faces vizinhas para prolongar");
  return () => region.reduce((solid, { surface, sign }) => solid.intersect(half(world, surface, sign)), world.box());
}

const points = (faces) => faces.flatMap((face) => samples(face, 5));
const touching = (pieces, marks) => pieces.filter((piece) => marks.some((p) => gap(p, piece) < 0.02));
const merge = (solid, pieces) => pieces.reduce((all, piece) => all.fuse(piece), solid);
const carve = (solid, pieces) => pieces.reduce((all, piece) => all.cut(piece), solid);
const checked = (result, message) => {
  if (!solidsOf(result).length || rc.measureVolume(result) < 1e-6) throw new Error(message);
  return result.simplify();
};

/* ---------- apagar, deslocar, substituir ---------- */
export function removeFaces(shape, faces) {
  const world = around(shape);
  const region = neighbourRegion(shape, faces, world);
  const marks = points(faces);
  // Primeiro, preencher o vão (furo, chanfro, filete); se o vão for o ar de fora, a sobra é que sai
  const fill = touching(solidsOf(region().cut(shape.clone())), marks);
  if (fill.length && fill.every((piece) => inside(world, piece))) return checked(merge(shape, fill), "não foi possível apagar essas faces");
  const extra = touching(solidsOf(region().intersect(shape.clone())), marks);
  const whole = rc.measureVolume(shape);
  if (extra.length && extra.every((piece) => rc.measureVolume(piece) < whole - 1e-3)) return checked(carve(shape, extra), "não foi possível apagar essas faces");
  throw new Error("as faces vizinhas não fecham o espaço: escolha também as que pertencem ao mesmo detalhe");
}

// A face levada `d` adiante vira um sólido (reto, sem acompanhar as vizinhas)
function slabOf(face, d) {
  const oc = rc.getOC();
  const maker = new oc.BRepOffsetAPI_MakeThickSolid();
  maker.MakeThickSolidBySimple(face.wrapped, d);
  let solid;
  try {
    maker.Build(new oc.Message_ProgressRange());
    solid = rc.cast(maker.Shape());
  } catch (_) {
    throw new Error("não foi possível mover essa face com esse valor");
  }
  if (rc.measureVolume(solid) < 0) solid = rc.cast(solid.wrapped.Reversed());
  return solid;
}

// Empurrar e puxar: reto, na direção da face (numa face redonda, muda o raio)
export function pushPull(shape, faces, d) {
  let result = shape;
  for (const face of faces) {
    const slab = slabOf(face, d);
    result = d > 0 ? result.fuse(slab) : result.cut(slab);
  }
  return checked(result, "não sobra peça com esse valor");
}

// Deslocar a face, com as vizinhas prolongadas (ou aparadas) até ela
export function offsetFaces(shape, faces, d) {
  let result = shape;
  for (const face of faces) {
    const [current] = findSame(result, face);
    const surface = surfaceOf(current);
    if (!surface) throw new Error("só dá para deslocar faces planas, cilíndricas ou esféricas");
    const neighbours = result.faces.filter((o) => !o.isSame(current) && o.edges.some((e) => current.edges.some((c) => c.isSame(e)))).map(surfaceOf);
    // Vizinhas em pé sobre a face: subir reto já é prolongá-las
    const upright = surface.type === "PLANE" && neighbours.every((s) => s && (s.type === "PLANE" ? Math.abs(dot(s.n, surface.n)) < 1e-4 : s.type === "CYLINDER" && Math.abs(dot(s.a, surface.n)) > 0.9999));
    if (upright) { result = pushPull(result, [current], d); continue; }
    const world = around(result, d);
    const region = neighbourRegion(result, [current], world);
    let slab;
    if (surface.type === "PLANE") {
      const p = plus(world.center, surface.n, -dot(minus(world.center, surface.p), surface.n));
      slab = block(p, surface.n.map((v) => v * Math.sign(d)), world.size, Math.abs(d));
    } else {
      // Sinal da normal em relação ao raio: num furo ela aponta para o eixo
      const probe = samples(current, 5)[0];
      const radial = surface.type === "SPHERE" ? minus(probe, surface.p) : plus(minus(probe, surface.p), surface.a, -dot(minus(probe, surface.p), surface.a));
      const outward = Math.sign(dot(unit(current.normalAt(probe).toTuple()), radial)) || 1;
      const radius = surface.r + outward * d;
      if (radius <= 0.001) throw new Error("o valor é maior que o raio");
      const big = Math.max(radius, surface.r), small = Math.min(radius, surface.r);
      const round = (r) => (surface.type === "SPHERE" ? rc.makeSphere(r).translate(surface.p)
        : rc.makeCylinder(r, world.size * 2, plus(surface.p, surface.a, dot(minus(world.center, surface.p), surface.a) - world.size), surface.a));
      slab = round(big).cut(round(small));
    }
    const marks = points([current]);
    const piece = region().intersect(slab);
    const grow = d > 0;
    const pieces = touching(solidsOf(grow ? piece.cut(result.clone()) : piece.intersect(result.clone())), marks);
    if (!pieces.length || pieces.some((p) => !inside(world, p))) throw new Error("as faces vizinhas não se fecham nessa distância");
    result = checked(grow ? merge(result, pieces) : carve(result, pieces), "não sobra peça com esse valor");
  }
  return result;
}
// A mesma face depois de a forma ter mudado: a que contém os pontos dela
function findSame(shape, face) {
  const probe = samples(face, 5);
  return shape.faces.map((f) => ({ f, cost: probe.reduce((sum, p) => sum + gap(p, f), 0) })).sort((a, b) => a.cost - b.cost).map((e) => e.f);
}

// Substituir uma face plana por um plano: { point, normal } nas coordenadas da peça
export function replaceFace(shape, face, { point, normal }) {
  if (face.geomType !== "PLANE") throw new Error("só faces planas podem ser substituídas");
  const own = surfaceOf(face);
  let n = unit(normal);
  if (Math.abs(dot(n, own.n)) < 0.05) throw new Error("o destino está em pé em relação à face");
  if (dot(n, own.n) < 0) n = n.map((v) => -v);
  const aim = { type: "PLANE", p: point, n };
  const world = around(shape, Math.hypot(...minus(point, own.p)));
  const region = neighbourRegion(shape, [face], world);
  const marks = points([face]);
  const add = touching(solidsOf(region().intersect(half(world, own, 1)).intersect(half(world, aim, -1)).cut(shape.clone())), marks);
  const remove = touching(solidsOf(region().intersect(half(world, own, -1)).intersect(half(world, aim, 1)).intersect(shape.clone())), marks);
  if (![...add, ...remove].length || [...add, ...remove].some((p) => !inside(world, p))) throw new Error("as faces vizinhas não alcançam esse destino");
  return checked(carve(merge(shape, add), remove), "não sobra peça com essa substituição");
}

/* ---------- inclinação ---------- */
// `neutral`: o plano que não se mexe; o ângulo positivo fecha a peça quanto mais longe dele
export function draftFaces(shape, faces, angle, neutral) {
  const oc = rc.getOC();
  const [min] = shape.boundingBox.bounds;
  const point = neutral?.point || [0, 0, min[2]];
  // Sentido da desmoldagem: do plano fixo para dentro da peça
  let pull = neutral ? unit(neutral.normal).map((v) => -v) : [0, 0, 1];
  const center = shape.boundingBox.center;
  if (dot(minus(center, point), pull) < 0) pull = pull.map((v) => -v);
  const builder = new oc.BRepOffsetAPI_DraftAngle(shape.wrapped);
  const direction = new oc.gp_Dir(...pull);
  const plane = new oc.gp_Pln(new oc.gp_Pnt(...point), direction);
  try {
    for (const face of faces) {
      if (face.geomType === "PLANE" && Math.abs(dot(normalOf(face), pull)) > 0.999) throw new Error("base");
      builder.Add(face.wrapped, direction, (angle * Math.PI) / 180, plane, false);
    }
    builder.Build(new oc.Message_ProgressRange());
    const result = rc.cast(builder.ModifiedShape(shape.wrapped));
    if (rc.measureVolume(result) < 1e-6) throw new Error();
    return result;
  } catch (e) {
    throw new Error(e?.message === "base" ? "uma face paralela ao plano fixo não se inclina: escolha as laterais" : "não dá para inclinar essas faces com esse ângulo");
  }
}

/* ---------- filete completo ---------- */
// A face entre duas laterais paralelas vira meia cana
export function fullRound(shape, face) {
  if (face.geomType !== "PLANE") throw new Error("o filete completo sai de uma face plana");
  const up = normalOf(face);
  const edges = face.edges;
  const sides = shape.faces.filter((o) => !o.isSame(face) && o.geomType === "PLANE" && Math.abs(dot(normalOf(o), up)) < 1e-4
    && o.edges.some((e) => edges.some((c) => c.isSame(e))));
  let best = null;
  for (let i = 0; i < sides.length; i++) {
    for (let j = i + 1; j < sides.length; j++) {
      const a = normalOf(sides[i]);
      if (dot(a, normalOf(sides[j])) > -0.9999) continue;
      const width = Math.abs(dot(minus(sides[i].center.toTuple(), sides[j].center.toTuple()), a));
      // Entre os pares de laterais opostas, o mais estreito (o outro são as pontas)
      if (width > 1e-3 && (!best || width < best.width)) best = { width, across: a, middle: (dot(sides[i].center.toTuple(), a) + dot(sides[j].center.toTuple(), a)) / 2 };
    }
  }
  if (!best) throw new Error("a face precisa estar entre duas laterais paralelas");
  const { width, across, middle } = best;
  const along = unit(cross(up, across));
  const ends = face.edges.flatMap((e) => [0, 0.5, 1].map((t) => dot(e.pointAt(t).toTuple(), along)));
  const from = Math.min(...ends) - 0.001, to = Math.max(...ends) + 0.001;
  const r = width / 2;
  const level = dot(face.center.toTuple(), up);
  const at = (x, y) => plus(plus(plus([0, 0, 0], across, middle + x), up, level + y), along, from);
  const [p1, p2, p3, p4] = [at(-r, -r), at(-r, 0.01), at(r, 0.01), at(r, -r)];
  const wire = rc.assembleWire([rc.makeLine(p1, p2), rc.makeLine(p2, p3), rc.makeLine(p3, p4), rc.makeThreePointArc(p4, at(0, 0), p1)]);
  const tool = rc.basicFaceExtrusion(rc.makeFace(wire), new rc.Vector(along.map((v) => v * (to - from))));
  return checked(shape.cut(tool), "não foi possível arredondar essa face por completo");
}

/* ---------- dividir ---------- */
const list = (shapes) => {
  const out = new (rc.getOC().NCollection_List_TopoDS_Shape)();
  shapes.forEach((s) => out.Append(s.wrapped));
  return out;
};
const split = (shape, tools) => {
  const oc = rc.getOC();
  const splitter = new oc.BRepAlgoAPI_Splitter();
  splitter.SetArguments(list([shape]));
  splitter.SetTools(list(tools));
  splitter.Build(new oc.Message_ProgressRange());
  return rc.cast(splitter.Shape());
};

// Superfícies que cortam: um plano, ou as linhas de um desenho atravessando a peça (`wires` já no lugar)
export function cutters(shape, { plane, wires, normal }) {
  const oc = rc.getOC();
  const world = around(shape);
  if (plane) {
    const n = unit(plane.normal);
    const p = plus(world.center, n, -dot(minus(world.center, plane.point), n));
    const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(n, u);
    const s = world.size;
    return [rc.makePolygon([[-s, -s], [s, -s], [s, s], [-s, s]].map(([a, b]) => plus(plus(p, u, a), v, b)))];
  }
  const n = unit(normal);
  const reach = world.size + Math.hypot(...minus(world.center, wires[0].startPoint.toTuple()));
  return wires.map((wire) => {
    const low = wire.clone().translate(n.map((v) => -v * reach));
    const prism = new oc.BRepPrimAPI_MakePrism(low.wrapped, new oc.gp_Vec(...n.map((v) => v * reach * 2)), false, true);
    return rc.cast(prism.Shape());
  });
}

// Os corpos em que o corte deixa a peça
export function piecesOf(shape, tools) {
  return solidsOf(split(shape, tools)).map((piece) => {
    const props = rc.measureShapeVolumeProperties(piece);
    return { shape: piece, volume: props.volume, center: props.centerOfMass.map((v) => Math.round(v * 1000) / 1000) };
  });
}

// Riscar as faces onde o corte passa: cada uma vira duas, a peça continua inteira
export function splitFaces(shape, faces, tools) {
  const oc = rc.getOC();
  const lines = [];
  for (const face of faces) {
    for (const tool of tools) {
      const section = new oc.BRepAlgoAPI_Section(face.wrapped, tool.wrapped, false);
      section.Build(new oc.Message_ProgressRange());
      lines.push(...[...rc.iterTopo(section.Shape(), "edge")].map((e) => rc.cast(e)));
    }
  }
  if (!lines.length) throw new Error("o corte não passa pela face escolhida");
  const before = shape.faces.length;
  const [result] = solidsOf(split(shape, lines));
  if (!result || result.faces.length <= before) throw new Error("o corte não atravessa a face de um lado a outro");
  return result;
}
