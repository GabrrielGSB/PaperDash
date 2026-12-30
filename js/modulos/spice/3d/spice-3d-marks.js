/* =========================================================================
   SPICE Studio 3D — spice-3d-marks.js
   As marcas do editor na cena: o contorno da peça sob o mouse e da escolhida,
   os anéis nos furos de destino e o fantasma do que está na mão.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";
import { join, lightMaterial } from "./spice-3d-batch.js";

const RED = 0xdc2626, GREEN = 0x15803d, BAND = 0x22c55e, PURPLE = 0x6366f1, AMBER = 0xd97706;
const MAX_RINGS = 48;

const eachMesh = (objects, use) => { for (const o of objects) { o.updateMatrixWorld(true); o.traverseVisible((m) => { if (m.isMesh && !m.isInstancedMesh && m.geometry.attributes.normal) use(m); }); } };

/** O contorno: uma casca da peça, empurrada para fora na tela. A peça de verdade não muda nem sai da junção de malhas. */
export function createOutline(order, color, width) {
  const group = new THREE.Group(), uniforms = { uSize: { value: new THREE.Vector2(1, 1) }, uWidth: { value: width } };
  // Primeiro só a profundidade: sem ela o contorno apareceria por dentro do LED
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
  const shell = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false, transparent: true, depthWrite: false });
  shell.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = `uniform vec2 uSize; uniform float uWidth;\n${s.vertexShader}`.replace("#include <project_vertex>", `#include <project_vertex>
      vec4 n4 = projectionMatrix * vec4(normalMatrix * normal, 0.0);
      gl_Position.xy += normalize(n4.xy + 1e-5) * uWidth * 2.0 / uSize * gl_Position.w;`);
  };
  const clear = () => { group.children[0]?.geometry.dispose(); group.clear(); };
  return {
    group,
    show(objects) {
      clear();
      const list = [];
      eachMesh(objects, (m) => list.push({ geometry: m.geometry, matrix: m.matrixWorld.clone() }));
      if (!list.length) return;
      const solid = join(list, depth), edge = new THREE.Mesh(solid.geometry, shell);
      edge.position.copy(solid.position);
      solid.renderOrder = order;
      edge.renderOrder = order + 1;
      group.add(solid, edge);
    },
    clear,
    resize: (w, h) => uniforms.uSize.value.set(w, h),
    dispose() { clear(); depth.dispose(); shell.dispose(); }
  };
}

/** Os anéis nos furos de destino, e a faixa do grupo de cada um quando são poucos. */
export function createRings() {
  const group = new THREE.Group(), flat = { toneMapped: false, transparent: true, depthWrite: false };
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.96, 1.65, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(flat), MAX_RINGS);
  const bands = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...flat, color: BAND, opacity: 0.22 }), 3);
  rings.renderOrder = 4;
  bands.renderOrder = 1;
  rings.frustumCulled = bands.frustumCulled = false;
  rings.count = bands.count = 0;
  group.add(bands, rings);
  const m = new THREE.Matrix4(), color = new THREE.Color();
  return {
    group,
    /** list: [{ hole, tone: "ok" | "bad" | "warn" | "start" }]; strips: os grupos de furos com faixa, até três. */
    show(list, strips = []) {
      rings.count = Math.min(MAX_RINGS, list.length);
      list.slice(0, MAX_RINGS).forEach(({ hole, tone }, i) => { rings.setMatrixAt(i, m.makeTranslation(hole.x, 0.13, hole.z)); rings.setColorAt(i, color.setHex(tone === "bad" ? RED : tone === "warn" ? AMBER : tone === "start" ? PURPLE : GREEN)); });
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      bands.count = Math.min(3, strips.length);
      strips.slice(0, 3).forEach((holes, i) => {
        const x = holes.map((h) => h.x), z = holes.map((h) => h.z), x0 = Math.min(...x), x1 = Math.max(...x), z0 = Math.min(...z), z1 = Math.max(...z);
        bands.setMatrixAt(i, m.makeScale(x1 - x0 + 2.1, 1, z1 - z0 + 2.1).setPosition((x0 + x1) / 2, 0.08, (z0 + z1) / 2));
      });
      bands.instanceMatrix.needsUpdate = true;
    },
    clear() { rings.count = bands.count = 0; },
    dispose() { for (const k of [rings, bands]) { k.geometry.dispose(); k.material.dispose(); k.dispose(); } }
  };
}

/** A peça que está na mão, translúcida: com as cores dela, ou toda vermelha quando não cabe. */
export function createGhost() {
  const group = new THREE.Group(), red = new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.5, toneMapped: false });
  let mine = [];
  const clear = () => {
    group.traverse((m) => { if (m.isMesh) m.geometry.dispose(); });
    mine.forEach((m) => m.dispose());
    mine = [];
    group.clear();
  };
  return {
    group,
    /** tone: "ok", "bad" ou "out" (fora da placa). O objeto passa a ser do fantasma. */
    show(object, tone) {
      clear();
      const seen = new Map();
      object.traverse((m) => {
        if (!m.isMesh) return;
        if (tone === "bad") { m.material = red; return; }
        if (!seen.has(m.material)) {
          const from = lightMaterial(m.material), copy = new THREE.MeshStandardMaterial({ color: from.color, map: from.map || null, roughness: from.roughness ?? 0.6, metalness: from.metalness ?? 0, side: from.side, transparent: true, depthWrite: true });
          copy.opacity = (tone === "out" ? 0.35 : 0.6) * Math.min(1, (from.transparent ? from.opacity : 1) + 0.3);
          seen.set(m.material, copy);
          mine.push(copy);
        }
        m.material = seen.get(m.material);
      });
      group.add(object);
    },
    clear,
    dispose() { clear(); red.dispose(); }
  };
}
