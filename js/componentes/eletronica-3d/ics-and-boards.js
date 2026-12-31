/* =========================================================================
   SPICE Studio 3D — ics-and-boards.js
   CIs DIP paramétricos, chaves físicas, relé, fontes, Arduino Uno e
   Protoboard (830 / 400 pontos com InstancedMesh) em Three.js puro.
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";
import {
  PITCH,
  matLeadMetal,
  matGoldMetal,
  matAluminum,
  matDarkIron,
  matEpoxyBlack,
  matMattePlastic,
  matGlossPlastic,
  matBreadboardBody,
  matHoleInterior,
  matPcbSubstrate,
  matWireInsulation,
  buildStraightPin,
  buildDrilledPcb
} from "./materials.js";
import {
  createICTopTexture,
  createBoxLabelTexture,
  createRelayTopTexture,
  createBattery9VTexture,
  createMB102PcbTexture,
  createSmdCapTopTexture,
  createArduinoUnoPcbTexture,
  createBreadboardTopTexture,
  createBuzzerTopTexture,
  createDipSwitchTopTexture,
  createHcSr04FrontTexture,
  createTransducerMeshTexture,
  createServoLabelTexture,
  createLcd16x2ScreenTexture,
  createOled096ScreenTexture,
  createOled096PcbTexture,
  createArduinoNanoPcbTexture,
  createKeypad4x4Texture,
  createRockerTopTexture,
  createUsbCBreakoutPcbTexture,
  createStepperLabelTexture,
  createJoystickPcbTexture,
  createEsp32ShieldTexture,
  createEsp32ModulePcbTexture,
  createEsp32DevKitPcbTexture,
  createPirHCSR501TopTexture,
  createPirHCSR501BottomTexture,
  createTp4056PcbTexture,
  createBattery18650Texture,
  createCoolerHubTexture,
  createMts102PlateTexture
} from "./textures.js";

/* -------------------- Auxiliar: Geometrias contínuas de pino DIP (JEDEC MS-001) -------------------- */
function createDipPinGeometries(bodyHalfD, rowHalfZ, pinExitY) {
  const t = 0.28;            // espessura da chapa metálica do terminal
  const wWide = 1.32;        // largura do ombro superior (1.4 ± 0.1 mm no datasheet)
  const wNarrow = 0.48;      // largura do pino estreito de inserção (~0.46 mm)
  const rOut = 0.42;         // raio externo da dobra de 90°
  const rIn = rOut - t;      // raio interno concêntrico (espessura constante)

  const zIn = bodyHalfD - 0.35;       // embutido na lateral do corpo epóxi
  const zOuter = rowHalfZ + t / 2;
  const zInner = rowHalfZ - t / 2;
  const yTop = pinExitY + t / 2;
  const yBotH = pinExitY - t / 2;
  const yShoulderBot = 0.65;          // batente (standoff) logo abaixo da base do corpo
  const yTaperEnd = 0.15;             // fim do afunilamento
  const yPinEnd = -3.45;              // inserção na protoboard
  const yTip = -3.80;                 // ponta chanfrada

  // 1) Peça única contínua: saída horizontal + curva suave de 90° + ombro vertical largo
  const bendShape = new THREE.Shape();
  bendShape.moveTo(zIn, yTop);
  bendShape.lineTo(zOuter - rOut, yTop);
  bendShape.absarc(zOuter - rOut, yTop - rOut, rOut, Math.PI / 2, 0, true);
  bendShape.lineTo(zOuter, yShoulderBot);
  bendShape.lineTo(zInner, yShoulderBot);
  bendShape.lineTo(zInner, yBotH - rIn);
  bendShape.absarc(zInner - rIn, yBotH - rIn, rIn, 0, Math.PI / 2, false);
  bendShape.lineTo(zIn, yBotH);
  bendShape.closePath();

  const upperGeo = new THREE.ExtrudeGeometry(bendShape, {
    depth: wWide,
    bevelEnabled: false,
    curveSegments: 10
  });
  upperGeo.translate(0, 0, -wWide / 2);
  // Mapeia (x_shape -> +Z, y_shape -> +Y, z_extrude -> -X)
  upperGeo.rotateY(-Math.PI / 2);

  // 2) Pescoço afunilado + pino fino vertical + ponta chanfrada (coplanar em Z = rowHalfZ)
  const hw = wWide / 2;
  const hn = wNarrow / 2;
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-hw, yShoulderBot + 0.04);
  lowerShape.lineTo(hw, yShoulderBot + 0.04);
  lowerShape.lineTo(hn, yTaperEnd);
  lowerShape.lineTo(hn, yPinEnd);
  lowerShape.lineTo(hn * 0.52, yTip);
  lowerShape.lineTo(-hn * 0.52, yTip);
  lowerShape.lineTo(-hn, yPinEnd);
  lowerShape.lineTo(-hn, yTaperEnd);
  lowerShape.closePath();

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: t,
    bevelEnabled: false
  });
  lowerGeo.translate(0, 0, rowHalfZ - t / 2);

  return { upperGeo, lowerGeo };
}

/* -------------------- 1. CI DIP PARAMÉTRICO (DIP-8, 14, 16, 20, 28) -------------------- */
export function createDipIC3D({
  partName = "NE555",
  pinsCount = 8,
  subtitle = "PD26B",
  wide = false // false = 7.62 mm (3×PITCH, padrão DIP-8..28 estreito); true = 15.24 mm (6×PITCH)
} = {}) {
  const group = new THREE.Group();
  const n = Math.max(4, Math.round(pinsCount / 2) * 2);
  const perSide = n / 2;
  const rowHalfZ = (wide ? 3 : 1.5) * PITCH; // 3.81 mm → 7.62 mm entre fileiras (encaixa na valeta da protoboard!)

  // Dimensões nominais JEDEC MS-001 (comprimento D por contagem de pinos, largura E1 e altura A2)
  const JEDEC_MS001_BODY_W = { 8: 9.27, 14: 19.05, 16: 19.30, 18: 22.86, 20: 26.16, 24: 31.75, 28: 35.56, 40: 52.07 };
  const bodyW = JEDEC_MS001_BODY_W[n] || ((perSide - 1) * PITCH + 2.54);
  const bodyD = wide ? 13.97 : 6.35;
  const bodyH = 3.30;
  const bodyY = 0.90; // folga realista (standoff) acima da protoboard (altura montada 4.20 mm)
  const splitH = bodyH * 0.48;
  const pinExitY = bodyY + splitH;

  const epoxyMat = matEpoxyBlack();
  const bevelXY = 0.22;
  const notchR = 0.85;

  // 1) Metade inferior do corpo epóxi (chanfro trapezoidal para baixo)
  const botShape = new THREE.Shape();
  const hw = bodyW / 2 - bevelXY;
  const hd = bodyD / 2 - bevelXY;
  botShape.moveTo(-hw, -hd);
  botShape.lineTo(hw, -hd);
  botShape.lineTo(hw, hd);
  botShape.lineTo(-hw, hd);
  botShape.closePath();

  const botDepth = splitH - 0.20;
  const botGeo = new THREE.ExtrudeGeometry(botShape, {
    depth: botDepth,
    bevelEnabled: true,
    bevelSize: bevelXY,
    bevelThickness: 0.20,
    bevelSegments: 2
  });
  botGeo.rotateX(-Math.PI / 2);
  const botMesh = new THREE.Mesh(botGeo, epoxyMat);
  botMesh.position.y = bodyY + 0.20;
  botMesh.castShadow = true;
  botMesh.receiveShadow = true;
  group.add(botMesh);

  // 2) Metade superior do corpo epóxi com ENTALHE SEMICIRCULAR CÔNCAVO (notch real em -X)
  const topShape = new THREE.Shape();
  topShape.moveTo(-hw, -hd);
  topShape.lineTo(hw, -hd);
  topShape.lineTo(hw, hd);
  topShape.lineTo(-hw, hd);
  topShape.lineTo(-hw, notchR);
  // Recorte semicircular para DENTRO do corpo no lado esquerdo (pino 1)
  topShape.absarc(-hw, 0, notchR, Math.PI / 2, -Math.PI / 2, true);
  topShape.lineTo(-hw, -hd);
  topShape.closePath();

  const topDepth = bodyH - splitH - 0.24;
  const topGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: topDepth,
    bevelEnabled: true,
    bevelSize: bevelXY,
    bevelThickness: 0.24,
    bevelSegments: 2,
    curveSegments: 18
  });
  topGeo.rotateX(-Math.PI / 2);
  const topMesh = new THREE.Mesh(topGeo, epoxyMat);
  topMesh.position.y = bodyY + splitH;
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  group.add(topMesh);

  // 3) Serigrafia superior plana (deslocada à direita do notch semicircular, proporção real sem esticar texto)
  const labelW = bodyW - notchR - bevelXY * 2 - 0.25;
  const labelD = bodyD - bevelXY * 2 - 0.25;
  const topTex = createICTopTexture(partName, subtitle, labelW / labelD);
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(labelW, labelD),
    new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.56, metalness: 0.05 })
  );
  labelPlane.rotation.x = -Math.PI / 2;
  labelPlane.position.set((notchR + 0.15) / 2, bodyY + bodyH + 0.012, 0);
  group.add(labelPlane);

  // 4) Pernas DIP contínuas e escalonadas (ombro + dobra 90° + afunilamento + pino fino)
  const pins = [];
  const leadMat = matLeadMetal();
  const { upperGeo, lowerGeo } = createDipPinGeometries(bodyD / 2, rowHalfZ, pinExitY);

  for (let i = 0; i < perSide; i++) {
    const x = (i - (perSide - 1) / 2) * PITCH;

    // Fileira inferior (pinos 1..perSide, z = +rowHalfZ)
    const pinBot = new THREE.Group();
    const uBot = new THREE.Mesh(upperGeo, leadMat);
    const lBot = new THREE.Mesh(lowerGeo, leadMat);
    uBot.castShadow = true;
    lBot.castShadow = true;
    pinBot.add(uBot, lBot);
    pinBot.position.x = x;
    group.add(pinBot);
    pins.push({ name: String(i + 1), x, z: rowHalfZ });

    // Fileira superior (pinos n..perSide+1, z = -rowHalfZ) — espelhada por rotação 180° em Y
    const pinTop = new THREE.Group();
    const uTop = new THREE.Mesh(upperGeo, leadMat);
    const lTop = new THREE.Mesh(lowerGeo, leadMat);
    uTop.castShadow = true;
    lTop.castShadow = true;
    pinTop.add(uTop, lTop);
    pinTop.position.x = x;
    pinTop.rotation.y = Math.PI;
    group.add(pinTop);
    pins.push({ name: String(n - i), x, z: -rowHalfZ });
  }

  group.userData = {
    kind: `dip_${n}`,
    package: `DIP-${n}`,
    label: `CI ${partName} (DIP-${n})`,
    pins
  };
  return group;
}

/* -------------------- Auxiliar: Retângulo 2D com cantos arredondados -------------------- */
function makeRoundedRectShape(w, d, r) {
  const hw = w / 2;
  const hd = d / 2;
  const cr = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  s.closePath();
  return s;
}

/* -------------------- Auxiliar: Terminal plano com dobra 90° + joelho elástico (Chave Táctil 6×6) -------------------- */
function createTactilePinGeometry(bodyHalfZ, pinZ) {
  const leadW = 0.72; // largura da tira metálica
  const t = 0.28;     // espessura da chapa
  const ht = t / 2;

  // Polilinha no plano (u = +Z, v = +Y): sai do corpo, dobra 90° e faz leve joelho elástico (snap-in)
  const rawPts = [
    new THREE.Vector2(bodyHalfZ - 0.35, 1.15),
    new THREE.Vector2(pinZ, 1.15),
    new THREE.Vector2(pinZ, -0.85),
    new THREE.Vector2(pinZ + 0.26, -1.55),
    new THREE.Vector2(pinZ, -2.25),
    new THREE.Vector2(pinZ, -3.75)
  ];

  // Suaviza cada quina com Bézier quadrática (filete real de dobra metálica)
  const pts = [rawPts[0]];
  const radii = [0.38, 0.32, 0.30, 0.32];
  for (let i = 1; i < rawPts.length - 1; i++) {
    const pPrev = rawPts[i - 1];
    const pCurr = rawPts[i];
    const pNext = rawPts[i + 1];
    const d1 = pCurr.clone().sub(pPrev);
    const d2 = pNext.clone().sub(pCurr);
    const len1 = d1.length();
    const len2 = d2.length();
    const cut = Math.min(radii[i - 1] || 0.3, len1 * 0.42, len2 * 0.42);
    const pA = pCurr.clone().addScaledVector(d1.normalize(), -cut);
    const pB = pCurr.clone().addScaledVector(d2.normalize(), cut);
    const segs = 6;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const mu = 1 - u;
      pts.push(new THREE.Vector2(
        mu * mu * pA.x + 2 * mu * u * pCurr.x + u * u * pB.x,
        mu * mu * pA.y + 2 * mu * u * pCurr.y + u * u * pB.y
      ));
    }
  }
  pts.push(rawPts[rawPts.length - 1]);

  const outer = [];
  const inner = [];
  for (let i = 0; i < pts.length; i++) {
    const pPrev = pts[Math.max(0, i - 1)];
    const pNext = pts[Math.min(pts.length - 1, i + 1)];
    const tang = pNext.clone().sub(pPrev).normalize();
    const norm = new THREE.Vector2(-tang.y, tang.x);
    outer.push(pts[i].clone().addScaledVector(norm, ht));
    inner.push(pts[i].clone().addScaledVector(norm, -ht));
  }

  const shape = new THREE.Shape();
  shape.moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i].x, outer[i].y);
  // Ponta chanfrada no final do pino
  shape.lineTo(pinZ + ht * 0.35, -4.05);
  shape.lineTo(pinZ - ht * 0.35, -4.05);
  for (let i = inner.length - 1; i >= 0; i--) shape.lineTo(inner[i].x, inner[i].y);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: leadW, bevelEnabled: false });
  geo.translate(0, 0, -leadW / 2);
  geo.rotateY(-Math.PI / 2); // u -> +Z, v -> +Y, depth -> X
  return geo;
}

/* -------------------- 2. CHAVE TÁCTIL 4 PINOS 6×6 mm (sw_man) -------------------- */
export function createTactileSwitch3D({ closed = false, capColor = 0x18181b } = {}) {
  const group = new THREE.Group();
  const bodySize = 6.0; // Omron B3F-1020: 6.0 × 6.0 mm, altura total 5.0 mm
  const bodyH = 3.05;
  const baseLift = 0.25;

  // 1) Corpo plástico preto com cantos arredondados
  const bodyGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(bodySize, bodySize, 0.45), {
    depth: bodyH,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 2
  });
  bodyGeo.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(bodyGeo, matMattePlastic(0x1f2229));
  base.position.y = baseLift;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 2) Tampa metálica estampada (aço inox/alumínio) com cantos chanfrados
  const coverGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(bodySize + 0.06, bodySize + 0.06, 0.55), {
    depth: 0.36,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 2
  });
  coverGeo.rotateX(-Math.PI / 2);
  const cover = new THREE.Mesh(coverGeo, matAluminum());
  cover.position.y = baseLift + bodyH + 0.04;
  cover.castShadow = true;
  group.add(cover);

  // 4 rebites termoplásticos pretos arredondados nos cantos
  const rivetMat = matMattePlastic(0x15171c);
  const rivetY = baseLift + bodyH + 0.44;
  for (const sx of [-2.25, 2.25]) {
    for (const sz of [-2.25, 2.25]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), rivetMat);
      rivet.scale.set(1.0, 0.48, 1.0);
      rivet.position.set(sx, rivetY, sz);
      group.add(rivet);
    }
  }

  // Anel/colarinho escuro central onde desliza o botão
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.92, 0.14, 24), matEpoxyBlack());
  ring.position.y = rivetY - 0.02;
  group.add(ring);

  // 3) Botão cilíndrico central com topo suavemente chanfrado (afunda ao clicar)
  const capGroup = new THREE.Group();
  const capMat = matGlossPlastic(capColor);
  const capCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.74, 1.30, 24), capMat);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.66, 0.20, 24), capMat);
  capTop.position.y = 0.75;
  capCyl.castShadow = true;
  capTop.castShadow = true;
  capGroup.add(capCyl, capTop);
  group.add(capGroup);

  // 4) 4 terminais planos dobrados saindo de dentro das laterais até a grade da protoboard
  const px = PITCH;       // 2.54 mm → 5.08 mm entre colunas
  const pz = PITCH * 1.5; // 3.81 mm → 7.62 mm (atravessa a valeta central da protoboard)
  const pinGeo = createTactilePinGeometry(bodySize / 2, pz);
  const leadMat = matLeadMetal();

  const pins = [
    { name: "1a", x: -px, z: -pz },
    { name: "1b", x: -px, z: pz },
    { name: "2a", x: px, z: -pz },
    { name: "2b", x: px, z: pz }
  ];
  for (const p of pins) {
    const leg = new THREE.Mesh(pinGeo, leadMat);
    leg.position.x = p.x;
    if (p.z < 0) leg.rotation.y = Math.PI;
    leg.castShadow = true;
    group.add(leg);
  }

  function setClosed(isClosed) {
    capGroup.position.y = isClosed ? 3.85 : 4.15; // topo em 5.00 mm (repouso) / 4.70 mm (acionado, curso 0.30 mm)
  }
  setClosed(closed);

  group.userData = {
    kind: "sw_man",
    package: "tactile_6x6",
    label: "Chave Táctil 6×6 mm",
    setClosed,
    pins
  };
  return group;
}

/* -------------------- 3. CHAVE DESLIZANTE SPDT 3 PINOS (Slide Switch) -------------------- */
export function createSlideSwitch3D({ closed = false } = {}) {
  const group = new THREE.Group();
  const w = 8.6, h = 3.5, d = 4.0; // SS-12D00G3 mini SPDT vertical
  const phenH = 0.85; // base isolante fenólica marrom embaixo

  // 1) Base inferior isolante de fenolite marrom-caramelo
  const phenBase = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.25, phenH, d - 0.25),
    matMattePlastic(0x8b5a2b)
  );
  phenBase.position.y = phenH / 2;
  group.add(phenBase);

  // 2) Carcaça metálica estampada em U invertido com bordas superiores arredondadas
  const shellProfile = makeRoundedRectShape(d, h, 0.55);
  const shellGeo = new THREE.ExtrudeGeometry(shellProfile, {
    depth: w,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 2
  });
  shellGeo.translate(0, 0, -w / 2);
  shellGeo.rotateY(Math.PI / 2); // d -> Z, h -> Y, w -> X
  const shell = new THREE.Mesh(shellGeo, matAluminum());
  shell.position.y = phenH * 0.55 + h / 2;
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // Pequenas linguetas metálicas de fixação nas extremidades da carcaça
  const tabGeo = new THREE.BoxGeometry(0.42, 1.0, 1.35);
  for (const sx of [-1, 1]) {
    const tab = new THREE.Mesh(tabGeo, matAluminum());
    tab.position.set(sx * (w / 2 + 0.06), 0.5, 0);
    group.add(tab);
  }

  // 3) Rasgo/canaleta escura rebaixada no topo onde corre a alavanca
  const topY = phenH * 0.55 + h + 0.06;
  const slot = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.22, 1.85), matEpoxyBlack());
  slot.position.y = topY;
  group.add(slot);

  // 4) Alavanca deslizante preta com ranhuras verticais de aderência
  const knobGroup = new THREE.Group();
  const knobMat = matMattePlastic(0x14171f);
  const knobMain = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.0, 1.75), knobMat);
  knobMain.castShadow = true;
  knobGroup.add(knobMain);

  // Ranhuras antiderrapantes nas faces frontal/traseira e topo da alavanca
  const ribGeo = new THREE.BoxGeometry(0.18, 2.85, 1.86);
  for (const rx of [-0.6, -0.2, 0.2, 0.6]) {
    const rib = new THREE.Mesh(ribGeo, matMattePlastic(0x272c36));
    rib.position.set(rx, 0.05, 0);
    knobGroup.add(rib);
  }
  group.add(knobGroup);

  // 5) 3 terminais planos retangulares com ponta chanfrada (passo 2.54 mm)
  const leadMat = matLeadMetal();
  const pinShape = new THREE.Shape();
  const pw = 0.66 / 2;
  pinShape.moveTo(-pw, 0.65);
  pinShape.lineTo(pw, 0.65);
  pinShape.lineTo(pw, -3.75);
  pinShape.lineTo(pw * 0.5, -4.15);
  pinShape.lineTo(-pw * 0.5, -4.15);
  pinShape.lineTo(-pw, -3.75);
  pinShape.closePath();
  const flatPinGeo = new THREE.ExtrudeGeometry(pinShape, { depth: 0.30, bevelEnabled: false });
  flatPinGeo.translate(0, 0, -0.15);

  const pins = [
    { name: "1", x: -PITCH, z: 0 },
    { name: "COM", x: 0, z: 0 },
    { name: "2", x: PITCH, z: 0 }
  ];
  for (const p of pins) {
    const leg = new THREE.Mesh(flatPinGeo, leadMat);
    leg.position.set(p.x, 0, p.z);
    leg.castShadow = true;
    group.add(leg);
  }

  function setClosed(isClosed) {
    knobGroup.position.set(isClosed ? 1.45 : -1.45, topY + 1.45, 0);
  }
  setClosed(closed);

  group.userData = {
    kind: "sw_man",
    package: "slide_spdt",
    label: "Chave Deslizante SPDT",
    setClosed,
    pins
  };
  return group;
}

/* -------------------- 4. RELÉ MINIATURA AZUL SONGLE SRD (SPDT 5 pinos) -------------------- */
export function createRelay3D({ voltage = "5V DC" } = {}) {
  const group = new THREE.Group();
  const w = 19.0, h = 15.0, d = 15.5; // dimensões reais do Songle SRD-xxVDC-SL-C
  const baseY = 0.55;
  const b = 0.35; // chanfro suave nas arestas da carcaça PBT
  const wallT = 0.55;
  const skirtH = 0.70;

  const pbtMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d68c8, // azul cobalto clássico Songle SRD
    roughness: 0.28,
    metalness: 0.03,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24
  });
  const dimpleMat = new THREE.MeshPhysicalMaterial({
    color: 0x1652a3,
    roughness: 0.36,
    metalness: 0.04,
    clearcoat: 0.25
  });
  const epoxyBottomMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c0f15,
    roughness: 0.16,
    metalness: 0.06,
    clearcoat: 0.68,
    clearcoatRoughness: 0.18
  });

  // 1) Carcaça superior em PBT azul com arestas suavemente arredondadas
  const bodyShape = makeRoundedRectShape(w - 2 * b, d - 2 * b, 0.35);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: h - skirtH - 2 * b,
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 3,
    curveSegments: 8
  });
  bodyGeo.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, pbtMat);
  body.position.y = baseY + skirtH + b;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2) Borda inferior da saia azul + selagem em resina epóxi preta brilhante rebaixada
  const skirtY = baseY + skirtH / 2 + 0.08;
  for (const sx of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(wallT, skirtH + 0.16, d - 0.2), pbtMat);
    sw.position.set(sx * (w / 2 - wallT / 2), skirtY, 0);
    group.add(sw);
  }
  for (const sz of [-1, 1]) {
    const fw = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, skirtH + 0.16, wallT), pbtMat);
    fw.position.set(0, skirtY, sz * (d / 2 - wallT / 2));
    group.add(fw);
  }
  // 4 micro-apoios nos cantos inferiores da carcaça
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 1.1), pbtMat);
      pad.position.set(sx * (w / 2 - 0.65), baseY - 0.1, sz * (d / 2 - 0.65));
      group.add(pad);
    }
  }
  // Base preta de encapsulamento epóxi (rebaixada 0.35 mm dentro da saia azul)
  const epoxyBase = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * wallT + 0.05, 0.6, d - 2 * wallT + 0.05), epoxyBottomMat);
  epoxyBase.position.y = baseY + skirtH - 0.12;
  group.add(epoxyBase);

  // 3) Detalhes moldados no topo: covinha central do injetor + pino de vedação no canto superior direito
  const topY = baseY + h;
  const centerDimple = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.95, 0.12, 18), dimpleMat);
  centerDimple.position.set(-0.2, topY - 0.02, -1.6);
  const ventDimple = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.90, 0.12, 18), dimpleMat);
  ventDimple.position.set(w / 2 - 2.3, topY - 0.02, -d / 2 + 2.0);
  group.add(centerDimple, ventDimple);

  // 4) Serigrafia branca SONGLE / 10A / SRD-xxVDC-SL-C rente ao topo
  const topTex = createRelayTopTexture(voltage);
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 1.4, d - 1.4),
    new THREE.MeshStandardMaterial({
      map: topTex,
      transparent: true,
      roughness: 0.40,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    })
  );
  labelPlane.rotation.x = -Math.PI / 2;
  labelPlane.position.y = topY + 0.03;
  group.add(labelPlane);

  // 5) 5 terminais metálicos achatados (lâminas estampadas com ponta chanfrada — layout SPDT SRD-SL-C)
  const leadMat = matLeadMetal();
  const pinTopY = baseY + 0.45;
  const pinLen = 3.55; // estende-se abaixo de y = 0 para encaixe na PCB/protoboard
  const addBladePin = (px, pz, bladeW, bladeT, rotY = 0) => {
    const g = new THREE.Group();
    const shaftH = pinLen - 0.65;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(bladeW, shaftH, bladeT), leadMat);
    shaft.position.y = pinTopY - shaftH / 2;
    shaft.castShadow = true;
    // Ponta chanfrada trapezoidal
    const tipGeo = new THREE.CylinderGeometry(bladeW * 0.48, bladeW * 0.24, 0.65, 4);
    tipGeo.rotateY(Math.PI / 4);
    tipGeo.scale(1.0, 1.0, bladeT / bladeW);
    const tip = new THREE.Mesh(tipGeo, leadMat);
    tip.position.y = pinTopY - shaftH - 0.325;
    g.add(shaft, tip);
    g.position.set(px, 0, pz);
    g.rotation.y = rotY;
    group.add(g);
  };

  const pins = [
    { name: "nc+", x: -PITCH * 3, z: -PITCH * 2 }, // Bobina 1
    { name: "nc-", x: -PITCH * 3, z: PITCH * 2 },  // Bobina 2
    { name: "com", x: -PITCH * 3 + 0.4, z: 0 },    // Comum (central, lâmina mais larga)
    { name: "n+",  x: PITCH * 3, z: -PITCH * 2 },  // Contato NF (NC)
    { name: "n-",  x: PITCH * 3, z: PITCH * 2 }    // Contato NA (NO)
  ];
  for (const p of pins) {
    const isCom = p.name === "com";
    addBladePin(p.x, p.z, isCom ? 1.10 : 0.85, isCom ? 0.42 : 0.36, isCom ? Math.PI / 2 : 0);
  }

  group.userData = {
    kind: "sw_v",
    package: "relay_srd",
    label: `Relé Miniatura ${voltage}`,
    pins
  };
  return group;
}

