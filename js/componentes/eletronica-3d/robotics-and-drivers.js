/* =========================================================================
   SPICE Studio 3D — robotics-and-drivers.js
   Lote 2: Robótica, Drivers de Motor, Atuadores Mecânicos e Módulos Relé
   (Three.js puro, 1 unidade = 1 mm, conferidos contra datasheets oficiais).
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
  matHoleInterior,
  matPcbSubstrate
} from "./materials.js";

/* -------------------- Helpers locais de geometria e textura -------------------- */
function makeCanvasTex(w, h, drawFn) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeChamferedRect(w, h, ch) {
  const hw = w / 2, hh = h / 2;
  const c = Math.min(ch, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hh);
  s.lineTo(hw - c, -hh);
  s.lineTo(hw, -hh + c);
  s.lineTo(hw, hh - c);
  s.lineTo(hw - c, hh);
  s.lineTo(-hw + c, hh);
  s.lineTo(-hw, hh - c);
  s.lineTo(-hw, -hh + c);
  s.closePath();
  return s;
}

/** Borne KRE 5.08 mm compacto reutilizável em L298N, módulos relé e SSR */
function buildMiniKRE(ways = 2, color = "#2563eb") {
  const g = new THREE.Group();
  const pitch = 5.08;
  const w = ways * pitch + 0.6;
  const d = 7.6, h = 10.0;
  const bodyMat = matMattePlastic(color);
  const screwMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.24 });
  const holeMat = matHoleInterior();

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = h / 2;
  body.castShadow = true;
  g.add(body);

  const startX = -((ways - 1) * pitch) / 2;
  for (let i = 0; i < ways; i++) {
    const px = startX + i * pitch;
    // Parafuso superior
    const scr = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.5, 16), screwMat);
    scr.position.set(px, h + 0.1, 0);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.25, 0.35), holeMat);
    slot.position.set(px, h + 0.32, 0);
    // Boca de entrada de fio frontal (+Z)
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 0.4), holeMat);
    mouth.position.set(px, 3.8, d / 2 - 0.1);
    g.add(scr, slot, mouth);
  }
  return g;
}

/** Relé azul Songle SRD-05VDC-SL-C (19.0 × 15.5 × 15.8 mm) */
function buildSongleRelay(labelCode = "SRD-05VDC-SL-C") {
  const g = new THREE.Group();
  const rw = 19.0, rd = 15.5, rh = 15.8;
  const blueMat = matGlossPlastic(0x1d70c9);
  const topTex = makeCanvasTex(320, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1d70c9";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("SONGLE", w * 0.55, 42);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 20, 56, 32);
    ctx.font = "bold 20px monospace";
    ctx.fillText("10A 250VAC  10A 125VAC", w / 2, 108);
    ctx.fillText("10A 30VDC   10A 28VDC", w / 2, 140);
    ctx.font = "bold 26px monospace";
    ctx.fillText(labelCode, w / 2, 206);
  });
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.30, metalness: 0.05 });
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(rw, rh, rd),
    [blueMat, blueMat, topMat, blueMat, blueMat, blueMat]
  );
  box.position.y = rh / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  return g;
}

/** Fileira de pinos header 2.54 mm macho (vertical em +Y) */
function buildPinHeader(count = 4, { jumperIndices = [], jumperColor = 0x18181b } = {}) {
  const g = new THREE.Group();
  const baseMat = matMattePlastic(0x161920);
  const pinMat = matGoldMetal();
  const jmpMat = matMattePlastic(jumperColor);

  const base = new THREE.Mesh(new THREE.BoxGeometry(count * PITCH, 2.5, 2.5), baseMat);
  base.position.y = 1.25;
  g.add(base);

  const startX = -((count - 1) * PITCH) / 2;
  for (let i = 0; i < count; i++) {
    const px = startX + i * PITCH;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 8.5, 0.64), pinMat);
    pin.position.set(px, 4.25, 0);
    g.add(pin);
  }
  for (const idx of jumperIndices) {
    const px = startX + idx * PITCH;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 6.0, 4.8), jmpMat);
    cap.position.set(px, 2.5 + 3.0, 0);
    g.add(cap);
  }
  return g;
}

/** Capacitor eletrolítico SMD de alumínio (Ø8 × 10 mm) para L298N */
function buildSmdCap(diam = 8.0, height = 10.0, l1 = "220", l2 = "35V") {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(diam + 0.4, 1.0, diam + 0.4), matMattePlastic(0x161920));
  base.position.y = 0.5;
  const can = new THREE.Mesh(
    new THREE.CylinderGeometry(diam / 2, diam / 2, height - 1.0, 24),
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.88, roughness: 0.24 })
  );
  can.position.y = 1.0 + (height - 1.0) / 2;
  can.castShadow = true;
  const topTex = makeCanvasTex(192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#d8dfe8";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#161920";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.49, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 38px monospace";
    ctx.textAlign = "center";
    ctx.fillText(l1, w * 0.38, h * 0.44);
    ctx.font = "bold 28px monospace";
    ctx.fillText(l2, w * 0.38, h * 0.66);
  });
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(diam / 2 - 0.15, 24),
    new THREE.MeshStandardMaterial({ map: topTex, metalness: 0.65, roughness: 0.32 })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = height + 0.02;
  g.add(base, can, top);
  return g;
}

/** 4 furos M3 nos cantos da PCB com anéis estanhados */
function addMountingHoles(group, coords, pcbH, baseY, holeR = 1.55, ringR = 2.4) {
  const holeMat = matHoleInterior();
  const ringMat = matLeadMetal();
  for (const [hx, hz] of coords) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(ringR, ringR, pcbH + 0.08, 18), ringMat);
    ring.position.set(hx, baseY + pcbH / 2, hz);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(holeR, holeR, pcbH + 0.16, 16), holeMat);
    hole.position.set(hx, baseY + pcbH / 2, hz);
    group.add(ring, hole);
  }
}

