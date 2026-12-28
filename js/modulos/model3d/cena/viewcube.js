// Cubo de navegação (como o do Fusion 360): acompanha a câmera, gira ao arrastar e
// leva a vista para a face, aresta ou quina clicada. Cubo em CSS, mundo com Z para cima.
import * as THREE from "../../../../vendor/three/three.module.js";

// nome, normal, direita e baixo de cada face, em coordenadas do mundo
const FACES = [
  ["FRENTE", [0, -1, 0], [1, 0, 0], [0, 0, -1]],
  ["TRÁS", [0, 1, 0], [-1, 0, 0], [0, 0, -1]],
  ["DIREITA", [1, 0, 0], [0, 1, 0], [0, 0, -1]],
  ["ESQUERDA", [-1, 0, 0], [0, -1, 0], [0, 0, -1]],
  ["TOPO", [0, 0, 1], [1, 0, 0], [0, -1, 0]],
  ["BASE", [0, 0, -1], [1, 0, 0], [0, 1, 0]],
];
const HALF = 38; // metade da aresta do cubo, em px (igual ao CSS)
const HOME = [0.6, -0.74, 0.54];

export function createViewCube(camera, controls) {
  const el = document.createElement("div");
  el.className = "m3d-cube";
  el.innerHTML = `<button type="button" class="m3d-cube-home" title="Vista 3D inicial" aria-label="Vista 3D inicial">
      <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 11l8-7 8 7M6 10v9h12v-9"/></svg>
    </button><div class="m3d-cube-box"></div>`;
  const box = el.querySelector(".m3d-cube-box");

  const faces = FACES.map(([label, n, r, d]) => {
    const face = document.createElement("div");
    face.className = "m3d-cube-face";
    // 9 áreas: centro = face, lados = arestas, cantos = quinas
    for (const j of [-1, 0, 1]) {
      for (const i of [-1, 0, 1]) {
        const cell = document.createElement("i");
        cell.dataset.dir = n.map((v, k) => v + i * r[k] + j * d[k]).join(",");
        face.appendChild(cell);
      }
    }
    face.insertAdjacentHTML("beforeend", `<span>${label}</span>`);
    box.appendChild(face);
    return { face, n, r, d };
  });

  const inverse = new THREE.Quaternion();
  const toCss = (v) => {
    const p = new THREE.Vector3(...v).applyQuaternion(inverse);
    return [p.x, -p.y, p.z];
  };
  const update = () => {
    inverse.copy(camera.quaternion).invert();
    for (const { face, n, r, d } of faces) {
      const nn = toCss(n);
      face.hidden = nn[2] < 0.02;
      if (face.hidden) continue;
      face.style.transform = `matrix3d(${[...toCss(r), 0, ...toCss(d), 0, ...nn, 0, ...nn.map((v) => v * HALF), 1].join(",")})`;
      face.style.filter = `brightness(${0.78 + 0.22 * nn[2]})`;
    }
  };

  const offset = () => camera.position.clone().sub(controls.target);
  const moveTo = (dir) => {
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };

  let frame = 0;
  const lookFrom = (dir) => {
    cancelAnimationFrame(frame);
    const dist = offset().length();
    const from = offset().normalize();
    // Topo e base: um desvio mínimo mantém a orientação (a câmera não pode olhar exatamente pelo eixo Z)
    const to = new THREE.Vector3(...dir);
    if (!to.x && !to.y) to.y = -0.001;
    to.normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 300));
      const q = new THREE.Quaternion().slerp(turn, t * t * (3 - 2 * t));
      moveTo((t < 1 ? from.clone().applyQuaternion(q) : to.clone()).multiplyScalar(dist));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const highlight = (dir) => box.querySelectorAll("i").forEach((c) => c.classList.toggle("hot", c.dataset.dir === dir));

  // Arrastar gira a câmera; clique sem arrastar vai para a vista escolhida
  let drag = null;
  box.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    cancelAnimationFrame(frame);
    drag = { x: e.clientX, y: e.clientY, moved: false, dir: e.target.dataset.dir };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => {
    if (!drag) return highlight(e.target.dataset.dir);
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const v = offset();
    const radius = v.length();
    const theta = Math.atan2(v.y, v.x) - dx * 0.012;
    const phi = Math.min(Math.PI - 0.001, Math.max(0.001, Math.acos(v.z / radius) - dy * 0.012));
    moveTo(new THREE.Vector3(Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi)).multiplyScalar(radius));
  });
  box.addEventListener("pointerup", () => {
    if (drag && !drag.moved && drag.dir) lookFrom(drag.dir.split(",").map(Number));
    drag = null;
  });
  box.addEventListener("pointercancel", () => { drag = null; });
  box.addEventListener("pointerleave", () => highlight(null));
  el.querySelector(".m3d-cube-home").addEventListener("click", () => lookFrom(HOME));

  controls.addEventListener("change", update);
  controls.update();
  update();
  return el;
}
