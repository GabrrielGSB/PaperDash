// Animação do 3D Studio (Etapa 1): faixas, pose, juntas, desfazer, tocar e colaboração. Sem navegador
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dropKeys, ease, keyTimes, moveKeys, movedParts, pickOf, poseAt, removeKey, setKey, sameTarget, snapTime, tidy, timeAt, trackOf, valueAt } from "../../js/modulos/model3d/animacao/animation-core.js";
import { groupRecord, poseOf, solve } from "../../js/modulos/model3d/montagem/joints-solve.js";

const near = (a, b, tol, what = "") => [].concat(a).forEach((v, i) => assert.ok(Math.abs(v - [].concat(b)[i]) <= tol, `${what} ${a}, esperado ${b}`));
const track = (keys, target = { kind: "param", name: "x" }, more = {}) => ({ id: "t", target, keys: keys.map(([t, v, e]) => ({ t, v, ease: e || "linear" })), ...more });
const part = (id, position = [0, 0, 0], more = {}) => ({ id, type: "box", params: {}, position, rotation: [0, 0, 0], ...more });
const top = { p: [0, 0, 10], z: [0, 0, 1], x: [1, 0, 0] }, bottom = { p: [0, 0, -10], z: [0, 0, -1], x: [1, 0, 0] };
const joint = (id, parent, child, type, more = {}) => ({ id, name: id, type, parent, child, a: top, b: bottom, base: 0, ...more });
const at = (pose, id) => pose.features.find((f) => f.id === id);
const anim = (...tracks) => ({ id: "an", seconds: 10, tracks: tracks.map(([target, keys, more], i) => ({ ...track(keys || [], target, more), id: `t${i}` })) });

test("valor da faixa: começo, meio, fim, fora do intervalo, sem quadros e com um só", () => {
  const f = track([[1, 10], [3, 30], [4, 0]]);
  assert.deepEqual([0, 1, 2, 3, 3.5, 4, 9].map((t) => valueAt(f, t)), [10, 10, 20, 30, 15, 0, 0]);
  assert.equal(valueAt(track([]), 1), undefined); assert.equal(valueAt(track([[2, 7]]), 0), 7);
  const many = track(Array.from({ length: 1000 }, (_, i) => [i, i * 2])); assert.equal(valueAt(many, 567.5), 1135);
});

test("suavização: pontas exatas, sem voltar atrás, degrau e curva própria", () => {
  for (const e of ["linear", "smooth", "in", "out", "hold", [0.42, 0, 0.58, 1]]) { assert.equal(ease(e, 0), 0); assert.equal(ease(e, 1), 1); let last = 0; for (let x = 0; x <= 1; x += 0.05) { const v = ease(e, x); assert.ok(v >= last - 1e-9); last = v; } }
  near([ease("smooth", 0.25), ease("in", 0.5), ease("out", 0.5), ease("hold", 0.99)], [0.15625, 0.25, 0.75, 0], 1e-9);
  near(ease([0.25, 0.1, 0.25, 1], 0.5), 0.8024, 1e-3, "igual ao ease do CSS"); near(ease([0, 0, 1, 1], 0.3), 0.3, 1e-6);
  assert.equal(ease("inventada", 0.25), 0.15625); assert.equal(ease("constructor", 0.25), 0.15625);
});

test("valores: listas, cores, câmera e liga-desliga", () => {
  assert.deepEqual(valueAt(track([[0, [0, 10, 20]], [2, [10, 10, 0]]]), 1), [5, 10, 10]);
  assert.equal(valueAt(track([[0, "#000000"], [1, "#ff8000"]]), 0.5), "#804000");
  assert.deepEqual([0, 0.9, 1].map((t) => valueAt(track([[0, true], [1, false]]), t)), [true, true, false]);
  assert.deepEqual(valueAt(track([[0, { position: [0, 0, 0], fov: 40 }], [1, { position: [2, 4, 6], fov: 60 }]]), 0.5), { position: [1, 2, 3], fov: 50 });
});

test("rotação: caminho mais curto, passa por 180° sem salto, e voltas inteiras quando se pede", () => {
  const target = { kind: "part", id: "a", key: "rotation" }, short = track([[0, [0, 0, 170]], [1, [0, 0, -170]]], target);
  near(Math.abs(valueAt(short, 0.5)[2]), 180, 1e-6); near(valueAt(short, 0.25)[2], 175, 1e-6);
  let last = null; for (let t = 0; t <= 1; t += 0.02) { const z = valueAt(short, t)[2]; if (last !== null) assert.ok(Math.abs((((z - last) % 360) + 540) % 360 - 180) < 1); last = z; }
  assert.deepEqual(valueAt(track([[0, [0, 0, 0]], [1, [0, 0, 720]]], target, { turns: true }), 0.25), [0, 0, 180]);
  assert.deepEqual(valueAt(short, 1), [0, 0, -170], "no quadro, o valor é o gravado");
});

test("relógio: repetir e parar no fim", () => {
  assert.deepEqual([-1, 2, 7].map((s) => timeAt({ seconds: 5 }, s)), [0, 2, 5]); assert.deepEqual([2, 7, 10].map((s) => timeAt({ seconds: 5, loop: true }, s)), [2, 2, 0]);
});

test("peças soltas: a pose anda e o modelo fica idêntico", () => {
  const model = { features: [part("a"), part("b", [50, 0, 0])], joints: [] }, before = JSON.stringify(model);
  const pose = poseAt(model, anim([{ kind: "part", id: "a", key: "position" }, [[0, [0, 0, 0]], [2, [10, 20, 0]]]], [{ kind: "part", id: "b", key: "rotation" }, [[0, [0, 0, 0]], [2, [90, 0, 0]]]]), 1);
  assert.deepEqual(at(pose, "a").position, [5, 10, 0]); near(at(pose, "b").rotation, [45, 0, 0], 1e-3);
  assert.deepEqual(movedParts(model.features, pose.features).map((f) => f.id), ["a", "b"]); assert.equal(pose.problems.size, 0); assert.equal(JSON.stringify(model), before);
});

test("juntas: a peça presa vai para onde a junta manda, em cadeia e com limite", () => {
  const model = { features: [part("base"), part("arm", [0, 0, 20]), part("hand", [0, 0, 40])], joints: [joint("j1", "base", "arm", "revolute", { angle: 0, min: 0, max: 60 }), joint("j2", "arm", "hand", "slider", { slide: 0 })] };
  solve(model); const before = JSON.stringify(model), a = anim([{ kind: "joint", id: "j1", key: "angle" }, [[0, 0], [2, 90]]], [{ kind: "joint", id: "j2", key: "slide" }, [[0, 0], [2, 8]]]);
  let pose = poseAt(model, a, 1); assert.equal(pose.joints[0].angle, 45); near(at(pose, "arm").rotation[2], 45, 2e-3); near(at(pose, "hand").position, [0, 0, 44], 2e-3); assert.equal(pose.problems.size, 0);
  assert.deepEqual(at(pose, "arm").position, poseOf(at(pose, "base"), at(pose, "arm"), pose.joints[0]).position);
  pose = poseAt(model, a, 2); assert.equal(pose.joints[0].angle, 60); assert.deepEqual([...pose.problems], [["t0", "limit"]]); assert.equal(JSON.stringify(model), before);
});

