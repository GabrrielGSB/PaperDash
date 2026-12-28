/* =========================================================================
   SPICE Studio 3D — displays-and-hmi.js
   Lote 3: Displays, HMI & Áudio de Painel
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

/** Cria uma arruela / porca sextavada em extrusão (centrada em Y = 0..h) */
function buildHexNut(flatToFlat, height, boreR, mat) {
  const r = flatToFlat / Math.sqrt(3);
  const s = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  if (boreR > 0.2) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Cria uma arruela plana circular (Y = 0..h) */
function buildFlatWasher(outerR, innerR, height, mat) {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false, curveSegments: 28 });
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

/** Fileira de pinos header 2.54 mm a 90° (saindo na direção dirX = -1 ou +1, ao longo de Z) */
function buildRightAngleHeaderZ(count, { dirX = -1, pinLen = 6.0, shroudColor = 0x161920 } = {}) {
  const g = new THREE.Group();
  const baseMat = matMattePlastic(shroudColor);
  const pinMat = matGoldMetal();
  const totalZ = count * PITCH;
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, totalZ), baseMat);
  base.position.set(dirX * 1.25, 1.25, 0);
  g.add(base);

  const startZ = -((count - 1) * PITCH) / 2;
  for (let i = 0; i < count; i++) {
    const pz = startZ + i * PITCH;
    // Parte horizontal saindo em dirX
    const hPin = new THREE.Mesh(new THREE.BoxGeometry(pinLen, 0.64, 0.64), pinMat);
    hPin.position.set(dirX * (2.5 + pinLen / 2 - 0.8), 1.25, pz);
    // Parte vertical descendo até a PCB
    const vPin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 2.6, 0.64), pinMat);
    vPin.position.set(0, 0.2, pz);
    g.add(hPin, vPin);
  }
  return g;
}

/** Fileira de pinos header 2.54 mm verticais (ao longo de Z ou X, descendo em -Y) */
function buildStraightHeader(count, { axis = "z", pinDown = 5.5, pinUp = 1.0, shroudColor = 0x161920, shroudBelow = true } = {}) {
  const g = new THREE.Group();
  const baseMat = matMattePlastic(shroudColor);
  const pinMat = matGoldMetal();
  const len = count * PITCH;
  const shroudGeo = axis === "z"
    ? new THREE.BoxGeometry(2.5, 2.5, len)
    : new THREE.BoxGeometry(len, 2.5, 2.5);
  const shroud = new THREE.Mesh(shroudGeo, baseMat);
  shroud.position.y = shroudBelow ? -1.25 : 1.25;
  g.add(shroud);

  const start = -((count - 1) * PITCH) / 2;
  const totalPinH = pinDown + pinUp;
  for (let i = 0; i < count; i++) {
    const pos = start + i * PITCH;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, totalPinH, 0.64), pinMat);
    if (axis === "z") pin.position.set(0, pinUp - totalPinH / 2, pos);
    else pin.position.set(pos, pinUp - totalPinH / 2, 0);
    g.add(pin);
  }
  return g;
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

/** Gaiola metálica padrão de cartão SD (para traseira de TFT 1.8" e 2.4") */
function buildFullSdCardCage() {
  const g = new THREE.Group();
  const w = 28.0, h = 2.6, d = 25.5;
  const metalMat = matAluminum();
  const darkMat = matHoleInterior();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metalMat);
  shell.position.y = -h / 2;
  shell.castShadow = true;
  g.add(shell);
  // Fenda de inserção do cartão SD voltada para -X
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 24.2), darkMat);
  slot.position.set(-w / 2 - 0.05, -h / 2, 0);
  g.add(slot);
  // 9 pinos SMD na borda oposta (+X)
  const leadMat = matLeadMetal();
  for (let i = 0; i < 9; i++) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.8), leadMat);
    pin.position.set(w / 2 + 0.5, -0.25, -10.0 + i * 2.5);
    g.add(pin);
  }
  return g;
}

/* =========================================================================
   19. DISPLAY 7-SEG 4 DÍGITOS TM1637 (42.0 × 24.0 × 12.0 mm)
   ========================================================================= */
const SEG_MAP = {
  "0": [1, 1, 1, 1, 1, 1, 0],
  "1": [0, 1, 1, 0, 0, 0, 0],
  "2": [1, 1, 0, 1, 1, 0, 1],
  "3": [1, 1, 1, 1, 0, 0, 1],
  "4": [0, 1, 1, 0, 0, 1, 1],
  "5": [1, 0, 1, 1, 0, 1, 1],
  "6": [1, 0, 1, 1, 1, 1, 1],
  "7": [1, 1, 1, 0, 0, 0, 0],
  "8": [1, 1, 1, 1, 1, 1, 1],
  "9": [1, 1, 1, 1, 0, 1, 1],
  "-": [0, 0, 0, 0, 0, 0, 1],
  " ": [0, 0, 0, 0, 0, 0, 0],
  "A": [1, 1, 1, 0, 1, 1, 1],
  "b": [0, 0, 1, 1, 1, 1, 1],
  "C": [1, 0, 0, 1, 1, 1, 0],
  "d": [0, 1, 1, 1, 1, 0, 1],
  "E": [1, 0, 0, 1, 1, 1, 1],
  "F": [1, 0, 0, 0, 1, 1, 1],
  "H": [0, 1, 1, 0, 1, 1, 1],
  "P": [1, 1, 0, 0, 1, 1, 1]
};

