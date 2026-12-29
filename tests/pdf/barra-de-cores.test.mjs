// A forma da barra de cores dos grifos: reta ao lado do trecho, curva aos poucos por cima e por baixo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const ctx = vm.createContext({ APP: {}, Math, Object, console });
ctx.window = ctx;
vm.runInContext(readFileSync(new URL("../../js/modulos/pdf/marcacoes/pdf-color-arc.js", import.meta.url), "utf8"), ctx);
const bar = ctx.PDFViewerParts, { width, height } = bar.arcBox();
const mark = { left: 600, right: 700, top: 400, bottom: 420 };
ctx.APP.pendingPdfSelection = { anchorRect: mark };
const at = (x, y) => bar.bendFor(x - width / 2, y - height / 2); // pelo meio da barra

test("ao lado do trecho, à direita ou à esquerda, é reta em qualquer altura", () => {
  for (const x of [mark.left - width / 2, mark.right + width / 2, 100, 1200]) for (let y = 200; y <= 620; y += 20) assert.equal(Math.abs(at(x, y)), 0, `x ${x}, y ${y}`);
});

test("por cima e por baixo, curva aos poucos e chega à curva inteira", () => {
  const up = [0, 15, 25, 35, 45, 60].map((d) => at(650, mark.top - d)), down = [0, 15, 25, 35, 45, 60].map((d) => at(650, mark.bottom + d));
  assert.equal(up[0], 0);
  assert.equal(up.at(-1), 1);
  assert.equal(down.at(-1), -1);
  for (let i = 2; i < up.length; i++) {
    assert.ok(up[i] > up[i - 1] && down[i] < down[i - 1]);
    assert.ok(up[i] - up[i - 1] < 0.45, "sem saltos");
  }
});

test("no lugar padrão, acima do trecho, a curva é inteira", () => assert.equal(at(650, mark.top - 12 - height / 2), 1));
