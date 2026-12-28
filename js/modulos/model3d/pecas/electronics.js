// Biblioteca de componentes eletrônicos (SPICE Studio 3D) em Modo Híbrido no 3D Studio:
// - Inserção 100% pelo menu circular (menus e submenus paginados, idêntico às formas básicas).
// - Visualização rica em Three.js puro (cores, metais, serigrafia, animações) no viewport.
// - Envelope sólido B-Rep estanque com folga configurável no motor CAD para recortes booleanos.
// - Lê dinamicamente de SPICE_3D_CATALOG (fonte única de verdade).
import * as THREE from "../../../../vendor/three/three.module.js";
import { SPICE_3D_CATALOG } from "../../../componentes/eletronica-3d/index.js";

const round = (v) => Math.round(v * 1000) / 1000 || 0;

// Ícone SVG (microchip / CI) usado no menu circular e na árvore de peças
export const ELECTRONICS_ICON = "M7 7h10v10H7zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4";

// Ícones SVG por grupo/categoria do menu circular
const GROUP_ICONS = {
  passives:       "M2 12h3l2-5 3 10 3-10 3 10 2-5h4",
  semiconductors: "M4 12h5M9 7l7 5-7 5zM16 7v10M16 12h4",
  ics:            ELECTRONICS_ICON,
  displays:       "M3 6h18v12H3zM7 10h6M7 14h10",
  controls:       "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 12l4-4",
  boards:         "M4 5h16v14H4zM8 9h1M12 9h1M16 9h1M8 15h1M12 15h1M16 15h1",
  "Resistores":           "M2 12h3l2-5 3 10 3-10 3 10 2-5h4",
  "Capacitores":          "M3 12h7M10 6v12M14 6v12M14 12h7",
  "Indutores":            "M2 14h3a2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0h2",
  "Transformadores":      "M3 6v12M6 6a2.5 3 0 0 1 0 6 2.5 3 0 0 1 0 6M11 5v14M13 5v14M18 6a2.5 3 0 0 0 0 6 2.5 3 0 0 0 0 6M21 6v12",
  "Fios & Jumpers":       "M4 17c0-9 16-9 16 0M4 17v3M20 17v3",
  "Semicondutores":       "M4 12h5M9 7l7 5-7 5zM16 7v10M16 12h4",
  "CIs (DIP)":            ELECTRONICS_ICON,
  "Displays":             "M3 6h18v12H3zM7 10h6M7 14h10",
  "Sensores & Atuadores": "M6 12a6 6 0 0 1 12 0M9 12a3 3 0 0 1 6 0M12 12v6",
  "Controle & Fontes":    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 12l4-4",
  "Protoboards":          "M4 5h16v14H4zM8 9h1M12 9h1M16 9h1M8 15h1M12 15h1M16 15h1",
};

const MORE_ICON = "M5 12h14M13 6l6 6-6 6";

const catalogById = new Map(SPICE_3D_CATALOG.map((e) => [e.id, e]));
const boxCache = new Map();
const hookCache = new Map();
const thumbCache = new Map();
let thumbCtx = null;

function getThumbCtx() {
  if (thumbCtx === false) return null;
  if (thumbCtx) return thumbCtx;
  try {
    const size = 96;
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf4f8ff, 0x2c3648, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(6, 9, 7);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa8c8ff, 0.95);
    rim.position.set(-6, 4, -5);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 2000);
    thumbCtx = { renderer, scene, camera };
    return thumbCtx;
  } catch {
    thumbCtx = false;
    return null;
  }
}

