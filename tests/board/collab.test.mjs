// Duas pessoas na mesma Lousa, com o servidor da sala de verdade (só neste computador) e sem tela.
// node tests/board/collab.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { abrirLousa, elemento } from "./carga.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url)), PORT = 8131, base = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), plain = (v) => JSON.parse(JSON.stringify(v));
const server = spawn("python", ["server/paperdash_room.py", String(PORT)], { cwd: root, env: { ...process.env, PAPERDASH_ROOM_BIND: "127.0.0.1", PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" });
test.after(() => server.kill());

// `port: "8124"` faz o anfitrião usar a sala do próprio endereço, que é a deste teste
let slow = () => 0; // atraso, em ms, de cada pedido
const person = (search, nodes = [], ready = true) => {
  const opened = [];
  const { B, ctx } = abrirLousa({ pagina: {
    location: { search, port: "8124", origin: base, hostname: "teste" }, APP: { activeTab: "x", boardMemory: {}, currentPaper: null }, switchTab: (...a) => opened.push(a),
    fetch: async (url, init) => { const ms = slow(url, JSON.parse(init.body)); if (ms) await wait(ms); return fetch(url, init); }, document: { getElementById: (id) => (id === "board-viewport" && ready ? elemento() : null) }
  } });
  Object.assign(B, { board: { board_id: "b", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes, arrows: [], strokes: [], cadShapes: [], animations: [] }, getBoardId: () => "b" });
  return { B, C: ctx.window.Collab, opened };
};
// Muda a Lousa de alguém como o app faz: passo do Desfazer antes, aviso de gravar depois
const change = ({ B }, fn) => { B.pushHistory(); fn(B.board); B.scheduleSave(); };
const node = () => ({ id: "n", type: "text", x: 0, y: 0, text: "oi" });
const room = async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(`${base}/`); break; } catch (_) { await wait(100); } }
  const host = person("", [node()]); await host.C.startAsHost(); assert.ok(host.C.session, host.C.status); const guest = person(`?room=${host.C.session.code}`); await guest.C.joinAsGuest(); assert.ok(guest.C.session, guest.C.status); return [host, guest];
};
const state = ({ B }) => plain(Object.fromEntries(["nodes", "arrows", "strokes", "cadShapes"].map((c) => [c, [...B.board[c]].sort((a, b) => (a.id < b.id ? -1 : 1))])));
const settle = async (a, b) => { for (let i = 0; i < 40; i++) { await wait(100); if (i > 8 && JSON.stringify(state(a)) === JSON.stringify(state(b))) return; } };

test("mudanças em objetos diferentes se juntam, e desfazer tira só a minha", async () => {
  const [a, b] = await room();
  change(a, (board) => { board.nodes[0].x = 5; });
  change(b, (board) => { board.nodes.push({ ...node(), id: "m" }); board.arrows.push({ id: "s", x1: 0, y1: 0, x2: 9, y2: 9 }); });
  await settle(a, b);
  assert.deepEqual(state(a), state(b));
  assert.equal(b.B.board.nodes[0].x, 5);
  assert.equal(a.B.board.arrows.length, 1);
  a.B.undo();
  assert.deepEqual([a.B.board.nodes[0].x, a.B.board.nodes.length, a.B.board.arrows.length], [0, 2, 1]);
  await settle(a, b);
  assert.equal(b.B.board.nodes[0].x, 0, "o desfazer chega ao outro");
  change(b, (board) => { board.nodes.pop(); });
  await settle(a, b);
  assert.equal(a.B.board.nodes.length, 1);
  a.C.leave(); b.C.leave();
});

test("os dois mexem no mesmo bloco no mesmo instante: ficam iguais, com o valor de um deles", async () => {
  for (const [name, delay] of [["rápida", () => 0], ["envio lento de um", (url, body) => (/push/.test(url) && body.ops?.some((o) => o.value?.x >= 200) ? 250 : 0)], ["envio lento dos dois", (url) => (/push/.test(url) ? 60 + Math.random() * 200 : 0)]]) {
    slow = delay; const [a, b] = await room();
    for (let r = 0; r < 6; r++) { change(a, (board) => { board.nodes[0].x = 100 + r; }); change(b, (board) => { board.nodes[0].x = 200 + r; }); a.C.tick(); b.C.tick(); await settle(a, b); assert.deepEqual(state(a), state(b), `${name}, rodada ${r}`); assert.ok([100 + r, 200 + r].includes(a.B.board.nodes[0].x)); }
    a.C.leave(); b.C.leave();
  }
  slow = () => 0;
});

test("quem recebe o link entra mesmo com a Lousa oculta", async () => {
  const guest = person("?room=x", [], false); guest.C.openBoardForGuest(); await wait(1000); assert.deepEqual(plain(guest.opened[0]), ["lousa", true]);
});
