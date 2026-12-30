/* =========================================================================
   SPICE Studio 3D — power-and-panel.js
   Lote 1: Módulos de Potência DC-DC, Medidor de Painel e Conectores de
   Gabinete (Three.js puro, 1 unidade = 1 mm, conferidos contra datasheets).
   Convenção de painel: face frontal voltada para +Y, corpo/terminais em -Y.
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";
import {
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
import { createTerminalBlockKRE3D } from "./ics-and-boards.js";

/* -------------------- Helpers locais de geometria e textura -------------------- */
function makeRoundedRect(w, h, r) {
  const hw = w / 2, hh = h / 2;
  const cr = Math.min(r, hw * 0.48, hh * 0.48);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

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

/** Capacitor eletrolítico SMD de alumínio (com base preta quadrada e marcação no topo) */
function buildSmdElectrolytic(diam = 8.0, height = 10.0, label1 = "220", label2 = "35V") {
  const g = new THREE.Group();
  const baseW = diam + 0.4;
  const baseMat = matMattePlastic(0x161920);
  const baseShape = new THREE.Shape();
  const hb = baseW / 2, ch = 1.2;
  baseShape.moveTo(-hb, -hb);
  baseShape.lineTo(hb - ch, -hb);
  baseShape.lineTo(hb, -hb + ch);
  baseShape.lineTo(hb, hb - ch);
  baseShape.lineTo(hb - ch, hb);
  baseShape.lineTo(-hb, hb);
  baseShape.closePath();
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: 1.0, bevelEnabled: false });
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.castShadow = true;
  g.add(baseMesh);

  const canH = height - 1.0;
  const alumMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.88, roughness: 0.24 });
  const can = new THREE.Mesh(new THREE.CylinderGeometry(diam / 2, diam / 2, canH, 28), alumMat);
  can.position.y = 1.0 + canH / 2;
  can.castShadow = true;
  g.add(can);

  const topTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#d8dfe8";
    ctx.fillRect(0, 0, w, h);
    // Faixa preta lateral de cátodo (−)
    ctx.fillStyle = "#161920";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.49, -Math.PI * 0.36, Math.PI * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.fillText(label1, w * 0.38, h * 0.44);
    ctx.font = "bold 36px monospace";
    ctx.fillText(label2, w * 0.38, h * 0.64);
  });
  const topDisc = new THREE.Mesh(
    new THREE.CircleGeometry(diam / 2 - 0.15, 28),
    new THREE.MeshStandardMaterial({ map: topTex, metalness: 0.65, roughness: 0.32 })
  );
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = height + 0.02;
  g.add(topDisc);
  return g;
}

/** CI TO-263-5 (D2PAK) para LM2596S-ADJ e XL4015E1 */
function buildTo263_5(partLine1 = "LM2596S", partLine2 = "-ADJ") {
  const g = new THREE.Group();
  // Corpo nominal TO-263: 10.10 × 8.89 × 4.45 mm
  const bw = 10.1, bd = 8.9, bh = 4.45;
  const epoxyMat = matEpoxyBlack();
  const metalMat = matLeadMetal();

  // Aba metálica traseira soldada na PCB (-Z)
  const tab = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.3, 2.2), metalMat);
  tab.position.set(0, 0.65, -bd / 2 - 0.6);
  g.add(tab);

  const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), epoxyMat);
  body.position.set(0, bh / 2 + 0.1, 0);
  body.castShadow = true;
  g.add(body);

  // Gravação a laser no topo
  const lblTex = makeCanvasTex(256, 224, (ctx, w, h) => {
    ctx.fillStyle = "#1b1f27";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 34px monospace";
    ctx.textAlign = "center";
    ctx.fillText(partLine1, w / 2, h * 0.44);
    ctx.font = "28px monospace";
    ctx.fillText(partLine2, w / 2, h * 0.68);
  });
  const lbl = new THREE.Mesh(
    new THREE.PlaneGeometry(bw * 0.88, bd * 0.82),
    new THREE.MeshStandardMaterial({ map: lblTex, roughness: 0.55, metalness: 0.06 })
  );
  lbl.rotation.x = -Math.PI / 2;
  lbl.position.set(0, bh + 0.12, 0);
  g.add(lbl);

  // 5 terminais dobrados saindo para +Z (passo 1.70 mm)
  for (let i = -2; i <= 2; i++) {
    const lx = i * 1.70;
    const legH = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 2.2), metalMat);
    legH.position.set(lx, 1.5, bd / 2 + 1.0);
    const legV = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.55, 0.55), metalMat);
    legV.position.set(lx, 0.85, bd / 2 + 2.0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 2.0), metalMat);
    foot.position.set(lx, 0.22, bd / 2 + 2.8);
    g.add(legH, legV, foot);
  }
  return g;
}

/** Indutor SMD blindado quadrado (470 para LM2596, 220 para MT3608) */
function buildShieldedInductor(size = 12.0, height = 7.5, code = "470") {
  const g = new THREE.Group();
  const ferriteMat = matMattePlastic(0x2b303a);
  const coreShape = makeRoundedRect(size, size, 1.6);
  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: height - 0.6,
    bevelEnabled: true,
    bevelSize: 0.25,
    bevelThickness: 0.25,
    bevelSegments: 2
  });
  coreGeo.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(coreGeo, ferriteMat);
  base.position.y = 0.25;
  base.castShadow = true;
  g.add(base);

  const ringR = size * 0.39;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(ringR, ringR, 0.6, 28), matMattePlastic(0x3a404d));
  drum.position.y = height - 0.1;
  g.add(drum);

  const topTex = makeCanvasTex(192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#3a404d";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 74px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(code, w / 2, h / 2);
  });
  const topDisc = new THREE.Mesh(
    new THREE.CircleGeometry(ringR * 0.92, 28),
    new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.55 })
  );
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = height + 0.22;
  g.add(topDisc);

  // 2 terminais SMD metálicos nas laterais
  for (const sx of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, size * 0.42), matLeadMetal());
    pad.position.set(sx * (size / 2 + 0.25), 0.7, 0);
    g.add(pad);
  }
  return g;
}

/** Trimpot multivoltas 3296W compacto (em pé ou deitado) com parafuso de latão giratório */
function buildCompactTrimpot3296({ flat = false } = {}) {
  const g = new THREE.Group();
  const blueMat = matGlossPlastic(0x1d5fc4);
  const brassMat = matGoldMetal();
  const slotMat = matHoleInterior();

  // Dimensões Bourns 3296W: 9.53 × 9.53 × 4.83 mm
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(9.5, flat ? 4.8 : 9.5, flat ? 9.5 : 4.8),
    blueMat
  );
  body.position.y = flat ? 2.4 : 4.75;
  body.castShadow = true;
  g.add(body);

  const screwGrp = new THREE.Group();
  const screwCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.5, 18), brassMat);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 0.42), slotMat);
  slot.position.y = 0.65;
  screwGrp.add(screwCyl, slot);

  if (flat) {
    // Parafuso saindo pela lateral +Z (como no MT3608)
    screwGrp.rotation.x = Math.PI / 2;
    screwGrp.position.set(-2.9, 2.4, 4.75 + 0.65);
  } else {
    // Parafuso saindo pelo topo +Y (como no LM2596 e XL4015)
    screwGrp.position.set(-2.9, 9.5 + 0.65, 0);
  }
  g.add(screwGrp);
  return { group: g, screwGrp, flat };
}

/** Diodo Schottky SMD (SMA/SMB: SS34 / SS54) */
function buildSmdDiode(len = 4.6, wid = 2.8, h = 2.2) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(len, h, wid), matEpoxyBlack());
  body.position.y = h / 2 + 0.15;
  body.castShadow = true;
  g.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.75, h + 0.04, wid + 0.04), matAluminum());
  band.position.set(len * 0.28, h / 2 + 0.15, 0);
  g.add(band);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, wid * 0.58), matLeadMetal());
    leg.position.set(sx * (len / 2 + 0.35), 0.45, 0);
    g.add(leg);
  }
  return g;
}

/* =========================================================================
   1. CONVERSOR BUCK LM2596HVS (HW-411) — 43.0 × 21.0 × 14.0 mm
   ========================================================================= */
export function createBuckLM25963D({ position = 0.5, ledOn = true } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo LM2596 / LM2596HVS: 43.0 × 21.0 × 14.0 mm, 2 furos Ø3.2 mm diagonais
  const pcbW = 43.0, pcbD = 21.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const mountHoles = [
    [-14.6, -7.8],
    [15.0, 7.6]
  ];
  const padCoords = [
    { name: "IN+",  x: -19.2, z: -8.2 },
    { name: "IN-",  x: -19.2, z:  8.2 },
    { name: "OUT+", x:  19.2, z: -8.2 },
    { name: "OUT-", x:  19.2, z:  8.2 }
  ];

  // 1) PCB azul real com 6 furos vazados (2× M3 diagonais + 4× pads de canto) via Shape + holes
  const pcbShape = new THREE.Shape();
  // Shape em (x, sy) onde rotateX(-PI/2) mapeia sy -> -Z (logo sy = -z)
  pcbShape.moveTo(-pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, pcbD / 2);
  pcbShape.lineTo(-pcbW / 2, pcbD / 2);
  pcbShape.closePath();
  for (const [hx, hz] of mountHoles) {
    const mh = new THREE.Path();
    mh.absarc(hx, -hz, 1.62, 0, Math.PI * 2, true);
    pcbShape.holes.push(mh);
  }
  for (const p of padCoords) {
    const ph = new THREE.Path();
    ph.absarc(p.x, -p.z, 0.88, 0, Math.PI * 2, true);
    pcbShape.holes.push(ph);
  }
  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, {
    depth: pcbH,
    bevelEnabled: false,
    curveSegments: 20
  });
  pcbGeo.rotateX(-Math.PI / 2);
  pcbGeo.translate(0, baseY, 0);
  const pcbCoreMat = matPcbSubstrate(0x0d4f94);
  const pcb = new THREE.Mesh(pcbGeo, pcbCoreMat);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Textura detalhada da face SUPERIOR (trilhas sob máscara azul, pads estanhados, serigrafia branca)
  const pcbTopTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((z + pcbD / 2) / pcbD) * h;
    ctx.fillStyle = "#0e529a";
    ctx.fillRect(0, 0, w, h);

    // Áreas de cobre sob a máscara de solda (relevo sutil)
    ctx.fillStyle = "#1460ad";
    ctx.fillRect(mx(-20.5), my(-9.8), mx(-0.8) - mx(-20.5), my(9.8) - my(-9.8));
    ctx.fillRect(mx(1.2), my(-9.8), mx(20.5) - mx(1.2), my(9.8) - my(-9.8));
    // Linhas escuras de isolamento entre zonas de cobre
    ctx.strokeStyle = "#0a3e78";
    ctx.lineWidth = 4;
    ctx.strokeRect(mx(-12.5), my(5.8), mx(-4.0) - mx(-12.5), my(9.6) - my(5.8));
    ctx.beginPath();
    ctx.moveTo(mx(1.0), my(-10.0));
    ctx.lineTo(mx(1.0), my(10.0));
    ctx.stroke();

    // Pads quadrados estanhados nos 4 cantos (IN+/IN-/OUT+/OUT-)
    ctx.fillStyle = "#dce3ec";
    for (const p of padCoords) {
      ctx.fillRect(mx(p.x) - 34, my(p.z) - 34, 68, 68);
    }
    // Anéis estanhados largos nos 2 furos de montagem M3 diagonais
    for (const [hx, hz] of mountHoles) {
      ctx.beginPath();
      ctx.arc(mx(hx), my(hz), 62, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pads estanhados sob os 5 pinos do LM2596 e sob o indutor 470
    for (let i = -2; i <= 2; i++) {
      ctx.fillRect(mx(-5.8 + i * 1.7) - 12, my(1.5), 24, 62);
    }
    ctx.fillRect(mx(2.0), my(-3.8), mx(9.2) - mx(2.0), 26);
    ctx.fillRect(mx(2.0), my(8.8), mx(9.2) - mx(2.0), 26);

    // Serigrafia branca nítida (IN+, IN-, OUT+, OUT-, caixas dos componentes)
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 3;
    ctx.strokeRect(mx(-12.6), my(6.2), mx(-4.8) - mx(-12.6), my(9.6) - my(6.2)); // caixa do diodo SS34
    ctx.strokeRect(mx(-0.4), my(-9.6), 34, 148); // caixa dos SMDs centrais

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("IN+", mx(-20.6), my(-4.8));
    ctx.fillText("IN-", mx(-20.6), my(6.2));
    ctx.textAlign = "right";
    ctx.fillText("OUT+", mx(20.6), my(-4.8));
    ctx.fillText("OUT-", mx(20.6), my(6.2));
  });


  // Textura detalhada da face INFERIOR (seta branca IN->OUT, "LM2596HVS DC-DC", grade de vias térmicas)
  // Em PlaneGeometry rotacionado +PI/2 em X, olhando de baixo (-Y -> +Y), +X (OUT) fica à esquerda e -X (IN) à direita.
  // Espelhamos X no canvas para que toda a serigrafia inferior leia corretamente da esquerda para a direita!
  const pcbBotTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((pcbD / 2 - z) / pcbD) * h;
    ctx.fillStyle = "#0e529a";
    ctx.fillRect(0, 0, w, h);

    // Grade 4×5 de vias térmicas sob o CI LM2596HVS (em coordenadas reais de placa)
    ctx.fillStyle = "#0a3b70";
    for (let gx = 0; gx < 5; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        ctx.beginPath();
        ctx.arc(mx(-9.2 + gx * 1.65), my(-8.0 + gz * 1.75), 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Pads quadrados dos 4 cantos + anéis M3
    ctx.fillStyle = "#dce3ec";
    for (const p of padCoords) {
      ctx.fillRect(mx(p.x) - 34, my(p.z) - 34, 68, 68);
    }
    for (const [hx, hz] of mountHoles) {
      ctx.beginPath();
      ctx.arc(mx(hx), my(hz), 62, 0, Math.PI * 2);
      ctx.fill();
    }

    // Espelha X apenas para o texto e a seta (assim OUT fica à esquerda, IN à direita e a seta aponta ← de IN para OUT)
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);

    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(w * 0.60, h * 0.48);
    ctx.lineTo(w * 0.39, h * 0.48);
    ctx.moveTo(w * 0.48, h * 0.31);
    ctx.lineTo(w * 0.39, h * 0.48);
    ctx.lineTo(w * 0.48, h * 0.65);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 40px monospace";
    ctx.textAlign = "center";
    ctx.fillText("LM2596HVS  DC-DC", w * 0.48, h * 0.80);

    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("OUT+", 22, h * 0.25);
    ctx.fillText("OUT-", 22, h * 0.78);
    ctx.textAlign = "right";
    ctx.fillText("IN+", w - 22, h * 0.25);
    ctx.fillText("IN-", w - 22, h * 0.78);
    ctx.restore();
  });
  // Substitui PCB + overlays por placa com furos passantes reais vazados nos 2×M3 e 4 pads de canto
  group.remove(pcb);
  const ringMat = matLeadMetal();
  const drilledPcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, color: 0x0d4f94, topTex: pcbTopTex, bottomTex: pcbBotTex, ringMat,
    holes: [
      ...mountHoles.map(([hx, hz]) => [hx, hz, 1.62, 2.55]),
      ...padCoords.map((p) => [p.x, p.z, 0.88, 1.50])
    ]
  });
  group.add(drilledPcb);
  // 3 pontos de solda THT do trimpot na face inferior
  for (let i = -1; i <= 1; i++) {
    const solder = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 8), ringMat);
    solder.scale.set(1, 0.45, 1);
    solder.position.set(6.6 + i * 2.54, baseY - 0.08, -7.2);
    group.add(solder);
  }

  // 2) Capacitores eletrolíticos SMD de alumínio idênticos à foto:
  //    Entrada: 100 / 63V / VT (Ø9.8 mm) | Saída: 220 / 35v / VT (Ø8.2 mm)
  function buildDetailedSmdCap(diam, height, l1, l2, l3) {
    const cg = new THREE.Group();
    const baseS = diam + 0.5;
    // Base quadrada preta com cantos chanfrados no lado positivo (-Z)
    const bs = new THREE.Shape();
    const hs = baseS / 2;
    const ch = 1.1;
    bs.moveTo(-hs + ch, -hs);
    bs.lineTo(hs - ch, -hs);
    bs.lineTo(hs, -hs + ch);
    bs.lineTo(hs, hs);
    bs.lineTo(-hs, hs);
    bs.lineTo(-hs, -hs + ch);
    bs.closePath();
    const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.9, bevelEnabled: false });
    bg.rotateX(-Math.PI / 2);
    const baseMesh = new THREE.Mesh(bg, matMattePlastic(0x161920));
    baseMesh.castShadow = true;
    cg.add(baseMesh);

    // 2 abas metálicas de solda saindo em -Z e +Z
    for (const sz of [-1, 1]) {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 1.3), ringMat);
      tab.position.set(0, 0.18, sz * (hs + 0.25));
      cg.add(tab);
    }

    // Caneca de alumínio escovado com leve chanfro superior
    const can = new THREE.Mesh(new THREE.CylinderGeometry(diam / 2, diam / 2, height - 1.1, 30), matAluminum());
    can.position.y = 0.9 + (height - 1.1) / 2;
    can.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(diam / 2 - 0.3, diam / 2, 0.35, 30), matAluminum());
    rim.position.y = height - 0.12;
    cg.add(can, rim);

    // Topo impresso: segmento preto de cátodo em +Z + 3 linhas verticais (ex: 100 / 63V / VT)
    const capTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#e2e7ee";
      ctx.fillRect(0, 0, w, h);
      // Faixa/crescente preto de cátodo na borda inferior (+Z)
      ctx.fillStyle = "#171a21";
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.49, Math.PI * 0.16, Math.PI * 0.84);
      ctx.closePath();
      ctx.fill();
      // Texto girado 90° anti-horário igual à foto
      ctx.save();
      ctx.translate(w / 2, h * 0.42);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#18181b";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 46px monospace";
      ctx.fillText(l1, 0, -52);
      ctx.font = "bold 42px monospace";
      ctx.fillText(l2, 0, 2);
      ctx.font = "bold 42px monospace";
      ctx.fillText(l3, 0, 54);
      ctx.restore();
    });
    const capTop = new THREE.Mesh(
      new THREE.CircleGeometry(diam / 2 - 0.32, 28),
      new THREE.MeshStandardMaterial({ map: capTex, metalness: 0.58, roughness: 0.30 })
    );
    capTop.rotation.x = -Math.PI / 2;
    capTop.position.y = height + 0.07;
    cg.add(capTop);
    return cg;
  }

  const capIn = buildDetailedSmdCap(9.8, 10.2, "100", "63V", "VT");
  capIn.position.set(-16.1, topY, 0.9);
  group.add(capIn);

  const capOut = buildDetailedSmdCap(8.2, 10.2, "220", "35v", "VT");
  capOut.position.set(16.6, topY, -0.7);
  group.add(capOut);

  // 3) CI LM2596HVS-ADJ (TO-263-5 / D2PAK-5) com aba metálica larga e gravação a laser real
  const icGrp = new THREE.Group();
  const bw = 10.1, bd = 8.9, bh = 4.45;
  const icTab = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.35, 2.3), ringMat);
  icTab.position.set(0, 0.68, -bd / 2 - 0.75);
  const icBody = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), matEpoxyBlack());
  icBody.position.set(0, bh / 2 + 0.1, 0);
  icBody.castShadow = true;
  icGrp.add(icTab, icBody);

  const icTex = makeCanvasTex(256, 224, (ctx, w, h) => {
    ctx.fillStyle = "#20242c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "center";
    ctx.font = "bold 26px monospace";
    ctx.fillText("JM23RP", w * 0.54, h * 0.28);
    ctx.font = "bold 30px monospace";
    ctx.fillText("LM2596HVS", w * 0.52, h * 0.50);
    ctx.font = "bold 26px monospace";
    ctx.fillText("-ADJ  P+", w * 0.52, h * 0.70);
    // Marca circular de pino 1 no canto inferior esquerdo
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w * 0.16, h * 0.80, 12, 0, Math.PI * 2);
    ctx.stroke();
  });
  const icTop = new THREE.Mesh(
    new THREE.PlaneGeometry(bw * 0.90, bd * 0.86),
    new THREE.MeshStandardMaterial({ map: icTex, roughness: 0.58, metalness: 0.06 })
  );
  icTop.rotation.x = -Math.PI / 2;
  icTop.position.set(0, bh + 0.12, 0);
  icGrp.add(icTop);

  for (let i = -2; i <= 2; i++) {
    const lx = i * 1.70;
    const legH = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 1.9), ringMat);
    legH.position.set(lx, 1.5, bd / 2 + 0.85);
    const legV = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.55, 0.55), ringMat);
    legV.position.set(lx, 0.85, bd / 2 + 1.75);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.42, 1.85), ringMat);
    foot.position.set(lx, 0.21, bd / 2 + 2.55);
    icGrp.add(legH, legV, foot);
  }
  icGrp.position.set(-5.8, topY, -3.9);
  group.add(icGrp);

  // 4) Indutor SMD blindado CD127 "470" (12.0 × 12.0 × 7.0 mm) com fosso circular interno realista
  const indGrp = new THREE.Group();
  const indS = 12.0, indH = 7.0;
  const ferriteDark = matMattePlastic(0x252a33);
  const ferriteCore = matMattePlastic(0x323844);
  const outerShape = makeRoundedRect(indS, indS, 2.2);
  const innerHole = new THREE.Path();
  innerHole.absarc(0, 0, 4.95, 0, Math.PI * 2, true);
  outerShape.holes.push(innerHole);
  const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: indH - 0.4,
    bevelEnabled: true,
    bevelSize: 0.22,
    bevelThickness: 0.22,
    bevelSegments: 2,
    curveSegments: 24
  });
  outerGeo.rotateX(-Math.PI / 2);
  const outerShield = new THREE.Mesh(outerGeo, ferriteDark);
  outerShield.position.y = 0.22;
  outerShield.castShadow = true;
  // Núcleo cilíndrico central separado por leve sulco anular
  const innerDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.55, 4.65, indH - 0.15, 30), ferriteCore);
  innerDrum.position.y = (indH - 0.15) / 2 + 0.1;
  innerDrum.castShadow = true;
  const indTex = makeCanvasTex(192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#363c48";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#11141a";
    ctx.font = "bold 76px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("470", 0, 0);
    ctx.restore();
  });
  const indTop = new THREE.Mesh(
    new THREE.CircleGeometry(4.35, 28),
    new THREE.MeshStandardMaterial({ map: indTex, roughness: 0.62, metalness: 0.08 })
  );
  indTop.rotation.x = -Math.PI / 2;
  indTop.position.y = indH + 0.04;
  indGrp.add(outerShield, innerDrum, indTop);
  indGrp.position.set(5.6, topY, 3.0);
  group.add(indGrp);

  // 5) Trimpot azul 3296W ("W 103") em pé com colar circular e parafuso de latão à esquerda
  const trim = buildCompactTrimpot3296({ flat: false });
  const trimTex = makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#1d5fc4";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0b1a36";
    ctx.font = "bold 54px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("W 103", w * 0.64, h * 0.54);
  });
  const trimLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(9.3, 4.6),
    new THREE.MeshStandardMaterial({ map: trimTex, roughness: 0.35, metalness: 0.05 })
  );
  trimLabel.rotation.x = -Math.PI / 2;
  trimLabel.position.set(0, 9.52, 0);
  trim.group.add(trimLabel);
  trim.group.position.set(6.6, topY, -7.4);
  group.add(trim.group);

  // 6) Diodo Schottky SS34 (faixa cátodo prata à esquerda -X) + 2 SMDs entre o CI e o trimpot
  const diode = buildSmdDiode(4.8, 2.7, 2.1);
  diode.rotation.y = Math.PI; // faixa cátodo voltada para -X, igual à foto
  diode.position.set(-8.6, topY, 7.9);
  group.add(diode);

  // 2 componentes SMD (resistor + capacitor MLCC/LED) alinhados entre o LM2596 e o trimpot
  const smd1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 2.2), matEpoxyBlack());
  smd1.position.set(0.45, topY + 0.425, -7.8);
  const smd2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 2.2), matGlossPlastic(0xc29563));
  smd2.position.set(0.45, topY + 0.475, -4.8);
  for (const sz of [-8.8, -6.8, -5.8, -3.8]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.92, 0.42), ringMat);
    cap.position.set(0.45, topY + 0.46, sz);
    group.add(cap);
  }
  group.add(smd1, smd2);

  // LED indicador SMD sutil próximo à saída
  if (ledOn) {
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.6,
      roughness: 0.3
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.7), ledMat);
    led.position.set(0.45, topY + 0.65, -7.8);
    group.add(led);
  }

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    trim.screwGrp.rotation.y = p * Math.PI * 10;
  };
  setPosition(position);

  group.userData = {
    kind: "buck_lm2596",
    package: "module_lm2596",
    position,
    label: "Conversor Buck LM2596HVS (43×21 mm)",
    setPosition,
    pins: padCoords.map((p) => ({ name: p.name, x: p.x, z: p.z }))
  };
  return group;
}

