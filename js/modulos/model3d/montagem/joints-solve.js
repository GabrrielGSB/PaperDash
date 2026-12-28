// Contas das juntas, sem tela: onde cada peça fica, os grupos rígidos e os vínculos entre movimentos.
// Tudo mora em model.joints: juntas (type de TYPES), { type: "group" }, { type: "link" } e { type: "contact" }.
import * as THREE from "../../../../vendor/three/three.module.js";

// turn: gira no eixo z da face; slide: desliza (along: em z ou no plano da face); flat: no plano, em x e y; free: gira para todo lado
export const TYPES = {
  rigid: { label: "Fixa", keys: [], icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z" },
  revolute: { label: "Revolução", turn: true, keys: ["angle"], icon: "M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5M12 12h.01" },
  slider: { label: "Deslizante", slide: true, keys: ["slide"], icon: "M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" },
  cylindrical: { label: "Cilíndrica", turn: true, slide: true, keys: ["angle", "slide"], icon: "M7 6c0-4 10-4 10 0v12c0 4-10 4-10 0zM7 6c0 4 10 4 10 0M9 14h6" },
  pinslot: { label: "Pino-ranhura", turn: true, slide: true, along: "x", keys: ["angle", "slide"], icon: "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM9 12a2 2 0 1 0 .01 0M14 12h4" },
  planar: { label: "Planar", turn: true, slide: true, along: "x", flat: true, keys: ["slide", "slide2", "angle"], icon: "M3 16l6-9h12l-6 9zM12 12V4M9.500 6L12 3.500 14.500 6" },
  ball: { label: "Esférica", turn: true, free: true, keys: ["tilt", "tilt2", "angle"], icon: "M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M5 19a9.500 9.500 0 0 1-1-12M19 19a9.500 9.500 0 0 0 1-12" },
};
// Cada movimento: rótulo, unidade e os nomes dos limites
export const KEYS = {
  angle: { label: "Ângulo", unit: "°", min: "min", max: "max" },
  slide: { label: "Distância", unit: "mm", min: "slideMin", max: "slideMax" },
  slide2: { label: "Distância Y", unit: "mm", min: "slide2Min", max: "slide2Max" },
  tilt: { label: "Inclinação X", unit: "°", min: "tiltMin", max: "tiltMax" },
  tilt2: { label: "Inclinação Y", unit: "°", min: "tilt2Min", max: "tilt2Max" },
};
export const isJoint = (j) => !!TYPES[j.type];

// O modelo guarda milésimos; as contas de movimento com forças pedem mais casas
let grain = 1000;
export const precise = (on) => { grain = on ? 1e10 : 1000; };
export const round = (v) => Math.round(v * grain) / grain || 0;
const fine = (v) => Math.round(v * 1e6) / 1e6 || 0;
export const vec = (a) => new THREE.Vector3(...a);
const RAD = THREE.MathUtils.degToRad, DEG = THREE.MathUtils.radToDeg;

const rigidOf = (f) => new THREE.Matrix4().compose(vec(f.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(RAD))), new THREE.Vector3(1, 1, 1));
const matrixOf = (f) => (f.mirror ? rigidOf(f).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)) : rigidOf(f));
const poseFrom = (m) => {
  const e = new THREE.Euler().setFromRotationMatrix(m), p = new THREE.Vector3().setFromMatrixPosition(m);
  return { position: p.toArray().map(round), rotation: [e.x, e.y, e.z].map((r) => round(DEG(r))) };
};

