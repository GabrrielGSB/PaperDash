// Simulações fora da tela: malha, tensão, vibração, flambagem, calor, impacto, otimização de forma e movimento.
import { buildMesh, faceAt, surfaceOf } from "./fem-mesh.js";
import * as fem from "./fem.js";
import { optimise } from "./fem-shape.js";
import { simulate } from "./dynamics.js";

let last = 0;
const report = (from, to, label) => (v) => { const now = performance.now(); if (now - last < 120) return; last = now; self.postMessage({ progress: from + (to - from) * Math.min(1, v), label }); };

// Só a superfície vai para a tela: cada triângulo de 6 nós vira quatro
function screen(mesh) {
  const at = new Map(), nodes = [], index = [];
  const take = (v) => { let i = at.get(v); if (i === undefined) { i = nodes.length; at.set(v, i); nodes.push(v); } return i; };
  for (let i = 0; i < mesh.skin.length; i += 6) { const [a, b, c, ab, bc, ac] = [...mesh.skin.subarray(i, i + 6)].map(take); index.push(a, ab, ac, ab, b, bc, ac, bc, c, ab, bc, ac); }
  const pick = (list, size = 1) => { const out = new Float32Array(nodes.length * size); nodes.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = list[v * size + k]; }); return out; };
  return { positions: pick(mesh.p, 3), index: Uint32Array.from(index), pick };
}
const ranges = (list) => { let min = Infinity, max = -Infinity, low = 0, high = 0; for (let i = 0; i < list.length; i++) { if (list[i] < min) { min = list[i]; low = i; } if (list[i] > max) { max = list[i]; high = i; } } return { min, max, low, high }; };

