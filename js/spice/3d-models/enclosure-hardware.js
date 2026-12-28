/* =========================================================================
   SPICE Studio 3D — enclosure-hardware.js
   Lote 6: Energia, Baterias & Mecânica de Gabinete (Suportes 2×18650, 4×AA,
   CR2032, BMS 3S 20A, Cooler 80×80×25 mm, Grade 40/80 mm, Espaçador M3,
   Inserto Heat-Set M3, Conector JST-XH e RJ45 D-Series de Painel).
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

/** Cria uma placa retangular com cantos arredondados (extrudida em Y = 0..h) */
function makeRoundedBoxYGeo(w, d, h, r = 2.0) {
  const hw = w / 2, hd = d / 2;
  const rr = Math.min(r, hw * 0.48, hd * 0.48);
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
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Mola cônica espiral para polo negativo de suporte de bateria (eixo X) */
function buildConicalSpringX(len = 4.5, rBase = 4.2, rTip = 2.0, turns = 4, dirX = 1) {
  const pts = [];
  const steps = turns * 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const r = rBase + (rTip - rBase) * t;
    pts.push(new THREE.Vector3(dirX * t * len, Math.cos(a) * r, Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, steps, 0.34, 6, false), matAluminum());
}

/** Material de latão usinado */
function matBrass() {
  return new THREE.MeshStandardMaterial({
    color: 0xd4a438,
    metalness: 0.88,
    roughness: 0.24
  });
}

/* =========================================================================
   48. SUPORTE DE BATERIA 2×18650 (77.5 × 40.5 × 21.5 mm, 2× M3 em 46 mm)
   ========================================================================= */
export function createBatteryHolder2x186503D({ withCells = true } = {}) {
  const group = new THREE.Group();
  // Datasheet 2×18650 (FIT0538 / 2S): 77.5 × 40.5 × 21.5 mm, 2 furos M3 no fundo (46.0 mm)
  const w = 77.5, d = 40.5, h = 21.5;
  const wallT = 1.4, floorH = 2.2;
  const bodyMat = matMattePlastic(0x161920);
  const metalMat = matAluminum();

  // Base, paredes laterais, paredes de topo e divisória central
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, floorH, d), bodyMat);
  floor.position.set(0, floorH / 2, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;

  const sideL = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), bodyMat);
  sideL.position.set(0, h / 2, -d / 2 + wallT / 2);
  const sideR = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), bodyMat);
  sideR.position.set(0, h / 2, d / 2 - wallT / 2);
  const divider = new THREE.Mesh(new THREE.BoxGeometry(w - 4.0, h - 2.0, 1.2), bodyMat);
  divider.position.set(0, (h - 2.0) / 2, 0);
  const endL = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, d), bodyMat);
  endL.position.set(-w / 2 + 1.3, h / 2, 0);
  const endR = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, d), bodyMat);
  endR.position.set(w / 2 - 1.3, h / 2, 0);
  group.add(floor, sideL, sideR, divider, endL, endR);

  // 2 furos M3 no fundo (espaçados 46.0 mm em X = ±23.0)
  const holeMat = matHoleInterior();
  for (const hx of [-23.0, 23.0]) {
    const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, floorH + 0.14, 16), holeMat);
    hMesh.position.set(hx, floorH / 2, 0);
    group.add(hMesh);
  }

  // Contatos internos (série: baia -Z com mola em +X, baia +Z com mola em -X)
  const cellCenterY = floorH + 9.2;
  const bayZs = [-9.75, 9.75];
  const spr1 = buildConicalSpringX(4.8, 4.4, 2.2, 4, -1);
  spr1.position.set(w / 2 - 2.6, cellCenterY, bayZs[0]);
  const spr2 = buildConicalSpringX(4.8, 4.4, 2.2, 4, 1);
  spr2.position.set(-w / 2 + 2.6, cellCenterY, bayZs[1]);
  const pad1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 8.0), metalMat);
  pad1.position.set(-w / 2 + 2.9, cellCenterY, bayZs[0]);
  const pad2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 8.0), metalMat);
  pad2.position.set(w / 2 - 2.9, cellCenterY, bayZs[1]);
  group.add(spr1, spr2, pad1, pad2);

  // 2 células 18650 (Ø18.0 × 65.0 mm) instaladas
  if (withCells) {
    const wrapMat = matGlossPlastic(0x2563eb);
    const ringMat = matMattePlastic(0xf8fafc);
    for (let i = 0; i < 2; i++) {
      const bz = bayZs[i];
      const posDir = i === 0 ? -1 : 1; // baia 0: + em -X; baia 1: + em +X
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(9.0, 9.0, 64.5, 28), wrapMat);
      cell.rotation.z = Math.PI / 2;
      cell.position.set(0, cellCenterY, bz);
      cell.castShadow = true;
      const insRing = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.6, 0.35, 24), ringMat);
      insRing.rotation.z = Math.PI / 2;
      insRing.position.set(posDir * 32.3, cellCenterY, bz);
      const posCap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 1.1, 18), metalMat);
      posCap.rotation.z = Math.PI / 2;
      posCap.position.set(posDir * 32.7, cellCenterY, bz);
      const negCap = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.3, 20), metalMat);
      negCap.rotation.z = Math.PI / 2;
      negCap.position.set(-posDir * 32.35, cellCenterY, bz);
      group.add(cell, insRing, posCap, negCap);
    }
  }

  // Fios Vermelho (+7.4V) e Preto (GND) saindo da extremidade -X
  const wires = [
    { name: "V+",  color: 0xdc2626, z0: -9.75, z1: -11.0 },
    { name: "GND", color: 0x18181b, z0:  9.75, z1:  11.0 }
  ];
  const pins = [];
  for (const l of wires) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w / 2, 7.0, l.z0),
      new THREE.Vector3(-w / 2 - 10.0, 5.5, l.z0 * 0.9),
      new THREE.Vector3(-w / 2 - 20.0, 3.0, l.z1)
    ]);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.75, 8, false), matMattePlastic(l.color));
    group.add(wire);
    pins.push({ name: l.name, x: -w / 2 - 20.0, z: l.z1 });
  }

  group.userData = {
    kind: "holder_2x18650",
    package: "holder_2x18650_78x41",
    label: "Suporte Bateria 2×18650 (77.5×40.5×21.5 mm)",
    pins
  };
  return group;
}

/* =========================================================================
   49. SUPORTE DE BATERIA 4×AA (62.0 × 58.0 × 15.5 mm)
   ========================================================================= */
