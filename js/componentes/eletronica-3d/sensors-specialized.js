/* =========================================================================
   SPICE Studio 3D — sensors-specialized.js
   Lote 5: Sensores Especializados (DHT22, RFID RC522, Célula de Carga 5kg +
   HX711, BME280, MPU-6050 GY-521, INA219, MQ-2 e Sonda DS18B20).
   (Three.js puro, 1 unidade = 1 mm, conferidos contra datasheets oficiais).
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";
import {
  PITCH,
  matLeadMetal,
  matGoldMetal,
  matCopper,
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

/** Cria uma placa PCB retangular com cantos arredondados (extrudida em Y = 0..h) */
function makeRoundedPcbGeo(w, d, h, r = 1.5) {
  const hw = w / 2, hd = d / 2;
  const rr = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hd);
  s.lineTo(hw - rr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rr);
  s.lineTo(hw, hd - rr);
  s.quadraticCurveTo(hw, hd, hw - rr, hd);
  s.lineTo(-hw + rr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rr);
  s.lineTo(-hw, -hd + rr);
  s.quadraticCurveTo(-hw, -hd, -hw + rr, -hd);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 8 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Furo de montagem metalizado (anel dourado + furo escuro) */
function addMountingHole(group, x, yCenter, z, pcbH, holeR, padR) {
  const goldMat = matGoldMetal();
  const holeMat = matHoleInterior();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(padR, padR, pcbH + 0.08, 20), goldMat);
  ring.position.set(x, yCenter, z);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(holeR, holeR, pcbH + 0.14, 18), holeMat);
  hole.position.set(x, yCenter, z);
  group.add(ring, hole);
}

/** Header macho reto 2.54 mm (ao longo de X ou Z, shroud abaixo da PCB, pinos descendo em -Y) */
function buildStraightHeader(count, { axis = "x", pinDown = 5.5, pinUp = 2.4, shroudColor = 0x161920 } = {}) {
  const g = new THREE.Group();
  const baseMat = matMattePlastic(shroudColor);
  const pinMat = matGoldMetal();
  const len = count * PITCH;
  const shroudGeo = axis === "z"
    ? new THREE.BoxGeometry(2.5, 2.5, len)
    : new THREE.BoxGeometry(len, 2.5, 2.5);
  const shroud = new THREE.Mesh(shroudGeo, baseMat);
  shroud.position.y = -1.25;
  g.add(shroud);

  const start = -((count - 1) * PITCH) / 2;
  const totalH = pinDown + pinUp;
  for (let i = 0; i < count; i++) {
    const pos = start + i * PITCH;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, totalH, 0.64), pinMat);
    if (axis === "z") pin.position.set(0, pinUp - totalH / 2, pos);
    else pin.position.set(pos, pinUp - totalH / 2, 0);
    g.add(pin);
  }
  return g;
}

/** Header macho 90° ao longo de Z, pinos saindo em dirX (-1 ou +1) */
function buildRightAngleHeaderZ(count, { dirX = 1, pinLen = 6.0, shroudColor = 0x161920 } = {}) {
  const g = new THREE.Group();
  const baseMat = matMattePlastic(shroudColor);
  const pinMat = matGoldMetal();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, count * PITCH), baseMat);
  base.position.set(dirX * 1.25, 1.25, 0);
  g.add(base);

  const startZ = -((count - 1) * PITCH) / 2;
  for (let i = 0; i < count; i++) {
    const pz = startZ + i * PITCH;
    const hPin = new THREE.Mesh(new THREE.BoxGeometry(pinLen, 0.64, 0.64), pinMat);
    hPin.position.set(dirX * (2.5 + pinLen / 2 - 0.8), 1.25, pz);
    const vPin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 2.4, 0.64), pinMat);
    vPin.position.set(0, 0.2, pz);
    g.add(hPin, vPin);
  }
  return g;
}

/** Resistor/capacitor SMD genérico (ex: 0603/0805) */
function addSmdChip(group, x, y, z, w = 1.6, h = 0.55, d = 0.85, bodyColor = 0x1e2026) {
  const leadMat = matLeadMetal();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h, d), matMattePlastic(bodyColor));
  body.position.set(x, y + h / 2, z);
  const capL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.04, d + 0.02), leadMat);
  capL.position.set(x - w * 0.39, y + h / 2, z);
  const capR = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h + 0.04, d + 0.02), leadMat);
  capR.position.set(x + w * 0.39, y + h / 2, z);
  group.add(body, capL, capR);
}

/* =========================================================================
   40. SENSOR DHT22 / AM2302 (15.1 × 25.1 × 7.7 mm, aba c/ furo Ø3.2 mm)
   ========================================================================= */