function drawTm1637Face(ctx, w, h, text = "12:34", color = "#ff2a2a") {
  ctx.fillStyle = "#14161a";
  ctx.fillRect(0, 0, w, h);

  const hasColon = text.includes(":");
  const clean = text.replace(":", "").padStart(4, " ").slice(0, 4);

  const drawSeg = (x, y, sw, sh, on) => {
    ctx.fillStyle = on ? color : "#26282e";
    ctx.beginPath();
    if (sw > sh) {
      // horizontal
      const t = sh / 2;
      ctx.moveTo(x + t, y);
      ctx.lineTo(x + sw - t, y);
      ctx.lineTo(x + sw, y + t);
      ctx.lineTo(x + sw - t, y + sh);
      ctx.lineTo(x + t, y + sh);
      ctx.lineTo(x, y + t);
    } else {
      // vertical
      const t = sw / 2;
      ctx.moveTo(x + t, y);
      ctx.lineTo(x + sw, y + t);
      ctx.lineTo(x + sw, y + sh - t);
      ctx.lineTo(x + t, y + sh);
      ctx.lineTo(x, y + sh - t);
      ctx.lineTo(x, y + t);
    }
    ctx.closePath();
    ctx.fill();
  };

  const centers = [82, 192, 320, 430];
  const dw = 68, dh = 138, th = 14;
  for (let i = 0; i < 4; i++) {
    const ch = clean[i] || " ";
    const segs = SEG_MAP[ch] || SEG_MAP[ch.toUpperCase()] || SEG_MAP[" "];
    const cx = centers[i];
    const x0 = cx - dw / 2;
    const y0 = (h - dh) / 2;
    const halfH = (dh - th) / 2;
    // a, b, c, d, e, f, g
    drawSeg(x0 + th * 0.5, y0, dw - th, th, segs[0]);
    drawSeg(x0 + dw - th, y0 + th * 0.5, th, halfH - th * 0.4, segs[1]);
    drawSeg(x0 + dw - th, y0 + halfH + th * 0.6, th, halfH - th * 0.4, segs[2]);
    drawSeg(x0 + th * 0.5, y0 + dh - th, dw - th, th, segs[3]);
    drawSeg(x0, y0 + halfH + th * 0.6, th, halfH - th * 0.4, segs[4]);
    drawSeg(x0, y0 + th * 0.5, th, halfH - th * 0.4, segs[5]);
    drawSeg(x0 + th * 0.5, y0 + halfH, dw - th, th, segs[6]);
  }

  // Dois-pontos central (:)
  ctx.fillStyle = hasColon ? color : "#26282e";
  for (const dy of [-26, 26]) {
    ctx.beginPath();
    ctx.arc(256, h / 2 + dy, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createDisplayTM16373D({ text = "12:34", color = "#ff2a2a" } = {}) {
  const group = new THREE.Group();
  // Datasheet TM1637 4-digit module: PCB 42.0 × 24.0 × 1.6 mm, 4× M2 em 38.0 × 20.0 mm, bloco 3642BS 30.0 × 14.0 × 7.2 mm
  const pcbW = 42.0, pcbD = 24.0, pcbH = 1.6;
  const baseY = 2.0; // folga para o CI TM1637 SOP-20 montado na face traseira

  const pcbTex = makeCanvasTex(512, 292, (ctx, w, h) => {
    ctx.fillStyle = "#0e4d92";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px monospace";
    const labels = ["CLK", "DIO", "VCC", "GND"];
    labels.forEach((lb, idx) => {
      ctx.fillText(lb, 42, 92 + idx * 35);
    });
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("TM1637", w - 110, 32);
  });
  const pcbSideMat = matPcbSubstrate(0x0e4d92);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.42, metalness: 0.08 });
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M2 (38.0 × 20.0 mm, Ø2.2 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 19.0, baseY + pcbH / 2, sz * 10.0, pcbH, 1.1, 1.9);
    }
  }

  // Bloco LED 3642BS (30.0 × 14.0 × 7.2 mm) — paredes brancas e face frontal preta com segmentos
  const dispW = 30.0, dispD = 14.0, dispH = 7.2;
  const dispX = 2.5;
  const whiteMat = matMattePlastic(0xf1f5f9);

  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 512;
  faceCanvas.height = 240;
  const faceCtx = faceCanvas.getContext("2d");
  drawTm1637Face(faceCtx, 512, 240, text, color);
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    emissiveMap: faceTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.05
  });

  const dispBox = new THREE.Mesh(
    new THREE.BoxGeometry(dispW, dispH, dispD),
    [whiteMat, whiteMat, faceMat, whiteMat, whiteMat, whiteMat]
  );
  dispBox.position.set(dispX, baseY + pcbH + dispH / 2, 0);
  dispBox.castShadow = true;
  dispBox.receiveShadow = true;
  group.add(dispBox);

  // Header 4 pinos 90° na borda esquerda (-X)
  const hdr = buildRightAngleHeaderZ(4, { dirX: -1, pinLen: 6.2 });
  hdr.position.set(-pcbW / 2 + 1.8, baseY + pcbH, 0);
  group.add(hdr);

  // CI TM1637 SOP-20 na face traseira da PCB
  const ic = new THREE.Mesh(new THREE.BoxGeometry(12.8, 1.8, 7.5), matEpoxyBlack());
  ic.position.set(2.0, baseY - 0.9, 0);
  group.add(ic);

  const setText = (nextText = "12:34") => {
    drawTm1637Face(faceCtx, 512, 240, String(nextText), color);
    faceTex.needsUpdate = true;
  };

  group.userData = {
    kind: "display_tm1637",
    package: "module_tm1637_42x24",
    label: "Display 7-Seg 4 Dígitos TM1637 (42×24 mm)",
    pins: [
      { name: "CLK", x: -pcbW / 2 - 4.0, z: -1.5 * PITCH },
      { name: "DIO", x: -pcbW / 2 - 4.0, z: -0.5 * PITCH },
      { name: "VCC", x: -pcbW / 2 - 4.0, z: 0.5 * PITCH },
      { name: "GND", x: -pcbW / 2 - 4.0, z: 1.5 * PITCH }
    ],
    setText
  };
  return group;
}

/* =========================================================================
   20. DISPLAY LCD 20×4 I2C (2004A — 98.0 × 60.0 × 13.5 mm + mochila I2C)
   ========================================================================= */
function drawLcd20x4Canvas(ctx, w, h, variant, lines) {
  const isGreen = variant === "green";
  ctx.fillStyle = isGreen ? "#94c11f" : "#1246a8";
  ctx.fillRect(0, 0, w, h);

  // Grade sutil das 20×4 células de caracteres
  const cols = 20, rows = 4;
  const padX = 22, padY = 18;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;
  ctx.fillStyle = isGreen ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.07)";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(padX + c * cellW + 2, padY + r * cellH + 3, cellW - 4, cellH - 6);
    }
  }

  ctx.fillStyle = isGreen ? "#101c08" : "#eff6ff";
  ctx.font = "bold 28px monospace";
  ctx.textBaseline = "middle";
  for (let r = 0; r < rows; r++) {
    const str = String(lines[r] || "").slice(0, 20);
    for (let c = 0; c < str.length; c++) {
      ctx.fillText(str[c], padX + c * cellW + 4, padY + (r + 0.5) * cellH);
    }
  }
}

