// Etapa 7: menos quadros, movimento com forças, prontos, curvas, marcadores, legendas, rastro e fantasmas. Sem navegador
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";

globalThis.window = { Model3DStudio: {}, matchMedia: () => ({ matches: false }), addEventListener() {} };
globalThis.APP = { activeTab: "model3d" };
globalThis.showToast = () => {};
globalThis.requestAnimationFrame = () => 0;
await import("../../js/modulos/model3d/animacao/animation.js");
await import("../../js/modulos/model3d/animacao/animation-shapes.js");
await import("../../js/modulos/model3d/animacao/animation-extras.js");
await import("../../js/modulos/model3d/animacao/animation-curves.js");
const { pickOf, poseAt, setKey, tidy, valueAt } = await import("../../js/modulos/model3d/animacao/animation-core.js");
const { fromDynamics, handlesOf, noteAlpha, paintNotes, projector, reduceKeys, ticks, turntable } = await import("../../js/modulos/model3d/animacao/animation-tools.js");
const { simulate } = await import("../../js/modulos/model3d/analise/dynamics.js");
const { solve } = await import("../../js/modulos/model3d/montagem/joints-solve.js");
const S = window.Model3DStudio;

const near = (a, b, e, what = "") => [].concat(a).forEach((v, k) => assert.ok(Math.abs(v - [].concat(b)[k]) <= e, `${what} ${a} ≠ ${b}`));
const joined = (keys) => ({ target: { kind: "joint", id: "j", key: "angle" }, keys });
const sampled = (fn, seconds = 4, fps = 60) => Array.from({ length: seconds * fps + 1 }, (_, i) => [i / fps, fn(i / fps)]);
const worst = (samples, keys) => Math.max(...samples.map(([t, v]) => Math.abs(valueAt(joined(keys), Math.round(t * 1e6) / 1e6) - v)));

test("menos quadros: pêndulo, batida, trecho parado e rampa ficam na tolerância", () => {
  for (const [name, fn, most] of [["pêndulo", (t) => 40 * Math.cos(t * 5) * Math.exp(-t / 4), 24], ["batida", (t) => Math.abs(30 * Math.sin(t * 4)), 26], ["parado", () => 7, 2], ["rampa", (t) => 90 * t, 2], ["espera", (t) => (t < 2 ? 0 : (t - 2) ** 2 * 10), 5]]) {
    const samples = sampled(fn), keys = reduceKeys(samples, 0.05); assert.ok(worst(samples, keys) <= 0.052, `${name}: ${worst(samples, keys)}`); assert.ok(keys.length <= most, `${name}: ${keys.length} quadros`); assert.equal(keys.at(-1).t, 4);
  }
  assert.deepEqual(reduceKeys([[0, 1]], 0.1).length, 1); assert.deepEqual(reduceKeys([], 0.1), []);
});

const top = { p: [0, 0, 10], z: [0, 1, 0], x: [1, 0, 0] }, arm = { p: [0, 0, 40], z: [0, -1, 0], x: [1, 0, 0] };
const part = (id, position = [0, 0, 0], more = {}) => ({ id, name: id, type: "box", params: {}, position, rotation: [0, 0, 0], ...more });
const pendulum = (more = {}) => { const model = { features: [part("base"), part("haste")], joints: [{ id: "j", name: "Eixo", type: "revolute", parent: "base", child: "haste", a: top, b: arm, base: 0, angle: 50, ...more }] }; solve(model); return model; };
const mass = [["haste", { mass: 50, center: [0, 0, 0], matrix: [[30000, 0, 0], [0, 30000, 0], [0, 0, 3000]] }]];

test("movimento com forças: cada quadro da animação é o da simulação, com muito menos quadros, e bate no limite", () => {
  for (const more of [{}, { min: -30, max: 60 }]) {
    const model = pendulum(more), out = simulate(JSON.parse(JSON.stringify(model)), mass, { seconds: 3 }), made = fromDynamics(out, model.joints), animation = tidy({ id: "a", name: "a", ...made, tracks: made.tracks.map((t, i) => ({ ...t, id: `t${i}` })) });
    assert.equal(made.fps, 60); assert.equal(animation.tracks.length, 1); const count = animation.tracks[0].keys.length; assert.ok(count * 5 < out.series.length, `${count} de ${out.series.length}`);
    const i = out.ids.indexOf("haste"); let far = 0; const q = (n) => Math.min(more.max ?? Infinity, Math.max(more.min ?? -Infinity, out.series[n].q[0])); out.frames.forEach((_, n) => { const pose = poseAt(model, animation, n / 60), f = pose.features.find((x) => x.id === "haste"); assert.ok(!pose.problems.size || more.max, "a curva só encosta no limite se há um"); const want = structuredClone(model); want.joints[0].angle = q(n); solve(want); far = Math.max(far, Math.hypot(...f.position.map((v, k) => v - want.features[1].position[k]))); if (!more.max) near(want.features[1].position, out.frames[n][i].slice(0, 3), 0.01); }); assert.ok(far < 0.12, `${far} mm`);
  }
});