// Renderiza uma miniatura 3D real em PNG (data URL) do componente para o menu circular
function renderElectronicThumb(entry) {
  if (!entry) return null;
  if (thumbCache.has(entry.id)) return thumbCache.get(entry.id);
  const ctx = getThumbCtx();
  if (!ctx) return null;
  let holder = null;
  try {
    const raw = entry.build();
    holder = new THREE.Group();
    holder.add(raw);
    holder.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(holder);
    const center = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    raw.position.sub(center);
    holder.updateMatrixWorld(true);

    const radius = Math.max(sphere.radius, 0.5);
    const halfFovRad = THREE.MathUtils.degToRad(ctx.camera.fov * 0.5);
    const dist = (radius / Math.sin(halfFovRad)) * 0.86;
    const dir = new THREE.Vector3(0.82, 0.65, 1.0).normalize();

    ctx.camera.position.copy(dir.multiplyScalar(dist));
    ctx.camera.near = Math.max(0.05, dist * 0.04);
    ctx.camera.far = dist * 12;
    ctx.camera.lookAt(0, 0, 0);
    ctx.camera.updateProjectionMatrix();

    ctx.scene.add(holder);
    ctx.renderer.render(ctx.scene, ctx.camera);
    const url = ctx.renderer.domElement.toDataURL("image/png");
    ctx.scene.remove(holder);
    disposeObject(holder);
    thumbCache.set(entry.id, url);
    return url;
  } catch {
    if (holder) {
      ctx.scene.remove(holder);
      disposeObject(holder);
    }
    return null;
  }
}

function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m.map && !m.map.userData?.shared) m.map.dispose?.();
        m.dispose?.();
      }
    }
  });
}

function getCatalogEntry(catalogId) {
  return catalogById.get(catalogId) || SPICE_3D_CATALOG[0];
}

// Gera rótulo curto para exibir dentro da fatia do menu circular ("#texto")
function shortBadge(entry) {
  const id = entry.id;
  const fixed = {
    res_carbon_220: "220Ω",
    res_carbon_1k: "1kΩ",
    res_carbon_4k7: "4k7",
    res_metal_10k: "10kΩ",
    res_power_100: "100Ω",
    ldr_5mm: "LDR5",
    ldr_10mm: "LDR10",
    trimpot_3296w: "3296",
    trimpot_3362p: "3362",
    trimpot_rm065_h: "RM-H",
    trimpot_rm065_v: "RM-V",
    pot_wh148_b10k: "B10K",
    pot_wh148_knob: "KNOB",
    cap_elec_100u: "100µ",
    cap_elec_1000u: "1mF",
    cap_ceramic_100n: "104",
    cap_film_220n: "220n",
    cap_tantalum_10u: "Tant",
    ind_toroid_100u: "Tor",
    ind_axial_47u: "47µH",
    trafo_ee: "EE",
    trafo_ee13_vert: "EE13",
    trafo_uu_choke: "UU",
    trafo_ee83_pulse: "EE83",
    trafo_ei14_audio: "EI14",
    trafo_potted_blue: "Azul",
    trafo_ei_lam: "EI",
    trafo_toroid: "Tor",
    led_red: "LED R",
    led_green: "LED G",
    led_blue: "LED B",
    led_yellow: "LED Y",
    led_rgb: "RGB",
    diode_1n4007: "4007",
    diode_1n4148: "4148",
    zener_5v1: "5V1",
    bjt_npn: "2N22",
    bjt_pnp: "BC55",
    mos_n: "IRF-N",
    mos_p: "IRF-P",
    reg_lm7805: "7805",
    reg_lm317: "317",
    bridge_w10m: "W10M",
    bridge_kbp206: "KBP",
    display7: "7SEG",
    ic_ua741: "741",
    ic_ne555: "555",
    ic_74hc00: "HC00",
    ic_74hc04: "HC04",
    ic_74hc08: "HC08",
    ic_74hc32: "HC32",
    ic_74hc74: "HC74",
    ic_74hc86: "HC86",
    ic_74hc138: "138",
    ic_74hc161: "161",
    ic_74hc595: "595",
    ic_cd4017: "4017",
    sw_tactile: "Tact",
    sw_slide: "SPDT",
    dip_sw_4: "DIP4",
    dip_sw_8: "DIP8",
    encoder_ec11: "EC11",
    buzzer_5v: "Buzz",
    xtal_16m: "16M",
    xtal_8m: "8M",
    fuse_5x20: "Fus",
    heatsink_to220_blk: "DissP",
    heatsink_to220_slv: "DissA",
    kre_2p: "KRE2",
    kre_3p: "KRE3",
    dc_jack_p4: "P4",
    relay_5v: "Relé",
    battery_9v: "9V",
    psu_mb102: "MB102",
    arduino_uno: "UNO",
    lcd_16x2_blue: "LCD B",
    lcd_16x2_green: "LCD G",
    oled_096_i2c: "OLED",
    hc_sr04: "SR04",
    servo_sg90: "SG90",
    dht11: "DHT11",
    bb_830: "830",
    bb_400: "400",
    bb_170: "170",
    wire_flat_u: "Fio U",
    wire_flat_l: "Fio L",
    wire_arch: "Arco",
    wire_dupont: "Dupont",
  };
  if (fixed[id]) return `#${fixed[id]}`;
  // Fallback automático para qualquer componente futuro adicionado em SPICE_3D_CATALOG
  const token = entry.label.replace(/\(.*?\)/g, "").trim().split(/\s+/)[0] || id;
  return `#${token.slice(0, 6)}`;
}

