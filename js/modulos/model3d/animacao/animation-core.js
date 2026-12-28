/* Motor da animação, sem tela: quanto vale cada faixa no instante t e onde cada peça fica. Nunca muda o modelo.
   Uma animação: { id, name, seconds, fps, loop, tracks, marks, notes }. marks: [{ id, t, name }]; notes: legendas e setas, ver
   animation-tools.js. Uma faixa: { id, target, keys } ou { id, target, expr }.
   - target: { kind: "part", id, key: "position" | "rotation" | "visible" | "opacity" | "color" }, { kind: "joint", id, key: chave de KEYS },
     { kind: "param", name }, { kind: "explode" } ou { kind: "camera" };
   - stagger, só em "explode": as peças saem uma de cada vez, da mais distante à mais perto;
   - keys: [{ t, v, ease }], em ordem; ease diz como o valor vai deste quadro até o próximo;
   - expr: fórmula com o tempo `t`, em segundos, só para um número;
   - pieces: [{ expr }], só em "param": uma fórmula por intervalo, com os tempos de animation.times: [{ name, from, to }], contados a
     partir de animation.base. Vêm das animações antigas (convertMotion).
   Tempo em segundos, distâncias em mm e ângulos em graus. */
import * as THREE from "../../../../vendor/three/three.module.js";
import { chain, drivenKeys, drivenParts, KEYS, limited, round, solve, sweeps, TYPES } from "../montagem/joints-solve.js";

const RAD = THREE.MathUtils.degToRad, DEG = THREE.MathUtils.radToDeg;
const PART_KEYS = ["position", "rotation", "visible", "opacity", "color"];

/* ---------------- suavização ---------------- */
// Curva de Bézier de (0,0) a (1,1), como a do CSS
function bezier([x1, y1, x2, y2], x) {
  const at = (a, b, s) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3;
  let low = 0, high = 1;
  for (let i = 0; i < 40; i++) { const s = (low + high) / 2; if (at(x1, x2, s) < x) low = s; else high = s; }
  return at(y1, y2, (low + high) / 2);
}
export const EASES = {
  linear: { label: "Constante", at: (x) => x },
  smooth: { label: "Suave", at: (x) => x * x * (3 - 2 * x) },
  in: { label: "Acelera", at: (x) => x * x },
  out: { label: "Freia", at: (x) => x * (2 - x) },
  flow: { label: "Contínua", at: (x) => x }, // passa pelos quadros sem parar neles (ver `through`)
  hold: { label: "Degrau", at: (x) => (x < 1 ? 0 : 1) },
};
const isCurve = (e) => Array.isArray(e) && e.length === 4 && e.every(Number.isFinite) && e[0] >= 0 && e[0] <= 1 && e[2] >= 0 && e[2] <= 1;
export function ease(kind, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return isCurve(kind) ? bezier(kind, x) : (Object.hasOwn(EASES, kind) ? EASES[kind] : EASES.smooth).at(x);
}

/* ---------------- valores entre dois quadros ---------------- */
const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(RAD)));
const HEX = /^#[0-9a-f]{6}$/i;
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a, b, x) {
  if (typeof a === "number" && typeof b === "number") return a + (b - a) * x;
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((v, i) => mix(v, b[i], x));
  if (HEX.test(a) && HEX.test(b)) { const to = channels(b); return `#${channels(a).map((v, i) => Math.round(mix(v, to[i], x)).toString(16).padStart(2, "0")).join("")}`; }
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) return Object.fromEntries(Object.keys(a).map((k) => [k, k in b ? mix(a[k], b[k], x) : a[k]]));
  return a; // sem meio-termo (ligado ou desligado): vale o primeiro até o próximo quadro
}
// Pelo caminho mais curto; com `turns` na faixa, os graus contam as voltas
function turn(a, b, x) {
  const e = new THREE.Euler().setFromQuaternion(quat(a).slerp(quat(b), x));
  return [e.x, e.y, e.z].map(DEG);
}