test("base solta leva junto o que está preso nela; a peça presa não aceita posição própria", () => {
  const model = { features: [part("base"), part("arm", [0, 0, 20])], joints: [joint("j1", "base", "arm", "revolute", { angle: 0 })] }; solve(model);
  const pose = poseAt(model, anim([{ kind: "part", id: "base", key: "position" }, [[0, [0, 0, 0]], [1, [30, 0, 0]]]], [{ kind: "part", id: "arm", key: "position" }, [[0, [9, 9, 9]]]]), 1);
  near(at(pose, "arm").position, [30, 0, 20], 2e-3); assert.deepEqual([...pose.problems], [["t1", "held"]]);
});

test("engrenagens: a comandada segue, e não aceita faixa própria", () => {
  const model = { features: [part("base"), part("a", [0, 0, 20]), part("b", [0, 0, 20])], joints: [joint("j1", "base", "a", "revolute", { angle: 0 }), joint("j2", "base", "b", "revolute", { angle: 0 }), { id: "l", type: "link", from: { joint: "j1", key: "angle" }, to: { joint: "j2", key: "angle" }, ratio: -2 }] }; solve(model);
  const pose = poseAt(model, anim([{ kind: "joint", id: "j1", key: "angle" }, [[0, 0], [1, 100]]], [{ kind: "joint", id: "j2", key: "angle" }, [[0, 5]]]), 0.5);
  assert.deepEqual(pose.joints.slice(0, 2).map((j) => j.angle), [50, -100]); assert.deepEqual([...pose.problems], [["t1", "linked"]]);
});

test("grupo rígido: mover qualquer uma leva as outras", () => {
  const features = [part("a"), part("b", [10, 0, 0])], model = { features, joints: [{ id: "g", type: "group", parts: groupRecord(features) }] };
  const pose = poseAt(model, anim([{ kind: "part", id: "b", key: "position" }, [[0, [10, 0, 0]], [1, [10, 40, 0]]]]), 1);
  assert.deepEqual([at(pose, "a").position, at(pose, "b").position], [[0, 40, 0], [10, 40, 0]]);
});

test("parâmetros, vista explodida, aparência e câmera saem da mesma pose", () => {
  const model = { features: [part("a")], joints: [], variables: [{ name: "largura", expr: "20" }] }, formula = (expr, t) => { if (expr === "ruim") throw new Error("x"); return 20 + 5 * t; };
  const a = anim([{ kind: "param", name: "largura" }], [{ kind: "explode" }, [[0, 0], [1, 2]]], [{ kind: "part", id: "a", key: "opacity" }, [[0, 1], [1, 0]]], [{ kind: "part", id: "a", key: "visible" }, [[0, false]]], [{ kind: "camera" }, [[0, { fov: 40 }]]], [{ kind: "param", name: "nada" }, [[0, 1]]], [{ kind: "param", name: "largura" }]);
  a.tracks[0] = { id: "t0", target: a.tracks[0].target, expr: "20 + 5*t" }; a.tracks[6] = { id: "t6", target: a.tracks[6].target, expr: "ruim" };
  const pose = poseAt(model, a, 1, { formula });
  assert.deepEqual([pose.params, pose.explode, pose.camera], [{ largura: 25 }, 1, { fov: 40 }]); assert.deepEqual(pose.looks.get("a"), { opacity: 0, visible: false });
  assert.deepEqual([...pose.problems], [["t5", "missing"], ["t6", "formula"]]);
});

test("alvo apagado ou valor estranho não derruba as outras faixas", () => {
  const model = { features: [part("a")] };
  const pose = poseAt(model, anim([{ kind: "part", id: "sumiu", key: "position" }, [[0, [1, 1, 1]]]], [{ kind: "part", id: "a", key: "position" }, [[0, [1, "x", 1]]]], [{ kind: "joint", id: "j", key: "angle" }, [[0, 1]]], [{ kind: "part", id: "a", key: "rotation" }, [[0, [0, 0, 30]]]]), 0);
  assert.deepEqual([...pose.problems.values()], ["missing", "value", "missing"]); assert.deepEqual([at(pose, "a").position, at(pose, "a").rotation], [[0, 0, 0], [0, 0, 30]]);
});

test("edição: gravar, trocar e apagar quadros; arrumar o que veio de fora", () => {
  const t = { id: "t", target: { kind: "part", id: "a", key: "position" } }, v = [1, 2, 3];
  setKey(t, 2, v); setKey(t, 0, [0, 0, 0], "hold"); setKey(t, 1, [5, 5, 5]); setKey(t, 1, [6, 6, 6]); v[0] = 99;
  assert.deepEqual(t.keys.map((k) => [k.t, k.v[0], k.ease]), [[0, 0, "hold"], [1, 6, "smooth"], [2, 1, "smooth"]]); assert.equal(removeKey(t, 1), true); assert.equal(removeKey(t, 1), false);
  assert.equal(trackOf({ tracks: [t] }, { kind: "part", id: "a", key: "position" }), t); assert.ok(!sameTarget(t.target, { kind: "part", id: "a", key: "rotation" }));
  const a = tidy({ id: "x", seconds: -3, fps: "a", tracks: [null, { id: "t", target: { kind: "explode" }, keys: [{ t: 2, v: 1 }, { t: -1, v: 0 }, { t: 0, v: 0, ease: "zzz" }, { t: 2, v: 5, ease: [0, 0, 1, 1] }] }, { target: {} }] });
  assert.deepEqual([a.seconds, a.fps, a.loop, a.tracks.length], [0.1, 30, false, 1]); assert.deepEqual(a.tracks[0].keys, [{ t: 0, v: 0, ease: "smooth" }, { t: 2, v: 5, ease: [0, 0, 1, 1] }]);
});

test("velocidade: 50 peças, 20 faixas e 19 juntas cabem folgado em um quadro", () => {
  const features = Array.from({ length: 50 }, (_, i) => part(`p${i}`, [i * 30, 0, 0])), joints = Array.from({ length: 19 }, (_, i) => joint(`j${i}`, `p${i}`, `p${i + 1}`, "revolute", { angle: 0 })), model = { features, joints }; solve(model);
  const a = anim(...joints.map((j) => [{ kind: "joint", id: j.id, key: "angle" }, [[0, 0], [10, 90]]]), [{ kind: "part", id: "p40", key: "position" }, [[0, [0, 0, 0]], [10, [9, 9, 9]]]]);
  for (let i = 0; i < 30; i++) poseAt(model, a, i / 10); const times = []; for (let i = 0; i < 60; i++) { const s = performance.now(); poseAt(model, a, i / 10); times.push(performance.now() - s); }
  const middle = times.sort((x, y) => x - y)[30]; assert.ok(middle < 16, `${middle.toFixed(2)} ms`);
});

/* ---------------- dentro do estúdio, com a cena de mentira ---------------- */
const store = new Map(), frames = [];
Object.assign(globalThis, { window: globalThis, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, location: new URL("http://localhost/"), APP: { activeTab: "model3d" }, showToast() {}, requestAnimationFrame: (fn) => frames.push(fn),
  document: { addEventListener() {}, querySelector: () => null, readyState: "loading" }, addEventListener() {}, DB: { saveModel3d: async () => {} } });
