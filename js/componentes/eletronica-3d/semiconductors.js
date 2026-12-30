/* =========================================================================
   SPICE Studio 3D — semiconductors.js
   Semicondutores e optoeletrônicos procedurais em Three.js puro:
   - LED 5 mm translúcido com brilho emissivo ao vivo (setLevel)
   - Diodo retificador DO-41 (1N4007) e Diodo de sinal/Zener vidro DO-35 (1N4148 / DZ)
   - Transistores TO-92 (BJT NPN/PNP) e TO-220 (MOSFET N/P / Regulador)
   - Display de 7 Segmentos (DISPLAY7) com controle individual por segmento
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";
import {
  PITCH,
  matLeadMetal,
  matAluminum,
  matEpoxyBlack,
  matMattePlastic,
  matCopper,
  matGlassOrange,
  buildAxialFormedLead,
  buildStraightPin,
  opensLegs,
  openLegs,
  standAxial,
  legPath,
  sweepLead
} from "./materials.js";
import {
  createTransistorFaceTexture,
  createRegulatorFaceTexture,
  createBridgeW10MTexture,
  createBridgeKBP206Texture,
  createDisplay7SegSideTexture,
  createDisplay7SegBottomTexture
} from "./textures.js";

/* -------------------- 1. LED 5mm (com estrutura interna realista e brilho ao vivo) -------------------- */
export function createLed3D({
  color = "#ef4444",
  diameter = 5.0,
  level = 0.0, // 0 = apagado, 1 = brilho máximo
  span = null // distância entre furos, em passos; sem ela, a de fábrica
} = {}) {
  const group = new THREE.Group();
  const r = diameter / 2; // 2.5 mm
  const baseY = 3.0;
  const collarH = 1.0; // T-1 3/4 (5mm): colar 1.0 + corpo 5.1 + cúpula 2.5 = 8.6 mm
  const cylH = 5.1;
  const col = new THREE.Color(color);
  const px = PITCH / 2; // ±1.27 mm

  // 1) Material metálico prateado polido do leadframe interno (bigorna + poste + copo refletor)
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecf2,
    metalness: 0.94,
    roughness: 0.16
  });
  const cupInnerMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: col,
    emissiveIntensity: 0,
    metalness: 0.98,
    roughness: 0.08,
    side: THREE.DoubleSide
  });
  const goldWireMat = new THREE.MeshStandardMaterial({
    color: 0xf6c945,
    metalness: 0.96,
    roughness: 0.18
  });

  // 2) BIGORNA (Anvil — Cátodo K à direita): bandeira metálica estampada larga que sustenta o copo refletor
  const anvilShape = new THREE.Shape();
  anvilShape.moveTo(px - 0.24, baseY - 0.1);
  anvilShape.lineTo(px + 0.24, baseY - 0.1);
  anvilShape.lineTo(px + 0.34, baseY + 1.45);
  anvilShape.lineTo(1.22, baseY + 3.45);
  anvilShape.lineTo(0.88, baseY + 3.72);
  anvilShape.lineTo(-0.32, baseY + 3.72);
  anvilShape.lineTo(-0.46, baseY + 2.95);
  anvilShape.lineTo(0.28, baseY + 2.05);
  anvilShape.lineTo(px - 0.24, baseY + 1.25);
  anvilShape.closePath();

  const anvilGeo = new THREE.ExtrudeGeometry(anvilShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2
  });
  anvilGeo.translate(0, 0, -0.17);
  const anvil = new THREE.Mesh(anvilGeo, frameMat);
  anvil.renderOrder = 1;
  group.add(anvil);

  // 3) POSTE (Post — Ânodo A à esquerda): haste mais fina com ombro inclinado clássico separado da bigorna
  const postShape = new THREE.Shape();
  postShape.moveTo(-px - 0.24, baseY - 0.1);
  postShape.lineTo(-px + 0.24, baseY - 0.1);
  postShape.lineTo(-px + 0.26, baseY + 1.35);
  postShape.lineTo(-0.62, baseY + 2.45);
  postShape.lineTo(-0.66, baseY + 3.55);
  postShape.lineTo(-1.12, baseY + 3.55);
  postShape.lineTo(-1.32, baseY + 2.15);
  postShape.lineTo(-px - 0.26, baseY + 1.30);
  postShape.closePath();

  const postGeo = new THREE.ExtrudeGeometry(postShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2
  });
  postGeo.translate(0, 0, -0.17);
  const post = new THREE.Mesh(postGeo, frameMat);
  post.renderOrder = 1;
  group.add(post);

  // 4) COPO REFLETOR cônico/parabólico no topo da bigorna (onde fica a pastilha semicondutora)
  const cupX = 0.24;
  const cupBaseY = baseY + 3.52;
  const cupPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.32, 0.02),
    new THREE.Vector2(0.56, 0.42),
    new THREE.Vector2(0.66, 0.46),
    new THREE.Vector2(0.46, -0.08),
    new THREE.Vector2(0.0, -0.08)
  ];
  const cupGeo = new THREE.LatheGeometry(cupPts, 24);
  const cup = new THREE.Mesh(cupGeo, cupInnerMat);
  cup.position.set(cupX, cupBaseY, 0);
  cup.renderOrder = 1;
  group.add(cup);

  // 5) PASTILHA SEMICONDUTORA (Die) no fundo do copo refletor
  const dieMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: col,
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.5
  });
  const die = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.36), dieMat);
  die.position.set(cupX, cupBaseY + 0.12, 0);
  die.renderOrder = 1;
  group.add(die);

  // 6) FIO DE LIGAÇÃO INTERNO DE OURO (Gold Bond Wire) arqueado do die até o topo do poste do ânodo
  const bondCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cupX, cupBaseY + 0.20, 0),
    new THREE.Vector3(cupX - 0.16, cupBaseY + 0.78, 0.04),
    new THREE.Vector3(-0.42, cupBaseY + 0.88, 0.05),
    new THREE.Vector3(-0.88, baseY + 3.55, 0)
  ]);
  const bondWire = new THREE.Mesh(new THREE.TubeGeometry(bondCurve, 18, 0.048, 8, false), goldWireMat);
  bondWire.renderOrder = 1;
  group.add(bondWire);

  // Halo interno suave de emissão saindo do copo refletor rumo à cúpula (visível quando aceso)
  const glowMat = new THREE.MeshBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const innerGlow = new THREE.Mesh(new THREE.SphereGeometry(r * 0.62, 18, 14), glowMat);
  innerGlow.scale.set(0.85, 1.25, 0.85);
  innerGlow.position.set(cupX * 0.4, cupBaseY + 1.15, 0);
  innerGlow.renderOrder = 2;
  group.add(innerGlow);

  // 7) LENTE ACRÍLICA TRANSLÚCIDA (com chanfro plano real no colarinho do cátodo + cúpula contínua)
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 0,
    roughness: 0.08,
    metalness: 0.0,
    transmission: 0.72,
    thickness: 2.6,
    ior: 1.49,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.46,
    depthWrite: false
  });

  // Colarinho inferior com "flat spot" (chanfro plano no lado +X = Cátodo)
  const rCollar = r * 1.16; // Ø 5.8 mm nominal no colarinho
  const flatX = r * 1.01;
  const flatAng = Math.acos(flatX / rCollar);
  const collarShape = new THREE.Shape();
  collarShape.absarc(0, 0, rCollar, flatAng, Math.PI * 2 - flatAng, false);
  collarShape.closePath();

  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: collarH,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 2,
    curveSegments: 32
  });
  collarGeo.rotateX(-Math.PI / 2);
  collarGeo.translate(0, baseY + 0.06, 0);
  const collar = new THREE.Mesh(collarGeo, lensMat);
  collar.renderOrder = 3;
  group.add(collar);

  // Corpo cilíndrico + cúpula hemisférica em peça única suave (sem linha de emenda!)
  const bodyPts = [];
  bodyPts.push(new THREE.Vector2(r * 0.99, 0));
  bodyPts.push(new THREE.Vector2(r, 0.15));
  bodyPts.push(new THREE.Vector2(r, cylH));
  const domeSteps = 16;
  for (let i = 1; i <= domeSteps; i++) {
    const a = (i / domeSteps) * (Math.PI / 2);
    bodyPts.push(new THREE.Vector2(r * Math.cos(a), cylH + r * Math.sin(a)));
  }
  const lensGeo = new THREE.LatheGeometry(bodyPts, 36);
  const lensMesh = new THREE.Mesh(lensGeo, lensMat);
  lensMesh.position.y = baseY + collarH;
  lensMesh.castShadow = true;
  lensMesh.renderOrder = 3;
  group.add(lensMesh);

  // 8) Pinos externos com pequena trava (standoff) logo abaixo da base: Ânodo (A, esq) mais comprido; Cátodo (K, dir)
  const leadMat = matLeadMetal();
  for (const sx of [-1, 1]) {
    const standoff = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.95, 0.42), leadMat);
    standoff.position.set(sx * px, baseY - 0.55, 0);
    group.add(standoff);
  }
  let half = px;
  if (opensLegs(span, px * 2)) {
    half = openLegs(group, { span, exitX: px, top: baseY + 0.1, base: baseY, a: 1.2, h: 1.2, radius: 0.25, depths: [4.6, 4.0] });
  } else {
    group.add(buildStraightPin(-px, 0, baseY + 0.1, 4.6, 0.25)); // Ânodo (+)
    group.add(buildStraightPin(px, 0, baseY + 0.1, 4.0, 0.25));  // Cátodo (−)
  }

  function setLevel(v) {
    const lv = Math.max(0, Math.min(1.5, Number(v) || 0));
    // Mantém transparência suficiente para ver bigorna/copo mesmo aceso, concentrando o brilho no die e na cúpula
    lensMat.emissiveIntensity = lv * 1.15;
    lensMat.opacity = 0.44 + Math.min(0.24, lv * 0.18);
    cupInnerMat.emissiveIntensity = lv * 2.6;
    dieMat.emissiveIntensity = lv * 4.5;
    dieMat.color.copy(lv > 0.05 ? col : new THREE.Color(0x334155)).lerp(new THREE.Color(0xffffff), Math.min(0.85, lv * 0.7));
    glowMat.opacity = Math.min(0.62, lv * 0.48);
  }
  setLevel(level);

  group.userData = {
    kind: "led",
    package: "led_5mm",
    label: "LED 5mm",
    setLevel,
    pins: [
      { name: "A", x: -half, z: 0 },
      { name: "K", x: half, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 2. DIODO RETIFICADOR (DO-41) e SINAL / ZENER (DO-35) -------------------- */
export function createDiode3D({
  model = "1N4007",
  variant = "rectifier", // "rectifier" (DO-41 preto) | "signal" (DO-35 vidro) | "zener" (DO-35 vidro)
  span = 4,
  standing = false // em pé, para furos mais próximos do que o corpo deitado permite
} = {}) {
  const group = new THREE.Group();
  const isGlass = variant === "signal" || variant === "zener";
  // O corpo do DO-41 (5,2 mm) é maior que 2 passos: a perna sairia de dentro dele
  const halfSpan = (Math.max(standing ? 1 : isGlass ? 2 : 3, span) * PITCH) / 2;
  const bodyLen = isGlass ? 3.9 : 5.2; // DO-35: 3.9×Ø1.9 mm | DO-41: 5.2×Ø2.7 mm
  const r = isGlass ? 0.95 : 1.35;
  const bodyY = 2.1;

  if (isGlass) {
    // Corpo de vidro laranja translúcido (1N4148 / Zener)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, bodyLen, 20), matGlassOrange());
    body.rotation.z = -Math.PI / 2;
    body.position.y = bodyY;
    body.castShadow = true;
    group.add(body);

    // Pastilha de cobre visível dentro do vidro
    const slug = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, bodyLen * 0.55, 14), matCopper());
    slug.rotation.z = -Math.PI / 2;
    slug.position.y = bodyY;
    group.add(slug);

    // Faixa preta indicando o cátodo (K, lado +X)
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.75, 20), matEpoxyBlack());
    band.rotation.z = -Math.PI / 2;
    band.position.set(bodyLen * 0.28, bodyY, 0);
    group.add(band);
  } else {
    // Corpo epóxi preto (DO-41) com faixa prateada no cátodo
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, bodyLen, 22), matEpoxyBlack());
    body.rotation.z = -Math.PI / 2;
    body.position.y = bodyY;
    body.castShadow = true;
    group.add(body);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.95, 22), matAluminum());
    band.rotation.z = -Math.PI / 2;
    band.position.set(bodyLen * 0.30, bodyY, 0);
    group.add(band);
  }

  const leadR = isGlass ? 0.25 : 0.32;
  if (standing) {
    standAxial(group, { span: (halfSpan * 2) / PITCH, bodyHalf: bodyLen / 2, bodyY, radius: leadR });
  } else {
    group.add(buildAxialFormedLead(-1, bodyLen / 2, bodyY, -halfSpan, leadR));
    group.add(buildAxialFormedLead(1, bodyLen / 2, bodyY, halfSpan, leadR));
  }

  group.userData = {
    kind: variant === "zener" ? "zener" : "diode",
    package: isGlass ? "DO-35" : "DO-41",
    label: variant === "zener" ? `Diodo Zener ${model}` : `Diodo ${model}`,
    pins: [
      { name: "A", x: -halfSpan, z: 0 },
      { name: "K", x: halfSpan, z: 0 }
    ]
  };
  return group;
}

