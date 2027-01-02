// Dividir reta, arco, spline, círculo ou elipse em pontos igualmente espaçados no esboço.
// node tests/model3d/esboco-dividir-pontos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dimensionsPath = path.resolve(here, "../../js/modulos/model3d/esboco/dimensions.js");

function makeStudio(sketch) {
  const code = fs.readFileSync(dimensionsPath, "utf8");
  const studio = {
    sketch,
    kept: 0,
    calls: [],
    keep() { this.kept++; },
    renderSketchBar() {},
    drawSketch() {},
    fixedIndex() { return -1; },
    touches() { return false; },
    canSmooth() { return false; },
    canCoincide() { return false; },
    openRadial(x, y, items, onChoose) { this.calls.push({ x, y, items, onChoose }); },
  };
  new Function("window", code)({ Model3DStudio: studio });
  return studio;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("reta aberta: divide em pontos internos por padrão e inclui pontas quando pedido", () => {
  const studio = makeStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }],
    constraints: [],
  });

  const inner = studio.dividePoints({ loop: 0, segment: 0 }, 3, false);
  assert.equal(inner.closed, false);
  assert.deepEqual(inner.points, [[5, 0], [10, 0], [15, 0]]);

  const withEnds = studio.dividePoints({ loop: 0, segment: 0 }, 3, true);
  assert.deepEqual(withEnds.points, [[0, 0], [10, 0], [20, 0]]);
});

test("arco semicircular: pontos igualmente espaçados sobre o arco", () => {
  const studio = makeStudio({
    loops: [{ type: "path", open: true, start: [-10, 0], segments: [{ to: [10, 0], via: [0, 10] }] }],
    constraints: [],
  });

  const one = studio.dividePoints({ loop: 0, segment: 0 }, 1, false);
  assert.equal(one.closed, false);
  assert.ok(dist(one.points[0], [0, 10]) < 0.01);

  const three = studio.dividePoints({ loop: 0, segment: 0 }, 3, false);
  assert.equal(three.points.length, 3);
  for (const p of three.points) {
    assert.ok(Math.abs(Math.hypot(p[0], p[1]) - 10) < 0.02, "todos os pontos devem ficar sobre o raio 10");
  }
  const d01 = dist(three.points[0], three.points[1]);
  const d12 = dist(three.points[1], three.points[2]);
  assert.ok(Math.abs(d01 - d12) < 0.02, "cordas entre pontos consecutivos no arco devem ser iguais");
});

test("círculo e elipse: espaçamento real por comprimento de arco no perímetro", () => {
  const circleStudio = makeStudio({
    loops: [{ type: "circle", cx: 0, cy: 0, r: 10 }],
    constraints: [],
  });
  const c = circleStudio.dividePoints({ loop: 0 }, 4);
  assert.equal(c.closed, true);
  assert.deepEqual(c.points, [[10, 0], [0, 10], [-10, 0], [0, -10]]);

  // Elipse bem alongada: por comprimento real de arco, o 2º ponto (t = 1/8) não fica em θ=45° (x=14.14)
  const ellipseStudio = makeStudio({
    loops: [{ type: "ellipse", cx: 0, cy: 0, rx: 20, ry: 5, angle: 0 }],
    constraints: [],
  });
  const e = ellipseStudio.dividePoints({ loop: 0 }, 8);
  assert.equal(e.closed, true);
  assert.equal(e.points.length, 8);
  // Distância entre pares simétricos deve ser igual e muito mais uniforme que amostragem angular pura
  const chords = e.points.map((p, i) => dist(p, e.points[(i + 1) % e.points.length]));
  const ratio = Math.max(...chords) / Math.min(...chords);
  assert.ok(ratio < 1.15, `elipse por comprimento de arco deve manter passos quase iguais (razão=${ratio.toFixed(2)})`);
});

test("applyDivide grava todos os pontos em 1 passo do histórico e limpa a prévia", () => {
  const studio = makeStudio({
    loops: [{ type: "rect", x: 0, y: 0, w: 40, h: 20 }],
    constraints: [],
    draft: { type: "divide", points: [[20, 0]] },
  });

  const created = studio.applyDivide({ loop: 0, segment: 0 }, 3, false);
  assert.equal(created, 3);
  assert.equal(studio.kept, 1, "deve registrar apenas 1 entrada no desfazer");
  assert.equal(studio.sketch.draft, null);
  assert.equal(studio.sketch.loops.length, 4);
  assert.deepEqual(studio.sketch.loops.slice(1).map((l) => l.start), [[10, 0], [20, 0], [30, 0]]);
  for (const pt of studio.sketch.loops.slice(1)) {
    assert.deepEqual([pt.type, pt.open, pt.segments.length], ["path", true, 0]);
  }
});

test("opção Dividir com pontos aparece no menu do botão direito de elipse", () => {
  const studio = makeStudio({
    loops: [{ type: "ellipse", cx: 0, cy: 0, rx: 15, ry: 8, angle: 0 }],
    constraints: [],
    picked: null,
    extra: null,
    multi: [],
  });
  studio.openEllipseMenu({ loop: 0 }, 50, 50);
  assert.ok(studio.calls[0].items.some((i) => i[0] === "divide"));
});
