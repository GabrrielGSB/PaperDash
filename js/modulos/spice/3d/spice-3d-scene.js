/* =========================================================================
   SPICE Studio 3D — spice-3d-scene.js
   O circuito montado na bancada e o que se faz com ele: pôr, mover, girar,
   esticar uma perna, ligar jumper, apagar, desfazer. Sem tela: o editor só
   mostra o que estas regras decidem. Cada mudança que dá certo é um passo de
   desfazer; a que não cabe devolve o motivo e não muda nada.
   ========================================================================= */
import { createBreadboardModel } from "./spice-breadboard-model.js";
import { packageOf } from "./spice-3d-packages.js";
import { fitPart, toBoard } from "./spice-3d-fit.js";
import { batteryReaches, freeSlot, jumperColor } from "./spice-3d-layout.js";

const UNDO_MAX = 100;
const PREFIX = { resistor: "R", capacitor: "C", inductor: "L", vsource: "V", led: "D", diode: "D", zener: "D", bjt_npn: "Q", bjt_pnp: "Q", mos_n: "M", mos_p: "M", opamp_ideal: "X", sw_man: "SW" };
const REASONS = { fora: "Fora da placa.", ocupado: "Este furo já está ocupado.", repetido: "Dois terminais no mesmo furo." };
const copy = (v) => JSON.parse(JSON.stringify(v));

/** Uma bancada vazia. Começa em tempo real, para o LED acender ao simular. */
export const emptyScene = () => ({ board: { kind: "breadboard_830", splitRails: false }, components: [], jumpers: [], sim: { analysisType: "live", liveSpeed: 1 } });

/** Peça que não encaixa: fica ao lado da placa e se liga por fios (a bateria). */
export const isWired = (comp) => packageOf(comp)?.id === "battery_9v";

/**
 * createSceneStore(scene, { pinsOf, onChange })
 * pinsOf(comp): os terminais da peça desenhada, [{ name, x, z }], no vão de fábrica (userData.pins).
 * onChange({ parts, all }): os ids que mudaram; all quando tudo mudou (abrir, desfazer, trocar de placa).
 */