/* =========================================================================
   10. MOTOR DE PASSO NEMA 17 (42.3 × 42.3 × 40.0 mm, Eixo Ø5 × 24 mm)
   ========================================================================= */
export function createStepperNema173D({ bodyLen = 40.0, position = 0 } = {}) {
  const group = new THREE.Group();
  // Datasheet padrão NEMA 17 (42STH40):
  // - Face quadrada: 42.3 × 42.3 mm (cantos chanfrados 4.0 mm)
  // - Comprimento do corpo: 40.0 mm (tampa inf. 8.5 + estator preto 23.0 + tampa sup. 8.5)
  // - Piloto central: Ø22.0 × 2.0 mm; 4 furos M3 em 31.0 × 31.0 mm
  // - Eixo D: Ø5.0 × 24.0 mm (plano 4.5 mm nos últimos 15 mm)
  const faceW = 42.3;
  const capH = 8.5;
  const statorH = Math.max(16.0, bodyLen - capH * 2);
  const totalBodyH = statorH + capH * 2;
  const shaftH = 24.0;

  const alumMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.88, roughness: 0.28 });
  const statorMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, metalness: 0.45, roughness: 0.55 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.16 });
  const holeMat = matHoleInterior();
  const jstMat = matMattePlastic(0xf8fafc);

  // 1) Tampa inferior em alumínio (y = 0 .. capH)
  const capShape = makeChamferedRect(faceW, faceW, 4.0);
  const botGeo = new THREE.ExtrudeGeometry(capShape, { depth: capH, bevelEnabled: false });
  botGeo.rotateX(-Math.PI / 2);
  const botCap = new THREE.Mesh(botGeo, alumMat);
  botCap.castShadow = true;
  botCap.receiveShadow = true;
  group.add(botCap);

  // 2) Estator central laminado preto (y = capH .. capH + statorH)
  const stShape = makeChamferedRect(faceW - 0.6, faceW - 0.6, 5.2);
  const stGeo = new THREE.ExtrudeGeometry(stShape, { depth: statorH, bevelEnabled: false });
  stGeo.rotateX(-Math.PI / 2);
  const stator = new THREE.Mesh(stGeo, statorMat);
  stator.position.y = capH;
  stator.castShadow = true;
  stator.receiveShadow = true;
  group.add(stator);

  // 3) Tampa superior em alumínio (y = capH + statorH .. totalBodyH)
  const topGeo = new THREE.ExtrudeGeometry(capShape, { depth: capH, bevelEnabled: false });
  topGeo.rotateX(-Math.PI / 2);
  const topCap = new THREE.Mesh(topGeo, alumMat);
  topCap.position.y = capH + statorH;
  topCap.castShadow = true;
  topCap.receiveShadow = true;
  group.add(topCap);

  // 4 furos M3 na face superior em 31.0 × 31.0 mm (±15.5, ±15.5 mm)
  for (const sx of [-15.5, 15.5]) {
    for (const sz of [-15.5, 15.5]) {
      const m3 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.6, 16), holeMat);
      m3.position.set(sx, totalBodyH - 0.2, sz);
      group.add(m3);
    }
  }

  // 4) Piloto central Ø22.0 × 2.0 mm + colar do rolamento
  const pilot = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 11.0, 2.0, 36), alumMat);
  pilot.position.y = totalBodyH + 1.0;
  pilot.castShadow = true;
  const bearing = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 2.08, 28), statorMat);
  bearing.position.y = totalBodyH + 1.0;
  group.add(pilot, bearing);

  // 5) Eixo D Ø5.0 × 24.0 mm giratório
  const shaftPivot = new THREE.Group();
  shaftPivot.position.y = totalBodyH;
  const shaftRound = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 9.0, 24), steelMat);
  shaftRound.position.y = 4.5;
  // Seção superior chanfrada (D-flat: 15.0 mm de comprimento)
  const dShape = new THREE.Shape();
  const r = 2.5;
  const flatY = 2.0; // 4.5 mm entre plano e lado oposto
  const ang = Math.acos(flatY / r);
  dShape.absarc(0, 0, r, ang, Math.PI * 2 - ang, false);
  dShape.closePath();
  const dGeo = new THREE.ExtrudeGeometry(dShape, { depth: shaftH - 9.0, bevelEnabled: false });
  dGeo.rotateX(-Math.PI / 2);
  const shaftFlat = new THREE.Mesh(dGeo, steelMat);
  shaftFlat.position.y = 9.0;
  shaftFlat.castShadow = true;
  shaftPivot.add(shaftRound, shaftFlat);
  group.add(shaftPivot);

  // 6) Conector lateral JST-PH 6 pinos branco na base (+Z)
  const jstBox = new THREE.Mesh(new THREE.BoxGeometry(14.5, 6.4, 5.2), jstMat);
  jstBox.position.set(0, 4.4, faceW / 2 + 2.2);
  jstBox.castShadow = true;
  const jstCav = new THREE.Mesh(new THREE.BoxGeometry(12.4, 4.2, 0.5), holeMat);
  jstCav.position.set(0, 4.4, faceW / 2 + 4.65);
  group.add(jstBox, jstCav);
  for (let i = 0; i < 6; i++) {
    const px = -5.0 + i * 2.0;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 3.0), steelMat);
    pin.position.set(px, 4.4, faceW / 2 + 3.4);
    group.add(pin);
  }

  const setPosition = (t) => {
    const p = Number(t) || 0;
    group.userData.position = p;
    shaftPivot.rotation.y = p * Math.PI * 2;
  };
  setPosition(position);

  group.userData = {
    kind: "stepper_nema17",
    package: "nema17_42x40",
    position,
    label: "Motor de Passo NEMA 17 (42×40 mm)",
    setPosition,
    pins: [
      { name: "A+", x: -5.0, z: faceW / 2 + 4.8 },
      { name: "A-", x: -1.0, z: faceW / 2 + 4.8 },
      { name: "B+", x:  1.0, z: faceW / 2 + 4.8 },
      { name: "B-", x:  5.0, z: faceW / 2 + 4.8 }
    ]
  };
  return group;
}

