// Camadas da Lousa: elemento novo por cima, ordem na tela, ocultar, travar, desfazer e lousas antigas
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa } from "./carga.mjs";

const plain = (v) => JSON.parse(JSON.stringify(v));

function setup(board) {
  const toasts = [], { B, ctx } = abrirLousa();
  ctx.showToast = (m) => toasts.push(m);
  B.board = { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [], ...board };
  B.renderNodesAndSvg();
  const order = () => B.elementLists().flatMap(([kind, list]) => list.map((i) => ({ id: i.id, z: B.depthReader()(kind, i) }))).sort((a, b) => a.z - b.z).map((i) => i.id).join(" ");
  // O que está na página, do de baixo para o de cima
  const onPage = () => ["node", "arrow", "stroke", "cad"].flatMap((kind) => [...B._live[kind].values()]).sort((a, b) => a.z - b.z).map((one) => one.id).join(" ");
  return { B, toasts, order, onPage };
}
const node = (id, extra) => ({ id, type: "rect", x: 0, y: 0, w: 10, h: 10, ...extra });
const arrow = (id, extra) => ({ id, x1: 0, y1: 0, x2: 50, y2: 50, ...extra });
const stroke = (id) => ({ id, points: [[0, 0], [5, 5]] });

test("lousa antiga abre na ordem de sempre, e o elemento novo fica por cima de tudo", () => {
  const { B, order, onPage } = setup({ nodes: [node("n1"), node("n2")], strokes: [stroke("s1")], arrows: [arrow("a1")] });
  assert.equal(order(), "n1 n2 s1 a1");
  B.board.nodes.push(node("n3"));
  B.renderNodesAndSvg();
  assert.equal(order(), "n1 n2 s1 a1 n3");
  B.board.strokes.push(stroke("s2"));
  B.renderNodesAndSvg();
  assert.equal(order(), "n1 n2 s1 a1 n3 s2");
  assert.equal(onPage(), "n1 n2 s1 a1 n3 s2", "na tela, a mesma ordem");
});

test("a seta de um bloco de C++ fica logo abaixo dele, sem cobrir as portas", () => {
  const { order } = setup({ nodes: [node("c1", { type: "cpp-op", z: 1 }), node("c2", { type: "cpp-op", z: 2 })], arrows: [arrow("a", { z: 3, startBind: { nodeId: "c1" }, endBind: { nodeId: "c2" } })] });
  assert.equal(order(), "a c1 c2");
});

test("as alças da seta selecionada vão para a folha de cima; travada, ela não tem alças", () => {
  const { B } = setup({ arrows: [arrow("a")] });
  B.selectedItems = [{ kind: "arrow", id: "a" }];
  B.renderSvgLayer();
  assert.ok(B._live.overlay.includes('data-arrow-endpoint="start"') && !B._live.arrow.get("a").el.html.includes("data-arrow-endpoint"));
  B.toggleLockSelected();
  assert.ok(!B._live.overlay.includes("data-arrow-endpoint"));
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
  const { B, onPage } = setup({ nodes: [node("a")], arrows: [arrow("s")] });
  B.selectedItems = [{ kind: "arrow", id: "s" }];
  B.toggleElementFlag([{ kind: "arrow", id: "s" }], "hidden");
  assert.equal(B.selectedItems.length, 0);
  assert.equal(onPage(), "a");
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
