// Gaiola de uma forma livre na cena: pontos, arestas e faces clicáveis, e as setas que os puxam.
import * as THREE from "../../../../vendor/three/three.module.js";

const VERTEX_PX = 10;
const EDGE_PX = 8;
const COLORS = { face: 0xa78bfa, edge: 0xc4b5fd, crease: 0xfb7185, hot: 0xfacc15 };

export function createFormCage({ scene, camera, el, canvas, render, Gizmo, onDrag }) {
  const holder = new THREE.Group(); // coordenadas da gaiola (lugar, giro e escala da peça)
  const pivot = new THREE.Object3D(); // as setas agem nele; o movimento passa para os pontos escolhidos
  scene.add(holder, pivot);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8);
  const ray = new THREE.Raycaster(), probe = new THREE.Raycaster();
  const disc = document.createElement("canvas");
  disc.width = disc.height = 32;
  const ctx = disc.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.arc(16, 16, 15, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(disc);

  let info = null; // { cage, position, rotation, scale, picked, mode, snap, onPick, onMove, onEnd }
  let wall = null; // as faces da gaiola, para clicar e para saber o que está escondido
  let triangleFace = [];
  let drag = null;

  let gizmo = null;
  if (Gizmo) {
    gizmo = new Gizmo(camera, canvas);
    gizmo.setRotationSnap(THREE.MathUtils.degToRad(5));
    scene.add(gizmo.getHelper());
    gizmo.addEventListener("change", render);
    gizmo.addEventListener("objectChange", () => moved());
    gizmo.addEventListener("dragging-changed", (e) => {
      onDrag(!!e.value);
      if (!info) return;
      if (e.value) {
        pivot.updateMatrixWorld();
        drag = { from: pivot.position.clone(), inverse: pivot.matrixWorld.clone().invert(), start: info.cage.v, moving: vertices(info.picked), changed: false };
        return;
      }
      const done = drag;
      drag = null;
      if (done) info.onEnd(done.changed ? info.cage.v : null);
    });
  }

  // Números dos vértices de tudo o que está escolhido ("v3", "e2-5", "f7")
  const vertices = (picked) => {
    const out = new Set();
    for (const key of picked) {
      const rest = key.slice(1);
      if (key[0] === "v") out.add(Number(rest));
      else if (key[0] === "e") rest.split("-").forEach((i) => out.add(Number(i)));
      else info.cage.f[Number(rest)]?.forEach((i) => out.add(i));
    }
    return out;
  };

  const moved = () => {
    if (!drag || !info) return;
    if (gizmo.mode === "translate" && info.snap) {
      const snapped = (v, i) => drag.from.getComponent(i) + Math.round((v - drag.from.getComponent(i)) / info.snap) * info.snap;
      pivot.position.set(snapped(pivot.position.x, 0), snapped(pivot.position.y, 1), snapped(pivot.position.z, 2));
    }
    pivot.updateMatrixWorld();
    holder.updateMatrixWorld();
    const delta = pivot.matrixWorld.clone().multiply(drag.inverse);
    const local = holder.matrixWorld.clone().invert().multiply(delta).multiply(holder.matrixWorld);
    const v = new THREE.Vector3();
    const next = drag.start.map((p, i) => (drag.moving.has(i) ? v.set(...p).applyMatrix4(local).toArray().map((c) => Math.round(c * 1000) / 1000) : p));
    drag.changed = next.some((p, i) => p.some((c, k) => c !== drag.start[i][k]));
    info.cage = { ...info.cage, v: next };
    build();
    info.onMove(next);
  };

  const clear = () => {
    holder.traverse((o) => {
      if (o === holder) return;
      if (o.geometry !== tube) o.geometry?.dispose();
      o.material?.dispose();
    });
    holder.clear();
    wall = null;
  };

  const lines = (points, color, order, opacity = 1) => {
    if (!points.length) return;
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
    line.renderOrder = order;
    holder.add(line);
  };
  const dots = (points, color, size, order) => {
    if (!points.length) return;
    const cloud = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.PointsMaterial({ color, size: size * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, map: texture, alphaTest: 0.5, transparent: true, depthTest: false }));
    cloud.renderOrder = order;
    holder.add(cloud);
  };
  const mesh = (points, color, opacity, order) => {
    const out = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    out.renderOrder = order;
    holder.add(out);
    return out;
  };

  function build() {
    clear();
    if (!info) return;
    const { cage, picked } = info;
    holder.position.fromArray(info.position);
    holder.rotation.set(...info.rotation.map(THREE.MathUtils.degToRad));
    holder.scale.fromArray(info.scale);
    holder.updateMatrixWorld(true);
    const point = cage.v.map((p) => new THREE.Vector3(...p));
    const chosen = new Set(picked);
    const all = [], hot = [];
    triangleFace = [];
    cage.f.forEach((face, f) => {
      for (let i = 1; i + 1 < face.length; i++) {
        const tri = [point[face[0]], point[face[i]], point[face[i + 1]]];
        all.push(...tri);
        triangleFace.push(f);
        if (chosen.has(`f${f}`)) hot.push(...tri);
      }
    });
    wall = mesh(all, COLORS.face, 0.07, 30);
    wall.updateMatrixWorld();
    if (hot.length) mesh(hot, COLORS.hot, 0.35, 31);

    const creased = new Set((cage.c || []).map(([a, b]) => window.SubD.key(a, b)));
    const plain = [], sharp = [], lit = [];
    for (const [key, { a, b }] of window.SubD.topology(cage).edges) {
      const ends = [point[a], point[b]];
      (creased.has(key) ? sharp : plain).push(...ends);
      if (chosen.has(`e${key}`)) lit.push(...ends);
    }
    lines(plain, COLORS.edge, 32, 0.55);
    lines(sharp, COLORS.crease, 33);
    // A aresta escolhida vira um tubo fino: linha de 1 px mal aparece
    const material = new THREE.MeshBasicMaterial({ color: COLORS.hot, depthTest: false });
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (canvas.clientHeight || 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < lit.length; i += 2) {
      const a = holder.localToWorld(lit[i].clone()), b = holder.localToWorld(lit[i + 1].clone());
      const dir = b.sub(a);
      const piece = new THREE.Mesh(tube, material);
      const radius = 2 * pixel * camera.position.distanceTo(a);
      piece.position.copy(a).addScaledVector(dir, 0.5);
      piece.scale.set(radius, dir.length(), radius);
      piece.quaternion.setFromUnitVectors(up, dir.normalize());
      piece.renderOrder = 34;
      scene.add(piece);
      holder.attach(piece);
    }
    dots(point.filter((_, i) => !chosen.has(`v${i}`)), COLORS.edge, 8, 35);
    dots(point.filter((_, i) => chosen.has(`v${i}`)), COLORS.hot, 12, 36);
    render();
  }

  // As setas ficam no meio do que está escolhido
  const attach = () => {
    if (!gizmo || drag) return;
    const chosen = info ? [...vertices(info.picked)].filter((i) => info.cage.v[i]) : [];
    if (!chosen.length) return gizmo.detach();
    holder.updateMatrixWorld();
    const middle = new THREE.Vector3();
    for (const i of chosen) middle.add(holder.localToWorld(new THREE.Vector3(...info.cage.v[i])));
    pivot.position.copy(middle.divideScalar(chosen.length));
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
    pivot.updateMatrixWorld();
    gizmo.setMode(info.mode);
    gizmo.attach(pivot);
  };

  // O que está sob o ponteiro: ponto, depois aresta, depois face. O que está à vista ganha do escondido
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    holder.updateMatrixWorld();
    const screen = (p) => {
      const s = p.clone().project(camera);
      return [r.left + ((s.x + 1) / 2) * r.width, r.top + ((1 - s.y) / 2) * r.height];
    };
    const hidden = (p) => {
      const distance = camera.position.distanceTo(p);
      probe.set(camera.position, p.clone().sub(camera.position).normalize());
      const hit = probe.intersectObject(wall, false)[0];
      return !!hit && hit.distance < distance - Math.max(0.05, distance * 0.002);
    };
    const world = info.cage.v.map((p) => holder.localToWorld(new THREE.Vector3(...p)));
    const best = (list) => list.map((item) => ({ ...item, hidden: hidden(item.point) }))
      .sort((a, b) => a.hidden - b.hidden || a.d - b.d)[0];

    const near = [];
    world.forEach((point, i) => {
      const [x, y] = screen(point);
      const d = Math.hypot(x - e.clientX, y - e.clientY);
      if (d <= VERTEX_PX) near.push({ key: `v${i}`, point, d });
    });
    if (near.length) return best(near).key;

    const along = [];
    for (const [key, { a, b }] of window.SubD.topology(info.cage).edges) {
      const [ax, ay] = screen(world[a]), [bx, by] = screen(world[b]);
      const length = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = length ? Math.max(0, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / length)) : 0;
      const d = Math.hypot(ax + t * (bx - ax) - e.clientX, ay + t * (by - ay) - e.clientY);
      if (d <= EDGE_PX) along.push({ key: `e${key}`, point: world[a].clone().lerp(world[b], t), d });
    }
    if (along.length) return best(along).key;

    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(wall, false)[0];
    return hit ? `f${triangleFace[hit.faceIndex]}` : null;
  };

  let down = null;
  let last = { key: null, time: 0 };
  canvas.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, gizmo: !!(gizmo?.object && (gizmo.dragging || gizmo.axis)) };
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!info || !wall || e.button !== 0 || !down || down.gizmo || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const key = pick(e);
    const twice = !!key && key === last.key && e.timeStamp - last.time < 400;
    last = { key, time: e.timeStamp };
    info.onPick(key, e.shiftKey || e.ctrlKey || e.metaKey, twice);
  });

  return {
    set(next) {
      info = next;
      if (!info) {
        drag = null;
        gizmo?.detach();
        clear();
        render();
        return;
      }
      build();
      attach();
      render();
    },
  };
}
