// Superfícies no kernel: extrusão, revolução, varredura e loft sem tampa, remendo, regrada, deslocamento,
// aparar, estender, costurar e análise de continuidade. Usado pelo kernel-worker.js, que entrega os ajudantes.
import * as rc from "../../../../vendor/replicad/replicad.js";

const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const gap = (point, shape) => {
  const vertex = rc.makeVertex(point);
  const distance = rc.measureDistanceBetween(vertex, shape);
  vertex.delete();
  return distance;
};
const facesOf = (shape) => [...rc.iterTopo(shape.wrapped, "face")].map((f) => rc.cast(f));
// Várias superfícies viram uma forma só (sem costurar)
const together = (shapes) => (shapes.length === 1 ? shapes[0] : rc.makeCompound(shapes));

// Une faces que se encostam numa casca (ou em várias, se não se tocam)
export function sew(shapes, tolerance = 0.01) {
  const oc = rc.getOC();
  const sewing = new oc.BRepBuilderAPI_Sewing(tolerance, true, true, true, false);
  for (const shape of shapes) sewing.Add(shape.wrapped);
  sewing.Perform(new oc.Message_ProgressRange());
  return rc.cast(sewing.SewedShape());
}

// Arestas que só uma face usa: a borda aberta
function freeEdges(shape) {
  const faces = facesOf(shape);
  const edges = faces.flatMap((face, f) => face.edges.map((edge) => ({ edge, f })));
  return edges.filter(({ edge, f }) => !edges.some((o) => o.f !== f && o.edge.isSame(edge))
    && !faces[f].edges.filter((e) => e.isSame(edge))[1] && edge.length > 1e-6);
}

// Casca fechada vira sólido
export function closed(shape) {
  if (freeEdges(shape).length) return null;
  const oc = rc.getOC();
  const shells = [...rc.iterTopo(shape.wrapped, "shell")];
  if (shells.length !== 1) return null;
  const maker = new oc.BRepBuilderAPI_MakeSolid();
  maker.Add(shells[0]);
  let solid = rc.cast(maker.Solid());
  if (rc.measureVolume(solid) < 0) solid = rc.cast(solid.wrapped.Reversed());
  return rc.measureVolume(solid) > 1e-6 ? solid : null;
}

// Borda escolhida (posição relativa e direção) e a face a que ela pertence
export function findEdges(shape, refs, miss) {
  const [min, max] = shape.boundingBox.bounds;
  const size = Math.hypot(...minus(max, min)) || 1;
  const faces = facesOf(shape);
  const list = faces.flatMap((face) => face.edges.map((edge) => ({ edge, face })));
  const found = [];
  for (const ref of refs) {
    const target = ref.at.map((t, i) => min[i] + t * (max[i] - min[i]));
    let best = null, cost = 0.25 * size;
    for (const item of list) {
      let value = Math.hypot(...minus(item.edge.pointAt(0.5).toTuple(), target));
      if (ref.dir) value += (1 - Math.abs(dot(unit(item.edge.tangentAt(0.5).toTuple()), ref.dir))) * size * 0.1;
      if (value < cost) { best = item; cost = value; }
    }
    if (best && !found.some((f) => f.edge.isSame(best.edge))) found.push(best);
    else if (!best) miss?.();
  }
  if (!found.length) throw new Error("a borda escolhida não existe mais");
  return found;
}

// Para onde a face acaba na borda: dentro da superfície, atravessado à aresta, para fora dela
function outward(face, edge, t) {
  const point = edge.pointAt(t).toTuple();
  const along = unit(edge.tangentAt(t).toTuple());
  const normal = unit(face.normalAt(point).toTuple());
  let out = unit(cross(along, normal));
  // Um passo para dentro continua em cima da face; para fora, não
  if (gap(plus(point, out, 0.05), face) < gap(plus(point, out, -0.05), face)) out = out.map((v) => -v);
  return { point, normal, out };
}

