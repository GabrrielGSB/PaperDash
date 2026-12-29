// Os arquivos da Lousa: o JSON baixado e o backup trazem a lousa inteira de volta, mesmo com um grupo aberto, e os antigos continuam abrindo.
//   node tests/board/arquivos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

const root = new URL("../../", import.meta.url);
const plain = (v) => JSON.parse(JSON.stringify(v));
const at = "2026-01-02T03:04:05.000Z", image = "data:image/png;base64,AAAA";
const paper = { paper_id: "p1", meta: { title: "Artigo" }, sections: [], glossary: [], technical_vault: [], flashcards: [] };
const elements = () => ({
  viewport: { panX: 1, panY: 2, zoom: 1.5 },
  nodes: [{ id: "n1", type: "image", assetId: "img_a", x: 0, y: 0, w: 10, h: 10 }],
  arrows: [{ id: "a1", x1: 0, y1: 0, x2: 50, y2: 50 }], strokes: [{ id: "t1", points: [[0, 0], [1, 1]] }],
  cadShapes: [{ id: "c1", type: "cad-circle", x: 5, y: 5, r: 3 }]
});
const full = () => ({
  ...elements(),
  layers: [{ id: "base", name: "Camada 1", pos: 0 }, { id: "l2", name: "Cotas", pos: 1, hidden: true }],
  animations: [{ id: "an1", name: "Entrada", duration: 3, fps: 24, loop: "loop", repeatCount: 1, speed: 1, scope: { kind: "board", frameId: null }, tracks: [{ id: "fx1", targetId: "n1", keys: [{ prop: "x", t: 0, v: 0 }, { prop: "x", t: 3, v: 50 }] }], marks: [{ t: 1, name: "meio" }], updatedAt: 5 }],
  cadVariables: [{ name: "largura", expr: "40" }, { name: "furo", expr: "largura / 4" }]
});

// O app com a Lousa carregada; a página é falsa e aceita qualquer coisa
async function open(stores = {}) {
  const app = openApp({ stores: { papers: [paper], ...stores } }), { ctx, APP } = app;
  APP.scopeId = "p1";
  APP.currentPaper = paper;
  ctx.RadialMenuEditor ||= { LIMITS: {} };
  const { scripts } = ctx.PAPERDASH_MODULE_MANIFEST.modules.find((m) => m.id === "lousa");
  for (const file of scripts) vm.runInContext(readFileSync(new URL(file, root), "utf8"), ctx, { filename: file });
  const B = vm.runInContext("BoardEditor", ctx), toasts = [];
  ctx.showToast = (message, type) => toasts.push([message, type]);
  await B.loadForCurrentContext();
  return { ...app, B, toasts };
}
const file = (name, data) => ({ name, text: async () => (typeof data === "string" ? data : JSON.stringify(data)) });
// Só o conteúdo: o id e a hora mudam em toda importação
const content = ({ board_id, updated_at, ...rest }) => plain(rest);

test("uma lousa baixada em JSON e importada volta igual, no banco e aberta", async () => {
  const source = await open({ boards: [{ board_id: "paper:p1", updated_at: at, ...full() }], board_assets: [{ asset_id: "img_a", data_url: image, mime: "image/png", created_at: at }] });
  const payload = plain(await source.B.boardFilePayload("paper:p1"));
  assert.deepEqual(content(payload.board), full(), "a exportação leva tudo");
  const target = await open(), id = await target.B.importBoardFile(file("Peça.json", payload));
  assert.deepEqual(content(await target.DB.getBoard(id)), full());
  assert.deepEqual(plain(await target.DB.getBoardAsset("img_a")).data_url, image);
  // Relida do banco, como depois de fechar o app
  delete target.APP.boardMemory[id];
  await target.B.openBoardFile(id);
  assert.equal(target.B.board.board_id, id);
  assert.deepEqual(content(target.B.board), full());
  assert.deepEqual(content(plain(await target.B.boardFilePayload(id)).board), full(), "e sai igual outra vez");
});

