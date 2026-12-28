// Duas pessoas no mesmo modelo, com o servidor da sala de verdade (só neste computador) e sem tela.
// node tests/model3d/collab3d.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url)), PORT = 8129, base = `http://127.0.0.1:${PORT}`, code = readFileSync(`${root}/js/modulos/model3d/collab3d.js`, "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn("python", ["server/paperdash_room.py", String(PORT)], { cwd: root, env: { ...process.env, PAPERDASH_ROOM_BIND: "127.0.0.1", PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" });
test.after(() => server.kill());

// `port: "8124"` faz o anfitrião usar a sala do próprio endereço, que é a deste teste
let slow = () => 0; // atraso, em ms, de cada pedido
const person = (search, model) => {
  const opened = [], S = { models: model ? [model] : [], model, selection: [], undoStack: [], redoStack: [], persist() {}, save() {}, refresh() {}, openModel(id) { this.model = this.models.find((m) => m.model_id === id); } };
  const window = { Model3DStudio: S, addEventListener() {} }, ctx = vm.createContext({ window, document: { addEventListener() {}, activeElement: null }, location: { search, port: "8124", origin: base }, URLSearchParams, structuredClone, setTimeout, setInterval, clearInterval, console, showToast() {}, APP: { activeTab: "x" }, switchTab: (...a) => opened.push(a), atob, btoa, fetch: async (url, init) => { const body = JSON.parse(init.body), ms = slow(url, body); if (ms) await wait(ms); return fetch(url, init); } });
  vm.runInContext(code, ctx); return { S, C: window.Collab3D, opened };
};
const animation = () => ({ id: "a", name: "A", seconds: 4, fps: 30, loop: false, tracks: [{ id: "t", target: { kind: "part", id: "p", key: "position" }, keys: [{ t: 0, v: [0, 0, 0], ease: "smooth" }] }] });
const room = async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(`${base}/`); break; } catch (_) { await wait(100); } }
  const host = person("", { model_id: "m", name: "M", features: [{ id: "p", name: "p" }], joints: [], animations: [animation()] }); await host.C.startAsHost(); const code = host.C.session.code, guest = person(`?room3d=${code}`); await guest.C.joinAsGuest(); assert.ok(guest.C.session, guest.C.status || host.C.status); return [host, guest];
};
const edit = (who, change) => { who.S.model.animations = structuredClone(who.S.model.animations); change(who.S.model.animations); };
const x = (who) => who.S.model.animations[0]?.tracks[0]?.keys[0].v[0];
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const settle = async (a, b) => { for (let i = 0; i < 40; i++) { await wait(100); if (i > 8 && JSON.stringify(sorted(a.S.model.animations)) === JSON.stringify(sorted(b.S.model.animations))) return; } };
const same = (a, b, what) => assert.deepEqual(JSON.parse(JSON.stringify(sorted(a.S.model.animations))), JSON.parse(JSON.stringify(sorted(b.S.model.animations))), what);

test("os dois mudam coisas diferentes, e as mudanças se juntam; desfazer tira só a minha", async () => {
  const [a, b] = await room(); edit(a, (l) => { l[0].marks = [{ id: "k", t: 1, name: "K" }]; }); edit(b, (l) => l[0].tracks.push({ id: "t2", target: { kind: "explode" }, keys: [{ t: 0, v: 0, ease: "smooth" }] })); await settle(a, b); same(a, b); assert.equal(a.S.model.animations[0].tracks.length, 2); assert.equal(b.S.model.animations[0].marks.length, 1);
  a.S.undoStack = [JSON.stringify({ animations: [animation()] })]; edit(b, (l) => { l[0].tracks[1].keys[0].v = 1; }); await settle(a, b); const back = JSON.parse(a.S.undoStack[0]).animations[0]; assert.equal(back.marks, undefined); assert.equal(back.tracks[1].keys[0].v, 1); edit(b, (l) => l.pop()); await settle(a, b); same(a, b); assert.equal(a.S.model.animations.length, 0); a.C.leave(); b.C.leave();
});

test("os dois mudam a mesma faixa no mesmo instante: ficam iguais, com o valor de um deles", async () => {
  for (const [name, delay] of [["rápida", () => 0], ["envio lento de um", (url, body) => (/push/.test(url) && body.ops?.some((o) => o.value?.keys?.[0].v[0] >= 200) ? 250 : 0)], ["envio lento dos dois", (url) => (/push/.test(url) ? 60 + Math.random() * 200 : 0)]]) {
    slow = delay; const [a, b] = await room();
    for (let r = 0; r < 6; r++) { edit(a, (l) => { l[0].tracks[0].keys[0].v[0] = 100 + r; }); edit(b, (l) => { l[0].tracks[0].keys[0].v[0] = 200 + r; }); a.C.tick(); b.C.tick(); await settle(a, b); same(a, b, `${name}, rodada ${r}`); assert.ok([100 + r, 200 + r].includes(x(a)), `${x(a)}`); }
    a.C.leave(); b.C.leave();
  }
  slow = () => 0;
});

test("quem recebe o link entra mesmo com a Modelagem 3D oculta", async () => {
  const guest = person("?room3d=x"); guest.C.openForGuest(); await wait(1200); assert.deepEqual(JSON.parse(JSON.stringify(guest.opened[0])), ["model3d", true]); guest.C.joinAsGuest = () => {}; Object.assign(guest.S, { view: {}, root: { isConnected: true }, model: {}, massOf() {} });
});
