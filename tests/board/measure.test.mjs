// Medidas com Alt: vizinhos mais próximos, bordas do elemento de baixo, par de elementos e o que cada opção mostra
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa } from "./carga.mjs";

const node = (id, x, y, w = 10, h = 10, extra) => ({ id, type: "rect", x, y, w, h, ...extra });
function setup(nodes, pick) {
  const { B } = abrirLousa();
  B.board = { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes, arrows: [], strokes: [], cadShapes: [], animations: [] };
  B.renderNodesAndSvg();
  B.selectedItems = pick.map((id) => ({ kind: "node", id }));
  return B;
}
const values = (B) => JSON.parse(JSON.stringify(B.measures().lines.map((l) => `${l.axis}${l.value}`).sort()));

test("um elemento: só o vizinho mais próximo de cada lado, e a diagonal não entra", () => {
  const B = setup([node("s", 100, 100), node("e1", 60, 100), node("e2", 20, 100), node("d", 140, 100), node("c", 100, 50), node("longe", 300, 300)], ["s"]);
  assert.deepEqual(values(B), ["h30", "h30", "v40"]);
});

test("sobre outro elemento: as quatro bordas dele, e o vizinho de dentro", () => {
  const B = setup([node("fundo", 0, 0, 200, 100), node("s", 20, 30), node("v", 60, 30), node("fora", 300, 30)], ["s"]);
  assert.deepEqual(values(B), ["h170", "h20", "h30", "v30", "v60"]);
});

test("dois elementos: horizontal, vertical e diagonal, cada uma ligada à sua opção", () => {
  const B = setup([node("a", 0, 0), node("b", 40, 50)], ["a", "b"]);
  assert.deepEqual(values(B), ["h30", "v40"], "com vão nos dois eixos, os dois catetos");
  B.toggleMeasureAxis("d");
  B.toggleMeasureAxis("h");
  assert.deepEqual(values(B), ["d50", "v40"]);
  B.toggleMeasureAxis("d");
  B.toggleMeasureAxis("v");
  assert.deepEqual(values(B), []);
});

test("um grupo conta como um, e o ponteiro sobre outro mede até ele", () => {
  const B = setup([node("a", 0, 0, 10, 10, { groupId: "g" }), node("b", 0, 20, 10, 10, { groupId: "g" }), node("c", 50, 0), node("d", 200, 0)], ["a", "b"]);
  assert.deepEqual(values(B), ["h40"]);
  assert.ok(B.startMeasure());
  B.hoverMeasure({ closest: () => ({ dataset: { nodeId: "d" } }) });
  assert.deepEqual(values(B), ["h190"]);
  assert.ok(B.measureHTML().includes("board-measure-line"));
  B.stopMeasure();
  assert.equal(B.measureHTML(), "");
});

test("as medidas acompanham o arraste", () => {
  const B = setup([node("s", 0, 0), node("d", 100, 0)], ["s"]);
  B.startMeasure();
  assert.deepEqual(values(B), ["h90"]);
  B.beginSelectionDrag({ pointerId: 1, clientX: 0, clientY: 0 }, "node", "s");
  B.interaction.moved = true;
  B.shiftSelection(B.interaction, 30, 0);
  assert.ok(B._live.overlay.includes(">60</text>"));
  B.interaction = null;
  B.resetHistory();
});

test("a linha do vizinho sai do meio do lado; se ele não chega até ali, há uma extensão até a borda dele", () => {
  const B = setup([node("s", 100, 100, 40, 40), node("e", 0, 90, 40, 20)], ["s"]);
  const [line] = B.measures().lines;
  assert.deepEqual([line.x1, line.y1, line.x2, line.y2], [40, 120, 100, 120]);
  assert.deepEqual(JSON.parse(JSON.stringify(line.extension)), [40, 110, 40, 120]);
  B.startMeasure();
  assert.ok(B.measureHTML().includes("board-measure-extension"));
});