/* =========================================================================
   11. PONTE H DUPLA L298N — 43.0 × 43.0 × 27.0 mm
   ========================================================================= */
export function createDriverL298N3D({ ledOn = true } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo L298N clássico (PCB vermelha):
  // - PCB: 43.0 × 43.0 × 1.6 mm, 4 furos M3 em 37.0 × 37.0 mm (±18.5 mm)
  // - Altura total com dissipador preto: 27.0 mm
  const pcbW = 43.0, pcbD = 43.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(0xb91c1c);
  const pcbTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#c81e1e";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px monospace";
    ctx.fillText("OUT1", 12, 260);
    ctx.fillText("OUT2", 12, 415);
    ctx.fillText("OUT4", w - 70, 260);
    ctx.fillText("OUT3", w - 70, 415);
    ctx.font = "bold 18px monospace";
    ctx.fillText("+12V GND +5V", 86, h - 18);
    ctx.fillText("ENA IN1..4 ENB", 268, h - 18);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.40, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  addMountingHoles(group, [[-18.5, -18.5], [18.5, -18.5], [-18.5, 18.5], [18.5, 18.5]], pcbH, baseY);

  // 1) Dissipador preto aletado grande (23.0 × 25.0 × 15.0 mm) + CI L298N Multiwatt-15
  const hsMat = matMattePlastic(0x181b22);
  const hsW = 23.0, hsH = 25.0, hsBackZ = -19.5;
  const hsPlate = new THREE.Mesh(new THREE.BoxGeometry(hsW, hsH, 2.2), hsMat);
  hsPlate.position.set(0, topY + hsH / 2, hsBackZ + 9.0);
  hsPlate.castShadow = true;
  group.add(hsPlate);
  for (let i = 0; i < 6; i++) {
    const fx = -hsW / 2 + 1.0 + i * ((hsW - 2.0) / 5);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.4, hsH, 9.5), hsMat);
    fin.position.set(fx, topY + hsH / 2, hsBackZ + 4.8);
    fin.castShadow = true;
    group.add(fin);
  }

  // CI L298N Multiwatt-15 aparafusado na face +Z do dissipador
  const icBody = new THREE.Mesh(new THREE.BoxGeometry(19.6, 10.7, 4.6), matEpoxyBlack());
  icBody.position.set(0, topY + 11.2, hsBackZ + 12.4);
  const icTab = new THREE.Mesh(new THREE.BoxGeometry(19.6, 15.5, 1.4), matAluminum());
  icTab.position.set(0, topY + 14.5, hsBackZ + 10.6);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 1.6, 16), matLeadMetal());
  screw.rotation.x = Math.PI / 2;
  screw.position.set(0, topY + 19.2, hsBackZ + 12.0);
  group.add(icBody, icTab, screw);
  // 15 pinos escalonados descendo para a PCB
  const leadMat = matLeadMetal();
  for (let i = 0; i < 15; i++) {
    const px = -8.89 + i * 1.27;
    const pz = hsBackZ + 12.8 + (i % 2 === 0 ? 1.4 : 3.2);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.0, 0.45), leadMat);
    leg.position.set(px, topY + 3.5, pz);
    group.add(leg);
  }

  // 2) 3 Bornes KRE azuis (OUT1/2 à esq, OUT3/4 à dir, +12V/GND/+5V na frente-esq)
  const kreLeft = buildMiniKRE(2, "#2563eb");
  kreLeft.rotation.y = -Math.PI / 2;
  kreLeft.position.set(-17.4, topY, 6.2);
  const kreRight = buildMiniKRE(2, "#2563eb");
  kreRight.rotation.y = Math.PI / 2;
  kreRight.position.set(17.4, topY, 6.2);
  const krePwr = buildMiniKRE(3, "#2563eb");
  krePwr.position.set(-8.0, topY, 17.2);
  group.add(kreLeft, kreRight, krePwr);

  // 3) 2× Capacitores eletrolíticos SMD 220uF 35V + regulador 78M05
  const cap1 = buildSmdCap(8.0, 10.0, "220", "35V");
  cap1.position.set(-6.5, topY, 5.2);
  const cap2 = buildSmdCap(8.0, 10.0, "220", "35V");
  cap2.position.set(6.5, topY, 9.8);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.3, 5.5), matEpoxyBlack());
  reg.position.set(6.2, topY + 1.15, 2.0);
  group.add(cap1, cap2, reg);

  // 4) 8 diodos SMD M4 (4 à esquerda, 4 à direita)
  const dMat = matEpoxyBlack();
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const dio = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 2.4), dMat);
      dio.position.set(sx * 17.5, topY + 1.0, -12.0 + i * 3.8);
      group.add(dio);
    }
  }

  // 5) Header de controle 6 pinos (ENA, IN1..4, ENB) com jumpers + LED Power
  const ctrlHdr = buildPinHeader(6, { jumperIndices: [0, 5] });
  ctrlHdr.position.set(8.0, topY, 17.8);
  const pwrLed = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.8, 1.0),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: ledOn ? 1.8 : 0.0 })
  );
  pwrLed.position.set(0.2, topY + 0.4, 12.2);
  group.add(ctrlHdr, pwrLed);

  group.userData = {
    kind: "driver_l298n",
    package: "module_l298n_43x43",
    label: "Ponte H L298N (43×43 mm)",
    pins: [
      { name: "12V",  x: -12.58, z: 17.2 },
      { name: "GND",  x:  -7.50, z: 17.2 },
      { name: "5V",   x:  -2.42, z: 17.2 },
      { name: "OUT1", x: -17.40, z:  3.66 },
      { name: "OUT2", x: -17.40, z:  8.74 },
      { name: "OUT3", x:  17.40, z:  8.74 },
      { name: "OUT4", x:  17.40, z:  3.66 },
      { name: "ENA",  x:   2.15, z: 17.8 },
      { name: "IN1",  x:   4.69, z: 17.8 },
      { name: "IN2",  x:   7.23, z: 17.8 },
      { name: "IN3",  x:   9.77, z: 17.8 },
      { name: "IN4",  x:  12.31, z: 17.8 },
      { name: "ENB",  x:  14.85, z: 17.8 }
    ]
  };
  return group;
}