export function createLcd20x43D({
  variant = "blue",
  lines = ["PaperDash 3D Studio ", "LCD 20x4 I2C (2004A)", "Addr: 0x27  VDD:5.0V", "Status: READY  [OK] "]
} = {}) {
  const group = new THREE.Group();
  // Datasheet 2004A: PCB 98.0 × 60.0 × 1.6 mm, 4× M3 em 93.0 × 55.0 mm, moldura 98.0 × 40.0 × 9.5 mm, janela 76.0 × 25.2 mm
  const pcbW = 98.0, pcbD = 60.0, pcbH = 1.6;
  const baseY = 7.2; // folga inferior para a mochila I2C PCF8574 + trimpot de contraste acima de y = 0

  const pcbMat = matPcbSubstrate(variant === "green" ? 0x166534 : 0x14532d);
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x111318, metalness: 0.72, roughness: 0.34 });
  const diffuserMat = matMattePlastic(0xf1f5f9);
  const goldMat = matGoldMetal();

  // 1) PCB FR4 verde
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), pcbMat);
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M3 nos cantos (93.0 × 55.0 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 46.5, baseY + pcbH / 2, sz * 27.5, pcbH, 1.6, 2.8);
    }
  }

  // 2) Difusor acrílico branco do backlight + bloco lateral dos LEDs
  const diffH = 2.6;
  const diff = new THREE.Mesh(new THREE.BoxGeometry(88.0, diffH, 38.4), diffuserMat);
  diff.position.set(0, baseY + pcbH + diffH / 2, 0);
  group.add(diff);

  // 3) Moldura metálica preta estampada (98.0 × 40.0 × 9.5 mm) formando janela real de 76.0 × 25.2 mm
  const bzW = 98.0, bzD = 40.0, bzH = 7.0;
  const winW = 76.0, winD = 25.2;
  const bzY = baseY + pcbH + diffH + bzH / 2;
  const sideBarW = (bzW - winW) / 2;
  const tbBarD = (bzD - winD) / 2;

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(bzW, bzH, tbBarD), bezelMat);
  topBar.position.set(0, bzY, -(winD + tbBarD) / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(bzW, bzH, tbBarD), bezelMat);
  botBar.position.set(0, bzY, (winD + tbBarD) / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(sideBarW, bzH, winD), bezelMat);
  leftBar.position.set(-(winW + sideBarW) / 2, bzY, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(sideBarW, bzH, winD), bezelMat);
  rightBar.position.set((winW + sideBarW) / 2, bzY, 0);
  [topBar, botBar, leftBar, rightBar].forEach((m) => { m.castShadow = true; m.receiveShadow = true; group.add(m); });

  // 4) Tela LCD 20x4 retroiluminada
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 640;
  screenCanvas.height = 220;
  const screenCtx = screenCanvas.getContext("2d");
  drawLcd20x4Canvas(screenCtx, 640, 220, variant, lines);
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;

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
  screen.position.set(0, baseY + pcbH + diffH + bzH - 1.2, 0);
  group.add(screen);

  // 5) 16 pads de solda no canto superior esquerdo (conectando à mochila I2C traseira)
  const startX = -41.0;
  const headerZ = -27.5;
  for (let i = 0; i < 16; i++) {
    const px = startX + i * PITCH;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, pcbH + 0.08, 12), goldMat);
    pad.position.set(px, baseY + pcbH / 2, headerZ);
    group.add(pad);
  }

  // 6) Mochila I2C PCF8574 traseira (41.5 × 19.0 × 1.6 mm) + trimpot azul de contraste + header 4 pinos 90°
  const bpW = 41.5, bpD = 19.0, bpH = 1.6;
  const bpX = startX + 7.5 * PITCH;
  const bpZ = headerZ + 7.2;
  const bpY = baseY - 2.2;
  const bpBoard = new THREE.Mesh(new THREE.BoxGeometry(bpW, bpH, bpD), matPcbSubstrate(0x161920));
  bpBoard.position.set(bpX, bpY, bpZ);
  group.add(bpBoard);

  // Trimpot azul de contraste na mochila I2C
  const trimpot = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.0, 9.5), matGlossPlastic(0x1d4ed8));
  trimpot.position.set(bpX + 8.0, bpY - bpH / 2 - 2.0, bpZ + 1.5);
  const trimCross = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 16), matMattePlastic(0xe2e8f0));
  trimCross.position.set(bpX + 8.0, bpY - bpH / 2 - 4.05, bpZ + 1.5);
  group.add(trimpot, trimCross);

  // CI PCF8574T SOIC-16 na mochila
  const pcfIc = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.5, 4.2), matEpoxyBlack());
  pcfIc.position.set(bpX - 6.0, bpY - bpH / 2 - 0.75, bpZ + 1.5);
  group.add(pcfIc);

  // Header I2C 4 pinos 90° saindo à esquerda (-X)
  const i2cHdr = buildRightAngleHeaderZ(4, { dirX: -1, pinLen: 6.5 });
  i2cHdr.position.set(bpX - bpW / 2 + 1.2, bpY - bpH / 2 - 2.2, bpZ + 1.0);
  group.add(i2cHdr);

  const setText = (...newLines) => {
    const arr = Array.isArray(newLines[0]) ? newLines[0] : newLines;
    drawLcd20x4Canvas(screenCtx, 640, 220, variant, arr);
    screenTex.needsUpdate = true;
  };

  group.userData = {
    kind: "lcd_20x4_i2c",
    package: `lcd_20x4_${variant}`,
    label: `Display LCD 20×4 I2C (${variant === "green" ? "Verde/Preto" : "Azul/Branco"})`,
    pins: [
      { name: "GND", x: bpX - bpW / 2 - 5.0, z: bpZ + 1.0 - 1.5 * PITCH },
      { name: "VCC", x: bpX - bpW / 2 - 5.0, z: bpZ + 1.0 - 0.5 * PITCH },
      { name: "SDA", x: bpX - bpW / 2 - 5.0, z: bpZ + 1.0 + 0.5 * PITCH },
      { name: "SCL", x: bpX - bpW / 2 - 5.0, z: bpZ + 1.0 + 1.5 * PITCH }
    ],
    setText
  };
  return group;
}

/* =========================================================================
   21. DISPLAY OLED 1.3" I2C SH1106 (35.4 × 33.5 × 4.3 mm)
   ========================================================================= */
function drawOled130Canvas(ctx, w, h, lines) {
  ctx.fillStyle = "#030712";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = "#e0f2fe";
  ctx.font = "bold 28px monospace";
  ctx.fillText(lines[0] || 'OLED 1.3" SH1106', 22, 46);

  ctx.strokeStyle = "rgba(56,189,248,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 64);
  ctx.lineTo(w - 18, 64);
  ctx.stroke();

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 24px monospace";
  ctx.fillText(lines[1] || "128x64 I2C 0x3C", 22, 102);
  ctx.fillText(lines[2] || "TEMP: 26.4 C", 22, 140);
}

export function createOled1303D({ lines = ['OLED 1.3" SH1106', "128x64 I2C 0x3C", "VDD: 3.3V  [OK]"] } = {}) {
  const group = new THREE.Group();
  // Datasheet SH1106 1.3": PCB 35.4 × 33.5 × 1.6 mm, 4× M2 em 30.4 × 28.5 mm, vidro 34.5 × 23.0 × 1.5 mm, área ativa 30.0 × 15.0 mm
  const pcbW = 35.4, pcbD = 33.5, pcbH = 1.6;
  const baseY = 6.2; // folga para o header 4 pinos vertical abaixo da PCB

  const pcbTex = makeCanvasTex(384, 364, (ctx, w, h) => {
    ctx.fillStyle = "#0c4a8c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 18px monospace";
    ctx.textAlign = "center";
    const pinLbls = ["VDD", "GND", "SCK", "SDA"];
    pinLbls.forEach((lb, i) => {
      ctx.fillText(lb, w / 2 - 48 + i * 32, 54);
    });
  });
  const pcbSideMat = matPcbSubstrate(0x0c4a8c);
  const pcbTopMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.42, metalness: 0.08 });

  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(pcbW, pcbH, pcbD),
    [pcbSideMat, pcbSideMat, pcbTopMat, pcbSideMat, pcbSideMat, pcbSideMat]
  );
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M2 nos cantos (30.4 × 28.5 mm, Ø2.2 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 15.2, baseY + pcbH / 2, sz * 14.25, pcbH, 1.1, 2.0);
    }
  }

  // Painel de vidro preto fino (34.5 × 23.0 × 1.5 mm)
  const glassW = 34.5, glassD = 23.0, glassH = 1.5;
  const glassZ = 1.6;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x090b10,
    roughness: 0.10,
    metalness: 0.10,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06
  });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(glassW, glassH, glassD), glassMat);
  glass.position.set(0, baseY + pcbH + glassH / 2, glassZ);
  glass.castShadow = true;
  group.add(glass);

  // Área ativa 30.0 × 15.0 mm (128×64)
  const scrCanvas = document.createElement("canvas");
  scrCanvas.width = 384;
  scrCanvas.height = 192;
  const scrCtx = scrCanvas.getContext("2d");
  drawOled130Canvas(scrCtx, 384, 192, lines);
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  scrTex.anisotropy = 4;

  const scrMat = new THREE.MeshStandardMaterial({
    map: scrTex,
    emissiveMap: scrTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.92,
    roughness: 0.12
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(30.0, 15.0), scrMat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(0, baseY + pcbH + glassH + 0.04, glassZ - 0.8);
  group.add(screen);

  // Cabo flat FPC cobre-laranja dobrando na borda inferior (+Z)
  const fpcMat = matCopper();
  const fpcTop = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.25, 3.6), fpcMat);
  fpcTop.position.set(0, baseY + pcbH + 0.18, glassZ + glassD / 2 + 1.5);
  const fpcBend = new THREE.Mesh(new THREE.BoxGeometry(12.0, pcbH + 0.6, 0.35), fpcMat);
  fpcBend.position.set(0, baseY + pcbH / 2, pcbD / 2 + 0.15);
  group.add(fpcTop, fpcBend);

  // Header 4 pinos (-Z edge, shroud rente à face inferior da PCB)
  const hdrZ = -14.25;
  const hdr = buildStraightHeader(4, { axis: "x", pinDown: 6.0, pinUp: pcbH + 0.8 });
  hdr.position.set(0, baseY, hdrZ);
  group.add(hdr);

  const setText = (...newLines) => {
    const arr = Array.isArray(newLines[0]) ? newLines[0] : newLines;
    drawOled130Canvas(scrCtx, 384, 192, arr);
    scrTex.needsUpdate = true;
  };

  group.userData = {
    kind: "oled_130_i2c",
    package: "oled_130_sh1106",
    label: 'Display OLED 1.3" I2C (SH1106)',
    pins: [
      { name: "VDD", x: -1.5 * PITCH, z: hdrZ },
      { name: "GND", x: -0.5 * PITCH, z: hdrZ },
      { name: "SCK", x: 0.5 * PITCH, z: hdrZ },
      { name: "SDA", x: 1.5 * PITCH, z: hdrZ }
    ],
    setText
  };
  return group;
}