const run = (file) => vm.runInThisContext(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"), { filename: file });
run("js/modulos/model3d/model3d-studio.js");
const S = globalThis.Model3DStudio;
await import("../../js/modulos/model3d/animacao/animation.js");
await import("../../js/modulos/model3d/animacao/animation-shapes.js");
run("js/modulos/model3d/collab3d.js");
const C = globalThis.Collab3D;
let ids = 0;
Object.assign(S, { uid: (p) => `${p}${++ids}`, persist() {}, save() {}, refresh() { this.stopTimeline(false); }, isShown: () => true, closeSketch() {}, root: { isConnected: true }, solveJoints: null, applyFeatureExpressions: null });
const open = (features = [part("a"), part("b", [50, 0, 0])]) => {
  const placed = []; S.model = { model_id: "m", name: "M", features, joints: [], variables: [] }; S.undoStack = []; S.redoStack = []; S.selection = []; S.synced = 0; S.syncScene = () => { S.synced++; };
  S.view = { place: (f) => placed.push([f.id, ...f.position]), attach() {}, setJointMarks() {}, getCamera: () => ({ position: [100, 0, 50], target: [0, 0, 0], fov: 45 }), setCamera: (c) => { S.aimed = c; } }; return placed;
};
const move = { name: "Vai", seconds: 2, tracks: [{ target: { kind: "part", id: "a", key: "position" }, keys: [{ t: 0, v: [0, 0, 0], ease: "linear" }, { t: 2, v: [20, 0, 0] }] }] };

test("tocar: só a peça que anda é posta, o modelo fica idêntico, e parar redesenha", () => {
  const placed = open(), id = S.addAnimation(move), before = JSON.stringify(S.model); placed.length = 0; frames.length = 0; S.synced = 0;
  S.playTimeline(id); for (const now of [1000, 1500, 2000, 3500]) frames.shift()(now);
  assert.deepEqual(placed, [["a", 5, 0, 0], ["a", 10, 0, 0], ["a", 20, 0, 0]]); assert.equal(frames.length, 0, "no fim, para sozinha, no último instante"); assert.equal(S.timelineRun.playing, false);
  S.stopTimeline(true); assert.equal(S.synced, 1); assert.equal(S.timelineRun, null); assert.equal(JSON.stringify(S.model), before);
});

test("tocar: repete, pausa, e para ao sair da aba", () => {
  const placed = open(), id = S.addAnimation({ ...move, loop: true }); frames.length = 0;
  S.playTimeline(id); for (const now of [0, 1000, 2500]) frames.shift()(now); assert.deepEqual(placed.at(-1), ["a", 5, 0, 0]);
  S.pauseTimeline(); frames.shift()(2600); assert.equal(frames.length, 0); assert.ok(S.timelineRun);
  S.playTimeline(id, 1); APP.activeTab = "outra"; frames.shift()(9000); assert.equal(S.timelineRun, null); APP.activeTab = "model3d";
});

test("desfazer: a animação e as peças, na ordem em que mudaram", () => {
  open(); const id = S.addAnimation(move); S.change((list) => { list[0].position = [7, 0, 0]; }); S.changeAnimations((l) => { l[0].name = "Outro nome"; });
  assert.equal(S.undoStack.length, 3); S.undo(); assert.deepEqual([S.animationOf(id).name, S.model.features[0].position[0]], ["Vai", 7]);
  S.undo(); assert.deepEqual([S.animations().length, S.model.features[0].position[0]], [1, 0]); S.undo(); assert.equal(S.animations().length, 0);
  S.redo(); S.redo(); S.redo(); assert.deepEqual([S.animationOf(id).name, S.model.features[0].position[0]], ["Outro nome", 7]);
  S.changeAnimations(() => {}); assert.equal(S.undoStack.length, 3, "nada mudou: nada a desfazer"); S.removeAnimation(id); assert.equal(S.animations().length, 0);
});

test("nomes sem repetir, e faixas com id próprio ao copiar", () => {
  open(); S.addAnimation(move); const b = S.addAnimation(S.animations()[0]); S.addAnimation(); S.addAnimation();
  assert.deepEqual(S.animations().map((a) => a.name), ["Vai", "Vai 2", "Animação 1", "Animação 2"]); assert.notEqual(S.animations()[0].tracks[0].id, S.animationOf(b).tracks[0].id);
});

test("colaboração: duas pessoas em faixas diferentes da mesma animação, e apagar", () => {
  open(); S.addAnimation({ ...move, tracks: [move.tracks[0], { target: { kind: "explode" }, keys: [{ t: 0, v: 0 }] }] });
  const model = S.model, device = (m) => ({ model: m, shadow: null }), one = device(model), two = device(structuredClone(model)), stacks = new Map();
  const as = (d, fn) => { S.model = d.model; C.shadow = d.shadow; [S.undoStack, S.redoStack] = stacks.get(d) || [[], []]; C.model = () => S.model; const r = fn(); d.shadow = C.shadow; stacks.set(d, [S.undoStack, S.redoStack]); return r; };
  C.saveAssets = () => {}; C.redraw = () => {}; for (const d of [one, two]) as(d, () => C.remember());
  const send = (from, to) => { const ops = as(from, () => C.collectOps()); as(to, () => C.receive(JSON.parse(JSON.stringify(ops)))); return ops; };
  as(one, () => S.changeAnimations((l) => { l[0].tracks[0].keys[1].v = [99, 0, 0]; })); as(two, () => S.changeAnimations((l) => { setKey(l[0].tracks[1], 1, 1); }));
  const a = as(one, () => C.collectOps()), b = as(two, () => C.collectOps()); assert.deepEqual([a.length, b.length], [1, 1], "só a faixa que mudou viaja");
  as(two, () => C.receive(structuredClone(a))); as(one, () => C.receive(structuredClone(b)));
  assert.deepEqual(one.model.animations, two.model.animations); assert.equal(one.model.animations[0].tracks[0].keys[1].v[0], 99); assert.equal(one.model.animations[0].tracks[1].keys.length, 2);
  assert.deepEqual([as(one, () => C.collectOps()), as(two, () => C.collectOps())], [[], []], "sem eco");
  as(one, () => S.undo()); assert.deepEqual([one.model.animations[0].tracks[0].keys[1].v[0], one.model.animations[0].tracks[1].keys.length], [20, 2], "o Ctrl+Z desfaz só o que é meu");
  send(one, two); assert.deepEqual(one.model.animations, two.model.animations);
  as(two, () => S.changeAnimations((l) => { l[0].tracks.pop(); })); send(two, one); assert.equal(one.model.animations[0].tracks.length, 1);
  as(one, () => S.removeAnimation(one.model.animations[0].id)); send(one, two); assert.deepEqual(two.model.animations, []);
  as(one, () => S.addAnimation(move)); send(one, two); assert.deepEqual(one.model.animations, two.model.animations);
});

/* ---------------- Etapa 2: quadros escolhidos e modo Animação ---------------- */
test("quadros escolhidos: mover juntos, sem passar do começo, copiar, substituir e apagar", () => {
  const a = { seconds: 5, fps: 30, tracks: [{ id: "x", target: { kind: "part", id: "a", key: "position" }, keys: [0, 1, 2].map((t) => ({ t, v: [t, 0, 0] })) }, { id: "y", target: { kind: "part", id: "a", key: "rotation" }, keys: [{ t: 1, v: [9, 0, 0] }] }] };
  const of = (t) => a.tracks[t].keys.map((k) => [k.t, k.v[0]]);
  let picks = moveKeys(a, new Set(["x|1", "y|1"]), 1); assert.deepEqual([of(0), of(1)], [[[0, 0], [2, 1]], [[2, 9]]], "o que estava em 2 s deu lugar"); assert.deepEqual([...picks], ["x|2", "y|2"]);
  picks = moveKeys(a, picks, -9); assert.deepEqual([of(0), of(1)], [[[0, 1]], [[0, 9]]]);
  moveKeys(a, new Set(["x|0"]), 0.1 + 0.2, true); assert.deepEqual(of(0), [[0, 1], [0.3, 1]]); assert.deepEqual(keyTimes(a), [0, 0.3]);
  dropKeys(a, new Set([pickOf(a.tracks[1], 0)])); assert.equal(a.tracks.length, 1); assert.equal(moveKeys(a, new Set(), 1).size, 0);
  assert.deepEqual([-1, 0.34, 1.017, 9].map((t) => snapTime(a, t)), [0, 0.333333, 1.033333, 5]);
});

const enter = (features) => { const placed = open(features); Object.assign(S, { anim: null, mode: null, toolPanel: null, meshKeys: new Map(), tool: null, sketch: null }); S.view.setGizmoMode = () => {}; S.refresh = function () { this.stopTimeline(false); this.syncScene(); this.renderAnimation(); }; S.openAnimation(); placed.length = 0; return placed; };
const drop = (id, position, rotation = [0, 0, 0], scale = [1, 1, 1]) => S.applyTransform(id, { position, rotation, scale });
const keysOf = (key = "position", id = "a") => trackOf(S.currentAnimation(), { kind: "part", id, key })?.keys.map((k) => [k.t, ...k.v]);

test("do zero, só com o mouse: soltar, gravar com K, e desfazer cada passo sem tocar no modelo", () => {
  enter(); const model = JSON.stringify(S.model.features); S.selection = ["a"];
  drop("a", [10, 0, 0]); assert.equal(S.animations().length, 0, "sem gravar, nada muda"); assert.deepEqual(S.anim.pose.features[0].position, [10, 0, 0]);
  S.keyHere(); assert.deepEqual(keysOf(), [[0, 10, 0, 0]]); assert.equal(S.anim.loose.size, 0);
  S.seekAnimation(2); drop("a", [30, 0, 0]); S.keyHere(); assert.deepEqual(keysOf(), [[0, 10, 0, 0], [2, 30, 0, 0]]);
  S.seekAnimation(1); assert.deepEqual(S.anim.pose.features[0].position, [20, 0, 0]);
  S.undo(); assert.deepEqual(keysOf(), [[0, 10, 0, 0]]); S.undo(); assert.equal(S.animations().length, 0); assert.ok(S.anim, "o modo segue aberto"); S.redo(); S.redo(); assert.equal(keysOf().length, 2);
  assert.equal(JSON.stringify(S.model.features), model); S.closeAnimation(); assert.equal(S.anim, null); assert.equal(JSON.stringify(S.model.features), model);
});

test("Gravar poses: cada movimento vira quadro; faixa nova no meio ganha o começo; várias peças juntas", () => {
  enter(); S.selection = ["a", "b"]; S.addAnimation(); S.anim.record = true; S.seekAnimation(1.5);
  drop("a", [5, 5, 0]); assert.deepEqual([keysOf(), keysOf("position", "b")], [[[0, 0, 0, 0], [1.5, 5, 5, 0]], [[0, 50, 0, 0], [1.5, 55, 5, 0]]]); assert.equal(keysOf("rotation"), undefined, "só o que mudou");
  S.selection = ["a"]; drop("a", [5, 5, 0], [0, 0, 45]); assert.deepEqual(keysOf("rotation"), [[0, 0, 0, 0], [1.5, 0, 0, 45]]); assert.equal(keysOf().length, 2);
  drop("a", [6, 5, 0], [0, 0, 45]); assert.deepEqual(keysOf()[1], [1.5, 6, 5, 0], "o quadro do cursor é trocado");
});

test("andar com o cursor larga a pose não gravada; esticar e campos das propriedades", () => {
  const placed = enter(); S.addAnimation(); S.selection = ["a"]; drop("a", [10, 0, 0]); S.seekAnimation(1); assert.equal(S.anim.loose.size, 0); assert.deepEqual(placed.at(-1), ["a", 0, 0, 0]);
  S.meshKeys.set("a", "x"); drop("a", [0, 0, 0], [0, 0, 0], [2, 1, 1]); assert.equal(S.meshKeys.has("a"), false); assert.deepEqual(S.model.features[0].params, {});
  S.anim.record = true; S.setField("position", "1", "7,5"); assert.deepEqual(keysOf(), [[0, 0, 0, 0], [1, 0, 7.5, 0]]); assert.deepEqual(S.model.features[0].position, [0, 0, 0]);
});

test("peça presa por junta volta ao lugar na tela, sem gravar", () => {
  const placed = enter([part("base"), part("arm", [0, 0, 20])]); S.model.joints = [joint("j1", "base", "arm", "revolute", { angle: 0 })]; S.selection = ["arm"]; S.anim.record = true;
  drop("arm", [40, 0, 20]); assert.equal(S.animations().length, 0); assert.deepEqual(placed.at(-1), ["arm", 0, 0, 20]);
  S.selection = ["base"]; S.addAnimation(); S.seekAnimation(1); drop("base", [10, 0, 0]); assert.deepEqual(keysOf("position", "base"), [[0, 0, 0, 0], [1, 10, 0, 0]]); assert.ok(placed.some((p) => p[0] === "arm" && p[1] === 10));
});

test("tela sempre com a pose certa depois de desfazer e de redesenhar", () => {
  const placed = enter(); S.selection = ["a"]; S.anim.record = true; drop("a", [10, 0, 0]); placed.length = 0; S.undo(); assert.deepEqual(placed.at(-1), ["a", 0, 0, 0]); assert.deepEqual(S.posedPart(S.model.features[0]).position, [0, 0, 0]);
  S.redo(); assert.deepEqual(S.posedPart(S.model.features[0]).position, [10, 0, 0]); S.refresh(); assert.deepEqual(S.posedPart(S.model.features[0]).position, [10, 0, 0]);
});

test("tocar no modo: o cursor anda, pausa no quadro, pula entre quadros-chave, e no fim recomeça", () => {
  enter(); S.pickAnimation(S.addAnimation(move)); frames.length = 0; S.runAnimation(); for (const now of [0, 510]) frames.shift()(now); assert.equal(S.anim.t, 0.51); assert.deepEqual(S.posedPart(S.model.features[0]).position, [5.1, 0, 0]);
  S.runAnimation(); assert.equal(S.timelineRun.playing, false); assert.equal(S.anim.t, 0.5); S.jumpAnimation(1); assert.equal(S.anim.t, 2); S.jumpAnimation(-1); assert.equal(S.anim.t, 0); S.stepAnimation(3); assert.equal(S.anim.t, 0.1);
  frames.length = 0; S.runAnimation(); for (const now of [0, 5000]) frames.shift()(now); assert.equal(S.anim.t, 2); assert.equal(frames.length, 0); S.runAnimation(); frames.shift()(9000); assert.equal(S.anim.t, 0);
});

test("copiar e colar no cursor, mudar a suavização e trocar de animação", () => {
  enter(); S.pickAnimation(S.addAnimation(move)); const id = S.currentAnimation().tracks[0].id; S.anim.picked = new Set([`${id}|0`, `${id}|2`]); assert.equal(S.copyPicked(), true); S.easePicked("hold"); assert.deepEqual(S.currentAnimation().tracks[0].keys.map((k) => k.ease), ["hold", "hold"]);
  S.editAnimation((a) => { a.seconds = 9; }); S.seekAnimation(4); S.pasteKeys(); assert.deepEqual(keysOf().map((k) => k[0]), [0, 2, 4, 6]); assert.equal(S.anim.picked.size, 2); S.movePicked(1); assert.deepEqual(keysOf().map((k) => k[0]), [0, 2, 5, 7]); S.deletePicked(); assert.equal(keysOf().length, 2);
  const first = S.anim.id; S.pickAnimation(S.addAnimation(S.currentAnimation())); assert.equal(S.currentAnimation().name, "Vai 2"); S.deletePicked(); S.removeAnimation(S.anim.id); assert.equal(S.anim.id, first);
});

test("abrir uma ferramenta ou outro modelo fecha o modo e devolve as peças", () => {
  enter(); S.selection = ["a"]; S.anim.record = true; drop("a", [10, 0, 0]); S.synced = 0; S.toolPanel = {}; S.refresh(); assert.equal(S.anim, null); assert.ok(S.synced); assert.deepEqual(S.posedPart(S.model.features[0]).position, [0, 0, 0]);
});

/* ---------------- Etapa 3: juntas, contato e vista explodida ---------------- */
const { explodeShift, fromSweeps } = await import("../../js/modulos/model3d/animacao/animation-core.js"), { animate, pull } = await import("../../js/modulos/model3d/montagem/joints-solve.js"), THREE = await import("../../vendor/three/three.module.js");
const jointKeys = (id = "j1", key = "angle") => trackOf(S.currentAnimation(), { kind: "joint", id, key })?.keys.map((k) => [k.t, k.v]);
const withJoints = (features, joints) => { const m = { features, joints }; solve(m); const placed = enter(m.features); S.model.joints = m.joints; S.renderAnimation(); placed.length = 0; return placed; };
const spin = (deg) => [0, 0, deg];

test("arrastar a peça presa grava o valor da junta, dentro do limite, sem virar posição", () => {
  withJoints([part("base"), part("arm", [0, 0, 20])], [joint("j1", "base", "arm", "revolute", { angle: 0, min: 0, max: 60 })]); S.selection = ["arm"]; S.anim.record = true; S.addAnimation(); S.seekAnimation(1);
  const now = S.anim.pose.features[1]; drop("arm", now.position, [now.rotation[0], now.rotation[1], now.rotation[2] + 30]); near(jointKeys()[1], [1, 30], 0.01); assert.deepEqual(jointKeys()[0], [0, 0]); assert.equal(keysOf("rotation", "arm"), undefined);
  S.seekAnimation(2); const at2 = S.anim.pose.features[1]; drop("arm", at2.position, [at2.rotation[0], at2.rotation[1], at2.rotation[2] + 80]); near(jointKeys()[2], [2, 60], 0.01, "parou no limite"); assert.equal(S.model.joints[0].angle, 0);
  assert.equal(S.poseJoint("j1", "max", "5"), false, "limites são do modelo"); S.poseJoint("j1", "angle", "15"); near(jointKeys()[2], [2, 15], 1e-6);
});

test("sem limites, o giro da junta continua contando: 170° mais 20° dá 190°", () => {
  const model = { features: [part("base"), part("arm", [0, 0, 20])], joints: [joint("j1", "base", "arm", "revolute", { angle: 170 })] }; solve(model); const arm = model.features[1];
  const { changed } = pull(model, new Map([["arm", { rotation: [arm.rotation[0], arm.rotation[1], arm.rotation[2] + 20] }]])); near(changed[0].v, 190, 0.01); assert.equal(model.joints[0].angle, 170);
  Object.assign(model.joints[0], { angle: 85, min: 0, max: 120 }); solve(model); const r = model.features[1].rotation;
  for (const [by, want] of [[140, 120], [-140, 0], [20, 105]]) near(pull(model, new Map([["arm", { rotation: [r[0], r[1], r[2] + by] }]])).changed[0].v, want, 0.01, `mais ${by}°`);
});

test("engrenagem: arrastar a comandada move a que comanda; K na comandada avisa", () => {
  withJoints([part("base"), part("a", [0, 0, 20]), part("b", [0, 0, 20])], [joint("j1", "base", "a", "revolute", { angle: 0 }), joint("j2", "base", "b", "revolute", { angle: 0 }), { id: "l", type: "link", from: { joint: "j1", key: "angle" }, to: { joint: "j2", key: "angle" }, ratio: -2 }]);
  S.selection = ["b"]; S.keyHere(); assert.equal(S.animations().length, 0); S.anim.record = true; const b = S.anim.pose.features[2]; drop("b", b.position, [b.rotation[0], b.rotation[1], b.rotation[2] + 40]); assert.equal(jointKeys("j2"), undefined); near(Math.abs(jointKeys("j1")[0][1]), 20, 0.02);
  near(S.anim.pose.joints[1].angle, -2 * S.anim.pose.joints[0].angle, 0.01); S.selection = ["a"]; S.anim.record = false; S.seekAnimation(1); S.keyHere(); assert.equal(jointKeys("j1").length, 2);
});

test("base e braço arrastados juntos: só a base ganha posição", () => {
  withJoints([part("base"), part("arm", [0, 0, 20])], [joint("j1", "base", "arm", "revolute", { angle: 0 })]); S.selection = ["base", "arm"]; S.anim.record = true; drop("base", [15, 0, 0]); assert.deepEqual(keysOf("position", "base"), [[0, 15, 0, 0]]); assert.equal(jointKeys(), undefined); near(S.anim.pose.features[1].position, [15, 0, 20], 0.01);
});

test("vista explodida: distância cheia, fila da mais longe à mais perto, e tudo fechado em 0", () => {
  const offsets = new Map([["a", [0, 0, 0]], ["b", [0, 0, 30]], ["c", [0, 0, 60]], ["d", [60, 0, 0]]]), z = (m) => ["b", "c", "d"].map((k) => Math.hypot(...m.get(k)));
  assert.deepEqual(z(explodeShift(offsets, 0.5, false)), [15, 30, 30]); assert.deepEqual(z(explodeShift(offsets, 0.5, true)), [0, 60, 60], "as iguais saem juntas"); assert.deepEqual(z(explodeShift(offsets, 0.75, true)), [15, 60, 60]); assert.deepEqual(z(explodeShift(offsets, 1, true)), [30, 60, 60]); assert.deepEqual(z(explodeShift(offsets, 0, true)), [0, 0, 0]);
});

test("explodir no modo: controle, gravar, uma de cada vez, e arrastar com ela aberta não soma o afastamento", () => {
  enter(); S.bodies = () => S.model.features; S.restOffsets = () => new Map([["b", [0, 0, 40]]]); S.previewExplode(0.5); assert.deepEqual(S.anim.pose.features[1].position, [50, 0, 20]); assert.equal(S.animations().length, 0); S.keyHere();
  const track = () => trackOf(S.currentAnimation(), { kind: "explode" }); assert.deepEqual(track().keys.map((k) => [k.t, k.v]), [[0, 0.5]]); S.staggerExplode(); assert.equal(track().stagger, true); S.staggerExplode();
  S.selection = ["b"]; S.anim.record = true; drop("b", [60, 0, 20]); assert.deepEqual(keysOf("position", "b"), [[0, 60, 0, 0]]); assert.deepEqual(S.anim.pose.features[1].position, [60, 0, 20]);
  S.setField("position", "2", "25"); assert.deepEqual(keysOf("position", "b"), [[0, 60, 0, 5]]);
});

test("prévia das juntas em quadros-chave: o mesmo movimento, fechando o ciclo", () => {
  const joints = [joint("j1", "a", "b", "revolute", { angle: 30, min: 0, max: 90, period: 4 }), joint("j2", "b", "c", "slider", { slide: 0, period: 6 }), joint("j3", "c", "d", "revolute", { angle: 10, period: 3 })];
  const made = fromSweeps(joints); assert.equal(made.seconds, 12); const start = new Map(joints.map((j) => [j.id, { ...j }])), live = joints.map((j) => ({ ...j }));
  for (let t = 0; t <= 12; t += 0.25) { animate(live, start, t); for (const track of made.tracks) { const want = live.find((j) => j.id === track.target.id)[track.target.key] || 0, got = valueAt(track, t); near(got, want, track.target.id === "j3" ? 1e-6 : 1, `${track.target.id} em ${t}`); } }
  for (const track of made.tracks.slice(0, 2)) near(valueAt(track, 0), valueAt(track, 12), 1e-3); assert.equal(fromSweeps([]), null);
  withJoints([part("base"), part("arm", [0, 0, 20])], [joint("j1", "base", "arm", "revolute", { angle: 0, period: 2 })]); S.bodies = () => S.model.features; S.presetAnimation("joints"); assert.deepEqual([S.currentAnimation().seconds, S.currentAnimation().loop, jointKeys()], [2, true, [[0, 0], [2, 360]]]);
  S.presetAnimation("explode"); assert.equal(S.currentAnimation().tracks.length, 2); S.presetAnimation("explode"); assert.equal(S.currentAnimation().tracks.length, 2, "não repete a faixa");
});

test("contato: a cena espera no último quadro livre e segue quando desencosta, igual tocando ou pulando", () => {
  enter([part("a"), part("wall", [40, 0, 0])]); const box = new THREE.BoxGeometry(20, 20, 20); box.setIndex(box.index); S.view.geometryOf = () => box; S.model.joints = [{ id: "c", type: "contact", parts: ["a", "wall"] }];
  S.pickAnimation(S.addAnimation({ name: "Bate", seconds: 4, tracks: [{ target: { kind: "part", id: "a", key: "position" }, keys: [[0, 0], [2, 40], [4, 0]].map(([t, x]) => ({ t, v: [x, 0, 0], ease: "linear" })) }] }));
  const x = (t) => { S.seekAnimation(t); return S.anim.pose.features[0].position[0]; }; near(x(0.5), 10, 1e-6); near(x(2), 20, 0.8, "parou na parede"); assert.equal(S.anim.pose.blocked, true); near(x(3.5), 10, 1e-6); assert.equal(S.anim.pose.blocked, false);
  const jumped = x(1.7); S.contactMemo = null; for (let t = 0; t < 1.7; t += 0.1) x(t); assert.equal(x(1.7), jumped);
  S.seekAnimation(0); S.selection = ["a"]; S.anim.record = true; drop("a", [38, 0, 0]); near(S.anim.pose.features[0].position[0], 20, 0.2, "arrastar também para no contato");
  S.view.geometryOf = undefined;
});

/* ---------------- Etapa 4: câmera, aparência e vídeo ---------------- */
const { codecsFor, muxMP4, muxWebM } = await import("../../js/modulos/model3d/animacao/animation-video.js");
const cam = (position, target = [0, 0, 0], fov = 45) => ({ position, target, fov }), far = (c) => Math.hypot(...c.position.map((v, i) => v - c.target[i]));

test("câmera: gira em volta do alvo pelo lado mais curto, sem atravessar a peça, e de cima não perde o rumo", () => {
  const f = track([[0, cam([100, 0, 0])], [2, cam([-100, 1, 0], [0, 0, 0], 25)]], { kind: "camera" }); assert.deepEqual(valueAt(f, 0), cam([100, 0, 0]));
  for (let t = 0; t <= 2; t += 0.1) near(far(valueAt(f, t)), 100, 0.1, `distância em ${t}`); const half = valueAt(f, 1); near(half.position, [0.5, 100, 0], 0.6); assert.equal(half.fov, 35);
  const back = track([[0, cam([0, -100, 0])], [1, cam([-100, -1, 0])]], { kind: "camera" }); assert.ok(valueAt(back, 0.5).position[0] < -60, "pelo lado mais curto, passando de 180°");
  const up = track([[0, cam([60, 60, 0])], [1, cam([0, 0, 100])]], { kind: "camera" }), near1 = valueAt(up, 0.9).position; near(near1[0], near1[1], 1e-6, "chega ao topo sem girar");
});

test("movimento contínuo: passa pelos quadros sem parar neles, e começa e termina parado", () => {
  const f = track([[0, 0, "flow"], [1, 10, "flow"], [3, 30, "flow"], [4, 20]]), speed = (t) => (valueAt(f, t + 1e-4) - valueAt(f, t - 1e-4)) / 2e-4;
  assert.deepEqual([0, 1, 3, 4].map((t) => valueAt(f, t)), [0, 10, 30, 20]); near(speed(1), 10, 0.01); near(speed(1 - 1e-3), speed(1 + 1e-3), 0.1); assert.ok(Math.abs(speed(0.001)) < 0.2 && Math.abs(speed(3.999)) < 0.2);
  assert.equal(valueAt(track([[0, true, "flow"], [1, false]]), 0.5), true); const c = track([[0, cam([100, 0, 0]), "flow"], [1, cam([0, 100, 0]), "flow"], [2, cam([-100, 0, 0]), "flow"], [3, cam([0, -100, 0])]], { kind: "camera" }); near(far(valueAt(c, 1.5)), 100, 1e-6); near(valueAt(c, 1.5).position, [-70.7, 70.7, 0], 0.1);
});

test("aparência: esconder, transparência e cor vão para a tela e saem ao fechar", () => {
  const shown = []; enter(); S.view.place = (f) => shown.push([f.id, f.visible, f.fade, f.tint]); S.colorText = () => "#818cf8"; S.isFlat = () => false; S.selection = ["a"]; Object.defineProperty(S, "selectedId", { value: "a", configurable: true, writable: true }); S.anim.record = true; S.addAnimation();
  S.seekAnimation(1); S.poseLook("opacity", 0); S.poseLook("color", "#ff0000"); S.poseLook("visible", false); const of = (key) => keysOf(key); assert.deepEqual(trackOf(S.currentAnimation(), { kind: "part", id: "a", key: "opacity" }).keys.map((k) => [k.t, k.v]), [[0, 1], [1, 0]]);
  assert.deepEqual(trackOf(S.currentAnimation(), { kind: "part", id: "a", key: "visible" }).keys.map((k) => [k.t, k.v, k.ease]), [[0, true, "hold"], [1, false, "hold"]]); assert.deepEqual(shown.at(-1), ["a", false, 0, "#ff0000"]);
  S.seekAnimation(0.5); assert.deepEqual(S.selectedLook(), { visible: true, opacity: 0.5, color: "#c0467c" }); assert.deepEqual(shown.at(-1), ["a", true, 0.5, "#c0467c"]); S.closeAnimation(); assert.deepEqual(S.posedPart(S.model.features[0]), S.model.features[0]);
});

test("câmera no modo: gravar a vista, uma salva, ver por ela, e voltar à de antes", () => {
  enter(); S.aimed = null; S.keyCamera(); assert.deepEqual(trackOf(S.currentAnimation(), { kind: "camera" }).keys.map((k) => [k.t, k.ease]), [[0, "flow"]]); S.seekAnimation(2); S.keyCamera({ id: "v", name: "Vista 1", position: [0, 100, 50], target: [0, 0, 0], fov: 28, image: "x" });
  assert.deepEqual(trackOf(S.currentAnimation(), { kind: "camera" }).keys[1].v, cam([0, 100, 50], [0, 0, 0], 28)); S.seekAnimation(1); near(S.aimed.fov, 36.5, 1e-6); S.aimed = null; S.refresh(); assert.equal(S.aimed, null, "redesenhar não tira a câmera do lugar em que a pessoa a pôs");
  S.anim.through = false; S.seekAnimation(0); assert.equal(S.aimed, null); S.closeAnimation(); assert.deepEqual(S.aimed.position, [100, 0, 50]);
});

test("codec: o nível do H.264 cresce com o tamanho e a velocidade", () => {
  assert.equal(codecsFor("mp4", 1280, 720, 30)[0][0], "avc1.64001f"); assert.equal(codecsFor("mp4", 1920, 1080, 30)[0][0], "avc1.640028"); assert.equal(codecsFor("mp4", 1920, 1080, 60)[0][0], "avc1.64002a"); assert.equal(codecsFor("mp4", 1440, 1440, 30)[0][0], "avc1.640028"); assert.equal(codecsFor("webm", 9, 9, 9)[0][1], "V_VP9");
});

const made = Array.from({ length: 300 }, (_, i) => ({ data: Uint8Array.from({ length: 5 + (i % 7) }, () => i % 251), key: i % 60 === 0 }));
test("MP4: 300 quadros a 30/s dão 10 s exatos, e o índice aponta para cada quadro", () => {
  const file = muxMP4(made, { width: 1280, height: 720, fps: 30, config: { description: Uint8Array.of(1, 100, 0, 31), colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } } }), v = new DataView(file.buffer), at32 = (o) => v.getUint32(o), name = (o) => String.fromCharCode(...file.subarray(o, o + 4)), boxes = {};
  const walk = (from, to) => { for (let o = from; o < to;) { const size = at32(o), type = name(o + 4); assert.ok(size >= 8 && o + size <= to, `${type} cabe no lugar`); boxes[type] = o + 8; if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) walk(o + 8, o + size); o += size; } }; walk(0, file.length);
  assert.equal(at32(boxes.mvhd + 16) / at32(boxes.mvhd + 12), 10); assert.equal(at32(boxes.mdhd + 16) / at32(boxes.mdhd + 12), 10); assert.equal(at32(boxes.stts + 8), 300); assert.equal(at32(boxes.stts + 12) / at32(boxes.mdhd + 12), 1 / 30); assert.deepEqual([at32(boxes.stss + 4), at32(boxes.stss + 8), at32(boxes.stss + 12)], [5, 1, 61]);
  assert.equal(at32(boxes.stsz + 8), 300); assert.equal(at32(boxes.stco + 8), boxes.mdat); assert.ok(boxes.moov < boxes.mdat, "o índice vem antes"); let o = boxes.mdat; for (let i = 0; i < 300; i++) { const size = at32(boxes.stsz + 12 + i * 4); assert.deepEqual([...file.subarray(o, o + size)], [...made[i].data]); o += size; } assert.equal(o, file.length);
  assert.equal(at32(boxes.tkhd + 76) / 65536, 1280);
});

