/* =========================================================================
   SPICE Studio 3D — spice-3d-drawer.js
   A gaveta de peças: busca, categorias e cartões com a foto da peça em 3D. No
   celular vira uma prateleira que rola para o lado.
   ========================================================================= */
import * as THREE from "../../../../vendor/three/three.module.js";
import { createComponent3D } from "../../../componentes/eletronica-3d/index.js";
import { CATALOG, searchCatalog, drawingOf } from "./spice-3d-layout.js";

const PHOTO = 128;
const photos = new Map(); // nome → endereço da imagem; valem enquanto a página estiver aberta
let camera = null; // o segundo desenhista, só enquanto faltam fotos

// As luzes, a lente e o ângulo são os das miniaturas da Modelagem 3D, para a peça ter a mesma cara nos dois lugares
function openCamera() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setSize(PHOTO, PHOTO, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const scene = new THREE.Scene(), key = new THREE.DirectionalLight(0xffffff, 2), rim = new THREE.DirectionalLight(0xa8c8ff, 0.95);
  key.position.set(6, 9, 7);
  rim.position.set(-6, 4, -5);
  scene.add(new THREE.HemisphereLight(0xf4f8ff, 0x2c3648, 1.4), key, rim);
  return { renderer, scene, lens: new THREE.PerspectiveCamera(34, 1, 0.1, 2000) };
}
function closeCamera() { camera?.renderer.dispose(); camera?.renderer.forceContextLoss(); camera = null; }
function take(item) {
  camera ||= openCamera();
  const { renderer, scene, lens } = camera, part = createComponent3D(drawingOf(item.comp)), box = new THREE.Box3().setFromObject(part);
  part.position.sub(box.getCenter(new THREE.Vector3()));
  const radius = Math.max(0.5, box.getBoundingSphere(new THREE.Sphere()).radius), dist = (radius / Math.sin((17 * Math.PI) / 180)) * 0.86;
  lens.position.copy(new THREE.Vector3(0.82, 0.65, 1).normalize().multiplyScalar(dist));
  lens.near = Math.max(0.05, dist * 0.04);
  lens.far = dist * 12;
  lens.lookAt(0, 0, 0);
  lens.updateProjectionMatrix();
  scene.add(part);
  renderer.render(scene, lens);
  scene.remove(part);
  part.traverse((m) => { m.geometry?.dispose(); });
  photos.set(item.name, renderer.domElement.toDataURL("image/png"));
}

/**
 * createDrawer({ onPick, onClose }): { el, open, isOpen, held }
 * placed: sem ponteiro para seguir, a peça já aparece em um lugar livre.
 * onPick(item, evento, { finger, placed }): a pessoa apertou um cartão, com o mouse (para arrastar ou só clicar) ou com o dedo (depois de soltar).
 */
export function createDrawer({ onPick, onClose }) {
  const el = document.createElement("section");
  el.className = "spice-3d-panel spice-3d-drawer";
  el.hidden = true;
  el.setAttribute("aria-label", "Peças");
  el.innerHTML = `<div class="spice-3d-search"><input type="search" placeholder="Buscar peça" aria-label="Buscar peça" autocomplete="off" spellcheck="false">
    <button type="button" data-close class="nav-icon-3d header-action-3d spice-top-btn is-small" title="Fechar as peças" aria-label="Fechar as peças"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="spice-3d-parts"></div>`;
  const list = el.querySelector(".spice-3d-parts"), search = el.querySelector("input");
  let timer = 0, finger = false;

  function draw() {
    const found = searchCatalog(search.value);
    let last = "";
    list.innerHTML = found.map((it) => {
      const title = it.category !== last ? `<h3>${it.category}</h3>` : "", photo = photos.get(it.name);
      last = it.category;
      return `${title}<button type="button" class="spice-3d-part" data-i="${CATALOG.indexOf(it)}" aria-pressed="false"><span>${photo ? `<img src="${photo}" alt="" draggable="false">` : ""}</span><span>${it.name}</span></button>`;
    }).join("") || '<p class="spice-3d-none">Nenhuma peça com esse nome.</p>';
    shoot();
  }
  // Uma foto por vez, nas folgas, começando pelas que estão à vista
  function shoot() {
    clearTimeout(timer);
    if (el.hidden) return;
    const missing = [...list.querySelectorAll(".spice-3d-part")].filter((b) => !photos.has(CATALOG[b.dataset.i].name));
    if (!missing.length) { if (CATALOG.every((it) => photos.has(it.name))) closeCamera(); return; }
    const area = list.getBoundingClientRect(), next = missing.find((b) => { const r = b.getBoundingClientRect(); return r.bottom > area.top && r.top < area.bottom && r.right > area.left && r.left < area.right; }) || missing[0];
    timer = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => {
      if (el.hidden || !el.isConnected) return;
      const item = CATALOG[next.dataset.i];
      try { take(item); } catch (error) { console.warn("Bancada 3D: sem miniaturas.", error); closeCamera(); return; }
      if (next.isConnected) next.firstElementChild.innerHTML = `<img src="${photos.get(item.name)}" alt="" draggable="false">`;
      shoot();
    }), 16);
  }

  list.addEventListener("scroll", shoot, { passive: true });
  search.addEventListener("input", draw);
  search.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key !== "Escape") return;
    if (search.value) { search.value = ""; draw(); } else search.blur();
  });
  el.querySelector("[data-close]").addEventListener("click", () => onClose());
  // Com o mouse a peça já vem na mão ao apertar; com o dedo, só no toque, para dar para rolar a lista
  list.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".spice-3d-part");
    finger = e.pointerType === "touch";
    if (!b || e.pointerType === "touch" || e.button !== 0) return;
    e.preventDefault();
    b.focus({ preventScroll: true });
    onPick(CATALOG[b.dataset.i], e);
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest(".spice-3d-part");
    if (b && (finger || e.detail === 0)) onPick(CATALOG[b.dataset.i], e, { finger, placed: true }); // detail 0: pelo teclado
  });

  return {
    el,
    get isOpen() { return !el.hidden && !el.classList.contains("is-leaving"); },
    open(on) {
      clearTimeout(el._leave);
      if (on) { el.classList.remove("is-leaving"); el.hidden = false; draw(); return; }
      if (el.hidden) return;
      el.classList.add("is-leaving");
      el._leave = setTimeout(() => { el.hidden = true; el.classList.remove("is-leaving"); closeCamera(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
    },
    /** Marca o cartão da peça que está na mão. */
    held(comp) { for (const b of list.querySelectorAll(".spice-3d-part")) b.setAttribute("aria-pressed", String(!!comp && CATALOG[b.dataset.i].comp === comp)); },
    dispose() { clearTimeout(timer); clearTimeout(el._leave); closeCamera(); el.remove(); }
  };
}