/* -------------------- 5. BATERIA 9V ALCALINA COM CLIP E FIOS (vsource) -------------------- */
export function createBattery9V3D({ voltage = "9V" } = {}) {
  const group = new THREE.Group();
  const w = 26.5, h = 17.5, d = 45.0; // proporções IEC 6LR61 / PP3 deitada sobre a bancada
  const cornerR = 2.6;
  const splitZ = -d / 2 + d * 0.29;   // divisão cobre (29%) / preto (71%)
  const centerY = h / 2;

  const bodyShape = makeRoundedRectShape(w, h, cornerR);

  // 1) Seção traseira preta acetinada (71%) com bordas arredondadas
  const blackLen = d * 0.71;
  const blackGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: blackLen,
    bevelEnabled: true,
    bevelSize: 0.28,
    bevelThickness: 0.35,
    bevelSegments: 3,
    curveSegments: 16
  });
  const blackMat = new THREE.MeshPhysicalMaterial({
    color: 0x16181f,
    roughness: 0.30,
    metalness: 0.22,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22
  });
  const blackPart = new THREE.Mesh(blackGeo, blackMat);
  blackPart.position.set(0, centerY, splitZ);
  blackPart.castShadow = true;
  blackPart.receiveShadow = true;
  group.add(blackPart);

  // 2) Seção frontal cobre metálico escovado (29%)
  const copperLen = d * 0.29;
  const copperGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: copperLen,
    bevelEnabled: true,
    bevelSize: 0.28,
    bevelThickness: 0.35,
    bevelSegments: 3,
    curveSegments: 16
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xc87f39,
    roughness: 0.28,
    metalness: 0.84
  });
  const copperPart = new THREE.Mesh(copperGeo, copperMat);
  copperPart.position.set(0, centerY, -d / 2);
  copperPart.castShadow = true;
  copperPart.receiveShadow = true;
  group.add(copperPart);

  // 3) Frisos metálicos (crimped rims) nas tampas frontal e traseira
  const rimShape = makeRoundedRectShape(w - 0.5, h - 0.5, cornerR - 0.2);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: 0.55, bevelEnabled: false, curveSegments: 16 });
  const frontPlate = new THREE.Mesh(rimGeo, matEpoxyBlack());
  frontPlate.position.set(0, centerY, -d / 2 - 0.42);
  group.add(frontPlate);

  const backCap = new THREE.Mesh(rimGeo, matAluminum());
  backCap.position.set(0, centerY, d / 2 - 0.05);
  group.add(backCap);

  // 4) Rótulo superior impresso (ALKALINE / 9V / + −)
  const labelTex = createBattery9VTexture(voltage);
  const labelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w - cornerR * 1.5, d - 1.2),
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.32, metalness: 0.18 })
  );
  labelMesh.rotation.x = -Math.PI / 2;
  labelMesh.position.set(0, h + 0.30, 0);
  group.add(labelMesh);

  // 5) Terminais de pressão (snap terminals IEC 6F22: + circular à esquerda, − hexagonal à direita)
  const termMat = matAluminum();
  const posStud = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 2.8, 20), termMat);
  posStud.rotation.x = Math.PI / 2;
  posStud.position.set(-6.35, centerY, -d / 2 - 1.4);
  group.add(posStud);

  const negCup = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.8, 6), termMat);
  negCup.rotation.x = Math.PI / 2;
  negCup.position.set(6.35, centerY, -d / 2 - 1.4);
  group.add(negCup);

  // 6) Clipe conector 9V em cápsula arredondada encaixado nos terminais
  const clipShape = makeRoundedRectShape(23.2, 11.0, 5.2);
  const clipGeo = new THREE.ExtrudeGeometry(clipShape, {
    depth: 4.2,
    bevelEnabled: true,
    bevelSize: 0.35,
    bevelThickness: 0.35,
    bevelSegments: 3,
    curveSegments: 20
  });
  const clipMat = matMattePlastic(0x14171f);
  const clip = new THREE.Mesh(clipGeo, clipMat);
  clip.position.set(0, centerY, -d / 2 - 6.1);
  clip.castShadow = true;
  group.add(clip);

  // Dois relevos/rebites metálicos dos bornes internos na face traseira do clipe
  for (const bx of [-6.35, 6.35]) {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 0.55, 18), matMattePlastic(0x1f2430));
    boss.rotation.x = Math.PI / 2;
    boss.position.set(bx, centerY, -d / 2 - 6.45);
    group.add(boss);
  }

  // Pequeno alívio de tensão (strain relief) central na saída dos fios
  const relief = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 1.8), clipMat);
  relief.position.set(0, centerY, -d / 2 - 6.8);
  group.add(relief);

  // 7) Fios vermelho (+) e preto (−) em curva natural + pontas metálicas estanhadas
  const endZ = -d / 2 - 20;
  const wireCurve = (xStart, endX) =>
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(xStart, centerY, -d / 2 - 7.3),
      new THREE.Vector3(xStart * 1.15, centerY + 1.2, -d / 2 - 11.8),
      new THREE.Vector3(endX * 0.95, 5.8, -d / 2 - 17.5),
      new THREE.Vector3(endX, 1.4, endZ)
    ]);

  const redWire = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve(-1.3, -PITCH * 2), 28, 0.62, 10, false),
    matWireInsulation("#dc2626")
  );
  const blkWire = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve(1.3, PITCH * 2), 28, 0.62, 10, false),
    matWireInsulation("#1e293b")
  );
  redWire.castShadow = true;
  blkWire.castShadow = true;
  group.add(redWire, blkWire);

  // Pontas desencapadas estanhadas prontas para encaixar na protoboard
  group.add(buildStraightPin(-PITCH * 2, endZ, 1.5, 4.2, 0.30));
  group.add(buildStraightPin(PITCH * 2, endZ, 1.5, 4.2, 0.30));

  group.userData = {
    kind: "vsource",
    package: "battery_9v",
    label: `Bateria ${voltage}`,
    pins: [
      { name: "+", x: -PITCH * 2, z: endZ },
      { name: "-", x: PITCH * 2, z: endZ }
    ]
  };
  return group;
}

/* -------------------- 6. MÓDULO FONTE DE PROTOBOARD (MB102 / HW-131 — 32 × 24 × 53 mm) -------------------- */
export function createPowerSupplyModule3D({ voltage = "5V" } = {}) {
  const group = new THREE.Group();
  // Dimensões exatas solicitadas: 32.0 mm (L, eixo X) × 24.0 mm (A, eixo Y total) × 53.0 mm (C, eixo Z)
  // Pilha vertical (Y): pinos inferiores (-6.0..0) + isolador plástico (0..2.5) + PCB (2.5..4.1) + chave trava (4.1..18.0) = 24.0 mm
  const pcbW = 32.0, pcbD = 53.0, pcbH = 1.6;
  const hw = pcbW / 2, hd = pcbD / 2;
  const headerBaseH = 2.5;
  const pcbBotY = headerBaseH;          // y = 2.5 mm
  const pcbTopY = pcbBotY + pcbH;       // y = 4.1 mm

  // 1) PCB preta brilhante com recorte real das duas abas laterais (+X) dos barramentos (HW-131)
  // No plano XY antes de rotateX(-PI/2): shapeX = x, shapeY = -z
  const recX = hw - 3.6; // x = +12.4 mm na parte central recuada; abas vão até +16.0 mm
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-hw, -hd);            // (-16, z=+26.5)
  pcbShape.lineTo(hw - 1.5, -hd);       // chanfro canto (+14.5, z=+26.5)
  pcbShape.lineTo(hw, -hd + 1.5);       // (+16.0, z=+25.0)
  pcbShape.lineTo(hw, -18.0);           // fim da aba +Z (+16.0, z=+18.0)
  pcbShape.lineTo(recX, -15.2);         // rampa para o recuo central (+12.4, z=+15.2)
  pcbShape.lineTo(recX, 15.2);          // trecho central recuado (+12.4, z=-15.2)
  pcbShape.lineTo(hw, 18.0);            // início da aba -Z (+16.0, z=-18.0)
  pcbShape.lineTo(hw, hd - 1.5);        // (+16.0, z=-25.0)
  pcbShape.lineTo(hw - 1.5, hd);        // chanfro canto (+14.5, z=-26.5)
  pcbShape.lineTo(-hw, hd);             // (-16, z=-26.5)
  pcbShape.closePath();

  const pcbSideMat = matPcbSubstrate(0x101318);
  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, { depth: pcbH, bevelEnabled: false });
  pcbGeo.rotateX(-Math.PI / 2);
  pcbGeo.translate(0, pcbBotY, 0);
  const pcbMesh = new THREE.Mesh(pcbGeo, pcbSideMat);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  group.add(pcbMesh);

  // Face superior da PCB com serigrafia HW-131 e UVs normalizados 1:1 (sem distorção)
  const topGeo = new THREE.ShapeGeometry(pcbShape);
  topGeo.rotateX(-Math.PI / 2);
  const posAttr = topGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvArr[i * 2] = (vx + hw) / pcbW;
    uvArr[i * 2 + 1] = 1 - (vz + hd) / pcbD;
  }
  topGeo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  const topMat = new THREE.MeshPhysicalMaterial({
    map: createMB102PcbTexture(),
    roughness: 0.30,
    metalness: 0.08,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28
  });
  const pcbTopFace = new THREE.Mesh(topGeo, topMat);
  pcbTopFace.position.y = pcbTopY + 0.012;
  pcbTopFace.receiveShadow = true;
  group.add(pcbTopFace);

  const metalMat = matAluminum();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, metalness: 0.92, roughness: 0.22 });
  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const yellowHdrMat = matGlossPlastic(0xfacc15);
  const yellowCapMat = matGlossPlastic(0xfde047);

  // 2) Conector DC Jack P4 (5.5 × 2.5 mm) com boca circular REAL oca e pino central (canto -X, -Z)
  const jackGroup = new THREE.Group();
  const jW = 9.0, jH = 11.0, jL = 14.0;
  const jackPlastic = matMattePlastic(0x13161d);
  // Corpo traseiro com topo arredondado (barril típico DC-005)
  const jackBack = new THREE.Mesh(new THREE.BoxGeometry(jL - 3.0, jH - 3.2, jW), jackPlastic);
  jackBack.position.set(1.5, (jH - 3.2) / 2, 0);
  jackBack.castShadow = true;
  jackGroup.add(jackBack);
  const jackBarrel = new THREE.Mesh(new THREE.CylinderGeometry(jW / 2, jW / 2, jL - 3.0, 24), jackPlastic);
  jackBarrel.rotation.z = Math.PI / 2;
  jackBarrel.position.set(1.5, jH - jW / 2, 0);
  jackBarrel.castShadow = true;
  jackGroup.add(jackBarrel);

  // Moldura frontal (3.0 mm de profundidade) com furo circular REAL Ø6.0 mm
  const bezelShape = new THREE.Shape();
  bezelShape.moveTo(-jW / 2, 0);
  bezelShape.lineTo(jW / 2, 0);
  bezelShape.lineTo(jW / 2, jH);
  bezelShape.lineTo(-jW / 2, jH);
  bezelShape.closePath();
  const boreHole = new THREE.Path();
  boreHole.absarc(0, 6.2, 3.0, 0, Math.PI * 2, true);
  bezelShape.holes.push(boreHole);
  const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, { depth: 3.2, bevelEnabled: false, curveSegments: 24 });
  bezelGeo.rotateY(Math.PI / 2);
  bezelGeo.translate(-jL / 2, 0, 0);
  const jackBezel = new THREE.Mesh(bezelGeo, jackPlastic);
  jackBezel.castShadow = true;
  jackGroup.add(jackBezel);

  // Fundo escuro interno + pino central metálico Ø2.2 mm
  const jackInnerBack = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 0.3, 20), matMattePlastic(0x06070a));
  jackInnerBack.rotation.z = Math.PI / 2;
  jackInnerBack.position.set(-jL / 2 + 3.2, 6.2, 0);
  jackGroup.add(jackInnerBack);
  const jackPin = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.0, 16), chromeMat);
  jackPin.rotation.z = Math.PI / 2;
  jackPin.position.set(-jL / 2 + 1.8, 6.2, 0);
  jackGroup.add(jackPin);
  // Lingueta traseira de contato metálico
  const jackTab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.4, 2.8), metalMat);
  jackTab.position.set(jL / 2 + 0.25, 2.4, 0);
  jackGroup.add(jackTab);
  jackGroup.position.set(-8.6, pcbTopY, -18.2);
  group.add(jackGroup);

  // 3) Chave Liga/Desliga com trava (push-lock cinza claro + êmbolo branco -> topo em y = 18.0 mm -> altura total 24.0 mm!)
  const swGroup = new THREE.Group();
  const swBodyH = 8.4;
  const swCase = new THREE.Mesh(new THREE.BoxGeometry(8.2, swBodyH, 8.2), matMattePlastic(0xcbd5e1));
  swCase.position.y = swBodyH / 2;
  swCase.castShadow = true;
  swCase.receiveShadow = true;
  swGroup.add(swCase);
  // Base metálica escura inferior com abas laterais
  const swBase = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.4, 8.5), matDarkIron());
  swBase.position.y = 0.7;
  swGroup.add(swBase);
  // Colarinho rebaixado no topo + êmbolo branco quadrado (altura total acima da PCB = 13.9 mm)
  const swWell = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 4.6), matMattePlastic(0x64748b));
  swWell.position.y = swBodyH - 0.15;
  swGroup.add(swWell);
  const swBtn = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.5, 3.6), matGlossPlastic(0xf8fafc));
  swBtn.position.y = swBodyH + 5.5 / 2; // topo em 8.4 + 5.5 = 13.9 mm -> y = 18.0 mm
  swBtn.castShadow = true;
  swGroup.add(swBtn);
  swGroup.position.set(-10.2, pcbTopY, -8.8);
  group.add(swGroup);

  // 4) LED verde 3 mm translúcido com base flangeada + resistor SMD 0805 ao lado
  const ledCol = new THREE.Color(0x16a34a);
  const ledMat = new THREE.MeshPhysicalMaterial({
    color: ledCol,
    emissive: new THREE.Color(0x22c55e),
    emissiveIntensity: 1.4,
    roughness: 0.15,
    transmission: 0.48,
    transparent: true,
    opacity: 0.92
  });
  const ledBase = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.7, 20), ledMat);
  ledBase.position.set(-10.2, pcbTopY + 0.35, -1.2);
  const ledCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.0, 20), ledMat);
  ledCyl.position.set(-10.2, pcbTopY + 2.2, -1.2);
  const ledDome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), ledMat);
  ledDome.position.set(-10.2, pcbTopY + 3.7, -1.2);
  // Copa interna do LED visível por transparência
  const ledCore = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.2, 10), metalMat);
  ledCore.position.set(-10.2, pcbTopY + 1.6, -1.2);
  group.add(ledBase, ledCyl, ledDome, ledCore);

  // Resistor SMD 0805 do LED (entre LED e USB)
  const ledRes = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 2.0), darkMat);
  ledRes.position.set(-10.2, pcbTopY + 0.3, 3.2);
  group.add(ledRes);

  // 5) Capacitor eletrolítico de filtro (caneco preto brilhante Ø6.2 × 7.0 mm + tampa de alumínio com vinco)
  const capGroup = new THREE.Group();
  const capBody = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 6.7, 24), matGlossPlastic(0x11151c));
  capBody.position.y = 3.35;
  capBody.castShadow = true;
  capGroup.add(capBody);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.95, 0.35, 24), chromeMat);
  capTop.position.y = 6.82;
  capGroup.add(capTop);
  // Vinco em cruz (válvula de alívio) no topo metálico
  for (const rot of [0, Math.PI / 2]) {
    const score = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 0.16), matDarkIron());
    score.rotation.y = rot;
    score.position.y = 7.0;
    capGroup.add(score);
  }
  capGroup.position.set(-2.2, pcbTopY, -0.2);
  group.add(capGroup);

  // 6) Conector USB Tipo-A fêmea metálico REAL oco voltado para fora (-X)
  const usbGroup = new THREE.Group();
  const uL = 14.0, uH = 7.0, uW = 13.6, uWall = 0.55;
  // Carcaça metálica oca (ExtrudeGeometry com furo interno real)
  const usbOuter = new THREE.Shape();
  usbOuter.moveTo(-uW / 2, 0);
  usbOuter.lineTo(uW / 2, 0);
  usbOuter.lineTo(uW / 2, uH);
  usbOuter.lineTo(-uW / 2, uH);
  usbOuter.closePath();
  const usbInner = new THREE.Path();
  usbInner.moveTo(-uW / 2 + uWall, uWall);
  usbInner.lineTo(-uW / 2 + uWall, uH - uWall);
  usbInner.lineTo(uW / 2 - uWall, uH - uWall);
  usbInner.lineTo(uW / 2 - uWall, uWall);
  usbInner.closePath();
  usbOuter.holes.push(usbInner);

  const usbShellGeo = new THREE.ExtrudeGeometry(usbOuter, { depth: uL, bevelEnabled: false });
  usbShellGeo.rotateY(Math.PI / 2);
  usbShellGeo.translate(-uL / 2, 0, 0);
  const usbShell = new THREE.Mesh(usbShellGeo, chromeMat);
  usbShell.castShadow = true;
  usbShell.receiveShadow = true;
  usbGroup.add(usbShell);

  // Parede traseira fechada da carcaça USB (+X)
  const usbBack = new THREE.Mesh(new THREE.BoxGeometry(0.6, uH, uW), chromeMat);
  usbBack.position.set(uL / 2 - 0.3, uH / 2, 0);
  usbGroup.add(usbBack);

  // Lingueta plástica branca interna + 4 contatos dourados
  const usbTongue = new THREE.Mesh(new THREE.BoxGeometry(uL - 2.4, 1.5, 10.8), matMattePlastic(0xf1f5f9));
  usbTongue.position.set(0.6, 4.5, 0);
  usbGroup.add(usbTongue);
  for (const cz of [-3.5, -1.2, 1.2, 3.5]) {
    const contact = new THREE.Mesh(new THREE.BoxGeometry(uL - 3.6, 0.22, 0.85), goldMat);
    contact.position.set(0.2, 3.68, cz);
    usbGroup.add(contact);
  }

  // Dois recortes de mola estampados em "U" no topo da carcaça USB (muito característicos na foto)
  for (const sz of [-3.2, 3.2]) {
    const springSlot = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 2.6), matMattePlastic(0x1e293b));
    springSlot.position.set(-0.6, uH + 0.02, sz);
    const springTab = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.16, 1.6), chromeMat);
    springTab.position.set(-0.3, uH + 0.06, sz);
    usbGroup.add(springSlot, springTab);
  }
  // Abas laterais de fixação na PCB
  for (const sz of [-1, 1]) {
    const mountTab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 0.6), chromeMat);
    mountTab.position.set(-1.5, 0.6, sz * (uW / 2 + 0.3));
    usbGroup.add(mountTab);
  }
  usbGroup.position.set(-8.6, pcbTopY, 13.6);
  group.add(usbGroup);

  // 7) Dois reguladores lineares AMS1117-5.0 e AMS1117-3.3 (SOT-223) + 4 capacitores cerâmicos SMD
  for (const rz of [0.8, 9.6]) {
    const regBody = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.65, 6.5), darkMat);
    regBody.position.set(5.4, pcbTopY + 0.82, rz);
    regBody.castShadow = true;
    group.add(regBody);
    // Aba dissipadora metálica larga (lado -X)
    const regTab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 3.2), chromeMat);
    regTab.position.set(2.9, pcbTopY + 0.22, rz);
    group.add(regTab);
    // 3 terminais SMD prateados (lado +X)
    for (const lz of [-2.3, 0, 2.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.82), chromeMat);
      leg.position.set(7.8, pcbTopY + 0.22, rz + lz);
      group.add(leg);
    }
  }
  // 4 capacitores cerâmicos SMD 0805 (corpo caramelo + terminais prateados)
  const smdCapMat = matGlossPlastic(0xa16207);
  for (const cz of [-1.2, 2.2, 7.6, 11.0]) {
    const capCer = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 2.0), smdCapMat);
    capCer.position.set(10.6, pcbTopY + 0.42, cz);
    group.add(capCer);
    for (const sz of [-0.9, 0.9]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.88, 0.35), chromeMat);
      end.position.set(10.6, pcbTopY + 0.43, cz + sz);
      group.add(end);
    }
  }
  // Diodo SMD M7 atrás da chave
  const smdDiode = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 4.4), darkMat);
  smdDiode.position.set(-2.4, pcbTopY + 0.75, -8.8);
  group.add(smdDiode);

  // 8) Header amarelo central 2×4 pinos (5V / 3.3V / GND) com pinos dourados
  const hdrBase = new THREE.Mesh(new THREE.BoxGeometry(5.1, 2.5, 10.2), yellowHdrMat);
  hdrBase.position.set(8.6, pcbTopY + 1.25, -10.0);
  hdrBase.castShadow = true;
  group.add(hdrBase);
  for (const hx of [8.6 - PITCH / 2, 8.6 + PITCH / 2]) {
    for (let i = 0; i < 4; i++) {
      const hz = -13.81 + i * PITCH;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 6.2, 0.64), goldMat);
      pin.position.set(hx, pcbTopY + 5.6, hz);
      group.add(pin);
    }
  }

  // 9) Dois seletores de tensão (3 pinos amarelos + capinha jumper amarela encaixada) nas extremidades -Z e +Z
  const is3v3 = String(voltage).includes("3.3");
  for (const jz of [-20.8, 20.8]) {
    const base3 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 7.6), yellowHdrMat);
    base3.position.set(8.6, pcbTopY + 1.25, jz);
    base3.castShadow = true;
    group.add(base3);
    for (const dz of [-PITCH, 0, PITCH]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.64, 6.0, 0.64), goldMat);
      p.position.set(8.6, pcbTopY + 5.5, jz + dz);
      group.add(p);
    }
    // Capinha de jumper amarela encaixada sobre 5V+OFF (ou OFF+3.3V)
    const signEnd = jz < 0 ? -1 : 1;
    const capZ = is3v3 ? (jz - signEnd * (PITCH / 2)) : (jz + signEnd * (PITCH / 2));
    const jCap = new THREE.Mesh(new THREE.BoxGeometry(2.55, 6.0, 5.15), yellowCapMat);
    jCap.position.set(8.6, pcbTopY + 5.5, capZ);
    jCap.castShadow = true;
    group.add(jCap);
    // Pequena abertura superior do shunt mostrando o clipe metálico interno
    const jSlot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 3.6), matMattePlastic(0x92400e));
    jSlot.position.set(8.6, pcbTopY + 8.52, capZ);
    group.add(jSlot);
  }

  // 10) Pinos inferiores de encaixe na protoboard (4 blocos 1×2 sob as duas abas: isolador 2.5 mm + pinos 6.0 mm até y = -6.0 mm)
  const railInsMat = matMattePlastic(0x16181e);
  for (const bx of [12.6, 4.4]) {
    for (const bz of [-21.08, 21.08]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(2.5, headerBaseH, 5.1), railInsMat);
      blk.position.set(bx, headerBaseH / 2, bz);
      blk.castShadow = true;
      group.add(blk);
    }
  }
  const pins = [
    { name: "+top", x: 12.6, z: -22.35 },
    { name: "-top", x: 12.6, z: -19.81 },
    { name: "+bot", x: 12.6, z: 19.81 },
    { name: "-bot", x: 12.6, z: 22.35 }
  ];
  for (const p of pins) {
    group.add(buildStraightPin(p.x, p.z, headerBaseH + 0.4, 6.0, 0.30));
    group.add(buildStraightPin(4.4, p.z, headerBaseH + 0.4, 6.0, 0.30)); // par de apoio paralelo no mesmo barramento
  }

  group.userData = {
    kind: "vsource",
    package: "mb102_psu",
    label: `Módulo Fonte MB102 (${voltage})`,
    pins
  };
  return group;
}

