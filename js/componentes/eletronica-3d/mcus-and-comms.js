/* =========================================================================
   SPICE Studio 3D — mcus-and-comms.js
   Lote 4: Placas Microcontroladoras & Módulos de Comunicação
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
  matPcbSubstrate,
  buildDrilledPcb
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

/** Conector Micro-USB metálico (largura 7.5 mm, prof. 5.5 mm, altura 2.6 mm) voltado em dirX (-1 ou +1) */
function buildMicroUsbPort(dirX = -1) {
  const g = new THREE.Group();
  const metalMat = matAluminum();
  const darkMat = matHoleInterior();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.6, 7.5), metalMat);
  shell.position.y = 1.3;
  shell.castShadow = true;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 6.2), darkMat);
  mouth.position.set(dirX * 2.55, 1.3, 0);
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 4.4), matMattePlastic(0x181b22));
  tongue.position.set(dirX * 1.4, 1.15, 0);
  g.add(shell, mouth, tongue);
  return g;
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

/** Barra fêmea 2.54 mm vertical (Arduino Mega, altura 8.5 mm) */
function buildFemaleHeader(cols, rows = 1, axis = "x") {
  const g = new THREE.Group();
  const h = 8.5;
  const wX = axis === "x" ? cols * PITCH : rows * PITCH;
  const wZ = axis === "x" ? rows * PITCH : cols * PITCH;
  const body = new THREE.Mesh(new THREE.BoxGeometry(wX, h, wZ), matMattePlastic(0x161920));
  body.position.y = h / 2;
  body.castShadow = true;
  g.add(body);
  const holeMat = matHoleInterior();
  const startC = -((cols - 1) * PITCH) / 2;
  const startR = -((rows - 1) * PITCH) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 1.1), holeMat);
      if (axis === "x") hole.position.set(startC + c * PITCH, h - 0.1, startR + r * PITCH);
      else hole.position.set(startR + r * PITCH, h - 0.1, startC + c * PITCH);
      g.add(hole);
    }
  }
  return g;
}

/** Gaiola metálica MicroSD push-pop (15.0 × 14.5 × 1.9 mm, fenda voltada para dirX = -1) */
function buildMicroSdCage(dirX = -1) {
  const g = new THREE.Group();
  const w = 15.0, h = 1.9, d = 14.5;
  const metalMat = matAluminum();
  const darkMat = matHoleInterior();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metalMat);
  shell.position.y = h / 2;
  shell.castShadow = true;
  g.add(shell);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 12.6), darkMat);
  slot.position.set(dirX * (w / 2 + 0.05), h / 2, 0);
  g.add(slot);
  return g;
}

/* =========================================================================
   31. RASPBERRY PI PICO / PICO W (51.0 × 21.0 × 3.9 mm)
   ========================================================================= */
export function createRaspberryPiPico3D({ wifi = false } = {}) {
  const group = new THREE.Group();
  // Datasheet Raspberry Pi Pico / Pico W: PCB verde 51.0 × 21.0 × 1.2 mm, 4× M2 em 47.0 × 11.4 mm,
  // 2×20 pinos castelados dourados (17.78 mm entre fileiras), 3 furos SWD DEBUG vazados.
  const pcbW = 51.0, pcbD = 21.0, pcbH = 1.2;
  const baseY = 5.8; // folga para os 40 pinos machos abaixo da PCB
  const topY = baseY + pcbH;
  const surfY = topY + 0.02;

  const goldMat = matGoldMetal();
  const darkMat = matEpoxyBlack();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.22 });
  const solderMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 });
  const holeMat = matHoleInterior();
  const whitePlastMat = matMattePlastic(0xf8fafc);
  const ferriteMat = matDarkIron();
  const crystalLidMat = new THREE.MeshStandardMaterial({ color: 0xd4c39a, metalness: 0.72, roughness: 0.30 });
  const crystalBaseMat = matMattePlastic(0x9ca3af);

  // Textura da PCB verde vibrante Raspberry Pi + serigrafia + pads castelados + antena triangular (Pico W)
  const pcbTex = makeCanvasTex(1024, 420, (ctx, w, h) => {
    const sx = (mmX) => ((mmX + pcbW / 2) / pcbW) * w;
    const sz = (mmZ) => ((mmZ + pcbD / 2) / pcbD) * h;

    // Máscara de solda verde clássica Raspberry Pi
    ctx.fillStyle = "#0e8a43";
    ctx.fillRect(0, 0, w, h);

    // Planos de cobre / ground pours mais claros sob a máscara
    ctx.fillStyle = "rgba(38, 185, 96, 0.30)";
    ctx.fillRect(sx(-24.2), sz(-7.5), sx(17.5) - sx(-24.2), sz(7.5) - sz(-7.5));

    // Trilhas finas características convergindo para o RP2040
    ctx.strokeStyle = "rgba(52, 211, 115, 0.36)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const px = (-7.5 + i * 1.15);
      ctx.moveTo(sx(px), sz(-7.8));
      ctx.lineTo(sx(-1.6 + (i - 5.5) * 0.55), sz(-3.6));
      ctx.moveTo(sx(px), sz(7.8));
      ctx.lineTo(sx(-1.6 + (i - 5.5) * 0.55), sz(3.6));
    }
    ctx.stroke();

    // Pads castelados dourados ENIG ao longo das duas bordas ±Z (2×20 pinos)
    ctx.fillStyle = "#dfb23c";
    for (let i = 0; i < 20; i++) {
      const px = (-9.5 + i) * PITCH;
      // Borda -Z
      ctx.fillRect(sx(px - 0.78), sz(-pcbD / 2), sx(px + 0.78) - sx(px - 0.78), sz(-7.9) - sz(-pcbD / 2));
      ctx.beginPath();
      ctx.arc(sx(px), sz(-8.89), (0.88 / pcbW) * w, 0, Math.PI * 2);
      ctx.fill();
      // Borda +Z
      ctx.fillRect(sx(px - 0.78), sz(7.9), sx(px + 0.78) - sx(px - 0.78), sz(pcbD / 2) - sz(7.9));
      ctx.beginPath();
      ctx.arc(sx(px), sz(8.89), (0.88 / pcbW) * w, 0, Math.PI * 2);
      ctx.fill();
    }

    // Se Pico W: antena triangular PCB sob máscara verde na extremidade +X + moldura da blindagem RF
    if (wifi) {
      // Zona limpa da antena (verde escuro translúcido FR4)
      ctx.fillStyle = "#0b6e35";
      ctx.fillRect(sx(18.0), sz(-7.2), sx(24.6) - sx(18.0), sz(7.2) - sz(-7.2));
      // Traço triangular / cunha da antena PCB sob a máscara
      ctx.strokeStyle = "rgba(86, 224, 138, 0.55)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx(18.2), sz(-5.6));
      ctx.lineTo(sx(23.8), sz(0));
      ctx.lineTo(sx(18.2), sz(5.6));
      ctx.stroke();

      // Moldura branca da blindagem RF CYW43439
      ctx.strokeStyle = "rgba(248, 250, 252, 0.85)";
      ctx.lineWidth = 2.4;
      ctx.strokeRect(sx(6.6), sz(-5.6), sx(17.8) - sx(6.6), sz(5.6) - sz(-5.6));

      // Moldura branca dos 3 pads DEBUG entre RP2040 e blindagem RF
      ctx.strokeRect(sx(3.4), sz(-1.1), sx(5.8) - sx(3.4), sz(6.2) - sz(-1.1));
    }

    // Serigrafia branca nítida
    ctx.fillStyle = "#f8fafc";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    // Numeração de referência dos pinos nos cantos
    ctx.font = "bold 14px monospace";
    ctx.fillText("1", sx(-24.2), sz(-7.6));
    ctx.fillText("2", sx(-21.6), sz(-7.6));
    ctx.fillText("39", sx(-21.6), sz(7.6));

    // USB, LED e BOOTSEL
    ctx.font = "bold 15px monospace";
    ctx.fillText("USB", sx(-19.5), sz(0));
    ctx.fillText("LED", sx(-20.0), sz(-6.2));
    ctx.fillText("BOOTSEL", sx(-14.2), sz(-6.2));

    // Texto principal ao longo da borda -Z (como na foto oficial)
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(wifi ? "Raspberry Pi Pico W © 2022" : "Raspberry Pi Pico © 2020", sx(-9.5), sz(-6.4));

    // Rótulo DEBUG
    ctx.font = "bold 14px monospace";
    ctx.textAlign = "center";
    if (wifi) {
      ctx.save();
      ctx.translate(sx(2.5), sz(2.5));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("DEBUG", 0, 0);
      ctx.restore();

      // Códigos FCC/IC perto da antena
      ctx.font = "bold 12px monospace";
      ctx.fillText("FCC:2ABCB-PICOW", sx(21.2), sz(-1.4));
      ctx.fillText("IC:20953-PICOW", sx(21.2), sz(1.6));
    } else {
      ctx.save();
      ctx.translate(sx(21.6), sz(0));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("DEBUG", 0, 0);
      ctx.restore();
    }
  });

  // Furos reais vazados: 4× M2 nos cantos + 3× SWD DEBUG
  const debugHoles = wifi
    ? [
        [4.6, 0.0, 0.50, 0.92],
        [4.6, 2.54, 0.50, 0.92],
        [4.6, 5.08, 0.50, 0.92]
      ]
    : [
        [23.5, -PITCH, 0.50, 0.92],
        [23.5, 0.0, 0.50, 0.92],
        [23.5, PITCH, 0.50, 0.92]
      ];

  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, color: 0x0e8a43, topTex: pcbTex, ringMat: goldMat,
    holes: [
      [-23.5, -5.7, 1.05, 1.85], [23.5, -5.7, 1.05, 1.85],
      [-23.5,  5.7, 1.05, 1.85], [23.5,  5.7, 1.05, 1.85],
      ...debugHoles
    ]
  });
  group.add(pcb);

  // 1) Porta Micro-USB metálica vazada na borda -X (com cavidade, lingueta dourada e 5 pinos SMD)
  const usbW = 5.4, usbH = 2.55, usbD = 7.6, uT = 0.30;
  const usbX = -pcbW / 2 + usbW / 2 - 1.1;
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
  usbBack.position.set(usbX + usbW / 2 - uT / 2, surfY + usbH / 2, 0);
  const usbCav = new THREE.Mesh(new THREE.BoxGeometry(usbW - 0.8, uSideH - 0.12, usbD - 2 * uT - 0.12), holeMat);
  usbCav.position.set(usbX + 0.1, surfY + usbH / 2, 0);
  const usbTongue = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.40, 4.4), darkMat);
  usbTongue.position.set(usbX - 0.45, surfY + usbH / 2 + 0.10, 0);
  group.add(usbFloor, usbRoof, usbSideL, usbSideR, usbBack, usbCav, usbTongue);

  for (const sz of [-1.7, 1.7]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.82), holeMat);
    slot.position.set(usbX - 0.75, surfY + usbH + 0.02, sz);
    group.add(slot);
  }
  for (let i = 0; i < 5; i++) {
    const cz = (i - 2) * 0.65;
    const goldPin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.24), goldMat);
    goldPin.position.set(usbX - 0.7, surfY + usbH / 2 + 0.32, cz);
    const rearPin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.20, 0.28), solderMat);
    rearPin.position.set(usbX + usbW / 2 + 0.42, surfY + 0.10, cz);
    group.add(goldPin, rearPin);
  }

  // 2) Botão branco BOOTSEL com corpo branco/metálico e atuador arredondado branco
  const bX = -14.2, bZ = -2.2;
  const bootselBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 3.4), whitePlastMat);
  bootselBody.position.set(bX, surfY + 0.48, bZ);
  bootselBody.castShadow = true;
  const bootselPlate = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.20, 3.5), steelMat);
  bootselPlate.position.set(bX, surfY + 1.05, bZ);
  const bootselCap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.72, 18), whitePlastMat);
  bootselCap.position.set(bX, surfY + 1.48, bZ);
  group.add(bootselBody, bootselPlate, bootselCap);
  for (const [dx, dz] of [[-1.6, -1.9], [1.6, -1.9], [-1.6, 1.9], [1.6, 1.9]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.55), solderMat);
    leg.position.set(bX + dx, surfY + 0.11, bZ + dz);
    group.add(leg);
  }

  // 3) LED verde SMD 0603 próximo à porta USB
  const ledX = -19.8, ledZ = -4.2;
  const ledBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.9), whitePlastMat);
  ledBase.position.set(ledX, surfY + 0.13, ledZ);
  const ledLens = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.36, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.1 })
  );
  ledLens.position.set(ledX, surfY + 0.42, ledZ);
  group.add(ledBase, ledLens);

  // 4) Seção de energia (Regulador Buck-Boost RT6150B, Indutor blindado, Diodo Schottky e Flash QSPI)
  const regIc = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.85, 3.2), darkMat);
  regIc.position.set(-14.0, surfY + 0.43, 2.5);
  const ind = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.35, 3.0), ferriteMat);
  ind.position.set(-14.2, surfY + 0.68, 5.8);
  ind.castShadow = true;
  const diode = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 1.4), darkMat);
  diode.position.set(-19.2, surfY + 0.43, 4.4);
  const flash = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.85, 2.6), darkMat);
  flash.position.set(-8.6, surfY + 0.43, -2.2);
  group.add(regIc, ind, diode, flash);

  // 5) Microcontrolador RP2040 (QFN-56, 7.0 × 7.0 × 0.9 mm) com gravação a laser da framboesa e 56 pads perimetrais
  const rpX = -1.6;
  const rpTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#181b22";
    ctx.fillRect(0, 0, w, h);
    // Ponto de pino 1
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.arc(34, 34, 8, 0, Math.PI * 2);
    ctx.fill();
    // Ícone estilizado Raspberry Pi gravado a laser
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 4;
    // Folhas superiores
    ctx.beginPath();
    ctx.ellipse(w * 0.43, h * 0.25, 18, 10, -0.4, 0, Math.PI * 2);
    ctx.ellipse(w * 0.57, h * 0.25, 18, 10, 0.4, 0, Math.PI * 2);
    ctx.stroke();
    // Corpo da framboesa (círculos agrupados)
    const berries = [
      [0.50, 0.40], [0.40, 0.45], [0.60, 0.45],
      [0.45, 0.54], [0.55, 0.54], [0.50, 0.62]
    ];
    for (const [bx, by] of berries) {
      ctx.beginPath();
      ctx.arc(w * bx, h * by, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Marcação RP2040
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText("RP2040", w * 0.5, h * 0.80);
    ctx.font = "600 14px monospace";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("P2B-2230", w * 0.5, h * 0.91);
  });
  const rpTopMat = new THREE.MeshStandardMaterial({ map: rpTex, roughness: 0.45, metalness: 0.10 });
  const rp2040 = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.90, 7.0),
    [darkMat, darkMat, rpTopMat, darkMat, darkMat, darkMat]
  );
  rp2040.position.set(rpX, surfY + 0.45, 0);
  rp2040.castShadow = true;
  group.add(rp2040);

  const rpPadXGeo = new THREE.BoxGeometry(0.22, 0.12, 0.36);
  const rpPadZGeo = new THREE.BoxGeometry(0.36, 0.12, 0.22);
  for (let i = 0; i < 14; i++) {
    const off = (i - 6.5) * 0.42;
    const pN = new THREE.Mesh(rpPadXGeo, solderMat);
    pN.position.set(rpX + off, surfY + 0.06, -3.62);
    const pS = new THREE.Mesh(rpPadXGeo, solderMat);
    pS.position.set(rpX + off, surfY + 0.06, 3.62);
    const pW = new THREE.Mesh(rpPadZGeo, solderMat);
    pW.position.set(rpX - 3.62, surfY + 0.06, off);
    const pE = new THREE.Mesh(rpPadZGeo, solderMat);
    pE.position.set(rpX + 3.62, surfY + 0.06, off);
    group.add(pN, pS, pW, pE);
  }

  // 6) Cristal oscilador 12 MHz (3.2 × 2.5 mm, tampa metálica dourada fosca)
  const xtalX = 4.2, xtalZ = -3.8;
  const xtalBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.40, 2.5), crystalBaseMat);
  xtalBase.position.set(xtalX, surfY + 0.20, xtalZ);
  const xtalLid = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.38, 2.2), crystalLidMat);
  xtalLid.position.set(xtalX, surfY + 0.59, xtalZ);
  group.add(xtalBase, xtalLid);

  // 7) Se Pico W: blindagem RF metálica jateada CYW43439 (10.8 × 2.1 × 10.8 mm) com tampa chanfrada
  if (wifi) {
    const rfX = 12.2;
    const rfTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#d7dce3");
      grad.addColorStop(0.5, "#c5cbd4");
      grad.addColorStop(1, "#b4bbc6");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Granulação sutil de metal jateado
      ctx.fillStyle = "rgba(255, 255, 255, 0.09)";
      for (let i = 0; i < 650; i++) {
        const gx = (i * 73) % w;
        const gy = (i * 137) % h;
        ctx.fillRect(gx, gy, 2, 2);
      }
      ctx.strokeStyle = "rgba(71, 85, 105, 0.25)";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
    });
    const rfTopMat = new THREE.MeshStandardMaterial({ map: rfTex, metalness: 0.80, roughness: 0.32 });
    const rfSideMat = new THREE.MeshStandardMaterial({ color: 0xcbd2db, metalness: 0.86, roughness: 0.24 });
    const rfBase = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.85, 10.8), rfSideMat);
    rfBase.position.set(rfX, surfY + 0.925, 0);
    rfBase.castShadow = true;
    const rfLid = new THREE.Mesh(
      new THREE.BoxGeometry(10.3, 0.28, 10.3),
      [rfSideMat, rfSideMat, rfTopMat, rfSideMat, rfSideMat, rfSideMat]
    );
    rfLid.position.set(rfX, surfY + 1.85 + 0.14, 0);
    group.add(rfBase, rfLid);
  }

  // 8) 2×20 pinos GPIO (17.78 mm entre fileiras -> z = ±8.89 mm) com filetes de solda no topo
  const filletGeo = new THREE.CylinderGeometry(0.36, 0.72, 0.48, 12);
  const pins = [];
  for (const [rowIdx, sz] of [[-1, -8.89], [1, 8.89]]) {
    const hdr = buildStraightHeader(20, { axis: "x", pinDown: 5.5, pinUp: pcbH + 0.65 });
    hdr.position.set(0, baseY, sz);
    group.add(hdr);
    for (let i = 0; i < 20; i++) {
      const px = (-9.5 + i) * PITCH;
      const fillet = new THREE.Mesh(filletGeo, solderMat);
      fillet.position.set(px, surfY + 0.24, sz);
      group.add(fillet);
      pins.push({ name: rowIdx < 0 ? `P${i + 1}` : `P${40 - i}`, x: px, z: sz });
    }
  }

  group.userData = {
    kind: "rpi_pico",
    package: wifi ? "rpi_pico_w_51x21" : "rpi_pico_51x21",
    label: wifi ? "Raspberry Pi Pico W (51×21 mm)" : "Raspberry Pi Pico (51×21 mm)",
    pins
  };
  return group;
}

