// Montagens e juntas. Cada peça é um componente; a junta prende a peça móvel (child) numa de
// referência (parent) e a posição da móvel passa a sair da junta: ângulo e/ou distância.
import * as THREE from "../../vendor/three/three.module.js";

const TYPES = {
  rigid: { label: "Fixa", icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z" },
  revolute: { label: "Revolução", turn: true, icon: "M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5M12 12h.01" },
  slider: { label: "Deslizante", slide: true, icon: "M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" },
  cylindrical: { label: "Cilíndrica", turn: true, slide: true, icon: "M7 6c0-4 10-4 10 0v12c0 4-10 4-10 0zM7 6c0 4 10 4 10 0M9 14h6" },
};

const round = (v) => Math.round(v * 1000) / 1000 || 0;
const vec = (a) => new THREE.Vector3(...a);
const RAD = THREE.MathUtils.degToRad, DEG = THREE.MathUtils.radToDeg;

const matrixOf = (f) => new THREE.Matrix4().compose(vec(f.position),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(RAD))),
  new THREE.Vector3(f.mirror ? -1 : 1, 1, 1));

// Referência guardada nos eixos da peça: ponto p, eixo z e direção x
const toWorld = (f, frame) => {
  const m = matrixOf(f), linear = new THREE.Matrix3().setFromMatrix4(m);
  return {
    p: vec(frame.p).applyMatrix4(m),
    z: vec(frame.z).applyMatrix3(linear).normalize(),
    x: vec(frame.x).applyMatrix3(linear).normalize(),
  };
};
const toLocal = (f, point, normal) => {
  const inverse = matrixOf(f).invert();
  const z = vec(normal).normalize().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse)).normalize();
  const x = new THREE.Vector3(Math.abs(z.x) < 0.9 ? 1 : 0, Math.abs(z.x) < 0.9 ? 0 : 1, 0);
  x.addScaledVector(z, -x.dot(z)).normalize();
  const list = (v) => v.toArray().map((n) => Math.round(n * 1e6) / 1e6 || 0);
  return { p: list(vec(point).applyMatrix4(inverse)), z: list(z), x: list(x) };
};

// Ângulo de a até b, girando em torno de axis
const angleAbout = (a, b, axis) => {
  const flat = b.clone().addScaledVector(axis, -b.dot(axis)).normalize();
  return DEG(Math.atan2(a.clone().cross(flat).dot(axis), a.dot(flat)));
};
const limit = (v, joint) => Math.min(joint.max ?? Infinity, Math.max(joint.min ?? -Infinity, v));

// Posição e rotação da peça móvel: as duas faces encostam (eixos z opostos)
const poseOf = (parent, child, joint) => {
  const a = toWorld(parent, joint.a), type = TYPES[joint.type];
  const z = a.z.clone().negate();
  const x = a.x.clone().applyAxisAngle(a.z, RAD(joint.base + (type.turn ? joint.angle : 0)));
  const origin = a.p.clone().addScaledVector(a.z, type.slide ? joint.slide : 0);
  const flip = new THREE.Vector3(child.mirror ? -1 : 1, 1, 1);
  const zl = vec(joint.b.z).multiply(flip), xl = vec(joint.b.x).multiply(flip);
  const world = new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z);
  const local = new THREE.Matrix4().makeBasis(xl, zl.clone().cross(xl), zl);
  const rotation = world.multiply(local.transpose());
  const position = origin.sub(vec(joint.b.p).multiply(flip).applyMatrix4(rotation));
  const e = new THREE.Euler().setFromRotationMatrix(rotation);
  return { position: position.toArray().map(round), rotation: [e.x, e.y, e.z].map((r) => round(DEG(r))) };
};

// A peça móvel foi arrastada: o movimento vira ângulo e distância da junta (o resto é descartado)
const absorb = (parent, child, joint) => {
  const a = toWorld(parent, joint.a), b = toWorld(child, joint.b), type = TYPES[joint.type];
  if (type.slide) joint.slide = round(limit(b.p.clone().sub(a.p).dot(a.z), { min: joint.slideMin, max: joint.slideMax }));
  if (type.turn) {
    const angle = angleAbout(a.x, b.x, a.z) - joint.base;
    joint.angle = round(limit(((angle + 540) % 360) - 180, joint));
  }
};

const poseKey = (f) => JSON.stringify([f.position, f.rotation, !!f.mirror]);

