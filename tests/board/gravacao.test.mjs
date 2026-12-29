// Gravar a Lousa: pequena em um registro, grande em grupos; só o que mudou é regravado, e uma interrupção não perde nada.
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { bancoFalso } from "../base/banco-falso.mjs";
import { abrirLousa, montar } from "./carga.mjs";

const plain = (v) => JSON.parse(JSON.stringify(v));
const listas = (b) => plain([b.nodes, b.arrows, b.strokes, b.cadShapes]);

function abrir(opcoes) {
  const falso = bancoFalso(opcoes), avisos = [];
  const { B, ctx } = abrirLousa({ pagina: { indexedDB: falso.indexedDB, IDBKeyRange: falso.IDBKeyRange, BoardFiles: null, showToast: (m) => avisos.push(m), requestIdleCallback: (fn) => setTimeout(() => fn({ timeRemaining: () => 10 })) } });
  vm.runInContext(`${fs.readFileSync(new URL("../../js/base/dados.js", import.meta.url), "utf8")}; globalThis.DB = DB;`, vm.createContext(Object.assign(ctx, { console: { ...console, warn() {} } })));
  delete B.scheduleSave;
  vm.runInContext(fs.readFileSync(new URL("../../js/modulos/lousa/motor/board-store.js", import.meta.url), "utf8"), ctx);
  const DB = ctx.DB;
  B.getBoardId = () => "paper:x";
  B._unsaved = new Set();
  return { B, DB, falso, avisos, ctx };
}
const comecar = (B, board) => { B.board = { ...board, board_id: "paper:x" }; B.resetHistory(); B.selectedItems = []; B.renderNodesAndSvg(); B.settleJournal(); B._unsaved = new Set(); };
const traco = (x) => ({ points: [[x, 10], [40, 60], [90, 20], [120, 90]], colorId: "ink", width: 3, zoom: 1 });

test("lousa pequena continua em um registro só, no formato de sempre", async () => {
  const { DB, falso } = abrir(), board = { ...montar("misturada", 300), board_id: "paper:x", cadVariables: [{ n: 1 }] };
  await DB.saveBoard(board);
  assert.equal(falso.rows("board_parts").length, 0);
  assert.deepEqual(falso.rows("boards")[0], plain(board));
  assert.deepEqual(plain(await DB.getBoard("paper:x")), plain(board));
});

test("lousa grande vai em grupos e volta igual, na mesma ordem", async () => {
  const { DB, falso } = abrir(), board = { ...montar("misturada", 5000), board_id: "paper:x", layers: [{ id: "base", name: "Camada 1", pos: 0 }] }, passos = [];
  await DB.saveBoard(board);
  const [head] = falso.rows("boards");
  assert.equal(head.format, 2);
  assert.ok(!head.nodes && head.parts.nodes.length === 6);
  assert.ok(falso.rows("board_parts").every((p) => p.items.length <= 500));
  const volta = await DB.getBoard("paper:x", (feito, total) => passos.push([feito, total]));
  assert.deepEqual(plain(volta), plain(board));
  assert.ok(!("format" in volta) && !("parts" in volta), "quem lê recebe a lousa no formato de sempre");
  assert.deepEqual(passos.at(-1), [10, 10]);
  await DB.deleteBoard("paper:x");
  assert.equal(falso.rows("boards").length + falso.rows("board_parts").length, 0);
});

test("lousa antiga e grande abre e passa para o formato novo na primeira gravação", async () => {
  const { B, DB, falso } = abrir(), antiga = { ...montar("misturada", 3000), board_id: "paper:x" };
  await DB._tx("boards", "readwrite", (s) => s.put(antiga));
  const lida = await DB.getBoard("paper:x");
  assert.deepEqual(plain(lida), plain(antiga));
  comecar(B, lida);
  B.commitStroke(traco(1));
  await B.flushBoardSave();
  assert.equal(falso.rows("boards")[0].format, 2);
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board));
});

test("uma mudança regrava só o grupo dela", async () => {
  const { B, DB, falso } = abrir();
  await DB.saveBoard({ ...montar("misturada", 5000), board_id: "paper:x" });
  comecar(B, await DB.getBoard("paper:x"));
  falso.stats.puts = 0;
  B.commitStroke(traco(5));
  await B.flushBoardSave();
  assert.equal(falso.stats.puts, 2, "o índice e um grupo novo ou o último");
  falso.stats.puts = 0;
  B.board.viewport.panX = 321;
  B.scheduleViewSave();
  await B.flushBoardSave();
  assert.equal(falso.stats.puts, 1, "mover a tela grava só o índice");
  assert.equal((await DB.getBoard("paper:x")).viewport.panX, 321);
});

test("depois de muitas mudanças, desfeitas e refeitas, o que está no banco é o que está na tela", async () => {
  const { B, DB } = abrir();
  await DB.saveBoard({ ...montar("misturada", 4000), board_id: "paper:x" });
  comecar(B, await DB.getBoard("paper:x"));
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647, um = (list) => list[Math.floor(rnd() * list.length)];
  for (let i = 0; i < 60; i++) {
    const acao = Math.floor(rnd() * 6);
    if (acao === 0) B.commitStroke(traco(i));
    else if (acao === 1) { const alvo = um(B.board.nodes); B.pushHistory(); alvo.text = `novo ${i}`; B.scheduleSave(); }
    else if (acao === 2) { B.selectedItems = [{ kind: "node", id: um(B.board.nodes).id }, { kind: "stroke", id: um(B.board.strokes).id }]; B.deleteSelected(); }
    else if (acao === 3) { B.selectedItems = [{ kind: "node", id: um(B.board.nodes).id }]; B.duplicateSelected(); }
    else if (acao === 4) B.undo();
    else B.redo();
    if (i % 7 === 0) await B.flushBoardSave();
  }
  await B.flushBoardSave();
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board));
});

