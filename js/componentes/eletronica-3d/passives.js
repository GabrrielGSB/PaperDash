/* =========================================================================
   SPICE Studio 3D — passives.js
   Componentes passivos procedurais em Three.js puro:
   - Resistores (filme de carbono 4 faixas, filme metálico 5 faixas, potência)
   - Capacitores (eletrolítico radial, disco cerâmico, filme poliéster, tântalo)
   - Indutores (toroide com fio de cobre enrolado e axial)
   - Transformador (núcleo EI laminado com enrolamento de cobre)
   - Jumpers / Fios 3D em arco suave
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";
import {
  PITCH,
  matLeadMetal,
  matCopper,
  matAluminum,
  matDarkIron,
  matMattePlastic,
  matGlossPlastic,
  matHoleInterior,
  matWireInsulation,
  buildAxialFormedLead,
  buildStraightPin,
  opensLegs,
  openLegs,
  standAxial
} from "./materials.js";
import {
  parseSpiceValue,
  computeResistorBandSpecs,
  computeInductorBandSpecs,
  createCeramicCapTexture,
  createTantalumCapTexture,
  createElectrolyticTexture,
  createElectrolyticTopTexture,
  createFilmCapMarkTexture,
  createLdrFaceTexture,
  createTransformerLabelTexture,
  createTransformerSilverLabelTexture,
  createTransformerLaserTexture,
  trimpotCodeFromValue,
  createTrimpot3296FaceTexture,
  createTrimpotCodeTexture,
  createTrimpot3362TopTexture,
  createTrimpotRm065RotorTexture,
  createCrystalTopTexture,
  createWh148BackTexture,
  formatCapLabel
} from "./textures.js";

/* -------------------- 1. RESISTOR AXIAL REALISTA (IEC 60062, faixas 3D PBR) -------------------- */
// Perfil suave em "osso" (dimensões reais: 1/4W = 6.3×2.35 mm; 2W = 12.0×4.4 mm)
function resistorProfileRadius(t, rMid, rEnd) {
  // t ∈ [-1, 1] ao longo do comprimento do corpo
  const a = Math.abs(t);
  if (a >= 0.995) return 0.28; // furo do terminal nas pontas
  // Arredondamento suave das extremidades (calotas)
  if (a > 0.84) {
    const u = (a - 0.84) / 0.16;
    return rEnd * Math.sqrt(Math.max(0.04, 1 - u * u * 0.92));
  }
  // Transição suave entre a cabeça (rEnd) e a cintura cilíndrica (rMid)
  if (a > 0.52) {
    const u = (a - 0.52) / 0.32;
    const s = u * u * (3 - 2 * u); // smoothstep
    return rMid + (rEnd - rMid) * s;
  }
  return rMid;
}

const _bandMatCache = new Map();
function getBandMaterial(band) {
  if (!_bandMatCache.has(band.key)) {
    _bandMatCache.set(
      band.key,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(band.hex),
        metalness: band.metallic ? 0.88 : 0.06,
        roughness: band.metallic ? 0.22 : 0.32
      })
    );
  }
  return _bandMatCache.get(band.key);
}



export function createResistor3D({
  value = "1k",
  type = "carbon", // "carbon" (1/4W bege 4 faixas) | "metal" (1/4W azul 5 faixas) | "power" (2W cinza)
  tolerance = null,
  span = 4, // distância entre furos em passos de 2.54 mm (4× = 10.16 mm padrão 1/4W)
  standing = false // em pé, para furos mais próximos do que o corpo deitado permite
} = {}) {
  const group = new THREE.Group();
  const isPower = type === "power";
  const minSpan = standing ? 1 : isPower ? 6 : 3;
  const halfSpan = (Math.max(minSpan, span) * PITCH) / 2;

  // Dimensões reais em mm (1/4W: 6.3 × 2.35 mm | 2W: 12.0 × 4.4 mm)
  const bodyLen = isPower ? 12.0 : 6.3;
  const rMid = isPower ? 1.88 : 0.98;
  const rEnd = isPower ? 2.20 : 1.18;
  const bodyY = isPower ? 3.2 : 2.0;

  // 1. Corpo cerâmico liso com perfil contínuo de alta resolução (48 pontos)
  const samples = 48;
  const bodyPts = [];
  for (let i = 0; i <= samples; i++) {
    const t = -1 + (2 * i) / samples;
    bodyPts.push(new THREE.Vector2(resistorProfileRadius(t, rMid, rEnd), t * (bodyLen / 2)));
  }
  const bodyGeo = new THREE.LatheGeometry(bodyPts, 36);
  const bodyColor = type === "metal" ? 0x4698c8 : (isPower ? 0x8d9eab : 0xe2bc88);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: type === "metal" ? 0.30 : (isPower ? 0.56 : 0.36),
    metalness: 0.04
  });

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  // Mapeia +Y do Lathe para +X (esquerda = t = -1, direita = t = +1)
  body.rotation.z = -Math.PI / 2;
  body.position.y = bodyY;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2. Faixas de cor IEC 60062 modeladas como anéis 3D conformais (leitura esquerda → direita)
  const bandsCount = type === "metal" ? 5 : 4;
  const tol = tolerance || (type === "metal" ? "1%" : "5%");
  const bandSpecs = computeResistorBandSpecs(value, bandsCount, tol);

  // Posições t ∈ [-1, 1] fiéis a resistores reais:
  // 1ª faixa no ombro esquerdo, dígitos/multiplicador agrupados na cintura, tolerância separada no ombro direito
  const layouts = {
    1: [{ c: 0.0, w: 0.16 }], // 0 Ω (faixa preta única central)
    4: [
      { c: -0.64, w: 0.145 }, // 1º dígito (ombro esquerdo)
      { c: -0.26, w: 0.135 }, // 2º dígito
      { c: 0.06,  w: 0.135 }, // multiplicador
      { c: 0.64,  w: 0.145 }  // tolerância (ombro direito, separada)
    ],
    5: [
      { c: -0.66, w: 0.125 }, // 1º dígito (ombro esquerdo)
      { c: -0.36, w: 0.115 }, // 2º dígito
      { c: -0.10, w: 0.115 }, // 3º dígito
      { c: 0.16,  w: 0.115 }, // multiplicador
      { c: 0.66,  w: 0.125 }  // tolerância (ombro direito, separada)
    ]
  };
  const slots = layouts[bandSpecs.length] || layouts[4];

  bandSpecs.forEach((band, idx) => {
    const slot = slots[idx];
    if (!slot) return;
    const t0 = slot.c - slot.w / 2;
    const t1 = slot.c + slot.w / 2;
    const ringPts = [];
    const ringSegs = 8;
    for (let s = 0; s <= ringSegs; s++) {
      const t = t0 + ((t1 - t0) * s) / ringSegs;
      ringPts.push(new THREE.Vector2(resistorProfileRadius(t, rMid, rEnd) + 0.028, t * (bodyLen / 2)));
    }
    const ring = new THREE.Mesh(new THREE.LatheGeometry(ringPts, 36), getBandMaterial(band));
    ring.rotation.z = -Math.PI / 2;
    ring.position.y = bodyY;
    group.add(ring);
  });

  // 3. Pequenos anéis metálicos (ferrules) na saída dos terminais + pernas dobradas em 90°
  const leadR = isPower ? 0.36 : 0.27;
  for (const side of [-1, 1]) {
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(leadR * 1.45, leadR * 1.65, 0.38, 14),
      matLeadMetal()
    );
    collar.rotation.z = Math.PI / 2;
    collar.position.set(side * (bodyLen / 2 + 0.05), bodyY, 0);
    group.add(collar);
    if (!standing) group.add(buildAxialFormedLead(side, bodyLen / 2, bodyY, side * halfSpan, leadR));
  }

  if (standing) standAxial(group, { span: (halfSpan * 2) / PITCH, bodyHalf: bodyLen / 2, bodyY, radius: leadR });

  const bandNames = bandSpecs.map((b) => b.name).join(" · ");
  group.userData = {
    kind: "resistor",
    package: `axial_${type}`,
    label: `Resistor ${value} (${type === "metal" ? "1% Metálico" : isPower ? "Potência 2W" : "1/4W Carbono"})`,
    colorCode: `${bandNames}${bandSpecs.length > 1 ? ` (±${tol})` : " (0 Ω)"}`,
    bands: bandSpecs,
    pins: [
      { name: "1", x: -halfSpan, z: 0 },
      { name: "2", x: halfSpan, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 2. CAPACITORES (Eletrolítico / Cerâmico / Filme / Tântalo) -------------------- */
export function createCapacitor3D({
  value = "100u",
  variant = "auto", // "auto" | "electrolytic" | "ceramic" | "film" | "tantalum"
  voltage = "25V",
  sleeveColor = null,
  span = null // distância entre furos, em passos; sem ela, a de fábrica
} = {}) {
  const f = parseSpiceValue(value, 1e-6);
  let chosen = variant;
  if (chosen === "auto") {
    if (f >= 1e-6) chosen = "electrolytic";
    else if (f >= 47e-9) chosen = "film";
    else chosen = "ceramic";
  }

  if (chosen === "ceramic") return createCeramicCapacitor3D({ value, span });
  if (chosen === "film") return createFilmCapacitor3D({ value, voltage, color: sleeveColor || "#1f75be", span });
  if (chosen === "tantalum") return createTantalumCapacitor3D({ value, voltage, span });
  return createElectrolyticCapacitor3D({ value, voltage, sleeveColor: sleeveColor || "#1e3a8a", span });
}

function createElectrolyticCapacitor3D({ value = "100u", voltage = "25V", sleeveColor = "#1e3a8a", span = null } = {}) {
  const group = new THREE.Group();
  const f = parseSpiceValue(value, 1e-4);
  // Escala física realista conforme capacitância
  const radius = f >= 470e-6 ? 4.8 : f >= 47e-6 ? 3.8 : 2.9;
  const height = f >= 470e-6 ? 15.0 : f >= 47e-6 ? 11.5 : 8.5;
  const baseLift = 1.25;
  const pinGap = f >= 470e-6 ? PITCH * 2 : PITCH;
  const ventStyle = f >= 47e-6 ? "K" : "cross"; // >= 47 µF usa sulco em K; menores usam cruz +

  // 1) Corpo PVC termoencolhível em LatheGeometry com dobra inferior, sulco de crimpagem e lábio superior
  const crimpY = Math.min(1.65, height * 0.16);
  const profile = [
    new THREE.Vector2(radius * 0.84, 0.0),
    new THREE.Vector2(radius * 0.96, 0.04),
    new THREE.Vector2(radius, 0.28),
    new THREE.Vector2(radius, crimpY - 0.38),
    // Sulco circunferencial de crimpagem da caneca de alumínio
    new THREE.Vector2(radius * 0.945, crimpY - 0.14),
    new THREE.Vector2(radius * 0.935, crimpY),
    new THREE.Vector2(radius * 0.955, crimpY + 0.22),
    new THREE.Vector2(radius, crimpY + 0.45),
    // Corpo reto principal
    new THREE.Vector2(radius, height - 0.45),
    // Lábio superior da manga PVC abraçando a borda do alumínio
    new THREE.Vector2(radius * 0.985, height - 0.14),
    new THREE.Vector2(radius * 0.92, height + 0.05),
    new THREE.Vector2(radius * 0.85, height + 0.05),
    new THREE.Vector2(radius * 0.84, height - 0.08)
  ];
  const sleeveGeo = new THREE.LatheGeometry(profile, 36);
  // Remapeia a coordenada UV vertical (V) pela altura física real Y/height (evita esticamento por índice de vértice)
  const posAttr = sleeveGeo.attributes.position;
  const uvAttr = sleeveGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vNorm = Math.max(0, Math.min(1, posAttr.getY(i) / height));
    uvAttr.setY(i, vNorm);
  }
  uvAttr.needsUpdate = true;

  const tex = createElectrolyticTexture({ value, voltage, sleeveColor });
  const sleeveMat = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: 0.26,
    metalness: 0.10,
    clearcoat: 0.62,
    clearcoatRoughness: 0.22
  });
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.y = baseLift;
  sleeve.castShadow = true;
  sleeve.receiveShadow = true;
  group.add(sleeve);

  // 2) Tampa superior de alumínio escovado com sulco de alívio estampado em K ou Cruz (+)
  const { map: topMap, bumpMap: topBump } = createElectrolyticTopTexture(ventStyle);
  const topAluMat = new THREE.MeshStandardMaterial({
    map: topMap,
    bumpMap: topBump,
    bumpScale: 0.28,
    metalness: 0.88,
    roughness: 0.22
  });
  const topDiscR = radius * 0.86;
  const topDisc = new THREE.Mesh(new THREE.CircleGeometry(topDiscR, 36), topAluMat);
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = baseLift + height - 0.02;
  group.add(topDisc);

  // Anel chanfrado de alumínio logo sob o lábio da manga PVC
  const aluRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.865, 0.12, 10, 36),
    matAluminum()
  );
  aluRim.rotation.x = Math.PI / 2;
  aluRim.position.y = baseLift + height - 0.04;
  group.add(aluRim);

  // 3) Vedação inferior de borracha vulcanizada (rubber bung) + borda crimpada de alumínio
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x17191f,
    roughness: 0.90,
    metalness: 0.02
  });
  const rubberRecessMat = new THREE.MeshStandardMaterial({
    color: 0x0e1014,
    roughness: 0.94,
    metalness: 0.0
  });

  // Borda metálica enrolada da caneca na base (visível dentro da dobra inferior do PVC)
  const botAluRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.84, 0.13, 10, 32),
    matAluminum()
  );
  botAluRim.rotation.x = Math.PI / 2;
  botAluRim.position.y = baseLift + 0.02;
  group.add(botAluRim);

  // Tampão principal de borracha preta levemente rebaixado
  const bungR = radius * 0.82;
  const bung = new THREE.Mesh(new THREE.CylinderGeometry(bungR, bungR, 0.45, 32), rubberMat);
  bung.position.y = baseLift + 0.14;
  group.add(bung);

  // Canal/ranhura moldada central da borracha de vedação (entre os dois terminais)
  const bungGroove = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.14, bungR * 1.48),
    rubberRecessMat
  );
  bungGroove.position.set(0, baseLift - 0.05, 0);
  group.add(bungGroove);

  // Ilhoses/colares de borracha moldados abraçando a saída de cada terminal
  const px = pinGap / 2;
  for (const sx of [-1, 1]) {
    const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.50, 0.32, 16), rubberMat);
    grommet.position.set(sx * px, baseLift - 0.12, 0);
    group.add(grommet);
  }

  // 4) Pinos radiais (+ à esquerda mais comprido, − à direita mais curto)
  let half = px;
  if (opensLegs(span, px * 2)) {
    half = openLegs(group, { span, exitX: px, top: baseLift + 0.15, base: baseLift, a: 0.5, h: 0.9, radius: 0.28, depths: [4.5, 4.0] });
  } else {
    group.add(buildStraightPin(-px, 0, baseLift + 0.15, 4.5, 0.28)); // Ânodo (+)
    group.add(buildStraightPin(px, 0, baseLift + 0.15, 4.0, 0.28));  // Cátodo (−)
  }

  group.userData = {
    kind: "capacitor",
    package: "electrolytic_radial",
    label: `Capacitor Eletrolítico ${formatCapLabel(value)} ${voltage}`,
    pins: [
      { name: "1", x: -half, z: 0 },
      { name: "2", x: half, z: 0 }
    ]
  };
  return group;
}

function createCeramicCapacitor3D({ value = "100n", span = null } = {}) {
  const group = new THREE.Group();
  const f = parseSpiceValue(value, 1e-7);
  // Diâmetro realista conforme capacitância (100nF ≈ 6.2 mm; 22pF ≈ 5.3 mm)
  const r = f >= 47e-9 ? 3.1 : 2.65;
  const scaleZ = 0.46; // lente biconvexa levemente abaulada com bordas suaves
  const discY = 7.4;   // altura elevada permitindo ver o perfil alongado e levemente aberto das pernas

  // Resina cerâmica terracota/caramelo queimado (fiel à foto de referência) com brilho acetinado
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: 0xb96836,
    roughness: 0.34,
    metalness: 0.03,
    clearcoat: 0.46,
    clearcoatRoughness: 0.28
  });

  // 1) Corpo em disco lenticular orgânico (suavemente ovalado na vertical como na resina mergulhada)
  const discGeo = new THREE.SphereGeometry(r, 36, 24);
  discGeo.scale(1.0, 1.03, scaleZ);
  const disc = new THREE.Mesh(discGeo, ceramicMat);
  disc.position.y = discY;
  disc.castShadow = true;
  disc.receiveShadow = true;
  group.add(disc);

  // 2) Serigrafia conformal ("220" / "104" / "103") projetada rente à curvatura frontal da lente
  const labelTex = createCeramicCapTexture(value, null);
  const labelGeo = new THREE.CircleGeometry(r * 0.86, 32);
  const posAttr = labelGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const ly = posAttr.getY(i);
    const ny = ly / 1.03;
    const lz = Math.sqrt(Math.max(0, r * r - lx * lx - ny * ny)) * scaleZ + 0.035;
    posAttr.setZ(i, lz);
  }
  labelGeo.computeVertexNormals();
  const labelMesh = new THREE.Mesh(
    labelGeo,
    new THREE.MeshStandardMaterial({
      map: labelTex,
      transparent: true,
      roughness: 0.48,
      depthWrite: false
    })
  );
  labelMesh.position.y = discY;
  group.add(labelMesh);

  // 3) Meniscos cônicos côncavos de resina escorrida ("dipped epoxy boots") fundidos à base do disco
  const px = PITCH / 2; // ±1.27 mm na protoboard (passo total 2.54 mm)
  const bootTopY = discY - r * 0.72;
  const bootBotY = discY - r * 1.24;
  const bootLen = bootTopY - bootBotY;
  const bootProfile = [
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.27, bootLen * 0.22),
    new THREE.Vector2(0.35, bootLen * 0.50),
    new THREE.Vector2(0.52, bootLen * 0.78),
    new THREE.Vector2(0.82, bootLen)
  ];
  const bootGeo = new THREE.LatheGeometry(bootProfile, 18);

  const leadMat = matLeadMetal();
  const leadR = 0.21;
  const open = opensLegs(span, px * 2);
  for (const side of [-1, 1]) {
    const xTop = side * 0.88;
    const xBoot = side * 0.95;

    // Menisco orgânico de resina na saída de cada terminal
    const boot = new THREE.Mesh(bootGeo, ceramicMat);
    boot.position.set(xBoot, bootBotY, 0);
    boot.rotation.z = side * 0.06;
    boot.castShadow = true;
    group.add(boot);
    if (open) continue;

    // 4) Pernas radiais finas estanhadas saindo levemente abertas em "A" até o passo de 2.54 mm em y = 0
    const leadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xTop, bootTopY - 0.2, 0),
      new THREE.Vector3(xBoot, bootBotY, 0),
      new THREE.Vector3(side * (0.95 + (px - 0.95) * 0.5), bootBotY * 0.5, 0),
      new THREE.Vector3(side * px, 0.15, 0),
      new THREE.Vector3(side * px, -0.45, 0),
      new THREE.Vector3(side * px, -2.6, 0)
    ]);
    const lead = new THREE.Mesh(new THREE.TubeGeometry(leadCurve, 28, leadR, 12, false), leadMat);
    lead.castShadow = true;
    group.add(lead);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(leadR, 10, 8), leadMat);
    tip.position.set(side * px, -2.6, 0);
    group.add(tip);
  }
  const half = open ? openLegs(group, { span, exitX: 0.95, top: bootTopY - 0.2, base: bootBotY, a: 0.3, h: 1.2, radius: leadR }) : px;

  group.userData = {
    kind: "capacitor",
    package: "ceramic_disc",
    label: `Capacitor Cerâmico ${formatCapLabel(value)}`,
    pins: [
      { name: "1", x: -half, z: 0 },
      { name: "2", x: half, z: 0 }
    ]
  };
  return group;
}