export function createBatteryHolder4xAA3D({ withCells = true } = {}) {
  const group = new THREE.Group();
  // Suporte plano 4×AA lado a lado: 58.0 (X) × 62.0 (Z) × 15.5 (Y) mm
  const w = 58.0, d = 62.0, h = 15.5;
  const wallT = 1.8, floorH = 1.8;
  const bodyMat = matMattePlastic(0x161920);
  const metalMat = matAluminum();

  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, floorH, d), bodyMat);
  floor.position.set(0, floorH / 2, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), bodyMat);
  sideL.position.set(0, h / 2, -d / 2 + wallT / 2);
  const sideR = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), bodyMat);
  sideR.position.set(0, h / 2, d / 2 - wallT / 2);
  const endL = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, d), bodyMat);
  endL.position.set(-w / 2 + 1.0, h / 2, 0);
  const endR = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, d), bodyMat);
  endR.position.set(w / 2 - 1.0, h / 2, 0);
  group.add(floor, sideL, sideR, endL, endR);

  // 3 divisórias internas + 2 furos de fixação na base
  const bayPitch = 14.5;
  for (const dz of [-bayPitch, 0, bayPitch]) {
    const div = new THREE.Mesh(new THREE.BoxGeometry(w - 3.6, h - 2.5, 0.45), bodyMat);
    div.position.set(0, (h - 2.5) / 2, dz);
    group.add(div);
  }
  const holeMat = matHoleInterior();
  for (const hz of [-15.0, 15.0]) {
    const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, floorH + 0.14, 16), holeMat);
    hMesh.position.set(0, floorH / 2, hz);
    group.add(hMesh);
  }

  // 4 pilhas AA (Ø14.2 × 50.5 mm) com polaridade alternada + molas negativas
  const cellY = floorH + 7.2;
  const copperTopMat = matCopper();
  const darkWrapMat = matGlossPlastic(0x181b22);
  for (let i = 0; i < 4; i++) {
    const bz = (-1.5 + i) * bayPitch;
    const posDir = i % 2 === 0 ? 1 : -1;

    const spr = buildConicalSpringX(3.6, 3.4, 1.6, 4, posDir);
    spr.position.set(-posDir * (w / 2 - 2.0), cellY, bz);
    group.add(spr);

    if (withCells) {
      // Corpo preto (35 mm) + topo cobreado (14 mm) estilo alcalina clássica
      const mainBody = new THREE.Mesh(new THREE.CylinderGeometry(6.95, 6.95, 35.5, 22), darkWrapMat);
      mainBody.rotation.z = Math.PI / 2;
      mainBody.position.set(-posDir * 6.8, cellY, bz);
      mainBody.castShadow = true;

      const topBand = new THREE.Mesh(new THREE.CylinderGeometry(6.97, 6.97, 13.5, 22), copperTopMat);
      topBand.rotation.z = Math.PI / 2;
      topBand.position.set(posDir * 17.7, cellY, bz);
      topBand.castShadow = true;

      const nub = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 1.4, 16), metalMat);
      nub.rotation.z = Math.PI / 2;
      nub.position.set(posDir * 25.1, cellY, bz);
      group.add(mainBody, topBand, nub);
    }
  }

  // Fios Vermelho (+6V) e Preto (GND) saindo em -X
  const leads = [
    { name: "V+",  color: 0xdc2626, z0: -21.0, z1: -23.0 },
    { name: "GND", color: 0x18181b, z0:  21.0, z1:  23.0 }
  ];
  const pins = [];
  for (const l of leads) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w / 2, 5.5, l.z0),
      new THREE.Vector3(-w / 2 - 9.0, 4.5, l.z0),
      new THREE.Vector3(-w / 2 - 18.0, 2.5, l.z1)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.65, 8, false), matMattePlastic(l.color)));
    pins.push({ name: l.name, x: -w / 2 - 18.0, z: l.z1 });
  }

  group.userData = {
    kind: "holder_4xaa",
    package: "holder_4xaa_62x58",
    label: "Suporte Bateria 4×AA (62×58×15.5 mm)",
    pins
  };
  return group;
}

/* =========================================================================
   50. SUPORTE BATERIA MOEDA CR2032 (Ø23.0 × 6.0 mm, Pitch 20.0 mm)
   ========================================================================= */
export function createBatteryHolderCR20323D({ withCell = true } = {}) {
  const group = new THREE.Group();
  // Datasheet BS-7 CR2032 Horizontal: Ø23.0 × 6.0 mm, pinos through-hole passo 20.0 mm (x = ±10.0)
  const outerR = 11.5, innerR = 10.2, h = 6.0;
  const bodyMat = matMattePlastic(0x161920);
  const metalMat = matAluminum();

  // Base circular + parede externa em anel vazado (arco 285° com abertura lateral de ejeção em -X)
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(outerR, outerR, 1.4, 32), bodyMat);
  baseDisc.position.y = 0.7;
  baseDisc.castShadow = true;
  baseDisc.receiveShadow = true;
  group.add(baseDisc);

  const wallShape = new THREE.Shape();
  wallShape.absarc(0, 0, outerR, -Math.PI * 0.78, Math.PI * 0.78, false);
  wallShape.absarc(0, 0, innerR, Math.PI * 0.78, -Math.PI * 0.78, true);
  wallShape.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: h - 1.4, bevelEnabled: false, curveSegments: 28 });
  wallGeo.rotateX(-Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeo, bodyMat);
  wallMesh.position.y = 1.4;
  wallMesh.castShadow = true;
  group.add(wallMesh);

  // Ressalto traseiro do terminal positivo em +X
  const lugBoss = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 7.0), bodyMat);
  lugBoss.position.set(outerR + 0.6, h / 2, 0);
  group.add(lugBoss);

  // Célula CR2032 prateada (Ø20.0 × 3.2 mm) com gravação no topo
  if (withCell) {
    const cellTex = makeCanvasTex(256, 256, (ctx, w, h2) => {
      ctx.fillStyle = "#d8dee6";
      ctx.fillRect(0, 0, w, h2);
      ctx.fillStyle = "#64748b";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("+", w / 2, 76);
      ctx.font = "bold 30px monospace";
      ctx.fillText("CR2032", w / 2, 144);
      ctx.font = "bold 24px sans-serif";
      ctx.fillText("3V LITHIUM", w / 2, 188);
    });
    const cellSide = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.18 });
    const cellTop = new THREE.MeshStandardMaterial({ map: cellTex, metalness: 0.82, roughness: 0.24 });
    const cell = new THREE.Mesh(
      new THREE.CylinderGeometry(10.0, 10.0, 3.2, 32),
      [cellSide, cellTop, cellSide]
    );
    cell.position.y = 1.6 + 1.6;
    cell.castShadow = true;
    group.add(cell);
  }

  // Clipe metálico superior de retenção (+) arqueando de +X sobre o centro da bateria
  const clipTop = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.55, 4.2), metalMat);
  clipTop.position.set(4.6, 5.2, 0);
  const clipVert = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.4, 4.2), metalMat);
  clipVert.position.set(12.2, 3.2, 0);
  group.add(clipTop, clipVert);

  // 2 pinos through-hole em passo exato 20.0 mm (x = -10.0 GND, x = +10.0 +3V)
  const pinMat = matLeadMetal();
  for (const px of [-10.0, 10.0]) {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.2, 0.45), pinMat);
    pin.position.set(px, -1.9, 0);
    group.add(pin);
  }

  group.userData = {
    kind: "holder_cr2032",
    package: "holder_cr2032_23mm",
    label: "Suporte Bateria Moeda CR2032 (Ø23×6 mm)",
    pins: [
      { name: "GND", x: -10.0, z: 0 },
      { name: "+3V", x:  10.0, z: 0 }
    ]
  };
  return group;
}

/* =========================================================================
   51. PLACA BMS 3S 20A 18650 — HW-37S (59.0 × 20.0 × 3.8 mm, PCB Verde)
   Baseado nas fotos reais da placa HW-37S (frente e verso):
   - 4× MOSFETs DPAK/TO-252 em grade 2×2 (abas frente-a-frente no centro)
   - Matriz 3 canais (0V / 4.2V / 8.4V / 12.6V): 9× resistores 0805 de balanceamento,
     6× SOT-23, 3× CIs SOT-23-6, 3× MLCCs 0805, 6× resistores horizontais, diodo SMA
   - Serigrafia completa frente (HW-37S, 20A, FD/CD, 0V/4.2V/8.4V/12.6V, ⊕/⊖)
     e verso (12.6V 锂电池保护板 REV 2.0, MFD:2017.08, 充电/放电)
   ========================================================================= */
