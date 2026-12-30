/* =========================================================================
   SPICE Studio 3D — spice-3d-viewport.js
   A cena da bancada: tampo com grade, luz, câmera, protoboard e o destaque
   dos furos ligados. Só desenha quando algo muda. O que não é da cena (o
   circuito, os menus) fica no editor.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";
import { OrbitControls } from "../../../../vendor/three/OrbitControls.js";
import { createBreadboard3D } from "../../../componentes/eletronica-3d/index.js";
import { createBreadboardModel, PITCH } from "./spice-breadboard-model.js";
import { createBatch } from "./spice-3d-batch.js";
import { createHighlight } from "./spice-3d-highlight.js";
import { FOV, MAX_POLAR, viewAngles, positionOf, poseOf, fitDistance, blendPose } from "./spice-3d-camera.js";

const LOOKS = {
  light: { back: 0xdfe6ef, bench: 0xc5d0de, ink: 0x475569, fine: 0.1, major: 0.2, shadow: 0.34, ground: 0x94a3b8, sun: 2.0 },
  dark: { back: 0x070d1a, bench: 0x1a2438, ink: 0x94a3b8, fine: 0.07, major: 0.15, shadow: 0.55, ground: 0x2c3648, sun: 1.8 }
};
const BENCH_Y = -8.52; // o fundo da protoboard fica em -8,5
const MOUSE_REACH = PITCH / 2, TOUCH_REACH = PITCH * 0.71, DRAG_PX = 8;
const TURN_MS = 450, SLOW_MS = 120, SLOW_FRAMES = 10;

const ERRORS = {
  blocked: ["Este aparelho não conseguiu abrir a bancada 3D", "O navegador está sem acesso à placa de vídeo. Ative a aceleração de hardware nas configurações dele e tente de novo. O esquemático 2D continua funcionando."],
  lost: ["A bancada 3D parou", "A placa de vídeo foi interrompida. Seu circuito não foi perdido."]
};

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let toldSlow = false; // o aviso de aparelho lento aparece uma vez por sessão

/* Tampo: a grade, a sombra da placa e o sumiço ao longe saem da mesma conta, num plano só. A grade
   some quando fica miúda na tela, para não virar chuvisco */