/* =========================================================================
   22. DISPLAY TFT 1.8" SPI ST7735 (55.0 × 34.5 × 6.5 mm)
   ========================================================================= */
function drawTftScreenCanvas(ctx, w, h, title, subtitle) {
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, w, h);
  // Barra de cabeçalho
  ctx.fillStyle = "#1d4ed8";
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px monospace";
  ctx.fillText(title, 16, 31);

  // Subtítulo + grade de osciloscópio colorida
  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 18px monospace";
  ctx.fillText(subtitle, 16, 74);

  const gx = 16, gy = 92, gw = w - 32, gh = h - 134;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.strokeRect(gx, gy, gw, gh);
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(gx, gy + (gh * i) / 4);
    ctx.lineTo(gx + gw, gy + (gh * i) / 4);
    ctx.stroke();
  }
  // Forma de onda senoide verde/ciano
  ctx.strokeStyle = "#22d3ee";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= gw; x += 4) {
    const t = (x / gw) * Math.PI * 4;
    const py = gy + gh / 2 - Math.sin(t) * (gh * 0.36);
    if (x === 0) ctx.moveTo(gx + x, py);
    else ctx.lineTo(gx + x, py);
  }
  ctx.stroke();

  // Rodapé RGB
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(16, h - 30, 80, 16);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(108, h - 30, 80, 16);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(200, h - 30, 80, 16);
}

export function createTft18ST77353D({ title = 'TFT 1.8" ST7735', subtitle = "128x160 RGB SPI" } = {}) {
  const group = new THREE.Group();
  // Datasheet TFT 1.8" SPI: PCB vermelha 55.0 × 34.5 × 1.6 mm, 4× M3 em 49.0 × 28.5 mm, janela ativa 35.0 × 28.0 mm
  const pcbW = 55.0, pcbD = 34.5, pcbH = 1.6;
  const baseY = 6.2; // espaço para gaiola metálica SD traseira e header SPI 8 pinos

  const pcbMat = matPcbSubstrate(0xb91c1c);
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), pcbMat);
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M3 nos cantos (49.0 × 28.5 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 24.5, baseY + pcbH / 2, sz * 14.25, pcbH, 1.5, 2.5);
    }
  }

  // Moldura do display (44.0 × 32.0 × 2.2 mm) + vidro preto + janela ativa 35.0 × 28.0 mm
  const dispX = -1.5;
  const frameMat = matMattePlastic(0xf8fafc);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0e14, roughness: 0.12, clearcoat: 0.85 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(44.0, 2.0, 32.0), frameMat);
  frame.position.set(dispX, baseY + pcbH + 1.0, 0);
  frame.castShadow = true;
  group.add(frame);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(42.8, 0.4, 30.8), glassMat);
  glass.position.set(dispX, baseY + pcbH + 2.15, 0);
  group.add(glass);

  const scrCanvas = document.createElement("canvas");
  scrCanvas.width = 400;
  scrCanvas.height = 320;
  const scrCtx = scrCanvas.getContext("2d");
  drawTftScreenCanvas(scrCtx, 400, 320, title, subtitle);
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  scrTex.anisotropy = 4;

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(35.0, 28.0),
    new THREE.MeshStandardMaterial({ map: scrTex, emissiveMap: scrTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, roughness: 0.14 })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(dispX - 1.5, baseY + pcbH + 2.38, 0);
  group.add(screen);

  // Flat cable laranja FPC no lado +X do vidro
  const fpc = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 16.0), matCopper());
  fpc.position.set(dispX + 22.8, baseY + pcbH + 0.4, 0);
  group.add(fpc);

  // Header 8 pinos SPI na borda +X (shroud rente à face inferior da PCB)
  const hdrX = pcbW / 2 - 2.4;
  const hdr = buildStraightHeader(8, { axis: "z", pinDown: 6.0, pinUp: pcbH + 0.8, shroudColor: 0x18181b });
  hdr.position.set(hdrX, baseY, 0);
  group.add(hdr);

  // Gaiola metálica SD full-size no verso
  const sdCage = buildFullSdCardCage();
  sdCage.position.set(-6.0, baseY, 0);
  group.add(sdCage);

  const setText = (t1, t2) => {
    drawTftScreenCanvas(scrCtx, 400, 320, t1 || title, t2 || subtitle);
    scrTex.needsUpdate = true;
  };

  const pinNames = ["VCC", "GND", "CS", "RESET", "A0", "SDA", "SCK", "LED"];
  group.userData = {
    kind: "tft_18_st7735",
    package: "module_tft18_55x34",
    label: 'Display TFT 1.8" SPI (ST7735)',
    pins: pinNames.map((name, i) => ({ name, x: hdrX, z: (-3.5 + i) * PITCH })),
    setText
  };
  return group;
}

/* =========================================================================
   23. DISPLAY TFT 2.4" SPI ILI9341 TOUCH (77.0 × 42.7 × 6.5 mm)
   ========================================================================= */
