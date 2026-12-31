// Pontas de setas e retas presas no corpo de outra seta
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa } from "./carga.mjs";

function setup(arrows, nodes = []) {
  const { B } = abrirLousa();
  B.board = { board_id: "b", nodes, arrows, strokes: [], cadShapes: [], animations: [], viewport: { panX: 0, panY: 0, zoom: 1 } };
  B.snapEnabled = false;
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

test("arrastar uma seta não deixa cópia solta na tela (o fantasma que não se apagava)", (t) => {
  const { B, document, slices } = abrirLousa();
  t.after(() => { B.interaction = null; B.resetHistory(); }); // o diário espera o gesto acabar; aberto, seguraria o processo
  // Uma página que lembra o que está nela
  const naPagina = new Set(), criar = () => {
    const el = { style: {}, dataset: {}, children: [], appendChild: (filho) => el.children.push(filho), remove: () => naPagina.delete(el), replaceWith: (novo) => { if (naPagina.delete(el)) naPagina.add(novo); } };
    return el;
  };
  document.createDocumentFragment = criar;
  slices.appendChild = (folhas) => folhas.children.forEach((el) => naPagina.add(el));
  B.makeElements = (htmls) => htmls.map(criar);
  B.board = { board_id: "b", nodes: [], arrows: [line("a", 0, 0, 200, 0), line("b", 100, 0, 100, 100, { startBind: { arrowId: "a", t: 0.5 } })], strokes: [], cadShapes: [], animations: [], viewport: { panX: 0, panY: 0, zoom: 1 } };
  B.renderNodesAndSvg();
  assert.equal(naPagina.size, 2);
  for (const id of ["b", "a"]) {
    B.selectedItems = [];
    B.beginSelectionDrag({ pointerId: 1, clientX: 0, clientY: 0 }, "arrow", id);
    for (const passo of [10, 25, 40]) {
      B.interaction.moved = true;
      B.shiftSelection(B.interaction, passo, passo);
      assert.equal(naPagina.size, 2, `arrastando ${id}`);
      for (const um of B._live.arrow.values()) assert.ok(naPagina.has(um.el), `a seta ${um.id} que a Lousa conhece é a que está na tela`);
    }
  }
});
