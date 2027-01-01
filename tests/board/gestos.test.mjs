// Os gestos do mouse e os atalhos da Lousa: cada um faz o que promete, no lugar certo, e volta com um Desfazer.
//   node tests/board/gestos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMesa, alvo, bloco, plain, seta, sobre } from "./mesa.mjs";

const { B, por, evento, arrastar, clicar, teclar, soltarTecla, escolher, escolhidos, umPasso, fechar } = abrirMesa();
test.after(fechar);
const lugar = (id) => { const n = B.nodeById(id); return [n.x, n.y, n.w, n.h]; };
const pontas = (id) => { const a = B.arrowById(id); return [a.x1, a.y1, a.x2, a.y2]; };
const ligados = () => ({ nodes: [bloco("a", 100, 100), bloco("b", 400, 100)], arrows: [seta("s", 200, 130, 400, 130, { startBind: { nodeId: "a", rx: 1, ry: 0.5 }, endBind: { nodeId: "b", rx: 0, ry: 0.5 } })] });

/* ---------- mover ---------- */

test("arrastar um bloco o leva nos dois sentidos, e só a ponta presa nele vai junto", () => {
  por(ligados());
  umPasso(() => arrastar([150, 130], [180, 230], sobre("node", "a")), "arrastar");
  assert.deepEqual([lugar("a"), lugar("b")], [[130, 200, 100, 60], [400, 100, 100, 60]]);
  assert.deepEqual(pontas("s"), [230, 230, 400, 130]);
});

test("com zoom, o bloco acompanha o mouse: 100 px na tela são 50 na Lousa em 200%", () => {
  por({ nodes: [bloco("a", 100, 100)], viewport: { panX: 30, panY: 40, zoom: 2 } });
  arrastar([250, 260], [350, 200], sobre("node", "a"));
  assert.deepEqual(lugar("a"), [150, 70, 100, 60]);
});

test("setas, traços e desenhos técnicos também se arrastam", () => {
  por({ arrows: [seta("s", 0, 0, 100, 0)], strokes: [{ id: "t", points: [[0, 0], [10, 10]], colorId: "ink", width: 3 }], cadShapes: [{ id: "c", cadKind: "rect", x: 5, y: 5, w: 40, h: 20 }] });
  umPasso(() => arrastar([50, 0], [70, 30], sobre("arrow", "s")), "seta");
  umPasso(() => arrastar([5, 5], [25, 35], sobre("stroke", "t")), "traço");
  umPasso(() => arrastar([5, 5], [25, 35], sobre("cad", "c")), "desenho técnico");
  assert.deepEqual(pontas("s"), [20, 30, 120, 30]);
  assert.deepEqual(plain(B.board.strokes[0].points), [[20, 30], [30, 40]]);
  assert.deepEqual([B.board.cadShapes[0].x, B.board.cadShapes[0].y], [25, 35]);
});

test("com as guias ligadas, o bloco encaixa no alinhamento do vizinho", () => {
  const levar = () => { por({ nodes: [bloco("a", 0, 0), bloco("b", 300, 200)] }); B.alignGuidesEnabled = true; arrastar([10, 10], [10, 206], sobre("node", "a")); return lugar("a")[1]; };
  assert.equal(levar(), 200);
  const { x, y } = (() => { por({ nodes: [bloco("a", 0, 0)] }); B.alignGuidesEnabled = true; arrastar([10, 10], [23, 47], sobre("node", "a")); return B.nodeById("a"); })();
  assert.deepEqual([x, y], [13, 37], "sem vizinho, não há onde encaixar");
});