/* -------------------- 7. ARDUINO UNO R3 DIP (Medidas Mecânicas Exatas BotSheet / Rev3) -------------------- */
export function createArduinoUno3D() {
  const group = new THREE.Group();
  // Dimensões exatas das especificações enviadas (BotSheet Rev3): 68.6 × 53.4 mm, PCB 1.6 mm
  // Origem CAD: X = 0 na borda esquerda (USB), Y = 0 na borda inferior (Power/Analog)
  const w = 68.60, d = 53.40, pcbH = 1.6;
  const hw = w / 2, hd = d / 2;
  const baseY = 1.0;
  const topY = baseY + pcbH; // y = 2.6 mm (face superior da PCB)

  // Conversores de coordenadas em mm (X: esq->dir, Y: baixo->cima) para Three.js
  const toX = (mmX) => -hw + mmX;
  const toZ = (mmY) =>  hd - mmY;

  const metalMat = matAluminum();
  const leadMat = matLeadMetal();
  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const hdrMat = matMattePlastic(0x14171f);
  const cavityMat = matHoleInterior();

  // 1) Contorno exato da PCB (chanfro topo-dir 1.52 mm, recuo 2.54 mm, orelha em Y=53.4-15.5=37.9 mm,
  //    chanfro base-dir de Y=5.07 até Y=2.54 com recuo 2.53 mm)
  const pcbShape = new THREE.Shape();
  const shapePt = (mmX, mmY) => [mmX - hw, mmY - hd]; // shapeY = -z = mmY - hd
  const outline = [
    [0.00,  0.00],
    [66.07, 0.00],   // recuo inferior direito = 2.53 mm (68.60 - 2.53)
    [66.07, 2.54],
    [68.60, 5.07],   // chanfro 45° inferior direito
    [68.60, 37.90],  // orelha direita até 15.5 mm do topo (53.40 - 15.50)
    [66.06, 40.44],  // chanfro 45° superior direito (recuo 2.54 mm)
    [66.06, 51.88],  // 1.52 mm abaixo do topo
    [64.54, 53.40],  // chanfro de canto 1.52 mm no topo direito
    [0.00,  53.40]
  ];
  outline.forEach(([ox, oy], idx) => {
    const [sx, sy] = shapePt(ox, oy);
    if (idx === 0) pcbShape.moveTo(sx, sy);
    else pcbShape.lineTo(sx, sy);
  });
  pcbShape.closePath();

  // 4 furos de montagem vazados reais Ø3.20 mm conforme cotas das imagens:
  // Topo-esq: (15.23, 50.86) | Base-esq: (13.97, 2.54)
  // Base-dir: (66.07, 7.63)  | Topo-dir: (66.06, 35.56) [7.63 + 27.93 mm]
  const mountHolesMM = [
    [13.97, 2.54],
    [15.23, 50.86],
    [66.07, 7.63],
    [66.06, 35.56]
  ];
  for (const [hx, hy] of mountHolesMM) {
    const holePath = new THREE.Path();
    holePath.absarc(hx - hw, hy - hd, 1.60, 0, Math.PI * 2, true);
    pcbShape.holes.push(holePath);
  }

  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, { depth: pcbH, bevelEnabled: false });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcbBody = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x007c82));
  pcbBody.position.y = baseY;
  pcbBody.castShadow = true;
  pcbBody.receiveShadow = true;
  group.add(pcbBody);

  // Serigrafia superior alinhada 1:1 ao contorno real e furos vazados da PCB
  const topGeo = new THREE.ShapeGeometry(pcbShape);
  topGeo.rotateX(-Math.PI / 2);
  const posAttr = topGeo.attributes.position;
  const uvAttr = topGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + hw) / w, 1 - (vz + hd) / d);
  }
  uvAttr.needsUpdate = true;
  const topMat = new THREE.MeshStandardMaterial({
    map: createArduinoUnoPcbTexture(),
    roughness: 0.36,
    metalness: 0.10
  });
  const pcbTop = new THREE.Mesh(topGeo, topMat);
  pcbTop.position.y = topY + 0.02;
  pcbTop.receiveShadow = true;
  group.add(pcbTop);

  // Anéis metálicos (pads anulares) ao redor dos 4 furos Ø3.20 mm
  const ringGeo = new THREE.RingGeometry(1.58, 2.35, 24);
  ringGeo.rotateX(-Math.PI / 2);
  for (const [hx, hy] of mountHolesMM) {
    const ring = new THREE.Mesh(ringGeo, metalMat);
    ring.position.set(toX(hx), topY + 0.04, toZ(hy));
    group.add(ring);
  }

  // 2) Conector USB Type-B metálico (X2) — 16.0 × 10.9 × 12.0 mm, cavidade frontal oca real
  // Cota exata da imagem: centro Y = 38.30 mm a partir da borda inferior; projeta-se 6.35 mm à esquerda
  const usbGroup = new THREE.Group();
  const usbL = 16.0, usbH = 10.9, usbW = 12.0, usbWall = 0.85;
  const usbBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, usbH, usbW), metalMat);
  usbBack.position.set(usbL / 2 - 1.3, usbH / 2, 0);
  const usbTop = new THREE.Mesh(new THREE.BoxGeometry(usbL, usbWall, usbW), metalMat);
  usbTop.position.set(0, usbH - usbWall / 2, 0);
  const usbBot = new THREE.Mesh(new THREE.BoxGeometry(usbL, usbWall, usbW), metalMat);
  usbBot.position.set(0, usbWall / 2, 0);
  const usbSideL = new THREE.Mesh(new THREE.BoxGeometry(usbL, usbH - usbWall * 2, usbWall), metalMat);
  usbSideL.position.set(0, usbH / 2, -usbW / 2 + usbWall / 2);
  const usbSideR = new THREE.Mesh(new THREE.BoxGeometry(usbL, usbH - usbWall * 2, usbWall), metalMat);
  usbSideR.position.set(0, usbH / 2, usbW / 2 - usbWall / 2);
  const usbInnerBack = new THREE.Mesh(new THREE.BoxGeometry(0.4, usbH - usbWall * 2, usbW - usbWall * 2), cavityMat);
  usbInnerBack.position.set(usbL / 2 - 2.65, usbH / 2, 0);
  const usbCore = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.8, 4.4), matMattePlastic(0xe2e8f0));
  usbCore.position.set(-1.6, usbH / 2, 0);
  for (const sz of [-1.25, 1.25]) {
    for (const sy of [-1.95, 1.95]) {
      const contact = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.25, 0.75), goldMat);
      contact.position.set(-1.8, usbH / 2 + sy, sz);
      usbGroup.add(contact);
    }
  }
  for (const sz of [-1, 1]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 1.2), metalMat);
    tab.position.set(1.2, 0.9, sz * (usbW / 2 + 0.5));
    usbGroup.add(tab);
  }
  [usbBack, usbTop, usbBot, usbSideL, usbSideR].forEach((m) => { m.castShadow = true; });
  usbGroup.add(usbBack, usbTop, usbBot, usbSideL, usbSideR, usbInnerBack, usbCore);
  usbGroup.position.set(toX(1.65), topY, toZ(38.30));
  group.add(usbGroup);

  // 3) Conector DC Barrel Jack P4 5.5×2.1 mm (X1) — 14.4 × 10.9 × 9.0 mm, furo cilíndrico vazado real
  // Cota exata da imagem: centro Y = 8.30 mm a partir da borda inferior; projeta-se 2.2 mm à esquerda
  const dcGroup = new THREE.Group();
  const dcL = 14.4, dcH = 10.9, dcW = 9.0;
  const dcRear = new THREE.Mesh(new THREE.BoxGeometry(4.6, dcH, dcW), hdrMat);
  dcRear.position.set(dcL / 2 - 2.3, dcH / 2, 0);
  dcRear.castShadow = true;
  const dcFaceShape = new THREE.Shape();
  dcFaceShape.moveTo(-dcW / 2, 0);
  dcFaceShape.lineTo(dcW / 2, 0);
  dcFaceShape.lineTo(dcW / 2, dcH);
  dcFaceShape.lineTo(-dcW / 2, dcH);
  dcFaceShape.closePath();
  const dcHole = new THREE.Path();
  dcHole.absarc(0, 5.7, 3.05, 0, Math.PI * 2, true);
  dcFaceShape.holes.push(dcHole);
  const dcFrontGeo = new THREE.ExtrudeGeometry(dcFaceShape, { depth: dcL - 4.6, bevelEnabled: false });
  dcFrontGeo.rotateY(-Math.PI / 2);
  const dcFront = new THREE.Mesh(dcFrontGeo, hdrMat);
  dcFront.position.set(dcL / 2 - 4.6, 0, 0);
  dcFront.castShadow = true;
  const dcBoreBack = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.3, 22), cavityMat);
  dcBoreBack.rotation.z = Math.PI / 2;
  dcBoreBack.position.set(dcL / 2 - 4.75, 5.7, 0);
  const dcPin = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 8.8, 16), metalMat);
  dcPin.rotation.z = Math.PI / 2;
  dcPin.position.set(-1.6, 5.7, 0);
  const dcBackTab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.8, 3.8), metalMat);
  dcBackTab.position.set(dcL / 2 + 0.5, 3.2, 0);
  dcGroup.add(dcRear, dcFront, dcBoreBack, dcPin, dcBackTab);
  dcGroup.position.set(toX(5.00), topY, toZ(8.30));
  group.add(dcGroup);

  // 4) Soquete DIP-28 preto (J-ZU4) + Microcontrolador ATmega328P-PU (chanfro à direita)
  const mcuX = toX(46.50), mcuZ = toZ(16.50);
  const socket = new THREE.Mesh(new THREE.BoxGeometry(36.2, 2.8, 10.16), hdrMat);
  socket.position.set(mcuX, topY + 1.4, mcuZ);
  socket.castShadow = true;
  group.add(socket);

  const mcu = createDipIC3D({ partName: "ATMEGA328P-PU", pinsCount: 28, subtitle: "ATMEL" });
  mcu.position.set(mcuX, topY + 2.0, mcuZ);
  mcu.rotation.y = Math.PI;
  group.add(mcu);

  // 5) Cristal oscilador metálico 16.000 MHz (Y1, HC-49US) — 11.2 × 3.2 × 4.6 mm
  const xtalShape = makeRoundedRectShape(11.2, 4.6, 2.2);
  const xtalGeo = new THREE.ExtrudeGeometry(xtalShape, {
    depth: 2.9,
    bevelEnabled: true,
    bevelSize: 0.25,
    bevelThickness: 0.25,
    bevelSegments: 2
  });
  xtalGeo.rotateX(-Math.PI / 2);
  const xtal = new THREE.Mesh(xtalGeo, metalMat);
  xtal.position.set(toX(22.00), topY + 0.25, toZ(24.80));
  xtal.castShadow = true;
  group.add(xtal);

  // 6) Dois capacitores eletrolíticos cilíndricos de alumínio (PC2 e PC1: 47 µF 25V, Ø6.3 × 5.4 mm)
  const capTopMat = new THREE.MeshStandardMaterial({
    map: createSmdCapTopTexture("47", "25V", "711"),
    roughness: 0.30,
    metalness: 0.68
  });
  for (const cxMM of [16.80, 24.10]) {
    const cx = toX(cxMM), cz = toZ(11.80);
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.85, 6.5), darkMat);
    cBase.position.set(cx, topY + 0.43, cz);
    const cCan = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.15, 5.4, 24),
      [metalMat, capTopMat, metalMat]
    );
    cCan.position.set(cx, topY + 3.5, cz);
    cCan.castShadow = true;
    group.add(cBase, cCan);
  }

  // 7) Botão RESET táctil — cotas exatas da imagem: X = 6.58 mm da esquerda, 3.80 mm do topo (Y = 49.60 mm)
  const rstX = toX(6.58), rstZ = toZ(49.60);
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.6, 6.0), matMattePlastic(0x1f2229));
  rstBase.position.set(rstX, topY + 0.8, rstZ);
  const rstTop = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.42, 6.1), metalMat);
  rstTop.position.set(rstX, topY + 1.8, rstZ);
  const rstCap = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.65, 1.5, 18), matGlossPlastic(0xe8e6df));
  rstCap.position.set(rstX, topY + 2.7, rstZ);
  group.add(rstBase, rstTop, rstCap);
  for (const sx of [-3.3, 3.3]) {
    for (const sz of [-2.0, 2.0]) {
      const rt = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.8), leadMat);
      rt.position.set(rstX + sx, topY + 0.18, rstZ + sz);
      group.add(rt);
    }
  }

  // 8) Dois Headers ICSP 2×3 pinos machos (passo 2.54 mm)
  const addICSP = (cxMM, cyMM, cols, rows) => {
    const cx = toX(cxMM), cz = toZ(cyMM);
    const ib = new THREE.Mesh(new THREE.BoxGeometry(cols * PITCH + 0.4, 2.5, rows * PITCH + 0.4), hdrMat);
    ib.position.set(cx, topY + 1.25, cz);
    ib.castShadow = true;
    group.add(ib);
    for (let ix = 0; ix < cols; ix++) {
      for (let iz = 0; iz < rows; iz++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.64, 6.4, 0.64), goldMat);
        p.position.set(
          cx + (ix - (cols - 1) / 2) * PITCH,
          topY + 3.4,
          cz + (iz - (rows - 1) / 2) * PITCH
        );
        group.add(p);
      }
    }
  };
  addICSP(18.80, 44.45, 3, 2); // ICSP1 (ATmega16U2, horizontal 3×2)
  addICSP(64.80, 27.94, 2, 3); // ICSP  (ATmega328P, vertical 2×3)

  // 9) 4 Barras de Headers Fêmea com coordenadas exatas Rev3 e cavidades ocas reais (8.5 × 2.54 mm)
  const pins = [];
  const hdrH = 8.50;
  const hdrD = 2.54;
  const cavityDepth = 1.85;
  const wallT = 0.66;
  const contactGeo = new THREE.BoxGeometry(0.92, 0.45, 0.22);

  const addFemaleHeader = (pinNames, startXmm, yMM) => {
    const n = pinNames.length;
    const totalW = n * PITCH + 0.40;
    const cx = toX(startXmm + ((n - 1) * PITCH) / 2);
    const cz = toZ(yMM);
    const lowerH = hdrH - cavityDepth;

    const lower = new THREE.Mesh(new THREE.BoxGeometry(totalW, lowerH, hdrD), hdrMat);
    lower.position.set(cx, topY + lowerH / 2, cz);
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(totalW - 0.8, 0.14, hdrD - wallT * 2), cavityMat);
    floor.position.set(cx, topY + lowerH + 0.05, cz);
    group.add(floor);

    const upperY = topY + lowerH + cavityDepth / 2;
    for (const sz of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(totalW, cavityDepth, wallT), hdrMat);
      wall.position.set(cx, upperY, cz + sz * (hdrD / 2 - wallT / 2));
      group.add(wall);
    }

    const divT = PITCH - 1.22;
    for (let i = 0; i <= n; i++) {
      const isEnd = (i === 0 || i === n);
      const t = isEnd ? (divT / 2 + 0.20) : divT;
      const edgeX = toX(startXmm - PITCH / 2 + i * PITCH) + (i === 0 ? -0.10 : i === n ? 0.10 : 0);
      const div = new THREE.Mesh(new THREE.BoxGeometry(t, cavityDepth, hdrD - wallT * 2 + 0.02), hdrMat);
      div.position.set(edgeX, upperY, cz);
      group.add(div);
    }

    for (let i = 0; i < n; i++) {
      const px = toX(startXmm + i * PITCH);
      for (const sz of [-0.36, 0.36]) {
        const clip = new THREE.Mesh(contactGeo, leadMat);
        clip.position.set(px, topY + lowerH + 0.45, cz + sz);
        group.add(clip);
      }
      pins.push({ name: pinNames[i], x: px, y: topY + hdrH, z: cz });
    }
  };

  // Topo (Y = 50.86 mm, a 2.54 mm da borda superior):
  // 10 pinos (X=18.80 mm .. 41.66 mm) + gap oficial 4.064 mm (160 mil) + 8 pinos (X=45.72 mm .. 63.50 mm)
  addFemaleHeader(["SCL", "SDA", "AREF", "GND", "D13", "D12", "D11", "D10", "D9", "D8"], 18.80, 50.86);
  addFemaleHeader(["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"],                      45.72, 50.86);
  // Base (Y = 2.54 mm, a 2.54 mm da borda inferior):
  // 8 pinos Power (X=27.94 mm .. 45.72 mm) + gap 5.08 mm (200 mil) + 6 pinos Analog (X=50.80 mm .. 63.50 mm)
  addFemaleHeader(["NC", "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "Vin"],           27.94,  2.54);
  addFemaleHeader(["A0", "A1", "A2", "A3", "A4", "A5"],                                  50.80,  2.54);

  group.userData = {
    kind: "arduino_uno",
    package: "ARDUINO_UNO_R3",
    label: "Arduino Uno R3",
    setLedL: () => {},
    pins
  };
  return group;
}

/* -------------------- 8. PROTOBOARDS 830 / 400 / 170 PONTOS (InstancedMesh) -------------------- */
// splitRails: a de 830 com os trilhos cortados no meio, o que a linha impressa mostra com uma falha
export function createBreadboard3D({ cols = 63, splitRails = false } = {}) {
  const group = new THREE.Group();
  const isMini = cols <= 20;
  const isFull = cols >= 50;
  const totalCols = isMini ? 17 : isFull ? 63 : 30;
  const boardW = isMini ? 47.0 : isFull ? 165.0 : 82.5; // MB-102 830 (165×55), 400 (82.5×55), SYB-170 (47×35)
  const boardD = isMini ? 35.0 : 55.0;
  const boardH = 8.5;
  const trenchW = 2.6;
  const trenchDepth = 1.65;

  // Material ABS branco-marfim quente com acabamento acetinado
  const absMat = new THREE.MeshPhysicalMaterial({
    color: isMini ? 0xf7f6f0 : 0xf6f5ee,
    roughness: 0.44,
    metalness: 0.02,
    clearcoat: 0.14,
    clearcoatRoughness: 0.42
  });
  const trenchMat = new THREE.MeshStandardMaterial({
    color: 0xe7e5dc,
    roughness: 0.58,
    metalness: 0.02
  });
  const topTex = createBreadboardTopTexture(totalCols, boardW, boardD, splitRails);
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.46,
    metalness: 0.02
  });

  // 1) Base principal sólida abaixo da valeta central (y = -boardH até y = -trenchDepth)
  const lowerH = boardH - trenchDepth;
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(boardW, lowerH, boardD), absMat);
  lowerBody.position.y = -trenchDepth - lowerH / 2;
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // 2) Dois decks superiores (z < -trenchW/2 e z > +trenchW/2) formando valeta central 3D real!
  const deckD = (boardD - trenchW) / 2;
  const addDeck = (signZ) => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(boardW, trenchDepth, deckD), absMat);
    deck.position.set(0, -trenchDepth / 2, signZ * (trenchW / 2 + deckD / 2));
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
  };
  addDeck(-1);
  addDeck(1);

  // Na Mini 170 pontos (SYB-170), a valeta central é FECHADA nas duas extremidades (igual à foto!)
  if (isMini) {
    const endCapW = 3.8;
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(endCapW, trenchDepth, trenchW + 0.1), absMat);
      cap.position.set(sx * (boardW / 2 - endCapW / 2), -trenchDepth / 2, 0);
      group.add(cap);
    }
    // Fundo da valeta fechada
    const floor = new THREE.Mesh(new THREE.BoxGeometry(boardW - endCapW * 2, 0.2, trenchW), trenchMat);
    floor.position.set(0, -trenchDepth + 0.08, 0);
    group.add(floor);

    // Espuma adesiva fina colada na base inferior (característica da SYB-170)
    const foam = new THREE.Mesh(
      new THREE.BoxGeometry(boardW - 1.2, 0.55, boardD - 1.2),
      matMattePlastic(0xd6d3c8)
    );
    foam.position.y = -boardH - 0.25;
    group.add(foam);
  } else {
    // Nas protoboards 400 e 830, a valeta atravessa de ponta a ponta
    const floor = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.05, 0.2, trenchW), trenchMat);
    floor.position.set(0, -trenchDepth + 0.08, 0);
    group.add(floor);
  }

  // 3) Serigrafia superior mapeada exatamente nos dois decks (preservando a valeta funda no centro)
  if (!isMini) {
    const addTopPrint = (signZ) => {
      const plane = new THREE.PlaneGeometry(boardW, deckD);
      const uv = plane.attributes.uv;
      const zMin = signZ < 0 ? -boardD / 2 : trenchW / 2;
      const zMax = signZ < 0 ? -trenchW / 2 : boardD / 2;
      const vTop = 1 - (zMin + boardD / 2) / boardD;
      const vBot = 1 - (zMax + boardD / 2) / boardD;
      // PlaneGeometry vértices: 0:(TL), 1:(TR), 2:(BL), 3:(BR)
      uv.setXY(0, 0, vTop);
      uv.setXY(1, 1, vTop);
      uv.setXY(2, 0, vBot);
      uv.setXY(3, 1, vBot);
      uv.needsUpdate = true;

      const mesh = new THREE.Mesh(plane, topMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, 0.015, signZ * (trenchW / 2 + deckD / 2));
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    addTopPrint(-1);
    addTopPrint(1);
  }

  // 4) Travas de encaixe lateral (dovetail tabs) para acoplar protoboards lado a lado
  const tabPositionsX = isMini ? [-11, 11] : isFull ? [-55, 0, 55] : [-24, 24];
  for (const tx of tabPositionsX) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(3.4, boardH * 0.65, 1.5), absMat);
    tab.position.set(tx, -boardH * 0.56, boardD / 2 + 0.72);
    group.add(tab);
  }
  if (!isMini) {
    for (const tz of [-16, 16]) {
      const endTab = new THREE.Mesh(new THREE.BoxGeometry(1.4, boardH * 0.65, 3.2), absMat);
      endTab.position.set(boardW / 2 + 0.68, -boardH * 0.56, tz);
      group.add(endTab);
    }
  }

  // 5) Calcula posições de TODOS os furos (área central a–e / f–j + barramentos quando não for Mini)
  const holes = [];
  const startX = -((totalCols - 1) * PITCH) / 2;
  const symTopZ = [-5.5, -4.5, -3.5, -2.5, -1.5].map((u) => u * PITCH);
  const symBotZ = [1.5, 2.5, 3.5, 4.5, 5.5].map((u) => u * PITCH);

  for (let c = 0; c < totalCols; c++) {
    const x = startX + c * PITCH;
    for (let r = 0; r < 5; r++) {
      holes.push({ id: `c${c + 1}_${"abcde"[r]}`, x, z: symTopZ[r], net: `col_top_${c + 1}` });
      holes.push({ id: `c${c + 1}_${"fghij"[r]}`, x, z: symBotZ[r], net: `col_bot_${c + 1}` });
    }
  }

  if (!isMini) {
    const railGroups = isFull ? 10 : 5;
    const railZ = [
      { name: "top_pos", z: -8.8 * PITCH },
      { name: "top_neg", z: -7.8 * PITCH },
      { name: "bot_pos", z: 7.8 * PITCH },
      { name: "bot_neg", z: 8.8 * PITCH }
    ];
    const railSpan = (railGroups * 6 - 1) * PITCH;
    const railStartX = -railSpan / 2;
    for (const rail of railZ) {
      let idx = 1;
      for (let g = 0; g < railGroups; g++) {
        for (let k = 0; k < 5; k++) {
          const x = railStartX + (g * 6 + k) * PITCH;
          holes.push({ id: `${rail.name}_${idx++}`, x, z: rail.z, net: rail.name });
        }
      }
    }
  }

  // 6) Renderiza TODOS os furos + brilho dos contatos metálicos internos via 2 InstancedMesh
  const holeGeo = new THREE.BoxGeometry(1.16, 0.24, 1.16);
  const instHoles = new THREE.InstancedMesh(holeGeo, matHoleInterior(), holes.length);

  const clipGeo = new THREE.BoxGeometry(0.68, 0.14, 0.28);
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xb89f74, // bronze fosforoso / contato interno metálico
    roughness: 0.32,
    metalness: 0.82
  });
  const instClips = new THREE.InstancedMesh(clipGeo, clipMat, holes.length);

  const dummy = new THREE.Object3D();
  holes.forEach((h, i) => {
    dummy.position.set(h.x, -0.06, h.z);
    dummy.updateMatrix();
    instHoles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(h.x, -0.01, h.z);
    dummy.updateMatrix();
    instClips.setMatrixAt(i, dummy.matrix);
  });
  instHoles.instanceMatrix.needsUpdate = true;
  instClips.instanceMatrix.needsUpdate = true;
  group.add(instHoles, instClips);

  const pts = isMini ? 170 : isFull ? 830 : 400;
  group.userData = {
    kind: `breadboard_${pts}`,
    label: isMini ? "Mini Protoboard 170 Pontos" : `Protoboard ${pts} Pontos`,
    cols: totalCols,
    holes,
    holeMap: new Map(holes.map((h) => [h.id, h]))
  };
  return group;
}

/* -------------------- 9. BUZZER PIEZOELÉTRICO 5V (Ø 12 mm Ativo) -------------------- */
export function createBuzzer3D({ voltage = "5V", active = false } = {}) {
  const group = new THREE.Group();
  const R = 6.0;       // Ø 12.0 mm real (TMB12A05)
  const H = 9.5;       // altura real 9.5 mm
  const holeR = 1.35;  // abertura acústica central Ø 2.7 mm
  const baseY = 0.65;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x17191f,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.18,
    clearcoatRoughness: 0.38
  });
  const epoxyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1016,
    roughness: 0.20,
    clearcoat: 0.65
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9b04a,
    metalness: 0.90,
    roughness: 0.24
  });

  // 1) Carcaça cilíndrica Noryl preta com cavidade acústica central real em LatheGeometry
  // (perfil ordenado de baixo para cima na parede externa -> topo -> descendo na cavidade, garantindo normais externas)
  const profile = [
    new THREE.Vector2(R - 0.85, 0.0),
    new THREE.Vector2(R - 0.25, 0.0),
    new THREE.Vector2(R, 0.35),
    new THREE.Vector2(R, H - 0.35),
    new THREE.Vector2(R - 0.38, H),
    new THREE.Vector2(holeR + 0.18, H),
    new THREE.Vector2(holeR, H - 0.18),
    new THREE.Vector2(holeR, H - 2.4)
  ];
  const shellGeo = new THREE.LatheGeometry(profile, 40);
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, bodyMat);
  shell.position.y = baseY;
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // Disco piezoelétrico metálico de latão visível no fundo do furo acústico
  const piezoDisc = new THREE.Mesh(new THREE.CylinderGeometry(holeR + 0.4, holeR + 0.4, 0.25, 20), brassMat);
  piezoDisc.position.y = baseY + H - 2.35;
  group.add(piezoDisc);

  // Marcação "+" em círculo gravada no topo acima do pino positivo (-X)
  const topLbl = new THREE.Mesh(
    new THREE.CircleGeometry(R - 0.35, 36),
    new THREE.MeshStandardMaterial({
      map: createBuzzerTopTexture(),
      transparent: true,
      roughness: 0.55,
      depthWrite: false
    })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.y = baseY + H + 0.02;
  group.add(topLbl);

  // 2) Encapsulamento inferior em resina epóxi brilhante + 2 ressaltos de apoio
  const botEpoxy = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.75, R - 0.75, 0.55, 32), epoxyMat);
  botEpoxy.position.y = baseY + 0.22;
  group.add(botEpoxy);
  for (const sz of [-1, 1]) {
    const nub = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 0.8), bodyMat);
    nub.position.set(0, baseY - 0.22, sz * (R - 1.1));
    group.add(nub);
  }

  // 3) 2 terminais retos (passo 7.62 mm = 3 furos na protoboard; '+' à esquerda mais comprido)
  const px = PITCH * 1.5; // ±3.81 mm
  group.add(buildStraightPin(-px, 0, baseY + 0.2, 4.7, 0.28)); // + (Ânodo)
  group.add(buildStraightPin(px, 0, baseY + 0.2, 4.1, 0.28));  // - (Cátodo)

  group.userData = {
    kind: "buzzer",
    package: "buzzer_12mm",
    label: `Buzzer Piezoelétrico ${voltage}`,
    active,
    setActive: (v) => { group.userData.active = !!v; },
    pins: [
      { name: "+", x: -px, z: 0 },
      { name: "-", x: px, z: 0 }
    ]
  };
  return group;
}

/* -------------------- 10. CHAVE DIP SWITCH (4 ou 8 Posições Vermelha) -------------------- */
export function createDipSwitch3D({ ways = 4, color = "#d63333", states = null } = {}) {
  const n = Math.max(2, Math.min(12, Math.round(ways)));
  const group = new THREE.Group();
  const w = n * PITCH + 1.8;
  const d = 9.8;
  const h = 5.1;
  const baseY = 0.65;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: 0.36,
    metalness: 0.03,
    clearcoat: 0.20,
    clearcoatRoughness: 0.34
  });
  const wellMat = matMattePlastic(0x161920);
  const toggleMat = matMattePlastic(0xf4f3ee);
  const leadMat = matLeadMetal();

  // 1) Corpo vermelho PBT principal + recortes escuros laterais nas extremidades (-X / +X)
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = baseY + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (const sx of [-1, 1]) {
    const endInsert = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.52, d * 0.46), wellMat);
    endInsert.position.set(sx * (w / 2 + 0.02), baseY + h * 0.48, 0);
    group.add(endInsert);
  }

  // 2) Serigrafia branca no topo ("ON", "DIP" e números 1..N)
  const topTex = createDipSwitchTopTexture(n);
  const topLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: topTex, transparent: true, roughness: 0.45, depthWrite: false })
  );
  topLbl.rotation.x = -Math.PI / 2;
  topLbl.position.y = baseY + h + 0.02;
  group.add(topLbl);

  // 3) Poços individuais + alavancas brancas deslizantes (1..N) + 2 fileiras de pinos DIP
  const startX = -((n - 1) * PITCH) / 2;
  const rowZ = PITCH * 1.5; // ±3.81 mm (7.62 mm entre fileiras — encaixa sobre a valeta DIP)
  const curStates = Array.from({ length: n }, (_, i) => (Array.isArray(states) ? !!states[i] : i % 2 === 0));
  const toggles = [];
  const pins = [];

  for (let i = 0; i < n; i++) {
    const x = startX + i * PITCH;

    // Fenda escura rebaixada onde a alavanca desliza
    const well = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 4.3), wellMat);
    well.position.set(x, baseY + h - 0.04, 0);
    group.add(well);

    // Alavanca deslizante branca com leve degrau superior
    const tog = new THREE.Mesh(new THREE.BoxGeometry(1.26, 1.55, 1.65), toggleMat);
    tog.position.set(x, baseY + h + 0.55, curStates[i] ? -1.1 : 1.1);
    tog.castShadow = true;
    group.add(tog);
    toggles.push(tog);

    // Par de pinos DIP (fileira superior 'a' e inferior 'b') com ombro estampado
    for (const sz of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.65, 0.34), leadMat);
      shoulder.position.set(x, baseY - 0.22, sz * rowZ);
      group.add(shoulder);
      group.add(buildStraightPin(x, sz * rowZ, baseY - 0.1, 4.1, 0.24));
    }
    pins.push({ name: `A${i + 1}`, x, z: -rowZ });
    pins.push({ name: `B${i + 1}`, x, z: rowZ });
  }

  const setWay = (idx, on) => {
    if (idx < 0 || idx >= n) return;
    curStates[idx] = !!on;
    toggles[idx].position.z = curStates[idx] ? -1.1 : 1.1;
  };
  // Hook compatível com o botão "Alternar Chave" do preview (inverte o padrão binário de todas as vias)
  const setClosed = (flip) => {
    for (let i = 0; i < n; i++) setWay(i, flip ? i % 2 === 1 : i % 2 === 0);
  };

  group.userData = {
    kind: "dip_switch",
    package: `dip_switch_${n}`,
    label: `Chave DIP ${n} Posições`,
    ways: n,
    states: curStates,
    setWay,
    setClosed,
    pins
  };
  return group;
}