test("JSON antigo ou estragado, sem animações nem variáveis de CAD, continua abrindo", async () => {
  const { B, DB, toasts } = await open();
  for (const [name, data] of [["antigo", { board: elements() }], ["solto", elements()], ["estragado", { board: { ...elements(), animations: "x", cadVariables: { a: 1 }, layers: null } }]]) {
    const id = await B.importBoardFile(file(`${name}.json`, data));
    assert.deepEqual(content(await DB.getBoard(id)), { ...elements(), animations: [] }, name);
    await B.openBoardFile(id);
    assert.deepEqual(content(B.board), { ...elements(), animations: [] }, name);
  }
  assert.equal(await B.importBoardFile(file("nada.json", { animations: full().animations })), null);
  assert.deepEqual(toasts.at(-1), ['Nenhum conteúdo de lousa em "nada.json".', "error"]);
});

/* ---- a tela mostra só uma parte: grupo (subfluxo) aberto ou forma própria sendo criada ---- */
const block = (id, extra) => ({ id, type: "cpp-op", x: 0, y: 0, w: 160, h: 90, ...extra });
const group = (id, innerNodes, innerArrows = []) => ({ id, type: "cpp-group", x: 0, y: 0, w: 340, h: 220, groupName: id, innerNodes, innerArrows });
const wire = (id, from, to) => ({ id, x1: 0, y1: 0, x2: 9, y2: 9, startBind: { nodeId: from }, endBind: { nodeId: to } });
const grouped = () => ({ ...full(), nodes: [...full().nodes, group("fora", [block("a"), block("b"), group("dentro", [block("c"), block("d")], [wire("cd", "c", "d")])], [wire("ab", "a", "b")])] });
const openGrouped = async (extra = {}) => {
  const app = await open({ boards: [{ board_id: "paper:p1", updated_at: at, ...grouped() }], ...extra });
  for (const draw of ["renderNodesAndSvg", "applyViewportTransform", "refreshCppFlowOutputs", "updateToolbarUI", "fadeOutElements", "renderCustomShapeDraftUI", "checkCustomShapeBounds"]) app.B[draw] = () => {};
  const backup = async () => plain((await app.ctx.buildPaperBackupPayload(paper)).payload);
  const remove = (id) => { app.B.selectedItems = [{ kind: "node", id }]; app.B.deleteSelected(); };
  return { ...app, backup, remove };
};

for (const count of [1, 2]) test(`o backup leva a lousa inteira com um grupo aberto: ${count === 1 ? "uma lousa" : "várias lousas"}`, async () => {
  const { B, ctx, backup } = await openGrouped();
  if (count > 1) await B.addBoardFile("Outra");
  for (const id of ["fora", "dentro"]) {
    assert.ok(B.enterCppGroup(id));
    const inside = B.board.nodes, { board, board_files } = await backup();
    assert.deepEqual(content(board), grouped(), `dentro de "${id}"`);
    if (count > 1) assert.deepEqual(content(board_files.files[0].board), grouped(), `dentro de "${id}", na lista`);
    assert.ok(B.board.nodes === inside && B._groupStack.at(-1).groupNodeId === id, "o grupo continua aberto");
  }
});

test("o que se apaga e se cria com o grupo aberto também vai no backup", async () => {
  const { B, backup, remove } = await openGrouped();
  const inner = (board) => board.nodes.find((n) => n.id === "fora");
  B.enterCppGroup("fora");
  remove("a"); // a lista de dentro do grupo passa a ser outra
  B.board.nodes.push(block("novo"));
  let { board } = await backup();
  assert.deepEqual(inner(board).innerNodes.map((n) => n.id), ["b", "dentro", "novo"]);
  B.enterCppGroup("dentro");
  remove("c");
  ({ board } = await backup());
  assert.deepEqual(inner(board).innerNodes.map((n) => n.id), ["b", "dentro", "novo"]);
  assert.deepEqual(inner(board).innerNodes[1].innerNodes.map((n) => n.id), ["d"]);
  // Igual ao que sai depois de fechar os grupos, e volta assim em outro computador
  B.exitCppGroupLevel(0);
  const closed = (await backup()).board, ids = (list) => list.map((n) => [n.id, ...(n.innerNodes ? [ids(n.innerNodes), ids(n.innerArrows)] : [])]);
  assert.deepEqual(ids(board.nodes), ids(closed.nodes));
  const target = openApp();
  await target.ctx.restoreBackupPayload({ type: "backup", paper_data: paper, board });
  assert.deepEqual(content(await target.DB.getBoard("paper:p1")), content(board));
});