export function createDht223D() {
  const group = new THREE.Group();
  // Datasheet Aosong AM2302 / DHT22: largura 15.1 mm, corpo 20.0 mm + aba superior 5.1 mm = 25.1 mm, prof. 7.7 mm
  const w = 15.1, bodyH = 20.0, tabH = 5.1, d = 7.7;
  const baseY = 2.6;

  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f6f8,
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.18,
    clearcoatRoughness: 0.35
  });
  const innerPcbMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.72 });
  const sensorElemMat = new THREE.MeshStandardMaterial({ color: 0xb47b3a, metalness: 0.62, roughness: 0.38 });

  // 1) Carcaça traseira sólida + bloco interno escuro do elemento sensor capacitivo
  const backShell = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d * 0.56), whiteMat);
  backShell.position.set(0, baseY + bodyH / 2, -d * 0.22);
  backShell.castShadow = true;
  backShell.receiveShadow = true;
  group.add(backShell);

  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(w - 1.8, bodyH - 2.4, 0.8), innerPcbMat);
  innerCore.position.set(0, baseY + bodyH / 2, 0.45);
  const sensePad = new THREE.Mesh(new THREE.BoxGeometry(5.0, 6.2, 0.4), sensorElemMat);
  sensePad.position.set(0, baseY + bodyH * 0.54, 0.92);
  group.add(innerCore, sensePad);

  // 2) Moldura frontal e grade 4×5 vazada real (+Z)
  const frontZ = d * 0.28;
  const frontDepth = d * 0.44;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, frontDepth), whiteMat);
  topBar.position.set(0, baseY + bodyH - 0.9, frontZ);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, frontDepth), whiteMat);
  botBar.position.set(0, baseY + 1.6, frontZ);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, bodyH, frontDepth), whiteMat);
  leftBar.position.set(-w / 2 + 0.75, baseY + bodyH / 2, frontZ);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, bodyH, frontDepth), whiteMat);
  rightBar.position.set(w / 2 - 0.75, baseY + bodyH / 2, frontZ);
  group.add(topBar, botBar, leftBar, rightBar);

  // 3 barras verticais e 4 barras horizontais formando 4×5 janelas de ventilação
  for (let ix = -1; ix <= 1; ix++) {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, bodyH - 4.8, frontDepth), whiteMat);
    vBar.position.set(ix * 3.05, baseY + bodyH / 2 + 0.7, frontZ);
    group.add(vBar);
  }
  for (let iy = 0; iy < 4; iy++) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w - 2.6, 1.05, frontDepth), whiteMat);
    hBar.position.set(0, baseY + 6.2 + iy * 3.0, frontZ);
    group.add(hBar);
  }

  // 3) Aba superior chanfrada (5.1 mm) com furo de montagem passante Ø3.2 mm
  const tabShape = new THREE.Shape();
  tabShape.moveTo(-w / 2, 0);
  tabShape.lineTo(w / 2, 0);
  tabShape.lineTo(w / 2 - 2.8, tabH);
  tabShape.lineTo(-w / 2 + 2.8, tabH);
  tabShape.closePath();
  const holePath = new THREE.Path();
  holePath.absarc(0, tabH * 0.50, 1.6, 0, Math.PI * 2, true);
  tabShape.holes.push(holePath);
  const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: 3.2, bevelEnabled: false, curveSegments: 20 });
  const tabMesh = new THREE.Mesh(tabGeo, whiteMat);
  tabMesh.position.set(0, baseY + bodyH - 0.1, -d / 2);
  tabMesh.castShadow = true;
  group.add(tabMesh);

  // 4) 4 terminais retos em linha (passo 2.54 mm: VCC, DATA, NC, GND)
  const pinMat = matLeadMetal();
  const pinXs = [-1.5 * PITCH, -0.5 * PITCH, 0.5 * PITCH, 1.5 * PITCH];
  const pinNames = ["VCC", "DATA", "NC", "GND"];
  for (const px of pinXs) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.55, 7.6, 0.45), pinMat);
    pin.position.set(px, baseY - 3.6, 0);
    group.add(pin);
  }

  group.userData = {
    kind: "sensor_dht22",
    package: "am2302_dht22_4pin",
    label: "Sensor DHT22 / AM2302 (15.1×25.1×7.7 mm)",
    pins: pinNames.map((name, i) => ({ name, x: pinXs[i], z: 0 }))
  };
  return group;
}

/* =========================================================================
   41. LEITOR RFID RC522 (60.0 × 40.0 × 4.0 mm, 13.56 MHz SPI)
   ========================================================================= */