// Referência guardada nos eixos da peça: ponto p, eixo z e direção x
export const toWorld = (f, frame) => {
  const m = matrixOf(f), linear = new THREE.Matrix3().setFromMatrix4(m);
  return {
    p: vec(frame.p).applyMatrix4(m),
    z: vec(frame.z).applyMatrix3(linear).normalize(),
    x: vec(frame.x).applyMatrix3(linear).normalize(),
  };
};
export const toLocal = (f, point, normal) => {
  const inverse = matrixOf(f).invert();
  const z = vec(normal).normalize().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse)).normalize();
  const x = new THREE.Vector3(Math.abs(z.x) < 0.9 ? 1 : 0, Math.abs(z.x) < 0.9 ? 0 : 1, 0);
  x.addScaledVector(z, -x.dot(z)).normalize();
  const list = (v) => v.toArray().map(fine);
  return { p: list(vec(point).applyMatrix4(inverse)), z: list(z), x: list(x) };
};

// Ângulo de a até b, girando em torno de axis
export const angleAbout = (a, b, axis) => {
  const flat = b.clone().addScaledVector(axis, -b.dot(axis)).normalize();
  return DEG(Math.atan2(a.clone().cross(flat).dot(axis), a.dot(flat)));
};
export const limited = (joint, key, v) => Math.min(joint[KEYS[key].max] ?? Infinity, Math.max(joint[KEYS[key].min] ?? -Infinity, v));

// Eixos em que a junta desliza, na peça de referência. `way`: direção do rasgo no plano da face
export const slideAxes = (joint, a) => {
  if (!TYPES[joint.type].along) return [a.z.clone(), null];
  const x = a.x.clone().applyAxisAngle(a.z, RAD(joint.way || 0));
  return [x, a.z.clone().cross(x)];
};

// Posição e rotação da peça móvel: as duas faces encostam (eixos z opostos)
export const poseOf = (parent, child, joint) => {
  const a = toWorld(parent, joint.a), type = TYPES[joint.type];
  const z = a.z.clone().negate();
  const x = a.x.clone().applyAxisAngle(a.z, RAD(joint.base + (type.turn && !type.free ? joint.angle || 0 : 0)));
  if (type.free) {
    // Gira nos eixos da referência: X, Y e o da face
    const axes = new THREE.Matrix4().makeBasis(a.x, a.z.clone().cross(a.x), a.z);
    const turn = axes.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(RAD(joint.tilt || 0), RAD(joint.tilt2 || 0), RAD(joint.angle || 0)))).multiply(axes.clone().transpose());
    z.applyMatrix4(turn);
    x.applyMatrix4(turn);
  }
  const [u, v] = slideAxes(joint, a);
  const origin = a.p.clone().addScaledVector(u, type.slide ? joint.slide || 0 : 0);
  if (type.flat) origin.addScaledVector(v, joint.slide2 || 0);
  const flip = new THREE.Vector3(child.mirror ? -1 : 1, 1, 1);
  const zl = vec(joint.b.z).multiply(flip), xl = vec(joint.b.x).multiply(flip);
  const world = new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z);
  const local = new THREE.Matrix4().makeBasis(xl, zl.clone().cross(xl), zl);
  const rotation = world.multiply(local.transpose());
  const position = origin.sub(vec(joint.b.p).multiply(flip).applyMatrix4(rotation));
  const e = new THREE.Euler().setFromRotationMatrix(rotation);
  return { position: position.toArray().map(round), rotation: [e.x, e.y, e.z].map((r) => round(DEG(r))) };
};