export function createTft24ILI93413D({ title = 'TFT 2.4" ILI9341', subtitle = "240x320 SPI + TOUCH" } = {}) {
  const group = new THREE.Group();
  // Datasheet TFT 2.4" SPI: PCB vermelha 77.0 × 42.7 × 1.6 mm, 4× M3 em 71.5 × 37.0 mm, janela ativa 49.0 × 36.7 mm
  const pcbW = 77.0, pcbD = 42.7, pcbH = 1.6;
  const baseY = 6.2; // folga para gaiola SD traseira e header amarelo 14 pinos

  const pcbMat = matPcbSubstrate(0xb91c1c);
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), pcbMat);
  pcb.position.set(0, baseY + pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M3 (71.5 × 37.0 mm)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 35.75, baseY + pcbH / 2, sz * 18.5, pcbH, 1.5, 2.1);
    }
  }

  // Corpo do display 60.0 × 42.7 × 2.6 mm + tela resistiva 49.0 × 36.7 mm
  const dispX = -2.2;
  const frameMat = matMattePlastic(0xf8fafc);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.10, clearcoat: 0.90 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(60.0, 2.2, 42.5), frameMat);
  frame.position.set(dispX, baseY + pcbH + 1.1, 0);
  frame.castShadow = true;
  group.add(frame);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(58.4, 0.5, 40.8), glassMat);
  glass.position.set(dispX, baseY + pcbH + 2.4, 0);
  group.add(glass);

  const scrCanvas = document.createElement("canvas");
  scrCanvas.width = 480;
  scrCanvas.height = 360;
  const scrCtx = scrCanvas.getContext("2d");
  drawTftScreenCanvas(scrCtx, 480, 360, title, subtitle);
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  scrTex.anisotropy = 4;

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(49.0, 36.7),
    new THREE.MeshStandardMaterial({ map: scrTex, emissiveMap: scrTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, roughness: 0.14 })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(dispX - 1.5, baseY + pcbH + 2.68, 0);
  group.add(screen);

  // Header amarelo 14 pinos SPI + Touch na borda +X (shroud rente à face inferior da PCB)
  const hdrX = pcbW / 2 - 2.6;
  const hdr = buildStraightHeader(14, { axis: "z", pinDown: 6.0, pinUp: pcbH + 0.8, shroudColor: 0xeab308 });
  hdr.position.set(hdrX, baseY, 0);
  group.add(hdr);

  // Gaiola metálica SD + CI controlador Touch XPT2046 no verso
  const sdCage = buildFullSdCardCage();
  sdCage.position.set(-14.0, baseY, 0);
  group.add(sdCage);

  const xpt = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.1, 6.4), matEpoxyBlack());
  xpt.position.set(14.0, baseY - 0.55, 4.0);
  group.add(xpt);

  const setText = (t1, t2) => {
    drawTftScreenCanvas(scrCtx, 480, 360, t1 || title, t2 || subtitle);
    scrTex.needsUpdate = true;
  };

  const pinNames = ["VCC", "GND", "CS", "RESET", "DC", "SDI", "SCK", "LED", "SDO", "T_CLK", "T_CS", "T_DIN", "T_DO", "T_IRQ"];
  group.userData = {
    kind: "tft_24_ili9341",
    package: "module_tft24_77x43",
    label: 'Display TFT 2.4" SPI (ILI9341)',
    pins: pinNames.map((name, i) => ({ name, x: hdrX, z: (-6.5 + i) * PITCH })),
    setText
  };
  return group;
}

/* =========================================================================
   24. MATRIZ DE LED 8×8 MAX7219 FC-16 (32.0 × 32.0 × 14.0 mm)
   ========================================================================= */
const MATRIX_HEART = [
  [0, 1, 1, 0, 0, 1, 1, 0],
  [1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1],
  [0, 1, 1, 1, 1, 1, 1, 0],
  [0, 0, 1, 1, 1, 1, 0, 0],
  [0, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0]
];

export function createLedMatrix8x83D({ color = "#ef4444", level = 0.9 } = {}) {
  const group = new THREE.Group();
  // Datasheet FC-16 MAX7219: PCB verde 32.0 × 32.0 × 1.6 mm, 4× M3 em 27.0 × 27.0 mm, bloco 1088AS 32.0 × 32.0 × 8.0 mm sobre soquetes (altura total 14.0 mm)
  const pcbW = 32.0, pcbD = 32.0, pcbH = 1.6;
  const socketH = 4.4;
  const blockH = 8.0;

  // 1) PCB verde
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), matPcbSubstrate(0x166534));
  pcb.position.set(0, pcbH / 2, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 furos M3 em 27.0 × 27.0 mm (visíveis nos cantos da PCB)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMountingHole(group, sx * 13.5, pcbH / 2, sz * 13.5, pcbH, 1.5, 2.3);
    }
  }

  // CI MAX7219 SOIC-24 sobre a PCB (embaixo do bloco de matriz)
  const ic = new THREE.Mesh(new THREE.BoxGeometry(15.4, 2.2, 7.5), matEpoxyBlack());
  ic.position.set(0, pcbH + 1.1, 0);
  group.add(ic);

  // 2 soquetes fêmea laterais sustentando o bloco 1088AS
  const sockMat = matMattePlastic(0x161920);
  for (const sz of [-11.4, 11.4]) {
    const sock = new THREE.Mesh(new THREE.BoxGeometry(20.5, socketH, 2.5), sockMat);
    sock.position.set(0, pcbH + socketH / 2, sz);
    group.add(sock);
  }

  // Bloco 1088AS 8×8 (32.0 × 32.0 × 8.0 mm): paredes laterais brancas + topo cinza escuro
  const whiteMat = matMattePlastic(0xf1f5f9);
  const topMat = matMattePlastic(0x272a30);
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(32.0, blockH, 32.0),
    [whiteMat, whiteMat, topMat, whiteMat, whiteMat, whiteMat]
  );
  block.position.set(0, pcbH + socketH + blockH / 2, 0);
  block.castShadow = true;
  block.receiveShadow = true;
  group.add(block);

  // 64 pontos LED (Ø3.0 mm, passo 3.75 mm)
  const offMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.05 });
  const onMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: Math.max(0.15, level) * 1.4,
    roughness: 0.20
  });
  const dotGeo = new THREE.CylinderGeometry(1.42, 1.42, 0.25, 14);
  const dotY = pcbH + socketH + blockH + 0.05;
  const dotPitch = 3.75;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const lit = MATRIX_HEART[r][c] === 1;
      const dot = new THREE.Mesh(dotGeo, lit ? onMat : offMat);
      dot.position.set((c - 3.5) * dotPitch, dotY, (r - 3.5) * dotPitch);
      group.add(dot);
    }
  }

  // Headers 5 pinos 90° de entrada (-X) e cascata (+X)
  const hdrIn = buildRightAngleHeaderZ(5, { dirX: -1, pinLen: 6.0 });
  hdrIn.position.set(-pcbW / 2 + 1.4, pcbH, 0);
  const hdrOut = buildRightAngleHeaderZ(5, { dirX: 1, pinLen: 6.0 });
  hdrOut.position.set(pcbW / 2 - 1.4, pcbH, 0);
  group.add(hdrIn, hdrOut);

  const setLevel = (t = 0.9) => {
    const v = Math.max(0, Math.min(1, Number(t) || 0));
    onMat.emissiveIntensity = v * 1.5;
  };

  const pinNames = ["VCC", "GND", "DIN", "CS", "CLK"];
  group.userData = {
    kind: "led_matrix_8x8",
    package: "module_max7219_32x32",
    label: "Matriz de LED 8×8 MAX7219 (32×32 mm)",
    pins: pinNames.map((name, i) => ({ name, x: -pcbW / 2 - 4.0, z: (-2 + i) * PITCH })),
    setLevel
  };
  return group;
}

/* =========================================================================
   25. ANEL DE LED ENDEREÇÁVEL WS2812B 12 LEDs (Ø37.0 / Ø23.3 × 3.2 mm)
   ========================================================================= */
