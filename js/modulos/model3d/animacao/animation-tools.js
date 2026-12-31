/* Contas da animação que não são da pose, sem tela: reduzir muitos quadros a poucos, trazer o movimento com forças, movimentos
   prontos, alças do editor de curvas e desenho das legendas e setas.
   Notas (animation.notes): { id, text, from, to, color, size: "s" | "m" | "l" } mais `place` ("top" | "middle" | "bottom"), numa legenda,
   ou part, at (ponto na peça, em mm, nos eixos dela) e way (WAYS), numa seta. */
import * as THREE from "../../../../vendor/three/three.module.js";
import { limited, sweeps } from "../montagem/joints-solve.js";

const fix = (v) => Math.round(v * 1e6) / 1e6 || 0, fine = (v) => Math.round(v * 1e4) / 1e4 || 0;

/* ---------------- menos quadros ---------------- */
const STEEP = 20;
const straight = (samples, i, j) => { const [a, b] = [samples[i], samples[j]]; let off = 0; for (let k = i + 1; k < j; k++) off = Math.max(off, Math.abs(samples[k][1] - a[1] - ((b[1] - a[1]) * (samples[k][0] - a[0])) / (b[0] - a[0]))); return off; };
// A curva de um só trecho que mais se aproxima das amostras i a j: { ease, off: maior distância }
function fit(samples, i, j) {
  const [t0, v0] = samples[i], [t1, v1] = samples[j], dv = v1 - v0, dt = t1 - t0;
  let aa = 0, ab = 0, bb = 0, ay = 0, by = 0;
  const each = (work) => { for (let k = i + 1; k < j; k++) { const u = (samples[k][0] - t0) / dt; work(3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, samples[k][1] - v0 - u ** 3 * dv, u); } };
  each((a, b, y) => { aa += a * a; ab += a * b; bb += b * b; ay += a * y; by += b * y; });
  // Com uma amostra só no meio há muitas curvas que servem: fica a mais perto da reta
  const det = aa * bb - ab * ab, enough = det > 1e-9, one = aa + bb > 1e-12 ? 1 / (aa + bb) : 0, ry = ay - (aa * dv) / 3 - (ab * 2 * dv) / 3, rz = by - (ab * dv) / 3 - (bb * 2 * dv) / 3;
  const p = enough ? (ay * bb - by * ab) / det : dv / 3 + ry * one, q = enough ? (by * aa - ay * ab) / det : (2 * dv) / 3 + rz * one;
  // Subida pequena perto do que a curva se afasta: as alças ficariam enormes, e mexer num quadro depois estragaria o movimento
  if (Math.abs(dv) >= 1e-4 && Math.max(Math.abs(p), Math.abs(q)) > Math.abs(dv) * STEEP) return { ease: "linear", off: straight(samples, i, j) };
  let off = 0;
  each((a, b, y) => { off = Math.max(off, Math.abs(a * p + b * q - y)); });
  // A curva é guardada em proporção da subida: sem subida, só serve um trecho parado
  if (Math.abs(dv) < 1e-4) return { ease: "linear", off: straight(samples, i, j) };
  return { ease: [1 / 3, p / dv, 2 / 3, q / dv].map(fix), off };
}
/* samples: [[t, v]] em ordem. Devolve quadros-chave que passam a menos de `most` de todas as amostras. Uma batida, em que a
   velocidade muda de repente, ganha um quadro sozinha, porque nenhuma curva passa por ela */
