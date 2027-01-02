// Montagens e juntas. Cada peça é um componente; a junta prende a peça móvel (child) numa de
// referência (parent) e a posição da móvel passa a sair da junta: ângulo e/ou distância.
import * as THREE from "../../../../vendor/three/three.module.js";

import { animate, builtJoint, groupRecord, idleJoints, isJoint, KEYS, limited, movable, poseOf, round, slideAxes, solve, toLocal, toWorld, TYPES, vec, wouldLoop, angleAbout } from "./joints-solve.js";
import { stopAtContact, touching } from "./contact.js";

// Desenho do movimento que a junta permite, em volta do ponto e do eixo dela
function symbol(type, origin, z, x, size, way = x) {
  const y = z.clone().cross(x);
  const at = (u, v, w) => origin.clone().addScaledVector(x, u).addScaledVector(y, v).addScaledVector(z, w).toArray();
  const lines = [];
  const segment = (a, b) => lines.push(at(...a), at(...b));
  if (type.turn) {
    // Eixo e um arco com ponta de seta
    segment([0, 0, -size * 1.3], [0, 0, size * 1.3]);
    const point = (i) => [size * Math.cos((i / 48) * Math.PI * 2), size * Math.sin((i / 48) * Math.PI * 2), 0];
    for (let i = 0; i < 40; i++) segment(point(i), point(i + 1));
    const [u, v] = point(40), angle = (40 / 48) * Math.PI * 2;
    const back = [Math.sin(angle), -Math.cos(angle)], out = [Math.cos(angle), Math.sin(angle)];
    for (const side of [-1, 1]) segment([u, v, 0], [u + (back[0] + out[0] * side * 0.6) * size * 0.35, v + (back[1] + out[1] * side * 0.6) * size * 0.35, 0]);
  }
  // Seta dupla ao longo de cada direção em que desliza
  const arrow = (d, u, v) => {
    const half = size * 1.8, point = (a, b, c) => origin.clone().addScaledVector(d, a).addScaledVector(u, b).addScaledVector(v, c).toArray();
    lines.push(point(-half, 0, 0), point(half, 0, 0));
    for (const end of [-1, 1]) for (const [b, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) lines.push(point(end * half, 0, 0), point(end * (half - size * 0.45), b * size * 0.25, c * size * 0.25));
  };
  if (type.slide && !type.along) arrow(z, x, y);
  if (type.along) arrow(way, z.clone().cross(way), z);
  if (type.flat) arrow(z.clone().cross(way), way, z);
  if (type.free) {
    // Esfera: mais dois círculos em volta do centro
    for (const [u, v] of [[x, z], [y, z]]) for (let i = 0; i < 48; i++) for (const k of [i, i + 1]) { const t = (k / 48) * Math.PI * 2; lines.push(origin.clone().addScaledVector(u, Math.cos(t) * size).addScaledVector(v, Math.sin(t) * size).toArray()); }
  }
  if (!type.turn && !type.slide) {
    // Fixa: um quadrado travado sobre o ponto
    const r = size * 0.5;
    const corners = [[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]];
    corners.forEach((c, i) => segment(c, corners[(i + 1) % 4]));
    segment(corners[0], corners[2]);
    segment(corners[1], corners[3]);
  }
  return lines;
}

// Ponto e direção da junta. Numa aresta circular vale o centro do círculo e o eixo dele
function anchorOf(spot, bounds, free) {
  const points = spot.kind === "edge" ? spot.ref?.points : null;
  if (points?.length >= 6) {
    const ends = new Map();
    for (const p of points) {
      const key = p.toArray().map((v) => v.toFixed(3)).join();
      ends.set(key, (ends.get(key) || 0) + 1);
    }
    if ([...ends.values()].every((n) => n === 2)) {
      const center = new THREE.Vector3(), normal = new THREE.Vector3();
      let total = 0;
      for (let i = 0; i + 1 < points.length; i += 2) {
        const length = points[i].distanceTo(points[i + 1]);
        center.addScaledVector(points[i].clone().add(points[i + 1]), length / 2);
        total += length;
      }
      center.divideScalar(total);
      for (let i = 0; i + 1 < points.length; i += 2) normal.add(points[i].clone().sub(center).cross(points[i + 1].clone().sub(center)));
      normal.normalize();
      const out = center.clone().sub(vec(bounds.min).add(vec(bounds.max)).multiplyScalar(0.5));
      if (normal.dot(out) < 0) normal.negate();
      return { point: center.toArray(), normal: normal.toArray() };
    }
  }
  // Junta esférica numa face de esfera: o centro dela
  if (free && spot.kind === "face" && spot.ref?.face?.length >= 12) {
    const list = spot.ref.face.map((v) => vec(v.toArray ? v.toArray() : v)), o = list[0], A = new THREE.Matrix4(), rows = Array.from({ length: 4 }, () => [0, 0, 0, 0]), right = [0, 0, 0, 0];
    for (const q of list) {
      const d = q.clone().sub(o), row = [2 * d.x, 2 * d.y, 2 * d.z, 1], w = d.lengthSq();
      row.forEach((a, i) => { right[i] += a * w; row.forEach((c, j) => { rows[i][j] += a * c; }); });
    }
    A.set(...rows.flat());
    if (Math.abs(A.determinant()) > 1e-9) {
      const x = new THREE.Vector4(...right).applyMatrix4(A.invert()), center = new THREE.Vector3(x.x, x.y, x.z).add(o), r = center.distanceTo(o);
      if (list.every((q) => Math.abs(q.distanceTo(center) - r) < Math.max(0.02, r * 0.005))) return { point: center.toArray(), normal: spot.normal };
    }
  }
  return { point: spot.point, normal: spot.normal };
}

Object.assign(window.Model3DStudio, {
  JOINT_TYPES: TYPES,
  JOINT_KEYS: KEYS,
  isJoint,
  realJoints() { return (this.model.joints || []).filter(isJoint); },
  groupRecord,
  jointWay: (joint, parent) => toWorld(parent, joint.a).z.toArray(),
  idleJoints() { return idleJoints(this.model); },
  solveJoints(before) {
    solve(this.model, before);
    if (!before || !this.view || !(this.model.joints || []).some((j) => j.type === "contact" && !j.off)) return;
    // Conjunto de contato: o movimento para onde as peças encostam
    const parts = before.features.filter((f) => this.view.geometryOf(f.id));
    const now = { features: this.model.features, joints: this.model.joints };
    const stopped = stopAtContact({ ...before, features: parts }, now, (id) => this.view.geometryOf(id));
    if (!stopped) return;
    for (const f of this.model.features) { const s = stopped.features.find((i) => i.id === f.id); if (s) Object.assign(f, { position: s.position, rotation: s.rotation }); }
    for (const j of this.model.joints.filter(isJoint)) { const s = stopped.joints.find((i) => i.id === j.id); if (s) for (const key of TYPES[j.type].keys) j[key] = s[key]; }
    showToast("As peças encostaram: o movimento parou no contato.", "info");
  },

  /* ---------------- animação: só na tela, o modelo salvo não muda ---------------- */
  canAnimate() { return (this.model.joints || []).some(movable); },
  // Para gravar: a animação anda por quem grava, e não pelo relógio
  beginRecordJoints() {
    this.stopAnimation(true);
    const joints = this.model.joints.map((j) => ({ ...j })), scratch = { features: this.model.features.map((f) => ({ ...f })), joints };
    this.animation = { scratch, start: new Map(joints.map((j) => [j.id, { ...j }])), since: null, held: null, still: new Map(scratch.features.map((f) => [f.id, f.position.join() + f.rotation.join()])) };
  },
  startAnimation() {
    this.closeTool?.();
    this.stopTimeline?.(true);
    if (this.animation || !(this.model.joints || []).some(movable)) return;
    const joints = this.model.joints.map((j) => ({ ...j }));
    const scratch = { features: this.model.features.map((f) => ({ ...f })), joints };
    this.animation = { scratch, start: new Map(joints.map((j) => [j.id, { ...j }])), since: null, held: null };
    this.animation.still = new Map(scratch.features.map((f) => [f.id, f.position.join() + f.rotation.join()]));
    this.view.attach(null);
    this.view.setJointMarks([]);
    this.renderPlayer();
    const tick = (time) => {
      const run = this.animation;
      if (!run || run.scratch !== scratch) return;
      if (APP.activeTab !== "model3d" || !this.root?.isConnected) return this.stopAnimation(true);
      run.since ??= time;
      this.animationFrame((time - run.since) / 1000);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },

  animationFrame(seconds) {
    const run = this.animation, { scratch, start, still } = run, values = (list) => list.map((j) => ({ ...j }));
    const last = values(scratch.joints);
    animate(scratch.joints, start, seconds);
    solve(scratch);
    if (scratch.joints.some((j) => j.type === "contact" && !j.off)) {
      const geometry = (id) => this.view.geometryOf(id);
      run.free ??= touching(scratch, geometry).length === 0 || !touching({ features: this.model.features, joints: scratch.joints }, geometry).length;
      // Bateu: a cena espera no último quadro livre até o movimento voltar
      if (run.free && touching(scratch, geometry).length) {
        scratch.joints.forEach((j, i) => Object.assign(j, last[i]));
        solve(scratch);
      }
    }
    for (const f of scratch.features) {
      const key = f.position.join() + f.rotation.join();
      if (still.get(f.id) === key) continue;
      still.set(f.id, key);
      this.view.place({ ...f, visible: this.isShown(f) }, this.selection.includes(f.id));
    }
  },

  // restore: devolve as peças ao lugar (um refresh já faz isso sozinho)
  stopAnimation(restore) {
    if (!this.animation) return;
    this.animation = null;
    this.renderPlayer();
    if (!restore) return;
    this.syncScene();
    this.updateJointMarks();
  },

  // Botão de animar no pé da cena, quando há junta que se mexe
  renderPlayer() {
    const stage = this.root?.querySelector(".m3d-stage");
    if (!stage) return;
    let button = stage.querySelector(".m3d-player:not(.keep)"), keep = stage.querySelector(".m3d-player.keep");
    const wanted = !this.sketch && !this.tool && (this.model.joints || []).some(movable);
    if (keep && !(wanted && this.animation)) keep.remove();
    if (!wanted) return button?.remove();
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "m3d-btn m3d-player";
      button.title = "Mostra o movimento das juntas sem alterar o modelo";
      button.addEventListener("click", () => (this.animation ? this.stopAnimation(true) : this.startAnimation()));
      stage.appendChild(button);
    }
    button.textContent = this.animation ? "■ Parar" : "▶ Animar";
    button.classList.toggle("active", !!this.animation);
    if (!this.animation || keep?.isConnected || !this.keepPreview) return;
    keep = document.createElement("button");
    keep.type = "button";
    keep.className = "m3d-btn m3d-player keep";
    keep.textContent = "Transformar em animação";
    keep.title = "Leva este movimento para a linha do tempo, em quadros-chave";
    keep.addEventListener("click", () => this.keepPreview());
    stage.appendChild(keep);
  },

  // Indicador de cada junta na cena: o desenho do movimento e uma etiqueta com o tipo
  updateJointMarks() {
    if (!this.view) return;
    const busy = this.sketch || this.tool?.type === "refine";
    if (busy) this.stopAnimation();
    this.renderPlayer();
    if (this.animation) return;
    const byId = new Map(this.model.features.map((f) => [f.id, f]));
    const items = [];
    const idle = this.idleJoints();
    for (const joint of busy ? [] : this.realJoints()) {
      const parent = byId.get(joint.parent), child = byId.get(joint.child);
      if (!parent || !child || !this.isShown(parent) || !this.isShown(child)) continue;
      const type = TYPES[joint.type], a = toWorld(parent, joint.a);
      const [way, side] = slideAxes(joint, a), origin = a.p.clone().addScaledVector(way, type.slide ? joint.slide || 0 : 0);
      if (type.flat) origin.addScaledVector(side, joint.slide2 || 0);
      const box = this.view.bounds(child.id);
      const size = box ? Math.max(3, Math.min(20, Math.max(...box.max.map((v, i) => v - box.min[i])) * 0.35)) : 8;
      const badge = origin.clone().addScaledVector(a.x, size * 2);
      const value = type.keys.map((key) => `${String(joint[key] || 0).replace(".", ",")}${KEYS[key].unit === "°" ? "°" : " mm"}`).join(" · ");
      items.push({
        color: idle.has(joint.id) ? 0x94a3b8 : 0x34d399, className: "m3d-joint", title: `${joint.name}: clique para editar${idle.has(joint.id) ? " (sem efeito: outra junta ou grupo já prende esta peça)" : ""}`,
        lines: [symbol(type, origin, a.z, a.x, size, way), [origin.toArray(), badge.toArray()]],
        texts: [{
          at: badge.toArray(), text: `${type.label}${value ? ` ${value}` : ""}`,
          icon: `<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${type.icon}"/></svg>`,
        }],
        remove: () => { this.select(child.id); this.togglePanel("props", true); },
      });
    }
    this.view.setJointMarks(items);
  },

  // `built`: a junta sai do lugar em que as peças já estão, sem mover nenhuma
  openJointMenu(id, x, y, built) {
    if (this.model.features.filter((f) => !this.isFlat(f)).length < 2) return showToast("Uma junta precisa de duas peças.", "info");
    const items = Object.entries(TYPES).map(([type, t]) => [type, `${built ? "Como está: " : "Junta "}${t.label.toLowerCase()}`, t.icon]);
    items.push(built ? ["moved", "Voltar às juntas que encostam as peças", "M9 7L4 12l5 5M4 12h16"] : ["built", "Junta como construída (sem mover as peças)", "M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6"]);
    this.openRadial(x, y, items, (type) => {
      if (type === "built" || type === "moved") return this.openJointMenu(id, x, y, type === "built");
      this.setTool({ type: "joint", kind: type, child: id, built, hint: built ? "Clique onde fica o eixo da junta: face, aresta ou vértice de qualquer uma das duas peças · Esc cancela" : "Clique na face, aresta ou vértice DESTA peça que vai encaixar · Esc cancela" });
    }, undefined, false, undefined, built && { back: () => this.openJointMenu(id, x, y) });
  },

  // Primeiro clique: na peça que se move; segundo: na de referência
  jointPick(id, hit) {
    const tool = this.tool;
    const spot = hit?.element?.();
    if (!spot) return;
    const bounds = this.view.bounds(spot.id), free = TYPES[tool.kind].free;
    if (!tool.from) {
      if (!tool.built && spot.id !== tool.child) return;
      tool.from = anchorOf(spot, bounds, free);
      // O eixo já está na outra peça: não falta nada
      if (tool.built && spot.id !== tool.child) return this.addJoint(spot.id, tool.from);
      tool.hint = tool.built ? "Agora clique na outra peça, em qualquer ponto · Esc cancela" : "Agora clique na outra peça, onde ela vai se apoiar · Esc cancela";
      return this.setTool(tool);
    }
    if (spot.id === tool.child) return;
    this.addJoint(spot.id, anchorOf(spot, bounds, free));
  },

  addJoint(parentId, to) {
    const tool = this.tool, joints = this.model.joints || [];
    // A referência não pode depender da própria peça que vai se mover
    if (wouldLoop({ features: this.model.features, joints: joints.filter((j) => j.child !== tool.child) }, parentId, tool.child)) return showToast("Essa peça já depende da outra (ou está no mesmo grupo rígido): a junta formaria um ciclo.", "warning");
    const parent = this.model.features.find((f) => f.id === parentId);
    const child = this.model.features.find((f) => f.id === tool.child);
    const joint = {
      id: this.uid("j"), type: tool.kind, parent: parent.id, child: child.id,
      name: `${TYPES[tool.kind].label} ${joints.filter((j) => j.type === tool.kind).length + 1}`,
      base: 0, angle: 0, slide: 0,
    };
    if (tool.built) Object.assign(joint, builtJoint(parent, child, tool.from.point, tool.from.normal), { built: true });
    else {
      Object.assign(joint, { a: toLocal(parent, to.point, to.normal), b: toLocal(child, tool.from.point, tool.from.normal) });
      // Começa girada o mínimo possível em relação a como a peça já está
      joint.base = round(angleAbout(toWorld(parent, joint.a).x, toWorld(child, joint.b).x, toWorld(parent, joint.a).z));
    }
    this.setTool(null);
    this.selection = [child.id];
    this.change(() => { this.model.joints = [...joints.filter((j) => j.child !== child.id), joint]; });
    this.togglePanel("props", true);
  },

  setJoint(id, key, value) {
    if (this.anim && this.poseJoint(id, key, value)) return;
    this.change(() => {
      const joint = (this.model.joints || []).find((j) => j.id === id);
      if (!joint) return;
      if (key === "still") joint.still = !value;
      else if (key === "flip") joint.a.z = joint.a.z.map((v) => -v || 0);
      else if (key === "remove") this.model.joints = this.model.joints.filter((j) => j !== joint);
      else {
        const number = parseFloat(String(value).replace(",", "."));
        if (Number.isFinite(number) && (key !== "period" || number > 0)) joint[key] = round(number);
        else delete joint[key];
        for (const k of TYPES[joint.type].keys) joint[k] = round(limited(joint, k, joint[k] || 0));
      }
    });
    this.refresh();
  },

  // Bloco da junta nas Propriedades da peça móvel
  jointHTML(f) {
    const joint = this.realJoints().find((j) => j.child === f.id);
    if (!joint) return this.relationsHTML(f);
    const type = TYPES[joint.type];
    const parent = this.model.features.find((i) => i.id === joint.parent);
    const field = (key, label) => `<label><span>${label}</span><input class="m3d-field" type="number" step="any" data-joint="${joint.id}" data-joint-key="${key}" value="${joint[key] ?? ""}"></label>`;
    return `<h4>Junta ${type.label.toLowerCase()}</h4>
      <p>Presa em “${escapeHtml(parent?.name || "?")}”${joint.built ? ", como construída" : ""}.${this.idleJoints().has(joint.id) ? " Sem efeito: outra junta ou um grupo rígido já prende esta peça." : ""}</p>
      ${type.along ? field("way", "Direção (°)") : ""}
      ${type.keys.map((key) => `${field(key, `${type.along && key === "slide" && type.flat ? "Distância X" : KEYS[key].label} (${KEYS[key].unit})`)}${field(KEYS[key].min, "Mínimo")}${field(KEYS[key].max, "Máximo")}`).join("")}
      ${type.keys.length ? `<h4>Animação</h4>
      <label><span>Participa</span><input type="checkbox" data-joint="${joint.id}" data-joint-key="still" ${joint.still ? "" : "checked"}></label>
      ${field("period", "Ciclo (s)")}` : ""}
      <div class="m3d-actions"><button type="button" class="m3d-btn" data-joint="${joint.id}" data-joint-key="flip">Inverter lado</button>
      <button type="button" class="m3d-btn danger" data-joint="${joint.id}" data-joint-key="remove">Remover junta</button></div>${this.relationsHTML(f)}`;
  },

  // Lista das juntas na janela Peças: clicar escolhe a peça móvel
  jointsHTML() {
    const name = (id) => escapeHtml(this.model.features.find((f) => f.id === id)?.name || "?");
    const joints = this.realJoints(), others = this.relationsList();
    if (!joints.length) return others;
    return `<h4>Juntas</h4>${joints.map((j) => `<div class="m3d-row"><button type="button" class="m3d-row-name" data-joint-pick="${j.child}" title="${name(j.child)} presa em ${name(j.parent)}">${escapeHtml(j.name)} · ${name(j.child)} → ${name(j.parent)}</button></div>`).join("")}${others}`;
  },

  bindJoints(root) {
    root.addEventListener("change", (e) => {
      const d = e.target.dataset;
      if (d.relationField) this.setRelation(d.relation, d.relationField, e.target);
      else if (d.joint) this.setJoint(d.joint, d.jointKey, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") this.stopAnimation(true); });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b?.dataset.jointPick) this.select(b.dataset.jointPick);
      else if (b?.dataset.relation) this.relationAction(b.dataset.relation, b.dataset.do);
      else if (b?.dataset.joint) this.setJoint(b.dataset.joint, b.dataset.jointKey);
    });
  },

  /* ---------------- montagem: outro modelo como componente ---------------- */
  otherModels() {
    return this.models.filter((m) => m !== this.model && (this.canInsert?.(m) ?? true) && m.features.some((f) => !this.isFlat(f) && f.visible !== false));
  },

  // O modelo inteiro como uma peça só (grupo), com cópias das peças visíveis
  componentOf(source, op = "group") {
    const parts = structuredClone(source.features.filter((f) => !this.isFlat(f) && f.visible !== false));
    // As contas citam peças do outro modelo: vêm só os valores
    const plain = (list) => list.forEach((f) => { delete f.expr; if (f.children) plain(f.children); });
    plain(parts);
    for (const f of parts) f.id = this.uid("f");
    return this.groupOf(parts, op);
  },

  // Janela de escolha com a prévia de cada modelo
  openComponentMenu(x, y) {
    const models = this.otherModels();
    if (!models.length) return showToast("Não há outro modelo com peças para inserir.", "info");
    this.closeComponentMenu();
    const box = document.createElement("div");
    box.className = "m3d-picker";
    box.innerHTML = `<header><strong>Inserir outro modelo</strong><button type="button" class="m3d-btn" aria-label="Fechar">✕</button></header>
      <div class="m3d-picker-list">${models.map((m) => `<button type="button" class="m3d-picker-card" data-model="${m.model_id}">
        <span class="m3d-picker-view">Gerando prévia…</span><span class="m3d-picker-name">${escapeHtml(m.name)}</span></button>`).join("")}</div>
      <label class="m3d-picker-link" title="Mudou no arquivo de origem? A peça daqui avisa e se atualiza"><input type="checkbox" data-linked checked> Manter vínculo com o modelo de origem</label>`;
    box.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.target.closest("button");
      if (!button) return;
      const linked = box.querySelector("[data-linked]").checked;
      this.closeComponentMenu();
      if (button.dataset.model) this.insertComponent(button.dataset.model, linked);
    });
    this.root.appendChild(box);
    const area = this.root.getBoundingClientRect(), size = box.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(area.width - size.width - 8, x - area.left - size.width / 2))}px`;
    box.style.top = `${Math.max(8, Math.min(area.height - size.height - 8, y - area.top - size.height / 2))}px`;
    const outside = (e) => { if (!box.contains(e.target)) this.closeComponentMenu(); };
    const escape = (e) => { if (e.key === "Escape") this.closeComponentMenu(); };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    this.closeComponentMenu = () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
      box.remove();
      this.closeComponentMenu = () => {};
    };
    this.drawPreviews(box, models);
  },
  closeComponentMenu() {},

  async drawPreviews(box, models) {
    for (const source of models) {
      if (!box.isConnected) return;
      const view = box.querySelector(`[data-model="${source.model_id}"] .m3d-picker-view`);
      try {
        const feature = this.componentOf(source);
        const data = await this.call("mesh", { feature, meshes: source.meshes || {} });
        view.innerHTML = `<img alt="" draggable="false" src="${this.drawSolid(data, [0, 0, 0], feature.hole, 240)}">`;
      } catch {
        view.textContent = "Sem prévia";
      }
    }
  },

  insertComponent(modelId, linked) {
    const source = this.models.find((m) => m.model_id === modelId);
    if (!source?.features.some((f) => !this.isFlat(f) && f.visible !== false) || !(this.canInsert?.(source) ?? true)) return;
    // Arquivos STL importados acompanham as peças
    if (source.meshes) this.model.meshes = { ...source.meshes, ...this.model.meshes };
    const group = this.componentOf(source, linked ? "component" : "group");
    if (linked) group.source = this.sourceMark(source, group);
    group.name = this.model.features.some((f) => f.name === source.name) ? `${source.name} ${this.model.features.length + 1}` : source.name;
    // Ao lado do que já existe, para não nascer por cima
    const right = Math.max(-Infinity, ...this.model.features.map((f) => this.view.bounds(f.id)?.max[0] ?? -Infinity));
    if (Number.isFinite(right)) group.position[0] = round(right + 30);
    this.selection = [group.id];
    this.change((list) => list.push(group));
  },
});