export function createNeoPixelRing123D({ level = 0.9 } = {}) {
  const group = new THREE.Group();
  // Datasheet NeoPixel Ring 12× WS2812B: OD Ø37.0 mm, ID Ø23.3 mm, PCB 1.6 mm, altura total 3.2 mm
  const rOut = 18.5, rIn = 11.65, pcbH = 1.6;

  // 1) PCB anular preta
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const innerHole = new THREE.Path();
  innerHole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  ringShape.holes.push(innerHole);

  const pcbGeo = new THREE.ExtrudeGeometry(ringShape, { depth: pcbH, bevelEnabled: false, curveSegments: 48 });
  pcbGeo.rotateX(-Math.PI / 2);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x14171f));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 2) 12× LEDs SMD 5050 WS2812B (5.0 × 5.0 × 1.6 mm) espaçados a cada 30° em R = 15.05 mm
  const rLed = 15.05;
  const whitePkgMat = matMattePlastic(0xf8fafc);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xb4824b, roughness: 0.45, metalness: 0.25 });
  const leadMat = matLeadMetal();
  const dieMats = [];

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const ledGroup = new THREE.Group();
    ledGroup.position.set(Math.cos(a) * rLed, pcbH, Math.sin(a) * rLed);
    ledGroup.rotation.y = -a;

    // Corpo branco 5050
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.5, 5.0), whitePkgMat);
    body.position.y = 0.75;
    body.castShadow = true;
    ledGroup.add(body);

    // Cápsula emissiva central RGB (arco-íris ao redor do anel)
    const hue = i / 12;
    const c = new THREE.Color().setHSL(hue, 0.95, 0.55);
    const dieMat = new THREE.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: Math.max(0.1, level) * 1.4,
      roughness: 0.15
    });
    dieMats.push(dieMat);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.22, 18), dieMat);
    lens.position.y = 1.52;
    ledGroup.add(lens);

    // Pads metálicos nas laterais do 5050
    for (const sx of [-2.55, 2.55]) {
      for (const sz of [-1.4, 1.4]) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.9), leadMat);
        pad.position.set(sx, 0.25, sz);
        ledGroup.add(pad);
      }
    }
    group.add(ledGroup);

    // Capacitor cerâmico 0603 de desacoplamento entre LEDs
    const ca = a + Math.PI / 12;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 0.8), capMat);
    cap.position.set(Math.cos(ca) * 14.8, pcbH + 0.4, Math.sin(ca) * 14.8);
    cap.rotation.y = -ca;
    group.add(cap);
  }

  // 4 pads dourados de solda (5V, GND, DI, DO) na borda interna
  const goldMat = matGoldMetal();
  const padAngles = [0.22, 0.42, Math.PI - 0.42, Math.PI - 0.22];
  const padNames = ["5V", "GND", "DI", "DO"];
  const pins = padAngles.map((pa, idx) => {
    const px = Math.cos(pa) * 12.8;
    const pz = Math.sin(pa) * 12.8;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, pcbH + 0.08, 12), goldMat);
    pad.position.set(px, pcbH / 2, pz);
    group.add(pad);
    return { name: padNames[idx], x: px, z: pz };
  });

  const setLevel = (t = 0.9) => {
    const v = Math.max(0, Math.min(1, Number(t) || 0));
    dieMats.forEach((m) => { m.emissiveIntensity = v * 1.5; });
  };

  group.userData = {
    kind: "neopixel_ring_12",
    package: "ring_ws2812b_37mm",
    label: "Anel de LED WS2812B 12 LEDs (Ø37 mm)",
    pins,
    setLevel
  };
  return group;
}

/* =========================================================================
   26. JACK ÁUDIO P2 3.5 mm DE PAINEL PJ-392A (M6, Ø6.2 mm, comp. 21.0 mm)
   ========================================================================= */
export function createAudioJackP2Panel3D() {
  const group = new THREE.Group();
  // Convenção painel: face frontal apontando em +Y, terminais traseiros em y = 0
  // Datasheet PJ-392A: corpo traseiro Ø7.0×10.0 mm, flange frontal Ø10.2×1.5 mm, bucha roscada M6 (Ø6.0 mm, furo painel Ø6.2 mm), bucha interna dourada Ø3.5 mm, comp. total 21.0 mm
  const blackMat = matMattePlastic(0x161920);
  const chromeMat = matLeadMetal();
  const goldMat = matGoldMetal();
  const holeMat = matHoleInterior();

  // 1) 3 terminais de solda traseiros (Tip, Ring, Sleeve) em y = 0..5.0
  const lugPositions = [
    { name: "SLEEVE", x: 0, z: -2.4, h: 5.0 },
    { name: "RING",   x: -2.1, z: 1.5, h: 4.5 },
    { name: "TIP",    x: 2.1, z: 1.5, h: 5.0 }
  ];
  for (const lug of lugPositions) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.4, lug.h, 0.4), chromeMat);
    blade.position.set(lug.x, lug.h / 2, lug.z);
    group.add(blade);
  }

  // 2) Corpo cilíndrico preto traseiro (Ø7.0 × 10.0 mm, y = 5.0..15.0)
  const rearBody = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 10.0, 24), blackMat);
  rearBody.position.y = 10.0;
  rearBody.castShadow = true;
  group.add(rearBody);

  // 3) Flange preto frontal de encosto (Ø10.2 × 1.5 mm, y = 15.0..16.5)
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 1.5, 28), blackMat);
  flange.position.y = 15.75;
  flange.castShadow = true;
  group.add(flange);

  // 4) Bucha roscada M6 cromada (Ø6.0 × 4.5 mm, y = 16.5..21.0)
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 4.5, 24), chromeMat);
  thread.position.y = 18.75;
  group.add(thread);
  for (let ty = 17.0; ty <= 20.6; ty += 0.65) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(3.02, 0.10, 6, 24), matDarkIron());
    groove.rotation.x = Math.PI / 2;
    groove.position.y = ty;
    group.add(groove);
  }

  // Porca sextavada M6 (AF 8.0 mm) + arruela
  const washer = buildFlatWasher(4.8, 3.1, 0.5, chromeMat);
  washer.position.y = 16.6;
  const nut = buildHexNut(8.0, 1.8, 3.05, chromeMat);
  nut.position.y = 17.2;
  group.add(washer, nut);

  // 5) Anel interno dourado icônico do PJ-392A + furo 3.5 mm no topo (y = 21.0)
  const goldRing = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 24), goldMat);
  goldRing.position.y = 20.85;
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.8, 20), holeMat);
  bore.position.y = 20.75;
  group.add(goldRing, bore);

  group.userData = {
    kind: "jack_p2_panel",
    package: "panel_m6_pj392a",
    label: "Jack Áudio P2 3.5 mm Painel (PJ-392A)",
    pins: lugPositions.map((l) => ({ name: l.name, x: l.x, z: l.z }))
  };
  return group;
}

/* =========================================================================
   27. JACK ÁUDIO P10 6.35 mm PAINEL (Bucha 3/8" Ø9.6 mm, comp. 28.0 mm)
   ========================================================================= */