/* ---------------- estúdio ---------------- */
let count = 0, ghosts, lines;
const open = (tracks = [], more = {}) => {
  const geometry = new THREE.BoxGeometry(20, 20, 20), model = { model_id: "m", name: "m", features: [part("a"), part("b", [50, 0, 0])], joints: [], variables: [], ...more, animations: tracks ? [{ id: "an", name: "An", seconds: 4, fps: 10, loop: false, tracks }] : [] }; ghosts = null; lines = {};
  Object.assign(S, { model, anim: null, timelineRun: null, trailMemo: null, trailShown: false, ghostsShown: false, notesView: null, selection: ["a"], selectedId: "a", undoStack: [], redoStack: [], meshKeys: new Map(), frameMemo: null, shapes: null, formsShown: null, uid: (p) => `${p}${++count}`, save() {}, parameters() { return this.model.variables; }, formulaValue: (e) => Number(e), bodies() { return this.model.features; }, isShown: () => true, isFlat: () => false, drawAnimation() { this.drawTraces(); }, drawAnimationRows() {}, moveAnimationCursor() { this.drawTraces(); }, syncScene() {}, meshesFor: () => ({}), refresh() { this.renderAnimation(); },
    explodeOffsets: () => new Map([["a", [0, 0, 10]], ["b", [0, 0, 20]]]), view: { getCamera: () => ({ position: [0, -200, 0], target: [0, 0, 0], fov: 45 }), setCamera() {}, place() {}, attach() {}, setJointMarks() {}, setGizmoMode() {}, geometryOf: (id) => (id === "a" || id === "b" ? geometry : null), setGhosts: (l) => { ghosts = l; }, setLines: (k, p) => { lines[k] = p; }, follow() {} } });
  S.openAnimation(); return S.model;
};
const now = () => S.animations()[0], move = (list, more = {}) => ({ id: "t", target: { kind: "part", id: "a", key: "position" }, keys: list.map(([t, v, ease = "linear"]) => ({ t, v, ease })), ...more });

test("levar a simulação cria uma animação nova, e Ctrl+Z a tira", () => {
  open(null, pendulum()); S.closeAnimation(); const out = simulate(JSON.parse(JSON.stringify(pendulum())), mass, { seconds: 1 }); S.motionToTimeline(out); assert.equal(now().name, "Movimento com forças"); assert.equal(now().tracks.length, 1); assert.ok(S.anim); near(S.anim.pose.joints[0].angle, 50, 0.1); assert.equal(S.undoStack.length, 1);
});

test("prontos: volta da câmera, montar, abrir e fechar só a junta escolhida; não encurtam o que já havia", () => {
  open(); S.presetAnimation("spin"); assert.equal(now().loop, true); const cam = (t) => valueAt(now().tracks[0], t).position; near(cam(0), cam(6), 1e-3); near(cam(1.5), [200, 0, 0], 1e-2); near(cam(3), [0, 200, 0], 1e-2); near(cam(0.75), [141.42, -141.42, 0], 0.05); assert.equal(turntable({ position: [1, 0, 5], target: [1, 0, 0] }).tracks[0].keys.length, 5);
  open(); S.presetAnimation("mount"); assert.equal(S.anim.pose.explode, 1); S.seekAnimation(now().seconds); assert.equal(S.anim.pose.explode, 0);
  const two = pendulum({ angle: 10, min: 0, max: 80 }); two.features.push(part("c")); two.joints.push({ ...two.joints[0], id: "k", child: "c", angle: 0, min: undefined, max: undefined }); open([], two); S.selection = ["haste"]; S.presetAnimation("swing"); assert.deepEqual(now().tracks.map((t) => t.target.id), ["j"]); assert.deepEqual(now().tracks[0].keys.map((k) => k.v), [10, 80, 80, 10]); S.selection = []; S.presetAnimation("swing"); assert.deepEqual(now().tracks.map((t) => [t.target.id, t.keys[1].v]), [["j", 80], ["k", 90]]);
  open([move([[0, [0, 0, 0]], [4, [9, 0, 0]]])]); S.editAnimation((a) => { a.seconds = 20; }); S.presetAnimation("mount"); assert.equal(now().seconds, 20); assert.equal(now().tracks.length, 2);
});

