// Detecção de áreas fechadas elementares e união de múltiplas regiões selecionadas para extrusão/revolução.
// node tests/model3d/extrude-regioes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const geometryPath = path.resolve(here, "../../js/modulos/model3d/esboco/sketch-geometry.js");

function loadSketchBase() {
  const code = fs.readFileSync(geometryPath, "utf8");
  const windowObj = { SketchTools: { TOOLS: {}, VARIANTS: {} } };
  new Function("window", code)(windowObj);
  return windowObj.SketchBase;
}

function loopArea(loop) {
  if (loop.type === "rect") return Math.abs(loop.w * loop.h);
  if (loop.type === "circle") return Math.PI * loop.r * loop.r;
  const pts = [loop.start, ...loop.segments.slice(0, -1).map((s) => s.to)];
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}

const { extractRegions, combineRegions } = loadSketchBase();

test("quatro linhas soltas que se cruzam formam uma área fechada sem pontas sobrando", () => {
  const loops = [
    { type: "path", open: true, start: [-10, 0], segments: [{ to: [30, 0] }] },
    { type: "path", open: true, start: [-10, 20], segments: [{ to: [30, 20] }] },
    { type: "path", open: true, start: [0, -10], segments: [{ to: [0, 30] }] },
    { type: "path", open: true, start: [20, -10], segments: [{ to: [20, 30] }] },
  ];

  const regions = extractRegions(loops);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].holes.length, 0);
  assert.ok(Math.abs(regions[0].area - 400) < 0.5, `área esperada 400, veio ${regions[0].area}`);

  const out = combineRegions(regions, [0]);
  assert.equal(out.length, 1);
  assert.equal(out[0].open, undefined);
  assert.equal(out[0].segments.length, 4);
  assert.ok(Math.abs(loopArea(out[0]) - 400) < 0.5);
});

test("retângulo cortado ao meio gera 2 áreas selecionáveis e Ctrl+clique funde sem costura interna", () => {
  const loops = [
    { type: "rect", x: 0, y: 0, w: 20, h: 10 },
    { type: "path", open: true, start: [10, -5], segments: [{ to: [10, 15] }] },
  ];

  const regions = extractRegions(loops);
  assert.equal(regions.length, 2);
  for (const r of regions) {
    assert.ok(Math.abs(r.area - 100) < 0.5, `cada metade deve ter área 100, veio ${r.area}`);
  }

  // Selecionar apenas uma metade
  const one = combineRegions(regions, [0]);
  assert.equal(one.length, 1);
  assert.ok(Math.abs(loopArea(one[0]) - 100) < 0.5);

  // Selecionar as duas metades: aresta interna em x=10 deve se cancelar
  const both = combineRegions(regions, [0, 1]);
  assert.equal(both.length, 1);
  assert.equal(both[0].segments.length, 4, "união de duas metades do retângulo deve ter 4 lados sem costura interna");
  assert.ok(Math.abs(loopArea(both[0]) - 200) < 0.5);
});

test("círculo dentro de retângulo separa anel e miolo e preserva contornos nativos", () => {
  const loops = [
    { type: "rect", x: 0, y: 0, w: 40, h: 40 },
    { type: "circle", cx: 20, cy: 20, r: 5 },
  ];

  const regions = extractRegions(loops);
  assert.equal(regions.length, 2);

  const ringIdx = regions.findIndex((r) => r.holes.length === 1);
  const coreIdx = regions.findIndex((r) => r.holes.length === 0);
  assert.notEqual(ringIdx, -1);
  assert.notEqual(coreIdx, -1);

  const ringArea = 40 * 40 - Math.PI * 25;
  const coreArea = Math.PI * 25;
  assert.ok(Math.abs(regions[ringIdx].area - ringArea) < 2);
  assert.ok(Math.abs(regions[coreIdx].area - coreArea) < 2);

  // Só o anel: devolve retângulo nativo + círculo nativo (furo)
  const ringLoops = combineRegions(regions, [ringIdx]);
  assert.equal(ringLoops.length, 2);
  assert.deepEqual(ringLoops.map((l) => l.type).sort(), ["circle", "rect"]);

  // Só o miolo: devolve apenas o círculo nativo
  const coreLoops = combineRegions(regions, [coreIdx]);
  assert.equal(coreLoops.length, 1);
  assert.equal(coreLoops[0].type, "circle");

  // Anel + miolo juntos: furo se cancela e sobra apenas o retângulo nativo inteiro
  const merged = combineRegions(regions, [ringIdx, coreIdx]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].type, "rect");
});

test("dois círculos sobrepostos produzem 3 áreas fechadas e união completa vira 1 contorno", () => {
  const loops = [
    { type: "circle", cx: 0, cy: 0, r: 10 },
    { type: "circle", cx: 10, cy: 0, r: 10 },
  ];

  const regions = extractRegions(loops);
  assert.equal(regions.length, 3);

  const totalArea = regions.reduce((s, r) => s + r.area, 0);
  const expectedUnion = 2 * Math.PI * 100 - (2 * 100 * (Math.PI / 3) - (100 * Math.sqrt(3)) / 2);
  assert.ok(Math.abs(totalArea - expectedUnion) < 5, `área total esperada ~${expectedUnion.toFixed(1)}, veio ${totalArea.toFixed(1)}`);

  const all = combineRegions(regions, [0, 1, 2]);
  assert.equal(all.length, 1);
  assert.ok(Math.abs(loopArea(all[0]) - expectedUnion) < 5);
});

test("linhas de construção são ignoradas na detecção de regiões", () => {
  const loops = [
    { type: "rect", x: 0, y: 0, w: 20, h: 10 },
    { type: "path", open: true, construction: true, start: [10, -5], segments: [{ to: [10, 15] }] },
  ];

  const regions = extractRegions(loops);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].outerNative?.type, "rect");
});

test("linhas abertas sem área fechada devolvem lista vazia e seleção vazia devolve vazio", () => {
  const openOnly = [
    { type: "path", open: true, start: [0, 0], segments: [{ to: [20, 0] }] },
    { type: "path", open: true, start: [10, -10], segments: [{ to: [10, 10] }] },
  ];
  assert.deepEqual(extractRegions(openOnly), []);
  assert.deepEqual(combineRegions([], []), []);
});