/* =========================================================================
   2. CONVERSOR BOOST MT3608 — 36.0 × 17.0 × 6.6 mm
   ========================================================================= */
export function createBoostMT36083D({ position = 0.5 } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo MT3608: 36.0 × 17.0 × 6.4–6.6 mm (PCB 1.6 mm + indutor/trimpot ~5.0 mm)
  const pcbW = 36.0, pcbD = 17.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const padCoords = [
    { name: "VOUT+", x: -15.1, z: -4.2 },
    { name: "VOUT-", x: -15.1, z:  4.2 },
    { name: "VIN+",  x:  15.1, z: -4.2 },
    { name: "VIN-",  x:  15.1, z:  4.2 }
  ];

  // 1) PCB azul real com 4 furos passantes vazados (VOUT+/VOUT-/VIN+/VIN-)
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, pcbD / 2);
  pcbShape.lineTo(-pcbW / 2, pcbD / 2);
  pcbShape.closePath();
  for (const p of padCoords) {
    const ph = new THREE.Path();
    ph.absarc(p.x, -p.z, 0.92, 0, Math.PI * 2, true);
    pcbShape.holes.push(ph);
  }
  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, {
    depth: pcbH,
    bevelEnabled: false,
    curveSegments: 18
  });
  pcbGeo.rotateX(-Math.PI / 2);
  pcbGeo.translate(0, baseY, 0);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0c4b8e));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  const ringMat = matLeadMetal();
  const holeMat = matHoleInterior();

  // Textura face SUPERIOR ("front") fiel à foto: VOUT+/VOUT- à esquerda, VIN+/VIN- à direita, caixas brancas
  const pcbTopTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((z + pcbD / 2) / pcbD) * h;
    ctx.fillStyle = "#0c4e94";
    ctx.fillRect(0, 0, w, h);

    // Áreas de cobre sutis sob a máscara azul
    ctx.fillStyle = "#125ca8";
    ctx.fillRect(mx(-17.4), my(-8.0), mx(-0.8) - mx(-17.4), my(8.0) - my(-8.0));
    ctx.fillRect(mx(0.6), my(-8.0), mx(17.4) - mx(0.6), my(8.0) - my(-8.0));

    // 4 pads retangulares largos estanhados nos cantos (5.2 × 3.4 mm)
    ctx.fillStyle = "#dce3ec";
    for (const p of padCoords) {
      ctx.fillRect(mx(p.x - 2.6), my(p.z - 1.7), mx(p.x + 2.6) - mx(p.x - 2.6), my(p.z + 1.7) - my(p.z - 1.7));
    }
    // Pads estanhados laterais do indutor YX 220
    ctx.fillRect(mx(-0.2), my(-5.6), mx(1.8) - mx(-0.2), my(-0.2) - my(-5.6));
    ctx.fillRect(mx(9.2), my(-5.6), mx(11.4) - mx(9.2), my(-0.2) - my(-5.6));

    // Serigrafia branca: contornos dos componentes e rótulos
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 4;
    ctx.strokeRect(mx(-9.6), my(-7.6), mx(-1.6) - mx(-9.6), my(-4.6) - my(-7.6)); // diodo SS34
    ctx.strokeRect(mx(-0.1), my(-7.8), mx(11.4) - mx(-0.1), my(2.0) - my(-7.8)); // indutor YX 220
    ctx.strokeRect(mx(-1.2), my(3.7), mx(0.6) - mx(-1.2), my(7.4) - my(3.7));    // resistor 0603
    ctx.strokeRect(mx(1.4), my(3.2), mx(4.2) - mx(1.4), my(7.4) - my(3.2));      // MLCC esq
    ctx.strokeRect(mx(9.2), my(3.2), mx(11.8) - mx(9.2), my(7.4) - my(3.2));     // MLCC dir

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("VOUT+", mx(-17.4), my(-6.2));
    ctx.fillText("VOUT-", mx(-17.4), my(7.6));
    ctx.textAlign = "right";
    ctx.fillText("VIN+", mx(17.4), my(-6.2));
    ctx.fillText("VIN-", mx(17.4), my(7.6));
  });


  // Textura face INFERIOR ("back") espelhada em X para leitura correta olhando por baixo (-Y -> +Y)
  const pcbBotTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((pcbD / 2 - z) / pcbD) * h;
    ctx.fillStyle = "#0c4e94";
    ctx.fillRect(0, 0, w, h);

    // 4 pads retangulares estanhados nos cantos
    ctx.fillStyle = "#dce3ec";
    for (const p of padCoords) {
      ctx.fillRect(mx(p.x - 2.6), my(p.z + 1.7), mx(p.x + 2.6) - mx(p.x - 2.6), my(p.z - 1.7) - my(p.z + 1.7));
    }

    // Espelha X para serigrafia inferior (VIN+/VIN- à esquerda, VOUT+/VOUT- à direita, MT3608 ao centro, MH embaixo)
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 50px serif";
    ctx.textAlign = "center";
    ctx.fillText("MT3608", w * 0.52, h * 0.50);
    ctx.font = "bold 32px serif";
    ctx.fillText("MH", w * 0.34, h * 0.92);

    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("VIN+", 18, h * 0.18);
    ctx.fillText("VIN-", 18, h * 0.92);
    ctx.textAlign = "right";
    ctx.fillText("VOUT+", w - 18, h * 0.18);
    ctx.fillText("VOUT-", w - 18, h * 0.92);
    ctx.restore();
  });
  // Substitui PCB + overlays por placa com os 4 furos passantes reais vazados nos pads
  group.remove(pcb);
  const drilledPcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, color: 0x0c4b8e, topTex: pcbTopTex, bottomTex: pcbBotTex, ringMat,
    holes: padCoords.map((p) => [p.x, p.z, 0.92, 1.55])
  });
  group.add(drilledPcb);
  for (const [sx, sz] of [[-8.6, 1.4], [-3.8, 1.4], [-6.2, 4.1]]) {
    const solder = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 10), ringMat);
    solder.scale.set(1, 0.48, 1);
    solder.position.set(sx, baseY - 0.10, sz);
    group.add(solder);
  }

  // 2) Trimpot azul 3296 deitado ("BENTENG 3296®" + esquema 1-2-3) com parafuso saindo em +Z (-X)
  const trimGrp = new THREE.Group();
  const trimBlueMat = matGlossPlastic(0x2f7fd4);
  const trimBody = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.8, 9.5), trimBlueMat);
  trimBody.position.y = 2.4;
  trimBody.castShadow = true;
  trimGrp.add(trimBody);
  // 2 pequenas orelhas moldadas na borda traseira (-Z) do trimpot 3296
  for (const ex of [-4.25, 4.25]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(1.0, 4.8, 0.85), trimBlueMat);
    ear.position.set(ex, 2.4, -5.05);
    trimGrp.add(ear);
  }
  // Serigrafia em baixo-relevo no topo do trimpot (BENTENG / 3296® + símbolo do potenciômetro)
  const trimTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#2f7fd4";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI); // texto invertido exatamente como na foto de referência
    ctx.fillStyle = "#1a569e";
    ctx.strokeStyle = "#1a569e";
    ctx.lineWidth = 4;
    ctx.textAlign = "center";
    ctx.font = "bold 32px sans-serif";
    ctx.fillText("BENTENG", 0, -56);
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("3296®", 0, -14);
    // Símbolo de resistor zig-zag + cursor 2 CW
    ctx.beginPath();
    ctx.moveTo(-70, 42);
    ctx.lineTo(-42, 42);
    for (let k = 0; k < 5; k++) {
      ctx.lineTo(-34 + k * 16, k % 2 === 0 ? 28 : 56);
    }
    ctx.lineTo(48, 42);
    ctx.lineTo(74, 42);
    ctx.stroke();
    ctx.font = "bold 24px monospace";
    ctx.fillText("3", -84, 50);
    ctx.fillText("1", 86, 50);
    ctx.fillText("2  CW", 0, 86);
    ctx.restore();
  });
  const trimTop = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 9.2),
    new THREE.MeshStandardMaterial({ map: trimTex, roughness: 0.42, metalness: 0.04 })
  );
  trimTop.rotation.x = -Math.PI / 2;
  trimTop.position.y = 4.82;
  trimGrp.add(trimTop);

  // Parafuso de latão giratório saindo pela borda frontal-esquerda (+Z, -X)
  const screwPivot = new THREE.Group();
  screwPivot.position.set(-3.1, 2.4, 4.75 + 0.72);
  const screwCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 1.55, 20), matGoldMetal());
  screwCyl.rotation.x = Math.PI / 2;
  const screwSlot = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.36, 0.35), holeMat);
  screwSlot.position.z = 0.68;
  screwPivot.add(screwCyl, screwSlot);
  trimGrp.add(screwPivot);

  trimGrp.position.set(-6.2, topY, 2.55);
  group.add(trimGrp);

  // 3) Indutor SMD blindado CD105 "YX 220" (9.8 × 9.8 × 5.0 mm) com fosso anular e abas laterais largas
  const indGrp = new THREE.Group();
  const indS = 9.8, indH = 5.0;
  const indOuter = makeRoundedRect(indS, indS, 2.1);
  const indHole = new THREE.Path();
  indHole.absarc(0, 0, 3.95, 0, Math.PI * 2, true);
  indOuter.holes.push(indHole);
  const indOuterGeo = new THREE.ExtrudeGeometry(indOuter, {
    depth: indH - 0.35,
    bevelEnabled: true,
    bevelSize: 0.20,
    bevelThickness: 0.20,
    bevelSegments: 2,
    curveSegments: 24
  });
  indOuterGeo.rotateX(-Math.PI / 2);
  const indShield = new THREE.Mesh(indOuterGeo, matMattePlastic(0x282d36));
  indShield.position.y = 0.2;
  indShield.castShadow = true;
  const indCore = new THREE.Mesh(new THREE.CylinderGeometry(3.62, 3.70, indH - 0.12, 28), matMattePlastic(0x3a404c));
  indCore.position.y = (indH - 0.12) / 2 + 0.08;
  indCore.castShadow = true;
  const indTex = makeCanvasTex(192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#3e4552";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0f1218";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 46px monospace";
    ctx.fillText("YX", w * 0.44, h * 0.37);
    ctx.font = "bold 50px monospace";
    ctx.fillText("220", w * 0.52, h * 0.65);
  });
  const indTop = new THREE.Mesh(
    new THREE.CircleGeometry(3.45, 28),
    new THREE.MeshStandardMaterial({ map: indTex, roughness: 0.58, metalness: 0.06 })
  );
  indTop.rotation.x = -Math.PI / 2;
  indTop.position.y = indH + 0.03;
  // 2 terminais metálicos largos saindo em -X e +X
  for (const sx of [-1, 1]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 4.4), ringMat);
    tab.position.set(sx * (indS / 2 + 0.28), 0.68, 0);
    indGrp.add(tab);
  }
  indGrp.add(indShield, indCore, indTop);
  indGrp.position.set(5.6, topY, -3.0);
  group.add(indGrp);

  // 4) Diodo Schottky SS34 (faixa cátodo prata em -X + gravação "SS34")
  const diode = buildSmdDiode(4.6, 2.6, 2.0);
  diode.rotation.y = Math.PI; // faixa cátodo em -X voltada para VOUT+
  const dTex = makeCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1c2028";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 32px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SS34", w * 0.54, h * 0.52);
  });
  const dLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 2.1),
    new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.55 })
  );
  dLbl.rotation.x = -Math.PI / 2;
  dLbl.rotation.z = Math.PI;
  dLbl.position.set(-0.68, 2.165, 0);
  diode.add(dLbl);
  diode.position.set(-5.6, topY, -6.1);
  group.add(diode);

  // 5) CI MT3608 (SOT-23-6: 1.6 × 1.1 × 2.9 mm com 6 terminais gull-wing)
  const icGrp = new THREE.Group();
  const icBody = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.05, 2.9), matEpoxyBlack());
  icBody.position.y = 0.60;
  icBody.castShadow = true;
  icGrp.add(icBody);
  for (const sx of [-1, 1]) {
    for (const lz of [-0.95, 0, 0.95]) {
      const lead = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, 0.42), ringMat);
      lead.position.set(sx * 1.12, 0.14, lz);
      icGrp.add(lead);
    }
  }
  icGrp.position.set(6.7, topY, 5.2);
  group.add(icGrp);

  // 6) 2× Capacitores cerâmicos SMD 1206 (22 µF) bege com ponteiras metálicas + 1× resistor 0603
  const cerMat = matGlossPlastic(0x9a7554);
  for (const cx of [2.8, 10.5]) {
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.45, 2.6), cerMat);
    cBody.position.set(cx, topY + 0.725, 5.3);
    cBody.castShadow = true;
    group.add(cBody);
    for (const sz of [-1, 1]) {
      const endCap = new THREE.Mesh(new THREE.BoxGeometry(1.80, 1.48, 0.58), ringMat);
      endCap.position.set(cx, topY + 0.74, 5.3 + sz * 1.38);
      group.add(endCap);
    }
  }
  // Resistor de feedback SMD 0603/0805 preto à esquerda do MLCC
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.6), matEpoxyBlack());
  rBody.position.set(-0.3, topY + 0.325, 5.6);
  group.add(rBody);
  for (const sz of [-1, 1]) {
    const rCap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.68, 0.42), ringMat);
    rCap.position.set(-0.3, topY + 0.34, 5.6 + sz * 0.92);
    group.add(rCap);
  }

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    screwPivot.rotation.z = p * Math.PI * 10;
  };
  setPosition(position);

  group.userData = {
    kind: "boost_mt3608",
    package: "module_mt3608",
    position,
    label: "Conversor Boost MT3608 (36×17 mm)",
    setPosition,
    pins: padCoords.map((p) => ({ name: p.name, x: p.x, z: p.z }))
  };
  return group;
}

/** Helper: Capacitor eletrolítico SMD detalhado com base chanfrada e 3 linhas verticais no topo */
function buildXlSmdCap(diam, height, l1, l2, l3, ringMat) {
  const cg = new THREE.Group();
  const baseS = diam + 0.5;
  const hs = baseS / 2;
  const ch = 1.1;
  const bs = new THREE.Shape();
  bs.moveTo(-hs + ch, -hs);
  bs.lineTo(hs - ch, -hs);
  bs.lineTo(hs, -hs + ch);
  bs.lineTo(hs, hs);
  bs.lineTo(-hs, hs);
  bs.lineTo(-hs, -hs + ch);
  bs.closePath();
  const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.9, bevelEnabled: false });
  bg.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(bg, matMattePlastic(0x161920));
  baseMesh.castShadow = true;
  cg.add(baseMesh);

  for (const sz of [-1, 1]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 1.3), ringMat);
    tab.position.set(0, 0.18, sz * (hs + 0.25));
    cg.add(tab);
  }
  const can = new THREE.Mesh(new THREE.CylinderGeometry(diam / 2, diam / 2, height - 1.1, 30), matAluminum());
  can.position.y = 0.9 + (height - 1.1) / 2;
  can.castShadow = true;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(diam / 2 - 0.3, diam / 2, 0.35, 30), matAluminum());
  rim.position.y = height - 0.12;
  cg.add(can, rim);

  const capTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#e2e7ee";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#171a21";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.49, -Math.PI * 0.84, -Math.PI * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.translate(w / 2, h * 0.58);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 46px monospace";
    ctx.fillText(l1, 0, -50);
    ctx.font = "bold 42px monospace";
    ctx.fillText(l2, 0, 2);
    ctx.font = "bold 40px monospace";
    ctx.fillText(l3, 0, 52);
    ctx.restore();
  });
  const capTop = new THREE.Mesh(
    new THREE.CircleGeometry(diam / 2 - 0.32, 28),
    new THREE.MeshStandardMaterial({ map: capTex, metalness: 0.58, roughness: 0.30 })
  );
  capTop.rotation.x = -Math.PI / 2;
  capTop.position.y = height + 0.07;
  cg.add(capTop);
  return cg;
}

