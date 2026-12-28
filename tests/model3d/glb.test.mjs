// O .glb: lido de volta por um leitor à parte, que confere as regras do formato e refaz o movimento.
// node tests/model3d/glb.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three/three.module.js";

globalThis.window = { Model3DStudio: {} };
globalThis.APP = { activeTab: "model3d" };
globalThis.showToast = () => {};
await import("../../js/modulos/model3d/animacao/animation.js");
await import("../../js/modulos/model3d/animacao/animation-shapes.js");
const { boxUV, buildGLB, splitTexture } = await import("../../js/modulos/model3d/animacao/animation-glb.js");
const S = window.Model3DStudio;

const near = (a, b, e = 1e-5, what = "") => [].concat(a).forEach((v, k) => assert.ok(Math.abs(v - [].concat(b)[k]) <= e, `${what} ${a} ≠ ${b}`));
const quat = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(THREE.MathUtils.degToRad)));
const box = (material = { key: "m", color: [1, 0, 0], metal: 0.5, rough: 0.3 }) => { const g = new THREE.BoxGeometry(20, 10, 40); return { position: g.attributes.position.array, normal: g.attributes.normal.array, uv: g.attributes.uv.array, index: Uint32Array.from(g.index.array), material }; };
const part = (id, position = [0, 0, 0], rotation = [0, 0, 0], pieces = [box()]) => ({ id, name: `Peça ${id}`, position, rotation, pieces });

function read(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset); assert.equal(d.getUint32(0, true), 0x46546c67); assert.equal(d.getUint32(4, true), 2); assert.equal(d.getUint32(8, true), bytes.length); assert.equal(bytes.length % 4, 0);
  const n = d.getUint32(12, true); assert.equal(d.getUint32(16, true), 0x4e4f534a); assert.equal(n % 4, 0); const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + n))), size = d.getUint32(20 + n, true); assert.equal(d.getUint32(24 + n, true), 0x004e4942); assert.equal(28 + n + size, bytes.length); assert.equal(json.buffers[0].byteLength, size);
  const bin = bytes.slice(28 + n), W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  for (const v of json.bufferViews) { assert.equal(v.byteOffset % 4, 0); assert.ok(v.byteOffset + v.byteLength <= size); }
  const get = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = a.componentType === 5125 ? Uint32Array : Float32Array, out = new T(bin.buffer, v.byteOffset, a.count * W[a.type]); assert.equal(v.byteLength, out.byteLength); assert.ok(out.every(Number.isFinite)); if (a.min) for (let k = 0; k < W[a.type]; k++) { const own = [...out].filter((_, j) => j % W[a.type] === k); near([Math.min(...own), Math.max(...own)], [a.min[k], a.max[k]], 0); } return out; };
  for (const m of json.meshes || []) for (const p of m.primitives) { const pos = get(p.attributes.POSITION), nor = get(p.attributes.NORMAL); assert.ok(json.accessors[p.attributes.POSITION].min); assert.equal(nor.length, pos.length); if (p.attributes.TEXCOORD_0 !== undefined) assert.equal(get(p.attributes.TEXCOORD_0).length / 2, pos.length / 3); for (let i = 0; i < nor.length; i += 3) near(Math.hypot(nor[i], nor[i + 1], nor[i + 2]), 1, 1e-4); assert.ok(get(p.indices).every((i) => i < pos.length / 3)); assert.ok(json.materials[p.material]); }
  for (const x of json.nodes) if (x.rotation) near(Math.hypot(...x.rotation), 1, 1e-6);
  for (const m of json.materials || []) for (const e of Object.keys(m.extensions || {})) assert.ok(json.extensionsUsed.includes(e));
  for (const a of json.animations || []) { assert.equal(new Set(a.channels.map((c) => `${c.target.node}${c.target.path}`)).size, a.channels.length); for (const s of a.samplers) { const t = get(s.input); assert.ok(json.accessors[s.input].min); assert.ok(t[0] >= 0 && t.every((v, i) => !i || v > t[i - 1])); assert.equal(json.accessors[s.output].count, t.length); } }
  // Lugar de um nó num instante, como um leitor de glTF faz
  const at = (name, clip, t) => { const node = json.nodes.findIndex((x) => x.name === name), out = { translation: json.nodes[node].translation, rotation: json.nodes[node].rotation, scale: [1, 1, 1] }, a = json.animations?.find((x) => x.name === clip); for (const c of a?.channels.filter((x) => x.target.node === node) || []) { const s = a.samplers[c.sampler], times = get(s.input), v = get(s.output), w = v.length / times.length; let i = times.findLastIndex((x) => x <= t + 1e-6); i = Math.max(0, i); const p = [...v.subarray(i * w, i * w + w)], q = i + 1 < times.length && s.interpolation === "LINEAR" ? [...v.subarray(i * w + w, i * w + 2 * w)] : p, k = q === p ? 0 : (t - times[i]) / (times[i + 1] - times[i]); out[c.target.path] = w === 4 ? new THREE.Quaternion(...p).slerp(new THREE.Quaternion(...q), k).toArray() : p.map((x, j) => x + (q[j] - x) * k); } return out; };
  return { json, get, at, bin };
}
// Um ponto da peça, em mm e Z para cima, levado pelo nó e trazido de volta às unidades do estúdio
const carry = (n, p) => { const v = new THREE.Vector3(p[0], p[2], -p[1]).multiplyScalar(0.001).multiply(new THREE.Vector3(...n.scale)).applyQuaternion(new THREE.Quaternion(...n.rotation)).add(new THREE.Vector3(...n.translation)); return [v.x * 1000, -v.z * 1000, v.y * 1000]; };
const expected = (f, p) => new THREE.Vector3(...p).applyQuaternion(quat(f.rotation)).add(new THREE.Vector3(...f.position)).toArray();

