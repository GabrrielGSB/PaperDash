// Desenho técnico: a medida digitada na Lousa, e as contas que o editor de símbolos do SPICE pega emprestadas dela
//   node tests/board/desenho-tecnico.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const modulos = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "js", "modulos");
const plain = (v) => JSON.parse(JSON.stringify(v));

function pagina(files, extra) {
  const ctx = vm.createContext({ console, BoardEditor: {}, Model3DStudio: {}, escapeHtml: String, document: { documentElement: { classList: { contains: () => false } } }, ...extra });
  ctx.window = ctx;
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(modulos, f), "utf8"), ctx, { filename: f });
  return ctx;
}

const rascunho = (tool, points, cursor) => ({ tool, points: points.map(([x, y]) => ({ x, y })), cursor: { x: cursor[0], y: cursor[1] }, snap: null });
const contas = [
  ["linha 3-4-5, para baixo e à direita", rascunho("cad:line", [[10, 10]], [40, 50]), { p0: { x: 10, y: 10 }, target: { x: 40, y: 50 }, len: 50, angleDeg: 306.9 }],
  ["polilinha: conta a partir do último ponto", rascunho("cad:polyline", [[0, 0], [100, 0]], [100, -20]), { target: { x: 100, y: -20 }, len: 20, angleDeg: 90 }],
  ["retângulo puxado para cima e à esquerda", rascunho("cad:rect", [[50, 40]], [20, 30]), { x: 20, y: 30, w: 30, h: 10 }],
  ["círculo", rascunho("cad:circle", [[0, 0]], [6, 8]), { r: 10, points: null }]
];
const confere = (host) => {
  for (const [nome, draft, esperado] of contas) {
    host.cadDraft = draft;
    const g = plain(host.computeCadDraftGeometry());
    for (const [campo, v] of Object.entries(esperado)) assert.deepEqual(g[campo], v, `${nome}: ${campo}`);
  }
  host.cadDraft = rascunho("cad:polygon", [[0, 0]], [10, 0]);
  const hexagono = plain(host.computeCadDraftGeometry());
  assert.equal(hexagono.points.length, 6);
  for (const [x, y] of hexagono.points) assert.ok(Math.abs(Math.hypot(x, y) - 10) < 0.02);
};

test("as contas do traço funcionam só com a Lousa, sem nada do SPICE", () => {
  confere(pagina(["lousa/desenho-tecnico/board-cad.js"]).BoardEditor);
});

test("o editor de símbolos do SPICE desenha com essas contas", () => {
  const { SpiceDesignEditor } = pagina(["lousa/desenho-tecnico/board-cad.js", "spice/esquematico/spice-design-editor.js"]);
  const host = SpiceDesignEditor.createCadHost([]);
  confere(host);
  host.cadDraft = rascunho("cad:rect", [[50, 40]], [20, 30]);
  assert.match(host.renderCadOverlaySvg(), /<rect x="20" y="30" width="30" height="10"/);
});

test("medida digitada manda no traço do editor de símbolos do SPICE", () => {
  const { SpiceDesignEditor } = pagina(["lousa/desenho-tecnico/board-cad.js", "spice/esquematico/spice-design-editor.js"]);
  const host = SpiceDesignEditor.createCadHost([]);
  const digitado = (tool, points, cursor, buf0, buf1) => {
    host.cadDraft = { ...rascunho(tool, points, cursor), inputBuf0: buf0, inputBuf1: buf1 };
    return plain(host.computeCadDraftGeometry());
  };
  // Reta: comprimento 50 e ângulo 90 (para cima), mesmo com o cursor em outro lugar
  assert.deepEqual(digitado("cad:line", [[10, 10]], [40, 50], "50", "90").target, { x: 10, y: -40 });
  // Só comprimento, com vírgula: segue a direção do cursor (3-4-5 para baixo e à direita)
  assert.deepEqual(digitado("cad:line", [[0, 0]], [30, 40], "2,5", "").target, { x: 1.5, y: 2 });
  // Retângulo: largura e altura digitadas, lado pelo cursor
  const ret = digitado("cad:rect", [[50, 40]], [20, 30], "30", "12");
  assert.deepEqual([ret.x, ret.y, ret.w, ret.h], [20, 28, 30, 12]);
  // Círculo e polígono: raio digitado
  assert.equal(digitado("cad:circle", [[0, 0]], [6, 8], "7", "").r, 7);
  const pol = digitado("cad:polygon", [[0, 0]], [10, 0], "5", "");
  for (const [x, y] of pol.points) assert.ok(Math.abs(Math.hypot(x, y) - 5) < 0.02);
});

// A Lousa desenha com o esboço da Modelagem 3D. Aqui, o que importa é o ponto que os números digitados marcam
test("medida digitada durante o desenho na Lousa", () => {
  const el = () => ({ style: {}, dataset: {}, value: "", append() {}, appendChild() {}, addEventListener() {}, focus() {}, select() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  const { Model3DStudio: S } = pagina(["model3d/esboco/sketch-tools.js", "model3d/motor/spline.js", "model3d/esboco/sketch-geometry.js", "model3d/esboco/sketch-typed.js"], { document: { createElement: el, activeElement: null } });
  const digitar = (tool, draft, cursor, ...valores) => {
    Object.assign(S, { view: { el: el() }, drawSketch() {}, sketch: { tool, draft, cursor, listeners: { signal: { addEventListener() {} } } } });
    assert.equal(S.openTyped(valores[0]), true);
    valores.forEach((v, i) => Object.assign(S.sketch.typed.inputs[i], { value: v, dataset: { edited: "1" } }));
    S.previewTyped();
    return plain(S.sketch.cursor).map((v) => Math.round(v * 1000) / 1000);
  };
  const linha = { type: "path", start: [10, 0], segments: [] };
  assert.deepEqual(digitar("line", linha, [20, 0], "50", "90"), [10, 50]);
  assert.deepEqual(digitar("line", linha, [10, -3], "2,5"), [10, -2.5], "sem ângulo, segue o mouse");
  assert.deepEqual(digitar("rect", { type: "rect", a: [0, 0] }, [-5, 5], "30", "12"), [-30, 12]);
  assert.deepEqual(digitar("circle", { type: "circle", a: [0, 0] }, [0, 1], "7"), [0, 7]);
});
