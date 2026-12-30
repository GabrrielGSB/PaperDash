/* =========================================================================
   SPICE Studio 3D — spice-3d-layout.js
   O que a bancada oferece e como arruma: as peças da gaveta, a cor e a forma
   de cada jumper e o lugar da bateria. Sem tela.
   ========================================================================= */
import { PITCH } from "./spice-breadboard-model.js";
import { packageOf } from "./spice-3d-packages.js";
import { segmentGap } from "./spice-3d-fit.js";

/* As peças da gaveta: nome, outras palavras que a busca aceita e a peça que nasce dela. print: o que vai escrito no
   corpo quando o modelo do circuito é um genérico */
export const CATALOG = [
  ["Passivos", [
    ["Resistor", "res", { kind: "resistor", package: "axial_carbon", value: "470" }],
    ["Resistor de precisão", "res metalico 1%", { kind: "resistor", package: "axial_metal", value: "10k" }],
    ["Resistor 2 W", "res potencia", { kind: "resistor", package: "axial_power", value: "100" }],
    ["Capacitor eletrolítico", "cap", { kind: "capacitor", package: "electrolytic_radial", value: "100u" }],
    ["Capacitor cerâmico", "cap disco", { kind: "capacitor", package: "ceramic_disc", value: "100n" }],
    ["Capacitor de filme", "cap poliester", { kind: "capacitor", package: "film_box", value: "470n" }],
    ["Capacitor de tântalo", "cap", { kind: "capacitor", package: "tantalum_dip", value: "10u" }],
    ["Indutor toroidal", "bobina toroide", { kind: "inductor", package: "toroid_vertical", value: "100u" }],
    ["Indutor axial", "bobina", { kind: "inductor", package: "inductor_axial", value: "10u" }]
  ]],
  ["Semicondutores", [
    ["LED", "luz", { kind: "led", package: "led_5mm", model: "LED_GEN", color: "#ef4444" }],
    ["Diodo 1N4007", "retificador", { kind: "diode", package: "DO-41", model: "D_IDEAL" }],
    ["Diodo 1N4148", "sinal", { kind: "diode", package: "DO-35", model: "D1N4148" }],
    ["Zener", "diodo 5v1", { kind: "zener", package: "DO-35", model: "DZ_5V1" }],
    ["Transistor NPN", "bjt bipolar 2n2222", { kind: "bjt_npn", package: "TO-92", model: "NPN_GEN" }],
    ["Transistor PNP", "bjt bipolar bc557", { kind: "bjt_pnp", package: "TO-92", model: "PNP_GEN" }],
    ["MOSFET N", "transistor irf540", { kind: "mos_n", package: "TO-220", model: "NMOS_GEN" }],
    ["MOSFET P", "transistor irf9540", { kind: "mos_p", package: "TO-220", model: "PMOS_GEN" }]
  ]],
  ["CIs e chaves", [
    ["Amplificador operacional", "amp-op ampop 741 ci", { kind: "opamp_ideal", package: "DIP-8", subckt: "PD_OPAMP_IDEAL" }],
    ["Botão", "chave tactil push", { kind: "sw_man", package: "tactile_6x6", closed: false }]
  ]],
  ["Fontes", [
    ["Bateria 9 V", "pilha fonte", { kind: "vsource", package: "battery_9v", value: "DC 9" }],
    ["Fonte MB102", "alimentacao 5v", { kind: "vsource", package: "mb102_psu", value: "DC 5" }]
  ]]
].flatMap(([category, items]) => items.map(([name, words, comp]) => ({ category, name, words, comp })));

const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** As peças que têm todas as palavras da busca no nome, na categoria ou nos apelidos. */
export const searchCatalog = (text) => {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return CATALOG.filter((it) => { const hay = plain(`${it.name} ${it.category} ${it.words}`); return words.every((w) => hay.includes(w)); });
};

// O nome impresso no corpo, quando o modelo é o genérico do programa
const PRINTED = { D_IDEAL: "1N4007", D1N4148: "1N4148", NPN_GEN: "2N2222", PNP_GEN: "BC557", NMOS_GEN: "IRF540", PMOS_GEN: "IRF9540", DZ_5V1: "5V1" };
/** O que passar a createComponent3D para desenhar a peça. */
export const drawingOf = (comp) => ({ ...comp, package: packageOf(comp)?.id ?? comp.package, model: PRINTED[comp.model] || comp.model });

/* ---------- Jumpers ---------- */
const RAIL_PLUS = "#dc2626", RAIL_MINUS = "#1f2937";
const WHEEL = ["#eab308", "#16a34a", "#2563eb", "#ea580c", "#9333ea", "#92400e"]; // vizinhos de cor diferente são mais fáceis de seguir

/** A cor de um fio novo: vermelho no trilho +, preto no −, e um rodízio nos outros. */
export function jumperColor(from, to, jumpers = []) {
  const ends = `${from} ${to}`;
  if (/_pos_/.test(ends)) return RAIL_PLUS;
  if (/_neg_/.test(ends)) return RAIL_MINUS;
  return WHEEL[jumpers.filter((j) => WHEEL.includes(j.color)).length % WHEEL.length];
}

/**
 * A forma de cada jumper: Map id → "flat" ou "arch". A escolhida no menu (variant) fica; sem escolha, vai rente quando os
 * furos estão na mesma fileira ou coluna, a até 10 passos, e não há corpo de peça nem outro fio rente no caminho.
 */