export function createBms3S20A3D() {
  const group = new THREE.Group();
  const pcbW = 59.0, pcbD = 20.0, pcbH = 1.6, cornerR = 3.2;

  // Helper: plano arredondado com UVs normalizados [0..1] para acompanhar exatamente a borda da PCB
  function makeRoundedPlaneGeo(w, d, r) {
    const hw = w / 2, hd = d / 2;
    const rr = Math.min(r, hw * 0.48, hd * 0.48);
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
    const geo = new THREE.ShapeGeometry(s, 12);
    const pos = geo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2]     = (pos.getX(i) + hw) / w;
      uvs[i * 2 + 1] = (pos.getY(i) + hd) / d;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  // Serigrafia FRONTAL (1180 × 400 px → 20 px/mm)
  const topTex = makeCanvasTex(1180, 400, (ctx, w, h) => {
    const sx = (xMm) => (xMm + pcbW / 2) * (w / pcbW);
    const sy = (zMm) => (zMm + pcbD / 2) * (h / pcbD);

    // Base verde esmeralda da máscara de solda
    ctx.fillStyle = "#0e8a43";
    ctx.fillRect(0, 0, w, h);

    // Zonas sutis de plano de cobre sob a máscara (verde mais claro)
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(sx(-28.2), sy(-8.8), sx(-6.0) - sx(-28.2), sy(6.5) - sy(-8.8));
    ctx.fillRect(sx(24.5), sy(-7.5), sx(28.5) - sx(24.5), sy(7.5) - sy(-7.5));

    // Linhas divisórias brancas dos 4 MOSFETs (cruz 2×2)
    ctx.strokeStyle = "rgba(248,250,252,0.85)";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx(-28.2), sy(-8.6), sx(-6.5) - sx(-28.2), sy(6.4) - sy(-8.6));
    ctx.beginPath();
    ctx.moveTo(sx(-17.4), sy(-8.6));
    ctx.lineTo(sx(-17.4), sy(6.4));
    ctx.moveTo(sx(-28.2), sy(-1.1));
    ctx.lineTo(sx(-6.5), sy(-1.1));
    ctx.stroke();

    // Grade de caixinhas de serigrafia para os 3 canais SMD centrais
    ctx.strokeStyle = "rgba(248,250,252,0.65)";
    ctx.lineWidth = 2;
    for (let r = 0; r < 3; r++) {
      const zc = -4.2 + r * 4.2;
      ctx.strokeRect(sx(-5.4), sy(zc - 1.85), sx(24.0) - sx(-5.4), sy(zc + 1.85) - sy(zc - 1.85));
    }

    // Vias térmicas sutis à esquerda dos MOSFETs e próximo aos pads
    ctx.fillStyle = "#0b5e2e";
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(sx(-27.2), sy(-6.8 + i * 2.4), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Test pads FD e CD no topo
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(sx(1.4), sy(-9.4), 28, 16);
    ctx.fillRect(sx(5.8), sy(-9.4), 28, 16);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("FD", sx(1.0), sy(-8.6));
    ctx.textAlign = "left";
    ctx.fillText("CD", sx(7.6), sy(-8.6));

    // Retângulo branco de destaque "20A" (borda inferior direita)
    ctx.fillStyle = "#d1fae5";
    ctx.fillRect(sx(11.4), sy(6.1), sx(18.6) - sx(11.4), sy(9.5) - sy(6.1));
    ctx.fillStyle = "#065f46";
    ctx.font = "bold 54px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("20A", sx(15.0), sy(7.9));

    // Rótulos principais de tensão e código da placa
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("0V",    sx(-18.5), sy(6.7));
    ctx.fillText("4.2V",  sx(1.6),   sy(6.7));
    ctx.fillText("8.4V",  sx(21.4),  sy(6.7));
    ctx.fillText("12.6V", sx(21.4),  sy(-6.6));

    ctx.font = "bold 19px monospace";
    ctx.fillText("HW-37S", sx(-12.2), sy(9.0));

    // Símbolos ⊕ e ⊖ na extremidade direita (+X)
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4;
    // ⊕ superior
    ctx.beginPath();
    ctx.arc(sx(27.2), sy(-6.6), 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx(27.2) - 13, sy(-6.6));
    ctx.lineTo(sx(27.2) + 13, sy(-6.6));
    ctx.moveTo(sx(27.2), sy(-6.6) - 13);
    ctx.lineTo(sx(27.2), sy(-6.6) + 13);
    ctx.stroke();
    // ⊖ inferior
    ctx.beginPath();
    ctx.arc(sx(27.2), sy(6.6), 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx(27.2) - 13, sy(6.6));
    ctx.lineTo(sx(27.2) + 13, sy(6.6));
    ctx.stroke();
  });

  // Serigrafia TRASEIRA (espelhada verticalmente para leitura correta vista de baixo)
  const botTex = makeCanvasTex(1180, 400, (ctx, w, h) => {
    const sx = (xMm) => (xMm + pcbW / 2) * (w / pcbW);
    const sy = (zMm) => (zMm + pcbD / 2) * (h / pcbD);

    ctx.fillStyle = "#0e8a43";
    ctx.fillRect(0, 0, w, h);

    // Espelha em Y para que após rotation.x = +Math.PI/2 o texto fique legível por baixo
    ctx.save();
    ctx.translate(0, h);
    ctx.scale(1, -1);

    // Plano de cobre traseiro
    ctx.fillStyle = "#15803d";
    ctx.fillRect(sx(-28.0), sy(-8.5), sx(24.0) - sx(-28.0), sy(8.5) - sy(-8.5));

    // Banner branco central "12.6V 锂电池保护板 REV 2.0"
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(sx(-16.5), sy(-2.8), sx(17.5) - sx(-16.5), sy(1.6) - sy(-2.8));
    ctx.fillStyle = "#065f46";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("12.6V  3S Li-ion BMS  REV 2.0", sx(0.5), sy(-0.6));

    // Aviso abaixo do banner
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("▲  20A MAX  •  DO NOT SHORT CIRCUIT", sx(0.5), sy(3.6));

    // Rótulos de data e tensão
    ctx.font = "bold 22px monospace";
    ctx.fillText("MFD:2017.08", sx(-8.5), sy(-8.0));
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("0V",    sx(-18.5), sy(-6.6));
    ctx.fillText("4.2V",  sx(1.6),   sy(-6.6));
    ctx.fillText("8.4V",  sx(21.4),  sy(-6.6));
    ctx.fillText("12.6V", sx(21.4),  sy(7.6));

    ctx.font = "bold 20px sans-serif";
    ctx.fillText("CHG / DISCHG", sx(22.2), sy(0.0));

    ctx.restore();
  });

  const pcbGeo = makeRoundedBoxYGeo(pcbW, pcbD, pcbH, cornerR);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0e8a43));
  pcb.castShadow = true;
  pcb.receiveShadow = true;

  const topSilkGeo = makeRoundedPlaneGeo(pcbW - 0.3, pcbD - 0.3, cornerR - 0.1);
  const topSilk = new THREE.Mesh(
    topSilkGeo,
    new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.38,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  topSilk.rotation.x = -Math.PI / 2;
  topSilk.position.y = pcbH + 0.015;

  const botSilkGeo = makeRoundedPlaneGeo(pcbW - 0.3, pcbD - 0.3, cornerR - 0.1);
  const botSilk = new THREE.Mesh(
    botSilkGeo,
    new THREE.MeshStandardMaterial({
      map: botTex,
      roughness: 0.42,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    })
  );
  botSilk.rotation.x = Math.PI / 2;
  botSilk.position.y = -0.015;

  group.add(pcb, topSilk, botSilk);

  // Materiais dos componentes SMD
  const epoxMat = matEpoxyBlack();
  const leadMat = matLeadMetal();
  const mlccMat = new THREE.MeshStandardMaterial({ color: 0xb98a5b, roughness: 0.36, metalness: 0.08 });
  const holeMat = matHoleInterior();

  // Textura sutil de gravação a laser para os 4 MOSFETs DPAK
  const fetTopTex = makeCanvasTex(160, 160, (ctx, w, h) => {
    ctx.fillStyle = "#1c1f26";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#64748b";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText("RU30D30M", w / 2, 66);
    ctx.font = "18px monospace";
    ctx.fillText("30V 20A", w / 2, 98);
    ctx.fillStyle = "#111318";
    ctx.beginPath();
    ctx.arc(28, 132, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  const fetTopMat = new THREE.MeshStandardMaterial({ map: fetTopTex, roughness: 0.52, metalness: 0.08 });
  const fetMats = [epoxMat, epoxMat, fetTopMat, epoxMat, epoxMat, epoxMat];

  // 1. 4× MOSFETs de potência DPAK / TO-252 (grade 2×2 na esquerda, abas de dreno frente-a-frente)
  const fetCols = [
    { x: -22.2, tabDir: +1 }, // Coluna esquerda: aba para +X, terminais para -X
    { x: -12.6, tabDir: -1 }  // Coluna direita:  aba para -X, terminais para +X
  ];
  const fetRowsZ = [-4.8, 2.6];
  for (const col of fetCols) {
    for (const mz of fetRowsZ) {
      const fetGroup = new THREE.Group();
      // Corpo epóxi DPAK (6.1 × 2.1 × 6.4 mm)
      const body = new THREE.Mesh(new THREE.BoxGeometry(6.1, 2.1, 6.4), fetMats);
      body.position.set(0, 1.08, 0);
      body.castShadow = true;
      // Aba metálica larga de dreno (lado tabDir)
      const tab = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.52, 5.2), leadMat);
      tab.position.set(col.tabDir * 3.55, 0.28, 0);
      // 2 terminais gull-wing (Gate e Source, lado -tabDir) + stub central cortado
      for (const lz of [-2.28, 2.28]) {
        const legBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.85), leadMat);
        legBase.position.set(-col.tabDir * 3.9, 0.22, lz);
        const legShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.88, 0.85), leadMat);
        legShoulder.position.set(-col.tabDir * 3.15, 0.56, lz);
        fetGroup.add(legBase, legShoulder);
      }
      const centerStub = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.90), leadMat);
      centerStub.position.set(-col.tabDir * 3.25, 0.72, 0);
      fetGroup.add(body, tab, centerStub);
      fetGroup.position.set(col.x, pcbH + 0.01, mz);
      group.add(fetGroup);
    }
  }

  // Helpers compactos para SMD (resistor 0805/0603, capacitor MLCC 0805, SOT-23, SOT-23-6)
  function addSmdRes(x, z, rotY = 0, small = false) {
    const L = small ? 1.55 : 2.0, W = small ? 0.85 : 1.25, H = small ? 0.42 : 0.52;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.64, H, W), epoxMat);
    body.position.y = H / 2;
    const capL = new THREE.Mesh(new THREE.BoxGeometry(L * 0.20, H + 0.03, W + 0.03), leadMat);
    capL.position.set(-L * 0.40, H / 2, 0);
    const capR = capL.clone();
    capR.position.x = L * 0.40;
    g.add(body, capL, capR);
    g.position.set(x, pcbH + 0.01, z);
    g.rotation.y = rotY;
    group.add(g);
  }

  function addSmdMlcc(x, z, rotY = 0) {
    const L = 2.0, W = 1.25, H = 0.82;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.66, H, W), mlccMat);
    body.position.y = H / 2;
    const capL = new THREE.Mesh(new THREE.BoxGeometry(L * 0.20, H + 0.03, W + 0.03), leadMat);
    capL.position.set(-L * 0.40, H / 2, 0);
    const capR = capL.clone();
    capR.position.x = L * 0.40;
    g.add(body, capL, capR);
    g.position.set(x, pcbH + 0.01, z);
    g.rotation.y = rotY;
    group.add(g);
  }

  function addSot23(x, z, rotY = 0) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.92, 2.75), epoxMat);
    body.position.y = 0.50;
    // 2 pernas de um lado, 1 do outro
    for (const lz of [-0.92, 0.92]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.42), leadMat);
      l.position.set(-0.92, 0.11, lz);
      g.add(l);
    }
    const l3 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.42), leadMat);
    l3.position.set(0.92, 0.11, 0);
    g.add(body, l3);
    g.position.set(x, pcbH + 0.01, z);
    g.rotation.y = rotY;
    group.add(g);
  }

  function addSot23_6(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.98, 2.90), epoxMat);
    body.position.y = 0.52;
    for (const side of [-1, 1]) {
      for (const lz of [-0.95, 0, 0.95]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.38), leadMat);
        leg.position.set(side * 1.05, 0.11, lz);
        g.add(leg);
      }
    }
    g.add(body);
    g.position.set(x, pcbH + 0.01, z);
    group.add(g);
  }

  // 2. Circuito dos 3 canais de proteção e balanceamento (3 fileiras horizontais: z = -4.2, 0.0, +4.2)
  const chanZ = [-4.2, 0.0, 4.2];
  for (const cz of chanZ) {
    // Coluna B: 3× resistores 0805 verticais de balanceamento (grade 3×3 central)
    addSmdRes(-0.6, cz, Math.PI / 2);
    addSmdRes(1.4,  cz, Math.PI / 2);
    addSmdRes(3.4,  cz, Math.PI / 2);

    // Coluna C: 2× SOT-23 de chaveamento/balanceamento
    addSot23(6.4, cz, 0);
    addSot23(9.8, cz, 0);

    // Coluna D: par de resistores 0805 horizontais (103 / 501)
    addSmdRes(13.6, cz - 1.0, 0);
    addSmdRes(13.6, cz + 1.0, 0);

    // Coluna E: CI monitor de célula SOT-23-6
    addSot23_6(17.5, cz);

    // Coluna F: capacitor cerâmico MLCC 0805
    addSmdMlcc(20.9, cz, Math.PI / 2);

    // Coluna G: resistor 0805 vertical junto aos pads de saída
    addSmdRes(23.2, cz, Math.PI / 2, true);
  }

  // Coluna A (transição entre os MOSFETs e a matriz de balanceamento)
  addSot23(-3.8, -6.2, 0);
  addSmdMlcc(-3.8, -3.5, 0);
  addSmdRes(-3.8, -1.4, 0);
  addSot23(-3.8, 1.4, 0);
  addSmdRes(-3.8, 4.6, 0);

  // Periféricos na borda superior (FD/CD + diodo SMA próximo a 12.6V)
  addSmdRes(2.4, -7.8, 0, true);
  addSmdRes(6.2, -7.8, 0, true);
  // Diodo retificador SMA/SMB preto com faixa prata de cátodo (topo direito)
  const diodeG = new THREE.Group();
  const dBody = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.75, 2.45), epoxMat);
  dBody.position.y = 0.92;
  dBody.castShadow = true;
  const dBand = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.78, 2.49), leadMat);
  dBand.position.set(-1.35, 0.92, 0);
  const dLegL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 1.45), leadMat);
  dLegL.position.set(-2.45, 0.16, 0);
  const dLegR = dLegL.clone();
  dLegR.position.x = 2.45;
  diodeG.add(dBody, dBand, dLegL, dLegR);
  diodeG.position.set(13.8, pcbH + 0.01, -7.9);
  group.add(diodeG);

  // Periféricos na borda inferior (entre 0V, 4.2V e 20A)
  addSmdMlcc(-12.2, 7.6, 0);
  addSmdRes(-8.4, 7.6, 0);
  addSmdRes(-4.8, 7.6, Math.PI / 2, true);
  addSmdRes(8.4, 7.2, 0, true);

  // 3. Pads estanhados com furos passantes reais (frente e verso)
  const padDefs = [
    { name: "B-", x: -18.5, z:  8.7, w: 4.4, d: 2.4 }, // 0V
    { name: "B1", x:   1.6, z:  8.7, w: 4.4, d: 2.4 }, // 4.2V
    { name: "B2", x:  21.4, z:  8.7, w: 4.4, d: 2.4 }, // 8.4V
    { name: "B+", x:  21.4, z: -8.7, w: 4.4, d: 2.4 }, // 12.6V
    { name: "P+", x:  27.2, z: -2.6, w: 4.2, d: 2.8 }, // Saída/Carga +
    { name: "P-", x:  27.2, z:  2.6, w: 4.2, d: 2.8 }  // Saída/Carga -
  ];
  for (const p of padDefs) {
    const padTop = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.12, p.d), leadMat);
    padTop.position.set(p.x, pcbH + 0.06, p.z);
    const padBot = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.12, p.d), leadMat);
    padBot.position.set(p.x, -0.06, p.z);
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, pcbH + 0.22, 16), holeMat);
    bore.position.set(p.x, pcbH / 2, p.z);
    group.add(padTop, padBot, bore);
  }

  group.userData = {
    kind: "bms_3s_20a",
    package: "bms_3s_20a_59x20",
    label: "Placa BMS 3S 20A 18650 HW-37S (59×20×3.8 mm)",
    pins: padDefs.map((p) => ({ name: p.name, x: p.x, z: p.z }))
  };
  return group;
}