/** Helper: Indutor toroidal vertical amarelo com hélice contínua 3D de cobre esmaltado */
function buildXlToroid(majorR = 4.6, tubeR = 1.85, turns = 26) {
  const torGrp = new THREE.Group();
  const wireR = 0.36;
  const rCoil = tubeR + wireR * 0.92;
  const centerY = majorR + rCoil + 0.25;

  const coreMesh = new THREE.Mesh(new THREE.TorusGeometry(majorR, tubeR, 20, 44), matGlossPlastic(0xfacc15));
  coreMesh.position.y = centerY;
  coreMesh.castShadow = true;
  torGrp.add(coreMesh);

  // Hélice toroidal contínua 100% perpendicular à seção do núcleo em toda a circunferência
  const gap = 0.26;
  const aStart = -Math.PI / 2 + gap;
  const aEnd = (3 * Math.PI) / 2 - gap;
  const steps = turns * 12;
  const helixPts = [
    new THREE.Vector3(1.1, 0.0, 2.2),
    new THREE.Vector3(1.1, 0.9, 1.9)
  ];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const theta = aStart + u * (aEnd - aStart);
    const phi = u * turns * Math.PI * 2;
    const rho = majorR + rCoil * Math.cos(phi);
    helixPts.push(
      new THREE.Vector3(
        rho * Math.cos(theta),
        centerY + rho * Math.sin(theta),
        rCoil * Math.sin(phi)
      )
    );
  }
  helixPts.push(
    new THREE.Vector3(-1.1, 0.9, -1.9),
    new THREE.Vector3(-1.1, 0.0, -2.2)
  );

  const copperMat = matCopper();
  const coilCurve = new THREE.CatmullRomCurve3(helixPts, false, "centripetal", 0.15);
  const coilMesh = new THREE.Mesh(
    new THREE.TubeGeometry(coilCurve, steps * 2, wireR, 8, false),
    copperMat
  );
  coilMesh.castShadow = true;
  torGrp.add(coilMesh);
  return torGrp;
}

/** Helper: CI XLSEMI XL4015E1 (TO-263-5) com gravação a laser realista */
function buildXl4015Ic(ringMat) {
  const icGrp = new THREE.Group();
  const bw = 10.2, bd = 8.9, bh = 4.45;
  const icTab = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.35, 2.3), ringMat);
  icTab.position.set(0, 0.68, -bd / 2 - 0.75);
  const icBody = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), matEpoxyBlack());
  icBody.position.set(0, bh / 2 + 0.1, 0);
  icBody.castShadow = true;
  icGrp.add(icTab, icBody);

  const icTex = makeCanvasTex(256, 224, (ctx, w, h) => {
    ctx.fillStyle = "#20242c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "center";
    ctx.font = "bold 28px monospace";
    ctx.fillText("XLSEMI", w * 0.50, h * 0.28);
    ctx.font = "bold 30px monospace";
    ctx.fillText("XL4015E1", w * 0.50, h * 0.52);
    ctx.font = "bold 26px monospace";
    ctx.fillText("60239", w * 0.50, h * 0.74);
  });
  const icTop = new THREE.Mesh(
    new THREE.PlaneGeometry(bw * 0.90, bd * 0.86),
    new THREE.MeshStandardMaterial({ map: icTex, roughness: 0.58, metalness: 0.06 })
  );
  icTop.rotation.x = -Math.PI / 2;
  icTop.position.set(0, bh + 0.12, 0);
  icGrp.add(icTop);

  for (let i = -2; i <= 2; i++) {
    const lx = i * 1.70;
    const legH = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 1.9), ringMat);
    legH.position.set(lx, 1.5, bd / 2 + 0.85);
    const legV = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.55, 0.55), ringMat);
    legV.position.set(lx, 0.85, bd / 2 + 1.75);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.42, 1.85), ringMat);
    foot.position.set(lx, 0.21, bd / 2 + 2.55);
    icGrp.add(legH, legV, foot);
  }
  return icGrp;
}

/** Helper: Borne azul 2 vias compacto para módulo XL4015 CC/CV */
function buildBlueTerminal2P(ringMat, holeMat) {
  const g = new THREE.Group();
  const blueMat = matGlossPlastic(0x0284c7);
  const screwMat = matAluminum();
  const pitch = 5.08;
  const w = 10.2, h = 9.8, d = 7.5;
  const body = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), blueMat);
  body.position.y = h / 2;
  body.castShadow = true;
  g.add(body);
  for (let i = 0; i < 2; i++) {
    const lz = (-0.5 + i) * pitch;
    // Poço circular superior + parafuso Phillips
    const well = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.5, 20), holeMat);
    well.position.set(0, h - 0.12, lz);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.45, 20), screwMat);
    head.position.set(0, h - 0.10, lz);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 0.38), holeMat);
    s1.position.set(0, h + 0.10, lz);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 1.75), holeMat);
    s2.position.set(0, h + 0.10, lz);
    // Abertura lateral de entrada do fio (-X local) + gaiola metálica
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.8, 3.2), holeMat);
    port.position.set(-d / 2 + 0.32, 3.4, lz);
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.5, 2.4), ringMat);
    cage.position.set(-d / 2 + 0.62, 3.3, lz);
    g.add(well, head, s1, s2, port, cage);
  }
  return g;
}

/* =========================================================================
   3. CONVERSOR BUCK 5A XL4015 (1 TRIMPOT CV) — 54.0 × 23.0 × 15.0 mm
   ========================================================================= */
export function createBuckXL40153D({ position = 0.5, withHeatsink = false } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo XL4015 5A CV: 54.0 × 23.0 × 15.0 mm, 2 furos Ø3.2 mm diagonais
  const pcbW = 54.0, pcbD = 23.0, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const mountHoles = [
    [-16.8, -8.2],
    [16.8, 8.2]
  ];
  const padCoords = [
    { name: "OUT-", x: -24.8, z: -8.8 },
    { name: "OUT+", x: -24.8, z:  8.8 },
    { name: "IN-",  x:  24.8, z: -8.8 },
    { name: "IN+",  x:  24.8, z:  8.8 }
  ];

  // 1) PCB azul com 6 furos vazados reais
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, pcbD / 2);
  pcbShape.lineTo(-pcbW / 2, pcbD / 2);
  pcbShape.closePath();
  for (const [hx, hz] of mountHoles) {
    const mh = new THREE.Path();
    mh.absarc(hx, -hz, 1.62, 0, Math.PI * 2, true);
    pcbShape.holes.push(mh);
  }
  for (const p of padCoords) {
    const ph = new THREE.Path();
    ph.absarc(p.x, -p.z, 0.92, 0, Math.PI * 2, true);
    pcbShape.holes.push(ph);
  }
  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, { depth: pcbH, bevelEnabled: false, curveSegments: 20 });
  pcbGeo.rotateX(-Math.PI / 2);
  pcbGeo.translate(0, baseY, 0);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0c4e94));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  const holeMat = matHoleInterior();
  const ringMat = matLeadMetal();

  // Serigrafia superior fiel às fotos (OUT-/OUT+ esq, IN-/IN+ dir, D1, D2, R3, grade de vias térmicas)
  const pcbTopTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((z + pcbD / 2) / pcbD) * h;
    ctx.fillStyle = "#0d529a";
    ctx.fillRect(0, 0, w, h);

    // Áreas de cobre sutis
    ctx.fillStyle = "#1360b0";
    ctx.fillRect(mx(-26.0), my(-10.5), mx(0.8) - mx(-26.0), my(10.5) - my(-10.5));
    ctx.fillRect(mx(1.6), my(-10.5), mx(26.0) - mx(1.6), my(10.5) - my(-10.5));

    // Pads quadrados nos 4 cantos + pads do toroide + pads do CI
    ctx.fillStyle = "#dce3ec";
    for (const p of padCoords) {
      ctx.fillRect(mx(p.x) - 30, my(p.z) - 34, 60, 68);
    }
    ctx.fillRect(mx(-9.8), my(-2.2), 44, 44);
    ctx.fillRect(mx(-7.6), my(2.2), 44, 44);

    // Grade de vias térmicas estanhadas entre o toroide e o XL4015
    for (let gx = 0; gx < 4; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        ctx.beginPath();
        ctx.arc(mx(-2.6 + gx * 1.45), my(-6.2 + gz * 1.7), 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Serigrafia branca
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 3;
    ctx.strokeRect(mx(-12.2), my(-10.4), mx(-4.4) - mx(-12.2), my(-6.2) - my(-10.4)); // D1
    ctx.strokeRect(mx(1.8), my(-10.5), mx(13.8) - mx(1.8), my(5.2) - my(-10.5)); // XL4015
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("OUT-", mx(-26.2), my(-5.2));
    ctx.fillText("OUT+", mx(-26.2), my(6.2));
    ctx.textAlign = "right";
    ctx.fillText("IN-", mx(26.2), my(-5.2));
    ctx.fillText("IN+", mx(26.2), my(6.2));
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText("D1", mx(-2.8), my(-8.0));
    ctx.fillText("D2", mx(-14.0), my(6.5));
    ctx.fillText("R3", mx(-9.6), my(6.5));
  });
  group.remove(pcb);
  const drilledPcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, color: 0x0c4e94, topTex: pcbTopTex, ringMat,
    holes: [
      ...mountHoles.map(([hx, hz]) => [hx, hz, 1.62, 2.4]),
      ...padCoords.map((p) => [p.x, p.z, 0.92, 1.55])
    ]
  });
  group.add(drilledPcb);

  // 2) 2× Capacitores eletrolíticos SMD 220uF 50V VRT (Ø10 × 10.5 mm)
  const capOut = buildXlSmdCap(10.0, 10.5, "220", "50V", "VRT", ringMat);
  capOut.position.set(-21.2, topY, 0.4);
  const capIn = buildXlSmdCap(10.0, 10.5, "220", "50V", "VRT", ringMat);
  capIn.position.set(21.2, topY, -0.4);
  group.add(capOut, capIn);

  // 3) CI XLSEMI XL4015E1 (TO-263-5) + dissipador aletado opcional
  const ic = buildXl4015Ic(ringMat);
  ic.position.set(7.8, topY, -4.2);
  group.add(ic);

  if (withHeatsink) {
    const hsMat = matAluminum();
    const hsBase = new THREE.Mesh(new THREE.BoxGeometry(15.0, 1.4, 10.0), hsMat);
    hsBase.position.set(7.8, topY + 4.55 + 0.7, -4.2);
    hsBase.castShadow = true;
    group.add(hsBase);
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(15.0, 4.0, 0.9), hsMat);
      fin.position.set(7.8, topY + 4.55 + 1.4 + 2.0, -4.2 + i * 2.1);
      fin.castShadow = true;
      group.add(fin);
    }
  }

  // 4) Indutor toroidal vertical de cobre (Ø14.2 mm, apoiado sobre topY paralelo a X)
  const torGrp = buildXlToroid(4.6, 1.85, 26);
  torGrp.position.set(-7.6, topY, 1.2);
  group.add(torGrp);

  // 5) Diodo Schottky SS54 (D1) sem z-fighting no rótulo
  const diode = buildSmdDiode(5.2, 3.2, 2.3);
  diode.rotation.y = Math.PI;
  const dTex = makeCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1c2028";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 30px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SS54", w * 0.52, h * 0.52);
  });
  const dLbl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.55 }));
  dLbl.rotation.x = -Math.PI / 2;
  dLbl.rotation.z = Math.PI;
  dLbl.position.set(-0.78, 2.465, 0);
  diode.add(dLbl);
  diode.position.set(-8.2, topY, -8.3);
  group.add(diode);

  // 6) Trimpot azul 3296W ("W 503") em pé na borda inferior (+Z) com parafuso à direita (+X)
  const trim = buildCompactTrimpot3296({ flat: false });
  trim.group.rotation.y = Math.PI; // parafuso de latão no lado direito (+X) igual à foto
  const trimTex = makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#1d5fc4";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0b1a36";
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("W 503", w * 0.64, h * 0.52);
  });
  const trimLbl = new THREE.Mesh(new THREE.PlaneGeometry(9.3, 4.6), new THREE.MeshStandardMaterial({ map: trimTex, roughness: 0.35 }));
  trimLbl.rotation.x = -Math.PI / 2;
  trimLbl.position.set(0, 9.52, 0);
  trim.group.add(trimLbl);
  trim.group.position.set(3.2, topY, 8.6);
  group.add(trim.group);

  // 7) LED SMD D2 + resistor R3 + SMDs auxiliares
  const ledMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.8, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5, roughness: 0.3 })
  );
  ledMesh.position.set(-14.2, topY + 0.4, 9.2);
  const r3 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 1.2), matEpoxyBlack());
  r3.position.set(-9.6, topY + 0.35, 9.2);
  const cAux = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 2.6), matGlossPlastic(0xc29563));
  cAux.position.set(14.5, topY + 0.45, 3.5);
  group.add(ledMesh, r3, cAux);

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    trim.screwGrp.rotation.y = p * Math.PI * 10;
  };
  setPosition(position);

  group.userData = {
    kind: "buck_xl4015",
    package: "module_xl4015",
    position,
    label: "Conversor Buck 5A XL4015 CV (54×23 mm)",
    setPosition,
    pins: padCoords.map((p) => ({ name: p.name, x: p.x, z: p.z }))
  };
  return group;
}

/* =========================================================================
   3B. CONVERSOR BUCK 5A XL4015 CC/CV (2 TRIMPOTS + BORNES) — 51.0 × 26.3 × 14.5 mm
   ========================================================================= */
export function createBuckXL4015CCCV3D({ position = 0.5, currentPosition = 0.5, ledOn = true } = {}) {
  const group = new THREE.Group();
  // Datasheet módulo XL4015 5A CC/CV (2 trimpots + bornes azuis): 51.0 × 26.3 × 14.5 mm, 4 furos M3 nos cantos
  const pcbW = 51.0, pcbD = 26.3, pcbH = 1.6;
  const baseY = 0.2;
  const topY = baseY + pcbH;

  const mountHoles = [
    [-22.4, -10.2],
    [ 22.4, -10.2],
    [-22.4,  10.2],
    [ 22.4,  10.2]
  ];

  // 1) PCB azul com 4 furos M3 nos cantos
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, -pcbD / 2);
  pcbShape.lineTo(pcbW / 2, pcbD / 2);
  pcbShape.lineTo(-pcbW / 2, pcbD / 2);
  pcbShape.closePath();
  for (const [hx, hz] of mountHoles) {
    const mh = new THREE.Path();
    mh.absarc(hx, -hz, 1.62, 0, Math.PI * 2, true);
    pcbShape.holes.push(mh);
  }
  const pcbGeo = new THREE.ExtrudeGeometry(pcbShape, { depth: pcbH, bevelEnabled: false, curveSegments: 20 });
  pcbGeo.rotateX(-Math.PI / 2);
  pcbGeo.translate(0, baseY, 0);
  const pcb = new THREE.Mesh(pcbGeo, matPcbSubstrate(0x0c4b8e));
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  const holeMat = matHoleInterior();
  const ringMat = matLeadMetal();

  // Serigrafia superior fiel às fotos do XL4015 CC/CV (IN+/IN-, OUT+/OUT-, R/G/B, U3, C1..C5, R3/R4)
  const pcbTopTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const mx = (x) => ((x + pcbW / 2) / pcbW) * w;
    const my = (z) => ((z + pcbD / 2) / pcbD) * h;
    ctx.fillStyle = "#0c4e94";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 3;
    ctx.strokeRect(mx(-16.4), my(-8.0), mx(-12.2) - mx(-16.4), my(-1.6) - my(-8.0)); // U3
    ctx.strokeRect(mx(9.6), my(-7.2), mx(15.6) - mx(9.6), my(-1.4) - my(-7.2));     // LM358
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("IN+", mx(-22.2), my(-6.2));
    ctx.fillText("IN-", mx(-22.2), my(8.2));
    ctx.textAlign = "right";
    ctx.fillText("OUT+", mx(22.2), my(-6.2));
    ctx.fillText("OUT-", mx(22.2), my(8.2));
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText("U3", mx(-12.2), my(-8.8));
    ctx.fillText("R", mx(9.6), my(-11.4));
    ctx.fillText("G", mx(12.6), my(-11.4));
    ctx.fillText("B", mx(15.6), my(-11.4));
    ctx.fillText("R3", mx(-3.6), my(-4.8));
    ctx.fillText("R4", mx(0.2), my(-4.8));
  });
  group.remove(pcb);
  const drilledPcb = buildDrilledPcb({
    w: pcbW, h: pcbH, d: pcbD, baseY, color: 0x0c4b8e, topTex: pcbTopTex, ringMat,
    holes: mountHoles.map(([hx, hz]) => [hx, hz, 1.62, 2.35])
  });
  group.add(drilledPcb);

  // 2) 2× Bornes KRE azuis 2 vias detalhados (IN à esquerda voltado p/ -X, OUT à direita voltado p/ +X)
  const termIn = createTerminalBlockKRE3D({ ways: 2, color: "#0284c7", showPins: false });
  termIn.rotation.y = -Math.PI / 2;
  termIn.position.set(-21.5, topY - 0.05, 0);
  const termOut = createTerminalBlockKRE3D({ ways: 2, color: "#0284c7", showPins: false });
  termOut.rotation.y = Math.PI / 2;
  termOut.position.set(21.5, topY - 0.05, 0);
  group.add(termIn, termOut);

  // 3) 2× Trimpots azuis 3296W lado a lado na borda superior (-Z): CV (tensão) e CC (corrente)
  function makeLabeledTrimpot(text) {
    const t = buildCompactTrimpot3296({ flat: false });
    const tex = makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = "#1d5fc4";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0b1a36";
      ctx.font = "bold 46px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, w * 0.64, h * 0.54);
    });
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(9.3, 4.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(0, 9.52, 0);
    t.group.add(lbl);
    return t;
  }
  const trimV = makeLabeledTrimpot("W 103");
  trimV.group.position.set(-5.6, topY, -10.3);
  const trimI = makeLabeledTrimpot("W 103");
  trimI.group.position.set(4.5, topY, -10.3);
  group.add(trimV.group, trimI.group);

  // 4) CI XLSEMI XL4015E1 (aba voltada para +Z, 5 pinos apontando para -Z igual às fotos CC/CV)
  const ic = buildXl4015Ic(ringMat);
  ic.rotation.y = Math.PI;
  ic.position.set(-4.5, topY, 6.4);
  group.add(ic);

  // 5) Indutor toroidal vertical de cobre (perpendicular a X, apoiado sobre topY ao lado do XL4015)
  const torGrp = buildXlToroid(4.5, 1.85, 26);
  torGrp.rotation.y = Math.PI / 2;
  torGrp.position.set(6.4, topY, 1.0);
  group.add(torGrp);

  // 6) Diodo Schottky SS54 (SMC) na borda inferior sob o toroide
  const diode = buildSmdDiode(5.4, 3.5, 2.3);
  const dTex = makeCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = "#1c2028";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 30px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SS54", w * 0.52, h * 0.52);
  });
  const dLbl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.6), new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.55 }));
  dLbl.rotation.x = -Math.PI / 2;
  dLbl.position.set(-0.82, 2.465, 0);
  diode.add(dLbl);
  diode.position.set(4.8, topY, 10.0);
  group.add(diode);

  // 7) 2× Capacitores eletrolíticos SMD 220uF 50V VT (Ø9.2 × 10.2 mm)
  const capIn = buildXlSmdCap(9.2, 10.2, "220", "50v", "VT", ringMat);
  capIn.position.set(-14.2, topY, 5.6);
  const capOut = buildXlSmdCap(9.2, 10.2, "220", "50v", "VT", ringMat);
  capOut.position.set(14.2, topY, 5.6);
  group.add(capIn, capOut);

  // 8) Amp-Op LM358 (SOIC-8) + Regulador U3 (SOT-89) + 3 LEDs de status (R, G, B)
  const opAmp = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.4, 5.0), matEpoxyBlack());
  opAmp.position.set(12.6, topY + 0.7, -4.3);
  group.add(opAmp);
  for (const sx of [-1, 1]) {
    for (let k = -1.5; k <= 1.5; k += 1) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.45), ringMat);
      l.position.set(12.6 + sx * 2.45, topY + 0.14, -4.3 + k * 1.27);
      group.add(l);
    }
  }
  const u3 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 4.5), matEpoxyBlack());
  u3.position.set(-14.3, topY + 0.65, -4.8);
  group.add(u3);

  const ledSpecs = [
    { x: 9.6,  col: 0xef4444, on: ledOn },
    { x: 12.6, col: 0x22c55e, on: false },
    { x: 15.6, col: 0x3b82f6, on: ledOn }
  ];
  for (const ls of ledSpecs) {
    const lm = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.75, 1.0),
      new THREE.MeshStandardMaterial({
        color: ls.col,
        emissive: ls.col,
        emissiveIntensity: ls.on ? 1.8 : 0.08,
        roughness: 0.3
      })
    );
    lm.position.set(ls.x, topY + 0.38, -9.8);
    group.add(lm);
  }

  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.position = p;
    trimV.screwGrp.rotation.y = p * Math.PI * 10;
  };
  const setCurrentPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    group.userData.currentPosition = p;
    trimI.screwGrp.rotation.y = p * Math.PI * 10;
  };
  setPosition(position);
  setCurrentPosition(currentPosition);

  group.userData = {
    kind: "buck_xl4015_cccv",
    package: "module_xl4015_cccv",
    position,
    currentPosition,
    label: "Conversor Buck 5A XL4015 CC/CV 2 Trimpots (51×26.3 mm)",
    setPosition,
    setCurrentPosition,
    pins: [
      { name: "IN+",  x: -25.4, z: -2.54 },
      { name: "IN-",  x: -25.4, z:  2.54 },
      { name: "OUT+", x:  25.4, z: -2.54 },
      { name: "OUT-", x:  25.4, z:  2.54 }
    ]
  };
  return group;
}