test("a seleção inteira, o grupo e o que está dentro de uma região vão juntos; o travado fica", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 200, 0), bloco("c", 400, 0, { locked: true }), bloco("d", 600, 0)] });
  escolher("a", "b", "c");
  umPasso(() => arrastar([10, 10], [20, 50], sobre("node", "a")), "seleção");
  assert.deepEqual(plain(B.board.nodes.map((n) => [n.x, n.y])), [[10, 40], [210, 40], [400, 0], [600, 0]]);

  por({ nodes: [bloco("a", 0, 0, { groupId: "g" }), bloco("b", 200, 0, { groupId: "g" })] });
  arrastar([10, 10], [20, 50], sobre("node", "a"));
  assert.deepEqual(plain(B.board.nodes.map((n) => [n.x, n.y])), [[10, 40], [210, 40]]);

  por({ nodes: [bloco("r", 0, 0, { type: "frame", w: 500, h: 400 }), bloco("dentro", 50, 50), bloco("fora", 700, 50)] });
  arrastar([5, 5], [15, 25], sobre("node", "r"));
  assert.deepEqual(plain(B.board.nodes.map((n) => [n.x, n.y])), [[10, 20], [60, 70], [700, 50]]);
});

test("um clique sem arrastar não move, não gasta o Desfazer nem apaga o passo anterior", () => {
  por({ nodes: [bloco("a", 0, 0)] });
  arrastar([20, 20], [80, 60], sobre("node", "a"));
  B.settleJournal();
  const passos = B.history.length;
  clicar(80, 60, sobre("node", "a"));
  assert.equal(B.history.length, passos);
  B.undo();
  assert.deepEqual(lugar("a"), [0, 0, 100, 60]);
});

/* ---------- redimensionar e girar ---------- */

test("cada alça muda o lado dela e deixa o oposto parado", () => {
  const casos = { e: [[40, 30], [100, 100, 140, 60]], w: [[-40, 30], [60, 100, 140, 60]], s: [[30, 40], [100, 100, 100, 100]], n: [[30, -40], [100, 60, 100, 100]], se: [[40, 30], [100, 100, 140, 90]], nw: [[-40, -30], [60, 70, 140, 90]], ne: [[40, -30], [100, 70, 140, 90]], sw: [[-40, 30], [60, 100, 140, 90]] };
  for (const [dir, [[dx, dy], esperado]] of Object.entries(casos)) {
    por({ nodes: [bloco("a", 100, 100)] });
    umPasso(() => arrastar([500, 500], [500 + dx, 500 + dy], alvo({ "data-resize-handle": { nodeId: "a", resizeHandle: dir } })), dir);
    assert.deepEqual(lugar("a"), esperado, dir);
  }
});

test("redimensionar leva a seta presa, a imagem guarda a proporção e nada fica do avesso", () => {
  por(ligados());
  umPasso(() => arrastar([200, 160], [260, 200], alvo({ "data-resize-handle": { nodeId: "a", resizeHandle: "se" } })), "com seta");
  assert.deepEqual(pontas("s"), [260, 150, 400, 130]);

  por({ nodes: [bloco("i", 0, 0, { type: "image", w: 200, h: 100, aspectRatio: 2 })] });
  arrastar([200, 100], [300, 110], alvo({ "data-resize-handle": { nodeId: "i", resizeHandle: "se" } }));
  const [, , w, h] = lugar("i");
  assert.ok(w > 200 && Math.abs(w / h - 2) < 0.02, `${w} × ${h}`);

  por({ nodes: [bloco("a", 100, 100)] });
  arrastar([200, 160], [-900, -900], alvo({ "data-resize-handle": { nodeId: "a", resizeHandle: "se" } }));
  const [x, y, menorW, menorH] = lugar("a");
  assert.ok(x === 100 && y === 100 && menorW > 0 && menorH > 0);
});

test("num bloco girado, o lado oposto à alça continua parado", () => {
  por({ nodes: [bloco("a", 100, 100, { angle: 90 })] });
  // Girado em 90°, o lado direito do bloco aponta para baixo, e o esquerdo está em (150, 80)
  arrastar([150, 180], [150, 220], alvo({ "data-resize-handle": { nodeId: "a", resizeHandle: "e" } }));
  const n = B.nodeById("a");
  assert.deepEqual([n.w, n.h, n.x + n.w / 2, n.y + n.h / 2 - n.w / 2], [140, 60, 150, 80]);
});