function createTable() {
  const uniforms = {
    bg: { value: new THREE.Color() }, bench: { value: new THREE.Color() }, ink: { value: new THREE.Color() },
    fineA: { value: 0 }, majorA: { value: 0 }, shadowA: { value: 0 }, r: { value: 60 },
    halfSize: { value: new THREE.Vector2() }, center: { value: new THREE.Vector2() }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 p;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 bg, bench, ink; uniform float fineA, majorA, shadowA, r; uniform vec2 halfSize, center;
      varying vec2 p;
      float line(float s) { vec2 g = abs(fract(p / s - 0.5) - 0.5) * s / fwidth(p); return 1.0 - min(min(g.x, g.y), 1.0); }
      void main() {
        float px = max(fwidth(p.x), fwidth(p.y));
        float a = max(line(2.54) * fineA * smoothstep(8.0, 18.0, 2.54 / px), line(12.7) * majorA * smoothstep(6.0, 12.0, 12.7 / px));
        vec3 c = mix(bench, ink, a);
        float d = length(max(abs(p - center - vec2(2.5, -2.0)) - halfSize, 0.0));
        float s = 1.0 - smoothstep(0.0, 12.0, d);
        c *= 1.0 - shadowA * s * s;
        gl_FragColor = vec4(mix(c, bg, smoothstep(1.6 * r, 4.8 * r, length(p - center))), 1.0);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  mesh.position.y = BENCH_Y;
  // As cores vão para a tela como estão, sem a conversão que as luzes usam
  const raw = (color, hex) => color.setHex(hex, THREE.LinearSRGBColorSpace);
  return {
    mesh,
    look(l) {
      raw(uniforms.bg.value, l.back);
      raw(uniforms.bench.value, l.bench);
      raw(uniforms.ink.value, l.ink);
      uniforms.fineA.value = l.fine;
      uniforms.majorA.value = l.major;
      uniforms.shadowA.value = l.shadow;
    },
    fit(board, box, r) {
      const middle = box.getCenter(new THREE.Vector3());
      uniforms.halfSize.value.set(board.width / 2, board.depth / 2);
      uniforms.center.value.set(0, 0);
      uniforms.r.value = r;
      mesh.scale.set(r * 10, 1, r * 10);
      mesh.position.set(middle.x, BENCH_Y, middle.z);
    }
  };
}

/** A cena, já com o renderizador criado. Lança erro se o aparelho não tem WebGL. */
function openScene(stage, { onHover, onLost, hooks }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const canvas = renderer.domElement;
  canvas.className = "spice-3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Bancada 3D com protoboard");
  stage.appendChild(canvas);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
  const sky = new THREE.HemisphereLight(0xf4f8ff, 0x94a3b8, 1.7), sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-60, 140, 80);
  const table = createTable(), batch = createBatch(), highlight = createHighlight({ reduced });
  scene.add(sky, sun, table.mesh, batch.group, highlight.group);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { minDistance: 25, maxPolarAngle: MAX_POLAR, zoomToCursor: true, screenSpacePanning: false });
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: -1 }; // o direito é do menu
  canvas.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); });

  let model = null, board = null, radius = 60, closed = false, lost = false, ready = false, lostTimer = null;
  const box = new THREE.Box3(), reach = new THREE.Box3();
  let inset = 0; // px à esquerda cobertos por um painel: a cena é enquadrada no que sobra
  const freeAspect = () => Math.max(0.2, (stage.clientWidth - inset) / (stage.clientHeight || 1));
  let trip = null; // a câmera indo de uma vista a outra: { from, to, begin }
  let moved = false; // a pessoa já mexeu na câmera?
  let turning = false, samples = [];

  /* ---------- Desenho sob demanda ---------- */
  let queued = 0;
  const render = () => { if (!queued && !closed) queued = requestAnimationFrame(frame); };
  function frame(now) {
    queued = 0;
    if (closed || lost || !ready) return;
    if (pointer) point(now);
    let more = highlight.tick(now);
    if (hooks.tick?.(now)) more = true;
    if (trip) more = travel(now) || more;
    renderer.render(scene, camera);
    hooks.painted?.();
    // Girando, o tempo até o quadro seguinte diz se o aparelho dá conta
    if (turning && !toldSlow && samples.length < SLOW_FRAMES) {
      requestAnimationFrame((next) => {
        samples.push(next - now);
        if (samples.length < SLOW_FRAMES || toldSlow || [...samples].sort((a, b) => a - b)[SLOW_FRAMES >> 1] <= SLOW_MS) return;
        toldSlow = true;
        window.showToast?.("A bancada 3D está lenta neste aparelho. O esquemático 2D é mais rápido.", "info");
      });
    }
    if (more) render();
  }

  /* ---------- Câmera ---------- */
  const pose = () => poseOf(camera.position.toArray(), controls.target.toArray());
  const take = (p) => {
    camera.position.fromArray(positionOf(p));
    controls.target.fromArray(p.target);
    controls.update();
  };
  const poseFor = (view) => {
    const { theta, phi } = view === "enquadrar" ? pose() : viewAngles(view, freeAspect());
    const middle = box.getCenter(new THREE.Vector3()), target = [middle.x, -2, middle.z];
    return { theta, phi, target, dist: fitDistance({ theta, phi }, { min: box.min.toArray(), max: box.max.toArray() }, target, freeAspect()) };
  };
  function travel(now) {
    trip.begin ??= now;
    const t = Math.min(1, (now - trip.begin) / TURN_MS), going = blendPose(trip.from, trip.to, t);
    if (t === 1) trip = null;
    take(going);
    return t < 1;
  }
  /** view: "perspectiva", "topo" ou "enquadrar" (que mantém os ângulos de agora). */
  const view = (name, { now = false } = {}) => {
    const to = poseFor(name);
    controls.maxDistance = Math.max(600, to.dist * 4);
    if (now || reduced()) { trip = null; take(to); } else trip = { from: pose(), to };
    render();
  };
  // O ponto olhado não sai de perto da bancada: a câmera volta junto, para a vista não virar
  controls.addEventListener("change", () => {
    if (turning) moved = true; // só um toque para acender um furo não conta
    if (!trip) {
      const kept = reach.clampPoint(controls.target, new THREE.Vector3());
      if (!kept.equals(controls.target)) {
        camera.position.add(kept).sub(controls.target);
        controls.target.copy(kept);
      }
    }
    render();
  });
  controls.addEventListener("start", () => { trip = null; turning = true; });
  controls.addEventListener("end", () => { turning = false; });

  /* ---------- O furo apontado ---------- */
  let pointer = null; // o último ponto ainda não tratado: no máximo uma conta por quadro
  const ray = new THREE.Raycaster(), top = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const aim = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    return ray;
  };
  /** O ponto { x, z } do topo da placa (ou da altura y) sob um ponto da tela; null se o olhar não chega lá. */
  const groundAt = (clientX, clientY, y = 0) => {
    top.constant = -y;
    return aim(clientX, clientY).ray.intersectPlane(top, hit) ? { x: hit.x, z: hit.z } : null;
  };
  /** Onde um ponto da cena aparece, em px a partir do canto da área; null se está atrás da câmera. */
  const toScreen = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return v.z < 1 ? { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight } : null;
  };
  /** O furo que está sob um ponto da tela, ou null. */
  const holeAt = (clientX, clientY, within = MOUSE_REACH) => {
    const p = model && groundAt(clientX, clientY);
    return p ? model.nearest(p.x, p.z, within) : null;
  };
  /** Acende os furos ligados a `hole`; null apaga. */
  let told = null; // o último furo avisado: durante a saída o destaque ainda mostra o anterior
  const light = (hole, now = performance.now()) => {
    if (hole !== told) { told = hole; onHover?.(hole); }
    if (highlight.set(hole ? model.connected(hole.id) : [], hole, now)) render();
  };
  function point(now) {
    const { x, y, within } = pointer;
    pointer = null;
    // O editor pode decidir o que acende: um furo, nada (null) ou deixar como está aqui (undefined)
    const chosen = hooks.point?.(x, y, within);
    light(chosen !== undefined ? chosen : x === null ? null : holeAt(x, y, within), now);
  }
  const ask = (x, y, within) => { pointer = { x, y, within }; render(); };
  let touch = null, fingers = 0;
  let extra = null; // o que há fora da placa, como a bateria: entra no enquadramento
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") {
      if (touch?.id === e.pointerId && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > DRAG_PX) touch = null;
    } else if (!e.buttons) ask(e.clientX, e.clientY, MOUSE_REACH);
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    fingers++;
    touch = fingers === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  });
  const lift = (e) => {
    if (e.pointerType !== "touch") return;
    fingers = Math.max(0, fingers - 1);
    if (e.type === "pointerup" && touch?.id === e.pointerId) ask(e.clientX, e.clientY, TOUCH_REACH);
    touch = null;
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !e.buttons) ask(null); });

  /* ---------- Placa, tema e tamanho ---------- */
  const measure = () => {
    box.set(new THREE.Vector3(-model.width / 2, -model.height, -model.depth / 2), new THREE.Vector3(model.width / 2, 0, model.depth / 2));
    if (extra) box.union(extra);
    radius = Math.max(60, Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2);
    reach.copy(box).expandByScalar(radius);
    reach.min.y = -8.5;
    reach.max.y = 30;
    table.fit(model, box, radius);
  };
  const setBoard = ({ kind, splitRails } = {}) => {
    model = createBreadboardModel(kind, { splitRails });
    board?.traverse((m) => { m.geometry?.dispose(); m.material?.map?.dispose(); });
    board = createBreadboard3D({ cols: model.cols, splitRails: model.splitRails });
    // O contato de metal vem na mesma altura do fundo do furo, e de perto os dois piscariam
    board.children.filter((m) => m.isInstancedMesh)[1].position.y = 0.01;
    light(null, 0);
    highlight.tick(Infinity);
    batch.set("placa", board);
    batch.flush();
    extra = null;
    measure();
    if (!moved) view("perspectiva", { now: true });
    render();
  };
  const setExtra = (more) => { extra = more && !more.isEmpty() ? more : null; measure(); if (!moved) view("perspectiva", { now: true }); };
  const setDark = (dark) => {
    const l = LOOKS[dark ? "dark" : "light"];
    table.look(l);
    renderer.setClearColor(l.back);
    sky.groundColor.setHex(l.ground);
    sun.intensity = l.sun;
    render();
  };
  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, -inset / 2, 0, w, h); // já refaz a projeção
    if (!moved && model) view("perspectiva", { now: true });
    // Mudar o tamanho limpa o canvas: desenha já, para a cena não piscar
    if (ready && !lost) renderer.render(scene, camera);
  };
  const setInset = (px) => { if (px === inset) return; inset = px; resize(); render(); };
  const watcher = new ResizeObserver(resize);

  // Suspender o computador costuma derrubar a placa de vídeo; se ela voltar logo, o three.js refaz tudo
  canvas.addEventListener("webglcontextlost", () => {
    if (closed) return;
    lost = true;
    lostTimer = setTimeout(onLost, 3000);
  });
  canvas.addEventListener("webglcontextrestored", () => { lost = false; clearTimeout(lostTimer); render(); });

  return {
    canvas, scene, camera, renderer, controls, batch, render, view, holeAt, groundAt, toScreen, aim, light, setBoard, setExtra, setInset, setDark, resize,
    get model() { return model; },
    /** Prepara os materiais e desenha o primeiro quadro inteiro. */
    async prepare() {
      resize();
      watcher.observe(stage);
      await renderer.compileAsync(scene, camera);
      if (closed) return;
      ready = true;
      renderer.render(scene, camera);
    },
    dispose() {
      closed = true;
      cancelAnimationFrame(queued);
      clearTimeout(lostTimer);
      watcher.disconnect();
      controls.dispose();
      batch.clear();
      highlight.dispose();
      table.mesh.geometry.dispose();
      table.mesh.material.dispose();
      board?.traverse((m) => { m.geometry?.dispose(); m.material?.map?.dispose(); });
      renderer.dispose();
      if (!lost) renderer.forceContextLoss(); // o navegador limita quantas cenas ficam abertas ao mesmo tempo
      canvas.remove();
    }
  };
}

