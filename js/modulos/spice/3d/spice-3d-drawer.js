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
 * createDrawer({ onPick, onClose, onTask }): { el, open, isOpen, held, setGuide }
 * onTask(tipo, chave, passando): uma linha do guia foi clicada; passando: true ou false quando o mouse só entra ou sai dela.
 * placed: sem ponteiro para seguir, a peça já aparece em um lugar livre.
 * onPick(item, evento, { finger, placed }): a pessoa apertou um cartão, com o mouse (para arrastar ou só clicar) ou com o dedo (depois de soltar).
 */
export function createDrawer({ onPick, onClose, onTask = () => {} }) {
  const el = document.createElement("section");
  el.className = "spice-3d-panel spice-3d-drawer";
  el.hidden = true;
  el.setAttribute("aria-label", "Peças");
  el.innerHTML = `<div class="spice-3d-tabs spice-view-switch" role="group" aria-label="Peças mostradas" hidden><button type="button" data-tab="plan"></button><button type="button" data-tab="all">Todas</button></div><div class="spice-3d-search"><input type="search" placeholder="Buscar peça" aria-label="Buscar peça" autocomplete="off" spellcheck="false">
    <button type="button" data-close class="nav-icon-3d header-action-3d spice-top-btn is-small" title="Fechar as peças" aria-label="Fechar as peças"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="spice-3d-parts"></div>`;
  // No celular, as categorias em cima da fila; a lupa dá o lugar à busca
  const chips = document.createElement("div");
  chips.className = "spice-3d-chips";
  chips.innerHTML = `<button type="button" data-find title="Buscar" aria-label="Buscar peça"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/></svg></button>${[...new Set(CATALOG.map((it) => it.category))].map((c) => `<button type="button" data-group="${c}">${c}</button>`).join("")}`;
  el.querySelector(".spice-3d-search").after(chips);
  const list = el.querySelector(".spice-3d-parts"), search = el.querySelector("input");
  let timer = 0, finger = false;
  let shown = []; // as peças dos cartões, na ordem de data-i: { name, comp, title?, note?, done?, id? }
  let guide = null, tab = "plan"; // guide: as listas do guia de montagem, ou null

  const esc = (s) => window.escapeHtml(String(s ?? ""));
  function card(it) {
    const photo = photos.get(it.name), i = shown.push(it) - 1;
    return `<button type="button" class="spice-3d-part${it.done ? " is-done" : ""}${it.fresh ? " is-new" : ""}" data-i="${i}" aria-pressed="false"${it.done ? ` aria-label="${esc(it.title)}, já na placa"` : ""}><span>${photo ? `<img src="${photo}" alt="" draggable="false">` : ""}</span><span>${it.title ? `<b>${esc(it.title)}</b><small>${esc(it.note)}</small>` : it.name}</span></button>`;
  }
  function draw() {
    const plan = !!guide && tab === "plan", at = list.scrollTop, side = list.scrollLeft;
    shown = [];
    el.querySelector(".spice-3d-tabs").hidden = !guide;
    el.querySelector(".spice-3d-search input").hidden = plan;
    el.classList.toggle("has-guide", !!guide);
    chips.hidden = plan;
    el.classList.toggle("has-chips", !plan);
    if (guide) for (const b of el.querySelectorAll("[data-tab]")) { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); if (b.dataset.tab === "plan") b.textContent = guide.left ? `Do esquema · ${guide.left}` : "Do esquema"; }
    if (plan) list.innerHTML = drawPlan(); else {
      let last = "";
      list.innerHTML = searchCatalog(search.value).map((it) => { const title = it.category !== last ? `<h3>${it.category}</h3>` : ""; last = it.category; return title + card(it); }).join("") || '<p class="spice-3d-none">Nenhuma peça com esse nome.</p>';
    }
    list.scrollTop = at;
    list.scrollLeft = side;
    shoot();
  }
  // Os grupos do guia, do mais urgente ao que já está pronto
  function drawPlan() {
    const group = (title, items) => (items.length ? `<h3>${title}</h3>${items.join("")}` : ""), task = (kind, t, more = "") => `<button type="button" class="spice-3d-task ${more}" data-task="${kind}" data-key="${esc(t.key)}">${esc(t.text)}</button>`;
    const row = (kind, t, button) => `<div class="spice-3d-row"><span>${esc(t.text)}${t.note ? `<small>${esc(t.note)}</small>` : ""}</span>${button ? `<button type="button" class="spice-btn" data-task="${kind}" data-key="${esc(t.key)}">${esc(button)}</button>` : ""}</div>`;
    return group("Ligações erradas", guide.wrong.map((t) => task("wrong", t, "is-wrong"))) + group("Pôr na placa", guide.missing.map(card)) + group("Ligar", guide.links.map((t) => task("link", t)))
      + group("Acertar", guide.values.map((t) => row("value", t, t.button))) + group("A mais na bancada", guide.extra.map((t) => row("extra", t, "Tirar")))
      + group("Prontas", guide.placed.map(card)) + group("Sem peça na bancada", guide.without.map((t) => row("", t, "")));
  }
  // Uma foto por vez, nas folgas, começando pelas que estão à vista
  function shoot() {
    clearTimeout(timer);
    if (el.hidden) return;
    const missing = [...list.querySelectorAll(".spice-3d-part")].filter((b) => !photos.has(shown[b.dataset.i].name));
    if (!missing.length) { if (guide || CATALOG.every((it) => photos.has(it.name))) closeCamera(); return; }
    const area = list.getBoundingClientRect(), next = missing.find((b) => { const r = b.getBoundingClientRect(); return r.bottom > area.top && r.top < area.bottom && r.right > area.left && r.left < area.right; }) || missing[0];
    timer = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => {
      if (el.hidden || !el.isConnected) return;
      const item = next.isConnected && CATALOG.find((it) => it.name === shown[next.dataset.i]?.name);
      if (!item) return shoot(); // a lista mudou enquanto isso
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
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  chips.addEventListener("click", (e) => {
    if (e.target.closest("[data-find]")) { el.classList.add("is-searching"); search.focus(); return; }
    const name = e.target.closest("[data-group]")?.dataset.group, first = name && [...list.querySelectorAll(".spice-3d-part")].find((b) => shown[b.dataset.i].category === name);
    if (!first) return;
    const a = first.getBoundingClientRect(), b = list.getBoundingClientRect();
    list.scrollTo({ left: list.scrollLeft + a.left - b.left - 8, top: list.scrollTop + a.top - b.top - 8, behavior: still() ? "auto" : "smooth" });
  });
  search.addEventListener("blur", () => { if (!search.value) el.classList.remove("is-searching"); });
  el.querySelector("[data-close]").addEventListener("click", () => onClose());
  // Com o mouse a peça já vem na mão ao apertar; com o dedo, só no toque, para dar para rolar a lista
  list.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".spice-3d-part");
    finger = e.pointerType === "touch";
    if (!b || e.pointerType === "touch" || e.button !== 0) return;
    if (shown[b.dataset.i].done) return; // já está na placa: o clique a escolhe
    e.preventDefault();
    b.focus({ preventScroll: true });
    onPick(shown[b.dataset.i], e);
  });
  list.addEventListener("click", (e) => {
    const t = e.target.closest("[data-task]");
    if (t) return onTask(t.dataset.task, t.dataset.key);
    const b = e.target.closest(".spice-3d-part");
    if (b && shown[b.dataset.i].done) return onTask("placed", shown[b.dataset.i].id);
    if (b && (finger || e.detail === 0)) onPick(shown[b.dataset.i], e, { finger, placed: true }); // detail 0: pelo teclado
  });

  for (const [type, on] of [["pointerover", true], ["pointerout", false], ["focusin", true], ["focusout", false]]) list.addEventListener(type, (e) => { const t = e.target.closest(".spice-3d-task"); if (t) onTask(t.dataset.task, t.dataset.key, on); });
  el.querySelector(".spice-3d-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; draw(); } });

  return {
    el,
    /** As listas do guia: { left, wrong, missing, links, values, extra, placed, without }; null desliga. Cartões como { name, comp, title, note, id }. */
    setGuide(next) {
      const text = JSON.stringify(next);
      if (text === el._guide) return;
      el._guide = text;
      if (!guide && next) tab = "plan";
      guide = next;
      if (!el.hidden) draw();
    },
    showPlan() { tab = "plan"; if (!el.hidden) draw(); },
    get isOpen() { return !el.hidden && !el.classList.contains("is-leaving"); },
    open(on) {
      clearTimeout(el._leave);
      if (on) { el.classList.remove("is-leaving"); el.hidden = false; draw(); return; }
      if (el.hidden) return;
      el.classList.add("is-leaving");
      el._leave = setTimeout(() => { el.hidden = true; el.classList.remove("is-leaving"); closeCamera(); }, still() ? 0 : 160);
    },
    /** Marca o cartão da peça que está na mão. */
    held(comp) { for (const b of list.querySelectorAll(".spice-3d-part")) b.setAttribute("aria-pressed", String(!!comp && shown[b.dataset.i].comp === comp)); },
    dispose() { clearTimeout(timer); clearTimeout(el._leave); closeCamera(); el.remove(); }
  };
}