function createFilmCapacitor3D({ value = "470n", voltage = "63V", color = "#1f75be", span = null } = {}) {
  const group = new THREE.Group();
  const f = parseSpiceValue(value, 4.7e-7);
  // Escala física realista de caixa MKT/MKP (EPCOS B32529 passo 5 mm)
  const w = f >= 1e-6 ? 7.6 : 7.2;
  const h = f >= 1e-6 ? 7.0 : 6.4;
  const d = f >= 1e-6 ? 3.9 : 3.5;
  const baseY = 1.6;
  const wallT = 0.42;
  const cavityH = 0.72;

  const boxCol = new THREE.Color(color);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: boxCol,
    roughness: 0.36,
    metalness: 0.03,
    clearcoat: 0.16,
    clearcoatRoughness: 0.38
  });
  const epoxyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f141d,
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22
  });

  // 1) Corpo superior em caixa PBT com arestas suavemente chanfradas/arredondadas
  const b = 0.24;
  const innerW = w - 2 * b;
  const upperH = h - cavityH - 2 * b;
  const hw = innerW / 2;
  const r = 0.26;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, 0);
  shape.lineTo(hw - r, 0);
  shape.quadraticCurveTo(hw, 0, hw, r);
  shape.lineTo(hw, upperH - r);
  shape.quadraticCurveTo(hw, upperH, hw - r, upperH);
  shape.lineTo(-hw + r, upperH);
  shape.quadraticCurveTo(-hw, upperH, -hw, upperH - r);
  shape.lineTo(-hw, r);
  shape.quadraticCurveTo(-hw, 0, -hw + r, 0);

  const shellGeo = new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * b,
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 3,
    curveSegments: 6
  });
  shellGeo.translate(0, baseY + cavityH + b, -(d - 2 * b) / 2);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // 2) Borda inferior vazada (paredes finas PBT) envolvendo a cavidade de resina epóxi escura
  const skirtY = baseY + cavityH / 2 + 0.06;
  const skirtH = cavityH + 0.12;
  // Paredes esquerda e direita
  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, skirtH, d - 0.16), shellMat);
    sideWall.position.set(sx * (w / 2 - wallT / 2), skirtY, 0);
    sideWall.castShadow = true;
    group.add(sideWall);
  }
  // Paredes frontal e traseira com pequeno recorte central característico na saia
  const segW = (w - 2 * wallT) * 0.30;
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(segW, skirtH, wallT), shellMat);
      lip.position.set(sx * (w / 2 - wallT - segW / 2), skirtY, sz * (d / 2 - wallT / 2));
      group.add(lip);
    }
    const midLip = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * wallT - 2 * segW + 0.1, skirtH * 0.55, wallT), shellMat);
    midLip.position.set(0, baseY + cavityH - skirtH * 0.25, sz * (d / 2 - wallT / 2));
    group.add(midLip);
  }

  // 4 pezinhos de apoio (standoffs) moldados nos cantos inferiores junto à saída dos terminais
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.58), shellMat);
      foot.position.set(sx * (w / 2 - 0.62), baseY - 0.16, sz * (d / 2 - 0.38));
      group.add(foot);
    }
  }

  // Resina epóxi escura de encapsulamento rebaixada dentro da cavidade inferior
  const epoxy = new THREE.Mesh(
    new THREE.BoxGeometry(w - 2 * wallT + 0.06, 0.55, d - 2 * wallT + 0.06),
    epoxyMat
  );
  epoxy.position.set(0, baseY + cavityH - 0.12, 0);
  group.add(epoxy);

  // 3) Gravação sutil rente à face frontal (+Z) sem borda de adesivo
  const lum = 0.299 * boxCol.r + 0.587 * boxCol.g + 0.114 * boxCol.b;
  const markTex = createFilmCapMarkTexture(formatCapLabel(value), voltage, lum < 0.55);
  const markMat = new THREE.MeshStandardMaterial({
    map: markTex,
    transparent: true,
    roughness: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });
  const markPlane = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.1, h - cavityH - 1.1), markMat);
  markPlane.position.set(0, baseY + cavityH + (h - cavityH) / 2, d / 2 + 0.015);
  group.add(markPlane);

  // 4) Pernas radiais estanhadas saindo diretamente da resina epóxi escura (passo 5.08 mm)
  const px = PITCH; // ±2.54 mm (2 furos na protoboard)
  const leadMat = matLeadMetal();
  const leadTop = baseY + cavityH - 0.15;
  const leadBot = -2.6;
  const leadLen = leadTop - leadBot;
  const open = opensLegs(span, px * 2);
  const half = open ? openLegs(group, { span, exitX: px, top: leadTop, base: baseY, a: 0.5, h: 0.9, radius: 0.24 }) : px;
  for (const sx of open ? [] : [-1, 1]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, leadLen, 14), leadMat);
    pin.position.set(sx * px, leadBot + leadLen / 2, 0);
    pin.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), leadMat);
    tip.position.set(sx * px, leadBot, 0);
    group.add(pin, tip);
  }

  group.userData = {
    kind: "capacitor",
    package: "film_box",
    label: `Capacitor Filme ${formatCapLabel(value)} ${voltage}`,
    pins: [
      { name: "1", x: -half, z: 0 },
      { name: "2", x: half, z: 0 }
    ]
  };
  return group;
}

function createTantalumCapacitor3D({ value = "10u", voltage = "16V", span = null } = {}) {
  const group = new THREE.Group();
  const bodyHex = "#e59a16"; // amarelo-âmbar clássico de tântalo radial (KEMET T350 / CA42)
  const baseY = 2.0;
  const bodyH = 5.6;
  const rMax = 2.28;

  // Perfil em gota (dipped teardrop): base mais cheia nos ombros e topo suavemente afilado
  const profile = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = base, 1 = topo
    let r;
    if (t < 0.14) {
      // Arredondamento inferior
      const u = t / 0.14;
      r = rMax * 0.94 * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
    } else if (t < 0.68) {
      // Corpo principal: levemente mais largo na parte inferior, afinando rumo ao topo
      const u = (t - 0.14) / 0.54;
      r = rMax * (0.94 + 0.06 * Math.sin(u * Math.PI * 0.6) - 0.16 * u * u);
    } else {
      // Cúpula superior arredondada (continuidade exata C0 com o ombro)
      const u = (t - 0.68) / 0.32;
      const rShoulder = rMax * (0.94 + 0.06 * Math.sin(Math.PI * 0.6) - 0.16);
      r = rShoulder * Math.sqrt(Math.max(0, 1 - u * u));
    }
    profile.push(new THREE.Vector2(Math.max(0, r), t * bodyH));
  }

  const dropGeo = new THREE.LatheGeometry(profile, 36);
  dropGeo.rotateY(Math.PI); // posiciona u = 0.5 exatamente na face frontal (+Z)
  dropGeo.scale(1.0, 1.0, 0.76); // leve achatamento frontal típico de tântalo radial

  // Material de resina epóxi brilhante com serigrafia impressa rente ao corpo (sem caixa 3D)
  const tex = createTantalumCapTexture(value, voltage, bodyHex);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18
  });
  const drop = new THREE.Mesh(dropGeo, bodyMat);
  drop.position.y = baseY;
  drop.castShadow = true;
  drop.receiveShadow = true;
  group.add(drop);

  // Pequenos "pezinhos" (meniscos) de resina epóxi escorrida envolvendo a saída dos 2 terminais
  const bootMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyHex),
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18
  });
  const px = PITCH / 2; // 1.27 mm (passo total 2.54 mm)
  for (const side of [-1, 1]) {
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.40, 1.15, 16), bootMat);
    boot.position.set(side * px, baseY - 0.15, 0);
    boot.castShadow = true;
    group.add(boot);
  }

  // Terminais radiais finos (Ânodo '+' à esquerda ligeiramente mais comprido)
  let half = px;
  if (opensLegs(span, px * 2)) {
    half = openLegs(group, { span, exitX: px, top: baseY - 0.55, base: baseY, a: 1.03, h: 0.9, radius: 0.22, depths: [4.5, 4.0] });
  } else {
    group.add(buildStraightPin(-px, 0, baseY - 0.55, 4.5, 0.22)); // Ânodo (+)
    group.add(buildStraightPin(px, 0, baseY - 0.55, 4.0, 0.22));  // Cátodo (−)
  }

  group.userData = {
    kind: "capacitor",
    package: "tantalum_dip",
    label: `Capacitor Tântalo ${formatCapLabel(value)} ${voltage}`,
    pins: [
      { name: "+", x: -half, z: 0 },
      { name: "-", x: half, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 3. INDUTORES (Toroide de Cobre / Axial IEC 60062) -------------------- */
function inductorAxialProfileRadius(t, rMid, rEnd) {
  // Perfil real de indutor axial encapsulado em epóxi (EC24 / 0410): mais encorpado que resistor 1/4W,
  // ombros arredondados suaves sobre a bobina interna e leve afunilamento nas pontas
  const u = Math.abs(t); // 0 = centro, 1 = ponta
  if (u >= 0.84) {
    const w = (u - 0.84) / 0.16;
    return rEnd * Math.sqrt(Math.max(0, 1 - w * w * 0.90));
  }
  const bulge = Math.exp(-Math.pow((u - 0.68) / 0.24, 2));
  return rMid + (rEnd - rMid) * bulge;
}

function formatIndLabel(value = "10u") {
  const h = parseSpiceValue(value, 10e-6);
  if (h >= 1) return `${+(h).toPrecision(3)} H`;
  if (h >= 1e-3) return `${+(h * 1e3).toPrecision(3)} mH`;
  if (h >= 1e-6) return `${+(h * 1e6).toPrecision(3)} µH`;
  return `${+(h * 1e9).toPrecision(3)} nH`;
}

export function createInductor3D({ value = "100u", variant = "toroid", span = 4, standing = false, tolerance = "10%" } = {}) {
  if (variant === "axial") {
    const group = new THREE.Group();
    const hVal = parseSpiceValue(value, 10e-6);
    const isLarge = hVal >= 100e-6; // >= 100 µH usa corpo 0410 um pouco mais encorpado
    const bodyLen = isLarge ? 8.2 : 7.2;
    const rMid = isLarge ? 1.62 : 1.42;
    const rEnd = isLarge ? 1.72 : 1.52;
    const halfSpan = (Math.max(span, standing ? 1 : isLarge ? 5 : 4) * PITCH) / 2;
    const bodyY = rEnd + 1.15;

    // 1. Corpo de resina epóxi verde-menta/esmeralda clássico de choque RF axial (EC24 / AL0307)
    const profile = [];
    const segs = 44;
    for (let i = 0; i <= segs; i++) {
      const t = -1 + (2 * i) / segs;
      profile.push(new THREE.Vector2(inductorAxialProfileRadius(t, rMid, rEnd), t * (bodyLen / 2)));
    }
    const bodyGeo = new THREE.LatheGeometry(profile, 36);
    bodyGeo.rotateZ(-Math.PI / 2);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b9a72, // verde-esmeralda suave clássico de indutores axiais
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.52,
      clearcoatRoughness: 0.22
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = bodyY;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 2. 4 Faixas de cor 3D conformais IEC 60062 (em µH) com shader metálico real para Ouro/Prata
    const bandSpecs = computeInductorBandSpecs(value, tolerance);
    const slots = [
      [-0.64, -0.49], // 1º dígito
      [-0.36, -0.22], // 2º dígito
      [-0.08,  0.06], // multiplicador (µH)
      [ 0.42,  0.56]  // tolerância (prata ±10% / ouro ±5%)
    ];
    bandSpecs.forEach((band, idx) => {
      const [t0, t1] = slots[idx];
      const ringPts = [];
      const ringSegs = 8;
      for (let s = 0; s <= ringSegs; s++) {
        const t = t0 + ((t1 - t0) * s) / ringSegs;
        ringPts.push(new THREE.Vector2(inductorAxialProfileRadius(t, rMid, rEnd) + 0.028, t * (bodyLen / 2)));
      }
      const ring = new THREE.Mesh(new THREE.LatheGeometry(ringPts, 36), getBandMaterial(band));
      ring.rotation.z = -Math.PI / 2;
      ring.position.y = bodyY;
      group.add(ring);
    });

    // 3. Pequenos cones de resina na saída dos terminais + pernas dobradas em 90°
    const leadR = 0.27;
    for (const side of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(leadR * 1.45, leadR * 2.1, 0.55, 14), bodyMat);
      cone.rotation.z = side * (Math.PI / 2);
      cone.position.set(side * (bodyLen / 2 + 0.14), bodyY, 0);
      group.add(cone);
      if (!standing) group.add(buildAxialFormedLead(side, bodyLen / 2 + 0.2, bodyY, side * halfSpan, leadR));
    }
    if (standing) standAxial(group, { span: (halfSpan * 2) / PITCH, bodyHalf: bodyLen / 2 + 0.2, bodyY, radius: leadR });

    const bandNames = bandSpecs.map((b) => b.name).join(" · ");
    group.userData = {
      kind: "inductor",
      package: "inductor_axial",
      label: `Indutor Axial ${formatIndLabel(value)}`,
      colorCode: `${bandNames} (±${tolerance})`,
      bands: bandSpecs,
      pins: [
        { name: "1", x: -halfSpan, z: 0 },
        { name: "2", x: halfSpan, z: 0 }
      ]
    };
    return group;
  }

  const group = new THREE.Group();
  const R = 4.2, rTube = 1.55, wireR = 0.27;
  const rCoil = rTube + wireR * 0.96;
  const centerY = R + rCoil + 0.9;

  // Núcleo toroidal de ferrite escuro (suave)
  const core = new THREE.Mesh(new THREE.TorusGeometry(R, rTube, 24, 48), matDarkIron());
  core.position.y = centerY;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Hélice toroidal contínua de fio de cobre esmaltado (100% perpendicular ao núcleo em toda a volta)
  const turns = 22;
  const gap = 0.42; // abertura simétrica na base para saída dos dois terminais
  const aStart = -Math.PI / 2 + gap;
  const aEnd = (3 * Math.PI) / 2 - gap;
  const steps = turns * 14;
  const px = PITCH; // ±2.54 mm (2 passos de protoboard)

  const helixPts = [
    new THREE.Vector3(px, 0.2, 0),
    new THREE.Vector3(px, 1.0, 0)
  ];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const theta = aStart + u * (aEnd - aStart);
    const phi = u * turns * Math.PI * 2;
    const rho = R + rCoil * Math.cos(phi);
    helixPts.push(
      new THREE.Vector3(
        rho * Math.cos(theta),
        centerY + rho * Math.sin(theta),
        rCoil * Math.sin(phi)
      )
    );
  }
  helixPts.push(
    new THREE.Vector3(-px, 1.0, 0),
    new THREE.Vector3(-px, 0.2, 0)
  );

  const wireMat = matCopper();
  const coilCurve = new THREE.CatmullRomCurve3(helixPts, false, "centripetal", 0.15);
  const coilMesh = new THREE.Mesh(
    new THREE.TubeGeometry(coilCurve, steps * 2, wireR, 8, false),
    wireMat
  );
  coilMesh.castShadow = true;
  group.add(coilMesh);

  // Pontas estanhadas (prateadas) entrando nos furos da protoboard
  group.add(buildStraightPin(-px, 0, 0.35, 4.2, wireR * 1.04));
  group.add(buildStraightPin(px, 0, 0.35, 4.2, wireR * 1.04));

  group.userData = {
    kind: "inductor",
    package: "toroid_vertical",
    label: `Indutor Toroidal ${value}`,
    pins: [
      { name: "1", x: -px, z: 0 },
      { name: "2", x: px, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 4. TRANSFORMADORES (EE16 / EE13 / UU Choke / EE8.3 / EI-14 / Encapsulado / EI-28 / Toroidal) -------------------- */
export function createTransformer3D({ label = "TRAFO 1:1", variant = "ee_ferrite" } = {}) {
  if (variant === "ee13_vertical") return createTransformerEE13Vertical3D({ label });
  if (variant === "uu_choke") return createTransformerUUChoke3D({ label });
  if (variant === "ee83_pulse") return createTransformerEE83Pulse3D({ label });
  if (variant === "ei14_audio") return createTransformerEI14Audio3D({ label });
  if (variant === "potted_blue") return createTransformerPottedBlue3D({ label });
  if (variant === "ei_laminated") return createTransformerEILaminated3D({ label });
  if (variant === "toroid") return createTransformerToroid3D({ label });
  return createTransformerEEFerrite3D({ label });
}

/* 4a. Transformador Chaveado EE16/EE19 Ferrite com Fita Amarela Mylar (fiel à foto) */
function createTransformerEEFerrite3D({ label = "EE16 SMPS" } = {}) {
  const group = new THREE.Group();
  const baseY = 1.6;
  const coreW = 16.4, coreH = 15.2, coreD = 8.4;
  const legW = 2.6, barH = 2.6;

  const ferriteMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.62,
    metalness: 0.28
  });
  const bobbinMat = matMattePlastic(0x14171d);
  const tapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4e85c, // amarelo-limão/Mylar clássico de transformador chaveado
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.58,
    clearcoatRoughness: 0.20
  });
  const copperMat = matCopper();
  const leadMat = matLeadMetal();

  // 1) Núcleo EE de ferrite escuro com janelas laterais abertas expondo o enrolamento
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), ferriteMat);
  topBar.position.y = baseY + coreH - barH / 2;
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), ferriteMat);
  botBar.position.y = baseY + barH / 2;
  for (const sx of [-1, 1]) {
    const sideLeg = new THREE.Mesh(new THREE.BoxGeometry(legW, coreH - 2 * barH, coreD), ferriteMat);
    sideLeg.position.set(sx * (coreW / 2 - legW / 2), baseY + coreH / 2, 0);
    sideLeg.castShadow = true;
    group.add(sideLeg);
  }
  topBar.castShadow = true;
  botBar.castShadow = true;
  group.add(topBar, botBar);

  // 2) Enrolamento interno arredondado envolto em fita amarela Mylar
  const coilW = coreW - 2 * legW - 0.8;
  const coilH = coreH - 2 * barH - 0.8;
  const coilD = coreD + 3.4;
  const coilGeo = new THREE.CylinderGeometry(coilW * 0.52, coilW * 0.52, coilH, 24);
  coilGeo.scale(1.0, 1.0, coilD / (coilW * 1.04));
  const coil = new THREE.Mesh(coilGeo, tapeMat);
  coil.position.y = baseY + coreH / 2;
  coil.castShadow = true;
  group.add(coil);

  // 3) Faixa externa de fita amarela Mylar envolvendo o perímetro do núcleo EE (topo, laterais e fundo)
  const bandD = coreD - 0.5;
  const bandT = 0.22;
  const outerTop = new THREE.Mesh(new THREE.BoxGeometry(coreW + bandT * 2, bandT, bandD), tapeMat);
  outerTop.position.y = baseY + coreH + bandT / 2;
  const outerBot = new THREE.Mesh(new THREE.BoxGeometry(coreW + bandT * 2, bandT, bandD), tapeMat);
  outerBot.position.y = baseY - bandT / 2;
  for (const sx of [-1, 1]) {
    const outerSide = new THREE.Mesh(new THREE.BoxGeometry(bandT, coreH + bandT * 2, bandD), tapeMat);
    outerSide.position.set(sx * (coreW / 2 + bandT / 2), baseY + coreH / 2, 0);
    group.add(outerSide);
  }
  group.add(outerTop, outerBot);

  // 4) Flanges pretas do carretel (topo e base) + réguas ranhuradas porta-pinos nos 2 lados
  const flangeTop = new THREE.Mesh(new THREE.BoxGeometry(coilW + 1.2, 0.85, coilD + 1.0), bobbinMat);
  flangeTop.position.y = baseY + coreH - barH - 0.2;
  const flangeBot = new THREE.Mesh(new THREE.BoxGeometry(coilW + 1.2, 1.4, coilD + 1.4), bobbinMat);
  flangeBot.position.y = baseY + barH + 0.35;
  group.add(flangeTop, flangeBot);

  const railZ = PITCH * 2.5; // ±6.35 mm (5 furos entre fileiras de pinos)
  for (const sz of [-1, 1]) {
    // Barra porta-pinos preta com divisórias moldadas entre terminais
    const rail = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.5, 2.4), bobbinMat);
    rail.position.set(0, baseY + 0.65, sz * railZ);
    rail.castShadow = true;
    group.add(rail);
    for (let k = -2; k <= 2; k++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.7, 2.7), bobbinMat);
      rib.position.set(k * PITCH, baseY + 0.65, sz * railZ);
      group.add(rib);
    }
  }

  // 5) Pinos estanhados com gota de solda e fiozinho de cobre enrolado na base (igual à foto!)
  const pinXs = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
  const pins = [
    { name: "p1", x: pinXs[0], z: -railZ },
    { name: "p2", x: pinXs[3], z: -railZ },
    { name: "s1", x: pinXs[0], z: railZ },
    { name: "s2", x: pinXs[3], z: railZ }
  ];
  for (const sz of [-1, 1]) {
    for (const px of pinXs) {
      group.add(buildStraightPin(px, sz * railZ, baseY + 0.2, 4.4, 0.30));
      // Gotinha de solda + fio de cobre esmaltado saindo do carretel até o pino
      const solder = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), leadMat);
      solder.position.set(px, baseY - 0.35, sz * railZ);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.6, 8), copperMat);
      wire.rotation.x = sz * 0.55;
      wire.position.set(px, baseY + 0.2, sz * (railZ - 0.65));
      group.add(solder, wire);
    }
  }

  group.userData = {
    kind: "transformer",
    package: "ee16_ferrite",
    label: `Transformador Ferrite ${label}`,
    pins
  };
  return group;
}

