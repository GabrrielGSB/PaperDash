/* =========================================================================
   SPICE Studio 3D — spice-3d-editor.js
   Montar na bancada: a gaveta, as ferramentas, a peça na mão, a escolhida e o
   menu de cada coisa. As regras estão em spice-3d-scene.js; a cena, em
   spice-3d-viewport.js; aqui é o que liga as duas à pessoa.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";
import { createComponent3D, createJumper3D } from "../../../componentes/eletronica-3d/index.js";
import { createBench } from "./spice-3d-viewport.js";
import { createSceneStore, isWired } from "./spice-3d-scene.js";
import { packageOf } from "./spice-3d-packages.js";
import { fitPart, hasSoftLegs, toBoard } from "./spice-3d-fit.js";
import { PITCH } from "./spice-breadboard-model.js";
import { generateFrom3D, holeName } from "./spice-netlist-3d.js";
import { createOutline, createRings, createGhost } from "./spice-3d-marks.js";
import { createDrawer } from "./spice-3d-drawer.js";
import { createStrainWatch, nodeSpots, readNode, readPart, stackLabels, strainOf, strainText } from "./spice-3d-live.js";
import { createGlow } from "./spice-3d-glow.js";
import { causeOf, compareWith2D, namesFrom2D, planFrom2D, wireFor } from "./spice-3d-guide.js";
import { createLinks } from "./spice-3d-links.js";
import { createReadout } from "./spice-3d-readout.js";
import { lightMaterial } from "./spice-3d-batch.js";
import { createMini, wiresFrom } from "./spice-3d-mini.js";
import { nextValue, shortValue, shownValue, spiceValue } from "./spice-3d-values.js";
import { CATALOG, archHeight, archLifts, drawingOf, jumperForms, jumperColor, batteryPose, batterySpot, batteryWire, freeSlot } from "./spice-3d-layout.js";

const DROP_MS = 160, PRESS_MS = 80, TIP_MS = 150, HOLD_MS = 500, CLICK_PX = 6;
const ICONS = {
  parts: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.500 13.500v6M13.500 16.500h6"/>',
  select: '<path d="M6 3l12 9-5.500 1L9 19z"/>',
  jumper: '<path d="M5 19v-6a7 7 0 0 1 14 0v6M5 19h.01M19 19h.01"/>',
  probe: '<path d="M20 4l-9 9M13 6l5 5M11 11l-5 5v3h3l5-5M6 19l-3 2"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
  redo: '<g transform="matrix(-1 0 0 1 24 0)"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></g>',
  persp: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500"/>',
  top: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 12h6M12 9v6"/>',
  board: '<path d="M3 6h18v12H3zM3 12h18M7 9h.01M12 9h.01M17 9h.01M7 15h.01M12 15h.01M17 15h.01"/>',
  guide: '<path d="M4 6l1.500 1.500L8 5M4 12l1.500 1.500L8 11M4 18l1.500 1.500L8 17M12 6h8M12 12h8M12 18h8"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>'
};
const svg = (body) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const button = (act, label, icon, more = "") => `<button type="button" data-act="${act}" class="nav-icon-3d header-action-3d spice-top-btn is-small" title="${label}" aria-label="${label.replace(/ \(.*\)$/, "")}" ${more}>${svg(ICONS[icon])}</button>`;
const ANALYSIS_NAMES = { live: "Tempo real", tran: "Transiente", ac: "Frequência", dc: "Varredura DC", op: "Ponto de operação" };
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// A letra de cada terminal, só onde a ordem importa
const letterOf = (comp, terminal) => (/^[AKCBE+]$/.test(terminal) ? terminal : terminal === "-" ? "−" : packageOf(comp)?.id === "electrolytic_radial" ? (terminal === "1" ? "+" : "−") : "");

/**
 * createEditor(host, { scene, dark, corner, drawer, probe, onChange, onDrawer, toast })
 * scene: a bancada guardada no circuito, ou null. corner: o HTML dos botões do canto. drawer: a gaveta começa aberta?
 * probe: as curvas do que foi simulado: { ready(), describe(alvo, "v" | "i" | "p") → { label, compute, on, color }, toggle(curva) }.
 * live(): a simulação em tempo real, { paused }, ou null. onStrain([{ id, text }]): quem passou do limite mudou.
 * schematic(): o esquemático 2D do circuito, para o guia de montagem. onSimulate() e onFlat(): os botões dele, Simular e Ir para o 2D.
 * onAnalysis(controle, guardar): abre a janela da análise. miniature(): o desenho do esquema, { html, box }, para o canto da bancada; miniOpen e onMini(aberta): se ela está recolhida.
 * onChange(): o circuito mudou. onDrawer(aberta): para lembrar. toast(texto, tom): avisos.
 */
