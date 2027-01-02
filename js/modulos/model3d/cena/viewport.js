// Cena 3D: grade, câmera, seleção e (quando disponível) gizmos. Só desenha quando algo muda.
import * as THREE from "../../../../vendor/three/three.module.js";
import { OrbitControls } from "../../../../vendor/three/OrbitControls.js";
import { createViewCube } from "./viewcube.js";
import { createRuler } from "./ruler.js";
import { boxOf, createHover, nearestVertex, quickRaycast } from "./hover.js";
import { createArrow } from "./arrow.js";
import { createMeasures } from "./measures.js";
import { createBoxSelect } from "./boxselect.js";
import { createRefImages } from "./refimages.js";
import { createTableButtons, showTutorial, computeWorkplane, expandBoundsXY } from "./tablebuttons.js";
import { createFormCage } from "./formcage.js";
import { createBatch, createLooks } from "./looks.js";

export async function createViewport({ onPick, onTransform, onContext, onRuler, onRulerMenu, onDimension, onBox, canBox, onImage, onTableButton, onCamera }) {
  const el = document.createElement("div");
  el.className = "m3d-canvas";

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  // Aparelho fraco desenha em resolução menor: os pixels caem com o quadrado, e é a placa de vídeo que sente
  const weak = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, weak ? 1.25 : 2));
  el.appendChild(renderer.domElement);
  // Com Shift o navegador manda o giro no eixo horizontal, que a câmera ignora: devolve ao vertical para dar zoom
  el.addEventListener("wheel", (e) => {
    if (!e.shiftKey || e.deltaY || !e.deltaX) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    renderer.domElement.dispatchEvent(new WheelEvent("wheel", {
      bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, shiftKey: true, deltaY: e.deltaX, deltaMode: e.deltaMode,
    }));
  }, { capture: true, passive: false });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
  camera.up.set(0, 0, 1);
  camera.position.set(90, -110, 80);

  let workplane = computeWorkplane(null);
  let gridVisible = true;
  let workplaneDirty = false;
  let activeSketchBounds = null;
  let syncWorkplane = null;
  const makeGrid = (size, divisions) => {
    const g = new THREE.GridHelper(size, divisions, 0x6366f1, 0x334155);
    g.rotation.x = Math.PI / 2;
    g.material.transparent = true;
    g.material.opacity = 0.45;
    g.visible = gridVisible;
    return g;
  };
  let grid = makeGrid(workplane.size, workplane.divisions);
  const axes = new THREE.AxesHelper(20);
  const originPlanes = {};
  scene.add(grid, axes, new THREE.HemisphereLight(0xffffff, 0x334155, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  camera.add(sun);
  sun.position.set(1, 1, 1);
  scene.add(camera);

  const parts = new THREE.Group();
  scene.add(parts);

  let queued = false;
  // Somem no esboço e com uma ferramenta aberta, quando o clique na mesa já quer dizer outra coisa
  const tables = {}; // botões deitados na mesa, por nome
  const tableOn = (id) => canBox() && (window.Model3DStudio.tableButtonOn?.(id) ?? true);
  let ruler = null;
  let frameHook = null;
  let overlayHook = null; // desenho por cima da cena que acompanha a câmera (cotas dos esboços)
  const followers = new Set(); // indicadores presos a um ponto da cena
  let arrow = null;
  let measures = null;
  let jointMarks = null;
  let peerMarks = null;
  let toolMarks = null; // medidas das janelas de ferramentas
  let boxSelect = null;
  let refImages = null;
  let batch = null;
  const stay = new WeakSet(); // programas da placa de vídeo já marcados para ficar
  let looks = null; // o primeiro quadro pode ser pedido antes de tudo estar pronto
  const render = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      syncWorkplane?.();
      ruler?.update();
      arrow?.update();
      measures?.update();
      jointMarks?.update();
      peerMarks?.update();
      toolMarks?.update();
      refImages?.update();
      for (const [id, table] of Object.entries(tables)) table.group.visible = tableOn(id);
      if (looks?.capturing()) return;
      // Peça que ocupa poucos pixels não desenha: em montagem grande, são centenas de pedidos por nada.
      // A escolhida fica, e tudo volta depois do quadro
      const culled = [];
      try {
        if (meshes.size > 40) for (const mesh of meshes.values()) {
          if (!mesh.visible || mesh.userData.outline?.visible) continue;
          const g = mesh.geometry;
          if (!g.index) continue;
          if (!g.boundingSphere) g.computeBoundingSphere();
          const radius = g.boundingSphere.radius * Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
          if (radius / camera.position.distanceTo(mesh.position) < 0.004) { mesh.visible = false; culled.push(mesh); }
        }
      } catch (_) { /* cena ainda montando */ }
      // Peças paradas vão juntas para a placa de vídeo. Enquanto houver grupo a montar, os próximos quadros continuam
      const more = batch?.before();
      try { renderer.render(scene, camera); } finally { batch?.after(); for (const mesh of culled) mesh.visible = true; }
      if (more) render();
      // Um programa da placa de vídeo é jogado fora quando a última peça que o usa some, e refeito na seguinte: cada passo, com a
      // animação dele, recompilava os mesmos. São poucos tipos: ficam
      for (const program of renderer.info.programs) if (!stay.has(program)) { stay.add(program); program.usedTimes++; }
      frameHook?.();
      overlayHook?.();
      followers.forEach((place) => place());
    });
  };
  for (const id of ["assembly", "center", "params", "time"]) {
    tables[id] = createTableButtons({ id, scene, camera, el, canvas: renderer.domElement, parts, render, enabled: () => tableOn(id), onPress: (name, shift) => onTableButton?.(name, shift) });
  }

  // Peça que surge cresce a partir do próprio centro; a excluída encolhe e some
  const entering = new Set();
  const growing = new Map(); // peças que vão crescer a partir do esboço: id -> do plano até o meio
  // Extrusão: o sólido sobe do plano do desenho até a altura final (a face de baixo fica parada)
  const grow = (mesh, rise, ms = 650) => {
    const begin = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - begin) / ms));
      const done = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      mesh.scale.set(1, 1, Math.max(0.001, done));
      mesh.position.copy(mesh.userData.base || mesh.position).addScaledVector(rise, done - 1);
      render();
      if (t < 1) requestAnimationFrame(step);
    };
    step(begin);
  };
  const noMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fade = (mesh, ms, shape, done) => {
    const lines = mesh.children[0];
    const solid = mesh.userData.opacity ?? 1, seeThrough = mesh.material.transparent;
    const center = mesh.geometry.boundingBox || (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);
    const middle = center.getCenter(new THREE.Vector3());
    for (const m of [mesh.material, lines.material]) { m.transparent = true; m.needsUpdate = true; }
    // O contorno da seleção é opaco e apareceria através do corpo translúcido: fica fora enquanto a peça esmaece
    const shell = mesh.userData.outline, shown = shell?.visible;
    if (shell) shell.visible = false;
    const draw = (t) => {
      const [scale, alpha] = shape(t);
      mesh.scale.setScalar(scale);
      mesh.position.copy(mesh.userData.base || mesh.position).add(middle.clone().multiplyScalar(1 - scale).applyEuler(mesh.rotation));
      mesh.material.opacity = solid * alpha;
      lines.material.opacity = alpha;
      render();
    };
    const begin = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - begin) / ms));
      draw(t);
      if (t < 1) return requestAnimationFrame(step);
      mesh.material.transparent = seeThrough;
      lines.material.transparent = false;
      mesh.material.needsUpdate = lines.material.needsUpdate = true;
      if (shell) { shell.visible = shown; render(); }
      done?.();
    };
    draw(0);
    requestAnimationFrame(step);
  };

  // Suspender o computador costuma derrubar a placa de vídeo. O three.js refaz tudo quando o
  // contexto volta (falta só redesenhar); se não voltar em alguns segundos, o estúdio é avisado
  let lost = false, lostTimer = null;
  renderer.domElement.addEventListener("webglcontextlost", () => {
    lost = true;
    lostTimer = setTimeout(() => window.Model3DStudio.showSceneError("lost"), 3000);
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    lost = false;
    clearTimeout(lostTimer);
    window.Model3DStudio.clearSceneError();
    render();
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  let cameraTimer = 0;
  let planeAnimId = 0;
  controls.addEventListener("start", () => { planeAnimId++; });
  controls.addEventListener("change", () => {
    render();
    // Câmera parada: hora de refinar o detalhe das peças que ficaram perto
    clearTimeout(cameraTimer);
    cameraTimer = setTimeout(() => onCamera?.(), 450);
  });
  // Esquerdo gira, meio arrasta a vista (a roda dá zoom); o direito abre menus e, arrastando, seleciona
  controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
  controls.mouseButtons.RIGHT = -1;
  renderer.domElement.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); });

  new ResizeObserver(() => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h || looks?.capturing()) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }).observe(el);

  // Gizmos de mover/girar/escalar: arquivo opcional do three.js
  let gizmo = null;
  let dragging = false;
  // Com várias peças, o gizmo fica num ponto no meio delas e todas andam juntas durante o arraste
  const pivot = new THREE.Object3D();
  let group = [], groupStart = null;
  const moveGroup = () => {
    // o encaixe na grade vale para o deslocamento, não para o ponto do meio
    const delta = pivot.position.clone().sub(groupStart.pivot);
    if (snapStep) delta.set(...delta.toArray().map((v) => Math.round(v / snapStep) * snapStep));
    pivot.position.copy(groupStart.pivot).add(delta);
    group.forEach((mesh, i) => mesh.position.copy(groupStart.meshes[i]).add(delta));
  };
  try {
    const { TransformControls } = await import("../../../../vendor/three/TransformControls.js");
    gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setTranslationSnap(1);
    gizmo.setRotationSnap(THREE.MathUtils.degToRad(5));
    gizmo.addEventListener("change", render); // as cotas acompanham o arraste
    // Sombra no lugar de onde a peça saiu, só enquanto é arrastada
    let shadows = [];
    const castShadows = (on) => {
      for (const s of shadows) {
        scene.remove(s);
        s.material.dispose();
        s.children[0].material.dispose();
      }
      shadows = (on ? (gizmo.object === pivot ? group : [gizmo.object]) : []).filter((m) => m?.isMesh).map((mesh) => {
        const s = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.22, depthWrite: false }));
        const edges = new THREE.LineSegments(mesh.children[0].geometry, new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.6 }));
        s.position.copy(mesh.position);
        s.rotation.copy(mesh.rotation);
        s.scale.copy(mesh.scale);
        s.add(edges);
        scene.add(s);
        return s;
      });
      render();
    };
    gizmo.addEventListener("objectChange", () => { if (gizmo.object === pivot && groupStart) moveGroup(); workplaneDirty = true; });
    gizmo.addEventListener("dragging-changed", (e) => {
      dragging = !!e.value;
      controls.enabled = !e.value;
      castShadows(!!e.value);
      if (gizmo.object === pivot) {
        if (e.value) {
          gizmo.setTranslationSnap(null);
          groupStart = { pivot: pivot.position.clone(), meshes: group.map((mesh) => mesh.position.clone()) };
          return;
        }
        gizmo.setTranslationSnap(snapStep || null);
        groupStart = null;
        // O deslocamento de uma delas vale para todas: quem recebe move as outras selecionadas junto
        const lead = group[0];
        const round = (v) => Math.round(v * 1000) / 1000;
        onTransform(lead.userData.id, {
          position: lead.position.toArray().map(round),
          rotation: [lead.rotation.x, lead.rotation.y, lead.rotation.z].map((r) => round(THREE.MathUtils.radToDeg(r))),
          scale: [1, 1, 1],
        });
        return;
      }
      if (!e.value && gizmo.object) {
        const o = gizmo.object;
        const round = (v) => Math.round(v * 1000) / 1000;
        const scale = o.scale.toArray();
        // A malha passa a ter o tamanho final já na soltura; voltar à escala 1 sem isso
        // mostrava o tamanho antigo até o motor devolver a forma nova
        if (scale.some((s) => s !== 1)) {
          const size = scale.map((s) => Math.abs(s) || 1);
          o.geometry.scale(...size);
          o.children[0].geometry.scale(...size);
          o.scale.set(1, 1, 1);
          render();
        }
        onTransform(o.userData.id, {
          position: o.position.toArray().map(round),
          rotation: [o.rotation.x, o.rotation.y, o.rotation.z].map((r) => round(THREE.MathUtils.radToDeg(r))),
          scale,
        });
      }
    });
    scene.add(gizmo.getHelper());
  } catch (e) {
    console.warn("Gizmos indisponíveis (TransformControls.js não encontrado).");
  }

  // Clique sem arrastar seleciona a peça
  const ray = new THREE.Raycaster();
  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  const front = (list) => list.find((h) => !looks.clipped(h)); // o que o corte escondeu não recebe clique
  // Picking: pela CPU (raio com índice espacial, padrão), pela GPU (quadro de IDs + leitura de
  // pixel) ou automático (mede os dois numa montagem grande e guarda o que ganhou neste aparelho)
  const pickMode = () => localStorage.getItem("paperdash-model3d-picking") || "cpu";
  let pickTarget = null;
  const gpuPick = (e, list) => {
    const r = renderer.domElement.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width / 2)), h = Math.max(2, Math.round(r.height / 2));
    if (!pickTarget || pickTarget.width !== w || pickTarget.height !== h) {
      pickTarget?.dispose();
      pickTarget = new THREE.WebGLRenderTarget(w, h);
    }
    const saved = list.map((m) => [m, m.material, m.visible]);
    list.forEach((m, i) => {
      const id = i + 1;
      m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((id % 256) / 255, (Math.floor(id / 256) % 256) / 255, Math.floor(id / 65536) / 255, THREE.LinearSRGBColorSpace) });
      m.visible = true;
    });
    const others = [];
    scene.traverse((o) => { if (o.visible && o.isMesh && !list.includes(o)) { others.push(o); o.visible = false; } });
    const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(pickTarget);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    const px = Math.min(w - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * w)));
    const py = Math.min(h - 1, Math.max(0, Math.floor((1 - (e.clientY - r.top) / r.height) * h)));
    const pixel = new Uint8Array(4);
    renderer.readRenderTargetPixels(pickTarget, px, py, 1, 1, pixel);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    saved.forEach(([m, material, visible]) => { m.material.dispose(); m.material = material; m.visible = visible; });
    others.forEach((o) => { o.visible = true; });
    const id = pixel[0] + pixel[1] * 256 + pixel[2] * 65536;
    return id ? list[id - 1] : null;
  };
  const cpuHit = (list) => front(ray.intersectObjects(list, false));
  const gpuHit = (e, list) => {
    const mesh = gpuPick(e, list);
    return mesh ? front(ray.intersectObject(mesh, false)) : undefined;
  };
  // Automático: na primeira montagem grande, mede os dois caminhos e guarda o vencedor
  const autoPick = (e, list) => {
    let decided = localStorage.getItem("paperdash-model3d-picking-auto");
    if (!decided) {
      const time = (fn) => { const t = performance.now(); for (let i = 0; i < 5; i++) fn(); return performance.now() - t; };
      const cpu = time(() => cpuHit(list)), gpu = time(() => gpuHit(e, list));
      decided = gpu < cpu * 0.8 ? "gpu" : "cpu"; // empate ou margem pequena: fica o caminho simples
      localStorage.setItem("paperdash-model3d-picking-auto", decided);
    }
    return decided === "gpu" ? gpuHit(e, list) : cpuHit(list);
  };
  const hitAt = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const list = parts.children.filter((m) => m.visible);
    const mode = pickMode();
    if (list.length > 40 && mode === "gpu") return gpuHit(e, list);
    if (list.length > 40 && mode === "auto") return autoPick(e, list);
    return cpuHit(list);
  };
  // Esboços salvos também podem ser clicados (quando não há sólido na frente)
  const sketches = new Map();
  // Disco para os pontos soltos dos esboços (sem textura o WebGL desenha quadrados)
  const disc = document.createElement("canvas");
  disc.width = disc.height = 32;
  disc.getContext("2d").arc(16, 16, 15, 0, Math.PI * 2);
  disc.getContext("2d").fillStyle = "#fff";
  disc.getContext("2d").fill();
  const discTexture = new THREE.CanvasTexture(disc);
  // O esboço ganha quando está na frente do sólido (ou desenhado sobre a face dele)
  const partAt = (e) => {
    const solid = hitAt(e);
    const sketch = hover?.sketchAt(e, solid);
    if (sketch) return sketch.id;
    return solid?.object.userData.id || null;
  };
  // Ponto clicado (peça ou chão), com a face e o vértice vizinho para a régua
  const pointAt = (e) => {
    const hit = hitAt(e);
    if (!hit) {
      const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
      if (!point) return null;
      const snapped = point.toArray().map((v) => (snapStep ? Math.round(v / snapStep) * snapStep : v));
      return { point: point.toArray(), normal: [0, 0, 1], snapped };
    }
    const r = renderer.domElement.getBoundingClientRect();
    let snapped = hit.point;
    const { geometry } = hit.object, pos = geometry.attributes.position;
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(hit.object.matrixWorld).elements;
    const close = nearestVertex(geometry, m, r, e.clientX, e.clientY, 12);
    if (close >= 0) snapped = new THREE.Vector3().fromBufferAttribute(pos, close).applyMatrix4(hit.object.matrixWorld);
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return { id: hit.object.userData.id, point: hit.point.toArray(), normal: normal.toArray(), snapped: snapped.toArray() };
  };
  const still = (e) => down && !dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 5;
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!still(e) || imageGizmo?.axis) return;
    const id = partAt(e);
    // Imagem de referência: só quando não há peça na frente nem ferramenta aberta
    const image = !id && canBox() ? refImages.hitAt(e.clientX, e.clientY) : null;
    if (e.button === 0) {
      refImages.select(image);
      onPick(id, e.shiftKey || e.ctrlKey || e.metaKey, { ...pointAt(e), element: () => hover.pickAt(e) });
    }
    // Botão direito sem arrastar abre o menu da peça
    else if (e.button === 2) {
      if (image) return onImage({ type: "menu", id: image, x: e.clientX, y: e.clientY });
      onContext(id, e.clientX, e.clientY);
    }
  });
  // No toque, segurar o dedo sobre a peça faz o papel do botão direito
  renderer.domElement.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (e.pointerType === "touch" && still(e)) onContext(partAt(e), e.clientX, e.clientY);
  });

  const hover = createHover({ scene, camera, canvas: renderer.domElement, parts, sketches, ray, render, front, busy: () => !!boxSelect?.active() || dragging || !!(gizmo?.enabled && gizmo.axis) || !!arrow?.active() });
  boxSelect = createBoxSelect({
    camera, el, canvas: renderer.domElement, enabled: canBox, onBox,
    objects: () => [...parts.children, ...sketches.values()].filter((o) => o.visible && o.userData.id),
  });
  // Setas e anéis próprios das imagens de referência, para movê-las e girá-las em qualquer eixo
  let imageGizmo = null;
  if (gizmo) {
    imageGizmo = new gizmo.constructor(camera, renderer.domElement);
    imageGizmo.setMode("rotate");
    imageGizmo.setRotationSnap(THREE.MathUtils.degToRad(5));
    imageGizmo.addEventListener("change", render);
    imageGizmo.addEventListener("dragging-changed", (e) => { dragging = !!e.value; controls.enabled = !e.value; });
    scene.add(imageGizmo.getHelper());
  }
  refImages = createRefImages({
    gizmo: imageGizmo, scene, camera, el, canvas: renderer.domElement, render, ray, onEvent: onImage, snap: () => snapStep,
    blocked: { tool: () => !canBox(), part: (e) => !!partAt(e) },
  });
  arrow = createArrow({ scene, camera, el, canvas: renderer.domElement, render });
  // Gaiola das formas livres: enquanto uma seta dela é arrastada, a câmera fica parada
  const formCage = createFormCage({ scene, camera, el, canvas: renderer.domElement, render, Gizmo: gizmo?.constructor, onDrag: (on) => { dragging = on; controls.enabled = !on; } });
  measures = createMeasures({ scene, camera, el, canvas: renderer.domElement, render });
  // Indicadores das juntas: o mesmo desenho por cima da cena, em outra camada
  jointMarks = createMeasures({ scene, camera, el, canvas: renderer.domElement, render });
  // Quem mais está na sala: a caixa e o nome em volta da peça que a pessoa escolheu
  peerMarks = createMeasures({ scene, camera, el, canvas: renderer.domElement, render });
  toolMarks = createMeasures({ scene, camera, el, canvas: renderer.domElement, render });

  el.appendChild(createViewCube(camera, controls));

  const meshes = new Map();
  const overlays = new Map(); // linhas avulsas por cima da cena
  const ghosts = new THREE.Group();
  // Corte, estilos, cores por ponto, texturas e câmera. `helpers`: o que não sai em imagem e vídeo
  looks = createLooks({ scene, camera, renderer, controls, el, meshes, render, helpers: () => scene.children.filter((o) => o !== parts && o !== camera && !o.isLight && !o.userData.keep && ![...meshes.values()].includes(o)) });
  batch = createBatch({ scene, meshes, camera });
  let snapStep = 1;

  // Posição, rotação e espelho de uma peça como matriz
  const matrixOf = (f, scale = 1) => new THREE.Matrix4().compose(
    new THREE.Vector3(...f.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(THREE.MathUtils.degToRad))),
    new THREE.Vector3(f.mirror ? -scale : scale, scale, scale));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const tight = new WeakMap(); // peça → a última caixa justa dela
  // Caixa justa da peça no mundo, mesmo girada
  const boundsOf = (id) => {
    const mesh = meshes.get(id);
    const pos = mesh?.geometry.attributes.position;
    if (!pos) return null;
    mesh.updateMatrixWorld();
    // Forma pronta em ângulo reto: usa a medida exata (a malha arredondada é um pouco menor)
    const half = mesh.userData.half;
    const e = mesh.matrixWorld.elements;
    const square = [0, 1, 2].every((c) => [0, 1, 2].filter((r) => Math.abs(e[c * 4 + r]) > 1e-6).length === 1);
    if (half && square) {
      const size = [0, 1, 2].map((r) => [0, 1, 2].reduce((sum, c) => sum + Math.abs(e[c * 4 + r]) * half[c], 0));
      const center = mesh.position.toArray();
      return { min: center.map((c, i) => c - size[i]), max: center.map((c, i) => c + size[i]) };
    }
    // A régua pede isto a cada quadro: refaz só quando a peça muda
    const kept = tight.get(mesh);
    if (kept && kept.pos === pos && kept.version === pos.version && kept.e.every((v, i) => v === e[i])) return { min: [...kept.min], max: [...kept.max] };
    const p = pos.array, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.count * 3; i += 3) for (let k = 0; k < 3; k++) {
      const v = e[k] * p[i] + e[k + 4] * p[i + 1] + e[k + 8] * p[i + 2] + e[k + 12];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
    tight.set(mesh, { pos, version: pos.version, e: [...e], min, max });
    return { min: [...min], max: [...max] };
  };
  // Onde o ponteiro toca a grade (encaixando em vértices das peças e no passo da grade); null fora da cena
  const pointOnGround = (clientX, clientY) => {
    const r = renderer.domElement.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    const e = { clientX, clientY };
    const hit = pointAt(e);
    if (!hit) return null;
    const vertex = hit.snapped.some((v, i) => v !== hit.point[i]);
    const point = hit.snapped.slice(0, 2).map((v) => Math.round((vertex || !snapStep ? v : Math.round(v / snapStep) * snapStep) * 1000) / 1000);
    return point.every(Number.isFinite) ? point : null;
  };
  ruler = createRuler({ scene, camera, el, boundsOf, pointOnGround, render, onMove: onRuler, onMenu: onRulerMenu, onEdit: onDimension });
  // Para onde cada eixo do mundo aponta nos eixos da própria peça
  const localAxis = (rotation, axis) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(THREE.MathUtils.degToRad)));
    const v = new THREE.Vector3().setComponent(axis, 1).applyQuaternion(q.invert()).toArray().map(Math.abs);
    const i = v.indexOf(Math.max(...v));
    return v[i] > 0.999 ? i : -1; // -1: peça inclinada
  };

  // Metade das medidas de cada forma pronta (todas são centradas na própria origem)
  // Meia medida das formas prontas, já com a escala de cada eixo
  const halfSize = (feature) => baseHalf(feature)?.map((v, i) => v * (feature.params[["sx", "sy", "sz"][i]] ?? 1)) || null;
  const baseHalf = ({ type, params: p }) =>
    type === "box" ? [p.x / 2, p.y / 2, p.z / 2]
    : type === "cylinder" ? [p.r, p.r, p.h / 2]
    : type === "cone" ? [Math.max(p.r1, p.r2), Math.max(p.r1, p.r2), p.h / 2]
    : type === "sphere" ? [p.r, p.r, p.r]
    : type === "torus" ? [p.r + p.tube, p.r + p.tube, p.tube]
    : null;

  const flipX = new THREE.Matrix4().makeScale(-1, 1, 1);
  // Volta da matriz para o documento; um espelhamento vira a marca "mirror" (X da própria peça)
  const fromMatrix = (m, scale = 1) => {
    const mirror = m.determinant() < 0;
    const pure = mirror ? m.clone().multiply(flipX) : m;
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
    pure.decompose(position, quaternion, new THREE.Vector3());
    const e = new THREE.Euler().setFromQuaternion(quaternion);
    return { position: position.toArray().map(round), rotation: [e.x, e.y, e.z].map((r) => round(THREE.MathUtils.radToDeg(r))), mirror };
  };

  // Plano do esboço: origem e eixos (o X da peça pode estar espelhado)
  const frame = (plane) => {
    const m = matrixOf(plane);
    const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
    m.extractBasis(x, y, z);
    return { origin: new THREE.Vector3(...plane.position), x, y, z };
  };

  // Peça selecionada: o corpo mantém a cor; as arestas e o contorno de fora acendem. O contorno é a própria
  // malha, só o avesso, empurrada 3 px para fora na tela (assim a esfera, sem arestas, também aparece)
  const outline = (mesh, selected) => {
    mesh.children[0].material.color.set(selected ? 0xf59e0b : 0x1e1b4b);
    if (mesh.userData.electronicVisual) {
      if (mesh.userData.outline) mesh.userData.outline.visible = false;
      return;
    }
    let shell = mesh.userData.outline;
    if (!shell) {
      if (!selected) return;
      const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { color: { value: new THREE.Color(0xf59e0b) }, size: { value: new THREE.Vector2(1, 1) } },
        clipping: true,
        vertexShader: `uniform vec2 size;
          #include <clipping_planes_pars_vertex>
          void main() {
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vec4 at = projectionMatrix * mvPosition;
            #include <clipping_planes_vertex>
            vec2 out2 = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy * size;
            if (length(out2) > 1e-5) at.xy += normalize(out2) * 6.0 / size * at.w;
            gl_Position = at;
          }`,
        fragmentShader: `uniform vec3 color;
          #include <clipping_planes_pars_fragment>
          void main() {
            #include <clipping_planes_fragment>
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }`,
      });
      shell = mesh.userData.outline = new THREE.Mesh(mesh.geometry, material);
      shell.raycast = () => {};
      shell.onBeforeRender = (renderer) => renderer.getSize(material.uniforms.size.value);
      mesh.add(shell);
    }
    shell.visible = selected;
  };

  // Sólido translúcido ainda não criado (prévia da extrusão); vermelho quando vai cortar
  let ghost = null;
  let cellGroup = null;
  let analysis = null;
  const dropGhost = () => {
    if (!ghost) return;
    scene.remove(ghost);
    for (const part of [ghost, ghost.children[0]]) { part.geometry.dispose(); part.material.dispose(); }
    ghost = null;
  };

  let holeCursor = null; // prévia de onde o furo vai, enquanto ele é posicionado
  let holeMarks = [];
  const drawHole = (info, color) => {
    const group = new THREE.Group();
    const add = (geometry, opacity) => {
      const part = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
      part.renderOrder = 22;
      group.add(part);
    };
    add(new THREE.CircleGeometry(info.radius, 48), 0.35);
    add(new THREE.RingGeometry(info.radius * 0.88, info.radius * 1.08, 48), 1);
    add(new THREE.CircleGeometry(info.radius * 0.14, 16), 1);
    group.position.fromArray(info.point);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...info.normal).normalize());
    scene.add(group);
    return group;
  };
  const dropHole = (group) => {
    scene.remove(group);
    for (const part of group.children) { part.geometry.dispose(); part.material.dispose(); }
  };
  // Marca do fundo do furo: enquanto ela existe, a peça (ou a prévia dela) fica translúcida
  let depthMark = null, clearedPart = null;
  const clearSeeThrough = () => {
    if (!clearedPart) return;
    Object.assign(clearedPart.material, clearedPart.before);
    clearedPart.material.needsUpdate = true;
    clearedPart = null;
  };
  const seeThrough = () => {
    clearSeeThrough();
    const mesh = depthMark && (preview?.mesh || meshes.get(depthMark.id));
    if (!mesh) return;
    const { transparent, opacity, depthWrite } = mesh.material;
    clearedPart = { material: mesh.material, before: { transparent, opacity, depthWrite } };
    Object.assign(mesh.material, { transparent: true, opacity: 0.45, depthWrite: false, needsUpdate: true });
  };
  const clearDepthMark = () => {
    clearSeeThrough();
    if (!depthMark) return;
    scene.remove(depthMark.group);
    for (const part of depthMark.group.children) { part.geometry.dispose(); part.material.dispose(); }
    depthMark = null;
  };

  // Prévia de um acabamento: a forma nova por cima e a original quase transparente (ainda clicável)
  let preview = null;
  const dropPreview = () => {
    if (!preview) return;
    const { mesh, original, before } = preview;
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.children[0].geometry.dispose();
    mesh.children[0].material.dispose();
    Object.assign(original.material, before);
    original.material.needsUpdate = true;
    original.children[0].visible = true;
    preview = null;
  };

  const tmpBox = new THREE.Box3();
  const includeObjectBounds = (acc, obj) => {
    if (!obj?.visible) return acc;
    const g = obj.geometry;
    if (!g?.attributes?.position?.count) return acc;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingBox || g.boundingBox.isEmpty()) return acc;
    obj.updateMatrix();
    tmpBox.copy(g.boundingBox).applyMatrix4(obj.matrix);
    return expandBoundsXY(acc, tmpBox.min.x, tmpBox.max.x, tmpBox.min.y, tmpBox.max.y, tmpBox.min.z, tmpBox.max.z);
  };
  syncWorkplane = () => {
    if (!workplaneDirty) return;
    workplaneDirty = false;
    let bounds = null;
    for (const mesh of meshes.values()) bounds = includeObjectBounds(bounds, mesh);
    for (const line of sketches.values()) bounds = includeObjectBounds(bounds, line);
    if (preview?.mesh) bounds = includeObjectBounds(bounds, preview.mesh);
    if (ghost) bounds = includeObjectBounds(bounds, ghost);
    if (activeSketchBounds) {
      bounds = expandBoundsXY(
        bounds,
        activeSketchBounds.minX, activeSketchBounds.maxX,
        activeSketchBounds.minY, activeSketchBounds.maxY,
        activeSketchBounds.minZ, activeSketchBounds.maxZ,
      );
    }
    const next = computeWorkplane(bounds);
    if (next.size !== workplane.size || next.divisions !== workplane.divisions) {
      scene.remove(grid);
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => m.dispose());
      grid = makeGrid(next.size, next.divisions);
      scene.add(grid);
    }
    if (next.far !== camera.far) {
      camera.far = next.far;
      camera.updateProjectionMatrix();
    }
    if (next.halfSize !== workplane.halfSize) {
      for (const table of Object.values(tables)) table.setTableHalfSize?.(next.halfSize);
    }
    workplane = next;
  };

  return {
    ...looks.api,
    el,
    workplaneInfo: () => ({ ...workplane }),
    setActiveSketchBounds(plane, uvBounds) {
      let next = null;
      if (plane && uvBounds && [uvBounds.minU, uvBounds.maxU, uvBounds.minV, uvBounds.maxV].every(Number.isFinite)) {
        const f = frame(plane);
        const corners = [
          [uvBounds.minU, uvBounds.minV],
          [uvBounds.maxU, uvBounds.minV],
          [uvBounds.maxU, uvBounds.maxV],
          [uvBounds.minU, uvBounds.maxV],
        ];
        for (const [u, v] of corners) {
          const p = f.origin.clone().addScaledVector(f.x, u).addScaledVector(f.y, v);
          next = expandBoundsXY(next, p.x, p.x, p.y, p.y, p.z, p.z);
        }
      }
      const prev = activeSketchBounds;
      const same = (!prev && !next) || (prev && next
        && Math.abs(prev.minX - next.minX) < 0.5 && Math.abs(prev.maxX - next.maxX) < 0.5
        && Math.abs(prev.minY - next.minY) < 0.5 && Math.abs(prev.maxY - next.maxY) < 0.5);
      if (same) return;
      activeSketchBounds = next;
      workplaneDirty = true;
      render();
    },
    tableRect: (id) => (tables[id]?.group.visible ? tables[id].rect() : null),
    showTutorial: (e, title, text, items) => showTutorial(el, e, title, text, items),
    lost: () => lost,
    // Onde o furo termina: fundo destacado e o contorno até a boca, por cima da peça, que fica translúcida.
    // `info`: { id, point, dir, radius, depth }
    setDepthMark(info) {
      clearDepthMark();
      if (info) {
        const { radius, depth } = info;
        const group = new THREE.Group();
        const paint = (opacity) => ({ color: 0xfb923c, transparent: true, opacity, depthTest: false, depthWrite: false });
        const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshBasicMaterial({ ...paint(0.55), side: THREE.DoubleSide }));
        fill.position.z = depth;
        const circle = (z) => Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z);
        });
        const line = (kind, points, opacity) => new kind(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial(paint(opacity)));
        const sides = circle(0).filter((_, i) => i % 12 === 0).flatMap((p) => [p, p.clone().setZ(depth)]);
        group.add(fill, line(THREE.LineLoop, circle(depth), 1), line(THREE.LineLoop, circle(0), 0.5), line(THREE.LineSegments, sides, 0.5));
        group.position.fromArray(info.point);
        group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...info.dir).normalize());
        for (const part of group.children) part.renderOrder = 19;
        scene.add(group);
        depthMark = { group, id: info.id };
        seeThrough();
      }
      render();
    },

    setPreview(id, data) {
      clearSeeThrough();
      dropPreview();
      const original = data && meshes.get(id);
      if (original) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.55 }));
        const edges = new THREE.BufferGeometry();
        edges.setAttribute("position", new THREE.BufferAttribute(data.edges, 3));
        mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x1e1b4b })));
        mesh.position.copy(original.position);
        mesh.rotation.copy(original.rotation);
        const { transparent, opacity, depthWrite } = original.material;
        preview = { mesh, original, before: { transparent, opacity, depthWrite } };
        Object.assign(original.material, { transparent: true, opacity: 0.12, depthWrite: false, needsUpdate: true });
        original.children[0].visible = false;
        scene.add(mesh);
      }
      seeThrough();
      workplaneDirty = true;
      render();
    },
    setFrameHook(fn) { frameHook = fn; render(); },
    setOverlayHook(fn) { overlayHook = fn; render(); },
    // Chamado logo depois de cada desenho, já com a câmera nova: o indicador anda junto com a cena
    follow(fn) { followers.add(fn); render(); return () => followers.delete(fn); },

    setGhost(data, position, rotation, cut) {
      dropGhost();
      if (data) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
        ghost = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: cut ? 0xf87171 : 0x818cf8, roughness: 0.55, transparent: true, opacity: 0.6, depthWrite: false, depthTest: !cut, side: THREE.DoubleSide }));
        const edges = new THREE.BufferGeometry();
        edges.setAttribute("position", new THREE.BufferAttribute(data.edges, 3));
        ghost.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: cut ? 0xfca5a5 : 0xc7d2fe, depthTest: !cut })));
        ghost.position.fromArray(position);
        ghost.rotation.set(...rotation.map(THREE.MathUtils.degToRad));
        scene.add(ghost);
      }
      workplaneDirty = true;
      render();
    },

    moveGhost(position) {
      if (!ghost) return;
      ghost.position.fromArray(position);
      render();
    },

    // Para revolucionar: como um desenho neste plano gira em torno de cada eixo do mundo. Eixo no próprio
    // plano é direto; o perpendicular exige erguer o desenho (standing) até o plano conter o eixo
    revolveFrames(plane, canStand) {
      const f = frame(plane);
      return ["X", "Y", "Z"].map((name, i) => {
        const axis = new THREE.Vector3().setComponent(i, 1);
        const flat = { name, ex: f.x.toArray(), ey: f.y.toArray(), rotation: plane.rotation, standing: false };
        if (Math.abs(axis.dot(f.x)) > 0.999) return { ...flat, local: "x" };
        if (Math.abs(axis.dot(f.y)) > 0.999) return { ...flat, local: "y" };
        if (!canStand || Math.abs(axis.dot(f.z)) < 0.999) return { ...flat, local: null };
        const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.x, axis, f.x.clone().cross(axis)));
        return { name, local: "y", ex: f.x.toArray(), ey: axis.toArray(), standing: true, rotation: [e.x, e.y, e.z].map((r) => round(THREE.MathUtils.radToDeg(r))) };
      });
    },

    // De frente para o plano não dá para ver a altura: inclina a câmera em volta do ponto
    tiltFrom(plane, point) {
      const f = frame(plane);
      const from = camera.position.clone(), target = controls.target.clone();
      const view = from.clone().sub(target).normalize();
      if (Math.abs(view.dot(f.z)) < 0.9) return;
      const center = new THREE.Vector3(...point);
      const way = f.z.clone().addScaledVector(f.y, -0.9).addScaledVector(f.x, 0.6).normalize();
      const end = center.clone().addScaledVector(way, from.distanceTo(target));
      const begin = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - begin) / 300);
        camera.position.lerpVectors(from, end, t);
        controls.target.lerpVectors(target, center, t);
        controls.update();
        render();
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    // Direção do alvo até a câmera: diz de que lado a cena está sendo vista
    viewSide() { return camera.position.clone().sub(controls.target).toArray(); },

    // Ponto de uma peça (ou plano) dado nas coordenadas dele
    offsetPoint(plane, [u, v, w]) {
      return new THREE.Vector3(u, v, w).applyMatrix4(matrixOf(plane)).toArray().map(round);
    },

    // Peça ou esboço salvo sob o ponteiro
    itemAt(clientX, clientY) { return partAt({ clientX, clientY }); },
    // Peso do último desenho, para a janela de desempenho
    stats() { const { render: r, memory: m } = renderer.info; return { triangles: r.triangles, calls: r.calls, geometries: m.geometries, textures: m.textures }; },

    // Deixa a peça quase invisível sem tirá-la do alcance do clique: a prévia aparece no lugar dela
    veil(id, on) {
      const mesh = meshes.get(id);
      if (!mesh || !!mesh.userData.veiled === on) return;
      const m = mesh.material;
      if (on) {
        mesh.userData.veiled = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, children: mesh.children.map((c) => c.visible) };
        Object.assign(m, { transparent: true, opacity: 0.04, depthWrite: false });
        mesh.children.forEach((c) => { c.visible = false; });
      } else {
        const { children, ...before } = mesh.userData.veiled;
        mesh.userData.veiled = null;
        Object.assign(m, before);
        mesh.children.forEach((c, i) => { c.visible = children[i] ?? true; });
      }
      m.needsUpdate = true;
      render();
    },

    // Cópia de `feature` levada de `from` até `to`, girando em volta de `axis` (padrão no caminho)
    along(feature, from, to, axis, radians) {
      const world = new THREE.Matrix4().makeTranslation(...to)
        .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...axis).normalize(), radians))
        .multiply(new THREE.Matrix4().makeTranslation(-from[0], -from[1], -from[2]))
        .multiply(matrixOf(feature));
      return fromMatrix(world);
    },

    // O plano `plane` visto de dentro da peça `base` (posição e rotação relativas a ela)
    relativeTo(base, plane) {
      return fromMatrix(matrixOf({ position: base.position, rotation: base.rotation }).invert().multiply(matrixOf(plane)));
    },

    // Arestas coloridas pela análise de continuidade, por cima da peça
    setAnalysis(list, position, rotation) {
      if (analysis) {
        scene.remove(analysis);
        analysis.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        analysis = null;
      }
      if (list) {
        analysis = new THREE.Group();
        analysis.position.fromArray(position);
        analysis.rotation.set(...rotation.map(THREE.MathUtils.degToRad));
        const colors = { 0: 0xf87171, 1: 0xfacc15, 2: 0x4ade80, free: 0x38bdf8 };
        for (const { points, grade } of list) {
          const segments = points.slice(1).flatMap((p, i) => [new THREE.Vector3(...points[i]), new THREE.Vector3(...p)]);
          const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segments), new THREE.LineBasicMaterial({ color: colors[grade], depthTest: false }));
          line.renderOrder = 10;
          analysis.add(line);
        }
        scene.add(analysis);
      }
      render();
    },

    // Segmentos por cima da cena, dois pontos por vez; cada `key` guarda os seus (null apaga)
    setLines(key, points, color = 0xfb923c, dashed = false) {
      const old = overlays.get(key);
      if (old) { scene.remove(old); old.geometry.dispose(); old.material.dispose(); overlays.delete(key); }
      if (points?.length) {
        const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))),
          dashed ? new THREE.LineDashedMaterial({ color, dashSize: 2, gapSize: 1.5 }) : new THREE.LineBasicMaterial({ color, depthTest: false }));
        if (dashed) line.computeLineDistances();
        line.renderOrder = 10;
        overlays.set(key, line);
        scene.add(line);
      }
      render();
    },

    // Cópias transparentes das peças em outras poses: [{ id, position, rotation, color, opacity }]
    setGhosts(list) {
      ghosts.children.forEach((g) => g.material.dispose());
      ghosts.clear();
      for (const g of list) {
        const mesh = meshes.get(g.id);
        if (!mesh) continue;
        const copy = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: g.opacity, depthWrite: false }));
        copy.position.fromArray(g.position);
        copy.rotation.set(...g.rotation.map(THREE.MathUtils.degToRad));
        copy.raycast = () => {};
        ghosts.add(copy);
      }
      if (list.length) scene.add(ghosts); else ghosts.removeFromParent();
      render();
    },

    setZebra(id, on) { this.setPaint(id, on ? "zebra" : null); },

    // Volumes do preenchimento de contorno: os escolhidos cheios, os outros quase só nas arestas
    setCells(list, position, lit = -1) {
      if (cellGroup) {
        scene.remove(cellGroup);
        cellGroup.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
        cellGroup = null;
      }
      if (list) {
        cellGroup = new THREE.Group();
        cellGroup.position.fromArray(position);
        list.forEach(({ data, on, color, at }, index) => {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
          geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
          geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
          const hot = index === lit;
          const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: hot ? 0xfacc15 : color ?? (on ? 0x818cf8 : 0x94a3b8), roughness: 0.55, transparent: true, opacity: hot ? 0.75 : on ? 0.65 : 0.08, depthWrite: false }));
          const edges = new THREE.BufferGeometry();
          edges.setAttribute("position", new THREE.BufferAttribute(data.edges, 3));
          mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: hot ? 0xfde047 : on ? 0xc7d2fe : 0x64748b })));
          // Cópias em lugares diferentes (padrão) trazem a própria posição
          if (at) {
            mesh.position.fromArray(at.position);
            mesh.rotation.set(...at.rotation.map(THREE.MathUtils.degToRad));
          }
          mesh.userData.cell = index;
          cellGroup.add(mesh);
        });
        scene.add(cellGroup);
      }
      render();
    },

    cellAt(clientX, clientY) {
      if (!cellGroup) return null;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(cellGroup.children, false)[0];
      return hit ? hit.object.userData.cell : null;
    },

    faceAt(clientX, clientY) {
      const hit = hitAt({ clientX, clientY });
      if (!hit) return null;
      return { id: hit.object.userData.id, point: hit.point.toArray(), normal: hit.face.normal.clone().transformDirection(hit.object.matrixWorld).toArray() };
    },

    // Plano apoiado na face clicada, com a origem no meio da peça
    planeFromFace({ id, point, normal }) {
      const z = new THREE.Vector3(...normal).normalize();
      const x = new THREE.Vector3(0, 0, 1).cross(z);
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
      x.normalize();
      const y = z.clone().cross(x);
      const box = boundsOf(id);
      const origin = new THREE.Vector3(...box.min).add(new THREE.Vector3(...box.max)).multiplyScalar(0.5);
      origin.addScaledVector(z, new THREE.Vector3(...point).sub(origin).dot(z));
      const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      return { position: origin.toArray().map(round), rotation: [e.x, e.y, e.z].map((r) => round(THREE.MathUtils.radToDeg(r))) };
    },

    planeLocal(plane, clientX, clientY) {
      const f = frame(plane);
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(f.z, f.origin), new THREE.Vector3());
      if (!hit) return null;
      hit.sub(f.origin);
      return [hit.dot(f.x), hit.dot(f.y)];
    },

    planeScreen(plane, [u, v]) {
      const f = frame(plane);
      const p = f.origin.clone().addScaledVector(f.x, u).addScaledVector(f.y, v).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
    },

    // Ponto do mundo nas coordenadas de um plano (projeção perpendicular)
    planeCoords(plane, point) {
      const f = frame(plane);
      const d = new THREE.Vector3(...point).sub(f.origin);
      return [d.dot(f.x), d.dot(f.y)];
    },
    worldScreen(point) {
      const p = new THREE.Vector3(...point).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
    },

    // Vira a câmera de frente para o plano (e já afasta se um esboço existente passar da vista padrão)
    lookAtPlane(plane, bounds) {
      const f = frame(plane);
      const r = renderer.domElement.getBoundingClientRect();
      let goalTarget = f.origin.clone();
      let distance = Math.max(90, camera.position.distanceTo(controls.target) * 0.8);
      if (bounds && Number.isFinite(bounds.minU) && Number.isFinite(bounds.maxU) && Number.isFinite(bounds.minV) && Number.isFinite(bounds.maxV)) {
        const cu = (bounds.minU + bounds.maxU) / 2, cv = (bounds.minV + bounds.maxV) / 2;
        const spanU = Math.max(10, bounds.maxU - bounds.minU), spanV = Math.max(10, bounds.maxV - bounds.minV);
        const vFov = THREE.MathUtils.degToRad(camera.fov);
        const tanV = Math.tan(vFov / 2) || 0.4;
        const tanH = tanV * (camera.aspect || (r.width / (r.height || 1)) || 1);
        const needed = Math.max((spanV * 1.28 * 0.5) / tanV, (spanU * 1.28 * 0.5) / tanH);
        if (needed > distance) {
          distance = needed;
          goalTarget = f.origin.clone().addScaledVector(f.x, cu).addScaledVector(f.y, cv);
        }
      }
      if (camera.far < distance * 4) { camera.far = distance * 4; camera.updateProjectionMatrix(); }
      const end = goalTarget.clone().addScaledVector(f.z, distance).addScaledVector(f.y, -distance * 0.002);
      const from = camera.position.clone(), target = controls.target.clone();
      const animId = ++planeAnimId;
      const begin = performance.now();
      const step = (now) => {
        if (animId !== planeAnimId) return;
        const t = Math.min(1, (now - begin) / 300);
        camera.position.lerpVectors(from, end, t);
        controls.target.lerpVectors(target, goalTarget, t);
        controls.update();
        render();
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },

    // Ajusta a câmera automaticamente quando uma caixa no plano do esboço ultrapassa a área visível da tela
    fitPlaneBox(plane, bounds, { margin = 32, padding = 1.28, force = false } = {}) {
      if (!bounds || !Number.isFinite(bounds.minU) || !Number.isFinite(bounds.maxU) || !Number.isFinite(bounds.minV) || !Number.isFinite(bounds.maxV)) return false;
      const r = renderer.domElement.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return false;
      const f = frame(plane);
      const { minU, maxU, minV, maxV } = bounds;
      const marginX = Math.min(margin, r.width * 0.2);
      const marginY = Math.min(margin, r.height * 0.2);
      const corners = [[minU, minV], [maxU, minV], [maxU, maxV], [minU, maxV]];
      const outside = force || corners.some(([u, v]) => {
        const p = f.origin.clone().addScaledVector(f.x, u).addScaledVector(f.y, v).project(camera);
        if (p.z < -1 || p.z > 1) return true;
        const sx = ((p.x + 1) / 2) * r.width;
        const sy = ((1 - p.y) / 2) * r.height;
        return sx < marginX || sx > r.width - marginX || sy < marginY || sy > r.height - marginY;
      });
      if (!outside) return false;
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      const goalTarget = f.origin.clone().addScaledVector(f.x, cu).addScaledVector(f.y, cv);
      const spanU = Math.max(10, maxU - minU), spanV = Math.max(10, maxV - minV);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const tanV = Math.tan(vFov / 2) || 0.4;
      const tanH = tanV * (camera.aspect || (r.width / r.height) || 1);
      const distance = Math.max(90, (spanV * padding * 0.5) / tanV, (spanU * padding * 0.5) / tanH);
      if (camera.far < distance * 4) { camera.far = distance * 4; camera.updateProjectionMatrix(); }
      const currentVec = camera.position.clone().sub(controls.target);
      const curDir = currentVec.length() > 1e-4 ? currentVec.normalize() : f.z.clone();
      const side = curDir.dot(f.z) < 0 ? -1 : 1;
      const viewDir = Math.abs(curDir.dot(f.z)) >= 0.35 ? curDir : f.z.clone().multiplyScalar(side);
      const end = goalTarget.clone().addScaledVector(viewDir, distance);
      const from = camera.position.clone(), target = controls.target.clone();
      const animId = ++planeAnimId;
      const begin = performance.now();
      const step = (now) => {
        if (animId !== planeAnimId) return;
        const t = Math.min(1, (now - begin) / 280);
        const ease = 1 - (1 - t) * (1 - t);
        camera.position.lerpVectors(from, end, ease);
        controls.target.lerpVectors(target, goalTarget, ease);
        controls.update();
        render();
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      return true;
    },

    hasGizmo: !!gizmo,
    onGizmo: () => !!(gizmo?.enabled && gizmo.axis), // o mouse está sobre uma seta ou um anel dele
    setGizmoMode(mode) { gizmo?.setMode(mode); render(); },
    setSnap(value) { snapStep = value; gizmo?.setTranslationSnap(value || null); },

    bounds: boundsOf,

    // Miniatura da cena como está na tela, para a lista de versões
    // Trechos [a, b], nas coordenadas do plano, em que a superfície da peça o atravessa
    sectionOf(plane, id) {
      const mesh = meshes.get(id);
      const pos = mesh?.geometry.attributes.position;
      if (!pos) return [];
      mesh.updateMatrixWorld();
      const f = frame(plane), index = mesh.geometry.index, v = new THREE.Vector3();
      const corners = [];
      for (let i = 0; i < (index ? index.count : pos.count); i++) {
        v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).sub(f.origin);
        corners.push([v.dot(f.x), v.dot(f.y), v.dot(f.z)]);
      }
      // Numa face que encosta no plano, só um dos lados acha o contorno: tenta um e depois o outro
      for (const edge of [-1e-3, 1e-3]) {
        const found = [];
        for (let i = 0; i + 2 < corners.length; i += 3) {
          const tri = corners.slice(i, i + 3), side = tri.map((p) => p[2] > edge);
          if (side[0] === side[1] && side[1] === side[2]) continue;
          const cut = [];
          for (let k = 0; k < 3; k++) {
            const a = tri[k], b = tri[(k + 1) % 3];
            if (side[k] === side[(k + 1) % 3]) continue;
            const t = Math.max(0, Math.min(1, a[2] / (a[2] - b[2])));
            cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
          if (cut.length === 2) found.push(cut);
        }
        if (found.length) return found;
      }
      return [];
    },
    // Caixa que envolve a peça, no mundo, com o volume e o centro de massa do sólido (pela malha)
    boundsOf(id) {
      const mesh = meshes.get(id);
      if (!mesh?.geometry.attributes.position) return null;
      mesh.updateMatrixWorld();
      const box = boxOf(mesh.geometry).clone().applyMatrix4(mesh.matrixWorld);
      const pos = mesh.geometry.attributes.position, index = mesh.geometry.index, sum = new THREE.Vector3(), m = mesh.matrixWorld.elements, p = pos.array, W = new Float64Array(9);
      let volume = 0;
      for (let i = 0; i < (index ? index.count : pos.count); i += 3) {
        for (let k = 0; k < 3; k++) {
          const v = (index ? index.array[i + k] : i + k) * 3;
          for (let c = 0; c < 3; c++) W[k * 3 + c] = m[c] * p[v] + m[c + 4] * p[v + 1] + m[c + 8] * p[v + 2] + m[c + 12];
        }
        const six = W[0] * (W[4] * W[8] - W[5] * W[7]) + W[1] * (W[5] * W[6] - W[3] * W[8]) + W[2] * (W[3] * W[7] - W[4] * W[6]); // tetraedro até a origem
        volume += six / 6;
        sum.x += ((W[0] + W[3] + W[6]) * six) / 24;
        sum.y += ((W[1] + W[4] + W[7]) * six) / 24;
        sum.z += ((W[2] + W[5] + W[8]) * six) / 24;
      }
      const center = Math.abs(volume) > 1e-6 ? sum.divideScalar(volume) : box.getCenter(new THREE.Vector3());
      return { min: box.min.toArray(), max: box.max.toArray(), volume: Math.abs(volume), center: center.toArray() };
    },
    thumbnail() {
      for (const table of Object.values(tables)) table.group.visible = false;
      renderer.render(scene, camera);
      render();
      const source = renderer.domElement;
      const small = document.createElement("canvas");
      small.width = 192;
      small.height = Math.round((192 * source.height) / source.width) || 108;
      small.getContext("2d").drawImage(source, 0, 0, small.width, small.height);
      return small.toDataURL("image/png");
    },

    // Desenho de um esboço salvo: pontos no plano dele, de dois em dois
    setSketchLines(id, points, areas = [], loose = []) {
      let line = sketches.get(id);
      if (!line) {
        line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
        line.userData.id = id;
        sketches.set(id, line);
        scene.add(line);
      }
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(points.map(([u, v]) => new THREE.Vector3(u, v, 0.1)));
      // Preenchimento leve dos contornos fechados: mostra onde dá para clicar
      let fill = line.children[0];
      if (!fill) {
        fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
        fill.userData.id = id;
        line.add(fill);
      }
      fill.geometry.dispose();
      fill.geometry = new THREE.ShapeGeometry(areas.map((area) => new THREE.Shape(area.map(([u, v]) => new THREE.Vector2(u, v)))));
      fill.position.z = 0.05;
      // Pontos soltos do esboço
      let dots = line.children[1];
      if (!dots) {
        dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0x38bdf8, size: 9 * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, map: discTexture, alphaTest: 0.5 }));
        dots.userData.id = id;
        line.add(dots);
      }
      dots.geometry.dispose();
      dots.geometry = new THREE.BufferGeometry().setFromPoints(loose.map(([u, v]) => new THREE.Vector3(u, v, 0.1)));
      workplaneDirty = true;
      render();
    },
    // Plano, eixo ou ponto de construção (`type` null apaga). Ficam junto dos esboços: clicam e somem igual
    setConstruction(id, type, size = 40) {
      let line = sketches.get(id);
      if (!type) {
        if (line) {
          scene.remove(line);
          for (const part of [line, ...line.children]) { part.geometry.dispose(); part.material.dispose(); }
          sketches.delete(id);
          workplaneDirty = true;
          render();
        }
        return;
      }
      if (!line) {
        line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc084fc }));
        const fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
        const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xc084fc, size: 13 * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, map: discTexture, alphaTest: 0.5 }));
        for (const part of [line, fill, dots]) part.userData.id = id;
        line.userData.color = 0xc084fc;
        line.add(fill, dots);
        sketches.set(id, line);
        scene.add(line);
      }
      const h = size / 2;
      const corners = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => new THREE.Vector3(u, v, 0));
      const segments = type === "plane" ? corners.flatMap((c, i) => [c, corners[(i + 1) % 4]]) : type === "axis" ? [new THREE.Vector3(0, 0, -h), new THREE.Vector3(0, 0, h)] : [];
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(segments);
      const [fill, dots] = line.children;
      fill.geometry.dispose();
      fill.geometry = type === "plane" ? new THREE.PlaneGeometry(size, size) : new THREE.BufferGeometry();
      dots.geometry.dispose();
      dots.geometry = new THREE.BufferGeometry().setFromPoints(type === "point" ? [new THREE.Vector3()] : []);
      workplaneDirty = true;
      render();
    },

    // Rotação (graus) de um plano com essa normal; `along` diz para onde fica o eixo X dele
    rotationFor(normal, along) {
      const z = new THREE.Vector3(...normal).normalize();
      let x = along ? new THREE.Vector3(...along) : new THREE.Vector3(0, 0, 1).cross(z);
      x.addScaledVector(z, -x.dot(z));
      if (x.lengthSq() < 1e-6) x = new THREE.Vector3(1, 0, 0).addScaledVector(z, -z.x);
      x.normalize();
      const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
      return [e.x, e.y, e.z].map((r) => round(THREE.MathUtils.radToDeg(r)));
    },

    // Origem: grade, eixos e os planos XY, XZ e YZ, ligados e desligados pela lista de peças
    setOrigin(flags = {}) {
      gridVisible = flags.grid !== false;
      grid.visible = gridVisible;
      axes.visible = flags.axes !== false;
      const rotations = { xy: [0, 0, 0], xz: [Math.PI / 2, 0, 0], yz: [Math.PI / 2, Math.PI / 2, 0] };
      for (const [key, rotation] of Object.entries(rotations)) {
        let plane = originPlanes[key];
        if (!plane && !flags[key]) continue;
        if (!plane) {
          plane = originPlanes[key] = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
          plane.add(new THREE.LineSegments(new THREE.EdgesGeometry(plane.geometry), new THREE.LineBasicMaterial({ color: 0xfbbf24 })));
          plane.rotation.set(...rotation);
          scene.add(plane);
        }
        plane.visible = !!flags[key];
      }
      render();
    },

    localAxis,
    pointOnGround,
    setMeasure(origin, ids, center, modes) { ruler.set(origin, ids, center, modes); },

    // Enquanto uma ferramenta pede cliques, as setas de mover saem da frente
    setPickMode(mode) {
      if (gizmo) {
        gizmo.enabled = !mode;
        gizmo.getHelper().visible = !mode && !!gizmo.object; // sem ferramenta escolhida, continua escondido
      }
      hover.setMode(mode);
      render();
    },
    setMarks(list) { hover.setMarks(list); },
    restoreRefs(id, params) { return hover.restore(id, params); },
    refArrow(id, ref) { return hover.arrowFor(id, ref); },
    setArrow(info) { arrow.set(info); },
    setFormCage(info) { formCage.set(info); },
    setMeasures(items) { measures.set(items); },
    setJointMarks(items) { jointMarks.set(items); },
    setToolMarks(items) { toolMarks.set(items); },
    setPeerMarks(items) { peerMarks.set(items); },
    setImages(items) { refImages.set(items); },
    selectImage(id) { refImages.select(id); },
    handleImage(id, mode) { refImages.spatial(id, mode); },
    groundAt(x, y) { return refImages.groundAt(x, y); },
    // Ponto do chão no meio da tela
    viewCenter() {
      const r = renderer.domElement.getBoundingClientRect();
      return refImages.groundAt(r.left + r.width / 2, r.top + r.height / 2);
    },
    // Geometria das peças já no lugar, em texto (base64), para guardar fora do estúdio
    snapshot(ids) {
      const text = (array) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(binary);
      };
      return ids.filter((id) => meshes.get(id)?.geometry.index).map((id) => {
        const mesh = meshes.get(id);
        mesh.updateMatrixWorld();
        const solid = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
        const edges = mesh.children[0].geometry.clone().applyMatrix4(mesh.matrixWorld);
        const data = {
          v: text(solid.attributes.position.array), n: text(solid.attributes.normal.array),
          t: text(Uint32Array.from(solid.index.array)), e: text(edges.attributes.position.array),
        };
        solid.dispose();
        edges.dispose();
        return data;
      });
    },
    // Ponto dado nas coordenadas da peça, no mundo
    worldPoint(id, point) {
      const mesh = meshes.get(id);
      mesh.updateMatrixWorld();
      return new THREE.Vector3(...point).applyMatrix4(mesh.matrixWorld).toArray();
    },
    // Centro do maior dos triângulos (três pontos cada)
    roomiest(triangles) {
      let best = null, area = -1;
      for (let i = 0; i < triangles.length; i += 3) {
        const t = new THREE.Triangle(...[0, 1, 2].map((k) => new THREE.Vector3(...triangles[i + k])));
        if (t.getArea() > area) { area = t.getArea(); best = t.getMidpoint(new THREE.Vector3()).toArray(); }
      }
      return best;
    },
    // O ponto está sobre algum dos triângulos (três a três)?
    onTriangles(triangles, point) {
      const p = new THREE.Vector3(...point), near = new THREE.Vector3();
      for (let i = 0; i < triangles.length; i += 3) {
        const t = new THREE.Triangle(...[0, 1, 2].map((k) => new THREE.Vector3(...triangles[i + k])));
        if (t.closestPointToPoint(p, near).distanceTo(p) < 0.01) return true;
      }
      return false;
    },
    // Direção dada nas coordenadas da peça, no mundo
    worldDirection(id, direction) {
      return new THREE.Vector3(...direction).applyQuaternion(meshes.get(id).quaternion).toArray();
    },
    // Vértice, aresta ou face sob um ponto da tela
    // Onde, na tela, está um ponto da peça dado em fração da caixa dela (como o furo com rosca guarda)
    screenAt(id, at) {
      const mesh = meshes.get(id);
      if (!mesh) return null;
      const { min, max } = boxOf(mesh.geometry);
      mesh.updateMatrixWorld();
      const p = mesh.localToWorld(new THREE.Vector3(...at.map((t, i) => min.getComponent(i) + t * (max.getComponent(i) - min.getComponent(i))))).project(camera);
      return { x: ((p.x + 1) / 2) * el.clientWidth, y: ((1 - p.y) / 2) * el.clientHeight };
    },

    // Seta da profundidade do furo: sai do ponto escolhido e entra na peça
    spotArrow(id, at, normal) {
      const mesh = meshes.get(id);
      if (!mesh) return null;
      const { min, max } = boxOf(mesh.geometry);
      mesh.updateMatrixWorld();
      const point = mesh.localToWorld(new THREE.Vector3(...at.map((t, i) => min.getComponent(i) + t * (max.getComponent(i) - min.getComponent(i)))));
      const dir = new THREE.Vector3(...normal).applyQuaternion(mesh.quaternion).negate();
      return { point: point.toArray(), dir: dir.toArray() };
    },

    elementAt(clientX, clientY) { return hover.pickAt({ clientX, clientY }); },
    placeAt(id, e, free) {
      // Pontos dos esboços visíveis, no mundo (o desenho fica 0,1 acima do plano; aqui vale o plano)
      const marks = [];
      for (const line of sketches.values()) {
        const list = line.visible && line.children[1]?.geometry.attributes.position;
        if (!list) continue;
        line.updateMatrixWorld();
        for (let i = 0; i < list.count; i++) marks.push(line.localToWorld(new THREE.Vector3(list.getX(i), list.getY(i), 0)));
      }
      return hover.placeAt(id, e, free, marks);
    },

    // Círculo do furo seguindo o mouse: laranja solto, verde quando o ímã prendeu
    setHoleCursor(info) {
      if (holeCursor) dropHole(holeCursor);
      holeCursor = info ? drawHole(info, info.snap ? 0x22c55e : 0xfb923c) : null;
      render();
    },

    // Furos já marcados (Ctrl), à espera de serem calculados juntos
    setHoleMarks(list = []) {
      holeMarks.forEach(dropHole);
      holeMarks = list.map((info) => drawHole(info, 0x38bdf8));
      render();
    },

    // Nova posição para a peça encostar (sem girar): apoiada na direção da face e centrada no ponto
    stickTo(id, point, normal) {
      const mesh = meshes.get(id);
      if (!mesh) return null;
      mesh.updateMatrixWorld();
      const n = new THREE.Vector3(...normal).normalize();
      const pos = mesh.geometry.attributes.position, v = new THREE.Vector3();
      let reach = Infinity;
      const box = new THREE.Box3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        box.expandByPoint(v);
        reach = Math.min(reach, v.dot(n));
      }
      const target = new THREE.Vector3(...point);
      const move = target.clone().sub(box.getCenter(new THREE.Vector3()));
      move.addScaledVector(n, target.dot(n) - reach - move.dot(n));
      return move.add(mesh.position).toArray();
    },

    compose(group, child) {
      const k = group.params.k || 1;
      const local = matrixOf(child);
      const world = matrixOf(group, k).multiply(local);
      return fromMatrix(world);
    },

    mirrored(feature, axis, center) {
      const flip = new THREE.Vector3(1, 1, 1).setComponent(axis, -1);
      const move = new THREE.Vector3().setComponent(axis, 2 * center);
      const world = new THREE.Matrix4().makeTranslation(move.x, move.y, move.z)
        .multiply(new THREE.Matrix4().makeScale(flip.x, flip.y, flip.z)).multiply(matrixOf(feature));
      // As formas prontas são simétricas em X: M·R·Mx é uma rotação comum
      return fromMatrix(world);
    },

    turned(feature, degrees, [cx, cy]) {
      const world = new THREE.Matrix4().makeTranslation(cx, cy, 0)
        .multiply(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(degrees)))
        .multiply(new THREE.Matrix4().makeTranslation(-cx, -cy, 0))
        .multiply(matrixOf(feature));
      return fromMatrix(world);
    },

    // Malha da peça na cena, nas coordenadas dela (contato, distância e análises)
    geometryOf(id) { return meshes.get(id)?.geometry || null; },
    cameraAt() { return camera.position.toArray(); },
    pickAt(e) { return hitAt(e); },
    // Veio do motor como triângulos soltos, sem faces e arestas de verdade?
    isImported(id) { return !!meshes.get(id)?.userData.imported; },

    // Peças idênticas dividem a mesma geometria: um parafuso repetido 50 vezes ocupa uma malha só
    sharedGeos: new Map(),
    geoKey(data) {
      let h = 2166136261;
      const mix = (a) => { const step = Math.max(1, Math.floor(a.length / 8192)); for (let i = 0; i < a.length; i += step) { h ^= a[i] * 2654435761 | 0; h = Math.imul(h, 16777619); } };
      mix(data.vertices); mix(data.triangles);
      return `${data.vertices.length}|${data.triangles.length}|${data.edges.length}|${h >>> 0}`;
    },
    releaseGeo(geo) {
      if (!geo?.userData.sharedKey) { geo?.dispose(); return; }
      const entry = this.sharedGeos.get(geo.userData.sharedKey);
      if (entry && --entry.refs <= 0) { this.sharedGeos.delete(geo.userData.sharedKey); entry.geo.dispose(); entry.lines.dispose(); }
    },

    setGeometry(id, data) {
      let mesh = meshes.get(id);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.55 }));
        mesh.userData.id = id;
        mesh.raycast = quickRaycast;
        mesh.add(new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1e1b4b })));
        meshes.set(id, mesh);
        parts.add(mesh);
      }
      const key = this.geoKey(data);
      let entry = this.sharedGeos.get(key);
      if (!entry) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
        geo.setIndex(new THREE.BufferAttribute(data.triangles, 1));
        geo.userData.sharedKey = key;
        const lines = new THREE.BufferGeometry();
        lines.setAttribute("position", new THREE.BufferAttribute(data.edges, 3));
        entry = { geo, lines, refs: 0 };
        this.sharedGeos.set(key, entry);
      }
      entry.refs++;
      hover.clear();
      this.releaseGeo(mesh.geometry);
      mesh.geometry = entry.geo;
      Object.assign(mesh.userData, { faceGroups: data.faceGroups, edgeGroups: data.edgeGroups, imported: data.imported });
      mesh.children[0].geometry = entry.lines;
      if (mesh.userData.outline) mesh.userData.outline.geometry = entry.geo;
      workplaneDirty = true;
      render();
    },

    visualOf(id) { return meshes.get(id)?.userData.electronicVisual || null; },
    electronicVisualKey(id) {
      return meshes.get(id)?.userData.electronicKey || null;
    },

    setElectronicVisual(id, visualGroup, key) {
      const mesh = meshes.get(id);
      if (!mesh) return;
      const old = mesh.userData.electronicVisual;
      if (old) {
        mesh.remove(old);
        old.traverse((o) => {
          o.geometry?.dispose?.();
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((mat) => mat.dispose?.());
          }
        });
      }
      mesh.userData.electronicVisual = visualGroup || null;
      mesh.userData.electronicKey = key || null;
      if (visualGroup) mesh.add(visualGroup);
      render();
    },

    updateElectronicControl(id, params) {
      const raw = meshes.get(id)?.userData.electronicVisual?.userData.rawModel;
      if (!raw) return;
      window.Model3DStudio.applyElectronicHook?.(raw, params);
      render();
    },

    place(feature, selected) {
      hover.clear();
      const line = sketches.get(feature.id);
      if (line) {
        line.position.fromArray(feature.position);
        line.rotation.set(...feature.rotation.map(THREE.MathUtils.degToRad));
        line.visible = feature.visible !== false;
        line.material.color.set(selected ? 0xf59e0b : line.userData.color || 0x38bdf8);
        line.children[0].material.color.copy(line.material.color);
        line.children[1].material.color.copy(line.material.color);
        line.children[0].material.opacity = selected ? 0.22 : 0.1;
        workplaneDirty = true;
        return render();
      }
      const mesh = meshes.get(feature.id);
      if (!mesh) return;
      mesh.userData.half = halfSize(feature);
      mesh.position.fromArray(feature.position);
      mesh.rotation.set(...feature.rotation.map(THREE.MathUtils.degToRad));
      mesh.visible = feature.visible !== false;
      // Modo Híbrido: componente eletrônico com visual rico Three.js + envelope B-Rep
      if (feature.type === "electronic" && mesh.userData.electronicVisual) {
        const vis = mesh.userData.electronicVisual;
        const k = feature.params.k || 1;
        const sx = (feature.params.sx ?? 1) * k * (feature.mirror ? -1 : 1);
        const sy = (feature.params.sy ?? 1) * k;
        const sz = (feature.params.sz ?? 1) * k;
        vis.scale.set(sx, sy, sz);
        const showEnv = !!feature.hole || !!feature.params.showEnvelope;
        const m = mesh.userData.plain || mesh.material;
        m.color.set(feature.hole ? 0xf87171 : 0x38bdf8);
        m.transparent = true;
        m.opacity = showEnv ? 0.28 : 0.0;
        m.depthWrite = false;
        m.needsUpdate = true;
        const edges = mesh.children[0];
        edges.visible = selected || showEnv;
        edges.material.color.set(selected ? 0xf59e0b : feature.hole ? 0xf87171 : 0x38bdf8);
        if (mesh.userData.outline) mesh.userData.outline.visible = false;
        mesh.userData.opacity = m.opacity;
        mesh.userData.base = mesh.position.clone();
        entering.delete(feature.id);
        workplaneDirty = true;
        render();
        return;
      }
      // Furos aparecem cinza e translúcidos
      looks.dress(mesh, feature);
      const m = mesh.userData.plain || mesh.material;
      const surface = window.Model3DStudio.isSurface?.(feature);
      // Forma livre ainda não convertida: lilás
      const free = window.Model3DStudio.isFreeForm?.(feature);
      m.color.set(feature.tint || feature.hole && 0x94a3b8 || (surface && !free ? 0x2dd4bf : window.Model3DStudio.tintOf?.(feature) || (free ? 0xa78bfa : 0x818cf8)));
      const side = surface ? THREE.DoubleSide : THREE.FrontSide;
      if (m.side !== side) { m.side = side; m.needsUpdate = true; }
      outline(mesh, selected);
      // fade: transparência da animação (1: nenhuma)
      const veil = feature.fade ?? 1, clear = !!feature.hole || !!m.userData.glass || veil < 1, lines = mesh.children[0]?.material;
      if (lines && (lines.transparent !== veil < 1 || lines.opacity !== veil)) { if (lines.transparent !== veil < 1) lines.needsUpdate = true; Object.assign(lines, { transparent: veil < 1, opacity: veil }); }
      if (veil < 0.004) mesh.visible = false;
      mesh.userData.fade = veil;
      if (m.transparent !== clear) { m.transparent = clear; m.needsUpdate = true; }
      m.opacity = (feature.hole ? 0.4 : m.userData.glass ? 1 - m.userData.glass * 0.65 : 1) * veil;
      m.depthWrite = !feature.hole && veil === 1;
      mesh.userData.opacity = m.opacity;
      mesh.userData.base = mesh.position.clone();
      looks.placed(mesh, !!surface);
      const rise = growing.get(feature.id);
      if (rise && mesh.visible) {
        growing.delete(feature.id);
        entering.delete(feature.id);
        if (!noMotion()) grow(mesh, rise);
      } else if (entering.delete(feature.id) && mesh.visible && !noMotion()) {
        fade(mesh, 320, (t) => [1 - 0.4 * (1 - t) ** 3, 1 - (1 - t) ** 2]);
      }
      workplaneDirty = true;
      render();
    },

    // A próxima vez que esta peça for posta na cena, ela surge animada
    appear(id) {
      entering.add(id);
    },

    // A próxima vez que esta peça for posta na cena, ela cresce a partir de `rise` atrás do meio dela
    growFrom(id, rise) {
      growing.set(id, new THREE.Vector3(...rise));
    },

    // A forma atual da peça fica por cima como um fantasma que some, revelando a que entra no lugar
    dissolve(id, from = 1) {
      const mesh = meshes.get(id);
      if (!mesh || !mesh.visible || noMotion()) return;
      const material = mesh.material.clone();
      Object.assign(material, { transparent: true, opacity: from, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const old = new THREE.Mesh(mesh.geometry, material);
      const lines = new THREE.LineSegments(mesh.children[0].geometry, mesh.children[0].material.clone());
      Object.assign(lines.material, { transparent: true, opacity: from, depthWrite: false });
      old.add(lines);
      old.position.copy(mesh.position);
      old.rotation.copy(mesh.rotation);
      scene.add(old);
      const begin = performance.now();
      const step = (now) => {
        const t = Math.min(1, Math.max(0, (now - begin) / 450));
        material.opacity = lines.material.opacity = from * (1 - t * t * (3 - 2 * t));
        render();
        if (t < 1) return requestAnimationFrame(step);
        scene.remove(old);
        for (const part of [old, lines]) { part.geometry.dispose(); part.material.dispose(); }
        render();
      };
      requestAnimationFrame(step);
    },

    // Tira a peça da cena aos poucos; já não dá para clicar nela enquanto some
    vanish(id) {
      entering.delete(id);
      const mesh = meshes.get(id);
      if (!mesh || !mesh.visible || noMotion()) return;
      hover.clear();
      if (gizmo?.object === mesh) gizmo.detach();
      meshes.delete(id);
      workplaneDirty = true;
      if (mesh.userData.electronicVisual) {
        parts.remove(mesh);
        mesh.userData.electronicVisual.traverse((o) => {
          o.geometry?.dispose?.();
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
        });
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.children[0].geometry.dispose();
        mesh.children[0].material.dispose();
        render();
        return;
      }
      scene.add(mesh);
      fade(mesh, 260, (t) => [1 - 0.4 * t * t, 1 - t], () => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.children[0].geometry.dispose();
        mesh.children[0].material.dispose();
        mesh.userData.outline?.material.dispose();
        render();
      });
    },

    attach(id, ids = []) {
      const mesh = id && meshes.get(id);
      if (gizmo && !groupStart) {
        group = id ? ids.map((i) => meshes.get(i)).filter((m) => m?.visible) : [];
        if (group.length > 1) {
          const box = new THREE.Box3();
          group.forEach((m) => box.expandByObject(m));
          box.getCenter(pivot.position);
          scene.add(pivot);
          gizmo.attach(pivot);
        } else if (mesh && mesh.visible) gizmo.attach(mesh); else gizmo.detach();
      }
      render();
    },

    keepOnly(ids) {
      hover.clear();
      for (const [id, line] of sketches) {
        if (ids.has(id)) continue;
        scene.remove(line);
        line.geometry.dispose();
        line.material.dispose();
        line.children[0]?.geometry.dispose();
        line.children[0]?.material.dispose();
        line.children[1]?.geometry.dispose();
        line.children[1]?.material.dispose();
        sketches.delete(id);
      }
      for (const [id, mesh] of meshes) {
        if (ids.has(id)) continue;
        if (gizmo?.object === mesh) gizmo.detach();
        looks.forget(mesh);
        if (mesh.userData.electronicVisual) {
          mesh.userData.electronicVisual.traverse((o) => {
            o.geometry?.dispose?.();
            if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
          });
        }
        parts.remove(mesh);
        this.releaseGeo(mesh.geometry);
        mesh.material.dispose();
        meshes.delete(id);
      }
      workplaneDirty = true;
      render();
    },
  };
}