test("girar trava nos ângulos retos, leva a seta presa e volta com Desfazer", () => {
  por(ligados());
  escolher("a");
  const centro = [150, 130];
  umPasso(() => {
    B.startRotateSelection(evento(centro[0], centro[1] - 80));
    assert.equal(B.interaction?.mode, "rotate-selection");
    for (const graus of [30, 60, 89]) B.onViewportPointerMove(evento(centro[0] + 80 * Math.sin(graus * Math.PI / 180), centro[1] - 80 * Math.cos(graus * Math.PI / 180)));
    B.onViewportPointerUp(evento(230, 130));
  }, "girar");
  assert.equal(B.nodeById("a").angle, 90);
  assert.deepEqual(pontas("s"), [150, 180, 400, 130], "a porta da direita foi para baixo");
});

/* ---------- setas ---------- */

test("criar uma seta de cada estilo entre dois blocos: ela nasce presa e fica selecionada", () => {
  for (const estilo of ["solid", "elbow", "curved", "dashed", "line", "labeled"]) {
    por({ nodes: [bloco("a", 100, 100), bloco("b", 400, 100)] });
    B.activeTool = "arrow";
    B.arrowStyle = estilo;
    umPasso(() => arrastar([200, 130], [400, 130]), estilo);
    const [a] = B.board.arrows;
    assert.deepEqual([B.board.arrows.length, a.startBind?.nodeId, a.endBind?.nodeId], [1, "a", "b"], estilo);
    assert.deepEqual(pontas(a.id), [200, 130, 400, 130], estilo);
    assert.equal(a.style, estilo === "line" ? "solid" : estilo);
    assert.equal(!!a.noHead, estilo === "line");
  }
  assert.equal(escolhidos().length, 0, "depois de refazer, nada fica selecionado");
  B.activeTool = "arrow";
  B.arrowStyle = "solid";
  arrastar([600, 400], [700, 400]);
  assert.deepEqual(escolhidos(), [B.board.arrows.at(-1).id]);
  arrastar([600, 500], [604, 500]);
  assert.equal(B.board.arrows.length, 2, "um tremor da mão não cria uma seta");
});

test("a ponta de uma seta vai para onde é levada, prende em um bloco e se solta dele", () => {
  por({ nodes: [bloco("b", 400, 100)], arrows: [seta("s", 0, 0, 200, 0)] });
  const ponta = (qual) => alvo({ "data-arrow-endpoint": { arrowId: "s", arrowEndpoint: qual } });
  umPasso(() => arrastar([200, 0], [300, 290], ponta("end")), "ponta");
  assert.deepEqual(pontas("s"), [0, 0, 300, 290]);
  umPasso(() => arrastar([0, 0], [20, 250], ponta("start")), "começo");
  assert.deepEqual(pontas("s"), [20, 250, 300, 290]);
  arrastar([300, 290], [400, 130], ponta("end"));
  assert.equal(B.arrowById("s").endBind.nodeId, "b");
  arrastar([400, 130], [300, 290], ponta("end"));
  assert.equal(B.arrowById("s").endBind, undefined);
});

test("quina, cotovelo e curva vão para onde o mouse leva", () => {
  const mexer = (extra, de, ate, partes) => { por({ arrows: [seta("s", 0, 0, 200, 100, extra)] }); umPasso(() => arrastar(de, ate, alvo(partes)), Object.keys(partes)[0]); return plain(B.arrowById("s")); };
  assert.deepEqual(mexer({ style: "elbow", waypoints: [{ x: 100, y: 0 }] }, [100, 0], [120, 80], { "data-arrow-waypoint": { arrowId: "s", arrowWaypoint: "0" } }).waypoints, [{ x: 120, y: 80 }]);
  assert.equal(mexer({ style: "elbow", elbowAxis: "h", elbowPos: 0.5 }, [100, 50], [150, 50], { "data-arrow-elbow": { arrowElbow: "s" } }).elbowPos, 0.75);
  assert.deepEqual(mexer({ style: "curved", curvePoints: [{ x: 60, y: 90 }] }, [60, 90], [70, 20], { "data-arrow-curvepoint": { arrowId: "s", arrowCurvepoint: "0" } }).curvePoints, [{ x: 70, y: 20 }]);
  const curva = mexer({ style: "curved" }, [100, 50], [100, 90], { "data-arrow-curve": { arrowCurve: "s" } });
  assert.deepEqual([curva.curveDx, curva.curveDy], [0, 80], "a curva passa pelo mouse: o desvio é o dobro da distância ao meio");
});