/* 4b. Transformador EI Laminado 60 Hz de Potência PCB (220V -> 12V, fita azul + carretel creme) */
function createTransformerEILaminated3D({ label = "EI-28 12V" } = {}) {
  const group = new THREE.Group();
  const baseY = 2.0;
  const w = 22.0, h = 15.8, d = 16.5;

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.42,
    metalness: 0.78
  });
  const creamMat = matMattePlastic(0xf3efe2);
  const blueTapeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3a9a,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.48
  });
  const yellowTapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    roughness: 0.26,
    clearcoat: 0.50
  });

  // 1) Núcleo de aço-silício laminado (bloco metálico com ranhuras sutis de laminação no topo)
  const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steelMat);
  core.position.y = baseY + h / 2;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Faixa de fita isolante azul envolvendo as 4 faces laterais do núcleo laminado
  const wrapH = h - 1.2;
  const wrap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, wrapH, d + 0.3), blueTapeMat);
  wrap.position.y = baseY + h / 2;
  group.add(wrap);

  // Etiqueta técnica branca na face frontal (+Z)
  const lblTex = createTransformerLabelTexture("TYPE: EI-28", "IP: 220V 60Hz", "OP: 12V 2.5VA");
  const lblMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 3.6, wrapH - 3.2),
    new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.45 })
  );
  lblMesh.position.set(0, baseY + h / 2, d / 2 + 0.22);
  group.add(lblMesh);

  // 2) Carretel de nylon creme de 2 câmaras (primário amarelo + secundário azul) sobressaindo no topo
  const bW = 12.4, bD = 12.8;
  for (const dz of [-bD / 2, 0, bD / 2]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(bW, 4.4, 1.0), creamMat);
    wall.position.set(0, baseY + h + 1.6, dz);
    wall.castShadow = true;
    group.add(wall);
  }
  const primCoil = new THREE.Mesh(new THREE.BoxGeometry(bW - 0.8, 3.6, bD / 2 - 1.1), yellowTapeMat);
  primCoil.position.set(0, baseY + h + 1.5, -bD / 4);
  const secCoil = new THREE.Mesh(new THREE.BoxGeometry(bW - 0.8, 3.6, bD / 2 - 1.1), blueTapeMat);
  secCoil.position.set(0, baseY + h + 1.5, bD / 4);
  group.add(primCoil, secCoil);

  // 3) Blocos inferiores de nylon creme porta-pinos + 4 pinos metálicos PCB
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, d - 2.0), creamMat);
    foot.position.set(sx * (PITCH * 3), baseY - 0.8, 0);
    foot.castShadow = true;
    group.add(foot);
  }

  const px = PITCH * 3; // ±7.62 mm
  const pz = PITCH * 2; // ±5.08 mm
  const pins = [
    { name: "p1", x: -px, z: -pz },
    { name: "p2", x: -px, z: pz },
    { name: "s1", x: px, z: -pz },
    { name: "s2", x: px, z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY - 1.6, 4.4, 0.34));

  group.userData = {
    kind: "transformer",
    package: "ei_laminated",
    label: `Transformador EI Laminado ${label}`,
    pins
  };
  return group;
}

/* 4c. Transformador Toroidal de Potência (enrolamento de cobre + filme Mylar + chicote de fios) */
function createTransformerToroid3D({ label = "TOROID 15VA" } = {}) {
  const group = new THREE.Group();
  const R = 10.2, rTube = 4.6;
  const centerY = rTube + 0.8;

  // 1) Corpo toroidal interno de cobre esmaltado (transparecendo nas curvas sob o filme)
  const copperCore = new THREE.Mesh(new THREE.TorusGeometry(R, rTube * 0.94, 24, 48), matCopper());
  copperCore.rotation.x = Math.PI / 2;
  copperCore.position.y = centerY;
  group.add(copperCore);

  // 2) Envoltório translúcido de filme Mylar/PVC brilhante (característico dos toroidais reais)
  const wrapMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.08,
    transmission: 0.55,
    transparent: true,
    opacity: 0.68,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12
  });
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(R, rTube, 28, 56), wrapMat);
  wrap.rotation.x = Math.PI / 2;
  wrap.position.y = centerY;
  wrap.castShadow = true;
  wrap.receiveShadow = true;
  group.add(wrap);

  // 3) Faixa lateral com etiqueta técnica curva ao redor do cilindro externo
  const lblTex = createTransformerLabelTexture("TOROID 15VA", "IN: 220V 60Hz", "OUT: 12V + 12V");
  const lblGeo = new THREE.CylinderGeometry(R + rTube + 0.08, R + rTube + 0.08, rTube * 1.15, 36, 1, true, -0.75, 1.5);
  const lblMesh = new THREE.Mesh(lblGeo, new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.35 }));
  lblMesh.position.y = centerY;
  group.add(lblMesh);

  // 4) Prato metálico/borracha de fixação central + porca sextavada
  const washer = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.66, 0.8, 28), matMattePlastic(0x18181b));
  washer.position.y = centerY + rTube * 0.72;
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.6, 6), matAluminum());
  nut.position.y = centerY + rTube * 0.86;
  const rubberBase = new THREE.Mesh(new THREE.CylinderGeometry(R + rTube * 0.6, R + rTube * 0.6, 0.7, 32), matMattePlastic(0x111827));
  rubberBase.position.y = 0.35;
  group.add(washer, nut, rubberBase);

  // 5) Chicote de 4 fios coloridos (Primário vermelho/preto; Secundário azul/amarelo) descendo aos pinos
  const px = PITCH * 5; // ±12.7 mm
  const pz = PITCH * 2; // ±5.08 mm
  const pinDefs = [
    { name: "p1", x: -px, z: -pz, color: "#dc2626" },
    { name: "p2", x: -px, z: pz,  color: "#1e293b" },
    { name: "s1", x: px,  z: -pz, color: "#2563eb" },
    { name: "s2", x: px,  z: pz,  color: "#eab308" }
  ];
  for (const p of pinDefs) {
    const sx = Math.sign(p.x);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * (R + rTube * 0.7), centerY, p.z * 0.35),
      new THREE.Vector3(sx * (R + rTube + 1.8), centerY * 0.85, p.z * 0.8),
      new THREE.Vector3(p.x, 3.2, p.z),
      new THREE.Vector3(p.x, 0.6, p.z)
    ]);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.55, 8, false), matWireInsulation(p.color));
    wire.castShadow = true;
    group.add(wire);
    group.add(buildStraightPin(p.x, p.z, 0.8, 3.8, 0.28));
  }

  group.userData = {
    kind: "transformer",
    package: "toroid_power",
    label: `Transformador Toroidal ${label}`,
    pins: pinDefs.map(({ name, x, z }) => ({ name, x, z }))
  };
  return group;
}

/* 4d. Transformador Ferrite Vertical EE13 (CHIPSEN EE13-105-12814 — fita amarela vertical + etiqueta prateada) */
function createTransformerEE13Vertical3D({ label = "EE13-105" } = {}) {
  const group = new THREE.Group();
  const baseY = 1.6;
  const coreW = 13.0, coreH = 11.4, coreD = 6.6;
  const legW = 2.2, barH = 2.1;

  const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.58, metalness: 0.28 });
  const bobbinMat = matMattePlastic(0x14171d);
  const tapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6db4e,
    roughness: 0.26,
    metalness: 0.02,
    clearcoat: 0.54,
    clearcoatRoughness: 0.22
  });

  // 1) Núcleo EE13 vertical com aberturas frontais/traseiras expondo o enrolamento amarelo
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), ferriteMat);
  topBar.position.y = baseY + coreH - barH / 2;
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), ferriteMat);
  botBar.position.y = baseY + barH / 2;
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(legW, coreH - 2 * barH, coreD), ferriteMat);
    leg.position.set(sx * (coreW / 2 - legW / 2), baseY + coreH / 2, 0);
    leg.castShadow = true;
    group.add(leg);
  }
  topBar.castShadow = true;
  botBar.castShadow = true;
  group.add(topBar, botBar);

  // 2) Enrolamento interno abaulado envolto em fita amarela Mylar
  const coilW = coreW - 2 * legW - 0.6;
  const coilH = coreH - 2 * barH - 0.4;
  const coilD = coreD + 4.4;
  const coilGeo = new THREE.CylinderGeometry(coilW * 0.50, coilW * 0.50, coilH, 24);
  coilGeo.scale(1.0, 1.0, coilD / (coilW * 1.0));
  const coil = new THREE.Mesh(coilGeo, tapeMat);
  coil.position.y = baseY + coreH / 2;
  coil.castShadow = true;
  group.add(coil);

  // 3) Faixa externa vertical de fita amarela abraçando o núcleo EE13 + etiqueta prateada no topo
  const bandD = coreD - 0.35;
  const bandT = 0.24;
  const outerTop = new THREE.Mesh(new THREE.BoxGeometry(coreW + bandT * 2, bandT, bandD), tapeMat);
  outerTop.position.y = baseY + coreH + bandT / 2;
  const outerBot = new THREE.Mesh(new THREE.BoxGeometry(coreW + bandT * 2, bandT, bandD), tapeMat);
  outerBot.position.y = baseY - bandT / 2;
  for (const sx of [-1, 1]) {
    const outerSide = new THREE.Mesh(new THREE.BoxGeometry(bandT, coreH + bandT * 2, bandD), tapeMat);
    outerSide.position.set(sx * (coreW / 2 + bandT / 2), baseY + coreH / 2, 0);
    group.add(outerSide);
  }
  group.add(outerTop, outerBot);

  const labelTex = createTransformerSilverLabelTexture("CHIPSEN", "EE13-105-12814");
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(coreW - 1.2, bandD - 1.0),
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.36, metalness: 0.22 })
  );
  labelPlane.rotation.x = -Math.PI / 2;
  labelPlane.position.y = baseY + coreH + bandT + 0.03;
  group.add(labelPlane);

  // 4) Flanges pretas proeminentes no topo (abas do carretel) e réguas porta-pinos na base
  const wingZ = coilD / 2 - 0.4;
  for (const sz of [-1, 1]) {
    const topWing = new THREE.Mesh(new THREE.BoxGeometry(coilW + 1.4, 1.35, 3.0), bobbinMat);
    topWing.position.set(0, baseY + coreH - barH * 0.65, sz * wingZ);
    topWing.castShadow = true;
    group.add(topWing);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(coilW + 1.8, 2.2, 2.8), bobbinMat);
    botRail.position.set(0, baseY + 0.55, sz * wingZ);
    botRail.castShadow = true;
    group.add(botRail);

    // Pequenas ranhuras/divisórias centrais na régua inferior
    const midDiv = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.35, 3.05), bobbinMat);
    midDiv.position.set(0, baseY + 0.55, sz * wingZ);
    group.add(midDiv);
  }

  // 5) 4 pinos retos (2+2) alinhados à grade de 2.54 mm
  const px = PITCH;     // ±2.54 mm
  const pz = PITCH * 2; // ±5.08 mm
  const pins = [
    { name: "p1", x: -px, z: -pz },
    { name: "p2", x: px,  z: -pz },
    { name: "s1", x: -px, z: pz },
    { name: "s2", x: px,  z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY + 0.1, 4.3, 0.28));

  group.userData = {
    kind: "transformer",
    package: "ee13_vertical",
    label: `Transformador Vertical ${label}`,
    pins
  };
  return group;
}

/* 4e. Transformador / Choke Modo Comum UU10.5 (carretel branco 4 câmaras + cobre exposto + base preta) */
function createTransformerUUChoke3D({ label = "UU10.5 EMI" } = {}) {
  const group = new THREE.Group();
  const baseH = 2.6;
  const baseY = 0.8;
  const coreW = 15.0, coreH = 15.2, coreD = 10.6;
  const legW = 2.6, topH = 2.7;

  const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.50, metalness: 0.30 });
  const baseMat = matMattePlastic(0x13161b);
  const bobbinCreamMat = matMattePlastic(0xeae6dc);
  const copperMat = matCopper();

  // 1) Base fenólica preta moldada com 4 pezinhos de apoio nos cantos
  const base = new THREE.Mesh(new THREE.BoxGeometry(coreW + 1.4, baseH, coreD + 3.2), baseMat);
  base.position.y = baseY + baseH / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 1.0, 12), baseMat);
      foot.position.set(sx * (coreW / 2 - 0.1), baseY - 0.35, sz * (coreD / 2 + 0.85));
      group.add(foot);
    }
  }
  // Ressalto frontal central da base onde descem os fios de cobre
  const frontBoss = new THREE.Mesh(new THREE.BoxGeometry(4.8, baseH + 0.4, 2.2), baseMat);
  frontBoss.position.set(0, baseY + baseH / 2 + 0.1, coreD / 2 + 1.4);
  group.add(frontBoss);

  // 2) Núcleo UU de ferrite escuro em moldura vertical (com topo levemente chanfrado + gravação laser)
  const coreBotY = baseY + baseH;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, topH, coreD), ferriteMat);
  topBar.position.y = coreBotY + coreH - topH / 2;
  topBar.castShadow = true;
  group.add(topBar);

  // Sobreposição traseira do segundo U para fidelidade à foto (degrau sutil atrás)
  const backRidge = new THREE.Mesh(new THREE.BoxGeometry(coreW + 0.5, topH + 0.8, 3.2), ferriteMat);
  backRidge.position.set(0, coreBotY + coreH - topH / 2 + 0.45, -coreD / 2 + 1.4);
  group.add(backRidge);

  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(legW, coreH - topH, coreD), ferriteMat);
    leg.position.set(sx * (coreW / 2 - legW / 2), coreBotY + (coreH - topH) / 2, 0);
    leg.castShadow = true;
    group.add(leg);
  }

  // Gravação laser branca no topo do núcleo (SC 00007A 528C)
  const laserTex = createTransformerLaserTexture(["SC 00007A 528C"]);
  const laserPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(coreW - 1.6, 3.2),
    new THREE.MeshStandardMaterial({ map: laserTex, transparent: true, roughness: 0.45, depthWrite: false })
  );
  laserPlane.rotation.x = -Math.PI / 2;
  laserPlane.position.set(0, coreBotY + coreH + 0.03, 1.4);
  group.add(laserPlane);

  // 3) Carretel branco/creme dividido em 4 câmaras (5 discos ranhurados) com enrolamentos de cobre expostos
  const winW = coreW - 2 * legW - 0.6;
  const coilCy = coreBotY + (coreH - topH) * 0.50;
  const discR = 4.65;
  const numFlanges = 5;
  for (let i = 0; i < numFlanges; i++) {
    const fx = -winW / 2 + 0.55 + (i / (numFlanges - 1)) * (winW - 1.1);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR, 0.55, 24), bobbinCreamMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.set(fx, coilCy, 0.6);
    disc.castShadow = true;
    group.add(disc);
    // Pequenos dentes periféricos nas flanges externas (detalhe característico da foto)
    if (i === 0 || i === numFlanges - 1) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.55), bobbinCreamMat);
        tooth.position.set(fx, coilCy + Math.cos(ang) * (discR + 0.12), 0.6 + Math.sin(ang) * (discR + 0.12));
        group.add(tooth);
      }
    }
  }

  // 4 câmaras de fio de cobre esmaltado exposto (anéis paralelos espessos com brilho metálico)
  const chamberStep = (winW - 1.1) / (numFlanges - 1);
  for (let c = 0; c < 4; c++) {
    const xStart = -winW / 2 + 0.55 + c * chamberStep;
    const xMid = xStart + chamberStep / 2;
    const wireTurns = 4;
    for (let t = 0; t < wireTurns; t++) {
      const tx = xStart + 0.45 + (t / (wireTurns - 1)) * (chamberStep - 0.9);
      const turn = new THREE.Mesh(new THREE.TorusGeometry(discR * 0.80, 0.28, 10, 28), copperMat);
      turn.rotation.y = Math.PI / 2;
      turn.position.set(tx, coilCy, 0.6);
      turn.castShadow = true;
      group.add(turn);
    }
    // Miolo de cobre interno para evitar vãos vazios entre espiras
    const innerFill = new THREE.Mesh(new THREE.CylinderGeometry(discR * 0.72, discR * 0.72, chamberStep - 0.6, 20), copperMat);
    innerFill.rotation.z = Math.PI / 2;
    innerFill.position.set(xMid, coilCy, 0.6);
    group.add(innerFill);
  }

  // 4) Dois fios de cobre esmaltado descendo visivelmente das bobinas até a base preta
  for (const sx of [-1, 1]) {
    const leadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 2.1, coilCy - 1.2, 4.3),
      new THREE.Vector3(sx * 2.45, coreBotY + 1.2, 4.9),
      new THREE.Vector3(sx * 2.54, baseY + 0.8, 5.2)
    ]);
    const leadMesh = new THREE.Mesh(new THREE.TubeGeometry(leadCurve, 12, 0.22, 8, false), copperMat);
    group.add(leadMesh);
  }

  // 5) 4 pinos PCB retos saindo sob a base fenólica
  const px = PITCH * 2; // ±5.08 mm
  const pz = PITCH * 2; // ±5.08 mm
  const pins = [
    { name: "p1", x: -px, z: -pz },
    { name: "p2", x: px,  z: -pz },
    { name: "s1", x: -px, z: pz },
    { name: "s2", x: px,  z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY + 0.4, 3.8, 0.28));

  group.userData = {
    kind: "transformer",
    package: "uu_choke",
    label: `Choke Modo Comum ${label}`,
    pins
  };
  return group;
}

