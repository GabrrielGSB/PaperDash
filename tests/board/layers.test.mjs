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

test("ordem da seleção: um passo, até o fim, com o grupo junto e com Desfazer", (t) => {
  const { B, order } = setup({ nodes: [node("a"), node("b"), node("c"), node("d")] });
  t.after(() => B.resetHistory());
  const pick = (id) => { B.selectedItems = [{ kind: "node", id }]; };
  pick("a");
  B.arrangeSelected("forward");
  assert.equal(order(), "b a c d");
  B.arrangeSelected("front");
  assert.equal(order(), "b c d a");
  B.arrangeSelected("front");
  assert.equal(B.history.length, 2, "já estava na frente: nada a desfazer");
  B.arrangeSelected("backward");
  assert.equal(order(), "b c a d");
  B.arrangeSelected("back");
  assert.equal(order(), "a b c d");
  for (const id of ["c", "d"]) B.board.nodes.find((n) => n.id === id).groupId = "g";
  pick("a");
  B.arrangeSelected("forward");
  B.arrangeSelected("forward");
  assert.equal(order(), "b c d a", "o grupo é passado por inteiro");
  B.selectedItems = ["c", "d"].map((id) => ({ kind: "node", id }));
  B.arrangeSelected("front");
  assert.equal(order(), "b a c d", "o grupo se move junto");
  B.undo();
  assert.equal(order(), "b c d a");
});

test("um passo passa pelo que está por cima, não por um vizinho distante", (t) => {
  const { B, order } = setup({ nodes: [node("a"), node("longe", { x: 900 }), node("sobre")] });
  t.after(() => B.resetHistory());
  B.selectedItems = [{ kind: "node", id: "a" }];
  B.arrangeSelected("forward");
  assert.equal(order(), "longe sobre a");
});

test("o nome do grupo vale para todos, some ao desagrupar e pode ser desfeito", (t) => {
  const { B } = setup({ nodes: [node("a", { groupId: "g" }), node("b", { groupId: "g" })] });
  t.after(() => B.resetHistory());
  B.renameGroup("g", "  Meu grupo ");
  assert.deepEqual(plain(B.board.nodes.map((n) => n.groupLabel)), ["Meu grupo", "Meu grupo"]);
  B.undo();
  assert.deepEqual(plain(B.board.nodes.map((n) => n.groupLabel ?? null)), [null, null]);
  B.redo();
  B.selectedItems = [{ kind: "node", id: "a" }, { kind: "node", id: "b" }];
  B.ungroupSelected();
  assert.deepEqual(plain(B.board.nodes.map((n) => [n.groupId ?? null, n.groupLabel ?? null])), [[null, null], [null, null]]);
});

test("um membro escolhido sozinho anda só dentro do grupo", (t) => {
  const { B, order } = setup({ nodes: [node("a"), node("g1", { groupId: "g" }), node("g2", { groupId: "g" }), node("z")] });
  t.after(() => B.resetHistory());
  B.selectedItems = [{ kind: "node", id: "g1" }];
  B.arrangeSelected("front");
  assert.equal(order(), "a g2 g1 z");
  assert.equal(B.planArrange("front").length, 0, "já está na frente do grupo");
  B.arrangeSelected("back");
  assert.equal(order(), "a g1 g2 z");
});

test("a janela de camadas mostra o grupo, fechado ou aberto, no lugar do membro mais alto", () => {
  const { B, ctx } = abrirLousa();
  B.board = { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [node("a", { groupId: "g" }), node("b"), node("c", { groupId: "g" })], arrows: [], strokes: [], cadShapes: [], animations: [] };
  B.renderNodesAndSvg();
  const win = ctx.BoardLayers, items = win.itemsTopDown();
  win.groups = win.groupsOf(items);
  assert.equal(win.groups.get("g").name, "Grupo 1");
  const resumo = () => plain(win.rowsOf(items).map((r) => (r.mine ? `[${r.gid}]` : `${r.child ? "-" : ""}${r.item.id}`)));
  assert.deepEqual(resumo(), ["[g]", "b"]);
  win.opened.add("g");
  assert.deepEqual(resumo(), ["[g]", "-c", "-a", "b"]);
  const html = win.rowsHTML(win.rowsOf(items));
  assert.ok(html.includes('data-group="g"') && html.includes('data-child="g"'));
});

test("o item Ordem entra na roda com seleção, também num menu já arrumado, e a página diz o que está no limite", () => {
  const { B } = setup({ nodes: [node("a"), node("b")] });
  const ids = (page) => plain(B.getRadialMenuItems(page).map((i) => i.id));
  assert.ok(!ids("main").includes("page:order"));
  B.selectedItems = [{ kind: "node", id: "a" }];
  assert.ok(ids("main").includes("page:order"));
  B._radialMenuConfigCache = { sections: { main: { items: ["tool:select"], maxItems: 1 } } };
  assert.deepEqual(ids("main"), ["tool:select", "link:new", "page:order"]);
  assert.deepEqual(ids("order"), ["order:front", "order:forward", "order:back", "order:backward"]);
  assert.deepEqual(plain(B.getRadialMenuItems("order").map((i) => i.disabled)), [false, false, true, true]);
});