export function reduceKeys(list, most) {
  const samples = list.map(([t, v]) => [t, fine(v)]); // já arredondados: a curva é proporcional à subida entre os quadros gravados
  const keys = [], last = samples.length - 1;
  // Um trecho que acaba perto do valor em que começa não tem curva: tenta acabar um pouco antes
  const upTo = (i, j) => { const f = fit(samples, i, j); for (let k = 1; f.off > most && k <= 3 && j - k > i + 1; k++) { const near = fit(samples, i, j - k); if (near.off <= most) return { ...near, j: j - k }; } return { ...f, j }; };
  let i = 0;
  while (i < last) {
    // O trecho mais longo que ainda serve: dobra até falhar e depois procura no meio
    let good = i + 1, best = { ease: "linear", off: 0 }, bad = last + 1;
    for (let step = 2; good < last && bad > last; step *= 2) { const j = Math.min(last, i + step), f = upTo(i, j); if (f.off <= most) { good = f.j; best = f; if (f.j < j) break; } else bad = j; }
    while (bad - good > 1) { const j = (good + bad) >> 1, f = upTo(i, j); if (f.off <= most && f.j > good) { good = f.j; best = f; } else bad = j; }
    keys.push({ t: fix(samples[i][0]), v: fine(samples[i][1]), ease: best.ease });
    i = good;
  }
  if (samples.length) keys.push({ t: fix(samples[last][0]), v: fine(samples[last][1]), ease: "smooth" });
  return keys;
}
// Resultado do movimento com forças (dynamics.js) em faixas de juntas: { seconds, fps, tracks }
export function fromDynamics({ free, series, fps }, joints) {
  const byId = new Map(joints.map((j) => [j.id, j])), tracks = [];
  free.forEach(({ joint, key }, i) => {
    if (!byId.has(joint)) return;
    // Na batida, a conta deixa a junta passar um fio do limite; a animação não
    const samples = series.map((s) => [s.time, limited(byId.get(joint), key, s.q[i])]), all = samples.map((s) => s[1]), span = all.reduce((a, b) => Math.max(a, b), -Infinity) - all.reduce((a, b) => Math.min(a, b), Infinity);
    if (span < 1e-3) return;
    tracks.push({ target: { kind: "joint", id: joint, key }, keys: reduceKeys(samples, Math.min(0.1, Math.max(0.01, span * 0.001))) });
  });
  return { seconds: Math.max(0.1, fix(series.at(-1).time)), fps: Math.min(120, Math.max(1, Math.round(fps))), tracks };
}

/* ---------------- movimentos prontos: { seconds, loop?, tracks } ---------------- */
const keysOf = (list, ease = "smooth") => list.map(([t, v]) => ({ t, v, ease }));
// A câmera dá uma volta em torno do alvo. Em quatro partes: entre dois quadros ela vai pelo lado mais curto
export function turntable({ position, target, fov }, seconds = 6) {
  const arm = position.map((v, k) => v - target[k]);
  return { seconds, loop: true, tracks: [{ target: { kind: "camera" }, keys: keysOf([0, 1, 2, 3, 4].map((i) => { const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a); return [fix((seconds * i) / 4), { position: [arm[0] * c - arm[1] * s, arm[0] * s + arm[1] * c, arm[2]].map((v, k) => fine(v + target[k])), target: [...target], fov: fov || 45 }]; }), "linear") }] };
}
// As peças chegam uma a uma e o modelo se monta
export const assemble = (parts) => { const seconds = Math.min(15, Math.max(3, Math.round(parts * 0.8) + 1)); return { seconds, tracks: [{ target: { kind: "explode" }, stagger: true, keys: keysOf([[0, 1], [0.5, 1], [seconds - 0.5, 0], [seconds, 0]]) }] }; };
// Abre até o limite mais distante, espera e fecha. only: Set de juntas, ou null para todas
export function openAndClose(joints, only) {
  const byId = new Map(joints.map((j) => [j.id, j])), list = sweeps(joints).filter((s) => !only?.size || only.has(s.id));
  if (!list.length) return null;
  return { seconds: 4, tracks: list.map(({ id, key, range }) => { const shut = byId.get(id)[key] || 0, [low, high] = range || [shut, shut + 90], open = high - shut >= shut - low ? high : low; return { target: { kind: "joint", id, key }, keys: keysOf([[0, shut], [1.5, open], [2.5, open], [4, shut]]) }; }) };
}