/* 4f. Transformador de Pulso Sub-Miniatura EE8.3 (topo aberto com cobre visível + cintura amarela) */
function createTransformerEE83Pulse3D({ label = "EE8.3 Pulse" } = {}) {
  const group = new THREE.Group();
  const baseY = 1.1;
  const w = 9.4, h = 10.2, d = 8.8;

  const ferriteMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.56, metalness: 0.26 });
  const bobbinMat = matMattePlastic(0x13161c);
  const tapeMat = new THREE.MeshPhysicalMaterial({
    color: 0xebd942,
    roughness: 0.26,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.20
  });
  const copperMat = matCopper();

  // 1) Saia/base fenólica preta inferior
  const skirtH = 2.4;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, skirtH, d - 0.3), bobbinMat);
  skirt.position.y = baseY + skirtH / 2;
  skirt.castShadow = true;
  group.add(skirt);

  // 2) Moldura de ferrite externa + janela superior aberta revelando o carretel e o cobre!
  const coreY = baseY + skirtH;
  const coreH = h - skirtH;
  const wallT = 1.45;
  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, coreH, d), ferriteMat);
    sideWall.position.set(sx * (w / 2 - wallT / 2), coreY + coreH / 2, 0);
    sideWall.castShadow = true;
    group.add(sideWall);
  }
  for (const sz of [-1, 1]) {
    const fbWall = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * wallT, coreH * 0.72, wallT * 0.85), ferriteMat);
    fbWall.position.set(0, coreY + coreH * 0.36, sz * (d / 2 - wallT * 0.425));
    group.add(fbWall);
  }

  // Poste central de ferrite + bobina de cobre exposta visível no topo aberto
  const centerPost = new THREE.Mesh(new THREE.BoxGeometry(3.2, coreH + 0.9, 2.8), bobbinMat);
  centerPost.position.set(0, coreY + (coreH + 0.9) / 2, 0);
  centerPost.castShadow = true;
  group.add(centerPost);

  // Enrolamentos de cobre brilhante em duas câmaras (topo aberto igual à foto!)
  for (const sz of [-1.75, 1.75]) {
    const winding = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 2.1, 20), copperMat);
    winding.rotation.x = Math.PI / 2;
    winding.position.set(0, coreY + coreH * 0.56, sz);
    group.add(winding);
  }
  // Divisória preta central do carretel sobre o cobre
  const topRim = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.75, d - 1.2), bobbinMat);
  topRim.position.set(0, coreY + coreH - 0.15, 0);
  // Deixa dois recortes abertos deixando o cobre reluzir (barra central + duas bordas)
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.85, 2.4), bobbinMat);
  topCap.position.set(0, coreY + coreH + 0.45, 0);
  group.add(topCap);

  // 3) Faixa horizontal amarela Mylar ao redor da cintura (4 faces) + etiqueta prateada frontal
  const bandH = 4.6;
  const bandY = coreY + bandH / 2 + 0.4;
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, bandH, d + 0.36), tapeMat);
  band.position.y = bandY;
  band.castShadow = true;
  group.add(band);

  const labelTex = createTransformerSilverLabelTexture("CHIPSEN", "EE83-102-14019");
  const labelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.6, bandH - 1.0),
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.36, metalness: 0.2 })
  );
  labelMesh.position.set(0, bandY, d / 2 + 0.21);
  group.add(labelMesh);

  // 4) 4 pinos retos (2+2) alinhados à grade de 2.54 mm
  const px = PITCH; // ±2.54 mm
  const pz = PITCH; // ±2.54 mm
  const pins = [
    { name: "p1", x: -px, z: -pz },
    { name: "p2", x: px,  z: -pz },
    { name: "s1", x: -px, z: pz },
    { name: "s2", x: px,  z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY + 0.2, 3.9, 0.25));

  group.userData = {
    kind: "transformer",
    package: "ee83_pulse",
    label: `Transformador Pulso ${label}`,
    pins
  };
  return group;
}

/* 4g. Transformador de Áudio Miniatura EI-14 (600:600 Ω — carretel creme + fita vermelha clássica) */
function createTransformerEI14Audio3D({ label = "EI-14 600:600" } = {}) {
  const group = new THREE.Group();
  const baseY = 1.6;
  const coreW = 14.0, coreH = 12.0, coreD = 6.0;
  const legW = 2.4, barH = 2.2;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.48, metalness: 0.72 });
  const rimTapeMat = new THREE.MeshPhysicalMaterial({ color: 0xcbd472, roughness: 0.34, clearcoat: 0.35 });
  const redTapeMat = new THREE.MeshPhysicalMaterial({ color: 0xd92626, roughness: 0.24, clearcoat: 0.60 });
  const creamMat = matMattePlastic(0xf2efe6);

  // 1) Moldura EI-14 de aço-silício laminado com fita verde-amarelada ao redor do perímetro externo
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), steelMat);
  topBar.position.y = baseY + coreH - barH / 2;
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(coreW, barH, coreD), steelMat);
  botBar.position.y = baseY + barH / 2;
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(legW, coreH - 2 * barH, coreD), steelMat);
    leg.position.set(sx * (coreW / 2 - legW / 2), baseY + coreH / 2, 0);
    leg.castShadow = true;
    group.add(leg);
  }
  group.add(topBar, botBar);

  const tBand = 0.22;
  const rimTop = new THREE.Mesh(new THREE.BoxGeometry(coreW + 2 * tBand, tBand, coreD - 0.4), rimTapeMat);
  rimTop.position.y = baseY + coreH + tBand / 2;
  const rimBot = new THREE.Mesh(new THREE.BoxGeometry(coreW + 2 * tBand, tBand, coreD - 0.4), rimTapeMat);
  rimBot.position.y = baseY - tBand / 2;
  for (const sx of [-1, 1]) {
    const rimSide = new THREE.Mesh(new THREE.BoxGeometry(tBand, coreH + 2 * tBand, coreD - 0.4), rimTapeMat);
    rimSide.position.set(sx * (coreW / 2 + tBand / 2), baseY + coreH / 2, 0);
    group.add(rimSide);
  }
  group.add(rimTop, rimBot);

  // 2) Carretel creme aberto + bobina envolta em fita vermelha clássica de transformador de áudio
  const coilW = coreW - 2 * legW - 0.6;
  const coilH = coreH - 2 * barH - 0.8;
  const coilD = coreD + 4.4;
  const coilGeo = new THREE.CylinderGeometry(coilW * 0.48, coilW * 0.48, coilH, 24);
  coilGeo.scale(1.0, 1.0, coilD / (coilW * 0.96));
  const redCoil = new THREE.Mesh(coilGeo, redTapeMat);
  redCoil.position.y = baseY + coreH / 2;
  redCoil.castShadow = true;
  group.add(redCoil);

  for (const dy of [-coilH / 2 - 0.35, coilH / 2 + 0.35]) {
    const flange = new THREE.Mesh(new THREE.BoxGeometry(coilW + 0.8, 0.75, coilD + 1.1), creamMat);
    flange.position.y = baseY + coreH / 2 + dy;
    group.add(flange);
  }

  // 3) 5 pinos retos (2 primário + 3 secundário com derivação central) em passo 2.54 mm
  const pz = PITCH; // ±2.54 mm
  const pins = [
    { name: "p1", x: -PITCH, z: -pz },
    { name: "p2", x: PITCH,  z: -pz },
    { name: "s1", x: -PITCH, z: pz },
    { name: "ct", x: 0,      z: pz },
    { name: "s2", x: PITCH,  z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY + 0.5, 4.6, 0.24));

  group.userData = {
    kind: "transformer",
    package: "ei14_audio",
    label: `Transformador Áudio ${label}`,
    pins
  };
  return group;
}

/* 4h. Transformador Encapsulado em Resina PCB (BV20 Azul Cobalto com degrau superior e epóxi inferior) */
function createTransformerPottedBlue3D({ label = "BV20 12V" } = {}) {
  const group = new THREE.Group();
  const baseY = 0.8;
  const w = 22.0, h = 13.8, d = 18.8;

  const blueMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a73c9,
    roughness: 0.32,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.32
  });
  const epoxyMat = new THREE.MeshPhysicalMaterial({
    color: 0x5c1a14, // resina epóxi marrom-avermelhada brilhante na face inferior
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16
  });

  // 1) Corpo principal azul encapsulado com arestas chanfradas
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), blueMat);
  body.position.y = baseY + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2) Degrau superior retangular característico (onde fica o núcleo encapsulado e a gravação)
  const capW = w - 4.6, capH = 2.8, capD = d - 4.8;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(capW, capH, capD), blueMat);
  cap.position.y = baseY + h + capH / 2;
  cap.castShadow = true;
  group.add(cap);

  // Gravação laser branca/azulada clara no topo do degrau
  const topTex = createTransformerLaserTexture(
    ["BV20-12V", "PRI: 230V 50/60Hz", "SEC: 12V 0.5VA"],
    "rgba(226, 240, 255, 0.82)"
  );
  const topLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(capW - 1.8, capD - 1.8),
    new THREE.MeshStandardMaterial({ map: topTex, transparent: true, roughness: 0.45, depthWrite: false })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.y = baseY + h + capH + 0.03;
  group.add(topLbl);

  // 3) Face inferior preenchida com resina epóxi escura + 4 pezinhos de apoio nos cantos
  const epoxy = new THREE.Mesh(new THREE.BoxGeometry(w - 1.6, 0.5, d - 1.6), epoxyMat);
  epoxy.position.y = baseY + 0.18;
  group.add(epoxy);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 1.4), blueMat);
      foot.position.set(sx * (w / 2 - 0.75), baseY - 0.3, sz * (d / 2 - 0.75));
      group.add(foot);
    }
  }

  // 4) 4 pinos PCB retos saindo da resina epóxi inferior
  const px = PITCH * 3; // ±7.62 mm
  const pz = PITCH * 2; // ±5.08 mm
  const pins = [
    { name: "p1", x: -px, z: -pz },
    { name: "p2", x: -px, z: pz },
    { name: "s1", x: px,  z: -pz },
    { name: "s2", x: px,  z: pz }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, baseY + 0.2, 4.0, 0.34));

  group.userData = {
    kind: "transformer",
    package: "potted_blue",
    label: `Transformador Encapsulado ${label}`,
    pins
  };
  return group;
}

/* -------------------- 5. FIOS & JUMPERS 3D (Rígido Rente / Flexível em Arco / Dupont) -------------------- */
export function createJumper3D({
  from = { x: 0, z: 0 },
  to = { x: PITCH * 5, z: 0 },
  color = "#ef4444",
  lift = null,
  variant = "arch" // "flat" (rígido rente à protoboard) | "arch" (arco flexível) | "dupont" (arco com conectores Dupont)
} = {}) {
  const group = new THREE.Group();
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  const insMat = matWireInsulation(color);
  const leadMat = matLeadMetal();

  if (variant === "flat") {
    // Fio rígido 22 AWG pré-formado rente à protoboard (perfil em "U" ou "L" ortogonal)
    const flatY = lift != null ? Math.max(0.65, lift) : 0.82;
    const wireR = 0.27;
    const insR = 0.52;
    const bendR = Math.min(0.95, Math.max(0.45, dist * 0.18));
    const isDiagonal = Math.abs(dx) > 0.6 && Math.abs(dz) > 0.6;

    // Monta o caminho central completo (pino 1 -> dobra 90° -> trecho rente -> dobra 90° -> pino 2)
    const pts = [];
    const startDir = isDiagonal
      ? new THREE.Vector3(Math.sign(dx), 0, 0)
      : new THREE.Vector3(dx / Math.max(0.001, dist), 0, dz / Math.max(0.001, dist));
    const endDir = isDiagonal
      ? new THREE.Vector3(0, 0, Math.sign(dz))
      : startDir.clone();

    // Subida vertical do pino 1 + arco suave de 90° para o plano horizontal
    pts.push(new THREE.Vector3(from.x, -2.5, from.z));
    pts.push(new THREE.Vector3(from.x, Math.max(0.0, flatY - bendR), from.z));
    for (let i = 1; i <= 5; i++) {
      const a = (i / 5) * (Math.PI / 2);
      const horiz = bendR * (1 - Math.cos(a));
      const vert = (flatY - bendR) + bendR * Math.sin(a);
      pts.push(new THREE.Vector3(from.x + startDir.x * horiz, vert, from.z + startDir.z * horiz));
    }

    // Canto ortogonal suave em "L" quando os furos não estão na mesma linha/coluna
    if (isDiagonal) {
      const cornerR = Math.min(1.4, Math.abs(dx) * 0.35, Math.abs(dz) * 0.35);
      const cx = to.x - startDir.x * cornerR;
      const cz = from.z;
      pts.push(new THREE.Vector3(cx, flatY, cz));
      for (let i = 1; i <= 4; i++) {
        const a = (i / 4) * (Math.PI / 2);
        pts.push(new THREE.Vector3(
          cx + startDir.x * cornerR * Math.sin(a),
          flatY,
          cz + endDir.z * cornerR * (1 - Math.cos(a))
        ));
      }
    }

    // Arco suave de 90° descendo para o pino 2
    for (let i = 0; i <= 5; i++) {
      const a = (i / 5) * (Math.PI / 2);
      const horiz = bendR * (1 - Math.sin(a));
      const vert = (flatY - bendR) + bendR * Math.cos(a);
      pts.push(new THREE.Vector3(to.x - endDir.x * horiz, vert, to.z - endDir.z * horiz));
    }
    pts.push(new THREE.Vector3(to.x, -2.5, to.z));

    // Condutor metálico contínuo (fiel às pontas desencapadas rentes às dobras)
    const bareCurve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.2);
    const bareMesh = new THREE.Mesh(new THREE.TubeGeometry(bareCurve, 48, wireR, 10, false), leadMat);
    bareMesh.castShadow = true;
    group.add(bareMesh);

    // Capa isolante de PVC cobrindo apenas o trecho plano horizontal (deixando ~0.9 mm desencapado nas dobras)
    const stripOff = Math.min(1.15, dist * 0.16);
    const insPts = [];
    insPts.push(new THREE.Vector3(from.x + startDir.x * stripOff, flatY, from.z + startDir.z * stripOff));
    if (isDiagonal) {
      const cornerR = Math.min(1.4, Math.abs(dx) * 0.35, Math.abs(dz) * 0.35);
      const cx = to.x - startDir.x * cornerR;
      const cz = from.z;
      insPts.push(new THREE.Vector3(cx, flatY, cz));
      for (let i = 1; i <= 4; i++) {
        const a = (i / 4) * (Math.PI / 2);
        insPts.push(new THREE.Vector3(
          cx + startDir.x * cornerR * Math.sin(a),
          flatY,
          cz + endDir.z * cornerR * (1 - Math.cos(a))
        ));
      }
    }
    insPts.push(new THREE.Vector3(to.x - endDir.x * stripOff, flatY, to.z - endDir.z * stripOff));

    if (insPts.length >= 2) {
      const insCurve = new THREE.CatmullRomCurve3(insPts, false, "centripetal", 0.2);
      const insMesh = new THREE.Mesh(new THREE.TubeGeometry(insCurve, isDiagonal ? 28 : 14, insR, 12, false), insMat);
      insMesh.castShadow = true;
      insMesh.receiveShadow = true;
      group.add(insMesh);
    }

    group.userData = {
      kind: "jumper",
      package: "jumper_flat",
      label: "Fio Rígido Rente à Protoboard",
      color,
      pins: [
        { name: "1", x: from.x, z: from.z },
        { name: "2", x: to.x, z: to.z }
      ]
    };
    return group;
  }

  if (variant === "dupont") {
    // Jumper flexível Dupont Macho-Macho com capas plásticas pretas 2.54 mm nas pontas
    const bootH = 8.4;
    const archH = lift != null ? lift : Math.min(32, Math.max(16, dist * 0.38 + 12));
    const dupontMat = matMattePlastic(0x161920);
    for (const pt of [from, to]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(2.3, bootH, 2.3), dupontMat);
      housing.position.set(pt.x, bootH / 2 + 0.15, pt.z);
      housing.castShadow = true;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.58, 3.2, 0.58), leadMat);
      pin.position.set(pt.x, -1.1, pt.z);
      group.add(housing, pin);
    }
    const p0 = new THREE.Vector3(from.x, bootH, from.z);
    const p1 = new THREE.Vector3(from.x + dx * 0.12, archH * 0.92, from.z + dz * 0.12);
    const p2 = new THREE.Vector3(from.x + dx * 0.5, archH, from.z + dz * 0.5);
    const p3 = new THREE.Vector3(from.x + dx * 0.88, archH * 0.92, from.z + dz * 0.88);
    const p4 = new THREE.Vector3(to.x, bootH, to.z);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.62, 10, false), insMat);
    wire.castShadow = true;
    group.add(wire);

    group.userData = {
      kind: "jumper",
      package: "jumper_dupont",
      label: "Jumper Dupont Macho-Macho",
      color,
      pins: [
        { name: "1", x: from.x, z: from.z },
        { name: "2", x: to.x, z: to.z }
      ]
    };
    return group;
  }

  // Padrão: Fio flexível em arco suave
  const archH = lift != null ? lift : Math.min(22, Math.max(6.5, dist * 0.32 + 4));
  const p0 = new THREE.Vector3(from.x, 1.2, from.z);
  const p1 = new THREE.Vector3(from.x + dx * 0.16, archH * 0.88, from.z + dz * 0.16);
  const p2 = new THREE.Vector3(from.x + dx * 0.5, archH, from.z + dz * 0.5);
  const p3 = new THREE.Vector3(from.x + dx * 0.84, archH * 0.88, from.z + dz * 0.84);
  const p4 = new THREE.Vector3(to.x, 1.2, to.z);

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4]);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.55, 10, false), insMat);
  wire.castShadow = true;
  group.add(wire);

  // Pontas desencapadas entrando nos furos
  group.add(buildStraightPin(from.x, from.z, 1.4, 4.2, 0.26));
  group.add(buildStraightPin(to.x, to.z, 1.4, 4.2, 0.26));

  group.userData = {
    kind: "jumper",
    package: "jumper_arch",
    label: "Fio Jumper em Arco",
    color,
    pins: [
      { name: "1", x: from.x, z: from.z },
      { name: "2", x: to.x, z: to.z }
    ]
  };
  return group;
}

