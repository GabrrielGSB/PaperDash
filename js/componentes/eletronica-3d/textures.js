/* =========================================================================
   SPICE Studio 3D — textures.js
   Gerador procedural de CanvasTexture (com cache) para:
   - Código de cores EIA de resistores (4 e 5 faixas) a partir de strings SPICE
   - Código de 3 dígitos em capacitores cerâmicos ("104", "103", "22")
   - Rótulos de capacitores eletrolíticos e de filme
   - Serigrafia realista em CIs DIP, transistores, relés e protoboard 830 pts
   ========================================================================= */
import * as THREE from "../../../vendor/three/three.module.js";

const _texCache = new Map();

function cachedTex(key, w, h, drawFn, opts = {}) {
  if (_texCache.has(key)) return _texCache.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.wrapS) tex.wrapS = opts.wrapS;
  if (opts.wrapT) tex.wrapT = opts.wrapT;
  tex.needsUpdate = true;
  _texCache.set(key, tex);
  return tex;
}

/* -------------------- Parser de valores SPICE -------------------- */
const SI_MULT = {
  f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6,
  m: 1e-3, k: 1e3, meg: 1e6, g: 1e9, t: 1e12
};

export function parseSpiceValue(raw, fallback = 1000) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const s = String(raw || "").trim().replace(",", ".");
  // Notação europeia comum: 4k7, 2R2, 1M5, 10n
  const eur = /^([0-9]+)\s*(meg|r|k|m|g|u|µ|μ|n|p)\s*([0-9]+)$/i.exec(s);
  if (eur) {
    const unit = eur[2].toLowerCase();
    const mult = unit === "r" ? 1 : (SI_MULT[unit] || 1);
    return Number(`${eur[1]}.${eur[3]}`) * mult;
  }
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(meg|[fpnuµμmkgt])?/i.exec(s);
  if (!m) return fallback;
  const num = Number(m[1]);
  const suf = (m[2] || "").toLowerCase();
  const mult = suf ? (SI_MULT[suf] || 1) : 1;
  return Number.isFinite(num) ? num * mult : fallback;
}

/* -------------------- Código de cores IEC 60062 (Resistores) -------------------- */
// Tabela oficial IEC 60062:2016 (4 e 5 faixas + 0 Ω)
export const IEC_COLORS = {
  black:  { name: "Preto",    hex: "#18181b", metallic: false },
  brown:  { name: "Marrom",   hex: "#78350f", metallic: false },
  red:    { name: "Vermelho", hex: "#dc2626", metallic: false },
  orange: { name: "Laranja",  hex: "#f97316", metallic: false },
  yellow: { name: "Amarelo",  hex: "#facc15", metallic: false },
  green:  { name: "Verde",    hex: "#16a34a", metallic: false },
  blue:   { name: "Azul",     hex: "#2563eb", metallic: false },
  violet: { name: "Violeta",  hex: "#7e22ce", metallic: false },
  grey:   { name: "Cinza",    hex: "#64748b", metallic: false },
  white:  { name: "Branco",   hex: "#f8fafc", metallic: false },
  gold:   { name: "Ouro",     hex: "#d4af37", metallic: true  },
  silver: { name: "Prata",    hex: "#cbd5e1", metallic: true  },
  pink:   { name: "Rosa",     hex: "#f472b6", metallic: false }
};

const DIGIT_KEYS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];

const MULT_KEYS = {
  "-3": "pink",   // ×0.001 (IEC 60062:2016)
  "-2": "silver", // ×0.01
  "-1": "gold",   // ×0.1
  0: "black",     // ×1
  1: "brown",     // ×10
  2: "red",       // ×100
  3: "orange",    // ×1k
  4: "yellow",    // ×10k
  5: "green",     // ×100k
  6: "blue",      // ×1M
  7: "violet",    // ×10M
  8: "grey",      // ×100M
  9: "white"      // ×1G
};

const TOL_KEYS = {
  "1%": "brown",
  "2%": "red",
  "0.5%": "green",
  "0.25%": "blue",
  "0.1%": "violet",
  "0.05%": "grey",
  "5%": "gold",
  "10%": "silver"
};

/**
 * Calcula as faixas IEC 60062:2016.
 * Retorna array de objetos { key, name, hex, metallic }.
 * Caso especial: valor 0 Ω retorna 1 faixa preta central (resistor jumper).
 */
export function computeResistorBandSpecs(value, bandsCount = 4, tolerance = "5%") {
  const rawOhms = parseSpiceValue(value, 1000);
  if (rawOhms <= 0) {
    return [{ key: "black", ...IEC_COLORS.black, role: "zero" }];
  }

  const ohms = Math.max(0.001, rawOhms);
  const tolKey = TOL_KEYS[tolerance] || (bandsCount === 5 ? "brown" : "gold");
  const pack = (k, role) => ({ key: k, ...(IEC_COLORS[k] || IEC_COLORS.black), role });

  if (bandsCount === 5) {
    let exp = Math.floor(Math.log10(ohms)) - 2;
    let sig = Math.round(ohms / Math.pow(10, exp));
    if (sig >= 1000) { sig = Math.round(sig / 10); exp += 1; }
    if (sig < 100) { sig = Math.min(999, sig * 10); exp -= 1; }
    const d1 = Math.floor(sig / 100) % 10;
    const d2 = Math.floor(sig / 10) % 10;
    const d3 = sig % 10;
    const multKey = MULT_KEYS[Math.max(-3, Math.min(9, exp))] || "black";
    return [
      pack(DIGIT_KEYS[d1], "d1"),
      pack(DIGIT_KEYS[d2], "d2"),
      pack(DIGIT_KEYS[d3], "d3"),
      pack(multKey, "mult"),
      pack(tolKey, "tol")
    ];
  }

  // 4 faixas padrão (carbono 5%)
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let sig = Math.round(ohms / Math.pow(10, exp));
  if (sig >= 100) { sig = Math.round(sig / 10); exp += 1; }
  if (sig < 10) { sig = Math.min(99, sig * 10); exp -= 1; }
  const d1 = Math.floor(sig / 10) % 10;
  const d2 = sig % 10;
  const multKey = MULT_KEYS[Math.max(-2, Math.min(9, exp))] || "black";
  return [
    pack(DIGIT_KEYS[d1], "d1"),
    pack(DIGIT_KEYS[d2], "d2"),
    pack(multKey, "mult"),
    pack(tolKey, "tol")
  ];
}

export function computeResistorBands(value, bandsCount = 4, tolerance = "5%") {
  return computeResistorBandSpecs(value, bandsCount, tolerance).map((b) => b.hex);
}

/**
 * Calcula as 4 faixas IEC 60062 / EIA para indutores axiais (unidade base: microhenry µH).
 * Exemplos:
 *  - 10u  (10 µH)  -> Marrom, Preto, Preto (×1 µH), Prata (±10%)
 *  - 100u (100 µH) -> Marrom, Preto, Marrom (×10 µH), Prata (±10%)
 *  - 4.7u (4.7 µH) -> Amarelo, Violeta, Ouro (×0.1 µH), Prata (±10%)
 *  - 1m   (1000 µH)-> Marrom, Preto, Vermelho (×100 µH), Prata (±10%)
 */
export function computeInductorBandSpecs(value = "10u", tolerance = "10%") {
  const henries = Math.max(1e-9, parseSpiceValue(value, 10e-6));
  const uH = henries * 1e6; // converte para microhenries (µH)
  const tolKey = TOL_KEYS[tolerance] || "silver";
  const pack = (k, role) => ({ key: k, ...(IEC_COLORS[k] || IEC_COLORS.black), role });

  let exp = Math.floor(Math.log10(uH)) - 1;
  let sig = Math.round(uH / Math.pow(10, exp));
  if (sig >= 100) { sig = Math.round(sig / 10); exp += 1; }
  if (sig < 10) { sig = Math.min(99, sig * 10); exp -= 1; }
  const d1 = Math.floor(sig / 10) % 10;
  const d2 = sig % 10;
  const multKey = MULT_KEYS[Math.max(-2, Math.min(6, exp))] || "black";

  return [
    pack(DIGIT_KEYS[d1], "d1"),
    pack(DIGIT_KEYS[d2], "d2"),
    pack(multKey, "mult"),
    pack(tolKey, "tol")
  ];
}

export function createResistorBodyTexture({
  value = "1k",
  type = "carbon",
  tolerance = null
} = {}) {
  const bandsCount = type === "metal" ? 5 : 4;
  const tol = tolerance || (type === "metal" ? "1%" : "5%");
  const bands = computeResistorBandSpecs(value, bandsCount, tol);
  const bodyHex = type === "metal" ? "#4698c8" : (type === "power" ? "#8d9eab" : "#e2bc88");
  const key = `res_${type}_${bands.map((b) => b.key).join("_")}`;

  return cachedTex(key, 512, 128, (ctx, w, h) => {
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, w, h);
    const positions = bands.length === 1
      ? [0.46]
      : (bandsCount === 5 ? [0.16, 0.30, 0.43, 0.56, 0.80] : [0.18, 0.35, 0.52, 0.80]);
    const bandW = Math.round(w * 0.065);
    bands.forEach((b, i) => {
      const x = Math.round(w * positions[i]);
      ctx.fillStyle = b.hex;
      ctx.fillRect(x, 0, bandW, h);
    });
  });
}

/* -------------------- Capacitor Cerâmico (código 3 dígitos) -------------------- */
export function capacitorCeramicCode(value = "100n") {
  const farads = Math.max(1e-12, parseSpiceValue(value, 1e-7));
  const pf = Math.round(farads * 1e12);
  if (pf < 100) return String(pf);
  const exp = Math.floor(Math.log10(pf)) - 1;
  const sig = Math.round(pf / Math.pow(10, exp));
  return `${sig}${Math.max(0, exp)}`;
}

export function createCeramicCapTexture(value = "100n", bodyColor = null) {
  const code = capacitorCeramicCode(value);
  return cachedTex(`cer_v2_${code}_${bodyColor || "alpha"}`, 256, 256, (ctx, w, h) => {
    if (bodyColor) {
      ctx.fillStyle = bodyColor;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.clearRect(0, 0, w, h);
    }

    // Estampa fiel aos discos cerâmicos reais: dígitos altos condensados em marrom-escuro fosco
    ctx.save();
    ctx.translate(w * 0.5, h * 0.50);
    // Condensação horizontal + alongamento vertical típico da tinta carimbada ("220", "104")
    const scaleX = code.length >= 3 ? 0.74 : 0.86;
    ctx.scale(scaleX, 1.18);
    ctx.fillStyle = "rgba(38, 18, 8, 0.90)";
    ctx.font = "700 104px 'Arial Narrow', 'Roboto Condensed', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(code, 0, 0);
    ctx.restore();
  });
}

/* -------------------- Capacitor de Tântalo Radial (serigrafia rente à resina) -------------------- */
export function createTantalumCapTexture(value = "10u", voltage = "16V", bodyColor = "#e59a16") {
  const code = capacitorCeramicCode(value); // ex: 10u -> "106", 22u -> "226"
  const voltClean = String(voltage || "16V").replace(/V$/i, "");
  return cachedTex(`tant_${code}_${voltClean}_${bodyColor}`, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = bodyColor;
    ctx.fillRect(0, 0, w, h);

    // A face frontal (+Z) do LatheGeometry rotacionado em PI ocupa u ∈ [0.36, 0.64]
    const cx = w * 0.50;
    const ink = "#2c1908";

    // Faixa vertical fina + sinal "+" no lado do ânodo (esquerda, u ≈ 0.415)
    const barX = w * 0.415;
    ctx.fillStyle = ink;
    ctx.fillRect(barX - 2, h * 0.28, 4, h * 0.30);

    ctx.font = "bold 34px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("+", barX, h * 0.67);

    // Código de 3 dígitos (ex: "106") e tensão (ex: "16V") à direita da barra "+"
    const textX = cx + w * 0.032;
    ctx.font = "bold 40px monospace";
    ctx.fillText(code, textX, h * 0.40);

    ctx.font = "bold 30px monospace";
    ctx.fillText(`${voltClean}V`, textX, h * 0.60);
  });
}

/* -------------------- Capacitor Eletrolítico (sleeve + faixa negativa) -------------------- */
export function formatCapLabel(value = "100u") {
  const f = parseSpiceValue(value, 1e-4);
  if (f >= 1e-3) return `${+(f * 1e3).toPrecision(3)}mF`;
  if (f >= 1e-6) return `${+(f * 1e6).toPrecision(3)}µF`;
  if (f >= 1e-9) return `${+(f * 1e9).toPrecision(3)}nF`;
  return `${+(f * 1e12).toPrecision(3)}pF`;
}

