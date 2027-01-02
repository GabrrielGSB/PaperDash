// Menu do botão direito de elementos do esboço agrupa todas as restrições no submenu "Restrições".
// node tests/model3d/esboco-menu-restricoes.test.mjs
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
    calls: [],
    added: [],
    removed: [],
    renderSketchBar() {},
    drawSketch() {},
    fixedIndex(ref) {
      return this.sketch.constraints.findIndex((c) => c.type === "fixed" && c.refs.some((r) => r.loop === ref.loop && r.segment === ref.segment && r.point === ref.point));
    },
    touches() { return false; },
    canSmooth() { return false; },
    canCoincide() { return false; },
    addConstraint(id) { this.added.push({ id, picked: this.sketch.picked, extra: this.sketch.extra }); },
    removeConstraint(i) { this.removed.push(i); },
    toggleFixed(ref) { this.added.push({ id: "anchor", ref }); },
    openRadial(x, y, items, onChoose, active, disabled, page, sub) {
      this.calls.push({ x, y, items, onChoose, active, disabled, page, sub });
    },
  };
  const windowObj = { Model3DStudio: studio };
  new Function("window", code)(windowObj);
  return studio;
}

test("botão direito em uma linha separa restrições no submenu Restrições e preserva variantes de ângulo", () => {
  const studio = makeStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }],
    constraints: [],
    picked: null,
    extra: null,
    multi: [],
  });

  studio.openSketchElementMenu({ loop: 0, segment: 0 }, 100, 120);
  assert.equal(studio.calls.length, 1);

  const main = studio.calls[0];
  assert.deepEqual(main.items.map((i) => i[0]), ["dim", "gap", "constraints", "divide", "type-construction", "erase"]);
  assert.equal(main.active, null);
  assert.ok(main.items.variants?.dim?.Shift, "variantes de ângulo devem permanecer na cota da reta");

  // Entrar no submenu Restrições
  main.onChoose("constraints");
  assert.equal(studio.calls.length, 2);
  const sub = studio.calls[1];
  assert.deepEqual(sub.items.map((i) => i[0]), ["fix", "horizontal", "vertical", "anchor"]);
  assert.equal(typeof sub.sub?.back, "function", "submenu deve ter botão de voltar");

  // Aplicar Horizontal pelo submenu
  sub.onChoose("horizontal");
  assert.equal(studio.added.at(-1).id, "horizontal");
});

test("botão Restrições fica destacado quando a linha já tem restrição ativa", () => {
  const studio = makeStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] }],
    constraints: [{ type: "horizontal", refs: [{ loop: 0, segment: 0 }] }],
    picked: null,
    extra: null,
    multi: [],
  });

  studio.openSketchElementMenu({ loop: 0, segment: 0 }, 50, 60);
  assert.equal(studio.calls[0].active, "constraints");
});

test("par selecionado com Shift+clique mostra restrições entre pares no submenu e mantém seleção ao voltar", () => {
  const refA = { loop: 0, segment: 0 };
  const refB = { loop: 1, segment: 0 };
  const studio = makeStudio({
    loops: [
      { type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] },
      { type: "path", open: true, start: [0, 10], segments: [{ to: [20, 10] }] },
    ],
    constraints: [],
    picked: refA,
    extra: refB,
    multi: [],
  });

  studio.openSketchElementMenu(refB, 80, 90);
  const main = studio.calls[0];
  assert.deepEqual(main.items.map((i) => i[0]), ["dim", "gap", "constraints", "divide", "erase"]);

  main.onChoose("constraints");
  const sub = studio.calls[1];
  const ids = sub.items.map((i) => i[0]);
  for (const expected of ["parallel", "perpendicular", "equal", "collinear"]) {
    assert.ok(ids.includes(expected), `submenu deve incluir ${expected}`);
  }

  // Voltar ao menu principal preserva o par selecionado
  sub.sub.back();
  assert.equal(studio.calls.length, 3);
  assert.deepEqual(studio.sketch.picked, refA);
  assert.deepEqual(studio.sketch.extra, refB);
});

test("círculo, arco e spline também agrupam restrições no submenu Restrições", () => {
  // Círculo: preserva variante Shift de raio/diâmetro
  const circleStudio = makeStudio({
    loops: [{ type: "circle", cx: 0, cy: 0, r: 10 }],
    constraints: [],
    picked: null,
    extra: null,
    multi: [],
  });
  circleStudio.openSketchElementMenu({ loop: 0 }, 10, 10);
  assert.deepEqual(circleStudio.calls[0].items.map((i) => i[0]), ["dim", "gap", "constraints", "divide", "type-construction", "erase"]);
  assert.equal(circleStudio.calls[0].items.variants?.dim?.Shift?.[0], "dimr");

  // Arco: Fixar raio entra no submenu Restrições
  const arcStudio = makeStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [10, 0], via: [5, 3] }] }],
    constraints: [],
    picked: null,
    extra: null,
    multi: [],
  });
  arcStudio.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  assert.deepEqual(arcStudio.calls[0].items.map((i) => i[0]), ["dim", "gap", "constraints", "divide", "type-construction", "erase"]);
  arcStudio.calls[0].onChoose("constraints");
  assert.ok(arcStudio.calls[1].items.some((i) => i[0] === "fixr"));

  // Spline: menu principal sem anchor/smooth soltos; submenu com anchor
  const splineStudio = makeStudio({
    loops: [{ type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0], pts: [[10, 5]] }] }],
    constraints: [{ type: "fixed", refs: [{ loop: 0, segment: 0 }] }],
    picked: null,
    extra: null,
    multi: [],
  });
  splineStudio.openSketchElementMenu({ loop: 0, segment: 0 }, 10, 10);
  assert.deepEqual(splineStudio.calls[0].items.map((i) => i[0]), ["gap", "constraints", "divide", "type-construction", "erase"]);
  assert.equal(splineStudio.calls[0].active, "constraints");
  splineStudio.calls[0].onChoose("constraints");
  assert.ok(splineStudio.calls[1].items.some((i) => i[0] === "anchor"));
});