export function createAudioJackP10Panel3D() {
  const group = new THREE.Group();
  // Convenção painel: face frontal apontando em +Y, lâminas abertas em y = 0..14.0, total 28.0 mm
  const nickelMat = matLeadMetal();
  const brassMat = matGoldMetal();
  const phenolicMat = matMattePlastic(0xc4954c);
  const holeMat = matHoleInterior();

  // 1) Lâminas de mola metálicas abertas (Tip + Ring + Sleeve) na traseira (y = 0..14.0)
  const tipSpring = new THREE.Mesh(new THREE.BoxGeometry(1.0, 13.5, 4.2), nickelMat);
  tipSpring.position.set(5.2, 6.8, 0);
  const tipDetent = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 3.6), nickelMat);
  tipDetent.position.set(3.8, 2.6, 0);
  const ringSpring = new THREE.Mesh(new THREE.BoxGeometry(1.0, 10.5, 4.2), nickelMat);
  ringSpring.position.set(-5.2, 8.3, 0);
  const ringDetent = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 3.6), nickelMat);
  ringDetent.position.set(-3.9, 5.2, 0);
  const sleeveLug = new THREE.Mesh(new THREE.BoxGeometry(4.0, 6.0, 0.8), nickelMat);
  sleeveLug.position.set(0, 10.5, 6.2);
  group.add(tipSpring, tipDetent, ringSpring, ringDetent, sleeveLug);

  // 2) Pilha de arruelas isolantes fenólicas caramelo (Ø16.0 × 5.2 mm, y = 13.3..18.5)
  for (let i = 0; i < 3; i++) {
    const wafer = new THREE.Mesh(new THREE.CylinderGeometry(8.0, 8.0, 1.3, 28), phenolicMat);
    wafer.position.y = 14.0 + i * 1.8;
    wafer.castShadow = true;
    group.add(wafer);
    if (i < 2) {
      const contactDisc = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.45, 24), nickelMat);
      contactDisc.position.y = 14.9 + i * 1.8;
      group.add(contactDisc);
    }
  }
  // 2 rebites de latão prendendo as lâminas fenólicas
  for (const sx of [-5.2, 5.2]) {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 5.8, 12), brassMat);
    rivet.position.set(sx, 15.8, 0);
    group.add(rivet);
  }

  // 3) Bucha roscada 3/8"-32 (Ø9.5 mm, furo painel Ø9.6 mm, y = 18.5..28.0)
  const bushing = new THREE.Mesh(new THREE.CylinderGeometry(4.75, 4.75, 9.5, 28), nickelMat);
  bushing.position.y = 23.25;
  bushing.castShadow = true;
  group.add(bushing);
  for (let ty = 19.2; ty <= 27.4; ty += 0.85) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(4.78, 0.12, 6, 28), matDarkIron());
    groove.rotation.x = Math.PI / 2;
    groove.position.y = ty;
    group.add(groove);
  }

  // Arruela plana Ø15 mm + porca sextavada 1/2" (AF 12.7 mm)
  const washer = buildFlatWasher(7.5, 4.9, 0.8, nickelMat);
  washer.position.y = 19.0;
  const nut = buildHexNut(12.7, 2.4, 4.85, nickelMat);
  nut.position.y = 19.9;
  group.add(washer, nut);

  // 4) Furo central 6.35 mm (1/4")
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(3.18, 3.18, 1.2, 24), holeMat);
  bore.position.y = 27.45;
  group.add(bore);

  group.userData = {
    kind: "jack_p10_panel",
    package: "panel_38in_p10_trs",
    label: "Jack Áudio P10 6.35 mm Painel (TRS)",
    pins: [
      { name: "TIP",    x: 5.2,  z: 0 },
      { name: "RING",   x: -5.2, z: 0 },
      { name: "SLEEVE", x: 0,    z: 6.2 }
    ]
  };
  return group;
}

/* =========================================================================
   28. POTENCIÔMETRO DESLIZANTE LINEAR 60 mm (75.0 × 9.0 × 6.5 mm)
   ========================================================================= */
export function createSlidePot60mm3D({ value = "B10K", position = 0.5 } = {}) {
  const group = new THREE.Group();
  // Datasheet B10K 60 mm travel fader: corpo 75.0 × 9.0 × 6.5 mm, furos M2 em 71.0 mm (±35.5 mm), rasgo 62.0 × 2.0 mm, curso 60.0 mm
  const bodyL = 75.0, bodyW = 9.0, bodyH = 6.5;
  const baseY = 3.5; // pinos PCB abaixo do corpo

  const steelMat = matAluminum();
  const darkMat = matHoleInterior();
  const phenolicMat = matMattePlastic(0x7c5333);
  const leadMat = matLeadMetal();

  // 1) Base fenólica inferior + carcaça metálica estampada superior
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(bodyL - 1.0, 1.5, bodyW - 0.4), phenolicMat);
  basePlate.position.set(0, baseY + 0.75, 0);
  group.add(basePlate);

  const shellH = bodyH - 1.5;
  const shell = new THREE.Mesh(new THREE.BoxGeometry(bodyL, shellH, bodyW), steelMat);
  shell.position.set(0, baseY + 1.5 + shellH / 2, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  // 2) Fenda central preta anti-poeira (62.0 × 2.0 mm) rente ao topo da carcaça
  const slot = new THREE.Mesh(new THREE.BoxGeometry(62.0, 0.25, 2.0), darkMat);
  slot.position.set(0, baseY + bodyH + 0.06, 0);
  group.add(slot);

  // 3) 2 furos roscados M2 nas extremidades (passo 71.0 mm -> ±35.5 mm)
  for (const sx of [-35.5, 35.5]) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.3, 16), darkMat);
    hole.position.set(sx, baseY + bodyH + 0.04, 0);
    group.add(hole);
  }

  // 4) Alavanca deslizante móvel (4.0 × 15.0 × 1.2 mm) + cursor interno
  const leverGroup = new THREE.Group();
  const leverStem = new THREE.Mesh(new THREE.BoxGeometry(4.0, 15.0, 1.2), steelMat);
  leverStem.position.y = 7.5;
  leverStem.castShadow = true;
  const leverNotch = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.2, 1.3), matDarkIron());
  leverNotch.position.y = 13.8;
  leverGroup.add(leverStem, leverNotch);
  leverGroup.position.set(0, baseY + bodyH, 0);
  group.add(leverGroup);

  // 5) 3 pinos PCB inferiores (1, 3 em -X; 2 cursor em +X)
  const pinDefs = [
    { name: "1", x: -33.0, z: -2.5 },
    { name: "3", x: -33.0, z: 2.5 },
    { name: "2", x: 33.0,  z: 0 }
  ];
  for (const p of pinDefs) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.8, baseY + 0.5, 1.2), leadMat);
    pin.position.set(p.x, baseY / 2, p.z);
    group.add(pin);
  }

  const setPosition = (pos = 0.5) => {
    const t = Math.max(0, Math.min(1, Number(pos)));
    leverGroup.position.x = -30.0 + t * 60.0;
  };
  setPosition(position);

  group.userData = {
    kind: "slide_pot_60mm",
    package: "fader_60mm_75x9",
    label: `Potenciômetro Deslizante 60 mm (${value})`,
    pins: pinDefs,
    setPosition
  };
  return group;
}

/* =========================================================================
   29. BOTÃO ARCADE 24 mm / 30 mm (SANWA OBSF-24 / OBSF-30)
   ========================================================================= */