// Faixa que sai da borda: 0° continua a superfície, 90° segue a normal dela
function ruledStrip(face, edge, distance, degrees) {
  const angle = (degrees * Math.PI) / 180;
  const heading = (t) => {
    const { point, normal, out } = outward(face, edge, t);
    return { point, dir: unit(plus(out.map((v) => v * Math.cos(angle)), normal, Math.sin(angle))) };
  };
  const samples = [0.02, 0.35, 0.65, 0.98].map(heading);
  const oc = rc.getOC();
  // Direção igual na borda toda: a faixa é a própria aresta arrastada
  if (samples.every((s) => dot(s.dir, samples[0].dir) > 0.9999)) {
    const prism = new oc.BRepPrimAPI_MakePrism(edge.wrapped, new oc.gp_Vec(...samples[0].dir.map((v) => v * distance)), false, true);
    return rc.cast(prism.Shape());
  }
  // Borda circular: a outra ponta é outro círculo
  if (edge.geomType === "CIRCLE") {
    const [a, b, c] = [0, 0.33, 0.66].map((t) => edge.pointAt(t).toTuple());
    const u = minus(a, c), v = minus(b, c);
    const den = 2 * (dot(u, u) * dot(v, v) - dot(u, v) ** 2);
    const s = (dot(v, v) * (dot(u, u) - dot(u, v))) / den, k = (dot(u, u) * (dot(v, v) - dot(u, v))) / den;
    const center = plus(plus(c, u, s), v, k);
    const axis = unit(cross(u, v));
    const radius = Math.hypot(...minus(a, center));
    const radial = unit(minus(samples[0].point, center));
    const up = dot(samples[0].dir, axis), wide = dot(samples[0].dir, radial);
    if (radius + wide * distance <= 0.001) throw new Error("a distância é grande demais para essa borda");
    const whole = Math.hypot(...minus(edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple())) < 1e-6;
    // Círculo inteiro ou só o arco da borda, levado para fora (raio) e ao longo do eixo
    const ring = (r, h) => {
      if (whole) return rc.assembleWire([rc.makeCircle(r, plus(center, axis, h), axis)]);
      const [p, q, w] = [0, 0.5, 1].map((t) => {
        const point = edge.pointAt(t).toTuple();
        return plus(plus(center, unit(minus(point, center)), r), axis, h);
      });
      return rc.assembleWire([rc.makeThreePointArc(p, q, w)]);
    };
    return rc.loft([ring(radius, 0), ring(radius + wide * distance, up * distance)], { ruled: true }, true);
  }
  throw new Error("essa borda muda de direção de um jeito que não dá para prolongar: escolha uma reta ou um círculo");
}