/* =========================================================================
   12. DRIVER ULN2003 (p/ Motor 28BYJ-48) — 35.0 × 32.0 × 10.5 mm
   ========================================================================= */
export function createDriverULN20033D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo ULN2003 padrão:
  // - PCB azul: 35.0 × 32.0 × 1.6 mm, 4 furos M3 em 29.0 × 26.0 mm (±14.5, ±13.0)
  const pcbW = 35.0, pcbD = 32.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(0x0f4c9c);
  const pcbTex = makeCanvasTex(512, 468, (ctx, w, h) => {
    ctx.fillStyle = "#1152a8";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px monospace";
    ctx.fillText("IN1..IN4", 18, 92);
    ctx.fillText("5-12V", 18, h - 78);
    ctx.fillText("A  B  C  D", 185, 76);
    ctx.fillText("ULN2003", 150, h - 32);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.42, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  addMountingHoles(group, [[-14.5, -13.0], [14.5, -13.0], [-14.5, 13.0], [14.5, 13.0]], pcbH, baseY);

  // 1) CI ULN2003AN DIP-16 (19.2 × 6.4 × 3.4 mm) no centro
  const ic = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.4, 19.2), matEpoxyBlack());
  ic.position.set(-2.5, topY + 1.7 + 0.6, 0);
  ic.castShadow = true;
  group.add(ic);
  const leadMat = matLeadMetal();
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const pz = -8.89 + i * PITCH;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.2, 0.55), leadMat);
      pin.position.set(-2.5 + sx * 3.81, topY + 1.1, pz);
      group.add(pin);
    }
  }

  // 2) Conector branco JST-XH 5 vias (28BYJ-48) na borda direita (+X)
  const jstMat = matMattePlastic(0xf8fafc);
  const jst = new THREE.Mesh(new THREE.BoxGeometry(5.8, 7.0, 14.8), jstMat);
  jst.position.set(11.5, topY + 3.5, 0);
  jst.castShadow = true;
  const jstCav = new THREE.Mesh(new THREE.BoxGeometry(4.0, 4.5, 13.0), matHoleInterior());
  jstCav.position.set(11.5, topY + 5.0, 0);
  group.add(jst, jstCav);
  for (let i = 0; i < 5; i++) {
    const pz = -5.08 + i * PITCH;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.6), leadMat);
    pin.position.set(11.5, topY + 3.2, pz);
    group.add(pin);
  }

  // 3) 4 LEDs SMD (A, B, C, D) + resistores 102 entre o CI e o conector JST
  const ledMats = [];
  for (let i = 0; i < 4; i++) {
    const lz = -6.0 + i * 4.0;
    const lm = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: i === 0 ? 1.8 : 0.15 });
    ledMats.push(lm);
    const led = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 1.25), lm);
    led.position.set(4.2, topY + 0.38, lz);
    const res = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 0.85), matEpoxyBlack());
    res.position.set(6.8, topY + 0.28, lz);
    group.add(led, res);
  }

  // 4) Headers de entrada (IN1-IN4) + alimentação (5-12V/GND) + jumper ON/OFF
  const inHdr = buildPinHeader(4);
  inHdr.rotation.y = Math.PI / 2;
  inHdr.position.set(-12.5, topY, -4.5);
  const pwrHdr = buildPinHeader(2);
  pwrHdr.rotation.y = Math.PI / 2;
  pwrHdr.position.set(-12.5, topY, 6.0);
  const jmpHdr = buildPinHeader(2, { jumperIndices: [0] });
  jmpHdr.position.set(-6.0, topY, 12.2);
  group.add(inHdr, pwrHdr, jmpHdr);

  const setPosition = (t) => {
    const p = Number(t) || 0;
    group.userData.position = p;
    const active = Math.abs(Math.floor(p * 4)) % 4;
    ledMats.forEach((m, idx) => { m.emissiveIntensity = idx === active ? 1.9 : 0.12; });
  };
  setPosition(position);

  group.userData = {
    kind: "driver_uln2003",
    package: "module_uln2003_35x32",
    position,
    label: "Driver ULN2003 p/ 28BYJ-48 (35×32 mm)",
    setPosition,
    pins: [
      { name: "IN1", x: -12.5, z: -8.31 },
      { name: "IN2", x: -12.5, z: -5.77 },
      { name: "IN3", x: -12.5, z: -3.23 },
      { name: "IN4", x: -12.5, z: -0.69 },
      { name: "5V",  x: -12.5, z:  4.73 },
      { name: "GND", x: -12.5, z:  7.27 }
    ]
  };
  return group;
}

/* =========================================================================
   13. DRIVER STEPSTICK A4988 — 20.32 × 15.24 × 11.5 mm (Pololu Standard)
   ========================================================================= */