export function createElectrolyticTexture({
  value = "100u",
  voltage = "25V",
  sleeveColor = "#1e3a8a",
  stripeColor = "#cbd5e1"
} = {}) {
  const label = formatCapLabel(value);
  const key = `elec_${label}_${voltage}_${sleeveColor}`;
  return cachedTex(key, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = sleeveColor;
    ctx.fillRect(0, 0, w, h);

    // Faixa vertical do cátodo (negativo) com setas e sinal "-"
    const stripeX = Math.round(w * 0.72);
    const stripeW = Math.round(w * 0.16);
    ctx.fillStyle = stripeColor;
    ctx.fillRect(stripeX, 0, stripeW, h);

    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 34px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let y = 36; y < h; y += 64) {
      ctx.fillText("−", stripeX + stripeW / 2, y);
    }

    // Texto principal (capacitância, tensão e temperatura posicionados acima do sulco de crimpagem)
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(label, 34, h * 0.34);
    ctx.font = "bold 28px monospace";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(voltage, 34, h * 0.55);
    ctx.font = "19px monospace";
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.fillText("105°C", 34, h * 0.72);
  });
}

/* -------------------- Tampa Superior de Alumínio do Eletrolítico (Sulco de Alívio K / Cruz) -------------------- */
export function createElectrolyticTopTexture(ventStyle = "K") {
  const style = ventStyle === "cross" ? "cross" : "K";

  const drawVentPath = (ctx, cx, cy, r) => {
    const span = r * 0.72;
    ctx.beginPath();
    if (style === "K") {
      // Sulco clássico em "K" (Nichicon / Panasonic): barra vertical + 2 braços em V encontrando o centro
      const vx = cx - r * 0.14;
      ctx.moveTo(vx, cy - span);
      ctx.lineTo(vx, cy + span);
      ctx.moveTo(vx, cy);
      ctx.lineTo(cx + span * 0.82, cy - span * 0.82);
      ctx.moveTo(vx, cy);
      ctx.lineTo(cx + span * 0.82, cy + span * 0.82);
    } else {
      // Sulco clássico em cruz "+" (capacitores menores)
      ctx.moveTo(cx - span, cy);
      ctx.lineTo(cx + span, cy);
      ctx.moveTo(cx, cy - span);
      ctx.lineTo(cx, cy + span);
    }
    ctx.stroke();
  };

  const map = cachedTex(`elec_top_map_${style}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, r = w * 0.48;
    // Alumínio escovado radial sutil
    const radGrad = ctx.createRadialGradient(cx - 18, cy - 18, 6, cx, cy, r);
    radGrad.addColorStop(0, "#eef2f6");
    radGrad.addColorStop(0.55, "#d4dce6");
    radGrad.addColorStop(0.88, "#bcc6d2");
    radGrad.addColorStop(1, "#9aa5b4");
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, w, h);

    // Linhas concêntricas finas de torneamento/estampagem no alumínio
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.5;
    for (let rr = 14; rr < r; rr += 10) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Chanfro brilhante ao redor do sulco estampado
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 12;
    drawVentPath(ctx, cx + 1.5, cy + 1.5, r);

    // Fundo escuro do vinco de alívio em V
    ctx.strokeStyle = "#4b5563";
    ctx.lineWidth = 6.5;
    drawVentPath(ctx, cx, cy, r);
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 2.6;
    drawVentPath(ctx, cx, cy, r);
  });

  const bumpMap = cachedTex(`elec_top_bump_${style}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, r = w * 0.48;
    ctx.fillStyle = "#c8c8c8";
    ctx.fillRect(0, 0, w, h);

    // Borda levemente elevada da estampagem + fundo preto (rebaixado) no sulco
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#f2f2f2";
    ctx.lineWidth = 14;
    drawVentPath(ctx, cx, cy, r);

    ctx.strokeStyle = "#181818";
    ctx.lineWidth = 6;
    drawVentPath(ctx, cx, cy, r);
  });

  return { map, bumpMap };
}

/* -------------------- Serigrafia de CIs DIP (proporção real sem distorção) -------------------- */
export function createICTopTexture(partName = "NE555", subtitle = "PD26B", aspect = 2.0) {
  const safeAspect = Math.max(1.1, Math.min(8.0, Number(aspect) || 2.0));
  const h = 256;
  const w = Math.round(h * safeAspect);
  const key = `ic_v2_${partName}_${subtitle}_${w}x${h}`;
  return cachedTex(key, w, h, (ctx, W, H) => {
    ctx.fillStyle = "#1b1f27";
    ctx.fillRect(0, 0, W, H);

    // Covinha circular sutil marcando o pino 1 (proporção real circular 1:1)
    const dx = Math.round(H * 0.26);
    const dy = Math.round(H * 0.78);
    const r = Math.round(H * 0.085);
    const grad = ctx.createRadialGradient(dx - 3, dy - 3, 2, dx, dy, r);
    grad.addColorStop(0, "#0b0e14");
    grad.addColorStop(0.75, "#151922");
    grad.addColorStop(1, "#2a3140");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();

    // Texto principal gravado a laser com proporção 1:1 (nunca esticado horizontalmente)
    const mainText = String(partName).toUpperCase();
    const subText = subtitle ? String(subtitle).toUpperCase() : "";
    const textX = W * 0.52;
    const maxTextW = W * 0.76;

    let mainSize = 62;
    ctx.font = `bold ${mainSize}px monospace`;
    while (mainSize > 24 && ctx.measureText(mainText).width > maxTextW) {
      mainSize -= 2;
      ctx.font = `bold ${mainSize}px monospace`;
    }

    ctx.fillStyle = "#cfd8e3";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(mainText, textX, subText ? H * 0.42 : H * 0.52);

    if (subText) {
      ctx.fillStyle = "#9aa7b8";
      ctx.font = `bold ${Math.max(20, Math.round(mainSize * 0.54))}px monospace`;
      ctx.fillText(subText, textX, H * 0.72);
    }
  });
}

/* -------------------- Serigrafia de Transistores (TO-92 / TO-220, sem ponto pino 1) -------------------- */
export function createTransistorFaceTexture(partName = "2N2222", subtitle = "NPN", batchCode = "B331") {
  const key = `tr_${partName}_${subtitle}_${batchCode}`;
  return cachedTex(key, 512, 384, (ctx, w, h) => {
    // Epóxi escuro fosco igual ao corpo (sem ponto marcador DIP)
    ctx.fillStyle = "#1b1f27";
    ctx.fillRect(0, 0, w, h);

    // Código principal gravado a laser
    ctx.fillStyle = "#cfd8e3";
    ctx.font = "bold 78px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(partName).toUpperCase(), w / 2, h * 0.36);

    // Subtítulo (NPN / PNP / N-CH / P-CH)
    if (subtitle) {
      ctx.fillStyle = "#9aa7b8";
      ctx.font = "bold 46px monospace";
      ctx.fillText(String(subtitle).toUpperCase(), w / 2, h * 0.62);
    }

    // Código de lote discreto (típico em encapsulamentos reais)
    if (batchCode) {
      ctx.fillStyle = "#64748b";
      ctx.font = "32px monospace";
      ctx.fillText(batchCode, w / 2, h * 0.82);
    }
  });
}

/* -------------------- Serigrafia de Relé / Capacitor Filme -------------------- */
export function createBoxLabelTexture(bgHex, title, subtitle = "", textColor = "#f8fafc") {
  const key = `box_${bgHex}_${title}_${subtitle}_${textColor}`;
  return cachedTex(key, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = textColor;
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, w / 2, subtitle ? h * 0.40 : h * 0.5);
    if (subtitle) {
      ctx.font = "28px monospace";
      ctx.globalAlpha = 0.85;
      ctx.fillText(subtitle, w / 2, h * 0.68);
    }
  });
}

/* -------------------- Gravação sutil em Capacitor Filme Poliéster (transparente) -------------------- */
export function createFilmCapMarkTexture(title, subtitle = "", lightInk = true) {
  const key = `film_mark_${title}_${subtitle}_${lightInk ? "L" : "D"}`;
  return cachedTex(key, 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = lightInk ? "rgba(241, 245, 249, 0.88)" : "rgba(24, 24, 27, 0.86)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText(title, w / 2, h * 0.40);
    if (subtitle) {
      ctx.font = "600 30px monospace";
      ctx.fillText(`MKT  ${subtitle}`, w / 2, h * 0.66);
    }
  });
}

/* -------------------- Serigrafia do Relé Miniatura Songle SRD (transparente) -------------------- */
export function createRelayTopTexture(voltage = "5V DC") {
  const num = parseInt(String(voltage).replace(/[^\d]/g, ""), 10) || 5;
  const vCode = String(num).padStart(2, "0");
  const model = `SRD-${vCode}VDC-SL-C`;
  return cachedTex(`relay_srd_${vCode}`, 512, 410, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const ink = "rgba(241, 245, 249, 0.92)";
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;

    // 1) Logo SONGLE (3 listras inclinadas + texto serifado)
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const y0 = 42 + i * 24;
      ctx.beginPath();
      ctx.moveTo(42, y0 + 16);
      ctx.lineTo(132, y0 - 8);
      ctx.lineTo(132, y0 + 4);
      ctx.lineTo(42, y0 + 28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = "bold 36px Georgia, serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("SONGLE", 156, 62);
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("®", 140, 108);
    ctx.restore();

    // 2) Especificações elétricas (10A 250VAC / 125VAC / 30VDC / 28VDC)
    ctx.font = "600 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("10A 250VAC   10A 125VAC", w * 0.50, 240);
    ctx.fillText("10A 30VDC    10A 28VDC", w * 0.50, 282);

    // 3) Código do modelo (SRD-05VDC-SL-C / SRD-12VDC-SL-C)
    ctx.font = "700 42px sans-serif";
    ctx.fillText(model, w * 0.50, 344);
  });
}

/* -------------------- Rótulo de Bateria Alcalina 9V (PP3 / 6LR61) -------------------- */
export function createBattery9VTexture(voltage = "9V") {
  const key = `bat9v_${voltage}`;
  return cachedTex(key, 512, 768, (ctx, w, h) => {
    const splitY = Math.round(h * 0.29);

    // Terço frontal em cobre metálico com gradiente suave
    const copGrad = ctx.createLinearGradient(0, 0, w, 0);
    copGrad.addColorStop(0, "#9a5d24");
    copGrad.addColorStop(0.25, "#c9833e");
    copGrad.addColorStop(0.5, "#dfa05a");
    copGrad.addColorStop(0.75, "#c27c38");
    copGrad.addColorStop(1, "#8c511d");
    ctx.fillStyle = copGrad;
    ctx.fillRect(0, 0, w, splitY);

    // Símbolos de polaridade "+" (esquerda, -X) e "−" (direita, +X)
    ctx.fillStyle = "#18181b";
    ctx.font = "bold 74px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("+", w * 0.26, splitY * 0.46);
    ctx.fillText("−", w * 0.74, splitY * 0.46);

    // Corpo principal preto fosco/acetinado
    const blkGrad = ctx.createLinearGradient(0, splitY, w, splitY);
    blkGrad.addColorStop(0, "#12141a");
    blkGrad.addColorStop(0.5, "#1f232c");
    blkGrad.addColorStop(1, "#12141a");
    ctx.fillStyle = blkGrad;
    ctx.fillRect(0, splitY, w, h - splitY);

    // Filete fino metálico separando o cobre do preto
    ctx.fillStyle = "#f3c98b";
    ctx.fillRect(0, splitY - 4, w, 8);

    // Tipografia estilo bateria alcalina 9V
    ctx.fillStyle = "#e2a75c";
    ctx.font = "bold 54px sans-serif";
    ctx.fillText("ALKALINE", w / 2, splitY + 108);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 148px sans-serif";
    ctx.fillText(String(voltage).toUpperCase(), w / 2, splitY + 255);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 32px monospace";
    ctx.fillText("6LR61 · PP3", w / 2, splitY + 372);

    ctx.fillStyle = "#64748b";
    ctx.font = "22px sans-serif";
    ctx.fillText("HEAVY DUTY POWER CELL", w / 2, splitY + 435);
  });
}