/* ---------- selecionar e apagar ---------- */

test("clique, Shift+clique e clique no vazio", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 300, 0)] });
  clicar(20, 20, sobre("node", "a"));
  assert.deepEqual(escolhidos(), ["a"]);
  clicar(320, 20, sobre("node", "b"), { shiftKey: true });
  assert.deepEqual(escolhidos(), ["a", "b"]);
  clicar(20, 20, sobre("node", "a"), { shiftKey: true });
  assert.deepEqual(escolhidos(), ["b"]);
  clicar(600, 600);
  assert.deepEqual(escolhidos(), []);
});

test("a caixa pega o que está nela e, com Shift, soma ao que já estava", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 300, 300), bloco("c", 900, 900)] });
  arrastar([280, 280], [500, 500]);
  assert.deepEqual(escolhidos(), ["b"]);
  escolher("a");
  arrastar([280, 280], [500, 500], alvo(), { shiftKey: true });
  assert.deepEqual(escolhidos(), ["a", "b"]);
});

test("a borracha apaga o de cima, solta as setas dele e poupa o travado", () => {
  por(ligados());
  B.board.nodes.push(bloco("cima", 110, 110));
  B.renderNodesAndSvg();
  B.resetHistory();
  B.settleJournal();
  B.activeTool = "erase";
  umPasso(() => clicar(150, 140, sobre("node", "cima")), "borracha");
  assert.deepEqual(plain(B.board.nodes.map((n) => n.id)), ["a", "b"]);
  B.activeTool = "erase";
  clicar(150, 115, sobre("node", "a"));
  assert.deepEqual(plain(B.board.nodes.map((n) => n.id)), ["b"]);
  assert.equal(B.board.arrows.length, 1);
  assert.equal(B.arrowById("s").startBind, undefined);
  B.nodeById("b").locked = true;
  clicar(450, 115, sobre("node", "b"));
  assert.equal(B.board.nodes.length, 1);
});

/* ---------- tela ---------- */

test("a mão, o espaço, o botão do meio e o direito movem a tela, sem mexer na Lousa", () => {
  const casos = { mão: [() => { B.activeTool = "pan"; }, {}], espaço: [() => { B.spaceHeld = true; }, {}], meio: [() => {}, { button: 1 }], direito: [() => {}, { button: 2 }] };
  for (const [nome, [preparar, extra]] of Object.entries(casos)) {
    por({ nodes: [bloco("a", 0, 0)] });
    preparar();
    arrastar([300, 300], [340, 370], alvo(), extra);
    assert.deepEqual([B.board.viewport.panX, B.board.viewport.panY, B.board.viewport.zoom], [40, 70, 1], nome);
    assert.deepEqual(lugar("a"), [0, 0, 100, 60], nome);
  }
});

test("a roda aproxima e afasta mantendo o ponto sob o mouse; travado, não muda", () => {
  por({ nodes: [bloco("a", 0, 0)], viewport: { panX: 15, panY: -20, zoom: 1 } });
  const rodar = (deltaY) => B.onViewportWheel({ target: alvo(), deltaMode: 0, deltaX: 0, deltaY, clientX: 300, clientY: 200, preventDefault() {} });
  const antes = B.screenToWorld(300, 200);
  rodar(-100);
  assert.ok(B.board.viewport.zoom > 1.05);
  rodar(100);
  rodar(100);
  assert.ok(B.board.viewport.zoom < 0.95);
  const depois = B.screenToWorld(300, 200), { zoom } = B.board.viewport;
  assert.ok(Math.hypot(antes.x - depois.x, antes.y - depois.y) < 1e-6);
  B.zoomLocked = true;
  rodar(-100);
  B.zoomLocked = false;
  assert.equal(B.board.viewport.zoom, zoom);
});