// A peça móvel foi arrastada: o movimento vira os valores da junta (o resto é descartado)
// `turns`: conta as voltas inteiras (a junta move outra por um vínculo)
export const absorb = (parent, child, joint, turns) => {
  const a = toWorld(parent, joint.a), b = toWorld(child, joint.b), type = TYPES[joint.type];
  const [u, v] = slideAxes(joint, a), off = b.p.clone().sub(a.p);
  if (type.slide) joint.slide = round(limited(joint, "slide", off.dot(u)));
  if (type.flat) joint.slide2 = round(limited(joint, "slide2", off.dot(v)));
  if (type.free) {
    const axes = new THREE.Matrix4().makeBasis(a.x, a.z.clone().cross(a.x), a.z);
    const x0 = a.x.clone().applyAxisAngle(a.z, RAD(joint.base)), z0 = a.z.clone().negate();
    const before = new THREE.Matrix4().makeBasis(x0, z0.clone().cross(x0), z0), now = new THREE.Matrix4().makeBasis(b.x, b.z.clone().cross(b.x), b.z);
    const turn = axes.clone().transpose().multiply(now.multiply(before.transpose())).multiply(axes);
    const e = new THREE.Euler().setFromRotationMatrix(turn);
    [["tilt", e.x], ["tilt2", e.y], ["angle", e.z]].forEach(([key, r]) => { joint[key] = round(limited(joint, key, DEG(r))); });
  } else if (type.turn) {
    let angle = angleAbout(a.x, b.x, a.z) - joint.base;
    if (turns) { const old = joint.angle || 0; angle = old + ((((angle - old) % 360) + 540) % 360) - 180; } else angle = ((angle + 540) % 360) - 180;
    joint.angle = round(limited(joint, "angle", angle));
  }
};

const poseKey = (f) => JSON.stringify([f.position, f.rotation, !!f.mirror]);

// Junta criada com as peças onde estão: o encaixe sai do lugar em que elas já se encontram
export const builtJoint = (parent, child, point, normal) => {
  const a = toLocal(parent, point, normal), b = toLocal(child, point, normal.map((v) => -v)), pa = toWorld(parent, a), pb = toWorld(child, b);
  return { a, b, base: round(angleAbout(pa.x, pb.x, pa.z)) };
};
export const groupRecord = (features) => features.map((f) => ({ id: f.id, m: rigidOf(f).elements.map(fine) }));

// Peças que andam como uma só: corpo → { ids, rest: id → lugar da peça no corpo }
function bodiesOf(model) {
  const of = new Map();
  for (const f of model.features) of.set(f.id, { rest: new Map([[f.id, new THREE.Matrix4()]]) });
  for (const g of model.joints.filter((j) => j.type === "group")) {
    const parts = g.parts.filter((p) => of.has(p.id));
    if (parts.length < 2) continue;
    const matrix = (p) => new THREE.Matrix4().fromArray(p.m), first = of.get(parts[0].id);
    // Tudo passa para o sistema do corpo da primeira peça
    const shift = first.rest.get(parts[0].id).clone().multiply(matrix(parts[0]).invert());
    for (const part of parts.slice(1)) {
      const other = of.get(part.id);
      if (other === first) continue;
      const move = shift.clone().multiply(matrix(part)).multiply(other.rest.get(part.id).clone().invert());
      for (const [id, rest] of other.rest) { first.rest.set(id, move.clone().multiply(rest)); of.set(id, first); }
    }
  }
  return of;
}

// Valores dos vínculos: engrenagens (ângulo → ângulo), fuso (ângulo → distância)…
export const linkValue = (link, value) => round(value * link.ratio + (link.offset || 0));
const backValue = (link, value) => round((value - (link.offset || 0)) / link.ratio);
function followLinks(model, oldJoints) {
  const byId = new Map(model.joints.map((j) => [j.id, j])), links = model.joints.filter((j) => j.type === "link");
  if (!links.length) return false;
  const name = (end) => `${end.joint}|${end.key}`, get = (end) => byId.get(end.joint)[end.key] || 0;
  const set = (end, v) => { const j = byId.get(end.joint), next = round(limited(j, end.key, v)); j[end.key] = next; return next; };
  const changed = (end) => { const was = oldJoints.get(end.joint); return !!was && (was[end.key] || 0) !== get(end); };
  const moved = new Set(links.flatMap((l) => [l.from, l.to]).filter(changed).map(name)), done = new Set();
  let any = false;
  const run = (link, back) => {
    done.add(link.id);
    const [from, to] = back ? [link.to, link.from] : [link.from, link.to], value = (v) => (back ? backValue(link, v) : linkValue(link, v));
    const want = value(get(from)), had = get(to), got = set(to, want);
    // Bateu no limite: quem puxa para junto
    if (got !== want) set(from, back ? linkValue(link, got) : backValue(link, got));
    any ||= got !== had || got !== want;
    moved.add(name(to));
  };
  // Primeiro os puxados pelo que mudou; os demais seguem a origem deles
  for (let again = true; again;) {
    again = false;
    for (const link of links) {
      if (done.has(link.id)) continue;
      const f = moved.has(name(link.from)), t = moved.has(name(link.to));
      if (f || t) { run(link, !f && t); again = true; }
    }
  }
  for (const link of links) if (!done.has(link.id)) run(link, false);
  return any;
}