/* =========================================================================
   52. COOLER VENTOINHA 80×80×25 mm (4× Ø4.3 em 71.5×71.5 mm, 7 pás)
   ========================================================================= */
export function createCoolerFan80mm3D({ position = 0 } = {}) {
  const group = new THREE.Group();
  // Datasheet padrão 8025: 80.0 × 80.0 × 25.0 mm, 4 furos Ø4.3 mm em 71.5 × 71.5 mm, abertura Ø76.0 mm
  const size = 80.0, h = 25.0, boreR = 38.0;
  const holeOff = 35.75; // 71.5 / 2
  const frameMat = matMattePlastic(0x181b22);
  const bladeMat = matMattePlastic(0x222630);

  // Moldura quadrada com cantos arredondados, abertura central Ø76 mm e 4 furos Ø4.3 mm
  function makeFanPlateShape(includeHoles = true) {
    const hs = size / 2, r = 4.0;
    const s = new THREE.Shape();
    s.moveTo(-hs + r, -hs);
    s.lineTo(hs - r, -hs);
    s.quadraticCurveTo(hs, -hs, hs, -hs + r);
    s.lineTo(hs, hs - r);
    s.quadraticCurveTo(hs, hs, hs - r, hs);
    s.lineTo(-hs + r, hs);
    s.quadraticCurveTo(-hs, hs, -hs, hs - r);
    s.lineTo(-hs, -hs + r);
    s.quadraticCurveTo(-hs, -hs, -hs + r, -hs);

    const bore = new THREE.Path();
    bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    s.holes.push(bore);

    if (includeHoles) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const mh = new THREE.Path();
          mh.absarc(sx * holeOff, sz * holeOff, 2.15, 0, Math.PI * 2, true);
          s.holes.push(mh);
        }
      }
    }
    return s;
  }

  // Flanges superior e inferior (4.5 mm) + túnel cilíndrico central
  const flangeGeo = new THREE.ExtrudeGeometry(makeFanPlateShape(true), { depth: 4.5, bevelEnabled: false, curveSegments: 32 });
  flangeGeo.rotateX(-Math.PI / 2);
  const botFlange = new THREE.Mesh(flangeGeo, frameMat);
  botFlange.castShadow = true;
  botFlange.receiveShadow = true;
  const topFlange = new THREE.Mesh(flangeGeo, frameMat);
  topFlange.position.y = h - 4.5;
  topFlange.castShadow = true;
  topFlange.receiveShadow = true;
  group.add(botFlange, topFlange);

  // Anel cilíndrico intermediário ligando os dois flanges (parede 2.0 mm)
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, boreR + 2.0, 0, Math.PI * 2, false);
  const ringHole = new THREE.Path();
  ringHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  ringShape.holes.push(ringHole);
  const ringGeo = new THREE.ExtrudeGeometry(ringShape, { depth: h - 9.0, bevelEnabled: false, curveSegments: 32 });
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new THREE.Mesh(ringGeo, frameMat);
  ringMesh.position.y = 4.5;
  ringMesh.castShadow = true;
  group.add(ringMesh);

  // 4 hastes traseiras + cubo do estator na base
  const hubR = 15.5;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.BoxGeometry(boreR - hubR + 2.0, 2.2, 2.8), frameMat);
    const midR = (boreR + hubR) / 2;
    strut.position.set(Math.cos(a) * midR, 2.4, Math.sin(a) * midR);
    strut.rotation.y = -a;
    group.add(strut);
  }

  // Rotor giratório com cubo Ø31 mm + 7 pás inclinadas
  const rotorGroup = new THREE.Group();
  rotorGroup.position.y = 13.0;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR, 17.0, 28), bladeMat);
  hub.castShadow = true;
  rotorGroup.add(hub);

  const bladeCount = 7;
  for (let i = 0; i < bladeCount; i++) {
    const a = (i / bladeCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = a;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(20.5, 1.5, 13.5), bladeMat);
    blade.position.set(hubR + 10.2, 0, 0);
    blade.rotation.x = 0.56; // passo aerodinâmico da pá
    blade.castShadow = true;
    pivot.add(blade);
    rotorGroup.add(pivot);
  }
  rotorGroup.rotation.y = Number(position || 0) * Math.PI * 2;
  group.add(rotorGroup);

  // Rabicho de fios Vermelho/Preto saindo de um canto
  const wireRed = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 18.0, 8), matMattePlastic(0xdc2626));
  wireRed.rotation.z = Math.PI / 2;
  wireRed.position.set(size / 2 + 8.0, 4.0, 28.0);
  const wireBlk = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 18.0, 8), matMattePlastic(0x18181b));
  wireBlk.rotation.z = Math.PI / 2;
  wireBlk.position.set(size / 2 + 8.0, 4.0, 30.0);
  group.add(wireRed, wireBlk);

  group.userData = {
    kind: "cooler_80mm",
    package: "fan_8025_80x80x25",
    label: "Cooler Ventoinha 80×80×25 mm",
    pins: [
      { name: "+12V", x: size / 2 + 17.0, z: 28.0 },
      { name: "GND",  x: size / 2 + 17.0, z: 30.0 }
    ],
    setPosition(v) {
      rotorGroup.rotation.y = (Number(v) || 0) * Math.PI * 2;
    }
  };
  return group;
}

