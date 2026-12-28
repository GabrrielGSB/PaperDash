// Biblioteca de aparências: cor, brilho e texturas desenhadas por conta própria (sem arquivos de imagem).
// A textura é projetada pelos três eixos da peça, então serve em qualquer forma.
import * as THREE from "../../../../vendor/three/three.module.js";

// [nome, grupo, cor, metal, aspereza, extras]. size: mm de uma repetição; bump: relevo
export const LOOKS = {
  plastico: ["Plástico brilhante", "Plásticos", "#6366f1", 0, 0.25, { clearcoat: 0.6 }],
  fosco: ["Plástico fosco", "Plásticos", "#64748b", 0, 0.75],
  impresso: ["Impresso em 3D", "Plásticos", "#818cf8", 0, 0.5, { texture: "camadas", size: 1.6, bump: 0.35 }],
  borracha: ["Borracha", "Plásticos", "#1f2937", 0, 0.95, { texture: "grao", size: 6, bump: 0.2 }],
  aluminio: ["Alumínio escovado", "Metais", "#d5dbe3", 1, 0.38, { texture: "escovado", size: 30, bump: 0.05 }],
  aco: ["Aço usinado", "Metais", "#9aa5b1", 1, 0.32, { texture: "escovado", size: 18, bump: 0.08 }],
  cromo: ["Cromado", "Metais", "#eef2f7", 1, 0.05],
  ouro: ["Ouro", "Metais", "#f2c14e", 1, 0.18],
  cobre: ["Cobre", "Metais", "#d9835f", 1, 0.25],
  latao: ["Latão", "Metais", "#d8b04a", 1, 0.28],
  fundido: ["Ferro fundido", "Metais", "#6b7280", 0.8, 0.7, { texture: "grao", size: 10, bump: 0.6 }],
  recartilhado: ["Recartilhado", "Metais", "#aab4c0", 1, 0.35, { texture: "recartilha", size: 6, bump: 0.9 }],
  xadrez: ["Chapa xadrez", "Metais", "#aeb7c2", 1, 0.4, { texture: "xadrez", size: 24, bump: 1 }],
  pintura: ["Pintura automotiva", "Pinturas", "#b91c1c", 0.45, 0.35, { clearcoat: 1, clearcoatRoughness: 0.04 }],
  eletrostatica: ["Pintura eletrostática", "Pinturas", "#334155", 0, 0.6, { texture: "grao", size: 5, bump: 0.25 }],
  pinus: ["Pinus", "Madeiras", "#e0b887", 0, 0.65, { texture: "madeira", dark: "#b98550", size: 60, bump: 0.15 }],
  nogueira: ["Nogueira", "Madeiras", "#8a5a3b", 0, 0.5, { texture: "madeira", dark: "#4b2e1e", size: 60, bump: 0.15, clearcoat: 0.25 }],
  mdf: ["MDF", "Madeiras", "#b08968", 0, 0.85, { texture: "grao", size: 14, bump: 0.08 }],
  vidro: ["Vidro", "Transparentes", "#e8fbff", 0, 0.02, { glass: 1, ior: 1.5 }],
  fosca: ["Vidro jateado", "Transparentes", "#eefcff", 0, 0.45, { glass: 1, ior: 1.5 }],
  acrilico: ["Acrílico colorido", "Transparentes", "#38bdf8", 0, 0.05, { glass: 0.85, ior: 1.49 }],
  carbono: ["Fibra de carbono", "Compostos e pedras", "#3a3f47", 0.3, 0.4, { texture: "trama", dark: "#101215", size: 8, bump: 0.25, clearcoat: 1 }],
  concreto: ["Concreto", "Compostos e pedras", "#b6b8ba", 0, 0.95, { texture: "manchas", dark: "#8d9092", size: 60, bump: 0.35 }],
  marmore: ["Mármore", "Compostos e pedras", "#f4f4f2", 0, 0.15, { texture: "veios", dark: "#7b828c", size: 45, clearcoat: 0.5 }],
  granito: ["Granito", "Compostos e pedras", "#9b9ca0", 0, 0.25, { texture: "pintas", dark: "#33363b", size: 30, clearcoat: 0.4 }],
  ceramica: ["Cerâmica", "Compostos e pedras", "#f8fafc", 0, 0.12, { clearcoat: 1 }],
  tecido: ["Tecido", "Tecidos e couro", "#4b6cb7", 0, 0.95, { texture: "tecido", dark: "#2d4373", size: 5, bump: 0.7 }],
  couro: ["Couro", "Tecidos e couro", "#6b3f25", 0, 0.6, { texture: "couro", dark: "#43261a", size: 14, bump: 0.8 }],
};
// Aparência de cada material, para o render de quem não escolheu nenhuma
export const DEFAULTS = { pla: "impresso", abs: "fosco", petg: "impresso", nylon: "fosco", resina: "plastico", acrilico: "acrilico", borracha: "borracha", madeira: "pinus", mdf: "mdf", vidro: "vidro", aluminio: "aluminio", titanio: "aco", aco: "aco", inox: "cromo", latao: "latao", cobre: "cobre", outro: "fosco" };
export const TEXTURES = { "": "Lisa", camadas: "Camadas de impressão", grao: "Granulada", escovado: "Escovada", recartilha: "Recartilha", xadrez: "Chapa xadrez", madeira: "Madeira", trama: "Trama de carbono", manchas: "Manchas", veios: "Veios", pintas: "Pintas", tecido: "Tecido", couro: "Couro", quadros: "Quadriculada" };