/* =========================================================================
   32. ESP32-CAM AI-THINKER (40.5 × 27.0 × 11.5 mm c/ Câmera OV2640)
   ========================================================================= */
export function createEsp32Cam3D({ flashLevel = 0.0 } = {}) {
  const group = new THREE.Group();
  // Datasheet ESP32-CAM AI-Thinker: PCB preta 40.5 × 27.0 × 1.6 mm, 2×8 pinos (22.86 mm), slot MicroSD + câmera OV2640 (lente Ø8.0 mm) + LED Flash
  const pcbW = 40.5, pcbD = 27.0, pcbH = 1.6;
  const baseY = 6.2; // folga inferior para o módulo ESP32-S + 2×8 pinos machos

  const pcbGeo = makeRoundedPcbGeo(pcbW, pcbD, pcbH, 2.0);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x14171f));
  pcb.position.y = baseY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Face superior (+Y): Gaiola MicroSD na borda -X
  const sdCage = buildMicroSdCage(-1);
  sdCage.position.set(-pcbW / 2 + 7.8, baseY + pcbH, 0);
  group.add(sdCage);

  // Conector FPC branco 24 pinos da câmera
  const fpcConn = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.0, 15.5), matMattePlastic(0xf1f5f9));
  fpcConn.position.set(6.5, baseY + pcbH + 1.0, 0);
  const fpcLatch = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 15.6), matEpoxyBlack());
  fpcLatch.position.set(4.6, baseY + pcbH + 1.1, 0);
  group.add(fpcConn, fpcLatch);

  // Cabo flat FPC laranja + módulo câmera OV2640 (8.5 × 8.5 × 5.2 mm + lente Ø8.0 mm)
  const fpcCable = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.25, 7.6), matCopper());
  fpcCable.position.set(-0.5, baseY + pcbH + 2.1, 0);
  group.add(fpcCable);

  const camBase = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 8.5), matMattePlastic(0x161920));
  camBase.position.set(-10.5, baseY + pcbH + 1.9 + 2.1, 0);
  camBase.castShadow = true;
  const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 3.6, 24), matMattePlastic(0x111318));
  lensBarrel.position.set(-10.5, baseY + pcbH + 1.9 + 4.2 + 1.8, 0);
  lensBarrel.castShadow = true;
  const lensGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.1, 0.4, 20),
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.05, metalness: 0.2, clearcoat: 1.0 })
  );
  lensGlass.position.set(-10.5, baseY + pcbH + 1.9 + 4.2 + 3.55, 0);
  group.add(camBase, lensBarrel, lensGlass);

  // LED Flash SMD de alto brilho (canto +X, +Z)
  const flashPkg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 3.6), matMattePlastic(0xf8fafc));
  flashPkg.position.set(14.5, baseY + pcbH + 0.7, 8.5);
  const flashMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfffbeb,
    emissiveIntensity: Math.max(0, Math.min(1, flashLevel)) * 2.0,
    roughness: 0.2
  });
  const flashDie = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 16), flashMat);
  flashDie.position.set(14.5, baseY + pcbH + 1.45, 8.5);
  group.add(flashPkg, flashDie);

  // Face inferior (-Y): Blindagem metálica ESP32-S + antena meander + regulador + RST
  const shield = new THREE.Mesh(new THREE.BoxGeometry(18.0, 2.8, 16.0), matAluminum());
  shield.position.set(-3.0, baseY - 1.4, 0);
  const psram = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.2, 4.0), matEpoxyBlack());
  psram.position.set(13.0, baseY - 0.6, 4.5);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.5, 3.6), matEpoxyBlack());
  reg.position.set(13.5, baseY - 0.75, -2.5);
  group.add(shield, psram, reg);

  // 2×8 pinos machos (passo 22.86 mm -> z = ±11.43 mm)
  const pins = [];
  for (const [rowIdx, sz] of [[-1, -11.43], [1, 11.43]]) {
    const hdr = buildStraightHeader(8, { axis: "x", pinDown: 5.8, pinUp: pcbH + 0.6 });
    hdr.position.set(0, baseY, sz);
    group.add(hdr);
    for (let i = 0; i < 8; i++) {
      pins.push({ name: rowIdx < 0 ? `L${i + 1}` : `R${i + 1}`, x: (-3.5 + i) * PITCH, z: sz });
    }
  }

  const setLevel = (t = 0) => {
    const v = Math.max(0, Math.min(1, Number(t) || 0));
    flashMat.emissiveIntensity = v * 2.2;
  };

  group.userData = {
    kind: "esp32_cam",
    package: "ai_thinker_esp32_cam",
    label: "ESP32-CAM (AI-Thinker c/ OV2640)",
    pins,
    setLevel
  };
  return group;
}

/* =========================================================================
   33. WEMOS D1 MINI ESP8266 (34.2 × 25.6 × 5.0 mm)
   ========================================================================= */
