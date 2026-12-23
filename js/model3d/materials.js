// Materiais, massa e volume. O material fica em cada peça (feature.material) e o padrão no modelo;
// volume, área e centro de massa são calculados pelo motor sobre o sólido exato.
import * as THREE from "../../vendor/three/three.module.js";

// Densidades em g/cm³ (valores típicos) e a cor da peça na cena
const MATERIALS = {
  pla: ["PLA", 1.24, 0x818cf8], abs: ["ABS", 1.04, 0xe2e8f0], petg: ["PETG", 1.27, 0x67e8f9],
  nylon: ["Nylon", 1.14, 0xf5f5dc], resina: ["Resina", 1.15, 0xc084fc], acrilico: ["Acrílico", 1.19, 0xbae6fd],
  borracha: ["Borracha", 1.1, 0x475569], madeira: ["Madeira (pinus)", 0.5, 0xd4a373], mdf: ["MDF", 0.75, 0xb08968],
  vidro: ["Vidro", 2.5, 0xa5f3fc], aluminio: ["Alumínio", 2.7, 0xcbd5e1], titanio: ["Titânio", 4.5, 0x9ca3af],
  aco: ["Aço carbono", 7.85, 0x64748b], inox: ["Aço inox", 8, 0x94a3b8], latao: ["Latão", 8.5, 0xeab308],
  cobre: ["Cobre", 8.96, 0xea580c], outro: ["Outro (densidade)", 1, 0x86efac],
};

const RAD = THREE.MathUtils.degToRad;
const format = (v, digits = 2) => (Math.abs(v) < 0.5 / 10 ** digits ? 0 : v).toLocaleString("pt-BR", { maximumFractionDigits: digits });
const massText = (g) => (g >= 1000 ? `${format(g / 1000, 3)} kg` : `${format(g)} g`);

Object.assign(window.Model3DStudio, {
  MATERIALS,
  massCache: new Map(),

  // Material próprio; um acabamento herda o da peça de dentro; um grupo, o comum às peças dele
  materialKey(f) {
    if (MATERIALS[f.material]) return f.material;
    if (f.children?.length) {
      const keys = new Set((f.type === "group" ? f.children.filter((c) => !c.hole) : [f.children[0]]).map((c) => this.materialKey(c)));
      if (keys.size === 1) return [...keys][0];
    }
    return MATERIALS[this.model.material] ? this.model.material : "pla";
  },

  // Cor na cena: só muda quando um material foi escolhido
  tintOf(f) {
    return MATERIALS[f.material || this.model?.material]?.[2];
  },

  densityOf(f) {
    const key = this.materialKey(f);
    return key === "outro" ? f.density || this.model.density || MATERIALS.outro[1] : MATERIALS[key][1];
  },

  // Bloco das Propriedades: das peças escolhidas, ou do modelo inteiro quando não há seleção
  materialHTML(list) {
    const whole = !list;
    const parts = (list || this.model.features.filter((f) => this.isShown(f))).filter((f) => f.type !== "sketch" && !f.hole);
    if (!parts.length) return "";
    const keys = new Set(parts.map((f) => this.materialKey(f)));
    const chosen = whole ? this.model.material || "pla" : keys.size === 1 ? [...keys][0] : "";
    const density = whole ? this.model.density : parts[0].density;
    this.massParts = parts.map((f) => f.id);
    return `<h4>${whole ? "Material padrão do modelo" : "Material"}</h4>
      <label><span>Material</span><select class="m3d-field" data-material="${whole ? "model" : "parts"}">
        ${chosen ? "" : '<option value="" selected>Vários</option>'}
        ${Object.entries(MATERIALS).map(([key, [name]]) => `<option value="${key}"${key === chosen ? " selected" : ""}>${name}</option>`).join("")}
      </select></label>
      ${chosen === "outro" ? `<label><span>Densidade (g/cm³)</span><input class="m3d-field" type="number" step="any" min="0" data-density="${whole ? "model" : "parts"}" value="${density || 1}"></label>` : ""}
      <h4>${whole ? "Massa do modelo" : "Massa e volume"}</h4>
      <div class="m3d-mass">Calculando…</div>`;
  },

  // Volume, área e centro nas coordenadas da própria peça (guardados enquanto a forma não muda)
  massOf(f) {
    const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children]);
    if (!this.massCache.has(key)) {
      const job = this.call("mass", { feature: f, meshes: this.meshesFor([f]) });
      job.catch(() => this.massCache.delete(key));
      this.massCache.set(key, job);
      if (this.massCache.size > 300) this.massCache.delete(this.massCache.keys().next().value);
    }
    return this.massCache.get(key);
  },

  async updateMass() {
    const box = this.root?.querySelector(".m3d-mass");
    if (!box) return;
    const parts = this.model.features.filter((f) => this.massParts.includes(f.id));
    try {
      const values = await Promise.all(parts.map((f) => this.massOf(f)));
      if (!box.isConnected) return;
      let volume = 0, area = 0, mass = 0;
      const center = new THREE.Vector3();
      parts.forEach((f, i) => {
        const v = values[i], grams = (v.volume / 1000) * this.densityOf(f);
        volume += v.volume;
        area += v.area;
        mass += grams;
        const turn = new THREE.Euler(...f.rotation.map(RAD));
        center.addScaledVector(new THREE.Vector3(...v.center).applyEuler(turn).add(new THREE.Vector3(...f.position)), grams);
      });
      center.divideScalar(mass || 1);
      const row = (label, value) => `<label><span>${label}</span><b>${value}</b></label>`;
      box.innerHTML = `${row("Massa", massText(mass))}
        ${row("Volume", `${format(volume / 1000, 3)} cm³`)}
        ${row("Área", `${format(area / 100)} cm²`)}
        ${row("Centro de massa (mm)", center.toArray().map((v) => format(v)).join(" · "))}
        ${parts.length > 1 ? `<p>Soma de ${parts.length} peças; trechos sobrepostos contam duas vezes.</p>` : ""}`;
    } catch (e) {
      if (box.isConnected) box.textContent = e.cancelled ? "" : `Não foi possível calcular: ${e.message}`;
    }
  },

  setMaterial(target, key, value) {
    if (target === "model") {
      this.model[key] = value;
      this.save();
      return this.refresh();
    }
    const ids = new Set(this.selection);
    this.change((list) => list.forEach((f) => { if (ids.has(f.id) && f.type !== "sketch") f[key] = value; }));
    this.refresh();
  },

  bindMaterials(root) {
    root.addEventListener("change", (e) => {
      const d = e.target.dataset;
      if (d.material && e.target.value) this.setMaterial(d.material, "material", e.target.value);
      else if (d.density) {
        const value = parseFloat(String(e.target.value).replace(",", "."));
        if (value > 0) this.setMaterial(d.density, "density", value);
      }
    });
  },
});