test("WebM: todos os quadros, na ordem e no instante certo, com os saltos no lugar", () => {
  const file = muxWebM(made, { width: 640, height: 360, fps: 24, codec: "V_VP9" }), found = [], cues = [], clusters = []; let time = 0, segment = 0, long = 0;
  const walk = (o, end) => { while (o < end) { let n = 1; while (!(file[o] & (128 >> (n - 1)))) n++; const id = [...file.subarray(o, o + n)].map((b) => b.toString(16).padStart(2, "0")).join(""), at = o; o += n; assert.equal(file[o], 1); let size = 0; for (let i = 1; i < 8; i++) size = size * 256 + file[o + i]; o += 8; const body = file.subarray(o, o + size), num = () => body.reduce((s, b) => s * 256 + b, 0);
    if (id === "18538067") segment = o; if (id === "1f43b675") clusters.push(at); if (id === "e7") time = num(); if (id === "f1") cues.push(num()); if (id === "4489") long = new DataView(body.slice().buffer).getFloat64(0); if (id === "a3") found.push([time + body[1] * 256 + body[2], !!(body[3] & 128), [...body.subarray(4)]]);
    if (["18538067", "1f43b675", "1c53bb6b", "bb", "b7", "1549a966"].includes(id)) walk(o, o + size); o += size; } }; walk(0, file.length);
  assert.equal(found.length, 300); assert.equal(long, 12500); found.forEach(([t, key, data], i) => { assert.equal(t, Math.round((i * 1000) / 24)); assert.equal(key, made[i].key); assert.deepEqual(data, [...made[i].data]); }); assert.deepEqual(cues, clusters.map((c) => c - segment));
});