/* -------------------- Serigrafia da PCB do Módulo Fonte MB102 (HW-131, 32 × 53 mm a 20 px/mm) -------------------- */
export function createMB102PcbTexture() {
  // 32 mm (X) × 53 mm (Z) em 20 px/mm -> 640 × 1060 px
  return cachedTex("mb102_pcb_v3", 640, 1060, (ctx, w, h) => {
    const px = (xMm) => (xMm + 16.0) * 20; // x = -16..+16 -> 0..640
    const py = (zMm) => (zMm + 26.5) * 20; // z = -26.5..+26.5 -> 0..1060

    // Máscara de solda preta brilhante profunda (HW-131)
    ctx.fillStyle = "#101318";
    ctx.fillRect(0, 0, w, h);

    // Trilhas sutis de cobre sob a máscara preta
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(px(-8), py(-18));
    ctx.lineTo(px(4), py(-18));
    ctx.lineTo(px(4), py(18));
    ctx.lineTo(px(-8), py(18));
    ctx.moveTo(px(4), py(-8));
    ctx.lineTo(px(9), py(-8));
    ctx.lineTo(px(9), py(10));
    ctx.stroke();

    // Pads prateados com furo central para os 4 pares de pinos dos barramentos (+ / -)
    const drawSolderPad = (xMm, zMm) => {
      const cx = px(xMm), cy = py(zMm);
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(cx, cy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const zPair of [-22.35, -19.81, 19.81, 22.35]) {
      drawSolderPad(12.6, zPair);
      drawSolderPad(4.4, zPair);
    }

    // Contorno branco sutil ao redor dos conectores e reguladores
    ctx.strokeStyle = "rgba(241, 245, 249, 0.72)";
    ctx.lineWidth = 3;
    // Silkscreen do LED
    ctx.beginPath();
    ctx.arc(px(-10.2), py(-1.2), 36, 0, Math.PI * 2);
    ctx.stroke();
    // Silkscreen do capacitor eletrolítico
    ctx.beginPath();
    ctx.arc(px(-2.2), py(-0.2), 68, 0, Math.PI * 2);
    ctx.stroke();

    // Textos brancos nítidos da serigrafia HW-131 (rotacionados para leitura natural)
    ctx.fillStyle = "#f1f5f9";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // "DC-in" na borda -Z junto ao jack P4
    ctx.font = "bold 24px monospace";
    ctx.fillText("DC-in", px(-10.5), py(-25.1));

    // "HW-131" na borda +Z junto ao USB-A
    ctx.font = "bold 28px monospace";
    ctx.fillText("HW-131", px(-4.0), py(24.9));

    // Rótulos "5V  OFF  3.3" junto aos dois seletores amarelos (rotacionados 90°)
    const drawRotText = (txt, xMm, zMm, angle, font = "bold 20px monospace", color = "#f1f5f9") => {
      ctx.save();
      ctx.translate(px(xMm), py(zMm));
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    };

    // Seletores de tensão nas extremidades (-Z e +Z)
    drawRotText("5V",  6.2, -23.6, Math.PI / 2, "bold 21px monospace");
    drawRotText("OFF", 6.2, -20.8, Math.PI / 2, "bold 19px monospace");
    drawRotText("3.3", 6.2, -17.8, Math.PI / 2, "bold 21px monospace");

    drawRotText("5V",  6.2,  17.8, Math.PI / 2, "bold 21px monospace");
    drawRotText("OFF", 6.2,  20.8, Math.PI / 2, "bold 19px monospace");
    drawRotText("3.3", 6.2,  23.6, Math.PI / 2, "bold 21px monospace");

    // Header central 2×4 (5V / 3.3V / GND)
    drawRotText("5V",   4.6, -12.6, Math.PI / 2, "bold 20px monospace");
    drawRotText("3.3V", 4.6,  -7.4, Math.PI / 2, "bold 20px monospace");
    drawRotText("GND",  8.6,  -3.2, Math.PI / 2, "bold 20px monospace");

    // Polaridade "+" e "-" nas duas abas dos barramentos
    ctx.font = "bold 30px sans-serif";
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("+", px(14.7), py(-22.35));
    ctx.fillText("-", px(14.7), py(-19.81));
    ctx.fillText("+", px(14.7), py(19.81));
    ctx.fillText("-", px(14.7), py(22.35));
  });
}

/* -------------------- Topo de Capacitor Eletrolítico SMD (47 µF 16V) -------------------- */
export function createSmdCapTopTexture(val = "47", volt = "16V", lot = "i0") {
  return cachedTex(`smd_cap_top_${val}_${volt}_${lot}`, 256, 256, (ctx, w, h) => {
    // Alumínio escovado prateado
    const grad = ctx.createRadialGradient(w * 0.42, h * 0.38, 12, w / 2, h / 2, w * 0.52);
    grad.addColorStop(0, "#f1f5f9");
    grad.addColorStop(0.55, "#cbd5e1");
    grad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Faixa preta de polaridade do cátodo (−) no topo (arco/segmento superior)
    ctx.fillStyle = "#18181b";
    ctx.fillRect(0, 0, w, h * 0.27);

    // Marcação impressa preta ("i0 / 47 / 16V")
    ctx.fillStyle = "#1e293b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText(lot, w * 0.5, h * 0.43);
    ctx.font = "bold 52px sans-serif";
    ctx.fillText(val, w * 0.5, h * 0.62);
    ctx.font = "bold 40px sans-serif";
    ctx.fillText(volt, w * 0.5, h * 0.81);
  });
}

/* -------------------- Serigrafia da PCB do Arduino Uno R3 (Referência Real) -------------------- */
export function createArduinoUnoPcbTexture() {
  return cachedTex("arduino_uno_pcb_v6", 1372, 1068, (ctx, W, H) => {
    const boardW = 68.60, boardD = 53.40, PITCH = 2.54;
    // Escala exatamente isotrópica: 20 px/mm em X e Y (1372 / 68.60 = 20.0, 1068 / 53.40 = 20.0)
    const toPxX = (mmX) => (mmX / boardW) * W;
    const toPxY = (mmY) => ((boardD - mmY) / boardD) * H;
    const s = W / boardW; // 20.0 px/mm exatos

    // Máscara de solda verde-turquesa oficial do Arduino Uno R3
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#00979d");
    bgGrad.addColorStop(0.5, "#00848a");
    bgGrad.addColorStop(1, "#007177");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Trilhas sutis de cobre em 45° sob a máscara de solda
    ctx.strokeStyle = "rgba(120, 235, 230, 0.20)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const drawTrace = (pts, lw = 2.2) => {
      ctx.lineWidth = lw;
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(toPxX(x), toPxY(y));
        else ctx.lineTo(toPxX(x), toPxY(y));
      });
      ctx.stroke();
    };
    for (let i = 0; i < 8; i++) {
      const hx = 45.72 + i * PITCH;
      drawTrace([[hx, 47.0], [hx, 37.0], [hx - 6.0, 31.0], [hx - 6.0, 21.0]], 2.0);
    }
    for (let i = 0; i < 6; i++) {
      const ax = 50.80 + i * PITCH;
      drawTrace([[ax, 5.5], [ax, 9.5], [ax - 2.5, 12.0]], 2.0);
    }

    // Logo oficial central: Infinito (− / +) + ARDUINO + caixa "UNO" + "R3" + ARDUINO.CC
    const lx = toPxX(41.2), ly = toPxY(36.4);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(lx - 34, ly, 29, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx + 34, ly, 29, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("−", lx - 34, ly + 1);
    ctx.fillText("+", lx + 34, ly + 1);

    ctx.font = "bold 13px sans-serif";
    ctx.fillText("®", lx + 74, ly - 26);

    ctx.font = "bold 32px sans-serif";
    ctx.fillText("ARDUINO", lx, ly + 52);

    // Caixa branca "UNO" + texto "R3" alinhados como na foto oficial
    const ux = toPxX(38.8), uy = toPxY(27.2);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(ux - 56, uy - 22, 112, 44, 6);
    ctx.fill();
    ctx.fillStyle = "#00848a";
    ctx.font = "bold 32px sans-serif";
    ctx.fillText("UNO", ux, uy + 1);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 30px sans-serif";
    ctx.fillText("R3", ux + 86, uy + 1);

    ctx.font = "bold 14px sans-serif";
    ctx.fillText("ARDUINO.CC", toPxX(53.8), toPxY(23.1));

    // Faixa branca "DIGITAL - PWM~" sob o barramento superior
    const digY = toPxY(42.2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(toPxX(29.0), digY - 11, 18.4 * s, 22);
    ctx.fillStyle = "#00848a";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("DIGITAL - PWM~", toPxX(38.2), digY + 1);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(toPxX(47.6), digY);
    ctx.lineTo(toPxX(64.6), digY);
    ctx.stroke();

    // Faixas brancas "POWER" e "ANALOG IN" acima dos barramentos inferiores
    const botBarY = toPxY(10.3);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(toPxX(39.4), botBarY - 10, 7.6 * s, 20);
    ctx.fillRect(toPxX(50.0), botBarY - 10, 14.0 * s, 20);
    ctx.fillStyle = "#00848a";
    ctx.font = "bold 15px sans-serif";
    ctx.fillText("POWER", toPxX(43.2), botBarY + 1);
    ctx.fillText("ANALOG IN", toPxX(57.0), botBarY + 1);
    // Linha fina à esquerda de POWER
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(toPxX(30.4), botBarY);
    ctx.lineTo(toPxX(39.2), botBarY);
    ctx.stroke();

    // Fundo branco invertido para GND no topo (pino 3 do header de 10 pinos: X = 26.42 mm)
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(toPxX(26.42 - 1.15), toPxY(49.2), 2.30 * s, 4.4 * s);
    ctx.save();
    ctx.translate(toPxX(26.42), toPxY(47.0));
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#00848a";
    ctx.font = "bold 17px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GND", 0, 0);
    ctx.restore();

    // Fundo branco invertido para GND duplo na base (pinos 5 e 6: X = 40.64 e 43.18 mm, texto horizontal igual à foto)
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(toPxX(40.64 - 1.25), toPxY(8.8), 5.04 * s, 4.7 * s);
    ctx.fillStyle = "#00848a";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GND", toPxX(41.91), toPxY(6.45));

    // Rótulo "ICSP" posicionado logo acima do conector ICSP direito (abaixo do furo de montagem)
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ICSP", toPxX(64.80), toPxY(32.55));

    // Rótulo "RESET" vertical alinhado exatamente ao lado esquerdo do botão RESET
    ctx.save();
    ctx.translate(toPxX(1.65), toPxY(49.60));
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("RESET", 0, 0);
    ctx.restore();

    // Rótulos verticais dos pinos alinhados exatamente às coordenadas em mm (sem sobrepor ICSP1 nem GND)
    const drawPinLabels = (labels, startXmm, yMM, alignBottom = false) => {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 17px sans-serif";
      labels.forEach((lbl, idx) => {
        if (!lbl) return;
        const px = toPxX(startXmm + idx * PITCH);
        const py = toPxY(yMM);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = alignBottom ? "left" : "right";
        ctx.textBaseline = "middle";
        ctx.fillText(lbl, 0, 0);
        ctx.restore();
      });
    };

    // Topo: AREF..8 (pinos 0 e 1 sem rótulo superior igual à foto; pino 3 = GND desenhado na caixa branca acima)
    drawPinLabels(["", "", "AREF", "", "13", "12", "~11", "~10", "~9", "8"], 18.80, 49.05, false);
    drawPinLabels(["7", "~6", "~5", "4", "~3", "2", "TX→1", "RX←0"],         45.72, 49.05, false);
    // Base: Power (pino 0 = NC vazio; pinos 5 e 6 = GND horizontal na caixa branca acima) + Analog A0..A5
    drawPinLabels(["", "IOREF", "RESET", "3.3V", "5V", "", "", "Vin"],       27.94,  4.35, true);
    drawPinLabels(["A0", "A1", "A2", "A3", "A4", "A5"],                      50.80,  4.35, true);
  });
}