/* -------------------- Auxiliar: Terminal plano dobrado (TO-92 dog-leg 1.27 mm -> 2.54 mm) -------------------- */
function buildTO92Lead(xExit, xTarget, baseY, leadW = 0.44, leadT = 0.36, insertDepth = 4.2) {
  const yTop = baseY + 0.35;       // embutido na base do epóxi
  const yBot = -insertDepth;
  const tipH = 0.35;

  // Pino central: reto vertical com ponta chanfrada
  if (Math.abs(xTarget - xExit) < 0.01) {
    const hw = leadW / 2;
    const s = new THREE.Shape();
    s.moveTo(xExit - hw, yTop);
    s.lineTo(xExit + hw, yTop);
    s.lineTo(xExit + hw, yBot + tipH);
    s.lineTo(xExit + hw * 0.55, yBot);
    s.lineTo(xExit - hw * 0.55, yBot);
    s.lineTo(xExit - hw, yBot + tipH);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: leadT, bevelEnabled: false });
    geo.translate(0, 0, -leadT / 2);
    const mesh = new THREE.Mesh(geo, matLeadMetal());
    mesh.castShadow = true;
    return mesh;
  }

  // Pinos laterais: saída reta vertical (1.27 mm) -> dobra suave -> diagonal -> dobra suave -> vertical (2.54 mm)
  const yBend1 = baseY - 1.45;
  const yBend2 = baseY - 3.65;
  const rFillet = 0.55;

  // Polilinha no plano XY com filetes suaves nos dois joelhos
  const rawPts = [
    new THREE.Vector2(xExit, yTop),
    new THREE.Vector2(xExit, yBend1),
    new THREE.Vector2(xTarget, yBend2),
    new THREE.Vector2(xTarget, yBot + tipH)
  ];

  const centerPts = [rawPts[0]];
  for (let i = 1; i < rawPts.length - 1; i++) {
    const pPrev = rawPts[i - 1];
    const pCurr = rawPts[i];
    const pNext = rawPts[i + 1];
    const d1 = pCurr.clone().sub(pPrev);
    const d2 = pNext.clone().sub(pCurr);
    const len1 = d1.length();
    const len2 = d2.length();
    const u1 = d1.clone().divideScalar(len1);
    const u2 = d2.clone().divideScalar(len2);
    const cut = Math.min(rFillet, len1 * 0.4, len2 * 0.4);
    const pA = pCurr.clone().addScaledVector(u1, -cut);
    const pB = pCurr.clone().addScaledVector(u2, cut);
    const segs = 6;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const mt = 1 - t;
      // Bézier quadrática no joelho (suave, sem torção)
      centerPts.push(new THREE.Vector2(
        mt * mt * pA.x + 2 * mt * t * pCurr.x + t * t * pB.x,
        mt * mt * pA.y + 2 * mt * t * pCurr.y + t * t * pB.y
      ));
    }
  }
  centerPts.push(rawPts[rawPts.length - 1]);

  // Constrói contorno fechado de largura constante (leadW) no plano XY
  const leftSide = [];
  const rightSide = [];
  const hw = leadW / 2;
  for (let i = 0; i < centerPts.length; i++) {
    const pPrev = centerPts[Math.max(0, i - 1)];
    const pNext = centerPts[Math.min(centerPts.length - 1, i + 1)];
    const tang = pNext.clone().sub(pPrev).normalize();
    const norm = new THREE.Vector2(-tang.y, tang.x);
    leftSide.push(centerPts[i].clone().addScaledVector(norm, hw));
    rightSide.push(centerPts[i].clone().addScaledVector(norm, -hw));
  }

  const shape = new THREE.Shape();
  shape.moveTo(leftSide[0].x, leftSide[0].y);
  for (let i = 1; i < leftSide.length; i++) shape.lineTo(leftSide[i].x, leftSide[i].y);
  // Ponta chanfrada no final do pino
  shape.lineTo(xTarget + hw * 0.55, yBot);
  shape.lineTo(xTarget - hw * 0.55, yBot);
  for (let i = rightSide.length - 1; i >= 0; i--) shape.lineTo(rightSide[i].x, rightSide[i].y);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: leadT, bevelEnabled: false });
  geo.translate(0, 0, -leadT / 2);
  const mesh = new THREE.Mesh(geo, matLeadMetal());
  mesh.castShadow = true;
  return mesh;
}