export function createRfidRC5223D() {
  const group = new THREE.Group();
  // Datasheet Módulo MFRC522: PCB azul 60.0 × 40.0 × 1.6 mm, bobina espiral PCB em +X, QFN-32 + cristal 27.12 MHz + 8 pinos em -X
  const pcbW = 60.0, pcbD = 40.0, pcbH = 1.6;

  // Textura de topo da PCB com bobina espiral 13.56 MHz e silkscreen branco
  const topTex = makeCanvasTex(600, 400, (ctx, w, h) => {
    ctx.fillStyle = "#0b5394";
    ctx.fillRect(0, 0, w, h);

    // 4 voltas concêntricas da bobina espiral PCB (lado direito x = 210..585)
    ctx.strokeStyle = "#1670b8";
    ctx.lineWidth = 7;
    for (let i = 0; i < 4; i++) {
      const pad = 16 + i * 14;
      ctx.strokeRect(205 + pad, pad, 380 - pad * 2, h - pad * 2);
    }

    // Ícone de ondas RFID no centro da antena
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 5;
    const cx = 395, cy = 200;
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
    for (let r = 24; r <= 104; r += 20) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.66, Math.PI * 1.34);
      ctx.stroke();
    }

    // Texto RFID-RC522
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.save();
    ctx.translate(532, 200);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("RFID-RC522", 0, 0);
    ctx.restore();

    // Linha divisória e legenda de pinos em -X
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "left";
    const labels = ["SDA", "SCK", "MOSI", "MISO", "IRQ", "GND", "RST", "3.3V"];
    labels.forEach((lbl, i) => {
      ctx.fillText(lbl, 42, 114 + i * 25.4);
    });
  });

  const sideMat = matPcbSubstrate(0x0b5394);
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.42, metalness: 0.10 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
  );
  pcb.position.set(0, pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M3 oficiais do módulo RC522 (2 no divisor da antena + 2 internos ao laço da antena)
  const holes = [
    [-11.5, -16.5],
    [-11.5,  16.5],
    [ 21.0, -11.0],
    [ 21.0,  11.0]
  ];
  for (const [hx, hz] of holes) {
    addMountingHole(group, hx, pcbH / 2, hz, pcbH, 1.55, 2.35);
  }

  // CI NXP MFRC522 HVQFN-32 (5.0 × 5.0 × 0.85 mm)
  const mfrc = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.85, 5.0), matEpoxyBlack());
  mfrc.position.set(-18.5, pcbH + 0.425, 0);
  group.add(mfrc);

  // Cristal 27.12 MHz HC-49S oval metálico (10.5 × 4.2 × 3.2 mm) no canto superior esquerdo
  const xtalMat = matAluminum();
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.2, 4.2), xtalMat);
  xtal.position.set(-22.0, pcbH + 1.6, -15.5);
  xtal.castShadow = true;
  group.add(xtal);

  // 6 capacitores/indutores SMD de casamento da antena + LED vermelho Power
  for (let i = 0; i < 6; i++) {
    addSmdChip(group, -6.5, pcbH, -7.5 + i * 3.0, 2.0, 0.65, 1.2, 0xb48a5a);
  }
  const ledPwr = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.6, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 })
  );
  ledPwr.position.set(-25.5, pcbH + 0.3, 15.8);
  group.add(ledPwr);

  // Header 8 pinos 90° na borda -X (SDA, SCK, MOSI, MISO, IRQ, GND, RST, 3.3V)
  const hdr = buildRightAngleHeaderZ(8, { dirX: -1, pinLen: 6.2 });
  hdr.position.set(-pcbW / 2 + 2.2, pcbH, 0);
  group.add(hdr);

  const pinNames = ["SDA", "SCK", "MOSI", "MISO", "IRQ", "GND", "RST", "3.3V"];
  group.userData = {
    kind: "sensor_rc522",
    package: "rfid_rc522_60x40",
    label: "Leitor RFID RC522 13.56 MHz (60×40 mm)",
    pins: pinNames.map((name, i) => ({ name, x: -pcbW / 2 - 4.0, z: (-3.5 + i) * PITCH }))
  };
  return group;
}

/* =========================================================================
   42. CÉLULA DE CARGA 5 kg + MÓDULO HX711 (Barra 80×12.7×12.7 + PCB 34×20 mm)
   ========================================================================= */