export function createWemosD1Mini3D() {
  const group = new THREE.Group();
  // Datasheet Wemos D1 Mini V2: PCB azul 34.2 × 25.6 × 1.6 mm, 2×8 pinos (22.86 mm), módulo ESP-12F + Micro-USB + RESET lateral
  const pcbW = 34.2, pcbD = 25.6, pcbH = 1.6;
  const baseY = 6.0;

  // Forma da PCB com cantos chanfrados no lado da antena (-X)
  const hw = pcbW / 2, hd = pcbD / 2, ch = 3.2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + ch, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd);
  shape.lineTo(-hw + ch, hd);
  shape.lineTo(-hw, hd - ch);
  shape.lineTo(-hw, -hd + ch);
  shape.closePath();
  const pcbGeo = new THREE.ExtrudeGeometry(shape, { depth: pcbH, bevelEnabled: false });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0d56a6));
  pcb.position.y = baseY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Módulo ESP-12F (24.0 × 16.0 mm) com blindagem metálica e antena PCB dourada em -X
  const espSub = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.8, 16.0), matPcbSubstrate(0x161920));
  espSub.position.set(-4.6, baseY + pcbH + 0.4, 0);
  group.add(espSub);

  const shieldTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#334155";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ESP-12F", w / 2, 95);
    ctx.font = "bold 20px monospace";
    ctx.fillText("WiFi 2.4GHz", w / 2, 138);
    ctx.fillText("ESP8266MOD", w / 2, 174);
  });
  const shieldSide = matAluminum();
  const shieldTop = new THREE.MeshStandardMaterial({ map: shieldTex, metalness: 0.75, roughness: 0.32 });
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(15.0, 2.4, 12.2),
    [shieldSide, shieldSide, shieldTop, shieldSide, shieldSide, shieldSide]
  );
  shield.position.set(-1.2, baseY + pcbH + 0.8 + 1.2, 0);
  shield.castShadow = true;
  group.add(shield);

  // Antena PCB meander dourada no lado -X do ESP-12F
  const goldMat = matGoldMetal();
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.15, 0.9), goldMat);
    bar.position.set(-13.2, baseY + pcbH + 0.88, -5.2 + i * 3.5);
    group.add(bar);
  }

  // Conector Micro-USB na borda +X
  const usb = buildMicroUsbPort(1);
  usb.position.set(pcbW / 2 - 2.2, baseY + pcbH, 0);
  group.add(usb);

  // Botão RESET lateral (+X, +Z)
  const rstBody = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.8, 4.2), matAluminum());
  rstBody.position.set(14.0, baseY + pcbH + 0.9, 10.6);
  const rstBtn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 1.4), matMattePlastic(0x161920));
  rstBtn.position.set(14.0, baseY + pcbH + 0.9, 13.0);
  group.add(rstBody, rstBtn);

  // CI CH340G na face traseira
  const ch340 = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.5, 4.2), matEpoxyBlack());
  ch340.position.set(6.0, baseY - 0.75, 0);
  group.add(ch340);

  // 2×8 pinos (22.86 mm -> z = ±11.43 mm)
  const pins = [];
  const leftNames = ["RST", "A0", "D0", "D5", "D6", "D7", "D8", "3V3"];
  const rightNames = ["TX", "RX", "D1", "D2", "D3", "D4", "G", "5V"];
  for (const [isRight, sz, names] of [[false, -11.43, leftNames], [true, 11.43, rightNames]]) {
    const hdr = buildStraightHeader(8, { axis: "x", pinDown: 5.6, pinUp: pcbH + 0.6 });
    hdr.position.set(-2.5, baseY, sz);
    group.add(hdr);
    for (let i = 0; i < 8; i++) {
      pins.push({ name: names[i], x: -2.5 + (-3.5 + i) * PITCH, z: sz });
    }
  }

  group.userData = {
    kind: "wemos_d1_mini",
    package: "wemos_d1_mini_34x26",
    label: "Wemos D1 Mini (ESP8266 34.2×25.6 mm)",
    pins
  };
  return group;
}

/* =========================================================================
   34. ARDUINO MEGA 2560 REV3 (101.6 × 53.3 × 14.0 mm)
   Contorno oficial com chanfros na borda direita, PCB azul-petróleo com
   serigrafia completa, ATmega2560 TQFP-100 (100 terminais), ATmega16U2,
   cristal HC-49S 16 MHz, regulador SOT-223, 2× capacitores 47µF 25V,
   USB-B oco, Jack DC P4 oco, botão RESET, 2× ICSP e barramentos oficiais.
   (Sem componentes SMD minúsculos espalhados.)
   ========================================================================= */