// Recoloca todas as peças móveis, das referências para as pontas. `before` é o estado anterior à mudança.
// `turns`: o giro arrastado segue de onde a junta estava, contando voltas
export function solve(model, before, turns) {
  if (!model.joints?.length) return;
  const byId = new Map(model.features.map((f) => [f.id, f]));
  // Um acabamento (filete, casca...) troca a peça por outra que a guarda: a junta vai junto
  const wrapper = (id) => model.features.find((f) => f.type !== "group" && f.children?.some((c) => c.id === id));
  const home = (id) => (byId.has(id) ? id : wrapper(id)?.id || id);
  for (const joint of model.joints) {
    if (isJoint(joint)) for (const end of ["parent", "child"]) joint[end] = home(joint[end]);
    else if (joint.type === "group") joint.parts = joint.parts.map((p) => (byId.has(p.id) ? p : { ...p, id: home(p.id) })).filter((p) => byId.has(p.id));
    else if (joint.type === "contact") joint.parts = joint.parts.map(home).filter((id) => byId.has(id));
  }
  model.joints = model.joints.filter((j) => (isJoint(j) ? byId.has(j.parent) && byId.has(j.child) : j.parts ? j.parts.length > 1 : true));
  const alive = new Map(model.joints.filter(isJoint).map((j) => [j.id, j]));
  model.joints = model.joints.filter((j) => j.type !== "link" || [j.from, j.to].every((end) => TYPES[alive.get(end.joint)?.type]?.keys.includes(end.key)));

  const old = new Map((before?.features || []).map((f) => [f.id, f]));
  const oldJoints = new Map((before?.joints || []).map((j) => [j.id, j]));
  const bodies = bodiesOf(model), all = new Set(bodies.values());
  const movedPart = (id) => old.has(id) && poseKey(old.get(id)) !== poseKey(byId.get(id));
  const carry = (body, id) => {
    // As outras peças do corpo seguem a que foi posta no lugar
    if (body.rest.size < 2) return;
    const base = rigidOf(byId.get(id)).multiply(body.rest.get(id).clone().invert());
    for (const [other, rest] of body.rest) if (other !== id) {
      const pose = poseFrom(base.clone().multiply(rest)), f = byId.get(other);
      // Arredondar de novo a cada conta faria a peça andar aos poucos
      if ([...pose.position.map((v, i) => v - f.position[i])].some((v) => Math.abs(v) > 1.5 / grain) || pose.rotation.some((v, i) => Math.abs((((v - f.rotation[i]) % 360) + 540) % 360 - 180) > 1.5 / grain)) Object.assign(f, pose);
    }
  };
  for (const body of all) {
    body.moved = [...body.rest.keys()].find(movedPart);
    if (body.rest.size > 1) carry(body, body.moved || body.rest.keys().next().value);
  }
  // Um corpo é levado por uma junta só: a primeira que chega nele
  for (const joint of alive.values()) { const body = bodies.get(joint.child); if (body !== bodies.get(joint.parent)) body.driver ||= joint; }
  const linked = new Set(model.joints.filter((j) => j.type === "link").flatMap((l) => [l.from.joint, l.to.joint]));
  const run = (take) => {
    const done = new Set();
    const place = (body) => {
      const joint = body.driver;
      if (!joint || done.has(body)) return;
      done.add(body);
      const above = bodies.get(joint.parent);
      place(above);
      const parent = byId.get(joint.parent), child = byId.get(joint.child);
      if (take && body.moved && !above.moved && oldJoints.has(joint.id) && JSON.stringify(oldJoints.get(joint.id)) === JSON.stringify(joint)) absorb(parent, child, joint, turns || linked.has(joint.id));
      Object.assign(child, poseOf(parent, child, joint));
      carry(body, child.id);
    };
    all.forEach(place);
  };
  run(true);
  if (followLinks(model, oldJoints)) run(false);
}

