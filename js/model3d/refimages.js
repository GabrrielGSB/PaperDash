// Imagens de referência deitadas na grade: clicar seleciona, arrastar move, os cantos redimensionam.
import * as THREE from "../../vendor/three/three.module.js";

export function createRefImages({ scene, camera, el, canvas, render, ray, blocked, snap, onEvent }) {
  const group = new THREE.Group();
  scene.add(group);
  const meshes = new Map(); // id → malha
  const textures = new Map(); // url → textura
  const loader = new THREE.TextureLoader();
  const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let items = [];
  let selected = null;

  const handles = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((corner) => {
    const node = document.createElement("div");
    node.className = "m3d-img-handle";
    node.hidden = true;
    node.corner = corner;
    el.appendChild(node);
    return node;
  });
  const outline = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false }));
  outline.visible = false;
  outline.renderOrder = 8;
  outline.frustumCulled = false;
  scene.add(outline);

  const texture = (url) => {
    if (!textures.has(url)) {
      const t = loader.load(url, () => render());
      t.colorSpace = THREE.SRGBColorSpace;
      textures.set(url, t);
    }
    return textures.get(url);
  };

  const corners = (item) => handles.map(({ corner: [x, y] }) => new THREE.Vector3(item.x + (x * item.w) / 2, item.y + (y * item.h) / 2, 0.05));

  // Acompanha a câmera: alças nos cantos da imagem escolhida
  const update = () => {
    const item = items.find((i) => i.id === selected);
    outline.visible = !!item;
    if (item) outline.geometry.setFromPoints(corners(item));
    handles.forEach((node, i) => {
      if (!item) { node.hidden = true; return; }
      const p = corners(item)[i].project(camera);
      node.hidden = p.z > 1;
      node.style.left = `${((p.x + 1) / 2) * canvas.clientWidth}px`;
      node.style.top = `${((1 - p.y) / 2) * canvas.clientHeight}px`;
    });
  };

  const place = (mesh, item) => {
    // Cada uma um pouco acima da anterior: sobrepostas não tremem
    mesh.position.set(item.x, item.y, 0.02 + items.indexOf(item) * 0.03);
    mesh.scale.set(item.w, item.h, 1);
  };

  const aim = (x, y) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
  };
  const groundAt = (x, y) => {
    aim(x, y);
    const point = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return point ? [point.x, point.y] : null;
  };
  const hitAt = (x, y) => {
    aim(x, y);
    return ray.intersectObjects(group.children, false)[0]?.object.userData.id || null;
  };

  const select = (id) => {
    if (selected === id) return;
    selected = id;
    update();
    render();
    onEvent({ type: "select", id });
  };

  // Mover a imagem escolhida ou redimensionar pelo canto. Captura antes da órbita da câmera.
  let drag = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || blocked.tool()) return;
    const item = items.find((i) => i.id === selected);
    const start = groundAt(e.clientX, e.clientY);
    if (!item || !start) return;
    if (handles.includes(e.target)) {
      const [x, y] = e.target.corner;
      drag = { item, resize: [x, y], fixed: [item.x - (x * item.w) / 2, item.y - (y * item.h) / 2], ratio: item.w / item.h };
    } else if (e.target === canvas && !blocked.part(e) && hitAt(e.clientX, e.clientY) === item.id) {
      drag = { item, start, from: [item.x, item.y] };
    } else return;
    drag.id = e.pointerId;
    drag.before = JSON.stringify(item);
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture?.(e.pointerId);
  }, true);
  el.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    const point = groundAt(e.clientX, e.clientY);
    if (!point) return;
    const step = snap();
    const round = (v) => Math.round((step ? Math.round(v / step) * step : v) * 1000) / 1000;
    const { item } = drag;
    if (drag.resize) {
      const [sx, sy] = drag.resize;
      // Proporção mantida: o ponteiro é projetado na diagonal da imagem
      const [dx, dy] = [sx * drag.ratio, sy];
      const along = ((point[0] - drag.fixed[0]) * dx + (point[1] - drag.fixed[1]) * dy) / (dx * dx + dy * dy);
      const w = Math.max(5, round(along * drag.ratio));
      item.w = w;
      item.h = w / drag.ratio;
      item.x = drag.fixed[0] + (sx * item.w) / 2;
      item.y = drag.fixed[1] + (sy * item.h) / 2;
    } else {
      item.x = round(drag.from[0] + point[0] - drag.start[0]);
      item.y = round(drag.from[1] + point[1] - drag.start[1]);
    }
    place(meshes.get(item.id), item);
    update();
    render();
  }, true);
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    const { item, before } = drag;
    drag = null;
    if (JSON.stringify(item) !== before) onEvent({ type: "change", item: { ...item } });
  };
  el.addEventListener("pointerup", release, true);
  el.addEventListener("pointercancel", release, true);

  return {
    update,
    groundAt,
    select,
    hitAt,
    // items: [{ id, url, x, y, w, h }] — só as que aparecem na cena
    set(next) {
      if (drag) return;
      items = next.map((i) => ({ ...i }));
      for (const [id, mesh] of meshes) {
        if (items.some((i) => i.id === id)) continue;
        group.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        meshes.delete(id);
      }
      for (const item of items) {
        let mesh = meshes.get(item.id);
        if (!mesh) {
          mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
            map: texture(item.url), transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1,
          }));
          mesh.userData.id = item.id;
          meshes.set(item.id, mesh);
          group.add(mesh);
        }
        place(mesh, item);
      }
      if (selected && !items.some((i) => i.id === selected)) select(null);
      update();
      render();
    },
  };
}