/* =========================================================================
   4. VOLTÍMETRO / AMPERÍMETRO DIGITAL DSN-VC288 (0.28") — 48.0 × 29.0 × 21.0 mm
   ========================================================================= */
export function createMeterDSNVC2883D({ volts = "12.3", amps = "2.80" } = {}) {
  const group = new THREE.Group();
  // Datasheet DSN-VC288:
  // - Moldura frontal (bezel): 48.0 × 29.0 × 2.5 mm
  // - Corpo traseiro (recorte 45.5 × 26.5 mm): 45.2 × 26.2 × 18.5 mm → profundidade total 21.0 mm
  const bezelW = 48.0, bezelD = 29.0, bezelH = 2.5;
  const bodyW = 45.2, bodyD = 26.2, bodyH = 16.5;
  const jstRearH = 2.0;
  const baseY = 0.0;
  const flangeY = baseY + jstRearH + bodyH; // y = 18.5 mm (profundidade total 21.0 mm)

  const absMat = matMattePlastic(0x161920);
  const clipMat = matMattePlastic(0x1f242e);

  // 1) Corpo traseiro (encaixe no recorte 45.5 × 26.5 mm)
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), absMat);
  body.position.set(0, baseY + jstRearH + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Travas snap-in laterais (±X e ±Z)
  for (const sx of [-1, 1]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6.5, 8.0), clipMat);
    clip.position.set(sx * (bodyW / 2 + 0.4), flangeY - 5.2, 0);
    group.add(clip);
  }
  for (const sz of [-1, 1]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(10.0, 5.5, 1.1), clipMat);
    clip.position.set(0, flangeY - 4.8, sz * (bodyD / 2 + 0.35));
    group.add(clip);
  }

  // 2) Moldura frontal vazada (48.0 × 29.0 × 2.5 mm)
  const fShape = makeRoundedRect(bezelW, bezelD, 1.4);
  const winHole = new THREE.Path();
  const iw = 19.8, id = 10.6;
  winHole.moveTo(-iw, -id);
  winHole.lineTo(iw, -id);
  winHole.lineTo(iw, id);
  winHole.lineTo(-iw, id);
  winHole.closePath();
  fShape.holes.push(winHole);

  const bezelGeo = new THREE.ExtrudeGeometry(fShape, {
    depth: bezelH,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.25,
    bevelSegments: 2
  });
  bezelGeo.rotateX(-Math.PI / 2);
  const bezel = new THREE.Mesh(bezelGeo, absMat);
  bezel.position.y = flangeY;
  bezel.castShadow = true;
  bezel.receiveShadow = true;
  group.add(bezel);

  // 3) Visor digital duplo 0.28" (Vermelho = V, Azul = A) com atualização dinâmica
  const scrCanvas = document.createElement("canvas");
  scrCanvas.width = 512;
  scrCanvas.height = 256;
  const scrCtx = scrCanvas.getContext("2d");
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;

  const drawDisplay = (vStr, aStr) => {
    const ctx = scrCtx;
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, 512, 256);
    // Fundo dos segmentos apagados (ghosting realista)
    ctx.font = "italic bold 92px monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(148,163,184,0.12)";
    ctx.fillText("88.8", 412, 108);
    ctx.fillText("8.88", 412, 218);

    // Linha superior: Tensão em VERMELHO
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ff3b3b";
    ctx.fillText(String(vStr || "12.3").slice(0, 5), 412, 108);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("V", 434, 102);

    // Linha inferior: Corrente em AZUL
    ctx.font = "italic bold 92px monospace";
    ctx.textAlign = "right";
    ctx.shadowColor = "#3b82f6";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(String(aStr || "2.80").slice(0, 5), 412, 218);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("A", 434, 212);

    scrTex.needsUpdate = true;
  };
  drawDisplay(volts, amps);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(iw * 2, id * 2),
    new THREE.MeshStandardMaterial({
      map: scrTex,
      emissive: 0xffffff,
      emissiveMap: scrTex,
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.05
    })
  );
  screen.rotation.x = -Math.PI / 2;
  screen.position.y = flangeY + 1.1;
  group.add(screen);

  // 4) Conectores JST traseiros projetando-se da face traseira (y = 0..2.0 mm)
  const jstMat = matMattePlastic(0xf1f5f9);
  const jstPwr = new THREE.Mesh(new THREE.BoxGeometry(9.5, jstRearH + 0.6, 5.2), jstMat);
  jstPwr.position.set(-10.0, baseY + (jstRearH + 0.6) / 2, -6.0);
  const jstShunt = new THREE.Mesh(new THREE.BoxGeometry(8.2, jstRearH + 0.6, 5.8), jstMat);
  jstShunt.position.set(10.0, baseY + (jstRearH + 0.6) / 2, 5.5);
  group.add(jstPwr, jstShunt);

  const setText = (v, a) => drawDisplay(v, a);

  group.userData = {
    kind: "meter_dsn_vc288",
    package: "panel_48x29",
    label: 'Voltímetro/Amperímetro DSN-VC288 (48×29 mm)',
    setText,
    pins: [
      { name: "VCC",   x: -12.5, z: -6.0 },
      { name: "GND",   x: -10.0, z: -6.0 },
      { name: "VIN",   x:  -7.5, z: -6.0 },
      { name: "I_IN",  x:   8.0, z:  5.5 },
      { name: "I_OUT", x:  12.0, z:  5.5 }
    ]
  };
  return group;
}

/* =========================================================================
   5. BORNE BANANA 4 mm DE PAINEL (Binding Post Isolado — Comp. 35.0 mm)
   Dimensões exatas conforme foto/datasheet:
   - Comprimento total: 35.0 mm (rosca traseira 13.5 mm + corpo isolado/porca 21.5 mm)
   - Diâmetro externo da cabeça recartilhada: Ø11.5 mm (24 estrias longitudinais)
   - Abertura interna banana: Ø3.8 mm (bucha metálica niquelada visível no interior)
   - Haste roscada traseira: Ø4.8 mm com 2 porcas sextavadas + arruela + olhal radial (furo Ø2.0 mm)
   ========================================================================= */
export function createBananaJack4mm3D({ color = "#dc2626", labelColor = "Vermelho" } = {}) {
  const group = new THREE.Group();

  const totalLen = 35.0;
  const bodyStart = 13.5; // 35.0 - 21.5 = 13.5 mm de haste roscada traseira

  const bodyMat = matGlossPlastic(color);
  const nickelMat = new THREE.MeshStandardMaterial({ color: 0xdce2ea, metalness: 0.90, roughness: 0.20 });
  const nickelDarkMat = new THREE.MeshStandardMaterial({ color: 0xbac3cf, metalness: 0.88, roughness: 0.28 });
  const holeMat = matHoleInterior();

  // 1) Haste metálica roscada traseira (Ø4.8 mm, y = 0..13.5 mm) com ponta chanfrada e filetes
  const studProfile = [
    new THREE.Vector2(0.0,  0.0),
    new THREE.Vector2(1.75, 0.0),
    new THREE.Vector2(2.32, 0.55),
    new THREE.Vector2(2.32, bodyStart + 0.5)
  ];
  const stud = new THREE.Mesh(new THREE.LatheGeometry(studProfile, 24), nickelDarkMat);
  stud.castShadow = true;
  group.add(stud);

  for (let i = 0; i < 12; i++) {
    const ty = 0.9 + i * 0.85;
    if (ty > bodyStart - 1.2) break;
    const threadRing = new THREE.Mesh(new THREE.TorusGeometry(2.34, 0.16, 7, 24), nickelMat);
    threadRing.rotation.x = Math.PI / 2;
    threadRing.position.y = ty;
    group.add(threadRing);
  }

  // 2) Duas porcas sextavadas metálicas + arruela plana contra a base isolada
  const nut1 = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.45, 2.3, 6), nickelMat);
  nut1.position.y = 8.4;
  nut1.castShadow = true;
  const nut2 = new THREE.Mesh(new THREE.CylinderGeometry(4.45, 4.45, 2.3, 6), nickelMat);
  nut2.position.y = 10.85;
  nut2.rotation.y = Math.PI / 6;
  nut2.castShadow = true;
  const washer = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 0.65, 28), nickelMat);
  washer.position.y = 12.45;
  group.add(nut1, nut2, washer);

  // 3) Terminal olhal radial de solda (entre arruela e base isolada, furo passante real Ø2.0 mm)
  const lugShape = new THREE.Shape();
  // Anel ao redor do eixo + haste estendida em +X até x = 11.2 mm com ponta arredondada
  lugShape.moveTo(0, -3.4);
  lugShape.lineTo(9.0, -2.25);
  lugShape.absarc(9.0, 0, 2.25, -Math.PI / 2, Math.PI / 2, false);
  lugShape.lineTo(0, 3.4);
  lugShape.absarc(0, 0, 3.4, Math.PI / 2, (Math.PI * 3) / 2, false);
  const lugEyelet = new THREE.Path();
  lugEyelet.absarc(8.6, 0, 1.0, 0, Math.PI * 2, true); // Furo Ø2.0 mm
  lugShape.holes.push(lugEyelet);

  const lugGeo = new THREE.ExtrudeGeometry(lugShape, { depth: 0.65, bevelEnabled: false, curveSegments: 20 });
  lugGeo.rotateX(Math.PI / 2);
  const lugMesh = new THREE.Mesh(lugGeo, nickelMat);
  lugMesh.position.y = 13.45;
  lugMesh.castShadow = true;
  group.add(lugMesh);

  // 4) Base isolada traseira (y = 13.5..21.0 mm, Ø10.6 mm com chanfro traseiro)
  const baseProfile = [
    new THREE.Vector2(3.2,  13.5),
    new THREE.Vector2(4.75, 13.5),
    new THREE.Vector2(5.30, 14.3),
    new THREE.Vector2(5.30, 20.85),
    new THREE.Vector2(5.05, 21.05),
    new THREE.Vector2(4.2,  21.05)
  ];
  const baseSleeve = new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 32), bodyMat);
  baseSleeve.castShadow = true;
  group.add(baseSleeve);

  // 5) Anel metálico central exposto (entre base isolada e porca recartilhada, y = 21.0..22.6 mm)
  const midRingProfile = [
    new THREE.Vector2(4.6,  21.0),
    new THREE.Vector2(5.22, 21.15),
    new THREE.Vector2(5.22, 22.45),
    new THREE.Vector2(4.6,  22.6)
  ];
  const midRing = new THREE.Mesh(new THREE.LatheGeometry(midRingProfile, 32), nickelMat);
  group.add(midRing);

  // 6) Cabeça / Porca frontal recartilhada isolada (y = 22.6..35.0 mm, Ø11.5 mm) com boca oca
  const capProfile = [
    new THREE.Vector2(4.5,  22.60),
    new THREE.Vector2(5.30, 22.78),
    new THREE.Vector2(5.30, 24.95),
    new THREE.Vector2(5.52, 25.18),
    new THREE.Vector2(5.52, 33.40),
    new THREE.Vector2(5.75, 33.62), // Ø11.5 mm
    new THREE.Vector2(5.75, 34.42),
    new THREE.Vector2(5.22, 34.96),
    new THREE.Vector2(3.38, 35.00),
    new THREE.Vector2(3.05, 34.60),
    new THREE.Vector2(3.05, 32.00), // Parede interna da boca (normais voltadas p/ dentro)
    new THREE.Vector2(1.90, 31.80)
  ];
  const capMesh = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 36), bodyMat);
  capMesh.castShadow = true;
  group.add(capMesh);

  // 24 estrias longitudinais do recartilhado (Ø externo 11.5 mm, y = 25.2..33.3 mm)
  const ribCount = 24;
  const ribGeo = new THREE.BoxGeometry(0.58, 8.1, 0.46);
  for (let i = 0; i < ribCount; i++) {
    const ang = (i / ribCount) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, bodyMat);
    rib.position.set(Math.cos(ang) * 5.52, 29.25, Math.sin(ang) * 5.52);
    rib.rotation.y = -ang + Math.PI / 2;
    group.add(rib);
  }

  // 7) Bucha metálica interna Ø3.8 mm visível no fundo da boca frontal
  const tubeProfile = [
    new THREE.Vector2(2.65, 25.5),
    new THREE.Vector2(2.65, 33.05),
    new THREE.Vector2(2.35, 33.25),
    new THREE.Vector2(1.90, 33.25), // Furo interno Ø3.8 mm
    new THREE.Vector2(1.90, 25.5)
  ];
  const innerTube = new THREE.Mesh(new THREE.LatheGeometry(tubeProfile, 28), nickelMat);
  const boreBack = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 0.3, 24), holeMat);
  boreBack.position.y = 26.2;
  group.add(innerTube, boreBack);

  group.userData = {
    kind: "banana_jack_4mm",
    package: "panel_m5_banana4_35mm",
    label: `Borne Banana 4 mm ${labelColor} (Ø11.5×35 mm)`,
    pins: [
      { name: "STUD", x: 0, z: 0 },
      { name: "LUG",  x: 8.6, z: 0 }
    ]
  };
  return group;
}

/* =========================================================================
   6. CONECTOR DE AVIAÇÃO GX16 (2–10 Pinos | Macho Painel / Fêmea Cabo / Par)
   Dimensões oficiais dos desenhos técnicos anexados:
   - Macho Painel ("male_panel"):  Ø16 mm M16×1.0, flange Ø19 mm, porca S19,
     comp. corpo 15.5 mm + copos de solda 5.0 mm = 20.5 mm total
   - Fêmea Cabo ("female_cable"):  baquelite Ø12.4 mm, porca recartilhada Ø18.5 mm,
     corpo Ø13.7 mm, prensa-cabo Ø6.5 mm c/ 2 parafusos, comp. total 35.5 mm
   - Conjunto Acoplado ("pair"):   Macho + Fêmea rosqueados = 48.7 mm total
   ========================================================================= */