export function createSurfaces({ wireOf, frameOf, drawn, placed, findFaces, startingAt, toolsOf, miss }) {
  const wiresOf = (part) => {
    const lines = drawn(part.loops);
    if (!lines.length) throw new Error("o desenho está vazio");
    return lines.map((loop) => wireOf(loop, part));
  };
  const sources = async (children, meshes) => {
    const shapes = [];
    for (const child of children) shapes.push(await placed(child, meshes));
    return shapes;
  };

  const METHODS = {
    extrude({ profile, h, sym }) {
      const oc = rc.getOC();
      const vector = frameOf(profile).n.map((v) => v * h);
      return together(wiresOf(profile).map((wire) => {
        const start = sym ? wire.translate(vector.map((v) => -v / 2)) : wire;
        return rc.cast(new oc.BRepPrimAPI_MakePrism(start.wrapped, new oc.gp_Vec(...vector), false, true).Shape());
      }));
    },
    revolve({ profile, axis, angle }) {
      const oc = rc.getOC();
      const line = new oc.gp_Ax1(new oc.gp_Pnt(...axis.point), new oc.gp_Dir(...axis.dir));
      return together(wiresOf(profile).map((wire) => rc.cast(new oc.BRepPrimAPI_MakeRevol(wire.wrapped, line, (angle * Math.PI) / 180, false).Shape())));
    },
    sweep({ profile, path }) {
      const base = frameOf(path);
      const local = frameOf(profile);
      const loops = drawn(profile.loops);
      const lines = drawn(path.loops);
      if (!loops.length || !lines.length) throw new Error("faltam o perfil ou o caminho");
      const points = loops.flatMap((l) => (l.segments ? [l.start, ...l.segments.map((s) => s.to)] : [[l.cx ?? l.x, l.cy ?? l.y]])).map(([u, v]) => local.at(u, v));
      const middle = points.reduce((sum, p) => plus(sum, p, 1 / points.length), [0, 0, 0]);
      const near = [dot(minus(middle, base.origin), base.x), dot(minus(middle, base.origin), base.y)];
      const spine = wireOf(startingAt(lines[0], near), path);
      return together(loops.map((loop) => {
        const [shell] = rc.genericSweep(wireOf(loop, profile), spine, { transitionMode: "right" }, true);
        return shell;
      }));
    },
    loft({ sections, ruled }) {
      if (sections.length < 2) throw new Error("o loft precisa de pelo menos dois desenhos");
      return rc.loft(sections.map((s) => wiresOf(s)[0]), { ruled: !!ruled }, true);
    },
    // Superfície plana dentro dos contornos fechados de um desenho
    fill({ profile }) {
      const wires = drawn(profile.loops).filter((l) => !l.open);
      if (!wires.length) throw new Error("o remendo de um desenho pede um contorno fechado");
      return together(wires.map((loop) => rc.makeFace(wireOf(loop, profile))));
    },
    // Remendo sobre as bordas escolhidas: plano quando elas estão num plano, senão uma superfície que passa por elas
    async patch({ edges }, children, meshes) {
      const [base] = await sources(children, meshes);
      const chosen = findEdges(base, edges, miss).map((e) => e.edge);
      // Contorno fechado: cada ponta encontra outra
      const ends = chosen.flatMap((e) => [e.pointAt(0).toTuple(), e.pointAt(1).toTuple()]);
      if (ends.some((p) => ends.filter((q) => Math.hypot(...minus(p, q)) < 0.01).length < 2)) throw new Error("as bordas escolhidas não fecham um contorno: marque todas em volta do buraco");
      try {
        const face = rc.makeFace(rc.assembleWire(chosen.map((e) => e.clone())));
        if (rc.measureArea(face) > 1e-6) return face;
      } catch (_) { /* não são planas: segue */ }
      const oc = rc.getOC();
      const filling = new oc.BRepOffsetAPI_MakeFilling(3, 15, 2, false, 0.00001, 0.0001, 0.01, 0.1, 8, 9);
      for (const edge of chosen) filling.Add(edge.wrapped, oc.GeomAbs_Shape.GeomAbs_C0, true);
      try {
        filling.Build(new oc.Message_ProgressRange());
        return rc.cast(filling.Shape());
      } catch (_) {
        throw new Error("as bordas escolhidas não fecham um contorno que dê para remendar");
      }
    },
    async ruled({ edges, distance, angle }, children, meshes) {
      const [base] = await sources(children, meshes);
      return together(findEdges(base, edges, miss).map(({ edge, face }) => ruledStrip(face, edge, distance, angle)));
    },
    async offset({ faces, d }, children, meshes) {
      const [base] = await sources(children, meshes);
      const chosen = findFaces(base, faces, miss);
      if (!chosen.length) throw new Error("a face escolhida não existe mais");
      const oc = rc.getOC();
      const source = chosen.length === 1 ? chosen[0] : sew(chosen);
      const maker = new oc.BRepOffsetAPI_MakeOffsetShape();
      maker.PerformBySimple(source.wrapped, d);
      try {
        return rc.cast(maker.Shape());
      } catch (_) {
        throw new Error("não foi possível deslocar essa superfície com esse valor");
      }
    },
    async extend({ edges, distance }, children, meshes) {
      const [base] = await sources(children, meshes);
      const strips = findEdges(base, edges, miss).map(({ edge, face }) => ruledStrip(face, edge, distance, 0));
      const result = sew([base, ...strips]);
      return closed(result) || result;
    },
    async trim({ tool, remove }, children, meshes) {
      const [base] = await sources(children, meshes);
      const pieces = piecesOfSurface(base, toolsOf(base, tool));
      if (pieces.length < 2) throw new Error("o corte não atravessa a superfície");
      const gone = new Set();
      for (const ref of remove) {
        const cost = (p) => Math.hypot(...minus(p.center, ref.center)) + Math.abs(p.area - ref.area) / (Math.sqrt(ref.area) || 1);
        const best = pieces.filter((p) => !gone.has(p)).sort((a, b) => cost(a) - cost(b))[0];
        if (best) gone.add(best);
      }
      const kept = pieces.filter((p) => !gone.has(p)).map((p) => p.shape);
      if (!kept.length) throw new Error("sobrou nada: deixe pelo menos um pedaço");
      return kept.length === 1 ? kept[0] : sew(kept);
    },
    // Junta as superfícies pelas bordas; se fecharem um volume, sai um sólido
    async stitch({ tolerance }, children, meshes) {
      const shapes = await sources(children, meshes);
      const result = sew(shapes.flatMap(facesOf), tolerance || 0.01);
      return closed(result) || result;
    },
  };

  // Os pedaços de uma superfície cortada
  function piecesOfSurface(shape, tools) {
    const oc = rc.getOC();
    const list = (shapes) => {
      const out = new oc.NCollection_List_TopoDS_Shape();
      shapes.forEach((s) => out.Append(s.wrapped));
      return out;
    };
    const splitter = new oc.BRepAlgoAPI_Splitter();
    splitter.SetArguments(list([shape]));
    splitter.SetTools(list(tools));
    splitter.Build(new oc.Message_ProgressRange());
    return facesOf(rc.cast(splitter.Shape())).map((face) => ({
      shape: face, area: rc.measureArea(face), center: face.center.toTuple().map((v) => Math.round(v * 1000) / 1000),
    }));
  }

  return {
    build: (feature, meshes) => METHODS[feature.params.method](feature.params, feature.children || [], meshes),
    pieces: piecesOfSurface,
    isClosed: (shape) => !!shape.wrapped && [...rc.iterTopo(shape.wrapped, "solid")].length > 0,
  };
}