/* -------------------- Auxiliar: Terminal escalonado padrão JEDEC TO-220 -------------------- */
function buildTO220SteppedLead(x, baseY, insertDepth = 4.2) {
  const yTop = baseY + 0.35;      // embutido na base do corpo epóxi
  const yShoulderEnd = baseY - 2.3;
  const yTaperEnd = baseY - 3.0;
  const yBot = -insertDepth;
  const tipH = 0.45;

  const wTop = 1.32 / 2;          // ombro superior largo (~1.32 mm)
  const wLow = 0.78 / 2;          // pino inferior estreito (~0.78 mm)
  const thickness = 0.46;

  const s = new THREE.Shape();
  s.moveTo(x - wTop, yTop);
  s.lineTo(x + wTop, yTop);
  s.lineTo(x + wTop, yShoulderEnd);
  s.lineTo(x + wLow, yTaperEnd);
  s.lineTo(x + wLow, yBot + tipH);
  s.lineTo(x + wLow * 0.55, yBot);
  s.lineTo(x - wLow * 0.55, yBot);
  s.lineTo(x - wLow, yBot + tipH);
  s.lineTo(x - wLow, yTaperEnd);
  s.lineTo(x - wTop, yShoulderEnd);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  const mesh = new THREE.Mesh(geo, matLeadMetal());
  mesh.castShadow = true;
  return mesh;
}

/* -------------------- 3. TRANSISTOR TO-92 (BJT NPN / PNP) -------------------- */
// legs: [{ x, z }], o furo de cada terminal a partir do centro do corpo; sem isso, os três em linha, de fábrica
export function createTransistorTO92({ model = "2N2222", kind = "bjt_npn", legs = null } = {}) {
  const group = new THREE.Group();
  // Proporções JEDEC TO-92 reais: 4.56 mm largura × 4.6 mm altura × 3.55 mm profundidade
  const baseY = 5.4;
  const h = 4.6;
  const r = 2.28;
  const flatZ = 1.25; // face plana em +Z, dorso semicircular em -Z

  // Perfil meia-lua (D-shape) extrudado verticalmente
  const shape = new THREE.Shape();
  shape.moveTo(-r, -flatZ);
  shape.lineTo(r, -flatZ);
  shape.absarc(0, -flatZ, r, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: true,
    bevelSize: 0.14,
    bevelThickness: 0.14,
    bevelSegments: 3,
    curveSegments: 24
  });
  geo.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(geo, matEpoxyBlack());
  body.position.y = baseY;
  body.castShadow = true;
  group.add(body);

  // Face plana frontal com serigrafia laser-etched (sem ponto de pino 1)
  const tex = createTransistorFaceTexture(model, kind === "bjt_pnp" ? "PNP" : "NPN", kind === "bjt_pnp" ? "B412" : "B331");
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(r * 1.78, h * 0.86),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, metalness: 0.04 })
  );
  face.position.set(0, baseY + h / 2, flatZ + 0.145);
  group.add(face);

  // 3 terminais retangulares finos: saem no passo nativo 1.27 mm e abrem em dog-leg para 2.54 mm
  const nativePitch = PITCH / 2; // 1.27 mm
  const holes = legs || [-PITCH, 0, PITCH].map((x) => ({ x, z: 0 }));
  if (legs) {
    legs.forEach((hole, i) => {
      const path = legPath({ x: (i - 1) * nativePitch, y: baseY + 0.35, z: 0 }, hole, { bend: baseY - 0.9, h: 1.2, depth: 4.2 });
      group.add(sweepLead(path, { width: 0.44, thick: 0.36 }));
    });
  } else {
    group.add(buildTO92Lead(-nativePitch, -PITCH, baseY));
    group.add(buildTO92Lead(0, 0, baseY));
    group.add(buildTO92Lead(nativePitch, PITCH, baseY));
  }

  group.userData = {
    kind,
    package: "TO-92",
    label: `Transistor ${model} (TO-92)`,
    pins: [
      { name: "C", x: holes[0].x, z: holes[0].z },
      { name: "B", x: holes[1].x, z: holes[1].z },
      { name: "E", x: holes[2].x, z: holes[2].z }
    ]
  };
  return group;
}

