// Ajuste automático da câmera quando um esboço desenhado ou redimensionado ultrapassa a tela.
// node tests/model3d/esboco-auto-enquadrar.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../js/modulos/model3d/esboco");

function loadStudio(sketch = {}) {
  const win = { Model3DStudio: {} };
  const fitCalls = [];
  const studio = {
    sketch: {
      plane: { position: [0, 0, 0], rotation: [0, 0, 0] },
      tool: "line",
      loops: [],
      constraints: [],
      history: [],
      draft: null,
      drag: null,
      picked: null,
      extra: null,
      hover: null,
      multi: [],
      ...sketch,
    },
    view: {
      fitPlaneBox(plane, bounds, opts) {
        fitCalls.push({ plane, bounds, opts });
        return true;
      },
    },
    fitCalls,
    keep() { this.sketch.history.push(JSON.stringify([this.sketch.loops, this.sketch.constraints])); },
    outline(loop) {
      if (loop.type === "rect") return [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h], [loop.x, loop.y]];
      if (loop.type === "circle") return [[loop.cx - loop.r, loop.cy], [loop.cx + loop.r, loop.cy], [loop.cx, loop.cy - loop.r], [loop.cx, loop.cy + loop.r]];
      return [loop.start, ...loop.segments.map((g) => g.to)];
    },
    renderSketchBar() {},
    drawSketch() {},
  };
  win.Model3DStudio = studio;
  for (const file of ["sketch-geometry.js", "sketch-render.js", "sketch-draw.js", "sketch-constraints.js"]) {
    const code = fs.readFileSync(path.join(root, file), "utf8");
    new Function("window", "showToast", code)(win, () => {});
  }
  return studio;
}

test("addLoop e addSegment chamam fitPlaneBox com a caixa envolvente do esboço", () => {
  const studio = loadStudio();
  studio.addLoop({ type: "rect", x: 0, y: 0, w: 300, h: 150 });
  assert.equal(studio.fitCalls.length, 1);
  assert.deepEqual(studio.fitCalls[0].bounds, { minU: 0, maxU: 300, minV: 0, maxV: 150 });

  studio.sketch.draft = { type: "path", start: [0, 0], segments: [] };
  studio.addSegment({ to: [-120, 400] });
  assert.equal(studio.fitCalls.length, 2);
  assert.deepEqual(studio.fitCalls[1].bounds, { minU: -120, maxU: 300, minV: 0, maxV: 400 });
});

test("fitSketchToView não mexe na câmera enquanto o usuário está arrastando", () => {
  const studio = loadStudio({
    loops: [{ type: "rect", x: 0, y: 0, w: 500, h: 200 }],
    drag: { active: true },
  });
  assert.equal(studio.fitSketchToView(), false);
  assert.equal(studio.fitCalls.length, 0);

  studio.sketch.drag = null;
  assert.equal(studio.fitSketchToView(), true);
  assert.equal(studio.fitCalls.length, 1);
});

test("commit (edição de cota/medida) aciona o auto-enquadramento quando remember é true", () => {
  const studio = loadStudio({
    loops: [{ type: "rect", x: 0, y: 0, w: 20, h: 20 }],
  });
  const ok = studio.commit([{ type: "rect", x: 0, y: 0, w: 600, h: 200 }], [], { remember: true });
  assert.equal(ok, true);
  assert.equal(studio.fitCalls.length, 1);
  assert.deepEqual(studio.fitCalls[0].bounds, { minU: 0, maxU: 600, minV: 0, maxV: 200 });
});

test("viewport.js implementa fitPlaneBox com checagem de tela, distância por FOV e ajuste de camera.far", () => {
  const viewportCode = fs.readFileSync(path.resolve(here, "../../js/modulos/model3d/cena/viewport.js"), "utf8");
  assert.match(viewportCode, /fitPlaneBox\s*\(/);
  assert.match(viewportCode, /controls\.addEventListener\("start",\s*\(\)\s*=>\s*\{\s*planeAnimId\+\+;\s*\}\)/);
  assert.match(viewportCode, /camera\.far\s*<\s*distance\s*\*\s*4/);
});