// Constrói o grupo visual em Z-up (SPICE 3D é Y-up -> rotação +90° em X)
export function buildElectronicVisual(catalogId, params = {}) {
  const entry = getCatalogEntry(catalogId);
  const raw = entry.build();
  const root = new THREE.Group();
  root.name = `electronic_${entry.id}`;
  raw.rotation.x = Math.PI / 2;
  root.add(raw);

  applyElectronicHook(raw, params);

  // Raycast fica no envelope proxy da peça para clique rápido e consistente
  root.traverse((child) => {
    if (child.isMesh || child.isLine || child.isPoints) {
      child.raycast = () => {};
    }
  });

  root.userData.rawModel = raw;
  root.userData.catalogId = entry.id;
  root.userData.hasControl = detectControlHook(raw);
  return root;
}

function detectControlHook(raw) {
  const ud = raw?.userData || {};
  if (typeof ud.setPosition === "function") return "position";
  if (typeof ud.setClosed === "function") return "closed";
  if (typeof ud.setLevel === "function") return "level";
  return null;
}

export function applyElectronicHook(raw, params = {}) {
  if (!raw?.userData) return;
  const ud = raw.userData;
  const v = typeof params.control === "number" ? Math.max(0, Math.min(1, params.control)) : null;
  if (v === null) return;
  if (typeof ud.setPosition === "function") ud.setPosition(v);
  else if (typeof ud.setClosed === "function") ud.setClosed(v >= 0.5);
  else if (typeof ud.setLevel === "function") ud.setLevel(v);
}

// Calcula e memoriza o bounding box local em Z-up [minX, minY, minZ, maxX, maxY, maxZ]
export function measureElectronicBox(catalogId) {
  const entry = getCatalogEntry(catalogId);
  if (boxCache.has(entry.id)) return boxCache.get(entry.id);
  const group = buildElectronicVisual(entry.id);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const hook = group.userData.hasControl;
  disposeObject(group);
  const min = box.isEmpty() ? new THREE.Vector3(-5, -5, -5) : box.min;
  const max = box.isEmpty() ? new THREE.Vector3(5, 5, 5) : box.max;
  const arr = [round(min.x), round(min.y), round(min.z), round(max.x), round(max.y), round(max.z)];
  boxCache.set(entry.id, arr);
  hookCache.set(entry.id, hook);
  return arr;
}

export function electronicHookKind(catalogId) {
  const entry = getCatalogEntry(catalogId);
  if (!hookCache.has(entry.id)) measureElectronicBox(entry.id);
  return hookCache.get(entry.id) || null;
}

// Extrai triângulos detalhados do modelo visual em coordenadas do mundo (para exportação OBJ/3MF)
export function extractElectronicTriangles(feature) {
  const visual = buildElectronicVisual(feature.params.catalogId, feature.params);
  const k = feature.params.k || 1;
  const sx = (feature.params.sx ?? 1) * k * (feature.mirror ? -1 : 1);
  const sy = (feature.params.sy ?? 1) * k;
  const sz = (feature.params.sz ?? 1) * k;
  const wrapper = new THREE.Group();
  wrapper.position.fromArray(feature.position || [0, 0, 0]);
  wrapper.rotation.set(...(feature.rotation || [0, 0, 0]).map(THREE.MathUtils.degToRad));
  wrapper.scale.set(sx, sy, sz);
  wrapper.add(visual);
  wrapper.updateMatrixWorld(true);

  const vertices = [];
  const triangles = [];
  const v = new THREE.Vector3(), mat = new THREE.Matrix4();
  let offset = 0;

  wrapper.traverse((child) => {
    if (!child.isMesh || !child.visible || !child.geometry?.attributes?.position) return;
    const pos = child.geometry.attributes.position;
    const idx = child.geometry.index;
    // Malha repetida (os furos de uma protoboard): uma cópia por lugar
    const copies = child.isInstancedMesh ? child.count : 1;
    for (let n = 0; n < copies; n++) {
      if (child.isInstancedMesh) { child.getMatrixAt(n, mat); mat.premultiply(child.matrixWorld); } else mat.copy(child.matrixWorld);
      const flip = mat.determinant() < 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mat);
        vertices.push(round(v.x), round(v.y), round(v.z));
      }
      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          const a = offset + idx.getX(i);
          const b = offset + idx.getX(i + 1);
          const c = offset + idx.getX(i + 2);
          if (flip) triangles.push(a, c, b);
          else triangles.push(a, b, c);
        }
      } else {
        for (let i = 0; i + 2 < pos.count; i += 3) {
          const a = offset + i, b = offset + i + 1, c = offset + i + 2;
          if (flip) triangles.push(a, c, b);
          else triangles.push(a, b, c);
        }
      }
      offset += pos.count;
    }
  });

  disposeObject(visual);
  return {
    name: feature.name || "Componente",
    vertices: new Float32Array(vertices),
    triangles: new Uint32Array(triangles),
  };
}

