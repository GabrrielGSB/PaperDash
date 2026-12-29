// Esc fecha o gerenciador de arquivos antes de qualquer outra função da tecla, com uma página de mentira.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../../js/componentes/arquivos/fechar-com-esc.js", import.meta.url), "utf8");
function press({ wins = [], confirm = false, target = {}, active = null, key = "Escape" } = {}) {
  const log = [], win = (w) => ({ ...w, classList: { contains: () => false }, getClientRects: () => (w.gone ? [] : [1]), contains: (el) => !!el && el.owner === w.name, querySelector: () => ({ click: () => log.push(w.name) }) });
  const nodes = wins.map(win);
  let listener, capture;
  const ctx = vm.createContext({
    document: { querySelectorAll: (s) => (s.includes("ex-ctx") ? [] : nodes), activeElement: active, getElementById: () => (confirm ? win({ name: "confirm" }) : null) },
    getComputedStyle: (el) => ({ zIndex: String(el.z ?? 70) }), closeModal: (id) => log.push(id), Number
  });
  ctx.window = { addEventListener: (_, fn, phase) => { listener = fn; capture = phase; } };
  vm.runInContext(code, ctx);
  let stopped = false;
  listener({ key, target: { matches: () => false, ...target }, preventDefault() {}, stopImmediatePropagation() { stopped = true; } });
  return { log, stopped, capture };
}

test("fecha o gerenciador e impede as outras funções do Esc", () => assert.deepEqual(press({ wins: [{ name: "pdf" }] }), { log: ["pdf"], stopped: true, capture: true }));
test("sem gerenciador aberto, a tecla segue para o módulo", () => {
  assert.equal(press().stopped, false);
  assert.equal(press({ wins: [{ name: "pdf", gone: true }] }).stopped, false, "de outra aba, fora da tela");
  assert.equal(press({ wins: [{ name: "pdf" }], key: "a" }).stopped, false);
});
test("com dois abertos, um por vez: o que está em uso, ou o de cima", () => {
  const wins = [{ name: "lousa", z: 70 }, { name: "drive", z: 50 }];
  assert.deepEqual(press({ wins }).log, ["lousa"]);
  assert.deepEqual(press({ wins, active: { owner: "drive" } }).log, ["drive"]);
});
test("dando nome a um item, Esc só desiste do nome; na confirmação, fecha a confirmação", () => {
  assert.equal(press({ wins: [{ name: "pdf" }], target: { owner: "pdf", matches: () => true } }).stopped, false);
  assert.deepEqual(press({ wins: [{ name: "pdf" }], confirm: true }).log, ["confirm-modal"]);
});