export function createLoadCell5kgHX7113D() {
  const group = new THREE.Group();
  // Barra de alumínio YZC-131 5kg: 80.0 × 12.7 × 12.7 mm com rasgo central "8", 2×M5 em -X (15 mm) e 2×M4 em +X (15 mm)
  const barW = 80.0, barH = 12.7, barD = 12.7;
  const aluMat = matAluminum();
  const darkMat = matHoleInterior();

  // Perfil lateral (plano XY) com o rasgo vazado em forma de "8" no centro
  const barShape = new THREE.Shape();
  barShape.moveTo(-barW / 2, 0);
  barShape.lineTo(barW / 2, 0);
  barShape.lineTo(barW / 2, barH);
  barShape.lineTo(-barW / 2, barH);
  barShape.closePath();

  // Dois círculos Ø7.8 mm em x = ±5.0 mm conectados por rasgo formando o "8"
  const fig8 = new THREE.Path();
  const rHole = 3.9;
  const cx = 4.8;
  fig8.absarc(-cx, barH / 2, rHole, Math.PI * 0.22, Math.PI * 1.78, false);
  fig8.absarc(cx, barH / 2, rHole, -Math.PI * 0.78, Math.PI * 0.78, false);
  fig8.closePath();
  barShape.holes.push(fig8);

  const barGeo = new THREE.ExtrudeGeometry(barShape, { depth: barD, bevelEnabled: false, curveSegments: 20 });
  barGeo.translate(0, 0, -barD / 2);
  const bar = new THREE.Mesh(barGeo, aluMat);
  bar.castShadow = true;
  bar.receiveShadow = true;
  group.add(bar);

  // 2 furos roscados M5 (lado fixo -X: x = -35 e -20 mm) e 2 furos M4 (lado carga +X: x = +20 e +35 mm)
  for (const [hx, r] of [[-35.0, 2.5], [-20.0, 2.5], [20.0, 2.0], [35.0, 2.0]]) {
    const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, barH + 0.14, 18), darkMat);
    hMesh.position.set(hx, barH / 2, 0);
    group.add(hMesh);
  }

  // Selante de silicone branco sobre os strain gauges no topo e base centrais
  const silMat = matGlossPlastic(0xf1f5f9);
  const silTop = new THREE.Mesh(new THREE.BoxGeometry(16.5, 1.0, barD + 0.2), silMat);
  silTop.position.set(0, barH + 0.45, 0);
  const silBot = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.7, barD + 0.2), silMat);
  silBot.position.set(0, 0.35, 0);
  group.add(silTop, silBot);

  // Módulo amplificador ADC 24 bits HX711 (PCB verde 34.0 × 20.0 × 1.6 mm) ao lado em +Z
  const hxZ = 22.0;
  const pcbW = 34.0, pcbD = 20.0, pcbH = 1.6;
  const hxPcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x15803d));
  hxPcb.position.set(0, pcbH / 2, hxZ);
  hxPcb.castShadow = true;
  hxPcb.receiveShadow = true;
  group.add(hxPcb);

  // 2 furos M3 na borda direita da placa HX711
  addMountingHole(group, 13.5, pcbH / 2, hxZ - 7.0, pcbH, 1.5, 2.3);
  addMountingHole(group, 13.5, pcbH / 2, hxZ + 7.0, pcbH, 1.5, 2.3);

  // CI HX711 SOP-16 (10.0 × 4.0 × 1.5 mm) + transistor Q2 + SMDs
  const hxIc = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.5, 4.0), matEpoxyBlack());
  hxIc.position.set(0, pcbH + 0.75, hxZ);
  group.add(hxIc);
  addSmdChip(group, -6.5, pcbH, hxZ - 6.0, 2.2, 0.9, 1.4, 0x181a20); // Q2
  addSmdChip(group, -6.5, pcbH, hxZ + 4.5, 1.8, 0.6, 1.0, 0xb48a5a);
  addSmdChip(group, 6.5, pcbH, hxZ + 4.5, 1.8, 0.6, 1.0, 0xb48a5a);

  // 6 pads de entrada (E+, E-, A-, A+, B-, B+) na borda -X da HX711
  const goldMat = matGoldMetal();
  for (let i = 0; i < 6; i++) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, pcbH + 0.08, 12), goldMat);
    pad.position.set(-pcbW / 2 + 2.2, pcbH / 2, hxZ + (-2.5 + i) * PITCH);
    group.add(pad);
  }

  // Header 4 pinos 90° na borda +X da HX711 (GND, DT, SCK, VCC)
  const hdr = buildRightAngleHeaderZ(4, { dirX: 1, pinLen: 6.0 });
  hdr.position.set(pcbW / 2 - 2.0, pcbH, hxZ);
  group.add(hdr);

  // 4 fios coloridos (E+ Vermelho, E- Preto, A- Branco, A+ Verde) ligando a barra à HX711
  const wireDefs = [
    { color: 0xdc2626, idx: 0, dx: -1.5 },
    { color: 0x18181b, idx: 1, dx: -0.5 },
    { color: 0xf8fafc, idx: 2, dx:  0.5 },
    { color: 0x16a34a, idx: 3, dx:  1.5 }
  ];
  for (const w of wireDefs) {
    const pz = hxZ + (-2.5 + w.idx) * PITCH;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(w.dx, 6.0, barD / 2),
      new THREE.Vector3(w.dx - 7.0, 4.5, 11.5),
      new THREE.Vector3(-pcbW / 2 - 1.5, 2.8, pz),
      new THREE.Vector3(-pcbW / 2 + 2.2, pcbH + 0.2, pz)
    ]);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.38, 8, false), matMattePlastic(w.color));
    group.add(wire);
  }

  const pinNames = ["GND", "DT", "SCK", "VCC"];
  group.userData = {
    kind: "loadcell_5kg_hx711",
    package: "loadcell_5kg_yzc131_hx711",
    label: "Célula de Carga 5 kg + HX711",
    pins: pinNames.map((name, i) => ({ name, x: pcbW / 2 + 4.0, z: hxZ + (-1.5 + i) * PITCH }))
  };
  return group;
}