/* ---------- análise de continuidade ---------- */
// Cada aresta entre duas faces: 0 (só encosta), 1 (tangente) ou 2 (mesma curvatura); "free": borda aberta
export function continuity(shape) {
  const faces = facesOf(shape);
  const entries = [];
  faces.forEach((face, f) => {
    for (const edge of face.edges) {
      if (edge.length < 1e-4) continue;
      const found = entries.find((e) => e.edge.isSame(edge));
      if (found) found.faces.push(f);
      else entries.push({ edge, faces: [f] });
    }
  });
  const bend = (face, edge, t) => {
    const { point, normal, out } = outward(face, edge, t);
    const step = Math.min(0.05, edge.length / 50);
    const inner = plus(point, out, -step);
    const next = unit(face.normalAt(inner).toTuple());
    // Curvatura na direção atravessada à aresta, com o sinal dado pela própria normal
    return { normal, curve: dot(minus(next, normal), out.map((v) => -v)) / step };
  };
  return entries.map(({ edge, faces: used }) => {
    const points = Array.from({ length: edge.geomType === "LINE" ? 2 : 25 }, (_, i, a) => i).map((i) => edge.pointAt(i / (edge.geomType === "LINE" ? 1 : 24)).toTuple());
    if (used.length < 2) {
      // Emenda de uma face que dá a volta nela mesma não é borda: há face dos dois lados
      const face = faces[used[0]];
      const { point, out } = outward(face, edge, 0.5);
      const seam = gap(plus(point, out, 0.05), face) < 0.01 && gap(plus(point, out, -0.05), face) < 0.01;
      return seam ? null : { points, grade: "free" };
    }
    let angle = 0, jump = 0, size = 0;
    for (const t of [0.15, 0.5, 0.85]) {
      const a = bend(faces[used[0]], edge, t), b = bend(faces[used[1]], edge, t);
      // As normais podem vir viradas uma em relação à outra (superfícies costuradas)
      const way = Math.sign(dot(a.normal, b.normal)) || 1;
      angle = Math.max(angle, (Math.acos(Math.min(1, Math.abs(dot(a.normal, b.normal)))) * 180) / Math.PI);
      jump = Math.max(jump, Math.abs(Math.abs(a.curve) - Math.abs(b.curve * way)));
      size = Math.max(size, Math.abs(a.curve), Math.abs(b.curve));
    }
    const grade = angle > 1 ? 0 : jump > Math.max(0.01, size * 0.08) ? 1 : 2;
    return { points, grade, angle: Math.round(angle * 10) / 10 };
  }).filter(Boolean);
}