/* =========================================================================
   53. GRADE DE PROTEÇÃO DE VENTOINHA (40 mm / 80 mm, Arame Cromado)
   ========================================================================= */
export function createFanGrill3D({ sizeMm = 80 } = {}) {
  const group = new THREE.Group();
  const is40 = Number(sizeMm) <= 50;
  const pitch = is40 ? 32.0 : 71.5;
  const holeOff = pitch / 2;
  const wireR = is40 ? 0.6 : 0.8;
  const eyeR = is40 ? 1.8 : 2.3;
  const ringRadii = is40 ? [6.0, 12.5, 19.0] : [8.0, 15.5, 23.0, 30.5, 38.0];
  const domeH = is40 ? 2.4 : 3.8;

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14
  });

  // Anéis concêntricos de arame cromado com leve abaulamento em cúpula
  const maxR = ringRadii[ringRadii.length - 1];
  for (const r of ringRadii) {
    const t = 1 - r / maxR;
    const y = wireR + 0.6 + t * domeH;
    const torus = new THREE.Mesh(new THREE.TorusGeometry(r, wireR, 10, 40), chromeMat);
    torus.rotation.x = Math.PI / 2;
    torus.position.y = y;
    torus.castShadow = true;
    group.add(torus);
  }

  // 4 hastes diagonais (±45°) + 4 olhais de fixação exatamente em 32.0 ou 71.5 mm
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const ex = sx * holeOff;
      const ez = sz * holeOff;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * ringRadii[0] * 0.707, wireR + 0.6 + domeH, sz * ringRadii[0] * 0.707),
        new THREE.Vector3(sx * maxR * 0.50, wireR + 0.6 + domeH * 0.45, sz * maxR * 0.50),
        new THREE.Vector3(sx * maxR * 0.72, wireR + 0.6, sz * maxR * 0.72),
        new THREE.Vector3(ex - sx * eyeR * 0.7, wireR, ez - sz * eyeR * 0.7)
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, wireR, 8, false), chromeMat);
      rib.castShadow = true;

      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(eyeR + wireR * 0.7, wireR, 10, 20), chromeMat);
      eyelet.rotation.x = Math.PI / 2;
      eyelet.position.set(ex, wireR, ez);
      eyelet.castShadow = true;
      group.add(rib, eyelet);
    }
  }

  group.userData = {
    kind: "fan_grill_40_80",
    package: is40 ? "fan_grill_40mm" : "fan_grill_80mm",
    label: is40 ? "Grade Proteção Ventoinha 40 mm" : "Grade Proteção Ventoinha 80 mm",
    pins: [
      { name: "M1", x: -holeOff, z: -holeOff },
      { name: "M2", x:  holeOff, z: -holeOff },
      { name: "M3", x:  holeOff, z:  holeOff },
      { name: "M4", x: -holeOff, z:  holeOff }
    ]
  };
  return group;
}

/* =========================================================================
   54. ESPAÇADOR SEXTAVADO M3 (STANDOFF — Latão ou Nylon, 6/10/15/20 mm)
   ========================================================================= */