/* -------------------- 4. TRANSISTOR / REGULADOR TO-220 (MOSFET N/P, TIP, 7805) -------------------- */
export function createTransistorTO220({ model = "IRF540", kind = "mos_n" } = {}) {
  const group = new THREE.Group();
  // Dimensões nominais JEDEC TO-220AB: 10.16 × 9.14 × 4.57 mm (+ aba 6.10 mm = 15.24 mm)
  const baseY = 5.6;
  const bw = 10.16, bh = 9.14, bd = 4.57;
  const tabT = 1.28;

  // Corpo epóxi preto com degrau/chanfro frontal superior característico do TO-220
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-bd / 2, 0);
  sideProfile.lineTo(bd / 2, 0);
  sideProfile.lineTo(bd / 2, bh - 1.1);
  sideProfile.lineTo(bd / 2 - 0.55, bh);
  sideProfile.lineTo(-bd / 2, bh);
  sideProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: bw,
    bevelEnabled: true,
    bevelSize: 0.1,
    bevelThickness: 0.1,
    bevelSegments: 2
  });
  // ExtrudeGeometry no plano XY (Z = largura): rotaciona para X = largura, Y = altura, Z = profundidade
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(bw / 2, baseY, 0);
  const body = new THREE.Mesh(bodyGeo, matEpoxyBlack());
  body.castShadow = true;
  group.add(body);

  // Serigrafia frontal limpa (sem ponto marcador DIP)
  const tex = createTransistorFaceTexture(model, kind === "mos_p" ? "P-CH" : "N-CH", kind === "mos_p" ? "P924" : "I540");
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(bw * 0.88, (bh - 1.2) * 0.82),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.52, metalness: 0.05 })
  );
  front.position.set(0, baseY + (bh - 1.1) / 2, bd / 2 + 0.11);
  group.add(front);

  // Aba metálica dissipadora de alumínio com recortes laterais clássicos e furo Ø 3.6 mm
  const tabH = 6.10;
  const tabShape = new THREE.Shape();
  tabShape.moveTo(-bw / 2, 0);
  tabShape.lineTo(bw / 2, 0);
  tabShape.lineTo(bw / 2, tabH - 1.4);
  tabShape.lineTo(bw / 2 - 0.55, tabH - 0.85);
  tabShape.lineTo(bw / 2 - 0.55, tabH);
  tabShape.lineTo(-bw / 2 + 0.55, tabH);
  tabShape.lineTo(-bw / 2 + 0.55, tabH - 0.85);
  tabShape.lineTo(-bw / 2, tabH - 1.4);
  tabShape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 3.25, 1.8, 0, Math.PI * 2, true);
  tabShape.holes.push(hole);

  const tabGeo = new THREE.ExtrudeGeometry(tabShape, {
    depth: tabT,
    bevelEnabled: true,
    bevelSize: 0.06,
    bevelThickness: 0.06,
    bevelSegments: 2,
    curveSegments: 24
  });
  const tab = new THREE.Mesh(tabGeo, matAluminum());
  tab.position.set(0, baseY + bh, -bd / 2);
  tab.castShadow = true;
  group.add(tab);

  // Placa metálica traseira contínua atrás do corpo epóxi (dissipador traseiro do TO-220)
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.15, bh - 0.2, 0.35), matAluminum());
  backPlate.position.set(0, baseY + bh / 2, -bd / 2 - 0.08);
  group.add(backPlate);

  // 3 terminais planos escalonados (G, D, S) espaçados em 2.54 mm
  [-PITCH, 0, PITCH].forEach((x) => {
    group.add(buildTO220SteppedLead(x, baseY));
  });

  group.userData = {
    kind,
    package: "TO-220",
    label: `${model} (TO-220)`,
    pins: [
      { name: "G", x: -PITCH, z: 0 },
      { name: "D", x: 0, z: 0 },
      { name: "S", x: PITCH, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 4B. REGULADOR DE TENSÃO LINEAR TO-220 (LM7805 / LM317) -------------------- */
export function createVoltageRegulatorTO220({ model = "LM7805" } = {}) {
  const group = new THREE.Group();
  const upper = String(model || "LM7805").toUpperCase();
  const is317 = upper.includes("317");
  const partCode = is317 ? "LM317T" : (upper.includes("7812") ? "L7812CV" : "L7805CV");
  const lot1 = is317 ? "CC0XC W" : "GK0X8 V6";
  const lot2 = is317 ? "MAR 228" : "CHN 423";
  const pinNames = is317 ? ["ADJ", "OUT", "IN"] : ["IN", "GND", "OUT"];

  // Dimensões nominais JEDEC TO-220AB: 10.16 × 9.14 × 4.57 mm (+ aba 6.10 mm = 15.24 mm)
  const baseY = 5.6;
  const bw = 10.16, bh = 9.14, bd = 4.57;
  const tabT = 1.28;
  const epoxyMat = matEpoxyBlack();
  const tabMat = matAluminum();

  // 1) Corpo epóxi preto com degrau/chanfro frontal superior do TO-220
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-bd / 2, 0);
  sideProfile.lineTo(bd / 2, 0);
  sideProfile.lineTo(bd / 2, bh - 1.1);
  sideProfile.lineTo(bd / 2 - 0.55, bh);
  sideProfile.lineTo(-bd / 2, bh);
  sideProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: bw,
    bevelEnabled: true,
    bevelSize: 0.1,
    bevelThickness: 0.1,
    bevelSegments: 2
  });
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(bw / 2, baseY, 0);
  const body = new THREE.Mesh(bodyGeo, epoxyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Recortes laterais de moldagem típicos dos reguladores ST/TI TO-220 (-X e +X)
  const notchMat = new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.72, metalness: 0.04 });
  for (const sx of [-1, 1]) {
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 1.9), notchMat);
    notch.position.set(sx * (bw / 2 + 0.04), baseY + 2.4, 0.35);
    group.add(notch);
  }

  // 2) Gravação a laser frontal (L7805CV / LM317T + lote + logo)
  const tex = createRegulatorFaceTexture(partCode, lot1, lot2);
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(bw * 0.90, (bh - 1.15) * 0.88),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.56, metalness: 0.06 })
  );
  front.position.set(0, baseY + (bh - 1.1) / 2, bd / 2 + 0.115);
  group.add(front);

  // 3) Aba metálica dissipadora de alumínio/cobre estanhado com chanfros superiores e furo Ø 3.6 mm
  const tabH = 6.10;
  const tabShape = new THREE.Shape();
  tabShape.moveTo(-bw / 2, 0);
  tabShape.lineTo(bw / 2, 0);
  tabShape.lineTo(bw / 2, tabH - 1.4);
  tabShape.lineTo(bw / 2 - 0.55, tabH - 0.85);
  tabShape.lineTo(bw / 2 - 0.55, tabH);
  tabShape.lineTo(-bw / 2 + 0.55, tabH);
  tabShape.lineTo(-bw / 2 + 0.55, tabH - 0.85);
  tabShape.lineTo(-bw / 2, tabH - 1.4);
  tabShape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 3.25, 1.8, 0, Math.PI * 2, true);
  tabShape.holes.push(hole);

  const tabGeo = new THREE.ExtrudeGeometry(tabShape, {
    depth: tabT,
    bevelEnabled: true,
    bevelSize: 0.06,
    bevelThickness: 0.06,
    bevelSegments: 2,
    curveSegments: 24
  });
  const tab = new THREE.Mesh(tabGeo, tabMat);
  tab.position.set(0, baseY + bh, -bd / 2);
  tab.castShadow = true;
  group.add(tab);

  // Placa metálica dissipadora traseira contínua
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.15, bh - 0.2, 0.35), tabMat);
  backPlate.position.set(0, baseY + bh / 2, -bd / 2 - 0.08);
  group.add(backPlate);

  // 4) 3 terminais planos escalonados (passo 2.54 mm)
  [-PITCH, 0, PITCH].forEach((x) => {
    group.add(buildTO220SteppedLead(x, baseY));
  });

  group.userData = {
    kind: is317 ? "lm317" : "lm7805",
    package: "TO-220",
    model: partCode,
    label: is317 ? "Regulador Ajustável LM317 (TO-220)" : `Regulador Linear ${upper} (TO-220)`,
    pins: [
      { name: pinNames[0], x: -PITCH, z: 0 },
      { name: pinNames[1], x: 0, z: 0 },
      { name: pinNames[2], x: PITCH, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 5. DISPLAY DE 7 SEGMENTOS (0.56" 5161AS — realista) -------------------- */
const DIGIT_MAP = {
  0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc",
  5: "afgcd", 6: "afgecd", 7: "abc", 8: "abcdefg", 9: "abfgcd"
};

/** Geometria hexagonal chanfrada a 45° típica de segmentos de display LED */
function buildHexSegmentGeometry(length, thickness, height = 0.16) {
  const hl = length / 2;
  const ht = thickness / 2;
  const tip = ht * 0.95;
  const s = new THREE.Shape();
  s.moveTo(-hl, 0);
  s.lineTo(-hl + tip, ht);
  s.lineTo(hl - tip, ht);
  s.lineTo(hl, 0);
  s.lineTo(hl - tip, -ht);
  s.lineTo(-hl + tip, -ht);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function createDisplay7Seg3D({
  color = "#ef4444",
  initialDigit = 8,
  partNumber = "5161AS",
  commonType = "CC"
} = {}) {
  const group = new THREE.Group();
  // Dimensões reais do datasheet 5161AS (0.56"): 12.6 × 8.0 × 19.0 mm
  const w = 12.6, h = 8.0, d = 19.0;
  const baseY = 0.45;
  const wallT = 0.65;
  const colOn = new THREE.Color(color);
  const colOff = new THREE.Color(0xe6e4da); // epóxi difusor branco-leitoso clássico quando apagado

  // 1) Invólucro ABS branco-marfim com borda fina visível ao redor da face escura
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xebe9e0,
    roughness: 0.48,
    metalness: 0.02
  });
  const faceMat = matMattePlastic(0x232730);

  // Corpo principal ABS
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), shellMat);
  body.position.y = baseY + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Máscara frontal grafite fosca encaixada deixando a moldura branca de 0.45 mm visível no topo
  const facePlate = new THREE.Mesh(new THREE.BoxGeometry(w - 0.85, 0.14, d - 0.85), faceMat);
  facePlate.position.y = baseY + h + 0.02;
  group.add(facePlate);

  // 2) Etiqueta/carimbo lateral preto (5161AS + lote) nas laterais direita (+X) e esquerda (-X)
  const sideTex = createDisplay7SegSideTexture(partNumber, `${commonType} · 2418`);
  const sideLabelMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    transparent: true,
    roughness: 0.6,
    depthWrite: false
  });
  for (const sx of [-1, 1]) {
    const sideLbl = new THREE.Mesh(new THREE.PlaneGeometry(d - 3.6, h - 2.0), sideLabelMat);
    sideLbl.rotation.y = sx * (Math.PI / 2);
    sideLbl.position.set(sx * (w / 2 + 0.02), baseY + h / 2, 0);
    group.add(sideLbl);
  }

  // 3) Fundo encapsulado em resina epóxi escura rebaixada com marcação técnica + saia periférica ABS
  const botTex = createDisplay7SegBottomTexture(partNumber, commonType);
  const botEpoxy = new THREE.Mesh(
    new THREE.PlaneGeometry(w - wallT * 2, d - wallT * 2),
    new THREE.MeshStandardMaterial({ map: botTex, roughness: 0.24, metalness: 0.06 })
  );
  botEpoxy.rotation.x = Math.PI / 2;
  botEpoxy.position.y = baseY + 0.06;
  group.add(botEpoxy);

  // 4 paredes finas inferiores formando o rebordo da cavidade de resina + 4 pezinhos nos cantos
  const rimH = 0.52;
  for (const sx of [-1, 1]) {
    const rWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, rimH, d), shellMat);
    rWall.position.set(sx * (w / 2 - wallT / 2), baseY - rimH / 2 + 0.12, 0);
    group.add(rWall);
  }
  for (const sz of [-1, 1]) {
    const eWall = new THREE.Mesh(new THREE.BoxGeometry(w - wallT * 2, rimH, wallT), shellMat);
    eWall.position.set(0, baseY - rimH / 2 + 0.12, sz * (d / 2 - wallT / 2));
    group.add(eWall);
  }

  // 4) 7 segmentos hexagonais chanfrados com inclinação itálica de 8° + ponto decimal (dp)
  const segMats = {};
  const digitGroup = new THREE.Group();
  digitGroup.position.set(-0.55, baseY + h + 0.09, 0);
  // Matriz de cisalhamento suave no plano XZ para inclinar o dígito em ~8° (como nos displays reais)
  const shearMat = new THREE.Matrix4().makeShear(0, 0, -0.14, 0, 0, 0);
  const makeSegMat = () => new THREE.MeshStandardMaterial({
    color: colOff.clone(),
    emissive: colOn.clone(),
    emissiveIntensity: 0,
    roughness: 0.28,
    metalness: 0.02
  });

  const slH = 5.45, slV = 5.55, st = 1.32;
  const addHexSeg = (name, len, x, z, isVert = false) => {
    const mat = makeSegMat();
    segMats[name] = mat;
    const geo = buildHexSegmentGeometry(len, st, 0.12);
    if (isVert) geo.rotateY(Math.PI / 2);
    geo.translate(x, 0, z);
    geo.applyMatrix4(shearMat);
    const mesh = new THREE.Mesh(geo, mat);
    digitGroup.add(mesh);
  };

  // Horizontais: topo (a), meio (g), base (d)
  addHexSeg("a", slH, 0, -6.25, false);
  addHexSeg("g", slH, 0,  0.0,  false);
  addHexSeg("d", slH, 0,  6.25, false);
  // Verticais: direita (b, c) e esquerda (f, e)
  addHexSeg("b", slV,  3.15, -3.12, true);
  addHexSeg("c", slV,  3.15,  3.12, true);
  addHexSeg("f", slV, -3.15, -3.12, true);
  addHexSeg("e", slV, -3.15,  3.12, true);
  group.add(digitGroup);

  // Ponto decimal (dp) circular levemente rebaixado à direita inferior
  const dpMat = makeSegMat();
  segMats.dp = dpMat;
  const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.12, 20), dpMat);
  dp.position.set(4.35, baseY + h + 0.15, 6.25);
  group.add(dp);

  // 5) 10 pinos DIP detalhados (colarinho de resina + ombro estampado + haste chanfrada 0.51 mm)
  const pins = [];
  const pinNamesTop = ["g", "f", "COM1", "a", "b"];
  const pinNamesBot = ["e", "d", "COM2", "c", "dp"];
  const leadMat = matLeadMetal();
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x1e232c, roughness: 0.35 });

  const addDisplayPin = (x, z) => {
    // Pequeno anel/menisco escuro de saída na resina epóxi
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 0.32, 12), collarMat);
    collar.position.set(x, baseY + 0.02, z);
    // Ombro superior estampado (leadframe) logo abaixo da base
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.42), leadMat);
    shoulder.position.set(x, baseY - 0.32, z);
    // Pino reto com ponta chanfrada (padrão 0.51 mm)
    const leg = buildStraightPin(x, z, baseY - 0.25, 4.1, 0.255);
    group.add(collar, shoulder, leg);
  };

  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * PITCH;
    const zTop = -PITCH * 3; // -7.62 mm (15.24 mm entre fileiras, igual ao datasheet)
    const zBot = PITCH * 3;  // +7.62 mm
    addDisplayPin(x, zTop);
    addDisplayPin(x, zBot);
    pins.push({ name: pinNamesTop[i], x, z: zTop });
    pins.push({ name: pinNamesBot[i], x, z: zBot });
  }

  function setSegments(mask = {}) {
    for (const [k, mat] of Object.entries(segMats)) {
      const lv = Math.max(0, Math.min(1, Number(mask[k] || 0)));
      mat.emissiveIntensity = lv * 2.4;
      mat.color.copy(lv > 0.05 ? colOn : colOff);
    }
  }

  function setDigit(d, dpOn = false) {
    const str = DIGIT_MAP[d] || "";
    const mask = { dp: dpOn ? 1 : 0 };
    for (const ch of "abcdefg") mask[ch] = str.includes(ch) ? 1 : 0;
    setSegments(mask);
  }

  if (initialDigit != null) setDigit(initialDigit, false);

  group.userData = {
    kind: "subckt_display7",
    package: "DIP10_7SEG",
    label: `Display 7 Segmentos (${partNumber})`,
    setSegments,
    setDigit,
    pins
  };
  return group;
}

