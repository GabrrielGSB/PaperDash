// Prova de conceito (Fase 0): o mesmo sólido nos dois motores, com tempos medidos.
import * as THREE from "three";
import { OrbitControls } from "./vendor/three/OrbitControls.js";

const BOX = [40, 20, 10];
const RADIUS = 4;
const EXPECTED = BOX[0] * BOX[1] * BOX[2] - Math.PI * RADIUS ** 2 * BOX[2];

const view = document.getElementById("view");
const logEl = document.getElementById("log");
const stlBtn = document.getElementById("stl");
export const results = {};
let current = null; // { name, positions (triângulos soltos) }

const log = (line) => { logEl.textContent += `\n${line}`; logEl.scrollTop = logEl.scrollHeight; };

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
camera.up.set(0, 0, 1);
camera.position.set(55, -60, 45);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
view.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
const grid = new THREE.GridHelper(100, 20, 0x334155, 0x1e293b);
grid.rotation.x = Math.PI / 2;
scene.add(grid, new THREE.HemisphereLight(0xffffff, 0x223344, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(30, -20, 60);
scene.add(sun);
const group = new THREE.Group();
scene.add(group);

new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = view;
  renderer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}).observe(view);
renderer.setAnimationLoop(() => renderer.render(scene, camera));

function show(positions) {
  group.clear();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.55, flatShading: true })));
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x1e1b4b })));
}

// Volume pela soma dos tetraedros: confere o resultado sem depender do motor
function volumeOf(p) {
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    v += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7])
      - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6])
      + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
  }
  return Math.abs(v);
}

function unindex(vertices, triangles, stride = 3) {
  const out = new Float32Array(triangles.length * 3);
  for (let i = 0; i < triangles.length; i++) {
    for (let k = 0; k < 3; k++) out[i * 3 + k] = vertices[triangles[i] * stride + k];
  }
  return out;
}

async function timed(fn) {
  const t0 = performance.now();
  const value = await fn();
  return [value, Math.round(performance.now() - t0)];
}

const engines = {
  async manifold() {
    const [wasm, loadMs] = await timed(async () => {
      const { default: Module } = await import("./vendor/manifold/manifold.js");
      const m = await Module({ locateFile: (f) => new URL(`./vendor/manifold/${f}`, import.meta.url).href });
      m.setup();
      return m;
    });
    const [positions, opMs] = await timed(() => {
      const { Manifold } = wasm;
      const box = Manifold.cube(BOX, true);
      const hole = Manifold.cylinder(BOX[2] + 2, RADIUS, RADIUS, 96, true);
      const solid = box.subtract(hole);
      const mesh = solid.getMesh();
      const out = unindex(mesh.vertProperties, mesh.triVerts, mesh.numProp);
      [box, hole, solid].forEach((s) => s.delete());
      return out;
    });
    return { loadMs, opMs, positions, extras: {} };
  },

  async occ() {
    const [rc, loadMs] = await timed(async () => {
      const [lib, oc] = await Promise.all([
        import("./vendor/replicad/replicad.js"),
        import("./vendor/replicad/replicad_single.js"),
      ]);
      const inst = await oc.default({ locateFile: (f) => new URL(`./vendor/replicad/${f}`, import.meta.url).href });
      lib.setOC(inst);
      return lib;
    });
    const makeSolid = () => {
      const box = rc.makeBaseBox(...BOX); // centrado em X/Y, base em Z = 0
      const hole = rc.makeCylinder(RADIUS, BOX[2] + 2, [0, 0, -1]);
      return box.cut(hole);
    };
    const [data, opMs] = await timed(() => {
      const solid = makeSolid();
      const mesh = solid.mesh({ tolerance: 0.02, angularTolerance: 0.1 });
      return { solid, positions: unindex(mesh.vertices, mesh.triangles) };
    });
    // Centraliza em Z para o volume por tetraedros e para a vista
    for (let i = 2; i < data.positions.length; i += 3) data.positions[i] -= BOX[2] / 2;
    const extras = {};
    try {
      const [, filletMs] = await timed(() => data.solid.fillet(1).mesh({ tolerance: 0.05 }));
      extras["filete 1 mm (ms)"] = filletMs;
    } catch (e) { extras["filete"] = `falhou: ${e.message || e}`; }
    try {
      extras["STEP (KB)"] = Math.round(makeSolid().blobSTEP().size / 1024);
    } catch (e) { extras["STEP"] = `falhou: ${e.message || e}`; }
    return { loadMs, opMs, positions: data.positions, extras };
  },
};

export function toSTL(positions) {
  const count = positions.length / 9;
  const buf = new DataView(new ArrayBuffer(84 + count * 50));
  buf.setUint32(80, count, true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0, off = 84; t < count; t++, off += 50) {
    a.fromArray(positions, t * 9);
    b.fromArray(positions, t * 9 + 3);
    c.fromArray(positions, t * 9 + 6);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    [n, a, b, c].forEach((v, i) => v.toArray().forEach((x, k) => buf.setFloat32(off + i * 12 + k * 4, x, true)));
  }
  return new Blob([buf.buffer], { type: "model/stl" });
}

export async function run(name) {
  const label = name === "manifold" ? "A · Manifold" : "B · OpenCascade";
  log(`\n${label}: carregando…`);
  try {
    const r = await engines[name]();
    show(r.positions);
    current = { name, positions: r.positions };
    stlBtn.disabled = false;
    const volume = volumeOf(r.positions);
    results[name] = {
      "carga (ms)": r.loadMs,
      "operação (ms)": r.opMs,
      "triângulos": r.positions.length / 9,
      "volume (mm³)": +volume.toFixed(1),
      "erro de volume (%)": +(Math.abs(volume - EXPECTED) / EXPECTED * 100).toFixed(3),
      "STL (KB)": +(toSTL(r.positions).size / 1024).toFixed(1),
      ...r.extras,
    };
    log(Object.entries(results[name]).map(([k, v]) => `  ${k}: ${v}`).join("\n"));
  } catch (e) {
    console.error(e);
    log(`  ERRO: ${e.message || e}`);
  }
  return results[name];
}

document.getElementById("run-manifold").addEventListener("click", () => run("manifold"));
document.getElementById("run-occ").addEventListener("click", () => run("occ"));
stlBtn.addEventListener("click", () => {
  if (!current) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(toSTL(current.positions));
  link.download = `teste-${current.name}.stl`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