// Recoloca todas as peças móveis, das referências para as pontas. `before` é o estado anterior à mudança
function solve(model, before) {
  if (!model.joints?.length) return;
  const byId = new Map(model.features.map((f) => [f.id, f]));
  // Um acabamento (filete, casca...) troca a peça por outra que a guarda: a junta vai junto
  const wrapper = (id) => model.features.find((f) => f.type !== "group" && f.children?.some((c) => c.id === id));
  for (const joint of model.joints) {
    for (const end of ["parent", "child"]) if (!byId.has(joint[end])) joint[end] = wrapper(joint[end])?.id || joint[end];
  }
  model.joints = model.joints.filter((j) => byId.has(j.parent) && byId.has(j.child));
  const old = new Map((before?.features || []).map((f) => [f.id, f]));
  const oldJoints = new Map((before?.joints || []).map((j) => [j.id, JSON.stringify(j)]));
  const done = new Set();
  const place = (joint) => {
    if (done.has(joint.id)) return;
    done.add(joint.id);
    const above = model.joints.find((j) => j.child === joint.parent);
    if (above) place(above);
    const parent = byId.get(joint.parent), child = byId.get(joint.child);
    const was = old.get(child.id), base = old.get(parent.id);
    if (was && base && poseKey(was) !== poseKey(child) && poseKey(base) === poseKey(parent) && oldJoints.get(joint.id) === JSON.stringify(joint)) absorb(parent, child, joint);
    Object.assign(child, poseOf(parent, child, joint));
  };
  model.joints.forEach(place);
}