/* -------------------- 6. LED RGB 5mm 4 Pinos (Transparente com 3 Dies + 3 Fios de Ouro) -------------------- */
export function createLedRgb3D({
  r = 1.0,
  g = 0.25,
  b = 0.85,
  diameter = 5.0,
  commonType = "CC" // "CC" (Cátodo Comum) | "CA" (Ânodo Comum)
} = {}) {
  const group = new THREE.Group();
  const rad = diameter / 2; // 2.5 mm
  const baseY = 3.2;
  const collarH = 1.0; // T-1 3/4 (5mm): altura total da lente 8.6 mm
  const cylH = 5.1;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecf2,
    metalness: 0.94,
    roughness: 0.16
  });
  const cupMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: new THREE.Color(r, g, b),
    emissiveIntensity: 0.9,
    metalness: 0.96,
    roughness: 0.10,
    side: THREE.DoubleSide
  });
  const goldWireMat = new THREE.MeshStandardMaterial({
    color: 0xf6c945,
    metalness: 0.96,
    roughness: 0.18
  });

  // 1) Leadframe interno com 4 hastes: 1 bigorna central larga (pino COM) + 3 postes (R, G, B)
  // Posições internas de saída na base do LED (passo interno 1.27 mm -> dobra suave para 2.54 mm)
  const xIn = [-1.65, -0.55, 0.55, 1.65];
  const xPin = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH]; // 4 furos vizinhos (2.54 mm)

  // Bigorna central (Pino 2 = COM) alargando para sustentar o copo refletor triplo
  const anvilShape = new THREE.Shape();
  anvilShape.moveTo(xIn[1] - 0.18, baseY - 0.1);
  anvilShape.lineTo(xIn[1] + 0.18, baseY - 0.1);
  anvilShape.lineTo(0.45, baseY + 2.2);
  anvilShape.lineTo(0.72, baseY + 3.55);
  anvilShape.lineTo(-0.72, baseY + 3.55);
  anvilShape.lineTo(-0.55, baseY + 2.1);
  anvilShape.closePath();
  const anvilGeo = new THREE.ExtrudeGeometry(anvilShape, { depth: 0.28, bevelEnabled: false });
  anvilGeo.translate(0, 0, -0.14);
  const anvil = new THREE.Mesh(anvilGeo, frameMat);
  anvil.renderOrder = 1;
  group.add(anvil);

  // 3 postes individuais: R (esq), G (centro-dir), B (extrema dir)
  const postConfigs = [
    { xBase: xIn[0], xTop: -1.48, yTop: baseY + 3.45, zTop: 0.0 },  // R
    { xBase: xIn[2], xTop:  0.85, yTop: baseY + 3.38, zTop: 0.52 }, // G
    { xBase: xIn[3], xTop:  1.48, yTop: baseY + 3.45, zTop: -0.25 } // B
  ];
  for (const pc of postConfigs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(pc.xBase, baseY - 0.05, 0),
      new THREE.Vector3(pc.xBase, baseY + 1.4, pc.zTop * 0.4),
      new THREE.Vector3(pc.xTop, pc.yTop, pc.zTop)
    ]);
    const postMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.17, 8, false), frameMat);
    postMesh.renderOrder = 1;
    group.add(postMesh);
  }

  // 2) Copo refletor largo no topo da bigorna + 3 pastilhas semicondutoras independentes (R, G, B)
  const cupY = baseY + 3.45;
  const cupPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.55, 0.02),
    new THREE.Vector2(0.88, 0.46),
    new THREE.Vector2(0.96, 0.48),
    new THREE.Vector2(0.70, -0.08),
    new THREE.Vector2(0.0, -0.08)
  ];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(cupPts, 24), cupMat);
  cup.position.set(0, cupY, 0);
  cup.renderOrder = 1;
  group.add(cup);

  const dieColors = [new THREE.Color(0xff2222), new THREE.Color(0x22ee44), new THREE.Color(0x2266ff)];
  const diePos = [
    new THREE.Vector3(-0.34, cupY + 0.12, 0.0),  // Die R
    new THREE.Vector3( 0.06, cupY + 0.12, 0.24), // Die G
    new THREE.Vector3( 0.32, cupY + 0.12, -0.18) // Die B
  ];
  const dieMats = dieColors.map((dc, idx) => {
    const m = new THREE.MeshStandardMaterial({
      color: dc.clone(),
      emissive: dc.clone(),
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.4
    });
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.26), m);
    chip.position.copy(diePos[idx]);
    chip.renderOrder = 1;
    group.add(chip);

    // Fio de ligação de ouro saindo de cada pastilha até seu respectivo poste (R, G ou B)
    const pt = postConfigs[idx];
    const wireCurve = new THREE.CatmullRomCurve3([
      diePos[idx].clone().add(new THREE.Vector3(0, 0.08, 0)),
      new THREE.Vector3((diePos[idx].x + pt.xTop) * 0.5, cupY + 0.78, (diePos[idx].z + pt.zTop) * 0.5),
      new THREE.Vector3(pt.xTop, pt.yTop, pt.zTop)
    ]);
    const bw = new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 14, 0.038, 6, false), goldWireMat);
    bw.renderOrder = 1;
    group.add(bw);
    return m;
  });

  // 3) Halo luminoso misturado + lente acrílica water-clear contínua com chanfro plano no colarinho
  const mixCol = new THREE.Color(r, g, b);
  const glowMat = new THREE.MeshBasicMaterial({
    color: mixCol.clone(),
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const innerGlow = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.64, 18, 14), glowMat);
  innerGlow.scale.set(0.88, 1.25, 0.88);
  innerGlow.position.set(0, cupY + 1.15, 0);
  innerGlow.renderOrder = 2;
  group.add(innerGlow);

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc, // cápsula cristal water-clear (revela os 3 dies coloridos lá dentro!)
    emissive: mixCol.clone(),
    emissiveIntensity: 0.45,
    roughness: 0.06,
    metalness: 0.0,
    transmission: 0.82,
    thickness: 2.5,
    ior: 1.49,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.36,
    depthWrite: false
  });

  // Colarinho com chanfro plano no lado do pino 1 (R, esquerda -X)
  const rCollar = rad * 1.16; // Ø 5.8 mm nominal no colarinho
  const flatAng = Math.acos((rad * 1.01) / rCollar);
  const collarShape = new THREE.Shape();
  collarShape.absarc(0, 0, rCollar, Math.PI + flatAng, Math.PI * 3 - flatAng, false);
  collarShape.closePath();
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: collarH,
    bevelEnabled: true,
    bevelSize: 0.07,
    bevelThickness: 0.07,
    bevelSegments: 2,
    curveSegments: 32
  });
  collarGeo.rotateX(-Math.PI / 2);
  collarGeo.translate(0, baseY + 0.05, 0);
  const collar = new THREE.Mesh(collarGeo, lensMat);
  collar.renderOrder = 3;
  group.add(collar);

  const bodyPts = [
    new THREE.Vector2(rad * 0.99, 0),
    new THREE.Vector2(rad, 0.15),
    new THREE.Vector2(rad, cylH)
  ];
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    bodyPts.push(new THREE.Vector2(rad * Math.cos(a), cylH + rad * Math.sin(a)));
  }
  const lens = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 36), lensMat);
  lens.position.y = baseY + collarH;
  lens.castShadow = true;
  lens.renderOrder = 3;
  group.add(lens);

  // 4) 4 pinos externos dobrados suavemente de passo 1.27 mm -> 2.54 mm (pino COM é o mais comprido!)
  const insertDepths = [3.9, 4.7, 3.7, 3.5]; // R, COM (mais comprido), G, B
  for (let i = 0; i < 4; i++) {
    group.add(buildTO92Lead(xIn[i], xPin[i], baseY, 0.42, 0.34, insertDepths[i]));
  }

  function setRgb(rv, gv, bv) {
    const cr = Math.max(0, Math.min(1, Number(rv) || 0));
    const cg = Math.max(0, Math.min(1, Number(gv) || 0));
    const cb = Math.max(0, Math.min(1, Number(bv) || 0));
    const vals = [cr, cg, cb];
    const maxV = Math.max(cr, cg, cb);
    vals.forEach((v, i) => {
      dieMats[i].emissiveIntensity = v * 4.8;
    });
    mixCol.setRGB(cr, cg, cb);
    lensMat.emissive.copy(mixCol);
    lensMat.emissiveIntensity = maxV * 0.85;
    cupMat.emissive.copy(mixCol);
    cupMat.emissiveIntensity = maxV * 2.4;
    glowMat.color.copy(mixCol);
    glowMat.opacity = maxV * 0.52;
  }

  // Hook compatível com o slider do preview: varre o espectro arco-íris RGB ao vivo!
  function setLevel(v) {
    const t = Math.max(0, Math.min(1.5, Number(v) || 0));
    if (t <= 0.02) { setRgb(0, 0, 0); return; }
    const hue = (t / 1.5) % 1;
    const tmp = new THREE.Color().setHSL(hue, 1.0, 0.5);
    setRgb(tmp.r, tmp.g, tmp.b);
  }
  setRgb(r, g, b);

  group.userData = {
    kind: "led_rgb",
    package: "led_5mm_rgb",
    label: `LED RGB 5mm (${commonType})`,
    setRgb,
    setLevel,
    pins: [
      { name: "R",   x: xPin[0], z: 0 },
      { name: "COM", x: xPin[1], z: 0 },
      { name: "G",   x: xPin[2], z: 0 },
      { name: "B",   x: xPin[3], z: 0 }
    ]
  };
  return group;
}