test("fechar no meio da gravação deixa a versão anterior inteira", async () => {
  const corte = { depois: Infinity }, { B, DB, falso, avisos } = abrir({ interromper: corte });
  await DB.saveBoard({ ...montar("misturada", 5000), board_id: "paper:x" });
  const antes = plain(await DB.getBoard("paper:x"));
  comecar(B, await DB.getBoard("paper:x"));
  corte.depois = 1;
  B.selectedItems = [{ kind: "node", id: "node_1" }, { kind: "node", id: "node_900" }, { kind: "stroke", id: "stk_10" }];
  B.deleteSelected();
  await B.flushBoardSave();
  assert.deepEqual(plain(await DB.getBoard("paper:x")).nodes.length, antes.nodes.length, "nada foi gravado pela metade");
  assert.ok(avisos.some((m) => /gravar a Lousa/.test(m)));
  corte.depois = Infinity;
  B.commitStroke(traco(3));
  await B.flushBoardSave();
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board), "a gravação seguinte leva tudo");
  assert.ok(falso.rows("board_parts").length > 0);
});

test("dentro de um subfluxo de uma lousa grande, a mudança chega ao bloco do grupo", async () => {
  const { B, DB } = abrir(), grande = { ...montar("misturada", 3000), board_id: "paper:x" };
  grande.nodes.push({ id: "g", type: "cpp-group", x: 0, y: -500, w: 340, h: 220, z: 9999, groupName: "G", innerNodes: [{ id: "i", type: "cpp-input", x: 0, y: 0, w: 280, h: 150, text: "int a = 1;" }], innerArrows: [] });
  await DB.saveBoard(grande);
  comecar(B, await DB.getBoard("paper:x"));
  B.enterCppGroup("g");
  B.pushHistory();
  B.board.nodes[0].text = "int a = 42;";
  B.scheduleSave();
  await B.flushBoardSave();
  assert.equal((await DB.getBoard("paper:x")).nodes.find((n) => n.id === "g").innerNodes[0].text, "int a = 42;");
  B.exitCppGroupLevel();
  await B.flushBoardSave();
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board));
});

test("em um subfluxo de uma lousa grande, apagar e criar chegam ao banco sem fechá-lo, regravando só o grupo dele", async () => {
  const { B, DB, falso } = abrir(), grande = { ...montar("misturada", 3000), board_id: "paper:x" }, bloco = (id) => ({ id, type: "cpp-input", x: 0, y: 0, w: 280, h: 150, text: "int a = 1;" });
  grande.nodes.push({ id: "g", type: "cpp-group", x: 0, y: -500, w: 340, h: 220, z: 9999, groupName: "G", innerNodes: [bloco("i"), bloco("k")], innerArrows: [] });
  await DB.saveBoard(grande);
  comecar(B, await DB.getBoard("paper:x"));
  const dentro = async () => { await B.flushBoardSave(); return (await DB.getBoard("paper:x")).nodes.find((n) => n.id === "g").innerNodes.map((n) => n.id); };
  // Uma mudança fora e, antes de ela ser gravada, o subfluxo é aberto
  B.pushHistory();
  B.board.nodes[0].text = "mudou";
  B.scheduleSave();
  B.enterCppGroup("g");
  assert.deepEqual(await dentro(), ["i", "k"]);
  const banco = await DB.getBoard("paper:x");
  assert.equal(banco.nodes[0].text, "mudou");
  assert.deepEqual([banco.nodes.length, banco.arrows.length, banco.strokes.length], [grande.nodes.length, grande.arrows.length, grande.strokes.length]);
  falso.stats.puts = 0;
  B.selectedItems = [{ kind: "node", id: "i" }];
  B.deleteSelected();
  assert.deepEqual(await dentro(), ["k"]);
  assert.equal(falso.stats.puts, 2, "o índice e o grupo do bloco");
  B.undo();
  assert.deepEqual((await dentro()).sort(), ["i", "k"]);
  B.exitCppGroupLevel();
  await B.flushBoardSave();
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board));
});

test("a gravação que espera a anterior não leva o subfluxo aberto depois dela", async () => {
  const { B, DB } = abrir(), grande = { ...montar("misturada", 3000), board_id: "paper:x" };
  grande.nodes.push({ id: "g", type: "cpp-group", x: 0, y: -500, w: 340, h: 220, z: 9999, groupName: "G", innerNodes: [], innerArrows: [] });
  await DB.saveBoard(grande);
  comecar(B, await DB.getBoard("paper:x"));
  let soltar;
  B._saving = new Promise((ok) => { soltar = ok; });
  B.pushHistory();
  B.board.nodes[0].text = "mudou";
  B.scheduleSave();
  const gravando = B.flushBoardSave();
  B.enterCppGroup("g");
  soltar();
  await gravando;
  const banco = await DB.getBoard("paper:x");
  assert.deepEqual([banco.nodes.length, banco.nodes[0].text], [grande.nodes.length, "mudou"]);
});

test("apagar quase tudo volta para um registro só", async () => {
  const { B, DB, falso } = abrir();
  await DB.saveBoard({ ...montar("misturada", 2500), board_id: "paper:x" });
  comecar(B, await DB.getBoard("paper:x"));
  B.selectedItems = B.board.nodes.slice(10).map((n) => ({ kind: "node", id: n.id }));
  B.deleteSelected();
  await B.flushBoardSave();
  B.selectedItems = B.board.strokes.map((n) => ({ kind: "stroke", id: n.id }));
  B.deleteSelected();
  await B.flushBoardSave();
  assert.equal(falso.rows("board_parts").length, 0);
  assert.deepEqual(listas(await DB.getBoard("paper:x")), listas(B.board));
});