/* ---------------- texturas ---------------- */
const SIZE = 256, wrap = (v, n) => ((v % n) + n) % n;
// Ruído que se repete a cada `cells` células
const noise = (seed, cells) => {
  const table = new Float32Array(cells * cells);
  let s = seed * 7919 + 17;
  for (let i = 0; i < table.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; table[i] = ((s >>> 8) & 0xffff) / 0xffff; }
  return (u, v) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), f = (t) => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j);
    const at = (p, q) => table[wrap(q, cells) * cells + wrap(p, cells)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
};
const layers = (seed, cells, count) => { const list = Array.from({ length: count }, (_, i) => noise(seed + i, cells * 2 ** i)); return (u, v) => list.reduce((s, n, i) => s + n(u, v) / 2 ** (i + 1), 0) / (1 - 0.5 ** count); };
const TAU = Math.PI * 2, smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Cada desenho devolve [quanto da cor escura, altura], de 0 a 1
const DRAW = {
  camadas: () => (u, v) => { const h = Math.abs(Math.sin(v * Math.PI * 4)); return [(1 - h) * 0.25, h]; },
  grao: () => { const n = layers(3, 24, 3); return (u, v) => { const h = n(u, v); return [(1 - h) * 0.25, h]; }; },
  escovado: () => { const a = noise(5, 128), b = noise(9, 64); return (u, v) => { const h = a(u * 0.05 + 0.3, v) * 0.6 + b(u * 0.1, v) * 0.4; return [h * 0.28, h]; }; },
  recartilha: () => (u, v) => { const h = Math.min(Math.abs(Math.sin((u + v) * Math.PI * 4)), Math.abs(Math.sin((u - v) * Math.PI * 4))); return [(1 - h) * 0.35, h]; },
  xadrez: () => (u, v) => { let h = 0; for (const [cx, cy, a] of [[0.25, 0.25, 1], [0.75, 0.75, 1], [0.75, 0.25, -1], [0.25, 0.75, -1]]) { const x = u - cx, y = v - cy, p = (x + a * y) * 0.7071, q = (x - a * y) * 0.7071; h = Math.max(h, 1 - smooth(0.6, 1, Math.hypot(p / 0.2, q / 0.055))); } return [(1 - h) * 0.12, h]; },
  madeira: () => { const a = layers(11, 4, 3), b = noise(13, 128); return (u, v) => { const ring = v * 7 + a(u, v) * 1.6, r = ring - Math.floor(ring), g = b(u * 0.08, v), d = smooth(0.2, 0.95, r) * (1 - smooth(0.95, 1, r)) * 0.75 + g * 0.3; return [Math.min(1, d), 1 - d * 0.6]; }; },
  trama: () => (u, v) => { const x = u * 4, y = v * 4, over = wrap(Math.floor(x) + Math.floor(y), 4) < 2, t = over ? x - Math.floor(x) : y - Math.floor(y), fine = Math.abs(Math.sin((over ? x : y) * TAU * 3)), h = Math.sin(t * Math.PI); return [over ? 0.15 + (1 - h) * 0.4 : 0.75 + (1 - h) * 0.25, h * 0.85 + fine * 0.15]; },
  manchas: () => { const a = layers(21, 5, 4), b = noise(23, 90); return (u, v) => { const hole = smooth(0.86, 0.95, b(u, v)); return [Math.min(1, a(u, v) * 0.7 + hole * 0.6), 1 - hole - a(u, v) * 0.2]; }; },
  veios: () => { const a = layers(31, 3, 5); return (u, v) => { const t = Math.abs(Math.sin((u + v) * TAU + a(u, v) * 9)); return [(1 - smooth(0, 0.22, t)) * 0.75 + a(v, u) * 0.12, 1]; }; },
  pintas: () => { const a = noise(41, 70), b = noise(43, 50); return (u, v) => { const d = smooth(0.62, 0.7, a(u, v)), l = smooth(0.7, 0.78, b(u, v)); return [Math.max(0, 0.35 + d * 0.65 - l * 0.35), 1]; }; },
  tecido: () => (u, v) => { const x = u * 4, y = v * 4, over = (Math.floor(x) + Math.floor(y)) % 2 === 0, h = over ? Math.sin((y - Math.floor(y)) * Math.PI) : Math.sin((x - Math.floor(x)) * Math.PI); return [(over ? 0.15 : 0.45) + (1 - h) * 0.45, h]; },
  // Células irregulares: a distância até a borda entre os dois centros mais próximos
  couro: () => { const n = 9, a = noise(51, n), b = noise(53, n); return (u, v) => { let d1 = 9, d2 = 9; const x = u * n, y = v * n; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const p = Math.floor(x) + i, q = Math.floor(y) + j, d = Math.hypot(p + a(p / n, q / n) - x, q + b(p / n, q / n) - y); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } const h = smooth(0, 0.28, d2 - d1); return [(1 - h) * 0.8, h]; }; },
  quadros: () => (u, v) => [(Math.floor(u * 2) + Math.floor(v * 2)) % 2 ? 1 : 0, 1],
};
const cache = new Map();
const white = new THREE.Color(0xffffff);
// RGB: quanto multiplica a cor da peça; A: altura do relevo
export function drawnTexture(kind, color, dark) {
  const key = `${kind}|${color}|${dark || ""}`;
  if (cache.has(key)) return cache.get(key);
  const draw = DRAW[kind](), data = new Uint8Array(SIZE * SIZE * 4), base = new THREE.Color(color);
  // Tudo em cor linear, dividido pela cor da peça: pintar a peça de outra cor muda a textura junto
  const low = dark ? new THREE.Color(...["r", "g", "b"].map((c) => Math.min(1, new THREE.Color(dark)[c] / Math.max(0.02, base[c])))) : new THREE.Color(0.25, 0.25, 0.25), mix = new THREE.Color();
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const [d, h] = draw((i + 0.5) / SIZE, (j + 0.5) / SIZE);
    mix.copy(white).lerp(low, Math.max(0, Math.min(1, d))).convertLinearToSRGB();
    data.set([mix.r * 255, mix.g * 255, mix.b * 255, Math.max(0, Math.min(1, h)) * 255], (j * SIZE + i) * 4);
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, colorSpace: THREE.SRGBColorSpace, needsUpdate: true });
  cache.set(key, t);
  if (cache.size > 60) { const [old, tex] = cache.entries().next().value; cache.delete(old); tex.dispose(); }
  return t;
}
const pictures = new Map();
export function imageTexture(src, onLoad) {
  if (pictures.has(src)) return pictures.get(src);
  const t = new THREE.TextureLoader().load(src, () => onLoad?.());
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  pictures.set(src, t);
  return t;
}