/* ---------- atalhos ---------- */

test("Delete, Ctrl+Z, Ctrl+Y e Ctrl+Shift+Z", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 200, 0)] });
  const quantos = () => B.board.nodes.length;
  for (const tecla of ["Delete", "Backspace"]) {
    escolher("a");
    teclar(tecla);
    assert.equal(quantos(), 1, tecla);
    teclar("z", { ctrlKey: true });
    assert.equal(quantos(), 2);
  }
  teclar("y", { ctrlKey: true });
  assert.equal(quantos(), 1);
  teclar("z", { ctrlKey: true });
  teclar("Z", { ctrlKey: true, shiftKey: true });
  assert.equal(quantos(), 1);
});

test("Ctrl+C e Ctrl+V copiam, Ctrl+G agrupa e Ctrl+Shift+G desagrupa", () => {
  por({ nodes: [bloco("a", 0, 0, { text: "oi" }), bloco("b", 200, 0)] });
  escolher("a");
  teclar("c", { ctrlKey: true });
  teclar("v", { ctrlKey: true });
  assert.equal(B.board.nodes.length, 3);
  const copia = B.board.nodes[2];
  assert.ok(copia.text === "oi" && copia.id !== "a" && (copia.x !== 0 || copia.y !== 0));
  escolher("a", "b");
  teclar("g", { ctrlKey: true });
  const [a, b, c] = B.board.nodes;
  assert.ok(a.groupId && a.groupId === b.groupId && a.groupId !== c.groupId);
  escolher("a", "b");
  teclar("G", { ctrlKey: true, shiftKey: true });
  assert.deepEqual([a.groupId ?? null, b.groupId ?? null], [null, null]);
});

test("Ctrl+] e Ctrl+[ mudam a ordem, com Shift até o fim", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 10, 0), bloco("c", 20, 0)] });
  const ordem = () => [...B.board.nodes].sort((p, q) => B.depthReader()("node", p) - B.depthReader()("node", q)).map((n) => n.id).join("");
  escolher("a");
  for (const [tecla, shiftKey, esperado] of [["]", false, "bac"], ["}", true, "bca"], ["[", false, "bac"], ["{", true, "abc"]]) {
    teclar(tecla, { ctrlKey: true, shiftKey });
    assert.equal(ordem(), esperado, tecla);
  }
});

test("V, A e P trocam a ferramenta, o Shift a troca só enquanto apertado, e o Esc tira a seleção", () => {
  por({ nodes: [bloco("a", 0, 0)] });
  for (const [tecla, ferramenta] of [["a", "arrow"], ["p", "draw"], ["v", "select"], ["P", "draw"]]) { teclar(tecla); assert.equal(B.activeTool, ferramenta, tecla); }
  teclar("Shift");
  assert.equal(B.activeTool, "select");
  soltarTecla("Shift");
  assert.equal(B.activeTool, "draw");
  teclar(" ");
  assert.equal(B.spaceHeld, true);
  soltarTecla(" ");
  assert.equal(B.spaceHeld, false);
  B.activeTool = "select";
  escolher("a");
  teclar("Escape");
  assert.deepEqual(escolhidos(), []);
});

test("escrevendo em um campo ou em outra aba, os atalhos não mexem na Lousa", () => {
  const { B: outra, ctx, por: p, teclar: t, escolher: e } = abrirMesa();
  p({ nodes: [bloco("a", 0, 0)] });
  e("a");
  ctx.document.activeElement = { tagName: "TEXTAREA", closest: () => null };
  t("Delete");
  t("p");
  ctx.document.activeElement = null;
  ctx.APP.activeTab = "leitor";
  t("Delete");
  t("p");
  assert.deepEqual([outra.board.nodes.length, outra.activeTool], [1, "select"]);
  outra.resetHistory();
});
