/* Animações do modelo (model.animations), completa o window.Model3DStudio: guardar, desfazer e tocar. As contas estão em
   animation-core.js. Tocar mexe só na tela: o modelo não muda, e parar devolve as peças ao lugar.
   A linha do tempo está em animation-timeline.js. As formas que mudam com os parâmetros
   estão em animation-shapes.js. Ver Planos/Animacao_3D.md. */
import * as THREE from "../../../../vendor/three/three.module.js";
import { pairsOf, stopAtContact, touching } from "../montagem/contact.js";
import { drivenKeys, drivenParts, driverOf, KEYS, limited, movable, pull, round, TYPES } from "../montagem/joints-solve.js";
import { dropKeys, fromSweeps, keyTimes, moveKeys, movedParts, paramTracks, poseAt, record, snapTime, tidy, timeAt, trackOf, valueAt } from "./animation-core.js";

const clone = (v) => JSON.parse(JSON.stringify(v));
const BLANK = { seconds: 5, fps: 30, loop: false, tracks: [] }; // antes do primeiro quadro, a animação ainda não existe

Object.assign(window.Model3DStudio, {
  animations() { return this.model.animations || []; },
  animationOf(id) { return this.animations().find((a) => a.id === id) || null; },

  // Toda mudança nas animações passa por aqui, para poder ser desfeita. Não vira passo na linha do tempo da peça
  changeAnimations(mutate) {
    const before = this.animations(), list = clone(before);
    mutate(list);
    list.forEach(tidy);
    if (JSON.stringify(list) === JSON.stringify(before)) return;
    this.stopTimeline(!this.anim); // no modo Animação a pose nova vem logo a seguir: não passa pelo modelo
    this.undoStack.push(JSON.stringify({ animations: before }));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    this.model.animations = list;
    this.save();
    this.renderAnimation();
  },
  // Um passo do desfazer que é de animação: troca e devolve o que havia
  swapAnimations(list) {
    const before = this.animations();
    this.stopTimeline(!this.anim);
    this.model.animations = list;
    this.save();
    this.renderAnimation();
    return before;
  },
  addAnimation(data = {}) {
    const names = new Set(this.animations().map((a) => a.name)), id = this.uid("an");
    let name = data.name || "Animação 1";
    const base = name.replace(/ \d+$/, "");
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    const tracks = clone(data.tracks || []).map((t) => ({ ...t, id: this.uid("t") }));
    this.changeAnimations((list) => list.push({ seconds: 5, fps: 30, loop: false, ...clone(data), id, name, tracks }));
    return id;
  },
  removeAnimation(id) { this.changeAnimations((list) => { const i = list.findIndex((a) => a.id === id); if (i >= 0) list.splice(i, 1); }); },

  // Os parâmetros da animação (animation-shapes.js) mudam a forma das peças antes de tudo o mais. set: as formas do instante
  rawPose(animation, t, set) {
    const nudge = set && new Map([...set.parts].map(([id, p]) => [id, p.turn]));
    return Object.assign(poseAt(this.shapedModel(set), animation, t, { formula: (expr, at) => this.timeFormula(expr, at, animation), offsets: () => this.restOffsets(), nudge }), { nudge });
  },
  paramPose(animation, t) { return poseAt({ features: [], joints: [], variables: this.model.variables }, { ...animation, tracks: paramTracks(animation) }, t, { formula: (expr, at) => this.timeFormula(expr, at, animation) }); },
  trackValue: valueAt,
  // O conjunto de formas do instante; sem ele pronto, o último mostrado, e `waiting`
  shapesAt(animation, t) {
    const values = this.paramValues(animation, t);
    if (!values) return {};
    const set = this.shapesFor(values);
    const store = this.shapeStore();
    if (set) store.last = set;
    return { values, set: set || store.last, waiting: !set };
  },
  // blocked: um contato segurou o movimento, e a pose é a do último instante livre
  animationPose(animation, t) {
    const { values, set, waiting } = this.shapesAt(animation, t), free = this.freeTime(animation, t, set), pose = this.rawPose(animation, free, set);
    return Object.assign(pose, { blocked: free !== t, shapes: set, waiting: !!waiting, params: values || pose.params });
  },

  // Quanto cada peça se afasta na vista explodida, medido com todas no lugar do modelo, esteja a tela como estiver
  restOffsets() {
    if (this.restCache) return this.restCache;
    const bodies = this.bodies(), boxes = new Map(), old = this.explodeBoxes;
    for (const f of bodies) {
      const geometry = this.view.geometryOf(f.id);
      if (!geometry) continue;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(THREE.MathUtils.degToRad)));
      const box = geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...f.position), turn, new THREE.Vector3(1, 1, 1)));
      boxes.set(f.id, { min: box.min.toArray(), max: box.max.toArray() });
    }
    this.explodeBoxes = boxes;
    const offsets = this.explodeOffsets();
    this.explodeBoxes = old;
    if (boxes.size === bodies.length) this.restCache = offsets; // alguma forma ainda não chegou: mede de novo depois
    return offsets;
  },

  /* Conjuntos de contato: o movimento espera no último quadro livre até deixar de atravessar. Depende do caminho, então os quadros
     são conferidos em ordem, uma vez, e o resultado é o mesmo tocando ou pulando para um instante. Com parâmetros, valem as formas da tela */
  freeTime(animation, t, set) {
    const pairs = pairsOf(this.model.joints || []);
    if (!pairs.length) return t;
    const geometry = (id) => this.view.geometryOf(id), state = (at) => { const p = this.rawPose(animation, at, set); return { features: p.solid, joints: p.joints }; };
    let memo = this.contactMemo;
    if (memo?.animation !== animation) {
      const touched = new Set(touching(state(0), geometry, pairs).map((p) => p.join("|")));
      memo = this.contactMemo = { animation, pairs: pairs.filter((p) => !touched.has(p.join("|"))), free: [0] }; // quem já se atravessava não prende ninguém
    }
    if (!memo.pairs.length) return t;
    const { free } = memo, frame = Math.floor(t * animation.fps + 1e-6), begin = performance.now();
    while (free.length <= frame && performance.now() - begin < 1500) {
      const i = free.length;
      free.push(touching(state(i / animation.fps), geometry, memo.pairs).length ? free[i - 1] : i);
    }
    if (frame >= free.length || free[frame] !== frame) return free[Math.min(frame, free.length - 1)] / animation.fps;
    // Livre no quadro, mas talvez não um pouco adiante dele
    return t * animation.fps - frame > 1e-3 && touching(state(t), geometry, memo.pairs).length ? frame / animation.fps : t;
  },

  /* ---------------- tocar: só na tela ---------------- */
  // Mostra o instante t e fica parado nele. Devolve a pose calculada
  showAnimation(id, t) {
    const animation = this.animationOf(id);
    if (!animation || !this.view || this.sketch || this.tool) return null;
    const pose = this.animationPose(animation, t);
    this.placePose(id, pose);
    this.aimCamera(pose);
    this.shownExplode = pose.explode;
    return pose;
  },
  // A câmera da animação, se há uma. No modo Animação, só com "Ver pela câmera" ligado
  aimCamera(pose) { if (!pose.camera || (this.anim && !this.anim.through)) return; if (this.anim) this.anim.flown = true; this.view.setCamera(pose.camera, 0); },
  placePose(id, pose) {
    if (this.timelineRun?.id !== id) {
      this.stopTimeline(true);
      this.stopAnimation?.(true);

      this.view.attach(null);
      this.view.setJointMarks([]);
      this.timelineRun = { id, model: this.model, shown: this.anim?.placed || this.model.features, playing: false };
    }
    const run = this.timelineRun;
    // Só se reposiciona o que saiu do lugar, ou mudou de forma, desde o último instante mostrado
    const worn = this.wearShapes(pose.shapes), moved = new Set(movedParts(run.shown, pose.features));
    if (worn.size) this.restCache = null;
    for (const f of pose.features.filter((x) => moved.has(x) || worn.has(x.id))) this.view.place({ ...f, visible: this.isShown(f) && f.shown !== false }, this.selection.includes(f.id));
    run.shown = pose.features;
    if (this.anim) this.anim.placed = pose.features;
  },
  playTimeline(id, from = 0) {
    const animation = this.animationOf(id);
    if (!animation || !this.showAnimation(id, timeAt(animation, from))) return;
    const run = this.timelineRun, turn = (run.playing = {});
    let since = null;
    const tick = (now) => {
      if (this.timelineRun !== run || run.playing !== turn) return;
      if (this.model !== run.model || this.sketch || this.tool || this.animation || this.motionPlaying || APP.activeTab !== "model3d" || !this.root?.isConnected) return this.stopTimeline(true);
      since ??= now;
      const at = from + (now - since) / 1000;
      const t = timeAt(animation, at), over = !animation.loop && at >= animation.seconds;
      if (over) run.playing = false;
      this.showAnimation(id, t);
      this.timelineAt(t);
      if (over) return;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
  pauseTimeline() { if (this.timelineRun) this.timelineRun.playing = false; },
  // restore: devolve as peças ao lugar (um refresh já faz isso sozinho)
  stopTimeline(restore) {
    const run = this.timelineRun;
    if (!run) return;
    this.timelineRun = null;
    if (!this.anim) this.dropShapes();
    if (!restore || !this.view || run.model !== this.model) return;
    this.syncScene();
    this.updateJointMarks?.();
  },

  /* ---------------- modo Animação ----------------
     this.anim: { model, id: animação aberta ou null, t: cursor, tool: "translate" | "rotate", record: gravar ao soltar, picked: quadros
     escolhidos, loose: Map(alvo em texto → { target, v, rest }) do que foi mexido e ainda não gravado, pose: a do cursor,
     placed: as peças como estão na tela, closed: peças recolhidas, through: ver pela câmera da animação, home: a câmera ao abrir,
     flown: ela já saiu de lá por causa da animação }.
     Com ele ligado, mover uma peça muda a animação; o modelo só muda fora dele */
  toggleAnimation() { if (this.anim) this.closeAnimation(); else this.openAnimation(); },
  openAnimation(id) {
    if (!this.view || this.sketch || this.tool || this.operating) return showToast("Termine o que está fazendo para abrir a animação.", "info");
    this.closeTool?.();
    this.anim = { model: this.model, id: id || this.animations()[0]?.id || null, t: 0, tool: "translate", record: false, picked: new Set(), loose: new Map(), pose: null, closed: new Set(), through: true, home: this.view.getCamera() };
    this.refresh();
  },
  closeAnimation() {
    if (!this.anim) return;
    const { home, flown, model } = this.anim;
    this.lastAnimation = this.anim.id;
    this.anim = null;
    // A câmera da animação foi para longe: volta à de antes
    if (flown && home && model === this.model) this.view.setCamera(home, 0);
    this.mode = null;
    this.dropShapes();
    this.stopTimeline(true);
    this.drawTraces?.();
    this.drawAnimation?.();
    if (this.root?.isConnected) this.refresh();
  },
  currentAnimation() { return (this.anim?.id && this.animationOf(this.anim.id)) || null; },
  pickAnimation(id) {
    Object.assign(this.anim, { id, t: 0, picked: new Set(), loose: new Map(), note: null, mark: null, curve: null, aiming: false });
    this.stopTimeline(false);
    this.renderAnimation();
  },
  // Muda a animação aberta; sem nenhuma, cria a primeira
  editAnimation(mutate) {
    const fresh = this.uid("an");
    this.changeAnimations((list) => {
      let animation = list.find((a) => a.id === this.anim.id);
      if (!animation) { list.push((animation = { id: fresh, name: "Animação 1", ...clone(BLANK) })); this.anim.id = fresh; }
      mutate(animation);
    });
  },

  // Refeita a tela, ou mudada a animação: põe a pose do cursor e redesenha a linha do tempo
  renderAnimation() {
    this.restCache = this.contactMemo = this.trailMemo = null;
    this.shapesStale = true;
    const mode = this.anim;
    if (!mode) return;
    if (mode.model !== this.model || this.sketch || this.tool || this.operating || this.toolPanel) return this.closeAnimation();
    if (!this.currentAnimation()) mode.id = this.animations()[0]?.id || null;
    const animation = this.currentAnimation(), alive = new Set((animation?.tracks || []).flatMap((t) => (t.keys || []).map((k) => `${t.id}|${k.t}`)));
    mode.picked = new Set([...mode.picked].filter((p) => alive.has(p)));
    mode.t = Math.min(mode.t, (animation || BLANK).seconds);
    if (this.mode === "translate" || this.mode === "rotate") mode.tool = this.mode; // escolhido no menu da peça
    this.mode = mode.tool;
    this.view.setGizmoMode(mode.tool);
    this.poseAnimation();
    this.drawAnimation?.();
    this.fillShapes();
  },
  // Uma pose ainda não gravada pede formas que não estão na fila
  askShapes(animation, t) {
    const values = this.paramValues(animation, t), turn = (this.asked = {});
    this.trimShapes();
    this.makeShapes(values).then(() => { if (this.asked === turn && this.anim) { this.poseAnimation(); this.moveAnimationCursor?.(); } }).catch(() => {});
  },
  // A pose do cursor, com o que está mexido e ainda não foi gravado por cima
  cursorPose() {
    const { t, loose } = this.anim, own = this.currentAnimation() || BLANK;
    if (!loose.size) return this.animationPose(own, t);
    const extra = [...loose].map(([id, { target, v }]) => ({ ...trackOf(own, target), id: `solta-${id}`, target, keys: [{ t: 0, v }], expr: undefined }));
    const now = { ...own, tracks: [...own.tracks.filter((x) => !loose.has(JSON.stringify(x.target))), ...extra.map((x) => ({ ...x, pieces: undefined }))] }, { values, set, waiting } = this.shapesAt(now, t);
    if (waiting) this.askShapes(now, t);
    return Object.assign(this.rawPose(now, t, set), { shapes: set, waiting: !!waiting, ...(values && { params: values }) });
  },
  poseAnimation() {
    const mode = this.anim;
    mode.pose = this.cursorPose();
    this.placePose(mode.id || "vazia", mode.pose);
    this.view.attach(this.selectedId, this.selection);
    this.showPoseFields();
  },
  // Para o redesenho da cena: a peça onde a animação a põe
  posedPart(f) {
    const at = this.anim?.model === this.model && this.anim.placed?.find((p) => p.id === f.id);
    return at ? { ...f, params: at.params, position: at.position, rotation: at.rotation, shown: at.shown, fade: at.fade, tint: at.tint } : f;
  },
  // Nas propriedades, posição, rotação e valores da junta são os do cursor
  showPoseFields() {
    const at = this.anim.pose.features.find((f) => f.id === this.selectedId);
    if (!at || this.childPath) return;
    for (const input of this.root?.querySelectorAll?.('.m3d-props [data-field="position"], .m3d-props [data-field="rotation"]') || []) input.value = String(at[input.dataset.field][input.dataset.key]).replace(".", ",");
    for (const input of this.root?.querySelectorAll?.(".m3d-props input[data-joint]") || []) if (KEYS[input.dataset.jointKey]) input.value = this.anim.pose.joints.find((j) => j.id === input.dataset.joint)?.[input.dataset.jointKey] || 0;
  },

  // Chamado a cada quadro tocado
  timelineAt(t) {
    const mode = this.anim;
    if (!mode) return;
    mode.t = t;
    if (!this.timelineRun?.playing) { mode.t = snapTime(this.currentAnimation(), t); this.poseAnimation(); }
    this.moveAnimationCursor?.();
  },
  seekAnimation(t) {
    const mode = this.anim;
    if (!mode) return;
    this.pauseTimeline();
    mode.t = snapTime(this.currentAnimation() || BLANK, t);
    mode.loose.clear();
    this.poseAnimation();
    this.aimCamera(mode.pose);
    if (mode.pose.waiting) this.fillShapes();
    this.moveAnimationCursor?.();
  },
  stepAnimation(frames) { this.seekAnimation(this.anim.t + frames / (this.currentAnimation() || BLANK).fps); },
  // Vai ao quadro-chave seguinte (1) ou anterior (-1); sem nenhum para lá, à ponta
  jumpAnimation(way) {
    const animation = this.currentAnimation();
    if (!animation) return;
    const { t } = this.anim, times = [...new Set([...keyTimes(animation), ...(animation.marks || []).map((m) => m.t)])].sort((a, b) => a - b);
    this.seekAnimation(way > 0 ? times.find((k) => k > t + 1e-4) ?? animation.seconds : times.findLast((k) => k < t - 1e-4) ?? 0);
  },
  runAnimation() {
    const mode = this.anim, animation = this.currentAnimation();
    if (!animation) return;
    if (this.timelineRun?.playing) this.seekAnimation(mode.t);
    else {
      mode.loose.clear();
      this.view.attach(null);
      this.playTimeline(animation.id, mode.t >= animation.seconds - 1e-4 ? 0 : mode.t);
    }
    this.moveAnimationCursor?.();
  },

  /* ---------------- gravar poses ---------------- */
  // Uma peça foi solta em outro lugar pelas setas. Devolve verdadeiro: o modelo não muda
  poseMoved(id, { position, rotation, scale }) {
    const mode = this.anim;
    if (scale?.some((s) => Math.abs(s - 1) > 1e-3)) {
      this.meshKeys.delete(id); // a malha foi esticada na tela
      showToast("O tamanho não se anima pelas setas. Saia do modo Animação para mudar a peça.", "info");
      this.refresh();
      return true;
    }
    if (this.timelineRun?.playing) { this.seekAnimation(mode.t); return true; }
    const parts = new Map(mode.pose.features.map((f) => [f.id, f])), lead = parts.get(id);
    if (!lead) return true;
    // As setas já mexeram nelas na tela: a próxima pose as põe de novo, onde quer que seja
    const still = (list) => list?.filter((f) => f.id !== id && !this.selection.includes(f.id));
    if (this.timelineRun) this.timelineRun.shown = still(this.timelineRun.shown);
    mode.placed = still(mode.placed);
    const by = position.map((v, i) => v - lead.position[i]), moves = new Map(), differs = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 1e-3);
    for (const other of new Set([id, ...this.selection])) {
      const f = parts.get(other);
      if (!f) continue;
      const next = other === id ? { position, rotation } : { position: f.position.map((v, i) => Math.round((v + by[i]) * 1000) / 1000), rotation: f.rotation }, move = {};
      for (const key of ["position", "rotation"]) if (differs(next[key], f[key])) move[key] = next[key];
      if (Object.keys(move).length) moves.set(other, move);
    }
    this.takeMoves(moves);
    return true;
  },
  // Posição ou rotação escrita nas propriedades
  poseField(field, key, raw) {
    if ((field !== "position" && field !== "rotation") || this.childPath) return false;
    const at = this.anim.pose.features.find((f) => f.id === this.selectedId);
    let v = Number(String(raw).replace(",", "."));
    if (!Number.isFinite(v) || !String(raw).trim()) try { v = this.formulaValue(raw); } catch (_) { v = NaN; }
    if (at && Number.isFinite(v)) this.takeMoves(new Map([[at.id, { [field]: at[field].map((old, i) => (i === Number(key) ? v : old)) }]]));
    else this.showPoseFields();
    return true;
  },
  // Valor escrito no campo da junta. Devolve falso se não é um movimento dela (limites, ciclo...)
  poseJoint(id, key, raw) {
    const joint = this.anim.pose.joints.find((j) => j.id === id), v = Number(String(raw).replace(",", "."));
    if (!joint || !TYPES[joint.type]?.keys.includes(key)) return false;
    if (drivenKeys(this.model.joints).out.has(`${id}|${key}`)) { showToast("Este movimento segue outra junta, por um vínculo. Anime a que comanda.", "info"); this.showPoseFields(); }
    else if (Number.isFinite(v) && String(raw).trim()) this.takeValues([this.jointValue(id, key, round(limited(joint, key, v)))]);
    else this.showPoseFields();
    return true;
  },
  jointValue(id, key, v) { return { target: { kind: "joint", id, key }, v, rest: this.model.joints.find((j) => j.id === id)?.[key] || 0 }; },

  // Peças soltas em outro lugar da tela: a presa por junta vira o valor da junta; a livre, a posição dela
  takeMoves(moves) {
    const { pose } = this.anim, model = this.model, held = drivenParts(model), rest = new Map(model.features.map((f) => [f.id, f])), values = [];
    // O lugar na tela inclui o quanto a vista explodida a afastou
    for (const [id, move] of moves) if (move.position && pose.shift.has(id)) moves.set(id, { ...move, position: move.position.map((v, k) => round(v - pose.shift.get(id)[k])) });
    const state = { features: pose.solid, joints: pose.joints };
    const { after, changed } = pull(state, moves, (next) => stopAtContact(state, next, (id) => this.view.geometryOf(id)));
    for (const { id, key, v } of changed) values.push(this.jointValue(id, key, v));
    for (const [id, move] of moves) if (!held.has(id)) {
      const f = after.features.find((x) => x.id === id);
      const keys = new Set(Object.keys(move)), target = { kind: "part", id, key: "position" };
      // Peça que mudou de centro com a forma: girar em volta do centro de agora mexe também na posição gravada
      if (keys.has("rotation") && pose.nudge?.get(id) && (this.anim.loose.has(JSON.stringify(target)) || (this.currentAnimation() && trackOf(this.currentAnimation(), target)))) keys.add("position");
      for (const key of keys) values.push({ target: { kind: "part", id, key }, v: key === "position" ? this.keptPosition(f) : [...f[key]], rest: rest.get(id)[key] });
    }
    if (!values.length && moves.size) showToast("A junta não deixa a peça ir para esse lado.", "info");
    this.takeValues(values);
  },
  // A posição que vai para o quadro: sem o quanto o centro andou ao mudar de forma, que a pose soma sozinha
  keptPosition(f) {
    const by = this.anim.pose.nudge?.get(f.id);
    return by ? new THREE.Vector3(...by).applyEuler(new THREE.Euler(...f.rotation.map(THREE.MathUtils.degToRad))).negate().add(new THREE.Vector3(...f.position)).toArray().map(round) : [...f.position];
  },
  // Com Gravar poses ligado, vira quadro; senão, fica só na tela até K
  takeValues(values) {
    const mode = this.anim;
    if (values.length && mode.record) return this.recordValues(values);
    for (const x of values) mode.loose.set(JSON.stringify(x.target), x);
    this.poseAnimation();
    this.moveAnimationCursor?.();
  },
  recordValues(values) {
    for (const { target } of values) this.anim.loose.delete(JSON.stringify(target));
    this.editAnimation((a) => record(a, this.anim.t, values, () => this.uid("t")));
  },
  // Um quadro no cursor: o que está mexido e ainda não foi gravado ou, sem nada solto, as peças selecionadas como estão
  keyHere() {
    if (this.timelineRun?.playing) this.seekAnimation(this.anim.t);
    const { loose, pose } = this.anim, animation = this.currentAnimation();
    if (loose.size) return this.recordValues([...loose.values()]);
    if (!this.selection.length) return showToast("Selecione uma peça para gravar um quadro.", "info");
    const held = drivenParts(this.model), { out } = drivenKeys(this.model.joints || []), values = new Map(), add = (x) => values.set(JSON.stringify(x.target), x);
    const own = (kind, id, keys) => { const has = keys.filter((key) => animation && trackOf(animation, { kind, id, key })); return has.length ? has : null; };
    for (const id of this.selection) {
      if (held.has(id)) {
        const joint = driverOf(this.model, id), keys = TYPES[joint.type].keys.filter((key) => !out.has(`${joint.id}|${key}`)), now = pose.joints.find((j) => j.id === joint.id);
        for (const key of own("joint", joint.id, keys) || keys) add(this.jointValue(joint.id, key, now[key] || 0));
      } else {
        const f = pose.solid.find((p) => p.id === id), rest = this.model.features.find((p) => p.id === id);
        if (f) for (const key of own("part", id, ["position", "rotation"]) || ["position"]) add({ target: { kind: "part", id, key }, v: key === "position" ? this.keptPosition(f) : [...f[key]], rest: rest[key] });
      }
    }
    if (!values.size) return showToast("Esta peça segue outra junta ou está fixa. Anime a que a comanda.", "info");
    this.recordValues([...values.values()]);
  },

  /* ---------------- câmera e aparência ---------------- */
  // Um quadro da câmera no cursor: a vista de agora, ou uma das salvas
  keyCamera(view) {
    if (this.timelineRun?.playing) this.seekAnimation(this.anim.t);
    const { position, target, fov } = view || this.view.getCamera();
    this.recordValues([{ target: { kind: "camera" }, v: { position: [...position], target: [...target], fov: fov || 45 }, ease: "flow" }]);
    if (view && this.anim.through) this.view.setCamera(view);
  },
  lookThrough() { this.anim.through = !this.anim.through; this.drawAnimation?.(); if (this.anim.through && this.anim.pose.camera) this.view.setCamera(this.anim.pose.camera); },
  // Aparência das peças selecionadas no cursor: { visible, opacity, color }
  selectedLook() {
    const id = this.selectedId, f = this.model.features.find((x) => x.id === id), look = f && this.anim?.pose?.looks.get(id);
    return f && !this.isFlat?.(f) ? { visible: look?.visible ?? true, opacity: look?.opacity ?? 1, color: look?.color || this.colorText?.(f) || "#818cf8" } : null;
  },
  lookValues(key, v) {
    return this.selection.map((id) => this.model.features.find((f) => f.id === id)).filter((f) => f && !this.isFlat?.(f))
      .map((f) => ({ target: { kind: "part", id: f.id, key }, v, rest: { visible: true, opacity: 1, color: this.colorText?.(f) || "#818cf8" }[key], ...(key === "visible" && { ease: "hold" }) }));
  },
  poseLook(key, v) { this.takeValues(this.lookValues(key, v)); },
  // Arrastando um controle: só mostra
  previewValues(values) {
    if (this.timelineRun?.playing) this.pauseTimeline();
    for (const x of values) this.anim.loose.set(JSON.stringify(x.target), x);
    this.poseAnimation();
    this.moveAnimationCursor?.();
  },

  /* ---------------- parâmetros ---------------- */
  paramNow(name) {
    const { params } = this.anim.pose;
    if (name in params) return params[name];
    try { return this.formulaValue(name); } catch (_) { return 0; }
  },
  // Texto escrito na linha do parâmetro: um número grava no cursor, "=fórmula" vale para a animação toda, e vazio tira a faixa
  writeParam(name, source) {
    const target = { kind: "param", name }, words = String(source).trim(), track = this.currentAnimation() && trackOf(this.currentAnimation(), target);
    if (!words) { this.anim.loose.delete(JSON.stringify(target)); return track ? this.editAnimation((a) => { a.tracks = a.tracks.filter((t) => t.target.kind !== "param" || t.target.name !== name); }) : this.renderAnimation(); }
    if (words.startsWith("=")) {
      const expr = words.slice(1).trim();
      if ((expr.match(/[\p{L}_][\p{L}\p{N}_]*/gu) || []).includes(name)) { showToast(`"${name}" não pode depender dele mesmo. Use o valor inicial em número.`, "warning"); return this.drawAnimation?.(); }
      try { if (!Number.isFinite(this.timeFormula(expr, 0, this.currentAnimation() || undefined))) throw new Error("A conta não dá um número."); } catch (e) { showToast(e.message, "warning"); return this.drawAnimation?.(); }
      return this.editAnimation((a) => { const own = trackOf(a, target); if (own) { delete own.keys; delete own.pieces; own.expr = expr; } else a.tracks.push({ id: this.uid("t"), target, expr }); });
    }
    let v = Number(words.replace(",", "."));
    if (!Number.isFinite(v)) try { v = this.formulaValue(words); } catch (_) { v = NaN; }
    if (!Number.isFinite(v)) { showToast("Escreva um número, ou = e uma fórmula com t, como =20 + 5*t.", "warning"); return this.drawAnimation?.(); }
    // Quem escreve um número numa faixa de fórmula passa a usar quadros-chave
    if (track && !track.keys) this.editAnimation((a) => { const own = trackOf(a, target); delete own.expr; delete own.pieces; own.keys = []; });
    this.takeValues([this.paramValue(name, v)]);
  },
  paramValue(name, v) { let rest = v; try { rest = this.formulaValue(name); } catch (_) { /* fórmula quebrada no modelo */ } return { target: { kind: "param", name }, v, rest }; },
  // Uma faixa para o parâmetro, com um quadro no cursor
  addParam(name) { this.recordValues([this.paramValue(name, this.paramNow(name))]); },

  /* ---------------- vista explodida e pontos de partida ---------------- */
  previewExplode(v) { this.previewValues([{ target: { kind: "explode" }, v, rest: 0 }]); },
  poseExplode(v) { this.takeValues([{ target: { kind: "explode" }, v, rest: 0 }]); },
  staggerExplode() { this.editAnimation((a) => { const track = trackOf(a, { kind: "explode" }); if (track) track.stagger = !track.stagger; }); },
  canPreset(kind) { return kind === "spin" ? true : kind === "joints" || kind === "swing" ? (this.model.joints || []).some(movable) : this.bodies().length > 1; },
  // Enche a animação aberta com um movimento pronto. "joints": o mesmo do botão ▶ Animar; "explode": abrir e montar;
  // "mount": montar; "swing": abrir e fechar as juntas; "spin": a câmera em volta
  presetAnimation(kind) {
    const made = kind !== "joints" && kind !== "explode" ? this.extraPreset(kind) : kind === "joints" ? fromSweeps(this.model.joints || []) : { seconds: 6, tracks: [{ target: { kind: "explode" }, stagger: true, keys: [[0, 0], [2.5, 1], [3.5, 1], [6, 0]].map(([t, v]) => ({ t, v, ease: "smooth" })) }] };
    if (!made) return;
    this.editAnimation((a) => {
      // Junto com o que já havia, a animação não encurta
      const others = a.tracks.some((t) => !made.tracks.some((m) => trackOf({ tracks: [t] }, m.target))) || a.notes || a.marks;
      a.seconds = others ? Math.max(a.seconds, made.seconds) : made.seconds;
      if (!others) a.loop = !!made.loop;
      for (const track of made.tracks) {
        a.tracks = a.tracks.filter((t) => t !== trackOf(a, track.target));
        a.tracks.push({ ...track, id: this.uid("t") });
      }
    });
    this.seekAnimation(0);
  },
  // Do botão ▶ Animar para a linha do tempo, numa animação nova
  keepPreview() {
    this.stopAnimation(true);
    this.openAnimation();
    if (!this.anim) return;
    if (this.currentAnimation()?.tracks.length) this.pickAnimation(this.addAnimation());
    this.presetAnimation("joints");
  },

  /* ---------------- quadros escolhidos ---------------- */
  movePicked(by, copy) {
    let picked = null;
    this.editAnimation((a) => { picked = moveKeys(a, this.anim.picked, by, copy); });
    if (picked) { this.anim.picked = picked; this.drawAnimation?.(); }
  },
  deletePicked() { this.editAnimation((a) => dropKeys(a, this.anim.picked)); },
  easePicked(ease) { this.editAnimation((a) => { for (const t of a.tracks) for (const k of t.keys || []) if (this.anim.picked.has(`${t.id}|${k.t}`)) k.ease = ease; }); },
  copyPicked() {
    const animation = this.currentAnimation(), { picked } = this.anim;
    const taken = animation.tracks.flatMap((t) => (t.keys || []).filter((k) => picked.has(`${t.id}|${k.t}`)).map((k) => ({ target: t.target, key: clone(k) })));
    if (taken.length) this.heldKeys = taken;
    return !!taken.length;
  },
  // Cola a partir do cursor, nas mesmas faixas; a faixa que não existe mais nasce de novo
  pasteKeys() {
    if (!this.heldKeys?.length) return;
    const first = Math.min(...this.heldKeys.map((h) => h.key.t)), at = this.anim.t;
    const picked = new Set();
    this.editAnimation((a) => {
      for (const { target, key } of this.heldKeys) {
        const t = Math.round((at + key.t - first) * 1e6) / 1e6;
        record(a, t, [{ target, v: key.v }], () => this.uid("t"));
        const track = trackOf(a, target), k = track.keys?.find((x) => Math.abs(x.t - t) < 1e-6);
        if (k) { k.ease = key.ease; picked.add(`${track.id}|${k.t}`); }
      }
    });
    this.anim.picked = picked;
    this.drawAnimation?.();
  },
  // Uma mudança feita por outra ferramenta com o modo ligado foi para o modelo: melhor dizer
  modelMoved(before) {
    if (this.anim && movedParts(before, this.model.features).some((f) => before.some((b) => b.id === f.id))) showToast("Isto mudou o lugar da peça no modelo, e não na animação.", "info");
  },
});
