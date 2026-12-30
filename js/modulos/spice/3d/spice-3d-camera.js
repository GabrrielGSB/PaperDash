/* =========================================================================
   SPICE Studio 3D — spice-3d-camera.js
   As contas da câmera da bancada, sem tela: os ângulos de cada vista, a
   distância que enquadra uma caixa e o caminho entre duas vistas.
   Uma pose é { theta, phi, dist, target: [x, y, z] }: giro a partir da frente
   (+z), ângulo a partir do alto, distância e ponto olhado. Ângulos em radianos.
   ========================================================================= */
const RAD = Math.PI / 180;
export const FOV = 35;
export const MAX_POLAR = 82 * RAD;
const TOP = 1e-4; // no alto exato a câmera não sabe para que lado fica o "em cima" da tela
const MARGIN = 1.12;

/** Os ângulos de uma vista. aspect é largura ÷ altura da área. */
export function viewAngles(view, aspect) {
  const tall = aspect < 0.9;
  if (view === "topo") return { theta: tall ? 90 * RAD : 0, phi: TOP };
  return { theta: (tall ? 50 : 18) * RAD, phi: 40 * RAD }; // 50° acima da bancada
}

/** Onde a câmera fica numa pose. */
export function positionOf({ theta, phi, dist, target }) {
  const flat = Math.sin(phi) * dist;
  return [target[0] + flat * Math.sin(theta), target[1] + Math.cos(phi) * dist, target[2] + flat * Math.cos(theta)];
}

/** A pose de uma câmera que está em `position` olhando para `target`. */
export function poseOf(position, target) {
  const d = position.map((v, i) => v - target[i]), dist = Math.hypot(...d) || 1;
  return { theta: Math.atan2(d[0], d[2]), phi: Math.max(TOP, Math.acos(Math.min(1, Math.max(-1, d[1] / dist)))), dist, target: [...target] };
}

/** A menor distância em que os 8 cantos da caixa { min, max } cabem na tela, olhando para `target`. */
export function fitDistance({ theta, phi }, { min, max }, target, aspect, fov = FOV) {
  const st = Math.sin(theta), ct = Math.cos(theta), sp = Math.sin(phi), cp = Math.cos(phi);
  const back = [sp * st, cp, sp * ct], right = [ct, 0, -st], up = [-cp * st, sp, -cp * ct];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const tanV = Math.tan((fov / 2) * RAD), tanH = tanV * aspect;
  let dist = 0;
  for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((k) => ((i >> k) & 1 ? max[k] : min[k]) - target[k]);
    dist = Math.max(dist, dot(c, back) + MARGIN * Math.max(Math.abs(dot(c, right)) / tanH, Math.abs(dot(c, up)) / tanV));
  }
  return dist;
}

/** A pose entre `a` e `b`, com t de 0 a 1: gira pelo lado mais curto e aproxima em ritmo constante. */
export function blendPose(a, b, t) {
  const k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, turn = Math.PI * 2;
  const way = ((((b.theta - a.theta + Math.PI) % turn) + turn) % turn) - Math.PI;
  const mix = (x, y) => x + (y - x) * k;
  return { theta: a.theta + way * k, phi: mix(a.phi, b.phi), dist: Math.exp(mix(Math.log(a.dist), Math.log(b.dist))), target: a.target.map((v, i) => mix(v, b.target[i])) };
}
