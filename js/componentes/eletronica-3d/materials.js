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

/**
 * Constrói uma placa/PCB retangular (com cantos opcionais arredondados) com furos passantes REAIS
 * vazados (THREE.Path) + camada opcional de serigrafia superior/inferior (também vazada nos furos)
 * + anéis metalizados anulares vazados (com folga anti z-fighting na parede interna do furo).
 */
export function buildDrilledPcb({
  w,
  h,
  d,
  holes = [],
  baseY = 0,
  centerX = 0,
  centerZ = 0,
  color = 0x0b5ea8,
  material = null,
  cornerR = 0,
  topTex = null,
  bottomTex = null,
  topMat = null,
  bottomMat = null,
  ringMat = undefined,
  holeClearance = 0.05
} = {}) {
  const grp = new THREE.Group();
  const hw = w / 2;
  const hd = d / 2;
  const rC = Math.min(cornerR, hw * 0.45, hd * 0.45);

  const normHoles = holes.map((item) => {
    if (Array.isArray(item)) {
      const r = item[2] ?? 1.5;
      return { x: item[0], z: item[1], r, padR: item[3] ?? r + 0.8, mat: item[4] };
    }
    const r = item.r ?? 1.5;
    return { x: item.x, z: item.z, r, padR: item.padR ?? r + 0.8, mat: item.ringMat };
  });

  function makeBoardShape(clearance, flipZ = false) {
    const s = new THREE.Shape();
    if (rC > 0.01) {
      s.moveTo(-hw + rC, -hd);
      s.lineTo(hw - rC, -hd);
      s.quadraticCurveTo(hw, -hd, hw, -hd + rC);
      s.lineTo(hw, hd - rC);
      s.quadraticCurveTo(hw, hd, hw - rC, hd);
      s.lineTo(-hw + rC, hd);
      s.quadraticCurveTo(-hw, hd, -hw, hd - rC);
      s.lineTo(-hw, -hd + rC);
      s.quadraticCurveTo(-hw, -hd, -hw + rC, -hd);
    } else {
      s.moveTo(-hw, -hd);
      s.lineTo(hw, -hd);
      s.lineTo(hw, hd);
      s.lineTo(-hw, hd);
      s.closePath();
    }
    for (const hl of normHoles) {
      const hp = new THREE.Path();
      // rotateX(-PI/2): shape +Y -> world -Z, logo world z -> shape y = -z
      // rotateX(+PI/2): shape +Y -> world +Z, logo world z -> shape y = +z
      hp.absarc(hl.x, flipZ ? hl.z : -hl.z, hl.r + clearance, 0, Math.PI * 2, true);
      s.holes.push(hp);
    }
    return s;
  }

  const defaultRingMat = ringMat === undefined ? matGoldMetal() : ringMat;
  const effectiveClearance = defaultRingMat ? holeClearance : 0;

  const pcbGeo = new THREE.ExtrudeGeometry(makeBoardShape(effectiveClearance, false), {
    depth: h,
    bevelEnabled: false,
    curveSegments: 16
  });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcbMesh = new THREE.Mesh(pcbGeo, material || matPcbSubstrate(color));
  pcbMesh.position.set(centerX, baseY, centerZ);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  grp.add(pcbMesh);

  function addSilkLayer(tex, customMat, isTop) {
    const sg = new THREE.ShapeGeometry(makeBoardShape(effectiveClearance, !isTop), 16);
    const pos = sg.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + hw) / w;
      uvs[i * 2 + 1] = (pos.getY(i) + hd) / d;
    }
    sg.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    sg.rotateX(isTop ? -Math.PI / 2 : Math.PI / 2);
    const mat =
      customMat ||
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.4,
        metalness: 0.08
      });
    const mesh = new THREE.Mesh(sg, mat);
    mesh.position.set(centerX, isTop ? baseY + h + 0.015 : baseY - 0.015, centerZ);
    mesh.receiveShadow = true;
    grp.add(mesh);
  }

  if (topTex || topMat) addSilkLayer(topTex, topMat, true);
  if (bottomTex || bottomMat) addSilkLayer(bottomTex, bottomMat, false);

  for (const hl of normHoles) {
    const rMat = hl.mat !== undefined ? hl.mat : defaultRingMat;
    if (!rMat || hl.padR <= hl.r + 0.02) continue;
    const rShape = new THREE.Shape();
    rShape.absarc(0, 0, hl.padR, 0, Math.PI * 2, false);
    const rHole = new THREE.Path();
    rHole.absarc(0, 0, hl.r, 0, Math.PI * 2, true);
    rShape.holes.push(rHole);
    const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: h + 0.10, bevelEnabled: false, curveSegments: 20 });
    rGeo.rotateX(-Math.PI / 2);
    const rMesh = new THREE.Mesh(rGeo, rMat);
    rMesh.position.set(centerX + hl.x, baseY - 0.05, centerZ + hl.z);
    grp.add(rMesh);
  }

  return grp;
}