export function createArduinoMega25603D() {
  const group = new THREE.Group();
  const pcbW = 101.6, pcbD = 53.3, pcbH = 1.6;
  const hw = pcbW / 2, hd = pcbD / 2;

  const metalMat = matAluminum();
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd6dde6, metalness: 0.90, roughness: 0.22 });
  const darkMat = matHoleInterior();
  const blackMat = matMattePlastic(0x181b22);
  const goldMat = matGoldMetal();
  const leadMat = matLeadMetal();

  // 6 furos M3 reais do Arduino Mega 2560 (posições exatas da foto, livres dos barramentos)
  const holes = [
    [-36.8, -24.1], [-35.6, 24.1],
    [15.2,  -11.4], [15.2,  16.5],
    [39.8,  -24.1], [45.6,  24.1]
  ];
  const holeR = 1.6;

  // Contorno oficial da PCB Arduino Mega 2560 com os 6 furos vazados reais
  // (após rotateX(-PI/2): shape +Y → world -Z topo, portanto world z → shape y = -z)
  function makeMegaOutlineShape() {
    const s = new THREE.Shape();
    s.moveTo(-hw, -hd);
    s.lineTo(hw - 2.6, -hd);
    s.lineTo(hw - 2.6, -hd + 2.6);
    s.lineTo(hw, -hd + 5.2);
    s.lineTo(hw, hd - 16.6);
    s.lineTo(hw - 2.6, hd - 14.0);
    s.lineTo(hw - 2.6, hd);
    s.lineTo(-hw, hd);
    s.closePath();
    for (const [hx, hz] of holes) {
      const hp = new THREE.Path();
      hp.absarc(hx, -hz, holeR, 0, Math.PI * 2, true);
      s.holes.push(hp);
    }
    return s;
  }

  // Geometria extrudida da PCB (Y = 0..pcbH)
  const pcbGeo = new THREE.ExtrudeGeometry(makeMegaOutlineShape(), { depth: pcbH, bevelEnabled: false });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x00828a));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Serigrafia superior acompanhando exatamente o contorno chanfrado (2048 × 1072 px)
  const pcbTex = makeCanvasTex(2048, 1072, (ctx, w, h) => {
    const sx = (xMm) => ((xMm + hw) / pcbW) * w;
    const sy = (zMm) => ((zMm + hd) / pcbD) * h;

    // Azul-petróleo oficial Arduino
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#008f96");
    grad.addColorStop(0.5, "#00838b");
    grad.addColorStop(1, "#00757d");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Barramentos sutis de trilhas paralelas saindo do ATmega2560 (como na foto real)
    ctx.strokeStyle = "rgba(110, 231, 235, 0.22)";
    ctx.lineWidth = 3;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(sx(9.5), sy(-1.5 + i * 0.72));
      ctx.lineTo(sx(28.0), sy(-1.5 + i * 1.15));
      ctx.lineTo(sx(41.5), sy(-1.5 + i * 1.9));
      ctx.stroke();
    }
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(sx(1.5 + i * 1.1), sy(-9.5));
      ctx.lineTo(sx(1.5 + i * 1.6), sy(-18.5));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx(1.5 + i * 1.1), sy(6.5));
      ctx.lineTo(sx(1.5 + i * 1.8), sy(18.5));
      ctx.stroke();
    }

    const white = "#f8fafc";
    ctx.fillStyle = white;
    ctx.strokeStyle = white;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Caixas de seção (PWM, COMMUNICATION, POWER, ANALOG IN, DIGITAL)
    const tagBox = (txt, x, z, bw, bh, fontPx = 22, rot = 0) => {
      ctx.save();
      ctx.translate(sx(x), sy(z));
      ctx.rotate(rot);
      ctx.fillStyle = white;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.fillStyle = "#007c84";
      ctx.font = `bold ${fontPx}px sans-serif`;
      ctx.fillText(txt, 0, 1);
      ctx.restore();
    };

    tagBox("PWM", 11.0, -15.5, 72, 28, 21);
    tagBox("COMMUNICATION", 25.5, -15.5, 210, 28, 20);
    tagBox("POWER", -4.0, 17.0, 96, 28, 21);
    tagBox("ANALOG IN", 11.5, 17.0, 138, 28, 21);
    tagBox("DIGITAL", 39.2, 12.8, 108, 28, 21, -Math.PI / 2);

    // ARDUINO.CC no topo esquerdo
    ctx.fillStyle = white;
    ctx.font = "bold 30px monospace";
    ctx.fillText("ARDUINO.CC", sx(-10.5), sy(-15.5));

    // Indicadores + 0 ✓ - à esquerda do ATmega2560
    ctx.strokeStyle = white;
    ctx.lineWidth = 3;
    ["+", "0", "✓", "-"].forEach((ch, idx) => {
      const bx = sx(-15.5 + idx * 2.4), by = sy(-5.5);
      ctx.fillStyle = white;
      ctx.fillRect(bx - 16, by - 16, 32, 32);
      ctx.fillStyle = "#007c84";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText(ch, bx, by + 1);
    });

    // Logo infinito Arduino (∞ com - e +) + ARDUINO + MEGA 2560
    const lx = sx(20.0), ly = sy(8.8);
    ctx.strokeStyle = white;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(lx - 52, ly, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx + 52, ly, 42, 0, Math.PI * 2);
    ctx.stroke();
    // Sinais - e + dentro do infinito
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(lx - 70, ly);
    ctx.lineTo(lx - 34, ly);
    ctx.moveTo(lx + 34, ly);
    ctx.lineTo(lx + 70, ly);
    ctx.moveTo(lx + 52, ly - 18);
    ctx.lineTo(lx + 52, ly + 18);
    ctx.stroke();

    ctx.fillStyle = white;
    ctx.font = "bold 46px sans-serif";
    ctx.fillText("ARDUINO", lx, ly + 72);

    // Caixa branca "MEGA" + "2560" acima
    ctx.fillStyle = white;
    ctx.fillRect(sx(27.2), sy(6.2), 165, 58);
    ctx.fillStyle = "#007c84";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText("MEGA", sx(31.2), sy(7.7));
    ctx.fillStyle = white;
    ctx.font = "bold 26px monospace";
    ctx.fillText("2560", sx(33.2), sy(4.6));

    // Rótulos de pinos superiores (AREF, GND, 13..0, 14..21)
    ctx.fillStyle = white;
    ctx.font = "bold 20px monospace";
    const topLabels = [
      "AREF", "GND", "13", "12", "11", "10", "9", "8",
      "7", "6", "5", "4", "3", "2", "1", "0",
      "14", "15", "16", "17", "18", "19", "20", "21"
    ];
    topLabels.forEach((lbl, i) => {
      const tx = -26.5 + i * 2.54 + (i >= 8 ? 2.2 : 0) + (i >= 16 ? 2.2 : 0);
      ctx.save();
      ctx.translate(sx(tx), sy(-19.6));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    });

    // Rótulos de pinos inferiores (IOREF..Vin, A0..A15)
    const botLabels = [
      "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "Vin",
      "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7",
      "A8", "A9", "A10", "A11", "A12", "A13", "A14", "A15"
    ];
    botLabels.forEach((lbl, i) => {
      const bx = -18.0 + i * 2.54 + (i >= 7 ? 2.4 : 0) + (i >= 15 ? 2.4 : 0);
      ctx.save();
      ctx.translate(sx(bx), sy(19.8));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    });

    // Rótulos digitais laterais (22..52) junto ao barramento 2×18
    ctx.font = "bold 19px monospace";
    ctx.textAlign = "right";
    for (let i = 0; i < 16; i++) {
      ctx.fillText(String(22 + i * 2), sx(42.2), sy(-19.5 + i * 2.54));
    }

    // Rótulos auxiliares
    ctx.textAlign = "center";
    ctx.font = "bold 18px monospace";
    ctx.fillText("ON", sx(29.8), sy(-7.2));
    ctx.fillText("TX", sx(-24.8), sy(-8.2));
    ctx.fillText("RX", sx(-24.8), sy(-5.5));
    ctx.fillText("L",  sx(-24.8), sy(-11.0));
    ctx.fillText("ICSP", sx(12.2), sy(-1.5));
  });

  const topSilkGeo = new THREE.ShapeGeometry(makeMegaOutlineShape(), 4);
  const posAttr = topSilkGeo.attributes.position;
  const uvs = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2]     = (posAttr.getX(i) + hw) / pcbW;
    uvs[i * 2 + 1] = (posAttr.getY(i) + hd) / pcbD;
  }
  topSilkGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  topSilkGeo.rotateX(-Math.PI / 2);
  const topSilk = new THREE.Mesh(
    topSilkGeo,
    new THREE.MeshStandardMaterial({
      map: pcbTex,
      roughness: 0.36,
      metalness: 0.08
    })
  );
  topSilk.position.y = pcbH + 0.015;
  topSilk.receiveShadow = true;
  group.add(topSilk);

  // Anéis metalizados anulares (vazados no centro) ao redor dos 6 furos M3 reais
  const padRingShape = new THREE.Shape();
  padRingShape.absarc(0, 0, 2.55, 0, Math.PI * 2, false);
  const padRingHole = new THREE.Path();
  padRingHole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  padRingShape.holes.push(padRingHole);
  const padRingGeo = new THREE.ExtrudeGeometry(padRingShape, { depth: pcbH + 0.10, bevelEnabled: false, curveSegments: 24 });
  padRingGeo.rotateX(-Math.PI / 2);
  for (const [hx, hz] of holes) {
    const ring = new THREE.Mesh(padRingGeo, silverMat);
    ring.position.set(hx, -0.05, hz);
    group.add(ring);
  }

  // 1) Porta USB-B metálica com cavidade frontal real e língua branca (-X, -Z)
  const usbG = new THREE.Group();
  const usbBack = new THREE.Mesh(new THREE.BoxGeometry(13.8, 10.9, 12.0), silverMat);
  usbBack.position.set(1.1, 5.45, 0);
  usbBack.castShadow = true;
  // Moldura frontal oca (2.2 mm de profundidade)
  const uTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 12.0), silverMat);
  uTop.position.set(-6.9, 10.15, 0);
  const uBot = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 12.0), silverMat);
  uBot.position.set(-6.9, 0.75, 0);
  const uL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7.9, 1.8), silverMat);
  uL.position.set(-6.9, 5.45, -5.1);
  const uR = uL.clone();
  uR.position.z = 5.1;
  const uCav = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7.9, 8.4), darkMat);
  uCav.position.set(-5.9, 5.45, 0);
  const uTongue = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.6, 4.2), matMattePlastic(0xf1f5f9));
  uTongue.position.set(-6.6, 5.45, 0);
  usbG.add(usbBack, uTop, uBot, uL, uR, uCav, uTongue);
  usbG.position.set(-pcbW / 2 + 2.4, pcbH, -11.4);
  group.add(usbG);

  // 2) Jack DC P4 preto com boca cilíndrica oca e pino central metálico (-X, +Z)
  const dcG = new THREE.Group();
  const dcBody = new THREE.Mesh(new THREE.BoxGeometry(11.0, 11.0, 9.0), blackMat);
  dcBody.position.set(1.7, 5.5, 0);
  dcBody.castShadow = true;
  const dcCollar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 11.0, 9.0), blackMat);
  dcCollar.position.set(-5.5, 5.5, 0);
  const dcBore = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 3.6, 24), darkMat);
  dcBore.rotation.z = Math.PI / 2;
  dcBore.position.set(-5.55, 6.4, 0);
  const dcPin = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 3.4, 16), silverMat);
  dcPin.rotation.z = Math.PI / 2;
  dcPin.position.set(-5.4, 6.4, 0);
  dcG.add(dcBody, dcCollar, dcBore, dcPin);
  dcG.position.set(-pcbW / 2 + 5.2, pcbH, 18.2);
  group.add(dcG);

  // 3) 2× Capacitores eletrolíticos SMD 47µF 25V ao lado do Jack DC
  const capTopTex = makeCanvasTex(160, 160, (ctx, w, h) => {
    ctx.fillStyle = "#cfd6df";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#181b22";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.48, Math.PI * 0.65, Math.PI * 1.35);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 26px monospace";
    ctx.textAlign = "center";
    ctx.fillText("CS", w * 0.56, 56);
    ctx.fillText("47", w * 0.56, 86);
    ctx.font = "bold 22px monospace";
    ctx.fillText("25V", w * 0.56, 114);
  });
  const capTopMat = new THREE.MeshStandardMaterial({ map: capTopTex, roughness: 0.30, metalness: 0.72 });
  for (const cx of [-31.8, -24.5]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.85, 6.6), blackMat);
    base.position.set(cx, pcbH + 0.425, 17.4);
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.15, 5.2, 24),
      [silverMat, capTopMat, silverMat]
    );
    can.position.set(cx, pcbH + 0.85 + 2.6, 17.4);
    can.castShadow = true;
    group.add(base, can);
  }

  // 4) Regulador de tensão SOT-223 (AMS1117 / NCP1117) entre USB-B e Jack DC
  const regBody = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.55, 6.5), matEpoxyBlack());
  regBody.position.set(-40.5, pcbH + 0.78, 8.8);
  regBody.castShadow = true;
  const regTab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.38, 3.0), leadMat);
  regTab.position.set(-42.6, pcbH + 0.19, 8.8);
  group.add(regBody, regTab);
  for (const dz of [-2.3, 0, 2.3]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.75), leadMat);
    leg.position.set(-38.4, pcbH + 0.18, 8.8 + dz);
    group.add(leg);
  }

  // 5) Botão tátil RESET (moldura metálica + êmbolo branco) no canto superior esquerdo
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.1, 6.2), silverMat);
  rstBase.position.set(-43.5, pcbH + 1.05, -21.8);
  rstBase.castShadow = true;
  const rstBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.6, 5.6), blackMat);
  rstBody.position.set(-43.5, pcbH + 0.8, -21.8);
  const rstBtn = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.75, 1.1, 20), matGlossPlastic(0xf8fafc));
  rstBtn.position.set(-43.5, pcbH + 2.55, -21.8);
  group.add(rstBase, rstBody, rstBtn);

  // 6) Ponte USB-Serial ATmega16U2 (QFN-32) + Cristal metálico HC-49S 16 MHz
  const u2 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.9, 5.0), matEpoxyBlack());
  u2.position.set(-29.8, pcbH + 0.45, -7.8);
  u2.castShadow = true;
  group.add(u2);

  // Cristal HC-49S 16 MHz (formato pílula/estádio prateado)
  const xtalShape = new THREE.Shape();
  xtalShape.absarc(-3.2, 0, 2.2, Math.PI / 2, (Math.PI * 3) / 2, false);
  xtalShape.absarc(3.2, 0, 2.2, -Math.PI / 2, Math.PI / 2, false);
  xtalShape.closePath();
  const xtalBaseGeo = new THREE.ExtrudeGeometry(xtalShape, { depth: 0.7, bevelEnabled: false, curveSegments: 16 });
  xtalBaseGeo.rotateX(-Math.PI / 2);
  const xtalBase = new THREE.Mesh(xtalBaseGeo, silverMat);
  xtalBase.position.set(-31.5, pcbH, 0.8);
  const xtalTopShape = new THREE.Shape();
  xtalTopShape.absarc(-3.0, 0, 1.9, Math.PI / 2, (Math.PI * 3) / 2, false);
  xtalTopShape.absarc(3.0, 0, 1.9, -Math.PI / 2, Math.PI / 2, false);
  xtalTopShape.closePath();
  const xtalCanGeo = new THREE.ExtrudeGeometry(xtalTopShape, { depth: 2.7, bevelEnabled: true, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 2, curveSegments: 16 });
  xtalCanGeo.rotateX(-Math.PI / 2);
  const xtalCan = new THREE.Mesh(xtalCanGeo, silverMat);
  xtalCan.position.set(-31.5, pcbH + 0.65, 0.8);
  xtalCan.castShadow = true;
  group.add(xtalBase, xtalCan);

  // 7) Microcontrolador principal ATmega2560-16AU TQFP-100 (14×14 mm + 100 terminais)
  const mcuTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1b1e25";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(148,163,184,0.22)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = "#cbd5e1";
    ctx.textAlign = "center";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("ATMEL", w / 2, 92);
    ctx.font = "bold 22px monospace";
    ctx.fillText("ATmega2560", w / 2, 130);
    ctx.font = "600 18px monospace";
    ctx.fillText("16AU 1824", w / 2, 162);
    ctx.fillStyle = "#0f1116";
    ctx.beginPath();
    ctx.arc(36, 220, 12, 0, Math.PI * 2);
    ctx.fill();
  });
  const mcuTopMat = new THREE.MeshStandardMaterial({ map: mcuTex, roughness: 0.45, metalness: 0.12 });
  const mcuSideMat = matEpoxyBlack();
  const mcuX = 1.5, mcuZ = -1.5;
  const mcu = new THREE.Mesh(
    new THREE.BoxGeometry(14.0, 1.25, 14.0),
    [mcuSideMat, mcuSideMat, mcuTopMat, mcuSideMat, mcuSideMat, mcuSideMat]
  );
  mcu.position.set(mcuX, pcbH + 0.625, mcuZ);
  mcu.castShadow = true;
  group.add(mcu);

  // 100 terminais gull-wing finos (25 por lado)
  const legGeoX = new THREE.BoxGeometry(1.15, 0.22, 0.24);
  const legGeoZ = new THREE.BoxGeometry(0.24, 0.22, 1.15);
  for (let i = 0; i < 25; i++) {
    const off = (-12 + i) * 0.50;
    const lLeft = new THREE.Mesh(legGeoX, leadMat);
    lLeft.position.set(mcuX - 7.55, pcbH + 0.14, mcuZ + off);
    const lRight = new THREE.Mesh(legGeoX, leadMat);
    lRight.position.set(mcuX + 7.55, pcbH + 0.14, mcuZ + off);
    const lTop = new THREE.Mesh(legGeoZ, leadMat);
    lTop.position.set(mcuX + off, pcbH + 0.14, mcuZ - 7.55);
    const lBot = new THREE.Mesh(legGeoZ, leadMat);
    lBot.position.set(mcuX + off, pcbH + 0.14, mcuZ + 7.55);
    group.add(lLeft, lRight, lTop, lBot);
  }

  // 8) 2× Headers ICSP 2×3 (ATmega16U2 no topo esquerdo + ATmega2560 ao lado do MCU)
  function addIcspHeader(cx, cz, horiz = false) {
    const cols = horiz ? 3 : 2;
    const rows = horiz ? 2 : 3;
    const base = new THREE.Mesh(new THREE.BoxGeometry(cols * PITCH, 2.4, rows * PITCH), blackMat);
    base.position.set(cx, pcbH + 1.2, cz);
    base.castShadow = true;
    group.add(base);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 6.2, 0.64), goldMat);
        pin.position.set(cx + (c - (cols - 1) / 2) * PITCH, pcbH + 3.1, cz + (r - (rows - 1) / 2) * PITCH);
        group.add(pin);
      }
    }
  }
  addIcspHeader(-31.5, -19.0, true);  // ICSP1 (ATmega16U2)
  addIcspHeader(15.2,  -1.5,  false); // ICSP2 (ATmega2560)

  // 9) Barramentos fêmea oficiais (superiores 10+8+8, inferiores 8+8+8 e duplo traseiro 2×18)
  const topSpec = [
    { cols: 10, x: -19.5 },
    { cols: 8,  x: 4.5 },
    { cols: 8,  x: 27.0 }
  ];
  for (const h of topSpec) {
    const hdr = buildFemaleHeader(h.cols, 1, "x");
    hdr.position.set(h.x, pcbH, -24.1);
    group.add(hdr);
  }
  const botSpec = [
    { cols: 8, x: -10.5 },
    { cols: 8, x: 11.2 },
    { cols: 8, x: 32.0 }
  ];
  for (const h of botSpec) {
    const hdr = buildFemaleHeader(h.cols, 1, "x");
    hdr.position.set(h.x, pcbH, 24.1);
    group.add(hdr);
  }
  const rearHdr = buildFemaleHeader(18, 2, "z");
  rearHdr.position.set(pcbW / 2 - 5.4, pcbH, -1.6);
  group.add(rearHdr);

  group.userData = {
    kind: "arduino_mega2560",
    package: "arduino_mega2560_r3",
    label: "Arduino Mega 2560 Rev3 (101.6×53.3 mm)",
    pins: [
      { name: "5V",  x: -10.5, z: 24.1 },
      { name: "GND", x: -7.96, z: 24.1 },
      { name: "VIN", x: -2.88, z: 24.1 },
      { name: "D13", x: -23.0, z: -24.1 },
      { name: "A0",  x: 2.3,   z: 24.1 }
    ]
  };
  return group;
}

