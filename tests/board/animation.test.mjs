// Animações da Lousa (Etapa 1): motor puro board-anim-core.js sem navegador.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../../js/modulos/lousa/animacoes/board-anim-core.js", import.meta.url), "utf8");
const presetsSrc = readFileSync(new URL("../../js/modulos/lousa/animacoes/board-anim-presets.js", import.meta.url), "utf8");
const exportSrc = readFileSync(new URL("../../js/modulos/lousa/animacoes/board-anim-export.js", import.meta.url), "utf8");
const ctx = { console, Math, Number, Array, Map, Object, Date, RegExp, Uint8Array, Uint32Array, DataView, TextEncoder };
ctx.globalThis = ctx;
vm.runInNewContext(presetsSrc, ctx, { filename: "board-anim-presets.js" });
vm.runInNewContext(src, ctx, { filename: "board-anim-core.js" });
vm.runInNewContext(exportSrc, ctx, { filename: "board-anim-export.js" });
const { timeAt, ease, interpValue, evalExpr, evalMotionPath, createMotionPath, addMotionPathPoint, removeMotionPathPoint, cubicBezierFromEase, trackDuration, planSlideSteps, poseAt, setKey, removeKey, moveKeys, invertKeys, distributeKeys, addMark, removeMark, normalizeAnimations } = ctx.BoardAnimCore;
const { compilePreset, convertTrackToKeys, list: listPresets } = ctx.BoardAnimPresets;
const { encodeGif89a, buildStoreZip, computeExportDimensions } = ctx.BoardAnimExportUtils;

