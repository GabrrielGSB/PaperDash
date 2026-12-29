// Desempenho da Lousa: o que é aproveitado dá o mesmo resultado que refazer tudo, e o tempo não cresce com o tamanho dela.
// Os limites de tempo são folgados: só acusam quando a conta volta a crescer sem controle.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa, medir, montar, sorteio } from "./carga.mjs";

const { B, ctx } = abrirLousa();

/* ---------- valores dos blocos de C/C++ ---------- */

const TIPOS = Object.keys(B.SHAPE_DEFS).filter((t) => t.startsWith("cpp") && !/random|group|stdin|global|class|struct|^cpp$/.test(t));

// Um fluxo sorteado, com subfluxos dentro e, se pedido, ciclos
function fluxo(rnd, ciclos, nivel = 0) {
  const n = 5 + Math.floor(rnd() * 6), nodes = [], arrows = [];
  for (let i = 0; i < n; i++) {
    const type = i === 0 ? "cpp-input" : i === n - 1 && !nivel ? "cpp-output" : !nivel && rnd() < 0.2 ? "cpp-group" : TIPOS[Math.floor(rnd() * TIPOS.length)], def = B.SHAPE_DEFS[type] || { defaultW: 300, defaultH: 200 };
    const node = { id: `n${nivel}_${i}`, type, x: i * 300, y: 0, w: def.defaultW, h: def.defaultH, text: type === "cpp-input" ? `int a = ${1 + Math.floor(rnd() * 9)};\nint b = 3;` : type === "cpp-func" ? "int f(int x, int y) {\n return x + y;\n}" : "" };
    if (type === "cpp-group") { const dentro = fluxo(rnd, false, 1); Object.assign(node, { innerNodes: dentro.nodes, innerArrows: dentro.arrows, groupName: "G" }); }
    nodes.push(node);
  }
  B.board = { nodes, arrows, strokes: [], cadShapes: [] };
  nodes.forEach((node, i) => {
    for (const a of B.getNodeAnchors(node).filter((p) => p.kind === "in" || p.kind === "inout")) {
      const from = nodes[Math.floor(rnd() * (ciclos && rnd() < 0.3 ? n : Math.max(1, i)))], outs = from === node ? [] : B.getNodeAnchors(from).filter((p) => p.kind === "out" || p.kind === "inout"), s = outs[Math.floor(rnd() * outs.length)];
      if (s) arrows.push({ id: `a${nivel}_${arrows.length}`, x1: 0, y1: 0, x2: 9, y2: 9, startBind: { nodeId: from.id, portId: s.portId, rx: s.rx, ry: s.ry }, endBind: { nodeId: node.id, portId: a.portId, rx: a.rx, ry: a.ry } });
    }
  });
  return B.board;
}

test("guardar o valor de cada porta dá o mesmo que calcular tudo de novo, com ciclos e subfluxos", () => {
  const passe = B.withCppPass, semMemoria = { get: () => ({ has: () => false, set() {} }), set() {} };
  const semGuardar = (fn) => passe.call(B, () => { B._cppPass.values = semMemoria; return fn(); });
  for (let seed = 1; seed <= 200; seed++) {
    B.board = fluxo(sorteio(seed * 7919), seed % 3 === 0);
    const saidas = B.board.nodes.filter((n) => n.type === "cpp-output");
    for (const n of saidas) assert.deepEqual(B.evaluateCppOutputNode(n.id), semGuardar(() => B.evaluateCppOutputNode(n.id)), `fluxo ${seed}`);
  }
});

test("uma corrente longa de blocos calcula e monta o programa sem travar", () => {
  B.board = montar("corrente", 14, B);
  assert.equal(B.evaluateCppOutputNode("node_13").items[0].value, "26624"); // (10 + 3) × 2¹¹: cada operação soma a anterior com ela mesma
  B.board = montar("corrente", 300, B);
  assert.ok(medir(() => B.evaluateCppOutputNode("node_299")) < 100);
  const saidas = B.board.nodes.filter((n) => n.type === "cpp-output");
  assert.ok(medir(() => B.buildCppFlowProgram(saidas)) < 200);
  const { code } = B.buildCppFlowProgram(saidas);
  assert.ok(code.length < 500000, `programa com ${code.length} letras`);
  // Cada variável criada é declarada antes de ser usada
  const nomes = [...code.matchAll(/auto (__pd_val_\d+) =/g)].map((m) => m[1]);
  assert.ok(nomes.length > 10);
  nomes.forEach((nome) => assert.ok(code.indexOf(`auto ${nome} =`) === code.indexOf(nome) - 5));
});