/* -------------------- 11. BORNE KRE / KF301 (Terminal Block 2 e 3 Vias, passo 5.08 mm) -------------------- */
export function createTerminalBlockKRE3D({ ways = 2, color = "#16a34a", showPins = true } = {}) {
  const n = Math.max(2, Math.min(8, Math.round(ways)));
  const group = new THREE.Group();
  // Dimensões oficiais KF301-5.08: passo 5.08 mm, altura 10.0 mm, profundidade 7.6 mm, largura n × 5.08 mm
  const pitch = PITCH * 2; // 5.08 mm (2 furos na protoboard)
  const w = n * pitch;
  const h = 10.0;
  const d = 7.6;
  const baseY = 0.25;
  const zBack = -d / 2;   // -3.8 mm
  const zFront = d / 2;   // +3.8 mm
  const zRampTop = 1.9;   // início da rampa frontal superior
  const zScrew = -0.85;   // centro dos poços circulares dos parafusos no topo
  const deckBotY = 7.1;   // fundo da tampa superior com os poços dos parafusos

  // Verde PBT vibrante padrão KF301 (ou cor customizada, ex. azul 3 vias)
  const resolvedColor = color === "#16a34a" ? "#1db44b" : color;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(resolvedColor),
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.18,
    clearcoatRoughness: 0.36
  });
  const bodyDarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(resolvedColor).multiplyScalar(0.72),
    roughness: 0.55,
    metalness: 0.02
  });
  const screwMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.20 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.90, roughness: 0.24 });
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.92, roughness: 0.22 });
  const darkCavMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.92 });
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.62 });

  // Função auxiliar para extrudar um perfil 2D no plano ZY ao longo de X
  function makeSideSlice(thickness, centerX, yStart = baseY, yEnd = h, zStart = zBack, zEnd = zFront) {
    const s = new THREE.Shape();
    s.moveTo(zStart, yStart);
    s.lineTo(zEnd, yStart);
    if (yEnd > 6.35 && zEnd > zRampTop + 0.1) {
      s.lineTo(zEnd, 5.85);
      s.lineTo(zEnd - 0.45, 6.35);
      s.lineTo(zRampTop, yEnd);
    } else {
      s.lineTo(zEnd, yEnd);
    }
    s.lineTo(zStart, yEnd);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
    // Plano XY do Shape (X=z, Y=y) rotacionado +90° em Y: (z, y, depth) -> (depth, y, -z)? Não: rotateY(-PI/2) mapeia +X_shape -> +Z!
    g.rotateY(-Math.PI / 2);
    g.translate(centerX + thickness / 2, 0, 0);
    const m = new THREE.Mesh(g, bodyMat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // 1) Paredes laterais externas (0.95 mm) + divisórias internas entre vias (1.05 mm) com perfil escalonado KF301
  const outerWallT = 0.95;
  const divWallT = 1.05;
  group.add(makeSideSlice(outerWallT, -w / 2 + outerWallT / 2));
  group.add(makeSideSlice(outerWallT, w / 2 - outerWallT / 2));
  const startX = -((n - 1) * pitch) / 2;
  for (let i = 0; i < n - 1; i++) {
    const divX = startX + (i + 0.5) * pitch;
    group.add(makeSideSlice(divWallT, divX));
  }

  // 2) Parede traseira sólida (-Z) com leve recorte inferior característico do KF301
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h - baseY - 0.9, 1.25), bodyMat);
  backWall.position.set(0, baseY + 0.9 + (h - baseY - 0.9) / 2, zBack + 0.625);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);
  const backLower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.65), bodyMat);
  backLower.position.set(0, baseY + 0.45, zBack + 0.325);
  group.add(backLower);

  // 3) Tampa superior (deck dos parafusos) com N poços circulares REAIS vazados (Shape + holes)
  const deckShape = new THREE.Shape();
  // Shape em (x, sy) onde rotateX(-PI/2) mapeia sy -> -Z (logo sy = -z)
  deckShape.moveTo(-w / 2, -zBack);
  deckShape.lineTo(w / 2, -zBack);
  deckShape.lineTo(w / 2, -zRampTop);
  deckShape.lineTo(-w / 2, -zRampTop);
  deckShape.closePath();
  for (let i = 0; i < n; i++) {
    const x = startX + i * pitch;
    const hole = new THREE.Path();
    hole.absarc(x, -zScrew, 1.86, 0, Math.PI * 2, true);
    deckShape.holes.push(hole);
  }
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: h - deckBotY,
    bevelEnabled: false,
    curveSegments: 26
  });
  deckGeo.rotateX(-Math.PI / 2);
  deckGeo.translate(0, deckBotY, 0);
  const deckMesh = new THREE.Mesh(deckGeo, bodyMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // 4) Rampa inclinada frontal superior alinhada com precisão ao perfil lateral (z=1.9, y=10 -> z=3.35, y=6.35)
  const rampLen = Math.hypot(3.35 - zRampTop, h - 6.35);
  const rampAngle = Math.atan2(3.35 - zRampTop, h - 6.35);
  const rampT = 1.0;
  const rampPlate = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, rampLen, rampT), bodyMat);
  rampPlate.position.set(
    0,
    (h + 6.35) / 2 - (rampT / 2) * Math.sin(rampAngle),
    (zRampTop + 3.35) / 2 - (rampT / 2) * Math.cos(rampAngle)
  );
  rampPlate.rotation.x = -rampAngle;
  rampPlate.castShadow = true;
  rampPlate.receiveShadow = true;
  group.add(rampPlate);

  // Verga superior (respeitando o degrau em y=5.85..6.35) e soleira inferior da face frontal (+Z)
  const frontTopLintel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.95, 1.85), bodyMat);
  frontTopLintel.position.set(0, 5.375, zFront - 0.925);
  frontTopLintel.castShadow = true;
  const frontStepLedge = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.50, 1.40), bodyMat);
  frontStepLedge.position.set(0, 6.10, 3.35 - 0.70);
  frontStepLedge.castShadow = true;
  const frontBotSill = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.95, 1.55), bodyMat);
  frontBotSill.position.set(0, baseY + 0.475, zFront - 0.775);
  frontBotSill.castShadow = true;
  group.add(frontTopLintel, frontStepLedge, frontBotSill);

  // 4 pés de apoio nos cantos da base (0.25 mm) encostando no plano y = 0
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.95, baseY, 1.2), bodyMat);
      foot.position.set(sx * (w / 2 - 0.475), baseY / 2, sz * (d / 2 - 0.6));
      group.add(foot);
    }
  }

  // 5) Par de trilhos macho rabo-de-andorinha em +X e par de ranhuras fêmea em -X (encaixe modular real)
  for (const rz of [1.85, -2.15]) {
    const railH = rz > 0 ? 4.8 : 7.6;
    const railY = baseY + railH / 2 + 0.45;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.55, railH, 1.05), bodyMat);
    rail.position.set(w / 2 + 0.25, railY, rz);
    rail.castShadow = true;
    const groove = new THREE.Mesh(new THREE.BoxGeometry(0.28, railH, 1.15), bodyDarkMat);
    groove.position.set(-w / 2 + 0.12, railY, rz);
    group.add(rail, groove);
  }

  // 6) Interior de cada via: gaiola elevadora metálica, parafuso combinado no poço e pino plano estanhado
  const pins = [];
  for (let i = 0; i < n; i++) {
    const x = startX + i * pitch;

    // Parede interna escura do poço do parafuso
    const wellWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 1.85, h - deckBotY + 0.05, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(resolvedColor).multiplyScalar(0.52), roughness: 0.7, side: THREE.BackSide })
    );
    wellWall.position.set(x, (h + deckBotY) / 2, zScrew);
    group.add(wellWall);

    // Parafuso metálico rebaixado dentro do poço circular com fenda combinada Phillips + fenda reta
    const screwGrp = new THREE.Group();
    screwGrp.position.set(x, 8.45, zScrew);
    screwGrp.rotation.y = i * 0.65 + 0.25;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.66, 0.75, 24), screwMat);
    screwGrp.add(head);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.62, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), screwMat);
    dome.scale.set(1, 0.26, 1);
    dome.position.y = 0.24;
    screwGrp.add(dome);
    // Fenda reta longa + cruz Phillips mais curta
    const sLong = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.26, 0.44), slotMat);
    sLong.position.y = 0.44;
    const sCross = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 1.85), slotMat);
    sCross.position.y = 0.44;
    screwGrp.add(sLong, sCross);
    // Haste roscada descendo do parafuso até a gaiola metálica
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 4.6, 14), screwMat);
    shaft.position.y = -2.5;
    screwGrp.add(shaft);
    group.add(screwGrp);

    // Fundo escuro interno da cavidade do fio (para profundidade realista)
    const cavBack = new THREE.Mesh(new THREE.BoxGeometry(3.75, 4.1, 0.3), darkCavMat);
    cavBack.position.set(x, 3.25, zBack + 1.4);
    group.add(cavBack);

    // Gaiola elevadora metálica em U (visível olhando pela cavidade frontal aberta)
    const cageTop = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.55, 3.3), cageMat);
    cageTop.position.set(x, 4.55, 0.55);
    const cageBot = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.48, 3.3), cageMat);
    cageBot.position.set(x, 1.88, 0.55);
    const cageL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.15, 3.3), cageMat);
    cageL.position.set(x - 1.42, 3.22, 0.55);
    const cageR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.15, 3.3), cageMat);
    cageR.position.set(x + 1.42, 3.22, 0.55);
    // Placa de contato fixa em latão estanhado na base da cavidade (onde o fio é prensado)
    const contactBar = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.45, 3.4), pinMat);
    contactBar.position.set(x, 1.48, 0.50);
    group.add(cageTop, cageBot, cageL, cageR, contactBar);

    // Pino de solda plano estampado (lâmina retangular estanhada com ponta afilada, igual às fotos)
    if (showPins) {
      const pinBlade = new THREE.Mesh(new THREE.BoxGeometry(0.92, 3.45, 0.46), pinMat);
      pinBlade.position.set(x, -1.35, 0);
      pinBlade.castShadow = true;
      const pinTip = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 4), pinMat);
      pinTip.rotation.x = Math.PI;
      pinTip.rotation.y = Math.PI / 4;
      pinTip.scale.set(1.0, 1.0, 0.52);
      pinTip.position.set(x, -3.42, 0);
      group.add(pinBlade, pinTip);
    }

    pins.push({ name: `P${i + 1}`, x, z: 0 });
  }

  group.userData = {
    kind: "terminal_block",
    package: `kre_${n}p`,
    ways: n,
    label: `Borne KRE ${n} Vias (KF301 5.08 mm)`,
    pins
  };
  return group;
}

/* -------------------- 12. JACK DC P4 BARREL (DC-005 — 5.5 × 2.1 mm) -------------------- */
export function createDcJackP43D() {
  const group = new THREE.Group();
  // Dimensões oficiais do datasheet DC-005: 9.0 mm (L) × 11.0 mm (A) × 14.2 mm (C)
  // Colarinho frontal quadrado: 3.3 mm | Furo frontal: Ø6.4 mm centrado em y = 6.5 mm | Pino central: Ø2.0 mm
  // Terminais planos estampados com olhal (4.1 mm abaixo da base):
  //   Pino 3 (SW/Centro): 7.5 mm da frente (x = 0) | Pino 2 (GND/Lateral): 11.0 mm da frente (x = +4.8)
  //   Pino 1/4 (+ Traseiro): 13.5 mm da frente (x = 0)
  const w = 9.0, h = 11.0, len = 14.2;
  const collarLen = 3.3;
  const zFront = len / 2;       // +7.1 mm
  const zBack = -len / 2;       // -7.1 mm
  const zStep = zFront - collarLen; // +3.8 mm
  const holeY = 6.5;            // centro do furo Ø6.4 mm (exact datasheet)
  const boreR = 3.2;            // Ø6.4 mm
  const bodyMat = matMattePlastic(0x161920);
  const darkCavMat = new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: 0.94 });
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.18 });

  // Helper: terminal plano metálico estampado com ponta arredondada e furo circular (olhal de solda) real
  function buildStampedLug(bladeW, bladeH, thick, eyeletR) {
    const hw = bladeW / 2;
    const s = new THREE.Shape();
    // Topo reto em y = 0, desce até y = -(bladeH - hw) e fecha com arco semicircular em y = -bladeH
    s.moveTo(-hw, 0);
    s.lineTo(hw, 0);
    s.lineTo(hw, -(bladeH - hw));
    s.absarc(0, -(bladeH - hw), hw, 0, Math.PI, true);
    s.closePath();
    const ey = new THREE.Path();
    ey.absarc(0, -(bladeH - hw - 0.15), eyeletR, 0, Math.PI * 2, true);
    s.holes.push(ey);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: thick,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 1,
      curveSegments: 18
    });
    geo.translate(0, 0, -thick / 2);
    const m = new THREE.Mesh(geo, pinMat);
    m.castShadow = true;
    return m;
  }

  // 1) Colarinho frontal quadrado (9.0 × 11.0 × 3.3 mm) com abertura circular real Ø6.4 mm
  const faceShape = new THREE.Shape();
  faceShape.moveTo(-w / 2, 0);
  faceShape.lineTo(w / 2, 0);
  faceShape.lineTo(w / 2, h);
  faceShape.lineTo(-w / 2, h);
  faceShape.closePath();
  const faceHole = new THREE.Path();
  faceHole.absarc(0, holeY, boreR, 0, Math.PI * 2, true);
  faceShape.holes.push(faceHole);

  const faceGeo = new THREE.ExtrudeGeometry(faceShape, {
    depth: collarLen,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 32
  });
  faceGeo.translate(0, 0, zStep);
  const face = new THREE.Mesh(faceGeo, bodyMat);
  face.castShadow = true;
  face.receiveShadow = true;
  group.add(face);

  // 2) Corpo traseiro (10.9 mm) com degrau característico atrás do colarinho e teto em arco suave (altura 10.3 mm)
  const rearArchCenterY = 5.8; // 5.8 + 4.5 = 10.3 mm (0.7 mm abaixo do colarinho de 11.0 mm, igual à foto)
  const rearShape = new THREE.Shape();
  rearShape.moveTo(-w / 2, 0);
  rearShape.lineTo(w / 2, 0);
  rearShape.lineTo(w / 2, rearArchCenterY);
  rearShape.absarc(0, rearArchCenterY, w / 2, 0, Math.PI, false);
  rearShape.closePath();
  // Cavidade interna cilíndrica profunda continuando o barril Ø6.4 mm por dentro do corpo
  const rearBore = new THREE.Path();
  rearBore.absarc(0, holeY, boreR - 0.08, 0, Math.PI * 2, true);
  rearShape.holes.push(rearBore);

  const rearHollowGeo = new THREE.ExtrudeGeometry(rearShape, {
    depth: 7.2,
    bevelEnabled: false,
    curveSegments: 28
  });
  rearHollowGeo.translate(0, 0, zStep - 7.2);
  const rearHollow = new THREE.Mesh(rearHollowGeo, bodyMat);
  rearHollow.castShadow = true;
  rearHollow.receiveShadow = true;
  group.add(rearHollow);

  // Bloco traseiro sólido fechando o fundo da cavidade até zBack = -7.1 mm
  const rearCapShape = new THREE.Shape();
  rearCapShape.moveTo(-w / 2, 0);
  rearCapShape.lineTo(w / 2, 0);
  rearCapShape.lineTo(w / 2, rearArchCenterY);
  rearCapShape.absarc(0, rearArchCenterY, w / 2, 0, Math.PI, false);
  rearCapShape.closePath();
  const rearCapGeo = new THREE.ExtrudeGeometry(rearCapShape, {
    depth: (zStep - 7.2) - zBack,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 24
  });
  rearCapGeo.translate(0, 0, zBack);
  const rearCap = new THREE.Mesh(rearCapGeo, bodyMat);
  rearCap.castShadow = true;
  rearCap.receiveShadow = true;
  group.add(rearCap);

  // Parede interna escura do barril + pino central positivo Ø2.0 mm com ponta arredondada brilhante
  const boreWall = new THREE.Mesh(
    new THREE.CylinderGeometry(boreR - 0.05, boreR - 0.05, 10.2, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: 0.92, side: THREE.BackSide })
  );
  boreWall.rotation.x = Math.PI / 2;
  boreWall.position.set(0, holeY, zFront - 5.15);
  const boreBack = new THREE.Mesh(new THREE.CylinderGeometry(boreR - 0.06, boreR - 0.06, 0.25, 24), darkCavMat);
  boreBack.rotation.x = Math.PI / 2;
  boreBack.position.set(0, holeY, zStep - 7.15);
  group.add(boreWall, boreBack);

  const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 8.6, 22), pinMat);
  centerPin.rotation.x = Math.PI / 2;
  centerPin.position.set(0, holeY, zFront - 5.9);
  const pinTip = new THREE.Mesh(new THREE.SphereGeometry(1.0, 18, 14), pinMat);
  pinTip.position.set(0, holeY, zFront - 1.6); // ponta metálica brilhante ~1.6 mm para dentro da face frontal
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 3.8), pinMat);
  leaf.position.set(0, holeY - 2.65, zFront - 3.6);
  group.add(centerPin, pinTip, leaf);

  // 3) 3 terminais planos estampados com ponta arredondada e olhal (4.1 mm abaixo da base, posições exatas do datasheet)
  const zPin3 = zFront - 7.5;   // -0.4 mm (centro inferior - SW/NC)
  const zPin2 = zFront - 11.0;  // -3.9 mm (lateral - GND/Sleeve, x = +4.8 mm)
  const zPin4 = zFront - 13.5;  // -6.4 mm (traseiro - + Central)
  const xPin2 = 4.8;

  // Pino 4 (+ Traseiro): 3.5 × 0.72 mm saindo da parte traseira (visível atrás como aba metálica contínua)
  const lugRear = buildStampedLug(3.5, 9.6, 0.72, 0.72);
  lugRear.position.set(0, 5.5, zPin4);
  group.add(lugRear);

  // Pino 3 (Central inferior): 3.0 × 0.72 mm saindo direto da base em 7.5 mm da frente
  const lugCenter = buildStampedLug(3.0, 4.5, 0.72, 0.65);
  lugCenter.position.set(0, 0.4, zPin3);
  group.add(lugCenter);

  // Pino 2 (Lateral direito - GND/Sleeve): 3.0 × 0.72 mm, fita metálica externa rente à parede +X descendo 4.1 mm
  const lugSide = buildStampedLug(3.0, 10.6, 0.72, 0.68);
  lugSide.rotation.y = Math.PI / 2;
  lugSide.position.set(xPin2, 6.5, zPin2);
  // Pequeno ombro dobrado conectando a fita lateral ao corpo plástico (como visto na foto)
  const sideTabBridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 3.0), pinMat);
  sideTabBridge.position.set(w / 2 + 0.05, 6.0, zPin2);
  group.add(lugSide, sideTabBridge);

  group.userData = {
    kind: "dc_jack",
    package: "dc005_p4",
    label: "Jack DC P4 (DC-005 5.5×2.1 mm)",
    pins: [
      { name: "+",  x: 0,     z: zPin4 },
      { name: "SW", x: 0,     z: zPin3 },
      { name: "-",  x: xPin2, z: zPin2 }
    ]
  };
  return group;
}

/* -------------------- 13. SENSOR ULTRASSÔNICO HC-SR04 -------------------- */
export function createUltrasonicHCSR043D() {
  const group = new THREE.Group();
  // Dimensões reais do HC-SR04: PCB 45.0 × 20.0 × 1.6 mm, transdutores Ø 16.0 × 12.0 mm
  const pcbW = 45.0, pcbH = 20.0, pcbT = 1.6;
  const baseY = 2.6;
  const pcbMat = new THREE.MeshStandardMaterial({ color: 0x0e4da4, roughness: 0.42, metalness: 0.08 });
  const aluMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe8, metalness: 0.90, roughness: 0.24 });
  const meshMat = new THREE.MeshStandardMaterial({ map: createTransducerMeshTexture(), metalness: 0.55, roughness: 0.40 });
  const icMat = matEpoxyBlack();
  const headerMat = matMattePlastic(0x161920);

  // 1) Placa PCB azul vertical com serigrafia frontal
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbT), pcbMat);
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  const frontFace = new THREE.Mesh(
    new THREE.PlaneGeometry(pcbW - 0.1, pcbH - 0.1),
    new THREE.MeshStandardMaterial({ map: createHcSr04FrontTexture(), roughness: 0.42, metalness: 0.06 })
  );
  frontFace.position.set(0, baseY + pcbH / 2, pcbT / 2 + 0.03);
  group.add(frontFace);

  // 2) 2 transdutores ultrassônicos cilíndricos de alumínio Ø 16 mm (T à esquerda, R à direita)
  const canR = 8.0, canInR = 6.7, canL = 12.0;
  const canProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(canR, 0),
    new THREE.Vector2(canR, canL - 0.5),
    new THREE.Vector2(canR - 0.45, canL),
    new THREE.Vector2(canInR + 0.35, canL),
    new THREE.Vector2(canInR, canL - 0.45),
    new THREE.Vector2(canInR, canL - 2.2)
  ];
  const canGeo = new THREE.LatheGeometry(canProfile, 40);
  canGeo.rotateX(Math.PI / 2);

  for (const sx of [-1, 1]) {
    const cx = sx * 13.0;
    const cy = baseY + pcbH / 2;
    const can = new THREE.Mesh(canGeo, aluMat);
    can.position.set(cx, cy, pcbT / 2);
    can.castShadow = true;
    can.receiveShadow = true;
    group.add(can);

    const grille = new THREE.Mesh(new THREE.CircleGeometry(canInR + 0.05, 32), meshMat);
    grille.position.set(cx, cy, pcbT / 2 + canL - 1.4);
    group.add(grille);
  }

  // 3) Cristal oscilador metálico 4.000 MHz no topo central entre os dois transdutores
  const xtalShape = new THREE.Shape();
  xtalShape.absarc(3.0, 0, 1.9, -Math.PI / 2, Math.PI / 2, false);
  xtalShape.absarc(-3.0, 0, 1.9, Math.PI / 2, (Math.PI * 3) / 2, false);
  xtalShape.closePath();
  const xtalGeo = new THREE.ExtrudeGeometry(xtalShape, { depth: 3.0, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.20, bevelSegments: 3, curveSegments: 18 });
  const xtal = new THREE.Mesh(xtalGeo, aluMat);
  xtal.position.set(0, baseY + pcbH - 2.4, pcbT / 2 + 0.1);
  xtal.castShadow = true;
  group.add(xtal);

  // 4) 3 CIs SOIC SMD na face traseira (MAX232, LM324, MCU)
  const backIcs = [
    { x: -15.5, y: baseY + 10.2, w: 9.8, h: 4.0 },
    { x: 0.0,   y: baseY + 10.2, w: 8.8, h: 4.0 },
    { x: 16.5,  y: baseY + 10.2, w: 4.0, h: 9.8 }
  ];
  for (const b of backIcs) {
    const ic = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, 1.4), icMat);
    ic.position.set(b.x, b.y, -pcbT / 2 - 0.7);
    group.add(ic);
  }

  // 5) Barra de 4 pinos macho na borda inferior (VCC, TRIG, ECHO, GND — passo 2.54 mm)
  const header = new THREE.Mesh(new THREE.BoxGeometry(PITCH * 4, 2.5, 2.5), headerMat);
  header.position.set(0, baseY - 1.25, 0);
  group.add(header);

  const pinXs = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
  const pinNames = ["VCC", "TRIG", "ECHO", "GND"];
  pinXs.forEach((px) => {
    group.add(buildStraightPin(px, 0, baseY, 8.5 - baseY, 0.32));
  });

  group.userData = {
    kind: "ultrasonic",
    package: "hc_sr04",
    label: "Sensor Ultrassônico HC-SR04",
    pins: pinXs.map((px, i) => ({ name: pinNames[i], x: px, z: 0 }))
  };
  return group;
}

/* -------------------- 14. MICRO SERVO MOTOR SG90 9g (Animável 0°–180°) -------------------- */
export function createServoSG903D({ angle = 90 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do SG90: corpo 22.8 × 22.7 × 12.2 mm, abas de montagem 32.2 mm
  const bw = 22.8, bh = 22.7, bd = 12.2;
  const baseY = 0.25;
  const shaftX = -5.4;

  const blueBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d56d8,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22
  });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x0f2d7a, roughness: 0.65 });
  const nylonMat = matMattePlastic(0xf4f5f7);
  const screwMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.20 });

  // 1) Carcaça azul opaca em ABS + linhas de junção superior/inferior + abas de fixação + torre
  const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), blueBodyMat);
  body.position.set(0, baseY + bh / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (const sy of [baseY + 3.2, baseY + bh - 4.2]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.08, 0.22, bd + 0.08), seamMat);
    seam.position.set(0, sy, 0);
    group.add(seam);
  }

  const earY = baseY + 15.8;
  const earW = 4.7;
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(earW, 2.4, bd), blueBodyMat);
    ear.position.set(sx * (bw / 2 + earW / 2), earY, 0);
    ear.castShadow = true;
    ear.receiveShadow = true;
    group.add(ear);
    const earHole = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.5, 14), seamMat);
    earHole.position.set(sx * (bw / 2 + 2.7), earY, 0);
    group.add(earHole);
  }

  const turret = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.8, 4.2, 28), blueBodyMat);
  turret.position.set(shaftX, baseY + bh + 2.1, 0);
  turret.castShadow = true;
  turret.receiveShadow = true;
  group.add(turret);
  const turretSec = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 3.6, 20), blueBodyMat);
  turretSec.position.set(shaftX + 5.2, baseY + bh + 1.8, 0);
  turretSec.castShadow = true;
  group.add(turretSec);

  // 2) Etiqueta lateral TowerPro Micro Servo 9g SG90 (frente e verso)
  const lblMat = new THREE.MeshStandardMaterial({ map: createServoLabelTexture(), roughness: 0.42 });
  for (const sz of [-1, 1]) {
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 11.4), lblMat);
    lbl.position.set(0, baseY + 7.6, sz * (bd / 2 + 0.06));
    if (sz < 0) lbl.rotation.y = Math.PI;
    group.add(lbl);
  }

  // 4) Eixo branco estriado + braço (horn) branco giratório (0°–180° via setPosition / setAngle)
  const shaftTopY = baseY + bh + 4.2;
  const spline = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 2.8, 20), nylonMat);
  spline.position.set(shaftX, shaftTopY + 1.4, 0);
  group.add(spline);

  const hornGrp = new THREE.Group();
  hornGrp.position.set(shaftX, shaftTopY + 2.6, 0);

  const hornShape = new THREE.Shape();
  hornShape.absarc(0, 0, 3.3, Math.PI / 2, (Math.PI * 3) / 2, false);
  hornShape.lineTo(14.5, -1.65);
  hornShape.absarc(14.5, 0, 1.65, -Math.PI / 2, Math.PI / 2, false);
  hornShape.closePath();
  const hornGeo = new THREE.ExtrudeGeometry(hornShape, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2, curveSegments: 20 });
  hornGeo.rotateX(-Math.PI / 2);
  const horn = new THREE.Mesh(hornGeo, nylonMat);
  horn.castShadow = true;
  hornGrp.add(horn);

  const holeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const hDot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.65, 10), holeMat);
    hDot.position.set(5.2 + i * 2.1, 0.75, 0);
    hornGrp.add(hDot);
  }
  const hornScrew = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.7, 16), screwMat);
  hornScrew.position.set(0, 1.75, 0);
  hornGrp.add(hornScrew);
  group.add(hornGrp);

  // 5) Chicote 3 vias (Marrom GND, Vermelho VCC, Laranja SIG) saindo pela lateral esquerda + conector DuPont 3 pinos
  const wireColors = [0x5c3a21, 0xdc2626, 0xf97316];
  const connX = -bw / 2 - 14.0;
  wireColors.forEach((col, i) => {
    const zOff = (i - 1) * 1.15;
    const zEnd = (i - 1) * PITCH;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-bw / 2, baseY + 3.2, zOff),
      new THREE.Vector3(-bw / 2 - 5.5, baseY + 2.4, (zOff + zEnd) * 0.5),
      new THREE.Vector3(connX + 3.5, baseY + 2.6, zEnd)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.48, 8, false), matWireInsulation(col)));
  });
  const dupont = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.6, PITCH * 3), matMattePlastic(0x161920));
  dupont.position.set(connX, baseY + 2.6, 0);
  group.add(dupont);
  [-PITCH, 0, PITCH].forEach((pz) => {
    group.add(buildStraightPin(connX - 2.2, pz, baseY + 1.5, 4.8, 0.28));
  });

  const setAngle = (deg) => {
    const clamped = Math.max(0, Math.min(180, Number(deg) || 0));
    group.userData.angle = clamped;
    hornGrp.rotation.y = ((clamped - 90) * Math.PI) / 180;
  };
  const setPosition = (t) => {
    const norm = Math.max(0, Math.min(1, Number(t) || 0));
    setAngle(norm * 180);
  };
  setAngle(angle);

  group.userData = {
    kind: "servo",
    package: "sg90",
    angle,
    label: "Micro Servo Motor SG90 (9g)",
    setAngle,
    setPosition,
    pins: [
      { name: "GND", x: connX - 2.2, z: -PITCH },
      { name: "VCC", x: connX - 2.2, z: 0 },
      { name: "SIG", x: connX - 2.2, z: PITCH }
    ]
  };
  return group;
}