/* -------------------- 6. FOTORESISTOR LDR (5 mm GL5528 / 10 mm GL10528) -------------------- */
export function createLdr3D({ sizeMm = 5, lightLevel = 0.5 } = {}) {
  const group = new THREE.Group();
  const isLarge = sizeMm >= 8;

  // Dimensões nominais:
  // - 5 mm (GL55xx): Ø5.1±0.2 mm × 4.3±0.2 mm (Double-D), altura 2.4 Max (2.2 mm corpo + calotas), passo 3.4 mm, terminais Ø0.5 mm
  // - 10 mm (GL10528): 10 mm largura × 6 mm profundidade × 3 mm espessura/altura, comprimento total ~30 mm, passo 5.08 mm, terminais Ø0.6 mm
  const R = isLarge ? 5.0 : 2.55;             // 10.0 mm (10mm) ou Ø5.1 mm (5mm)
  const flatHalf = isLarge ? 3.0 : 2.15;      // 6.0 mm (10mm) ou 4.3 mm (5mm)
  const bodyH = isLarge ? 3.0 : 2.2;          // 3.0 mm (10mm) ou 2.2 mm (5mm, <= 2.4 Max com calotas)
  const leadBot = -2.6;                       // profundidade de encaixe na protoboard
  const headY = isLarge ? 24.4 : 6.4;         // 10mm: 24.4 + 3.0 - (-2.6) = 30.0 mm comprimento total
  const px = isLarge ? PITCH : 1.7;           // passo: 5.08 mm (10mm) ou 3.4 mm (5mm)
  const leadR = isLarge ? 0.30 : 0.25;        // Ø0.6 mm (10mm) ou Ø0.5 mm (5mm)

  const makeDoubleDShape = (radius, halfFlat) => {
    const a = Math.asin(Math.min(0.999, halfFlat / radius));
    const s = new THREE.Shape();
    s.absarc(0, 0, radius, -a, a, false);
    s.lineTo(-radius * Math.cos(a), halfFlat);
    s.absarc(0, 0, radius, Math.PI - a, Math.PI + a, false);
    s.closePath();
    return s;
  };

  // 1) Pastilha cerâmica interna branca-alumina (com furos passantes reais para os terminais)
  const cerInset = isLarge ? 0.26 : 0.22;
  const cerR = R - cerInset;
  const cerFlat = flatHalf - cerInset;
  const cerBevel = isLarge ? 0.08 : 0.06;
  const cerH = bodyH - (isLarge ? 0.48 : 0.42);
  const cerBaseY = headY + (isLarge ? 0.20 : 0.18);

  const cerShape = makeDoubleDShape(cerR - cerBevel, cerFlat - cerBevel);
  for (const sx of [-1, 1]) {
    const hole = new THREE.Path();
    hole.absarc(sx * px, 0, leadR + 0.02, 0, Math.PI * 2, true);
    cerShape.holes.push(hole);
  }
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xe8e4da,
    roughness: 0.62,
    metalness: 0.02
  });
  const cerGeo = new THREE.ExtrudeGeometry(cerShape, {
    depth: cerH - 2 * cerBevel,
    bevelEnabled: true,
    bevelSize: cerBevel,
    bevelThickness: cerBevel,
    bevelSegments: 2,
    curveSegments: 28
  });
  cerGeo.rotateX(-Math.PI / 2);
  cerGeo.translate(0, cerBevel, 0);
  const cerBody = new THREE.Mesh(cerGeo, ceramicMat);
  cerBody.position.y = cerBaseY;
  cerBody.castShadow = true;
  cerBody.receiveShadow = true;
  group.add(cerBody);

  // Faixa lateral superior com respingo vermelho-tijolo/ferrugem do filme CdS sobre a cerâmica
  const rimShape = makeDoubleDShape(cerR + 0.015, cerFlat + 0.015);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: cerH * 0.42,
    bevelEnabled: false,
    curveSegments: 28
  });
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: isLarge ? 0xb84a24 : 0x7e221d,
    roughness: 0.48,
    metalness: 0.04
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = cerBaseY + cerH * 0.56;
  group.add(rim);

  // 2) Face superior sensível à luz (eletrodos prateados + serpentina CdS)
  const faceShape = makeDoubleDShape(cerR, cerFlat);
  const faceGeo = new THREE.ShapeGeometry(faceShape, 28);
  faceGeo.rotateX(-Math.PI / 2);
  const posAttr = faceGeo.attributes.position;
  const uvAttr = faceGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + cerR) / (2 * cerR), 1 - (vz + cerR) / (2 * cerR));
  }
  uvAttr.needsUpdate = true;

  const faceMat = new THREE.MeshPhysicalMaterial({
    map: createLdrFaceTexture(isLarge ? 10 : 5),
    roughness: 0.22,
    metalness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12
  });
  const faceY = cerBaseY + cerH + 0.015;
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.position.y = faceY;
  faceMesh.receiveShadow = true;
  group.add(faceMesh);

  // 3) Encapsulamento externo de resina epóxi transparente (10×6×3 mm ou Ø5.1×4.3×2.2 mm exatos)
  const epoxyBevel = isLarge ? 0.22 : 0.18;
  const epoxyShape = makeDoubleDShape(R - epoxyBevel, flatHalf - epoxyBevel);
  const epoxyGeo = new THREE.ExtrudeGeometry(epoxyShape, {
    depth: bodyH - 2 * epoxyBevel,
    bevelEnabled: true,
    bevelSize: epoxyBevel,
    bevelThickness: epoxyBevel,
    bevelSegments: 3,
    curveSegments: 28
  });
  epoxyGeo.rotateX(-Math.PI / 2);
  epoxyGeo.translate(0, epoxyBevel, 0);
  const epoxyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f7fb,
    transparent: true,
    opacity: 0.24,
    roughness: 0.06,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false
  });
  const epoxyShell = new THREE.Mesh(epoxyGeo, epoxyMat);
  epoxyShell.position.y = headY;
  epoxyShell.renderOrder = 2;
  group.add(epoxyShell);

  // 4) Dois terminais radiais atravessando a pastilha em ±px + calotas de solda no topo
  const leadMat = matLeadMetal();
  const topY = headY + bodyH;
  const leadLen = topY - leadBot;
  const rivetR = isLarge ? 0.45 : 0.34;
  for (const sx of [-1, 1]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(leadR, leadR, leadLen, 14), leadMat);
    pin.position.set(sx * px, leadBot + leadLen / 2, 0);
    pin.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(leadR, 10, 8), leadMat);
    tip.position.set(sx * px, leadBot, 0);
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(rivetR, 14, 10), leadMat);
    rivet.scale.set(1.0, 0.44, 1.0);
    rivet.position.set(sx * px, topY, 0);
    group.add(pin, tip, rivet);
  }

  group.userData = {
    kind: "ldr",
    package: isLarge ? "ldr_10mm" : "ldr_5mm",
    label: `Fotoresistor LDR ${isLarge ? "10 mm (GL10528)" : "5 mm (GL5528)"}`,
    lightLevel,
    setLight: (v) => { group.userData.lightLevel = Math.max(0, Math.min(1, Number(v) || 0)); },
    pins: [
      { name: "1", x: -px, z: 0 },
      { name: "2", x: px, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 7. TRIMPOTS (Bourns 3296W / 3362P / RM065 Horizontal e Vertical) -------------------- */
/** Constrói um rotor circular com fenda cruciforme (cruz) 3D real em alto relevo */
function buildCruciformRotor(radius, height, slotW, mat, floorMat) {
  const rotor = new THREE.Group();
  const baseH = height * 0.36;
  const wedgeH = height - baseH;
  // Disco base sólido
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, baseH, 28), mat);
  baseDisc.position.y = baseH / 2;
  rotor.add(baseDisc);
  // Fundo levemente mais escuro dentro da fenda em cruz
  const slotFloor = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, 0.06, 24), floorMat);
  slotFloor.position.y = baseH + 0.02;
  rotor.add(slotFloor);

  // 4 quadrantes (fatias de pizza) formando a fenda em cruz 3D real
  const hs = slotW / 2;
  const angOff = Math.asin(Math.min(0.85, hs / radius));
  for (let q = 0; q < 4; q++) {
    const a0 = q * (Math.PI / 2) + angOff;
    const a1 = (q + 1) * (Math.PI / 2) - angOff;
    const cornerX = (q === 0 || q === 3 ? 1 : -1) * hs;
    const cornerY = (q === 0 || q === 1 ? 1 : -1) * hs;
    const s = new THREE.Shape();
    s.moveTo(cornerX, cornerY);
    s.lineTo(Math.cos(a0) * radius, Math.sin(a0) * radius);
    s.absarc(0, 0, radius, a0, a1, false);
    s.lineTo(cornerX, cornerY);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: wedgeH,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
      curveSegments: 10
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, baseH, 0);
    const wedge = new THREE.Mesh(geo, mat);
    wedge.castShadow = true;
    rotor.add(wedge);
  }
  return rotor;
}

export function createTrimpot3D({
  value = "10k",
  variant = "3296w", // "3296w" | "3362p" | "rm065_horiz" | "rm065_vert"
  position = 0.5     // 0..1 (rotação interativa do parafuso/rotor)
} = {}) {
  const code = trimpotCodeFromValue(value);
  if (variant === "3362p") return createTrimpot3362P3D({ value, code, position });
  if (variant === "rm065_horiz") return createTrimpotRM0653D({ value, code, position, vertical: false });
  if (variant === "rm065_vert") return createTrimpotRM0653D({ value, code, position, vertical: true });
  return createTrimpot3296W3D({ value, code, position });
}

/* 7a. Trimpot Multivoltas Bourns 3296W (cotas datasheet: 9.53 × 10.03 × 4.83 mm, parafuso Ø2.19×1.52 no canto 1.27×1.27) */
function createTrimpot3296W3D({ value = "10k", code = "103", position = 0.5 } = {}) {
  const group = new THREE.Group();
  const w = 9.53, d = 4.83;
  const standoffH = 0.40;            // 0.38 mm mín. de folga sob o corpo
  const totalH = 10.03;              // altura total do corpo até a base dos pés (0.395")
  const bodyH = totalH - standoffH;  // 9.63 mm

  const blueMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d58ad,
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.34
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd8a83c,
    metalness: 0.90,
    roughness: 0.22
  });

  // 1) Corpo retangular azul (9.53 × 9.63 × 4.83 mm) apoiado sobre 2 pés de 0.40 mm (total 10.03 mm)
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d), blueMat);
  body.position.y = standoffH + bodyH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.20, standoffH, d - 0.16), blueMat);
    foot.position.set(sx * (w / 2 - 0.60), standoffH / 2, 0);
    foot.castShadow = true;
    group.add(foot);
  }
  // Rebordo/degrau fino nas bordas superiores (como na vista lateral/topo do datasheet)
  const topRim = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.22, 0.32), blueMat);
  topRim.position.set(0, totalH + 0.08, d / 2 - 0.18);
  const topRimBack = topRim.clone();
  topRimBack.position.z = -(d / 2 - 0.18);
  group.add(topRim, topRimBack);

  // 2) Relevo frontal BOURNS 3296 + diagrama esquemático (3 —/\/\/— 1, CW, 2)
  const faceTex = createTrimpot3296FaceTexture();
  const faceMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.8, bodyH - 0.8),
    new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.45, depthWrite: false })
  );
  faceMesh.position.set(0, standoffH + bodyH / 2, d / 2 + 0.02);
  group.add(faceMesh);

  // Carimbo escuro "W103" na face superior ao lado do parafuso de latão
  const codeTex = createTrimpotCodeTexture(`W${code}`);
  const codeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 2.8),
    new THREE.MeshStandardMaterial({ map: codeTex, transparent: true, roughness: 0.55, depthWrite: false })
  );
  codeMesh.rotation.x = -Math.PI / 2;
  codeMesh.position.set(-1.55, totalH + 0.03, 0.15);
  group.add(codeMesh);

  // 3) Parafuso de ajuste de latão no canto (1.27 mm da borda X e 1.27 mm da borda Z)
  // Cotas exatas: Ø2.19 mm (r=1.095), altura 1.52 mm, fenda 0.56 mm largura × 0.76 mm profundidade
  const screwGroup = new THREE.Group();
  screwGroup.position.set(w / 2 - 1.27, totalH, -(d / 2 - 1.27));
  const sr = 2.19 / 2;   // 1.095 mm
  const sh = 1.52;       // altura total acima do corpo
  const slotW = 0.56;    // largura da fenda
  const slotD = 0.76;    // profundidade da fenda
  const baseCylH = sh - slotD; // 0.76 mm

  const screwBase = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, baseCylH, 24), brassMat);
  screwBase.position.y = baseCylH / 2;
  screwGroup.add(screwBase);

  // Duas metades superiores formando a fenda real de 0.56 × 0.76 mm
  const halfAng = Math.asin(Math.min(0.85, (slotW / 2) / sr));
  for (const side of [0, Math.PI]) {
    const hsShape = new THREE.Shape();
    hsShape.absarc(0, 0, sr, side + halfAng, side + Math.PI - halfAng, false);
    hsShape.closePath();
    const hsGeo = new THREE.ExtrudeGeometry(hsShape, {
      depth: slotD - 0.05,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
      curveSegments: 14
    });
    hsGeo.rotateX(-Math.PI / 2);
    hsGeo.translate(0, baseCylH, 0);
    const half = new THREE.Mesh(hsGeo, brassMat);
    half.castShadow = true;
    screwGroup.add(half);
  }
  group.add(screwGroup);

  // 4) 3 pinos em linha (1, 2, 3) em passo 2.54 mm, Ø0.51 mm (r=0.255), comprimento 6.40 mm abaixo da base
  const pins = [
    { name: "1", x: -PITCH, z: 0 },
    { name: "2", x: 0,      z: 0 },
    { name: "3", x: PITCH,  z: 0 }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, standoffH + 0.20, 6.40, 0.255));

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    screwGroup.rotation.y = p * Math.PI * 10; // multivoltas
  };
  setPosition(position);

  group.userData = {
    kind: "trimpot",
    package: "trimpot_3296w",
    label: `Trimpot 3296W ${value} (W${code})`,
    position,
    setPosition,
    pins
  };
  return group;
}