function gx16PinCoords(n) {
  const count = Math.max(2, Math.min(10, Math.round(n)));
  const coords = [];
  if (count === 2) {
    coords.push([0, -2.65], [0, 2.65]);
  } else if (count === 3) {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      coords.push([Math.cos(a) * 2.95, Math.sin(a) * 2.95]);
    }
  } else if (count === 4) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      coords.push([Math.cos(a) * 3.15, Math.sin(a) * 3.15]);
    }
  } else if (count === 5) {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      coords.push([Math.cos(a) * 3.35, Math.sin(a) * 3.35]);
    }
  } else if (count === 6 || count === 7 || count === 8) {
    const outer = count - 1;
    const rad = count === 6 ? 3.55 : count === 7 ? 3.65 : 3.75;
    for (let i = 0; i < outer; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / outer;
      coords.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    coords.push([0, 0]);
  } else {
    // 9 ou 10 pinos: anel externo (7 ou 8) + 2 pinos centrais
    const outer = count - 2;
    const rad = count === 9 ? 3.85 : 3.92;
    for (let i = 0; i < outer; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / outer;
      coords.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    coords.push([-1.55, 0], [1.55, 0]);
  }
  return coords;
}

export function createConnectorGX163D({ pinsCount = 4, gender = "male_panel" } = {}) {
  const n = Math.max(2, Math.min(10, Math.round(pinsCount)));
  const mode = String(gender || "male_panel").toLowerCase();
  const pinCoords = gx16PinCoords(n);
  const pinR = n <= 4 ? 0.78 : n <= 7 ? 0.62 : 0.50;

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3eb, metalness: 0.92, roughness: 0.18 });
  const chromeDarkMat = new THREE.MeshStandardMaterial({ color: 0xbac3cf, metalness: 0.88, roughness: 0.28 });
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xedf1f6, metalness: 0.95, roughness: 0.14 });
  const bakeliteMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.30, metalness: 0.05 });
  const holeMat = matHoleInterior();

  // Textura de recartilhado losangular (diamond knurling) para a porca da fêmea
  const knurlTex = makeCanvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#c8d0da";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#5b6472";
    ctx.lineWidth = 2.2;
    const step = 10;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  });
  knurlTex.wrapS = THREE.RepeatWrapping;
  knurlTex.wrapT = THREE.RepeatWrapping;
  knurlTex.repeat.set(3, 1);
  const knurlMat = new THREE.MeshStandardMaterial({
    color: 0xdce3eb,
    map: knurlTex,
    bumpMap: knurlTex,
    bumpScale: 0.32,
    metalness: 0.90,
    roughness: 0.24
  });

  // Helper: cabeça de parafuso Phillips M2.5
  function makePhillipsScrew(headR = 1.45, headH = 0.9) {
    const sg = new THREE.Group();
    const head = new THREE.Mesh(new THREE.CylinderGeometry(headR, headR, headH, 16), chromeMat);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(headR * 1.25, 0.22, 0.30), holeMat);
    s1.position.y = headH / 2 + 0.02;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, headR * 1.25), holeMat);
    s2.position.y = headH / 2 + 0.02;
    sg.add(head, s1, s2);
    return sg;
  }

  // ==================== A) RECEPTÁCULO MACHO DE PAINEL (20.5 mm) ====================
  function buildMalePanel() {
    const mg = new THREE.Group();
    const pinRearH = 5.0; // Copos de solda traseiros y = 0..5.0 mm

    // Corpo metálico oco M16 (LatheGeometry: exterior sobe 5..20.5, interior desce 20.5..11.8)
    const shellProfile = [
      new THREE.Vector2(6.0,  pinRearH),
      new THREE.Vector2(7.65, pinRearH),
      new THREE.Vector2(7.95, pinRearH + 0.45),  // Rosca traseira M16×0.75 (y = 5.0..13.0)
      new THREE.Vector2(7.95, 13.0),
      new THREE.Vector2(9.45, 13.15),            // Flange Ø18.9 mm (y = 13.0..15.0)
      new THREE.Vector2(9.45, 14.85),
      new THREE.Vector2(7.95, 15.0),             // Barril frontal M16×1.0 (y = 15.0..20.5)
      new THREE.Vector2(7.95, 20.30),
      new THREE.Vector2(7.65, 20.50),
      new THREE.Vector2(6.40, 20.50),            // Boca oca interna Ø12.8 mm
      new THREE.Vector2(6.35, 11.80)             // Parede interna descendo até a baquelite
    ];
    const shell = new THREE.Mesh(new THREE.LatheGeometry(shellProfile, 36), chromeMat);
    shell.castShadow = true;
    mg.add(shell);

    // Filetes de rosca traseira M16×0.75 (5 filetes) + rosca frontal M16×1.0 (5 filetes)
    for (let i = 0; i < 5; i++) {
      const trRear = new THREE.Mesh(new THREE.TorusGeometry(8.02, 0.16, 7, 32), chromeDarkMat);
      trRear.rotation.x = Math.PI / 2;
      trRear.position.y = 6.0 + i * 0.95;
      mg.add(trRear);
    }
    for (let i = 0; i < 5; i++) {
      const trFront = new THREE.Mesh(new THREE.TorusGeometry(8.04, 0.18, 7, 32), chromeMat);
      trFront.rotation.x = Math.PI / 2;
      trFront.position.y = 15.6 + i * 1.0;
      mg.add(trFront);
    }

    // Porca sextavada S19 (19 mm entre faces → r = 10.97 mm) + arruela metálica Ø18.5 mm
    const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(10.95, 10.95, 2.5, 6), chromeMat);
    hexNut.position.y = 9.4;
    hexNut.castShadow = true;
    const washer = new THREE.Mesh(new THREE.CylinderGeometry(9.25, 9.25, 0.85, 32), chromeDarkMat);
    washer.position.y = 11.55;
    mg.add(hexNut, washer);

    // Isolador de baquelite preto interno (visível tanto na frente quanto atrás)
    const bakelite = new THREE.Mesh(new THREE.CylinderGeometry(6.30, 6.30, 6.9, 28), bakeliteMat);
    bakelite.position.y = 8.45;
    // Chaveta semicircular interna de polarização em +Z
    const keyway = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 8.2, 16), chromeMat);
    keyway.position.set(0, 16.1, 6.22);
    mg.add(bakelite, keyway);

    // Pinos machos frontais arredondados com fenda + copos de solda chanfrados traseiros
    for (const [px, pz] of pinCoords) {
      // Pino frontal (y = 11.8..18.4 mm) com ponta abaulada e fenda sutil
      const fPin = new THREE.Mesh(new THREE.CylinderGeometry(pinR, pinR, 6.0, 16), pinMat);
      fPin.position.set(px, 14.9, pz);
      const fTip = new THREE.Mesh(new THREE.SphereGeometry(pinR, 14, 10), pinMat);
      fTip.position.set(px, 17.9, pz);
      const fSlot = new THREE.Mesh(new THREE.BoxGeometry(pinR * 2.05, 0.35, 0.24), holeMat);
      fSlot.position.set(px, 18.45, pz);
      mg.add(fPin, fTip, fSlot);

      // Copo de solda traseiro (y = 0..5.0 mm) com cavidade aberta lateral
      const rCup = new THREE.Mesh(new THREE.CylinderGeometry(pinR * 1.12, pinR * 1.05, pinRearH, 14), pinMat);
      rCup.position.set(px, pinRearH / 2, pz);
      const rHollow = new THREE.Mesh(new THREE.CylinderGeometry(pinR * 0.65, pinR * 0.65, 3.2, 12), holeMat);
      rHollow.position.set(px, 1.5, pz + pinR * 0.35);
      mg.add(rCup, rHollow);
    }

    return mg;
  }

  // ==================== B) PLUGUE FÊMEA DE CABO (35.5 mm) ====================
  function buildFemaleCable() {
    const fg = new THREE.Group();
    // Eixo +Y: y = 0 (prensa-cabo traseiro) até y = 35.5 mm (face frontal da baquelite)

    // 1) Corpo metálico cromado escalonado (y = 2.0..24.5 mm)
    const bodyProfile = [
      new THREE.Vector2(3.35, 0.5),             // Saída cabo Ø6.7 mm (oca)
      new THREE.Vector2(5.15, 0.5),
      new THREE.Vector2(5.15, 6.6),
      new THREE.Vector2(6.35, 7.2),             // Degrau traseiro Ø12.7 mm
      new THREE.Vector2(6.35, 9.6),
      new THREE.Vector2(6.85, 10.2),            // Barril principal Ø13.7 mm
      new THREE.Vector2(6.85, 24.5),
      new THREE.Vector2(6.25, 24.5)
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, 32), chromeMat);
    body.castShadow = true;
    fg.add(body);

    // Interior escuro da entrada do cabo na base traseira
    const cableBore = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 4.0, 20), holeMat);
    cableBore.position.y = 2.2;
    fg.add(cableBore);

    // Prensa-cabo traseiro tipo sela (y = 1.6..6.0 mm) + 2 parafusos laterais Phillips
    const clampBridge = new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.65, 4.2, 24), chromeMat);
    clampBridge.position.y = 3.6;
    const clampEar = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.0, 3.4), chromeMat);
    clampEar.position.y = 3.6;
    clampEar.castShadow = true;
    fg.add(clampBridge, clampEar);

    for (const side of [-1, 1]) {
      const sc = makePhillipsScrew(1.55, 1.0);
      sc.rotation.x = Math.PI / 2;
      sc.position.set(side * 6.3, 3.6, 2.0);
      const scBack = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.9, 12), chromeDarkMat);
      scBack.rotation.x = Math.PI / 2;
      scBack.position.set(side * 6.3, 3.6, -2.0);
      fg.add(sc, scBack);
    }

    // Parafuso lateral de trava da carcaça (y = 21.6 mm)
    const sideScrew = makePhillipsScrew(1.25, 0.75);
    sideScrew.rotation.z = -Math.PI / 2;
    sideScrew.position.set(6.95, 21.6, 0);
    fg.add(sideScrew);

    // 2) Anel / Porca de trava recartilhada (Ø18.5 mm, y = 24.5..31.0 mm, oco na frente)
    const collarOuter = new THREE.Mesh(new THREE.CylinderGeometry(9.25, 9.25, 6.2, 40, 1, true), knurlMat);
    collarOuter.position.y = 27.8;
    collarOuter.castShadow = true;
    const collarRimProfile = [
      new THREE.Vector2(6.85, 24.5),
      new THREE.Vector2(9.05, 24.7),
      new THREE.Vector2(9.25, 24.9),
      new THREE.Vector2(9.25, 25.0)
    ];
    const collarBack = new THREE.Mesh(new THREE.LatheGeometry(collarRimProfile, 36), chromeMat);
    const collarFrontLipProfile = [
      new THREE.Vector2(9.25, 30.85),
      new THREE.Vector2(9.00, 31.10),
      new THREE.Vector2(8.05, 31.10),
      new THREE.Vector2(8.05, 25.20) // Parede interna oca da porca
    ];
    const collarFront = new THREE.Mesh(new THREE.LatheGeometry(collarFrontLipProfile, 36), chromeDarkMat);
    fg.add(collarOuter, collarBack, collarFront);

    // 3) Isolador frontal de baquelite preto (Ø12.4 mm, y = 25.0..35.5 mm) + rasgos de chaveta e furos
    const plugBody = new THREE.Mesh(new THREE.CylinderGeometry(6.20, 6.20, 10.5, 32), bakeliteMat);
    plugBody.position.y = 30.25;
    plugBody.castShadow = true;
    // Rasgo lateral de chaveta (encaixe na chaveta do macho)
    const keyGroove = new THREE.Mesh(new THREE.BoxGeometry(2.1, 7.6, 1.3), holeMat);
    keyGroove.position.set(0, 31.8, 5.85);
    fg.add(plugBody, keyGroove);

    // Soquetes fêmeas na face frontal (y = 35.5 mm) com anel metálico interno brilhante
    for (const [px, pz] of pinCoords) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(pinR * 1.25, pinR * 1.25, 0.35, 16), pinMat);
      ring.position.set(px, 35.36, pz);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(pinR * 0.92, pinR * 0.92, 0.50, 16), holeMat);
      bore.position.set(px, 35.34, pz);
      fg.add(ring, bore);
    }

    return fg;
  }

  const group = new THREE.Group();
  if (mode === "female_cable" || mode === "female" || mode === "plug") {
    group.add(buildFemaleCable());
  } else if (mode === "pair" || mode === "mated") {
    group.add(buildMalePanel());
    const female = buildFemaleCable();
    female.rotation.x = Math.PI;
    female.position.y = 48.7; // Comprimento acoplado oficial: 48.7 mm
    group.add(female);
  } else {
    group.add(buildMalePanel());
  }

  const modeLabel =
    mode === "female_cable" || mode === "female" || mode === "plug"
      ? "Plugue Fêmea Cabo (35.5 mm)"
      : mode === "pair" || mode === "mated"
        ? "Conjunto Acoplado M+F (48.7 mm)"
        : "Macho Painel (Ø16×20.5 mm)";

  group.userData = {
    kind: "conn_gx16",
    gender: mode,
    package: `gx16_${n}p_${mode}`,
    label: `Conector Aviação GX16-${n} ${modeLabel}`,
    pins: pinCoords.map(([px, pz], i) => ({
      name: String(i + 1),
      x: Number(px.toFixed(2)),
      z: Number(pz.toFixed(2))
    }))
  };
  return group;
}

/* =========================================================================
   7. TOMADA IEC320 C14 C/ CHAVE GANGORRA E PORTA-FUSÍVEL — 50.0 × 31.0 × 28.0 mm
   ========================================================================= */
export function createIecC14Switch3D({ closed = true, switchColor = "#dc2626" } = {}) {
  const group = new THREE.Group();
  // Datasheet tomada IEC C14 snap-in c/ chave e fusível:
  // - Moldura frontal (bezel): 50.0 × 31.0 × 2.5 mm
  // - Corpo de encaixe (recorte 47.5 × 27.5 mm): 47.2 × 27.2 × 20.5 mm
  // - Terminais faston traseiros: 5.0 mm → profundidade total 28.0 mm
  const bezelW = 50.0, bezelD = 31.0, bezelH = 2.5;
  const bodyW = 47.2, bodyD = 27.2, bodyH = 20.5;
  const termH = 5.0;
  const flangeY = termH + bodyH; // y = 25.5 mm

  const housingMat = matMattePlastic(0x171a21);
  const darkMat = matHoleInterior();
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, metalness: 0.90, roughness: 0.22 });

  // 1) Corpo traseiro preto (47.2 × 27.2 × 20.5 mm) + travas snap-in laterais
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), housingMat);
  body.position.set(0, termH + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (const sz of [-1, 1]) {
    const clip = new THREE.Mesh(new THREE.BoxGeometry(10.0, 6.0, 1.3), housingMat);
    clip.position.set(0, flangeY - 4.5, sz * (bodyD / 2 + 0.45));
    group.add(clip);
  }

  // 2) Moldura frontal (50.0 × 31.0 × 2.5 mm)
  const flangeGeo = new THREE.ExtrudeGeometry(makeRoundedRect(bezelW, bezelD, 2.0), {
    depth: bezelH,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.25,
    bevelSegments: 2
  });
  flangeGeo.rotateX(-Math.PI / 2);
  const flange = new THREE.Mesh(flangeGeo, housingMat);
  flange.position.y = flangeY;
  flange.castShadow = true;
  flange.receiveShadow = true;
  group.add(flange);

  // 3) Seção esquerda (-X): Cavidade IEC320 C14 chanfrada + 3 lâminas (L, N, E)
  const c14X = -13.2;
  const c14Shape = new THREE.Shape();
  // Perfil trapezoidal IEC C14: 15.6 × 22.4 mm com 2 cantos em +X chanfrados (lado do Terra)
  c14Shape.moveTo(-7.8, -11.2);
  c14Shape.lineTo(3.8, -11.2);
  c14Shape.lineTo(7.8, -7.2);
  c14Shape.lineTo(7.8, 7.2);
  c14Shape.lineTo(3.8, 11.2);
  c14Shape.lineTo(-7.8, 11.2);
  c14Shape.closePath();
  const c14Geo = new THREE.ExtrudeGeometry(c14Shape, { depth: 0.6, bevelEnabled: false });
  c14Geo.rotateX(-Math.PI / 2);
  const c14Cavity = new THREE.Mesh(c14Geo, darkMat);
  c14Cavity.position.set(c14X, flangeY + bezelH - 0.32, 0);
  group.add(c14Cavity);

  // 3 pinos/lâminas C14 (Terra em +X sob o chanfro, Fase e Neutro em -X)
  const prongs = [
    [c14X + 3.2,  0.0], // Terra (E)
    [c14X - 3.2, -7.0], // Fase (L)
    [c14X - 3.2,  7.0]  // Neutro (N)
  ];
  for (const [px, pz] of prongs) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.4, 4.0), brassMat);
    blade.position.set(px, flangeY + bezelH - 1.5, pz);
    group.add(blade);
  }

  // 4) Seção central (x = 0.2): Gaveta do porta-fusível 5×20 mm
  const fuseTex = makeCanvasTex(128, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1d212a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    // Símbolo de fusível
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w / 2, 36);
    ctx.lineTo(w / 2, h - 36);
    ctx.stroke();
    ctx.strokeRect(w / 2 - 18, h / 2 - 42, 36, 84);
  });
  const fuseDrawer = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 0.8, 22.0),
    new THREE.MeshStandardMaterial({ map: fuseTex, roughness: 0.55 })
  );
  fuseDrawer.position.set(0.2, flangeY + bezelH + 0.15, 0);
  group.add(fuseDrawer);

  // 5) Seção direita (+X): Chave gangorra vermelha iluminada (O / I) articulável
  const swX = 14.0;
  const swFrame = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.8, 21.0), darkMat);
  swFrame.position.set(swX, flangeY + bezelH + 0.1, 0);
  group.add(swFrame);

  const rockerPivot = new THREE.Group();
  rockerPivot.position.set(swX, flangeY + bezelH + 0.35, 0);
  const swMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(switchColor),
    emissive: new THREE.Color(switchColor),
    emissiveIntensity: closed ? 0.35 : 0.0,
    roughness: 0.24,
    clearcoat: 0.65
  });
  const swTex = makeCanvasTex(192, 256, (ctx, w, h) => {
    ctx.fillStyle = switchColor;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 12;
    // 'I' em cima
    ctx.beginPath();
    ctx.moveTo(w / 2, 42);
    ctx.lineTo(w / 2, 92);
    ctx.stroke();
    // 'O' embaixo
    ctx.beginPath();
    ctx.arc(w / 2, 186, 24, 0, Math.PI * 2);
    ctx.stroke();
  });
  const swTopMat = new THREE.MeshStandardMaterial({
    map: swTex,
    emissive: new THREE.Color(switchColor),
    emissiveIntensity: closed ? 0.35 : 0.0,
    roughness: 0.25
  });
  const rockerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 3.6, 17.6),
    [swMat, swMat, swTopMat, swMat, swMat, swMat]
  );
  rockerMesh.position.y = 1.6;
  rockerMesh.castShadow = true;
  rockerPivot.add(rockerMesh);
  group.add(rockerPivot);

  // 6) Terminais Faston 4.8 mm na traseira (y = 0..5 mm)
  const termCoords = [
    { name: "E",   x: -14.0, z:  0.0 },
    { name: "L",   x: -14.0, z: -7.0 },
    { name: "N",   x: -14.0, z:  7.0 },
    { name: "SW1", x:  14.0, z: -5.5 },
    { name: "SW2", x:  14.0, z:  5.5 }
  ];
  for (const t of termCoords) {
    const spade = new THREE.Mesh(new THREE.BoxGeometry(0.8, termH, 4.8), brassMat);
    spade.position.set(t.x, termH / 2, t.z);
    group.add(spade);
  }

  const setClosed = (isClosed) => {
    group.userData.closed = !!isClosed;
    rockerPivot.rotation.x = isClosed ? -0.18 : 0.18;
    swMat.emissiveIntensity = isClosed ? 0.42 : 0.0;
    swTopMat.emissiveIntensity = isClosed ? 0.42 : 0.0;
  };
  setClosed(closed);

  group.userData = {
    kind: "iec_c14_switch",
    package: "iec320_c14_fused",
    closed: !!closed,
    label: "Tomada IEC C14 c/ Chave e Fusível (50×31 mm)",
    setClosed,
    pins: termCoords.map((t) => ({ name: t.name, x: t.x, z: t.z }))
  };
  return group;
}

/* =========================================================================
   8. PORTA-FUSÍVEL DE PAINEL 5×20 mm (R3-11, Furo Ø12.0 mm) — Comp. 38.0 mm
   ========================================================================= */
export function createPanelFuseHolder3D({ rating = "10A 250V" } = {}) {
  const group = new THREE.Group();
  // Datasheet R3-11 (5×20 mm painel):
  // - Tampa frontal rosqueada com fenda: Ø15.0 × 6.5 mm
  // - Corpo roscado M12×1.0 (recorte Ø12.0 mm): Ø12.0 × 12.0 mm
  // - Corpo traseiro: Ø10.4 × 13.5 mm + 2 terminais de solda (6.0 mm) → total 38.0 mm
  const lugH = 6.0;
  const rearH = 13.5;
  const threadH = 12.0;
  const capH = 6.5;
  const flangeY = lugH + rearH + threadH; // y = 31.5 mm

  const bakeliteMat = matMattePlastic(0x161920);
  const nickelMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.90, roughness: 0.22 });
  const holeMat = matHoleInterior();

  // 1) Corpo traseiro cilíndrico (Ø10.4 × 13.5 mm)
  const rearBody = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.6, rearH, 24), bakeliteMat);
  rearBody.position.y = lugH + rearH / 2;
  rearBody.castShadow = true;
  group.add(rearBody);

  // 2 terminais de solda com olhal vazado real Ø2.2 mm (1 axial no fundo + 1 radial lateral)
  const makeDrilledLug = (lw, lh, holeX, holeY) => {
    const s = new THREE.Shape();
    s.moveTo(-lw / 2, -lh / 2); s.lineTo(lw / 2, -lh / 2);
    s.lineTo(lw / 2, lh / 2); s.lineTo(-lw / 2, lh / 2); s.closePath();
    const hp = new THREE.Path();
    hp.absarc(holeX, holeY, 1.1, 0, Math.PI * 2, true);
    s.holes.push(hp);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false, curveSegments: 16 });
    g.translate(0, 0, -0.35);
    return new THREE.Mesh(g, nickelMat);
  };
  const botLug = makeDrilledLug(4.2, lugH, 0, 2.2 - lugH / 2);
  botLug.position.set(0, lugH / 2, 0);
  const sideLug = makeDrilledLug(6.5, 4.0, 1.4, 0);
  sideLug.position.set(5.2 + 2.8, lugH + 4.5, 0);
  group.add(botLug, sideLug);

  // 2) Corpo roscado M12 (Ø12.0 × 12.0 mm) + porca sextavada metálica
  const threadBarrel = new THREE.Mesh(new THREE.CylinderGeometry(6.0, 6.0, threadH, 28), bakeliteMat);
  threadBarrel.position.y = lugH + rearH + threadH / 2;
  threadBarrel.castShadow = true;
  group.add(threadBarrel);

  for (let i = 0; i < 7; i++) {
    const tr = new THREE.Mesh(new THREE.TorusGeometry(6.08, 0.16, 8, 28), bakeliteMat);
    tr.rotation.x = Math.PI / 2;
    tr.position.y = lugH + rearH + 1.5 + i * 1.45;
    group.add(tr);
  }

  const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 2.8, 6), nickelMat);
  hexNut.position.y = flangeY - 3.2;
  hexNut.castShadow = true;
  group.add(hexNut);

  // 3) Flange frontal + Tampa rosqueada com fenda e gravação "FUSE"
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 2.6, 32), bakeliteMat);
  flange.position.y = flangeY + 1.3;
  flange.castShadow = true;
  group.add(flange);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.3, capH - 2.6, 32), matGlossPlastic(0x1f232c));
  cap.position.y = flangeY + 2.6 + (capH - 2.6) / 2;
  cap.castShadow = true;
  group.add(cap);

  const capTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1f232c";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    // Fenda central de chave de fenda
    ctx.fillStyle = "#090b10";
    ctx.fillRect(w * 0.18, h / 2 - 12, w * 0.64, 24);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FUSE", w / 2, h * 0.30);
    // Seta curva de abertura
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.28, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  });
  const capTop = new THREE.Mesh(
    new THREE.CircleGeometry(6.15, 32),
    new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.45 })
  );
  capTop.rotation.x = -Math.PI / 2;
  capTop.position.y = flangeY + capH + 0.02;
  group.add(capTop);

  group.userData = {
    kind: "fuse_holder_panel",
    package: "r3_11_5x20",
    label: `Porta-Fusível Painel 5×20 mm (${rating})`,
    pins: [
      { name: "IN",  x: 0, z: 0 },
      { name: "OUT", x: 9.4, z: 0 }
    ]
  };
  return group;
}

/* =========================================================================
   9. CONECTOR XT60 DE PAINEL (AMASS XT60E-M) — 28.0 × 16.0 × 16.5 mm
   ========================================================================= */