test("marcadores: pôr, mudar, pular até eles e desfazer; dados estranhos não passam", () => {
  open([move([[0, [0, 0, 0]], [4, [9, 0, 0]]])]); S.seekAnimation(1.5); S.markHere(); S.markHere(); assert.deepEqual(now().marks.map((m) => [m.t, m.name]), [[1.5, "Marcador 1"]]); S.seekAnimation(0); S.jumpAnimation(1); assert.equal(S.anim.t, 1.5); S.editMark(now().marks[0].id, { t: 2, name: "Abre" }); assert.equal(now().marks[0].name, "Abre"); S.editMark(now().marks[0].id, null); assert.equal(now().marks, undefined);
  const odd = tidy({ tracks: [], marks: [{ id: "x", t: -1 }, null], notes: [{ id: "n", from: 5, to: 1, color: "red" }, { id: "s", part: "a", at: [1] }] }); assert.equal(odd.marks, undefined); assert.equal(odd.notes.length, 1); assert.ok(odd.notes[0].to > odd.notes[0].from); assert.equal(odd.notes[0].color, "#ffffff");
});

test("curvas: as alças refazem a mesma curva, e um quadro no meio não muda o movimento", () => {
  const value = (keys, more = {}) => ({ id: "t", target: { kind: "param", name: "x" }, keys: keys.map(([t, v, ease]) => ({ t, v, ease })), ...more });
  for (const ease of ["linear", "smooth", "in", "out", "flow", [0.2, -0.5, 0.6, 1.4]]) {
    const track = value([[0, 5, "smooth"], [1, 10, ease], [3, 40, "flow"], [4, 20, "smooth"]]), same = structuredClone(track); same.keys[1].ease = handlesOf(track, 1); for (let t = 1; t <= 3; t += 0.1) near(valueAt(same, t), valueAt(track, t), 1e-3, `${ease} em ${t}`);
    const cut = structuredClone(same); S.splitCurve(cut, 1.7); assert.equal(cut.keys.length, 5); for (let t = 1; t <= 3; t += 0.05) near(valueAt(cut, t), valueAt(same, t), 0.03, `${ease} partida em ${t}`);
  }
  assert.equal(handlesOf(value([[0, 1, "hold"], [1, 2, "linear"]]), 0), null); assert.equal(handlesOf(value([[0, 1, "smooth"], [1, 1, "linear"]]), 0), null); for (const [a, b] of [[0, 1], [-37, 412], [9.99, 10.01]]) { const l = ticks(a, b); assert.ok(l.length >= 2 && l.length <= 6, `${l}`); assert.ok(l.every((v) => v >= a - 1e-6 && v <= b + 1e-6)); }
});

const drag = (e, steps, target) => { let on, end; const d = (_, m, f) => { on = m; end = f; }; const plot = { dataset: { graph: "t" }, getBoundingClientRect: () => ({ height: 100 }) }; const base = { clientX: 0, clientY: 0, timeStamp: 0, preventDefault() {}, ...e, target: { dataset: target } }; S.curvePointer(base, plot, d, (x) => x / 100); for (const s of steps) on({ ...base, ...s }); end({ ...base, ...steps.at(-1), ...(e.up || {}) }); };
test("curvas com o mouse: puxar quadro e alça, limite da opacidade, valor escrito, e um passo do desfazer por arraste", () => {
  globalThis.document = { activeElement: null }; open([move([[0, [0, 0, 0], "smooth"], [2, [100, 5, 0]], [4, [0, 0, 0]]])]); S.anim.range = [0, 100]; S.anim.curve = "t"; const steps = S.undoStack.length;
  drag({}, [{ clientX: 40, clientY: 10 }, { clientX: 50, clientY: 20 }], { dot: "1", c: "0" }); assert.deepEqual(now().tracks[0].keys[1], { t: 2.5, v: [80, 5, 0], ease: "linear" }); assert.ok(S.undoStack.length - steps <= 1); assert.ok(S.anim.picked.has("t|2.5")); S.undo?.();
  S.anim.range = [0, 100]; drag({}, [{ clientX: 900, clientY: 0, shiftKey: true }], { dot: "1", c: "0" }); assert.equal(now().tracks[0].keys[1].t, 3.9, "não passa do vizinho"); S.anim.range = [0, 100]; drag({}, [{ clientX: 0, clientY: 30 }], { seg: "0", side: "0" }); const e = now().tracks[0].keys[0].ease; assert.ok(Array.isArray(e) && e[1] < 0, `${e}`);
  S.anim.picked = new Set([pickOf(now().tracks[0], 0)]); S.writeKey(1, "12,5"); assert.deepEqual(now().tracks[0].keys[0].v, [0, 12.5, 0]); assert.match(S.curvesHTML(100, 400, 100), /class="grip"/);
  open([{ id: "t", target: { kind: "part", id: "a", key: "opacity" }, keys: [{ t: 0, v: 1, ease: "linear" }, { t: 2, v: 0, ease: "linear" }] }]); S.anim.range = [0, 1]; drag({}, [{ clientX: 0, clientY: -80 }], { dot: "0", c: "0" }); assert.equal(now().tracks[0].keys[0].v, 1);
});