export function createDriverA49883D({ position = 0.5, withHeatsink = true, pcbColor = "#dc2626" } = {}) {
  const group = new THREE.Group();
  // Datasheet Pololu StepStick A4988:
  // - PCB: 20.32 × 15.24 × 1.6 mm (0.8" × 0.6")
  // - 2 fileiras de 8 pinos (passo 2.54 mm, distância entre fileiras 12.7 mm = 5×PITCH)
  const pcbW = 20.32, pcbD = 15.24, pcbH = 1.6;
  const pinLenBelow = 6.0;
  const baseY = pinLenBelow;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(pcbColor);
  const pcbTex = makeCanvasTex(384, 288, (ctx, w, h) => {
    ctx.fillStyle = pcbColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px monospace";
    ctx.fillText("EN   MS1..3  STEP DIR", 14, 24);
    ctx.fillText("VMOT GND 2B 2A 1A 1B VDD", 14, h - 12);
    ctx.font = "bold 20px monospace";
    ctx.fillText("A4988", w * 0.42, h * 0.54);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.40, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 1) 2 fileiras de 8 pinos macho para baixo (passo 2.54 mm, espaçamento 12.7 mm)
  const blkMat = matMattePlastic(0x161920);
  const goldMat = matGoldMetal();
  const solderMat = matLeadMetal();
  const pins = [];
  const leftNames = ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"];
  const rightNames = ["VMOT", "GND", "2B", "2A", "1A", "1B", "VDD", "GND2"];
  for (const [rowIdx, sz] of [-1, 1].entries()) {
    const pz = sz * 6.35; // 12.7 mm entre fileiras
    const strip = new THREE.Mesh(new THREE.BoxGeometry(8 * PITCH, 2.5, 2.5), blkMat);
    strip.position.set(0, baseY - 1.25, pz);
    group.add(strip);
    for (let i = 0; i < 8; i++) {
      const px = -3.5 * PITCH + i * PITCH;
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, pinLenBelow + pcbH + 0.5, 0.64), goldMat);
      pin.position.set(px, (pinLenBelow + pcbH + 0.5) / 2, pz);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.65, 10), solderMat);
      cone.position.set(px, topY + 0.32, pz);
      group.add(pin, cone);
      pins.push({ name: rowIdx === 0 ? leftNames[i] : rightNames[i], x: Number(px.toFixed(2)), z: pz });
    }
  }

  // 2) Chip A4988 QFN-28 (5.0 × 5.0 × 0.9 mm) + mini dissipador alumínio 9×9×5 mm opcional
  const chip = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.9, 5.0), matEpoxyBlack());
  chip.position.set(-0.6, topY + 0.45, 0);
  group.add(chip);

  if (withHeatsink) {
    const hsMat = matAluminum();
    const hsBase = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.2, 8.8), hsMat);
    hsBase.position.set(-0.6, topY + 0.9 + 0.6, 0);
    hsBase.castShadow = true;
    group.add(hsBase);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.8, 0.8), hsMat);
      fin.position.set(-0.6, topY + 0.9 + 1.2 + 1.9, i * 1.95);
      fin.castShadow = true;
      group.add(fin);
    }
  }

  // 3) Mini trimpot SMD de corrente (3.2 × 3.2 × 1.5 mm) à direita (+X)
  const trimBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 3.2), matMattePlastic(0xf1f5f9));
  trimBase.position.set(6.5, topY + 0.5, 0.2);
  const trimRotor = new THREE.Group();
  trimRotor.position.set(6.5, topY + 1.15, 0.2);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.45, 18), matAluminum());
  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 0.35), matHoleInterior());
  cross1.position.y = 0.22;
  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 1.8), matHoleInterior());
  cross2.position.y = 0.22;
  trimRotor.add(disc, cross1, cross2);
  group.add(trimBase, trimRotor);

  // 4) 2 resistores shunt R100 + capacitor MLCC 1206 marrom
  const mlcc = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 1.6), matGlossPlastic(0xc2935b));
  mlcc.position.set(-6.8, topY + 0.7, -3.0);
  group.add(mlcc);
  for (const rz of [0.2, 2.4]) {
    const rShunt = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 1.25), matEpoxyBlack());
    rShunt.position.set(-6.8, topY + 0.3, rz);
    group.add(rShunt);
  }

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    trimRotor.rotation.y = p * Math.PI * 1.5;
  };
  setPosition(position);

  group.userData = {
    kind: "driver_a4988",
    package: "stepstick_a4988",
    position,
    label: "Driver StepStick A4988 (20.3×15.2 mm)",
    setPosition,
    pins
  };
  return group;
}

/* =========================================================================
   14. SERVO MOTOR MG996R PADRÃO — 40.7 × 19.7 × 42.9 mm (Abas 54.5 mm)
   ========================================================================= */