export function createStandoffM33D({ heightMm = 10, material = "brass", gender = "mf" } = {}) {
  const group = new THREE.Group();
  // Padrão M3: sextavado 5.5 mm entre faces (raio externo 3.175 mm), rosca macho 6.0 mm (M3)
  const h = Math.max(4, Number(heightMm) || 10);
  const hexR = 5.5 / Math.sqrt(3); // ~3.175 mm
  const mat = material === "nylon" ? matMattePlastic(0x181b22) : matBrass();

  const hexBody = new THREE.Mesh(new THREE.CylinderGeometry(hexR, hexR, h, 6), mat);
  hexBody.position.y = h / 2;
  hexBody.castShadow = true;
  hexBody.receiveShadow = true;
  group.add(hexBody);

  // Rosca fêmea inferior (y = 0)
  const boreBot = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.5, 16), matHoleInterior());
  boreBot.position.y = 0.2;
  group.add(boreBot);

  if (gender === "ff") {
    const boreTop = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.5, 16), matHoleInterior());
    boreTop.position.y = h - 0.2;
    group.add(boreTop);
  } else {
    // Pino roscado macho M3 (Ø3.0 × 6.0 mm) no topo com sulcos de rosca
    const studLen = 6.0;
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, studLen, 18), mat);
    stud.position.y = h + studLen / 2;
    stud.castShadow = true;
    group.add(stud);
    for (let t = 0.8; t < studLen - 0.5; t += 0.65) {
      const th = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.14, 6, 18), mat);
      th.rotation.x = Math.PI / 2;
      th.position.y = h + t;
      group.add(th);
    }
  }

  group.userData = {
    kind: "standoff_m3",
    package: `standoff_m3_${h}mm_${material}`,
    label: `Espaçador Sextavado M3×${h} mm (${material === "nylon" ? "Nylon" : "Latão"})`,
    pins: [{ name: "M3", x: 0, z: 0 }]
  };
  return group;
}

/* =========================================================================
   55. INSERTO ROSCADO M3 HEAT-SET (Ø4.6 × 5.7 mm — CNC Kitchen / Voron)
   ========================================================================= */
export function createHeatSetInsertM33D() {
  const group = new THREE.Group();
  // Datasheet CNC Kitchen M3 Standard: Ø4.6 × 5.7 mm, guia inferior Ø3.9 mm, furo CAD recomendado Ø4.0 × 6.5 mm
  const brassMat = matBrass();

  // Textura recartilhada diagonal (+45° e -45°) para os dois anéis contrapostos
  function makeKnurlMat(dir = 1) {
    const tex = makeCanvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = "#cfa034";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#8a6214";
      ctx.lineWidth = 4;
      for (let x = -h; x < w + h; x += 12) {
        ctx.beginPath();
        if (dir > 0) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x + h * 0.7, h);
        } else {
          ctx.moveTo(x + h * 0.7, 0);
          ctx.lineTo(x, h);
        }
        ctx.stroke();
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return new THREE.MeshStandardMaterial({ map: tex, metalness: 0.86, roughness: 0.28 });
  }

  // Guia piloto inferior (Ø3.9 mm, y = 0..1.1)
  const pilot = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.85, 1.1, 24), brassMat);
  pilot.position.y = 0.55;
  pilot.castShadow = true;

  // Anel recartilhado inferior (Ø4.6 mm, y = 1.1..2.85)
  const knurlBot = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 1.75, 28), makeKnurlMat(1));
  knurlBot.position.y = 1.1 + 0.875;
  knurlBot.castShadow = true;

  // Canal central de alívio do plástico fundido (Ø3.9 mm, y = 2.85..3.55)
  const groove = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.7, 24), brassMat);
  groove.position.y = 2.85 + 0.35;

  // Anel recartilhado superior contraposto (Ø4.6 mm, y = 3.55..5.30)
  const knurlTop = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 1.75, 28), makeKnurlMat(-1));
  knurlTop.position.y = 3.55 + 0.875;
  knurlTop.castShadow = true;

  // Colar chanfrado superior (y = 5.30..5.70)
  const topLip = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.3, 0.4, 24), brassMat);
  topLip.position.y = 5.5;

  // Furo passante roscado interno M3 (Ø2.6 mm)
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 5.82, 20), matHoleInterior());
  bore.position.y = 2.85;
  group.add(pilot, knurlBot, groove, knurlTop, topLip, bore);

  group.userData = {
    kind: "heatset_m3",
    package: "heatset_m3_4.6x5.7",
    label: "Inserto Roscado M3 Heat-Set (Ø4.6×5.7 mm)",
    pins: [{ name: "M3", x: 0, z: 0 }]
  };
  return group;
}

/* =========================================================================
   56. CONECTOR JST-XH (2 / 3 / 4 VIAS, Passo 2.50 mm, Alt. 7.0 × Prof. 5.75 mm)
   ========================================================================= */
export function createJstXhConnector3D({ ways = 4 } = {}) {
  const group = new THREE.Group();
  // Datasheet oficial JST XH (B2B/B3B/B4B-XH-A): passo 2.50 mm, altura 7.0 mm, prof. 5.75 mm, largura (N-1)*2.5 + 4.9 mm
  const n = Math.max(2, Math.min(8, Number(ways) || 4));
  const jstPitch = 2.50;
  const w = (n - 1) * jstPitch + 4.9;
  const h = 7.0;
  const d = 5.75;
  const wallT = 0.85;
  const ivoryMat = matGlossPlastic(0xf5f4ef);

  // Base inferior (1.6 mm), parede traseira (-Z) e paredes laterais
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), ivoryMat);
  base.position.y = 0.8;
  base.castShadow = true;
  base.receiveShadow = true;

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallT), ivoryMat);
  backWall.position.set(0, h / 2, -d / 2 + wallT / 2);
  backWall.castShadow = true;

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d), ivoryMat);
  leftWall.position.set(-w / 2 + wallT / 2, h / 2, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, d), ivoryMat);
  rightWall.position.set(w / 2 - wallT / 2, h / 2, 0);
  group.add(base, backWall, leftWall, rightWall);

  // Parede frontal (+Z) com os dois rasgos característicos de polarização/trava JST-XH
  const frontZ = d / 2 - wallT / 2;
  const frontBot = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, wallT), ivoryMat);
  frontBot.position.set(0, 1.1, frontZ);
  const centerTabW = Math.max(2.2, w - 5.2);
  const frontCenter = new THREE.Mesh(new THREE.BoxGeometry(centerTabW, h - 2.2, wallT), ivoryMat);
  frontCenter.position.set(0, 2.2 + (h - 2.2) / 2, frontZ);
  const sidePostW = 1.1;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(sidePostW, h - 2.2, wallT), ivoryMat);
  postL.position.set(-w / 2 + sidePostW / 2, 2.2 + (h - 2.2) / 2, frontZ);
  const postR = new THREE.Mesh(new THREE.BoxGeometry(sidePostW, h - 2.2, wallT), ivoryMat);
  postR.position.set(w / 2 - sidePostW / 2, 2.2 + (h - 2.2) / 2, frontZ);
  group.add(frontBot, frontCenter, postL, postR);

  // Pinos quadrados estanhados (0.64 mm) em passo exato 2.50 mm
  const pinMat = matLeadMetal();
  const startX = -((n - 1) * jstPitch) / 2;
  const pins = [];
  for (let i = 0; i < n; i++) {
    const px = startX + i * jstPitch;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.64, 9.6, 0.64), pinMat);
    pin.position.set(px, 1.4, -0.35);
    group.add(pin);
    pins.push({ name: `P${i + 1}`, x: px, z: -0.35 });
  }

  group.userData = {
    kind: "conn_jst_xh",
    package: `jst_xh_${n}p_2.5mm`,
    label: `Conector JST-XH ${n} Vias (Passo 2.50 mm)`,
    pins
  };
  return group;
}

/* =========================================================================
   57. CONECTOR RJ45 / ETHERNET DE PAINEL D-SERIES (26×31 mm, Recorte Ø24 mm)
   ========================================================================= */
