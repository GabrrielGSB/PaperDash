/* O que acompanha a linha do tempo: movimento com forças, movimentos prontos, marcadores, legendas e setas, rastro e fantasmas.
   As contas estão em animation-tools.js. Completa o window.Model3DStudio. */
import * as THREE from "../../../../vendor/three/three.module.js";
import { driverOf } from "../montagem/joints-solve.js";
import { snapTime } from "./animation-core.js";
import { assemble, fromDynamics, openAndClose, paintNotes, turntable } from "./animation-tools.js";

const BEFORE = 0x38bdf8, AFTER = 0xf59e0b, MANY = 6; // cores do rastro e dos fantasmas; peças de uma vez sem nada selecionado
const turnOf = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(THREE.MathUtils.degToRad)));
const inWorld = (f, p) => new THREE.Vector3(...p).applyQuaternion(turnOf(f.rotation)).add(new THREE.Vector3(...f.position)).toArray();

Object.assign(window.Model3DStudio, {
  /* ---------------- começos ---------------- */
  // O resultado calculado vira uma animação nova, com poucos quadros, para editar e juntar com o resto
  motionToTimeline(result) {
    const made = fromDynamics(result, this.model.joints || []);
    if (!made.tracks.length) return showToast("Nada se mexeu: não há movimento para levar.", "info");
    const id = this.addAnimation({ name: "Movimento com forças", loop: false, ...made }), keys = made.tracks.reduce((n, t) => n + t.keys.length, 0);
    this.openAnimation(id);
    showToast(`Movimento na linha do tempo: ${result.series.length * made.tracks.length} valores viraram ${keys} quadros-chave.`, "success");
  },
  extraPreset(kind) {
    if (kind === "spin") return turntable(this.view.getCamera());
    if (kind === "mount") return assemble(this.bodies().length);
    if (kind !== "swing") return null;
    // Só as juntas das peças selecionadas, se alguma se mexe; senão, todas
    const only = new Set(this.selection.map((id) => driverOf(this.model, id)?.id).filter(Boolean));
    return openAndClose(this.model.joints || [], only) || openAndClose(this.model.joints || []);
  },

  /* ---------------- marcadores ---------------- */
  markHere() {
    const { t } = this.anim, id = this.uid("mk");
    if (this.currentAnimation()?.marks?.some((m) => Math.abs(m.t - t) < 1e-6)) return;
    this.anim.mark = id;
    this.anim.note = null;
    this.editAnimation((a) => { a.marks = [...(a.marks || []), { id, t, name: `Marcador ${(a.marks?.length || 0) + 1}` }]; });
  },
  editMark(id, change) { this.editAnimation((a) => { const marks = a.marks || []; a.marks = change ? marks.map((m) => (m.id === id ? { ...m, ...change } : m)) : marks.filter((m) => m.id !== id); }); },

  /* ---------------- legendas e setas ---------------- */
  noteNow() { return this.currentAnimation()?.notes?.find((n) => n.id === this.anim.note) || null; },
  addNote(arrow) {
    if (this.timelineRun?.playing) this.seekAnimation(this.anim.t);
    const { t } = this.anim, id = this.uid("n"), seconds = this.currentAnimation()?.seconds || 5, from = Math.min(t, Math.max(0, seconds - 0.5)), base = { id, from, to: Math.min(seconds, from + 2), color: "#ffffff", size: "m" };
    let where = null;
    if (arrow) {
      const f = this.anim.pose.features.find((x) => x.id === this.selectedId), geometry = f && this.view.geometryOf(f.id);
      if (!geometry) return showToast("Selecione a peça que a seta vai mostrar.", "info");
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox, top = new THREE.Vector3(0, 0, 1).applyQuaternion(turnOf(f.rotation).invert()), middle = min.clone().add(max).multiplyScalar(0.5), half = max.clone().sub(min).multiplyScalar(0.5);
      // A saída pela face de cima, a partir do meio da peça
      const reach = Math.min(...[0, 1, 2].map((k) => { const d = Math.abs(top.getComponent(k)); return d > 1e-6 ? half.getComponent(k) / d : Infinity; }));
      where = { part: f.id, at: middle.addScaledVector(top, reach).toArray().map((v) => Math.round(v * 1000) / 1000), way: "ne", text: f.name || "" };
    }
    this.anim.note = id;
    this.anim.mark = null;
    this.editAnimation((a) => { a.notes = [...(a.notes || []), { ...base, ...(where || { text: "Legenda", place: "bottom" }) }]; });
  },
  editNote(id, change) { this.editAnimation((a) => { const notes = a.notes || []; a.notes = change ? notes.map((n) => (n.id === id ? { ...n, ...change } : n)) : notes.filter((n) => n.id !== id); }); },
  aimNote(id, hit) {
    const note = this.noteNow(), f = id && this.anim.pose.features.find((x) => x.id === id);
    if (!note || !f || !hit?.point) return showToast("Clique num ponto de uma peça.", "info");
    this.anim.aiming = false;
    const at = new THREE.Vector3(...hit.point).sub(new THREE.Vector3(...f.position)).applyQuaternion(turnOf(f.rotation).invert()).toArray().map((v) => Math.round(v * 1000) / 1000);
    this.editNote(note.id, { part: id, at });
  },
  // Desenha as notas do instante t num quadro. As peças estão onde a tela as mostra
  paintNotesOf(animation, t, pen, w, h, more = {}) {
    if (!animation?.notes?.length) return;
    const shown = new Map((this.timelineRun?.shown || this.anim?.placed || this.model.features).map((f) => [f.id, f]));
    paintNotes(pen, w, h, { notes: animation.notes, t, seconds: animation.seconds, camera: this.view.getCamera(), pointOf: (n) => { const f = shown.get(n.part); return f && f.shown !== false && this.isShown(f) ? inWorld(f, n.at) : null; }, ...more });
  },
  // Na tela, uma folha por cima da cena, refeita quando a câmera ou o cursor andam
  drawNotes() {
    const stage = this.root?.querySelector(".m3d-stage"), animation = this.anim && this.currentAnimation();
    let sheet = stage?.querySelector(".m3d-notes");
    if (!animation?.notes?.length) return sheet?.remove();
    if (!sheet) { sheet = document.createElement("canvas"); sheet.className = "m3d-notes"; stage.appendChild(sheet); }
    if (this.notesView !== this.view) { this.notesView = this.view; this.view.follow(() => this.drawNotes()); }
    const w = stage.clientWidth, h = stage.clientHeight, k = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (sheet.width !== Math.round(w * k) || sheet.height !== Math.round(h * k)) Object.assign(sheet, { width: Math.round(w * k), height: Math.round(h * k) });
    const pen = sheet.getContext("2d");
    pen.setTransform(k, 0, 0, k, 0, 0);
    pen.clearRect(0, 0, w, h);
    this.paintNotesOf(animation, this.anim.t, pen, w, h, { below: (stage.querySelector(".m3d-anim")?.offsetHeight || 0) + 8, picked: this.timelineRun?.playing ? null : this.anim.note });
  },

  /* ---------------- rastro e fantasmas ---------------- */
  // As peças selecionadas ou, sem nenhuma, as primeiras que se mexem
  followed(poses) {
    if (this.selection.length) return this.selection.filter((id) => this.view.geometryOf(id));
    const [first] = poses, out = new Set();
    for (const p of poses) for (const [i, f] of p.features.entries()) { const was = first.features[i]; if (out.size < MANY && (f.position.some((v, k) => Math.abs(v - was.position[k]) > 1e-3) || f.rotation.some((v, k) => Math.abs(v - was.rotation[k]) > 1e-3))) out.add(f.id); }
    return [...out].filter((id) => this.view.geometryOf(id));
  },
  // Poses ao longo da animação, dos passos largos aos finos, até acabar o tempo: um mecanismo pesado fica com o rastro mais grosso
  samplePoses(animation, budget = 120) {
    const count = Math.min(240, Math.round(animation.seconds * animation.fps)), begin = performance.now(), out = new Map();
    for (let step = 16; step >= 1; step /= 2) for (let i = 0; i <= count; i += step) {
      const k = Math.min(i, count);
      if (out.has(k)) continue;
      if (out.size > 16 && performance.now() - begin > budget) return [...out].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const t = (animation.seconds * k) / count;
      out.set(k, { t, features: this.rawPose(animation, this.freeTime(animation, t)).features });
    }
    if (!out.has(count)) out.set(count, { t: animation.seconds, features: this.rawPose(animation, this.freeTime(animation, animation.seconds)).features });
    return [...out].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  },
  // O caminho de cada peça: { id, points: [{ t, at }] }. Segue o meio dela ou, se ela só gira no lugar, um canto
  trails(animation) {
    const poses = this.samplePoses(animation);
    return this.followed(poses).map((id) => {
      const geometry = this.view.geometryOf(id), path = (p) => poses.map(({ t, features }) => ({ t, at: inWorld(features.find((f) => f.id === id), p) })), still = (list) => list.every(({ at }) => at.every((v, k) => Math.abs(v - list[0].at[k]) < 1e-2));
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox, middle = path(min.clone().add(max).multiplyScalar(0.5).toArray());
      return { id, points: still(middle) ? path(max.toArray()) : middle };
    }).filter(({ points }) => points.some(({ at }) => at.some((v, k) => Math.abs(v - points[0].at[k]) > 1e-2)));
  },
  drawTrail() {
    const animation = this.anim?.trail && this.currentAnimation(), before = [], after = [];
    // O caminho só é medido de novo depois de um redesenho (renderAnimation): isto roda a cada quadro tocado
    if (animation && this.trailMemo?.animation !== animation) this.trailMemo = { animation, list: this.trails(animation) };
    if (animation) for (const { points } of this.trailMemo.list) for (let i = 1; i < points.length; i++) (points[i].t <= this.anim.t + 1e-6 ? before : after).push(points[i - 1].at, points[i].at);
    if (!animation && !this.trailShown) return;
    this.trailShown = !!animation;
    this.view.setLines("trail", before.length ? before : null, BEFORE);
    this.view.setLines("trail2", after.length ? after : null, AFTER);
  },
  // Três poses antes do cursor, em azul, e três depois, em laranja
  drawGhosts() {
    const animation = this.anim?.ghosts && !this.timelineRun?.playing && this.currentAnimation();
    if (!animation) { if (this.ghostsShown) this.view.setGhosts([]); this.ghostsShown = false; return; }
    const { t } = this.anim, gap = Math.max(1, Math.round((animation.seconds * animation.fps) / 20)) / animation.fps, list = [], poses = [-3, -2, -1, 0, 1, 2, 3].map((k) => [k, snapTime(animation, t + k * gap)]).filter(([k, at]) => !k || Math.abs(at - t) > (Math.abs(k) - 0.5) * gap).map(([k, at]) => ({ k, features: this.rawPose(animation, this.freeTime(animation, at)).features }));
    for (const id of this.followed(poses)) for (const { k, features } of poses) {
      const f = features.find((x) => x.id === id);
      if (k && f && f.shown !== false && this.isShown(f)) list.push({ id, position: f.position, rotation: f.rotation, color: k < 0 ? BEFORE : AFTER, opacity: 0.3 - 0.07 * Math.abs(k) });
    }
    this.ghostsShown = true;
    this.view.setGhosts(list);
  },
  toggleTrace(kind) { this.anim[kind] = !this.anim[kind]; this.drawTraces(); this.drawAnimation(); },
  drawTraces() {
    if (!this.view?.setGhosts) return;
    this.drawTrail();
    this.drawGhosts();
    this.drawNotes();
  },
});
