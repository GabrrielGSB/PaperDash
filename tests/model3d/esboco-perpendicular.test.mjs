// Atração magnética perpendicular, ângulo ao vivo, restrição automática e Shift 100% livre no esboço.
// node tests/model3d/esboco-perpendicular.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../js/modulos/model3d/esboco");

function loadStudio(sketch, { snap = 5, scale = 10 } = {}) {
  const win = { Model3DStudio: {} };
  // Escala fixa: 1 mm no plano = `scale` px na tela (sem distorção)
  const view = {
    planeLocal(_plane, cx, cy) { return [cx / scale, cy / scale]; },
    planeScreen(_plane, p) { return [p[0] * scale, p[1] * scale]; },
  };
  const studio = {
    sketch: {
      plane: {},
      tool: "line",
      loops: [],
      constraints: [],
      history: [],
      draft: null,
      snapMark: null,
      lineGuide: null,
      picked: null,
      extra: null,
      hover: null,
      multi: [],
      ...sketch,
    },
    snap,
    flat: true,
    view,
    keep() { this.sketch.history.push(JSON.stringify([this.sketch.loops, this.sketch.constraints])); },
    outline(loop) {
      if (loop.type === "rect") {
        const { x, y, w, h } = loop;
        return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
      }
      return [loop.start, ...loop.segments.map((g) => g.to)];
    },
    renderSketchBar() {},
    drawSketch() {},
  };
  win.Model3DStudio = studio;
  for (const file of ["sketch-geometry.js", "sketch-snap.js", "sketch-draw.js", "sketch-render.js"]) {
    const code = fs.readFileSync(path.join(root, file), "utf8");
    new Function("window", "showToast", code)(win, () => {});
  }
  return studio;
}

const ptEvent = (x, y, { scale = 10, shiftKey = false } = {}) => ({ clientX: x * scale, clientY: y * scale, shiftKey });

test("deslizar sobre reta existente mostra ângulo ao vivo e arco SVG", () => {
  const studio = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [50, 0] }] }],
    draft: { type: "path", start: [10, 10], segments: [] },
  });

  // Ponteiro a ~2 px da reta horizontal, em x=20 (forma 45° com [10,10] -> [20,0])
  const p = studio.sketchPoint({ clientX: 200, clientY: 2, shiftKey: false });
  assert.deepEqual(p, [20, 0]);
  assert.ok(studio.sketch.lineGuide, "deve preencher lineGuide");
  assert.equal(studio.sketch.lineGuide.perp, false);
  assert.equal(studio.sketch.lineGuide.angle, 45);
  assert.equal(studio.sketch.snapMark, null);

  const svg = studio.lineAngleGuide(studio.sketch.lineGuide, (q) => `${q[0] * 10},${q[1] * 10}`);
  assert.match(svg, /<path class="angle-guide"/);
  assert.match(svg, />45°<\/text>/);
});

test("aproximar do pé perpendicular trava em 90°, mostra símbolo ⊥ e quadradinho", () => {
  // Reta inclinada a 45°: de [0, 0] até [20, 20]
  const studio = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 20] }] }],
    draft: { type: "path", start: [0, 20], segments: [] },
  });
  // O pé perpendicular de [0,20] sobre y=x é exatamente [10,10]
  // Ponteiro ligeiramente deslocado (~6 px) ao longo da reta, perto de [10.4, 10.4]
  const p = studio.sketchPoint({ clientX: 104, clientY: 104, shiftKey: false });
  assert.deepEqual(p, [10, 10]);
  assert.equal(studio.sketch.snapMark?.kind, "perp");
  assert.equal(studio.sketch.lineGuide?.perp, true);
  assert.equal(studio.sketch.lineGuide?.angle, 90);

  const glyph = studio.snapGlyph(studio.sketch.snapMark, (q) => `${q[0] * 10},${q[1] * 10}`);
  assert.match(glyph, /<g class="snap-mark">/);
  assert.match(glyph, /v-14/);

  const svg = studio.lineAngleGuide(studio.sketch.lineGuide, (q) => `${q[0] * 10},${q[1] * 10}`);
  assert.match(svg, /<polyline class="angle-guide perp"/);
  assert.match(svg, />90°<\/text>/);
});