export function createXt60Panel3D({ color = "#f5b800" } = {}) {
  const group = new THREE.Group();
  // Datasheet Amass XT60E-M:
  // - Largura total das abas: 28.0 mm (2 furos M3 espaçados em 20.0 mm)
  // - Corpo central (recorte 16.0 × 8.2 mm): 15.6 × 8.0 mm
  // - Profundidade total: 16.5 mm (terminais traseiros + corpo + bocal D frontal)
  const earW = 28.0, earD = 10.2, earH = 4.2;
  const bodyW = 15.6, bodyD = 8.0, rearH = 5.5, frontH = 6.8;
  const pinRearH = 4.2;
  const flangeY = pinRearH + rearH; // y = 9.7 mm

  const nylonMat = matMattePlastic(color);
  const goldMat = matGoldMetal();
  const steelMat = matAluminum();
  const holeMat = matHoleInterior();

  // 1) Aba de fixação em painel (28.0 × 10.2 × 4.2 mm) com 2 furos M3 vazados reais em x = ±10.0 mm
  const earShape = makeRoundedRect(earW, earD, 1.8);
  for (const sx of [-10.0, 10.0]) {
    const hp = new THREE.Path();
    hp.absarc(sx, 0, 1.56, 0, Math.PI * 2, true);
    earShape.holes.push(hp);
  }
  const earGeo = new THREE.ExtrudeGeometry(earShape, {
    depth: earH,
    bevelEnabled: true,
    bevelThickness: 0.2,
    bevelSize: 0.2,
    bevelSegments: 2
  });
  earGeo.rotateX(-Math.PI / 2);
  const ears = new THREE.Mesh(earGeo, nylonMat);
  ears.position.y = flangeY;
  ears.castShadow = true;
  ears.receiveShadow = true;
  group.add(ears);

  // Insertos metálicos sextavados vazados ao redor dos 2 furos M3
  const hexShape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    if (i === 0) hexShape.moveTo(Math.cos(a) * 2.3, Math.sin(a) * 2.3);
    else hexShape.lineTo(Math.cos(a) * 2.3, Math.sin(a) * 2.3);
  }
  hexShape.closePath();
  const hexHole = new THREE.Path();
  hexHole.absarc(0, 0, 1.5, 0, Math.PI * 2, true);
  hexShape.holes.push(hexHole);
  const hexGeo = new THREE.ExtrudeGeometry(hexShape, { depth: earH + 0.25, bevelEnabled: false, curveSegments: 16 });
  hexGeo.rotateX(-Math.PI / 2);
  for (const sx of [-10.0, 10.0]) {
    const insert = new THREE.Mesh(hexGeo, steelMat);
    insert.position.set(sx, flangeY - 0.125, 0);
    group.add(insert);
  }

  // Perfil clássico XT60 em "D" (lado +X chanfrado em 45° para polarização)
  const makeXt60Profile = (w, d) => {
    const hw = w / 2, hd = d / 2, ch = 2.6;
    const s = new THREE.Shape();
    s.moveTo(-hw, -hd);
    s.lineTo(hw - ch, -hd);
    s.lineTo(hw, -hd + ch);
    s.lineTo(hw, hd - ch);
    s.lineTo(hw - ch, hd);
    s.lineTo(-hw, hd);
    s.closePath();
    return s;
  };

  // 2) Corpo traseiro (encaixe no recorte 16.0 × 8.2 mm)
  const rearGeo = new THREE.ExtrudeGeometry(makeXt60Profile(bodyW, bodyD), { depth: rearH, bevelEnabled: false });
  rearGeo.rotateX(-Math.PI / 2);
  const rearBody = new THREE.Mesh(rearGeo, nylonMat);
  rearBody.position.y = pinRearH;
  rearBody.castShadow = true;
  group.add(rearBody);

  // 3) Bocal frontal vazado em "D" (altura 6.8 mm acima da aba)
  const shroudShape = makeXt60Profile(bodyW, bodyD);
  const shroudHole = makeXt60Profile(bodyW - 2.2, bodyD - 2.2);
  shroudShape.holes.push(shroudHole);
  const shroudGeo = new THREE.ExtrudeGeometry(shroudShape, { depth: frontH, bevelEnabled: false });
  shroudGeo.rotateX(-Math.PI / 2);
  const shroud = new THREE.Mesh(shroudGeo, nylonMat);
  shroud.position.y = flangeY + earH;
  shroud.castShadow = true;
  group.add(shroud);

  // Divisória interna central entre os 2 pinos
  const divider = new THREE.Mesh(new THREE.BoxGeometry(1.0, frontH - 1.0, bodyD - 2.2), nylonMat);
  divider.position.set(0, flangeY + earH + (frontH - 1.0) / 2, 0);
  group.add(divider);

  // 4) 2 Pinos machos dourados Ø3.5 mm (passo 7.2 mm) + copos de solda traseiros
  const pinXs = [-3.6, 3.6]; // -3.6 = (+), +3.6 (chanfrado) = (-)
  for (const px of pinXs) {
    // Pino banana 3.5 mm fendido na frente
    const bullet = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, frontH - 0.6, 20), goldMat);
    bullet.position.set(px, flangeY + earH + (frontH - 0.6) / 2, 0);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.8, 0.35), holeMat);
    cross1.position.set(px, flangeY + earH + frontH - 1.2, 0);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 3.6), holeMat);
    cross2.position.set(px, flangeY + earH + frontH - 1.2, 0);
    group.add(bullet, cross1, cross2);

    // Copo de solda traseiro dourado (meia-cana)
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, pinRearH + 0.4, 18, 1, false, 0, Math.PI * 1.35), goldMat);
    cup.position.set(px, pinRearH / 2, 0);
    group.add(cup);
  }

  group.userData = {
    kind: "conn_xt60_panel",
    package: "amass_xt60e_m",
    label: "Conector XT60 de Painel (XT60E-M)",
    pins: [
      { name: "+", x: pinXs[0], z: 0 },
      { name: "-", x: pinXs[1], z: 0 }
    ]
  };
  return group;
}

/* =========================================================================
   10. FONTE DE BANCADA TORRE COMPACTA 30V 10A 300W (Estilo WPS3010H)
   Dimensões reais (datasheet WPS3010H):
   - Chassi metálico: 90.0 mm (L) × 145.0 mm (A) × 190.0 mm (P), cantos R12 mm
   - Pés de borracha: altura 6.5 mm (base em y = 0, topo em y = 151.5 mm)
   - Painel frontal (+Z): visor 4 dígitos 3 linhas (V/A/W), indicadores C.V/C.C/OCP/OUT,
     2 encoders rotativos (VOLTAGE/CURRENT), porta USB-A Quick Charge laranja vazada,
     botões Output e POWER, 3 bornes banana 4 mm isolados (+ Vermelho, GND Verde, - Preto)
   - Painel traseiro (-Z): ventoinha 60 mm com grade metálica, tomada IEC C14 e chave 115V/230V
   ========================================================================= */
export function createBenchPowerSupply3D({
  voltage = 12.0,
  current = 2.5,
  outputOn = true,
  modelLabel = "WPS3010H"
} = {}) {
  const group = new THREE.Group();

  const W = 90.0;
  const H = 145.0;
  const D = 190.0;
  const cornerR = 12.0;
  const footH = 6.5;
  const bodyCenterY = footH + H / 2;
  const bezelDepth = 5.5;
  const shellDepth = D - bezelDepth; // 184.5 mm
  const shellBackZ = -D / 2;         // -95.0 mm
  const bezelBackZ = D / 2 - bezelDepth; // +89.5 mm
  const frontZ = D / 2;              // +95.0 mm

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x262a32,
    metalness: 0.42,
    roughness: 0.56
  });
  const bezelMat = matMattePlastic(0x1e222a);
  const darkMetalMat = matDarkIron();
  const nickelMat = new THREE.MeshStandardMaterial({ color: 0xdce2ea, metalness: 0.90, roughness: 0.22 });
  const goldMat = matGoldMetal();
  const rubberMat = matMattePlastic(0x111318);
  const holeMat = matHoleInterior();

  // 1) 4 Pés de borracha antiderrapantes (y = 0..6.5 mm)
  const footGeo = new THREE.CylinderGeometry(5.6, 6.4, footH, 24);
  for (const fx of [-28.0, 28.0]) {
    for (const fz of [-68.0, 68.0]) {
      const foot = new THREE.Mesh(footGeo, rubberMat);
      foot.position.set(fx, footH / 2, fz);
      foot.castShadow = true;
      foot.receiveShadow = true;
      group.add(foot);
    }
  }

  // 2) Chassi metálico principal em perfil retangular arredondado (90 × 145 × 184.5 mm)
  const shellShape = makeRoundedRect(W, H, cornerR);
  const shellGeo = new THREE.ExtrudeGeometry(shellShape, {
    depth: shellDepth,
    bevelEnabled: true,
    bevelThickness: 0.8,
    bevelSize: 0.6,
    bevelSegments: 3,
    curveSegments: 24
  });
  const shellMesh = new THREE.Mesh(shellGeo, chassisMat);
  shellMesh.position.set(0, bodyCenterY, shellBackZ);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  group.add(shellMesh);

  // 3) Rasgos de ventilação laterais (2 bancos de 16 fendas inclinadas em -X e +X) + parafusos M3
  const slotGeo = new THREE.BoxGeometry(0.45, 22.0, 2.2);
  const screwHeadGeo = new THREE.CylinderGeometry(1.8, 1.8, 0.7, 16);
  for (const sx of [-1, 1]) {
    const wallX = sx * (W / 2 + 0.62);
    for (const bankY of [bodyCenterY + 26.0, bodyCenterY - 24.0]) {
      for (let i = 0; i < 16; i++) {
        const sz = -64.0 + i * 8.2;
        const slot = new THREE.Mesh(slotGeo, holeMat);
        slot.position.set(wallX, bankY, sz);
        slot.rotation.x = 0.20;
        group.add(slot);
      }
    }
    // 4 parafusos Phillips laterais fixando a tampa metálica
    for (const py of [footH + 14.0, footH + H - 14.0]) {
      for (const pz of [-74.0, 62.0]) {
        const sc = new THREE.Mesh(screwHeadGeo, darkMetalMat);
        sc.rotation.z = Math.PI / 2;
        sc.position.set(sx * (W / 2 + 0.72), py, pz);
        group.add(sc);
      }
    }
  }

  // 4) Moldura frontal (bezel) com borda chanfrada e face frontal recuada (z = +89.5..+95.0 mm)
  const bezelOuter = makeRoundedRect(W + 1.2, H + 1.2, cornerR + 0.4);
  const bezelInner = makeRoundedRect(W - 6.8, H - 6.8, cornerR - 2.6);
  bezelOuter.holes.push(bezelInner);
  const bezelRimGeo = new THREE.ExtrudeGeometry(bezelOuter, {
    depth: bezelDepth,
    bevelEnabled: true,
    bevelThickness: 0.7,
    bevelSize: 0.6,
    bevelSegments: 3,
    curveSegments: 24
  });
  const bezelRim = new THREE.Mesh(bezelRimGeo, bezelMat);
  bezelRim.position.set(0, bodyCenterY, bezelBackZ);
  bezelRim.castShadow = true;
  bezelRim.receiveShadow = true;
  group.add(bezelRim);

  // Placa frontal interna (recesso limpo em z = frontZ - 1.2 = 93.8 mm)
  const faceZ = frontZ - 1.2;
  const facePlateGeo = new THREE.ExtrudeGeometry(makeRoundedRect(W - 6.4, H - 6.4, cornerR - 2.4), {
    depth: 1.6,
    bevelEnabled: false,
    curveSegments: 24
  });
  const facePlate = new THREE.Mesh(facePlateGeo, bezelMat);
  facePlate.position.set(0, bodyCenterY, faceZ - 1.6);
  facePlate.receiveShadow = true;
  group.add(facePlate);

  // 5) Visor frontal superior de acrílico preto com display LED 3 linhas (V, A, W) dinâmico
  const dispW = 79.0;
  const dispH = 56.0;
  const dispY = footH + H - 34.5; // y = 117.0 mm

  const dispCanvas = document.createElement("canvas");
  dispCanvas.width = 1024;
  dispCanvas.height = 726;
  const dispCtx = dispCanvas.getContext("2d");
  const dispTex = new THREE.CanvasTexture(dispCanvas);
  dispTex.colorSpace = THREE.SRGBColorSpace;
  dispTex.anisotropy = 4;

  // Desenho vetorial nítido de dígitos 7 segmentos no canvas do visor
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
    " ": [0, 0, 0, 0, 0, 0, 0]
  };

  function draw7SegDigit(ctx, x, y, w, h, ch, colorOn, colorOff) {
    const segs = SEG_MAP[ch] || SEG_MAP[" "];
    const t = Math.max(5, h * 0.115);
    const pad = t * 0.35;
    const midY = y + h / 2;

    const drawH = (sx, sy, sw, on) => {
      ctx.fillStyle = on ? colorOn : colorOff;
      ctx.beginPath();
      ctx.moveTo(sx + t * 0.5, sy - t * 0.5);
      ctx.lineTo(sx + sw - t * 0.5, sy - t * 0.5);
      ctx.lineTo(sx + sw, sy);
      ctx.lineTo(sx + sw - t * 0.5, sy + t * 0.5);
      ctx.lineTo(sx + t * 0.5, sy + t * 0.5);
      ctx.lineTo(sx, sy);
      ctx.closePath();
      ctx.fill();
    };
    const drawV = (sx, sy, sh, on) => {
      ctx.fillStyle = on ? colorOn : colorOff;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + t * 0.5, sy + t * 0.5);
      ctx.lineTo(sx + t * 0.5, sy + sh - t * 0.5);
      ctx.lineTo(sx, sy + sh);
      ctx.lineTo(sx - t * 0.5, sy + sh - t * 0.5);
      ctx.lineTo(sx - t * 0.5, sy + t * 0.5);
      ctx.closePath();
      ctx.fill();
    };

    ctx.save();
    ctx.transform(1, 0, -0.09, 1, x, 0);
    drawH(pad, y + t * 0.5, w - pad * 2, segs[0]);                       // A
    drawV(w - t * 0.5, y + t * 0.7, h / 2 - t * 0.9, segs[1]);           // B
    drawV(w - t * 0.5, midY + t * 0.2, h / 2 - t * 0.9, segs[2]);        // C
    drawH(pad, y + h - t * 0.5, w - pad * 2, segs[3]);                   // D
    drawV(t * 0.5, midY + t * 0.2, h / 2 - t * 0.9, segs[4]);            // E
    drawV(t * 0.5, y + t * 0.7, h / 2 - t * 0.9, segs[5]);               // F
    drawH(pad, midY, w - pad * 2, segs[6]);                              // G
    ctx.restore();
  }

  function draw7SegRow(ctx, text, startX, y, digitW, digitH, gap, colorOn, unitStr) {
    const colorOff = "rgba(255, 255, 255, 0.055)";
    let cx = startX;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ".") {
        ctx.fillStyle = colorOn;
        ctx.beginPath();
        ctx.arc(cx - gap * 0.35, y + digitH - 6, 7.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      draw7SegDigit(ctx, cx, y, digitW, digitH, ch, colorOn, colorOff);
      cx += digitW + gap;
    }
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 56px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(unitStr, cx + 18, y + digitH - 6);
  }

  let curVoltage = Math.max(0, Math.min(30, Number(voltage) || 12.0));
  let curCurrent = Math.max(0, Math.min(10, Number(current) || 2.5));
  let curOut = !!outputOn;

  function renderDisplay() {
    const w = dispCanvas.width;
    const h = dispCanvas.height;
    dispCtx.fillStyle = "#06080d";
    dispCtx.fillRect(0, 0, w, h);

    // Reflexo sutil no vidro acrílico
    const grad = dispCtx.createLinearGradient(0, 0, w * 0.85, h * 0.85);
    grad.addColorStop(0, "rgba(255,255,255,0.05)");
    grad.addColorStop(0.45, "rgba(255,255,255,0.015)");
    grad.addColorStop(0.46, "rgba(255,255,255,0)");
    dispCtx.fillStyle = grad;
    dispCtx.fillRect(0, 0, w, h);

    // Cabeçalho técnico genérico no topo do visor
    dispCtx.fillStyle = "#38bdf8";
    dispCtx.font = "bold 34px sans-serif";
    dispCtx.textAlign = "left";
    dispCtx.fillText("BENCH PSU", 42, 64);

    dispCtx.fillStyle = "#cbd5e1";
    dispCtx.font = "600 28px sans-serif";
    dispCtx.textAlign = "right";
    dispCtx.fillText(`DC Power Supply · ${modelLabel}`, w - 42, 64);

    // Indicadores laterais (C.V, C.C, OCP, OUT)
    const inds = [
      { txt: "C.V", y: 205, on: curOut,  onCol: "#22c55e", offCol: "#1e3a29" },
      { txt: "C.C", y: 345, on: false,   onCol: "#ef4444", offCol: "#3f1d21" },
      { txt: "OCP", y: 485, on: false,   onCol: "#ef4444", offCol: "#3f1d21" },
      { txt: "OUT", y: 625, on: curOut,  onCol: "#22c55e", offCol: "#1e3a29" }
    ];
    dispCtx.font = "bold 38px sans-serif";
    dispCtx.textAlign = "left";
    for (const ind of inds) {
      dispCtx.fillStyle = ind.on ? ind.onCol : ind.offCol;
      dispCtx.fillText(ind.txt, 46, ind.y);
    }

    const vStr = curVoltage.toFixed(2).padStart(5, "0");
    const shownA = curOut ? curCurrent : 0;
    const shownW = curOut ? curVoltage * curCurrent : 0;
    const aStr = shownA.toFixed(2).padStart(5, "0");
    const wStr = shownW.toFixed(1).padStart(5, "0");

    // 3 linhas de 4 dígitos 7 segmentos (V, A, W)
    draw7SegRow(dispCtx, vStr, 250, 118, 108, 152, 26, "#f8fafc", "V");
    draw7SegRow(dispCtx, aStr, 250, 316, 108, 152, 26, curOut ? "#f8fafc" : "#64748b", "A");
    draw7SegRow(dispCtx, wStr, 250, 514, 108, 152, 26, curOut ? "#e0f2fe" : "#64748b", "W");

    dispTex.needsUpdate = true;
  }
  renderDisplay();

  const dispMat = new THREE.MeshStandardMaterial({
    map: dispTex,
    emissiveMap: dispTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.08
  });
  const dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(dispW, dispH), dispMat);
  dispMesh.position.set(0, dispY, faceZ + 0.12);
  group.add(dispMesh);

  // Moldura fina de separação do vidro acrílico
  const dispBorderShape = makeRoundedRect(dispW + 2.2, dispH + 2.2, 6.0);
  dispBorderShape.holes.push(makeRoundedRect(dispW - 0.2, dispH - 0.2, 5.2));
  const dispBorderGeo = new THREE.ExtrudeGeometry(dispBorderShape, { depth: 0.55, bevelEnabled: false, curveSegments: 16 });
  const dispBorder = new THREE.Mesh(dispBorderGeo, matMattePlastic(0x11141a));
  dispBorder.position.set(0, dispY, faceZ);
  group.add(dispBorder);

  // 6) Serigrafia da metade inferior do painel frontal (rótulos dos controles)
  const lowerH = 74.0;
  const lowerW = 80.0;
  const lowerCenterY = footH + 42.0; // y = 48.5 mm (cobre y = 11.5..85.5 mm)
  const lowerTex = makeCanvasTex(800, 740, (ctx, w, h) => {
    ctx.fillStyle = "#1e222a";
    ctx.fillRect(0, 0, w, h);

    // Mapeamento auxiliar: mm do painel -> pixel (x in [-40..40], y in [11.5..85.5])
    const px = (mmX) => (mmX + lowerW / 2) * (w / lowerW);
    const py = (mmY) => (lowerCenterY + lowerH / 2 - mmY) * (h / lowerH);

    ctx.fillStyle = "#cbd5e1";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Output (esquerda superior)
    ctx.font = "600 22px sans-serif";
    ctx.fillText("Output", px(-24.0), py(59.0));

    // USB Quick Charge (centro superior)
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("USB", px(0.0), py(76.5));
    ctx.font = "600 17px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Quick Charge", px(0.0), py(59.5));

    // POWER (esquerda inferior)
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 21px sans-serif";
    ctx.fillText("POWER", px(-24.0), py(33.5));

    // VOLTAGE & CURRENT (direita)
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("VOLTAGE", px(24.0), py(57.5));
    ctx.fillText("CURRENT", px(24.0), py(33.5));

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 14px sans-serif";
    ctx.fillText("Push/Hold", px(5.0), py(47.2));
    ctx.fillText("OCP ON/OFF", px(5.0), py(43.2));

    // Símbolos dos 3 bornes banana na base (+, GND, -)
    ctx.font = "bold 26px sans-serif";
    ctx.fillStyle = "#f87171";
    ctx.fillText("+", px(-24.0), py(27.5));
    ctx.fillStyle = "#4ade80";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("GND", px(0.0), py(27.5));
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("−", px(24.0), py(27.5));
  });
  const lowerPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(lowerW, lowerH),
    new THREE.MeshStandardMaterial({ map: lowerTex, roughness: 0.62, metalness: 0.06 })
  );
  lowerPanel.position.set(0, lowerCenterY, faceZ + 0.06);
  group.add(lowerPanel);

  // 7) Porta USB-A frontal vazada real com lingueta laranja (Quick Charge) em (0, 68.5, faceZ)
  const usbGrp = new THREE.Group();
  const usbW = 13.4, usbH = 6.0, usbD = 4.5, usbT = 0.65;
  const usbTop = new THREE.Mesh(new THREE.BoxGeometry(usbW, usbT, usbD), nickelMat);
  usbTop.position.set(0, (usbH - usbT) / 2, usbD / 2 - 2.0);
  const usbBot = new THREE.Mesh(new THREE.BoxGeometry(usbW, usbT, usbD), nickelMat);
  usbBot.position.set(0, -(usbH - usbT) / 2, usbD / 2 - 2.0);
  const usbSideH = usbH - 2 * usbT;
  const usbL = new THREE.Mesh(new THREE.BoxGeometry(usbT, usbSideH, usbD), nickelMat);
  usbL.position.set(-(usbW - usbT) / 2, 0, usbD / 2 - 2.0);
  const usbR = new THREE.Mesh(new THREE.BoxGeometry(usbT, usbSideH, usbD), nickelMat);
  usbR.position.set((usbW - usbT) / 2, 0, usbD / 2 - 2.0);
  const usbBack = new THREE.Mesh(new THREE.BoxGeometry(usbW - 2 * usbT, usbSideH, 0.4), holeMat);
  usbBack.position.set(0, 0, -1.8);
  // Lingueta interna laranja Quick Charge + 4 pinos dourados
  const usbTongue = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.85, 3.6), matGlossPlastic(0xf97316));
  usbTongue.position.set(0, 0.9, 0.0);
  usbGrp.add(usbTop, usbBot, usbL, usbR, usbBack, usbTongue);
  for (let i = 0; i < 4; i++) {
    const px = -3.5 + i * 2.33;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 3.2), goldMat);
    pin.position.set(px, -0.05, 0.15);
    usbGrp.add(pin);
  }
  usbGrp.position.set(0, 68.5, faceZ + 0.08);
  group.add(usbGrp);

  // 8) Botões frontais: Output (pequeno, y = 68.5) e POWER (grande, y = 45.0) em x = -24.0
  function buildRoundButton(radius, depth, capMat) {
    const bg = new THREE.Group();
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius + 1.4, radius + 1.8, 1.6, 28), matMattePlastic(0x14171d));
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.8;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.03, depth, 28), capMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = depth / 2 + 0.4;
    cap.castShadow = true;
    bg.add(collar, cap);
    return { group: bg, cap };
  }

  const outBtn = buildRoundButton(4.2, 4.2, matMattePlastic(0x222630));
  outBtn.group.position.set(-24.0, 68.5, faceZ);
  group.add(outBtn.group);

  const pwrBtn = buildRoundButton(6.4, 5.5, matMattePlastic(0x20242d));
  pwrBtn.group.position.set(-24.0, 45.0, faceZ);
  group.add(pwrBtn.group);

  // 9) 2 Encoders rotativos recartilhados (VOLTAGE y = 68.5, CURRENT y = 45.0, x = +24.0)
  function buildEncoderKnob() {
    const kg = new THREE.Group();
    // Base fixa ao painel
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.6, 2.2, 32), matMattePlastic(0x151820));
    bezel.rotation.x = Math.PI / 2;
    bezel.position.z = 1.1;
    kg.add(bezel);

    // Parte giratória do knob
    const rotor = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 11.5, 32), matMattePlastic(0x232730));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 7.6;
    barrel.castShadow = true;
    rotor.add(barrel);

    // 24 estrias longitudinais do recartilhado
    const ribGeo = new THREE.BoxGeometry(0.55, 0.55, 10.2);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, matMattePlastic(0x2f3542));
      rib.position.set(Math.cos(a) * 7.38, Math.sin(a) * 7.38, 7.5);
      rib.rotation.z = a;
      rotor.add(rib);
    }

    // Anel frontal chanfrado + tampa fosca
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.45, 10, 32), darkMetalMat);
    ring.position.z = 13.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 0.6, 28), matMattePlastic(0x191d24));
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 13.5;
    rotor.add(ring, cap);

    kg.add(rotor);
    return { group: kg, rotor };
  }

  const voltKnob = buildEncoderKnob();
  voltKnob.group.position.set(24.0, 68.5, faceZ);
  const currKnob = buildEncoderKnob();
  currKnob.group.position.set(24.0, 45.0, faceZ);
  group.add(voltKnob.group, currKnob.group);

  // 10) 3 Bornes Banana 4 mm de painel (+ Vermelho, GND Verde, - Preto) em y = 18.0 mm
  function buildFrontBindingPost(ringHex) {
    const bp = new THREE.Group();
    const ringMat = matGlossPlastic(ringHex);
    const nutBlackMat = matMattePlastic(0x1b1f27);

    // Base colorida rente ao painel (Ø14.0 mm)
    const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.1, 4.2, 28), ringMat);
    baseCollar.rotation.x = Math.PI / 2;
    baseCollar.position.z = 2.1;
    baseCollar.castShadow = true;
    bp.add(baseCollar);

    // Porca recartilhada isolada preta oca com bucha metálica 4 mm interna real
    const capProfile = [
      new THREE.Vector2(5.1,  4.2),
      new THREE.Vector2(5.8,  4.5),
      new THREE.Vector2(5.8, 13.8),
      new THREE.Vector2(5.3, 14.5),
      new THREE.Vector2(3.3, 14.5),
      new THREE.Vector2(3.0, 14.0),
      new THREE.Vector2(3.0, 10.5),
      new THREE.Vector2(2.0, 10.2)
    ];
    const capMesh = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 32), nutBlackMat);
    capMesh.rotation.x = Math.PI / 2;
    capMesh.castShadow = true;
    bp.add(capMesh);

    // 18 estrias do recartilhado da porca
    const ribGeo = new THREE.BoxGeometry(0.55, 0.50, 8.6);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, nutBlackMat);
      rib.position.set(Math.cos(a) * 5.75, Math.sin(a) * 5.75, 9.2);
      rib.rotation.z = a;
      bp.add(rib);
    }

    // Bucha metálica niquelada Ø3.8 mm vazada no interior + fundo escuro
    const tubeProfile = [
      new THREE.Vector2(2.75, 5.5),
      new THREE.Vector2(2.75, 13.2),
      new THREE.Vector2(2.35, 13.45),
      new THREE.Vector2(1.90, 13.45),
      new THREE.Vector2(1.90, 5.5)
    ];
    const innerTube = new THREE.Mesh(new THREE.LatheGeometry(tubeProfile, 24), nickelMat);
    innerTube.rotation.x = Math.PI / 2;
    const boreBack = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.88, 0.4, 20), holeMat);
    boreBack.rotation.x = Math.PI / 2;
    boreBack.position.z = 5.8;
    bp.add(innerTube, boreBack);

    return bp;
  }

  const posts = [
    { name: "+",   x: -24.0, color: 0xdc2626 },
    { name: "GND", x:   0.0, color: 0x16a34a },
    { name: "-",   x:  24.0, color: 0x18181b }
  ];
  for (const p of posts) {
    const bp = buildFrontBindingPost(p.color);
    bp.position.set(p.x, 18.0, faceZ);
    group.add(bp);
  }

  // 11) Painel Traseiro (-Z em z = shellBackZ - 0.8 = -95.8 mm): Ventoinha 60 mm + IEC C14 + Seletor 115/230V
  const rearZ = shellBackZ - 0.82;

  // 11a) Ventoinha traseira Ø56 mm com pás visíveis e grade metálica cromada
  const fanY = footH + H - 38.0; // y = 113.5 mm
  const fanCavity = new THREE.Mesh(new THREE.CylinderGeometry(28.0, 28.0, 0.4, 36), holeMat);
  fanCavity.rotation.x = Math.PI / 2;
  fanCavity.position.set(0, fanY, rearZ - 0.15);
  group.add(fanCavity);

  const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.0, 24), matMattePlastic(0x1e222b));
  fanHub.rotation.x = Math.PI / 2;
  fanHub.position.set(0, fanY, rearZ - 0.45);
  group.add(fanHub);

  // 7 pás da ventoinha (posicionadas à frente da cavidade escura e atrás da grade)
  const bladeGeo = new THREE.BoxGeometry(17.0, 7.2, 0.55);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, matMattePlastic(0x303642));
    blade.position.set(Math.cos(a) * 16.0, fanY + Math.sin(a) * 16.0, rearZ - 0.42);
    blade.rotation.z = a;
    blade.rotation.y = 0.18;
    group.add(blade);
  }

  // Grade metálica de proteção (4 anéis concêntricos + 2 hastes diagonais + 4 parafusos)
  for (const r of [9.0, 15.5, 22.0, 28.2]) {
    const wireRing = new THREE.Mesh(new THREE.TorusGeometry(r, 0.65, 8, 36), nickelMat);
    wireRing.position.set(0, fanY, rearZ - 1.15);
    group.add(wireRing);
  }
  for (const ang of [Math.PI / 4, -Math.PI / 4]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 62.0, 10), nickelMat);
    strut.position.set(0, fanY, rearZ - 1.15);
    strut.rotation.z = ang;
    group.add(strut);
  }
  for (const sx of [-24.0, 24.0]) {
    for (const sy of [-24.0, 24.0]) {
      const fScrew = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.1, 16), darkMetalMat);
      fScrew.rotation.x = Math.PI / 2;
      fScrew.position.set(sx, fanY + sy, rearZ - 0.65);
      group.add(fScrew);
    }
  }

  // 11b) Etiqueta técnica traseira (faixa central y = 66 mm)
  const rearLblTex = makeCanvasTex(512, 160, (ctx, w, h) => {
    ctx.fillStyle = "#14171f";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`DC POWER SUPPLY · ${modelLabel}`, w / 2, 46);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 21px monospace";
    ctx.fillText("OUTPUT: 0-30V / 0-10A  MAX 300W", w / 2, 88);
    ctx.fillText("INPUT: AC 115V / 230V  50/60Hz", w / 2, 126);
  });
  const rearLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(62.0, 19.5),
    new THREE.MeshStandardMaterial({ map: rearLblTex, roughness: 0.55 })
  );
  rearLbl.rotation.y = Math.PI;
  rearLbl.position.set(0, footH + 60.0, rearZ - 0.08);
  group.add(rearLbl);

  // 11c) Tomada IEC320 C14 traseira (inferior esquerda olhando por trás -> x = +14.0, y = 32.0)
  const iecGrp = new THREE.Group();
  const iecBezel = new THREE.Mesh(new THREE.BoxGeometry(28.0, 20.5, 2.2), matMattePlastic(0x14171e));
  iecGrp.add(iecBezel);
  const iecCav = new THREE.Mesh(new THREE.BoxGeometry(22.4, 15.6, 1.4), holeMat);
  iecCav.position.z = -0.6;
  iecGrp.add(iecCav);
  for (const [bx, by] of [[0, 3.2], [-6.8, -2.8], [6.8, -2.8]]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.0, 4.2), nickelMat);
    blade.position.set(bx, by, -1.0);
    iecGrp.add(blade);
  }
  iecGrp.position.set(14.0, footH + 26.0, rearZ - 0.6);
  group.add(iecGrp);

  // 11d) Chave seletora vermelha 115V / 230V (x = -20.0, y = 32.0)
  const selHousing = new THREE.Mesh(new THREE.BoxGeometry(22.0, 11.0, 1.8), matMattePlastic(0x14171e));
  selHousing.position.set(-20.0, footH + 26.0, rearZ - 0.4);
  const selSlide = new THREE.Mesh(new THREE.BoxGeometry(10.0, 7.2, 2.2), matGlossPlastic(0xdc2626));
  selSlide.position.set(-23.0, footH + 26.0, rearZ - 0.7);
  group.add(selHousing, selSlide);

  // Hooks interativos para a vitrine preview.html
  const setLevel = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    curVoltage = Number((p * 30.0).toFixed(2));
    voltKnob.rotor.rotation.z = -p * Math.PI * 4;
    renderDisplay();
  };
  const setClosed = (isClosed) => {
    curOut = !!isClosed;
    outBtn.cap.position.z = curOut ? 1.8 : 2.5;
    renderDisplay();
  };
  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    curCurrent = Number((p * 10.0).toFixed(2));
    currKnob.rotor.rotation.z = -p * Math.PI * 4;
    renderDisplay();
  };

  group.userData = {
    kind: "bench_psu_tower",
    package: "bench_psu_wps3010h_90x145x190",
    label: "Fonte de Bancada 30V 10A (Torre Compacta)",
    setLevel,
    setClosed,
    setPosition,
    pins: posts.map((p) => ({ name: p.name, x: p.x, z: Number((faceZ + 14.5).toFixed(2)) }))
  };
  return group;
}

