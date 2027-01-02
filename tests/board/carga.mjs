// Lousas de teste, sempre iguais, para medir e conferir o desempenho. Não é um teste: os testes e o medidor usam daqui.
//   node tests/board/carga.mjs misturada 5000 lousa.json     grava uma lousa que o app importa (Lousas → Importar)
// Tipos: misturada, intercalada, empilhada, tracos, giz, cpp, corrente, imagens, animada e vitrine (um de cada).
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOUSA = path.join(ROOT, "js", "modulos", "lousa");

export const sorteio = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TIPOS = ["rect", "ellipse", "diamond", "text"], CORES = ["blue", "yellow", "violet", "green", "neutral"];
const vazia = (extra) => ({ board_id: "carga", updated_at: "2026-12-28T00:00:00.000Z", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [], ...extra });

function traco(id, x, y, rnd, extra) {
  const points = [];
  for (let i = 0; i < 40; i++) points.push([Number((x += rnd() * 9 - 2).toFixed(1)), Number((y += rnd() * 9 - 4.5).toFixed(1))]);
  return { id, colorId: "ink", width: 3, points, ...extra };
}

// 60% de blocos em uma grade, 20% de setas presas entre vizinhos e 20% de traços
function misturada(n, { intercalada = false, empilhada = false } = {}) {
  const rnd = sorteio(), nn = Math.round(n * 0.6), na = Math.round(n * 0.2), ns = n - nn - na, side = Math.ceil(Math.sqrt(nn)), b = vazia();
  const place = (i) => (empilhada ? [(i % 40) * 6, (i % 37) * 5] : [(i % side) * 260, Math.floor(i / side) * 180]);
  for (let i = 0; i < nn; i++) { const [x, y] = place(i); b.nodes.push({ id: `node_${i}`, type: TIPOS[i % TIPOS.length], x, y, w: 200, h: 120, color: CORES[i % 5], text: `Elemento ${i}`, z: i + 1 }); }
  for (let i = 0; i < na; i++) {
    const from = b.nodes[(i * 3) % nn], to = b.nodes[(i * 3 + 1) % nn];
    b.arrows.push({ id: `arr_${i}`, x1: from.x + 200, y1: from.y + 60, x2: to.x, y2: to.y + 60, colorId: "ink", style: i % 2 ? "solid" : "elbow", width: 2.5, startBind: { nodeId: from.id, rx: 1, ry: 0.5 }, endBind: { nodeId: to.id, rx: 0, ry: 0.5 }, z: nn + i + 1 });
  }
  for (let i = 0; i < ns; i++) { const [x, y] = place(Math.floor(rnd() * nn)); b.strokes.push(traco(`stk_${i}`, x + 20, y + 40, rnd, { z: nn + na + i + 1 })); }
  if (intercalada) [...b.nodes, ...b.arrows, ...b.strokes].sort((p, q) => p.id.split("_")[1] - q.id.split("_")[1]).forEach((item, i) => { item.z = i + 1; });
  return b;
}

function tracos(n, pen) {
  const rnd = sorteio(), side = Math.ceil(Math.sqrt(n)), b = vazia();
  for (let i = 0; i < n; i++) b.strokes.push(traco(`stk_${i}`, (i % side) * 130, Math.floor(i / side) * 90, rnd, { z: i + 1, ...(pen && { pen, seed: i + 1 }) }));
  return b;
}

// Entrada → operações → saída, em correntes de `every` blocos. Cada bloco lê o anterior em todas as entradas
function cpp(n, every, B) {
  const b = vazia();
  for (let i = 0, arrow = 0; i < n; i++) {
    const at = i % every, type = at === 0 ? "cpp-input" : at === every - 1 || i === n - 1 ? "cpp-output" : "cpp-op", def = B.SHAPE_DEFS[type];
    const node = { id: `node_${i}`, type, x: (i % 30) * 320, y: Math.floor(i / 30) * 240, w: def.defaultW, h: def.defaultH, color: "neutral", text: type === "cpp-input" ? "int a = 10;\nint b = 3;" : "", z: i * 2 + 2 };
    b.nodes.push(node);
    if (!at) continue;
    const prev = b.nodes[i - 1], outs = B.getNodeAnchors(prev).filter((a) => a.kind !== "in"), ins = B.getNodeAnchors(node).filter((a) => a.kind !== "out").slice(0, 2);
    ins.forEach((a, k) => {
      const s = outs[Math.min(k, outs.length - 1)];
      b.arrows.push({ id: `arr_${arrow++}`, x1: s.x, y1: s.y, x2: a.x, y2: a.y, colorId: "ink", style: "elbow", width: 2.5, startBind: { nodeId: prev.id, portId: s.portId, rx: s.rx, ry: s.ry }, endBind: { nodeId: node.id, portId: a.portId, rx: a.rx, ry: a.ry }, z: i * 2 + 1 });
    });
  }
  return b;
}