test("arquivo válido, em metros e com Y para cima, e as faces continuam para fora", () => {
  const { json, get, at } = read(buildGLB({ name: "Suporte ção", parts: [part("a", [10, 20, 30], [30, -50, 70])] })), p = json.meshes[0].primitives[0];
  near(json.accessors[p.attributes.POSITION].max, [0.01, 0.02, 0.005]); near(json.nodes[0].translation, [0.01, 0.03, -0.02]); assert.equal(json.animations, undefined); assert.equal(json.scenes[0].name, "Suporte ção");
  near(carry(at("Peça a"), [10, 5, 20]), expected({ position: [10, 20, 30], rotation: [30, -50, 70] }, [10, 5, 20]), 1e-3);
  const pos = get(p.attributes.POSITION), nor = get(p.attributes.NORMAL), idx = get(p.indices), v = (l, i) => new THREE.Vector3(...l.subarray(i * 3, i * 3 + 3)); for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => v(pos, idx[i + k])); assert.ok(b.sub(a).cross(c.sub(a)).dot(v(nor, idx[i])) > 0); }
});

test("movimento: volta inteira sem dar a volta por fora, trecho parado sem quadros à toa, esconder em degrau", () => {
  const times = Array.from({ length: 61 }, (_, i) => i / 30), poses = times.map((t) => new Map([["a", { position: [Math.min(t, 1) * 50, 0, 0], rotation: [0, 0, t * 360], hidden: t > 1.5 }]]));
  const { json, at } = read(buildGLB({ name: "m", parts: [part("a"), part("b", [0, 99, 0])], clips: [{ name: "Giro", times, poses }] })), a = json.animations[0];
  assert.equal(new Set(a.channels.map((c) => c.target.node)).size, 1, "a peça parada não entra"); for (let t = 0; t <= 1.5; t += 0.05) near(carry(at("Peça a", "Giro", t), [10, 0, 0]), expected({ position: [Math.min(t, 1) * 50, 0, 0], rotation: [0, 0, t * 360] }, [10, 0, 0]), 0.03, `${t}`);
  assert.deepEqual(at("Peça a", "Giro", 1.9).scale, [0, 0, 0]); assert.deepEqual(at("Peça a", "Giro", 1.49).scale, [1, 1, 1]); const slide = a.samplers[a.channels.find((c) => c.target.path === "translation").sampler]; assert.equal(json.accessors[slide.input].count, 32);
});

