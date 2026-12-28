// Escala com fator diferente em cada eixo. O motor só amplia por igual, então a forma é refeita face a face:
// planas pelas bordas esticadas, curvas por uma superfície ajustada sobre os pontos esticados. O volume é
// conferido; se não bater (face curva com recorte), a forma é refeita em triângulos.
import * as rc from "../../../../vendor/replicad/replicad.js";

const solidsOf = (shape) => [...rc.iterTopo(shape.wrapped, "solid")].map((s) => rc.cast(s));
const facesOf = (shape) => [...rc.iterTopo(shape.wrapped, "face")].map((f) => rc.cast(f));

function sew(faces, tolerance) {
  const oc = rc.getOC();
  const sewing = new oc.BRepBuilderAPI_Sewing(tolerance, true, true, true, false);
  for (const face of faces) sewing.Add(face.wrapped);
  sewing.Perform(new oc.Message_ProgressRange());
  return sewing.SewedShape();
}

// Volume com a integração que segue os trechos da superfície: a comum erra nas superfícies ajustadas
export function volumeOf(shape) {
  const oc = rc.getOC();
  const properties = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(shape.wrapped, properties, 1e-6, false, true, false, false, false);
  return Math.abs(properties.Mass());
}

// Uma face que se fecha sozinha (esfera, toro) sai da costura sem casca: ela é posta numa
function shellAround(faces) {
  const oc = rc.getOC();
  const builder = new oc.TopoDS_Builder();
  const shell = new oc.TopoDS_Shell();
  builder.MakeShell(shell);
  for (const face of faces) builder.Add(shell, face.wrapped);
  return shell;
}

// Uma casca fechada vira sólido (com o lado de fora para fora)
function solidFrom(shell) {
  const oc = rc.getOC();
  // O ShapeFix também acerta o lado das faces que entraram viradas
  return rc.cast(new oc.ShapeFix_Solid().SolidFromShell(shell));
}

// Borda esticada: a reta continua reta; a curva é ajustada sobre os pontos dela
function stretchedEdge(edge, move) {
  if (edge.geomType === "LINE") return rc.makeLine(move(edge.pointAt(0).toTuple()), move(edge.pointAt(1).toTuple()));
  const points = Array.from({ length: 49 }, (_, i) => move(edge.pointAt(i / 48).toTuple()));
  return rc.makeBSplineApproximation(points, { tolerance: 1e-6, degMax: 6 });
}

// Arestas em fila, cada uma encostando na anterior: fora de ordem o motor descarta a que chega solta
function chained(edges) {
  const rest = edges.map((edge) => ({ edge, ends: [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()] }));
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
  const out = rest.splice(0, 1);
  while (rest.length) {
    const free = out.flatMap((e) => e.ends);
    const next = rest.findIndex((e) => e.ends.some((p) => free.some((q) => near(p, q))));
    if (next < 0) break;
    out.push(...rest.splice(next, 1));
  }
  return [...out, ...rest].map((e) => e.edge);
}

function planarFace(face, move) {
  const wire = (w) => rc.assembleWire(chained(w.edges).map((edge) => stretchedEdge(edge, move)));
  // O replicad consome a face ao pedir os contornos: vai sempre uma cópia
  const holes = face.clone().innerWires().map(wire);
  const outer = rc.makeFace(wire(face.clone().outerWire()));
  const built = holes.length ? rc.addHolesInFace(outer, holes) : outer;
  // O lado de fora da face continua o mesmo (a normal de um plano esticado é n / fator)
  const before = face.normalAt().toTuple(), origin = move([0, 0, 0]), one = move([1, 1, 1]);
  const expected = before.map((v, i) => v / (one[i] - origin[i]));
  const normal = built.normalAt().toTuple();
  return normal.reduce((sum, v, i) => sum + v * expected[i], 0) < 0 ? rc.cast(built.wrapped.Reversed()) : built;
}