function study({ kind, surface: raw, parts, materials, size, items, gravity, options = {} }) {
  const surface = surfaceOf(raw), limit = Math.max(size, 0.5);
  const spots = items.map((x) => {
    if (!x.point) return { ...x, faces: null };
    const hit = faceAt(surface, x.point, x.normal);
    if (hit.away > limit) throw new Error(`a face de "${x.label}" ficou escondida entre as peças coladas: escolha outra`);
    return { ...x, faces: [hit.face], normal: hit.normal };
  });
  // Uma face só pode ter a mesma condição uma vez; condições iguais em faces diferentes seguem separadas
  const supports = spots.filter((x) => x.kind === "fix" || x.kind === "slide").map((x) => ({ faces: x.faces, slide: x.kind === "slide" }));
  const loads = spots.filter((x) => x.kind === "force" || x.kind === "pressure").map((x) => (x.kind === "pressure" ? { faces: x.faces, pressure: x.value } : { faces: x.faces, force: (x.dir || x.normal.map((v) => -v)).map((v) => v * x.value) }));
  const g = gravity ? [0, 0, -9810] : null;
  if (kind === "shape") {
    const r = optimise(surface, materials[0], { supports, loads, gravity: g, keep: options.keep, cells: options.cells, progress: report(0, 1, "Tirando material…") });
    return { mesh: { p: r.p, t: r.t }, volume: r.volume, whole: surface.volume, first: r.first, last: r.last, cells: r.cells };
  }
  const mesh = buildMesh(surface, size, parts, report(0, 0.12, "Montando a malha…"));
  if (!mesh.count) throw new Error("a malha saiu vazia: use uma malha mais fina");
  if (mesh.count > 90000) throw new Error("a malha ficou grande demais: escolha uma mais grossa");
  const info = { elements: mesh.count, nodes: mesh.n, volume: mesh.volume, whole: surface.volume, bodies: mesh.bodies }, view = screen(mesh), skin = { positions: view.positions, index: view.index }, step = (label, from = 0.12, to = 1) => report(from, to, label);
  // Peça sem apoio nenhum entre as coladas
  if (kind !== "thermal" && kind !== "drop" && supports.length && mesh.bodies > 1) {
    const nodes = new Set(fem.holder(mesh, supports).nodes), held = new Set();
    for (let e = 0; e < mesh.count; e++) for (let a = 0; a < 10; a++) if (nodes.has(mesh.e[e * 10 + a])) held.add(mesh.body[e]);
    if (held.size < mesh.bodies) throw new Error("há peças que não tocam nas outras nem têm apoio: encoste, apoie ou deixe-as de fora");
  }
  for (const x of spots) if (x.faces && !fem.patch(mesh, x.faces).list.length) throw new Error(`a face de "${x.label}" é pequena demais para esta malha: use uma mais fina`);
  const strength = (r) => ({ vm: view.pick(r.vm), use: view.pick(r.use), jump: r.jump, stress: ranges(r.vm).max, load: ranges(r.use).max });
  if (kind === "static") {
    const r = fem.staticStudy(mesh, materials, { supports, loads, gravity: g, progress: step("Calculando as tensões…") });
    return { info, skin, u: view.pick(r.u, 3), ...strength(r), applied: r.applied, reaction: r.reaction };
  }
  if (kind === "modal") {
    const r = fem.modalStudy(mesh, materials, { supports, want: options.modes, progress: step("Procurando as frequências…") });
    return { info, skin, free: r.free, modes: r.modes.map((m) => ({ hz: m.hz, u: view.pick(m.u, 3) })) };
  }
  if (kind === "buckling") {
    const r = fem.bucklingStudy(mesh, materials, { supports, loads, gravity: g, want: 3, progress: step("Procurando a carga de flambagem…") });
    return { info, skin, ...strength(r.static), modes: r.modes.map((m) => ({ factor: m.factor, u: view.pick(m.u, 3) })) };
  }
  if (kind === "thermal") {
    const fixed = spots.filter((x) => x.kind === "temp").map((x) => ({ faces: x.faces, t: x.value })), flux = spots.filter((x) => x.kind === "flux").map((x) => ({ faces: x.faces, watts: x.value })), air = spots.filter((x) => x.kind === "air").map((x) => ({ faces: x.faces, h: x.value, t: x.t }));
    const r = fem.thermalStudy(mesh, materials, { fixed, flux, air, progress: step("Calculando as temperaturas…", 0.12, options.stress ? 0.4 : 1) }), out = { info, skin, t: view.pick(r.t), flow: view.pick(r.flow), range: ranges(r.t), into: r.into, air: r.air };
    if (options.stress) { const s = fem.staticStudy(mesh, materials, { supports, loads, gravity: g, temps: { t: r.t, ref: options.ref }, progress: step("Calculando as tensões da dilatação…", 0.4, 1) }); Object.assign(out, strength(s), { u: view.pick(s.u, 3) }); }
    return out;
  }
  const shots = (r) => r.frames.map((f) => ({ time: f.time, u: view.pick(f.u, 3), vm: view.pick(f.vm) }));
  if (kind === "drop") {
    const r = fem.dropStudy(mesh, materials, { down: options.down, speed: Math.sqrt(2 * 9810 * options.height), progress: step("Batendo no piso…") });
    return { info, skin, ...strength({ ...r, jump: 0 }), frames: shots(r), history: r.history, peak: r.peak, top: r.top, time: r.time, added: r.added, rebound: r.rebound };
  }
  if (kind === "pulse") {
    const T = options.ms / 1000, curve = { half: (t) => (t < T ? Math.sin((Math.PI * t) / T) : 0), step: () => 1, block: (t) => (t < T ? 1 : 0) }[options.curve];
    const r = fem.pulseStudy(mesh, materials, { supports, loads, gravity: null, curve, ends: options.total / 1000, damping: options.damping, steps: options.steps, progress: step("Calculando instante por instante…") });
    return { info, skin, ...strength({ ...r, jump: 0 }), frames: shots(r), history: r.history, top: r.top, still: r.still, hz: r.hz };
  }
  throw new Error("simulação desconhecida");
}

self.onmessage = ({ data }) => {
  try {
    const result = data.kind === "motion" ? simulate(data.model, new Map(data.masses), { ...data.options, progress: report(0, 1, "Calculando o movimento…") }) : study(data);
    self.postMessage({ result });
  } catch (e) { self.postMessage({ error: e.message }); }
};