// Organiza SPICE_3D_CATALOG em grupos e submenus dinâmicos para o menu circular
function buildRadialTree() {
  const byCategory = new Map();
  for (const entry of SPICE_3D_CATALOG) {
    if (!byCategory.has(entry.category)) byCategory.set(entry.category, []);
    byCategory.get(entry.category).push(entry);
  }
  const used = new Set();
  const take = (cats) => {
    const out = [];
    for (const c of cats) {
      if (byCategory.has(c)) {
        used.add(c);
        out.push({ id: `cat:${c}`, label: c, icon: GROUP_ICONS[c] || ELECTRONICS_ICON, entries: byCategory.get(c) });
      }
    }
    return out;
  };

  const groups = [
    { id: "grp:passives", label: "Passivos", icon: GROUP_ICONS.passives, sub: take(["Resistores", "Capacitores", "Indutores", "Transformadores", "Fios & Jumpers"]) },
    { id: "grp:semi",     label: "Semicondutores", icon: GROUP_ICONS.semiconductors, sub: take(["Semicondutores"]) },
    { id: "grp:ics",      label: "CIs (DIP)", icon: GROUP_ICONS.ics, sub: take(["CIs (DIP)"]) },
    { id: "grp:displays", label: "Displays & Sensores", icon: GROUP_ICONS.displays, sub: take(["Displays", "Sensores & Atuadores"]) },
    { id: "grp:controls", label: "Controle, Conectores & Placas", icon: GROUP_ICONS.controls, sub: take(["Controle & Fontes"]) },
    { id: "grp:boards",   label: "Protoboards", icon: GROUP_ICONS.boards, sub: take(["Protoboards"]) },
  ].filter((g) => g.sub.length > 0);

  // Qualquer nova categoria adicionada futuramente em SPICE_3D_CATALOG entra automaticamente!
  const extras = [...byCategory.keys()].filter((c) => !used.has(c));
  if (extras.length) {
    groups.push({ id: "grp:others", label: "Outros", icon: ELECTRONICS_ICON, sub: take(extras) });
  }
  return groups;
}