/* =========================================================================
   35. RASPBERRY PI 4 MODEL B (85.0 × 56.0 mm, desenho mecânico oficial
   ========================================================================= */
/* =========================================================================
   35. RASPBERRY PI 4 MODEL B (85.0 × 56.0 mm)
   Layout, serigrafia, blindagem RF, IHS escalonado do BCM2711, RAM Micron,
   portas RJ45/USB3/USB2/USB-C/2×Micro-HDMI/AV e conectores DSI/CSI
   fielmente baseados nas fotos reais da placa.
   ========================================================================= */
export function createRaspberryPi43D() {
  const group = new THREE.Group();
  const pcbW = 85.0, pcbD = 56.0, pcbH = 1.5, cornerR = 3.0;
  const metalMat = matAluminum();
  const darkMat = matHoleInterior();
  const blackMat = matMattePlastic(0x161920);
  const goldMat = matGoldMetal();
  const leadMat = matLeadMetal();

  // Helper: plano arredondado com UVs normalizados [0..1] para acompanhar exatamente a borda da PCB
  function makeRoundedPlaneGeo(w, d, r) {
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
    const geo = new THREE.ShapeGeometry(s, 10);
    const pos = geo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2]     = (pos.getX(i) + hw) / w;
      uvs[i * 2 + 1] = (pos.getY(i) + hd) / d;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  const box = (w, h, d, mat, x, y, z, shadow = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const chipTopTex = (bg, fg, lines, fontPx = 30, rot = 0) => makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rot);
    lines.forEach((ln, i) => {
      ctx.font = `${i === 0 ? "bold" : "600"} ${fontPx}px monospace`;
      ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * (fontPx + 10));
    });
    ctx.restore();
    ctx.beginPath();
    ctx.arc(30, 30, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  const chip = (w, h, d, x, z, tex, sideMat = matEpoxyBlack()) => {
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.22 });
    return box(w, h, d, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat], x, pcbH + h / 2, z, true);
  };

  /* ---- PCB verde com serigrafia completa (textura 20 px/mm, cantos arredondados reais) ---- */
  const silkTex = makeCanvasTex(1700, 1120, (ctx, w, h) => {
    const S = 20;
    const X = (mm) => (mm + pcbW / 2) * S;
    const Z = (mm) => (mm + pcbD / 2) * S;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#19964e");
    grad.addColorStop(0.5, "#128743");
    grad.addColorStop(1, "#0f7a3c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Trilhas de cobre sutis sob a máscara verde
    let seed = 2711;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let i = 0; i < 280; i++) {
      const x = rnd() * w, y = rnd() * h, len = 40 + rnd() * 190;
      ctx.strokeStyle = rnd() > 0.5 ? "rgba(5,58,28,0.34)" : "rgba(110,231,158,0.18)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (rnd() > 0.5) { ctx.lineTo(x + len, y); ctx.lineTo(x + len, y + (rnd() - 0.5) * 90); }
      else { ctx.lineTo(x, y + len); ctx.lineTo(x + (rnd() - 0.5) * 90, y + len); }
      ctx.stroke();
      ctx.fillStyle = "rgba(218,185,78,0.40)";
      ctx.beginPath();
      ctx.arc(x, y, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    const ink = "rgba(248,250,252,0.94)";
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = (txt, x, z, px = 26, bold = true, rot = 0) => {
      ctx.save();
      ctx.translate(X(x), Z(z));
      ctx.rotate(rot);
      ctx.font = `${bold ? "bold" : "600"} ${px}px sans-serif`;
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    };
    const outline = (x, z, ww, dd) => {
      ctx.lineWidth = 3;
      ctx.strokeRect(X(x - ww / 2), Z(z - dd / 2), ww * S, dd * S);
    };
    outline(-31.5, -14, 12.2, 14.5);     // blindagem Wi-Fi
    outline(-14.9, -3.5, 16.5, 16.5);    // SoC BCM2711
    outline(0.6, -3.5, 11.4, 15.8);      // RAM Micron
    outline(13.2, -9.0, 7.2, 7.2);       // PHY Ethernet
    outline(13.8, 4.7, 9.2, 9.2);        // VL805
    outline(-33.5, 18.5, 6.4, 6.8);      // PMIC MxL7704
    outline(11.9, -18, 6.2, 6.2);        // PoE

    // Textos da placa (sem logo e sem selos de certificação)
    ctx.lineWidth = 3;
    ctx.strokeRect(X(-25.8), Z(-22.2), 7 * S, 3.4 * S);
    label("GPIO", -22.3, -20.5, 25);
    label("Raspberry Pi 4 Model B", -4.8, -20.6, 33);
    label("© Raspberry Pi 2018", -4.8, -17.3, 28, false);
    label("ETHERNET", 32.5, -26.4, 22);
    label("DISPLAY", -35.4, -1.5, 25, true, -Math.PI / 2);
    label("RUN  GLOBAL_EN", -29.5, 9.8, 22);
    label("J2", -25.8, 13.0, 20);
    label("HDMI", -11.5, 17.6, 44);
    label("POWER IN", -23.4, 23.6, 22, true, -Math.PI / 2);
    label("HDMI0", -21.0, 23.8, 22, true, -Math.PI / 2);
    label("HDMI1", -7.5, 23.8, 22, true, -Math.PI / 2);
    label("CAMERA", 5.8, 15.5, 25, true, -Math.PI / 2);
    label("A/V", 16.2, 24.4, 23);
    label("USB3", 38.2, 10.8, 24);
    label("USB2", 38.2, 26.6, 24);
    label("PoE", 11.9, -14.2, 23);
    label("ACT", -40.8, 8.2, 19, true, -Math.PI / 2);
    label("PWR", -40.8, 16.8, 19, true, -Math.PI / 2);
    label("J8", -40.5, -20.5, 19);
    label("J14", 16.5, -24.8, 19);
    label("J3", 4.5, 5.2, 19);
    label("J6", -16.5, 20.5, 19);
    label("J13", -3.0, 20.5, 19);
    label("J7", 11.5, 15.8, 19);

    // Marcador do pino 1 do GPIO
    ctx.lineWidth = 3.5;
    ctx.strokeRect(X(-35.6), Z(-24.9), 2.9 * S, 2.9 * S);
  });

  // PCB verde com 4 furos M2.5 vazados reais Ø2.7 mm (padrão 58×49 mm) e anel dourado Ø5.7 mm
  const holeRingMat = new THREE.MeshStandardMaterial({ color: 0xe6cf6e, roughness: 0.36, metalness: 0.78 });
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, color: 0x117e3e, cornerR, topTex: silkTex, ringMat: holeRingMat,
    holes: [
      [-39.0, -24.5, 1.35, 2.85], [19.0, -24.5, 1.35, 2.85],
      [-39.0,  24.5, 1.35, 2.85], [19.0,  24.5, 1.35, 2.85]
    ]
  });
  group.add(pcb);

  /* ---- Borda direita (+X): RJ45 Gigabit, USB 3.0 (azul), USB 2.0 (preto) ---- */
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd2dc, roughness: 0.24, metalness: 0.90 });
  const shellTop = (draw) => {
    const tex = makeCanvasTex(384, 384, (ctx, w, h) => {
      ctx.fillStyle = "#cbd2dc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(35,40,50,0.55)";
      ctx.lineWidth = 4;
      draw(ctx, w, h);
    });
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.26, metalness: 0.88 });
    return [steelMat, steelMat, top, steelMat, steelMat, steelMat];
  };
  const cavityMat = matMattePlastic(0x0b0d11);
  const innerWallMat = matMattePlastic(0x3a3f47);

  // RJ45 Gigabit (Trxcom TRJG0926HENL)
  box(19.5, 13.5, 16.0, shellTop((ctx, w, h) => {
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.fillStyle = "rgba(30,36,46,0.82)";
    ctx.textAlign = "center";
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 2);
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("Trxcom", 0, -54);
    ctx.font = "bold 28px monospace";
    ctx.fillText("TRJG0926HENL", 0, -10);
    ctx.font = "600 26px monospace";
    ctx.fillText("China M 1904", 0, 28);
    ctx.restore();
  }), 32.05, pcbH + 6.75, -17.75, true);
  box(1.7, 13.5, 1.8, steelMat, 42.65, pcbH + 6.75, -24.85, true);
  box(1.7, 13.5, 1.8, steelMat, 42.65, pcbH + 6.75, -10.65, true);
  box(1.7, 2.2, 12.4, steelMat, 42.65, pcbH + 12.4, -17.75, true);
  box(1.7, 1.5, 12.4, steelMat, 42.65, pcbH + 0.75, -17.75, true);
  box(0.3, 9.8, 12.4, cavityMat, 41.9, pcbH + 6.4, -17.75);
  box(1.7, 0.35, 12.4, innerWallMat, 42.65, pcbH + 11.12, -17.75);
  box(1.7, 0.35, 12.4, innerWallMat, 42.65, pcbH + 1.68, -17.75);
  box(1.7, 9.8, 0.35, innerWallMat, 42.65, pcbH + 6.4, -23.78);
  box(1.7, 9.8, 0.35, innerWallMat, 42.65, pcbH + 6.4, -11.72);
  for (let i = 0; i < 8; i++) {
    const contact = box(3.2, 0.28, 0.8, goldMat, 41.9, pcbH + 10.15, -22.35 + i * 1.32);
    contact.rotation.z = 0.36;
  }
  const ledGreen = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.55 });
  const ledAmber = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.45 });
  for (const [ledMat, lz] of [[ledAmber, -23.7], [ledGreen, -11.8]]) {
    box(0.25, 2.3, 2.5, darkMat, 43.5, pcbH + 12.4, lz);
    box(0.2, 1.8, 2.0, ledMat, 43.58, pcbH + 12.4, lz);
  }

  // USB 3.0 (azul) e USB 2.0 (preto) — recortes triangulares de mola no topo revelando o plástico interno
  const usbStack = (cz, tongueMat, tongueCss) => {
    box(14.5, 15.0, 13.2, shellTop((ctx, w, h) => {
      ctx.strokeRect(18, 18, w - 36, h - 36);
      // Dois recortes triangulares/trapezoidais característicos no topo da blindagem USB
      for (const cy of [h * 0.28, h * 0.72]) {
        ctx.fillStyle = tongueCss;
        ctx.beginPath();
        ctx.moveTo(w - 135, cy - 36);
        ctx.lineTo(w - 32, cy - 18);
        ctx.lineTo(w - 32, cy + 18);
        ctx.lineTo(w - 135, cy + 36);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Aba metálica central de mola
        ctx.fillStyle = "#b8c0cc";
        ctx.fillRect(w - 120, cy - 10, 74, 20);
        ctx.strokeRect(w - 120, cy - 10, 74, 20);
      }
    }), 34.25, pcbH + 7.5, cz, true);
    box(2.0, 15.0, 0.8, steelMat, 42.5, pcbH + 7.5, cz - 6.2, true);
    box(2.0, 15.0, 0.8, steelMat, 42.5, pcbH + 7.5, cz + 6.2, true);
    box(2.0, 1.4, 11.6, steelMat, 42.5, pcbH + 0.7, cz, true);
    box(2.0, 2.2, 11.6, steelMat, 42.5, pcbH + 7.5, cz, true);
    box(2.0, 1.4, 11.6, steelMat, 42.5, pcbH + 14.3, cz, true);
    for (const py of [3.9, 11.1]) {
      box(0.3, 5.0, 11.6, cavityMat, 41.6, pcbH + py, cz);
      box(2.0, 0.35, 11.6, innerWallMat, 42.5, pcbH + py + 2.32, cz);
      box(2.0, 0.35, 11.6, innerWallMat, 42.5, pcbH + py - 2.32, cz);
      box(2.0, 5.0, 0.35, innerWallMat, 42.5, pcbH + py, cz - 5.62);
      box(2.0, 5.0, 0.35, innerWallMat, 42.5, pcbH + py, cz + 5.62);
      box(2.6, 1.6, 10.6, tongueMat, 41.0, pcbH + py - 0.55, cz);
      for (let i = 0; i < 4; i++) {
        box(0.9, 0.28, 1.5, goldMat, 41.85, pcbH + py + 0.38, cz - 3.9 + i * 2.6);
      }
    }
    for (const sz of [cz - 6.63, cz + 6.63]) {
      box(10, 0.4, 0.15, darkMat, 34.5, pcbH + 11.5, sz);
      box(10, 0.4, 0.15, darkMat, 34.5, pcbH + 3.5, sz);
    }
  };
  usbStack(1.0, matGlossPlastic(0x1d4ed8), "#1d4ed8");  // USB 3.0 azul
  usbStack(19.0, blackMat, "#161920");                 // USB 2.0 preto

  /* ---- Borda inferior (+Z): USB-C, 2× micro-HDMI dourados, jack A/V ---- */
  const brassShellMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.26, metalness: 0.88 });
  const smallPort = (cx, w, h, tongueW, tongueMat = blackMat, shellMat = steelMat) => {
    box(w, h, 6.3, shellMat, cx, pcbH + h / 2, 24.8, true);
    box(0.7, h, 1.2, shellMat, cx - (w / 2 - 0.35), pcbH + h / 2, 28.55, true);
    box(0.7, h, 1.2, shellMat, cx + (w / 2 - 0.35), pcbH + h / 2, 28.55, true);
    box(w - 1.4, 0.6, 1.2, shellMat, cx, pcbH + h - 0.3, 28.55, true);
    box(w - 1.4, 0.6, 1.2, shellMat, cx, pcbH + 0.3, 28.55, true);
    box(w - 1.4, h - 1.2, 0.25, cavityMat, cx, pcbH + h / 2, 28.0);
    box(tongueW, 0.55, 1.6, tongueMat, cx, pcbH + h / 2 - 0.1, 27.9);
  };
  // USB-C Power
  smallPort(-31.3, 8.9, 3.2, 5.8, blackMat, steelMat);
  box(3.2, 0.22, 1.0, darkMat, -33.2, pcbH + 3.24, 25.2);
  box(3.2, 0.22, 1.0, darkMat, -29.4, pcbH + 3.24, 25.2);
  // 2× Micro-HDMI (blindagem bronze/latão dourado como nas fotos reais)
  for (const hx of [-16.5, -3.0]) {
    smallPort(hx, 6.8, 3.0, 4.2, blackMat, brassShellMat);
    box(3.0, 0.28, 2.4, darkMat, hx, pcbH + 3.04, 25.2);
  }
  // Jack A/V 3.5 mm (corpo preto + cinta metálica prateada envolvendo a metade frontal)
  box(7.0, 5.8, 11.2, blackMat, 11.5, pcbH + 2.9, 22.4, true);
  box(7.25, 5.2, 5.2, steelMat, 11.5, pcbH + 3.25, 25.4, true); // cinta metálica envolvente
  const avTopCut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.4, 4.0), darkMat);
  avTopCut.position.set(11.5, pcbH + 5.95, 21.0);
  group.add(avTopCut);
  const avBarrel = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 3.2, 24), blackMat);
  avBarrel.rotation.x = Math.PI / 2;
  avBarrel.position.set(11.5, pcbH + 3.0, 29.0);
  avBarrel.castShadow = true;
  const avHole = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.6, 20), darkMat);
  avHole.rotation.x = Math.PI / 2;
  avHole.position.set(11.5, pcbH + 3.0, 30.62);
  group.add(avBarrel, avHole);

  /* ---- Header GPIO 2×20 + header PoE 2×2 ---- */
  box(20 * PITCH, 2.5, 5.08, blackMat, -10.0, pcbH + 1.25, -24.5, true);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 20; c++) {
      box(0.64, 8.5, 0.64, goldMat,
        -10.0 + (-9.5 + c) * PITCH, pcbH + 4.25, -24.5 + (-0.5 + r) * PITCH);
    }
  }
  box(5.08, 2.5, 5.08, blackMat, 11.9, pcbH + 1.25, -18.0, true);
  for (const dx of [-1.27, 1.27]) {
    for (const dz of [-1.27, 1.27]) {
      box(0.64, 8.5, 0.64, goldMat, 11.9 + dx, pcbH + 4.25, -18.0 + dz);
    }
  }

  /* ---- Chips principais ---- */
  // Blindagem metálica Wi-Fi/BT (aço inox brilhante com borda estampada)
  const rfCanMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.22, metalness: 0.92 });
  box(11.2, 2.3, 13.6, rfCanMat, -31.5, pcbH + 1.15, -14.0, true);
  box(10.0, 0.22, 12.4, new THREE.MeshStandardMaterial({ color: 0xc2c9d2, roughness: 0.28, metalness: 0.90 }), -31.5, pcbH + 2.34, -14.0);

  // Broadcom BCM2711 SoC com substrato + tampa metálica IHS escalonada/chanfrada
  const ihsRimMat = new THREE.MeshStandardMaterial({ color: 0xcfd5dd, roughness: 0.22, metalness: 0.90 });
  const ihsTopTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#c8cfd8";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(90,98,110,0.45)";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = "rgba(42,48,58,0.82)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = "bold 20px monospace";
    ctx.fillText("BROADCOM", 0, -28);
    ctx.font = "bold 17px monospace";
    ctx.fillText("2711ZPKFSB06B0T", 0, 0);
    ctx.font = "600 16px monospace";
    ctx.fillText("TE1933 P11", 0, 26);
    ctx.restore();
  });
  const ihsTopMat = new THREE.MeshStandardMaterial({ map: ihsTopTex, roughness: 0.26, metalness: 0.86 });
  box(15.2, 0.55, 15.2, matEpoxyBlack(), -14.9, pcbH + 0.275, -3.5, true);                 // substrato
  box(14.4, 1.15, 14.4, ihsRimMat, -14.9, pcbH + 1.12, -3.5, true);                        // borda IHS
  box(12.4, 0.65, 12.4, [ihsRimMat, ihsRimMat, ihsTopMat, ihsRimMat, ihsRimMat, ihsRimMat], -14.9, pcbH + 2.02, -3.5, true); // platô IHS

  // Micron LPDDR4 SDRAM (9FD77 / D9WHV rotacionado 90° como na foto)
  chip(10.0, 1.15, 14.8, 0.6, -3.5,
    chipTopTex("#181a20", "#b8c0cc", ["9FD77", "D9WHV", "MICRON"], 26, Math.PI / 2));
  // Broadcom BCM54213PE Gigabit PHY
  chip(6.0, 0.95, 6.0, 13.2, -9.0,
    chipTopTex("#17191f", "#c2c8d4", ["BCM54213", "PE"], 34));
  // VIA Labs VL805 USB 3.0 Host Controller
  chip(8.0, 1.05, 8.0, 13.8, 4.7,
    chipTopTex("#17191f", "#c7ccd6", ["VLI", "VL805-Q6"], 38));
  // MaxLinear MxL7704 PMIC
  chip(5.2, 0.9, 5.2, -33.5, 18.5,
    chipTopTex("#1d2026", "#c7ccd6", ["MxL", "7704"], 42));
  // Indutor blindado próximo ao RJ45 + indutor R47 próximo ao PMIC + diodo
  chip(3.8, 2.2, 5.4, 20.0, -4.5, chipTopTex("#24262c", "#e5e7eb", ["100"], 44));
  chip(4.2, 2.0, 4.2, -29.8, 15.2, chipTopTex("#24262c", "#e5e7eb", ["R47"], 48));
  box(3.4, 1.6, 5.0, matEpoxyBlack(), -25.2, pcbH + 0.8, 21.5, true); // diodo TVS próximo ao USB-C

  /* ---- Conectores de fita DSI (DISPLAY) e CSI (CAMERA) — corpo branco + trava preta ---- */
  const fpcWhiteMat = matMattePlastic(0xf1efe8);
  const fpcLatchMat = matMattePlastic(0x1f232a);
  const fpc = (cx, cz, len) => {
    // Corpo principal branco/marfim
    box(3.2, 4.8, len, fpcWhiteMat, cx, pcbH + 2.4, cz, true);
    // Trava superior móvel preta (pull-up latch)
    box(1.5, 5.3, len + 0.4, fpcLatchMat, cx - 0.55, pcbH + 2.75, cz, true);
    // Fileira de 15 terminais SMD prateados visíveis na base do conector
    const step = (len - 3.0) / 14;
    for (let i = 0; i < 15; i++) {
      box(1.2, 0.35, 0.45, leadMat, cx + 1.9, pcbH + 0.18, cz - (len - 3.0) / 2 + i * step);
    }
  };
  fpc(-39.3, -1.5, 22.0); // DSI DISPLAY
  fpc(1.8, 15.5, 20.0);   // CSI CAMERA

  /* ---- LEDs ACT/PWR, pads RUN/GLOBAL_EN, cristais e SMDs ---- */
  box(1.8, 0.8, 1.0, ledGreen, -40.3, pcbH + 0.4, 12.0);
  box(1.8, 0.8, 1.0, ledAmber, -40.3, pcbH + 0.4, 20.5);
  [-34.0, -31.5, -29.0].forEach((px) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.20, 18), goldMat);
    pad.position.set(px, pcbH + 0.10, 13.0);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.28, 14), darkMat);
    hole.position.set(px, pcbH + 0.12, 13.0);
    group.add(pad, hole);
  });
  box(3.2, 0.8, 2.5, metalMat, 16.0, pcbH + 0.4, 12.5);                  // cristal próximo ao VL805
  box(2.6, 0.7, 2.0, metalMat, 8.2, pcbH + 0.35, -13.5);                 // cristal do PHY


  /* ---- Face inferior: soquete microSD na borda esquerda ----
     A placa inteira sobe 1.9 mm para apoiar no soquete, como na real. */
  const inner = new THREE.Group();
  inner.add(...group.children);
  inner.position.y = 1.9;
  group.add(inner);
  const sdCage = buildMicroSdCage(-1);
  sdCage.position.set(-35.3, 0, 0);
  group.add(sdCage);

  group.userData = {
    kind: "raspberry_pi_4",
    package: "rpi_4b_85x56",
    label: "Raspberry Pi 4 Model B (85×56 mm)",
    pins: [
      { name: "5V",  x: -34.13, z: -23.23 },
      { name: "3V3", x: -34.13, z: -25.77 },
      { name: "GND", x: -29.05, z: -23.23 }
    ]
  };
  return group;
}