test("programa pequeno continua sem variáveis a mais", () => {
  B.board = montar("corrente", 5, B);
  assert.ok(!B.buildCppFlowProgram(B.board.nodes.filter((n) => n.type === "cpp-output")).code.includes("__pd_val_"));
});

test("pilha ou fila ligada a uma saída não derruba o desenho da Lousa", () => {
  B.board = { viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [{ id: "p", type: "cpp-adapter", x: 0, y: 0, w: 260, h: 160, adapterLiteral: "{10, 20, 30}" }, { id: "s", type: "cpp-output", x: 400, y: 0, w: 260, h: 160 }], arrows: [], strokes: [], cadShapes: [], animations: [] };
  const saida = B.getNodeAnchors(B.board.nodes[0]).find((a) => a.kind === "out");
  B.board.arrows.push({ id: "a", x1: 0, y1: 0, x2: 1, y2: 1, startBind: { nodeId: "p", portId: saida.portId }, endBind: { nodeId: "s", portId: "in_0" } });
  assert.match(B.evaluateCppOutputNode("s").items[0].value, /10/);
  B.renderNodesAndSvg();
});

/* ---------- animação e apresentação ---------- */

test("a apresentação calcula cada quadro sem percorrer a Lousa por faixa", () => {
  B.board = montar("animada", 5000);
  const plano = ctx.BoardAnimCore.planSlideSteps(B.board.animations[0].tracks);
  B._presentAnim = { stepCursor: 0, runningGroup: "enter", runningStartTs: 0, contStartTs: 0, plan: plano };
  const pose = B._evalPresentationPose(750);
  assert.ok(pose.nodes.size > 0);
  assert.ok(medir(() => B._evalPresentationPose(750)) < 15);
  B._presentAnim = null;
});

test("setas presas a dois blocos animados seguem os dois na apresentação", () => {
  const bloco = (id, x) => ({ id, type: "rect", x, y: 0, w: 100, h: 100 }), faixa = (id, prop, v) => ({ track: { id: `t${id}${prop}`, target: { kind: "node", id }, keys: [{ t: 0, prop, v: 0 }, { t: 1, prop, v }] }, offset: 0, duration: 1 });
  B.board = { nodes: [bloco("a", 0), bloco("b", 300)], arrows: [{ id: "s", x1: 100, y1: 50, x2: 300, y2: 50, startBind: { nodeId: "a", rx: 1, ry: 0.5 }, endBind: { nodeId: "b", rx: 0, ry: 0.5 } }], strokes: [], cadShapes: [], animations: [] };
  B._presentAnim = { stepCursor: 0, runningGroup: null, contStartTs: 0, plan: { enterGroup: { items: [faixa("a", "dy", 40), faixa("b", "dy", 80), faixa("a", "opacity", 1)], totalDuration: 1 }, steps: [], continuous: [] } };
  const seta = B._evalPresentationPose(5000).arrows.get("s");
  assert.deepEqual([seta.y1, seta.y2], [90, 130]);
  B._presentAnim = null;
});

/* ---------- desfazer ---------- */

const foto = () => JSON.stringify([B.board.nodes, B.board.arrows, B.board.strokes, B.board.cadShapes, B.board.layers || [], B.board.animations || []]);

