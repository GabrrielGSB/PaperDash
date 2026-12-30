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
import { generateFrom3D } from "./spice-netlist-3d.js";
import { createOutline, createRings, createGhost } from "./spice-3d-marks.js";
import { createDrawer } from "./spice-3d-drawer.js";
import { lightMaterial } from "./spice-3d-batch.js";
import { drawingOf, jumperForms, jumperColor, batteryPose, batterySpot, batteryWire, freeSlot } from "./spice-3d-layout.js";

const DROP_MS = 160, TIP_MS = 150, HOLD_MS = 500, CLICK_PX = 6;
const ICONS = {
  parts: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.500 13.500v6M13.500 16.500h6"/>',
  select: '<path d="M6 3l12 9-5.500 1L9 19z"/>',
  jumper: '<path d="M5 19v-6a7 7 0 0 1 14 0v6M5 19h.01M19 19h.01"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
  redo: '<g transform="matrix(-1 0 0 1 24 0)"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></g>',
  persp: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500"/>',
  top: '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 12h6M12 9v6"/>',
  board: '<path d="M3 6h18v12H3zM3 12h18M7 9h.01M12 9h.01M17 9h.01M7 15h.01M12 15h.01M17 15h.01"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>'
};
const svg = (body) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const button = (act, label, icon, more = "") => `<button type="button" data-act="${act}" class="nav-icon-3d header-action-3d spice-top-btn is-small" title="${label}" aria-label="${label.replace(/ \(.*\)$/, "")}" ${more}>${svg(ICONS[icon])}</button>`;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// A letra de cada terminal, só onde a ordem importa
const letterOf = (comp, terminal) => (/^[AKCBE+]$/.test(terminal) ? terminal : terminal === "-" ? "−" : packageOf(comp)?.id === "electrolytic_radial" ? (terminal === "1" ? "+" : "−") : "");

/**
 * createEditor(host, { scene, dark, corner, drawer, probe, onChange, onDrawer, toast })
 * scene: a bancada guardada no circuito, ou null. corner: o HTML dos botões do canto. drawer: a gaveta começa aberta?
 * probe: as curvas do que foi simulado: { ready(), describe(alvo, "v" | "i"), toggle(curva) }.
 * onChange(): o circuito mudou. onDrawer(aberta): para lembrar. toast(texto, tom): avisos.
 */
