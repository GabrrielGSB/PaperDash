// Render: junta centenas de quadros com a luz, a sombra e a câmera um pouco diferentes em cada um.
// O resultado tem sombras macias, cantos escurecidos, foco e bordas lisas. Usa um canvas próprio.
import * as THREE from "../../../../vendor/three/three.module.js";
import { OrbitControls } from "../../../../vendor/three/OrbitControls.js";
import { ENVIRONMENTS, ENV_TURN, environment, materialFor } from "./textures.js";

const PASS = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
// Pontos bem espalhados
const spread = (i, base) => { let f = 1, r = 0; for (let n = i + 1; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };

// parts: [{ geometry, matrix, look, decals }]; view: { position, target, fov }
// bounds: { min, max } de tudo o que a cena vai ocupar, se as peças se mexem; manual: só calcula quando pedem (shoot)
export function createRender({ canvas, parts, view, onChange, bounds, manual }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(view.fov, 1, 1, 10000), box = new THREE.Box3(), group = new THREE.Group();
  camera.up.set(0, 0, 1);
  const mine = [], bodies = new Map(); // peça → as malhas dela (a própria e os decalques)
  for (const part of parts) {
    const geometry = part.geometry.clone(), material = materialFor(part.look, { fine: true, onLoad: () => restart() }), mesh = new THREE.Mesh(geometry, material);
    if (part.side !== undefined && part.side !== THREE.FrontSide) material.side = part.side;
    // O WebGL guarda o avesso na sombra; numa casca aberta, os dois lados
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(part.matrix);
    mesh.castShadow = !part.look.glass;
    mesh.receiveShadow = true;
    group.add(mesh);
    mine.push(geometry, material);
    const own = [mesh];
    bodies.set(part.id, own);
    for (const d of part.decals || []) {
      const m = new THREE.MeshPhysicalMaterial({ map: d.map.clone(), transparent: true, opacity: d.opacity, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), g = d.geometry.clone(), decal = new THREE.Mesh(g, m);
      m.map.needsUpdate = true;
      decal.matrixAutoUpdate = false;
      decal.matrix.copy(part.matrix);
      decal.receiveShadow = true;
      decal.renderOrder = 1;
      group.add(decal);
      own.push(decal);
      mine.push(g, m);
    }
  }
  scene.add(group);
  group.updateMatrixWorld(true);
  box.setFromObject(group);
  if (bounds) { box.min.fromArray(bounds.min); box.max.fromArray(bounds.max); }
  const ball = box.getBoundingSphere(new THREE.Sphere()), R = ball.radius || 10;
  const lamp = () => {
    const light = new THREE.DirectionalLight(0xffffff, 1), s = light.shadow;
    light.castShadow = true;
    s.mapSize.set(2048, 2048);
    Object.assign(s.camera, { left: -R * 1.6, right: R * 1.6, top: R * 1.6, bottom: -R * 1.6, near: R * 0.1, far: R * 12 });
    s.normalBias = R * 0.004;
    s.bias = -0.0004;
    light.target.position.copy(ball.center);
    scene.add(light, light.target);
    return light;
  };
  const sun = lamp(), sky = lamp();
  const floorSize = R * 14, fade = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d"), r = g.createRadialGradient(128, 128, 30, 128, 128, 126);
    r.addColorStop(0, "#fff"); r.addColorStop(1, "#000");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize), new THREE.ShadowMaterial({ opacity: 0.85, transparent: true, depthWrite: false }));
  floor.position.set(ball.center.x, ball.center.y, box.min.z - R * 0.002);
  floor.receiveShadow = true;
  scene.add(floor);
  // Piso polido: a peça de ponta-cabeça, vista através do chão
  const mirror = group.clone();
  for (const own of bodies.values()) own.push(...own.map((o) => mirror.children[group.children.indexOf(o)])); // o reflexo acompanha
  mirror.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = false; } });
  mirror.matrixAutoUpdate = false;
  mirror.matrix.makeTranslation(0, 0, 2 * box.min.z).multiply(new THREE.Matrix4().makeScale(1, 1, -1));
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  veil.position.copy(floor.position);
  veil.renderOrder = -1;
  scene.add(mirror, veil);

  const controls = new OrbitControls(camera, canvas);
  controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Camera(), stage = new THREE.Scene();
  quad.frustumCulled = false;
  stage.add(quad);
  const mix = new THREE.ShaderMaterial({ uniforms: { last: { value: null }, now: { value: null }, k: { value: 1 } }, vertexShader: PASS, fragmentShader: "varying vec2 vUv; uniform sampler2D last; uniform sampler2D now; uniform float k; void main() { vec4 a = texture2D(last, vUv), b = texture2D(now, vUv); b.rgb = min(b.rgb, vec3(24.0)); gl_FragColor = k >= 1.0 ? b : mix(a, b, k); }", depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const show = new THREE.ShaderMaterial({ uniforms: { now: { value: null } }, vertexShader: PASS, fragmentShader: "varying vec2 vUv; uniform sampler2D now; void main() { vec4 c = texture2D(now, vUv); gl_FragColor = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor.rgb *= gl_FragColor.a; }", depthTest: false, depthWrite: false, blending: THREE.NoBlending });

  let targets = [], count = 0, run = 0, settings = null, dead = false, lens = view.fov;
  const drop = () => { targets.forEach((t) => t.dispose()); targets = []; };
  const restart = () => { count = 0; if (!run && !dead && !manual) run = requestAnimationFrame(tick); };
  const place = (v) => { controls.target.set(...v.target); camera.position.set(...v.position); lens = v.fov || lens; camera.fov = lens; camera.updateProjectionMatrix(); controls.update(); restart(); };
  controls.addEventListener("change", restart);

  const sample = () => {
    const i = count, s = settings, info = ENVIRONMENTS[s.env], turn = THREE.MathUtils.degToRad(s.turn || 0), w = targets[0].width, h = targets[0].height;
    // Luz principal: um disco no céu, não um ponto
    const dir = new THREE.Vector3(...info.sun).normalize(), side = new THREE.Vector3(0, 0, 1).cross(dir).normalize(), up = dir.clone().cross(side), a = spread(i, 2) * Math.PI * 2, r = Math.sqrt(spread(i, 3)) * (s.soft ?? 0.2);
    const aim = (light, v) => light.position.copy(ball.center).addScaledVector(v.applyAxisAngle(new THREE.Vector3(0, 0, 1), turn).normalize(), R * 5);
    aim(sun, dir.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r));
    sun.color.set(info.tint || "#ffffff");
    sun.intensity = info.power * (s.light ?? 1);
    // Claridade do céu inteiro, uma direção por quadro: escurece os cantos
    const z = Math.sqrt(1 - spread(i, 5)), b = spread(i, 7) * Math.PI * 2, q = Math.sqrt(1 - z * z);
    aim(sky, new THREE.Vector3(q * Math.cos(b), q * Math.sin(b), Math.max(0.05, z)));
    sky.color.set(info.top).lerp(new THREE.Color(info.side), 0.5);
    sky.intensity = 1.3 * (s.light ?? 1);
    // Borda lisa e foco
    camera.setViewOffset(w, h, spread(i, 2) - 0.5, spread(i, 3) - 0.5, w, h);
    const home = camera.position.clone(), look = controls.target.clone(), away = home.distanceTo(look);
    if (s.blur > 0) {
      const x = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), y = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), g = spread(i, 11) * Math.PI * 2, e = Math.sqrt(spread(i, 13)) * away * 0.0012 * s.blur;
      camera.position.addScaledVector(x, Math.cos(g) * e).addScaledVector(y, Math.sin(g) * e);
      camera.lookAt(look);
    }
    camera.updateMatrixWorld();
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(targets[2]);
    renderer.render(scene, camera);
    camera.position.copy(home);
    camera.lookAt(look);
    camera.clearViewOffset();
    quad.material = mix;
    mix.uniforms.last.value = targets[count % 2].texture;
    mix.uniforms.now.value = targets[2].texture;
    mix.uniforms.k.value = 1 / (count + 1);
    renderer.setRenderTarget(targets[(count + 1) % 2]);
    renderer.render(stage, flat);
    count++;
  };
  const present = () => {
    quad.material = show;
    show.uniforms.now.value = targets[count % 2].texture;
    renderer.setRenderTarget(null);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = settings.exposure ?? 1;
    renderer.render(stage, flat);
  };
  const tick = () => {
    run = 0;
    if (dead || !settings || !targets.length) return;
    const begin = performance.now();
    do sample(); while (count < settings.samples && performance.now() - begin < 24);
    present();
    onChange?.(count, settings.samples);
    if (count < settings.samples) run = requestAnimationFrame(tick);
  };

  place(view);
  return {
    set(next) {
      const size = !settings || settings.width !== next.width || settings.height !== next.height;
      settings = { ...next };
      if (size) {
        drop();
        renderer.setSize(next.width, next.height, false);
        targets = [0, 1, 2].map((i) => new THREE.WebGLRenderTarget(next.width, next.height, { type: i < 2 ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: i === 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
        camera.aspect = next.width / next.height;
        camera.updateProjectionMatrix();
      }
      const env = environment(renderer, next.env), turn = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeRotationFromEuler(ENV_TURN).multiply(new THREE.Matrix4().makeRotationZ(-THREE.MathUtils.degToRad(next.turn || 0))));
      scene.environment = env;
      scene.environmentRotation.copy(turn);
      scene.environmentIntensity = 0.75 * (next.light ?? 1);
      scene.background = next.background === "env" ? env : next.background ? new THREE.Color(next.background) : null;
      scene.backgroundRotation.copy(turn);
      scene.backgroundBlurriness = 0.35;
      floor.visible = next.floor !== "none";
      const gloss = next.floor === "gloss" && !!next.background && next.background !== "env";
      mirror.visible = veil.visible = gloss;
      if (gloss) { veil.material.color.set(next.background); veil.material.opacity = 0.86; }
      restart();
    },
    place,
    view: () => ({ position: camera.position.toArray(), target: controls.target.toArray(), fov: lens }),
    samples: () => count,
    // Outra forma para a peça (os decalques ficam como estavam)
    reshape(id, geometry) {
      const own = bodies.get(id), next = geometry.clone(), old = own[0].geometry;
      own[0].geometry = own[own.length / 2].geometry = next;
      mine.push(next);
      old.dispose();
    },
    // Peças em outro lugar: Map(peça → { matrix, fade, tint }); quem não está nele some
    pose(at) {
      for (const [id, own] of bodies) {
        const now = at.get(id);
        own.forEach((o, i) => {
          o.visible = !!now;
          if (!now) return;
          o.matrix.copy(now.matrix);
          const m = o.material, first = (m.userData.first ||= { opacity: m.opacity, transparent: m.transparent, color: m.color.clone(), cast: o.castShadow }), fade = now.fade ?? 1;
          m.opacity = first.opacity * fade;
          if (m.transparent !== (first.transparent || fade < 1)) { m.transparent = first.transparent || fade < 1; m.needsUpdate = true; }
          if (i === 0 || i === own.length / 2) m.color.copy(now.tint ? new THREE.Color(now.tint) : first.color);
          if (o.parent === group && i === 0) o.castShadow = first.cast && fade > 0.5;
        });
      }
      group.updateMatrixWorld(true);
      mirror.updateMatrixWorld(true);
      count = 0;
    },
    // A imagem pronta, com `total` amostras; stopped(): desistir?
    async shoot(total, stopped) {
      count = 0;
      while (count < total && !stopped?.()) {
        const begin = performance.now();
        do sample(); while (count < total && performance.now() - begin < 40);
        await new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(); }; c.port2.postMessage(0); });
      }
      present();
      return canvas;
    },
    image: () => { present(); return new Promise((resolve) => canvas.toBlob(resolve, "image/png")); },
    close() { dead = true; cancelAnimationFrame(run); controls.dispose(); drop(); mine.forEach((m) => { m.map?.dispose?.(); m.dispose(); }); fade.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