/* -------------------- 15. SENSOR DE TEMPERATURA E UMIDADE DHT11 (4 Pinos) -------------------- */
export function createDht113D() {
  const group = new THREE.Group();
  // Dimensões reais do DHT11: 12.0 × 15.5 × 5.5 mm em ABS azul-celeste com grade frontal vazada
  const w = 12.0, h = 15.5, d = 5.5;
  const baseY = 2.6;
  const skyBlueMat = new THREE.MeshPhysicalMaterial({
    color: 0x38b6f0,
    roughness: 0.36,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.35
  });
  const innerPcbMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.72 });
  const sensorElemMat = new THREE.MeshStandardMaterial({ color: 0xb47b3a, metalness: 0.65, roughness: 0.38 });

  // 1) Carcaça traseira sólida + bloco interno escuro do elemento sensor
  const backShell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.56), skyBlueMat);
  backShell.position.set(0, baseY + h / 2, -d * 0.22);
  backShell.castShadow = true;
  backShell.receiveShadow = true;
  group.add(backShell);

  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(w - 1.6, h - 1.8, 0.8), innerPcbMat);
  innerCore.position.set(0, baseY + h / 2, 0.35);
  group.add(innerCore);
  const sensePad = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.2, 0.4), sensorElemMat);
  sensePad.position.set(0, baseY + h * 0.54, 0.80);
  group.add(sensePad);

  // 2) Moldura frontal e grade 4×4 vazada (barras horizontais e verticais reais formando 16 furos quadrados)
  const frontZ = d * 0.28;
  const frontDepth = d * 0.44;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, frontDepth), skyBlueMat);
  topBar.position.set(0, baseY + h - 0.75, frontZ);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, frontDepth), skyBlueMat);
  botBar.position.set(0, baseY + 1.1, frontZ);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, frontDepth), skyBlueMat);
  leftBar.position.set(-w / 2 + 0.7, baseY + h / 2, frontZ);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, frontDepth), skyBlueMat);
  rightBar.position.set(w / 2 - 0.7, baseY + h / 2, frontZ);
  group.add(topBar, botBar, leftBar, rightBar);

  for (let ix = -1; ix <= 1; ix++) {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, h - 3.2, frontDepth), skyBlueMat);
    vBar.position.set(ix * 2.45, baseY + h / 2 + 0.35, frontZ);
    group.add(vBar);
  }
  for (let iy = 0; iy < 3; iy++) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w - 2.4, 0.95, frontDepth), skyBlueMat);
    hBar.position.set(0, baseY + 4.35 + iy * 3.1, frontZ);
    group.add(hBar);
  }

  // 3) 4 terminais retos em linha (passo 2.54 mm: VCC, DATA, NC, GND)
  const pinXs = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
  const pinNames = ["VCC", "DATA", "NC", "GND"];
  pinXs.forEach((px) => {
    group.add(buildStraightPin(px, 0, baseY + 0.2, 6.2, 0.26));
  });

  group.userData = {
    kind: "dht11",
    package: "dht11_4pin",
    label: "Sensor de Temperatura/Umidade DHT11",
    pins: pinXs.map((px, i) => ({ name: pinNames[i], x: px, z: 0 }))
  };
  return group;
}

/* -------------------- 16. DISPLAY LCD 16x2 (HD44780 / 1602A) -------------------- */
export function createLcd16x23D({ variant = "blue", line1 = "PaperDash SPICE", line2 = "LCD 16x2  5.00V" } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do módulo 1602A: PCB 80.0 × 36.0 × 1.6 mm, moldura preta 71.2 × 24.2 × 7.6 mm, furos M3 75 × 31 mm
  const pcbW = 80.0, pcbD = 36.0, pcbH = 1.6;
  const baseY = 2.6; // altura dos pinos acima da protoboard

  const pcbMat = matPcbSubstrate(variant === "green" ? 0x166534 : 0x134e3a);
  const goldMat = matGoldMetal();
  const holeMat = matHoleInterior();
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x111318, metalness: 0.72, roughness: 0.34 });
  const diffuserMat = matMattePlastic(0xf1f5f9);
  const shroudMat = matMattePlastic(0x181b22);

  // 1) PCB FR4 verde com 4 furos de fixação M3 vazados reais nos cantos (75 × 31 mm)
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, material: pcbMat, ringMat: goldMat,
    holes: [
      [-37.5, -15.5, 1.5, 2.3], [37.5, -15.5, 1.5, 2.3],
      [-37.5,  15.5, 1.5, 2.3], [37.5,  15.5, 1.5, 2.3]
    ]
  });
  group.add(pcb);

  // 2) Difusor acrílico branco do backlight + bloco lateral dos LEDs (A/K)
  const diffH = 2.6;
  const diff = new THREE.Mesh(new THREE.BoxGeometry(70.0, diffH, 23.6), diffuserMat);
  diff.position.set(0, baseY + pcbH + diffH / 2, 0.4);
  group.add(diff);

  const ledSide = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 12.0), diffuserMat);
  ledSide.position.set(36.2, baseY + pcbH + 1.6, 0.4);
  group.add(ledSide);

  // 3) Moldura metálica preta estampada (4 barras formando janela real rebaixada de 64.5 × 14.5 mm)
  const bzW = 71.2, bzD = 24.2, bzH = 5.4;
  const winW = 64.5, winD = 14.5;
  const bzY = baseY + pcbH + diffH + bzH / 2;
  const sideBarW = (bzW - winW) / 2;
  const tbBarD = (bzD - winD) / 2;

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(bzW, bzH, tbBarD), bezelMat);
  topBar.position.set(0, bzY, 0.4 - (winD + tbBarD) / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(bzW, bzH, tbBarD), bezelMat);
  botBar.position.set(0, bzY, 0.4 + (winD + tbBarD) / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(sideBarW, bzH, winD), bezelMat);
  leftBar.position.set(-(winW + sideBarW) / 2, bzY, 0.4);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(sideBarW, bzH, winD), bezelMat);
  rightBar.position.set((winW + sideBarW) / 2, bzY, 0.4);
  [topBar, botBar, leftBar, rightBar].forEach((m) => { m.castShadow = true; m.receiveShadow = true; group.add(m); });

  // 4) Tela LCD retroiluminada com textura procedural 16x2
  const screenTex = createLcd16x2ScreenTexture(variant, line1, line2);
  const screenMat = new THREE.MeshPhysicalMaterial({
    map: screenTex,
    emissiveMap: screenTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: variant === "green" ? 0.30 : 0.45,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(winW + 0.4, winD + 0.4), screenMat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(0, baseY + pcbH + diffH + bzH - 1.1, 0.4);
  group.add(screen);

  // 5) Barra de 16 pinos no canto superior esquerdo (VSS..K, passo 2.54 mm)
  const pinNames = ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"];
  const startX = -32.0;
  const headerZ = -15.5;
  const shroud = new THREE.Mesh(new THREE.BoxGeometry(16 * PITCH, 2.5, 2.5), shroudMat);
  shroud.position.set(startX + 7.5 * PITCH, baseY - 1.25, headerZ);
  group.add(shroud);

  const pins = [];
  for (let i = 0; i < 16; i++) {
    const px = startX + i * PITCH;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, pcbH + 0.08, 12), goldMat);
    pad.position.set(px, baseY + pcbH / 2, headerZ);
    group.add(pad);
    group.add(buildStraightPin(px, headerZ, baseY + pcbH + 0.4, 8.5 - baseY, 0.30));
    pins.push({ name: pinNames[i], x: px, z: headerZ });
  }

  group.userData = {
    kind: "lcd16x2",
    package: `lcd_16x2_${variant}`,
    label: `Display LCD 16×2 (${variant === "green" ? "Verde/Preto" : "Azul/Branco"})`,
    pins
  };
  return group;
}

/* -------------------- 17. DISPLAY OLED 0.96" I2C (SSD1306 128x64) -------------------- */
export function createOled0963D() {
  const group = new THREE.Group();
  // Dimensões datasheet OLED 0.96" I2C (ER-OLEDM0.96-1 / SSD1306): PCB 27.3 × 27.8 × 1.2 mm, furos 23.3 × 23.8 mm, área ativa 21.744 × 10.864 mm
  const pcbW = 27.3, pcbD = 27.8, pcbH = 1.2;
  const baseY = 2.6;

  const pcbSideMat = matPcbSubstrate(0x12498a);
  const pcbTopMat = new THREE.MeshStandardMaterial({
    map: createOled096PcbTexture(),
    roughness: 0.45,
    metalness: 0.08
  });
  const goldMat = matGoldMetal();
  const holeMat = matHoleInterior();
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x07090e,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04
  });
  const fpcMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.35 });
  const shroudMat = matMattePlastic(0x181b22);

  // 1) PCB azul com serigrafia GND/VCC/SCL/SDA e 4 furos M2 vazados reais nos cantos (23.3 × 23.8 mm)
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, material: pcbSideMat, topTex: pcbTopMat.map, ringMat: goldMat,
    holes: [
      [-11.65, -11.9, 1.05, 1.75], [11.65, -11.9, 1.05, 1.75],
      [-11.65,  11.9, 1.05, 1.75], [11.65,  11.9, 1.05, 1.75]
    ]
  });
  group.add(pcb);

  // 2) Painel de vidro preto brilhante OLED + tela ativa emissiva dual-color (amarelo/ciano)
  const glassW = 26.7, glassD = 19.2, glassH = 1.4;
  const glassZ = 2.0;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(glassW, glassH, glassD), glassMat);
  glass.position.set(0, baseY + pcbH + glassH / 2, glassZ);
  glass.castShadow = true;
  glass.receiveShadow = true;
  group.add(glass);

  const screenTex = createOled096ScreenTexture();
  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    emissiveMap: screenTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.9,
    roughness: 0.12,
    metalness: 0.02
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(21.74, 10.86), screenMat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(0, baseY + pcbH + glassH + 0.04, glassZ - 0.5);
  group.add(screen);

  // 3) Cabo flat flexível (FPC âmbar) dobrando na borda inferior do vidro para trás da PCB
  const fpcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, baseY + pcbH + 0.5, glassZ + glassD / 2 - 0.5),
    new THREE.Vector3(0, baseY + pcbH + 0.4, pcbD / 2 + 0.65),
    new THREE.Vector3(0, baseY + pcbH * 0.3, pcbD / 2 + 0.75),
    new THREE.Vector3(0, baseY - 0.25, pcbD / 2 - 1.5)
  ]);
  const fpcShape = new THREE.Shape();
  fpcShape.moveTo(-6.0, -0.1);
  fpcShape.lineTo(6.0, -0.1);
  fpcShape.lineTo(6.0, 0.1);
  fpcShape.lineTo(-6.0, 0.1);
  fpcShape.closePath();
  // Tira plana dobrada acompanhando a borda inferior
  const fpcPts = fpcCurve.getPoints(12);
  for (let i = 0; i < fpcPts.length - 1; i++) {
    const a = fpcPts[i], b = fpcPts[i + 1];
    const segLen = a.distanceTo(b);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.18, segLen + 0.08), fpcMat);
    seg.position.copy(a).add(b).multiplyScalar(0.5);
    seg.lookAt(b);
    group.add(seg);
  }

  // 4) Header 4 pinos I2C no topo (GND, VCC, SCL, SDA)
  const pinNames = ["GND", "VCC", "SCL", "SDA"];
  const pinXs = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
  const headerZ = -11.9;
  const shroud = new THREE.Mesh(new THREE.BoxGeometry(4 * PITCH, 2.5, 2.5), shroudMat);
  shroud.position.set(0, baseY - 1.25, headerZ);
  group.add(shroud);

  pinXs.forEach((px) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, pcbH + 0.08, 12), goldMat);
    pad.position.set(px, baseY + pcbH / 2, headerZ);
    group.add(pad);
    group.add(buildStraightPin(px, headerZ, baseY + pcbH + 0.4, 8.5 - baseY, 0.30));
  });

  group.userData = {
    kind: "oled096",
    package: "oled_096_i2c",
    label: 'Display OLED 0.96" I2C (SSD1306)',
    pins: pinXs.map((px, i) => ({ name: pinNames[i], x: px, z: headerZ }))
  };
  return group;
}

/* -------------------- 18. ARDUINO NANO V3 (ATmega328P, 30 Pinos) -------------------- */
export function createArduinoNano3D() {
  const group = new THREE.Group();
  // Dimensões oficiais CAD Nano V3.3 (A000005): PCB 43.18 × 17.78 × 1.6 mm (envelope nominal 45 × 18 mm com Mini-USB), passo 2.54 mm, afastamento 15.24 mm
  const boardW = 43.18, boardD = 17.78, boardH = 1.6;
  const baseY = 2.6; // acima da protoboard pelos pinos machos
  const topY = baseY + boardH;

  const pcbEdgeMat = matPcbSubstrate(0x115c8f);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: createArduinoNanoPcbTexture(), roughness: 0.44, metalness: 0.06 });
  const metalMat = matAluminum();
  const leadMat = matLeadMetal();
  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const hdrMat = matMattePlastic(0x161920);
  const holeMat = matHoleInterior();

  // 1) PCB FR4 azul-Arduino com serigrafia completa e 4 furos M1.6 vazados reais (Ø1.65 mm)
  const hxN = boardW / 2 - 1.6, hzN = boardD / 2 - 1.6;
  const pcb = buildDrilledPcb({
    w: boardW, h: boardH, d: boardD, baseY, material: pcbEdgeMat, topTex: pcbTopMat.map, ringMat: goldMat,
    holes: [
      [-hxN, -hzN, 0.83, 1.18], [hxN, -hzN, 0.83, 1.18],
      [-hxN,  hzN, 0.83, 1.18], [hxN,  hzN, 0.83, 1.18]
    ]
  });
  group.add(pcb);

  // 2) Porta Mini-USB metálica na extremidade esquerda (-X)
  const usbW = 9.2, usbH = 3.9, usbD = 7.7;
  const usb = new THREE.Mesh(new THREE.BoxGeometry(usbW, usbH, usbD), metalMat);
  usb.position.set(-boardW / 2 + usbW / 2 - 1.4, topY + usbH / 2, 0);
  usb.castShadow = true;
  const usbCavity = new THREE.Mesh(new THREE.BoxGeometry(0.4, usbH - 1.1, usbD - 1.3), holeMat);
  usbCavity.position.set(-boardW / 2 - 1.42, topY + usbH / 2, 0);
  const usbTongue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, usbD - 2.4), matMattePlastic(0x1f2937));
  usbTongue.position.set(-boardW / 2 - 1.25, topY + usbH / 2 + 0.1, 0);
  group.add(usb, usbCavity, usbTongue);

  // 3) Microcontrolador ATmega328P TQFP-32 girado a 45° no centro
  const mcuGrp = new THREE.Group();
  mcuGrp.position.set(-0.5, topY, 0);
  mcuGrp.rotation.y = Math.PI / 4;
  const mcuBody = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.0, 7.0), darkMat);
  mcuBody.position.y = 0.5;
  mcuBody.castShadow = true;
  mcuGrp.add(mcuBody);
  // 8 pinos SMD por lado (32 pinos)
  for (let side = 0; side < 4; side++) {
    const sg = new THREE.Group();
    sg.rotation.y = (side * Math.PI) / 2;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 1.0), leadMat);
      p.position.set((i - 3.5) * 0.76, 0.2, 3.85);
      sg.add(p);
    }
    mcuGrp.add(sg);
  }
  group.add(mcuGrp);

  // 4) Botão RESET táctil SMD no centro-frente (+X)
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 4.6), matMattePlastic(0x1f2229));
  rstBase.position.set(7.2, topY + 0.45, 0);
  const rstTop = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.25, 4.7), metalMat);
  rstTop.position.set(7.2, topY + 1.02, 0);
  const rstCap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.9, 16), matGlossPlastic(0xf8fafc));
  rstCap.position.set(7.2, topY + 1.55, 0);
  group.add(rstBase, rstTop, rstCap);

  // 5) Header ICSP 2×3 na extremidade direita (+X)
  const icspX = boardW / 2 - 3.4;
  const icspBase = new THREE.Mesh(new THREE.BoxGeometry(2 * PITCH + 0.3, 2.4, 3 * PITCH + 0.3), hdrMat);
  icspBase.position.set(icspX, topY + 1.2, 0);
  group.add(icspBase);
  for (let ix = 0; ix < 2; ix++) {
    for (let iz = 0; iz < 3; iz++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.62, 6.0, 0.62), goldMat);
      p.position.set(icspX + (ix - 0.5) * PITCH, topY + 3.2, (iz - 1) * PITCH);
      group.add(p);
    }
  }

  // 6) 4 LEDs SMD (TX, RX, PWR verde, L âmbar) próximos ao USB
  const addSmdLed = (x, z, color, intensity) => {
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 0.95), m);
    b.position.set(x, topY + 0.33, z);
    group.add(b);
    return m;
  };
  addSmdLed(-11.2, -3.4, 0xf59e0b, 0.25); // TX
  addSmdLed(-11.2, -1.15, 0xf59e0b, 0.25); // RX
  addSmdLed(-11.2, 1.1, 0x22c55e, 1.8);   // PWR
  const ledLMat = addSmdLed(-11.2, 3.35, 0xef4444, 0.3); // L

  // 7) Ressonador cerâmico 16 MHz + regulador AMS1117 na face inferior
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 1.4), metalMat);
  xtal.position.set(5.4, topY + 0.45, -3.6);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.5, 3.5), darkMat);
  reg.position.set(-4.0, baseY - 0.75, 0);
  group.add(xtal, reg);

  // 8) Duas barras de 15 pinos machos (passo 2.54 mm, afastamento 6 × PITCH = 15.24 mm)
  const rowZ = 3 * PITCH;
  const topPinNames = ["TX1", "RX0", "RST", "GND", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12"];
  const botPinNames = ["VIN", "GND", "RST", "5V", "A7", "A6", "A5", "A4", "A3", "A2", "A1", "A0", "REF", "3V3", "D13"];
  const pins = [];

  for (const [rz, names] of [[-rowZ, topPinNames], [rowZ, botPinNames]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(15 * PITCH, 2.5, 2.5), hdrMat);
    bar.position.set(0, baseY - 1.25, rz);
    group.add(bar);
    for (let i = 0; i < 15; i++) {
      const px = (i - 7) * PITCH;
      group.add(buildStraightPin(px, rz, topY + 0.4, 8.5 - baseY, 0.30));
      pins.push({ name: names[i], x: px, z: rz });
    }
  }

  group.userData = {
    kind: "arduino_nano",
    package: "ARDUINO_NANO_V3",
    label: "Arduino Nano V3",
    setLedL: (v) => { ledLMat.emissiveIntensity = Math.max(0, Math.min(1, Number(v) || 0)) * 2.2; },
    pins
  };
  return group;
}

/* -------------------- 19. TECLADO MATRICIAL 4x4 (MEMBRANA + CABO FLAT 8 PINOS) -------------------- */
export function createKeypad4x43D() {
  const group = new THREE.Group();
  // Dimensões reais do teclado membrana 4×4: corpo 69.0 × 76.0 × 0.8 mm + cabo flat + conector Dupont 8 vias
  const padW = 69.0, padD = 76.0, padH = 0.8;
  const baseY = 0.2;

  const sideMat = matMattePlastic(0x161920);
  const faceMat = new THREE.MeshStandardMaterial({
    map: createKeypad4x4Texture(),
    roughness: 0.34,
    metalness: 0.04
  });
  const domeClearMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    clearcoat: 0.7
  });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.55, metalness: 0.1 });
  const traceMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.35, metalness: 0.65 });
  const connMat = matMattePlastic(0x14171f);
  const holeMat = matHoleInterior();

  // 1) Corpo principal da membrana com serigrafia das 16 teclas
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(padW, padH, padD),
    [sideMat, sideMat, faceMat, sideMat, sideMat, sideMat]
  );
  body.position.set(0, baseY + padH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2) Relevo tátil 3D sutil (16 domos sobre cada tecla)
  const startX = -22.2, stepX = 14.8;
  const startZ = -23.7, stepZ = 15.8;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const dome = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.35, 11.4), domeClearMat);
      dome.position.set(startX + c * stepX, baseY + padH + 0.17, startZ + r * stepZ);
      group.add(dome);
    }
  }

  // 3) Cabo flat flexível saindo da borda inferior (+Z) com 8 trilhas visíveis
  const ribW = 20.5, ribLen = 18.0;
  const ribZ = padD / 2 + ribLen / 2;
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(ribW, 0.22, ribLen), ribbonMat);
  ribbon.position.set(0, baseY + 0.3, ribZ);
  group.add(ribbon);

  for (let i = 0; i < 8; i++) {
    const tx = (i - 3.5) * 2.15;
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.25, ribLen - 0.6), traceMat);
    tr.position.set(tx, baseY + 0.31, ribZ);
    group.add(tr);
  }

  // 4) Conector fêmea Dupont 8 vias (R1..R4, C1..C4) na ponta do cabo flat
  const connZ = padD / 2 + ribLen + 4.8;
  const connW = 8 * PITCH + 0.4;
  const conn = new THREE.Mesh(new THREE.BoxGeometry(connW, 2.54, 10.2), connMat);
  conn.position.set(0, baseY + 1.27, connZ);
  conn.castShadow = true;
  group.add(conn);

  const pinNames = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"];
  const pins = [];
  for (let i = 0; i < 8; i++) {
    const px = (i - 3.5) * PITCH;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.4), holeMat);
    hole.position.set(px, baseY + 1.27, connZ + 5.05);
    group.add(hole);
    pins.push({ name: pinNames[i], x: px, z: connZ + 5.1 });
  }

  group.userData = {
    kind: "keypad4x4",
    package: "keypad_4x4",
    label: "Teclado Matricial 4×4",
    pins
  };
  return group;
}

/* -------------------- 20. CHAVE GANGORRA DE PAINEL KCD1-101 (21 × 15 mm, Snap-In) -------------------- */
export function createRockerSwitchKCD13D({ closed = false, color = "#161920" } = {}) {
  const group = new THREE.Group();
  // Dimensões datasheet KCD1-101:
  // - Moldura superior (flange): 21.0 × 15.0 × 2.0 mm
  // - Corpo de encaixe (para recorte 19.2 × 13.0 mm): 19.0 × 12.8 × 13.0 mm
  // - Terminais Faston 4.8 × 0.8 × 6.8 mm (passo 7.0 mm)
  const bezelW = 21.0, bezelD = 15.0, bezelH = 2.0;
  const bodyW = 19.0, bodyD = 12.8, bodyH = 13.0;
  const baseY = 6.8; // altura livre para os terminais Faston abaixo do corpo
  const flangeY = baseY + bodyH;

  const housingMat = matMattePlastic(0x161920);
  const rockerMat = matGlossPlastic(color);
  const oiMat = new THREE.MeshBasicMaterial({
    map: createRockerTopTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });
  const spadeMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, metalness: 0.90, roughness: 0.22 });
  const holeMat = matHoleInterior();

  // 1) Corpo inferior retangular em Nylon 66 (encaixe no recorte 19.2 × 13.0 mm)
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), housingMat);
  body.position.set(0, baseY + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Travas elásticas duplas snap-in nas laterais curtas (-X e +X) com degrau de retenção
  for (const sx of [-1, 1]) {
    for (const sz of [-3.2, 3.2]) {
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.lineTo(1.25 * sx, 1.4);
      wingShape.lineTo(1.05 * sx, 6.2);
      wingShape.lineTo(0, 8.2);
      wingShape.closePath();
      const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 3.4, bevelEnabled: false });
      wingGeo.translate(0, 0, -1.7);
      const wing = new THREE.Mesh(wingGeo, housingMat);
      wing.position.set(sx * (bodyW / 2 - 0.1), flangeY - 9.4, sz);
      wing.castShadow = true;
      group.add(wing);
    }
  }

  // 2) Moldura superior vazada real (21.0 × 15.0 × 2.0 mm com abertura interna 16.4 × 10.8 mm)
  const fShape = new THREE.Shape();
  const hw = bezelW / 2, hd = bezelD / 2, fr = 0.9;
  fShape.moveTo(-hw + fr, -hd);
  fShape.lineTo(hw - fr, -hd);
  fShape.quadraticCurveTo(hw, -hd, hw, -hd + fr);
  fShape.lineTo(hw, hd - fr);
  fShape.quadraticCurveTo(hw, hd, hw - fr, hd);
  fShape.lineTo(-hw + fr, hd);
  fShape.quadraticCurveTo(-hw, hd, -hw, hd - fr);
  fShape.lineTo(-hw, -hd + fr);
  fShape.quadraticCurveTo(-hw, -hd, -hw + fr, -hd);

  const holePath = new THREE.Path();
  const iw = 8.2, id = 5.4;
  holePath.moveTo(-iw, -id);
  holePath.lineTo(iw, -id);
  holePath.lineTo(iw, id);
  holePath.lineTo(-iw, id);
  holePath.closePath();
  fShape.holes.push(holePath);

  const bezelGeo = new THREE.ExtrudeGeometry(fShape, {
    depth: bezelH,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.22,
    bevelSegments: 2
  });
  bezelGeo.rotateX(-Math.PI / 2);
  const bezel = new THREE.Mesh(bezelGeo, housingMat);
  bezel.position.set(0, flangeY, 0);
  bezel.castShadow = true;
  bezel.receiveShadow = true;
  group.add(bezel);

  // Fundo escuro interno da cavidade da moldura
  const cavityFloor = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.4, 10.6), holeMat);
  cavityFloor.position.set(0, flangeY + 0.1, 0);
  group.add(cavityFloor);

  // 3) Tecla gangorra côncava embutida na cavidade (pivô abaixo da borda para nunca flutuar)
  const rockerPivot = new THREE.Group();
  rockerPivot.position.set(0, flangeY - 0.6, 0);

  const halfLen = 7.7;
  const yCenter = 3.4;
  const yEnd = 5.4;
  // Perfil em barco (base mergulha na cavidade, topo côncavo suave)
  const rShape = new THREE.Shape();
  rShape.moveTo(-halfLen, 0);
  rShape.lineTo(-halfLen, yEnd);
  rShape.quadraticCurveTo(0, 2 * yCenter - yEnd, halfLen, yEnd);
  rShape.lineTo(halfLen, 0);
  rShape.closePath();

  const rGeo = new THREE.ExtrudeGeometry(rShape, {
    depth: 10.0,
    bevelEnabled: true,
    bevelThickness: 0.2,
    bevelSize: 0.16,
    bevelSegments: 2,
    curveSegments: 24
  });
  rGeo.translate(0, 0, -5.0);
  const rockerMesh = new THREE.Mesh(rGeo, rockerMat);
  rockerMesh.castShadow = true;
  rockerPivot.add(rockerMesh);

  // Película curva acompanhando exatamente a parábola côncava do topo (sem jamais cortar a tecla)
  const oiGeo = new THREE.PlaneGeometry(14.6, 9.2, 24, 1);
  oiGeo.rotateX(-Math.PI / 2);
  const posAttr = oiGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const t = x / halfLen; // -1..1
    const yCurve = yCenter + (yEnd - yCenter) * (t * t);
    posAttr.setY(i, yCurve + 0.24);
  }
  oiGeo.computeVertexNormals();
  const oiMesh = new THREE.Mesh(oiGeo, oiMat);
  rockerPivot.add(oiMesh);
  group.add(rockerPivot);

  // 4) 2 Terminais Faston 4.8 × 0.8 × 6.8 mm (passo 7.0 mm) com ponta chanfrada e furo Ø1.4 mm
  const pinXs = [-3.5, 3.5];
  for (const px of pinXs) {
    const spade = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6.8, 4.8), spadeMat);
    spade.position.set(px, baseY - 3.4, 0);
    spade.castShadow = true;
    group.add(spade);
    const spHole = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.9, 12), holeMat);
    spHole.rotation.z = Math.PI / 2;
    spHole.position.set(px, baseY - 4.5, 0);
    group.add(spHole);
  }

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    rockerPivot.rotation.z = isClosed ? -0.21 : 0.21;
  };
  setClosed(closed);

  group.userData = {
    kind: "rocker_kcd1",
    package: "kcd1_101",
    closed: !!closed,
    label: "Chave Gangorra KCD1 (21×15 mm)",
    setClosed,
    pins: [
      { name: "COM", x: pinXs[0], z: 0 },
      { name: "NO",  x: pinXs[1], z: 0 }
    ]
  };
  return group;
}