const studio = window.Model3DStudio;
if (studio) {
  Object.assign(studio, {
    ELECTRONICS_ICON,
    electronicCatalog: () => SPICE_3D_CATALOG,
    buildElectronicVisual,
    applyElectronicHook,
    measureElectronicBox,
    electronicHookKind,
    extractElectronicTriangles,

    electronicFeature(catalogId, opts = {}) {
      const entry = getCatalogEntry(catalogId);
      const box = measureElectronicBox(entry.id);
      const names = new Set((this.model?.features || []).map((f) => f.name));
      const base = entry.label;
      let name = base;
      for (let n = 2; names.has(name); n++) name = `${base} (${n})`;
      const clearance = typeof opts.clearance === "number" ? Math.max(0, round(opts.clearance)) : 0.3;
      const hook = electronicHookKind(entry.id);
      const params = {
        catalogId: entry.id,
        k: 1,
        clearance,
        showEnvelope: !!opts.showEnvelope,
        box,
        ...(hook ? { control: hook === "position" ? 0.5 : 0 } : {}),
      };
      const at = opts.at || [0, 0];
      return {
        id: this.uid("f"),
        type: "electronic",
        name,
        params,
        position: [round(at[0] || 0), round(at[1] || 0), round(-box[2])],
        rotation: [0, 0, 0],
        visible: true,
      };
    },

    // Insere um componente eletrônico diretamente na cena (mesmo padrão de addShape)
    addElectronic(catalogId, at) {
      const feature = this.electronicFeature(catalogId, { at });
      this.selectedId = null;
      this.change((list) => list.push(feature));
    },

    syncElectronicVisual(f) {
      if (!this.view?.setElectronicVisual || f.type !== "electronic") return;
      const key = `${f.params.catalogId}|${f.params.control ?? ""}`;
      if (this.view.electronicVisualKey?.(f.id) === key) return;
      const visual = buildElectronicVisual(f.params.catalogId, f.params);
      this.view.setElectronicVisual(f.id, visual, key);
    },

    toggleElectronicEnvelope() {
      const sel = this.selected();
      if (!sel || sel.type !== "electronic") return;
      this.change((list) => {
        const f = list.find((i) => i.id === sel.id);
        if (f) f.params.showEnvelope = !f.params.showEnvelope;
      });
      this.refresh();
    },

    setElectronicControl(value) {
      const sel = this.selected();
      if (!sel || sel.type !== "electronic") return;
      const v = Math.max(0, Math.min(1, Number(value) || 0));
      sel.params.control = round(v);
      this.view?.updateElectronicControl?.(sel.id, sel.params);
      this.save?.();
    },

    // Menu circular de componentes eletrônicos (menus + submenus paginados, zero janelas extras)
    openElectronicsMenu(x, y, back) {
      const rect = this.view?.el?.getBoundingClientRect();
      const cx = typeof x === "number" ? x : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const cy = typeof y === "number" ? y : rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const groundPoint = this.view?.groundAt?.(cx, cy);
      const dropAt = groundPoint
        ? groundPoint.map((v) => (this.snap ? Math.round(v / this.snap) * this.snap : round(v)))
        : [0, 0];

      const groups = buildRadialTree();

      const openEntriesPage = (entries, pageIdx, onBack) => {
        const perPage = entries.length <= 8 ? 8 : 7;
        const start = pageIdx * perPage;
        const slice = entries.slice(start, start + perPage);
        const hasMore = start + perPage < entries.length;
        const items = slice.map((e) => [`elec:${e.id}`, e.label, renderElectronicThumb(e) || shortBadge(e)]);
        if (hasMore) {
          const totalPages = Math.ceil(entries.length / perPage);
          items.push(["elec:more", `Mais (${pageIdx + 2}/${totalPages})`, MORE_ICON]);
        }
        const goBack = pageIdx > 0
          ? () => openEntriesPage(entries, pageIdx - 1, onBack)
          : onBack;
        this.openRadial(
          cx,
          cy,
          items,
          (id) => {
            if (id === "elec:more") return openEntriesPage(entries, pageIdx + 1, onBack);
            if (id.startsWith("elec:")) this.addElectronic(id.slice(5), dropAt);
          },
          undefined,
          false,
          undefined,
          { back: goBack }
        );
      };

      const openGroup = (grp, onBack) => {
        // Se o grupo tiver apenas 1 categoria, abre direto os componentes dela
        if (grp.sub.length === 1) {
          return openEntriesPage(grp.sub[0].entries, 0, onBack);
        }
        const items = grp.sub.map((cat) => [cat.id, cat.label, cat.icon]);
        this.openRadial(
          cx,
          cy,
          items,
          (id) => {
            const cat = grp.sub.find((c) => c.id === id);
            if (cat) openEntriesPage(cat.entries, 0, () => openGroup(grp, onBack));
          },
          undefined,
          false,
          undefined,
          { back: onBack }
        );
      };

      const openRoot = () => {
        const items = groups.map((g) => [g.id, g.label, g.icon]);
        this.openRadial(
          cx,
          cy,
          items,
          (id) => {
            const grp = groups.find((g) => g.id === id);
            if (grp) openGroup(grp, openRoot);
          },
          undefined,
          false,
          undefined,
          back ? { back } : undefined
        );
      };

      openRoot();
    },
  });
}