/* ---------------- Etapa 5: parâmetros ---------------- */
const { convertMotion, runningPiece } = await import("../../js/modulos/model3d/animacao/animation-core.js");
// Conta de mentira: números, nomes, + - * e parênteses, com a mesma procura de nomes do estúdio
const evaluate = (source, seen = []) => { const words = String(source).replace(/[\p{L}_][\p{L}\p{N}_]*/gu, (name) => { const found = S.parameters().find((v) => v.name === name); if (!found) throw new Error(`O parâmetro "${name}" não existe.`); if (seen.includes(name)) throw new Error("circular"); return `(${evaluate(found.expr, [...seen, name])})`; }); return Function(`return ${words}`)(); };
const params = (vars = { largura: "20", altura: "largura * 2" }) => {
  const made = [], worn = []; enter([part("a", [0, 0, 0], { expr: { "params.w": "largura", "params.h": "altura" }, params: { w: 20, h: 40 } }), part("b", [50, 0, 0])]); S.closeAnimation();
  Object.assign(S, { parameters() { return (this.model.variables ||= []); }, formulaValue: (e) => evaluate(e), solver: () => {}, meshesFor: () => ({}), bodies: () => [], frameMemo: null, shapes: null, applyFeatureExpressions(list) { for (const f of list) for (const [k, e] of Object.entries(f.expr || {})) f.params[k.split(".")[1]] = evaluate(e); },
    call: async (op, { feature }) => { made.push([feature.params.w, feature.params.h]); return { vertices: new Float32Array(100) }; } });
  S.view.setGeometry = (id) => { const f = [...S.shapes.forms].at(-1); worn.push(id); }; S.view.geometryOf = undefined; S.model.variables = Object.entries(vars).map(([name, expr]) => ({ name, expr })); S.openAnimation(); return { made, worn };
};
const settle = async () => { for (let i = 0; i < 400 && (S.fillingShapes || S.shapes?.making.size); i++) await new Promise((r) => setTimeout(r, 1)); };
const shape = () => S.anim.pose.features[0].params;