/* -------------------- 21. CHAVE ALAVANCA MINI TOGGLE MTS-102 (SPDT, Rosca M6×0.5) -------------------- */
export function createToggleSwitchMTS1023D({ closed = false } = {}) {
  const group = new THREE.Group();
  // Dimensões do desenho técnico MTS-102:
  // Corpo fenólico azul + carcaça metálica: 13.2 × 7.9 × 9.5 mm
  // Terminais de solda abaixo do corpo: 4.0 mm (total 13.5 mm), largura 2.0 mm, passo 4.7 mm, com furo real passante
  // Bucha rosqueada M6×0.5: Ø6.0 × 9.0 mm (oca no topo) com 2 porcas sextavadas + arruela de trava com lingüeta + arruela de pressão
  // Alavanca cromada cônica: 11.0 mm acima da bucha, ponta Ø3.0 mm, ângulo total de basculamento 24° (±12°)
  const bodyW = 13.2, bodyD = 7.9, bodyH = 9.5;
  const lugLen = 4.0;
  const baseY = lugLen;
  const topY = baseY + bodyH; // 13.5 mm
  const bushH = 9.0;

  const bluePhenolicMat = matGlossPlastic(0x1e4fc2);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, metalness: 0.96, roughness: 0.10 });
  const nickelMat = new THREE.MeshStandardMaterial({ color: 0xd4dbe4, metalness: 0.88, roughness: 0.24 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.86, roughness: 0.28 });
  const plateTex = createMts102PlateTexture();
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, metalness: 0.82, roughness: 0.30 });
  const leadMat = matLeadMetal();
  const boreMat = matHoleInterior();

  // 1) Corpo fenólico azul + divisórias/nervuras inferiores + carcaça metálica crimpada (topo + faces frontal/traseira)
  const topCapH = 0.82;
  const blueH = bodyH - topCapH;
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, blueH, bodyD), bluePhenolicMat);
  body.position.set(0, baseY + blueH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Saliências isolantes arredondadas na base entre os terminais e nervuras laterais sutis
  for (const bx of [-2.35, 2.35]) {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, bodyD - 1.2, 14), bluePhenolicMat);
    boss.rotation.x = Math.PI / 2;
    boss.scale.set(1.0, 1.0, 0.48);
    boss.position.set(bx, baseY - 0.02, 0);
    group.add(boss);
  }
  for (const side of [-1, 1]) {
    for (const rz of [-2.2, 0, 2.2]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.0, 0.55), bluePhenolicMat);
      rib.position.set(side * (bodyW / 2 + 0.08), baseY + 1.55, rz);
      group.add(rib);
    }
  }

  // Tampa superior da carcaça metálica estampada
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.16, topCapH, bodyD + 0.16), frameMat);
  topCap.position.set(0, topY - topCapH / 2, 0);
  topCap.castShadow = true;
  topCap.receiveShadow = true;
  group.add(topCap);

  // Placas metálicas frontais/traseiras dobradas com gravação "6A 125VAC / 3A 250VAC"
  const skirtW = 10.2;
  const skirtH = 5.9;
  const skirtT = 0.26;
  const skirtY = topY - topCapH - skirtH / 2 + 0.04;
  const plateMats = [frameMat, frameMat, frameMat, frameMat, plateMat, plateMat];
  for (const sz of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(skirtW, skirtH, skirtT), plateMats);
    skirt.position.set(0, skirtY, sz * (bodyD / 2 + skirtT / 2 - 0.02));
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    group.add(skirt);

    // Pequenas abas de crimpagem inferiores segurando o corpo fenólico
    for (const cx of [-3.9, 3.9]) {
      const crimp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.34), frameMat);
      crimp.position.set(cx, skirtY - skirtH / 2 - 0.12, sz * (bodyD / 2 + 0.09));
      group.add(crimp);
    }
  }

  // 2) Bucha rosqueada M6×0.5 (Ø6.0 × 9.0 mm) com cavidade central oca real e chanfro superior
  const bushProfile = [
    new THREE.Vector2(1.62, 0.0),
    new THREE.Vector2(2.82, 0.0),
    new THREE.Vector2(2.82, bushH - 0.38),
    new THREE.Vector2(2.42, bushH),
    new THREE.Vector2(1.78, bushH),
    new THREE.Vector2(1.62, bushH - 0.18),
    new THREE.Vector2(1.62, 4.2),
    new THREE.Vector2(0.0, 4.2)
  ];
  const bushing = new THREE.Mesh(new THREE.LatheGeometry(bushProfile, 32), nickelMat);
  bushing.position.set(0, topY, 0);
  bushing.castShadow = true;
  bushing.receiveShadow = true;
  group.add(bushing);

  // Interior escurecido da cavidade da bucha para profundidade realista ao redor da alavanca
  const boreSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(1.59, 1.59, 4.5, 24, 1, true),
    boreMat
  );
  boreSleeve.material = boreMat.clone();
  boreSleeve.material.side = THREE.BackSide;
  boreSleeve.position.set(0, topY + 6.55, 0);
  group.add(boreSleeve);

  // Rosca fina M6×0.5 (passo 0.5 mm ao longo da bucha)
  for (let yOff = 0.65; yOff <= bushH - 0.65; yOff += 0.5) {
    const tr = new THREE.Mesh(new THREE.TorusGeometry(2.86, 0.13, 8, 28), nickelMat);
    tr.rotation.x = Math.PI / 2;
    tr.position.set(0, topY + yOff, 0);
    group.add(tr);
  }

  // Auxiliar: porca sextavada chanfrada com furo central M6 real
  const makeHexNut = (thickness) => {
    const shape = new THREE.Shape();
    const rOut = 4.62; // 8.0 mm entre faces planas (padrão M6 painel)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = Math.cos(a) * rOut;
      const py = Math.sin(a) * rOut;
      if (i === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, 3.04, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const bevel = 0.12;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2, thickness - 2 * bevel),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: 0.10,
      bevelSegments: 2,
      curveSegments: 20
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, bevel, 0);
    const mesh = new THREE.Mesh(geo, nickelMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Auxiliar: arruela circular com furo central M6 real
  const makeRingWasher = (rOut, rIn, thickness) => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 1,
      curveSegments: 28
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0.05, 0);
    const mesh = new THREE.Mesh(geo, nickelMat);
    mesh.castShadow = true;
    return mesh;
  };

  // Conjunto de fixação em painel (de baixo para cima, conforme foto e desenho técnico):
  // 2a) Porca sextavada inferior encostada no corpo
  const lowerNut = makeHexNut(1.42);
  lowerNut.position.set(0, topY + 0.02, 0);
  group.add(lowerNut);

  // 2b) Arruela de trava (anti-giro) com lingüeta dobrada à esquerda
  const tabWasher = makeRingWasher(5.45, 3.08, 0.50);
  tabWasher.position.set(0, topY + 1.46, 0);
  group.add(tabWasher);

  const tabBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.56, 1.55), nickelMat);
  tabBase.position.set(-5.75, topY + 1.76, 0);
  const tabLip = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 1.55), nickelMat);
  tabLip.position.set(-6.18, topY + 2.28, 0);
  tabLip.castShadow = true;
  group.add(tabBase, tabLip);

  // 2c) Arruela de pressão / dentada
  const lockWasher = makeRingWasher(4.95, 3.08, 0.46);
  lockWasher.position.set(0, topY + 2.08, 0);
  group.add(lockWasher);

  // 2d) Porca sextavada superior
  const upperNut = makeHexNut(1.62);
  upperNut.rotation.y = Math.PI / 6;
  upperNut.position.set(0, topY + 2.66, 0);
  group.add(upperNut);

  // 3) Alavanca cromada cônica contínua (11.0 mm acima da bucha, ponta Ø3.0 mm, basculamento total 24° = ±12°)
  const leverPivot = new THREE.Group();
  const pivotInset = 1.6;
  leverPivot.position.set(0, topY + bushH - pivotInset, 0);

  const leverTotalFromPivot = 11.0 + pivotInset; // 12.6 mm (11.0 mm acima da bucha)
  const tipR = 1.50; // Ø3.0 mm no desenho
  const shaftEndY = leverTotalFromPivot - tipR; // 11.1 mm
  const leverPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.84, 0.0),
    new THREE.Vector2(0.92, 1.6),
    new THREE.Vector2(tipR, shaftEndY)
  ];
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    leverPts.push(new THREE.Vector2(Math.cos(a) * tipR, shaftEndY + Math.sin(a) * tipR));
  }
  const bat = new THREE.Mesh(new THREE.LatheGeometry(leverPts, 28), chromeMat);
  bat.castShadow = true;
  leverPivot.add(bat);

  const pivotBall = new THREE.Mesh(new THREE.SphereGeometry(1.32, 16, 12), chromeMat);
  leverPivot.add(pivotBall);
  group.add(leverPivot);

  // 4) 3 terminais de solda metálicos inferiores (SPDT: passo 4.7 mm, largura 2.0 mm, furo real passante)
  const pinXs = [-4.7, 0, 4.7];
  const lugW = 2.0;
  const lugT = 0.64;
  const lugShape = new THREE.Shape();
  const hw = lugW / 2;
  const ch = 0.32;
  lugShape.moveTo(-hw + ch, 0);
  lugShape.lineTo(hw - ch, 0);
  lugShape.lineTo(hw, ch);
  lugShape.lineTo(hw, lugLen + 0.4);
  lugShape.lineTo(-hw, lugLen + 0.4);
  lugShape.lineTo(-hw, ch);
  lugShape.closePath();

  // Furo passante real do olhal de solda (retangular com cantos arredondados)
  const eyeHole = new THREE.Path();
  const ehW = 0.46, ehH = 0.68, ehY = 1.55, er = 0.16;
  eyeHole.moveTo(-ehW + er, ehY - ehH);
  eyeHole.lineTo(ehW - er, ehY - ehH);
  eyeHole.quadraticCurveTo(ehW, ehY - ehH, ehW, ehY - ehH + er);
  eyeHole.lineTo(ehW, ehY + ehH - er);
  eyeHole.quadraticCurveTo(ehW, ehY + ehH, ehW - er, ehY + ehH);
  eyeHole.lineTo(-ehW + er, ehY + ehH);
  eyeHole.quadraticCurveTo(-ehW, ehY + ehH, -ehW, ehY + ehH - er);
  eyeHole.lineTo(-ehW, ehY - ehH + er);
  eyeHole.quadraticCurveTo(-ehW, ehY - ehH, -ehW + er, ehY - ehH);
  eyeHole.closePath();
  lugShape.holes.push(eyeHole);

  const lugGeo = new THREE.ExtrudeGeometry(lugShape, {
    depth: lugT,
    bevelEnabled: false,
    curveSegments: 10
  });
  lugGeo.translate(0, 0, -lugT / 2);
  lugGeo.rotateY(Math.PI / 2);

  for (const px of pinXs) {
    const lug = new THREE.Mesh(lugGeo, leadMat);
    lug.position.set(px, 0, 0);
    lug.castShadow = true;
    group.add(lug);

    // Pequeno colar de saída do terminal na base do corpo fenólico
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.30, 2.25), leadMat);
    collar.position.set(px, baseY - 0.14, 0);
    group.add(collar);
  }

  const throwRad = (12 * Math.PI) / 180; // 24° total entre as duas posições (±12°)
  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    leverPivot.rotation.z = isClosed ? -throwRad : throwRad;
  };

  group.userData = {
    kind: "toggle_mts102",
    package: "mts_102",
    closed: !!closed,
    label: "Chave Alavanca MTS-102 (SPDT)",
    setClosed,
    pins: [
      { name: "1",   x: pinXs[0], z: 0 },
      { name: "COM", x: pinXs[1], z: 0 },
      { name: "2",   x: pinXs[2], z: 0 }
    ]
  };
  setClosed(closed);
  return group;
}

/* -------------------- 22. PUSH-BUTTON DE PAINEL 12 mm (PBS-33B, Rosca M12) -------------------- */
export function createPanelPushButton12mm3D({ closed = false, color = 0xdc2626 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais PBS-33B: furo de painel Ø12 mm, corpo Ø11.8×12.5 mm, flange Ø16.8 mm, porca sextavada, botão Ø10.6 mm
  const baseY = 5.0;
  const bodyH = 12.4;
  const topY = baseY + bodyH;

  const blackMat = matMattePlastic(0x161920);
  const metalMat = matAluminum();
  const leadMat = matLeadMetal();
  const capMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18
  });

  // 1) Corpo cilíndrico rosqueado M12 + porca sextavada + arruela
  const body = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 5.9, bodyH, 28), blackMat);
  body.position.set(0, baseY + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (let i = 0; i < 6; i++) {
    const tr = new THREE.Mesh(new THREE.TorusGeometry(5.96, 0.16, 8, 28), blackMat);
    tr.rotation.x = Math.PI / 2;
    tr.position.set(0, baseY + 3.2 + i * 1.4, 0);
    group.add(tr);
  }

  const washer = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 0.7, 28), metalMat);
  washer.position.set(0, topY - 3.6, 0);
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 2.4, 6), blackMat);
  nut.position.set(0, topY - 5.2, 0);
  nut.castShadow = true;
  group.add(washer, nut);

  // 2) Flange superior circular de apoio no painel
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.5, 2.2, 32), blackMat);
  flange.position.set(0, topY + 1.1, 0);
  flange.castShadow = true;
  group.add(flange);

  // 3) Êmbolo/botão redondo vermelho (desce 2.0 mm ao pressionar)
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.3, 5.0, 28), capMat);
  plunger.castShadow = true;
  const capRestY = topY + 4.4;
  plunger.position.set(0, capRestY, 0);
  group.add(plunger);

  // 4) 2 terminais metálicos de solda na base
  const pinXs = [-3.0, 3.0];
  for (const px of pinXs) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.0, 2.4), leadMat);
    lug.position.set(px, baseY - 2.5, 0);
    group.add(lug);
  }

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    plunger.position.y = isClosed ? capRestY - 2.0 : capRestY;
  };
  setClosed(closed);

  group.userData = {
    kind: "panel_push_12mm",
    package: "pbs_33b_12mm",
    closed: !!closed,
    label: "Push-Button de Painel 12 mm",
    setClosed,
    pins: [
      { name: "1", x: pinXs[0], z: 0 },
      { name: "2", x: pinXs[1], z: 0 }
    ]
  };
  return group;
}

/* -------------------- 23. CONECTOR USB-C BREAKOUT (6 Pinos + Receptáculo Metálico) -------------------- */
export function createUsbCBreakout3D() {
  const group = new THREE.Group();
  // Dimensões reais: PCB 16.0 × 13.5 × 1.6 mm, receptáculo USB-C 9.0 × 7.3 × 3.2 mm projetado na borda frontal (-Z), 6 pinos passo 2.54 mm
  const pcbW = 16.0, pcbD = 13.5, pcbH = 1.6;
  const baseY = 2.6;
  const topY = baseY + pcbH;

  const pcbEdgeMat = matPcbSubstrate(0x124e78);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: createUsbCBreakoutPcbTexture(), roughness: 0.45, metalness: 0.06 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, metalness: 0.90, roughness: 0.22 });
  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const holeMat = matHoleInterior();
  const hdrMat = matMattePlastic(0x161920);
  const leadMat = matLeadMetal();

  // 1) PCB FR4 com serigrafia e 2 furos de montagem M2 vazados reais nos cantos frontais
  const hxU = pcbW / 2 - 2.0, hzU = -pcbD / 2 + 2.5;
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, material: pcbEdgeMat, topTex: pcbTopMat.map, ringMat: goldMat,
    holes: [[-hxU, hzU, 1.0, 1.5], [hxU, hzU, 1.0, 1.5]]
  });
  group.add(pcb);

  // 2) Receptáculo metálico USB Type-C (datasheet 8.94 × 3.16 × 7.35 mm) com perfil ovalado (estádio) na borda frontal (-Z)
  const portW = 8.94, portH = 3.16, portD = 7.35;
  const portR = portH / 2;
  const portShape = new THREE.Shape();
  portShape.absarc(-portW / 2 + portR, 0, portR, Math.PI / 2, (Math.PI * 3) / 2, false);
  portShape.lineTo(portW / 2 - portR, -portR);
  portShape.absarc(portW / 2 - portR, 0, portR, -Math.PI / 2, Math.PI / 2, false);
  portShape.closePath();
  const portGeo = new THREE.ExtrudeGeometry(portShape, { depth: portD, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2, curveSegments: 16 });
  const portZ = -pcbD / 2 - 1.1; // projeta 1.1 mm para fora da PCB (ideal para recorte de gabinete)
  const port = new THREE.Mesh(portGeo, steelMat);
  port.position.set(0, topY + portH / 2, portZ);
  port.castShadow = true;
  group.add(port);

  // Cavidade interna escura + língua central com contatos dourados
  const cavShape = new THREE.Shape();
  const cw = portW - 0.7, ch = portH - 0.7, cr = ch / 2;
  cavShape.absarc(-cw / 2 + cr, 0, cr, Math.PI / 2, (Math.PI * 3) / 2, false);
  cavShape.lineTo(cw / 2 - cr, -cr);
  cavShape.absarc(cw / 2 - cr, 0, cr, -Math.PI / 2, Math.PI / 2, false);
  cavShape.closePath();
  const cavMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(cavShape, { depth: 0.4, bevelEnabled: false, curveSegments: 14 }), holeMat);
  cavMesh.position.set(0, topY + portH / 2, portZ - 0.14);
  group.add(cavMesh);

  const tongue = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.72, 1.2), darkMat);
  tongue.position.set(0, topY + portH / 2, portZ + 0.3);
  const contactStrip = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.76, 0.35), goldMat);
  contactStrip.position.set(0, topY + portH / 2, portZ - 0.05);
  group.add(tongue, contactStrip);

  // 3) 2 resistores SMD 0603 de 5.1 kΩ (CC1/CC2)
  for (const sx of [-2.4, 2.4]) {
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.85), darkMat);
    rBody.position.set(sx, topY + 0.25, 1.4);
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.88), leadMat);
    t1.position.set(sx - 0.75, topY + 0.26, 1.4);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.88), leadMat);
    t2.position.set(sx + 0.75, topY + 0.26, 1.4);
    group.add(rBody, t1, t2);
  }

  // 4) Barra de 6 pinos machos 2.54 mm na borda traseira (+Z)
  const headerZ = pcbD / 2 - 1.8;
  const pinNames = ["VBUS", "GND", "CC1", "CC2", "D+", "D-"];
  const bar = new THREE.Mesh(new THREE.BoxGeometry(6 * PITCH, 2.5, 2.5), hdrMat);
  bar.position.set(0, baseY - 1.25, headerZ);
  group.add(bar);

  const pins = [];
  for (let i = 0; i < 6; i++) {
    const px = (i - 2.5) * PITCH;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, pcbH + 0.10, 14), goldMat);
    pad.position.set(px, baseY + pcbH / 2, headerZ);
    group.add(pad);
    group.add(buildStraightPin(px, headerZ, topY + 0.4, 8.5 - baseY, 0.30));
    pins.push({ name: pinNames[i], x: px, z: headerZ });
  }

  group.userData = {
    kind: "usb_c_breakout",
    package: "usbc_6pin",
    label: "Conector USB-C Breakout (6 Pinos)",
    pins
  };
  return group;
}

/* -------------------- 24. MOTOR DE PASSO 28BYJ-48 (5V DC c/ Caixa de Redução) -------------------- */
export function createStepper28BYJ483D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais 28BYJ-48: cilindro metálico Ø28 × 19 mm, abas de fixação 35 mm entre centros, eixo descentrado 8 mm, tampa azul traseira + cabo 5 vias JST-XH
  const radius = 14.0, bodyH = 19.0;
  const baseY = 0.2;
  const topY = baseY + bodyH;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.28 });
  const labelTopMat = new THREE.MeshStandardMaterial({ map: createStepperLabelTexture(), metalness: 0.72, roughness: 0.34 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.86, roughness: 0.25 });
  const blueCoverMat = matGlossPlastic(0x2563eb);
  const whiteConnMat = matMattePlastic(0xf1f5f9);
  const holeMat = matHoleInterior();

  // 1) Corpo cilíndrico metálico Ø28 × 19 mm
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, bodyH, 36),
    [steelMat, labelTopMat, steelMat]
  );
  body.position.set(0, baseY + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2) Abas laterais de fixação estampadas com 2 furos M4 vazados reais (35 mm entre centros)
  const tabShape = new THREE.Shape();
  tabShape.absarc(-17.5, 0, 3.5, Math.PI / 2, (Math.PI * 3) / 2, false);
  tabShape.lineTo(17.5, -3.5);
  tabShape.absarc(17.5, 0, 3.5, -Math.PI / 2, Math.PI / 2, false);
  tabShape.closePath();
  for (const sx of [-17.5, 17.5]) {
    const hp = new THREE.Path();
    hp.absarc(sx, 0, 2.1, 0, Math.PI * 2, true);
    tabShape.holes.push(hp);
  }
  const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: 1.0, bevelEnabled: false, curveSegments: 20 });
  tabGeo.rotateX(-Math.PI / 2);
  const tabBar = new THREE.Mesh(tabGeo, steelMat);
  tabBar.position.set(0, topY - 1.0, 0);
  tabBar.castShadow = true;
  group.add(tabBar);

  // 3) Ressalto e eixo de saída duplo-D descentrado 8 mm (-Z), giratório via setPosition
  const shaftZ = -8.0;
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 1.5, 24), steelMat);
  boss.position.set(0, topY + 0.75, shaftZ);
  group.add(boss);

  const shaftGrp = new THREE.Group();
  shaftGrp.position.set(0, topY + 1.5, shaftZ);
  const shaftShape = new THREE.Shape();
  const sr = 2.5, flat = 1.5;
  const ang = Math.acos(flat / sr);
  shaftShape.absarc(0, 0, sr, -ang, ang, false);
  shaftShape.lineTo(-flat, Math.sin(ang) * sr);
  shaftShape.absarc(0, 0, sr, Math.PI - ang, Math.PI + ang, false);
  shaftShape.closePath();
  const shaftGeo = new THREE.ExtrudeGeometry(shaftShape, { depth: 8.5, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.12, bevelSegments: 2, curveSegments: 20 });
  shaftGeo.rotateX(-Math.PI / 2);
  const shaftMesh = new THREE.Mesh(shaftGeo, brassMat);
  shaftMesh.castShadow = true;
  shaftGrp.add(shaftMesh);
  group.add(shaftGrp);

  // 4) Tampa plástica azul traseira (+Z) + chicote 5 vias + conector branco JST XH-5P
  const cover = new THREE.Mesh(new THREE.BoxGeometry(14.6, 17.0, 6.2), blueCoverMat);
  cover.position.set(0, baseY + 8.6, radius + 1.4);
  cover.castShadow = true;
  group.add(cover);

  const wireCols = [0x2563eb, 0xf472b6, 0xeab308, 0xf97316, 0xef4444];
  const connZ = radius + 16.5;
  wireCols.forEach((col, i) => {
    const x0 = (i - 2) * 1.9;
    const x1 = (i - 2) * PITCH;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x0, baseY + 4.5, radius + 4.2),
      new THREE.Vector3((x0 + x1) * 0.5, baseY + 3.2, radius + 10.0),
      new THREE.Vector3(x1, baseY + 2.8, connZ - 2.6)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.44, 8, false), matWireInsulation(col)));
  });

  const conn = new THREE.Mesh(new THREE.BoxGeometry(5 * PITCH + 2.2, 5.4, 7.0), whiteConnMat);
  conn.position.set(0, baseY + 2.8, connZ);
  conn.castShadow = true;
  group.add(conn);

  const setPosition = (t) => {
    const norm = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = norm;
    shaftGrp.rotation.y = norm * Math.PI * 2;
  };
  setPosition(position);

  const pinNames = ["IN1", "IN2", "IN3", "IN4", "VCC"];
  group.userData = {
    kind: "stepper_28byj48",
    package: "28byj_48",
    position,
    label: "Motor de Passo 28BYJ-48 (5V)",
    setPosition,
    pins: pinNames.map((name, i) => ({ name, x: (i - 2) * PITCH, z: connZ + 3.5 }))
  };
  return group;
}

/* -------------------- 25. MOTOR DC COM CAIXA DE REDUÇÃO TT (AMARELO, EIXO DUPLO) -------------------- */
export function createMotorDC_TT3D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais do Motor TT amarelo: nominal 70 × 22 × 18 mm (caixa + motor DC 130 + terminais)
  const boxW = 37.0, boxH = 22.0, boxD = 18.0;
  const baseY = 0.2;
  const cy = baseY + boxH / 2;

  const yellowMat = matGlossPlastic(0xfacc15);
  const whiteMat = matMattePlastic(0xf8fafc);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.90, roughness: 0.24 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a13b, metalness: 0.85, roughness: 0.28 });
  const holeMat = matHoleInterior();

  // 1) Caixa de redução amarela com nariz arredondado e 2 furos transversais M3 vazados reais
  const noseX = -11.0; // nariz R=11.0 mm → ponta frontal em x = -22.0 mm
  const gbEndX = noseX + (boxW - boxH / 2); // +15.0 mm
  const gbShape = new THREE.Shape();
  gbShape.absarc(noseX, 0, boxH / 2, Math.PI / 2, (Math.PI * 3) / 2, false);
  gbShape.lineTo(gbEndX, -boxH / 2);
  gbShape.lineTo(gbEndX, boxH / 2);
  gbShape.closePath();
  for (const hy of [-6.8, 6.8]) {
    const hp = new THREE.Path();
    hp.absarc(5.5, hy, 1.6, 0, Math.PI * 2, true);
    gbShape.holes.push(hp);
  }
  const gbGeo = new THREE.ExtrudeGeometry(gbShape, { depth: boxD, bevelEnabled: false, curveSegments: 24 });
  gbGeo.translate(0, cy, -boxD / 2);
  const gbBody = new THREE.Mesh(gbGeo, yellowMat);
  gbBody.castShadow = true;
  gbBody.receiveShadow = true;
  group.add(gbBody);

  // 2) Eixo duplo branco duplo-D atravessando ambos os lados (±Z), concêntrico ao nariz frontal
  const shaftGrp = new THREE.Group();
  shaftGrp.position.set(noseX, cy, 0);
  const sShape = new THREE.Shape();
  const sr = 2.7, sf = 1.85;
  const sang = Math.acos(sf / sr);
  sShape.absarc(0, 0, sr, -sang, sang, false);
  sShape.lineTo(-sf, Math.sin(sang) * sr);
  sShape.absarc(0, 0, sr, Math.PI - sang, Math.PI + sang, false);
  sShape.closePath();
  const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 36.6, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 2, curveSegments: 18 });
  sGeo.translate(0, 0, -18.3);
  const shaftMesh = new THREE.Mesh(sGeo, whiteMat);
  shaftMesh.castShadow = true;
  shaftGrp.add(shaftMesh);
  group.add(shaftGrp);

  // 3) Motor DC 130 metálico acoplado na traseira (+X) com perfil ovalado (25.0 mm: x = +15.0 até +40.0)
  const mLen = 25.0, mStart = noseX + (boxW - boxH / 2); // +15.0 mm
  const mShape = new THREE.Shape();
  mShape.absarc(0, 0, 10.0, -0.82, 0.82, false);
  mShape.lineTo(-7.5, 7.3);
  mShape.absarc(0, 0, 10.0, Math.PI - 0.82, Math.PI + 0.82, false);
  mShape.closePath();
  const mGeo = new THREE.ExtrudeGeometry(mShape, { depth: mLen, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.25, bevelSegments: 2, curveSegments: 20 });
  mGeo.rotateY(Math.PI / 2);
  const motorBody = new THREE.Mesh(mGeo, steelMat);
  motorBody.position.set(mStart, cy, 0);
  motorBody.castShadow = true;
  group.add(motorBody);

  // Tampa plástica branca traseira (4.0 mm → corpo até +44.0 mm = 66.0 mm) + 2 terminais de latão (até +48.0 mm = 70.0 mm total)
  const endCap = new THREE.Mesh(new THREE.BoxGeometry(4.0, 14.5, 18.2), whiteMat);
  endCap.position.set(mStart + mLen + 2.0, cy, 0);
  group.add(endCap);

  const tabZ = [-5.2, 5.2];
  for (const tz of tabZ) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.7, 2.2), brassMat);
    tab.position.set(mStart + mLen + 5.8, cy, tz);
    group.add(tab);
  }

  const setPosition = (t) => {
    const norm = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = norm;
    shaftGrp.rotation.z = norm * Math.PI * 2;
  };
  setPosition(position);

  group.userData = {
    kind: "motor_dc_tt",
    package: "tt_gearmotor",
    position,
    label: "Motor DC c/ Redução TT (Amarelo)",
    setPosition,
    pins: [
      { name: "M+", x: mStart + mLen + 7.8, z: tabZ[0] },
      { name: "M-", x: mStart + mLen + 7.8, z: tabZ[1] }
    ]
  };
  return group;
}