export function createServoMG996R3D({ angle = 90 } = {}) {
  const group = new THREE.Group();
  // Datasheet TowerPro MG996R:
  // - Corpo: 40.7 × 19.7 × 42.9 mm (altura até o topo do cubo)
  // - Abas de fixação: 54.5 × 19.7 × 2.5 mm em y = 26.8 mm
  // - 4 furos Ø4.2 mm em 49.5 × 10.0 mm (±24.75, ±5.0 mm)
  // - Recorte CAD: 41.0 × 20.2 mm
  const bodyW = 40.7, bodyD = 19.7, bodyH = 38.4;
  const earW = 54.5, earH = 2.5, earY = 26.8;
  const shaftX = -10.0;

  const absMat = matMattePlastic(0x181b22);
  const hornMat = matMattePlastic(0x222630);
  const brassMat = matGoldMetal();
  const holeMat = matHoleInterior();

  // 1) Corpo principal ABS preto (3 seções empilhadas)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), absMat);
  mainBody.position.y = bodyH / 2;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // Etiqueta roxa/magenta icônica "MG 996R DIGI HI TORQUE" no topo (+X)
  const lblTex = makeCanvasTex(256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#c026d3";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#18181b";
    ctx.fillRect(20, 26, w - 40, 56);
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("MG 996R", w / 2, 66);
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("DIGI HI TORQUE", w / 2, 124);
  });
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(18.5, 13.5),
    new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.35 })
  );
  label.rotation.x = -Math.PI / 2;
  label.position.set(8.2, bodyH + 0.05, 0);
  group.add(label);

  // 2) Abas laterais de montagem (54.5 × 19.7 × 2.5 mm) com 4 furos em 49.5 × 10.0 mm
  const ears = new THREE.Mesh(new THREE.BoxGeometry(earW, earH, bodyD), absMat);
  ears.position.y = earY + earH / 2;
  ears.castShadow = true;
  group.add(ears);

  for (const sx of [-24.75, 24.75]) {
    for (const sz of [-5.0, 5.0]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, earH + 0.2, 16), holeMat);
      h.position.set(sx, earY + earH / 2, sz);
      group.add(h);
    }
  }

  // 3) Boss superior + Engrenagem de saída de latão estriado (Ø6.0 × 4.5 mm → altura total 42.9 mm)
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 2.2, 28), absMat);
  boss.position.set(shaftX, bodyH + 1.1, 0);
  const gear = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 4.5, 24), brassMat);
  gear.position.set(shaftX, bodyH + 2.25, 0);
  group.add(boss, gear);

  // 4) Chifre (servo horn) giratório articulável via setAngle(deg)
  const hornPivot = new THREE.Group();
  hornPivot.position.set(shaftX, bodyH + 4.3, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 3.0, 22), hornMat);
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.2, 14), matAluminum());
  const arm = new THREE.Mesh(new THREE.BoxGeometry(26.0, 2.2, 5.4), hornMat);
  arm.position.set(11.5, 0.2, 0);
  arm.castShadow = true;
  hornPivot.add(hub, screw, arm);
  for (let i = 0; i < 4; i++) {
    const ah = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.4, 12), holeMat);
    ah.position.set(10.0 + i * 3.8, 0.2, 0);
    hornPivot.add(ah);
  }
  group.add(hornPivot);

  // 5) Saída do cabo flat 3 fios (Marrom/Vermelho/Laranja) na lateral -X inferior
  const grommet = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 5.4), absMat);
  grommet.position.set(-bodyW / 2 - 1.4, 4.2, 0);
  group.add(grommet);
  const wireColors = [0x78350f, 0xdc2626, 0xf97316];
  wireColors.forEach((wc, idx) => {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 9.0, 10), matGlossPlastic(wc));
    wire.rotation.z = Math.PI / 2;
    wire.position.set(-bodyW / 2 - 6.8, 4.2, (idx - 1) * 1.4);
    group.add(wire);
  });

  const setAngle = (deg) => {
    const a = Math.max(0, Math.min(180, Number(deg) || 0));
    group.userData.angle = a;
    hornPivot.rotation.y = ((a - 90) * Math.PI) / 180;
  };
  setAngle(angle);

  group.userData = {
    kind: "servo_mg996r",
    package: "servo_standard_mg996r",
    angle,
    label: "Servo Motor MG996R (40.7×19.7 mm)",
    setAngle,
    pins: [
      { name: "GND", x: -bodyW / 2 - 11.0, z: -1.4 },
      { name: "VCC", x: -bodyW / 2 - 11.0, z:  0.0 },
      { name: "SIG", x: -bodyW / 2 - 11.0, z:  1.4 }
    ]
  };
  return group;
}

/* =========================================================================
   15. MICRO SWITCH FIM DE CURSO KW11-3Z — 20.0 × 6.4 × 10.6 mm
   ========================================================================= */
export function createLimitSwitchKW113D({ closed = false } = {}) {
  const group = new THREE.Group();
  // Datasheet KW11-3Z com alavanca e rolete:
  // - Corpo preto: 20.0 × 6.4 × 10.6 mm
  // - 2 furos de montagem Ø2.3 mm espaçados em 9.5 mm (±4.75 mm)
  // - 3 terminais inferiores (COM, NO, NC): 4.5 mm de comprimento
  const bodyW = 20.0, bodyD = 6.4, bodyH = 10.6;
  const termH = 4.5;
  const bodyY0 = termH;

  const bodyMat = matMattePlastic(0x161920);
  const redMat = matGlossPlastic(0xdc2626);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.20 });
  const holeMat = matHoleInterior();

  // 1) Corpo fenólico preto (20.0 × 6.4 × 10.6 mm)
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), bodyMat);
  body.position.y = bodyY0 + bodyH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2 furos passantes Ø2.3 mm em x = ±4.75 mm (passo 9.5 mm)
  for (const hx of [-4.75, 4.75]) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, bodyD + 0.2, 16), holeMat);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(hx, bodyY0 + 3.2, 0);
    group.add(hole);
  }

  // 2) 3 terminais metálicos inferiores (NC, NO, COM)
  const termXs = [-7.3, 0.0, 7.3];
  for (const tx of termXs) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.55, termH, 3.2), steelMat);
    lug.position.set(tx, termH / 2, 0);
    group.add(lug);
  }

  // 3) Pino atuador vermelho + Alavanca de aço inox com rolete vermelho articulável
  const plunger = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.6), redMat);
  plunger.position.set(2.2, bodyY0 + bodyH + 0.6, 0);
  group.add(plunger);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(7.6, bodyY0 + bodyH + 0.2, 0);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(17.0, 0.45, 3.8), steelMat);
  strip.position.set(-8.5, 0.22, 0);
  strip.castShadow = true;
  // Suporte do rolete dobrado na ponta (-X)
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.6, 4.2), steelMat);
  bracket.position.set(-16.2, 2.0, 0);
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3.2, 20), redMat);
  roller.rotation.x = Math.PI / 2;
  roller.position.set(-16.2, 3.2, 0);
  roller.castShadow = true;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 4.4, 14), steelMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(-16.2, 3.2, 0);
  leverPivot.add(strip, bracket, roller, axle);
  group.add(leverPivot);

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    leverPivot.rotation.z = isClosed ? -0.02 : -0.18;
    plunger.position.y = isClosed ? bodyY0 + bodyH + 0.15 : bodyY0 + bodyH + 0.65;
  };
  setClosed(closed);

  group.userData = {
    kind: "limit_switch_kw11",
    package: "microswitch_kw11_3z",
    closed: !!closed,
    label: "Micro Switch Fim de Curso KW11-3Z (20×10.6 mm)",
    setClosed,
    pins: [
      { name: "NC",  x: termXs[0], z: 0 },
      { name: "NO",  x: termXs[1], z: 0 },
      { name: "COM", x: termXs[2], z: 0 }
    ]
  };
  return group;
}