export function createArcadeButton24mm3D({ diameterMm = 24, color = "#ef4444", closed = false } = {}) {
  const group = new THREE.Group();
  // Convenção painel: êmbolo convexo apontando em +Y, terminais faston em y = 0
  // OBSF-24: corpo Ø24.0 mm (recorte Ø24.0 mm), flange Ø27.0 mm, êmbolo Ø20.5 mm, altura total ~29.0 mm
  const is30 = Number(diameterMm) >= 28;
  const barrelR = is30 ? 15.0 : 12.0;
  const flangeR = is30 ? 16.5 : 13.5;
  const plungerR = is30 ? 12.9 : 10.25;

  const bodyMat = matGlossPlastic(color);
  const rimMat = matGlossPlastic(color);
  const darkBodyMat = matMattePlastic(0x181b22);
  const goldMat = matGoldMetal();

  // 1) 2 terminais Faston 2.8 mm (.110") dourados em y = 0..6.5
  for (const sx of [-3.8, 3.8]) {
    const spade = new THREE.Mesh(new THREE.BoxGeometry(2.8, 6.5, 0.5), goldMat);
    spade.position.set(sx, 3.25, 0);
    group.add(spade);
  }

  // 2) Bloco do microswitch inferior (y = 6.5..14.5)
  const swBlock = new THREE.Mesh(new THREE.BoxGeometry(14.0, 8.0, 11.5), darkBodyMat);
  swBlock.position.y = 10.5;
  swBlock.castShadow = true;
  group.add(swBlock);

  // 3) Barril cilíndrico de encaixe snap-in (Ø24.0 mm, y = 12.0..24.0)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(barrelR, barrelR - 0.3, 12.0, 32), darkBodyMat);
  barrel.position.y = 18.0;
  barrel.castShadow = true;
  group.add(barrel);

  // 2 travas elásticas snap-in laterais (±X)
  for (const sx of [-1, 1]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.5, 4.2), darkBodyMat);
    clip.position.set(sx * (barrelR + 0.4), 19.5, 0);
    clip.rotation.z = sx * 0.14;
    group.add(clip);
  }

  // 4) Aro externo frontal (flange Ø27.0 mm, y = 24.0..26.4)
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(flangeR, flangeR, 2.4, 36), rimMat);
  flange.position.y = 25.2;
  flange.castShadow = true;
  group.add(flange);

  // Recesso escuro entre aro e êmbolo
  const gapRing = new THREE.Mesh(new THREE.CylinderGeometry(plungerR + 0.7, plungerR + 0.7, 0.4, 32), matHoleInterior());
  gapRing.position.y = 26.25;
  group.add(gapRing);

  // 5) Êmbolo convexo brilhante (depressível em 2.2 mm via setClosed)
  const plungerGroup = new THREE.Group();
  const plungerCyl = new THREE.Mesh(new THREE.CylinderGeometry(plungerR, plungerR, 2.2, 32), bodyMat);
  plungerCyl.position.y = 1.1;
  // Topo convexo contínuo (hemisfério achatado rente ao raio plungerR)
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(plungerR, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    bodyMat
  );
  dome.scale.set(1, 0.14, 1);
  dome.position.y = 2.2;
  plungerCyl.castShadow = true;
  dome.castShadow = true;
  plungerGroup.add(plungerCyl, dome);
  group.add(plungerGroup);

  const restY = 25.6;
  const setClosed = (isClosed) => {
    plungerGroup.position.y = isClosed ? restY - 2.0 : restY;
  };
  setClosed(closed);

  group.userData = {
    kind: "arcade_btn_24mm",
    package: is30 ? "sanwa_obsf_30" : "sanwa_obsf_24",
    label: `Botão Arcade ${is30 ? "30" : "24"} mm (Sanwa OBSF-${is30 ? "30" : "24"})`,
    pins: [
      { name: "COM", x: -3.8, z: 0 },
      { name: "NO",  x: 3.8,  z: 0 }
    ],
    setClosed
  };
  return group;
}

/* =========================================================================
   30. CHAVE SELETORA ROTATIVA 1P6T RS26 (Ø26.5 mm, bucha M9, eixo Ø6 mm)
   ========================================================================= */
export function createRotarySwitch1P6T3D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Convenção painel: eixo estriado apontando em +Y, terminais radiais em y = 0..4.5
  // Datasheet RS26: corpo Ø26.5 × 15.5 mm (bolacha creme + corpo preto), bucha M9 (Ø9.4 mm, furo painel Ø9.5 mm) + pino antirrotação, eixo Ø6.0 × 11.5 mm
  const blackMat = matMattePlastic(0x161920);
  const creamMat = matMattePlastic(0xe7dcc6);
  const nickelMat = matLeadMetal();
  const darkIron = matDarkIron();

  // 1) 12 terminais radiais + 1 comum central em y = 0..4.5
  const pins = [];
  const rPin = 11.2;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const px = Math.cos(a) * rPin;
    const pz = Math.sin(a) * rPin;
    const lug = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.5, 0.45), nickelMat);
    lug.position.set(px, 2.25, pz);
    lug.rotation.y = -a + Math.PI / 2;
    group.add(lug);
    pins.push({ name: `P${i + 1}`, x: px, z: pz });
  }
  const comLug = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.5, 0.5), nickelMat);
  comLug.position.set(0, 2.25, 0);
  group.add(comLug);
  pins.push({ name: "COM", x: 0, z: 0 });

  // 2) Bolacha inferior creme/fenólica (Ø26.5 × 3.5 mm, y = 4.5..8.0)
  const wafer = new THREE.Mesh(new THREE.CylinderGeometry(13.25, 13.25, 3.5, 32), creamMat);
  wafer.position.y = 6.25;
  wafer.castShadow = true;
  group.add(wafer);

  // 3) Corpo cilíndrico preto RS26 (Ø26.5 × 12.0 mm, y = 8.0..20.0)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(13.25, 13.25, 12.0, 32), blackMat);
  body.position.y = 14.0;
  body.castShadow = true;
  group.add(body);

  // 3 nervuras verticais externas características do RS26
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12.0, 2.2), blackMat);
    rib.position.set(Math.cos(a) * 13.3, 14.0, Math.sin(a) * 13.3);
    rib.rotation.y = -a;
    group.add(rib);
  }

  // Pino trava antirrotação no topo do corpo (x = +10.2 mm, y = 20.0..22.6)
  const antiRot = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 14), blackMat);
  antiRot.position.set(10.2, 21.3, 0);
  group.add(antiRot);

  // 4) Bucha roscada M9 (Ø9.4 mm, furo painel Ø9.5 mm, y = 20.0..28.0) + arruela + porca
  const bushing = new THREE.Mesh(new THREE.CylinderGeometry(4.7, 4.7, 8.0, 24), nickelMat);
  bushing.position.y = 24.0;
  group.add(bushing);
  for (let ty = 20.8; ty <= 27.4; ty += 0.85) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(4.73, 0.12, 6, 24), darkIron);
    groove.rotation.x = Math.PI / 2;
    groove.position.y = ty;
    group.add(groove);
  }

  const washer = buildFlatWasher(7.0, 4.8, 0.7, nickelMat);
  washer.position.y = 20.8;
  const nut = buildHexNut(12.0, 2.3, 4.75, nickelMat);
  nut.position.y = 21.6;
  group.add(washer, nut);

  // 5) Eixo estriado preto Ø6.0 × 11.5 mm (y = 28.0..39.5) giratório em 6 passos
  const shaftGroup = new THREE.Group();
  shaftGroup.position.y = 28.0;

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 11.5, 18), blackMat);
  shaft.position.y = 5.75;
  shaft.castShadow = true;
  shaftGroup.add(shaft);

  // Estrias longitudinais do eixo recartilhado
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.35, 9.5, 0.35), darkIron);
    flute.position.set(Math.cos(a) * 2.95, 6.2, Math.sin(a) * 2.95);
    flute.rotation.y = -a;
    shaftGroup.add(flute);
  }
  // Marcação branca indicadora de posição no topo do eixo
  const ind = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 2.4), matMattePlastic(0xf8fafc));
  ind.position.set(0, 11.58, -1.1);
  shaftGroup.add(ind);
  group.add(shaftGroup);

  const setPosition = (pos = 0) => {
    const t = Math.max(0, Math.min(1, Number(pos)));
    const step = Math.round(t * 5); // 6 posições discretas (0..5), passo de 30°
    shaftGroup.rotation.y = -((-75 + step * 30) * Math.PI) / 180;
  };
  setPosition(position);

  group.userData = {
    kind: "rotary_sw_1p6t",
    package: "panel_m9_rs26_1p6t",
    label: "Chave Seletora Rotativa 1P6T (RS26)",
    pins,
    setPosition
  };
  return group;
}