test("fórmula: anima a medida e as que dependem dela, cada quadro é calculado uma vez, e o modelo não muda", async () => {
  const { made } = params(), before = JSON.stringify([S.model.features, S.model.variables]); S.writeParam("largura", "=20 + 5*t"); S.editAnimation((a) => { a.seconds = 2; a.fps = 5; }); await settle();
  assert.deepEqual(S.readySpans(S.currentAnimation()), [[0, 2]]); S.seekAnimation(1); assert.deepEqual(shape(), { w: 25, h: 50 }); assert.equal(S.anim.pose.waiting, false); assert.equal(S.paramNow("altura"), 40, "só mostra o que tem faixa"); S.seekAnimation(2); assert.deepEqual(shape(), { w: 30, h: 60 });
  const count = made.length; S.seekAnimation(0); S.seekAnimation(1.4); await settle(); assert.equal(made.length, count); assert.equal(new Set(made.map(String)).size, made.length); assert.equal(JSON.stringify([S.model.features, S.model.variables]), before);
  S.meshKeys.set("a", "original"); S.closeAnimation(); assert.equal(S.meshKeys.has("a"), false, "a peça volta à forma do modelo"); assert.equal(S.formsShown, null);
});

test("parâmetro com quadros-chave: escrever um número grava; trocar fórmula por número e o contrário; tirar", async () => {
  params(); S.anim.record = true; S.addParam("largura"); S.seekAnimation(2); S.writeParam("largura", "40"); const own = () => trackOf(S.currentAnimation(), { kind: "param", name: "largura" }); assert.deepEqual(own().keys.map((k) => [k.t, k.v]), [[0, 20], [2, 40]]); await settle(); S.seekAnimation(1); assert.deepEqual(shape(), { w: 30, h: 60 });
  S.writeParam("largura", "=10*t"); assert.equal(own().expr, "10*t"); assert.equal(own().keys, undefined); S.writeParam("largura", "33"); assert.equal(own().expr, undefined); assert.deepEqual(own().keys.map((k) => k.v), [33]); S.writeParam("largura", "=largura+1"); assert.ok(own().keys, "não pode depender dele mesmo"); S.writeParam("largura", ""); assert.equal(own(), undefined);
  S.anim.record = false; S.writeParam("largura", "28"); await settle(); await new Promise((r) => setTimeout(r, 5)); assert.equal(S.animations()[0].tracks.length, 0); assert.deepEqual(shape(), { w: 28, h: 56 }, "sem gravar, só na tela"); S.seekAnimation(0); await settle(); assert.equal(S.anim.pose.features[0].params.w, 20);
});

