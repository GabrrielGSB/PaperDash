/* =========================================================================
   SPICE Studio 3D — materials.js
   Materiais PBR compartilhados em cache (Three.js puro) + constante física
   PITCH = 2.54 mm (passo padrão de protoboard e encapsulamentos DIP/THT).
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";

export const PITCH = 2.54; // 1 unidade = 1 mm

const _cache = new Map();

function cached(key, factory) {
  if (!_cache.has(key)) _cache.set(key, factory());
  return _cache.get(key);
}

export function matLeadMetal() {
  return cached("leadMetal", () =>
    new THREE.MeshStandardMaterial({
      color: 0xd8dde6,
      metalness: 0.92,
      roughness: 0.22
    })
  );
}

export function matGoldMetal() {
  return cached("goldMetal", () =>
    new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      metalness: 0.9,
      roughness: 0.24
    })
  );
}

export function matCopper() {
  return cached("copper", () =>
    new THREE.MeshStandardMaterial({
      color: 0xc86d3b,
      metalness: 0.88,
      roughness: 0.28
    })
  );
}

export function matAluminum() {
  return cached("aluminum", () =>
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.3
    })
  );
}

export function matDarkIron() {
  return cached("darkIron", () =>
    new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      metalness: 0.78,
      roughness: 0.42
    })
  );
}

export function matEpoxyBlack() {
  return cached("epoxyBlack", () =>
    new THREE.MeshStandardMaterial({
      color: 0x1b1f27,
      metalness: 0.08,
      roughness: 0.55
    })
  );
}

export function matMattePlastic(hex = 0x262b36) {
  return cached(`matte_${hex}`, () =>
    new THREE.MeshStandardMaterial({
      color: hex,
      metalness: 0.04,
      roughness: 0.62
    })
  );
}

export function matGlossPlastic(hex = 0x1d4ed8) {
  return cached(`gloss_${hex}`, () =>
    new THREE.MeshStandardMaterial({
      color: hex,
      metalness: 0.06,
      roughness: 0.28
    })
  );
}

export function matBreadboardBody() {
  return cached("bbBody", () =>
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.02,
      roughness: 0.52
    })
  );
}

export function matHoleInterior() {
  return cached("bbHole", () =>
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.35,
      roughness: 0.65
    })
  );
}

export function matWireInsulation(color = "#ef4444") {
  const key = `wire_${String(color).toLowerCase()}`;
  return cached(key, () =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      metalness: 0.04,
      roughness: 0.42
    })
  );
}

export function matGlassOrange() {
  return cached("glassOrange", () =>
    new THREE.MeshPhysicalMaterial({
      color: 0xea580c,
      metalness: 0.05,
      roughness: 0.14,
      transmission: 0.58,
      thickness: 1.5,
      ior: 1.5
    })
  );
}

export function matPcbSubstrate(color = 0x0b5ea8) {
  return cached(`pcb_${color}`, () =>
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.12,
      roughness: 0.38
    })
  );
}

/**
 * Terminal axial dobrado em 90° perfeito (cilindro horizontal + quarto de toro + cilindro vertical).
 * Zero amassamento ou torção na dobra.
 */
export function buildAxialFormedLead(side, bodyHalfLen, bodyY, holeX, leadR = 0.27, holeDepth = 4.2) {
  const g = new THREE.Group();
  const mat = matLeadMetal();
  const absHole = Math.abs(holeX);
  const bendR = Math.min(1.0, Math.max(0.45, absHole - bodyHalfLen - 0.1));
  const startX = side * (bodyHalfLen - 0.2);
  const bendCenterX = holeX - side * bendR;
  const bendCenterY = bodyY - bendR;

  // 1. Trecho horizontal reto saindo do corpo
  const horizLen = Math.abs(bendCenterX - startX);
  if (horizLen > 0.02) {
    const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(leadR, leadR, horizLen, 14), mat);
    hMesh.rotation.z = Math.PI / 2;
    hMesh.position.set((startX + bendCenterX) / 2, bodyY, 0);
    hMesh.castShadow = true;
    g.add(hMesh);
  }

  // 2. Cotovelo circular exato de 90° (quarto de toro no plano XY)
  const elbow = new THREE.Mesh(new THREE.TorusGeometry(bendR, leadR, 14, 16, Math.PI / 2), mat);
  elbow.position.set(bendCenterX, bendCenterY, 0);
  if (side < 0) elbow.rotation.z = Math.PI / 2;
  elbow.castShadow = true;
  g.add(elbow);

  // 3. Trecho vertical reto descendo até o furo da protoboard
  const vertLen = bendCenterY + holeDepth;
  const vMesh = new THREE.Mesh(new THREE.CylinderGeometry(leadR, leadR * 0.94, vertLen, 14), mat);
  vMesh.position.set(holeX, bendCenterY - vertLen / 2, 0);
  vMesh.castShadow = true;
  g.add(vMesh);

  return g;
}

/** Cria um par de pernas metálicas dobráveis de (x0, y0, z0) até o furo (x1, -depth, z1). */
export function buildBentLead(pTop, pHole, radius = 0.28, holeDepth = 4.2) {
  const elbowY = Math.max(0.8, pTop.y);
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(pTop.x, pTop.y, pTop.z),
      new THREE.Vector3(pHole.x, elbowY, pHole.z),
      new THREE.Vector3(pHole.x, 0.35, pHole.z),
      new THREE.Vector3(pHole.x, -holeDepth, pHole.z)
    ],
    false,
    "catmullrom",
    0.15
  );
  const geo = new THREE.TubeGeometry(curve, 16, radius, 8, false);
  const mesh = new THREE.Mesh(geo, matLeadMetal());
  mesh.castShadow = true;
  return mesh;
}

/** Cria um pino reto vertical de yTop até -depth. */
export function buildStraightPin(x, z, yTop = 2.0, depth = 4.2, radius = 0.28, mat = null) {
  const h = yTop + depth;
  const geo = new THREE.CylinderGeometry(radius, radius * 0.9, h, 8);
  const mesh = new THREE.Mesh(geo, mat || matLeadMetal());
  mesh.position.set(x, yTop - h / 2, z);
  mesh.castShadow = true;
  return mesh;
}