/* -------------------- 26. MÓDULO JOYSTICK ANALÓGICO KY-023 (2 Eixos + Botão SW) -------------------- */
export function createJoystickKY0233D({ position = 0.5 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais KY-023 / HW-504:
  // - PCB preta: 34.0 × 26.0 × 1.6 mm, 4 furos M3 em 27.0 × 19.6 mm (±13.5, ±9.8 mm)
  // - Gimbal metálico: 16.0 × 16.0 × 12.0 mm + 2 potenciômetros laterais B103 + botão tátil SW
  // - Thumbstick ergonômico: saia esférica Ø24.4 mm + pescoço + chapéu texturizado Ø18.4 mm (altura total ~30.5 mm)
  const pcbW = 34.0, pcbD = 26.0, pcbH = 1.6;
  const baseY = 0.4;
  const topY = baseY + pcbH;

  const pcbEdgeMat = matPcbSubstrate(0x11141a);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: createJoystickPcbTexture(), roughness: 0.44, metalness: 0.06 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.28 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.22 });
  const potBlackMat = matMattePlastic(0x14171e);
  const nylonCreamMat = matMattePlastic(0xe2e8dc);
  const domeMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.52, metalness: 0.04 });
  const holeMat = matHoleInterior();
  const hdrMat = matMattePlastic(0x14171e);

  // Textura procedural granulada (borracha fosca) para o topo do thumbstick
  const gripCanvas = document.createElement("canvas");
  gripCanvas.width = 256;
  gripCanvas.height = 256;
  const gctx = gripCanvas.getContext("2d");
  gctx.fillStyle = "#1c1f26";
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const v = 20 + ((i * 73) % 34);
    gctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    gctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
  }
  const gripTex = new THREE.CanvasTexture(gripCanvas);
  gripTex.wrapS = gripTex.wrapT = THREE.RepeatWrapping;
  gripTex.repeat.set(3, 3);
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1e2128,
    map: gripTex,
    bumpMap: gripTex,
    bumpScale: 0.22,
    roughness: 0.88,
    metalness: 0.02
  });

  // Textura fiel dos potenciômetros laterais B103 (carcaça preta + trilha marrom + rotor branco + "B103")
  const potCanvas = document.createElement("canvas");
  potCanvas.width = 256;
  potCanvas.height = 256;
  const pctx = potCanvas.getContext("2d");
  pctx.fillStyle = "#14171e";
  pctx.fillRect(0, 0, 256, 256);
  // Trilha fenólica circular marrom
  pctx.strokeStyle = "#6b3e26";
  pctx.lineWidth = 28;
  pctx.beginPath();
  pctx.arc(128, 138, 76, 0, Math.PI * 2);
  pctx.stroke();
  // Anel interno escuro
  pctx.fillStyle = "#1b1e26";
  pctx.beginPath();
  pctx.arc(128, 138, 52, 0, Math.PI * 2);
  pctx.fill();
  // Rotor central branco com rasgo em D
  pctx.fillStyle = "#e2e8f0";
  pctx.beginPath();
  pctx.arc(128, 138, 38, 0, Math.PI * 2);
  pctx.fill();
  pctx.fillStyle = "#64748b";
  pctx.fillRect(114, 108, 28, 60);
  // Gravação branca "B103" no topo
  pctx.fillStyle = "#f8fafc";
  pctx.font = "bold 32px monospace";
  pctx.textAlign = "center";
  pctx.fillText("B103", 128, 42);
  const potFaceTex = new THREE.CanvasTexture(potCanvas);
  potFaceTex.colorSpace = THREE.SRGBColorSpace;
  const potFaceMat = new THREE.MeshStandardMaterial({ map: potFaceTex, roughness: 0.50, metalness: 0.05 });

  // 1) PCB preta com 4 furos M3 vazados reais estanhados (prata HASL) nos cantos
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, material: pcbEdgeMat, topTex: pcbTopMat.map, ringMat: solderMat,
    holes: [
      [-13.5, -9.8, 1.5, 2.2], [13.5, -9.8, 1.5, 2.2],
      [-13.5,  9.8, 1.5, 2.2], [13.5,  9.8, 1.5, 2.2]
    ]
  });
  group.add(pcb);

  // 2) Caixa metálica estampada do gimbal (16.0 × 12.0 × 16.0 mm) + 4 pés soldados
  const gX = 2.6;
  const gimbal = new THREE.Mesh(new THREE.BoxGeometry(16.0, 11.6, 16.0), steelMat);
  gimbal.position.set(gX, topY + 5.8, 0);
  gimbal.castShadow = true;
  group.add(gimbal);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.7, 12), solderMat);
      foot.position.set(gX + sx * 7.8, topY + 0.35, sz * 7.8);
      group.add(foot);
    }
  }

  // Bloco guia de nylon branco na lateral -X do gimbal (visível nas fotos reais)
  const sideBlock = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.6, 7.0), nylonCreamMat);
  sideBlock.position.set(gX - 8.8, topY + 2.6, 0);
  const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.0, 14), holeMat);
  pivotPin.rotation.z = Math.PI / 2;
  pivotPin.position.set(gX - 7.8, topY + 7.2, 0);
  group.add(sideBlock, pivotPin);

  // 3) 2 Potenciômetros laterais B103 (em +Z e +X) com trilha marrom, rotor branco e 3 terminais
  const potZ = new THREE.Mesh(
    new THREE.BoxGeometry(10.2, 9.8, 2.8),
    [potBlackMat, potBlackMat, potBlackMat, potBlackMat, potFaceMat, potBlackMat]
  );
  potZ.position.set(gX, topY + 4.9, 9.4);
  potZ.castShadow = true;

  const potX = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 9.8, 10.2),
    [potFaceMat, potBlackMat, potBlackMat, potBlackMat, potBlackMat, potBlackMat]
  );
  potX.position.set(gX + 9.4, topY + 4.9, 0);
  potX.castShadow = true;
  group.add(potZ, potX);

  // Travas de nylon creme nas laterais inferiores dos potenciômetros
  for (const [cx, cz] of [[gX - 5.5, 8.8], [gX + 5.5, 8.8], [gX + 8.8, -5.5], [gX + 8.8, 5.5]]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 3.2, 1.3), nylonCreamMat);
    clip.position.set(cx, topY + 1.6, cz);
    group.add(clip);
  }

  // 4) Micro-botão tátil lateral (SW) no berço de nylon creme (-Z) com tampa metálica
  const swCradle = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.4, 5.6), nylonCreamMat);
  swCradle.position.set(gX, topY + 1.7, -9.8);
  const swBody = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.4, 4.8), potBlackMat);
  swBody.position.set(gX, topY + 2.8, -9.8);
  const swCover = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.5, 4.6), steelMat);
  swCover.position.set(gX, topY + 5.1, -9.8);
  const swBtn = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 1.4, 14), potBlackMat);
  swBtn.position.set(gX, topY + 5.8, -9.8);
  group.add(swCradle, swBody, swCover, swBtn);

  // 5) Thumbstick ergonômico esculpido (Saia hemisférica Ø24.4 + Pescoço + Chapéu texturizado Ø18.4)
  const stickPivot = new THREE.Group();
  stickPivot.position.set(gX, topY + 7.5, 0);

  // Saia hemisférica + pescoço contínuos (LatheGeometry liso acetinado)
  const skirtPts = [
    new THREE.Vector2(11.4, 2.4),
    new THREE.Vector2(12.2, 3.0),
    new THREE.Vector2(12.0, 5.0),
    new THREE.Vector2(10.8, 7.6),
    new THREE.Vector2(8.4, 9.8),
    new THREE.Vector2(5.4, 11.2),
    new THREE.Vector2(5.2, 14.6)
  ];
  const skirtMesh = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 36), domeMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;

  // Chapéu cogumelo arredondado com textura granulada de borracha fosca
  const capPts = [
    new THREE.Vector2(5.1, 14.4),
    new THREE.Vector2(8.2, 15.1),
    new THREE.Vector2(9.2, 16.4),
    new THREE.Vector2(9.1, 18.0),
    new THREE.Vector2(7.8, 19.6),
    new THREE.Vector2(4.6, 20.6),
    new THREE.Vector2(0.0, 20.9)
  ];
  const capMesh = new THREE.Mesh(new THREE.LatheGeometry(capPts, 36), gripMat);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;

  stickPivot.add(skirtMesh, capMesh);
  group.add(stickPivot);

  // 6) Header 5 pinos machos em 90° (estanhados prateados) na borda esquerda (-X)
  const pinNames = ["GND", "+5V", "VRX", "VRY", "SW"];
  const headerX = -pcbW / 2 + 2.0;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 5 * PITCH), hdrMat);
  bar.position.set(headerX, topY + 1.25, 0);
  group.add(bar);
  const pins = [];
  for (let i = 0; i < 5; i++) {
    const pz = (i - 2) * PITCH;
    // Trecho vertical saindo da PCB + trecho horizontal em 90°
    const vLeg = new THREE.Mesh(new THREE.BoxGeometry(0.64, 2.8, 0.64), solderMat);
    vLeg.position.set(headerX, topY + 1.4, pz);
    const hLeg = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.64, 0.64), solderMat);
    hLeg.position.set(headerX - 4.0, topY + 2.45, pz);
    group.add(vLeg, hLeg);
    pins.push({ name: pinNames[i], x: Number((headerX - 8.3).toFixed(2)), z: Number(pz.toFixed(2)) });
  }

  const setPosition = (t) => {
    const norm = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = norm;
    stickPivot.rotation.z = (norm - 0.5) * 0.84;
  };
  setPosition(position);

  group.userData = {
    kind: "joystick_ky023",
    package: "ky_023",
    position,
    label: "Módulo Joystick KY-023 (34×26 mm)",
    setPosition,
    pins
  };
  return group;
}

/* -------------------- 27. SENSOR DE PRESENÇA PIR HC-SR501 (Lente Fresnel) -------------------- */
export function createPirHCSR5013D() {
  const group = new THREE.Group();
  // Dimensões reais HC-SR501: PCB verde 32.0 × 24.0 × 1.6 mm, cúpula Fresnel branca facetada Ø23 mm,
  // 4 capacitores eletrolíticos 47µF 16V, 2 trimpots laterais laranja/prata (105), CI BISS0001 (SOIC-16),
  // regulador HT7133-1 (SOT-89), diodo de vidro 1N4148, jumper amarelo H/L e header 3 pinos (VCC, OUT, GND).
  const pcbW = 32.0, pcbD = 24.0, pcbH = 1.6;
  const baseY = 7.6; // espaço para capacitores, trimpots, jumper e pinos na face inferior
  const topY = baseY + pcbH;
  const botY = baseY - 0.02;

  const pcbMat = matPcbSubstrate(0x168a48);
  const fresnelMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f6f9,
    roughness: 0.34,
    metalness: 0.0,
    transmission: 0.14,
    thickness: 1.8,
    flatShading: true
  });
  const collarMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.0,
    transmission: 0.08,
    thickness: 1.2
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.22 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 });
  const orangeMat = matGlossPlastic(0xf97316);
  const orangeDarkMat = matMattePlastic(0xc2410c);
  const jumperMat = matGlossPlastic(0xfacc15);
  const darkMat = matEpoxyBlack();
  const capBodyMat = matGlossPlastic(0x14171f);
  const capStripeMat = matMattePlastic(0x94a3b8);
  const hdrMat = matMattePlastic(0x161920);
  const goldMat = matGoldMetal();
  const glassDiodeMat = new THREE.MeshPhysicalMaterial({
    color: 0xea580c, roughness: 0.18, metalness: 0.0, transmission: 0.45, thickness: 1.0
  });

  // 1) PCB FR4 verde com serigrafia topo/base e 2 furos de fixação laterais vazados reais (28 mm entre centros)
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, material: pcbMat,
    topTex: createPirHCSR501TopTexture(),
    bottomTex: createPirHCSR501BottomTexture(),
    ringMat: null,
    holes: [[-14.0, 0, 1.15, 1.15], [14.0, 0, 1.15, 1.15]]
  });
  group.add(pcb);

  // 2) Base quadrada com cantos suaves + Cúpula Fresnel branca facetada Ø23 mm no topo
  const cHalf = 11.5, cR = 1.2;
  const collarShape = new THREE.Shape();
  collarShape.moveTo(-cHalf + cR, -cHalf);
  collarShape.lineTo(cHalf - cR, -cHalf);
  collarShape.quadraticCurveTo(cHalf, -cHalf, cHalf, -cHalf + cR);
  collarShape.lineTo(cHalf, cHalf - cR);
  collarShape.quadraticCurveTo(cHalf, cHalf, cHalf - cR, cHalf);
  collarShape.lineTo(-cHalf + cR, cHalf);
  collarShape.quadraticCurveTo(-cHalf, cHalf, -cHalf, cHalf - cR);
  collarShape.lineTo(-cHalf, -cHalf + cR);
  collarShape.quadraticCurveTo(-cHalf, -cHalf, -cHalf + cR, -cHalf);
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, { depth: 3.1, bevelEnabled: false, curveSegments: 8 });
  collarGeo.rotateX(-Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.set(0, topY + 0.02, 0);
  collar.castShadow = true;
  group.add(collar);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(11.2, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    fresnelMat
  );
  dome.position.set(0, topY + 3.1, 0);
  dome.castShadow = true;
  group.add(dome);

  // 3) Face inferior: 4 capacitores eletrolíticos radiais pretos (47µF 16V, Ø4.6 × 7.2 mm)
  const capR = 2.3, capH = 7.2;
  const capPositions = [
    [-13.0, -8.6, 0.4],
    [ 13.0, -8.6, 2.7],
    [ 12.6,  8.4, 3.5],
    [ -8.4,  8.4, 5.2]
  ];
  for (const [cx, cz, ang] of capPositions) {
    const cGrp = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, capH - 0.3, 20), capBodyMat);
    cyl.position.y = -(capH - 0.3) / 2;
    cyl.castShadow = true;
    // Faixa lateral cinza de polaridade (-)
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(capR + 0.04, capR + 0.04, capH - 0.7, 12, 1, true, -0.35, 0.7),
      capStripeMat
    );
    stripe.position.y = -(capH - 0.3) / 2;
    // Topo metálico de alumínio da cápsula (visível por baixo)
    const aluEnd = new THREE.Mesh(new THREE.CylinderGeometry(capR - 0.25, capR - 0.25, 0.32, 20), steelMat);
    aluEnd.position.y = -(capH - 0.16);
    cGrp.add(cyl, stripe, aluEnd);
    cGrp.rotation.y = ang;
    cGrp.position.set(cx, botY, cz);
    group.add(cGrp);
  }

  // 4) Dois trimpots laterais laranja/prata (105 — Sensibilidade e Delay) na borda +Z
  for (const tx of [-2.2, 5.0]) {
    const tpGrp = new THREE.Group();
    // Corpo plástico preto traseiro + carcaça metálica prateada frontal
    const tpBack = new THREE.Mesh(new THREE.BoxGeometry(5.8, 5.6, 2.4), darkMat);
    tpBack.position.set(0, -2.8, -0.8);
    const tpMetal = new THREE.Mesh(new THREE.BoxGeometry(6.0, 5.8, 1.8), steelMat);
    tpMetal.position.set(0, -2.9, 1.1);
    tpMetal.castShadow = true;
    // Roda/atuador laranja voltado para +Z com fenda em cruz
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 1.5, 16), orangeMat);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, -3.1, 2.45);
    const slotH = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.45), orangeDarkMat);
    slotH.position.set(0, -3.1, 3.05);
    const slotV = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.6, 0.45), orangeDarkMat);
    slotV.position.set(0, -3.1, 3.05);
    tpGrp.add(tpBack, tpMetal, dial, slotH, slotV);
    tpGrp.position.set(tx, botY, 8.2);
    group.add(tpGrp);
  }

  // 5) CI controlador PIR BISS0001 (SOIC-16, orientado ao longo de Z) com 16 terminais gull-wing
  const icX = -8.5, icZ = -0.5;
  const icBody = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.5, 10.0), darkMat);
  icBody.position.set(icX, botY - 0.75, icZ);
  icBody.castShadow = true;
  const icPin1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 10), solderMat);
  icPin1.position.set(icX - 1.2, botY - 1.52, icZ - 4.0);
  group.add(icBody, icPin1);
  const icLegGeo = new THREE.BoxGeometry(1.15, 0.32, 0.42);
  for (let i = 0; i < 8; i++) {
    const lz = icZ + (i - 3.5) * 1.27;
    const legL = new THREE.Mesh(icLegGeo, solderMat);
    legL.position.set(icX - 2.35, botY - 0.35, lz);
    const legR = new THREE.Mesh(icLegGeo, solderMat);
    legR.position.set(icX + 2.35, botY - 0.35, lz);
    group.add(legL, legR);
  }

  // 6) Regulador de tensão HT7133-1 (SOT-89) + Diodo de vidro LL4148 ao lado do header
  const regX = 7.5, regZ = -5.8;
  const regBody = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.45, 2.5), darkMat);
  regBody.position.set(regX, botY - 0.725, regZ);
  const regTab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.35, 0.9), solderMat);
  regTab.position.set(regX, botY - 0.18, regZ - 1.45);
  group.add(regBody, regTab);
  for (const dx of [-1.5, 0, 1.5]) {
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 1.0), solderMat);
    rLeg.position.set(regX + dx, botY - 0.18, regZ + 1.5);
    group.add(rLeg);
  }

  const dX = 4.6, dZ = -8.6;
  const dGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 2.6, 14), glassDiodeMat);
  dGlass.rotation.z = Math.PI / 2;
  dGlass.position.set(dX, botY - 0.72, dZ);
  const dBand = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.70, 0.45, 14), darkMat);
  dBand.rotation.z = Math.PI / 2;
  dBand.position.set(dX - 0.75, botY - 0.72, dZ);
  const dCapL = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.45, 14), solderMat);
  dCapL.rotation.z = Math.PI / 2;
  dCapL.position.set(dX - 1.45, botY - 0.72, dZ);
  const dCapR = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.45, 14), solderMat);
  dCapR.rotation.z = Math.PI / 2;
  dCapR.position.set(dX + 1.45, botY - 0.72, dZ);
  group.add(dGlass, dBand, dCapL, dCapR);

  // 7) Jumper amarelo de modo de disparo (H / L) no canto (-X, +Z) sobre header 3 pinos
  const jmpX = -12.6, jmpZ = 7.6;
  const jmpHdr = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 3 * PITCH), hdrMat);
  jmpHdr.position.set(jmpX, botY - 1.25, jmpZ);
  group.add(jmpHdr);
  // Pinos padrão barra macho 2.54 mm: isolador 2.5 mm + pino exposto 6.0 mm (8.5 mm abaixo de baseY)
  for (let i = 0; i < 3; i++) {
    const pz = jmpZ + (i - 1) * PITCH;
    group.add(buildStraightPin(jmpX, pz, topY + 0.3, 8.5 - baseY, 0.30));
  }
  // Capa amarela encaixada nos 2 pinos superiores (posição H — disparo repetível)
  const jmpCap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 5.1), jumperMat);
  jmpCap.position.set(jmpX, botY - 2.5 - 2.6, jmpZ + PITCH / 2);
  jmpCap.castShadow = true;
  const jmpContact = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 3.2), goldMat);
  jmpContact.position.set(jmpX, botY - 2.5 - 5.22, jmpZ + PITCH / 2);
  group.add(jmpCap, jmpContact);

  // 8) Header 3 pinos (VCC, OUT, GND) na borda -Z
  const pinNames = ["VCC", "OUT", "GND"];
  const hdrZ = -9.2;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(3 * PITCH, 2.5, 2.5), hdrMat);
  bar.position.set(0, botY - 1.25, hdrZ);
  group.add(bar);
  const pins = [];
  for (let i = 0; i < 3; i++) {
    const px = (i - 1) * PITCH;
    group.add(buildStraightPin(px, hdrZ, baseY + pcbH, 8.5 - baseY, 0.30));
    pins.push({ name: pinNames[i], x: px, z: hdrZ });
  }

  group.userData = {
    kind: "pir_hcsr501",
    package: "hc_sr501",
    label: "Sensor PIR HC-SR501",
    pins
  };
  return group;
}

/* -------------------- 28. ESP32 DEVKIT V1 (30 Pinos + Módulo ESP-WROOM-32) -------------------- */
export function createEsp32DevKit3D() {
  const group = new THREE.Group();
  // Dimensões reais DOIT ESP32 DevKit V1 (30 pinos): PCB 51.8 × 28.2 × 1.6 mm com cantos arredondados,
  // 2 barras de 15 pinos (passo 2.54 mm, afastamento 25.4 mm), 4 furos vazados Ø2.9 mm nos cantos.
  const boardW = 51.8, boardD = 28.2, boardH = 1.6;
  const baseY = 2.6;
  const topY = baseY + boardH;
  const surfY = topY + 0.02;

  const pcbMat = matPcbSubstrate(0x12161e);
  const shieldSideMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.84, roughness: 0.24 });
  const shieldTopMat = new THREE.MeshStandardMaterial({ map: createEsp32ShieldTexture(), metalness: 0.78, roughness: 0.26 });
  const modTopMat = new THREE.MeshStandardMaterial({ map: createEsp32ModulePcbTexture(), roughness: 0.45, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.22 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 });
  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const hdrMat = matMattePlastic(0x161920);
  const plungerMat = matMattePlastic(0x232730);
  const holeMat = matHoleInterior();
  const tantMat = new THREE.MeshStandardMaterial({ color: 0xdba028, roughness: 0.36, metalness: 0.08 });
  const tantBandMat = new THREE.MeshStandardMaterial({ color: 0x926012, roughness: 0.42, metalness: 0.06 });
  const whiteCerMat = matMattePlastic(0xf1f5f9);

  // 1) PCB FR4 preta fosca com cantos arredondados, serigrafia completa e 4 furos reais vazados com anéis estanhados
  const pcb = buildDrilledPcb({
    w: boardW, h: boardH, d: boardD, baseY, cornerR: 2.0,
    material: pcbMat,
    topTex: createEsp32DevKitPcbTexture(),
    ringMat: solderMat,
    holes: [
      [-23.0, -11.3, 1.45, 2.15], [23.0, -11.3, 1.45, 2.15],
      [-23.0,  11.3, 1.45, 2.15], [23.0,  11.3, 1.45, 2.15]
    ]
  });
  group.add(pcb);

  // 2) Módulo ESP-WROOM-32 rente à borda esquerda (-X): sub-PCB escura com antena meandro + 38 pads castelados + blindagem RF
  const modW = 25.5, modD = 18.0, modH = 0.8;
  const modX = -boardW / 2 + modW / 2;
  const subPcb = new THREE.Mesh(
    new THREE.BoxGeometry(modW, modH, modD),
    [darkMat, darkMat, modTopMat, darkMat, darkMat, darkMat]
  );
  subPcb.position.set(modX, surfY + modH / 2, 0);
  subPcb.castShadow = true;
  group.add(subPcb);

  // 38 pads castelados estanhados nas 3 bordas do ESP-WROOM-32 (14 em -Z, 14 em +Z, 10 em +X)
  const castSideGeo = new THREE.BoxGeometry(0.68, 0.72, 0.52);
  const castFrontGeo = new THREE.BoxGeometry(0.52, 0.72, 0.68);
  const castStartX = modX - modW / 2 + 7.6;
  for (let i = 0; i < 14; i++) {
    const cx = castStartX + i * 1.27;
    const pNeg = new THREE.Mesh(castSideGeo, solderMat);
    pNeg.position.set(cx, surfY + 0.36, -modD / 2 - 0.14);
    const pPos = new THREE.Mesh(castSideGeo, solderMat);
    pPos.position.set(cx, surfY + 0.36, modD / 2 + 0.14);
    group.add(pNeg, pPos);
  }
  for (let i = 0; i < 10; i++) {
    const cz = (i - 4.5) * 1.27;
    const pEnd = new THREE.Mesh(castFrontGeo, solderMat);
    pEnd.position.set(modX + modW / 2 + 0.14, surfY + 0.36, cz);
    group.add(pEnd);
  }

  // Blindagem RF metálica escovada (17.8 × 15.8 × 2.55 mm) com gravação a laser ESP-WROOM-32
  const shW = 17.8, shH = 2.55, shD = 15.8;
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(shW, shH, shD),
    [shieldSideMat, shieldSideMat, shieldTopMat, shieldSideMat, shieldSideMat, shieldSideMat]
  );
  shield.position.set(modX + 3.45, surfY + modH + shH / 2, 0);
  shield.castShadow = true;
  group.add(shield);

  // 3) Regulador AMS1117-3.3 (SOT-223) no lado -Z com aba térmica larga e 3 terminais gull-wing
  const regX = 9.2, regZ = -4.6;
  const regBody = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.55, 3.5), darkMat);
  regBody.position.set(regX, surfY + 0.775, regZ);
  regBody.castShadow = true;
  const regTab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.35, 1.45), solderMat);
  regTab.position.set(regX, surfY + 0.18, regZ - 2.2);
  group.add(regBody, regTab);
  for (const dx of [-2.3, 0, 2.3]) {
    const lead = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 1.45), solderMat);
    lead.position.set(regX + dx, surfY + 0.21, regZ + 2.15);
    group.add(lead);
  }

  // 4) Capacitor de tântalo âmbar (J107) ao lado do AMS1117
  const capX = 3.2, capZ = -5.0;
  const tantBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 2.4), tantMat);
  tantBody.position.set(capX, surfY + 0.75, capZ);
  tantBody.castShadow = true;
  const tantBand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.52, 2.42), tantBandMat);
  tantBand.position.set(capX - 1.15, surfY + 0.76, capZ);
  const tantEndL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 1.65), solderMat);
  tantEndL.position.set(capX - 1.72, surfY + 0.43, capZ);
  const tantEndR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 1.65), solderMat);
  tantEndR.position.set(capX + 1.72, surfY + 0.43, capZ);
  group.add(tantBody, tantBand, tantEndL, tantEndR);

  // 5) Chip USB-UART CP2102 (QFN-28, 5.0 × 5.0 mm) no lado +Z com 28 pads estanhados perimetrais
  const cpX = 11.2, cpZ = 4.6;
  const cp2102 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.85, 5.0), darkMat);
  cp2102.position.set(cpX, surfY + 0.425, cpZ);
  cp2102.castShadow = true;
  const cpPin1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 12), solderMat);
  cpPin1.position.set(cpX - 1.75, surfY + 0.87, cpZ - 1.75);
  group.add(cp2102, cpPin1);

  const qfnPadXGeo = new THREE.BoxGeometry(0.28, 0.14, 0.42);
  const qfnPadZGeo = new THREE.BoxGeometry(0.42, 0.14, 0.28);
  for (let i = 0; i < 7; i++) {
    const off = (i - 3) * 0.56;
    const pN = new THREE.Mesh(qfnPadXGeo, solderMat);
    pN.position.set(cpX + off, surfY + 0.07, cpZ - 2.62);
    const pS = new THREE.Mesh(qfnPadXGeo, solderMat);
    pS.position.set(cpX + off, surfY + 0.07, cpZ + 2.62);
    const pW = new THREE.Mesh(qfnPadZGeo, solderMat);
    pW.position.set(cpX - 2.62, surfY + 0.07, cpZ + off);
    const pE = new THREE.Mesh(qfnPadZGeo, solderMat);
    pE.position.set(cpX + 2.62, surfY + 0.07, cpZ + off);
    group.add(pN, pS, pW, pE);
  }

  // 6) Dois transistores SOT-23 de auto-reset (S8050)
  for (const [tx, tz] of [[5.4, 1.4], [5.4, 5.8]]) {
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.95, 1.3), darkMat);
    tBody.position.set(tx, surfY + 0.48, tz);
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.62), solderMat);
    l1.position.set(tx - 0.95, surfY + 0.12, tz + 0.85);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.62), solderMat);
    l2.position.set(tx + 0.95, surfY + 0.12, tz + 0.85);
    const l3 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.62), solderMat);
    l3.position.set(tx, surfY + 0.12, tz - 0.85);
    group.add(tBody, l1, l2, l3);
  }

  // 7) Dois LEDs SMD de status: PWR vermelho (-Z) e GPIO2 azul (+Z, controlado por setLedL)
  const pwrLedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8 });
  const blueLedMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.4 });
  for (const [lx, lz, lMat] of [[16.5, -4.0, pwrLedMat], [16.5, 4.0, blueLedMat]]) {
    const lBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 0.95), whiteCerMat);
    lBase.position.set(lx, surfY + 0.14, lz);
    const lCapL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.96), solderMat);
    lCapL.position.set(lx - 0.72, surfY + 0.17, lz);
    const lCapR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.96), solderMat);
    lCapR.position.set(lx + 0.72, surfY + 0.17, lz);
    const lLens = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 0.78), lMat);
    lLens.position.set(lx, surfY + 0.48, lz);
    group.add(lBase, lCapL, lCapR, lLens);
  }

  // 8) Porta Micro-USB metálica vazada na borda direita (+X) com cavidade, lingueta dourada e 5 pinos SMD
  const usbW = 5.6, usbH = 2.55, usbD = 7.6, uT = 0.32;
  const usbX = boardW / 2 - usbW / 2 + 1.2;
  const usbFloor = new THREE.Mesh(new THREE.BoxGeometry(usbW, uT, usbD), steelMat);
  usbFloor.position.set(usbX, surfY + uT / 2, 0);
  const usbRoof = new THREE.Mesh(new THREE.BoxGeometry(usbW, uT, usbD), steelMat);
  usbRoof.position.set(usbX, surfY + usbH - uT / 2, 0);
  usbRoof.castShadow = true;
  const uSideH = usbH - 2 * uT;
  const usbSideL = new THREE.Mesh(new THREE.BoxGeometry(usbW, uSideH, uT), steelMat);
  usbSideL.position.set(usbX, surfY + usbH / 2, -usbD / 2 + uT / 2);
  const usbSideR = new THREE.Mesh(new THREE.BoxGeometry(usbW, uSideH, uT), steelMat);
  usbSideR.position.set(usbX, surfY + usbH / 2, usbD / 2 - uT / 2);
  const usbBack = new THREE.Mesh(new THREE.BoxGeometry(uT, uSideH, usbD - 2 * uT), steelMat);
  usbBack.position.set(usbX - usbW / 2 + uT / 2, surfY + usbH / 2, 0);
  const usbCav = new THREE.Mesh(new THREE.BoxGeometry(usbW - 0.8, uSideH - 0.12, usbD - 2 * uT - 0.12), holeMat);
  usbCav.position.set(usbX - 0.1, surfY + usbH / 2, 0);
  const usbTongue = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 4.4), darkMat);
  usbTongue.position.set(usbX + 0.5, surfY + usbH / 2 + 0.12, 0);
  group.add(usbFloor, usbRoof, usbSideL, usbSideR, usbBack, usbCav, usbTongue);

  // 2 recortes de trava no teto + 5 contatos dourados internos + 5 pinos SMD traseiros + 2 abas laterais
  for (const sz of [-1.7, 1.7]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.85), holeMat);
    slot.position.set(usbX + 0.8, surfY + usbH + 0.02, sz);
    group.add(slot);
  }
  for (let i = 0; i < 5; i++) {
    const cz = (i - 2) * 0.65;
    const goldPin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.24), goldMat);
    goldPin.position.set(usbX + 0.75, surfY + usbH / 2 + 0.35, cz);
    const rearPin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.30), solderMat);
    rearPin.position.set(usbX - usbW / 2 - 0.45, surfY + 0.11, cz);
    group.add(goldPin, rearPin);
  }
  for (const sz of [-usbD / 2 - 0.35, usbD / 2 + 0.35]) {
    const mTab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.7), solderMat);
    mTab.position.set(usbX - 0.6, surfY + 0.11, sz);
    group.add(mTab);
  }

  // 9) Dois botões tácteis SMD (EN em -Z, BOOT em +Z) com moldura metálica, 4 pernas e atuador escuro
  const btnX = 21.7;
  for (const bz of [-7.0, 7.0]) {
    const bBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.80, 4.2), darkMat);
    bBase.position.set(btnX, surfY + 0.40, bz);
    const bPlate = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.22, 4.3), steelMat);
    bPlate.position.set(btnX, surfY + 0.91, bz);
    const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 0.72, 16), plungerMat);
    bCap.position.set(btnX, surfY + 1.38, bz);
    group.add(bBase, bPlate, bCap);

    for (const [dx, dz] of [[-1.15, -1.65], [1.15, -1.65], [-1.15, 1.65], [1.15, 1.65]]) {
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.08, 10), darkMat);
      rivet.position.set(btnX + dx, surfY + 1.05, bz + dz);
      group.add(rivet);
    }
    for (const [dx, dz] of [[-1.15, -2.45], [1.15, -2.45], [-1.15, 2.45], [1.15, 2.45]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.75), solderMat);
      leg.position.set(btnX + dx, surfY + 0.11, bz + dz);
      group.add(leg);
    }
  }

  // 10) Duas barras de 15 pinos machos (passo 2.54 mm, afastamento 25.4 mm = 10 × PITCH) + filetes de solda no topo
  const rowZ = 5 * PITCH;
  const padGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.08, 16);
  const filletGeo = new THREE.CylinderGeometry(0.36, 0.78, 0.56, 14);
  const pins = [];
  for (const rz of [-rowZ, rowZ]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(15 * PITCH, 2.5, 2.5), hdrMat);
    bar.position.set(0, baseY - 1.25, rz);
    group.add(bar);
    for (let i = 0; i < 15; i++) {
      const px = (i - 7) * PITCH;
      const pad = new THREE.Mesh(padGeo, solderMat);
      pad.position.set(px, surfY + 0.04, rz);
      const fillet = new THREE.Mesh(filletGeo, solderMat);
      fillet.position.set(px, surfY + 0.34, rz);
      group.add(pad, fillet, buildStraightPin(px, rz, topY + 0.55, 8.5 - baseY, 0.30));
      pins.push({ name: rz < 0 ? `L${i + 1}` : `R${i + 1}`, x: px, z: rz });
    }
  }

  group.userData = {
    kind: "esp32_devkit",
    package: "ESP32_DEVKIT_V1",
    label: "ESP32 DevKit V1 (30 Pinos)",
    setLedL: (v) => { blueLedMat.emissiveIntensity = Math.max(0, Math.min(1, Number(v) || 0)) * 2.2; },
    pins
  };
  return group;
}