export function createEditor(host, { scene = null, dark = false, corner = "", drawer: drawerOpen = true, probe = null, live = () => null, onStrain = () => {}, schematic = () => null, onSimulate = () => {}, onFlat = () => {}, onAnalysis = null, miniature = () => null, miniOpen = true, onMini = () => {}, onChange = () => {}, onDrawer = () => {}, toast = () => {} } = {}) {
  /* ---------- Peças desenhadas ---------- */
  const pinCache = new Map();
  const pinsOf = (comp) => {
    const key = `${comp.kind}|${packageOf(comp)?.id}|${comp.kind === "capacitor" || comp.kind === "inductor" ? comp.value : ""}`;
    if (!pinCache.has(key)) pinCache.set(key, createComponent3D(drawingOf({ ...comp, span: undefined, legs: undefined })).userData.pins);
    return pinCache.get(key);
  };
  const pressedLook = new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false });
  let view3d = null; // a cena por dentro, quando está aberta
  let gen = null; // o circuito equivalente, refeito só quando algo muda
  const store = createSceneStore(scene, { pinsOf, onChange: (what) => { gen = null; sync(what); onChange(); } });
  const objects = new Map(); // id → o desenho, no lugar; não está na cena: serve para achar o que está sob o mouse
  let forms = new Map(), arcs = new Map(); // de cada jumper: a forma, e quanto o arco sobe para não cruzar outro

  const seat = (object, fit, y = 0) => { object.position.set(fit.x, y, fit.z); object.rotation.y = fit.turn; return object; };
  const holesOf = (comp) => Object.fromEntries(Object.entries(comp.pinHoles || {}).map(([t, id]) => [t, store.board.hole(id)]));

  function drawBattery(comp) {
    const pose = batteryPose(comp, store.board), group = new THREE.Group(), body = createComponent3D(drawingOf(comp));
    // Os dois fios curtos e as pontas de fábrica são as quatro últimas malhas: aqui os fios vão até os furos
    body.remove(...body.children.slice(-4));
    group.add(seat(body, pose, pose.y));
    for (const [sign, color] of [["+", "#dc2626"], ["-", "#3b4454"]]) {
      const hole = store.board.hole(comp.pinHoles?.[sign]) || comp.loose?.[sign];
      if (!hole) continue;
      const curve = new THREE.CatmullRomCurve3(batteryWire(comp, store.board, sign, hole).map((p) => new THREE.Vector3(...p)), false, "centripetal");
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 7, 8), new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.9, roughness: 0.25 }));
      tip.position.set(hole.x, -0.5, hole.z);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.62, 8, false), new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.04 })), tip);
    }
    return group;
  }
  /** O desenho de uma peça nos furos dela; null se ela não tem como ser posta (arquivo de fora). */
  function drawPart(comp, fit = null) {
    if (!packageOf(comp)) return null;
    if (isWired(comp)) return drawBattery(comp);
    fit ||= fitPart(comp, holesOf(comp), pinsOf(comp));
    if (!fit.ok) return null;
    const part = seat(createComponent3D({ ...drawingOf(comp), ...fit.build }), fit);
    return comp.kind === "sw_man" ? dressButton(part, !!comp.closed) : part;
  }
  // A forma de fábrica com o primeiro terminal em um ponto: é o fantasma do que não cabe
  function drawLoose(comp, at, turns) {
    if (isWired(comp)) return drawBattery({ ...comp, at: comp.at });
    const pins = pinsOf(comp), first = pins.find((p) => p.name === packageOf(comp).terminals[0]), turn = turns * (Math.PI / 2), off = toBoard(first, { x: 0, z: 0, turn });
    return seat(createComponent3D(drawingOf(comp)), { x: at.x - off.x, z: at.z - off.z, turn });
  }
  const drawJumper = (j, variant) => {
    const from = store.board.hole(j.from), to = j.at || store.board.hole(j.to);
    const extra = variant === "arch" && arcs.get(j.id);
    return from && to ? createJumper3D({ from, to, color: j.color || "#eab308", variant, lift: extra ? archHeight(from, to) + extra : null }) : null;
  };

  /* ---------- Da lista para a cena ---------- */
  const dropping = new Map(); // id → { group, begin, ms, step }: peças fora da junção de malhas enquanto se mexem
  let lifted = null; // a peça que está sendo arrastada: some da placa enquanto o fantasma a representa
  function put(id) {
    const comp = store.part(id), j = store.jumper(id), object = comp ? drawPart(comp) : j ? drawJumper(j, forms.get(id)) : null;
    tops.delete(id);
    if (object) { object.updateMatrixWorld(true); object.userData.sceneId = id; objects.set(id, object); if (levels.has(id)) object.userData.setLevel?.(levels.get(id)); } else objects.delete(id);
    shine(id);
    if (!view3d) return;
    if (object && id !== lifted && !dropping.has(id)) view3d.batch.set(id, object); else view3d.batch.remove(id);
  }
  function sync({ parts = [], all = false }) {
    const before = forms, raised = arcs;
    forms = jumperForms(store.scene, store.board);
    arcs = archLifts(store.scene, store.board, forms);
    if (all) {
      const live = new Set([...store.scene.components, ...store.scene.jumpers].map((x) => x.id));
      endDrops();
      if (view3d && (view3d.model.kind !== store.board.kind || view3d.model.splitRails !== store.board.splitRails)) view3d.setBoard({ kind: store.board.kind, splitRails: store.board.splitRails });
      for (const id of [...objects.keys()]) if (!live.has(id)) { objects.delete(id); glow.remove(id); view3d?.batch.remove(id); }
      parts = [...live];
    } else parts = [...new Set([...parts, ...store.scene.jumpers.filter((j) => before.get(j.id) !== forms.get(j.id) || (raised.get(j.id) || 0) !== (arcs.get(j.id) || 0)).map((j) => j.id)])];
    parts.forEach(put);
    if (selected && !objects.has(selected)) selected = null;
    if (hovered && !objects.has(hovered)) hovered = null;
    finishSync();
  }
  function finishSync() {
    if (!view3d) return;
    view3d.batch.flush();
    const extra = new THREE.Box3();
    for (const c of store.scene.components) if (isWired(c) && objects.has(c.id)) extra.expandByObject(objects.get(c.id));
    view3d.setExtra(extra);
    outline();
    paintWarnings();
    updateGuide();
    paintTools();
    chooseSpots();
    view3d.render();
  }
  const leaving = new Set(); // peças apagadas que ainda estão sumindo: { group, begin, mats }
  // A peça apagada encolhe e some; ela já não está no circuito
  function fadeOut(id) {
    const object = objects.get(id);
    if (!view3d || !object || reduced()) return;
    const top = topOf(id), group = new THREE.Group(), body = object.clone(), mats = [];
    group.position.set(top.x, 0, top.z);
    body.position.x -= top.x;
    body.position.z -= top.z;
    body.traverse((m) => { if (m.isMesh) { const mine = lightMaterial(m.material).clone(); mine.userData = { full: mine.transparent ? mine.opacity : 1 }; mine.transparent = true; m.material = mine; mats.push(mine); } });
    group.add(body);
    view3d.scene.add(group);
    leaving.add({ group, mats, begin: null });
  }
  // A peça que acaba de encaixar desce até o lugar
  const drop = (id) => loosen(id, DROP_MS, (group, t) => { group.position.y = 6 * (1 - t) ** 3; });
  /** Tira a peça da junção de malhas e a anima: step(grupo, t), com t de 0 a 1. No fim ela volta. */
  function loosen(id, ms, step) {
    const object = objects.get(id);
    if (!view3d || !object || reduced()) return;
    endDrops();
    const group = new THREE.Group();
    group.add(object.clone());
    group.traverse((m) => { if (m.isMesh) m.material = lightMaterial(m.material); });
    step(group, 0);
    dropping.set(id, { group, begin: null, ms, step });
    view3d.batch.remove(id);
    view3d.batch.flush();
    view3d.scene.add(group);
    outline();
    view3d.render();
  }
  function endDrops() {
    if (!dropping.size) return;
    const ids = [...dropping.keys()];
    for (const { group } of dropping.values()) view3d?.scene.remove(group);
    dropping.clear();
    for (const id of ids) if (objects.has(id)) view3d?.batch.set(id, objects.get(id));
    view3d?.batch.flush();
    ids.forEach(shine);
    outline();
  }

  /* ---------- Marcas ---------- */
  const hoverLine = createOutline(48, 0x818cf8, 1.5), pickLine = createOutline(50, 0x6366f1, 2.5), hotLine = createOutline(46, 0xdc2626, 1.5), rings = createRings(), ghost = createGhost();
  let hovered = null, selected = null;
  function outline() {
    if (!view3d) return;
    const show = (line, id) => { const o = id && id !== lifted && !dropping.has(id) ? objects.get(id) : null; if (o) line.show([o]); else line.clear(); };
    show(hoverLine, hovered !== selected ? hovered : null);
    show(pickLine, selected);
    const hot = hotIds.split(",").filter((id) => id && id !== selected && id !== lifted && !dropping.has(id) && objects.has(id)).map((id) => objects.get(id));
    if (hot.length) hotLine.show(hot); else hotLine.clear();
    paintMini();
  }
  const hover = (id) => { if (hovered === id) return; hovered = id; outline(); links.focus(id || selected); canvasCursor(); view3d?.render(); };
  const select = (id) => { if (selected === id) return; selected = id; closeValue(false); outline(); links.focus(id); paintTools(); if (spots.length) chooseSpots(); view3d?.render(); };
  const canvasCursor = () => { if (view3d) view3d.canvas.style.cursor = hand ? "grabbing" : tool !== "select" ? "crosshair" : hovered ? (live() && store.part(hovered)?.kind === "sw_man" ? "pointer" : "grab") : ""; };

  /** O que está sob um ponto da tela: o id, ou null. Um fio é fino, então vale também passar perto. */
  function pick(x, y, near = 5) {
    if (!view3d || !objects.size) return null;
    const list = [...objects.values()];
    for (const [dx, dy] of [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]]) {
      let node = view3d.aim(x + dx, y + dy).intersectObjects(list, true)[0]?.object;
      while (node && !node.userData.sceneId) node = node.parent;
      if (node) return node.userData.sceneId;
    }
    return null;
  }

  /* ---------- Na mão ----------
     hand: { type, comp, id, terminal, end, from, turns, touch, grab, at, result, key }
     type: "new" (da gaveta), "move" (peça já posta), "leg" (uma perna), "end" (ponta de jumper), "wire" (jumper novo) ou "body" (corpo da bateria) */
  let tool = "select", hand = null, pointer = null, tipTimer = 0;
  const clampTurn = (comp, turns) => (["DIP-8", "tactile_6x6"].includes(packageOf(comp).id) ? turns * 2 : packageOf(comp).id === "mb102_psu" ? 0 : turns) % 4;

  // O furo do primeiro terminal para o corpo ficar sob o ponto p
  function anchorFor(comp, p, turns) {
    const pack = packageOf(comp), pins = pinsOf(comp), first = pins.find((q) => q.name === pack.terminals[0]), used = pins.filter((q) => pack.terminals.includes(q.name));
    const mean = { x: used.reduce((s, q) => s + q.x, 0) / used.length, z: used.reduce((s, q) => s + q.z, 0) / used.length };
    const off = toBoard({ x: first.x - mean.x, z: first.z - mean.z }, { x: 0, z: 0, turn: turns * (Math.PI / 2) }), at = { x: p.x + off.x, z: p.z + off.z };
    // Peça que só cabe em uma faixa da placa: o ponteiro escolhe a coluna, e a fileira é a dela
    if (pack.id === "DIP-8" || pack.id === "tactile_6x6") at.z = Math.sign(off.z) * 1.5 * PITCH;
    if (pack.id === "mb102_psu") at.z = -8.8 * PITCH;
    return { at, hole: store.board.nearest(at.x, at.z) };
  }
  const overBoard = (p, spare = 6) => Math.abs(p.x) < store.board.width / 2 + spare && Math.abs(p.z) < store.board.depth / 2 + spare;

  function take(next) {
    letGo();
    hand = { turns: 0, key: "", result: null, ...next };
    if (hand.id) { lifted = hand.id; view3d?.batch.remove(lifted); view3d?.batch.flush(); }
    hovered = null;
    lookAt(null);
    if (lifted) glow.remove(lifted);
    view3d?.light(null);
    outline();
    paintTools();
    canvasCursor();
    drawer.held(hand.type === "new" ? hand.source : null);
    view3d?.render();
  }
  function letGo() {
    if (!hand) return;
    const back = lifted;
    hand = null;
    lifted = null;
    ghost.clear();
    rings.clear();
    tip(null);
    if (back && objects.has(back)) { view3d?.batch.set(back, objects.get(back)); view3d?.batch.flush(); shine(back); }
    drawer.held(null);
    outline();
    paintTools();
    canvasCursor();
    if (view3d) view3d.controls.enabled = true;
    view3d?.render();
  }

  // Confere o lugar de agora e refaz o fantasma, só se mudou alguma coisa
  function aimHand() {
    if (hand?.suggest && view3d && !pointer) pointer = { x: 0, y: 0 };
    if (!hand || !view3d || !pointer) return;
    const p = hand.suggest ? store.board.hole(hand.suggest) : view3d.groundAt(pointer.x, pointer.y - (hand.touch && hand.grab ? 48 : 0), hand.type === "body" ? -8.5 : 0);
    if (!p) return;
    if (hand.type === "body") {
      const at = batterySpot({ x: hand.origin.x + p.x - hand.grab.x, z: hand.origin.z + p.z - hand.grab.z }, store.board);
      return showHand(`${at.x.toFixed(1)},${at.z.toFixed(1)}`, () => { const comp = { ...hand.comp, at }, result = store.check(comp, comp.pinHoles); return { result: { ...result, at }, object: drawBattery(comp) }; });
    }
    if (hand.type === "new") {
      const { at, hole } = anchorFor(hand.comp, p, clampTurn(hand.comp, hand.turns));
      return placeNew(hole, at, overBoard(p));
    }
    if (hand.type === "move") {
      const terminal = packageOf(hand.comp).terminals[0], from = store.board.hole(hand.comp.pinHoles[terminal]), at = { x: from.x + p.x - hand.grab.x, z: from.z + p.z - hand.grab.z }, hole = store.board.nearest(at.x, at.z);
      return showHand(hole ? hole.id : `x${Math.round(at.x)},${Math.round(at.z)}`, () => {
        const result = hole ? store.proposeMove(hand.id, terminal, hole.id) : { ok: false, out: !overBoard(p), text: "Fora da placa.", pinHoles: {} };
        if (result.ok) return { result, object: drawPart({ ...hand.comp, pinHoles: result.pinHoles }, result.fit) };
        const object = objects.get(hand.id).clone();
        object.position.x += (hole || at).x - from.x;
        object.position.z += (hole || at).z - from.z;
        object.traverse((m) => { if (m.isMesh) m.geometry = m.geometry.clone(); });
        return { result, object };
      });
    }
    const hole = (hand.suggest && store.board.hole(hand.suggest)) || store.board.nearest(p.x, p.z, PITCH), key = hole ? hole.id : `x${p.x.toFixed(1)},${p.z.toFixed(1)}`;
    if (hand.type === "leg") return showHand(key, () => {
      const result = hole ? store.proposeLeg(hand.id, hand.terminal, hole.id) : { ok: false, out: true, text: "Fora da placa.", pinHoles: {} };
      if (isWired(hand.comp)) return { result, object: drawBattery({ ...hand.comp, pinHoles: { ...hand.comp.pinHoles, [hand.terminal]: hole?.id }, loose: { [hand.terminal]: p } }) };
      // Sem lugar possível, a perna fica como estava, em vermelho
      return { result, object: result.ok ? drawPart({ ...hand.comp, pinHoles: result.pinHoles }, result.fit) : drawPart(hand.comp) };
    });
    // Jumper: a ponta presa e a que segue o ponteiro
    showHand(key, () => {
      const fixed = hand.type === "end" ? store.jumper(hand.id)[hand.end === "from" ? "to" : "from"] : hand.from;
      const result = !hole ? { ok: false, out: true, text: "Fora da placa." } : hand.type === "end" ? store.proposeJumper(hand.id, hand.end, hole.id) : store.proposeJumper(null, "to", hole.id, fixed);
      const color = hand.type === "end" ? store.jumper(hand.id).color : jumperColor(fixed, hole?.id || "", store.scene.jumpers), id = hand.id || "novo";
      const others = store.scene.jumpers.filter((j) => j.id !== id), mine = { ...(store.jumper(id) || {}), id, from: fixed, to: hole?.id, color };
      const form = result.ok ? jumperForms({ components: store.scene.components, jumpers: [...others, mine] }, store.board).get(id) : "arch";
      return { result: { ...result, warn: result.joined ? "Estes furos já são ligados pela placa." : hand.guided && hole && !hand.guided.has(hole.net) ? "Esta ligação não está no esquema." : "" }, object: hole?.id === fixed ? null : drawJumper({ ...mine, at: hole || p }, form), from: fixed, hole };
    });
  }
  function placeNew(hole, at, inside) {
    const wired = isWired(hand.comp), comp = wired ? { slot: freeSlot(store.scene.components), ...hand.comp } : hand.comp;
    // A bateria vai sempre à vaga dela: só o lado da placa muda alguma coisa
    const turns = clampTurn(comp, hand.turns), key = wired ? `${at.z > 0}/${inside}` : `${hole ? hole.id : `x${Math.round(at.x)},${Math.round(at.z)}`}/${turns}/${inside}`;
    showHand(key, () => {
      const result = hole || (wired && inside) ? store.propose(comp, (hole || store.board.holes[0]).id, turns) : { ok: false, out: !inside, text: inside ? "" : "Fora da placa.", pinHoles: {} };
      if (!result.ok && packageOf(comp).id === "mb102_psu" && !result.out) result.text = "Encaixe a fonte na ponta da placa, sobre os trilhos.";
      return { result, object: result.ok ? drawPart({ ...comp, pinHoles: result.pinHoles }, result.fit) : drawLoose(comp, hole || at, turns) };
    });
  }
  function showHand(key, make) {
    if (hand.key === key) return;
    hand.key = key;
    const { result, object, from, hole } = make();
    hand.result = result;
    if (object) ghost.show(object, result.ok ? "ok" : result.out ? "out" : "bad"); else ghost.clear();
    if (from !== undefined) rings.show([{ hole: store.board.hole(from), tone: "start" }, ...(hole && hole.id !== from ? [{ hole, tone: !result.ok ? "bad" : hand.guided && !hand.guided.has(hole.net) ? "warn" : "ok" }] : [])], hand.guided ? [...hand.guided].slice(0, 3).map((s) => store.board.nets.get(s)) : hole ? [store.board.connected(hole.id)] : []);
    else if (result.out) rings.clear();
    else {
      const names = Object.entries(result.pinHoles || {}).map(([t, id]) => [t, store.board.hole(id)]).filter(([, h]) => h);
      rings.show(names.map(([t, h]) => ({ hole: h, tone: !result.ok && (!result.bad || result.bad.includes(t)) ? "bad" : "ok" })), names.length <= 3 ? names.map(([, h]) => store.board.connected(h.id)) : []);
    }
    tip(null);
    const text = result.ok ? result.warn : result.out ? "" : result.text;
    if (text) tipTimer = setTimeout(() => tip(text, result.ok ? "warn" : "bad"), TIP_MS);
    paintTools();
    view3d.render();
  }

  /** Solta o que está na mão. again: fica outra igual na mão. Devolve se encaixou. */
  function commit(again = false) {
    if (!hand?.result) return false;
    const { type, comp, id, terminal, end, result, turns, touch, source } = hand;
    if (!result.ok) {
      if (type !== "new" && type !== "wire") letGo();
      return false;
    }
    if (type === "wire") {
      const { from, back } = hand;
      letGo();
      store.addJumper(from, result.to);
      if (back) setTool(back); // o fio veio do guia: a ferramenta volta à de antes
      return true;
    }
    letGo();
    let done = result, moved = id;
    if (type === "new") {
      // Com o guia, uma peça igual a uma que falta já entra com o nome dela
      const named = guideMode === "on" && !comp.id ? namesFrom2D(plan, { components: [...store.scene.components, { ...comp, id: "\u0000" }], jumpers: store.scene.jumpers }).get("\u0000") : null;
      done = store.add(named ? { ...comp, id: named } : comp, Object.values(result.pinHoles)[0], clampTurn(comp, turns));
      moved = done.id;
    } else if (type === "move") done = store.move(id, packageOf(comp).terminals[0], result.pinHoles[packageOf(comp).terminals[0]]);
    else if (type === "leg") done = store.moveLeg(id, terminal, result.pinHoles[terminal]);
    else if (type === "end") done = store.moveJumper(id, end, result[end]);
    else if (type === "body") done = store.setProps(id, { at: result.at });
    if (!done.ok) return false;
    if ((type === "new" || type === "move") && !done.same) drop(moved);
    select(moved);
    if (again && type === "new") take({ type, comp, source, turns, touch });
    return true;
  }

  /* ---------- Ferramentas e painéis ---------- */
  const bench = createBench(host, {
    kind: store.board.kind, splitRails: store.board.splitRails, dark,
    hooks: { fill, tick, painted, point }
  });
  const stage = bench.stage;
  const drawer = createDrawer({ onPick: pickFromDrawer, onClose: () => openDrawer(false), onTask: guideTask });
  const ui = document.createElement("div");
  ui.className = "spice-3d-ui";
  ui.innerHTML = `
    <div class="spice-3d-panel spice-3d-bar spice-3d-tools" role="toolbar" aria-label="Ferramentas da bancada">
      <span data-group="hand" hidden><button type="button" data-act="cancel" class="spice-btn">Cancelar</button><button type="button" data-act="turn" class="spice-btn">Girar</button><button type="button" data-act="commit" class="spice-btn spice-btn-primary">Encaixar</button></span>
      <span data-group="tools">${button("parts", "Peças", "parts", 'aria-pressed="false"')}<hr>${button("select", "Selecionar", "select", 'aria-pressed="true"')}${button("jumper", "Jumper (W)", "jumper", 'aria-pressed="false"')}${button("probe", "Ponta de prova (P)", "probe", 'aria-pressed="false"')}<hr>${button("undo", "Desfazer (Ctrl+Z)", "undo")}${button("redo", "Refazer (Ctrl+Y)", "redo")}${button("more", "Opções da peça", "more", "hidden")}</span>
    </div>
    <div class="spice-3d-panel spice-3d-bar spice-3d-view" role="toolbar" aria-label="Vista da bancada">
      ${button("perspectiva", "Perspectiva", "persp")}${button("topo", "Vista de cima", "top")}${button("enquadrar", "Enquadrar", "fit")}${button("board", "Placa", "board", 'aria-haspopup="menu" aria-expanded="false"')}<hr>${button("guide", "Guia de montagem", "guide", 'aria-pressed="false"')}
      <div class="spice-dropdown-menu spice-3d-boards hidden" role="menu"></div>
    </div>
    <div class="spice-3d-corner">${corner}</div>
    <div class="spice-3d-hint" role="status" hidden></div>
    <div class="spice-3d-panel spice-3d-invite" hidden><span></span><button type="button" data-act="guideOn" class="spice-btn spice-btn-primary">Montar com o guia</button><button type="button" data-act="guideNo" class="spice-btn">Montar livre</button></div>
    <div class="spice-3d-panel spice-3d-guide" hidden><button type="button" class="is-text" data-act="guideList"></button><button type="button" data-act="guideRun" class="spice-btn spice-btn-primary" hidden>Simular</button><button type="button" data-act="guideFlat" class="spice-btn" hidden>Ir para o 2D</button><button type="button" data-act="guideOff" class="spice-3d-x" title="Sair do guia" aria-label="Sair do guia">×</button><span role="status"></span></div>
    <div class="spice-probe-tip spice-3d-tip hidden" role="status"><i>!</i><span></span></div>
    <div class="spice-3d-handles"></div>`;
  stage.append(drawer.el, ui);
  const q = (s) => ui.querySelector(s), act = (name) => q(`[data-act="${name}"]`), tipEl = q(".spice-3d-tip"), hintEl = q(".spice-3d-hint"), handles = q(".spice-3d-handles"), boards = q(".spice-3d-boards");
  const narrow = () => stage.clientWidth < 640, coarse = () => matchMedia("(pointer: coarse)").matches;

  function tip(text, tone = "bad") {
    clearTimeout(tipTimer);
    tipEl.classList.toggle("hidden", !text);
    if (!text) return;
    tipEl.dataset.tone = tone;
    tipEl.lastElementChild.textContent = text;
    const fixed = hand?.touch || !pointer;
    tipEl.classList.toggle("is-fixed", !!fixed);
    if (fixed) { tipEl.style.left = tipEl.style.top = ""; return; }
    const r = stage.getBoundingClientRect(), x = pointer.x - r.left, y = pointer.y - r.top, w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = `${x + 16 + w > r.width - 6 ? Math.max(6, x - 16 - w) : x + 16}px`;
    tipEl.style.top = `${y + 16 + h > r.height - 6 ? Math.max(6, y - 16 - h) : y + 16}px`;
  }
  /* ---------- A simulação rodando ---------- */
  const levels = new Map(); // id do LED → brilho de agora
  const glow = createGlow(), watch = createStrainWatch();
  let readings = null; // { probes, nets, now, recent, mode, paused }: o que o Studio mediu por último
  let strains = new Map(); // id → a peça que está no limite, ou passou dele
  let hotIds = ""; // as que passaram do limite, com o contorno vermelho
  let markedBefore = ""; // quem tinha marca na leitura anterior
  let said = ""; // os avisos que estão na barra de estado
  const format = (v, unit) => window.SpiceUtils.formatSI(Math.abs(v) < 1e-9 ? 0 : v, unit, 3).replace(".", ",");

  const tops = new Map(); // id → o alto da peça, refeito quando ela muda
  function topOf(id) {
    if (!objects.has(id)) return null;
    if (!tops.has(id)) { const b = new THREE.Box3().setFromObject(objects.get(id)); tops.set(id, { x: (b.min.x + b.max.x) / 2, y: b.max.y, z: (b.min.z + b.max.z) / 2 }); }
    return tops.get(id);
  }
  // O centro da lente fica 4,1 mm abaixo do alto do LED, qualquer que seja a altura do corpo
  function shine(id) {
    const level = levels.get(id), comp = store.part(id), top = topOf(id);
    if (!level || !comp || !top || id === lifted || dropping.has(id)) return glow.remove(id);
    const { x, z } = objects.get(id).position;
    glow.set(id, { x, y: top.y - 4.1, z }, comp.color || "#ef4444", level);
  }
  // Quem pediu menos movimento vê a média de um terço de segundo: um LED piscando rápido pode fazer mal
  let calm = { at: 0, sums: new Map(), n: 0 };
  function setLamps(list) {
    if (list.length && reduced()) {
      const now = performance.now();
      for (const l of list) calm.sums.set(l.id, (calm.sums.get(l.id) || 0) + l.level);
      calm.n++;
      if (now - calm.at < 333) return;
      list = list.map((l) => ({ ...l, level: calm.sums.get(l.id) / calm.n }));
      calm = { at: now, sums: new Map(), n: 0 };
    }
    const next = new Map(list.map((l) => [l.id, l.level < 0.02 ? 0 : l.level]));
    let changed = false;
    for (const id of new Set([...levels.keys(), ...next.keys()])) {
      const level = next.get(id) || 0, was = levels.get(id) || 0;
      if (level === was || (level && was && Math.abs(level - was) < 0.03)) continue;
      objects.get(id)?.userData.setLevel?.(level);
      if (level) levels.set(id, level); else levels.delete(id);
      shine(id);
      changed = true;
    }
    if (changed) view3d?.render();
  }
  function setReadings(next) {
    const mode = readings?.mode, turned = !readings !== !next;
    readings = next;
    if (turned && review) updateGuide(); // com tudo rodando, as linhas somem
    ui.classList.toggle("is-paused", !!next?.paused);
    if (!next) watch.clear();
    strains = next ? watch.update(new Map(store.scene.components.map((c) => [c.id, strainOf(next, c, next.recent)]).filter(([, s]) => s)), performance.now()) : new Map();
    const marked = [...strains.keys()].join();
    readout.setMarks(strains);
    const hot = [...strains].filter(([, s]) => s.level === "over").map(([id]) => id).join();
    if (hot !== hotIds) { hotIds = hot; outline(); }
    paintPins();
    // De 8 a 20 mA o LED já está no brilho cheio: só o halo cresce
    for (const id of levels.keys()) { const comp = store.part(id), amps = next && comp && readPart(next, comp, next.recent).find((r) => r.unit === "A")?.value; if (Number.isFinite(amps)) glow.grow(id, Math.min(1, Math.max(0, (amps - 0.008) / 0.012))); }
    const over = [...strains].filter(([id, s]) => s.level === "over" && store.part(id)).map(([id, s]) => ({ id, text: strainText(store.part(id), s, format) }));
    // Só quem entrou ou saiu refaz a barra: os números mudam sem parar
    const key = over.map((o) => o.id).join();
    if (key !== said) { said = key; onStrain(over); }
    if (!next || mode !== next.mode || !spots.length) chooseSpots(); else { writeLabels(); if (marked !== markedBefore) layoutLabels(); }
    markedBefore = marked;
    showAim();
    view3d?.render();
  }

  /* O botão táctil: na bancada ele afunda mais que o de verdade, e apertado ganha um anel verde, para se ver de longe */
  const CAP_UP = 4.15, CAP_DOWN = 3.25;
  const capOf = (object) => object.children.find((c) => c.isGroup);
  function dressButton(object, closed) {
    capOf(object).position.y = closed ? CAP_DOWN : CAP_UP;
    if (!closed) return object;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.85, 2.45, 24).rotateX(-Math.PI / 2), pressedLook);
    ring.position.y = 3.95;
    object.add(ring);
    return object;
  }
  // Com tudo rodando, um clique no botão aperta ou solta; parado, só o escolhe, como qualquer peça
  function pushButton(id) {
    const comp = live() && store.part(id);
    if (comp?.kind !== "sw_man") return false;
    const closed = !comp.closed;
    store.setProps(id, { closed });
    loosen(id, PRESS_MS, (group, t) => { const k = 1 - (1 - t) ** 3; capOf(group.children[0]).position.y = CAP_UP + (CAP_DOWN - CAP_UP) * (closed ? k : 1 - k); });
    showAim();
    return true;
  }

  /* ---------- Avisos de montagem na peça ---------- */
  let warned = new Set(); // os problemas que já foram contados à pessoa, ao simular; montando, quase todo pino está solto
  const AMBER_CODES = new Set(["FLOATING_PIN", "PIN_LOOSE", "PART_SHORTED", "SAME_STRIP"]);
  const keyOf = (e) => `${e.code} ${e.refDes} ${(e.holes || []).join()} ${e.message}`;
  const problems = () => (store.scene.components.length ? (gen || generate()).erc : []).filter((e) => e.refDes && objects.has(e.refDes) && (e.code === "SOURCE_SHORT" || AMBER_CODES.has(e.code)));
  function paintWarnings(all = false) {
    const list = problems();
    if (all) warned = new Set(list.map(keyOf));
    // O curto na fonte aparece na hora; o resto, só depois de simular, e some quando é resolvido
    const shown = list.filter((e) => e.code === "SOURCE_SHORT" || warned.has(keyOf(e)));
    warned = new Set(shown.map(keyOf));
    readout.setWarnings(shown.slice(0, 8).map((e) => ({ key: keyOf(e), id: e.refDes, title: e.message, level: e.code === "SOURCE_SHORT" ? "bad" : "warn", hole: store.board.hole(e.holes?.[0]) })));
  }
  /** Escolhe uma peça e, se ela está fora da vista, enquadra. */
  function focusPart(id) {
    if (!objects.has(id)) return false;
    setTool("select");
    select(id);
    const top = topOf(id), p = top && view3d?.toScreen(top.x, top.y, top.z);
    if (!p || p.x < 0 || p.y < 0 || p.x > stage.clientWidth || p.y > stage.clientHeight) bench.view("enquadrar");
    return true;
  }

  /* ---------- Curvas no gráfico, marcadas na placa ---------- */
  let pinKeys = "";
  const pinned = new Map(); // "R1 i" ou "c5_a v" → { comp?, hole?, mode }
  function pinCurve(comp, hole, mode) { pinned.set(`${comp ? comp.id : hole.id} ${mode}`, { id: comp?.id, hole: hole?.id, mode }); paintPins(); }
  function paintPins() {
    const list = [];
    for (const [key, p] of pinned) {
      const comp = p.id && store.part(p.id), hole = p.hole && store.board.hole(p.hole), found = (comp || hole) && curveOf(comp, hole, p.mode);
      if (probe?.ready() && !found?.on) { pinned.delete(key); continue; } // saiu do gráfico, ou a peça não existe mais
      if (found?.on) list.push({ key, id: p.id, hole, sign: UNIT[p.mode], color: found.color });
    }
    readout.setPins(list);
    // As leituras chegam sem parar: só redesenha quando uma marca entra ou sai
    const keys = list.map((p) => p.key).join();
    if (keys !== pinKeys) { pinKeys = keys; view3d?.render(); }
  }

  /* ---------- O valor do que se aponta ---------- */
  let aimed = null, aimTimer = 0, keys = "v"; // aimed: { id } ou { hole }; keys: a grandeza que Shift e Ctrl escolhem
  function lookAt(target, wait = 80) {
    const same = target && aimed && target.id === aimed.id && target.hole === aimed.hole;
    if (same) return;
    clearTimeout(aimTimer);
    aimed = null;
    readout.hide();
    if (target) aimTimer = setTimeout(() => { aimed = target; showAim(); view3d?.render(); }, wait);
  }
  const netOf = (holeId) => gen?.holeNets?.[holeId];
  function showAim() {
    const comp = aimed?.id && store.part(aimed.id), hole = aimed?.hole && store.board.hole(aimed.hole), top = comp && topOf(comp.id), at = top || (hole && { x: hole.x, y: 0, z: hole.z });
    if (!at || hand || !view3d) return readout.hide();
    // O sentido da corrente, em peça com polaridade: do terminal por onde ela entra para o outro
    const flow = (amps) => { const [a, b] = Object.keys(comp.pinHoles).length === 2 ? packageOf(comp).terminals.map((t) => letterOf(comp, t)) : []; return a && b && comp.kind !== "vsource" && Math.abs(amps) > 1e-9 ? `${amps > 0 ? `${a} → ${b}` : `${b} → ${a}`} ${format(Math.abs(amps), "A")}` : null; };
    const target = { key: aimed.id || aimed.hole, ...at };
    if (tool === "probe") return showProbeRows(target, comp, hole);
    if (!readings) return readout.hide();
    if (hole) {
      const net = netOf(hole.id), volts = readNode(readings.now, net);
      if (!Number.isFinite(volts)) return readout.hide();
      return readout.show(target, [net === "0" ? { text: "Terra: 0 V" } : { text: format(volts, "V"), unit: "V" }]);
    }
    const parts = [{ text: comp.id }, ...readPart(readings, comp, readings.now).map((r) => ({ text: (r.unit === "A" && flow(r.value)) || `${r.name ? `${r.name} ` : ""}${format(r.value, r.unit)}`, unit: r.unit }))], s = strains.get(comp.id);
    if (s) parts.push({ text: s.what === "invertido" ? "Invertido" : `Limite: ${format(s.limit, { corrente: "A", "potência": "W" }[s.what] || "V")}`, limit: s.level });
    if (comp.kind === "sw_man") parts.push({ text: readings.paused ? `Botão ${comp.closed ? "apertado" : "solto"} · vale ao continuar` : `Botão ${comp.closed ? "apertado" : "solto"}${finger ? "" : comp.closed ? " · clique para soltar" : " · clique para apertar"}` });
    readout.show(target, parts);
  }
  const UNIT = { v: "V", i: "A", p: "W" };
  const curveOf = (comp, hole, mode) => {
    const target = comp ? { comp } : hole && mode === "v" ? nodeOf(hole.id) : null, found = target && probe?.ready() && probe.describe(target, mode);
    // Em peça de três terminais, a tensão seria a de um deles, sem dizer qual: ela se mede no furo
    return found && !found.reason && !(comp && mode === "v" && Object.keys(comp.pinHoles).length !== 2) ? found : null;
  };
  function showProbeRows(target, comp, hole) {
    const rows = ["v", "i", "p"].map((mode) => ({ mode, found: curveOf(comp, hole, mode) })).filter((r) => r.found);
    if (!rows.length) return readout.hide();
    const next = rows.some((r) => r.mode === keys) ? keys : rows[0].mode;
    readout.showProbe(target, comp ? comp.id : holeName(hole.id), rows.map(({ mode, found }) => {
      const wave = readings && found.compute(readings.now), v = wave?.re?.length ? wave.re[wave.re.length - 1] : NaN;
      return { mode, text: Number.isFinite(v) ? format(v, UNIT[mode]) : found.label, on: found.on, color: found.color, next: !finger && mode === next };
    }));
  }
  function toggleCurve(mode) {
    const comp = aimed?.id && store.part(aimed.id), hole = aimed?.hole && store.board.hole(aimed.hole);
    if (!comp && !hole) return;
    if (!probe?.ready()) return say("Simule para medir.");
    const found = curveOf(comp, hole, mode) || curveOf(comp, hole, "v") || curveOf(comp, hole, "i");
    if (!found) return say("Nada para medir aqui.");
    probe.toggle(found);
    pinCurve(comp, hole, curveOf(comp, hole, mode) ? mode : curveOf(comp, hole, "v") ? "v" : "i");
    showAim();
  }
  const readout = createReadout(ui, { onCurve: toggleCurve, onPart: focusPart });

  /* ---------- Etiquetas fixas ---------- */
  let spots = [], lifts = [], layoutTimer = 0, seenCamera = "";
  // Onde escrever: refeito quando o circuito, a escolha ou o modo muda, e não a cada quadro
  function chooseSpots() {
    spots = [];
    if (readings && readings.mode !== "off" && gen?.holeNets) {
      spots = nodeSpots(store.scene, store.board, gen.holeNets, selected).map((s) => ({ ...s, unit: "V" }));
      if (readings.mode === "vi") for (const c of store.scene.components) if (packageOf(c) && Object.keys(packageOf(c).pins).length === 2) spots.push({ id: c.id, unit: "A", rank: c.id === selected ? 0 : 3.5 });
      spots.sort((a, b) => a.rank - b.rank);
    }
    writeLabels();
    layoutLabels();
  }
  function writeLabels() {
    readout.setLabels(spots.map((s) => {
      const v = s.unit === "V" ? readNode(readings.now, s.net) : (store.part(s.id) ? readPart(readings, store.part(s.id), readings.now).find((r) => r.unit === "A")?.value : NaN);
      return { text: Number.isFinite(v) ? format(v, s.unit) : "", unit: s.unit };
    }));
  }
  // O centro de uma etiqueta na tela, antes de subir um andar
  function spotAt(s) {
    if (s.id) { const top = topOf(s.id), p = top && view3d.toScreen(top.x, top.y, top.z); return p && { x: p.x, y: p.y - 18 }; }
    const { x, z } = s.hole;
    if (s.rail) return view3d.toScreen(x - 7, 0, z);
    // Para fora da placa: na direção contrária à do furo vizinho de dentro
    const p = view3d.toScreen(x, 0, z), q = view3d.toScreen(x, 0, z - Math.sign(z) * PITCH), d = p && q && Math.hypot(p.x - q.x, p.y - q.y);
    return d ? { x: p.x + ((p.x - q.x) / d) * 17, y: p.y + ((p.y - q.y) / d) * 17 } : p;
  }
  function layoutLabels() {
    if (!view3d || !spots.length) return;
    const w = stage.clientWidth, h = stage.clientHeight, at = spots.map(spotAt), fits = spots.map((_, i) => i).filter((i) => at[i] && at[i].x > 0 && at[i].x < w && at[i].y > 0 && at[i].y < h && readout.sizeOf(i).w > 12);
    lifts = spots.map(() => null);
    // As marcas de limite já têm lugar: as etiquetas desviam delas
    const marks = [...strains.keys()].map((id) => { const top = topOf(id), p = top && view3d.toScreen(top.x, top.y, top.z); return p && { x: p.x, y: p.y - 22, w: 20, h: 20 }; }).filter(Boolean);
    stackLabels(fits.map((i) => ({ ...at[i], ...readout.sizeOf(i) })), w < 640 ? 5 : 10, marks).forEach((lift, k) => { lifts[fits[k]] = lift; });
    placeLabels();
  }
  function placeLabels() {
    spots.forEach((s, i) => { const at = lifts[i] === null || lifts[i] === undefined || hand ? null : spotAt(s); readout.placeLabel(i, at && { x: at.x, y: at.y - lifts[i] }); });
  }
  function paintReadings() {
    readout.painted(view3d.toScreen, (id) => (id === lifted || dropping.has(id) ? null : topOf(id)), { w: stage.clientWidth, h: stage.clientHeight });
    if (!spots.length) return;
    placeLabels();
    // A câmera mudou: ao parar, decide de novo quais cabem
    const camera = view3d.camera.position.toArray().concat(view3d.camera.quaternion.toArray()).map((v) => v.toFixed(3)).join();
    if (camera !== seenCamera) { seenCamera = camera; clearTimeout(layoutTimer); layoutTimer = setTimeout(layoutLabels, 120); }
  }

  // Um recado que não segue o ponteiro e some sozinho
  function say(text) { tip(text); tipTimer = setTimeout(() => tip(null), 2200); }

  function paintTools() {
    const press = (name, on) => { act(name).dataset.active = on; act(name).setAttribute("aria-pressed", String(on)); };
    const guided = !!hand?.touch && !!hand.guided, touching = guided || (!!hand?.touch && hand.type === "new"), empty = !store.scene.components.length && !store.scene.jumpers.length;
    q('[data-group="hand"]').hidden = !touching;
    q('[data-group="tools"]').hidden = touching;
    act("commit").disabled = !hand?.result?.ok;
    act("turn").hidden = guided;
    press("guide", guideMode === "on");
    // O esquema mudou depois de montado, e o guia está desligado
    const news = guideMode === "off" && !!guideSeen && plan.parts.length > 0 && guideSeen !== plan.signature;
    act("guide").classList.toggle("has-news", news);
    act("guide").title = news ? "Guia de montagem: o esquema mudou" : "Guia de montagem";
    const invite = empty && !hand && !guideMode && plan.parts.length > 0;
    q(".spice-3d-invite").hidden = !invite;
    if (invite) q(".spice-3d-invite span").textContent = `O esquema tem ${plan.parts.length} ${plan.parts.length === 1 ? "peça" : "peças"}.`;
    press("parts", drawer.isOpen);
    press("select", tool === "select");
    press("jumper", tool === "jumper");
    press("probe", tool === "probe");
    act("undo").disabled = !store.canUndo;
    act("redo").disabled = !store.canRedo;
    act("more").hidden = !selected || !coarse();
    act("parts").classList.toggle("is-named", empty && narrow());
    const hint = invite ? "" : guided ? "Toque em outro furo verde para mudar" : touching ? "Toque no furo onde a peça vai" : tool === "jumper" && coarse() ? (hand ? "Toque no segundo furo" : "Toque no primeiro furo") : tool === "probe" && !probe?.ready() ? "Simule para medir." : empty && !hand && !(narrow() && drawer.isOpen) ? (narrow() ? "Toque em Peças para começar" : "Arraste uma peça para a placa") : "";
    hintEl.hidden = !hint;
    hintEl.classList.toggle("is-top", touching || tool !== "select");
    if (hint) hintEl.textContent = hint;
  }
  function setTool(next) { if (hand) letGo(); tool = next; if (next !== "select") select(null); lookAt(null); canvasCursor(); paintTools(); }
  function openDrawer(on, remember = true) {
    drawer.open(on);
    if (!on && fresh.size) { fresh.clear(); updateGuide(); }
    makeRoom();
    if (remember && !narrow()) onDrawer(on);
    paintTools();
  }

  /* ---------- Guia de montagem ---------- */
  let guideMode = store.scene.guide || null; // "on", "off" (a pessoa já escolheu montar livre) ou null
  let plan = { parts: [], without: [], nets: new Map(), signature: "" }, review = null, guideSeen = store.scene.guideSeen || "";
  let changedUntil = 0, changedTimer = 0, emptyPlan = false, linkList = [], taught = false;
  const guideBar = q(".spice-3d-guide"), links = createLinks(ui);
  const nameOf = ({ id, terminal }) => { const comp = store.part(id), letter = comp && letterOf(comp, terminal); return letter ? `${id} (${letter})` : id; };
  const UNITS = { resistor: "Ω", capacitor: "F", inductor: "H", vsource: "V" };
  function valueText(comp, value = comp.value ?? comp.model ?? comp.subckt) {
    const n = UNITS[comp.kind] ? window.SpiceUtils.parseSpiceNumber(String(value).replace(/^\s*dc\s+/i, "")) : NaN;
    return Number.isFinite(n) ? format(n, UNITS[comp.kind]) : comp.kind === "sw_man" ? "Botão" : String(value ?? "");
  }
  const cardOf = ({ id, comp }) => { const item = CATALOG.find((it) => it.comp.kind === comp.kind && it.comp.package === comp.package) || CATALOG.find((it) => it.comp.kind === comp.kind); return { id, name: item.name, comp: comp.color ? { ...comp, color: window.SpiceRadial.colorHex(comp.color) || comp.color } : comp, title: id, note: valueText(comp) }; };

  const fresh = new Set(); // as peças que entraram no esquema, ou mudaram nele, desde a última vez; até a gaveta fechar
  function markFresh(seen) {
    let old = [];
    try { old = JSON.parse(seen)[0].map(String); } catch (_) { return; } // guardado por outra versão
    const now = JSON.parse(plan.signature)[0];
    for (const p of now) if (!old.includes(String(p))) fresh.add(p[0]);
  }

  /* A miniatura do esquema */
  let litLink = null;
  const mini = createMini(ui, {
    open: miniOpen, onOpen: onMini, onFlat: () => onFlat(),
    onPart(id, e) {
      const part = review?.missing.find((p) => p.id === id), touch = e.pointerType === "touch";
      if (part) pickFromDrawer(cardOf(part), e, { finger: touch, placed: touch }); else focusPart(id);
    }
  });
  function paintMini() {
    const on = !!review && stage.clientWidth >= 900 && stage.clientHeight >= 520;
    mini.show(on);
    if (!on) return;
    const link = linkList.find((l) => l.key === litLink && !l.wrong)?.link, { components = [], wires = [] } = (link && schematic()) || {};
    const points = components.flatMap((c) => window.SpiceSymbols.getPinsWorld(c).filter((p) => plan.nets.get(`${c.id}:${p.index}`) === link.net).map((p) => [p.x, p.y]));
    mini.paint({ missing: new Set(review.missing.map((p) => p.id)), wrong: new Set(linkList.filter((l) => l.wrong).flatMap((l) => l.ids)), lit: [selected, hovered], wires: link ? wiresFrom(wires, points) : new Set() });
  }
  // Acende uma linha na cena e o fio dela na miniatura
  function lightLink(key) { links.light(key); if (litLink !== key) { litLink = key; paintMini(); } }

  // O esquema é relido ao abrir a vista e ao ligar o guia: aqui dentro ele não muda
  function readPlan() {
    plan = planFrom2D(schematic());
    mini.draw(plan.parts.length ? miniature() : null);
    if (guideMode !== "on") return;
    if (!plan.parts.length) guideMode = null;
    else if (guideSeen && guideSeen !== plan.signature) { markFresh(guideSeen); changedUntil = performance.now() + 5000; clearTimeout(changedTimer); changedTimer = setTimeout(paintGuide, 5050); }
    guideSeen = plan.signature;
  }
  function setGuide(on) {
    emptyPlan = false;
    if (on) {
      const seen = guideSeen;
      guideMode = "on";
      guideSeen = "";
      readPlan();
      if (seen && seen !== plan.signature) markFresh(seen);
      if (guideMode !== "on") { emptyPlan = true; paintGuide(); paintTools(); return; }
      const names = namesFrom2D(plan, store.scene);
      if (names.size) store.rename(names);
      drawer.el.classList.remove("is-sheet");
    } else guideMode = "off";
    updateGuide();
    if (on) { drawer.showPlan(); openDrawer(true); }
    paintTools();
    onChange();
  }
  // Compara de novo e refaz as listas, as linhas e a faixa
  function updateGuide() {
    const before = review;
    review = guideMode === "on" ? compareWith2D(plan, store.scene) : null;
    if (!review) { linkList = []; links.set([]); drawer.setGuide(null); paintGuide(); paintMini(); return; }
    const key = (l) => [`${l.from.id}.${l.from.terminal}`, `${l.to.id}.${l.to.terminal}`].sort().join("|"), hole = (e) => store.board.hole(e.hole);
    linkList = [
      ...review.links.map((l) => ({ key: key(l), link: l, ids: [l.from.id, l.to.id], ends: [l.from, l.to], a: hole(l.from), b: hole(l.to), text: `${nameOf(l.from)} → ${nameOf(l.to)}` })),
      ...review.wrong.filter((w) => !w.ends.every((e) => e.id === w.ends[0].id && store.part(e.id).kind === "vsource")).map((w) => {
        const [x, y] = w.ends, why = causeOf(store.scene, w), j = why.jumper && store.jumper(why.jumper), strip = /^col_\w+_(\d+)$/.exec(why.strip || "");
        return { key: `x${key({ from: x, to: y })}`, wrong: true, why, ids: [x.id, y.id], ends: [x, y], a: hole(x), b: hole(y),
          text: j ? `O fio do ${holeName(j.from)} ao ${holeName(j.to)} junta ${nameOf(x)} e ${nameOf(y)}.` : `${nameOf(x)} e ${nameOf(y)} não deviam estar ligados.${strip ? ` Os dois estão na coluna ${strip[1]}.` : ""}` };
      }).filter((w) => w.a && w.b)
    ];
    // As linhas mais curtas, e as erradas antes; o resto fica só na lista
    const far = (l) => Math.hypot(l.a.x - l.b.x, l.a.z - l.b.z), wrong = linkList.filter((l) => l.wrong), missing = linkList.filter((l) => !l.wrong);
    const drawn = live() ? [] : [...missing].sort((p, r) => far(p) - far(r)).slice(0, narrow() ? 6 : 12).concat(wrong.slice(0, 4)), left = new Set(linkList.map((l) => l.key));
    const placed = new Set(review.placed), made = new Set((before?.links || []).filter((l) => !left.has(key(l)) && placed.has(l.from.id) && placed.has(l.to.id)).map(key));
    links.set(drawn, made);
    drawer.setGuide({
      left: review.missing.length + (plan.parts.length ? review.total.links - review.made : 0),
      wrong: wrong.map(({ key: k, text }) => ({ key: k, text })), links: missing.map(({ key: k, text }) => ({ key: k, text })),
      missing: review.missing.map((p) => ({ ...cardOf(p), fresh: fresh.has(p.id) })), placed: plan.parts.filter((p) => placed.has(p.id)).map((p) => ({ ...cardOf({ id: p.id, comp: store.part(p.id) }), done: true, fresh: fresh.has(p.id) })),
      values: review.values.map((v) => { const c = store.part(v.id), want = valueText(c, v.want); return { key: v.id, text: `${v.id}: ${valueText(c)}`, note: `No esquema: ${want}`, button: `Usar ${want}` }; }),
      extra: review.extra.map((id) => ({ key: id, text: id })),
      without: plan.without.map((w) => ({ key: w.id, text: w.id, note: `${w.reason} As ligações dela não entram na conta.` }))
    });
    paintGuide();
    paintMini();
  }
  function paintGuide() {
    const text = act("guideList"), run = act("guideRun"), flat = act("guideFlat"), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
    guideBar.hidden = !review && !emptyPlan;
    ui.classList.toggle("has-guide", !guideBar.hidden);
    flat.hidden = !emptyPlan;
    run.hidden = true;
    if (guideBar.hidden) return;
    let line = "O esquema está vazio.", tone = "";
    if (review) {
      const { missing, wrong, values, extra, total, made, done } = review, links = total.links - made, all = total.parts + total.links;
      guideBar.style.setProperty("--done", `${all ? Math.round(((total.parts - missing.length + made) / all) * 100) : 0}%`);
      if (performance.now() < changedUntil) { line = "● O esquema mudou"; tone = "warn"; }
      else if (wrong.length) { line = many(wrong.length, "ligação errada", "ligações erradas"); tone = "bad"; }
      else if (missing.length) line = `${total.parts - missing.length} de ${many(total.parts, "peça", "peças")}${links ? ` · ${links === 1 ? "falta" : "faltam"} ${many(links, "ligação", "ligações")}` : ""}`;
      else if (links) line = `${links === 1 ? "Falta" : "Faltam"} ${many(links, "ligação", "ligações")}`;
      else if (values.length) { line = `${many(values.length, "valor diferente", "valores diferentes")} do esquema`; tone = "warn"; }
      else if (extra.length) { line = `${many(extra.length, "peça", "peças")} a mais`; tone = "warn"; }
      else if (done) {
        const without = plan.without.map((w) => w.id).join(", "), source = plan.parts.some((p) => p.comp.kind === "vsource");
        tone = "ok";
        line = `✓ Igual ao esquema${without ? `, menos ${without}` : ""}${source ? "" : ". Sem fonte, a bancada não simula."}`;
        run.hidden = !source || !!live();
      }
    }
    guideBar.dataset.tone = tone;
    if (text.textContent !== line) { text.textContent = text.title = line; guideBar.querySelector("[role=status]").textContent = line; }
  }
  // Uma linha da lista, ou da cena, foi escolhida. over: o mouse só entrou (true) ou saiu (false)
  function guideTask(kind, key, over) {
    if (over !== undefined) { lightLink(over ? key : null); return; }
    const item = linkList.find((l) => l.key === key);
    if (kind === "link" && item) return startGuided(item);
    if (kind === "wrong" && item) { setTool("select"); return select(item.why.jumper || item.ids.at(-1)); }
    if (kind === "extra") return remove(key);
    if (kind === "value") { const v = review?.values.find((x) => x.id === key), comp = store.part(key); if (!v || !comp) return; const r = store.setProps(key, { [comp.value !== undefined ? "value" : fieldOf(comp)]: v.want }); if (!r.ok) toast(r.text, "warning"); return; }
    if (kind === "placed") focusPart(key);
  }
  // Clicar em uma linha tracejada já começa o fio, com um furo sugerido de cada lado
  function startGuided(item) {
    const wire = wireFor(store.scene, item.link), before = tool;
    if (!wire) return toast("Não há furo livre aqui. Leve um terminal a outra coluna ou use um trilho.", "warning");
    taught = true;
    if (narrow()) openDrawer(false, false);
    setTool("jumper");
    take({ type: "wire", from: wire.from, touch: finger, guided: wire.strips, suggest: wire.to, back: before });
    aimHand();
    stage.focus({ preventScroll: true });
  }
  // Com uma peça na mão, ficam só as linhas dela, que acompanham o fantasma
  function linkEnds(link) {
    if (live()) return null;
    if (!hand) return link;
    if (!hand.id || !link.ids.includes(hand.id) || link.wrong) return null;
    const at = (e, i) => { const id = e.id === hand.id && hand.result?.pinHoles?.[e.terminal]; return (id && store.board.hole(id)) || (i ? link.b : link.a); };
    return { a: at(link.ends[0], 0), b: at(link.ends[1], 1) };
  }
  function hoverLink(x, y) {
    const r = stage.getBoundingClientRect(), found = !hand && tool !== "probe" && review ? links.at(x - r.left, y - r.top, finger ? 14 : 7) : null;
    lightLink(found?.key || null);
    if (found) { const m = links.middle(found.key); linkTip.textContent = found.wrong ? found.text : `Falta ligar ${nameOf(found.ends[0])} a ${nameOf(found.ends[1])}${taught ? "" : ". Clique para ligar"}`; linkTip.hidden = false; linkTip.style.transform = `translate(${Math.max(6, Math.min(r.width - linkTip.offsetWidth - 6, m.x - linkTip.offsetWidth / 2)).toFixed(1)}px, ${Math.max(6, m.y - 38).toFixed(1)}px)`; } else linkTip.hidden = true;
    return found;
  }
  const linkTip = document.createElement("div");
  linkTip.className = "spice-3d-read is-link";
  linkTip.hidden = true;
  ui.append(linkTip);

  // A gaveta aberta cobre um lado da cena: as ferramentas e a câmera ficam no espaço que sobra
  function makeRoom() {
    const px = drawer.isOpen && !narrow() ? 246 : 0;
    stage.style.setProperty("--drawer", `${px}px`);
    view3d?.setInset(px);
  }

  function openBoards(on) {
    boards.classList.toggle("hidden", !on);
    act("board").setAttribute("aria-expanded", String(on));
    if (!on) return;
    const { kind, splitRails } = store.board, fits = store.canSetBoard({ kind: "breadboard_400" });
    const item = (id, label, checked, role, off = "") => `<button type="button" class="spice-btn" role="${role}" data-board="${id}" aria-checked="${checked}" ${off ? 'aria-disabled="true"' : ""}><b>${checked ? "✓" : ""}</b><span>${label}${off ? `<small>${off}</small>` : ""}</span></button>`;
    boards.innerHTML = item("breadboard_830", "830 furos", kind === "breadboard_830", "menuitemradio") + item("breadboard_400", "400 furos", kind === "breadboard_400", "menuitemradio", kind !== "breadboard_400" && !fits.ok ? "Há peças fora da placa de 400" : "")
      + `<hr>${item("split", "Trilhos divididos", splitRails, "menuitemcheckbox", kind === "breadboard_400" ? "Só na placa de 830" : "")}`;
  }
  boards.addEventListener("click", (e) => {
    const b = e.target.closest("[data-board]");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    openBoards(false);
    const result = store.setBoard(b.dataset.board === "split" ? { splitRails: !store.board.splitRails } : { kind: b.dataset.board });
    if (!result.ok) return toast(result.text, "warning");
    if (b.dataset.board === "split" && store.scene.components.length) toast(store.board.splitRails ? "Trilhos divididos: a metade esquerda e a direita não estão mais ligadas." : "Trilhos inteiros: as duas metades estão ligadas de novo.", "info");
  });

  ui.addEventListener("click", (e) => {
    const name = e.target.closest("[data-act]")?.dataset.act;
    if (!name) return;
    if (name !== "board") openBoards(false);
    ({
      parts: () => openDrawer(!drawer.isOpen), select: () => setTool("select"), jumper: () => setTool(tool === "jumper" ? "select" : "jumper"), probe: () => setTool(tool === "probe" ? "select" : "probe"),
      undo: () => { letGo(); store.undo(); }, redo: () => { letGo(); store.redo(); },
      more: () => { const r = act("more").getBoundingClientRect(); openMenu(r.left + r.width / 2, r.top - 120, selected); },
      board: () => openBoards(boards.classList.contains("hidden")),
      perspectiva: () => bench.view("perspectiva"), topo: () => bench.view("topo"), enquadrar: () => bench.view("enquadrar"),
      cancel: letGo, turn: turnHand, commit: () => commit(),
      guide: () => setGuide(guideMode !== "on"), guideOn: () => setGuide(true), guideNo: () => { guideMode = "off"; paintTools(); onChange(); }, guideOff: () => setGuide(false),
      guideList: () => { drawer.showPlan(); if (narrow()) drawer.el.classList.toggle("is-sheet", !(drawer.isOpen && drawer.el.classList.contains("is-sheet"))); openDrawer(!narrow() || drawer.el.classList.contains("is-sheet")); },
      guideRun: () => onSimulate(), guideFlat: () => onFlat()
    })[name]?.();
  });

  /* ---------- A gaveta entrega a peça ---------- */
  function pickFromDrawer(item, e, { finger = false, placed = false } = {}) {
    if (!view3d) return;
    setTool("select");
    select(null);
    take({ type: "new", comp: { ...item.comp }, source: item.comp, touch: finger });
    if (placed) {
      if (narrow()) openDrawer(false, false);
      nearCenter();
      return;
    }
    pointer = { x: e.clientX, y: e.clientY };
    press = { fromDrawer: true, x: e.clientX, y: e.clientY };
  }
  // O lugar livre mais perto do meio da vista
  function nearCenter() {
    if (isWired(hand.comp)) return placeNew(store.board.hole("top_pos_1"), store.board.hole("top_pos_1"), true); // a bateria tem lugar próprio
    const r = view3d.canvas.getBoundingClientRect(), c = view3d.groundAt(r.left + r.width / 2, r.top + r.height / 2) || { x: 0, z: 0 }, turns = clampTurn(hand.comp, hand.turns);
    const near = [...store.board.holes].sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)), free = near.find((h) => store.propose(hand.comp, h.id, turns).ok) || near[0];
    placeNew(free, free, true);
  }
  function turnHand() {
    if (!hand || hand.type !== "new") return;
    const first = Object.values(hand.result?.pinHoles || {})[0];
    hand.turns = (hand.turns + 1) % 4;
    hand.key = "";
    if (hand.touch) { const hole = store.board.hole(first); if (hole) placeNew(hole, hole, true); else nearCenter(); } else aimHand();
  }

  /* ---------- Mouse e dedo ---------- */
  let press = null, finger = false, holdTimer = 0, dirty = false;
  const onCanvas = (e) => view3d && e.target === view3d.canvas;
  function lift(id, x, y, touch) {
    const comp = store.part(id), p = view3d.groundAt(x, y, comp && isWired(comp) ? -8.5 : 0);
    if (!comp || !p) return false;
    const pose = isWired(comp) && batteryPose(comp, store.board);
    take({ type: pose ? "body" : "move", id, comp, grab: p, origin: pose, touch });
    return true;
  }
  stage.addEventListener("pointerdown", (e) => {
    finger = e.pointerType === "touch";
    if (!e.target.closest?.(".spice-3d-view")) openBoards(false);
    if (!onCanvas(e)) return;
    closeValue(true);
    stage.focus({ preventScroll: true });
    endDrops();
    pointer = { x: e.clientX, y: e.clientY };
    press = { x: e.clientX, y: e.clientY, button: e.button, id: null };
    clearTimeout(holdTimer);
    if (finger) {
      if (!e.isPrimary) { press = null; return; }
      const id = hand ? null : pick(e.clientX, e.clientY, 12);
      if (id && id === selected && store.part(id)) { press.id = id; view3d.controls.enabled = false; }
      if (hand?.type === "new" && ghostHit(e.clientX, e.clientY)) { press.ghost = true; view3d.controls.enabled = false; }
      if (!hand) holdTimer = setTimeout(() => { if (press && !press.moved) { press = null; openMenu(e.clientX, e.clientY, id); } }, HOLD_MS);
      return;
    }
    if (e.button !== 0) return;
    if (tool === "jumper") {
      view3d.controls.enabled = !view3d.holeAt(e.clientX, e.clientY, PITCH * 0.71) && !hand;
      if (!hand) startWire(e.clientX, e.clientY);
      return;
    }
    if (hand || tool === "probe") return;
    press.id = pick(e.clientX, e.clientY);
    if (press.id) view3d.controls.enabled = false;
  }, true);
  const ghostHit = (x, y) => view3d.aim(x, y).intersectObject(ghost.group, true).length > 0;
  function startWire(x, y) {
    const hole = view3d.holeAt(x, y, PITCH * 0.71);
    if (!hole) return false;
    if (store.taken().has(hole.id)) { say("Este furo já está ocupado."); return false; }
    take({ type: "wire", from: hole.id, touch: finger });
    if (press) press.started = true;
    rings.show([{ hole, tone: "start" }], [store.board.connected(hole.id)]);
    return true;
  }

  function onMove(e) {
    if (!view3d || (finger && !e.isPrimary)) return;
    const went = press && Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (press && !press.moved && went > (finger ? 8 : 4)) {
      press.moved = true;
      lookAt(null);
      clearTimeout(holdTimer);
      if (press.id && !hand && store.part(press.id)) lift(press.id, press.x, press.y, finger);
      if (press.ghost) hand.grab = { x: 0, z: 0 };
    }
    if (!hand) return;
    if (finger && !(press?.moved && (press.id || press.ghost))) return;
    if (hand.suggest && !finger) { hand.start ||= { x: e.clientX, y: e.clientY }; if (Math.hypot(e.clientX - hand.start.x, e.clientY - hand.start.y) <= CLICK_PX) return; hand.suggest = null; }
    pointer = { x: e.clientX, y: e.clientY };
    dirty = true;
    view3d.render();
  }
  function onUp(e) {
    clearTimeout(holdTimer);
    if (!press || !view3d) return;
    const was = press, still = Math.hypot(e.clientX - was.x, e.clientY - was.y) <= CLICK_PX;
    press = null;
    view3d.controls.enabled = true;
    if (e.type === "pointercancel") { if (hand && hand.type !== "new") letGo(); return; }
    if (hand && dirty) { dirty = false; aimHand(); }
    if (was.ghost) { if (hand) hand.grab = null; return; }
    if (was.fromDrawer) {
      // Soltou em cima da placa: encaixa. Soltou no próprio cartão: era um clique, e a peça fica na mão
      if (!still && !commit(e.shiftKey) && hand && !onCanvas(e)) letGo();
      return;
    }
    if (was.button === 2) { if (still) { if (hand) letGo(); else openMenu(e.clientX, e.clientY, pick(e.clientX, e.clientY)); } return; }
    if (was.button !== 0) return;
    if (hand?.type === "wire") {
      if (was.started && still) return; // o primeiro clique só começa o fio
      if (still || was.started) { if (hand.result && !hand.result.ok && !hand.result.out) say(hand.result.text); else if (commit() && tool === "jumper") paintTools(); }
      return;
    }
    // Um clique em uma alça, sem arrastar, não muda nada: a alça fica acima do furo, e o ponteiro aponta para outro
    if (hand && hand.type !== "new") { if (still) letGo(); else commit(); return; }
    if (hand) { if (still && !finger && onCanvas(e)) commit(e.shiftKey); return; }
    if (finger) return; // o toque simples chega por point()
    if (still && !hand && onCanvas(e)) { const link = hoverLink(e.clientX, e.clientY); if (link) { linkTip.hidden = true; guideTask(link.wrong ? "wrong" : "link", link.key); return; } }
    if (tool === "probe") { if (still && onCanvas(e)) { aimed = aimAt(e.clientX, e.clientY); toggleCurve(modeOf(e)); } return; }
    if (still && tool === "select" && !(was.id && pushButton(was.id))) select(was.id || null);
  }
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  stage.addEventListener("contextmenu", (e) => { if (!e.target.closest?.("input")) e.preventDefault(); });

  /* A cena pergunta o que acende sob o ponteiro. Com o mouse, é a cada quadro; com o dedo, a cada toque */
  function point(x, y) {
    if (x === null) { hover(null); lookAt(null); lightLink(null); linkTip.hidden = true; return undefined; }
    if (finger) return tap(x, y);
    if (hand) return hand.type === "wire" && !hand.result ? undefined : null;
    if (!hand && hoverLink(x, y)) { hover(null); lookAt(null); view3d.canvas.style.cursor = "pointer"; return null; }
    if (view3d.canvas.style.cursor === "pointer") canvasCursor();
    const target = aimAt(x, y), id = target?.id || null;
    lookAt(target);
    if (tool === "jumper") return undefined;
    hover(id);
    return id ? null : undefined;
  }
  // A peça ou o furo sob um ponto da tela
  function aimAt(x, y, near) {
    const id = pick(x, y, near), hole = !id && view3d.holeAt(x, y, near ? PITCH * 0.71 : undefined);
    return id ? { id } : hole ? { hole: hole.id } : null; // um jumper também é um id, mas não tem o que medir
  }
  const modeOf = (e) => (e.ctrlKey || e.metaKey ? "p" : e.shiftKey ? "i" : "v");
  function onModifier(e) {
    const next = modeOf(e);
    if (next === keys) return;
    keys = next;
    if (tool === "probe" && aimed) showAim();
  }
  window.addEventListener("keydown", onModifier);
  window.addEventListener("keyup", onModifier);

  function tap(x, y) {
    if (hand?.type === "new") {
      const hole = view3d.holeAt(x, y, PITCH * 0.71);
      if (hole) placeNew(hole, hole, true);
      return null;
    }
    if (tool === "jumper") {
      if (!hand) { startWire(x, y); paintTools(); return null; }
      const guided = hand.guided;
      if (guided && !view3d.holeAt(x, y, PITCH * 0.71)) return null;
      pointer = { x, y };
      hand.key = "";
      hand.grab = hand.suggest = null;
      aimHand();
      if (guided) { paintTools(); return null; } // confirma no botão Encaixar
      if (hand.result?.ok) commit(); else if (hand.result) say(hand.result.text);
      paintTools();
      return null;
    }
    const link = hoverLink(x, y);
    if (link) { linkTip.hidden = true; guideTask(link.wrong ? "wrong" : "link", link.key); return null; }
    const target = aimAt(x, y, 12), id = target?.id || pick(x, y, 12);
    lookAt(target, 0);
    if (tool === "probe") return id ? null : undefined;
    if (id && pushButton(id)) return null;
    select(id);
    return id ? null : undefined;
  }

  function onKey(e) {
    if (!host.isConnected || host.offsetParent === null || e.altKey) return;
    const active = document.activeElement;
    if (active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable)) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, use = (run) => { e.preventDefault(); run(); };
    if (k === "enter" && hand?.guided && e.target.closest?.(".spice-3d-stage") && !e.target.closest("button")) return use(() => commit());
    if (k === "escape") {
      if (!boards.classList.contains("hidden")) return openBoards(false);
      if (hand) return letGo();
      if (tool !== "select") return setTool("select");
      if (selected) return select(null);
      if (document.getElementById("spice-studio-shell")?.classList.contains("is-spice-fullscreen")) q("[data-full]")?.click();
      return;
    }
    if (ctrl && k === "z") return use(() => { letGo(); if (e.shiftKey) store.redo(); else store.undo(); });
    if (ctrl && k === "y") return use(() => { letGo(); store.redo(); });
    if (ctrl && k === "c") return selected && use(copyPart);
    if (ctrl && k === "v") return copied && use(paste);
    if (ctrl) return;
    if (k === "w") return use(() => setTool(tool === "jumper" ? "select" : "jumper"));
    if (k === "p") return use(() => setTool(tool === "probe" ? "select" : "probe"));
    if (k === "r") return use(() => { if (hand) turnHand(); else if (selected) rotate(selected); });
    if (k === " " && selected && !e.target.closest?.("button") && live() && store.part(selected)?.kind === "sw_man") return use(() => pushButton(selected));
    if ((k === "delete" || k === "backspace") && selected) return use(() => remove(selected));
  }
  window.addEventListener("keydown", onKey);

  /* ---------- Ações ---------- */
  let copied = null;
  function copyPart() { const c = store.part(selected); if (c) { const { id, pinHoles, at, slot, ...rest } = c; copied = rest; toast("Peça copiada.", "info"); } }
  function paste() {
    if (!copied || !view3d) return;
    setTool("select");
    take({ type: "new", comp: { ...copied }, touch: finger });
    if (finger || !pointer) nearCenter(); else aimHand();
  }
  // Para que lado da placa a peça aponta: do primeiro terminal ao último
  function headingOf(comp) {
    const ts = packageOf(comp).terminals, a = store.board.hole(comp.pinHoles?.[ts[0]]), b = store.board.hole(comp.pinHoles?.[ts.at(-1)]);
    return a && b && a !== b ? Math.atan2(a.z - b.z, b.x - a.x) : null;
  }
  function rotate(id) {
    const was = headingOf(store.part(id)), r = store.rotate(id);
    if (!r.ok) return say(store.part(id) && isWired(store.part(id)) ? r.text : "Não cabe girada aqui.");
    const comp = store.part(id), now = headingOf(comp);
    if (was === null || now === null) return;
    // Gira rígida em volta do primeiro terminal, do lado em que estava até o de agora, pelo caminho mais curto
    const turn = Math.atan2(Math.sin(was - now), Math.cos(was - now)), { x, z } = store.board.hole(comp.pinHoles[packageOf(comp).terminals[0]]);
    loosen(id, 180, (group, t) => { const a = turn * (1 - t) ** 3, c = Math.cos(a), k = Math.sin(a); group.rotation.y = a; group.position.set(x - x * c - z * k, 0, z + x * k - z * c); });
  }
  function remove(id) { fadeOut(id); select(null); store.remove(id); }

  // Pôr no gráfico, ou tirar dele, a curva de uma peça ou de um furo
  const CURVES = { v: ["Tensão", '<path d="M2 12h4l3-7 4 14 3-7h6"/>'], i: ["Corrente", '<path d="M3 12h16M14 7l5 5-5 5"/>'] };
  function curveAction(target, mode, hole = null) {
    const found = target && probe?.ready() && probe.describe(target, mode);
    return !!found && !found.reason && [`curve-${mode}`, found.on ? `Tirar do gráfico: ${found.label}` : `${CURVES[mode][0]} no gráfico: ${found.label}`, CURVES[mode][1], () => { probe.toggle(found); pinCurve(target.comp, hole, mode); }];
  }
  // O ponto do esquema equivalente que é o mesmo nó do furo
  function nodeOf(holeId) {
    const { data, pinNets, holeNets } = gen?.data ? gen : generate(), net = holeNets[holeId];
    for (const c of net ? data.components : []) for (const p of window.SpiceSymbols.getPinsWorld(c)) if (pinNets[`${c.id}:${p.index}`] === net) return { wire: { points: [[p.x, p.y]] } };
    return null;
  }

  // O valor no menu: clicar abre o campo; girar a roda anda na série E12 (com Shift, uma década por vez), e tudo é um desfazer só
  function valueAction({ id, kind }) {
    const field = fieldOf(store.part(id)), read = () => window.SpiceUtils.parseSpiceNumber(String(store.part(id).value)), rolls = UNITS[kind] && kind !== "vsource" && read() > 0;
    if (!rolls) return ["edit", `${field === "value" ? "Valor" : "Modelo"}: ${store.part(id)[field] || ""}`, icons.edit, () => editValue(id)];
    const run = `roda ${id} ${Date.now()}`, label = () => `Valor: ${shownValue(read(), kind)} · role para mudar`;
    return ["edit", label(), { html: `${svg(icons.edit)}<span class="spice-radial-badge">${shortValue(read())}</span>` }, () => editValue(id), false, false, (step, e) => {
      const next = nextValue(kind, packageOf(store.part(id)).id, read(), step, e.shiftKey);
      if (next === null) return null;
      const r = store.setProps(id, { value: spiceValue(next) }, run);
      if (!r.ok) { say(r.text); return null; }
      return { label: label(), badge: shortValue(next) };
    }];
  }
  const icons = window.SpiceSchematicHtml?.COMP_ICONS || {};
  function openMenu(x, y, id = null) {
    if (!view3d) return;
    if (id) select(id);
    const comp = id && store.part(id), j = id && store.jumper(id);
    window.SpiceRadial.open("spice-3d-menu", x, y, ({ menu, close, show }) => {
      const color = (item, pickColor) => window.SpiceRadial.colorAction(item.color, () => window.SpiceRadial.colorPage(menu, { current: item.color, close, back: () => show(list()), pick: (c) => { close(); pickColor(window.SpiceRadial.colorHex(c) || c); } }));
      const list = () => {
        if (comp) return [
          comp.kind !== "sw_man" && valueAction(comp),
          ["rename", `Nome: ${id}`, icons.rename, () => editValue(id, "id")],
          comp.kind === "sw_man" && ["switch", comp.closed ? "Soltar o botão" : "Apertar o botão", '<path d="M12 3v10M8 9l4 4 4-4M5 19h14"/>', () => store.setProps(id, { closed: !comp.closed })],
          Object.keys(comp.pinHoles).length === 2 && curveAction({ comp }, "v"), curveAction({ comp }, "i"),
          comp.kind === "led" && color(comp, (c) => store.setProps(id, { color: c })),
          !isWired(comp) && ["rotate", "Girar (R)", icons.rotate, () => rotate(id)],
          store.canFlip(id) && ["flip", "Inverter os terminais", icons.flip, () => { const r = store.flip(id); if (!r.ok) say(r.text); }],
          ["copy", "Copiar (Ctrl+C)", icons.copy, copyPart],
          ["delete", "Excluir (Delete)", icons.delete, () => remove(id)]
        ].filter(Boolean);
        if (j) {
          const flat = forms.get(id) === "flat";
          return [color(j, (c) => store.setJumper(id, { color: c })), ["form", flat ? "Fazer um arco" : "Deixar rente à placa", flat ? ICONS.jumper : '<path d="M5 8v8h14V8"/>', () => store.setJumper(id, { variant: flat ? "arch" : "flat" })], ["delete", "Excluir (Delete)", icons.delete, () => remove(id)]];
        }
        const hole = view3d.holeAt(x, y, PITCH * 0.71), free = hole && !store.taken().has(hole.id);
        return [
          ["parts", "Peças", ICONS.parts, () => openDrawer(true)],
          ["jumper", free ? "Jumper daqui" : "Jumper", ICONS.jumper, () => { setTool("jumper"); if (free) { take({ type: "wire", from: hole.id, touch: finger }); rings.show([{ hole, tone: "start" }]); } }],
          hole && curveAction(nodeOf(hole.id), "v", hole),
          copied && ["paste", "Colar (Ctrl+V)", icons.copy, () => { pointer = { x, y }; paste(); }],
          onAnalysis && ["sim", `Simulação: ${ANALYSIS_NAMES[store.scene.sim?.analysisType] || "Tempo real"}`, icons.sim, () => onAnalysis({ id: "SIM", ...window.SpiceSymbols.SYMBOLS.sim_control.defaults, analysisType: "live", ...store.scene.sim }, (fields) => store.setSim(fields))],
          ["fit", "Enquadrar", ICONS.fit, () => bench.view("enquadrar")]
        ].filter(Boolean);
      };
      return list();
    });
  }

  /* ---------- Valor ---------- */
  let input = null;
  const fieldOf = (comp) => (["resistor", "capacitor", "inductor", "vsource"].includes(comp.kind) ? "value" : comp.kind === "opamp_ideal" ? "subckt" : "model");
  function editValue(id, field = null) {
    closeValue(false);
    const comp = store.part(id), box = new THREE.Box3().setFromObject(objects.get(id)), at = view3d.toScreen((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
    if (!at) return;
    field ||= fieldOf(comp);
    const el = document.createElement("input");
    input = { el, id, field };
    el.className = "spice-3d-value";
    el.value = comp[field] || "";
    el.setAttribute("aria-label", `${field === "id" ? "Nome" : field === "value" ? "Valor" : "Modelo"} de ${id}`);
    el.autocomplete = "off";
    el.spellcheck = false;
    el.style.left = `${Math.min(stage.clientWidth - 60, Math.max(60, at.x))}px`;
    el.style.top = `${Math.max(24, at.y - 26)}px`;
    el.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") closeValue(true, true); else if (e.key === "Escape") closeValue(false); });
    el.addEventListener("blur", () => setTimeout(() => { if (input?.el === el) closeValue(true); }));
    ui.append(el);
    el.focus();
    el.select();
  }
  // stay: com um valor que não serve, o campo fica aberto
  function closeValue(save, stay = false) {
    if (!input) return;
    const { el, id, field } = input, comp = store.part(id), text = el.value.trim().replace(/(\d),(\d)/, "$1.$2");
    let problem = "";
    if (save && comp && field === "id" && text !== id) {
      // A letra do começo diz ao SPICE que peça é
      if (!/^[a-z]\w{0,15}$/i.test(text) || text[0].toUpperCase() !== id[0].toUpperCase()) problem = `O nome começa com ${id[0]} e só tem letras e números, como ${id[0]}7.`;
      else if ([...store.scene.components, ...store.scene.jumpers].some((c) => c.id !== id && c.id.toUpperCase() === text.toUpperCase())) problem = `Já existe ${text}.`;
      else { tip(null); input = null; el.remove(); selected = text; store.rename(new Map([[id, text]])); stage.focus({ preventScroll: true }); return; }
    } else if (save && comp && text !== String(comp[field] || "")) {
      const number = field === "value" && comp.kind !== "vsource" ? window.SpiceUtils.parseSpiceNumber(text) : 1;
      if (!text || /[\r\n]/.test(text) || !(number > 0)) problem = "Valor inválido. Exemplos: 470, 4.7k, 100n.";
      else { const r = store.setProps(id, { [field]: text }); if (!r.ok) problem = r.text; }
    }
    if (!problem) tip(null);
    if (problem) {
      el.setAttribute("aria-invalid", "true");
      say(problem);
      if (stay) return;
    }
    input = null;
    el.remove();
    stage.focus({ preventScroll: true });
  }

  /* ---------- Alças dos terminais ---------- */
  function painted() {
    if (!view3d) return;
    links.place(view3d.toScreen, linkEnds);
    paintReadings();
    const comp = !hand && selected && store.part(selected), j = !hand && selected && store.jumper(selected), list = [];
    if (comp && hasSoftLegs(comp) && !dropping.has(selected)) for (const t of packageOf(comp).terminals) list.push({ hole: store.board.hole(comp.pinHoles[t]), letter: letterOf(comp, t), name: t, label: `Levar o terminal ${letterOf(comp, t) || t} de ${comp.id} a outro furo` });
    if (j) for (const end of ["from", "to"]) list.push({ hole: store.board.hole(j[end]), letter: "", name: end, label: `Levar uma ponta de ${j.id} a outro furo` });
    const spots = list.filter((h) => h.hole).map((h) => ({ ...h, at: view3d.toScreen(h.hole.x, 0, h.hole.z) })).filter((h) => h.at);
    // Vistos de longe, os furos ficam juntos e as alças cobririam a peça inteira
    const small = spots.some((p, i) => spots.slice(i + 1).some((o) => Math.hypot(o.at.x - p.at.x, o.at.y - p.at.y) < 14));
    const shown = small ? [] : spots.map((h) => ({ ...h, x: h.at.x, y: h.at.y - 14 }));
    for (let i = 0; i < shown.length; i++) for (let k = i + 1; k < shown.length; k++) {
      const p = shown[i], o = shown[k], dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < 22) { const s = (22 - d) / 2 / d; p.x -= dx * s; p.y -= dy * s; o.x += dx * s; o.y += dy * s; }
    }
    while (handles.children.length > shown.length) handles.lastElementChild.remove();
    shown.forEach((h, i) => {
      let el = handles.children[i];
      if (!el) { el = document.createElement("button"); el.type = "button"; el.className = "spice-3d-handle"; el.innerHTML = "<i></i>"; handles.append(el); }
      el.style.transform = `translate(${h.x.toFixed(1)}px, ${h.y.toFixed(1)}px)`;
      el.dataset.name = h.name;
      if (el.firstElementChild.textContent !== h.letter) el.firstElementChild.textContent = h.letter;
      if (el.getAttribute("aria-label") !== h.label) { el.setAttribute("aria-label", h.label); el.title = h.label; }
    });
  }
  // As alças ficam por cima da cena: o menu e o zoom precisam funcionar também sobre elas
  handles.addEventListener("contextmenu", (e) => { if (selected) openMenu(e.clientX, e.clientY, selected); });
  handles.addEventListener("wheel", (e) => { e.preventDefault(); view3d?.canvas.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false });
  handles.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".spice-3d-handle");
    if (!el || e.button !== 0 || !selected) return;
    e.preventDefault();
    e.stopPropagation();
    finger = e.pointerType === "touch";
    pointer = { x: e.clientX, y: e.clientY };
    const comp = store.part(selected), id = selected, name = el.dataset.name;
    el.releasePointerCapture?.(e.pointerId);
    press = { x: e.clientX, y: e.clientY, button: 0, id, moved: true };
    take(comp ? { type: "leg", id, comp, terminal: name, touch: finger } : { type: "end", id, end: name, touch: finger });
    if (finger) hand.grab = { x: 0, z: 0 };
  });

  /* ---------- Quadros ---------- */
  function tick(now) {
    if (dirty) { dirty = false; aimHand(); }
    let more = false;
    for (const l of leaving) {
      l.begin ??= now;
      const t = Math.min(1, (now - l.begin) / 130);
      for (const m of l.mats) m.opacity = m.userData.full * (1 - t);
      l.group.scale.setScalar(1 - 0.08 * t);
      if (t < 1) more = true; else { view3d.scene.remove(l.group); l.mats.forEach((m) => m.dispose()); leaving.delete(l); more = true; }
    }
    if (!dropping.size) return more;
    let falling = false;
    for (const d of dropping.values()) {
      d.begin ??= now;
      const t = Math.min(1, (now - d.begin) / d.ms);
      d.step(d.group, t);
      if (t < 1) falling = true;
    }
    if (!falling) endDrops();
    return more || falling;
  }
  // Uma cena nova: na abertura, ou depois de a placa de vídeo falhar
  function fill(scene3) {
    view3d = scene3;
    view3d.scene.add(hoverLine.group, pickLine.group, hotLine.group, rings.group, ghost.group, glow.group);
    dropping.clear();
    leaving.clear();
    sync({ all: true });
    fitUi();
  }
  function fitUi() {
    for (const line of [hoverLine, pickLine, hotLine]) line.resize(stage.clientWidth || 1, stage.clientHeight || 1);
    makeRoom();
    paintTools();
    paintMini();
  }
  const watcher = new ResizeObserver(fitUi);
  watcher.observe(stage);
  const theme = new MutationObserver(() => { const on = document.documentElement.classList.contains("dark"); glow.setDark(on); bench.setDark(on); });
  glow.setDark(dark);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  stage.tabIndex = -1;
  openDrawer(drawerOpen && !narrow(), false);
  bench.ready.then(() => paintTools());

  /** A netlist e os avisos do que está montado. */
  const generate = (options) => (gen = generateFrom3D(store.scene, options));

  return {
    bench, store, stage, generate,
    area: stage,
    getScene: () => ({ ...JSON.parse(JSON.stringify(store.scene)), guide: guideMode || undefined, guideSeen: guideSeen || undefined }),
    setScene(next) { letGo(); setTool("select"); selected = hovered = null; pinCache.clear(); guideMode = next?.guide || null; guideSeen = next?.guideSeen || ""; review = null; emptyPlan = false; fresh.clear(); pinned.clear(); warned.clear(); readPlan(); store.load(next); bench.view("perspectiva"); },
    /** A vista entra por cima da outra; a câmera não se mexe. */
    appear() { if (!reduced()) stage.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }); emptyPlan = false; readPlan(); updateGuide(); fitUi(); },
    /** O esquema 2D equivalente, para as pontas de prova e o tempo real. */
    getData: () => (gen || generate()).data,
    /** Mostra na placa os avisos de montagem: a pessoa mandou simular. */
    showWarnings: () => paintWarnings(true),
    focusPart,
    openMenu: (x, y) => openMenu(x, y, pick(x, y)),
    isEmptyAt: (x, y) => !pick(x, y),
    // Peças e fios para os comandos de voz (o contrato está em js/modulos/_modelo/LEIA-ME.md)
    elementos: {
      list: () => [...store.scene.components, ...store.scene.jumpers].map(({ id }) => ({ id, label: store.jumper(id) ? "Jumper" : id })),
      at: (_, x, y) => pick(x, y),
      box(id) {
        const object = objects.get(id);
        if (!object || !view3d) return null;
        const b = new THREE.Box3().setFromObject(object), r = stage.getBoundingClientRect(), points = [];
        for (let i = 0; i < 8; i++) points.push(view3d.toScreen(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
        if (points.some((p) => !p)) return null;
        const x = points.map((p) => p.x), y = points.map((p) => p.y), left = Math.min(...x), top = Math.min(...y);
        return new DOMRect(r.left + left, r.top + top, Math.max(...x) - left, Math.max(...y) - top);
      },
      selected: () => selected,
      select(id) { if (!objects.has(id)) return false; setTool("select"); select(id); stage.focus({ preventScroll: true }); return true; }
    },
    // O resto do que o Studio pede a quem desenha o circuito. Os valores escritos no esquema não se aplicam aqui
    setSimControl: (_, props) => store.setSim(props),
    useLive: () => store.setSim({ analysisType: "live" }),
    setLamps, setReadings,
    setLiveValues() {}, setDisplays() {}, setArduino: () => false, refreshPalette() {},
    dispose() {
      clearTimeout(tipTimer);
      clearTimeout(holdTimer);
      clearTimeout(aimTimer);
      clearTimeout(layoutTimer);
      clearTimeout(changedTimer);
      window.removeEventListener("keydown", onModifier);
      window.removeEventListener("keyup", onModifier);
      watcher.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      document.getElementById("spice-3d-menu")?.remove();
      for (const x of [hoverLine, pickLine, hotLine, rings, ghost, glow, pressedLook, drawer]) x.dispose();
      view3d = null;
      bench.dispose();
    }
  };
}
