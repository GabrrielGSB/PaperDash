// Movimento com forças: as juntas dizem como as peças podem andar; massa, gravidade, motores, molas e
// forças dizem como elas andam. Contas em grama, milímetro e segundo (1 N = 10⁶ g·mm/s²). Sem tela.
import { KEYS, TYPES, chain, drivenKeys, movable, precise, solve } from "../montagem/joints-solve.js";
import { rotationOf } from "./inertia.js";

const NEWTON = 1e6, RAD = Math.PI / 180;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (m, v) => m.map((r) => dot(r, v));
const turns = (key) => KEYS[key].unit === "°";
// Rotação pequena entre duas posições: vetor eixo × ângulo de B·Aᵀ
const between = (A, B) => {
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(B[i], A[j]))), v = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]], s = Math.hypot(...v) / 2, c = (m[0][0] + m[1][1] + m[2][2] - 1) / 2, k = s > 1e-12 ? Math.atan2(s, c) / s / 2 : 0.5;
  return v.map((x) => x * k);
};
function linear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-300) continue;
    for (let r = 0; r < n; r++) { if (r === i) continue; const k = M[r][i] / M[i][i]; if (k) for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-300 ? 0 : r[n] / r[i]));
}
// Movimentos livres do modelo: [{ joint, key, turn }]
export function freedoms(model) {
  const driven = drivenKeys(model.joints || []).out;
  return (model.joints || []).filter(movable).flatMap((j) => TYPES[j.type].keys.filter((key) => !driven.has(`${j.id}|${key}`)).map((key) => ({ joint: j.id, key, turn: turns(key) })));
}

/* model: { features, joints }. masses: id → { mass (g), center (local, mm), matrix (g·mm², local, no centro) }
   drives: [{ joint, key, kind: "motor", speed, limit } | { kind: "torque", value } | { kind: "spring", rate, rest, damping }]
     giro em N·mm, °/s e N·mm/°; deslize em N, mm/s e N/mm
   forces: [{ id, at (local), force (N, mundo ou local), follow, from, to }]; friction: amortecimento em cada junta */