/* -------------------- Serigrafia da Protoboard (830 / 400 / 170 pontos) -------------------- */
export function createBreadboardTopTexture(cols = 63, boardW = null, boardD = 54.5, splitRails = false) {
  const isMini = cols <= 20;
  const isFull = cols >= 50;
  const PITCH = 2.54;
  const bw = boardW || (isMini ? cols * PITCH + 4.4 : cols * PITCH + 6.5);
  const bd = boardD || (isMini ? 35.0 : 54.5);
  const key = `bb_top_v2_${cols}_${Math.round(bw)}_${Math.round(bd)}`;
  const w = isFull ? 2048 : isMini ? 512 : 1024;
  const h = isMini ? 384 : 768;

  return cachedTex(key, w, h, (ctx) => {
    const toX = (mmX) => ((mmX + bw / 2) / bw) * w;
    const toY = (mmZ) => ((mmZ + bd / 2) / bd) * h;

    // ABS branco-marfim quente fiel às protoboards reais
    ctx.fillStyle = isMini ? "#f7f6f0" : "#f6f5ee";
    ctx.fillRect(0, 0, w, h);

    // Mini protoboard 170 pontos (SYB-170) não possui serigrafia nem barramentos
    if (isMini) return;

    // Vincos sutis separando os barramentos destacáveis da área central
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 2;
    for (const seamZ of [-6.95 * PITCH, 6.95 * PITCH]) {
      ctx.beginPath();
      ctx.moveTo(0, toY(seamZ));
      ctx.lineTo(w, toY(seamZ));
      ctx.stroke();
    }

    // Linhas vermelha (+) e azul (−) nos barramentos superior e inferior
    const railGroups = isFull ? 10 : 5;
    const railSpan = (railGroups * 6 - 1) * PITCH;
    const railLeft = -railSpan / 2 - 1.2;
    const railRight = railSpan / 2 + 1.2;

    const drawRailLines = (zPlus, zMinus, plusSignZ, minusSignZ) => {
      const yP = toY(zPlus);
      const yM = toY(zMinus);
      ctx.lineCap = "round";
      ctx.lineWidth = 5;

      const drawLine = (color, y) => {
        ctx.strokeStyle = color;
        if (isFull && splitRails) {
          // A falha no meio da linha é como as placas de verdade avisam que o trilho está cortado ali
          const gap = 3.2;
          ctx.beginPath();
          ctx.moveTo(toX(railLeft), y);
          ctx.lineTo(toX(-gap), y);
          ctx.moveTo(toX(gap), y);
          ctx.lineTo(toX(railRight), y);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(toX(railLeft), y);
          ctx.lineTo(toX(railRight), y);
          ctx.stroke();
        }
      };

      drawLine("#dc2626", yP);
      drawLine("#0284c7", yM);

      // Símbolos "+" e "−" nas duas extremidades
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const signOffX = bw / 2 - 2.3;
      ctx.fillStyle = "#dc2626";
      ctx.fillText("+", toX(-signOffX), toY(plusSignZ));
      ctx.fillText("+", toX(signOffX), toY(plusSignZ));
      ctx.fillStyle = "#0284c7";
      ctx.fillText("−", toX(-signOffX), toY(minusSignZ));
      ctx.fillText("−", toX(signOffX), toY(minusSignZ));
    };

    // Topo: linha vermelha acima de top_pos (-8.8), linha azul abaixo de top_neg (-7.8)
    drawRailLines(-9.55 * PITCH, -7.15 * PITCH, -8.8 * PITCH, -7.8 * PITCH);
    // Base: linha vermelha acima de bot_pos (+7.8), linha azul abaixo de bot_neg (+8.8)
    drawRailLines(7.15 * PITCH, 9.55 * PITCH, 7.8 * PITCH, 8.8 * PITCH);

    // Numeração das colunas alinhada exatamente aos furos
    const startX = -((cols - 1) * PITCH) / 2;
    ctx.fillStyle = "#334155";
    ctx.font = isFull ? "bold 20px sans-serif" : "bold 17px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let c = 1; c <= cols; c++) {
      // Na 400 pontos imprime TODOS os números (1..30) igual à foto; na 830 imprime 1, 5, 10, ..., 60
      if (!isFull || c === 1 || c % 5 === 0) {
        const x = toX(startX + (c - 1) * PITCH);
        ctx.fillText(String(c), x, toY(-6.45 * PITCH));
        ctx.fillText(String(c), x, toY(6.45 * PITCH));
      }
    }

    // Letras minúsculas a–e e f–j nas duas extremidades (alinhadas às fileiras reais)
    const symTopZ = [-5.5, -4.5, -3.5, -2.5, -1.5].map((u) => u * PITCH);
    const symBotZ = [1.5, 2.5, 3.5, 4.5, 5.5].map((u) => u * PITCH);
    const lblX = bw / 2 - 2.0;
    ctx.fillStyle = "#334155";
    ctx.font = "bold 20px sans-serif";
    ["a", "b", "c", "d", "e"].forEach((ch, i) => {
      ctx.fillText(ch, toX(-lblX), toY(symTopZ[i]));
      ctx.fillText(ch, toX(lblX), toY(symTopZ[i]));
    });
    ["f", "g", "h", "i", "j"].forEach((ch, i) => {
      ctx.fillText(ch, toX(-lblX), toY(symBotZ[i]));
      ctx.fillText(ch, toX(lblX), toY(symBotZ[i]));
    });
  });
}

/* -------------------- Face Superior do Fotoresistor LDR (5 mm / 10 mm) -------------------- */
export function createLdrFaceTexture(sizeMm = 5) {
  const isLarge = sizeMm >= 8;
  return cachedTex(`ldr_face_${isLarge ? 10 : 5}_v2`, 512, 512, (ctx, w, h) => {
    // 1) Eletrodo metálico prateado/estanho com leve gradiente escovado
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#cfd5dd");
    grad.addColorStop(0.5, "#b7bec7");
    grad.addColorStop(1, "#9fa7b2");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2) Borda externa fina com respingo do filme CdS alaranjado/vermelho-tijolo
    ctx.strokeStyle = isLarge ? "#b84a24" : "#7c221b";
    ctx.lineWidth = isLarge ? 18 : 20;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.485, 0, Math.PI * 2);
    ctx.stroke();

    if (!isLarge) {
      // 3A) Padrão serpentina fiel ao datasheet do LDR 5 mm (GL55xx):
      // 3 curvas em U à direita e 3 à esquerda, centralizado entre os terminais (±1.7 mm)
      const cdsColor = "#771e1a";
      ctx.strokeStyle = cdsColor;
      ctx.fillStyle = cdsColor;
      ctx.lineWidth = 22;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Cantos planos superior-esquerdo e inferior-direito do corte Double-D (flat/R ≈ 0.828)
      const yTop = h * 0.125;
      const yBot = h * 0.875;
      const xLeft = w * 0.34;
      const xRight = w * 0.66;
      const turns = 6; // 6 trechos internos (3 voltas à direita + 3 voltas à esquerda)
      const stepY = (yBot - yTop) / turns;
      const rTurn = stepY * 0.5;

      ctx.beginPath();
      // Entrada pelo canto superior-esquerdo acompanhando o chanfro plano
      ctx.moveTo(w * 0.24, yTop);
      ctx.lineTo(xRight, yTop);

      for (let i = 0; i < turns; i++) {
        const y0 = yTop + i * stepY;
        const y1 = y0 + stepY;
        const goingRight = i % 2 === 0;
        if (goingRight) {
          // Curva semicircular para baixo à direita e retorno à esquerda
          ctx.arc(xRight, y0 + rTurn, rTurn, -Math.PI / 2, Math.PI / 2, false);
          ctx.lineTo(xLeft, y1);
        } else {
          // Curva semicircular para baixo à esquerda e retorno à direita
          ctx.arc(xLeft, y0 + rTurn, rTurn, -Math.PI / 2, Math.PI / 2, true);
          ctx.lineTo(i === turns - 1 ? w * 0.76 : xRight, y1);
        }
      }
      ctx.stroke();

      // Anéis de contato dos dois furos de terminais laterais (±1.7 mm)
      const padOffset = w * 0.5 * (1.7 / 2.33);
      ctx.strokeStyle = "#8e96a0";
      ctx.lineWidth = 6;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(w / 2 + sx * padOffset, h / 2, 24, 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }

    // 3B) Trilha serpentina CdS do modelo 10 mm ajustada à proporção 10 × 6 mm (cerFlat/cerR ≈ 0.578)
    // Região visível em Y: ~0.211..0.789; terminais em ±2.54 mm (u ≈ 0.232 e 0.768)
    ctx.strokeStyle = "#b94922";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Faixas sutis do filme CdS nas bordas planas superior e inferior (6 mm)
    ctx.fillStyle = "#b84a24";
    ctx.fillRect(0, h * 0.205, w, 10);
    ctx.fillRect(0, h * 0.795 - 10, w, 10);

    const yTop = h * 0.245;
    const yBot = h * 0.755;
    const xLeft = w * 0.34;
    const xRight = w * 0.66;
    const turns = 8; // 4 voltas à direita + 4 voltas à esquerda dentro da faixa de 6 mm
    const stepY = (yBot - yTop) / turns;
    const rTurn = stepY * 0.5;

    ctx.beginPath();
    ctx.moveTo(w * 0.26, yTop);
    ctx.lineTo(xRight, yTop);
    for (let i = 0; i < turns; i++) {
      const y0 = yTop + i * stepY;
      const y1 = y0 + stepY;
      if (i % 2 === 0) {
        ctx.arc(xRight, y0 + rTurn, rTurn, -Math.PI / 2, Math.PI / 2, false);
        ctx.lineTo(xLeft, y1);
      } else {
        ctx.arc(xLeft, y0 + rTurn, rTurn, -Math.PI / 2, Math.PI / 2, true);
        ctx.lineTo(i === turns - 1 ? w * 0.74 : xRight, y1);
      }
    }
    ctx.stroke();

    // Anéis de contato dos dois terminais laterais (±2.54 mm)
    const padOffset10 = w * 0.5 * (2.54 / 4.74);
    ctx.strokeStyle = "#8e96a0";
    ctx.lineWidth = 6;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(w / 2 + sx * padOffset10, h / 2, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

/* -------------------- Etiqueta Técnica de Transformadores (EI / Toroidal) -------------------- */
export function createTransformerLabelTexture(title = "EI-28", line1 = "IP: 220V 60Hz", line2 = "OP: 12V 2.5VA") {
  return cachedTex(`xfmr_lbl_${title}_${line1}_${line2}`, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "bold 46px monospace";
    ctx.fillText(title, 34, h * 0.25);
    ctx.font = "600 36px monospace";
    ctx.fillText(line1, 34, h * 0.54);
    ctx.fillText(line2, 34, h * 0.80);
  });
}

/* -------------------- Etiqueta Prateada para Transformadores EE13 / EE8.3 -------------------- */
export function createTransformerSilverLabelTexture(brand = "CHIPSEN", partNo = "EE13-105-12814") {
  return cachedTex(`xfmr_label_${brand}_${partNo}`, 512, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#e2e5ea");
    grad.addColorStop(0.5, "#cfd5dd");
    grad.addColorStop(1, "#bfc6d0");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Marca e código do modelo, centralizados
    ctx.fillStyle = "#111827";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText(brand, w * 0.50, h * 0.34);
    ctx.font = "bold 36px monospace";
    ctx.fillText(partNo, w * 0.50, h * 0.72);
  });
}

/* -------------------- Gravação Laser Branca em Núcleo de Ferrite / Carcaça Encapsulada -------------------- */
export function createTransformerLaserTexture(lines = ["SC 00007A 528C"], color = "rgba(236, 242, 248, 0.88)") {
  const key = `xfmr_laser_${lines.join("|")}_${color}`;
  const isSingle = lines.length === 1;
  return cachedTex(key, 512, isSingle ? 128 : 320, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (isSingle) {
      ctx.font = "bold 44px monospace";
      ctx.fillText(lines[0], w / 2, h / 2);
    } else {
      lines.forEach((ln, idx) => {
        ctx.font = idx === 0 ? "bold 46px sans-serif" : "600 32px monospace";
        const y = ((idx + 0.7) / (lines.length + 0.4)) * h;
        ctx.fillText(ln, w / 2, y);
      });
    }
  });
}

/* -------------------- Etiqueta Lateral e Base do Display 7 Segmentos (5161AS) -------------------- */
export function createDisplay7SegSideTexture(partNo = "5161AS", lot = "CC · 2418") {
  return cachedTex(`disp7_side_${partNo}_${lot}`, 512, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(30, 36, 46, 0.88)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 56px monospace";
    ctx.fillText(partNo, w * 0.5, h * 0.42);
    ctx.font = "600 28px monospace";
    ctx.fillStyle = "rgba(51, 65, 85, 0.78)";
    ctx.fillText(lot, w * 0.5, h * 0.78);
  });
}