const pen = () => { const said = [], base = { said, measureText: (t) => ({ width: String(t).length * 8 }), fillText: (t, x, y) => said.push({ t, x, y, a: base.globalAlpha }), lineTo: (x, y) => said.push({ line: [x, y] }), moveTo: (x, y) => said.push({ move: [x, y] }), globalAlpha: 1 }; return new Proxy(base, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); };
test("legendas e setas: surgem e somem, quebram linha, empilham, e a seta aponta para o ponto da peça onde ela estiver", () => {
  near([noteAlpha({ from: 1, to: 3 }, 0.9, 5), noteAlpha({ from: 1, to: 3 }, 1.125, 5), noteAlpha({ from: 1, to: 3 }, 2, 5), noteAlpha({ from: 1, to: 3 }, 2.875, 5), noteAlpha({ from: 0, to: 5 }, 0, 5), noteAlpha({ from: 0, to: 5 }, 5, 5)], [0, 0.5, 1, 0.5, 1, 1], 1e-9);
  const cam = { position: [0, -200, 0], target: [0, 0, 0], fov: 45 }, at = projector(cam, 800, 400); near(at([0, 0, 0]), [400, 200], 1e-6); assert.ok(at([0, 0, 10])[1] < 200 && at([10, 0, 0])[0] > 400); assert.equal(at([0, -300, 0]), null);
  const p = pen(), note = (id, more) => ({ id, from: 0, to: 5, text: id, size: "m", ...more }); paintNotes(p, 800, 400, { notes: [note("um"), note("dois"), note("palavra ".repeat(30).trim(), { place: "top" })], t: 1, seconds: 5, camera: cam, pointOf: () => null, below: 100 }); const y = (t) => p.said.find((s) => s.t === t).y; assert.ok(y("um") < 300 && y("dois") < y("um")); assert.ok(p.said.filter((s) => /palavra/.test(s.t)).length > 1);
  S.drawNotes = () => {}; open([move([[0, [0, 0, 0]], [4, [40, 0, 0]]])]); S.addNote(true); const n = now().notes[0]; assert.deepEqual([n.part, n.at, n.text], ["a", [0, 0, 10], "a"]); for (const t of [0, 1.5]) { S.seekAnimation(t); const q = pen(); S.paintNotesOf(now(), t, q, 800, 400); near(q.said.filter((s) => s.move)[1].move, at([t * 10, 0, 10]), 1e-3); }
  S.anim.aiming = true; S.seekAnimation(1.5); S.aimNote("a", { point: [20, -10, 3] }); assert.deepEqual(now().notes[0].at, [5, -10, 3]); assert.equal(S.anim.aiming, false); S.addNote(false); assert.equal(now().notes.length, 2); S.editNote(S.anim.note, null); assert.equal(now().notes.length, 1); S.selection = []; S.selectedId = null; S.addNote(true); assert.equal(now().notes.length, 1, "sem peça, não há seta");
});

test("rastro e fantasmas: passam pelo caminho, separam antes e depois, e somem ao fechar", () => {
  open([move([[0, [0, 0, 0]], [4, [40, 0, 0]]])]); S.toggleTrace("trail"); S.seekAnimation(1); assert.equal(lines.trail.length, 20); assert.equal(lines.trail2.length, 60); near(lines.trail2.at(-1), [40, 0, 0], 1e-6); S.toggleTrace("ghosts"); assert.deepEqual(ghosts.map((g) => g.position[0]), [4, 6, 8, 12, 14, 16]); S.seekAnimation(0); assert.equal(ghosts.length, 3);
  S.selection = []; S.renderAnimation(); assert.deepEqual([...new Set(ghosts.map((g) => g.id))], ["a"], "sem seleção, só a que se mexe"); const before = JSON.stringify(S.model.features); S.closeAnimation(); assert.equal(ghosts.length, 0); assert.equal(lines.trail, null); assert.equal(JSON.stringify(S.model.features), before);
  open([{ id: "t", target: { kind: "part", id: "a", key: "rotation" }, keys: [{ t: 0, v: [0, 0, 0], ease: "linear" }, { t: 4, v: [0, 0, 170], ease: "linear" }] }]); S.toggleTrace("trail"); near(Math.hypot(...lines.trail2[5].slice(0, 2)), Math.hypot(10, 10), 0.02, "girando no lugar, segue um canto");
});

