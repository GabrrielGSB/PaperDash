// Aparência da cena: corte com a face preenchida, estilos visuais, cores por ponto (análises e simulação),
// materiais com textura, decalques, câmeras e quadros limpos para imagem e vídeo. Usado pelo viewport.js.
import * as THREE from "../../../../vendor/three/three.module.js";
import { environment, imageTexture, materialFor } from "./textures.js";

// Azul → verde → vermelho, com claridade regular (aproximação do "turbo")
export const ramp = (t) => {
  const x = Math.max(0, Math.min(1, t)), poly = (c) => Math.max(0, Math.min(1, c.reduceRight((s, k) => s * x + k, 0)));
  return [poly([0.1357, 4.5974, -42.3277, 130.5887, -150.5666, 58.1375]), poly([0.0914, 2.1856, 4.8052, -14.0195, 4.2109, 2.7747]), poly([0.1067, 12.5925, -60.1097, 109.0745, -88.5066, 26.8183])];
};
const rampTexture = (bands) => {
  const n = bands || 256, data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) data.set([...ramp(n === 1 ? 0 : i / (n - 1)).map((c) => Math.round(c * 255)), 255], i * 4);
  const map = new THREE.DataTexture(data, n, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = bands ? THREE.NearestFilter : THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
};
const CLIP = { pars: "#include <clipping_planes_pars_vertex>\n", vertex: "\n#include <clipping_planes_vertex>\n", fpars: "#include <clipping_planes_pars_fragment>\n", fragment: "\n#include <clipping_planes_fragment>\n" };
const VERTEX = `varying vec3 vN; varying vec3 vP; varying vec3 vW; ${"\n"}${CLIP.pars} void main() { vN = normalize(normalMatrix * normal); vW = normalize(mat3(modelMatrix) * normal); vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition; ${CLIP.vertex} }`;
const PAINTS = {
  // Listras de reflexo: quebram ou dobram onde as faces não se continuam bem
  zebra: () => ({ uniforms: {}, body: "vec3 r = reflect(normalize(vP), normalize(vN)); float s = step(0.5, fract(r.y * 8.0)); gl_FragColor = vec4(mix(vec3(0.07), vec3(0.93), s), 1.0);" }),
  // Ângulo de saída: verde sai, vermelho prende, amarelo está reto demais
  draft: ({ dir, min }) => ({
    uniforms: { dir: { value: new THREE.Vector3(...dir).normalize() }, least: { value: Math.sin(THREE.MathUtils.degToRad(min)) } }, pars: "uniform vec3 dir; uniform float least;",
    body: `float s = dot(normalize(vW), dir); vec3 c = s > 0.9999 || s >= least ? vec3(0.13, 0.77, 0.37) : s <= -least ? vec3(0.94, 0.27, 0.27) : vec3(0.98, 0.8, 0.08);
      float light = 0.55 + 0.45 * abs(normalize(vN).z); gl_FragColor = vec4(c * light, 1.0);`,
  }),
};

/* Peças paradas desenhadas juntas. Cada peça são dois pedidos à placa de vídeo (corpo e arestas), e com centenas delas os pedidos pesam
   mais que os triângulos. Grupos de até LOT peças comuns viram um corpo e uma lista de arestas só, com a cor em cada ponto. Só o desenho
   muda: as peças continuam na cena, e a que é escolhida, movida, some ou ganha textura volta a ser desenhada sozinha */