export function createRj45PanelDSeries3D() {
  const group = new THREE.Group();
  // Padrão Neutrik D-Series: flange frontal 26.0 × 31.0 × 3.0 mm, 2× M3 diagonais (19.0 × 24.0 mm), corpo traseiro Ø23.6 × 27.0 mm (recorte Ø24 mm)
  const flW = 26.0, flH = 31.0, flT = 3.0;
  const centerY = flH / 2; // repousa em y = 0, plano do painel em z = 0
  const bodyMat = matMattePlastic(0x1b1f27);
  const metalMat = matAluminum();
  const darkMat = matHoleInterior();
  const goldMat = matGoldMetal();

  // Flange frontal D-series (plano XY, extrudida em Z = 0..+3.0 mm) com 2 furos M3 diagonais
  const hw = flW / 2, hh = flH / 2, r = 2.5;
  const flShape = new THREE.Shape();
  flShape.moveTo(-hw + r, -hh);
  flShape.lineTo(hw - r, -hh);
  flShape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  flShape.lineTo(hw, hh - r);
  flShape.quadraticCurveTo(hw, hh, hw - r, hh);
  flShape.lineTo(-hw + r, hh);
  flShape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  flShape.lineTo(-hw, -hh + r);
  flShape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  // 2 furos M3 diagonais oficiais D-series: (-9.5, +12.0) e (+9.5, -12.0)
  for (const [hx, hy] of [[-9.5, 12.0], [9.5, -12.0]]) {
    const mh = new THREE.Path();
    mh.absarc(hx, hy, 1.65, 0, Math.PI * 2, true);
    flShape.holes.push(mh);
  }
  const flGeo = new THREE.ExtrudeGeometry(flShape, { depth: flT, bevelEnabled: false, curveSegments: 12 });
  const flange = new THREE.Mesh(flGeo, bodyMat);
  flange.position.set(0, centerY, 0);
  flange.castShadow = true;
  flange.receiveShadow = true;
  group.add(flange);

  // Anel frontal saliente Ø23.6 mm + corpo cilíndrico traseiro Ø23.6 × 27.0 mm (para recorte Ø24 mm)
  const frontBezel = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.8, 1.6, 28), bodyMat);
  frontBezel.rotation.x = Math.PI / 2;
  frontBezel.position.set(0, centerY, flT + 0.8);

  const rearBarrel = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 11.5, 27.0, 28), bodyMat);
  rearBarrel.rotation.x = Math.PI / 2;
  rearBarrel.position.set(0, centerY, -13.5);
  rearBarrel.castShadow = true;
  group.add(frontBezel, rearBarrel);

  // Blindagem metálica + boca RJ45 8P8C (frontal em +Z e traseira pass-through em -Z)
  for (const [zPos, dir] of [[flT + 1.55, 1], [-27.0, -1]]) {
    const shield = new THREE.Mesh(new THREE.BoxGeometry(15.2, 13.4, 0.5), metalMat);
    shield.position.set(0, centerY, zPos);
    const mouthMain = new THREE.Mesh(new THREE.BoxGeometry(11.8, 8.2, 0.6), darkMat);
    mouthMain.position.set(0, centerY - 1.2, zPos + dir * 0.12);
    const mouthLatch = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.0, 0.6), darkMat);
    mouthLatch.position.set(0, centerY + 3.8, zPos + dir * 0.12);
    group.add(shield, mouthMain, mouthLatch);
  }

  // 8 contatos dourados visíveis no interior do soquete frontal
  for (let i = 0; i < 8; i++) {
    const contact = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.4, 0.4), goldMat);
    contact.position.set((-3.5 + i) * 1.02, centerY - 3.2, flT + 1.65);
    group.add(contact);
  }

  group.userData = {
    kind: "conn_rj45_panel",
    package: "rj45_d_series_panel_24mm",
    label: "Conector RJ45 Ethernet Painel D-Series (Ø24 mm)",
    pins: [
      { name: "RJ45_FRONT", x: 0, z: flT + 1.6 },
      { name: "RJ45_REAR",  x: 0, z: -27.0 }
    ]
  };
  return group;
}

/* =========================================================================
   11. CÉLULA BATERIA LI-ION 18650 (Standalone — Flat-Top / Button-Top / Protected / Tabbed)
   Datasheets de referência: Samsung INR18650-25R / INR18650-30Q & Panasonic NCR18650B.
   Dimensões oficiais:
     - flat_top:   Ø18.33 × 64.85 mm (padrão industrial desprotegida)
     - button_top: Ø18.40 × 66.80 mm (corpo 65.0 mm + botão positivo Ø5.8×1.8 mm)
     - protected:  Ø18.60 × 69.00 mm (PCB de proteção na base + fita lateral + botão)
     - tabbed:     Ø18.33 × 64.85 mm + abas de níquel soldadas a ponto (4.0×0.2 mm)
   ========================================================================= */