const near = (a, b, tol = 1e-3, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg}: obtido ${a}, esperado ${b}`);

test("timeAt: once, loop, pingpong, repeat e velocidade", () => {
  assert.deepEqual([-1, 0, 2, 5, 9].map(t => timeAt({ duration: 4, loop: "once" }, t)), [0, 0, 2, 4, 4]);
  assert.deepEqual([0, 2, 5, 8].map(t => timeAt({ duration: 4, loop: "loop" }, t)), [0, 2, 1, 0]);
  assert.deepEqual([0, 2, 4, 5, 7, 8].map(t => timeAt({ duration: 4, loop: "pingpong" }, t)), [0, 2, 4, 3, 1, 0]);
  assert.deepEqual([2, 6, 8, 12].map(t => timeAt({ duration: 4, loop: "repeat", repeatCount: 2 }, t)), [2, 2, 4, 4]);
  assert.equal(timeAt({ duration: 4, speed: 2, loop: "once" }, 1.5), 3);
  assert.equal(timeAt({ duration: 0 }, 5), 0);
});

test("ease: curvas nomeadas, bézier cúbica e fallback seguro", () => {
  for (const e of ["linear", "smooth", "in", "out", "in-out", "hold", "spring", "bounce", "elastic", [0.25, 0.1, 0.25, 1]]) {
    assert.equal(ease(e, 0), 0);
    assert.equal(ease(e, 1), 1);
  }
  near(ease("linear", 0.3), 0.3);
  near(ease("in", 0.5), 0.25);
  near(ease("out", 0.5), 0.75);
  assert.equal(ease("hold", 0.99), 0);
  near(ease([0.25, 0.1, 0.25, 1], 0.5), 0.8024, 1e-3);
  assert.equal(ease("constructor", 0.5), ease("smooth", 0.5));
  assert.equal(ease("desconhecida", 0.5), ease("smooth", 0.5));
});

test("interpValue: números, ângulos (caminho mais curto e voltas), cores e arrays", () => {
  near(interpValue(10, 30, 0.5), 20);
  near(interpValue(170, -170, 0.5, { isAngle: true }), 180);
  near(interpValue(0, 720, 0.25, { isAngle: true, turns: true }), 180);
  assert.equal(interpValue("#000000", "#ff8000", 0.5), "#804000");
  assert.deepEqual(interpValue([0, 10], [10, 30], 0.5), [5, 20]);
});

test("evalExpr: expressões matemáticas seguras e bloqueio de código inválido", () => {
  near(evalExpr("sin(pi / 2) * 10 + 2 ^ 3"), 18);
  near(evalExpr("clamp(t * 2, 0, 5)", { t: 4 }), 5);
  near(evalExpr("lerp(10, 20, progress)", { progress: 0.25 }), 12.5);
  assert.ok(Number.isNaN(evalExpr("alert(1)")));
  assert.ok(Number.isNaN(evalExpr("constructor")));
  assert.ok(Number.isNaN(evalExpr("1 +")));
});

test("evalMotionPath: trajetória linear e Bézier cúbica com orientação", () => {
  const linear = { enabled: true, points: [{ x: 0, y: 0 }, { x: 100, y: 100 }] };
  const mid = evalMotionPath(linear, 0.5);
  near(mid.x, 50);
  near(mid.y, 50);
  near(mid.angleDeg, 45);
  const bez = { enabled: true, points: [{ x: 0, y: 0, c2: { x: 0, y: 100 } }, { x: 100, y: 0, c1: { x: 100, y: 100 } }] };
  const bmid = evalMotionPath(bez, 0.5);
  near(bmid.x, 50);
  near(bmid.y, 75);
});

test("poseAt: imutabilidade, nós, setas presas com rotação, grupos, traços, CAD e câmera", () => {
  const board = {
    nodes: [
      { id: "n1", x: 0, y: 0, w: 100, h: 50, angle: 0, groupId: "g1" },
      { id: "n2", x: 200, y: 0, w: 100, h: 50, angle: 0 }
    ],
    arrows: [
      { id: "a1", x1: 100, y1: 25, x2: 200, y2: 25, startBind: { nodeId: "n1", rx: 1, ry: 0.5 }, endBind: { nodeId: "n2", rx: 0, ry: 0.5 } }
    ],
    strokes: [{ id: "s1", points: [[0, 0], [50, 50]] }],
    cadShapes: [{ id: "c1", x: 10, y: 10 }]
  };
  const snapshot = JSON.stringify(board);
  const anim = {
    id: "an1",
    duration: 2,
    loop: "once",
    tracks: [
      { id: "t1", target: { kind: "node", id: "n1" }, keys: [{ t: 0, prop: "x", v: 0, ease: "linear" }, { t: 2, prop: "x", v: 40, ease: "linear" }, { t: 0, prop: "angle", v: 0, ease: "linear" }, { t: 2, prop: "angle", v: 90, ease: "linear" }] },
      { id: "t2", target: { kind: "stroke", id: "s1" }, keys: [{ t: 0, prop: "drawProgress", v: 0, ease: "linear" }, { t: 2, prop: "drawProgress", v: 1, ease: "linear" }] },
      { id: "t3", target: { kind: "cad", id: "c1" }, expr: { dx: "t * 5" } },
      { id: "t4", target: { kind: "camera" }, keys: [{ t: 0, prop: "zoom", v: 1, ease: "linear" }, { t: 2, prop: "zoom", v: 2, ease: "linear" }] },
      { id: "t5", target: { kind: "node", id: "fantasma" }, keys: [{ t: 0, prop: "x", v: 10 }] },
      { id: "t6", target: { kind: "node", id: "n2" }, expr: { x: "invalido(" } },
      { id: "t7", target: { kind: "node", id: "n2" }, muted: true, keys: [{ t: 0, prop: "x", v: 999 }] }
    ]
  };

  const pose = poseAt(board, anim, 2);
  assert.equal(JSON.stringify(board), snapshot, "board original nunca deve mudar");
  assert.equal(pose.nodes.get("n1").x, 40);
  assert.equal(pose.nodes.get("n1").angle, 90);
  // Porta direita de n1 (100x50 em x=40, y=0 -> centro 90, 25) girada 90° vai para (90, 75)
  near(pose.arrows.get("a1").x1, 90);
  near(pose.arrows.get("a1").y1, 75);
  assert.equal(pose.strokes.get("s1").drawProgress, 1);
  assert.equal(pose.cadShapes.get("c1").dx, 10);
  assert.equal(pose.camera.zoom, 2);
  assert.equal(pose.nodes.has("n2"), false, "faixa muted não deve alterar n2");
  assert.equal(pose.problems.get("t5"), "missing");
  assert.equal(pose.problems.get("t6"), "formula");
});

test("setKey, removeKey e normalizeAnimations", () => {
  const trk = { id: "t1", target: { kind: "node", id: "n1" }, keys: [] };
  setKey(trk, { t: 2, prop: "x", v: 100 });
  setKey(trk, { t: 0, prop: "x", v: 0 });
  setKey(trk, { t: 2, prop: "x", v: 150 });
  assert.equal(trk.keys.length, 2);
  assert.equal(trk.keys[1].v, 150);
  removeKey(trk, "x", 0);
  assert.equal(trk.keys.length, 1);
  const norm = normalizeAnimations([{ id: "a1", name: "Teste" }, null, { name: "SemId" }]);
  assert.equal(norm.length, 1);
  assert.equal(norm[0].id, "a1");
  assert.equal(norm[0].duration, 4);
});

test("presets: compilação, poseAt e conversão em quadros-chave", () => {
  assert.ok(listPresets("enter").length >= 5);
  const compiled = compilePreset({ id: "slide-in", start: 0.5, duration: 1, delay: 0.5, params: { direction: "left", distance: 80 } }, { x: 200, y: 100 });
  assert.ok(compiled.keys.length >= 4);
  const board = { nodes: [{ id: "n1", x: 200, y: 100, w: 100, h: 50, angle: 0 }], arrows: [], strokes: [], cadShapes: [] };
  const anim = {
    id: "anp",
    duration: 2,
    loop: "once",
    tracks: [{ id: "tp1", target: { kind: "node", id: "n1" }, preset: { id: "slide-in", start: 0, duration: 1, delay: 0, params: { direction: "left", distance: 80 } } }]
  };
  const p0 = poseAt(board, anim, 0);
  const p1 = poseAt(board, anim, 1);
  near(p0.nodes.get("n1").x, 120);
  near(p1.nodes.get("n1").x, 200);
  near(p0.nodes.get("n1").opacity, 0);
  near(p1.nodes.get("n1").opacity, 1);
  const trk = { id: "tc", target: { kind: "node", id: "n1" }, preset: { id: "fade-in", start: 0, duration: 0.5 } };
  convertTrackToKeys(trk, board.nodes[0]);
  assert.equal(trk.preset, undefined);
  assert.equal(trk.keys.length, 2);
});

test("solo tracks, moveKeys, invertKeys, distributeKeys e marcadores", () => {
  const board = {
    nodes: [
      { id: "n1", x: 0, y: 0, w: 50, h: 50 },
      { id: "n2", x: 0, y: 0, w: 50, h: 50 }
    ],
    arrows: [],
    strokes: [],
    cadShapes: []
  };
  const anim = {
    id: "asolo",
    duration: 4,
    loop: "once",
    tracks: [
      { id: "t1", target: { kind: "node", id: "n1" }, solo: true, keys: [{ t: 0, prop: "x", v: 10 }, { t: 2, prop: "x", v: 50 }] },
      { id: "t2", target: { kind: "node", id: "n2" }, solo: false, keys: [{ t: 0, prop: "x", v: 999 }] }
    ],
    marks: []
  };
  const pose = poseAt(board, anim, 0);
  assert.equal(pose.nodes.get("n1").x, 10);
  assert.equal(pose.nodes.has("n2"), false, "faixa sem solo deve ser ignorada quando outra está em solo");

  const trk = {
    id: "tk",
    target: { kind: "node", id: "n1" },
    keys: [
      { t: 0, prop: "x", v: 0 },
      { t: 0.4, prop: "x", v: 25 },
      { t: 2, prop: "x", v: 100 }
    ]
  };
  distributeKeys(trk, [0, 1, 2]);
  near(trk.keys[1].t, 1);
  moveKeys(trk, [0, 1, 2], 0.5);
  near(trk.keys[0].t, 0.5);
  near(trk.keys[2].t, 2.5);
  invertKeys(trk, [0, 1, 2]);
  assert.equal(trk.keys[0].v, 100);
  assert.equal(trk.keys[2].v, 0);

  const m1 = addMark(anim, { t: 2, label: "Meio" });
  const m2 = addMark(anim, { t: 0.5, label: "Início" });
  assert.equal(anim.marks[0].id, m2.id);
  assert.equal(removeMark(anim, m1.id), true);
  assert.equal(anim.marks.length, 1);
});

test("motionPath helpers, anchor center, orientToPath e cubicBezierFromEase", () => {
  const baseNode = { id: "n1", x: 100, y: 200, w: 80, h: 40, angle: 0 };
  const path = createMotionPath(baseNode, 200, 0);
  assert.equal(path.enabled, true);
  assert.equal(path.anchor, "center");
  assert.equal(path.points.length, 2);
  near(path.points[0].x, 140);
  near(path.points[0].y, 220);
  near(path.points[1].x, 340);
  near(path.points[1].y, 220);

  // Adicionar e remover ponto (protege mínimo de 2)
  addMotionPathPoint(path, { x: 240, y: 120 }, 0);
  assert.equal(path.points.length, 3);
  assert.equal(removeMotionPathPoint(path, 1), true);
  assert.equal(path.points.length, 2);
  assert.equal(removeMotionPathPoint(path, 0), false);

  // Avaliação com anchor center e orientToPath em poseAt
  const linearPath = {
    enabled: true,
    anchor: "center",
    orientToPath: true,
    angleOffset: 0,
    points: [{ x: 140, y: 220 }, { x: 340, y: 220 }]
  };
  const board = { nodes: [baseNode], arrows: [], strokes: [], cadShapes: [] };
  const anim = {
    id: "amp",
    duration: 2,
    loop: "once",
    tracks: [{ id: "tm", target: { kind: "node", id: "n1" }, motionPath: linearPath }]
  };
  const p0 = poseAt(board, anim, 0);
  const pMid = poseAt(board, anim, 1);
  near(p0.nodes.get("n1").x, 100);
  near(p0.nodes.get("n1").y, 200);
  near(pMid.nodes.get("n1").x, 200);
  near(pMid.nodes.get("n1").y, 200);
  near(pMid.nodes.get("n1").angle, 0);

  // Conversão para Bézier cúbica
  assert.deepEqual([...cubicBezierFromEase("linear")], [0, 0, 1, 1]);
  assert.deepEqual([...cubicBezierFromEase("in")], [0.42, 0, 1, 1]);
  assert.deepEqual([...cubicBezierFromEase("out")], [0, 0, 0.58, 1]);
  assert.deepEqual([...cubicBezierFromEase("smooth")], [0.42, 0, 0.58, 1]);
  assert.deepEqual([...cubicBezierFromEase([0.34, 1.45, 0.64, 1])], [0.34, 1.45, 0.64, 1]);
});

test("trackDuration e planSlideSteps: gatilhos de apresentação", () => {
  const tEnter = { id: "e1", preset: { id: "fade-in", category: "enter", start: 0, delay: 0.2, duration: 0.5 }, trigger: { type: "on-slide-enter", stepIndex: 0 } };
  const tWith = { id: "w1", preset: { id: "pulse", category: "emphasis", start: 0, delay: 0, duration: 0.4 }, trigger: { type: "with-previous", stepIndex: 1 } };
  const tAfter = { id: "a1", preset: { id: "zoom-in", category: "enter", start: 0, delay: 0, duration: 0.6 }, trigger: { type: "after-previous", stepIndex: 2 } };
  const tClick = { id: "c1", keys: [{ t: 0, prop: "x", v: 0 }, { t: 1.5, prop: "x", v: 100 }], trigger: { type: "on-click", stepIndex: 3 } };
  const tClickWith = { id: "c2", preset: { id: "bounce", category: "emphasis", duration: 0.8 }, trigger: { type: "with-previous", stepIndex: 4 } };
  const tCont = { id: "o1", preset: { id: "orbit", category: "motion", duration: 2 }, trigger: { type: "continuous", stepIndex: 5 } };
  const tMuted = { id: "m1", muted: true, preset: { id: "fade-in", duration: 1 }, trigger: { type: "on-click", stepIndex: 6 } };

  near(trackDuration(tEnter), 0.7);
  near(trackDuration(tClick), 1.5);

  const plan = planSlideSteps([tCont, tMuted, tClickWith, tEnter, tAfter, tWith, tClick]);
  assert.equal(plan.continuous.length, 1);
  assert.equal(plan.continuous[0].track.id, "o1");
  assert.equal(plan.enterGroup.items.length, 3);
  near(plan.enterGroup.items[0].offset, 0);
  near(plan.enterGroup.items[1].offset, 0);
  near(plan.enterGroup.items[2].offset, 0.4);
  near(plan.enterGroup.totalDuration, 1.0);
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].items.length, 2);
  near(plan.steps[0].totalDuration, 1.5);
});

test("export utils: encodeGif89a, buildStoreZip e computeExportDimensions", () => {
  // GIF89a multi-quadro com transparência
  const w = 2, h = 2;
  const f1 = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]);
  const f2 = new Uint8Array([0, 0, 0, 0, 255, 255, 255, 255, 128, 128, 128, 255, 255, 0, 0, 255]);
  const gif = encodeGif89a([f1, f2], w, h, { delayCs: 8, loop: true, transparent: true });
  assert.equal(String.fromCharCode(...gif.slice(0, 6)), "GIF89a");
  assert.equal(gif[gif.length - 1], 0x3B);
  assert.ok(gif.length > 800, "GIF deve conter tabela global e blocos LZW");

  // ZIP uncompressed (STORE) com múltiplos arquivos
  const zip = buildStoreZip([
    { name: "frame_0001.png", data: new Uint8Array([137, 80, 78, 71]) },
    { name: "frame_0002.png", data: new Uint8Array([137, 80, 78, 71, 13, 10]) }
  ]);
  const zv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(zv.getUint32(0, true), 0x04034B50);
  const eocdOff = zip.length - 22;
  assert.equal(zv.getUint32(eocdOff, true), 0x06054B50);
  assert.equal(zv.getUint16(eocdOff + 10, true), 2);

  // Dimensões de exportação sempre pares
  assert.deepEqual({ ...computeExportDimensions(1280, 720, "720p") }, { width: 1280, height: 720 });
  assert.deepEqual({ ...computeExportDimensions(1000, 500, "1080p") }, { width: 1920, height: 1080 });
  assert.deepEqual({ ...computeExportDimensions(1000, 500, "4k") }, { width: 3840, height: 2160 });
  const nat = computeExportDimensions(801, 403, "native");
  assert.equal(nat.width % 2, 0);
  assert.equal(nat.height % 2, 0);
});

test("stress: 60 nós animados e 30 setas presas em 60 quadros sem mutar board", () => {
  const nodes = [];
  const arrows = [];
  const tracks = [];
  for (let i = 0; i < 60; i++) {
    const id = `n${i}`;
    nodes.push({ id, x: i * 10, y: (i % 6) * 80, w: 80, h: 40, angle: 0 });
    tracks.push({
      id: `t${i}`,
      target: { kind: "node", id },
      keys: [
        { t: 0, prop: "x", v: i * 10, ease: "linear" },
        { t: 2, prop: "x", v: i * 10 + 120, ease: "linear" },
        { t: 0, prop: "opacity", v: 0.2, ease: "linear" },
        { t: 2, prop: "opacity", v: 1, ease: "linear" }
      ]
    });
  }
  for (let i = 0; i < 30; i++) {
    arrows.push({
      id: `a${i}`,
      x1: 0, y1: 0, x2: 100, y2: 0,
      startBind: { nodeId: `n${i * 2}`, rx: 1, ry: 0.5 },
      endBind: { nodeId: `n${i * 2 + 1}`, rx: 0, ry: 0.5 }
    });
  }
  const board = { nodes, arrows, strokes: [], cadShapes: [] };
  const snapshot = JSON.stringify(board);
  const anim = { id: "stress", duration: 2, loop: "once", tracks };

  let lastPose = null;
  for (let f = 0; f <= 60; f++) {
    lastPose = poseAt(board, anim, (f / 60) * 2);
  }
  assert.equal(JSON.stringify(board), snapshot, "board original deve permanecer intacto");
  near(lastPose.nodes.get("n0").x, 120);
  near(lastPose.nodes.get("n59").x, 59 * 10 + 120);
  near(lastPose.nodes.get("n0").opacity, 1);
  assert.equal(lastPose.arrows.size, 30);
  near(lastPose.arrows.get("a0").x1, 200);
});

test("poseAtTime ignora velocidade/repetição e playbackSeconds dá a duração real", () => {
  const { poseAtTime, playbackSeconds } = ctx.BoardAnimCore;
  const board = { nodes: [{ id: "a", x: 0, y: 0, w: 10, h: 10 }] };
  const anim = { duration: 2, speed: 2, loop: "loop", tracks: [{ id: "k", target: { kind: "node", id: "a" }, keys: [{ t: 0, prop: "x", v: 0 }, { t: 2, prop: "x", v: 100, ease: "linear" }] }] };
  assert.equal(poseAtTime(board, anim, 2).nodes.get("a").x, 100);
  assert.equal(playbackSeconds(anim), 1);
  assert.equal(playbackSeconds({ duration: 2, speed: 0.5, loop: "once" }), 4);
  assert.equal(playbackSeconds({ duration: 2, loop: "repeat", repeatCount: 3 }), 6);
  assert.equal(playbackSeconds({ duration: 2, loop: "pingpong" }), 4);
});