const LOT = 40, FEW = 24, CALM = 5; // peças por grupo; a partir de quantas vale; quadros parada para entrar num grupo
const HEAVY = 30000, ROOM = 120000; // vértices de uma peça que já compensa sozinha; e de um grupo inteiro
export function createBatch({ scene, meshes, camera }) {
  const lots = [], homes = new WeakMap(), seen = new WeakMap(), root = new THREE.Group(); // peça → grupo dela; peça → como estava no quadro anterior
  root.visible = false;
  root.matrixAutoUpdate = false;
  root.userData.keep = true;
  scene.add(root);
  const paper = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, vertexColors: true }), ink = new THREE.LineBasicMaterial({ color: 0xffffff, vertexColors: true });
  // Peça comum: corpo opaco sem textura nem corte, e nada pendurado nela além das arestas
  const common = (mesh) => {
    const m = mesh.material, lines = mesh.children[0], l = lines?.material;
    if (!mesh.visible || !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent || m.opacity !== 1 || !m.visible || !m.depthWrite || !m.depthTest || m.wireframe || m.side !== THREE.FrontSide || m.clippingPlanes || m.roughness !== 0.55 || m.metalness || m.map || m.envMap || m.bumpMap || m.normalMap || m.roughnessMap) return false;
    if (!lines?.visible || l.transparent || l.opacity !== 1 || !l.depthTest || l.clippingPlanes || !l.visible || !mesh.geometry.index || mesh.geometry.attributes.position.count > HEAVY) return false;
    for (let i = 1; i < mesh.children.length; i++) if (mesh.children[i].visible) return false;
    return mesh.position.x === mesh.position.x; // sem posição válida, fica como está
  };
  // O que faz o desenho dela mudar
  const mark = (mesh) => {
    const p = mesh.position, q = mesh.quaternion, s = mesh.scale, lines = mesh.children[0];
    return [mesh.geometry.id, mesh.geometry.attributes.position.version, lines.geometry.id, mesh.material.color.getHex(THREE.LinearSRGBColorSpace), lines.material.color.getHex(THREE.LinearSRGBColorSpace), p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z];
  };
  const alike = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const drop = (lot) => { lot.body?.removeFromParent(); lot.body?.geometry.dispose(); lot.edges?.removeFromParent(); lot.edges?.geometry.dispose(); lot.body = lot.edges = null; };
  const build = (lot, items) => {
    let v = 0, t = 0, e = 0;
    for (const { mesh } of items) { v += mesh.geometry.attributes.position.count; t += mesh.geometry.index.count; e += mesh.children[0].geometry.attributes.position.count; }
    const position = new Float32Array(v * 3), normal = new Float32Array(v * 3), color = new Float32Array(v * 3), index = new Uint32Array(t), line = new Float32Array(e * 3), tone = new Float32Array(e * 3), turn = new THREE.Matrix3();
    let at = 0, ti = 0, ei = 0;
    const place = (from, to, start, m) => { for (let i = 0; i < from.length; i += 3) for (let k = 0; k < 3; k++) to[start + i + k] = m[k] * from[i] + m[k + 4] * from[i + 1] + m[k + 8] * from[i + 2] + m[k + 12]; };
    const fill = (to, start, count, { r, g, b }) => { for (let i = start; i < start + count; i += 3) { to[i] = r; to[i + 1] = g; to[i + 2] = b; } };
    for (const { mesh } of items) {
      const g = mesh.geometry, p = g.attributes.position.array, n = g.attributes.normal.array, l = mesh.children[0].geometry.attributes.position.array, m = mesh.matrixWorld.elements, w = turn.getNormalMatrix(mesh.matrixWorld).elements;
      place(p, position, at, m);
      for (let i = 0; i < n.length; i += 3) for (let k = 0; k < 3; k++) normal[at + i + k] = w[k] * n[i] + w[k + 3] * n[i + 1] + w[k + 6] * n[i + 2];
      fill(color, at, p.length, mesh.material.color);
      for (let i = 0; i < g.index.count; i++) index[ti + i] = g.index.array[i] + at / 3;
      place(l, line, ei, m);
      fill(tone, ei, l.length, mesh.children[0].material.color);
      at += p.length; ti += g.index.count; ei += l.length;
    }
    const body = new THREE.BufferGeometry(), edges = new THREE.BufferGeometry();
    body.setAttribute("position", new THREE.BufferAttribute(position, 3));
    body.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    body.setAttribute("color", new THREE.BufferAttribute(color, 3));
    body.setIndex(new THREE.BufferAttribute(index, 1));
    edges.setAttribute("position", new THREE.BufferAttribute(line, 3));
    edges.setAttribute("color", new THREE.BufferAttribute(tone, 3));
    lot.body = new THREE.Mesh(body, paper);
    lot.edges = new THREE.LineSegments(edges, ink);
    body.computeBoundingSphere();
    lot.center = body.boundingSphere.center;
    lot.radius = body.boundingSphere.radius;
    lot.hot = items.some(({ mesh }) => mesh.children[0].material.color.getHex() === 0xf59e0b);
    root.add(lot.body, lot.edges);
  };
  let hidden = [];
  return {
    // Antes de cada quadro: decide quem vai junto e esconde essas peças só durante o desenho. Devolve true se ainda há grupo a montar
    before() {
      hidden = [];
      if (meshes.size < FEW) { lots.splice(0).forEach((lot) => { drop(lot); lot.gone = true; }); return false; }
      let pending = false, budget = 1; // um grupo por quadro
      for (const lot of lots) lot.now = [];
      for (const mesh of meshes.values()) {
        if (!common(mesh)) continue;
        // Só entra quem está parado: uma peça arrastada ou animada não fica refazendo o grupo
        const state = mark(mesh), last = seen.get(mesh);
        if (last && alike(last.state, state)) last.calm++; else seen.set(mesh, { state, calm: 0 });
        if (seen.get(mesh).calm < CALM) { pending = true; continue; }
        let lot = homes.get(mesh);
        if (!lot || lot.gone) {
          const size = mesh.geometry.attributes.position.count;
          lot = lots.find((l) => l.count < LOT && l.size + size <= ROOM);
          if (!lot) lots.push((lot = { items: [], now: [], count: 0, size: 0, body: null }));
          lot.count++;
          lot.size += size;
          homes.set(mesh, lot);
        }
        lot.now.push({ mesh, state: seen.get(mesh).state });
      }
      for (const lot of lots) {
        const { now, items } = lot;
        if (now.length !== items.length || !now.every((x, n) => x.mesh === items[n].mesh && x.state === items[n].state)) {
          drop(lot);
          lot.items = now;
        }
        if (now.length < 2) continue;
        if (!lot.body) {
          if (!budget) { pending = true; continue; }
          budget--;
          now.forEach(({ mesh }) => mesh.updateMatrixWorld());
          build(lot, now);
          // O tamanho de agora: peças que saíram da cena devolvem o lugar
          lot.count = now.length;
          lot.size = lot.body.geometry.attributes.position.count;
        }
        // Grupo longe: as arestas somem no tamanho da tela e só custam desenho. A peça escolhida mantém as dela
        if (lot.edges) lot.edges.visible = lot.hot || !camera || camera.position.distanceTo(lot.center) < lot.radius * 10 + 200;
        for (const { mesh } of now) { mesh.visible = false; hidden.push(mesh); }
      }
      root.visible = hidden.length > 0;
      return pending;
    },
    after() {
      for (const mesh of hidden) mesh.visible = true;
      hidden = [];
      root.visible = false;
    },
  };
}

