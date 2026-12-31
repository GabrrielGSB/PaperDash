// Arrastar a partir de um elemento travado começa uma região de seleção; o clique sem arrastar continua selecionando-o
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa } from "./carga.mjs";

const node = (id, x, y, w = 40, h = 40, extra) => ({ id, type: "rect", x, y, w, h, ...extra });
function setup() {
  const { B } = abrirLousa();
  B.board = { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [node("fundo", 0, 0, 500, 300, { locked: true }), node("a", 100, 100), node("b", 200, 100)], arrows: [], strokes: [], cadShapes: [], animations: [] };
  B.renderNodesAndSvg();
  return B;
}
const ev = (x, y, extra) => ({ pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y, target: { closest: () => null }, preventDefault() {}, stopPropagation() {}, ...extra });
const ids = (B) => JSON.parse(JSON.stringify(B.selectedItems.map((s) => s.id).sort()));
const arraste = (B, de, para) => {
  B.beginSelectionDrag(ev(...de), "node", "fundo");
  B.onViewportPointerMove(ev(...para));
  B.onViewportPointerUp(ev(...para));
};

test("arrastar sobre o travado seleciona como no vazio, sem movê-lo nem levá-lo", () => {
  const B = setup();
  arraste(B, [50, 50], [300, 200]);
  assert.deepEqual(ids(B), ["a", "b"]);
  assert.deepEqual([B.board.nodes[0].x, B.board.nodes[0].y], [0, 0]);
});

test("clicar no travado sem arrastar o seleciona, para poder destravar", () => {
  const B = setup();
  B.selectedItems = [{ kind: "node", id: "a" }];
  B.beginSelectionDrag(ev(50, 50), "node", "fundo");
  assert.equal(B.interaction.mode, "marquee-select");
  B.onViewportPointerUp(ev(50, 50));
  assert.deepEqual(ids(B), ["fundo"]);
});
