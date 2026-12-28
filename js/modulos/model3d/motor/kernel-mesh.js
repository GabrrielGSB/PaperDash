// Malhas no kernel: arquivos STL, OBJ e 3MF, os passos de malha (reparar, reduzir, refazer, cortar,
// separar), as uniões e cortes de malhas grandes e a conversão em sólido com faces de verdade.
// Enquanto a peça for só triângulos nada passa pelo OpenCascade. Usado pelo kernel-worker.js.
import * as rc from "../../../../vendor/replicad/replicad.js";
import { sew } from "./kernel-surface.js";
import * as core from "./mesh-core.js";
import { boolean, reduce, remesh } from "./mesh-edit.js";
import { curveOf, distanceTo, onto, recognize } from "./mesh-recognize.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export const isStep = (buffer) => new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(80, buffer.byteLength))).includes("ISO-10303");
const STEPS = ["meshrepair", "meshreduce", "meshremesh", "meshpart"];
const HEAVY = 1200; // triângulos de um arquivo a partir dos quais unir e cortar fica com a malha
const FINE = { tolerance: 0.02, angularTolerance: 0.1 };

export function createMeshes({ placed, fingerprint, miss }) {
  const kept = new Map();
  const remember = (key, make) => {
    let value = kept.get(key);
    if (value) kept.delete(key);
    else value = make();
    kept.set(key, value); // os usados por último ficam
    if (kept.size > 24) kept.delete(kept.keys().next().value);
    return value;
  };

  const fromFile = (buffer) => {
    if (!buffer) throw new Error("O arquivo importado desta peça não foi encontrado.");
    return remember(`file:${fingerprint(buffer)}`, () => {
      const m = core.readSTL(buffer), [a, b] = core.bounds(m), c = a.map((v, i) => (v + b[i]) / 2);
      return core.mapped(m, (q) => sub(q, c));
    });
  };

  // A peça é só triângulos? (o arquivo, os passos de malha e o corte por plano de uma malha)
  const isMesh = (f, meshes) => (f.type === "mesh" ? f.params.format !== "step" && !(meshes[f.params.mesh] && isStep(meshes[f.params.mesh]))
    : STEPS.includes(f.type) || (f.type === "split" && !!f.params.tool.plane && isMesh(f.children[0], meshes)) || isHeavy(f, meshes));
  // Grupo com malha grande: une e corta pelos triângulos, em segundos em vez de minutos
  const isHeavy = (f, meshes) => f.type === "group" && f.params.op !== "component" && f.children.some((c) => isMesh(c, meshes) && c.type !== "group" && count(c, meshes) >= HEAVY || isHeavy(c, meshes));
  const count = (f, meshes) => (f.type === "mesh" ? fromFile(meshes[f.params.mesh]).t.length / 3 : f.type === "meshreduce" || f.type === "meshremesh" ? HEAVY : count(f.children[0], meshes));

  const keyOf = (f, meshes, child) => JSON.stringify([f.type, f.type === "mesh" ? fingerprint(meshes[f.params.mesh]) : 0, { ...f.params, mesh: 0 }, !!f.mirror, child ? [f.position, f.rotation, !!f.hole] : 0, (f.children || []).map((c) => keyOf(c, meshes, true))]);

  // Triângulos de uma forma exata
  const facetsOf = (shape) => {
    const { vertices, triangles } = shape.mesh(FINE), m = core.makeMesh(vertices, triangles);
    return core.weld(m, core.diagonal(m) * 1e-7);
  };
  const turn = (m, { position, rotation }) => {
    const [x, y, z] = rotation.map((v) => (v * Math.PI) / 180), [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
    return core.mapped(m, ([a, b, c]) => {
      [a, b] = [a * cz - b * sz, a * sz + b * cz];
      [a, c] = [a * cy + c * sy, -a * sy + c * cy];
      [b, c] = [b * cx - c * sx, b * sx + c * cx];
      return [a + position[0], b + position[1], c + position[2]];
    });
  };
  const placedMesh = async (f, meshes) => {
    if (isMesh(f, meshes)) return turn(await meshOf(f, meshes), f);
    const shape = await placed(f, meshes);
    try { return facetsOf(shape); } finally { shape.delete(); }
  };

  const bodyList = (m) => core.bodies(m).map((mesh) => {
    const { volume, center } = core.measure(mesh);
    return { mesh, volume: Math.abs(volume), center: center.map((v) => Math.round(v * 1000) / 1000) };
  });
  // Corpos em que a malha se divide: pelos pedaços soltos ou por um plano
  const partsOf = (m, tool) => (tool?.plane ? core.cutPlane(m, tool.plane.point, tool.plane.normal).filter(Boolean).flatMap(bodyList) : bodyList(m));
  const closestPart = (list, ref) => {
    let best = null, cost = 0.8;
    for (const p of list) {
      const c = Math.hypot(...p.center.map((v, i) => v - ref.center[i])) / (Math.cbrt(ref.volume) || 1) + Math.abs(p.volume - ref.volume) / (ref.volume || 1);
      if (c < cost) { best = p; cost = c; }
    }
    if (!best) throw new Error("o pedaço escolhido não existe mais");
    return best.mesh;
  };

  async function make(f, meshes) {
    const p = f.params;
    if (f.type === "mesh") return { mesh: fromFile(meshes[p.mesh]) };
    if (f.type === "group") {
      const parts = [];
      for (const c of f.children) parts.push({ hole: !!c.hole, mesh: await placedMesh(c, meshes) });
      const all = parts.map((c) => c.mesh), solid = parts.filter((c) => !c.hole).map((c) => c.mesh), holes = parts.filter((c) => c.hole).map((c) => c.mesh);
      const fold = (list, op) => list.reduce((a, b) => boolean(a, b, op));
      if (p.op === "intersect") return { mesh: fold(all, "intersect") };
      if (p.op === "subtract") return { mesh: fold(all, "cut") };
      return { mesh: solid.length ? fold([fold(solid, "fuse"), ...holes], "cut") : fold(holes, "fuse") };
    }
    const base = await placedMesh(f.children[0], meshes);
    if (f.type === "meshrepair") return core.repair(base, { gap: p.gap, fill: !p.keepholes, loose: !!p.loose });
    if (f.type === "meshreduce") { const r = reduce(base, { keep: p.keep / 100, limit: p.limit || 0 }); return { mesh: r.mesh, report: { off: r.off } }; }
    if (f.type === "meshremesh") return { mesh: remesh(base, { size: p.edge, sharp: p.smooth ? 181 : p.sharp ?? 30 }) };
    if (f.type === "meshpart") return { mesh: closestPart(partsOf(base), p.piece) };
    return { mesh: closestPart(partsOf(base, p.tool), p.piece) }; // corte por plano
  }

  // Malha nas coordenadas da peça, com espelho e escalas
  async function resultOf(f, meshes) {
    return remember(keyOf(f, meshes), async () => {
      const made = await make(f, meshes);
      const { k = 1, sx = 1, sy = 1, sz = 1 } = f.params, s = [k * sx * (f.mirror ? -1 : 1), k * sy, k * sz];
      const mesh = s.every((v) => v === 1) ? made.mesh : core.mapped(made.mesh, (q) => q.map((v, i) => v * s[i]), s[0] * s[1] * s[2] < 0);
      return { ...made, mesh };
    }).catch((e) => { kept.delete(keyOf(f, meshes)); throw e; });
  }
  const meshOf = async (f, meshes) => (await resultOf(f, meshes)).mesh;

  /* ---------------- converter em sólido ---------------- */
  const edgeOf = (curve) => {
    if (curve.type === "line") return [rc.makeLine(curve.a, curve.b)];
    if (curve.type === "arc") return [rc.makeThreePointArc(curve.a, curve.via, curve.b)];
    if (curve.type === "circle") return [rc.makeCircle(curve.r, curve.center, curve.normal)];
    if (curve.type === "polyline") return curve.points.slice(1).map((q, i) => rc.makeLine(curve.points[i], q));
    // A curva que ondula entre os pontos sai mais comprida do que eles
    const smooth = (list) => {
      const length = list.slice(1).reduce((sum, q, i) => sum + Math.hypot(...sub(q, list[i])), 0);
      for (const options of [{ tolerance: 1e-5, degMax: 5 }, { tolerance: 1e-4, degMax: 3 }, { tolerance: 1e-3, degMax: 3 }]) {
        try { const edge = rc.makeBSplineApproximation(list, options); if (Math.abs(edge.length / length - 1) < 0.02) return edge; } catch (_) { /* tenta a próxima */ }
      }
      throw new Error("curva");
    };
    if (!curve.whole) return [smooth(curve.points)];
    // Contorno fechado: em duas metades, para as pontas ficarem firmes
    const half = Math.floor(curve.points.length / 2);
    return [curve.points.slice(0, half + 1), curve.points.slice(half)].map(smooth);
  };
  const frameOf = (oc, point, dir, side) => new oc.gp_Ax3(new oc.gp_Pnt(...point), new oc.gp_Dir(...dir), new oc.gp_Dir(...side));
  const across = (dir) => unit(cross(Math.abs(dir[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], dir));

  // Quantas voltas o contorno dá em torno do eixo
  const laps = (loop, chains, s) => {
    const u = across(s.dir), v = cross(s.dir, u);
    let sum = 0, last = null, first = null;
    const see = (q) => { const d = sub(q, s.point), x = dot(d, u), y = dot(d, v); return Math.hypot(x, y) < 1e-6 ? null : Math.atan2(y, x); };
    for (const { points } of loop) for (const q of points) {
      const t = see(q);
      if (t === null) return 1; // passa pela ponta do cone
      if (last !== null) sum += Math.atan2(Math.sin(t - last), Math.cos(t - last)); else first = t;
      last = t;
    }
    return Math.round((sum + Math.atan2(Math.sin(first - last), Math.cos(first - last))) / (2 * Math.PI));
  };

  function faceOf(m, region, chains, edges, tolerance) {
    const oc = rc.getOC(), s = region.surface;
    // Trechos de cada contorno com os pontos no sentido em que ele anda
    const loops = region.loops.map((ids) => {
      const list = ids.map((id) => ({ id, points: chains.get(id).points }));
      list.forEach((c, i) => {
        if (list.length === 1) return;
        const next = list[(i + 1) % list.length].points, end = c.points.at(-1), touches = (q) => Math.hypot(...sub(q, next[0])) < 1e-9 || Math.hypot(...sub(q, next.at(-1))) < 1e-9;
        if (list.length === 2 ? i === 1 && Math.hypot(...sub(c.points[0], list[0].points.at(-1))) > 1e-9 : !touches(end)) c.points = [...c.points].reverse();
      });
      return list;
    });
    const wireOf = (loop) => rc.assembleWire(loop.flatMap((c) => edges.get(c.id).map((e) => e.clone())));
    const wide = (loop) => Math.hypot(...core.newell(loop.flatMap((c) => c.points.slice(0, -1))));
    const trimmed = (surface) => {
      const [outer, ...holes] = [...loops].sort((a, b) => wide(b) - wide(a)).map(wireOf);
      const maker = new oc.BRepBuilderAPI_MakeFace(surface, outer.wrapped, true);
      if (!maker.IsDone()) throw new Error("face");
      for (const hole of holes) maker.Add(hole.wrapped);
      const fix = new oc.ShapeFix_Face(maker.Face());
      fix.SetPrecision(1e-6);
      fix.SetMaxTolerance(tolerance * 2);
      fix.Perform();
      fix.FixOrientation();
      const face = rc.cast(fix.Face());
      const area = rc.measureArea(face);
      // Do lado errado do contorno a face sai enorme (ou quase nada)
      if (!(area > region.area * 0.8 && area < region.area * 1.35 + 1e-6)) throw new Error(`face com área ${area}`);
      return face;
    };
    if (s.type === "plane") {
      const flat = new oc.gp_Pln(new oc.gp_Pnt(...s.point), new oc.gp_Dir(...s.dir));
      return [trimmed(flat)];
    }
    const spots = region.facets.map((f) => ({ q: onto(s, f.point), area: f.area })).sort((a, b) => b.area - a.area);
    const round = s.type === "sphere" || s.type === "torus" || loops.some((loop) => laps(loop, chains, s) !== 0);
    if (!round) {
      // A emenda da superfície fica do lado oposto ao da face
      const mid = region.facets.reduce((sum, f) => { const d = sub(f.point, s.point); return add(sum, unit(add(d, s.dir, -dot(d, s.dir))), f.area); }, [0, 0, 0]);
      const back = Math.hypot(...mid) > 1e-6 ? unit(mid).map((v) => -v) : across(s.dir);
      const side = unit(add(back, s.dir, -dot(back, s.dir)));
      const surface = s.type === "cylinder" ? new oc.Geom_CylindricalSurface(frameOf(oc, s.point, s.dir, side), s.r)
        : (() => { const h = Math.max(...region.facets.flatMap((f) => f.points.map((q) => dot(sub(q, s.point), s.dir)))); return new oc.Geom_ConicalSurface(frameOf(oc, add(s.point, s.dir, h), s.dir, side), s.angle, h * Math.tan(s.angle)); })();
      return [trimmed(surface)];
    }
    // Dá a volta toda: a superfície inteira, recortada pelos contornos
    const heights = s.dir ? region.facets.flatMap((f) => f.points.map((q) => dot(sub(q, s.point), s.dir))) : [0];
    const low = Math.min(...heights), high = Math.max(...heights), circles = loops.map((l) => (l.length === 1 && chains.get(l[0].id).curve.type === "circle" ? chains.get(l[0].id).curve : null));
    const upright = s.dir && circles.every((c) => c && Math.abs(dot(c.normal, s.dir)) > 1 - 1e-9);
    // A emenda fica onde a região não está, se houver onde
    const middle = s.dir && region.facets.reduce((sum, f) => { const d = sub(f.point, s.point); return add(sum, unit(add(d, s.dir, -dot(d, s.dir))), f.area); }, [0, 0, 0]);
    const seam = middle && Math.hypot(...middle) > region.area * 1e-3 ? unit(add(middle, s.dir, -dot(middle, s.dir))).map((v) => -v) : s.dir && across(s.dir);
    const spun = (line) => rc.cast([...rc.iterTopo(new oc.BRepPrimAPI_MakeRevol(line.wrapped, new oc.gp_Ax1(new oc.gp_Pnt(...s.point), new oc.gp_Dir(...s.dir)), false).Shape(), "face")][0]);
    const lathe = (from, to) => {
      const place = (h) => add(add(s.point, s.dir, h), seam, s.type === "cylinder" ? s.r : h * Math.tan(s.angle));
      return spun(rc.makeLine(place(from), place(to)));
    };
    const margin = (high - low) * 0.1 + tolerance * 10;
    let whole;
    if (s.type === "torus") {
      // Trecho do tubo que a região ocupa, em ângulos em volta do centro dele
      const angleOf = (q) => { const d = sub(q, s.point), h = dot(d, s.dir); return Math.atan2(h, Math.hypot(...add(d, s.dir, -h)) - s.R); };
      const mean = region.facets.reduce((v, f) => { const t = angleOf(f.point); return [v[0] + Math.cos(t) * f.area, v[1] + Math.sin(t) * f.area]; }, [0, 0]), base = Math.atan2(mean[1], mean[0]);
      const turns = region.facets.flatMap((f) => f.points.map((q) => { const t = angleOf(q) - base; return Math.atan2(Math.sin(t), Math.cos(t)); }));
      const [from, to] = [Math.min(...turns), Math.max(...turns)], spare = upright ? 0 : (to - from) * 0.1 + 0.02;
      const place = (t) => add(add(s.point, seam, s.R + s.r * Math.cos(base + t)), s.dir, s.r * Math.sin(base + t));
      if (to - from + spare * 2 > 6.2) throw new Error("face");
      whole = spun(rc.makeThreePointArc(place(from - spare), place((from + to) / 2), place(to + spare)));
      if (upright && loops.length === 2) return [whole];
    } else if (s.type === "sphere") {
      // Emenda da esfera longe dos contornos: o eixo passa pelo meio da região
      const mid = region.facets.reduce((sum, f) => add(sum, unit(sub(f.point, s.point)), f.area), [0, 0, 0]);
      const axis = Math.hypot(...mid) > region.area * 1e-3 ? unit(mid) : [0, 0, 1];
      if (!loops.length) return [...rc.makeSphere(s.r).translate(s.point).faces];
      whole = rc.cast(new oc.BRepPrimAPI_MakeSphere(new oc.gp_Ax2(new oc.gp_Pnt(...s.point), new oc.gp_Dir(...axis)), s.r).Shape()).faces[0];
    } else if (upright) return [lathe(s.type === "cone" && low < 1e-6 ? 0 : low, high)];
    else whole = lathe(s.type === "cone" ? Math.max(low < 1e-6 ? 0 : low * 0.5, low - margin) : low - margin, high + margin);
    const list = (shapes) => { const out = new oc.NCollection_List_TopoDS_Shape(); shapes.forEach((x) => out.Append(x.wrapped)); return out; };
    const splitter = new oc.BRepAlgoAPI_Splitter();
    splitter.SetArguments(list([whole]));
    splitter.SetTools(list(loops.flatMap((l) => l.flatMap((c) => edges.get(c.id)))));
    splitter.SetFuzzyValue?.(tolerance * 0.1);
    splitter.Build(new oc.Message_ProgressRange());
    const near = (q, face) => { const v = rc.makeVertex(q), d = rc.measureDistanceBetween(v, face); v.delete(); return d < tolerance * 0.5 + 1e-6; };
    const pieces = [...rc.iterTopo(splitter.Shape(), "face")].map((f) => rc.cast(f)).filter((face) => spots.slice(0, 24).some(({ q }) => near(q, face)));
    const area = pieces.reduce((sum, face) => sum + rc.measureArea(face), 0);
    if (!pieces.length || area > region.area * 1.35 || area < region.area * 0.8) throw new Error("face");
    return pieces;
  }

  // Um corpo fechado, sem vãos por dentro. `shell`: malha virada para fora
  function solidOf(m, options) {
    const oc = rc.getOC(), { tolerance } = options, target = Math.abs(core.measure(m).volume), skip = new Set();
    for (let attempt = 0; attempt < 12; attempt++) {
      const { regions, chains } = recognize(m, { ...options, skip });
      // Esfera ou toro inteiro: não há contorno nenhum
      const only = regions.length === 1 && !regions[0].loops.length && regions[0].surface;
      if (only?.type === "sphere") return { solid: rc.makeSphere(only.r).translate(only.point), tally: { sphere: 1 } };
      if (only?.type === "torus") {
        const u = across(only.dir), ring = rc.makeFace(rc.assembleWire([rc.makeCircle(only.r, add(only.point, u, only.R), cross(only.dir, u))]));
        const solid = rc.cast(new oc.BRepPrimAPI_MakeRevol(ring.wrapped, new oc.gp_Ax1(new oc.gp_Pnt(...only.point), new oc.gp_Dir(...only.dir)), false).Shape());
        return { solid: rc.measureVolume(solid) < 0 ? rc.cast(solid.wrapped.Reversed()) : solid, tally: { torus: 1 } };
      }
      const bad = new Set(), edges = new Map(), faces = [];
      for (const c of chains.values()) {
        c.curve = curveOf(c, regions[c.a].surface, regions[c.b].surface, tolerance);
        try { if (c.curve) edges.set(c.id, edgeOf(c.curve)); } catch (_) { c.curve = null; }
        if (!c.curve) for (const r of [regions[c.a], regions[c.b]]) if (r.surface.type !== "plane") bad.add(r);
      }
      if (!bad.size) {
        for (const r of regions) {
          try { faces.push(...faceOf(m, r, chains, edges, tolerance)); } catch (e) {
            if (r.surface.type !== "plane") bad.add(r);
            else {
              // Um plano que não fecha: quem estragou o contorno foi a curva vizinha
              const around = r.loops.flat().map((id) => chains.get(id)).flatMap((c) => [regions[c.a], regions[c.b]]).filter((n) => n.surface.type !== "plane");
              if (!around.length) throw new Error("a malha não forma um sólido: use Reparar malha antes");
              around.forEach((n) => bad.add(n));
            }
          }
        }
      }
      if (!bad.size) {
        const curved = regions.filter((r) => r.surface.type !== "plane");
        const solid = close(oc, faces, tolerance);
        // Entre a corda e o arco há uma folga conhecida; mais do que isso, alguma face saiu errada
        const slack = target * 2e-3 + curved.reduce((sum, r) => sum + r.area * (r.surface.r || 0.5 * Math.sqrt(r.area)) * (1 - Math.cos(r.bend)) * 1.6, 0);
        if (solid && Math.abs(rc.measureVolume(solid) - target) <= slack) {
          const tally = {};
          for (const r of regions) { const key = r.surface.type === "plane" && r.faces.length === 1 ? "triangle" : r.surface.type; tally[key] = (tally[key] || 0) + 1; }
          return { solid: merged(oc, solid), tally };
        }
        if (!curved.length) throw new Error("a malha não forma um sólido: use Reparar malha antes");
        curved.forEach((r) => bad.add(r));
      }
      // As regiões que não deram certo voltam a ser triângulos
      for (const r of bad) r.facets.forEach((f) => skip.add(f.id));
    }
    throw new Error("a malha não pôde ser convertida: tente uma folga maior");
  }

  const close = (oc, faces, tolerance) => {
    for (const t of [tolerance * 0.2, tolerance, tolerance * 4]) {
      const sewing = new oc.BRepBuilderAPI_Sewing(t, true, true, true, false);
      faces.forEach((f) => sewing.Add(f.wrapped));
      sewing.Perform(new oc.Message_ProgressRange());
      if (sewing.NbFreeEdges()) continue;
      const shells = [...rc.iterTopo(sewing.SewedShape(), "shell")];
      if (shells.length !== 1) continue;
      const maker = new oc.BRepBuilderAPI_MakeSolid();
      maker.Add(shells[0]);
      const solid = rc.cast(maker.Solid());
      return rc.measureVolume(solid) < 0 ? rc.cast(solid.wrapped.Reversed()) : solid;
    }
    return null;
  };
  // Metades de uma mesma superfície viram uma face só, se isso não mexer no volume
  const merged = (oc, solid) => {
    const before = rc.measureVolume(solid);
    try {
      const unify = new oc.ShapeUpgrade_UnifySameDomain(solid.wrapped, true, true, false);
      unify.Build();
      const out = rc.cast(unify.Shape());
      if (Math.abs(rc.measureVolume(out) - before) < before * 1e-5) return out;
    } catch (_) { /* fica como estava */ }
    return solid;
  };

  function convert(m, { angle = 30, tolerance = 0.01 } = {}) {
    if (!core.inspect(m).closed) throw new Error("a malha está aberta: use Reparar malha antes");
    const tally = {}, solids = [];
    const take = (mesh) => {
      const { solid, tally: found } = solidOf(mesh, { angle, tolerance });
      for (const [key, n] of Object.entries(found)) tally[key] = (tally[key] || 0) + n;
      return solid;
    };
    for (const body of core.bodies(m)) {
      // O contorno de fora e os vãos internos, cada um um sólido
      const { of, count: n } = core.pieces(body), parts = Array.from({ length: n }, (_, i) => core.pick(body, [...of.keys()].filter((f) => of[f] === i)));
      const outer = parts.filter((p) => core.measure(p).volume > 0), inner = parts.filter((p) => core.measure(p).volume <= 0);
      if (!outer.length) throw new Error("a malha está do avesso: use Reparar malha antes");
      let solid = take(outer[0]);
      for (const p of outer.slice(1)) solid = solid.fuse(take(p));
      for (const p of inner) solid = solid.cut(take(core.flipped(p)));
      solids.push(solid);
    }
    return { shape: solids.length === 1 ? solids[0] : rc.makeCompound(solids), tally };
  }

  // Forma do motor com uma face por plano, para o que só ele sabe fazer
  function shapeOf(m) {
    const { closed } = core.inspect(m);
    const { twin } = core.twins(m), solids = [];
    for (const body of closed ? core.bodies(m) : [m]) {
      const faces = [], { of, count: n } = core.pieces(body, core.twins(body).twin);
      for (let i = 0; i < n; i++) {
        const part = core.pick(body, [...of.keys()].filter((f) => of[f] === i));
        faces.push({ part, volume: core.measure(part).volume });
      }
      const shells = faces.map(({ part, volume }) => ({ volume, shell: sew(planar(part), Math.max(1e-6, core.diagonal(part) * 1e-7)) }));
      if (!closed) { solids.push(...shells.map((s) => s.shell)); continue; }
      const solid = ({ shell }) => {
        const oc = rc.getOC(), maker = new oc.BRepBuilderAPI_MakeSolid();
        for (const s of rc.iterTopo(shell.wrapped, "shell")) maker.Add(s);
        const out = rc.cast(maker.Solid());
        return rc.measureVolume(out) < 0 ? rc.cast(out.wrapped.Reversed()) : out;
      };
      const outer = shells.filter((s) => s.volume > 0).map(solid), inner = shells.filter((s) => s.volume <= 0).map(solid);
      let whole = outer.length ? outer.reduce((a, b) => a.fuse(b)) : inner.shift();
      for (const s of inner) whole = whole.cut(s);
      solids.push(whole);
    }
    return solids.length === 1 ? solids[0] : rc.makeCompound(solids);
  }
  // Faces planas da malha, com os furos delas
  function planar(m) {
    const { twin } = core.twins(m), { of, count: n } = core.flatGroups(m, twin, 0.05), faces = [];
    const oc = rc.getOC(), sides = Array.from({ length: n }, () => []);
    of.forEach((g, f) => { for (let k = 0; k < 3; k++) { const o = twin[f * 3 + k]; if (o < 0 || of[Math.floor(o / 3)] !== g) sides[g].push(f * 3 + k); } });
    const first = new Int32Array(n).fill(-1), sums = Array.from({ length: n }, () => [0, 0, 0]);
    of.forEach((g, f) => { if (first[g] < 0) first[g] = f; sums[g] = add(sums[g], core.normalOf(m, f)); });
    for (let g = 0; g < n; g++) {
      if (sides[g].length === 3) { faces.push(rc.makePolygon(sides[g].map((i) => core.at(m, m.t[i])))); continue; }
      const next = new Map();
      for (const i of sides[g]) { const a = m.t[i]; if (next.has(a)) next.get(a).push(m.t[core.nextSide(i)]); else next.set(a, [m.t[core.nextSide(i)]]); }
      const loops = [];
      let pinched = false;
      for (const [a, list] of next) while (list.length) { const loop = [a]; let v = list.pop(); while (v !== a && loop.length < 1e5) { loop.push(v); const l = next.get(v); if (!l?.length) { pinched = true; break; } v = l.pop(); } loops.push(loop); }
      if ([...next.values()].some((l) => l.length) || pinched || new Set(loops.flat()).size !== loops.flat().length) {
        of.forEach((q, f) => { if (q === g) faces.push(rc.makePolygon([0, 1, 2].map((k) => core.at(m, m.t[f * 3 + k])))); });
        continue;
      }
      const wire = (loop) => rc.assembleWire(loop.map((v, i) => rc.makeLine(core.at(m, v), core.at(m, loop[(i + 1) % loop.length]))));
      const rings = loops.map((loop) => ({ loop, size: Math.hypot(...core.newell(loop.map((v) => core.at(m, v)))) })).sort((a, b) => b.size - a.size);
      const maker = new oc.BRepBuilderAPI_MakeFace(new oc.gp_Pln(new oc.gp_Pnt(...core.at(m, m.t[first[g] * 3])), new oc.gp_Dir(...unit(sums[g]))), wire(rings[0].loop).wrapped, true);
      for (const r of rings.slice(1)) maker.Add(wire(r.loop).wrapped);
      if (!maker.IsDone()) throw new Error("a malha tem faces que não fecham: use Reparar malha antes");
      if (rings.length > 1) { const fix = new oc.ShapeFix_Face(maker.Face()); fix.FixOrientation(); faces.push(rc.cast(fix.Face())); } else faces.push(rc.cast(maker.Face()));
    }
    return faces;
  }

  const drawn = (mesh) => ({ ...core.display(mesh), imported: true, lost: 0 });
  // Abertas: as bordas em segmentos, para a tela marcar
  const borders = (m) => { const { twin } = core.twins(m), out = []; for (let i = 0; i < twin.length; i++) if (twin[i] < 0) out.push(...core.at(m, m.t[i]), ...core.at(m, m.t[core.nextSide(i)])); return Float32Array.from(out); };

  return {
    isMesh, meshOf, placedMesh, shapeOf,
    // Exige uma malha fechada: unir e cortar uma aberta não tem resultado certo
    async solid(f, meshes) {
      const m = await meshOf(f, meshes);
      return shapeOf(m);
    },
    async requireClosed(f, meshes) { if (isMesh(f, meshes) && !core.inspect(await meshOf(f, meshes)).closed) throw new Error(`"${f.name || "a malha"}" está aberta: use Reparar malha antes`); },
    async display(f, meshes) {
      const { mesh, report } = await resultOf(f, meshes), info = core.inspect(mesh);
      return { ...drawn(mesh), report, info };
    },
    async converted(f, meshes) {
      const made = convert(await placedMesh(f.children[0], meshes), f.params);
      remember(`faces:${keyOf(f, meshes)}`, () => made.tally);
      return made;
    },
    // Quantas faces de cada tipo a conversão achou, se ela ainda estiver à mão
    facesOf: (f, meshes) => kept.get(`faces:${keyOf(f, meshes)}`),
    async parts(f, meshes, tool) {
      return partsOf(await meshOf(f, meshes), tool).map(({ mesh, volume, center }) => {
        const { vertices, normals, triangles, edges } = core.display(mesh);
        return { volume, center, data: { vertices, normals, triangles, edges } };
      });
    },
    async info(f, meshes) {
      const m = await placedMesh({ ...f, position: [0, 0, 0], rotation: [0, 0, 0] }, meshes);
      let sum = 0;
      for (let i = 0; i < m.t.length; i++) sum += Math.hypot(...sub(core.at(m, m.t[i]), core.at(m, m.t[core.nextSide(i)])));
      return { ...core.inspect(m), edge: sum / m.t.length, size: core.diagonal(m), borders: borders(m) };
    },
    async mass(f, meshes) {
      const { volume, area, center } = core.measure(await meshOf(f, meshes));
      return { volume: Math.abs(volume), area, center };
    },
    // Um arquivo escolhido: vira STL para guardar, com o tamanho e o que há de errado nele
    async open(buffer, kind) {
      const m = kind === "obj" ? core.readOBJ(buffer) : kind === "3mf" ? await core.read3MF(buffer) : core.readSTL(buffer), [a, b] = core.bounds(m);
      return { buffer: kind === "stl" ? null : core.writeSTL(m), size: sub(b, a), info: core.inspect(m) };
    },
    stl: (list) => core.writeSTL(core.join(list)),
    miss, distanceTo,
  };
}
