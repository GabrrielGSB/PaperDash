// O histórico guarda o modelo já refeito até um passo. O resultado tem de ser o mesmo que refazer a linha inteira, depois de qualquer
// sequência de mudanças: criar, mover, furar, desfazer, voltar, suprimir, trocar a ordem e abrir ramos. Sem navegador
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = (path) => readFileSync(new URL(`../../js/modulos/model3d/${path}`, import.meta.url), "utf8");
const plain = (v) => JSON.parse(JSON.stringify(v));

function openStudio(files) {
  const context = {
    console, structuredClone, setTimeout, clearTimeout, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, performance, navigator: { hardwareConcurrency: 4 },
    localStorage: { getItem: () => null, setItem() {} }, showToast() {}, escapeHtml: String, addEventListener() {}, APP: {}, projectRef: () => null, projectKey: (k) => k,
    document: { addEventListener() {}, querySelector: () => null, activeElement: null }, DB: { saveModel3d: async () => {} }, matchMedia: () => ({ matches: true }), Model3DFiles: { render() {}, confirm: (_, yes) => yes() },
  };
  context.window = context;
  vm.createContext(context);
  for (const file of files) vm.runInContext(code(file), context);
  const studio = context.Model3DStudio;
  Object.assign(studio, { refresh() {}, cancelOperation() {}, setTool() {}, closeSketch() {}, save() {}, isFlat: (f) => f.type === "sketch" });
  studio.model = studio.newModel("Teste");
  return studio;
}
// Refaz a linha do começo, sem nada guardado
function scratch(studio, count) {
  const line = studio.timeline(), kept = studio.fold;
  studio.fold = null;
  const state = plain(studio.replay(count)), status = [...studio.stepStatus];
  studio.fold = kept;
  return { state, status };
}

test("o modelo refeito aos poucos é igual ao refeito inteiro", () => {
  const studio = openStudio(["model3d-studio.js", "historico/history.js", "historico/parametric.js"]);
  let seed = 11, n = 0;
  const pick = (k) => { seed = (seed * 16807) % 2147483647; return seed % k; }, one = (list) => list[pick(list.length)];
  const box = () => ({ id: `c${++n}`, type: "box", name: `Caixa ${n}`, params: { x: 10 + pick(9), y: 10, z: 10 }, position: [pick(50), 0, 5], rotation: [0, 0, 0], visible: true });
  const drill = (f) => ({ id: `f${++n}`, type: "thread", name: `Furo ${n}`, params: { m: 4, depth: 10, plain: true, at: [0.5, 0.5, 1], normal: [0, 0, 1] }, position: f.position, rotation: f.rotation, visible: true, children: [{ ...plain(f), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false }] });
  const act = [
    () => studio.change((list) => list.push(box())), () => studio.change((list) => list.push(box())),
    () => studio.change((list) => { if (list.length) { const i = pick(list.length); list.splice(i, 1, drill(list[i])); } }),
    () => studio.change((list) => { if (list.length) { const i = pick(list.length); list.splice(i, 1, drill(list[i])); } }),
    () => studio.change((list) => { if (list.length) one(list).position = [pick(90), pick(90), 5]; }),
    () => studio.change((list) => { const f = one(list.filter((i) => i.type === "box") .concat([{ params: {} }])); f.params.x = 5 + pick(30); }),
    () => studio.change((list) => { if (list.length > 3) list.splice(pick(list.length), 1); }),
    () => studio.undo(), () => studio.redo(),
    () => studio.goToStep(pick(studio.timeline().steps.length + 1)), () => studio.goToStep(studio.timeline().steps.length),
    () => { if (studio.timeline().steps.length) studio.toggleStep(pick(studio.timeline().steps.length)); },
    () => { const k = studio.timeline().steps.length; if (k > 2) studio.moveStep(pick(k), pick(k)); },
    () => { const { branches } = studio.timeline(); if (branches.length) studio.switchBranch(one(branches).id); },
  ];
  let longest = 0;
  for (let i = 0; i < 400; i++) {
    one(act)();
    const line = studio.timeline(), count = i % 4 ? line.marker : pick(line.steps.length + 1), quick = plain(studio.replay(count)), status = [...studio.stepStatus];
    assert.deepEqual({ state: quick, status }, scratch(studio, count), `depois da mudança ${i + 1}`);
    longest = Math.max(longest, line.steps.length);
  }
  assert.ok(longest > 20, `${longest} passos`);
});

test("mais de 400 passos: os antigos viram ponto de partida e o modelo continua o mesmo", () => {
  const studio = openStudio(["model3d-studio.js", "historico/history.js", "historico/parametric.js"]);
  for (let i = 0; i < 430; i++) studio.change((list) => (i % 5 ? (list[i % list.length].position = [i, 0, 0]) : list.push({ id: `p${i}`, type: "box", name: `P${i}`, params: { x: 1, y: 1, z: 1 }, position: [i, 1, 0], rotation: [0, 0, 0], visible: true })));
  const line = studio.timeline();
  assert.equal(line.steps.length, 400);
  assert.deepEqual(plain(studio.replay(line.marker)), scratch(studio, line.marker).state);
  assert.deepEqual(plain(studio.replay(line.marker)).features, plain(studio.model.features));
});

test("passos em sequência dividem o que é igual, sem mudar o que está guardado", () => {
  const studio = openStudio(["model3d-studio.js", "historico/history.js", "historico/parametric.js"]);
  studio.change((list) => list.push({ id: "b", type: "box", name: "Caixa", params: { x: 9, y: 9, z: 9 }, position: [0, 0, 0], rotation: [0, 0, 0], visible: true }));
  const expected = [];
  for (let i = 0; i < 12; i++) studio.change((list) => {
    const f = list[0], next = { id: `h${i}`, type: "thread", name: `Furo ${i}`, params: { m: 3 + i, at: [0, 0, 1] }, position: f.position, rotation: f.rotation, visible: true, children: [{ ...plain(f), position: [0, 0, 0], rotation: [0, 0, 0] }] };
    expected.push(plain(next));
    list.splice(0, 1, next);
  });
  const adds = studio.timeline().steps.slice(1).map((s) => s.ops.find((op) => op.add).add);
  assert.deepEqual(plain(adds), expected);
  assert.equal(adds[11].children[0].children, adds[10].children, "a peça de antes é a mesma, e não outra cópia");
  studio.goToStep(5);
  assert.deepEqual(plain(studio.model.features[0].params), { m: 6, at: [0, 0, 1] });
  studio.model.features[0].children[0].params.m = 99;
  assert.deepEqual(plain(studio.timeline().steps.slice(1).map((s) => s.ops.find((op) => op.add).add)), expected, "mexer no modelo não mexe nos passos");
});