export function createLooks({ scene, camera, renderer, controls, el, meshes, render, helpers }) {
  renderer.localClippingEnabled = true;
  let cut = null; // { plane, all: [plane], caps, except }
  let style = "shaded";
  const fields = new Map();
  // Lugar da peça sem a animação de surgir, que a encolhe por um instante
  const standing = (mesh) => new THREE.Matrix4().compose(mesh.scale.x === 1 && mesh.scale.z === 1 ? mesh.position : mesh.userData.base || mesh.position, mesh.quaternion, new THREE.Vector3(1, 1, 1));
  let env = null;
  let capture = null; // quadro limpo em andamento

  /* ---------------- corte ---------------- */
  const hatch = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = 6;
    for (const k of [-64, 0, 64]) { g.beginPath(); g.moveTo(k, 64); g.lineTo(k + 64, 0); g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const clipOf = (mesh) => (cut && !cut.except?.includes(mesh.userData.id) ? cut.all : null);
  const dropCaps = () => {
    for (const cap of cut?.caps || []) { cap.masks.forEach((m) => { m.removeFromParent(); m.material.dispose(); }); scene.remove(cap.face); cap.face.geometry.dispose(); cap.face.material.map.dispose(); cap.face.material.dispose(); }
    if (cut) cut.caps = [];
  };
  // A tampa de cada peça: conta na máscara o que está aberto no plano e pinta só ali
  const buildCaps = () => {
    dropCaps();
    if (!cut?.fill) return;
    let order = 1;
    for (const mesh of meshes.values()) {
      if (!mesh.visible || !clipOf(mesh) || !mesh.geometry.index || mesh.userData.open || mesh.material.transparent && mesh.userData.opacity < 1) continue;
      mesh.geometry.computeBoundingSphere();
      const sphere = mesh.geometry.boundingSphere.clone().applyMatrix4((mesh.updateMatrixWorld(), mesh.matrixWorld)), away = cut.plane.distanceToPoint(sphere.center);
      if (Math.abs(away) > sphere.radius) continue;
      const masks = [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]].map(([side, op]) => {
        const material = new THREE.MeshBasicMaterial({ side, depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: cut.all });
        const m = new THREE.Mesh(mesh.geometry, material);
        m.raycast = () => {};
        m.renderOrder = order;
        m.userData.mask = true;
        mesh.add(m);
        return m;
      });
      const size = sphere.radius * 2.2, map = hatch.clone();
      map.repeat.setScalar(Math.max(2, Math.round(size / Math.max(2.5, size / 28))));
      map.needsUpdate = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: (mesh.userData.plain || mesh.material).color.clone().lerp(new THREE.Color(0xffffff), 0.25), map, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp }));
      face.position.copy(sphere.center).addScaledVector(cut.plane.normal, -away);
      face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), cut.plane.normal);
      face.renderOrder = order + 0.1;
      face.raycast = () => {};
      face.onAfterRender = () => renderer.clearStencil();
      face.userData.keep = true;
      scene.add(face);
      cut.caps.push({ masks, face });
      order += 0.2;
    }
  };

  /* ---------------- estilos ---------------- */
  // Reaplicado sempre que a peça é posta na cena
  const apply = (mesh) => {
    const planes = clipOf(mesh), base = mesh.userData.plain || mesh.material, edges = mesh.children[0], covered = !!mesh.userData.field;
    for (const part of [mesh, ...mesh.children]) {
      if (part.userData.mask || !part.material) continue;
      if ((part.material.clippingPlanes || null) !== planes) { part.material.clippingPlanes = planes; part.material.needsUpdate = true; }
    }
    // O contorno da seleção é o avesso da peça: com ela aberta ou transparente, ele apareceria por dentro
    if (mesh.userData.outline) mesh.userData.outline.visible = !cut && !(mesh.userData.fade < 1) && window.Model3DStudio.lit?.(mesh.userData.id);
    if (base.clippingPlanes !== planes) { base.clippingPlanes = planes; base.needsUpdate = true; }
    mesh.material.visible = !covered && style !== "wire";
    base.wireframe = style === "mesh";
    edges.visible = !(covered && mesh.userData.field.bare) && style !== "smooth" && style !== "mesh";
    edges.material.depthTest = style !== "xray";
    if (style === "xray" && !mesh.userData.veiled) { if (!base.transparent) base.needsUpdate = true; Object.assign(base, { transparent: true, opacity: 0.22, depthWrite: false }); }
    if (style === "lines") { if (!mesh.userData.plain) paint(mesh, new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: planes }), "lines"); } else if (mesh.userData.painted === "lines") paint(mesh, null);
  };
  // Troca o material por outro sem perder o original (userData.plain)
  const paint = (mesh, material, name) => {
    if (mesh.userData.plain) { mesh.material.dispose(); mesh.material = mesh.userData.plain; }
    mesh.userData.plain = mesh.userData.painted = null;
    if (material) { mesh.userData.plain = mesh.material; mesh.userData.painted = name; mesh.material = material; }
  };
  const dropField = (key) => {
    const field = fields.get(key);
    if (!field) return;
    fields.delete(key);
    field.mesh.removeFromParent();
    field.mesh.geometry.dispose();
    field.mesh.material.map.dispose();
    field.mesh.material.dispose();
    for (const id of field.hides) { const m = meshes.get(id); if (m?.userData.field === field) { m.userData.field = null; apply(m); } }
  };

  /* ---------------- decalques ---------------- */
  // Pedaço da malha dentro da caixa do decalque, com a imagem projetada nele
  const decalGeometry = (geometry, { p, n, angle = 0, w, h, depth }) => {
    const z = new THREE.Vector3(...n).normalize(), up = Math.abs(z.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const x = up.clone().cross(z).normalize().applyAxisAngle(z, THREE.MathUtils.degToRad(angle)), y = z.clone().cross(x), o = new THREE.Vector3(...p), reach = depth || Math.max(w, h) / 2;
    const pos = geometry.attributes.position, nor = geometry.attributes.normal, index = geometry.index, half = [w / 2, h / 2, reach], out = [], normals = [], uv = [];
    const v = new THREE.Vector3(), m = new THREE.Vector3();
    const read = (i) => { v.fromBufferAttribute(pos, i).sub(o); m.fromBufferAttribute(nor, i); return [v.dot(x), v.dot(y), v.dot(z), m.x, m.y, m.z]; };
    for (let i = 0; i < index.count; i += 3) {
      let poly = [0, 1, 2].map((k) => read(index.getX(i + k)));
      if (poly.every((q) => q[3] * z.x + q[4] * z.y + q[5] * z.z < 0.05)) continue;
      for (let axis = 0; axis < 3 && poly.length; axis++) for (const sign of [1, -1]) {
        const next = [], d = (q) => half[axis] - sign * q[axis];
        poly.forEach((a, k) => {
          const b = poly[(k + 1) % poly.length], da = d(a), db = d(b);
          if (da >= 0) next.push(a);
          if (da >= 0 !== db >= 0) { const t = da / (da - db); next.push(a.map((c, j) => c + (b[j] - c) * t)); }
        });
        poly = next;
      }
      for (let k = 1; k + 1 < poly.length; k++) for (const q of [poly[0], poly[k], poly[k + 1]]) {
        const world = o.clone().addScaledVector(x, q[0]).addScaledVector(y, q[1]).addScaledVector(z, q[2]);
        out.push(world.x, world.y, world.z);
        normals.push(q[3], q[4], q[5]);
        uv.push(q[0] / w + 0.5, q[1] / h + 0.5);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  const dropDecals = (mesh) => { for (const d of mesh.userData.decals || []) { d.removeFromParent(); d.geometry.dispose(); d.material.dispose(); } mesh.userData.decals = []; mesh.userData.decalKey = null; };
  const decalMesh = (geometry, decal, src) => new THREE.Mesh(decalGeometry(geometry, decal), new THREE.MeshStandardMaterial({ map: imageTexture(src, render), transparent: true, opacity: decal.opacity ?? 1, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const setDecals = (mesh, feature) => {
    const list = feature.decals || [], studio = window.Model3DStudio, key = list.length ? JSON.stringify(list) + mesh.geometry.uuid + (list.some((d) => d.text) ? window.PDFonts?.family("model3d") : "") : null;
    if (key === (mesh.userData.decalKey ?? null)) return;
    dropDecals(mesh);
    mesh.userData.decalKey = key;
    for (const decal of list) {
      const src = studio.decalSource(decal);
      if (!src) continue;
      // Guardado em fração da caixa da peça: acompanha a mudança de medida
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox, p = decal.at.map((v, k) => min.getComponent(k) + v * (max.getComponent(k) - min.getComponent(k)));
      const d = decalMesh(mesh.geometry, { ...decal, p }, src);
      d.raycast = () => {};
      d.renderOrder = 1;
      mesh.add(d);
      mesh.userData.decals.push(d);
    }
  };

  /* ---------------- materiais ---------------- */
  // Material com textura no lugar do comum, quando a peça tem uma aparência
  const setLook = (mesh, look) => {
    const key = look ? JSON.stringify(look) : null;
    if (key === (mesh.userData.lookKey ?? null)) return;
    mesh.userData.lookKey = key;
    env ||= environment(renderer, "estudio");
    const next = look ? materialFor(look, { env, onLoad: render }) : new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.55 });
    const old = mesh.userData.plain || mesh.material;
    if (mesh.userData.plain) mesh.userData.plain = next; else mesh.material = next;
    old.dispose();
  };

  /* ---------------- câmera ---------------- */
  const setLens = (fov) => { camera.fov = fov; const k = Math.tan(THREE.MathUtils.degToRad(22.5)) / Math.tan(THREE.MathUtils.degToRad(fov / 2)); camera.near = 0.5 * Math.max(1, k * 0.4); camera.far = 5000 * Math.max(1, k); camera.updateProjectionMatrix(); };
  let flying = 0;

  return {
    // Chamado pelo viewport a cada peça posta na cena
    dress(mesh, feature) {
      const studio = window.Model3DStudio, look = !feature.hole && studio.lookOf?.(feature);
      setLook(mesh, look || null);
      setDecals(mesh, feature);
    },
    placed(mesh, surface) { mesh.userData.open = surface; apply(mesh); if (cut) this.recut(); },
    recut() {
      if (cut.waiting) return;
      cut.waiting = true;
      queueMicrotask(() => { if (!cut) return; cut.waiting = false; buildCaps(); render(); });
    },
    capturing: () => !!capture,
    clipped: (hit) => !!clipOf(hit.object) && cut.all.some((p) => p.distanceToPoint(hit.point) < -1e-4),
    forget(mesh) { dropDecals(mesh); for (const [key, field] of fields) if (field.hides.includes(mesh.userData.id)) dropField(key); if (cut) this.recut(); },

    api: {
      // Corte só na visualização: fica o lado para onde `normal` aponta
      setCut(info) {
        dropCaps();
        cut = null;
        if (info) {
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...info.normal).normalize(), new THREE.Vector3(...info.point));
          cut = { plane, all: [plane], caps: [], fill: info.fill !== false, except: info.except };
        }
        for (const mesh of meshes.values()) apply(mesh);
        if (cut) buildCaps();
        render();
      },
      // Só desliza: a máscara e os materiais continuam os mesmos
      cutting: () => !!cut,
      // Área e contorno da seção de cada peça no plano
      cutInfo(ids, normal, point) {
        const n = new THREE.Vector3(...normal).normalize(), o = new THREE.Vector3(...point), out = [];
        const u = Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1).cross(n).normalize() : new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x).normalize(), w = n.clone().cross(u);
        for (const id of ids) {
          const mesh = meshes.get(id), pos = mesh?.geometry.attributes.position, index = mesh?.geometry.index;
          if (!index) continue;
          mesh.updateMatrixWorld();
          const count = pos.count, flat = new Float64Array(count * 3), v = new THREE.Vector3();
          for (let i = 0; i < count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(o); flat[i * 3] = v.dot(u); flat[i * 3 + 1] = v.dot(w); flat[i * 3 + 2] = v.dot(n) + 1e-7; }
          let area = 0, length = 0, ix = 0, iy = 0, ixy = 0, sx = 0, sy = 0;
          for (let i = 0; i < index.count; i += 3) {
            const t = [0, 1, 2].map((k) => index.getX(i + k) * 3), side = t.map((k) => flat[k + 2] > 0);
            if (side[0] === side[1] && side[1] === side[2]) continue;
            let from = null, to = null;
            for (let k = 0; k < 3; k++) {
              const a = t[k], b = t[(k + 1) % 3];
              if (side[k] === side[(k + 1) % 3]) continue;
              const s = flat[a + 2] / (flat[a + 2] - flat[b + 2]), q = [flat[a] + (flat[b] - flat[a]) * s, flat[a + 1] + (flat[b + 1] - flat[a + 1]) * s];
              if (side[k]) from = q; else to = q; // sai do lado de cima e volta: sempre o mesmo sentido
            }
            const c = to[0] * from[1] - from[0] * to[1];
            area += c / 2;
            length += Math.hypot(to[0] - from[0], to[1] - from[1]);
            sx += (c * (from[1] + to[1])) / 6; sy += (c * (from[0] + to[0])) / 6;
            ix += (c * (from[1] ** 2 + from[1] * to[1] + to[1] ** 2)) / 12; iy += (c * (from[0] ** 2 + from[0] * to[0] + to[0] ** 2)) / 12;
            ixy += (c * (from[0] * to[1] + 2 * from[0] * from[1] + 2 * to[0] * to[1] + to[0] * from[1])) / 24;
          }
          if (Math.abs(area) < 1e-6) continue;
          const sign = Math.sign(area), cx = sy / area, cy = sx / area;
          out.push({ id, area: area * sign, length, center: o.clone().addScaledVector(u, cx).addScaledVector(w, cy).toArray(), ix: (ix - area * cy * cy) * sign, iy: (iy - area * cx * cx) * sign, ixy: (ixy - area * cx * cy) * sign });
        }
        return out;
      },

      setStyle(name) { style = name; window.Model3DStudio.syncScene(); },
      style: () => style,

      // Zebra, ângulo de saída… (null devolve o normal)
      setPaint(id, kind, options = {}) {
        const mesh = meshes.get(id);
        if (!mesh) return;
        const made = kind && PAINTS[kind](options);
        paint(mesh, made ? new THREE.ShaderMaterial({ side: THREE.DoubleSide, clipping: true, clippingPlanes: clipOf(mesh), uniforms: made.uniforms, vertexShader: VERTEX, fragmentShader: `varying vec3 vN; varying vec3 vP; varying vec3 vW; ${made.pars || ""}\n${CLIP.fpars} void main() { ${CLIP.fragment} ${made.body} }` }) : null, kind);
        apply(mesh);
        render();
      },

      // Cores por ponto. `on`: a peça em cujas coordenadas estão os pontos (sem ela, no mundo); `hides`: as que somem.
      // { positions, index, values, min, max, bands, shift, bare }
      setField(key, info) {
        dropField(key);
        if (info) {
          const g = new THREE.BufferGeometry(), t = new Float32Array(info.values.length * 2);
          g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(info.positions), 3));
          if (info.normals) g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(info.normals), 3));
          g.setAttribute("uv", new THREE.BufferAttribute(t, 2));
          g.setIndex(new THREE.BufferAttribute(Uint32Array.from(info.index), 1));
          const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rampTexture(info.bands), roughness: 0.75, flatShading: !info.normals, side: THREE.DoubleSide, clippingPlanes: cut ? cut.all : null }));
          mesh.raycast = () => {};
          mesh.frustumCulled = false;
          mesh.userData.keep = true;
          const hides = info.hides || (info.on ? [info.on] : []), field = { mesh, hides, bare: !!info.bare, base: Float32Array.from(info.positions), shift: info.shift };
          fields.set(key, field);
          (info.on ? meshes.get(info.on) : scene).add(mesh);
          for (const id of hides) { const m = meshes.get(id); if (m) { m.userData.field = field; apply(m); } }
          this.fieldValues(key, info.values, info.min, info.max);
        }
        render();
      },
      fieldValues(key, values, min, max) {
        const field = fields.get(key);
        if (!field) return;
        const uv = field.mesh.geometry.attributes.uv, size = max - min || 1, n = field.mesh.material.map.image.width, room = field.mesh.material.map.magFilter === THREE.NearestFilter ? 1e-4 : 0.5 / n;
        for (let i = 0; i < values.length; i++) uv.array[i * 2] = Math.min(1 - room, Math.max(room, (values[i] - min) / size));
        uv.needsUpdate = true;
        render();
      },
      // Deslocamento vezes `scale`; `shift` troca o deslocamento guardado
      fieldShift(key, scale, shift) {
        const field = fields.get(key);
        if (shift) field && (field.shift = shift);
        if (!field?.shift) return;
        const at = field.mesh.geometry.attributes.position;
        for (let i = 0; i < at.array.length; i++) at.array[i] = field.base[i] + field.shift[i] * scale;
        at.needsUpdate = true;
        render();
      },
      hasField: (key) => fields.has(key),

      getCamera: () => ({ position: camera.position.toArray().map((v) => Math.round(v * 1000) / 1000), target: controls.target.toArray().map((v) => Math.round(v * 1000) / 1000), fov: camera.fov }),
      setCamera(info, ms = 450) {
        const from = camera.position.clone(), look = controls.target.clone(), lens = camera.fov, to = new THREE.Vector3(...info.position), end = new THREE.Vector3(...info.target), run = ++flying;
        const at = (t) => {
          // A distância acompanha a lente, para a peça não saltar de tamanho no caminho
          controls.target.lerpVectors(look, end, t);
          const fov = lens + ((info.fov || lens) - lens) * t, k = (f) => Math.tan(THREE.MathUtils.degToRad(f / 2));
          const a = from.clone().sub(look).multiplyScalar(k(lens)), b = to.clone().sub(end).multiplyScalar(k(info.fov || lens)), way = a.clone().normalize().lerp(b.clone().normalize(), t);
          if (way.lengthSq() < 1e-6) way.set(0, -1, 0.2);
          camera.position.copy(controls.target).addScaledVector(way.normalize(), (a.length() + (b.length() - a.length()) * t) / k(fov));
          if (t === 1) camera.position.copy(to);
          setLens(fov);
          controls.update();
          render();
        };
        if (!ms) return at(1);
        const begin = performance.now(), step = (now) => { if (run !== flying) return; const t = Math.min(1, Math.max(0, (now - begin) / ms)); at(t * t * (3 - 2 * t)); if (t < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      },
      // Lente nova sem mudar o tamanho da peça na tela
      setLens(fov) { const k = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(fov / 2)); this.setCamera({ position: camera.position.clone().sub(controls.target).multiplyScalar(k).add(controls.target).toArray(), target: controls.target.toArray(), fov }, 0); },
      orbitBy(degrees) { camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(degrees)).add(controls.target); controls.update(); render(); },

      // Quadros da cena sem grade, eixos nem marcas, no tamanho pedido
      beginCapture(width, height, background) {
        capture = { size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio(), before: scene.background, out: document.createElement("canvas"), width, height };
        Object.assign(capture.out, { width, height });
        scene.background = background ? new THREE.Color(background) : null;
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
      },
      capture() {
        const hidden = helpers().filter((o) => o?.visible), { width, height, out } = capture, pen = out.getContext("2d", { willReadFrequently: true });
        hidden.forEach((o) => { o.visible = false; });
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        scene.updateMatrixWorld();
        renderer.render(scene, camera);
        pen.clearRect(0, 0, width, height);
        pen.drawImage(renderer.domElement, 0, 0);
        hidden.forEach((o) => { o.visible = true; });
        return out;
      },
      endCapture() {
        const { size, ratio, before } = capture;
        capture = null;
        scene.background = before;
        renderer.setPixelRatio(ratio);
        renderer.setSize(size.x, size.y);
        camera.aspect = size.x / size.y;
        camera.updateProjectionMatrix();
        render();
      },
      frame(width, height, background) { this.beginCapture(width, height, background); const out = this.capture(); this.endCapture(); return out; },
      cameraBetween(a, b, t) {
        const p = [a, b].map((v) => new THREE.Vector3(...v.position).sub(new THREE.Vector3(...v.target))), way = p[0].clone().normalize().lerp(p[1].clone().normalize(), t).normalize();
        controls.target.set(...a.target).lerp(new THREE.Vector3(...b.target), t);
        camera.position.copy(controls.target).addScaledVector(way, p[0].length() + (p[1].length() - p[0].length()) * t);
        setLens(a.fov + (b.fov - a.fov) * t);
        controls.update();
      },
      // Bolinha com a aparência, para a biblioteca
      lookPreview(look) {
        env ||= environment(renderer, "estudio");
        const room = new THREE.Scene(), eye = new THREE.PerspectiveCamera(28, 1, 1, 200), size = 96, target = new THREE.WebGLRenderTarget(size, size, { samples: 4 }), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), materialFor(look, { env })), light = new THREE.DirectionalLight(0xffffff, 2.2), soft = new THREE.HemisphereLight(0xffffff, 0x334155, 0.9), pixels = new Uint8Array(size * size * 4);
        ball.rotation.x = Math.PI / 2;
        light.position.set(-20, 30, 40);
        eye.position.set(0, 0, 46);
        room.add(ball, light, soft);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(room, eye);
        renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
        renderer.setRenderTarget(null);
        const c = document.createElement("canvas"), g = c.getContext("2d"), image = g.createImageData(size, size);
        c.width = c.height = size;
        // Lido de baixo para cima, em cor linear
        const curve = (v) => { const x = v / 255; return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055); };
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = ((size - 1 - y) * size + x) * 4, b = (y * size + x) * 4; for (let k = 0; k < 3; k++) image.data[b + k] = curve(pixels[a + k]); image.data[b + 3] = pixels[a + 3]; }
        g.putImageData(image, 0, 0);
        ball.geometry.dispose();
        ball.material.dispose();
        target.dispose();
        render();
        return c.toDataURL();
      },
      // Volta de decalSpot: { point, normal } na cena
      spotPoint(id, { at, n }) {
        const mesh = meshes.get(id);
        if (!mesh) return null;
        mesh.geometry.computeBoundingBox();
        const { min, max } = mesh.geometry.boundingBox;
        return { point: new THREE.Vector3(...at.map((v, k) => min.getComponent(k) + v * (max.getComponent(k) - min.getComponent(k)))).applyMatrix4(standing(mesh)).toArray(), normal: new THREE.Vector3(...n).applyQuaternion(mesh.quaternion).toArray() };
      },
      // Onde o decalque foi posto, em fração da caixa da peça e com a direção nos eixos dela
      decalSpot(id, point, normal) {
        const mesh = meshes.get(id);
        const p = new THREE.Vector3(...point).applyMatrix4(standing(mesh).invert()), n = new THREE.Vector3(...normal).applyQuaternion(mesh.quaternion.clone().invert());
        mesh.geometry.computeBoundingBox();
        const { min, max } = mesh.geometry.boundingBox, fine = (v) => Math.round(v * 1e5) / 1e5;
        return { at: p.toArray().map((v, k) => fine((v - min.getComponent(k)) / (max.getComponent(k) - min.getComponent(k) || 1))), n: n.toArray().map(fine) };
      },
      // Os decalques da peça sobre outra geometria dela
      decalsOn(geometry, list) {
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        return list.map((d) => [d, window.Model3DStudio.decalSource(d)]).filter(([, src]) => src).map(([d, src]) => ({ geometry: decalGeometry(geometry, { ...d, p: d.at.map((v, k) => min.getComponent(k) + v * (max.getComponent(k) - min.getComponent(k))) }), map: imageTexture(src, render), opacity: d.opacity ?? 1 }));
      },
      // Peças como estão na cena, para o render: geometria, lugar e decalques
      stageParts() {
        return [...meshes.values()].filter((m) => m.visible && m.geometry.index).map((m) => { m.updateMatrixWorld(); return { id: m.userData.id, geometry: m.geometry, matrix: m.matrixWorld.clone(), color: `#${(m.userData.plain || m.material).color.getHexString()}`, side: (m.userData.plain || m.material).side, decals: (m.userData.decals || []).map((d) => ({ geometry: d.geometry, map: d.material.map, opacity: d.material.opacity })) }; });
      },
    },
  };
}
