// Peças padrão: parafusos, porcas, arruelas, pinos e rolamentos com as medidas da norma.
// Parafusos com cabeça nascem com a face de apoio em z = 0 e o corpo para baixo; o resto, centrado.
import * as rc from "../../../../vendor/replicad/replicad.js";
import "./standard-data.js";

const TAN30 = Math.tan(Math.PI / 6);
// Contorno [raio, altura] girado em volta de Z
const turned = (points) => {
  const pen = rc.draw(points[0]);
  points.slice(1).forEach((p) => pen.lineTo(p));
  return pen.close().sketchOnPlane("XZ").revolve();
};
// Prisma sextavado de chave `s`, de z0 a z1
const hexagon = (s, z0, z1) => {
  const r = s / Math.sqrt(3), at = (i) => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)];
  const pen = rc.draw(at(0));
  for (let i = 1; i < 6; i++) pen.lineTo(at(i));
  return pen.close().sketchOnPlane("XY", z0).extrude(z1 - z0);
};
// Quina do sextavado cortada em 30°, nas pontas pedidas
const eased = (shape, s, z0, z1, low, high) => {
  const far = s, out = (s / 2) * 0.95, drop = (far - out) * TAN30;
  const profile = [[0, z0 - (low ? 0 : 1)], [low ? out : far, z0 - (low ? 0 : 1)]];
  if (low) profile.push([far, z0 + drop]);
  if (high) profile.push([far, z1 - drop], [out, z1], [0, z1]);
  else profile.push([far, z1 + 1], [0, z1 + 1]);
  // Baixinha demais para dois chanfros: só o de cima
  return low && high && z0 + drop >= z1 - drop ? eased(shape, s, z0, z1, false, true) : shape.intersect(turned(profile));
};
// Encaixe da chave Allen: sextavado e o fundo em cone da broca
const socket = (s, top, depth) => hexagon(s, top - depth, top + 1).fuse(turned([[0, top - depth - (s / 2) * TAN30], [s / 2, top - depth], [0, top - depth]]));

