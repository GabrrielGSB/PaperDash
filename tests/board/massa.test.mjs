// Operações com milhares de elementos (motor/board-bulk.js): em fatias ou de uma vez, o resultado é o mesmo; cancelar não deixa
// rastro; e nada é gravado no meio do caminho.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa, montar } from "./carga.mjs";

const { B, ctx } = abrirLousa();
const barras = []; // as barras de avanço abertas: { label, cancel, partes, fixa, fechada }
B.bulkBar = (label, cancel) => { const bar = { label, cancel, partes: [], fixa: false, fechada: false, set(p) { this.partes.push(p); }, fix() { this.fixa = true; }, close() { this.fechada = true; } }; barras.push(bar); return bar; };

const retrato = () => JSON.stringify([B.board.nodes, B.board.arrows, B.board.strokes, B.board.cadShapes || []]);
const tudo = () => B.elementLists().flatMap(([kind, list]) => list.map((i) => ({ kind, id: i.id })));
function abrir(board) {
  B._bulk = null;
  B.board = { ...board, board_id: `m${Math.random()}` };
  B.renderNodesAndSvg(); // as pontas das setas vão para o lugar. Antes de resetHistory() de propósito: o diário velho não pode confundir o novo
  B.resetHistory();
  B.journal();
  B.settleJournal();
  B.selectedItems = [];
}
const semIds = (texto) => { const nomes = new Map(); return texto.replace(/(node|arr|stk|cad|grp)_[a-z0-9]+_[a-z0-9]+/g, (id) => { if (!nomes.has(id)) nomes.set(id, `${id.split("_")[0]}#${nomes.size}`); return nomes.get(id); }); };

// Um pouco de tudo o que uma cópia precisa acertar
function pequena() {
  return {
    viewport: { panX: 0, panY: 0, zoom: 1 }, layers: [{ id: "a", name: "A" }, { id: "b", name: "B" }], cadShapes: [{ id: "cad_x", cadKind: "rect", x: 5, y: 5, w: 40, h: 20, z: 9, layer: "b" }],
    nodes: [
      { id: "n1", layer: "a", type: "rect", x: 0, y: 0, w: 100, h: 60, text: "um", z: 5, groupId: "g", locked: true }, { id: "n2", type: "rect", x: 300, y: 0, w: 100, h: 60, text: "dois", z: 2, groupId: "g", layer: "b" }, { id: "n3", layer: "a", type: "rect", x: 600, y: 0, w: 100, h: 60, z: 3 }
    ],
    arrows: [
      { id: "a1", layer: "a", x1: 100, y1: 30, x2: 300, y2: 30, style: "elbow", z: 4, startBind: { nodeId: "n1", rx: 1, ry: 0.5 }, endBind: { nodeId: "n2", rx: 0, ry: 0.5 }, waypoints: [{ x: 200, y: 90 }] },
      { id: "a2", layer: "a", x1: 200, y1: 30, x2: 600, y2: 30, style: "solid", z: 6, startBind: { arrowId: "a1", t: 0.5 }, endBind: { nodeId: "n3", rx: 0, ry: 0.5 } }
    ],
    strokes: [{ id: "s1", layer: "a", points: [[1, 2], [3.25, 4.5], [9, 9]], colorId: "ink", width: 3, z: 1 }]
  };
}

test("as cópias levam grupos, setas presas e desvios, ficam por cima e não mexem nos originais", () => {
  abrir(pequena());
  const antes = retrato();
  B.selectedItems = [["node", "n1"], ["arrow", "a1"], ["arrow", "a2"], ["stroke", "s1"], ["cad", "cad_x"]].map(([kind, id]) => ({ kind, id })); // o n2 vem com o grupo; o n3 não vem
  assert.equal(B.duplicateSelected(), 6);
  const { nodes, arrows, strokes, cadShapes } = B.board, novos = nodes.slice(3), [a1, a2] = arrows.slice(2), topo = 9;
  assert.equal(JSON.stringify([nodes.slice(0, 3), arrows.slice(0, 2), strokes.slice(0, 1), cadShapes.slice(0, 1)]), antes);
  assert.deepEqual(novos.map((n) => [n.x, n.y, n.text]), [[28, 28, "um"], [328, 28, "dois"]]);
  assert.ok(novos[0].groupId === novos[1].groupId && novos[0].groupId !== "g");
  assert.ok(novos.every((n) => n.layer === B.activeLayer().id && !("locked" in n)));
  assert.deepEqual([a1.startBind.nodeId, a1.endBind.nodeId], novos.map((n) => n.id));
  assert.deepEqual({ ...a1.waypoints[0] }, { x: 228, y: 118 });
  assert.equal(a2.startBind.arrowId, a1.id);
  assert.equal(a2.endBind, undefined);
  assert.equal(JSON.stringify(strokes[1].points), "[[29,30],[31.3,32.5],[37,37]]");
  assert.deepEqual([cadShapes[1].x, cadShapes[1].layer], [33, B.activeLayer().id]);
  const ordem = [...novos, a1, a2, strokes[1], cadShapes[1]];
  assert.ok(ordem.every((i) => i.z > topo) && new Set(ordem.map((i) => i.z)).size === 6);
  assert.ok(strokes[1].z < a1.z && a1.z < novos[0].z && novos[0].z < a2.z && a2.z < novos[1].z, "a mesma ordem entre elas, com a camada de cima por cima");
  B.undo();
  assert.equal(retrato(), antes);
});

