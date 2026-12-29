// O gesto que abre o menu circular: um dedo parado e dois toques com a caneta, ou o contrário.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../../js/componentes/toque-com-caneta.js", import.meta.url), "utf8");
function page({ ready = () => true } = {}) {
  let now = 1000;
  const on = {}, opened = [];
  const ctx = vm.createContext({ performance: { now: () => now }, Math, Map, addEventListener: (type, fn) => { on[type] = fn; } });
  vm.runInContext(code, ctx);
  ctx.bindPenFingerDoubleTap({ area: () => ({ contains: () => true }), ready, open: (x, y) => opened.push([x, y]) });
  const send = (type, pointerType, pointerId, x, y, width = 20) => on[`pointer${type}`]({ pointerType, pointerId, clientX: x, clientY: y, width, height: width, target: {} });
  const api = { opened, send, wait: (ms) => { now += ms; }, tap: (kind, id, x, y, hold = 60) => { send("down", kind, id, x, y); now += hold; send("up", kind, id, x, y); now += 100; } };
  return api;
}

test("dedo parado e dois toques com a caneta", () => {
  const p = page();
  p.send("down", "touch", 1, 100, 100); p.wait(300);
  p.tap("pen", 2, 300, 200);
  assert.deepEqual(p.opened, []);
  p.tap("pen", 3, 304, 203);
  assert.deepEqual(p.opened, [[304, 203]]);
});
test("caneta parada e dois toques com o dedo", () => {
  const p = page();
  p.send("down", "pen", 1, 100, 100); p.wait(200); p.send("move", "pen", 1, 103, 101);
  p.tap("touch", 2, 300, 200); p.tap("touch", 3, 315, 210);
  assert.equal(p.opened.length, 1);
});
test("o sistema cancela o dedo quando a caneta encosta: o gesto vale mesmo assim", () => {
  for (const before of [true, false]) {
    const p = page();
    p.send("down", "touch", 1, 100, 100); p.wait(300);
    if (before) p.send("cancel", "touch", 1, 100, 100);
    p.send("down", "pen", 2, 300, 200); p.wait(20);
    if (!before) p.send("cancel", "touch", 1, 100, 100);
    p.wait(40); p.send("up", "pen", 2, 300, 200); p.wait(100);
    p.tap("pen", 3, 302, 200);
    assert.equal(p.opened.length, 1, before ? "cancelado antes" : "cancelado depois");
  }
});
test("não abre: escrevendo com a mão apoiada, sem dedo, arrastando, devagar ou com toques longe um do outro", () => {
  const cases = {
    "mão apoiada": (p) => { p.send("down", "touch", 1, 100, 100, 90); p.tap("pen", 2, 300, 200); p.tap("pen", 3, 300, 200); },
    "só a caneta": (p) => { p.tap("pen", 2, 300, 200); p.tap("pen", 3, 300, 200); },
    "dedo que já saiu": (p) => { p.tap("touch", 1, 100, 100); p.tap("pen", 2, 300, 200); p.tap("pen", 3, 300, 200); },
    "dedo arrastando": (p) => { p.send("down", "touch", 1, 100, 100); p.send("move", "touch", 1, 160, 100); p.tap("pen", 2, 300, 200); p.tap("pen", 3, 300, 200); },
    "dois pontos de uma letra": (p) => { p.send("down", "touch", 1, 100, 100); p.tap("pen", 2, 300, 200); p.tap("pen", 3, 322, 200); },
    "toques lentos": (p) => { p.send("down", "touch", 1, 100, 100); p.tap("pen", 2, 300, 200); p.wait(500); p.tap("pen", 3, 300, 200); },
    "um traço no meio": (p) => { p.send("down", "touch", 1, 100, 100); p.tap("pen", 2, 300, 200); p.send("down", "pen", 3, 300, 200); p.send("move", "pen", 3, 340, 200); p.send("up", "pen", 3, 340, 200); },
    "dois dedos": (p) => { p.send("down", "touch", 1, 100, 100); p.tap("touch", 2, 300, 200); p.tap("touch", 3, 300, 200); }
  };
  for (const [name, run] of Object.entries(cases)) { const p = page(); run(p); assert.deepEqual(p.opened, [], name); }
});
