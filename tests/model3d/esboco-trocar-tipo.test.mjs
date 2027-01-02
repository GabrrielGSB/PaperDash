// Trocar o tipo do traço (normal, construção ou linha de centro) pelo menu circular com variante Shift.
// node tests/model3d/esboco-trocar-tipo.test.mjs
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
    sketch: { constraints: [], picked: null, extra: null, multi: [], ...sketch },
    kept: 0,
    drawn: 0,
    calls: [],
    keep() { this.kept++; },
    renderSketchBar() {},
    drawSketch() { this.drawn++; },
    fixedIndex() { return -1; },
    touches() { return false; },
    canSmooth() { return false; },
    canCoincide() { return false; },
    openRadial(x, y, items, onChoose, active, disabled, page, sub) {
      this.calls.push({ x, y, items, onChoose, active, disabled, page, sub });
    },
  };
  new Function("window", code)({ Model3DStudio: studio });
  return studio;
}

test("oferece os outros dois tipos no mesmo ícone (normal ↔ construção ↔ centro com Shift)", () => {
  const normal = makeStudio({ loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }] });
  normal.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  const m1 = normal.calls[0];
  assert.ok(m1.items.some((i) => i[0] === "type-construction"));
  assert.equal(m1.items.variants?.["type-construction"]?.Shift?.[0], "type-centerline");

  const guide = makeStudio({ loops: [{ type: "path", open: true, construction: true, start: [0, 0], segments: [{ to: [20, 0] }] }] });
  guide.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  const m2 = guide.calls[0];
  assert.ok(m2.items.some((i) => i[0] === "type-normal"));
  assert.equal(m2.items.variants?.["type-normal"]?.Shift?.[0], "type-centerline");

  const center = makeStudio({ loops: [{ type: "path", open: true, construction: true, centerline: true, start: [0, 0], segments: [{ to: [20, 0] }] }] });
  center.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  const m3 = center.calls[0];
  assert.ok(m3.items.some((i) => i[0] === "type-normal"));
  assert.equal(m3.items.variants?.["type-normal"]?.Shift?.[0], "type-construction");
});

test("aplica a troca de tipo e registra histórico em 1 passo (reta, círculo, spline e elipse)", () => {
  // Reta normal -> construção -> linha de centro -> normal
  const line = makeStudio({ loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }] });
  line.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  line.calls[0].onChoose("type-construction");
  assert.equal(line.sketch.loops[0].construction, true);
  assert.equal(line.sketch.loops[0].centerline, undefined);
  assert.equal(line.kept, 1);

  line.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  line.calls[1].onChoose("type-centerline");
  assert.equal(line.sketch.loops[0].construction, true);
  assert.equal(line.sketch.loops[0].centerline, true);
  assert.equal(line.kept, 2);

  line.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  line.calls[2].onChoose("type-normal");
  assert.equal(line.sketch.loops[0].construction, undefined);
  assert.equal(line.sketch.loops[0].centerline, undefined);
  assert.equal(line.kept, 3);

  // Círculo: preserva variante Shift da cota de raio e adiciona variante Shift da troca de tipo
  const circle = makeStudio({ loops: [{ type: "circle", cx: 0, cy: 0, r: 10 }] });
  circle.openSketchElementMenu({ loop: 0 }, 10, 10);
  assert.equal(circle.calls[0].items.variants?.dim?.Shift?.[0], "dimr");
  assert.equal(circle.calls[0].items.variants?.["type-construction"]?.Shift?.[0], "type-centerline");
  circle.calls[0].onChoose("type-centerline");
  assert.equal(circle.sketch.loops[0].construction, true);
  assert.equal(circle.sketch.loops[0].centerline, true);

  // Spline
  const spline = makeStudio({ loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0], pts: [[10, 5]] }] }] });
  spline.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  assert.equal(spline.calls[0].items.variants?.["type-construction"]?.Shift?.[0], "type-centerline");
  spline.calls[0].onChoose("type-construction");
  assert.equal(spline.sketch.loops[0].construction, true);

  // Elipse
  const ellipse = makeStudio({ loops: [{ type: "ellipse", cx: 0, cy: 0, rx: 12, ry: 6, angle: 0 }] });
  ellipse.openSketchElementMenu({ loop: 0 }, 10, 10);
  assert.equal(ellipse.calls[0].items.variants?.["type-construction"]?.Shift?.[0], "type-centerline");
  ellipse.calls[0].onChoose("type-construction");
  assert.equal(ellipse.sketch.loops[0].construction, true);
});