// `thread(shape, m, depth, end, external)`: rosca de verdade, feita pelas mesmas contas da ferramenta Rosca
export function standard(p, thread) {
  const def = globalThis.StandardParts.KINDS[p.kind], s = globalThis.StandardParts.row(p);
  if (!s) throw new Error("medida fora da norma");
  const L = p.length;
  if (def.length && !(L >= globalThis.StandardParts.shortest(p.kind, p.size) - 1e-9)) throw new Error("o comprimento é curto demais para essa medida");
  const r = s.d / 2, c = Math.min(s.d * 0.09, (L || Infinity) / 4); // chanfro da ponta
  // Rosca de verdade: abre na ponta ainda reta, e o chanfro vem depois
  const tip = p.threaded ? 0 : c;
  const threaded = (shape, depth, z) => thread(shape, s.d, depth, -1, true).cut(turned([[r - c, z - 1], [r + 1, z - 1], [r + 1, z + c + 1], [r - c, z]]));
  if (p.kind === "capscrew") {
    const e = s.d * 0.08;
    let shape = turned([[0, -L], [r - tip, -L], ...(tip ? [[r, -L + c]] : []), [r, 0], [s.dk / 2, 0], [s.dk / 2, s.k - e], [s.dk / 2 - e, s.k], [0, s.k]]);
    shape = shape.cut(socket(s.s, s.k, s.t));
    return p.threaded ? threaded(shape, Math.min(L * 0.98, s.b), -L) : shape;
  }
  if (p.kind === "flatscrew") {
    // O comprimento conta a cabeça: o topo dela fica em z = 0
    const edge = 0.04 * s.d, wide = s.dk / 2 - edge;
    let shape = turned([[0, -L], [r - tip, -L], ...(tip ? [[r, -L + c]] : []), [r, -(wide - r) - edge], [wide, -edge], [wide, 0], [0, 0]]);
    shape = shape.cut(socket(s.s, 0, s.t));
    return p.threaded ? threaded(shape, Math.min(L - (wide - r) - edge - 0.2, s.b), -L) : shape;
  }
  if (p.kind === "hexbolt") {
    const body = turned([[0, -L], [r - tip, -L], ...(tip ? [[r, -L + c]] : []), [r, 0.01], [0, 0.01]]);
    const shape = eased(hexagon(s.s, 0, s.k), s.s, 0, s.k, false, true).fuse(body);
    return p.threaded ? threaded(shape, L * 0.96, -L) : shape;
  }
  if (p.kind === "setscrew") {
    const h = L / 2, shape = turned([[0, -h], [r - tip, -h], ...(tip ? [[r, -h + c]] : []), [r, h - c], [r - c, h], [0, h]]).cut(socket(s.s, h, Math.min(s.t, L * 0.75)));
    return p.threaded ? threaded(shape, L * 0.96, -h) : shape;
  }
  if (p.kind === "nut" || p.kind === "locknut") {
    const h = s.m / 2, collar = p.kind === "locknut" ? s.m * 0.3 : 0, top = h - collar;
    let shape = eased(hexagon(s.s, -h, top), s.s, -h, top, true, !collar);
    if (collar) shape = shape.fuse(turned([[0, top - 0.01], [s.s * 0.46, top - 0.01], [s.s * 0.46, h - collar * 0.4], [s.s * 0.46 - collar * 0.4, h], [0, h]]));
    // Boca dos dois lados um pouco mais larga que a rosca
    const w = r * 1.08, mouth = (z, way) => turned([[0, z + way], [w + way * way * 1, z + way], [w, z], [r * 0.8, z - way * (w - r * 0.8) * TAN30], [0, z - way * (w - r * 0.8) * TAN30]]);
    shape = shape.cut(mouth(-h, -1)).cut(mouth(h, 1));
    return p.threaded ? thread(shape, s.d, s.m, 1, false) : shape.cut(rc.makeCylinder(r, s.m + 2, [0, 0, -h - 1]));
  }
  if (p.kind === "washer") return rc.makeCylinder(s.d2 / 2, s.h, [0, 0, -s.h / 2]).cut(rc.makeCylinder(s.d1 / 2, s.h + 2, [0, 0, -s.h / 2 - 1]));
  if (p.kind === "dowel") { const h = L / 2; return turned([[0, -h], [r - s.c * 0.5, -h], [r, -h + s.c], [r, h - s.c], [r - s.c * 0.5, h], [0, h]]); }
  if (p.kind === "linear") {
    const h = s.L / 2, R = s.D / 2, g = R * 0.04, a = h * 0.68, w = h * 0.09;
    return turned([[r, -h], [R, -h], [R, -a - w], [R - g, -a - w], [R - g, -a], [R, -a], [R, a], [R - g, a], [R - g, a + w], [R, a + w], [R, h], [r, h]]);
  }
  // Rolamento: os dois anéis com a pista e as esferas. São corpos separados que andam juntos
  const h = s.B / 2, R = s.D / 2, mid = (r + R) / 2, ball = Math.min((R - r) * 0.3, h * 0.72), ring = (R - r) * 0.31, e = Math.min(0.3, ring / 5);
  const track = rc.drawSingleCircle(ball * 1.03).translate(mid, 0).sketchOnPlane("XZ").revolve();
  const bodies = [turned([[r, -h + e], [r + e, -h], [r + ring, -h], [r + ring, h], [r + e, h], [r, h - e]]).cut(track.clone()),
    turned([[R - ring, -h], [R - e, -h], [R, -h + e], [R, h - e], [R - e, h], [R - ring, h]]).cut(track)];
  const count = Math.max(6, Math.floor((Math.PI * 2 * mid) / (ball * 2.5)));
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    bodies.push(rc.makeSphere(ball).translate([mid * Math.cos(a), mid * Math.sin(a), 0]));
  }
  return rc.makeCompound(bodies);
}