/* -------------------- 7. PONTE RETIFICADORA 4 PINOS (W10M Redonda / KBP206 Em Linha) -------------------- */
export function createBridgeRectifier3D({ variant = "w10m", model = null } = {}) {
  const v = String(variant || "w10m").toLowerCase();
  const group = new THREE.Group();
  const epoxyMat = matEpoxyBlack();

  if (v === "kbp206" || v === "inline" || v === "sip4") {
    // Ponte retificadora em linha KBP206 (2A 600V): corpo 14.7 × 10.4 × 3.8 mm com chanfro 45° no canto superior esquerdo (+)
    const code = model || "KBP206";
    const w = 14.7, h = 10.4, d = 3.8;
    const baseY = 4.6;
    const ch = 2.6;

    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(w / 2, h);
    shape.lineTo(-w / 2 + ch, h);
    shape.lineTo(-w / 2, h - ch);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.14,
      bevelSegments: 2
    });
    bodyGeo.translate(0, baseY, -d / 2);
    const body = new THREE.Mesh(bodyGeo, epoxyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Dois pés de apoio moldados na base do corpo KBP206
    for (const sx of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, d * 0.78), epoxyMat);
      foot.position.set(sx * 4.4, baseY - 0.35, 0);
      group.add(foot);
    }

    // Gravação a laser frontal (+ ~ ~ - e KBP206)
    const frontLbl = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.88, h * 0.82),
      new THREE.MeshStandardMaterial({ map: createBridgeKBP206Texture(code), roughness: 0.56, metalness: 0.05 })
    );
    frontLbl.position.set(0.25, baseY + h * 0.46, d / 2 + 0.17);
    group.add(frontLbl);

    // 4 terminais em linha alinhados à grade de 2.54 mm (pino '+' à esquerda ligeiramente mais comprido)
    const xPins = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
    const pinNames = ["+", "AC1", "AC2", "-"];
    xPins.forEach((px, idx) => {
      // Ombro estampado superior saindo do epóxi
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.42), matLeadMetal());
      shoulder.position.set(px, baseY - 0.55, 0);
      group.add(shoulder);
      const legLen = idx === 0 ? baseY + 4.4 : baseY + 3.8;
      group.add(buildStraightPin(px, 0, baseY - 0.2, legLen, 0.30));
    });

    group.userData = {
      kind: "bridge_rectifier",
      package: "kbp206",
      model: code,
      label: `Ponte Retificadora ${code} (Em Linha)`,
      pins: xPins.map((px, i) => ({ name: pinNames[i], x: px, z: 0 }))
    };
    return group;
  }

  // Ponte retificadora cilíndrica W10M (1.5A 1000V): Ø 8.9 × 5.6 mm com 4 pinos em quadrado 5.08 × 5.08 mm
  const code = model || "W10M";
  const R = 4.45, H = 5.6, baseY = 2.8;
  const profile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(R - 0.25, 0),
    new THREE.Vector2(R, 0.25),
    new THREE.Vector2(R, H - 0.25),
    new THREE.Vector2(R - 0.25, H),
    new THREE.Vector2(0.01, H)
  ];
  const cyl = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), epoxyMat);
  cyl.position.y = baseY;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  group.add(cyl);

  // Gravação superior com +, -, ~, ~ e código W10M
  const topLbl = new THREE.Mesh(
    new THREE.CircleGeometry(R - 0.26, 36),
    new THREE.MeshStandardMaterial({ map: createBridgeW10MTexture(code), roughness: 0.56, metalness: 0.05 })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.y = baseY + H + 0.02;
  group.add(topLbl);

  // 4 pinos em cruz/quadrado 5.08 mm (passo 2 furos na protoboard; '+' mais longo)
  const pinDefs = [
    { name: "+",   x: -PITCH, z: 0,      len: baseY + 4.5 },
    { name: "-",   x:  PITCH, z: 0,      len: baseY + 3.8 },
    { name: "AC1", x: 0,      z: -PITCH, len: baseY + 3.8 },
    { name: "AC2", x: 0,      z:  PITCH, len: baseY + 3.8 }
  ];
  for (const p of pinDefs) {
    group.add(buildStraightPin(p.x, p.z, baseY + 0.1, p.len, 0.30));
  }

  group.userData = {
    kind: "bridge_rectifier",
    package: "w10m",
    model: code,
    label: `Ponte Retificadora ${code} (Redonda)`,
    pins: pinDefs.map(({ name, x, z }) => ({ name, x, z }))
  };
  return group;
}