/* Câmera: gira em volta do alvo (azimute e altura, pelo lado mais curto), em vez de cortar caminho por dentro da peça */
const orbit = (c, near) => {
  const d = c.position.map((v, i) => v - c.target[i]), long = Math.hypot(...d) || 1, side = Math.hypot(d[0], d[1]);
  let around = side < long * 1e-4 && near ? near[3] : Math.atan2(d[1], d[0]);
  if (near) around = near[3] + ((((around - near[3]) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return [...c.target, around, Math.atan2(d[2], side), Math.log(long), c.fov || 45];
};
const fromOrbit = ([x, y, z, around, up, long, fov]) => {
  const r = Math.exp(long), side = Math.cos(up) * r;
  return { position: [x + Math.cos(around) * side, y + Math.sin(around) * side, z + Math.sin(up) * r], target: [x, y, z], fov };
};
/* Movimento contínuo: uma curva que passa por todos os quadros com a velocidade dada pelos vizinhos, e só para nas pontas.
   `last` e `next` são os quadros de fora do trecho, ou undefined */
const isNumbers = (v) => (Array.isArray(v) ? v.every((n) => typeof n === "number") : typeof v === "number");
function through(last, a, b, next, x) {
  const dt = b.t - a.t, list = (v) => [v].flat(), [p, q] = [list(a.v), list(b.v)];
  const slope = (from, to) => (from && to ? list(to.v).map((v, i) => (v - list(from.v)[i]) / (to.t - from.t)) : p.map(() => 0));
  const m = slope(last, b), n = slope(a, next), x2 = x * x, x3 = x2 * x;
  const out = p.map((v, i) => (2 * x3 - 3 * x2 + 1) * v + (x3 - 2 * x2 + x) * dt * m[i] + (3 * x2 - 2 * x3) * q[i] + (x3 - x2) * dt * n[i]);
  return Array.isArray(a.v) ? out : out[0];
}

// Valor de uma faixa de quadros-chave. Antes do primeiro e depois do último, vale o quadro da ponta
export function valueAt(track, t) {
  const { keys } = track;
  if (!keys?.length) return undefined;
  if (t < keys[0].t) return keys[0].v;
  let low = 0, high = keys.length - 1;
  while (low < high) { const half = (low + high + 1) >> 1; if (keys[half].t <= t) low = half; else high = half - 1; }
  const a = keys[low], b = keys[low + 1];
  if (!b || a.t === t) return a.v;
  const part = (t - a.t) / (b.t - a.t), x = ease(a.ease, part), { kind, key } = track.target;
  if (x === 0) return a.v;
  if (kind === "camera") {
    const from = orbit(a.v), to = orbit(b.v, from), last = keys[low - 1], next = keys[low + 2];
    const at = (k, near) => k && { t: k.t, v: orbit(k.v, near) };
    return fromOrbit(a.ease === "flow" ? through(at(last, from), { t: a.t, v: from }, { t: b.t, v: to }, at(next, to), part) : mix(from, to, x));
  }
  if (a.ease === "flow" && isNumbers(a.v) && isNumbers(b.v) && !(kind === "part" && key === "rotation" && !track.turns)) return through(keys[low - 1], a, b, keys[low + 2], part);
  return track.target.kind === "part" && track.target.key === "rotation" && !track.turns ? turn(a.v, b.v, x) : mix(a.v, b.v, x);
}

/* ---------------- parâmetros ---------------- */
export const paramTracks = (animation) => animation.tracks.filter((t) => t.target?.kind === "param" && !t.off && (t.expr !== undefined || t.pieces?.length || t.keys?.length));
const WORDS = /[\p{L}_][\p{L}\p{N}_]*/gu;
// O intervalo em que uma fórmula vale: o do tempo citado nela que começa por último; sem tempo, sempre
const spanOf = (expr, times) => { const words = String(expr).match(WORDS) || []; return times.filter((t) => words.includes(t.name)).sort((a, b) => b.from - a.from || b.to - a.to)[0]; };
// Qual fórmula manda no instante `at`: a do intervalo em curso (o que começou por último); entre intervalos, a do último que
// terminou; antes de todos, nenhuma
export function runningPiece(pieces, times, at) {
  const started = pieces.map((piece) => ({ piece, from: spanOf(piece.expr, times)?.from ?? -Infinity, to: spanOf(piece.expr, times)?.to ?? Infinity })).filter((s) => s.from <= at);
  return (started.filter((s) => at <= s.to).sort((a, b) => b.from - a.from)[0] || started.sort((a, b) => b.to - a.to)[0])?.piece;
}
// model.motion ({ times, bindings }) numa animação que dá os mesmos valores em cada instante, ou null
export function convertMotion({ times = [], bindings = [] }, uid) {
  const good = times.filter((t) => t.name && t.to > t.from);
  if (!good.length || !bindings.length) return null;
  const base = Math.min(0, ...good.map((t) => t.from)), seconds = Math.max(...good.map((t) => t.to)) - base, step = Math.min(...good.map((t) => t.step || 1));
  const names = [...new Set(bindings.map((b) => b.param))];
  return { seconds, fps: Math.min(30, Math.max(1, Math.round(1 / step))), loop: false, base, times: good.map(({ name, from, to }) => ({ name, from, to })),
    tracks: names.map((name) => ({ id: uid(), target: { kind: "param", name }, pieces: bindings.filter((b) => b.param === name).map((b) => ({ expr: b.expr })) })) };
}

// Instante da animação depois de `seconds` tocando: repete, ou para no fim
export function timeAt(animation, seconds) {
  const long = animation.seconds;
  return animation.loop ? ((seconds % long) + long) % long : Math.min(long, Math.max(0, seconds));
}

/* ---------------- a pose inteira ---------------- */
const finite = (v, size) => (size ? Array.isArray(v) && v.length === size && v.every(Number.isFinite) : Number.isFinite(v));

/* Vista explodida: quanto cada peça se afasta com ela aberta em `amount` (0 a 1). offsets: Map(peça → [x, y, z] aberta por inteiro).
   Em fila, a mais distante sai primeiro, e quem se afasta o mesmo tanto sai junto */
export function explodeShift(offsets, amount, stagger) {
  const far = [...offsets].map(([id, o]) => ({ id, o, size: Math.hypot(...o) })).filter((x) => x.size > 1e-6).sort((a, b) => b.size - a.size), ranks = [];
  let rank = -1, last = Infinity;
  for (const x of far) { if (last - x.size > last * 0.01 || rank < 0) rank++; last = x.size; ranks.push(rank); }
  const each = (i) => (stagger ? Math.min(1, Math.max(0, amount * (rank + 1) - i)) : amount);
  return new Map(far.map(({ id, o }, i) => [id, o.map((v) => v * each(ranks[i]))]));
}

/* Tudo o que a animação diz no instante t, sempre na mesma ordem: parâmetros, peças livres, juntas, vista explodida, aparência e
   câmera. formula(expr, t): quanto dá uma conta. offsets(): quanto cada peça se afasta na vista
   explodida, Map(peça → [x, y, z]). nudge: Map(peça → quanto o centro dela andou ao mudar de forma, nas direções dela), somado às
   posições da animação. Devolve:
   - features e joints: cópias do modelo, com as peças no lugar;
   - solid: as peças antes de a vista explodida as afastar; shift: Map(peça → quanto ela a afastou);
   - params: { nome: valor }; explode: 0 a 1, ou undefined; looks: Map(peça → { visible, opacity, color }); camera, ou undefined;
   - problems: Map(faixa → motivo), só das faixas que não valeram ou foram cortadas:
     "missing" (sem alvo), "held" (a peça é levada por uma junta), "linked" (o movimento é comandado por um vínculo),
     "limit" (parou no limite da junta), "formula" (a conta não deu certo) e "value" (valor que não serve). */
export function poseAt(model, animation, t, { formula, offsets, nudge } = {}) {
  const joints = (model.joints || []).map((j) => ({ ...j })), features = model.features.map((f) => ({ ...f }));
  const parts = new Map(features.map((f) => [f.id, f])), byId = new Map(joints.map((j) => [j.id, j]));
  const problems = new Map(), params = {}, looks = new Map();
  let explode, camera, stagger = false, moved = false;
  const read = (track) => {
    if (track.pieces) {
      const piece = runningPiece(track.pieces, animation.times || [], t + (animation.base || 0));
      if (!piece) return undefined;
      try { return formula ? formula(piece.expr, t) : NaN; } catch (_) { problems.set(track.id, "formula"); return undefined; }
    }
    if (track.expr === undefined) return valueAt(track, t);
    try { return formula ? formula(track.expr, t) : NaN; } catch (_) { problems.set(track.id, "formula"); return undefined; }
  };
  const each = (kind, work) => {
    for (const track of animation.tracks || []) {
      if (track.target?.kind !== kind || track.off) continue;
      const v = read(track);
      if (v === undefined) continue;
      const problem = work(track.target, v, track);
      if (problem) problems.set(track.id, problem);
    }
  };

  each("param", ({ name }, v) => {
    if (!finite(v)) return "value";
    if (!(model.variables || []).some((p) => p.name === name)) return "missing";
    params[name] = v;
  });

  const held = joints.length ? drivenParts(model) : new Set(), placed = new Set();
  each("part", ({ id, key }, v) => {
    const f = parts.get(id);
    if (!f || !PART_KEYS.includes(key)) return "missing";
    if (key === "position" || key === "rotation") {
      if (held.has(id)) return "held";
      if (!finite(v, 3)) return "value";
      f[key] = v.map(round);
      moved = true;
      if (key === "position") placed.add(id);
    } else {
      if (key === "opacity" ? !finite(v) : key === "color" ? !HEX.test(v) : typeof v !== "boolean") return "value";
      looks.set(id, { ...looks.get(id), [key]: v });
    }
  });

  for (const id of placed) { const by = nudge?.get(id), f = parts.get(id); if (by?.some((v) => Math.abs(v) > 1e-6)) f.position = new THREE.Vector3(...by).applyQuaternion(quat(f.rotation)).add(new THREE.Vector3(...f.position)).toArray().map(round); }

  const { out } = drivenKeys(joints);
  each("joint", ({ id, key }, v) => {
    const joint = byId.get(id);
    if (!joint || !TYPES[joint.type]?.keys.includes(key)) return "missing";
    if (out.has(`${id}|${key}`)) return "linked";
    if (!finite(v)) return "value";
    joint[key] = round(limited(joint, key, v));
    moved = true;
    if (Math.abs(joint[key] - v) > 1e-3) return "limit";
  });

  each("explode", (_, v, track) => { if (!finite(v)) return "value"; explode = Math.min(1, Math.max(0, v)); stagger = !!track.stagger; });
  each("camera", (_, v) => { if (!v || typeof v !== "object") return "value"; camera = v; });

  const scene = { features, joints };
  if (moved && joints.length) {
    chain(joints);
    // Com as peças de antes, um grupo rígido segue a que se mexeu; sem as juntas, nenhuma muda por causa disso
    solve(scene, { features: model.features, joints: [] });
  }
  const shift = explode && offsets ? explodeShift(offsets(), explode, stagger) : new Map();
  // shown, fade e tint: só para a tela (escondida, transparência e cor da animação)
  const dress = (f) => { const l = looks.get(f.id); return l ? { ...f, ...(l.visible === false && { shown: false }), ...(l.opacity !== undefined && { fade: Math.min(1, Math.max(0, l.opacity)) }), ...(l.color && { tint: l.color }) } : f; };
  const apart = features.map((f) => dress(shift.has(f.id) ? { ...f, position: f.position.map((v, k) => round(v + shift.get(f.id)[k])) } : f));
  return { features: apart, solid: features, shift, joints: scene.joints, params, explode, looks, camera, problems };
}

// Peças que mudaram de lugar ou de aparência entre duas listas
export function movedParts(before, after) {
  const old = new Map(before.map((f) => [f.id, f])), same = (a, b) => a.every((v, i) => v === b[i]);
  return after.filter((f) => { const was = old.get(f.id); return !was || !same(was.position, f.position) || !same(was.rotation, f.rotation) || was.shown !== f.shown || was.fade !== f.fade || was.tint !== f.tint; });
}

/* ---------------- edição: funções que mudam a animação recebida ---------------- */
const NEAR = 1e-6;
// Grava o valor no instante t; já havendo um quadro ali, troca o valor dele
export function setKey(track, t, v, easing) {
  const keys = (track.keys ||= []), found = keys.find((k) => Math.abs(k.t - t) < NEAR), copy = structuredClone(v);
  if (found) { found.v = copy; if (easing !== undefined) found.ease = easing; return found; }
  const key = { t, v: copy, ease: easing ?? "smooth" }, at = keys.findIndex((k) => k.t > t);
  keys.splice(at < 0 ? keys.length : at, 0, key);
  return key;
}
export function removeKey(track, t) {
  const i = (track.keys || []).findIndex((k) => Math.abs(k.t - t) < NEAR);
  return i >= 0 && !!track.keys.splice(i, 1);
}
/* Um conjunto de quadros escolhidos: Set de "faixa|instante" */
export const pickOf = (track, t) => `${track.id}|${t}`;
const fix = (v) => Math.round(v * 1e6) / 1e6;
// O instante no quadro mais perto, dentro da animação
export const snapTime = (animation, t) => fix(Math.min(animation.seconds, Math.max(0, Math.round(t * animation.fps) / animation.fps)));
// Leva os quadros escolhidos `by` segundos adiante, ou deixa cópias lá. Quem já estava no lugar sai. Devolve os escolhidos de agora
export function moveKeys(animation, picks, by, copy = false) {
  const taken = animation.tracks.map((track) => [track, (track.keys || []).filter((k) => picks.has(pickOf(track, k.t)))]);
  const first = Math.min(...taken.flatMap(([, keys]) => keys.map((k) => k.t))), shift = Math.max(by, -first), out = new Set();
  if (!Number.isFinite(first)) return out;
  for (const [track, keys] of taken) {
    if (!keys.length) continue;
    const moved = keys.map((k) => ({ ...structuredClone(k), t: fix(k.t + shift) }));
    const stay = track.keys.filter((k) => (copy || !keys.includes(k)) && !moved.some((m) => Math.abs(m.t - k.t) < NEAR));
    track.keys = [...stay, ...moved].sort((a, b) => a.t - b.t);
    for (const k of moved) out.add(pickOf(track, k.t));
  }
  return out;
}
// Tira os quadros escolhidos; a faixa que fica vazia sai junto
export function dropKeys(animation, picks) {
  for (const track of animation.tracks) if (track.keys) track.keys = track.keys.filter((k) => !picks.has(pickOf(track, k.t)));
  animation.tracks = animation.tracks.filter((t) => !t.keys || t.keys.length);
}
export const keyTimes = (animation) => [...new Set(animation.tracks.flatMap((t) => (t.keys || []).map((k) => k.t)))].sort((a, b) => a - b);

/* Grava valores no instante t: [{ target, v, rest, ease? }]; `ease` só vale para quadros novos. Uma faixa nova no meio da animação ganha também um quadro no começo, com o
   valor do modelo (`rest`): sem ele, não haveria movimento */
export function record(animation, t, values, uid) {
  for (const { target, v, rest, ease: way } of values) {
    let track = trackOf(animation, target);
    if (!track) {
      animation.tracks.push((track = { id: uid(), target, keys: [] }));
      if (t > 0 && rest !== undefined) setKey(track, 0, rest, way);
    }
    if (track.keys) setKey(track, t, v, track.keys.some((k) => Math.abs(k.t - t) < NEAR) ? undefined : way);
  }
}
/* O movimento das juntas da prévia, em quadros-chave: { seconds, loop, tracks }. Dura até todos os ciclos fecharem juntos, se couber
   em um minuto; senão, o maior deles */
export function fromSweeps(joints) {
  const list = sweeps(joints), byId = new Map(joints.map((j) => [j.id, j])), gcd = (a, b) => (b ? gcd(b, a % b) : a);
  if (!list.length) return null;
  const tens = list.map((s) => Math.max(1, Math.round(s.period * 10))), all = tens.reduce((a, b) => (a * b) / gcd(a, b)), seconds = (all <= 600 ? all : Math.max(...tens)) / 10;
  const tracks = list.map(({ id, key, spin, range: [low, high] = [], period }) => {
    const now = byId.get(id)[key] || 0, keys = [], target = { kind: "joint", id, key };
    if (spin) return { target, keys: [{ t: 0, v: round(now), ease: "linear" }, { t: seconds, v: round(now + (seconds / period) * 360), ease: "linear" }] };
    const start = high === low ? 0 : Math.acos(1 - 2 * Math.min(1, Math.max(0, (now - low) / (high - low)))) / Math.PI; // em meios ciclos, de baixo para cima
    const at = (h) => round(low + ((high - low) * (1 - Math.cos(h * Math.PI))) / 2), half = period / 2, last = start + seconds / half;
    // Trecho que começa ou acaba no meio do vaivém: a curva sai (ou chega) com a velocidade que a junta tem ali
    const curve = (h0, h1) => {
      const rise = Math.cos(h0 * Math.PI) - Math.cos(h1 * Math.PI), speed = (h) => (Math.abs(rise) < 1e-9 ? 0 : (Math.sin(h * Math.PI) * Math.PI * (h1 - h0)) / rise);
      return Number.isInteger(fix(h0)) && Number.isInteger(fix(h1)) ? "smooth" : [1 / 3, speed(h0) / 3, 2 / 3, 1 - speed(h1) / 3];
    };
    const next = Math.min(last, Math.floor(start + 1e-9) + 1);
    keys.push({ t: 0, v: at(start), ease: curve(start, next) });
    for (let h = Math.floor(start + 1e-9) + 1; h < last - 1e-6; h++) keys.push({ t: fix((h - start) * half), v: at(h), ease: curve(h, Math.min(last, h + 1)) });
    keys.push({ t: seconds, v: at(last), ease: "smooth" });
    return { target, keys };
  });
  return { seconds, loop: true, tracks };
}
export const sameTarget = (a, b) => ["kind", "id", "key", "name"].every((k) => a[k] === b[k]);
export const trackOf = (animation, target) => animation.tracks.find((t) => sameTarget(t.target, target));

// Deixa uma animação vinda de fora em ordem: valores que faltam, quadros ordenados e sem repetição
export function tidy(animation) {
  const number = (v, low, high, other) => (Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : other);
  animation.seconds = number(animation.seconds, 0.1, 3600, 5);
  animation.fps = number(animation.fps, 1, 120, 30);
  animation.loop = !!animation.loop;
  animation.name = String(animation.name || "Animação");
  animation.tracks = (Array.isArray(animation.tracks) ? animation.tracks : []).filter((t) => t?.id && t.target?.kind);
  for (const track of animation.tracks) {
    if (track.pieces) { track.pieces = track.pieces.filter((p) => p?.expr !== undefined).map((p) => ({ expr: String(p.expr) })); delete track.keys; continue; }
    if (track.expr !== undefined) { track.expr = String(track.expr); delete track.keys; continue; }
    const by = new Map();
    for (const k of Array.isArray(track.keys) ? track.keys : []) if (k && Number.isFinite(k.t) && k.t >= 0 && k.v !== undefined) by.set(k.t, { ...k, ease: isCurve(k.ease) || Object.hasOwn(EASES, k.ease) ? k.ease : "smooth" });
    track.keys = [...by.values()].sort((a, b) => a.t - b.t);
  }
  if (animation.marks) animation.marks = (Array.isArray(animation.marks) ? animation.marks : []).filter((m) => m?.id && m.t >= 0).map((m) => ({ id: m.id, t: m.t, name: String(m.name || "Marcador") })).sort((a, b) => a.t - b.t);
  if (animation.notes) animation.notes = (Array.isArray(animation.notes) ? animation.notes : []).filter((n) => n?.id && (!n.part || finite(n.at, 3))).map((n) => { const from = number(n.from, 0, 3600, 0); return { ...n, from, to: number(n.to, from + 0.05, 3600, from + 2), text: String(n.text ?? ""), color: HEX.test(n.color) ? n.color : "#ffffff" }; });
  for (const k of ["marks", "notes"]) if (animation[k] && !animation[k].length) delete animation[k];
  return animation;
}
export { KEYS };
