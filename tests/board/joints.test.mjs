// Pontas de setas e retas presas no corpo de outra seta
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "js", "modulos", "lousa", "edicao");
function setup(arrows, nodes = []) {
  let n = 0;
  const B = {
    board: { nodes, arrows, strokes: [], cadShapes: [], viewport: { zoom: 1 } }, ANCHOR_RADIUS_PX: 22, selectedItems: [], history: [], redoStack: [], genId: (p) => `${p}_${++n}`, snap: Math.round,
    isSolidNode: () => false, fromNodeSpace: (x, y) => [x, y], isHidden: (i) => !!i?.hidden, renderNodesAndSvg() {}, scheduleSave() {}, updateToolbarUI() {}, raiseCopies() {}
  };
  const ctx = vm.createContext({ BoardEditor: B, window: {}, document: { getElementById: () => null, querySelectorAll: () => [] }, showToast() {} });
  for (const f of ["board-arrows.js", "board-arrow-joints.js", "board-clipboard.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
  Object.assign(B, { renderNodesAndSvg() {}, renderSvgLayer() {} });
  return B;
}
const line = (id, x1, y1, x2, y2, extra) => ({ id, x1, y1, x2, y2, style: "solid", ...extra });
const near = (a, b, tol = 0.11) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const end = (B, x, y, self, shift = false) => B.resolveArrowEndpointSnap({ x, y }, shift, self);

test("a ponta é atraída para o corpo; longe ou com Shift, não", () => {
  const B = setup([line("a", 0, 0, 200, 0)]);
  const hit = end(B, 60, 9);
  assert.deepEqual([hit.x, hit.y, hit.bind.arrowId], [60, 0, "a"]);
  near(hit.bind.t, 0.3, 0.001);
  assert.equal(end(B, 60, 20).bind, null);
  assert.equal(end(B, 60, 9, null, true).bind, null);
  assert.equal(end(B, 105, 4).bind.t, 0.5, "perto do meio, vai para o meio");
  assert.equal(end(B, 197, 4).bind.t, 1, "perto da ponta, vai para a ponta");
  B.board.arrows[0].hidden = true;
  assert.equal(end(B, 60, 9).bind, null);
});

test("funciona em todos os tipos de seta, com o ponto em cima da linha", () => {
  for (const extra of [{ style: "elbow", elbowAxis: "h", elbowPos: 0.5 }, { style: "elbow", waypoints: [{ x: 50, y: 80 }, { x: 150, y: 20 }] }, { style: "curved" }, { style: "curved", curvePoints: [{ x: 60, y: 90 }, { x: 140, y: -30 }] }, { noHead: true }]) {
    const B = setup([line("a", 0, 0, 200, 100, extra)]), body = B.arrowBody(B.board.arrows[0]);
    near(body[0][0], 0); near(body.at(-1)[0], 200); near(body.at(-1)[1], 100);
    for (const t of [0.2, 0.7]) {
      const p = B.pointOnArrow(B.board.arrows[0], t), hit = end(B, p.x + 2, p.y + 2);
      assert.equal(hit.bind.arrowId, "a");
      assert.ok(B.nearestOnArrow(B.board.arrows[0], hit.x, hit.y).dist < 0.1);
    }
  }
});

test("o bloco tem preferência sobre a seta", () => {
  const B = setup([line("a", 0, 0, 200, 0)], [{ id: "n", type: "rect", x: 0, y: 0, w: 100, h: 60 }]);
  assert.equal(end(B, 50, 4).bind.nodeId, "n");
});

test("a ponta acompanha a outra seta, inclusive em cadeia e fora de ordem", () => {
  const B = setup([line("c", 0, 0, 50, 90, { startBind: { arrowId: "b", t: 0.5 } }), line("b", 100, 0, 100, 100, { startBind: { arrowId: "a", t: 0.5 } }), line("a", 0, 0, 200, 0)]);
  Object.assign(B.board.arrows[2], { y1: 40, y2: 40 });
  assert.equal(B.syncBoundArrows(), true);
  const [c, b] = B.board.arrows;
  assert.deepEqual([b.x1, b.y1], [100, 40]);
  assert.deepEqual([c.x1, c.y1], [100, 70]);
  assert.deepEqual([b.x2, b.y2], [100, 100], "a outra ponta não sai do lugar");
});

test("não se prende em si mesma nem em quem depende dela", () => {
  const B = setup([line("a", 0, 0, 200, 0), line("b", 100, 0, 100, 100, { startBind: { arrowId: "a", t: 0.5 } }), line("c", 100, 50, 200, 50, { startBind: { arrowId: "b", t: 0.5 } })]);
  assert.equal(end(B, 100, 80, "a").bind, null);
  assert.equal(end(B, 160, 52, "a").bind, null);
  assert.equal(end(B, 100, 80, "c").bind.arrowId, "b");
  // Um ciclo vindo de fora (arquivo, colaboração) não trava
  B.board.arrows[0].endBind = { arrowId: "c", t: 1 };
  B.syncBoundArrows();
});

test("apagar a de baixo solta a ponta no lugar; copiar as duas mantém o par", () => {
  const make = () => setup([line("a", 0, 0, 200, 0), line("b", 100, 0, 100, 100, { startBind: { arrowId: "a", t: 0.5 } })]);
  let B = make();
  B.board.arrows.shift();
  B.syncBoundArrows();
  assert.equal(B.board.arrows[0].startBind, undefined);
  assert.deepEqual([B.board.arrows[0].x1, B.board.arrows[0].y1], [100, 0]);

  B = make();
  B.selectedItems = [{ kind: "arrow", id: "b" }, { kind: "arrow", id: "a" }];
  B.duplicateSelected();
  const [, , b2, a2] = B.board.arrows;
  assert.equal(b2.startBind.arrowId, a2.id);
  assert.deepEqual([b2.x1, b2.y1], [128, 28]);
  B.selectedItems = [{ kind: "arrow", id: "b" }];
  B.duplicateSelected();
  assert.equal(B.board.arrows.at(-1).startBind, undefined);
});

test("na animação, a ponta presa segue a seta que se move", () => {
  const B = setup([line("a", 0, 0, 200, 0), line("b", 100, 0, 100, 100, { startBind: { arrowId: "a", t: 0.5 } })]), pose = { arrows: new Map([["a", { y1: 60, y2: 60 }]]) };
  B.followPoseJoints(pose);
  assert.deepEqual([pose.arrows.get("b").x1, pose.arrows.get("b").y1], [100, 60]);
  assert.equal(B.board.arrows[1].y1, 0);
});