function imagens(n) {
  const side = Math.ceil(Math.sqrt(n)), b = vazia();
  for (let i = 0; i < n; i++) b.nodes.push({ id: `node_${i}`, type: "image", assetId: "img_carga", alt: "Imagem", aspectRatio: 1.5, x: (i % side) * 320, y: Math.floor(i / side) * 220, w: 300, h: 200, color: "neutral", z: i + 1 });
  return b;
}

// Duas regiões de apresentação com `faixas` animações na primeira, no meio de uma lousa grande
function animada(n, faixas = 100) {
  const b = misturada(n), w = 1920, h = 1080;
  b.nodes.forEach((node) => { node.y += 1400; });
  b.arrows.forEach((a) => { a.y1 += 1400; a.y2 += 1400; });
  b.strokes.forEach((s) => { s.points.forEach((p) => { p[1] += 1400; }); });
  b.nodes.push(...[0, 1].map((i) => ({ id: `reg_${i}`, type: "frame", preset: "slide", x: i * 2100, y: 0, w, h, color: "neutral", text: `Slide ${i + 1}`, sizeLocked: true, z: n + i + 1 })));
  const tracks = [];
  for (let i = 0; i < faixas; i++) {
    b.nodes.push({ id: `ani_${i}`, type: "rect", x: 40 + (i % 12) * 155, y: 40 + Math.floor(i / 12) * 110, w: 120, h: 70, color: CORES[i % 5], text: String(i), z: n + 10 + i });
    tracks.push({ id: `trk_${i}`, target: { kind: "node", id: `ani_${i}` }, trigger: { type: "continuous" }, keys: [{ t: 0, prop: "dy", v: 60 }, { t: 1.5, prop: "dy", v: 0 }, { t: 0, prop: "opacity", v: 0 }, { t: 1.5, prop: "opacity", v: 1 }] });
  }
  b.animations = [{ id: "anim_carga", name: "Carga", duration: 1.5, fps: 30, loop: "loop", speed: 1, tracks }];
  return b;
}

// Um elemento de cada tipo, uma linha de traços com todas as canetas, setas de todos os estilos e desenhos técnicos
function vitrine(B) {
  const b = vazia(), types = Object.keys(B.SHAPE_DEFS).filter((t) => t !== "arrow"), rnd = sorteio();
  let z = 1;
  types.forEach((type, i) => {
    const def = B.SHAPE_DEFS[type], extra = type === "custom-shape" ? { customShapeName: "Casa", customElements: { baseW: 200, baseH: 140, nodes: [{ id: "k", type: "diamond", x: 20, y: 10, w: 160, h: 110, color: "rose" }], strokes: [], arrows: [], cadShapes: [] }, customPorts: [] } : {};
    b.nodes.push({ id: `node_${type}`, type, x: (i % 9) * 400, y: Math.floor(i / 9) * 290, w: def.defaultW, h: def.defaultH, color: ["neutral", "blue", "yellow", "green", "rose", "violet"][i % 6], text: type.startsWith("cpp") ? def.defaultText || "" : `${def.label}\ncom duas linhas`, z: z++, ...(def.dims && { dims: { ...def.dims } }), ...extra });
  });
  const y = Math.ceil(types.length / 9) * 290;
  B.PEN_STYLES.forEach((p, i) => b.strokes.push(traco(`stk_${p.id}`, i * 400, y + 40, rnd, { pen: p.id === "pen" ? undefined : p.id, width: 5, seed: 7, colorId: ["ink", "red", "blue"][i % 3], z: z++ })));
  [{ style: "solid" }, { style: "elbow" }, { style: "curved", curveDx: 40, curveDy: 90 }, { style: "dashed" }, { style: "solid", noHead: true }, { style: "labeled", tailText: "rótulo" }, { style: "elbow", rounded: true, width: 6 }].forEach((a, i) => b.arrows.push({ id: `arr_${i}`, x1: i * 400, y1: y + 140, x2: i * 400 + 240, y2: y + 230, colorId: "ink", width: 2.5, z: z++, ...a }));
  [{ cadKind: "line", x1: 0, y1: 0, x2: 200, y2: 90 }, { cadKind: "rect", x: 0, y: 0, w: 200, h: 90 }, { cadKind: "circle", cx: 90, cy: 60, r: 55 }, { cadKind: "polygon", cx: 90, cy: 60, r: 60, sides: 6 }].forEach((c, i) => {
    const dx = i * 400, dy = y + 290, m = { ...c, id: `cad_${i}`, colorId: "blue", width: 3, z: z++ };
    for (const k of ["x1", "x2", "x", "cx"]) if (k in m) m[k] += dx;
    for (const k of ["y1", "y2", "y", "cy"]) if (k in m) m[k] += dy;
    b.cadShapes.push(m);
  });
  return b;
}

export function montar(tipo, n, B = null) {
  if (tipo === "vitrine") return vitrine(B || abrirLousa().B);
  if (tipo === "misturada") return misturada(n);
  if (tipo === "intercalada") return misturada(n, { intercalada: true });
  if (tipo === "empilhada") return misturada(n, { empilhada: true });
  if (tipo === "tracos") return tracos(n);
  if (tipo === "giz") return tracos(n, "chalk");
  if (tipo === "cpp") return cpp(n, 10, B || abrirLousa().B);
  if (tipo === "corrente") return cpp(n, n, B || abrirLousa().B);
  if (tipo === "imagens") return imagens(n);
  if (tipo === "animada") return animada(n);
  throw new Error(`Tipo de lousa desconhecido: ${tipo}`);
}