// Junta que não leva a peça: outra já a leva, ou as duas estão no mesmo grupo rígido
export function idleJoints(model) {
  const idle = new Set();
  if (!model.joints?.length) return idle;
  const bodies = bodiesOf(model), driven = new Set();
  for (const j of model.joints.filter(isJoint)) {
    const body = bodies.get(j.child);
    if (!body || body === bodies.get(j.parent) || driven.has(body)) idle.add(j.id); else driven.add(body);
  }
  return idle;
}
// Peças cujo lugar sai de uma junta, com as que estão no mesmo grupo rígido
export function drivenParts(model) {
  const out = new Set(), bodies = bodiesOf({ ...model, joints: model.joints || [] });
  for (const j of (model.joints || []).filter(isJoint)) {
    const body = bodies.get(j.child), above = bodies.get(j.parent);
    if (body && above && body !== above) for (const id of body.rest.keys()) out.add(id);
  }
  return out;
}
// A junta que leva a peça (ou o grupo rígido dela), ou null
export function driverOf(model, id) {
  const bodies = bodiesOf({ ...model, joints: model.joints || [] }), body = bodies.get(id);
  return (body && (model.joints || []).find((j) => isJoint(j) && bodies.get(j.child) === body && bodies.get(j.parent) && bodies.get(j.parent) !== body)) || null;
}
/* Peças arrastadas: `moves` é Map(peça → { position?, rotation? }). Devolve o estado depois, com o que cada junta deixou, e os
   movimentos das juntas que mudaram, sem os comandados por um vínculo: [{ id, key, v }] */
export function pull(state, moves, settle) {
  let after = { features: state.features.map((f) => ({ ...f, ...moves.get(f.id) })), joints: state.joints.map((j) => ({ ...j })) };
  solve(after, state, true); // de 170° a mais 20° dá 190°, e não -170°; e o limite é o do lado para onde se girou
  after = settle?.(after) || after;
  const was = new Map(state.joints.map((j) => [j.id, j])), { out } = drivenKeys(after.joints), changed = [];
  for (const j of after.joints.filter(isJoint)) for (const key of TYPES[j.type].keys) {
    const old = was.get(j.id)?.[key] || 0, v = j[key] || 0;
    if (Math.abs(v - old) > 1e-3 && !out.has(`${j.id}|${key}`)) changed.push({ id: j.id, key, v });
  }
  return { after, changed };
}
// Prender `child` em `parent` fecharia um ciclo?
export function wouldLoop(model, parent, child) {
  const bodies = bodiesOf({ ...model, joints: model.joints || [] }), start = bodies.get(child), seen = new Set();
  for (let body = bodies.get(parent); body && !seen.has(body);) {
    if (body === start) return true;
    seen.add(body);
    const up = (model.joints || []).find((j) => isJoint(j) && bodies.get(j.child) === body && bodies.get(j.parent) !== body);
    body = up && bodies.get(up.parent);
  }
  return false;
}

