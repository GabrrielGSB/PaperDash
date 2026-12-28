// Formas tridimensionais da Lousa: medidas, tamanho do bloco, redimensionar e edição de uma aresta
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const toasts = [];
const B = {
  SHAPE_DEFS: {}, board: { nodes: [], viewport: { panX: 0, panY: 0, zoom: 1 } },
  pushHistory() { this.saved = JSON.stringify(this.board.nodes); }, scheduleSave() {}, renderNodesAndSvg() {}, syncBoundArrows() {},
  screenToWorld: (x, y) => ({ x, y }), worldToScreen: (x, y) => ({ x, y }), toNodeSpace: (p) => p, fromNodeSpace: (x, y) => [x, y],
};
const window = { addEventListener() {} };
vm.runInContext(fs.readFileSync(path.join(root, "js/modulos/lousa/edicao/board-solids.js"), "utf8"),
  vm.createContext({ BoardEditor: B, window, document: { getElementById: () => null, querySelector: () => null }, APP: { activeTab: "lousa" }, showToast: (m) => toasts.push(m) }));

const near = (a, b, tol = 0.05, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} ≠ ${b}`);
const make = (type) => {
  const def = B.SHAPE_DEFS[type], node = { id: type, type, x: 100, y: 100, w: def.defaultW, h: def.defaultH, dims: { ...def.dims } };
  B.board.nodes = [node];
  return node;
};
const types = Object.keys(B.SOLIDS);
assert.ok(types.length >= 12);

for (const type of types) {
  const { keys } = B.SOLIDS[type];
  let node = make(type);
  const { edges, faces, outline } = B.solidDrawing(node);
  // O desenho cabe no bloco, e toda linha tem uma medida
  for (const [x, y] of [...outline, ...edges.flatMap((e) => e.pts), ...faces.flatMap((f) => f.pts)]) {
    assert.ok(x >= 1.9 && y >= 1.9 && x <= node.w - 1.9 && y <= node.h - 1.9, `${type}: ponto fora do bloco`);
  }
  assert.ok(faces.length && edges.length, type);
  for (const e of edges) assert.ok(keys[e.key], `${type}: aresta sem medida (${e.key})`);
  for (const key of Object.keys(keys)) assert.ok(edges.some((e) => e.key === key), `${type}: a medida ${key} não tem aresta`);

  // Mudar cada medida: ela fica com o valor pedido, e o bloco acompanha, com o canto de baixo parado
  for (const [key, def] of Object.entries(keys)) {
    node = make(type);
    const value = def.get(node.dims) * (["t", "u"].includes(key) ? 1.3 : 1.4), bottom = node.y + node.h;
    B.setSolidLength(node, key, value);
    near(def.get(node.dims), value, 0.05, `${type}.${key}`);
    near(node.y + node.h, bottom, 0.02, `${type}.${key} base`);
    const box = B.solidBox(type, node.dims);
    near(node.w, box.w); near(node.h, box.h);
  }

  // Redimensionar pelos pontos: o bloco fica do tamanho pedido (o cubo e a esfera, na mesma proporção)
  for (const [w, h] of [[300, 260], [90, 240], [260, 80]]) {
    node = make(type);
    const orig = { x: node.x, y: node.y, w: node.w, h: node.h }, got = B.resizeSolid({ dir: "nw", orig }, node, { x: 0, y: 0, w, h });
    for (const v of Object.values(node.dims)) assert.ok(v > 0 && Number.isFinite(v), `${type}: medida inválida ao redimensionar`);
    near(got.x + got.w, orig.x + orig.w, 0.05, `${type} lado oposto`); near(got.y + got.h, orig.y + orig.h, 0.05, `${type} lado oposto`);
    if (B.SOLIDS[type].regular) near(got.w / got.h, orig.w / orig.h, 0.01, `${type} proporção`);
    else { near(got.w, w, 0.6, `${type} largura`); near(got.h, h, 0.6, `${type} altura`); }
  }

  // Encaixes das setas na borda do bloco, sem repetir
  const anchors = B.getSolidAnchors(make(type));
  assert.ok(anchors.length >= 6 && new Set(anchors.map((a) => a.portId)).size === anchors.length);
  for (const a of anchors) assert.ok(a.rx >= 0 && a.rx <= 1 && a.ry >= 0 && a.ry <= 1);
  assert.match(B.solidIcon(type), /^<path [^>]* d="M[\d.,LMZ-]+"\/>$/);
}

// O cubo: três faces à vista e três arestas escondidas; clicar na aresta de baixo da frente acha a medida
const cube = make("solid-cube"), drawn = B.solidDrawing(cube);
assert.equal(drawn.faces.length, 3);
assert.equal(drawn.edges.filter((e) => e.hidden).length, 3);
assert.equal(B.solidEdgeAt(cube, cube.x + 50, cube.y + cube.h - 3)?.key, "a");
assert.equal(B.solidEdgeAt(cube, cube.x + 57, cube.y + cube.h - 30), null, "o meio da face não é aresta");

// Medida impossível: avisa e não muda nada
const pyramid = make("solid-pyramid"), before = JSON.stringify(pyramid);
assert.throws(() => B.setSolidLength(pyramid, "l", 20), /maior que 99 mm/);
assert.throws(() => B.setSolidLength(make("solid-frustum"), "t", 500), /topo/);
assert.equal(JSON.stringify(pyramid), before);

// Leitura do campo: vírgula, ponto e limites
assert.equal(await B.readSolidLength("120,5"), 120.5);
assert.equal(await B.readSolidLength("80"), 80);
await assert.rejects(B.readSolidLength("0"), /1 a 5000/);

// Dados estranhos: medidas faltando ou inválidas caem no padrão; tipo desconhecido não é forma 3D
assert.ok(B.solidDrawing({ type: "solid-cone", dims: { a: "x", c: -4 } }).w > 50);
assert.equal(B.isSolidNode({ type: "constructor" }), false);
assert.equal(B.isSolidNode({ type: "rect" }), false);
console.log(`formas tridimensionais: ${types.length} conferidas`);