test("partir de uma reta existente mostra ângulo ao vivo e trava em 90° ao sair perpendicular", () => {
  const studio = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 20] }] }],
  });

  // 1º clique sobre a reta inclinada em [10, 10]
  studio.sketchUp(ptEvent(10, 10), false);
  assert.ok(studio.sketch.draft?.startLine, "primeiro clique sobre reta deve guardar startLine");
  assert.deepEqual(studio.sketch.draft.startLine.ref, { loop: 0, segment: 0 });

  // Puxa em ângulo oblíquo (longe de 90°): mostra ângulo ao vivo em relação à reta de origem
  studio.sketchPoint(ptEvent(10, 25));
  assert.ok(studio.sketch.lineGuide, "deve mostrar ângulo ao vivo ao sair da reta");
  assert.equal(studio.sketch.lineGuide.perp, false);
  assert.equal(studio.sketch.lineGuide.angle, 45);

  // Puxa quase perpendicular à reta y=x (direção [-1, 1] -> [0, 20], com leve desvio de ~2°)
  const p = studio.sketchPoint(ptEvent(0.3, 20.1));
  assert.equal(studio.sketch.lineGuide?.perp, true);
  assert.equal(studio.sketch.lineGuide?.angle, 90);
  assert.equal(studio.sketch.snapMark?.kind, "perp");
  // Vetor (p - [10,10]) deve ser perpendicular a [20,20] -> produto escalar ~ 0
  const dot = (p[0] - 10) * 20 + (p[1] - 10) * 20;
  assert.ok(Math.abs(dot) < 0.05, `esperava produto escalar ~ 0, veio ${dot}`);
});

test("Shift pressionado desliga toda atração magnética inclusive a grade", () => {
  const studio = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [40, 0] }] }],
    draft: { type: "path", start: [10, 10], segments: [] },
  }, { snap: 5 });

  // Bem em cima do pé perpendicular [10, 0], mas com Shift pressionado e coordenada fora da grade (10.3, 0.2)
  const p = studio.sketchPoint(ptEvent(10.3, 0.2, { shiftKey: true }));
  assert.deepEqual(p, [10.3, 0.2]);
  assert.equal(studio.sketch.snapMark, null);
  assert.equal(studio.sketch.lineGuide, null);
});

test("confirmar reta com travamento perpendicular cria restrição automática (path e rect)", () => {
  // 1) Sobre uma reta (path)
  const s1 = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [40, 0] }] }],
    draft: { type: "path", start: [15, 20], segments: [] },
  });
  s1.sketchUp(ptEvent(15.2, 0.1), false);
  assert.equal(s1.sketch.loops.length, 2);
  const perp1 = s1.sketch.constraints.find((c) => c.type === "perpendicular");
  assert.ok(perp1, "deve criar restrição perpendicular automática");
  assert.deepEqual(perp1.refs, [{ loop: 0, segment: 0 }, { loop: 1, segment: 0 }]);
  assert.equal(s1.sketch.lineGuide, null);

  // 2) Sobre lado de um rect: converte rect para path e adiciona perpendicular
  const s2 = loadStudio({
    loops: [{ type: "rect", x: 0, y: 0, w: 40, h: 20 }],
    draft: { type: "path", start: [15, 35], segments: [] },
  });
  s2.sketchUp(ptEvent(15.2, 20.1), false);
  assert.equal(s2.sketch.loops[0].type, "path", "rect alvo deve ser convertido em path");
  const perp2 = s2.sketch.constraints.find((c) => c.type === "perpendicular");
  assert.ok(perp2, "deve criar restrição perpendicular com o lado do rect convertido");
  assert.deepEqual(perp2.refs, [{ loop: 0, segment: 2 }, { loop: 1, segment: 0 }]);

  // 3) Quando a nova reta emenda numa ponta da reta alvo (mesmo loop após rebuild)
  const s3 = loadStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }],
  });
  // Começa na ponta [20, 0] e sai perpendicularmente para [20, 15]
  s3.sketchUp(ptEvent(20, 0), false);
  s3.sketchUp(ptEvent(20.1, 15), false);
  assert.equal(s3.sketch.loops.length, 1, "deve emendar no mesmo caminho aberto");
  const perp3 = s3.sketch.constraints.find((c) => c.type === "perpendicular");
  assert.ok(perp3, "deve criar restrição perpendicular entre os dois trechos emendados");
  assert.deepEqual(perp3.refs, [{ loop: 0, segment: 0 }, { loop: 0, segment: 1 }]);
});
