/* =========================================================================
   SPICE Studio 3D — spice-3d-live.js
   O que a simulação rodando diz sobre a bancada: a tensão e a corrente de cada
   peça e de cada nó, quem passou do limite e onde escrever os valores. Sem tela.
   Em todas as funções, from é { probes, nets }: as consultas do SpiceProbe e o
   nó de cada pino ("R1:0" → nome) no circuito que está rodando.
   ========================================================================= */
import { packageOf } from "./spice-3d-packages.js";

/* Limites para uso contínuo: a, corrente em A; w, potência em W; back, tensão ao contrário, e most, tensão máxima, em V.
   1N4007, 1N4148 (corrente média), PN2222A e BC557: folhas de dados da Vishay e da onsemi. LED de 5 mm, resistores, zener de
   vidro, bateria e MB102: valores usuais. A tensão dos capacitores é a impressa no corpo. MOSFET e amp-op: sem aviso */
const LIMITS = {
  axial_carbon: { w: 0.25 }, axial_metal: { w: 0.25 }, axial_power: { w: 2 },
  led_5mm: { a: 0.03 },
  electrolytic_radial: { back: 1, most: 25 }, tantalum_dip: { back: 1, most: 25 },
  battery_9v: { a: 0.5 }, mb102_psu: { a: 0.7 }
};
// Só os modelos de fábrica, que são os que têm nome no corpo: de um modelo da pessoa não se sabe o limite
const BY_MODEL = { D_IDEAL: { a: 1 }, D1N4148: { a: 0.15 }, DZ_5V1: { w: 0.5 }, NPN_GEN: { a: 0.6, w: 0.625 }, PNP_GEN: { a: 0.1, w: 0.5 } };
const DEFAULT_MODEL = { diode: "D_IDEAL", zener: "DZ_5V1", bjt_npn: "NPN_GEN", bjt_pnp: "PNP_GEN" };
const NEAR = 0.8, NEAR_BACK = 0.3; // a partir daqui a peça está no limite; acima de 1, passou

export const limitsOf = (comp) => (DEFAULT_MODEL[comp.kind] ? BY_MODEL[comp.model || DEFAULT_MODEL[comp.kind]] : LIMITS[packageOf(comp)?.id]) || null;

/* ---------- Medidas ---------- */
// Média no trecho, pesada pelo tempo de cada ponto: um pulso curto não esquenta como uma corrente contínua
function mean(plot, wave, use = (v) => v) {
  const t = plot?.xData, n = t?.length;
  if (!wave || !n) return NaN;
  if (n === 1 || !(t[n - 1] > t[0])) return use(wave.re[n - 1]);
  let sum = 0;
  for (let i = 1; i < n; i++) sum += ((use(wave.re[i]) + use(wave.re[i - 1])) / 2) * (t[i] - t[i - 1]);
  return sum / (t[n - 1] - t[0]);
}
const last = (wave) => (wave?.re.length ? wave.re[wave.re.length - 1] : NaN);
const wave = (from, comp, mode, plot) => { const found = from?.probes?.describe({ comp }, mode, { x: 0, y: 0 }); return found && !found.reason ? found.compute(plot) : null; };
const nodeWave = (plot, net) => (net === "0" ? { re: new Float64Array(plot?.xData?.length || 0) } : net && plot?.traces?.[`v(${net.toLowerCase()})`] ? { re: plot.traces[`v(${net.toLowerCase()})`].data } : null);
/* A tensão de um pino menos a de outro. A consulta do gráfico não serve: com o primeiro no terra, ela mostra a do outro, e
   uma peça invertida pareceria certa */
function across(from, comp, plot, i = 0, k = 1) {
  const a = nodeWave(plot, from?.nets?.[`${comp.id}:${i}`]), b = nodeWave(plot, from?.nets?.[`${comp.id}:${k}`]);
  return a && b ? { re: a.re.map((v, n) => v - b.re[n]) } : null;
}

/** A tensão de um nó em relação ao terra, ou NaN. */
export const readNode = (plot, net) => (net === "0" ? 0 : last(nodeWave(plot, net)));

const PAIRS = { bjt_npn: ["Vce", "Ic", 0, 2], bjt_pnp: ["Vce", "Ic", 0, 2], mos_n: ["Vds", "Id", 0, 2], mos_p: ["Vds", "Id", 0, 2] };
/** O que mostrar de uma peça agora: [{ name, value, unit }], só com o que se mede nela. A fonte mostra a corrente que fornece. */
export function readPart(from, comp, plot) {
  if (comp.kind === "opamp_ideal") return [{ name: "saída", value: readNode(plot, from?.nets?.[`${comp.id}:2`]), unit: "V" }].filter((r) => Number.isFinite(r.value));
  const [volts, amps, i, k] = PAIRS[comp.kind] || ["", "", 0, 1], sign = comp.kind === "vsource" ? -1 : 1;
  return [{ name: volts, value: last(across(from, comp, plot, i, k)), unit: "V" }, { name: amps, value: sign * last(wave(from, comp, "i", plot)), unit: "A" }].filter((r) => Number.isFinite(r.value));
}

/* ---------- Limites ---------- */
/**
 * O pior caso de uma peça: { ratio, level: "near" | "over", what, value, limit }, ou null se está folgada.
 * what: "corrente", "potência", "invertido" ou "tensão". plot: um trecho recente, para tirar a média.
 */
