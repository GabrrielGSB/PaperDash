// Camadas da Lousa: elemento novo por cima, ordem na tela, ocultar, travar, desfazer e lousas antigas
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "js", "modulos", "lousa");
const plain = (v) => JSON.parse(JSON.stringify(v));

function setup(board) {
  let n = 0;
  const toasts = [], slices = { innerHTML: "" }, svg = { innerHTML: "", parentElement: { querySelector: () => slices } };
  const B = {
    board: { nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [], ...board }, selectedItems: [], history: [], redoStack: [], strokeColors: [], STROKE_COLORS: [], SHAPE_DEFS: {},
    _groupStack: [], editingNodeId: null, genId: (p) => `${p}_${++n}`, scheduleSave() {}, updateToolbarUI() {}, syncBoundArrows() {}, renderContextBar() {}, fadeOutElements() {}, refreshCppFlowOutputs() {},
    isHexColor: () => false, isDarkMode: () => false, renderSmudges() {}, isSmudge: () => false, resolveStrokeHex: () => "#000", buildSmoothPath: () => "M0 0", strokeReach: () => 2, penMarkup: () => "",
    syncCppPortConnectionDots() {}, isSolidNode: () => false, LIGHT_3D: "", SOLID_LIGHT: "", getElementBox: () => null
  };
  const window = {}, document = { getElementById: (id) => (id === "board-svg" ? svg : null), querySelectorAll: () => [] };
  const ctx = vm.createContext({ BoardEditor: B, window, document, showToast: (m) => toasts.push(m), escapeHtml: (s) => s, matchMedia: () => ({ matches: true }) });
  for (const f of ["edicao/board-arrows.js", "edicao/board-arrow-joints.js", "edicao/board-layers.js", "edicao/board-clipboard.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
  B.getArrowTailLabelGeometry = () => null;
  B.renderNodesAndSvg = () => { B.ensureDepth(); B.renderSvgLayer(); };
  B.renderNodesAndSvg();
  const order = () => B.elementLists().flatMap(([kind, list]) => list.map((i) => ({ id: i.id, z: B.depthReader()(kind, i) }))).sort((a, b) => a.z - b.z).map((i) => i.id).join(" ");
  return { B, toasts, slices, svg, order };
}
const node = (id, extra) => ({ id, type: "rect", x: 0, y: 0, w: 10, h: 10, ...extra });
const arrow = (id, extra) => ({ id, x1: 0, y1: 0, x2: 50, y2: 50, ...extra });
const stroke = (id) => ({ id, points: [[0, 0], [5, 5]] });

test("lousa antiga abre na ordem de sempre, e o elemento novo fica por cima de tudo", () => {
  const { B, order, slices } = setup({ nodes: [node("n1"), node("n2")], strokes: [stroke("s1")], arrows: [arrow("a1")] });
  assert.equal(order(), "n1 n2 s1 a1");
  B.board.nodes.push(node("n3"));
  B.renderNodesAndSvg();
  assert.equal(order(), "n1 n2 s1 a1 n3");
  B.board.strokes.push(stroke("s2"));
  B.renderNodesAndSvg();
  assert.equal(order(), "n1 n2 s1 a1 n3 s2");
  // Duas folhas: uma abaixo e outra acima do bloco novo
  const z = [...slices.innerHTML.matchAll(/z-index:(\d+)/g)].map((m) => Number(m[1])), mid = B.depthReader()("node", B.board.nodes[2]);
  assert.equal(z.length, 2);
  assert.ok(z[0] < mid && z[1] > mid);
  assert.ok(slices.innerHTML.indexOf("s1") < slices.innerHTML.indexOf('data-arrow-id="a1"') && slices.innerHTML.indexOf("a1") < slices.innerHTML.indexOf("s2"));
});

test("a seta de um bloco de C++ fica logo abaixo dele, sem cobrir as portas", () => {
  const { order } = setup({ nodes: [node("c1", { type: "cpp-op", z: 1 }), node("c2", { type: "cpp-op", z: 2 })], arrows: [arrow("a", { z: 3, startBind: { nodeId: "c1" }, endBind: { nodeId: "c2" } })] });
  assert.equal(order(), "a c1 c2");
});

test("as alças da seta selecionada vão para a folha de cima; travada, ela não tem alças", () => {
  const { B, slices, svg } = setup({ arrows: [arrow("a")] });
  B.selectedItems = [{ kind: "arrow", id: "a" }];
  B.renderSvgLayer();
  assert.ok(svg.innerHTML.includes('data-arrow-endpoint="start"') && !slices.innerHTML.includes("data-arrow-endpoint"));
  B.toggleLockSelected();
  assert.ok(!svg.innerHTML.includes("data-arrow-endpoint"));
});

test("camadas: criar, mover, reordenar, remover e desfazer", () => {
  const { B, order } = setup({ nodes: [node("a"), node("b")] });
  assert.equal(B.layers().length, 1);
  const top = B.addLayer();
  assert.deepEqual(plain(B.board.nodes.map((n) => n.layer)), ["base", "base"]);
  B.board.nodes.push(node("c"));
  B.renderNodesAndSvg();
  assert.equal(B.board.nodes[2].layer, top.id);
  B.placeInLayer([{ kind: "node", id: "a" }], top.id);
  assert.equal(order(), "b c a");
  B.placeInLayer([{ kind: "node", id: "a" }], top.id, "bottom");
  assert.equal(order(), "b a c");
  B.moveLayer(top.id, -1);
  assert.equal(order(), "a c b");
  B.undo();
  assert.equal(order(), "b a c");
  B.removeLayer(top.id);
  assert.equal(B.layers().length, 1);
  assert.equal(order(), "b a c");
  assert.ok(B.board.nodes.every((n) => n.layer === "base"));
  B.undo();
  assert.equal(B.layers().length, 2);
});

test("remover a camada de baixo põe os elementos dela no fundo da de cima", () => {
  const { B, order } = setup({ nodes: [node("a")] });
  B.addLayer();
  B.board.nodes.push(node("b"));
  B.renderNodesAndSvg();
  B.removeLayer("base");
  assert.equal(order(), "a b");
});

test("ocultar tira da tela, da seleção e do clique; elemento novo não nasce em camada oculta ou travada", () => {
  const { B, slices } = setup({ nodes: [node("a")], arrows: [arrow("s")] });
  B.selectedItems = [{ kind: "arrow", id: "s" }];
  B.toggleElementFlag([{ kind: "arrow", id: "s" }], "hidden");
  assert.equal(B.selectedItems.length, 0);
  assert.ok(!slices.innerHTML.includes("data-arrow-id"));
  const top = B.addLayer();
  B.toggleLayer(top.id, "hidden");
  B.board.nodes.push(node("b"));
  B.renderNodesAndSvg();
  assert.equal(B.board.nodes[1].layer, "base");
  B.toggleLayer("base", "locked");
  B.board.nodes.push(node("c"));
  B.renderNodesAndSvg();
  assert.equal(B.layers().length, 3, "sem camada livre, nasce outra");
  assert.ok(!B.isHidden(B.board.nodes[2]) && !B.isLocked(B.board.nodes[2]));
  assert.deepEqual(plain(B.visibleFromTop("node").map((n) => n.id)), ["c", "b", "a"]);
});

test("travado: não apaga, não some ao limpar, e a cópia nasce solta e por cima", () => {
  const { B, toasts, order } = setup({ nodes: [node("a"), node("b")], arrows: [arrow("s")] });
  B.toggleElementFlag([{ kind: "node", id: "a" }], "locked");
  B.selectedItems = [{ kind: "node", id: "a" }];
  assert.ok(B.selectionLocked());
  B.deleteSelected();
  assert.equal(B.board.nodes.length, 2);
  assert.match(toasts.at(-1), /travado/);
  B.duplicateSelected();
  assert.equal(B.board.nodes.length, 3);
  assert.ok(!B.board.nodes[2].locked && order().endsWith(B.board.nodes[2].id));
  B.selectedItems = B.board.nodes.map((n) => ({ kind: "node", id: n.id }));
  B.deleteSelected();
  assert.deepEqual(plain(B.board.nodes.map((n) => n.id)), ["a"]);
  B.confirmClear();
  assert.deepEqual([B.board.nodes.length, B.board.arrows.length], [1, 0]);
  B.selectedItems = [{ kind: "node", id: "a" }];
  B.toggleLockSelected();
  assert.ok(!B.board.nodes[0].locked);
});
