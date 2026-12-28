// Régua no estilo do Tinkercad: fica na grade; com uma peça selecionada mostra as três
// medidas dela e a distância até a origem da régua. Os números podem ser editados.
import * as THREE from "../../../../vendor/three/three.module.js";

const LENGTH = 100; // mm de cada braço
const round = (v) => Math.round(v * 1000) / 1000 || 0;
const text = (v) => String(round(v)).replace(".", ",");

export function createRuler({ scene, camera, el, boundsOf, onMove, onMenu, onEdit, pointOnGround, render }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  // Os dois braços, com traço a cada 5 mm (maior a cada 10)
  const marks = [];
  const line = (ax, ay, bx, by) => marks.push(ax, ay, 0.1, bx, by, 0.1);
  line(0, 0, LENGTH, 0);
  line(0, 0, 0, LENGTH);
  for (let v = 5; v <= LENGTH; v += 5) {
    const size = v % 10 ? 2 : 4;
    line(v, 0, v, -size);
    line(0, v, -size, v);
  }
  const ticks = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfacc15 }));
  ticks.geometry.setAttribute("position", new THREE.Float32BufferAttribute(marks, 3));
  group.add(ticks);
  const strip = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
  for (const [w, h, x, y] of [[LENGTH + 8, 8, (LENGTH - 8) / 2, -4], [8, LENGTH, -4, LENGTH / 2]]) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), strip);
    plane.position.set(x, y, 0.05);
    group.add(plane);
  }

  // Linhas de cota da peça selecionada, por cima de tudo
  const dims = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }));
  dims.renderOrder = 10;
  dims.frustumCulled = false;
  dims.visible = false;
  scene.add(dims);

  const layer = document.createElement("div");
  layer.className = "m3d-ruler";
  layer.hidden = true;
  el.appendChild(layer);
  const add = (tag, className) => {
    const node = document.createElement(tag);
    node.className = className;
    layer.appendChild(node);
    return node;
  };

  const numbers = [];
  for (let v = 20; v <= LENGTH; v += 20) {
    for (const at of [[v, -8], [-8, v]]) {
      const span = add("span", "m3d-ruler-num");
      span.textContent = v;
      numbers.push([span, at]);
    }
  }

  const handle = add("div", "m3d-ruler-handle");
  handle.title = "Arraste para mover · clique para as opções";
  const close = add("button", "m3d-ruler-close");
  close.type = "button";
  close.textContent = "✕";
  close.title = "Guardar a régua";

  // Caixas de número: w = medida da peça, d = distância até a régua
  const fields = {};
  for (const key of ["w0", "w1", "w2", "d0", "d1", "d2", "g0", "g1", "g2", "c0", "c1", "c2"]) {
    const input = add("input", `m3d-dim ${{ w: "size", d: "dist", g: "gap", c: "mid" }[key[0]]}`);
    input.inputMode = "decimal";
    input.setAttribute("aria-label", `${{ w: "Medida", d: "Distância", g: "Vão", c: "Entre centros" }[key[0]]} em ${"XYZ"[key[1]]}`);
    input.addEventListener("change", () => {
      const value = parseFloat(input.value.replace(",", "."));
      input.blur();
      if (Number.isFinite(value)) onEdit(key[0], Number(key[1]), value, current);
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") input.blur(); });
    input.addEventListener("focus", () => input.select());
    fields[key] = input;
  }

  let origin = null;
  let ids = [];
  let fromCenter = false;
  let modes = {}; // outer: fora a fora · inner: dentro a dentro · mid: centro a centro
  let current = null; // caixa medida no último desenho

  const place = (node, point) => {
    const p = new THREE.Vector3(...point).project(camera);
    node.hidden = p.z > 1;
    node.style.left = `${((p.x + 1) / 2) * el.clientWidth}px`;
    node.style.top = `${((1 - p.y) / 2) * el.clientHeight}px`;
  };

  // Arrastar a bolinha da origem reposiciona a régua; um clique abre as opções
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    let point = null, moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
      moved = true;
      point = pointOnGround(ev.clientX, ev.clientY) || point;
      if (point) { origin = point; render(); }
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      if (point) onMove(point);
      else if (!moved) onMenu(e.clientX, e.clientY);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", end, { once: true });
  });
  handle.addEventListener("contextmenu", (e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); });
  close.addEventListener("click", () => onMove(null));

  return {
    set(nextOrigin, nextIds, center, nextModes) {
      fromCenter = !!center;
      modes = nextModes || {};
      origin = nextOrigin;
      ids = nextIds;
      render();
    },

    // Chamado a cada quadro: acompanha a câmera e as peças
    update() {
      group.visible = !!origin;
      layer.hidden = !origin;
      dims.visible = false;
      current = null;
      Object.values(fields).forEach((f) => { f.style.display = "none"; });
      if (!origin) return;
      camera.updateMatrixWorld();
      const [ox, oy] = origin;
      group.position.set(ox, oy, 0);
      for (const [span, [x, y]] of numbers) place(span, [ox + x, oy + y, 0]);
      place(handle, [ox, oy, 0]);
      place(close, [ox, oy, 0]);

      const boxes = ids.map(boundsOf).filter(Boolean);
      if (!boxes.length) return;
      const min = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i])));
      const max = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i])));
      const size = max.map((v, i) => v - min[i]);
      // Pela borda: até a face mais próxima (na altura, até a base). Pelo centro: até o meio da peça
      const middle = min.map((v, i) => (v + max[i]) / 2);
      const near = fromCenter ? middle
        : [0, 1, 2].map((i) => (i < 2 && Math.abs(max[i] - origin[i]) < Math.abs(min[i] - origin[i]) ? max[i] : min[i]));
      const dist = [near[0] - ox, near[1] - oy, near[2]];
      current = { min, max, size, dist, origin: [ox, oy, 0], fromCenter, single: ids.length === 1 };

      const [x0, y0, z0] = min, [x1, y1, z1] = max;
      const gap = 4;
      const segments = [];
      const show = (key, value, a, b) => {
        segments.push(...a, ...b);
        const field = fields[key];
        field.style.display = "";
        field.readOnly = key[0] === "w" && !current.single;
        if (document.activeElement !== field) field.value = text(value);
        place(field, a.map((v, i) => (v + b[i]) / 2));
      };
      if (modes.inner && boxes.length === 2) {
        // Dentro a dentro: o vão entre as faces que se olham, em cada eixo em que as peças estão separadas
        const [a, b] = boxes;
        const middleOf = (i) => (Math.max(a.min[i], b.min[i]) + Math.min(a.max[i], b.max[i])) / 2;
        current.gaps = [0, 1, 2].map((i) => {
          const forward = a.min[i] + a.max[i] <= b.min[i] + b.max[i];
          const from = forward ? a.max[i] : b.max[i];
          const to = forward ? b.min[i] : a.min[i];
          if (to - from <= 0.0005) return null;
          const start = [0, 1, 2].map(middleOf), end = [...start];
          start[i] = from;
          end[i] = to;
          show(`g${i}`, to - from, start, end);
          // Traços nas pontas, para ver de qual face a qual face vai a medida
          for (const point of [start, end]) {
            const side = i === 2 ? 0 : 2;
            const p = [...point], q = [...point];
            p[side] -= 2;
            q[side] += 2;
            segments.push(...p, ...q);
          }
          return { value: to - from, sign: forward ? 1 : -1 };
        });
      }
      if (modes.outer) {
        show("w0", size[0], [x0, y0 - gap, z0], [x1, y0 - gap, z0]);
        show("w1", size[1], [x1 + gap, y0, z0], [x1 + gap, y1, z0]);
        show("w2", size[2], [x1 + gap, y1, z0], [x1 + gap, y1, z1]);
      }
      if (modes.mid && boxes.length === 2) {
        // Centro a centro: passo a passo em X, Y e Z, do meio de uma peça ao meio da outra
        const [a, b] = boxes.map((box) => box.min.map((v, i) => (v + box.max[i]) / 2));
        const path = [a, [b[0], a[1], a[2]], [b[0], b[1], a[2]], b];
        current.mids = [0, 1, 2].map((i) => {
          const value = Math.abs(b[i] - a[i]);
          if (value <= 0.0005) return null;
          // Desenhado acima das peças, para não se misturar com as outras cotas
          const lift = (point) => [point[0], point[1], i === 2 ? point[2] : z1 + gap];
          show(`c${i}`, value, lift(path[i]), lift(path[i + 1]));
          return { value, sign: Math.sign(b[i] - a[i]) };
        });
        for (const [cx, cy, cz] of [a, b]) segments.push(cx, cy, cz, cx, cy, z1 + gap, cx - 2, cy, cz, cx + 2, cy, cz, cx, cy - 2, cz, cx, cy + 2, cz);
      }
      if (Math.abs(dist[0]) > 0.0005) show("d0", dist[0], [ox, near[1], 0], [near[0], near[1], 0]);
      if (Math.abs(dist[1]) > 0.0005) show("d1", dist[1], [near[0], oy, 0], [near[0], near[1], 0]);
      const up = fromCenter ? near : [x0, y0, z0];
      if (Math.abs(dist[2]) > 0.0005) show("d2", dist[2], [up[0], up[1], 0], up);
      if (fromCenter) {
        // Cruz marcando o centro medido
        const [cx, cy, cz] = middle;
        segments.push(cx - 2, cy, cz, cx + 2, cy, cz, cx, cy - 2, cz, cx, cy + 2, cz, cx, cy, cz - 2, cx, cy, cz + 2);
      }
      dims.geometry.dispose();
      dims.geometry = new THREE.BufferGeometry();
      dims.geometry.setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
      dims.visible = true;
    },
  };
}