export function strainOf(from, comp, plot) {
  const limit = limitsOf(comp);
  if (!limit) return null;
  const cases = [], add = (what, value, most, near = NEAR) => { if (Number.isFinite(value) && value / most > near) cases.push({ what, value, limit: most, ratio: value / most, level: value > most ? "over" : "near" }); };
  if (limit.a) add("corrente", mean(plot, wave(from, comp, "i", plot), Math.abs), limit.a);
  if (limit.w) add("potência", mean(plot, wave(from, comp, "p", plot), Math.abs), limit.w);
  if (limit.back) {
    const volts = mean(plot, across(from, comp, plot));
    add("invertido", -volts, limit.back, NEAR_BACK);
    add("tensão", volts, limit.most);
  }
  return cases.reduce((a, b) => (!a || b.ratio > a.ratio ? b : a), null);
}

/** A frase da barra de estado, para quem passou do limite. format(valor, unidade) escreve o número. */
export function strainText(comp, { what, value, limit }, format) {
  const { id, kind } = comp;
  if (what === "invertido") return `${id} está invertido. Ligue o + no lado de maior tensão.`;
  if (what === "tensão") return `${id}: ${format(value, "V")}, acima dos ${format(limit, "V")} que ele suporta.`;
  if (kind === "vsource") return `${id}: ${format(value, "A")}. A fonte de verdade não passa de ${format(limit, "A")}.`;
  if (what === "potência") {
    if (kind !== "resistor") return `${id}: ${format(value, "W")}, acima do limite de ${format(limit, "W")}.`;
    return limit < 1 ? `${id}: ${format(value, "W")}, acima de 1/4 W. Use um resistor de 2 W ou um valor maior.` : `${id}: ${format(value, "W")}, acima de ${format(limit, "W")}. Use um valor maior.`;
  }
  return `${id}: ${format(value, "A")}, acima do limite de ${format(limit, "A")}.${kind === "led" ? " Aumente o resistor em série." : ""}`;
}

/**
 * Quem está com a marca, sem piscar na fronteira: ela aparece na segunda leitura seguida e some um segundo depois de a peça
 * ficar abaixo de 95% do nível. update(medidas, agora) recebe e devolve Map id → strain; agora em ms.
 */
export function createStrainWatch() {
  const seen = new Map(); // id → { count, shown, since }
  return {
    update(strains, now) {
      const out = new Map();
      for (const id of new Set([...seen.keys(), ...strains.keys()])) {
        const s = strains.get(id), was = seen.get(id) || { count: 0, shown: null, since: 0 };
        was.count = s ? was.count + 1 : 0;
        // Voltou de "passou" para "no limite" por um triz: continua como passou
        const down = was.shown?.level === "over" && s?.level === "near" && s.ratio > 0.95;
        if (s && !down && (was.shown || was.count >= 2) && (s.level === "over" || was.shown?.level !== "over")) { was.shown = s; was.since = now; }
        else if (down) was.since = now;
        else if (was.shown && now - was.since >= 1000) { was.shown = s && was.count >= 2 ? s : null; was.since = now; }
        if (was.shown) out.set(id, was.shown);
        if (was.shown || was.count) seen.set(id, was); else seen.delete(id);
      }
      return out;
    },
    clear: () => seen.clear()
  };
}

/* ---------- Onde escrever as tensões ---------- */
/**
 * Um lugar por nó, fora o terra: [{ net, hole, rail, rank }], o mais importante primeiro. hole: a ponta esquerda do trilho, ou o
 * furo da borda da coluna que tem mais terminais. holeNets: "c12_a" → nó. selected: o id da peça escolhida.
 */
export function nodeSpots(scene, board, holeNets, selected = null) {
  const pins = new Map(), nodes = new Map(), first = new Map();
  const count = (hole) => { const strip = board.hole(hole)?.net; if (strip) pins.set(strip, (pins.get(strip) || 0) + 1); };
  for (const c of scene.components) for (const h of Object.values(c.pinHoles || {})) {
    count(h);
    const net = holeNets[h], rank = c.id === selected ? 0 : c.kind === "vsource" ? 2 : c.kind === "led" ? 3 : 4;
    if (net) first.set(net, Math.min(first.get(net) ?? 4, rank));
  }
  for (const j of scene.jumpers) { count(j.from); count(j.to); }
  for (const [strip, holes] of board.nets) {
    const net = holeNets[holes[0].id];
    if (!net || net === "0" || !pins.has(strip)) continue;
    const rail = /_(pos|neg)/.test(strip), spot = { net, rail, pins: pins.get(strip), hole: rail ? holes[0] : holes[0].z < 0 ? holes[0] : holes[holes.length - 1] }, old = nodes.get(net);
    if (!old || (spot.rail && !old.rail) || (spot.rail === old.rail && (spot.pins > old.pins || (spot.pins === old.pins && spot.hole.x < old.hole.x)))) nodes.set(net, spot);
  }
  return [...nodes.values()].map((s) => ({ net: s.net, hole: s.hole, rail: s.rail, rank: first.get(s.net) === 0 ? 0 : s.rail ? 1 : first.get(s.net) ?? 4 })).sort((a, b) => a.rank - b.rank || a.hole.x - b.hole.x);
}

/**
 * Quais etiquetas cabem, na ordem de importância: a que encostaria em outra sobe um andar; se ainda encosta, some.
 * boxes: [{ x, y, w, h }] com o centro de cada uma; taken: lugares já ocupados por outra coisa. Devolve, para cada, quanto subir em px, ou null.
 */
export function stackLabels(boxes, most, taken = [], gap = 4, step = 18) {
  const placed = [...taken];
  return boxes.map((b) => {
    if (placed.length - taken.length >= most) return null;
    for (const lift of [0, step]) {
      const box = { ...b, y: b.y - lift };
      if (placed.every((p) => Math.abs(p.x - box.x) >= (p.w + box.w) / 2 + gap || Math.abs(p.y - box.y) >= (p.h + box.h) / 2 + gap)) { placed.push(box); return lift; }
    }
    return null;
  });
}