export function jumperForms(scene, board) {
  const forms = new Map(), flat = [];
  const bodies = scene.components.filter((c) => packageOf(c) && packageOf(c).id !== "battery_9v").map((c) => {
    const holes = Object.values(c.pinHoles).map((id) => board.hole(id)).filter(Boolean), xs = holes.map((h) => h.x), zs = holes.map((h) => h.z);
    return holes.length ? { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } : null;
  }).filter(Boolean);
  const hits = ([a, b], { x0, x1, z0, z1 }) => Math.max(Math.min(a.x, b.x), x0 - 1.2) <= Math.min(Math.max(a.x, b.x), x1 + 1.2) && Math.max(Math.min(a.z, b.z), z0 - 1.2) <= Math.min(Math.max(a.z, b.z), z1 + 1.2);
  for (const j of scene.jumpers) {
    const a = board.hole(j.from), b = board.hole(j.to);
    let form = "arch";
    if (a && b) {
      const straight = Math.abs(a.x - b.x) < 0.01 || Math.abs(a.z - b.z) < 0.01, near = Math.hypot(a.x - b.x, a.z - b.z) <= 10 * PITCH + 0.01;
      if (straight && near && !bodies.some((r) => hits([a, b], r)) && !flat.some((s) => segmentGap(s, [a, b]) < 1.3)) form = "flat";
    }
    if (j.variant === "flat" || j.variant === "arch") form = j.variant;
    if (form === "flat" && a && b) flat.push([a, b]);
    forms.set(j.id, form);
  }
  return forms;
}

// Dois segmentos se cruzam no meio, vistos de cima?
const crosses = ([a, b], [c, d]) => {
  const side = (o, p, q) => (p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x);
  return side(a, b, c) * side(a, b, d) < -1e-6 && side(c, d, a) * side(c, d, b) < -1e-6;
};
/** Quanto cada arco sobe, em mm, para passar por cima dos mais antigos que cruza: Map id → 0 a 6. */
export function archLifts(scene, board, forms) {
  const lifts = new Map(), older = [];
  for (const j of scene.jumpers) {
    const a = board.hole(j.from), b = board.hole(j.to);
    if (!a || !b || forms.get(j.id) !== "arch") continue;
    lifts.set(j.id, Math.min(6, older.filter((o) => crosses(o, [a, b])).length * 1.5));
    older.push([a, b]);
  }
  return lifts;
}
/** A altura de um arco de fábrica, a mesma de createJumper3D. */
export const archHeight = (a, b) => Math.min(22, Math.max(6.5, Math.hypot(a.x - b.x, a.z - b.z) * 0.32 + 4));

/* ---------- Bateria ---------- */
export const BENCH = -8.5; // o tampo, onde a bateria se apoia
const CLIP = 29.8, BODY_Z = 14, GAP = 22, REACH = 180, STEP = 32;

/** Onde a bateria fica. slot: a ordem em que chegou; at: onde a pessoa a pôs. O lado dos fios fica sempre virado para a placa. */
export function batteryPose(comp, board) {
  const slot = comp.slot || 0, right = slot % 4 > 1;
  const x = comp.at?.x ?? (right ? 1 : -1) * (board.width / 2 + GAP + CLIP), z = comp.at?.z ?? -BODY_Z + (slot % 2) * STEP;
  return { x, z, y: BENCH, turn: x > 0 ? Math.PI / 2 : -Math.PI / 2 };
}
/** Um lugar permitido perto de `p`: fora da placa, com o clipe e os fios. */
export function batterySpot(p, board) {
  const edge = board.width / 2 + CLIP + 6, x = Math.abs(p.x) < edge ? (p.x > 0 ? edge : -edge) : p.x;
  return { x: Math.max(-300, Math.min(300, x)), z: Math.max(-150, Math.min(150, p.z)) };
}
/** De onde sai o fio: sign é "+" ou "-". */
export function batteryExit(comp, board, sign) {
  const { x, z } = batteryPose(comp, board), to = x > 0 ? -1 : 1;
  return { x: x + to * CLIP, y: BENCH + 8.75, z: z + (sign === "+" ? -1.3 : 1.3) * to };
}
export const batteryReaches = (comp, board, sign, hole) => { const e = batteryExit(comp, board, sign); return Math.hypot(hole.x - e.x, hole.z - e.z) <= REACH; };
/** A vaga da próxima bateria. */
export function freeSlot(components) {
  const used = new Set(components.filter((c) => packageOf(c)?.id === "battery_9v" && !c.at).map((c) => c.slot || 0));
  let slot = 0;
  while (used.has(slot)) slot++;
  return slot;
}
/** O caminho do fio, em pontos: sai do clipe, encosta na bancada, sobe na borda, passa por cima da placa e desce no furo. */
export function batteryWire(comp, board, sign, hole) {
  const e = batteryExit(comp, board, sign), to = Math.sign(-e.x) || 1, edge = -to * (board.width / 2), room = Math.abs(edge - e.x), floor = BENCH + 0.7;
  return [[e.x, e.y, e.z], [e.x + to * 3, e.y, e.z], [e.x + to * Math.min(9, room * 0.45), floor, e.z], [edge - to * Math.min(6, room * 0.3), floor, e.z], [edge + to * 1.5, 6, e.z + (hole.z - e.z) * 0.12], [hole.x, 6, hole.z], [hole.x, 3, hole.z]];
}