test("materiais repetidos e texturas são gravados uma vez; vidro, verniz e adesivo", () => {
  const map = { key: "t", mime: "image/png", bytes: new Uint8Array([1, 2, 3, 4, 5]) }, glass = { key: "v", color: [0.5, 1, 1], glass: 1, ior: 1.5, clearcoat: 0.5 }, tag = { key: "d", color: [1, 1, 1], alpha: 0.7, blend: true, map }, wood = { key: "w", color: [1, 1, 1], map };
  const { json, bin } = read(buildGLB({ name: "m", parts: [part("a", undefined, undefined, [box(glass), box(tag)]), part("b", undefined, undefined, [box(wood)]), part("c", undefined, undefined, [box(wood)])] }));
  assert.equal(json.materials.length, 3); assert.equal(json.images.length, 1); const v = json.bufferViews[json.images[0].bufferView]; assert.deepEqual([...bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)], [1, 2, 3, 4, 5]); assert.deepEqual(json.extensionsUsed.sort(), ["KHR_materials_clearcoat", "KHR_materials_ior", "KHR_materials_transmission", "KHR_materials_volume"]); assert.equal(json.materials[1].alphaMode, "BLEND"); assert.equal(json.materials[1].pbrMetallicRoughness.baseColorFactor[3], 0.7);
});

test("relevo: em todas as faces, uma subida na textura inclina a normal para o lado que desce, com a orientação gravada no arquivo", () => {
  for (const turn of [0, 30, 135]) {
    const out = boxUV(box(), { size: 20, turn }), map = { key: "n", mime: "image/png", bytes: new Uint8Array(4) }, { json, get } = read(buildGLB({ name: "m", parts: [part("a", undefined, undefined, [{ ...out, material: { key: "k", color: [1, 1, 1], normalMap: map } }])] })), a = json.meshes[0].primitives[0].attributes, [P, N, T, U] = [a.POSITION, a.NORMAL, a.TANGENT, a.TEXCOORD_0].map(get), idx = get(json.meshes[0].primitives[0].indices), v = (l, i, w = 3) => new THREE.Vector3(...l.subarray(i * w, i * w + 3));
    for (let i = 0; i < T.length; i += 4) { near(Math.hypot(T[i], T[i + 1], T[i + 2]), 1, 1e-5); assert.equal(Math.abs(T[i + 3]), 1); }
    for (let i = 0; i < idx.length; i += 3) {
      const [p, q, r] = idx.subarray(i, i + 3), n = v(N, p), t = v(T, p, 4), b = n.clone().cross(t).multiplyScalar(T[p * 4 + 3]);
      // Altura = u e depois altura = v: no mapa, (-1, 0) e (0, +1), a mesma conta de splitTexture
      for (const [k, tilt] of [[0, t.clone().negate()], [1, b]]) { const climb = (m) => U[m * 2 + k] - U[p * 2 + k], up = (m) => v(P, m).sub(v(P, p)).dot(tilt) * 50; near(up(q), -climb(q), 1e-3); near(up(r), -climb(r), 1e-3); }
    }
  }
});

test("textura: uma repetição mede `size` mm em todas as faces, girada, e o relevo aponta para o lado certo", () => {
  const b = box(), out = boxUV(b, { size: 20, turn: 30 }); for (let i = 0; i < out.index.length; i += 3) for (const [p, q] of [[0, 1], [1, 2]]) { const [a, c] = [out.index[i + p], out.index[i + q]]; near(Math.hypot(...[0, 1].map((k) => out.uv[a * 2 + k] - out.uv[c * 2 + k])) * 20, Math.hypot(...[0, 1, 2].map((k) => out.position[a * 3 + k] - out.position[c * 3 + k])), 1e-3); }
  const n = 8, data = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data.set([200, 100, 50, i * 20], (j * n + i) * 4); const s = splitTexture(data, n, 0.2), mid = (3 * n + 3) * 4; assert.deepEqual([...s.color.subarray(mid, mid + 4)], [200, 100, 50, 255]); near(s.normal[mid], 111.6, 1, "sobe para a direita: a normal vira para a esquerda"); near(s.normal[mid + 1], 128, 1);
});