export function createEditor(host, { scene = null, dark = false, corner = "", drawer: drawerOpen = true, probe = null, onChange = () => {}, onDrawer = () => {}, toast = () => {} } = {}) {
  /* ---------- Peças desenhadas ---------- */
  const pinCache = new Map();
  const pinsOf = (comp) => {
    const key = `${comp.kind}|${packageOf(comp)?.id}|${comp.kind === "capacitor" || comp.kind === "inductor" ? comp.value : ""}`;
    if (!pinCache.has(key)) pinCache.set(key, createComponent3D(drawingOf({ ...comp, span: undefined, legs: undefined })).userData.pins);
    return pinCache.get(key);
  };
  let view3d = null; // a cena por dentro, quando está aberta
  let gen = null; // o circuito equivalente, refeito só quando algo muda
  const store = createSceneStore(scene, { pinsOf, onChange: (what) => { gen = null; sync(what); onChange(); } });
  const objects = new Map(); // id → o desenho, no lugar; não está na cena: serve para achar o que está sob o mouse
  let forms = new Map();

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
    return fit.ok ? seat(createComponent3D({ ...drawingOf(comp), ...fit.build }), fit) : null;
  }
  // A forma de fábrica com o primeiro terminal em um ponto: é o fantasma do que não cabe
  function drawLoose(comp, at, turns) {
    if (isWired(comp)) return drawBattery({ ...comp, at: comp.at });
    const pins = pinsOf(comp), first = pins.find((p) => p.name === packageOf(comp).terminals[0]), turn = turns * (Math.PI / 2), off = toBoard(first, { x: 0, z: 0, turn });
    return seat(createComponent3D(drawingOf(comp)), { x: at.x - off.x, z: at.z - off.z, turn });
  }
  const drawJumper = (j, variant) => {
    const from = store.board.hole(j.from), to = j.at || store.board.hole(j.to);
    return from && to ? createJumper3D({ from, to, color: j.color || "#eab308", variant }) : null;
  };

  /* ---------- Da lista para a cena ---------- */
  const dropping = new Map(); // id → { group, begin }: peças que ainda estão descendo
  let lifted = null; // a peça que está sendo arrastada: some da placa enquanto o fantasma a representa
  function put(id) {
    const comp = store.part(id), j = store.jumper(id), object = comp ? drawPart(comp) : j ? drawJumper(j, forms.get(id)) : null;
    if (object) { object.updateMatrixWorld(true); object.userData.sceneId = id; objects.set(id, object); } else objects.delete(id);
    if (!view3d) return;
    if (object && id !== lifted && !dropping.has(id)) view3d.batch.set(id, object); else view3d.batch.remove(id);
  }
  function sync({ parts = [], all = false }) {
    const before = forms;
    forms = jumperForms(store.scene, store.board);
    if (all) {
      const live = new Set([...store.scene.components, ...store.scene.jumpers].map((x) => x.id));
      endDrops();
      if (view3d && (view3d.model.kind !== store.board.kind || view3d.model.splitRails !== store.board.splitRails)) view3d.setBoard({ kind: store.board.kind, splitRails: store.board.splitRails });
      for (const id of [...objects.keys()]) if (!live.has(id)) { objects.delete(id); view3d?.batch.remove(id); }
      parts = [...live];
    } else parts = [...new Set([...parts, ...store.scene.jumpers.filter((j) => before.get(j.id) !== forms.get(j.id)).map((j) => j.id)])];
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
    paintTools();
    view3d.render();
  }
  function drop(id) {
    const object = objects.get(id);
    if (!view3d || !object || reduced()) return;
    const group = new THREE.Group();
    group.add(object.clone());
    group.traverse((m) => { if (m.isMesh) m.material = lightMaterial(m.material); });
    dropping.set(id, { group, begin: null });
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
    outline();
  }

  /* ---------- Marcas ---------- */
  const hoverLine = createOutline(48, 0x818cf8, 1.5), pickLine = createOutline(50, 0x6366f1, 2.5), rings = createRings(), ghost = createGhost();
  let hovered = null, selected = null;
  let outlined = ["", ""];
  function outline() {
    if (!view3d) return;
    const show = (line, id) => { const o = id && id !== lifted && !dropping.has(id) ? objects.get(id) : null; if (o) line.show([o]); else line.clear(); };
    show(hoverLine, hovered !== selected ? hovered : null);
    show(pickLine, selected);
  }
  const hover = (id) => { if (hovered === id) return; hovered = id; if (hovered !== selected) outline(); canvasCursor(); view3d?.render(); };
  const select = (id) => { if (selected === id) return; selected = id; closeValue(false); outline(); paintTools(); view3d?.render(); };
  const canvasCursor = () => { if (view3d) view3d.canvas.style.cursor = hand ? "grabbing" : tool === "jumper" ? "crosshair" : hovered ? "grab" : ""; };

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
    if (back && objects.has(back)) { view3d?.batch.set(back, objects.get(back)); view3d?.batch.flush(); }
    drawer.held(null);
    outline();
    paintTools();
    canvasCursor();
    if (view3d) view3d.controls.enabled = true;
    view3d?.render();
  }

  // Confere o lugar de agora e refaz o fantasma, só se mudou alguma coisa
  function aimHand() {
    if (!hand || !view3d || !pointer) return;
    const p = view3d.groundAt(pointer.x, pointer.y - (hand.touch && hand.grab ? 48 : 0), hand.type === "body" ? -8.5 : 0);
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
    const hole = store.board.nearest(p.x, p.z, PITCH), key = hole ? hole.id : `x${p.x.toFixed(1)},${p.z.toFixed(1)}`;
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
      return { result: { ...result, warn: result.joined ? "Estes furos já são ligados pela placa." : "" }, object: hole?.id === fixed ? null : drawJumper({ ...mine, at: hole || p }, form), from: fixed, hole };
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
    if (from !== undefined) rings.show([{ hole: store.board.hole(from), tone: "start" }, ...(hole && hole.id !== from ? [{ hole, tone: result.ok ? "ok" : "bad" }] : [])], hole ? [store.board.connected(hole.id)] : []);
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
      const from = hand.from;
      letGo();
      store.addJumper(from, result.to);
      return true;
    }
    letGo();
    let done = result, moved = id;
    if (type === "new") {
      done = store.add(comp, Object.values(result.pinHoles)[0], clampTurn(comp, turns));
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
  const drawer = createDrawer({ onPick: pickFromDrawer, onClose: () => openDrawer(false) });
  const ui = document.createElement("div");
  ui.className = "spice-3d-ui";
  ui.innerHTML = `
    <div class="spice-3d-panel spice-3d-bar spice-3d-tools" role="toolbar" aria-label="Ferramentas da bancada">
      <span data-group="hand" hidden><button type="button" data-act="cancel" class="spice-btn">Cancelar</button><button type="button" data-act="turn" class="spice-btn">Girar</button><button type="button" data-act="commit" class="spice-btn spice-btn-primary">Encaixar</button></span>
      <span data-group="tools">${button("parts", "Peças", "parts", 'aria-pressed="false"')}<hr>${button("select", "Selecionar", "select", 'aria-pressed="true"')}${button("jumper", "Jumper (W)", "jumper", 'aria-pressed="false"')}<hr>${button("undo", "Desfazer (Ctrl+Z)", "undo")}${button("redo", "Refazer (Ctrl+Y)", "redo")}${button("more", "Opções da peça", "more", "hidden")}</span>
    </div>
    <div class="spice-3d-panel spice-3d-bar spice-3d-view" role="toolbar" aria-label="Vista da bancada">
      ${button("perspectiva", "Perspectiva", "persp")}${button("topo", "Vista de cima", "top")}${button("enquadrar", "Enquadrar", "fit")}${button("board", "Placa", "board", 'aria-haspopup="menu" aria-expanded="false"')}
      <div class="spice-dropdown-menu spice-3d-boards hidden" role="menu"></div>
    </div>
    <div class="spice-3d-corner">${corner}</div>
    <div class="spice-3d-hint" role="status" hidden></div>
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
  // Um recado que não segue o ponteiro e some sozinho
  function say(text) { tip(text); tipTimer = setTimeout(() => tip(null), 2200); }

  function paintTools() {
    const press = (name, on) => { act(name).dataset.active = on; act(name).setAttribute("aria-pressed", String(on)); };
    const touching = !!hand?.touch && hand.type === "new", empty = !store.scene.components.length && !store.scene.jumpers.length;
    q('[data-group="hand"]').hidden = !touching;
    q('[data-group="tools"]').hidden = touching;
    act("commit").disabled = !hand?.result?.ok;
    press("parts", drawer.isOpen);
    press("select", tool === "select");
    press("jumper", tool === "jumper");
    act("undo").disabled = !store.canUndo;
    act("redo").disabled = !store.canRedo;
    act("more").hidden = !selected || !coarse();
    act("parts").classList.toggle("is-named", empty && narrow());
    const hint = touching ? "Toque no furo onde a peça vai" : tool === "jumper" && coarse() ? (hand ? "Toque no segundo furo" : "Toque no primeiro furo") : empty && !hand && !(narrow() && drawer.isOpen) ? (narrow() ? "Toque em Peças para começar" : "Arraste uma peça para a placa") : "";
    hintEl.hidden = !hint;
    hintEl.classList.toggle("is-top", touching || tool === "jumper");
    if (hint) hintEl.textContent = hint;
  }
  function setTool(next) { if (hand) letGo(); tool = next; if (next === "jumper") select(null); canvasCursor(); paintTools(); }
  function openDrawer(on, remember = true) {
    drawer.open(on);
    makeRoom();
    if (remember && !narrow()) onDrawer(on);
    paintTools();
  }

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
      parts: () => openDrawer(!drawer.isOpen), select: () => setTool("select"), jumper: () => setTool(tool === "jumper" ? "select" : "jumper"),
      undo: () => { letGo(); store.undo(); }, redo: () => { letGo(); store.redo(); },
      more: () => { const r = act("more").getBoundingClientRect(); openMenu(r.left + r.width / 2, r.top - 120, selected); },
      board: () => openBoards(boards.classList.contains("hidden")),
      perspectiva: () => bench.view("perspectiva"), topo: () => bench.view("topo"), enquadrar: () => bench.view("enquadrar"),
      cancel: letGo, turn: turnHand, commit: () => commit()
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
    if (hand) return;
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
      clearTimeout(holdTimer);
      if (press.id && !hand && store.part(press.id)) lift(press.id, press.x, press.y, finger);
      if (press.ghost) hand.grab = { x: 0, z: 0 };
    }
    if (!hand) return;
    if (finger && !(press?.moved && (press.id || press.ghost))) return;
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
    if (hand && hand.type !== "new") { commit(); return; }
    if (hand) { if (still && !finger && onCanvas(e)) commit(e.shiftKey); return; }
    if (finger) return; // o toque simples chega por point()
    if (still && tool === "select") select(was.id || null);
  }
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  stage.addEventListener("contextmenu", (e) => { if (!e.target.closest?.("input")) e.preventDefault(); });

  /* A cena pergunta o que acende sob o ponteiro. Com o mouse, é a cada quadro; com o dedo, a cada toque */
  function point(x, y) {
    if (x === null) { hover(null); return undefined; }
    if (finger) return tap(x, y);
    if (hand) return hand.type === "wire" && !hand.result ? undefined : null;
    if (tool === "jumper") return undefined;
    const id = pick(x, y);
    hover(id);
    return id ? null : undefined;
  }
  function tap(x, y) {
    if (hand?.type === "new") {
      const hole = view3d.holeAt(x, y, PITCH * 0.71);
      if (hole) placeNew(hole, hole, true);
      return null;
    }
    if (tool === "jumper") {
      if (!hand) { startWire(x, y); paintTools(); return null; }
      pointer = { x, y };
      hand.key = "";
      hand.grab = null;
      aimHand();
      if (hand.result?.ok) commit(); else if (hand.result) say(hand.result.text);
      paintTools();
      return null;
    }
    const id = pick(x, y, 12);
    select(id);
    return id ? null : undefined;
  }

  function onKey(e) {
    if (!host.isConnected || host.offsetParent === null || e.altKey) return;
    const active = document.activeElement;
    if (active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable)) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, use = (run) => { e.preventDefault(); run(); };
    if (k === "escape") {
      if (!boards.classList.contains("hidden")) return openBoards(false);
      if (hand) return letGo();
      if (tool === "jumper") return setTool("select");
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
    if (k === "r") return use(() => { if (hand) turnHand(); else if (selected) rotate(selected); });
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
  function rotate(id) { const r = store.rotate(id); if (!r.ok) say(store.part(id) && isWired(store.part(id)) ? r.text : "Não cabe girada aqui."); }
  function remove(id) { select(null); store.remove(id); }

  // Pôr no gráfico, ou tirar dele, a curva de uma peça ou de um furo
  const CURVES = { v: ["Tensão", '<path d="M2 12h4l3-7 4 14 3-7h6"/>'], i: ["Corrente", '<path d="M3 12h16M14 7l5 5-5 5"/>'] };
  function curveAction(target, mode) {
    const found = target && probe?.ready() && probe.describe(target, mode);
    return !!found && !found.reason && [`curve-${mode}`, found.on ? `Tirar do gráfico: ${found.label}` : `${CURVES[mode][0]} no gráfico: ${found.label}`, CURVES[mode][1], () => probe.toggle(found)];
  }
  // O ponto do esquema equivalente que é o mesmo nó do furo
  function nodeOf(holeId) {
    const { data, pinNets, holeNets } = gen?.data ? gen : generate(), net = holeNets[holeId];
    for (const c of net ? data.components : []) for (const p of window.SpiceSymbols.getPinsWorld(c)) if (pinNets[`${c.id}:${p.index}`] === net) return { wire: { points: [[p.x, p.y]] } };
    return null;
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
          comp.kind !== "sw_man" && ["edit", `${fieldOf(comp) === "value" ? "Valor" : "Modelo"}: ${comp[fieldOf(comp)] || ""}`, icons.edit, () => editValue(id)],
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
          hole && curveAction(nodeOf(hole.id), "v"),
          copied && ["paste", "Colar (Ctrl+V)", icons.copy, () => { pointer = { x, y }; paste(); }],
          ["fit", "Enquadrar", ICONS.fit, () => bench.view("enquadrar")]
        ].filter(Boolean);
      };
      return list();
    });
  }

  /* ---------- Valor ---------- */
  let input = null;
  const fieldOf = (comp) => (["resistor", "capacitor", "inductor", "vsource"].includes(comp.kind) ? "value" : comp.kind === "opamp_ideal" ? "subckt" : "model");
  function editValue(id) {
    closeValue(false);
    const comp = store.part(id), box = new THREE.Box3().setFromObject(objects.get(id)), at = view3d.toScreen((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
    if (!at) return;
    const field = fieldOf(comp), el = document.createElement("input");
    input = { el, id, field };
    el.className = "spice-3d-value";
    el.value = comp[field] || "";
    el.setAttribute("aria-label", `${field === "value" ? "Valor" : "Modelo"} de ${id}`);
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
    if (save && comp && text !== String(comp[field] || "")) {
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
    if (!dropping.size) return false;
    let more = false;
    for (const d of dropping.values()) {
      d.begin ??= now;
      const t = Math.min(1, (now - d.begin) / DROP_MS);
      d.group.position.y = 6 * (1 - t) ** 3;
      if (t < 1) more = true;
    }
    if (!more) endDrops();
    return more;
  }
  // Uma cena nova: na abertura, ou depois de a placa de vídeo falhar
  function fill(scene3) {
    view3d = scene3;
    view3d.scene.add(hoverLine.group, pickLine.group, rings.group, ghost.group);
    dropping.clear();
    sync({ all: true });
    fitUi();
  }
  function fitUi() {
    for (const line of [hoverLine, pickLine]) line.resize(stage.clientWidth || 1, stage.clientHeight || 1);
    makeRoom();
    paintTools();
  }
  const watcher = new ResizeObserver(fitUi);
  watcher.observe(stage);
  const theme = new MutationObserver(() => bench.setDark(document.documentElement.classList.contains("dark")));
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  stage.tabIndex = -1;
  openDrawer(drawerOpen && !narrow(), false);
  bench.ready.then(() => paintTools());

  /** A netlist e os avisos do que está montado. */
  const generate = (options) => (gen = generateFrom3D(store.scene, options));

  return {
    bench, store, stage, generate,
    area: stage,
    getScene: () => JSON.parse(JSON.stringify(store.scene)),
    setScene(next) { letGo(); setTool("select"); selected = hovered = null; pinCache.clear(); store.load(next); bench.view("perspectiva"); },
    /** A vista entra por cima da outra; a câmera não se mexe. */
    appear() { if (!reduced()) stage.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }); fitUi(); },
    /** O esquema 2D equivalente, para as pontas de prova e o tempo real. */
    getData: () => (gen || generate()).data,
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
    // O resto do que o Studio pede a quem desenha o circuito. O brilho e os valores na bancada são da Etapa 5
    setSimControl: (_, props) => store.setSim(props),
    useLive: () => store.setSim({ analysisType: "live" }),
    setLiveValues() {}, setLamps() {}, setDisplays() {}, setArduino: () => false, refreshPalette() {},
    dispose() {
      clearTimeout(tipTimer);
      clearTimeout(holdTimer);
      watcher.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      document.getElementById("spice-3d-menu")?.remove();
      for (const x of [hoverLine, pickLine, rings, ghost, drawer]) x.dispose();
      view3d = null;
      bench.dispose();
    }
  };
}