test("o backup leva a lousa inteira enquanto se cria uma forma própria, com ou sem grupo aberto", async () => {
  const { B, backup } = await openGrouped();
  for (const id of [null, "fora"]) {
    if (id) B.enterCppGroup(id);
    B.startCustomShapeCreation();
    B.board.nodes.push(block("rascunho"));
    assert.deepEqual(content((await backup()).board), grouped(), id || "fora de grupos");
    assert.ok(B._customShapeDraft && B.board.nodes[0].id === "rascunho", "a forma continua sendo criada");
    B.cancelCustomShapeCreation();
  }
});

test("a lousa inteira vai para o projeto novo com um grupo aberto ou uma forma sendo criada", async () => {
  for (const change of [(B) => B.enterCppGroup("fora"), (B) => B.startCustomShapeCreation()]) {
    const { B, ctx, DB } = await openGrouped();
    change(B);
    await ctx.moveProjectContent("p1", "novo");
    assert.deepEqual(content(await DB.getBoard("paper:novo")), grouped());
  }
});

for (const [name, more] of [["pequena", 0], ["grande", 2100]]) test(`o que se faz dentro de um grupo é gravado sem precisar fechá-lo: lousa ${name}`, async () => {
  const start = { board_id: "paper:p1", updated_at: at, ...grouped() };
  start.nodes.push(...Array.from({ length: more }, (_, i) => block(`x${i}`)));
  const { B, DB, remove } = await openGrouped({ boards: [start] });
  const saved = async () => { await B.flushBoardSave(); return plain(await DB.getBoard("paper:p1")); }, ids = (list) => list.map((n) => n.id);
  B.scheduleSave();
  assert.deepEqual(content(await saved()), content(start));
  B.enterCppGroup("fora");
  remove("a");
  B.board.nodes.push(block("novo"));
  B.scheduleSave();
  const inner = (board) => board.nodes.find((n) => n.id === "fora").innerNodes;
  let board = await saved();
  assert.deepEqual(ids(inner(board)), ["b", "dentro", "novo"]);
  B.enterCppGroup("dentro");
  remove("c");
  board = await saved();
  assert.deepEqual(ids(inner(board)), ["b", "dentro", "novo"]);
  assert.deepEqual(ids(inner(board)[1].innerNodes), ["d"]);
  assert.deepEqual([ids(board.nodes), board.strokes, board.cadShapes, board.viewport], [ids(start.nodes), start.strokes, start.cadShapes, start.viewport], "o resto da lousa não muda");
  // Fechar os grupos não perde nem repete nada
  B.exitCppGroupLevel(0);
  assert.deepEqual(ids(inner(await saved())), ["b", "dentro", "novo"]);
});

test("mudar algo e logo entrar em um grupo, ou criar uma forma, não grava só aquela parte", async () => {
  for (const change of [(B) => B.enterCppGroup("fora"), (B) => B.startCustomShapeCreation()]) {
    const { B, DB } = await openGrouped(), want = grouped();
    B.board.nodes[0].x = want.nodes[0].x = 77;
    B.scheduleSave();
    change(B); // antes de a gravação, que espera um pouco, começar
    await B.flushBoardSave();
    assert.deepEqual(content(await DB.getBoard("paper:p1")), want);
  }
});

test("se o banco não puder ser lido, a mudança de projeto para em vez de seguir sem a lousa", async () => {
  const { ctx } = openApp({ stores: { boards: [{ board_id: "paper:p1", ...grouped() }] } });
  ctx.DB.getBoard = async () => { throw new Error("banco com defeito"); };
  await assert.rejects(ctx.moveProjectContent("p1", "novo"), /banco com defeito/);
});

test("uma lousa criada e nunca usada não impede o backup do projeto", async () => {
  const source = await open(), id = await source.B.importBoardFile(file("Outra.json", { board: full(), board_assets: [] }));
  await source.B.openBoardFile(id);
  for (const key of Object.keys(source.APP.boardMemory)) if (key !== id) delete source.APP.boardMemory[key]; // como ao reabrir o app: a primeira nunca foi gravada
  const { payload } = await source.ctx.buildPaperBackupPayload(paper, { library: false }), { files } = plain(payload).board_files;
  assert.deepEqual(files.map((f) => [f.name, f.board?.nodes.length ?? null]), [["Lousa", null], ["Outra", 1]]);
  const target = await open();
  assert.equal(await target.ctx.BoardIndex.unpack(plain(payload).board_files, "paper:p1"), 2);
  assert.deepEqual(content(await target.DB.getBoard(id)), full(), "a outra volta inteira");
});