/* ---------------- revisão ---------------- */
test("menos quadros: nenhuma alça gigante, e a tolerância vale para qualquer balanço", () => {
  let off = 0, big = 0;
  for (let s = 0; s < 400; s++) { const w = 1 + (s % 20) * 0.9, a = 5 + (s % 90), samples = sampled((t) => a * Math.cos(w * t + s * 0.37), 3), keys = reduceKeys(samples, 0.1); for (const k of keys) if (Array.isArray(k.ease)) big = Math.max(big, Math.abs(k.ease[1]), Math.abs(k.ease[3])); off = Math.max(off, worst(samples, keys)); }
  assert.ok(off <= 0.101, `${off}`); assert.ok(big <= 20, `${big}`);
});

test("peça que muda de centro com o parâmetro: gravar onde ela está não a desloca, com K, arrastando ou com as setas", () => {
  open([]); const set = { failed: [], parts: new Map([["a", { params: {}, position: [5, 0, 0], rotation: [0, 0, 0], turn: [5, 0, 0], form: null }]]) }; const real = S.shapesAt, wear = S.wearShapes; S.shapesAt = () => ({ values: {}, set, waiting: false }); S.wearShapes = () => new Set(); S.drivenShapes = () => []; S.fillShapes = () => {};
  S.renderAnimation(); const x = () => S.anim.pose.features[0].position[0]; assert.equal(x(), 5); for (let i = 0; i < 3; i++) { S.keyHere(); assert.equal(x(), 5, `K ${i + 1}`); }
  S.anim.record = true; S.poseMoved("a", { position: [30, 0, 0], rotation: [0, 0, 0] }); assert.equal(x(), 30); S.poseMoved("a", { position: [30, 0, 0], rotation: [0, 0, 90] }); near(S.anim.pose.features[0].position, [30, 0, 0], 2e-3); assert.deepEqual(S.anim.pose.features[0].rotation, [0, 0, 90]); S.shapesAt = real; S.wearShapes = wear;
});

test("câmera volta ao lugar ao fechar, mesmo trocando de animação antes; nota que já saiu não derruba a edição", () => {
  open([move([[0, [0, 0, 0]], [4, [9, 0, 0]]])]); const seen = []; S.view.setCamera = (c) => seen.push(c.position); const first = now().id; S.pickAnimation(S.addAnimation({ name: "Volta" })); S.presetAnimation("spin"); S.seekAnimation(3); S.pickAnimation(first); S.closeAnimation(); assert.deepEqual(seen.at(-1), [0, -200, 0]);
  S.openAnimation(); S.editNote("sumiu", { text: "x" }); S.editMark("sumiu", null); assert.equal(now().notes, undefined);
});

test("rastro: não é medido de novo a cada quadro tocado, só quando algo muda", () => {
  open([move([[0, [0, 0, 0]], [4, [40, 0, 0]]])]); let times = 0; const real = S.trails; S.trails = function (a) { times++; return real.call(this, a); }; S.toggleTrace("trail"); times = 0; let read = 0; const stringify = JSON.stringify; JSON.stringify = (v, ...x) => { if (Array.isArray(v) && v.includes(S.model.features)) read++; return stringify(v, ...x); }; for (let i = 0; i < 30; i++) S.drawTraces(); JSON.stringify = stringify; assert.deepEqual([times, read], [0, 0]); S.selection = ["b"]; S.renderAnimation(); assert.equal(times, 1); S.trails = real;
});

test("legenda escolhida para editar aparece inteira já no começo dela; sem estar escolhida, surge aos poucos", () => {
  const cam = { position: [0, -100, 0], target: [0, 0, 0], fov: 45 }, notes = [{ id: "n", from: 1, to: 3, text: "nova", size: "m" }];
  const said = (more) => { const texts = []; const pen = new Proxy({ fillText: (t) => texts.push(t), measureText: (t) => ({ width: t.length }) }, { get: (o, k) => o[k] || (() => {}), set: () => true }); paintNotes(pen, 800, 400, { notes, seconds: 5, camera: cam, pointOf: () => null, ...more }); return texts.length; };
  assert.equal(said({ t: 1 }), 0); assert.equal(said({ t: 1, picked: "n" }), 1); assert.equal(said({ t: 0.5, picked: "n" }), 0);
});