/* 7b. Trimpot Quadrado Bourns 3362P (cotas datasheet: 6.60 × 6.99 × 4.88 mm, cruz 2.77×0.64×0.89, pinos Ø0.46×5.46) */
function createTrimpot3362P3D({ value = "10k", code = "103", position = 0.5 } = {}) {
  const group = new THREE.Group();
  const w = 6.60;                    // largura (eixo pinos 1–3, 0.260")
  const dTotal = 6.99;               // profundidade total com os 2 ressaltos frontais de 0.25 mm (0.275")
  const tabD = 0.25;                 // 2 ressaltos frontais 0.25 mm (.010")
  const bodyD = dTotal - tabD;       // 6.74 mm (corpo principal)
  const standoffH = 0.38;            // folga inferior dos 4 pés de canto (0.015")
  const totalH = 4.88;               // altura total da base dos pés ao topo (0.192")
  const bodyH = totalH - standoffH;  // 4.50 mm
  const bodyCenterZ = -tabD / 2;     // -0.125 mm (face traseira em -3.495, frente corpo em +3.245, ressaltos até +3.495)

  const blueMat = new THREE.MeshPhysicalMaterial({
    color: 0x2564c9,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.25,
    clearcoatRoughness: 0.30
  });
  const whiteRotorMat = matMattePlastic(0xeeede6);
  const darkWellMat = matMattePlastic(0x1e293b);

  // 1) Corpo quadrado azul (6.60 × 4.50 × 6.74 mm) + tampa superior com poço circular REAL + 2 ressaltos frontais (0.25 mm)
  const topCapH = 0.96;              // altura da tampa superior onde o poço circular e a fenda (0.89 mm) são escavados
  const coreH = bodyH - topCapH;     // 3.54 mm (fica totalmente abaixo do fundo da fenda em cruz)
  const core = new THREE.Mesh(new THREE.BoxGeometry(w - 0.30, coreH, bodyD - 0.24), blueMat);
  core.position.set(0, standoffH + coreH / 2, bodyCenterZ);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Centro do rotor a 3.84 mm da borda frontal com ressaltos (+Z = +3.495) -> z = -0.345 mm
  const rotorZ = dTotal / 2 - 3.84;
  const rotorR = 2.77 / 2;           // 1.385 mm (comprimento exato da fenda: 2.77 mm)
  const wellR = rotorR + 0.11;       // 1.495 mm (folga circular real ao redor do rotor branco)

  // Tampa superior com furo circular real (ExtrudeGeometry com Path hole -> zero z-fighting na fenda)
  const capShape = new THREE.Shape();
  const zMin = bodyCenterZ - bodyD / 2; // -3.495
  const zMax = bodyCenterZ + bodyD / 2; // +3.245
  // No plano XY antes de rotateX(-PI/2): shapeX = x, shapeY = -z
  capShape.moveTo(-w / 2, -zMax);
  capShape.lineTo(w / 2, -zMax);
  capShape.lineTo(w / 2, -zMin);
  capShape.lineTo(-w / 2, -zMin);
  capShape.closePath();

  const wellHole = new THREE.Path();
  wellHole.absarc(0, -rotorZ, wellR, 0, Math.PI * 2, true);
  capShape.holes.push(wellHole);

  const topCapGeo = new THREE.ExtrudeGeometry(capShape, {
    depth: topCapH,
    bevelEnabled: false,
    curveSegments: 32
  });
  topCapGeo.rotateX(-Math.PI / 2);
  topCapGeo.translate(0, totalH - topCapH, 0);
  const topCap = new THREE.Mesh(topCapGeo, blueMat);
  topCap.castShadow = true;
  topCap.receiveShadow = true;
  group.add(topCap);

  // Anel chanfrado sutil na borda do poço circular
  const wellRim = new THREE.Mesh(
    new THREE.TorusGeometry(wellR + 0.03, 0.04, 10, 32),
    blueMat
  );
  wellRim.rotation.x = Math.PI / 2;
  wellRim.position.set(0, totalH - 0.02, rotorZ);
  group.add(wellRim);

  // Nervuras verticais caneladas nas paredes frontal/traseira (como na vista lateral do datasheet)
  for (const sz of [-1, 1]) {
    for (const rx of [-2.25, -0.78, 0.78, 2.25]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.95, bodyH - 0.45, 0.28), blueMat);
      rib.position.set(rx, standoffH + (bodyH - 0.45) / 2, bodyCenterZ + sz * (bodyD / 2 - 0.14));
      rib.castShadow = true;
      group.add(rib);
    }
  }

  // 2 ressaltos/abas frontais (+Z) de 0.25 mm (0.25 (.010) 2 PLCS)
  for (const sx of [-1, 1]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(1.30, bodyH, tabD), blueMat);
    tab.position.set(sx * 1.65, standoffH + bodyH / 2, dTotal / 2 - tabD / 2);
    tab.castShadow = true;
    group.add(tab);
  }

  // 4 pés de canto (0.38 mm de folga até y = 0)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.95, standoffH, 0.95), blueMat);
      foot.position.set(sx * (w / 2 - 0.50), standoffH / 2, bodyCenterZ + sz * (bodyD / 2 - 0.50));
      foot.castShadow = true;
      group.add(foot);
    }
  }

  // 2) Dial superior gravado (11 ranhuras radiais, "3362", "1", "3", "P" e ponto de índice)
  const topTex = createTrimpot3362TopTexture();
  const topLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.25, bodyD - 0.25),
    new THREE.MeshStandardMaterial({ map: topTex, transparent: true, roughness: 0.42, depthWrite: false })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.set(0, totalH + 0.015, bodyCenterZ);
  group.add(topLbl);

  // Carimbo lateral do código (ex: "103")
  const codeTex = createTrimpotCodeTexture(code);
  const codeLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 2.0),
    new THREE.MeshStandardMaterial({ map: codeTex, transparent: true, roughness: 0.5, depthWrite: false })
  );
  codeLbl.rotation.y = Math.PI / 2;
  codeLbl.position.set(w / 2 - 0.13, standoffH + bodyH * 0.48, bodyCenterZ);
  group.add(codeLbl);

  // 3) Poço circular real + rotor branco/cinza-claro cruciforme recuado rente ao topo (fiel à foto)
  // Fenda em cruz exata: 2.77 mm comp. (r=1.385) × 0.64 mm larg. × 0.89 mm prof.
  const wellFloorMat = matMattePlastic(0x16294a);
  const wellFloor = new THREE.Mesh(new THREE.CylinderGeometry(wellR + 0.02, wellR + 0.02, 0.05, 32), wellFloorMat);
  wellFloor.position.set(0, totalH - topCapH + 0.025, rotorZ);
  group.add(wellFloor);

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0xdcdfe4,
    roughness: 0.42,
    metalness: 0.02
  });
  const slotFloorMat = new THREE.MeshStandardMaterial({
    color: 0x5c6470,
    roughness: 0.65,
    metalness: 0.04
  });

  const rotor = new THREE.Group();
  const slotW = 0.64;
  const slotD = 0.89;
  const baseDiscH = 0.06;
  const rotorRecess = 0.05; // topo dos 4 quadrantes levemente recuado (0.05 mm) dentro do poço azul

  // Base sólida no fundo do rotor
  const rotorBase = new THREE.Mesh(new THREE.CylinderGeometry(rotorR, rotorR, baseDiscH, 32), rotorMat);
  rotorBase.position.y = baseDiscH / 2;
  rotor.add(rotorBase);

  // Fundo sombreado dentro da fenda em cruz (0.89 mm abaixo do topo dos quadrantes)
  const crossFloor = new THREE.Mesh(new THREE.CylinderGeometry(rotorR * 0.92, rotorR * 0.92, 0.02, 28), slotFloorMat);
  crossFloor.position.y = baseDiscH + 0.01;
  rotor.add(crossFloor);

  // 4 quadrantes (fatias de pizza) com paredes verticais nítidas formando a fenda em cruz 0.64 × 0.89 mm
  const hs = slotW / 2;
  const angOff = Math.asin(Math.min(0.85, hs / rotorR));
  for (let q = 0; q < 4; q++) {
    const a0 = q * (Math.PI / 2) + angOff;
    const a1 = (q + 1) * (Math.PI / 2) - angOff;
    const cornerX = (q === 0 || q === 3 ? 1 : -1) * hs;
    const cornerY = (q === 0 || q === 1 ? 1 : -1) * hs;
    const s = new THREE.Shape();
    s.moveTo(cornerX, cornerY);
    s.lineTo(Math.cos(a0) * rotorR, Math.sin(a0) * rotorR);
    s.absarc(0, 0, rotorR, a0, a1, false);
    s.lineTo(cornerX, cornerY);
    s.closePath();

    const bevel = 0.03;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: slotD - bevel * 2,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: 14
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, baseDiscH + bevel, 0);
    const wedge = new THREE.Mesh(geo, rotorMat);
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    rotor.add(wedge);
  }
  rotor.position.set(0, totalH - rotorRecess - slotD - baseDiscH, rotorZ);
  group.add(rotor);

  // 4) 3 pinos em triângulo (pinagem 3362P): Ø0.46 mm (r=0.23), comp. 5.46 mm abaixo da base
  // Pinos 1 e 3 a 3.53 mm da borda frontal (+3.495 -> z = -0.035); pino 2 a +2.54 mm atrás (z = -2.575)
  const z13 = dTotal / 2 - 3.53;
  const pins = [
    { name: "1", x: -PITCH, z: z13 },
    { name: "3", x: PITCH,  z: z13 },
    { name: "2", x: 0,      z: z13 - PITCH }
  ];
  for (const p of pins) group.add(buildStraightPin(p.x, p.z, standoffH + 0.20, 5.46, 0.23));

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    rotor.rotation.y = -(p - 0.5) * (Math.PI * 1.5); // 270°
  };
  setPosition(position);

  group.userData = {
    kind: "trimpot",
    package: "trimpot_3362p",
    label: `Trimpot 3362P ${value} (${code})`,
    position,
    setPosition,
    pins
  };
  return group;
}

/* 7c. Trimpot Aberto RM065 (Horizontal ou Vertical — cotas datasheet: 6.50×7.20 mm, H=7.70 mm, pinos 5.00×5.00 mm) */
function createTrimpotRM0653D({ value = "10k", code = "103", position = 0.5, vertical = false } = {}) {
  const group = new THREE.Group();
  const blueMat = new THREE.MeshPhysicalMaterial({
    color: vertical ? 0x1b4fd1 : 0x2a88db,
    roughness: 0.34,
    metalness: 0.03,
    clearcoat: 0.22
  });
  const whiteMat = matMattePlastic(0xefede4);
  const slotMat = matMattePlastic(0xc8c5b8);
  const leadMat = matLeadMetal();

  // Subconjunto da cabeça: corpo azul em D (6.50 × 7.20 × 2.00 mm: R=3.25 mm em -Z, 3.95 mm até borda plana +Z)
  const head = new THREE.Group();
  const bodyR = 3.25;     // largura total = 6.50 mm
  const bodyBack = 3.95;  // distância do centro do rotor até a face plana dos pinos 1 e 3
  const baseH = 2.00;

  // ExtrudeGeometry no plano XY com rotateX(-PI/2): shapeY = -z
  // Semicírculo R=3.25 mm no lado -Z (shapeY = +3.25) e face plana em +Z (shapeY = -3.95)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-bodyR, -bodyBack);
  bodyShape.lineTo(bodyR, -bodyBack);
  bodyShape.lineTo(bodyR, 0);
  bodyShape.absarc(0, 0, bodyR, 0, Math.PI, false);
  bodyShape.lineTo(-bodyR, -bodyBack);
  bodyShape.closePath();

  const baseGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: baseH,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 2,
    curveSegments: 24
  });
  baseGeo.rotateX(-Math.PI / 2);
  const baseBlock = new THREE.Mesh(baseGeo, blueMat);
  baseBlock.position.y = 0.08;
  baseBlock.castShadow = true;
  baseBlock.receiveShadow = true;
  head.add(baseBlock);

  // Anel / colar circular azul superior (0.30 mm) + batente plano na frente (+Z)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.96, 3.04, 0.32, 28), blueMat);
  collar.position.y = baseH + 0.16;
  head.add(collar);
  const stopLedge = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 0.62), blueMat);
  stopLedge.position.set(0, baseH + 0.22, 2.75);
  head.add(stopLedge);

  // Rebite/arruela metálica central na face inferior do corpo azul (visível na vista lateral do datasheet)
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(1.80, 1.80, 0.42, 20), leadMat);
  rivet.position.y = -0.21;
  head.add(rivet);

  // Rotor branco circular (Ø5.40 mm, altura 2.10 mm) com fenda em cruz real assimétrica: 1.00 mm (X) × 0.80 mm (Z)
  const rotor = new THREE.Group();
  const rotorR = 2.70;
  const rotorH = 2.10;
  const rBaseH = 0.72;
  const rWedgeH = rotorH - rBaseH;
  const slotX = 0.80; // fenda vertical na vista superior (cota 0.80 mm)
  const slotZ = 1.00; // fenda horizontal na vista superior (cota 1.00 mm)

  const rotorBase = new THREE.Mesh(new THREE.CylinderGeometry(rotorR, rotorR, rBaseH, 28), whiteMat);
  rotorBase.position.y = rBaseH / 2;
  rotor.add(rotorBase);
  const slotFloor = new THREE.Mesh(new THREE.CylinderGeometry(rotorR * 0.90, rotorR * 0.90, 0.06, 24), slotMat);
  slotFloor.position.y = rBaseH + 0.02;
  rotor.add(slotFloor);

  const hx = slotX / 2;
  const hz = slotZ / 2;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const aStart = Math.atan2(sy * hz, sx * Math.sqrt(Math.max(0.01, rotorR * rotorR - hz * hz)));
    const aEnd   = Math.atan2(sy * Math.sqrt(Math.max(0.01, rotorR * rotorR - hx * hx)), sx * hx);
    const a0 = sx * sy > 0 ? aStart : aEnd;
    const a1 = sx * sy > 0 ? aEnd : aStart;
    const qShape = new THREE.Shape();
    qShape.moveTo(sx * hx, sy * hz);
    qShape.lineTo(Math.cos(a0) * rotorR, Math.sin(a0) * rotorR);
    qShape.absarc(0, 0, rotorR, a0, a1, false);
    qShape.lineTo(sx * hx, sy * hz);
    qShape.closePath();
    const qGeo = new THREE.ExtrudeGeometry(qShape, {
      depth: rWedgeH,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 2,
      curveSegments: 10
    });
    qGeo.rotateX(-Math.PI / 2);
    qGeo.translate(0, rBaseH, 0);
    const wedge = new THREE.Mesh(qGeo, whiteMat);
    wedge.castShadow = true;
    rotor.add(wedge);
  }

  // Ressaltos laterais do ponteiro do rotor
  for (const sx of [-1, 1]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.72), whiteMat);
    tab.position.set(sx * 2.55, 0.42, 0.70);
    rotor.add(tab);
  }
  const rotorTex = createTrimpotRm065RotorTexture(code);
  const rotorLbl = new THREE.Mesh(
    new THREE.CircleGeometry(rotorR - 0.04, 24),
    new THREE.MeshStandardMaterial({ map: rotorTex, transparent: true, roughness: 0.5, depthWrite: false })
  );
  rotorLbl.rotation.x = -Math.PI / 2;
  rotorLbl.position.y = rotorH + 0.06;
  rotor.add(rotorLbl);

  rotor.position.y = baseH + 0.30; // topo do rotor em baseH + 0.30 + 2.10 = 4.40 mm acima da base do corpo
  head.add(rotor);

  // Helper: cria fita metálica estampada seguindo uma polilinha 2D no plano (Z, Y), centrada em X
  const buildStampedLeg = (ptsZY, widthX, thick = 0.32) => {
    const g = new THREE.Group();
    for (let i = 0; i < ptsZY.length - 1; i++) {
      const [z0, y0] = ptsZY[i];
      const [z1, y1] = ptsZY[i + 1];
      const dz = z1 - z0, dy = y1 - y0;
      const len = Math.hypot(dz, dy);
      if (len < 1e-4) continue;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(widthX, len + thick * 0.45, thick), leadMat);
      seg.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2);
      seg.rotation.x = Math.atan2(dz, dy);
      seg.castShadow = true;
      g.add(seg);
    }
    return g;
  };

  let pins;
  if (!vertical) {
    // Montagem HORIZONTAL (ajuste por cima):
    // Altura total acima do plano da PCB (y=0) = 3.30 + 4.40 = 7.70 mm; pernas descem 4.00 mm (y = -4.00)
    const liftY = 3.30;
    head.position.y = liftY;
    group.add(head);

    // Footprint oficial do datasheet: 5.00 × 5.00 mm (pinos 1 e 3 em ±2.50, +2.50; pino 2 em 0, -2.50)
    pins = [
      { name: "1", x: -2.50, z:  2.50 },
      { name: "3", x:  2.50, z:  2.50 },
      { name: "2", x:  0.00, z: -2.50 }
    ];

    // Pinos 1 e 3: abraçam a borda +Z (z=3.95), dobram para dentro até z=2.50 e fazem curva snap-in até y=-4.00
    const frontLegPts = [
      [3.95, liftY + 1.55],
      [3.95, 1.85],
      [2.50, 1.85],
      [2.50, 0.00],
      [2.82, -1.10],
      [2.88, -1.95],
      [2.50, -3.05],
      [2.50, -4.00]
    ];
    for (const sx of [-1, 1]) {
      // Aba larga na dobra superior + perna estampada fina abaixo do ombro
      const upperStrap = buildStampedLeg(frontLegPts.slice(0, 4), 1.30, 0.34);
      const lowerPin   = buildStampedLeg(frontLegPts.slice(3),    0.72, 0.30);
      upperStrap.position.x = sx * 2.50;
      lowerPin.position.x   = sx * 2.50;
      group.add(upperStrap, lowerPin);
    }

    // Pino 2 (cursor, em z = -2.50): desce reto sob a base com reforço externo e curva snap-in até y = -4.00
    const backLegPts = [
      [-2.50, liftY + 0.10],
      [-2.50, 0.00],
      [-2.82, -1.10],
      [-2.88, -1.95],
      [-2.50, -3.05],
      [-2.50, -4.00]
    ];
    const backUpper = buildStampedLeg(backLegPts.slice(0, 2), 1.35, 0.34);
    const backLower = buildStampedLeg(backLegPts.slice(1),    0.72, 0.30);
    const backRib = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.75, 0.32), leadMat);
    backRib.position.set(0, 1.45, -2.76);
    group.add(backUpper, backLower, backRib);
  } else {
    // Montagem VERTICAL (cotas exatas datasheet: 6.50 × 7.80 × 5.20 mm, centro do rotor em y=4.50 mm,
    // pernas descem 3.50 mm abaixo da PCB, footprint 5.00 × 2.50 mm)
    const liftY = 4.50; // centro do rotor em 4.50 mm -> topo arredondado em 4.50 + 3.25 = 7.75 mm (7.8 ± 0.5)
    head.rotation.x = Math.PI / 2; // local +Y -> +Z (rotor frontal), local -Z (topo redondo) -> +Y
    head.position.set(0, liftY, -2.35); // espessura total Z: rebite traseiro (-2.77) até rotor (+2.05) ≈ 4.9 mm
    group.add(head);

    // Footprint oficial do datasheet vertical: 5.00 × 2.50 mm (3 furos Ø1.0 mm)
    pins = [
      { name: "1", x: -2.50, z:  0.00 },
      { name: "3", x:  2.50, z:  0.00 },
      { name: "2", x:  0.00, z: -2.50 }
    ];

    // Pinos 1 e 3 (frontais): saem sob a base azul, dobram para frente (+Z) com dobra snap-in e descem 3.50 mm
    const vertFrontLegPts = [
      [-1.35,  0.65],
      [-0.75,  0.00],
      [ 0.25, -1.25],
      [ 0.00, -2.10],
      [ 0.00, -3.50]
    ];
    for (const sx of [-1, 1]) {
      const upper = buildStampedLeg(vertFrontLegPts.slice(0, 2), 1.40, 0.32);
      const lower = buildStampedLeg(vertFrontLegPts.slice(1),    0.80, 0.30);
      upper.position.x = sx * 2.50;
      lower.position.x = sx * 2.50;
      group.add(upper, lower);
    }

    // Pino 2 (traseiro, z = -2.50): sai da face traseira, curva snap-in e desce 3.50 mm
    const vertBackLegPts = [
      [-2.45,  1.20],
      [-2.45,  0.00],
      [-2.78, -1.15],
      [-2.50, -2.10],
      [-2.50, -3.50]
    ];
    const backUpper = buildStampedLeg(vertBackLegPts.slice(0, 2), 1.25, 0.32);
    const backLower = buildStampedLeg(vertBackLegPts.slice(1),    0.80, 0.30);
    group.add(backUpper, backLower);
  }

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    rotor.rotation.y = -(p - 0.5) * (Math.PI * 1.5); // 270°
  };
  setPosition(position);

  group.userData = {
    kind: "trimpot",
    package: vertical ? "rm065_vertical" : "rm065_horizontal",
    label: `Trimpot RM065 ${vertical ? "Vertical" : "Horizontal"} ${value} (${code})`,
    position,
    setPosition,
    pins
  };
  return group;
}