/* =========================================================================
   36. STM32F103C8T6 BLUE PILL (53.0 × 22.8 × 5.5 mm)
   ========================================================================= */
export function createStm32BluePill3D() {
  const group = new THREE.Group();
  // Datasheet STM32 Blue Pill: PCB azul 53.0 × 22.8 × 1.6 mm, 2×20 pinos (15.24 mm), jumpers BOOT0/1 amarelos, SWD 4 pinos 90°
  const pcbW = 53.0, pcbD = 22.8, pcbH = 1.6;
  const baseY = 5.8;

  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x0c4a9c));
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Micro-USB na borda -X
  const usb = buildMicroUsbPort(-1);
  usb.position.set(-pcbW / 2 + 1.8, baseY + pcbH, 0);
  group.add(usb);

  // Jumpers amarelos BOOT0 / BOOT1 (2×3 pinos com shunts amarelos característicos)
  const yellowMat = matGlossPlastic(0xeab308);
  for (const sz of [-3.2, -0.4]) {
    const shunt = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.8, 2.3), yellowMat);
    shunt.position.set(-15.5, baseY + pcbH + 2.4, sz);
    shunt.castShadow = true;
    group.add(shunt);
  }

  // Botão RESET retangular branco/prata
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.5, 3.6), matAluminum());
  rstBase.position.set(-15.0, baseY + pcbH + 0.75, 3.8);
  const rstCap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 1.8), matMattePlastic(0xf8fafc));
  rstCap.position.set(-15.0, baseY + pcbH + 1.7, 3.8);
  group.add(rstBase, rstCap);

  // CI STM32F103C8T6 LQFP-48 rotacionado a 45° no centro
  const mcu = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.4, 7.0), matEpoxyBlack());
  mcu.position.set(-1.5, baseY + pcbH + 0.7, 0);
  mcu.rotation.y = Math.PI / 4;
  group.add(mcu);

  // Cristal 8.000 MHz metálico oval + Cristal 32.768 kHz preto
  const xtal8 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 10.6), matAluminum());
  xtal8.position.set(7.5, baseY + pcbH + 1.7, 0);
  const xtal32 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 8.0), matEpoxyBlack());
  xtal32.position.set(13.2, baseY + pcbH + 1.1, 0);
  group.add(xtal8, xtal32);

  // LEDs PWR (vermelho) e PC13 (verde)
  const ledPwr = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.6, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 })
  );
  ledPwr.position.set(17.0, baseY + pcbH + 0.3, -3.5);
  const ledPc13 = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.6, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.7 })
  );
  ledPc13.position.set(17.0, baseY + pcbH + 0.3, 3.5);
  group.add(ledPwr, ledPc13);

  // Header SWD 4 pinos 90° na borda +X
  const swd = buildRightAngleHeaderZ(4, { dirX: 1, pinLen: 6.0 });
  swd.position.set(pcbW / 2 - 2.0, baseY + pcbH, 0);
  group.add(swd);

  // 2×20 pinos (15.24 mm entre fileiras -> z = ±7.62 mm)
  const pins = [];
  for (const [rowIdx, sz] of [[-1, -7.62], [1, 7.62]]) {
    const hdr = buildStraightHeader(20, { axis: "x", pinDown: 5.5, pinUp: pcbH + 0.7 });
    hdr.position.set(0, baseY, sz);
    group.add(hdr);
    for (let i = 0; i < 20; i++) {
      pins.push({ name: rowIdx < 0 ? `T${i + 1}` : `B${i + 1}`, x: (-9.5 + i) * PITCH, z: sz });
    }
  }

  group.userData = {
    kind: "stm32_bluepill",
    package: "stm32f103c8t6_bluepill",
    label: "STM32F103C8T6 Blue Pill (53×22.8 mm)",
    pins
  };
  return group;
}