/* =========================================================================
   43. SENSOR BAROMÉTRICO BME280 / BMP280 (15.5 × 11.5 × 2.8 mm, PCB Roxa)
   ========================================================================= */
export function createBme2803D() {
  const group = new THREE.Group();
  // Datasheet Bosch BME280 + placa roxa GY-BME280: 15.5 (Z) × 11.5 (X) × 1.6 mm, 2 furos M3 em +X, 6 pinos 2.54 mm em -X
  const pcbW = 11.5, pcbD = 15.5, pcbH = 1.6;
  const baseY = 2.5;

  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x6b21a8));
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 2 furos M3 metalizados na borda direita (+X)
  addMountingHole(group, 3.0, baseY + pcbH / 2, -4.6, pcbH, 1.5, 2.25);
  addMountingHole(group, 3.0, baseY + pcbH / 2,  4.6, pcbH, 1.5, 2.25);

  // Cápsula metálica Bosch BME280 LGA-8 (2.5 × 2.5 × 0.93 mm) com orifício barométrico
  const cap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.93, 2.5), matAluminum());
  cap.position.set(1.6, baseY + pcbH + 0.465, 0);
  cap.castShadow = true;
  const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.15, 12), matHoleInterior());
  vent.position.set(2.15, baseY + pcbH + 0.93, -0.55);
  group.add(cap, vent);

  // 4 resistores pull-up SMD + 2 capacitores de desacoplamento
  for (let i = 0; i < 4; i++) {
    addSmdChip(group, -1.2, baseY + pcbH, -3.6 + i * 2.4, 1.6, 0.5, 0.85);
  }
  addSmdChip(group, 4.3, baseY + pcbH, 0, 0.9, 0.55, 1.6, 0xb48a5a);

  // Header reto 6 pinos (VCC, GND, SCL, SDA, CSB, SDO) em -X
  const hdr = buildStraightHeader(6, { axis: "z", pinDown: 5.0, pinUp: pcbH + 0.7 });
  hdr.position.set(-pcbW / 2 + 1.6, baseY, 0);
  group.add(hdr);

  const pinNames = ["VCC", "GND", "SCL", "SDA", "CSB", "SDO"];
  group.userData = {
    kind: "sensor_bme280",
    package: "gy_bme280_15x11",
    label: "Sensor Barométrico BME280 (15.5×11.5 mm)",
    pins: pinNames.map((name, i) => ({ name, x: -pcbW / 2 + 1.6, z: (-2.5 + i) * PITCH }))
  };
  return group;
}

/* =========================================================================
   44. IMU 6 EIXOS MPU-6050 / GY-521 (20.5 × 15.8 × 3.2 mm, PCB Azul)
   ========================================================================= */
export function createMpu60503D() {
  const group = new THREE.Group();
  // Datasheet GY-521 MPU-6050: PCB azul 20.5 × 15.8 × 1.6 mm, 2× M3 espaçados 15.5 mm, header 8 pinos 2.54 mm
  const pcbW = 20.5, pcbD = 15.8, pcbH = 1.6;
  const baseY = 2.5;

  // Textura de topo com setas de eixos X/Y e legenda GY-521 / MPU-6050
  const topTex = makeCanvasTex(410, 316, (ctx, w, h) => {
    ctx.fillStyle = "#0d5296";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MPU-6050", w / 2, h - 18);

    // Setas de orientação dos eixos X e Y no canto inferior esquerdo
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(46, 224);
    ctx.lineTo(86, 224); // +X
    ctx.moveTo(46, 224);
    ctx.lineTo(46, 184); // +Y
    ctx.stroke();
    ctx.font = "bold 16px monospace";
    ctx.fillText("X", 96, 230);
    ctx.fillText("Y", 46, 174);

    // Rótulos dos 8 pinos no topo (-Z)
    ctx.font = "bold 12px monospace";
    const lbls = ["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"];
    lbls.forEach((l, i) => {
      ctx.save();
      ctx.translate(28 + i * 50.8, 56);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(l, 0, 0);
      ctx.restore();
    });
  });

  const sideMat = matPcbSubstrate(0x0d5296);
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.42, metalness: 0.10 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
  );
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 2 furos M3 na borda inferior (+Z) espaçados em 15.5 mm
  addMountingHole(group, -7.75, baseY + pcbH / 2, 5.2, pcbH, 1.5, 2.25);
  addMountingHole(group,  7.75, baseY + pcbH / 2, 5.2, pcbH, 1.5, 2.25);

  // CI InvenSense MPU-6050 QFN-24 (4.0 × 4.0 × 0.9 mm) no centro
  const imu = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.9, 4.0), matEpoxyBlack());
  imu.position.set(0, baseY + pcbH + 0.45, 0.2);
  group.add(imu);

  // Capacitor de tântalo amarelo (3.2 × 1.6 × 1.6 mm) + regulador LDO SOT-23-5 + LED verde Power
  const tant = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.5, 1.6), matGlossPlastic(0xf59e0b));
  tant.position.set(0, baseY + pcbH + 0.75, 5.0);
  const ldo = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.1, 1.6), matEpoxyBlack());
  ldo.position.set(-7.5, baseY + pcbH + 0.55, 0.2);
  const led = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.6, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.85 })
  );
  led.position.set(7.2, baseY + pcbH + 0.3, -1.2);
  group.add(tant, ldo, led);

  // SMDs auxiliares
  addSmdChip(group, -4.2, baseY + pcbH, 0.2, 1.5, 0.5, 0.8, 0xb48a5a);
  addSmdChip(group,  4.2, baseY + pcbH, 0.2, 1.5, 0.5, 0.8, 0xb48a5a);

  // Header reto 8 pinos ao longo de X na borda -Z
  const hdr = buildStraightHeader(8, { axis: "x", pinDown: 5.0, pinUp: pcbH + 0.7 });
  hdr.position.set(0, baseY, -pcbD / 2 + 1.6);
  group.add(hdr);

  const pinNames = ["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"];
  group.userData = {
    kind: "sensor_mpu6050",
    package: "gy_521_mpu6050",
    label: "IMU 6 Eixos MPU-6050 GY-521 (20.5×15.8 mm)",
    pins: pinNames.map((name, i) => ({ name, x: (-3.5 + i) * PITCH, z: -pcbD / 2 + 1.6 }))
  };
  return group;
}

