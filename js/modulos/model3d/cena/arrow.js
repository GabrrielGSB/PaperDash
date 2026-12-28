// Seta de ajuste (como no Fusion 360): sai do trecho escolhido e, arrastada, muda o valor do acabamento.
import * as THREE from "../../../../vendor/three/three.module.js";

const GRAB_PX = 14;

export function createArrow({ scene, camera, el, canvas, render }) {
  const material = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0), material);
  const head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16).translate(0, 0.5, 0), material);
  const group = new THREE.Group();
  group.add(shaft, head);
  group.visible = false;
  for (const mesh of [shaft, head]) { mesh.renderOrder = 20; mesh.frustumCulled = false; }
  scene.add(group);

  let info = null; // { point, dir, value, onChange, signed }: com `signed` o valor negativo aponta ao contrário
  let drag = null;
  const state = { over: false };

  // Milímetros por pixel à distância do ponto
  const pixel = () => (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.position.distanceTo(info.point)) / (canvas.clientHeight || 1);
  const ends = () => {
    const px = pixel();
    const length = Math.abs(info.value) + px * 30;
    const way = info.value < 0 ? info.dir.clone().negate() : info.dir;
    return { px, length, way, tip: info.point.clone().addScaledVector(way, length + px * 16) };
  };
  const screen = (p) => {
    const r = canvas.getBoundingClientRect(), s = p.clone().project(camera);
    return [r.left + ((s.x + 1) / 2) * r.width, r.top + ((1 - s.y) / 2) * r.height];
  };

  // Chamado a cada quadro: a seta mantém a espessura na tela com qualquer zoom
  const update = () => {
    group.visible = !!info;
    if (!info) return;
    const { px, length, way } = ends();
    group.position.copy(info.point);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
    const thick = state.over || drag ? 1.5 : 1;
    shaft.scale.set(2 * px * thick, length, 2 * px * thick);
    head.position.y = length;
    head.scale.set(7 * px * thick, 16 * px, 7 * px * thick);
    material.color.set(state.over || drag ? 0xfacc15 : 0x38bdf8);
  };

  const touches = (e) => {
    if (!info) return false;
    const [ax, ay] = screen(info.point), [bx, by] = screen(ends().tip);
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    // Só a metade da ponta agarra: a base fica livre para clicar na própria aresta
    const t = length ? Math.max(0.4, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / length)) : 1;
    return Math.hypot(ax + t * (bx - ax) - e.clientX, ay + t * (by - ay) - e.clientY) <= GRAB_PX;
  };

  // Na captura do contêiner, antes da órbita da câmera e do clique de seleção
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target !== canvas || !touches(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const [ax, ay] = screen(info.point), [bx, by] = screen(info.point.clone().add(info.dir));
    drag = { x: e.clientX, y: e.clientY, value: info.value, step: [bx - ax, by - ay] };
    el.setPointerCapture(e.pointerId);
    render();
  }, true);
  el.addEventListener("pointermove", (e) => {
    if (drag && info) {
      const [sx, sy] = drag.step;
      const size = sx * sx + sy * sy;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      // Seta apontando para a câmera quase não anda na tela: usa o movimento vertical
      const delta = size > 0.25 ? (dx * sx + dy * sy) / size : -dy / 8;
      const next = Math.round((drag.value + delta) * 10) / 10;
      const value = info.signed ? next || info.value : Math.max(0.001, next);
      if (value !== info.value) info.onChange(value);
      return;
    }
    const over = e.target === canvas && !e.buttons && touches(e);
    if (over === state.over) return;
    state.over = over;
    el.style.cursor = over ? "grab" : "";
    render();
  }, true);
  const stop = () => { if (drag) { drag = null; render(); } };
  el.addEventListener("pointerup", stop, true);
  el.addEventListener("pointercancel", stop, true);

  return {
    update,
    active: () => !!drag || state.over,
    set(next) {
      info = next && { ...next, point: new THREE.Vector3(...next.point), dir: new THREE.Vector3(...next.dir).normalize() };
      if (!info) { drag = null; state.over = false; el.style.cursor = ""; }
      render();
    },
  };
}