/* ---------------- material ---------------- */
// `look`: { color, metal, rough, clearcoat, glass, ior, texture, dark, size, turn, bump, image }
export function materialFor(look, { env, onLoad, fine } = {}) {
  // No estúdio a claridade já vem das luzes da cena: o ambiente entra quase só nos reflexos
  const m = new THREE.MeshPhysicalMaterial({ color: look.color, metalness: look.metal ?? 0, roughness: look.rough ?? 0.5, clearcoat: look.clearcoat || 0, clearcoatRoughness: look.clearcoatRoughness ?? 0.1, ior: look.ior || 1.5, envMap: env || null, envMapIntensity: fine ? 1 : look.metal > 0.5 ? 0.8 : 0.3 });
  m.envMapRotation.copy(ENV_TURN);
  if (look.glass) {
    // No estúdio, translúcido comum; no render, vidro de verdade, com refração
    if (fine) Object.assign(m, { transmission: look.glass, thickness: 4, attenuationColor: new THREE.Color(look.color), attenuationDistance: 25 });
    else Object.assign(m, { transparent: true, opacity: 1 - look.glass * 0.65 });
    m.userData.glass = look.glass;
  }
  const map = look.image ? imageTexture(look.image, onLoad) : look.texture && DRAW[look.texture] ? drawnTexture(look.texture, look.base || look.color, look.dark) : null;
  if (!map) return m;
  const uniforms = { triMap: { value: map }, triSize: { value: 1 / Math.max(0.05, look.size || 20) }, triTurn: { value: new THREE.Vector2(Math.cos(((look.turn || 0) * Math.PI) / 180), Math.sin(((look.turn || 0) * Math.PI) / 180)) }, triBump: { value: look.image ? 0 : (look.bump || 0) * Math.min(1.5, (look.size || 20) / 14) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vTriP; varying vec3 vTriN;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvTriP = position; vTriN = normal;")}`;
    shader.fragmentShader = `varying vec3 vTriP; varying vec3 vTriN; uniform sampler2D triMap; uniform float triSize; uniform vec2 triTurn; uniform float triBump;
      vec4 triSample(vec3 at) {
        vec3 w = pow(abs(normalize(vTriN)), vec3(8.0)); w /= w.x + w.y + w.z;
        vec3 p = at * triSize; mat2 r = mat2(triTurn.x, triTurn.y, -triTurn.y, triTurn.x);
        return texture2D(triMap, r * p.yz) * w.x + texture2D(triMap, r * p.xz) * w.y + texture2D(triMap, r * p.xy) * w.z;
      }
      vec3 triNormal(vec3 pos, vec3 n, float h, float face) {
        // A altura é lida de novo um pixel ao lado: a diferença entre pixels prontos sairia em blocos
        float hx = triSample(vTriP + dFdx(vTriP)).a * triBump - h, hy = triSample(vTriP + dFdy(vTriP)).a * triBump - h;
        vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * face;
        vec3 g = sign(det) * (hx * r1 + hy * r2); return normalize(abs(det) * n - g);
      }\n${shader.fragmentShader.replace("#include <map_fragment>", "vec4 triColor = triSample(vTriP); diffuseColor.rgb *= triColor.rgb;")
    .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (triBump > 0.0) normal = triNormal(-vViewPosition, normal, triColor.a * triBump, faceDirection);")}`;
  };
  m.customProgramCacheKey = () => "triplanar";
  return m;
}

/* ---------------- ambiente ---------------- */
// Cada ambiente é uma sala de luzes desenhada, que ilumina e aparece nos reflexos
export const ENVIRONMENTS = {
  estudio: { name: "Estúdio", top: "#ffffff", side: "#c9d0db", ground: "#8a93a1", lights: [[[0, 6, 9], [9, 0.2, 5], 9], [[-10, 0, 4], [0.2, 9, 6], 5], [[10, -3, 3], [0.2, 7, 4], 3]], sun: [0.45, -0.6, 0.9], power: 2.4 },
  suave: { name: "Luz suave", top: "#ffffff", side: "#dfe5ee", ground: "#9aa4b2", lights: [[[0, 0, 10], [16, 16, 0.2], 2.2]], sun: [0.2, -0.4, 1], power: 1.4 },
  externo: { name: "Dia claro", top: "#7fb2f0", side: "#dcebfb", ground: "#8a8f7c", lights: [[[7, -8, 11], [2, 2, 2], 60]], sun: [0.55, -0.6, 0.8], power: 4 },
  tarde: { name: "Fim de tarde", top: "#5b6fa8", side: "#f2b98a", ground: "#5c4a42", lights: [[[12, -6, 3], [2, 2.5, 2.5], 55]], sun: [0.9, -0.45, 0.32], power: 4.2, tint: "#ffcf9a" },
  escuro: { name: "Fundo escuro", top: "#1b1f2a", side: "#10131b", ground: "#07090d", lights: [[[0, 5, 9], [8, 0.4, 3], 14], [[-10, -2, 3], [0.2, 5, 7], 8]], sun: [-0.5, -0.5, 0.8], power: 2 },
};
const envs = new WeakMap();
export function environment(renderer, key) {
  let list = envs.get(renderer);
  if (!list) envs.set(renderer, (list = new Map()));
  if (list.has(key)) return list.get(key);
  const info = ENVIRONMENTS[key], room = new THREE.Scene(), things = [];
  const add = (geometry, material) => { const m = new THREE.Mesh(geometry, material); things.push(m); room.add(m); return m; };
  const color = (c) => new THREE.Color(c);
  add(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { a: { value: color(info.top) }, b: { value: color(info.side) }, c: { value: color(info.ground) } },
    vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 d; uniform vec3 a; uniform vec3 b; uniform vec3 c; void main() { float h = normalize(d).y; gl_FragColor = vec4(h > 0.0 ? mix(b, a, pow(h, 0.6)) : mix(b, c, min(1.0, -h * 4.0)), 1.0); }",
  }));
  for (const [[x, y, z], [w, d, h], power] of info.lights) {
    // A cena tem Z para cima; o mapa de ambiente do three.js, Y
    const m = add(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: color(info.tint || "#ffffff").multiplyScalar(power) }));
    m.position.set(x, z, -y);
    m.material.toneMapped = false;
  }
  const maker = new THREE.PMREMGenerator(renderer), made = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  things.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  list.set(key, made);
  return made;
}
// Reflexos com o Z do estúdio para cima
export const ENV_TURN = new THREE.Euler(Math.PI / 2, 0, 0);
