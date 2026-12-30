/* =========================================================================
   SPICE Studio 3D — spice-3d-highlight.js
   O destaque dos furos ligados: uma faixa verde une o grupo, cada furo ganha
   um anel e o apontado, um anel maior. A entrada e a saída são curtas, e só
   pedem quadros enquanto duram.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";

const MAX_LINKED = 50; // o trilho inteiro da placa de 830
const SPARE = 2.1; // largura da faixa, e o quanto ela passa do centro dos furos das pontas

function layer(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0, depthWrite: false });
}
// Quadrado vazado: um "anel" de 4 lados, com os lados paralelos à placa
const squareRing = (outer) => new THREE.RingGeometry(0.96, outer, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);

/** createHighlight({ reduced }): reduced() diz se a pessoa pediu menos movimento. */
export function createHighlight({ reduced = () => false } = {}) {
  const group = new THREE.Group();
  const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), layer(0x22c55e));
  const linked = new THREE.InstancedMesh(squareRing(1.34), layer(0x16a34a), MAX_LINKED);
  const pointed = new THREE.Mesh(squareRing(1.65), layer(0x15803d));
  linked.frustumCulled = false; // a caixa de quem repete é guardada, e os furos mudam
  [[band, 0.22], [linked, 0.9], [pointed, 1]].forEach(([mesh, full], i) => {
    mesh.userData.full = full;
    mesh.renderOrder = i + 1;
    group.add(mesh);
  });
  group.visible = false;

  let holes = [], at = null; // o grupo mostrado e o furo apontado
  let alpha = 0, scale = 1, move = null; // move: { from, scale, to, ms, begin }
  const place = new THREE.Matrix4(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), spot = new THREE.Vector3();

  const paint = () => {
    group.visible = alpha > 0;
    for (const mesh of group.children) mesh.material.opacity = mesh.userData.full * alpha;
    let n = 0;
    size.set(scale, 1, scale);
    for (const h of holes) {
      if (h !== at && n < MAX_LINKED) linked.setMatrixAt(n++, place.compose(spot.set(h.x, 0.1, h.z), turn, size));
    }
    linked.count = n;
    linked.instanceMatrix.needsUpdate = true;
    if (at) pointed.position.set(at.x, 0.12, at.z);
    pointed.scale.copy(size);
  };

  const start = (from, begin, to, ms, now) => {
    alpha = from;
    scale = begin;
    move = { from, scale: begin, to, ms: reduced() ? 0 : ms, begin: now };
    tick(now);
  };

  /** Anda a animação até o instante `now` (ms). Devolve true enquanto ainda faltar. */
  function tick(now) {
    if (!move) return false;
    const t = move.ms ? Math.min(1, Math.max(0, (now - move.begin) / move.ms)) : 1;
    const k = move.to ? 1 - (1 - t) ** 3 : t;
    alpha = move.from + (move.to - move.from) * k;
    if (move.to) scale = move.scale + (1 - move.scale) * k;
    if (t === 1) {
      if (!move.to) { holes = []; at = null; }
      move = null;
    }
    paint();
    return !!move;
  }

  /** Mostra os furos `list`, com `hole` como o apontado; sem furo, apaga. Devolve true se algo mudou. */
  function set(list, hole, now) {
    const leaving = move?.to === 0;
    if (!hole) {
      if (!holes.length || leaving) return false;
      start(alpha, scale, 0, 90, now);
      return true;
    }
    if (hole === at && !leaving) return false;
    const same = holes.includes(hole), shown = holes.length > 0;
    at = hole;
    if (same && !leaving) { paint(); return true; } // no mesmo grupo, só o anel maior muda de lugar
    holes = list;
    if (!same) {
      const x = list.map((h) => h.x), z = list.map((h) => h.z), x0 = Math.min(...x), x1 = Math.max(...x), z0 = Math.min(...z), z1 = Math.max(...z);
      band.position.set((x0 + x1) / 2, 0.08, (z0 + z1) / 2);
      band.scale.set(x1 - x0 + SPARE, 1, z1 - z0 + SPARE);
    }
    // De um grupo para outro a entrada é mais curta, para acompanhar o mouse
    if (same) start(alpha, scale, 1, 80, now);
    else start(shown ? 0.5 : 0, shown ? 0.9 : 0.8, 1, shown ? 80 : 120, now);
    return true;
  }

  const dispose = () => { for (const mesh of group.children) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose?.(); } };

  return { group, set, tick, dispose, get hole() { return at; } };
}