export function createBattery18650Cell3D({
  variant = "flat_top",
  color,
  label,
  capacity,
  orientation = "horizontal"
} = {}) {
  const v = String(variant || "flat_top").toLowerCase();
  const isButton    = v === "button_top" || v === "protected";
  const isProtected = v === "protected";
  const isTabbed    = v === "tabbed";

  const defaults = {
    flat_top:   { diam: 18.33, bodyLen: 64.85, btnH: 0.0, color: "#e879c8", label: "INR18650-30Q",     capacity: "3000mAh  3.6V  10.8Wh", ringColor: 0xf4f4f5 },
    button_top: { diam: 18.40, bodyLen: 65.00, btnH: 1.8, color: "#22c55e", label: "NCR18650B",        capacity: "3400mAh  3.7V  12.6Wh", ringColor: 0x18181b },
    protected:  { diam: 18.60, bodyLen: 67.20, btnH: 1.8, color: "#1e293b", label: "18650 PROTECTED",  capacity: "3400mAh  3.7V  PCB",    ringColor: 0x18181b },
    tabbed:     { diam: 18.33, bodyLen: 64.85, btnH: 0.0, color: "#2563eb", label: "INR18650-25R",     capacity: "2500mAh  3.6V  20A",    ringColor: 0xf4f4f5 }
  };
  const spec = defaults[v] || defaults.flat_top;

  const diam      = spec.diam;
  const R         = diam / 2;
  const bodyLen   = spec.bodyLen;
  const btnH      = spec.btnH;
  const totalLen  = bodyLen + btnH;
  const wrapColor = color || spec.color;
  const textModel = label || spec.label;
  const textCap   = capacity || spec.capacity;

  const group = new THREE.Group();
  const cellGroup = new THREE.Group(); // Eixo local +Y: y=0 (polo -) até y=bodyLen (ombro +)

  const wrapMat = new THREE.MeshStandardMaterial({
    color: wrapColor,
    roughness: 0.30,
    metalness: 0.06
  });
  const nickelMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde4,
    roughness: 0.22,
    metalness: 0.90
  });
  const nickelBrushedMat = new THREE.MeshStandardMaterial({
    color: 0xc5ccd4,
    roughness: 0.34,
    metalness: 0.86
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: spec.ringColor,
    roughness: 0.55,
    metalness: 0.02
  });
  const darkCavityMat = matHoleInterior();

  // 1. Corpo cilíndrico com termoencolhível PVC, bordas dobradas e sulco circunferencial de crimpagem (+)
  const grooveY = bodyLen - 3.4;
  const profile = [
    new THREE.Vector2(7.40, 0.04),
    new THREE.Vector2(8.15, 0.04),
    new THREE.Vector2(R - 0.35, 0.22),
    new THREE.Vector2(R, 0.65),
  ];
  if (isProtected) {
    // Degrau sutil da placa PCB de proteção (base negativa y ≈ 2.2 mm)
    profile.push(
      new THREE.Vector2(R, 2.05),
      new THREE.Vector2(R - 0.14, 2.25),
      new THREE.Vector2(R, 2.45)
    );
  }
  profile.push(
    new THREE.Vector2(R, grooveY - 0.85),
    new THREE.Vector2(R - 0.22, grooveY - 0.45),
    new THREE.Vector2(R - 0.44, grooveY),
    new THREE.Vector2(R - 0.22, grooveY + 0.45),
    new THREE.Vector2(R, grooveY + 0.85),
    new THREE.Vector2(R, bodyLen - 0.65),
    new THREE.Vector2(R - 0.35, bodyLen - 0.20),
    new THREE.Vector2(8.20, bodyLen - 0.02),
    new THREE.Vector2(7.60, bodyLen - 0.02),
    new THREE.Vector2(7.60, bodyLen - 0.30)
  );
  const bodyGeo = new THREE.LatheGeometry(profile, 48);
  const bodyMesh = new THREE.Mesh(bodyGeo, wrapMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  cellGroup.add(bodyMesh);

  // Saliência sutil da fita condutora lateral sob o PVC na variante protegida
  if (isProtected) {
    const stripH = bodyLen - 5.2;
    const stripMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, stripH, 0.28), wrapMat);
    stripMesh.position.set(0, 2.2 + stripH / 2, R - 0.04);
    cellGroup.add(stripMesh);
  }

  // 2. Impressão no corpo PVC (luva cilíndrica transparente sem distorção UV)
  const labelH = bodyLen - 8.6;
  const labelTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Detecta luminância da cor do invólucro para contraste de texto
    const col = new THREE.Color(wrapColor);
    const luma = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
    const ink = luma > 0.36 ? "#111827" : "#f8fafc";
    const inkMuted = luma > 0.36 ? "rgba(17,24,39,0.78)" : "rgba(248,250,252,0.82)";

    // Rotaciona 90° para que o texto corra ao longo do comprimento da célula
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);

    // Faixa sutil de destaque junto ao polo +
    ctx.fillStyle = luma > 0.36 ? "rgba(17,24,39,0.12)" : "rgba(255,255,255,0.14)";
    ctx.fillRect(-h * 0.44, -w * 0.46, h * 0.88, 22);

    // Modelo principal (ex: INR18650-30Q)
    ctx.fillStyle = ink;
    ctx.font = "bold 44px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(textModel, 0, -56);

    // Capacidade / Tensão
    ctx.fillStyle = inkMuted;
    ctx.font = "bold 26px sans-serif";
    ctx.fillText(textCap, 0, -6);

    // Subtítulo Li-ion + polaridade
    ctx.font = "600 20px monospace";
    ctx.fillText("LI-ION  18650   [ -          + ]", 0, 38);

    // Caixa de aviso de segurança
    ctx.strokeStyle = inkMuted;
    ctx.lineWidth = 3;
    ctx.strokeRect(-145, 72, 290, 36);
    ctx.font = "bold 17px sans-serif";
    ctx.fillText("DO NOT CRUSH, HEAT OR SHORT", 0, 91);

    ctx.restore();
  });
  const labelMat = new THREE.MeshStandardMaterial({
    map: labelTex,
    transparent: true,
    roughness: 0.36,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const labelSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 0.025, R + 0.025, labelH, 48, 1, true),
    labelMat
  );
  labelSleeve.position.y = 2.6 + labelH / 2;
  cellGroup.add(labelSleeve);

  // 3. Terminal Positivo (+) — anel isolante PVC + câmara de ventilação CID + 3 pontes + calota central
  // Anel isolante anular
  const insRingShape = new THREE.Shape();
  insRingShape.absarc(0, 0, 7.62, 0, Math.PI * 2, false);
  const insHole = new THREE.Path();
  insHole.absarc(0, 0, 5.42, 0, Math.PI * 2, true);
  insRingShape.holes.push(insHole);
  const insRingGeo = new THREE.ExtrudeGeometry(insRingShape, { depth: 0.24, bevelEnabled: false, curveSegments: 36 });
  insRingGeo.rotateX(Math.PI / 2);
  const insRing = new THREE.Mesh(insRingGeo, ringMat);
  insRing.position.y = bodyLen - 0.08;
  cellGroup.add(insRing);

  // Câmara escura rebaixada (furos de escape de gás CID visíveis)
  const ventCavity = new THREE.Mesh(new THREE.CylinderGeometry(5.48, 5.48, 0.22, 36), darkCavityMat);
  ventCavity.position.y = bodyLen - 0.56;
  cellGroup.add(ventCavity);

  // Aro metálico externo do terminal positivo
  const outerRingShape = new THREE.Shape();
  outerRingShape.absarc(0, 0, 5.45, 0, Math.PI * 2, false);
  const outerHole = new THREE.Path();
  outerHole.absarc(0, 0, 4.98, 0, Math.PI * 2, true);
  outerRingShape.holes.push(outerHole);
  const outerRingGeo = new THREE.ExtrudeGeometry(outerRingShape, { depth: 0.30, bevelEnabled: false, curveSegments: 36 });
  outerRingGeo.rotateX(Math.PI / 2);
  const outerRing = new THREE.Mesh(outerRingGeo, nickelMat);
  outerRing.position.y = bodyLen - 0.14;
  cellGroup.add(outerRing);

  // 3 pontes metálicas radiais (120° entre si) deixando 3 janelas de ventilação escuras
  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.26, 1.55), nickelMat);
    bridge.position.set(Math.cos(ang) * 4.42, bodyLen - 0.26, Math.sin(ang) * 4.42);
    bridge.rotation.y = -ang;
    cellGroup.add(bridge);
  }

  // Calota central plana do polo positivo (Ø8.4 mm) — ordem bottom-to-top p/ normais externas
  const capProfile = [
    new THREE.Vector2(4.20, bodyLen - 0.42),
    new THREE.Vector2(4.20, bodyLen - 0.12),
    new THREE.Vector2(3.85, bodyLen + 0.03),
    new THREE.Vector2(0.0,  bodyLen + 0.03)
  ];
  const posCap = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 36), nickelMat);
  cellGroup.add(posCap);

  // Botão saliente positivo (variantes button_top e protected) — ordem bottom-to-top
  if (isButton) {
    const btnProfile = [
      new THREE.Vector2(2.92, bodyLen + 0.02),
      new THREE.Vector2(2.88, bodyLen + btnH - 0.32),
      new THREE.Vector2(2.45, bodyLen + btnH),
      new THREE.Vector2(0.0,  bodyLen + btnH)
    ];
    const btnMesh = new THREE.Mesh(new THREE.LatheGeometry(btnProfile, 32), nickelMat);
    btnMesh.castShadow = true;
    cellGroup.add(btnMesh);
  }

  // 4. Terminal Negativo (-) — disco plano de aço niquelado escovado com sulco concêntrico sutil
  const negPlate = new THREE.Mesh(new THREE.CylinderGeometry(7.48, 7.48, 0.26, 36), nickelBrushedMat);
  negPlate.position.y = 0.15;
  const negRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.07, 8, 36), matDarkIron());
  negRing.rotation.x = Math.PI / 2;
  negRing.position.y = 0.04;
  cellGroup.add(negPlate, negRing);

  // 5. Abas de solda de níquel (variante tabbed)
  if (isTabbed) {
    const tabW = 4.0, tabT = 0.20, tabProtrude = 9.5;
    for (const isPos of [true, false]) {
      const yBase = isPos ? bodyLen + 0.04 : 0.01;
      const dir = isPos ? 1 : -1;
      // Base soldada a ponto sobre o polo
      const pad = new THREE.Mesh(new THREE.BoxGeometry(tabW, tabT, 5.2), nickelMat);
      pad.position.set(0, yBase + dir * (tabT / 2), 0);
      // Aba estendida axialmente
      const tab = new THREE.Mesh(new THREE.BoxGeometry(tabW, tabProtrude, tabT), nickelMat);
      tab.position.set(0, yBase + dir * (tabProtrude / 2), 0);
      cellGroup.add(pad, tab);
    }
  }

  // Orientação final: horizontal deitada sobre y = 0 (eixo X) ou vertical em pé sobre y = 0 (eixo Y)
  if (orientation === "vertical") {
    group.add(cellGroup);
  } else {
    cellGroup.rotation.z = -Math.PI / 2;
    cellGroup.position.set(-bodyLen / 2, R, 0);
    group.add(cellGroup);
  }

  const variantLabelMap = {
    flat_top:   "Flat-Top",
    button_top: "Button-Top",
    protected:  "Protected PCB",
    tabbed:     "Com Abas de Solda"
  };
  const vLabel = variantLabelMap[v] || "Flat-Top";
  const negX = orientation === "vertical" ? 0 : -bodyLen / 2;
  const posX = orientation === "vertical" ? 0 : (bodyLen / 2 + btnH);

  group.userData = {
    kind: "battery_18650",
    variant: v,
    package: `cell_18650_${v}`,
    label: `Bateria Li-Ion 18650 ${vLabel} (Ø${diam.toFixed(1)}×${totalLen.toFixed(1)} mm)`,
    pins: [
      { name: "POS", x: posX, z: 0 },
      { name: "NEG", x: negX, z: 0 }
    ]
  };
  return group;
}