/* ---------------- a partir do estúdio ---------------- */
const flat = { p: [0, 0, 10], z: [0, 0, 1], x: [1, 0, 0] }, under = { p: [0, 0, -10], z: [0, 0, -1], x: [1, 0, 0] };
const studio = (tracks, more = {}) => {
  const f = (id, position) => ({ id, name: `Peça ${id}`, type: "box", params: {}, position, rotation: [0, 0, 0] }), geo = new THREE.BoxGeometry(20, 20, 20), features = [f("base", [0, 0, 0]), f("arm", [0, 0, 20]), f("solta", [60, 0, 0])];
  S.model = { model_id: "m", name: "Teste", features, variables: [{ name: "passo", expr: "10" }], joints: [{ id: "j", name: "j", type: "revolute", parent: "base", child: "arm", a: flat, b: under, base: 0, angle: 0 }], animations: [{ id: "an", name: "Abrir", seconds: 2, fps: 30, tracks }, { id: "an2", name: "Abrir", seconds: 1, fps: 10, tracks: [{ id: "x", target: { kind: "part", id: "solta", key: "position" }, keys: [{ t: 0, v: [60, 0, 0], ease: "linear" }, { t: 1, v: [60, 0, 9], ease: "linear" }] }] }], ...more };
  Object.assign(S, { anim: null, formsShown: null, restCache: null, contactMemo: null, shapes: null, pending: new Map(), parameters() { return this.model.variables; }, formulaValue(e) { return Function("passo", "t", `return ${e}`)(...["passo", "t"].map((n) => Number(this.model.variables.find((v) => v.name === n)?.expr))); }, isShown: () => true, isFlat: () => false, exportScope() { return { list: this.model.features, picked: 0 }; }, renderLook: () => ({ key: "fosco", color: "#ff0000", metal: 0, rough: 0.5 }), bodies() { return this.model.features; },
    view: { geometryOf: () => geo, stageParts: () => features.map((x) => ({ id: x.id, side: 0, decals: [] })), style: () => "shaded", getCamera: () => ({ fov: 45 }), decalsOn: () => [] } });
};
const keys = (...list) => list.map(([t, v]) => ({ t, v, ease: "smooth" }));

test("do estúdio: cada quadro do arquivo é a pose da animação, com a junta calculada, câmera e nomes diferentes", async () => {
  studio([{ id: "1", target: { kind: "part", id: "base", key: "position" }, keys: keys([0, [0, 0, 0]], [2, [100, 0, 0]]) }, { id: "2", target: { kind: "joint", id: "j", key: "angle" }, keys: keys([0, 0], [2, 270]) }, { id: "3", target: { kind: "part", id: "solta", key: "rotation" }, expr: undefined, keys: keys([0, [0, 0, 0]], [2, [80, 40, 20]]) }, { id: "4", target: { kind: "camera" }, keys: keys([0, { position: [0, -200, 100], target: [0, 0, 0], fov: 40 }], [2, { position: [200, 0, 100], target: [0, 0, 0], fov: 60 }]) }]);
  const before = JSON.stringify(S.model), { bytes, clips, lost } = await S.makeGLB(), { json, at } = read(bytes); assert.equal(clips, 2); assert.deepEqual(json.animations.map((a) => a.name), ["Abrir", "Abrir 2"]); assert.deepEqual(lost, ["o zoom da lente"]); assert.equal(JSON.stringify(S.model), before);
  for (const t of [0, 0.5, 1, 4 / 3, 2]) for (const f of S.rawPose(S.model.animations[0], t).features) near(carry(at(f.name, "Abrir", t), [10, 5, -3]), expected(f, [10, 5, -3]), 0.01, `${f.id} em ${t}`);
  for (const [t, eye] of [[0, [0, -200, 100]], [2, [200, 0, 100]]]) { const n = at("Câmera", "Abrir", t); near(carry(n, [0, 0, 0]), eye, 1e-3); const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(...n.rotation)), want = new THREE.Vector3(-eye[0], -eye[2], eye[1]).normalize(); near(ahead.toArray(), want.toArray(), 1e-5); } near(json.cameras[0].perspective.yfov, (40 * Math.PI) / 180, 1e-6);
});

