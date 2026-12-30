/* =========================================================================
   SPICE Studio 3D — spice-3d-fit.js
   Dos furos escolhidos para a peça no lugar: posição, giro e a forma das
   pernas (vão, em pé ou deitada), ou o motivo de não caber. Sem tela.
   ========================================================================= */
import { parseSpiceValue } from "../../../componentes/eletronica-3d/textures.js";
import { PITCH } from "./spice-breadboard-model.js";
import { packageOf } from "./spice-3d-packages.js";

const TOLERANCE = 0.05; // mm: o quanto um pino pode errar o centro do furo
const FAR = "Longe demais para as pernas desta peça.", NEAR = (n) => `Perto demais: esta peça precisa de ${n} ${n === 1 ? "furo" : "furos"} de distância.`;

/* O vão de cada peça de duas pernas, em passos: de `min` a `max`. Peças axiais ficam deitadas a partir de `lying`
   e em pé abaixo disso. O valor muda o tamanho do corpo do eletrolítico e do indutor */
const SPANS = {
  axial_carbon: { min: 1, lying: 3, max: 10 },
  axial_metal: { min: 1, lying: 3, max: 10 },
  axial_power: { min: 2, lying: 6, max: 12 },
  "DO-41": { min: 1, lying: 3, max: 10 },
  "DO-35": { min: 1, lying: 2, max: 10 },
  inductor_axial: (value) => ({ min: 1, lying: parseSpiceValue(value || "100u", 1e-5) >= 100e-6 ? 5 : 4, max: 10 }),
  led_5mm: { min: 1, max: 6 },
  ceramic_disc: { min: 1, max: 6 },
  tantalum_dip: { min: 1, max: 5 },
  electrolytic_radial: (value) => (parseSpiceValue(value || "1u", 1e-6) >= 470e-6 ? { min: 2, max: 5 } : { min: 1, max: 4 }),
  film_box: { min: 2, max: 4 },
  toroid_vertical: { min: 2, max: 2 }
};
/** As pernas desta peça dobram, uma de cada vez? */
export const hasSoftLegs = (comp) => { const id = packageOf(comp)?.id; return id === "TO-92" || id === "battery_9v" || (id in SPANS && id !== "toroid_vertical"); };
const LEG_MAX = PITCH * 2.5, LEG_GAP = 0.8; // TO-92: até onde vai cada perna, e a folga entre duas

const no = (text) => ({ ok: false, text });
// O giro que leva o eixo +x da peça até a direção (dx, dz)
const turnTo = (dx, dz) => Math.atan2(-dz, dx);
/** Um ponto da peça { x, z }, girado e levado ao lugar. */
export const toBoard = (p, { x, z, turn }) => ({ x: x + p.x * Math.cos(turn) + p.z * Math.sin(turn), z: z - p.x * Math.sin(turn) + p.z * Math.cos(turn) });
const toPart = (p, { x, z, turn }) => toBoard({ x: p.x - x, z: p.z - z }, { x: 0, z: 0, turn: -turn });

// A menor distância entre dois segmentos, vistos de cima
export function segmentGap([a, b], [c, d]) {
  const cross = (o, p, q) => (p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x);
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
  const toLine = (p, s, e) => {
    const dx = e.x - s.x, dz = e.z - s.z, len = dx * dx + dz * dz, t = len ? Math.min(1, Math.max(0, ((p.x - s.x) * dx + (p.z - s.z) * dz) / len)) : 0;
    return Math.hypot(p.x - s.x - t * dx, p.z - s.z - t * dz);
  };
  return Math.min(toLine(a, c, d), toLine(b, c, d), toLine(c, a, b), toLine(d, a, b));
}

function fitTwo(pack, comp, [a, b]) {
  const spans = SPANS[pack.id], { min, max, lying } = typeof spans === "function" ? spans(comp.value) : spans;
  const span = Math.hypot(b.x - a.x, b.z - a.z) / PITCH, slack = TOLERANCE / PITCH;
  if (span < min - slack) return no(NEAR(min));
  if (span > max + slack) return no(FAR);
  const build = { span };
  if (lying && span < lying - slack) build.standing = true;
  return { ok: true, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, turn: turnTo(b.x - a.x, b.z - a.z), build };
}

function fitTO92(holes) {
  const mean = (k) => (holes[0][k] + holes[1][k] + holes[2][k]) / 3, first = holes[0], last = holes[2];
  const place = { x: mean("x"), z: mean("z"), turn: turnTo(last.x - first.x, last.z - first.z) };
  const legs = holes.map((h) => toPart(h, place)), paths = legs.map((leg, i) => [{ x: (i - 1) * (PITCH / 2), z: 0 }, leg]);
  if (paths.some(([from, to]) => Math.hypot(to.x - from.x, to.z - from.z) > LEG_MAX + TOLERANCE)) return no(FAR);
  if ([[0, 1], [1, 2], [0, 2]].some(([i, j]) => segmentGap(paths[i], paths[j]) < LEG_GAP)) return no("As pernas ficariam cruzadas.");
  // Os três em linha, um ao lado do outro: as pernas de fábrica
  const usual = legs.every((leg, i) => Math.hypot(leg.x - (i - 1) * PITCH, leg.z) < TOLERANCE);
  return { ok: true, ...place, build: usual ? {} : { legs } };
}

// Peça de pinos duros: gira e anda, mas não deforma. Todos os pinos precisam cair no centro do furo
function fitRigid(pack, drawn, holes) {
  const [a, b] = drawn, [p, q] = holes, turn = turnTo(q.x - p.x, q.z - p.z) - turnTo(b.x - a.x, b.z - a.z);
  const at = toBoard(a, { x: 0, z: 0, turn }), place = { x: p.x - at.x, z: p.z - at.z, turn };
  const fits = drawn.every((pin, i) => { const s = toBoard(pin, place); return Math.hypot(s.x - holes[i].x, s.z - holes[i].z) < TOLERANCE; });
  return fits ? { ok: true, ...place, build: {} } : no(pack.id === "TO-220" ? "Esta peça só encaixa em três furos seguidos." : "Os pinos desta peça não batem com esses furos.");
}

/**
 * fitPart(comp, holes, drawn)
 * holes: { terminal: { x, z } }, o ponto de cada terminal na placa. drawn: userData.pins da peça desenhada, só para as de pinos duros.
 * Devolve { ok: true, x, z, turn, build }: onde pôr a peça, o giro (rotation.y) e o que passar a createComponent3D; ou { ok: false, text }.
 */
export function fitPart(comp, holes, drawn = []) {
  const pack = packageOf(comp);
  if (!pack) return no("Esta peça ainda não encaixa na bancada 3D.");
  const names = pack.terminals, points = names.map((t) => holes[t]);
  if (points.some((p) => !p)) return no("Falta o furo de um terminal.");
  let fit;
  if (SPANS[pack.id]) fit = fitTwo(pack, comp, points);
  else if (pack.id === "TO-92") fit = fitTO92(points);
  else {
    const pins = names.map((t) => drawn.find((p) => p.name === t));
    fit = pins.length > 1 && pins.every(Boolean) ? fitRigid(pack, pins, points) : no("Esta peça se liga por fios, não por encaixe.");
  }
  // O encapsulamento vai junto: sem ele, o desenho escolheria o corpo pelo valor
  if (fit.ok) fit.build.package = pack.id;
  return fit;
}