/**
 * createBench(host, { kind, splitRails, dark, onHover }): a bancada dentro de `host`, que precisa ter altura.
 * Mostra o aviso de carregamento e os de erro, com "Tentar de novo". `ready` diz se a cena abriu.
 * onHover(furo) recebe { id, x, z, net }, ou null quando nenhum está apontado.
 * hooks, para o editor: fill(cena) põe as peças numa cena nova, antes de ela aparecer; point(x, y, alcance) escolhe o que acende;
 * tick(agora) anda as animações e devolve true enquanto faltar; painted() roda depois de cada quadro.
 */
export function createBench(host, { kind = "breadboard_830", splitRails = false, dark = false, onHover = null, hooks = {} } = {}) {
  const stage = document.createElement("div");
  stage.className = "spice-3d-stage";
  host.appendChild(stage);
  let options = { kind, splitRails }, inner = null, gone = false, timers = [];
  const paintStage = () => stage.classList.toggle("is-dark", dark);
  paintStage();

  const clearNotice = () => {
    timers.forEach(clearTimeout);
    timers = [];
    stage.querySelectorAll(".spice-3d-loading, .spice-3d-error").forEach((el) => el.remove());
  };
  const showLoading = () => {
    const box = document.createElement("div");
    box.className = "spice-3d-loading";
    box.setAttribute("role", "status");
    stage.appendChild(box);
    timers.push(setTimeout(() => {
      box.innerHTML = `<div class="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-medium text-slate-600 dark:text-slate-300">
        <i class="spice-3d-spin"></i>
        <span>Preparando a bancada 3D...<small hidden>A primeira abertura demora um pouco mais.</small></span>
      </div>`;
    }, 250), setTimeout(() => { const more = box.querySelector("small"); if (more) more.hidden = false; }, 1200));
  };
  const close = () => { inner?.dispose(); inner = null; };
  const fail = (which) => {
    clearNotice();
    close();
    const [title, text] = ERRORS[which], box = document.createElement("div");
    box.className = "spice-3d-error";
    box.setAttribute("role", "alert");
    box.innerHTML = `<b>${title}</b><p>${text}</p><button type="button" class="spice-btn">Tentar de novo</button>`;
    box.querySelector("button").addEventListener("click", () => { bench.ready = start(); });
    stage.appendChild(box);
  };

  async function start() {
    clearNotice();
    showLoading();
    // Um quadro de folga, para a área e o aviso aparecerem antes da parte demorada
    await new Promise((done) => setTimeout(done));
    if (gone) return false;
    let mine = null;
    try {
      mine = inner = openScene(stage, { onHover, onLost: () => fail("lost"), hooks });
      mine.setDark(dark);
      mine.setBoard(options);
      hooks.fill?.(mine);
      await mine.prepare();
    } catch (error) {
      if (gone || inner !== mine) return false;
      console.error(error);
      fail("blocked");
      return false;
    }
    if (gone || inner !== mine) return false;
    clearNotice();
    mine.canvas.classList.add("is-ready");
    return true;
  }

  const bench = {
    ready: null,
    stage,
    /** A cena por dentro (batch, model, holeAt…), ou null enquanto não abriu ou se deu erro. */
    get scene() { return inner; },
    view: (name) => inner?.view(name),
    setBoard(next) { options = { ...options, ...next }; inner?.setBoard(options); },
    setDark(on) { dark = !!on; paintStage(); inner?.setDark(dark); },
    dispose() { gone = true; clearNotice(); close(); stage.remove(); }
  };
  bench.ready = start();
  return bench;
}