// Face que é a superfície inteira (esfera, toro…): esticam-se os pontos de controle dela, sem aproximação
function wholeSurface(face, move) {
  const oc = rc.getOC();
  const handle = oc.BRep_Tool.Surface(face.wrapped);
  const whole = rc.cast(new oc.BRepBuilderAPI_MakeFace(handle, 1e-6).Face());
  const area = rc.measureArea(face);
  if (Math.abs(rc.measureArea(whole) - area) > area * 1e-6 + 1e-6) return null;
  const converted = oc.GeomConvert.SurfaceToBSplineSurface(handle);
  const surface = converted.get ? converted.get() : converted;
  for (let i = 1; i <= surface.NbUPoles(); i++) {
    for (let j = 1; j <= surface.NbVPoles(); j++) {
      const p = surface.Pole(i, j);
      surface.SetPole(i, j, new oc.gp_Pnt(...move([p.X(), p.Y(), p.Z()])));
    }
  }
  return rc.cast(new oc.BRepBuilderAPI_MakeFace(converted, 1e-6).Face());
}

// Senão, uma superfície ajustada sobre pontos da face já esticados
function curvedFace(face, move) {
  const oc = rc.getOC();
  try {
    const exact = wholeSurface(face, move);
    if (exact) return exact;
  } catch (_) { /* sem forma exata (cilindro e cone são infinitos): ajusta */ }
  const [nu, nv] = [61, 41];
  const grid = new oc.NCollection_Array2_gp_Pnt(1, nu, 1, nv);
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const p = move(face.pointOnSurface(i / (nu - 1), j / (nv - 1)).toTuple());
      grid.SetValue(i + 1, j + 1, new oc.gp_Pnt(...p));
    }
  }
  // Grau 3: acima disso o ajuste ondula entre os pontos
  const fit = new oc.GeomAPI_PointsToBSplineSurface(grid, 3, 3, oc.GeomAbs_Shape.GeomAbs_C2, 1e-4);
  return rc.cast(new oc.BRepBuilderAPI_MakeFace(fit.Surface(), 1e-6).Face());
}

// Cópia em triângulos: serve para qualquer forma, mas as curvas ficam facetadas
function faceted(shape, move, solid) {
  const { vertices, triangles } = shape.mesh({ tolerance: 0.02, angularTolerance: 0.1 });
  const at = (i) => move([vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]]);
  const faces = [];
  for (let i = 0; i < triangles.length; i += 3) {
    try { faces.push(rc.makePolygon([at(triangles[i]), at(triangles[i + 1]), at(triangles[i + 2])])); } catch (_) { /* triângulo sem área */ }
  }
  const oc = rc.getOC();
  const unify = new oc.ShapeUpgrade_UnifySameDomain(sew(faces, 1e-4), true, true, false);
  unify.Build();
  if (!solid) return rc.cast(unify.Shape());
  const shells = [...rc.iterTopo(unify.Shape(), "shell")];
  const solids = shells.map(solidFrom);
  return solids.length === 1 ? solids[0] : rc.makeCompound(solids);
}

// Um corpo (ou uma superfície, sem `solid`) esticado em torno da origem
function body(shape, factors, move, solid) {
  const goal = solid ? rc.measureVolume(shape) * factors[0] * factors[1] * factors[2] : 0;
  try {
    const faces = facesOf(shape).map((face) => (face.geomType === "PLANE" ? planarFace(face, move) : curvedFace(face, move)));
    const size = Math.hypot(...shape.boundingBox.bounds[1].map((v, i) => v - shape.boundingBox.bounds[0][i])) * Math.max(...factors);
    const sewn = sew(faces, Math.max(1e-4, size * 2e-5));
    if (!solid) return rc.cast(sewn);
    const shells = [...rc.iterTopo(sewn, "shell")];
    const solids = (shells.length ? shells : [shellAround(faces)]).map(solidFrom);
    const result = solids.length === 1 ? solids[0] : rc.makeCompound(solids);
    if (Math.abs(volumeOf(result) - goal) < goal * 0.001 + 1e-3) return result;
  } catch (_) { /* cai nos triângulos */ }
  return faceted(shape, move, solid);
}

export function stretch(shape, factors) {
  const move = (p) => p.map((v, i) => v * factors[i]);
  const solids = solidsOf(shape);
  if (!solids.length) return body(shape, factors, move, false);
  // Cada corpo à parte (componentes): um sólido não se costura no outro
  const done = solids.map((s) => body(s, factors, move, true));
  return done.length === 1 ? done[0] : rc.makeCompound(done);
}