test("500 ações sorteadas: desfazer e refazer passam pelos mesmos estados", () => {
  const rnd = sorteio(99), um = (list) => list[Math.floor(rnd() * list.length)];
  B.board = { ...montar("misturada", 120), board_id: "h" };
  B.resetHistory();
  B.HISTORY_MAX = 600;
  B.ensureDepth();
  B.selectedItems = [];
  const antes = [], gesto = { closest: () => null };
  const agir = [
    () => { const n = um(B.board.nodes); B.pushHistory(); n.text = `t${rnd()}`; B.scheduleSave(); },
    () => { const s = um(B.board.strokes); if (!s) return; B.pushHistory(); s.colorId = um(["ink", "red", "blue"]); s.width = 1 + Math.floor(rnd() * 9); B.scheduleSave(); },
    () => B.commitStroke({ points: [[rnd() * 900, 10], [40, 60], [90, 20], [120, 90]], colorId: "ink", width: 3, zoom: 1 }),
    () => { const n = um(B.board.nodes); B.selectedItems = []; B.beginSelectionDrag({ clientX: 0, clientY: 0, target: gesto, pointerId: 1 }, "node", n.id); const it = B.interaction; it.moved = true; B.shiftSelection(it, Math.round(rnd() * 200) + 1, 7); B.interaction = null; B.scheduleSave(true); },
    () => { B.selectedItems = [um([...B.board.nodes.map((n) => ({ kind: "node", id: n.id })), ...B.board.arrows.map((a) => ({ kind: "arrow", id: a.id }))])]; B.deleteSelected(); },
    () => { B.selectedItems = [{ kind: "node", id: um(B.board.nodes).id }, { kind: "node", id: um(B.board.nodes).id }]; B.duplicateSelected(); },
    () => { const n = um(B.board.nodes); B.eraseAtClient(n.x + 5, n.y + 5, {}); },
    () => { B.addLayer(); },
    () => { const l = um(B.layers()); B.toggleLayer(l.id, "locked"); B.toggleLayer(l.id, "locked"); }
  ];
  for (let i = 0; i < 500; i++) {
    const passos = B.history.length, era = foto();
    um(i % 40 === 39 ? agir : agir.slice(0, 7))();
    B.settleJournal();
    B.selectedItems = [];
    // Uma ação pode não mudar nada (borracha no vazio) ou fazer dois passos (travar e destravar)
    if (foto() !== era && B.history.length > passos) antes.push(era);
    if (B.history.length > passos + 1) antes.push(null);
  }
  const fim = foto(), vistos = [];
  let guarda = 0;
  while (B.history.length && guarda++ < 700) { vistos.push(foto()); B.undo(); }
  assert.ok(foto() === antes[0], "desfazer tudo volta ao começo");
  const conhecidos = new Set(vistos);
  for (const estado of antes.slice(1)) if (estado) assert.ok(conhecidos.has(estado), "todo estado do caminho é visitado");
  guarda = 0;
  while (B.redoStack.length && guarda++ < 700) B.redo();
  assert.ok(foto() === fim, "refazer tudo volta ao fim");
  B.HISTORY_MAX = 40;
});

test("o Desfazer guarda só o que mudou, e uma mudança nova invalida o refazer", () => {
  B.board = { ...montar("misturada", 5000), board_id: "g" };
  B.resetHistory();
  B.renderNodesAndSvg();
  for (let i = 0; i < 30; i++) B.commitStroke({ points: [[i, 10], [40, 60], [90, 20], [120, 90]], colorId: "ink", width: 3, zoom: 1 });
  B.settleJournal();
  assert.ok(B.history.reduce((sum, step) => sum + step.chars, 0) < 20000);
  assert.ok(medir(() => B.commitStroke({ points: [[1, 10], [40, 60], [90, 20], [120, 90]], colorId: "ink", width: 3, zoom: 1 }), 5) < 5);
  B.undo();
  assert.equal(B.redoStack.length, 1);
  B.board.nodes[0].text = "outro";
  B.scheduleSave();
  B.redo();
  assert.equal(B.redoStack.length, 0);
  assert.equal(B.board.nodes[0].text, "outro");
});

/* ---------- gestos em uma lousa grande ---------- */

test("com 20 mil elementos, cada passo do arraste, da borracha e do laço continua leve", () => {
  B.board = { ...montar("misturada", 20000), board_id: "k" };
  B.resetHistory();
  B.selectedItems = [];
  B.renderNodesAndSvg();
  assert.ok(B._live.node.size < 200, "só o que está à vista fica na página");
  const e = { clientX: 300, clientY: 100, target: { closest: () => null }, pointerId: 1, pointerType: "mouse", shiftKey: false };
  B.beginSelectionDrag(e, "node", "node_3");
  const it = B.interaction;
  let k = 0;
  assert.ok(medir(() => { B.interaction = it; B.onViewportPointerMove({ ...e, clientX: 320 + k++ }); }, 9) < 6);
  B.interaction = null;
  assert.ok(medir(() => B.eraseAtClient(9000, 9000, { pushed: true }), 5) < 4);
  assert.ok(medir(() => B.evaluateMarqueeSelection(0, 0, 900, 700), 5) < 4);
  B.selectedItems = [];
});

/* ---------- imagens e listas enormes ---------- */

test("listas enormes não dão erro ao achar o menor e o maior", () => {
  const grande = Array.from({ length: 300000 }, (_, i) => i);
  assert.deepEqual([...B.spanOf(grande)], [0, 299999]);
  assert.deepEqual({ ...B.boxOfPoints(grande.map((v) => [v, 1 - v])) }, { minX: 0, minY: -299998, maxX: 299999, maxY: 1 });
});