/* =========================================================================
   16. MÓDULO RELÉ 1 CANAL C/ OPTOACOPLADOR — 50.5 × 26.0 × 18.5 mm
   ========================================================================= */
export function createRelayModule1Ch3D({ closed = false } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo relé 1CH c/ opto PC817:
  // - PCB: 50.5 × 26.0 × 1.6 mm, 4 furos Ø3.1 mm em 44.5 × 20.5 mm (±22.25, ±10.25)
  // - Altura total: 18.5 mm
  const pcbW = 50.5, pcbD = 26.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(0xb91c1c);
  const pcbTex = makeCanvasTex(512, 264, (ctx, w, h) => {
    ctx.fillStyle = "#c81e1e";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px monospace";
    ctx.fillText("DC+ DC- IN", 16, h - 14);
    ctx.fillText("1CH RELAY OPTO", 180, 26);
    ctx.fillText("NO COM NC", w - 115, h - 14);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.40, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  addMountingHoles(group, [[-22.25, -10.25], [22.25, -10.25], [-22.25, 10.25], [22.25, 10.25]], pcbH, baseY);

  // 1) Relé Songle SRD-05VDC-SL-C (19.0 × 15.5 × 15.8 mm)
  const relay = buildSongleRelay("SRD-05VDC-SL-C");
  relay.position.set(5.0, topY, 0);
  group.add(relay);

  // 2) Borne KRE 3 vias de saída (NO / COM / NC) em +X e entrada (DC+ / DC- / IN) em -X
  const kreOut = buildMiniKRE(3, "#2563eb");
  kreOut.rotation.y = Math.PI / 2;
  kreOut.position.set(18.6, topY, 0);
  const kreIn = buildMiniKRE(3, "#2563eb");
  kreIn.rotation.y = -Math.PI / 2;
  kreIn.position.set(-16.2, topY, 0);
  group.add(kreOut, kreIn);

  // 3) Optoacoplador PC817 + jumper High/Low + 2 LEDs (verde PWR + vermelho IN)
  const opto = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.2, 6.5), matEpoxyBlack());
  opto.position.set(-7.5, topY + 1.6, 1.5);
  const hlJmp = buildPinHeader(3, { jumperIndices: [1] });
  hlJmp.position.set(-8.0, topY, -7.8);
  const ledPwr = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.8, 1.0),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 })
  );
  ledPwr.position.set(-10.5, topY + 0.4, 8.2);
  const ledInMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: closed ? 1.8 : 0.05 });
  const ledIn = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.0), ledInMat);
  ledIn.position.set(-5.5, topY + 0.4, 8.2);
  group.add(opto, hlJmp, ledPwr, ledIn);

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    ledInMat.emissiveIntensity = isClosed ? 1.8 : 0.05;
  };
  setClosed(closed);

  group.userData = {
    kind: "relay_mod_1ch",
    package: "module_relay_1ch_50x26",
    closed: !!closed,
    label: "Módulo Relé 1 Canal c/ Opto (50.5×26 mm)",
    setClosed,
    pins: [
      { name: "DC+", x: -16.2, z: -5.08 },
      { name: "DC-", x: -16.2, z:  0.00 },
      { name: "IN",  x: -16.2, z:  5.08 },
      { name: "NO",  x:  19.2, z: -5.08 },
      { name: "COM", x:  19.2, z:  0.00 },
      { name: "NC",  x:  19.2, z:  5.08 }
    ]
  };
  return group;
}

/* =========================================================================
   17. MÓDULO RELÉ 2 CANAIS C/ OPTOACOPLADOR — 50.5 × 38.5 × 18.5 mm
   ========================================================================= */
export function createRelayModule2Ch3D({ closed = false } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo relé 2CH c/ optoacopladores e jumper JD-VCC:
  // - PCB preta: 50.5 × 38.5 × 1.6 mm, 4 furos Ø3.1 mm em 44.5 × 33.0 mm (±22.25, ±16.5)
  const pcbW = 50.5, pcbD = 38.5, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(0x161920);
  const pcbTex = makeCanvasTex(512, 390, (ctx, w, h) => {
    ctx.fillStyle = "#181c24";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px monospace";
    ctx.fillText("2 Relay Module", 120, h - 16);
    ctx.font = "bold 16px monospace";
    ctx.fillText("GND IN1 IN2 VCC", w - 165, 34);
    ctx.fillText("JD-VCC VCC GND", w - 160, h - 16);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.40, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  addMountingHoles(group, [[-22.25, -16.5], [22.25, -16.5], [-22.25, 16.5], [22.25, 16.5]], pcbH, baseY);

  // 1) 2× Relés Songle SRD-05VDC-SL-C lado a lado + 2× Bornes KRE 3 vias (-X)
  for (const sz of [-8.2, 8.2]) {
    const rel = buildSongleRelay("SRD-05VDC-SL-C");
    rel.position.set(-4.0, topY, sz);
    const kre = buildMiniKRE(3, "#2563eb");
    kre.rotation.y = -Math.PI / 2;
    kre.position.set(-18.0, topY, sz);
    group.add(rel, kre);
  }

  // 2) 2× Optoacopladores PC817 + 2 LEDs vermelhos de canal
  const ledMats = [];
  for (const sz of [-6.0, 4.5]) {
    const opto = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 6.5), matEpoxyBlack());
    opto.position.set(11.5, topY + 1.6, sz);
    const lm = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: closed ? 1.8 : 0.08 });
    ledMats.push(lm);
    const led = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.0), lm);
    led.position.set(7.2, topY + 0.4, sz);
    group.add(opto, led);
  }

  // 3) Header 4 pinos (GND/IN1/IN2/VCC) + Jumper JD-VCC azul (3 pinos) na borda +X
  const ctrlHdr = buildPinHeader(4);
  ctrlHdr.rotation.y = Math.PI / 2;
  ctrlHdr.position.set(20.5, topY, -6.5);
  const jdHdr = buildPinHeader(3, { jumperIndices: [0], jumperColor: 0x2563eb });
  jdHdr.rotation.y = Math.PI / 2;
  jdHdr.position.set(20.5, topY, 6.5);
  group.add(ctrlHdr, jdHdr);

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    ledMats.forEach((m) => { m.emissiveIntensity = isClosed ? 1.8 : 0.08; });
  };
  setClosed(closed);

  group.userData = {
    kind: "relay_mod_2ch",
    package: "module_relay_2ch_50x38",
    closed: !!closed,
    label: "Módulo Relé 2 Canais c/ Opto (50.5×38.5 mm)",
    setClosed,
    pins: [
      { name: "GND",  x:  20.5, z: -10.31 },
      { name: "IN1",  x:  20.5, z:  -7.77 },
      { name: "IN2",  x:  20.5, z:  -5.23 },
      { name: "VCC",  x:  20.5, z:  -2.69 },
      { name: "NO1",  x: -18.0, z: -13.28 },
      { name: "COM1", x: -18.0, z:  -8.20 },
      { name: "NC1",  x: -18.0, z:  -3.12 },
      { name: "NO2",  x: -18.0, z:   3.12 },
      { name: "COM2", x: -18.0, z:   8.20 },
      { name: "NC2",  x: -18.0, z:  13.28 }
    ]
  };
  return group;
}