/* =========================================================================
   37. MÓDULO LEITOR MICROSD SPI (42.0 × 24.0 × 5.0 mm — Catalex / HW-125)
   Baseado nas fotos reais: PCB azul com recorte lateral p/ dedo em +X,
   4 furos M2 vazados reais, header 6 pinos 90° em -X (GND..CS),
   regulador AMS1117-3.3 (SOT-223), level-shifter 74LVC125A (TSSOP-14)
   e gaiola MicroSD push-push metálica com 8 pinos SMD e recortes de mola.
   ========================================================================= */
export function createMicroSdModule3D() {
  const group = new THREE.Group();
  const pcbW = 42.0, pcbD = 24.0, pcbH = 1.6;
  const hw = pcbW / 2, hd = pcbD / 2;

  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe8, metalness: 0.92, roughness: 0.20 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd2dc, metalness: 0.90, roughness: 0.24 });
  const leadMat = matLeadMetal();
  const epoxMat = matEpoxyBlack();
  const darkMat = matHoleInterior();
  const mlccMat = new THREE.MeshStandardMaterial({ color: 0xb98c5a, roughness: 0.36, metalness: 0.08 });

  // 4 furos M2 vazados nos cantos (37.2 × 19.2 mm, Ø2.2 mm)
  const holes = [
    [-18.6, -9.6], [18.6, -9.6],
    [-18.6,  9.6], [18.6,  9.6]
  ];
  const holeR = 1.1;

  // Contorno da PCB com recorte reentrante na borda direita (+X) para o dedo empurrar o cartão MicroSD
  // (após rotateX(-PI/2): shape +Y → world -Z topo, portanto world z → shape y = -z)
  function makeMicroSdPcbShape() {
    const s = new THREE.Shape();
    s.moveTo(-hw, -hd);
    s.lineTo(hw, -hd);
    s.lineTo(hw, -6.4);
    s.lineTo(hw - 1.8, -5.2);
    s.lineTo(hw - 1.8,  5.2);
    s.lineTo(hw,  6.4);
    s.lineTo(hw,  hd);
    s.lineTo(-hw, hd);
    s.closePath();
    for (const [hx, hz] of holes) {
      const hp = new THREE.Path();
      hp.absarc(hx, -hz, holeR + 0.06, 0, Math.PI * 2, true);
      s.holes.push(hp);
    }
    return s;
  }

  const pcbGeo = new THREE.ExtrudeGeometry(makeMicroSdPcbShape(), { depth: pcbH, bevelEnabled: false, curveSegments: 16 });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0b58a6));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Serigrafia superior azul cobalto com trilhas, rótulos GND..CS e seta de inserção
  const pcbTex = makeCanvasTex(840, 480, (ctx, w, h) => {
    const sx = (xMm) => ((xMm + hw) / pcbW) * w;
    const sy = (zMm) => ((zMm + hd) / pcbD) * h;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#0d62b8");
    grad.addColorStop(1, "#08488c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Trilhas sutis ligando header SPI → LVC125A → MicroSD
    ctx.strokeStyle = "rgba(96, 180, 255, 0.28)";
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const z0 = -1.27 + i * 2.54;
      ctx.beginPath();
      ctx.moveTo(sx(-16.5), sy(z0));
      ctx.lineTo(sx(-11.0), sy(z0));
      ctx.lineTo(sx(-7.0), sy(3.6 + i * 1.4));
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(sx(-1.2), sy(2.8 + i * 1.2));
      ctx.lineTo(sx(4.5), sy(-4.0 + i * 1.7));
      ctx.stroke();
    }

    // Rótulos dos 6 pinos SPI (GND, VCC, MISO, MOSI, SCK, CS)
    const pinLabels = ["GND", "VCC", "MISO", "MOSI", "SCK", "CS"];
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    pinLabels.forEach((lbl, i) => {
      const pz = (-2.5 + i) * PITCH;
      ctx.fillText(lbl, sx(-15.8), sy(pz));
    });

    // Caixinhas de referência e designadores
    ctx.strokeStyle = "rgba(248,250,252,0.75)";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(-16.4), sy(-7.8), 6, sy(7.8) - sy(-7.8));

    // Seta branca de inserção do cartão no canto inferior direito (+X, +Z)
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx(19.6), sy(7.0));
    ctx.lineTo(sx(17.2), sy(7.0));
    ctx.moveTo(sx(18.2), sy(6.0));
    ctx.lineTo(sx(17.2), sy(7.0));
    ctx.lineTo(sx(18.2), sy(8.0));
    ctx.stroke();
  });

  const topSilkGeo = new THREE.ShapeGeometry(makeMicroSdPcbShape(), 16);
  const posAttr = topSilkGeo.attributes.position;
  const uvs = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2]     = (posAttr.getX(i) + hw) / pcbW;
    uvs[i * 2 + 1] = (posAttr.getY(i) + hd) / pcbD;
  }
  topSilkGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  topSilkGeo.rotateX(-Math.PI / 2);
  const topSilk = new THREE.Mesh(
    topSilkGeo,
    new THREE.MeshStandardMaterial({
      map: pcbTex,
      roughness: 0.36,
      metalness: 0.08
    })
  );
  topSilk.position.y = pcbH + 0.015;
  topSilk.receiveShadow = true;
  group.add(topSilk);

  // Anéis metalizados anulares vazados ao redor dos 4 furos M2
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 1.85, 0, Math.PI * 2, false);
  const ringHole = new THREE.Path();
  ringHole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  ringShape.holes.push(ringHole);
  const ringGeo = new THREE.ExtrudeGeometry(ringShape, { depth: pcbH + 0.08, bevelEnabled: false, curveSegments: 20 });
  ringGeo.rotateX(-Math.PI / 2);
  for (const [hx, hz] of holes) {
    const rMesh = new THREE.Mesh(ringGeo, silverMat);
    rMesh.position.set(hx, -0.04, hz);
    group.add(rMesh);
  }

  // 1) Header 6 pinos 90° na borda esquerda (-X): GND, VCC, MISO, MOSI, SCK, CS
  const hdr = buildRightAngleHeaderZ(6, { dirX: -1, pinLen: 6.4 });
  hdr.position.set(-pcbW / 2 + 2.8, pcbH, 0);
  group.add(hdr);

  // 2) Regulador de tensão AMS1117-3.3 (SOT-223) no topo esquerdo
  const regTex = makeCanvasTex(160, 96, (ctx, w, h) => {
    ctx.fillStyle = "#1b1e25";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText("AMS1117", w / 2, 40);
    ctx.font = "600 18px monospace";
    ctx.fillText("3.3  H19", w / 2, 68);
  });
  const regTopMat = new THREE.MeshStandardMaterial({ map: regTex, roughness: 0.48, metalness: 0.1 });
  const regX = -4.2, regZ = -5.4;
  const regBody = new THREE.Mesh(
    new THREE.BoxGeometry(6.5, 1.6, 3.5),
    [epoxMat, epoxMat, regTopMat, epoxMat, epoxMat, epoxMat]
  );
  regBody.position.set(regX, pcbH + 0.8, regZ);
  regBody.castShadow = true;
  // Aba metálica larga voltada para +Z (centro) e 3 terminais voltados para -Z (borda superior)
  const regTab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.38, 1.5), leadMat);
  regTab.position.set(regX, pcbH + 0.19, regZ + 2.35);
  group.add(regBody, regTab);
  for (const dx of [-2.3, 0, 2.3]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.35, 1.45), leadMat);
    leg.position.set(regX + dx, pcbH + 0.18, regZ - 2.3);
    group.add(leg);
  }

  // 3) CI Level-Shifter 74LVC125A (TSSOP-14) na metade inferior esquerda com 14 terminais
  const lvcTex = makeCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#1a1d24";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText("LVC125A", w / 2, 56);
    ctx.font = "16px monospace";
    ctx.fillText("828172", w / 2, 82);
  });
  const lvcTopMat = new THREE.MeshStandardMaterial({ map: lvcTex, roughness: 0.48, metalness: 0.1 });
  const lvcX = -4.2, lvcZ = 5.8;
  const lvcBody = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 1.05, 5.0),
    [epoxMat, epoxMat, lvcTopMat, epoxMat, epoxMat, epoxMat]
  );
  lvcBody.position.set(lvcX, pcbH + 0.525, lvcZ);
  lvcBody.castShadow = true;
  group.add(lvcBody);
  for (let i = 0; i < 7; i++) {
    const lz = lvcZ + (-3 + i) * 0.65;
    for (const side of [-1, 1]) {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.30), leadMat);
      pin.position.set(lvcX + side * 2.65, pcbH + 0.12, lz);
      group.add(pin);
    }
  }

  // 4) Capacitores MLCC e resistores SMD de apoio (posições reais das fotos)
  function addMlcc(x, z, rotY = 0) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 1.25), mlccMat);
    b.position.y = 0.425;
    const cL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.88, 1.28), leadMat);
    cL.position.set(-0.85, 0.44, 0);
    const cR = cL.clone();
    cR.position.x = 0.85;
    g.add(b, cL, cR);
    g.position.set(x, pcbH + 0.01, z);
    g.rotation.y = rotY;
    group.add(g);
  }
  function addRes0603(x, z, rotY = 0) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.85), epoxMat);
    b.position.y = 0.21;
    const cL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.88), leadMat);
    cL.position.set(-0.62, 0.22, 0);
    const cR = cL.clone();
    cR.position.x = 0.62;
    g.add(b, cL, cR);
    g.position.set(x, pcbH + 0.01, z);
    g.rotation.y = rotY;
    group.add(g);
  }
  addMlcc(-11.2, -9.2, 0);     // C2 próximo ao GND
  addMlcc(2.4, -7.2, 0);       // C3 saída 3.3V
  addMlcc(2.4, -5.0, 0);       // C4 saída 3.3V
  addMlcc(-10.2, 7.6, 0);      // C1 desacoplamento LVC125A
  addRes0603(-10.2, 5.4, 0);   // R1/R4
  addRes0603(1.6, 5.0, 0);     // R2
  addRes0603(1.6, 7.0, 0);     // R3

  // 5) Gaiola metálica MicroSD push-push detalhada na borda direita (+X)
  const cageG = new THREE.Group();
  const cW = 14.2, cH = 2.05, cD = 15.0;
  // Textura do topo com recorte estampado da trava em L (+X, -Z) e recorte de mola (+Z)
  const cageTopTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#d4dce6";
    ctx.fillRect(0, 0, w, h);
    // Borda sutil
    ctx.strokeStyle = "rgba(80,90,105,0.45)";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    // Recorte estampado em L (trava da mola push-push) no canto superior direito
    ctx.fillStyle = "#181b22";
    ctx.fillRect(w * 0.60, 8, w * 0.28, 18);
    ctx.fillRect(w * 0.60, 8, 14, 46);
    ctx.fillStyle = "#aeb6c2";
    ctx.fillRect(w * 0.65, 26, w * 0.22, 22);
    // Recorte lateral da mola na borda inferior esquerda da gaiola
    ctx.fillStyle = "#181b22";
    ctx.fillRect(w * 0.14, h - 26, w * 0.28, 22);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h - 10);
    ctx.lineTo(w * 0.40, h - 20);
    ctx.stroke();
  });
  const cageTopMat = new THREE.MeshStandardMaterial({ map: cageTopTex, metalness: 0.90, roughness: 0.22 });

  // Corpo principal da gaiola sem faces coplanares (paredes estritamente abaixo do teto)
  const roofH = 0.35;
  const wallH = cH - roofH;
  const sideT = 0.45;
  const backT = 0.60;
  const cageRoof = new THREE.Mesh(
    new THREE.BoxGeometry(cW, roofH, cD),
    [steelMat, steelMat, cageTopMat, steelMat, steelMat, steelMat]
  );
  cageRoof.position.set(0, cH - roofH / 2, 0);
  cageRoof.castShadow = true;
  const cageSideL = new THREE.Mesh(new THREE.BoxGeometry(cW - backT, wallH, sideT), steelMat);
  cageSideL.position.set(backT / 2, wallH / 2, -cD / 2 + sideT / 2);
  const cageSideR = new THREE.Mesh(new THREE.BoxGeometry(cW - backT, wallH, sideT), steelMat);
  cageSideR.position.set(backT / 2, wallH / 2, cD / 2 - sideT / 2);
  const cageBack = new THREE.Mesh(new THREE.BoxGeometry(backT, wallH, cD), steelMat);
  cageBack.position.set(-cW / 2 + backT / 2, wallH / 2, 0);
  const cageInterior = new THREE.Mesh(new THREE.BoxGeometry(cW - backT - 0.4, wallH - 0.08, cD - sideT * 2 - 0.1), darkMat);
  cageInterior.position.set(backT / 2 - 0.15, wallH / 2, 0);
  cageG.add(cageRoof, cageSideL, cageSideR, cageBack, cageInterior);

  // 8 terminais SMD prateados saindo da borda esquerda (-X) da gaiola MicroSD
  for (let i = 0; i < 8; i++) {
    const pz = -5.2 + i * 1.48;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.52), leadMat);
    pin.position.set(-cW / 2 - 0.45, 0.15, pz);
    cageG.add(pin);
  }
  // 4 abas laterais de solda da blindagem
  for (const sx of [-4.8, 4.2]) {
    for (const sz of [-1, 1]) {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.32, 0.9), leadMat);
      tab.position.set(sx, 0.16, sz * (cD / 2 + 0.35));
      cageG.add(tab);
    }
  }

  cageG.position.set(pcbW / 2 - cW / 2 - 1.4, pcbH, 0.3);
  group.add(cageG);

  const pinNames = ["GND", "VCC", "MISO", "MOSI", "SCK", "CS"];
  group.userData = {
    kind: "module_microsd",
    package: "module_microsd_42x24",
    label: "Módulo Leitor MicroSD SPI (42×24 mm)",
    pins: pinNames.map((name, i) => ({ name, x: -pcbW / 2 - 3.5, z: (-2.5 + i) * PITCH }))
  };
  return group;
}

