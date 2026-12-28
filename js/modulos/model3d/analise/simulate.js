// Simulação: tensão, frequências, calor, flambagem, impacto, otimização de forma e movimento com forças.
// Os cálculos ficam em fem*.js e dynamics.js. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const text = (v, digits = 2) => (Number.isFinite(v) ? (Math.abs(v) < 0.5 / 10 ** digits ? 0 : v).toLocaleString("pt-BR", { maximumFractionDigits: digits, useGrouping: false }) : "—");
  // Três algarismos que contam, para grandezas de tamanhos muito diferentes
  const short = (v) => (!v ? "0" : Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4 ? v.toExponential(2).replace(".", ",") : text(v, Math.max(0, 2 - Math.floor(Math.log10(Math.abs(v))))));
  const options = (list, now) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(now ?? "") ? " selected" : ""}>${esc(l)}</option>`).join("");
  const button = (action, label, extra = "") => `<button type="button" class="m3d-btn" data-p="${action}" ${extra}>${label}</button>`;
  const clean = (name) => name.replace(/[^\p{L}\p{N}_-]+/gu, "_");
  const field = (key, value, extra = "") => `<input class="m3d-field m3d-short" data-k="${key}" value="${text(value, 4)}" ${extra}>`;

  // Rigidez (GPa), Poisson, escoamento ou ruptura (MPa), condução (W/m·K) e dilatação (µm/m·K): valores típicos
  const PROPS = {
    pla: [3.5, 0.36, 50, 0.13, 68], abs: [2.2, 0.37, 40, 0.17, 90], petg: [2.1, 0.38, 48, 0.2, 60], nylon: [2, 0.39, 50, 0.25, 90], resina: [2.6, 0.38, 50, 0.2, 80], acrilico: [3, 0.37, 65, 0.19, 70],
    borracha: [0.005, 0.47, 10, 0.16, 160], madeira: [9, 0.35, 35, 0.12, 5], mdf: [3, 0.25, 18, 0.14, 12], vidro: [70, 0.22, 45, 1, 9], aluminio: [69, 0.33, 275, 167, 23.6], titanio: [114, 0.34, 830, 6.7, 8.6],
    aco: [200, 0.29, 250, 50, 11.7], inox: [193, 0.29, 215, 16, 17], latao: [100, 0.34, 200, 115, 20], cobre: [117, 0.34, 70, 390, 17], outro: [3, 0.35, 40, 0.2, 70],
  };
  const PROP_NAMES = ["Rigidez (GPa)", "Poisson", "Resistência (MPa)", "Condução (W/m·K)", "Dilatação (µm/m·K)"];
  const KINDS = { fix: "Fixa", slide: "Só desliza", force: "Força", pressure: "Pressão", temp: "Temperatura", flux: "Aquecedor", air: "Ar em volta" };
  const ADD = { fix: "Fixar", slide: "Apoio que desliza", force: "Força", pressure: "Pressão", temp: "Temperatura", flux: "Aquecedor", air: "Ar em volta" };
  const UNITS = { force: "N", pressure: "MPa", temp: "°C", flux: "W", air: "W/m²·K" };
  const FIRST = { force: 100, pressure: 0.1, temp: 80, flux: 10, air: 10 };
  const DIRS = [["in", "contra a face"], ["out", "puxando a face"], ["+x", "+X"], ["-x", "−X"], ["+y", "+Y"], ["-y", "−Y"], ["+z", "+Z (cima)"], ["-z", "−Z (baixo)"]];
  const axisOf = (d) => [0, 1, 2].map((k) => ("xyz"[k] === d[1] ? (d[0] === "-" ? -1 : 1) : 0));
  const STUDIES = {
    static: { title: "Tensão estática", adds: ["fix", "slide", "force", "pressure"], icon: "static" },
    modal: { title: "Frequências naturais", adds: ["fix", "slide"] },
    thermal: { title: "Calor e tensão térmica", adds: ["temp", "flux", "air"] },
    buckling: { title: "Flambagem", adds: ["fix", "slide", "force", "pressure"] },
    impact: { title: "Impacto", adds: ["fix", "slide", "force", "pressure"] },
    shape: { title: "Otimização de forma", adds: ["fix", "slide", "force", "pressure"] },
  };
  const TETS = { static: [2500, 9000, 26000], thermal: [2500, 9000, 26000], buckling: [2000, 5000, 12000], modal: [2000, 5000, 12000], impact: [900, 2500, 7000], shape: [2500, 6000, 14000] };

  Object.assign(studio, {
    simData() { const s = (this.model.sim ||= {}); s.items ||= []; s.props ||= {}; return s; },
    propsOf(key) { return this.model.sim?.props?.[key] || PROPS[key]; },
    openStatic() { this.openStudy("static"); },
    openModal() { this.openStudy("modal"); },
    openThermal() { this.openStudy("thermal"); },
    openBuckling() { this.openStudy("buckling"); },
    openImpact() { this.openStudy("impact"); },
    openShape() { this.openStudy("shape"); },

    openStudy(kind) {
      const def = STUDIES[kind], data = this.simData(), chosen = this.bodies(this.selection).map((f) => f.id);
      if (!this.bodies().length) return showToast("Não há peças à vista.", "info");
      const state = { adding: null, whole: !chosen.length, out: null, show: kind === "thermal" ? "t" : "vm", mode: 0, scale: null, playing: false, frame: 1, stale: false, error: "", busy: false };
      const parts = () => (state.whole ? this.bodies() : this.bodies(chosen)), uses = (x) => def.adds.includes(x.kind) || (kind === "thermal" && data.stress && ["fix", "slide", "force", "pressure"].includes(x.kind)), items = () => { const ids = new Set(parts().map((f) => f.id)); return data.items.filter((x) => uses(x) && (x.all || ids.has(x.on))); };
      const pulse = () => kind === "impact" && data.event === "pulse", dropping = () => kind === "impact" && !pulse();
      const spot = (x) => this.view.spotPoint(x.on, x);
      const directionOf = (x, normal) => (x.dir === "out" ? normal : !x.dir || x.dir === "in" ? normal.map((v) => -v) : axisOf(x.dir));
      const keep = () => { this.save(); state.stale = !!state.out; marks(); this.renderTool(); };
      const marks = () => {
        if (!this.view) return;
        if (state.out && !state.stale) return this.view.setToolMarks(peakMark());
        const boxes = parts().map((f) => this.view.bounds(f.id)).filter(Boolean), reach = boxes.length ? Math.max(...boxes.flatMap((b) => b.max.map((v, k) => v - b.min[k]))) * 0.22 : 10;
        const list = dropping() ? [] : items().filter((x) => !x.all).map((x) => {
          const at = spot(x);
          if (!at) return null;
          const lines = [], label = `${KINDS[x.kind]}${UNITS[x.kind] ? ` ${text(x.value, 3)} ${UNITS[x.kind]}` : ""}`;
          if (x.kind === "force" || x.kind === "pressure") {
            // Seta: chega na face quando empurra, sai dela quando puxa
            const d = x.kind === "pressure" ? at.normal.map((v) => -v) : directionOf(x, at.normal), into = d.reduce((s, v, k) => s + v * at.normal[k], 0) < 0.01, tip = at.point.map((v, k) => v + (into ? 0 : d[k] * reach)), tail = tip.map((v, k) => v - d[k] * reach), side = Math.abs(d[2]) < 0.9 ? [d[1], -d[0], 0] : [0, d[2], -d[1]];
            lines.push([tail, tip, ...[1, -1].flatMap((s) => [tip, tip.map((v, k) => v - (d[k] * 0.22 + side[k] * 0.1 * s) * reach)])]);
            return { lines, texts: [{ at: tail, text: label }], color: 0xef4444, title: "Tirar", remove: () => drop(x) };
          }
          return { lines, texts: [{ at: at.point, text: label }], color: 0x22c55e, title: "Tirar", remove: () => drop(x) };
        }).filter(Boolean);
        this.view.setToolMarks(list);
      };
      const drop = (x) => { data.items = data.items.filter((y) => y !== x); keep(); };
      const stop = () => { state.job?.cancel(); state.job = null; state.busy = false; };
      const wipe = () => { state.playing = false; this.simPlayer = null; this.view?.setField("sim", null); this.view?.setToolMarks([]); };

      /* ---- resultado na cena ---- */
      const layer = () => {
        const o = state.out, m = o.modes?.[state.mode], frame = o.frames && o.frames[Math.round(state.frame * (o.frames.length - 1))];
        const u = m?.u || frame?.u || o.u, size = (w) => { let s = 0; for (let i = 0; i < w.length; i += 3) s = Math.max(s, w[i] ** 2 + w[i + 1] ** 2 + w[i + 2] ** 2); return Math.sqrt(s); };
        const moves = (w) => { const out = new Float32Array(w.length / 3); for (let i = 0; i < out.length; i++) out[i] = Math.hypot(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]); return out; };
        const kind0 = m && state.show !== "vm" ? "shape" : m && kind === "modal" ? "shape" : state.show;
        if (kind0 === "t") return { u, values: o.t, min: o.range.min, max: o.range.max, unit: "°C" };
        if (kind0 === "flow") { const max = o.flow.reduce((a, b) => Math.max(a, b), 0); return { u, values: o.flow, min: 0, max, unit: "W/m²" }; }
        if (kind0 === "shape" || (m && kind === "buckling")) { const v = moves(u), max = size(u) || 1; return { u, values: v.map((x) => x / max), min: 0, max: 1, unit: "da maior amplitude" }; }
        if (kind0 === "move") { const top = o.frames ? Math.max(...o.frames.map((f) => size(f.u))) : size(u); return { u, values: moves(u), min: 0, max: top || 1, unit: "mm" }; }
        if (kind0 === "safe") return { u, values: o.use.map((x) => Math.min(1, x)), min: 0, max: 1, unit: "da resistência" };
        return { u, values: frame && !state.envelope ? frame.vm : o.vm, min: 0, max: o.stress, unit: "MPa" };
      };
      const biggest = () => { const o = state.out, all = o.modes ? [o.modes[state.mode]?.u] : o.frames ? o.frames.map((f) => f.u) : [o.u]; let s = 0; for (const u of all) if (u) for (let i = 0; i < u.length; i += 3) s = Math.max(s, u[i] ** 2 + u[i + 1] ** 2 + u[i + 2] ** 2); return Math.sqrt(s); };
      const autoScale = () => { const p = state.out.skin.positions; let reach = 0; for (let k = 0; k < 3; k++) { let a = Infinity, b = -Infinity; for (let i = k; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } reach = Math.max(reach, b - a); } const top = biggest(); return top > 0 ? (reach * 0.08) / top : 0; };
      const scaleNow = () => (state.scale === null ? (dropping() ? 1 : autoScale()) : state.scale === "real" ? (state.out.modes ? autoScale() : 1) : state.scale === "none" ? 0 : autoScale() * 2.5);
      const paint = () => {
        const l = (state.layer = layer());
        this.view.setField("sim", { hides: parts().map((f) => f.id), positions: state.out.skin.positions, index: state.out.skin.index, values: l.values, min: l.min, max: l.max || 1, shift: l.u, bare: true });
        this.view.fieldShift("sim", l.u ? scaleNow() : 0);
        // Para a gravação: `t` de 0 a 1
        this.simPlayer = (t) => { if (state.out?.frames) { state.frame = t; pose(); } else if (state.layer.u) this.view.fieldShift("sim", scaleNow() * (state.out.modes ? Math.sin(t * Math.PI * 4) : t)); };
        marks();
      };
      const pose = () => { const l = (state.layer = layer()); this.view.fieldValues("sim", l.values, l.min, l.max || 1); this.view.fieldShift("sim", scaleNow(), l.u); };
      const peakMark = () => {
        const o = state.out, l = state.layer;
        if (!l || o.modes || (o.frames && !state.envelope) || !["MPa", "mm", "°C"].includes(l.unit)) return [];
        let best = 0;
        l.values.forEach((v, i) => { if (v > l.values[best]) best = i; });
        const at = [0, 1, 2].map((k) => o.skin.positions[best * 3 + k] + (l.u ? l.u[best * 3 + k] * scaleNow() : 0));
        return [{ lines: [], texts: [{ at, text: `máx. ${short(l.values[best])} ${l.unit}` }], title: "Ponto de maior valor", remove: () => {} }];
      };
      const play = () => {
        state.playing = !state.playing;
        this.renderTool();
        const begin = performance.now(), from = state.out.frames && state.frame < 1 ? state.frame : 0, long = state.out.frames ? 4000 : 1600;
        const tick = (now) => {
          if (!state.playing || !this.view || this.toolPanel?.def !== me) return;
          const t = Math.max(0, now - begin) / long;
          if (state.out.frames) { state.frame = (from + t) % 1; pose(); const bar = this.toolPanel.el.querySelector('[data-k="frame"]'); if (bar) bar.value = state.frame; const label = this.toolPanel.el.querySelector("[data-time]"); if (label) label.textContent = timeText(); }
          else this.view.fieldShift("sim", scaleNow() * Math.sin(t * Math.PI * 2));
          requestAnimationFrame(tick);
        };
        if (state.playing) requestAnimationFrame(tick); else paint();
      };
      const timeText = () => { const f = state.out.frames[Math.round(state.frame * (state.out.frames.length - 1))]; return `${short(f.time * 1000)} ms`; };

      /* ---- cálculo ---- */
      const run = async () => {
        const list = parts(), conditions = dropping() ? [] : items();
        const has = (...k) => conditions.some((x) => k.includes(x.kind));
        if (["static", "buckling", "shape"].includes(kind) || pulse()) {
          if (!has("fix", "slide")) return showToast("Escolha pelo menos uma face para prender a peça.", "info");
          if (!has("force", "pressure") && !(data.gravity && kind !== "buckling" && !pulse())) return showToast("Falta uma carga: força ou pressão.", "info");
        }
        if (kind === "thermal") {
          if (!has("temp", "air")) return showToast("Falta uma temperatura conhecida: uma face com temperatura ou o ar em volta.", "info");
          if (data.stress && !has("fix", "slide")) return showToast("Para a tensão térmica, prenda pelo menos uma face.", "info");
        }
        stop();
        wipe();
        Object.assign(state, { out: null, error: "", busy: true, stale: false, mode: 0, frame: 1, envelope: true, adding: null });
        const turn = (state.turn = {});
        this.renderTool();
        this.toolProgress(0, "Preparando a peça…");
        try {
          const wrap = (children) => ({ id: "sim", type: "group", name: "sim", params: {}, position: [0, 0, 0], rotation: [0, 0, 0], visible: true, children: JSON.parse(JSON.stringify(children)) });
          const shapeOf = async (children) => { const d = await this.call("mesh", { feature: wrap(children), meshes: this.meshesFor(children) }), groups = d.faceGroups.map(({ start, count }) => ({ start, count })); return { p: d.vertices, t: d.triangles, groups, strips: d.imported === undefined }; };
          const keys = list.map((f) => this.materialKey(f)), own = list.map((f, i) => `${keys[i]}|${this.densityOf(f)}`), kinds = [...new Set(own)];
          const whole = await shapeOf(list), pieces = kinds.length > 1 && kind !== "shape" ? await Promise.all(list.map((f) => shapeOf([f]))) : [];
          if (state.turn !== turn) return;
          const material = (i) => { const [E, nu, limit, k, a] = this.propsOf(keys[i]); return { E: E * 1000, nu: Math.min(0.48, nu), rho: this.densityOf(list[i]) * 1e-9, yield: limit, k: k / 1000, alpha: a * 1e-6 }; };
          const materials = pieces.length ? list.map((_, i) => material(i)) : [material(0)];
          const { volume } = await this.worldSolid(whole), count = TETS[kind][{ coarse: 0, normal: 1, fine: 2 }[data.size || "normal"]], size = Math.cbrt((volume / count) * 6);
          const spots = conditions.map((x) => { if (x.all) return { kind: x.kind, value: x.value, t: x.t ?? 25, label: KINDS[x.kind] }; const at = spot(x); return { kind: x.kind, value: x.value, t: x.t ?? 25, label: `${KINDS[x.kind]} em ${this.nameOf(x.on)}`, point: at.point, normal: at.normal, dir: x.kind === "force" ? directionOf(x, at.normal) : null }; });
          const down = axisOf(data.down || "-z");
          const job = (state.job = this.background("sim-worker.js", {
            kind: kind === "impact" ? (pulse() ? "pulse" : "drop") : kind, surface: whole, parts: pieces, materials, size, items: spots, gravity: !!data.gravity && ["static", "thermal", "shape"].includes(kind),
            options: { modes: data.modes || 6, stress: !!data.stress, ref: data.ref ?? 20, height: data.height ?? 1000, down, ms: data.ms ?? 5, total: data.total ?? 20, curve: data.curve || "half", damping: (data.damping ?? 2) / 100, steps: 120, keep: (data.keep ?? 40) / 100, cells: count },
          }, (v, d) => this.toolProgress(v, d.label)));
          const out = await job;
          if (state.turn !== turn || this.toolPanel?.def !== me) return;
          Object.assign(state, { out, job: null, busy: false });
          if (kind === "shape") showShape(); else { if (dropping() || pulse()) state.envelope = true; paint(); }
          this.toolProgress(null);
        } catch (e) {
          if (state.turn !== turn) return;
          Object.assign(state, { busy: false, job: null });
          if (e.cancelled) return this.renderTool();
          state.error = e.message;
        }
        if (this.toolPanel?.def === me) { this.renderTool(); marks(); }
      };
      const showShape = () => { const { p, t } = state.out.mesh; this.view.setField("sim", { hides: parts().map((f) => f.id), positions: p, index: t, values: new Float32Array(p.length / 3).fill(0.42), min: 0, max: 1, bare: true }); this.view.setToolMarks([]); };
      const saveShape = async () => {
        const core = await import("../motor/mesh-core.js"), m = core.makeMesh(state.out.mesh.p.slice(), state.out.mesh.t), [a, b] = core.bounds(m), middle = a.map((v, k) => (v + b[k]) / 2), list = parts();
        for (let i = 0; i < m.p.length; i++) m.p[i] -= middle[i % 3];
        const bytes = core.writeSTL(m), mesh = this.uid("s"), id = this.uid("f"), ids = new Set(list.map((f) => f.id));
        (this.model.meshes ||= {})[mesh] = bytes.buffer || bytes;
        const f = { id, type: "mesh", name: `${list[0].name} otimizada`, params: { mesh, k: 1 }, position: middle.map((v) => Math.round(v * 1000) / 1000), rotation: [0, 0, 0], visible: true, ...(list[0].material && { material: list[0].material }), ...(list[0].color && { color: list[0].color }) };
        this.closeTool();
        this.selection = [id];
        this.change((all) => { all.forEach((x) => { if (ids.has(x.id)) x.visible = false; }); all.push(f); });
        showToast("A forma otimizada virou uma peça; a original ficou escondida.", "success");
      };

      /* ---- janela ---- */
      const rows = () => items().map((x) => {
        const i = data.items.indexOf(x), number = (key, v) => `<input class="m3d-field m3d-short" data-i="${i}" data-f="${key}" value="${text(v, 4)}">`;
        return `<div class="m3d-relation m3d-sim-row"><span>${KINDS[x.kind]}</span>${UNITS[x.kind] ? `${number("value", x.value)} ${UNITS[x.kind]}` : ""}${x.kind === "air" ? ` a ${number("t", x.t ?? 25)} °C` : ""}
          ${x.kind === "force" ? `<select class="m3d-field" data-i="${i}" data-f="dir">${options(DIRS, x.dir || "in")}</select>` : ""}<small>${x.all ? "no resto da superfície" : esc(this.nameOf(x.on))}</small>${button("drop", "✕", `data-i="${i}" aria-label="Tirar"`)}</div>`;
      }).join("");
      const quality = () => { const o = state.out, off = Math.abs(o.info.volume / o.info.whole - 1), notes = []; if (o.jump > 0.12) notes.push(`As tensões mudam bastante de um elemento para o vizinho (${text(o.jump * 100, 0)}%): use uma malha mais fina para confiar no valor máximo.`); if (off > 0.04) notes.push(`A malha ficou com ${text(off * 100, 1)}% de volume diferente da peça: use uma mais fina.`); if (o.info.bodies > 1) notes.push(`${o.info.bodies} partes não se tocam.`); return `<p><small>Malha: ${o.info.elements} elementos, ${o.info.nodes} nós.</small></p>${notes.map((n) => `<p class="m3d-warn">${n}</p>`).join("")}`; };
      const verdict = (use) => (use >= 1 ? `<b style="color:#ef4444">Passa da resistência</b> (${text(use * 100, 0)}% dela)` : `Usa ${text(use * 100, use < 0.1 ? 1 : 0)}% da resistência · fator de segurança <b>${use > 0 ? (1 / use > 100 ? "mais de 100" : text(1 / use, 1)) : "—"}</b>`);
      const graph = (points, x, y) => studio.plotHTML([{ points }], x, y);
      const results = () => {
        const o = state.out, l = state.layer;
        if (kind === "shape") return `<p>Sobrou <b>${text((o.volume / o.whole) * 100, 0)}%</b> do volume (${text(o.volume / 1000, 2)} de ${text(o.whole / 1000, 2)} cm³). A peça cede ${text(o.last / o.first, 2)} vez o que cederia com a mesma massa espalhada por igual.</p><div class="m3d-configs-actions">${button("save", "Transformar em peça")}</div><p>Confira a forma nova com uma análise de tensão antes de usar.</p>`;
        const choices = kind === "thermal" ? [["t", "Temperatura"], ["flow", "Fluxo de calor"], ...(o.vm ? [["vm", "Tensão (von Mises)"], ["move", "Deslocamento"], ["safe", "Quanto da resistência"]] : [])] : o.modes ? null : [["vm", "Tensão (von Mises)"], ["move", "Deslocamento"], ["safe", "Quanto da resistência"]];
        const lines = [];
        if (kind === "static") { const f = Math.hypot(...o.applied); lines.push(`Maior tensão: <b>${short(o.stress)} MPa</b>`, verdict(o.load), `Maior deslocamento: <b>${short(biggest())} mm</b>`, `Carga total ${short(f)} N; os apoios seguram ${short(Math.hypot(...o.reaction))} N`); }
        if (kind === "thermal") { lines.push(`De <b>${text(o.range.min, 1)}</b> a <b>${text(o.range.max, 1)} °C</b>`); if (Math.abs(o.into) > 1e-9) lines.push(`Pelas faces de temperatura fixa ${o.into > 0 ? "entram" : "saem"} ${short(Math.abs(o.into))} W`); o.air.forEach((w) => lines.push(`Para o ar: ${short(w)} W`)); if (o.vm) lines.push(`Maior tensão: <b>${short(o.stress)} MPa</b>`, verdict(o.load), `Maior deslocamento: <b>${short(biggest())} mm</b>`); }
        if (kind === "buckling") lines.push(o.modes.length ? `Flamba com <b>${short(o.modes[0].factor)} vezes</b> a carga dada${o.modes[0].factor < 1 ? ' — <b style="color:#ef4444">não aguenta</b>' : o.modes[0].factor < 3 ? ": pouca folga" : ""}` : "Esta carga não faz a peça flambar", `Sem flambar, a maior tensão seria ${short(o.stress)} MPa. ${verdict(o.load)}`, ...(o.modes.length && o.load * o.modes[0].factor > 1 ? ["Aumentando a carga, a peça passa da resistência antes de flambar"] : []));
        if (dropping()) lines.push(`Batida a ${text(Math.sqrt(2 * 9.81 * (data.height ?? 1000) / 1000), 2)} m/s`, `Maior tensão: <b>${short(o.stress)} MPa</b>, aos ${short(o.top.time * 1000)} ms`, verdict(o.load), `Maior força do piso: ${short(o.peak)} N`, ...(o.rebound ? [] : ["O contato ainda não tinha acabado no fim do cálculo"]));
        if (pulse()) lines.push(`Maior tensão: <b>${short(o.stress)} MPa</b>, aos ${short(o.top.time * 1000)} ms`, verdict(o.load), `Maior deslocamento: ${short(biggest())} mm (${text(biggest() / o.still, 2)} vezes o da carga parada)`);
        return `${kind === "modal" ? `<div class="m3d-sim-modes">${o.modes.map((m, i) => `<button type="button" class="m3d-btn${i === state.mode ? " on" : ""}" data-p="mode" data-i="${i}">${i + 1}: ${short(m.hz)} Hz</button>`).join("")}</div>${o.free ? "<p>Peça solta no ar: os seis movimentos sem deformação ficam de fora.</p>" : ""}` : ""}
          ${kind === "buckling" && o.modes.length > 1 ? `<div class="m3d-sim-modes">${o.modes.map((m, i) => `<button type="button" class="m3d-btn${i === state.mode ? " on" : ""}" data-p="mode" data-i="${i}">${i + 1}: ${short(m.factor)}×</button>`).join("")}</div>` : ""}
          <ul class="m3d-sim-out">${lines.map((x) => `<li>${x}</li>`).join("")}</ul>
          ${choices ? `<div class="m3d-relation">Mostrar <select class="m3d-field" data-k="show">${options(choices, state.show)}</select>${o.frames && state.show === "vm" ? `<label><input type="checkbox" data-k="envelope"${state.envelope ? " checked" : ""}> maior de todos os instantes</label>` : ""}</div>` : ""}
          ${l ? this.legendHTML(l.min, l.max, l.unit, l.max < 0.01 ? 6 : l.max < 1 ? 4 : 2) : ""}
          ${l?.u ? `<div class="m3d-relation">Deformação <select class="m3d-field" data-k="scale">${options([["auto", `${dropping() ? "real" : o.modes ? "aumentada" : `aumentada (${short(state.scale === null || state.scale === "auto" ? scaleNow() : autoScale())}×)`}`], ...(o.modes || dropping() ? [] : [["real", "real (1×)"]]), ["none", "sem"], ...(dropping() ? [] : [["more", "bem aumentada"]])], state.scale ?? "auto")}</select>${button("play", state.playing ? "❚❚ Parar" : "▶ Animar")}</div>` : ""}
          ${o.frames ? `<div class="m3d-relation"><input type="range" data-k="frame" min="0" max="1" step="any" value="${state.frame}" aria-label="Instante"><span data-time>${timeText()}</span></div>${dropping() ? graph(o.history.map((h) => [h[0], h[1]]), "ms", "Força do piso (N)") : graph(o.history.map((h) => [h[0], h[1]]), "ms", "Deslocamento (mm)")}${graph(o.history.map((h) => [h[0], h[2]]), "ms", "Maior tensão (MPa)")}` : ""}
          ${quality()}<div class="m3d-configs-actions">${button("clear", "Limpar o resultado")}${l?.u ? button("record", "Gravar…") : ""}</div>`;
      };
      const me = {
        picking: () => !!state.adding,
        title: def.title,
        html() {
          const s = state, list = parts(), keys = [...new Set(list.map((f) => this.materialKey(f)))], adds = kind === "thermal" && data.stress ? [...def.adds, "fix", "slide", "force", "pressure"] : dropping() ? [] : def.adds;
          const setup = `${kind === "impact" ? `<div class="m3d-relation">O que acontece <select class="m3d-field" data-k="event">${options([["drop", "A peça cai no piso"], ["pulse", "Uma carga rápida"]], data.event || "drop")}</select></div>` : ""}
            ${dropping() ? `<div class="m3d-relation">Queda de ${field("height", data.height ?? 1000)} mm, caindo para <select class="m3d-field" data-k="down">${options(DIRS.slice(2), data.down || "-z")}</select></div>` : ""}
            ${adds.length ? `<div class="m3d-configs-actions m3d-sim-adds">${adds.map((k) => button("add", `＋ ${ADD[k]}`, `data-kind="${k}"${s.adding === k ? ' aria-pressed="true"' : ""}`)).join("")}</div>` : ""}
            ${s.adding ? `<p><b>${ADD[s.adding]}:</b> clique na face da peça.${s.adding === "air" ? ` Ou ${button("rest", "usar no resto da superfície")}` : s.adding === "slide" ? " A face pode escorregar no próprio plano, mas não sair dele." : ""}</p>` : ""}
            ${dropping() ? "" : rows()}
            ${["static", "shape"].includes(kind) || (kind === "thermal" && data.stress) ? `<label class="m3d-relation"><input type="checkbox" data-k="gravity"${data.gravity ? " checked" : ""}> Contar o peso da peça (para baixo, −Z)</label>` : ""}
            ${kind === "thermal" ? `<label class="m3d-relation"><input type="checkbox" data-k="stress"${data.stress ? " checked" : ""}> Calcular também a tensão da dilatação</label>${data.stress ? `<div class="m3d-relation">Sem tensão a ${field("ref", data.ref ?? 20)} °C</div>` : ""}` : ""}
            ${pulse() ? `<div class="m3d-relation">A carga <select class="m3d-field" data-k="curve">${options([["half", "sobe e desce (meia onda)"], ["block", "liga e desliga"], ["step", "liga e fica"]], data.curve || "half")}</select> em ${field("ms", data.ms ?? 5)} ms</div><div class="m3d-relation">Acompanhar por ${field("total", data.total ?? 20)} ms · amortecimento ${field("damping", data.damping ?? 2)} %</div>` : ""}
            ${kind === "modal" ? `<div class="m3d-relation">Quantas frequências ${field("modes", data.modes || 6)}</div>${items().length ? "" : "<p>Sem apoios, a peça é tratada como solta no ar.</p>"}` : ""}
            ${kind === "shape" ? `<div class="m3d-relation">Deixar ${field("keep", data.keep ?? 40)} % do volume</div>` : ""}
            <div class="m3d-relation">Malha <select class="m3d-field" data-k="size">${options([["coarse", "Grossa (rápida)"], ["normal", "Normal"], ["fine", "Fina (demorada)"]], data.size || "normal")}</select></div>
            ${chosen.length && this.bodies().length > chosen.length ? `<label class="m3d-relation"><input type="checkbox" data-k="whole"${s.whole ? " checked" : ""}> Todas as peças à vista</label>` : ""}
            <p>${list.length > 1 ? `${list.length} peças, coladas onde se tocam.` : `Peça: ${esc(list[0]?.name)}.`} Material: ${keys.map((k) => esc(this.MATERIALS[k][0])).join(", ")}.${kind === "shape" && keys.length > 1 ? " A otimização usa o da primeira peça." : ""}</p>
            <details${s.props ? " open" : ""}><summary>Propriedades do material</summary>${keys.map((k) => `<div class="m3d-sim-props"><b>${esc(this.MATERIALS[k][0])}</b>${this.propsOf(k).map((v, i) => `<label>${PROP_NAMES[i]}<input class="m3d-field m3d-short" data-prop="${k}" data-i="${i}" value="${text(v, 4)}"></label>`).join("")}${data.props[k] ? button("props", "Voltar aos valores típicos", `data-key="${k}"`) : ""}</div>`).join("")}</details>`;
          return `${setup}${this.TOOL_PROGRESS}<div class="m3d-configs-actions">${s.busy ? button("stop", "Cancelar") : button("run", s.out ? "Calcular de novo" : "Calcular")}</div>
            ${s.error ? `<p class="m3d-warn">Não foi possível calcular: ${esc(s.error)}</p>` : ""}${s.out ? (s.stale ? '<p class="m3d-warn">Algo mudou: calcule de novo para atualizar o resultado.</p>' : `<h4>Resultado</h4>${results()}`) : ""}`;
        },
        after(el) { el.querySelector("details")?.addEventListener("toggle", (e) => { state.props = e.target.open; }); if (state.busy) this.toolProgress(state.last || 0, "Calculando…"); },
        click(action, el) {
          const i = Number(el.dataset.i);
          if (action === "run") run();
          if (action === "stop") { state.turn = null; stop(); this.renderTool(); marks(); }
          if (action === "add") { state.adding = state.adding === el.dataset.kind ? null : el.dataset.kind; if (state.out) { state.out = null; wipe(); marks(); } this.renderTool(); }
          if (action === "rest") { data.items = data.items.filter((x) => !(x.all && x.kind === "air")); data.items.push({ id: this.uid("c"), kind: "air", all: true, value: FIRST.air, t: 25 }); state.adding = null; keep(); }
          if (action === "drop") drop(data.items[i]);
          if (action === "mode") { state.mode = i; paint(); this.renderTool(); }
          if (action === "play") play();
          if (action === "clear") { state.out = null; wipe(); marks(); this.renderTool(); }
          if (action === "save") saveShape();
          if (action === "props") { delete data.props[el.dataset.key]; keep(); }
          if (action === "record") { state.playing = false; state.handing = true; this.openRecord(); }
        },
        pick(id, more, hit) {
          if (!state.adding || !id || !hit?.point) return;
          if (!parts().some((f) => f.id === id)) return showToast("Essa peça está fora desta simulação.", "info");
          const x = { id: this.uid("c"), kind: state.adding, on: id, ...this.view.decalSpot(id, hit.point, hit.normal) };
          if (FIRST[x.kind] !== undefined) x.value = data.items.filter((y) => y.kind === x.kind).at(-1)?.value ?? FIRST[x.kind];
          if (x.kind === "air") x.t = 25;
          data.items.push(x);
          keep();
        },
        change(t) {
          const { k, i, f, prop } = t.dataset;
          if (prop) { const v = read(t.value); if (v > 0) (data.props[prop] ||= [...PROPS[prop]])[i] = v; return keep(); }
          if (f) { const x = data.items[i], v = f === "dir" ? t.value : read(t.value); if (f === "dir" || Number.isFinite(v)) x[f] = v; return keep(); }
          if (k === "show") { state.show = t.value; paint(); return this.renderTool(); }
          if (k === "envelope") { state.envelope = t.checked; paint(); return this.renderTool(); }
          if (k === "scale") { state.scale = t.value === "auto" ? null : t.value; paint(); return this.renderTool(); }
          if (k === "frame") return;
          if (k === "whole") { state.whole = t.checked; state.out = null; wipe(); marks(); return this.renderTool(); }
          if (t.type === "checkbox") data[k] = t.checked;
          else if (t.tagName === "SELECT") data[k] = t.value;
          else { const v = read(t.value), range = { keep: [10, 90], modes: [1, 12], height: [1, 1e6], ms: [0.001, 1e6], total: [0.001, 1e6], damping: [0, 50], ref: [-273, 5000] }[k]; if (Number.isFinite(v)) data[k] = Math.min(range[1], Math.max(range[0], k === "modes" ? Math.round(v) : v)); }
          if (k === "event") { state.out = null; wipe(); }
          keep();
        },
        input(t) { if (t.dataset.k !== "frame") return; state.playing = false; state.envelope = false; state.frame = Number(t.value); pose(); this.view.setToolMarks([]); this.toolPanel.el.querySelector("[data-time]").textContent = timeText(); },
        refreshed() {
          // A peça mudou de forma ou de lugar: o resultado não vale mais
          const now = JSON.stringify(parts().map((f) => [f.id, f.type, f.params, f.position, f.rotation, f.children, f.mirror, this.materialKey(f)]));
          if (state.shape && state.shape !== now && state.out) { state.stale = true; wipe(); }
          state.shape = now;
          if (state.out && !state.stale) { if (kind === "shape") showShape(); else paint(); } else marks();
        },
        close() { state.turn = null; stop(); state.playing = false; if (state.handing) { this.simWipe = wipe; return; } wipe(); },
      };
      if (this.openTool(kind, me)) me.refreshed.call(this);
    },
    // Volume de uma malha fechada vinda do motor
    async worldSolid({ p, t }) { const core = await import("../motor/mesh-core.js"), m = core.weld(core.makeMesh(Float64Array.from(p), Uint32Array.from(t)), 1e-6); return { volume: Math.abs(core.measure(m).volume) }; },

    // Gráfico pequeno: séries de pontos [x, y] com os valores dos cantos
    plotHTML(series, unit, title) {
      const w = 420, h = 120, L = 50, B = 18, T = 8, all = series.flatMap((s) => s.points);
      if (all.length < 2) return "";
      const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))], low = Math.min(0, ...all.map((p) => p[1])), high = Math.max(0, ...all.map((p) => p[1])), span = high - low || 1, X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (w - L - 8), Y = (v) => T + (1 - (v - low) / span) * (h - T - B), colors = ["#818cf8", "#f59e0b", "#22c55e", "#ef4444"];
      return `<figure class="m3d-sim-plot"><figcaption>${title}${series.length > 1 ? series.map((s, i) => ` <b style="color:${colors[i % 4]}">━ ${esc(s.name)}</b>`).join("") : ""}</figcaption><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
        <path d="M${L} ${T}V${h - B}H${w - 8}" fill="none" stroke="currentColor" opacity="0.35"/>${low < 0 && high > 0 ? `<path d="M${L} ${Y(0)}H${w - 8}" stroke="currentColor" opacity="0.2"/>` : ""}
        <text x="${L - 4}" y="${T + 8}" text-anchor="end">${short(high)}</text><text x="${L - 4}" y="${h - B}" text-anchor="end">${short(low)}</text><text x="${L}" y="${h - 4}">${short(x0)}</text><text x="${w - 8}" y="${h - 4}" text-anchor="end">${short(x1)} ${unit}</text>
        ${series.map((s, i) => `<polyline fill="none" stroke="${colors[i % 4]}" stroke-width="1.6" points="${s.points.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")}"/>`).join("")}</svg></figure>`;
    },

    /* ---------------- movimento com forças ---------------- */
    async openMotionForces() {
      const { freedoms } = await import("./dynamics.js"), { KEYS } = await import("../montagem/joints-solve.js");
      if (!freedoms(this.model).length) return showToast("Crie antes uma junta que se mexa (Montagem → Junta).", "info");
      const data = (this.simData().motion ||= {}), state = { adding: false, out: null, t: 0, playing: false, show: "q", busy: false, error: "" };
      data.drives ||= {};
      data.forces ||= [];
      const free = () => freedoms(this.model), nameOf = (x) => { const j = this.model.joints.find((y) => y.id === x.joint); return `${j?.name || "Junta"} · ${KEYS[x.key].label.toLowerCase()}`; }, keyOf = (x) => `${x.joint}|${x.key}`;
      const marks = () => this.view?.setToolMarks(state.out ? [] : data.forces.map((f) => { const at = this.view.spotPoint(f.on, f), b = this.view.bounds(f.on); if (!at) return null; const d = f.dir === "out" ? at.normal : f.dir === "in" || !f.dir ? at.normal.map((v) => -v) : axisOf(f.dir), reach = Math.max(...b.max.map((v, k) => v - b.min[k])) * 0.4, tail = at.point.map((v, k) => v - d[k] * reach); return { lines: [[tail, at.point]], texts: [{ at: tail, text: `${text(f.value, 3)} N` }], color: 0xef4444, title: "Tirar", remove: () => { data.forces = data.forces.filter((y) => y !== f); keep(); } }; }).filter(Boolean));
      const reset = () => { state.playing = false; this.simPlayer = null; if (state.out) { state.out = null; this.syncScene(); this.updateJointMarks?.(); } };
      const keep = () => { reset(); this.save(); marks(); this.renderTool(); };
      const pose = (t) => {
        const o = state.out, x = Math.max(0, Math.min(1, t)) * (o.frames.length - 1), frame = o.frames[Math.round(x)];
        state.t = t;
        o.ids.forEach((id, i) => { const f = this.model.features.find((y) => y.id === id); if (f && o.moves.has(i)) this.view.place({ ...f, position: frame[i].slice(0, 3), rotation: frame[i].slice(3), visible: this.isShown(f) }, false); });
        const bar = this.toolPanel?.el.querySelector('[data-k="t"]'), label = this.toolPanel?.el.querySelector("[data-time]");
        if (bar && document.activeElement !== bar) bar.value = t;
        if (label) label.textContent = `${text(o.series[Math.round(x)].time, 2)} s`;
      };
      const run = async () => {
        this.stopAnimation?.(true);
        reset();
        Object.assign(state, { busy: true, error: "", adding: false });
        const turn = (state.turn = {});
        marks();
        this.renderTool();
        this.toolProgress(0, "Pesando as peças…");
        try {
          const { combineInertia } = await import("./inertia.js"), list = this.bodies(), masses = [];
          for (const f of list) { const o = combineInertia([{ ...(await this.inertiaOf(f)), density: this.densityOf(f) / 1000, position: [0, 0, 0], rotation: [0, 0, 0] }]), [a, b, c, d, e, g] = o.matrix; masses.push([f.id, { mass: o.mass, center: o.center, matrix: [[a, d, e], [d, b, g], [e, g, c]] }]); }
          if (state.turn !== turn) return;
          const drives = free().flatMap((x) => { const d = data.drives[keyOf(x)]; return d?.kind && d.kind !== "free" ? [{ joint: x.joint, key: x.key, kind: d.kind, speed: d.speed ?? 90, limit: d.limit || 0, value: d.value ?? 10, rate: d.rate ?? 1, rest: d.rest ?? 0, damping: d.damping ?? 0 }] : []; });
          const { toLocalDirection } = await import("./inertia.js"), forces = data.forces.filter((f) => list.some((x) => x.id === f.on)).map((f) => { const at = this.view.spotPoint(f.on, f), part = list.find((x) => x.id === f.on), d = f.dir === "out" ? at.normal : f.dir === "in" || !f.dir ? at.normal.map((v) => -v) : axisOf(f.dir), follow = !f.dir || f.dir === "in" || f.dir === "out", way = follow ? toLocalDirection(part.rotation, d) : d; return { id: f.on, at: toLocalDirection(part.rotation, at.point.map((v, k) => v - part.position[k])), force: way.map((v) => v * f.value), follow }; });
          const model = JSON.parse(JSON.stringify({ features: this.model.features.map(({ id, type, position, rotation, mirror, children }) => ({ id, type, position, rotation, mirror, ...(type !== "group" && children && { children: children.map((c) => ({ id: c.id })) }) })), joints: this.model.joints }));
          const job = (state.job = this.background("sim-worker.js", { kind: "motion", model, masses, options: { gravity: data.gravity === "none" ? [0, 0, 0] : axisOf(data.gravity || "-z").map((v) => v * 9810), drives, forces, friction: data.friction ?? 0, seconds: data.seconds ?? 3 } }, (v, d) => this.toolProgress(v, d.label)));
          const out = await job;
          if (state.turn !== turn || this.toolPanel?.def !== me) return;
          out.moves = new Set(out.ids.map((_, i) => i).filter((i) => out.frames.some((f) => f[i].some((v, k) => Math.abs(v - out.frames[0][i][k]) > 1e-6))));
          Object.assign(state, { out, busy: false, job: null });
          this.simPlayer = pose;
          this.view.setToolMarks([]);
          this.renderTool();
          play(0);
        } catch (e) { if (state.turn !== turn) return; Object.assign(state, { busy: false, job: null, error: e.cancelled ? "" : e.message }); if (this.toolPanel?.def === me) this.renderTool(); }
      };
      const play = (from) => {
        state.playing = true;
        this.renderTool();
        const begin = performance.now(), run0 = (state.reel = {}), long = state.out.series.at(-1).time * 1000;
        const tick = (now) => { if (!state.playing || state.reel !== run0 || !state.out || !this.view || this.toolPanel?.def !== me) return; const t = from + Math.max(0, now - begin) / long; pose(Math.min(1, t)); if (t >= 1) { state.playing = false; return this.renderTool(); } requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      };
      const SHOWS = [["q", "Posição"], ["v", "Velocidade"], ["push", "Esforço dos motores e molas"], ["energy", "Energia"]];
      const plots = () => {
        const o = state.out, at = (fn) => o.series.map((s) => [s.time, fn(s)]);
        if (state.show === "energy") return this.plotHTML([{ name: "movimento", points: at((s) => s.kinetic) }, { name: "total", points: at((s) => s.kinetic + s.potential - o.series[0].potential) }], "s", "Energia (J)");
        return [true, false].map((turn) => { const list = o.free.map((x, i) => [x, i]).filter(([x]) => x.turn === turn); return list.length ? this.plotHTML(list.slice(0, 4).map(([x, i]) => ({ name: nameOf(x), points: at((s) => s[state.show][i]) })), "s", `${SHOWS.find(([k]) => k === state.show)[1]} (${{ q: turn ? "°" : "mm", v: turn ? "°/s" : "mm/s", push: turn ? "N·mm" : "N" }[state.show]})${list.length === 1 && o.free.length > 1 ? ` · ${esc(nameOf(list[0][0]))}` : ""}`) : ""; }).join("");
      };
      const me = {
        picking: () => state.adding,
        title: "Movimento com forças",
        html() {
          const s = state, o = s.out;
          return `${free().map((x) => {
            const k = keyOf(x), d = data.drives[k] || {}, turn = x.turn, num = (f, v, unit, label) => `${label} <input class="m3d-field m3d-short" data-d="${esc(k)}" data-f="${f}" value="${text(v, 4)}"> ${unit}`;
            return `<div class="m3d-relation m3d-sim-row"><span>${esc(nameOf(x))}</span><select class="m3d-field" data-d="${esc(k)}" data-f="kind">${options([["free", "livre"], ["motor", "motor (velocidade)"], ["torque", turn ? "torque constante" : "força constante"], ["spring", "mola"]], d.kind || "free")}</select>
              ${d.kind === "motor" ? `${num("speed", d.speed ?? 90, turn ? "°/s" : "mm/s", "a")} ${num("limit", d.limit || 0, `${turn ? "N·mm" : "N"} <small>(0: sem limite)</small>`, "até")}` : d.kind === "torque" ? num("value", d.value ?? 10, turn ? "N·mm" : "N", "de") : d.kind === "spring" ? `${num("rate", d.rate ?? 1, turn ? "N·mm/°" : "N/mm", "rigidez")} ${num("rest", d.rest ?? 0, turn ? "°" : "mm", "solta em")} ${num("damping", d.damping ?? 0, turn ? "N·mm·s/°" : "N·s/mm", "freio")}` : ""}</div>`;
          }).join("")}
            <h4>Forças</h4>${data.forces.map((f, i) => `<div class="m3d-relation m3d-sim-row"><input class="m3d-field m3d-short" data-i="${i}" data-f="value" value="${text(f.value, 4)}"> N <select class="m3d-field" data-i="${i}" data-f="dir">${options(DIRS, f.dir || "in")}</select><small>${esc(this.nameOf(f.on))}</small>${button("drop", "✕", `data-i="${i}" aria-label="Tirar"`)}</div>`).join("")}
            <div class="m3d-configs-actions">${button("add", "＋ Força num ponto", s.adding ? 'aria-pressed="true"' : "")}</div>${s.adding ? "<p>Clique no ponto da peça que recebe a força.</p>" : ""}
            <div class="m3d-relation">Gravidade <select class="m3d-field" data-k="gravity">${options([...DIRS.slice(2), ["none", "sem"]], data.gravity || "-z")}</select> Atrito nas juntas ${field("friction", data.friction ?? 0)} N·mm·s/°</div>
            <div class="m3d-relation">Durante ${field("seconds", data.seconds ?? 3)} s</div>
            ${this.TOOL_PROGRESS}<div class="m3d-configs-actions">${s.busy ? button("stop", "Cancelar") : button("run", o ? "Calcular de novo" : "Calcular")}</div>
            ${s.error ? `<p class="m3d-warn">Não foi possível calcular: ${esc(s.error)}</p>` : ""}
            ${o ? `<h4>Resultado</h4><div class="m3d-relation">${button("play", s.playing ? "❚❚" : "▶", 'aria-label="Tocar ou parar"')}<input type="range" data-k="t" min="0" max="1" step="any" value="${s.t}" aria-label="Instante"><span data-time></span></div>
              <div class="m3d-relation">Gráfico <select class="m3d-field" data-k="show">${options(SHOWS, s.show)}</select></div>${plots()}
              <div class="m3d-configs-actions">${button("timeline", "Levar para a linha do tempo")}${button("csv", "Baixar tabela (CSV)")}${button("record", "Gravar…")}${button("clear", "Voltar as peças")}</div>` : ""}
            <p>As peças são rígidas e seguem as juntas e os limites delas. Batidas entre peças soltas não entram na conta.</p>`;
        },
        click(action, el) {
          if (action === "run") run();
          if (action === "stop") { state.turn = null; state.job?.cancel(); state.job = null; state.busy = false; this.renderTool(); }
          if (action === "add") { state.adding = !state.adding; reset(); marks(); this.renderTool(); }
          if (action === "drop") { data.forces.splice(Number(el.dataset.i), 1); keep(); }
          if (action === "play") { if (state.playing) { state.playing = false; this.renderTool(); } else play(state.t >= 1 ? 0 : state.t); }
          if (action === "clear") { reset(); marks(); this.renderTool(); }
          if (action === "timeline") { const { out } = state; this.closeTool(); this.motionToTimeline(out); return; }
          if (action === "record") { state.playing = false; state.handing = true; this.openRecord(); }
          if (action === "csv") {
            const o = state.out, cell = (v) => String(Math.round(v * 1e4) / 1e4).replace(".", ","), head = ["Tempo (s)", ...o.free.flatMap((x) => [`${nameOf(x)} (${x.turn ? "°" : "mm"})`, `velocidade (${x.turn ? "°/s" : "mm/s"})`, `esforço (${x.turn ? "N·mm" : "N"})`]), "Energia de movimento (J)", "Energia de posição (J)"];
            this.download(new Blob([`\ufeff${[head.map((h) => `"${h.replace(/"/g, '""')}"`), ...o.series.map((s) => [s.time, ...o.free.flatMap((_, i) => [s.q[i], s.v[i], s.push[i]]), s.kinetic, s.potential].map(cell))].map((r) => r.join(";")).join("\r\n")}`], { type: "text/csv" }), `${clean(this.model.name)}_movimento.csv`);
          }
        },
        pick(id, more, hit) { if (!state.adding || !id || !hit?.point) return; data.forces.push({ id: this.uid("c"), on: id, value: 1, dir: "in", ...this.view.decalSpot(id, hit.point, hit.normal) }); state.adding = false; keep(); },
        change(t) {
          const { k, i, d, f } = t.dataset, v = read(t.value);
          if (k === "t") return;
          if (k === "show") { state.show = t.value; return this.renderTool(); }
          if (d) { const x = (data.drives[d] ||= {}); if (f === "kind") x.kind = t.value; else if (Number.isFinite(v)) x[f] = v; }
          else if (f) { if (f === "dir") data.forces[i].dir = t.value; else if (Number.isFinite(v)) data.forces[i][f] = v; }
          else if (k === "gravity") data.gravity = t.value;
          else if (Number.isFinite(v)) data[k] = k === "seconds" ? Math.min(30, Math.max(0.1, v)) : Math.max(0, v);
          keep();
        },
        input(t) { if (t.dataset.k === "t") { state.playing = false; pose(Number(t.value)); } },
        after() { if (state.out) pose(state.t); },
        refreshed() { const now = JSON.stringify([this.model.joints, this.model.features.map((f) => [f.id, f.params, f.position, f.rotation, f.children])]); if (state.shape && state.shape !== now) { state.playing = false; state.out = null; this.simPlayer = null; } state.shape = now; if (!state.out) marks(); },
        close() { state.turn = null; state.job?.cancel(); state.playing = false; if (state.handing) { this.simWipe = reset; return; } reset(); this.view?.setToolMarks([]); },
      };
      if (this.openTool("motion", me)) me.refreshed.call(this);
    },
  });
})();