/* =========================================================================
   11. GERADOR DE FUNÇÕES / FONTE DE SINAL ULTRACOMPACTO 2 CANAIS 60 MHz
   Referência: UNI-T UTG962E (datasheet oficial: 172.0 × 90.0 × 68.0 mm)
   - Corpo compacto bicolor: frente branco-gelo (#e8eaee) + traseira cinza (#8f96a3)
   - Painel frontal (+Z): moldura escura com tela TFT 4.3" dinâmica (formas de onda
     Sine/Square/Pulse/Ramp/Arb + parâmetros CH1/CH2), 6 softkeys, 3 teclas de função
     (Mode/Wave/Utility), encoder rotativo com cavidade de dedo, setas ◀/▶,
     teclado numérico 4×3 e botões de saída CH1/CH2 iluminados
   - Lateral direita (+X): 3 conectores BNC fêmea vazados reais (CH1, CH2, SYNC)
   - Lateral esquerda (-X): chave liga/desliga, porta USB-B vazada e jack DC 5V
   - Traseira (-Z): grade de ventilação e etiqueta técnica
   ========================================================================= */
export function createSignalGenerator3D({
  freqKhz = 1.0,
  ampVpp = 2.0,
  waveform = "Sine",
  ch1On = true,
  ch2On = false,
  modelLabel = "UTG962E"
} = {}) {
  const group = new THREE.Group();

  const W = 172.0;
  const H = 90.0;
  const D = 68.0;
  const cornerR = 4.5;
  const footH = 2.5;
  const bodyCenterY = footH + H / 2; // 47.5 mm
  const halfW = W / 2;               // 86.0 mm
  const frontZ = D / 2 + 0.6;        // 34.6 mm (incluindo bevel frontal)
  const rearZ = -D / 2 - 0.6;        // -34.6 mm

  const frontShellMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, metalness: 0.04, roughness: 0.48 });
  const rearShellMat  = new THREE.MeshStandardMaterial({ color: 0x8f97a3, metalness: 0.08, roughness: 0.56 });
  const bezelDarkMat  = matMattePlastic(0x232730);
  const keyLightMat   = new THREE.MeshStandardMaterial({ color: 0xdbe0e8, metalness: 0.03, roughness: 0.44 });
  const keySoftMat    = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.05, roughness: 0.46 });
  const chromeMat     = new THREE.MeshStandardMaterial({ color: 0xdce2ea, metalness: 0.92, roughness: 0.20 });
  const goldMat       = matGoldMetal();
  const ptfeMat       = matMattePlastic(0xf8fafc);
  const rubberMat     = matMattePlastic(0x161920);
  const holeMat       = matHoleInterior();

  // 1) 4 Pés antiderrapantes baixos (y = 0..2.5 mm)
  const footGeo = new THREE.CylinderGeometry(4.2, 4.8, footH, 20);
  for (const fx of [-66.0, 66.0]) {
    for (const fz of [-22.0, 22.0]) {
      const foot = new THREE.Mesh(footGeo, rubberMat);
      foot.position.set(fx, footH / 2, fz);
      foot.castShadow = true;
      foot.receiveShadow = true;
      group.add(foot);
    }
  }

  // 2) Carcaça bicolor (moldura frontal branca fina 16 mm + corpo traseiro cinza 52 mm)
  const frontDepth = 16.0;
  const rearDepth = D - frontDepth; // 52.0 mm
  const seamZ = D / 2 - frontDepth; // +18.0 mm

  const frontGeo = new THREE.ExtrudeGeometry(makeRoundedRect(W, H, cornerR), {
    depth: frontDepth,
    bevelEnabled: true,
    bevelThickness: 0.6,
    bevelSize: 0.6,
    bevelSegments: 3,
    curveSegments: 20
  });
  const frontShell = new THREE.Mesh(frontGeo, frontShellMat);
  frontShell.position.set(0, bodyCenterY, seamZ);
  frontShell.castShadow = true;
  frontShell.receiveShadow = true;
  group.add(frontShell);

  const rearGeo = new THREE.ExtrudeGeometry(makeRoundedRect(W - 2.4, H - 2.4, cornerR - 0.6), {
    depth: rearDepth,
    bevelEnabled: true,
    bevelThickness: 0.6,
    bevelSize: 0.6,
    bevelSegments: 3,
    curveSegments: 20
  });
  const rearShell = new THREE.Mesh(rearGeo, rearShellMat);
  rearShell.position.set(0, bodyCenterY, -D / 2);
  rearShell.castShadow = true;
  rearShell.receiveShadow = true;
  group.add(rearShell);

  // 3) Moldura escura do display à esquerda (106 × 80 mm em x = -27.5, y = 47.5)
  const bezelW = 106.0;
  const bezelH = 80.0;
  const bezelX = -27.5;
  const bezelGeo = new THREE.ExtrudeGeometry(makeRoundedRect(bezelW, bezelH, 2.2), {
    depth: 1.0,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.25,
    bevelSegments: 2,
    curveSegments: 16
  });
  const dispBezel = new THREE.Mesh(bezelGeo, bezelDarkMat);
  dispBezel.position.set(bezelX, bodyCenterY, frontZ - 0.35);
  dispBezel.receiveShadow = true;
  group.add(dispBezel);

  // 4) Tela TFT 4.3" dinâmica (95.0 × 54.0 mm) + cabeçalho superior impresso
  const WAVES = ["Sine", "Square", "Pulse", "Ramp", "Arb"];
  let curWaveIdx = Math.max(0, WAVES.indexOf(waveform));
  let curFreqKhz = Math.max(0.001, Number(freqKhz) || 1.0);
  let curAmpVpp  = Math.max(0.1, Math.min(10.0, Number(ampVpp) || 2.0));
  let curCh1 = !!ch1On;
  let curCh2 = !!ch2On;

  const tftCanvas = document.createElement("canvas");
  tftCanvas.width = 1024;
  tftCanvas.height = 640;
  const tftCtx = tftCanvas.getContext("2d");
  const tftTex = new THREE.CanvasTexture(tftCanvas);
  tftTex.colorSpace = THREE.SRGBColorSpace;
  tftTex.anisotropy = 4;

  function formatFreq(khz) {
    if (khz >= 1000) return `${(khz / 1000).toFixed(3)} MHz`;
    if (khz >= 1)    return `${khz.toFixed(3)} kHz`;
    return `${(khz * 1000).toFixed(1)} Hz`;
  }

  function renderTft() {
    const w = tftCanvas.width;
    const h = tftCanvas.height;
    const waveName = WAVES[curWaveIdx];

    // Fundo da moldura superior + tela preta
    tftCtx.fillStyle = "#1a1e26";
    tftCtx.fillRect(0, 0, w, h);

    // Barra de identificação superior acima da área ativa LCD
    tftCtx.fillStyle = "#dc2626";
    tftCtx.fillRect(14, 12, 134, 38);
    tftCtx.fillStyle = "#ffffff";
    tftCtx.font = "bold 24px sans-serif";
    tftCtx.textAlign = "center";
    tftCtx.textBaseline = "middle";
    tftCtx.fillText("SIG-GEN", 81, 31);

    tftCtx.fillStyle = "#f1f5f9";
    tftCtx.font = "bold 24px sans-serif";
    tftCtx.textAlign = "left";
    tftCtx.fillText(`${modelLabel}  Function/Arbitrary Waveform Generator`, 164, 32);

    tftCtx.fillStyle = "#94a3b8";
    tftCtx.font = "600 19px monospace";
    tftCtx.textAlign = "right";
    tftCtx.fillText("60MHz · 200MSa/s", w - 18, 32);

    // Área ativa da tela TFT
    const sx = 12, sy = 62, sw = w - 24, sh = h - 74;
    tftCtx.fillStyle = "#040812";
    tftCtx.fillRect(sx, sy, sw, sh);
    tftCtx.strokeStyle = "#334155";
    tftCtx.lineWidth = 3;
    tftCtx.strokeRect(sx, sy, sw, sh);

    // Cabeçalho CH1 (esquerda) e CH2 (direita)
    const hdrH = 62;
    const halfSw = sw / 2;
    tftCtx.fillStyle = curCh1 ? "#7c2d12" : "#1e293b";
    tftCtx.fillRect(sx + 2, sy + 2, halfSw - 4, hdrH);
    tftCtx.fillStyle = curCh2 ? "#0c4a6e" : "#111827";
    tftCtx.fillRect(sx + halfSw + 2, sy + 2, halfSw - 4, hdrH);

    // Rótulo CH1
    tftCtx.fillStyle = "#fbbf24";
    tftCtx.font = "bold 36px sans-serif";
    tftCtx.textAlign = "left";
    tftCtx.fillText("CH1", sx + 18, sy + 35);
    tftCtx.fillStyle = "#e2e8f0";
    tftCtx.font = "600 22px monospace";
    tftCtx.fillText("50Ω", sx + 125, sy + 35);
    tftCtx.fillStyle = curCh1 ? "#22c55e" : "#ef4444";
    tftCtx.font = "bold 26px sans-serif";
    tftCtx.textAlign = "right";
    tftCtx.fillText(curCh1 ? "ON" : "OFF", sx + halfSw - 20, sy + 35);

    // Rótulo CH2
    tftCtx.fillStyle = "#38bdf8";
    tftCtx.font = "bold 36px sans-serif";
    tftCtx.textAlign = "left";
    tftCtx.fillText("CH2", sx + halfSw + 18, sy + 35);
    tftCtx.fillStyle = "#94a3b8";
    tftCtx.font = "600 22px monospace";
    tftCtx.fillText("HighZ", sx + halfSw + 125, sy + 35);
    tftCtx.fillStyle = curCh2 ? "#22c55e" : "#94a3b8";
    tftCtx.font = "bold 26px sans-serif";
    tftCtx.textAlign = "right";
    tftCtx.fillText(curCh2 ? "ON" : "OFF", sx + sw - 20, sy + 35);

    // Linha divisória vertical entre parâmetros (esquerda) e gráfico da forma de onda (direita)
    const bodyY = sy + hdrH + 6;
    const bodyH = sh - hdrH - 96;
    tftCtx.strokeStyle = "#1e3a5f";
    tftCtx.lineWidth = 3;
    tftCtx.beginPath();
    tftCtx.moveTo(sx + halfSw, bodyY);
    tftCtx.lineTo(sx + halfSw, bodyY + bodyH);
    tftCtx.stroke();

    // Coluna esquerda: tabela de parâmetros CH1
    const params = [
      ["Freq",   formatFreq(curFreqKhz)],
      ["Amp",    `${curAmpVpp.toFixed(3)} Vpp`],
      ["Offset", "0.000 Vdc"],
      ["Phase",  "0.00 °"],
      ["Duty",   "50.0 %"]
    ];
    for (let i = 0; i < params.length; i++) {
      const ry = bodyY + 46 + i * 68;
      if (i === 0) {
        tftCtx.fillStyle = "rgba(37, 99, 235, 0.35)";
        tftCtx.fillRect(sx + 10, ry - 26, halfSw - 24, 52);
      }
      tftCtx.fillStyle = "#93c5fd";
      tftCtx.font = "600 26px sans-serif";
      tftCtx.textAlign = "left";
      tftCtx.fillText(params[i][0], sx + 22, ry);
      tftCtx.fillStyle = i === 0 ? "#ffffff" : "#e2e8f0";
      tftCtx.font = "bold 28px monospace";
      tftCtx.textAlign = "right";
      tftCtx.fillText(params[i][1], sx + halfSw - 24, ry);
    }

    // Coluna direita: grade + forma de onda vetorial
    const gx = sx + halfSw + 28;
    const gy = bodyY + 26;
    const gw = halfSw - 56;
    const gh = bodyH - 52;
    const midY = gy + gh / 2;

    // Grade sutil
    tftCtx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    tftCtx.lineWidth = 2;
    tftCtx.beginPath();
    tftCtx.moveTo(gx, midY);
    tftCtx.lineTo(gx + gw, midY);
    tftCtx.moveTo(gx + gw / 2, gy);
    tftCtx.lineTo(gx + gw / 2, gy + gh);
    tftCtx.stroke();
    tftCtx.strokeRect(gx, gy, gw, gh);

    // Traçado da forma de onda ativa
    tftCtx.strokeStyle = curCh1 ? "#fbbf24" : "#64748b";
    tftCtx.lineWidth = 6;
    tftCtx.beginPath();
    const steps = 160;
    const ampPx = gh * 0.38;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = gx + 14 + u * (gw - 28);
      let val = 0;
      if (waveName === "Sine") {
        val = Math.sin(u * Math.PI * 2);
      } else if (waveName === "Square") {
        val = u < 0.5 ? 1 : -1;
      } else if (waveName === "Pulse") {
        val = u < 0.22 ? 1 : -0.8;
      } else if (waveName === "Ramp") {
        val = 2 * u - 1;
      } else {
        // Arb: senoide amortecida / harmônica
        val = Math.sin(u * Math.PI * 6) * Math.exp(-u * 1.4);
      }
      const py = midY - val * ampPx;
      if (i === 0) tftCtx.moveTo(px, py);
      else tftCtx.lineTo(px, py);
    }
    tftCtx.stroke();

    // Rodapé com 6 abas de softkeys (Sine, Square, Pulse, Ramp, Arb, Page)
    const tabY = sy + sh - 80;
    const tabH = 74;
    const tabs = ["Sine", "Square", "Pulse", "Ramp", "Arb", "Page"];
    const tabW = (sw - 12) / 6;
    for (let i = 0; i < 6; i++) {
      const tx = sx + 6 + i * tabW;
      const active = i === curWaveIdx;
      tftCtx.fillStyle = active ? "#1d4ed8" : "#111827";
      tftCtx.fillRect(tx + 3, tabY, tabW - 6, tabH);
      tftCtx.strokeStyle = active ? "#60a5fa" : "#334155";
      tftCtx.lineWidth = 2.5;
      tftCtx.strokeRect(tx + 3, tabY, tabW - 6, tabH);
      tftCtx.fillStyle = active ? "#ffffff" : "#cbd5e1";
      tftCtx.font = active ? "bold 24px sans-serif" : "600 22px sans-serif";
      tftCtx.textAlign = "center";
      tftCtx.textBaseline = "middle";
      tftCtx.fillText(tabs[i], tx + tabW / 2, tabY + tabH / 2);
    }

    tftTex.needsUpdate = true;
  }
  renderTft();

  const tftW = 98.0;
  const tftH = 61.0;
  const tftMat = new THREE.MeshStandardMaterial({
    map: tftTex,
    emissiveMap: tftTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.62,
    roughness: 0.16,
    metalness: 0.06
  });
  const tftMesh = new THREE.Mesh(new THREE.PlaneGeometry(tftW, tftH), tftMat);
  tftMesh.position.set(bezelX, bodyCenterY + 6.5, frontZ + 0.96);
  group.add(tftMesh);

  // 5) 6 Softkeys físicos abaixo da tela (alinhados com as 6 abas)
  const softKeyGeo = new THREE.ExtrudeGeometry(makeRoundedRect(11.6, 5.8, 1.4), {
    depth: 2.2,
    bevelEnabled: true,
    bevelThickness: 0.3,
    bevelSize: 0.25,
    bevelSegments: 2
  });
  for (let i = 0; i < 6; i++) {
    const kx = bezelX - tftW / 2 + (i + 0.5) * (tftW / 6);
    const sk = new THREE.Mesh(softKeyGeo, keySoftMat);
    sk.position.set(kx, footH + 14.0, frontZ + 0.5);
    sk.castShadow = true;
    group.add(sk);
  }

  // Helper para botões com legenda impressa no topo (+Z)
  function buildLabeledKey(w, h, depth, label, bgHex = "#e2e6ed", txtHex = "#1e293b", fontSize = 44) {
    const kg = new THREE.Group();
    const kGeo = new THREE.ExtrudeGeometry(makeRoundedRect(w, h, 1.4), {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.22,
      bevelSegments: 2
    });
    const kMesh = new THREE.Mesh(kGeo, new THREE.MeshStandardMaterial({ color: bgHex, roughness: 0.42, metalness: 0.04 }));
    kMesh.castShadow = true;
    kg.add(kMesh);

    const kTex = makeCanvasTex(192, 128, (ctx, cw, ch) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = txtHex;
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cw / 2, ch / 2 + 2);
    });
    const cap = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.86, h * 0.82),
      new THREE.MeshStandardMaterial({ map: kTex, roughness: 0.45 })
    );
    cap.position.z = depth + 0.28;
    kg.add(cap);
    return { group: kg, kMesh };
  }

  // 6) Coluna de 3 teclas de função (Mode, Wave, Utility) em x = +38.0
  const modeKey = buildLabeledKey(13.0, 7.2, 2.2, "Mode", "#86efac", "#14532d", 42);
  modeKey.group.position.set(38.0, footH + 74.5, frontZ);
  const waveKey = buildLabeledKey(13.0, 7.2, 2.2, "Wave", "#dbeafe", "#1e3a8a", 42);
  waveKey.group.position.set(38.0, footH + 64.0, frontZ);
  const utilKey = buildLabeledKey(13.0, 7.2, 2.2, "Utility", "#dbeafe", "#1e3a8a", 38);
  utilKey.group.position.set(38.0, footH + 53.5, frontZ);
  group.add(modeKey.group, waveKey.group, utilKey.group);

  // 7) Encoder rotativo branco grande com cavidade de dedo (x = +64.5, y = 70.0)
  const dialGrp = new THREE.Group();
  const dialBase = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.2, 1.4, 36), matMattePlastic(0xd1d5db));
  dialBase.rotation.x = Math.PI / 2;
  dialBase.position.z = 0.7;
  dialGrp.add(dialBase);

  const dialRotor = new THREE.Group();
  const dialBody = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.4, 10.5, 36), frontShellMat);
  dialBody.rotation.x = Math.PI / 2;
  dialBody.position.z = 6.2;
  dialBody.castShadow = true;
  // Cavidade circular excêntrica de apoio do dedo (característica da UNI-T)
  const dimple = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.6, 1.2, 24), matMattePlastic(0x9ca3af));
  dimple.rotation.x = Math.PI / 2;
  dimple.position.set(2.8, 2.2, 11.1);
  dialRotor.add(dialBody, dimple);
  dialGrp.add(dialRotor);
  dialGrp.position.set(64.5, footH + 69.5, frontZ);
  group.add(dialGrp);

  // 2 Setas direcionais (◀ ▶) abaixo do dial
  const leftKey = buildLabeledKey(9.8, 5.4, 2.0, "◀", "#e2e6ed", "#1e293b", 44);
  leftKey.group.position.set(58.0, footH + 53.5, frontZ);
  const rightKey = buildLabeledKey(9.8, 5.4, 2.0, "▶", "#e2e6ed", "#1e293b", 44);
  rightKey.group.position.set(71.0, footH + 53.5, frontZ);
  group.add(leftKey.group, rightKey.group);

  // 8) Teclado numérico 4×3 (7 8 9 / 4 5 6 / 1 2 3 / . 0 +/-) em x = 32..64, y = 12..44
  const padTray = new THREE.Mesh(
    new THREE.BoxGeometry(35.0, 36.5, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xd8dce3, roughness: 0.60 })
  );
  padTray.position.set(48.0, footH + 28.0, frontZ + 0.15);
  group.add(padTray);

  const numRows = [
    ["7", "8", "9"],
    ["4", "5", "6"],
    ["1", "2", "3"],
    [".", "0", "+/-"]
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const lbl = numRows[r][c];
      const nk = buildLabeledKey(9.0, 6.6, 2.0, lbl, "#f1f5f9", "#0f172a", lbl.length > 1 ? 38 : 56);
      nk.group.position.set(37.2 + c * 10.8, footH + 41.2 - r * 8.8, frontZ + 0.3);
      group.add(nk.group);
    }
  }

  // 9) Botões verticais de ativação de canal CH1 e CH2 (x = 73.5)
  const ch1Key = buildLabeledKey(8.6, 13.5, 2.4, "CH1", "#fde68a", "#92400e", 42);
  ch1Key.group.position.set(73.5, footH + 36.0, frontZ);
  const ch2Key = buildLabeledKey(8.6, 13.5, 2.4, "CH2", "#dbeafe", "#1e3a8a", 42);
  ch2Key.group.position.set(73.5, footH + 19.0, frontZ);
  group.add(ch1Key.group, ch2Key.group);

  // 10) Lateral Direita (+X): 3 Conectores BNC Fêmea Vazados Reais (CH1, CH2, SYNC)
  function buildBncFemale() {
    const bg = new THREE.Group();
    // Porca sextavada de fixação na lateral + arruela
    const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 2.6, 6), chromeMat);
    hexNut.position.y = 1.3;
    hexNut.castShadow = true;
    bg.add(hexNut);

    // Corpo cilíndrico metálico oco BNC (LatheGeometry com furo interno real)
    const barrelProfile = [
      new THREE.Vector2(4.4,  2.4),
      new THREE.Vector2(4.85, 2.6),
      new THREE.Vector2(4.85, 13.2),
      new THREE.Vector2(4.55, 13.6),
      new THREE.Vector2(3.95, 13.6),
      new THREE.Vector2(3.95, 4.5)
    ];
    const barrel = new THREE.Mesh(new THREE.LatheGeometry(barrelProfile, 28), chromeMat);
    barrel.castShadow = true;
    bg.add(barrel);

    // 2 pinos radiais de trava baioneta BNC (em ±Z local)
    for (const sz of [-1, 1]) {
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 12), chromeMat);
      lug.rotation.x = Math.PI / 2;
      lug.position.set(0, 10.6, sz * 5.2);
      bg.add(lug);
    }

    // Dielétrico interno branco PTFE (anel vazado) + pino central dourado
    const ptfeProfile = [
      new THREE.Vector2(3.85, 4.5),
      new THREE.Vector2(3.85, 12.2),
      new THREE.Vector2(1.45, 12.2),
      new THREE.Vector2(1.45, 4.5)
    ];
    const ptfe = new THREE.Mesh(new THREE.LatheGeometry(ptfeProfile, 24), ptfeMat);
    const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 8.2, 16), goldMat);
    centerPin.position.y = 8.4;
    const centerBore = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 12), holeMat);
    centerBore.position.y = 12.55;
    bg.add(ptfe, centerPin, centerBore);

    return bg;
  }

  const sideWallX = halfW - 0.6; // face lateral plana do corpo cinza (x = 85.4 mm)
  const bncSpecs = [
    { name: "CH1",  y: footH + 26.0, z:   4.0 },
    { name: "CH2",  y: footH + 26.0, z: -18.0 },
    { name: "SYNC", y: footH + 58.0, z: -18.0 }
  ];
  for (const b of bncSpecs) {
    const bnc = buildBncFemale();
    bnc.rotation.z = -Math.PI / 2; // eixo +Y do BNC aponta para +X
    bnc.position.set(sideWallX, b.y, b.z);
    group.add(bnc);
  }

  // Etiqueta lateral direita identificando os 3 BNCs (rente ao corpo cinza)
  const rightSideTex = makeCanvasTex(320, 220, (ctx, cw, ch) => {
    ctx.fillStyle = "#8f97a3";
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SYNC", 88, 36);
    ctx.fillText("CH2",  88, 198);
    ctx.fillText("CH1", 242, 198);
  });
  const rightLbl = new THREE.Mesh(
    new THREE.PlaneGeometry(42.0, 28.0),
    new THREE.MeshStandardMaterial({ map: rightSideTex, roughness: 0.6 })
  );
  rightLbl.rotation.y = Math.PI / 2;
  rightLbl.position.set(sideWallX + 0.08, footH + 42.0, -7.0);
  group.add(rightLbl);

  // 11) Lateral Esquerda (-X): Chave Power + Porta USB-B Vazada + Jack DC 5V
  const leftWallX = -sideWallX;

  // Chave gangorra Power preta (I/O)
  const pwrFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 14.0, 9.5), rubberMat);
  pwrFrame.position.set(leftWallX - 0.8, footH + 64.0, -12.0);
  const pwrRocker = new THREE.Mesh(new THREE.BoxGeometry(2.6, 10.6, 6.8), matMattePlastic(0x272c36));
  pwrRocker.position.set(leftWallX - 1.4, footH + 64.0, -12.0);
  pwrRocker.rotation.z = 0.16;
  group.add(pwrFrame, pwrRocker);

  // Porta USB-B vazada real (4 paredes metálicas + núcleo branco + 4 pinos dourados)
  const usbbGrp = new THREE.Group();
  const ubW = 11.4, ubH = 10.4, ubD = 4.0, ubT = 0.7;
  const ubTop = new THREE.Mesh(new THREE.BoxGeometry(ubD, ubT, ubW), chromeMat);
  ubTop.position.set(0, (ubH - ubT) / 2, 0);
  const ubBot = new THREE.Mesh(new THREE.BoxGeometry(ubD, ubT, ubW), chromeMat);
  ubBot.position.set(0, -(ubH - ubT) / 2, 0);
  const ubSideH = ubH - 2 * ubT;
  const ubL = new THREE.Mesh(new THREE.BoxGeometry(ubD, ubSideH, ubT), chromeMat);
  ubL.position.set(0, 0, -(ubW - ubT) / 2);
  const ubR = new THREE.Mesh(new THREE.BoxGeometry(ubD, ubSideH, ubT), chromeMat);
  ubR.position.set(0, 0, (ubW - ubT) / 2);
  const ubBack = new THREE.Mesh(new THREE.BoxGeometry(0.4, ubSideH, ubW - 2 * ubT), holeMat);
  ubBack.position.x = 1.6;
  const ubCore = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 5.4), ptfeMat);
  ubCore.position.x = 0.2;
  usbbGrp.add(ubTop, ubBot, ubL, ubR, ubBack, ubCore);
  usbbGrp.position.set(leftWallX - 1.6, footH + 41.0, -12.0);
  group.add(usbbGrp);

  // Jack DC 5V P4 cilíndrico vazado
  const dcOuter = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 2.2, 24), rubberMat);
  dcOuter.rotation.z = Math.PI / 2;
  dcOuter.position.set(leftWallX - 0.8, footH + 20.0, -12.0);
  const dcHole = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 2.4, 20), holeMat);
  dcHole.rotation.z = Math.PI / 2;
  dcHole.position.set(leftWallX - 0.85, footH + 20.0, -12.0);
  const dcPin = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.8, 14), chromeMat);
  dcPin.rotation.z = Math.PI / 2;
  dcPin.position.set(leftWallX - 1.0, footH + 20.0, -12.0);
  group.add(dcOuter, dcHole, dcPin);

  // 12) Painel Traseiro (-Z): rasgos de ventilação + etiqueta técnica
  const ventGeo = new THREE.BoxGeometry(38.0, 2.2, 0.45);
  for (let i = 0; i < 9; i++) {
    const vent = new THREE.Mesh(ventGeo, holeMat);
    vent.position.set(-46.0, footH + 22.0 + i * 5.8, rearZ - 0.08);
    group.add(vent);
  }
  const backSpecTex = makeCanvasTex(512, 240, (ctx, cw, ch) => {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`SIGNAL GENERATOR · ${modelLabel}`, cw / 2, 58);
    ctx.font = "600 22px monospace";
    ctx.fillStyle = "#334155";
    ctx.fillText("2-CH · 60MHz · 200MSa/s · 14-Bit DDS", cw / 2, 114);
    ctx.fillText("POWER INPUT: DC 5V / 2A   50Ω OUT", cw / 2, 162);
    ctx.fillText("CE  RoHS  CAT I", cw / 2, 206);
  });
  const backSpec = new THREE.Mesh(
    new THREE.PlaneGeometry(66.0, 31.0),
    new THREE.MeshStandardMaterial({ map: backSpecTex, roughness: 0.55 })
  );
  backSpec.rotation.y = Math.PI;
  backSpec.position.set(28.0, bodyCenterY, rearZ - 0.12);
  group.add(backSpec);

  // Hooks interativos para preview.html
  const setLevel = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    curFreqKhz = Number((0.1 + p * 5000.0).toFixed(3));
    curAmpVpp = Number((0.5 + p * 9.5).toFixed(2));
    dialRotor.rotation.z = -p * Math.PI * 3;
    renderTft();
  };
  const setClosed = (isClosed) => {
    curCh1 = !!isClosed;
    renderTft();
  };
  const setDigit = (d) => {
    const idx = Math.abs(Math.round(Number(d) || 0)) % WAVES.length;
    curWaveIdx = idx;
    renderTft();
  };
  const setPosition = (t) => {
    const p = Math.max(0, Math.min(1, Number(t) || 0));
    dialRotor.rotation.z = -p * Math.PI * 4;
  };

  group.userData = {
    kind: "signal_generator_compact",
    package: "siggen_utg962e_172x90x68",
    label: "Gerador de Sinais 60 MHz 2-CH (Compacto)",
    setLevel,
    setClosed,
    setDigit,
    setPosition,
    pins: bncSpecs.map((b) => ({ name: b.name, x: Number((halfW + 13.6).toFixed(2)), z: b.z }))
  };
  return group;
}