/* =========================================================================
   38. MÓDULO BLUETOOTH HC-05 / HC-06 (37.3 × 15.5 × 4.5 mm)
   ========================================================================= */
export function createBluetoothHC053D() {
  const group = new THREE.Group();
  // Datasheet HC-05: PCB base azul 37.3 × 15.5 × 1.2 mm, placa filha verde 27.0 × 13.0 × 0.8 mm com antena zig-zag dourada, botão AT + header 6 pinos 90°
  const pcbW = 37.3, pcbD = 15.5, pcbH = 1.2;

  const basePcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x0d5296));
  basePcb.position.set(0, pcbH / 2, 0);
  basePcb.castShadow = true;
  basePcb.receiveShadow = true;
  group.add(basePcb);

  // Placa filha verde HC-05 (27.0 × 13.0 × 0.8 mm) com antena meander dourada em -X
  const subW = 27.0, subD = 13.0, subH = 0.8;
  const subTex = makeCanvasTex(384, 184, (ctx, w, h) => {
    ctx.fillStyle = "#16803c";
    ctx.fillRect(0, 0, w, h);
    // Antena PCB zigue-zague dourada no lado esquerdo (-X)
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(16, 150);
    for (let i = 0; i < 6; i++) {
      const x0 = 20 + i * 16;
      ctx.lineTo(x0, 26);
      ctx.lineTo(x0 + 8, 26);
      ctx.lineTo(x0 + 8, 150);
      ctx.lineTo(x0 + 16, 150);
    }
    ctx.stroke();
  });
  const subSide = matPcbSubstrate(0x16803c);
  const subTop = new THREE.MeshStandardMaterial({ map: subTex, roughness: 0.42, metalness: 0.10 });
  const subPcb = new THREE.Mesh(
    new THREE.BoxGeometry(subW, subH, subD),
    [subSide, subSide, subTop, subSide, subSide, subSide]
  );
  subPcb.position.set(-4.0, pcbH + subH / 2, 0);
  group.add(subPcb);

  // Pads castelados dourados nas laterais da placa filha
  const goldMat = matGoldMetal();
  for (let i = 0; i < 11; i++) {
    const px = -10.0 + i * 1.8;
    for (const sz of [-subD / 2, subD / 2]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.5), goldMat);
      pad.position.set(px, pcbH + subH / 2, sz);
      group.add(pad);
    }
  }

  // CI BC417 + Flash + Cristal 26 MHz sobre a placa filha
  const bc417 = new THREE.Mesh(new THREE.BoxGeometry(6.0, 1.0, 6.0), matEpoxyBlack());
  bc417.position.set(-1.5, pcbH + subH + 0.5, 0.5);
  const flash = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.0, 5.2), matEpoxyBlack());
  flash.position.set(5.6, pcbH + subH + 0.5, 0);
  const xtal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 2.5), matAluminum());
  xtal.position.set(-1.5, pcbH + subH + 0.45, -4.4);
  group.add(bc417, flash, xtal);

  // Mini botão AT + LED vermelho de status na base azul
  const atBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 3.4), matAluminum());
  atBase.position.set(12.2, pcbH + 0.7, 4.8);
  const atCap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.6, 14), matMattePlastic(0x161920));
  atCap.position.set(12.2, pcbH + 1.55, 4.8);
  const led = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.6, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.95 })
  );
  led.position.set(12.5, pcbH + 0.3, -4.8);
  group.add(atBase, atCap, led);

  // Header 6 pinos 90° na borda +X (STATE, RXD, TXD, GND, VCC, EN)
  const hdr = buildRightAngleHeaderZ(6, { dirX: 1, pinLen: 6.2 });
  hdr.position.set(pcbW / 2 - 2.0, pcbH, 0);
  group.add(hdr);

  const pinNames = ["STATE", "RXD", "TXD", "GND", "VCC", "EN"];
  group.userData = {
    kind: "module_hc05",
    package: "module_hc05_37x16",
    label: "Módulo Bluetooth HC-05 (37.3×15.5 mm)",
    pins: pinNames.map((name, i) => ({ name, x: pcbW / 2 + 4.0, z: (-2.5 + i) * PITCH }))
  };
  return group;
}

/* =========================================================================
   39. MÓDULO GPS NEO-6M c/ ANTENA CERÂMICA (36×26 mm + Antena 25×25 mm)
   ========================================================================= */
export function createGpsNeo6m3D() {
  const group = new THREE.Group();
  // Datasheet GY-NEO6MV2: PCB azul 36.0 × 26.0 × 1.6 mm, 4× M3 (30.5 × 20.5 mm), u-blox NEO-6M (16×12.2 mm), antena cerâmica 25×25×7 mm
  const pcbW = 36.0, pcbD = 26.0, pcbH = 1.6;
  const pcbX = -15.0; // desloca placa para -X e antena cerâmica para +X para caberem juntas lado a lado

  // PCB azul com 4 furos M3 vazados reais nos cantos da placa principal (30.5 × 20.5 mm)
  const pcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, centerX: pcbX, color: 0x0d5296,
    holes: [
      [-15.25, -10.25, 1.55, 2.4], [15.25, -10.25, 1.55, 2.4],
      [-15.25,  10.25, 1.55, 2.4], [15.25,  10.25, 1.55, 2.4]
    ]
  });
  group.add(pcb);

  // Módulo u-blox NEO-6M (blindagem metálica 16.0 × 12.2 × 2.4 mm com silkscreen u-blox)
  const ubloxTex = makeCanvasTex(256, 196, (ctx, w, h) => {
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(38, 38, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("u-blox", 58, 46);
    ctx.font = "bold 22px monospace";
    ctx.fillText("NEO-6M-0-001", 26, 98);
    // Mini QR estilizado
    ctx.fillRect(184, 116, 46, 46);
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(194, 126, 10, 10);
    ctx.fillRect(210, 142, 10, 10);
  });
  const ubloxSide = matAluminum();
  const ubloxTop = new THREE.MeshStandardMaterial({ map: ubloxTex, metalness: 0.72, roughness: 0.30 });
  const ublox = new THREE.Mesh(
    new THREE.BoxGeometry(16.0, 2.4, 12.2),
    [ubloxSide, ubloxSide, ubloxTop, ubloxSide, ubloxSide, ubloxSide]
  );
  ublox.position.set(pcbX - 1.0, pcbH + 1.2, 0);
  ublox.castShadow = true;
  group.add(ublox);

  // Bateria backup MS621FE (Ø6.8 × 2.1 mm) + EEPROM + Conector U.FL dourado
  const batt = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.1, 20), matLeadMetal());
  batt.position.set(pcbX + 9.5, pcbH + 1.05, -7.2);
  const eeprom = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.3, 4.0), matEpoxyBlack());
  eeprom.position.set(pcbX - 1.5, pcbH + 0.65, -9.2);
  const ufl = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.2, 3.0), matGoldMetal());
  ufl.position.set(pcbX + 12.5, pcbH + 0.6, 5.5);
  group.add(batt, eeprom, ufl);

  // 4 pads de interface UART (VCC, RX, TX, GND) na borda -X
  const goldMat = matGoldMetal();
  const pinNames = ["VCC", "RX", "TX", "GND"];
  const pins = pinNames.map((name, i) => {
    const px = pcbX - pcbW / 2 + 2.5;
    const pz = (-1.5 + i) * PITCH;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, pcbH + 0.08, 12), goldMat);
    pad.position.set(px, pcbH / 2, pz);
    group.add(pad);
    return { name, x: px, z: pz };
  });

  // Antena Cerâmica Patch 25.0 × 25.0 × 7.0 mm posicionada ao lado (+X)
  const antX = 21.0;
  const antBase = new THREE.Mesh(new THREE.BoxGeometry(25.0, 1.4, 25.0), matPcbSubstrate(0x15803d));
  antBase.position.set(antX, 0.7, 0);
  antBase.castShadow = true;
  const ceramic = new THREE.Mesh(new THREE.BoxGeometry(23.5, 5.2, 23.5), matMattePlastic(0xe5cfa0));
  ceramic.position.set(antX, 1.4 + 2.6, 0);
  ceramic.castShadow = true;
  const patchTop = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.25, 19.0), matMattePlastic(0xf8fafc));
  patchTop.position.set(antX, 1.4 + 5.2 + 0.125, 0);
  const feedPin = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 16), matLeadMetal());
  feedPin.position.set(antX, 1.4 + 5.2 + 0.25 + 0.15, 0);
  group.add(antBase, ceramic, patchTop, feedPin);

  // Cabo coaxial preto curvado ligando o U.FL da placa à antena cerâmica
  const coaxCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(pcbX + 12.5, pcbH + 1.2, 5.5),
    new THREE.Vector3(pcbX + 18.0, pcbH + 3.5, 7.0),
    new THREE.Vector3(antX - 14.5, 2.8, 4.5),
    new THREE.Vector3(antX - 12.5, 1.4, 0)
  ]);
  const coax = new THREE.Mesh(new THREE.TubeGeometry(coaxCurve, 20, 0.55, 8, false), matMattePlastic(0x161920));
  group.add(coax);

  group.userData = {
    kind: "module_gps_neo6m",
    package: "gy_neo6mv2_with_antenna",
    label: "Módulo GPS NEO-6M c/ Antena Cerâmica",
    pins
  };
  return group;
}