/* ---------- animação ---------- */

test("as chaves guardadas de uma faixa acompanham quem mexe nelas na linha do tempo", () => {
  const core = ctx.BoardAnimCore, rnd = sorteio(11), node = { id: "n", type: "rect", x: 100, y: 50, w: 80, h: 40 }, board = { nodes: [node], arrows: [], strokes: [], cadShapes: [] };
  const track = { id: "t", target: { kind: "node", id: "n" }, keys: [] }, anim = { id: "a", duration: 2, loop: "once", tracks: [track] };
  const limpo = (t) => core.poseAt(board, JSON.parse(JSON.stringify(anim)), t).nodes.get("n");
  for (let i = 0; i < 400; i++) {
    const k = track.keys[Math.floor(rnd() * track.keys.length)], acao = Math.floor(rnd() * 5);
    if (acao === 0 || !k) track.keys.push({ t: rnd() * 2, prop: ["x", "opacity", "angle"][Math.floor(rnd() * 3)], v: rnd() * 90 });
    else if (acao === 1) k.t = rnd() * 2;
    else if (acao === 2) k.v = rnd() * 90;
    else if (acao === 3) k.prop = ["x", "opacity", "angle"][Math.floor(rnd() * 3)];
    else track.keys.splice(track.keys.indexOf(k), 1);
    const t = rnd() * 2;
    assert.equal(JSON.stringify(core.poseAt(board, anim, t).nodes.get("n")), JSON.stringify(limpo(t)), `ação ${i}`);
  }
  track.keys = [];
  track.preset = { id: "slide-in", start: 0, duration: 1 };
  assert.equal(JSON.stringify(core.poseAt(board, anim, 0.3).nodes.get("n")), JSON.stringify(limpo(0.3)));
  node.x = 700; // a predefinição parte do lugar do bloco
  track.preset.duration = 0.5;
  assert.equal(JSON.stringify(core.poseAt(board, anim, 0.3).nodes.get("n")), JSON.stringify(limpo(0.3)));
});

/* ---------- visão de longe e qualidade ---------- */

test("a ordem de pintura de longe é a mesma das alturas, com camadas e mudanças no meio", () => {
  const rnd = sorteio(5), confere = (quando) => {
    B.ensureDepth();
    for (const kind of ["node", "arrow", "stroke", "cad"]) B.listIndex(kind);
    const alturas = B.farOrder().filter((e) => e.x0 === e.x0).map((e) => B.depthReader()(e.kind, e.item));
    assert.ok(alturas.length > 100 && alturas.every((z, i) => !i || z >= alturas[i - 1]), quando);
  };
  B.board = { ...montar("misturada", 200), board_id: "ordem", layers: [{ id: "a", name: "A" }, { id: "b", name: "B" }] };
  B.board.nodes.forEach((n) => { if (rnd() < 0.4) n.layer = "b"; });
  confere("ao abrir");
  B.board.nodes[3].z = 9999;
  B.board.nodes[8].layer = "b";
  confere("depois de trazer para a frente e trocar de camada");
  B.removeItems("node", new Set(B.board.nodes.slice(20, 40).map((n) => n.id)));
  B.board.nodes.push({ id: "novo", type: "rect", x: 0, y: 0, w: 10, h: 10 });
  confere("depois de apagar e criar");
  B.board.layers.reverse();
  confere("depois de inverter as camadas");
});

test("a qualidade cai um degrau quando o ritmo cai, volta quando sobra e não fica indo e voltando", () => {
  B.perfMode = "auto";
  B._lite = 0;
  B._pace = { raf: 1, until: 0, last: 0, skip: 0, n: 0, slow: 0, good: 0, floor: 0, eased: -Infinity };
  const quadros = (n, ms, agora) => { for (let i = 0; i < n; i++) B.notePace(ms, agora); };
  quadros(24, 16, 0);
  assert.equal(B.liteLevel(), 0);
  quadros(18, 45, 1000); // quadros lentos: a janela fecha em 0,8 s
  assert.equal(B.liteLevel(), 1);
  quadros(24 * 8, 16, 30000);
  assert.equal(B.liteLevel(), 0);
  quadros(18, 45, 31000);
  quadros(24 * 40, 16, 60000);
  assert.equal(B.liteLevel(), 1);
  quadros(24 * 9, 45, 90000);
  assert.equal(B.liteLevel(), 3);
  B.perfMode = "bonito";
  assert.equal(B.liteLevel(), 0);
  B.perfMode = "auto";
  B._pace = null;
  B._lite = 0;
});