export function simulate(...args) { precise(true); try { return run(...args); } finally { precise(false); } }
function run(model, masses, { gravity = [0, 0, -9810], drives = [], forces = [], friction = 0, bounce = 0.2, seconds = 3, fps = 60, speeds = {}, progress = () => {} }) {
  const state = { features: model.features.map((f) => ({ ...f })), joints: model.joints.map((j) => ({ ...j })) }, free = freedoms(state), joints = new Map(state.joints.map((j) => [j.id, j])), n = free.length;
  if (!n) throw new Error("não há junta que se mexa");
  const rest = state.features.map((f) => ({ ...f, position: [...f.position], rotation: [...f.rotation] })), bodies = [...masses].map(([id, m]) => ({ id, ...m, f: state.features.findIndex((f) => f.id === id) })).filter((b) => b.f >= 0 && b.mass > 0);
  const unit = free.map((x) => (x.turn ? RAD : 1)), q0 = free.map((x, i) => (Number(joints.get(x.joint)[x.key]) || 0) * unit[i]);
  // Posição de tudo para os valores pedidos das juntas
  const pose = (q) => {
    // Sempre a partir da mesma posição: o resultado não depende do caminho das contas
    state.features.forEach((f, i) => { f.position = [...rest[i].position]; f.rotation = [...rest[i].rotation]; });
    free.forEach((x, i) => { joints.get(x.joint)[x.key] = q[i] / unit[i]; });
    chain(state.joints);
    solve(state);
    return bodies.map((b) => { const f = state.features[b.f], R = rotationOf(f.rotation), c = times(R, b.center); return { R, c: c.map((v, k) => v + f.position[k]), o: f.position }; });
  };
  // Tamanho dos passinhos usados para medir velocidades
  const small = free.map((x) => (x.turn ? 0.02 : 0.5));
  const shift = (q, d, k) => q.map((v, i) => v + d[i] * k);
  const terms = (q, v) => {
    const now = pose(q), J = free.map((_, i) => {
      const d = free.map((_, j) => (i === j ? small[i] : 0)), a = pose(shift(q, d, 1)), b = pose(shift(q, d, -1)), a2 = pose(shift(q, d, 2)), b2 = pose(shift(q, d, -2));
      return bodies.map((_, k) => { const w1 = between(b[k].R, a[k].R), w2 = between(b2[k].R, a2[k].R); return { c: [0, 1, 2].map((x) => (8 * (a[k].c[x] - b[k].c[x]) - (a2[k].c[x] - b2[k].c[x])) / (12 * small[i])), w: w1.map((x, y) => (8 * x - w2[y]) / (12 * small[i])) }; });
    });
    const M = free.map(() => new Array(n).fill(0)), Q = new Array(n).fill(0), fast = Math.max(...v.map((x, i) => Math.abs(x) / small[i])), dt = fast > 1e-9 ? 4 / fast : 0, ahead = dt && pose(shift(q, v, dt)), behind = dt && pose(shift(q, v, -dt)), inertia = [];
    let kinetic = 0, potential = 0;
    bodies.forEach((b, k) => {
      const R = now[k].R, RI = R.map((r) => [0, 1, 2].map((j) => r[0] * b.matrix[0][j] + r[1] * b.matrix[1][j] + r[2] * b.matrix[2][j])), I = RI.map((r) => [0, 1, 2].map((j) => dot(r, R[j]))), w = [0, 0, 0], c = [0, 0, 0];
      inertia.push(I);
      for (let i = 0; i < n; i++) for (let x = 0; x < 3; x++) { w[x] += J[i][k].w[x] * v[i]; c[x] += J[i][k].c[x] * v[i]; }
      let acc = [0, 0, 0], spin = [0, 0, 0];
      if (dt) { acc = [0, 1, 2].map((x) => (ahead[k].c[x] - 2 * now[k].c[x] + behind[k].c[x]) / dt ** 2); const a = between(now[k].R, ahead[k].R), z = between(behind[k].R, now[k].R); spin = a.map((x, y) => (x - z[y]) / dt ** 2); }
      const turn = times(I, spin).map((x, y) => x + cross(w, times(I, w))[y]);
      for (let i = 0; i < n; i++) {
        const Iw = times(I, J[i][k].w);
        for (let j = 0; j <= i; j++) { const s = b.mass * dot(J[i][k].c, J[j][k].c) + dot(Iw, J[j][k].w); M[i][j] += s; if (i !== j) M[j][i] += s; }
        Q[i] += b.mass * dot(J[i][k].c, gravity) - b.mass * dot(J[i][k].c, acc) - dot(J[i][k].w, turn);
      }
      kinetic += (b.mass * dot(c, c) + dot(w, times(I, w))) / 2;
      potential -= b.mass * dot(gravity, now[k].c);
    });
    return { now, J, M, Q, kinetic, potential };
  };
  const step = 1 / 600, limitsOf = (x, i) => { const j = joints.get(x.joint), k = KEYS[x.key]; return [j[k.min], j[k.max]].map((v) => (Number.isFinite(v) ? v * unit[i] : null)); }, limits = free.map(limitsOf);
  const effort = new Array(n).fill(0);
  const acceleration = (q, v, time) => {
    const t = terms(q, v), Q = [...t.Q];
    effort.fill(0);
    // O peso de cada movimento sozinho regula motores e batentes: firmes sem estourar o passo de tempo
    const own = t.M.map((r, i) => r[i]);
    free.forEach((x, i) => {
      Q[i] -= friction * (x.turn ? NEWTON / RAD : NEWTON) * v[i];
      for (const d of drives) {
        if (d.joint !== x.joint || d.key !== x.key) continue;
        let push = 0;
        if (d.kind === "torque") push = d.value * NEWTON;
        else if (d.kind === "spring") { push = (-d.rate * (q[i] / unit[i] - (d.rest || 0)) - ((d.damping || 0) * v[i]) / unit[i]) * NEWTON; t.potential += (d.rate * NEWTON * (q[i] / unit[i] - (d.rest || 0)) ** 2 * unit[i]) / 2; }
        else { const top = d.limit > 0 ? d.limit * NEWTON : Infinity; push = Math.max(-top, Math.min(top, (own[i] * 90 * (d.speed * unit[i] - v[i])) - Q[i])); }
        effort[i] += push / NEWTON;
        Q[i] += push;
      }
      const [a, b] = limits[i], k = own[i] * 120 ** 2, c = own[i] * 2 * 120 * (1 - bounce) * 0.8;
      if (a !== null && q[i] < a) Q[i] += Math.max(0, k * (a - q[i]) - c * v[i]);
      if (b !== null && q[i] > b) Q[i] -= Math.max(0, k * (q[i] - b) + c * v[i]);
    });
    for (const f of forces) {
      if (time < (f.from || 0) || time > (f.to ?? Infinity)) continue;
      const k = bodies.findIndex((b) => b.id === f.id);
      if (k < 0) continue;
      const arm = times(t.now[k].R, f.at.map((x, y) => x - bodies[k].center[y])), F = (f.follow ? times(t.now[k].R, f.force) : f.force).map((x) => x * NEWTON);
      for (let i = 0; i < n; i++) { const w = cross(t.J[i][k].w, arm); Q[i] += dot(F, t.J[i][k].c.map((x, y) => x + w[y])); }
    }
    return { a: linear(t.M, Q), t };
  };
  let q = [...q0], v = free.map((x, i) => (speeds[`${x.joint}.${x.key}`] || 0) * unit[i]), time = 0;
  const frames = [], series = [], every = Math.max(1, Math.round(1 / fps / step)), total = Math.ceil(seconds / step), moving = state.features.map((f) => f.id);
  for (let s = 0; s <= total; s++) {
    const a1 = acceleration(q, v, time);
    if (s % every === 0) {
      const push = [...effort];
      pose(q);
      frames.push(state.features.map((f) => [...f.position, ...f.rotation]));
      series.push({ time, q: q.map((x, i) => x / unit[i]), v: v.map((x, i) => x / unit[i]), push, kinetic: a1.t.kinetic / 1e9, potential: a1.t.potential / 1e9 });
      progress(s / total);
    }
    // Runge-Kutta de quarta ordem
    const v2 = shift(v, a1.a, step / 2), a2 = acceleration(shift(q, v, step / 2), v2, time + step / 2), v3 = shift(v, a2.a, step / 2), a3 = acceleration(shift(q, v2, step / 2), v3, time + step / 2), v4 = shift(v, a3.a, step), a4 = acceleration(shift(q, v3, step), v4, time + step);
    q = q.map((x, i) => x + (step / 6) * (v[i] + 2 * v2[i] + 2 * v3[i] + v4[i]));
    v = v.map((x, i) => x + (step / 6) * (a1.a[i] + 2 * a2.a[i] + 2 * a3.a[i] + a4.a[i]));
    time += step;
    if (q.some((x) => !Number.isFinite(x)) || v.some((x) => Math.abs(x) > 1e7)) throw new Error("o movimento disparou: confira as forças, as molas e as massas");
  }
  return { free, ids: moving, frames, series, fps: 1 / (every * step) };
}