/* -------------------- 29. MÓDULO CARREGADOR TP4056 USB-C (1A c/ Proteção DW01A + FS8205A) -------------------- */
export function createTp4056UsbC3D() {
  const group = new THREE.Group();
  // Dimensões reais TP4056 USB-C (placa 03962A): PCB 26.0 × 17.0 × 1.6 mm com recorte no topo (+X),
  // receptáculo USB-C na borda -X, 6 pads quadrados estanhados (IN+/IN-, OUT+/B+/B-/OUT-).
  const pcbW = 26.0, pcbD = 17.0, pcbH = 1.6;
  const baseY = 0.4;
  const topY = baseY + pcbH;

  const pcbEdgeMat = matPcbSubstrate(0x0b4b78);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: createTp4056PcbTexture(), roughness: 0.40, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.92, roughness: 0.20 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.24 });
  const darkMat = matEpoxyBlack();
  const goldMat = matGoldMetal();
  const holeMat = matHoleInterior();
  const leadMat = matLeadMetal();
  const whiteCerMat = matMattePlastic(0xf1f5f9);
  const mlccTanMat = matGlossPlastic(0xc2935b);
  const mlccBeigeMat = matGlossPlastic(0xd4b483);

  // 1) PCB FR4 azul-petróleo com o recorte característico na borda +X (entre OUT+ e OUT-)
  const padDefs = [
    { name: "IN+",  x: -11.2, z: -6.7 },
    { name: "IN-",  x: -11.2, z:  6.7 },
    { name: "OUT+", x:  10.2, z: -6.4 },
    { name: "B+",   x:  10.2, z: -2.2 },
    { name: "B-",   x:  10.2, z:  2.2 },
    { name: "OUT-", x:  10.2, z:  6.4 }
  ];
  const hw = pcbW / 2, hd = pcbD / 2;
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-hw, -hd);
  pcbShape.lineTo(hw, -hd);
  pcbShape.lineTo(hw, -6.2);
  pcbShape.quadraticCurveTo(hw - 0.1, -5.6, hw - 1.1, -5.6);
  pcbShape.lineTo(hw - 1.1, 5.6);
  pcbShape.quadraticCurveTo(hw - 0.1, 5.6, hw, 6.2);
  pcbShape.lineTo(hw, hd);
  pcbShape.lineTo(-hw, hd);
  pcbShape.closePath();
  for (const p of padDefs) {
    const ph = new THREE.Path();
    ph.absarc(p.x, -p.z, 0.68, 0, Math.PI * 2, true);
    pcbShape.holes.push(ph);
  }

  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, { depth: pcbH, bevelEnabled: false, curveSegments: 16 });
  pcbGeo.rotateX(-Math.PI / 2);
  // Normaliza UVs em 0..1 para alinhar perfeitamente a serigrafia de createTp4056PcbTexture()
  const posAttr = pcbGeo.attributes.position;
  const uvAttr = pcbGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + hw) / pcbW, 1 - (vz + hd) / pcbD);
  }
  uvAttr.needsUpdate = true;

  const pcb = new THREE.Mesh(pcbGeo, [pcbTopMat, pcbEdgeMat]);
  pcb.position.y = baseY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 2) Receptáculo USB-C metálico vazado com lingueta interna, travas estampadas e pinos traseiros
  const portW = 8.94, portH = 3.16, portD = 7.35, pr = portH / 2;
  const makeStadiumPath = (w, h) => {
    const r = h / 2;
    const s = new THREE.Path();
    s.absarc(-w / 2 + r, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
    s.lineTo(w / 2 - r, -r);
    s.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
    s.closePath();
    return s;
  };
  const outerShape = new THREE.Shape(makeStadiumPath(portW, portH).getPoints(28));
  const innerHole = makeStadiumPath(portW - 0.72, portH - 0.72);
  outerShape.holes.push(innerHole);

  const shellGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: portD,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 16
  });
  shellGeo.rotateY(Math.PI / 2);
  const portX0 = -hw - 1.5; // Projeta-se 1.5 mm para fora da borda -X
  const portY = topY + portH / 2;
  const portShell = new THREE.Mesh(shellGeo, steelMat);
  portShell.position.set(portX0, portY, 0);
  portShell.castShadow = true;
  group.add(portShell);

  // Fundo interno escuro + lingueta preta central com contatos dourados
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, portH - 0.65, portW - 0.7), holeMat);
  backWall.position.set(portX0 + portD - 0.5, portY, 0);
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(portD - 1.6, 0.68, portW - 2.3), darkMat);
  tongue.position.set(portX0 + portD / 2 + 0.3, portY, 0);
  const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, portW - 2.9), goldMat);
  goldStrip.position.set(portX0 + 2.5, portY, 0);
  group.add(backWall, tongue, goldStrip);

  // 2 rebaixos estampados de retenção no topo da carcaça USB-C + 2 abas laterais soldadas
  for (const sz of [-1, 1]) {
    const dimple = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.3), holeMat);
    dimple.position.set(portX0 + 3.2, topY + portH + 0.08, sz * 1.9);
    const shieldTab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 0.65), solderMat);
    shieldTab.position.set(portX0 + 3.6, topY + 0.45, sz * (portW / 2 + 0.25));
    const rearTab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.65), solderMat);
    rearTab.position.set(portX0 + portD - 0.8, topY + 0.40, sz * (portW / 2 + 0.15));
    group.add(dimple, shieldTab, rearTab);
  }
  // Fileira de pinos SMD traseiros do USB-C
  for (let i = 0; i < 12; i++) {
    const pz = -3.3 + i * 0.60;
    const uPin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.24), leadMat);
    uPin.position.set(portX0 + portD + 0.35, topY + 0.14, pz);
    group.add(uPin);
  }

  // 3) Helper para CIs SMD com pernas gull-wing prateadas e marcação no topo
  const addGullWingIc = ({ x, z, bw, bd, bh, pinsPerSide, pitch, pinReach = 1.0, pinW = 0.42 }) => {
    const icGrp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), darkMat);
    body.position.y = bh / 2 + 0.08;
    body.castShadow = true;
    icGrp.add(body);

    // Ponto indicador do pino 1
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 }));
    dot.position.set(-bw / 2 + 0.75, bh + 0.09, -bd / 2 + 0.75);
    icGrp.add(dot);

    const startX = -((pinsPerSide - 1) * pitch) / 2;
    for (const sz of [-1, 1]) {
      for (let i = 0; i < pinsPerSide; i++) {
        const px = startX + i * pitch;
        // Ombro horizontal + descida + pé soldado na PCB
        const sh = new THREE.Mesh(new THREE.BoxGeometry(pinW, 0.22, pinReach * 0.55), leadMat);
        sh.position.set(px, bh * 0.42, sz * (bd / 2 + pinReach * 0.25));
        const leg = new THREE.Mesh(new THREE.BoxGeometry(pinW, bh * 0.42, 0.20), leadMat);
        leg.position.set(px, bh * 0.22, sz * (bd / 2 + pinReach * 0.52));
        const foot = new THREE.Mesh(new THREE.BoxGeometry(pinW, 0.18, pinReach * 0.55), solderMat);
        foot.position.set(px, 0.09, sz * (bd / 2 + pinReach * 0.78));
        icGrp.add(sh, leg, foot);
      }
    }
    icGrp.position.set(x, topY, z);
    group.add(icGrp);
  };

  // U1: TP4056 / TC4056A (SOP-8: 4.9 × 3.9 × 1.5 mm, 4+4 pinos em ±Z, passo 1.27 mm)
  addGullWingIc({ x: -1.8, z: 0.5, bw: 4.9, bd: 3.9, bh: 1.45, pinsPerSide: 4, pitch: 1.27, pinReach: 1.05, pinW: 0.42 });
  // U2: DW01A (SOT-23-6: 2.9 × 1.6 × 1.0 mm, 3+3 pinos em ±Z, passo 0.95 mm)
  addGullWingIc({ x: 6.2, z: -4.8, bw: 2.9, bd: 1.6, bh: 1.00, pinsPerSide: 3, pitch: 0.95, pinReach: 0.65, pinW: 0.36 });
  // U3: FS8205A (TSSOP-8: 3.0 × 4.4 × 1.05 mm, 4+4 pinos em ±Z, passo 0.65 mm)
  addGullWingIc({ x: 6.2, z: 2.4, bw: 3.0, bd: 4.4, bh: 1.05, pinsPerSide: 4, pitch: 0.65, pinReach: 0.95, pinW: 0.28 });

  // 4) 2 LEDs SMD em linha na borda -Z (Vermelho CHRG + Azul STDBY, corpo cerâmico branco + lente)
  const addSmdLed = (x, z, hexColor, emissiveIntensity) => {
    const lg = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.32, 1.25), whiteCerMat);
    base.position.y = 0.16;
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 1.28), solderMat);
      cap.position.set(sx * 0.85, 0.18, 0);
      lg.add(cap);
    }
    const lens = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.42, 0.95),
      new THREE.MeshStandardMaterial({
        color: hexColor,
        emissive: hexColor,
        emissiveIntensity,
        roughness: 0.22
      })
    );
    lens.position.y = 0.50;
    lg.add(base, lens);
    lg.position.set(x, topY, z);
    group.add(lg);
  };
  addSmdLed(-4.2, -6.9, 0xef4444, 1.65); // CHRG (Vermelho)
  addSmdLed(-1.2, -6.9, 0x38bdf8, 0.45); // STDBY (Azul)

  // 5) Passivos SMD fiéis às fotos (resistores 0603 pretos + capacitores MLCC 0805/0603)
  const addSmdPassive = (x, z, len, wid, h, mat, rotY = 0) => {
    const pg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(len * 0.68, h, wid), mat);
    body.position.y = h / 2;
    pg.add(body);
    for (const sx of [-1, 1]) {
      const endCap = new THREE.Mesh(new THREE.BoxGeometry(len * 0.22, h + 0.04, wid + 0.04), solderMat);
      endCap.position.set(sx * (len * 0.39), h / 2, 0);
      pg.add(endCap);
    }
    pg.position.set(x, topY, z);
    pg.rotation.y = rotY;
    group.add(pg);
  };
  // Resistores 0603 (R8, R2, R1, R5, R6, R3, R4)
  addSmdPassive(-8.4, -6.9, 1.6, 0.8, 0.48, darkMat, 0);             // R8
  addSmdPassive(-4.6, -4.6, 1.6, 0.8, 0.48, darkMat, 0);             // R2
  addSmdPassive(-1.2, -4.6, 1.6, 0.8, 0.48, darkMat, 0);             // R1
  addSmdPassive( 3.2, -6.8, 1.6, 0.8, 0.48, darkMat, Math.PI / 2);   // R5
  addSmdPassive( 3.6,  4.2, 1.6, 0.8, 0.48, darkMat, Math.PI / 2);   // R6
  addSmdPassive(-2.2,  6.5, 1.6, 0.8, 0.48, darkMat, 0);             // R3 (Rprog 1.2k)
  addSmdPassive(-5.6,  4.6, 1.6, 0.8, 0.48, darkMat, Math.PI / 2);   // R4
  // Capacitores MLCC (C1 grande 0805/1206 marrom + C2, C3, C4 0603 bege)
  addSmdPassive( 2.4, -1.6, 2.2, 1.35, 1.15, mlccTanMat, Math.PI / 2); // C1 (10uF destaque)
  addSmdPassive( 3.9, -1.6, 1.6, 0.85, 0.72, mlccBeigeMat, Math.PI / 2); // C2
  addSmdPassive(-5.6,  1.8, 1.6, 0.85, 0.72, mlccBeigeMat, 0);          // C3
  addSmdPassive( 0.8,  6.5, 1.6, 0.85, 0.72, mlccBeigeMat, 0);          // C4

  // 6) 6 pads quadrados estanhados (HASL prata) com furos passantes vazados reais
  const sqPadShape = new THREE.Shape();
  sqPadShape.moveTo(-1.3, -1.3); sqPadShape.lineTo(1.3, -1.3);
  sqPadShape.lineTo(1.3, 1.3); sqPadShape.lineTo(-1.3, 1.3); sqPadShape.closePath();
  const sqPadHole = new THREE.Path();
  sqPadHole.absarc(0, 0, 0.62, 0, Math.PI * 2, true);
  sqPadShape.holes.push(sqPadHole);
  const sqPadGeo = new THREE.ExtrudeGeometry(sqPadShape, { depth: pcbH + 0.08, bevelEnabled: false, curveSegments: 16 });
  sqPadGeo.rotateX(-Math.PI / 2);
  for (const p of padDefs) {
    const pad = new THREE.Mesh(sqPadGeo, solderMat);
    pad.position.set(p.x, baseY - 0.04, p.z);
    group.add(pad);
  }

  group.userData = {
    kind: "tp4056_usbc",
    package: "tp4056_usbc",
    label: "Módulo Carregador TP4056 USB-C (26×17 mm)",
    pins: padDefs.map(({ name, x, z }) => ({ name, x, z }))
  };
  return group;
}

/* -------------------- 30. SUPORTE DE BATERIA 18650 (1 Célula c/ Bateria Li-Ion) -------------------- */
export function createBatteryHolder186503D() {
  const group = new THREE.Group();
  // Dimensões reais do suporte 1 célula 18650: 76.0 × 21.0 × 19.5 mm em ABS preto + célula Li-Ion Ø18.2 × 65.0 mm
  const w = 76.0, d = 21.0, h = 19.5;
  const wall = 2.0;
  const baseY = 0.2;

  const absMat = matMattePlastic(0x161920);
  const metalMat = matAluminum();
  const cellWrapMat = new THREE.MeshStandardMaterial({ map: createBattery18650Texture(), roughness: 0.28, metalness: 0.10 });
  const cellEndMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.24 });
  const whiteInsMat = matMattePlastic(0xf8fafc);

  // 1) Base e paredes em U do suporte ABS preto
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, wall, d), absMat);
  floor.position.set(0, baseY + wall / 2, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;
  group.add(floor);

  for (const sz of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.72, wall), absMat);
    side.position.set(0, baseY + wall + (h * 0.72) / 2, sz * (d / 2 - wall / 2));
    side.castShadow = true;
    group.add(side);
  }
  for (const sx of [-1, 1]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(wall + 0.6, h, d), absMat);
    end.position.set(sx * (w / 2 - (wall + 0.6) / 2), baseY + h / 2, 0);
    end.castShadow = true;
    group.add(end);
  }

  // 2) Contatos metálicos: chapa positiva (-X) e mola negativa (+X)
  const posPlate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12.0, 9.5), metalMat);
  posPlate.position.set(-w / 2 + wall + 0.9, baseY + wall + 9.2, 0);
  group.add(posPlate);

  const negPlate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12.0, 9.5), metalMat);
  negPlate.position.set(w / 2 - wall - 0.9, baseY + wall + 9.2, 0);
  group.add(negPlate);
  for (let i = 0; i < 4; i++) {
    const r = 4.6 - i * 0.85;
    const coil = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35, 8, 20), metalMat);
    coil.rotation.y = Math.PI / 2;
    coil.position.set(w / 2 - wall - 1.8 - i * 0.9, baseY + wall + 9.2, 0);
    group.add(coil);
  }

  // 3) Célula Li-Ion 18650 encaixada (Ø18.2 × 65.0 mm)
  const cellY = baseY + wall + 9.2;
  const cell = new THREE.Mesh(
    new THREE.CylinderGeometry(9.1, 9.1, 64.5, 32),
    [cellWrapMat, cellEndMat, cellEndMat]
  );
  cell.rotation.z = Math.PI / 2;
  cell.position.set(-1.8, cellY, 0);
  cell.castShadow = true;
  const insRing = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.7, 8, 24), whiteInsMat);
  insRing.rotation.y = Math.PI / 2;
  insRing.position.set(-1.8 - 32.2, cellY, 0);
  const posCap = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 1.0, 20), cellEndMat);
  posCap.rotation.z = Math.PI / 2;
  posCap.position.set(-1.8 - 32.6, cellY, 0);
  group.add(cell, insRing, posCap);

  // 4) Rabichos de fio vermelho (+) e preto (-) saindo pela extremidade direita (+X)
  const wireDefs = [
    { col: 0xdc2626, z: -4.5, name: "BAT+" },
    { col: 0x18181b, z:  4.5, name: "BAT-" }
  ];
  wireDefs.forEach(({ col, z }) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(w / 2, baseY + 3.0, z),
      new THREE.Vector3(w / 2 + 7.5, baseY + 2.2, z * 0.9),
      new THREE.Vector3(w / 2 + 15.0, baseY + 1.5, z * 0.8)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.65, 8, false), matWireInsulation(col)));
  });

  group.userData = {
    kind: "holder_18650",
    package: "holder_18650_1s",
    label: "Suporte Bateria 18650 (1 Célula)",
    pins: [
      { name: "BAT+", x: w / 2 + 15.0, z: -3.6 },
      { name: "BAT-", x: w / 2 + 15.0, z:  3.6 }
    ]
  };
  return group;
}

/* -------------------- 31. VENTOINHA COOLER 40×40×10 mm (DC 12V, 4010) -------------------- */
export function createCoolerFan40mm3D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Dimensões reais Cooler 4010: quadro 40.0 × 40.0 × 10.0 mm, furos M3 com passo 32.0 × 32.0 mm, rotor 7 pás Ø36.6 mm
  const size = 40.0, thick = 10.0;
  const baseY = 0.2;
  const cy = baseY + thick / 2;

  const frameMat = matMattePlastic(0x161920);
  const bladeMat = matMattePlastic(0x1f242e);
  const hubTopMat = new THREE.MeshStandardMaterial({ map: createCoolerHubTexture(), roughness: 0.35, metalness: 0.08 });
  const whiteConnMat = matMattePlastic(0xf1f5f9);
  const holeMat = matHoleInterior();

  // 1) Moldura quadrada 40×40×10 mm com abertura circular central real (Ø37.2 mm) e 4 furos M3 (32×32 mm)
  const frameShape = new THREE.Shape();
  const hs = size / 2, cr = 3.2;
  frameShape.moveTo(-hs + cr, -hs);
  frameShape.lineTo(hs - cr, -hs);
  frameShape.quadraticCurveTo(hs, -hs, hs, -hs + cr);
  frameShape.lineTo(hs, hs - cr);
  frameShape.quadraticCurveTo(hs, hs, hs - cr, hs);
  frameShape.lineTo(-hs + cr, hs);
  frameShape.quadraticCurveTo(-hs, hs, -hs, hs - cr);
  frameShape.lineTo(-hs, -hs + cr);
  frameShape.quadraticCurveTo(-hs, -hs, -hs + cr, -hs);

  // Furo central circular da hélice
  const bore = new THREE.Path();
  bore.absarc(0, 0, 18.6, 0, Math.PI * 2, true);
  frameShape.holes.push(bore);

  // 4 furos de montagem M3 (passo 32 × 32 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mh = new THREE.Path();
      mh.absarc(sx * 16.0, sz * 16.0, 1.75, 0, Math.PI * 2, true);
      frameShape.holes.push(mh);
    }
  }

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: thick, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.22, bevelSegments: 2, curveSegments: 28 });
  frameGeo.rotateX(-Math.PI / 2);
  const frame = new THREE.Mesh(frameGeo, frameMat);
  frame.position.set(0, baseY, 0);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  // 4 hastes estruturais do estator na face inferior
  for (let i = 0; i < 4; i++) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 19.0), frameMat);
    strut.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    strut.position.set(0, baseY + 0.9, 0);
    group.add(strut);
  }

  // 2) Rotor central (Ø16 mm) + 7 pás inclinadas giratórias via setPosition
  const rotorGrp = new THREE.Group();
  rotorGrp.position.set(0, cy, 0);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(8.0, 8.0, thick - 1.4, 28),
    [bladeMat, hubTopMat, bladeMat]
  );
  hub.castShadow = true;
  rotorGrp.add(hub);

  const numBlades = 7;
  for (let i = 0; i < numBlades; i++) {
    const bPivot = new THREE.Group();
    bPivot.rotation.y = (i / numBlades) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.9, 6.2), bladeMat);
    blade.position.set(12.6, 0, 0);
    blade.rotation.x = 0.52;
    blade.rotation.z = -0.06;
    blade.castShadow = true;
    bPivot.add(blade);
    rotorGrp.add(bPivot);
  }
  group.add(rotorGrp);

  // 3) Cabo 2 vias (vermelho + preto) saindo de um canto + conector JST-XH 2 pinos
  const connX = hs + 14.5;
  [0xdc2626, 0x18181b].forEach((col, i) => {
    const z0 = hs - 3.5 + (i - 0.5) * 1.3;
    const z1 = hs - 5.0 + (i - 0.5) * PITCH;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hs, baseY + 2.5, z0),
      new THREE.Vector3(hs + 6.0, baseY + 2.2, (z0 + z1) * 0.5),
      new THREE.Vector3(connX - 2.6, baseY + 2.2, z1)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.45, 8, false), matWireInsulation(col)));
  });
  const conn = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.6, 2 * PITCH + 2.0), whiteConnMat);
  conn.position.set(connX, baseY + 2.3, hs - 5.0);
  conn.castShadow = true;
  group.add(conn);

  const setPosition = (t) => {
    const norm = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = norm;
    rotorGrp.rotation.y = norm * Math.PI * 2;
  };
  setPosition(position);

  group.userData = {
    kind: "cooler_40mm",
    package: "fan_4010",
    position,
    label: "Ventoinha Cooler 40×40×10 mm",
    setPosition,
    pins: [
      { name: "VCC", x: connX + 3.4, z: hs - 5.0 - PITCH * 0.5 },
      { name: "GND", x: connX + 3.4, z: hs - 5.0 + PITCH * 0.5 }
    ]
  };
  return group;
}