export function createDisplay7SegBottomTexture(partNo = "5161AS", typeCode = "CC") {
  return cachedTex(`disp7_bot_${partNo}_${typeCode}`, 256, 384, (ctx, w, h) => {
    // Resina epóxi escura translúcida no fundo do display
    const grad = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, h * 0.55);
    grad.addColorStop(0, "#2b303a");
    grad.addColorStop(1, "#181c23");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Dois círculos sutis de pino ejetor do molde
    ctx.fillStyle = "rgba(226, 232, 240, 0.45)";
    ctx.beginPath();
    ctx.arc(w * 0.66, h * 0.24, 11, 0, Math.PI * 2);
    ctx.arc(w * 0.34, h * 0.76, 11, 0, Math.PI * 2);
    ctx.fill();

    // Marcação branca gravada sob a resina
    ctx.fillStyle = "rgba(226, 232, 240, 0.65)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 36px monospace";
    ctx.fillText(partNo, w / 2, h * 0.45);
    ctx.font = "bold 28px monospace";
    ctx.fillText(typeCode === "CA" ? "A/B" : "C/C", w / 2, h * 0.56);

    // Marcador do pino 1 (canto inferior esquerdo)
    ctx.fillStyle = "rgba(248, 250, 252, 0.75)";
    ctx.font = "bold 22px monospace";
    ctx.fillText("1", 28, h - 26);
  });
}

/* -------------------- Trimpots (3296W / 3362P / RM065): Código 3 dígitos e Serigrafias -------------------- */
export function trimpotCodeFromValue(value = "10k") {
  const ohms = Math.max(10, Math.round(parseSpiceValue(value, 10000)));
  if (ohms < 100) return String(ohms);
  const exp = Math.floor(Math.log10(ohms)) - 1;
  const sig = Math.round(ohms / Math.pow(10, exp));
  if (sig >= 100) return `${Math.round(sig / 10)}${exp + 1}`;
  return `${sig}${Math.max(0, exp)}`;
}

export function createTrimpot3296FaceTexture() {
  return cachedTex("trimpot_3296_face", 512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const drawEmbossed = (color, ox, oy) => {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = "900 72px sans-serif";
      ctx.fillText("BOURNS", w * 0.48 + ox, h * 0.24 + oy);
      ctx.font = "bold 78px sans-serif";
      ctx.fillText("3296", w * 0.46 + ox, h * 0.46 + oy);

      // Diagrama esquemático 3 —/\/\/— 1 com seta do cursor 2 e "CW"
      ctx.lineWidth = 10;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const yMid = h * 0.68 + oy;
      ctx.beginPath();
      ctx.moveTo(w * 0.20 + ox, yMid);
      ctx.lineTo(w * 0.28 + ox, yMid);
      const zigPts = 6;
      for (let i = 0; i < zigPts; i++) {
        const x0 = w * (0.28 + (i / zigPts) * 0.44) + ox;
        const x1 = w * (0.28 + ((i + 0.5) / zigPts) * 0.44) + ox;
        ctx.lineTo(x1, yMid + (i % 2 === 0 ? -24 : 24));
        ctx.lineTo(x0 + (w * 0.44) / zigPts, yMid);
      }
      ctx.lineTo(w * 0.80 + ox, yMid);
      ctx.stroke();

      // Seta do cursor (pino 2)
      ctx.beginPath();
      ctx.moveTo(w * 0.50 + ox, yMid + 55);
      ctx.lineTo(w * 0.50 + ox, yMid + 16);
      ctx.moveTo(w * 0.46 + ox, yMid + 28);
      ctx.lineTo(w * 0.50 + ox, yMid + 14);
      ctx.lineTo(w * 0.54 + ox, yMid + 28);
      ctx.stroke();

      ctx.font = "bold 56px sans-serif";
      ctx.fillText("3", w * 0.13 + ox, yMid);
      ctx.fillText("1", w * 0.87 + ox, yMid);
      ctx.fillText("2", w * 0.50 + ox, h * 0.86 + oy);
      ctx.font = "bold 40px sans-serif";
      ctx.fillText("CW", w * 0.20 + ox, h * 0.83 + oy);
    };

    drawEmbossed("rgba(10, 28, 66, 0.55)", -2, -2);
    drawEmbossed("rgba(130, 185, 255, 0.42)", 2, 2);
  });
}

export function createTrimpotCodeTexture(codeText = "W103") {
  return cachedTex(`trimpot_code_${codeText}`, 256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.font = "bold 72px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(codeText, w / 2, h / 2);
  });
}

export function createTrimpot3362TopTexture() {
  return cachedTex("trimpot_3362_top_v2", 512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Alinhado ao centro exato do rotor (z = -0.345 mm dentro do plano bodyD - 0.25 = 6.49 mm centrado em -0.125 mm)
    const cx = w * 0.5;
    const cy = h * 0.466;
    const rHole = w * (1.495 / 6.35);   // borda exata do poço circular real
    const rIn = rHole + 3;
    const rOut = w * 0.355;

    // 11 ranhuras radiais em relevo rebaixado ao redor do poço (270°, como na foto do 3362P)
    ctx.lineCap = "round";
    for (let i = 0; i <= 10; i++) {
      const ang = -Math.PI * 1.25 + (i / 10) * Math.PI * 1.5;
      const r2 = i === 5 ? rOut + 22 : rOut;
      const x1 = cx + Math.cos(ang) * rIn;
      const y1 = cy + Math.sin(ang) * rIn;
      const x2 = cx + Math.cos(ang) * r2;
      const y2 = cy + Math.sin(ang) * r2;

      // Realce claro sutil na borda da ranhura (efeito moldado 3D)
      ctx.strokeStyle = "rgba(130, 185, 255, 0.35)";
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(x1 + 2, y1 + 2);
      ctx.lineTo(x2 + 2, y2 + 2);
      ctx.stroke();

      // Sulco azul-escuro profundo da ranhura
      ctx.strokeStyle = "rgba(8, 28, 72, 0.78)";
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Recorte limpo garantindo transparência total sobre o furo circular do rotor
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx, cy, rHole, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Pequeno ponto/furo de índice próximo ao pino 1 (detalhe visível na foto)
    ctx.fillStyle = "rgba(8, 28, 72, 0.75)";
    ctx.beginPath();
    ctx.arc(w * 0.21, h * 0.70, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(170, 210, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(w * 0.205, h * 0.695, 5, 0, Math.PI * 2);
    ctx.fill();

    // Gravações moldadas "3362", "1", "3" e "P"
    ctx.fillStyle = "rgba(8, 28, 72, 0.74)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 66px sans-serif";
    ctx.fillText("3362", cx, h * 0.87);
    ctx.font = "bold 48px sans-serif";
    ctx.fillText("1", w * 0.13, h * 0.83);
    ctx.fillText("3", w * 0.87, h * 0.83);
    ctx.font = "900 54px sans-serif";
    ctx.fillText("P", w * 0.85, h * 0.16);
  });
}

export function createTrimpotRm065RotorTexture(code = "103") {
  return cachedTex(`trimpot_rm065_${code}`, 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 40px monospace";
    ctx.fillText(code, w * 0.5, h * 0.18);

    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w * (0.5 + sx * 0.25), h * 0.28);
      ctx.lineTo(w * (0.5 + sx * 0.34), h * 0.16);
      ctx.stroke();
    }
  });
}

/* -------------------- Buzzer Piezoelétrico 5V (Símbolo "+" em relevo no topo) -------------------- */
export function createBuzzerTopTexture() {
  return cachedTex("buzzer_top_5v", 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.23, cy = h * 0.50, r = 26;
    ctx.strokeStyle = "rgba(180, 190, 205, 0.42)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy);
    ctx.lineTo(cx + 13, cy);
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx, cy + 13);
    ctx.stroke();
  });
}

/* -------------------- Serigrafia Superior de Chave DIP (4 ou 8 vias) -------------------- */
export function createDipSwitchTopTexture(ways = 4) {
  const n = Math.max(2, Math.min(12, Math.round(ways)));
  const w = n >= 6 ? 1024 : 512;
  const h = 384;
  return cachedTex(`dip_sw_top_${n}`, w, h, (ctx) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.textBaseline = "middle";

    ctx.font = n >= 6 ? "bold 62px sans-serif" : "bold 54px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("ON", w * 0.06, h * 0.16);
    ctx.textAlign = "right";
    ctx.fillText("DIP", w * 0.94, h * 0.16);

    const totalWmm = n * 2.54 + 1.8;
    const startXmm = -((n - 1) * 2.54) / 2;
    ctx.textAlign = "center";
    ctx.font = n >= 6 ? "bold 54px sans-serif" : "bold 52px sans-serif";
    for (let i = 0; i < n; i++) {
      const xmm = startXmm + i * 2.54;
      const px = ((xmm + totalWmm / 2) / totalWmm) * w;
      ctx.fillText(String(i + 1), px, h * 0.85);
    }
  });
}

/* -------------------- Gravação Superior do Cristal Oscilador HC-49S (16.000 MHz) -------------------- */
export function createCrystalTopTexture(freq = "16.000", brand = "YXC") {
  return cachedTex(`xtal_top_${brand}_${freq}`, 512, 224, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(40, 48, 58, 0.72)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 44px sans-serif";
    ctx.fillText(brand, w / 2, h * 0.30);
    ctx.font = "bold 62px monospace";
    ctx.fillText(freq, w / 2, h * 0.68);
  });
}

/* -------------------- Gravação a Laser Frontal de Regulador Linear TO-220 (LM7805 / LM317) -------------------- */
export function createRegulatorFaceTexture(partCode = "L7805CV", lotLine1 = "GK0X8 V6", lotLine2 = "CHN 423") {
  return cachedTex(`vreg_to220_${partCode}_${lotLine1}_${lotLine2}`, 512, 448, (ctx, w, h) => {
    // Fundo epóxi preto fosco levemente texturizado
    ctx.fillStyle = "#181a1f";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {
      const rx = (i * 73) % w;
      const ry = (i * 137) % h;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.08)";
      ctx.fillRect(rx, ry, 2, 2);
    }

    // Gravação a laser cinza-champanhe característica de pacotes TO-220 ST/TI
    ctx.fillStyle = "rgba(206, 202, 188, 0.82)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 66px monospace";
    ctx.fillText(partCode, w * 0.50, h * 0.24);

    ctx.fillStyle = "rgba(186, 182, 170, 0.70)";
    ctx.font = "600 44px monospace";
    ctx.fillText(lotLine1, w * 0.50, h * 0.44);
    ctx.fillText(lotLine2, w * 0.50, h * 0.60);

    // Logotipo estilizado "ST" à esquerda inferior
    ctx.save();
    ctx.translate(w * 0.14, h * 0.80);
    ctx.transform(1, 0, -0.26, 1, 0, 0);
    ctx.fillStyle = "rgba(184, 180, 168, 0.62)";
    ctx.font = "900 54px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("ST", 0, 0);
    ctx.restore();

    // Marca circular rebaixada do pino ejetor do molde no centro inferior
    ctx.fillStyle = "#101216";
    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.81, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 3;
    ctx.stroke();
  });
}

/* -------------------- Gravação Superior da Ponte Retificadora Redonda W10M -------------------- */
export function createBridgeW10MTexture(code = "W10M") {
  return cachedTex(`bridge_w10m_${code}`, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#17191f";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(210, 206, 194, 0.82)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Símbolos de polaridade alinhados aos 4 pinos: + (-X), - (+X), ~ (-Z / +Z)
    ctx.font = "bold 76px sans-serif";
    ctx.fillText("+", w * 0.20, h * 0.50);
    ctx.fillText("−", w * 0.80, h * 0.50);
    ctx.font = "bold 80px sans-serif";
    ctx.fillText("~", w * 0.50, h * 0.19);
    ctx.fillText("~", w * 0.50, h * 0.81);

    // Código central
    ctx.fillStyle = "rgba(196, 192, 180, 0.76)";
    ctx.font = "bold 46px monospace";
    ctx.fillText("SEP", w * 0.50, h * 0.39);
    ctx.font = "bold 70px monospace";
    ctx.fillText(code, w * 0.50, h * 0.58);
  });
}