/* ---------------- editor de curvas ---------------- */
const list = (v) => [v].flat();
export const isGraph = (track) => !!track.keys?.length && track.target.kind !== "camera" && list(track.keys[0].v).every((v) => typeof v === "number");
const NAMED = { linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3], smooth: [1 / 3, 0, 2 / 3, 1], in: [1 / 3, 0, 2 / 3, 1 / 3], out: [1 / 3, 2 / 3, 2 / 3, 1] };
// O eixo que mais muda no trecho i: é nele que as alças aparecem, porque a curva vale para os três
export const mainAxis = (track, i) => { const a = list(track.keys[i].v), b = list(track.keys[i + 1].v), d = a.map((v, k) => Math.abs(b[k] - v)); return d.indexOf(Math.max(...d)); };
// Curva do trecho i como alças [x1, y1, x2, y2], ou null se não há o que puxar (degrau, ou os dois quadros iguais)
export function handlesOf(track, i) {
  const { keys } = track, a = keys[i], b = keys[i + 1];
  if (!b || a.ease === "hold") return null;
  const c = mainAxis(track, i), at = (k) => list(k.v)[c], rise = at(b) - at(a), dt = b.t - a.t;
  if (Math.abs(rise) < 1e-6) return null;
  if (Array.isArray(a.ease)) return a.ease;
  if (a.ease !== "flow") return NAMED[a.ease] || NAMED.smooth;
  if (track.target.kind === "part" && track.target.key === "rotation" && !track.turns) return NAMED.linear;
  const slope = (p, q) => (p && q ? (at(q) - at(p)) / (q.t - p.t) : 0);
  return [1 / 3, (slope(keys[i - 1], b) * dt) / 3 / rise, 2 / 3, 1 - (slope(a, keys[i + 2]) * dt) / 3 / rise];
}
// Riscos redondos para a escala: de 3 a 6 entre os dois valores
export function ticks(low, high) {
  const raw = (high - low) / 4, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * unit).find((s) => s >= raw * 0.999);
  return Array.from({ length: Math.floor(high / step + 1e-9) - Math.ceil(low / step - 1e-9) + 1 }, (_, i) => fix((Math.ceil(low / step - 1e-9) + i) * step));
}

/* ---------------- legendas e setas ---------------- */
export const WAYS = { ne: ["↗", 1, -1], nw: ["↖", -1, -1], se: ["↘", 1, 1], sw: ["↙", -1, 1], n: ["↑", 0, -1.2], s: ["↓", 0, 1.2] };
const SIZES = { s: 0.034, m: 0.048, l: 0.068 }, FADE = 0.25;
// Quanto a nota aparece no instante t: surge e some aos poucos, menos nas pontas da animação
export function noteAlpha({ from, to }, t, seconds) {
  if (t < from - 1e-6 || t > to + 1e-6) return 0;
  const long = Math.min(FADE, (to - from) / 3) || 1e-3;
  return Math.max(0, Math.min(1, from <= 1e-6 ? 1 : (t - from) / long, to >= seconds - 1e-6 ? 1 : (to - t) / long));
}
// Ponto da cena na imagem de w × h, ou null se está atrás da câmera
export function projector({ position, target, fov }, w, h) {
  const camera = new THREE.PerspectiveCamera(fov || 45, w / h, 0.1, 1e6);
  camera.up.set(0, 0, 1);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return (p) => { const v = new THREE.Vector3(...p).applyMatrix4(camera.matrixWorldInverse); if (v.z > -1e-3) return null; v.applyMatrix4(camera.projectionMatrix); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; };
}
const wrap = (pen, text, room) => String(text).split("\n").flatMap((line) => { const out = [""]; for (const word of line.split(" ")) { const next = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (out.at(-1) && pen.measureText(next).width > room) out.push(word); else out[out.length - 1] = next; } return out; });
/* pointOf(nota): o ponto da cena para onde a seta aponta, ou null se a peça está escondida. below: altura tapada embaixo.
   picked: a nota escolhida, com um contorno */