/* =========================================================================
   45. SENSOR DE CORRENTE INA219 I2C (25.5 × 22.3 × 12.0 mm, Shunt R100)
   ========================================================================= */
export function createIna2193D() {
  const group = new THREE.Group();
  // Datasheet CJMCU-219 / GY-INA219: PCB azul 25.5 × 22.3 × 1.6 mm, 4× M3 (20.0 × 17.0 mm), borne KRE 2 vias + R100 + SOIC-8
  const pcbW = 25.5, pcbD = 22.3, pcbH = 1.6;
  const baseY = 2.5;

  const pcbGeo = makeRoundedPcbGeo(pcbW, pcbD, pcbH, 1.8);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0b5394));
  pcb.position.y = baseY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos de montagem nos cantos (20.0 × 17.0 mm, Ø2.8 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 10.0, baseY + pcbH / 2, sz * 8.5, pcbH, 1.4, 2.2);
    }
  }

  // Borne KRE 2 vias verde (10.16 × 7.6 × 10.0 mm) na borda -Z para Vin- / Vin+
  const kreW = 10.2, kreH = 10.0, kreD = 7.6;
  const kreBody = new THREE.Mesh(new THREE.BoxGeometry(kreW, kreH, kreD), matGlossPlastic(0x16a34a));
  kreBody.position.set(0, baseY + pcbH + kreH / 2, -pcbD / 2 + kreD / 2 + 0.4);
  kreBody.castShadow = true;
  group.add(kreBody);

  const screwMat = matAluminum();
  const darkMat = matHoleInterior();
  for (const sx of [-2.54, 2.54]) {
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.6, 16), screwMat);
    screw.position.set(sx, baseY + pcbH + kreH + 0.1, -pcbD / 2 + kreD / 2 + 0.4);
    const wireHole = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.8, 0.5), darkMat);
    wireHole.position.set(sx, baseY + pcbH + 3.4, -pcbD / 2 + 0.3);
    group.add(screw, wireHole);
  }

  // Resistor Shunt SMD 2512 "R100" (6.4 × 3.2 × 0.85 mm) com serigrafia nítida
  const shuntTex = makeCanvasTex(192, 96, (ctx, w, h) => {
    ctx.fillStyle = "#1f242d";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(0, 0, 26, h);
    ctx.fillRect(w - 26, 0, 26, h);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("R100", w / 2, h / 2 + 2);
  });
  const shuntSide = matLeadMetal();
  const shuntTop = new THREE.MeshStandardMaterial({ map: shuntTex, roughness: 0.45, metalness: 0.2 });
  const shunt = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 0.85, 3.2),
    [shuntSide, shuntSide, shuntTop, shuntSide, shuntSide, shuntSide]
  );
  shunt.position.set(0, baseY + pcbH + 0.425, -0.8);
  group.add(shunt);

  // CI TI INA219 SOIC-8 (4.9 × 3.9 × 1.5 mm)
  const ic = new THREE.Mesh(new THREE.BoxGeometry(4.9, 1.5, 3.9), matEpoxyBlack());
  ic.position.set(0, baseY + pcbH + 0.75, 4.2);
  group.add(ic);

  // Resistores pull-up e jumpers de endereço I2C (A0, A1)
  addSmdChip(group, -5.8, baseY + pcbH, 4.2, 1.6, 0.55, 0.85);
  addSmdChip(group,  5.8, baseY + pcbH, 3.4, 1.6, 0.55, 0.85);
  addSmdChip(group,  5.8, baseY + pcbH, 5.2, 1.6, 0.55, 0.85);

  // Header reto 6 pinos (VCC, GND, SCL, SDA, Vin-, Vin+) na borda +Z
  const hdr = buildStraightHeader(6, { axis: "x", pinDown: 5.0, pinUp: pcbH + 0.7 });
  hdr.position.set(0, baseY, pcbD / 2 - 2.0);
  group.add(hdr);

  const pinNames = ["VCC", "GND", "SCL", "SDA", "Vin-", "Vin+"];
  group.userData = {
    kind: "sensor_ina219",
    package: "module_ina219_25x22",
    label: "Sensor de Corrente INA219 I2C (25.5×22.3 mm)",
    pins: pinNames.map((name, i) => ({ name, x: (-2.5 + i) * PITCH, z: pcbD / 2 - 2.0 }))
  };
  return group;
}