// Desenho do movimento que a junta permite, em volta do ponto e do eixo dela
function symbol(type, origin, z, x, size) {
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
  if (type.slide) {
    // Seta dupla ao longo do eixo
    const half = size * 1.8;
    segment([0, 0, -half], [0, 0, half]);
    for (const end of [-1, 1]) {
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) segment([0, 0, end * half], [u * size * 0.25, v * size * 0.25, end * (half - size * 0.45)]);
    }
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

// Faixa percorrida na animação. Sem limites, o giro é contínuo e o deslize vai de 0 a 20 mm
const span = (min, max, size) => (min === undefined && max === undefined ? [0, size] : [min ?? max - size, max ?? min + size]);
// Vaivém suave entre os extremos, começando de onde a junta está
const swing = ([low, high], now, cycles) => {
  if (high === low) return low;
  const start = Math.acos(1 - 2 * Math.min(1, Math.max(0, (now - low) / (high - low))));
  return low + ((high - low) * (1 - Math.cos(start + cycles * Math.PI * 2))) / 2;
};
const poseValues = (joint, start, seconds) => {
  const type = TYPES[joint.type], cycles = seconds / (joint.period || 4);
  if (type.turn) {
    joint.angle = joint.min === undefined && joint.max === undefined
      ? (start.angle + cycles * 360) % 360
      : swing(span(joint.min, joint.max, 90), start.angle, cycles);
  }
  if (type.slide) joint.slide = swing(span(joint.slideMin, joint.slideMax, 20), start.slide, cycles);
};
const movable = (joint) => (TYPES[joint.type].turn || TYPES[joint.type].slide) && !joint.still;

// Ponto e direção da junta. Numa aresta circular vale o centro do círculo e o eixo dele
function anchorOf(spot, bounds) {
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
  return { point: spot.point, normal: spot.normal };
}

Object.assign(window.Model3DStudio, {
  JOINT_TYPES: TYPES,
  solveJoints(before) { solve(this.model, before); },

  /* ---------------- animação: só na tela, o modelo salvo não muda ---------------- */
  startAnimation() {
    if (this.animation || !(this.model.joints || []).some(movable)) return;
    const joints = this.model.joints.map((j) => ({ ...j }));
    const scratch = { features: this.model.features.map((f) => ({ ...f })), joints };
    this.animation = { scratch, start: new Map(joints.map((j) => [j.id, { angle: j.angle || 0, slide: j.slide || 0 }])), since: null };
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
    const { scratch, start } = this.animation;
    for (const joint of scratch.joints) if (movable(joint)) poseValues(joint, start.get(joint.id), seconds);
    solve(scratch);
    const children = new Set(scratch.joints.map((j) => j.child));
    for (const f of scratch.features) if (children.has(f.id)) this.view.place({ ...f, visible: this.isShown(f) }, this.selection.includes(f.id));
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
    let button = stage.querySelector(".m3d-player");
    const wanted = !this.sketch && !this.tool && (this.model.joints || []).some(movable);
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
    for (const joint of busy ? [] : this.model.joints || []) {
      const parent = byId.get(joint.parent), child = byId.get(joint.child);
      if (!parent || !child || !this.isShown(parent) || !this.isShown(child)) continue;
      const type = TYPES[joint.type], a = toWorld(parent, joint.a);
      const origin = a.p.clone().addScaledVector(a.z, type.slide ? joint.slide : 0);
      const box = this.view.bounds(child.id);
      const size = box ? Math.max(3, Math.min(20, Math.max(...box.max.map((v, i) => v - box.min[i])) * 0.35)) : 8;
      const badge = origin.clone().addScaledVector(a.x, size * 2);
      const value = [type.turn ? `${String(joint.angle).replace(".", ",")}°` : "", type.slide ? `${String(joint.slide).replace(".", ",")} mm` : ""].filter(Boolean).join(" · ");
      items.push({
        color: 0x34d399, className: "m3d-joint", title: `${joint.name}: clique para editar`,
        lines: [symbol(type, origin, a.z, a.x, size), [origin.toArray(), badge.toArray()]],
        texts: [{
          at: badge.toArray(), text: `${type.label}${value ? ` ${value}` : ""}`,
          icon: `<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${type.icon}"/></svg>`,
        }],
        remove: () => { this.select(child.id); this.togglePanel("props", true); },
      });
    }
    this.view.setJointMarks(items);
  },

  openJointMenu(id, x, y) {
    if (this.model.features.filter((f) => !this.isFlat(f)).length < 2) return showToast("Uma junta precisa de duas peças.", "info");
    this.openRadial(x, y, Object.entries(TYPES).map(([type, t]) => [type, `Junta ${t.label.toLowerCase()}`, t.icon]),
      (type) => this.setTool({ type: "joint", kind: type, child: id, hint: "Clique na face, aresta ou vértice DESTA peça que vai encaixar · Esc cancela" }));
  },

  // Primeiro clique: na peça que se move; segundo: na de referência
  jointPick(id, hit) {
    const tool = this.tool;
    const spot = hit?.element?.();
    if (!spot) return;
    const bounds = this.view.bounds(spot.id);
    if (!tool.from) {
      if (spot.id !== tool.child) return;
      tool.from = anchorOf(spot, bounds);
      tool.hint = "Agora clique na outra peça, onde ela vai se apoiar · Esc cancela";
      return this.setTool(tool);
    }
    if (spot.id === tool.child) return;
    const joints = this.model.joints || [];
    // A referência não pode depender da própria peça que vai se mover
    for (let j = joints.find((i) => i.child === spot.id); j; j = joints.find((i) => i.child === j.parent)) {
      if (j.parent === tool.child) return showToast("Essa peça já depende da outra: a junta formaria um ciclo.", "warning");
    }
    const parent = this.model.features.find((f) => f.id === spot.id);
    const child = this.model.features.find((f) => f.id === tool.child);
    const to = anchorOf(spot, bounds);
    const joint = {
      id: this.uid("j"), type: tool.kind, parent: parent.id, child: child.id,
      name: `${TYPES[tool.kind].label} ${joints.filter((j) => j.type === tool.kind).length + 1}`,
      a: toLocal(parent, to.point, to.normal), b: toLocal(child, tool.from.point, tool.from.normal),
      base: 0, angle: 0, slide: 0,
    };
    // Começa girada o mínimo possível em relação a como a peça já está
    joint.base = round(angleAbout(toWorld(parent, joint.a).x, toWorld(child, joint.b).x, toWorld(parent, joint.a).z));
    this.setTool(null);
    this.selection = [child.id];
    this.change(() => { this.model.joints = [...joints.filter((j) => j.child !== child.id), joint]; });
    this.togglePanel("props", true);
  },

  setJoint(id, key, value) {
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
        joint.angle = round(limit(joint.angle || 0, joint));
        joint.slide = round(limit(joint.slide || 0, { min: joint.slideMin, max: joint.slideMax }));
      }
    });
    this.refresh();
  },

  // Bloco da junta nas Propriedades da peça móvel
  jointHTML(f) {
    const joint = (this.model.joints || []).find((j) => j.child === f.id);
    if (!joint) return "";
    const type = TYPES[joint.type];
    const parent = this.model.features.find((i) => i.id === joint.parent);
    const field = (key, label) => `<label><span>${label}</span><input class="m3d-field" type="number" step="any" data-joint="${joint.id}" data-joint-key="${key}" value="${joint[key] ?? ""}"></label>`;
    return `<h4>Junta ${type.label.toLowerCase()}</h4>
      <p>Presa em “${escapeHtml(parent?.name || "?")}”.</p>
      ${type.turn ? `${field("angle", "Ângulo (°)")}${field("min", "Mínimo")}${field("max", "Máximo")}` : ""}
      ${type.slide ? `${field("slide", "Distância (mm)")}${field("slideMin", "Mínimo")}${field("slideMax", "Máximo")}` : ""}
      ${type.turn || type.slide ? `<h4>Animação</h4>
      <label><span>Participa</span><input type="checkbox" data-joint="${joint.id}" data-joint-key="still" ${joint.still ? "" : "checked"}></label>
      ${field("period", "Ciclo (s)")}` : ""}
      <div class="m3d-actions"><button type="button" class="m3d-btn" data-joint="${joint.id}" data-joint-key="flip">Inverter lado</button>
      <button type="button" class="m3d-btn danger" data-joint="${joint.id}" data-joint-key="remove">Remover junta</button></div>`;
  },

  // Lista das juntas na janela Peças: clicar escolhe a peça móvel
  jointsHTML() {
    const name = (id) => escapeHtml(this.model.features.find((f) => f.id === id)?.name || "?");
    const joints = this.model.joints || [];
    if (!joints.length) return "";
    return `<h4>Juntas</h4>${joints.map((j) => `<div class="m3d-row"><button type="button" class="m3d-row-name" data-joint-pick="${j.child}" title="${name(j.child)} presa em ${name(j.parent)}">${escapeHtml(j.name)} · ${name(j.child)} → ${name(j.parent)}</button></div>`).join("")}`;
  },

  bindJoints(root) {
    root.addEventListener("change", (e) => {
      const d = e.target.dataset;
      if (d.joint) this.setJoint(d.joint, d.jointKey, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") this.stopAnimation(true); });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b?.dataset.jointPick) this.select(b.dataset.jointPick);
      else if (b?.dataset.joint) this.setJoint(b.dataset.joint, b.dataset.jointKey);
    });
  },

  /* ---------------- montagem: outro modelo como componente ---------------- */
  otherModels() {
    return this.models.filter((m) => m !== this.model && m.features.some((f) => !this.isFlat(f) && f.visible !== false));
  },

  // O modelo inteiro como uma peça só (grupo), com cópias das peças visíveis
  componentOf(source) {
    const parts = structuredClone(source.features.filter((f) => !this.isFlat(f) && f.visible !== false));
    // As contas citam peças do outro modelo: vêm só os valores
    const plain = (list) => list.forEach((f) => { delete f.expr; if (f.children) plain(f.children); });
    plain(parts);
    for (const f of parts) f.id = this.uid("f");
    return this.groupOf(parts, "group");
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
        <span class="m3d-picker-view">Gerando prévia…</span><span class="m3d-picker-name">${escapeHtml(m.name)}</span></button>`).join("")}</div>`;
    box.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.target.closest("button");
      if (!button) return;
      this.closeComponentMenu();
      if (button.dataset.model) this.insertComponent(button.dataset.model);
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

  insertComponent(modelId) {
    const source = this.models.find((m) => m.model_id === modelId);
    if (!source?.features.some((f) => !this.isFlat(f) && f.visible !== false)) return;
    // Arquivos STL importados acompanham as peças
    if (source.meshes) this.model.meshes = { ...source.meshes, ...this.model.meshes };
    const group = this.componentOf(source);
    group.name = this.model.features.some((f) => f.name === source.name) ? `${source.name} ${this.model.features.length + 1}` : source.name;
    // Ao lado do que já existe, para não nascer por cima
    const right = Math.max(-Infinity, ...this.model.features.map((f) => this.view.bounds(f.id)?.max[0] ?? -Infinity));
    if (Number.isFinite(right)) group.position[0] = round(right + 30);
    this.selection = [group.id];
    this.change((list) => list.push(group));
  },
});