export function paintNotes(pen, w, h, { notes = [], t, seconds, camera, pointOf, below = 0, picked }) {
  // A nota escolhida para editar aparece inteira: a recém-criada começa no cursor, onde ainda estaria invisível
  const alphaOf = (n) => (n.id === picked && t >= n.from - 1e-6 && t <= n.to + 1e-6 ? 1 : noteAlpha(n, t, seconds));
  const seen = notes.map((n) => [n, alphaOf(n)]).filter(([, a]) => a > 0), stack = { top: h * 0.05, bottom: h - below - h * 0.05 };
  if (!seen.length) return;
  const toScreen = projector(camera, w, h);
  const plate = (n, lines, x, y, size) => {
    const pad = size * 0.4, wide = Math.max(...lines.map((l) => pen.measureText(l).width)) + pad * 2, tall = lines.length * size * 1.25 + pad;
    pen.fillStyle = "rgba(15, 23, 42, 0.78)";
    pen.beginPath();
    pen.roundRect(x - wide / 2, y, wide, tall, size * 0.3);
    pen.fill();
    if (n.id === picked) { pen.strokeStyle = "#818cf8"; pen.lineWidth = Math.max(1.5, h * 0.003); pen.stroke(); }
    pen.fillStyle = n.color || "#ffffff";
    lines.forEach((l, i) => pen.fillText(l, x, y + pad / 2 + size * 1.25 * (i + 0.5)));
  };
  pen.save();
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  for (const [n, alpha] of seen) {
    const size = (SIZES[n.size] || SIZES.m) * h, lines = (pen.font = `600 ${size.toFixed(1)}px ${globalThis.PDFonts?.family("model3d") || 'Inter, "Segoe UI", Arial, sans-serif'}`) && wrap(pen, n.text, w * (n.part ? 0.35 : 0.86)), tall = lines.length * size * 1.25 + size * 0.4, bare = !String(n.text).trim();
    pen.globalAlpha = alpha;
    if (!n.part) {
      if (bare) continue;
      const y = n.place === "top" ? stack.top : n.place === "middle" ? (h - below - tall) / 2 : stack.bottom - tall;
      if (n.place === "top") stack.top += tall + size * 0.3; else if (n.place !== "middle") stack.bottom -= tall + size * 0.3;
      plate(n, lines, w / 2, y, size);
      continue;
    }
    const point = pointOf(n), tip = point && toScreen(point);
    if (!tip) continue;
    const [, dx, dy] = WAYS[n.way] || WAYS.ne, reach = h * 0.13, wide = bare ? 0 : Math.max(...lines.map((l) => pen.measureText(l).width)) / 2 + size * 0.4, keep = (v, low, high) => Math.min(Math.max(low, high), Math.max(low, v));
    const tail = [keep(tip[0] + dx * reach, wide + 4, w - wide - 4), keep(tip[1] + dy * reach, dy < 0 ? tall + 4 : 4, dy < 0 ? h - below - 4 : h - below - tall - 4)], long = Math.hypot(tail[0] - tip[0], tail[1] - tip[1]) || 1, way = [(tail[0] - tip[0]) / long, (tail[1] - tip[1]) / long], thick = Math.max(1.5, h * 0.005), head = thick * 4;
    // Um contorno escuro por baixo: a seta aparece sobre qualquer cor de peça
    for (const [color, grow] of [["rgba(15, 23, 42, 0.8)", thick * 0.7], [n.color || "#ffffff", 0]]) {
      pen.strokeStyle = pen.fillStyle = color;
      pen.lineWidth = thick + grow;
      pen.lineJoin = "round";
      pen.beginPath();
      pen.moveTo(...tail);
      pen.lineTo(tip[0] + way[0] * head * 0.8, tip[1] + way[1] * head * 0.8);
      pen.stroke();
      pen.beginPath();
      pen.moveTo(...tip);
      for (const side of [1, -1]) pen.lineTo(tip[0] + way[0] * head - way[1] * head * 0.45 * side, tip[1] + way[1] * head + way[0] * head * 0.45 * side);
      pen.closePath();
      if (grow) { pen.lineWidth = grow * 1.6; pen.stroke(); }
      pen.fill();
    }
    if (!bare) plate(n, lines, tail[0], dy < 0 ? tail[1] - tall : tail[1], size);
  }
  pen.restore();
}
