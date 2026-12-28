// Imagens de referência (deitadas na grade ou em qualquer plano): clicar seleciona, arrastar move no
// próprio plano, os cantos redimensionam, a alça redonda gira; setas movem e anéis inclinam em 3D.
import * as THREE from "../../../../vendor/three/three.module.js";

export function createRefImages({ scene, camera, el, canvas, render, ray, blocked, snap, onEvent, gizmo }) {
  const group = new THREE.Group();
  scene.add(group);
  const meshes = new Map(); // id → malha
  const textures = new Map(); // url → textura
  const loader = new THREE.TextureLoader();
  const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let items = [];
  let selected = null;
  let handled = null; // { id, mode }: imagem com as setas (translate) ou os anéis (rotate)
  let drag = null;

  const handles = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((corner) => {
    const node = document.createElement("div");
    node.className = "m3d-img-handle";
    node.hidden = true;
    node.corner = corner;
    el.appendChild(node);
    return node;
  });
  const knob = document.createElement("div");
  knob.className = "m3d-img-handle m3d-img-rotate";
  knob.title = "Arraste para girar (Shift: de 15 em 15°)";
  knob.hidden = true;
  el.appendChild(knob);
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

  const orient = (item) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...[item.rx, item.ry, item.rot].map((v) => THREE.MathUtils.degToRad(v || 0))));
  const centerOf = (item) => new THREE.Vector3(item.x, item.y, (item.z || 0) + 0.05);
  // Ponto da imagem: (±1, ±1) são os cantos
  const pointOf = (item, x, y) => new THREE.Vector3((x * item.w) / 2, (y * item.h) / 2, 0).applyQuaternion(orient(item)).add(centerOf(item));
  const corners = (item) => handles.map(({ corner: [x, y] }) => pointOf(item, x, y));
  const onScreen = (point) => {
    const p = point.project(camera);
    return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight, behind: p.z > 1 };
  };

  // Acompanha a câmera: alças nos cantos da imagem escolhida
  const update = () => {
    const item = items.find((i) => i.id === selected);
    const ringed = item && handled?.id === item.id && !blocked.tool() ? meshes.get(item.id) : null;
    if (ringed && gizmo) {
      if (gizmo.mode !== handled.mode) gizmo.setMode(handled.mode);
      gizmo.setTranslationSnap(snap() || null);
    }
    if (gizmo && gizmo.object !== (ringed || undefined)) {
      if (ringed) gizmo.attach(ringed);
      else if (gizmo.object) gizmo.detach();
    }
    outline.visible = !!item;
    if (item) outline.geometry.setFromPoints(corners(item));
    handles.forEach((node, i) => {
      if (!item) { node.hidden = true; return; }
      const p = onScreen(corners(item)[i]);
      node.hidden = p.behind;
      node.style.left = `${p.x}px`;
      node.style.top = `${p.y}px`;
    });
    knob.hidden = !item;
    if (!item) return;
    // A alça de girar fica um pouco para fora do meio do lado de cima
    const top = onScreen(pointOf(item, 0, 1)), center = onScreen(pointOf(item, 0, 0));
    const length = Math.hypot(top.x - center.x, top.y - center.y) || 1;
    knob.hidden = top.behind;
    knob.style.left = `${top.x + ((top.x - center.x) / length) * 26}px`;
    knob.style.top = `${top.y + ((top.y - center.y) / length) * 26}px`;
  };

  const place = (mesh, item) => {
    // Cada uma um pouco acima da anterior: sobrepostas não tremem
    mesh.position.set(item.x, item.y, (item.z || 0) + 0.02 + items.indexOf(item) * 0.03);
    mesh.scale.set(item.w, item.h, 1);
    mesh.quaternion.copy(orient(item));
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
    if (handled?.id !== id) handled = null;
    update();
    render();
    onEvent({ type: "select", id });
  };

  // Ponto do plano da própria imagem sob o ponteiro
  const planePoint = (item, x, y) => {
    aim(x, y);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(orient(item)), centerOf(item));
    return ray.ray.intersectPlane(plane, new THREE.Vector3());
  };

  // Pelas setas ou pelos anéis: a posição e a orientação da malha vão para a imagem
  gizmo?.addEventListener("objectChange", () => {
    const item = items.find((i) => i.id === gizmo.object?.userData.id);
    if (!item) return;
    if (gizmo.mode === "translate") {
      const p = gizmo.object.position;
      const round = (v) => Math.round(v * 1000) / 1000 || 0;
      [item.x, item.y, item.z] = [round(p.x), round(p.y), round(p.z - 0.02 - items.indexOf(item) * 0.03)];
      return update();
    }
    const { x, y, z } = gizmo.object.rotation;
    [item.rx, item.ry, item.rot] = [x, y, z].map((v) => Math.round(THREE.MathUtils.radToDeg(v) * 100) / 100 || 0);
    update();
  });
  gizmo?.addEventListener("dragging-changed", (e) => {
    const item = items.find((i) => i.id === gizmo.object?.userData.id);
    if (!item) return;
    if (e.value) { drag = { rings: true }; return; }
    drag = null;
    // Inclinada, ela não fica enterrada na grade: sobe até a borda de baixo encostar
    const low = Math.min(...corners(item).map((p) => p.z)) - 0.05;
    if (gizmo.mode === "rotate" && low < 0) item.z = Math.round(((item.z || 0) - low) * 1000) / 1000;
    place(gizmo.object, item);
    update();
    render();
    onEvent({ type: "change", item: { ...item } });
  });

  // Mover a imagem escolhida ou redimensionar pelo canto. Captura antes da órbita da câmera.
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || blocked.tool()) return;
    // Sobre um anel o arraste é dele. No toque não há "passar por cima", então confere aqui mesmo
    if (gizmo?.object) {
      gizmo.pointerHover(gizmo._getPointer(e));
      if (gizmo.axis) return;
    }
    const item = items.find((i) => i.id === selected);
    const start = item && planePoint(item, e.clientX, e.clientY);
    if (!item || !start) return;
    if (e.target === knob) {
      const inverse = orient(item).invert();
      const local = start.clone().sub(centerOf(item)).applyQuaternion(inverse);
      drag = { item, rotate: Math.atan2(local.y, local.x), from: item.rot || 0, inverse };
    } else if (handles.includes(e.target)) {
      const [x, y] = e.target.corner;
      const opposite = pointOf(item, -x, -y);
      drag = { item, resize: [x, y], fixed: opposite, ratio: item.w / item.h };
    } else if (e.target === canvas && !blocked.part(e) && hitAt(e.clientX, e.clientY) === item.id) {
      drag = { item, start, from: [item.x, item.y, item.z || 0] };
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
    const { item } = drag;
    if (!item) return;
    const point = planePoint(item, e.clientX, e.clientY);
    if (!point) return;
    const step = snap();
    const round = (v) => Math.round((step ? Math.round(v / step) * step : v) * 1000) / 1000;
    if (drag.rotate !== undefined) {
      const local = point.clone().sub(centerOf(item)).applyQuaternion(drag.inverse);
      const angle = drag.from + THREE.MathUtils.radToDeg(Math.atan2(local.y, local.x) - drag.rotate);
      // Gruda nos ângulos retos; com Shift, de 15 em 15 graus
      const quarter = Math.round(angle / 90) * 90;
      const next = e.shiftKey ? Math.round(angle / 15) * 15 : Math.abs(angle - quarter) < 3 ? quarter : Math.round(angle);
      item.rot = ((next % 360) + 360) % 360;
    } else if (drag.resize) {
      const [sx, sy] = drag.resize;
      // Proporção mantida: o ponteiro é projetado na diagonal da imagem
      const [dx, dy] = [sx * drag.ratio, sy];
      const local = point.clone().sub(drag.fixed).applyQuaternion(orient(item).invert());
      const along = (local.x * dx + local.y * dy) / (dx * dx + dy * dy);
      const w = Math.max(5, round(along * drag.ratio));
      item.w = w;
      item.h = w / drag.ratio;
      const center = new THREE.Vector3((sx * item.w) / 2, (sy * item.h) / 2, 0).applyQuaternion(orient(item)).add(drag.fixed);
      [item.x, item.y, item.z] = [center.x, center.y, Math.round((center.z - 0.05) * 1000) / 1000 || 0];
    } else {
      [item.x, item.y, item.z] = [0, 1, 2].map((i) => round(drag.from[i] + point.getComponent(i) - drag.start.getComponent(i)));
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
    // Liga (ou desliga) as setas de mover ou os anéis de girar na imagem
    spatial(id, mode) {
      handled = handled?.id === id && handled.mode === mode ? null : { id, mode };
      if (handled) select(id);
      update();
      render();
    },
    // items: [{ id, url, x, y, z, w, h, rx, ry, rot }] — só as que aparecem na cena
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