/* -------------------- 8. CRISTAL OSCILADOR METÁLICO HC-49S (16 MHz) -------------------- */
export function createCrystalHC49S3D({ freq = "16.000", brand = "YXC" } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do invólucro HC-49S (low-profile): 11.0 × 4.6 × 3.5 mm
  const canLen = 10.6;
  const canWid = 4.4;
  const canH = 3.35;
  const flangeLen = 11.35;
  const flangeWid = 4.95;
  const flangeH = 0.52;
  const baseY = 0.55;

  const makeStadiumShape = (len, wid) => {
    const r = wid / 2;
    const halfStraight = Math.max(0.01, (len - wid) / 2);
    const s = new THREE.Shape();
    s.absarc(halfStraight, 0, r, -Math.PI / 2, Math.PI / 2, false);
    s.absarc(-halfStraight, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
    s.closePath();
    return s;
  };

  const nickelMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8dde4,
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.22,
    clearcoatRoughness: 0.18
  });
  const glassSealMat = new THREE.MeshPhysicalMaterial({
    color: 0x161920,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.85
  });

  // 1) Flange inferior frisado/crimpado (base da cápsula hermética)
  const flangeGeo = new THREE.ExtrudeGeometry(makeStadiumShape(flangeLen, flangeWid), {
    depth: flangeH,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.09,
    bevelSegments: 2,
    curveSegments: 24
  });
  flangeGeo.rotateX(-Math.PI / 2);
  const flange = new THREE.Mesh(flangeGeo, nickelMat);
  flange.position.y = baseY;
  flange.castShadow = true;
  flange.receiveShadow = true;
  group.add(flange);

  // 2) Cápsula metálica superior oblonga (stadium) com borda superior chanfrada
  const canGeo = new THREE.ExtrudeGeometry(makeStadiumShape(canLen, canWid), {
    depth: canH - flangeH,
    bevelEnabled: true,
    bevelThickness: 0.24,
    bevelSize: 0.22,
    bevelSegments: 4,
    curveSegments: 24
  });
  canGeo.rotateX(-Math.PI / 2);
  const can = new THREE.Mesh(canGeo, nickelMat);
  can.position.y = baseY + flangeH;
  can.castShadow = true;
  can.receiveShadow = true;
  group.add(can);

  // 3) Gravação a laser no topo (YXC / 16.000)
  const topTex = createCrystalTopTexture(freq, brand);
  const topLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(canLen - 0.8, canWid - 0.55),
    new THREE.MeshStandardMaterial({
      map: topTex,
      transparent: true,
      roughness: 0.35,
      metalness: 0.45,
      depthWrite: false
    })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.y = baseY + canH + 0.25;
  group.add(topLbl);

  // 4) Isoladores de vidro herméticos inferiores (glass-to-metal seal) + 2 terminais retos (passo 5.08 mm = 2 furos)
  const px = PITCH; // ±2.54 mm (encaixe exato em 2 furos da protoboard; real 4.88 mm)
  for (const sx of [-1, 1]) {
    const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.30, 16), glassSealMat);
    bead.position.set(sx * px, baseY - 0.05, 0);
    group.add(bead);
    group.add(buildStraightPin(sx * px, 0, baseY - 0.05, 4.4, 0.22));
  }

  group.userData = {
    kind: "crystal",
    package: "hc49s",
    freq,
    label: `Cristal Oscilador HC-49S ${freq} MHz`,
    pins: [
      { name: "XTAL1", x: -px, z: 0 },
      { name: "XTAL2", x: px, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 9. FUSÍVEL DE VIDRO 5×20 mm COM SUPORTE PCB (Clipes de Mola) -------------------- */
export function createGlassFuse3D({ rating = "2A 250V", withHolder = true } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do cartucho 5×20 mm: Ø 5.0 mm × 20.0 mm de comprimento total
  const fuseR = 2.5;
  const fuseLen = 20.0;
  const capLen = 4.6;
  const glassLen = fuseLen - capLen * 2 + 0.8; // entra ligeiramente nas tampas metálicas
  const centerY = withHolder ? 5.2 : 3.2;

  const nickelCapMat = new THREE.MeshPhysicalMaterial({
    color: 0xdce2ea,
    metalness: 0.94,
    roughness: 0.20,
    clearcoat: 0.25
  });
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.90,
    roughness: 0.28
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.05,
    metalness: 0.0,
    transmission: 0.90,
    thickness: 1.4,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.30,
    depthWrite: false
  });
  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.95,
    roughness: 0.18
  });

  // 1) Filamento metálico interno fino levemente inclinado de tampa a tampa (super característico!)
  const filPts = [
    new THREE.Vector3(-(fuseLen / 2 - capLen + 0.5), centerY - 0.35, -0.25),
    new THREE.Vector3(0, centerY + 0.08, 0.10),
    new THREE.Vector3(fuseLen / 2 - capLen + 0.5, centerY + 0.38, 0.25)
  ];
  const filCurve = new THREE.CatmullRomCurve3(filPts);
  const filament = new THREE.Mesh(new THREE.TubeGeometry(filCurve, 18, 0.11, 8, false), filamentMat);
  filament.renderOrder = 1;
  group.add(filament);

  // 2) Tampas metálicas niqueladas nas duas extremidades (Ø 5.15 mm × 4.6 mm)
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(fuseR + 0.08, fuseR + 0.08, capLen, 28), nickelCapMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(sx * (fuseLen / 2 - capLen / 2), centerY, 0);
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);

    // Anel interno escuro de solda/vedação dentro da tampa
    const innerRing = new THREE.Mesh(
      new THREE.CylinderGeometry(fuseR - 0.12, fuseR - 0.12, 0.3, 20),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.4 })
    );
    innerRing.rotation.z = Math.PI / 2;
    innerRing.position.set(sx * (fuseLen / 2 - capLen + 0.15), centerY, 0);
    group.add(innerRing);
  }

  // 3) Tubo de vidro borossilicato transparente no centro
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(fuseR - 0.05, fuseR - 0.05, glassLen, 32, 1, true), glassMat);
  glass.rotation.z = Math.PI / 2;
  glass.position.set(0, centerY, 0);
  glass.renderOrder = 3;
  group.add(glass);

  // 4) Suporte PCB: 2 clipes metálicos de mola em U abraçando as tampas (passo 15.24 mm = 6 furos)
  const px = PITCH * 3; // ±7.62 mm (alinhado exatamente às tampas metálicas do fusível 20 mm)
  if (withHolder) {
    const clipW = 4.2;
    const jawT = 0.36;
    for (const sx of [-1, 1]) {
      const cx = sx * px;
      const clipGrp = new THREE.Group();
      clipGrp.position.set(cx, 0, 0);

      // Base plana do clipe apoiada acima da placa
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(clipW, 0.45, 5.8), clipMat);
      saddle.position.y = 1.6;
      saddle.castShadow = true;
      clipGrp.add(saddle);

      // 2 garras laterais curvas abraçando o cilindro Ø 5.15 mm + abas superiores abertas de encaixe
      for (const sz of [-1, 1]) {
        const jawShape = new THREE.Shape();
        const rIn = fuseR + 0.10;
        const rOut = rIn + jawT;
        // Perfil no plano ZY (x = Z, y = Y)
        jawShape.moveTo(sz * 2.1, 1.7);
        jawShape.lineTo(sz * rOut, centerY - 1.6);
        jawShape.lineTo(sz * (rOut + 0.12), centerY + 0.9);
        jawShape.lineTo(sz * (rOut + 0.72), centerY + 2.55); // aba superior aberta
        jawShape.lineTo(sz * (rIn + 0.55), centerY + 2.72);
        jawShape.lineTo(sz * rIn, centerY + 0.95);
        jawShape.lineTo(sz * (rIn - 0.08), centerY - 1.5);
        jawShape.lineTo(sz * 1.65, 1.7);
        jawShape.closePath();

        const jawGeo = new THREE.ExtrudeGeometry(jawShape, {
          depth: clipW,
          bevelEnabled: false
        });
        jawGeo.rotateY(Math.PI / 2);
        jawGeo.translate(-clipW / 2, 0, 0);
        const jaw = new THREE.Mesh(jawGeo, clipMat);
        jaw.castShadow = true;
        clipGrp.add(jaw);
      }

      // Batente axial externo impedindo o fusível de escorregar para fora
      const stopTab = new THREE.Mesh(new THREE.BoxGeometry(0.40, 4.4, 2.8), clipMat);
      stopTab.position.set(sx * (clipW / 2 + 0.55), centerY - 0.6, 0);
      clipGrp.add(stopTab);

      // Pino/aba metálica de solda PCB descendo para a protoboard
      const pinTab = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 1.15), clipMat);
      pinTab.position.set(0, -0.9, 0);
      clipGrp.add(pinTab);

      group.add(clipGrp);
    }
  } else {
    for (const sx of [-1, 1]) {
      group.add(buildStraightPin(sx * px, 0, centerY - fuseR, 6.2, 0.30));
    }
  }

  group.userData = {
    kind: "fuse",
    package: "fuse_5x20",
    rating,
    label: `Fusível de Vidro 5×20 mm ${rating}${withHolder ? " c/ Suporte" : ""}`,
    pins: [
      { name: "F1", x: -px, z: 0 },
      { name: "F2", x: px, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 10. POTENCIÔMETRO ROTATIVO DE PAINEL WH148 (Família 1 kΩ – 1 MΩ) -------------------- */
export const WH148_STANDARD_VALUES = [
  // Curva B — Linear (série comercial completa WH148 simples 3 pinos)
  { code: "B1K",   taper: "B", taperLabel: "Linear",       ohms: 1e3,   display: "1 kΩ" },
  { code: "B2K",   taper: "B", taperLabel: "Linear",       ohms: 2e3,   display: "2 kΩ" },
  { code: "B5K",   taper: "B", taperLabel: "Linear",       ohms: 5e3,   display: "5 kΩ" },
  { code: "B10K",  taper: "B", taperLabel: "Linear",       ohms: 10e3,  display: "10 kΩ" },
  { code: "B20K",  taper: "B", taperLabel: "Linear",       ohms: 20e3,  display: "20 kΩ" },
  { code: "B50K",  taper: "B", taperLabel: "Linear",       ohms: 50e3,  display: "50 kΩ" },
  { code: "B100K", taper: "B", taperLabel: "Linear",       ohms: 100e3, display: "100 kΩ" },
  { code: "B250K", taper: "B", taperLabel: "Linear",       ohms: 250e3, display: "250 kΩ" },
  { code: "B500K", taper: "B", taperLabel: "Linear",       ohms: 500e3, display: "500 kΩ" },
  { code: "B1M",   taper: "B", taperLabel: "Linear",       ohms: 1e6,   display: "1 MΩ" },
  // Curva A — Logarítmica / Áudio (mesmo corpo WH148 3 pinos)
  { code: "A10K",  taper: "A", taperLabel: "Log/Áudio",    ohms: 10e3,  display: "10 kΩ" },
  { code: "A50K",  taper: "A", taperLabel: "Log/Áudio",    ohms: 50e3,  display: "50 kΩ" },
  { code: "A100K", taper: "A", taperLabel: "Log/Áudio",    ohms: 100e3, display: "100 kΩ" },
  { code: "A500K", taper: "A", taperLabel: "Log/Áudio",    ohms: 500e3, display: "500 kΩ" }
];

const WH148_TAPER_LABELS = { A: "Log/Áudio", B: "Linear", C: "Antilog" };

export function parseWh148Spec(rawValue = "B10K", fallbackTaper = "B") {
  const str = String(rawValue ?? "B10K").trim().toUpperCase();
  const m = /^([ABC])\s*(.+)$/.exec(str);
  const taper = m ? m[1] : (WH148_TAPER_LABELS[String(fallbackTaper || "B").toUpperCase()] ? String(fallbackTaper).toUpperCase() : "B");
  const numPart = m ? m[2] : str;
  const ohms = Math.max(100, parseSpiceValue(numPart, 10e3));
  let shortVal;
  let display;
  if (ohms >= 1e6) {
    const v = +(ohms / 1e6).toFixed(2);
    shortVal = `${v}M`;
    display = `${v} MΩ`;
  } else if (ohms >= 1e3) {
    const v = +(ohms / 1e3).toFixed(2);
    shortVal = `${v}K`;
    display = `${v} kΩ`;
  } else {
    const v = Math.round(ohms);
    shortVal = `${v}R`;
    display = `${v} Ω`;
  }
  return {
    code: `${taper}${shortVal}`,
    taper,
    taperLabel: WH148_TAPER_LABELS[taper] || "Linear",
    ohms,
    display
  };
}

export function createPotentiometerWH1483D({
  value = "B10K",
  taper,
  position = 0.5,
  withKnob = false,
  knobColor = "#181b22"
} = {}) {
  const group = new THREE.Group();
  let spec = parseWh148Spec(value, taper);
  // Dimensões do desenho técnico WH148 (idênticas para toda a faixa 1 kΩ – 2 MΩ simples 3 pinos):
  // Carcaça metálica Ø16.90 mm, profundidade traseira total 9.30 mm (copo 7.30 mm + placa fenolite 1.45 mm + flange frontal 0.55 mm)
  // Bucha roscada M7×0.75 (Ø7.0 × 6.50 mm) + trava antirrotação (dist. 7.80 mm, 1.20 × 2.80 × 2.00 mm)
  // Eixo partido recartilhado T18 (Ø6.0 mm, fenda 1.1 mm), terminais retos radiais passo 5.00 mm, comprimento livre 4.00 mm
  const baseY = 0.0;
  const R = 8.45;     // Ø 16.90 mm
  const canH = 7.30;  // copo traseiro estampado em aço zincado bicromatizado
  const boardT = 1.45;
  const collarH = 0.55;
  const mountY = baseY + canH + boardT + collarH; // 9.30 mm (superfície de montagem no painel)

  const zincMat = new THREE.MeshStandardMaterial({ color: 0xcbb268, metalness: 0.86, roughness: 0.28 });
  const backTex = createWh148BackTexture(spec.code);
  const backCapMat = new THREE.MeshStandardMaterial({ map: backTex, metalness: 0.84, roughness: 0.30 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd6dce4, metalness: 0.90, roughness: 0.22 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0xe2e7ee, metalness: 0.93, roughness: 0.18 });
  const phenMat = new THREE.MeshStandardMaterial({ color: 0xb6601e, roughness: 0.48, metalness: 0.04 });
  const leadMat = matLeadMetal();
  const holeMat = matHoleInterior();

  // 1) Carcaça metálica cilíndrica traseira (copo estampado com borda arredondada + marcação traseira)
  const canProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(R - 1.15, 0.0),
    new THREE.Vector2(R - 0.55, 0.18),
    new THREE.Vector2(R - 0.12, 0.65),
    new THREE.Vector2(R, 1.35),
    new THREE.Vector2(R, canH),
    new THREE.Vector2(R - 0.55, canH)
  ];
  const can = new THREE.Mesh(new THREE.LatheGeometry(canProfile, 40), zincMat);
  can.position.y = baseY;
  can.castShadow = true;
  can.receiveShadow = true;
  group.add(can);

  // Face traseira plana com marcação estampada (ex: B10K / WH148)
  const backDisc = new THREE.Mesh(new THREE.CircleGeometry(R - 1.12, 36), backCapMat);
  backDisc.rotation.x = Math.PI / 2;
  backDisc.position.y = baseY - 0.015;
  group.add(backDisc);

  // 2) Placa de fenolite âmbar/caramelo com extensão frontal (+Z) e 3 furos passantes reais para os ilhós
  const pinXs = [-5.0, 0, 5.0]; // passo 5.00 mm (datasheet WH148)
  const rivetZ = 10.15;
  const apronFrontZ = 12.35;
  const apronHalfW = 7.35;
  const boardShape = new THREE.Shape();
  // Em Shape 2D antes de rotateX(-PI/2): (x, y) -> mundo (x, 0, -y), logo -y = +Z
  const arcStart = Math.asin(-3.6 / (R + 0.4)); // ângulo lateral onde a aba se une ao disco
  boardShape.absarc(0, 0, R + 0.42, arcStart, Math.PI - arcStart, false);
  boardShape.lineTo(-apronHalfW, -(apronFrontZ - 0.65));
  boardShape.quadraticCurveTo(-apronHalfW, -apronFrontZ, -apronHalfW + 0.65, -apronFrontZ);
  boardShape.lineTo(apronHalfW - 0.65, -apronFrontZ);
  boardShape.quadraticCurveTo(apronHalfW, -apronFrontZ, apronHalfW, -(apronFrontZ - 0.65));
  boardShape.closePath();

  // 3 furos reais passantes na fenolite para os ilhós rebitados
  for (const px of pinXs) {
    const h = new THREE.Path();
    h.absarc(px, -rivetZ, 0.78, 0, Math.PI * 2, true);
    boardShape.holes.push(h);
  }

  const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: boardT,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 1,
    curveSegments: 32
  });
  boardGeo.rotateX(-Math.PI / 2);
  boardGeo.translate(0, baseY + canH, 0);
  const board = new THREE.Mesh(boardGeo, phenMat);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  // 3) Flange frontal metálico estampado + 4 garras dobradas do copo + trava antirrotação (7.80 mm)
  const boardTopY = baseY + canH + boardT;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.65, R - 0.35, collarH, 32), steelMat);
  collar.position.y = boardTopY + collarH / 2;
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(collar);

  // 4 garras metálicas dobradas abraçando a borda da placa de fenolite
  for (const ang of [0.46, 2.68, 3.62, 5.82]) {
    const tabGrp = new THREE.Group();
    tabGrp.rotation.y = -ang;
    const sideArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, boardT + collarH + 0.55, 2.1), zincMat);
    sideArm.position.set(R + 0.36, boardTopY - boardT / 2 + 0.15, 0);
    const topBend = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 2.1), zincMat);
    topBend.position.set(R - 0.25, mountY + 0.16, 0);
    tabGrp.add(sideArm, topBend);
    group.add(tabGrp);
  }

  // Trava antirrotação à esquerda (-X): distância 7.80 mm, espessura 1.20 mm, largura 2.80 mm, altura 2.00 mm
  const antiRotBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 2.8), steelMat);
  antiRotBase.position.set(-7.45, boardTopY + collarH / 2, 0);
  const antiRotLug = new THREE.Mesh(new THREE.BoxGeometry(1.20, 2.00, 2.80), steelMat);
  antiRotLug.position.set(-7.80, mountY + 1.00, 0);
  antiRotLug.castShadow = true;
  group.add(antiRotBase, antiRotLug);

  // 4) Bucha roscada oca M7×0.75 (Ø7.0 × 6.50 mm) + arruela plana + porca sextavada (furos M7 reais)
  const bushH = 6.50;
  const bushProfile = [
    new THREE.Vector2(3.04, 0.0),
    new THREE.Vector2(3.32, 0.0),
    new THREE.Vector2(3.32, bushH - 0.35),
    new THREE.Vector2(3.10, bushH),
    new THREE.Vector2(3.04, bushH),
    new THREE.Vector2(3.04, 0.0)
  ];
  const bush = new THREE.Mesh(new THREE.LatheGeometry(bushProfile, 32), steelMat);
  bush.position.y = mountY;
  bush.castShadow = true;
  group.add(bush);

  // Rosca fina M7×0.75 (passo 0.75 mm, diâmetro externo Ø7.0 mm)
  for (let yOff = 0.65; yOff <= bushH - 0.55; yOff += 0.75) {
    const thread = new THREE.Mesh(new THREE.TorusGeometry(3.36, 0.14, 8, 28), steelMat);
    thread.rotation.x = Math.PI / 2;
    thread.position.y = mountY + yOff;
    group.add(thread);
  }

  // Arruela plana M7 com furo central real
  const washerShape = new THREE.Shape();
  washerShape.absarc(0, 0, 5.85, 0, Math.PI * 2, false);
  const washerHole = new THREE.Path();
  washerHole.absarc(0, 0, 3.56, 0, Math.PI * 2, true);
  washerShape.holes.push(washerHole);
  const washerGeo = new THREE.ExtrudeGeometry(washerShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
    curveSegments: 32
  });
  washerGeo.rotateX(-Math.PI / 2);
  washerGeo.translate(0, 0.04, 0);
  const washer = new THREE.Mesh(washerGeo, steelMat);
  washer.position.y = mountY + 0.04;
  washer.castShadow = true;
  group.add(washer);

  // Porca sextavada M7 (10.0 mm entre faces planas) com furo central real
  const nutShape = new THREE.Shape();
  const nutR = 5.77; // 10.0 mm entre faces planas
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const nx = Math.cos(a) * nutR;
    const ny = Math.sin(a) * nutR;
    if (i === 0) nutShape.moveTo(nx, ny);
    else nutShape.lineTo(nx, ny);
  }
  nutShape.closePath();
  const nutHole = new THREE.Path();
  nutHole.absarc(0, 0, 3.54, 0, Math.PI * 2, true);
  nutShape.holes.push(nutHole);
  const nutGeo = new THREE.ExtrudeGeometry(nutShape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 24
  });
  nutGeo.rotateX(-Math.PI / 2);
  nutGeo.translate(0, 0.14, 0);
  const nut = new THREE.Mesh(nutGeo, steelMat);
  nut.position.y = mountY + 0.58;
  nut.castShadow = true;
  nut.receiveShadow = true;
  group.add(nut);

  // 5) Eixo giratório recartilhado partido T18 (Ø6.0 mm, 18 estrias integradas na malha, 270° via setPosition)
  const shaftGrp = new THREE.Group();
  shaftGrp.position.y = mountY + bushH;
  const shaftH = 10.0; // bucha 6.5 + eixo 10.0 = 16.5 mm (proporção fiel à foto WH148)
  const shaftR = 3.0;  // Ø 6.0 mm
  const neckH = 1.6;

  // Colar inferior liso encaixado dentro da bucha M7
  const shaftNeck = new THREE.Mesh(new THREE.CylinderGeometry(shaftR - 0.12, shaftR - 0.12, neckH + 0.8, 28), shaftMat);
  shaftNeck.position.y = (neckH - 0.8) / 2;
  shaftGrp.add(shaftNeck);

  // 2 metades do eixo partido com 18 estrias longitudinais (T18) esculpidas no contorno + chanfro sutil no topo
  const gapHalf = 0.58; // fenda central ~1.04 mm após bevel
  const startAng = Math.asin(gapHalf / (shaftR - 0.22));
  const teeth = 18;
  const rPeak = shaftR - 0.06;
  const rValley = shaftR - 0.30;

  for (const side of [1, -1]) {
    const aMin = side > 0 ? startAng : Math.PI + startAng;
    const aMax = side > 0 ? Math.PI - startAng : Math.PI * 2 - startAng;
    const halfShape = new THREE.Shape();
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const a = aMin + (i / steps) * (aMax - aMin);
      // Onda senoidal suave de 18 dentes ao longo do arco
      const wave = 0.5 + 0.5 * Math.cos(a * teeth);
      const r = (i === 0 || i === steps) ? (shaftR - 0.20) : (rValley + (rPeak - rValley) * wave);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) halfShape.moveTo(x, y);
      else halfShape.lineTo(x, y);
    }
    halfShape.closePath();

    const halfGeo = new THREE.ExtrudeGeometry(halfShape, {
      depth: shaftH - neckH - 0.14,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.06,
      bevelSegments: 1
    });
    halfGeo.rotateX(-Math.PI / 2);
    halfGeo.translate(0, neckH, 0);
    const half = new THREE.Mesh(halfGeo, shaftMat);
    half.castShadow = true;
    half.receiveShadow = true;
    shaftGrp.add(half);
  }

  // Knob preto canelado WH148 com ponteiro branco opcional
  if (withKnob) {
    const knobMat = matMattePlastic(new THREE.Color(knobColor).getHex());
    const pointerMat = matMattePlastic(0xf8fafc);
    const knobH = 12.2;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 7.6, 2.2, 32), knobMat);
    skirt.position.y = 1.4;
    skirt.castShadow = true;
    shaftGrp.add(skirt);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.8, knobH - 2.0, 24), knobMat);
    body.position.y = 2.4 + (knobH - 2.0) / 2;
    body.castShadow = true;
    shaftGrp.add(body);
    for (let r = 0; r < 14; r++) {
      const a = (r / 14) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.BoxGeometry(0.65, knobH - 3.0, 0.55), knobMat);
      flute.position.set(Math.cos(a) * 6.2, 2.6 + (knobH - 3.0) / 2, Math.sin(a) * 6.2);
      flute.rotation.y = -a;
      shaftGrp.add(flute);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.7, 4.7, 0.45, 24), pointerMat);
    cap.position.y = knobH + 0.35;
    shaftGrp.add(cap);
    const ptr = new THREE.Mesh(new THREE.BoxGeometry(1.15, knobH - 2.2, 1.3), pointerMat);
    ptr.position.set(0, 2.6 + (knobH - 2.2) / 2, -5.85);
    ptr.rotation.x = 0.11;
    shaftGrp.add(ptr);
  }
  group.add(shaftGrp);

  // 6) 3 ilhós rebitados ocos na face superior + 3 terminais retos estampados (com furo retangular real, passo 5.00 mm)
  // Geometria do terminal estampado inferior (base larga com furo do rebite + furo retangular + pino estreito 4.0 mm)
  const lugT = 0.36;
  const padShape = new THREE.Shape();
  // Coordenadas 2D (x, y) -> após rotateX(PI/2), y mapeia para +Z
  padShape.moveTo(-1.35, 8.85);
  padShape.lineTo(1.35, 8.85);
  padShape.lineTo(1.35, 13.05);
  padShape.lineTo(-1.35, 13.05);
  padShape.closePath();
  // Furo circular do ilhó rebitado
  const padRivetHole = new THREE.Path();
  padRivetHole.absarc(0, rivetZ, 0.72, 0, Math.PI * 2, true);
  padShape.holes.push(padRivetHole);
  // Furo retangular estampado na base do terminal (visível na foto traseira)
  const padSlot = new THREE.Path();
  padSlot.moveTo(-0.52, 11.45);
  padSlot.lineTo(0.52, 11.45);
  padSlot.lineTo(0.52, 12.35);
  padSlot.lineTo(-0.52, 12.35);
  padSlot.closePath();
  padShape.holes.push(padSlot);
  const padGeo = new THREE.ExtrudeGeometry(padShape, { depth: lugT, bevelEnabled: false, curveSegments: 14 });
  padGeo.rotateX(Math.PI / 2);

  // Geometria da ponta reta do terminal (comprimento 4.00 mm, largura 1.15 mm, ponta arredondada)
  const tipLen = 4.00;
  const tipShape = new THREE.Shape();
  tipShape.moveTo(-0.58, 0);
  tipShape.lineTo(0.58, 0);
  tipShape.lineTo(0.58, tipLen - 0.55);
  tipShape.quadraticCurveTo(0.58, tipLen, 0.0, tipLen);
  tipShape.quadraticCurveTo(-0.58, tipLen, -0.58, tipLen - 0.55);
  tipShape.closePath();
  const tipGeo = new THREE.ExtrudeGeometry(tipShape, { depth: lugT, bevelEnabled: false, curveSegments: 10 });
  tipGeo.rotateX(Math.PI / 2);

  // Ilhó metálico oco (anel enrolado no topo da placa de fenolite)
  const eyeletShape = new THREE.Shape();
  eyeletShape.absarc(0, 0, 1.48, 0, Math.PI * 2, false);
  const eyeletHole = new THREE.Path();
  eyeletHole.absarc(0, 0, 0.72, 0, Math.PI * 2, true);
  eyeletShape.holes.push(eyeletHole);
  const eyeletGeo = new THREE.ExtrudeGeometry(eyeletShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 20
  });
  eyeletGeo.rotateX(-Math.PI / 2);

  const boardBotY = baseY + canH;
  const pinStepY = boardBotY - 1.10; // degrau suave para o pino PCB (conforme vista lateral)
  const pinTipZ = 13.05 + 0.55 + tipLen; // ~17.60 mm

  pinXs.forEach((px) => {
    // Ilhó oco superior + luva interna do rebite atravessando a fenolite
    const eyelet = new THREE.Mesh(eyeletGeo, steelMat);
    eyelet.position.set(px, boardTopY + 0.08, rivetZ);
    eyelet.castShadow = true;
    group.add(eyelet);

    const rivetBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, boardT + 0.35, 16, 1, true), steelMat);
    rivetBarrel.material = steelMat.clone();
    rivetBarrel.material.side = THREE.DoubleSide;
    rivetBarrel.position.set(px, boardBotY + boardT / 2, rivetZ);
    group.add(rivetBarrel);

    // Base estampada do terminal na face inferior da fenolite
    const pad = new THREE.Mesh(padGeo, leadMat);
    pad.position.set(px, boardBotY - 0.02, 0);
    pad.castShadow = true;
    group.add(pad);

    // Degrau inclinado ligando a base estampada ao pino reto PCB
    const jogLen = Math.hypot(0.58, boardBotY - 0.20 - pinStepY);
    const jog = new THREE.Mesh(new THREE.BoxGeometry(1.16, lugT, jogLen), leadMat);
    jog.position.set(px, (boardBotY - 0.20 + pinStepY) / 2, 13.05 + 0.28);
    jog.rotation.x = Math.atan2(boardBotY - 0.20 - pinStepY, 0.58);
    group.add(jog);

    // Pino reto PCB de 4.00 mm
    const tip = new THREE.Mesh(tipGeo, leadMat);
    tip.position.set(px, pinStepY + lugT / 2, 13.05 + 0.55);
    tip.castShadow = true;
    group.add(tip);
  });

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    shaftGrp.rotation.y = -(p - 0.5) * (Math.PI * 1.5); // 270°
  };

  // Troca dinâmica da resistência/curva sem remodelar a geometria (atualiza apenas a textura traseira e metadados elétricos)
  const setValue = (newValue, newTaper) => {
    spec = parseWh148Spec(newValue, newTaper ?? spec.taper);
    backCapMat.map = createWh148BackTexture(spec.code);
    backCapMat.needsUpdate = true;
    group.userData.value = spec.code;
    group.userData.taper = spec.taper;
    group.userData.resistanceOhms = spec.ohms;
    group.userData.label = `Potenciômetro Rotativo ${spec.code} (${spec.display} ${spec.taperLabel})${withKnob ? " c/ Knob" : " — WH148"}`;
    return spec;
  };

  // Calcula R(1-W) e R(W-3) para integração direta com simulador elétrico (respeitando curva A/B/C)
  const getSplitResistance = (p = group.userData.position) => {
    const pos = Math.max(0, Math.min(1, Number(p) || 0));
    let ratio = pos;
    if (spec.taper === "A") {
      // Curva logarítmica/áudio padrão (~15% da resistência total no meio do curso)
      ratio = (Math.pow(10, 2 * pos) - 1) / 99;
    } else if (spec.taper === "C") {
      // Curva antilogarítmica / reversa
      ratio = 1 - (Math.pow(10, 2 * (1 - pos)) - 1) / 99;
    }
    const r1W = spec.ohms * ratio;
    const rW3 = spec.ohms * (1 - ratio);
    return { r1W, rW3, ratio, totalOhms: spec.ohms, taper: spec.taper };
  };

  group.userData = {
    kind: "potentiometer",
    package: withKnob ? "wh148_knob" : "wh148",
    value: spec.code,
    taper: spec.taper,
    resistanceOhms: spec.ohms,
    availableValues: WH148_STANDARD_VALUES,
    label: `Potenciômetro Rotativo ${spec.code} (${spec.display} ${spec.taperLabel})${withKnob ? " c/ Knob" : " — WH148"}`,
    position,
    setPosition,
    setValue,
    getSplitResistance,
    pins: [
      { name: "1", x: pinXs[0], z: pinTipZ },
      { name: "W", x: pinXs[1], z: pinTipZ },
      { name: "3", x: pinXs[2], z: pinTipZ }
    ]
  };
  setPosition(position);
  return group;
}