test("com motores extras: calcula várias ao mesmo tempo, nenhuma repetida, sem guardar no cache, e adianta as da gravação", async () => {
  const { made } = params(); let now = 0, most = 0, kept = 0; const quick = S.call; S.helperLimit = () => 3; S.call = async (op, payload, aside) => { if (!aside) kept++; most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); const out = await quick(op, payload); now--; return out; };
  S.writeParam("largura", "=20 + 5*t"); S.editAnimation((a) => { a.seconds = 4; a.fps = 10; }); await settle(); assert.deepEqual(S.readySpans(S.currentAnimation()), [[0, 4]]); assert.equal(new Set(made.map(String)).size, made.length); assert.equal(most, 3); assert.equal(kept, 0); assert.equal(S.anim.pose.waiting, false);
  S.shapes.sets.clear(); S.shapes.forms.clear(); S.recordFps = 10; await S.readyShapes(S.currentAnimation(), 1); assert.equal(S.shapes.sets.size + S.shapes.making.size, 3); await settle(); S.recordFps = null; delete S.helperLimit;
});

test("sem a forma pronta, fica a última e avisa; gravar espera a certa", async () => {
  params(); let open; const gate = new Promise((r) => { open = r; }), quick = S.call; S.writeParam("largura", "=20 + 5*t"); S.editAnimation((a) => { a.seconds = 4; a.fps = 5; }); await settle(); S.shapes.sets.clear(); S.shapes.forms.clear(); S.call = async (...x) => { await gate; return quick(...x); };
  S.seekAnimation(3); assert.equal(S.anim.pose.waiting, true); let ready = false; const wait = S.readyShapes(S.currentAnimation(), 3).then(() => { ready = true; }); await new Promise((r) => setTimeout(r, 5)); assert.equal(ready, false); open(); await wait; await settle(); assert.deepEqual(shape(), { w: 35, h: 70 }); assert.equal(S.anim.pose.waiting, false);
});