test("conta-gotas: as capturadas entram entre as normais e o +, sem repetir, e podem ser apagadas", () => {
  const { B, ctx } = abrirLousa();
  B.board = { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [] };
  const ids = () => plain(B.strokeColorItems().map((i) => i.id));
  assert.ok(!ids().includes("stroke-dropper"), "sem o navegador oferecer, não há item");
  let list = ["#123456", "#abcdef"];
  ctx.ColorPicker = { canPick: true, DROPPER: "<path/>", captured: () => list, forget: (hex) => { list = list.filter((c) => c !== hex); } };
  assert.deepEqual(ids().slice(-4), ["captured:#123456", "captured:#abcdef", "stroke-add", "stroke-dropper"]);
  assert.deepEqual(plain(B.arcTail()), ["#123456", "#abcdef", "+", "dropper"]);
  list = [B.colorSwatch(B.elementColors[0]), "#abcdef"];
  assert.deepEqual(plain(B.arcTail()), ["#abcdef", "+", "dropper"], "igual a uma normal não repete");
  B.forgetColor("#abcdef");
  assert.deepEqual(plain(B.arcTail()), ["+", "dropper"]);
  list = Array.from({ length: 8 }, (_, i) => `#00000${i}`);
  B.strokeColors = Array.from({ length: 9 }, () => "ink");
  const { shown, hidden, all } = B.radialCaptured("draw");
  assert.deepEqual([shown.length, hidden, all.length, shown.at(-1)], [3, true, 8, "#000007"], "na roda cheia, entram as mais novas");
  assert.equal(ids().length, B.RADIAL_MAX);
  B.strokeColors = ["ink"];
  const before = B.strokeColors.length;
  B.applyPickedColor("draw", "#123456");
  assert.equal(B.drawColorId, "#123456");
  assert.equal(B.strokeColors.length, before);
});

test("seta presa a bloco fica atrás dele por padrão, entra sob o preenchimento e aceita ordem manual", (t) => {
  const n1 = node("n1", { x: 100, y: 100, w: 200, h: 80, type: "rect", color: "blue" });
  const n2 = node("n2", { x: 450, y: 100, w: 200, h: 80, type: "rect", color: "green" });
  const a1 = { id: "a1", x1: 296, y1: 104, x2: 454, y2: 104, colorId: "ink", style: "curved", width: 2.5, startBind: { nodeId: "n1", rx: 1, ry: 0 }, endBind: { nodeId: "n2", rx: 0, ry: 0 } };
  const { B } = setup({ nodes: [n1, n2], arrows: [a1] });
  t.after(() => B.resetHistory());

  // 1. Profundidade padrão: atrás dos blocos ligados (perto e longe)
  const depth = B.depthReader();
  assert.ok(depth("arrow", a1) < depth("node", n1));
  assert.ok(depth("arrow", a1) < depth("node", n2));
  B._order = null;
  const farIds = B.farOrder().map((e) => e.id);
  assert.ok(farIds.indexOf("a1") < farIds.indexOf("n1"));

  // 2. Canto arredondado do retângulo encosta na curva do border-radius (~4px para dentro)
  const [bx, by] = B.nodeBindPoint(n1, 1, 0);
  assert.ok(bx < n1.x + n1.w && bx > n1.x + n1.w - 6);
  assert.ok(by > n1.y && by < n1.y + 6);

  // 3. Origem entra atrás do bloco; ponta com cabeça não entra (fica visível); linha sem cabeça entra nas duas
  const inStart = B.boundArrowInsetPoint(a1, "startBind", false);
  assert.ok(Array.isArray(inStart) && inStart[0] < a1.x1 && inStart[1] > a1.y1);
  assert.equal(B.boundArrowInsetPoint(a1, "endBind", false), null, "cabeça de seta não se esconde atrás do bloco");
  assert.ok(Array.isArray(B.boundArrowInsetPoint(a1, "endBind", true)), "linha sem cabeça entra nas duas pontas");
  const htmlCurva = B.arrowHTML(a1);
  assert.ok(htmlCurva.includes(`M ${inStart[0]} ${inStart[1]} L ${a1.x1} ${a1.y1}`));

  // 4. Bloco sem fundo ou transparente não recebe prolongamento interno
  n1.noFill = true;
  assert.equal(B.boundArrowInsetPoint(a1, "startBind", false), null);
  n1.noFill = false;
  n1.fillOpacity = 0.5;
  assert.equal(B.boundArrowInsetPoint(a1, "startBind", false), null);
  n1.fillOpacity = 1;

  // 5. Trazer para a frente manualmente coloca a seta na frente e desativa o prolongamento interno; Desfazer reverte
  B.selectedItems = [{ kind: "arrow", id: "a1" }];
  B.arrangeSelected("front");
  assert.equal(a1.manualOrder, true);
  assert.ok(B.depthReader()("arrow", a1) > B.depthReader()("node", n1));
  assert.equal(B.boundArrowInsetPoint(a1, "startBind", false), null);
  B.undo();
  assert.ok(!a1.manualOrder);
  assert.ok(B.depthReader()("arrow", a1) < B.depthReader()("node", n1));
});
