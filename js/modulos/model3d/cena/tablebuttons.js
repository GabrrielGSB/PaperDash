// Botões 2D deitados na mesa de trabalho. Clique no botão: faz a ação; arraste: muda de lugar;
// puxe o quadradinho do canto: muda o tamanho. Posição e tamanho ficam guardados.
import * as THREE from "../../../../vendor/three/three.module.js";

const KEY = "paperdash-model3d-table-buttons";

// Janelinha de tutorial de um botão, aberta perto do ponteiro dentro de `room`. Fecha no ×, no Esc ou fora
let tutorial = null;
const outside = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !tutorial?.contains(e.target)) { if (e.type === "keydown") { e.preventDefault(); e.stopPropagation(); } closeTutorial(); } };
function closeTutorial() {
  tutorial?.remove();
  tutorial = null;
  window.removeEventListener("pointerdown", outside, true);
  window.removeEventListener("keydown", outside, true);
}
export function showTutorial(room, e, title, text, items) {
  closeTutorial();
  tutorial = document.createElement("div");
  tutorial.className = "m3d-tutorial";
  tutorial.setAttribute("role", "dialog");
  tutorial.setAttribute("aria-label", `Como usar: ${title}`);
  tutorial.innerHTML = `<header><b>${title}</b><button type="button" title="Fechar" aria-label="Fechar">×</button></header>
    <p>${text}</p><ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  room.appendChild(tutorial);
  const area = room.getBoundingClientRect();
  tutorial.style.left = `${Math.max(8, Math.min(area.width - tutorial.offsetWidth - 8, e.clientX - area.left + 14))}px`;
  tutorial.style.top = `${Math.max(8, Math.min(area.height - tutorial.offsetHeight - 8, e.clientY - area.top - tutorial.offsetHeight - 14))}px`;
  tutorial.querySelector("button").addEventListener("click", closeTutorial);
  for (const type of ["pointerdown", "pointerup", "contextmenu", "wheel"]) tutorial.addEventListener(type, (ev) => ev.stopPropagation());
  window.addEventListener("pointerdown", outside, true);
  window.addEventListener("keydown", outside, true);
  return closeTutorial;
}

/* O que cada botão da mesa tem de próprio: onde nasce, o desenho do ícone (256×256) e o tutorial */
const BUTTONS = {
  time: {
    home: { x: -28, y: -112, size: 18 },
    // Relógio com o triângulo de tocar
    face(g) {
      g.beginPath();
      g.arc(128, 128, 84, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = g.strokeStyle = "#fbbf24";
      g.beginPath();
      g.moveTo(108, 90);
      g.lineTo(168, 128);
      g.lineTo(108, 166);
      g.closePath();
      g.fill();
      g.stroke();
    },
    title: "Animação",
    text: "Faz os parâmetros mudarem com o tempo e mostra as peças se movendo, sem alterar o modelo.",
    tips: [
      "<kbd>+ Tempo</kbd> cria um intervalo: de, até e a cada quantos segundos",
      "Ligue um parâmetro ao tempo: <kbd>largura = 20 + 5*t</kbd>",
      "<kbd>▶</kbd> calcula os instantes e toca; <kbd>■</kbd> para",
      "Só se move o que usa parâmetros em cotas de esboço",
    ],
  },
  center: {
    // De fábrica, na borda da frente da mesa
    home: { x: 0, y: -112, size: 18 },
    // Quatro setas apontando para um ponto
    face(g) {
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(128, 128);
        g.rotate((i * Math.PI) / 2);
        g.beginPath();
        g.moveTo(0, -92);
        g.lineTo(0, -46);
        g.moveTo(-22, -66);
        g.lineTo(0, -44);
        g.lineTo(22, -66);
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(128, 128, 17, 0, Math.PI * 2);
      g.fill();
    },
    title: "Centralizar peças",
    text: "Junta as peças no meio da mesa, sem encostar, com o centro de massa de todas no centro.",
    tips: ["<kbd>Clique</kbd> centraliza todas as peças", "<kbd>Shift</kbd> + <kbd>clique</kbd> centraliza só as selecionadas"],
  },
  params: {
    home: { x: 28, y: -112, size: 18 },
    // "fx"
    face(g) {
      g.lineWidth = 18;
      g.stroke(new Path2D("M122 56c-28-8-40 6-44 34l-14 96c-4 22-14 28-30 22M50 108h62"));
      g.strokeStyle = "#fbbf24";
      g.lineWidth = 20;
      g.stroke(new Path2D("M134 116l72 80M206 116l-72 80"));
    },
    title: "Parâmetros",
    text: "Medidas com nome, usadas nas cotas do esboço. Mudou o parâmetro, as peças que o usam mudam junto.",
    tips: [
      "<kbd>Clique</kbd> abre ou fecha a janela",
      "Escreva <kbd>largura = 40</kbd> e <kbd>Enter</kbd>; o valor se edita na linha e o × apaga",
      "Na caixa de uma cota vale número, fórmula (<kbd>largura/2 + 5</kbd>) ou <kbd>nome = valor</kbd>",
      "Contas: + - * / ^, sqrt, abs, round, min e max (separados por ;), sin, cos, tan e pi",
    ],
  },
};

export function createTableButtons({ id, scene, camera, el, canvas, parts, render, enabled, onPress }) {
  const spec = BUTTONS[id];
  const stored = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; }
  };
  const state = { ...spec.home, ...stored()[id] };

  const draw = () => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#4f46e5";
    g.beginPath();
    g.roundRect(8, 8, 240, 240, 52);
    g.fill();
    g.strokeStyle = "#fff";
    g.fillStyle = "#fff";
    g.lineWidth = 16;
    g.lineCap = g.lineJoin = "round";
    spec.face(g);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  };

  const flat = (params) => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...params }));
  const button = flat({ map: draw(), opacity: 0.85 });
  const grip = flat({ color: 0xf59e0b });
  const group = new THREE.Group();
  group.add(button, grip);
  scene.add(group);
  grip.visible = false;

  const place = () => {
    button.position.set(state.x, state.y, 0.05);
    button.scale.set(state.size, state.size, 1);
    const side = Math.max(3, state.size * 0.24);
    grip.position.set(state.x + state.size / 2, state.y - state.size / 2, 0.1);
    grip.scale.set(side, side, 1);
    render();
  };
  place();

  const ray = new THREE.Raycaster();
  const floor = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const aim = (e) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  };
  const onFloor = (e) => {
    aim(e);
    return ray.ray.intersectPlane(floor, new THREE.Vector3());
  };
  // "button", "grip" ou nada; uma peça na frente tem a vez
  const hit = (e) => {
    if (e.target !== canvas || !enabled()) return null;
    aim(e);
    const found = ray.intersectObjects(grip.visible ? [grip, button] : [button], false)[0];
    if (!found) return null;
    const solid = ray.intersectObjects(parts.children.filter((m) => m.visible), false)[0];
    if (solid && solid.distance < found.distance) return null;
    return found.object === grip ? "grip" : "button";
  };

  let drag = null;
  let over = null;
  const hover = (what) => {
    if (what === over) return;
    over = what;
    grip.visible = !!what;
    button.material.opacity = what ? 1 : 0.85;
    el.style.cursor = what === "grip" ? "nwse-resize" : what ? "pointer" : "";
    render();
  };

  // Botão direito sobre o botão: a janelinha que ensina a usar
  const openTutorial = (e) => showTutorial(el, e, spec.title, spec.text, [
    ...spec.tips,
    "<kbd>Arraste</kbd> o botão para mudar de lugar",
    "<kbd>Puxe o canto</kbd> para mudar o tamanho",
    "Para escondê-lo: engrenagem → Botões da mesa",
  ]);
  el.addEventListener("contextmenu", (e) => { if (e.target === el || hit(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  el.addEventListener("pointerdown", (e) => {
    const what = e.button === 0 || e.button === 2 ? hit(e) : null;
    if (!what) return;
    if (e.button === 2) {
      e.preventDefault();
      e.stopImmediatePropagation();
      // O soltar também fica com o botão, para o menu da cena não abrir junto
      el.setPointerCapture(e.pointerId);
      drag = { what: "help", x: e.clientX, y: e.clientY, moved: false };
      return;
    }
    const at = onFloor(e);
    if (!at) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    el.setPointerCapture(e.pointerId);
    hover(what);
    drag = { what, x: e.clientX, y: e.clientY, dx: state.x - at.x, dy: state.y - at.y, left: state.x - state.size / 2, top: state.y + state.size / 2, moved: false };
  }, true);

  el.addEventListener("pointermove", (e) => {
    if (!drag) return hover(e.buttons ? over : hit(e));
    e.stopImmediatePropagation();
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 5) return;
    drag.moved = true;
    if (drag.what === "help") return;
    const at = onFloor(e);
    if (!at) return;
    if (drag.what === "grip") {
      // O canto de cima à esquerda fica parado
      state.size = Math.min(60, Math.max(8, Math.max(at.x - drag.left, drag.top - at.y)));
      state.x = drag.left + state.size / 2;
      state.y = drag.top - state.size / 2;
    } else {
      state.x = Math.min(200, Math.max(-200, at.x + drag.dx));
      state.y = Math.min(200, Math.max(-200, at.y + drag.dy));
    }
    place();
  }, true);

  const end = (e, press) => {
    if (!drag) return;
    e.stopImmediatePropagation();
    const { what, moved } = drag;
    drag = null;
    if (what === "help") {
      if (press && !moved) openTutorial(e);
      return;
    }
    if (moved) localStorage.setItem(KEY, JSON.stringify({ ...stored(), [id]: state }));
    else if (press && what === "button") onPress(id, e.shiftKey);
  };
  el.addEventListener("pointerup", (e) => end(e, true), true);
  el.addEventListener("pointercancel", (e) => end(e, false), true);
  el.addEventListener("pointerleave", () => { if (!drag) hover(null); });

  // Onde o botão está na tela (para uma janela surgir dele)
  const rect = () => {
    const area = canvas.getBoundingClientRect(), half = state.size / 2;
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([dx, dy]) => {
      const p = new THREE.Vector3(state.x + dx, state.y + dy, 0).project(camera);
      return [area.left + ((p.x + 1) / 2) * area.width, area.top + ((1 - p.y) / 2) * area.height];
    });
    const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  };

  return { group, rect };
}