/* =========================================================================
   46. SENSOR DE GÁS MQ-2 / MQ-135 (PCB 32×20 mm + Cápsula Ø19×16.5 mm)
   ========================================================================= */
export function createGasSensorMQ23D({ level = 0 } = {}) {
  const group = new THREE.Group();
  // Datasheet FC-22 / MQ-2: PCB azul 32.0 × 20.0 × 1.6 mm, 4× M2.5 (27.0 × 15.0 mm), cápsula Ø19.0 × 16.5 mm, altura total ~22.6 mm
  const pcbW = 32.0, pcbD = 20.0, pcbH = 1.6;
  const pcbBaseY = 4.5; // espaço inferior para trimpot azul + LM393 (montagem real FC-22)

  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x0b5394));
  pcb.position.set(0, pcbBaseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos de montagem (27.0 × 15.0 mm, Ø2.4 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 13.5, pcbBaseY + pcbH / 2, sz * 7.5, pcbH, 1.2, 1.9);
    }
  }

  // Cápsula cilíndrica MQ-2 no topo (+Y), deslocada para -X (x = -4.2)
  const capX = -4.2;
  const capBaseY = pcbBaseY + pcbH;

  // Base baquelite escura + colar metálico inferior Ø19.0 × 4.8 mm com etiqueta "MQ-2"
  const bakelite = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.4, 1.4, 28), matMattePlastic(0x2a1f1b));
  bakelite.position.set(capX, capBaseY + 0.7, 0);
  const collarTex = makeCanvasTex(384, 96, (ctx, w, h) => {
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MQ-2", w * 0.25, h / 2);
    ctx.fillText("MQ-2", w * 0.75, h / 2);
  });
  const collarMat = new THREE.MeshStandardMaterial({ map: collarTex, metalness: 0.78, roughness: 0.28 });
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 4.6, 28), collarMat);
  collar.position.set(capX, capBaseY + 1.4 + 2.3, 0);
  collar.castShadow = true;
  group.add(bakelite, collar);

  // Tela metálica dupla inoxidável (Ø16.6 -> Ø14.2 mm, altura 10.5 mm) com textura de malha fina
  const meshTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = 2;
    for (let i = 0; i < w; i += 8) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  });
  meshTex.wrapS = THREE.RepeatWrapping;
  meshTex.wrapT = THREE.RepeatWrapping;
  meshTex.repeat.set(3, 2);
  const meshMat = new THREE.MeshStandardMaterial({ map: meshTex, metalness: 0.72, roughness: 0.42 });
  const meshCyl = new THREE.Mesh(new THREE.CylinderGeometry(7.1, 8.3, 10.5, 28), meshMat);
  meshCyl.position.set(capX, capBaseY + 6.0 + 5.25, 0);
  meshCyl.castShadow = true;
  const meshTop = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.1, 0.5, 24), matAluminum());
  meshTop.position.set(capX, capBaseY + 16.5, 0);
  group.add(meshCyl, meshTop);

  // Face inferior (-Y): trimpot azul 6.5×6.5×4.5 mm + LM393 SOIC-8 + LEDs Power (verde) e DO (vermelho)
  const potBody = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.5, 6.5), matGlossPlastic(0x2563eb));
  potBody.position.set(5.5, pcbBaseY - 2.25, -4.2);
  const potCross = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.3, 16), matGlossPlastic(0xf8fafc));
  potCross.position.set(5.5, pcbBaseY - 4.45, -4.2);
  const lm393 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.5, 4.0), matEpoxyBlack());
  lm393.position.set(5.5, pcbBaseY - 0.75, 4.2);

  const pwrLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.85 });
  const doLedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: level > 0.5 ? 1.1 : 0.08 });
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.9), pwrLedMat);
  pwrLed.position.set(-1.0, pcbBaseY - 0.3, -7.2);
  const doLed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.9), doLedMat);
  doLed.position.set(-1.0, pcbBaseY - 0.3, 7.2);
  group.add(potBody, potCross, lm393, pwrLed, doLed);

  // Header 4 pinos 90° montado na face inferior da borda +X (VCC, GND, DO, AO)
  const hdr = buildRightAngleHeaderZ(4, { dirX: 1, pinLen: 6.2 });
  hdr.scale.y = -1;
  hdr.position.set(pcbW / 2 - 2.0, pcbBaseY, 0);
  group.add(hdr);

  const pinNames = ["VCC", "GND", "DO", "AO"];
  group.userData = {
    kind: "sensor_mq2",
    package: "module_mq2_32x20",
    label: "Sensor de Gás MQ-2 (32×20 mm, Cápsula Ø19)",
    pins: pinNames.map((name, i) => ({ name, x: pcbW / 2 + 4.0, z: (-1.5 + i) * PITCH })),
    setLevel(v) {
      const n = Math.max(0, Math.min(1, Number(v) || 0));
      doLedMat.emissiveIntensity = n > 0.35 ? 0.4 + n * 1.1 : 0.08;
    }
  };
  return group;
}