/* -------------------- 10. ENCODER ROTATIVO EC11 (c/ Chave e Eixo D Giratório) -------------------- */
export function createRotaryEncoderEC113D({ position = 0.0 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do EC11: corpo 12.0 × 12.4 × 6.5 mm, bucha M7 (Ø 7.0 × 5.0 mm), eixo D Ø 6.0 × 14.5 mm
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.28 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.22 });
  const baseMat = matMattePlastic(0x1e4fa3);
  const leadMat = matLeadMetal();

  const w = 12.0, d = 12.4, baseH = 2.0, topH = 4.5;
  const totalBodyH = baseH + topH;

  // 1) Base isolante azul + carcaça superior metálica estampada
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, baseH, d), baseMat);
  base.position.set(0, baseH / 2, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const shell = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, topH, d + 0.2), steelMat);
  shell.position.set(0, baseH + topH / 2, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // 2 abas laterais robustas de fixação mecânica na PCB
  for (const sx of [-1, 1]) {
    const lugTop = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.2, 3.0), steelMat);
    lugTop.position.set(sx * (w / 2 + 0.35), baseH + 0.8, 0);
    group.add(lugTop);
    const lugPin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.2, 2.2), steelMat);
    lugPin.position.set(sx * (w / 2 + 0.45), -0.4, 0);
    group.add(lugPin);
  }

  // 2) Bucha roscada M7 + arruela + porca sextavada
  const bushR = 3.5, bushH = 5.0;
  const bushing = new THREE.Mesh(new THREE.CylinderGeometry(bushR, bushR, bushH, 28), steelMat);
  bushing.position.y = totalBodyH + bushH / 2;
  bushing.castShadow = true;
  group.add(bushing);

  for (let i = 0; i < 6; i++) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(bushR + 0.03, 0.09, 6, 24), steelMat);
    groove.rotation.x = Math.PI / 2;
    groove.position.y = totalBodyH + 0.7 + i * 0.72;
    group.add(groove);
  }

  const washer = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.55, 28), steelMat);
  washer.position.y = totalBodyH + 0.28;
  group.add(washer);

  const nut = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 2.1, 6), steelMat);
  nut.position.y = totalBodyH + 1.6;
  nut.castShadow = true;
  group.add(nut);

  // 3) Eixo D (Ø 6.0 mm, altura 14.5 mm acima da bucha) giratório via setPosition
  const shaftGrp = new THREE.Group();
  shaftGrp.position.y = totalBodyH + bushH;
  const shaftR = 3.0;
  const roundH = 4.5, dCutH = 10.0;

  // Base cilíndrica do eixo
  const shaftBase = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, roundH, 28), shaftMat);
  shaftBase.position.y = roundH / 2;
  shaftBase.castShadow = true;
  shaftGrp.add(shaftBase);

  // Topo em D (cilindro chanfrado plano de um lado)
  const dShape = new THREE.Shape();
  const flatZ = 1.50; // distância do centro até o corte plano (altura total 4.50 mm)
  const cutAng = Math.acos(flatZ / shaftR);
  dShape.absarc(0, 0, shaftR, cutAng, Math.PI * 2 - cutAng, false);
  dShape.closePath();
  const dGeo = new THREE.ExtrudeGeometry(dShape, {
    depth: dCutH,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.18,
    bevelSegments: 2,
    curveSegments: 24
  });
  dGeo.rotateX(-Math.PI / 2);
  dGeo.translate(0, roundH, 0);
  const dShaft = new THREE.Mesh(dGeo, shaftMat);
  dShaft.castShadow = true;
  shaftGrp.add(dShaft);

  // Marcação sutil de índice no topo do eixo para visualizar facilmente a rotação
  const idxMark = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 2.4), matMattePlastic(0x1e293b));
  idxMark.position.set(0, roundH + dCutH + 0.22, -0.8);
  shaftGrp.add(idxMark);

  group.add(shaftGrp);

  // 4) 3 pinos frontais do encoder (A, C, B - passo 2.54 mm) e 2 pinos traseiros da chave (SW1, SW2 - passo 5.08 mm)
  const encXs = [-PITCH, 0, PITCH];
  const encZ = 6.35;
  encXs.forEach((px) => {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 4.6, 0.35), leadMat);
    pin.position.set(px, -1.6, encZ);
    group.add(pin);
  });

  const swXs = [-PITCH, PITCH];
  const swZ = -6.35;
  swXs.forEach((px) => {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 4.6, 0.35), leadMat);
    pin.position.set(px, -1.6, swZ);
    group.add(pin);
  });

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    shaftGrp.rotation.y = -p * Math.PI * 2; // rotação contínua 360°
  };
  setPosition(position);

  group.userData = {
    kind: "encoder",
    package: "ec11",
    label: "Encoder Rotativo EC11 (c/ Botão)",
    position,
    setPosition,
    pins: [
      { name: "A", x: encXs[0], z: encZ },
      { name: "C", x: encXs[1], z: encZ },
      { name: "B", x: encXs[2], z: encZ },
      { name: "SW1", x: swXs[0], z: swZ },
      { name: "SW2", x: swXs[1], z: swZ }
    ]
  };
  return group;
}
