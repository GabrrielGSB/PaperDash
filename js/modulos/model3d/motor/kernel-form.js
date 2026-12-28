// Forma livre no motor: cada face da gaiola (subd.js) vira uma face B-spline; costuradas, fecham um
// sólido exato, que aceita uniões, cortes, acabamentos e STEP. Gaiola aberta sai como superfície.
import * as rc from "../../../../vendor/replicad/replicad.js";
import "./subd.js";
import { closed, sew } from "./kernel-surface.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Os quatro cantos, se a folha for um quadrilátero plano de lados retos; senão, nada
function flat(poles) {
  const n = poles.length - 1;
  const corners = [poles[0][0], poles[n][0], poles[n][n], poles[0][n]];
  const normal = cross(sub(corners[2], corners[0]), sub(corners[3], corners[1]));
  const size = Math.hypot(...normal);
  if (size < 1e-9) return null;
  const off = poles.some((row) => row.some((p) => Math.abs(dot(sub(p, corners[0]), normal)) / size > 1e-6));
  if (off) return null;
  const straight = (a, b, points) => {
    const along = sub(b, a), span = Math.hypot(...along);
    return span > 1e-9 && points.every((p) => Math.hypot(...cross(sub(p, a), along)) / span < 1e-6);
  };
  const sides = [poles.map((row) => row[0]), poles[n], poles.map((row) => row[n]), poles[0]];
  const ends = [[0, 1], [1, 2], [3, 2], [0, 3]];
  return sides.every((points, i) => straight(corners[ends[i][0]], corners[ends[i][1]], points)) ? corners : null;
}

function surfaceFace({ poles, m }) {
  const corners = flat(poles);
  if (corners) return rc.makePolygon(corners);
  const oc = rc.getOC();
  const size = poles.length;
  const grid = new oc.NCollection_Array2_gp_Pnt(1, size, 1, size);
  poles.forEach((row, i) => row.forEach((p, j) => {
    const point = new oc.gp_Pnt(...p);
    grid.SetValue(i + 1, j + 1, point);
    point.delete();
  }));
  // Um trecho de Bezier por unidade: nós repetidos três vezes por dentro
  const knots = new oc.NCollection_Array1_double(1, m + 1);
  const times = new oc.NCollection_Array1_int(1, m + 1);
  for (let i = 0; i <= m; i++) {
    knots.SetValue(i + 1, i);
    times.SetValue(i + 1, i === 0 || i === m ? 4 : 3);
  }
  const surface = new oc.Geom_BSplineSurface(grid, knots, knots, times, times, 3, 3, false, false);
  const maker = new oc.BRepBuilderAPI_MakeFace(surface, 1e-7);
  return rc.cast(maker.Face());
}

// A escala de cada eixo vai direto nos pontos da gaiola: a superfície continua exata
export function buildForm({ cage: source, sx = 1, sy = 1, sz = 1 }) {
  if (!source?.f?.length) throw new Error("a forma livre está vazia");
  const cage = { ...source, v: source.v.map(([x, y, z]) => [x * sx, y * sy, z * sz]) };
  const oc = rc.getOC();
  const shell = sew(globalThis.SubD.sheets(cage).map(surfaceFace), 1e-4);
  const solid = closed(shell);
  if (!solid) {
    if (globalThis.SubD.closed(cage)) throw new Error("a forma se cruza ou tem faces amassadas: desfaça o último movimento");
    return shell;
  }
  // Lados planos que continuam um no outro viram uma face só (uma caixa toda vincada tem seis)
  const unify = new oc.ShapeUpgrade_UnifySameDomain(solid.wrapped, true, true, false);
  unify.Build();
  return rc.cast(unify.Shape());
}