test("colar, apagar, desfazer e refazer em fatias dá o mesmo que de uma vez", async () => {
  const passar = async (fatias) => {
    B.BULK_MIN = fatias ? 50 : Infinity;
    B.BULK_SLICE = 1;
    abrir(montar("misturada", 3000));
    const fotos = [];
    B.selectedItems = tudo().slice(500, 2500);
    B.copySelected();
    await B.pasteFromClipboard();
    fotos.push(retrato(), B.selectedItems.length);
    B.selectedItems = tudo().filter((_, i) => i % 3);
    await B.deleteSelected();
    fotos.push(retrato());
    for (const passo of ["undo", "undo", "redo", "redo", "undo", "undo"]) { await B[passo](); fotos.push(retrato()); }
    return fotos.map((f) => (typeof f === "string" ? semIds(f) : f));
  };
  const deUmaVez = await passar(false), n = barras.length, emFatias = await passar(true);
  assert.equal(n, 0);
  assert.ok(barras.length === 8 && barras.every((b) => b.fechada && b.fixa && b.partes.every((p) => p >= 0 && p <= 1)), `a barra fecha no fim: ${barras.length}`);
  assert.ok(barras.filter((b) => b.partes.length > 3).length > 4, "anda em fatias");
  for (let i = 0; i < deUmaVez.length; i++) assert.ok(deUmaVez[i] === emFatias[i], `passo ${i}`);
  assert.equal(deUmaVez[1 + 6], deUmaVez[3 + 0], "desfazer tudo volta ao que foi desfeito antes");
  B.BULK_MIN = Infinity;
});

test("cancelar uma colagem deixa a Lousa e o Desfazer como estavam", async () => {
  abrir(montar("misturada", 3000));
  B.BULK_MIN = 50;
  B.BULK_SLICE = 1;
  B.selectedItems = tudo();
  B.copySelected();
  const antes = retrato(), passos = B.history.length, colando = B.pasteFromClipboard();
  barras.at(-1).cancel();
  await colando;
  assert.ok(retrato() === antes && B.history.length === passos && B._bulk === null && B.clipboard.pasteCount === 0);
  B.BULK_MIN = Infinity;
});

test("20 mil elementos apagados voltam na mesma ordem", () => {
  abrir(montar("misturada", 20000));
  const antes = retrato();
  B.selectedItems = tudo();
  B.deleteSelected();
  assert.equal(B.countItems(), 0);
  B.undo();
  assert.ok(retrato() === antes);
  assert.equal(B.entriesIn(-1e9, -1e9, 1e9, 1e9).length, 20000);
});

test("a cópia de milhares não repete ids, e o limite pergunta antes", async () => {
  const ids = new Set(Array.from({ length: 200000 }, () => B.genId("node")));
  assert.equal(ids.size, 200000);
  abrir(montar("misturada", 100));
  const perguntas = [], limite = B.itemLimit;
  const perguntar = B.askBoard;
  B.askBoard = ({ text }) => { perguntas.push(text); return Promise.resolve(null); };
  B.itemLimit = () => 5000;
  B.BULK_MIN = 3000;
  assert.ok(B.fitsInMemory(4000) && !perguntas.length, "cabe: não pergunta");
  assert.equal(await B.fitsInMemory(6000), false);
  assert.match(perguntas[0], /6\.100 elementos/);
  B.itemLimit = limite;
  B.askBoard = perguntar;
  B.BULK_MIN = Infinity;
});