/* =========================================================================
   47. SONDA DE TEMPERATURA DS18B20 À PROVA D'ÁGUA (Tubo Inox Ø6×50 mm)
   ========================================================================= */
export function createDs18b20Probe3D() {
  const group = new THREE.Group();
  // Datasheet DS18B20 Waterproof Probe: tubo inox 304 Ø6.0 × 50.0 mm, termoretrátil 18 mm, cabo Ø4 mm + 3 fios (VCC, DATA, GND)
  const tubeR = 3.0, tubeLen = 50.0;
  const centerY = tubeR; // repousa exatamente sobre y = 0

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.88, roughness: 0.22 });
  const grooveMat = matDarkIron();
  const sleeveMat = matMattePlastic(0x161920);

  // Tubo cilíndrico de aço inox (47 mm cilíndrico + ponta hemisférica 3 mm em -X = 50 mm totais)
  const cylLen = tubeLen - tubeR;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(tubeR, tubeR, cylLen, 24), steelMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.set(-tubeLen / 2 + tubeR + cylLen / 2, centerY, 0);
  tube.castShadow = true;
  tube.receiveShadow = true;

  const tip = new THREE.Mesh(new THREE.SphereGeometry(tubeR, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), steelMat);
  tip.rotation.z = Math.PI / 2;
  tip.position.set(-tubeLen / 2 + tubeR, centerY, 0);
  tip.castShadow = true;

  // Vinco de crimpagem anelar próximo à traseira (+X)
  const crimp = new THREE.Mesh(new THREE.TorusGeometry(tubeR - 0.08, 0.18, 8, 24), grooveMat);
  crimp.rotation.y = Math.PI / 2;
  crimp.position.set(tubeLen / 2 - 4.0, centerY, 0);
  group.add(tube, tip, crimp);

  // Luva termo-retrátil preta de vedação (Ø6.4 -> Ø4.4 mm, 18 mm)
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 18.0, 20), sleeveMat);
  boot.rotation.z = -Math.PI / 2;
  boot.position.set(tubeLen / 2 + 8.0, centerY, 0);
  boot.castShadow = true;
  group.add(boot);

  // Cabo PVC preto Ø4.0 mm saindo suavemente em curva + 3 fios decappados (Vermelho VCC, Amarelo DATA, Preto GND)
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(tubeLen / 2 + 16.5, centerY, 0),
    new THREE.Vector3(tubeLen / 2 + 30.0, centerY, 1.5),
    new THREE.Vector3(tubeLen / 2 + 44.0, centerY - 0.5, 4.5)
  ]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 16, 2.0, 12, false), sleeveMat);
  cable.castShadow = true;
  group.add(cable);

  const leadDefs = [
    { name: "VCC",  color: 0xdc2626, dz: -2.2 },
    { name: "DATA", color: 0xeab308, dz:  0.0 },
    { name: "GND",  color: 0x18181b, dz:  2.2 }
  ];
  const tipMat = matLeadMetal();
  const pins = [];
  for (const l of leadDefs) {
    const startX = tubeLen / 2 + 43.5;
    const endX = startX + 14.0;
    const lCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(startX, centerY - 0.5, 4.5),
      new THREE.Vector3(startX + 7.0, centerY - 0.8, 4.5 + l.dz * 0.7),
      new THREE.Vector3(endX, centerY - 1.0, 4.5 + l.dz)
    ]);
    const ins = new THREE.Mesh(new THREE.TubeGeometry(lCurve, 10, 0.52, 8, false), matMattePlastic(l.color));
    const bare = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 4.5, 8), tipMat);
    bare.rotation.z = Math.PI / 2;
    bare.position.set(endX + 2.2, centerY - 1.0, 4.5 + l.dz);
    group.add(ins, bare);
    pins.push({ name: l.name, x: endX + 4.4, z: 4.5 + l.dz });
  }

  group.userData = {
    kind: "sensor_ds18b20",
    package: "ds18b20_probe_6x50",
    label: "Sonda Temperatura DS18B20 Inox (Ø6×50 mm)",
    pins
  };
  return group;
}
