/* Parâmetros na animação: a forma das peças em cada instante. Refazer uma peça é lento, então as formas são calculadas em segundo
   plano, a partir do cursor, e guardadas. Tocar mostra as prontas; gravar espera cada uma. Completa o window.Model3DStudio.
   Um conjunto é o que as peças viram com certos valores: { parts: Map(peça → { params, children, position, turn, form }), failed }.
   `turn`: quanto o centro da peça se deslocou, nas direções dela. O modelo nunca muda. */
import * as THREE from "../../../../vendor/three/three.module.js";
import { convertMotion, paramTracks, runningPiece, snapTime, tidy } from "./animation-core.js";

const LIMIT = 256 * 1024 * 1024; // bytes de formas guardadas
const clone = (v) => JSON.parse(JSON.stringify(v));
const fine = (v) => Math.round(v * 1e4) / 1e4 || 0;
const keyOf = (values) => JSON.stringify(Object.keys(values).sort().map((k) => [k, fine(values[k])]));
const weigh = (data) => Object.values(data || {}).reduce((n, v) => n + (v?.byteLength || 0), 2000);
const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(THREE.MathUtils.degToRad)));

Object.assign(window.Model3DStudio, {
  SHAPES_LIMIT: LIMIT,
  // Guardado: { mark: do modelo, sets, forms: Map(forma → { data, bytes }), bytes, making: Map(valores → promessa), full }
  // O modelo só é comparado depois de um redesenho (renderAnimation): isto roda a cada quadro
  shapeStore() {
    if (this.shapes?.model === this.model && !this.shapesStale) return this.shapes;
    this.shapesStale = false;
    const mark = JSON.stringify([this.model.model_id, this.model.features, this.model.variables]);
    if (this.shapes?.mark !== mark) this.shapes = { mark, model: this.model, sets: new Map(), forms: new Map(), bytes: 0, making: new Map(), full: false };
    return this.shapes;
  },

  /* ---------------- valores ---------------- */
  // Uma conta no instante t. Os tempos da animação (`times`) ficam presos ao próprio intervalo, `t` é o instante, e um parâmetro
  // animado citado na conta vale o que ele vale ali
  timeFormula(expr, t, animation) {
    const saved = this.model.variables, times = animation?.times || [], at = t + (animation?.base || 0), driven = new Map();
    for (const track of animation ? paramTracks(animation) : []) {
      const piece = track.pieces ? runningPiece(track.pieces, times, at)?.expr : track.expr;
      if (piece !== undefined) driven.set(track.target.name, piece);
      else if (track.keys?.length) driven.set(track.target.name, String(this.trackValue(track, t)));
    }
    const clock = [{ name: "t", expr: String(t) }, ...times.map((x) => ({ name: x.name, expr: String(Math.min(x.to, Math.max(x.from, at))) }))], taken = new Set(clock.map((c) => c.name));
    if (times.some((x) => x.name === "t")) clock.shift();
    this.model.variables = [...clock, ...this.parameters().filter((v) => !taken.has(v.name)).map((v) => ({ name: v.name, expr: driven.get(v.name) ?? v.expr }))];
    try { return this.formulaValue(expr); } finally { this.model.variables = saved; }
  },
  // As formas mudam de quadro em quadro, e não entre eles
  shapeTime(animation, t) { return snapTime({ seconds: animation.seconds, fps: this.recordFps || animation.fps }, t); },
  // Valores dos parâmetros animados no quadro: null se a animação não mexe em nenhum
  paramValues(animation, t) {
    if (!paramTracks(animation).length) return null;
    return this.paramPose(animation, this.shapeTime(animation, t)).params;
  },

  /* ---------------- formas ---------------- */
  // Peças que dependem de algum parâmetro
  drivenShapes() {
    const driven = (f) => f.params?.constraints?.some((c) => c.expr) || Object.keys(f.expr || {}).length > 0 || !!f.children?.some(driven);
    return this.model.features.filter(driven);
  },
  // As peças com estes valores, sem as malhas ainda
  shapedFeatures(values) {
    const saved = this.model.variables, list = clone(this.model.features), wanted = new Set(this.drivenShapes().map((f) => f.id)), failed = [];
    this.model.variables = this.parameters().map((v) => (v.name in values ? { name: v.name, expr: String(values[v.name]) } : v));
    const walk = (f, name) => {
      if (f.params?.constraints?.some((c) => c.expr)) {
        const next = this.solveSaved(f);
        if (next && !next.params) failed.push(name);
        else if (next) { f.params = next.params; if (next.delta) f.position = this.view.offsetPoint(f, next.delta).map((v) => Math.round(v * 1000) / 1000); }
      }
      f.children?.forEach((child) => walk(child, name));
    };
    try {
      this.applyFeatureExpressions?.(list);
      const out = list.filter((f) => wanted.has(f.id));
      out.forEach((f) => walk(f, f.name));
      return { features: out, failed };
    } finally { this.model.variables = saved; }
  },
  async makeShapes(values) {
    const store = this.shapeStore(), key = keyOf(values), ready = store.sets.get(key);
    if (ready) return ready;
    if (store.making.has(key)) return store.making.get(key);
    const job = (async () => {
      if (!this.solver) {
        const m = await import("../esboco/constraints.js"), gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.analyzer ||= m.analyze;
      }
      while (this.sketch) await new Promise((r) => setTimeout(r, 100)); // as contas do esboço usam o que está aberto
      const { features, failed } = this.shapedFeatures(values), parts = new Map(), old = new Map(this.model.features.map((f) => [f.id, f]));
      for (const f of features) {
        const flat = f.type === "sketch", form = flat ? null : JSON.stringify([f.type, f.params, !!f.mirror, f.children]), was = old.get(f.id);
        if (form && !store.forms.has(form)) {
          const data = await this.call("mesh", { feature: f, meshes: this.meshesFor([f]), again: true }, true).catch((e) => { if (e.cancelled) throw e; return null; });
          if (data) { const bytes = weigh(data); if (!store.forms.has(form)) store.bytes += bytes; store.forms.set(form, { data, bytes }); } else failed.push(f.name);
        }
        if (form && !store.forms.has(form)) continue;
        const turn = new THREE.Vector3(...f.position).sub(new THREE.Vector3(...was.position)).applyQuaternion(quat(was.rotation).invert()).toArray();
        parts.set(f.id, { params: f.params, children: f.children, position: f.position, rotation: f.rotation, turn, form });
      }
      const set = { parts, failed };
      store.sets.set(key, set);
      return set;
    })().finally(() => store.making.delete(key));
    store.making.set(key, job);
    return job;
  },
  // Passou do limite: saem os conjuntos usados há mais tempo, menos os últimos
  trimShapes(limit = this.SHAPES_LIMIT) {
    const store = this.shapeStore();
    if (store.bytes <= limit) return;
    for (const key of [...store.sets.keys()].slice(0, -4)) {
      store.sets.delete(key);
      const used = new Set([...store.sets.values()].flatMap((s) => [...s.parts.values()].map((p) => p.form)));
      for (const [form, { bytes }] of store.forms) if (!used.has(form)) { store.forms.delete(form); store.bytes -= bytes; }
      if (store.bytes <= limit * 0.9) return;
    }
  },
  // O conjunto pronto, ou undefined; usar o põe no fim da fila de saída
  shapesFor(values) {
    const { sets } = this.shapeStore(), key = keyOf(values), set = sets.get(key);
    if (set) { sets.delete(key); sets.set(key, set); }
    return set;
  },
  // Para gravar: espera a forma do instante. `t` em segundos
  async readyShapes(animation, t) {
    const values = this.paramValues(animation, t);
    if (!values) return;
    this.trimShapes();
    const now = this.makeShapes(values);
    // Enquanto esta sai, os outros motores adiantam os quadros seguintes
    for (let k = 1; this.recordFps && k < this.shapeLanes(); k++) { const next = t + k / this.recordFps; if (next <= animation.seconds) this.makeShapes(this.paramValues(animation, next)).catch(() => {}); }
    await now;
  },
  // Quantas formas calcular ao mesmo tempo: uma por motor extra, sem tomar o computador todo
  shapeLanes() { return Math.min(3, this.helperLimit?.() || 1); },
  // O modelo com as peças do conjunto no lugar das originais
  shapedModel(set) {
    if (!set) return this.model;
    return { ...this.model, features: this.model.features.map((f) => { const p = set.parts.get(f.id); return p ? { ...f, params: p.params, ...(p.children && { children: p.children }), position: p.position, rotation: p.rotation } : f; }) };
  },
  // Põe na cena as formas do conjunto que ainda não estão nela. Devolve as peças trocadas
  wearShapes(set) {
    const shown = (this.formsShown ||= new Map()), store = this.shapeStore(), changed = new Set();
    for (const [id, p] of set?.parts || []) {
      const mark = p.form || JSON.stringify(p.params.loops);
      if (shown.get(id) === mark) continue;
      if (p.form) { const form = store.forms.get(p.form); if (!form) continue; this.view.setGeometry(id, form.data); } else this.drawSketchShape(id, p.params.loops);
      shown.set(id, mark);
      changed.add(id);
    }
    return changed;
  },
  drawSketchShape(id, loops) {
    this.view.setSketchLines(id, loops.flatMap((loop) => { const line = this.outline(loop); return line.slice(1).flatMap((p, i) => [line[i], p]); }),
      loops.filter((l) => !l.open && !l.construction).map((l) => this.outline(l)), loops.filter((l) => l.open && !l.segments.length).map((l) => l.start));
  },
  // As peças voltam à forma do modelo no próximo redesenho
  dropShapes() {
    for (const id of this.formsShown?.keys() || []) this.meshKeys.delete(id);
    this.formsShown = null;
  },
  // O modelo acabou de pôr a forma dele nesta peça, por baixo da animação
  shapeLanded(id) {
    if (!this.formsShown?.delete(id) || !this.anim) return;
    this.restCache = this.contactMemo = null;
    this.poseAnimation();
  },

  /* ---------------- segundo plano ---------------- */
  // Valores de cada quadro, guardados enquanto a animação e o modelo são os mesmos
  frameKeys(animation) {
    const store = this.shapeStore(), count = Math.round(animation.seconds * animation.fps) + 1;
    if (this.frameMemo?.animation !== animation || this.frameMemo.store !== store) this.frameMemo = { animation, store, values: new Array(count), keys: new Array(count) };
    const memo = this.frameMemo;
    return { count, at: (i) => { if (!memo.values[i]) { memo.values[i] = this.paramValues(animation, i / animation.fps) || {}; memo.keys[i] = keyOf(memo.values[i]); } return { values: memo.values[i], key: memo.keys[i] }; } };
  },
  // Calcula o que falta, do cursor em diante e depois o começo. Uma vez só de cada; para ao fechar o modo ou encher a memória
  async fillShapes() {
    if (this.fillingShapes) { this.fillAgain = true; return; }
    this.fillingShapes = true;
    this.fillAgain = false;
    let drawn = 0, failed = "", broken = null;
    const flying = new Set(), lanes = this.shapeLanes();
    const landed = (set) => {
      if (set.failed.length && !failed) { failed = set.failed[0]; showToast(`"${failed}" não pôde ser refeita em alguns instantes: fica com a última forma que deu certo.`, "warning"); }
      const animation = this.anim && this.currentAnimation();
      if (!animation) return;
      if (this.anim.pose?.waiting && !this.timelineRun?.playing && this.shapesFor(this.paramValues(animation, this.anim.t) || {})) this.poseAnimation();
      if (performance.now() - drawn > 120) { drawn = performance.now(); this.drawReady?.(); this.moveAnimationCursor?.(); }
    };
    try {
      while (this.anim && !this.recordFps) {
        if (broken) throw broken;
        const animation = this.currentAnimation(), store = this.shapeStore();
        if (!animation || !paramTracks(animation).length) break;
        const { count, at } = this.frameKeys(animation), here = Math.min(count - 1, Math.round(this.anim.t * animation.fps));
        let next = null;
        for (let k = 0; k < count && !next; k++) { const frame = at((here + k) % count); if (!store.sets.has(frame.key) && !store.making.has(frame.key)) next = { ...frame, k }; if (k % 400 === 399) await new Promise((r) => setTimeout(r, 0)); }
        if (!next) { if (!store.making.size) break; await Promise.race([...store.making.values()].map((job) => job.catch(() => {}))); continue; }
        if (store.bytes > this.SHAPES_LIMIT) {
          // Cheia: só o quadro do cursor ainda é calculado, no lugar dos mais antigos
          if (!store.full) { store.full = true; showToast("A memória das formas encheu: as que faltam são calculadas quando o cursor chega nelas. Gravar em vídeo continua exato.", "info"); }
          if (next.k) break;
          this.trimShapes();
        }
        const job = this.makeShapes(next.values).then(landed, (e) => { broken = e; }).finally(() => flying.delete(job));
        flying.add(job);
        if (flying.size >= lanes) await Promise.race(flying);
      }
      if (flying.size) await Promise.all(flying);
      if (broken) throw broken;
    } catch (e) { if (!e.cancelled) { console.error(e); showToast("Não foi possível calcular as formas da animação.", "error"); } }
    this.fillingShapes = false;
    if (this.fillAgain && this.anim) return this.fillShapes(); // pedida enquanto esta terminava
    this.drawReady?.();
    this.moveAnimationCursor?.();
  },
  // Trechos já prontos, em segundos: [[de, até], …]
  readySpans(animation) {
    const { count, at } = this.frameKeys(animation), { sets } = this.shapeStore(), out = [];
    for (let i = 0; i < count; i++) if (sets.has(at(i).key)) { const t = i / animation.fps, last = out.at(-1); if (last && t - last[1] < 1.5 / animation.fps) last[1] = t; else out.push([t, t]); }
    return out;
  },

  /* ---------------- animações antigas ---------------- */
  // A janela antiga guardava tempos e fórmulas em model.motion. Viram uma animação comum, uma vez só
  adoptMotion() {
    const { motion } = this.model || {};
    if (!motion || motion.moved || !motion.bindings?.length) return;
    const made = convertMotion(motion, () => this.uid("t"));
    if (!made) return;
    motion.moved = true;
    const names = new Set(this.animations().map((a) => a.name));
    let name = "Parâmetros";
    for (let n = 2; names.has(name); n++) name = `Parâmetros ${n}`;
    this.model.animations = [...this.animations(), tidy({ ...made, id: this.uid("an"), name })];
    this.save();
    showToast("A animação por parâmetros deste modelo agora fica na linha do tempo, no botão Animação.", "info");
  },
});