export function createSceneStore(initial, { pinsOf, onChange = () => {} }) {
  let scene = { ...emptyScene(), ...copy(initial || {}) };
  let board = createBreadboardModel(scene.board.kind, scene.board);
  const undo = [], redo = [];

  const part = (id) => scene.components.find((c) => c.id === id) || null;
  const jumper = (id) => scene.jumpers.find((j) => j.id === id) || null;

  /** Os furos em uso, fora os de `except` (um id). */
  const taken = (except = null) => {
    const used = new Set();
    for (const c of scene.components) if (c.id !== except) for (const h of Object.values(c.pinHoles || {})) used.add(h);
    for (const j of scene.jumpers) if (j.id !== except) used.add(j.from).add(j.to);
    return used;
  };

  const nextId = (prefix) => {
    const ids = new Set([...scene.components, ...scene.jumpers].map((x) => x.id.toUpperCase()));
    let n = 1;
    while (ids.has(`${prefix}${n}`)) n++;
    return `${prefix}${n}`;
  };

  // Guarda como estava, muda e avisa. run: mudanças seguidas com o mesmo nome, como girar a roda, são um passo só
  let running = null;
  function change(what, mutate, run = null) {
    if (!run || run !== running) undo.push(copy(scene));
    running = run;
    if (undo.length > UNDO_MAX) undo.shift();
    redo.length = 0;
    mutate();
    onChange(what);
  }
  function restore(from, to) {
    if (!from.length) return false;
    running = null;
    to.push(copy(scene));
    scene = from.pop();
    board = createBreadboardModel(scene.board.kind, scene.board);
    onChange({ all: true });
    return true;
  }

  /** Confere uma peça nos furos dados: { ok, pinHoles, fit } ou { ok: false, text, pinHoles }. */
  function check(comp, pinHoles) {
    const pack = packageOf(comp);
    if (!pack) return { ok: false, text: "Esta peça ainda não encaixa na bancada 3D.", pinHoles };
    const found = board.conflicts(pack.terminals.map((t) => pinHoles[t] ?? null), taken(comp.id));
    if (found.length) return { ok: false, text: REASONS[(found.find((f) => f.reason === "fora") || found[0]).reason], pinHoles, bad: found.map((f) => pack.terminals[f.index]) };
    if (isWired(comp)) {
      const short = pack.terminals.find((t) => !batteryReaches(comp, board, t, board.hole(pinHoles[t])));
      return short ? { ok: false, text: "O fio da bateria não chega até aqui.", pinHoles, bad: [short] } : { ok: true, pinHoles, fit: null };
    }
    const fit = fitPart(comp, Object.fromEntries(pack.terminals.map((t) => [t, board.hole(pinHoles[t])])), pinsOf(comp));
    return fit.ok ? { ok: true, pinHoles, fit } : { ok: false, text: fit.text, pinHoles };
  }

  /**
   * Onde a peça cairia com o primeiro terminal no furo `holeId` e girada `turns` quartos de volta: o mesmo resultado de check().
   * É o fantasma de quem arrasta da gaveta. Uma bateria vai direto aos trilhos de cima, que é onde se liga uma fonte.
   */
  function propose(comp, holeId, turns = 0) {
    const pack = packageOf(comp), at = board.hole(holeId);
    if (!pack || !at) return { ok: false, text: pack ? REASONS.fora : "Esta peça ainda não encaixa na bancada 3D.", pinHoles: {} };
    if (isWired(comp)) {
      const used = taken(comp.id), free = (rail) => board.holes.find((h) => h.id.startsWith(`${rail}_`) && !used.has(h.id))?.id ?? null;
      const side = at.z > 0 ? "bot" : "top";
      return check({ slot: freeSlot(scene.components), ...comp }, { "+": free(`${side}_pos`), "-": free(`${side}_neg`) });
    }
    const pins = pinsOf(comp), first = pins.find((p) => p.name === pack.terminals[0]), turn = (turns % 4) * (Math.PI / 2), pinHoles = {};
    for (const t of pack.terminals) {
      const p = pins.find((q) => q.name === t), to = toBoard({ x: p.x - first.x, z: p.z - first.z }, { x: at.x, z: at.z, turn });
      pinHoles[t] = board.nearest(to.x, to.z)?.id ?? null;
    }
    return check(comp, pinHoles);
  }

  // Os furos da peça depois de `move` levar cada um a outro ponto
  const shift = (comp, move) => Object.fromEntries(Object.entries(comp.pinHoles).map(([t, id]) => {
    const h = board.hole(id), to = h && move(h);
    return [t, (to && board.nearest(to.x, to.z)?.id) ?? null];
  }));
  function place(comp, result) {
    if (!result.ok) return result;
    if (Object.keys(result.pinHoles).every((t) => comp.pinHoles[t] === result.pinHoles[t])) return { ...result, same: true };
    change({ parts: [comp.id] }, () => { part(comp.id).pinHoles = result.pinHoles; });
    return result;
  }

  const api = {
    get scene() { return scene; },
    get board() { return board; },
    get canUndo() { return undo.length > 0; },
    get canRedo() { return redo.length > 0; },
    part, jumper, taken, check, propose,
    undo: () => restore(undo, redo),
    redo: () => restore(redo, undo),

    /** Põe uma peça nova. comp: { kind, package, value… }; o id só é usado se estiver livre. Devolve o resultado de propose(), com o id. */
    add(comp, holeId, turns = 0) {
      const result = propose(comp, holeId, turns);
      if (!result.ok) return result;
      // A peça que vem do esquema 2D traz o nome dela
      const id = comp.id && !part(comp.id) && !jumper(comp.id) ? comp.id : nextId(PREFIX[comp.kind] || "U");
      const slot = isWired(comp) ? { slot: freeSlot(scene.components) } : {};
      change({ parts: [id] }, () => { scene.components.push({ ...slot, ...copy(comp), id, package: packageOf(comp).id, pinHoles: result.pinHoles }); });
      return { ...result, id };
    },

    /** Os furos da peça se o terminal `terminal` fosse para `holeId`, com os outros acompanhando. Não muda nada. */
    proposeMove(id, terminal, holeId) {
      const comp = part(id), from = board.hole(comp?.pinHoles[terminal]), to = board.hole(holeId);
      if (!from || !to) return { ok: false, text: REASONS.fora, pinHoles: {} };
      return check(comp, shift(comp, (h) => ({ x: h.x + to.x - from.x, z: h.z + to.z - from.z })));
    },
    move(id, terminal, holeId) { const comp = part(id); return comp ? place(comp, api.proposeMove(id, terminal, holeId)) : { ok: false, text: REASONS.fora, pinHoles: {} }; },

    /** Só uma perna vai para outro furo. */
    proposeLeg(id, terminal, holeId) { const comp = part(id); return check(comp, { ...comp.pinHoles, [terminal]: board.hole(holeId) ? holeId : null }); },
    moveLeg(id, terminal, holeId) { const comp = part(id); return place(comp, api.proposeLeg(id, terminal, holeId)); },

    /** Um quarto de volta em torno do primeiro terminal; se não couber, tenta os quartos seguintes. */
    rotate(id) {
      const comp = part(id);
      if (!comp || isWired(comp)) return { ok: false, text: "Esta peça não gira.", pinHoles: {} };
      const pivot = board.hole(comp.pinHoles[packageOf(comp).terminals[0]]);
      let first = null;
      for (let quarter = 1; quarter < 4; quarter++) {
        const turn = (quarter * Math.PI) / 2, result = check(comp, shift(comp, (h) => toBoard({ x: h.x - pivot.x, z: h.z - pivot.z }, { x: pivot.x, z: pivot.z, turn })));
        if (result.ok) return place(comp, result);
        first ||= result;
      }
      return first;
    },

    /** Muda valor, modelo, cor, chave fechada… Trocar o encapsulamento ou o valor pode mudar o corpo: aí confere de novo se cabe. */
    setProps(id, props, run = null) {
      const comp = part(id);
      if (!comp) return { ok: false, text: "Peça não encontrada." };
      const next = { ...comp, ...props, id }, result = check(next, comp.pinHoles);
      if (!result.ok) return result;
      if (Object.keys(props).every((k) => JSON.stringify(comp[k]) === JSON.stringify(props[k]))) return { ...result, same: true };
      change({ parts: [id] }, () => { scene.components[scene.components.indexOf(comp)] = next; }, run);
      return result;
    },

    /** Liga dois furos. Devolve { ok, id } ou o motivo. */
    addJumper(from, to, props = {}) {
      const found = board.conflicts([from, to], taken());
      if (found.length) return { ok: false, text: REASONS[found[0].reason] };
      const id = nextId("J");
      change({ parts: [id] }, () => { scene.jumpers.push({ color: jumperColor(from, to, scene.jumpers), ...props, id, from, to }); });
      return { ok: true, id };
    },
    /** end: "from" ou "to". Sem id, confere um fio que ainda não existe, com `other` na outra ponta. */
    proposeJumper(id, end, holeId, other = null) {
      const j = jumper(id) || { from: other, to: other }, ends = { from: j.from, to: j.to, [end]: holeId }, found = board.conflicts([ends.from, ends.to], taken(id));
      const joined = !found.length && board.hole(ends.from).net === board.hole(ends.to).net;
      return found.length ? { ok: false, text: REASONS[(found.find((f) => f.reason !== "repetido") || found[0]).reason], ...ends } : { ok: true, joined, ...ends };
    },
    moveJumper(id, end, holeId) {
      const j = jumper(id), result = api.proposeJumper(id, end, holeId);
      if (!result.ok) return result;
      if (j[end] !== holeId) change({ parts: [id] }, () => { jumper(id)[end] = holeId; });
      return { ok: true, id };
    },
    setJumper(id, props) { const j = jumper(id); if (j) change({ parts: [id] }, () => { Object.assign(jumper(id), props, { id, from: j.from, to: j.to }); }); },

    /** Muda os nomes, todos de uma vez. names: Map nome de agora → nome novo. */
    rename(names) {
      if (!names.size) return;
      change({ all: true }, () => { scene.components = scene.components.map((c) => (names.has(c.id) ? { ...c, id: names.get(c.id) } : c)); });
    },

    /** Troca os dois terminais de lugar, em peça de duas pernas. */
    flip(id) {
      const comp = part(id), names = comp && packageOf(comp)?.terminals;
      if (names?.length !== 2) return { ok: false, text: "Só dá para inverter peças de dois terminais.", pinHoles: {} };
      return place(comp, check(comp, { [names[0]]: comp.pinHoles[names[1]], [names[1]]: comp.pinHoles[names[0]] }));
    },
    canFlip: (id) => { const comp = part(id); return !!comp && packageOf(comp)?.terminals.length === 2; },

    /** Apaga peças e jumpers, num passo só. */
    remove(ids) {
      const gone = new Set([ids].flat().filter((id) => part(id) || jumper(id)));
      if (!gone.size) return false;
      change({ parts: [...gone] }, () => {
        scene.components = scene.components.filter((c) => !gone.has(c.id));
        scene.jumpers = scene.jumpers.filter((j) => !gone.has(j.id));
      });
      return true;
    },

    /** Dá para trocar de placa? { ok } ou o motivo. */
    canSetBoard(next) {
      const wanted = { ...scene.board, ...next }, model = createBreadboardModel(wanted.kind, wanted);
      const outside = [...scene.components.filter((c) => Object.values(c.pinHoles).some((h) => !model.hole(h))), ...scene.jumpers.filter((j) => !model.hole(j.from) || !model.hole(j.to))].map((x) => x.id);
      if (outside.length) return { ok: false, text: `Não cabe na ${model.label.toLowerCase()}: tire antes ${outside.slice(0, 4).join(", ")}${outside.length > 4 ? "…" : ""}.` };
      // Outra placa tem o centro em outro lugar, mas os furos têm os mesmos nomes: as distâncias entre eles não mudam, salvo entre trilho e coluna
      const before = scene.board, old = board;
      scene.board = wanted;
      board = model;
      const loose = scene.components.find((c) => packageOf(c) && !check(c, c.pinHoles).ok);
      scene.board = before;
      board = old;
      if (loose) return { ok: false, text: `Nesta placa os furos de ${loose.id} ficam longe demais um do outro.` };
      return { ok: true, wanted, model };
    },
    /** Troca de placa. Recusa se algo montado ficasse fora dela. */
    setBoard(next) {
      const { ok, text, wanted, model } = api.canSetBoard(next);
      if (!ok) return { ok, text };
      change({ all: true }, () => { scene.board = wanted; board = model; });
      return { ok: true };
    },

    /** O controle de simulação (análise, velocidade…). */
    setSim(props) { change({ parts: [] }, () => { scene.sim = { ...scene.sim, ...props }; }); },
    /** A câmera vai no arquivo, mas não é um passo de desfazer. */
    setCamera(camera) { scene.camera = camera; },
    load(next) {
      scene = { ...emptyScene(), ...copy(next || {}) };
      board = createBreadboardModel(scene.board.kind, scene.board);
      undo.length = redo.length = 0;
      onChange({ all: true });
    }
  };
  return api;
}

