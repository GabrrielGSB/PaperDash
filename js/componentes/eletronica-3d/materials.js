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

/* -------------------- Pernas que dobram até qualquer furo -------------------- */
const SLOPE = Math.tan((25 * Math.PI) / 180); // a diagonal nunca fica mais deitada que isto

/** O vão pedido (em passos) abre as pernas? Sem pedido, ou no vão de fábrica, a peça é a de sempre. */
export const opensLegs = (span, nativeMm) => span != null && span * PITCH > nativeMm + 0.05;

/** Quanto o corpo sobe para a diagonal de `reach` mm caber entre a dobra do corpo (base - a) e a do furo (h). */
export const legLift = (base, a, h, reach) => Math.max(0, h + a + SLOPE * reach - base);

/**
 * O caminho de uma perna, no plano vertical que passa pela saída e pelo furo: desce reto até `bend`, vai na diagonal
 * até `h` acima do furo e desce reto. Os cantos são curvas curtas. from: { x, y, z }; hole: { x, z }.
 */
export function legPath(from, hole, { bend, h, depth }) {
  const at = (p, y) => new THREE.Vector3(p.x, y, p.z), top = at(from, from.y), tip = at(hole, -depth);
  if (Math.hypot(hole.x - from.x, hole.z - from.z) < 0.05) return [top, tip];
  const knees = [top, at(from, bend), at(hole, h), tip], path = [top];
  for (let i = 1; i < 3; i++) {
    const [a, b, c] = [knees[i - 1], knees[i], knees[i + 1]], cut = Math.min(0.6, 0.4 * Math.min(a.distanceTo(b), b.distanceTo(c)));
    const start = b.clone().lerp(a, cut / a.distanceTo(b)), end = b.clone().lerp(c, cut / b.distanceTo(c));
    path.push(...new THREE.QuadraticBezierCurve3(start, b, end).getPoints(6));
  }
  path.push(tip);
  return path;
}

/**
 * Um tubo que passa pelos pontos de um caminho plano. radius: seção redonda; ou width (no plano da dobra) e thick
 * (na perpendicular): seção chata. O caminho não sai do plano, então a seção não torce.
 */
export function sweepLead(path, { radius = null, width = 0, thick = 0 }) {
  const bent = path.find((p) => Math.hypot(p.x - path[0].x, p.z - path[0].z) > 1e-4);
  const out = bent ? new THREE.Vector3(bent.x - path[0].x, 0, bent.z - path[0].z).normalize() : new THREE.Vector3(1, 0, 0);
  const side = new THREE.Vector3(-out.z, 0, out.x), n = radius ? 8 : 4;
  // Na seção chata cada canto aparece duas vezes, uma para cada face, senão a luz arredonda a quina
  const ring = radius
    ? Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2; return [Math.cos(t) * radius, Math.sin(t) * radius, Math.cos(t), Math.sin(t)]; })
    : [[1, -1, 1, 0], [1, 1, 1, 0], [1, 1, 0, 1], [-1, 1, 0, 1], [-1, 1, -1, 0], [-1, -1, -1, 0], [-1, -1, 0, -1], [1, -1, 0, -1]].map(([a, b, c, e]) => [(a * width) / 2, (b * thick) / 2, c, e]);
  const position = [], normal = [], index = [], v = new THREE.Vector3();
  path.forEach((p, i) => {
    const along = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize();
    const across = side.clone().cross(along).normalize();
    for (const [a, b, c, e] of ring) {
      position.push(...v.copy(p).addScaledVector(across, a).addScaledVector(side, b));
      normal.push(...v.set(0, 0, 0).addScaledVector(across, c).addScaledVector(side, e));
    }
  });
  const size = ring.length, step = radius ? 1 : 2;
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 0; k + 1 < size; k += step) {
      const a = i * size + k, b = a + 1, c = a + size, e = c + 1;
      index.push(a, b, c, b, e, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, matLeadMetal());
  mesh.castShadow = true;
  return mesh;
}

/**
 * Abre as duas pernas de uma peça que já tem o corpo pronto em `group`: sobe o corpo o que for preciso e põe as pernas.
 * exitX: onde cada perna sai, a partir do centro; top: a altura de que ela sai. Devolve a distância do centro ao furo.
 */
export function openLegs(group, { span, exitX, top, base, a, h, radius, depths = [4.2, 4.2] }) {
  const half = (span * PITCH) / 2, lift = legLift(base, a, h, half - exitX);
  for (const part of group.children) part.position.y += lift;
  [-1, 1].forEach((side, i) => {
    group.add(sweepLead(legPath({ x: side * exitX, y: top + lift, z: 0 }, { x: side * half, z: 0 }, { bend: base + lift - a, h, depth: depths[i] }), { radius }));
  });
  return half;
}

/**
 * Põe em pé uma peça axial que já tem o corpo pronto em `group`, deitado na altura bodyY: o terminal 1 fica embaixo,
 * sobre o furo dele, e o 2 sai por cima, dá a volta e desce. Devolve a distância do centro ao furo.
 */
export function standAxial(group, { span, bodyHalf, bodyY, radius, depth = 4.2 }) {
  const width = span * PITCH, half = width / 2, middle = 1.5 + bodyHalf, body = new THREE.Group();
  body.add(...group.children);
  body.rotation.z = Math.PI / 2;
  body.position.set(-half + bodyY, middle, 0);
  group.add(body);
  const top = middle + bodyHalf, r = Math.min(half, 1.6), over = top + 0.8, down = { x: -half + 2 * r, y: over, z: 0 };
  group.add(sweepLead([new THREE.Vector3(-half, 1.7, 0), new THREE.Vector3(-half, -depth, 0)], { radius }));
  const loop = [new THREE.Vector3(-half, top - 0.2, 0)];
  for (let i = 0; i <= 14; i++) {
    const t = Math.PI * (1 - i / 14);
    loop.push(new THREE.Vector3(down.x - r + Math.cos(t) * r, over + Math.sin(t) * r, 0));
  }
  group.add(sweepLead([...loop, ...legPath(down, { x: half, z: 0 }, { bend: over - 0.4, h: 1.2, depth }).slice(1)], { radius }));
  return half;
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