// Um elemento de mentira: aceita o que a Lousa faz com ele e não desenha nada
export function elemento(tag = "div") {
  const el = {
    tagName: tag.toUpperCase(), style: { setProperty() {}, removeProperty() {} }, dataset: {}, children: [], childNodes: [], innerHTML: "", isConnected: true,
    clientWidth: 1200, clientHeight: 800, offsetWidth: 100, offsetHeight: 30, scrollTop: 0, scrollLeft: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, closest: () => null, contains: () => false, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }), getContext: () => null, animate: () => ({ cancel() {} })
  };
  el.cloneNode = () => elemento(tag);
  for (const name of ["append", "appendChild", "prepend", "before", "after", "remove", "replaceWith", "replaceChildren", "insertBefore", "removeChild", "insertAdjacentHTML", "setAttribute", "removeAttribute", "toggleAttribute", "addEventListener", "removeEventListener", "focus", "blur", "setPointerCapture", "setSelectionRange"]) el[name] = () => {};
  return el;
}

// Os arquivos da Lousa, na ordem da ficha, com uma página de mentira. Devolve o BoardEditor e o contexto dele
// pagina: o que trocar na página de mentira (endereço, rede, abas…)
export function abrirLousa({ pagina = {} } = {}) {
  const ficha = JSON.parse(fs.readFileSync(path.join(LOUSA, "modulo.json"), "utf8")), page = new Map(), slices = elemento();
  const NONE = /tail-editor|anim-badges|settings-popover|custom|breadcrumb|floating|context-menu|chalk-defs/;
  const byId = (id) => {
    if (NONE.test(id)) return null;
    if (!page.has(id)) {
      const el = elemento();
      el.parentElement = Object.assign(elemento(), { querySelector: (s) => (s.includes("board-slices") ? slices : null) });
      page.set(id, el);
    }
    return page.get(id);
  };
  const document = { getElementById: byId, querySelector: () => null, querySelectorAll: () => [], createElement: elemento, createElementNS: (_, tag) => elemento(tag), createDocumentFragment: elemento, addEventListener() {}, removeEventListener() {}, documentElement: elemento(), body: elemento(), head: elemento(), hidden: false, activeElement: null };
  const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ctx = {
    console, document, performance, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, Blob, structuredClone, AbortController, atob, btoa, escapeHtml, crypto: globalThis.crypto,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => "" }), fetch: async () => ({}), matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: "", platform: "" }, location: { search: "", hostname: "teste", port: "", origin: "" }, CSS: { escape: (s) => s },
    Image: class {}, ResizeObserver: class { observe() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } }, IntersectionObserver: class { observe() {} disconnect() {} }, DOMMatrix: class { scale() { return this; } }, Path2D: class {},
    APP: { boardMemory: {}, activeTab: "lousa", currentPaper: null }, DB: { available: false }, ImageStore: { cache: new Map() }, ProjectContent: { register() {} }, showToast() {}, projectRef: () => "x", readStoredList: () => [],
    renderRichText: escapeHtml, renderMarkdownRichText: escapeHtml, initCustomSelects() {}, initTypingRiseMirrors() {}, RadialMenuEditor: { LIMITS: {} }
  };
  Object.assign(ctx, pagina);
  Object.assign(document, pagina.document);
  ctx.document = document;
  ctx.window = ctx.self = ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const src of ["js/componentes/roda-de-ajuste.js", "js/componentes/toque-com-caneta.js", "js/componentes/traco-ao-vivo.js", ...ficha.abertura, ...ficha.scripts]) {
    const file = src.startsWith("js/") ? path.join(ROOT, src) : path.join(LOUSA, src);
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: src });
  }
  const B = vm.runInContext("BoardEditor", ctx);
  B.scheduleSave = (noted) => { if (!noted) B.noteAnything(); }; // avisa o diário, sem gravar
  B.BULK_MIN = Infinity; // tudo na hora; quem testa as operações em fatias muda isto
  // Sem um navegador de verdade, cada HTML vira um elemento de mentira que só guarda o texto dele
  B.makeElements = (htmls) => htmls.map((html) => Object.assign(elemento(), { html }));
  return { B, ctx, document, slices, el: byId };
}

export function medir(fn, vezes = 3) {
  let best = Infinity;
  for (let i = 0; i < vezes; i++) { const t = performance.now(); fn(); best = Math.min(best, performance.now() - t); }
  return best;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tipo = "misturada", n = "1000", out = `lousa-${tipo}-${n}.json`] = process.argv.slice(2);
  fs.writeFileSync(out, JSON.stringify({ schema_version: "paperdash_board_v1", board: montar(tipo, Number(n)) }));
  console.log(`${out}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
}