/* =========================================================================
   18. MÓDULO RELÉ DE ESTADO SÓLIDO SSR (OMRON G3MB-202P) — 34.0 × 25.0 × 25.0 mm
   ========================================================================= */
export function createRelaySSR1Ch3D({ closed = false } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo SSR 1CH (Omron G3MB-202P):
  // - PCB: 34.0 × 25.0 × 1.6 mm, 4 furos Ø3.1 mm em 28.0 × 19.0 mm (±14.0, ±9.5)
  // - Bloco SSR Omron G3MB-202P: 24.5 × 5.5 × 20.5 mm (altura total ~23.5–25.0 mm)
  const pcbW = 34.0, pcbD = 25.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const pcbSideMat = matPcbSubstrate(0x161920);
  const pcbTex = makeCanvasTex(384, 280, (ctx, w, h) => {
    ctx.fillStyle = "#181c24";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px monospace";
    ctx.fillText("DC+ DC- CH1", 12, h - 14);
    ctx.fillText("SW1 AC", w - 92, 26);
  });
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.40, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.y = baseY + pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  addMountingHoles(group, [[-14.0, -9.5], [14.0, -9.5], [-14.0, 9.5], [14.0, 9.5]], pcbH, baseY);

  // 1) Bloco vertical Omron G3MB-202P (5.5 × 20.5 × 24.5 mm) com serigrafia lateral fiel
  const ssrMat = matMattePlastic(0x181b22);
  const ssrTex = makeCanvasTex(256, 224, (ctx, w, h) => {
    ctx.fillStyle = "#181b22";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("OMRON", 16, 48);
    ctx.font = "bold 22px monospace";
    ctx.fillText("G3MB-202P", 16, 84);
    ctx.font = "16px monospace";
    ctx.fillText("MADE IN JAPAN", 16, 132);
    ctx.fillText("INPUT 5VDC", 16, 162);
    ctx.fillText("LOAD 240VAC 2A", 16, 192);
  });
  const ssrSideMat = new THREE.MeshStandardMaterial({ map: ssrTex, roughness: 0.45 });
  const ssr = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 20.5, 24.5),
    [ssrSideMat, ssrSideMat, ssrMat, ssrMat, ssrMat, ssrMat]
  );
  ssr.position.set(1.2, topY + 20.5 / 2, 0);
  ssr.castShadow = true;
  group.add(ssr);

  // 2) Borne KRE 3 vias (DC+ / DC- / CH1) em -X e KRE 2 vias (AC LOAD) em +X
  const kreIn = buildMiniKRE(3, "#2563eb");
  kreIn.rotation.y = -Math.PI / 2;
  kreIn.position.set(-9.5, topY, 0);
  const kreOut = buildMiniKRE(2, "#2563eb");
  kreOut.rotation.y = Math.PI / 2;
  kreOut.position.set(11.8, topY, 0);
  group.add(kreIn, kreOut);

  // 3) Fusível resistivo axial verde 2A ao lado do SSR + LED indicador vermelho
  const fuseBody = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 6.2, 8, 16), matGlossPlastic(0x16a34a));
  fuseBody.rotation.x = Math.PI / 2;
  fuseBody.position.set(6.0, topY + 2.6, 2.0);
  fuseBody.castShadow = true;
  group.add(fuseBody);
  for (const sz of [-4.2, 4.2]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.8, 10), matLeadMetal());
    leg.position.set(6.0, topY + 1.4, 2.0 + sz);
    group.add(leg);
  }

  const ledMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: closed ? 1.8 : 0.08 });
  const led = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.0), ledMat);
  led.position.set(-3.6, topY + 0.4, 0.0);
  group.add(led);

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    ledMat.emissiveIntensity = isClosed ? 1.8 : 0.08;
  };
  setClosed(closed);

  group.userData = {
    kind: "relay_ssr_1ch",
    package: "module_ssr_g3mb202p",
    closed: !!closed,
    label: "Módulo Relé SSR G3MB-202P (34×25 mm)",
    setClosed,
    pins: [
      { name: "DC+", x: -9.5, z: -5.08 },
      { name: "DC-", x: -9.5, z:  0.00 },
      { name: "CH1", x: -9.5, z:  5.08 },
      { name: "AC1", x: 11.8, z: -2.54 },
      { name: "AC2", x: 11.8, z:  2.54 }
    ]
  };
  return group;
}