/* -------------------- Gravação Frontal da Ponte Retificadora Em Linha KBP206 -------------------- */
export function createBridgeKBP206Texture(code = "KBP206") {
  return cachedTex(`bridge_kbp_${code}`, 512, 360, (ctx, w, h) => {
    ctx.fillStyle = "#17191f";
    ctx.fillRect(0, 0, w, h);

    // Dois pontos circulares sutis de pino ejetor do molde
    for (const px of [0.16, 0.84]) {
      ctx.fillStyle = "#101216";
      ctx.beginPath();
      ctx.arc(w * px, h * 0.38, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(208, 204, 192, 0.82)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 42px monospace";
    ctx.fillText("SEP", w * 0.50, h * 0.24);
    ctx.font = "bold 64px monospace";
    ctx.fillText(code, w * 0.50, h * 0.50);

    // Símbolos alinhados exatamente acima dos 4 terminais (+, ~, ~, -)
    ctx.font = "bold 62px sans-serif";
    ctx.fillText("+", w * 0.17, h * 0.80);
    ctx.fillText("~", w * 0.39, h * 0.80);
    ctx.fillText("~", w * 0.61, h * 0.80);
    ctx.fillText("−", w * 0.83, h * 0.80);
  });
}

/* -------------------- Serigrafia Frontal do Sensor Ultrassônico HC-SR04 -------------------- */
export function createHcSr04FrontTexture() {
  return cachedTex("hcsr04_front_pcb", 768, 342, (ctx, w, h) => {
    ctx.fillStyle = "#0e4da4";
    ctx.fillRect(0, 0, w, h);

    // 4 furos de montagem metalizados nos cantos
    const pads = [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]];
    for (const [px, py] of pads) {
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(px, py, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#091834";
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // Serigrafia branca clássica: HC-SR04, T, R e Vcc/Trig/Echo/Gnd
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("HC-SR04", w * 0.50, h * 0.43);

    ctx.font = "bold 32px sans-serif";
    ctx.fillText("T", w * 0.08, h * 0.90);
    ctx.fillText("R", w * 0.92, h * 0.90);

    // Rótulos verticais dos 4 pinos inferiores
    const labels = ["Vcc", "Trig", "Echo", "Gnd"];
    labels.forEach((lbl, idx) => {
      const px = w * (0.405 + idx * 0.063);
      ctx.save();
      ctx.translate(px, h * 0.78);
      ctx.rotate(-Math.PI / 2);
      ctx.font = "bold 22px monospace";
      ctx.textAlign = "center";
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    });
  });
}

/* -------------------- Tela Metálica (Malha) dos Transdutores Ultrassônicos HC-SR04 -------------------- */
export function createTransducerMeshTexture() {
  return cachedTex("hcsr04_mesh", 256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 6, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0.0, "#4b5563");
    grad.addColorStop(0.45, "#1f2937");
    grad.addColorStop(1.0, "#0b0f17");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Malha fina metálica cruzada a 45°
    ctx.strokeStyle = "rgba(215, 224, 236, 0.52)";
    ctx.lineWidth = 2;
    const step = 10;
    for (let i = -w; i < w * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, h);
      ctx.lineTo(i + h, 0);
      ctx.stroke();
    }
  });
}

/* -------------------- Etiqueta Lateral do Micro Servo TowerPro SG90 -------------------- */
export function createServoLabelTexture() {
  return cachedTex("servo_sg90_label", 384, 256, (ctx, w, h) => {
    ctx.fillStyle = "#14161b";
    ctx.fillRect(0, 0, w, h);

    // Moldura dourada/creme externa
    ctx.strokeStyle = "#e8df9c";
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Faixa central creme
    ctx.fillStyle = "#efe6a8";
    ctx.fillRect(22, h * 0.36, w - 44, h * 0.36);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#efe6a8";
    ctx.font = "bold 40px serif";
    ctx.fillText("Tower Pro™", w * 0.50, h * 0.21);

    ctx.fillStyle = "#14161b";
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("Micro Servo", w * 0.50, h * 0.48);
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("9g", w * 0.50, h * 0.63);

    ctx.fillStyle = "#efe6a8";
    ctx.font = "bold 36px monospace";
    ctx.fillText("SG90", w * 0.50, h * 0.84);
  });
}

/* -------------------- Tela LCD 16x2 (HD44780 Azul/Branco ou Verde/Preto) -------------------- */
export function createLcd16x2ScreenTexture(variant = "blue", line1 = "PaperDash SPICE", line2 = "LCD 16x2  5.00V") {
  const isGreen = variant === "green";
  const key = `lcd16x2_${variant}_${line1}_${line2}`;
  return cachedTex(key, 512, 128, (ctx, w, h) => {
    // Fundo retroiluminado
    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (isGreen) {
      grad.addColorStop(0, "#a6d437");
      grad.addColorStop(0.5, "#94c42b");
      grad.addColorStop(1, "#7eaa20");
    } else {
      grad.addColorStop(0, "#1d5be0");
      grad.addColorStop(0.5, "#1546c4");
      grad.addColorStop(1, "#10379f");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Grade sutil das 16x2 células 5x8
    const padX = 18, padY = 14;
    const cellW = (w - padX * 2) / 16;
    const cellH = (h - padY * 2 - 8) / 2;
    ctx.fillStyle = isGreen ? "rgba(40, 56, 12, 0.14)" : "rgba(8, 22, 74, 0.24)";
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 16; col++) {
        ctx.fillRect(padX + col * cellW + 2, padY + row * (cellH + 8) + 2, cellW - 4, cellH - 4);
      }
    }

    // Caracteres em cada célula
    ctx.fillStyle = isGreen ? "#19260a" : "#eef6ff";
    ctx.font = "bold 34px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    [line1, line2].forEach((str, row) => {
      const cy = padY + row * (cellH + 8) + cellH / 2 + 2;
      for (let col = 0; col < 16; col++) {
        const ch = str[col] || "";
        if (ch && ch !== " ") ctx.fillText(ch, padX + (col + 0.5) * cellW, cy);
      }
    });
  });
}

/* -------------------- Tela OLED 0.96" I2C Dual-Color (Amarelo + Ciano) -------------------- */
export function createOled096ScreenTexture() {
  return cachedTex("oled_096_screen", 256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#04060a";
    ctx.fillRect(0, 0, w, h);

    // Zona superior amarela (16 linhas virtuais = 32 px)
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 16px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("PAPERDASH  0x3C", 10, 17);
    ctx.fillRect(8, 30, w - 16, 2);

    // Zona principal ciano brilhante (48 linhas virtuais)
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 18px monospace";
    ctx.fillText("V:5.00V  I:42mA", 10, 54);

    // Forma de onda senoidal estilizada
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 10; x <= w - 10; x += 4) {
      const t = (x - 10) / (w - 20);
      const y = 96 + Math.sin(t * Math.PI * 4) * 18;
      if (x === 10) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Moldura sutil da área ativa
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

/* -------------------- Serigrafia da PCB do OLED 0.96" I2C -------------------- */
export function createOled096PcbTexture() {
  return cachedTex("oled_096_pcb", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#12498a";
    ctx.fillRect(0, 0, w, h);

    // Rótulos dos 4 pinos no topo (GND, VCC, SCL, SDA)
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 17px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labels = ["GND", "VCC", "SCL", "SDA"];
    labels.forEach((lbl, i) => {
      const x = w * 0.5 + (i - 1.5) * 24;
      ctx.fillText(lbl, x, 42);
    });
  });
}

/* -------------------- Serigrafia da PCB do Arduino Nano V3 -------------------- */
export function createArduinoNanoPcbTexture() {
  return cachedTex("arduino_nano_pcb_v1", 1024, 430, (ctx, W, H) => {
    const boardW = 43.2, boardD = 18.0, PITCH = 2.54;
    const toX = (mmX) => ((mmX + boardW / 2) / boardW) * W;
    const toY = (mmZ) => ((mmZ + boardD / 2) / boardD) * H;
    const s = W / boardW;

    // Máscara de solda azul-turquesa clássico do Arduino Nano
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#156ca3");
    grad.addColorStop(0.5, "#115c8f");
    grad.addColorStop(1, "#0d4d7a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Borda fina branca de serigrafia
    ctx.strokeStyle = "rgba(241, 245, 249, 0.45)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, W - 16, H - 16);

    // Trilhas sutis sob a máscara
    ctx.strokeStyle = "rgba(125, 211, 252, 0.22)";
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 15; i++) {
      const px = -7 * PITCH + i * PITCH;
      ctx.beginPath();
      ctx.moveTo(toX(px), toY(-7.62));
      ctx.lineTo(toX(px), toY(-4.5));
      ctx.lineTo(toX(px * 0.45), toY(-1.8));
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(toX(px), toY(7.62));
      ctx.lineTo(toX(px), toY(4.5));
      ctx.lineTo(toX(px * 0.45), toY(1.8));
      ctx.stroke();
    }

    // Rótulos dos 15 pinos superiores e 15 inferiores
    const topPins = ["TX1", "RX0", "RST", "GND", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12"];
    const botPins = ["VIN", "GND", "RST", "5V", "A7", "A6", "A5", "A4", "A3", "A2", "A1", "A0", "REF", "3V3", "D13"];

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 15; i++) {
      const px = -7 * PITCH + i * PITCH;
      for (const pz of [-7.62, 7.62]) {
        ctx.fillStyle = "#d4af37";
        ctx.beginPath();
        ctx.arc(toX(px), toY(pz), 0.85 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0b1a2e";
        ctx.beginPath();
        ctx.arc(toX(px), toY(pz), 0.42 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 17px monospace";
      ctx.save();
      ctx.translate(toX(px), toY(-5.45));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(topPins[i], 0, 0);
      ctx.restore();

      ctx.save();
      ctx.translate(toX(px), toY(5.45));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(botPins[i], 0, 0);
      ctx.restore();
    }

    // Marcação central "ARDUINO NANO" e rótulos dos LEDs (TX, RX, PWR, L)
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("NANO", toX(10.8), toY(-2.4));
    ctx.font = "bold 15px monospace";
    ctx.fillText("V3.0", toX(10.8), toY(0.2));

    const ledLbls = ["TX", "RX", "PWR", "L"];
    ledLbls.forEach((lbl, idx) => {
      ctx.font = "bold 13px monospace";
      ctx.fillText(lbl, toX(-9.5), toY(-3.4 + idx * 2.25));
    });
  });
}

/* -------------------- Membrana Frontal do Teclado Matricial 4x4 -------------------- */
export function createKeypad4x4Texture() {
  return cachedTex("keypad_4x4_face_v1", 512, 568, (ctx, w, h) => {
    // Corpo preto fosco da membrana
    ctx.fillStyle = "#161920";
    ctx.fillRect(0, 0, w, h);

    // Moldura externa cinza-azulada sutil
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Grade 4×4 clássica (dígitos em azul, letras/símbolos em vermelho)
    const keys = [
      ["1", "2", "3", "A"],
      ["4", "5", "6", "B"],
      ["7", "8", "9", "C"],
      ["*", "0", "#", "D"]
    ];
    const padX = 34, padY = 44;
    const gap = 16;
    const cellW = (w - padX * 2 - gap * 3) / 4;
    const cellH = (h - padY * 2 - gap * 3) / 4;

    const roundRect = (x, y, rw, rh, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, r);
      ctx.arcTo(x + rw, y + rh, x, y + rh, r);
      ctx.arcTo(x, y + rh, x, y, r);
      ctx.arcTo(x, y, x + rw, y, r);
      ctx.closePath();
    };

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const ch = keys[r][c];
        const isRed = c === 3 || ch === "*" || ch === "#";
        const x = padX + c * (cellW + gap);
        const y = padY + r * (cellH + gap);

        // Borda branca/cinza da tecla
        roundRect(x - 3, y - 3, cellW + 6, cellH + 6, 14);
        ctx.fillStyle = "#e2e8f0";
        ctx.fill();

        // Corpo colorido da tecla com leve gradiente de relevo
        const grad = ctx.createLinearGradient(x, y, x, y + cellH);
        if (isRed) {
          grad.addColorStop(0, "#ef4444");
          grad.addColorStop(1, "#b91c1c");
        } else {
          grad.addColorStop(0, "#2563eb");
          grad.addColorStop(1, "#1e40af");
        }
        roundRect(x, y, cellW, cellH, 11);
        ctx.fillStyle = grad;
        ctx.fill();

        // Caractere branco centralizado
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 54px sans-serif";
        ctx.fillText(ch, x + cellW / 2, y + cellH / 2 + 2);
      }
    }
  });
}

/* -------------------- Marcação O / I na Tecla da Chave Gangorra KCD1 -------------------- */
export function createRockerTopTexture() {
  return cachedTex("rocker_kcd1_oi_v2", 256, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";

    // Símbolo "O" à esquerda (desligado)
    ctx.beginPath();
    ctx.arc(w * 0.24, h * 0.50, 24, 0, Math.PI * 2);
    ctx.stroke();

    // Símbolo "I" à direita (ligado)
    ctx.beginPath();
    ctx.moveTo(w * 0.76, h * 0.50 - 24);
    ctx.lineTo(w * 0.76, h * 0.50 + 24);
    ctx.stroke();
  });
}