test("memória cheia: para de adiantar, avisa uma vez e calcula o quadro do cursor", async () => {
  const said = []; globalThis.showToast = (m) => said.push(m); params(); S.SHAPES_LIMIT = 6000; S.writeParam("largura", "=20 + 5*t"); S.editAnimation((a) => { a.seconds = 10; a.fps = 10; }); await settle(); assert.ok(S.shapes.sets.size < 12, `${S.shapes.sets.size} de 101`);
  for (const t of [9, 4, 7]) { S.seekAnimation(t); await settle(); assert.equal(shape().w, 20 + 5 * t); } assert.ok(S.shapes.bytes < 6000 * 2.5, `${S.shapes.bytes}`); assert.equal(said.filter((m) => /memória/.test(m)).length, 1); S.SHAPES_LIMIT = 256 * 2 ** 20; globalThis.showToast = () => {};
});

test("a peça que muda de centro ao mudar de forma leva isso para a posição animada", () => {
  const model = { features: [part("a", [3, 0, 0], { rotation: [0, 0, 90] })], joints: [] }, pose = poseAt(model, anim([{ kind: "part", id: "a", key: "position" }, [[0, [100, 0, 0]]]]), 0, { nudge: new Map([["a", [5, 0, 0]]]) }); near(at(pose, "a").position, [100, 5, 0], 2e-3); assert.deepEqual(at(poseAt(model, anim(), 0, { nudge: new Map([["a", [5, 0, 0]]]) }), "a").position, [3, 0, 0]);
});

// A conta da janela antiga (motion.js), para comparar
const oldValues = ({ times, bindings }, vars, now) => {
  const owner = (e) => times.filter((t) => (String(e).match(/[\p{L}_][\p{L}\p{N}_]*/gu) || []).includes(t.name)).sort((a, b) => b.from - a.from || b.to - a.to)[0];
  const active = (list) => { const spans = list.map((b) => ({ b, time: owner(b.expr) })).map(({ b, time }) => ({ b, from: time?.from ?? -Infinity, to: time?.to ?? Infinity })), started = spans.filter((s) => s.from <= now); return (started.filter((s) => now <= s.to).sort((a, b) => b.from - a.from)[0] || started.sort((a, b) => b.to - a.to)[0])?.b; };
  const saved = S.model.variables; S.model.variables = [...times.map((t) => ({ name: t.name, expr: String(Math.min(t.to, Math.max(t.from, now))) })), ...vars.map((v) => ({ name: v.name, expr: active(bindings.filter((b) => b.param === v.name))?.expr ?? v.expr }))]; try { return Object.fromEntries(vars.map((v) => [v.name, evaluate(v.name)])); } finally { S.model.variables = saved; }
};

test("animações antigas: o mesmo valor em cada instante, com vários tempos, intervalos e uma citando a outra", () => {
  params({ largura: "20", altura: "largura * 2", furo: "3" }); const motion = { times: [{ name: "t", from: 0, to: 4, step: 0.5 }, { name: "volta", from: 6, to: 9, step: 0.25 }, { name: "antes", from: -2, to: 1, step: 1 }], bindings: [{ param: "largura", expr: "20 + 5*t" }, { param: "largura", expr: "40 - 2*(volta - 6)" }, { param: "furo", expr: "largura - antes" }] }, vars = structuredClone(S.model.variables);
  S.model.motion = motion; const seen = JSON.stringify(motion.bindings); S.adoptMotion(); S.adoptMotion(); const a = S.animations()[0]; assert.equal(S.animations().length, 1); assert.equal(JSON.stringify(S.model.motion.bindings), seen, "o original fica guardado"); assert.deepEqual([a.seconds, a.fps, a.base], [11, 4, -2]);
  for (let t = 0; t <= 11; t += 0.25) { const want = oldValues(motion, vars, t - 2), got = S.paramPose(a, t).params; for (const name of ["largura", "furo"]) if (name in got) near(got[name], want[name], 1e-9, `${name} em ${t}`); else assert.equal(want[name], evaluate(name), `${name} em ${t}: ainda o do modelo`); }
  assert.equal(runningPiece([{ expr: "volta" }], motion.times, 3), undefined); assert.equal(convertMotion({}, () => "x"), null);
});