/* -------------------- 8. DISSIPADOR DE CALOR EM ALUMÍNIO PARA TO-220 -------------------- */
function createExtrudedAluminumTexture(isBlack) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = isBlack ? "#1e232c" : "#dde2e8";
  ctx.fillRect(0, 0, 128, 128);
  // Estrias sutis verticais típicas de alumínio extrudado
  for (let x = 0; x < 128; x += 2) {
    const delta = ((x * 37) % 11) - 5;
    if (isBlack) {
      const v = 30 + delta;
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    } else {
      const v = 218 + delta * 2;
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    }
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createHeatsinkTO2203D({ finish = "black", withScrew = false } = {}) {
  const group = new THREE.Group();
  const isBlack = String(finish || "black").toLowerCase() !== "silver";
  // Perfil clássico extrudado em U para TO-220: 15.0 mm (L) × 20.0 mm (A) × 10.5 mm (P)
  // Canal interno liso de 10.6 mm (encaixe justo p/ TO-220 de 10.16 mm) e ranhuras longitudinais
  // nas 3 faces externas (8 aletas traseiras + 5 aletas em cada aba lateral) + furo M3 roscado.
  const w = 15.0, h = 20.0;
  const hw = w / 2;            // 7.5 mm
  const innerHW = 5.3;         // canal interno 10.6 mm
  const sideCoreHW = 6.75;     // parede lateral sólida de 1.45 mm
  const zInner = -1.8;         // face plana interna onde encosta o TO-220
  const zBackCore = -3.8;      // núcleo traseiro de 2.0 mm
  const zBackTip = -5.1;       // ponta das 8 aletas traseiras (profundidade 1.3 mm)
  const zFront = 5.4;          // ponta frontal arredondada das abas laterais (profundidade total 10.5 mm)
  const holeY = 15.0;          // furo M3 centralizado a 5.0 mm do topo (alinhado à aba TO-220)
  const holeR = 1.52;          // furo roscado M3 (Ø3.04 mm)

  const extrudeTex = createExtrudedAluminumTexture(isBlack);
  const sinkMat = isBlack
    ? new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: extrudeTex,
        metalness: 0.74,
        roughness: 0.34,
        clearcoat: 0.14,
        clearcoatRoughness: 0.38
      })
    : new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: extrudeTex,
        metalness: 0.88,
        roughness: 0.24
      });

  // 1) Placa traseira plana (x ∈ [-5.3, +5.3], y ∈ [0, 20], z ∈ [-3.8, -1.8]) com furo M3 passante real
  const backShape = new THREE.Shape();
  backShape.moveTo(-innerHW, 0);
  backShape.lineTo(innerHW, 0);
  backShape.lineTo(innerHW, h);
  backShape.lineTo(-innerHW, h);
  backShape.closePath();
  const holePath = new THREE.Path();
  holePath.absarc(0, holeY, holeR, 0, Math.PI * 2, true);
  backShape.holes.push(holePath);

  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: zInner - zBackCore,
    bevelEnabled: false,
    curveSegments: 28
  });
  backGeo.translate(0, 0, zBackCore);
  const backMesh = new THREE.Mesh(backGeo, sinkMat);
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  group.add(backMesh);

  // 2) Abas laterais esquerda e direita (perfil 2D no plano XZ extrudado ao longo de Y = 20 mm)
  // Cada aba tem face interna lisa, borda frontal arredondada, 5 micro-aletas externas e canto traseiro.
  function buildSideWing(sign) {
    // Shape em (x, sy), onde após rotateX(-PI/2) o eixo sy vira -Z (logo sy = -z)
    const s = new THREE.Shape();
    const xIn = sign * innerHW;
    const xCore = sign * sideCoreHW;
    const xOut = sign * hw;

    // Começa no canto interno traseiro e vai até a borda frontal arredondada
    s.moveTo(xIn, -zBackCore);
    s.lineTo(xIn, -(zFront - 0.55));
    // Ponta frontal com lábio arredondado característico da extrusão
    s.quadraticCurveTo(xIn, -zFront, sign * (innerHW + 0.72), -zFront);
    s.quadraticCurveTo(xOut, -zFront, xOut, -(zFront - 0.85));

    // 4 vales + 5 cristas longitudinais na face externa da aba lateral (de zFront-0.85 até zBackTip)
    const sideRibs = [3.6, 1.75, -0.1, -1.95, -3.8];
    for (let i = 0; i < sideRibs.length; i++) {
      const zc = sideRibs[i];
      if (i > 0) {
        const zValley = (sideRibs[i - 1] + zc) / 2;
        s.lineTo(xCore, -(zValley + 0.35));
        s.lineTo(xCore, -(zValley - 0.35));
      }
      s.lineTo(xOut, -(zc + 0.38));
      s.lineTo(xOut, -(zc - 0.38));
    }

    // Canto traseiro externo (1ª/8ª aleta de borda) voltando até zBackCore
    s.lineTo(xOut, -(zBackTip + 0.25));
    s.quadraticCurveTo(xOut, -zBackTip, sign * (hw - 0.45), -zBackTip);
    s.lineTo(sign * (hw - 0.92), -zBackTip);
    s.lineTo(sign * (hw - 1.15), -zBackCore);
    s.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(s, {
      depth: h,
      bevelEnabled: false,
      curveSegments: 10
    });
    wingGeo.rotateX(-Math.PI / 2);
    const wing = new THREE.Mesh(wingGeo, sinkMat);
    wing.castShadow = true;
    wing.receiveShadow = true;
    return wing;
  }
  group.add(buildSideWing(-1), buildSideWing(1));

  // 3) 6 aletas longitudinais traseiras internas (junto às 2 de canto = 8 cristas na traseira)
  // As 2 aletas centrais (x = ±0.97 mm) são interrompidas pelo furo M3, reproduzindo a usinagem real.
  const backRibXs = [-4.86, -2.91, -0.97, 0.97, 2.91, 4.86];
  const ribDepth = zBackCore - zBackTip; // 1.30 mm

  function buildBackRibSegment(cx, y0, y1) {
    const segH = y1 - y0;
    if (segH <= 0.1) return null;
    const rs = new THREE.Shape();
    rs.moveTo(cx - 0.52, -zBackCore);
    rs.lineTo(cx - 0.34, -(zBackTip + 0.18));
    rs.quadraticCurveTo(cx - 0.32, -zBackTip, cx, -zBackTip);
    rs.quadraticCurveTo(cx + 0.32, -zBackTip, cx + 0.34, -(zBackTip + 0.18));
    rs.lineTo(cx + 0.52, -zBackCore);
    rs.closePath();
    const rg = new THREE.ExtrudeGeometry(rs, { depth: segH, bevelEnabled: false, curveSegments: 8 });
    rg.rotateX(-Math.PI / 2);
    rg.translate(0, y0, 0);
    const mesh = new THREE.Mesh(rg, sinkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  for (const rx of backRibXs) {
    if (Math.abs(rx) < holeR + 0.35) {
      // Aleta interceptada pela broca M3: segmento inferior + segmento superior ao redor do furo
      const cutHalfY = Math.sqrt(Math.max(0.25, (holeR + 0.18) ** 2 - (Math.abs(rx) - 0.35) ** 2));
      const lowSeg = buildBackRibSegment(rx, 0, holeY - cutHalfY);
      const topSeg = buildBackRibSegment(rx, holeY + cutHalfY, h);
      if (lowSeg) group.add(lowSeg);
      if (topSeg) group.add(topSeg);
    } else {
      const fullSeg = buildBackRibSegment(rx, 0, h);
      if (fullSeg) group.add(fullSeg);
    }
  }

  // 4) Rosca interna M3 (passo 0.5 mm) e chanfros de usinagem visíveis no furo passante
  const threadBrightMat = new THREE.MeshStandardMaterial({
    color: isBlack ? 0x94a3b8 : 0xcbd5e1,
    metalness: 0.92,
    roughness: 0.26
  });
  const threadGrooveMat = new THREE.MeshStandardMaterial({
    color: isBlack ? 0x0f172a : 0x64748b,
    metalness: 0.72,
    roughness: 0.55
  });
  // Paredes cilíndricas internas escuras + 5 filetes de rosca metálicos
  const boreWall = new THREE.Mesh(
    new THREE.CylinderGeometry(holeR, holeR, zInner - zBackCore + 0.04, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: isBlack ? 0x11151d : 0x7c8796, metalness: 0.78, roughness: 0.45, side: THREE.BackSide })
  );
  boreWall.rotation.x = Math.PI / 2;
  boreWall.position.set(0, holeY, (zInner + zBackCore) / 2);
  group.add(boreWall);

  for (let t = 0; t < 5; t++) {
    const tz = zBackCore + 0.22 + t * 0.39;
    const crest = new THREE.Mesh(new THREE.TorusGeometry(holeR - 0.09, 0.11, 8, 26), threadBrightMat);
    crest.position.set(0, holeY, tz);
    group.add(crest);
    if (t < 4) {
      const root = new THREE.Mesh(new THREE.TorusGeometry(holeR - 0.03, 0.06, 6, 22), threadGrooveMat);
      root.position.set(0, holeY, tz + 0.195);
      group.add(root);
    }
  }
  // Chanfro brilhante na entrada frontal e saída traseira do furo M3
  const frontChamfer = new THREE.Mesh(new THREE.TorusGeometry(holeR + 0.06, 0.09, 8, 26), threadBrightMat);
  frontChamfer.position.set(0, holeY, zInner - 0.02);
  const rearChamfer = new THREE.Mesh(new THREE.TorusGeometry(holeR + 0.12, 0.12, 8, 26), threadBrightMat);
  rearChamfer.position.set(0, holeY, zBackCore - 0.06);
  group.add(frontChamfer, rearChamfer);

  // 5) Parafuso M3 opcional (desativado por padrão para exibir a rosca M3 como nas fotos reais)
  if (withScrew) {
    const screwMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.22 });
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.55 });
    const head = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.75, 1.4, 24), screwMat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, holeY, zInner + 0.92);
    const washer = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 0.35, 24), screwMat);
    washer.rotation.x = Math.PI / 2;
    washer.position.set(0, holeY, zInner + 0.22);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 0.32), slotMat);
    s1.position.set(0, holeY, zInner + 1.56);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.8, 0.32), slotMat);
    s2.position.set(0, holeY, zInner + 1.56);
    group.add(head, washer, s1, s2);
  }

  group.userData = {
    kind: "heatsink",
    package: "heatsink_to220",
    finish: isBlack ? "black" : "silver",
    label: `Dissipador Alumínio TO-220 15×20×10.5 mm (${isBlack ? "Anodizado Preto" : "Prata"})`,
    pins: [
      { name: "M3", x: 0, z: zInner }
    ]
  };
  return group;
}