/* -------------------- Serigrafia da PCB do Conector USB-C Breakout (6 Pinos) -------------------- */
export function createUsbCBreakoutPcbTexture() {
  return cachedTex("usbc_breakout_pcb_v1", 384, 320, (ctx, w, h) => {
    // Máscara de solda azul-petróleo escuro
    ctx.fillStyle = "#124e78";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(241, 245, 249, 0.45)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Rótulo central
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("USB-C 5V", w * 0.50, h * 0.52);

    // Rótulos dos 6 pinos na borda traseira
    const labels = ["VBUS", "GND", "CC1", "CC2", "D+", "D-"];
    ctx.font = "bold 18px monospace";
    labels.forEach((lbl, i) => {
      const x = w * (0.12 + i * 0.152);
      ctx.fillText(lbl, x, h * 0.76);
    });
  });
}

/* -------------------- Etiqueta Traseira do Motor de Passo 28BYJ-48 -------------------- */
export function createStepperLabelTexture() {
  return cachedTex("stepper_28byj48_label", 256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.42, h * 0.38, 12, w / 2, h / 2, w * 0.52);
    grad.addColorStop(0, "#e2e8f0");
    grad.addColorStop(0.65, "#cbd5e1");
    grad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#1e293b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 26px monospace";
    ctx.fillText("28BYJ-48", w * 0.5, h * 0.36);
    ctx.font = "bold 22px monospace";
    ctx.fillText("5V DC", w * 0.5, h * 0.52);
    ctx.font = "600 16px monospace";
    ctx.fillStyle = "#334155";
    ctx.fillText("STEPPER MOTOR", w * 0.5, h * 0.68);
  });
}

/* -------------------- Serigrafia da PCB do Módulo Joystick KY-023 (HW-504) -------------------- */
export function createJoystickPcbTexture() {
  return cachedTex("joystick_ky023_pcb_v2", 768, 588, (ctx, w, h) => {
    // Mapeamento direto: u = (x + 17) / 34, v = 1 - (z + 13) / 26
    const sx = (mmX) => ((mmX + 17.0) / 34.0) * w;
    const sz = (mmZ) => ((mmZ + 13.0) / 26.0) * h;

    // Máscara de solda preta fosca
    ctx.fillStyle = "#11141a";
    ctx.fillRect(0, 0, w, h);

    // Moldura branca do gimbal + contorno do pad R1 não populado no canto (+X, +Z)
    ctx.strokeStyle = "rgba(241, 245, 249, 0.72)";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx(-5.8), sz(-8.4), sx(11.0) - sx(-5.8), sz(8.4) - sz(-8.4));
    ctx.strokeRect(sx(8.2), sz(9.6), sx(11.2) - sx(8.2), sz(11.4) - sz(9.6));

    // Rótulos dos 5 pinos alinhados exatamente com o passo de 2.54 mm na borda -X
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const labels = ["GND", "+5V", "VRX", "VRY", "SW"];
    ctx.font = "bold 26px monospace";
    labels.forEach((lbl, i) => {
      const mmZ = (i - 2) * 2.54;
      ctx.fillText(lbl, sx(-12.6), sz(mmZ));
    });

    // Rótulo "R1" e "KY023" na lateral direita (+X)
    ctx.textAlign = "center";
    ctx.font = "bold 22px monospace";
    ctx.fillText("R1", sx(9.7), sz(8.4));

    ctx.save();
    ctx.translate(sx(14.8), sz(0));
    ctx.rotate(-Math.PI / 2);
    ctx.font = "bold 28px monospace";
    ctx.fillText("KY023", 0, 0);
    ctx.restore();
  });
}

/* -------------------- Blindagem RF Metálica do ESP-WROOM-32 -------------------- */
export function createEsp32ShieldTexture() {
  return cachedTex("esp32_wroom_shield_v2", 512, 448, (ctx, w, h) => {
    // Superfície de níquel-prata escovado suave
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#e5e7eb");
    grad.addColorStop(0.45, "#d1d5db");
    grad.addColorStop(1, "#b8bec8");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Linhas sutis de acabamento escovado
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    for (let y = 4; y < h; y += 5) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Vinco suave de borda estampada
    ctx.strokeStyle = "rgba(51, 65, 85, 0.25)";
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Gravação a laser cinza-escura
    ctx.fillStyle = "#3b4351";
    ctx.strokeStyle = "#3b4351";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    // Título principal
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("ESP-WROOM-32", 42, 74);

    // Linha de badges: WiFi, CE, BT, FCC
    ctx.lineWidth = 2.5;
    ctx.strokeRect(42, 114, 72, 34);
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("Wi-Fi", 51, 132);

    ctx.font = "bold 28px sans-serif";
    ctx.fillText("CE", 132, 132);

    // Ícone Bluetooth simplificado
    ctx.beginPath();
    ctx.arc(204, 131, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 17px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("BT", 204, 132);

    ctx.textAlign = "left";
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("FCC", 386, 134);

    // Códigos regulatórios
    ctx.font = "600 17px monospace";
    ctx.fillStyle = "#475569";
    ctx.fillText("FCC ID: 2AC7Z-ESPWROOM32", 42, 196);
    ctx.fillText("IC: 21098-ESPWROOM32", 42, 226);
    ctx.fillText("CMIIT ID: 2016DP2467", 42, 256);

    ctx.font = "bold 20px monospace";
    ctx.fillStyle = "#3b4351";
    ctx.fillText("XX0H32", 42, 344);

    // Marcação circular de pino 1 no canto inferior esquerdo
    ctx.beginPath();
    ctx.arc(52, 392, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#1e293b";
    ctx.fill();

    // Código DataMatrix / QR gravado a laser no canto inferior direito
    const qx = 324, qy = 248, qSize = 144, cells = 12;
    const cell = qSize / cells;
    ctx.strokeStyle = "#3b4351";
    ctx.lineWidth = 3;
    ctx.strokeRect(qx - 4, qy - 4, qSize + 8, qSize + 8);
    ctx.fillStyle = "#3b4351";
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const isBorder = r === 0 || c === 0 || (r === cells - 1 && c % 2 === 0) || (c === cells - 1 && r % 2 === 0);
        const hash = ((r * 37 + c * 17 + r * c * 13) % 7);
        if (isBorder || hash < 3) {
          ctx.fillRect(qx + c * cell + 0.6, qy + r * cell + 0.6, cell - 1.2, cell - 1.2);
        }
      }
    }
  });
}

/* -------------------- Sub-PCB do Módulo ESP-WROOM-32 (Antena Meandro) -------------------- */
export function createEsp32ModulePcbTexture() {
  return cachedTex("esp32_wroom_subpcb_v1", 512, 360, (ctx, w, h) => {
    // Máscara preta fosca do módulo
    ctx.fillStyle = "#14171f";
    ctx.fillRect(0, 0, w, h);

    // Zona da antena (-X = esquerda, ~7 mm de 25.5 mm ≈ 27.5% da largura)
    const antEnd = w * 0.27;
    ctx.fillStyle = "#181c26";
    ctx.fillRect(0, 0, antEnd, h);

    // Trilha de antena PCB em meandro sutil sob a máscara preta (cobre escuro)
    ctx.strokeStyle = "rgba(92, 84, 68, 0.55)";
    ctx.lineWidth = 10;
    ctx.lineCap = "square";
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(antEnd - 8, h * 0.78);
    ctx.lineTo(antEnd - 8, h * 0.16);
    ctx.lineTo(antEnd * 0.72, h * 0.16);
    ctx.lineTo(antEnd * 0.72, h * 0.66);
    ctx.lineTo(antEnd * 0.46, h * 0.66);
    ctx.lineTo(antEnd * 0.46, h * 0.16);
    ctx.lineTo(antEnd * 0.20, h * 0.16);
    ctx.lineTo(antEnd * 0.20, h * 0.76);
    ctx.stroke();

    // Linha divisória sutil entre área da antena e blindagem
    ctx.strokeStyle = "rgba(226, 232, 240, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(antEnd + 2, 10);
    ctx.lineTo(antEnd + 2, h - 10);
    ctx.stroke();
  });
}

/* -------------------- Serigrafia da PCB do DOIT ESP32 DevKit V1 (30 Pinos) -------------------- */
export function createEsp32DevKitPcbTexture() {
  return cachedTex("esp32_devkit_v1_pcb_v1", 1024, 560, (ctx, w, h) => {
    // Mapeamento direto: boardW = 51.8 (-25.9..+25.9), boardD = 28.2 (-14.1..+14.1)
    const sx = (mmX) => ((mmX + 25.9) / 51.8) * w;
    const sz = (mmZ) => ((mmZ + 14.1) / 28.2) * h;

    // Máscara de solda preta fosca clássica do DOIT ESP32 DevKit V1
    ctx.fillStyle = "#12161e";
    ctx.fillRect(0, 0, w, h);

    // Planos de cobre sutis sob a máscara preta
    ctx.fillStyle = "rgba(32, 39, 52, 0.45)";
    ctx.fillRect(sx(-24.8), sz(-10.2), sx(24.5) - sx(-24.8), sz(10.2) - sz(-10.2));

    // Trilhas discretas sob a máscara
    ctx.strokeStyle = "rgba(44, 54, 72, 0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const lx = -1.5 + i * 1.4;
      ctx.moveTo(sx(lx), sz(-9.2));
      ctx.lineTo(sx(lx + 2.2), sz(-5.5));
      ctx.moveTo(sx(lx), sz(9.2));
      ctx.lineTo(sx(lx + 2.2), sz(5.5));
    }
    ctx.stroke();

    // Molduras finas de serigrafia branca (contornos de módulos e CIs)
    ctx.strokeStyle = "rgba(241, 245, 249, 0.80)";
    ctx.lineWidth = 2.2;
    // Moldura do ESP-WROOM-32
    ctx.strokeRect(sx(-25.6), sz(-9.3), sx(-0.1) - sx(-25.6), sz(9.3) - sz(-9.3));
    // Moldura do AMS1117
    ctx.strokeRect(sx(5.6), sz(-7.0), sx(12.8) - sx(5.6), sz(-2.2) - sz(-7.0));
    // Moldura do capacitor de tântalo
    ctx.strokeRect(sx(1.1), sz(-6.7), sx(5.3) - sx(1.1), sz(-3.3) - sz(-6.7));
    // Moldura do CP2102
    ctx.strokeRect(sx(8.3), sz(1.7), sx(14.1) - sx(8.3), sz(7.5) - sz(1.7));
    // Molduras dos botões EN e BOOT
    ctx.strokeRect(sx(19.6), sz(-9.4), sx(23.8) - sx(19.6), sz(-4.6) - sz(-9.4));
    ctx.strokeRect(sx(19.6), sz(4.6), sx(23.8) - sx(19.6), sz(9.4) - sz(4.6));

    // Rótulos dos 15 pinos da fileira -Z (esquerda -> direita: EN..VIN)
    const labelsNegZ = ["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"];
    // Rótulos dos 15 pinos da fileira +Z (esquerda -> direita: D23..3V3)
    const labelsPosZ = ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"];

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 17px monospace";
    ctx.textBaseline = "middle";

    for (let i = 0; i < 15; i++) {
      const px = (i - 7) * 2.54;

      // Fileira -Z (texto logo abaixo dos pads, apontando para o interior da placa)
      ctx.save();
      ctx.translate(sx(px), sz(-11.35));
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "right";
      ctx.fillText(labelsNegZ[i], 0, 0);
      ctx.restore();

      // Fileira +Z (texto logo acima dos pads, apontando para o interior da placa)
      ctx.save();
      ctx.translate(sx(px), sz(11.35));
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "left";
      ctx.fillText(labelsPosZ[i], 0, 0);
      ctx.restore();
    }

    // Rótulos EN, BOOT e U2
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";

    // "EN" ao lado do botão -Z
    ctx.save();
    ctx.translate(sx(18.0), sz(-7.0));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("EN", 0, 0);
    ctx.restore();

    // "BOOT" ao lado do botão +Z
    ctx.save();
    ctx.translate(sx(18.0), sz(7.0));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("BOOT", 0, 0);
    ctx.restore();

    // "U2" ao lado do CP2102
    ctx.font = "bold 18px monospace";
    ctx.fillText("U2", sx(6.6), sz(4.6));
  });
}

