// Destaque sob o mouse: arestas e vértices da forma apontada e, mais forte, o vértice, a aresta ou a face do ponteiro.
import * as THREE from "../../../../vendor/three/three.module.js";

const VERTEX_PX = 10;
const EDGE_PX = 8;
const HOT = 0xfacc15;
const SOFT = 0xddd6fe;

function dotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(16, 16, 15, 0, Math.PI * 2);
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

export function createHover({ scene, camera, canvas, parts, ray, render, busy, front = (list) => list[0] }) {
  const group = new THREE.Group();
  group.renderOrder = 10;
  const marks = new THREE.Group(); // o que já foi escolhido para um acabamento
  marks.renderOrder = 10;
  scene.add(group, marks);
  const texture = dotTexture();
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8);
  let shown = null; // chave do que está destacado, para não redesenhar à toa
  let mode = null; // { skip, only, dot } enquanto uma ferramenta pede um clique

  const empty = (from) => {
    for (const o of from.children) {
      if (o.geometry !== tube) o.geometry.dispose();
      o.material.dispose();
    }
    from.clear();
    render();
  };
  const clear = () => {
    if (!shown) return;
    shown = null;
    empty(group);
  };

  const visibleParts = () => parts.children.filter((m) => m.visible && m.userData.id !== mode?.skip && (!mode?.only || m.userData.id === mode.only));
  const toScreen = (p, r) => {
    const s = p.clone().project(camera);
    return [r.left + ((s.x + 1) / 2) * r.width, r.top + ((1 - s.y) / 2) * r.height];
  };
  const at = (mesh, attribute, i) => new THREE.Vector3().fromBufferAttribute(attribute, i).applyMatrix4(mesh.matrixWorld);
  // Nada na frente do ponto: a câmera o enxerga
  const seen = (point) => {
    const distance = camera.position.distanceTo(point);
    ray.set(camera.position, point.clone().sub(camera.position).normalize());
    const hit = front(ray.intersectObjects(visibleParts(), false));
    return !hit || hit.distance > distance - Math.max(0.3, distance * 0.004);
  };

  // Arestas da peça como listas de segmentos no mundo, e os vértices onde elas terminam
  const topology = (mesh) => {
    const lines = mesh.children[0].geometry.attributes.position;
    const edges = [], corners = new Map();
    if (!lines) return { edges, corners: [] };
    for (const { start, count } of mesh.userData.edgeGroups || []) {
      const points = [];
      for (let i = start; i < start + count; i++) points.push(at(mesh, lines, i));
      if (!points.length) continue;
      edges.push(points);
      const first = points[0], last = points[points.length - 1];
      if (first.distanceTo(last) < 1e-3) continue; // círculo fechado não tem ponta
      for (const p of [first, last]) corners.set(p.toArray().map((v) => v.toFixed(3)).join(","), p);
    }
    return { edges, corners: [...corners.values()] };
  };

  // Triângulos da face apontada (em peça importada: os vizinhos no mesmo plano)
  const facePoints = (hit) => {
    const mesh = hit.object, index = mesh.geometry.index, position = mesh.geometry.attributes.position;
    const tri = (i) => [0, 1, 2].map((k) => at(mesh, position, index.getX(i + k)));
    const offset = hit.faceIndex * 3;
    const found = (mesh.userData.faceGroups || []).find((g) => offset >= g.start && offset < g.start + g.count);
    const out = [];
    if (found && !mesh.userData.imported) {
      for (let i = found.start; i < found.start + found.count; i += 3) out.push(...tri(i));
      return { key: found.start, points: out };
    }
    const plane = new THREE.Plane().setFromCoplanarPoints(...tri(offset));
    for (let i = 0; i < index.count; i += 3) {
      const points = tri(i);
      if (points.every((p) => Math.abs(plane.distanceToPoint(p)) < 0.01)) out.push(...points);
    }
    return { key: plane.normal.toArray().concat(plane.constant).map((v) => v.toFixed(2)).join(","), points: out };
  };

  const add = (object, order, into = group) => {
    object.renderOrder = order;
    object.frustumCulled = false;
    into.add(object);
  };
  const surface = (points, color, into) => add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  })), 10, into);
  const dots = (points, color, size, order, into = group) => add(new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.PointsMaterial({ color, size: size * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, map: texture, alphaTest: 0.5, transparent: true, depthTest: order < 12 })), order, into);
  // Linhas do WebGL têm 1 px; a aresta apontada vira um tubo fino de uns 4 px
  const thickEdge = (points, color = HOT, into = group) => {
    const material = new THREE.MeshBasicMaterial({ color, depthTest: false });
    const up = new THREE.Vector3(0, 1, 0);
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / canvas.clientHeight;
    for (let i = 0; i + 1 < points.length; i += 2) {
      const a = points[i], dir = points[i + 1].clone().sub(a);
      const radius = 2 * pixel * camera.position.distanceTo(a);
      const piece = new THREE.Mesh(tube, material);
      piece.position.copy(a).addScaledVector(dir, 0.5);
      piece.scale.set(radius, dir.length() + radius, radius);
      piece.quaternion.setFromUnitVectors(up, dir.normalize());
      add(piece, 13, into);
    }
  };

  // O que está sob o ponteiro: vértice, aresta ou face
  const find = (e) => {
    const r = canvas.getBoundingClientRect();
    const pointer = () => ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    pointer();
    const hit = front(ray.intersectObjects(visibleParts(), false));

    // Vértice e aresta mais perto do ponteiro; na borda da forma ele pode estar um pouco fora dela
    const corners = [], edges = [];
    const topos = new Map();
    for (const mesh of visibleParts()) {
      mesh.updateMatrixWorld();
      const topo = topology(mesh);
      topos.set(mesh, topo);
      topo.corners.forEach((point, n) => {
        const [x, y] = toScreen(point, r);
        const d = Math.hypot(x - e.clientX, y - e.clientY);
        if (d <= VERTEX_PX) corners.push({ d, mesh, point, key: `v${n}` });
      });
      topo.edges.forEach((points, n) => {
        let best = null;
        for (let i = 0; i + 1 < points.length; i += 2) {
          const [ax, ay] = toScreen(points[i], r), [bx, by] = toScreen(points[i + 1], r);
          const length = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = length ? Math.max(0, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / length)) : 0;
          const d = Math.hypot(ax + t * (bx - ax) - e.clientX, ay + t * (by - ay) - e.clientY);
          if (d <= EDGE_PX && (!best || d < best.d)) best = { d, mesh, points, point: points[i].clone().lerp(points[i + 1], t), key: `e${n}` };
        }
        if (best) edges.push(best);
      });
    }
    const nearest = (list) => list.sort((a, b) => a.d - b.d).find((c) => seen(c.point));
    const vertex = nearest(corners);
    const edge = !vertex && nearest(edges);
    const target = vertex || edge;
    const mesh = target ? target.mesh : hit?.object;
    if (!mesh) return null;
    pointer();
    return { mesh, hit, vertex, edge, face: !target && hit?.object === mesh && facePoints(hit), topo: topos.get(mesh) };
  };

  // Meio de uma aresta, medindo pelo comprimento (vale para arcos), e a direção ali
  const middle = (points) => {
    const pieces = [];
    for (let i = 0; i + 1 < points.length; i += 2) pieces.push([points[i], points[i + 1], points[i].distanceTo(points[i + 1])]);
    let left = pieces.reduce((sum, p) => sum + p[2], 0) / 2;
    for (const [a, b, length] of pieces) {
      if (left <= length) return { point: a.clone().lerp(b, length ? left / length : 0), dir: b.clone().sub(a).normalize() };
      left -= length;
    }
    return { point: points[0].clone(), dir: new THREE.Vector3() };
  };
  const normalOf = (a, b, c) => b.clone().sub(a).cross(c.clone().sub(a));

  // Centro de uma face plana (pela área); face curva não tem centro na superfície
  const center = (points) => {
    const sum = new THREE.Vector3(), first = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < points.length; i += 3) {
      const n = normalOf(points[i], points[i + 1], points[i + 2]);
      const size = n.length();
      if (size < 1e-9) continue;
      n.divideScalar(size);
      if (!area) first.copy(n);
      else if (n.dot(first) < 0.999) return null;
      area += size;
      sum.addScaledVector(points[i].clone().add(points[i + 1]).add(points[i + 2]), size / 3);
    }
    return area ? sum.divideScalar(area) : null;
  };

  // Ponto em que uma peça encostada gruda
  const anchor = ({ vertex, edge, face, hit }) =>
    vertex ? vertex.point : edge ? middle(edge.points).point : center(face.points) || hit.point;

  // Posição relativa na caixa da peça (nas coordenadas dela)
  const relative = (mesh, world) => {
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    return mesh.worldToLocal(world.clone()).toArray().map((v, i) => {
      const size = max.getComponent(i) - min.getComponent(i);
      return size > 1e-6 ? Math.round(((v - min.getComponent(i)) / size) * 1e5) / 1e5 : 0.5;
    });
  };
  const localDir = (mesh, world) => world.clone().applyQuaternion(mesh.quaternion.clone().invert()).toArray().map((v) => Math.round(v * 1e5) / 1e5);
  const edgeRef = (mesh, points) => {
    const { point, dir } = middle(points);
    return { key: `e${point.toArray().map((v) => v.toFixed(2)).join(",")}`, at: relative(mesh, point), dir: localDir(mesh, dir), points };
  };
  const faceRef = (mesh, face) => {
    const centroid = new THREE.Vector3(), normal = new THREE.Vector3();
    let area = 0, biggest = 0, on = centroid;
    for (let i = 0; i < face.points.length; i += 3) {
      const n = normalOf(face.points[i], face.points[i + 1], face.points[i + 2]);
      const size = n.length();
      area += size;
      normal.add(n);
      const middleOf = face.points[i].clone().add(face.points[i + 1]).add(face.points[i + 2]);
      centroid.addScaledVector(middleOf, size / 3);
      if (size > biggest) { biggest = size; on = middleOf.multiplyScalar(1 / 3); }
    }
    centroid.divideScalar(area || 1);
    // Face que dá a volta não tem uma direção só
    const flat = normal.length() > area * 0.9;
    // `on`: um ponto em cima da face (o meio dela pode cair num furo, ou no eixo de um cilindro)
    return { key: `f${face.key}`, at: relative(mesh, centroid), on: relative(mesh, on), dir: flat ? localDir(mesh, normal.normalize()) : null, face: face.points };
  };
  // Arestas que contornam uma face
  const around = (mesh, topo, face) => {
    const triangles = [];
    for (let i = 0; i < face.points.length; i += 3) triangles.push(new THREE.Triangle(face.points[i], face.points[i + 1], face.points[i + 2]));
    const near = new THREE.Vector3();
    return topo.edges.filter((points) => {
      const { point } = middle(points);
      return triangles.some((t) => t.closestPointToPoint(point, near).distanceTo(point) < 0.02);
    }).map((points) => edgeRef(mesh, points));
  };

  const cornerRef = (mesh, point) => ({ key: `v${point.toArray().map((v) => v.toFixed(2)).join(",")}`, at: relative(mesh, point), corner: true, point });

  // Ponto e direção para encostar. Num vértice ou aresta há mais de uma face: vale a mais voltada
  // para cima entre as que a câmera vê (empilhar é o caso comum)
  const pickAt = (e) => {
    const found = find(e);
    if (!found) return null;
    const { mesh, hit, vertex, edge } = found;
    const point = anchor(found);
    let normal = null;
    if (vertex || edge) {
      const index = mesh.geometry.index, position = mesh.geometry.attributes.position;
      const toCamera = camera.position.clone().sub(point).normalize();
      let best = -Infinity;
      for (let i = 0; i < index.count; i += 3) {
        const triangle = new THREE.Triangle(...[0, 1, 2].map((k) => at(mesh, position, index.getX(i + k))));
        if (triangle.closestPointToPoint(point, new THREE.Vector3()).distanceTo(point) > 0.01) continue;
        const n = triangle.getNormal(new THREE.Vector3());
        if (n.dot(toCamera) <= 0) continue;
        const score = n.z + 0.01 * n.dot(toCamera);
        if (score > best) { best = score; normal = n; }
      }
    }
    if (!normal && hit?.object === mesh) normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    if (!normal) return null;
    const { face, topo } = found;
    return {
      id: mesh.userData.id, point: point.toArray(), normal: normal.toArray(),
      kind: vertex ? "vertex" : edge ? "edge" : "face",
      ref: vertex ? cornerRef(mesh, vertex.point) : edge ? edgeRef(mesh, edge.points) : face ? faceRef(mesh, face) : null,
      edges: face ? around(mesh, topo, face) : [],
      at: relative(mesh, point), localNormal: localDir(mesh, normal),
    };
  };

  const update = (e) => {
    if (e.pointerType === "touch" || e.buttons || busy()) return clear();
    const found = find(e);
    if (!found) return clear();
    const { mesh, hit, vertex, edge, face, topo } = found;
    const target = vertex || edge;
    const spot = mode?.dot ? anchor(found) : null; // mostra onde vai grudar
    const key = [mesh.uuid, mesh.geometry.uuid, target ? target.key : `f${face.key}`, spot ? spot.toArray().map((v) => v.toFixed(2)) : "", camera.position.toArray().map((v) => v.toFixed(1))].join("|");
    if (key === shown) return;
    clear();
    shown = key;

    if (topo.edges.length) add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(topo.edges.flat()), new THREE.LineBasicMaterial({ color: SOFT })), 11);
    if (topo.corners.length) dots(topo.corners, SOFT, 6, 11);
    if (face) surface(face.points, HOT, group);
    else if (vertex) dots([vertex.point], HOT, 13, 13);
    else thickEdge(edge.points);
    if (spot) dots([spot], 0xffffff, 10, 14);
    render();
  };

  canvas.addEventListener("pointermove", update);
  canvas.addEventListener("pointerdown", clear);
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("wheel", clear, { passive: true });
  // Reencontra na forma as arestas, cantos e faces guardados num acabamento
  const restore = (id, { edges, corners, faces }) => {
    const mesh = parts.children.find((m) => m.userData.id === id);
    if (!mesh) return [];
    mesh.updateMatrixWorld();
    const topo = topology(mesh);
    const nearest = (refs, candidates) => (refs || []).map((ref) => {
      let best = null, cost = 0.3;
      for (const c of candidates) {
        let value = Math.hypot(...ref.at.map((t, i) => t - c.at[i]));
        if (ref.dir && c.dir) value += (1 - Math.abs(ref.dir.reduce((sum, v, i) => sum + v * c.dir[i], 0))) * 0.5;
        if (value < cost) { best = c; cost = value; }
      }
      return best;
    }).filter(Boolean);
    const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const allFaces = faces?.length ? (mesh.userData.faceGroups || []).map((g) => {
      const points = [];
      for (let i = g.start; i < g.start + g.count; i++) points.push(at(mesh, position, index.getX(i)));
      return faceRef(mesh, { key: g.start, points });
    }) : [];
    return [
      ...nearest(edges, topo.edges.map((points) => edgeRef(mesh, points))),
      ...nearest(corners, topo.corners.map((point) => cornerRef(mesh, point))),
      ...nearest(faces, allFaces),
    ];
  };

  // Onde nasce a seta de ajuste de uma escolha e para onde ela aponta: a média das faces vizinhas
  const arrowFor = (id, ref) => {
    const mesh = parts.children.find((m) => m.userData.id === id);
    if (!mesh) return null;
    mesh.updateMatrixWorld();
    const point = ref.point ? ref.point.clone()
      : ref.points ? middle(ref.points).point
      : ref.face.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(ref.face.length);
    const index = mesh.geometry.index, position = mesh.geometry.attributes.position;
    const normals = [];
    for (let i = 0; i < index.count; i += 3) {
      const triangle = new THREE.Triangle(...[0, 1, 2].map((k) => at(mesh, position, index.getX(i + k))));
      if (triangle.closestPointToPoint(point, new THREE.Vector3()).distanceTo(point) > 0.02) continue;
      const n = triangle.getNormal(new THREE.Vector3());
      if (!normals.some((m) => m.dot(n) > 0.95)) normals.push(n);
    }
    const dir = normals.reduce((sum, n) => sum.add(n), new THREE.Vector3());
    if (dir.lengthSq() < 1e-6) return null;
    return { point: point.toArray(), dir: dir.normalize().toArray() };
  };

  // Onde o furo cairia com o mouse ali. Um ponto de esboço sobre a face vem antes de tudo; depois o ímã
  // puxa para o centro da face, os cantos, o meio das arestas e as próprias arestas; com `free` o ponto fica exatamente sob o mouse
  const SNAP_PX = 12, MARK_PX = 30; // o ponto de esboço foi posto de propósito: puxa de mais longe
  const placeAt = (id, e, free, marks = []) => {
    const mesh = visibleParts().find((m) => m.userData.id === id);
    if (!mesh) return null;
    const r = canvas.getBoundingClientRect();
    mesh.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return null;
    const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    let point = hit.point, snap = null;
    if (!free) {
      const face = facePoints(hit);
      const topo = topology(mesh);
      const triangles = [];
      for (let i = 0; i < face.points.length; i += 3) triangles.push(new THREE.Triangle(face.points[i], face.points[i + 1], face.points[i + 2]));
      const near = new THREE.Vector3();
      const edges = topo.edges.filter((points) => {
        const { point: p } = middle(points);
        return triangles.some((t) => t.closestPointToPoint(p, near).distanceTo(p) < 0.02);
      });
      const distance = (p) => {
        const [x, y] = toScreen(p, r);
        return Math.hypot(x - e.clientX, y - e.clientY);
      };
      // Centro da face plana: o meio do contorno, mesmo que já exista um furo ali
      const spots = [];
      if (center(face.points)) spots.push([new THREE.Box3().setFromPoints(face.points).getCenter(new THREE.Vector3()), "centro"]);
      for (const points of edges) {
        const first = points[0], last = points[points.length - 1];
        if (first.distanceTo(last) < 1e-3) continue;
        spots.push([first, "canto"], [last, "canto"], [middle(points).point, "meio da aresta"]);
      }
      let best = MARK_PX;
      for (const p of marks) {
        const d = distance(p);
        if (d < best && triangles.some((t) => t.closestPointToPoint(p, near).distanceTo(p) < 0.1)) { best = d; point = p; snap = "ponto do esboço"; }
      }
      if (!snap) best = SNAP_PX;
      for (const [p, name] of snap ? [] : spots) {
        const d = distance(p);
        if (d < best) { best = d; point = p; snap = name; }
      }
      if (!snap) {
        let close = SNAP_PX * 0.7;
        for (const points of edges) {
          for (let i = 0; i + 1 < points.length; i += 2) {
            const [ax, ay] = toScreen(points[i], r), [bx, by] = toScreen(points[i + 1], r);
            const length = (bx - ax) ** 2 + (by - ay) ** 2;
            const t = length ? Math.max(0, Math.min(1, ((e.clientX - ax) * (bx - ax) + (e.clientY - ay) * (by - ay)) / length)) : 0;
            const d = Math.hypot(ax + t * (bx - ax) - e.clientX, ay + t * (by - ay) - e.clientY);
            if (d < close) { close = d; point = points[i].clone().lerp(points[i + 1], t); snap = "aresta"; }
          }
        }
      }
    }
    return { id, point: point.toArray(), normal: normal.toArray(), at: relative(mesh, point), localNormal: localDir(mesh, normal), snap };
  };

  return {
    clear,
    placeAt,
    pickAt,
    arrowFor,
    restore,
    setMode(value) {
      mode = value;
      clear();
      empty(marks);
    },
    setMarks(list) {
      empty(marks);
      for (const item of list) {
        if (item.face) surface(item.face, 0x22c55e, marks);
        else if (item.point) dots([item.point], 0x22c55e, 14, 13, marks);
        else thickEdge(item.points, 0x22c55e, marks);
      }
      render();
    },
  };
}
