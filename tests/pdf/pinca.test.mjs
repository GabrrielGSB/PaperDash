// A pinça que muda a espessura com a roda do PDF aberta, com uma página de mentira.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(`../../js/${path}`, import.meta.url), "utf8");
function open({ tool = "draw", page = "main", style = "pen", shown = true } = {}) {
  const on = {}, log = [], item = (id) => ({ inside: true, closest: () => (id ? { dataset: { itemId: id } } : null) });
  const menu = { classList: { contains: () => !shown }, contains: (el) => !!el.inside };
  const APP = { pdfMarkTool: tool, pdfDrawStyle: style, pdfPenWidth: 2.5, pdfHighlighterWidth: 14, pdfLaserWidth: 3.5 };
  const ctx = vm.createContext({ ColorPicker: {}, APP, Math, document: { getElementById: (id) => (id === "pdf-context-menu" ? menu : null), querySelector: () => null, addEventListener: (type, fn) => { on[type] = fn; } } });
  ctx.window = ctx;
  for (const file of ["pdf-context-menu", "pdf-width-pinch"]) vm.runInContext(read(`modulos/pdf/${file}.js`), ctx);
  const viewer = Object.assign(ctx.PDFViewerParts, { contextMenuCenter: { x: 0, y: 0 }, contextMenuPage: page, syncDrawLayersInteractive() {}, cancelActiveStroke: () => log.push("traço cancelado"), closePdfContextMenu: () => log.push("roda fechada") });
  viewer.bindWidthPinch();
  const send = (type, xs, target = { closest: () => null }) => {
    const e = { target, touches: xs.map((x) => ({ clientX: x, clientY: 0 })), cancelable: true, taken: false, preventDefault() { this.taken = true; }, stopPropagation() {} };
    on[type](e);
    return e.taken;
  };
  return { APP, log, send, item };
}

test("afastar os dedos engrossa e juntar afina, aos poucos, a partir do valor atual", () => {
  const { APP, send, log } = open();
  send("touchstart", [100]);
  assert.equal(send("touchstart", [100, 200]), true, "a página não dá zoom");
  send("touchmove", [100, 205]);
  assert.equal(APP.pdfPenWidth, 2.5, "um tremor não muda nada");
  send("touchmove", [80, 224]);
  assert.equal(APP.pdfPenWidth, 3.5); // 44 px: 4 passos de 0,25
  send("touchmove", [100, 178]);
  assert.equal(APP.pdfPenWidth, 2);
  assert.equal(send("touchend", [100]), true);
  assert.equal(send("touchend", []), true, "soltar não vira toque");
  assert.deepEqual(log, ["traço cancelado"], "a roda continua aberta");
});

test("vale para o marcador e para o laser, e o botão tocado tem preferência", () => {
  const marker = open({ page: "draw", style: "highlighter" });
  marker.send("touchstart", [0]); marker.send("touchstart", [0, 100]); marker.send("touchmove", [0, 155]);
  assert.equal(marker.APP.pdfHighlighterWidth, 19);
  const laser = open({ tool: "laser" });
  laser.send("touchstart", [0]); laser.send("touchstart", [0, 100]); laser.send("touchmove", [0, 122]);
  assert.equal(laser.APP.pdfLaserWidth, 4);
  const button = open({ tool: "text" });
  button.send("touchstart", [0], button.item("laser")); button.send("touchstart", [0, 100]); button.send("touchmove", [0, 122]);
  assert.equal(button.APP.pdfLaserWidth, 4);
});

test("respeita o mínimo e o máximo", () => {
  const { APP, send } = open();
  send("touchstart", [0]); send("touchstart", [0, 900]); send("touchmove", [0, 10]);
  assert.equal(APP.pdfPenWidth, 0.25);
  send("touchmove", [0, 5000]);
  assert.equal(APP.pdfPenWidth, 24);
});

test("um dedo só, fora da roda, fecha a roda ao soltar ou ao arrastar", () => {
  const tap = open();
  tap.send("touchstart", [100]);
  assert.deepEqual(tap.log, []);
  tap.send("touchend", []);
  assert.deepEqual(tap.log, ["roda fechada"]);
  const drag = open();
  drag.send("touchstart", [100]); drag.send("touchmove", [130]);
  assert.deepEqual(drag.log, ["roda fechada"]);
});

test("com a roda fechada, ou sem ferramenta de traço, a pinça continua sendo zoom", () => {
  const closed = open({ shown: false });
  assert.equal(closed.send("touchstart", [0, 100]), false);
  const text = open({ tool: "text" });
  assert.equal(text.send("touchstart", [0]), false);
  assert.deepEqual(text.log, ["roda fechada"]);
});