/* -------------------- Serigrafia da PCB do Sensor PIR HC-SR501 (Topo e Base) -------------------- */
export function createPirHCSR501TopTexture() {
  return cachedTex("pir_hcsr501_top_v1", 512, 384, (ctx, w, h) => {
    const sx = (mmX) => ((mmX + 16.0) / 32.0) * w;
    const sz = (mmZ) => ((mmZ + 12.0) / 24.0) * h;

    ctx.fillStyle = "#168a48";
    ctx.fillRect(0, 0, w, h);

    // Moldura branca sutil nas bordas livres fora da cúpula Fresnel
    ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Pads prateados de passagem dos 4 capacitores e header nas pontas
    ctx.fillStyle = "#cbd5e1";
    const dots = [
      [-13.0, -8.6], [13.0, -8.6], [12.6, 8.4], [-12.6, 7.6],
      [-2.54, -9.2], [0, -9.2], [2.54, -9.2]
    ];
    for (const [dx, dz] of dots) {
      ctx.beginPath();
      ctx.arc(sx(dx), sz(dz), 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function createPirHCSR501BottomTexture() {
  return cachedTex("pir_hcsr501_bot_v1", 768, 576, (ctx, w, h) => {
    // Mapeamento bottomTex de buildDrilledPcb: X=-16..+16 -> 0..w, Z=+12..-12 -> 0..h
    const sx = (mmX) => ((mmX + 16.0) / 32.0) * w;
    const sz = (mmZ) => ((12.0 - mmZ) / 24.0) * h;

    // Máscara verde clássica HC-SR501
    ctx.fillStyle = "#158445";
    ctx.fillRect(0, 0, w, h);

    // Planos de cobre / trilhas mais claras sob a máscara
    ctx.fillStyle = "rgba(44, 188, 102, 0.28)";
    ctx.fillRect(sx(-15.0), sz(11.0), sx(15.0) - sx(-15.0), sz(-11.0) - sz(11.0));
    ctx.strokeStyle = "rgba(64, 214, 124, 0.42)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx(-8.5), sz(4.5));
    ctx.lineTo(sx(-2.2), sz(5.5));
    ctx.lineTo(sx(5.0), sz(5.5));
    ctx.moveTo(sx(-8.5), sz(-5.0));
    ctx.lineTo(sx(0), sz(-8.0));
    ctx.lineTo(sx(7.5), sz(-5.8));
    ctx.stroke();

    // Serigrafia branca nítida: contornos de componentes
    ctx.strokeStyle = "rgba(248, 250, 252, 0.88)";
    ctx.lineWidth = 3;
    // Círculos dos 4 capacitores eletrolíticos
    for (const [cx, cz] of [[-13.0, -8.6], [13.0, -8.6], [12.6, 8.4], [-8.4, 8.4]]) {
      ctx.beginPath();
      ctx.arc(sx(cx), sz(cz), (2.5 / 32.0) * w, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Moldura do CI BISS0001
    ctx.strokeRect(sx(-10.8), sz(4.8), sx(-6.2) - sx(-10.8), sz(-5.8) - sz(4.8));
    // Molduras dos 2 trimpots
    ctx.strokeRect(sx(-5.3), sz(11.4), sx(0.9) - sx(-5.3), sz(5.4) - sz(11.4));
    ctx.strokeRect(sx(1.9), sz(11.4), sx(8.1) - sx(1.9), sz(5.4) - sz(11.4));
    // Moldura do regulador 7133-1
    ctx.strokeRect(sx(5.1), sz(-4.2), sx(9.9) - sx(5.1), sz(-7.4) - sz(-4.2));
    // Moldura do jumper H/L
    ctx.strokeRect(sx(-14.2), sz(11.2), sx(-11.0) - sx(-14.2), sz(4.0) - sz(11.2));
    // Moldura do header 3 pinos
    ctx.strokeRect(sx(-4.2), sz(-7.8), sx(4.2) - sx(-4.2), sz(-10.6) - sz(-7.8));

    // Rótulos VCC, OUT, GND, H, L e HC-SR501
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("VCC", sx(-2.54), sz(-6.6));
    ctx.fillText("OUT", sx(0), sz(-6.6));
    ctx.fillText("GND", sx(2.54), sz(-6.6));
    ctx.fillText("H", sx(-14.8), sz(10.0));
    ctx.fillText("L", sx(-14.8), sz(5.2));
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("HC-SR501", sx(1.6), sz(-0.6));
  });
}

/* -------------------- Serigrafia da PCB do Módulo Carregador TP4056 USB-C -------------------- */
export function createTp4056PcbTexture() {
  return cachedTex("tp4056_usbc_pcb_v2", 1024, 670, (ctx, w, h) => {
    // Mapeamento direto: u = (x + 13) / 26 (esq = -X USB-C, dir = +X B+/B-),
    // v = 1 - (z + 8.5) / 17 → canvas Y=0 é -Z (OUT+/LEDs), Y=h é +Z (OUT-/4056)
    const sx = (mmX) => ((mmX + 13.0) / 26.0) * w;
    const sz = (mmZ) => ((mmZ + 8.5) / 17.0) * h;

    // Máscara de solda azul-petróleo clássica do módulo 03962A / TP4056 USB-C
    ctx.fillStyle = "#0e588a";
    ctx.fillRect(0, 0, w, h);

    // Ilhas sutis de cobre sob a máscara (ground plane / trilhas de potência)
    ctx.fillStyle = "rgba(38, 128, 186, 0.28)";
    ctx.fillRect(sx(-12.6), sz(-8.1), sx(-7.0) - sx(-12.6), sz(8.1) - sz(-8.1));
    ctx.fillRect(sx(-5.2), sz(-3.8), sx(3.2) - sx(-5.2), sz(4.8) - sz(-3.8));
    ctx.fillRect(sx(4.4), sz(-7.8), sx(11.6) - sx(4.4), sz(7.8) - sz(-7.8));

    // Trilhas finas visíveis sob a máscara
    ctx.strokeStyle = "rgba(56, 152, 212, 0.38)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx(-11.2), sz(-6.7));
    ctx.lineTo(sx(-6.0), sz(-6.7));
    ctx.lineTo(sx(-4.2), sz(-4.6));
    ctx.moveTo(sx(-1.8), sz(0.5));
    ctx.lineTo(sx(2.4), sz(-1.6));
    ctx.lineTo(sx(6.2), sz(-4.8));
    ctx.moveTo(sx(2.4), sz(-1.6));
    ctx.lineTo(sx(6.2), sz(2.4));
    ctx.lineTo(sx(10.2), sz(2.2));
    ctx.stroke();

    // Contornos brancos dos 2 LEDs SMD na borda -Z
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx(-5.5), sz(-7.9), sx(-2.9) - sx(-5.5), sz(-5.9) - sz(-7.9));
    ctx.strokeRect(sx(-2.5), sz(-7.9), sx(0.1) - sx(-2.5), sz(-5.9) - sz(-7.9));

    // Serigrafia branca fiel às fotos reais
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Marcadores "+" e "-" na borda USB-C (-X)
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("+", sx(-8.6), sz(-5.2));
    ctx.fillText("-", sx(-8.6), sz(6.6));

    // "M" no canto superior direito (+X, -Z)
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("M", sx(12.0), sz(-7.6));

    // Rótulos de saída/bateria no lado +X
    ctx.font = "bold 32px sans-serif";
    ctx.fillText("OUT+", sx(6.6), sz(-7.4));
    ctx.fillText("B+",   sx(8.2), sz(-2.3));
    ctx.fillText("B-",   sx(8.2), sz(2.3));
    ctx.fillText("OUT-", sx(6.6), sz(7.4));

    // Código "4056" na lateral +Z
    ctx.font = "bold 30px monospace";
    ctx.fillText("4056", sx(2.2), sz(7.5));

    // Designadores SMD (R1..R8, C1..C4, U1..U3)
    ctx.font = "bold 21px monospace";
    ctx.fillText("R8", sx(-8.4), sz(-5.5));
    ctx.fillText("R2", sx(-4.8), sz(-3.2));
    ctx.fillText("R1", sx(-1.2), sz(-3.2));
    ctx.fillText("R5", sx(3.2),  sz(-5.4));
    ctx.fillText("U1", sx(0.8),  sz(-0.5));
    ctx.fillText("C1", sx(2.2),  sz(-3.0));
    ctx.fillText("C2", sx(4.0),  sz(-3.0));
    ctx.fillText("U2", sx(4.4),  sz(-4.8));
    ctx.fillText("U3", sx(4.4),  sz(1.0));
    ctx.fillText("R6", sx(3.6),  sz(5.6));
    ctx.fillText("R3", sx(-2.2), sz(7.7));
    ctx.fillText("C4", sx(0.8),  sz(5.1));
    ctx.fillText("C3", sx(-5.6), sz(3.2));
    ctx.fillText("R4", sx(-5.6), sz(6.0));
  });
}

/* -------------------- Envoltório da Célula Li-Ion 18650 (3.7V 2600mAh) -------------------- */
export function createBattery18650Texture() {
  return cachedTex("bat_18650_wrap_v1", 512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#1d4ed8");
    grad.addColorStop(0.5, "#2563eb");
    grad.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Faixa branca lateral técnica
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(0, h * 0.34, w, h * 0.32);

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("INR 18650  3.7V", w * 0.5, h * 0.44);
    ctx.font = "bold 26px monospace";
    ctx.fillText("2600 mAh  Li-Ion", w * 0.5, h * 0.60);
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("+", w * 0.10, h * 0.50);
    ctx.fillText("−", w * 0.90, h * 0.50);
  });
}

/* -------------------- Etiqueta Central do Cooler 40x40mm -------------------- */
export function createCoolerHubTexture() {
  return cachedTex("cooler_40mm_hub_v1", 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#14171f";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 34px sans-serif";
    ctx.fillText("4010", w / 2, h * 0.38);
    ctx.font = "bold 24px monospace";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText("DC 12V", w / 2, h * 0.58);
    ctx.font = "600 18px monospace";
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("BRUSHLESS", w / 2, h * 0.74);
  });
}

/* -------------------- Placa Metálica Estampada da Chave MTS-102 -------------------- */
export function createMts102PlateTexture() {
  return cachedTex("mts102_plate_v1", 512, 300, (ctx, w, h) => {
    // Aço niquelado escovado com leve gradiente metálico
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#d8dee6");
    grad.addColorStop(0.35, "#e6ebf0");
    grad.addColorStop(0.7, "#c6ced8");
    grad.addColorStop(1, "#d5dce4");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Micro-riscos horizontais de aço estampado
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    for (let y = 4; y < h; y += 7) {
      ctx.fillRect(0, y, w, 1.5);
    }
    ctx.fillStyle = "rgba(71, 85, 105, 0.08)";
    for (let y = 8; y < h; y += 11) {
      ctx.fillRect(0, y, w, 1);
    }

    // Borda sutil de dobra/estampagem
    ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Gravação em baixo-relevo "6A 125VAC" / "3A 250VAC"
    const drawStamped = (text, y) => {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 62px 'Arial Narrow', Arial, sans-serif";
      // Realce inferior claro (reflexo da borda do sulco)
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.fillText(text, w / 2 + 2, y + 3);
      // Sombra interna do baixo-relevo
      ctx.fillStyle = "rgba(51, 65, 85, 0.78)";
      ctx.fillText(text, w / 2, y);
    };

    drawStamped("6A 125VAC", h * 0.36);
    drawStamped("3A 250VAC", h * 0.68);
  });
}

/* -------------------- Tampa Traseira Estampada do Potenciômetro WH148 -------------------- */
export function createWh148BackTexture(value = "B10K") {
  const code = String(value || "B10K").trim().toUpperCase().slice(0, 10);
  return cachedTex(`wh148_back_v1_${code}`, 384, 384, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2;
    // Latão/aço zincado bicromatizado dourado com leve brilho radial
    const grad = ctx.createRadialGradient(cx * 0.78, cy * 0.72, 18, cx, cy, w * 0.58);
    grad.addColorStop(0, "#e5d393");
    grad.addColorStop(0.55, "#cbb268");
    grad.addColorStop(1, "#a68c44");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Leve textura circular de estampagem do copo metálico
    ctx.strokeStyle = "rgba(255, 250, 220, 0.14)";
    ctx.lineWidth = 2;
    for (let r = 36; r < w * 0.48; r += 18) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Marcação estampada em baixo-relevo (ex: "W.L" / "B10K")
    const drawStamped = (text, y, fontSize) => {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `bold ${fontSize}px 'Arial Narrow', Arial, sans-serif`;
      ctx.fillStyle = "rgba(255, 248, 210, 0.55)";
      ctx.fillText(text, cx + 2, y + 3);
      ctx.fillStyle = "rgba(82, 66, 24, 0.72)";
      ctx.fillText(text, cx, y);
    };

    drawStamped(code, cy - 22, 64);
    drawStamped("WH148", cy + 44, 42);
  });
}