test("avisa o que não vai; o parâmetro animado ainda vale nas contas das juntas", async () => {
  studio([{ id: "1", target: { kind: "param", name: "passo" }, keys: [{ t: 0, v: 10, ease: "linear" }, { t: 2, v: 30, ease: "linear" }] }, { id: "2", target: { kind: "joint", id: "j", key: "angle" }, expr: "passo * 2" }, { id: "3", target: { kind: "part", id: "solta", key: "opacity" }, keys: keys([0, 1], [1, 0]) }, { id: "4", target: { kind: "part", id: "solta", key: "color" }, keys: keys([0, "#ff0000"], [1, "#00ff00"]) }]); S.view.style = () => "wire";
  const { bytes, lost } = await S.makeGLB(), { at } = read(bytes); assert.equal(lost.length, 4); near(at("Peça arm", "Abrir", 1).rotation, [0, Math.sin(Math.PI / 9), 0, Math.cos(Math.PI / 9)], 1e-5); assert.deepEqual(at("Peça solta", "Abrir", 1.5).scale, [0, 0, 0]);
});

test("componente eletrônico: malhas do mesmo material juntas, repetidas uma a uma, espelhadas para fora, e fora do lugar da peça", async () => {
  const f = { position: [100, 20, 5], rotation: [0, 0, 90] }, root = new THREE.Group(), geo = new THREE.BoxGeometry(2, 2, 2), red = () => new THREE.MeshStandardMaterial({ color: "#f00" }); root.position.set(...f.position); root.quaternion.copy(quat(f.rotation)); root.scale.set(-1, 1, 1);
  const holes = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: "#111" }), 5); for (let i = 0; i < 5; i++) holes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 10, 0, 0)); const off = new THREE.Mesh(geo, red()); off.visible = false; root.add(new THREE.Mesh(geo, red()), new THREE.Mesh(geo, red()), holes, off);
  const pieces = await S.visualPieces(root, f); assert.deepEqual(pieces.map((p) => p.index.length / 3), [24, 60]); const xs = [...pieces[1].position].filter((_, i) => i % 3 === 0); near([Math.min(...xs), Math.max(...xs)], [-41, 1], 1e-4);
  for (const p of pieces) for (let i = 0; i < p.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(p.position, p.index[i + k] * 3)); assert.ok(b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3().fromArray(p.normal, p.index[i] * 3)) > 0); }
});

test("contato: a peça para onde pararia na tela, mesmo que a conta demore; e sem animação sai o modelo parado", async () => {
  studio([{ id: "1", target: { kind: "part", id: "solta", key: "position" }, keys: [{ t: 0, v: [60, 0, 0], ease: "linear" }, { t: 2, v: [0, 0, 0], ease: "linear" }] }]); S.model.joints.push({ id: "c", type: "contact", parts: ["base", "solta"], a: "base", b: "solta" });
  const real = S.freeTime; S.freeTime = (a, t) => (a.id === "an" ? Math.min(t, 1.3) : t); const { at } = read((await S.makeGLB()).bytes); S.freeTime = real; near(carry(at("Peça solta", "Abrir", 2), [0, 0, 0]), [21, 0, 0], 0.01);
  studio([]); S.model.animations = []; const still = await S.makeGLB(); assert.equal(still.clips, 0); assert.equal(read(still.bytes).json.nodes.length, 3);
});

test("50 peças e 10 s a 30 quadros/s em menos de 5 s", async () => {
  studio([]); const f = S.model.features[2]; S.model.features = Array.from({ length: 50 }, (_, i) => ({ ...f, id: `p${i}`, name: `p${i}` })); S.model.joints = []; S.model.animations = [{ id: "a", name: "a", seconds: 10, fps: 30, tracks: S.model.features.map((x) => ({ id: x.id, target: { kind: "part", id: x.id, key: "position" }, keys: keys([0, [0, 0, 0]], [10, [9, 9, 9]]) })) }];
  const begin = performance.now(), { bytes } = await S.makeGLB(), ms = performance.now() - begin; assert.ok(ms < 5000, `${ms}`); assert.equal(read(bytes).json.animations[0].channels.length, 50); console.log(`# ${Math.round(ms)} ms, ${(bytes.length / 1024).toFixed(0)} KB`);
});