/* ---------------- animação ---------------- */
// Faixa percorrida na animação. Sem limites, o giro é contínuo e o deslize vai de 0 a 20 mm
const span = (min, max, size) => (min === undefined && max === undefined ? [0, size] : [min ?? max - size, max ?? min + size]);
// Vaivém suave entre os extremos, começando de onde a junta está
const swing = ([low, high], now, cycles) => {
  if (high === low) return low;
  const start = Math.acos(1 - 2 * Math.min(1, Math.max(0, (now - low) / (high - low))));
  return low + ((high - low) * (1 - Math.cos(start + cycles * Math.PI * 2))) / 2;
};
export const movable = (joint) => isJoint(joint) && TYPES[joint.type].keys.length > 0 && !joint.still;
// Movimentos que um vínculo já comanda ficam de fora. Fuso: quem vai e volta é a distância, e o giro a segue
export function drivenKeys(joints) {
  const out = new Set(), follow = [];
  for (const l of joints.filter((j) => j.type === "link")) {
    const screw = KEYS[l.to.key].unit === "mm" && KEYS[l.from.key].unit === "°", slave = screw ? l.from : l.to;
    out.add(`${slave.joint}|${slave.key}`);
    follow.push({ link: l, back: screw });
  }
  return { out, follow };
}
export function animate(joints, start, seconds) {
  const byId = new Map(joints.map((j) => [j.id, j]));
  for (const { id, key, spin, range, period } of sweeps(joints)) {
    const was = start.get(id)[key] || 0;
    byId.get(id)[key] = spin ? was + (seconds / period) * 360 : swing(range, was, seconds / period);
  }
  chain(joints);
}
// O que cada movimento faz na prévia: gira sem parar (spin), ou vai e volta entre os extremos (range), num ciclo de `period` segundos
export function sweeps(joints) {
  const { out } = drivenKeys(joints);
  return joints.filter(movable).flatMap((joint) => {
    const type = TYPES[joint.type];
    return type.keys.map((key, i) => {
      const { min, max, unit } = KEYS[key], free = joint[min] === undefined && joint[max] === undefined;
      if (key === "angle" && free && !type.free) return { id: joint.id, key, spin: true, period: joint.period || 4 };
      // Mais de um movimento: cada um no seu ritmo, para dar para ver todos
      return { id: joint.id, key, range: free && type.free ? [-25, 25] : span(joint[min], joint[max], unit === "mm" ? 20 : 90), period: (joint.period || 4) * (i + 1) };
    }).filter(({ key }) => !out.has(`${joint.id}|${key}`));
  });
}
// Os movimentos comandados por um vínculo seguem os que comandam
export function chain(joints) {
  const byId = new Map(joints.map((j) => [j.id, j])), { follow } = drivenKeys(joints);
  // Em cadeia: cada volta alcança mais um elo
  for (let round = 0; round < follow.length; round++) {
    for (const { link, back } of follow) {
      const [from, to] = back ? [link.to, link.from] : [link.from, link.to], source = byId.get(from.joint), target = byId.get(to.joint);
      if (source && target) target[to.key] = back ? backValue(link, source[from.key] || 0) : linkValue(link, source[from.key] || 0);
    }
  }
}

// Estado a caminho entre dois: `t` de 0 a 1 (peças soltas e valores das juntas)
export function between(before, after, t) {
  const old = new Map(before.features.map((f) => [f.id, f])), oldJoints = new Map((before.joints || []).map((j) => [j.id, j]));
  const quat = (f) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...f.rotation.map(RAD)));
  const features = after.features.map((f) => {
    const was = old.get(f.id);
    if (!was || poseKey(was) === poseKey(f)) return { ...f };
    const e = new THREE.Euler().setFromQuaternion(quat(was).slerp(quat(f), t));
    return { ...f, position: f.position.map((v, i) => round(was.position[i] + (v - was.position[i]) * t)), rotation: [e.x, e.y, e.z].map((r) => round(DEG(r))) };
  });
  const joints = after.joints.map((j) => {
    const was = oldJoints.get(j.id);
    if (!was || !isJoint(j)) return { ...j };
    const out = { ...j };
    for (const key of TYPES[j.type].keys) out[key] = round((was[key] || 0) + ((j[key] || 0) - (was[key] || 0)) * t);
    return out;
  });
  return { features, joints };
}
